# AdPulse AI — AI Campaign & Ad Intelligence Hub

Production-grade multi-tenant SaaS application for marketing analytics, campaign management, Scikit-learn audience clustering, A/B experiment significance testing, budget optimization, competitor intelligence, AI Creative Studio & Copilot (OpenAI Responses API), and executive PDF/CSV reporting.

---

## 🎥 Project Demo

- **Repository Demo Video (Git LFS):** [AdPulse-AI-Demo.mp4](docs/demo/AdPulse-AI-Demo.mp4)
- **Google Drive Backup Link:** [Watch / Download Demo on Google Drive](https://drive.google.com/file/d/15BKaWDuU1WGwE6HcZXFo5pcC1h-m4BTD/view?usp=sharing)

> **What the demo showcases:** An end-to-end walkthrough of **AdPulse AI** powered by the seeded **UrbanStep Shoes** (INR) multi-platform workspace — covering the Executive Overview dashboard, Campaign Management CRUD & details, Advanced Analytics, AI Marketing Copilot grounded in real workspace metrics, AI Creative Studio, K-Means Audience Intelligence, A/B Testing & Experiments (two-proportion z-test), AI Budget Optimization, Competitor Intelligence, and PDF/CSV reporting.

---

## Core Features & Technology Stack

- **Frontend:** React 18, TypeScript, Vite, Tailwind CSS, React Router v6, TanStack Query v5, Recharts, React Hook Form + Zod, Lucide Icons (Light/Dark theme).
- **Backend:** Python 3.12, FastAPI, Async SQLAlchemy 2.x, Alembic, Pydantic v2, Argon2 (`argon2-cffi`), PyJWT + rotating refresh tokens, ReportLab.
- **Database & Queue:** PostgreSQL / Neon (`asyncpg` / `psycopg2`), Redis + Celery (with `CELERY_TASK_ALWAYS_EAGER=true` local sync fallback).
- **AI & ML:** OpenAI Responses API (with `DEMO_MODE=true` deterministic fallback), Scikit-learn (K-Means + Silhouette, Linear Regression / Random Forest / HistGradientBoosting, Isolation Forest), Pandas, NumPy, Joblib.

---

## Architecture Overview

```mermaid
flowchart LR
    UI["React 18 + Vite + Tailwind CSS\n(Light/Dark Mode, Recharts, TanStack Query)"] -->|JWT + X-Organization-Id| API["FastAPI /api/v1\n(Argon2, RBAC, Security Headers, Audit Logs)"]
    API --> DB["PostgreSQL / Neon (Async SQLAlchemy 2.x + Alembic)"]
    API --> ML["Scikit-learn Pipelines\n(K-Means, LR/RF/HGB, Isolation Forest)"]
    API --> AI["OpenAI Responses API\n(Strict Pydantic v2 + DEMO_MODE)"]
    API --> Q["Redis + Celery\n(Sync Eager Fallback for Local Dev)"]
    API --> PDF["ReportLab PDF & Sanitized CSV Exports"]
```

---

## Key Engineering Highlights
- **Multi-Tenant Security & RBAC:** Every route resolves `organization_members` membership and role (`owner`, `admin`, `analyst`, `viewer`) on the server. Passwords hashed with Argon2id; JWT access tokens paired with rotating, revocable `refresh_tokens` with reuse detection.
- **20+ Table Relational Schema (Alembic):** UUID primary keys, `TIMESTAMPTZ` UTC timestamps, `Numeric(14, 4)` financial columns, `JSONB` metadata, composite indexes, and `(campaign_id, metric_date)` uniqueness to prevent duplicate imports.
- **Aggregate-Sum Analytics Engine:** Computes `CTR`, `CPC`, `CPA`, `CPM`, `Conversion Rate`, and `ROAS` strictly from aggregate sums with zero-denominator safety.
- **Zero-Leakage ML Forecasting (`backend/app/ml/`):** Compares Linear Regression, Random Forest, and HistGradientBoosting using strictly chronological train/validation splits (`shift(1)` causal lags) and logs `MAE`, `RMSE`, and `R²` to `model_runs`.
- **Hybrid AI Optimization & Tool-Backed Copilot:** Combines deterministic KPI rules, Isolation Forest anomaly detection, and OpenAI Responses API structured outputs (validated by Pydantic v2) with `DEMO_MODE=true` support and human-in-the-loop approval.
- **Security Hardening:** Security response headers (`nosniff`, `DENY`, `strict-origin-when-cross-origin`), restricted CORS methods/headers, 10 MB CSV upload limits, path-traversal-guarded PDF downloads, and CSV formula-injection sanitization.

---

## Local Quickstart

### 1. Environment Configuration
Copy `.env.example` to `.env` (and `backend/.env` if running backend commands from `backend/`) and configure your database and secrets:
```bash
cp .env.example .env
```
> Never commit `.env` files or real API keys/secrets to source control.

### 2. Backend Setup, Migrations, Seeding & Startup
```bash
cd backend
python -m venv .venv
.venv\Scripts\activate  # Windows (or: source .venv/bin/activate on macOS/Linux)
pip install -r requirements.txt

# Run Alembic database migrations
alembic upgrade head

# Seed UrbanStep Shoes realistic 90-day INR demo data (idempotent)
python -m scripts.seed_demo

# Start FastAPI server
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

### 3. Frontend Setup & Startup
```bash
cd frontend
npm install
npm run dev
```
Open `http://localhost:5173`.

### Demo Credentials (created by `scripts/seed_demo.py`)
- **Email:** `demo@adhub.ai`
- **Password:** `DemoPass123!`

---

## Health Checks & Verification

- **Liveness:** `GET /health` → `{"status": "ok", ...}`
- **Readiness (DB Connectivity):** `GET /health/ready` → executes `SELECT 1` and returns `{"status": "ready", "database": "ok", ...}` (returns `503` if DB is unreachable).

### Running Tests & Builds
```bash
# Backend unit & integration tests (from backend/)
pytest -v

# Frontend unit tests, TypeScript check, and Vite production build (from frontend/)
node --experimental-strip-types --test src/utils/campaignValidation.test.ts src/utils/analyticsHelpers.test.ts
npx tsc -b
npm run build
```

---

## Production Environment Variables

| Variable | Purpose | Production Guidance |
|---|---|---|
| `ENVIRONMENT` | App environment (`development` / `production`) | Set to `production` |
| `DEBUG` | Enables `/docs` & `/redoc` | Set to `false` in production |
| `DEMO_MODE` | Uses deterministic AI fallbacks when OpenAI is disabled | `false` when using live OpenAI key |
| `DATABASE_URL` | Async PostgreSQL connection string (`postgresql+asyncpg://...`) | Use Neon/managed Postgres with `?ssl=require` |
| `JWT_SECRET_KEY` | Signs JWT access tokens | Generate a unique 64+ char random secret |
| `ENCRYPTION_KEY` | Encrypts stored integration credentials | Generate a unique 32+ char secret |
| `OPENAI_API_KEY` | Backend-only OpenAI Responses API key | Store in secret manager; never expose to frontend |
| `CORS_ORIGINS` | Comma-separated allowed frontend origins | Set to your exact production frontend URL(s) |
| `CELERY_TASK_ALWAYS_EAGER` | Run background tasks synchronously when `true` | `false` with Redis + Celery worker in production |
| `VITE_API_BASE_URL` | Frontend build-time API base URL | Set to `https://<your-api-domain>/api/v1` |

---

## Production Deployment Checklist
1. **Database:** Provision Neon/PostgreSQL, set `DATABASE_URL`, and run `alembic upgrade head` (configured as `preDeployCommand` in `render.yaml`).
2. **Secrets:** Generate strong `JWT_SECRET_KEY` and `ENCRYPTION_KEY`; set `DEBUG=false`, `ENVIRONMENT=production`, and exact `CORS_ORIGINS`.
3. **Backend (Render / Docker):** Deploy `backend/Dockerfile` (`render.yaml` provided) and verify `GET /health` and `GET /health/ready` return HTTP `200`.
4. **Frontend (Vercel):** Deploy `frontend/` with `frontend/vercel.json` SPA rewrites and `VITE_API_BASE_URL` pointing to the live backend.
5. **Optional Demo Data:** Run `python -m scripts.seed_demo` once if you want the showcase UrbanStep Shoes workspace pre-populated.
6. **Docker Compose (Full Stack Local/Staging):** Run `docker compose up --build` using `docker-compose.yml`.

---

## Portfolio & Interview Talking Points
1. **Why aggregate-sum KPIs instead of averaging daily percentages?** Averaging daily CTR/ROAS introduces Simpson's paradox when daily impression/spend volumes vary; summing numerators and denominators first guarantees mathematically accurate period KPIs.
2. **How did you prevent data leakage in 7-day forecasting?** Strictly chronological train/validation splits (`train_end_date < val_start_date`), causal `shift(1)` lag/rolling features per campaign, and autoregressive step-by-step forecasting.
3. **How do you prevent LLM hallucinations on financial/analytics data?** The AI Copilot has zero SQL access; deterministic FastAPI services compute verified JSON summaries first, and OpenAI Responses API outputs are strictly validated against Pydantic v2 schemas.
4. **How is tenant isolation enforced?** Client-supplied `organization_id` or `X-Organization-Id` is never trusted alone — `get_org_context` queries `organization_members` for `(organization_id, current_user.id)` and `require_roles` enforces RBAC per endpoint.
