import uuid
from datetime import date, datetime
from decimal import Decimal
from typing import Optional

from sqlalchemy import (
    BigInteger,
    Boolean,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
    Uuid,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.models.base import JSONBType, MoneyNumeric, TimestampMixin, UUIDPrimaryKeyMixin, utc_now


class Campaign(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    __tablename__ = "campaigns"
    __table_args__ = (
        Index("ix_campaigns_org_status_platform", "organization_id", "status", "platform"),
        Index("ix_campaigns_org_dates", "organization_id", "start_date", "end_date"),
    )

    organization_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False
    )
    created_by: Mapped[Optional[uuid.UUID]] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    product_or_service: Mapped[str] = mapped_column(String(255), nullable=False)
    platform: Mapped[str] = mapped_column(String(50), nullable=False)
    objective: Mapped[str] = mapped_column(String(80), nullable=False)
    description: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    target_audience: Mapped[Optional[str]] = mapped_column(String(500), nullable=True)
    target_location: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    total_budget: Mapped[Decimal] = mapped_column(MoneyNumeric, default=Decimal("0.0000"), nullable=False)
    daily_budget: Mapped[Decimal] = mapped_column(MoneyNumeric, default=Decimal("0.0000"), nullable=False)
    currency: Mapped[str] = mapped_column(String(10), default="USD", nullable=False)
    start_date: Mapped[date] = mapped_column(Date, nullable=False)
    end_date: Mapped[Optional[date]] = mapped_column(Date, nullable=True)
    target_cpa: Mapped[Optional[Decimal]] = mapped_column(MoneyNumeric, nullable=True)
    target_roas: Mapped[Optional[Decimal]] = mapped_column(MoneyNumeric, nullable=True)
    status: Mapped[str] = mapped_column(String(32), default="draft", nullable=False)
    is_demo: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)

    metrics: Mapped[list["AdMetricDaily"]] = relationship(
        back_populates="campaign", cascade="all, delete-orphan"
    )
    creatives: Mapped[list["AdCreative"]] = relationship(
        back_populates="campaign", cascade="all, delete-orphan"
    )


class AdMetricDaily(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    __tablename__ = "ad_metrics_daily"
    __table_args__ = (
        UniqueConstraint("campaign_id", "metric_date", name="uq_ad_metrics_campaign_date"),
        Index("ix_ad_metrics_org_date", "organization_id", "metric_date"),
    )

    organization_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False
    )
    campaign_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("campaigns.id", ondelete="CASCADE"), nullable=False
    )
    metric_date: Mapped[date] = mapped_column(Date, nullable=False)
    impressions: Mapped[int] = mapped_column(BigInteger, default=0, nullable=False)
    reach: Mapped[int] = mapped_column(BigInteger, default=0, nullable=False)
    clicks: Mapped[int] = mapped_column(BigInteger, default=0, nullable=False)
    spend: Mapped[Decimal] = mapped_column(MoneyNumeric, default=Decimal("0.0000"), nullable=False)
    conversions: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    conversion_value: Mapped[Decimal] = mapped_column(
        MoneyNumeric, default=Decimal("0.0000"), nullable=False
    )
    currency: Mapped[str] = mapped_column(String(10), default="USD", nullable=False)
    is_demo: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)

    campaign: Mapped["Campaign"] = relationship(back_populates="metrics")


class AdCreative(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    __tablename__ = "ad_creatives"
    __table_args__ = (
        Index("ix_ad_creatives_org_created", "organization_id", "created_at"),
    )

    organization_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False
    )
    campaign_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("campaigns.id", ondelete="SET NULL"), nullable=True
    )
    created_by: Mapped[Optional[uuid.UUID]] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    platform: Mapped[str] = mapped_column(String(50), nullable=False)
    objective: Mapped[str] = mapped_column(String(80), nullable=False)
    tone: Mapped[str] = mapped_column(String(50), nullable=False)
    language: Mapped[str] = mapped_column(String(32), default="English", nullable=False)
    inputs_json: Mapped[dict] = mapped_column(JSONBType, default=dict, nullable=False)
    output_json: Mapped[dict] = mapped_column(JSONBType, default=dict, nullable=False)
    is_saved: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)

    campaign: Mapped[Optional["Campaign"]] = relationship(back_populates="creatives")


class ImportBatch(Base, UUIDPrimaryKeyMixin):
    __tablename__ = "import_batches"
    __table_args__ = (
        Index("ix_import_batches_org_created", "organization_id", "created_at"),
    )

    organization_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False
    )
    uploaded_by: Mapped[Optional[uuid.UUID]] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    filename: Mapped[str] = mapped_column(String(255), nullable=False)
    status: Mapped[str] = mapped_column(String(32), default="pending", nullable=False)
    total_rows: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    success_rows: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    failed_rows: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    column_mapping: Mapped[dict] = mapped_column(JSONBType, default=dict, nullable=False)
    error_report: Mapped[list | dict] = mapped_column(JSONBType, default=list, nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now, nullable=False
    )
    completed_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
