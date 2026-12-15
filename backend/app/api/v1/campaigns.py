import uuid
from datetime import date
from typing import Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import asc, desc, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import log_audit_event
from app.core.database import get_db
from app.core.deps import OrgContext, get_org_context, require_roles
from app.models.campaigns import AdMetricDaily, Campaign
from app.models.intelligence import AuditLog
from app.models.ml import Recommendation
from app.services.analytics import compute_kpis_from_sums, safe_div
from app.schemas.campaigns import (
    CampaignCreateRequest,
    CampaignListResponse,
    CampaignResponse,
    CampaignUpdateRequest,
)

router = APIRouter(prefix="/campaigns", tags=["Campaigns"])


@router.get("", response_model=CampaignListResponse)
async def list_campaigns(
    search: Optional[str] = Query(default=None),
    platform: Optional[str] = Query(default=None),
    status_filter: Optional[str] = Query(default=None, alias="status"),
    objective: Optional[str] = Query(default=None),
    start_date_from: Optional[date] = Query(default=None),
    start_date_to: Optional[date] = Query(default=None),
    sort_by: Literal["created_at", "name", "total_budget", "start_date"] = Query(default="created_at"),
    sort_order: Literal["asc", "desc"] = Query(default="desc"),
    ctx: OrgContext = Depends(get_org_context),
    db: AsyncSession = Depends(get_db),
) -> CampaignListResponse:
    stmt = select(Campaign).where(Campaign.organization_id == ctx.organization.id)
    if search:
        pattern = f"%{search.strip()}%"
        stmt = stmt.where(
            or_(
                Campaign.name.ilike(pattern),
                Campaign.product_or_service.ilike(pattern),
            )
        )
    if platform:
        stmt = stmt.where(Campaign.platform == platform)
    if status_filter:
        stmt = stmt.where(Campaign.status == status_filter)
    if objective:
        stmt = stmt.where(Campaign.objective == objective)
    if start_date_from:
        stmt = stmt.where(Campaign.start_date >= start_date_from)
    if start_date_to:
        stmt = stmt.where(Campaign.start_date <= start_date_to)

    sort_col = getattr(Campaign, sort_by)
    stmt = stmt.order_by(asc(sort_col) if sort_order == "asc" else desc(sort_col))

    items = (await db.scalars(stmt)).all()
    return CampaignListResponse(
        items=[CampaignResponse.model_validate(c) for c in items],
        total=len(items),
    )


@router.post("", response_model=CampaignResponse, status_code=status.HTTP_201_CREATED)
async def create_campaign(
    payload: CampaignCreateRequest,
    ctx: OrgContext = Depends(require_roles("owner", "admin", "analyst")),
    db: AsyncSession = Depends(get_db),
) -> CampaignResponse:
    campaign = Campaign(
        organization_id=ctx.organization.id,
        created_by=ctx.user.id,
        is_demo=False,
        **payload.model_dump(),
    )
    db.add(campaign)
    await db.flush()
    await log_audit_event(
        db,
        action="campaign_created",
        resource_type="campaign",
        organization_id=ctx.organization.id,
        user_id=ctx.user.id,
        resource_id=str(campaign.id),
        details={"name": campaign.name, "platform": campaign.platform},
    )
    await db.commit()
    await db.refresh(campaign)
    return CampaignResponse.model_validate(campaign)


@router.get("/{campaign_id}", response_model=CampaignResponse)
async def get_campaign(
    campaign_id: uuid.UUID,
    ctx: OrgContext = Depends(get_org_context),
    db: AsyncSession = Depends(get_db),
) -> CampaignResponse:
    campaign = await db.scalar(
        select(Campaign).where(
            Campaign.id == campaign_id,
            Campaign.organization_id == ctx.organization.id,
        )
    )
    if not campaign:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Campaign not found")
    return CampaignResponse.model_validate(campaign)


@router.get("/{campaign_id}/details")
async def get_campaign_details(
    campaign_id: uuid.UUID,
    ctx: OrgContext = Depends(get_org_context),
    db: AsyncSession = Depends(get_db),
) -> dict:
    campaign = await db.scalar(
        select(Campaign).where(
            Campaign.id == campaign_id,
            Campaign.organization_id == ctx.organization.id,
        )
    )
    if not campaign:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Campaign not found")

    daily_rows = (
        await db.scalars(
            select(AdMetricDaily)
            .where(AdMetricDaily.campaign_id == campaign.id)
            .order_by(AdMetricDaily.metric_date.asc())
        )
    ).all()

    total_impr = sum(r.impressions for r in daily_rows)
    total_reach = sum(r.reach for r in daily_rows)
    total_clicks = sum(r.clicks for r in daily_rows)
    total_spend = sum(float(r.spend) for r in daily_rows)
    total_conv = sum(r.conversions for r in daily_rows)
    total_rev = sum(float(r.conversion_value) for r in daily_rows)

    kpis = compute_kpis_from_sums(
        impressions=total_impr,
        reach=total_reach,
        clicks=total_clicks,
        spend=total_spend,
        conversions=total_conv,
        conversion_value=total_rev,
        has_demo_data=any(r.is_demo for r in daily_rows),
        has_imported_data=any(not r.is_demo for r in daily_rows),
    )

    history = [
        {
            "date": r.metric_date.isoformat(),
            "impressions": r.impressions,
            "clicks": r.clicks,
            "spend": round(float(r.spend), 2),
            "conversions": r.conversions,
            "revenue": round(float(r.conversion_value), 2),
            "ctr": safe_div(r.clicks, r.impressions, 100.0),
            "roas": safe_div(float(r.conversion_value), float(r.spend)),
        }
        for r in daily_rows
    ]

    recs = (
        await db.scalars(
            select(Recommendation)
            .where(
                Recommendation.organization_id == ctx.organization.id,
                Recommendation.campaign_id == campaign.id,
            )
            .order_by(Recommendation.created_at.desc())
            .limit(5)
        )
    ).all()

    activity = (
        await db.scalars(
            select(AuditLog)
            .where(
                AuditLog.organization_id == ctx.organization.id,
                AuditLog.resource_id == str(campaign.id),
            )
            .order_by(AuditLog.created_at.desc())
            .limit(10)
        )
    ).all()

    return {
        "campaign": CampaignResponse.model_validate(campaign).model_dump(mode="json"),
        "kpis": kpis,
        "history": history,
        "recommendations": [
            {
                "id": str(r.id),
                "problem": r.problem,
                "explanation": r.explanation,
                "suggested_action": r.suggested_action,
                "priority": r.priority,
                "status": r.status,
                "confidence_note": r.confidence_note,
            }
            for r in recs
        ],
        "activity": [
            {
                "id": str(a.id),
                "action": a.action,
                "created_at": a.created_at.isoformat(),
                "details": a.details or {},
            }
            for a in activity
        ],
    }


@router.patch("/{campaign_id}", response_model=CampaignResponse)
async def update_campaign(
    campaign_id: uuid.UUID,
    payload: CampaignUpdateRequest,
    ctx: OrgContext = Depends(require_roles("owner", "admin", "analyst")),
    db: AsyncSession = Depends(get_db),
) -> CampaignResponse:
    campaign = await db.scalar(
        select(Campaign).where(
            Campaign.id == campaign_id,
            Campaign.organization_id == ctx.organization.id,
        )
    )
    if not campaign:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Campaign not found")

    updates = payload.model_dump(exclude_unset=True)
    new_start = updates.get("start_date", campaign.start_date)
    new_end = updates.get("end_date", campaign.end_date)
    if new_end is not None and new_end < new_start:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="end_date cannot be earlier than start_date",
        )
    new_total = updates.get("total_budget", campaign.total_budget)
    new_daily = updates.get("daily_budget", campaign.daily_budget)
    if new_total > 0 and new_daily > new_total:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="daily_budget cannot exceed total_budget",
        )

    for k, v in updates.items():
        setattr(campaign, k, v)

    await log_audit_event(
        db,
        action="campaign_updated",
        resource_type="campaign",
        organization_id=ctx.organization.id,
        user_id=ctx.user.id,
        resource_id=str(campaign.id),
        details={"updated_fields": list(updates.keys())},
    )
    await db.commit()
    await db.refresh(campaign)
    return CampaignResponse.model_validate(campaign)


@router.delete("/{campaign_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_or_archive_campaign(
    campaign_id: uuid.UUID,
    archive_only: bool = Query(default=True),
    ctx: OrgContext = Depends(require_roles("owner", "admin")),
    db: AsyncSession = Depends(get_db),
) -> None:
    campaign = await db.scalar(
        select(Campaign).where(
            Campaign.id == campaign_id,
            Campaign.organization_id == ctx.organization.id,
        )
    )
    if not campaign:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Campaign not found")

    if archive_only:
        campaign.status = "archived"
        action = "campaign_archived"
    else:
        await db.delete(campaign)
        action = "campaign_deleted"

    await log_audit_event(
        db,
        action=action,
        resource_type="campaign",
        organization_id=ctx.organization.id,
        user_id=ctx.user.id,
        resource_id=str(campaign_id),
    )
    await db.commit()
