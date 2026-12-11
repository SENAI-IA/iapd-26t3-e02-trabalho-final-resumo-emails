import "server-only";
import { cookies } from "next/headers";
import { getIronSession, type SessionOptions } from "iron-session";
import { env } from "./env";
import { db } from "./db";

export const SESSION_COOKIE_NAME = "emailhub_session";

/** 24 h. O padrão do iron-session (14 dias) deixava um cookie vazado valer por semanas. */
export const SESSION_TTL_SECONDS = 60 * 60 * 24;

export type SessionData = {
  userId?: string;
  /** Cópia de User.sessionVersion no login; se o banco avançar (logout), a sessão cai. */
  sessionVersion?: number;
  oauthState?: string;
  oauthCodeVerifier?: string;
  slackOauthState?: string;
};

export function getSessionOptions(): SessionOptions {
  return {
    cookieName: SESSION_COOKIE_NAME,
    password: env().SESSION_SECRET,
    ttl: SESSION_TTL_SECONDS,
    cookieOptions: {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
    },
  };
}

export async function getSession() {
  const cookieStore = await cookies();
  return getIronSession<SessionData>(cookieStore, getSessionOptions());
}

export type CurrentUser = {
  id: string;
  email: string;
  name: string | null;
  picture: string | null;
  gmailLinked: boolean;
  lastSyncedAt: Date | null;
  syncStatus: string;
};

/** A sessão só vale se foi emitida depois do último logout (mesma versão do banco). */
export function isSessionVersionCurrent(
  sessionVersion: number | undefined,
  userVersion: number,
): boolean {
  return sessionVersion === userVersion;
}

export type RevokeSessionDeps = {
  updateMany: (args: {
    where: { id: string; sessionVersion: number };
    data: { sessionVersion: { increment: number } };
  }) => Promise<{ count: number }>;
};

/**
 * Incrementa `User.sessionVersion` para invalidar cópias do cookie após logout.
 * Filtra pela versão do cookie atual para impedir que um cookie já revogado
 * derrube uma sessão mais recente do usuário.
 */
export async function revokeUserSession(
  userId: string,
  sessionVersion: number | undefined,
  deps: RevokeSessionDeps = { updateMany: (args) => db.user.updateMany(args) },
): Promise<void> {
  if (typeof sessionVersion !== "number") return;
  await deps.updateMany({
    where: { id: userId, sessionVersion },
    data: { sessionVersion: { increment: 1 } },
  });
}

/**
 * Retorna o usuário autenticado com Gmail vinculado, ou null.
 * Sempre valida no banco para garantir que o acesso não foi revogado.
 */
export async function getCurrentUser(): Promise<CurrentUser | null> {
  let userId: string | undefined;
  let sessionVersion: number | undefined;
  try {
    const session = await getSession();
    userId = session.userId;
    sessionVersion = session.sessionVersion;
  } catch {
    return null;
  }
  if (!userId) return null;

  const user = await db.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      email: true,
      name: true,
      picture: true,
      gmailLinked: true,
      lastSyncedAt: true,
      syncStatus: true,
      sessionVersion: true,
      token: { select: { userId: true } },
    },
  });

  if (!user || !isSessionVersionCurrent(sessionVersion, user.sessionVersion)) {
    return null;
  }

  if (!user.gmailLinked || !user.token) {
    return null;
  }

  return {
    id: user.id,
    email: user.email,
    name: user.name,
    picture: user.picture,
    gmailLinked: user.gmailLinked,
    lastSyncedAt: user.lastSyncedAt,
    syncStatus: user.syncStatus,
  };
}
