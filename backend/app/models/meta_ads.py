import uuid
from datetime import date, datetime
from typing import Optional

from sqlalchemy import (
    Boolean,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    String,
    Text,
    UniqueConstraint,
    Uuid,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base
from app.models.base import JSONBType, TimestampMixin, UUIDPrimaryKeyMixin, utc_now


class MetaOAuthState(Base, UUIDPrimaryKeyMixin):
    __tablename__ = "meta_oauth_states"
    __table_args__ = (
        Index("ix_meta_oauth_states_state", "state_token"),
    )

    organization_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    state_token: Mapped[str] = mapped_column(String(128), unique=True, nullable=False)
    requested_scopes: Mapped[list] = mapped_column(JSONBType, default=list, nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    used_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)


class MetaAdAccount(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    __tablename__ = "meta_ad_accounts"
    __table_args__ = (
        UniqueConstraint("organization_id", "ad_account_id", name="uq_meta_ad_account_org_acct"),
        Index("ix_meta_ad_accounts_org_selected", "organization_id", "is_selected"),
    )

    organization_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False
    )
    connection_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("ad_platform_connections.id", ondelete="CASCADE"), nullable=False
    )
    ad_account_id: Mapped[str] = mapped_column(String(64), nullable=False)  # act_123456
    account_name: Mapped[str] = mapped_column(String(255), nullable=False)
    currency: Mapped[str] = mapped_column(String(16), default="USD", nullable=False)
    timezone_name: Mapped[str] = mapped_column(String(120), default="UTC", nullable=False)
    account_status: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    is_selected: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    last_synced_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)


class MetaCampaignDraft(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    __tablename__ = "meta_campaign_drafts"
    __table_args__ = (
        Index("ix_meta_campaign_drafts_org_status", "organization_id", "publish_status"),
    )

    organization_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False
    )
    created_by: Mapped[Optional[uuid.UUID]] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    ad_account_id: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    objective: Mapped[str] = mapped_column(String(64), nullable=False)
    special_ad_categories: Mapped[list] = mapped_column(JSONBType, default=list, nullable=False)
    budget_type: Mapped[str] = mapped_column(String(20), default="daily", nullable=False)  # daily | lifetime
    budget_amount: Mapped[float] = mapped_column(Numeric(14, 4), nullable=False)
    currency: Mapped[str] = mapped_column(String(16), default="USD", nullable=False)
    start_date: Mapped[date] = mapped_column(Date, nullable=False)
    end_date: Mapped[Optional[date]] = mapped_column(Date, nullable=True)
    targeting_json: Mapped[dict] = mapped_column(JSONBType, default=dict, nullable=False)
    placements: Mapped[list] = mapped_column(JSONBType, default=list, nullable=False)
    creative_json: Mapped[dict] = mapped_column(JSONBType, default=dict, nullable=False)
    # draft | paused | pending_review | active | rejected | completed | failed
    publish_status: Mapped[str] = mapped_column(String(32), default="draft", nullable=False)
    meta_campaign_id: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    meta_adset_id: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    meta_creative_id: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    meta_ad_id: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    delivery_status: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    idempotency_key: Mapped[str] = mapped_column(String(128), unique=True, nullable=False)
    last_error: Mapped[Optional[str]] = mapped_column(Text, nullable=True)


class MetaAnalyticsSync(Base, UUIDPrimaryKeyMixin):
    __tablename__ = "meta_analytics_syncs"
    __table_args__ = (
        Index("ix_meta_syncs_org_date", "organization_id", "synced_at"),
    )

    organization_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False
    )
    ad_account_id: Mapped[str] = mapped_column(String(64), nullable=False)
    date_preset: Mapped[str] = mapped_column(String(40), nullable=False)
    start_date: Mapped[Optional[date]] = mapped_column(Date, nullable=True)
    end_date: Mapped[Optional[date]] = mapped_column(Date, nullable=True)
    status: Mapped[str] = mapped_column(String(24), default="success", nullable=False)
    cached_payload: Mapped[dict] = mapped_column(JSONBType, default=dict, nullable=False)
    error_message: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    synced_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)


class MetaIntegrationError(Base, UUIDPrimaryKeyMixin):
    __tablename__ = "meta_integration_errors"
    __table_args__ = (
        Index("ix_meta_errors_org_created", "organization_id", "created_at"),
    )

    organization_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False
    )
    platform: Mapped[str] = mapped_column(String(32), default="meta_ads", nullable=False)
    error_code: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    endpoint: Mapped[str] = mapped_column(String(160), nullable=False)
    message: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)
