import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { DigestEmailItem, DigestResponse } from "../digest";
import {
  buildDigestSlackBlocks,
  buildEmailSlackBlocks,
  buildSlackTestMessage,
  escapeSlackMrkdwn,
  isValidSlackWebhookUrl,
  truncateMultiline,
} from "../slack-blocks";

const sampleEmail: DigestEmailItem = {
  id: "msg_1234567890",
  threadId: "thr_1",
  from: "Financeiro <financeiro@empresa.com>",
  subject: "Fatura #99 <urgente> & confirmação",
  receivedAt: "2026-12-09T18:30:00.000Z",
  importance: "ALTA",
  category: "FINANCEIRO",
  summary: "Fatura vence amanhã; confirmar pagamento.",
  reason: "Prazo próximo e impacto financeiro.",
  actions: ["Aprovar pagamento da fatura #99"],
  deadlines: ["2026-12-10"],
  hasAttachments: true,
  source: "LLM",
  gmailUrl: "https://mail.google.com/mail/u/0/#inbox/msg_1234567890",
};

describe("slack-blocks", () => {
  it("valida URLs oficiais de Incoming Webhook do Slack e bloqueia outras origens", () => {
    const validSample = ["https://hooks.slack.com", "services", "WORKSPACE1", "CHANNEL1", "FAKE_TOKEN_123"].join("/");
    const httpSample = ["http://hooks.slack.com", "services", "WORKSPACE1", "CHANNEL1", "FAKE_TOKEN_123"].join("/");
    const otherHostSample = ["https://evil.example.com", "services", "WORKSPACE1", "CHANNEL1", "FAKE_TOKEN_123"].join("/");

    assert.equal(isValidSlackWebhookUrl(validSample), true);
    assert.equal(isValidSlackWebhookUrl(httpSample), false);
    assert.equal(isValidSlackWebhookUrl(otherHostSample), false);
    assert.equal(isValidSlackWebhookUrl("https://hooks.slack.com/other/path"), false);
    assert.equal(isValidSlackWebhookUrl("not-a-url"), false);
  });

  it("escapa caracteres especiais de mrkdwn", () => {
    assert.equal(escapeSlackMrkdwn("A & B <tag>"), "A &amp; B &lt;tag&gt;");
  });

  it("gera mensagem de teste em Block Kit com header e texto fallback", () => {
    const payload = buildSlackTestMessage("usuario@gmail.com");
    assert.ok(payload.text.includes("usuario@gmail.com"));
    assert.equal(payload.blocks[0]?.type, "header");
    assert.ok(payload.blocks.length >= 3);
  });

  it("gera Block Kit de e-mail individual com header <= 150 chars, campos e botão Gmail", () => {
    const longSubjectEmail: DigestEmailItem = {
      ...sampleEmail,
      subject: "A".repeat(220),
    };
    const payload = buildEmailSlackBlocks(longSubjectEmail, "usuario@gmail.com");

    const header = payload.blocks[0];
    assert.equal(header?.type, "header");
    if (header?.type === "header") {
      assert.ok(header.text.text.length <= 150);
    }

    const actionsBlock = payload.blocks.find((b) => b.type === "actions");
    assert.ok(actionsBlock && actionsBlock.type === "actions");
    if (actionsBlock && actionsBlock.type === "actions") {
      assert.equal(actionsBlock.elements[0]?.url, sampleEmail.gmailUrl);
    }
  });

  it("gera Block Kit de digest respeitando o limite máximo de 50 blocos", () => {
    const manyEmails: DigestEmailItem[] = Array.from({ length: 30 }, (_, idx) => ({
      ...sampleEmail,
      id: `msg_${idx}`,
      subject: `Assunto importante ${idx}`,
      importance: idx % 2 === 0 ? "ALTA" : "MEDIA",
    }));

    const digest: DigestResponse = {
      period: "24h",
      generatedAt: "2026-12-09T20:00:00.000Z",
      aiEnabled: true,
      overview: ["Fatura vence amanhã", "Reunião de alinhamento confirmada"],
      stats: { total: 35, alta: 15, media: 15, baixa: 5 },
      actionItems: [
        {
          emailId: "msg_0",
          from: sampleEmail.from,
          subject: sampleEmail.subject,
          text: "Aprovar pagamento da fatura #99",
          deadline: "2026-12-10",
          gmailUrl: sampleEmail.gmailUrl,
        },
      ],
      emails: manyEmails,
    };

    const payload = buildDigestSlackBlocks(digest, "usuario@gmail.com");
    assert.ok(payload.blocks.length <= 50);
    assert.equal(payload.blocks[0]?.type, "header");
    assert.ok(payload.text.includes("15 alta"));
    // Verifica que existe seção com accessory button para abrir no Gmail
    const emailSection = payload.blocks.find(
      (b) => b.type === "section" && b.accessory?.type === "button",
    );
    assert.ok(emailSection);
    // Verifica rodapé informando e-mails restantes
    const lastBlock = payload.blocks[payload.blocks.length - 1];
    assert.equal(lastBlock?.type, "context");
  });

  it("gera Block Kit adequado quando o digest não possui e-mails prioritários", () => {
    const emptyDigest: DigestResponse = {
      period: "7d",
      generatedAt: "data-invalida",
      aiEnabled: false,
      overview: [],
      stats: { total: 4, alta: 0, media: 0, baixa: 4 },
      actionItems: [],
      emails: [{ ...sampleEmail, importance: "BAIXA", actions: [], deadlines: [] }],
    };

    const payload = buildDigestSlackBlocks(emptyDigest, "usuario@gmail.com");
    const serialized = JSON.stringify(payload);
    assert.match(serialized, /Nenhum e-mail de alta ou média importância/);
    assert.match(serialized, /Últimos 7 dias/);
    assert.match(serialized, /data-invalida/);
  });

  it("escapa mrkdwn em campos dinâmicos e omite bloco de ações quando não há pendências", () => {
    const cleanEmail: DigestEmailItem = {
      ...sampleEmail,
      from: "Atacante <!channel>",
      subject: "Clique <https://evil.test|aqui> & confirme",
      summary: "Resumo <@U123>",
      reason: "",
      actions: [],
      deadlines: [],
      hasAttachments: false,
    };

    const payload = buildEmailSlackBlocks(cleanEmail, "user@gmail.com");
    const serialized = JSON.stringify(payload.blocks);
    assert.ok(!serialized.includes("<!channel>"));
    assert.ok(!serialized.includes("<@U123>"));
    assert.ok(serialized.includes("&lt;!channel&gt;"));
    assert.ok(serialized.includes("&lt;@U123&gt;"));
    // Sem prazos/ações, não deve criar a seção de prazos/ações
    assert.ok(!serialized.includes("⏰ *Prazos:*"));
    assert.ok(!serialized.includes("📌 Ações:"));
  });

  it("escapa prazos fora do formato de data no e-mail individual e no digest", () => {
    const hostile = { ...sampleEmail, deadlines: ["<!channel>", "2026-12-25"] };
    const emailPayload = JSON.stringify(buildEmailSlackBlocks(hostile, "user@gmail.com").blocks);
    assert.ok(!emailPayload.includes("<!channel>"));
    assert.ok(emailPayload.includes("&lt;!channel&gt;"));
    assert.ok(emailPayload.includes("25/12/2026"));

    const digest: DigestResponse = {
      period: "24h",
      generatedAt: "2026-12-09T20:00:00.000Z",
      aiEnabled: true,
      lastSyncedAt: null,
      syncStatus: "OK",
      overview: [],
      stats: { total: 1, alta: 1, media: 0, baixa: 0 },
      actionItems: [
        {
          emailId: hostile.id,
          from: hostile.from,
          subject: hostile.subject,
          text: "Pagar",
          deadline: "<!here>",
          gmailUrl: hostile.gmailUrl,
        },
      ],
      emails: [hostile],
    };
    const digestPayload = JSON.stringify(buildDigestSlackBlocks(digest, "user@gmail.com").blocks);
    assert.ok(!digestPayload.includes("<!channel>"));
    assert.ok(!digestPayload.includes("<!here>"));
  });

  it("formata prazo YYYY-MM-DD para DD/MM/YYYY e preserva formatos livres", () => {
    const payload = buildEmailSlackBlocks(
      { ...sampleEmail, deadlines: ["2026-12-25", "próxima sexta"] },
      "user@gmail.com",
    );
    const serialized = JSON.stringify(payload.blocks);
    assert.ok(serialized.includes("25/12/2026"));
    assert.ok(serialized.includes("próxima sexta"));
  });

  it("preserva as quebras de linha das listas e dos cartões de e-mail no digest", () => {
    const digest: DigestResponse = {
      period: "24h",
      generatedAt: "2026-12-10T20:00:00.000Z",
      aiEnabled: true,
      lastSyncedAt: null,
      syncStatus: "OK",
      overview: ["Pagar fatura", "Enviar relatório"],
      stats: { total: 1, alta: 1, media: 0, baixa: 0 },
      actionItems: [
        { emailId: "a", from: "X", subject: "S", text: "Pagar", deadline: null, gmailUrl: sampleEmail.gmailUrl },
        { emailId: "b", from: "Y", subject: "S", text: "Enviar", deadline: null, gmailUrl: sampleEmail.gmailUrl },
      ],
      emails: [sampleEmail],
    };

    const texts = buildDigestSlackBlocks(digest, "user@gmail.com").blocks.flatMap((b) =>
      b.type === "section" && b.text ? [b.text.text] : [],
    );
    const overview = texts.find((t) => t.startsWith("*O que importa agora*"));
    const actions = texts.find((t) => t.startsWith("*📌 Ações e prazos*"));
    const card = texts.find((t) => t.includes("Fatura #99"));

    assert.equal(overview, "*O que importa agora*\n• Pagar fatura\n• Enviar relatório");
    assert.equal(actions?.split("\n").length, 3);
    assert.ok(card && card.split("\n").length >= 3, "cartão deve ter assunto, remetente e resumo em linhas separadas");

    const single = JSON.stringify(buildEmailSlackBlocks(sampleEmail, "user@gmail.com").blocks);
    assert.ok(single.includes("*Resumo*\\n"));
    assert.ok(single.includes("\\n\\n_Motivo:"));
    assert.ok(single.includes("*📌 Ações:*\\n• "));
  });

  it("mostra o horário de recebimento no fuso de Brasília mesmo com o servidor em UTC", () => {
    const originalTz = process.env.TZ;
    process.env.TZ = "UTC";
    try {
      const payload = buildEmailSlackBlocks(
        { ...sampleEmail, receivedAt: "2026-12-10T19:51:00.000Z" },
        "user@gmail.com",
      );
      const serialized = JSON.stringify(payload.blocks);
      assert.ok(serialized.includes("10/12, 16:51"), "19:51 UTC deve aparecer como 16:51 (UTC-3)");
      assert.ok(!serialized.includes("19:51"));
    } finally {
      if (originalTz === undefined) delete process.env.TZ;
      else process.env.TZ = originalTz;
    }
  });

  it("truncateMultiline corta textos longos sem perder as quebras de linha", () => {
    assert.equal(truncateMultiline("a   b\n\n\n\nc  ", 100), "a b\n\nc");
    assert.equal(truncateMultiline("linha1\nlinha2\nlinha3", 10), "linha1\nli…");
    assert.equal(truncateMultiline("linha1\nlinha2", 8), "linha1…");
  });

  it("mascara códigos OTP e links de redefinição antes de enviar payloads ao Slack", () => {
    const sensitiveEmail: DigestEmailItem = {
      ...sampleEmail,
      subject: "482910 é seu código de verificação",
      summary: "Use o código 482910 ou abra https://app.exemplo.com/reset-password?token=segredoXYZ123",
      reason: "Token de acesso: 991827",
      actions: ["Confirmar em https://app.exemplo.com/verify?code=secretABC"],
    };

    const singleSerialized = JSON.stringify(
      buildEmailSlackBlocks(sensitiveEmail, "user@gmail.com"),
    );
    assert.ok(!singleSerialized.includes("482910"));
    assert.ok(!singleSerialized.includes("segredoXYZ123"));
    assert.ok(!singleSerialized.includes("991827"));
    assert.ok(!singleSerialized.includes("secretABC"));
    assert.ok(singleSerialized.includes(sensitiveEmail.gmailUrl));

    const digest: DigestResponse = {
      period: "24h",
      generatedAt: "2026-12-10T20:00:00.000Z",
      aiEnabled: true,
      overview: ["Seu código de verificação é 482910"],
      stats: { total: 1, alta: 1, media: 0, baixa: 0 },
      actionItems: [
        {
          emailId: sensitiveEmail.id,
          from: sensitiveEmail.from,
          subject: sensitiveEmail.subject,
          text: "Abrir https://app.exemplo.com/reset-password?token=segredoXYZ123",
          deadline: null,
          gmailUrl: sensitiveEmail.gmailUrl,
        },
      ],
      emails: [sensitiveEmail],
    };

    const digestSerialized = JSON.stringify(buildDigestSlackBlocks(digest, "user@gmail.com"));
    assert.ok(!digestSerialized.includes("482910"));
    assert.ok(!digestSerialized.includes("segredoXYZ123"));
    assert.ok(digestSerialized.includes(sensitiveEmail.gmailUrl));
  });
});
