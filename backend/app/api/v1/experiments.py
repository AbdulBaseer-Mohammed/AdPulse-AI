import uuid
from datetime import date
from decimal import Decimal
from typing import Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field, model_validator
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import log_audit_event
from app.core.database import get_db
from app.core.deps import OrgContext, get_org_context, require_roles
from app.models.adpulse import Experiment, ExperimentVariant
from app.services.experiments import compute_two_proportion_z_test, enrich_variant_metrics

router = APIRouter(prefix="/experiments", tags=["Experiments & A/B Testing"])


class VariantInput(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    description: Optional[str] = None
    is_control: bool = False
    impressions: int = Field(default=0, ge=0)
    clicks: int = Field(default=0, ge=0)
    conversions: int = Field(default=0, ge=0)
    spend: Decimal = Field(default=Decimal("0.0000"), ge=0)
    revenue: Decimal = Field(default=Decimal("0.0000"), ge=0)

    @model_validator(mode="after")
    def validate_funnel_counts(self) -> "VariantInput":
        if self.clicks > self.impressions:
            raise ValueError("clicks cannot exceed impressions")
        if self.conversions > self.clicks:
            raise ValueError("conversions cannot exceed clicks")
        return self


class VariantMetricsUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=120)
    description: Optional[str] = None
    impressions: Optional[int] = Field(default=None, ge=0)
    clicks: Optional[int] = Field(default=None, ge=0)
    conversions: Optional[int] = Field(default=None, ge=0)
    spend: Optional[Decimal] = Field(default=None, ge=0)
    revenue: Optional[Decimal] = Field(default=None, ge=0)


class ExperimentCreateRequest(BaseModel):
    campaign_id: Optional[uuid.UUID] = None
    name: str = Field(min_length=2, max_length=255)
    hypothesis: Optional[str] = None
    experiment_type: Literal["creative", "audience", "landing_page", "bidding"] = "creative"
    primary_metric: Literal["conversion_rate", "ctr", "roas", "cpa"] = "conversion_rate"
    status: Literal["draft", "running", "paused", "completed"] = "running"
    budget_allocation: Decimal = Field(default=Decimal("0.0000"), ge=0)
    start_date: date = Field(default_factory=date.today)
    end_date: Optional[date] = None
    variants: list[VariantInput] = Field(min_length=2, max_length=6)

    @model_validator(mode="after")
    def validate_dates(self) -> "ExperimentCreateRequest":
        if self.end_date is not None and self.end_date < self.start_date:
            raise ValueError("end_date cannot be earlier than start_date")
        return self


class ExperimentStatusUpdate(BaseModel):
    status: Literal["draft", "running", "paused", "completed"]


def _serialize_experiment(exp: Experiment, variants: list[ExperimentVariant]) -> dict:
    enriched = [
        enrich_variant_metrics(
            {
                "id": str(v.id),
                "name": v.name,
                "description": v.description,
                "is_control": v.is_control,
                "impressions": v.impressions,
                "clicks": v.clicks,
                "conversions": v.conversions,
                "spend": float(v.spend),
                "revenue": float(v.revenue),
            }
        )
        for v in variants
    ]
    control = next((v for v in enriched if v["is_control"]), enriched[0] if enriched else None)
    challenger = next((v for v in enriched if control and v["id"] != control["id"]), None)
    stats = (
        compute_two_proportion_z_test(
            control["clicks"],
            control["conversions"],
            challenger["clicks"],
            challenger["conversions"],
            control_name=control["name"],
            variant_name=challenger["name"],
        )
        if control and challenger
        else {
            "p_value": 1.0,
            "confidence_pct": 0.0,
            "uplift_pct": 0.0,
            "sample_size": 0,
            "is_significant": False,
            "is_inconclusive": True,
            "winner_name": None,
            "status_note": "Add at least two variants to compute significance.",
        }
    )

    return {
        "id": str(exp.id),
        "campaign_id": str(exp.campaign_id) if exp.campaign_id else None,
        "name": exp.name,
        "hypothesis": exp.hypothesis,
        "experiment_type": exp.experiment_type,
        "primary_metric": exp.primary_metric,
        "status": exp.status,
        "budget_allocation": float(exp.budget_allocation),
        "start_date": exp.start_date.isoformat(),
        "end_date": exp.end_date.isoformat() if exp.end_date else None,
        "is_demo": exp.is_demo,
        "variants": enriched,
        "statistics": stats,
    }


@router.get("")
async def list_experiments(
    ctx: OrgContext = Depends(get_org_context),
    db: AsyncSession = Depends(get_db),
) -> list[dict]:
    exps = (
        await db.scalars(
            select(Experiment)
            .where(Experiment.organization_id == ctx.organization.id)
            .order_by(Experiment.created_at.desc())
        )
    ).all()
    results = []
    for exp in exps:
        variants = (
            await db.scalars(
                select(ExperimentVariant)
                .where(ExperimentVariant.experiment_id == exp.id)
                .order_by(ExperimentVariant.is_control.desc(), ExperimentVariant.name.asc())
            )
        ).all()
        results.append(_serialize_experiment(exp, variants))
    return results


@router.post("", status_code=status.HTTP_201_CREATED)
async def create_experiment(
    payload: ExperimentCreateRequest,
    ctx: OrgContext = Depends(require_roles("owner", "admin", "analyst")),
    db: AsyncSession = Depends(get_db),
) -> dict:
    exp = Experiment(
        organization_id=ctx.organization.id,
        campaign_id=payload.campaign_id,
        created_by=ctx.user.id,
        name=payload.name,
        hypothesis=payload.hypothesis,
        experiment_type=payload.experiment_type,
        primary_metric=payload.primary_metric,
        budget_allocation=payload.budget_allocation,
        start_date=payload.start_date,
        end_date=payload.end_date,
        status=payload.status,
        is_demo=False,
    )
    db.add(exp)
    await db.flush()

    created_variants: list[ExperimentVariant] = []
    for idx, v in enumerate(payload.variants):
        is_ctrl = v.is_control or (idx == 0 and not any(x.is_control for x in payload.variants))
        ev = ExperimentVariant(
            experiment_id=exp.id,
            organization_id=ctx.organization.id,
            name=v.name,
            description=v.description,
            is_control=is_ctrl,
            impressions=v.impressions,
            clicks=v.clicks,
            conversions=v.conversions,
            spend=v.spend,
            revenue=v.revenue,
        )
        db.add(ev)
        created_variants.append(ev)

    await log_audit_event(
        db,
        action="experiment_created",
        resource_type="experiment",
        organization_id=ctx.organization.id,
        user_id=ctx.user.id,
        resource_id=str(exp.id),
        details={"name": exp.name, "variants": len(created_variants)},
    )
    await db.commit()
    return _serialize_experiment(exp, created_variants)


@router.patch("/{experiment_id}/status")
async def update_experiment_status(
    experiment_id: uuid.UUID,
    payload: ExperimentStatusUpdate,
    ctx: OrgContext = Depends(require_roles("owner", "admin", "analyst")),
    db: AsyncSession = Depends(get_db),
) -> dict:
    exp = await db.scalar(
        select(Experiment).where(
            Experiment.id == experiment_id,
            Experiment.organization_id == ctx.organization.id,
        )
    )
    if not exp:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Experiment not found")
    exp.status = payload.status
    await log_audit_event(
        db,
        action=f"experiment_{payload.status}",
        resource_type="experiment",
        organization_id=ctx.organization.id,
        user_id=ctx.user.id,
        resource_id=str(exp.id),
    )
    await db.commit()
    variants = (
        await db.scalars(
            select(ExperimentVariant)
            .where(ExperimentVariant.experiment_id == exp.id)
            .order_by(ExperimentVariant.is_control.desc(), ExperimentVariant.name.asc())
        )
    ).all()
    return _serialize_experiment(exp, variants)


@router.patch("/{experiment_id}/variants/{variant_id}")
async def update_variant_metrics(
    experiment_id: uuid.UUID,
    variant_id: uuid.UUID,
    payload: VariantMetricsUpdate,
    ctx: OrgContext = Depends(require_roles("owner", "admin", "analyst")),
    db: AsyncSession = Depends(get_db),
) -> dict:
    exp = await db.scalar(
        select(Experiment).where(
            Experiment.id == experiment_id,
            Experiment.organization_id == ctx.organization.id,
        )
    )
    if not exp:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Experiment not found")

    variant = await db.scalar(
        select(ExperimentVariant).where(
            ExperimentVariant.id == variant_id,
            ExperimentVariant.experiment_id == exp.id,
            ExperimentVariant.organization_id == ctx.organization.id,
        )
    )
    if not variant:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Variant not found")

    updates = payload.model_dump(exclude_unset=True)
    new_impr = updates.get("impressions", variant.impressions)
    new_clicks = updates.get("clicks", variant.clicks)
    new_conv = updates.get("conversions", variant.conversions)
    if new_clicks > new_impr:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="clicks cannot exceed impressions",
        )
    if new_conv > new_clicks:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="conversions cannot exceed clicks",
        )

    for k, v in updates.items():
        setattr(variant, k, v)

    await log_audit_event(
        db,
        action="experiment_variant_updated",
        resource_type="experiment_variant",
        organization_id=ctx.organization.id,
        user_id=ctx.user.id,
        resource_id=str(variant.id),
    )
    await db.commit()
    variants = (
        await db.scalars(
            select(ExperimentVariant)
            .where(ExperimentVariant.experiment_id == exp.id)
            .order_by(ExperimentVariant.is_control.desc(), ExperimentVariant.name.asc())
        )
    ).all()
    return _serialize_experiment(exp, variants)
