import type { Importance } from "./rules";

export type ImportanceSlugItem = {
  id: string;
  slug: string;
  importance: Importance;
  createdAt: string;
};

export type ImportanceSlugRule = {
  slug: string;
  importance: Importance;
};

export const MAX_IMPORTANCE_SLUGS = 50;
export const MIN_SLUG_LENGTH = 2;
export const MAX_SLUG_LENGTH = 50;

/**
 * Normaliza qualquer texto informado pelo usuário para um slug limpo:
 * - remove acentos
 * - converte para minúsculas
 * - substitui espaços e caracteres especiais por hífen
 * - remove hífens duplicados ou nas extremidades
 */
export function normalizeSlug(raw: string): string {
  return raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function normalizeForMatch(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/**
 * Verifica se um slug normalizado aparece no texto (como palavra/frase completa,
 * tratando hífens como espaços e ignorando acentos/maiúsculas).
 */
export function slugMatchesText(slug: string, text: string): boolean {
  const normalizedSlug = normalizeSlug(slug);
  if (!normalizedSlug) return false;

  const phrase = normalizedSlug.replace(/-/g, " ");
  const normalizedText = normalizeForMatch(text);
  if (!normalizedText) return false;

  const paddedText = ` ${normalizedText} `;
  return paddedText.includes(` ${phrase} `);
}

/**
 * Formata os slugs do usuário agrupados por importância para o prompt do Gemini.
 */
export function formatSlugsForPrompt(slugs: readonly ImportanceSlugRule[]): string {
  if (slugs.length === 0) return "(nenhum)";

  const byImportance: Record<Importance, string[]> = {
    ALTA: [],
    MEDIA: [],
    BAIXA: [],
  };

  for (const item of slugs) {
    const clean = normalizeSlug(item.slug);
    if (!clean) continue;
    if (!byImportance[item.importance].includes(clean)) {
      byImportance[item.importance].push(clean);
    }
  }

  const lines: string[] = [];
  if (byImportance.ALTA.length > 0) {
    lines.push(`- ALTA: ${byImportance.ALTA.join(", ")}`);
  }
  if (byImportance.MEDIA.length > 0) {
    lines.push(`- MEDIA: ${byImportance.MEDIA.join(", ")}`);
  }
  if (byImportance.BAIXA.length > 0) {
    lines.push(`- BAIXA: ${byImportance.BAIXA.join(", ")}`);
  }

  return lines.length > 0 ? lines.join("\n") : "(nenhum)";
}
