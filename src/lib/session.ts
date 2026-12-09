import "server-only";
import { cookies } from "next/headers";
import { getIronSession, type SessionOptions } from "iron-session";
import { env } from "./env";
import { db } from "./db";

export const SESSION_COOKIE_NAME = "emailhub_session";

export type SessionData = {
  userId?: string;
  oauthState?: string;
  oauthCodeVerifier?: string;
  slackOauthState?: string;
};

export function getSessionOptions(): SessionOptions {
  return {
    cookieName: SESSION_COOKIE_NAME,
    password: env().SESSION_SECRET,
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

/**
 * Retorna o usuário autenticado com Gmail vinculado, ou null.
 * Sempre valida no banco para garantir que o acesso não foi revogado.
 */
export async function getCurrentUser(): Promise<CurrentUser | null> {
  let userId: string | undefined;
  try {
    const session = await getSession();
    userId = session.userId;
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
      token: { select: { userId: true } },
    },
  });

  if (!user || !user.gmailLinked || !user.token) {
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
