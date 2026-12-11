import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { afterEach, describe, it } from "node:test";
import { appUrl, parseEnv, resetEnvCache } from "../env";

function makeValidRawEnv(): Record<string, string | undefined> {
  return {
    GOOGLE_CLIENT_ID: "client-id.apps.googleusercontent.com",
    GOOGLE_CLIENT_SECRET: "GOCSPX-secret",
    SESSION_SECRET: "s".repeat(32),
    TOKEN_ENCRYPTION_KEY: randomBytes(32).toString("base64"),
  };
}

describe("env", () => {
  it("valida configuração mínima e aplica defaults esperados", () => {
    const parsed = parseEnv(makeValidRawEnv());
    assert.equal(parsed.APP_URL, "http://localhost:3000");
    assert.equal(parsed.DATABASE_URL, "file:./prisma/dev.db");
    assert.equal(parsed.SYNC_INTERVAL_CRON, "*/15 * * * *");
    assert.equal(parsed.GEMINI_API_KEY, undefined);
    assert.equal(parsed.SLACK_CLIENT_ID, undefined);
  });

  it("aceita chaves opcionais de Gemini e Slack quando fornecidas", () => {
    const parsed = parseEnv({
      ...makeValidRawEnv(),
      APP_URL: "https://emailhub.local:3000",
      GEMINI_API_KEY: "AIza-fake-key",
      SLACK_CLIENT_ID: "slack-id",
      SLACK_CLIENT_SECRET: "slack-secret",
    });

    assert.equal(parsed.APP_URL, "https://emailhub.local:3000");
    assert.equal(parsed.GEMINI_API_KEY, "AIza-fake-key");
    assert.equal(parsed.SLACK_CLIENT_ID, "slack-id");
    assert.equal(parsed.SLACK_CLIENT_SECRET, "slack-secret");
  });

  it("rejeita SESSION_SECRET com menos de 32 caracteres", () => {
    assert.throws(
      () => parseEnv({ ...makeValidRawEnv(), SESSION_SECRET: "curta-demais" }),
      /SESSION_SECRET/,
    );
  });

  it("rejeita TOKEN_ENCRYPTION_KEY que não decodifica para exatamente 32 bytes", () => {
    assert.throws(
      () =>
        parseEnv({
          ...makeValidRawEnv(),
          TOKEN_ENCRYPTION_KEY: randomBytes(16).toString("base64"),
        }),
      /TOKEN_ENCRYPTION_KEY/,
    );
  });

  it("rejeita credenciais Google ausentes ou APP_URL inválida", () => {
    assert.throws(
      () => parseEnv({ ...makeValidRawEnv(), GOOGLE_CLIENT_ID: "" }),
      /GOOGLE_CLIENT_ID/,
    );
    assert.throws(
      () => parseEnv({ ...makeValidRawEnv(), GOOGLE_CLIENT_SECRET: "" }),
      /GOOGLE_CLIENT_SECRET/,
    );
    assert.throws(
      () => parseEnv({ ...makeValidRawEnv(), APP_URL: "nao-e-uma-url" }),
      /APP_URL/,
    );
  });
});

describe("appUrl", () => {
  const originalEnv = {
    APP_URL: process.env.APP_URL,
    GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID,
    GOOGLE_CLIENT_SECRET: process.env.GOOGLE_CLIENT_SECRET,
    SESSION_SECRET: process.env.SESSION_SECRET,
    TOKEN_ENCRYPTION_KEY: process.env.TOKEN_ENCRYPTION_KEY,
  };

  afterEach(() => {
    for (const [key, value] of Object.entries(originalEnv)) {
      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }
    resetEnvCache();
  });

  it("monta URL absoluta a partir de APP_URL mesmo quando outras variáveis obrigatórias estão ausentes", () => {
    delete process.env.GOOGLE_CLIENT_ID;
    delete process.env.GOOGLE_CLIENT_SECRET;
    delete process.env.SESSION_SECRET;
    delete process.env.TOKEN_ENCRYPTION_KEY;
    process.env.APP_URL = "https://emailhub.exemplo.com/subpath";
    resetEnvCache();

    assert.equal(appUrl("/?error=config").toString(), "https://emailhub.exemplo.com/?error=config");
  });

  it("usa http://localhost:3000 como fallback quando APP_URL está ausente ou inválida", () => {
    delete process.env.GOOGLE_CLIENT_ID;
    delete process.env.APP_URL;
    resetEnvCache();

    assert.equal(appUrl("/dashboard").toString(), "http://localhost:3000/dashboard");

    process.env.APP_URL = "nao-e-url";
    resetEnvCache();

    assert.equal(appUrl("/?error=config").toString(), "http://localhost:3000/?error=config");
  });
});
