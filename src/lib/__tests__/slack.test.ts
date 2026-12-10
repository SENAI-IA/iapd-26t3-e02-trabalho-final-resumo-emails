import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { afterEach, beforeEach, describe, it } from "node:test";
import { resetEnvCache } from "../env";
import {
  SlackDeliveryError,
  SlackNotLinkedError,
  buildSlackOAuthUrl,
  exchangeSlackOAuthCode,
  isSlackOAuthConfigured,
  postToSlackWebhook,
} from "../slack";
import { buildSlackTestMessage } from "../slack-blocks";

function configureEnv(overrides: Record<string, string | undefined> = {}) {
  process.env.GOOGLE_CLIENT_ID = "test-google-id";
  process.env.GOOGLE_CLIENT_SECRET = "test-google-secret";
  process.env.APP_URL = "http://localhost:3000";
  process.env.SESSION_SECRET = "s".repeat(32);
  process.env.TOKEN_ENCRYPTION_KEY = randomBytes(32).toString("base64");
  delete process.env.SLACK_CLIENT_ID;
  delete process.env.SLACK_CLIENT_SECRET;

  for (const [k, v] of Object.entries(overrides)) {
    if (v === undefined) {
      delete process.env[k];
    } else {
      process.env[k] = v;
    }
  }
  resetEnvCache();
}

describe("slack", () => {
  const originalEnv = { ...process.env };
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    configureEnv();
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    globalThis.fetch = originalFetch;
    resetEnvCache();
  });

  it("detecta se OAuth do Slack está configurado apenas com ID e Secret presentes", () => {
    assert.equal(isSlackOAuthConfigured(), false);

    configureEnv({ SLACK_CLIENT_ID: "cid" });
    assert.equal(isSlackOAuthConfigured(), false);

    configureEnv({ SLACK_CLIENT_ID: "cid", SLACK_CLIENT_SECRET: "csec" });
    assert.equal(isSlackOAuthConfigured(), true);
  });

  it("monta URL de OAuth do Slack com scope incoming-webhook e rejeita sem credenciais", () => {
    assert.throws(() => buildSlackOAuthUrl("state-xyz"), /SLACK_CLIENT_ID/);

    configureEnv({
      APP_URL: "https://emailhub.exemplo.com",
      SLACK_CLIENT_ID: "slack-cid",
      SLACK_CLIENT_SECRET: "slack-csec",
    });

    const url = new URL(buildSlackOAuthUrl("csrf-state-999"));
    assert.equal(url.origin, "https://slack.com");
    assert.equal(url.pathname, "/oauth/v2/authorize");
    assert.equal(url.searchParams.get("client_id"), "slack-cid");
    assert.equal(url.searchParams.get("scope"), "incoming-webhook");
    assert.equal(url.searchParams.get("state"), "csrf-state-999");
    assert.equal(
      url.searchParams.get("redirect_uri"),
      "https://emailhub.exemplo.com/api/slack/oauth/callback",
    );
  });

  it("bloqueia envio para URL inválida antes de realizar requisição HTTP (anti-SSRF)", async () => {
    let fetchCalled = false;
    globalThis.fetch = (async () => {
      fetchCalled = true;
      return new Response("ok", { status: 200 });
    }) as typeof fetch;

    await assert.rejects(
      () =>
        postToSlackWebhook(
          "http://169.254.169.254/latest/meta-data/",
          buildSlackTestMessage("user@gmail.com"),
        ),
      SlackDeliveryError,
    );
    assert.equal(fetchCalled, false);
  });

  it("envia payload JSON ao webhook oficial do Slack e propaga erro HTTP como SlackDeliveryError", async () => {
    const validUrl = "https://hooks.slack.com/services/T123/B456/SECRET789";
    const payload = buildSlackTestMessage("user@gmail.com");

    let capturedUrl = "";
    let capturedMethod = "";
    let capturedBody = "";

    globalThis.fetch = (async (input, init) => {
      capturedUrl = String(input);
      capturedMethod = init?.method ?? "";
      capturedBody = String(init?.body ?? "");
      return new Response("ok", { status: 200 });
    }) as typeof fetch;

    await postToSlackWebhook(validUrl, payload);
    assert.equal(capturedUrl, validUrl);
    assert.equal(capturedMethod, "POST");
    assert.deepEqual(JSON.parse(capturedBody), payload);

    globalThis.fetch = (async () =>
      new Response("invalid_token", { status: 403 })) as typeof fetch;

    await assert.rejects(
      () => postToSlackWebhook(validUrl, payload),
      (err: unknown) =>
        err instanceof SlackDeliveryError &&
        err.message.includes("HTTP 403") &&
        err.message.includes("invalid_token"),
    );
  });

  it("troca o código OAuth do Slack e valida que a webhook URL retornada é oficial", async () => {
    configureEnv({ SLACK_CLIENT_ID: "cid", SLACK_CLIENT_SECRET: "csec" });

    const officialWebhook = "https://hooks.slack.com/services/T111/B222/TOK333";
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          ok: true,
          team: { name: "Time Engenharia" },
          incoming_webhook: { url: officialWebhook, channel: "#resumos" },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      )) as typeof fetch;

    const result = await exchangeSlackOAuthCode("oauth-code-123");
    assert.deepEqual(result, {
      webhookUrl: officialWebhook,
      teamName: "Time Engenharia",
      channelName: "#resumos",
    });

    // Rejeita resposta ok: false
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ ok: false, error: "invalid_code" }), {
        status: 200,
      })) as typeof fetch;

    await assert.rejects(
      () => exchangeSlackOAuthCode("bad-code"),
      (err: unknown) => err instanceof SlackDeliveryError && err.message.includes("invalid_code"),
    );

    // Rejeita webhook URL fora de hooks.slack.com (defesa em profundidade)
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          ok: true,
          incoming_webhook: { url: "https://evil.example.com/services/T1/B2/X3" },
        }),
        { status: 200 },
      )) as typeof fetch;

    await assert.rejects(() => exchangeSlackOAuthCode("code-evil"), SlackDeliveryError);
  });

  it("instancia SlackNotLinkedError com nome e mensagem esperados", () => {
    const err = new SlackNotLinkedError();
    assert.equal(err.name, "SlackNotLinkedError");
    assert.match(err.message, /Slack não vinculado/i);
  });
  it("chama o Slack com timeout e sem seguir redirecionamentos, convertendo falhas em SlackDeliveryError", async () => {
    const validUrl = "https://hooks.slack.com/services/T123/B456/SECRET789";
    const payload = buildSlackTestMessage("user@gmail.com");

    let capturedInit: RequestInit | undefined;
    globalThis.fetch = (async (_input, init) => {
      capturedInit = init;
      return new Response("ok", { status: 200 });
    }) as typeof fetch;

    await postToSlackWebhook(validUrl, payload);
    assert.equal(capturedInit?.redirect, "error");
    assert.ok(capturedInit?.signal instanceof AbortSignal);

    globalThis.fetch = (async () => {
      throw new DOMException("The operation was aborted due to timeout", "TimeoutError");
    }) as typeof fetch;
    await assert.rejects(
      () => postToSlackWebhook(validUrl, payload),
      (err: unknown) => err instanceof SlackDeliveryError && /não respondeu/.test(err.message),
    );

    globalThis.fetch = (async () => {
      throw new TypeError("fetch failed");
    }) as typeof fetch;
    await assert.rejects(
      () => postToSlackWebhook(validUrl, payload),
      (err: unknown) => err instanceof SlackDeliveryError && /Falha de rede/.test(err.message),
    );
  });
});
