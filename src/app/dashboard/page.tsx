import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { EmailListClient } from "@/components/email-list-client";
import { listImportanceSlugs } from "@/lib/importance-slugs";
import { getCurrentUser } from "@/lib/session";
import { getSlackStatus } from "@/lib/slack";

const SLACK_NOTICES: Record<string, string> = {
  connected: "Slack conectado com sucesso via OAuth!",
  denied: "Autorização do Slack cancelada pelo usuário.",
  invalid_state: "Sessão OAuth do Slack inválida ou expirada. Tente novamente.",
  oauth_not_configured: "OAuth do Slack não está configurado no .env.local. Use um Incoming Webhook.",
  error: "Não foi possível concluir a conexão com o Slack. Tente novamente.",
};

function getInitials(name: string | null, email: string): string {
  const source = (name?.trim() || email.split("@")[0] || "U").trim();
  const parts = source.split(/[\s._-]+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

async function DashboardContent({
  searchParams,
}: {
  searchParams: Promise<{ slack?: string }>;
}) {
  await connection();
  const user = await getCurrentUser();
  if (!user) {
    redirect("/");
  }

  const [slackStatus, importanceSlugs, params] = await Promise.all([
    getSlackStatus(user.id),
    listImportanceSlugs(user.id),
    searchParams,
  ]);
  const slackNotice = params.slack ? SLACK_NOTICES[params.slack] ?? null : null;
  const initials = getInitials(user.name, user.email);
  const firstName = user.name?.trim().split(/\s+/)[0] ?? null;

  return (
    <div className="dashboard-bg flex min-h-screen flex-col">
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/80 backdrop-blur-md">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
          <Link href="/dashboard" className="flex items-center gap-3 group">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-slate-900 via-indigo-950 to-indigo-800 text-white shadow-sm ring-1 ring-indigo-500/20 transition group-hover:scale-[1.03]">
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.9"
                className="h-5 w-5"
                aria-hidden="true"
              >
                <rect x="3" y="5" width="18" height="14" rx="2.5" />
                <path d="m4.5 7 7.5 5.5L19.5 7" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </span>
            <div className="flex items-center gap-2">
              <span className="text-base font-semibold tracking-tight text-slate-900">
                EmailHub
              </span>
              <span className="hidden rounded-full border border-indigo-200/80 bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700 sm:inline-flex">
                AI Inbox
              </span>
            </div>
          </Link>

          <div className="flex items-center gap-3">
            <div className="hidden items-center gap-2.5 rounded-full border border-slate-200/90 bg-slate-50/80 py-1 pl-1.5 pr-3.5 sm:flex">
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-gradient-to-br from-indigo-600 to-sky-500 text-xs font-semibold text-white shadow-xs">
                {initials}
              </span>
              <div className="flex flex-col leading-tight">
                {user.name && (
                  <span className="max-w-[160px] truncate text-xs font-medium text-slate-900">
                    {user.name}
                  </span>
                )}
                <span className="max-w-[200px] truncate text-[11px] text-slate-500">
                  {user.email}
                </span>
              </div>
              <span
                title="Gmail conectado (somente leitura)"
                className="ml-1 h-2 w-2 rounded-full bg-emerald-500 ring-2 ring-emerald-500/20"
              />
            </div>

            <form action="/api/auth/logout" method="POST">
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 shadow-2xs transition hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900"
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.9"
                  className="h-3.5 w-3.5"
                  aria-hidden="true"
                >
                  <path
                    d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <polyline
                    points="16 17 21 12 16 7"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <line x1="21" y1="12" x2="9" y2="12" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                Sair
              </button>
            </form>
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col px-4 py-7 sm:px-6 sm:py-8">
        <EmailListClient
          initialSlackStatus={slackStatus}
          initialSlugs={importanceSlugs}
          initialLastSyncedAt={user.lastSyncedAt ? user.lastSyncedAt.toISOString() : null}
          initialSyncStatus={user.syncStatus}
          slackNotice={slackNotice}
          userFirstName={firstName}
          userEmail={user.email}
        />
      </main>
    </div>
  );
}

export default function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ slack?: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="dashboard-bg min-h-screen">
          <div className="h-16 border-b border-slate-200/80 bg-white/80" />
          <div className="mx-auto w-full max-w-6xl space-y-6 px-4 py-8 sm:px-6">
            <div className="flex items-center justify-between">
              <div className="space-y-2">
                <div className="h-7 w-52 animate-pulse rounded-lg bg-slate-200/80" />
                <div className="h-4 w-72 animate-pulse rounded bg-slate-200/60" />
              </div>
              <div className="h-10 w-64 animate-pulse rounded-xl bg-slate-200/80" />
            </div>
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="h-24 animate-pulse rounded-2xl bg-white/90 shadow-xs" />
              ))}
            </div>
            <div className="grid gap-5 lg:grid-cols-12">
              <div className="h-48 animate-pulse rounded-2xl bg-white/90 shadow-xs lg:col-span-7" />
              <div className="h-48 animate-pulse rounded-2xl bg-white/90 shadow-xs lg:col-span-5" />
            </div>
          </div>
        </div>
      }
    >
      <DashboardContent searchParams={searchParams} />
    </Suspense>
  );
}
