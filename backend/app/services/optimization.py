import json
import uuid
from datetime import datetime, timezone
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.ml.anomaly.detector import detect_metric_anomalies
from app.models.campaigns import AdMetricDaily, Campaign
from app.models.ml import Recommendation
from app.services.analytics import safe_div
from app.services.openai_service import OptimizationExplanationSchema, call_structured_responses_api


async def run_hybrid_optimization_analysis(
    db: AsyncSession,
    organization_id: uuid.UUID,
) -> list[Recommendation]:
    """Combine deterministic rules + Isolation Forest anomaly detection + OpenAI structured explanations."""
    campaigns = (
        await db.scalars(
            select(Campaign).where(
                Campaign.organization_id == organization_id,
                Campaign.status.in_(["active", "paused"]),
            )
        )
    ).all()

    daily_rows = (
        await db.execute(
            select(
                AdMetricDaily.campaign_id,
                Campaign.name,
                AdMetricDaily.metric_date,
                AdMetricDaily.impressions,
                AdMetricDaily.clicks,
                AdMetricDaily.spend,
                AdMetricDaily.conversions,
                AdMetricDaily.conversion_value,
            )
            .join(Campaign, Campaign.id == AdMetricDaily.campaign_id)
            .where(AdMetricDaily.organization_id == organization_id)
            .order_by(AdMetricDaily.metric_date.asc())
        )
    ).all()

    raw_daily = [
        {
            "campaign_id": r[0],
            "campaign_name": r[1],
            "metric_date": r[2].isoformat(),
            "impressions": int(r[3]),
            "clicks": int(r[4]),
            "spend": float(r[5]),
            "conversions": int(r[6]),
            "conversion_value": float(r[7]),
        }
        for r in daily_rows
    ]
    anomalies = detect_metric_anomalies(raw_daily)
    anomaly_by_camp = {a["campaign_id"]: a for a in anomalies}

    created: list[Recommendation] = []
    for camp in campaigns:
        agg = (
            await db.execute(
                select(
                    func.coalesce(func.sum(AdMetricDaily.impressions), 0),
                    func.coalesce(func.sum(AdMetricDaily.clicks), 0),
                    func.coalesce(func.sum(AdMetricDaily.spend), 0),
                    func.coalesce(func.sum(AdMetricDaily.conversions), 0),
                    func.coalesce(func.sum(AdMetricDaily.conversion_value), 0),
                ).where(AdMetricDaily.campaign_id == camp.id)
            )
        ).one()

        impr, clicks, spend, conv, rev = int(agg[0]), int(agg[1]), float(agg[2]), int(agg[3]), float(agg[4])
        if impr == 0 and spend == 0:
            continue

        ctr = safe_div(clicks, impr, 100.0)
        cpc = safe_div(spend, clicks)
        cpa = safe_div(spend, conv)
        roas = safe_div(rev, spend)

        issues: list[tuple[str, str]] = []
        if spend > 100 and conv == 0:
            issues.append(("Spend with zero conversions", "high"))
        if impr >= 1000 and ctr < 0.8:
            issues.append((f"Low CTR ({ctr:.2f}%)", "high" if ctr < 0.5 else "medium"))
        if camp.target_cpa and conv > 0 and cpa > float(camp.target_cpa) * 1.2:
            issues.append((f"CPA (${cpa:.2f}) exceeds target (${float(camp.target_cpa):.2f})", "high"))
        if camp.target_roas and spend > 0 and roas < float(camp.target_roas) * 0.8:
            issues.append((f"ROAS ({roas:.2f}x) below target ({float(camp.target_roas):.2f}x)", "medium"))
        if str(camp.id) in anomaly_by_camp:
            issues.append(("Isolation Forest anomaly detected in daily spend/CTR", "medium"))

        if not issues:
            continue

        primary_problem, priority = issues[0]
        evidence: dict[str, Any] = {
            "campaign_name": camp.name,
            "platform": camp.platform,
            "impressions": impr,
            "clicks": clicks,
            "spend": round(spend, 2),
            "conversions": conv,
            "ctr": round(ctr, 2),
            "cpc": round(cpc, 2),
            "cpa": round(cpa, 2),
            "roas": round(roas, 2),
            "all_flags": [i[0] for i in issues],
        }
        if str(camp.id) in anomaly_by_camp:
            evidence["anomaly"] = anomaly_by_camp[str(camp.id)]

        demo_payload = {
            "problem_identified": primary_problem,
            "why_it_happened": (
                f"On {camp.platform.replace('_', ' ').title()}, engagement and conversion efficiency diverged from campaign targets "
                f"(CTR {ctr:.2f}%, CPA ${cpa:.2f}, ROAS {roas:.2f}x)."
            ),
            "explanation": (
                f"1. Problem: {primary_problem}. "
                f"2. Why it happened: Creative or audience alignment on {camp.platform.replace('_', ' ').title()} produced {clicks:,} clicks from {impr:,} impressions ({ctr:.2f}% CTR) and {conv} conversions. "
                f"3. Recommended action: Tighten audience targeting and test fresh ad copy variations before scaling spend. "
                f"4. Supporting data: ${spend:,.2f} spend, {impr:,} impressions, {clicks:,} clicks, {conv} conversions, ROAS {roas:.2f}x."
            ),
            "suggested_action": (
                "Review ad creative relevance, pause low-CTR placements, and test a tighter audience segment. "
                "Human approval is required before any budget or status change."
            ),
            "supporting_data": f"${spend:,.2f} spend • {impr:,} impressions • {clicks:,} clicks • {conv} conversions • {roas:.2f}x ROAS",
            "confidence_note": (
                f"Derived from {impr:,} impressions and ${spend:,.2f} spend. "
                "Requires human review; system never auto-mutates live budgets."
            ),
        }

        structured = call_structured_responses_api(
            system_prompt=(
                "You are a performance marketing analyst. Explain (1) what problem was identified, "
                "(2) why it happened, (3) what action is recommended, and (4) what data supports it using only the provided metrics. "
                "Never fabricate uplift percentages or auto-change budgets."
            ),
            user_prompt=f"Analyze campaign issue '{primary_problem}' with evidence: {json.dumps(evidence)}",
            schema=OptimizationExplanationSchema,
            demo_payload=demo_payload,
        )

        evidence["structured_4part"] = {
            "problem_identified": structured.problem_identified,
            "why_it_happened": structured.why_it_happened,
            "recommended_action": structured.suggested_action,
            "supporting_data": structured.supporting_data,
        }

        rec = Recommendation(
            organization_id=organization_id,
            campaign_id=camp.id,
            problem=f"{camp.name}: {primary_problem}",
            evidence=evidence,
            explanation=structured.explanation,
            suggested_action=structured.suggested_action,
            priority=priority,
            confidence_note=structured.confidence_note,
            status="pending",
        )
        db.add(rec)
        created.append(rec)

    await db.commit()
    for r in created:
        await db.refresh(r)
    return created
