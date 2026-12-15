import numpy as np
import pandas as pd

FEATURE_COLUMNS = [
    "day_of_week",
    "is_weekend",
    "lag_1_ctr",
    "lag_7_ctr",
    "rolling_7_ctr",
    "lag_1_conversions",
    "rolling_7_conversions",
    "lag_1_spend",
    "rolling_7_spend",
    "lag_1_roas",
    "rolling_7_roas",
]


def build_lag_features(df: pd.DataFrame) -> pd.DataFrame:
    """Create strictly causal (past-only) lag and rolling features per campaign."""
    if df.empty:
        return df

    out = df.copy()
    out["day_of_week"] = out["metric_date"].dt.dayofweek.astype(float)
    out["is_weekend"] = (out["day_of_week"] >= 5).astype(float)

    grouped = out.groupby("campaign_id", group_keys=False)

    # Shift(1) ensures only strictly historical data is used for each row (zero data leakage)
    out["lag_1_ctr"] = grouped["ctr"].shift(1)
    out["lag_7_ctr"] = grouped["ctr"].shift(7)
    out["rolling_7_ctr"] = grouped["ctr"].transform(lambda s: s.shift(1).rolling(7, min_periods=1).mean())

    out["lag_1_conversions"] = grouped["conversions"].shift(1)
    out["rolling_7_conversions"] = grouped["conversions"].transform(
        lambda s: s.shift(1).rolling(7, min_periods=1).mean()
    )

    out["lag_1_spend"] = grouped["spend"].shift(1)
    out["rolling_7_spend"] = grouped["spend"].transform(
        lambda s: s.shift(1).rolling(7, min_periods=1).mean()
    )

    out["lag_1_roas"] = grouped["roas"].shift(1)
    out["rolling_7_roas"] = grouped["roas"].transform(
        lambda s: s.shift(1).rolling(7, min_periods=1).mean()
    )

    # Fill initial lag NaNs with 0 or campaign-causal backfill? Never backfill from future!
    # Forward-fill or 0.0 keeps strict causality.
    for col in FEATURE_COLUMNS:
        out[col] = out[col].replace([np.inf, -np.inf], np.nan).fillna(0.0)

    return out
