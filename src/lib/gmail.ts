import "server-only";
import { gmail, type gmail_v1 } from "@googleapis/gmail";
import {
  getAuthorizedOAuthClient,
  GmailAccessRevokedError,
  isInvalidGrantError,
  markUserUnlinked,
} from "./google-oauth";
import { parseGmailMessage, type ParsedEmail } from "./parser";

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

export async function listInboxMessageIds(
  userId: string,
  period: InboxPeriod = "24h",
  maxResults = 50,
): Promise<string[]> {
  const client = await createGmailClient(userId);
  try {
    const listRes = await client.users.messages.list({
      userId: "me",
      q: PERIOD_QUERY[period],
      maxResults,
    });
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
      const detail = await client.users.messages.get({
        userId: "me",
        id,
        format: "full",
      });
      return detail.data;
    });

    return messages
      .filter((m): m is gmail_v1.Schema$Message & { id: string } => Boolean(m.id))
      .map(parseGmailMessage);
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
