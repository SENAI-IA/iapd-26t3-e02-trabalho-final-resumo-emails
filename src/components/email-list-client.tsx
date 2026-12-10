"use client";

import { useEffect, useMemo, useState } from "react";
import type { DigestEmailItem, DigestResponse } from "@/lib/digest";
import type { InboxPeriod } from "@/lib/gmail";
import type { Category, Importance } from "@/lib/rules";
import type { SlackStatus } from "@/lib/slack";
import type { ImportanceSlugItem } from "@/lib/slug-utils";
import { ImportanceSlugsModal, SettingsIcon } from "./importance-slugs-modal";
import { SlackIcon, SlackPanel } from "./slack-panel";

type QuickFilter = "ALL" | "ALTA" | "MEDIA" | "ACTIONS" | "BAIXA";

const PERIOD_OPTIONS: { value: InboxPeriod; label: string }[] = [
  { value: "24h", label: "24 horas" },
  { value: "3d", label: "3 dias" },
  { value: "7d", label: "7 dias" },
];

const IMPORTANCE_STYLES: Record<
  Importance,
  { badge: string; dot: string; border: string; label: string }
> = {
  ALTA: {
    badge: "bg-rose-50 text-rose-700 border-rose-200/90",
    dot: "bg-rose-500",
    border: "border-l-rose-500",
    label: "Alta",
  },
  MEDIA: {
    badge: "bg-amber-50 text-amber-800 border-amber-200/90",
    dot: "bg-amber-500",
    border: "border-l-amber-400",
    label: "Média",
  },
  BAIXA: {
    badge: "bg-slate-100 text-slate-600 border-slate-200/90",
    dot: "bg-slate-400",
    border: "border-l-slate-300",
    label: "Baixa",
  },
};

const CATEGORY_LABELS: Record<Category, string> = {
  ACAO: "Ação necessária",
  PRAZO: "Prazo / Evento",
  FINANCEIRO: "Financeiro",
  INFORMATIVO: "Informativo",
  NEWSLETTER: "Newsletter",
  NOTIFICACAO: "Notificação",
};

const AVATAR_PALETTE = [
  "bg-indigo-100 text-indigo-700",
  "bg-sky-100 text-sky-700",
  "bg-emerald-100 text-emerald-700",
  "bg-violet-100 text-violet-700",
  "bg-amber-100 text-amber-800",
  "bg-rose-100 text-rose-700",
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

function formatDeadline(dateStr: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  if (match) return `${match[3]}/${match[2]}/${match[1]}`;
  return dateStr;
}

function parseSender(raw: string): { name: string; email: string; initials: string; tone: string } {
  const angleMatch = /^(.*?)\s*<([^>]+)>$/.exec(raw.trim());
  const rawName = (angleMatch ? angleMatch[1] : raw).replace(/^["']|["']$/g, "").trim();
  const email = (angleMatch ? angleMatch[2] : raw).trim();
  const displayName = rawName || email.split("@")[0] || "Remetente";

  const words = displayName.split(/[\s._-]+/).filter(Boolean);
  const initials =
    words.length >= 2
      ? `${words[0][0]}${words[1][0]}`.toUpperCase()
      : displayName.slice(0, 2).toUpperCase();

  let hash = 0;
  for (let i = 0; i < displayName.length; i++) {
    hash = (hash * 31 + displayName.charCodeAt(i)) | 0;
  }
  const tone = AVATAR_PALETTE[Math.abs(hash) % AVATAR_PALETTE.length];

  return {
    name: displayName,
    email: email !== displayName ? email : "",
    initials,
    tone,
  };
}

function pct(part: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round((part / total) * 100);
}

function getPageRange(page: number, totalPages: number): (number | "...")[] {
  if (totalPages <= 1) return [1];

  // Janela de 4 páginas ao redor da atual (1 à esquerda, 2 à direita)
  let start = Math.max(1, page - 1);
  let end = Math.min(totalPages, start + 3);
  // Se bateu no fim, recua o início para manter sempre 4 visíveis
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

function PaginationBar({
  page,
  total,
  pageSize,
  idPrefix,
  onPageChange,
  onPageSizeChange,
}: {
  page: number;
  total: number;
  pageSize: number;
  idPrefix: string;
  onPageChange: (p: number) => void;
  onPageSizeChange: (s: number) => void;
}) {
  const totalPages = Math.ceil(total / pageSize);
  if (totalPages <= 1) return null;

  const ranges = getPageRange(page, totalPages);
  const chipBase = "rounded-xl px-3 py-1.5 text-xs font-medium transition";
  const chipInactive = "bg-slate-100 text-slate-600 hover:bg-slate-200/70 hover:text-slate-900";
  const chipActive = "bg-slate-900 text-white shadow-2xs";
  const chipDisabled = "disabled:opacity-40";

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
  const sender = parseSender(email.from);

  return (
    <li
      className={`group rounded-2xl border border-slate-200/90 border-l-4 ${imp.border} bg-white p-4 shadow-2xs transition hover:border-slate-300 hover:shadow-sm sm:p-5`}
    >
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
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${imp.badge}`}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${imp.dot}`} />
                {imp.label}
              </span>
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-700">
                {CATEGORY_LABELS[email.category]}
              </span>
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

      <p className="mt-3 text-sm leading-relaxed text-slate-700">{email.summary}</p>

      {email.reason && (
        <p className="mt-2 rounded-lg bg-slate-50/90 px-3 py-1.5 text-xs text-slate-500">
          <span className="font-semibold text-slate-600">Por que importa:</span> {email.reason}
        </p>
      )}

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

export function EmailListClient({
  initialSlackStatus,
  initialSlugs,
  slackNotice,
  userFirstName,
  userEmail,
}: {
  initialSlackStatus: SlackStatus;
  initialSlugs: ImportanceSlugItem[];
  slackNotice?: string | null;
  userFirstName?: string | null;
  userEmail?: string;
}) {
  const [period, setPeriod] = useState<InboxPeriod>("24h");
  const [refreshTick, setRefreshTick] = useState(0);
  const [reclassifyNext, setReclassifyNext] = useState(false);
  const [showLow, setShowLow] = useState(false);
  const [quickFilter, setQuickFilter] = useState<QuickFilter>("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [priPage, setPriPage] = useState(1);
  const [lowPage, setLowPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [slackStatus, setSlackStatus] = useState<SlackStatus>(initialSlackStatus);
  const [slugs, setSlugs] = useState<ImportanceSlugItem[]>(initialSlugs);
  const [slugsModalOpen, setSlugsModalOpen] = useState(false);
  const [emailSlackState, setEmailSlackState] = useState<
    Record<string, "sending" | "sent" | "error">
  >({});
  const [result, setResult] = useState<{
    key: string;
    data: DigestResponse | null;
    error: { message: string; revoked?: boolean } | null;
  } | null>(null);

  const requestKey = `${period}:${refreshTick}:${reclassifyNext ? "1" : "0"}`;
  const loading = result?.key !== requestKey;
  const data = loading ? null : result.data;
  const error = loading ? null : result.error;

  useEffect(() => {
    const controller = new AbortController();

    async function fetchDigest() {
      try {
        const query = reclassifyNext
          ? `/api/digest?period=${period}&reclassify=true`
          : `/api/digest?period=${period}`;
        const res = await fetch(query, {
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
  }, [period, requestKey, reclassifyNext]);

  const triggerRefresh = () => {
    setReclassifyNext(false);
    setRefreshTick((n) => n + 1);
  };

  // Sincroniza showLow e reseta páginas ao mudar o filtro
  useEffect(() => {
    if (quickFilter === "BAIXA") setShowLow(true);
    setPriPage(1);
    setLowPage(1);
  }, [quickFilter]);

  // Reseta páginas ao mudar a busca
  useEffect(() => {
    setPriPage(1);
    setLowPage(1);
  }, [searchQuery]);

  // Reseta páginas ao mudar o tamanho da página
  useEffect(() => {
    setPriPage(1);
    setLowPage(1);
  }, [pageSize]);

  const triggerReclassify = () => {
    setReclassifyNext(true);
    setRefreshTick((n) => n + 1);
  };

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

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const matchesSearch = useMemo(() => {
    return (email: DigestEmailItem) => {
      if (!normalizedQuery) return true;
      return (
        email.subject.toLowerCase().includes(normalizedQuery) ||
        email.from.toLowerCase().includes(normalizedQuery) ||
        email.summary.toLowerCase().includes(normalizedQuery) ||
        CATEGORY_LABELS[email.category].toLowerCase().includes(normalizedQuery)
      );
    };
  }, [normalizedQuery]);

  const prioritizedEmails = useMemo(() => {
    if (quickFilter === "BAIXA") return [];
    const base =
      data?.emails.filter((e) => e.importance === "ALTA" || e.importance === "MEDIA") ?? [];
    return base.filter((email) => {
      if (!matchesSearch(email)) return false;
      if (quickFilter === "ALTA") return email.importance === "ALTA";
      if (quickFilter === "MEDIA") return email.importance === "MEDIA";
      if (quickFilter === "ACTIONS") {
        return email.actions.length > 0 || email.deadlines.length > 0;
      }
      return true;
    });
  }, [data, matchesSearch, quickFilter]);

  const lowEmails = useMemo(() => {
    const base = data?.emails.filter((e) => e.importance === "BAIXA") ?? [];
    return base.filter(matchesSearch);
  }, [data, matchesSearch]);

  return (
    <div className="space-y-6">
      {/* Hero / Controls bar */}
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-[26px]">
              {userFirstName ? `Olá, ${userFirstName}` : "Painel de E-mails"}
            </h1>
            {data && !loading && (
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
                  data.aiEnabled
                    ? "border-indigo-200 bg-indigo-50 text-indigo-700"
                    : "border-slate-200 bg-slate-100 text-slate-600"
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    data.aiEnabled ? "bg-indigo-500" : "bg-slate-400"
                  }`}
                />
                {data.aiEnabled ? "Gemini ativo" : "Modo regras"}
              </span>
            )}
          </div>
          <p className="mt-1 text-sm text-slate-500">
            {data && !loading
              ? `Atualizado às ${formatDate(data.generatedAt)} · ${userEmail ?? "Gmail vinculado"}`
              : "Acompanhe prioridades, prazos e ações extraídas da sua caixa de entrada."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div
            role="group"
            aria-label="Período de análise"
            className="inline-flex rounded-xl border border-slate-200/90 bg-slate-100/90 p-1"
          >
            {PERIOD_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => {
                  setReclassifyNext(false);
                  setPeriod(opt.value);
                }}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  period === opt.value
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setSlugsModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-2xs transition hover:border-indigo-300 hover:bg-indigo-50/60 hover:text-indigo-700"
          >
            <SettingsIcon className="h-3.5 w-3.5" />
            <span>Configurações</span>
            {slugs.length > 0 && (
              <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-indigo-100 px-1.5 text-[10px] font-bold text-indigo-700">
                {slugs.length}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={triggerRefresh}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-2xs transition hover:border-slate-300 hover:bg-slate-50 disabled:opacity-60"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              className={`h-3.5 w-3.5 ${loading ? "animate-spin text-indigo-600" : ""}`}
              aria-hidden="true"
            >
              <path
                d="M21 12a9 9 0 1 1-2.64-6.36L21 8"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <polyline points="21 3 21 8 16 8" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            {loading ? "Analisando..." : "Atualizar"}
          </button>
        </div>
      </div>

      {/* Slack Integration Card */}
      <SlackPanel
        status={slackStatus}
        period={period}
        digestReady={Boolean(data && !loading && !error)}
        onStatusChange={setSlackStatus}
        oauthNotice={slackNotice}
      />

      {data?.aiWarning && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-2xl border border-amber-200/90 bg-amber-50/90 px-4 py-3 text-sm text-amber-900"
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            className="mt-0.5 h-4 w-4 shrink-0 text-amber-600"
            aria-hidden="true"
          >
            <path
              d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <line x1="12" y1="9" x2="12" y2="13" strokeLinecap="round" />
            <line x1="12" y1="17" x2="12.01" y2="17" strokeLinecap="round" />
          </svg>
          <span>{data.aiWarning}</span>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3.5 text-sm text-rose-800"
        >
          <span>{error.message}</span>
          {error.revoked ? (
            <a
              href="/api/auth/login"
              className="rounded-xl bg-rose-700 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-rose-800"
            >
              Reconectar Gmail
            </a>
          ) : (
            <button
              type="button"
              onClick={triggerRefresh}
              className="rounded-xl border border-rose-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-rose-800 transition hover:bg-rose-100"
            >
              Tentar novamente
            </button>
          )}
        </div>
      )}

      {/* Loading Skeleton */}
      {loading && (
        <div className="space-y-5" aria-busy="true">
          <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-4">
            {[1, 2, 3, 4].map((i) => (
              <div
                key={i}
                className="h-24 animate-pulse rounded-2xl border border-slate-200/80 bg-white"
              />
            ))}
          </div>
          <div className="grid gap-5 lg:grid-cols-12">
            <div className="h-52 animate-pulse rounded-2xl bg-slate-800/15 lg:col-span-7" />
            <div className="h-52 animate-pulse rounded-2xl border border-slate-200/80 bg-white lg:col-span-5" />
          </div>
          <div className="space-y-3">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-32 animate-pulse rounded-2xl border border-slate-200/80 bg-white"
              />
            ))}
          </div>
        </div>
      )}

      {!loading && !error && data && (
        <>
          {/* KPI Stat Cards */}
          <section className="grid grid-cols-2 gap-3.5 sm:grid-cols-4">
            <button
              type="button"
              onClick={() => { setQuickFilter("ALL"); setShowLow(true); }}
              className={`group rounded-2xl border bg-white p-4 text-left shadow-2xs transition hover:shadow-sm ${
                quickFilter === "ALL"
                  ? "border-indigo-300 ring-2 ring-indigo-500/15"
                  : "border-slate-200/90 hover:border-slate-300"
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-500">Total analisado</span>
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    className="h-4 w-4"
                    aria-hidden="true"
                  >
                    <polyline points="22 12 16 12 14 15 10 15 8 12 2 12" strokeLinecap="round" strokeLinejoin="round" />
                    <path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11Z" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </span>
              </div>
              <p className="mt-2 text-2xl font-bold tabular-nums text-slate-900">
                {data.stats.total}
              </p>
              <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                <div className="h-full w-full rounded-full bg-indigo-500" />
              </div>
            </button>

            <button
              type="button"
              onClick={() => setQuickFilter("ALTA")}
              className={`group rounded-2xl border bg-white p-4 text-left shadow-2xs transition hover:shadow-sm ${
                quickFilter === "ALTA"
                  ? "border-rose-300 ring-2 ring-rose-500/15"
                  : "border-slate-200/90 hover:border-rose-200"
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-rose-700">Alta importância</span>
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-rose-50 text-rose-600">
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    className="h-4 w-4"
                    aria-hidden="true"
                  >
                    <circle cx="12" cy="12" r="9" />
                    <line x1="12" y1="8" x2="12" y2="12" strokeLinecap="round" />
                    <line x1="12" y1="16" x2="12.01" y2="16" strokeLinecap="round" />
                  </svg>
                </span>
              </div>
              <div className="mt-2 flex items-baseline justify-between">
                <p className="text-2xl font-bold tabular-nums text-rose-700">{data.stats.alta}</p>
                <span className="text-[11px] font-medium text-slate-400">
                  {pct(data.stats.alta, data.stats.total)}%
                </span>
              </div>
              <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-rose-100/70">
                <div
                  className="h-full rounded-full bg-rose-500 transition-all"
                  style={{ width: `${pct(data.stats.alta, data.stats.total)}%` }}
                />
              </div>
            </button>

            <button
              type="button"
              onClick={() => setQuickFilter("MEDIA")}
              className={`group rounded-2xl border bg-white p-4 text-left shadow-2xs transition hover:shadow-sm ${
                quickFilter === "MEDIA"
                  ? "border-amber-300 ring-2 ring-amber-500/15"
                  : "border-slate-200/90 hover:border-amber-200"
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-amber-800">Média importância</span>
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-amber-50 text-amber-600">
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    className="h-4 w-4"
                    aria-hidden="true"
                  >
                    <polygon
                      points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </span>
              </div>
              <div className="mt-2 flex items-baseline justify-between">
                <p className="text-2xl font-bold tabular-nums text-amber-800">{data.stats.media}</p>
                <span className="text-[11px] font-medium text-slate-400">
                  {pct(data.stats.media, data.stats.total)}%
                </span>
              </div>
              <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-amber-100/70">
                <div
                  className="h-full rounded-full bg-amber-400 transition-all"
                  style={{ width: `${pct(data.stats.media, data.stats.total)}%` }}
                />
              </div>
            </button>

            <button
              type="button"
              onClick={() => setQuickFilter("BAIXA")}
              className={`group rounded-2xl border bg-white p-4 text-left shadow-2xs transition hover:shadow-sm ${
                quickFilter === "BAIXA"
                  ? "border-slate-400 ring-2 ring-slate-400/15"
                  : "border-slate-200/90 hover:border-slate-300"
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-500">Baixa importância</span>
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-slate-100 text-slate-500">
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    className="h-4 w-4"
                    aria-hidden="true"
                  >
                    <path d="M21 8v13H3V8" strokeLinecap="round" strokeLinejoin="round" />
                    <path d="M1 3h22v5H1z" strokeLinecap="round" strokeLinejoin="round" />
                    <path d="M10 12h4" strokeLinecap="round" />
                  </svg>
                </span>
              </div>
              <div className="mt-2 flex items-baseline justify-between">
                <p className="text-2xl font-bold tabular-nums text-slate-700">{data.stats.baixa}</p>
                <span className="text-[11px] font-medium text-slate-400">
                  {pct(data.stats.baixa, data.stats.total)}%
                </span>
              </div>
              <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full rounded-full bg-slate-400 transition-all"
                  style={{ width: `${pct(data.stats.baixa, data.stats.total)}%` }}
                />
              </div>
            </button>
          </section>

          {/* Bento Highlights: Executive Briefing + Actions & Deadlines */}
          <section className="grid gap-5 lg:grid-cols-12">
            <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-slate-900 via-slate-900 to-indigo-950 p-6 text-white shadow-sm lg:col-span-7">
              <div
                className="pointer-events-none absolute -right-12 -top-12 h-40 w-40 rounded-full bg-indigo-500/20 blur-2xl"
                aria-hidden="true"
              />
              <div className="relative">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-white/10 text-indigo-300 ring-1 ring-white/15">
                      <svg
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.9"
                        className="h-4 w-4"
                        aria-hidden="true"
                      >
                        <path
                          d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3L12 3Z"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    </span>
                    <div>
                      <h2 className="text-base font-semibold tracking-tight text-white">
                        O que importa agora
                      </h2>
                      <p className="text-xs text-slate-400">
                        Síntese executiva dos e-mails prioritários
                      </p>
                    </div>
                  </div>
                </div>

                {data.overview.length > 0 ? (
                  <ul className="mt-5 space-y-2.5">
                    {data.overview.map((bullet, idx) => (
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

            <div className="flex flex-col rounded-2xl border border-slate-200/90 bg-white p-6 shadow-2xs lg:col-span-5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-rose-50 text-rose-600">
                    <svg
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      className="h-4 w-4"
                      aria-hidden="true"
                    >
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
                  {data.actionItems.length}
                </span>
              </div>

              {data.actionItems.length > 0 ? (
                <ul className="mt-4 flex-1 space-y-2.5 overflow-y-auto pr-1 max-h-[300px]">
                  {data.actionItems.map((item, idx) => (
                    <li
                      key={`${item.emailId}-${idx}`}
                      className="rounded-xl border border-slate-100 bg-slate-50/70 p-3 transition hover:border-slate-200 hover:bg-slate-50"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-xs font-semibold leading-snug text-slate-900">
                          {item.text}
                        </p>
                        <a
                          href={item.gmailUrl}
                          target="_blank"
                          rel="noreferrer"
                          title="Abrir no Gmail"
                          className="shrink-0 rounded-md p-1 text-slate-400 transition hover:bg-white hover:text-slate-900"
                        >
                          <svg
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                            className="h-3.5 w-3.5"
                            aria-hidden="true"
                          >
                            <path
                              d="M7 17 17 7M7 7h10v10"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            />
                          </svg>
                        </a>
                      </div>
                      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                        <span className="max-w-[200px] truncate text-[11px] text-slate-500">
                          {item.subject}
                        </span>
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
                    <svg
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      className="h-5 w-5"
                      aria-hidden="true"
                    >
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
          </section>

          {/* Search & Quick Filter Bar */}
          {data.emails.length > 0 && (
            <section className="flex flex-col gap-3 rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-2xs sm:flex-row sm:items-center sm:justify-between">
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
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Buscar por assunto, remetente, categoria ou resumo..."
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/60 py-2 pl-9 pr-3 text-xs text-slate-900 placeholder:text-slate-400 transition focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/15"
                />
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: "ALL", label: "Todos prioritários" },
                    { id: "ALTA", label: "Alta" },
                    { id: "MEDIA", label: "Média" },
                    { id: "BAIXA", label: "Baixa" },
                    { id: "ACTIONS", label: "Com ações" },
                  ] as { id: QuickFilter; label: string }[]
                ).map((chip) => (
                  <button
                    key={chip.id}
                    type="button"
                    onClick={() => setQuickFilter(chip.id)}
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
          )}

          {/* Email Lists */}
          {data.emails.length === 0 ? (
            <div className="rounded-2xl border border-slate-200/90 bg-white p-12 text-center shadow-2xs">
              <p className="text-sm font-medium text-slate-800">Caixa de entrada vazia</p>
              <p className="mt-1 text-xs text-slate-500">
                Nenhum e-mail encontrado na Caixa de Entrada nesse período.
              </p>
            </div>
          ) : (
            <div className="space-y-6">
              {quickFilter !== "BAIXA" && (
              <section className="space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    Prioritários ({prioritizedEmails.length})
                  </h2>
                  {(quickFilter !== "ALL" || normalizedQuery) && (
                    <button
                      type="button"
                      onClick={() => { setQuickFilter("ALL"); setSearchQuery(""); }}
                      className="text-xs font-medium text-indigo-600 hover:underline"
                    >
                      Limpar filtros
                    </button>
                  )}
                </div>
                {prioritizedEmails.length > 0 ? (
                  <>
                    <ul className="space-y-3">
                      {prioritizedEmails.slice((priPage - 1) * pageSize, priPage * pageSize).map((email) => (
                        <EmailCard
                          key={email.id}
                          email={email}
                          slackLinked={slackStatus.linked}
                          onSendToSlack={(id) => void handleSendEmailToSlack(id)}
                          slackState={emailSlackState[email.id]}
                        />
                      ))}
                    </ul>
                      {prioritizedEmails.length > pageSize && (
                        <PaginationBar
                          page={priPage}
                          total={prioritizedEmails.length}
                          pageSize={pageSize}
                          idPrefix="pri"
                          onPageChange={setPriPage}
                          onPageSizeChange={setPageSize}
                        />
                      )}
                  </>
                ) : (
                  <div className="rounded-2xl border border-dashed border-slate-200 bg-white/80 p-8 text-center text-xs text-slate-500">
                    Nenhum e-mail prioritário corresponde ao filtro atual.
                  </div>
                )}
              </section>
              )}

              {lowEmails.length > 0 && (quickFilter === "ALL" || quickFilter === "BAIXA") && (
                <section className="space-y-3">
                  {quickFilter !== "BAIXA" && (
                  <button
                    type="button"
                    onClick={() => setShowLow((prev) => !prev)}
                    className="flex w-full items-center justify-between rounded-2xl border border-slate-200/90 bg-white px-4 py-3.5 text-sm font-medium text-slate-700 shadow-2xs transition hover:border-slate-300 hover:bg-slate-50"
                  >
                    <span className="flex items-center gap-2">
                      <span>Baixa importância</span>
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold tabular-nums text-slate-600">
                        {lowEmails.length}
                      </span>
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500">
                      {showLow ? "Recolher" : "Expandir"}
                      <svg
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        className={`h-4 w-4 transition-transform ${showLow ? "rotate-180" : ""}`}
                        aria-hidden="true"
                      >
                        <polyline points="6 9 12 15 18 9" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    </span>
                  </button>
                  )}
                  {quickFilter === "BAIXA" && (
                  <div className="flex items-center justify-between">
                    <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                      Baixa importância ({lowEmails.length})
                    </h2>
                    {normalizedQuery && (
                      <button
                        type="button"
                        onClick={() => { setQuickFilter("ALL"); setSearchQuery(""); }}
                        className="text-xs font-medium text-indigo-600 hover:underline"
                      >
                        Limpar filtros
                      </button>
                    )}
                  </div>
                  )}

                  {(showLow || quickFilter === "BAIXA") && (
                    <>
                      <ul className="space-y-3">
                        {lowEmails.slice((lowPage - 1) * pageSize, lowPage * pageSize).map((email) => (
                          <EmailCard
                            key={email.id}
                            email={email}
                            slackLinked={slackStatus.linked}
                            onSendToSlack={(id) => void handleSendEmailToSlack(id)}
                            slackState={emailSlackState[email.id]}
                          />
                        ))}
                      </ul>
                      {lowEmails.length > pageSize && (
                        <PaginationBar
                          page={lowPage}
                          total={lowEmails.length}
                          pageSize={pageSize}
                          idPrefix="low"
                          onPageChange={setLowPage}
                          onPageSizeChange={setPageSize}
                        />
                      )}
                    </>
                  )}
                </section>
              )}
            </div>
          )}
        </>
      )}

      <ImportanceSlugsModal
        open={slugsModalOpen}
        slugs={slugs}
        onClose={() => setSlugsModalOpen(false)}
        onSlugsChange={setSlugs}
        onReclassify={triggerReclassify}
      />
    </div>
  );
}
