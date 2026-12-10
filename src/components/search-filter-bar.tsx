"use client";

import type { QuickFilter } from "@/hooks/use-email-filters";

const CHIPS: { id: QuickFilter; label: string }[] = [
  { id: "ALL", label: "Todos prioritários" },
  { id: "ALTA", label: "Alta" },
  { id: "MEDIA", label: "Média" },
  { id: "BAIXA", label: "Baixa" },
  { id: "ACTIONS", label: "Com ações" },
];

export type SearchFilterBarProps = {
  searchQuery: string;
  onSearchChange: (q: string) => void;
  quickFilter: QuickFilter;
  onFilterChange: (f: QuickFilter) => void;
};

export function SearchFilterBar({
  searchQuery,
  onSearchChange,
  quickFilter,
  onFilterChange,
}: SearchFilterBarProps) {
  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-2xs sm:flex-row sm:items-center sm:justify-between">
      {/* Campo de busca */}
      <div className="relative flex-1">
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
          aria-hidden="true"
        >
          <circle cx="11" cy="11" r="7" />
          <path d="m21 21-4.3-4.3" strokeLinecap="round" />
        </svg>
        <input
          type="search"
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder="Buscar por assunto, remetente, categoria ou resumo..."
          className="w-full rounded-xl border border-slate-200 bg-slate-50/60 py-2 pl-9 pr-3 text-xs text-slate-900 placeholder:text-slate-400 transition focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/15"
        />
      </div>

      {/* Chips de filtro */}
      <div className="flex flex-wrap items-center gap-1.5">
        {CHIPS.map((chip) => (
          <button
            key={chip.id}
            type="button"
            onClick={() => onFilterChange(chip.id)}
            className={`rounded-xl px-3 py-1.5 text-xs font-medium transition ${
              quickFilter === chip.id
                ? "bg-slate-900 text-white shadow-2xs"
                : "bg-slate-100 text-slate-600 hover:bg-slate-200/70 hover:text-slate-900"
            }`}
          >
            {chip.label}
          </button>
        ))}
      </div>
    </section>
  );
}
