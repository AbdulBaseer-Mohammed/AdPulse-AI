import React, { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { MessageSquarePlus, Send } from "lucide-react";
import { SupportDetailsCard } from "../components/SupportModal";
import { useAuth } from "../context/AuthContext";
import { apiFetch } from "../services/api";
import type { SupportTicket } from "../types/api";

export const SupportPage: React.FC = () => {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [contactName, setContactName] = useState(user?.full_name || "");
  const [contactEmail, setContactEmail] = useState(user?.email || "");
  const [subject, setSubject] = useState("");
  const [category, setCategory] = useState("general");
  const [priority, setPriority] = useState("medium");
  const [message, setMessage] = useState("");
  const [replyText, setReplyText] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  useEffect(() => {
    if (user?.full_name && !contactName) setContactName(user.full_name);
    if (user?.email && !contactEmail) setContactEmail(user.email);
  }, [user]);

  const ticketsQ = useQuery({
    queryKey: ["client-tickets"],
    queryFn: () => apiFetch<SupportTicket[]>("/support/tickets"),
    refetchInterval: 15000,
  });

  const createMut = useMutation({
    mutationFn: () =>
      apiFetch<SupportTicket>("/support/tickets", {
        method: "POST",
        body: JSON.stringify({
          contact_name: contactName,
          contact_email: contactEmail,
          subject,
          category,
          priority,
          message,
        }),
      }),
    onSuccess: () => {
      setSubject("");
      setMessage("");
      setFeedback({ type: "ok", text: "Support request saved and sent to our team." });
      qc.invalidateQueries({ queryKey: ["client-tickets"] });
      qc.invalidateQueries({ queryKey: ["notifications"] });
    },
    onError: (err) => setFeedback({ type: "err", text: (err as Error).message }),
  });

  const replyMut = useMutation({
    mutationFn: ({ id, text }: { id: string; text: string }) =>
      apiFetch<SupportTicket>(`/support/tickets/${id}/messages`, {
        method: "POST",
        body: JSON.stringify({ message: text }),
      }),
    onSuccess: (_, vars) => {
      setReplyText((prev) => ({ ...prev, [vars.id]: "" }));
      qc.invalidateQueries({ queryKey: ["client-tickets"] });
    },
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
          Customer Care & Support Tickets
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Contact official customer support or submit and track support requests.
        </p>
      </div>

      <div className="rounded-xl border border-blue-100 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <h2 className="mb-3 text-base font-semibold text-slate-900 dark:text-white">
          Direct Customer Care
        </h2>
        <SupportDetailsCard compact />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createMut.mutate();
          }}
          className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-2 dark:border-slate-800 dark:bg-slate-900"
        >
          <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-white">
            <MessageSquarePlus className="h-4 w-4 text-indigo-600" />
            Contact Support
          </h2>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium">Name</label>
              <input
                required
                minLength={2}
                value={contactName}
                onChange={(e) => setContactName(e.target.value)}
                placeholder="Your full name"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Email</label>
              <input
                required
                type="email"
                value={contactEmail}
                onChange={(e) => setContactEmail(e.target.value)}
                placeholder="you@company.com"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Subject</label>
            <input
              required
              minLength={3}
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Brief summary of your request"
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="mb-1 block text-xs font-medium">Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
              >
                <option value="general">General</option>
                <option value="campaign_issue">Campaign Issue</option>
                <option value="billing">Billing</option>
                <option value="technical">Technical</option>
                <option value="bug_report">Bug Report</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Priority</label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="urgent">Urgent</option>
              </select>
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Description</label>
            <textarea
              required
              minLength={3}
              rows={4}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Describe your question or issue..."
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
            />
          </div>
          {feedback && (
            <p className={`text-xs ${feedback.type === "ok" ? "text-emerald-600" : "text-red-600"}`}>
              {feedback.text}
            </p>
          )}
          <button
            type="submit"
            disabled={createMut.isPending}
            className="w-full rounded-lg bg-indigo-600 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            {createMut.isPending ? "Submitting..." : "Submit Ticket"}
          </button>
        </form>

        <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-3 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            Your Support Tickets ({ticketsQ.data?.length || 0})
          </h2>
          {ticketsQ.isLoading ? (
            <p className="text-xs text-slate-400">Loading tickets...</p>
          ) : (ticketsQ.data || []).length === 0 ? (
            <p className="py-8 text-center text-xs text-slate-400">No support tickets submitted yet.</p>
          ) : (
            <div className="space-y-3">
              {(ticketsQ.data || []).map((t) => (
                <div
                  key={t.id}
                  className="rounded-xl border border-slate-100 p-3.5 text-xs dark:border-slate-800"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-bold text-slate-900 dark:text-white">{t.subject}</p>
                    <span className="rounded-full bg-indigo-100 px-2.5 py-0.5 text-[11px] font-semibold uppercase text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
                      {t.status.replace("_", " ")}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-slate-400">
                    {t.category.replace("_", " ")} · Priority: {t.priority} · Updated{" "}
                    {new Date(t.updated_at).toLocaleString()}
                  </p>

                  <div className="mt-3 space-y-1.5">
                    {t.messages.map((m) => (
                      <div
                        key={m.id}
                        className={`rounded-lg p-2 ${
                          m.sender_role === "admin"
                            ? "bg-indigo-50 text-slate-800 dark:bg-indigo-950/40 dark:text-slate-200"
                            : "bg-slate-50 text-slate-700 dark:bg-slate-800/60 dark:text-slate-300"
                        }`}
                      >
                        <span className="font-bold uppercase text-[10px] text-indigo-600">
                          {m.sender_role === "admin" ? "Admin Support" : "You"}:
                        </span>{" "}
                        {m.message}
                      </div>
                    ))}
                  </div>

                  {t.status !== "closed" && (
                    <div className="mt-2.5 flex gap-2">
                      <input
                        value={replyText[t.id] || ""}
                        onChange={(e) => setReplyText((p) => ({ ...p, [t.id]: e.target.value }))}
                        placeholder="Add a follow-up message..."
                        className="flex-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                      />
                      <button
                        type="button"
                        disabled={!replyText[t.id]?.trim() || replyMut.isPending}
                        onClick={() => replyMut.mutate({ id: t.id, text: replyText[t.id] })}
                        className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-700 disabled:opacity-50 dark:bg-indigo-600"
                      >
                        <Send className="h-3 w-3" /> Send
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
