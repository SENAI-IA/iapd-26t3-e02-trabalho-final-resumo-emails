import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { DigestEmailItem, DigestResponse } from "../digest";
import {
  buildDigestSlackBlocks,
  buildEmailSlackBlocks,
  buildSlackTestMessage,
  escapeSlackMrkdwn,
  isValidSlackWebhookUrl,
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
});
