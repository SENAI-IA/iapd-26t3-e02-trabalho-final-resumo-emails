import { NextResponse } from "next/server";
import { appUrl } from "@/lib/env";
import { getGoogleCredentials } from "@/lib/credentials";
import { encrypt } from "@/lib/crypto";
import { db } from "@/lib/db";
import { exchangeCodeForAccount, MissingGmailScopeError } from "@/lib/google-oauth";
import { getSession } from "@/lib/session";
import { syncUserEmails } from "@/lib/sync";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const oauthError = searchParams.get("error");
  const code = searchParams.get("code");
  const state = searchParams.get("state");

  const session = await getSession();
  const expectedState = session.oauthState;
  const codeVerifier = session.oauthCodeVerifier;

  // Limpa o estado temporário de OAuth em qualquer cenário
  session.oauthState = undefined;
  session.oauthCodeVerifier = undefined;
  await session.save();

  if (oauthError) {
    const codeParam = oauthError === "access_denied" ? "access_denied" : "oauth_error";
    return NextResponse.redirect(appUrl(`/?error=${codeParam}`));
  }

  if (!code || !state || !expectedState || state !== expectedState || !codeVerifier) {
    return NextResponse.redirect(appUrl("/?error=invalid_state"));
  }

  try {
    const creds = await getGoogleCredentials();
    const account = await exchangeCodeForAccount(creds, code, codeVerifier);

    const user = await db.user.upsert({
      where: { googleId: account.googleId },
      update: {
        email: account.email,
        name: account.name,
        picture: account.picture,
        gmailLinked: true,
        syncStatus: "OK",
      },
      create: {
        googleId: account.googleId,
        email: account.email,
        name: account.name,
        picture: account.picture,
        gmailLinked: true,
        syncStatus: "OK",
      },
    });

    const encryptedAccess = encrypt(account.accessToken);
    const encryptedRefresh = account.refreshToken ? encrypt(account.refreshToken) : undefined;

    await db.oAuthToken.upsert({
      where: { userId: user.id },
      update: {
        accessToken: encryptedAccess,
        ...(encryptedRefresh ? { refreshToken: encryptedRefresh } : {}),
        scope: account.scope,
        expiresAt: account.expiresAt,
      },
      create: {
        userId: user.id,
        accessToken: encryptedAccess,
        refreshToken: encryptedRefresh ?? null,
        scope: account.scope,
        expiresAt: account.expiresAt,
      },
    });

    session.userId = user.id;
    session.sessionVersion = user.sessionVersion;
    await session.save();

    // Dispara carga inicial imediatamente em segundo plano (seção 4.3)
    void syncUserEmails(user.id).catch((err) => {
      console.error(
        "[auth/callback] Falha na sincronização inicial:",
        err instanceof Error ? err.message : err,
      );
    });

    return NextResponse.redirect(appUrl("/dashboard"));
  } catch (err) {
    if (err instanceof MissingGmailScopeError) {
      return NextResponse.redirect(appUrl("/?error=gmail_scope_required"));
    }
    console.error("[auth/callback] Falha ao concluir OAuth:", err instanceof Error ? err.message : err);
    return NextResponse.redirect(appUrl("/?error=oauth_failed"));
  }
}
