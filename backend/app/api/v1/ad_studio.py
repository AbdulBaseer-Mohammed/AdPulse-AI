import uuid
from datetime import datetime
from typing import Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import log_audit_event
from app.core.database import get_db
from app.core.deps import OrgContext, get_org_context, require_roles
from app.models.campaigns import AdCreative
from app.services.openai_service import generate_ad_creative_structured

router = APIRouter(prefix="/ad-studio", tags=["AI Ad Studio"])


class AdStudioGenerateRequest(BaseModel):
    campaign_id: Optional[uuid.UUID] = None
    product: str = Field(min_length=2, max_length=255)
    description: str = Field(min_length=5, max_length=2000)
    industry: str = Field(default="E-Commerce", max_length=120)
    product_category: Optional[str] = Field(default=None, max_length=120)
    benefits: Optional[str] = Field(default=None, max_length=1000)
    brand: str = Field(min_length=1, max_length=120)
    audience: str = Field(min_length=2, max_length=300)
    location: str = Field(default="India", max_length=120)
    platform: Literal[
        "google",
        "facebook",
        "instagram",
        "linkedin",
        "google_ads",
        "meta_ads",
        "linkedin_ads",
        "tiktok_ads",
    ] = "instagram"
    objective: str = Field(default="conversions", max_length=80)
    language: str = Field(default="English", max_length=32)
    tone: Literal[
        "professional",
        "friendly",
        "creative",
        "persuasive",
        "informative",
        "emotional",
    ] = "persuasive"


class AdCreativeUpdateRequest(BaseModel):
    output_json: Optional[dict] = None
    is_saved: Optional[bool] = None


class AdCreativeResponse(BaseModel):
    id: uuid.UUID
    campaign_id: Optional[uuid.UUID]
    platform: str
    objective: str
    tone: str
    language: str
    inputs_json: dict
    output_json: dict
    is_saved: bool
    created_at: datetime

    model_config = {"from_attributes": True}


@router.post("/generate", response_model=AdCreativeResponse, status_code=status.HTTP_201_CREATED)
async def generate_creative(
    payload: AdStudioGenerateRequest,
    ctx: OrgContext = Depends(require_roles("owner", "admin", "analyst")),
    db: AsyncSession = Depends(get_db),
) -> AdCreativeResponse:
    inputs = payload.model_dump(exclude={"campaign_id"})
    structured, ai_source = generate_ad_creative_structured(inputs)
    inputs["ai_source"] = ai_source

    creative = AdCreative(
        organization_id=ctx.organization.id,
        campaign_id=payload.campaign_id,
        created_by=ctx.user.id,
        platform=payload.platform,
        objective=payload.objective,
        tone=payload.tone,
        language=payload.language,
        inputs_json=inputs,
        output_json=structured.model_dump(),
        is_saved=True,
    )
    db.add(creative)
    await db.flush()
    await log_audit_event(
        db,
        action="ad_creative_generated",
        resource_type="ad_creative",
        organization_id=ctx.organization.id,
        user_id=ctx.user.id,
        resource_id=str(creative.id),
        details={"platform": payload.platform, "tone": payload.tone, "ai_source": ai_source},
    )
    await db.commit()
    await db.refresh(creative)
    return AdCreativeResponse.model_validate(creative)


@router.get("/creatives", response_model=list[AdCreativeResponse])
async def list_creatives(
    ctx: OrgContext = Depends(get_org_context),
    db: AsyncSession = Depends(get_db),
) -> list[AdCreativeResponse]:
    items = (
        await db.scalars(
            select(AdCreative)
            .where(AdCreative.organization_id == ctx.organization.id)
            .order_by(AdCreative.created_at.desc())
        )
    ).all()
    return [AdCreativeResponse.model_validate(c) for c in items]


@router.patch("/creatives/{creative_id}", response_model=AdCreativeResponse)
async def update_creative(
    creative_id: uuid.UUID,
    payload: AdCreativeUpdateRequest,
    ctx: OrgContext = Depends(require_roles("owner", "admin", "analyst")),
    db: AsyncSession = Depends(get_db),
) -> AdCreativeResponse:
    creative = await db.scalar(
        select(AdCreative).where(
            AdCreative.id == creative_id,
            AdCreative.organization_id == ctx.organization.id,
        )
    )
    if not creative:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Ad creative not found")

    if payload.output_json is not None:
        creative.output_json = payload.output_json
    if payload.is_saved is not None:
        creative.is_saved = payload.is_saved

    await log_audit_event(
        db,
        action="ad_creative_updated",
        resource_type="ad_creative",
        organization_id=ctx.organization.id,
        user_id=ctx.user.id,
        resource_id=str(creative.id),
    )
    await db.commit()
    await db.refresh(creative)
    return AdCreativeResponse.model_validate(creative)


@router.delete("/creatives/{creative_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_creative(
    creative_id: uuid.UUID,
    ctx: OrgContext = Depends(require_roles("owner", "admin", "analyst")),
    db: AsyncSession = Depends(get_db),
) -> None:
    creative = await db.scalar(
        select(AdCreative).where(
            AdCreative.id == creative_id,
            AdCreative.organization_id == ctx.organization.id,
        )
    )
    if not creative:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Ad creative not found")

    await db.delete(creative)
    await log_audit_event(
        db,
        action="ad_creative_deleted",
        resource_type="ad_creative",
        organization_id=ctx.organization.id,
        user_id=ctx.user.id,
        resource_id=str(creative_id),
    )
    await db.commit()
