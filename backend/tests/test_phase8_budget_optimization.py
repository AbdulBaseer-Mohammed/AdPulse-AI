import json

import pytest

from app.api.v1.budgets import compute_budget_recommendation_rule


def test_budget_recommendation_rules_increase_decrease_no_change_and_non_negative():
    inc = compute_budget_recommendation_rule(
        {
            "total_budget": 100000.0,
            "actual_spend": 50000.0,
            "roas": 4.5,
            "cpa": 250.0,
            "ctr": 2.8,
            "conversion_rate": 4.0,
            "conversions": 200,
            "target_roas": 3.0,
        }
    )
    assert inc["action_type"] == "increase"
    assert inc["recommended_budget"] == 120000.0

    dec = compute_budget_recommendation_rule(
        {
            "total_budget": 100000.0,
            "actual_spend": 40000.0,
            "roas": 0.9,
            "cpa": 2000.0,
            "ctr": 0.4,
            "conversion_rate": 0.5,
            "conversions": 20,
            "target_roas": 3.0,
        }
    )
    assert dec["action_type"] == "decrease"
    assert dec["recommended_budget"] == 75000.0
    assert dec["recommended_budget"] >= 0

    steady = compute_budget_recommendation_rule(
        {
            "total_budget": 50000.0,
            "actual_spend": 0.0,
            "roas": 0.0,
            "cpa": 0.0,
            "ctr": 0.0,
            "conversion_rate": 0.0,
            "conversions": 0,
        }
    )
    assert steady["action_type"] == "no_change"
    assert steady["recommended_budget"] == 50000.0


@pytest.mark.asyncio
async def test_budget_recommendations_review_limits_and_isolation(client):
    r_a = await client.post(
        "/api/v1/auth/register",
        json={
            "email": "bud_a@example.com",
            "password": "StrongPassword123!",
            "full_name": "Budget Owner A",
            "organization_name": "Budget Org A",
        },
    )
    assert r_a.status_code == 201
    h_a = {"Authorization": f"Bearer {r_a.json()['access_token']}"}

    # Import campaign metrics
    csv_bytes = (
        "campaign_name,platform,date,impressions,clicks,spend,conversions,conversion_value\n"
        "High ROAS Search,google,2026-04-01,10000,300,1000.00,20,5000.00\n"
        "Low ROAS Display,google,2026-04-01,10000,30,1000.00,0,0.00\n"
    ).encode("utf-8")
    mapping = {
        "campaign_name": "campaign_name",
        "platform": "platform",
        "date": "date",
        "impressions": "impressions",
        "clicks": "clicks",
        "spend": "spend",
        "conversions": "conversions",
        "conversion_value": "conversion_value",
    }
    imp = await client.post(
        "/api/v1/imports",
        headers=h_a,
        files={"file": ("budgets.csv", csv_bytes, "text/csv")},
        data={"column_mapping": json.dumps(mapping)},
    )
    assert imp.status_code == 201

    pacing = await client.get("/api/v1/budgets/pacing", headers=h_a)
    assert pacing.status_code == 200
    assert "remaining_budget" in pacing.json()["summary"]

    # Negative proposed budget rejected -> 422
    cid = pacing.json()["campaigns"][0]["campaign_id"]
    bad_sim = await client.post(
        "/api/v1/budgets/simulate",
        headers=h_a,
        json={"campaign_id": cid, "proposed_budget": -500},
    )
    assert bad_sim.status_code == 422

    # Generate recommendations
    recs = await client.post("/api/v1/budgets/recommendations/generate", headers=h_a)
    assert recs.status_code == 200
    items = recs.json()
    assert len(items) == 2
    actions = {i["campaign_name"]: i["action_type"] for i in items}
    assert actions["High ROAS Search"] == "increase"
    assert actions["Low ROAS Display"] == "decrease"

    # Approve first, reject second
    app_res = await client.patch(
        f"/api/v1/budgets/recommendations/{items[0]['id']}/review",
        headers=h_a,
        json={"decision": "approved", "apply_to_internal_tracking": False},
    )
    assert app_res.status_code == 200
    assert app_res.json()["status"] == "approved"

    rej_res = await client.patch(
        f"/api/v1/budgets/recommendations/{items[1]['id']}/review",
        headers=h_a,
        json={"decision": "rejected"},
    )
    assert rej_res.status_code == 200
    assert rej_res.json()["status"] == "rejected"

    # Organization isolation: Org B cannot review Org A's recommendation -> 404
    r_b = await client.post(
        "/api/v1/auth/register",
        json={
            "email": "bud_b@example.com",
            "password": "StrongPassword123!",
            "full_name": "Budget Owner B",
            "organization_name": "Budget Org B",
        },
    )
    h_b = {"Authorization": f"Bearer {r_b.json()['access_token']}"}
    assert (
        await client.patch(
            f"/api/v1/budgets/recommendations/{items[0]['id']}/review",
            headers=h_b,
            json={"decision": "approved"},
        )
    ).status_code == 404
