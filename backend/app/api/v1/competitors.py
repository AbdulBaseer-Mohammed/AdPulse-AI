import json
import uuid
from datetime import date, datetime, timezone
from typing import Literal, Optional

import httpx
from bs4 import BeautifulSoup
from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import log_audit_event
from app.core.database import get_db
from app.core.deps import OrgContext, get_org_context, require_roles
from app.models.intelligence import CompetitorSnapshot, CompetitorSource
from app.services.analytics import get_analytics_overview
from app.services.openai_service import (
    CompetitorPositioningSchema,
    call_structured_responses_api_with_source,
)

router = APIRouter(prefix="/competitors", tags=["Competitor Intelligence"])

SourceTypeLiteral = Literal["public_url", "manual_research", "imported", "demo"]


class CompetitorCreateRequest(BaseModel):
    name: str = Field(min_length=2, max_length=200)
    public_url: Optional[str] = Field(default=None, max_length=1024)
    industry: Optional[str] = Field(default=None, max_length=120)
    description: Optional[str] = Field(default=None, max_length=2000)
    source_type: SourceTypeLiteral = "manual_research"
    notes: Optional[str] = None


class CompetitorUpdateRequest(BaseModel):
    name: Optional[str] = Field(default=None, min_length=2, max_length=200)
    public_url: Optional[str] = Field(default=None, max_length=1024)
    industry: Optional[str] = Field(default=None, max_length=120)
    description: Optional[str] = Field(default=None, max_length=2000)
    source_type: Optional[SourceTypeLiteral] = None
    notes: Optional[str] = None


class CompetitorAnalyzeRequest(BaseModel):
    manual_headlines: Optional[list[str]] = None
    manual_copy: Optional[str] = None
    observed_channel: Optional[str] = None
    observation_note: Optional[str] = None


class SnapshotResponse(BaseModel):
    id: uuid.UUID
    collected_at: datetime
    extracted_headlines: list
    positioning_analysis: dict
    comparison_summary: str

    model_config = {"from_attributes": True}


class CompetitorResponse(BaseModel):
    id: uuid.UUID
    name: str
    public_url: Optional[str]
    industry: Optional[str] = None
    description: Optional[str] = None
    source_type: str
    data_origin_label: str
    notes: Optional[str]
    created_at: datetime
    snapshots: list[SnapshotResponse] = []


def _encode_notes(industry: Optional[str], description: Optional[str], notes: Optional[str]) -> Optional[str]:
    if industry or description:
        return json.dumps(
            {
                "industry": industry or "",
                "description": description or "",
                "notes": notes or "",
            }
        )
    return notes


def _decode_notes(raw_notes: Optional[str]) -> tuple[Optional[str], Optional[str], Optional[str]]:
    if not raw_notes:
        return None, None, None
    if raw_notes.startswith("{"):
        try:
            parsed = json.loads(raw_notes)
            return (
                parsed.get("industry") or None,
                parsed.get("description") or None,
                parsed.get("notes") or None,
            )
        except json.JSONDecodeError:
            pass
    return None, None, raw_notes


def _origin_label(source_type: str, name: str) -> str:
    if source_type == "demo" or "benchmark" in name.lower() or "[demo]" in name.lower():
        return "Demo Data"
    if source_type == "imported":
        return "Imported"
    if source_type == "public_url":
        return "Public URL + User"
    return "User-Entered"


def _serialize_competitor(src: CompetitorSource, snaps: list[CompetitorSnapshot]) -> CompetitorResponse:
    industry, description, plain_notes = _decode_notes(src.notes)
    return CompetitorResponse(
        id=src.id,
        name=src.name,
        public_url=src.public_url,
        industry=industry,
        description=description,
        source_type=src.source_type,
        data_origin_label=_origin_label(src.source_type, src.name),
        notes=plain_notes,
        created_at=src.created_at,
        snapshots=[SnapshotResponse.model_validate(sn) for sn in snaps],
    )


@router.get("", response_model=list[CompetitorResponse])
async def list_competitors(
    start_date: Optional[date] = Query(default=None),
    end_date: Optional[date] = Query(default=None),
    ctx: OrgContext = Depends(get_org_context),
    db: AsyncSession = Depends(get_db),
) -> list[CompetitorResponse]:
    sources = (
        await db.scalars(
            select(CompetitorSource)
            .where(CompetitorSource.organization_id == ctx.organization.id)
            .order_by(CompetitorSource.created_at.desc())
        )
    ).all()
    out: list[CompetitorResponse] = []
    for s in sources:
        snap_stmt = (
            select(CompetitorSnapshot)
            .where(CompetitorSnapshot.source_id == s.id)
            .order_by(CompetitorSnapshot.collected_at.desc())
        )
        if start_date:
            snap_stmt = snap_stmt.where(
                CompetitorSnapshot.collected_at >= datetime.combine(start_date, datetime.min.time(), tzinfo=timezone.utc)
            )
        if end_date:
            snap_stmt = snap_stmt.where(
                CompetitorSnapshot.collected_at <= datetime.combine(end_date, datetime.max.time(), tzinfo=timezone.utc)
            )
        snaps = (await db.scalars(snap_stmt)).all()
        out.append(_serialize_competitor(s, snaps))
    return out


@router.get("/comparison")
async def get_competitor_comparison(
    start_date: Optional[date] = Query(default=None),
    end_date: Optional[date] = Query(default=None),
    ctx: OrgContext = Depends(get_org_context),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Compare organization's real campaign indicators against tracked public/user competitor observations."""
    overview = await get_analytics_overview(db, ctx.organization.id, start_date, end_date)
    competitors = await list_competitors(start_date=start_date, end_date=end_date, ctx=ctx, db=db)

    chart_rows = [
        {
            "name": c.name,
            "observations": len(c.snapshots),
            "headlines_tracked": sum(len(s.extracted_headlines) for s in c.snapshots),
            "origin": c.data_origin_label,
        }
        for c in competitors
    ]

    return {
        "organization_kpis": overview["kpis"],
        "competitor_count": len(competitors),
        "total_observations": sum(len(c.snapshots) for c in competitors),
        "chart_data": chart_rows,
        "privacy_notice": (
            "Competitor private spend, CTR, and conversion rates are never fabricated. "
            "Only public URL headlines and user-entered observations are compared against your workspace metrics."
        ),
    }


@router.post("", response_model=CompetitorResponse, status_code=status.HTTP_201_CREATED)
async def create_competitor(
    payload: CompetitorCreateRequest,
    ctx: OrgContext = Depends(require_roles("owner", "admin", "analyst")),
    db: AsyncSession = Depends(get_db),
) -> CompetitorResponse:
    encoded = _encode_notes(payload.industry, payload.description, payload.notes)
    src = CompetitorSource(
        organization_id=ctx.organization.id,
        name=payload.name,
        public_url=payload.public_url,
        source_type=payload.source_type,
        notes=encoded,
    )
    db.add(src)
    await db.flush()
    await log_audit_event(
        db,
        action="competitor_created",
        resource_type="competitor_source",
        organization_id=ctx.organization.id,
        user_id=ctx.user.id,
        resource_id=str(src.id),
    )
    await db.commit()
    await db.refresh(src)
    return _serialize_competitor(src, [])


@router.patch("/{competitor_id}", response_model=CompetitorResponse)
async def update_competitor(
    competitor_id: uuid.UUID,
    payload: CompetitorUpdateRequest,
    ctx: OrgContext = Depends(require_roles("owner", "admin", "analyst")),
    db: AsyncSession = Depends(get_db),
) -> CompetitorResponse:
    src = await db.scalar(
        select(CompetitorSource).where(
            CompetitorSource.id == competitor_id,
            CompetitorSource.organization_id == ctx.organization.id,
        )
    )
    if not src:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Competitor source not found")

    curr_ind, curr_desc, curr_notes = _decode_notes(src.notes)
    if payload.name is not None:
        src.name = payload.name
    if payload.public_url is not None:
        src.public_url = payload.public_url
    if payload.source_type is not None:
        src.source_type = payload.source_type

    new_ind = payload.industry if payload.industry is not None else curr_ind
    new_desc = payload.description if payload.description is not None else curr_desc
    new_notes = payload.notes if payload.notes is not None else curr_notes
    src.notes = _encode_notes(new_ind, new_desc, new_notes)

    await log_audit_event(
        db,
        action="competitor_updated",
        resource_type="competitor_source",
        organization_id=ctx.organization.id,
        user_id=ctx.user.id,
        resource_id=str(src.id),
    )
    await db.commit()
    await db.refresh(src)
    snaps = (
        await db.scalars(
            select(CompetitorSnapshot)
            .where(CompetitorSnapshot.source_id == src.id)
            .order_by(CompetitorSnapshot.collected_at.desc())
        )
    ).all()
    return _serialize_competitor(src, snaps)


@router.delete("/{competitor_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_competitor(
    competitor_id: uuid.UUID,
    ctx: OrgContext = Depends(require_roles("owner", "admin", "analyst")),
    db: AsyncSession = Depends(get_db),
) -> None:
    src = await db.scalar(
        select(CompetitorSource).where(
            CompetitorSource.id == competitor_id,
            CompetitorSource.organization_id == ctx.organization.id,
        )
    )
    if not src:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Competitor source not found")

    await db.delete(src)
    await log_audit_event(
        db,
        action="competitor_deleted",
        resource_type="competitor_source",
        organization_id=ctx.organization.id,
        user_id=ctx.user.id,
        resource_id=str(competitor_id),
    )
    await db.commit()


@router.post("/{competitor_id}/analyze", response_model=SnapshotResponse)
async def analyze_competitor(
    competitor_id: uuid.UUID,
    payload: CompetitorAnalyzeRequest,
    ctx: OrgContext = Depends(require_roles("owner", "admin", "analyst")),
    db: AsyncSession = Depends(get_db),
) -> SnapshotResponse:
    src = await db.scalar(
        select(CompetitorSource).where(
            CompetitorSource.id == competitor_id,
            CompetitorSource.organization_id == ctx.organization.id,
        )
    )
    if not src:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Competitor source not found")

    headlines: list[str] = list(payload.manual_headlines or [])
    fetch_note = "User-entered observation"

    if src.public_url and not headlines and src.source_type == "public_url":
        try:
            async with httpx.AsyncClient(timeout=6.0, follow_redirects=True) as http_client:
                resp = await http_client.get(src.public_url, headers={"User-Agent": "AdPulseAI/1.0"})
                if resp.status_code in (401, 403, 429):
                    fetch_note = f"Public access restricted (HTTP {resp.status_code}); respected access limits without bypass."
                elif resp.status_code == 200:
                    soup = BeautifulSoup(resp.text, "html.parser")
                    extracted = [
                        tag.get_text(strip=True)
                        for tag in soup.find_all(["h1", "h2"])
                        if tag.get_text(strip=True)
                    ]
                    headlines = extracted[:6]
                    fetch_note = f"Fetched publicly accessible URL ({src.public_url})"
        except Exception:
            fetch_note = "Public URL unreachable; using user-entered observation context."

    if not headlines:
        headlines = [f"{src.name} — Public Positioning Observation"]

    industry, description, plain_notes = _decode_notes(src.notes)
    demo_positioning = {
        "tone": "Direct & value-focused",
        "primary_value_prop": f"{src.name} emphasizes {headlines[0]}.",
        "gap_opportunity": (
            "Differentiate with verified product guarantees, faster delivery messaging, and transparent performance testing."
        ),
        "comparison_summary": (
            f"Observation for {src.name} ({fetch_note}). Tracked headlines: {', '.join(headlines[:3])}. "
            f"{payload.observation_note or ''} "
            f"{ctx.organization.name} can counter-position by highlighting unique product benefits and A/B-tested creatives."
        ).strip(),
    }

    structured, ai_source = call_structured_responses_api_with_source(
        system_prompt=(
            "You are a competitive intelligence analyst. Summarize positioning strictly from provided public headlines "
            "and user-entered notes. Never invent private competitor spend, CTR, or conversion rates."
        ),
        user_prompt=(
            f"Competitor: {src.name}\nIndustry: {industry or 'General'}\n"
            f"Description: {description or ''}\nHeadlines: {json.dumps(headlines)}\n"
            f"Notes: {plain_notes or ''}\nObservation: {payload.observation_note or ''} {payload.manual_copy or ''}"
        ),
        schema=CompetitorPositioningSchema,
        demo_payload=demo_positioning,
    )

    snap = CompetitorSnapshot(
        source_id=src.id,
        organization_id=ctx.organization.id,
        extracted_headlines=headlines,
        positioning_analysis={
            "tone": structured.tone,
            "primary_value_prop": structured.primary_value_prop,
            "gap_opportunity": structured.gap_opportunity,
            "collection_note": fetch_note,
            "source_url": src.public_url,
            "observed_channel": payload.observed_channel,
            "ai_source": ai_source,
        },
        comparison_summary=structured.comparison_summary,
    )
    db.add(snap)
    await db.flush()
    await log_audit_event(
        db,
        action="competitor_analyzed",
        resource_type="competitor_snapshot",
        organization_id=ctx.organization.id,
        user_id=ctx.user.id,
        resource_id=str(snap.id),
    )
    await db.commit()
    await db.refresh(snap)
    return SnapshotResponse.model_validate(snap)
