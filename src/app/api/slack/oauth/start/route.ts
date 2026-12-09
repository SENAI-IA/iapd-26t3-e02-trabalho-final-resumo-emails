import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { getCurrentUser, getSession } from "@/lib/session";
import { buildSlackOAuthUrl, isSlackOAuthConfigured } from "@/lib/slack";

export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.redirect(new URL("/", request.url));
  }

  if (!isSlackOAuthConfigured()) {
    return NextResponse.redirect(new URL("/dashboard?slack=oauth_not_configured", request.url));
  }

  const state = randomBytes(24).toString("base64url");
  const session = await getSession();
  session.slackOauthState = state;
  await session.save();

  const url = buildSlackOAuthUrl(state);
  return NextResponse.redirect(url);
}
