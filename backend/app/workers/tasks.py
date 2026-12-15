import asyncio
import uuid

from app.core.database import open_db_session
from app.services.csv_import import process_csv_import
from app.workers.celery_app import celery_app


@celery_app.task(name="process_csv_import_task")
def process_csv_import_task(batch_id: str, raw_csv_text: str, column_mapping: dict) -> dict:
    async def _run() -> dict:
        async with open_db_session() as db:
            batch = await process_csv_import(
                db,
                batch_id=uuid.UUID(batch_id),
                raw_csv_text=raw_csv_text,
                column_mapping=column_mapping,
            )
            return {
                "batch_id": str(batch.id),
                "status": batch.status,
                "success_rows": batch.success_rows,
                "failed_rows": batch.failed_rows,
            }

    return asyncio.run(_run())
