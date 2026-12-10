import type { ParsedEmail } from "./parser";
import { redactSensitiveData } from "./redact";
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
      sensitive?: boolean;
    }
  | {
      decided: false;
      forceHigh: boolean;
      vipReason?: string;
    };

// E-mails sensíveis de autenticação são decididos localmente, sem enviar corpo/snippet ao LLM.
const PASSWORD_RESET_SUBJECT_PATTERN =
  /\b(redefini[çc][ãa]o de senha|redefinir (?:sua |a )?senha|recupera[çc][ãa]o de senha|recuperar (?:sua |a )?senha|altera[çc][ãa]o de senha|trocar (?:sua |a )?senha|esqueci minha senha|link (?:m[áa]gico|de acesso|de login)|password reset|reset (?:your )?password|recover (?:your )?password|change (?:your )?password|magic link|sign[- ]in link|login link)\b/i;

const OTP_SUBJECT_PATTERN =
  /\b(c[óo]digo de verifica[çc][ãa]o|c[óo]digo de seguran[çc]a|c[óo]digo de acesso|c[óo]digo de confirma[çc][ãa]o|c[óo]digo de autentica[çc][ãa]o|c[óo]digo (?:2fa|otp|de uso [úu]nico)|autentica[çc][ãa]o em dois fatores|verifica[çc][ãa]o em duas etapas|senha tempor[áa]ria|token de (?:acesso|verifica[çc][ãa]o|seguran[çc]a)|verification code|security code|access code|login code|confirmation code|auth(?:entication)? code|one[- ]time (?:password|passcode|code)|passcode|otp|2fa|two[- ]factor)\b/i;

const IMPORTANT_SUBJECT_PATTERN =
  /\b(fatura|boleto|vencimento|pagamento|cobran[çc]a|nota fiscal|pix|alerta de seguran[çc]a|prazo|urgente|reuni[ãa]o|convite|entrevista|contrato|aprova[çc][ãa]o|entrega)\b/i;

function buildRuleSummary(email: PreTriageInput): string {
  const base = redactSensitiveData(email.snippet.trim() || email.subject.trim());
  return base.length > 180 ? `${base.slice(0, 180).trimEnd()}…` : base;
}

/**
 * Pré-triagem determinística (seção 2.1 da especificação):
 * resolve casos óbvios (Ignorar, e-mails sensíveis de 2FA/reset, promoções, redes sociais,
 * newsletters/automáticos) sem gastar chamadas de LLM nem expor segredos.
 * Remetentes VIP ainda passam pelo LLM para resumo/ações (exceto e-mails sensíveis de 2FA/reset),
 * com importância ALTA garantida.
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

  const isVip = ctx.vipEmails.has(sender);

  if (PASSWORD_RESET_SUBJECT_PATTERN.test(email.subject)) {
    return {
      decided: true,
      importance: "ALTA",
      category: "ACAO",
      summary:
        "Solicitação de redefinição de senha ou link de acesso. Conteúdo ocultado por segurança — abra diretamente no Gmail se reconhecer a ação.",
      reason: "E-mail sensível de segurança da conta classificado localmente sem envio à IA.",
      actions: [],
      deadlines: [],
      source: "REGRA",
      sensitive: true,
    };
  }

  if (OTP_SUBJECT_PATTERN.test(email.subject)) {
    return {
      decided: true,
      importance: isVip ? "ALTA" : "BAIXA",
      category: "NOTIFICACAO",
      summary:
        "Código de verificação ou autenticação temporária (2FA). Conteúdo ocultado por segurança — abra diretamente no Gmail se necessário.",
      reason: isVip
        ? "Remetente marcado como VIP. Código temporário de autenticação classificado localmente sem envio à IA."
        : "Código temporário de autenticação classificado localmente sem envio à IA.",
      actions: [],
      deadlines: [],
      source: "REGRA",
      sensitive: true,
    };
  }

  if (isVip) {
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
