-- Supervision HTTP/SSL des sites (VTOS-14). Additif : deux enums, deux tables, aucune donnée existante modifiée.

-- CreateEnum
CREATE TYPE "WebsiteAvailability" AS ENUM ('UP', 'DOWN', 'UNKNOWN');

-- CreateEnum
CREATE TYPE "WebsiteIncidentKind" AS ENUM ('DOWN', 'SSL');

-- CreateTable
CREATE TABLE "WebsiteCheck" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "httpStatus" INTEGER,
    "availability" "WebsiteAvailability" NOT NULL,
    "sslValid" BOOLEAN,
    "sslExpiresAt" TIMESTAMP(3),
    "responseTimeMs" INTEGER,
    "errorCode" TEXT,
    "checkedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WebsiteCheck_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WebsiteIncident" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "kind" "WebsiteIncidentKind" NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolvedAt" TIMESTAMP(3),
    "summary" TEXT NOT NULL,

    CONSTRAINT "WebsiteIncident_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "WebsiteCheck_companyId_checkedAt_idx" ON "WebsiteCheck"("companyId", "checkedAt" DESC);

-- CreateIndex
CREATE INDEX "WebsiteCheck_checkedAt_idx" ON "WebsiteCheck"("checkedAt");

-- CreateIndex
CREATE INDEX "WebsiteIncident_companyId_startedAt_idx" ON "WebsiteIncident"("companyId", "startedAt" DESC);

-- CreateIndex
CREATE INDEX "WebsiteIncident_resolvedAt_idx" ON "WebsiteIncident"("resolvedAt");

-- AddForeignKey
ALTER TABLE "WebsiteCheck" ADD CONSTRAINT "WebsiteCheck_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WebsiteIncident" ADD CONSTRAINT "WebsiteIncident_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;
