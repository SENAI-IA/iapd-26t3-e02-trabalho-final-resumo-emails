import "server-only";
import { PrismaLibSql } from "@prisma/adapter-libsql";
import { PrismaClient } from "@/generated/prisma/client";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

function createClient() {
  const adapter = new PrismaLibSql({ url: process.env.DATABASE_URL ?? "file:./prisma/dev.db" });
  return new PrismaClient({ adapter });
}

/** Inst\u00e2ncia \u00fanica do Prisma (reaproveitada entre recargas do `next dev`). */
const existing = globalForPrisma.prisma;
export const db = existing && "slackIntegration" in existing ? existing : createClient();

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = db;
