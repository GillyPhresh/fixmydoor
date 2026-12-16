CREATE TABLE "ComplianceEntry" (
 "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
 "kind" TEXT NOT NULL, "subject" TEXT NOT NULL, "actor" TEXT NOT NULL,
 "payload" TEXT NOT NULL, "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "ComplianceEntry_kind_subject_id_idx" ON "ComplianceEntry"("kind","subject","id");
