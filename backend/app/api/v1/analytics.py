import uuid
from datetime import date
from typing import Literal, Optional

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.deps import OrgContext, get_org_context
from app.schemas.analytics import (
    AnalyticsOverviewResponse,
    AnalyticsPlatformsResponse,
    AnalyticsTrendsResponse,
)
from app.services.analytics import (
    get_analytics_overview,
    get_analytics_platforms,
    get_analytics_trends,
)

router = APIRouter(prefix="/analytics", tags=["Analytics"])


@router.get("/overview", response_model=AnalyticsOverviewResponse)
async def analytics_overview(
    start_date: Optional[date] = Query(default=None),
    end_date: Optional[date] = Query(default=None),
    platform: Optional[str] = Query(default=None),
    ctx: OrgContext = Depends(get_org_context),
    db: AsyncSession = Depends(get_db),
) -> AnalyticsOverviewResponse:
    data = await get_analytics_overview(db, ctx.organization.id, start_date, end_date, platform)
    return AnalyticsOverviewResponse(**data)


@router.get("/trends", response_model=AnalyticsTrendsResponse)
async def analytics_trends(
    granularity: Literal["daily", "monthly"] = Query(default="daily"),
    start_date: Optional[date] = Query(default=None),
    end_date: Optional[date] = Query(default=None),
    platform: Optional[str] = Query(default=None),
    campaign_id: Optional[uuid.UUID] = Query(default=None),
    ctx: OrgContext = Depends(get_org_context),
    db: AsyncSession = Depends(get_db),
) -> AnalyticsTrendsResponse:
    data = await get_analytics_trends(
        db, ctx.organization.id, granularity, start_date, end_date, platform, campaign_id
    )
    return AnalyticsTrendsResponse(**data)


@router.get("/platforms", response_model=AnalyticsPlatformsResponse)
async def analytics_platforms(
    start_date: Optional[date] = Query(default=None),
    end_date: Optional[date] = Query(default=None),
    ctx: OrgContext = Depends(get_org_context),
    db: AsyncSession = Depends(get_db),
) -> AnalyticsPlatformsResponse:
    data = await get_analytics_platforms(db, ctx.organization.id, start_date, end_date)
    return AnalyticsPlatformsResponse(**data)
