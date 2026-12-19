import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Send } from "lucide-react";
import { apiFetch } from "../services/api";
import type { SupportTicket } from "../types/api";

export const AdminTicketsPage: React.FC = () => {
  const qc = useQueryClient();
  const [statusFilter, setStatusFilter] = useState<string>("");
  const [replyText, setReplyText] = useState<Record<string, string>>({});

  const ticketsQ = useQuery({
    queryKey: ["admin-tickets", statusFilter],
    queryFn: () =>
      apiFetch<SupportTicket[]>(
        statusFilter ? `/support/admin/tickets?status_filter=${statusFilter}` : "/support/admin/tickets"
      ),
  });

  const statusMut = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) =>
      apiFetch(`/support/admin/tickets/${id}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin-tickets"] });
      qc.invalidateQueries({ queryKey: ["admin-overview"] });
    },
  });

  const replyMut = useMutation({
    mutationFn: ({ id, message }: { id: string; message: string }) =>
      apiFetch(`/support/admin/tickets/${id}/reply`, {
        method: "POST",
        body: JSON.stringify({ message }),
      }),
    onSuccess: (_, vars) => {
      setReplyText((prev) => ({ ...prev, [vars.id]: "" }));
      qc.invalidateQueries({ queryKey: ["admin-tickets"] });
      qc.invalidateQueries({ queryKey: ["admin-overview"] });
    },
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
            Support Ticket Management
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Review client support requests, post official responses, and update resolution statuses.
          </p>
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold dark:border-slate-700 dark:bg-slate-900"
        >
          <option value="">All Statuses</option>
          <option value="open">Open</option>
          <option value="in_progress">In Progress</option>
          <option value="resolved">Resolved</option>
          <option value="closed">Closed</option>
        </select>
      </div>

      <div className="space-y-4">
        {(ticketsQ.data || []).length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-400 dark:border-slate-800 dark:bg-slate-900">
            No support tickets match the current filter.
          </div>
        ) : (
          (ticketsQ.data || []).map((t) => (
            <div
              key={t.id}
              className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-white">{t.subject}</h2>
                  <p className="text-xs text-slate-500">
                    <strong>{t.user_name || "Client"}</strong> ({t.user_email}) · {t.organization_name} ·{" "}
                    {t.category} · Priority: <strong className="uppercase">{t.priority}</strong> · Submitted{" "}
                    {new Date(t.created_at).toLocaleString()}
                  </p>
                </div>
                <select
                  value={t.status}
                  onChange={(e) => statusMut.mutate({ id: t.id, status: e.target.value })}
                  className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold dark:border-slate-700 dark:bg-slate-800"
                >
                  <option value="open">Open</option>
                  <option value="in_progress">In Progress</option>
                  <option value="resolved">Resolved</option>
                  <option value="closed">Closed</option>
                </select>
              </div>

              <div className="mt-3 space-y-2 text-xs">
                {t.messages.map((m) => (
                  <div
                    key={m.id}
                    className={`rounded-lg p-2.5 ${
                      m.sender_role === "admin"
                        ? "bg-indigo-50 text-slate-900 dark:bg-indigo-950/50 dark:text-slate-100"
                        : "bg-slate-50 text-slate-700 dark:bg-slate-800/60 dark:text-slate-300"
                    }`}
                  >
                    <span className="font-bold uppercase text-[10px] text-indigo-600">
                      {m.sender_role}
                    </span>{" "}
                    · <span className="text-[10px] text-slate-400">{new Date(m.created_at).toLocaleString()}</span>
                    <p className="mt-1">{m.message}</p>
                  </div>
                ))}
              </div>

              <div className="mt-3 flex gap-2">
                <input
                  value={replyText[t.id] || ""}
                  onChange={(e) => setReplyText((p) => ({ ...p, [t.id]: e.target.value }))}
                  placeholder="Write an admin response to notify the client..."
                  className="flex-1 rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
                />
                <button
                  type="button"
                  disabled={!replyText[t.id]?.trim() || replyMut.isPending}
                  onClick={() => replyMut.mutate({ id: t.id, message: replyText[t.id] })}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                >
                  <Send className="h-3.5 w-3.5" /> Reply
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
