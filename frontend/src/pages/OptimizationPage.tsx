import React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, ShieldAlert, XCircle, Zap } from "lucide-react";
import { apiFetch } from "../services/api";
import type { Recommendation } from "../types/api";

export const OptimizationPage: React.FC = () => {
  const qc = useQueryClient();

  const recsQ = useQuery({
    queryKey: ["optimization-recommendations"],
    queryFn: () => apiFetch<Recommendation[]>("/optimization/recommendations"),
  });

  const analyzeMut = useMutation({
    mutationFn: () => apiFetch<Recommendation[]>("/optimization/analyze", { method: "POST" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["optimization-recommendations"] }),
  });

  const statusMut = useMutation({
    mutationFn: ({ id, status }: { id: string; status: "approved" | "dismissed" }) =>
      apiFetch<Recommendation>(`/optimization/recommendations/${id}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["optimization-recommendations"] }),
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
            Hybrid AI Optimization Engine
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Deterministic KPI rules + Isolation Forest anomaly detection + AI explanations. Human approval required.
          </p>
        </div>
        <button
          onClick={() => analyzeMut.mutate()}
          disabled={analyzeMut.isPending}
          className="flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
        >
          <Zap className="h-4 w-4" />
          {analyzeMut.isPending ? "Analyzing..." : "Run Hybrid Analysis"}
        </button>
      </div>

      <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300">
        <ShieldAlert className="h-4 w-4 shrink-0" />
        <span>
          Human-in-the-loop governance: approving a recommendation logs your review decision; the system never auto-mutates live ad budgets.
        </span>
      </div>

      {recsQ.isLoading ? (
        <div className="p-6 text-sm text-slate-500">Loading recommendations...</div>
      ) : (recsQ.data || []).length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500">
          No recommendations yet. Click "Run Hybrid Analysis" to scan active campaigns.
        </div>
      ) : (
        <div className="space-y-4">
          {recsQ.data!.map((r) => (
            <div
              key={r.id}
              className="rounded-xl border border-blue-100 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase ${
                        r.priority === "high"
                          ? "bg-red-100 text-red-700"
                          : "bg-amber-100 text-amber-700"
                      }`}
                    >
                      {r.priority} priority
                    </span>
                    <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold uppercase text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                      {r.status}
                    </span>
                  </div>
                  <h3 className="mt-2 text-base font-bold text-slate-900 dark:text-white">
                    {r.problem}
                  </h3>
                </div>
                {r.status === "pending" && (
                  <div className="flex gap-2">
                    <button
                      onClick={() => statusMut.mutate({ id: r.id, status: "approved" })}
                      className="flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Approve
                    </button>
                    <button
                      onClick={() => statusMut.mutate({ id: r.id, status: "dismissed" })}
                      className="flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      Dismiss
                    </button>
                  </div>
                )}
              </div>

              {(() => {
                const s4 = (r.evidence as Record<string, unknown>)?.structured_4part as
                  | {
                      problem_identified?: string;
                      why_it_happened?: string;
                      recommended_action?: string;
                      supporting_data?: string;
                    }
                  | undefined;
                if (s4) {
                  return (
                    <div className="mt-3 grid grid-cols-1 gap-2.5 text-xs md:grid-cols-2">
                      <div className="rounded-lg border border-slate-100 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-800/40">
                        <p className="font-bold text-slate-900 dark:text-white">1. Problem Identified</p>
                        <p className="mt-0.5 text-slate-600 dark:text-slate-300">{s4.problem_identified}</p>
                      </div>
                      <div className="rounded-lg border border-slate-100 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-800/40">
                        <p className="font-bold text-slate-900 dark:text-white">2. Why It Happened</p>
                        <p className="mt-0.5 text-slate-600 dark:text-slate-300">{s4.why_it_happened}</p>
                      </div>
                      <div className="rounded-lg border border-indigo-100 bg-indigo-50/60 p-3 dark:border-indigo-900 dark:bg-indigo-950/30">
                        <p className="font-bold text-indigo-900 dark:text-indigo-200">3. Recommended Action</p>
                        <p className="mt-0.5 text-indigo-800 dark:text-indigo-300">{s4.recommended_action}</p>
                      </div>
                      <div className="rounded-lg border border-slate-100 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-800/40">
                        <p className="font-bold text-slate-900 dark:text-white">4. Supporting Data</p>
                        <p className="mt-0.5 text-slate-600 dark:text-slate-300">{s4.supporting_data}</p>
                      </div>
                    </div>
                  );
                }
                return (
                  <>
                    <p className="mt-3 text-sm text-slate-700 dark:text-slate-300">{r.explanation}</p>
                    <p className="mt-2 rounded-lg bg-blue-50/70 p-3 text-xs font-medium text-blue-900 dark:bg-slate-800 dark:text-blue-200">
                      <strong>Suggested Action:</strong> {r.suggested_action}
                    </p>
                  </>
                );
              })()}
              <p className="mt-2 text-[11px] text-slate-500">
                <strong>Governance &amp; Confidence:</strong> {r.confidence_note}
              </p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
