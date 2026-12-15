from typing import Any

import numpy as np
import pandas as pd
from sklearn.ensemble import IsolationForest
from sklearn.preprocessing import StandardScaler


def detect_metric_anomalies(daily_rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Use Isolation Forest on daily campaign KPIs to flag anomalous spend/CTR/CPC days."""
    if len(daily_rows) < 10:
        return []

    df = pd.DataFrame(daily_rows)
    df["ctr"] = np.where(df["impressions"] > 0, (df["clicks"] / df["impressions"]) * 100.0, 0.0)
    df["cpc"] = np.where(df["clicks"] > 0, df["spend"] / df["clicks"], 0.0)
    df["cvr"] = np.where(df["clicks"] > 0, (df["conversions"] / df["clicks"]) * 100.0, 0.0)

    features = ["spend", "ctr", "cpc", "cvr"]
    X = StandardScaler().fit_transform(df[features].fillna(0.0))
    iso = IsolationForest(contamination=0.1, random_state=42)
    preds = iso.fit_predict(X)
    scores = iso.decision_function(X)

    anomalies: list[dict[str, Any]] = []
    for idx, pred in enumerate(preds):
        if pred == -1:
            row = df.iloc[idx]
            anomalies.append(
                {
                    "campaign_id": str(row.get("campaign_id", "")),
                    "campaign_name": str(row.get("campaign_name", "")),
                    "metric_date": str(row.get("metric_date", "")),
                    "anomaly_score": round(float(scores[idx]), 4),
                    "spend": round(float(row["spend"]), 2),
                    "ctr": round(float(row["ctr"]), 2),
                    "cpc": round(float(row["cpc"]), 2),
                }
            )
    return sorted(anomalies, key=lambda x: x["anomaly_score"])[:5]
