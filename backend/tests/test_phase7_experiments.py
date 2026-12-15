from datetime import date, timedelta

import pytest

from app.services.experiments import compute_two_proportion_z_test, enrich_variant_metrics


def test_variant_metrics_calculations_and_zero_division():
    m = enrich_variant_metrics(
        {
            "id": "v1",
            "name": "Variant A",
            "impressions": 10000,
            "clicks": 250,
            "conversions": 25,
            "spend": 500.0,
            "revenue": 2500.0,
        }
    )
    assert m["ctr"] == 2.5
    assert m["cpc"] == 2.0
    assert m["conversion_rate"] == 10.0
    assert m["cpa"] == 20.0
    assert m["roas"] == 5.0

    z = enrich_variant_metrics(
        {"id": "v0", "name": "Zero", "impressions": 0, "clicks": 0, "conversions": 0, "spend": 0.0, "revenue": 0.0}
    )
    assert z["ctr"] == 0.0
    assert z["cpc"] == 0.0
    assert z["conversion_rate"] == 0.0
    assert z["cpa"] == 0.0
    assert z["roas"] == 0.0


def test_z_test_edge_cases_and_winner():
    zero_clicks = compute_two_proportion_z_test(0, 0, 100, 10)
    assert zero_clicks["is_inconclusive"] is True
    assert zero_clicks["winner_name"] is None

    small_sample = compute_two_proportion_z_test(80, 4, 85, 10)
    assert small_sample["is_inconclusive"] is True
    assert small_sample["winner_name"] is None

    winner = compute_two_proportion_z_test(
        1000, 30, 1000, 65, control_name="Control A", variant_name="Variant B"
    )
    assert winner["is_significant"] is True
    assert winner["is_inconclusive"] is False
    assert winner["winner_name"] == "Variant B"


@pytest.mark.asyncio
async def test_experiments_api_validation_variant_update_status_and_permissions(client):
    r_a = await client.post(
        "/api/v1/auth/register",
        json={
            "email": "exp_a@example.com",
            "password": "StrongPassword123!",
            "full_name": "Exp Owner A",
            "organization_name": "Exp Org A",
        },
    )
    assert r_a.status_code == 201
    h_a = {"Authorization": f"Bearer {r_a.json()['access_token']}"}

    today = date.today()

    # Invalid conversions > clicks -> 422
    bad_funnel = await client.post(
        "/api/v1/experiments",
        headers=h_a,
        json={
            "name": "Invalid Funnel Test",
            "variants": [
                {"name": "A", "is_control": True, "impressions": 100, "clicks": 10, "conversions": 20},
                {"name": "B", "impressions": 100, "clicks": 10, "conversions": 5},
            ],
        },
    )
    assert bad_funnel.status_code == 422

    # Invalid end_date < start_date -> 422
    bad_date = await client.post(
        "/api/v1/experiments",
        headers=h_a,
        json={
            "name": "Invalid Date Test",
            "start_date": today.isoformat(),
            "end_date": (today - timedelta(days=1)).isoformat(),
            "variants": [
                {"name": "A", "is_control": True, "impressions": 100, "clicks": 10, "conversions": 1},
                {"name": "B", "impressions": 100, "clicks": 10, "conversions": 2},
            ],
        },
    )
    assert bad_date.status_code == 422

    # Valid experiment creation (initially inconclusive)
    exp = await client.post(
        "/api/v1/experiments",
        headers=h_a,
        json={
            "name": "UrbanStep Hero Copy Test",
            "status": "draft",
            "variants": [
                {"name": "Control A", "is_control": True, "impressions": 500, "clicks": 50, "conversions": 2, "spend": "100", "revenue": "400"},
                {"name": "Variant B", "impressions": 500, "clicks": 50, "conversions": 4, "spend": "100", "revenue": "800"},
            ],
        },
    )
    assert exp.status_code == 201
    eid = exp.json()["id"]
    vid_b = next(v["id"] for v in exp.json()["variants"] if not v["is_control"])
    assert exp.json()["statistics"]["is_inconclusive"] is True
    assert exp.json()["statistics"]["winner_name"] is None

    # Update status draft -> running -> paused -> completed
    for st in ("running", "paused", "completed"):
        st_res = await client.patch(
            f"/api/v1/experiments/{eid}/status", headers=h_a, json={"status": st}
        )
        assert st_res.status_code == 200
        assert st_res.json()["status"] == st

    # Update variant metrics -> invalid clicks > impressions -> 422
    bad_patch = await client.patch(
        f"/api/v1/experiments/{eid}/variants/{vid_b}",
        headers=h_a,
        json={"clicks": 9999},
    )
    assert bad_patch.status_code == 422

    # Organization isolation: Org B cannot modify Org A's experiment
    r_b = await client.post(
        "/api/v1/auth/register",
        json={
            "email": "exp_b@example.com",
            "password": "StrongPassword123!",
            "full_name": "Exp Owner B",
            "organization_name": "Exp Org B",
        },
    )
    h_b = {"Authorization": f"Bearer {r_b.json()['access_token']}"}
    assert (
        await client.patch(f"/api/v1/experiments/{eid}/status", headers=h_b, json={"status": "paused"})
    ).status_code == 404
