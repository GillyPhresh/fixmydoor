CREATE TABLE "AccountPhoto" ("owner" TEXT NOT NULL PRIMARY KEY, "image" TEXT NOT NULL);
CREATE TABLE "SupportMessage" ("id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT, "accountId" TEXT NOT NULL, "staff" BOOLEAN NOT NULL, "token" TEXT NOT NULL, "body" TEXT NOT NULL, "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, "readAt" DATETIME);
CREATE UNIQUE INDEX "SupportMessage_token_key" ON "SupportMessage"("token");
CREATE INDEX "SupportMessage_accountId_id_idx" ON "SupportMessage"("accountId","id");
