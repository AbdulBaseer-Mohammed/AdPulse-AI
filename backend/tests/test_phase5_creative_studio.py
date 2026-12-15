from unittest.mock import MagicMock, patch

import pytest

from app.core.config import get_settings


@pytest.mark.asyncio
async def test_creative_studio_generate_edit_delete_validation_and_isolation(client):
    r_a = await client.post(
        "/api/v1/auth/register",
        json={
            "email": "studio_a@example.com",
            "password": "StrongPassword123!",
            "full_name": "Studio Owner A",
            "organization_name": "Studio Org A",
        },
    )
    assert r_a.status_code == 201
    h_a = {"Authorization": f"Bearer {r_a.json()['access_token']}"}

    # Invalid input (short product & invalid tone) -> 422
    bad = await client.post(
        "/api/v1/ad-studio/generate",
        headers=h_a,
        json={"product": "X", "description": "no", "brand": "B", "audience": "A", "tone": "invalid_tone"},
    )
    assert bad.status_code == 422

    # Valid generation with emotional tone + benefits + product_category
    gen = await client.post(
        "/api/v1/ad-studio/generate",
        headers=h_a,
        json={
            "product": "UrbanStep TrailRun Pro",
            "product_category": "Running Shoes",
            "benefits": "30-day trail guarantee, lightweight foam",
            "description": "All-terrain running shoes built for Indian trails.",
            "brand": "UrbanStep Shoes",
            "audience": "Runners",
            "location": "India",
            "platform": "instagram",
            "objective": "conversions",
            "tone": "emotional",
        },
    )
    assert gen.status_code == 201
    c_data = gen.json()
    cid = c_data["id"]
    assert len(c_data["output_json"]["headlines"]) == 3
    assert len(c_data["output_json"]["primary_ad_text"]) >= 1
    assert c_data["inputs_json"]["ai_source"] == "simulated_demo"

    # Edit creative
    new_output = {**c_data["output_json"], "headlines": ["Edited H1", "Edited H2", "Edited H3"]}
    patched = await client.patch(
        f"/api/v1/ad-studio/creatives/{cid}",
        headers=h_a,
        json={"output_json": new_output},
    )
    assert patched.status_code == 200
    assert patched.json()["output_json"]["headlines"][0] == "Edited H1"

    # Organization isolation: Org B cannot edit or delete Org A's creative
    r_b = await client.post(
        "/api/v1/auth/register",
        json={
            "email": "studio_b@example.com",
            "password": "StrongPassword123!",
            "full_name": "Studio Owner B",
            "organization_name": "Studio Org B",
        },
    )
    assert r_b.status_code == 201
    h_b = {"Authorization": f"Bearer {r_b.json()['access_token']}"}

    assert (
        await client.patch(f"/api/v1/ad-studio/creatives/{cid}", headers=h_b, json={"is_saved": False})
    ).status_code == 404
    assert (await client.delete(f"/api/v1/ad-studio/creatives/{cid}", headers=h_b)).status_code == 404

    # Org A deletes creative cleanly
    assert (await client.delete(f"/api/v1/ad-studio/creatives/{cid}", headers=h_a)).status_code == 204
    listed = await client.get("/api/v1/ad-studio/creatives", headers=h_a)
    assert listed.json() == []


@pytest.mark.asyncio
async def test_creative_studio_openai_failure_fallback(client, monkeypatch):
    r = await client.post(
        "/api/v1/auth/register",
        json={
            "email": "studio_fail@example.com",
            "password": "StrongPassword123!",
            "full_name": "Studio Fail",
            "organization_name": "Studio Fail Org",
        },
    )
    h = {"Authorization": f"Bearer {r.json()['access_token']}"}

    monkeypatch.setenv("DEMO_MODE", "false")
    monkeypatch.setenv("OPENAI_API_KEY", "sk-real-looking-test-key-12345")
    get_settings.cache_clear()
    try:
        with patch("app.services.openai_service.OpenAI") as mock_openai:
            mock_client = MagicMock()
            mock_client.responses.parse.side_effect = RuntimeError("OpenAI timeout")
            mock_openai.return_value = mock_client

            res = await client.post(
                "/api/v1/ad-studio/generate",
                headers=h,
                json={
                    "product": "UrbanStep AirStride",
                    "description": "Breathable daily sneakers for city commuters.",
                    "brand": "UrbanStep",
                    "audience": "Commuters",
                    "platform": "facebook",
                    "tone": "friendly",
                },
            )
            assert res.status_code == 201
            assert res.json()["inputs_json"]["ai_source"] == "fallback_openai_error"
    finally:
        monkeypatch.setenv("DEMO_MODE", "true")
        get_settings.cache_clear()
