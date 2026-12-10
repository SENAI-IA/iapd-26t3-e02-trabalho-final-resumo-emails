import { NextResponse } from "next/server";
import { z } from "zod";
import {
  deleteImportanceSlug,
  ImportanceSlugValidationError,
  listImportanceSlugs,
  upsertImportanceSlug,
} from "@/lib/importance-slugs";
import { getCurrentUser } from "@/lib/session";

const createSlugSchema = z.object({
  slug: z.string().trim().min(1, "Informe um slug."),
  importance: z.enum(["ALTA", "MEDIA", "BAIXA"]).default("ALTA"),
});

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json(
      { error: "Sessão inválida ou Gmail não vinculado.", code: "UNAUTHENTICATED" },
      { status: 401 },
    );
  }

  const slugs = await listImportanceSlugs(user.id);
  return NextResponse.json({ slugs });
}

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json(
      { error: "Sessão inválida ou Gmail não vinculado.", code: "UNAUTHENTICATED" },
      { status: 401 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Corpo JSON inválido." }, { status: 400 });
  }

  const parsed = createSlugSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Dados inválidos." },
      { status: 400 },
    );
  }

  try {
    const saved = await upsertImportanceSlug(user.id, parsed.data.slug, parsed.data.importance);
    const slugs = await listImportanceSlugs(user.id);
    return NextResponse.json({ ok: true, item: saved, slugs });
  } catch (err) {
    if (err instanceof ImportanceSlugValidationError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    console.error(
      "[api/settings/slugs] Erro ao salvar slug:",
      err instanceof Error ? err.message : err,
    );
    return NextResponse.json(
      { error: "Não foi possível salvar o slug de importância." },
      { status: 500 },
    );
  }
}

export async function DELETE(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json(
      { error: "Sessão inválida ou Gmail não vinculado.", code: "UNAUTHENTICATED" },
      { status: 401 },
    );
  }

  const { searchParams } = new URL(request.url);
  let id = searchParams.get("id")?.trim() ?? "";

  if (!id) {
    try {
      const body = (await request.json()) as { id?: unknown };
      if (typeof body.id === "string") {
        id = body.id.trim();
      }
    } catch {
      // Sem corpo JSON
    }
  }

  if (!id) {
    return NextResponse.json({ error: "Informe o identificador do slug." }, { status: 400 });
  }

  await deleteImportanceSlug(user.id, id);
  const slugs = await listImportanceSlugs(user.id);
  return NextResponse.json({ ok: true, slugs });
}
