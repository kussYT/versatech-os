-- Liaison Projet <-> Plane (VTOS-12). Additif, colonnes nullables.

ALTER TABLE "Project" ADD COLUMN     "planeProjectId" TEXT,
ADD COLUMN     "planeIdentifier" TEXT;

CREATE INDEX "Project_planeProjectId_idx" ON "Project"("planeProjectId");
