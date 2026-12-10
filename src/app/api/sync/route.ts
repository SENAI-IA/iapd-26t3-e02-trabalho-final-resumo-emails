import { NextResponse } from "next/server";
import { z } from "zod";
import { GmailAccessRevokedError } from "@/lib/google-oauth";
import { checkRateLimit } from "@/lib/rate-limit";
import { getCurrentUser } from "@/lib/session";
import { syncUserEmails } from "@/lib/sync";

const syncBodySchema = z
  .object({
    period: z.enum(["24h", "3d", "7d"]).optional(),
    forceFull: z.boolean().optional(),
  })
  .optional();

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json(
      { error: "Sessão inválida ou Gmail não vinculado.", code: "UNAUTHENTICATED" },
      { status: 401 },
    );
  }

  const rateLimit = checkRateLimit("syncManual", user.id);
  if (!rateLimit.allowed) {
    return NextResponse.json(
      {
        error: `Muitas sincronizações manuais em sequência. Aguarde ${rateLimit.retryAfterSeconds}s e tente novamente.`,
        code: "RATE_LIMITED",
        retryAfterSeconds: rateLimit.retryAfterSeconds,
      },
      { status: 429, headers: { "Retry-After": String(rateLimit.retryAfterSeconds) } },
    );
  }

  let rawBody: unknown;
  try {
    const text = await request.text();
    rawBody = text.trim() ? JSON.parse(text) : undefined;
  } catch {
    return NextResponse.json({ error: "Corpo JSON inválido." }, { status: 400 });
  }

  const parsed = syncBodySchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Parâmetros inválidos." },
      { status: 400 },
    );
  }

  try {
    const result = await syncUserEmails(user.id, {
      period: parsed.data?.period ?? "24h",
      forceFull: parsed.data?.forceFull ?? false,
    });
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    if (err instanceof GmailAccessRevokedError) {
      return NextResponse.json(
        { error: err.message, code: "GMAIL_REVOKED" },
        { status: 401 },
      );
    }
    console.error("[api/sync] Erro ao sincronizar:", err instanceof Error ? err.message : err);
    return NextResponse.json(
      { error: "Não foi possível sincronizar os e-mails agora. Tente novamente." },
      { status: 502 },
    );
  }
}
