import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FolderPlus, Plus, Upload } from "lucide-react";
import { apiFetch } from "../services/api";
import type { AdminClientItem, WorkProject } from "../types/api";

export const AdminWorkManagementPage: React.FC = () => {
  const qc = useQueryClient();
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const [newName, setNewName] = useState("");
  const [newOrgId, setNewOrgId] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [startDate, setStartDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [deliveryDate, setDeliveryDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 21);
    return d.toISOString().slice(0, 10);
  });
  const [taskTitle, setTaskTitle] = useState("");
  const [taskMilestone, setTaskMilestone] = useState("Phase 1: Strategy & Creative");
  const [noteText, setNoteText] = useState("");
  const [delivTitle, setDelivTitle] = useState("");
  const [delivFile, setDelivFile] = useState<File | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const clientsQ = useQuery({
    queryKey: ["admin-clients"],
    queryFn: () => apiFetch<AdminClientItem[]>("/admin/clients"),
  });

  const projectsQ = useQuery({
    queryKey: ["admin-work-projects"],
    queryFn: () => apiFetch<WorkProject[]>("/admin/work/projects"),
  });

  const projects = projectsQ.data || [];
  const active = projects.find((p) => p.id === selectedId) || projects[0] || null;
  const orgOptions = (clientsQ.data || []).filter((c) => c.organization_id);

  const invalidateAll = () => {
    qc.invalidateQueries({ queryKey: ["admin-work-projects"] });
    qc.invalidateQueries({ queryKey: ["client-work-progress"] });
    qc.invalidateQueries({ queryKey: ["admin-overview"] });
    qc.invalidateQueries({ queryKey: ["notifications"] });
  };

  const createProjectMut = useMutation({
    mutationFn: () => {
      const targetOrgId = newOrgId || orgOptions[0]?.organization_id;
      const clientUser = orgOptions.find((o) => o.organization_id === targetOrgId);
      return apiFetch<WorkProject>("/admin/work/projects", {
        method: "POST",
        body: JSON.stringify({
          organization_id: targetOrgId,
          client_user_id: clientUser?.id || null,
          name: newName,
          description: newDesc,
          status: "in_progress",
          start_date: startDate,
          expected_delivery_date: deliveryDate,
          assigned_team: ["AdPulse Delivery Lead"],
          initial_tasks: [
            { title: "Kickoff & Audit", status: "completed", milestone_name: "Phase 1: Discovery" },
            { title: "Campaign Execution", status: "in_progress", milestone_name: "Phase 2: Execution" },
            { title: "Performance Review", status: "pending", milestone_name: "Phase 3: Reporting" },
          ],
        }),
      });
    },
    onSuccess: (p) => {
      setNewName("");
      setNewDesc("");
      setSelectedId(p.id);
      setFeedback(`Project '${p.name}' created and client notified.`);
      invalidateAll();
    },
    onError: (err) => setFeedback((err as Error).message),
  });

  const updateProjectMut = useMutation({
    mutationFn: (payload: { id: string; status?: string; revised_delivery_date?: string }) =>
      apiFetch(`/admin/work/projects/${payload.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          status: payload.status,
          revised_delivery_date: payload.revised_delivery_date || undefined,
        }),
      }),
    onSuccess: () => {
      setFeedback("Project status updated and client notified.");
      invalidateAll();
    },
  });

  const updateTaskMut = useMutation({
    mutationFn: ({ taskId, status }: { taskId: string; status: string }) =>
      apiFetch(`/admin/work/tasks/${taskId}`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      }),
    onSuccess: () => {
      setFeedback("Task progress saved & completion percentage recalculated.");
      invalidateAll();
    },
  });

  const addTaskMut = useMutation({
    mutationFn: () =>
      apiFetch(`/admin/work/projects/${active!.id}/tasks`, {
        method: "POST",
        body: JSON.stringify({
          title: taskTitle,
          milestone_name: taskMilestone,
          status: "pending",
        }),
      }),
    onSuccess: () => {
      setTaskTitle("");
      setFeedback("Task added.");
      invalidateAll();
    },
  });

  const postUpdateMut = useMutation({
    mutationFn: () =>
      apiFetch(`/admin/work/projects/${active!.id}/updates`, {
        method: "POST",
        body: JSON.stringify({ update_type: "announcement", message: noteText }),
      }),
    onSuccess: () => {
      setNoteText("");
      setFeedback("Announcement posted and client notified.");
      invalidateAll();
    },
  });

  const uploadDelivMut = useMutation({
    mutationFn: () => {
      const fd = new FormData();
      fd.append("title", delivTitle || delivFile!.name);
      fd.append("file", delivFile!);
      return apiFetch(`/admin/work/projects/${active!.id}/deliverables`, {
        method: "POST",
        body: fd,
      });
    },
    onSuccess: () => {
      setDelivTitle("");
      setDelivFile(null);
      setFeedback("Deliverable uploaded and shared with client.");
      invalidateAll();
    },
    onError: (err) => setFeedback((err as Error).message),
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
          Admin Work Management
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Assign client projects, manage tasks & milestones, upload deliverables, and trigger real-time client notifications.
        </p>
      </div>

      {feedback && (
        <div className="rounded-lg border border-indigo-200 bg-indigo-50 px-4 py-2 text-xs font-medium text-indigo-800 dark:border-indigo-900 dark:bg-indigo-950/40 dark:text-indigo-200">
          {feedback}
        </div>
      )}

      {/* Create New Project */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          createProjectMut.mutate();
        }}
        className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:grid-cols-2 lg:grid-cols-4 dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="sm:col-span-2 lg:col-span-4 flex items-center gap-2 text-sm font-bold">
          <FolderPlus className="h-4 w-4 text-indigo-600" /> Create Client Project
        </div>
        <select
          value={newOrgId || orgOptions[0]?.organization_id || ""}
          onChange={(e) => setNewOrgId(e.target.value)}
          className="rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
        >
          {orgOptions.map((o) => (
            <option key={o.id} value={o.organization_id!}>
              {o.organization_name} ({o.email})
            </option>
          ))}
        </select>
        <input
          required
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          placeholder="Project Name"
          className="rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
        />
        <input
          type="date"
          value={startDate}
          onChange={(e) => setStartDate(e.target.value)}
          className="rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
        />
        <input
          type="date"
          value={deliveryDate}
          onChange={(e) => setDeliveryDate(e.target.value)}
          className="rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
        />
        <input
          value={newDesc}
          onChange={(e) => setNewDesc(e.target.value)}
          placeholder="Project description & scope..."
          className="sm:col-span-2 lg:col-span-3 rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
        />
        <button
          type="submit"
          disabled={createProjectMut.isPending}
          className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
        >
          {createProjectMut.isPending ? "Creating..." : "Assign Project"}
        </button>
      </form>

      {/* Active Project Workspace */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-sm font-bold">All Client Projects ({projects.length})</h2>
          {projects.map((p) => (
            <button
              key={p.id}
              onClick={() => setSelectedId(p.id)}
              className={`w-full rounded-lg border p-3 text-left text-xs transition ${
                active?.id === p.id
                  ? "border-indigo-500 bg-indigo-50 dark:bg-indigo-950/40"
                  : "border-slate-100 hover:bg-slate-50 dark:border-slate-800"
              }`}
            >
              <div className="flex justify-between font-bold">
                <span className="truncate">{p.name}</span>
                <span className="text-indigo-600">{p.completion_pct.toFixed(0)}%</span>
              </div>
              <p className="mt-0.5 text-[11px] text-slate-500">
                {p.organization_name} · {p.status.replace("_", " ")}
              </p>
            </button>
          ))}
        </div>

        {active && (
          <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-2 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
              <div>
                <h2 className="text-lg font-bold">{active.name}</h2>
                <p className="text-xs text-slate-500">
                  Progress: <strong>{active.completion_pct.toFixed(0)}%</strong> ({active.completed_tasks}/
                  {active.total_tasks} tasks completed)
                </p>
              </div>
              <select
                value={active.status}
                onChange={(e) => updateProjectMut.mutate({ id: active.id, status: e.target.value })}
                className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold dark:border-slate-700 dark:bg-slate-800"
              >
                <option value="not_started">Not Started</option>
                <option value="in_progress">In Progress</option>
                <option value="under_review">Under Review</option>
                <option value="waiting_for_client">Waiting for Client</option>
                <option value="completed">Completed</option>
                <option value="on_hold">On Hold</option>
              </select>
            </div>

            {/* Tasks */}
            <div className="space-y-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">Tasks</h3>
              {active.tasks.map((t) => (
                <div
                  key={t.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-100 px-3 py-2 text-xs dark:border-slate-800"
                >
                  <div>
                    <p className="font-semibold">{t.title}</p>
                    <p className="text-[11px] text-slate-400">{t.milestone_name || "General"}</p>
                  </div>
                  <select
                    value={t.status}
                    onChange={(e) => updateTaskMut.mutate({ taskId: t.id, status: e.target.value })}
                    className="rounded-md border border-slate-200 px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-800"
                  >
                    <option value="pending">Pending</option>
                    <option value="in_progress">In Progress</option>
                    <option value="completed">Completed</option>
                  </select>
                </div>
              ))}

              <div className="flex flex-wrap gap-2 pt-2">
                <input
                  value={taskTitle}
                  onChange={(e) => setTaskTitle(e.target.value)}
                  placeholder="New task title..."
                  className="flex-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                />
                <input
                  value={taskMilestone}
                  onChange={(e) => setTaskMilestone(e.target.value)}
                  placeholder="Milestone name"
                  className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                />
                <button
                  type="button"
                  disabled={!taskTitle.trim()}
                  onClick={() => addTaskMut.mutate()}
                  className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white dark:bg-indigo-600"
                >
                  <Plus className="h-3.5 w-3.5" /> Add Task
                </button>
              </div>
            </div>

            {/* Announcement & Deliverable Upload */}
            <div className="grid grid-cols-1 gap-4 border-t border-slate-100 pt-4 sm:grid-cols-2 dark:border-slate-800">
              <div className="space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  Post Client Update
                </h3>
                <textarea
                  rows={2}
                  value={noteText}
                  onChange={(e) => setNoteText(e.target.value)}
                  placeholder="Share progress note or delay notice..."
                  className="w-full rounded-lg border border-slate-200 p-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                />
                <button
                  type="button"
                  disabled={!noteText.trim()}
                  onClick={() => postUpdateMut.mutate()}
                  className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
                >
                  Post Update & Notify Client
                </button>
              </div>

              <div className="space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  Upload Deliverable
                </h3>
                <input
                  value={delivTitle}
                  onChange={(e) => setDelivTitle(e.target.value)}
                  placeholder="Deliverable title (e.g. Creative Deck)"
                  className="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                />
                <input
                  type="file"
                  onChange={(e) => setDelivFile(e.target.files?.[0] || null)}
                  className="w-full text-xs"
                />
                <button
                  type="button"
                  disabled={!delivFile || uploadDelivMut.isPending}
                  onClick={() => uploadDelivMut.mutate()}
                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
                >
                  <Upload className="h-3.5 w-3.5" /> Upload Deliverable
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
