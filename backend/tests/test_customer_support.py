import pytest
from httpx import AsyncClient


@pytest.mark.asyncio
async def test_customer_support_config_unconfigured_update_validation_and_isolation(
    client: AsyncClient, monkeypatch
):
    monkeypatch.setenv("CUSTOMER_CARE_PHONE", "")
    monkeypatch.setenv("CUSTOMER_CARE_WHATSAPP", "")
    monkeypatch.setenv("CUSTOMER_CARE_HOURS", "")
    monkeypatch.setenv("CUSTOMER_CARE_EMAIL", "")
    from app.core.config import get_settings

    get_settings.cache_clear()
    # Register Org A owner
    reg_a = await client.post(
        "/api/v1/auth/register",
        json={
            "email": "support-a@adpulse.ai",
            "password": "StrongPassword123!",
            "full_name": "Support Owner A",
            "organization_name": "Support Org A",
        },
    )
    assert reg_a.status_code == 201
    headers_a = {"Authorization": f"Bearer {reg_a.json()['access_token']}"}

    # Register Org B owner
    reg_b = await client.post(
        "/api/v1/auth/register",
        json={
            "email": "support-b@adpulse.ai",
            "password": "StrongPassword123!",
            "full_name": "Support Owner B",
            "organization_name": "Support Org B",
        },
    )
    assert reg_b.status_code == 201
    headers_b = {"Authorization": f"Bearer {reg_b.json()['access_token']}"}

    # By default, no fake number is invented
    initial = await client.get("/api/v1/support/config", headers=headers_a)
    assert initial.status_code == 200
    assert initial.json()["is_configured"] is False
    assert initial.json()["phone"] is None
    assert initial.json()["source"] == "unconfigured"

    # Invalid phone should fail validation
    bad_res = await client.put(
        "/api/v1/support/config",
        headers=headers_a,
        json={"phone": "abc-invalid"},
    )
    assert bad_res.status_code == 422

    # Valid update by owner
    updated = await client.put(
        "/api/v1/support/config",
        headers=headers_a,
        json={
            "phone": "+91 98765 43210",
            "whatsapp_number": "+91 98765 43210",
            "working_hours": "Mon-Sat, 9:00 AM - 6:00 PM IST",
            "support_email": "care@adpulse.example",
        },
    )
    assert updated.status_code == 200
    body = updated.json()
    assert body["is_configured"] is True
    assert body["phone"] == "+91 98765 43210"
    assert body["tel_href"] == "tel:+919876543210"
    assert body["whatsapp_href"] == "https://wa.me/919876543210"
    assert body["working_hours"] == "Mon-Sat, 9:00 AM - 6:00 PM IST"
    assert body["source"] == "organization_settings"

    # Org B remains isolated and does not inherit Org A's support settings
    org_b_res = await client.get("/api/v1/support/config", headers=headers_b)
    assert org_b_res.status_code == 200
    assert org_b_res.json()["is_configured"] is False
    assert org_b_res.json()["phone"] is None
