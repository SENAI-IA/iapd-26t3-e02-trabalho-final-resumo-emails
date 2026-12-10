import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  GMAIL_READONLY_SCOPE,
  GmailAccessRevokedError,
  MissingGmailScopeError,
  generatePkceAndAuthUrl,
  isInvalidGrantError,
} from "../google-oauth";

describe("google-oauth", () => {
  it("mantém o escopo do Gmail estritamente como somente leitura", () => {
    assert.equal(GMAIL_READONLY_SCOPE, "https://www.googleapis.com/auth/gmail.readonly");
  });

  it("gera URL de autorização com PKCE S256, state e apenas escopos de leitura", async () => {
    const { url, codeVerifier } = await generatePkceAndAuthUrl(
      {
        clientId: "test-client-id",
        clientSecret: "test-client-secret",
        redirectUri: "http://localhost:3000/api/auth/callback",
      },
      "csrf-state-123",
    );

    assert.ok(codeVerifier.length >= 43, "codeVerifier PKCE deve ter entropia suficiente");

    const parsed = new URL(url);
    assert.equal(parsed.origin, "https://accounts.google.com");
    assert.equal(parsed.searchParams.get("client_id"), "test-client-id");
    assert.equal(
      parsed.searchParams.get("redirect_uri"),
      "http://localhost:3000/api/auth/callback",
    );
    assert.equal(parsed.searchParams.get("access_type"), "offline");
    assert.equal(parsed.searchParams.get("prompt"), "consent");
    assert.equal(parsed.searchParams.get("state"), "csrf-state-123");
    assert.equal(parsed.searchParams.get("code_challenge_method"), "S256");
    assert.ok(parsed.searchParams.get("code_challenge"));

    const scopes = (parsed.searchParams.get("scope") ?? "").split(/\s+/).filter(Boolean);
    assert.deepEqual(scopes, [
      "openid",
      "email",
      "profile",
      "https://www.googleapis.com/auth/gmail.readonly",
    ]);
    // Garantia explícita de que nenhum escopo de escrita/envio/exclusão é solicitado
    assert.ok(
      scopes.every(
        (s) => !s.includes("gmail.modify") && !s.includes("gmail.send") && !s.includes("mail.google.com"),
      ),
    );
  });

  it("identifica corretamente erros invalid_grant de token revogado", () => {
    assert.equal(isInvalidGrantError({ response: { data: { error: "invalid_grant" } } }), true);
    assert.equal(isInvalidGrantError(new Error("Token revoked: invalid_grant")), true);
    assert.equal(isInvalidGrantError(new Error("network timeout")), false);
    assert.equal(isInvalidGrantError({ response: { data: { error: "access_denied" } } }), false);
    assert.equal(isInvalidGrantError(null), false);
    assert.equal(isInvalidGrantError(undefined), false);
    assert.equal(isInvalidGrantError("invalid_grant"), false);
  });

  it("instancia classes de erro de domínio com nome e mensagem padrão", () => {
    const revoked = new GmailAccessRevokedError();
    assert.equal(revoked.name, "GmailAccessRevokedError");
    assert.match(revoked.message, /revogado|expirado/i);

    const missingScope = new MissingGmailScopeError();
    assert.equal(missingScope.name, "MissingGmailScopeError");
    assert.match(missingScope.message, /leitura do Gmail/i);
  });
});
