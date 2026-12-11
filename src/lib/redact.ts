/**
 * Mascaramento de dados sensíveis (códigos OTP/2FA, URLs com tokens/links de redefinição,
 * JWTs e chaves de API) antes de enviar conteúdo a serviços externos (Gemini/Slack)
 * ou persistir metadados no banco.
 */

export const REDACTED_CODE = "[CODIGO_OCULTADO]";
export const REDACTED_LINK = "[LINK_SENSIVEL_OCULTADO]";
export const REDACTED_TOKEN = "[TOKEN_OCULTADO]";

const JWT_PATTERN = /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g;
const BEARER_TOKEN_PATTERN = /\b(Bearer\s+)[A-Za-z0-9._~+/=-]{16,}/gi;
const API_KEY_PATTERN =
  /\b(?:AIza[0-9A-Za-z_-]{20,}|sk-[A-Za-z0-9_-]{20,}|gh[pousr]_[A-Za-z0-9]{20,}|xox[baprs]-[A-Za-z0-9-]{15,})\b/g;

const URL_PATTERN = /https?:\/\/[^\s<>"')\]}]+/gi;

const SENSITIVE_QUERY_PARAM_PATTERN =
  /(?:^|[?&#])(?:token|access_token|id_token|refresh_token|reset_token|auth_token|confirmation_token|session_token|code|otp|pin|passcode|secret|key|api_key|apikey|reset_key|sig|signature|auth|magic|verify|verification|jwt|ticket|nonce|oobcode)=[^&#]+/i;

const SENSITIVE_PATH_PATTERN =
  /\/(?:reset[-_]?password|password[-_]?reset|redefinir[-_]?senha|recuperar[-_]?senha|forgot[-_]?password|verify[-_]?email|confirm[-_]?email|magic[-_]?link|sign[-_]?in|one[-_]?time|activate|auth\/action|oauth\/callback|2fa|mfa|otp|reset|verify|confirm|recover|magic)(?:\/|$)/i;

const TOKEN_PATH_SEGMENT_PATTERN = /^(?=[A-Za-z0-9._-]{12,}$)(?=.*\d)[A-Za-z0-9._-]+$/;

const WORD_START = "(?<![\\p{L}\\d_])";
const WORD_END = "(?![\\p{L}\\d_])";

const AUTH_KEYWORD_STRICT =
  "(?:c[óo]digo\\s+de\\s+(?:verifica[çc][ãa]o|seguran[çc]a|acesso|confirma[çc][ãa]o|autentica[çc][ãa]o|uso\\s+[úu]nico|login|2fa|otp)|verification\\s+code|security\\s+code|access\\s+code|login\\s+code|confirmation\\s+code|auth(?:entication)?\\s+code|one[- ]time\\s+(?:code|passcode|password)|passcode|otp|2fa(?:\\s+code)?|mfa(?:\\s+code)?|pin|senha\\s+(?:tempor[áa]ria|de\\s+uso\\s+[úu]nico|[úu]nica)|token\\s+de\\s+(?:acesso|verifica[çc][ãa]o|seguran[çc]a))";

const AUTH_KEYWORD_GENERAL =
  `(?:${AUTH_KEYWORD_STRICT}|c[óo]digo(?!\\s+(?:de\\s+(?:barras|rastreio|rastreamento|pedido|produto|cliente|servi[çc]o|desconto|cupom|promo)|do\\s+(?:pedido|produto|cliente)|postal))|(?<!status\\s|error\\s|zip\\s|postal\\s|area\\s|promo\\s|coupon\\s)code(?!\\s+(?:of\\s+conduct|review|base))|token)`;

const VERB_IS = `${WORD_START}(?:é|eh|is|was|ser[áa])${WORD_END}`;

const CONNECTOR_AFTER_KEYWORD =
  `(?:\\s+(?:do|da|de|no|na|para|for|from|of)\\s+[\\p{L}\\d._-]{1,30}){0,2}(?:\\s*(?:${VERB_IS}\\s*(?:(?:o|a|the)\\s+)?)?[:=\\-–—]\\s*|\\s+${VERB_IS}\\s+(?:(?:o|a|the)\\s+)?|\\s*\\n+\\s*|\\s+)`;

const CODE_START = "(?<![\\d/])(?<!\\d[.,:-])";
const CODE_END = "(?!\\d)(?![.,/:-]\\d)";

// Ex.: "Seu código de verificação é 482910", "OTP: 847-291", "Use code 991 042"
const OTP_AFTER_KEYWORD_PATTERN = new RegExp(
  `(${WORD_START}${AUTH_KEYWORD_GENERAL}${CONNECTOR_AFTER_KEYWORD})${CODE_START}(?:[A-Z]-)?(?:\\d{3}[-\\s]\\d{3}|\\d{4,8})${CODE_END}`,
  "giu",
);

// Ex.: "Código de verificação: A9K4P2" (alfanumérico maiúsculo com ao menos um dígito e uma letra)
const ALPHANUM_OTP_AFTER_KEYWORD_PATTERN = new RegExp(
  `(${WORD_START}${AUTH_KEYWORD_STRICT}(?:\\s+(?:do|da|de|no|na|para|for|from|of)\\s+[\\p{L}\\d._-]{1,30}){0,2}(?:\\s*(?:${VERB_IS}\\s*)?[:=\\-–—]\\s*|\\s+${VERB_IS}\\s+|\\s*\\n+\\s*))(?=[A-Z0-9]{6,8}${WORD_END})(?=[A-Z0-9]*\\d)(?=[A-Z0-9]*[A-Z])[A-Z0-9]{6,8}${WORD_END}`,
  "giu",
);

// Ex.: "482910 é seu código de verificação", "G-918273 is your Google verification code"
const OTP_BEFORE_KEYWORD_PATTERN = new RegExp(
  `${CODE_START}(?:[A-Z]-)?(?:\\d{3}[-\\s]\\d{3}|\\d{4,8})${CODE_END}(\\s*(?:[-–—:]|${VERB_IS}\\s+(?:(?:o|a|the)\\s+)?(?:(?:seu|sua|your|the)\\s+)?(?:[\\p{L}]{2,20}\\s+){0,2})\\s*${AUTH_KEYWORD_STRICT}${WORD_END})`,
  "giu",
);

function isSensitiveUrl(url: URL): boolean {
  if (SENSITIVE_QUERY_PARAM_PATTERN.test(url.search)) return true;
  if (SENSITIVE_QUERY_PARAM_PATTERN.test(url.hash)) return true;

  if (SENSITIVE_PATH_PATTERN.test(url.pathname)) {
    if (url.search.length > 1 || url.hash.length > 1) return true;
    const segments = url.pathname.split("/").filter(Boolean);
    if (segments.some((seg) => TOKEN_PATH_SEGMENT_PATTERN.test(seg) || seg.length >= 24)) {
      return true;
    }
  }

  return false;
}

function redactUrls(text: string): string {
  return text.replace(URL_PATTERN, (match) => {
    const trailingMatch = /[.,;:!?]+$/.exec(match);
    const trailing = trailingMatch ? trailingMatch[0] : "";
    const candidate = trailing ? match.slice(0, -trailing.length) : match;

    try {
      const parsed = new URL(candidate);
      if (isSensitiveUrl(parsed)) {
        return `${parsed.origin}/${REDACTED_LINK}${trailing}`;
      }
    } catch {
      if (SENSITIVE_QUERY_PARAM_PATTERN.test(candidate) || SENSITIVE_PATH_PATTERN.test(candidate)) {
        return `${REDACTED_LINK}${trailing}`;
      }
    }

    return match;
  });
}

/**
 * Mascara dados sensíveis (códigos OTP/2FA, URLs com tokens, JWTs e chaves de API)
 * preservando valores financeiros, datas e links comuns.
 */
export function redactSensitiveData(text: string): string {
  if (!text) return text;

  let result = text;
  result = redactUrls(result);
  result = result.replace(JWT_PATTERN, REDACTED_TOKEN);
  result = result.replace(BEARER_TOKEN_PATTERN, `$1${REDACTED_TOKEN}`);
  result = result.replace(API_KEY_PATTERN, REDACTED_TOKEN);
  result = result.replace(OTP_AFTER_KEYWORD_PATTERN, `$1${REDACTED_CODE}`);
  result = result.replace(ALPHANUM_OTP_AFTER_KEYWORD_PATTERN, `$1${REDACTED_CODE}`);
  result = result.replace(OTP_BEFORE_KEYWORD_PATTERN, `${REDACTED_CODE}$1`);
  return result;
}
