import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, RefreshCw, ShieldCheck } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { apiFetch } from "../services/api";
import { formatMoney } from "../utils/currency";
import { AnalyticsPage } from "./AnalyticsPage";

interface MetaInsightRow {
  date_start?: string | null;
  date_stop?: string | null;
  campaign_id?: string | null;
  campaign_name?: string | null;
  impressions: number;
  reach: number;
  clicks: number;
  link_clicks?: number | null;
  spend: number;
  ctr?: number | null;
  cpc?: number | null;
  cpm?: number | null;
  frequency?: number | null;
  conversions?: number | null;
  cost_per_conversion?: number | null;
  conversion_value?: number | null;
}

interface LiveMetaInsightsResponse {
  mode: "live";
  data_state?: string;
  missing_metrics?: string[];
  account: {
    ad_account_id: string;
    account_name: string;
    currency: string;
    timezone_name: string;
  };
  last_synced_at: string;
  is_stale: boolean;
  error?: string;
  error_code?: string;
  data: {
    summary: MetaInsightRow | null;
    campaigns: MetaInsightRow[];
  };
}

export const LiveAnalyticsPage: React.FC = () => {
  const [dataMode, setDataMode] = useState<"demo" | "live">("demo");
  const [datePreset, setDatePreset] = useState<string>("last_30d");
  const [customStart, setCustomStart] = useState("");
  const [customEnd, setCustomEnd] = useState("");
  const [forceRefresh, setForceRefresh] = useState(0);

  const metaStatusQ = useQuery({
    queryKey: ["meta-status"],
    queryFn: () =>
      apiFetch<{
        status: string;
        connection_state?: string;
        connection_state_label?: string;
        connected_account_name?: string;
        ad_account_id?: string;
        currency?: string;
        timezone?: string;
      }>("/meta/status"),
  });

  const isMetaConnected = metaStatusQ.data?.status === "connected";

  const liveInsightsQ = useQuery({
    queryKey: ["meta-live-insights", datePreset, customStart, customEnd, forceRefresh],
    enabled: dataMode === "live" && isMetaConnected,
    queryFn: () => {
      const params = new URLSearchParams({
        date_preset: datePreset,
        refresh: forceRefresh > 0 ? "true" : "false",
      });
      if (datePreset === "custom" && customStart && customEnd) {
        params.set("start_date", customStart);
        params.set("end_date", customEnd);
      }
      return apiFetch<LiveMetaInsightsResponse>(`/meta/insights/account?${params.toString()}`);
    },
  });

  const liveCampaignsQ = useQuery({
    queryKey: ["meta-live-campaigns", forceRefresh],
    enabled: dataMode === "live" && isMetaConnected,
    queryFn: () =>
      apiFetch<{
        ad_account_id: string;
        currency: string;
        campaigns: Array<{
          id: string;
          name: string;
          objective?: string;
          status?: string;
          effective_status?: string;
          daily_budget?: string;
          lifetime_budget?: string;
        }>;
      }>("/meta/campaigns"),
  });

  const summary = liveInsightsQ.data?.data?.summary;
  const currency = liveInsightsQ.data?.account?.currency || metaStatusQ.data?.currency || "USD";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold text-slate-900 dark:text-white">
              Analytics & Live Meta Insights
            </h1>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase ${
                dataMode === "live"
                  ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                  : "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300"
              }`}
            >
              {dataMode === "live" ? "LIVE META DATA" : "WORKSPACE ANALYTICS"}
            </span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Switch between stored workspace analytics and live Meta Marketing API Insights.
          </p>
        </div>

        <div className="flex items-center gap-2 rounded-lg border border-slate-200 p-1 text-xs dark:border-slate-700">
          <button
            type="button"
            onClick={() => setDataMode("demo")}
            className={`rounded-md px-3 py-1.5 font-semibold ${
              dataMode === "demo"
                ? "bg-indigo-600 text-white"
                : "text-slate-600 hover:bg-slate-100 dark:text-slate-300"
            }`}
          >
            Workspace Analytics
          </button>
          <button
            type="button"
            disabled={!isMetaConnected}
            title={
              isMetaConnected
                ? "Switch to Live Meta Ads Data"
                : "Connect a Meta Ad Account in Advertising Integrations first"
            }
            onClick={() => setDataMode("live")}
            className={`rounded-md px-3 py-1.5 font-semibold disabled:cursor-not-allowed disabled:opacity-40 ${
              dataMode === "live"
                ? "bg-emerald-600 text-white"
                : "text-slate-600 hover:bg-slate-100 dark:text-slate-300"
            }`}
          >
            Live Meta Mode
          </button>
        </div>
      </div>

      {dataMode === "demo" ? (
        <div className="space-y-4">
          {!isMetaConnected && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-300">
              Live Meta Ads integration is optional and currently inactive. Showing stored workspace analytics.
            </div>
          )}
          <AnalyticsPage />
        </div>
      ) : (
        <div className="space-y-5">
          {/* Date Filters & Refresh */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center gap-2">
              {[
                { id: "today", label: "Today" },
                { id: "yesterday", label: "Yesterday" },
                { id: "last_7d", label: "Last 7 Days" },
                { id: "last_30d", label: "Last 30 Days" },
                { id: "this_month", label: "This Month" },
                { id: "custom", label: "Custom Range" },
              ].map((p) => (
                <button
                  key={p.id}
                  onClick={() => setDatePreset(p.id)}
                  className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold ${
                    datePreset === p.id
                      ? "bg-indigo-600 text-white"
                      : "border border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300"
                  }`}
                >
                  {p.label}
                </button>
              ))}
              {datePreset === "custom" && (
                <div className="flex items-center gap-1.5 text-xs">
                  <input
                    type="date"
                    value={customStart}
                    onChange={(e) => setCustomStart(e.target.value)}
                    className="rounded border px-2 py-1 dark:border-slate-700 dark:bg-slate-800"
                  />
                  <span>to</span>
                  <input
                    type="date"
                    value={customEnd}
                    onChange={(e) => setCustomEnd(e.target.value)}
                    className="rounded border px-2 py-1 dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
              )}
            </div>

            <div className="flex items-center gap-3 text-xs">
              {liveInsightsQ.data?.last_synced_at && (
                <span className="text-slate-500">
                  Last synced: {new Date(liveInsightsQ.data.last_synced_at).toLocaleString()}
                </span>
              )}
              <button
                onClick={() => setForceRefresh((n) => n + 1)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 font-semibold text-white hover:bg-indigo-700"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${liveInsightsQ.isFetching ? "animate-spin" : ""}`} />
                Refresh Data
              </button>
            </div>
          </div>

          {liveInsightsQ.data?.is_stale && (
            <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>
                Showing cached Meta data (stale): {liveInsightsQ.data.error || "Meta API temporarily unavailable."}
              </span>
            </div>
          )}

          {liveInsightsQ.isError && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-700">
              <div>
                <strong>API Request Failed:</strong> {(liveInsightsQ.error as Error).message}
              </div>
              <button
                onClick={() => setForceRefresh((n) => n + 1)}
                className="rounded-lg bg-red-600 px-3 py-1.5 font-semibold text-white hover:bg-red-700"
              >
                Retry Sync
              </button>
            </div>
          )}

          {liveInsightsQ.data?.data_state === "no_campaign_activity" && (
            <div className="rounded-xl border border-blue-200 bg-blue-50 p-4 text-xs text-blue-900">
              <strong>No Campaign Activity:</strong> Connected to{" "}
              <strong>{liveInsightsQ.data.account.account_name}</strong> ({liveInsightsQ.data.account.ad_account_id}),
              but Meta returned no active delivery or spend for the selected date range.
            </div>
          )}

          {(liveInsightsQ.data?.missing_metrics || []).length > 0 && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-2 text-[11px] text-slate-600 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-300">
              <strong>Missing Metrics Notice:</strong> Meta did not return{" "}
              {liveInsightsQ.data!.missing_metrics!.join(", ")} for this period — displayed as{" "}
              <strong>Not Available</strong> rather than 0.
            </div>
          )}

          {liveInsightsQ.isLoading ? (
            <div className="h-40 animate-pulse rounded-xl bg-slate-200 dark:bg-slate-800" />
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                {[
                  { label: "Amount Spent", value: summary ? formatMoney(summary.spend, currency) : "Not Available" },
                  { label: "Impressions", value: summary ? summary.impressions.toLocaleString() : "Not Available" },
                  { label: "Reach", value: summary ? summary.reach.toLocaleString() : "Not Available" },
                  { label: "Clicks (Link)", value: summary ? `${summary.clicks.toLocaleString()} (${summary.link_clicks ?? "N/A"})` : "Not Available" },
                  { label: "CTR / CPC / CPM", value: summary ? `${summary.ctr ?? "N/A"}% / ${summary.cpc != null ? formatMoney(summary.cpc, currency) : "N/A"}` : "Not Available" },
                  {
                    label: "Conversions",
                    value: summary?.conversions != null ? summary.conversions.toLocaleString() : "Not Available",
                  },
                ].map((k) => (
                  <div
                    key={k.label}
                    className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900"
                  >
                    <p className="text-[11px] font-semibold uppercase text-slate-400">{k.label}</p>
                    <p className="mt-1 text-base font-bold text-slate-900 dark:text-white">{k.value}</p>
                  </div>
                ))}
              </div>

              {(liveInsightsQ.data?.data?.campaigns || []).length > 0 ? (
                <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
                  <h2 className="mb-3 flex items-center gap-2 text-sm font-bold">
                    <ShieldCheck className="h-4 w-4 text-emerald-600" /> Live Meta Campaign Performance ({currency})
                  </h2>
                  <div className="h-64">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={liveInsightsQ.data!.data.campaigns}>
                        <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                        <XAxis dataKey="campaign_name" tick={{ fontSize: 11 }} />
                        <YAxis tick={{ fontSize: 11 }} />
                        <Tooltip />
                        <Bar dataKey="spend" name="Spend" fill="#4f46e5" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="clicks" name="Clicks" fill="#10b981" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              ) : (
                <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900">
                  No Meta campaign insights returned for this date range.
                </div>
              )}

              {/* Live Meta Campaigns List */}
              <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
                <h2 className="mb-3 text-sm font-bold text-slate-900 dark:text-white">
                  Meta Ad Account Campaigns ({liveCampaignsQ.data?.campaigns?.length || 0})
                </h2>
                {liveCampaignsQ.isLoading ? (
                  <p className="text-xs text-slate-400">Loading Meta campaigns...</p>
                ) : (liveCampaignsQ.data?.campaigns || []).length === 0 ? (
                  <p className="text-xs text-slate-400">No campaigns found in this Meta Ad Account yet.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                        <tr>
                          <th className="py-2">Campaign Name</th>
                          <th className="py-2">Meta ID</th>
                          <th className="py-2">Objective</th>
                          <th className="py-2">Status</th>
                          <th className="py-2">Effective Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {liveCampaignsQ.data!.campaigns.map((c) => (
                          <tr key={c.id}>
                            <td className="py-2 font-semibold">{c.name}</td>
                            <td className="py-2 font-mono text-[11px] text-slate-400">{c.id}</td>
                            <td className="py-2">{c.objective || "—"}</td>
                            <td className="py-2 uppercase font-semibold">{c.status || "—"}</td>
                            <td className="py-2 uppercase text-indigo-600">{c.effective_status || "—"}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
};
