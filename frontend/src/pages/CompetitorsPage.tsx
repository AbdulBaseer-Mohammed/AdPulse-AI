import React, { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Compass, Info, Pencil, Plus, Search, Sparkles, Trash2 } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useAuth } from "../context/AuthContext";
import { apiFetch } from "../services/api";
import type { CompetitorSource, KPISummary } from "../types/api";
import { formatMoney } from "../utils/currency";

interface ComparisonResponse {
  organization_kpis: KPISummary;
  competitor_count: number;
  total_observations: number;
  chart_data: Array<{
    name: string;
    observations: number;
    headlines_tracked: number;
    origin: string;
  }>;
  privacy_notice: string;
}

export const CompetitorsPage: React.FC = () => {
  const { activeOrg } = useAuth();
  const currency = activeOrg?.default_currency || "USD";
  const qc = useQueryClient();

  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Add / Edit Profile Form
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [publicUrl, setPublicUrl] = useState("");
  const [industry, setIndustry] = useState("E-Commerce Footwear");
  const [description, setDescription] = useState("");
  const [sourceType, setSourceType] = useState<"manual_research" | "public_url">("manual_research");
  const [notes, setNotes] = useState("");

  // Observation Modal
  const [obsTarget, setObsTarget] = useState<CompetitorSource | null>(null);
  const [obsHeadlines, setObsHeadlines] = useState("");
  const [obsChannel, setObsChannel] = useState("Instagram");
  const [obsNote, setObsNote] = useState("");

  const dateQs = useMemo(() => {
    const p = new URLSearchParams();
    if (startDate) p.set("start_date", startDate);
    if (endDate) p.set("end_date", endDate);
    return p.toString();
  }, [startDate, endDate]);

  const compQ = useQuery({
    queryKey: ["competitors", dateQs],
    queryFn: () => apiFetch<CompetitorSource[]>(`/competitors${dateQs ? `?${dateQs}` : ""}`),
  });

  const comparisonQ = useQuery({
    queryKey: ["competitors-comparison", dateQs],
    queryFn: () =>
      apiFetch<ComparisonResponse>(`/competitors/comparison${dateQs ? `?${dateQs}` : ""}`),
  });

  const resetForm = () => {
    setEditingId(null);
    setName("");
    setPublicUrl("");
    setIndustry("E-Commerce Footwear");
    setDescription("");
    setSourceType("manual_research");
    setNotes("");
    setErrorMsg(null);
  };

  const saveMut = useMutation({
    mutationFn: () => {
      if (name.trim().length < 2) throw new Error("Competitor name must be at least 2 characters.");
      const payload = {
        name: name.trim(),
        public_url: publicUrl.trim() || null,
        industry: industry.trim() || null,
        description: description.trim() || null,
        source_type: sourceType,
        notes: notes.trim() || null,
      };
      if (editingId) {
        return apiFetch<CompetitorSource>(`/competitors/${editingId}`, {
          method: "PATCH",
          body: JSON.stringify(payload),
        });
      }
      return apiFetch<CompetitorSource>("/competitors", {
        method: "POST",
        body: JSON.stringify(payload),
      });
    },
    onSuccess: () => {
      resetForm();
      qc.invalidateQueries({ queryKey: ["competitors"] });
      qc.invalidateQueries({ queryKey: ["competitors-comparison"] });
    },
    onError: (err) => setErrorMsg((err as Error).message),
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => apiFetch(`/competitors/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["competitors"] });
      qc.invalidateQueries({ queryKey: ["competitors-comparison"] });
    },
  });

  const analyzeMut = useMutation({
    mutationFn: ({
      id,
      headlines,
      channel,
      note,
    }: {
      id: string;
      headlines?: string[];
      channel?: string;
      note?: string;
    }) =>
      apiFetch(`/competitors/${id}/analyze`, {
        method: "POST",
        body: JSON.stringify({
          manual_headlines: headlines && headlines.length > 0 ? headlines : null,
          observed_channel: channel || null,
          observation_note: note || null,
        }),
      }),
    onSuccess: () => {
      setObsTarget(null);
      setObsHeadlines("");
      setObsNote("");
      qc.invalidateQueries({ queryKey: ["competitors"] });
      qc.invalidateQueries({ queryKey: ["competitors-comparison"] });
    },
  });

  const startEdit = (c: CompetitorSource) => {
    setEditingId(c.id);
    setName(c.name);
    setPublicUrl(c.public_url || "");
    setIndustry(c.industry || "");
    setDescription(c.description || "");
    setSourceType(c.source_type === "public_url" ? "public_url" : "manual_research");
    setNotes(c.notes || "");
  };

  const cmp = comparisonQ.data;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
            Competitor Intelligence
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Track competitor profiles, public messaging, observation history, and AI positioning strategies.
          </p>
        </div>

        {/* Date Filter */}
        <div className="flex items-center gap-2 text-xs">
          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            aria-label="Competitor Start Date"
            className="rounded-lg border border-slate-200 px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-800"
          />
          <span className="text-slate-400">to</span>
          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            aria-label="Competitor End Date"
            className="rounded-lg border border-slate-200 px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-800"
          />
        </div>
      </div>

      {/* Transparency Banner */}
      <div className="flex items-center gap-2 rounded-xl border border-indigo-100 bg-indigo-50/70 px-4 py-2.5 text-xs text-indigo-900 dark:border-indigo-900 dark:bg-indigo-950/30 dark:text-indigo-200">
        <Info className="h-4 w-4 shrink-0" />
        <span>
          {cmp?.privacy_notice ||
            "Uses only publicly accessible URLs or user-entered observations. Private competitor spend, CTR, and conversion rates are never fabricated."}
        </span>
      </div>

      {/* Comparison Dashboard */}
      {cmp && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Your Workspace Benchmark
            </h2>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-800">
                <p className="text-slate-500">Your ROAS</p>
                <p className="mt-1 text-lg font-bold text-indigo-600">
                  {cmp.organization_kpis.roas.toFixed(2)}x
                </p>
              </div>
              <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-800">
                <p className="text-slate-500">Your CTR</p>
                <p className="mt-1 text-lg font-bold">{cmp.organization_kpis.ctr.toFixed(2)}%</p>
              </div>
              <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-800">
                <p className="text-slate-500">Your CPA</p>
                <p className="mt-1 text-lg font-bold">
                  {formatMoney(cmp.organization_kpis.cpa, currency, 0)}
                </p>
              </div>
              <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-800">
                <p className="text-slate-500">Tracked Competitors</p>
                <p className="mt-1 text-lg font-bold">
                  {cmp.competitor_count} ({cmp.total_observations} obs.)
                </p>
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 lg:col-span-2">
            <h2 className="mb-3 text-sm font-semibold">
              Tracked Observations &amp; Messaging Volume by Competitor
            </h2>
            {cmp.chart_data.length === 0 ? (
              <div className="flex h-44 items-center justify-center rounded-lg border border-dashed border-slate-200 text-xs text-slate-500">
                Add competitor profiles below to visualize observation coverage.
              </div>
            ) : (
              <div className="h-44">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={cmp.chart_data}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                    <YAxis tick={{ fontSize: 10 }} />
                    <Tooltip />
                    <Legend />
                    <Bar dataKey="observations" name="Observations" fill="#4f46e5" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="headlines_tracked" name="Headlines Tracked" fill="#10b981" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Add / Edit Competitor Profile */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <h2 className="mb-3 text-sm font-bold text-slate-900 dark:text-white">
          {editingId ? "Edit Competitor Profile" : "Add Competitor Profile"}
        </h2>
        {errorMsg && (
          <div className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            {errorMsg}
          </div>
        )}
        <div className="grid grid-cols-1 gap-3 text-xs md:grid-cols-3">
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Competitor Name *"
            className="rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
          />
          <input
            value={publicUrl}
            onChange={(e) => setPublicUrl(e.target.value)}
            placeholder="Public Website URL (optional)"
            className="rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
          />
          <input
            value={industry}
            onChange={(e) => setIndustry(e.target.value)}
            placeholder="Industry (e.g. E-Commerce Footwear)"
            className="rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
          />
          <input
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Short positioning description"
            className="rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 md:col-span-2"
          />
          <select
            value={sourceType}
            onChange={(e) => setSourceType(e.target.value as "manual_research" | "public_url")}
            className="rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
          >
            <option value="manual_research">User-Entered Research</option>
            <option value="public_url">Public URL (Permitted)</option>
          </select>
          <input
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Notes / observed offers"
            className="rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 md:col-span-2"
          />
          <div className="flex gap-2">
            {editingId && (
              <button
                onClick={resetForm}
                className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold"
              >
                Cancel
              </button>
            )}
            <button
              onClick={() => saveMut.mutate()}
              disabled={saveMut.isPending}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              <Plus className="h-4 w-4" />
              {editingId ? "Save Changes" : "Add Competitor"}
            </button>
          </div>
        </div>
      </div>

      {/* Competitor List & Observation History */}
      {compQ.isLoading ? (
        <div className="p-6 text-sm text-slate-500">Loading competitors...</div>
      ) : compQ.isError ? (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-700">
          Failed to load competitors: {(compQ.error as Error).message}
        </div>
      ) : (compQ.data || []).length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500">
          No competitors tracked yet. Add a competitor profile above to start logging observations.
        </div>
      ) : (
        <div className="space-y-4">
          {compQ.data!.map((c) => (
            <div
              key={c.id}
              className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Compass className="h-4 w-4 text-indigo-600" />
                    <h3 className="text-base font-bold text-slate-900 dark:text-white">{c.name}</h3>
                    <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-[10px] font-semibold uppercase text-indigo-700">
                      {c.data_origin_label || c.source_type}
                    </span>
                    {c.industry && (
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[10px] font-medium text-slate-600">
                        {c.industry}
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-slate-500">
                    {c.public_url || "Manual research"} {c.description ? `• ${c.description}` : ""}
                  </p>
                  {c.notes && <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">{c.notes}</p>}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    onClick={() => setObsTarget(c)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                  >
                    <Search className="h-3.5 w-3.5" />
                    Log Observation &amp; Analyze
                  </button>
                  <button
                    onClick={() => startEdit(c)}
                    title="Edit competitor"
                    className="rounded p-1.5 text-slate-500 hover:bg-slate-100"
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                  <button
                    onClick={() => deleteMut.mutate(c.id)}
                    title="Remove competitor"
                    className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* Observation History */}
              {c.snapshots.length > 0 && (
                <div className="mt-4 space-y-2.5">
                  <p className="text-[11px] font-semibold uppercase text-slate-500">
                    Observation History ({c.snapshots.length})
                  </p>
                  {c.snapshots.map((snap) => (
                    <div
                      key={snap.id}
                      className="rounded-lg border border-slate-100 bg-slate-50 p-3.5 text-xs dark:border-slate-800 dark:bg-slate-800/60"
                    >
                      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                        <span>Collected: {new Date(snap.collected_at).toLocaleString()}</span>
                        {Boolean(snap.positioning_analysis?.observed_channel) && (
                          <span className="rounded bg-white px-2 py-0.5 font-semibold text-slate-700 dark:bg-slate-700 dark:text-slate-200">
                            Channel: {String(snap.positioning_analysis.observed_channel)}
                          </span>
                        )}
                      </div>
                      <p className="font-semibold text-slate-900 dark:text-white">
                        Observed Headlines: {snap.extracted_headlines.join(" | ")}
                      </p>
                      <p className="mt-1 text-slate-700 dark:text-slate-300">
                        {snap.comparison_summary}
                      </p>
                      {Boolean(snap.positioning_analysis?.gap_opportunity) && (
                        <p className="mt-2 flex items-start gap-1.5 rounded bg-emerald-50/80 p-2 text-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200">
                          <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                          <span>
                            <strong>AI Strategic Suggestion:</strong>{" "}
                            {String(snap.positioning_analysis.gap_opportunity)}
                          </span>
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Observation Modal */}
      {obsTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl dark:bg-slate-900">
            <h2 className="mb-3 text-base font-bold">
              Log Observation — {obsTarget.name}
            </h2>
            <div className="space-y-3 text-xs">
              <div>
                <label className="mb-1 block font-medium">Observed Channel</label>
                <select
                  value={obsChannel}
                  onChange={(e) => setObsChannel(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                >
                  <option value="Instagram">Instagram</option>
                  <option value="Facebook">Facebook</option>
                  <option value="Google Search">Google Search</option>
                  <option value="Website">Public Website</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block font-medium">
                  Observed Headlines (comma-separated, optional if public URL set)
                </label>
                <input
                  value={obsHeadlines}
                  onChange={(e) => setObsHeadlines(e.target.value)}
                  placeholder="e.g. 20% Off First Pair, Free Express Shipping"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium">Observation Notes</label>
                <textarea
                  rows={3}
                  value={obsNote}
                  onChange={(e) => setObsNote(e.target.value)}
                  placeholder="Describe creative angle, seasonal promo, or messaging shift..."
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  onClick={() => setObsTarget(null)}
                  className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  disabled={analyzeMut.isPending}
                  onClick={() =>
                    analyzeMut.mutate({
                      id: obsTarget.id,
                      headlines: obsHeadlines
                        .split(",")
                        .map((s) => s.trim())
                        .filter(Boolean),
                      channel: obsChannel,
                      note: obsNote,
                    })
                  }
                  className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
                >
                  {analyzeMut.isPending ? "Analyzing..." : "Save & Generate AI Insight"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
