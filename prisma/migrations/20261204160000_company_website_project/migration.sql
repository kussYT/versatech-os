-- Projet site explicite par entreprise (VTOS-6). Additif, nullable ; SetNull si le projet est supprimé.

ALTER TABLE "Company" ADD COLUMN     "websiteProjectId" TEXT;

CREATE INDEX "Company_websiteProjectId_idx" ON "Company"("websiteProjectId");

ALTER TABLE "Company" ADD CONSTRAINT "Company_websiteProjectId_fkey" FOREIGN KEY ("websiteProjectId") REFERENCES "Project"("id") ON DELETE SET NULL ON UPDATE CASCADE;
