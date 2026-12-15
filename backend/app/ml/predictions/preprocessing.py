from typing import Any

import numpy as np
import pandas as pd


def prepare_daily_dataframe(rows: list[dict[str, Any]]) -> pd.DataFrame:
    """Sort chronologically per campaign, fill missing values safely, and compute daily targets."""
    if not rows:
        return pd.DataFrame()

    df = pd.DataFrame(rows)
    df["metric_date"] = pd.to_datetime(df["metric_date"])
    df = df.sort_values(["campaign_id", "metric_date"]).reset_index(drop=True)

    for col in ("impressions", "reach", "clicks", "spend", "conversions", "conversion_value"):
        df[col] = pd.to_numeric(df[col], errors="coerce").fillna(0.0).clip(lower=0.0)

    df["ctr"] = np.where(df["impressions"] > 0, (df["clicks"] / df["impressions"]) * 100.0, 0.0)
    df["roas"] = np.where(df["spend"] > 0, df["conversion_value"] / df["spend"], 0.0)
    return df
