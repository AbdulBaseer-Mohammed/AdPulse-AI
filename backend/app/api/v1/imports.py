import json
import uuid
from datetime import datetime
from typing import Any

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.database import get_db
from app.core.deps import OrgContext, get_org_context, require_roles
from app.models.campaigns import ImportBatch
from app.services.csv_import import preview_csv_bytes, process_csv_import
from app.workers.tasks import process_csv_import_task

router = APIRouter(prefix="/imports", tags=["CSV Imports"])
MAX_CSV_UPLOAD_BYTES = 10 * 1024 * 1024  # 10 MB


def _validate_csv_upload(file: UploadFile, raw: bytes) -> None:
    if not raw:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Empty CSV file")
    if len(raw) > MAX_CSV_UPLOAD_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail="CSV file exceeds maximum allowed size of 10 MB",
        )
    if file.filename and not file.filename.lower().endswith(".csv"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only .csv files are supported",
        )


class ImportBatchResponse(BaseModel):
    id: uuid.UUID
    filename: str
    status: str
    total_rows: int
    success_rows: int
    failed_rows: int
    column_mapping: dict
    error_report: list | dict
    created_at: datetime
    completed_at: datetime | None

    model_config = {"from_attributes": True}


@router.get("/template")
async def download_csv_template() -> StreamingResponse:
    """Provide a downloadable CSV template compatible with AdPulse & Meta Ads Manager exports."""
    template = (
        "campaign_name,platform,date,impressions,reach,clicks,spend,conversions,conversion_value,currency\n"
        "Monsoon Footwear Search,meta_ads,2026-12-01,25000,19500,620,1850.00,24,14400.00,INR\n"
    )
    return StreamingResponse(
        iter([template]),
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="adpulse_campaign_template.csv"'},
    )


@router.post("/preview")
async def preview_csv(
    file: UploadFile = File(...),
    ctx: OrgContext = Depends(require_roles("owner", "admin", "analyst")),
) -> dict[str, Any]:
    raw = await file.read()
    _validate_csv_upload(file, raw)
    return preview_csv_bytes(raw, max_rows=10)


@router.post("", response_model=ImportBatchResponse, status_code=status.HTTP_201_CREATED)
async def upload_and_import_csv(
    file: UploadFile = File(...),
    column_mapping: str = Form(...),
    ctx: OrgContext = Depends(require_roles("owner", "admin", "analyst")),
    db: AsyncSession = Depends(get_db),
) -> ImportBatchResponse:
    try:
        mapping = json.loads(column_mapping)
    except json.JSONDecodeError:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid column_mapping JSON")

    raw_bytes = await file.read()
    _validate_csv_upload(file, raw_bytes)
    raw_text = raw_bytes.decode("utf-8-sig", errors="replace")

    batch = ImportBatch(
        organization_id=ctx.organization.id,
        uploaded_by=ctx.user.id,
        filename=file.filename or "upload.csv",
        status="pending",
        column_mapping=mapping,
    )
    db.add(batch)
    await db.commit()
    await db.refresh(batch)

    settings = get_settings()
    if settings.CELERY_TASK_ALWAYS_EAGER:
        # Execute directly on the active async session for seamless local/test execution
        batch = await process_csv_import(
            db,
            batch_id=batch.id,
            raw_csv_text=raw_text,
            column_mapping=mapping,
        )
    else:
        process_csv_import_task.delay(str(batch.id), raw_text, mapping)

    return ImportBatchResponse.model_validate(batch)


@router.get("", response_model=list[ImportBatchResponse])
async def list_import_batches(
    ctx: OrgContext = Depends(get_org_context),
    db: AsyncSession = Depends(get_db),
) -> list[ImportBatchResponse]:
    batches = (
        await db.scalars(
            select(ImportBatch)
            .where(ImportBatch.organization_id == ctx.organization.id)
            .order_by(ImportBatch.created_at.desc())
        )
    ).all()
    return [ImportBatchResponse.model_validate(b) for b in batches]


@router.get("/{batch_id}", response_model=ImportBatchResponse)
async def get_import_batch(
    batch_id: uuid.UUID,
    ctx: OrgContext = Depends(get_org_context),
    db: AsyncSession = Depends(get_db),
) -> ImportBatchResponse:
    batch = await db.scalar(
        select(ImportBatch).where(
            ImportBatch.id == batch_id,
            ImportBatch.organization_id == ctx.organization.id,
        )
    )
    if not batch:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Import batch not found")
    return ImportBatchResponse.model_validate(batch)
