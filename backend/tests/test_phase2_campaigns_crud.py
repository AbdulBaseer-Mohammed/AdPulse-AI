from datetime import date, timedelta

import pytest


@pytest.mark.asyncio
async def test_campaign_crud_validation_pause_resume_and_delete(client):
    reg = await client.post(
        "/api/v1/auth/register",
        json={
            "email": "camp_mgr@example.com",
            "password": "StrongPassword123!",
            "full_name": "Campaign Manager",
            "organization_name": "UrbanStep Test Org",
        },
    )
    assert reg.status_code == 201
    h = {"Authorization": f"Bearer {reg.json()['access_token']}"}

    today = date.today()

    # Invalid end_date < start_date -> 422
    bad_date = await client.post(
        "/api/v1/campaigns",
        headers=h,
        json={
            "name": "Bad Date Campaign",
            "product_or_service": "Shoes",
            "platform": "google",
            "objective": "conversions",
            "total_budget": "10000",
            "daily_budget": "500",
            "start_date": today.isoformat(),
            "end_date": (today - timedelta(days=2)).isoformat(),
        },
    )
    assert bad_date.status_code == 422

    # Invalid daily_budget > total_budget -> 422
    bad_budget = await client.post(
        "/api/v1/campaigns",
        headers=h,
        json={
            "name": "Bad Budget Campaign",
            "product_or_service": "Shoes",
            "platform": "instagram",
            "objective": "conversions",
            "total_budget": "1000",
            "daily_budget": "2500",
            "start_date": today.isoformat(),
        },
    )
    assert bad_budget.status_code == 422

    # Create valid campaign
    created = await client.post(
        "/api/v1/campaigns",
        headers=h,
        json={
            "name": "UrbanStep Monsoon Search",
            "product_or_service": "TrailRun Pro",
            "platform": "google",
            "objective": "conversions",
            "target_audience": "Runners",
            "target_location": "Bengaluru",
            "total_budget": "50000",
            "daily_budget": "2000",
            "currency": "INR",
            "start_date": today.isoformat(),
            "end_date": (today + timedelta(days=30)).isoformat(),
            "status": "active",
        },
    )
    assert created.status_code == 201
    cid = created.json()["id"]

    # Search & filter
    listed = await client.get("/api/v1/campaigns?search=Monsoon&platform=google", headers=h)
    assert listed.status_code == 200
    assert listed.json()["total"] == 1

    # Details endpoint
    details = await client.get(f"/api/v1/campaigns/{cid}/details", headers=h)
    assert details.status_code == 200
    assert details.json()["campaign"]["name"] == "UrbanStep Monsoon Search"

    # Edit campaign (and verify partial budget validation)
    bad_patch = await client.patch(
        f"/api/v1/campaigns/{cid}",
        headers=h,
        json={"daily_budget": "999999"},
    )
    assert bad_patch.status_code == 422

    edited = await client.patch(
        f"/api/v1/campaigns/{cid}",
        headers=h,
        json={"name": "UrbanStep Monsoon Search v2", "total_budget": "60000"},
    )
    assert edited.status_code == 200
    assert edited.json()["name"] == "UrbanStep Monsoon Search v2"

    # Pause & Resume
    paused = await client.patch(f"/api/v1/campaigns/{cid}", headers=h, json={"status": "paused"})
    assert paused.status_code == 200
    assert paused.json()["status"] == "paused"

    resumed = await client.patch(f"/api/v1/campaigns/{cid}", headers=h, json={"status": "active"})
    assert resumed.status_code == 200
    assert resumed.json()["status"] == "active"

    # Archive then permanent delete
    arch = await client.delete(f"/api/v1/campaigns/{cid}?archive_only=true", headers=h)
    assert arch.status_code == 204
    got_arch = await client.get(f"/api/v1/campaigns/{cid}", headers=h)
    assert got_arch.json()["status"] == "archived"

    perm = await client.delete(f"/api/v1/campaigns/{cid}?archive_only=false", headers=h)
    assert perm.status_code == 204
    gone = await client.get(f"/api/v1/campaigns/{cid}", headers=h)
    assert gone.status_code == 404
