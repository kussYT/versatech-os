-- Jeton d'accès opaque pour /api/v1. Seule l'empreinte est conservée.

ALTER TABLE "Task" ALTER COLUMN "assignedToId" DROP NOT NULL;

ALTER TABLE "ProjectNote" ALTER COLUMN "authorId" DROP NOT NULL;

ALTER TABLE "ProjectNote" ADD COLUMN "integrationId" TEXT;

ALTER TABLE "ActivityLog" ADD COLUMN "integrationId" TEXT;

CREATE TABLE "ApiIntegration" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "disabledAt" TIMESTAMP(3),
    CONSTRAINT "ApiIntegration_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ApiAccessToken" (
    "id" TEXT NOT NULL,
    "integrationId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ApiAccessToken_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ApiTokenOperation" (
    "tokenId" TEXT NOT NULL,
    "operation" TEXT NOT NULL,
    CONSTRAINT "ApiTokenOperation_pkey" PRIMARY KEY ("tokenId","operation")
);

CREATE TABLE "ApiTokenProject" (
    "tokenId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    CONSTRAINT "ApiTokenProject_pkey" PRIMARY KEY ("tokenId","projectId")
);

CREATE UNIQUE INDEX "ApiAccessToken_tokenHash_key" ON "ApiAccessToken"("tokenHash");
CREATE INDEX "ApiAccessToken_integrationId_idx" ON "ApiAccessToken"("integrationId");
CREATE INDEX "ApiAccessToken_expiresAt_idx" ON "ApiAccessToken"("expiresAt");
CREATE INDEX "ApiIntegration_createdAt_idx" ON "ApiIntegration"("createdAt");
CREATE INDEX "ProjectNote_integrationId_idx" ON "ProjectNote"("integrationId");
CREATE INDEX "ActivityLog_integrationId_idx" ON "ActivityLog"("integrationId");

ALTER TABLE "ProjectNote" ADD CONSTRAINT "ProjectNote_integrationId_fkey" FOREIGN KEY ("integrationId") REFERENCES "ApiIntegration"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ActivityLog" ADD CONSTRAINT "ActivityLog_integrationId_fkey" FOREIGN KEY ("integrationId") REFERENCES "ApiIntegration"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ApiAccessToken" ADD CONSTRAINT "ApiAccessToken_integrationId_fkey" FOREIGN KEY ("integrationId") REFERENCES "ApiIntegration"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ApiTokenOperation" ADD CONSTRAINT "ApiTokenOperation_tokenId_fkey" FOREIGN KEY ("tokenId") REFERENCES "ApiAccessToken"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ApiTokenProject" ADD CONSTRAINT "ApiTokenProject_tokenId_fkey" FOREIGN KEY ("tokenId") REFERENCES "ApiAccessToken"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ApiTokenProject" ADD CONSTRAINT "ApiTokenProject_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "ProjectNote" ADD CONSTRAINT "ProjectNote_one_author" CHECK (
    ("authorId" IS NOT NULL AND "integrationId" IS NULL)
    OR ("authorId" IS NULL AND "integrationId" IS NOT NULL)
);
