"use client";

export type PaginationBarProps = {
  page: number;
  total: number;
  pageSize: number;
  /** Prefixo único para o id do <select>, evita colisões quando há mais de uma barra na página. */
  idPrefix: string;
  onPageChange: (p: number) => void;
  onPageSizeChange: (s: number) => void;
};

function getPageRange(page: number, totalPages: number): (number | "...")[] {
  if (totalPages <= 1) return [1];

  // Janela de 4 páginas ao redor da atual (1 à esquerda, 2 à direita).
  // Se bater no fim, recua o início para manter sempre 4 visíveis.
  let start = Math.max(1, page - 1);
  const end = Math.min(totalPages, start + 3);
  if (end === totalPages) start = Math.max(1, end - 3);

  const result: (number | "...")[] = [];

  if (start > 1) {
    result.push(1);
    if (start > 2) result.push("...");
  }

  for (let i = start; i <= end; i++) result.push(i);

  if (end < totalPages) {
    if (end < totalPages - 1) result.push("...");
    result.push(totalPages);
  }

  return result;
}

const chipBase = "rounded-xl px-3 py-1.5 text-xs font-medium transition";
const chipInactive = "bg-slate-100 text-slate-600 hover:bg-slate-200/70 hover:text-slate-900";
const chipActive = "bg-slate-900 text-white shadow-2xs";
const chipDisabled = "disabled:opacity-40";

export function PaginationBar({
  page,
  total,
  pageSize,
  idPrefix,
  onPageChange,
  onPageSizeChange,
}: PaginationBarProps) {
  const totalPages = Math.ceil(total / pageSize);
  if (totalPages <= 1) return null;

  const ranges = getPageRange(page, totalPages);

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
      {/* Seletor de itens por página */}
      <div className="flex items-center gap-1.5">
        <label htmlFor={`${idPrefix}-page-size`} className="text-xs text-slate-500">
          Itens por página:
        </label>
        <select
          id={`${idPrefix}-page-size`}
          value={pageSize}
          onChange={(e) => onPageSizeChange(Number(e.target.value))}
          className={`${chipBase} ${chipInactive} focus:outline-none focus:ring-2 focus:ring-indigo-500/15`}
        >
          {[10, 20, 50].map((n) => (
            <option key={n} value={n}>{n}</option>
          ))}
        </select>
      </div>

      {/* Navegação */}
      <div className="flex items-center gap-1">
        <button
          type="button"
          disabled={page === 1}
          onClick={() => onPageChange(page - 1)}
          className={`${chipBase} ${chipInactive} ${chipDisabled}`}
        >
          ← Anterior
        </button>

        {ranges.map((r, i) =>
          r === "..." ? (
            <span key={`el-${i}`} className="px-1 text-xs text-slate-400 select-none">
              …
            </span>
          ) : (
            <button
              key={r}
              type="button"
              onClick={() => onPageChange(r as number)}
              className={`${chipBase} min-w-[2rem] text-center ${
                r === page ? chipActive : chipInactive
              }`}
            >
              {r}
            </button>
          ),
        )}

        <button
          type="button"
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
          className={`${chipBase} ${chipInactive} ${chipDisabled}`}
        >
          Próxima →
        </button>
      </div>
    </div>
  );
}
