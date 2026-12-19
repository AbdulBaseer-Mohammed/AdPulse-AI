import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Pause, Play, RefreshCw, ShieldAlert } from "lucide-react";
import { apiFetch } from "../services/api";

interface DraftItem {
  id: string;
  ad_account_id?: string | null;
  name: string;
  objective: string;
  budget_type: string;
  budget_amount: number;
  currency: string;
  start_date: string;
  end_date?: string | null;
  placements: string[];
  creative_json: {
    headline?: string;
    primary_text?: string;
    description?: string;
    cta?: string;
    link_url?: string;
  };
  publish_status: string;
  meta_campaign_id?: string | null;
  delivery_status?: string | null;
  last_error?: string | null;
}

export const CampaignBuilderPage: React.FC = () => {
  const qc = useQueryClient();
  const [name, setName] = useState("");
  const [objective, setObjective] = useState("OUTCOME_TRAFFIC");
  const [budgetType, setBudgetType] = useState<"daily" | "lifetime">("daily");
  const [budgetAmount, setBudgetAmount] = useState("500");
  const [startDate, setStartDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [endDate, setEndDate] = useState("");
  const [countries, setCountries] = useState("IN");
  const [headline, setHeadline] = useState("");
  const [primaryText, setPrimaryText] = useState("");
  const [cta, setCta] = useState("LEARN_MORE");
  const [linkUrl, setLinkUrl] = useState("https://");
  const [placements, setPlacements] = useState<string[]>(["Facebook Feed", "Instagram Feed", "Instagram Reels"]);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [confirmDraftId, setConfirmDraftId] = useState<string | null>(null);

  const metaStatusQ = useQuery({
    queryKey: ["meta-status"],
    queryFn: () =>
      apiFetch<{ status: string; ad_account_id?: string; currency?: string; connected_account_name?: string }>(
        "/meta/status"
      ),
  });

  const draftsQ = useQuery({
    queryKey: ["meta-builder-drafts"],
    queryFn: () => apiFetch<DraftItem[]>("/meta/builder/drafts"),
  });

  const saveDraftMut = useMutation({
    mutationFn: () =>
      apiFetch("/meta/builder/drafts", {
        method: "POST",
        body: JSON.stringify({
          name,
          objective,
          budget_type: budgetType,
          budget_amount: Number(budgetAmount),
          currency: metaStatusQ.data?.currency || "INR",
          start_date: startDate,
          end_date: endDate || null,
          ad_account_id: metaStatusQ.data?.ad_account_id || null,
          targeting_json: {
            geo_locations: {
              countries: countries.split(",").map((s) => s.trim().toUpperCase()).filter(Boolean),
            },
          },
          placements,
          creative_json: {
            headline,
            primary_text: primaryText,
            cta,
            link_url: linkUrl,
          },
        }),
      }),
    onSuccess: () => {
      setName("");
      setHeadline("");
      setPrimaryText("");
      setFeedback("Campaign draft saved securely in PAUSED-ready draft state.");
      qc.invalidateQueries({ queryKey: ["meta-builder-drafts"] });
    },
    onError: (err) => setFeedback((err as Error).message),
  });

  const publishPausedMut = useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/meta/builder/drafts/${id}/publish-paused`, {
        method: "POST",
        body: JSON.stringify({ confirmed: true }),
      }),
    onSuccess: () => {
      setConfirmDraftId(null);
      setFeedback("Created on Meta in PAUSED status. Review before activating.");
      qc.invalidateQueries({ queryKey: ["meta-builder-drafts"] });
    },
    onError: (err) => setFeedback((err as Error).message),
  });

  const activateMut = useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/meta/builder/drafts/${id}/activate`, {
        method: "POST",
        body: JSON.stringify({ confirmed: true }),
      }),
    onSuccess: () => {
      setFeedback("Activation request sent to Meta.");
      qc.invalidateQueries({ queryKey: ["meta-builder-drafts"] });
    },
    onError: (err) => setFeedback((err as Error).message),
  });

  const pauseMut = useMutation({
    mutationFn: (id: string) => apiFetch(`/meta/builder/drafts/${id}/pause`, { method: "POST" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["meta-builder-drafts"] }),
  });

  const isMetaConnected = metaStatusQ.data?.status === "connected";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
            Meta Campaign Builder
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Prepare Campaign → Ad Set → Creative → Ad drafts. All Meta objects are created in{" "}
            <strong>PAUSED</strong> status first and require explicit approval to activate.
          </p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs dark:border-slate-800 dark:bg-slate-900">
          {isMetaConnected ? (
            <span className="font-semibold text-emerald-700 dark:text-emerald-400">
              Account: {metaStatusQ.data?.connected_account_name} ({metaStatusQ.data?.ad_account_id})
            </span>
          ) : (
            <span className="font-semibold text-amber-700 dark:text-amber-400">
              Meta Account Not Connected (Drafts Only)
            </span>
          )}
        </div>
      </div>

      {feedback && (
        <div className="rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2.5 text-xs font-medium text-indigo-900 dark:border-indigo-900 dark:bg-indigo-950/40 dark:text-indigo-200">
          {feedback}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            saveDraftMut.mutate();
          }}
          className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-3 dark:border-slate-800 dark:bg-slate-900"
        >
          <h2 className="text-base font-bold">1. Configure Draft & Ad Preview</h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Campaign Name"
              className="rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
            />
            <select
              value={objective}
              onChange={(e) => setObjective(e.target.value)}
              className="rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
            >
              <option value="OUTCOME_TRAFFIC">Traffic (OUTCOME_TRAFFIC)</option>
              <option value="OUTCOME_SALES">Sales (OUTCOME_SALES)</option>
              <option value="OUTCOME_LEADS">Leads (OUTCOME_LEADS)</option>
              <option value="OUTCOME_AWARENESS">Awareness (OUTCOME_AWARENESS)</option>
              <option value="OUTCOME_ENGAGEMENT">Engagement (OUTCOME_ENGAGEMENT)</option>
            </select>
            <select
              value={budgetType}
              onChange={(e) => setBudgetType(e.target.value as "daily" | "lifetime")}
              className="rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
            >
              <option value="daily">Daily Budget</option>
              <option value="lifetime">Lifetime Budget</option>
            </select>
            <input
              required
              type="number"
              min="1"
              step="0.01"
              value={budgetAmount}
              onChange={(e) => setBudgetAmount(e.target.value)}
              placeholder={`Amount (${metaStatusQ.data?.currency || "INR"})`}
              className="rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
            />
            <input
              required
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
            />
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              placeholder="End Date"
              className="rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
            />
            <input
              value={countries}
              onChange={(e) => setCountries(e.target.value)}
              placeholder="Country codes (e.g. IN, US)"
              className="rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
            />
            <select
              value={cta}
              onChange={(e) => setCta(e.target.value)}
              className="rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
            >
              <option value="LEARN_MORE">Learn More</option>
              <option value="SHOP_NOW">Shop Now</option>
              <option value="SIGN_UP">Sign Up</option>
              <option value="GET_QUOTE">Get Quote</option>
            </select>
          </div>
          <input
            required
            value={headline}
            onChange={(e) => setHeadline(e.target.value)}
            placeholder="Ad Headline"
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
          />
          <textarea
            required
            rows={2}
            value={primaryText}
            onChange={(e) => setPrimaryText(e.target.value)}
            placeholder="Primary Ad Text"
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
          />
          <input
            required
            type="url"
            value={linkUrl}
            onChange={(e) => setLinkUrl(e.target.value)}
            placeholder="Landing Page URL (https://...)"
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
          />
          <div className="flex flex-wrap gap-2 text-xs">
            {["Facebook Feed", "Instagram Feed", "Instagram Reels", "Instagram Stories"].map((pl) => (
              <label key={pl} className="inline-flex items-center gap-1.5 rounded border px-2.5 py-1 dark:border-slate-700">
                <input
                  type="checkbox"
                  checked={placements.includes(pl)}
                  onChange={(e) =>
                    setPlacements((prev) =>
                      e.target.checked ? [...prev, pl] : prev.filter((x) => x !== pl)
                    )
                  }
                />
                {pl}
              </label>
            ))}
          </div>
          <button
            type="submit"
            disabled={saveDraftMut.isPending}
            className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
          >
            {saveDraftMut.isPending ? "Saving..." : "Save Campaign Draft"}
          </button>
        </form>

        {/* Live Placement Preview */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-2 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="mb-3 text-sm font-bold">Ad Placement Preview</h2>
          <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-700">
            <p className="text-xs font-bold text-slate-900 dark:text-white">
              {metaStatusQ.data?.connected_account_name || "Your Brand Page"} ·{" "}
              <span className="font-normal text-slate-400">Sponsored</span>
            </p>
            <p className="mt-2 text-xs text-slate-700 dark:text-slate-300">
              {primaryText || "Your primary advertising text will appear here..."}
            </p>
            <div className="mt-3 flex h-32 items-center justify-center rounded-lg bg-slate-100 text-xs text-slate-400 dark:bg-slate-800">
              Ad Creative Media Placeholder ({placements.join(", ")})
            </div>
            <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2.5 dark:border-slate-800">
              <div>
                <p className="text-xs font-bold text-slate-900 dark:text-white">
                  {headline || "Advertisement Headline"}
                </p>
                <p className="text-[11px] text-slate-400 truncate max-w-[180px]">{linkUrl}</p>
              </div>
              <span className="rounded bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white dark:bg-indigo-600">
                {cta.replace("_", " ")}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Saved Drafts & PAUSED-First Publishing */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <h2 className="mb-3 text-base font-bold">Campaign Drafts & Meta Submissions</h2>
        {(draftsQ.data || []).length === 0 ? (
          <p className="py-6 text-center text-xs text-slate-400">No Meta campaign drafts created yet.</p>
        ) : (
          <div className="space-y-3">
            {draftsQ.data!.map((d) => (
              <div
                key={d.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-100 p-4 text-xs dark:border-slate-800"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold text-slate-900 dark:text-white">{d.name}</span>
                    <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] font-bold uppercase text-indigo-700">
                      {d.publish_status}
                    </span>
                    {d.delivery_status && (
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                        Meta: {d.delivery_status}
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-slate-500">
                    {d.objective} · {d.budget_type} {d.budget_amount} {d.currency} · Start: {d.start_date}
                    {d.meta_campaign_id ? ` · Meta ID: ${d.meta_campaign_id}` : ""}
                  </p>
                  {d.last_error && <p className="mt-1 text-red-600">Error: {d.last_error}</p>}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {!d.meta_campaign_id && (
                    <>
                      {confirmDraftId === d.id ? (
                        <div className="flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-amber-900">
                          <ShieldAlert className="h-3.5 w-3.5" />
                          <span>Create in PAUSED status?</span>
                          <button
                            disabled={!isMetaConnected || publishPausedMut.isPending}
                            onClick={() => publishPausedMut.mutate(d.id)}
                            className="rounded bg-indigo-600 px-2.5 py-1 font-semibold text-white disabled:opacity-50"
                          >
                            Confirm Create (PAUSED)
                          </button>
                          <button
                            onClick={() => setConfirmDraftId(null)}
                            className="text-slate-500 hover:underline"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          disabled={!isMetaConnected}
                          onClick={() => setConfirmDraftId(d.id)}
                          className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 font-semibold text-white disabled:opacity-40"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" /> Submit to Meta (PAUSED)
                        </button>
                      )}
                    </>
                  )}
                  {d.meta_campaign_id && d.publish_status === "paused" && (
                    <button
                      onClick={() => {
                        if (window.confirm("Explicitly activate this live Meta campaign and begin ad spend?")) {
                          activateMut.mutate(d.id);
                        }
                      }}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 font-semibold text-white"
                    >
                      <Play className="h-3.5 w-3.5" /> Activate Campaign
                    </button>
                  )}
                  {d.meta_campaign_id && d.publish_status === "active" && (
                    <button
                      onClick={() => pauseMut.mutate(d.id)}
                      className="inline-flex items-center gap-1 rounded-lg bg-amber-600 px-3 py-1.5 font-semibold text-white"
                    >
                      <Pause className="h-3.5 w-3.5" /> Pause Campaign
                    </button>
                  )}
                  {d.meta_campaign_id && (
                    <button
                      onClick={() =>
                        apiFetch(`/meta/builder/drafts/${d.id}/delivery-status`).then(() =>
                          qc.invalidateQueries({ queryKey: ["meta-builder-drafts"] })
                        )
                      }
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 font-medium dark:border-slate-700"
                    >
                      <RefreshCw className="h-3 w-3" /> Sync Status
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
