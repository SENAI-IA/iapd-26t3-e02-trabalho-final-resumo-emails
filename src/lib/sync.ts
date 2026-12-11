import "server-only";
import { getGeminiKey } from "./credentials";
import { db } from "./db";
import { classifyEmailsBatch, generateOverview, type OverviewEmailInput } from "./gemini";
import {
  fetchParsedMessagesByIds,
  getInboxProfileHistoryId,
  listInboxMessageIds,
  listInboxMessageIdsSinceHistory,
  type InboxPeriod,
  type IncrementalHistoryResult,
} from "./gmail";
import { GmailAccessRevokedError } from "./google-oauth";
import { listImportanceSlugs } from "./importance-slugs";
import type { ParsedEmail } from "./parser";
import { redactSensitiveData } from "./redact";
import { applyPreTriageRules, type Category, type Importance } from "./rules";
import type { ImportanceSlugRule } from "./slug-utils";

export const CACHE_TTL_DAYS = 7;
export const MAX_SYNC_EMAILS = 50;
export const PENDING_AI_REASON = "Aguardando resumo por IA.";

export function isPendingAiSummary(row: {
  source: string | null;
  reason: string | null;
}): boolean {
  return row.source !== "LLM" && row.reason === PENDING_AI_REASON;
}

export type SyncMode = "INCREMENTAL" | "INITIAL" | "FALLBACK_INITIAL";

export type SyncUserResult = {
  userId: string;
  mode: SyncMode;
  syncedAt: string;
  syncStatus: "OK" | "DESVINCULADO" | "ERRO";
  newEmailsCount: number;
  newImportantCount: number;
  overviewRegenerated: boolean;
  aiWarning?: string;
};

export type EmailToPersist = {
  email: ParsedEmail;
  importance: Importance;
  category: Category;
  summary: string;
  reason: string;
  actions: string[];
  deadlines: string[];
  source: "REGRA" | "LLM";
};

export type SyncUserRecord = {
  id: string;
  gmailLinked: boolean;
  lastHistoryId: string | null;
  hasToken: boolean;
};

export type StoredImportantEmail = {
  from: string;
  subject: string;
  importance: Importance;
  summary: string;
  actions: string[];
  deadlines: string[];
};

export type SyncDeps = {
  now: () => Date;
  getUser: (userId: string) => Promise<SyncUserRecord | null>;
  listLinkedUserIds: () => Promise<string[]>;
  updateUserSyncState: (
    userId: string,
    data: {
      syncStatus: string;
      lastSyncedAt?: Date;
      lastHistoryId?: string | null;
      gmailLinked?: boolean;
    },
  ) => Promise<void>;
  deleteExpiredSummaries: (userId: string, before: Date) => Promise<void>;
  findExistingMessageIds: (userId: string, messageIds: string[]) => Promise<string[]>;
  findPendingAiMessageIds: (userId: string, since: Date) => Promise<string[]>;
  getSenderRules: (userId: string) => Promise<{ senderEmail: string; type: string }[]>;
  getImportanceSlugs: (userId: string) => Promise<ImportanceSlugRule[]>;
  getGeminiKey: (userId: string) => Promise<string | undefined>;
  listInboxMessageIdsSinceHistory: (
    userId: string,
    startHistoryId: string,
    maxResults: number,
  ) => Promise<IncrementalHistoryResult>;
  listInboxMessageIds: (
    userId: string,
    period: InboxPeriod,
    maxResults: number,
  ) => Promise<string[]>;
  getInboxProfileHistoryId: (userId: string) => Promise<string | null>;
  fetchParsedMessagesByIds: (userId: string, ids: string[]) => Promise<ParsedEmail[]>;
  classifyEmailsBatch: typeof classifyEmailsBatch;
  generateOverview: typeof generateOverview;
  upsertEmailSummary: (userId: string, entry: EmailToPersist, expiresAt: Date) => Promise<void>;
  getRecentImportantEmails: (userId: string, since: Date) => Promise<StoredImportantEmail[]>;
  hasAnyDigest: (userId: string) => Promise<boolean>;
  createDigest: (
    userId: string,
    periodStart: Date,
    periodEnd: Date,
    bullets: string[],
  ) => Promise<void>;
};

function safeParseStringArray(raw: string): string[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === "string") : [];
  } catch {
    return [];
  }
}

export function periodStartDate(period: InboxPeriod, now: Date): Date {
  const days = period === "24h" ? 1 : period === "3d" ? 3 : 7;
  return new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
}

const defaultDeps: SyncDeps = {
  now: () => new Date(),
  async getUser(userId) {
    const u = await db.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        gmailLinked: true,
        lastHistoryId: true,
        token: { select: { userId: true } },
      },
    });
    if (!u) return null;
    return {
      id: u.id,
      gmailLinked: u.gmailLinked,
      lastHistoryId: u.lastHistoryId,
      hasToken: Boolean(u.token),
    };
  },
  async listLinkedUserIds() {
    const users = await db.user.findMany({
      where: { gmailLinked: true, token: { isNot: null } },
      select: { id: true },
    });
    return users.map((u) => u.id);
  },
  async updateUserSyncState(userId, data) {
    await db.user.update({
      where: { id: userId },
      data,
    });
  },
  async deleteExpiredSummaries(userId, before) {
    await db.emailSummary.deleteMany({
      where: { userId, expiresAt: { lt: before } },
    });
  },
  async findExistingMessageIds(userId, messageIds) {
    if (messageIds.length === 0) return [];
    const rows = await db.emailSummary.findMany({
      where: { userId, gmailMessageId: { in: messageIds } },
      select: { gmailMessageId: true, source: true, reason: true },
    });
    return rows.filter((r) => !isPendingAiSummary(r)).map((r) => r.gmailMessageId);
  },
  async findPendingAiMessageIds(userId, since) {
    const rows = await db.emailSummary.findMany({
      where: {
        userId,
        source: "REGRA",
        reason: PENDING_AI_REASON,
        receivedAt: { gte: since },
      },
      select: { gmailMessageId: true },
      take: MAX_SYNC_EMAILS,
    });
    return rows.map((r) => r.gmailMessageId);
  },
  async getSenderRules(userId) {
    return db.senderRule.findMany({
      where: { userId },
      select: { senderEmail: true, type: true },
    });
  },
  getImportanceSlugs: listImportanceSlugs,
  getGeminiKey,
  listInboxMessageIdsSinceHistory,
  listInboxMessageIds,
  getInboxProfileHistoryId,
  fetchParsedMessagesByIds,
  classifyEmailsBatch,
  generateOverview,
  async upsertEmailSummary(userId, entry, expiresAt) {
    // Salva apenas metadados e resumos (nunca o corpo completo — RNF02)
    await db.emailSummary.upsert({
      where: {
        userId_gmailMessageId: { userId, gmailMessageId: entry.email.id },
      },
      update: {
        subject: entry.email.subject,
        snippet: entry.email.snippet,
        importance: entry.importance,
        category: entry.category,
        summary: entry.summary,
        reason: entry.reason,
        actions: JSON.stringify(entry.actions),
        deadlines: JSON.stringify(entry.deadlines),
        source: entry.source,
        expiresAt,
      },
      create: {
        userId,
        gmailMessageId: entry.email.id,
        threadId: entry.email.threadId,
        from: entry.email.from,
        subject: entry.email.subject,
        snippet: entry.email.snippet,
        receivedAt: new Date(entry.email.date),
        labels: JSON.stringify(entry.email.labels),
        hasAttachments: entry.email.hasAttachments,
        importance: entry.importance,
        category: entry.category,
        summary: entry.summary,
        reason: entry.reason,
        actions: JSON.stringify(entry.actions),
        deadlines: JSON.stringify(entry.deadlines),
        source: entry.source,
        expiresAt,
      },
    });
  },
  async getRecentImportantEmails(userId, since) {
    const rows = await db.emailSummary.findMany({
      where: {
        userId,
        receivedAt: { gte: since },
        importance: { in: ["ALTA", "MEDIA"] },
      },
      orderBy: { receivedAt: "desc" },
      take: 25,
    });
    return rows.map((row) => ({
      from: row.from,
      subject: row.subject,
      importance: row.importance === "ALTA" ? "ALTA" : "MEDIA",
      summary: row.summary || row.snippet || row.subject,
      actions: safeParseStringArray(row.actions),
      deadlines: safeParseStringArray(row.deadlines),
    }));
  },
  async hasAnyDigest(userId) {
    const found = await db.digest.findFirst({
      where: { userId },
      select: { id: true },
    });
    return Boolean(found);
  },
  async createDigest(userId, periodStart, periodEnd, bullets) {
    await db.digest.create({
      data: {
        userId,
        periodStart,
        periodEnd,
        bullets: JSON.stringify(bullets),
      },
    });
  },
};

const globalForSync = globalThis as unknown as {
  __emailhubSyncLocks?: Map<string, Promise<SyncUserResult>>;
};

function getSyncLocks(): Map<string, Promise<SyncUserResult>> {
  if (!globalForSync.__emailhubSyncLocks) {
    globalForSync.__emailhubSyncLocks = new Map();
  }
  return globalForSync.__emailhubSyncLocks;
}

export function isUserSyncInProgress(userId: string): boolean {
  return getSyncLocks().has(userId);
}

export async function waitForActiveSync(userId: string): Promise<void> {
  const active = getSyncLocks().get(userId);
  if (active) {
    await active.catch(() => {});
  }
}

/**
 * Executa pré-triagem determinística + classificação em lote no Gemini + persistência no banco.
 * Compartilhado entre sincronização incremental (`sync.ts`) e consultas sob demanda (`digest.ts`).
 */
export async function classifyAndPersistEmails(params: {
  userId: string;
  parsedEmails: ParsedEmail[];
  vipEmails: ReadonlySet<string>;
  ignoredEmails: ReadonlySet<string>;
  importanceSlugs: readonly ImportanceSlugRule[];
  geminiKey: string | undefined;
  now: Date;
  expiresAt: Date;
  deps?: Pick<SyncDeps, "classifyEmailsBatch" | "upsertEmailSummary">;
}): Promise<{
  processedCount: number;
  importantCount: number;
  aiWarning?: string;
}> {
  const {
    userId,
    parsedEmails,
    vipEmails,
    ignoredEmails,
    importanceSlugs,
    geminiKey,
    now,
    expiresAt,
  } = params;
  const classifyFn = params.deps?.classifyEmailsBatch ?? defaultDeps.classifyEmailsBatch;
  const upsertFn = params.deps?.upsertEmailSummary ?? defaultDeps.upsertEmailSummary;

  let aiWarning: string | undefined = geminiKey
    ? undefined
    : "GEMINI_API_KEY não configurada no .env.local — exibindo apenas a pré-triagem por regras.";

  if (parsedEmails.length === 0) {
    return { processedCount: 0, importantCount: 0, aiWarning };
  }

  const pendingForLlm: { email: ParsedEmail; forceHigh: boolean; vipReason?: string }[] = [];
  const toPersist: EmailToPersist[] = [];
  let importantCount = 0;

  for (const email of parsedEmails) {
    const decision = applyPreTriageRules(email, {
      vipEmails,
      ignoredEmails,
      importanceSlugs,
    });
    if (decision.decided) {
      if (decision.importance === "ALTA" || decision.importance === "MEDIA") {
        importantCount++;
      }
      const safeEmail: ParsedEmail = {
        ...email,
        subject: redactSensitiveData(email.subject),
        snippet: decision.sensitive ? "" : redactSensitiveData(email.snippet),
      };
      toPersist.push({
        email: safeEmail,
        importance: decision.importance,
        category: decision.category,
        summary: decision.summary,
        reason: decision.reason,
        actions: decision.actions,
        deadlines: decision.deadlines,
        source: "REGRA",
      });
    } else {
      pendingForLlm.push({
        email,
        forceHigh: decision.forceHigh,
        vipReason: decision.vipReason,
      });
    }
  }

  let llmMap = new Map<
    string,
    Awaited<ReturnType<typeof classifyEmailsBatch>> extends Map<string, infer V> ? V : never
  >();

  if (pendingForLlm.length > 0 && geminiKey) {
    try {
      llmMap = await classifyFn(
        geminiKey,
        pendingForLlm.map((p) => p.email),
        { vipEmails, importanceSlugs, now },
      );
    } catch (err) {
      console.error(
        "[sync] Falha na classificação Gemini:",
        err instanceof Error ? err.message : err,
      );
      aiWarning =
        "Não foi possível consultar o Gemini agora — exibindo e-mails sem resumo de IA.";
    }
  }

  for (const item of pendingForLlm) {
    const safeEmail: ParsedEmail = {
      ...item.email,
      subject: redactSensitiveData(item.email.subject),
      snippet: redactSensitiveData(item.email.snippet),
    };
    const classified = llmMap.get(item.email.id);
    if (classified) {
      const importance: Importance = item.forceHigh ? "ALTA" : classified.importance;
      const reason = item.forceHigh
        ? `${item.vipReason} ${classified.reason}`.trim()
        : classified.reason;

      if (importance === "ALTA" || importance === "MEDIA") importantCount++;

      toPersist.push({
        email: safeEmail,
        importance,
        category: classified.category,
        summary: classified.summary,
        reason,
        actions: classified.actions,
        deadlines: classified.deadlines,
        source: "LLM",
      });
    } else {
      const importance: Importance = item.forceHigh ? "ALTA" : "MEDIA";
      if (importance === "ALTA" || importance === "MEDIA") importantCount++;

      toPersist.push({
        email: safeEmail,
        importance,
        category: "INFORMATIVO",
        summary: safeEmail.snippet || safeEmail.subject,
        reason: item.forceHigh ? "Remetente marcado como VIP." : PENDING_AI_REASON,
        actions: [],
        deadlines: [],
        source: "REGRA",
      });
    }
  }

  await Promise.all(toPersist.map((entry) => upsertFn(userId, entry, expiresAt)));

  return {
    processedCount: toPersist.length,
    importantCount,
    aiWarning,
  };
}

async function runSyncForUser(
  userId: string,
  options: {
    period?: InboxPeriod;
    forceFull?: boolean;
    maxResults?: number;
  },
  deps: SyncDeps,
): Promise<SyncUserResult> {
  const period: InboxPeriod = options.period ?? "24h";
  const maxResults = Math.min(options.maxResults ?? MAX_SYNC_EMAILS, MAX_SYNC_EMAILS);
  const now = deps.now();
  const expiresAt = new Date(now.getTime() + CACHE_TTL_DAYS * 24 * 60 * 60 * 1000);

  const user = await deps.getUser(userId);
  if (!user || !user.gmailLinked || !user.hasToken) {
    return {
      userId,
      mode: "INITIAL",
      syncedAt: now.toISOString(),
      syncStatus: "DESVINCULADO",
      newEmailsCount: 0,
      newImportantCount: 0,
      overviewRegenerated: false,
    };
  }

  await deps.updateUserSyncState(userId, { syncStatus: "SINCRONIZANDO" });

  try {
    await deps.deleteExpiredSummaries(userId, now);

    let mode: SyncMode;
    let candidateIds: string[] = [];
    let nextHistoryId: string | null = user.lastHistoryId;

    if (user.lastHistoryId && !options.forceFull) {
      const historyResult = await deps.listInboxMessageIdsSinceHistory(
        userId,
        user.lastHistoryId,
        maxResults,
      );
      if (historyResult.expired) {
        mode = "FALLBACK_INITIAL";
        const [ids, profileHistoryId] = await Promise.all([
          deps.listInboxMessageIds(userId, period, maxResults),
          deps.getInboxProfileHistoryId(userId),
        ]);
        candidateIds = ids;
        nextHistoryId = profileHistoryId ?? user.lastHistoryId;
      } else {
        mode = "INCREMENTAL";
        candidateIds = historyResult.messageIds;
        nextHistoryId = historyResult.historyId ?? user.lastHistoryId;
      }
    } else {
      mode = "INITIAL";
      const [ids, profileHistoryId] = await Promise.all([
        deps.listInboxMessageIds(userId, period, maxResults),
        deps.getInboxProfileHistoryId(userId),
      ]);
      candidateIds = ids;
      nextHistoryId = profileHistoryId ?? user.lastHistoryId;
    }

    const [existingIdsList, senderRules, importanceSlugs, geminiKey] = await Promise.all([
      deps.findExistingMessageIds(userId, candidateIds),
      deps.getSenderRules(userId),
      deps.getImportanceSlugs(userId),
      deps.getGeminiKey(userId),
    ]);

    const existingIds = new Set(existingIdsList);
    const pendingRetryIds = geminiKey
      ? await deps.findPendingAiMessageIds(userId, periodStartDate(period, now))
      : [];
    const missingSet = new Set<string>();
    for (const id of candidateIds) {
      if (!existingIds.has(id)) missingSet.add(id);
    }
    for (const id of pendingRetryIds) {
      missingSet.add(id);
    }
    const missingIds = Array.from(missingSet).slice(0, maxResults);

    let newEmailsCount = 0;
    let newImportantCount = 0;
    let aiWarning: string | undefined;

    if (missingIds.length > 0) {
      const parsedEmails = await deps.fetchParsedMessagesByIds(userId, missingIds);
      const vipEmails = new Set(
        senderRules.filter((r) => r.type === "VIP").map((r) => r.senderEmail.toLowerCase()),
      );
      const ignoredEmails = new Set(
        senderRules.filter((r) => r.type === "IGNORAR").map((r) => r.senderEmail.toLowerCase()),
      );

      const processed = await classifyAndPersistEmails({
        userId,
        parsedEmails,
        vipEmails,
        ignoredEmails,
        importanceSlugs,
        geminiKey,
        now,
        expiresAt,
        deps,
      });

      newEmailsCount = processed.processedCount;
      newImportantCount = processed.importantCount;
      aiWarning = processed.aiWarning;
    }

    // RF18: regenera resumo geral automaticamente quando entra novo e-mail ALTA ou MEDIA
    // (ou na carga inicial quando ainda não há resumo salvo)
    let overviewRegenerated = false;
    const shouldCheckOverview = newImportantCount > 0 || !(await deps.hasAnyDigest(userId));

    if (shouldCheckOverview) {
      const start24h = periodStartDate("24h", now);
      const recentImportant = await deps.getRecentImportantEmails(userId, start24h);

      if (recentImportant.length > 0) {
        let bullets: string[] = [];
        if (geminiKey) {
          try {
            const overviewInput: OverviewEmailInput[] = recentImportant.map((e) => ({
              from: e.from,
              subject: e.subject,
              importance: e.importance,
              summary: e.summary,
              actions: e.actions,
              deadlines: e.deadlines,
            }));
            bullets = await deps.generateOverview(geminiKey, overviewInput);
          } catch (err) {
            console.error(
              "[sync] Falha ao regenerar resumo geral:",
              err instanceof Error ? err.message : err,
            );
          }
        }

        if (bullets.length === 0) {
          bullets = recentImportant.slice(0, 5).map((e) => `${e.subject} — ${e.summary}`);
        }

        await deps.createDigest(userId, start24h, now, bullets);
        overviewRegenerated = true;
      }
    }

    await deps.updateUserSyncState(userId, {
      lastSyncedAt: now,
      syncStatus: "OK",
      lastHistoryId: nextHistoryId,
    });

    return {
      userId,
      mode,
      syncedAt: now.toISOString(),
      syncStatus: "OK",
      newEmailsCount,
      newImportantCount,
      overviewRegenerated,
      aiWarning,
    };
  } catch (err) {
    if (err instanceof GmailAccessRevokedError) {
      await deps
        .updateUserSyncState(userId, { gmailLinked: false, syncStatus: "DESVINCULADO" })
        .catch(() => {});
      throw err;
    }

    await deps.updateUserSyncState(userId, { syncStatus: "ERRO" }).catch(() => {});
    throw err;
  }
}

/**
 * Sincroniza os e-mails de um usuário com lock por usuário para evitar execuções simultâneas
 * (ex.: cron em segundo plano + botão "Atualizar agora").
 */
export function syncUserEmails(
  userId: string,
  options?: {
    period?: InboxPeriod;
    forceFull?: boolean;
    maxResults?: number;
    deps?: Partial<SyncDeps>;
  },
): Promise<SyncUserResult> {
  const locks = getSyncLocks();
  const existing = locks.get(userId);
  if (existing) {
    return existing;
  }

  const mergedDeps: SyncDeps = options?.deps ? { ...defaultDeps, ...options.deps } : defaultDeps;

  const task = runSyncForUser(
    userId,
    {
      period: options?.period,
      forceFull: options?.forceFull,
      maxResults: options?.maxResults,
    },
    mergedDeps,
  ).finally(() => {
    if (locks.get(userId) === task) {
      locks.delete(userId);
    }
  });

  locks.set(userId, task);
  return task;
}

export type SyncAllSummary = {
  totalUsers: number;
  synced: number;
  revoked: number;
  failed: number;
  totalNewEmails: number;
};

/**
 * Sincroniza todos os usuários com Gmail vinculado (chamado pelo agendador node-cron).
 * Erros de um usuário nunca interrompem a sincronização dos demais.
 */
export async function syncAllUsers(depsOverride?: Partial<SyncDeps>): Promise<SyncAllSummary> {
  const mergedDeps: SyncDeps = depsOverride ? { ...defaultDeps, ...depsOverride } : defaultDeps;
  const userIds = await mergedDeps.listLinkedUserIds();

  let synced = 0;
  let revoked = 0;
  let failed = 0;
  let totalNewEmails = 0;

  for (const userId of userIds) {
    try {
      const result = await syncUserEmails(userId, { deps: mergedDeps });
      if (result.syncStatus === "OK") {
        synced++;
        totalNewEmails += result.newEmailsCount;
      } else if (result.syncStatus === "DESVINCULADO") {
        revoked++;
      } else {
        failed++;
      }
    } catch (err) {
      if (err instanceof GmailAccessRevokedError) {
        revoked++;
        console.warn(`[sync] Acesso ao Gmail revogado para usuário ${userId}.`);
      } else {
        failed++;
        console.error(
          `[sync] Erro ao sincronizar usuário ${userId}:`,
          err instanceof Error ? err.message : err,
        );
      }
    }
  }

  return {
    totalUsers: userIds.length,
    synced,
    revoked,
    failed,
    totalNewEmails,
  };
}
