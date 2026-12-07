import { existsSync } from "node:fs";
import { defineConfig } from "prisma/config";

// O Next.js l\u00ea o .env.local automaticamente; o CLI do Prisma n\u00e3o.
for (const file of [".env.local", ".env"]) {
  if (existsSync(file)) process.loadEnvFile(file);
}

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  datasource: {
    url: process.env.DATABASE_URL ?? "file:./prisma/dev.db",
  },
});
