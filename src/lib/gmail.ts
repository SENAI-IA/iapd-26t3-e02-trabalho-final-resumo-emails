import "server-only";
import { gmail, type gmail_v1 } from "@googleapis/gmail";
import {
  getAuthorizedOAuthClient,
  GmailAccessRevokedError,
  isInvalidGrantError,
  markUserUnlinked,
} from "./google-oauth";
import { parseGmailMessagesSafely, type ParsedEmail } from "./parser";

export type InboxPeriod = "24h" | "3d" | "7d";

const PERIOD_QUERY: Record<InboxPeriod, string> = {
  "24h": "in:inbox newer_than:1d",
  "3d": "in:inbox newer_than:3d",
  "7d": "in:inbox newer_than:7d",
};

export type RawEmailItem = {
  id: string;
  threadId: string;
  from: string;
  subject: string;
  date: string;
  snippet: string;
  labels: string[];
  hasAttachments: boolean;
  gmailUrl: string;
};

export type IncrementalHistoryResult =
  | { expired: true }
  | { expired: false; messageIds: string[]; historyId: string | null };

function getHttpStatus(err: unknown): number | undefined {
  if (!err || typeof err !== "object") return undefined;
  const anyErr = err as {
    code?: unknown;
    status?: unknown;
    response?: { status?: unknown };
  };
  const candidate = anyErr.response?.status ?? anyErr.status ?? anyErr.code;
  return typeof candidate === "number" ? candidate : undefined;
}

export function isRetryableGmailError(err: unknown): boolean {
  if (isInvalidGrantError(err)) return false;
  const status = getHttpStatus(err);
  if (status === 429 || status === 500 || status === 502 || status === 503 || status === 504) {
    return true;
  }
  if (status === 403 && err instanceof Error) {
    return /rateLimitExceeded|userRateLimitExceeded|quota/i.test(err.message);
  }
  return false;
}

export function isNotFoundError(err: unknown): boolean {
  return getHttpStatus(err) === 404;
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Executa chamadas à Gmail API com retry exponencial para erros de quota (429) e 5xx (RNF06).
 */
export async function withGmailRetry<T>(
  fn: () => Promise<T>,
  options?: {
    maxAttempts?: number;
    baseDelayMs?: number;
    sleep?: (ms: number) => Promise<void>;
  },
): Promise<T> {
  const maxAttempts = Math.max(1, options?.maxAttempts ?? 4);
  const baseDelayMs = options?.baseDelayMs ?? 400;
  const sleep = options?.sleep ?? defaultSleep;

  let lastError: unknown;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      const isLast = attempt >= maxAttempts - 1;
      if (isLast || !isRetryableGmailError(err)) {
        throw err;
      }
      const delayMs = baseDelayMs * 2 ** attempt;
      await sleep(delayMs);
    }
  }

  throw lastError;
}

async function mapInBatches<T, R>(
  items: T[],
  batchSize: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = [];
  for (let i = 0; i < items.length; i += batchSize) {
    const batch = items.slice(i, i + batchSize);
    results.push(...(await Promise.all(batch.map(fn))));
  }
  return results;
}

async function createGmailClient(userId: string) {
  const auth = await getAuthorizedOAuthClient(userId);
  return gmail({ version: "v1", auth });
}

export async function getInboxProfileHistoryId(userId: string): Promise<string | null> {
  const client = await createGmailClient(userId);
  try {
    const res = await withGmailRetry(() => client.users.getProfile({ userId: "me" }));
    return res.data.historyId ?? null;
  } catch (err) {
    if (isInvalidGrantError(err)) {
      await markUserUnlinked(userId);
      throw new GmailAccessRevokedError();
    }
    throw err;
  }
}

/**
 * Busca apenas os novos messageIds adicionados à Caixa de Entrada desde `startHistoryId`.
 * Caso o `historyId` tenha expirado no Gmail (HTTP 404), retorna `{ expired: true }`.
 */
export async function listInboxMessageIdsSinceHistory(
  userId: string,
  startHistoryId: string,
  maxResults = 50,
): Promise<IncrementalHistoryResult> {
  const client = await createGmailClient(userId);
  const collected = new Set<string>();
  let latestHistoryId: string | null = startHistoryId;
  let pageToken: string | undefined;

  try {
    do {
      const res = await withGmailRetry(() =>
        client.users.history.list({
          userId: "me",
          startHistoryId,
          historyTypes: ["messageAdded"],
          labelId: "INBOX",
          pageToken,
        }),
      );

      if (res.data.historyId) {
        latestHistoryId = res.data.historyId;
      }

      for (const entry of res.data.history ?? []) {
        for (const added of entry.messagesAdded ?? []) {
          const msg = added.message;
          if (!msg?.id) continue;
          if (msg.labelIds && !msg.labelIds.includes("INBOX")) continue;
          collected.add(msg.id);
          if (collected.size >= maxResults) break;
        }
        if (collected.size >= maxResults) break;
      }

      pageToken = collected.size >= maxResults ? undefined : (res.data.nextPageToken ?? undefined);
    } while (pageToken);

    return {
      expired: false,
      messageIds: Array.from(collected),
      historyId: latestHistoryId,
    };
  } catch (err) {
    if (isInvalidGrantError(err)) {
      await markUserUnlinked(userId);
      throw new GmailAccessRevokedError();
    }
    if (isNotFoundError(err)) {
      return { expired: true };
    }
    throw err;
  }
}

export async function listInboxMessageIds(
  userId: string,
  period: InboxPeriod = "24h",
  maxResults = 50,
): Promise<string[]> {
  const client = await createGmailClient(userId);
  try {
    const listRes = await withGmailRetry(() =>
      client.users.messages.list({
        userId: "me",
        q: PERIOD_QUERY[period],
        maxResults,
      }),
    );
    return (listRes.data.messages ?? [])
      .map((m) => m.id)
      .filter((id): id is string => Boolean(id));
  } catch (err) {
    if (isInvalidGrantError(err)) {
      await markUserUnlinked(userId);
      throw new GmailAccessRevokedError();
    }
    throw err;
  }
}

export async function fetchParsedMessagesByIds(
  userId: string,
  ids: string[],
): Promise<ParsedEmail[]> {
  if (ids.length === 0) return [];
  const client = await createGmailClient(userId);

  try {
    const messages = await mapInBatches(ids, 8, async (id) => {
      try {
        const detail = await withGmailRetry(() =>
          client.users.messages.get({
            userId: "me",
            id,
            format: "full",
          }),
        );
        return detail.data;
      } catch (err) {
        // Mensagem pode ter sido apagada/movida entre list/history e get
        if (isNotFoundError(err)) {
          return null;
        }
        throw err;
      }
    });

    return parseGmailMessagesSafely(
      messages.filter((m): m is gmail_v1.Schema$Message & { id: string } => Boolean(m?.id)),
    );
  } catch (err) {
    if (isInvalidGrantError(err)) {
      await markUserUnlinked(userId);
      throw new GmailAccessRevokedError();
    }
    throw err;
  }
}

export async function listInboxMessages(
  userId: string,
  period: InboxPeriod = "24h",
  maxResults = 30,
): Promise<RawEmailItem[]> {
  const ids = await listInboxMessageIds(userId, period, maxResults);
  const parsed = await fetchParsedMessagesByIds(userId, ids);
  return parsed.map((e) => ({
    id: e.id,
    threadId: e.threadId,
    from: e.from,
    subject: e.subject,
    date: e.date,
    snippet: e.snippet,
    labels: e.labels,
    hasAttachments: e.hasAttachments,
    gmailUrl: e.gmailUrl,
  }));
}
