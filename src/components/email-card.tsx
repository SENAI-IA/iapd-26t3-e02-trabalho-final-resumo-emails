"use client";

import type { DigestEmailItem } from "@/lib/digest";
import {
  CATEGORY_LABELS,
  IMPORTANCE_STYLES,
  formatDate,
  formatDeadline,
  parseSender,
} from "@/lib/email-utils";
import { SlackIcon } from "./slack-panel";

export type EmailCardSlackState = "sending" | "sent" | "error";

export type EmailCardProps = {
  email: DigestEmailItem;
  slackLinked: boolean;
  onSendToSlack: (emailId: string) => void;
  slackState?: EmailCardSlackState;
};

export function EmailCard({ email, slackLinked, onSendToSlack, slackState }: EmailCardProps) {
  const imp = IMPORTANCE_STYLES[email.importance];
  const sender = parseSender(email.from);

  return (
    <li
      className={`group rounded-2xl border border-slate-200/90 border-l-4 ${imp.border} bg-white p-4 shadow-2xs transition hover:border-slate-300 hover:shadow-sm sm:p-5`}
    >
      {/* Cabeçalho: avatar, assunto, remetente e data */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-1 items-start gap-3">
          <div
            className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${sender.tone}`}
            aria-hidden="true"
          >
            {sender.initials}
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              {/* Badge de importância */}
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${imp.badge}`}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${imp.dot}`} />
                {imp.label}
              </span>

              {/* Badge de categoria */}
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-700">
                {CATEGORY_LABELS[email.category]}
              </span>

              {/* Badge de anexo */}
              {email.hasAttachments && (
                <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    className="h-3 w-3"
                    aria-hidden="true"
                  >
                    <path
                      d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                  Anexo
                </span>
              )}
            </div>

            <h3 className="mt-2 text-[15px] font-semibold leading-snug text-slate-900">
              {email.subject}
            </h3>
            <p className="mt-0.5 truncate text-xs text-slate-500">
              <span className="font-medium text-slate-700">{sender.name}</span>
              {sender.email && <span className="text-slate-400"> · {sender.email}</span>}
            </p>
          </div>
        </div>

        <time
          dateTime={email.receivedAt}
          className="shrink-0 rounded-lg bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-500"
        >
          {formatDate(email.receivedAt)}
        </time>
      </div>

      {/* Resumo */}
      <p className="mt-3 text-sm leading-relaxed text-slate-700">{email.summary}</p>

      {/* Motivo de importância */}
      {email.reason && (
        <p className="mt-2 rounded-lg bg-slate-50/90 px-3 py-1.5 text-xs text-slate-500">
          <span className="font-semibold text-slate-600">Por que importa:</span> {email.reason}
        </p>
      )}

      {/* Prazos e ações */}
      {(email.actions.length > 0 || email.deadlines.length > 0) && (
        <div className="mt-3 flex flex-wrap gap-2">
          {email.deadlines.map((d) => (
            <span
              key={d}
              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-medium text-rose-800"
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                className="h-3.5 w-3.5"
                aria-hidden="true"
              >
                <circle cx="12" cy="12" r="9" />
                <polyline points="12 7 12 12 15.5 14" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              Prazo: {formatDeadline(d)}
            </span>
          ))}
          {email.actions.map((a) => (
            <span
              key={a}
              className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-medium text-indigo-800"
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                className="h-3.5 w-3.5"
                aria-hidden="true"
              >
                <polyline points="9 11 12 14 22 4" strokeLinecap="round" strokeLinejoin="round" />
                <path
                  d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              {a}
            </span>
          ))}
        </div>
      )}

      {/* Rodapé: fonte e ações */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-400">
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              email.source === "LLM" ? "bg-indigo-400" : "bg-slate-300"
            }`}
          />
          {email.source === "LLM" ? "Resumo por Gemini" : "Triagem por regra"}
        </span>

        <div className="flex items-center gap-2">
          {slackLinked && (
            <button
              type="button"
              onClick={() => onSendToSlack(email.id)}
              disabled={slackState === "sending"}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition disabled:opacity-50 ${
                slackState === "sent"
                  ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                  : slackState === "error"
                    ? "border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100"
                    : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50"
              }`}
            >
              <SlackIcon className="h-3.5 w-3.5" />
              {slackState === "sending"
                ? "Enviando..."
                : slackState === "sent"
                  ? "Enviado ✓"
                  : slackState === "error"
                    ? "Tentar novamente"
                    : "Enviar ao Slack"}
            </button>
          )}
          <a
            href={email.gmailUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1 text-xs font-medium text-white transition hover:bg-slate-800"
          >
            Abrir no Gmail
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              className="h-3 w-3"
              aria-hidden="true"
            >
              <path d="M7 17 17 7M7 7h10v10" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </a>
        </div>
      </div>
    </li>
  );
}
