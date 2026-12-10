import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { applyPreTriageRules, type PreTriageInput } from "../rules";

const baseEmail: PreTriageInput = {
  fromEmail: "alguem@exemplo.com",
  subject: "Assunto comum",
  snippet: "Resumo curto do e-mail.",
  labels: ["INBOX"],
  listUnsubscribe: "",
  autoSubmitted: "",
  precedence: "",
};

const emptyCtx = {
  vipEmails: new Set<string>(),
  ignoredEmails: new Set<string>(),
};

describe("rules", () => {
  it("classifica remetente ignorado como BAIXA sem chamar LLM", () => {
    const res = applyPreTriageRules(baseEmail, {
      vipEmails: new Set(),
      ignoredEmails: new Set(["alguem@exemplo.com"]),
    });
    assert.equal(res.decided, true);
    if (res.decided) {
      assert.equal(res.importance, "BAIXA");
      assert.equal(res.source, "REGRA");
    }
  });

  it("marca remetente VIP com forceHigh e envia ao LLM para resumo", () => {
    const res = applyPreTriageRules(
      { ...baseEmail, labels: ["INBOX", "CATEGORY_PROMOTIONS"] },
      {
        vipEmails: new Set(["alguem@exemplo.com"]),
        ignoredEmails: new Set(),
      },
    );
    assert.equal(res.decided, false);
    if (!res.decided) {
      assert.equal(res.forceHigh, true);
    }
  });

  it("classifica promoções e redes sociais como BAIXA", () => {
    const promo = applyPreTriageRules(
      { ...baseEmail, labels: ["INBOX", "CATEGORY_PROMOTIONS"] },
      emptyCtx,
    );
    assert.equal(promo.decided, true);
    if (promo.decided) {
      assert.equal(promo.importance, "BAIXA");
      assert.equal(promo.category, "NEWSLETTER");
    }

    const social = applyPreTriageRules(
      { ...baseEmail, labels: ["INBOX", "CATEGORY_SOCIAL"] },
      emptyCtx,
    );
    assert.equal(social.decided, true);
    if (social.decided) {
      assert.equal(social.importance, "BAIXA");
      assert.equal(social.category, "NOTIFICACAO");
    }
  });

  it("classifica newsletters com List-Unsubscribe como BAIXA, mas preserva faturas/prazos para o LLM", () => {
    const newsletter = applyPreTriageRules(
      { ...baseEmail, listUnsubscribe: "<mailto:unsub@news.com>" },
      emptyCtx,
    );
    assert.equal(newsletter.decided, true);

    const invoice = applyPreTriageRules(
      {
        ...baseEmail,
        subject: "Sua fatura vence amanhã",
        listUnsubscribe: "<mailto:unsub@banco.com>",
      },
      emptyCtx,
    );
    assert.equal(invoice.decided, false);
  });

  it("encaminha e-mail normal para o LLM", () => {
    const res = applyPreTriageRules(
      { ...baseEmail, subject: "Dúvida sobre o projeto" },
      emptyCtx,
    );
    assert.equal(res.decided, false);
    if (!res.decided) {
      assert.equal(res.forceHigh, false);
    }
  });

  it("classifica notificações automáticas via Auto-Submitted e Precedence como BAIXA", () => {
    for (const override of [
      { autoSubmitted: "auto-generated" },
      { autoSubmitted: "AUTO-REPLIED" },
      { precedence: "bulk" },
      { precedence: "List" },
    ]) {
      const res = applyPreTriageRules({ ...baseEmail, ...override }, emptyCtx);
      assert.equal(res.decided, true);
      if (res.decided) {
        assert.equal(res.importance, "BAIXA");
        assert.equal(res.category, "NOTIFICACAO");
        assert.equal(res.source, "REGRA");
      }
    }
  });

  it("preserva alertas de segurança e cobranças para o LLM mesmo sendo automáticos", () => {
    for (const subject of [
      "Alerta de segurança: novo login detectado",
      "Seu código de verificação é 123456",
      "Redefinição de senha solicitada",
      "Boleto disponível para pagamento",
    ]) {
      const res = applyPreTriageRules(
        { ...baseEmail, subject, autoSubmitted: "auto-generated", precedence: "bulk" },
        emptyCtx,
      );
      assert.equal(res.decided, false, `Deveria enviar ao LLM: ${subject}`);
    }
  });

  it("trunca snippet longo no resumo de regra e faz fallback para subject quando vazio", () => {
    const longSnippet = "x".repeat(250);
    const resLong = applyPreTriageRules(
      { ...baseEmail, snippet: longSnippet, labels: ["INBOX", "CATEGORY_PROMOTIONS"] },
      emptyCtx,
    );
    assert.equal(resLong.decided, true);
    if (resLong.decided) {
      assert.equal(resLong.summary.length, 181); // 180 + '…'
      assert.ok(resLong.summary.endsWith("…"));
    }

    const resEmpty = applyPreTriageRules(
      { ...baseEmail, snippet: "   ", subject: "Oferta relâmpago", labels: ["CATEGORY_PROMOTIONS"] },
      emptyCtx,
    );
    assert.equal(resEmpty.decided, true);
    if (resEmpty.decided) {
      assert.equal(resEmpty.summary, "Oferta relâmpago");
    }
  });

  it("compara remetentes VIP e ignorados de forma case-insensitive", () => {
    const vip = applyPreTriageRules(
      { ...baseEmail, fromEmail: "CHEFE@EMPRESA.COM" },
      { vipEmails: new Set(["chefe@empresa.com"]), ignoredEmails: new Set() },
    );
    assert.equal(vip.decided, false);
    if (!vip.decided) {
      assert.equal(vip.forceHigh, true);
    }

    const ignored = applyPreTriageRules(
      { ...baseEmail, fromEmail: "SPAM@LOJA.COM" },
      { vipEmails: new Set(), ignoredEmails: new Set(["spam@loja.com"]) },
    );
    assert.equal(ignored.decided, true);
  });
});
