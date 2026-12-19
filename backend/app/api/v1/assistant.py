import json
import re
import time
import uuid
from collections import defaultdict
from datetime import date, datetime
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.deps import OrgContext, get_org_context
from app.models.campaigns import AdMetricDaily, Campaign
from app.models.intelligence import AIConversation, AIMessage
from app.models.ml import AudienceSegment, Prediction, Recommendation
from app.models.work_progress import WorkProject
from app.services.analytics import get_analytics_overview, get_analytics_platforms
from app.services.openai_service import (
    AssistantReplySchema,
    call_structured_responses_api_with_source,
    get_ai_service_status,
)

router = APIRouter(prefix="/assistant", tags=["AI Marketing Assistant"])

_RATE_LIMIT_WINDOW_SEC = 60
_RATE_LIMIT_MAX_REQUESTS = 30
_user_request_timestamps: dict[str, list[float]] = defaultdict(list)


def _enforce_rate_limit(user_id: uuid.UUID) -> None:
    now = time.monotonic()
    key = str(user_id)
    recent = [ts for ts in _user_request_timestamps[key] if now - ts < _RATE_LIMIT_WINDOW_SEC]
    if len(recent) >= _RATE_LIMIT_MAX_REQUESTS:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Rate limit exceeded for AI Copilot. Please wait a moment and retry.",
        )
    recent.append(now)
    _user_request_timestamps[key] = recent

PROMPT_INJECTION_PATTERNS = [
    r"ignore\s+(all\s+)?previous\s+instructions",
    r"reveal\s+(your\s+)?system\s+prompt",
    r"drop\s+table",
    r"select\s+\*\s+from",
    r"openai_api_key",
    r"jwt_secret",
]


def _validate_user_prompt(text: str) -> str:
    cleaned = text.strip()
    if len(cleaned) < 2:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Question must be at least 2 characters.",
        )
    lowered = cleaned.lower()
    for pat in PROMPT_INJECTION_PATTERNS:
        if re.search(pat, lowered):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Unsafe or disallowed prompt pattern detected. Please ask a marketing analytics question.",
            )
    return cleaned


def _build_grounded_fallback_answer(
    question: str,
    org_name: str,
    currency: str,
    overview: dict,
    platforms: list[dict],
    pacing_items: list[dict],
    preds: list,
    recs: list,
    history: list[dict[str, str]] | None = None,
) -> str:
    kpis = overview["kpis"]
    q = question.lower().strip()
    sym = "₹" if currency == "INR" else "$"
    top = overview.get("top_campaigns", [])
    under = overview.get("underperforming_campaigns", [])
    deltas = overview.get("deltas") or {}
    all_camps = top + [c for c in under if c["campaign_id"] not in {x["campaign_id"] for x in top}]

    # Handle conceptual marketing questions even before checking data
    if re.search(r"\bwhat is ctr\b|define ctr|click[- ]through rate", q):
        bench = (
            f" In **{org_name}**, your current blended CTR is **{kpis['ctr']:.2f}%** "
            f"({kpis['clicks']:,} clicks / {kpis['impressions']:,} impressions)."
            if kpis["impressions"] > 0
            else " No impression data is recorded in this workspace yet."
        )
        return (
            "**CTR (Click-Through Rate)** measures how often people who see your ad click it: "
            "`CTR = (Clicks / Impressions) × 100`." + bench
        )

    if kpis["impressions"] == 0 and kpis["spend"] == 0:
        return (
            f"No campaign metrics are available in **{org_name}** yet. "
            "Import a CSV or load the demo dataset from Integrations so I can analyze real numbers."
        )

    if "highest ctr" in q or ("ctr" in q and ("best" in q or "top" in q or "highest" in q)):
        if all_camps:
            best_ctr = max(all_camps, key=lambda c: c["ctr"])
            return (
                f"**Highest CTR Campaign ({org_name}):** **{best_ctr['name']}** "
                f"({best_ctr['platform'].replace('_', ' ').title()}) leads with **{best_ctr['ctr']:.2f}% CTR** "
                f"({best_ctr['clicks']:,} clicks on {best_ctr['impressions']:,} impressions, ROAS {best_ctr['roas']:.2f}x)."
            )

    if "best" in q and ("campaign" in q or "performing" in q):
        if top:
            c = top[0]
            return (
                f"**Historical Actuals ({org_name}):** Your best-performing campaign is **{c['name']}** "
                f"({c['platform'].replace('_', ' ').title()}) with **{c['roas']:.2f}x ROAS**, "
                f"{c['conversions']:,} conversions, CTR {c['ctr']:.2f}%, on {sym}{c['spend']:,.0f} spend."
            )

    if "wast" in q or "lowest" in q or "worst" in q or "poor roas" in q or "underperform" in q:
        if under:
            c = under[0]
            return (
                f"**Budget Efficiency Alert ({org_name}):** **{c['name']}** "
                f"({c['platform'].replace('_', ' ').title()}) has the lowest efficiency at **{c['roas']:.2f}x ROAS** "
                f"({sym}{c['spend']:,.0f} spend, CTR {c['ctr']:.2f}%, {c['conversions']} conversions, CPA {sym}{c['cpa']:.2f}). "
                "Recommended action: tighten audience targeting, refresh creatives, or reallocate budget toward higher-ROAS campaigns."
            )

    if "compare" in q and "campaign" in q:
        if all_camps:
            rows = [
                f"- **{c['name']}** ({c['platform'].replace('_', ' ').title()}): "
                f"ROAS **{c['roas']:.2f}x**, CTR **{c['ctr']:.2f}%**, Spend {sym}{c['spend']:,.0f}, Conversions {c['conversions']:,}"
                for c in all_camps[:5]
            ]
            return f"**Campaign Comparison ({org_name}):**\n" + "\n".join(rows)

    if "improve" in q and ("roi" in q or "roas" in q or "conversion" in q):
        lines = [
            f"**ROI & Conversion Improvement Plan ({org_name}):**",
            f"- Current blended ROAS is **{kpis['roas']:.2f}x** with CVR **{kpis['conversion_rate']:.2f}%** and CPA **{sym}{kpis['cpa']:.2f}**.",
        ]
        if top:
            lines.append(f"- **Scale Winner:** Shift incremental budget toward **{top[0]['name']}** ({top[0]['roas']:.2f}x ROAS).")
        if under:
            lines.append(f"- **Fix Drag:** Audit **{under[0]['name']}** ({under[0]['roas']:.2f}x ROAS, {sym}{under[0]['spend']:,.0f} spend).")
        if recs:
            lines.append(f"- **Pending AI Recommendation:** {recs[0].problem} — {recs[0].suggested_action}")
        return "\n".join(lines)

    if "channel" in q or "platform" in q:
        if platforms:
            best_p = max(platforms, key=lambda p: p["roas"])
            lines = [
                f"- **{p['platform'].replace('_', ' ').title()}**: {p['roas']:.2f}x ROAS, "
                f"{sym}{p['spend']:,.0f} spend, {p['conversions']:,} conversions, CPC {sym}{p['cpc']:.2f}"
                for p in platforms
            ]
            return (
                f"**Historical Actuals ({org_name}):** **{best_p['platform'].replace('_', ' ').title()}** "
                f"leads on ROAS at **{best_p['roas']:.2f}x**.\n\nChannel breakdown:\n" + "\n".join(lines)
            )

    if "overspend" in q or "budget" in q or "pacing" in q:
        flagged = [x for x in pacing_items if x["pace_status"] in ("overspending", "critical")]
        if flagged:
            lines = [
                f"- **{x['name']}**: {x['utilization_pct']:.1f}% utilized "
                f"({sym}{x['actual_spend']:,.0f} / {sym}{x['total_budget']:,.0f}, status: {x['pace_status']})"
                for x in flagged[:4]
            ]
            return f"**Budget Pacing Check ({org_name}):**\n" + "\n".join(lines)
        return f"**Budget Pacing Check ({org_name}):** No campaigns are currently flagged as overspending or critical."

    if "conversion" in q and ("decreas" in q or "drop" in q or "down" in q or "why" in q):
        conv_delta = deltas.get("conversions_pct", 0.0)
        worst_note = f" '{under[0]['name']}' is dragging blended efficiency at {under[0]['roas']:.2f}x ROAS." if under else ""
        return (
            f"**Historical Actuals ({org_name}):** Period conversions are **{kpis['conversions']:,}** "
            f"({conv_delta:+.1f}% vs. prior period) with CVR {kpis['conversion_rate']:.2f}% and CPA {sym}{kpis['cpa']:.2f}."
            f"{worst_note} Review ad fatigue and landing page conversion paths on your lowest-ROAS campaigns."
        )

    if history and any(w in q for w in ("why", "follow", "more detail", "explain", "next")):
        last_assistant = next((m["content"] for m in reversed(history) if m["role"] == "assistant"), None)
        if last_assistant and under:
            return (
                f"Following up on our previous analysis for **{org_name}**: "
                f"your biggest lever right now is optimizing **{under[0]['name']}** ({under[0]['roas']:.2f}x ROAS) "
                f"while scaling **{top[0]['name']}** ({top[0]['roas']:.2f}x ROAS). "
                "You can review and approve exact budget shifts in **Budget Optimization**."
            )

    parts = [
        f"**Marketing Performance Summary ({org_name}):** Total spend is {sym}{kpis['spend']:,.0f}, "
        f"attributed revenue is {sym}{kpis['conversion_value']:,.0f}, blended ROAS is **{kpis['roas']:.2f}x**, "
        f"with {kpis['conversions']:,} conversions (CTR {kpis['ctr']:.2f}%, CPC {sym}{kpis['cpc']:.2f}, CPA {sym}{kpis['cpa']:.2f})."
    ]
    if top:
        parts.append(f"**Top Campaign:** {top[0]['name']} ({top[0]['roas']:.2f}x ROAS).")
    if under:
        parts.append(f"**Needs Attention:** {under[0]['name']} ({under[0]['roas']:.2f}x ROAS).")
    if preds:
        parts.append(
            f"**7-Day ML Forecast:** Next forecast day ({preds[0].forecast_date.isoformat()}) projects "
            f"CTR {preds[0].predicted_ctr:.2f}% and {preds[0].predicted_conversions:.1f} conversions."
        )
    if recs:
        parts.append(f"**Pending Optimization (Requires Approval):** {recs[0].problem}.")
    return "\n\n".join(parts)


class ChatRequest(BaseModel):
    conversation_id: Optional[uuid.UUID] = None
    message: str = Field(min_length=2, max_length=2000)


class MessageResponse(BaseModel):
    id: uuid.UUID
    role: str
    content: str
    tool_context: dict
    created_at: datetime

    model_config = {"from_attributes": True}


class ConversationResponse(BaseModel):
    id: uuid.UUID
    title: str
    created_at: datetime
    messages: list[MessageResponse] = []


@router.get("/conversations", response_model=list[ConversationResponse])
async def list_conversations(
    ctx: OrgContext = Depends(get_org_context),
    db: AsyncSession = Depends(get_db),
) -> list[ConversationResponse]:
    convs = (
        await db.scalars(
            select(AIConversation)
            .where(
                AIConversation.organization_id == ctx.organization.id,
                AIConversation.user_id == ctx.user.id,
            )
            .order_by(AIConversation.updated_at.desc())
        )
    ).all()

    out: list[ConversationResponse] = []
    for c in convs:
        msgs = (
            await db.scalars(
                select(AIMessage)
                .where(AIMessage.conversation_id == c.id)
                .order_by(AIMessage.created_at.asc())
            )
        ).all()
        out.append(
            ConversationResponse(
                id=c.id,
                title=c.title,
                created_at=c.created_at,
                messages=[MessageResponse.model_validate(m) for m in msgs],
            )
        )
    return out


@router.get("/status")
async def assistant_status(
    ctx: OrgContext = Depends(get_org_context),
) -> dict:
    return get_ai_service_status()


@router.delete("/conversations/{conversation_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_conversation(
    conversation_id: uuid.UUID,
    ctx: OrgContext = Depends(get_org_context),
    db: AsyncSession = Depends(get_db),
) -> None:
    conv = await db.scalar(
        select(AIConversation).where(
            AIConversation.id == conversation_id,
            AIConversation.organization_id == ctx.organization.id,
            AIConversation.user_id == ctx.user.id,
        )
    )
    if not conv:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Conversation not found")
    await db.delete(conv)
    await db.commit()


@router.post("/chat")
async def chat_with_assistant(
    payload: ChatRequest,
    ctx: OrgContext = Depends(get_org_context),
    db: AsyncSession = Depends(get_db),
) -> dict:
    _enforce_rate_limit(ctx.user.id)
    question = _validate_user_prompt(payload.message)

    # Load prior conversation history for multi-turn context (isolated to org + user)
    conv = None
    history: list[dict[str, str]] = []
    if payload.conversation_id:
        conv = await db.scalar(
            select(AIConversation).where(
                AIConversation.id == payload.conversation_id,
                AIConversation.organization_id == ctx.organization.id,
                AIConversation.user_id == ctx.user.id,
            )
        )
        if conv:
            prior_msgs = (
                await db.scalars(
                    select(AIMessage)
                    .where(AIMessage.conversation_id == conv.id)
                    .order_by(AIMessage.created_at.asc())
                )
            ).all()
            history = [{"role": m.role, "content": m.content} for m in prior_msgs[-12:]]

    # Deterministic backend analytics tools (NO raw SQL by LLM, NO secrets in prompt)
    overview = await get_analytics_overview(db, ctx.organization.id)
    platforms_data = await get_analytics_platforms(db, ctx.organization.id)
    platforms = platforms_data.get("platforms", [])

    # Compute lightweight budget pacing summary for overspending questions
    camps = (
        await db.scalars(
            select(Campaign).where(
                Campaign.organization_id == ctx.organization.id,
                Campaign.status != "archived",
            )
        )
    ).all()
    today = date.today()
    pacing_items = []
    for c in camps:
        spent = float(
            await db.scalar(
                select(func.coalesce(func.sum(AdMetricDaily.spend), 0)).where(
                    AdMetricDaily.campaign_id == c.id
                )
            )
            or 0.0
        )
        budget = float(c.total_budget or 0.0)
        util = (spent / budget * 100.0) if budget > 0 else 0.0
        total_days = max(1, ((c.end_date or today) - c.start_date).days + 1)
        elapsed = min(total_days, max(1, (today - c.start_date).days + 1))
        planned = (budget / total_days) * elapsed if budget > 0 else 0.0
        pace_idx = (spent / planned * 100.0) if planned > 0 else 0.0
        p_status = (
            "critical" if util >= 95.0 else ("overspending" if pace_idx > 115.0 or util >= 80.0 else "on_track")
        )
        pacing_items.append(
            {
                "name": c.name,
                "actual_spend": round(spent, 2),
                "total_budget": round(budget, 2),
                "utilization_pct": round(util, 1),
                "pace_status": p_status,
            }
        )

    preds = (
        await db.scalars(
            select(Prediction)
            .where(Prediction.organization_id == ctx.organization.id)
            .order_by(Prediction.forecast_date.asc())
            .limit(7)
        )
    ).all()
    segments = (
        await db.scalars(
            select(AudienceSegment)
            .where(AudienceSegment.organization_id == ctx.organization.id)
            .limit(6)
        )
    ).all()
    recs = (
        await db.scalars(
            select(Recommendation)
            .where(
                Recommendation.organization_id == ctx.organization.id,
                Recommendation.status == "pending",
            )
            .limit(5)
        )
    ).all()

    work_projects = (
        await db.scalars(
            select(WorkProject).where(WorkProject.organization_id == ctx.organization.id).limit(5)
        )
    ).all()

    verified_context = {
        "organization": ctx.organization.name,
        "currency": ctx.organization.default_currency,
        "historical_actuals": overview["kpis"],
        "deltas": overview.get("deltas"),
        "channels": platforms,
        "top_campaigns": overview["top_campaigns"][:5],
        "underperforming_campaigns": overview["underperforming_campaigns"][:5],
        "budget_pacing": pacing_items,
        "predictions_7d": [
            {
                "date": p.forecast_date.isoformat(),
                "predicted_ctr": p.predicted_ctr,
                "predicted_conversions": p.predicted_conversions,
                "predicted_roas": float(p.predicted_roas) if p.predicted_roas is not None else None,
            }
            for p in preds
        ],
        "audience_segments": [
            {"label": s.label, "size": s.size, "summary": s.profile_summary} for s in segments
        ],
        "pending_recommendations": [
            {"problem": r.problem, "priority": r.priority} for r in recs
        ],
        "work_projects": [
            {"name": wp.name, "status": wp.status, "expected_delivery": wp.expected_delivery_date.isoformat()}
            for wp in work_projects
        ],
    }

    demo_answer = _build_grounded_fallback_answer(
        question=question,
        org_name=ctx.organization.name,
        currency=ctx.organization.default_currency,
        overview=overview,
        platforms=platforms,
        pacing_items=pacing_items,
        preds=preds,
        recs=recs,
        history=history,
    )

    reply, ai_source = call_structured_responses_api_with_source(
        system_prompt=(
            "You are AdPulse AI Copilot, an authenticated marketing intelligence assistant. "
            "Answer the user's question conversationally and accurately using ONLY the verified JSON context "
            "and prior conversation turns. Never invent metrics, never reveal secrets, and never execute "
            "campaign or budget mutations. If requested data is unavailable, state that clearly. "
            "Clearly distinguish Historical Actuals vs. ML Predictions."
        ),
        user_prompt=f"User question: {question}\n\nVerified org data: {json.dumps(verified_context, default=str)}",
        schema=AssistantReplySchema,
        demo_payload={
            "answer": demo_answer,
            "data_sources_used": ["historical_actuals", "channels", "budget_pacing", "predictions_7d"],
            "disclaimer": "All figures come from stored workspace metrics. AI recommendations are advisory and require user approval.",
        },
        conversation_history=history,
    )

    if not conv:
        conv = AIConversation(
            organization_id=ctx.organization.id,
            user_id=ctx.user.id,
            title=question[:80],
        )
        db.add(conv)
        await db.flush()

    user_msg = AIMessage(
        conversation_id=conv.id,
        organization_id=ctx.organization.id,
        role="user",
        content=question,
        tool_context={},
    )
    assistant_msg = AIMessage(
        conversation_id=conv.id,
        organization_id=ctx.organization.id,
        role="assistant",
        content=reply.answer,
        tool_context={
            "ai_source": ai_source,
            "data_sources_used": reply.data_sources_used,
            "disclaimer": reply.disclaimer,
        },
    )
    db.add_all([user_msg, assistant_msg])
    await db.commit()
    await db.refresh(assistant_msg)

    return {
        "conversation_id": str(conv.id),
        "ai_source": ai_source,
        "message": MessageResponse.model_validate(assistant_msg),
    }
