import React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Cpu, TrendingUp } from "lucide-react";
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { apiFetch } from "../services/api";
import type { ModelRun, PredictionItem, TrendPoint } from "../types/api";

export const PredictionPage: React.FC = () => {
  const qc = useQueryClient();

  const predsQ = useQuery({
    queryKey: ["predictions"],
    queryFn: () =>
      apiFetch<{ predictions: PredictionItem[]; model_runs: ModelRun[] }>("/predictions"),
  });

  const histQ = useQuery({
    queryKey: ["analytics-trends-daily"],
    queryFn: () =>
      apiFetch<{ granularity: string; points: TrendPoint[] }>(
        "/analytics/trends?granularity=daily"
      ),
  });

  const trainMut = useMutation({
    mutationFn: () => apiFetch<{ status: string; message: string }>("/predictions/train", { method: "POST" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["predictions"] }),
  });

  const forecastMut = useMutation({
    mutationFn: () =>
      apiFetch<{ status: string; message: string }>("/predictions/forecast", {
        method: "POST",
        body: JSON.stringify({}),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["predictions"] }),
  });

  // Combine last 21 historical days + 7 predicted days into clearly separated series
  const historicalSlice = (histQ.data?.points || []).slice(-21).map((p) => ({
    date: p.period,
    historical_ctr: p.ctr,
    predicted_ctr: null as number | null,
    historical_conversions: p.conversions,
    predicted_conversions: null as number | null,
  }));

  const forecastSlice = (predsQ.data?.predictions || []).map((p) => ({
    date: p.forecast_date,
    historical_ctr: null as number | null,
    predicted_ctr: p.predicted_ctr,
    historical_conversions: null as number | null,
    predicted_conversions: p.predicted_conversions,
  }));

  const combinedChartData = [...historicalSlice, ...forecastSlice];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
            7-Day Campaign Performance Prediction
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Chronological train/validation split comparing Linear Regression, Random Forest, and HistGradientBoosting.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => trainMut.mutate()}
            disabled={trainMut.isPending}
            className="flex items-center gap-2 rounded-lg border border-indigo-200 bg-white px-4 py-2 text-sm font-semibold text-indigo-700 hover:bg-indigo-50 dark:border-slate-700 dark:bg-slate-800 dark:text-indigo-300"
          >
            <Cpu className="h-4 w-4" />
            {trainMut.isPending ? "Training..." : "Train ML Models"}
          </button>
          <button
            onClick={() => forecastMut.mutate()}
            disabled={forecastMut.isPending}
            className="flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
          >
            <TrendingUp className="h-4 w-4" />
            {forecastMut.isPending ? "Forecasting..." : "Generate 7-Day Forecast"}
          </button>
        </div>
      </div>

      {(trainMut.data || forecastMut.data) && (
        <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-xs text-blue-800 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-300">
          {forecastMut.data?.message || trainMut.data?.message}
        </div>
      )}

      {/* Historical vs Predicted Chart */}
      <div className="rounded-xl border border-blue-100 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <h2 className="mb-1 text-base font-semibold text-slate-900 dark:text-white">
          Historical Actuals vs. 7-Day Predicted CTR (%)
        </h2>
        <p className="mb-4 text-xs text-slate-500">
          Solid blue line = Historical Actuals | Dashed indigo line = 7-Day ML Forecast
        </p>
        <div className="h-72">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={combinedChartData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="date" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip />
              <Legend />
              <Line
                type="monotone"
                dataKey="historical_ctr"
                name="Historical CTR (%)"
                stroke="#2563eb"
                strokeWidth={2}
                dot={false}
              />
              <Line
                type="monotone"
                dataKey="predicted_ctr"
                name="Predicted CTR (%)"
                stroke="#6366f1"
                strokeWidth={2}
                strokeDasharray="5 5"
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Model Runs Leaderboard */}
      <div className="rounded-xl border border-blue-100 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <h2 className="mb-3 text-base font-semibold text-slate-900 dark:text-white">
          Model Registry & Validation Metrics
        </h2>
        {(predsQ.data?.model_runs || []).length === 0 ? (
          <p className="text-xs text-slate-500">
            No trained models yet. Click "Train ML Models" above.
          </p>
        ) : (
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
              <tr>
                <th className="py-2">Target</th>
                <th className="py-2">Best Algorithm</th>
                <th className="py-2">Version</th>
                <th className="py-2">MAE</th>
                <th className="py-2">RMSE</th>
                <th className="py-2">R²</th>
                <th className="py-2">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {predsQ.data!.model_runs.map((r) => (
                <tr key={r.id}>
                  <td className="py-2 font-semibold uppercase">{r.target_metric}</td>
                  <td className="py-2">{r.model_name}</td>
                  <td className="py-2 text-slate-500">{r.version}</td>
                  <td className="py-2">{String(r.metrics.mae ?? "-")}</td>
                  <td className="py-2">{String(r.metrics.rmse ?? "-")}</td>
                  <td className="py-2">{String(r.metrics.r2 ?? "-")}</td>
                  <td className="py-2">
                    <span
                      className={`rounded-full px-2 py-0.5 font-semibold ${
                        r.is_active
                          ? "bg-emerald-100 text-emerald-700"
                          : "bg-slate-100 text-slate-500"
                      }`}
                    >
                      {r.is_active ? "Active" : "Archived"}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
};
