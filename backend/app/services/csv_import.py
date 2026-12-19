import csv
import io
import re
import uuid
from datetime import date, datetime, timezone
from decimal import Decimal, InvalidOperation
from typing import Any

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import log_audit_event
from app.models.campaigns import AdMetricDaily, Campaign, ImportBatch

REQUIRED_FIELDS = {"campaign_name", "date", "impressions", "clicks", "spend"}
OPTIONAL_FIELDS = {"platform", "reach", "conversions", "conversion_value", "currency"}
ALL_MAPPABLE_FIELDS = REQUIRED_FIELDS | OPTIONAL_FIELDS


def _parse_date_flexible(raw: str) -> date:
    cleaned = raw.strip()
    for fmt in ("%Y-%m-%d", "%m/%d/%Y", "%d/%m/%Y", "%Y/%m/%d"):
        try:
            return datetime.strptime(cleaned[:10], fmt).date()
        except ValueError:
            continue
    return date.fromisoformat(cleaned[:10])


def _parse_number_str(raw: Any, default: str = "0") -> str:
    s = str(raw if raw is not None else default).strip()
    if not s:
        return default
    # Strip currency symbols, spaces, and thousands commas
    s = re.sub(r"[₹$€£,\s]", "", s)
    return s or default


def preview_csv_bytes(raw_bytes: bytes, max_rows: int = 10) -> dict[str, Any]:
    text = raw_bytes.decode("utf-8-sig", errors="replace")
    reader = csv.DictReader(io.StringIO(text))
    headers = list(reader.fieldnames or [])
    rows: list[dict[str, Any]] = []
    total_rows = 0
    for idx, row in enumerate(reader):
        total_rows += 1
        if idx < max_rows:
            rows.append(dict(row))

    # Suggest automatic column mapping (supports AdPulse + Meta Ads Manager exports)
    suggested_mapping: dict[str, str] = {}
    lower_headers = {h.lower().strip(): h for h in headers}
    aliases = {
        "campaign_name": ["campaign_name", "campaign name", "campaign", "name"],
        "platform": ["platform", "channel", "network", "source"],
        "date": ["date", "metric_date", "day", "reporting starts", "reporting_starts"],
        "impressions": ["impressions", "impr"],
        "reach": ["reach"],
        "clicks": ["clicks", "link clicks", "clicks (all)", "link_clicks"],
        "spend": [
            "spend",
            "cost",
            "amount_spent",
            "amount spent",
            "amount spent (inr)",
            "amount spent (usd)",
        ],
        "conversions": ["conversions", "conv", "purchases", "results", "website purchases"],
        "conversion_value": [
            "conversion_value",
            "revenue",
            "value",
            "purchase conversion value",
            "website purchase conversion value",
        ],
        "currency": ["currency", "curr"],
    }
    for target, candidates in aliases.items():
        for cand in candidates:
            if cand in lower_headers:
                suggested_mapping[target] = lower_headers[cand]
                break

    return {
        "headers": headers,
        "preview_rows": rows,
        "total_rows": total_rows,
        "suggested_mapping": suggested_mapping,
    }


async def process_csv_import(
    db: AsyncSession,
    *,
    batch_id: uuid.UUID,
    raw_csv_text: str,
    column_mapping: dict[str, str],
) -> ImportBatch:
    batch = await db.scalar(select(ImportBatch).where(ImportBatch.id == batch_id))
    if not batch:
        raise ValueError(f"ImportBatch {batch_id} not found")

    batch.status = "processing"
    await db.flush()

    missing_req = [f for f in REQUIRED_FIELDS if not column_mapping.get(f)]
    if missing_req:
        batch.status = "failed"
        batch.error_report = [{"row": 0, "error": f"Missing required mappings: {', '.join(missing_req)}"}]
        batch.completed_at = datetime.now(timezone.utc)
        await db.commit()
        return batch

    reader = csv.DictReader(io.StringIO(raw_csv_text))
    rows = list(reader)
    batch.total_rows = len(rows)

    # Preload existing campaigns for this org by (name.lower(), platform.lower())
    existing_campaigns = (
        await db.scalars(select(Campaign).where(Campaign.organization_id == batch.organization_id))
    ).all()
    camp_map: dict[tuple[str, str], Campaign] = {
        (c.name.strip().lower(), c.platform.strip().lower()): c for c in existing_campaigns
    }

    success_rows = 0
    failed_rows = 0
    errors: list[dict[str, Any]] = []

    for row_idx, raw_row in enumerate(rows, start=1):
        try:
            camp_name = (raw_row.get(column_mapping["campaign_name"], "") or "").strip()
            plat_col = column_mapping.get("platform")
            platform = (raw_row.get(plat_col, "meta_ads") if plat_col else "meta_ads").strip().lower() or "meta_ads"
            date_str = (raw_row.get(column_mapping["date"], "") or "").strip()

            if not camp_name or not date_str:
                raise ValueError("campaign_name and date are required")

            metric_date = _parse_date_flexible(date_str)
            impressions = int(float(_parse_number_str(raw_row.get(column_mapping["impressions"], 0))))
            clicks = int(float(_parse_number_str(raw_row.get(column_mapping["clicks"], 0))))
            spend = Decimal(_parse_number_str(raw_row.get(column_mapping["spend"], "0")))

            reach_col = column_mapping.get("reach")
            reach = int(float(_parse_number_str(raw_row.get(reach_col, 0)))) if reach_col else int(impressions * 0.8)

            conv_col = column_mapping.get("conversions")
            conversions = int(float(_parse_number_str(raw_row.get(conv_col, 0)))) if conv_col else 0

            val_col = column_mapping.get("conversion_value")
            conversion_value = Decimal(_parse_number_str(raw_row.get(val_col, "0"))) if val_col else Decimal("0.0000")

            curr_col = column_mapping.get("currency")
            currency = (raw_row.get(curr_col, "USD") or "USD").strip().upper()[:10] if curr_col else "USD"

            if impressions < 0 or clicks < 0 or spend < 0 or conversions < 0:
                raise ValueError("Metrics cannot be negative")

            key = (camp_name.lower(), platform)
            camp = camp_map.get(key)
            if not camp:
                camp = Campaign(
                    organization_id=batch.organization_id,
                    created_by=batch.uploaded_by,
                    name=camp_name,
                    product_or_service=camp_name,
                    platform=platform if platform in {"google", "facebook", "instagram", "google_ads", "meta_ads", "linkedin_ads", "tiktok_ads"} else "other",
                    objective="conversions",
                    total_budget=spend * Decimal("30"),
                    daily_budget=spend,
                    currency=currency,
                    start_date=metric_date,
                    status="active",
                    is_demo=False,
                )
                db.add(camp)
                await db.flush()
                camp_map[key] = camp

            metric = AdMetricDaily(
                organization_id=batch.organization_id,
                campaign_id=camp.id,
                metric_date=metric_date,
                impressions=impressions,
                reach=reach,
                clicks=clicks,
                spend=spend,
                conversions=conversions,
                conversion_value=conversion_value,
                currency=currency,
                is_demo=False,
            )
            async with db.begin_nested():
                db.add(metric)
                await db.flush()
            success_rows += 1
        except IntegrityError:
            failed_rows += 1
            errors.append({"row": row_idx, "error": "Duplicate (campaign, metric_date) rejected"})
        except (ValueError, InvalidOperation, KeyError) as exc:
            failed_rows += 1
            errors.append({"row": row_idx, "error": str(exc)})

    batch.success_rows = success_rows
    batch.failed_rows = failed_rows
    batch.error_report = errors[:100]
    batch.status = "completed" if failed_rows == 0 else ("completed_with_errors" if success_rows > 0 else "failed")
    batch.completed_at = datetime.now(timezone.utc)

    await log_audit_event(
        db,
        action="csv_import_processed",
        resource_type="import_batch",
        organization_id=batch.organization_id,
        user_id=batch.uploaded_by,
        resource_id=str(batch.id),
        details={"total": batch.total_rows, "success": success_rows, "failed": failed_rows},
    )
    await db.commit()
    await db.refresh(batch)
    return batch
