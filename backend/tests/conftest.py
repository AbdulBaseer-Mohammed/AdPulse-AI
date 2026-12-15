import os
import tempfile
from contextlib import asynccontextmanager
from pathlib import Path

_TEST_DB_FILE = Path(tempfile.gettempdir()) / "ad_hub_test.db"
if _TEST_DB_FILE.exists():
    _TEST_DB_FILE.unlink()

os.environ["DATABASE_URL"] = f"sqlite+aiosqlite:///{_TEST_DB_FILE.as_posix()}"
os.environ["DEMO_MODE"] = "true"
os.environ["CELERY_TASK_ALWAYS_EAGER"] = "true"
os.environ["JWT_SECRET_KEY"] = "test-jwt-secret-key-at-least-32-bytes"
os.environ["ENVIRONMENT"] = "test"

import pytest
import pytest_asyncio
from alembic import command
from alembic.config import Config
from httpx import ASGITransport, AsyncClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import get_settings

get_settings.cache_clear()

from app.core.database import get_db  # noqa: E402
from app.main import app  # noqa: E402

_sync_engine = create_engine(
    f"sqlite:///{_TEST_DB_FILE.as_posix()}",
    connect_args={"check_same_thread": False},
)
_SyncSessionLocal = sessionmaker(bind=_sync_engine, expire_on_commit=False, autoflush=False)


class _SyncToAsyncSessionAdapter:
    """Adapts a synchronous SQLAlchemy Session to the async interface for Windows sandbox tests."""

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


@pytest.fixture(scope="session", autouse=True)
def apply_alembic_migrations():
    backend_dir = Path(__file__).resolve().parents[1]
    alembic_cfg = Config(str(backend_dir / "alembic.ini"))
    alembic_cfg.set_main_option("script_location", str(backend_dir / "alembic"))
    command.upgrade(alembic_cfg, "head")
    yield
    _sync_engine.dispose()
    if _TEST_DB_FILE.exists():
        try:
            _TEST_DB_FILE.unlink()
        except OSError:
            pass


async def _override_get_db():
    sync_sess = _SyncSessionLocal()
    adapter = _SyncToAsyncSessionAdapter(sync_sess)
    try:
        yield adapter
    finally:
        sync_sess.close()


@pytest_asyncio.fixture
async def client():
    app.dependency_overrides[get_db] = _override_get_db
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as ac:
        yield ac
    app.dependency_overrides.clear()
