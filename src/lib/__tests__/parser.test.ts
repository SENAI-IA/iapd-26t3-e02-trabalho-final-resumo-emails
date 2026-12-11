import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  cleanEmailBody,
  decodeHtmlEntities,
  detectAttachments,
  extractEmailAddress,
  extractPlainBody,
  getHeader,
  parseDateIso,
  parseGmailMessage,
  parseGmailMessagesSafely,
  stripHtml,
} from "../parser";

describe("parser", () => {
  it("extrai o endereço de e-mail puro do cabeçalho From", () => {
    assert.equal(extractEmailAddress("Prof. Silva <Silva@Univ.BR>"), "silva@univ.br");
    assert.equal(extractEmailAddress("contato@empresa.com"), "contato@empresa.com");
    assert.equal(extractEmailAddress("SemEmailValido"), "sememailvalido");
  });

  it("remove tags HTML, scripts, estilos e decodifica entidades", () => {
    const html =
      "<head><title>Ignorar</title></head><style>body{color:red}</style><p>Olá &amp; bem-vindo!</p><script>alert(1)</script><!-- comentario --><div>Entrega &quot;ok&quot; &#39;hoje&#39;&nbsp;&#65;&#x42;.</div>";
    const text = stripHtml(html);
    assert.match(text, /Olá & bem-vindo!/);
    assert.match(text, /Entrega "ok" 'hoje' AB\./);
    assert.doesNotMatch(text, /alert\(1\)|color:red|Ignorar|comentario|<p>/);
  });

  it("decodifica entidades HTML nomeadas, decimais e hexadecimais", () => {
    assert.equal(
      decodeHtmlEntities("&lt;tag&gt; &apos;ok&apos; &#9733; &#x2713;"),
      "<tag> 'ok' ★ ✓",
    );
  });

  it("substitui entidades numéricas fora da faixa Unicode por U+FFFD sem lançar erro", () => {
    assert.equal(decodeHtmlEntities("a&#1114112;b"), "a\uFFFDb");
    assert.equal(decodeHtmlEntities("a&#x110000;b"), "a\uFFFDb");
    assert.equal(decodeHtmlEntities("a&#99999999999999999999;b"), "a\uFFFDb");
    assert.equal(decodeHtmlEntities("a&#xFFFFFFFFFFFF;b"), "a\uFFFDb");
    assert.equal(decodeHtmlEntities("&#1114111;"), String.fromCodePoint(0x10ffff));
  });

  it("não derruba o parse de um e-mail HTML com entidade numérica inválida", () => {
    const html = Buffer.from("<p>Oi &#1114112; mundo</p>").toString("base64url");
    const parsed = parseGmailMessage({
      id: "bad",
      threadId: "t",
      payload: {
        mimeType: "text/html",
        headers: [{ name: "Subject", value: "teste" }],
        body: { data: html },
      },
    });
    assert.match(parsed.body, /Oi \uFFFD mundo/);
  });

  it("isola falhas de parse por mensagem sem descartar as demais", () => {
    const errors: string[] = [];
    const result = parseGmailMessagesSafely(
      [
        { id: "ok1", threadId: "t" },
        { id: "boom", threadId: "t" },
        { id: "ok2", threadId: "t" },
      ],
      (m) => {
        if (m.id === "boom") throw new RangeError("Invalid code point");
        return parseGmailMessage(m);
      },
      (id) => errors.push(id),
    );
    assert.deepEqual(
      result.map((e) => e.id),
      ["ok1", "ok2"],
    );
    assert.deepEqual(errors, ["boom"]);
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

    const forwarded = [
      "Segue para análise.",
      "> Linha citada isolada",
      "---------- Forwarded message ---------",
      "Conteúdo encaminhado",
    ].join("\n");

    assert.equal(cleanEmailBody(forwarded), "Segue para análise.");
  });

  it("trunca corpos muito longos respeitando o limite", () => {
    const longText = "a".repeat(2500);
    const cleaned = cleanEmailBody(longText, 2000);
    assert.equal(cleaned.length, 2001); // 2000 + '…'
  });

  it("mascara códigos OTP, URLs com tokens e JWTs no corpo limpo sem corromper valores e datas", () => {
    const raw = [
      "Seu código de verificação é 482910.",
      "Ou acesse https://conta.exemplo.com/reset-password?token=abc123SECRETtoken999 para continuar.",
      "Token: eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.signatureSecret12345",
      "Fatura #99 no valor de R$ 1.250,00 vence em 2026-12-10.",
      "Relatório normal: https://empresa.com/relatorios/2026",
    ].join("\n");

    const cleaned = cleanEmailBody(raw);
    assert.ok(!cleaned.includes("482910"));
    assert.ok(!cleaned.includes("abc123SECRETtoken999"));
    assert.ok(!cleaned.includes("signatureSecret12345"));
    assert.ok(cleaned.includes("[CODIGO_OCULTADO]"));
    assert.ok(cleaned.includes("https://conta.exemplo.com/[LINK_SENSIVEL_OCULTADO]"));
    assert.ok(cleaned.includes("[TOKEN_OCULTADO]"));
    // Dados legítimos preservados
    assert.ok(cleaned.includes("R$ 1.250,00"));
    assert.ok(cleaned.includes("2026-12-10"));
    assert.ok(cleaned.includes("https://empresa.com/relatorios/2026"));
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

  it("usa fallback para text/html em multipart quando não há text/plain", () => {
    const html = Buffer.from("<p>Fatura disponível<br/>Vence amanhã.</p>").toString("base64url");
    const body = extractPlainBody({
      mimeType: "multipart/mixed",
      parts: [{ mimeType: "text/html", body: { data: html } }],
    });
    assert.equal(body, "Fatura disponível\nVence amanhã.");
  });

  it("extrai corpo single-part (texto puro ou HTML) e retorna vazio quando ausente", () => {
    const htmlData = Buffer.from("<div>Mensagem <b>direta</b></div>").toString("base64url");
    assert.equal(
      extractPlainBody({ mimeType: "text/html", body: { data: htmlData } }),
      "Mensagem direta",
    );

    const plainData = Buffer.from("Apenas texto").toString("base64url");
    assert.equal(
      extractPlainBody({ mimeType: "text/plain", body: { data: plainData } }),
      "Apenas texto",
    );

    assert.equal(extractPlainBody(undefined), "");
    assert.equal(extractPlainBody({ mimeType: "multipart/mixed" }), "");
  });

  it("busca cabeçalhos ignorando maiúsculas/minúsculas", () => {
    const headers = [
      { name: "Subject", value: "  Relatório Mensal  " },
      { name: "List-Unsubscribe", value: "<mailto:unsub@news.com>" },
    ];
    assert.equal(getHeader(headers, "subject"), "Relatório Mensal");
    assert.equal(getHeader(headers, "LIST-UNSUBSCRIBE"), "<mailto:unsub@news.com>");
    assert.equal(getHeader(headers, "X-Inexistente"), "");
    assert.equal(getHeader(undefined, "Subject"), "");
  });

  it("detecta anexos inclusive em sub-partes aninhadas", () => {
    assert.equal(detectAttachments(undefined), false);
    assert.equal(detectAttachments({ mimeType: "text/plain", filename: "" }), false);
    assert.equal(
      detectAttachments({
        mimeType: "multipart/mixed",
        parts: [
          { mimeType: "text/plain" },
          {
            mimeType: "multipart/related",
            parts: [{ mimeType: "application/pdf", filename: "boleto.pdf" }],
          },
        ],
      }),
      true,
    );
  });

  it("converte datas priorizando internalDate e faz fallback seguro", () => {
    const ts = Date.UTC(2026, 11, 9, 15, 0, 0);
    assert.equal(parseDateIso("invalid", String(ts)), "2026-12-09T15:00:00.000Z");
    assert.equal(
      parseDateIso("Wed, 09 Dec 2026 12:30:00 GMT", null),
      "2026-12-09T12:30:00.000Z",
    );
    const fallback = parseDateIso("data-completamente-invalida", "nao-numerico");
    assert.ok(!Number.isNaN(Date.parse(fallback)));
  });

  it("faz parse completo de uma mensagem do Gmail com todos os campos e defaults", () => {
    const bodyData = Buffer.from("Por favor, aprove o contrato até sexta.").toString("base64url");
    const parsed = parseGmailMessage({
      id: "msg_abc",
      threadId: "thr_abc",
      internalDate: String(Date.UTC(2026, 11, 9, 18, 0, 0)),
      snippet: "Por favor, aprove &amp; assine",
      labelIds: ["INBOX", "IMPORTANT"],
      payload: {
        mimeType: "multipart/mixed",
        headers: [
          { name: "From", value: "Jurídico <juridico@empresa.com>" },
          { name: "Subject", value: "Aprovação de contrato" },
          { name: "List-Unsubscribe", value: "" },
          { name: "Auto-Submitted", value: "no" },
          { name: "Precedence", value: "" },
        ],
        parts: [
          { mimeType: "text/plain", body: { data: bodyData } },
          { mimeType: "application/pdf", filename: "contrato.pdf" },
        ],
      },
    });

    assert.equal(parsed.id, "msg_abc");
    assert.equal(parsed.threadId, "thr_abc");
    assert.equal(parsed.from, "Jurídico <juridico@empresa.com>");
    assert.equal(parsed.fromEmail, "juridico@empresa.com");
    assert.equal(parsed.subject, "Aprovação de contrato");
    assert.equal(parsed.date, "2026-12-09T18:00:00.000Z");
    assert.equal(parsed.snippet, "Por favor, aprove & assine");
    assert.equal(parsed.body, "Por favor, aprove o contrato até sexta.");
    assert.deepEqual(parsed.labels, ["INBOX", "IMPORTANT"]);
    assert.equal(parsed.hasAttachments, true);
    assert.equal(parsed.gmailUrl, "https://mail.google.com/mail/u/0/#inbox/msg_abc");

    const minimal = parseGmailMessage({ id: "msg_min" });
    assert.equal(minimal.threadId, "msg_min");
    assert.equal(minimal.from, "(Remetente desconhecido)");
    assert.equal(minimal.subject, "(Sem assunto)");
    assert.deepEqual(minimal.labels, []);
    assert.equal(minimal.hasAttachments, false);
  });
});
