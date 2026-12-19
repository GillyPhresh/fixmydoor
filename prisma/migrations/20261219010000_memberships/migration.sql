CREATE TABLE "PlanMembership" (
"id" TEXT NOT NULL PRIMARY KEY, "owner" TEXT NOT NULL, "slot" TEXT, "tier" TEXT NOT NULL, "cycle" TEXT NOT NULL,
"cents" INTEGER NOT NULL, "revision" TEXT NOT NULL, "session" TEXT, "stripeCustomer" TEXT, "subscription" TEXT,
"state" TEXT NOT NULL DEFAULT 'pending', "ends" BOOLEAN NOT NULL DEFAULT false, "renews" INTEGER,
"createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" DATETIME NOT NULL);
CREATE UNIQUE INDEX "PlanMembership_slot_key" ON "PlanMembership"("slot");
CREATE UNIQUE INDEX "PlanMembership_session_key" ON "PlanMembership"("session");
CREATE UNIQUE INDEX "PlanMembership_subscription_key" ON "PlanMembership"("subscription");
CREATE INDEX "PlanMembership_owner_idx" ON "PlanMembership"("owner");
CREATE TABLE "PlanInvoice" ("id" TEXT NOT NULL PRIMARY KEY, "membership" TEXT NOT NULL, "paid" INTEGER NOT NULL, "tax" INTEGER NOT NULL, "state" TEXT NOT NULL, "issued" INTEGER NOT NULL);
CREATE INDEX "PlanInvoice_membership_idx" ON "PlanInvoice"("membership");
