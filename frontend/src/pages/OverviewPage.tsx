import React from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowRight,
  DollarSign,
  Sparkles,
  Target,
  TrendingUp,
  Wallet,
} from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { KPICard } from "../components/KPICard";
import { useAuth } from "../context/AuthContext";
import { useDateRange } from "../context/DateRangeContext";
import { apiFetch } from "../services/api";
import { formatMoney } from "../utils/currency";
import type {
  AnalyticsOverview,
  PlatformComparison,
  Recommendation,
  TrendPoint,
} from "../types/api";

export const OverviewPage: React.FC = () => {
  const { activeOrg, refreshMe } = useAuth();
  const { queryString, preset } = useDateRange();
  const qc = useQueryClient();
  const qs = queryString ? `?${queryString}` : "";
  const currency = activeOrg?.default_currency || "USD";

  const seedMut = useMutation({
    mutationFn: () => apiFetch("/integrations/seed-demo", { method: "POST" }),
    onSuccess: async () => {
      await refreshMe();
      qc.invalidateQueries();
    },
  });

  const overviewQ = useQuery({
    queryKey: ["analytics-overview", preset],
    queryFn: () => apiFetch<AnalyticsOverview>(`/analytics/overview${qs}`),
  });

  const trendsQ = useQuery({
    queryKey: ["analytics-trends", preset],
    queryFn: () =>
      apiFetch<{ granularity: string; points: TrendPoint[] }>(
        `/analytics/trends?granularity=${preset === "7d" || preset === "30d" ? "daily" : "monthly"}${queryString ? `&${queryString}` : ""}`
      ),
  });

  const platformsQ = useQuery({
    queryKey: ["analytics-platforms", preset],
    queryFn: () =>
      apiFetch<{ platforms: PlatformComparison[] }>(`/analytics/platforms${qs}`),
  });

  const recsQ = useQuery({
    queryKey: ["optimization-recommendations"],
    queryFn: () => apiFetch<Recommendation[]>("/optimization/recommendations"),
  });

  if (overviewQ.isLoading) {
    return (
      <div className="space-y-6">
        <div className="h-8 w-56 animate-pulse rounded-lg bg-slate-200 dark:bg-slate-800" />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-32 animate-pulse rounded-xl bg-white shadow-sm dark:bg-slate-900" />
          ))}
        </div>
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="h-80 animate-pulse rounded-xl bg-white dark:bg-slate-900" />
          <div className="h-80 animate-pulse rounded-xl bg-white dark:bg-slate-900" />
        </div>
      </div>
    );
  }

  if (overviewQ.isError) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-5 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
        Failed to load dashboard overview: {(overviewQ.error as Error).message}
      </div>
    );
  }

  const data = overviewQ.data!;
  const { kpis, deltas, budget_summary, conversion_funnel = [] } = data;
  const pendingRecs = (recsQ.data || []).filter((r) => r.status === "pending").slice(0, 3);
  const allTableCampaigns = [
    ...data.top_campaigns,
    ...data.underperforming_campaigns.filter(
      (u) => !data.top_campaigns.some((t) => t.campaign_id === u.campaign_id)
    ),
  ].slice(0, 6);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Executive Overview
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Aggregate-sum marketing KPIs compared against the prior period.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {kpis.has_demo_data && (
            <span className="rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1 text-[11px] font-semibold uppercase tracking-wide text-indigo-700 dark:border-indigo-900 dark:bg-indigo-950/60 dark:text-indigo-300">
              DEMO DATA
            </span>
          )}
          {kpis.has_imported_data && (
            <span className="rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-[11px] font-semibold uppercase tracking-wide text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-300">
              IMPORTED DATA
            </span>
          )}
        </div>
      </div>

      {/* Empty Workspace Banner */}
      {kpis.impressions === 0 && kpis.spend === 0 && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-indigo-200 bg-indigo-50/80 p-4 dark:border-indigo-900 dark:bg-indigo-950/40">
          <div>
            <p className="text-sm font-bold text-indigo-950 dark:text-white">
              This workspace has no campaign metrics yet
            </p>
            <p className="text-xs text-indigo-800 dark:text-indigo-300">
              Load the 90-day <strong>UrbanStep Shoes (INR)</strong> e-commerce demo dataset or import your own CSV in Integrations.
            </p>
          </div>
          <button
            onClick={() => seedMut.mutate()}
            disabled={seedMut.isPending}
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            <Sparkles className="h-3.5 w-3.5" />
            {seedMut.isPending ? "Loading Demo Data..." : "Load UrbanStep Shoes Demo Data"}
          </button>
        </div>
      )}

      {/* Top 4 KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KPICard
          title="Total Ad Spend"
          value={formatMoney(kpis.spend, currency, 0)}
          deltaPct={deltas?.spend_pct}
          invertDeltaColor
          subtitle={`CPC ${formatMoney(kpis.cpc, currency, 2)}`}
          icon={Wallet}
          accent="slate"
        />
        <KPICard
          title="Attributed Revenue"
          value={formatMoney(kpis.conversion_value, currency, 0)}
          deltaPct={deltas?.conversion_value_pct}
          subtitle={`CTR ${kpis.ctr.toFixed(2)}%`}
          icon={DollarSign}
          accent="emerald"
        />
        <KPICard
          title="Blended ROAS"
          value={`${kpis.roas.toFixed(2)}x`}
          deltaPct={deltas?.roas_pct}
          subtitle={`CPM ${formatMoney(kpis.cpm, currency, 2)}`}
          icon={TrendingUp}
          accent="indigo"
        />
        <KPICard
          title="Conversions"
          value={kpis.conversions.toLocaleString()}
          deltaPct={deltas?.conversions_pct}
          subtitle={`CPA ${formatMoney(kpis.cpa, currency, 2)}`}
          icon={Target}
          accent="amber"
        />
      </div>

      {/* Efficiency Metrics Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          { label: "CTR (Click-Through Rate)", val: `${kpis.ctr.toFixed(2)}%` },
          { label: "CPC (Cost Per Click)", val: formatMoney(kpis.cpc, currency, 2) },
          { label: "CPM (Cost Per 1k Impr.)", val: formatMoney(kpis.cpm, currency, 2) },
          { label: "CPA (Cost Per Acquisition)", val: formatMoney(kpis.cpa, currency, 2) },
        ].map((item) => (
          <div
            key={item.label}
            className="rounded-lg border border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900"
          >
            <p className="text-[11px] font-medium text-slate-500">{item.label}</p>
            <p className="mt-1 text-base font-bold text-slate-900 dark:text-white">{item.val}</p>
          </div>
        ))}
      </div>

      {/* Spend vs Revenue + Channel Performance */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 lg:col-span-2">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Spend vs Revenue Trend
              </h2>
              <p className="text-xs text-slate-500">
                Aggregated across active channels ({preset.toUpperCase()})
              </p>
            </div>
            <Link
              to="/analytics"
              className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
            >
              Deep Dive <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          <div className="h-72">
            {(trendsQ.data?.points || []).length === 0 ? (
              <div className="flex h-full items-center justify-center rounded-lg border border-dashed border-slate-200 text-xs text-slate-500 dark:border-slate-700">
                No daily or monthly trend data for this date range yet.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={trendsQ.data?.points || []}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="period" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Legend />
                  <Area
                    type="monotone"
                    dataKey="conversion_value"
                    name={`Revenue (${currency})`}
                    stroke="#4f46e5"
                    fill="#e0e7ff"
                    strokeWidth={2}
                  />
                  <Area
                    type="monotone"
                    dataKey="spend"
                    name={`Spend (${currency})`}
                    stroke="#0f172a"
                    fill="#e2e8f0"
                    strokeWidth={2}
                  />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* Budget Utilization & Funnel */}
        <div className="flex flex-col gap-6">
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Budget Utilization
              </h2>
              <Link
                to="/budget-alerts"
                className="text-xs font-semibold text-indigo-600 hover:underline"
              >
                Manage
              </Link>
            </div>
            <p className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">
              {budget_summary ? `${budget_summary.utilization_pct.toFixed(1)}%` : "0.0%"}
            </p>
            <p className="text-xs text-slate-500">
              {formatMoney(budget_summary?.total_spend || 0, currency, 0)} spent of{" "}
              {formatMoney(budget_summary?.total_budget || 0, currency, 0)} allocated
            </p>
            <div className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
              <div
                className={`h-full rounded-full ${
                  (budget_summary?.utilization_pct || 0) >= 95
                    ? "bg-red-500"
                    : (budget_summary?.utilization_pct || 0) >= 80
                    ? "bg-amber-500"
                    : "bg-indigo-600"
                }`}
                style={{ width: `${Math.min(100, budget_summary?.utilization_pct || 0)}%` }}
              />
            </div>
          </div>

          <div className="flex-1 rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <h2 className="mb-3 text-sm font-semibold text-slate-900 dark:text-white">
              Conversion Funnel
            </h2>
            <div className="space-y-3">
              {conversion_funnel.map((stage, idx) => (
                <div key={stage.stage}>
                  <div className="mb-1 flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-700 dark:text-slate-300">
                      {stage.stage}
                    </span>
                    <span className="font-semibold text-slate-900 dark:text-white">
                      {stage.value.toLocaleString()}{" "}
                      {idx > 0 && (
                        <span className="text-[11px] font-normal text-slate-500">
                          ({stage.rate_from_previous.toFixed(2)}%)
                        </span>
                      )}
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                    <div
                      className="h-full rounded-full bg-indigo-600"
                      style={{
                        width: `${idx === 0 ? 100 : idx === 1 ? Math.max(8, stage.rate_from_previous * 10) : Math.max(4, stage.rate_from_previous * 6)}%`,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Channel Breakdown + AI Insights */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <h2 className="mb-4 text-sm font-semibold text-slate-900 dark:text-white">
            Channel Performance Breakdown
          </h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={platformsQ.data?.platforms || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="platform" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend />
                <Bar dataKey="spend" name="Spend ($)" fill="#334155" radius={[4, 4, 0, 0]} />
                <Bar
                  dataKey="conversion_value"
                  name="Revenue ($)"
                  fill="#4f46e5"
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
              <Sparkles className="h-4 w-4 text-indigo-600" />
              AI Insights &amp; Alerts
            </h2>
            <Link to="/copilot" className="text-xs font-semibold text-indigo-600 hover:underline">
              Open Copilot
            </Link>
          </div>
          {pendingRecs.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-200 p-6 text-center text-xs text-slate-500 dark:border-slate-700">
              No pending AI recommendations. Run Hybrid Analysis inside AI Copilot to scan campaigns.
            </div>
          ) : (
            <div className="space-y-3">
              {pendingRecs.map((r) => (
                <div
                  key={r.id}
                  className="rounded-lg border border-amber-100 bg-amber-50/50 p-3 text-xs dark:border-amber-900/50 dark:bg-amber-950/20"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-white">
                      <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
                      {r.problem}
                    </span>
                    <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold uppercase text-amber-800">
                      {r.priority}
                    </span>
                  </div>
                  <p className="mt-1 text-slate-600 dark:text-slate-400">{r.suggested_action}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Campaign Performance Table + Recent Activity */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900 lg:col-span-2">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Campaign Performance
            </h2>
            <Link to="/campaigns" className="text-xs font-semibold text-indigo-600 hover:underline">
              View All
            </Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 uppercase text-slate-500 dark:bg-slate-800/60">
                <tr>
                  <th className="px-4 py-2.5">Campaign</th>
                  <th className="px-4 py-2.5">Channel</th>
                  <th className="px-4 py-2.5">Spend</th>
                  <th className="px-4 py-2.5">CTR</th>
                  <th className="px-4 py-2.5">Conv.</th>
                  <th className="px-4 py-2.5 text-right">ROAS</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {allTableCampaigns.map((c) => (
                  <tr key={c.campaign_id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-2.5 font-semibold">
                      <Link
                        to={`/campaigns/${c.campaign_id}`}
                        className="text-slate-900 hover:text-indigo-600 dark:text-white"
                      >
                        {c.name}
                      </Link>
                    </td>
                    <td className="px-4 py-2.5 uppercase text-slate-500">
                      {c.platform.replace("_", " ")}
                    </td>
                    <td className="px-4 py-2.5">{formatMoney(c.spend, currency, 0)}</td>
                    <td className="px-4 py-2.5">{c.ctr.toFixed(2)}%</td>
                    <td className="px-4 py-2.5">{c.conversions}</td>
                    <td className="px-4 py-2.5 text-right font-bold text-indigo-600 dark:text-indigo-400">
                      {c.roas.toFixed(2)}x
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <h2 className="mb-3 text-sm font-semibold text-slate-900 dark:text-white">
            Recent Activity
          </h2>
          <div className="space-y-2.5">
            {data.recent_activity.length === 0 ? (
              <p className="text-xs text-slate-500">No recent audit events.</p>
            ) : (
              data.recent_activity.map((a) => (
                <div
                  key={a.id}
                  className="flex items-center justify-between border-b border-slate-100 pb-2 text-xs last:border-0 dark:border-slate-800"
                >
                  <span className="font-medium capitalize text-slate-700 dark:text-slate-300">
                    {a.action.replace(/_/g, " ")}
                  </span>
                  <span className="text-[11px] text-slate-400">
                    {new Date(a.created_at).toLocaleDateString()}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
