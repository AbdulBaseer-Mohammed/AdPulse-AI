import io
from datetime import date, timedelta

import pytest
from httpx import AsyncClient

from app.core.security import hash_password
from app.models.auth import Organization, OrganizationMember, User
from tests.conftest import _SyncSessionLocal


def _create_admin_and_client_seed() -> tuple[str, str]:
    with _SyncSessionLocal() as db:
        admin = User(
            email="platform-admin@adpulse.ai",
            password_hash=hash_password("AdminStrongPass123!"),
            full_name="Platform Admin",
            is_active=True,
            platform_role="admin",
            account_status="active",
        )
        db.add(admin)
        db.flush()
        org = Organization(
            name="Admin HQ",
            slug="admin-hq-test",
            default_currency="INR",
        )
        db.add(org)
        db.flush()
        db.add(OrganizationMember(organization_id=org.id, user_id=admin.id, role="owner"))
        db.commit()
        return admin.email, str(org.id)


@pytest.mark.asyncio
async def test_copilot_multi_turn_and_conceptual_plus_data_answers(client: AsyncClient):
    reg = await client.post(
        "/api/v1/auth/register",
        json={
            "email": "copilot-user@adpulse.ai",
            "password": "StrongPassword123!",
            "full_name": "Copilot Client",
            "organization_name": "Copilot Workspace",
        },
    )
    assert reg.status_code == 201
    headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}

    # Status check
    st = await client.get("/api/v1/assistant/status", headers=headers)
    assert st.status_code == 200
    assert "openai_model" in st.json()

    # Seed demo data for real metrics
    seed_res = await client.post("/api/v1/integrations/seed-demo", headers=headers)
    assert seed_res.status_code == 200

    # Test 1a: Conceptual question + grounded CTR
    r1 = await client.post(
        "/api/v1/assistant/chat",
        headers=headers,
        json={"message": "What is CTR?"},
    )
    assert r1.status_code == 200
    assert "clicks / impressions" in r1.json()["message"]["content"].lower()
    conv_id = r1.json()["conversation_id"]

    # Test 1b: Best campaign
    r2 = await client.post(
        "/api/v1/assistant/chat",
        headers=headers,
        json={"conversation_id": conv_id, "message": "Which campaign is performing best?"},
    )
    assert r2.status_code == 200
    assert "roas" in r2.json()["message"]["content"].lower()

    # Test 1c: Improve ROI
    r3 = await client.post(
        "/api/v1/assistant/chat",
        headers=headers,
        json={"conversation_id": conv_id, "message": "How can I improve my advertising ROI?"},
    )
    assert r3.status_code == 200
    assert "improvement plan" in r3.json()["message"]["content"].lower()

    # Verify conversation persisted 6 messages (3 user + 3 assistant)
    convs = await client.get("/api/v1/assistant/conversations", headers=headers)
    assert convs.status_code == 200
    target = next(c for c in convs.json() if c["id"] == conv_id)
    assert len(target["messages"]) == 6


@pytest.mark.asyncio
async def test_client_admin_modes_work_progress_tickets_and_security(client: AsyncClient):
    admin_email, _ = _create_admin_and_client_seed()

    # Register Client A & Client B
    reg_a = await client.post(
        "/api/v1/auth/register",
        json={
            "email": "client-a@adpulse.ai",
            "password": "StrongPassword123!",
            "full_name": "Client A",
            "organization_name": "Client A Org",
        },
    )
    assert reg_a.status_code == 201
    h_client_a = {"Authorization": f"Bearer {reg_a.json()['access_token']}"}

    reg_b = await client.post(
        "/api/v1/auth/register",
        json={
            "email": "client-b@adpulse.ai",
            "password": "StrongPassword123!",
            "full_name": "Client B",
            "organization_name": "Client B Org",
        },
    )
    assert reg_b.status_code == 201
    h_client_b = {"Authorization": f"Bearer {reg_b.json()['access_token']}"}

    # Client A cannot self-escalate or access Admin APIs (403 Forbidden)
    me_a = (await client.get("/api/v1/auth/me", headers=h_client_a)).json()
    assert me_a["platform_role"] == "client"
    client_a_org_id = me_a["organizations"][0]["id"]

    denied_overview = await client.get("/api/v1/admin/overview", headers=h_client_a)
    assert denied_overview.status_code == 403
    denied_clients = await client.get("/api/v1/admin/clients", headers=h_client_a)
    assert denied_clients.status_code == 403
    denied_tickets = await client.get("/api/v1/support/admin/tickets", headers=h_client_a)
    assert denied_tickets.status_code == 403

    # Admin logs in
    admin_login = await client.post(
        "/api/v1/auth/login",
        json={"email": admin_email, "password": "AdminStrongPass123!"},
    )
    assert admin_login.status_code == 200
    h_admin = {"Authorization": f"Bearer {admin_login.json()['access_token']}"}

    # Admin creates a project with 2 tasks (1 completed, 1 pending -> 50% completion) for Client A
    proj_res = await client.post(
        "/api/v1/admin/work/projects",
        headers=h_admin,
        json={
            "organization_id": client_a_org_id,
            "client_user_id": me_a["id"],
            "name": "Q4 Launch Campaign",
            "description": "Multi-channel launch",
            "status": "in_progress",
            "start_date": date.today().isoformat(),
            "expected_delivery_date": (date.today() + timedelta(days=14)).isoformat(),
            "assigned_team": ["Lead Strategist"],
            "initial_tasks": [
                {"title": "Planning", "status": "completed", "milestone_name": "Phase 1"},
                {"title": "Launch", "status": "pending", "milestone_name": "Phase 2"},
            ],
        },
    )
    assert proj_res.status_code == 201
    project = proj_res.json()
    assert project["completion_pct"] == 50.0
    pending_task_id = next(t["id"] for t in project["tasks"] if t["status"] == "pending")

    # Admin marks second task completed -> 100% completion
    upd_task = await client.patch(
        f"/api/v1/admin/work/tasks/{pending_task_id}",
        headers=h_admin,
        json={"status": "completed"},
    )
    assert upd_task.status_code == 200
    assert upd_task.json()["completion_pct"] == 100.0

    # Admin uploads deliverable
    deliv_res = await client.post(
        f"/api/v1/admin/work/projects/{project['id']}/deliverables",
        headers=h_admin,
        data={"title": "Launch Strategy PDF"},
        files={"file": ("strategy.txt", io.BytesIO(b"Launch plan ready"), "text/plain")},
    )
    assert deliv_res.status_code == 201
    assert len(deliv_res.json()["deliverables"]) == 1

    # Client A sees 100% progress & deliverable; Client B gets 404 on Client A's project
    client_a_proj = await client.get(
        f"/api/v1/work-progress/projects/{project['id']}", headers=h_client_a
    )
    assert client_a_proj.status_code == 200
    assert client_a_proj.json()["completion_pct"] == 100.0

    client_b_proj = await client.get(
        f"/api/v1/work-progress/projects/{project['id']}", headers=h_client_b
    )
    assert client_b_proj.status_code == 404

    # Client A receives notifications for project updates
    notifs = await client.get("/api/v1/notifications", headers=h_client_a)
    assert notifs.status_code == 200
    assert notifs.json()["unread_count"] >= 2

    # Client A submits a support ticket, Admin replies & resolves it
    ticket_res = await client.post(
        "/api/v1/support/tickets",
        headers=h_client_a,
        json={
            "subject": "Verify UTM tracking",
            "category": "technical",
            "priority": "high",
            "message": "Please confirm UTM parameters on Google Search.",
        },
    )
    assert ticket_res.status_code == 201
    tid = ticket_res.json()["id"]

    reply_res = await client.post(
        f"/api/v1/support/admin/tickets/{tid}/reply",
        headers=h_admin,
        json={"message": "Verified — UTM tags are live."},
    )
    assert reply_res.status_code == 200
    assert reply_res.json()["status"] == "in_progress"
    assert len(reply_res.json()["messages"]) == 2
