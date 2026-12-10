import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { getDigestForUser, type DigestEmailItem } from "@/lib/digest";
import { GmailAccessRevokedError } from "@/lib/google-oauth";
import { checkRateLimit } from "@/lib/rate-limit";
import type { Category, Importance } from "@/lib/rules";
import { getCurrentUser } from "@/lib/session";
import {
  sendSlackPayloadForUser,
  SlackDeliveryError,
  SlackNotLinkedError,
} from "@/lib/slack";
import {
  buildDigestSlackBlocks,
  buildEmailSlackBlocks,
  buildSlackTestMessage,
} from "@/lib/slack-blocks";

const sendSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("digest"),
    period: z.enum(["24h", "3d", "7d"]).default("24h"),
  }),
  z.object({
    type: z.literal("email"),
    emailId: z.string().min(1, "ID do e-mail obrigatório."),
  }),
  z.object({
    type: z.literal("test"),
  }),
]);

function safeParseStringArray(raw: string): string[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === "string") : [];
  } catch {
    return [];
  }
}

function normalizeImportance(value: string | null): Importance {
  if (value === "ALTA" || value === "MEDIA" || value === "BAIXA") return value;
  return "MEDIA";
}

function normalizeCategory(value: string | null): Category {
  const valid: Category[] = [
    "ACAO",
    "PRAZO",
    "FINANCEIRO",
    "INFORMATIVO",
    "NEWSLETTER",
    "NOTIFICACAO",
  ];
  return valid.includes(value as Category) ? (value as Category) : "INFORMATIVO";
}

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json(
      { error: "Sessão inválida ou Gmail não vinculado.", code: "UNAUTHENTICATED" },
      { status: 401 },
    );
  }

  const rateLimit = checkRateLimit("slackSend", user.id);
  if (!rateLimit.allowed) {
    return NextResponse.json(
      {
        error: `Limite de envios para o Slack atingido. Aguarde ${rateLimit.retryAfterSeconds}s e tente novamente.`,
        code: "RATE_LIMITED",
        retryAfterSeconds: rateLimit.retryAfterSeconds,
      },
      { status: 429, headers: { "Retry-After": String(rateLimit.retryAfterSeconds) } },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Corpo JSON inválido." }, { status: 400 });
  }

  const parsed = sendSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Parâmetros inválidos." },
      { status: 400 },
    );
  }

  try {
    if (parsed.data.type === "test") {
      const payload = buildSlackTestMessage(user.email);
      const { sentAt } = await sendSlackPayloadForUser(user.id, payload);
      return NextResponse.json({ ok: true, sentAt });
    }

    if (parsed.data.type === "digest") {
      const digest = await getDigestForUser(user.id, parsed.data.period);
      const payload = buildDigestSlackBlocks(digest, user.email);
      const { sentAt } = await sendSlackPayloadForUser(user.id, payload);
      return NextResponse.json({ ok: true, sentAt, blocksCount: payload.blocks.length });
    }

    const row = await db.emailSummary.findUnique({
      where: {
        userId_gmailMessageId: {
          userId: user.id,
          gmailMessageId: parsed.data.emailId,
        },
      },
    });

    if (!row) {
      return NextResponse.json(
        { error: "Resumo do e-mail não encontrado. Atualize o painel e tente novamente." },
        { status: 404 },
      );
    }

    const item: DigestEmailItem = {
      id: row.gmailMessageId,
      threadId: row.threadId,
      from: row.from,
      subject: row.subject,
      receivedAt: row.receivedAt.toISOString(),
      importance: normalizeImportance(row.importance),
      category: normalizeCategory(row.category),
      summary: row.summary || row.snippet || row.subject,
      reason: row.reason || "",
      actions: safeParseStringArray(row.actions),
      deadlines: safeParseStringArray(row.deadlines),
      hasAttachments: row.hasAttachments,
      source: row.source === "LLM" ? "LLM" : "REGRA",
      gmailUrl: `https://mail.google.com/mail/u/0/#inbox/${row.gmailMessageId}`,
    };

    const payload = buildEmailSlackBlocks(item, user.email);
    const { sentAt } = await sendSlackPayloadForUser(user.id, payload);
    return NextResponse.json({ ok: true, sentAt, blocksCount: payload.blocks.length });
  } catch (err) {
    if (err instanceof SlackNotLinkedError) {
      return NextResponse.json({ error: err.message, code: "SLACK_NOT_LINKED" }, { status: 400 });
    }
    if (err instanceof GmailAccessRevokedError) {
      return NextResponse.json({ error: err.message, code: "GMAIL_REVOKED" }, { status: 401 });
    }
    if (err instanceof SlackDeliveryError) {
      return NextResponse.json({ error: err.message, code: "SLACK_DELIVERY_ERROR" }, { status: 502 });
    }
    console.error("[api/slack/send] Erro ao enviar para o Slack:", err instanceof Error ? err.message : err);
    return NextResponse.json(
      { error: "Não foi possível enviar o resumo para o Slack." },
      { status: 500 },
    );
  }
}
