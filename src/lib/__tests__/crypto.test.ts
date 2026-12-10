import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { afterEach, beforeEach, describe, it } from "node:test";
import { decrypt, encrypt } from "../crypto";
import { resetEnvCache } from "../env";

function setValidEnv(encryptionKeyBase64: string) {
  process.env.GOOGLE_CLIENT_ID = "test-google-client-id";
  process.env.GOOGLE_CLIENT_SECRET = "test-google-client-secret";
  process.env.APP_URL = "http://localhost:3000";
  process.env.SESSION_SECRET = "a".repeat(32);
  process.env.TOKEN_ENCRYPTION_KEY = encryptionKeyBase64;
  resetEnvCache();
}

describe("crypto (AES-256-GCM)", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    setValidEnv(randomBytes(32).toString("base64"));
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    resetEnvCache();
  });

  it("criptografa e descriptografa segredos preservando UTF-8 e caracteres especiais", () => {
    const secrets = [
      "ya29.a0AfH6SM_token_simples",
      "https://hooks.slack.com/services/T000/B000/XXX?foo=bar&baz=1",
      "Segredo com acentuação: çãéõ e emoji 🔐",
      "",
    ];

    for (const secret of secrets) {
      const encrypted = encrypt(secret);
      const parts = encrypted.split(".");
      assert.equal(parts.length, 3, "Payload deve ter formato iv.tag.data");
      assert.notEqual(encrypted, secret);
      assert.equal(decrypt(encrypted), secret);
    }
  });

  it("gera IV aleatório a cada chamada (mesmo texto gera payloads distintos)", () => {
    const plain = "refresh-token-identico";
    const first = encrypt(plain);
    const second = encrypt(plain);

    assert.notEqual(first, second);
    assert.notEqual(first.split(".")[0], second.split(".")[0]);
    assert.equal(decrypt(first), plain);
    assert.equal(decrypt(second), plain);
  });

  it("rejeita payload adulterado (integridade autenticada do GCM)", () => {
    const encrypted = encrypt("token-confidencial");
    const [iv, tag, data] = encrypted.split(".");

    // Adultera o ciphertext
    const tamperedBytes = Buffer.from(data, "base64url");
    tamperedBytes[0] ^= 0xff;
    const tamperedPayload = [iv, tag, tamperedBytes.toString("base64url")].join(".");

    assert.throws(() => decrypt(tamperedPayload));

    // Adultera a auth tag
    const tamperedTag = Buffer.from(tag, "base64url");
    tamperedTag[0] ^= 0xff;
    const badTagPayload = [iv, tamperedTag.toString("base64url"), data].join(".");

    assert.throws(() => decrypt(badTagPayload));
  });

  it("falha ao descriptografar com outra TOKEN_ENCRYPTION_KEY", () => {
    const encrypted = encrypt("segredo-protegido");

    setValidEnv(randomBytes(32).toString("base64"));
    assert.throws(() => decrypt(encrypted));
  });
  it("rejeita payload fora do formato iv.tag.dados e tag de autenticação truncada", () => {
    const encrypted = encrypt("segredo-protegido");
    const [iv, tag, data] = encrypted.split(".");

    assert.throws(() => decrypt(`${iv}.${data}`), /formato inválido/);
    assert.throws(() => decrypt(`${encrypted}.extra`), /formato inválido/);

    // Tag de 4 bytes: sem checar o tamanho, o GCM aceitaria uma tag curta
    const shortTag = Buffer.from(tag, "base64url").subarray(0, 4).toString("base64url");
    assert.throws(() => decrypt([iv, shortTag, data].join(".")), /tamanho inválido/);

    const shortIv = Buffer.from(iv, "base64url").subarray(0, 8).toString("base64url");
    assert.throws(() => decrypt([shortIv, tag, data].join(".")), /tamanho inválido/);
  });
});
