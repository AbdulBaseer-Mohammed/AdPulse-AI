import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import joblib

from app.core.config import get_settings


def save_model_artifact(
    *,
    organization_id: uuid.UUID,
    target_metric: str,
    model_name: str,
    model_obj: Any,
) -> tuple[str, str]:
    settings = get_settings()
    version = datetime.now(timezone.utc).strftime("%Y%m%d%H%M%S")
    org_dir = settings.ml_artifacts_path / str(organization_id)
    org_dir.mkdir(parents=True, exist_ok=True)
    filename = f"{target_metric}_{model_name}_{version}.joblib"
    artifact_path = org_dir / filename
    joblib.dump(model_obj, artifact_path)
    return version, str(artifact_path)


def load_model_artifact(artifact_path: str) -> Any:
    path = Path(artifact_path)
    if not path.exists():
        raise FileNotFoundError(f"Model artifact not found at {artifact_path}")
    return joblib.load(path)
