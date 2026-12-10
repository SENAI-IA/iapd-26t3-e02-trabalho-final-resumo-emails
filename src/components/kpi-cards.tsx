"use client";

import type { QuickFilter } from "@/hooks/use-email-filters";
import { pct } from "@/lib/email-utils";

type Stats = { total: number; alta: number; media: number; baixa: number };

export type KpiCardsProps = {
  stats: Stats;
  quickFilter: QuickFilter;
  /** Chamado ao selecionar Alta, Média ou Baixa. */
  onFilterChange: (f: QuickFilter) => void;
  /** Chamado ao clicar em "Total analisado" — deve aplicar ALL e expandir a seção baixa. */
  onShowAll: () => void;
};

export function KpiCards({ stats, quickFilter, onFilterChange, onShowAll }: KpiCardsProps) {
  return (
    <section className="grid grid-cols-2 gap-3.5 sm:grid-cols-4">
      {/* Total analisado */}
      <button
        type="button"
        onClick={onShowAll}
        className={`group rounded-2xl border bg-white p-4 text-left shadow-2xs transition hover:shadow-sm ${
          quickFilter === "ALL"
            ? "border-indigo-300 ring-2 ring-indigo-500/15"
            : "border-slate-200/90 hover:border-slate-300"
        }`}
      >
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-slate-500">Total analisado</span>
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-4 w-4" aria-hidden="true">
              <polyline points="22 12 16 12 14 15 10 15 8 12 2 12" strokeLinecap="round" strokeLinejoin="round" />
              <path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11Z" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </span>
        </div>
        <p className="mt-2 text-2xl font-bold tabular-nums text-slate-900">{stats.total}</p>
        <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
          <div className="h-full w-full rounded-full bg-indigo-500" />
        </div>
      </button>

      {/* Alta importância */}
      <button
        type="button"
        onClick={() => onFilterChange("ALTA")}
        className={`group rounded-2xl border bg-white p-4 text-left shadow-2xs transition hover:shadow-sm ${
          quickFilter === "ALTA"
            ? "border-rose-300 ring-2 ring-rose-500/15"
            : "border-slate-200/90 hover:border-rose-200"
        }`}
      >
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-rose-700">Alta importância</span>
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-rose-50 text-rose-600">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-4 w-4" aria-hidden="true">
              <circle cx="12" cy="12" r="9" />
              <line x1="12" y1="8" x2="12" y2="12" strokeLinecap="round" />
              <line x1="12" y1="16" x2="12.01" y2="16" strokeLinecap="round" />
            </svg>
          </span>
        </div>
        <div className="mt-2 flex items-baseline justify-between">
          <p className="text-2xl font-bold tabular-nums text-rose-700">{stats.alta}</p>
          <span className="text-[11px] font-medium text-slate-400">{pct(stats.alta, stats.total)}%</span>
        </div>
        <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-rose-100/70">
          <div className="h-full rounded-full bg-rose-500 transition-all" style={{ width: `${pct(stats.alta, stats.total)}%` }} />
        </div>
      </button>

      {/* Média importância */}
      <button
        type="button"
        onClick={() => onFilterChange("MEDIA")}
        className={`group rounded-2xl border bg-white p-4 text-left shadow-2xs transition hover:shadow-sm ${
          quickFilter === "MEDIA"
            ? "border-amber-300 ring-2 ring-amber-500/15"
            : "border-slate-200/90 hover:border-amber-200"
        }`}
      >
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-amber-800">Média importância</span>
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-amber-50 text-amber-600">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-4 w-4" aria-hidden="true">
              <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </span>
        </div>
        <div className="mt-2 flex items-baseline justify-between">
          <p className="text-2xl font-bold tabular-nums text-amber-800">{stats.media}</p>
          <span className="text-[11px] font-medium text-slate-400">{pct(stats.media, stats.total)}%</span>
        </div>
        <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-amber-100/70">
          <div className="h-full rounded-full bg-amber-400 transition-all" style={{ width: `${pct(stats.media, stats.total)}%` }} />
        </div>
      </button>

      {/* Baixa importância */}
      <button
        type="button"
        onClick={() => onFilterChange("BAIXA")}
        className={`group rounded-2xl border bg-white p-4 text-left shadow-2xs transition hover:shadow-sm ${
          quickFilter === "BAIXA"
            ? "border-slate-400 ring-2 ring-slate-400/15"
            : "border-slate-200/90 hover:border-slate-300"
        }`}
      >
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-slate-500">Baixa importância</span>
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-slate-100 text-slate-500">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-4 w-4" aria-hidden="true">
              <path d="M21 8v13H3V8" strokeLinecap="round" strokeLinejoin="round" />
              <path d="M1 3h22v5H1z" strokeLinecap="round" strokeLinejoin="round" />
              <path d="M10 12h4" strokeLinecap="round" />
            </svg>
          </span>
        </div>
        <div className="mt-2 flex items-baseline justify-between">
          <p className="text-2xl font-bold tabular-nums text-slate-700">{stats.baixa}</p>
          <span className="text-[11px] font-medium text-slate-400">{pct(stats.baixa, stats.total)}%</span>
        </div>
        <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
          <div className="h-full rounded-full bg-slate-400 transition-all" style={{ width: `${pct(stats.baixa, stats.total)}%` }} />
        </div>
      </button>
    </section>
  );
}
