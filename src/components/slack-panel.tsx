"use client";

import { useState, type FormEvent } from "react";
import type { InboxPeriod } from "@/lib/gmail";
import type { SlackStatus } from "@/lib/slack";

type SlackPanelProps = {
  status: SlackStatus;
  period: InboxPeriod;
  digestReady: boolean;
  onStatusChange: (next: SlackStatus) => void;
  oauthNotice?: string | null;
};

const PERIOD_SHORT: Record<InboxPeriod, string> = {
  "24h": "24h",
  "3d": "3 dias",
  "7d": "7 dias",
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

export function SlackIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M6.5 15a2 2 0 1 1-2-2h2v2Zm1 0a2 2 0 1 1 4 0v5a2 2 0 1 1-4 0v-5Z"
        fill="#E01E5A"
      />
      <path
        d="M9.5 6.5a2 2 0 1 1 2-2v2h-2Zm0 1a2 2 0 1 1 0 4h-5a2 2 0 1 1 0-4h5Z"
        fill="#36C5F0"
      />
      <path
        d="M17.5 9.5a2 2 0 1 1 2 2h-2v-2Zm-1 0a2 2 0 1 1-4 0v-5a2 2 0 1 1 4 0v5Z"
        fill="#2EB67D"
      />
      <path
        d="M14.5 17.5a2 2 0 1 1-2 2v-2h2Zm0-1a2 2 0 1 1 0-4h5a2 2 0 1 1 0 4h-5Z"
        fill="#ECB22E"
      />
    </svg>
  );
}

export function SlackPanel({
  status,
  period,
  digestReady,
  onStatusChange,
  oauthNotice,
}: SlackPanelProps) {
  const [formOpen, setFormOpen] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [webhookUrl, setWebhookUrl] = useState("");
  const [channelName, setChannelName] = useState("");
  const [sendTestOnLink, setSendTestOnLink] = useState(true);

  const [busyAction, setBusyAction] = useState<"link" | "unlink" | "digest" | "test" | null>(null);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(
    null,
  );

  async function handleLink(e: FormEvent) {
    e.preventDefault();
    setFeedback(null);
    setBusyAction("link");

    try {
      const res = await fetch("/api/slack", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          webhookUrl,
          channelName: channelName.trim() || undefined,
          sendTest: sendTestOnLink,
        }),
      });

      const body = (await res.json()) as { ok?: boolean; status?: SlackStatus; error?: string };
      if (!res.ok || !body.status) {
        setFeedback({
          type: "error",
          text: body.error ?? "Não foi possível vincular o Slack.",
        });
        return;
      }

      onStatusChange(body.status);
      setWebhookUrl("");
      setChannelName("");
      setFormOpen(false);
      setFeedback({
        type: "success",
        text: sendTestOnLink
          ? "Slack vinculado e mensagem de teste enviada!"
          : "Slack vinculado com sucesso!",
      });
    } catch {
      setFeedback({ type: "error", text: "Falha de conexão com o servidor local." });
    } finally {
      setBusyAction(null);
    }
  }

  async function handleUnlink() {
    setFeedback(null);
    setBusyAction("unlink");

    try {
      const res = await fetch("/api/slack", { method: "DELETE" });
      const body = (await res.json()) as { ok?: boolean; status?: SlackStatus; error?: string };
      if (!res.ok || !body.status) {
        setFeedback({
          type: "error",
          text: body.error ?? "Não foi possível desvincular o Slack.",
        });
        return;
      }

      onStatusChange(body.status);
      setFeedback({ type: "success", text: "Slack desvinculado." });
    } catch {
      setFeedback({ type: "error", text: "Falha de conexão com o servidor local." });
    } finally {
      setBusyAction(null);
    }
  }

  async function handleSend(type: "digest" | "test") {
    setFeedback(null);
    setBusyAction(type);

    try {
      const res = await fetch("/api/slack/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(type === "digest" ? { type: "digest", period } : { type: "test" }),
      });

      const body = (await res.json()) as {
        ok?: boolean;
        sentAt?: string;
        error?: string;
      };

      if (!res.ok) {
        setFeedback({
          type: "error",
          text: body.error ?? "Não foi possível enviar para o Slack.",
        });
        return;
      }

      if (body.sentAt) {
        onStatusChange({ ...status, lastSentAt: body.sentAt });
      }

      setFeedback({
        type: "success",
        text:
          type === "digest"
            ? `Resumo (${PERIOD_SHORT[period]}) enviado para o Slack com Block Kit!`
            : "Mensagem de teste enviada para o Slack!",
      });
    } catch {
      setFeedback({ type: "error", text: "Falha de conexão com o servidor local." });
    } finally {
      setBusyAction(null);
    }
  }

  const destinationLabel = [status.teamName, status.channelName].filter(Boolean).join(" · ");

  return (
    <section className="rounded-2xl border border-slate-200/90 bg-white/95 p-4 shadow-xs backdrop-blur-xs transition">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200/80 bg-slate-50 shadow-2xs">
            <SlackIcon className="h-5 w-5" />
          </div>

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-semibold text-slate-900">Integração com Slack</h2>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                  status.linked
                    ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                    : "border-slate-200 bg-slate-100 text-slate-600"
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    status.linked ? "bg-emerald-500" : "bg-slate-400"
                  }`}
                />
                {status.linked ? "Conectado" : "Não vinculado"}
              </span>
            </div>

            {status.linked ? (
              <p className="mt-0.5 text-xs text-slate-500">
                {destinationLabel ? (
                  <>
                    Canal <span className="font-medium text-slate-800">{destinationLabel}</span>
                  </>
                ) : (
                  "Incoming Webhook ativo"
                )}
                {status.lastSentAt && (
                  <span> · Último envio às {formatDate(status.lastSentAt)}</span>
                )}
              </p>
            ) : (
              <p className="mt-0.5 text-xs text-slate-500">
                Envie o resumo geral e e-mails prioritários para o Slack formatados com Block Kit.
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {status.linked ? (
            <>
              <button
                type="button"
                onClick={() => void handleSend("digest")}
                disabled={busyAction !== null || !digestReady}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-medium text-white shadow-xs transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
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
                    d="M22 2 11 13M22 2l-7 20-4-9-9-4 20-7Z"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
                {busyAction === "digest"
                  ? "Enviando resumo..."
                  : `Enviar resumo (${PERIOD_SHORT[period]})`}
              </button>
              <button
                type="button"
                onClick={() => void handleSend("test")}
                disabled={busyAction !== null}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition hover:border-slate-300 hover:bg-slate-50 disabled:opacity-50"
              >
                {busyAction === "test" ? "Testando..." : "Testar"}
              </button>
              <button
                type="button"
                onClick={() => void handleUnlink()}
                disabled={busyAction !== null}
                className="rounded-xl border border-transparent px-2.5 py-2 text-xs font-medium text-rose-600 transition hover:border-rose-200 hover:bg-rose-50 disabled:opacity-50"
              >
                {busyAction === "unlink" ? "Desvinculando..." : "Desvincular"}
              </button>
            </>
          ) : (
            <>
              {status.oauthConfigured && (
                <a
                  href="/api/slack/oauth/start"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-medium text-white shadow-xs transition hover:bg-slate-800"
                >
                  <SlackIcon className="h-3.5 w-3.5" />
                  Conectar com Slack
                </a>
              )}
              <button
                type="button"
                onClick={() => {
                  setFormOpen((prev) => !prev);
                  setFeedback(null);
                }}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-medium transition ${
                  status.oauthConfigured
                    ? "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                    : "bg-slate-900 text-white shadow-xs hover:bg-slate-800"
                }`}
              >
                {formOpen ? "Fechar" : "Vincular Slack"}
              </button>
            </>
          )}
        </div>
      </div>

      {oauthNotice && !feedback && (
        <div
          role="status"
          className="mt-3 rounded-xl border border-sky-200 bg-sky-50 px-3.5 py-2.5 text-xs font-medium text-sky-900"
        >
          {oauthNotice}
        </div>
      )}

      {feedback && (
        <div
          role={feedback.type === "error" ? "alert" : "status"}
          className={`mt-3 rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
            feedback.type === "error"
              ? "border-rose-200 bg-rose-50 text-rose-800"
              : "border-emerald-200 bg-emerald-50 text-emerald-800"
          }`}
        >
          {feedback.text}
        </div>
      )}

      {!status.linked && formOpen && (
        <form
          onSubmit={(e) => void handleLink(e)}
          className="mt-4 space-y-3.5 border-t border-slate-100 pt-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold text-slate-800">
              Vincular via Incoming Webhook do Slack
            </p>
            <button
              type="button"
              onClick={() => setShowHelp((prev) => !prev)}
              className="text-xs font-medium text-indigo-600 transition hover:text-indigo-700 hover:underline"
            >
              {showHelp ? "Ocultar passo a passo" : "Como obter a URL?"}
            </button>
          </div>

          {showHelp && (
            <ol className="list-decimal space-y-1.5 rounded-xl border border-slate-200/80 bg-slate-50/90 px-6 py-3.5 text-xs leading-relaxed text-slate-700">
              <li>
                Acesse{" "}
                <a
                  href="https://api.slack.com/apps"
                  target="_blank"
                  rel="noreferrer"
                  className="font-semibold text-indigo-600 underline underline-offset-2"
                >
                  api.slack.com/apps
                </a>{" "}
                e clique em <strong>Create New App</strong>. Na seção <em>From scratch</em>, selecione{" "}
                <strong>Pick features</strong> e clique em <strong>Continue</strong>.
              </li>
              <li>
                Preencha o <strong>App name</strong>, selecione o <strong>Workspace</strong> e clique
                em <strong>Review App</strong>. Na etapa seguinte, confirme a criação do app.
              </li>
              <li>
                No menu lateral, abra <strong>Incoming Webhooks</strong> e ative a opção{" "}
                <strong>Activate Incoming Webhooks</strong>.
              </li>
              <li>
                Clique em <strong>Add New Webhook to Workspace</strong>, escolha o canal de destino
                e clique em <strong>Authorize</strong> (para canal privado, você precisa ser membro
                dele).
              </li>
              <li>
                Em <strong>Webhook URLs for Your Workspace</strong>, copie a URL gerada (começa com{" "}
                <code className="rounded bg-white px-1.5 py-0.5 text-[11px] text-slate-800">
                  https://hooks.slack.com/services/...
                </code>
                ) e cole abaixo.
              </li>
            </ol>
          )}

          <div className="grid gap-3 sm:grid-cols-3">
            <label className="block sm:col-span-2">
              <span className="text-xs font-medium text-slate-700">Webhook URL do Slack *</span>
              <input
                type="url"
                required
                value={webhookUrl}
                onChange={(e) => setWebhookUrl(e.target.value)}
                placeholder="https://hooks.slack.com/services/WORKSPACE/CANAL/TOKEN"
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2 text-xs text-slate-900 placeholder:text-slate-400 transition focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/15"
              />
            </label>

            <label className="block">
              <span className="text-xs font-medium text-slate-700">Canal (opcional)</span>
              <input
                type="text"
                value={channelName}
                onChange={(e) => setChannelName(e.target.value)}
                placeholder="#resumo-emails"
                maxLength={80}
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2 text-xs text-slate-900 placeholder:text-slate-400 transition focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/15"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-600">
              <input
                type="checkbox"
                checked={sendTestOnLink}
                onChange={(e) => setSendTestOnLink(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              Enviar mensagem de teste ao vincular
            </label>

            <button
              type="submit"
              disabled={busyAction === "link"}
              className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-medium text-white shadow-xs transition hover:bg-slate-800 disabled:opacity-50"
            >
              {busyAction === "link" ? "Validando e salvando..." : "Salvar e vincular"}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
