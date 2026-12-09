import { NextResponse } from "next/server";
import { getCurrentUser, getSession } from "@/lib/session";
import {
  exchangeSlackOAuthCode,
  postToSlackWebhook,
  saveSlackIntegration,
} from "@/lib/slack";
import { buildSlackTestMessage } from "@/lib/slack-blocks";

export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.redirect(new URL("/", request.url));
  }

  const { searchParams } = new URL(request.url);
  const oauthError = searchParams.get("error");
  const code = searchParams.get("code");
  const state = searchParams.get("state");

  const session = await getSession();
  const expectedState = session.slackOauthState;
  session.slackOauthState = undefined;
  await session.save();

  if (oauthError) {
    return NextResponse.redirect(new URL("/dashboard?slack=denied", request.url));
  }

  if (!code || !state || !expectedState || state !== expectedState) {
    return NextResponse.redirect(new URL("/dashboard?slack=invalid_state", request.url));
  }

  try {
    const result = await exchangeSlackOAuthCode(code);
    await saveSlackIntegration({
      userId: user.id,
      webhookUrl: result.webhookUrl,
      teamName: result.teamName,
      channelName: result.channelName,
      mode: "OAUTH",
    });

    // Envia mensagem de boas-vindas (best-effort)
    try {
      await postToSlackWebhook(result.webhookUrl, buildSlackTestMessage(user.email));
    } catch (err) {
      console.warn(
        "[api/slack/oauth/callback] Falha ao enviar mensagem de boas-vindas:",
        err instanceof Error ? err.message : err,
      );
    }

    return NextResponse.redirect(new URL("/dashboard?slack=connected", request.url));
  } catch (err) {
    console.error(
      "[api/slack/oauth/callback] Falha no OAuth do Slack:",
      err instanceof Error ? err.message : err,
    );
    return NextResponse.redirect(new URL("/dashboard?slack=error", request.url));
  }
}
