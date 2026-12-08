import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  cleanEmailBody,
  extractEmailAddress,
  extractPlainBody,
  stripHtml,
} from "../parser";

describe("parser", () => {
  it("extrai o endereço de e-mail puro do cabeçalho From", () => {
    assert.equal(extractEmailAddress("Prof. Silva <Silva@Univ.BR>"), "silva@univ.br");
    assert.equal(extractEmailAddress("contato@empresa.com"), "contato@empresa.com");
  });

  it("remove tags HTML, scripts, estilos e decodifica entidades", () => {
    const html =
      "<style>body{color:red}</style><p>Olá &amp; bem-vindo!</p><script>alert(1)</script><div>Entrega at&eacute; sexta.</div>";
    const text = stripHtml(html);
    assert.match(text, /Olá & bem-vindo!/);
    assert.doesNotMatch(text, /alert\(1\)|color:red|<p>/);
  });

  it("remove citações, histórico de resposta e assinatura", () => {
    const raw = [
      "Oi Lucas, pode enviar o relatório até amanhã?",
      "",
      "-- ",
      "Assinatura longa da empresa",
      "Telefone 1234",
    ].join("\n");

    assert.equal(cleanEmailBody(raw), "Oi Lucas, pode enviar o relatório até amanhã?");

    const reply = [
      "Confirmado para quinta às 14h.",
      "",
      "Em 07/12/2026 10:00, Maria escreveu:",
      "> Podemos marcar na quinta?",
    ].join("\n");

    assert.equal(cleanEmailBody(reply), "Confirmado para quinta às 14h.");
  });

  it("trunca corpos muito longos respeitando o limite", () => {
    const longText = "a".repeat(2500);
    const cleaned = cleanEmailBody(longText, 2000);
    assert.equal(cleaned.length, 2001); // 2000 + '…'
  });

  it("prefere text/plain sobre text/html em mensagens multipart", () => {
    const plain = Buffer.from("Texto limpo importante").toString("base64url");
    const html = Buffer.from("<p>Versão HTML</p>").toString("base64url");
    const body = extractPlainBody({
      mimeType: "multipart/alternative",
      parts: [
        { mimeType: "text/plain", body: { data: plain } },
        { mimeType: "text/html", body: { data: html } },
      ],
    });
    assert.equal(body, "Texto limpo importante");
  });
});
