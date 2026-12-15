# Database Setup & Local Fallback Guide

## Primary Production Database: Neon PostgreSQL
1. Create a free Neon project at https://neon.tech.
2. Copy your connection string and ensure the driver prefix is `postgresql+asyncpg://`:
   ```env
   DATABASE_URL=postgresql+asyncpg://<user>:<password>@<ep-host>.neon.tech/neondb?ssl=require
   ```
3. Run Alembic migrations:
   ```bash
   cd backend
   alembic upgrade head
   ```
4. Seed demo data:
   ```bash
   python -m scripts.seed_demo
   ```

## Local Development Fallback (Without Neon / Docker)
If you are developing offline or without a local PostgreSQL service, you can run Alembic + FastAPI against a local async SQLite file for development/testing:
```env
DATABASE_URL=sqlite+aiosqlite:///./dev_local.db
```
> Note: All models use `JSONB().with_variant(JSON(), "sqlite")` and `Uuid(as_uuid=True)` so Alembic migrations and queries work cleanly on both Neon PostgreSQL and local SQLite. Production deployments must always use Neon PostgreSQL.
