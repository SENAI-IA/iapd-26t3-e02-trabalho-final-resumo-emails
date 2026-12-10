import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { describe, it } from "node:test";
import { parseEnv } from "../env";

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
