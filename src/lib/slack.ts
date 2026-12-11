import "server-only";
import { decrypt, encrypt } from "./crypto";
import { db } from "./db";
import { env } from "./env";
import { isValidSlackWebhookUrl, type SlackBlockKitPayload } from "./slack-blocks";

export type SlackStatus = {
  linked: boolean;
  oauthConfigured: boolean;
  teamName: string | null;
  channelName: string | null;
  mode: "WEBHOOK" | "OAUTH" | null;
  lastSentAt: string | null;
};

export class SlackNotLinkedError extends Error {
  constructor() {
    super("Slack não vinculado. Vincule seu Slack antes de enviar resumos.");
    this.name = "SlackNotLinkedError";
  }
}

export class SlackDeliveryError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SlackDeliveryError";
  }
}

export const SLACK_FETCH_TIMEOUT_MS = 10_000;

/**
 * fetch para o Slack com prazo e sem seguir redirecionamentos: sem timeout um
 * Slack lento segurava a rota indefinidamente, e um redirect poderia levar o
 * payload (resumos de e-mail) para outro host.
 */
async function slackFetch(url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, {
      ...init,
      redirect: "error",
      signal: AbortSignal.timeout(SLACK_FETCH_TIMEOUT_MS),
    });
  } catch (err) {
    if (err instanceof Error && err.name === "TimeoutError") {
      throw new SlackDeliveryError(`O Slack não respondeu em ${SLACK_FETCH_TIMEOUT_MS / 1000} s.`);
    }
    throw new SlackDeliveryError("Falha de rede ao falar com o Slack.");
  }
}

export function isSlackOAuthConfigured(): boolean {
  const e = env();
  return Boolean(e.SLACK_CLIENT_ID && e.SLACK_CLIENT_SECRET);
}

export function buildSlackOAuthUrl(state: string): string {
  const e = env();
  if (!e.SLACK_CLIENT_ID || !e.SLACK_CLIENT_SECRET) {
    throw new Error("SLACK_CLIENT_ID e SLACK_CLIENT_SECRET não configurados.");
  }
  const redirectUri = new URL("/api/slack/oauth/callback", e.APP_URL).toString();
  const params = new URLSearchParams({
    client_id: e.SLACK_CLIENT_ID,
    scope: "incoming-webhook",
    redirect_uri: redirectUri,
    state,
  });
  return `https://slack.com/oauth/v2/authorize?${params.toString()}`;
}

export async function exchangeSlackOAuthCode(code: string): Promise<{
  webhookUrl: string;
  teamName: string | null;
  channelName: string | null;
}> {
  const e = env();
  if (!e.SLACK_CLIENT_ID || !e.SLACK_CLIENT_SECRET) {
    throw new Error("SLACK_CLIENT_ID e SLACK_CLIENT_SECRET não configurados.");
  }

  const redirectUri = new URL("/api/slack/oauth/callback", e.APP_URL).toString();
  const body = new URLSearchParams({
    client_id: e.SLACK_CLIENT_ID,
    client_secret: e.SLACK_CLIENT_SECRET,
    code,
    redirect_uri: redirectUri,
  });

  const res = await slackFetch("https://slack.com/api/oauth.v2.access", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
  });

  if (!res.ok) {
    throw new SlackDeliveryError(`Slack OAuth retornou HTTP ${res.status}.`);
  }

  const data = (await res.json()) as {
    ok: boolean;
    error?: string;
    team?: { name?: string };
    incoming_webhook?: { url?: string; channel?: string };
  };

  if (!data.ok || !data.incoming_webhook?.url) {
    throw new SlackDeliveryError(
      data.error
        ? `Falha no OAuth do Slack: ${data.error}`
        : "O Slack não retornou a URL do Incoming Webhook.",
    );
  }

  if (!isValidSlackWebhookUrl(data.incoming_webhook.url)) {
    throw new SlackDeliveryError("URL de webhook retornada pelo Slack é inválida.");
  }

  return {
    webhookUrl: data.incoming_webhook.url,
    teamName: data.team?.name ?? null,
    channelName: data.incoming_webhook.channel ?? null,
  };
}

export async function getSlackStatus(userId: string): Promise<SlackStatus> {
  const integration = await db.slackIntegration.findUnique({
    where: { userId },
    select: {
      teamName: true,
      channelName: true,
      mode: true,
      lastSentAt: true,
    },
  });

  const oauthConfigured = isSlackOAuthConfigured();

  if (!integration) {
    return {
      linked: false,
      oauthConfigured,
      teamName: null,
      channelName: null,
      mode: null,
      lastSentAt: null,
    };
  }

  return {
    linked: true,
    oauthConfigured,
    teamName: integration.teamName,
    channelName: integration.channelName,
    mode: integration.mode === "OAUTH" ? "OAUTH" : "WEBHOOK",
    lastSentAt: integration.lastSentAt ? integration.lastSentAt.toISOString() : null,
  };
}

export async function saveSlackIntegration(params: {
  userId: string;
  webhookUrl: string;
  teamName?: string | null;
  channelName?: string | null;
  mode: "WEBHOOK" | "OAUTH";
}): Promise<void> {
  const cleanUrl = params.webhookUrl.trim();
  if (!isValidSlackWebhookUrl(cleanUrl)) {
    throw new Error(
      "URL do Webhook inválida. Use uma URL do Slack no formato https://hooks.slack.com/services/...",
    );
  }

  const encryptedWebhookUrl = encrypt(cleanUrl);
  const teamName = params.teamName?.trim() || null;
  const channelName = params.channelName?.trim() || null;

  await db.slackIntegration.upsert({
    where: { userId: params.userId },
    update: {
      encryptedWebhookUrl,
      teamName,
      channelName,
      mode: params.mode,
    },
    create: {
      userId: params.userId,
      encryptedWebhookUrl,
      teamName,
      channelName,
      mode: params.mode,
    },
  });
}

export async function unlinkSlackIntegration(userId: string): Promise<void> {
  await db.slackIntegration.deleteMany({
    where: { userId },
  });
}

export async function postToSlackWebhook(
  webhookUrl: string,
  payload: SlackBlockKitPayload,
): Promise<void> {
  if (!isValidSlackWebhookUrl(webhookUrl)) {
    throw new SlackDeliveryError("URL do Webhook do Slack inválida.");
  }

  const res = await slackFetch(webhookUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json; charset=utf-8" },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const bodyText = await res.text().catch(() => "");
    throw new SlackDeliveryError(
      `Slack recusou a mensagem (HTTP ${res.status}${bodyText ? `: ${bodyText.slice(0, 120)}` : ""}).`,
    );
  }
}

export async function sendSlackPayloadForUser(
  userId: string,
  payload: SlackBlockKitPayload,
): Promise<{ sentAt: string }> {
  const integration = await db.slackIntegration.findUnique({
    where: { userId },
  });

  if (!integration) {
    throw new SlackNotLinkedError();
  }

  const webhookUrl = decrypt(integration.encryptedWebhookUrl);
  await postToSlackWebhook(webhookUrl, payload);

  const now = new Date();
  await db.slackIntegration.update({
    where: { userId },
    data: { lastSentAt: now },
  });

  return { sentAt: now.toISOString() };
}
