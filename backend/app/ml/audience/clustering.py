import io
from typing import Any

import numpy as np
import pandas as pd
from sklearn.cluster import KMeans
from sklearn.impute import SimpleImputer
from sklearn.metrics import silhouette_score
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

SENSITIVE_ATTRIBUTE_TOKENS = {
    "race",
    "ethnicity",
    "religion",
    "gender",
    "sex",
    "sexual_orientation",
    "ssn",
    "national_id",
    "passport",
    "health",
    "medical",
    "diagnosis",
    "political",
    "disability",
}

BASE_BEHAVIORAL_FEATURES = [
    "visit_frequency",
    "purchase_frequency",
    "engagement_score",
    "recency",
    "avg_transaction_value",
]


def validate_non_sensitive_columns(columns: list[str]) -> None:
    lowered = {c.lower().strip() for c in columns}
    for col in lowered:
        for token in SENSITIVE_ATTRIBUTE_TOKENS:
            if token in col:
                raise ValueError(
                    f"Sensitive personal attribute '{col}' is prohibited in Audience Intelligence."
                )


def get_segment_recommendation(label: str) -> str:
    lowered = label.lower()
    if "loyalist" in lowered or "high-value" in lowered:
        return "Launch VIP early-access drops, referral incentives, and lookalike audiences seeded from this cohort."
    if "browser" in lowered or "high-intent" in lowered:
        return "Serve dynamic product retargeting ads highlighting social proof and a risk-free 30-day trial/return guarantee."
    if "dormant" in lowered or "at-risk" in lowered:
        return "Trigger a win-back sequence with a time-limited offer or new-season product announcement; cap frequency to control CPA."
    return "Test bundle upsells and mid-funnel educational creatives to lift repeat purchase frequency."


def cluster_campaign_behavior_rows(rows: list[dict[str, Any]], max_k: int = 4) -> dict[str, Any]:
    """Run K-Means on non-sensitive aggregated campaign behavioral metrics."""
    if len(rows) < 6:
        raise ValueError(
            f"Insufficient campaign behavioral data for K-Means clustering (found {len(rows)} rows; need at least 6)."
        )

    df = pd.DataFrame(rows)
    feature_cols = ["impressions", "clicks", "ctr", "conversion_rate", "avg_order_value"]
    work = df[feature_cols].copy()
    for col in feature_cols:
        work[col] = pd.to_numeric(work[col], errors="coerce")

    imputer = SimpleImputer(strategy="median")
    imputed = pd.DataFrame(imputer.fit_transform(work), columns=feature_cols)
    X_scaled = StandardScaler().fit_transform(imputed)

    upper_k = min(max_k, len(imputed) - 1)
    best_k = 2
    best_score = -1.0
    best_labels = None
    for k in range(2, max(3, upper_k + 1)):
        if k >= len(imputed):
            break
        km = KMeans(n_clusters=k, n_init=10, random_state=42)
        labels = km.fit_predict(X_scaled)
        if len(set(labels)) < 2:
            continue
        score = float(silhouette_score(X_scaled, labels))
        if score > best_score:
            best_score = score
            best_k = k
            best_labels = labels

    if best_labels is None:
        best_labels = KMeans(n_clusters=2, n_init=10, random_state=42).fit_predict(X_scaled)
        best_score = 0.0

    imputed["cluster"] = best_labels
    eng_med = float(imputed["ctr"].median())
    cvr_med = float(imputed["conversion_rate"].median())

    segments: list[dict[str, Any]] = []
    for c_idx in sorted(imputed["cluster"].unique()):
        sub = imputed[imputed["cluster"] == c_idx]
        avg_ctr = float(sub["ctr"].mean())
        avg_cvr = float(sub["conversion_rate"].mean())
        avg_aov = float(sub["avg_order_value"].mean())

        if avg_ctr >= eng_med and avg_cvr >= cvr_med:
            label = f"High-Value Converters (Cluster {c_idx + 1})"
        elif avg_ctr >= eng_med and avg_cvr < cvr_med:
            label = f"High-Intent Browsers (Cluster {c_idx + 1})"
        elif avg_ctr < eng_med and avg_cvr < cvr_med:
            label = f"Low-Engagement / At-Risk (Cluster {c_idx + 1})"
        else:
            label = f"Steady Mid-Funnel Buyers (Cluster {c_idx + 1})"

        segments.append(
            {
                "cluster_index": int(c_idx),
                "label": label,
                "size": int(len(sub)),
                "profile_summary": (
                    f"{len(sub)} campaign-days | Avg CTR: {avg_ctr:.2f}%, "
                    f"CVR: {avg_cvr:.2f}%, Avg Order Value: {avg_aov:,.0f}"
                ),
                "metrics_summary": {
                    "avg_engagement_score": round(min(100.0, avg_ctr * 20.0), 1),
                    "avg_conversion_rate": round(avg_cvr, 2),
                    "avg_ctr": round(avg_ctr, 2),
                    "avg_spend": round(avg_aov, 2),
                    "recommended_action": get_segment_recommendation(label),
                },
            }
        )

    return {
        "row_count": int(len(imputed)),
        "feature_columns": feature_cols,
        "optimal_k": int(best_k),
        "silhouette_score": round(float(best_score), 4),
        "segments": segments,
    }


def run_audience_clustering(raw_csv_bytes: bytes, max_k: int = 5) -> dict[str, Any]:
    text = raw_csv_bytes.decode("utf-8-sig", errors="replace")
    df = pd.read_csv(io.StringIO(text))
    if df.empty or len(df) < 8:
        raise ValueError("Audience dataset must contain at least 8 behavioral rows for clustering.")

    validate_non_sensitive_columns(list(df.columns))

    missing_cols = [c for c in BASE_BEHAVIORAL_FEATURES if c not in df.columns]
    if missing_cols:
        raise ValueError(f"Missing required behavioral columns: {', '.join(missing_cols)}")

    work_df = df[BASE_BEHAVIORAL_FEATURES].copy()
    for col in BASE_BEHAVIORAL_FEATURES:
        work_df[col] = pd.to_numeric(work_df[col], errors="coerce")

    imputer = SimpleImputer(strategy="median")
    imputed = pd.DataFrame(imputer.fit_transform(work_df), columns=BASE_BEHAVIORAL_FEATURES)

    # Feature engineering
    imputed["engagement_per_visit"] = imputed["engagement_score"] / (imputed["visit_frequency"] + 1.0)
    imputed["spend_velocity"] = imputed["purchase_frequency"] * imputed["avg_transaction_value"]

    feature_cols = list(imputed.columns)
    scaler = StandardScaler()
    X_scaled = scaler.fit_transform(imputed)

    upper_k = min(max_k, len(imputed) - 1)
    best_k = 2
    best_score = -1.0
    best_labels = None

    for k in range(2, max(3, upper_k + 1)):
        if k >= len(imputed):
            break
        km = KMeans(n_clusters=k, n_init=10, random_state=42)
        labels = km.fit_predict(X_scaled)
        if len(set(labels)) < 2:
            continue
        score = float(silhouette_score(X_scaled, labels))
        if score > best_score:
            best_score = score
            best_k = k
            best_labels = labels

    if best_labels is None:
        km = KMeans(n_clusters=2, n_init=10, random_state=42)
        best_labels = km.fit_predict(X_scaled)
        best_score = 0.0

    imputed["cluster"] = best_labels
    overall_spend_median = float(imputed["spend_velocity"].median())
    overall_eng_median = float(imputed["engagement_score"].median())
    overall_rec_median = float(imputed["recency"].median())

    segments: list[dict[str, Any]] = []
    for cluster_idx in sorted(imputed["cluster"].unique()):
        sub = imputed[imputed["cluster"] == cluster_idx]
        avg_spend = float(sub["avg_transaction_value"].mean())
        avg_eng = float(sub["engagement_score"].mean())
        avg_rec = float(sub["recency"].mean())
        avg_pf = float(sub["purchase_frequency"].mean())
        avg_vf = float(sub["visit_frequency"].mean())
        spend_vel = float(sub["spend_velocity"].mean())

        if spend_vel >= overall_spend_median and avg_eng >= overall_eng_median:
            label = f"High-Value Loyalists (Cluster {cluster_idx + 1})"
        elif avg_rec > overall_rec_median * 1.25 and avg_eng < overall_eng_median:
            label = f"Dormant / At-Risk (Cluster {cluster_idx + 1})"
        elif avg_vf >= float(imputed["visit_frequency"].median()) and avg_pf < float(imputed["purchase_frequency"].median()):
            label = f"High-Intent Browsers (Cluster {cluster_idx + 1})"
        else:
            label = f"Steady Mid-Funnel Buyers (Cluster {cluster_idx + 1})"

        segments.append(
            {
                "cluster_index": int(cluster_idx),
                "label": label,
                "size": int(len(sub)),
                "profile_summary": (
                    f"{len(sub)} users | Avg visits: {avg_vf:.1f}, purchases: {avg_pf:.1f}, "
                    f"engagement: {avg_eng:.1f}/100, recency: {avg_rec:.1f}d, avg tx: ${avg_spend:.2f}"
                ),
                "metrics_summary": {
                    "avg_visit_frequency": round(avg_vf, 2),
                    "avg_purchase_frequency": round(avg_pf, 2),
                    "avg_engagement_score": round(avg_eng, 2),
                    "avg_conversion_rate": round(min(100.0, (avg_pf / max(1.0, avg_vf)) * 100.0), 2),
                    "avg_recency_days": round(avg_rec, 2),
                    "avg_transaction_value": round(avg_spend, 2),
                    "recommended_action": get_segment_recommendation(label),
                },
            }
        )

    return {
        "row_count": int(len(imputed)),
        "feature_columns": feature_cols,
        "optimal_k": int(best_k),
        "silhouette_score": round(float(best_score), 4),
        "segments": segments,
    }
