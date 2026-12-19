import React from "react";
import { useQuery } from "@tanstack/react-query";
import { Activity, AlertTriangle, CheckCircle2, RefreshCw, ShieldCheck } from "lucide-react";
import { apiFetch } from "../services/api";

interface DiagnosticsResponse {
  app_config: {
    configured: boolean;
    graph_api_version: string;
    redirect_uri: string;
    app_id_present: boolean;
    app_secret_present: boolean;
  };
  workspaces: Array<{
    organization_id: string;
    organization_name: string;
    connection_status: string;
    token_validity: string;
    permissions_granted: string[];
    connected_accounts: Array<{
      ad_account_id: string;
      account_name: string;
      currency: string;
      timezone_name: string;
      is_selected: boolean;
    }>;
    last_api_request_status: string;
    last_sync_status: string;
    last_sync_at?: string | null;
    campaigns_retrieved: number;
    last_error?: string | null;
    last_error_code?: string | null;
  }>;
}

export const AdminMetaDiagnosticsPage: React.FC = () => {
  const diagQ = useQuery({
    queryKey: ["admin-meta-diagnostics"],
    queryFn: () => apiFetch<DiagnosticsResponse>("/admin/meta-diagnostics"),
  });

  if (diagQ.isLoading) {
    return <div className="h-44 animate-pulse rounded-xl bg-slate-200 dark:bg-slate-800" />;
  }
  if (diagQ.isError || !diagQ.data) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-700">
        Unable to load Data Diagnostics: {(diagQ.error as Error)?.message}
      </div>
    );
  }

  const { app_config, workspaces } = diagQ.data;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
            Meta Data Diagnostics
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Inspect Meta App configuration, token validity (secrets hidden), permissions, sync results, and campaign retrieval counts across workspaces.
          </p>
        </div>
        <button
          onClick={() => diagQ.refetch()}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${diagQ.isFetching ? "animate-spin" : ""}`} />
          Re-check Diagnostics
        </button>
      </div>

      {/* App Configuration Check */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
        {[
          {
            label: "Meta App Config",
            value: app_config.configured ? "Configured" : "Not Configured",
            ok: app_config.configured,
          },
          {
            label: "META_APP_ID",
            value: app_config.app_id_present ? "Present" : "Missing",
            ok: app_config.app_id_present,
          },
          {
            label: "META_APP_SECRET",
            value: app_config.app_secret_present ? "Present (Hidden)" : "Missing",
            ok: app_config.app_secret_present,
          },
          {
            label: "Graph API Version",
            value: app_config.graph_api_version,
            ok: true,
          },
        ].map((item) => (
          <div
            key={item.label}
            className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900"
          >
            <p className="text-[11px] font-semibold uppercase text-slate-400">{item.label}</p>
            <p className="mt-1 flex items-center gap-1.5 text-sm font-bold text-slate-900 dark:text-white">
              {item.ok ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              ) : (
                <AlertTriangle className="h-4 w-4 text-amber-600" />
              )}
              {item.value}
            </p>
          </div>
        ))}
      </div>

      {/* Per-Workspace Diagnostics */}
      <div className="space-y-4">
        {workspaces.map((w) => (
          <div
            key={w.organization_id}
            className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  {w.organization_name}
                </h2>
                <p className="text-[11px] text-slate-400">Workspace ID: {w.organization_id}</p>
              </div>
              <div className="flex flex-wrap gap-2 text-xs">
                <span className="rounded-full bg-indigo-100 px-2.5 py-0.5 font-semibold text-indigo-700">
                  Connection: {w.connection_status}
                </span>
                <span
                  className={`rounded-full px-2.5 py-0.5 font-semibold ${
                    w.token_validity === "valid"
                      ? "bg-emerald-100 text-emerald-700"
                      : "bg-amber-100 text-amber-800"
                  }`}
                >
                  Token: {w.token_validity}
                </span>
              </div>
            </div>

            <div className="mt-3 grid grid-cols-1 gap-3 text-xs sm:grid-cols-4">
              <div className="rounded-lg bg-slate-50 p-2.5 dark:bg-slate-800/60">
                <p className="text-slate-400">Permissions Granted</p>
                <p className="mt-0.5 font-semibold">
                  {w.permissions_granted.length > 0 ? w.permissions_granted.join(", ") : "None"}
                </p>
              </div>
              <div className="rounded-lg bg-slate-50 p-2.5 dark:bg-slate-800/60">
                <p className="text-slate-400">Last API Request</p>
                <p className="mt-0.5 font-semibold uppercase">{w.last_api_request_status}</p>
              </div>
              <div className="rounded-lg bg-slate-50 p-2.5 dark:bg-slate-800/60">
                <p className="text-slate-400">Last Sync Result</p>
                <p className="mt-0.5 font-semibold">
                  {w.last_sync_status}
                  {w.last_sync_at ? ` (${new Date(w.last_sync_at).toLocaleString()})` : ""}
                </p>
              </div>
              <div className="rounded-lg bg-slate-50 p-2.5 dark:bg-slate-800/60">
                <p className="text-slate-400">Campaigns Retrieved</p>
                <p className="mt-0.5 font-semibold">{w.campaigns_retrieved}</p>
              </div>
            </div>

            {w.connected_accounts.length > 0 && (
              <div className="mt-3 text-xs">
                <p className="mb-1 flex items-center gap-1 font-semibold text-slate-600 dark:text-slate-300">
                  <ShieldCheck className="h-3.5 w-3.5 text-indigo-600" /> Connected Ad Accounts:
                </p>
                <div className="flex flex-wrap gap-2">
                  {w.connected_accounts.map((a) => (
                    <span
                      key={a.ad_account_id}
                      className={`rounded-lg border px-2.5 py-1 ${
                        a.is_selected
                          ? "border-indigo-400 bg-indigo-50 font-semibold text-indigo-700"
                          : "border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300"
                      }`}
                    >
                      {a.account_name} ({a.ad_account_id} · {a.currency} · {a.timezone_name})
                    </span>
                  ))}
                </div>
              </div>
            )}

            {w.last_error && (
              <div className="mt-3 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-2.5 text-xs text-red-700 dark:border-red-900/40 dark:bg-red-950/20 dark:text-red-300">
                <Activity className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <div>
                  <strong>Last API Error ({w.last_error_code || "ERR"}):</strong> {w.last_error}
                </div>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
};
