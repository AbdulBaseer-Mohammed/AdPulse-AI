import pytest

from app.services.experiments import compute_two_proportion_z_test


def test_experiment_z_test_inconclusive_small_sample():
    res = compute_two_proportion_z_test(40, 2, 42, 4)
    assert res["is_inconclusive"] is True
    assert res["is_significant"] is False
    assert "too small" in res["status_note"].lower()


def test_experiment_z_test_significant_winner():
    res = compute_two_proportion_z_test(1180, 48, 1320, 79)
    assert res["is_significant"] is True
    assert res["is_inconclusive"] is False
    assert res["confidence_pct"] >= 95.0
    assert res["uplift_pct"] > 0


@pytest.mark.asyncio
async def test_adpulse_endpoints_end_to_end(client):
    reg = await client.post(
        "/api/v1/auth/register",
        json={
            "email": "adpulse_owner@example.com",
            "password": "StrongPassword123!",
            "full_name": "AdPulse Owner",
            "organization_name": "AdPulse Test Org",
        },
    )
    assert reg.status_code == 201
    h = {"Authorization": f"Bearer {reg.json()['access_token']}"}

    # Create experiment with 2 variants
    exp = await client.post(
        "/api/v1/experiments",
        headers=h,
        json={
            "name": "Headline Test",
            "hypothesis": "Outcome headline converts higher",
            "variants": [
                {"name": "Control", "is_control": True, "impressions": 10000, "clicks": 500, "conversions": 20, "spend": "400", "revenue": "2000"},
                {"name": "Variant B", "impressions": 10000, "clicks": 550, "conversions": 40, "spend": "420", "revenue": "4000"},
            ],
        },
    )
    assert exp.status_code == 201
    assert exp.json()["statistics"]["is_significant"] is True

    # Budget pacing + threshold
    th = await client.post(
        "/api/v1/budgets/thresholds",
        headers=h,
        json={"warning_pct": 75.0, "critical_pct": 90.0},
    )
    assert th.status_code == 200
    pacing = await client.get("/api/v1/budgets/pacing", headers=h)
    assert pacing.status_code == 200
    assert "summary" in pacing.json()

    # Notifications
    notifs = await client.get("/api/v1/notifications", headers=h)
    assert notifs.status_code == 200
    assert "unread_count" in notifs.json()

    # Analytics overview includes deltas, funnel, budget_summary
    ov = await client.get("/api/v1/analytics/overview", headers=h)
    assert ov.status_code == 200
    body = ov.json()
    assert body["deltas"] is not None
    assert len(body["conversion_funnel"]) == 3
    assert body["budget_summary"] is not None

    # CSV export
    csv_res = await client.get("/api/v1/reports/export/csv", headers=h)
    assert csv_res.status_code == 200
    assert "text/csv" in csv_res.headers["content-type"]
