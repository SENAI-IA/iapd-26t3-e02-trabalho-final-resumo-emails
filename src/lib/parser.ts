import type { gmail_v1 } from "@googleapis/gmail";
import { redactSensitiveData } from "./redact";

export type ParsedEmail = {
  id: string;
  threadId: string;
  from: string;
  fromEmail: string;
  subject: string;
  date: string;
  snippet: string;
  body: string;
  labels: string[];
  hasAttachments: boolean;
  listUnsubscribe: string;
  autoSubmitted: string;
  precedence: string;
  gmailUrl: string;
};

export function decodeBase64Url(input: string): string {
  const normalized = input.replace(/-/g, "+").replace(/_/g, "/");
  const pad = normalized.length % 4;
  const padded = pad ? normalized + "=".repeat(4 - pad) : normalized;
  return Buffer.from(padded, "base64").toString("utf8");
}

export function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_, num) => safeFromCodePoint(Number(num)))
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => safeFromCodePoint(parseInt(hex, 16)));
}

// Entidades fora da faixa Unicode (ex.: &#1114112;) fariam String.fromCodePoint lançar RangeError
// e derrubar o lote inteiro de e-mails; viram U+FFFD (caractere de substituição).
function safeFromCodePoint(code: number): string {
  return Number.isInteger(code) && code >= 0 && code <= 0x10ffff
    ? String.fromCodePoint(code)
    : "\uFFFD";
}

export function stripHtml(html: string): string {
  const withoutHidden = html
    .replace(/<head[\s\S]*?<\/head>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ");

  const withBreaks = withoutHidden
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|tr|h[1-6]|blockquote)>/gi, "\n");

  const noTags = withBreaks.replace(/<[^>]+>/g, " ");
  return decodeHtmlEntities(noTags);
}

/**
 * Remove históricos citados, assinaturas e excesso de espaços;
 * trunca para no máximo `maxChars` caracteres (RNF04).
 */
export function cleanEmailBody(rawText: string, maxChars = 2000): string {
  let text = rawText.replace(/\r\n/g, "\n").replace(/\r/g, "\n");

  // Corta históricos de resposta/encaminhamento comuns (PT e EN)
  const replyCutPatterns = [
    /\nEm\s+.{5,120}\s+escreveu:\s*\n/i,
    /\nOn\s+.{5,120}\s+wrote:\s*\n/i,
    /\n-{2,}\s*(?:Forwarded message|Mensagem encaminhada|Original Message|Mensagem original)\s*-{2,}/i,
    /\n--\s*\n[\s\S]*$/,
  ];

  for (const pattern of replyCutPatterns) {
    const match = pattern.exec(text);
    if (match && match.index > 0) {
      text = text.slice(0, match.index);
    }
  }

  // Remove linhas citadas com ">"
  const lines = text
    .split("\n")
    .filter((line) => !line.trimStart().startsWith(">"))
    .map((line) => line.replace(/[ \t]+/g, " ").trim());

  const collapsed = redactSensitiveData(
    lines
      .join("\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim(),
  );

  if (collapsed.length <= maxChars) return collapsed;
  return `${collapsed.slice(0, maxChars).trimEnd()}…`;
}

function collectPartsByMime(
  part: gmail_v1.Schema$MessagePart | undefined,
  mimeType: string,
  acc: string[],
) {
  if (!part) return;
  if (part.mimeType?.toLowerCase() === mimeType && part.body?.data) {
    acc.push(decodeBase64Url(part.body.data));
  }
  if (part.parts) {
    for (const child of part.parts) {
      collectPartsByMime(child, mimeType, acc);
    }
  }
}

export function extractPlainBody(payload: gmail_v1.Schema$MessagePart | undefined): string {
  const plainParts: string[] = [];
  collectPartsByMime(payload, "text/plain", plainParts);
  if (plainParts.length > 0) {
    return cleanEmailBody(plainParts.join("\n\n"));
  }

  const htmlParts: string[] = [];
  collectPartsByMime(payload, "text/html", htmlParts);
  if (htmlParts.length > 0) {
    return cleanEmailBody(stripHtml(htmlParts.join("\n\n")));
  }

  if (payload?.body?.data) {
    const decoded = decodeBase64Url(payload.body.data);
    const isHtml = payload.mimeType?.toLowerCase().includes("html");
    return cleanEmailBody(isHtml ? stripHtml(decoded) : decoded);
  }

  return "";
}

export function getHeader(
  headers: gmail_v1.Schema$MessagePartHeader[] | undefined,
  name: string,
): string {
  const match = headers?.find((h) => h.name?.toLowerCase() === name.toLowerCase());
  return match?.value?.trim() ?? "";
}

export function extractEmailAddress(fromHeader: string): string {
  const angleMatch = /<([^>]+)>/.exec(fromHeader);
  const candidate = angleMatch ? angleMatch[1] : fromHeader;
  const emailMatch = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/.exec(candidate);
  return (emailMatch ? emailMatch[0] : candidate).trim().toLowerCase();
}

export function detectAttachments(part: gmail_v1.Schema$MessagePart | undefined): boolean {
  if (!part) return false;
  if (part.filename && part.filename.length > 0) return true;
  return part.parts?.some((p) => detectAttachments(p)) ?? false;
}

export function parseDateIso(rawDate: string, internalDate?: string | null): string {
  if (internalDate) {
    const ms = Number(internalDate);
    if (!Number.isNaN(ms) && ms > 0) {
      return new Date(ms).toISOString();
    }
  }
  const parsed = Date.parse(rawDate);
  return Number.isNaN(parsed) ? new Date().toISOString() : new Date(parsed).toISOString();
}

export function parseGmailMessage(m: gmail_v1.Schema$Message & { id: string }): ParsedEmail {
  const headers = m.payload?.headers;
  const from = getHeader(headers, "From") || "(Remetente desconhecido)";
  const subject = getHeader(headers, "Subject") || "(Sem assunto)";
  const dateHeader = getHeader(headers, "Date");
  const snippet = decodeHtmlEntities(m.snippet ?? "").trim();
  const body = extractPlainBody(m.payload) || snippet;

  return {
    id: m.id,
    threadId: m.threadId ?? m.id,
    from,
    fromEmail: extractEmailAddress(from),
    subject,
    date: parseDateIso(dateHeader, m.internalDate),
    snippet,
    body,
    labels: m.labelIds ?? [],
    hasAttachments: detectAttachments(m.payload),
    listUnsubscribe: getHeader(headers, "List-Unsubscribe"),
    autoSubmitted: getHeader(headers, "Auto-Submitted"),
    precedence: getHeader(headers, "Precedence"),
    gmailUrl: `https://mail.google.com/mail/u/0/#inbox/${m.id}`,
  };
}

/**
 * Faz o parse de cada mensagem isoladamente: um e-mail malformado é ignorado (e reportado)
 * em vez de derrubar a sincronização e o digest de todos os outros.
 */
export function parseGmailMessagesSafely(
  messages: (gmail_v1.Schema$Message & { id: string })[],
  parse: (m: gmail_v1.Schema$Message & { id: string }) => ParsedEmail = parseGmailMessage,
  onError: (id: string, err: unknown) => void = (id, err) =>
    console.warn(
      `[parser] Falha ao interpretar a mensagem ${id}; ignorada:`,
      err instanceof Error ? err.message : err,
    ),
): ParsedEmail[] {
  const parsed: ParsedEmail[] = [];
  for (const m of messages) {
    try {
      parsed.push(parse(m));
    } catch (err) {
      onError(m.id, err);
    }
  }
  return parsed;
}
