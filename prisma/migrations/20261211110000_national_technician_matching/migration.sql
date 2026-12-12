ALTER TABLE "Technician" ADD COLUMN "baseFsa" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Technician" ADD COLUMN "serviceRadiusKm" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Technician" ADD COLUMN "requestedCategories" TEXT NOT NULL DEFAULT '[]';

ALTER TABLE "TechnicianApplication" ADD COLUMN "phone" TEXT NOT NULL DEFAULT '';
ALTER TABLE "TechnicianApplication" ADD COLUMN "serviceFsa" TEXT NOT NULL DEFAULT '';
ALTER TABLE "TechnicianApplication" ADD COLUMN "serviceRadiusKm" INTEGER NOT NULL DEFAULT 50;
ALTER TABLE "TechnicianApplication" ADD COLUMN "requestedCategories" TEXT NOT NULL DEFAULT '[]';

CREATE INDEX "Technician_matching_idx" ON "Technician"("status", "available", "province");
CREATE INDEX "ServiceGrant_scope_expiry_idx" ON "ServiceGrant"("province", "city", "category", "expiresOn");

ALTER TABLE "Job" ADD COLUMN "technicianResponseDueAt" DATETIME;
ALTER TABLE "Job" ADD COLUMN "declinedTechnicianIds" TEXT NOT NULL DEFAULT '[]';
CREATE INDEX "Job_offer_expiry_idx" ON "Job"("status", "technicianResponse", "technicianResponseDueAt");

CREATE TABLE "TechnicianDocument" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "technicianId" TEXT NOT NULL,
  "kind" TEXT NOT NULL,
  "originalName" TEXT NOT NULL,
  "mediaType" TEXT NOT NULL,
  "content" BLOB NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'PENDING',
  "reviewNote" TEXT NOT NULL DEFAULT '',
  "reviewer" TEXT,
  "reviewedAt" DATETIME,
  "expiresOn" TEXT,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "TechnicianDocument_technicianId_fkey" FOREIGN KEY ("technicianId") REFERENCES "Technician" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "TechnicianDocument_technicianId_status_createdAt_idx" ON "TechnicianDocument"("technicianId", "status", "createdAt");
