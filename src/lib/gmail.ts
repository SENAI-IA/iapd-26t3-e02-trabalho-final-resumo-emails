import "server-only";
import { gmail, type gmail_v1 } from "@googleapis/gmail";
import {
  getAuthorizedOAuthClient,
  GmailAccessRevokedError,
  isInvalidGrantError,
  markUserUnlinked,
} from "./google-oauth";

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

function getHeader(headers: gmail_v1.Schema$MessagePartHeader[] | undefined, name: string): string {
  const match = headers?.find((h) => h.name?.toLowerCase() === name.toLowerCase());
  return match?.value?.trim() ?? "";
}

function detectAttachments(part: gmail_v1.Schema$MessagePart | undefined): boolean {
  if (!part) return false;
  if (part.filename && part.filename.length > 0) return true;
  return part.parts?.some((p) => detectAttachments(p)) ?? false;
}

function parseDateIso(rawDate: string, internalDate?: string | null): string {
  if (internalDate) {
    const ms = Number(internalDate);
    if (!Number.isNaN(ms) && ms > 0) {
      return new Date(ms).toISOString();
    }
  }
  const parsed = Date.parse(rawDate);
  return Number.isNaN(parsed) ? new Date().toISOString() : new Date(parsed).toISOString();
}

async function mapInBatches<T, R>(items: T[], batchSize: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = [];
  for (let i = 0; i < items.length; i += batchSize) {
    const batch = items.slice(i, i + batchSize);
    results.push(...(await Promise.all(batch.map(fn))));
  }
  return results;
}

export async function listInboxMessages(
  userId: string,
  period: InboxPeriod = "24h",
  maxResults = 30,
): Promise<RawEmailItem[]> {
  const auth = await getAuthorizedOAuthClient(userId);
  const client = gmail({ version: "v1", auth });

  try {
    const listRes = await client.users.messages.list({
      userId: "me",
      q: PERIOD_QUERY[period],
      maxResults,
    });

    const refs = listRes.data.messages ?? [];
    if (refs.length === 0) return [];

    const messages = await mapInBatches(refs, 8, async (ref) => {
      const detail = await client.users.messages.get({
        userId: "me",
        id: ref.id!,
        format: "full",
      });
      return detail.data;
    });

    return messages
      .filter((m): m is gmail_v1.Schema$Message & { id: string } => Boolean(m.id))
      .map((m) => {
        const headers = m.payload?.headers;
        const from = getHeader(headers, "From") || "(Remetente desconhecido)";
        const subject = getHeader(headers, "Subject") || "(Sem assunto)";
        const dateHeader = getHeader(headers, "Date");

        return {
          id: m.id,
          threadId: m.threadId ?? m.id,
          from,
          subject,
          date: parseDateIso(dateHeader, m.internalDate),
          snippet: m.snippet ?? "",
          labels: m.labelIds ?? [],
          hasAttachments: detectAttachments(m.payload),
          gmailUrl: `https://mail.google.com/mail/u/0/#inbox/${m.id}`,
        };
      });
  } catch (err) {
    if (isInvalidGrantError(err)) {
      await markUserUnlinked(userId);
      throw new GmailAccessRevokedError();
    }
    throw err;
  }
}
