import { NextResponse } from "next/server";
import { z } from "zod";
import { listInboxMessages, type InboxPeriod } from "@/lib/gmail";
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

  try {
    const emails = await listInboxMessages(user.id, period);
    return NextResponse.json({
      period,
      total: emails.length,
      fetchedAt: new Date().toISOString(),
      emails,
    });
  } catch (err) {
    if (err instanceof GmailAccessRevokedError) {
      return NextResponse.json(
        { error: err.message, code: "GMAIL_REVOKED" },
        { status: 401 },
      );
    }
    console.error("[api/emails] Erro ao listar e-mails:", err instanceof Error ? err.message : err);
    return NextResponse.json(
      { error: "Não foi possível carregar os e-mails do Gmail. Tente novamente." },
      { status: 502 },
    );
  }
}
