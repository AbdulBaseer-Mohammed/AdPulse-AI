import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Copy, Download, Pencil, Sparkles, Trash2, X } from "lucide-react";
import { apiFetch } from "../services/api";
import type { AdCreative } from "../types/api";

export const AdStudioPage: React.FC = () => {
  const qc = useQueryClient();
  const [form, setForm] = useState({
    product: "UrbanStep TrailRun Pro",
    brand: "UrbanStep Shoes",
    product_category: "Running & Trail Footwear",
    industry: "E-Commerce Footwear",
    description:
      "Lightweight all-terrain running sneakers with responsive foam and wet-rock traction.",
    benefits: "30-day wear guarantee, pan-India free shipping, breathable knit upper",
    audience: "Active Runners & Sneaker Enthusiasts (22-45)",
    location: "India",
    objective: "conversions",
    platform: "instagram",
    language: "English",
    tone: "persuasive",
  });

  const [formError, setFormError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editHeadlines, setEditHeadlines] = useState<string[]>([]);
  const [editDescriptions, setEditDescriptions] = useState<string[]>([]);

  const creativesQ = useQuery({
    queryKey: ["ad-creatives"],
    queryFn: () => apiFetch<AdCreative[]>("/ad-studio/creatives"),
  });

  const generateMut = useMutation({
    mutationFn: () =>
      apiFetch<AdCreative>("/ad-studio/generate", {
        method: "POST",
        body: JSON.stringify(form),
      }),
    onSuccess: () => {
      setFormError(null);
      qc.invalidateQueries({ queryKey: ["ad-creatives"] });
    },
    onError: (err) => setFormError((err as Error).message),
  });

  const updateMut = useMutation({
    mutationFn: ({ id, output_json }: { id: string; output_json: AdCreative["output_json"] }) =>
      apiFetch<AdCreative>(`/ad-studio/creatives/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ output_json }),
      }),
    onSuccess: () => {
      setEditingId(null);
      qc.invalidateQueries({ queryKey: ["ad-creatives"] });
    },
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => apiFetch(`/ad-studio/creatives/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["ad-creatives"] }),
  });

  const handleGenerate = () => {
    if (form.product.trim().length < 2) {
      setFormError("Product name must be at least 2 characters.");
      return;
    }
    if (form.description.trim().length < 5) {
      setFormError("Product description must be at least 5 characters.");
      return;
    }
    if (form.audience.trim().length < 2) {
      setFormError("Target audience is required.");
      return;
    }
    setFormError(null);
    generateMut.mutate();
  };

  const copyText = (key: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(key);
    setTimeout(() => setCopiedId(null), 1500);
  };

  const exportCreative = (c: AdCreative) => {
    const content = [
      `AdPulse AI Creative Brief (${c.platform.toUpperCase()} | ${c.tone})`,
      `Product: ${String(c.inputs_json?.product || "")}`,
      "",
      "HEADLINES:",
      ...c.output_json.headlines.map((h, i) => `  ${i + 1}. ${h}`),
      "",
      "PRIMARY AD TEXT:",
      ...(c.output_json.primary_ad_text || []).map((t, i) => `  ${i + 1}. ${t}`),
      "",
      "DESCRIPTIONS:",
      ...c.output_json.descriptions.map((d, i) => `  ${i + 1}. ${d}`),
      "",
      "CAPTIONS:",
      ...(c.output_json.captions || []).map((cap, i) => `  ${i + 1}. ${cap}`),
      "",
      `CTAs: ${c.output_json.ctas.join(", ")}`,
      `Hashtags: ${c.output_json.hashtags.join(" ")}`,
      "",
      `Strategy: ${c.output_json.creative_strategy}`,
    ].join("\n");

    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `adpulse_creative_${c.platform}_${c.id.slice(0, 6)}.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const startEdit = (c: AdCreative) => {
    setEditingId(c.id);
    setEditHeadlines([...c.output_json.headlines]);
    setEditDescriptions([...c.output_json.descriptions]);
  };

  const renderSourceBadge = (c: AdCreative) => {
    const src = String(c.inputs_json?.ai_source || "simulated_demo");
    if (src === "openai") {
      return (
        <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
          OpenAI
        </span>
      );
    }
    if (src === "fallback_openai_error") {
      return (
        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
          Simulated Fallback
        </span>
      );
    }
    return (
      <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] font-semibold text-indigo-800">
        Simulated Demo AI
      </span>
    );
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white">AI Creative Studio</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Generate, edit, save, copy, and export structured ad copy tailored by channel and tone.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
        {/* Product Information Form */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 lg:col-span-2">
          <h2 className="mb-4 text-base font-semibold text-slate-900 dark:text-white">
            Product &amp; Campaign Brief
          </h2>

          {formError && (
            <div className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {formError}
            </div>
          )}

          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block font-medium">Product Name *</label>
                <input
                  value={form.product}
                  onChange={(e) => setForm({ ...form, product: e.target.value })}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium">Brand *</label>
                <input
                  value={form.brand}
                  onChange={(e) => setForm({ ...form, brand: e.target.value })}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block font-medium">Product Category</label>
                <input
                  value={form.product_category}
                  onChange={(e) => setForm({ ...form, product_category: e.target.value })}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium">Campaign Objective</label>
                <select
                  value={form.objective}
                  onChange={(e) => setForm({ ...form, objective: e.target.value })}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                >
                  <option value="conversions">Conversions</option>
                  <option value="traffic">Website Traffic</option>
                  <option value="leads">Lead Generation</option>
                  <option value="awareness">Brand Awareness</option>
                </select>
              </div>
            </div>

            <div>
              <label className="mb-1 block font-medium">Product Description *</label>
              <textarea
                rows={2}
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
              />
            </div>

            <div>
              <label className="mb-1 block font-medium">Key Product Benefits</label>
              <input
                value={form.benefits}
                onChange={(e) => setForm({ ...form, benefits: e.target.value })}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block font-medium">Target Audience *</label>
                <input
                  value={form.audience}
                  onChange={(e) => setForm({ ...form, audience: e.target.value })}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="mb-1 block font-medium">Target Geography</label>
                <input
                  value={form.location}
                  onChange={(e) => setForm({ ...form, location: e.target.value })}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block font-medium">Advertising Platform</label>
                <select
                  value={form.platform}
                  onChange={(e) => setForm({ ...form, platform: e.target.value })}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                >
                  <option value="instagram">Instagram</option>
                  <option value="facebook">Facebook</option>
                  <option value="google_ads">Google Ads</option>
                  <option value="linkedin">LinkedIn</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block font-medium">Tone</label>
                <select
                  value={form.tone}
                  onChange={(e) => setForm({ ...form, tone: e.target.value })}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                >
                  <option value="professional">Professional</option>
                  <option value="friendly">Friendly</option>
                  <option value="creative">Creative</option>
                  <option value="persuasive">Persuasive</option>
                  <option value="emotional">Emotional</option>
                </select>
              </div>
            </div>

            <button
              onClick={handleGenerate}
              disabled={generateMut.isPending}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-indigo-600 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              <Sparkles className="h-4 w-4" />
              {generateMut.isPending ? "Generating Variations..." : "Generate Ad Content"}
            </button>
          </div>
        </div>

        {/* Saved Creatives & Outputs */}
        <div className="space-y-4 lg:col-span-3">
          {creativesQ.isLoading ? (
            <div className="rounded-xl bg-white p-6 text-sm text-slate-500 dark:bg-slate-900">
              Loading saved creatives...
            </div>
          ) : (creativesQ.data || []).length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500">
              No creatives generated yet. Fill the product brief and click Generate Ad Content.
            </div>
          ) : (
            creativesQ.data!.map((c) => {
              const isEditing = editingId === c.id;
              return (
                <div
                  key={c.id}
                  className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900"
                >
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold uppercase text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                        {c.platform.replace("_", " ")} • {c.tone}
                      </span>
                      {renderSourceBadge(c)}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() => exportCreative(c)}
                        title="Export creative brief"
                        className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                      >
                        <Download className="h-3.5 w-3.5" />
                      </button>
                      {!isEditing ? (
                        <button
                          onClick={() => startEdit(c)}
                          title="Edit creative"
                          className="rounded p-1.5 text-slate-500 hover:bg-indigo-50 hover:text-indigo-700"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                      ) : (
                        <>
                          <button
                            onClick={() =>
                              updateMut.mutate({
                                id: c.id,
                                output_json: {
                                  ...c.output_json,
                                  headlines: editHeadlines,
                                  descriptions: editDescriptions,
                                },
                              })
                            }
                            title="Save edits"
                            className="rounded p-1.5 text-emerald-600 hover:bg-emerald-50"
                          >
                            <Check className="h-3.5 w-3.5" />
                          </button>
                          <button
                            onClick={() => setEditingId(null)}
                            title="Cancel edits"
                            className="rounded p-1.5 text-slate-400 hover:bg-slate-100"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </>
                      )}
                      <button
                        onClick={() => deleteMut.mutate(c.id)}
                        title="Delete creative"
                        className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="space-y-3">
                    <div>
                      <p className="mb-1 text-[11px] font-semibold uppercase text-slate-500">
                        Headlines
                      </p>
                      <div className="space-y-1.5">
                        {c.output_json.headlines.map((h, i) =>
                          isEditing ? (
                            <input
                              key={i}
                              value={editHeadlines[i] || ""}
                              onChange={(e) => {
                                const next = [...editHeadlines];
                                next[i] = e.target.value;
                                setEditHeadlines(next);
                              }}
                              className="w-full rounded border border-indigo-300 px-2.5 py-1 text-xs dark:bg-slate-800"
                            />
                          ) : (
                            <div
                              key={i}
                              className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-1.5 text-xs font-semibold dark:bg-slate-800"
                            >
                              <span>{h}</span>
                              <button
                                onClick={() => copyText(`${c.id}-h-${i}`, h)}
                                className="text-slate-400 hover:text-indigo-600"
                                title="Copy headline"
                              >
                                {copiedId === `${c.id}-h-${i}` ? (
                                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                                ) : (
                                  <Copy className="h-3.5 w-3.5" />
                                )}
                              </button>
                            </div>
                          )
                        )}
                      </div>
                    </div>

                    {c.output_json.primary_ad_text && c.output_json.primary_ad_text.length > 0 && (
                      <div>
                        <p className="mb-1 text-[11px] font-semibold uppercase text-slate-500">
                          Primary Ad Text
                        </p>
                        <div className="space-y-1 text-xs text-slate-700 dark:text-slate-300">
                          {c.output_json.primary_ad_text.map((pt, i) => (
                            <p key={i} className="rounded bg-slate-50 p-2 dark:bg-slate-800/60">
                              {pt}
                            </p>
                          ))}
                        </div>
                      </div>
                    )}

                    <div>
                      <p className="mb-1 text-[11px] font-semibold uppercase text-slate-500">
                        Descriptions
                      </p>
                      <div className="space-y-1 text-xs text-slate-700 dark:text-slate-300">
                        {c.output_json.descriptions.map((d, i) =>
                          isEditing ? (
                            <input
                              key={i}
                              value={editDescriptions[i] || ""}
                              onChange={(e) => {
                                const next = [...editDescriptions];
                                next[i] = e.target.value;
                                setEditDescriptions(next);
                              }}
                              className="w-full rounded border border-indigo-300 px-2.5 py-1 text-xs dark:bg-slate-800"
                            />
                          ) : (
                            <p key={i} className="rounded bg-slate-50 p-2 dark:bg-slate-800/60">
                              {d}
                            </p>
                          )
                        )}
                      </div>
                    </div>

                    {c.output_json.captions && c.output_json.captions.length > 0 && (
                      <div>
                        <p className="mb-1 text-[11px] font-semibold uppercase text-slate-500">
                          Social Captions
                        </p>
                        <div className="space-y-1 text-xs text-slate-600 dark:text-slate-400">
                          {c.output_json.captions.map((cap, i) => (
                            <p key={i}>{cap}</p>
                          ))}
                        </div>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-2">
                      {c.output_json.ctas.map((cta, i) => (
                        <span
                          key={i}
                          className="rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"
                        >
                          CTA: {cta}
                        </span>
                      ))}
                      {c.output_json.hashtags.map((tag, i) => (
                        <span key={i} className="text-[11px] text-indigo-600 dark:text-indigo-400">
                          {tag}
                        </span>
                      ))}
                    </div>

                    <p className="rounded-lg border border-slate-100 bg-slate-50 p-2.5 text-[11px] text-slate-600 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-400">
                      <strong>Strategy:</strong> {c.output_json.creative_strategy}
                    </p>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
