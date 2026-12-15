import json

import pytest


@pytest.mark.asyncio
async def test_audience_overview_campaign_clustering_and_isolation(client):
    r_a = await client.post(
        "/api/v1/auth/register",
        json={
            "email": "aud_a@example.com",
            "password": "StrongPassword123!",
            "full_name": "Aud Owner A",
            "organization_name": "Aud Org A",
        },
    )
    assert r_a.status_code == 201
    h_a = {"Authorization": f"Bearer {r_a.json()['access_token']}"}

    # Insufficient data (< 6 rows) -> 400
    low = await client.post("/api/v1/audience/cluster-campaigns", headers=h_a)
    assert low.status_code == 400
    assert "Insufficient" in low.json()["detail"]

    # Import 10 days of non-sensitive campaign metrics
    lines = ["campaign_name,platform,date,impressions,reach,clicks,spend,conversions,conversion_value"]
    for i in range(1, 11):
        day = f"2026-04-{i:02d}"
        if i <= 5:
            lines.append(f"TrailRun Search,google,{day},10000,8000,400,200.00,20,1000.00")
        else:
            lines.append(f"TrailRun Search,google,{day},20000,15000,200,300.00,4,200.00")
    csv_bytes = "\n".join(lines).encode("utf-8")
    mapping = {
        "campaign_name": "campaign_name",
        "platform": "platform",
        "date": "date",
        "impressions": "impressions",
        "reach": "reach",
        "clicks": "clicks",
        "spend": "spend",
        "conversions": "conversions",
        "conversion_value": "conversion_value",
    }
    imp = await client.post(
        "/api/v1/imports",
        headers=h_a,
        files={"file": ("metrics.csv", csv_bytes, "text/csv")},
        data={"column_mapping": json.dumps(mapping)},
    )
    assert imp.status_code == 201

    # Cluster stored campaign data with K-Means
    cl = await client.post("/api/v1/audience/cluster-campaigns", headers=h_a)
    assert cl.status_code == 201
    cl_body = cl.json()
    assert cl_body["row_count"] == 10
    assert len(cl_body["segments"]) >= 2
    assert all(seg["recommended_action"] for seg in cl_body["segments"])

    # Audience overview
    ov = await client.get("/api/v1/audience/overview", headers=h_a)
    assert ov.status_code == 200
    ov_body = ov.json()
    assert ov_body["kpis"]["total_audience"] > 0
    assert ov_body["kpis"]["active_users"] > 0
    assert len(ov_body["reach_trend"]) == 10
    assert ov_body["active_dataset"] is not None

    # Organization isolation: Org B sees 0 audience and no Org A datasets
    r_b = await client.post(
        "/api/v1/auth/register",
        json={
            "email": "aud_b@example.com",
            "password": "StrongPassword123!",
            "full_name": "Aud Owner B",
            "organization_name": "Aud Org B",
        },
    )
    h_b = {"Authorization": f"Bearer {r_b.json()['access_token']}"}

    ov_b = await client.get("/api/v1/audience/overview", headers=h_b)
    assert ov_b.status_code == 200
    assert ov_b.json()["kpis"]["total_audience"] == 0
    assert ov_b.json()["active_dataset"] is None
