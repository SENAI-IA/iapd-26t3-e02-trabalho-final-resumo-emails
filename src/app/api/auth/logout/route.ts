import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { appUrl } from "@/lib/env";
import { getSession } from "@/lib/session";

export async function POST() {
  const session = await getSession();
  const userId = session.userId;

  // destroy() só apaga o cookie no navegador; subir a versão no banco
  // invalida também cópias do cookie que tenham vazado.
  if (userId) {
    await db.user
      .update({ where: { id: userId }, data: { sessionVersion: { increment: 1 } } })
      .catch((err: unknown) => {
        console.error("[auth/logout] Falha ao revogar sessão:", err instanceof Error ? err.message : err);
      });
  }

  session.destroy();
  return NextResponse.redirect(appUrl("/"), 303);
}
