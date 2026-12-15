import React, { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Archive,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Info,
  Pause,
  Pencil,
  Play,
  Plus,
  Search,
  Trash2,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { apiFetch } from "../services/api";
import type { Campaign } from "../types/api";
import { validateCampaignForm } from "../utils/campaignValidation";
import { formatMoney } from "../utils/currency";

const WIZARD_STEPS = [
  "Objective",
  "Channel",
  "Audience",
  "Budget & Schedule",
  "Creatives",
  "Review",
];

export const CampaignsPage: React.FC = () => {
  const { activeOrg } = useAuth();
  const currency = activeOrg?.default_currency || "USD";
  const qc = useQueryClient();
  const [searchParams] = useSearchParams();
  const [search, setSearch] = useState(searchParams.get("search") || "");
  const [platform, setPlatform] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [sortBy, setSortBy] = useState<"created_at" | "name" | "total_budget" | "start_date">(
    "created_at"
  );
  const [page, setPage] = useState(1);
  const pageSize = 8;

  const [banner, setBanner] = useState<{ type: "success" | "error"; text: string } | null>(null);

  useEffect(() => {
    const q = searchParams.get("search");
    if (q !== null) setSearch(q);
  }, [searchParams]);

  // 6-step Wizard state
  const [showWizard, setShowWizard] = useState(false);
  const [step, setStep] = useState(0);
  const [confirmed, setConfirmed] = useState(false);
  const [wizardError, setWizardError] = useState<string | null>(null);
  const [form, setForm] = useState({
    name: "",
    product_or_service: "",
    objective: "conversions",
    platform: "google",
    target_audience: "",
    target_location: "India",
    total_budget: 250000,
    daily_budget: 5000,
    start_date: new Date().toISOString().slice(0, 10),
    end_date: "",
    description: "",
  });

  // Edit modal state
  const [editing, setEditing] = useState<Campaign | null>(null);
  const [editError, setEditError] = useState<string | null>(null);
  const [editForm, setEditForm] = useState({
    name: "",
    product_or_service: "",
    platform: "google",
    objective: "conversions",
    target_audience: "",
    target_location: "",
    total_budget: 0,
    daily_budget: 0,
    start_date: "",
    end_date: "",
    description: "",
  });

  // Safe Delete / Archive modal state
  const [deleting, setDeleting] = useState<Campaign | null>(null);

  const invalidateAll = () => {
    qc.invalidateQueries({ queryKey: ["campaigns"] });
    qc.invalidateQueries({ queryKey: ["analytics-overview"] });
    qc.invalidateQueries({ queryKey: ["analytics-trends"] });
    qc.invalidateQueries({ queryKey: ["analytics-platforms"] });
    qc.invalidateQueries({ queryKey: ["budget-pacing"] });
  };

  const campaignsQ = useQuery({
    queryKey: ["campaigns", search, platform, statusFilter, sortBy],
    queryFn: () => {
      const params = new URLSearchParams();
      if (search) params.set("search", search);
      if (platform) params.set("platform", platform);
      if (statusFilter) params.set("status", statusFilter);
      params.set("sort_by", sortBy);
      return apiFetch<{ items: Campaign[]; total: number }>(`/campaigns?${params.toString()}`);
    },
  });

  const createMut = useMutation({
    mutationFn: () =>
      apiFetch<Campaign>("/campaigns", {
        method: "POST",
        body: JSON.stringify({
          ...form,
          currency,
          end_date: form.end_date || null,
          status: "active",
        }),
      }),
    onSuccess: () => {
      invalidateAll();
      setConfirmed(true);
      setBanner({ type: "success", text: `Campaign "${form.name}" created.` });
    },
    onError: (err) => setWizardError((err as Error).message),
  });

  const editMut = useMutation({
    mutationFn: () => {
      if (!editing) throw new Error("No campaign selected");
      return apiFetch<Campaign>(`/campaigns/${editing.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          ...editForm,
          end_date: editForm.end_date || null,
        }),
      });
    },
    onSuccess: (updated) => {
      invalidateAll();
      qc.invalidateQueries({ queryKey: ["campaign-details", updated.id] });
      setEditing(null);
      setBanner({ type: "success", text: `Campaign "${updated.name}" updated.` });
    },
    onError: (err) => setEditError((err as Error).message),
  });

  const statusMut = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) =>
      apiFetch<Campaign>(`/campaigns/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      }),
    onSuccess: (updated) => {
      invalidateAll();
      setBanner({ type: "success", text: `Campaign "${updated.name}" is now ${updated.status}.` });
    },
    onError: (err) => setBanner({ type: "error", text: (err as Error).message }),
  });

  const deleteMut = useMutation({
    mutationFn: ({ id, archiveOnly }: { id: string; archiveOnly: boolean }) =>
      apiFetch(`/campaigns/${id}?archive_only=${archiveOnly}`, { method: "DELETE" }),
    onSuccess: (_, vars) => {
      invalidateAll();
      const name = deleting?.name || "Campaign";
      setDeleting(null);
      setBanner({
        type: "success",
        text: vars.archiveOnly
          ? `"${name}" archived safely.`
          : `"${name}" permanently deleted.`,
      });
    },
    onError: (err) => setBanner({ type: "error", text: (err as Error).message }),
  });

  const allItems = campaignsQ.data?.items || [];
  const totalPages = Math.max(1, Math.ceil(allItems.length / pageSize));
  const pagedItems = allItems.slice((page - 1) * pageSize, page * pageSize);

  const openWizard = () => {
    setStep(0);
    setConfirmed(false);
    setWizardError(null);
    setShowWizard(true);
  };

  const openEdit = (c: Campaign) => {
    setEditError(null);
    setEditForm({
      name: c.name,
      product_or_service: c.product_or_service,
      platform: c.platform,
      objective: c.objective,
      target_audience: c.target_audience || "",
      target_location: c.target_location || "",
      total_budget: Number(c.total_budget),
      daily_budget: Number(c.daily_budget),
      start_date: c.start_date,
      end_date: c.end_date || "",
      description: c.description || "",
    });
    setEditing(c);
  };

  const handleEditSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const err = validateCampaignForm(editForm);
    if (err) {
      setEditError(err);
      return;
    }
    editMut.mutate();
  };

  const nextStep = () => {
    setWizardError(null);
    if (step === 0 && (!form.name.trim() || !form.product_or_service.trim())) {
      setWizardError("Please enter both Campaign Name and Product / Service.");
      return;
    }
    if (step === 3) {
      const err = validateCampaignForm(form);
      if (err) {
        setWizardError(err);
        return;
      }
    }
    setStep((s) => Math.min(WIZARD_STEPS.length - 1, s + 1));
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Campaigns</h1>
          <p className="text-sm text-slate-500">
            Create, edit, pause, resume, archive, or delete internal advertising campaigns.
          </p>
        </div>
        <button
          onClick={openWizard}
          className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700"
        >
          <Plus className="h-4 w-4" />
          New Campaign Wizard
        </button>
      </div>

      {banner && (
        <div
          className={`flex items-center justify-between rounded-xl border px-4 py-2.5 text-xs font-medium ${
            banner.type === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300"
              : "border-red-200 bg-red-50 text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300"
          }`}
        >
          <span>{banner.text}</span>
          <button onClick={() => setBanner(null)} className="ml-3 underline">
            Dismiss
          </button>
        </div>
      )}

      <div className="flex items-center gap-2 rounded-xl border border-indigo-100 bg-indigo-50/60 px-4 py-2.5 text-xs text-indigo-800 dark:border-indigo-900 dark:bg-indigo-950/40 dark:text-indigo-300">
        <Info className="h-4 w-4 shrink-0" />
        <span>
          Campaigns are stored as <strong>internal tracking records</strong> for planning, analytics,
          and optimization — they do not publish live ads to Google or Meta Ads without live OAuth
          API credentials.
        </span>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search campaigns or products..."
            className="w-full rounded-lg border border-slate-200 py-2 pl-9 pr-3 text-sm dark:border-slate-700 dark:bg-slate-800"
          />
        </div>
        <select
          value={platform}
          onChange={(e) => {
            setPlatform(e.target.value);
            setPage(1);
          }}
          className="rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
        >
          <option value="">All Channels</option>
          <option value="google">Google</option>
          <option value="facebook">Facebook</option>
          <option value="instagram">Instagram</option>
          <option value="google_ads">Google Ads</option>
          <option value="meta_ads">Meta Ads</option>
          <option value="linkedin_ads">LinkedIn Ads</option>
          <option value="tiktok_ads">TikTok Ads</option>
        </select>
        <select
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setPage(1);
          }}
          className="rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
        >
          <option value="">All Statuses</option>
          <option value="active">Active</option>
          <option value="paused">Paused</option>
          <option value="draft">Draft</option>
          <option value="archived">Archived</option>
        </select>
        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
          className="rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
        >
          <option value="created_at">Sort: Newest</option>
          <option value="total_budget">Sort: Budget</option>
          <option value="name">Sort: Name</option>
          <option value="start_date">Sort: Start Date</option>
        </select>
      </div>

      {/* Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
        {campaignsQ.isError ? (
          <div className="p-6 text-sm text-red-600">
            Failed to load campaigns: {(campaignsQ.error as Error).message}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-800/60">
                <tr>
                  <th className="px-4 py-3">Campaign</th>
                  <th className="px-4 py-3">Channel</th>
                  <th className="px-4 py-3">Objective</th>
                  <th className="px-4 py-3">Total / Daily Budget</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Source</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {campaignsQ.isLoading ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                      Loading campaigns...
                    </td>
                  </tr>
                ) : pagedItems.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                      No campaigns match your filters. Click <strong>New Campaign Wizard</strong> to
                      create one.
                    </td>
                  </tr>
                ) : (
                  pagedItems.map((c) => (
                    <tr key={c.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-3">
                        <Link
                          to={`/campaigns/${c.id}`}
                          className="font-semibold text-slate-900 hover:text-indigo-600 dark:text-white"
                        >
                          {c.name}
                        </Link>
                        <p className="text-xs text-slate-500">{c.product_or_service}</p>
                      </td>
                      <td className="px-4 py-3 text-xs font-medium uppercase text-slate-600 dark:text-slate-300">
                        {c.platform.replace("_", " ")}
                      </td>
                      <td className="px-4 py-3 text-xs capitalize">{c.objective}</td>
                      <td className="px-4 py-3">
                        <p className="font-medium">{formatMoney(c.total_budget, c.currency || currency, 0)}</p>
                        <p className="text-[11px] text-slate-500">
                          {formatMoney(c.daily_budget, c.currency || currency, 0)} / day
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold capitalize ${
                            c.status === "active"
                              ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"
                              : c.status === "paused"
                              ? "bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-300"
                              : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                          }`}
                        >
                          {c.status}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold uppercase text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
                          {c.is_demo ? "DEMO DATA" : "INTERNAL"}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            onClick={() => openEdit(c)}
                            title="Edit campaign"
                            className="rounded p-1.5 text-slate-500 hover:bg-indigo-50 hover:text-indigo-700"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          {c.status === "active" ? (
                            <button
                              onClick={() => statusMut.mutate({ id: c.id, status: "paused" })}
                              title="Pause campaign"
                              className="rounded p-1.5 text-slate-500 hover:bg-amber-50 hover:text-amber-700"
                            >
                              <Pause className="h-4 w-4" />
                            </button>
                          ) : c.status === "paused" || c.status === "draft" ? (
                            <button
                              onClick={() => statusMut.mutate({ id: c.id, status: "active" })}
                              title="Resume campaign"
                              className="rounded p-1.5 text-slate-500 hover:bg-emerald-50 hover:text-emerald-700"
                            >
                              <Play className="h-4 w-4" />
                            </button>
                          ) : null}
                          <button
                            onClick={() => setDeleting(c)}
                            title="Archive or delete campaign"
                            className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        <div className="flex items-center justify-between border-t border-slate-200 px-4 py-3 text-xs text-slate-500 dark:border-slate-800">
          <span>
            Showing {pagedItems.length} of {allItems.length} campaigns
          </span>
          <div className="flex items-center gap-1">
            <button
              disabled={page <= 1}
              onClick={() => setPage((p) => p - 1)}
              className="rounded border border-slate-200 px-2 py-1 disabled:opacity-40"
            >
              Prev
            </button>
            <span className="px-2">
              {page} / {totalPages}
            </span>
            <button
              disabled={page >= totalPages}
              onClick={() => setPage((p) => p + 1)}
              className="rounded border border-slate-200 px-2 py-1 disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      </div>

      {/* 6-Step Campaign Creation Wizard */}
      {showWizard && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="w-full max-w-2xl rounded-2xl bg-white p-6 shadow-2xl dark:bg-slate-900">
            {confirmed ? (
              <div className="py-8 text-center">
                <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-600" />
                <h2 className="mt-3 text-xl font-bold text-slate-900 dark:text-white">
                  Campaign Created
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  <strong>{form.name}</strong> has been saved as an internal tracking campaign.
                </p>
                <div className="mt-6 flex items-center justify-center gap-3">
                  <Link
                    to="/creative-studio"
                    className="rounded-lg border border-indigo-200 bg-indigo-50 px-4 py-2 text-sm font-semibold text-indigo-700 hover:bg-indigo-100"
                  >
                    Generate Ad Copy with AI
                  </Link>
                  <button
                    onClick={() => setShowWizard(false)}
                    className="rounded-lg bg-indigo-600 px-5 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
                  >
                    Done
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="mb-4 flex items-center justify-between">
                  <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                    Create Campaign — Step {step + 1} of 6: {WIZARD_STEPS[step]}
                  </h2>
                  <button
                    onClick={() => setShowWizard(false)}
                    className="text-xs font-medium text-slate-500 hover:text-slate-900"
                  >
                    Close
                  </button>
                </div>

                <div className="mb-6 grid grid-cols-6 gap-1.5">
                  {WIZARD_STEPS.map((label, idx) => (
                    <div key={label} className="space-y-1">
                      <div
                        className={`h-1.5 rounded-full ${
                          idx <= step ? "bg-indigo-600" : "bg-slate-200 dark:bg-slate-700"
                        }`}
                      />
                      <p className="truncate text-[10px] font-medium text-slate-500">{label}</p>
                    </div>
                  ))}
                </div>

                {wizardError && (
                  <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                    {wizardError}
                  </div>
                )}

                <div className="min-h-[190px] space-y-4">
                  {step === 0 && (
                    <>
                      <div>
                        <label className="mb-1 block text-xs font-medium">Campaign Name *</label>
                        <input
                          value={form.name}
                          onChange={(e) => setForm({ ...form, name: e.target.value })}
                          placeholder="e.g. UrbanStep Monsoon Trail Launch"
                          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="mb-1 block text-xs font-medium">Product / Service *</label>
                          <input
                            value={form.product_or_service}
                            onChange={(e) =>
                              setForm({ ...form, product_or_service: e.target.value })
                            }
                            placeholder="UrbanStep TrailRun Pro"
                            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-xs font-medium">Objective</label>
                          <select
                            value={form.objective}
                            onChange={(e) => setForm({ ...form, objective: e.target.value })}
                            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                          >
                            <option value="conversions">Conversions</option>
                            <option value="leads">Lead Generation</option>
                            <option value="traffic">Website Traffic</option>
                            <option value="awareness">Brand Awareness</option>
                          </select>
                        </div>
                      </div>
                    </>
                  )}

                  {step === 1 && (
                    <div className="grid grid-cols-2 gap-3">
                      {[
                        { id: "google", label: "Google", desc: "Search, Shopping & Display" },
                        { id: "facebook", label: "Facebook", desc: "Feed, Carousel & Retargeting" },
                        { id: "instagram", label: "Instagram", desc: "Reels, Stories & Drops" },
                        { id: "linkedin_ads", label: "LinkedIn", desc: "B2B Sponsored Content" },
                      ].map((ch) => (
                        <button
                          key={ch.id}
                          type="button"
                          onClick={() => setForm({ ...form, platform: ch.id })}
                          className={`rounded-xl border p-4 text-left transition ${
                            form.platform === ch.id
                              ? "border-indigo-600 bg-indigo-50/70 dark:bg-indigo-950/40"
                              : "border-slate-200 hover:border-slate-300 dark:border-slate-700"
                          }`}
                        >
                          <p className="text-sm font-bold text-slate-900 dark:text-white">
                            {ch.label}
                          </p>
                          <p className="text-xs text-slate-500">{ch.desc}</p>
                        </button>
                      ))}
                    </div>
                  )}

                  {step === 2 && (
                    <div className="space-y-3">
                      <div>
                        <label className="mb-1 block text-xs font-medium">Target Audience</label>
                        <input
                          value={form.target_audience}
                          onChange={(e) => setForm({ ...form, target_audience: e.target.value })}
                          placeholder="e.g. Urban Runners & Sneaker Enthusiasts (22-40)"
                          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-medium">Target Geography</label>
                        <input
                          value={form.target_location}
                          onChange={(e) => setForm({ ...form, target_location: e.target.value })}
                          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                        />
                      </div>
                    </div>
                  )}

                  {step === 3 && (
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="mb-1 block text-xs font-medium">
                          Total Budget ({currency})
                        </label>
                        <input
                          type="number"
                          min={0}
                          value={form.total_budget}
                          onChange={(e) =>
                            setForm({ ...form, total_budget: Number(e.target.value) })
                          }
                          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-medium">
                          Daily Budget ({currency})
                        </label>
                        <input
                          type="number"
                          min={0}
                          value={form.daily_budget}
                          onChange={(e) =>
                            setForm({ ...form, daily_budget: Number(e.target.value) })
                          }
                          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-medium">Start Date *</label>
                        <input
                          type="date"
                          value={form.start_date}
                          onChange={(e) => setForm({ ...form, start_date: e.target.value })}
                          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-medium">
                          End Date (optional)
                        </label>
                        <input
                          type="date"
                          value={form.end_date}
                          onChange={(e) => setForm({ ...form, end_date: e.target.value })}
                          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                        />
                      </div>
                    </div>
                  )}

                  {step === 4 && (
                    <div>
                      <label className="mb-1 block text-xs font-medium">
                        Creative Brief / Messaging Notes
                      </label>
                      <textarea
                        rows={4}
                        value={form.description}
                        onChange={(e) => setForm({ ...form, description: e.target.value })}
                        placeholder="Describe your value proposition, primary offer, or generate variations later inside AI Creative Studio..."
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                      />
                    </div>
                  )}

                  {step === 5 && (
                    <div className="space-y-1.5 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs dark:border-slate-700 dark:bg-slate-800">
                      <p>
                        <strong>Name:</strong> {form.name}
                      </p>
                      <p>
                        <strong>Product:</strong> {form.product_or_service}
                      </p>
                      <p>
                        <strong>Channel:</strong> {form.platform.replace("_", " ").toUpperCase()}
                      </p>
                      <p>
                        <strong>Objective:</strong> {form.objective}
                      </p>
                      <p>
                        <strong>Audience:</strong> {form.target_audience || "General"} (
                        {form.target_location})
                      </p>
                      <p>
                        <strong>Budget:</strong> {formatMoney(form.total_budget, currency, 0)} total /{" "}
                        {formatMoney(form.daily_budget, currency, 0)} daily
                      </p>
                      <p>
                        <strong>Schedule:</strong> {form.start_date} → {form.end_date || "Ongoing"}
                      </p>
                    </div>
                  )}
                </div>

                <div className="mt-6 flex items-center justify-between border-t border-slate-200 pt-4 dark:border-slate-800">
                  <button
                    type="button"
                    disabled={step === 0}
                    onClick={() => setStep((s) => s - 1)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold disabled:opacity-40"
                  >
                    <ChevronLeft className="h-4 w-4" /> Back
                  </button>
                  {step < WIZARD_STEPS.length - 1 ? (
                    <button
                      type="button"
                      onClick={nextStep}
                      className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
                    >
                      Next <ChevronRight className="h-4 w-4" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={createMut.isPending}
                      onClick={() => createMut.mutate()}
                      className="rounded-lg bg-emerald-600 px-5 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                    >
                      {createMut.isPending ? "Creating..." : "Confirm & Create Campaign"}
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Edit Campaign Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <form
            onSubmit={handleEditSubmit}
            className="w-full max-w-xl rounded-2xl bg-white p-6 shadow-2xl dark:bg-slate-900"
          >
            <h2 className="mb-4 text-lg font-bold text-slate-900 dark:text-white">
              Edit Campaign
            </h2>
            {editError && (
              <div className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                {editError}
              </div>
            )}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium">Campaign Name *</label>
                <input
                  value={editForm.name}
                  onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Product / Service *</label>
                <input
                  value={editForm.product_or_service}
                  onChange={(e) =>
                    setEditForm({ ...editForm, product_or_service: e.target.value })
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Channel</label>
                <select
                  value={editForm.platform}
                  onChange={(e) => setEditForm({ ...editForm, platform: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                >
                  <option value="google">Google</option>
                  <option value="facebook">Facebook</option>
                  <option value="instagram">Instagram</option>
                  <option value="google_ads">Google Ads</option>
                  <option value="meta_ads">Meta Ads</option>
                  <option value="linkedin_ads">LinkedIn</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Objective</label>
                <select
                  value={editForm.objective}
                  onChange={(e) => setEditForm({ ...editForm, objective: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                >
                  <option value="conversions">Conversions</option>
                  <option value="leads">Lead Generation</option>
                  <option value="traffic">Traffic</option>
                  <option value="awareness">Awareness</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Target Geography</label>
                <input
                  value={editForm.target_location}
                  onChange={(e) => setEditForm({ ...editForm, target_location: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Target Audience</label>
                <input
                  value={editForm.target_audience}
                  onChange={(e) => setEditForm({ ...editForm, target_audience: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Total Budget ({currency})</label>
                <input
                  type="number"
                  min={0}
                  value={editForm.total_budget}
                  onChange={(e) =>
                    setEditForm({ ...editForm, total_budget: Number(e.target.value) })
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Daily Budget ({currency})</label>
                <input
                  type="number"
                  min={0}
                  value={editForm.daily_budget}
                  onChange={(e) =>
                    setEditForm({ ...editForm, daily_budget: Number(e.target.value) })
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Start Date *</label>
                <input
                  type="date"
                  value={editForm.start_date}
                  onChange={(e) => setEditForm({ ...editForm, start_date: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">End Date</label>
                <input
                  type="date"
                  value={editForm.end_date}
                  onChange={(e) => setEditForm({ ...editForm, end_date: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={editMut.isPending}
                className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                {editMut.isPending ? "Saving..." : "Save Changes"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Safe Delete / Archive Confirmation Modal */}
      {deleting && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl dark:bg-slate-900">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              Remove Campaign?
            </h2>
            <p className="mt-2 text-xs text-slate-600 dark:text-slate-400">
              Choose whether to safely <strong>Archive</strong>{" "}
              <span className="font-semibold text-slate-900 dark:text-white">
                {deleting.name}
              </span>{" "}
              (preserves historical metrics) or <strong>Permanently Delete</strong> it and its
              daily records.
            </p>
            <div className="mt-5 flex flex-wrap justify-end gap-2">
              <button
                onClick={() => setDeleting(null)}
                className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold"
              >
                Cancel
              </button>
              {deleting.status !== "archived" && (
                <button
                  disabled={deleteMut.isPending}
                  onClick={() => deleteMut.mutate({ id: deleting.id, archiveOnly: true })}
                  className="inline-flex items-center gap-1 rounded-lg bg-amber-600 px-3 py-2 text-xs font-semibold text-white hover:bg-amber-700"
                >
                  <Archive className="h-3.5 w-3.5" /> Archive Safely
                </button>
              )}
              <button
                disabled={deleteMut.isPending}
                onClick={() => deleteMut.mutate({ id: deleting.id, archiveOnly: false })}
                className="inline-flex items-center gap-1 rounded-lg bg-red-600 px-3 py-2 text-xs font-semibold text-white hover:bg-red-700"
              >
                <Trash2 className="h-3.5 w-3.5" /> Delete Permanently
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
