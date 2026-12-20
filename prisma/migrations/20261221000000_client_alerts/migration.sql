CREATE TABLE "ClientDevice" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "endpoint" TEXT NOT NULL,
  "keys" TEXT NOT NULL,
  "bookingId" TEXT,
  "accountId" TEXT,
  "credentialVersion" INTEGER,
  "updatedAt" DATETIME NOT NULL
);
CREATE INDEX "ClientDevice_bookingId_idx" ON "ClientDevice"("bookingId");
CREATE INDEX "ClientDevice_accountId_idx" ON "ClientDevice"("accountId");
