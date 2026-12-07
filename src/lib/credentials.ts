import "server-only";
import { env } from "./env";

/**
 * Ponto \u00fanico de acesso \u00e0s credenciais externas (ver ESPECIFICACAO.md, se\u00e7\u00e3o 14.4).
 *
 * MVP: tudo vem do .env.local.
 * Futuro: buscar e descriptografar `UserGoogleCredential` / `UserApiKey` do usu\u00e1rio.
 * Nenhum outro m\u00f3dulo deve ler essas vari\u00e1veis de `process.env` diretamente.
 */

export type GoogleCredentials = {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
};

// `_userId` ser\u00e1 usado quando cada usu\u00e1rio tiver as pr\u00f3prias credenciais.
export async function getGoogleCredentials(userId?: string): Promise<GoogleCredentials> {
  void userId;
  const e = env();
  return {
    clientId: e.GOOGLE_CLIENT_ID,
    clientSecret: e.GOOGLE_CLIENT_SECRET,
    redirectUri: new URL("/api/auth/callback", e.APP_URL).toString(),
  };
}

export async function getGeminiKey(userId?: string): Promise<string | undefined> {
  void userId;
  return env().GEMINI_API_KEY || undefined;
}
