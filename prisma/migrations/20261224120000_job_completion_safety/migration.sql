ALTER TABLE "Job" ADD COLUMN "siteLatitude" REAL;
ALTER TABLE "Job" ADD COLUMN "siteLongitude" REAL;
ALTER TABLE "Job" ADD COLUMN "siteLocationSetAt" DATETIME;

CREATE TABLE "JobCompletionEvidence" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "jobId" TEXT NOT NULL,
  "technicianId" TEXT NOT NULL,
  "afterPhotoId" TEXT NOT NULL,
  "accuracyMeters" REAL NOT NULL,
  "distanceMeters" REAL NOT NULL,
  "siteLocationSetAt" DATETIME NOT NULL,
  "submittedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "JobCompletionEvidence_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "Job" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "JobCompletionEvidence_jobId_key" ON "JobCompletionEvidence"("jobId");
CREATE INDEX "JobCompletionEvidence_technicianId_submittedAt_idx" ON "JobCompletionEvidence"("technicianId","submittedAt");

CREATE TABLE "JobMaterialCashApproval" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "jobId" TEXT NOT NULL,
  "technicianId" TEXT NOT NULL,
  "description" TEXT NOT NULL,
  "amountCents" INTEGER NOT NULL,
  "tokenHash" TEXT NOT NULL,
  "tokenExpiresAt" DATETIME NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'REQUESTED',
  "emailState" TEXT NOT NULL DEFAULT 'PENDING',
  "customerConsentAt" DATETIME,
  "managementApprovedAt" DATETIME,
  "collectedAt" DATETIME,
  "receivedAt" DATETIME,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" DATETIME NOT NULL,
  CONSTRAINT "JobMaterialCashApproval_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "Job" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "JobMaterialCashApproval_tokenHash_key" ON "JobMaterialCashApproval"("tokenHash");
CREATE INDEX "JobMaterialCashApproval_jobId_status_createdAt_idx" ON "JobMaterialCashApproval"("jobId","status","createdAt");
CREATE UNIQUE INDEX "JobMaterialCashApproval_one_active_per_job_key" ON "JobMaterialCashApproval"("jobId") WHERE "status" IN ('REQUESTED','CUSTOMER_CONSENTED','AUTHORIZED','COLLECTED');

ALTER TABLE "JobPhoto" ADD COLUMN "technicianId" TEXT;
ALTER TABLE "JobPhoto" ADD COLUMN "materialApprovalId" TEXT;

CREATE TABLE "JobCompletionNotice" (
  "tokenHash" TEXT,
  "recipientHash" TEXT,
  "expiresAt" DATETIME,
  "respondedAt" DATETIME,
  "generation" INTEGER NOT NULL DEFAULT 1,
  "id" TEXT NOT NULL PRIMARY KEY,
  "jobId" TEXT NOT NULL,
  "state" TEXT NOT NULL DEFAULT 'queued',
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "nextAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "JobCompletionNotice_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "Job" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "JobCompletionNotice_jobId_key" ON "JobCompletionNotice"("jobId");
CREATE INDEX "JobCompletionNotice_state_nextAt_idx" ON "JobCompletionNotice"("state","nextAt");
CREATE UNIQUE INDEX "JobCompletionNotice_tokenHash_key" ON "JobCompletionNotice"("tokenHash");
