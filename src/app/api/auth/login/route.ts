import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { appUrl } from "@/lib/env";
import { getGoogleCredentials } from "@/lib/credentials";
import { generatePkceAndAuthUrl } from "@/lib/google-oauth";
import { getSession } from "@/lib/session";

export async function GET() {
  try {
    const creds = await getGoogleCredentials();
    const state = randomBytes(24).toString("base64url");
    const { url, codeVerifier } = await generatePkceAndAuthUrl(creds, state);

    const session = await getSession();
    session.oauthState = state;
    session.oauthCodeVerifier = codeVerifier;
    await session.save();

    return NextResponse.redirect(url);
  } catch (err) {
    console.error("[auth/login] Falha ao iniciar OAuth:", err instanceof Error ? err.message : err);
    return NextResponse.redirect(appUrl("/?error=config"));
  }
}
