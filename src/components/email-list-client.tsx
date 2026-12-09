"use client";

import { useEffect, useState } from "react";
import type { DigestEmailItem, DigestResponse } from "@/lib/digest";
import type { InboxPeriod } from "@/lib/gmail";
import type { Category, Importance } from "@/lib/rules";
import type { SlackStatus } from "@/lib/slack";
import { SlackPanel } from "./slack-panel";

const PERIOD_OPTIONS: { value: InboxPeriod; label: string }[] = [
  { value: "24h", label: "Últimas 24 h" },
  { value: "3d", label: "Últimos 3 dias" },
  { value: "7d", label: "Últimos 7 dias" },
];

const IMPORTANCE_STYLES: Record<Importance, { badge: string; label: string }> = {
  ALTA: { badge: "bg-red-100 text-red-800 border-red-200", label: "Alta" },
  MEDIA: { badge: "bg-amber-100 text-amber-800 border-amber-200", label: "Média" },
  BAIXA: { badge: "bg-zinc-100 text-zinc-700 border-zinc-200", label: "Baixa" },
};

const CATEGORY_LABELS: Record<Category, string> = {
  ACAO: "Ação necessária",
  PRAZO: "Prazo / Evento",
  FINANCEIRO: "Financeiro",
  INFORMATIVO: "Informativo",
  NEWSLETTER: "Newsletter / Promoção",
  NOTIFICACAO: "Notificação",
};

function formatDate(iso: string) {
  try {
    return new Intl.DateTimeFormat("pt-BR", {
      day: "2-digit",
      month: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

function formatDeadline(dateStr: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  if (match) return `${match[3]}/${match[2]}/${match[1]}`;
  return dateStr;
}

function EmailCard({
  email,
  slackLinked,
  onSendToSlack,
  slackState,
}: {
  email: DigestEmailItem;
  slackLinked: boolean;
  onSendToSlack: (emailId: string) => void;
  slackState?: "sending" | "sent" | "error";
}) {
  const imp = IMPORTANCE_STYLES[email.importance];

  return (
    <li className="rounded-xl border border-zinc-200 bg-white p-4 shadow-xs transition hover:border-zinc-300">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${imp.badge}`}
            >
              {imp.label}
            </span>
            <span className="rounded-full bg-zinc-100 px-2.5 py-0.5 text-xs font-medium text-zinc-700">
              {CATEGORY_LABELS[email.category]}
            </span>
            {email.hasAttachments && (
              <span className="rounded bg-zinc-100 px-2 py-0.5 text-xs text-zinc-600">
                Anexo
              </span>
            )}
          </div>

          <p className="mt-2 text-sm font-semibold text-zinc-900">{email.subject}</p>
          <p className="mt-0.5 truncate text-xs text-zinc-600">{email.from}</p>
        </div>

        <time dateTime={email.receivedAt} className="text-xs text-zinc-500">
          {formatDate(email.receivedAt)}
        </time>
      </div>

      <p className="mt-2.5 text-sm leading-relaxed text-zinc-800">{email.summary}</p>

      {email.reason && (
        <p className="mt-1 text-xs text-zinc-500">
          <span className="font-medium text-zinc-600">Motivo:</span> {email.reason}
        </p>
      )}

      {(email.actions.length > 0 || email.deadlines.length > 0) && (
        <div className="mt-3 flex flex-wrap gap-2">
          {email.deadlines.map((d) => (
            <span
              key={d}
              className="rounded-md border border-red-200 bg-red-50 px-2 py-0.5 text-xs font-medium text-red-800"
            >
              Prazo: {formatDeadline(d)}
            </span>
          ))}
          {email.actions.map((a) => (
            <span
              key={a}
              className="rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 text-xs font-medium text-blue-800"
            >
              Ação: {a}
            </span>
          ))}
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-zinc-100 pt-2.5 text-xs">
        <span className="text-zinc-400">
          Classificado por {email.source === "LLM" ? "Gemini" : "regra"}
        </span>
        <div className="flex items-center gap-3">
          {slackLinked && (
            <button
              type="button"
              onClick={() => onSendToSlack(email.id)}
              disabled={slackState === "sending"}
              className={`font-medium transition disabled:opacity-50 ${
                slackState === "sent"
                  ? "text-emerald-700"
                  : slackState === "error"
                    ? "text-red-700 hover:text-red-800"
                    : "text-zinc-700 underline underline-offset-2 hover:text-zinc-900"
              }`}
            >
              {slackState === "sending"
                ? "Enviando ao Slack..."
                : slackState === "sent"
                  ? "Enviado ao Slack ✓"
                  : slackState === "error"
                    ? "Falha — tentar novamente"
                    : "Enviar ao Slack"}
            </button>
          )}
          <a
            href={email.gmailUrl}
            target="_blank"
            rel="noreferrer"
            className="font-medium text-zinc-900 underline underline-offset-2 hover:text-zinc-700"
          >
            Abrir no Gmail
          </a>
        </div>
      </div>
    </li>
  );
}

export function EmailListClient({
  initialSlackStatus,
  slackNotice,
}: {
  initialSlackStatus: SlackStatus;
  slackNotice?: string | null;
}) {
  const [period, setPeriod] = useState<InboxPeriod>("24h");
  const [refreshTick, setRefreshTick] = useState(0);
  const [showLow, setShowLow] = useState(false);
  const [slackStatus, setSlackStatus] = useState<SlackStatus>(initialSlackStatus);
  const [emailSlackState, setEmailSlackState] = useState<
    Record<string, "sending" | "sent" | "error">
  >({});
  const [result, setResult] = useState<{
    key: string;
    data: DigestResponse | null;
    error: { message: string; revoked?: boolean } | null;
  } | null>(null);

  const requestKey = `${period}:${refreshTick}`;
  const loading = result?.key !== requestKey;
  const data = loading ? null : result.data;
  const error = loading ? null : result.error;

  useEffect(() => {
    const controller = new AbortController();

    async function fetchDigest() {
      try {
        const res = await fetch(`/api/digest?period=${period}`, {
          cache: "no-store",
          signal: controller.signal,
        });
        const body = (await res.json()) as DigestResponse & { error?: string; code?: string };

        if (controller.signal.aborted) return;

        if (!res.ok) {
          setResult({
            key: requestKey,
            data: null,
            error: {
              message: body.error ?? "Erro ao carregar resumo dos e-mails.",
              revoked: res.status === 401 || body.code === "GMAIL_REVOKED",
            },
          });
          return;
        }

        setResult({ key: requestKey, data: body, error: null });
      } catch (err) {
        if (controller.signal.aborted || (err instanceof Error && err.name === "AbortError")) {
          return;
        }
        setResult({
          key: requestKey,
          data: null,
          error: { message: "Falha de conexão com o servidor local." },
        });
      }
    }

    void fetchDigest();
    return () => controller.abort();
  }, [period, requestKey]);

  const triggerRefresh = () => setRefreshTick((n) => n + 1);

  async function handleSendEmailToSlack(emailId: string) {
    setEmailSlackState((prev) => ({ ...prev, [emailId]: "sending" }));
    try {
      const res = await fetch("/api/slack/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: "email", emailId }),
      });
      const body = (await res.json()) as { ok?: boolean; sentAt?: string };
      if (!res.ok) {
        setEmailSlackState((prev) => ({ ...prev, [emailId]: "error" }));
        return;
      }
      setEmailSlackState((prev) => ({ ...prev, [emailId]: "sent" }));
      if (body.sentAt) {
        setSlackStatus((prev) => ({ ...prev, lastSentAt: body.sentAt ?? prev.lastSentAt }));
      }
    } catch {
      setEmailSlackState((prev) => ({ ...prev, [emailId]: "error" }));
    }
  }

  const prioritizedEmails =
    data?.emails.filter((e) => e.importance === "ALTA" || e.importance === "MEDIA") ?? [];
  const lowEmails = data?.emails.filter((e) => e.importance === "BAIXA") ?? [];

  return (
    <div className="space-y-6">
      <SlackPanel
        status={slackStatus}
        period={period}
        digestReady={Boolean(data && !loading && !error)}
        onStatusChange={setSlackStatus}
        oauthNotice={slackNotice}
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          {PERIOD_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => setPeriod(opt.value)}
              className={`rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                period === opt.value
                  ? "bg-zinc-900 text-white"
                  : "border border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-100"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-3">
          {data && !loading && (
            <span className="text-xs text-zinc-500">
              Atualizado às {formatDate(data.generatedAt)}
            </span>
          )}
          <button
            type="button"
            onClick={triggerRefresh}
            disabled={loading}
            className="rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-sm font-medium text-zinc-700 transition hover:bg-zinc-100 disabled:opacity-50"
          >
            {loading ? "Analisando..." : "Atualizar agora"}
          </button>
        </div>
      </div>

      {data?.aiWarning && (
        <div
          role="status"
          className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
        >
          {data.aiWarning}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          <span>{error.message}</span>
          {error.revoked ? (
            <a
              href="/api/auth/login"
              className="rounded-lg bg-red-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-800"
            >
              Reconectar Gmail
            </a>
          ) : (
            <button
              type="button"
              onClick={triggerRefresh}
              className="rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-medium text-red-800 hover:bg-red-100"
            >
              Tentar novamente
            </button>
          )}
        </div>
      )}

      {loading && (
        <div className="space-y-4" aria-busy="true">
          <div className="h-32 animate-pulse rounded-2xl border border-zinc-200 bg-white" />
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-16 animate-pulse rounded-xl bg-zinc-200" />
            ))}
          </div>
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-28 animate-pulse rounded-xl bg-zinc-200" />
          ))}
        </div>
      )}

      {!loading && !error && data && (
        <>
          <section className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-xs">
            <h2 className="text-base font-semibold text-zinc-900">O que importa agora</h2>
            {data.overview.length > 0 ? (
              <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-relaxed text-zinc-700">
                {data.overview.map((bullet, idx) => (
                  <li key={idx}>{bullet}</li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-sm text-zinc-500">
                Nenhum e-mail de alta ou média importância encontrado neste período.
              </p>
            )}
          </section>

          <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-zinc-200 bg-white p-4">
              <p className="text-xs text-zinc-500">Total</p>
              <p className="mt-1 text-2xl font-semibold text-zinc-900">{data.stats.total}</p>
            </div>
            <div className="rounded-xl border border-red-200 bg-red-50/50 p-4">
              <p className="text-xs text-red-700">Alta importância</p>
              <p className="mt-1 text-2xl font-semibold text-red-800">{data.stats.alta}</p>
            </div>
            <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-4">
              <p className="text-xs text-amber-800">Média importância</p>
              <p className="mt-1 text-2xl font-semibold text-amber-900">{data.stats.media}</p>
            </div>
            <div className="rounded-xl border border-zinc-200 bg-white p-4">
              <p className="text-xs text-zinc-500">Baixa importância</p>
              <p className="mt-1 text-2xl font-semibold text-zinc-700">{data.stats.baixa}</p>
            </div>
          </section>

          {data.actionItems.length > 0 && (
            <section className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-xs">
              <h2 className="text-base font-semibold text-zinc-900">Ações e prazos</h2>
              <ul className="mt-3 divide-y divide-zinc-100">
                {data.actionItems.map((item, idx) => (
                  <li
                    key={`${item.emailId}-${idx}`}
                    className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="font-medium text-zinc-900">{item.text}</p>
                      <p className="truncate text-xs text-zinc-500">
                        {item.from} · {item.subject}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      {item.deadline && (
                        <span className="rounded-md bg-red-50 px-2 py-0.5 text-xs font-medium text-red-800">
                          {formatDeadline(item.deadline)}
                        </span>
                      )}
                      <a
                        href={item.gmailUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="text-xs font-medium text-zinc-900 underline underline-offset-2"
                      >
                        Abrir
                      </a>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {data.emails.length === 0 ? (
            <div className="rounded-xl border border-zinc-200 bg-white p-10 text-center text-sm text-zinc-600">
              Nenhum e-mail encontrado na Caixa de Entrada nesse período.
            </div>
          ) : (
            <div className="space-y-6">
              {prioritizedEmails.length > 0 && (
                <section className="space-y-3">
                  <h2 className="text-sm font-semibold uppercase tracking-wide text-zinc-500">
                    Prioritários ({prioritizedEmails.length})
                  </h2>
                  <ul className="space-y-3">
                    {prioritizedEmails.map((email) => (
                      <EmailCard
                        key={email.id}
                        email={email}
                        slackLinked={slackStatus.linked}
                        onSendToSlack={(id) => void handleSendEmailToSlack(id)}
                        slackState={emailSlackState[email.id]}
                      />
                    ))}
                  </ul>
                </section>
              )}

              {lowEmails.length > 0 && (
                <section className="space-y-3">
                  <button
                    type="button"
                    onClick={() => setShowLow((prev) => !prev)}
                    className="flex w-full items-center justify-between rounded-xl border border-zinc-200 bg-white px-4 py-3 text-sm font-medium text-zinc-700 transition hover:bg-zinc-50"
                  >
                    <span>Baixa importância ({lowEmails.length})</span>
                    <span className="text-xs text-zinc-500">
                      {showLow ? "Recolher" : "Expandir"}
                    </span>
                  </button>

                  {showLow && (
                    <ul className="space-y-3">
                      {lowEmails.map((email) => (
                        <EmailCard
                          key={email.id}
                          email={email}
                          slackLinked={slackStatus.linked}
                          onSendToSlack={(id) => void handleSendEmailToSlack(id)}
                          slackState={emailSlackState[email.id]}
                        />
                      ))}
                    </ul>
                  )}
                </section>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
