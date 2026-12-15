from datetime import date, timedelta

import pytest

from app.services.openai_service import generate_ad_creative_structured


def test_ad_studio_pydantic_schema_in_demo_mode():
    out, src = generate_ad_creative_structured(
        {
            "product": "CloudBI Pro",
            "brand": "Apex",
            "audience": "Data Leaders",
            "platform": "google_ads",
            "objective": "conversions",
            "tone": "professional",
            "location": "US",
            "language": "English",
        }
    )
    assert src == "simulated_demo"
    assert len(out.headlines) == 3
    assert len(out.descriptions) == 3
    assert len(out.ctas) >= 2
    assert len(out.hashtags) >= 3
    assert out.creative_strategy


@pytest.mark.asyncio
async def test_phase4_endpoints_end_to_end(client):
    reg = await client.post(
        "/api/v1/auth/register",
        json={
            "email": "p4_owner@example.com",
            "password": "StrongPassword123!",
            "full_name": "P4 Owner",
            "organization_name": "P4 Org",
        },
    )
    assert reg.status_code == 201
    headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}

    # 1. Ad Studio generate + list
    ad = await client.post(
        "/api/v1/ad-studio/generate",
        headers=headers,
        json={
            "product": "Apex Analytics",
            "description": "AI-powered campaign analytics hub for SaaS teams",
            "brand": "Apex",
            "audience": "Growth Marketers",
            "platform": "meta_ads",
            "tone": "persuasive",
        },
    )
    assert ad.status_code == 201
    assert len(ad.json()["output_json"]["headlines"]) == 3

    # 2. Competitor create + analyze
    comp = await client.post(
        "/api/v1/competitors",
        headers=headers,
        json={"name": "RivalAI", "source_type": "manual_research", "notes": "Agency reporting tool"},
    )
    assert comp.status_code == 201
    comp_id = comp.json()["id"]
    snap = await client.post(
        f"/api/v1/competitors/{comp_id}/analyze",
        headers=headers,
        json={"manual_headlines": ["Reports in 60 Seconds", "Built for Agencies"]},
    )
    assert snap.status_code == 200
    assert "comparison_summary" in snap.json()

    # 3. Assistant chat
    chat = await client.post(
        "/api/v1/assistant/chat",
        headers=headers,
        json={"message": "What is my current ROAS and spend?"},
    )
    assert chat.status_code == 200
    assert "No campaign metrics are available" in chat.json()["message"]["content"]

    # 4. Report generate + download PDF
    rep = await client.post(
        "/api/v1/reports/generate",
        headers=headers,
        json={"title": "Q4 Executive Summary"},
    )
    assert rep.status_code == 201
    rep_id = rep.json()["id"]
    dl = await client.get(f"/api/v1/reports/{rep_id}/download", headers=headers)
    assert dl.status_code == 200
    assert dl.headers["content-type"] == "application/pdf"
    assert dl.content[:4] == b"%PDF"

    # 5. Integrations list (never fake connected)
    integ = await client.get("/api/v1/integrations", headers=headers)
    assert integ.status_code == 200
    statuses = {i["platform"]: i["status"] for i in integ.json()}
    assert statuses["google_ads"] == "disconnected"
    assert statuses["meta_ads"] == "disconnected"
