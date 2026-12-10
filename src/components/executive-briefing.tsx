export type ExecutiveBriefingProps = {
  overview: string[];
};

export function ExecutiveBriefing({ overview }: ExecutiveBriefingProps) {
  return (
    <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-slate-900 via-slate-900 to-indigo-950 p-6 text-white shadow-sm lg:col-span-7">
      <div
        className="pointer-events-none absolute -right-12 -top-12 h-40 w-40 rounded-full bg-indigo-500/20 blur-2xl"
        aria-hidden="true"
      />
      <div className="relative">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-white/10 text-indigo-300 ring-1 ring-white/15">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" className="h-4 w-4" aria-hidden="true">
              <path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3L12 3Z" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </span>
          <div>
            <h2 className="text-base font-semibold tracking-tight text-white">O que importa agora</h2>
            <p className="text-xs text-slate-400">Síntese executiva dos e-mails prioritários</p>
          </div>
        </div>

        {overview.length > 0 ? (
          <ul className="mt-5 space-y-2.5">
            {overview.map((bullet, idx) => (
              <li
                key={idx}
                className="flex items-start gap-3 rounded-xl bg-white/[0.06] px-3.5 py-2.5 text-sm leading-relaxed text-slate-100 ring-1 ring-white/[0.08]"
              >
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-indigo-500/30 text-[11px] font-bold text-indigo-200">
                  {idx + 1}
                </span>
                <span>{bullet}</span>
              </li>
            ))}
          </ul>
        ) : (
          <div className="mt-5 rounded-xl bg-white/[0.06] p-4 text-sm text-slate-300 ring-1 ring-white/[0.08]">
            Nenhum e-mail de alta ou média importância encontrado neste período.
          </div>
        )}
      </div>
    </div>
  );
}
