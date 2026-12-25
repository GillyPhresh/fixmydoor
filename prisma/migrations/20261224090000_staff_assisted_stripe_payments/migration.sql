CREATE TABLE "StripePaymentRequest" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "bookingId" TEXT NOT NULL,
  "amountCents" INTEGER NOT NULL,
  "currency" TEXT NOT NULL DEFAULT 'CAD',
  "purpose" TEXT NOT NULL,
  "description" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'CREATING',
  "activeSlot" TEXT,
  "stripeSessionId" TEXT,
  "checkoutUrl" TEXT,
  "expiresAt" DATETIME,
  "emailSentAt" DATETIME,
  "confirmationEmailAt" DATETIME,
  "paidAt" DATETIME,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "StripePaymentRequest_activeSlot_key" ON "StripePaymentRequest"("activeSlot");
CREATE UNIQUE INDEX "StripePaymentRequest_stripeSessionId_key" ON "StripePaymentRequest"("stripeSessionId");
CREATE INDEX "StripePaymentRequest_bookingId_createdAt_idx" ON "StripePaymentRequest"("bookingId", "createdAt");
CREATE INDEX "StripePaymentRequest_bookingId_status_idx" ON "StripePaymentRequest"("bookingId", "status");

CREATE TABLE "StripeWebhookEvent" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "eventType" TEXT NOT NULL,
  "receivedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "StripeWebhookEvent_receivedAt_idx" ON "StripeWebhookEvent"("receivedAt");
