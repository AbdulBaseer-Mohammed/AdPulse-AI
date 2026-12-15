from datetime import date

import pytest

from app.services.analytics import compute_kpis_from_sums


def test_kpi_zero_division_safety():
    kpis = compute_kpis_from_sums(
        impressions=0,
        reach=0,
        clicks=0,
        spend=0.0,
        conversions=0,
        conversion_value=0.0,
    )
    assert kpis["ctr"] == 0.0
    assert kpis["cpc"] == 0.0
    assert kpis["cpa"] == 0.0
    assert kpis["cpm"] == 0.0
    assert kpis["conversion_rate"] == 0.0
    assert kpis["roas"] == 0.0


def test_kpi_aggregate_sums_formulas():
    kpis = compute_kpis_from_sums(
        impressions=10000,
        reach=8000,
        clicks=250,
        spend=500.0,
        conversions=25,
        conversion_value=2000.0,
    )
    assert kpis["ctr"] == 2.5
    assert kpis["cpc"] == 2.0
    assert kpis["cpa"] == 20.0
    assert kpis["cpm"] == 50.0
    assert kpis["conversion_rate"] == 10.0
    assert kpis["roas"] == 4.0


@pytest.mark.asyncio
async def test_auth_refresh_rotation_and_tenant_isolation(client):
    # Register Org A owner
    r1 = await client.post(
        "/api/v1/auth/register",
        json={
            "email": "owner_a@example.com",
            "password": "StrongPassword123!",
            "full_name": "Owner A",
            "organization_name": "Org Alpha",
        },
    )
    assert r1.status_code == 201
    tokens_a = r1.json()
    headers_a = {"Authorization": f"Bearer {tokens_a['access_token']}"}

    # Refresh token rotation
    r_ref = await client.post(
        "/api/v1/auth/refresh",
        json={"refresh_token": tokens_a["refresh_token"]},
    )
    assert r_ref.status_code == 200
    rotated = r_ref.json()
    assert rotated["refresh_token"] != tokens_a["refresh_token"]

    # Reuse old refresh token -> rejected
    r_reuse = await client.post(
        "/api/v1/auth/refresh",
        json={"refresh_token": tokens_a["refresh_token"]},
    )
    assert r_reuse.status_code == 401

    # Register Org B owner
    r2 = await client.post(
        "/api/v1/auth/register",
        json={
            "email": "owner_b@example.com",
            "password": "StrongPassword123!",
            "full_name": "Owner B",
            "organization_name": "Org Beta",
        },
    )
    assert r2.status_code == 201
    headers_b = {"Authorization": f"Bearer {r2.json()['access_token']}"}

    # Org A creates a campaign
    c_res = await client.post(
        "/api/v1/campaigns",
        headers=headers_a,
        json={
            "name": "Alpha Secret Campaign",
            "product_or_service": "Alpha SaaS",
            "platform": "google_ads",
            "objective": "conversions",
            "total_budget": "5000.00",
            "daily_budget": "100.00",
            "start_date": date.today().isoformat(),
            "status": "active",
        },
    )
    assert c_res.status_code == 201
    camp_a_id = c_res.json()["id"]
    org_a_id = c_res.json()["organization_id"]

    # Org B cannot access Org A campaign or spoof X-Organization-Id
    b_get = await client.get(f"/api/v1/campaigns/{camp_a_id}", headers=headers_b)
    assert b_get.status_code == 404

    spoof_get = await client.get(
        "/api/v1/campaigns",
        headers={**headers_b, "X-Organization-Id": org_a_id},
    )
    assert spoof_get.status_code == 403

    # Invite a viewer to Org A and verify RBAC denies campaign creation
    inv = await client.post(
        f"/api/v1/organizations/{org_a_id}/members",
        headers=headers_a,
        json={"email": "viewer_a@example.com", "role": "viewer", "full_name": "Viewer A"},
    )
    assert inv.status_code == 201

    # Register viewer_c separately and invite to Org A as viewer
    r_vc = await client.post(
        "/api/v1/auth/register",
        json={
            "email": "viewer_c@example.com",
            "password": "StrongPassword123!",
            "full_name": "Viewer C",
            "organization_name": "Viewer Personal Org",
        },
    )
    assert r_vc.status_code == 201
    headers_vc = {"Authorization": f"Bearer {r_vc.json()['access_token']}"}

    inv2 = await client.post(
        f"/api/v1/organizations/{org_a_id}/members",
        headers=headers_a,
        json={"email": "viewer_c@example.com", "role": "viewer"},
    )
    assert inv2.status_code == 201

    # Viewer C can read Org A campaigns, but CANNOT create one
    v_list = await client.get(
        "/api/v1/campaigns",
        headers={**headers_vc, "X-Organization-Id": org_a_id},
    )
    assert v_list.status_code == 200
    assert v_list.json()["total"] == 1

    v_create = await client.post(
        "/api/v1/campaigns",
        headers={**headers_vc, "X-Organization-Id": org_a_id},
        json={
            "name": "Unauthorized Campaign",
            "product_or_service": "X",
            "platform": "meta_ads",
            "objective": "traffic",
            "start_date": date.today().isoformat(),
        },
    )
    assert v_create.status_code == 403
