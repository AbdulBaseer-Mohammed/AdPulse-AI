import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Database, Download, Plug, Sparkles, Upload } from "lucide-react";
import { apiFetch, getStoredAccessToken, getStoredOrgId } from "../services/api";
import type { IntegrationItem } from "../types/api";

interface PreviewResponse {
  headers: string[];
  preview_rows: Array<Record<string, string>>;
  total_rows: number;
  suggested_mapping: Record<string, string>;
}

interface ImportBatchItem {
  id: string;
  filename: string;
  status: string;
  total_rows: number;
  success_rows: number;
  failed_rows: number;
  error_report?: Array<{ row: number; error: string }> | Record<string, unknown>;
  created_at: string;
}

const TARGET_FIELDS = [
  "campaign_name",
  "platform",
  "date",
  "impressions",
  "reach",
  "clicks",
  "spend",
  "conversions",
  "conversion_value",
  "currency",
];

export const IntegrationsPage: React.FC = () => {
  const qc = useQueryClient();
  const [csvFile, setCsvFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<PreviewResponse | null>(null);
  const [mapping, setMapping] = useState<Record<string, string>>({});

  const integQ = useQuery({
    queryKey: ["integrations"],
    queryFn: () => apiFetch<IntegrationItem[]>("/integrations"),
  });

  const metaStatusQ = useQuery({
    queryKey: ["meta-status"],
    queryFn: () =>
      apiFetch<{
        config: { configured: boolean; graph_api_version: string; redirect_uri: string };
        status: string;
        config_status?: string;
        connection_state?: string;
        connection_state_label?: string;
        connected_account_name?: string | null;
        ad_account_id?: string | null;
        currency?: string | null;
        timezone?: string | null;
        last_synced_at?: string | null;
        last_error?: string | null;
      }>("/meta/status"),
  });

  const metaAccountsQ = useQuery({
    queryKey: ["meta-accounts"],
    enabled: metaStatusQ.data?.status === "connected",
    queryFn: () =>
      apiFetch<
        Array<{
          ad_account_id: string;
          account_name: string;
          currency: string;
          timezone_name: string;
          is_selected: boolean;
        }>
      >("/meta/accounts"),
  });

  const [metaMsg, setMetaMsg] = useState<string | null>(null);
  const [genMsg, setGenMsg] = useState<string | null>(null);

  const connectMetaMut = useMutation({
    mutationFn: () =>
      apiFetch<{ authorization_url: string }>("/meta/oauth/initiate", {
        method: "POST",
        body: JSON.stringify({ include_management_scopes: true }),
      }),
    onSuccess: (res) => {
      window.location.href = res.authorization_url;
    },
    onError: (err) => setMetaMsg((err as Error).message),
  });

  const disconnectMetaMut = useMutation({
    mutationFn: () => apiFetch("/meta/disconnect", { method: "POST" }),
    onSuccess: () => {
      setMetaMsg("Meta account disconnected cleanly.");
      qc.invalidateQueries({ queryKey: ["meta-status"] });
      qc.invalidateQueries({ queryKey: ["integrations"] });
    },
  });

  const selectAccountMut = useMutation({
    mutationFn: (id: string) => apiFetch(`/meta/accounts/${id}/select`, { method: "POST" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["meta-status"] });
      qc.invalidateQueries({ queryKey: ["meta-accounts"] });
    },
  });

  const batchesQ = useQuery({
    queryKey: ["import-batches"],
    queryFn: () => apiFetch<ImportBatchItem[]>("/imports"),
  });

  const seedMut = useMutation({
    mutationFn: (reset: boolean = false) =>
      apiFetch<{ status: string; campaigns_created: number; message?: string }>(
        `/integrations/generate-data?reset=${reset}`,
        { method: "POST" }
      ),
    onSuccess: (res) => {
      setGenMsg(
        res.status === "already_seeded"
          ? "AI workspace data is already populated. Click Regenerate Workspace to refresh."
          : `Generated realistic AI workspace (${res.campaigns_created} campaigns & analytics).`
      );
      qc.invalidateQueries();
    },
    onError: (err) => setGenMsg((err as Error).message),
  });

  const previewMut = useMutation({
    mutationFn: async (file: File) => {
      const fd = new FormData();
      fd.append("file", file);
      return apiFetch<PreviewResponse>("/imports/preview", { method: "POST", body: fd });
    },
    onSuccess: (res) => {
      setPreview(res);
      setMapping(res.suggested_mapping || {});
    },
  });

  const importMut = useMutation({
    mutationFn: async () => {
      if (!csvFile) throw new Error("Select a CSV file");
      const fd = new FormData();
      fd.append("file", csvFile);
      fd.append("column_mapping", JSON.stringify(mapping));
      return apiFetch<ImportBatchItem>("/imports", { method: "POST", body: fd });
    },
    onSuccess: () => {
      setPreview(null);
      setCsvFile(null);
      qc.invalidateQueries({ queryKey: ["import-batches"] });
      qc.invalidateQueries({ queryKey: ["analytics-overview"] });
      qc.invalidateQueries({ queryKey: ["campaigns"] });
    },
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
            Integrations & CSV Data Import
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Connect via CSV import, AI Workspace Data Generation, or configure Google Ads / Meta Ads OAuth adapters.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => seedMut.mutate(false)}
            disabled={seedMut.isPending}
            className="flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            <Sparkles className="h-4 w-4" />
            {seedMut.isPending ? "Generating..." : "Generate AI Data"}
          </button>
          <button
            onClick={() => seedMut.mutate(true)}
            disabled={seedMut.isPending}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            Regenerate Workspace
          </button>
        </div>
      </div>

      {genMsg && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200">
          {genMsg}
        </div>
      )}

      {/* Meta Marketing API (Facebook & Instagram) OAuth Card */}
      <div className="rounded-xl border border-blue-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-blue-600 text-xs font-extrabold text-white">
                M
              </span>
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  Meta Ads (Facebook & Instagram) — Official Graph API {metaStatusQ.data?.config?.graph_api_version || "v27.0"}
                </h2>
                <div className="mt-0.5 flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] font-bold uppercase text-indigo-700">
                    {(metaStatusQ.data?.config_status || "credentials_missing").replace("_", " ")}
                  </span>
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold uppercase text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                    {metaStatusQ.data?.connection_state_label || "Not Connected"}
                  </span>
                </div>
              </div>
            </div>

            {metaStatusQ.data?.status === "connected" ? (
              <div className="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
                <div className="rounded-lg bg-slate-50 p-2 dark:bg-slate-800/60">
                  <span className="text-slate-400">Account:</span>{" "}
                  <strong>{metaStatusQ.data.connected_account_name || "Connected"}</strong>
                </div>
                <div className="rounded-lg bg-slate-50 p-2 dark:bg-slate-800/60">
                  <span className="text-slate-400">Ad Account ID:</span>{" "}
                  <strong>{metaStatusQ.data.ad_account_id || "—"}</strong>
                </div>
                <div className="rounded-lg bg-slate-50 p-2 dark:bg-slate-800/60">
                  <span className="text-slate-400">Currency / TZ:</span>{" "}
                  <strong>
                    {metaStatusQ.data.currency || "—"} / {metaStatusQ.data.timezone || "—"}
                  </strong>
                </div>
                <div className="rounded-lg bg-slate-50 p-2 dark:bg-slate-800/60">
                  <span className="text-slate-400">Last Sync:</span>{" "}
                  <strong>
                    {metaStatusQ.data.last_synced_at
                      ? new Date(metaStatusQ.data.last_synced_at).toLocaleString()
                      : "Pending"}
                  </strong>
                </div>
              </div>
            ) : (
              <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                {metaStatusQ.data?.config?.configured
                  ? "Ready to connect your Facebook / Instagram advertising account."
                  : "Live Meta Ads integration is optional and inactive until Meta credentials are configured."}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {metaStatusQ.data?.status === "connected" ? (
              <>
                <button
                  onClick={() => connectMetaMut.mutate()}
                  className="rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                >
                  Reconnect Account
                </button>
                <button
                  onClick={() => disconnectMetaMut.mutate()}
                  className="rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100"
                >
                  Disconnect
                </button>
              </>
            ) : (
              <button
                onClick={() => connectMetaMut.mutate()}
                disabled={connectMetaMut.isPending}
                className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
              >
                {connectMetaMut.isPending ? "Redirecting..." : "Connect Meta Account"}
              </button>
            )}
          </div>
        </div>

        {(metaAccountsQ.data || []).length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3 text-xs dark:border-slate-800">
            <span className="font-semibold text-slate-600 dark:text-slate-300">Active Ad Account:</span>
            <select
              value={metaStatusQ.data?.ad_account_id || ""}
              onChange={(e) => selectAccountMut.mutate(e.target.value)}
              className="rounded-lg border border-slate-200 px-2.5 py-1 dark:border-slate-700 dark:bg-slate-800"
            >
              {metaAccountsQ.data!.map((a) => (
                <option key={a.ad_account_id} value={a.ad_account_id}>
                  {a.account_name} ({a.ad_account_id} · {a.currency})
                </option>
              ))}
            </select>
          </div>
        )}
        {metaMsg && <p className="mt-2 text-xs text-red-600">{metaMsg}</p>}
      </div>

      {/* Platform Adapters */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {(integQ.data || []).map((item) => (
          <div
            key={item.platform}
            className="rounded-xl border border-blue-100 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Plug className="h-5 w-5 text-indigo-600" />
                <h2 className="text-base font-bold uppercase text-slate-900 dark:text-white">
                  {item.platform.replace("_", " ")}
                </h2>
              </div>
              <span
                className={`rounded-full px-2.5 py-0.5 text-xs font-semibold uppercase ${
                  item.status === "connected"
                    ? "bg-emerald-100 text-emerald-700"
                    : item.status === "demo"
                    ? "bg-blue-100 text-blue-700"
                    : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                }`}
              >
                {item.status}
              </span>
            </div>
            <p className="mt-2 text-xs text-slate-500">
              OAuth scaffolding ready for live developer credentials. Currently using{" "}
              <strong>{item.status}</strong> mode.
            </p>
          </div>
        ))}
      </div>

      {/* CSV Import Wizard */}
      <div className="rounded-xl border border-blue-100 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Upload className="h-4 w-4 text-indigo-600" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              CSV Campaign Metrics Import
            </h2>
            <span className="rounded-full bg-blue-100 px-2 py-0.5 text-[10px] font-bold uppercase text-blue-800 dark:bg-blue-950 dark:text-blue-300">
              CSV Data (Not Live API Data)
            </span>
          </div>
          <button
            type="button"
            onClick={async () => {
              const base = import.meta.env.VITE_API_BASE_URL || "http://localhost:8000/api/v1";
              const res = await fetch(`${base}/imports/template`, {
                headers: {
                  ...(getStoredAccessToken() ? { Authorization: `Bearer ${getStoredAccessToken()}` } : {}),
                  ...(getStoredOrgId() ? { "X-Organization-Id": getStoredOrgId()! } : {}),
                },
              });
              const blob = await res.blob();
              const url = URL.createObjectURL(blob);
              const a = document.createElement("a");
              a.href = url;
              a.download = "adpulse_campaign_template.csv";
              a.click();
              URL.revokeObjectURL(url);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
          >
            <Download className="h-3.5 w-3.5" /> Download CSV Template
          </button>
        </div>
        <p className="mb-3 text-xs text-slate-500">
          Supports standard AdPulse CSVs and Meta Ads Manager exported campaign reports (auto-maps Campaign Name, Reporting Starts, Amount Spent, Link Clicks, Results).
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <input
            type="file"
            accept=".csv"
            onChange={(e) => {
              const f = e.target.files?.[0] || null;
              setCsvFile(f);
              if (f) previewMut.mutate(f);
            }}
            className="text-xs text-slate-600 dark:text-slate-300"
          />
          {preview && (
            <button
              onClick={() => importMut.mutate()}
              disabled={importMut.isPending}
              className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              {importMut.isPending ? "Importing..." : `Import ${preview.total_rows} Rows`}
            </button>
          )}
        </div>

        {preview && (
          <div className="mt-4 space-y-4">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
              {TARGET_FIELDS.map((field) => (
                <div key={field}>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                    {field}
                  </label>
                  <select
                    value={mapping[field] || ""}
                    onChange={(e) => setMapping({ ...mapping, [field]: e.target.value })}
                    className="w-full rounded border border-slate-200 px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-800"
                  >
                    <option value="">-- Skip --</option>
                    {preview.headers.map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
            </div>

            <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800">
                  <tr>
                    {preview.headers.map((h) => (
                      <th key={h} className="px-3 py-2">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {preview.preview_rows.slice(0, 5).map((row, idx) => (
                    <tr key={idx}>
                      {preview.headers.map((h) => (
                        <td key={h} className="px-3 py-1.5">
                          {row[h]}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* Batch History */}
      <div className="rounded-xl border border-blue-100 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <h2 className="mb-3 flex items-center gap-2 text-base font-semibold">
          <Database className="h-4 w-4 text-indigo-600" />
          Import Batch History
        </h2>
        {(batchesQ.data || []).length === 0 ? (
          <p className="text-xs text-slate-500">No CSV imports run yet.</p>
        ) : (
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
              <tr>
                <th className="py-2">Filename</th>
                <th className="py-2">Status</th>
                <th className="py-2">Total</th>
                <th className="py-2">Success</th>
                <th className="py-2">Failed / Duplicates</th>
                <th className="py-2">Created</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {batchesQ.data!.map((b) => (
                <tr key={b.id}>
                  <td className="py-2 font-medium">{b.filename}</td>
                  <td className="py-2 uppercase">{b.status}</td>
                  <td className="py-2">{b.total_rows}</td>
                  <td className="py-2 text-emerald-600">{b.success_rows}</td>
                  <td className="py-2 text-amber-600">
                    {b.failed_rows}
                    {Array.isArray(b.error_report) && b.error_report.length > 0 && (
                      <span className="ml-1 text-[10px] text-red-500">
                        ({b.error_report[0].error})
                      </span>
                    )}
                  </td>
                  <td className="py-2 text-slate-400">
                    {new Date(b.created_at).toLocaleString()}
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
