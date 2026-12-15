import uuid
from datetime import datetime, timezone

from sqlalchemy import DateTime, JSON, Numeric, Uuid
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


# Native JSONB on PostgreSQL with JSON fallback for SQLite unit tests
JSONBType = JSONB().with_variant(JSON(), "sqlite")

# Standard financial precision: Numeric(14, 4)
MoneyNumeric = Numeric(14, 4)


class UUIDPrimaryKeyMixin:
    id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )


class TimestampMixin:
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=utc_now,
        nullable=False,
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=utc_now,
        onupdate=utc_now,
        nullable=False,
    )
