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

  it("classifica redefinição de senha localmente como ALTA sem enviar ao LLM nem vazar snippet", () => {
    const resetPt = applyPreTriageRules(
      {
        ...baseEmail,
        subject: "Redefinição de senha da sua conta",
        snippet: "Acesse https://app.exemplo.com/reset-password?token=segredo-super-123456 para trocar.",
        autoSubmitted: "auto-generated",
      },
      emptyCtx,
    );
    assert.equal(resetPt.decided, true);
    if (resetPt.decided) {
      assert.equal(resetPt.importance, "ALTA");
      assert.equal(resetPt.category, "ACAO");
      assert.equal(resetPt.source, "REGRA");
      assert.ok(!resetPt.summary.includes("segredo-super-123456"));
      assert.ok(!resetPt.summary.includes("reset-password"));
    }

    const resetEn = applyPreTriageRules(
      {
        ...baseEmail,
        subject: "Reset your password",
        snippet: "Click https://service.test/auth/reset/abcdef1234567890",
      },
      emptyCtx,
    );
    assert.equal(resetEn.decided, true);
    if (resetEn.decided) {
      assert.equal(resetEn.importance, "ALTA");
      assert.ok(!resetEn.summary.includes("abcdef1234567890"));
    }
  });

  it("classifica códigos 2FA/OTP localmente como BAIXA sem enviar ao LLM nem vazar código", () => {
    const otpPt = applyPreTriageRules(
      {
        ...baseEmail,
        subject: "482910 é seu código de verificação",
        snippet: "Use o código 482910 para confirmar seu acesso.",
      },
      emptyCtx,
    );
    assert.equal(otpPt.decided, true);
    if (otpPt.decided) {
      assert.equal(otpPt.importance, "BAIXA");
      assert.equal(otpPt.category, "NOTIFICACAO");
      assert.equal(otpPt.source, "REGRA");
      assert.ok(!otpPt.summary.includes("482910"));
    }

    const otpEn = applyPreTriageRules(
      {
        ...baseEmail,
        subject: "Your Google verification code",
        snippet: "G-918273 is your verification code.",
      },
      {
        vipEmails: new Set(["alguem@exemplo.com"]),
        ignoredEmails: new Set(),
        importanceSlugs: [{ slug: "google", importance: "ALTA" }],
      },
    );
    assert.equal(otpEn.decided, true);
    if (otpEn.decided) {
      assert.equal(otpEn.importance, "ALTA"); // VIP mantém importância ALTA, mas sem enviar ao LLM
      assert.ok(!otpEn.summary.includes("918273"));
    }
  });

  it("mantém envio ao LLM quando assunto é comum e apenas o snippet cita senha", () => {
    const workEmail = applyPreTriageRules(
      {
        ...baseEmail,
        subject: "Sprint 4 — tarefas de backend",
        snippet: "Precisamos revisar o fluxo de redefinição de senha até sexta.",
      },
      emptyCtx,
    );
    assert.equal(workEmail.decided, false);
  });
});
