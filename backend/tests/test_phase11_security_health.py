import io

import pytest
from httpx import AsyncClient

from app.api.v1.reports import _sanitize_csv_cell


def test_csv_formula_injection_sanitization():
    assert _sanitize_csv_cell("=CMD('calc')") == "'=CMD('calc')"
    assert _sanitize_csv_cell("+1+1") == "'+1+1"
    assert _sanitize_csv_cell("-100") == "'-100"
    assert _sanitize_csv_cell("@SUM(A1)") == "'@SUM(A1)"
    assert _sanitize_csv_cell("UrbanStep Monsoon Sale") == "UrbanStep Monsoon Sale"
    assert _sanitize_csv_cell(42) == 42


@pytest.mark.asyncio
async def test_health_readiness_and_security_headers(client: AsyncClient):
    res = await client.get("/health")
    assert res.status_code == 200
    assert res.json()["status"] == "ok"
    assert res.headers.get("x-content-type-options") == "nosniff"
    assert res.headers.get("x-frame-options") == "DENY"
    assert res.headers.get("referrer-policy") == "strict-origin-when-cross-origin"

    ready = await client.get("/health/ready")
    assert ready.status_code == 200
    assert ready.json()["status"] == "ready"
    assert ready.json()["database"] == "ok"


@pytest.mark.asyncio
async def test_csv_upload_rejects_non_csv_extension(client: AsyncClient):
    reg = await client.post(
        "/api/v1/auth/register",
        json={
            "email": "secqa@adpulse.ai",
            "password": "StrongPassword123!",
            "full_name": "QA User",
            "organization_name": "QA Workspace",
        },
    )
    assert reg.status_code == 201
    token = reg.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    bad_file = ("notes.txt", io.BytesIO(b"hello,world\n1,2\n"), "text/plain")
    res = await client.post(
        "/api/v1/imports/preview",
        headers=headers,
        files={"file": bad_file},
    )
    assert res.status_code == 400
    assert "csv" in res.json()["detail"].lower()
