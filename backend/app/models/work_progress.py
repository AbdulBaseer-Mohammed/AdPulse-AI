import uuid
from datetime import date, datetime
from typing import Optional

from sqlalchemy import Boolean, Date, DateTime, ForeignKey, Index, Integer, String, Text, Uuid
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.models.base import JSONBType, TimestampMixin, UUIDPrimaryKeyMixin, utc_now


class WorkProject(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    __tablename__ = "work_projects"
    __table_args__ = (
        Index("ix_work_projects_org_status", "organization_id", "status"),
        Index("ix_work_projects_client_user", "client_user_id"),
    )

    organization_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False
    )
    client_user_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    created_by: Mapped[Optional[uuid.UUID]] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    description: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    # not_started | in_progress | under_review | waiting_for_client | completed | on_hold
    status: Mapped[str] = mapped_column(String(32), default="not_started", nullable=False)
    start_date: Mapped[date] = mapped_column(Date, nullable=False)
    expected_delivery_date: Mapped[date] = mapped_column(Date, nullable=False)
    revised_delivery_date: Mapped[Optional[date]] = mapped_column(Date, nullable=True)
    assigned_team: Mapped[list] = mapped_column(JSONBType, default=list, nullable=False)
    is_demo: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)

    tasks: Mapped[list["WorkTask"]] = relationship(
        back_populates="project", cascade="all, delete-orphan", order_by="WorkTask.sort_order.asc()"
    )
    updates: Mapped[list["WorkUpdate"]] = relationship(
        back_populates="project", cascade="all, delete-orphan", order_by="WorkUpdate.created_at.desc()"
    )
    deliverables: Mapped[list["WorkDeliverable"]] = relationship(
        back_populates="project", cascade="all, delete-orphan", order_by="WorkDeliverable.created_at.desc()"
    )


class WorkTask(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    __tablename__ = "work_tasks"
    __table_args__ = (
        Index("ix_work_tasks_project_status", "project_id", "status"),
    )

    project_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("work_projects.id", ondelete="CASCADE"), nullable=False
    )
    organization_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False
    )
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    description: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    # completed | in_progress | pending
    status: Mapped[str] = mapped_column(String(32), default="pending", nullable=False)
    milestone_name: Mapped[Optional[str]] = mapped_column(String(160), nullable=True)
    due_date: Mapped[Optional[date]] = mapped_column(Date, nullable=True)
    sort_order: Mapped[int] = mapped_column(Integer, default=0, nullable=False)

    project: Mapped["WorkProject"] = relationship(back_populates="tasks")


class WorkUpdate(Base, UUIDPrimaryKeyMixin):
    __tablename__ = "work_updates"
    __table_args__ = (
        Index("ix_work_updates_project_created", "project_id", "created_at"),
    )

    project_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("work_projects.id", ondelete="CASCADE"), nullable=False
    )
    organization_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False
    )
    author_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    # status_change | task_update | announcement | delay_notice | deliverable
    update_type: Mapped[str] = mapped_column(String(40), default="announcement", nullable=False)
    message: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now, nullable=False
    )

    project: Mapped["WorkProject"] = relationship(back_populates="updates")


class WorkDeliverable(Base, UUIDPrimaryKeyMixin):
    __tablename__ = "work_deliverables"
    __table_args__ = (
        Index("ix_work_deliverables_project_created", "project_id", "created_at"),
    )

    project_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("work_projects.id", ondelete="CASCADE"), nullable=False
    )
    organization_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False
    )
    uploaded_by: Mapped[Optional[uuid.UUID]] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    file_name: Mapped[str] = mapped_column(String(255), nullable=False)
    file_path: Mapped[str] = mapped_column(String(512), nullable=False)
    file_size_bytes: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    mime_type: Mapped[str] = mapped_column(String(120), default="application/octet-stream", nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now, nullable=False
    )

    project: Mapped["WorkProject"] = relationship(back_populates="deliverables")


class SupportTicket(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    __tablename__ = "support_tickets"
    __table_args__ = (
        Index("ix_support_tickets_org_status", "organization_id", "status"),
        Index("ix_support_tickets_user_created", "user_id", "created_at"),
    )

    organization_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    subject: Mapped[str] = mapped_column(String(255), nullable=False)
    category: Mapped[str] = mapped_column(String(50), default="general", nullable=False)
    priority: Mapped[str] = mapped_column(String(32), default="medium", nullable=False)
    # open | in_progress | resolved | closed
    status: Mapped[str] = mapped_column(String(32), default="open", nullable=False)

    messages: Mapped[list["SupportTicketMessage"]] = relationship(
        back_populates="ticket",
        cascade="all, delete-orphan",
        order_by="SupportTicketMessage.created_at.asc()",
    )


class SupportTicketMessage(Base, UUIDPrimaryKeyMixin):
    __tablename__ = "support_ticket_messages"
    __table_args__ = (
        Index("ix_support_ticket_msgs_ticket_created", "ticket_id", "created_at"),
    )

    ticket_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("support_tickets.id", ondelete="CASCADE"), nullable=False
    )
    organization_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False
    )
    sender_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    sender_role: Mapped[str] = mapped_column(String(32), default="client", nullable=False)
    message: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now, nullable=False
    )

    ticket: Mapped["SupportTicket"] = relationship(back_populates="messages")
