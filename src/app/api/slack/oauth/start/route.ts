import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { appUrl } from "@/lib/env";
import { getCurrentUser, getSession } from "@/lib/session";
import { buildSlackOAuthUrl, isSlackOAuthConfigured } from "@/lib/slack";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.redirect(appUrl("/"));
  }

  if (!isSlackOAuthConfigured()) {
    return NextResponse.redirect(appUrl("/dashboard?slack=oauth_not_configured"));
  }

  const state = randomBytes(24).toString("base64url");
  const session = await getSession();
  session.slackOauthState = state;
  await session.save();

  const url = buildSlackOAuthUrl(state);
  return NextResponse.redirect(url);
}
