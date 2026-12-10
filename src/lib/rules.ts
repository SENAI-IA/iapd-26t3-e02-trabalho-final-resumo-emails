import type { ParsedEmail } from "./parser";
import { slugMatchesText, type ImportanceSlugRule } from "./slug-utils";

export type Importance = "ALTA" | "MEDIA" | "BAIXA";

export type Category =
  | "ACAO"
  | "PRAZO"
  | "FINANCEIRO"
  | "INFORMATIVO"
  | "NEWSLETTER"
  | "NOTIFICACAO";

export type PreTriageInput = Pick<
  ParsedEmail,
  "fromEmail" | "subject" | "snippet" | "labels" | "listUnsubscribe" | "autoSubmitted" | "precedence"
>;

export type PreTriageContext = {
  vipEmails: ReadonlySet<string>;
  ignoredEmails: ReadonlySet<string>;
  importanceSlugs?: readonly ImportanceSlugRule[];
};

export type PreTriageDecision =
  | {
      decided: true;
      importance: Importance;
      category: Category;
      summary: string;
      reason: string;
      actions: string[];
      deadlines: string[];
      source: "REGRA";
    }
  | {
      decided: false;
      forceHigh: boolean;
      vipReason?: string;
    };

const IMPORTANT_SUBJECT_PATTERN =
  /\b(fatura|boleto|vencimento|pagamento|cobran[çc]a|nota fiscal|pix|alerta de seguran[çc]a|c[óo]digo de verifica[çc][ãa]o|redefini[çc][ãa]o de senha|prazo|urgente|reuni[ãa]o|convite|entrevista|contrato|aprova[çc][ãa]o|entrega)\b/i;

function buildRuleSummary(email: PreTriageInput): string {
  const base = email.snippet.trim() || email.subject.trim();
  return base.length > 180 ? `${base.slice(0, 180).trimEnd()}…` : base;
}

/**
 * Pré-triagem determinística (seção 2.1 da especificação):
 * resolve casos óbvios (Ignorar, promoções, redes sociais, newsletters/automáticos)
 * sem gastar chamadas de LLM. Remetentes VIP ainda passam pelo LLM para resumo/ações,
 * mas com importância ALTA garantida.
 */
export function applyPreTriageRules(
  email: PreTriageInput,
  ctx: PreTriageContext,
): PreTriageDecision {
  const sender = email.fromEmail.toLowerCase();

  if (ctx.ignoredEmails.has(sender)) {
    return {
      decided: true,
      importance: "BAIXA",
      category: "INFORMATIVO",
      summary: buildRuleSummary(email),
      reason: "Remetente na lista de ignorados.",
      actions: [],
      deadlines: [],
      source: "REGRA",
    };
  }

  if (ctx.vipEmails.has(sender)) {
    return {
      decided: false,
      forceHigh: true,
      vipReason: "Remetente marcado como VIP.",
    };
  }

  // Se o e-mail corresponde a um slug de prioridade ALTA ou MEDIA configurado pelo usuário,
  // encaminha ao Gemini em vez de descartar por regras genéricas (promoção, newsletter, etc.)
  const prioritySlugs = (ctx.importanceSlugs ?? []).filter(
    (s) => s.importance === "ALTA" || s.importance === "MEDIA",
  );
  if (
    prioritySlugs.length > 0 &&
    prioritySlugs.some(
      (s) => slugMatchesText(s.slug, email.subject) || slugMatchesText(s.slug, email.snippet),
    )
  ) {
    return { decided: false, forceHigh: false };
  }

  if (email.labels.includes("CATEGORY_PROMOTIONS")) {
    return {
      decided: true,
      importance: "BAIXA",
      category: "NEWSLETTER",
      summary: buildRuleSummary(email),
      reason: "Classificado pelo Gmail como promoção.",
      actions: [],
      deadlines: [],
      source: "REGRA",
    };
  }

  if (email.labels.includes("CATEGORY_SOCIAL")) {
    return {
      decided: true,
      importance: "BAIXA",
      category: "NOTIFICACAO",
      summary: buildRuleSummary(email),
      reason: "Notificação de rede social.",
      actions: [],
      deadlines: [],
      source: "REGRA",
    };
  }

  // Se o assunto sugere fatura, prazo, segurança ou reunião, deixamos o LLM avaliar
  const looksImportant = IMPORTANT_SUBJECT_PATTERN.test(email.subject);
  if (looksImportant) {
    return { decided: false, forceHigh: false };
  }

  if (email.listUnsubscribe) {
    return {
      decided: true,
      importance: "BAIXA",
      category: "NEWSLETTER",
      summary: buildRuleSummary(email),
      reason: "Newsletter ou lista de envio (List-Unsubscribe).",
      actions: [],
      deadlines: [],
      source: "REGRA",
    };
  }

  const autoSub = email.autoSubmitted.toLowerCase();
  const prec = email.precedence.toLowerCase();
  if (
    autoSub === "auto-generated" ||
    autoSub === "auto-replied" ||
    prec === "bulk" ||
    prec === "list"
  ) {
    return {
      decided: true,
      importance: "BAIXA",
      category: "NOTIFICACAO",
      summary: buildRuleSummary(email),
      reason: "Notificação automática.",
      actions: [],
      deadlines: [],
      source: "REGRA",
    };
  }

  return { decided: false, forceHigh: false };
}
