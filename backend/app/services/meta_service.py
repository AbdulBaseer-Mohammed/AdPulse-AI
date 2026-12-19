import asyncio
import base64
import hashlib
import logging
from typing import Any, Optional
from urllib.parse import urlencode

import httpx
from cryptography.fernet import Fernet

from app.core.config import get_settings

logger = logging.getLogger(__name__)


class MetaAPIError(Exception):
    """Structured Meta Graph API error without leaking access tokens."""

    def __init__(self, message: str, status_code: int = 502, error_code: Optional[str] = None):
        super().__init__(message)
        self.message = message
        self.status_code = status_code
        self.error_code = error_code


def _get_token_fernet() -> Fernet:
    settings = get_settings()
    raw_key = (settings.TOKEN_ENCRYPTION_KEY or settings.ENCRYPTION_KEY).strip()
    digest = hashlib.sha256(raw_key.encode("utf-8")).digest()
    return Fernet(base64.urlsafe_b64encode(digest))


def encrypt_meta_token(token: str) -> str:
    return _get_token_fernet().encrypt(token.encode("utf-8")).decode("utf-8")


def decrypt_meta_token(ciphertext: str) -> str:
    return _get_token_fernet().decrypt(ciphertext.encode("utf-8")).decode("utf-8")


def get_meta_config_status() -> dict[str, Any]:
    settings = get_settings()
    app_id = (settings.META_APP_ID or "").strip()
    app_secret = (settings.META_APP_SECRET or "").strip()
    configured = bool(app_id and app_secret)
    return {
        "configured": configured,
        "graph_api_version": settings.META_GRAPH_API_VERSION or "v27.0",
        "redirect_uri": settings.META_REDIRECT_URI,
        "app_id_present": bool(app_id),
        "app_secret_present": bool(app_secret),
    }


def build_meta_oauth_url(state: str, scopes: list[str]) -> str:
    settings = get_settings()
    version = settings.META_GRAPH_API_VERSION or "v27.0"
    params = urlencode(
        {
            "client_id": settings.META_APP_ID,
            "redirect_uri": settings.META_REDIRECT_URI,
            "state": state,
            "response_type": "code",
            "scope": ",".join(scopes),
        }
    )
    return f"https://www.facebook.com/{version}/dialog/oauth?{params}"


async def _meta_request(
    method: str,
    path: str,
    *,
    access_token: Optional[str] = None,
    params: Optional[dict[str, Any]] = None,
    data: Optional[dict[str, Any]] = None,
    retries: int = 2,
) -> dict[str, Any]:
    settings = get_settings()
    version = settings.META_GRAPH_API_VERSION or "v27.0"
    url = path if path.startswith("https://") else f"https://graph.facebook.com/{version}/{path.lstrip('/')}"

    req_params = dict(params or {})
    if access_token:
        req_params["access_token"] = access_token

    async with httpx.AsyncClient(timeout=25.0) as client:
        for attempt in range(retries + 1):
            try:
                resp = await client.request(method, url, params=req_params, data=data)
            except httpx.HTTPError as exc:
                if attempt < retries:
                    await asyncio.sleep(0.5 * (attempt + 1))
                    continue
                raise MetaAPIError("Meta Graph API network error. Please try again.", status_code=503) from exc

            if resp.status_code in (429, 500, 502, 503) and attempt < retries:
                await asyncio.sleep(0.75 * (attempt + 1))
                continue

            try:
                body = resp.json()
            except Exception:
                body = {}

            if resp.status_code >= 400 or "error" in body:
                err = body.get("error") or {}
                code = str(err.get("code", resp.status_code))
                msg = err.get("message") or f"Meta API request failed ({resp.status_code})"
                # Map expired/revoked tokens (190), permissions (10, 200, 294), or rate limit (4, 17, 32, 613)
                if code == "190":
                    raise MetaAPIError(
                        "Meta access token has expired or been revoked. Please reconnect your Meta account.",
                        status_code=401,
                        error_code="TOKEN_EXPIRED",
                    )
                if code in ("10", "200", "294") or "permission" in msg.lower():
                    raise MetaAPIError(
                        "Missing required Meta Ads permissions (e.g., ads_read or ads_management). Reconnect and grant access.",
                        status_code=403,
                        error_code="PERMISSION_REQUIRED",
                    )
                if code in ("4", "17", "32", "613"):
                    raise MetaAPIError(
                        "Meta API rate limit reached. Showing cached results if available; try again shortly.",
                        status_code=429,
                        error_code="RATE_LIMIT",
                    )
                raise MetaAPIError(msg, status_code=400 if resp.status_code < 500 else 502, error_code=code)

            return body

    raise MetaAPIError("Meta API request failed after retries", status_code=503)


async def exchange_code_for_long_lived_token(code: str) -> dict[str, Any]:
    settings = get_settings()
    if not settings.META_APP_ID or not settings.META_APP_SECRET:
        raise MetaAPIError(
            "Meta App credentials (META_APP_ID / META_APP_SECRET) are not configured on the server.",
            status_code=503,
            error_code="META_NOT_CONFIGURED",
        )
    short_data = await _meta_request(
        "GET",
        "oauth/access_token",
        params={
            "client_id": settings.META_APP_ID,
            "redirect_uri": settings.META_REDIRECT_URI,
            "client_secret": settings.META_APP_SECRET,
            "code": code,
        },
    )
    short_token = short_data.get("access_token")
    if not short_token:
        raise MetaAPIError("Meta OAuth did not return an access token.", status_code=502)

    # Attempt exchange for 60-day long-lived token
    try:
        long_data = await _meta_request(
            "GET",
            "oauth/access_token",
            params={
                "grant_type": "fb_exchange_token",
                "client_id": settings.META_APP_ID,
                "client_secret": settings.META_APP_SECRET,
                "fb_exchange_token": short_token,
            },
        )
        return {
            "access_token": long_data.get("access_token", short_token),
            "expires_in": long_data.get("expires_in", short_data.get("expires_in", 5184000)),
        }
    except MetaAPIError:
        return {"access_token": short_token, "expires_in": short_data.get("expires_in", 3600)}


def normalize_ad_account_id(ad_account_id: str) -> str:
    cleaned = ad_account_id.strip()
    if not cleaned.startswith("act_"):
        return f"act_{cleaned}"
    return cleaned


async def fetch_single_ad_account(access_token: str, ad_account_id: str) -> dict[str, Any]:
    act_id = normalize_ad_account_id(ad_account_id)
    item = await _meta_request(
        "GET",
        act_id,
        access_token=access_token,
        params={"fields": "id,account_id,name,currency,timezone_name,account_status"},
    )
    return {
        "ad_account_id": item.get("id") or act_id,
        "account_name": item.get("name") or act_id,
        "currency": item.get("currency") or "USD",
        "timezone_name": item.get("timezone_name") or "UTC",
        "account_status": int(item.get("account_status", 1)),
    }


async def fetch_authorized_ad_accounts(access_token: str) -> list[dict[str, Any]]:
    accounts: list[dict[str, Any]] = []
    next_url: Optional[str] = None
    for _ in range(10):  # bounded pagination
        if next_url:
            body = await _meta_request("GET", next_url)
        else:
            body = await _meta_request(
                "GET",
                "me/adaccounts",
                access_token=access_token,
                params={
                    "fields": "id,account_id,name,currency,timezone_name,account_status",
                    "limit": 50,
                },
            )
        for item in body.get("data", []):
            accounts.append(
                {
                    "ad_account_id": item.get("id") or f"act_{item.get('account_id')}",
                    "account_name": item.get("name") or item.get("id"),
                    "currency": item.get("currency") or "USD",
                    "timezone_name": item.get("timezone_name") or "UTC",
                    "account_status": int(item.get("account_status", 1)),
                }
            )
        next_url = (body.get("paging") or {}).get("next")
        if not next_url:
            break
    return accounts


def _extract_conversions_and_value(row: dict[str, Any]) -> tuple[Optional[float], Optional[float]]:
    actions = row.get("actions") or []
    action_values = row.get("action_values") or []
    conv_types = {"purchase", "omni_purchase", "lead", "complete_registration", "offsite_conversion.fb_pixel_purchase"}

    total_conv: Optional[float] = None
    for act in actions:
        if act.get("action_type") in conv_types:
            val = float(act.get("value", 0))
            total_conv = (total_conv or 0.0) + val

    total_val: Optional[float] = None
    for av in action_values:
        if av.get("action_type") in conv_types:
            val = float(av.get("value", 0))
            total_val = (total_val or 0.0) + val

    return total_conv, total_val


def _normalize_insight_row(row: dict[str, Any]) -> dict[str, Any]:
    impressions = int(float(row.get("impressions", 0) or 0))
    reach = int(float(row.get("reach", 0) or 0))
    clicks = int(float(row.get("clicks", 0) or 0))
    link_clicks = None
    for act in row.get("actions") or []:
        if act.get("action_type") == "link_click":
            link_clicks = int(float(act.get("value", 0) or 0))
            break
    spend = float(row.get("spend", 0) or 0)
    frequency = float(row["frequency"]) if row.get("frequency") is not None else None
    conversions, conversion_value = _extract_conversions_and_value(row)

    ctr = round((clicks / impressions) * 100.0, 4) if impressions > 0 else None
    cpc = round(spend / clicks, 4) if clicks > 0 else None
    cpm = round((spend / impressions) * 1000.0, 4) if impressions > 0 else None
    cpa = round(spend / conversions, 4) if (conversions is not None and conversions > 0) else None

    return {
        "date_start": row.get("date_start"),
        "date_stop": row.get("date_stop"),
        "campaign_id": row.get("campaign_id"),
        "campaign_name": row.get("campaign_name"),
        "impressions": impressions,
        "reach": reach,
        "clicks": clicks,
        "link_clicks": link_clicks,
        "spend": round(spend, 4),
        "ctr": ctr,
        "cpc": cpc,
        "cpm": cpm,
        "frequency": round(frequency, 2) if frequency is not None else None,
        "conversions": conversions,
        "cost_per_conversion": cpa,
        "conversion_value": round(conversion_value, 4) if conversion_value is not None else None,
    }


async def fetch_meta_insights(
    access_token: str,
    ad_account_id: str,
    date_preset: str = "last_30d",
    start_date: Optional[str] = None,
    end_date: Optional[str] = None,
    level: str = "account",
) -> dict[str, Any]:
    fields = "impressions,reach,clicks,spend,ctr,cpc,cpm,frequency,actions,action_values,campaign_id,campaign_name"
    params: dict[str, Any] = {
        "fields": fields,
        "level": level,
        "limit": 100,
    }
    if date_preset == "custom" and start_date and end_date:
        params["time_range"] = f'{{"since":"{start_date}","until":"{end_date}"}}'
    else:
        params["date_preset"] = date_preset

    rows: list[dict[str, Any]] = []
    next_url: Optional[str] = None
    last_paging: Any = None
    for _ in range(10):  # bounded pagination
        if next_url:
            body = await _meta_request("GET", next_url)
        else:
            body = await _meta_request(
                "GET", f"{ad_account_id}/insights", access_token=access_token, params=params
            )
        rows.extend(_normalize_insight_row(r) for r in body.get("data", []))
        last_paging = body.get("paging")
        next_url = (last_paging or {}).get("next")
        if not next_url:
            break
    return {"rows": rows, "paging": last_paging}


async def fetch_meta_campaigns(access_token: str, ad_account_id: str) -> list[dict[str, Any]]:
    campaigns: list[dict[str, Any]] = []
    next_url: Optional[str] = None
    for _ in range(10):
        if next_url:
            body = await _meta_request("GET", next_url)
        else:
            body = await _meta_request(
                "GET",
                f"{ad_account_id}/campaigns",
                access_token=access_token,
                params={
                    "fields": "id,name,objective,status,effective_status,daily_budget,lifetime_budget,created_time",
                    "limit": 50,
                },
            )
        campaigns.extend(body.get("data", []))
        next_url = (body.get("paging") or {}).get("next")
        if not next_url:
            break
    return campaigns


async def create_paused_meta_campaign_hierarchy(
    access_token: str,
    ad_account_id: str,
    draft_payload: dict[str, Any],
) -> dict[str, Any]:
    """Create Campaign -> AdSet -> AdCreative -> Ad in PAUSED status for safety."""
    # 1. Campaign (always PAUSED)
    camp_res = await _meta_request(
        "POST",
        f"{ad_account_id}/campaigns",
        access_token=access_token,
        data={
            "name": draft_payload["name"],
            "objective": draft_payload["objective"],
            "status": "PAUSED",
            "special_ad_categories": draft_payload.get("special_ad_categories") or "[]",
        },
    )
    meta_campaign_id = camp_res["id"]

    # 2. Ad Set (always PAUSED; budget in minor currency units e.g. cents/paise)
    budget_minor = int(round(float(draft_payload["budget_amount"]) * 100))
    adset_data: dict[str, Any] = {
        "name": f"{draft_payload['name']} - AdSet",
        "campaign_id": meta_campaign_id,
        "status": "PAUSED",
        "billing_event": "IMPRESSIONS",
        "optimization_goal": "LINK_CLICKS",
        "targeting": draft_payload.get("targeting_json") or '{"geo_locations":{"countries":["IN"]}}',
    }
    if draft_payload.get("budget_type") == "lifetime":
        adset_data["lifetime_budget"] = str(budget_minor)
    else:
        adset_data["daily_budget"] = str(budget_minor)

    adset_res = await _meta_request("POST", f"{ad_account_id}/adsets", access_token=access_token, data=adset_data)
    meta_adset_id = adset_res["id"]

    # 3. Ad Creative
    creative_data = {
        "name": f"{draft_payload['name']} - Creative",
        "object_story_spec": draft_payload.get("object_story_spec") or "{}",
    }
    creative_res = await _meta_request(
        "POST", f"{ad_account_id}/adcreatives", access_token=access_token, data=creative_data
    )
    meta_creative_id = creative_res["id"]

    # 4. Ad (always PAUSED)
    ad_res = await _meta_request(
        "POST",
        f"{ad_account_id}/ads",
        access_token=access_token,
        data={
            "name": f"{draft_payload['name']} - Ad",
            "adset_id": meta_adset_id,
            "creative": f'{{"creative_id":"{meta_creative_id}"}}',
            "status": "PAUSED",
        },
    )
    return {
        "meta_campaign_id": meta_campaign_id,
        "meta_adset_id": meta_adset_id,
        "meta_creative_id": meta_creative_id,
        "meta_ad_id": ad_res["id"],
        "publish_status": "paused",
        "delivery_status": "PAUSED",
    }


async def set_meta_campaign_status(
    access_token: str, meta_campaign_id: str, new_status: str
) -> dict[str, Any]:
    await _meta_request(
        "POST",
        meta_campaign_id,
        access_token=access_token,
        data={"status": new_status},
    )
    return await fetch_meta_campaign_delivery_status(access_token, meta_campaign_id)


async def fetch_meta_campaign_delivery_status(
    access_token: str, meta_campaign_id: str
) -> dict[str, Any]:
    return await _meta_request(
        "GET",
        meta_campaign_id,
        access_token=access_token,
        params={"fields": "id,name,status,effective_status,issues_info"},
    )
