import React from "react";
import { ArrowDownRight, ArrowUpRight, LucideIcon, Minus } from "lucide-react";

interface KPICardProps {
  title: string;
  value: string;
  subtitle?: string;
  deltaPct?: number | null;
  invertDeltaColor?: boolean;
  icon: LucideIcon;
  accent?: "slate" | "indigo" | "emerald" | "amber";
}

const ACCENT_MAP = {
  slate: "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300",
  indigo: "bg-indigo-50 text-indigo-600 dark:bg-indigo-950/70 dark:text-indigo-400",
  emerald: "bg-emerald-50 text-emerald-600 dark:bg-emerald-950/70 dark:text-emerald-400",
  amber: "bg-amber-50 text-amber-600 dark:bg-amber-950/70 dark:text-amber-400",
};

export const KPICard: React.FC<KPICardProps> = ({
  title,
  value,
  subtitle,
  deltaPct,
  invertDeltaColor = false,
  icon: Icon,
  accent = "indigo",
}) => {
  const hasDelta = typeof deltaPct === "number" && !Number.isNaN(deltaPct);
  const isPositive = hasDelta && deltaPct > 0;
  const isNegative = hasDelta && deltaPct < 0;
  const isGood = invertDeltaColor ? isNegative : isPositive;
  const isBad = invertDeltaColor ? isPositive : isNegative;

  return (
    <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-indigo-200 dark:border-slate-800 dark:bg-slate-900">
      <div className="flex items-start justify-between gap-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
          {title}
        </p>
        <div className={`rounded-lg p-2 ${ACCENT_MAP[accent]}`}>
          <Icon className="h-4 w-4" />
        </div>
      </div>

      <div className="mt-3">
        <p className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">{value}</p>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
          {hasDelta ? (
            <span
              className={`inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                isGood
                  ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400"
                  : isBad
                  ? "bg-red-50 text-red-700 dark:bg-red-950/60 dark:text-red-400"
                  : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
              }`}
            >
              {isPositive ? (
                <ArrowUpRight className="h-3 w-3" />
              ) : isNegative ? (
                <ArrowDownRight className="h-3 w-3" />
              ) : (
                <Minus className="h-3 w-3" />
              )}
              {Math.abs(deltaPct!).toFixed(1)}% vs prior
            </span>
          ) : (
            <span />
          )}
          {subtitle && (
            <span className="text-[11px] text-slate-500 dark:text-slate-400">{subtitle}</span>
          )}
        </div>
      </div>
    </div>
  );
};
