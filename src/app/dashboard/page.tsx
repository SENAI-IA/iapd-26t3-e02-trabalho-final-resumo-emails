import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { EmailListClient } from "@/components/email-list-client";
import { getCurrentUser } from "@/lib/session";

async function DashboardContent() {
  await connection();
  const user = await getCurrentUser();
  if (!user) {
    redirect("/");
  }

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col px-6 py-8">
      <header className="flex flex-col gap-4 border-b border-zinc-200 pb-6 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-900">EmailHub</h1>
          <p className="mt-1 text-sm text-zinc-600">
            Conta vinculada: <span className="font-medium text-zinc-900">{user.email}</span>
          </p>
        </div>

        <form action="/api/auth/logout" method="POST">
          <button
            type="submit"
            className="rounded-lg border border-zinc-300 bg-white px-4 py-2 text-sm font-medium text-zinc-700 transition hover:bg-zinc-100"
          >
            Sair
          </button>
        </form>
      </header>

      <section className="mt-6 flex-1">
        <EmailListClient />
      </section>
    </div>
  );
}

export default function DashboardPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto w-full max-w-5xl px-6 py-8">
          <div className="h-8 w-40 animate-pulse rounded bg-zinc-200" />
          <div className="mt-6 space-y-3">
            <div className="h-20 animate-pulse rounded-xl bg-zinc-200" />
            <div className="h-20 animate-pulse rounded-xl bg-zinc-200" />
            <div className="h-20 animate-pulse rounded-xl bg-zinc-200" />
          </div>
        </div>
      }
    >
      <DashboardContent />
    </Suspense>
  );
}
