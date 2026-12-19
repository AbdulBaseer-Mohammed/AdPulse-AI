import React from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  AlertTriangle,
  Bot,
  Briefcase,
  CheckCircle2,
  FolderKanban,
  LifeBuoy,
  TrendingUp,
  Users,
} from "lucide-react";
import { apiFetch } from "../services/api";
import type { AdminOverview } from "../types/api";
import { formatMoney } from "../utils/currency";

export const AdminDashboardPage: React.FC = () => {
  const overviewQ = useQuery({
    queryKey: ["admin-overview"],
    queryFn: () => apiFetch<AdminOverview>("/admin/overview"),
    refetchInterval: 20000,
  });

  if (overviewQ.isLoading) {
    return (
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="h-28 animate-pulse rounded-xl bg-slate-200 dark:bg-slate-800" />
        ))}
      </div>
    );
  }

  if (overviewQ.isError || !overviewQ.data) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-5 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300">
        Unable to load Admin Overview: {(overviewQ.error as Error)?.message || "Access denied"}
      </div>
    );
  }

  const { kpis, ai_status, recent_activities } = overviewQ.data;

  const cards = [
    {
      label: "Registered Clients",
      value: `${kpis.active_clients} / ${kpis.total_clients}`,
      sub: `${kpis.suspended_clients} suspended`,
      icon: Users,
      tone: "text-indigo-600 bg-indigo-50 dark:bg-indigo-950/60",
    },
    {
      label: "Platform Campaigns",
      value: kpis.total_campaigns.toLocaleString(),
      sub: `${kpis.active_campaigns} active · ${kpis.pending_campaigns} pending · ${kpis.completed_campaigns} done`,
      icon: Briefcase,
      tone: "text-blue-600 bg-blue-50 dark:bg-blue-950/60",
    },
    {
      label: "Platform Ad Spend",
      value: formatMoney(kpis.total_spend, "INR"),
      sub: `Revenue ${formatMoney(kpis.total_revenue, "INR")} · ${kpis.blended_roas.toFixed(2)}x ROAS`,
      icon: TrendingUp,
      tone: "text-emerald-600 bg-emerald-50 dark:bg-emerald-950/60",
    },
    {
      label: "Pending Support & Work",
      value: `${kpis.pending_tickets} tickets`,
      sub: `${kpis.total_projects} projects · ${kpis.overdue_projects} overdue`,
      icon: LifeBuoy,
      tone:
        kpis.overdue_projects > 0 || kpis.pending_tickets > 0
          ? "text-amber-600 bg-amber-50 dark:bg-amber-950/60"
          : "text-slate-600 bg-slate-100 dark:bg-slate-800",
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
            Admin Control Center
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Platform-wide client accounts, advertising expenditure, project delivery, and AI health.
          </p>
        </div>
        <div className="flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold dark:border-slate-800 dark:bg-slate-900">
          <Bot className="h-4 w-4 text-indigo-600" />
          <span>AI Engine: {ai_status.mode_label}</span>
          <span
            className={`rounded-full px-2 py-0.5 text-[10px] ${
              ai_status.live_ai_enabled
                ? "bg-emerald-100 text-emerald-700"
                : "bg-amber-100 text-amber-800"
            }`}
          >
            {ai_status.openai_model}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map((c) => {
          const Icon = c.icon;
          return (
            <div
              key={c.label}
              className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  {c.label}
                </p>
                <div className={`rounded-lg p-2 ${c.tone}`}>
                  <Icon className="h-4 w-4" />
                </div>
              </div>
              <p className="mt-2 text-2xl font-extrabold text-slate-900 dark:text-white">
                {c.value}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{c.sub}</p>
            </div>
          );
        })}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <h2 className="mb-3 flex items-center gap-2 text-base font-bold text-slate-900 dark:text-white">
            <Bot className="h-4 w-4 text-indigo-600" />
            AI Service Monitoring
          </h2>
          <div className="space-y-2 text-xs">
            <div className="flex justify-between rounded-lg bg-slate-50 px-3 py-2 dark:bg-slate-800/60">
              <span>Configured Model</span>
              <span className="font-semibold">{ai_status.openai_model}</span>
            </div>
            <div className="flex justify-between rounded-lg bg-slate-50 px-3 py-2 dark:bg-slate-800/60">
              <span>OpenAI API Key Configured</span>
              <span className="inline-flex items-center gap-1 font-semibold">
                {ai_status.openai_key_configured ? (
                  <>
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" /> Yes
                  </>
                ) : (
                  <>
                    <AlertTriangle className="h-3.5 w-3.5 text-amber-600" /> Not Set
                  </>
                )}
              </span>
            </div>
            <div className="flex justify-between rounded-lg bg-slate-50 px-3 py-2 dark:bg-slate-800/60">
              <span>DEMO_MODE Flag</span>
              <span className="font-semibold">{ai_status.demo_mode ? "True (Simulated Fallback)" : "False (Live API)"}</span>
            </div>
            <div className="flex justify-between rounded-lg bg-slate-50 px-3 py-2 dark:bg-slate-800/60">
              <span>Total Attributed Conversions</span>
              <span className="font-semibold">{kpis.total_conversions.toLocaleString()}</span>
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <h2 className="mb-3 flex items-center gap-2 text-base font-bold text-slate-900 dark:text-white">
            <Activity className="h-4 w-4 text-indigo-600" />
            Recent Platform Audit Activity
          </h2>
          {recent_activities.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-400">No recent audit logs.</p>
          ) : (
            <div className="max-h-64 space-y-2 overflow-y-auto text-xs">
              {recent_activities.map((a) => (
                <div
                  key={a.id}
                  className="flex items-center justify-between rounded-lg border border-slate-100 px-3 py-2 dark:border-slate-800"
                >
                  <div>
                    <span className="font-semibold text-slate-900 dark:text-white">
                      {a.action.replace(/_/g, " ")}
                    </span>
                    <span className="ml-2 text-slate-400">({a.resource_type})</span>
                  </div>
                  <span className="text-[11px] text-slate-400">
                    {new Date(a.created_at).toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="rounded-xl border border-indigo-100 bg-indigo-50/60 p-4 text-xs text-indigo-900 dark:border-indigo-900/50 dark:bg-indigo-950/30 dark:text-indigo-200">
        <FolderKanban className="mr-1.5 inline h-4 w-4" />
        Use the Admin sidebar to manage client accounts, update Work Management tasks & deliverables,
        respond to Support Tickets, and configure official Customer Care settings.
      </div>
    </div>
  );
};
