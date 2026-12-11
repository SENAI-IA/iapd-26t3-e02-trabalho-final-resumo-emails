import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import type { InboxPeriod } from "@/lib/gmail";
import { getSession, isSessionVersionCurrent } from "@/lib/session";
import { isUserSyncInProgress, periodStartDate } from "@/lib/sync";

const periodSchema = z.enum(["24h", "3d", "7d"]).default("24h");

export type DigestStatusResponse = {
  lastSyncedAt: string | null;
  syncStatus: string;
  gmailLinked: boolean;
  latestEmailAt: string | null;
  totalInPeriod: number;
  newEmailsCount: number;
  unnotifiedHighIds: string[];
};

export async function GET(request: Request) {
  let userId: string | undefined;
  let sessionVersion: number | undefined;
  try {
    const session = await getSession();
    userId = session.userId;
    sessionVersion = session.sessionVersion;
  } catch {
    return NextResponse.json(
      { error: "Sessão inválida ou expirada.", code: "UNAUTHENTICATED" },
      { status: 401 },
    );
  }

  if (!userId) {
    return NextResponse.json(
      { error: "Sessão inválida ou Gmail não vinculado.", code: "UNAUTHENTICATED" },
      { status: 401 },
    );
  }

  const user = await db.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      gmailLinked: true,
      lastSyncedAt: true,
      syncStatus: true,
      sessionVersion: true,
      token: { select: { userId: true } },
    },
  });

  if (!user || !isSessionVersionCurrent(sessionVersion, user.sessionVersion)) {
    return NextResponse.json(
      { error: "Sessão inválida ou Gmail não vinculado.", code: "UNAUTHENTICATED" },
      { status: 401 },
    );
  }

  if (!user.gmailLinked || !user.token) {
    return NextResponse.json(
      {
        error: "Acesso ao Gmail revogado ou expirado. Reconecte sua conta.",
        code: "GMAIL_REVOKED",
        syncStatus: user.syncStatus,
        gmailLinked: false,
      },
      { status: 401 },
    );
  }

  const { searchParams } = new URL(request.url);
  const parsedPeriod = periodSchema.safeParse(searchParams.get("period") ?? undefined);
  const period: InboxPeriod = parsedPeriod.success ? parsedPeriod.data : "24h";

  const sinceRaw = searchParams.get("since");
  const sinceMs = sinceRaw ? Date.parse(sinceRaw) : Number.NaN;
  const sinceDate = Number.isNaN(sinceMs) ? null : new Date(sinceMs);

  const now = new Date();
  const periodStart = periodStartDate(period, now);

  const [totalInPeriod, latestEmail, newEmailsCount, unnotifiedHigh] = await Promise.all([
    db.emailSummary.count({
      where: {
        userId: user.id,
        receivedAt: { gte: periodStart },
        expiresAt: { gt: now },
      },
    }),
    db.emailSummary.findFirst({
      where: {
        userId: user.id,
        receivedAt: { gte: periodStart },
        expiresAt: { gt: now },
      },
      orderBy: { receivedAt: "desc" },
      select: { receivedAt: true },
    }),
    sinceDate
      ? db.emailSummary.count({
          where: {
            userId: user.id,
            createdAt: { gt: sinceDate },
            receivedAt: { gte: periodStart },
            expiresAt: { gt: now },
          },
        })
      : Promise.resolve(0),
    db.emailSummary.findMany({
      where: {
        userId: user.id,
        importance: "ALTA",
        notifiedAt: null,
        receivedAt: { gte: periodStart },
        expiresAt: { gt: now },
      },
      orderBy: { receivedAt: "desc" },
      take: 20,
      select: { gmailMessageId: true },
    }),
  ]);

  const syncStatus = isUserSyncInProgress(user.id) ? "SINCRONIZANDO" : user.syncStatus;

  const payload: DigestStatusResponse = {
    lastSyncedAt: user.lastSyncedAt ? user.lastSyncedAt.toISOString() : null,
    syncStatus,
    gmailLinked: user.gmailLinked,
    latestEmailAt: latestEmail ? latestEmail.receivedAt.toISOString() : null,
    totalInPeriod,
    newEmailsCount,
    unnotifiedHighIds: unnotifiedHigh.map((row) => row.gmailMessageId),
  };

  return NextResponse.json(payload, {
    headers: { "Cache-Control": "no-store" },
  });
}
