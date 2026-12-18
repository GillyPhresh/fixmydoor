CREATE TABLE "OperationsTask" ("id" TEXT PRIMARY KEY NOT NULL,"title" TEXT NOT NULL,"owner" TEXT NOT NULL,"due" TEXT NOT NULL,"done" BOOLEAN NOT NULL DEFAULT false,"createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,"updatedAt" DATETIME NOT NULL);
CREATE INDEX "OperationsTask_done_due_idx" ON "OperationsTask"("done","due");
CREATE TABLE "BillingNotice" ("id" TEXT PRIMARY KEY NOT NULL,"invoiceId" TEXT NOT NULL,"paymentId" TEXT,"kind" TEXT NOT NULL,"state" TEXT NOT NULL DEFAULT 'queued',"attempts" INTEGER NOT NULL DEFAULT 0,"nextAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,"createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX "BillingNotice_state_nextAt_idx" ON "BillingNotice"("state","nextAt");
