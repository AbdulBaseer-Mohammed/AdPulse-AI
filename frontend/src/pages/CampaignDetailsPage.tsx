import React from "react";
import { Link, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, DollarSign, MousePointerClick, Pause, Play, Target, TrendingUp } from "lucide-react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { KPICard } from "../components/KPICard";
import { useAuth } from "../context/AuthContext";
import { apiFetch } from "../services/api";
import type { Campaign, KPISummary } from "../types/api";
import { formatMoney } from "../utils/currency";

interface CampaignDetailsResponse {
  campaign: Campaign;
  kpis: KPISummary;
  history: Array<{
    date: string;
    impressions: number;
    clicks: number;
    spend: number;
    conversions: number;
    revenue: number;
    ctr: number;
    roas: number;
  }>;
  recommendations: Array<{
    id: string;
    problem: string;
    explanation: string;
    suggested_action: string;
    priority: string;
    status: string;
    confidence_note: string;
  }>;
  activity: Array<{
    id: string;
    action: string;
    created_at: string;
  }>;
}

export const CampaignDetailsPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const { activeOrg } = useAuth();
  const qc = useQueryClient();

  const detailsQ = useQuery({
    queryKey: ["campaign-details", id],
    enabled: Boolean(id),
    queryFn: () => apiFetch<CampaignDetailsResponse>(`/campaigns/${id}/details`),
  });

  const statusMut = useMutation({
    mutationFn: (status: string) =>
      apiFetch(`/campaigns/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["campaign-details", id] });
      qc.invalidateQueries({ queryKey: ["campaigns"] });
    },
  });

  if (detailsQ.isLoading) {
    return <div className="p-8 text-sm text-slate-500">Loading campaign details...</div>;
  }
  if (detailsQ.isError || !detailsQ.data) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-5 text-sm text-red-700">
        Failed to load campaign details.{" "}
        <Link to="/campaigns" className="underline">
          Back to Campaigns
        </Link>
      </div>
    );
  }

  const { campaign, kpis, history, recommendations, activity } = detailsQ.data;
  const currency = campaign.currency || activeOrg?.default_currency || "USD";
  const budget = Number(campaign.total_budget || 0);
  const utilPct = budget > 0 ? Math.min(100, (kpis.spend / budget) * 100) : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link
            to="/campaigns"
            className="mb-1 inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back to Campaigns
          </Link>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">{campaign.name}</h1>
          <p className="text-xs text-slate-500">
            {campaign.platform.replace("_", " ").toUpperCase()} • Objective: {campaign.objective} •{" "}
            {campaign.target_location || "All Locations"} • {campaign.start_date} to{" "}
            {campaign.end_date || "Ongoing"}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {campaign.status === "active" ? (
            <button
              onClick={() => statusMut.mutate("paused")}
              className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-100"
            >
              <Pause className="h-3.5 w-3.5" /> Pause
            </button>
          ) : campaign.status === "paused" || campaign.status === "draft" ? (
            <button
              onClick={() => statusMut.mutate("active")}
              className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
            >
              <Play className="h-3.5 w-3.5" /> Resume
            </button>
          ) : null}
          <span className="rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold uppercase text-indigo-700">
            {campaign.status}
          </span>
          {campaign.is_demo && (
            <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold uppercase text-slate-600">
              DEMO DATA
            </span>
          )}
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KPICard
          title="Spend / Budget"
          value={formatMoney(kpis.spend, currency, 0)}
          subtitle={`Budget: ${formatMoney(budget, currency, 0)} (${utilPct.toFixed(0)}%)`}
          icon={DollarSign}
          accent="slate"
        />
        <KPICard
          title="Clicks & CTR"
          value={kpis.clicks.toLocaleString()}
          subtitle={`CTR ${kpis.ctr.toFixed(2)}% • CPC ${formatMoney(kpis.cpc, currency, 2)}`}
          icon={MousePointerClick}
          accent="indigo"
        />
        <KPICard
          title="Conversions & CPA"
          value={kpis.conversions.toLocaleString()}
          subtitle={`CPA ${formatMoney(kpis.cpa, currency, 2)}`}
          icon={Target}
          accent="amber"
        />
        <KPICard
          title="Revenue & ROAS"
          value={`${kpis.roas.toFixed(2)}x`}
          subtitle={`${formatMoney(kpis.conversion_value, currency, 0)} rev`}
          icon={TrendingUp}
          accent="emerald"
        />
      </div>

      {/* Historical Chart */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <h2 className="mb-4 text-sm font-semibold text-slate-900 dark:text-white">
          Historical Daily Spend vs Revenue
        </h2>
        <div className="h-72">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={history}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="date" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip />
              <Legend />
              <Area type="monotone" dataKey="revenue" name="Revenue ($)" stroke="#4f46e5" fill="#e0e7ff" />
              <Area type="monotone" dataKey="spend" name="Spend ($)" stroke="#0f172a" fill="#e2e8f0" />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Recommendations & Activity */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <h2 className="mb-3 text-sm font-semibold text-slate-900 dark:text-white">
            AI Recommendations for This Campaign
          </h2>
          {recommendations.length === 0 ? (
            <p className="text-xs text-slate-500">
              No campaign-specific recommendations yet. Run Hybrid Analysis in AI Copilot.
            </p>
          ) : (
            <div className="space-y-3">
              {recommendations.map((r) => (
                <div key={r.id} className="rounded-lg border border-slate-200 p-3 text-xs dark:border-slate-700">
                  <p className="font-semibold text-slate-900 dark:text-white">{r.problem}</p>
                  <p className="mt-1 text-slate-600 dark:text-slate-400">{r.suggested_action}</p>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <h2 className="mb-3 text-sm font-semibold text-slate-900 dark:text-white">
            Campaign Audit Activity
          </h2>
          {activity.length === 0 ? (
            <p className="text-xs text-slate-500">No logged edits yet.</p>
          ) : (
            <div className="space-y-2">
              {activity.map((a) => (
                <div key={a.id} className="flex justify-between border-b border-slate-100 pb-2 text-xs last:border-0 dark:border-slate-800">
                  <span className="capitalize">{a.action.replace(/_/g, " ")}</span>
                  <span className="text-slate-400">{new Date(a.created_at).toLocaleString()}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
