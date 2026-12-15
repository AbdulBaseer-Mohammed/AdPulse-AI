import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Database, Plug, Sparkles, Upload } from "lucide-react";
import { apiFetch } from "../services/api";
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

  const batchesQ = useQuery({
    queryKey: ["import-batches"],
    queryFn: () => apiFetch<ImportBatchItem[]>("/imports"),
  });

  const seedMut = useMutation({
    mutationFn: () => apiFetch("/integrations/seed-demo", { method: "POST" }),
    onSuccess: () => {
      qc.invalidateQueries();
    },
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
            Connect via CSV import, Demo Mode, or configure Google Ads / Meta Ads OAuth adapters.
          </p>
        </div>
        <button
          onClick={() => seedMut.mutate()}
          disabled={seedMut.isPending}
          className="flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
        >
          <Sparkles className="h-4 w-4" />
          {seedMut.isPending ? "Seeding..." : "Seed 90-Day Demo Data"}
        </button>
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
        <h2 className="mb-3 flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-white">
          <Upload className="h-4 w-4 text-indigo-600" />
          CSV Campaign Metrics Import
        </h2>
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
                  <td className="py-2 text-amber-600">{b.failed_rows}</td>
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
