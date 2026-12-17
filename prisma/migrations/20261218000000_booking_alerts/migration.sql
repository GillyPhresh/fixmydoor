CREATE TABLE "ManagementDevice" ("endpoint" TEXT NOT NULL PRIMARY KEY, "adminId" TEXT NOT NULL, "keys" TEXT NOT NULL, "stamp" TEXT NOT NULL, "updatedAt" DATETIME NOT NULL);
CREATE TABLE "BookingNotice" ("id" TEXT NOT NULL PRIMARY KEY, "bookingId" TEXT NOT NULL, "status" TEXT NOT NULL,"appointment" TEXT, "state" TEXT NOT NULL DEFAULT 'queued', "attempts" INTEGER NOT NULL DEFAULT 0, "nextAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX "BookingNotice_state_nextAt_idx" ON "BookingNotice"("state","nextAt");
