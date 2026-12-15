from datetime import date
import json

import pytest


@pytest.mark.asyncio
async def test_analytics_aggregation_date_filter_campaign_filter_and_insights(client):
    # Register Org A
    r_a = await client.post(
        "/api/v1/auth/register",
        json={
            "email": "analytics_a@example.com",
            "password": "StrongPassword123!",
            "full_name": "Analytics Owner",
            "organization_name": "Analytics Org A",
        },
    )
    assert r_a.status_code == 201
    h_a = {"Authorization": f"Bearer {r_a.json()['access_token']}"}

    # Import two days with very different impression volumes to verify aggregate-sum CTR (NOT average of daily CTR)
    # Day 1: 1000 impr, 100 clicks (10% CTR), spend 100, rev 50 (0.5x ROAS)
    # Day 2: 9000 impr, 90 clicks (1% CTR), spend 100, rev 150 (1.5x ROAS)
    # Aggregate CTR = 190 / 10000 * 100 = 1.9% (NOT (10% + 1%)/2 = 5.5%)
    # Aggregate ROAS = 200 / 200 = 1.0x -> triggers Low ROAS Alert (<2.0x)
    csv_bytes = (
        "campaign_name,platform,date,impressions,clicks,spend,conversions,conversion_value\n"
        "Shoes Search,google,2026-04-01,1000,100,100.00,2,50.00\n"
        "Shoes Search,google,2026-04-02,9000,90,100.00,3,150.00\n"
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
        files={"file": ("analytics.csv", csv_bytes, "text/csv")},
        data={"column_mapping": json.dumps(mapping)},
    )
    assert imp.status_code == 201

    ov = await client.get(
        "/api/v1/analytics/overview?start_date=2026-04-01&end_date=2026-04-02",
        headers=h_a,
    )
    assert ov.status_code == 200
    body = ov.json()
    assert abs(body["kpis"]["ctr"] - 1.9) < 1e-4
    assert abs(body["kpis"]["roas"] - 1.0) < 1e-4
    assert any("Low ROAS Alert" in ins["title"] for ins in body["insights"])

    # Date filter to Day 2 only
    ov_d2 = await client.get(
        "/api/v1/analytics/overview?start_date=2026-04-02&end_date=2026-04-02",
        headers=h_a,
    )
    assert ov_d2.status_code == 200
    assert ov_d2.json()["kpis"]["impressions"] == 9000

    # Campaign filter on /analytics/trends
    camps = await client.get("/api/v1/campaigns", headers=h_a)
    cid = camps.json()["items"][0]["id"]
    tr = await client.get(
        f"/api/v1/analytics/trends?granularity=daily&campaign_id={cid}",
        headers=h_a,
    )
    assert tr.status_code == 200
    assert len(tr.json()["points"]) == 2

    # Platform comparison
    plat = await client.get("/api/v1/analytics/platforms", headers=h_a)
    assert plat.status_code == 200
    assert plat.json()["platforms"][0]["platform"] == "google"
