import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { withGmailRetry } from "../gmail";
import { GmailAccessRevokedError } from "../google-oauth";
import type { ParsedEmail } from "../parser";
import { syncAllUsers, syncUserEmails, type SyncDeps } from "../sync";

function makeEmail(id: string, overrides: Partial<ParsedEmail> = {}): ParsedEmail {
  return {
    id,
    threadId: `thr_${id}`,
    from: "Ana <ana@empresa.com>",
    fromEmail: "ana@empresa.com",
    subject: "Entrega do relatório até amanhã",
    date: "2026-12-10T10:00:00.000Z",
    snippet: "Por favor, envie o relatório até amanhã às 18h.",
    body: "Por favor, envie o relatório até amanhã às 18h.",
    labels: ["INBOX"],
    hasAttachments: false,
    listUnsubscribe: "",
    autoSubmitted: "",
    precedence: "",
    gmailUrl: `https://mail.google.com/mail/u/0/#inbox/${id}`,
    ...overrides,
  };
}

function makeDeps(overrides: Partial<SyncDeps> = {}) {
  const statusUpdates: { userId: string; data: Record<string, unknown> }[] = [];
  const persistedIds: string[] = [];
  const createdDigests: { userId: string; bullets: string[] }[] = [];

  const deps: SyncDeps = {
    now: () => new Date("2026-12-10T12:00:00.000Z"),
    getUser: async (userId) => ({
      id: userId,
      gmailLinked: true,
      lastHistoryId: "hist_100",
      hasToken: true,
    }),
    listLinkedUserIds: async () => ["u1"],
    updateUserSyncState: async (userId, data) => {
      statusUpdates.push({ userId, data });
    },
    deleteExpiredSummaries: async () => {},
    findExistingMessageIds: async () => [],
    findPendingAiMessageIds: async () => [],
    getSenderRules: async () => [],
    getImportanceSlugs: async () => [],
    getGeminiKey: async () => "fake-gemini-key",
    listInboxMessageIdsSinceHistory: async () => ({
      expired: false,
      messageIds: ["m_new"],
      historyId: "hist_105",
    }),
    listInboxMessageIds: async () => ["m_init"],
    getInboxProfileHistoryId: async () => "hist_200",
    fetchParsedMessagesByIds: async (_userId, ids) => ids.map((id) => makeEmail(id)),
    classifyEmailsBatch: async (_key, emails) => {
      const map = new Map();
      for (const e of emails) {
        map.set(e.id, {
          id: e.id,
          importance: "ALTA" as const,
          category: "PRAZO" as const,
          summary: "Enviar relatório até amanhã.",
          reason: "Prazo próximo.",
          actions: ["Enviar relatório"],
          deadlines: ["2026-12-11"],
        });
      }
      return map;
    },
    generateOverview: async () => ["Enviar relatório até 11/12."],
    upsertEmailSummary: async (_userId, entry) => {
      persistedIds.push(entry.email.id);
    },
    getRecentImportantEmails: async () => [
      {
        from: "Ana <ana@empresa.com>",
        subject: "Entrega do relatório até amanhã",
        importance: "ALTA",
        summary: "Enviar relatório até amanhã.",
        actions: ["Enviar relatório"],
        deadlines: ["2026-12-11"],
      },
    ],
    hasAnyDigest: async () => true,
    createDigest: async (userId, _start, _end, bullets) => {
      createdDigests.push({ userId, bullets });
    },
    ...overrides,
  };

  return { deps, statusUpdates, persistedIds, createdDigests };
}

describe("sync", () => {
  it("realiza sincronização incremental via history.list e regenera resumo geral ao entrar e-mail ALTA", async () => {
    const { deps, statusUpdates, persistedIds, createdDigests } = makeDeps();

    const result = await syncUserEmails("user_inc", { deps });

    assert.equal(result.mode, "INCREMENTAL");
    assert.equal(result.syncStatus, "OK");
    assert.equal(result.newEmailsCount, 1);
    assert.equal(result.newImportantCount, 1);
    assert.equal(result.overviewRegenerated, true);
    assert.deepEqual(persistedIds, ["m_new"]);
    assert.equal(createdDigests.length, 1);
    assert.deepEqual(createdDigests[0]?.bullets, ["Enviar relatório até 11/12."]);

    const finalUpdate = statusUpdates[statusUpdates.length - 1];
    assert.equal(finalUpdate?.data.syncStatus, "OK");
    assert.equal(finalUpdate?.data.lastHistoryId, "hist_105");
  });

  it("faz fallback para carga inicial quando historyId expira (404) e salva novo historyId", async () => {
    let initialListCalled = false;
    const { deps, statusUpdates, persistedIds } = makeDeps({
      listInboxMessageIdsSinceHistory: async () => ({ expired: true }),
      listInboxMessageIds: async () => {
        initialListCalled = true;
        return ["m_fallback_1", "m_fallback_2"];
      },
      findExistingMessageIds: async () => ["m_fallback_1"],
      getInboxProfileHistoryId: async () => "hist_999",
    });

    const result = await syncUserEmails("user_fallback", { deps });

    assert.equal(initialListCalled, true);
    assert.equal(result.mode, "FALLBACK_INITIAL");
    assert.equal(result.newEmailsCount, 1);
    assert.deepEqual(persistedIds, ["m_fallback_2"]);
    assert.equal(statusUpdates[statusUpdates.length - 1]?.data.lastHistoryId, "hist_999");
  });

  it("evita execuções simultâneas para o mesmo usuário usando lock por userId", async () => {
    let historyCalls = 0;
    const { deps } = makeDeps({
      listInboxMessageIdsSinceHistory: async () => {
        historyCalls++;
        await new Promise((resolve) => setTimeout(resolve, 25));
        return { expired: false, messageIds: [], historyId: "hist_101" };
      },
    });

    const [r1, r2] = await Promise.all([
      syncUserEmails("user_lock", { deps }),
      syncUserEmails("user_lock", { deps }),
    ]);

    assert.equal(historyCalls, 1);
    assert.equal(r1.syncedAt, r2.syncedAt);
    assert.equal(r1.syncStatus, "OK");
  });

  it("marca usuário como DESVINCULADO quando o token Gmail foi revogado", async () => {
    const { deps, statusUpdates } = makeDeps({
      listInboxMessageIdsSinceHistory: async () => {
        throw new GmailAccessRevokedError();
      },
    });

    await assert.rejects(() => syncUserEmails("user_revoked", { deps }), GmailAccessRevokedError);

    const last = statusUpdates[statusUpdates.length - 1];
    assert.equal(last?.data.syncStatus, "DESVINCULADO");
    assert.equal(last?.data.gmailLinked, false);
  });

  it("isola falhas por usuário em syncAllUsers sem interromper os demais", async () => {
    const { deps } = makeDeps({
      listLinkedUserIds: async () => ["u_ok", "u_revoked", "u_err"],
      listInboxMessageIdsSinceHistory: async (userId) => {
        if (userId === "u_revoked") throw new GmailAccessRevokedError();
        if (userId === "u_err") throw new Error("Falha temporária de rede");
        return { expired: false, messageIds: ["m1"], historyId: "hist_2" };
      },
    });

    const summary = await syncAllUsers(deps);

    assert.equal(summary.totalUsers, 3);
    assert.equal(summary.synced, 1);
    assert.equal(summary.revoked, 1);
    assert.equal(summary.failed, 1);
    assert.equal(summary.totalNewEmails, 1);
  });

  it("aplica retry exponencial na Gmail API para erro 429 e não repete 404", async () => {
    const delays: number[] = [];
    let attempts = 0;

    const value = await withGmailRetry(
      async () => {
        attempts++;
        if (attempts < 3) {
          throw { response: { status: 429 }, message: "Rate Limit Exceeded" };
        }
        return "ok";
      },
      {
        maxAttempts: 4,
        baseDelayMs: 50,
        sleep: async (ms) => {
          delays.push(ms);
        },
      },
    );

    assert.equal(value, "ok");
    assert.equal(attempts, 3);
    assert.deepEqual(delays, [50, 100]);

    let notFoundAttempts = 0;
    await assert.rejects(
      () =>
        withGmailRetry(
          async () => {
            notFoundAttempts++;
            throw { code: 404, message: "Not Found" };
          },
          { maxAttempts: 3, sleep: async () => {} },
        ),
      (err: { code?: number }) => err.code === 404,
    );
    assert.equal(notFoundAttempts, 1);
  });

  it("reprocessa automaticamente e-mails salvos como aguardando resumo por IA quando o Gemini volta", async () => {
    const { deps, persistedIds } = makeDeps({
      listInboxMessageIdsSinceHistory: async () => ({
        expired: false,
        messageIds: [],
        historyId: "hist_100",
      }),
      findPendingAiMessageIds: async () => ["m_pending_ai"],
    });

    const result = await syncUserEmails("user_retry_ai", { deps });

    assert.equal(result.syncStatus, "OK");
    assert.equal(result.newEmailsCount, 1);
    assert.deepEqual(persistedIds, ["m_pending_ai"]);
  });

  it("não envia e-mails de 2FA ou redefinição de senha ao Gemini e persiste sem vazar segredos", async () => {
    const llmReceivedIds: string[] = [];
    const persistedEntries: { id: string; subject: string; snippet: string; summary: string; importance: string }[] = [];

    const { deps } = makeDeps({
      listInboxMessageIdsSinceHistory: async () => ({
        expired: false,
        messageIds: ["m_reset", "m_otp"],
        historyId: "hist_300",
      }),
      fetchParsedMessagesByIds: async () => [
        makeEmail("m_reset", {
          subject: "Redefinição de senha",
          snippet: "Link: https://conta.exemplo.com/reset-password?token=tokenSecreto999",
          body: "Link: https://conta.exemplo.com/reset-password?token=tokenSecreto999",
        }),
        makeEmail("m_otp", {
          subject: "482910 é seu código de verificação",
          snippet: "Seu código de verificação é 482910.",
          body: "Seu código de verificação é 482910.",
        }),
      ],
      classifyEmailsBatch: async (_key, emails) => {
        llmReceivedIds.push(...emails.map((e) => e.id));
        return new Map();
      },
      upsertEmailSummary: async (_userId, entry) => {
        persistedEntries.push({
          id: entry.email.id,
          subject: entry.email.subject,
          snippet: entry.email.snippet,
          summary: entry.summary,
          importance: entry.importance,
        });
      },
    });

    const result = await syncUserEmails("user_sensitive", { deps });

    assert.deepEqual(llmReceivedIds, []);
    assert.equal(result.newEmailsCount, 2);
    assert.equal(result.newImportantCount, 1); // m_reset é ALTA
    assert.equal(result.overviewRegenerated, true);

    const resetEntry = persistedEntries.find((e) => e.id === "m_reset");
    const otpEntry = persistedEntries.find((e) => e.id === "m_otp");
    assert.ok(resetEntry);
    assert.ok(otpEntry);
    assert.equal(resetEntry.importance, "ALTA");
    assert.equal(otpEntry.importance, "BAIXA");
    assert.ok(!resetEntry.summary.includes("tokenSecreto999"));
    assert.ok(!resetEntry.snippet.includes("tokenSecreto999"));
    assert.ok(!otpEntry.subject.includes("482910"));
    assert.ok(!otpEntry.snippet.includes("482910"));
    assert.ok(!otpEntry.summary.includes("482910"));
  });
});
