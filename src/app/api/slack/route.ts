import { NextResponse } from "next/server";
import { z } from "zod";
import { checkRateLimit } from "@/lib/rate-limit";
import { getCurrentUser } from "@/lib/session";
import {
  getSlackStatus,
  postToSlackWebhook,
  saveSlackIntegration,
  SlackDeliveryError,
  unlinkSlackIntegration,
} from "@/lib/slack";
import { buildSlackTestMessage, isValidSlackWebhookUrl } from "@/lib/slack-blocks";

const linkSchema = z.object({
  webhookUrl: z.string().trim().min(1, "Informe a URL do Webhook do Slack."),
  channelName: z.string().trim().max(80).optional(),
  teamName: z.string().trim().max(80).optional(),
  sendTest: z.boolean().optional().default(true),
});

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json(
      { error: "Sessão inválida ou Gmail não vinculado.", code: "UNAUTHENTICATED" },
      { status: 401 },
    );
  }

  const status = await getSlackStatus(user.id);
  return NextResponse.json(status);
}

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json(
      { error: "Sessão inválida ou Gmail não vinculado.", code: "UNAUTHENTICATED" },
      { status: 401 },
    );
  }

  const rateLimit = checkRateLimit("slackLinkTest", user.id);
  if (!rateLimit.allowed) {
    return NextResponse.json(
      {
        error: `Muitas tentativas de vinculação/teste do Slack. Aguarde ${rateLimit.retryAfterSeconds}s e tente novamente.`,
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

  const parsed = linkSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Dados inválidos." },
      { status: 400 },
    );
  }

  const { webhookUrl, channelName, teamName, sendTest } = parsed.data;

  if (!isValidSlackWebhookUrl(webhookUrl)) {
    return NextResponse.json(
      {
        error:
          "URL inválida. Use um Incoming Webhook oficial do Slack (https://hooks.slack.com/services/...).",
      },
      { status: 400 },
    );
  }

  try {
    if (sendTest) {
      await postToSlackWebhook(webhookUrl, buildSlackTestMessage(user.email));
    }

    await saveSlackIntegration({
      userId: user.id,
      webhookUrl,
      channelName,
      teamName,
      mode: "WEBHOOK",
    });

    const status = await getSlackStatus(user.id);
    return NextResponse.json({ ok: true, status });
  } catch (err) {
    if (err instanceof SlackDeliveryError) {
      return NextResponse.json(
        {
          error: `Não foi possível validar o webhook no Slack: ${err.message}`,
        },
        { status: 502 },
      );
    }
    console.error("[api/slack] Erro ao vincular Slack:", err instanceof Error ? err.message : err);
    return NextResponse.json(
      { error: "Não foi possível salvar a integração com o Slack." },
      { status: 500 },
    );
  }
}

export async function DELETE() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json(
      { error: "Sessão inválida ou Gmail não vinculado.", code: "UNAUTHENTICATED" },
      { status: 401 },
    );
  }

  await unlinkSlackIntegration(user.id);
  const status = await getSlackStatus(user.id);
  return NextResponse.json({ ok: true, status });
}
