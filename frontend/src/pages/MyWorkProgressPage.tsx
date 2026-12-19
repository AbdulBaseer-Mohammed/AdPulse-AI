import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Clock,
  Download,
  FileText,
  FolderKanban,
  RefreshCw,
  Users,
} from "lucide-react";
import { apiFetch, getStoredAccessToken, getStoredOrgId } from "../services/api";
import type { WorkProject } from "../types/api";

const API_BASE = import.meta.env.VITE_API_BASE_URL || "http://localhost:8000/api/v1";

const STATUS_BADGES: Record<string, { label: string; cls: string }> = {
  not_started: {
    label: "Not Started",
    cls: "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300",
  },
  in_progress: {
    label: "In Progress",
    cls: "bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300",
  },
  under_review: {
    label: "Under Review",
    cls: "bg-purple-100 text-purple-700 dark:bg-purple-950 dark:text-purple-300",
  },
  waiting_for_client: {
    label: "Waiting for Client",
    cls: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300",
  },
  completed: {
    label: "Completed",
    cls: "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300",
  },
  on_hold: {
    label: "On Hold",
    cls: "bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300",
  },
};

export const MyWorkProgressPage: React.FC = () => {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [downloadErr, setDownloadErr] = useState<string | null>(null);

  const projectsQ = useQuery({
    queryKey: ["client-work-progress"],
    queryFn: () => apiFetch<WorkProject[]>("/work-progress/projects"),
    refetchInterval: 15000,
  });

  const projects = projectsQ.data || [];
  const active = projects.find((p) => p.id === selectedId) || projects[0] || null;

  const handleDownload = async (delivId: string, fileName: string) => {
    setDownloadErr(null);
    try {
      const token = getStoredAccessToken();
      const orgId = getStoredOrgId();
      const res = await fetch(`${API_BASE}/work-progress/deliverables/${delivId}/download`, {
        headers: {
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...(orgId ? { "X-Organization-Id": orgId } : {}),
        },
      });
      if (!res.ok) throw new Error("Failed to download deliverable");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = fileName;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setDownloadErr((err as Error).message);
    }
  };

  if (projectsQ.isLoading) {
    return (
      <div className="space-y-4">
        <div className="h-8 w-64 animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
        <div className="h-44 animate-pulse rounded-xl bg-slate-200 dark:bg-slate-800" />
      </div>
    );
  }

  if (projectsQ.isError) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-5 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300">
        Unable to load work progress: {(projectsQ.error as Error).message}
      </div>
    );
  }

  if (!active) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-10 text-center dark:border-slate-800 dark:bg-slate-900">
        <FolderKanban className="mx-auto mb-3 h-10 w-10 text-slate-400" />
        <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
          No Active Projects Yet
        </h2>
        <p className="mt-1 text-sm text-slate-500">
          When your AdPulse AI team assigns a project, you will see live task progress, milestones, and deliverables here.
        </p>
      </div>
    );
  }

  const badge = STATUS_BADGES[active.status] || STATUS_BADGES.in_progress;
  const completedTasks = active.tasks.filter((t) => t.status === "completed");
  const inProgressTasks = active.tasks.filter((t) => t.status === "in_progress");
  const pendingTasks = active.tasks.filter((t) => t.status === "pending");

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">My Work Progress</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Live task completion, milestones, team updates, and deliverables from your AdPulse AI team.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {projects.length > 1 && (
            <select
              value={active.id}
              onChange={(e) => setSelectedId(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold dark:border-slate-700 dark:bg-slate-900"
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          )}
          <button
            onClick={() => projectsQ.refetch()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${projectsQ.isFetching ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* Project Summary & Real Progress Bar */}
      <div className="rounded-xl border border-blue-100 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-xl font-bold text-slate-900 dark:text-white">{active.name}</h2>
              <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${badge.cls}`}>
                {badge.label}
              </span>
              {active.is_overdue && (
                <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-semibold text-red-700">
                  <AlertTriangle className="h-3 w-3" /> Delayed / Past Target Date
                </span>
              )}
            </div>
            {active.description && (
              <p className="max-w-3xl text-sm text-slate-600 dark:text-slate-400">{active.description}</p>
            )}
          </div>
          <div className="text-right">
            <p className="text-xs font-medium uppercase tracking-wider text-slate-400">
              Overall Completion
            </p>
            <p className="text-3xl font-extrabold text-indigo-600 dark:text-indigo-400">
              {active.completion_pct.toFixed(0)}%
            </p>
            <p className="text-xs text-slate-500">
              {active.completed_tasks} of {active.total_tasks} tasks completed
            </p>
          </div>
        </div>

        <div className="mt-4 h-3 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
          <div
            className="h-full rounded-full bg-indigo-600 transition-all duration-500"
            style={{ width: `${Math.min(100, Math.max(0, active.completion_pct))}%` }}
          />
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 text-xs sm:grid-cols-3">
          <div className="flex items-center gap-2 rounded-lg bg-slate-50 px-3 py-2 dark:bg-slate-800/60">
            <Calendar className="h-4 w-4 text-indigo-600" />
            <span>
              <strong>Start:</strong> {active.start_date}
            </span>
          </div>
          <div className="flex items-center gap-2 rounded-lg bg-slate-50 px-3 py-2 dark:bg-slate-800/60">
            <Clock className="h-4 w-4 text-indigo-600" />
            <span>
              <strong>Expected Delivery:</strong>{" "}
              {active.revised_delivery_date
                ? `${active.revised_delivery_date} (Revised)`
                : active.expected_delivery_date}
            </span>
          </div>
          <div className="flex items-center gap-2 rounded-lg bg-slate-50 px-3 py-2 dark:bg-slate-800/60">
            <Users className="h-4 w-4 text-indigo-600" />
            <span className="truncate">
              <strong>Team:</strong> {active.assigned_team.join(", ") || "Assigned Team"}
            </span>
          </div>
        </div>
      </div>

      {/* Task Checklists: Completed / In Progress / Pending */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {[
          { title: "Completed Tasks", items: completedTasks, icon: CheckCircle2, color: "text-emerald-600" },
          { title: "In Progress", items: inProgressTasks, icon: Clock, color: "text-indigo-600" },
          { title: "Pending Tasks", items: pendingTasks, icon: FolderKanban, color: "text-slate-500" },
        ].map((col) => {
          const Icon = col.icon;
          return (
            <div
              key={col.title}
              className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="mb-3 flex items-center justify-between">
                <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                  <Icon className={`h-4 w-4 ${col.color}`} />
                  {col.title}
                </h3>
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                  {col.items.length}
                </span>
              </div>
              {col.items.length === 0 ? (
                <p className="py-4 text-center text-xs text-slate-400">No tasks in this stage.</p>
              ) : (
                <ul className="space-y-2">
                  {col.items.map((t) => (
                    <li
                      key={t.id}
                      className="rounded-lg border border-slate-100 bg-slate-50/70 p-2.5 text-xs dark:border-slate-800 dark:bg-slate-800/40"
                    >
                      <p className="font-semibold text-slate-900 dark:text-white">{t.title}</p>
                      {t.description && (
                        <p className="mt-0.5 text-[11px] text-slate-500">{t.description}</p>
                      )}
                      <div className="mt-1.5 flex items-center justify-between text-[10px] text-slate-400">
                        <span>{t.milestone_name || "General"}</span>
                        {t.due_date && <span>Due: {t.due_date}</span>}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          );
        })}
      </div>

      {/* Milestones, Updates Timeline, and Deliverables */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <h3 className="mb-3 text-sm font-bold text-slate-900 dark:text-white">
            Milestones & Activity Timeline
          </h3>
          <div className="mb-4 space-y-2.5">
            {active.milestones.map((m) => (
              <div key={m.name} className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="font-medium text-slate-700 dark:text-slate-300">{m.name}</span>
                  <span className="font-semibold text-indigo-600">{m.completion_pct.toFixed(0)}%</span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                  <div className="h-full bg-indigo-500" style={{ width: `${m.completion_pct}%` }} />
                </div>
              </div>
            ))}
          </div>

          <h4 className="mb-2 border-t border-slate-100 pt-3 text-xs font-semibold uppercase tracking-wider text-slate-400 dark:border-slate-800">
            Latest Admin Updates
          </h4>
          <div className="max-h-60 space-y-2 overflow-y-auto">
            {active.updates.map((u) => (
              <div key={u.id} className="rounded-lg border border-slate-100 p-2.5 text-xs dark:border-slate-800">
                <div className="flex items-center justify-between text-[10px] text-slate-400">
                  <span className="font-semibold uppercase text-indigo-600">{u.update_type.replace("_", " ")}</span>
                  <span>{new Date(u.created_at).toLocaleString()}</span>
                </div>
                <p className="mt-1 text-slate-700 dark:text-slate-300">{u.message}</p>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <h3 className="mb-3 text-sm font-bold text-slate-900 dark:text-white">
            Uploaded Deliverables & Documents
          </h3>
          {downloadErr && <p className="mb-2 text-xs text-red-600">{downloadErr}</p>}
          {active.deliverables.length === 0 ? (
            <p className="py-8 text-center text-xs text-slate-400">
              No files or deliverables have been uploaded for this project yet.
            </p>
          ) : (
            <div className="space-y-2">
              {active.deliverables.map((d) => (
                <div
                  key={d.id}
                  className="flex items-center justify-between rounded-lg border border-slate-100 p-3 text-xs dark:border-slate-800"
                >
                  <div className="flex items-center gap-2.5">
                    <FileText className="h-4 w-4 text-indigo-600" />
                    <div>
                      <p className="font-semibold text-slate-900 dark:text-white">{d.title}</p>
                      <p className="text-[11px] text-slate-400">
                        {d.file_name} · {(d.file_size_bytes / 1024).toFixed(1)} KB
                      </p>
                    </div>
                  </div>
                  <button
                    onClick={() => handleDownload(d.id, d.file_name)}
                    className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 px-2.5 py-1.5 font-semibold text-indigo-700 hover:bg-indigo-100 dark:bg-indigo-950 dark:text-indigo-300"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
