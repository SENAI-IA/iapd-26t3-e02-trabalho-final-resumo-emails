import type { DigestEmailItem, DigestResponse } from "./digest";
import type { InboxPeriod } from "./gmail";
import { redactSensitiveData } from "./redact";
import type { Category, Importance } from "./rules";

export type SlackPlainTextObject = {
  type: "plain_text";
  text: string;
  emoji?: boolean;
};

export type SlackMrkdwnTextObject = {
  type: "mrkdwn";
  text: string;
};

export type SlackButtonElement = {
  type: "button";
  text: SlackPlainTextObject;
  url?: string;
  action_id?: string;
  style?: "primary" | "danger";
};

export type SlackBlock =
  | {
      type: "header";
      text: SlackPlainTextObject;
    }
  | {
      type: "divider";
    }
  | {
      type: "context";
      elements: (SlackMrkdwnTextObject | SlackPlainTextObject)[];
    }
  | {
      type: "section";
      text?: SlackMrkdwnTextObject | SlackPlainTextObject;
      fields?: (SlackMrkdwnTextObject | SlackPlainTextObject)[];
      accessory?: SlackButtonElement;
    }
  | {
      type: "actions";
      elements: SlackButtonElement[];
    };

export type SlackBlockKitPayload = {
  text: string;
  blocks: SlackBlock[];
};

const MAX_BLOCKS = 50;
const MAX_HEADER_CHARS = 150;
const MAX_SECTION_CHARS = 2900;
const MAX_EMAILS_IN_DIGEST = 8;
const MAX_ACTIONS_IN_DIGEST = 6;

const PERIOD_LABELS: Record<InboxPeriod, string> = {
  "24h": "Últimas 24 horas",
  "3d": "Últimos 3 dias",
  "7d": "Últimos 7 dias",
};

const IMPORTANCE_META: Record<Importance, { emoji: string; label: string }> = {
  ALTA: { emoji: "🔴", label: "Alta" },
  MEDIA: { emoji: "🟡", label: "Média" },
  BAIXA: { emoji: "⚪", label: "Baixa" },
};

const CATEGORY_LABELS: Record<Category, string> = {
  ACAO: "Ação necessária",
  PRAZO: "Prazo / Evento",
  FINANCEIRO: "Financeiro",
  INFORMATIVO: "Informativo",
  NEWSLETTER: "Newsletter / Promoção",
  NOTIFICACAO: "Notificação",
};

/** Valida que a URL é um Incoming Webhook oficial do Slack (evita SSRF). */
export function isValidSlackWebhookUrl(raw: string): boolean {
  try {
    const url = new URL(raw.trim());
    if (url.protocol !== "https:") return false;
    if (url.hostname !== "hooks.slack.com") return false;
    // Formato padrão: /services/<workspace>/<canal>/<token>
    return /^\/services\/[A-Za-z0-9_-]+\/[A-Za-z0-9_-]+\/[A-Za-z0-9_-]+$/.test(url.pathname);
  } catch {
    return false;
  }
}

/** Escapa caracteres especiais do Slack mrkdwn. */
export function escapeSlackMrkdwn(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export function truncateText(text: string, maxLen: number): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, Math.max(0, maxLen - 1))}…`;
}

/**
 * Como truncateText, mas para blocos mrkdwn de várias linhas: normaliza espaços dentro de
 * cada linha e mantém as quebras (no máximo uma linha em branco seguida), para que listas
 * e cartões não virem um parágrafo corrido no Slack.
 */
export function truncateMultiline(text: string, maxLen: number): string {
  const clean = text
    .replace(/[^\S\n]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, Math.max(0, maxLen - 1)).trimEnd()}…`;
}

function formatDatePtBr(iso: string): string {
  try {
    // Fuso fixo: em Docker/deploy o servidor costuma rodar em UTC e mostraria +3 h
    return new Intl.DateTimeFormat("pt-BR", {
      day: "2-digit",
      month: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "America/Sao_Paulo",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

function formatDeadline(dateStr: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  if (match) return `${match[3]}/${match[2]}/${match[1]}`;
  // Texto livre vem do modelo/e-mail: escapa para não virar <!channel> ou link falso no Slack
  return escapeSlackMrkdwn(dateStr);
}

/** Monta mensagem Block Kit de teste ao vincular o Slack. */
export function buildSlackTestMessage(accountEmail: string): SlackBlockKitPayload {
  const safeEmail = escapeSlackMrkdwn(accountEmail);
  return {
    text: `EmailHub conectado com sucesso para ${accountEmail}.`,
    blocks: [
      {
        type: "header",
        text: {
          type: "plain_text",
          text: "✅ EmailHub conectado ao Slack",
          emoji: true,
        },
      },
      {
        type: "section",
        text: {
          type: "mrkdwn",
          text: `Sua conta *${safeEmail}* foi vinculada com sucesso. Agora você pode enviar resumos gerais e e-mails prioritários diretamente para este canal usando *Block Kit*.`,
        },
      },
      {
        type: "context",
        elements: [
          {
            type: "mrkdwn",
            text: `Enviado pelo EmailHub em ${formatDatePtBr(new Date().toISOString())}`,
          },
        ],
      },
    ],
  };
}

/** Monta payload Block Kit para o resumo geral (Digest) de um período. */
export function buildDigestSlackBlocks(
  digest: DigestResponse,
  accountEmail: string,
): SlackBlockKitPayload {
  const periodLabel = PERIOD_LABELS[digest.period] ?? digest.period;
  const blocks: SlackBlock[] = [];

  blocks.push({
    type: "header",
    text: {
      type: "plain_text",
      text: truncateText(`📬 Resumo EmailHub — ${periodLabel}`, MAX_HEADER_CHARS),
      emoji: true,
    },
  });

  blocks.push({
    type: "context",
    elements: [
      {
        type: "mrkdwn",
        text: `Conta: *${escapeSlackMrkdwn(accountEmail)}*  •  Gerado em ${formatDatePtBr(digest.generatedAt)}`,
      },
    ],
  });

  blocks.push({
    type: "section",
    fields: [
      { type: "mrkdwn", text: `*Total analisado:*\n${digest.stats.total}` },
      { type: "mrkdwn", text: `*🔴 Alta importância:*\n${digest.stats.alta}` },
      { type: "mrkdwn", text: `*🟡 Média importância:*\n${digest.stats.media}` },
      { type: "mrkdwn", text: `*⚪ Baixa importância:*\n${digest.stats.baixa}` },
    ],
  });

  blocks.push({ type: "divider" });

  // O que importa agora
  if (digest.overview.length > 0) {
    const overviewLines = digest.overview
      .slice(0, 6)
      .map((b) => `• ${escapeSlackMrkdwn(redactSensitiveData(b))}`)
      .join("\n");
    blocks.push({
      type: "section",
      text: {
        type: "mrkdwn",
        text: truncateMultiline(`*O que importa agora*\n${overviewLines}`, MAX_SECTION_CHARS),
      },
    });
  } else {
    blocks.push({
      type: "section",
      text: {
        type: "mrkdwn",
        text: "*O que importa agora*\nNenhum e-mail de alta ou média importância neste período.",
      },
    });
  }

  // Ações e prazos
  if (digest.actionItems.length > 0) {
    const actionLines = digest.actionItems
      .slice(0, MAX_ACTIONS_IN_DIGEST)
      .map((item) => {
        const deadlineTag = item.deadline ? ` *(Prazo: ${formatDeadline(item.deadline)})*` : "";
        return `• ${escapeSlackMrkdwn(redactSensitiveData(item.text))}${deadlineTag} — _${escapeSlackMrkdwn(item.from)}_ (<${item.gmailUrl}|Abrir>)`;
      })
      .join("\n");

    blocks.push({ type: "divider" });
    blocks.push({
      type: "section",
      text: {
        type: "mrkdwn",
        text: truncateMultiline(`*📌 Ações e prazos*\n${actionLines}`, MAX_SECTION_CHARS),
      },
    });
  }

  // E-mails prioritários (Alta e Média)
  const prioritized = digest.emails.filter(
    (e) => e.importance === "ALTA" || e.importance === "MEDIA",
  );

  if (prioritized.length > 0) {
    blocks.push({ type: "divider" });
    blocks.push({
      type: "section",
      text: {
        type: "mrkdwn",
        text: `*E-mails prioritários (${prioritized.length})*`,
      },
    });

    const displayed = prioritized.slice(0, MAX_EMAILS_IN_DIGEST);
    for (const email of displayed) {
      // Reserva espaço para o footer de contexto e respeita o limite de 50 blocos do Slack
      if (blocks.length >= MAX_BLOCKS - 2) break;

      const meta = IMPORTANCE_META[email.importance];
      const catLabel = CATEGORY_LABELS[email.category] ?? email.category;
      const lines = [
        `${meta.emoji} *${escapeSlackMrkdwn(truncateText(redactSensitiveData(email.subject), 120))}*`,
        `_${escapeSlackMrkdwn(truncateText(email.from, 90))}_  •  ${catLabel}  •  ${formatDatePtBr(email.receivedAt)}`,
        escapeSlackMrkdwn(truncateText(redactSensitiveData(email.summary), 400)),
      ];

      if (email.deadlines.length > 0) {
        lines.push(`⏰ *Prazos:* ${email.deadlines.map(formatDeadline).join(", ")}`);
      }

      blocks.push({
        type: "section",
        text: {
          type: "mrkdwn",
          text: truncateMultiline(lines.join("\n"), MAX_SECTION_CHARS),
        },
        accessory: {
          type: "button",
          text: {
            type: "plain_text",
            text: "Abrir no Gmail",
            emoji: true,
          },
          url: email.gmailUrl,
          action_id: `open_gmail_${email.id.slice(0, 24)}`,
        },
      });
    }

    const remaining = prioritized.length - displayed.length;
    if (remaining > 0 && blocks.length < MAX_BLOCKS) {
      blocks.push({
        type: "context",
        elements: [
          {
            type: "mrkdwn",
            text: `+${remaining} e-mail(s) prioritário(s) disponível(is) no painel do EmailHub.`,
          },
        ],
      });
    }
  }

  return {
    text: `Resumo EmailHub (${periodLabel}): ${digest.stats.alta} alta, ${digest.stats.media} média, ${digest.stats.baixa} baixa importância.`,
    blocks: blocks.slice(0, MAX_BLOCKS),
  };
}

/** Monta payload Block Kit para o resumo de um único e-mail. */
export function buildEmailSlackBlocks(
  email: DigestEmailItem,
  accountEmail: string,
): SlackBlockKitPayload {
  const meta = IMPORTANCE_META[email.importance];
  const catLabel = CATEGORY_LABELS[email.category] ?? email.category;
  const safeSubject = redactSensitiveData(email.subject);
  const safeSummary = redactSensitiveData(email.summary);
  const safeReason = email.reason ? redactSensitiveData(email.reason) : "";

  const blocks: SlackBlock[] = [
    {
      type: "header",
      text: {
        type: "plain_text",
        text: truncateText(`${meta.emoji} ${safeSubject}`, MAX_HEADER_CHARS),
        emoji: true,
      },
    },
    {
      type: "context",
      elements: [
        {
          type: "mrkdwn",
          text: `Conta: *${escapeSlackMrkdwn(accountEmail)}*  •  Recebido em ${formatDatePtBr(email.receivedAt)}`,
        },
      ],
    },
    {
      type: "section",
      fields: [
        { type: "mrkdwn", text: `*Remetente:*\n${escapeSlackMrkdwn(truncateText(email.from, 120))}` },
        { type: "mrkdwn", text: `*Importância:*\n${meta.emoji} ${meta.label}` },
        { type: "mrkdwn", text: `*Categoria:*\n${catLabel}` },
        { type: "mrkdwn", text: `*Anexos:*\n${email.hasAttachments ? "Sim" : "Não"}` },
      ],
    },
    { type: "divider" },
    {
      type: "section",
      text: {
        type: "mrkdwn",
        text: truncateMultiline(
          `*Resumo*\n${escapeSlackMrkdwn(safeSummary)}${
            safeReason ? `\n\n_Motivo: ${escapeSlackMrkdwn(safeReason)}_` : ""
          }`,
          MAX_SECTION_CHARS,
        ),
      },
    },
  ];

  if (email.actions.length > 0 || email.deadlines.length > 0) {
    const details: string[] = [];
    if (email.deadlines.length > 0) {
      details.push(`*⏰ Prazos:* ${email.deadlines.map(formatDeadline).join(", ")}`);
    }
    if (email.actions.length > 0) {
      details.push(
        `*📌 Ações:*\n${email.actions.map((a) => `• ${escapeSlackMrkdwn(redactSensitiveData(a))}`).join("\n")}`,
      );
    }
    blocks.push({
      type: "section",
      text: {
        type: "mrkdwn",
        text: truncateMultiline(details.join("\n"), MAX_SECTION_CHARS),
      },
    });
  }

  blocks.push({
    type: "actions",
    elements: [
      {
        type: "button",
        text: {
          type: "plain_text",
          text: "Abrir no Gmail",
          emoji: true,
        },
        url: email.gmailUrl,
        style: "primary",
        action_id: `open_gmail_${email.id.slice(0, 24)}`,
      },
    ],
  });

  return {
    text: `${meta.emoji} [${meta.label}] ${safeSubject} — ${safeSummary}`,
    blocks,
  };
}
