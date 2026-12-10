import { NextResponse } from "next/server";
import { z } from "zod";
import { getDigestForUser } from "@/lib/digest";
import type { InboxPeriod } from "@/lib/gmail";
import { GmailAccessRevokedError } from "@/lib/google-oauth";
import { checkRateLimit } from "@/lib/rate-limit";
import { getCurrentUser } from "@/lib/session";

const periodSchema = z.enum(["24h", "3d", "7d"]).default("24h");

const reclassifyBodySchema = z
  .object({
    period: z.enum(["24h", "3d", "7d"]).optional(),
    reclassify: z.boolean().optional(),
  })
  .optional();

export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json(
      { error: "Sessão inválida ou Gmail não vinculado.", code: "UNAUTHENTICATED" },
      { status: 401 },
    );
  }

  const { searchParams } = new URL(request.url);
  if (searchParams.has("reclassify")) {
    return NextResponse.json(
      {
        error: "A reclassificação de e-mails deve ser solicitada via método POST em /api/digest.",
        code: "METHOD_NOT_ALLOWED",
      },
      { status: 405, headers: { Allow: "POST" } },
    );
  }

  const rateLimit = checkRateLimit("digestRead", user.id);
  if (!rateLimit.allowed) {
    return NextResponse.json(
      {
        error: `Muitas requisições em sequência. Aguarde ${rateLimit.retryAfterSeconds}s e tente novamente.`,
        code: "RATE_LIMITED",
        retryAfterSeconds: rateLimit.retryAfterSeconds,
      },
      { status: 429, headers: { "Retry-After": String(rateLimit.retryAfterSeconds) } },
    );
  }

  const parsed = periodSchema.safeParse(searchParams.get("period") ?? undefined);
  const period: InboxPeriod = parsed.success ? parsed.data : "24h";

  try {
    const digest = await getDigestForUser(user.id, period, { forceReclassify: false });
    return NextResponse.json(digest);
  } catch (err) {
    if (err instanceof GmailAccessRevokedError) {
      return NextResponse.json(
        { error: err.message, code: "GMAIL_REVOKED" },
        { status: 401 },
      );
    }
    console.error("[api/digest] Erro ao gerar digest:", err instanceof Error ? err.message : err);
    return NextResponse.json(
      { error: "Não foi possível gerar o resumo dos e-mails. Tente novamente." },
      { status: 502 },
    );
  }
}

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json(
      { error: "Sessão inválida ou Gmail não vinculado.", code: "UNAUTHENTICATED" },
      { status: 401 },
    );
  }

  let rawBody: unknown;
  try {
    const text = await request.text();
    rawBody = text.trim() ? JSON.parse(text) : undefined;
  } catch {
    return NextResponse.json({ error: "Corpo JSON inválido." }, { status: 400 });
  }

  const parsed = reclassifyBodySchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Parâmetros inválidos." },
      { status: 400 },
    );
  }

  const rateLimit = checkRateLimit("digestReclassify", user.id);
  if (!rateLimit.allowed) {
    return NextResponse.json(
      {
        error: `Aguarde ${rateLimit.retryAfterSeconds}s antes de reclassificar os e-mails novamente.`,
        code: "RATE_LIMITED",
        retryAfterSeconds: rateLimit.retryAfterSeconds,
      },
      { status: 429, headers: { "Retry-After": String(rateLimit.retryAfterSeconds) } },
    );
  }

  const period: InboxPeriod = parsed.data?.period ?? "24h";

  try {
    const digest = await getDigestForUser(user.id, period, { forceReclassify: true });
    return NextResponse.json(digest);
  } catch (err) {
    if (err instanceof GmailAccessRevokedError) {
      return NextResponse.json(
        { error: err.message, code: "GMAIL_REVOKED" },
        { status: 401 },
      );
    }
    console.error(
      "[api/digest] Erro ao reclassificar digest:",
      err instanceof Error ? err.message : err,
    );
    return NextResponse.json(
      { error: "Não foi possível reclassificar os e-mails. Tente novamente." },
      { status: 502 },
    );
  }
}
