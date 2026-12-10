// Sem "server-only": usado pelo proxy.ts e testável sem o runtime do Next.

const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/** Mesmo padrão de env.ts; o proxy lê process.env direto. */
export const DEFAULT_APP_URL = "http://localhost:3000";

export function appOrigin(appUrl: string | undefined): string {
  return new URL(appUrl || DEFAULT_APP_URL).origin;
}

function originOf(url: string): string | null {
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
}

/**
 * true quando uma requisição que altera estado não vem do próprio app.
 * Usa o cabeçalho Origin e, na falta dele, o Referer. Sem nenhum dos dois
 * (ou com Origin "null"), bloqueia: SameSite=Lax sozinho não cobre subdomínios
 * do mesmo site.
 */
export function isCrossOriginMutation(
  method: string,
  origin: string | null,
  referer: string | null,
  expectedOrigin: string,
): boolean {
  if (!MUTATING_METHODS.has(method.toUpperCase())) return false;
  const source = origin ?? (referer ? originOf(referer) : null);
  return source !== expectedOrigin;
}
