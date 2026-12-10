import "server-only";
import cron, { type ScheduledTask } from "node-cron";
import { syncAllUsers, type SyncAllSummary } from "./sync";

export const DEFAULT_SYNC_CRON = "*/15 * * * *";

const globalForScheduler = globalThis as unknown as {
  __schedulerStarted?: boolean;
  __schedulerTask?: ScheduledTask;
};

export function resolveSyncCronExpression(
  rawExpression: string | undefined,
  validateFn: (expr: string) => boolean = cron.validate,
): string {
  const trimmed = rawExpression?.trim();
  if (trimmed && validateFn(trimmed)) {
    return trimmed;
  }
  if (trimmed) {
    console.warn(
      `[scheduler] Expressão SYNC_INTERVAL_CRON inválida ("${trimmed}"). Usando padrão "${DEFAULT_SYNC_CRON}".`,
    );
  }
  return DEFAULT_SYNC_CRON;
}

export type StartSchedulerOptions = {
  cronExpression?: string;
  runImmediate?: boolean;
  syncFn?: () => Promise<SyncAllSummary>;
  scheduleFn?: typeof cron.schedule;
  validateFn?: (expr: string) => boolean;
};

export type StartSchedulerResult = {
  started: boolean;
  alreadyRunning: boolean;
  expression: string;
};

/**
 * Inicia o agendador local `node-cron` (padrão: a cada 15 min) e dispara uma sincronização
 * inicial para recuperar e-mails chegados enquanto o servidor esteve desligado (seção 4.3).
 * Usa flag em `globalThis` para evitar agendamentos duplicados no HMR do `next dev`.
 */
export function startScheduler(options?: StartSchedulerOptions): StartSchedulerResult {
  const validateFn = options?.validateFn ?? cron.validate;
  const expression = resolveSyncCronExpression(
    options?.cronExpression ?? process.env.SYNC_INTERVAL_CRON,
    validateFn,
  );

  if (globalForScheduler.__schedulerStarted) {
    return { started: false, alreadyRunning: true, expression };
  }

  // Não inicia agendador durante fase de build ou quando explicitamente desativado
  if (
    process.env.NEXT_PHASE === "phase-production-build" ||
    process.env.DISABLE_SCHEDULER === "true"
  ) {
    return { started: false, alreadyRunning: false, expression };
  }

  const syncFn = options?.syncFn ?? syncAllUsers;
  const scheduleFn = options?.scheduleFn ?? cron.schedule;
  const runImmediate = options?.runImmediate ?? true;

  let cycleRunning = false;
  const runCycle = async (trigger: "startup" | "cron") => {
    if (cycleRunning) return;
    cycleRunning = true;
    try {
      const summary = await syncFn();
      if (summary.totalUsers > 0) {
        console.info(
          `[scheduler:${trigger}] Sincronizados ${summary.synced}/${summary.totalUsers} usuário(s), ${summary.totalNewEmails} novo(s) e-mail(s).`,
        );
      }
    } catch (err) {
      console.error(
        `[scheduler:${trigger}] Falha no ciclo de sincronização:`,
        err instanceof Error ? err.message : err,
      );
    } finally {
      cycleRunning = false;
    }
  };

  const task = scheduleFn(
    expression,
    () => {
      void runCycle("cron");
    },
    {
      name: "emailhub-auto-sync",
      noOverlap: true,
      unref: true,
    },
  );

  globalForScheduler.__schedulerStarted = true;
  globalForScheduler.__schedulerTask = task;

  if (runImmediate) {
    void runCycle("startup");
  }

  return { started: true, alreadyRunning: false, expression };
}

export function isSchedulerStarted(): boolean {
  return Boolean(globalForScheduler.__schedulerStarted);
}

/** Encerra o agendador atual (usado principalmente em testes). */
export async function stopScheduler(): Promise<void> {
  const task = globalForScheduler.__schedulerTask;
  globalForScheduler.__schedulerStarted = false;
  globalForScheduler.__schedulerTask = undefined;
  if (task) {
    await task.stop();
    await task.destroy();
  }
}
