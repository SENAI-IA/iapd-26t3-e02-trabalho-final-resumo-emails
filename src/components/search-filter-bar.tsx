"use client";

import type { CategoryFilter, QuickFilter, SenderOption } from "@/hooks/use-email-filters";
import { CATEGORY_LABELS } from "@/lib/email-utils";
import type { Category } from "@/lib/rules";

const CHIPS: { id: QuickFilter; label: string }[] = [
  { id: "ALL", label: "Todos" },
  { id: "ALTA", label: "Alta" },
  { id: "MEDIA", label: "Média" },
  { id: "BAIXA", label: "Baixa" },
  { id: "ACTIONS", label: "Com ações" },
];

const CATEGORY_OPTIONS: Category[] = [
  "ACAO",
  "PRAZO",
  "FINANCEIRO",
  "INFORMATIVO",
  "NEWSLETTER",
  "NOTIFICACAO",
];

export type SearchFilterBarProps = {
  searchQuery: string;
  onSearchChange: (q: string) => void;
  quickFilter: QuickFilter;
  onFilterChange: (f: QuickFilter) => void;
  categoryFilter: CategoryFilter;
  onCategoryChange: (c: CategoryFilter) => void;
  senderFilter: string;
  onSenderChange: (s: string) => void;
  senderOptions: SenderOption[];
  hasActiveFilters: boolean;
  onClearFilters: () => void;
};

export function SearchFilterBar({
  searchQuery,
  onSearchChange,
  quickFilter,
  onFilterChange,
  categoryFilter,
  onCategoryChange,
  senderFilter,
  onSenderChange,
  senderOptions,
  hasActiveFilters,
  onClearFilters,
}: SearchFilterBarProps) {
  return (
    <section className="space-y-3 rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-2xs">
      <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center">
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
            placeholder="Buscar por assunto, remetente, categoria, ação ou resumo..."
            aria-label="Buscar e-mails"
            className="w-full rounded-xl border border-slate-200 bg-slate-50/60 py-2 pl-9 pr-3 text-xs text-slate-900 placeholder:text-slate-400 transition focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/15"
          />
        </div>

        {/* Filtros por categoria e remetente (RF09) */}
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filtrar por categoria"
            value={categoryFilter}
            onChange={(e) => onCategoryChange(e.target.value as CategoryFilter)}
            className="rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs font-medium text-slate-700 transition focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/15"
          >
            <option value="ALL">Todas as categorias</option>
            {CATEGORY_OPTIONS.map((cat) => (
              <option key={cat} value={cat}>
                {CATEGORY_LABELS[cat]}
              </option>
            ))}
          </select>

          <select
            aria-label="Filtrar por remetente"
            value={senderFilter}
            onChange={(e) => onSenderChange(e.target.value)}
            className="max-w-[230px] truncate rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs font-medium text-slate-700 transition focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/15"
          >
            <option value="ALL">Todos os remetentes ({senderOptions.length})</option>
            {senderOptions.map((sender) => (
              <option key={sender.key} value={sender.key}>
                {sender.label}
                {sender.count > 1 ? ` (${sender.count})` : ""}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Chips de importância */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5">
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

        {hasActiveFilters && (
          <button
            type="button"
            onClick={onClearFilters}
            className="text-xs font-medium text-indigo-600 hover:underline"
          >
            Limpar filtros
          </button>
        )}
      </div>
    </section>
  );
}
