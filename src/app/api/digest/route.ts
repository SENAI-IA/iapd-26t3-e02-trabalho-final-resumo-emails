import { NextResponse } from "next/server";
import { z } from "zod";
import { getDigestForUser } from "@/lib/digest";
import type { InboxPeriod } from "@/lib/gmail";
import { GmailAccessRevokedError } from "@/lib/google-oauth";
import { getCurrentUser } from "@/lib/session";

const periodSchema = z.enum(["24h", "3d", "7d"]).default("24h");

export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json(
      { error: "Sessão inválida ou Gmail não vinculado.", code: "UNAUTHENTICATED" },
      { status: 401 },
    );
  }

  const { searchParams } = new URL(request.url);
  const parsed = periodSchema.safeParse(searchParams.get("period") ?? undefined);
  const period: InboxPeriod = parsed.success ? parsed.data : "24h";
  const forceReclassify = searchParams.get("reclassify") === "true";

  try {
    const digest = await getDigestForUser(user.id, period, { forceReclassify });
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
