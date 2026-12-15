import uuid
from datetime import datetime, timezone
from typing import Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import log_audit_event
from app.core.database import get_db
from app.core.deps import OrgContext, get_org_context, require_roles
from app.models.ml import Recommendation
from app.services.optimization import run_hybrid_optimization_analysis

router = APIRouter(prefix="/optimization", tags=["AI Optimization"])


class RecommendationResponse(BaseModel):
    id: uuid.UUID
    campaign_id: Optional[uuid.UUID]
    problem: str
    evidence: dict
    explanation: str
    suggested_action: str
    priority: str
    confidence_note: str
    status: str
    reviewed_by: Optional[uuid.UUID]
    reviewed_at: Optional[datetime]
    created_at: datetime

    model_config = {"from_attributes": True}


class RecommendationStatusRequest(BaseModel):
    status: Literal["approved", "dismissed"]


@router.post("/analyze", response_model=list[RecommendationResponse])
async def analyze_campaigns(
    ctx: OrgContext = Depends(require_roles("owner", "admin", "analyst")),
    db: AsyncSession = Depends(get_db),
) -> list[RecommendationResponse]:
    recs = await run_hybrid_optimization_analysis(db, ctx.organization.id)
    await log_audit_event(
        db,
        action="optimization_analyzed",
        resource_type="recommendation",
        organization_id=ctx.organization.id,
        user_id=ctx.user.id,
        details={"recommendations_created": len(recs)},
    )
    await db.commit()
    return [RecommendationResponse.model_validate(r) for r in recs]


@router.get("/recommendations", response_model=list[RecommendationResponse])
async def list_recommendations(
    ctx: OrgContext = Depends(get_org_context),
    db: AsyncSession = Depends(get_db),
) -> list[RecommendationResponse]:
    recs = (
        await db.scalars(
            select(Recommendation)
            .where(Recommendation.organization_id == ctx.organization.id)
            .order_by(Recommendation.created_at.desc())
        )
    ).all()
    return [RecommendationResponse.model_validate(r) for r in recs]


@router.patch("/recommendations/{rec_id}/status", response_model=RecommendationResponse)
async def update_recommendation_status(
    rec_id: uuid.UUID,
    payload: RecommendationStatusRequest,
    ctx: OrgContext = Depends(require_roles("owner", "admin", "analyst")),
    db: AsyncSession = Depends(get_db),
) -> RecommendationResponse:
    rec = await db.scalar(
        select(Recommendation).where(
            Recommendation.id == rec_id,
            Recommendation.organization_id == ctx.organization.id,
        )
    )
    if not rec:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Recommendation not found")

    rec.status = payload.status
    rec.reviewed_by = ctx.user.id
    rec.reviewed_at = datetime.now(timezone.utc)

    await log_audit_event(
        db,
        action=f"recommendation_{payload.status}",
        resource_type="recommendation",
        organization_id=ctx.organization.id,
        user_id=ctx.user.id,
        resource_id=str(rec.id),
    )
    await db.commit()
    await db.refresh(rec)
    return RecommendationResponse.model_validate(rec)
