import uuid
from typing import Any, Optional

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import log_audit_event
from app.core.database import get_db
from app.core.deps import OrgContext, get_org_context, require_roles
from app.ml.predictions.predict import generate_7day_forecast
from app.ml.predictions.train_prediction import train_organization_models
from app.models.ml import ModelRun, Prediction

router = APIRouter(prefix="/predictions", tags=["Predictions"])


class ForecastRequest(BaseModel):
    campaign_id: Optional[uuid.UUID] = None


@router.post("/train")
async def train_models(
    ctx: OrgContext = Depends(require_roles("owner", "admin", "analyst")),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    result = await train_organization_models(db, ctx.organization.id)
    await log_audit_event(
        db,
        action="ml_models_trained",
        resource_type="model_run",
        organization_id=ctx.organization.id,
        user_id=ctx.user.id,
        details={"status": result["status"], "count": len(result.get("trained_models", []))},
    )
    await db.commit()
    return result


@router.post("/forecast")
async def create_forecast(
    payload: ForecastRequest,
    ctx: OrgContext = Depends(require_roles("owner", "admin", "analyst")),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    return await generate_7day_forecast(db, ctx.organization.id, payload.campaign_id)


@router.get("")
async def get_predictions_and_runs(
    campaign_id: Optional[uuid.UUID] = Query(default=None),
    ctx: OrgContext = Depends(get_org_context),
    db: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    pred_stmt = select(Prediction).where(Prediction.organization_id == ctx.organization.id)
    if campaign_id:
        pred_stmt = pred_stmt.where(Prediction.campaign_id == campaign_id)
    else:
        pred_stmt = pred_stmt.where(Prediction.campaign_id.is_(None))
    pred_stmt = pred_stmt.order_by(Prediction.forecast_date.asc())

    preds = (await db.scalars(pred_stmt)).all()
    runs = (
        await db.scalars(
            select(ModelRun)
            .where(ModelRun.organization_id == ctx.organization.id)
            .order_by(ModelRun.trained_at.desc())
            .limit(10)
        )
    ).all()

    return {
        "predictions": [
            {
                "id": str(p.id),
                "campaign_id": str(p.campaign_id) if p.campaign_id else None,
                "forecast_date": p.forecast_date.isoformat(),
                "predicted_ctr": p.predicted_ctr,
                "predicted_conversions": p.predicted_conversions,
                "predicted_roas": float(p.predicted_roas) if p.predicted_roas is not None else None,
                "confidence_note": p.confidence_note,
                "is_baseline_fallback": p.is_baseline_fallback,
            }
            for p in preds
        ],
        "model_runs": [
            {
                "id": str(r.id),
                "model_name": r.model_name,
                "target_metric": r.target_metric,
                "version": r.version,
                "metrics": r.metrics,
                "is_active": r.is_active,
                "trained_at": r.trained_at.isoformat(),
            }
            for r in runs
        ],
    }
