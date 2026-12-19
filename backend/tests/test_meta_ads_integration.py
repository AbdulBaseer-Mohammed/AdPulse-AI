from datetime import date, timedelta
from unittest.mock import AsyncMock, patch

import pytest
from httpx import AsyncClient

from app.core.security import hash_password
from app.models.auth import Organization, OrganizationMember, User
from app.services.meta_service import MetaAPIError
from tests.conftest import _SyncSessionLocal


def _ensure_admin_user() -> str:
    with _SyncSessionLocal() as db:
        admin = db.query(User).filter(User.email == "meta-admin@adpulse.ai").first()
        if not admin:
            admin = User(
                email="meta-admin@adpulse.ai",
                password_hash=hash_password("AdminPass123!"),
                full_name="Meta Platform Admin",
                is_active=True,
                platform_role="admin",
                account_status="active",
            )
            db.add(admin)
            db.flush()
            org = Organization(name="Admin Meta HQ", slug="admin-meta-hq", default_currency="INR")
            db.add(org)
            db.flush()
            db.add(OrganizationMember(organization_id=org.id, user_id=admin.id, role="owner"))
            db.commit()
        return admin.email


@pytest.mark.asyncio
async def test_meta_oauth_insights_paused_builder_and_isolation(client: AsyncClient, monkeypatch):
    monkeypatch.setenv("META_APP_ID", "test-meta-app-id")
    monkeypatch.setenv("META_APP_SECRET", "test-meta-app-secret")
    from app.core.config import get_settings

    get_settings.cache_clear()

    # Register Client A and Client B
    reg_a = await client.post(
        "/api/v1/auth/register",
        json={
            "email": "meta-a@adpulse.ai",
            "password": "StrongPassword123!",
            "full_name": "Meta Client A",
            "organization_name": "Meta Org A",
        },
    )
    assert reg_a.status_code == 201
    h_a = {"Authorization": f"Bearer {reg_a.json()['access_token']}"}

    reg_b = await client.post(
        "/api/v1/auth/register",
        json={
            "email": "meta-b@adpulse.ai",
            "password": "StrongPassword123!",
            "full_name": "Meta Client B",
            "organization_name": "Meta Org B",
        },
    )
    assert reg_b.status_code == 201
    h_b = {"Authorization": f"Bearer {reg_b.json()['access_token']}"}

    # 1. Initiate OAuth
    init_res = await client.post(
        "/api/v1/meta/oauth/initiate",
        headers=h_a,
        json={"include_management_scopes": True},
    )
    assert init_res.status_code == 200
    auth_url = init_res.json()["authorization_url"]
    assert "v27.0/dialog/oauth" in auth_url
    state_token = auth_url.split("state=")[1].split("&")[0]

    # 2. Invalid state rejected cleanly
    bad_cb = await client.get(
        "/api/v1/meta/oauth/callback?code=abc&state=forged-state",
        follow_redirects=False,
    )
    assert bad_cb.status_code in (302, 307)
    assert "invalid_or_expired_state" in bad_cb.headers["location"]

    # 3. Valid OAuth callback with mocked Meta token exchange & ad accounts
    mock_accounts = [
        {
            "ad_account_id": "act_998877",
            "account_name": "UrbanStep Meta Live (Test Mock)",
            "currency": "INR",
            "timezone_name": "Asia/Kolkata",
            "account_status": 1,
        }
    ]
    with patch(
        "app.api.v1.meta_ads.exchange_code_for_long_lived_token",
        new=AsyncMock(return_value={"access_token": "mock_secret_meta_token", "expires_in": 5184000}),
    ), patch(
        "app.api.v1.meta_ads.fetch_authorized_ad_accounts",
        new=AsyncMock(return_value=mock_accounts),
    ):
        ok_cb = await client.get(
            f"/api/v1/meta/oauth/callback?code=valid_code&state={state_token}",
            follow_redirects=False,
        )
        assert ok_cb.status_code in (302, 307)
        assert "meta=connected" in ok_cb.headers["location"]

    # Status never exposes raw token
    st_a = await client.get("/api/v1/meta/status", headers=h_a)
    assert st_a.status_code == 200
    assert st_a.json()["status"] == "connected"
    assert st_a.json()["ad_account_id"] == "act_998877"
    assert "mock_secret_meta_token" not in str(st_a.json())

    # Client B cannot see Client A's Meta connection
    st_b = await client.get("/api/v1/meta/status", headers=h_b)
    assert st_b.json()["status"] == "disconnected"

    # 4. Live Insights with missing conversions returns None (never fabricated 0)
    mock_acct_insights = {
        "rows": [
            {
                "impressions": 15000,
                "reach": 12000,
                "clicks": 450,
                "link_clicks": 400,
                "spend": 2500.0,
                "ctr": 3.0,
                "cpc": 5.5556,
                "cpm": 166.6667,
                "frequency": 1.25,
                "conversions": None,
                "cost_per_conversion": None,
                "conversion_value": None,
            }
        ]
    }
    with patch("app.api.v1.meta_ads.fetch_meta_insights", new=AsyncMock(return_value=mock_acct_insights)):
        ins = await client.get("/api/v1/meta/insights/account?date_preset=last_7d&refresh=true", headers=h_a)
        assert ins.status_code == 200
        assert ins.json()["mode"] == "live"
        assert ins.json()["account"]["currency"] == "INR"
        assert ins.json()["data"]["summary"]["conversions"] is None

    # 5. Campaign Builder: Draft -> Confirm PAUSED -> Prevent Duplicate -> Explicit Activate
    draft_res = await client.post(
        "/api/v1/meta/builder/drafts",
        headers=h_a,
        json={
            "name": "Monsoon Sneakers Meta",
            "objective": "OUTCOME_TRAFFIC",
            "budget_type": "daily",
            "budget_amount": 800,
            "currency": "INR",
            "start_date": date.today().isoformat(),
            "end_date": (date.today() + timedelta(days=10)).isoformat(),
            "creative_json": {"headline": "Run Dry", "primary_text": "Monsoon grip", "cta": "SHOP_NOW"},
        },
    )
    assert draft_res.status_code == 201
    draft_id = draft_res.json()["id"]

    # Unconfirmed publish rejected
    unconf = await client.post(
        f"/api/v1/meta/builder/drafts/{draft_id}/publish-paused",
        headers=h_a,
        json={"confirmed": False},
    )
    assert unconf.status_code == 400

    # Confirmed publish creates PAUSED campaign
    mock_created = {
        "meta_campaign_id": "12020001",
        "meta_adset_id": "12020002",
        "meta_creative_id": "12020003",
        "meta_ad_id": "12020004",
        "publish_status": "paused",
        "delivery_status": "PAUSED",
    }
    with patch(
        "app.api.v1.meta_ads.create_paused_meta_campaign_hierarchy",
        new=AsyncMock(return_value=mock_created),
    ):
        pub = await client.post(
            f"/api/v1/meta/builder/drafts/{draft_id}/publish-paused",
            headers=h_a,
            json={"confirmed": True},
        )
        assert pub.status_code == 200
        assert pub.json()["publish_status"] == "paused"
        assert pub.json()["delivery_status"] == "PAUSED"

    # Duplicate submission rejected (409)
    dup = await client.post(
        f"/api/v1/meta/builder/drafts/{draft_id}/publish-paused",
        headers=h_a,
        json={"confirmed": True},
    )
    assert dup.status_code == 409

    # Explicit activation required
    with patch(
        "app.api.v1.meta_ads.set_meta_campaign_status",
        new=AsyncMock(return_value={"id": "12020001", "status": "ACTIVE", "effective_status": "ACTIVE"}),
    ):
        act = await client.post(
            f"/api/v1/meta/builder/drafts/{draft_id}/activate",
            headers=h_a,
            json={"confirmed": True},
        )
        assert act.status_code == 200
        assert act.json()["publish_status"] == "active"

    # 6. Admin Meta Platform Overview never leaks private tokens
    admin_email = _ensure_admin_user()
    admin_tok = (
        await client.post(
            "/api/v1/auth/login",
            json={"email": admin_email, "password": "AdminPass123!"},
        )
    ).json()["access_token"]
    admin_meta = await client.get(
        "/api/v1/admin/meta-overview",
        headers={"Authorization": f"Bearer {admin_tok}"},
    )
    assert admin_meta.status_code == 200
    assert admin_meta.json()["summary"]["connected_meta_workspaces"] >= 1
    assert "mock_secret_meta_token" not in str(admin_meta.json())

    diag_res = await client.get(
        "/api/v1/admin/meta-diagnostics",
        headers={"Authorization": f"Bearer {admin_tok}"},
    )
    assert diag_res.status_code == 200
    assert len(diag_res.json()["workspaces"]) >= 1
    assert "mock_secret_meta_token" not in str(diag_res.json())

    # No campaign activity state when Meta returns empty insights rows
    with patch(
        "app.api.v1.meta_ads.fetch_meta_insights",
        new=AsyncMock(return_value={"rows": []}),
    ):
        no_act = await client.get("/api/v1/meta/insights/account?date_preset=today&refresh=true", headers=h_a)
        assert no_act.status_code == 200
        assert no_act.json()["data_state"] == "no_campaign_activity"

    st_no_act = await client.get("/api/v1/meta/status", headers=h_a)
    assert st_no_act.json()["connection_state"] == "no_campaign_activity"

    # Permission required error maps to permission_required state
    with patch(
        "app.api.v1.meta_ads.fetch_meta_insights",
        new=AsyncMock(side_effect=MetaAPIError("Missing ads_read", status_code=403, error_code="PERMISSION_REQUIRED")),
    ):
        perm_err = await client.get("/api/v1/meta/insights/account?date_preset=last_7d&refresh=true", headers=h_a)
        assert perm_err.status_code == 200
        assert perm_err.json()["is_stale"] is True
        assert perm_err.json()["error_code"] == "PERMISSION_REQUIRED"

    st_perm = await client.get("/api/v1/meta/status", headers=h_a)
    assert st_perm.json()["connection_state"] == "permission_required"

    # Expired token handling
    with patch(
        "app.api.v1.meta_ads.fetch_meta_insights",
        new=AsyncMock(side_effect=MetaAPIError("Token expired", status_code=401, error_code="TOKEN_EXPIRED")),
    ):
        stale = await client.get("/api/v1/meta/insights/account?date_preset=last_7d&refresh=true", headers=h_a)
        assert stale.status_code == 200
        assert stale.json()["is_stale"] is True

    st_exp = await client.get("/api/v1/meta/status", headers=h_a)
    assert st_exp.json()["connection_state"] == "access_token_expired"

    # Config-check diagnostic never exposes secrets
    cfg_chk = await client.get("/api/v1/meta/config-check", headers=h_a)
    assert cfg_chk.status_code == 200
    assert cfg_chk.json()["meta_app_id_configured"] is True
    assert cfg_chk.json()["meta_app_secret_configured"] is True
    assert "test-meta-app-secret" not in str(cfg_chk.json())

    # CSV template download & Meta Ads Manager export auto-mapping
    tpl = await client.get("/api/v1/imports/template")
    assert tpl.status_code == 200
    assert "campaign_name,platform,date" in tpl.text

    from app.services.csv_import import preview_csv_bytes

    meta_csv = (
        b"Campaign name,Reporting starts,Impressions,Reach,Link clicks,Amount spent (INR),Results\n"
        b"UrbanStep Monsoon,2026-12-01,12000,9800,340,1450.50,18\n"
    )
    prev = preview_csv_bytes(meta_csv)
    assert prev["suggested_mapping"]["campaign_name"] == "Campaign name"
    assert prev["suggested_mapping"]["date"] == "Reporting starts"
    assert prev["suggested_mapping"]["spend"] == "Amount spent (INR)"
    assert prev["suggested_mapping"]["clicks"] == "Link clicks"
    assert prev["suggested_mapping"]["conversions"] == "Results"

    get_settings.cache_clear()
