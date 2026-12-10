import "server-only";
import { db } from "./db";
import type { Importance } from "./rules";
import {
  MAX_IMPORTANCE_SLUGS,
  MAX_SLUG_LENGTH,
  MIN_SLUG_LENGTH,
  normalizeSlug,
  type ImportanceSlugItem,
} from "./slug-utils";

const IMPORTANCE_ORDER: Record<Importance, number> = {
  ALTA: 0,
  MEDIA: 1,
  BAIXA: 2,
};

function normalizeImportance(value: string): Importance {
  if (value === "ALTA" || value === "MEDIA" || value === "BAIXA") return value;
  return "ALTA";
}

function toSlugItem(row: {
  id: string;
  slug: string;
  importance: string;
  createdAt: Date;
}): ImportanceSlugItem {
  return {
    id: row.id,
    slug: row.slug,
    importance: normalizeImportance(row.importance),
    createdAt: row.createdAt.toISOString(),
  };
}

export async function listImportanceSlugs(userId: string): Promise<ImportanceSlugItem[]> {
  const rows = await db.importanceSlug.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
  });

  return rows.map(toSlugItem).sort((a, b) => {
    const rankDiff = IMPORTANCE_ORDER[a.importance] - IMPORTANCE_ORDER[b.importance];
    if (rankDiff !== 0) return rankDiff;
    return a.slug.localeCompare(b.slug);
  });
}

export class ImportanceSlugValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ImportanceSlugValidationError";
  }
}

export async function upsertImportanceSlug(
  userId: string,
  rawSlug: string,
  importance: Importance,
): Promise<ImportanceSlugItem> {
  const slug = normalizeSlug(rawSlug);

  if (slug.length < MIN_SLUG_LENGTH) {
    throw new ImportanceSlugValidationError(
      `Informe um slug com pelo menos ${MIN_SLUG_LENGTH} caracteres (letras ou números).`,
    );
  }

  if (slug.length > MAX_SLUG_LENGTH) {
    throw new ImportanceSlugValidationError(
      `O slug deve ter no máximo ${MAX_SLUG_LENGTH} caracteres.`,
    );
  }

  const existing = await db.importanceSlug.findUnique({
    where: { userId_slug: { userId, slug } },
  });

  if (!existing) {
    const count = await db.importanceSlug.count({ where: { userId } });
    if (count >= MAX_IMPORTANCE_SLUGS) {
      throw new ImportanceSlugValidationError(
        `Limite máximo de ${MAX_IMPORTANCE_SLUGS} slugs atingido. Remova algum antes de adicionar outro.`,
      );
    }
  }

  const saved = await db.importanceSlug.upsert({
    where: { userId_slug: { userId, slug } },
    update: { importance },
    create: { userId, slug, importance },
  });

  return toSlugItem(saved);
}

export async function deleteImportanceSlug(userId: string, id: string): Promise<boolean> {
  const result = await db.importanceSlug.deleteMany({
    where: { id, userId },
  });
  return result.count > 0;
}
