import React from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, Plug, ShieldAlert } from "lucide-react";
import { apiFetch } from "../services/api";

interface AdminMetaOverview {
  meta_config: {
    configured: boolean;
    graph_api_version: string;
    redirect_uri: string;
  };
  summary: {
    registered_clients: number;
    connected_meta_workspaces: number;
    demo_meta_workspaces: number;
    disconnected_workspaces: number;
    total_ad_accounts: number;
    token_expiry_warnings: number;
    drafts_total: number;
    drafts_paused: number;
    drafts_active: number;
    drafts_failed: number;
    recent_errors_count: number;
  };
  recent_errors: Array<{
    id: string;
    organization_id: string;
    error_code?: string | null;
    endpoint: string;
    message: string;
    created_at: string;
  }>;
}

export const AdminMetaPlatformPage: React.FC = () => {
  const metaQ = useQuery({
    queryKey: ["admin-meta-overview"],
    queryFn: () => apiFetch<AdminMetaOverview>("/admin/meta-overview"),
  });

  if (metaQ.isLoading) {
    return <div className="h-36 animate-pulse rounded-xl bg-slate-200 dark:bg-slate-800" />;
  }
  if (metaQ.isError || !metaQ.data) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-700">
        Unable to load Advertising Platform Management: {(metaQ.error as Error)?.message}
      </div>
    );
  }

  const { meta_config, summary, recent_errors } = metaQ.data;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
            Advertising Platform Management
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Monitor Meta Marketing API health, connected client workspaces, token expiry warnings, and integration errors. Private client tokens are never exposed.
          </p>
        </div>
        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${
            meta_config.configured
              ? "bg-emerald-100 text-emerald-800"
              : "bg-amber-100 text-amber-800"
          }`}
        >
          {meta_config.configured ? <CheckCircle2 className="h-3.5 w-3.5" /> : <AlertTriangle className="h-3.5 w-3.5" />}
          Meta Graph {meta_config.graph_api_version} ({meta_config.configured ? "Credentials Configured" : "Setup Required"})
        </span>
      </div>

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        {[
          { label: "Connected Meta Workspaces", value: summary.connected_meta_workspaces },
          { label: "Total Ad Accounts", value: summary.total_ad_accounts },
          { label: "Token Expiry Warnings", value: summary.token_expiry_warnings },
          { label: "Meta Drafts (Paused / Active)", value: `${summary.drafts_total} (${summary.drafts_paused} / ${summary.drafts_active})` },
        ].map((c) => (
          <div
            key={c.label}
            className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900"
          >
            <p className="text-[11px] font-semibold uppercase text-slate-400">{c.label}</p>
            <p className="mt-1 text-2xl font-bold text-slate-900 dark:text-white">{c.value}</p>
          </div>
        ))}
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <h2 className="mb-3 flex items-center gap-2 text-sm font-bold">
          <Plug className="h-4 w-4 text-indigo-600" /> Integration Health & Callback
        </h2>
        <p className="text-xs text-slate-600 dark:text-slate-400">
          OAuth Redirect URI: <code className="rounded bg-slate-100 px-1.5 py-0.5 dark:bg-slate-800">{meta_config.redirect_uri}</code> · Demo Workspaces: {summary.demo_meta_workspaces} · Failed Drafts: {summary.drafts_failed}
        </p>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <h2 className="mb-3 flex items-center gap-2 text-sm font-bold">
          <ShieldAlert className="h-4 w-4 text-amber-600" /> Recent Meta Integration Errors ({recent_errors.length})
        </h2>
        {recent_errors.length === 0 ? (
          <p className="py-6 text-center text-xs text-slate-400">No integration errors recorded.</p>
        ) : (
          <div className="space-y-2 text-xs">
            {recent_errors.map((e) => (
              <div key={e.id} className="rounded-lg border border-red-100 bg-red-50/50 p-3 dark:border-red-900/40 dark:bg-red-950/20">
                <div className="flex justify-between font-semibold text-red-700 dark:text-red-300">
                  <span>{e.endpoint} (Code: {e.error_code || "N/A"})</span>
                  <span className="text-[11px] font-normal">{new Date(e.created_at).toLocaleString()}</span>
                </div>
                <p className="mt-1 text-slate-700 dark:text-slate-300">{e.message}</p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
