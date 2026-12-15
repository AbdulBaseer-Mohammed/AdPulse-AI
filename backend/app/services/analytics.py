import uuid
from datetime import date, timedelta
from typing import Optional

from sqlalchemy import case, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.campaigns import AdMetricDaily, Campaign
from app.models.intelligence import AuditLog


def safe_div(numerator: float, denominator: float, multiplier: float = 1.0) -> float:
    if not denominator or denominator == 0:
        return 0.0
    return round((numerator / denominator) * multiplier, 4)


def compute_kpis_from_sums(
    impressions: int,
    reach: int,
    clicks: int,
    spend: float,
    conversions: int,
    conversion_value: float,
    has_demo_data: bool = False,
    has_imported_data: bool = False,
) -> dict:
    """Compute all marketing KPIs strictly from aggregate sums with zero-division safety."""
    return {
        "impressions": int(impressions or 0),
        "reach": int(reach or 0),
        "clicks": int(clicks or 0),
        "spend": round(float(spend or 0.0), 4),
        "conversions": int(conversions or 0),
        "conversion_value": round(float(conversion_value or 0.0), 4),
        "ctr": safe_div(float(clicks or 0), float(impressions or 0), 100.0),
        "cpc": safe_div(float(spend or 0.0), float(clicks or 0)),
        "cpa": safe_div(float(spend or 0.0), float(conversions or 0)),
        "cpm": safe_div(float(spend or 0.0), float(impressions or 0), 1000.0),
        "conversion_rate": safe_div(float(conversions or 0), float(clicks or 0), 100.0),
        "roas": safe_div(float(conversion_value or 0.0), float(spend or 0.0)),
        "has_demo_data": has_demo_data,
        "has_imported_data": has_imported_data,
    }


def _apply_metric_filters(
    stmt,
    org_id: uuid.UUID,
    start_date: Optional[date],
    end_date: Optional[date],
    platform: Optional[str],
    campaign_id: Optional[uuid.UUID] = None,
):
    stmt = stmt.where(AdMetricDaily.organization_id == org_id)
    if start_date:
        stmt = stmt.where(AdMetricDaily.metric_date >= start_date)
    if end_date:
        stmt = stmt.where(AdMetricDaily.metric_date <= end_date)
    if platform:
        stmt = stmt.where(Campaign.platform == platform)
    if campaign_id:
        stmt = stmt.where(AdMetricDaily.campaign_id == campaign_id)
    return stmt


async def get_analytics_overview(
    db: AsyncSession,
    org_id: uuid.UUID,
    start_date: Optional[date] = None,
    end_date: Optional[date] = None,
    platform: Optional[str] = None,
) -> dict:
    agg_stmt = (
        select(
            func.coalesce(func.sum(AdMetricDaily.impressions), 0),
            func.coalesce(func.sum(AdMetricDaily.reach), 0),
            func.coalesce(func.sum(AdMetricDaily.clicks), 0),
            func.coalesce(func.sum(AdMetricDaily.spend), 0),
            func.coalesce(func.sum(AdMetricDaily.conversions), 0),
            func.coalesce(func.sum(AdMetricDaily.conversion_value), 0),
            func.coalesce(func.max(case((AdMetricDaily.is_demo.is_(True), 1), else_=0)), 0),
            func.coalesce(func.max(case((AdMetricDaily.is_demo.is_(False), 1), else_=0)), 0),
        )
        .select_from(AdMetricDaily)
        .join(Campaign, Campaign.id == AdMetricDaily.campaign_id)
    )
    agg_stmt = _apply_metric_filters(agg_stmt, org_id, start_date, end_date, platform)
    row = (await db.execute(agg_stmt)).one()

    kpis = compute_kpis_from_sums(
        impressions=int(row[0]),
        reach=int(row[1]),
        clicks=int(row[2]),
        spend=float(row[3]),
        conversions=int(row[4]),
        conversion_value=float(row[5]),
        has_demo_data=bool(row[6]),
        has_imported_data=bool(row[7]),
    )

    # Previous-period KPI comparison
    prev_end = (start_date - timedelta(days=1)) if start_date else (date.today() - timedelta(days=30))
    span_days = ((end_date - start_date).days + 1) if (start_date and end_date) else 30
    prev_start = prev_end - timedelta(days=max(1, span_days) - 1)
    prev_stmt = (
        select(
            func.coalesce(func.sum(AdMetricDaily.impressions), 0),
            func.coalesce(func.sum(AdMetricDaily.reach), 0),
            func.coalesce(func.sum(AdMetricDaily.clicks), 0),
            func.coalesce(func.sum(AdMetricDaily.spend), 0),
            func.coalesce(func.sum(AdMetricDaily.conversions), 0),
            func.coalesce(func.sum(AdMetricDaily.conversion_value), 0),
        )
        .select_from(AdMetricDaily)
        .join(Campaign, Campaign.id == AdMetricDaily.campaign_id)
    )
    prev_stmt = _apply_metric_filters(prev_stmt, org_id, prev_start, prev_end, platform)
    pr = (await db.execute(prev_stmt)).one()
    previous_kpis = compute_kpis_from_sums(
        impressions=int(pr[0]),
        reach=int(pr[1]),
        clicks=int(pr[2]),
        spend=float(pr[3]),
        conversions=int(pr[4]),
        conversion_value=float(pr[5]),
        has_demo_data=bool(row[6]),
        has_imported_data=bool(row[7]),
    )

    def _pct_delta(curr: float, prev: float) -> float:
        if prev == 0:
            return 0.0
        return round(((curr - prev) / prev) * 100.0, 1)

    deltas = {
        "spend_pct": _pct_delta(kpis["spend"], previous_kpis["spend"]),
        "conversion_value_pct": _pct_delta(kpis["conversion_value"], previous_kpis["conversion_value"]),
        "roas_pct": _pct_delta(kpis["roas"], previous_kpis["roas"]),
        "conversions_pct": _pct_delta(float(kpis["conversions"]), float(previous_kpis["conversions"])),
        "ctr_pct": _pct_delta(kpis["ctr"], previous_kpis["ctr"]),
        "cpa_pct": _pct_delta(kpis["cpa"], previous_kpis["cpa"]),
    }

    conversion_funnel = [
        {"stage": "Impressions", "value": kpis["impressions"], "rate_from_previous": 100.0},
        {
            "stage": "Clicks",
            "value": kpis["clicks"],
            "rate_from_previous": safe_div(kpis["clicks"], kpis["impressions"], 100.0),
        },
        {
            "stage": "Conversions",
            "value": kpis["conversions"],
            "rate_from_previous": safe_div(kpis["conversions"], kpis["clicks"], 100.0),
        },
    ]

    total_budget = float(
        await db.scalar(
            select(func.coalesce(func.sum(Campaign.total_budget), 0)).where(
                Campaign.organization_id == org_id,
                Campaign.status != "archived",
            )
        )
        or 0.0
    )
    budget_summary = {
        "total_budget": round(total_budget, 2),
        "total_spend": round(kpis["spend"], 2),
        "utilization_pct": safe_div(kpis["spend"], total_budget, 100.0),
    }

    camp_stmt = (
        select(
            Campaign.id,
            Campaign.name,
            Campaign.platform,
            Campaign.status,
            Campaign.is_demo,
            func.coalesce(func.sum(AdMetricDaily.impressions), 0),
            func.coalesce(func.sum(AdMetricDaily.clicks), 0),
            func.coalesce(func.sum(AdMetricDaily.spend), 0),
            func.coalesce(func.sum(AdMetricDaily.conversions), 0),
            func.coalesce(func.sum(AdMetricDaily.conversion_value), 0),
        )
        .select_from(Campaign)
        .outerjoin(AdMetricDaily, AdMetricDaily.campaign_id == Campaign.id)
        .where(Campaign.organization_id == org_id, Campaign.status != "archived")
        .group_by(Campaign.id, Campaign.name, Campaign.platform, Campaign.status, Campaign.is_demo)
    )
    if platform:
        camp_stmt = camp_stmt.where(Campaign.platform == platform)
    if start_date:
        camp_stmt = camp_stmt.where((AdMetricDaily.metric_date >= start_date) | (AdMetricDaily.id.is_(None)))
    if end_date:
        camp_stmt = camp_stmt.where((AdMetricDaily.metric_date <= end_date) | (AdMetricDaily.id.is_(None)))

    camp_rows = (await db.execute(camp_stmt)).all()
    perf_items = []
    for r in camp_rows:
        impr, clicks, spend, conv, rev = int(r[5]), int(r[6]), float(r[7]), int(r[8]), float(r[9])
        perf_items.append(
            {
                "campaign_id": r[0],
                "name": r[1],
                "platform": r[2],
                "status": r[3],
                "is_demo": bool(r[4]),
                "impressions": impr,
                "clicks": clicks,
                "spend": round(spend, 2),
                "conversions": conv,
                "conversion_value": round(rev, 2),
                "ctr": safe_div(clicks, impr, 100.0),
                "cpc": safe_div(spend, clicks),
                "cpa": safe_div(spend, conv),
                "roas": safe_div(rev, spend),
            }
        )

    with_spend = [c for c in perf_items if c["spend"] > 0]
    top_campaigns = sorted(with_spend, key=lambda x: (x["roas"], x["conversions"]), reverse=True)[:10]
    underperforming = sorted(with_spend, key=lambda x: (x["roas"], -x["spend"]))[:10]

    insights: list[dict] = []
    if deltas["cpa_pct"] > 10.0 and kpis["conversions"] > 0:
        insights.append({
            "severity": "warning",
            "title": "Rising Cost Per Acquisition (CPA)",
            "summary": f"CPA increased by {deltas['cpa_pct']:.1f}% compared to the prior period. Review ad relevance and audience saturation.",
            "metric_context": f"Current CPA: {kpis['cpa']:.2f} | Prior CPA: {previous_kpis['cpa']:.2f}",
        })
    if deltas["spend_pct"] > 15.0:
        insights.append({
            "severity": "info",
            "title": "Advertising Spend Acceleration",
            "summary": f"Total spend rose {deltas['spend_pct']:.1f}% vs. the prior period. Verify that incremental spend is driving proportional conversions.",
            "metric_context": f"Current Spend: {kpis['spend']:.2f} | ROAS: {kpis['roas']:.2f}x",
        })
    if deltas["conversions_pct"] < -10.0:
        insights.append({
            "severity": "critical",
            "title": "Declining Conversion Volume",
            "summary": f"Conversions dropped {abs(deltas['conversions_pct']):.1f}% vs. the prior period. Audit landing pages and high-spend creatives.",
            "metric_context": f"Current Conv: {kpis['conversions']} | Prior Conv: {previous_kpis['conversions']}",
        })
    poor_roas = [c for c in with_spend if c["roas"] < 2.0]
    if poor_roas:
        worst = poor_roas[0]
        insights.append({
            "severity": "warning",
            "title": f"Low ROAS Alert: {worst['name']}",
            "summary": f"'{worst['name']}' is returning {worst['roas']:.2f}x ROAS on {worst['spend']:,.2f} spend. Consider pausing weak placements.",
            "metric_context": f"CTR: {worst['ctr']:.2f}% | Conversions: {worst['conversions']}",
        })
    if top_campaigns:
        best = top_campaigns[0]
        insights.append({
            "severity": "positive",
            "title": f"Top Performer: {best['name']}",
            "summary": f"Leading campaign achieved {best['roas']:.2f}x ROAS with {best['conversions']} conversions.",
            "metric_context": f"Channel: {best['platform']} | CTR: {best['ctr']:.2f}%",
        })

    activity_rows = (
        await db.scalars(
            select(AuditLog)
            .where(AuditLog.organization_id == org_id)
            .order_by(AuditLog.created_at.desc())
            .limit(8)
        )
    ).all()

    return {
        "kpis": kpis,
        "previous_kpis": previous_kpis,
        "deltas": deltas,
        "conversion_funnel": conversion_funnel,
        "budget_summary": budget_summary,
        "insights": insights,
        "top_campaigns": top_campaigns,
        "underperforming_campaigns": underperforming,
        "recent_activity": [
            {
                "id": a.id,
                "action": a.action,
                "resource_type": a.resource_type,
                "created_at": a.created_at,
                "details": a.details or {},
            }
            for a in activity_rows
        ],
    }


async def get_analytics_trends(
    db: AsyncSession,
    org_id: uuid.UUID,
    granularity: str = "daily",
    start_date: Optional[date] = None,
    end_date: Optional[date] = None,
    platform: Optional[str] = None,
    campaign_id: Optional[uuid.UUID] = None,
) -> dict:
    stmt = (
        select(
            AdMetricDaily.metric_date,
            func.coalesce(func.sum(AdMetricDaily.impressions), 0),
            func.coalesce(func.sum(AdMetricDaily.clicks), 0),
            func.coalesce(func.sum(AdMetricDaily.spend), 0),
            func.coalesce(func.sum(AdMetricDaily.conversions), 0),
            func.coalesce(func.sum(AdMetricDaily.conversion_value), 0),
        )
        .select_from(AdMetricDaily)
        .join(Campaign, Campaign.id == AdMetricDaily.campaign_id)
    )
    stmt = _apply_metric_filters(stmt, org_id, start_date, end_date, platform, campaign_id)
    stmt = stmt.group_by(AdMetricDaily.metric_date).order_by(AdMetricDaily.metric_date.asc())
    rows = (await db.execute(stmt)).all()

    buckets: dict[str, dict] = {}
    for r in rows:
        d: date = r[0]
        key = d.strftime("%Y-%m") if granularity == "monthly" else d.isoformat()
        b = buckets.setdefault(
            key,
            {"impressions": 0, "clicks": 0, "spend": 0.0, "conversions": 0, "conversion_value": 0.0},
        )
        b["impressions"] += int(r[1])
        b["clicks"] += int(r[2])
        b["spend"] += float(r[3])
        b["conversions"] += int(r[4])
        b["conversion_value"] += float(r[5])

    points = []
    for period, b in buckets.items():
        points.append(
            {
                "period": period,
                "impressions": b["impressions"],
                "clicks": b["clicks"],
                "spend": round(b["spend"], 2),
                "conversions": b["conversions"],
                "conversion_value": round(b["conversion_value"], 2),
                "ctr": safe_div(b["clicks"], b["impressions"], 100.0),
                "roas": safe_div(b["conversion_value"], b["spend"]),
            }
        )

    return {"granularity": granularity, "points": points}


async def get_analytics_platforms(
    db: AsyncSession,
    org_id: uuid.UUID,
    start_date: Optional[date] = None,
    end_date: Optional[date] = None,
) -> dict:
    stmt = (
        select(
            Campaign.platform,
            func.coalesce(func.sum(AdMetricDaily.impressions), 0),
            func.coalesce(func.sum(AdMetricDaily.clicks), 0),
            func.coalesce(func.sum(AdMetricDaily.spend), 0),
            func.coalesce(func.sum(AdMetricDaily.conversions), 0),
            func.coalesce(func.sum(AdMetricDaily.conversion_value), 0),
        )
        .select_from(AdMetricDaily)
        .join(Campaign, Campaign.id == AdMetricDaily.campaign_id)
    )
    stmt = _apply_metric_filters(stmt, org_id, start_date, end_date, None)
    stmt = stmt.group_by(Campaign.platform).order_by(func.sum(AdMetricDaily.spend).desc())
    rows = (await db.execute(stmt)).all()

    platforms = []
    for r in rows:
        impr, clicks, spend, conv, rev = int(r[1]), int(r[2]), float(r[3]), int(r[4]), float(r[5])
        platforms.append(
            {
                "platform": r[0],
                "impressions": impr,
                "clicks": clicks,
                "spend": round(spend, 2),
                "conversions": conv,
                "conversion_value": round(rev, 2),
                "ctr": safe_div(clicks, impr, 100.0),
                "cpc": safe_div(spend, clicks),
                "cpa": safe_div(spend, conv),
                "roas": safe_div(rev, spend),
            }
        )
    return {"platforms": platforms}
