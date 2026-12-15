import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, FileSpreadsheet, FileText, Plus } from "lucide-react";
import { useDateRange } from "../context/DateRangeContext";
import { apiFetch, downloadReportPdf, downloadReportsCsv } from "../services/api";
import type { ReportItem } from "../types/api";

export const ReportsPage: React.FC = () => {
  const qc = useQueryClient();
  const { queryString, startDate, endDate } = useDateRange();
  const [title, setTitle] = useState("AdPulse AI Executive Performance Report");

  const reportsQ = useQuery({
    queryKey: ["reports"],
    queryFn: () => apiFetch<ReportItem[]>("/reports"),
  });

  const genMut = useMutation({
    mutationFn: () =>
      apiFetch<ReportItem>("/reports/generate", {
        method: "POST",
        body: JSON.stringify({
          title,
          start_date: startDate || undefined,
          end_date: endDate || undefined,
        }),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["reports"] }),
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Reports &amp; Exports</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Generate executive PDF summaries or export campaign metrics to CSV.
          </p>
        </div>
        <button
          onClick={() => downloadReportsCsv(queryString)}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 shadow-sm hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
        >
          <FileSpreadsheet className="h-4 w-4 text-emerald-600" />
          Export CSV
        </button>
      </div>

      <div className="flex flex-wrap gap-3 rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          className="flex-1 min-w-[240px] rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
        />
        <button
          onClick={() => genMut.mutate()}
          disabled={genMut.isPending}
          className="flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
        >
          <Plus className="h-4 w-4" />
          {genMut.isPending ? "Generating PDF..." : "Generate PDF Report"}
        </button>
      </div>

      <div className="space-y-3">
        {(reportsQ.data || []).length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500">
            No generated PDF reports yet.
          </div>
        ) : (
          reportsQ.data!.map((r) => (
            <div
              key={r.id}
              className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="flex items-center gap-3">
                <FileText className="h-5 w-5 text-indigo-600" />
                <div>
                  <p className="text-sm font-semibold text-slate-900 dark:text-white">{r.title}</p>
                  <p className="text-xs text-slate-500">
                    Generated {new Date(r.created_at).toLocaleString()}
                  </p>
                </div>
              </div>
              <button
                onClick={() => downloadReportPdf(r.id, r.title)}
                className="flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 dark:border-slate-700 dark:bg-slate-800 dark:text-indigo-300"
              >
                <Download className="h-3.5 w-3.5" />
                Download PDF
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
