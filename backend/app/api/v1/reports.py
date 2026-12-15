import csv
import io
import uuid
from datetime import date, datetime
from pathlib import Path
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import FileResponse, StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import log_audit_event
from app.core.config import get_settings
from app.core.database import get_db
from app.core.deps import OrgContext, get_org_context, require_roles
from app.models.intelligence import GeneratedReport
from app.models.ml import Prediction, Recommendation
from app.services.analytics import get_analytics_overview
from app.services.pdf_report import build_executive_pdf_report

router = APIRouter(prefix="/reports", tags=["Reports"])


class ReportGenerateRequest(BaseModel):
    title: str = Field(default="Executive Ad Intelligence Report", min_length=2, max_length=255)
    start_date: Optional[date] = None
    end_date: Optional[date] = None
    platform: Optional[str] = None


class ReportResponse(BaseModel):
    id: uuid.UUID
    title: str
    filters: dict
    created_at: datetime

    model_config = {"from_attributes": True}


@router.post("/generate", response_model=ReportResponse, status_code=status.HTTP_201_CREATED)
async def generate_report(
    payload: ReportGenerateRequest,
    ctx: OrgContext = Depends(require_roles("owner", "admin", "analyst")),
    db: AsyncSession = Depends(get_db),
) -> ReportResponse:
    overview = await get_analytics_overview(
        db, ctx.organization.id, payload.start_date, payload.end_date, payload.platform
    )
    preds = (
        await db.scalars(
            select(Prediction)
            .where(Prediction.organization_id == ctx.organization.id)
            .order_by(Prediction.forecast_date.asc())
            .limit(7)
        )
    ).all()
    recs = (
        await db.scalars(
            select(Recommendation)
            .where(Recommendation.organization_id == ctx.organization.id)
            .order_by(Recommendation.created_at.desc())
            .limit(5)
        )
    ).all()

    file_path = build_executive_pdf_report(
        organization_id=ctx.organization.id,
        organization_name=ctx.organization.name,
        title=payload.title,
        overview=overview,
        predictions=[
            {
                "forecast_date": p.forecast_date.isoformat(),
                "predicted_ctr": p.predicted_ctr,
                "predicted_conversions": p.predicted_conversions,
                "predicted_roas": float(p.predicted_roas) if p.predicted_roas is not None else None,
                "is_baseline_fallback": p.is_baseline_fallback,
            }
            for p in preds
        ],
        recommendations=[
            {
                "problem": r.problem,
                "priority": r.priority,
                "status": r.status,
                "suggested_action": r.suggested_action,
            }
            for r in recs
        ],
    )

    report = GeneratedReport(
        organization_id=ctx.organization.id,
        created_by=ctx.user.id,
        title=payload.title,
        filters=payload.model_dump(mode="json", exclude={"title"}),
        file_path=file_path,
    )
    db.add(report)
    await db.flush()
    await log_audit_event(
        db,
        action="report_generated",
        resource_type="generated_report",
        organization_id=ctx.organization.id,
        user_id=ctx.user.id,
        resource_id=str(report.id),
    )
    await db.commit()
    await db.refresh(report)
    return ReportResponse.model_validate(report)


@router.get("", response_model=list[ReportResponse])
async def list_reports(
    ctx: OrgContext = Depends(get_org_context),
    db: AsyncSession = Depends(get_db),
) -> list[ReportResponse]:
    rows = (
        await db.scalars(
            select(GeneratedReport)
            .where(GeneratedReport.organization_id == ctx.organization.id)
            .order_by(GeneratedReport.created_at.desc())
        )
    ).all()
    return [ReportResponse.model_validate(r) for r in rows]


def _sanitize_csv_cell(value: object) -> object:
    """Prevent CSV formula injection when exported files are opened in spreadsheet tools."""
    if isinstance(value, str) and value and value[0] in ("=", "+", "-", "@", "\t", "\r"):
        return f"'{value}"
    return value


@router.get("/export/csv")
async def export_campaigns_csv(
    start_date: Optional[date] = Query(default=None),
    end_date: Optional[date] = Query(default=None),
    platform: Optional[str] = Query(default=None),
    ctx: OrgContext = Depends(get_org_context),
    db: AsyncSession = Depends(get_db),
) -> StreamingResponse:
    overview = await get_analytics_overview(db, ctx.organization.id, start_date, end_date, platform)
    all_camps = overview.get("top_campaigns", []) + [
        c for c in overview.get("underperforming_campaigns", [])
        if c["campaign_id"] not in {x["campaign_id"] for x in overview.get("top_campaigns", [])}
    ]
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["Campaign", "Platform", "Status", "Data Source", "Impressions", "Clicks", "CTR (%)", "Spend ($)", "CPC ($)", "Conversions", "CPA ($)", "Revenue ($)", "ROAS (x)"])
    for c in all_camps:
        writer.writerow([
            _sanitize_csv_cell(c["name"]),
            _sanitize_csv_cell(c["platform"]),
            _sanitize_csv_cell(c["status"]),
            "DEMO DATA" if c["is_demo"] else "IMPORTED/INTERNAL",
            c["impressions"],
            c["clicks"],
            c["ctr"],
            c["spend"],
            c["cpc"],
            c["conversions"],
            c["cpa"],
            c["conversion_value"],
            c["roas"],
        ])
    buf.seek(0)
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="adpulse_campaign_report.csv"'},
    )


@router.get("/{report_id}/download")
async def download_report(
    report_id: uuid.UUID,
    ctx: OrgContext = Depends(get_org_context),
    db: AsyncSession = Depends(get_db),
) -> FileResponse:
    report = await db.scalar(
        select(GeneratedReport).where(
            GeneratedReport.id == report_id,
            GeneratedReport.organization_id == ctx.organization.id,
        )
    )
    if not report:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Report file not found")
    reports_root = get_settings().reports_path.resolve()
    resolved_path = Path(report.file_path).resolve()
    if not resolved_path.is_relative_to(reports_root) or not resolved_path.exists():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Report file not found")
    return FileResponse(
        path=str(resolved_path),
        media_type="application/pdf",
        filename=f"{report.title.replace(' ', '_')}.pdf",
    )
