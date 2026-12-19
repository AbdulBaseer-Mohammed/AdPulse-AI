import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import {
  Check,
  Clock,
  Copy,
  Headphones,
  Mail,
  MessageCircle,
  Phone,
  Settings,
  X,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { apiFetch } from "../services/api";
import type { SupportConfig } from "../types/api";

export const useSupportConfig = () => {
  const { activeOrg } = useAuth();
  return useQuery({
    queryKey: ["support-config", activeOrg?.id],
    enabled: Boolean(activeOrg?.id),
    queryFn: () => apiFetch<SupportConfig>("/support/config"),
  });
};

export const SupportDetailsCard: React.FC<{
  onNavigateSettings?: () => void;
  compact?: boolean;
}> = ({ onNavigateSettings, compact = false }) => {
  const { activeOrg } = useAuth();
  const supportQ = useSupportConfig();
  const [copied, setCopied] = useState(false);

  const support = supportQ.data;
  const canConfigure = activeOrg?.role === "owner" || activeOrg?.role === "admin";

  const copyPhone = async (phone: string) => {
    try {
      await navigator.clipboard.writeText(phone);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API unavailable in non-HTTPS contexts
    }
  };

  if (supportQ.isLoading) {
    return (
      <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-800/50">
        <div className="h-4 w-40 animate-pulse rounded bg-slate-200 dark:bg-slate-700" />
        <div className="h-10 w-full animate-pulse rounded bg-slate-200 dark:bg-slate-700" />
      </div>
    );
  }

  if (supportQ.isError) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
        Unable to load Customer Support configuration right now.
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {support?.phone && support.tel_href ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-indigo-100 bg-indigo-50/70 p-4 dark:border-indigo-900/60 dark:bg-indigo-950/40">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-indigo-600 text-white">
              <Phone className="h-4 w-4" />
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-indigo-700 dark:text-indigo-300">
                Official Customer Care
              </p>
              <a
                href={support.tel_href}
                className="text-base font-bold text-slate-900 underline-offset-2 hover:text-indigo-600 hover:underline dark:text-white dark:hover:text-indigo-300"
              >
                {support.phone}
              </a>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <a
              href={support.tel_href}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              <Phone className="h-3.5 w-3.5" />
              Call Now
            </a>
            <button
              type="button"
              onClick={() => copyPhone(support.phone!)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? "Copied" : "Copy"}
            </button>
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
          <p className="font-semibold">Official Customer Care Number Not Configured</p>
          <p className="mt-1 text-amber-800 dark:text-amber-300">
            No customer care phone number has been configured yet. Administrators can set the
            official support number in Workspace Settings or via{" "}
            <code className="rounded bg-amber-100 px-1 py-0.5 font-mono text-[11px] dark:bg-amber-900/60">
              CUSTOMER_CARE_PHONE
            </code>
            .
          </p>
        </div>
      )}

      {support?.whatsapp_href && (
        <a
          href={support.whatsapp_href}
          target="_blank"
          rel="noreferrer"
          className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-xs font-semibold text-emerald-900 transition hover:bg-emerald-100/70 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-200"
        >
          <span className="flex items-center gap-2">
            <MessageCircle className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            Chat on Official WhatsApp Support ({support.whatsapp_number})
          </span>
          <span className="rounded-md bg-emerald-600 px-2.5 py-1 text-[11px] text-white">
            Open WhatsApp
          </span>
        </a>
      )}

      {(support?.working_hours || support?.support_email) && (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {support.working_hours && (
            <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-300">
              <Clock className="h-3.5 w-3.5 shrink-0 text-indigo-600 dark:text-indigo-400" />
              <span>{support.working_hours}</span>
            </div>
          )}
          {support.support_email && (
            <a
              href={`mailto:${support.support_email}`}
              className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700 hover:text-indigo-600 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-300"
            >
              <Mail className="h-3.5 w-3.5 shrink-0 text-indigo-600 dark:text-indigo-400" />
              <span className="truncate">{support.support_email}</span>
            </a>
          )}
        </div>
      )}

      {!compact && canConfigure && onNavigateSettings && (
        <div className="flex justify-end pt-1">
          <Link
            to="/settings"
            onClick={onNavigateSettings}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-600 hover:underline dark:text-indigo-400"
          >
            <Settings className="h-3.5 w-3.5" />
            Manage Customer Care settings
          </Link>
        </div>
      )}
    </div>
  );
};

export const SupportModal: React.FC<{
  open: boolean;
  onClose: () => void;
}> = ({ open, onClose }) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="support-modal-title"
    >
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600 dark:bg-indigo-950 dark:text-indigo-400">
              <Headphones className="h-5 w-5" />
            </div>
            <div>
              <h2
                id="support-modal-title"
                className="text-base font-bold text-slate-900 dark:text-white"
              >
                Customer Care & Support
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Reach the official AdPulse AI support team.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close support dialog"
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <SupportDetailsCard onNavigateSettings={onClose} />

        <div className="mt-4 flex justify-end border-t border-slate-100 pt-3 dark:border-slate-800">
          <Link
            to="/support"
            onClick={onClose}
            className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
          >
            Submit Support Request
          </Link>
        </div>
      </div>
    </div>
  );
};
