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

  it("encaminha ao LLM e-mail promocional ou newsletter que corresponda a um slug de prioridade", () => {
    const res = applyPreTriageRules(
      {
        ...baseEmail,
        subject: "Novidades do Projeto Alpha",
        labels: ["INBOX", "CATEGORY_PROMOTIONS"],
        listUnsubscribe: "<mailto:unsub@news.com>",
      },
      {
        vipEmails: new Set(),
        ignoredEmails: new Set(),
        importanceSlugs: [{ slug: "projeto-alpha", importance: "ALTA" }],
      },
    );
    assert.equal(res.decided, false);
  });
});
