import re
import uuid
from datetime import date, datetime
from pathlib import Path
from typing import Literal, Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import log_audit_event
from app.core.config import get_settings
from app.core.database import get_db
from app.core.deps import OrgContext, get_org_context, require_platform_admin
from app.models.adpulse import Notification
from app.models.auth import Organization, OrganizationMember, User
from app.models.work_progress import WorkDeliverable, WorkProject, WorkTask, WorkUpdate

router = APIRouter(tags=["Work Progress"])

ProjectStatus = Literal[
    "not_started",
    "in_progress",
    "under_review",
    "waiting_for_client",
    "completed",
    "on_hold",
]
TaskStatus = Literal["completed", "in_progress", "pending"]
MAX_DELIVERABLE_BYTES = 15 * 1024 * 1024  # 15 MB


class TaskCreateRequest(BaseModel):
    title: str = Field(min_length=2, max_length=255)
    description: Optional[str] = None
    status: TaskStatus = "pending"
    milestone_name: Optional[str] = Field(default=None, max_length=160)
    due_date: Optional[date] = None
    sort_order: int = 0


class TaskUpdateRequest(BaseModel):
    title: Optional[str] = Field(default=None, min_length=2, max_length=255)
    description: Optional[str] = None
    status: Optional[TaskStatus] = None
    milestone_name: Optional[str] = Field(default=None, max_length=160)
    due_date: Optional[date] = None


class ProjectCreateRequest(BaseModel):
    organization_id: uuid.UUID
    client_user_id: Optional[uuid.UUID] = None
    name: str = Field(min_length=2, max_length=255)
    description: Optional[str] = None
    status: ProjectStatus = "not_started"
    start_date: date
    expected_delivery_date: date
    assigned_team: list[str] = Field(default_factory=list)
    initial_tasks: list[TaskCreateRequest] = Field(default_factory=list)


class ProjectUpdateRequest(BaseModel):
    name: Optional[str] = Field(default=None, min_length=2, max_length=255)
    description: Optional[str] = None
    status: Optional[ProjectStatus] = None
    expected_delivery_date: Optional[date] = None
    revised_delivery_date: Optional[date] = None
    assigned_team: Optional[list[str]] = None
    note: Optional[str] = None


class ProjectAnnouncementRequest(BaseModel):
    update_type: Literal["announcement", "delay_notice", "status_change", "task_update"] = "announcement"
    message: str = Field(min_length=2, max_length=2000)


class TaskResponse(BaseModel):
    id: uuid.UUID
    project_id: uuid.UUID
    title: str
    description: Optional[str]
    status: str
    milestone_name: Optional[str]
    due_date: Optional[date]
    sort_order: int
    updated_at: datetime

    model_config = {"from_attributes": True}


class UpdateResponse(BaseModel):
    id: uuid.UUID
    update_type: str
    message: str
    created_at: datetime

    model_config = {"from_attributes": True}


class DeliverableResponse(BaseModel):
    id: uuid.UUID
    title: str
    file_name: str
    file_size_bytes: int
    mime_type: str
    created_at: datetime

    model_config = {"from_attributes": True}


class ProjectResponse(BaseModel):
    id: uuid.UUID
    organization_id: uuid.UUID
    organization_name: Optional[str] = None
    client_user_id: Optional[uuid.UUID]
    name: str
    description: Optional[str]
    status: str
    start_date: date
    expected_delivery_date: date
    revised_delivery_date: Optional[date]
    assigned_team: list[str]
    is_demo: bool
    is_overdue: bool
    completion_pct: float
    completed_tasks: int
    in_progress_tasks: int
    pending_tasks: int
    total_tasks: int
    milestones: list[dict]
    tasks: list[TaskResponse]
    updates: list[UpdateResponse]
    deliverables: list[DeliverableResponse]
    created_at: datetime
    updated_at: datetime


async def _serialize_project(db: AsyncSession, project: WorkProject) -> ProjectResponse:
    tasks = (
        await db.scalars(
            select(WorkTask)
            .where(WorkTask.project_id == project.id)
            .order_by(WorkTask.sort_order.asc(), WorkTask.created_at.asc())
        )
    ).all()
    updates = (
        await db.scalars(
            select(WorkUpdate)
            .where(WorkUpdate.project_id == project.id)
            .order_by(WorkUpdate.created_at.desc())
            .limit(30)
        )
    ).all()
    deliverables = (
        await db.scalars(
            select(WorkDeliverable)
            .where(WorkDeliverable.project_id == project.id)
            .order_by(WorkDeliverable.created_at.desc())
        )
    ).all()
    org = await db.scalar(select(Organization).where(Organization.id == project.organization_id))

    total = len(tasks)
    completed = sum(1 for t in tasks if t.status == "completed")
    in_prog = sum(1 for t in tasks if t.status == "in_progress")
    pending = sum(1 for t in tasks if t.status == "pending")
    completion_pct = round((completed / total) * 100.0, 1) if total > 0 else (100.0 if project.status == "completed" else 0.0)

    target_date = project.revised_delivery_date or project.expected_delivery_date
    is_overdue = project.status != "completed" and target_date < date.today()

    milestone_map: dict[str, dict] = {}
    for t in tasks:
        m_name = t.milestone_name or "General Delivery"
        if m_name not in milestone_map:
            milestone_map[m_name] = {"name": m_name, "total": 0, "completed": 0, "in_progress": 0, "pending": 0}
        milestone_map[m_name]["total"] += 1
        milestone_map[m_name][t.status] += 1

    milestones = [
        {
            **m,
            "completion_pct": round((m["completed"] / m["total"]) * 100.0, 1) if m["total"] > 0 else 0.0,
        }
        for m in milestone_map.values()
    ]

    return ProjectResponse(
        id=project.id,
        organization_id=project.organization_id,
        organization_name=org.name if org else None,
        client_user_id=project.client_user_id,
        name=project.name,
        description=project.description,
        status=project.status,
        start_date=project.start_date,
        expected_delivery_date=project.expected_delivery_date,
        revised_delivery_date=project.revised_delivery_date,
        assigned_team=list(project.assigned_team or []),
        is_demo=project.is_demo,
        is_overdue=is_overdue,
        completion_pct=completion_pct,
        completed_tasks=completed,
        in_progress_tasks=in_prog,
        pending_tasks=pending,
        total_tasks=total,
        milestones=milestones,
        tasks=[TaskResponse.model_validate(t) for t in tasks],
        updates=[UpdateResponse.model_validate(u) for u in updates],
        deliverables=[DeliverableResponse.model_validate(d) for d in deliverables],
        created_at=project.created_at,
        updated_at=project.updated_at,
    )


async def _notify_org_clients(
    db: AsyncSession,
    project: WorkProject,
    title: str,
    message: str,
    severity: str = "info",
) -> None:
    db.add(
        Notification(
            organization_id=project.organization_id,
            title=title,
            message=message,
            severity=severity,
            category="work_progress",
        )
    )


# ─── Client Endpoints ("My Work Progress") ─────────────────────────────────

@router.get("/work-progress/projects", response_model=list[ProjectResponse])
async def list_client_projects(
    ctx: OrgContext = Depends(get_org_context),
    db: AsyncSession = Depends(get_db),
) -> list[ProjectResponse]:
    rows = (
        await db.scalars(
            select(WorkProject)
            .where(WorkProject.organization_id == ctx.organization.id)
            .order_by(WorkProject.updated_at.desc())
        )
    ).all()
    visible = [
        p for p in rows
        if ctx.user.platform_role == "admin" or p.client_user_id is None or p.client_user_id == ctx.user.id
    ]
    return [await _serialize_project(db, p) for p in visible]


@router.get("/work-progress/projects/{project_id}", response_model=ProjectResponse)
async def get_client_project(
    project_id: uuid.UUID,
    ctx: OrgContext = Depends(get_org_context),
    db: AsyncSession = Depends(get_db),
) -> ProjectResponse:
    project = await db.scalar(
        select(WorkProject).where(
            WorkProject.id == project_id,
            WorkProject.organization_id == ctx.organization.id,
        )
    )
    if not project or (
        ctx.user.platform_role != "admin"
        and project.client_user_id is not None
        and project.client_user_id != ctx.user.id
    ):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found")
    return await _serialize_project(db, project)


@router.get("/work-progress/deliverables/{deliverable_id}/download")
async def download_deliverable(
    deliverable_id: uuid.UUID,
    ctx: OrgContext = Depends(get_org_context),
    db: AsyncSession = Depends(get_db),
) -> FileResponse:
    deliv = await db.scalar(
        select(WorkDeliverable).where(
            WorkDeliverable.id == deliverable_id,
            WorkDeliverable.organization_id == ctx.organization.id,
        )
    )
    if not deliv:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Deliverable not found")
    root = get_settings().deliverables_path.resolve()
    resolved = Path(deliv.file_path).resolve()
    if not resolved.is_relative_to(root) or not resolved.exists():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Deliverable file missing")
    return FileResponse(path=str(resolved), media_type=deliv.mime_type, filename=deliv.file_name)


# ─── Admin Endpoints ("Work Management") ────────────────────────────────────

@router.get("/admin/work/projects", response_model=list[ProjectResponse])
async def admin_list_projects(
    organization_id: Optional[uuid.UUID] = None,
    _admin: User = Depends(require_platform_admin),
    db: AsyncSession = Depends(get_db),
) -> list[ProjectResponse]:
    stmt = select(WorkProject).order_by(WorkProject.updated_at.desc())
    if organization_id:
        stmt = stmt.where(WorkProject.organization_id == organization_id)
    rows = (await db.scalars(stmt)).all()
    return [await _serialize_project(db, p) for p in rows]


@router.post("/admin/work/projects", response_model=ProjectResponse, status_code=status.HTTP_201_CREATED)
async def admin_create_project(
    payload: ProjectCreateRequest,
    admin_user: User = Depends(require_platform_admin),
    db: AsyncSession = Depends(get_db),
) -> ProjectResponse:
    if payload.expected_delivery_date < payload.start_date:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Expected delivery date cannot be earlier than start date",
        )
    org = await db.scalar(select(Organization).where(Organization.id == payload.organization_id))
    if not org:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Target organization not found")

    project = WorkProject(
        organization_id=payload.organization_id,
        client_user_id=payload.client_user_id,
        created_by=admin_user.id,
        name=payload.name,
        description=payload.description,
        status=payload.status,
        start_date=payload.start_date,
        expected_delivery_date=payload.expected_delivery_date,
        assigned_team=payload.assigned_team,
        is_demo=False,
    )
    db.add(project)
    await db.flush()

    for idx, t in enumerate(payload.initial_tasks):
        db.add(
            WorkTask(
                project_id=project.id,
                organization_id=project.organization_id,
                title=t.title,
                description=t.description,
                status=t.status,
                milestone_name=t.milestone_name,
                due_date=t.due_date,
                sort_order=t.sort_order or idx + 1,
            )
        )

    db.add(
        WorkUpdate(
            project_id=project.id,
            organization_id=project.organization_id,
            author_id=admin_user.id,
            update_type="status_change",
            message=f"Project '{project.name}' created with status '{project.status.replace('_', ' ')}'.",
        )
    )
    await _notify_org_clients(
        db,
        project,
        title=f"New Project Assigned: {project.name}",
        message=f"Your project '{project.name}' is scheduled for delivery on {project.expected_delivery_date.isoformat()}.",
    )
    await log_audit_event(
        db,
        action="work_project_created",
        resource_type="work_project",
        organization_id=project.organization_id,
        user_id=admin_user.id,
        resource_id=str(project.id),
    )
    await db.commit()
    await db.refresh(project)
    return await _serialize_project(db, project)


@router.patch("/admin/work/projects/{project_id}", response_model=ProjectResponse)
async def admin_update_project(
    project_id: uuid.UUID,
    payload: ProjectUpdateRequest,
    admin_user: User = Depends(require_platform_admin),
    db: AsyncSession = Depends(get_db),
) -> ProjectResponse:
    project = await db.scalar(select(WorkProject).where(WorkProject.id == project_id))
    if not project:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found")

    changes: list[str] = []
    severity = "info"
    if payload.name is not None:
        project.name = payload.name
    if payload.description is not None:
        project.description = payload.description
    if payload.assigned_team is not None:
        project.assigned_team = payload.assigned_team
    if payload.expected_delivery_date is not None:
        project.expected_delivery_date = payload.expected_delivery_date
    if payload.revised_delivery_date is not None and payload.revised_delivery_date != project.revised_delivery_date:
        project.revised_delivery_date = payload.revised_delivery_date
        changes.append(f"Revised delivery date set to {payload.revised_delivery_date.isoformat()}")
        severity = "warning"
    if payload.status is not None and payload.status != project.status:
        old_s = project.status
        project.status = payload.status
        changes.append(f"Status updated from '{old_s.replace('_', ' ')}' to '{payload.status.replace('_', ' ')}'")

    msg = payload.note or "; ".join(changes) or "Project details updated."
    db.add(
        WorkUpdate(
            project_id=project.id,
            organization_id=project.organization_id,
            author_id=admin_user.id,
            update_type="delay_notice" if severity == "warning" else "status_change",
            message=msg,
        )
    )
    await _notify_org_clients(
        db,
        project,
        title=f"Project Update: {project.name}",
        message=msg,
        severity=severity,
    )
    await log_audit_event(
        db,
        action="work_project_updated",
        resource_type="work_project",
        organization_id=project.organization_id,
        user_id=admin_user.id,
        resource_id=str(project.id),
        details={"message": msg},
    )
    await db.commit()
    await db.refresh(project)
    return await _serialize_project(db, project)


@router.post("/admin/work/projects/{project_id}/tasks", response_model=ProjectResponse, status_code=status.HTTP_201_CREATED)
async def admin_add_task(
    project_id: uuid.UUID,
    payload: TaskCreateRequest,
    admin_user: User = Depends(require_platform_admin),
    db: AsyncSession = Depends(get_db),
) -> ProjectResponse:
    project = await db.scalar(select(WorkProject).where(WorkProject.id == project_id))
    if not project:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found")
    task = WorkTask(
        project_id=project.id,
        organization_id=project.organization_id,
        title=payload.title,
        description=payload.description,
        status=payload.status,
        milestone_name=payload.milestone_name,
        due_date=payload.due_date,
        sort_order=payload.sort_order,
    )
    db.add(task)
    db.add(
        WorkUpdate(
            project_id=project.id,
            organization_id=project.organization_id,
            author_id=admin_user.id,
            update_type="task_update",
            message=f"Added task '{task.title}' ({task.status.replace('_', ' ')}).",
        )
    )
    await _notify_org_clients(
        db,
        project,
        title=f"New Task on {project.name}",
        message=f"Task '{task.title}' added ({task.status.replace('_', ' ')}).",
    )
    await db.commit()
    return await _serialize_project(db, project)


@router.patch("/admin/work/tasks/{task_id}", response_model=ProjectResponse)
async def admin_update_task(
    task_id: uuid.UUID,
    payload: TaskUpdateRequest,
    admin_user: User = Depends(require_platform_admin),
    db: AsyncSession = Depends(get_db),
) -> ProjectResponse:
    task = await db.scalar(select(WorkTask).where(WorkTask.id == task_id))
    if not task:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Task not found")
    project = await db.scalar(select(WorkProject).where(WorkProject.id == task.project_id))
    if not project:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found")

    if payload.title is not None:
        task.title = payload.title
    if payload.description is not None:
        task.description = payload.description
    if payload.milestone_name is not None:
        task.milestone_name = payload.milestone_name
    if payload.due_date is not None:
        task.due_date = payload.due_date
    if payload.status is not None and payload.status != task.status:
        task.status = payload.status
        msg = f"Task '{task.title}' marked as {task.status.replace('_', ' ')}."
        db.add(
            WorkUpdate(
                project_id=project.id,
                organization_id=project.organization_id,
                author_id=admin_user.id,
                update_type="task_update",
                message=msg,
            )
        )
        await _notify_org_clients(
            db,
            project,
            title=f"Task Progress: {project.name}",
            message=msg,
        )

    await db.commit()
    return await _serialize_project(db, project)


@router.post("/admin/work/projects/{project_id}/updates", response_model=ProjectResponse)
async def admin_post_project_update(
    project_id: uuid.UUID,
    payload: ProjectAnnouncementRequest,
    admin_user: User = Depends(require_platform_admin),
    db: AsyncSession = Depends(get_db),
) -> ProjectResponse:
    project = await db.scalar(select(WorkProject).where(WorkProject.id == project_id))
    if not project:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found")
    db.add(
        WorkUpdate(
            project_id=project.id,
            organization_id=project.organization_id,
            author_id=admin_user.id,
            update_type=payload.update_type,
            message=payload.message,
        )
    )
    await _notify_org_clients(
        db,
        project,
        title=f"Update on {project.name}",
        message=payload.message,
        severity="warning" if payload.update_type == "delay_notice" else "info",
    )
    await db.commit()
    return await _serialize_project(db, project)


@router.post("/admin/work/projects/{project_id}/deliverables", response_model=ProjectResponse, status_code=status.HTTP_201_CREATED)
async def admin_upload_deliverable(
    project_id: uuid.UUID,
    title: str = Form(...),
    file: UploadFile = File(...),
    admin_user: User = Depends(require_platform_admin),
    db: AsyncSession = Depends(get_db),
) -> ProjectResponse:
    project = await db.scalar(select(WorkProject).where(WorkProject.id == project_id))
    if not project:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found")
    raw = await file.read()
    if not raw:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Uploaded file is empty")
    if len(raw) > MAX_DELIVERABLE_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail="Deliverable exceeds 15 MB limit",
        )

    safe_name = re.sub(r"[^A-Za-z0-9._-]", "_", file.filename or "deliverable.bin")
    dest_dir = get_settings().deliverables_path / str(project.id)
    dest_dir.mkdir(parents=True, exist_ok=True)
    dest_path = dest_dir / f"{uuid.uuid4().hex[:8]}_{safe_name}"
    dest_path.write_bytes(raw)

    deliv = WorkDeliverable(
        project_id=project.id,
        organization_id=project.organization_id,
        uploaded_by=admin_user.id,
        title=title.strip() or safe_name,
        file_name=safe_name,
        file_path=str(dest_path),
        file_size_bytes=len(raw),
        mime_type=file.content_type or "application/octet-stream",
    )
    db.add(deliv)
    db.add(
        WorkUpdate(
            project_id=project.id,
            organization_id=project.organization_id,
            author_id=admin_user.id,
            update_type="deliverable",
            message=f"Uploaded deliverable '{deliv.title}' ({deliv.file_name}).",
        )
    )
    await _notify_org_clients(
        db,
        project,
        title=f"New Deliverable: {project.name}",
        message=f"'{deliv.title}' is ready for review and download in My Work Progress.",
    )
    await db.commit()
    return await _serialize_project(db, project)
