from datetime import date, timedelta
import json

import pandas as pd
import pytest

from app.ml.anomaly.detector import detect_metric_anomalies
from app.ml.audience.clustering import run_audience_clustering
from app.ml.predictions.feature_engineering import build_lag_features
from app.ml.predictions.preprocessing import prepare_daily_dataframe
from app.ml.predictions.train_prediction import chronological_split, train_and_select_best_model


def test_chronological_split_zero_data_leakage():
    rows = []
    start = date(2026, 1, 1)
    for i in range(40):
        rows.append(
            {
                "campaign_id": "camp-1",
                "metric_date": start + timedelta(days=i),
                "impressions": 1000 + i * 10,
                "reach": 800,
                "clicks": 30 + (i % 5),
                "spend": 50.0 + i,
                "conversions": 3 + (i % 3),
                "conversion_value": 300.0 + i * 10,
            }
        )
    df = build_lag_features(prepare_daily_dataframe(rows))
    train_df, val_df = chronological_split(df, val_ratio=0.2)
    assert train_df["metric_date"].max() < val_df["metric_date"].min()

    # Verify lag_1 at first validation row equals last training row's target
    last_train_ctr = float(train_df.iloc[-1]["ctr"])
    first_val_lag1 = float(val_df.iloc[0]["lag_1_ctr"])
    assert abs(last_train_ctr - first_val_lag1) < 1e-6

    res = train_and_select_best_model(df, "ctr")
    assert res["best_model_name"] in {"linear_regression", "random_forest", "hist_gradient_boosting"}
    assert "rmse" in res["best_metrics"]


def test_audience_clustering_and_sensitive_guard():
    bad_csv = b"visit_frequency,purchase_frequency,engagement_score,recency,avg_transaction_value,race\n10,2,80,5,100,x\n" * 10
    with pytest.raises(ValueError, match="Sensitive personal attribute"):
        run_audience_clustering(bad_csv)

    lines = ["visit_frequency,purchase_frequency,engagement_score,recency,avg_transaction_value"]
    for i in range(20):
        if i < 10:
            lines.append(f"{18 + (i % 3)},5,88,4,220")
        else:
            lines.append(f"{2 + (i % 2)},0,22,45,45")
    res = run_audience_clustering("\n".join(lines).encode("utf-8"))
    assert res["row_count"] == 20
    assert len(res["segments"]) >= 2
    assert res["silhouette_score"] > 0.2


def test_isolation_forest_anomaly_detection():
    rows = []
    start = date(2026, 1, 1)
    for i in range(15):
        rows.append(
            {
                "campaign_id": "c1",
                "campaign_name": "Camp 1",
                "metric_date": (start + timedelta(days=i)).isoformat(),
                "impressions": 10000,
                "clicks": 300 if i != 7 else 5,
                "spend": 100.0 if i != 7 else 900.0,
                "conversions": 15 if i != 7 else 0,
            }
        )
    anomalies = detect_metric_anomalies(rows)
    assert len(anomalies) >= 1


@pytest.mark.asyncio
async def test_csv_import_deduplication_and_sparse_forecast(client):
    reg = await client.post(
        "/api/v1/auth/register",
        json={
            "email": "ml_owner@example.com",
            "password": "StrongPassword123!",
            "full_name": "ML Owner",
            "organization_name": "ML Org",
        },
    )
    assert reg.status_code == 201
    headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}

    csv_content = (
        "campaign_name,platform,date,impressions,clicks,spend,conversions,conversion_value\n"
        "Spring Launch,google_ads,2026-03-01,10000,300,150.00,15,600.00\n"
        "Spring Launch,google_ads,2026-03-02,11000,330,165.00,16,640.00\n"
        "Spring Launch,google_ads,2026-03-02,11000,330,165.00,16,640.00\n"
    ).encode("utf-8")

    # Preview
    prev = await client.post(
        "/api/v1/imports/preview",
        headers=headers,
        files={"file": ("metrics.csv", csv_content, "text/csv")},
    )
    assert prev.status_code == 200
    assert prev.json()["total_rows"] == 3

    # Import (duplicate row 3 must be rejected by DB unique constraint)
    mapping = {
        "campaign_name": "campaign_name",
        "platform": "platform",
        "date": "date",
        "impressions": "impressions",
        "clicks": "clicks",
        "spend": "spend",
        "conversions": "conversions",
        "conversion_value": "conversion_value",
    }
    imp = await client.post(
        "/api/v1/imports",
        headers=headers,
        files={"file": ("metrics.csv", csv_content, "text/csv")},
        data={"column_mapping": json.dumps(mapping)},
    )
    assert imp.status_code == 201
    data = imp.json()
    assert data["success_rows"] == 2
    assert data["failed_rows"] == 1

    # Sparse history forecast -> labeled baseline fallback
    fc = await client.post("/api/v1/predictions/forecast", headers=headers, json={})
    assert fc.status_code == 200
    fc_data = fc.json()
    assert fc_data["status"] == "baseline_fallback"
    assert len(fc_data["forecasts"]) == 7
    assert fc_data["forecasts"][0]["is_baseline_fallback"] is True
