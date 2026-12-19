import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bot, Loader2, RotateCcw, Send, Sparkles, Trash2 } from "lucide-react";
import { apiFetch } from "../services/api";

interface ConvItem {
  id: string;
  title: string;
  created_at: string;
  messages: Array<{
    id: string;
    role: string;
    content: string;
    tool_context: {
      ai_source?: string;
      data_sources_used?: string[];
      disclaimer?: string;
    };
    created_at: string;
  }>;
}

const SUGGESTED_QUESTIONS = [
  "Which campaign is performing best?",
  "Which campaign has the lowest ROAS?",
  "Why are conversions decreasing?",
  "Which advertising channel performs best?",
  "Which campaigns are overspending?",
  "How can I improve ROAS and reduce CPC?",
];

export const AssistantPage: React.FC = () => {
  const qc = useQueryClient();
  const [selectedConvId, setSelectedConvId] = useState<string | null>(null);
  const [input, setInput] = useState("");
  const [lastPrompt, setLastPrompt] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const statusQ = useQuery({
    queryKey: ["assistant-status"],
    queryFn: () =>
      apiFetch<{ demo_mode: boolean; openai_model: string; live_ai_enabled: boolean; mode_label: string }>(
        "/assistant/status"
      ),
  });

  const convsQ = useQuery({
    queryKey: ["assistant-conversations"],
    queryFn: () => apiFetch<ConvItem[]>("/assistant/conversations"),
  });

  const deleteConvMut = useMutation({
    mutationFn: (id: string) => apiFetch(`/assistant/conversations/${id}`, { method: "DELETE" }),
    onSuccess: (_, id) => {
      if (selectedConvId === id) setSelectedConvId(null);
      qc.invalidateQueries({ queryKey: ["assistant-conversations"] });
    },
  });

  const chatMut = useMutation({
    mutationFn: (message: string) =>
      apiFetch<{ conversation_id: string }>("/assistant/chat", {
        method: "POST",
        body: JSON.stringify({ conversation_id: selectedConvId, message }),
      }),
    onSuccess: (res) => {
      setErrorMsg(null);
      setSelectedConvId(res.conversation_id);
      setInput("");
      qc.invalidateQueries({ queryKey: ["assistant-conversations"] });
    },
    onError: (err) => setErrorMsg((err as Error).message),
  });

  const conversations = convsQ.data || [];
  const activeConv =
    conversations.find((c) => c.id === selectedConvId) || conversations[0] || null;

  const sendQuestion = (text: string) => {
    if (!text.trim() || chatMut.isPending) return;
    setErrorMsg(null);
    setLastPrompt(text.trim());
    chatMut.mutate(text.trim());
  };

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    sendQuestion(input);
  };

  const renderSourceBadge = (source?: string) => {
    if (source === "openai") {
      return (
        <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
          OpenAI
        </span>
      );
    }
    if (source === "fallback_openai_error") {
      return (
        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800 dark:bg-amber-950 dark:text-amber-300">
          Simulated Fallback (OpenAI Unavailable)
        </span>
      );
    }
    return (
      <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] font-semibold text-indigo-800 dark:bg-indigo-950 dark:text-indigo-300">
        Workspace AI
      </span>
    );
  };

  return (
    <div className="space-y-4">
      {/* AI Engine Status + Suggested Questions */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500">
            <Sparkles className="h-3.5 w-3.5 text-indigo-600" /> Ask Copilot:
          </span>
          {SUGGESTED_QUESTIONS.map((q) => (
            <button
              key={q}
              type="button"
              disabled={chatMut.isPending}
              onClick={() => sendQuestion(q)}
              className="rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-700 transition hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
            >
              {q}
            </button>
          ))}
        </div>
        {statusQ.data && (
          <span
            className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
              statusQ.data.live_ai_enabled
                ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                : "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300"
            }`}
          >
            {statusQ.data.mode_label} ({statusQ.data.openai_model})
          </span>
        )}
      </div>

      {errorMsg && (
        <div className="flex items-center justify-between rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
          <span>{errorMsg}</span>
          {lastPrompt && (
            <button
              type="button"
              onClick={() => sendQuestion(lastPrompt)}
              className="inline-flex items-center gap-1 rounded bg-red-600 px-2.5 py-1 font-semibold text-white hover:bg-red-700"
            >
              <RotateCcw className="h-3 w-3" /> Retry
            </button>
          )}
        </div>
      )}

      <div className="grid h-[540px] grid-cols-1 gap-4 lg:grid-cols-4">
        <div className="overflow-y-auto rounded-xl border border-slate-200 bg-white p-3 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <button
            onClick={() => setSelectedConvId(null)}
            className="mb-3 w-full rounded-lg border border-indigo-200 bg-indigo-50 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 dark:border-slate-700 dark:bg-slate-800 dark:text-indigo-300"
          >
            + New Conversation
          </button>
          <div className="space-y-1.5">
            {conversations.length === 0 ? (
              <p className="py-4 text-center text-xs text-slate-400">No conversations yet.</p>
            ) : (
              conversations.map((c) => (
                <div key={c.id} className="flex items-center gap-1">
                  <button
                    onClick={() => setSelectedConvId(c.id)}
                    className={`flex-1 truncate rounded-lg px-3 py-2 text-left text-xs font-medium ${
                      activeConv?.id === c.id
                        ? "bg-indigo-600 text-white"
                        : "text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                    }`}
                  >
                    {c.title}
                  </button>
                  <button
                    type="button"
                    aria-label="Delete conversation"
                    onClick={() => deleteConvMut.mutate(c.id)}
                    className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-slate-800"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="flex flex-col rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900 lg:col-span-3">
          <div className="flex-1 space-y-3 overflow-y-auto p-5">
            {!activeConv || activeConv.messages.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center text-center text-slate-400">
                <Bot className="mb-2 h-8 w-8 text-indigo-500" />
                <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
                  Click a suggested question above or ask about your campaigns, ROAS, channels, or budgets.
                </p>
              </div>
            ) : (
              activeConv.messages.map((m) => (
                <div
                  key={m.id}
                  className={`max-w-[85%] rounded-xl px-4 py-3 text-sm ${
                    m.role === "user"
                      ? "ml-auto bg-indigo-600 text-white"
                      : "border border-slate-200 bg-slate-50 text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  }`}
                >
                  {m.role === "assistant" && (
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400">
                        AdPulse AI Copilot
                      </span>
                      {renderSourceBadge(m.tool_context?.ai_source)}
                    </div>
                  )}
                  <p className="whitespace-pre-wrap text-[13px] leading-relaxed">{m.content}</p>
                  {m.role === "assistant" && m.tool_context?.disclaimer && (
                    <p className="mt-2 border-t border-slate-200 pt-1.5 text-[10px] text-slate-500 dark:border-slate-700">
                      {m.tool_context.disclaimer}
                    </p>
                  )}
                </div>
              ))
            )}

            {chatMut.isPending && (
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
                Analyzing your workspace campaign metrics...
              </div>
            )}
          </div>

          <form
            onSubmit={handleSend}
            className="flex gap-2 border-t border-slate-100 p-3 dark:border-slate-800"
          >
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask e.g. 'Which campaign is performing best?'..."
              className="flex-1 rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800"
            />
            <button
              type="submit"
              disabled={chatMut.isPending}
              className="flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              <Send className="h-4 w-4" />
              Send
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
