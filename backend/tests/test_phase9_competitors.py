import pytest


@pytest.mark.asyncio
async def test_competitor_profiles_crud_observations_comparison_and_isolation(client):
    r_a = await client.post(
        "/api/v1/auth/register",
        json={
            "email": "comp_a@example.com",
            "password": "StrongPassword123!",
            "full_name": "Comp Owner A",
            "organization_name": "Comp Org A",
        },
    )
    assert r_a.status_code == 201
    h_a = {"Authorization": f"Bearer {r_a.json()['access_token']}"}

    # Create competitor profile with industry & description
    created = await client.post(
        "/api/v1/competitors",
        headers=h_a,
        json={
            "name": "StrideLab Footwear",
            "public_url": "https://example.com/stridelab",
            "industry": "E-Commerce Footwear",
            "description": "Direct-to-consumer running shoe brand",
            "source_type": "manual_research",
            "notes": "Runs seasonal discount promos",
        },
    )
    assert created.status_code == 201
    cid = created.json()["id"]
    assert created.json()["industry"] == "E-Commerce Footwear"
    assert created.json()["data_origin_label"] == "User-Entered"

    # Edit profile
    patched = await client.patch(
        f"/api/v1/competitors/{cid}",
        headers=h_a,
        json={"name": "StrideLab Athletics", "industry": "Athletic Footwear"},
    )
    assert patched.status_code == 200
    assert patched.json()["name"] == "StrideLab Athletics"
    assert patched.json()["industry"] == "Athletic Footwear"

    # Log observation & analyze
    snap = await client.post(
        f"/api/v1/competitors/{cid}/analyze",
        headers=h_a,
        json={
            "manual_headlines": ["20% Off First Pair", "Free Pan-India Delivery"],
            "observed_channel": "Instagram",
            "observation_note": "Heavy Reels promo push this week.",
        },
    )
    assert snap.status_code == 200
    assert "gap_opportunity" in snap.json()["positioning_analysis"]

    # Comparison dashboard endpoint
    cmp = await client.get("/api/v1/competitors/comparison", headers=h_a)
    assert cmp.status_code == 200
    assert cmp.json()["competitor_count"] == 1
    assert cmp.json()["total_observations"] == 1

    # Organization isolation: Org B cannot edit or delete Org A's competitor
    r_b = await client.post(
        "/api/v1/auth/register",
        json={
            "email": "comp_b@example.com",
            "password": "StrongPassword123!",
            "full_name": "Comp Owner B",
            "organization_name": "Comp Org B",
        },
    )
    h_b = {"Authorization": f"Bearer {r_b.json()['access_token']}"}
    assert (
        await client.patch(f"/api/v1/competitors/{cid}", headers=h_b, json={"name": "Hacked"})
    ).status_code == 404
    assert (await client.delete(f"/api/v1/competitors/{cid}", headers=h_b)).status_code == 404

    # Org A deletes competitor cleanly
    assert (await client.delete(f"/api/v1/competitors/{cid}", headers=h_a)).status_code == 204
    assert (await client.get("/api/v1/competitors", headers=h_a)).json() == []
