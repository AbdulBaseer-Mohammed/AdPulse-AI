import uuid
from datetime import datetime, timezone
from typing import Optional

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import log_audit_event
from app.core.database import get_db
from app.core.deps import OrgContext, get_org_context, require_roles
from app.integrations.ad_platforms import GoogleAdsAdapter, MetaAdsAdapter
from app.models import (
    AdPlatformConnection,
    AudienceDataset,
    Campaign,
    Experiment,
    WorkProject,
)
from scripts.seed_demo import seed_urbanstep_for_org

router = APIRouter(prefix="/integrations", tags=["Integrations"])

ADAPTERS = {
    "google_ads": GoogleAdsAdapter(),
    "meta_ads": MetaAdsAdapter(),
}


class IntegrationStatusResponse(BaseModel):
    platform: str
    status: str
    last_synced_at: Optional[datetime]
    metadata_json: dict
    oauth_scaffold_url: str


@router.get("", response_model=list[IntegrationStatusResponse])
async def list_integrations(
    ctx: OrgContext = Depends(get_org_context),
    db: AsyncSession = Depends(get_db),
) -> list[IntegrationStatusResponse]:
    rows = (
        await db.scalars(
            select(AdPlatformConnection).where(
                AdPlatformConnection.organization_id == ctx.organization.id
            )
        )
    ).all()
    by_plat = {r.platform: r for r in rows}

    results: list[IntegrationStatusResponse] = []
    for plat, adapter in ADAPTERS.items():
        conn = by_plat.get(plat)
        results.append(
            IntegrationStatusResponse(
                platform=plat,
                status=conn.status if conn else "disconnected",
                last_synced_at=conn.last_synced_at if conn else None,
                metadata_json=conn.metadata_json if conn else {"mode": "csv_or_demo"},
                oauth_scaffold_url=adapter.get_oauth_authorization_url(
                    state=str(ctx.organization.id),
                    redirect_uri="http://localhost:8000/api/v1/integrations/callback",
                ),
            )
        )
    return results


@router.post("/generate-data")
@router.post("/seed-demo")
async def trigger_demo_seed(
    reset: bool = Query(default=False),
    ctx: OrgContext = Depends(require_roles("owner", "admin", "analyst")),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Populate or safely regenerate AI workspace data (preserving internal is_demo provenance)."""
    if reset:
        await db.execute(
            delete(Campaign).where(
                Campaign.organization_id == ctx.organization.id,
                Campaign.is_demo.is_(True),
            )
        )
        await db.execute(
            delete(Experiment).where(
                Experiment.organization_id == ctx.organization.id,
                Experiment.is_demo.is_(True),
            )
        )
        await db.execute(
            delete(WorkProject).where(
                WorkProject.organization_id == ctx.organization.id,
                WorkProject.is_demo.is_(True),
            )
        )
        await db.execute(
            delete(AudienceDataset).where(
                AudienceDataset.organization_id == ctx.organization.id,
                AudienceDataset.is_demo.is_(True),
            )
        )
        await db.flush()

    for plat in ADAPTERS:
        conn = await db.scalar(
            select(AdPlatformConnection).where(
                AdPlatformConnection.organization_id == ctx.organization.id,
                AdPlatformConnection.platform == plat,
            )
        )
        if not conn:
            conn = AdPlatformConnection(
                organization_id=ctx.organization.id,
                platform=plat,
                status="demo",
                metadata_json={"mode": "generated_workspace"},
                last_synced_at=datetime.now(timezone.utc),
            )
            db.add(conn)
    created = await seed_urbanstep_for_org(db, ctx.organization, ctx.user)
    await log_audit_event(
        db,
        action="ai_workspace_generated",
        resource_type="integration",
        organization_id=ctx.organization.id,
        user_id=ctx.user.id,
        details={"campaigns_created": created, "reset": reset},
    )
    await db.commit()
    return {
        "status": "ok",
        "campaigns_created": created,
        "currency": ctx.organization.default_currency,
        "data_origin": "generated",
    }
