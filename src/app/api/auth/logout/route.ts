import { NextResponse } from "next/server";
import { appUrl } from "@/lib/env";
import { getSession, revokeUserSession } from "@/lib/session";

export async function POST() {
  const session = await getSession();
  const userId = session.userId;
  const sessionVersion = session.sessionVersion;

  // destroy() só apaga o cookie no navegador; subir a versão no banco
  // invalida também cópias do cookie que tenham vazado.
  if (userId) {
    await revokeUserSession(userId, sessionVersion).catch((err: unknown) => {
      console.error("[auth/logout] Falha ao revogar sessão:", err instanceof Error ? err.message : err);
    });
  }

  session.destroy();
  return NextResponse.redirect(appUrl("/"), 303);
}
