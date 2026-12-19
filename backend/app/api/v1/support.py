import re
import uuid
from datetime import datetime
from typing import Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import log_audit_event
from app.core.config import get_settings
from app.core.database import get_db
from app.core.deps import OrgContext, get_org_context, require_platform_admin, require_roles
from app.models.adpulse import Notification
from app.models.auth import Organization, User
from app.models.intelligence import AuditLog
from app.models.work_progress import SupportTicket, SupportTicketMessage

router = APIRouter(prefix="/support", tags=["Customer Support"])

_ALLOWED_PHONE_CHARS = re.compile(r"^[+\d\s().-]+$")


def _normalize_optional(value: Optional[str]) -> Optional[str]:
    if value is None:
        return None
    cleaned = value.strip()
    return cleaned or None


def _build_tel_href(phone: Optional[str]) -> Optional[str]:
    if not phone:
        return None
    normalized = re.sub(r"[^\d+]", "", phone)
    digits_only = re.sub(r"\D", "", normalized)
    if len(digits_only) < 7:
        return None
    return f"tel:{normalized}"


def _build_whatsapp_href(whatsapp_number: Optional[str]) -> Optional[str]:
    if not whatsapp_number:
        return None
    digits_only = re.sub(r"\D", "", whatsapp_number)
    if len(digits_only) < 7:
        return None
    return f"https://wa.me/{digits_only}"


def _validate_phone_string(value: Optional[str], field_label: str) -> Optional[str]:
    cleaned = _normalize_optional(value)
    if cleaned is None:
        return None
    if not _ALLOWED_PHONE_CHARS.match(cleaned):
        raise ValueError(f"{field_label} contains invalid characters")
    digits_only = re.sub(r"\D", "", cleaned)
    if not (7 <= len(digits_only) <= 15):
        raise ValueError(f"{field_label} must contain between 7 and 15 digits")
    return cleaned


class SupportConfigResponse(BaseModel):
    phone: Optional[str] = None
    tel_href: Optional[str] = None
    whatsapp_number: Optional[str] = None
    whatsapp_href: Optional[str] = None
    working_hours: Optional[str] = None
    support_email: Optional[str] = None
    is_configured: bool = False
    source: str = "unconfigured"


class SupportConfigUpdateRequest(BaseModel):
    phone: Optional[str] = Field(default=None, max_length=40)
    whatsapp_number: Optional[str] = Field(default=None, max_length=40)
    working_hours: Optional[str] = Field(default=None, max_length=160)
    support_email: Optional[str] = Field(default=None, max_length=160)

    @field_validator("phone")
    @classmethod
    def check_phone(cls, v: Optional[str]) -> Optional[str]:
        return _validate_phone_string(v, "Customer care phone")

    @field_validator("whatsapp_number")
    @classmethod
    def check_whatsapp(cls, v: Optional[str]) -> Optional[str]:
        return _validate_phone_string(v, "WhatsApp support number")

    @field_validator("working_hours")
    @classmethod
    def check_hours(cls, v: Optional[str]) -> Optional[str]:
        return _normalize_optional(v)

    @field_validator("support_email")
    @classmethod
    def check_email(cls, v: Optional[str]) -> Optional[str]:
        cleaned = _normalize_optional(v)
        if cleaned is not None and ("@" not in cleaned or "." not in cleaned.split("@")[-1]):
            raise ValueError("Support email must be a valid email address")
        return cleaned


def _serialize_support_config(
    phone: Optional[str],
    whatsapp_number: Optional[str],
    working_hours: Optional[str],
    support_email: Optional[str],
    source: str,
) -> SupportConfigResponse:
    p = _normalize_optional(phone)
    wa = _normalize_optional(whatsapp_number)
    hrs = _normalize_optional(working_hours)
    eml = _normalize_optional(support_email)
    if eml and (
        " " in eml
        or "[" in eml
        or "]" in eml
        or "@" not in eml
        or "." not in eml.split("@")[-1]
    ):
        eml = None
    is_configured = bool(p or wa or eml)
    return SupportConfigResponse(
        phone=p,
        tel_href=_build_tel_href(p),
        whatsapp_number=wa,
        whatsapp_href=_build_whatsapp_href(wa),
        working_hours=hrs,
        support_email=eml,
        is_configured=is_configured,
        source=source if is_configured else "unconfigured",
    )


@router.get("/config", response_model=SupportConfigResponse)
async def get_support_config(
    ctx: OrgContext = Depends(get_org_context),
    db: AsyncSession = Depends(get_db),
) -> SupportConfigResponse:
    latest_override = await db.scalar(
        select(AuditLog)
        .where(
            AuditLog.organization_id == ctx.organization.id,
            AuditLog.action == "customer_care_updated",
            AuditLog.resource_type == "customer_care",
        )
        .order_by(AuditLog.created_at.desc())
    )
    if latest_override and isinstance(latest_override.details, dict):
        d = latest_override.details
        return _serialize_support_config(
            phone=d.get("phone"),
            whatsapp_number=d.get("whatsapp_number"),
            working_hours=d.get("working_hours"),
            support_email=d.get("support_email"),
            source="organization_settings",
        )

    settings = get_settings()
    return _serialize_support_config(
        phone=settings.CUSTOMER_CARE_PHONE,
        whatsapp_number=settings.CUSTOMER_CARE_WHATSAPP,
        working_hours=settings.CUSTOMER_CARE_HOURS,
        support_email=settings.CUSTOMER_CARE_EMAIL,
        source="environment",
    )


@router.put("/config", response_model=SupportConfigResponse)
async def update_support_config(
    payload: SupportConfigUpdateRequest,
    ctx: OrgContext = Depends(require_roles("owner", "admin")),
    db: AsyncSession = Depends(get_db),
) -> SupportConfigResponse:
    details = {
        "phone": payload.phone,
        "whatsapp_number": payload.whatsapp_number,
        "working_hours": payload.working_hours,
        "support_email": payload.support_email,
    }
    await log_audit_event(
        db,
        action="customer_care_updated",
        resource_type="customer_care",
        organization_id=ctx.organization.id,
        user_id=ctx.user.id,
        resource_id=str(ctx.organization.id),
        details=details,
    )
    await db.commit()
    return _serialize_support_config(
        phone=payload.phone,
        whatsapp_number=payload.whatsapp_number,
        working_hours=payload.working_hours,
        support_email=payload.support_email,
        source="organization_settings",
    )


# ─── Support Ticket System (Client + Admin) ─────────────────────────────────

TicketStatus = Literal["open", "in_progress", "resolved", "closed"]
TicketPriority = Literal["low", "medium", "high", "urgent"]
TicketCategory = Literal["general", "campaign_issue", "billing", "technical", "bug_report"]


class TicketCreateRequest(BaseModel):
    contact_name: Optional[str] = Field(default=None, max_length=200)
    contact_email: Optional[str] = Field(default=None, max_length=160)
    subject: str = Field(min_length=3, max_length=255)
    category: TicketCategory = "general"
    priority: TicketPriority = "medium"
    message: str = Field(min_length=3, max_length=3000)


class TicketMessageCreateRequest(BaseModel):
    message: str = Field(min_length=2, max_length=3000)


class TicketStatusUpdateRequest(BaseModel):
    status: TicketStatus


class TicketMessageResponse(BaseModel):
    id: uuid.UUID
    sender_role: str
    message: str
    created_at: datetime

    model_config = {"from_attributes": True}


class TicketResponse(BaseModel):
    id: uuid.UUID
    organization_id: uuid.UUID
    organization_name: Optional[str] = None
    user_id: uuid.UUID
    user_name: Optional[str] = None
    user_email: Optional[str] = None
    subject: str
    category: str
    priority: str
    status: str
    created_at: datetime
    updated_at: datetime
    messages: list[TicketMessageResponse]


async def _serialize_ticket(db: AsyncSession, t: SupportTicket) -> TicketResponse:
    msgs = (
        await db.scalars(
            select(SupportTicketMessage)
            .where(SupportTicketMessage.ticket_id == t.id)
            .order_by(SupportTicketMessage.created_at.asc())
        )
    ).all()
    org = await db.scalar(select(Organization).where(Organization.id == t.organization_id))
    usr = await db.scalar(select(User).where(User.id == t.user_id))
    return TicketResponse(
        id=t.id,
        organization_id=t.organization_id,
        organization_name=org.name if org else None,
        user_id=t.user_id,
        user_name=usr.full_name if usr else None,
        user_email=usr.email if usr else None,
        subject=t.subject,
        category=t.category,
        priority=t.priority,
        status=t.status,
        created_at=t.created_at,
        updated_at=t.updated_at,
        messages=[TicketMessageResponse.model_validate(m) for m in msgs],
    )


@router.get("/tickets", response_model=list[TicketResponse])
async def list_client_tickets(
    ctx: OrgContext = Depends(get_org_context),
    db: AsyncSession = Depends(get_db),
) -> list[TicketResponse]:
    stmt = select(SupportTicket).where(SupportTicket.organization_id == ctx.organization.id)
    if ctx.user.platform_role != "admin":
        stmt = stmt.where(SupportTicket.user_id == ctx.user.id)
    rows = (await db.scalars(stmt.order_by(SupportTicket.updated_at.desc()))).all()
    return [await _serialize_ticket(db, t) for t in rows]


@router.post("/tickets", response_model=TicketResponse, status_code=status.HTTP_201_CREATED)
async def create_support_ticket(
    payload: TicketCreateRequest,
    ctx: OrgContext = Depends(get_org_context),
    db: AsyncSession = Depends(get_db),
) -> TicketResponse:
    ticket = SupportTicket(
        organization_id=ctx.organization.id,
        user_id=ctx.user.id,
        subject=payload.subject.strip(),
        category=payload.category,
        priority=payload.priority,
        status="open",
    )
    db.add(ticket)
    await db.flush()
    db.add(
        SupportTicketMessage(
            ticket_id=ticket.id,
            organization_id=ctx.organization.id,
            sender_id=ctx.user.id,
            sender_role="client",
            message=payload.message.strip(),
        )
    )
    db.add(
        Notification(
            organization_id=ctx.organization.id,
            title=f"Support Ticket Submitted: {ticket.subject}",
            message=f"Ticket ({ticket.priority.upper()}) logged by {ctx.user.email}.",
            severity="warning" if ticket.priority in ("high", "urgent") else "info",
            category="support_ticket",
        )
    )
    await log_audit_event(
        db,
        action="support_ticket_created",
        resource_type="support_ticket",
        organization_id=ctx.organization.id,
        user_id=ctx.user.id,
        resource_id=str(ticket.id),
    )
    await db.commit()
    await db.refresh(ticket)
    return await _serialize_ticket(db, ticket)


@router.post("/tickets/{ticket_id}/messages", response_model=TicketResponse)
async def client_reply_ticket(
    ticket_id: uuid.UUID,
    payload: TicketMessageCreateRequest,
    ctx: OrgContext = Depends(get_org_context),
    db: AsyncSession = Depends(get_db),
) -> TicketResponse:
    ticket = await db.scalar(
        select(SupportTicket).where(
            SupportTicket.id == ticket_id,
            SupportTicket.organization_id == ctx.organization.id,
        )
    )
    if not ticket or (ctx.user.platform_role != "admin" and ticket.user_id != ctx.user.id):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Support ticket not found")

    db.add(
        SupportTicketMessage(
            ticket_id=ticket.id,
            organization_id=ticket.organization_id,
            sender_id=ctx.user.id,
            sender_role="client",
            message=payload.message.strip(),
        )
    )
    if ticket.status == "resolved":
        ticket.status = "open"
    await db.commit()
    return await _serialize_ticket(db, ticket)


@router.get("/admin/tickets", response_model=list[TicketResponse])
async def admin_list_all_tickets(
    status_filter: Optional[TicketStatus] = None,
    _admin: User = Depends(require_platform_admin),
    db: AsyncSession = Depends(get_db),
) -> list[TicketResponse]:
    stmt = select(SupportTicket).order_by(SupportTicket.updated_at.desc())
    if status_filter:
        stmt = stmt.where(SupportTicket.status == status_filter)
    rows = (await db.scalars(stmt)).all()
    return [await _serialize_ticket(db, t) for t in rows]


@router.patch("/admin/tickets/{ticket_id}/status", response_model=TicketResponse)
async def admin_update_ticket_status(
    ticket_id: uuid.UUID,
    payload: TicketStatusUpdateRequest,
    admin_user: User = Depends(require_platform_admin),
    db: AsyncSession = Depends(get_db),
) -> TicketResponse:
    ticket = await db.scalar(select(SupportTicket).where(SupportTicket.id == ticket_id))
    if not ticket:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Support ticket not found")
    ticket.status = payload.status
    db.add(
        Notification(
            organization_id=ticket.organization_id,
            title=f"Support Ticket {payload.status.replace('_', ' ').title()}",
            message=f"Ticket '{ticket.subject}' status updated to {payload.status.replace('_', ' ')}.",
            severity="info",
            category="support_ticket",
        )
    )
    await log_audit_event(
        db,
        action="support_ticket_status_updated",
        resource_type="support_ticket",
        organization_id=ticket.organization_id,
        user_id=admin_user.id,
        resource_id=str(ticket.id),
        details={"status": payload.status},
    )
    await db.commit()
    return await _serialize_ticket(db, ticket)


@router.post("/admin/tickets/{ticket_id}/reply", response_model=TicketResponse)
async def admin_reply_ticket(
    ticket_id: uuid.UUID,
    payload: TicketMessageCreateRequest,
    admin_user: User = Depends(require_platform_admin),
    db: AsyncSession = Depends(get_db),
) -> TicketResponse:
    ticket = await db.scalar(select(SupportTicket).where(SupportTicket.id == ticket_id))
    if not ticket:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Support ticket not found")
    db.add(
        SupportTicketMessage(
            ticket_id=ticket.id,
            organization_id=ticket.organization_id,
            sender_id=admin_user.id,
            sender_role="admin",
            message=payload.message.strip(),
        )
    )
    if ticket.status == "open":
        ticket.status = "in_progress"
    db.add(
        Notification(
            organization_id=ticket.organization_id,
            title=f"New Reply on Ticket: {ticket.subject}",
            message=payload.message.strip()[:160],
            severity="info",
            category="support_ticket",
        )
    )
    await db.commit()
    return await _serialize_ticket(db, ticket)
