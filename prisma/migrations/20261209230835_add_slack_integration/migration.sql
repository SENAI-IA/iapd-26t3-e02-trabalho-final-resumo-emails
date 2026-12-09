-- CreateTable
CREATE TABLE "SlackIntegration" (
    "userId" TEXT NOT NULL PRIMARY KEY,
    "encryptedWebhookUrl" TEXT NOT NULL,
    "teamName" TEXT,
    "channelName" TEXT,
    "mode" TEXT NOT NULL DEFAULT 'WEBHOOK',
    "lastSentAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "SlackIntegration_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
