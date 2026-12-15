import React, { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  BarChart3,
  Copy,
  FileSpreadsheet,
  FileText,
  Link2,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useAuth } from "../context/AuthContext";
import { useDateRange, type DateRangePreset } from "../context/DateRangeContext";
import { apiFetch, downloadReportPdf, downloadReportsCsv } from "../services/api";
import type {
  AnalyticsOverview,
  Campaign,
  PlatformComparison,
  ReportItem,
  TrendPoint,
} from "../types/api";
import { formatMoney } from "../utils/currency";
import { PredictionPage } from "./PredictionPage";

export const AnalyticsPage: React.FC = () => {
  const { activeOrg } = useAuth();
  const currency = activeOrg?.default_currency || "USD";
  const { preset, setPreset, startDate, endDate } = useDateRange();

  const [tab, setTab] = useState<"performance" | "forecast" | "utm">("performance");
  const [granularity, setGranularity] = useState<"daily" | "monthly">("daily");
  const [selectedPlatform, setSelectedPlatform] = useState<string>("");
  const [selectedCampaignId, setSelectedCampaignId] = useState<string>("");
  const [customStart, setCustomStart] = useState<string>("");
  const [customEnd, setCustomEnd] = useState<string>("");
  const [useCustomRange, setUseCustomRange] = useState<boolean>(false);

  // UTM Builder state
  const [utmBase, setUtmBase] = useState("https://urbanstep.in/trailrun-pro");
  const [utmSource, setUtmSource] = useState("google");
  const [utmMedium, setUtmMedium] = useState("cpc");
  const [utmCampaign, setUtmCampaign] = useState("trailrun_pro_launch");
  const [utmTerm, setUtmTerm] = useState("");
  const [utmContent, setUtmContent] = useState("headline_b");
  const [copied, setCopied] = useState(false);

  const builtUrl = (() => {
    try {
      const u = new URL(utmBase);
      if (utmSource) u.searchParams.set("utm_source", utmSource);
      if (utmMedium) u.searchParams.set("utm_medium", utmMedium);
      if (utmCampaign) u.searchParams.set("utm_campaign", utmCampaign);
      if (utmTerm) u.searchParams.set("utm_term", utmTerm);
      if (utmContent) u.searchParams.set("utm_content", utmContent);
      return u.toString();
    } catch {
      return "Enter a valid base URL (https://...)";
    }
  })();

  const activeStart = useCustomRange ? customStart || null : startDate;
  const activeEnd = useCustomRange ? customEnd || null : endDate;

  const filterParams = useMemo(() => {
    const p = new URLSearchParams();
    if (activeStart) p.set("start_date", activeStart);
    if (activeEnd) p.set("end_date", activeEnd);
    if (selectedPlatform) p.set("platform", selectedPlatform);
    return p.toString();
  }, [activeStart, activeEnd, selectedPlatform]);

  const campaignsQ = useQuery({
    queryKey: ["campaigns-list-analytics"],
    queryFn: () => apiFetch<{ items: Campaign[] }>("/campaigns"),
  });

  const overviewQ = useQuery({
    queryKey: ["adv-overview", filterParams],
    queryFn: () =>
      apiFetch<AnalyticsOverview>(`/analytics/overview${filterParams ? `?${filterParams}` : ""}`),
  });

  const trendsQ = useQuery({
    queryKey: ["adv-trends", granularity, filterParams, selectedCampaignId],
    queryFn: () => {
      const p = new URLSearchParams(filterParams);
      p.set("granularity", granularity);
      if (selectedCampaignId) p.set("campaign_id", selectedCampaignId);
      return apiFetch<{ points: TrendPoint[] }>(`/analytics/trends?${p.toString()}`);
    },
  });

  const platformsQ = useQuery({
    queryKey: ["adv-platforms", activeStart, activeEnd],
    queryFn: () => {
      const p = new URLSearchParams();
      if (activeStart) p.set("start_date", activeStart);
      if (activeEnd) p.set("end_date", activeEnd);
      const qs = p.toString();
      return apiFetch<{ platforms: PlatformComparison[] }>(
        `/analytics/platforms${qs ? `?${qs}` : ""}`
      );
    },
  });

  const pdfMut = useMutation({
    mutationFn: () =>
      apiFetch<ReportItem>("/reports/generate", {
        method: "POST",
        body: JSON.stringify({
          title: `AdPulse AI Analytics Report (${activeStart || "All"} to ${activeEnd || "Now"})`,
          start_date: activeStart || undefined,
          end_date: activeEnd || undefined,
          platform: selectedPlatform || undefined,
        }),
      }),
    onSuccess: (rep) => downloadReportPdf(rep.id, rep.title),
  });

  const kpis = overviewQ.data?.kpis;
  const insights = overviewQ.data?.insights || [];
  const topCampaigns = overviewQ.data?.top_campaigns || [];
  const underperforming = overviewQ.data?.underperforming_campaigns || [];
  const trendPoints = trendsQ.data?.points || [];
  const platforms = platformsQ.data?.platforms || [];

  return (
    <div className="space-y-6">
      {/* Header & Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
              Advanced Marketing Analytics
            </h1>
            {kpis?.has_demo_data && (
              <span className="rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-[10px] font-semibold uppercase text-indigo-700 dark:border-indigo-900 dark:bg-indigo-950/60 dark:text-indigo-300">
                DEMO DATA
              </span>
            )}
          </div>
          <p className="text-sm text-slate-500">
            Aggregate-sum KPIs, channel comparisons, campaign diagnostics, ML forecasts, and exports.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => downloadReportsCsv(filterParams)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" /> Export CSV
          </button>
          <button
            onClick={() => pdfMut.mutate()}
            disabled={pdfMut.isPending}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <FileText className="h-3.5 w-3.5 text-indigo-600" />
            {pdfMut.isPending ? "Generating PDF..." : "Export PDF"}
          </button>
          <div className="flex rounded-lg border border-slate-200 bg-white p-1 text-xs dark:border-slate-700 dark:bg-slate-900">
            {[
              { id: "performance", label: "Analytics" },
              { id: "forecast", label: "7-Day Forecast" },
              { id: "utm", label: "UTM Builder" },
            ].map((t) => (
              <button
                key={t.id}
                onClick={() => setTab(t.id as typeof tab)}
                className={`rounded-md px-3 py-1 font-semibold transition ${
                  tab === t.id
                    ? "bg-indigo-600 text-white"
                    : "text-slate-600 hover:text-slate-900 dark:text-slate-400"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {tab === "performance" && (
        <div className="space-y-6">
          {/* Filter Bar */}
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs dark:border-slate-700 dark:bg-slate-800">
              {(["7d", "30d", "90d", "all"] as DateRangePreset[]).map((p) => (
                <button
                  key={p}
                  onClick={() => {
                    setUseCustomRange(false);
                    setPreset(p);
                  }}
                  className={`rounded-md px-2.5 py-1 font-semibold uppercase ${
                    !useCustomRange && preset === p
                      ? "bg-white text-indigo-600 shadow-sm dark:bg-slate-700 dark:text-white"
                      : "text-slate-600 dark:text-slate-400"
                  }`}
                >
                  {p}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1.5 text-xs">
              <input
                type="date"
                value={customStart}
                onChange={(e) => {
                  setCustomStart(e.target.value);
                  setUseCustomRange(true);
                }}
                aria-label="Custom Start Date"
                className="rounded-lg border border-slate-200 px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-800"
              />
              <span className="text-slate-400">to</span>
              <input
                type="date"
                value={customEnd}
                onChange={(e) => {
                  setCustomEnd(e.target.value);
                  setUseCustomRange(true);
                }}
                aria-label="Custom End Date"
                className="rounded-lg border border-slate-200 px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-800"
              />
            </div>

            <select
              value={selectedPlatform}
              onChange={(e) => setSelectedPlatform(e.target.value)}
              className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
            >
              <option value="">All Channels</option>
              <option value="google">Google</option>
              <option value="facebook">Facebook</option>
              <option value="instagram">Instagram</option>
              <option value="google_ads">Google Ads</option>
              <option value="meta_ads">Meta Ads</option>
            </select>

            <select
              value={selectedCampaignId}
              onChange={(e) => setSelectedCampaignId(e.target.value)}
              className="max-w-[240px] rounded-lg border border-slate-200 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
            >
              <option value="">All Campaigns (Trends)</option>
              {(campaignsQ.data?.items || []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>

            <div className="ml-auto flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs dark:border-slate-700 dark:bg-slate-800">
              {(["daily", "monthly"] as const).map((g) => (
                <button
                  key={g}
                  onClick={() => setGranularity(g)}
                  className={`rounded-md px-2.5 py-1 font-semibold capitalize ${
                    granularity === g
                      ? "bg-white text-indigo-600 shadow-sm dark:bg-slate-700 dark:text-white"
                      : "text-slate-600 dark:text-slate-400"
                  }`}
                >
                  {g}
                </button>
              ))}
            </div>
          </div>

          {overviewQ.isLoading ? (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
              {[1, 2, 3, 4, 5].map((i) => (
                <div key={i} className="h-20 animate-pulse rounded-xl bg-white dark:bg-slate-900" />
              ))}
            </div>
          ) : overviewQ.isError ? (
            <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-700">
              Failed to load analytics: {(overviewQ.error as Error).message}
            </div>
          ) : (
            kpis && (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                {[
                  { label: "Ad Spend", val: formatMoney(kpis.spend, currency, 0) },
                  { label: "Attributed Revenue", val: formatMoney(kpis.conversion_value, currency, 0) },
                  { label: "Impressions", val: kpis.impressions.toLocaleString() },
                  { label: "Clicks", val: kpis.clicks.toLocaleString() },
                  { label: "Conversions", val: kpis.conversions.toLocaleString() },
                  { label: "CTR", val: `${kpis.ctr.toFixed(2)}%` },
                  { label: "CPC", val: formatMoney(kpis.cpc, currency, 2) },
                  { label: "CPM", val: formatMoney(kpis.cpm, currency, 2) },
                  { label: "CPA", val: formatMoney(kpis.cpa, currency, 2) },
                  { label: "ROAS", val: `${kpis.roas.toFixed(2)}x` },
                ].map((m) => (
                  <div
                    key={m.label}
                    className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-slate-900"
                  >
                    <p className="text-[11px] font-medium uppercase text-slate-500">{m.label}</p>
                    <p className="mt-1 text-lg font-bold text-slate-900 dark:text-white">{m.val}</p>
                  </div>
                ))}
              </div>
            )
          )}

          {/* Performance Charts */}
          {trendPoints.length === 0 && !trendsQ.isLoading ? (
            <div className="rounded-xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500">
              No metric data found for the selected filters.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
                <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold">
                  <TrendingUp className="h-4 w-4 text-indigo-600" />
                  Spend vs Revenue ({granularity})
                </h2>
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={trendPoints}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="period" tick={{ fontSize: 10 }} />
                      <YAxis tick={{ fontSize: 10 }} />
                      <Tooltip />
                      <Legend />
                      <Area type="monotone" dataKey="conversion_value" name={`Revenue (${currency})`} stroke="#4f46e5" fill="#e0e7ff" />
                      <Area type="monotone" dataKey="spend" name={`Spend (${currency})`} stroke="#0f172a" fill="#e2e8f0" />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
                <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold">
                  <BarChart3 className="h-4 w-4 text-indigo-600" />
                  Impressions vs Clicks ({granularity})
                </h2>
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={trendPoints}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="period" tick={{ fontSize: 10 }} />
                      <YAxis yAxisId="left" tick={{ fontSize: 10 }} />
                      <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 10 }} />
                      <Tooltip />
                      <Legend />
                      <Line yAxisId="left" type="monotone" dataKey="impressions" name="Impressions" stroke="#64748b" dot={false} />
                      <Line yAxisId="right" type="monotone" dataKey="clicks" name="Clicks" stroke="#4f46e5" strokeWidth={2} dot={false} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
                <h2 className="mb-3 text-sm font-semibold">Conversion Trends ({granularity})</h2>
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={trendPoints}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="period" tick={{ fontSize: 10 }} />
                      <YAxis tick={{ fontSize: 10 }} />
                      <Tooltip />
                      <Bar dataKey="conversions" name="Conversions" fill="#10b981" radius={[3, 3, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
                <h2 className="mb-3 text-sm font-semibold">Channel ROAS &amp; Spend Comparison</h2>
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={platforms}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="platform" tick={{ fontSize: 11 }} />
                      <YAxis yAxisId="left" tick={{ fontSize: 10 }} />
                      <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 10 }} />
                      <Tooltip />
                      <Legend />
                      <Bar yAxisId="left" dataKey="spend" name={`Spend (${currency})`} fill="#334155" radius={[4, 4, 0, 0]} />
                      <Bar yAxisId="right" dataKey="roas" name="ROAS (x)" fill="#4f46e5" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
          )}

          {/* Channel Breakdown Table */}
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <div className="border-b border-slate-200 px-5 py-3 dark:border-slate-800">
              <h2 className="text-sm font-semibold">Advertising Channel Breakdown</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 uppercase text-slate-500 dark:bg-slate-800/60">
                  <tr>
                    <th className="px-4 py-2.5">Channel</th>
                    <th className="px-4 py-2.5">Spend</th>
                    <th className="px-4 py-2.5">Revenue</th>
                    <th className="px-4 py-2.5">Conversions</th>
                    <th className="px-4 py-2.5">CTR</th>
                    <th className="px-4 py-2.5">CPC</th>
                    <th className="px-4 py-2.5">CPA</th>
                    <th className="px-4 py-2.5 text-right">ROAS</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {platforms.map((p) => (
                    <tr key={p.platform}>
                      <td className="px-4 py-2.5 font-semibold uppercase">{p.platform.replace("_", " ")}</td>
                      <td className="px-4 py-2.5">{formatMoney(p.spend, currency, 0)}</td>
                      <td className="px-4 py-2.5">{formatMoney(p.conversion_value, currency, 0)}</td>
                      <td className="px-4 py-2.5">{p.conversions.toLocaleString()}</td>
                      <td className="px-4 py-2.5">{p.ctr.toFixed(2)}%</td>
                      <td className="px-4 py-2.5">{formatMoney(p.cpc, currency, 2)}</td>
                      <td className="px-4 py-2.5">{formatMoney(p.cpa, currency, 2)}</td>
                      <td className="px-4 py-2.5 text-right font-bold text-indigo-600">{p.roas.toFixed(2)}x</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Marketing Insights & Campaign Comparison */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold">
                <Sparkles className="h-4 w-4 text-indigo-600" />
                Marketing Insights
              </h2>
              {insights.length === 0 ? (
                <p className="text-xs text-slate-500">No notable anomalies or alerts in this window.</p>
              ) : (
                <div className="space-y-2.5">
                  {insights.map((ins, i) => (
                    <div
                      key={i}
                      className={`rounded-lg border p-3 text-xs ${
                        ins.severity === "critical"
                          ? "border-red-200 bg-red-50/70 dark:border-red-900 dark:bg-red-950/30"
                          : ins.severity === "warning"
                          ? "border-amber-200 bg-amber-50/70 dark:border-amber-900 dark:bg-amber-950/30"
                          : "border-emerald-200 bg-emerald-50/70 dark:border-emerald-900 dark:bg-emerald-950/30"
                      }`}
                    >
                      <p className="flex items-center gap-1.5 font-bold text-slate-900 dark:text-white">
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                        {ins.title}
                      </p>
                      <p className="mt-1 text-slate-700 dark:text-slate-300">{ins.summary}</p>
                      <p className="mt-1 text-[10px] text-slate-500">{ins.metric_context}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900 lg:col-span-2">
              <div className="border-b border-slate-200 px-5 py-3 dark:border-slate-800">
                <h2 className="text-sm font-semibold">Best vs. Underperforming Campaigns</h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 uppercase text-slate-500 dark:bg-slate-800/60">
                    <tr>
                      <th className="px-4 py-2.5">Campaign</th>
                      <th className="px-4 py-2.5">Spend</th>
                      <th className="px-4 py-2.5">CTR</th>
                      <th className="px-4 py-2.5">Conv.</th>
                      <th className="px-4 py-2.5">ROAS</th>
                      <th className="px-4 py-2.5">Tier</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {topCampaigns.map((c) => {
                      const isLow = c.roas < 2.5 || underperforming[0]?.campaign_id === c.campaign_id;
                      return (
                        <tr key={c.campaign_id}>
                          <td className="px-4 py-2.5 font-semibold">
                            <Link to={`/campaigns/${c.campaign_id}`} className="hover:text-indigo-600">
                              {c.name}
                            </Link>
                          </td>
                          <td className="px-4 py-2.5">{formatMoney(c.spend, currency, 0)}</td>
                          <td className="px-4 py-2.5">{c.ctr.toFixed(2)}%</td>
                          <td className="px-4 py-2.5">{c.conversions}</td>
                          <td className="px-4 py-2.5 font-bold">{c.roas.toFixed(2)}x</td>
                          <td className="px-4 py-2.5">
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                                isLow
                                  ? "bg-amber-100 text-amber-800"
                                  : "bg-emerald-100 text-emerald-800"
                              }`}
                            >
                              {isLow ? "Needs Review" : "Top Performer"}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === "forecast" && <PredictionPage />}

      {tab === "utm" && (
        <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <h2 className="mb-1 flex items-center gap-2 text-base font-bold">
            <Link2 className="h-4 w-4 text-indigo-600" />
            Campaign UTM Builder
          </h2>
          <p className="mb-4 text-xs text-slate-500">
            Generate standardized tracking URLs for accurate channel &amp; creative attribution.
          </p>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium">Landing Page URL *</label>
              <input value={utmBase} onChange={(e) => setUtmBase(e.target.value)} className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">utm_source *</label>
              <input value={utmSource} onChange={(e) => setUtmSource(e.target.value)} className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">utm_medium *</label>
              <input value={utmMedium} onChange={(e) => setUtmMedium(e.target.value)} className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">utm_campaign *</label>
              <input value={utmCampaign} onChange={(e) => setUtmCampaign(e.target.value)} className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">utm_term (optional)</label>
              <input value={utmTerm} onChange={(e) => setUtmTerm(e.target.value)} className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">utm_content (optional)</label>
              <input value={utmContent} onChange={(e) => setUtmContent(e.target.value)} className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800" />
            </div>
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-2 rounded-lg border border-indigo-100 bg-indigo-50/70 p-3 dark:border-indigo-900 dark:bg-indigo-950/30">
            <code className="flex-1 break-all text-xs font-medium text-indigo-900 dark:text-indigo-200">
              {builtUrl}
            </code>
            <button
              onClick={() => {
                navigator.clipboard.writeText(builtUrl);
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              }}
              className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              <Copy className="h-3.5 w-3.5" />
              {copied ? "Copied!" : "Copy URL"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
