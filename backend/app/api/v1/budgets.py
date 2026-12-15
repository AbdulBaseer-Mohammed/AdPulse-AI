import uuid
from datetime import date, datetime, timezone
from decimal import Decimal
from typing import Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import log_audit_event
from app.core.database import get_db
from app.core.deps import OrgContext, get_org_context, require_roles
from app.models.adpulse import BudgetThreshold, Notification
from app.models.campaigns import AdMetricDaily, Campaign
from app.models.ml import Recommendation
from app.services.analytics import safe_div

router = APIRouter(prefix="/budgets", tags=["Budget & Alerts"])


class ThresholdUpsertRequest(BaseModel):
    campaign_id: Optional[uuid.UUID] = None
    warning_pct: float = Field(default=80.0, ge=10.0, le=100.0)
    critical_pct: float = Field(default=95.0, ge=10.0, le=150.0)
    daily_cap: Optional[Decimal] = Field(default=None, ge=0)
    is_enabled: bool = True


@router.get("/pacing")
async def get_budget_pacing(
    ctx: OrgContext = Depends(get_org_context),
    db: AsyncSession = Depends(get_db),
) -> dict:
    today = date.today()
    campaigns = (
        await db.scalars(
            select(Campaign)
            .where(
                Campaign.organization_id == ctx.organization.id,
                Campaign.status != "archived",
            )
            .order_by(Campaign.total_budget.desc())
        )
    ).all()

    thresholds = (
        await db.scalars(
            select(BudgetThreshold).where(BudgetThreshold.organization_id == ctx.organization.id)
        )
    ).all()
    default_thresh = next((t for t in thresholds if t.campaign_id is None), None)
    warn_default = default_thresh.warning_pct if default_thresh else 80.0
    crit_default = default_thresh.critical_pct if default_thresh else 95.0
    by_camp_thresh = {str(t.campaign_id): t for t in thresholds if t.campaign_id}

    total_budget_all = 0.0
    total_spend_all = 0.0
    items = []

    for c in campaigns:
        agg = (
            await db.execute(
                select(
                    func.coalesce(func.sum(AdMetricDaily.impressions), 0),
                    func.coalesce(func.sum(AdMetricDaily.clicks), 0),
                    func.coalesce(func.sum(AdMetricDaily.spend), 0),
                    func.coalesce(func.sum(AdMetricDaily.conversions), 0),
                    func.coalesce(func.sum(AdMetricDaily.conversion_value), 0),
                ).where(AdMetricDaily.campaign_id == c.id)
            )
        ).one()
        impr, clicks, spent, conv, rev = int(agg[0]), int(agg[1]), float(agg[2]), int(agg[3]), float(agg[4])
        budget = float(c.total_budget or 0.0)
        total_budget_all += budget
        total_spend_all += spent

        end_dt = c.end_date or today
        total_days = max(1, (end_dt - c.start_date).days + 1)
        elapsed_days = min(total_days, max(1, (today - c.start_date).days + 1))
        planned_spend = (budget / total_days) * elapsed_days if budget > 0 else 0.0
        utilization_pct = (spent / budget * 100.0) if budget > 0 else 0.0
        pacing_index = (spent / planned_spend * 100.0) if planned_spend > 0 else 0.0

        t = by_camp_thresh.get(str(c.id))
        warn_pct = t.warning_pct if t else warn_default
        crit_pct = t.critical_pct if t else crit_default

        if utilization_pct >= crit_pct:
            pace_status = "critical"
        elif pacing_index > 115.0 or utilization_pct >= warn_pct:
            pace_status = "overspending"
        elif budget > 0 and pacing_index < 75.0:
            pace_status = "underspending"
        else:
            pace_status = "on_track"

        items.append(
            {
                "campaign_id": str(c.id),
                "name": c.name,
                "platform": c.platform,
                "status": c.status,
                "is_demo": c.is_demo,
                "total_budget": round(budget, 2),
                "daily_budget": round(float(c.daily_budget or 0.0), 2),
                "actual_spend": round(spent, 2),
                "planned_spend": round(planned_spend, 2),
                "remaining_budget": round(max(0.0, budget - spent), 2),
                "utilization_pct": round(utilization_pct, 1),
                "pacing_index": round(pacing_index, 1),
                "warning_pct": warn_pct,
                "critical_pct": crit_pct,
                "pace_status": pace_status,
                "ctr": safe_div(clicks, impr, 100.0),
                "cpc": safe_div(spent, clicks),
                "cpa": safe_div(spent, conv),
                "conversion_rate": safe_div(conv, clicks, 100.0),
                "roas": safe_div(rev, spent),
                "conversions": conv,
                "target_roas": float(c.target_roas) if c.target_roas else None,
                "target_cpa": float(c.target_cpa) if c.target_cpa else None,
            }
        )

    return {
        "summary": {
            "total_budget": round(total_budget_all, 2),
            "total_spend": round(total_spend_all, 2),
            "remaining_budget": round(max(0.0, total_budget_all - total_spend_all), 2),
            "utilization_pct": round((total_spend_all / total_budget_all * 100.0), 1)
            if total_budget_all > 0
            else 0.0,
            "overspending_count": sum(1 for x in items if x["pace_status"] in ("overspending", "critical")),
            "underspending_count": sum(1 for x in items if x["pace_status"] == "underspending"),
        },
        "default_threshold": {
            "warning_pct": warn_default,
            "critical_pct": crit_default,
        },
        "campaigns": items,
    }


@router.post("/thresholds")
async def upsert_threshold(
    payload: ThresholdUpsertRequest,
    ctx: OrgContext = Depends(require_roles("owner", "admin", "analyst")),
    db: AsyncSession = Depends(get_db),
) -> dict:
    if payload.warning_pct >= payload.critical_pct:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="warning_pct must be lower than critical_pct",
        )
    stmt = select(BudgetThreshold).where(BudgetThreshold.organization_id == ctx.organization.id)
    if payload.campaign_id:
        stmt = stmt.where(BudgetThreshold.campaign_id == payload.campaign_id)
    else:
        stmt = stmt.where(BudgetThreshold.campaign_id.is_(None))
    thresh = await db.scalar(stmt)
    if thresh:
        thresh.warning_pct = payload.warning_pct
        thresh.critical_pct = payload.critical_pct
        thresh.daily_cap = payload.daily_cap
        thresh.is_enabled = payload.is_enabled
    else:
        thresh = BudgetThreshold(
            organization_id=ctx.organization.id,
            **payload.model_dump(),
        )
        db.add(thresh)
    await log_audit_event(
        db,
        action="budget_threshold_updated",
        resource_type="budget_threshold",
        organization_id=ctx.organization.id,
        user_id=ctx.user.id,
        details={"warning_pct": payload.warning_pct, "critical_pct": payload.critical_pct},
    )
    await db.commit()
    return {"status": "saved", "warning_pct": thresh.warning_pct, "critical_pct": thresh.critical_pct}


class BudgetSimulateRequest(BaseModel):
    campaign_id: uuid.UUID
    proposed_budget: Decimal = Field(gt=0)


@router.post("/simulate")
async def simulate_budget_impact(
    payload: BudgetSimulateRequest,
    ctx: OrgContext = Depends(get_org_context),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Project expected clicks, conversions, and revenue from proposed budget using historical observed rates."""
    campaign = await db.scalar(
        select(Campaign).where(
            Campaign.id == payload.campaign_id,
            Campaign.organization_id == ctx.organization.id,
        )
    )
    if not campaign:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Campaign not found")

    agg = (
        await db.execute(
            select(
                func.coalesce(func.sum(AdMetricDaily.clicks), 0),
                func.coalesce(func.sum(AdMetricDaily.spend), 0),
                func.coalesce(func.sum(AdMetricDaily.conversions), 0),
                func.coalesce(func.sum(AdMetricDaily.conversion_value), 0),
            ).where(AdMetricDaily.campaign_id == campaign.id)
        )
    ).one()

    clicks, spend, conv, rev = int(agg[0]), float(agg[1]), int(agg[2]), float(agg[3])
    current_budget = float(campaign.total_budget or 0.0)
    proposed = float(payload.proposed_budget)

    if spend <= 0 or clicks <= 0:
        return {
            "campaign_id": str(campaign.id),
            "campaign_name": campaign.name,
            "current_budget": round(current_budget, 2),
            "proposed_budget": round(proposed, 2),
            "projected_clicks": 0,
            "projected_conversions": 0.0,
            "projected_revenue": 0.0,
            "projected_roas": 0.0,
            "insufficient_data": True,
            "disclaimer": "Insufficient historical spend/click data to project budget impact.",
        }

    cpc = spend / clicks
    cvr = conv / clicks
    roas = rev / spend
    proj_clicks = int(round(proposed / cpc)) if cpc > 0 else 0
    proj_conv = round(proj_clicks * cvr, 1)
    proj_rev = round(proposed * roas, 2)

    return {
        "campaign_id": str(campaign.id),
        "campaign_name": campaign.name,
        "current_budget": round(current_budget, 2),
        "proposed_budget": round(proposed, 2),
        "budget_delta": round(proposed - current_budget, 2),
        "projected_clicks": proj_clicks,
        "projected_conversions": proj_conv,
        "projected_revenue": proj_rev,
        "projected_roas": round(roas, 2),
        "insufficient_data": False,
        "disclaimer": (
            f"Linear projection based on historical observed CPC (${cpc:.2f}), "
            f"CVR ({cvr * 100:.2f}%), and ROAS ({roas:.2f}x). Actual results vary with auction saturation."
        ),
    }


@router.post("/evaluate")
async def evaluate_budget_alerts(
    ctx: OrgContext = Depends(require_roles("owner", "admin", "analyst")),
    db: AsyncSession = Depends(get_db),
) -> dict:
    pacing = await get_budget_pacing(ctx=ctx, db=db)
    created = 0
    for item in pacing["campaigns"]:
        if item["pace_status"] in ("critical", "overspending"):
            sev = "critical" if item["pace_status"] == "critical" else "warning"
            db.add(
                Notification(
                    organization_id=ctx.organization.id,
                    title=f"Budget Alert: {item['name']}",
                    message=(
                        f"Utilization is {item['utilization_pct']:.1f}% "
                        f"(${item['actual_spend']:,.2f} / ${item['total_budget']:,.2f}); "
                        f"pacing index {item['pacing_index']:.1f}%."
                    ),
                    severity=sev,
                    category="budget",
                    resource_type="campaign",
                    resource_id=item["campaign_id"],
                )
            )
            created += 1
    await db.commit()
    return {"alerts_created": created}


class BudgetReviewRequest(BaseModel):
    decision: Literal["approved", "rejected"]
    apply_to_internal_tracking: bool = False


def compute_budget_recommendation_rule(item: dict) -> dict:
    """Transparent rule-based budget allocation recommendation using ROAS, CPA, CTR, CVR, and pacing."""
    curr = max(0.0, float(item["total_budget"]))
    roas = float(item["roas"])
    cpa = float(item["cpa"])
    ctr = float(item["ctr"])
    cvr = float(item["conversion_rate"])
    conv = int(item["conversions"])
    spent = float(item["actual_spend"])
    target_roas = item.get("target_roas") or 3.0

    if spent == 0 and conv == 0:
        action_type = "no_change"
        rec_budget = curr
        reason = "No spend or conversion history recorded yet; maintain current budget until baseline metrics accumulate."
        priority = "low"
    elif (spent > 0 and conv == 0) or roas < 1.5 or ctr < 0.6:
        action_type = "decrease"
        rec_budget = round(max(0.0, curr * 0.75), 2)
        reason = (
            f"Underperforming efficiency (ROAS {roas:.2f}x, CTR {ctr:.2f}%, {conv} conversions). "
            "Recommend reducing allocation by 25% and reallocating to higher-ROAS campaigns."
        )
        priority = "high"
    elif roas >= target_roas and ctr >= 1.5 and conv >= 10:
        action_type = "increase"
        rec_budget = round(max(0.0, curr * 1.20), 2)
        reason = (
            f"Strong efficiency exceeding target (ROAS {roas:.2f}x vs {target_roas:.2f}x target, "
            f"CTR {ctr:.2f}%, CVR {cvr:.2f}%, CPA {cpa:.2f}). Recommend scaling budget by +20%."
        )
        priority = "medium"
    else:
        action_type = "no_change"
        rec_budget = curr
        reason = (
            f"Performance is within normal bounds (ROAS {roas:.2f}x, CTR {ctr:.2f}%, CVR {cvr:.2f}%). "
            "Maintain current budget and monitor pacing."
        )
        priority = "low"

    return {
        "action_type": action_type,
        "current_budget": round(curr, 2),
        "recommended_budget": max(0.0, rec_budget),
        "reason": reason,
        "priority": priority,
    }


@router.post("/recommendations/generate")
async def generate_budget_recommendations(
    ctx: OrgContext = Depends(require_roles("owner", "admin", "analyst")),
    db: AsyncSession = Depends(get_db),
) -> list[dict]:
    pacing = await get_budget_pacing(ctx=ctx, db=db)
    created_items: list[dict] = []

    for item in pacing["campaigns"]:
        rule = compute_budget_recommendation_rule(item)
        evidence = {
            "category": "budget_allocation",
            "campaign_name": item["name"],
            "platform": item["platform"],
            "action_type": rule["action_type"],
            "current_budget": rule["current_budget"],
            "recommended_budget": rule["recommended_budget"],
            "roas": item["roas"],
            "cpa": item["cpa"],
            "ctr": item["ctr"],
            "conversion_rate": item["conversion_rate"],
            "actual_spend": item["actual_spend"],
        }
        rec = Recommendation(
            organization_id=ctx.organization.id,
            campaign_id=uuid.UUID(item["campaign_id"]),
            problem=f"Budget {rule['action_type'].replace('_', ' ').title()}: {item['name']}",
            evidence=evidence,
            explanation=rule["reason"],
            suggested_action=(
                f"{rule['action_type'].replace('_', ' ').title()} budget from "
                f"{rule['current_budget']:,.2f} to {rule['recommended_budget']:,.2f}"
            ),
            priority=rule["priority"],
            confidence_note=(
                "Rule-based analysis from stored campaign spend, conversions, CTR, CPA, and ROAS. "
                "Requires human approval; never modifies live external ad networks."
            ),
            status="pending",
        )
        db.add(rec)
        await db.flush()
        created_items.append(
            {
                "id": str(rec.id),
                "campaign_id": item["campaign_id"],
                "campaign_name": item["name"],
                "action_type": rule["action_type"],
                "current_budget": rule["current_budget"],
                "recommended_budget": rule["recommended_budget"],
                "reason": rule["reason"],
                "priority": rec.priority,
                "status": rec.status,
                "metrics": {
                    "roas": item["roas"],
                    "cpa": item["cpa"],
                    "ctr": item["ctr"],
                    "conversion_rate": item["conversion_rate"],
                },
                "created_at": rec.created_at.isoformat(),
            }
        )

    await log_audit_event(
        db,
        action="budget_recommendations_generated",
        resource_type="recommendation",
        organization_id=ctx.organization.id,
        user_id=ctx.user.id,
        details={"count": len(created_items)},
    )
    await db.commit()
    return created_items


@router.get("/recommendations")
async def list_budget_recommendations(
    ctx: OrgContext = Depends(get_org_context),
    db: AsyncSession = Depends(get_db),
) -> list[dict]:
    rows = (
        await db.scalars(
            select(Recommendation)
            .where(Recommendation.organization_id == ctx.organization.id)
            .order_by(Recommendation.created_at.desc())
        )
    ).all()

    out = []
    for r in rows:
        ev = r.evidence or {}
        if ev.get("category") != "budget_allocation":
            continue
        out.append(
            {
                "id": str(r.id),
                "campaign_id": str(r.campaign_id) if r.campaign_id else None,
                "campaign_name": ev.get("campaign_name", r.problem),
                "action_type": ev.get("action_type", "no_change"),
                "current_budget": float(ev.get("current_budget", 0.0)),
                "recommended_budget": float(ev.get("recommended_budget", 0.0)),
                "reason": r.explanation,
                "priority": r.priority,
                "status": r.status,
                "metrics": {
                    "roas": ev.get("roas", 0.0),
                    "cpa": ev.get("cpa", 0.0),
                    "ctr": ev.get("ctr", 0.0),
                    "conversion_rate": ev.get("conversion_rate", 0.0),
                },
                "reviewed_at": r.reviewed_at.isoformat() if r.reviewed_at else None,
                "created_at": r.created_at.isoformat(),
            }
        )
    return out


@router.patch("/recommendations/{rec_id}/review")
async def review_budget_recommendation(
    rec_id: uuid.UUID,
    payload: BudgetReviewRequest,
    ctx: OrgContext = Depends(require_roles("owner", "admin", "analyst")),
    db: AsyncSession = Depends(get_db),
) -> dict:
    rec = await db.scalar(
        select(Recommendation).where(
            Recommendation.id == rec_id,
            Recommendation.organization_id == ctx.organization.id,
        )
    )
    if not rec:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Recommendation not found")

    rec.status = payload.decision
    rec.reviewed_by = ctx.user.id
    rec.reviewed_at = datetime.now(timezone.utc)

    # Only update internal tracking budget if explicitly approved AND requested
    if payload.decision == "approved" and payload.apply_to_internal_tracking and rec.campaign_id:
        camp = await db.scalar(
            select(Campaign).where(
                Campaign.id == rec.campaign_id,
                Campaign.organization_id == ctx.organization.id,
            )
        )
        if camp:
            new_b = Decimal(str(max(0.0, float((rec.evidence or {}).get("recommended_budget", 0.0)))))
            camp.total_budget = new_b

    await log_audit_event(
        db,
        action=f"budget_recommendation_{payload.decision}",
        resource_type="recommendation",
        organization_id=ctx.organization.id,
        user_id=ctx.user.id,
        resource_id=str(rec.id),
        details={"applied_internal": payload.apply_to_internal_tracking},
    )
    await db.commit()
    return {
        "id": str(rec.id),
        "status": rec.status,
        "reviewed_at": rec.reviewed_at.isoformat() if rec.reviewed_at else None,
    }
