from functools import lru_cache
from pathlib import Path
from typing import List

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(".env", "backend/.env", "../.env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    APP_NAME: str = "AI Campaign & Ad Intelligence Hub"
    ENVIRONMENT: str = "development"
    DEBUG: bool = True
    DEMO_MODE: bool = True

    DATABASE_URL: str = "postgresql+asyncpg://postgres:postgres@localhost:5432/ad_intelligence_hub"
    DATABASE_SYNC_URL: str = ""

    JWT_SECRET_KEY: str = "dev-secret-key-change-in-production-64chars-minimum"
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 15
    REFRESH_TOKEN_EXPIRE_DAYS: int = 7
    ENCRYPTION_KEY: str = "dev-encryption-key-32bytes-min!!"

    OPENAI_API_KEY: str = ""
    OPENAI_MODEL: str = "gpt-4.1-mini"

    REDIS_URL: str = "redis://localhost:6379/0"
    CELERY_BROKER_URL: str = "redis://localhost:6379/0"
    CELERY_RESULT_BACKEND: str = "redis://localhost:6379/1"
    CELERY_TASK_ALWAYS_EAGER: bool = True

    ML_ARTIFACTS_DIR: str = "./artifacts/models"
    REPORTS_DIR: str = "./artifacts/reports"
    DELIVERABLES_DIR: str = "./artifacts/deliverables"
    CORS_ORIGINS: str = "http://localhost:5173,http://127.0.0.1:5173"

    # Customer Support / Customer Care (configured via env or admin settings; blank until provided)
    CUSTOMER_CARE_PHONE: str = ""
    CUSTOMER_CARE_WHATSAPP: str = ""
    CUSTOMER_CARE_HOURS: str = ""
    CUSTOMER_CARE_EMAIL: str = ""

    # Meta Marketing API & OAuth Configuration (never expose secrets to frontend)
    META_APP_ID: str = ""
    META_APP_SECRET: str = ""
    META_REDIRECT_URI: str = "http://localhost:8000/api/v1/meta/oauth/callback"
    META_GRAPH_API_VERSION: str = "v27.0"
    TOKEN_ENCRYPTION_KEY: str = ""
    APP_BASE_URL: str = "http://localhost:5173"

    @field_validator("DATABASE_URL", mode="before")
    @classmethod
    def normalize_async_database_url(cls, v: str) -> str:
        if isinstance(v, str):
            if v.startswith("postgres://"):
                return v.replace("postgres://", "postgresql+asyncpg://", 1)
            if v.startswith("postgresql://"):
                return v.replace("postgresql://", "postgresql+asyncpg://", 1)
        return v

    @field_validator("DATABASE_SYNC_URL", mode="before")
    @classmethod
    def derive_sync_url(cls, v: str, info) -> str:
        if v:
            return v
        db_url = info.data.get("DATABASE_URL", "")
        if db_url.startswith("postgresql+asyncpg://"):
            return db_url.replace("postgresql+asyncpg://", "postgresql+psycopg2://", 1)
        if db_url.startswith("sqlite+aiosqlite://"):
            return db_url.replace("sqlite+aiosqlite://", "sqlite://", 1)
        return db_url

    @property
    def cors_origins_list(self) -> List[str]:
        return [origin.strip() for origin in self.CORS_ORIGINS.split(",") if origin.strip()]

    @property
    def ml_artifacts_path(self) -> Path:
        path = Path(self.ML_ARTIFACTS_DIR)
        path.mkdir(parents=True, exist_ok=True)
        return path

    @property
    def reports_path(self) -> Path:
        path = Path(self.REPORTS_DIR)
        path.mkdir(parents=True, exist_ok=True)
        return path

    @property
    def deliverables_path(self) -> Path:
        path = Path(self.DELIVERABLES_DIR)
        path.mkdir(parents=True, exist_ok=True)
        return path


@lru_cache
def get_settings() -> Settings:
    return Settings()
