import math
from typing import Iterable

import numpy as np
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score


def compute_regression_metrics(y_true: Iterable[float], y_pred: Iterable[float]) -> dict[str, float]:
    y_t = np.asarray(list(y_true), dtype=float)
    y_p = np.asarray(list(y_pred), dtype=float)
    if len(y_t) == 0:
        return {"mae": 0.0, "rmse": 0.0, "r2": 0.0}

    mae = float(mean_absolute_error(y_t, y_p))
    rmse = float(math.sqrt(mean_squared_error(y_t, y_p)))
    r2 = float(r2_score(y_t, y_p)) if len(y_t) >= 2 and np.std(y_t) > 0 else 0.0
    return {
        "mae": round(mae, 4),
        "rmse": round(rmse, 4),
        "r2": round(r2, 4),
    }
