import math
from typing import Any, Optional

from app.services.analytics import safe_div


def compute_two_proportion_z_test(
    control_clicks: int,
    control_conversions: int,
    variant_clicks: int,
    variant_conversions: int,
    control_name: str = "Control",
    variant_name: str = "Variant B",
) -> dict[str, Any]:
    """Two-sided two-proportion z-test for A/B conversion rate significance.

    Uses math.erfc for exact normal CDF tail probability. Never claims a winner
    unless p < 0.05 AND minimum sample-size thresholds are met.
    """
    sample_size = int(control_clicks + variant_clicks)
    if control_clicks <= 0 or variant_clicks <= 0:
        return {
            "p_value": 1.0,
            "confidence_pct": 0.0,
            "uplift_pct": 0.0,
            "sample_size": sample_size,
            "is_significant": False,
            "is_inconclusive": True,
            "winner_name": None,
            "status_note": "Insufficient data: zero clicks recorded in one or both variants.",
        }

    p1 = min(1.0, control_conversions / control_clicks)
    p2 = min(1.0, variant_conversions / variant_clicks)
    uplift_pct = ((p2 - p1) / p1 * 100.0) if p1 > 0 else 0.0

    # Sample-size guardrail
    if control_clicks < 100 or variant_clicks < 100 or (control_conversions + variant_conversions) < 10:
        return {
            "p_value": 1.0,
            "confidence_pct": 0.0,
            "uplift_pct": round(uplift_pct, 2),
            "sample_size": sample_size,
            "is_significant": False,
            "is_inconclusive": True,
            "winner_name": None,
            "status_note": (
                f"Inconclusive: sample size is too small ({control_clicks} vs {variant_clicks} clicks; "
                f"{control_conversions + variant_conversions} total conversions). Aim for ≥100 clicks per variant "
                "and ≥10 combined conversions before declaring a winner."
            ),
        }

    pooled = (control_conversions + variant_conversions) / (control_clicks + variant_clicks)
    se_sq = pooled * (1.0 - pooled) * (1.0 / control_clicks + 1.0 / variant_clicks)
    if se_sq <= 0:
        return {
            "p_value": 1.0,
            "confidence_pct": 0.0,
            "uplift_pct": round(uplift_pct, 2),
            "sample_size": sample_size,
            "is_significant": False,
            "is_inconclusive": True,
            "winner_name": None,
            "status_note": "Inconclusive: zero variance between control and variant.",
        }

    z = abs(p2 - p1) / math.sqrt(se_sq)
    p_value = math.erfc(z / math.sqrt(2.0))
    confidence_pct = round((1.0 - p_value) * 100.0, 2)
    is_significant = p_value < 0.05

    winner_name: Optional[str] = None
    if is_significant:
        winner_name = variant_name if p2 > p1 else control_name
        direction = "outperforming" if p2 > p1 else "underperforming"
        note = (
            f"Statistically significant ({confidence_pct:.1f}% confidence, p={p_value:.4f}): "
            f"{variant_name} is {direction} {control_name} by {abs(uplift_pct):.1f}%. Winner: {winner_name}."
        )
    else:
        note = (
            f"Inconclusive ({confidence_pct:.1f}% confidence, p={p_value:.4f}): "
            "difference may be due to random chance. Continue collecting data."
        )

    return {
        "p_value": round(p_value, 4),
        "confidence_pct": confidence_pct,
        "uplift_pct": round(uplift_pct, 2),
        "sample_size": sample_size,
        "is_significant": is_significant,
        "is_inconclusive": not is_significant,
        "winner_name": winner_name,
        "status_note": note,
    }


def enrich_variant_metrics(variant_dict: dict[str, Any]) -> dict[str, Any]:
    impr = int(variant_dict["impressions"])
    clicks = int(variant_dict["clicks"])
    conv = int(variant_dict["conversions"])
    spend = float(variant_dict["spend"])
    rev = float(variant_dict["revenue"])
    return {
        **variant_dict,
        "spend": round(spend, 2),
        "revenue": round(rev, 2),
        "ctr": safe_div(clicks, impr, 100.0),
        "cpc": safe_div(spend, clicks),
        "conversion_rate": safe_div(conv, clicks, 100.0),
        "cpa": safe_div(spend, conv),
        "roas": safe_div(rev, spend),
    }
