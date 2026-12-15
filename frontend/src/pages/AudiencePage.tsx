import React, { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Activity, Cpu, Sparkles, TrendingUp, Upload, UserCheck, Users } from "lucide-react";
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
import { apiFetch } from "../services/api";
import type { Campaign } from "../types/api";

interface AudienceOverviewResponse {
  kpis: {
    total_audience: number;
    active_users: number;
    engagement_rate: number;
    audience_growth_pct: number;
    has_demo_data: boolean;
    has_imported_data: boolean;
  };
  reach_trend: Array<{
    date: string;
    reach: number;
    active_users: number;
    conversions: number;
  }>;
  active_dataset: {
    id: string;
    name: string;
    row_count: number;
    silhouette_score: number | null;
    is_demo: boolean;
    created_at: string;
    segments: Array<{
      id: string;
      cluster_index: number;
      label: string;
      profile_summary: string;
      size: number;
      metrics_summary: Record<string, unknown>;
      recommended_action: string;
    }>;
  } | null;
}

export const AudiencePage: React.FC = () => {
  const qc = useQueryClient();
  const [file, setFile] = useState<File | null>(null);
  const [datasetName, setDatasetName] = useState("Behavioral Audience Upload");
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [campaignId, setCampaignId] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [minEngagement, setMinEngagement] = useState<string>("");
  const [segmentFilter, setSegmentFilter] = useState("");

  const queryStr = useMemo(() => {
    const p = new URLSearchParams();
    if (campaignId) p.set("campaign_id", campaignId);
    if (startDate) p.set("start_date", startDate);
    if (endDate) p.set("end_date", endDate);
    if (minEngagement) p.set("min_engagement", minEngagement);
    if (segmentFilter) p.set("segment_label", segmentFilter);
    return p.toString();
  }, [campaignId, startDate, endDate, minEngagement, segmentFilter]);

  const campaignsQ = useQuery({
    queryKey: ["campaigns-audience-filter"],
    queryFn: () => apiFetch<{ items: Campaign[] }>("/campaigns"),
  });

  const overviewQ = useQuery({
    queryKey: ["audience-overview", queryStr],
    queryFn: () =>
      apiFetch<AudienceOverviewResponse>(`/audience/overview${queryStr ? `?${queryStr}` : ""}`),
  });

  const uploadMut = useMutation({
    mutationFn: async () => {
      if (!file) throw new Error("Select a CSV file first");
      const fd = new FormData();
      fd.append("file", file);
      fd.append("dataset_name", datasetName);
      return apiFetch("/audience/upload", { method: "POST", body: fd });
    },
    onSuccess: () => {
      setError(null);
      setFile(null);
      qc.invalidateQueries({ queryKey: ["audience-overview"] });
    },
    onError: (err) => setError((err as Error).message),
  });

  const clusterCampaignsMut = useMutation({
    mutationFn: () => {
      const qs = campaignId ? `?campaign_id=${campaignId}` : "";
      return apiFetch(`/audience/cluster-campaigns${qs}`, { method: "POST" });
    },
    onSuccess: () => {
      setError(null);
      qc.invalidateQueries({ queryKey: ["audience-overview"] });
    },
    onError: (err) => setError((err as Error).message),
  });

  const kpis = overviewQ.data?.kpis;
  const activeDataset = overviewQ.data?.active_dataset;
  const reachTrend = overviewQ.data?.reach_trend || [];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
              Audience Intelligence
            </h1>
            {kpis?.has_demo_data && (
              <span className="rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-[10px] font-semibold uppercase text-indigo-700 dark:border-indigo-900 dark:bg-indigo-950/60 dark:text-indigo-300">
                DEMO DATA
              </span>
            )}
          </div>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Privacy-conscious K-Means behavioral segmentation, engagement metrics, and segment recommendations.
          </p>
        </div>
        <button
          onClick={() => clusterCampaignsMut.mutate()}
          disabled={clusterCampaignsMut.isPending}
          className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
        >
          <Cpu className="h-4 w-4" />
          {clusterCampaignsMut.isPending ? "Clustering..." : "Cluster Stored Campaign Data"}
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <select
          value={campaignId}
          onChange={(e) => setCampaignId(e.target.value)}
          className="max-w-[230px] rounded-lg border border-slate-200 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
        >
          <option value="">All Campaigns</option>
          {(campaignsQ.data?.items || []).map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <input
          type="date"
          value={startDate}
          onChange={(e) => setStartDate(e.target.value)}
          aria-label="Audience Start Date"
          className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
        />
        <input
          type="date"
          value={endDate}
          onChange={(e) => setEndDate(e.target.value)}
          aria-label="Audience End Date"
          className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
        />
        <input
          type="number"
          min={0}
          max={100}
          value={minEngagement}
          onChange={(e) => setMinEngagement(e.target.value)}
          placeholder="Min Engagement (0-100)"
          className="w-44 rounded-lg border border-slate-200 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
        />
        <input
          value={segmentFilter}
          onChange={(e) => setSegmentFilter(e.target.value)}
          placeholder="Filter segment name..."
          className="flex-1 min-w-[160px] rounded-lg border border-slate-200 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
        />
      </div>

      {/* Overview KPIs */}
      {overviewQ.isLoading ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 animate-pulse rounded-xl bg-white dark:bg-slate-900" />
          ))}
        </div>
      ) : overviewQ.isError ? (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-700">
          Failed to load audience intelligence: {(overviewQ.error as Error).message}
        </div>
      ) : (
        kpis && (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <KPICard
              title="Total Audience (Reach)"
              value={kpis.total_audience.toLocaleString()}
              subtitle="Unique users reached"
              icon={Users}
              accent="indigo"
            />
            <KPICard
              title="Active Users"
              value={kpis.active_users.toLocaleString()}
              subtitle="Clicks + Conversions"
              icon={UserCheck}
              accent="emerald"
            />
            <KPICard
              title="Engagement Rate"
              value={`${kpis.engagement_rate.toFixed(2)}%`}
              subtitle="Clicks / Impressions"
              icon={Activity}
              accent="slate"
            />
            <KPICard
              title="Audience Growth"
              value={`${kpis.audience_growth_pct >= 0 ? "+" : ""}${kpis.audience_growth_pct.toFixed(1)}%`}
              deltaPct={kpis.audience_growth_pct}
              subtitle="vs. prior period"
              icon={TrendingUp}
              accent="amber"
            />
          </div>
        )
      )}

      {/* CSV Upload Box */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <h2 className="mb-2 text-sm font-semibold text-slate-900 dark:text-white">
          Upload Behavioral Audience CSV (K-Means Clustering)
        </h2>
        <p className="mb-3 text-xs text-slate-500">
          Required non-sensitive columns: <code>visit_frequency</code>, <code>purchase_frequency</code>,{" "}
          <code>engagement_score</code>, <code>recency</code>, <code>avg_transaction_value</code>.
        </p>
        <div className="flex flex-wrap items-end gap-4">
          <div className="flex-1 min-w-[200px]">
            <input
              value={datasetName}
              onChange={(e) => setDatasetName(e.target.value)}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
            />
          </div>
          <input
            type="file"
            accept=".csv"
            onChange={(e) => setFile(e.target.files?.[0] || null)}
            className="text-xs text-slate-600 dark:text-slate-300"
          />
          <button
            onClick={() => uploadMut.mutate()}
            disabled={uploadMut.isPending || !file}
            className="flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-indigo-600"
          >
            <Upload className="h-4 w-4" />
            {uploadMut.isPending ? "Clustering..." : "Upload & Cluster CSV"}
          </button>
        </div>
        {error && <p className="mt-2 text-xs text-red-600">{error}</p>}
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <h3 className="mb-3 text-sm font-semibold">Audience Reach &amp; Active Users Trend</h3>
          {reachTrend.length === 0 ? (
            <div className="flex h-56 items-center justify-center rounded-lg border border-dashed border-slate-200 text-xs text-slate-500">
              No reach trend data for selected filters.
            </div>
          ) : (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={reachTrend}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="date" tick={{ fontSize: 10 }} />
                  <YAxis yAxisId="left" tick={{ fontSize: 10 }} />
                  <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 10 }} />
                  <Tooltip />
                  <Legend />
                  <Area yAxisId="left" type="monotone" dataKey="reach" name="Reach" stroke="#4f46e5" fill="#e0e7ff" />
                  <Area yAxisId="right" type="monotone" dataKey="active_users" name="Active Users" stroke="#10b981" fill="#d1fae5" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <h3 className="mb-3 text-sm font-semibold">Segment Size Distribution</h3>
          {!activeDataset || activeDataset.segments.length === 0 ? (
            <div className="flex h-56 items-center justify-center rounded-lg border border-dashed border-slate-200 text-xs text-slate-500">
              No matching audience segments. Click &ldquo;Cluster Stored Campaign Data&rdquo; or upload a CSV.
            </div>
          ) : (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={activeDataset.segments}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="label" tick={{ fontSize: 10 }} />
                  <YAxis tick={{ fontSize: 10 }} />
                  <Tooltip />
                  <Bar dataKey="size" name="Records / Users" fill="#4f46e5" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Segment Cards & Actionable Recommendations */}
      {activeDataset && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                {activeDataset.name}
              </h2>
              <p className="text-xs text-slate-500">
                {activeDataset.row_count} records • Cluster Quality (Silhouette Score):{" "}
                <strong>{activeDataset.silhouette_score?.toFixed(3) ?? "N/A"}</strong>
              </p>
            </div>
            {activeDataset.is_demo && (
              <span className="rounded-full bg-indigo-50 px-3 py-1 text-[11px] font-semibold uppercase text-indigo-700">
                DEMO DATA
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {activeDataset.segments.map((seg) => (
              <div
                key={seg.id}
                className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">{seg.label}</h3>
                  <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
                    {seg.size} records
                  </span>
                </div>
                <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400">
                  {seg.profile_summary}
                </p>

                <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                  <div className="rounded-lg bg-slate-50 p-2 dark:bg-slate-800">
                    <span className="text-slate-500">Engagement:</span>{" "}
                    <strong>
                      {String(
                        seg.metrics_summary.avg_engagement_score ??
                          seg.metrics_summary.engagement ??
                          "N/A"
                      )}
                    </strong>
                  </div>
                  <div className="rounded-lg bg-slate-50 p-2 dark:bg-slate-800">
                    <span className="text-slate-500">Conversion / Spend:</span>{" "}
                    <strong>
                      {seg.metrics_summary.avg_conversion_rate !== undefined
                        ? `${seg.metrics_summary.avg_conversion_rate}% CVR`
                        : String(seg.metrics_summary.avg_spend ?? "N/A")}
                    </strong>
                  </div>
                </div>

                <div className="mt-3 rounded-lg border border-emerald-100 bg-emerald-50/60 p-3 text-xs text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200">
                  <p className="flex items-center gap-1 font-semibold">
                    <Sparkles className="h-3.5 w-3.5" /> Recommended Action
                  </p>
                  <p className="mt-0.5">{seg.recommended_action}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
