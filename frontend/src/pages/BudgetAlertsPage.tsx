import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BellRing, CheckCircle2, ShieldAlert, Sparkles, Wallet, XCircle } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useAuth } from "../context/AuthContext";
import { apiFetch } from "../services/api";
import { formatMoney } from "../utils/currency";

interface PacingResponse {
  summary: {
    total_budget: number;
    total_spend: number;
    remaining_budget: number;
    utilization_pct: number;
    overspending_count: number;
    underspending_count: number;
  };
  default_threshold: {
    warning_pct: number;
    critical_pct: number;
  };
  campaigns: Array<{
    campaign_id: string;
    name: string;
    platform: string;
    total_budget: number;
    daily_budget: number;
    actual_spend: number;
    planned_spend: number;
    remaining_budget: number;
    utilization_pct: number;
    pacing_index: number;
    pace_status: string;
    ctr: number;
    cpa: number;
    conversion_rate: number;
    roas: number;
  }>;
}

interface BudgetRecItem {
  id: string;
  campaign_id: string | null;
  campaign_name: string;
  action_type: "increase" | "decrease" | "no_change";
  current_budget: number;
  recommended_budget: number;
  reason: string;
  priority: string;
  status: "pending" | "approved" | "rejected";
  metrics: {
    roas: number;
    cpa: number;
    ctr: number;
    conversion_rate: number;
  };
  reviewed_at?: string | null;
  created_at: string;
}

interface SimulateResult {
  campaign_id: string;
  campaign_name: string;
  current_budget: number;
  proposed_budget: number;
  projected_clicks: number;
  projected_conversions: number;
  projected_revenue: number;
  projected_roas: number;
  insufficient_data: boolean;
  disclaimer: string;
}

export const BudgetAlertsPage: React.FC = () => {
  const { activeOrg } = useAuth();
  const currency = activeOrg?.default_currency || "USD";
  const qc = useQueryClient();

  const [warnPct, setWarnPct] = useState(80);
  const [critPct, setCritPct] = useState(95);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [simCampId, setSimCampId] = useState<string>("");
  const [simBudget, setSimBudget] = useState<number>(300000);

  const pacingQ = useQuery({
    queryKey: ["budget-pacing"],
    queryFn: () => apiFetch<PacingResponse>("/budgets/pacing"),
  });

  const recsQ = useQuery({
    queryKey: ["budget-recommendations"],
    queryFn: () => apiFetch<BudgetRecItem[]>("/budgets/recommendations"),
  });

  const genRecsMut = useMutation({
    mutationFn: () => apiFetch<BudgetRecItem[]>("/budgets/recommendations/generate", { method: "POST" }),
    onSuccess: (items) => {
      setErrorMsg(null);
      setStatusMsg(`Generated ${items.length} budget allocation recommendation(s).`);
      qc.invalidateQueries({ queryKey: ["budget-recommendations"] });
    },
    onError: (err) => setErrorMsg((err as Error).message),
  });

  const reviewMut = useMutation({
    mutationFn: ({ id, decision }: { id: string; decision: "approved" | "rejected" }) =>
      apiFetch(`/budgets/recommendations/${id}/review`, {
        method: "PATCH",
        body: JSON.stringify({ decision, apply_to_internal_tracking: false }),
      }),
    onSuccess: (_, vars) => {
      setStatusMsg(`Recommendation ${vars.decision}.`);
      qc.invalidateQueries({ queryKey: ["budget-recommendations"] });
    },
    onError: (err) => setErrorMsg((err as Error).message),
  });

  const saveThreshMut = useMutation({
    mutationFn: () =>
      apiFetch("/budgets/thresholds", {
        method: "POST",
        body: JSON.stringify({ warning_pct: warnPct, critical_pct: critPct }),
      }),
    onSuccess: () => {
      setErrorMsg(null);
      setStatusMsg("Budget alert thresholds saved.");
      qc.invalidateQueries({ queryKey: ["budget-pacing"] });
    },
    onError: (err) => setErrorMsg((err as Error).message),
  });

  const evalMut = useMutation({
    mutationFn: () => apiFetch<{ alerts_created: number }>("/budgets/evaluate", { method: "POST" }),
    onSuccess: (res) => {
      setStatusMsg(`Evaluated all campaigns: ${res.alerts_created} new budget alert(s) triggered.`);
      qc.invalidateQueries({ queryKey: ["notifications"] });
    },
  });

  const simMut = useMutation({
    mutationFn: () => {
      if (simBudget < 0) throw new Error("Proposed budget cannot be negative.");
      return apiFetch<SimulateResult>("/budgets/simulate", {
        method: "POST",
        body: JSON.stringify({
          campaign_id: simCampId || pacingQ.data?.campaigns[0]?.campaign_id,
          proposed_budget: simBudget,
        }),
      });
    },
    onError: (err) => setErrorMsg((err as Error).message),
  });

  const summary = pacingQ.data?.summary;
  const allRecs = recsQ.data || [];
  const pendingRecs = allRecs.filter((r) => r.status === "pending");
  const historyRecs = allRecs.filter((r) => r.status !== "pending");

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
            Budget Optimization &amp; Pacing
          </h1>
          <p className="text-sm text-slate-500">
            Track spend pacing, generate rule-based reallocation recommendations, and approve changes safely.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => evalMut.mutate()}
            disabled={evalMut.isPending}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <BellRing className="h-4 w-4 text-amber-600" />
            Evaluate Alerts
          </button>
          <button
            onClick={() => genRecsMut.mutate()}
            disabled={genRecsMut.isPending}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            <Sparkles className="h-4 w-4" />
            {genRecsMut.isPending ? "Analyzing..." : "Generate Budget Recommendations"}
          </button>
        </div>
      </div>

      {statusMsg && (
        <div className="rounded-lg border border-indigo-200 bg-indigo-50 px-4 py-2.5 text-xs text-indigo-800">
          {statusMsg}
        </div>
      )}
      {errorMsg && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700">
          {errorMsg}
        </div>
      )}

      {/* Summary Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-semibold uppercase text-slate-500">Total Allocated Budget</p>
          <p className="mt-2 text-2xl font-bold">{formatMoney(summary?.total_budget || 0, currency, 0)}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-semibold uppercase text-slate-500">Amount Spent</p>
          <p className="mt-2 text-2xl font-bold">{formatMoney(summary?.total_spend || 0, currency, 0)}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-semibold uppercase text-slate-500">Remaining Budget</p>
          <p className="mt-2 text-2xl font-bold text-emerald-600">
            {formatMoney(summary?.remaining_budget || 0, currency, 0)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-semibold uppercase text-slate-500">Budget Utilization</p>
          <p className="mt-2 text-2xl font-bold text-indigo-600">
            {(summary?.utilization_pct || 0).toFixed(1)}%
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            {summary?.overspending_count || 0} fast / {summary?.underspending_count || 0} slow
          </p>
        </div>
      </div>

      {/* Charts: Current vs Recommended Budget + Actual vs Planned Spend */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <h2 className="mb-4 flex items-center gap-2 text-sm font-semibold">
            <Wallet className="h-4 w-4 text-indigo-600" />
            Actual vs Planned Spend
          </h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={pacingQ.data?.campaigns || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                <YAxis tick={{ fontSize: 10 }} />
                <Tooltip />
                <Legend />
                <Bar dataKey="planned_spend" name="Planned" fill="#94a3b8" radius={[4, 4, 0, 0]} />
                <Bar dataKey="actual_spend" name="Actual" fill="#4f46e5" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <h2 className="mb-4 text-sm font-semibold">Current vs Recommended Budget</h2>
          {pendingRecs.length === 0 ? (
            <div className="flex h-64 items-center justify-center rounded-lg border border-dashed border-slate-200 text-xs text-slate-500">
              Click &ldquo;Generate Budget Recommendations&rdquo; to visualize proposed allocations.
            </div>
          ) : (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={pendingRecs}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="campaign_name" tick={{ fontSize: 10 }} />
                  <YAxis tick={{ fontSize: 10 }} />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="current_budget" name="Current Budget" fill="#64748b" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="recommended_budget" name="Recommended" fill="#10b981" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Pending Recommendations */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <h2 className="mb-3 text-base font-bold text-slate-900 dark:text-white">
          Pending Budget Recommendations ({pendingRecs.length})
        </h2>
        {pendingRecs.length === 0 ? (
          <p className="text-xs text-slate-500">
            No pending budget recommendations. Click &ldquo;Generate Budget Recommendations&rdquo; above.
          </p>
        ) : (
          <div className="space-y-3">
            {pendingRecs.map((r) => (
              <div
                key={r.id}
                className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 p-4 dark:border-slate-700"
              >
                <div className="max-w-2xl space-y-1">
                  <div className="flex items-center gap-2">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                        r.action_type === "increase"
                          ? "bg-emerald-100 text-emerald-800"
                          : r.action_type === "decrease"
                          ? "bg-red-100 text-red-800"
                          : "bg-slate-100 text-slate-700"
                      }`}
                    >
                      {r.action_type.replace("_", " ")}
                    </span>
                    <span className="text-sm font-bold text-slate-900 dark:text-white">
                      {r.campaign_name}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400">{r.reason}</p>
                  <p className="text-xs font-medium text-slate-800 dark:text-slate-200">
                    Current: <strong>{formatMoney(r.current_budget, currency, 0)}</strong> → Recommended:{" "}
                    <strong className="text-indigo-600">
                      {formatMoney(r.recommended_budget, currency, 0)}
                    </strong>{" "}
                    <span className="ml-2 text-slate-500">
                      (ROAS {r.metrics.roas.toFixed(2)}x • CTR {r.metrics.ctr.toFixed(2)}% • CPA{" "}
                      {formatMoney(r.metrics.cpa, currency, 0)})
                    </span>
                  </p>
                </div>

                <div className="flex gap-2">
                  <button
                    onClick={() => reviewMut.mutate({ id: r.id, decision: "approved" })}
                    disabled={reviewMut.isPending}
                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" /> Approve
                  </button>
                  <button
                    onClick={() => reviewMut.mutate({ id: r.id, decision: "rejected" })}
                    disabled={reviewMut.isPending}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300"
                  >
                    <XCircle className="h-3.5 w-3.5" /> Reject
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Simulator + Alert Thresholds */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 lg:col-span-2">
          <h2 className="mb-1 text-sm font-semibold text-slate-900 dark:text-white">
            Budget Reallocation &amp; Expected Impact Simulator
          </h2>
          <p className="mb-4 text-xs text-slate-500">
            Linear projection using observed historical CPC, CVR, and ROAS.
          </p>
          <div className="flex flex-wrap items-end gap-3">
            <div className="flex-1 min-w-[200px]">
              <label className="mb-1 block text-xs font-medium">Campaign</label>
              <select
                value={simCampId || pacingQ.data?.campaigns[0]?.campaign_id || ""}
                onChange={(e) => setSimCampId(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
              >
                {(pacingQ.data?.campaigns || []).map((c) => (
                  <option key={c.campaign_id} value={c.campaign_id}>
                    {c.name} ({formatMoney(c.total_budget, currency, 0)})
                  </option>
                ))}
              </select>
            </div>
            <div className="w-40">
              <label className="mb-1 block text-xs font-medium">Proposed ({currency})</label>
              <input
                type="number"
                min={0}
                value={simBudget}
                onChange={(e) => setSimBudget(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
            <button
              onClick={() => simMut.mutate()}
              disabled={simMut.isPending || !(pacingQ.data?.campaigns || []).length}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              Simulate Impact
            </button>
          </div>
          {simMut.data && (
            <div className="mt-4 rounded-xl border border-indigo-100 bg-indigo-50/50 p-4 text-xs dark:border-indigo-900 dark:bg-indigo-950/30">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div>
                  <p className="text-slate-500">Projected Clicks</p>
                  <p className="text-base font-bold">{simMut.data.projected_clicks.toLocaleString()}</p>
                </div>
                <div>
                  <p className="text-slate-500">Projected Conv.</p>
                  <p className="text-base font-bold">{simMut.data.projected_conversions.toLocaleString()}</p>
                </div>
                <div>
                  <p className="text-slate-500">Projected Revenue</p>
                  <p className="text-base font-bold text-emerald-700">
                    {formatMoney(simMut.data.projected_revenue, currency, 0)}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500">Observed ROAS</p>
                  <p className="text-base font-bold text-indigo-700">
                    {simMut.data.projected_roas.toFixed(2)}x
                  </p>
                </div>
              </div>
              <p className="mt-2 text-[11px] text-slate-500">{simMut.data.disclaimer}</p>
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold">
            <ShieldAlert className="h-4 w-4 text-amber-600" />
            Alert Thresholds
          </h2>
          <div className="space-y-3 text-xs">
            <div>
              <label className="mb-1 block font-medium">Warning Utilization (%)</label>
              <input
                type="number"
                value={warnPct}
                onChange={(e) => setWarnPct(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="mb-1 block font-medium">Critical Utilization (%)</label>
              <input
                type="number"
                value={critPct}
                onChange={(e) => setCritPct(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
            <button
              onClick={() => saveThreshMut.mutate()}
              disabled={saveThreshMut.isPending}
              className="w-full rounded-lg bg-slate-900 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-indigo-600"
            >
              Save Thresholds
            </button>
          </div>
        </div>
      </div>

      {/* Decision History */}
      {historyRecs.length > 0 && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="border-b border-slate-200 px-5 py-3 dark:border-slate-800">
            <h2 className="text-sm font-semibold">Approved &amp; Rejected Recommendation History</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 uppercase text-slate-500 dark:bg-slate-800/60">
                <tr>
                  <th className="px-4 py-2.5">Campaign</th>
                  <th className="px-4 py-2.5">Action</th>
                  <th className="px-4 py-2.5">Current → Recommended</th>
                  <th className="px-4 py-2.5">Decision</th>
                  <th className="px-4 py-2.5">Reviewed</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {historyRecs.map((h) => (
                  <tr key={h.id}>
                    <td className="px-4 py-2.5 font-semibold">{h.campaign_name}</td>
                    <td className="px-4 py-2.5 uppercase">{h.action_type.replace("_", " ")}</td>
                    <td className="px-4 py-2.5">
                      {formatMoney(h.current_budget, currency, 0)} →{" "}
                      {formatMoney(h.recommended_budget, currency, 0)}
                    </td>
                    <td className="px-4 py-2.5">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                          h.status === "approved"
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-slate-100 text-slate-600"
                        }`}
                      >
                        {h.status}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-slate-400">
                      {h.reviewed_at ? new Date(h.reviewed_at).toLocaleString() : "-"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Pacing Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="border-b border-slate-200 px-5 py-3 dark:border-slate-800">
          <h2 className="text-sm font-semibold">Campaign-Wise Spend &amp; Pacing</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-800/60">
              <tr>
                <th className="px-4 py-3">Campaign</th>
                <th className="px-4 py-3">Budget</th>
                <th className="px-4 py-3">Spent</th>
                <th className="px-4 py-3">Remaining</th>
                <th className="px-4 py-3">Utilization</th>
                <th className="px-4 py-3">ROAS</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {(pacingQ.data?.campaigns || []).map((c) => (
                <tr key={c.campaign_id}>
                  <td className="px-4 py-3 font-semibold">{c.name}</td>
                  <td className="px-4 py-3">{formatMoney(c.total_budget, currency, 0)}</td>
                  <td className="px-4 py-3">{formatMoney(c.actual_spend, currency, 0)}</td>
                  <td className="px-4 py-3">{formatMoney(c.remaining_budget, currency, 0)}</td>
                  <td className="px-4 py-3">{c.utilization_pct.toFixed(1)}%</td>
                  <td className="px-4 py-3 font-bold text-indigo-600">{c.roas.toFixed(2)}x</td>
                  <td className="px-4 py-3">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                        c.pace_status === "critical"
                          ? "bg-red-100 text-red-700"
                          : c.pace_status === "overspending"
                          ? "bg-amber-100 text-amber-700"
                          : c.pace_status === "underspending"
                          ? "bg-blue-100 text-blue-700"
                          : "bg-emerald-100 text-emerald-700"
                      }`}
                    >
                      {c.pace_status.replace("_", " ")}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
