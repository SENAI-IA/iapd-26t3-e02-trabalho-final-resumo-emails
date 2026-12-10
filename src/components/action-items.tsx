import type { DigestActionItem } from "@/lib/digest";
import { formatDeadline } from "@/lib/email-utils";

export type ActionItemsProps = {
  actionItems: DigestActionItem[];
};

export function ActionItems({ actionItems }: ActionItemsProps) {
  return (
    <div className="flex flex-col rounded-2xl border border-slate-200/90 bg-white p-6 shadow-2xs lg:col-span-5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-rose-50 text-rose-600">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-4 w-4" aria-hidden="true">
              <rect x="3" y="4" width="18" height="18" rx="2" />
              <line x1="16" y1="2" x2="16" y2="6" strokeLinecap="round" />
              <line x1="8" y1="2" x2="8" y2="6" strokeLinecap="round" />
              <line x1="3" y1="10" x2="21" y2="10" />
            </svg>
          </span>
          <div>
            <h2 className="text-base font-semibold text-slate-900">Ações e prazos</h2>
            <p className="text-xs text-slate-500">Pendências detectadas</p>
          </div>
        </div>
        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold tabular-nums text-slate-700">
          {actionItems.length}
        </span>
      </div>

      {actionItems.length > 0 ? (
        <ul className="mt-4 flex-1 space-y-2.5 overflow-y-auto pr-1 max-h-[300px]">
          {actionItems.map((item, idx) => (
            <li
              key={`${item.emailId}-${idx}`}
              className="rounded-xl border border-slate-100 bg-slate-50/70 p-3 transition hover:border-slate-200 hover:bg-slate-50"
            >
              <div className="flex items-start justify-between gap-2">
                <p className="text-xs font-semibold leading-snug text-slate-900">{item.text}</p>
                <a
                  href={item.gmailUrl}
                  target="_blank"
                  rel="noreferrer"
                  title="Abrir no Gmail"
                  className="shrink-0 rounded-md p-1 text-slate-400 transition hover:bg-white hover:text-slate-900"
                >
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-3.5 w-3.5" aria-hidden="true">
                    <path d="M7 17 17 7M7 7h10v10" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </a>
              </div>
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                <span className="max-w-[200px] truncate text-[11px] text-slate-500">{item.subject}</span>
                {item.deadline && (
                  <span className="rounded-md bg-rose-100/80 px-2 py-0.5 text-[11px] font-semibold text-rose-800">
                    {formatDeadline(item.deadline)}
                  </span>
                )}
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <div className="mt-4 flex flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/50 p-6 text-center">
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-5 w-5" aria-hidden="true">
              <polyline points="20 6 9 17 4 12" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </span>
          <p className="mt-2.5 text-sm font-medium text-slate-800">Tudo em dia!</p>
          <p className="mt-0.5 text-xs text-slate-500">
            Nenhuma ação ou prazo urgente identificado neste período.
          </p>
        </div>
      )}
    </div>
  );
}
