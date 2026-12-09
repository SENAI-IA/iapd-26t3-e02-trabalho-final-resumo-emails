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
    <section className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
              status.linked
                ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                : "border-zinc-200 bg-zinc-100 text-zinc-700"
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                status.linked ? "bg-emerald-500" : "bg-zinc-400"
              }`}
            />
            {status.linked ? "Slack vinculado" : "Slack não vinculado"}
          </span>

          {status.linked ? (
            <span className="text-xs text-zinc-600">
              {destinationLabel ? (
                <>
                  Destino: <span className="font-medium text-zinc-900">{destinationLabel}</span>
                </>
              ) : (
                "Incoming Webhook ativo"
              )}
              {status.lastSentAt && (
                <span className="text-zinc-400">
                  {" "}
                  · Último envio às {formatDate(status.lastSentAt)}
                </span>
              )}
            </span>
          ) : (
            <span className="text-xs text-zinc-500">
              Vincule seu Slack para enviar resumos dos e-mails formatados com Block Kit.
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {status.linked ? (
            <>
              <button
                type="button"
                onClick={() => void handleSend("digest")}
                disabled={busyAction !== null || !digestReady}
                className="rounded-lg bg-zinc-900 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-zinc-800 disabled:opacity-50"
              >
                {busyAction === "digest"
                  ? "Enviando resumo..."
                  : `Enviar resumo (${PERIOD_SHORT[period]}) ao Slack`}
              </button>
              <button
                type="button"
                onClick={() => void handleSend("test")}
                disabled={busyAction !== null}
                className="rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 transition hover:bg-zinc-100 disabled:opacity-50"
              >
                {busyAction === "test" ? "Testando..." : "Testar"}
              </button>
              <button
                type="button"
                onClick={() => void handleUnlink()}
                disabled={busyAction !== null}
                className="rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-red-700 transition hover:bg-red-50 disabled:opacity-50"
              >
                {busyAction === "unlink" ? "Desvinculando..." : "Desvincular"}
              </button>
            </>
          ) : (
            <>
              {status.oauthConfigured && (
                <a
                  href="/api/slack/oauth/start"
                  className="rounded-lg bg-zinc-900 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-zinc-800"
                >
                  Conectar com Slack (OAuth)
                </a>
              )}
              <button
                type="button"
                onClick={() => {
                  setFormOpen((prev) => !prev);
                  setFeedback(null);
                }}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  status.oauthConfigured
                    ? "border border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-100"
                    : "bg-zinc-900 text-white hover:bg-zinc-800"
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
          className="mt-3 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-900"
        >
          {oauthNotice}
        </div>
      )}

      {feedback && (
        <div
          role={feedback.type === "error" ? "alert" : "status"}
          className={`mt-3 rounded-lg border px-3 py-2 text-xs ${
            feedback.type === "error"
              ? "border-red-200 bg-red-50 text-red-800"
              : "border-emerald-200 bg-emerald-50 text-emerald-800"
          }`}
        >
          {feedback.text}
        </div>
      )}

      {!status.linked && formOpen && (
        <form
          onSubmit={(e) => void handleLink(e)}
          className="mt-4 space-y-3 border-t border-zinc-100 pt-4"
        >
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-zinc-800">
              Vincular via Incoming Webhook do Slack
            </p>
            <button
              type="button"
              onClick={() => setShowHelp((prev) => !prev)}
              className="text-xs font-medium text-zinc-600 underline underline-offset-2 hover:text-zinc-900"
            >
              {showHelp ? "Ocultar passo a passo" : "Como obter a URL?"}
            </button>
          </div>

          {showHelp && (
            <ol className="list-decimal space-y-1 rounded-lg bg-zinc-50 px-6 py-3 text-xs text-zinc-700">
              <li>
                Acesse{" "}
                <a
                  href="https://api.slack.com/apps"
                  target="_blank"
                  rel="noreferrer"
                  className="font-medium text-zinc-900 underline"
                >
                  api.slack.com/apps
                </a>{" "}
                e clique em <strong>Create New App → From scratch</strong>.
              </li>
              <li>
                No menu lateral, abra <strong>Incoming Webhooks</strong> e ative a opção{" "}
                <strong>Activate Incoming Webhooks</strong>.
              </li>
              <li>
                Clique em <strong>Add New Webhook to Workspace</strong>, escolha o canal de destino
                e autorize.
              </li>
              <li>
                Copie a <strong>Webhook URL</strong> (começa com{" "}
                <code>https://hooks.slack.com/services/...</code>) e cole abaixo.
              </li>
            </ol>
          )}

          <div className="grid gap-3 sm:grid-cols-3">
            <label className="block sm:col-span-2">
              <span className="text-xs font-medium text-zinc-700">Webhook URL do Slack *</span>
              <input
                type="url"
                required
                value={webhookUrl}
                onChange={(e) => setWebhookUrl(e.target.value)}
                placeholder="https://hooks.slack.com/services/WORKSPACE/CANAL/TOKEN"
                className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-900 focus:outline-none"
              />
            </label>

            <label className="block">
              <span className="text-xs font-medium text-zinc-700">Canal (opcional)</span>
              <input
                type="text"
                value={channelName}
                onChange={(e) => setChannelName(e.target.value)}
                placeholder="#resumo-emails"
                maxLength={80}
                className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-900 focus:outline-none"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex items-center gap-2 text-xs text-zinc-600">
              <input
                type="checkbox"
                checked={sendTestOnLink}
                onChange={(e) => setSendTestOnLink(e.target.checked)}
                className="rounded border-zinc-300"
              />
              Enviar mensagem de teste ao vincular
            </label>

            <button
              type="submit"
              disabled={busyAction === "link"}
              className="rounded-lg bg-zinc-900 px-4 py-2 text-xs font-medium text-white transition hover:bg-zinc-800 disabled:opacity-50"
            >
              {busyAction === "link" ? "Validando e salvando..." : "Salvar e vincular"}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
