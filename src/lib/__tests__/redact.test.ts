import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  REDACTED_CODE,
  REDACTED_LINK,
  REDACTED_TOKEN,
  redactSensitiveData,
} from "../redact";

describe("redact", () => {
  it("mascara códigos OTP/2FA após palavras-chave em português e inglês", () => {
    assert.equal(
      redactSensitiveData("Seu código de verificação é 482910."),
      `Seu código de verificação é ${REDACTED_CODE}.`,
    );
    assert.equal(
      redactSensitiveData("Seu código de verificação do Google é: G-918273."),
      `Seu código de verificação do Google é: ${REDACTED_CODE}.`,
    );
    assert.equal(
      redactSensitiveData("Código de acesso: 847-291"),
      `Código de acesso: ${REDACTED_CODE}`,
    );
    assert.equal(
      redactSensitiveData("Your 2FA code is 991 042"),
      `Your 2FA code is ${REDACTED_CODE}`,
    );
    assert.equal(
      redactSensitiveData("Código de verificação:\nA9K4P2"),
      `Código de verificação:\n${REDACTED_CODE}`,
    );
  });

  it("mascara códigos OTP antes de palavras-chave (comum em assuntos)", () => {
    assert.equal(
      redactSensitiveData("482910 é seu código de verificação"),
      `${REDACTED_CODE} é seu código de verificação`,
    );
    assert.equal(
      redactSensitiveData("847-291 is your Google verification code"),
      `${REDACTED_CODE} is your Google verification code`,
    );
    assert.equal(
      redactSensitiveData("G-593821 - código de segurança"),
      `${REDACTED_CODE} - código de segurança`,
    );
  });

  it("mascara URLs sensíveis com tokens ou caminhos de redefinição preservando o domínio", () => {
    const resetQuery = redactSensitiveData(
      "Clique em https://conta.exemplo.com/reset-password?token=abc123SECRET999.",
    );
    assert.equal(resetQuery, `Clique em https://conta.exemplo.com/${REDACTED_LINK}.`);

    const resetPath = redactSensitiveData(
      "Link: https://service.test/auth/reset/abcdef1234567890",
    );
    assert.equal(resetPath, `Link: https://service.test/${REDACTED_LINK}`);

    const verifyCode = redactSensitiveData(
      "Confirme: https://id.exemplo.com/verify?code=991827&next=/app",
    );
    assert.equal(verifyCode, `Confirme: https://id.exemplo.com/${REDACTED_LINK}`);
  });

  it("mascara JWTs, Bearer tokens e chaves de API conhecidas", () => {
    const jwt = "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.secretSignature999";
    assert.equal(redactSensitiveData(`JWT: ${jwt}`), `JWT: ${REDACTED_TOKEN}`);

    assert.equal(
      redactSensitiveData("Authorization: Bearer abcdef1234567890SECRET"),
      `Authorization: Bearer ${REDACTED_TOKEN}`,
    );
  });

  it("não corrompe valores financeiros, datas, números de pedido nem links comuns", () => {
    const safe = [
      "Fatura #99 no valor de R$ 1.250,00 vence em 2026-12-10.",
      "Código de rastreio 12345678 e código de barras 34191.79001.",
      "Código válido até 2026 para o cupom PROMO20.",
      "Veja https://empresa.com/relatorios/2026 e https://mail.google.com/mail/u/0/#inbox/msg_1234567890.",
    ].join("\n");

    assert.equal(redactSensitiveData(safe), safe);
  });
});
