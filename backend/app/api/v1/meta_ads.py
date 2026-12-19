import json
import secrets
import uuid
from datetime import date, datetime, timedelta, timezone
from typing import Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import RedirectResponse
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import log_audit_event
from app.core.config import get_settings
from app.core.database import get_db
from app.core.deps import OrgContext, get_org_context, require_roles
from app.models.intelligence import AdPlatformConnection
from app.models.meta_ads import (
    MetaAdAccount,
    MetaAnalyticsSync,
    MetaCampaignDraft,
    MetaIntegrationError,
    MetaOAuthState,
)
from app.services.meta_service import (
    MetaAPIError,
    build_meta_oauth_url,
    create_paused_meta_campaign_hierarchy,
    decrypt_meta_token,
    encrypt_meta_token,
    exchange_code_for_long_lived_token,
    fetch_authorized_ad_accounts,
    fetch_meta_campaign_delivery_status,
    fetch_meta_campaigns,
    fetch_meta_insights,
    fetch_single_ad_account,
    get_meta_config_status,
    normalize_ad_account_id,
    set_meta_campaign_status,
)

router = APIRouter(prefix="/meta", tags=["Meta Marketing API"])


def _as_utc(dt: datetime) -> datetime:
    return dt.replace(tzinfo=timezone.utc) if dt.tzinfo is None else dt


async def _record_meta_error(
    db: AsyncSession,
    organization_id: uuid.UUID,
    endpoint: str,
    exc: MetaAPIError,
) -> None:
    db.add(
        MetaIntegrationError(
            organization_id=organization_id,
            platform="meta_ads",
            error_code=exc.error_code,
            endpoint=endpoint,
            message=exc.message,
        )
    )
    await db.commit()


async def _get_active_meta_connection(
    db: AsyncSession, organization_id: uuid.UUID
) -> tuple[AdPlatformConnection, str, MetaAdAccount]:
    conn = await db.scalar(
        select(AdPlatformConnection).where(
            AdPlatformConnection.organization_id == organization_id,
            AdPlatformConnection.platform == "meta_ads",
            AdPlatformConnection.status == "connected",
        )
    )
    if not conn or not conn.encrypted_tokens:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No connected Meta advertising account. Please connect Meta in Advertising Integrations.",
        )
    account = await db.scalar(
        select(MetaAdAccount).where(
            MetaAdAccount.organization_id == organization_id,
            MetaAdAccount.is_selected.is_(True),
        )
    )
    if not account:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Meta account connected, but no Ad Account is selected.",
        )
    token = decrypt_meta_token(conn.encrypted_tokens)
    return conn, token, account


# ─── 1. Meta OAuth & Connection Management ───────────────────────────────────

class OAuthInitiateRequest(BaseModel):
    include_management_scopes: bool = False


class DraftCreateRequest(BaseModel):
    name: str = Field(min_length=2, max_length=255)
    objective: str = Field(default="OUTCOME_TRAFFIC", max_length=64)
    special_ad_categories: list[str] = Field(default_factory=list)
    budget_type: Literal["daily", "lifetime"] = "daily"
    budget_amount: float = Field(gt=0)
    currency: str = Field(default="INR", max_length=16)
    start_date: date
    end_date: Optional[date] = None
    targeting_json: dict = Field(default_factory=dict)
    placements: list[str] = Field(default_factory=list)
    creative_json: dict = Field(default_factory=dict)
    ad_account_id: Optional[str] = None
    idempotency_key: Optional[str] = None


class ConfirmActionRequest(BaseModel):
    confirmed: bool = False


def _derive_connection_state(
    *,
    cfg: dict,
    conn: Optional[AdPlatformConnection],
    selected: Optional[MetaAdAccount],
    latest_sync: Optional[MetaAnalyticsSync],
    last_err: Optional[MetaIntegrationError],
    token_expired: bool,
) -> tuple[str, str]:
    """Return (machine_state, human_label) across the 10 explicit Meta connection states."""
    if not cfg.get("configured") and (not conn or conn.status != "connected"):
        return "connection_required", "Connection Required"
    if not conn or conn.status in ("disconnected", "demo"):
        return "not_connected", "Not Connected"
    if token_expired:
        return "access_token_expired", "Access Token Expired"
    if last_err and (
        not latest_sync
        or latest_sync.status != "success"
        or _as_utc(last_err.created_at) >= _as_utc(latest_sync.synced_at)
    ):
        if last_err.error_code == "TOKEN_EXPIRED":
            return "access_token_expired", "Access Token Expired"
        if last_err.error_code == "PERMISSION_REQUIRED":
            return "permission_required", "Permission Required"
        return "api_error", "API Error"
    if latest_sync:
        if latest_sync.status != "success":
            return "last_sync_failed", "Last Sync Failed"
        payload = latest_sync.cached_payload or {}
        if payload.get("summary") or payload.get("campaigns"):
            return "live_data_available", "Live Data Available"
        return "no_campaign_activity", "No Campaign Activity"
    if selected:
        return "connected", "Connected"
    return "connection_required", "Connection Required"


@router.get("/status")
async def get_meta_status(
    ctx: OrgContext = Depends(get_org_context),
    db: AsyncSession = Depends(get_db),
) -> dict:
    cfg = get_meta_config_status()
    conn = await db.scalar(
        select(AdPlatformConnection).where(
            AdPlatformConnection.organization_id == ctx.organization.id,
            AdPlatformConnection.platform == "meta_ads",
        )
    )
    accounts = (
        await db.scalars(
            select(MetaAdAccount)
            .where(MetaAdAccount.organization_id == ctx.organization.id)
            .order_by(MetaAdAccount.is_selected.desc(), MetaAdAccount.created_at.asc())
        )
    ).all()
    selected = next((a for a in accounts if a.is_selected), accounts[0] if accounts else None)
    last_err = await db.scalar(
        select(MetaIntegrationError)
        .where(MetaIntegrationError.organization_id == ctx.organization.id)
        .order_by(MetaIntegrationError.created_at.desc())
    )
    latest_sync = await db.scalar(
        select(MetaAnalyticsSync)
        .where(MetaAnalyticsSync.organization_id == ctx.organization.id)
        .order_by(MetaAnalyticsSync.synced_at.desc())
    )

    meta_info = dict(conn.metadata_json or {}) if conn else {}
    expires_at_iso = meta_info.get("token_expires_at")
    token_expiring_soon = False
    token_expired = False
    if expires_at_iso:
        try:
            exp_dt = _as_utc(datetime.fromisoformat(expires_at_iso))
            now_utc = datetime.now(timezone.utc)
            token_expired = exp_dt < now_utc
            token_expiring_soon = exp_dt < now_utc + timedelta(days=7)
        except ValueError:
            pass

    connection_state, connection_state_label = _derive_connection_state(
        cfg=cfg,
        conn=conn,
        selected=selected,
        latest_sync=latest_sync,
        last_err=last_err,
        token_expired=token_expired,
    )

    config_status = "credentials_missing"
    if last_err and last_err.error_code == "PERMISSION_REQUIRED":
        config_status = "permission_missing"
    elif last_err and "oauth" in (last_err.endpoint or "").lower():
        config_status = "oauth_failed"
    elif conn and conn.status == "connected":
        config_status = "account_connected"
    elif cfg.get("configured"):
        config_status = "oauth_ready"

    return {
        "config": cfg,
        "config_status": config_status,
        "status": conn.status if conn else "disconnected",
        "connection_state": connection_state,
        "connection_state_label": connection_state_label,
        "permissions_granted": meta_info.get("scopes", []),
        "connected_account_name": selected.account_name if selected else meta_info.get("account_name"),
        "ad_account_id": selected.ad_account_id if selected else None,
        "currency": selected.currency if selected else None,
        "timezone": selected.timezone_name if selected else None,
        "last_synced_at": (
            (selected.last_synced_at if selected else None)
            or (conn.last_synced_at if conn else None)
        ),
        "token_expiring_soon": token_expiring_soon,
        "token_expired": token_expired,
        "accounts_count": len(accounts),
        "last_error": last_err.message if last_err else None,
        "last_error_code": last_err.error_code if last_err else None,
    }


@router.get("/config-check")
async def meta_config_check(
    ctx: OrgContext = Depends(get_org_context),
) -> dict:
    """Safe configuration diagnostic reporting whether Meta credentials are loaded without exposing secrets."""
    from pathlib import Path

    cfg = get_meta_config_status()
    checked_paths = [".env", "backend/.env", "../.env"]
    found_files = [p for p in checked_paths if Path(p).is_file()]
    return {
        "meta_app_id_configured": cfg["app_id_present"],
        "meta_app_secret_configured": cfg["app_secret_present"],
        "oauth_ready": cfg["configured"],
        "config_status": "oauth_ready" if cfg["configured"] else "credentials_missing",
        "graph_api_version": cfg["graph_api_version"],
        "redirect_uri": cfg["redirect_uri"],
        "env_files_found": found_files,
        "required_env_vars": [
            "META_APP_ID",
            "META_APP_SECRET",
            "META_REDIRECT_URI",
            "META_GRAPH_API_VERSION",
            "TOKEN_ENCRYPTION_KEY",
            "APP_BASE_URL",
        ],
    }


@router.post("/oauth/initiate")
async def initiate_meta_oauth(
    payload: OAuthInitiateRequest,
    ctx: OrgContext = Depends(require_roles("owner", "admin", "analyst")),
    db: AsyncSession = Depends(get_db),
) -> dict:
    cfg = get_meta_config_status()
    if not cfg["configured"]:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Meta OAuth is not configured on the server. Set META_APP_ID and META_APP_SECRET in backend .env.",
        )
    scopes = ["ads_read"]
    if payload.include_management_scopes:
        scopes.extend(["ads_management", "pages_show_list", "pages_read_engagement"])

    state_token = secrets.token_urlsafe(32)
    db.add(
        MetaOAuthState(
            organization_id=ctx.organization.id,
            user_id=ctx.user.id,
            state_token=state_token,
            requested_scopes=scopes,
            expires_at=datetime.now(timezone.utc) + timedelta(minutes=15),
        )
    )
    await db.commit()
    return {"authorization_url": build_meta_oauth_url(state_token, scopes), "scopes": scopes}


@router.get("/oauth/callback")
async def handle_meta_oauth_callback(
    code: Optional[str] = Query(default=None),
    state: Optional[str] = Query(default=None),
    error: Optional[str] = Query(default=None),
    error_description: Optional[str] = Query(default=None),
    db: AsyncSession = Depends(get_db),
):
    app_base = get_settings().APP_BASE_URL.rstrip("/")
    if error:
        return RedirectResponse(url=f"{app_base}/integrations?meta_error={error}")
    if not code or not state:
        return RedirectResponse(url=f"{app_base}/integrations?meta_error=missing_code_or_state")

    oauth_state = await db.scalar(
        select(MetaOAuthState).where(MetaOAuthState.state_token == state)
    )
    now = datetime.now(timezone.utc)
    if not oauth_state or oauth_state.used_at is not None or _as_utc(oauth_state.expires_at) < now:
        return RedirectResponse(url=f"{app_base}/integrations?meta_error=invalid_or_expired_state")

    oauth_state.used_at = now
    try:
        tok = await exchange_code_for_long_lived_token(code)
        accounts = await fetch_authorized_ad_accounts(tok["access_token"])
    except MetaAPIError as exc:
        await _record_meta_error(db, oauth_state.organization_id, "oauth/callback", exc)
        return RedirectResponse(url=f"{app_base}/integrations?meta_error=oauth_exchange_failed")

    conn = await db.scalar(
        select(AdPlatformConnection).where(
            AdPlatformConnection.organization_id == oauth_state.organization_id,
            AdPlatformConnection.platform == "meta_ads",
        )
    )
    expires_at = now + timedelta(seconds=int(tok.get("expires_in", 5184000)))
    meta_json = {
        "mode": "live_oauth",
        "scopes": oauth_state.requested_scopes,
        "token_expires_at": expires_at.isoformat(),
    }
    if not conn:
        conn = AdPlatformConnection(
            organization_id=oauth_state.organization_id,
            platform="meta_ads",
            status="connected",
            encrypted_tokens=encrypt_meta_token(tok["access_token"]),
            metadata_json=meta_json,
            last_synced_at=now,
        )
        db.add(conn)
        await db.flush()
    else:
        conn.status = "connected"
        conn.encrypted_tokens = encrypt_meta_token(tok["access_token"])
        conn.metadata_json = meta_json
        conn.last_synced_at = now

    # Upsert authorized Meta ad accounts
    for idx, acct in enumerate(accounts):
        existing = await db.scalar(
            select(MetaAdAccount).where(
                MetaAdAccount.organization_id == oauth_state.organization_id,
                MetaAdAccount.ad_account_id == acct["ad_account_id"],
            )
        )
        if existing:
            existing.account_name = acct["account_name"]
            existing.currency = acct["currency"]
            existing.timezone_name = acct["timezone_name"]
            existing.account_status = acct["account_status"]
            existing.last_synced_at = now
        else:
            db.add(
                MetaAdAccount(
                    organization_id=oauth_state.organization_id,
                    connection_id=conn.id,
                    ad_account_id=acct["ad_account_id"],
                    account_name=acct["account_name"],
                    currency=acct["currency"],
                    timezone_name=acct["timezone_name"],
                    account_status=acct["account_status"],
                    is_selected=(idx == 0),
                    last_synced_at=now,
                )
            )

    await log_audit_event(
        db,
        action="meta_oauth_connected",
        resource_type="ad_platform_connection",
        organization_id=oauth_state.organization_id,
        user_id=oauth_state.user_id,
        resource_id=str(conn.id),
        details={"accounts_discovered": len(accounts)},
    )
    await db.commit()
    return RedirectResponse(url=f"{app_base}/integrations?meta=connected")


@router.get("/accounts")
async def list_meta_accounts(
    ctx: OrgContext = Depends(get_org_context),
    db: AsyncSession = Depends(get_db),
) -> list[dict]:
    rows = (
        await db.scalars(
            select(MetaAdAccount)
            .where(MetaAdAccount.organization_id == ctx.organization.id)
            .order_by(MetaAdAccount.is_selected.desc(), MetaAdAccount.created_at.asc())
        )
    ).all()
    return [
        {
            "id": str(a.id),
            "ad_account_id": a.ad_account_id,
            "account_name": a.account_name,
            "currency": a.currency,
            "timezone_name": a.timezone_name,
            "account_status": a.account_status,
            "is_selected": a.is_selected,
            "last_synced_at": a.last_synced_at.isoformat() if a.last_synced_at else None,
        }
        for a in rows
    ]


@router.post("/accounts/{ad_account_id}/select")
async def select_meta_account(
    ad_account_id: str,
    ctx: OrgContext = Depends(require_roles("owner", "admin", "analyst")),
    db: AsyncSession = Depends(get_db),
) -> dict:
    norm_id = normalize_ad_account_id(ad_account_id)
    rows = (
        await db.scalars(
            select(MetaAdAccount).where(MetaAdAccount.organization_id == ctx.organization.id)
        )
    ).all()
    target = next(
        (a for a in rows if a.ad_account_id in (ad_account_id, norm_id)),
        None,
    )
    if not target:
        conn = await db.scalar(
            select(AdPlatformConnection).where(
                AdPlatformConnection.organization_id == ctx.organization.id,
                AdPlatformConnection.platform == "meta_ads",
                AdPlatformConnection.status == "connected",
            )
        )
        if not conn or not conn.encrypted_tokens:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Meta ad account not found. Connect Meta OAuth first.",
            )
        try:
            acct = await fetch_single_ad_account(decrypt_meta_token(conn.encrypted_tokens), norm_id)
        except MetaAPIError as exc:
            await _record_meta_error(db, ctx.organization.id, "accounts/select", exc)
            raise HTTPException(status_code=exc.status_code, detail=exc.message)
        target = MetaAdAccount(
            organization_id=ctx.organization.id,
            connection_id=conn.id,
            ad_account_id=acct["ad_account_id"],
            account_name=acct["account_name"],
            currency=acct["currency"],
            timezone_name=acct["timezone_name"],
            account_status=acct["account_status"],
            is_selected=True,
        )
        db.add(target)
        rows.append(target)

    for a in rows:
        a.is_selected = a.ad_account_id == target.ad_account_id
    await db.commit()
    return {
        "status": "selected",
        "ad_account_id": target.ad_account_id,
        "account_name": target.account_name,
        "currency": target.currency,
    }


@router.post("/disconnect")
async def disconnect_meta_account(
    ctx: OrgContext = Depends(require_roles("owner", "admin")),
    db: AsyncSession = Depends(get_db),
) -> dict:
    conn = await db.scalar(
        select(AdPlatformConnection).where(
            AdPlatformConnection.organization_id == ctx.organization.id,
            AdPlatformConnection.platform == "meta_ads",
        )
    )
    if conn:
        conn.status = "disconnected"
        conn.encrypted_tokens = None
        conn.metadata_json = {"mode": "disconnected"}
    await log_audit_event(
        db,
        action="meta_disconnected",
        resource_type="ad_platform_connection",
        organization_id=ctx.organization.id,
        user_id=ctx.user.id,
    )
    await db.commit()
    return {"status": "disconnected"}


# ─── 2. Live Meta Analytics & Insights ──────────────────────────────────────

@router.get("/insights/account")
async def get_live_meta_account_insights(
    date_preset: str = Query(default="last_30d"),
    start_date: Optional[date] = Query(default=None),
    end_date: Optional[date] = Query(default=None),
    refresh: bool = Query(default=False),
    ctx: OrgContext = Depends(get_org_context),
    db: AsyncSession = Depends(get_db),
) -> dict:
    conn, token, account = await _get_active_meta_connection(db, ctx.organization.id)

    cached = await db.scalar(
        select(MetaAnalyticsSync)
        .where(
            MetaAnalyticsSync.organization_id == ctx.organization.id,
            MetaAnalyticsSync.ad_account_id == account.ad_account_id,
            MetaAnalyticsSync.date_preset == date_preset,
            MetaAnalyticsSync.status == "success",
        )
        .order_by(MetaAnalyticsSync.synced_at.desc())
    )
    now = datetime.now(timezone.utc)
    if (
        cached
        and not refresh
        and date_preset != "custom"
        and (now - _as_utc(cached.synced_at)) < timedelta(minutes=15)
    ):
        return {
            "mode": "live",
            "account": {
                "ad_account_id": account.ad_account_id,
                "account_name": account.account_name,
                "currency": account.currency,
                "timezone_name": account.timezone_name,
            },
            "last_synced_at": cached.synced_at.isoformat(),
            "is_stale": False,
            "data": cached.cached_payload,
        }

    try:
        acct_data = await fetch_meta_insights(
            token,
            account.ad_account_id,
            date_preset=date_preset,
            start_date=start_date.isoformat() if start_date else None,
            end_date=end_date.isoformat() if end_date else None,
            level="account",
        )
        camp_data = await fetch_meta_insights(
            token,
            account.ad_account_id,
            date_preset=date_preset,
            start_date=start_date.isoformat() if start_date else None,
            end_date=end_date.isoformat() if end_date else None,
            level="campaign",
        )
        summary_row = acct_data["rows"][0] if acct_data["rows"] else None
        camp_rows = camp_data["rows"]
        missing_metrics: list[str] = []
        if summary_row:
            for m_key in ("link_clicks", "conversions", "cost_per_conversion", "conversion_value", "frequency"):
                if summary_row.get(m_key) is None:
                    missing_metrics.append(m_key)
        data_state = (
            "live_data_available"
            if (summary_row is not None or len(camp_rows) > 0)
            else "no_campaign_activity"
        )
        payload = {
            "summary": summary_row,
            "campaigns": camp_rows,
            "data_state": data_state,
            "missing_metrics": missing_metrics,
        }
        sync_row = MetaAnalyticsSync(
            organization_id=ctx.organization.id,
            ad_account_id=account.ad_account_id,
            date_preset=date_preset,
            start_date=start_date,
            end_date=end_date,
            status="success",
            cached_payload=payload,
        )
        db.add(sync_row)
        account.last_synced_at = now
        conn.last_synced_at = now
        await db.commit()
        return {
            "mode": "live",
            "data_state": data_state,
            "missing_metrics": missing_metrics,
            "account": {
                "ad_account_id": account.ad_account_id,
                "account_name": account.account_name,
                "currency": account.currency,
                "timezone_name": account.timezone_name,
            },
            "last_synced_at": now.isoformat(),
            "is_stale": False,
            "data": payload,
        }
    except MetaAPIError as exc:
        db.add(
            MetaAnalyticsSync(
                organization_id=ctx.organization.id,
                ad_account_id=account.ad_account_id,
                date_preset=date_preset,
                start_date=start_date,
                end_date=end_date,
                status="failed",
                cached_payload={},
                error_message=exc.message,
            )
        )
        await _record_meta_error(db, ctx.organization.id, "insights/account", exc)
        if cached:
            return {
                "mode": "live",
                "data_state": (cached.cached_payload or {}).get("data_state", "last_sync_failed"),
                "missing_metrics": (cached.cached_payload or {}).get("missing_metrics", []),
                "account": {
                    "ad_account_id": account.ad_account_id,
                    "account_name": account.account_name,
                    "currency": account.currency,
                    "timezone_name": account.timezone_name,
                },
                "last_synced_at": cached.synced_at.isoformat(),
                "is_stale": True,
                "error": exc.message,
                "error_code": exc.error_code,
                "data": cached.cached_payload,
            }
        raise HTTPException(status_code=exc.status_code, detail=exc.message)


@router.get("/campaigns")
async def list_live_meta_campaigns(
    ctx: OrgContext = Depends(get_org_context),
    db: AsyncSession = Depends(get_db),
) -> dict:
    _, token, account = await _get_active_meta_connection(db, ctx.organization.id)
    try:
        items = await fetch_meta_campaigns(token, account.ad_account_id)
        return {"ad_account_id": account.ad_account_id, "currency": account.currency, "campaigns": items}
    except MetaAPIError as exc:
        await _record_meta_error(db, ctx.organization.id, "meta/campaigns", exc)
        raise HTTPException(status_code=exc.status_code, detail=exc.message)


# ─── 3. Meta Campaign Builder (PAUSED-First + Explicit Activation) ────────────

@router.get("/builder/drafts")
async def list_campaign_drafts(
    ctx: OrgContext = Depends(get_org_context),
    db: AsyncSession = Depends(get_db),
) -> list[dict]:
    rows = (
        await db.scalars(
            select(MetaCampaignDraft)
            .where(MetaCampaignDraft.organization_id == ctx.organization.id)
            .order_by(MetaCampaignDraft.updated_at.desc())
        )
    ).all()
    return [
        {
            "id": str(d.id),
            "ad_account_id": d.ad_account_id,
            "name": d.name,
            "objective": d.objective,
            "special_ad_categories": d.special_ad_categories,
            "budget_type": d.budget_type,
            "budget_amount": float(d.budget_amount),
            "currency": d.currency,
            "start_date": d.start_date.isoformat(),
            "end_date": d.end_date.isoformat() if d.end_date else None,
            "targeting_json": d.targeting_json,
            "placements": d.placements,
            "creative_json": d.creative_json,
            "publish_status": d.publish_status,
            "meta_campaign_id": d.meta_campaign_id,
            "meta_adset_id": d.meta_adset_id,
            "meta_creative_id": d.meta_creative_id,
            "meta_ad_id": d.meta_ad_id,
            "delivery_status": d.delivery_status,
            "last_error": d.last_error,
            "created_at": d.created_at.isoformat(),
        }
        for d in rows
    ]


@router.post("/builder/drafts", status_code=status.HTTP_201_CREATED)
async def create_campaign_draft(
    payload: DraftCreateRequest,
    ctx: OrgContext = Depends(require_roles("owner", "admin", "analyst")),
    db: AsyncSession = Depends(get_db),
) -> dict:
    if payload.end_date and payload.end_date < payload.start_date:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="End date cannot be earlier than start date.",
        )
    if payload.budget_type == "lifetime" and not payload.end_date:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Lifetime budget campaigns require an end date.",
        )

    idem = payload.idempotency_key or f"{ctx.organization.id}-{uuid.uuid4().hex}"
    existing = await db.scalar(
        select(MetaCampaignDraft).where(MetaCampaignDraft.idempotency_key == idem)
    )
    if existing:
        return {"id": str(existing.id), "publish_status": existing.publish_status, "duplicate": True}

    draft = MetaCampaignDraft(
        organization_id=ctx.organization.id,
        created_by=ctx.user.id,
        ad_account_id=payload.ad_account_id,
        name=payload.name.strip(),
        objective=payload.objective,
        special_ad_categories=payload.special_ad_categories,
        budget_type=payload.budget_type,
        budget_amount=payload.budget_amount,
        currency=payload.currency,
        start_date=payload.start_date,
        end_date=payload.end_date,
        targeting_json=payload.targeting_json,
        placements=payload.placements,
        creative_json=payload.creative_json,
        publish_status="draft",
        idempotency_key=idem,
    )
    db.add(draft)
    await log_audit_event(
        db,
        action="meta_campaign_draft_created",
        resource_type="meta_campaign_draft",
        organization_id=ctx.organization.id,
        user_id=ctx.user.id,
        resource_id=str(draft.id),
    )
    await db.commit()
    return {"id": str(draft.id), "publish_status": draft.publish_status}


@router.post("/builder/drafts/{draft_id}/publish-paused")
async def publish_draft_paused_to_meta(
    draft_id: uuid.UUID,
    payload: ConfirmActionRequest,
    ctx: OrgContext = Depends(require_roles("owner", "admin", "analyst")),
    db: AsyncSession = Depends(get_db),
) -> dict:
    if not payload.confirmed:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Explicit customer confirmation is required before submitting to Meta.",
        )
    draft = await db.scalar(
        select(MetaCampaignDraft).where(
            MetaCampaignDraft.id == draft_id,
            MetaCampaignDraft.organization_id == ctx.organization.id,
        )
    )
    if not draft:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Campaign draft not found")
    if draft.meta_campaign_id:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Campaign already submitted to Meta (duplicate submission prevented).",
        )

    _, token, account = await _get_active_meta_connection(db, ctx.organization.id)
    target_account_id = draft.ad_account_id or account.ad_account_id

    try:
        res = await create_paused_meta_campaign_hierarchy(
            token,
            target_account_id,
            {
                "name": draft.name,
                "objective": draft.objective,
                "special_ad_categories": json.dumps(draft.special_ad_categories or []),
                "budget_type": draft.budget_type,
                "budget_amount": float(draft.budget_amount),
                "targeting_json": json.dumps(draft.targeting_json or {"geo_locations": {"countries": ["IN"]}}),
                "object_story_spec": json.dumps(draft.creative_json or {}),
            },
        )
        draft.ad_account_id = target_account_id
        draft.meta_campaign_id = res["meta_campaign_id"]
        draft.meta_adset_id = res["meta_adset_id"]
        draft.meta_creative_id = res["meta_creative_id"]
        draft.meta_ad_id = res["meta_ad_id"]
        draft.publish_status = "paused"
        draft.delivery_status = "PAUSED"
        draft.last_error = None
        await log_audit_event(
            db,
            action="meta_campaign_created_paused",
            resource_type="meta_campaign_draft",
            organization_id=ctx.organization.id,
            user_id=ctx.user.id,
            resource_id=str(draft.id),
            details={"meta_campaign_id": res["meta_campaign_id"], "status": "PAUSED"},
        )
        await db.commit()
        return {"id": str(draft.id), **res}
    except MetaAPIError as exc:
        draft.publish_status = "failed"
        draft.last_error = exc.message
        await _record_meta_error(db, ctx.organization.id, "builder/publish-paused", exc)
        raise HTTPException(status_code=exc.status_code, detail=exc.message)


@router.post("/builder/drafts/{draft_id}/activate")
async def activate_meta_campaign(
    draft_id: uuid.UUID,
    payload: ConfirmActionRequest,
    ctx: OrgContext = Depends(require_roles("owner", "admin")),
    db: AsyncSession = Depends(get_db),
) -> dict:
    if not payload.confirmed:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Explicit customer confirmation is required to activate a live Meta campaign.",
        )
    draft = await db.scalar(
        select(MetaCampaignDraft).where(
            MetaCampaignDraft.id == draft_id,
            MetaCampaignDraft.organization_id == ctx.organization.id,
        )
    )
    if not draft or not draft.meta_campaign_id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Published Meta campaign not found")

    _, token, _ = await _get_active_meta_connection(db, ctx.organization.id)
    try:
        res = await set_meta_campaign_status(token, draft.meta_campaign_id, "ACTIVE")
        eff = (res.get("effective_status") or "PENDING_REVIEW").lower()
        draft.delivery_status = res.get("effective_status") or "ACTIVE"
        draft.publish_status = "active" if eff == "active" else "pending_review"
        await log_audit_event(
            db,
            action="meta_campaign_activated",
            resource_type="meta_campaign_draft",
            organization_id=ctx.organization.id,
            user_id=ctx.user.id,
            resource_id=str(draft.id),
            details={"meta_campaign_id": draft.meta_campaign_id, "effective_status": draft.delivery_status},
        )
        await db.commit()
        return {"id": str(draft.id), "publish_status": draft.publish_status, "delivery_status": draft.delivery_status}
    except MetaAPIError as exc:
        await _record_meta_error(db, ctx.organization.id, "builder/activate", exc)
        raise HTTPException(status_code=exc.status_code, detail=exc.message)


@router.post("/builder/drafts/{draft_id}/pause")
async def pause_meta_campaign(
    draft_id: uuid.UUID,
    ctx: OrgContext = Depends(require_roles("owner", "admin", "analyst")),
    db: AsyncSession = Depends(get_db),
) -> dict:
    draft = await db.scalar(
        select(MetaCampaignDraft).where(
            MetaCampaignDraft.id == draft_id,
            MetaCampaignDraft.organization_id == ctx.organization.id,
        )
    )
    if not draft or not draft.meta_campaign_id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Published Meta campaign not found")

    _, token, _ = await _get_active_meta_connection(db, ctx.organization.id)
    try:
        res = await set_meta_campaign_status(token, draft.meta_campaign_id, "PAUSED")
        draft.delivery_status = res.get("effective_status") or "PAUSED"
        draft.publish_status = "paused"
        await db.commit()
        return {"id": str(draft.id), "publish_status": draft.publish_status, "delivery_status": draft.delivery_status}
    except MetaAPIError as exc:
        await _record_meta_error(db, ctx.organization.id, "builder/pause", exc)
        raise HTTPException(status_code=exc.status_code, detail=exc.message)


@router.get("/builder/drafts/{draft_id}/delivery-status")
async def get_meta_campaign_delivery_status(
    draft_id: uuid.UUID,
    ctx: OrgContext = Depends(get_org_context),
    db: AsyncSession = Depends(get_db),
) -> dict:
    draft = await db.scalar(
        select(MetaCampaignDraft).where(
            MetaCampaignDraft.id == draft_id,
            MetaCampaignDraft.organization_id == ctx.organization.id,
        )
    )
    if not draft or not draft.meta_campaign_id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Published Meta campaign not found")

    _, token, _ = await _get_active_meta_connection(db, ctx.organization.id)
    try:
        res = await fetch_meta_campaign_delivery_status(token, draft.meta_campaign_id)
        draft.delivery_status = res.get("effective_status") or res.get("status")
        await db.commit()
        return res
    except MetaAPIError as exc:
        await _record_meta_error(db, ctx.organization.id, "builder/delivery-status", exc)
        raise HTTPException(status_code=exc.status_code, detail=exc.message)
