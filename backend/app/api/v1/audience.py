import uuid
from datetime import date, datetime, timedelta
from typing import Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile, status
from pydantic import BaseModel
from sqlalchemy import case, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import log_audit_event
from app.core.database import get_db
from app.core.deps import OrgContext, get_org_context, require_roles
from app.ml.audience.clustering import (
    cluster_campaign_behavior_rows,
    get_segment_recommendation,
    run_audience_clustering,
)
from app.models.campaigns import AdMetricDaily
from app.models.ml import AudienceDataset, AudienceSegment
from app.services.analytics import safe_div

router = APIRouter(prefix="/audience", tags=["Audience Intelligence"])


class AudienceSegmentResponse(BaseModel):
    id: uuid.UUID
    cluster_index: int
    label: str
    profile_summary: str
    size: int
    metrics_summary: dict
    recommended_action: str = ""

    model_config = {"from_attributes": True}


class AudienceDatasetResponse(BaseModel):
    id: uuid.UUID
    name: str
    row_count: int
    feature_columns: list
    silhouette_score: float | None
    is_demo: bool
    created_at: datetime
    segments: list[AudienceSegmentResponse]


def _serialize_segment(s: AudienceSegment) -> AudienceSegmentResponse:
    summary = dict(s.metrics_summary or {})
    rec = str(summary.get("recommended_action") or get_segment_recommendation(s.label))
    return AudienceSegmentResponse(
        id=s.id,
        cluster_index=s.cluster_index,
        label=s.label,
        profile_summary=s.profile_summary,
        size=s.size,
        metrics_summary=summary,
        recommended_action=rec,
    )


@router.get("/overview")
async def get_audience_overview(
    campaign_id: Optional[uuid.UUID] = Query(default=None),
    start_date: Optional[date] = Query(default=None),
    end_date: Optional[date] = Query(default=None),
    min_engagement: Optional[float] = Query(default=None, ge=0, le=100),
    segment_label: Optional[str] = Query(default=None),
    ctx: OrgContext = Depends(get_org_context),
    db: AsyncSession = Depends(get_db),
) -> dict:
    stmt = select(
        func.coalesce(func.sum(AdMetricDaily.reach), 0),
        func.coalesce(func.sum(AdMetricDaily.impressions), 0),
        func.coalesce(func.sum(AdMetricDaily.clicks), 0),
        func.coalesce(func.sum(AdMetricDaily.conversions), 0),
        func.coalesce(func.max(case((AdMetricDaily.is_demo.is_(True), 1), else_=0)), 0),
        func.coalesce(func.max(case((AdMetricDaily.is_demo.is_(False), 1), else_=0)), 0),
    ).where(AdMetricDaily.organization_id == ctx.organization.id)
    if campaign_id:
        stmt = stmt.where(AdMetricDaily.campaign_id == campaign_id)
    if start_date:
        stmt = stmt.where(AdMetricDaily.metric_date >= start_date)
    if end_date:
        stmt = stmt.where(AdMetricDaily.metric_date <= end_date)

    row = (await db.execute(stmt)).one()
    reach, impr, clicks, conv = int(row[0]), int(row[1]), int(row[2]), int(row[3])
    total_audience = reach if reach > 0 else impr
    active_users = clicks + conv
    engagement_rate = safe_div(clicks, impr, 100.0)

    # Prior period audience growth
    prev_end = (start_date - timedelta(days=1)) if start_date else (date.today() - timedelta(days=30))
    span_days = ((end_date - start_date).days + 1) if (start_date and end_date) else 30
    prev_start = prev_end - timedelta(days=max(1, span_days) - 1)
    prev_stmt = select(
        func.coalesce(func.sum(AdMetricDaily.reach), 0),
        func.coalesce(func.sum(AdMetricDaily.impressions), 0),
    ).where(
        AdMetricDaily.organization_id == ctx.organization.id,
        AdMetricDaily.metric_date >= prev_start,
        AdMetricDaily.metric_date <= prev_end,
    )
    if campaign_id:
        prev_stmt = prev_stmt.where(AdMetricDaily.campaign_id == campaign_id)
    pr = (await db.execute(prev_stmt)).one()
    prev_audience = int(pr[0]) if int(pr[0]) > 0 else int(pr[1])
    growth_pct = round(((total_audience - prev_audience) / prev_audience) * 100.0, 1) if prev_audience > 0 else 0.0

    # Daily reach & engagement trend
    trend_stmt = (
        select(
            AdMetricDaily.metric_date,
            func.coalesce(func.sum(AdMetricDaily.reach), 0),
            func.coalesce(func.sum(AdMetricDaily.clicks), 0),
            func.coalesce(func.sum(AdMetricDaily.conversions), 0),
        )
        .where(AdMetricDaily.organization_id == ctx.organization.id)
        .group_by(AdMetricDaily.metric_date)
        .order_by(AdMetricDaily.metric_date.asc())
    )
    if campaign_id:
        trend_stmt = trend_stmt.where(AdMetricDaily.campaign_id == campaign_id)
    if start_date:
        trend_stmt = trend_stmt.where(AdMetricDaily.metric_date >= start_date)
    if end_date:
        trend_stmt = trend_stmt.where(AdMetricDaily.metric_date <= end_date)

    trend_rows = (await db.execute(trend_stmt)).all()
    reach_trend = [
        {
            "date": r[0].isoformat(),
            "reach": int(r[1]),
            "active_users": int(r[2]) + int(r[3]),
            "conversions": int(r[3]),
        }
        for r in trend_rows[-30:]
    ]

    # Latest dataset & filtered segments
    latest_ds = await db.scalar(
        select(AudienceDataset)
        .where(AudienceDataset.organization_id == ctx.organization.id)
        .order_by(AudienceDataset.created_at.desc())
        .limit(1)
    )
    segments_out: list[AudienceSegmentResponse] = []
    if latest_ds:
        segs = (
            await db.scalars(
                select(AudienceSegment)
                .where(
                    AudienceSegment.dataset_id == latest_ds.id,
                    AudienceSegment.organization_id == ctx.organization.id,
                )
                .order_by(AudienceSegment.cluster_index.asc())
            )
        ).all()
        for s in segs:
            serialized = _serialize_segment(s)
            eng_val = float(
                serialized.metrics_summary.get("avg_engagement_score")
                or serialized.metrics_summary.get("engagement")
                or 0.0
            )
            if min_engagement is not None and eng_val < min_engagement:
                continue
            if segment_label and segment_label.lower() not in serialized.label.lower():
                continue
            segments_out.append(serialized)

    return {
        "kpis": {
            "total_audience": total_audience,
            "active_users": active_users,
            "engagement_rate": round(engagement_rate, 2),
            "audience_growth_pct": growth_pct,
            "has_demo_data": bool(row[4]),
            "has_imported_data": bool(row[5]),
        },
        "reach_trend": reach_trend,
        "active_dataset": {
            "id": str(latest_ds.id),
            "name": latest_ds.name,
            "row_count": latest_ds.row_count,
            "silhouette_score": latest_ds.silhouette_score,
            "is_demo": latest_ds.is_demo,
            "created_at": latest_ds.created_at.isoformat(),
            "segments": [s.model_dump() for s in segments_out],
        }
        if latest_ds
        else None,
    }


@router.post("/cluster-campaigns", response_model=AudienceDatasetResponse, status_code=status.HTTP_201_CREATED)
async def cluster_stored_campaign_metrics(
    campaign_id: Optional[uuid.UUID] = Query(default=None),
    ctx: OrgContext = Depends(require_roles("owner", "admin", "analyst")),
    db: AsyncSession = Depends(get_db),
) -> AudienceDatasetResponse:
    """Run K-Means segmentation directly on stored non-sensitive campaign metrics."""
    stmt = select(AdMetricDaily).where(AdMetricDaily.organization_id == ctx.organization.id)
    if campaign_id:
        stmt = stmt.where(AdMetricDaily.campaign_id == campaign_id)
    rows = (await db.scalars(stmt.order_by(AdMetricDaily.metric_date.asc()))).all()

    behavioral_rows = [
        {
            "impressions": r.impressions,
            "clicks": r.clicks,
            "ctr": safe_div(r.clicks, r.impressions, 100.0),
            "conversion_rate": safe_div(r.conversions, r.clicks, 100.0),
            "avg_order_value": safe_div(float(r.conversion_value), r.conversions),
        }
        for r in rows
    ]
    try:
        result = cluster_campaign_behavior_rows(behavioral_rows)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))

    is_demo_only = bool(rows) and all(r.is_demo for r in rows)
    dataset = AudienceDataset(
        organization_id=ctx.organization.id,
        created_by=ctx.user.id,
        name="Campaign Engagement K-Means Segmentation",
        row_count=result["row_count"],
        feature_columns=result["feature_columns"],
        silhouette_score=result["silhouette_score"],
        is_demo=is_demo_only,
    )
    db.add(dataset)
    await db.flush()

    created_segments: list[AudienceSegment] = []
    for seg in result["segments"]:
        s = AudienceSegment(
            dataset_id=dataset.id,
            organization_id=ctx.organization.id,
            cluster_index=seg["cluster_index"],
            label=seg["label"],
            profile_summary=seg["profile_summary"],
            size=seg["size"],
            metrics_summary=seg["metrics_summary"],
        )
        db.add(s)
        created_segments.append(s)

    await log_audit_event(
        db,
        action="audience_campaign_clustered",
        resource_type="audience_dataset",
        organization_id=ctx.organization.id,
        user_id=ctx.user.id,
        resource_id=str(dataset.id),
        details={"rows": dataset.row_count, "silhouette_score": dataset.silhouette_score},
    )
    await db.commit()
    for s in created_segments:
        await db.refresh(s)

    return AudienceDatasetResponse(
        id=dataset.id,
        name=dataset.name,
        row_count=dataset.row_count,
        feature_columns=dataset.feature_columns,
        silhouette_score=dataset.silhouette_score,
        is_demo=dataset.is_demo,
        created_at=dataset.created_at,
        segments=[_serialize_segment(s) for s in created_segments],
    )


@router.post("/upload", response_model=AudienceDatasetResponse, status_code=status.HTTP_201_CREATED)
async def upload_audience_csv(
    file: UploadFile = File(...),
    dataset_name: str = Form(default="Behavioral Audience Upload"),
    ctx: OrgContext = Depends(require_roles("owner", "admin", "analyst")),
    db: AsyncSession = Depends(get_db),
) -> AudienceDatasetResponse:
    raw = await file.read()
    if not raw:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Empty CSV file")
    if len(raw) > 10 * 1024 * 1024:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail="CSV file exceeds maximum allowed size of 10 MB",
        )
    if file.filename and not file.filename.lower().endswith(".csv"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only .csv files are supported",
        )
    try:
        result = run_audience_clustering(raw)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))

    dataset = AudienceDataset(
        organization_id=ctx.organization.id,
        created_by=ctx.user.id,
        name=dataset_name,
        row_count=result["row_count"],
        feature_columns=result["feature_columns"],
        silhouette_score=result["silhouette_score"],
        is_demo=False,
    )
    db.add(dataset)
    await db.flush()

    created_segments: list[AudienceSegment] = []
    for seg in result["segments"]:
        s = AudienceSegment(
            dataset_id=dataset.id,
            organization_id=ctx.organization.id,
            cluster_index=seg["cluster_index"],
            label=seg["label"],
            profile_summary=seg["profile_summary"],
            size=seg["size"],
            metrics_summary=seg["metrics_summary"],
        )
        db.add(s)
        created_segments.append(s)

    await log_audit_event(
        db,
        action="audience_clustered",
        resource_type="audience_dataset",
        organization_id=ctx.organization.id,
        user_id=ctx.user.id,
        resource_id=str(dataset.id),
        details={"rows": dataset.row_count, "silhouette_score": dataset.silhouette_score},
    )
    await db.commit()
    for s in created_segments:
        await db.refresh(s)

    return AudienceDatasetResponse(
        id=dataset.id,
        name=dataset.name,
        row_count=dataset.row_count,
        feature_columns=dataset.feature_columns,
        silhouette_score=dataset.silhouette_score,
        is_demo=dataset.is_demo,
        created_at=dataset.created_at,
        segments=[_serialize_segment(s) for s in created_segments],
    )


@router.get("/segments", response_model=list[AudienceDatasetResponse])
async def get_audience_segments(
    ctx: OrgContext = Depends(get_org_context),
    db: AsyncSession = Depends(get_db),
) -> list[AudienceDatasetResponse]:
    datasets = (
        await db.scalars(
            select(AudienceDataset)
            .where(AudienceDataset.organization_id == ctx.organization.id)
            .order_by(AudienceDataset.created_at.desc())
        )
    ).all()

    response: list[AudienceDatasetResponse] = []
    for ds in datasets:
        segs = (
            await db.scalars(
                select(AudienceSegment)
                .where(
                    AudienceSegment.dataset_id == ds.id,
                    AudienceSegment.organization_id == ctx.organization.id,
                )
                .order_by(AudienceSegment.cluster_index.asc())
            )
        ).all()
        response.append(
            AudienceDatasetResponse(
                id=ds.id,
                name=ds.name,
                row_count=ds.row_count,
                feature_columns=ds.feature_columns,
                silhouette_score=ds.silhouette_score,
                is_demo=ds.is_demo,
                created_at=ds.created_at,
                segments=[_serialize_segment(s) for s in segs],
            )
        )
    return response
