import uuid
from typing import Any

import pandas as pd
from sklearn.ensemble import HistGradientBoostingRegressor, RandomForestRegressor
from sklearn.linear_model import LinearRegression
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.ml.predictions.evaluation import compute_regression_metrics
from app.ml.predictions.feature_engineering import FEATURE_COLUMNS, build_lag_features
from app.ml.predictions.model_registry import save_model_artifact
from app.ml.predictions.preprocessing import prepare_daily_dataframe
from app.models.campaigns import AdMetricDaily
from app.models.ml import ModelRun

MIN_TRAINING_ROWS = 21  # Minimum chronological observations for train/val split


def chronological_split(df: pd.DataFrame, val_ratio: float = 0.2) -> tuple[pd.DataFrame, pd.DataFrame]:
    """Split strictly by metric_date order to guarantee zero future data leakage."""
    ordered = df.sort_values("metric_date").reset_index(drop=True)
    split_idx = max(1, int(len(ordered) * (1.0 - val_ratio)))
    if split_idx >= len(ordered):
        split_idx = len(ordered) - 1
    train_df = ordered.iloc[:split_idx].copy()
    val_df = ordered.iloc[split_idx:].copy()
    return train_df, val_df


def train_and_select_best_model(df: pd.DataFrame, target_col: str) -> dict[str, Any]:
    """Compare LinearRegression, RandomForestRegressor, and HistGradientBoostingRegressor chronologically."""
    # Drop the very first row per campaign where lag_1 is unobserved if enough data exists
    train_df, val_df = chronological_split(df, val_ratio=0.2)

    X_train = train_df[FEATURE_COLUMNS]
    y_train = train_df[target_col].astype(float)
    X_val = val_df[FEATURE_COLUMNS]
    y_val = val_df[target_col].astype(float)

    candidates = {
        "linear_regression": LinearRegression(),
        "random_forest": RandomForestRegressor(n_estimators=80, max_depth=8, random_state=42),
        "hist_gradient_boosting": HistGradientBoostingRegressor(max_iter=100, max_depth=6, random_state=42),
    }

    leaderboard: list[dict[str, Any]] = []
    best_name = ""
    best_model = None
    best_metrics: dict[str, float] = {}
    best_rmse = float("inf")

    for name, estimator in candidates.items():
        estimator.fit(X_train, y_train)
        preds = estimator.predict(X_val)
        metrics = compute_regression_metrics(y_val, preds)
        leaderboard.append({"model_name": name, **metrics})
        if metrics["rmse"] < best_rmse:
            best_rmse = metrics["rmse"]
            best_name = name
            best_model = estimator
            best_metrics = metrics

    return {
        "best_model_name": best_name,
        "best_model": best_model,
        "best_metrics": best_metrics,
        "leaderboard": leaderboard,
        "train_rows": len(train_df),
        "val_rows": len(val_df),
        "train_end_date": str(train_df["metric_date"].max().date()),
        "val_start_date": str(val_df["metric_date"].min().date()),
    }


async def train_organization_models(db: AsyncSession, organization_id: uuid.UUID) -> dict[str, Any]:
    rows = (
        await db.scalars(
            select(AdMetricDaily)
            .where(AdMetricDaily.organization_id == organization_id)
            .order_by(AdMetricDaily.metric_date.asc())
        )
    ).all()

    raw_dicts = [
        {
            "campaign_id": str(r.campaign_id),
            "metric_date": r.metric_date,
            "impressions": r.impressions,
            "reach": r.reach,
            "clicks": r.clicks,
            "spend": float(r.spend),
            "conversions": r.conversions,
            "conversion_value": float(r.conversion_value),
        }
        for r in rows
    ]

    prep_df = prepare_daily_dataframe(raw_dicts)
    if len(prep_df) < MIN_TRAINING_ROWS:
        return {
            "status": "insufficient_data",
            "message": f"Need at least {MIN_TRAINING_ROWS} daily metric rows for chronological ML training; found {len(prep_df)}.",
            "trained_models": [],
        }

    feat_df = build_lag_features(prep_df)
    targets = ["ctr", "conversions"]
    if float(feat_df["conversion_value"].sum()) > 0 and float(feat_df["spend"].sum()) > 0:
        targets.append("roas")

    trained_summaries: list[dict[str, Any]] = []
    for target in targets:
        res = train_and_select_best_model(feat_df, target)
        version, artifact_path = save_model_artifact(
            organization_id=organization_id,
            target_metric=target,
            model_name=res["best_model_name"],
            model_obj=res["best_model"],
        )

        # Deactivate previous active runs for this org + target
        await db.execute(
            update(ModelRun)
            .where(
                ModelRun.organization_id == organization_id,
                ModelRun.target_metric == target,
                ModelRun.is_active.is_(True),
            )
            .values(is_active=False)
        )

        run = ModelRun(
            organization_id=organization_id,
            model_name=res["best_model_name"],
            target_metric=target,
            version=version,
            metrics={
                **res["best_metrics"],
                "leaderboard": res["leaderboard"],
                "train_rows": res["train_rows"],
                "val_rows": res["val_rows"],
            },
            artifact_path=artifact_path,
            is_active=True,
        )
        db.add(run)
        await db.flush()
        trained_summaries.append(
            {
                "id": str(run.id),
                "target_metric": target,
                "model_name": run.model_name,
                "version": run.version,
                "metrics": run.metrics,
            }
        )

    await db.commit()
    return {
        "status": "trained",
        "message": f"Trained {len(trained_summaries)} chronological models.",
        "trained_models": trained_summaries,
    }
