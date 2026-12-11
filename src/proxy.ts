import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { unsealData } from "iron-session";
import { appOrigin, isCrossOriginMutation } from "@/lib/request-security";
import { SESSION_COOKIE_NAME, type SessionData } from "@/lib/session";

async function hasValidSessionCookie(request: NextRequest): Promise<boolean> {
  const cookie = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const secret = process.env.SESSION_SECRET;
  if (!cookie || !secret || secret.length < 32) return false;

  try {
    const data = await unsealData<SessionData>(cookie, { password: secret });
    return Boolean(data.userId);
  } catch {
    return false;
  }
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const origin = appOrigin(process.env.APP_URL);

  // CSRF: vale também para /api/auth/logout, por isso vem antes da exceção abaixo
  if (
    pathname.startsWith("/api/") &&
    isCrossOriginMutation(
      request.method,
      request.headers.get("origin"),
      request.headers.get("referer"),
      origin,
    )
  ) {
    return NextResponse.json({ error: "Origem da requisição não permitida." }, { status: 403 });
  }

  if (pathname.startsWith("/api/auth/")) {
    return NextResponse.next();
  }

  const authenticated = await hasValidSessionCookie(request);
  if (!authenticated) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json(
        { error: "Autenticação necessária. Vincule sua conta Gmail." },
        { status: 401 },
      );
    }
    // Base fixa (APP_URL), nunca o Host da requisição
    return NextResponse.redirect(new URL("/", origin));
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/dashboard/:path*", "/settings/:path*", "/api/:path*"],
};
