import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Award, CheckCircle2, FlaskConical, Pencil, Plus } from "lucide-react";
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
import type { Campaign, ExperimentItem, ExperimentVariant } from "../types/api";
import { formatMoney } from "../utils/currency";

export const ExperimentsPage: React.FC = () => {
  const { activeOrg } = useAuth();
  const currency = activeOrg?.default_currency || "USD";
  const qc = useQueryClient();

  const [showCreate, setShowCreate] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [hypothesis, setHypothesis] = useState("");
  const [campaignId, setCampaignId] = useState("");
  const [primaryMetric, setPrimaryMetric] = useState("conversion_rate");
  const [startDate, setStartDate] = useState(new Date().toISOString().slice(0, 10));
  const [endDate, setEndDate] = useState("");
  const [budget, setBudget] = useState(25000);

  const [varA, setVarA] = useState({
    name: "Variant A (Control)",
    impressions: 5000,
    clicks: 200,
    conversions: 10,
    spend: 1200,
    revenue: 6000,
  });
  const [varB, setVarB] = useState({
    name: "Variant B (Challenger)",
    impressions: 5000,
    clicks: 225,
    conversions: 18,
    spend: 1250,
    revenue: 10800,
  });

  // Variant edit modal
  const [editingVar, setEditingVar] = useState<{
    expId: string;
    variant: ExperimentVariant;
  } | null>(null);
  const [editVarForm, setEditVarForm] = useState({
    impressions: 0,
    clicks: 0,
    conversions: 0,
    spend: 0,
    revenue: 0,
  });
  const [editVarError, setEditVarError] = useState<string | null>(null);

  const expQ = useQuery({
    queryKey: ["experiments"],
    queryFn: () => apiFetch<ExperimentItem[]>("/experiments"),
  });

  const campaignsQ = useQuery({
    queryKey: ["campaigns-experiments"],
    queryFn: () => apiFetch<{ items: Campaign[] }>("/campaigns"),
  });

  const createMut = useMutation({
    mutationFn: () =>
      apiFetch("/experiments", {
        method: "POST",
        body: JSON.stringify({
          name,
          hypothesis: hypothesis || null,
          campaign_id: campaignId || null,
          primary_metric: primaryMetric,
          budget_allocation: budget,
          start_date: startDate,
          end_date: endDate || null,
          variants: [
            { ...varA, is_control: true },
            { ...varB, is_control: false },
          ],
        }),
      }),
    onSuccess: () => {
      setShowCreate(false);
      setFormError(null);
      setName("");
      setHypothesis("");
      qc.invalidateQueries({ queryKey: ["experiments"] });
    },
    onError: (err) => setFormError((err as Error).message),
  });

  const statusMut = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) =>
      apiFetch(`/experiments/${id}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["experiments"] }),
  });

  const updateVarMut = useMutation({
    mutationFn: () => {
      if (!editingVar) throw new Error("No variant selected");
      return apiFetch(`/experiments/${editingVar.expId}/variants/${editingVar.variant.id}`, {
        method: "PATCH",
        body: JSON.stringify(editVarForm),
      });
    },
    onSuccess: () => {
      setEditingVar(null);
      setEditVarError(null);
      qc.invalidateQueries({ queryKey: ["experiments"] });
    },
    onError: (err) => setEditVarError((err as Error).message),
  });

  const handleCreate = () => {
    if (name.trim().length < 2) {
      setFormError("Experiment name must be at least 2 characters.");
      return;
    }
    if (endDate && endDate < startDate) {
      setFormError("End date cannot be earlier than start date.");
      return;
    }
    if (varA.clicks > varA.impressions || varB.clicks > varB.impressions) {
      setFormError("Clicks cannot exceed impressions.");
      return;
    }
    if (varA.conversions > varA.clicks || varB.conversions > varB.clicks) {
      setFormError("Conversions cannot exceed clicks.");
      return;
    }
    setFormError(null);
    createMut.mutate();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
            Experiments &amp; A/B Testing
          </h1>
          <p className="text-sm text-slate-500">
            Two-proportion z-test significance, sample-size guardrails, and variant performance metrics.
          </p>
        </div>
        <button
          onClick={() => {
            setFormError(null);
            setShowCreate(true);
          }}
          className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
        >
          <Plus className="h-4 w-4" />
          New Experiment
        </button>
      </div>

      {expQ.isLoading ? (
        <div className="space-y-4">
          {[1, 2].map((i) => (
            <div key={i} className="h-56 animate-pulse rounded-xl bg-white dark:bg-slate-900" />
          ))}
        </div>
      ) : expQ.isError ? (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-700">
          Failed to load experiments: {(expQ.error as Error).message}
        </div>
      ) : (expQ.data || []).length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500">
          No experiments yet. Click <strong>New Experiment</strong> to compare Variant A vs Variant B.
        </div>
      ) : (
        <div className="space-y-6">
          {expQ.data!.map((exp) => (
            <div
              key={exp.id}
              className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <FlaskConical className="h-4 w-4 text-indigo-600" />
                    <h2 className="text-base font-bold text-slate-900 dark:text-white">
                      {exp.name}
                    </h2>
                    {exp.is_demo && (
                      <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold uppercase text-indigo-700">
                        DEMO DATA
                      </span>
                    )}
                    {exp.statistics.is_significant && exp.statistics.winner_name && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800">
                        <Award className="h-3 w-3" /> Winner: {exp.statistics.winner_name}
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-slate-500">
                    Metric: <strong className="uppercase">{exp.primary_metric.replace("_", " ")}</strong> •{" "}
                    {exp.start_date} → {exp.end_date || "Ongoing"} • Sample Size:{" "}
                    <strong>{exp.statistics.sample_size.toLocaleString()} clicks</strong> • p-value:{" "}
                    <strong>{exp.statistics.p_value.toFixed(4)}</strong>
                  </p>
                  {exp.hypothesis && (
                    <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                      Hypothesis: {exp.hypothesis}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={exp.status}
                    onChange={(e) => statusMut.mutate({ id: exp.id, status: e.target.value })}
                    aria-label="Experiment Status"
                    className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold capitalize dark:border-slate-700 dark:bg-slate-800"
                  >
                    <option value="draft">Draft</option>
                    <option value="running">Running</option>
                    <option value="paused">Paused</option>
                    <option value="completed">Completed</option>
                  </select>

                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold ${
                      exp.statistics.is_significant
                        ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"
                        : "bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-300"
                    }`}
                  >
                    {exp.statistics.is_significant ? (
                      <CheckCircle2 className="h-3.5 w-3.5" />
                    ) : (
                      <AlertTriangle className="h-3.5 w-3.5" />
                    )}
                    {exp.statistics.is_significant
                      ? `${exp.statistics.confidence_pct.toFixed(1)}% Confidence`
                      : "Inconclusive"}
                  </span>
                </div>
              </div>

              <div className="mt-3 rounded-lg border border-slate-100 bg-slate-50 px-3 py-2 text-xs text-slate-700 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-300">
                {exp.statistics.status_note}
              </div>

              <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
                <div className="overflow-x-auto lg:col-span-2">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                      <tr>
                        <th className="py-2">Variant</th>
                        <th className="py-2">Impr.</th>
                        <th className="py-2">Clicks</th>
                        <th className="py-2">CTR</th>
                        <th className="py-2">CPC</th>
                        <th className="py-2">Conv.</th>
                        <th className="py-2">CVR</th>
                        <th className="py-2">CPA</th>
                        <th className="py-2">ROAS</th>
                        <th className="py-2 text-right">Edit</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {exp.variants.map((v) => (
                        <tr key={v.id}>
                          <td className="py-2 font-semibold">
                            {v.name}{" "}
                            {v.is_control && (
                              <span className="ml-1 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600">
                                Control
                              </span>
                            )}
                          </td>
                          <td className="py-2">{v.impressions.toLocaleString()}</td>
                          <td className="py-2">{v.clicks.toLocaleString()}</td>
                          <td className="py-2">{v.ctr.toFixed(2)}%</td>
                          <td className="py-2">{formatMoney(v.cpc ?? 0, currency, 2)}</td>
                          <td className="py-2">{v.conversions}</td>
                          <td className="py-2 font-bold text-indigo-600">
                            {v.conversion_rate.toFixed(2)}%
                          </td>
                          <td className="py-2">{formatMoney(v.cpa, currency, 2)}</td>
                          <td className="py-2">{v.roas.toFixed(2)}x</td>
                          <td className="py-2 text-right">
                            <button
                              onClick={() => {
                                setEditVarError(null);
                                setEditVarForm({
                                  impressions: v.impressions,
                                  clicks: v.clicks,
                                  conversions: v.conversions,
                                  spend: v.spend,
                                  revenue: v.revenue,
                                });
                                setEditingVar({ expId: exp.id, variant: v });
                              }}
                              title="Update variant metrics"
                              className="rounded p-1 text-slate-400 hover:bg-indigo-50 hover:text-indigo-600"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="h-44">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={exp.variants}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                      <YAxis tick={{ fontSize: 10 }} />
                      <Tooltip />
                      <Legend />
                      <Bar dataKey="conversion_rate" name="CVR (%)" fill="#4f46e5" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="roas" name="ROAS (x)" fill="#10b981" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Create Experiment Modal */}
      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-xl dark:bg-slate-900">
            <h2 className="mb-4 text-lg font-bold">New A/B Experiment</h2>
            {formError && (
              <div className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                {formError}
              </div>
            )}
            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-medium">Experiment Name *</label>
                  <input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. TrailRun Headline Test"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium">Campaign (optional)</label>
                  <select
                    value={campaignId}
                    onChange={(e) => setCampaignId(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                  >
                    <option value="">-- Workspace-wide --</option>
                    {(campaignsQ.data?.items || []).map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-medium">Primary Objective</label>
                  <select
                    value={primaryMetric}
                    onChange={(e) => setPrimaryMetric(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                  >
                    <option value="conversion_rate">Conversion Rate</option>
                    <option value="ctr">Click-Through Rate (CTR)</option>
                    <option value="roas">ROAS</option>
                    <option value="cpa">CPA</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-medium">Budget ({currency})</label>
                  <input
                    type="number"
                    min={0}
                    value={budget}
                    onChange={(e) => setBudget(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium">Start Date</label>
                  <input
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-medium">End Date</label>
                  <input
                    type="date"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block font-medium">Hypothesis</label>
                <textarea
                  rows={2}
                  value={hypothesis}
                  onChange={(e) => setHypothesis(e.target.value)}
                  placeholder="What do you expect to happen and why?"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {[
                  { label: "Variant A (Control)", state: varA, setter: setVarA },
                  { label: "Variant B (Challenger)", state: varB, setter: setVarB },
                ].map(({ label, state, setter }) => (
                  <div key={label} className="space-y-2 rounded-xl border border-slate-200 p-3 dark:border-slate-700">
                    <p className="font-bold text-slate-900 dark:text-white">{label}</p>
                    <input
                      value={state.name}
                      onChange={(e) => setter({ ...state, name: e.target.value })}
                      className="w-full rounded border border-slate-200 px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-800"
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <span className="text-[10px] text-slate-500">Impressions</span>
                        <input
                          type="number"
                          min={0}
                          value={state.impressions}
                          onChange={(e) => setter({ ...state, impressions: Number(e.target.value) })}
                          className="w-full rounded border border-slate-200 px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-800"
                        />
                      </div>
                      <div>
                        <span className="text-[10px] text-slate-500">Clicks</span>
                        <input
                          type="number"
                          min={0}
                          value={state.clicks}
                          onChange={(e) => setter({ ...state, clicks: Number(e.target.value) })}
                          className="w-full rounded border border-slate-200 px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-800"
                        />
                      </div>
                      <div>
                        <span className="text-[10px] text-slate-500">Conversions</span>
                        <input
                          type="number"
                          min={0}
                          value={state.conversions}
                          onChange={(e) => setter({ ...state, conversions: Number(e.target.value) })}
                          className="w-full rounded border border-slate-200 px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-800"
                        />
                      </div>
                      <div>
                        <span className="text-[10px] text-slate-500">Spend ({currency})</span>
                        <input
                          type="number"
                          min={0}
                          value={state.spend}
                          onChange={(e) => setter({ ...state, spend: Number(e.target.value) })}
                          className="w-full rounded border border-slate-200 px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-800"
                        />
                      </div>
                      <div className="col-span-2">
                        <span className="text-[10px] text-slate-500">Revenue ({currency})</span>
                        <input
                          type="number"
                          min={0}
                          value={state.revenue}
                          onChange={(e) => setter({ ...state, revenue: Number(e.target.value) })}
                          className="w-full rounded border border-slate-200 px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-800"
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex justify-end gap-2 pt-3">
                <button
                  onClick={() => setShowCreate(false)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  disabled={createMut.isPending}
                  onClick={handleCreate}
                  className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
                >
                  {createMut.isPending ? "Creating..." : "Create Experiment"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Edit Variant Metrics Modal */}
      {editingVar && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl dark:bg-slate-900">
            <h2 className="mb-3 text-base font-bold">
              Update Metrics — {editingVar.variant.name}
            </h2>
            {editVarError && (
              <div className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                {editVarError}
              </div>
            )}
            <div className="grid grid-cols-2 gap-3 text-xs">
              {(["impressions", "clicks", "conversions", "spend", "revenue"] as const).map((k) => (
                <div key={k} className={k === "revenue" ? "col-span-2" : ""}>
                  <label className="mb-1 block font-medium capitalize">{k}</label>
                  <input
                    type="number"
                    min={0}
                    value={editVarForm[k]}
                    onChange={(e) => setEditVarForm({ ...editVarForm, [k]: Number(e.target.value) })}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                  />
                </div>
              ))}
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button
                onClick={() => setEditingVar(null)}
                className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                disabled={updateVarMut.isPending}
                onClick={() => updateVarMut.mutate()}
                className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
              >
                Save Metrics
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
