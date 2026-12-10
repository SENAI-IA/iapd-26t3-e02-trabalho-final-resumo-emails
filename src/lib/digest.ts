import "server-only";
import { getGeminiKey } from "./credentials";
import { db } from "./db";
import { classifyEmailsBatch, generateOverview } from "./gemini";
import { fetchParsedMessagesByIds, listInboxMessageIds, type InboxPeriod } from "./gmail";
import { listImportanceSlugs } from "./importance-slugs";
import type { ParsedEmail } from "./parser";
import { applyPreTriageRules, type Category, type Importance } from "./rules";

const CACHE_TTL_DAYS = 7;

const IMPORTANCE_RANK: Record<Importance, number> = {
  ALTA: 0,
  MEDIA: 1,
  BAIXA: 2,
};

export type DigestEmailItem = {
  id: string;
  threadId: string;
  from: string;
  subject: string;
  receivedAt: string;
  importance: Importance;
  category: Category;
  summary: string;
  reason: string;
  actions: string[];
  deadlines: string[];
  hasAttachments: boolean;
  source: "REGRA" | "LLM";
  gmailUrl: string;
};

export type DigestActionItem = {
  emailId: string;
  from: string;
  subject: string;
  text: string;
  deadline: string | null;
  gmailUrl: string;
};

export type DigestResponse = {
  period: InboxPeriod;
  generatedAt: string;
  aiEnabled: boolean;
  aiWarning?: string;
  overview: string[];
  stats: {
    total: number;
    alta: number;
    media: number;
    baixa: number;
  };
  actionItems: DigestActionItem[];
  emails: DigestEmailItem[];
};

function safeParseStringArray(raw: string): string[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === "string") : [];
  } catch {
    return [];
  }
}

function periodStartDate(period: InboxPeriod, now: Date): Date {
  const days = period === "24h" ? 1 : period === "3d" ? 3 : 7;
  return new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
}

function normalizeImportance(value: string | null): Importance {
  if (value === "ALTA" || value === "MEDIA" || value === "BAIXA") return value;
  return "MEDIA";
}

function normalizeCategory(value: string | null): Category {
  const valid: Category[] = [
    "ACAO",
    "PRAZO",
    "FINANCEIRO",
    "INFORMATIVO",
    "NEWSLETTER",
    "NOTIFICACAO",
  ];
  return valid.includes(value as Category) ? (value as Category) : "INFORMATIVO";
}

export async function getDigestForUser(
  userId: string,
  period: InboxPeriod,
  options?: { forceReclassify?: boolean },
): Promise<DigestResponse> {
  const now = new Date();
  const expiresAt = new Date(now.getTime() + CACHE_TTL_DAYS * 24 * 60 * 60 * 1000);
  const forceReclassify = Boolean(options?.forceReclassify);

  // Remove entradas expiradas deste usuário (RNF02)
  await db.emailSummary.deleteMany({
    where: { userId, expiresAt: { lt: now } },
  });

  const messageIds = await listInboxMessageIds(userId, period, 50);

  const [existingRows, senderRules, importanceSlugs, geminiKey] = await Promise.all([
    messageIds.length > 0 && !forceReclassify
      ? db.emailSummary.findMany({
          where: { userId, gmailMessageId: { in: messageIds } },
        })
      : Promise.resolve([]),
    db.senderRule.findMany({ where: { userId } }),
    listImportanceSlugs(userId),
    getGeminiKey(userId),
  ]);

  const existingIds = new Set(existingRows.map((r) => r.gmailMessageId));
  const missingIds = forceReclassify
    ? messageIds
    : messageIds.filter((id) => !existingIds.has(id));

  const vipEmails = new Set(
    senderRules.filter((r) => r.type === "VIP").map((r) => r.senderEmail.toLowerCase()),
  );
  const ignoredEmails = new Set(
    senderRules.filter((r) => r.type === "IGNORAR").map((r) => r.senderEmail.toLowerCase()),
  );

  let aiWarning: string | undefined = geminiKey
    ? undefined
    : "GEMINI_API_KEY não configurada no .env.local — exibindo apenas a pré-triagem por regras.";

  let newImportantCount = 0;

  if (missingIds.length > 0) {
    const parsedEmails = await fetchParsedMessagesByIds(userId, missingIds);

    const pendingForLlm: { email: ParsedEmail; forceHigh: boolean; vipReason?: string }[] = [];
    const toPersist: {
      email: ParsedEmail;
      importance: Importance;
      category: Category;
      summary: string;
      reason: string;
      actions: string[];
      deadlines: string[];
      source: "REGRA" | "LLM";
    }[] = [];

    for (const email of parsedEmails) {
      const decision = applyPreTriageRules(email, {
        vipEmails,
        ignoredEmails,
        importanceSlugs,
      });
      if (decision.decided) {
        toPersist.push({
          email,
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

    let llmMap = new Map<string, Awaited<ReturnType<typeof classifyEmailsBatch>> extends Map<string, infer V> ? V : never>();

    if (pendingForLlm.length > 0 && geminiKey) {
      try {
        llmMap = await classifyEmailsBatch(
          geminiKey,
          pendingForLlm.map((p) => p.email),
          { vipEmails, importanceSlugs, now },
        );
      } catch (err) {
        console.error(
          "[digest] Falha na classificação Gemini:",
          err instanceof Error ? err.message : err,
        );
        aiWarning =
          "Não foi possível consultar o Gemini agora — exibindo e-mails sem resumo de IA.";
      }
    }

    for (const item of pendingForLlm) {
      const classified = llmMap.get(item.email.id);
      if (classified) {
        const importance: Importance = item.forceHigh ? "ALTA" : classified.importance;
        const reason = item.forceHigh
          ? `${item.vipReason} ${classified.reason}`.trim()
          : classified.reason;

        if (importance === "ALTA" || importance === "MEDIA") newImportantCount++;

        toPersist.push({
          email: item.email,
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
        if (importance === "ALTA" || importance === "MEDIA") newImportantCount++;

        toPersist.push({
          email: item.email,
          importance,
          category: "INFORMATIVO",
          summary: item.email.snippet || item.email.subject,
          reason: item.forceHigh
            ? "Remetente marcado como VIP."
            : "Aguardando resumo por IA.",
          actions: [],
          deadlines: [],
          source: "REGRA",
        });
      }
    }

    // Salva apenas metadados e resumos (nunca o corpo completo — RNF02)
    await Promise.all(
      toPersist.map((entry) =>
        db.emailSummary.upsert({
          where: {
            userId_gmailMessageId: { userId, gmailMessageId: entry.email.id },
          },
          update: {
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
        }),
      ),
    );
  }

  const finalRows =
    messageIds.length > 0
      ? await db.emailSummary.findMany({
          where: { userId, gmailMessageId: { in: messageIds } },
        })
      : [];

  const emails: DigestEmailItem[] = finalRows
    .map((row) => ({
      id: row.gmailMessageId,
      threadId: row.threadId,
      from: row.from,
      subject: row.subject,
      receivedAt: row.receivedAt.toISOString(),
      importance: normalizeImportance(row.importance),
      category: normalizeCategory(row.category),
      summary: row.summary || row.snippet || row.subject,
      reason: row.reason || "",
      actions: safeParseStringArray(row.actions),
      deadlines: safeParseStringArray(row.deadlines),
      hasAttachments: row.hasAttachments,
      source: (row.source === "LLM" ? "LLM" : "REGRA") as "REGRA" | "LLM",
      gmailUrl: `https://mail.google.com/mail/u/0/#inbox/${row.gmailMessageId}`,
    }))
    .sort((a, b) => {
      const rankDiff = IMPORTANCE_RANK[a.importance] - IMPORTANCE_RANK[b.importance];
      if (rankDiff !== 0) return rankDiff;
      return Date.parse(b.receivedAt) - Date.parse(a.receivedAt);
    });

  const stats = {
    total: emails.length,
    alta: emails.filter((e) => e.importance === "ALTA").length,
    media: emails.filter((e) => e.importance === "MEDIA").length,
    baixa: emails.filter((e) => e.importance === "BAIXA").length,
  };

  const actionItems: DigestActionItem[] = emails
    .flatMap((e) => {
      if (e.actions.length > 0) {
        return e.actions.map((text, idx) => ({
          emailId: e.id,
          from: e.from,
          subject: e.subject,
          text,
          deadline: e.deadlines[idx] ?? e.deadlines[0] ?? null,
          gmailUrl: e.gmailUrl,
        }));
      }
      if (e.deadlines.length > 0) {
        return e.deadlines.map((deadline) => ({
          emailId: e.id,
          from: e.from,
          subject: e.subject,
          text: e.summary,
          deadline,
          gmailUrl: e.gmailUrl,
        }));
      }
      return [];
    })
    .sort((a, b) => {
      if (a.deadline && b.deadline) return a.deadline.localeCompare(b.deadline);
      if (a.deadline) return -1;
      if (b.deadline) return 1;
      return 0;
    });

  const importantEmails = emails.filter(
    (e) => e.importance === "ALTA" || e.importance === "MEDIA",
  );

  // Gera ou reutiliza resumo geral (RF08 / RF18)
  let overview: string[] = [];
  if (importantEmails.length > 0) {
    const latestDigest = await db.digest.findFirst({
      where: { userId },
      orderBy: { createdAt: "desc" },
    });

    const digestFresh =
      !forceReclassify &&
      latestDigest &&
      newImportantCount === 0 &&
      now.getTime() - latestDigest.createdAt.getTime() < 15 * 60 * 1000;

    if (digestFresh && latestDigest) {
      overview = safeParseStringArray(latestDigest.bullets);
    } else if (geminiKey) {
      try {
        overview = await generateOverview(
          geminiKey,
          importantEmails.map((e) => ({
            from: e.from,
            subject: e.subject,
            importance: e.importance,
            summary: e.summary,
            actions: e.actions,
            deadlines: e.deadlines,
          })),
        );
        if (overview.length > 0) {
          await db.digest.create({
            data: {
              userId,
              periodStart: periodStartDate(period, now),
              periodEnd: now,
              bullets: JSON.stringify(overview),
            },
          });
        }
      } catch (err) {
        console.error(
          "[digest] Falha ao gerar resumo geral:",
          err instanceof Error ? err.message : err,
        );
      }
    }

    if (overview.length === 0) {
      overview = importantEmails
        .slice(0, 5)
        .map((e) => `${e.subject} — ${e.summary}`);
    }
  }

  await db.user.update({
    where: { id: userId },
    data: { lastSyncedAt: now, syncStatus: "OK" },
  });

  return {
    period,
    generatedAt: now.toISOString(),
    aiEnabled: Boolean(geminiKey),
    aiWarning,
    overview,
    stats,
    actionItems,
    emails,
  };
}
