"use client";

import { useEffect, useState } from "react";
import type { InboxPeriod, RawEmailItem } from "@/lib/gmail";

type EmailsResponse = {
  period: InboxPeriod;
  total: number;
  fetchedAt: string;
  emails: RawEmailItem[];
};

const PERIOD_OPTIONS: { value: InboxPeriod; label: string }[] = [
  { value: "24h", label: "Últimas 24 h" },
  { value: "3d", label: "Últimos 3 dias" },
  { value: "7d", label: "Últimos 7 dias" },
];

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

export function EmailListClient() {
  const [period, setPeriod] = useState<InboxPeriod>("24h");
  const [refreshTick, setRefreshTick] = useState(0);
  const [result, setResult] = useState<{
    key: string;
    data: EmailsResponse | null;
    error: { message: string; revoked?: boolean } | null;
  } | null>(null);

  const requestKey = `${period}:${refreshTick}`;
  const loading = result?.key !== requestKey;
  const data = loading ? null : result.data;
  const error = loading ? null : result.error;

  useEffect(() => {
    const controller = new AbortController();

    async function fetchEmails() {
      try {
        const res = await fetch(`/api/emails?period=${period}`, {
          cache: "no-store",
          signal: controller.signal,
        });
        const body = (await res.json()) as EmailsResponse & { error?: string; code?: string };

        if (controller.signal.aborted) return;

        if (!res.ok) {
          setResult({
            key: requestKey,
            data: null,
            error: {
              message: body.error ?? "Erro ao carregar e-mails.",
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

    void fetchEmails();
    return () => controller.abort();
  }, [period, requestKey]);

  const triggerRefresh = () => setRefreshTick((n) => n + 1);

  return (
    <div className="space-y-4">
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
              {data.total} e-mail{data.total === 1 ? "" : "s"} · atualizado às{" "}
              {formatDate(data.fetchedAt)}
            </span>
          )}
          <button
            type="button"
            onClick={triggerRefresh}
            disabled={loading}
            className="rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-sm font-medium text-zinc-700 transition hover:bg-zinc-100 disabled:opacity-50"
          >
            {loading ? "Atualizando..." : "Atualizar agora"}
          </button>
        </div>
      </div>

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
        <div className="space-y-3" aria-busy="true">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="h-24 animate-pulse rounded-xl border border-zinc-200 bg-white p-4"
            />
          ))}
        </div>
      )}

      {!loading && !error && data && data.emails.length === 0 && (
        <div className="rounded-xl border border-zinc-200 bg-white p-10 text-center text-sm text-zinc-600">
          Nenhum e-mail encontrado na Caixa de Entrada nesse período.
        </div>
      )}

      {!loading && !error && data && data.emails.length > 0 && (
        <ul className="space-y-3">
          {data.emails.map((email) => (
            <li
              key={email.id}
              className="rounded-xl border border-zinc-200 bg-white p-4 shadow-xs transition hover:border-zinc-300"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-zinc-900">{email.subject}</p>
                  <p className="mt-0.5 truncate text-xs text-zinc-600">{email.from}</p>
                </div>
                <div className="flex items-center gap-2 text-xs text-zinc-500">
                  {email.hasAttachments && (
                    <span className="rounded bg-zinc-100 px-2 py-0.5 font-medium text-zinc-700">
                      Anexo
                    </span>
                  )}
                  <time dateTime={email.date}>{formatDate(email.date)}</time>
                </div>
              </div>

              {email.snippet && (
                <p className="mt-2 line-clamp-2 text-sm text-zinc-600">{email.snippet}</p>
              )}

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-1.5">
                  {email.labels
                    .filter((l) => l !== "INBOX" && l !== "UNREAD")
                    .slice(0, 4)
                    .map((label) => (
                      <span
                        key={label}
                        className="rounded bg-zinc-100 px-2 py-0.5 text-[11px] text-zinc-600"
                      >
                        {label}
                      </span>
                    ))}
                </div>

                <a
                  href={email.gmailUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="text-xs font-medium text-zinc-900 underline underline-offset-2 hover:text-zinc-700"
                >
                  Abrir no Gmail
                </a>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
