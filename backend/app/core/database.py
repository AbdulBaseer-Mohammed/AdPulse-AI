from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager

from sqlalchemy import create_engine
from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker
from sqlalchemy.pool import NullPool

from app.core.config import get_settings


class Base(DeclarativeBase):
    """Declarative base for all SQLAlchemy 2.x models.
    Schema creation is managed strictly via Alembic migrations (never Base.metadata.create_all()).
    """
    pass


class SyncToAsyncSessionAdapter:
    """Thread-safe sync-to-async SQLAlchemy session adapter for local SQLite fallback on Windows."""

    def __init__(self, sync_session: Session):
        self._s = sync_session

    def add(self, instance):
        self._s.add(instance)

    def add_all(self, instances):
        self._s.add_all(instances)

    async def execute(self, statement, params=None):
        return self._s.execute(statement, params or {})

    async def scalar(self, statement):
        return self._s.scalar(statement)

    async def scalars(self, statement):
        return self._s.scalars(statement)

    async def flush(self):
        self._s.flush()

    async def commit(self):
        self._s.commit()

    async def rollback(self):
        self._s.rollback()

    async def refresh(self, instance):
        self._s.refresh(instance)

    async def delete(self, instance):
        self._s.delete(instance)

    async def close(self):
        self._s.close()

    @asynccontextmanager
    async def begin_nested(self):
        nested = self._s.begin_nested()
        try:
            yield nested
            nested.commit()
        except Exception:
            nested.rollback()
            raise


def _is_sqlite() -> bool:
    return get_settings().DATABASE_URL.startswith("sqlite")


def _build_engine() -> AsyncEngine | None:
    settings = get_settings()
    if settings.DATABASE_URL.startswith("sqlite"):
        return None
    return create_async_engine(
        settings.DATABASE_URL,
        echo=settings.DEBUG and settings.ENVIRONMENT == "development",
        pool_pre_ping=True,
    )


def _build_sync_sqlite_sessionmaker():
    settings = get_settings()
    if not settings.DATABASE_URL.startswith("sqlite"):
        return None
    sync_url = settings.DATABASE_URL.replace("sqlite+aiosqlite://", "sqlite://", 1)
    sync_engine = create_engine(
        sync_url,
        connect_args={"check_same_thread": False},
        poolclass=NullPool,
    )
    return sessionmaker(bind=sync_engine, expire_on_commit=False, autoflush=False)


engine: AsyncEngine | None = _build_engine()
AsyncSessionLocal = (
    async_sessionmaker(
        bind=engine,
        class_=AsyncSession,
        expire_on_commit=False,
        autoflush=False,
        autocommit=False,
    )
    if engine is not None
    else None
)
_SyncSQLiteSessionLocal = _build_sync_sqlite_sessionmaker()


@asynccontextmanager
async def open_db_session():
    if AsyncSessionLocal is not None:
        async with AsyncSessionLocal() as session:
            yield session
    else:
        sync_sess = _SyncSQLiteSessionLocal()
        adapter = SyncToAsyncSessionAdapter(sync_sess)
        try:
            yield adapter
        finally:
            sync_sess.close()


async def get_db() -> AsyncGenerator[AsyncSession | SyncToAsyncSessionAdapter, None]:
    async with open_db_session() as session:
        yield session
