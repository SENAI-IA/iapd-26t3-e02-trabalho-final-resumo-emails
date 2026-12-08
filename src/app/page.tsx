import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { getCurrentUser } from "@/lib/session";

const ERROR_MESSAGES: Record<string, string> = {
  config:
    "Credenciais do Google não configuradas. Preencha GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, SESSION_SECRET e TOKEN_ENCRYPTION_KEY no arquivo .env.local.",
  access_denied: "Acesso cancelado na tela do Google. Para entrar, autorize a leitura do Gmail.",
  gmail_scope_required:
    "É necessário marcar a permissão de leitura do Gmail (gmail.readonly) para usar o EmailHub.",
  invalid_state: "Sessão de login expirada ou inválida. Tente vincular novamente.",
  oauth_error: "O Google retornou um erro durante a autenticação. Tente novamente.",
  oauth_failed:
    "Não foi possível concluir o login com o Google. Verifique as credenciais e a URI de redirecionamento.",
};

async function AuthStatusBanner({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  await connection();
  const [{ error }, user] = await Promise.all([searchParams, getCurrentUser()]);

  return (
    <div className="space-y-4">
      {error && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          {ERROR_MESSAGES[error] ?? "Ocorreu um erro ao autenticar. Tente novamente."}
        </div>
      )}

      {user ? (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <Link
            href="/dashboard"
            className="inline-flex items-center justify-center rounded-lg bg-zinc-900 px-5 py-3 text-sm font-medium text-white transition hover:bg-zinc-800"
          >
            Abrir painel ({user.email})
          </Link>
          <form action="/api/auth/logout" method="POST">
            <button
              type="submit"
              className="inline-flex items-center justify-center rounded-lg border border-zinc-300 bg-white px-4 py-3 text-sm font-medium text-zinc-700 transition hover:bg-zinc-100"
            >
              Sair
            </button>
          </form>
        </div>
      ) : (
        <a
          href="/api/auth/login"
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-zinc-900 px-6 py-3 text-sm font-medium text-white transition hover:bg-zinc-800"
        >
          Vincular minha conta Gmail
        </a>
      )}
    </div>
  );
}

export default function HomePage({ searchParams }: PageProps<"/">) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center px-6 py-16">
      <div className="rounded-2xl border border-zinc-200 bg-white p-8 shadow-sm sm:p-10">
        <span className="inline-block rounded-full bg-zinc-100 px-3 py-1 text-xs font-medium text-zinc-700">
          EmailHub · Execução local
        </span>

        <h1 className="mt-4 text-3xl font-semibold tracking-tight text-zinc-900 sm:text-4xl">
          Veja em minutos o que realmente importa no seu Gmail.
        </h1>

        <p className="mt-4 text-base leading-relaxed text-zinc-600">
          Conecte sua conta Google para ler sua caixa de entrada e destacar pedidos diretos,
          prazos e ações pendentes — sem perder tempo filtrando newsletters e notificações.
        </p>

        <div className="mt-8">
          <Suspense
            fallback={
              <div className="h-11 w-56 animate-pulse rounded-lg bg-zinc-200" />
            }
          >
            <AuthStatusBanner searchParams={searchParams} />
          </Suspense>
        </div>

        <div className="mt-8 grid gap-4 border-t border-zinc-100 pt-6 text-sm text-zinc-600 sm:grid-cols-3">
          <div>
            <p className="font-medium text-zinc-900">Somente leitura</p>
            <p className="mt-1">
              Usa apenas o escopo <code className="text-xs">gmail.readonly</code>. Nunca envia,
              altera ou apaga seus e-mails.
            </p>
          </div>
          <div>
            <p className="font-medium text-zinc-900">Acesso restrito</p>
            <p className="mt-1">
              Somente quem vincula a própria conta Gmail acessa o painel e vê apenas os próprios
              dados.
            </p>
          </div>
          <div>
            <p className="font-medium text-zinc-900">Dados locais</p>
            <p className="mt-1">
              Tokens ficam criptografados no servidor local e nunca são expostos ao navegador.
            </p>
          </div>
        </div>
      </div>
    </main>
  );
}
