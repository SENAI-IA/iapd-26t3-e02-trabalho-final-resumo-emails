import "server-only";
import { z } from "zod";
import { appOrigin } from "./request-security";

const schema = z.object({
  GOOGLE_CLIENT_ID: z.string().min(1, "Defina GOOGLE_CLIENT_ID no .env.local"),
  GOOGLE_CLIENT_SECRET: z.string().min(1, "Defina GOOGLE_CLIENT_SECRET no .env.local"),
  APP_URL: z.url().default("http://localhost:3000"),
  SESSION_SECRET: z.string().min(32, "SESSION_SECRET precisa ter ao menos 32 caracteres"),
  TOKEN_ENCRYPTION_KEY: z
    .string()
    .refine((v) => Buffer.from(v, "base64").length === 32, "TOKEN_ENCRYPTION_KEY deve ter 32 bytes em base64"),
  GEMINI_API_KEY: z.string().optional(),
  SLACK_CLIENT_ID: z.string().optional(),
  SLACK_CLIENT_SECRET: z.string().optional(),
  DATABASE_URL: z.string().default("file:./prisma/dev.db"),
  SYNC_INTERVAL_CRON: z.string().default("*/15 * * * *"),
});

export type Env = z.infer<typeof schema>;

let cached: Env | undefined;

export function parseEnv(raw: Record<string, string | undefined>): Env {
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `- ${i.path.join(".")}: ${i.message}`).join("\n");
    throw new Error(`Configura\u00e7\u00e3o inv\u00e1lida no .env.local:\n${issues}`);
  }
  return parsed.data;
}

/** L\u00ea e valida as vari\u00e1veis de ambiente (lazy, para n\u00e3o quebrar o build). */
export function env(): Env {
  if (!cached) {
    cached = parseEnv(process.env);
  }
  return cached;
}

/**
 * URL absoluta dentro do app, sempre a partir de APP_URL. Redirecionamentos não
 * usam request.url: atrás de um proxy reverso o Host pode vir forjado.
 * Não passa por env() para continuar funcionando em fluxos de erro de configuração
 * (ex.: /api/auth/login -> /?error=config) quando outras chaves ainda faltam.
 */
export function appUrl(path: string): URL {
  return new URL(path, appOrigin(process.env.APP_URL));
}

/** Limpa o cache interno (uso exclusivo em testes). */
export function resetEnvCache() {
  cached = undefined;
}
