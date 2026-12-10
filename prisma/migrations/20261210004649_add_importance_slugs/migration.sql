-- CreateTable
CREATE TABLE "ImportanceSlug" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "importance" TEXT NOT NULL DEFAULT 'ALTA',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "ImportanceSlug_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "ImportanceSlug_userId_idx" ON "ImportanceSlug"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "ImportanceSlug_userId_slug_key" ON "ImportanceSlug"("userId", "slug");
