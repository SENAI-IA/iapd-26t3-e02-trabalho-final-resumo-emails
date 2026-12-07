import "server-only";
import { CodeChallengeMethod, OAuth2Client } from "google-auth-library";
import { getGoogleCredentials, type GoogleCredentials } from "./credentials";
import { decrypt, encrypt } from "./crypto";
import { db } from "./db";

export const GMAIL_READONLY_SCOPE = "https://www.googleapis.com/auth/gmail.readonly";

const OAUTH_SCOPES = ["openid", "email", "profile", GMAIL_READONLY_SCOPE];

export class GmailAccessRevokedError extends Error {
  constructor(message = "Acesso ao Gmail revogado ou expirado. Reconecte sua conta.") {
    super(message);
    this.name = "GmailAccessRevokedError";
  }
}

export class MissingGmailScopeError extends Error {
  constructor() {
    super("É necessário permitir a leitura do Gmail para usar o EmailHub.");
    this.name = "MissingGmailScopeError";
  }
}

export function createOAuthClient(creds: GoogleCredentials): OAuth2Client {
  return new OAuth2Client(creds.clientId, creds.clientSecret, creds.redirectUri);
}

export async function generatePkceAndAuthUrl(creds: GoogleCredentials, state: string) {
  const client = createOAuthClient(creds);
  const { codeVerifier, codeChallenge } = await client.generateCodeVerifierAsync();

  const url = client.generateAuthUrl({
    access_type: "offline",
    prompt: "consent",
    scope: OAUTH_SCOPES,
    state,
    code_challenge: codeChallenge,
    code_challenge_method: CodeChallengeMethod.S256,
  });

  return { url, codeVerifier };
}

export type ExchangedGoogleAccount = {
  googleId: string;
  email: string;
  name: string | null;
  picture: string | null;
  accessToken: string;
  refreshToken: string | null;
  scope: string;
  expiresAt: Date;
};

export async function exchangeCodeForAccount(
  creds: GoogleCredentials,
  code: string,
  codeVerifier: string,
): Promise<ExchangedGoogleAccount> {
  const client = createOAuthClient(creds);
  const { tokens } = await client.getToken({ code, codeVerifier });

  const grantedScopes = (tokens.scope ?? "").split(/\s+/).filter(Boolean);
  if (!grantedScopes.includes(GMAIL_READONLY_SCOPE)) {
    throw new MissingGmailScopeError();
  }

  if (!tokens.access_token || !tokens.id_token) {
    throw new Error("Resposta OAuth incompleta do Google (access_token ou id_token ausente).");
  }

  const ticket = await client.verifyIdToken({
    idToken: tokens.id_token,
    audience: creds.clientId,
  });
  const payload = ticket.getPayload();

  if (!payload?.sub || !payload.email) {
    throw new Error("Não foi possível identificar a conta Google a partir do id_token.");
  }

  const expiresAt = tokens.expiry_date
    ? new Date(tokens.expiry_date)
    : new Date(Date.now() + 3600 * 1000);

  return {
    googleId: payload.sub,
    email: payload.email,
    name: payload.name ?? null,
    picture: payload.picture ?? null,
    accessToken: tokens.access_token,
    refreshToken: tokens.refresh_token ?? null,
    scope: grantedScopes.join(" "),
    expiresAt,
  };
}

/**
 * Monta um OAuth2Client autenticado para o usuário e atualiza os tokens no banco
 * caso ocorra renovação automática.
 */
export async function getAuthorizedOAuthClient(userId: string): Promise<OAuth2Client> {
  const record = await db.oAuthToken.findUnique({ where: { userId } });
  if (!record) {
    throw new GmailAccessRevokedError();
  }

  const creds = await getGoogleCredentials(userId);
  const client = createOAuthClient(creds);

  const accessToken = decrypt(record.accessToken);
  const refreshToken = record.refreshToken ? decrypt(record.refreshToken) : undefined;

  client.setCredentials({
    access_token: accessToken,
    refresh_token: refreshToken,
    expiry_date: record.expiresAt.getTime(),
  });

  client.on("tokens", (newTokens) => {
    void (async () => {
      try {
        await db.oAuthToken.update({
          where: { userId },
          data: {
            ...(newTokens.access_token ? { accessToken: encrypt(newTokens.access_token) } : {}),
            ...(newTokens.refresh_token ? { refreshToken: encrypt(newTokens.refresh_token) } : {}),
            ...(newTokens.expiry_date ? { expiresAt: new Date(newTokens.expiry_date) } : {}),
          },
        });
      } catch {
        // Evita unhandled rejection caso o usuário tenha sido removido durante o refresh
      }
    })();
  });

  // Força verificação/renovação prévia se estiver expirado ou a menos de 2 min de expirar
  if (record.expiresAt.getTime() <= Date.now() + 2 * 60 * 1000) {
    try {
      await client.getAccessToken();
    } catch (err) {
      if (isInvalidGrantError(err)) {
        await markUserUnlinked(userId);
        throw new GmailAccessRevokedError();
      }
      throw err;
    }
  }

  return client;
}

export async function markUserUnlinked(userId: string) {
  await db.user.update({
    where: { id: userId },
    data: { gmailLinked: false, syncStatus: "DESVINCULADO" },
  });
}

export function isInvalidGrantError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const anyErr = err as { message?: string; response?: { data?: { error?: string } } };
  return (
    anyErr.response?.data?.error === "invalid_grant" ||
    Boolean(anyErr.message?.includes("invalid_grant"))
  );
}
