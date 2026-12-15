import uuid
from datetime import date, timedelta
from decimal import Decimal
from typing import Any, Optional

import pandas as pd
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.ml.predictions.feature_engineering import FEATURE_COLUMNS, build_lag_features
from app.ml.predictions.model_registry import load_model_artifact
from app.ml.predictions.preprocessing import prepare_daily_dataframe
from app.ml.predictions.train_prediction import MIN_TRAINING_ROWS, train_organization_models
from app.models.campaigns import AdMetricDaily, Campaign
from app.models.ml import ModelRun, Prediction


async def generate_7day_forecast(
    db: AsyncSession,
    organization_id: uuid.UUID,
    campaign_id: Optional[uuid.UUID] = None,
) -> dict[str, Any]:
    stmt = select(AdMetricDaily).where(AdMetricDaily.organization_id == organization_id)
    if campaign_id:
        stmt = stmt.where(AdMetricDaily.campaign_id == campaign_id)
    stmt = stmt.order_by(AdMetricDaily.metric_date.asc())
    rows = (await db.scalars(stmt)).all()

    if not rows:
        return {
            "status": "insufficient_data",
            "message": "No historical daily metrics found. Import CSV or seed demo data first.",
            "forecasts": [],
        }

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
    last_date: date = prep_df["metric_date"].max().date()

    # Check if we have trained models; if enough data and no active models, train now
    active_runs = (
        await db.scalars(
            select(ModelRun).where(
                ModelRun.organization_id == organization_id,
                ModelRun.is_active.is_(True),
            )
        )
    ).all()
    run_by_target = {r.target_metric: r for r in active_runs}

    is_sparse = len(prep_df) < MIN_TRAINING_ROWS
    if not is_sparse and "ctr" not in run_by_target:
        await train_organization_models(db, organization_id)
        active_runs = (
            await db.scalars(
                select(ModelRun).where(
                    ModelRun.organization_id == organization_id,
                    ModelRun.is_active.is_(True),
                )
            )
        ).all()
        run_by_target = {r.target_metric: r for r in active_runs}

    # Clear old forecasts for this scope so forecasts stay fresh and separated from historicals
    del_stmt = delete(Prediction).where(Prediction.organization_id == organization_id)
    if campaign_id:
        del_stmt = del_stmt.where(Prediction.campaign_id == campaign_id)
    else:
        del_stmt = del_stmt.where(Prediction.campaign_id.is_(None))
    await db.execute(del_stmt)

    forecasts_out: list[dict[str, Any]] = []
    target_camp_id = campaign_id

    if is_sparse or not run_by_target:
        # Labeled baseline estimate (moving average of available history)
        recent = prep_df.tail(7)
        base_ctr = round(float(recent["ctr"].mean()), 4)
        base_conv = round(float(recent["conversions"].mean()), 2)
        base_roas = round(float(recent["roas"].mean()), 4) if float(recent["spend"].sum()) > 0 else 0.0
        note = (
            f"Labeled baseline estimate (7-day moving average): insufficient history ({len(prep_df)} rows < {MIN_TRAINING_ROWS} minimum) for ML model training."
        )

        for d_off in range(1, 8):
            f_date = last_date + timedelta(days=d_off)
            pred_row = Prediction(
                organization_id=organization_id,
                campaign_id=target_camp_id,
                model_run_id=None,
                forecast_date=f_date,
                predicted_ctr=base_ctr,
                predicted_conversions=base_conv,
                predicted_roas=Decimal(str(base_roas)),
                confidence_note=note,
                is_baseline_fallback=True,
            )
            db.add(pred_row)
            forecasts_out.append(
                {
                    "forecast_date": f_date.isoformat(),
                    "predicted_ctr": base_ctr,
                    "predicted_conversions": base_conv,
                    "predicted_roas": base_roas,
                    "is_baseline_fallback": True,
                    "confidence_note": note,
                }
            )
        await db.commit()
        return {
            "status": "baseline_fallback",
            "message": note,
            "forecasts": forecasts_out,
        }

    # Autoregressive 7-day forecast using trained best models
    ctr_model = load_model_artifact(run_by_target["ctr"].artifact_path) if "ctr" in run_by_target else None
    conv_model = (
        load_model_artifact(run_by_target["conversions"].artifact_path)
        if "conversions" in run_by_target
        else None
    )
    roas_model = load_model_artifact(run_by_target["roas"].artifact_path) if "roas" in run_by_target else None

    # Aggregate daily history across selected scope for rolling autoregressive step
    agg_df = (
        prep_df.groupby("metric_date", as_index=False)
        .agg(
            impressions=("impressions", "sum"),
            reach=("reach", "sum"),
            clicks=("clicks", "sum"),
            spend=("spend", "sum"),
            conversions=("conversions", "sum"),
            conversion_value=("conversion_value", "sum"),
        )
        .sort_values("metric_date")
    )
    agg_df["campaign_id"] = str(target_camp_id or "org_aggregate")
    agg_df["ctr"] = (agg_df["clicks"] / agg_df["impressions"].replace(0, 1)) * 100.0
    agg_df["roas"] = agg_df["conversion_value"] / agg_df["spend"].replace(0, 1)

    avg_spend = float(agg_df.tail(7)["spend"].mean())
    avg_impr = float(agg_df.tail(7)["impressions"].mean())

    ctr_run = run_by_target.get("ctr")
    note = (
        f"ML Forecast ({ctr_run.model_name if ctr_run else 'ensemble'}, "
        f"val RMSE={ctr_run.metrics.get('rmse', 'N/A') if ctr_run else 'N/A'}). "
        "Separated from historical actuals."
    )

    sim_df = agg_df.copy()
    for d_off in range(1, 8):
        f_date = last_date + timedelta(days=d_off)
        next_row = {
            "campaign_id": str(target_camp_id or "org_aggregate"),
            "metric_date": pd.Timestamp(f_date),
            "impressions": avg_impr,
            "reach": avg_impr * 0.8,
            "clicks": 0.0,
            "spend": avg_spend,
            "conversions": 0.0,
            "conversion_value": 0.0,
            "ctr": 0.0,
            "roas": 0.0,
        }
        sim_df = pd.concat([sim_df, pd.DataFrame([next_row])], ignore_index=True)
        feat_sim = build_lag_features(sim_df)
        X_next = feat_sim.iloc[[-1]][FEATURE_COLUMNS]

        p_ctr = max(0.0, round(float(ctr_model.predict(X_next)[0]), 4)) if ctr_model else 0.0
        p_conv = max(0.0, round(float(conv_model.predict(X_next)[0]), 2)) if conv_model else 0.0
        p_roas = max(0.0, round(float(roas_model.predict(X_next)[0]), 4)) if roas_model else 0.0

        sim_df.loc[sim_df.index[-1], "ctr"] = p_ctr
        sim_df.loc[sim_df.index[-1], "conversions"] = p_conv
        sim_df.loc[sim_df.index[-1], "roas"] = p_roas

        pred_row = Prediction(
            organization_id=organization_id,
            campaign_id=target_camp_id,
            model_run_id=ctr_run.id if ctr_run else None,
            forecast_date=f_date,
            predicted_ctr=p_ctr,
            predicted_conversions=p_conv,
            predicted_roas=Decimal(str(p_roas)),
            confidence_note=note,
            is_baseline_fallback=False,
        )
        db.add(pred_row)
        forecasts_out.append(
            {
                "forecast_date": f_date.isoformat(),
                "predicted_ctr": p_ctr,
                "predicted_conversions": p_conv,
                "predicted_roas": p_roas,
                "is_baseline_fallback": False,
                "confidence_note": note,
            }
        )

    await db.commit()
    return {
        "status": "forecast_generated",
        "message": note,
        "forecasts": forecasts_out,
    }
