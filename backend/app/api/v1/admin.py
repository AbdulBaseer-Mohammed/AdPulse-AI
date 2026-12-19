import re
import uuid
from datetime import date, datetime, timedelta, timezone
from typing import Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import log_audit_event
from app.core.database import get_db
from app.core.deps import require_platform_admin
from app.core.security import hash_password
from app.models.auth import Organization, OrganizationMember, User
from app.models.campaigns import AdMetricDaily, Campaign
from app.models.intelligence import AdPlatformConnection, AuditLog
from app.models.meta_ads import MetaAdAccount, MetaAnalyticsSync, MetaCampaignDraft, MetaIntegrationError
from app.models.work_progress import SupportTicket, WorkProject
from app.services.meta_service import get_meta_config_status
from app.services.openai_service import get_ai_service_status

router = APIRouter(prefix="/admin", tags=["Admin Mode"])


class AdminClientCreateRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    full_name: str = Field(min_length=2, max_length=200)
    organization_name: str = Field(min_length=2, max_length=200)
    industry: Optional[str] = Field(default=None, max_length=120)
    default_currency: str = Field(default="INR", max_length=10)
    platform_role: Literal["client", "admin"] = "client"


class AdminClientUpdateRequest(BaseModel):
    full_name: Optional[str] = Field(default=None, min_length=2, max_length=200)
    account_status: Optional[Literal["active", "suspended"]] = None
    platform_role: Optional[Literal["client", "admin"]] = None


class AdminCampaignUpdateRequest(BaseModel):
    status: Optional[Literal["draft", "active", "paused", "completed", "archived"]] = None
    total_budget: Optional[float] = Field(default=None, gt=0)
    daily_budget: Optional[float] = Field(default=None, gt=0)


@router.get("/overview")
async def admin_overview(
    _admin: User = Depends(require_platform_admin),
    db: AsyncSession = Depends(get_db),
) -> dict:
    users = (await db.scalars(select(User))).all()
    clients = [u for u in users if u.platform_role == "client"]
    active_clients = sum(1 for u in clients if u.account_status == "active" and u.is_active)

    campaigns = (await db.scalars(select(Campaign))).all()
    total_campaigns = len(campaigns)
    active_campaigns = sum(1 for c in campaigns if c.status == "active")
    completed_campaigns = sum(1 for c in campaigns if c.status == "completed")
    pending_campaigns = sum(1 for c in campaigns if c.status in ("draft", "paused"))

    agg = (
        await db.execute(
            select(
                func.coalesce(func.sum(AdMetricDaily.spend), 0),
                func.coalesce(func.sum(AdMetricDaily.conversion_value), 0),
                func.coalesce(func.sum(AdMetricDaily.conversions), 0),
            )
        )
    ).one()
    total_spend = round(float(agg[0] or 0), 2)
    total_revenue = round(float(agg[1] or 0), 2)
    total_conversions = int(agg[2] or 0)
    blended_roas = round(total_revenue / total_spend, 2) if total_spend > 0 else 0.0

    tickets = (await db.scalars(select(SupportTicket))).all()
    pending_tickets = sum(1 for t in tickets if t.status in ("open", "in_progress"))

    projects = (await db.scalars(select(WorkProject))).all()
    today = date.today()
    overdue_projects = sum(
        1
        for p in projects
        if p.status != "completed" and (p.revised_delivery_date or p.expected_delivery_date) < today
    )

    recent_logs = (
        await db.scalars(select(AuditLog).order_by(AuditLog.created_at.desc()).limit(12))
    ).all()

    return {
        "kpis": {
            "total_clients": len(clients),
            "active_clients": active_clients,
            "suspended_clients": len(clients) - active_clients,
            "total_campaigns": total_campaigns,
            "active_campaigns": active_campaigns,
            "completed_campaigns": completed_campaigns,
            "pending_campaigns": pending_campaigns,
            "total_spend": total_spend,
            "total_revenue": total_revenue,
            "total_conversions": total_conversions,
            "blended_roas": blended_roas,
            "pending_tickets": pending_tickets,
            "total_projects": len(projects),
            "overdue_projects": overdue_projects,
        },
        "ai_status": get_ai_service_status(),
        "recent_activities": [
            {
                "id": str(a.id),
                "action": a.action,
                "resource_type": a.resource_type,
                "resource_id": a.resource_id,
                "created_at": a.created_at.isoformat(),
            }
            for a in recent_logs
        ],
    }


@router.get("/ai-status")
async def admin_ai_status(_admin: User = Depends(require_platform_admin)) -> dict:
    return get_ai_service_status()


@router.get("/clients")
async def admin_list_clients(
    _admin: User = Depends(require_platform_admin),
    db: AsyncSession = Depends(get_db),
) -> list[dict]:
    users = (await db.scalars(select(User).order_by(User.created_at.desc()))).all()
    out: list[dict] = []
    for u in users:
        mem_rows = (
            await db.execute(
                select(Organization, OrganizationMember.role)
                .join(OrganizationMember, OrganizationMember.organization_id == Organization.id)
                .where(OrganizationMember.user_id == u.id)
            )
        ).all()
        primary_org = mem_rows[0][0] if mem_rows else None
        camp_count = 0
        proj_count = 0
        if primary_org:
            camp_count = int(
                await db.scalar(
                    select(func.count(Campaign.id)).where(Campaign.organization_id == primary_org.id)
                )
                or 0
            )
            proj_count = int(
                await db.scalar(
                    select(func.count(WorkProject.id)).where(WorkProject.organization_id == primary_org.id)
                )
                or 0
            )
        out.append(
            {
                "id": str(u.id),
                "email": u.email,
                "full_name": u.full_name,
                "platform_role": u.platform_role,
                "account_status": u.account_status,
                "is_active": u.is_active,
                "organization_id": str(primary_org.id) if primary_org else None,
                "organization_name": primary_org.name if primary_org else None,
                "default_currency": primary_org.default_currency if primary_org else "INR",
                "campaigns_count": camp_count,
                "projects_count": proj_count,
                "created_at": u.created_at.isoformat(),
            }
        )
    return out


@router.post("/clients", status_code=status.HTTP_201_CREATED)
async def admin_create_client(
    payload: AdminClientCreateRequest,
    admin_user: User = Depends(require_platform_admin),
    db: AsyncSession = Depends(get_db),
) -> dict:
    existing = await db.scalar(select(User).where(User.email == payload.email.lower()))
    if existing:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Email already registered")

    user = User(
        email=payload.email.lower(),
        password_hash=hash_password(payload.password),
        full_name=payload.full_name.strip(),
        is_active=True,
        platform_role=payload.platform_role,
        account_status="active",
    )
    db.add(user)
    await db.flush()

    base_slug = re.sub(r"[^a-z0-9]+", "-", payload.organization_name.lower()).strip("-") or "client"
    org = Organization(
        name=payload.organization_name.strip(),
        slug=f"{base_slug}-{uuid.uuid4().hex[:6]}",
        industry=payload.industry,
        default_currency=payload.default_currency,
    )
    db.add(org)
    await db.flush()

    db.add(OrganizationMember(organization_id=org.id, user_id=user.id, role="owner"))
    await log_audit_event(
        db,
        action="admin_created_client",
        resource_type="user",
        organization_id=org.id,
        user_id=admin_user.id,
        resource_id=str(user.id),
        details={"email": user.email, "platform_role": user.platform_role},
    )
    await db.commit()
    return {
        "id": str(user.id),
        "email": user.email,
        "full_name": user.full_name,
        "platform_role": user.platform_role,
        "account_status": user.account_status,
        "organization_id": str(org.id),
        "organization_name": org.name,
    }


@router.patch("/clients/{user_id}")
async def admin_update_client(
    user_id: uuid.UUID,
    payload: AdminClientUpdateRequest,
    admin_user: User = Depends(require_platform_admin),
    db: AsyncSession = Depends(get_db),
) -> dict:
    user = await db.scalar(select(User).where(User.id == user_id))
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
    if user.id == admin_user.id and payload.platform_role == "client":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot demote your own administrator account",
        )
    if payload.full_name is not None:
        user.full_name = payload.full_name.strip()
    if payload.account_status is not None:
        user.account_status = payload.account_status
        user.is_active = payload.account_status == "active"
    if payload.platform_role is not None:
        user.platform_role = payload.platform_role

    await log_audit_event(
        db,
        action="admin_updated_client",
        resource_type="user",
        user_id=admin_user.id,
        resource_id=str(user.id),
        details=payload.model_dump(exclude_none=True),
    )
    await db.commit()
    return {
        "id": str(user.id),
        "email": user.email,
        "full_name": user.full_name,
        "platform_role": user.platform_role,
        "account_status": user.account_status,
    }


@router.get("/campaigns")
async def admin_list_campaigns(
    _admin: User = Depends(require_platform_admin),
    db: AsyncSession = Depends(get_db),
) -> list[dict]:
    camps = (await db.scalars(select(Campaign).order_by(Campaign.created_at.desc()))).all()
    out: list[dict] = []
    for c in camps:
        org = await db.scalar(select(Organization).where(Organization.id == c.organization_id))
        agg = (
            await db.execute(
                select(
                    func.coalesce(func.sum(AdMetricDaily.spend), 0),
                    func.coalesce(func.sum(AdMetricDaily.conversion_value), 0),
                    func.coalesce(func.sum(AdMetricDaily.conversions), 0),
                ).where(AdMetricDaily.campaign_id == c.id)
            )
        ).one()
        spend = round(float(agg[0] or 0), 2)
        rev = round(float(agg[1] or 0), 2)
        out.append(
            {
                "id": str(c.id),
                "organization_id": str(c.organization_id),
                "organization_name": org.name if org else "Workspace",
                "name": c.name,
                "platform": c.platform,
                "objective": c.objective,
                "status": c.status,
                "total_budget": float(c.total_budget),
                "daily_budget": float(c.daily_budget),
                "currency": c.currency,
                "spend": spend,
                "revenue": rev,
                "conversions": int(agg[2] or 0),
                "roas": round(rev / spend, 2) if spend > 0 else 0.0,
                "is_demo": c.is_demo,
            }
        )
    return out


@router.patch("/campaigns/{campaign_id}")
async def admin_update_campaign(
    campaign_id: uuid.UUID,
    payload: AdminCampaignUpdateRequest,
    admin_user: User = Depends(require_platform_admin),
    db: AsyncSession = Depends(get_db),
) -> dict:
    camp = await db.scalar(select(Campaign).where(Campaign.id == campaign_id))
    if not camp:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Campaign not found")
    if payload.status is not None:
        camp.status = payload.status
    if payload.total_budget is not None:
        camp.total_budget = payload.total_budget
    if payload.daily_budget is not None:
        camp.daily_budget = payload.daily_budget
    await log_audit_event(
        db,
        action="admin_updated_campaign",
        resource_type="campaign",
        organization_id=camp.organization_id,
        user_id=admin_user.id,
        resource_id=str(camp.id),
        details=payload.model_dump(exclude_none=True),
    )
    await db.commit()
    return {"id": str(camp.id), "status": camp.status, "total_budget": float(camp.total_budget)}


@router.get("/meta-overview")
async def admin_meta_platform_overview(
    _admin: User = Depends(require_platform_admin),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Platform-level Meta integration monitoring without ever exposing private client access tokens."""
    conns = (
        await db.scalars(
            select(AdPlatformConnection).where(AdPlatformConnection.platform == "meta_ads")
        )
    ).all()
    accounts = (await db.scalars(select(MetaAdAccount))).all()
    drafts = (await db.scalars(select(MetaCampaignDraft))).all()
    errors = (
        await db.scalars(
            select(MetaIntegrationError).order_by(MetaIntegrationError.created_at.desc()).limit(20)
        )
    ).all()
    clients_count = int(
        await db.scalar(select(func.count(User.id)).where(User.platform_role == "client")) or 0
    )

    now = datetime.now(timezone.utc)
    expiring_count = 0
    for c in conns:
        exp_str = (c.metadata_json or {}).get("token_expires_at")
        if exp_str:
            try:
                if datetime.fromisoformat(exp_str) < now + timedelta(days=7):
                    expiring_count += 1
            except ValueError:
                pass

    return {
        "meta_config": get_meta_config_status(),
        "summary": {
            "registered_clients": clients_count,
            "connected_meta_workspaces": sum(1 for c in conns if c.status == "connected"),
            "demo_meta_workspaces": sum(1 for c in conns if c.status == "demo"),
            "disconnected_workspaces": sum(1 for c in conns if c.status == "disconnected"),
            "total_ad_accounts": len(accounts),
            "token_expiry_warnings": expiring_count,
            "drafts_total": len(drafts),
            "drafts_paused": sum(1 for d in drafts if d.publish_status == "paused"),
            "drafts_active": sum(1 for d in drafts if d.publish_status == "active"),
            "drafts_failed": sum(1 for d in drafts if d.publish_status == "failed"),
            "recent_errors_count": len(errors),
        },
        "recent_errors": [
            {
                "id": str(e.id),
                "organization_id": str(e.organization_id),
                "error_code": e.error_code,
                "endpoint": e.endpoint,
                "message": e.message,
                "created_at": e.created_at.isoformat(),
            }
            for e in errors
        ],
    }


@router.get("/meta-diagnostics")
async def admin_meta_diagnostics(
    _admin: User = Depends(require_platform_admin),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Detailed safe diagnostics for Meta OAuth, tokens, syncs, and campaign retrieval (zero secrets exposed)."""
    cfg = get_meta_config_status()
    orgs = (await db.scalars(select(Organization).order_by(Organization.created_at.desc()))).all()
    now = datetime.now(timezone.utc)
    workspaces: list[dict] = []

    for org in orgs:
        conn = await db.scalar(
            select(AdPlatformConnection).where(
                AdPlatformConnection.organization_id == org.id,
                AdPlatformConnection.platform == "meta_ads",
            )
        )
        accounts = (
            await db.scalars(select(MetaAdAccount).where(MetaAdAccount.organization_id == org.id))
        ).all()
        last_sync = await db.scalar(
            select(MetaAnalyticsSync)
            .where(MetaAnalyticsSync.organization_id == org.id)
            .order_by(MetaAnalyticsSync.synced_at.desc())
        )
        last_err = await db.scalar(
            select(MetaIntegrationError)
            .where(MetaIntegrationError.organization_id == org.id)
            .order_by(MetaIntegrationError.created_at.desc())
        )
        meta_info = dict(conn.metadata_json or {}) if conn else {}
        token_status = "not_present"
        if conn and conn.status == "connected":
            token_status = "valid"
            exp_str = meta_info.get("token_expires_at")
            if exp_str:
                try:
                    exp_dt = datetime.fromisoformat(exp_str)
                    if exp_dt.tzinfo is None:
                        exp_dt = exp_dt.replace(tzinfo=timezone.utc)
                    if exp_dt < now:
                        token_status = "expired"
                except ValueError:
                    pass

        campaigns_retrieved = len((last_sync.cached_payload or {}).get("campaigns", [])) if last_sync else 0
        workspaces.append(
            {
                "organization_id": str(org.id),
                "organization_name": org.name,
                "connection_status": conn.status if conn else "not_connected",
                "token_validity": token_status,
                "permissions_granted": meta_info.get("scopes", []),
                "connected_accounts": [
                    {
                        "ad_account_id": a.ad_account_id,
                        "account_name": a.account_name,
                        "currency": a.currency,
                        "timezone_name": a.timezone_name,
                        "is_selected": a.is_selected,
                    }
                    for a in accounts
                ],
                "last_api_request_status": "failed" if (last_err and (not last_sync or last_err.created_at > last_sync.synced_at)) else ("ok" if last_sync and last_sync.status == "success" else "none"),
                "last_sync_status": last_sync.status if last_sync else "never_synced",
                "last_sync_at": last_sync.synced_at.isoformat() if last_sync else None,
                "campaigns_retrieved": campaigns_retrieved,
                "last_error": last_err.message if last_err else None,
                "last_error_code": last_err.error_code if last_err else None,
            }
        )

    return {"app_config": cfg, "workspaces": workspaces}
