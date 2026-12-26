import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import express, { type Express, type RequestHandler } from "express";
import { prisma } from "./prisma";
import { emailService, getPublicBaseUrl } from "./email";
import { toBooking } from "./bookings";
import { formatBookingDisplayId } from "@shared/booking-code";
import { liveStripe } from "./stripe-test-config";

type StripeCredentials = { key: string; webhookSecret: string; mode: "live" | "test" };
type CheckoutSession = {
  id: string;
  url: string | null;
  expires_at: number;
  amount_total: number | null;
  currency: string | null;
  payment_status: string;
  status: string;
  metadata?: Record<string, string>;
};
type StripeEvent = {
  id: string;
  type: string;
  data?: { object?: CheckoutSession };
};

export function stripeCredentials(env = process.env): StripeCredentials | null {
  const staging =
    env.STAGING_MODE === "true" ||
    env.RAILWAY_ENVIRONMENT_NAME?.toLowerCase() === "staging";
  const live = env.NODE_ENV === "production" && !staging;
  if (live) {
    const configured = liveStripe(env);
    if (!configured) return null;
    return { key: configured.key, webhookSecret: configured.signing, mode: "live" };
  }
  const key = env.FMD_STRIPE_TEST_SECRET_KEY;
  const webhookSecret = env.FMD_STRIPE_TEST_WEBHOOK_SECRET;
  const expectedPrefix = live ? "sk_live_" : "sk_test_";
  if (
    !key?.startsWith(expectedPrefix) ||
    !webhookSecret?.startsWith("whsec_")
  )
    return null;
  return { key, webhookSecret, mode: live ? "live" : "test" };
}

const credentials = stripeCredentials;

export function parseCadAmount(value: unknown): number | null {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const text = String(value)
    .trim()
    .replace(/^(?:CA\s*\$|C\$|\$)\s*/i, "")
    .replace(/\s*CAD$/i, "")
    .replaceAll(",", "");
  if (!/^\d{1,7}(?:\.\d{1,2})?$/.test(text)) return null;
  const [whole, fraction = ""] = text.split(".");
  const cents = Number(whole) * 100 + Number((fraction + "00").slice(0, 2));
  return Number.isSafeInteger(cents) && cents >= 50 && cents <= 2_500_000
    ? cents
    : null;
}

export function verifyStripeSignature(
  raw: Buffer,
  signature: string | undefined,
  secret: string,
  nowMs = Date.now()
) {
  if (!signature || signature.length > 4096) return false;
  const entries = signature.split(",");
  const timestamp = entries.find(value => value.startsWith("t="))?.slice(2);
  const signatures = entries
    .filter(value => value.startsWith("v1="))
    .map(value => value.slice(3));
  if (!timestamp || !/^\d{1,12}$/.test(timestamp) || !signatures.length)
    return false;
  const seconds = Number(timestamp);
  if (!Number.isSafeInteger(seconds) || Math.abs(nowMs / 1000 - seconds) > 300)
    return false;
  const expected = createHmac("sha256", secret)
    .update(`${timestamp}.`)
    .update(raw)
    .digest();
  return signatures.some(value => {
    if (!/^[a-f0-9]{64}$/i.test(value)) return false;
    const received = Buffer.from(value, "hex");
    return received.length === expected.length && timingSafeEqual(received, expected);
  });
}

async function stripeRequest<T>(
  credentials: StripeCredentials,
  method: "GET" | "POST",
  path: string,
  params?: URLSearchParams,
  idempotencyKey?: string
): Promise<T> {
  const response = await fetch(`https://api.stripe.com/v1${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${credentials.key}`,
      ...(params ? { "Content-Type": "application/x-www-form-urlencoded" } : {}),
      ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}),
    },
    body: params,
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error("Stripe request was not accepted");
  return (await response.json()) as T;
}

function safeRequest(row: any) {
  return {
    id: row.id,
    amountCents: row.amountCents,
    currency: row.currency,
    purpose: row.purpose,
    description: row.description,
    status: row.status,
    checkoutUrl: row.checkoutUrl,
    expiresAt: row.expiresAt?.toISOString?.() ?? null,
    emailSentAt: row.emailSentAt?.toISOString?.() ?? null,
    confirmationEmailAt: row.confirmationEmailAt?.toISOString?.() ?? null,
    paidAt: row.paidAt?.toISOString?.() ?? null,
    createdAt: row.createdAt?.toISOString?.() ?? null,
  };
}

async function sendPaymentEmail(row: any, booking: any) {
  // Staging/local checkout links use Stripe test mode. Never email those links
  // to real customers; they only make sense for controlled sandbox testing.
  if (credentials()?.mode !== "live" || booking.emailOptOut || !booking.email?.trim()) return false;
  const sent = await emailService.sendPaymentRequest(
    toBooking(booking),
    row.amountCents,
    row.purpose,
    row.checkoutUrl
  );
  if (sent) {
    await prisma.stripePaymentRequest.update({
      where: { id: row.id },
      data: { emailSentAt: new Date() },
    });
  }
  return sent;
}

export function registerStripeWebhook(app: Express) {
  app.post(
    "/api/payments/stripe/events",
    express.raw({ type: "application/json", limit: "1mb" }),
    async (req, res, next) => {
      const config = credentials();
      if (!config) return res.sendStatus(503);
      if (
        !Buffer.isBuffer(req.body) ||
        !verifyStripeSignature(
          req.body,
          req.get("stripe-signature"),
          config.webhookSecret
        )
      )
        return res.sendStatus(400);

      let event: StripeEvent;
      try {
        event = JSON.parse(req.body.toString("utf8")) as StripeEvent;
      } catch {
        return res.sendStatus(400);
      }
      if (!event.id || !event.type || !event.data?.object?.id)
        return res.sendStatus(400);

      const session = event.data.object;
      const isPaid =
        event.type === "checkout.session.completed" ||
        event.type === "checkout.session.async_payment_succeeded";
      const isClosed =
        event.type === "checkout.session.expired" ||
        event.type === "checkout.session.async_payment_failed";
      // The existing Stripe destination also carries invoices, refunds and
      // disputes. Let its established handler process unrelated events.
      if (!isPaid && !isClosed) return next();

      try {
        const request = await prisma.stripePaymentRequest.findUnique({
          where: { stripeSessionId: session.id },
        });
        if (!request) return next();
        if (
          session.metadata?.payment_request_id !== request.id ||
          session.metadata?.booking_id !== request.bookingId ||
          session.amount_total !== request.amountCents ||
          session.currency?.toLowerCase() !== "cad"
        )
          return res.sendStatus(400);

        const duplicate = await prisma.stripeWebhookEvent.findUnique({
          where: { id: event.id },
        });
        if (!duplicate) {
          if (isPaid) {
            if (session.payment_status !== "paid") return res.sendStatus(200);
            const booking = await prisma.$transaction(async tx => {
              const current = await tx.stripePaymentRequest.findUnique({
                where: { id: request.id },
              });
              if (!current || current.status === "PAID") {
                await tx.stripeWebhookEvent.create({
                  data: { id: event.id, eventType: event.type },
                });
                return tx.booking.findUnique({ where: { id: request.bookingId } });
              }
              await tx.stripePaymentRequest.update({
                where: { id: current.id },
                data: { status: "PAID", paidAt: new Date(), activeSlot: null },
              });
              const paid = await tx.stripePaymentRequest.aggregate({
                where: { bookingId: request.bookingId, status: "PAID" },
                _sum: { amountCents: true },
              });
              const job = await tx.booking.findUnique({
                where: { id: request.bookingId },
              });
              if (job) {
                const totalDue = parseCadAmount(job.quoteAmount);
                const totalPaid = paid._sum.amountCents || 0;
                if (totalDue !== null) {
                  await tx.booking.update({
                    where: { id: job.id },
                    data: {
                      paymentStatus: totalPaid >= totalDue ? "Paid" : "Partially paid",
                      invoiceStatus: totalPaid >= totalDue ? "Paid" : "Invoice sent",
                    },
                  });
                } else if (request.purpose === "ASSESSMENT") {
                  await tx.booking.update({ where: { id: job.id }, data: { paymentStatus: "Assessment paid" } });
                }
              }
              await tx.stripeWebhookEvent.create({
                data: { id: event.id, eventType: event.type },
              });
              return job;
            });
            const updatedRequest = await prisma.stripePaymentRequest.findUnique({
              where: { id: request.id },
            });
            if (
              booking &&
              updatedRequest &&
              !updatedRequest.confirmationEmailAt &&
              !booking.emailOptOut
            ) {
              try {
                const sent = await emailService.sendPaymentConfirmation(
                  toBooking(booking),
                  request.amountCents,
                  request.purpose
                );
                if (sent) {
                  await prisma.stripePaymentRequest.update({
                    where: { id: request.id },
                    data: { confirmationEmailAt: new Date() },
                  });
                }
              } catch (error) {
                console.error("Payment confirmation email failed");
              }
            }
          } else {
            await prisma.$transaction(async tx => {
              const current = await tx.stripePaymentRequest.findUnique({
                where: { id: request.id },
              });
              if (current?.status === "OPEN") {
                await tx.stripePaymentRequest.update({
                  where: { id: current.id },
                  data: {
                    status:
                      event.type === "checkout.session.expired"
                        ? "EXPIRED"
                        : "FAILED",
                    activeSlot: null,
                  },
                });
              }
              await tx.stripeWebhookEvent.create({
                data: { id: event.id, eventType: event.type },
              });
            });
          }
        }
        return res.sendStatus(200);
      } catch (error) {
        console.error("Stripe webhook processing failed");
        return res.sendStatus(500);
      }
    }
  );
}

export function registerStripeAdminRoutes(
  app: Express,
  requireAuth: RequestHandler
) {
  app.get(
    "/api/admin/bookings/:id/payment-requests",
    requireAuth,
    async (req, res) => {
      const bookingId = req.params.id;
      if (!bookingId || bookingId.length > 50) return res.sendStatus(400);
      try {
        const [booking, requests] = await Promise.all([
          prisma.booking.findUnique({ where: { id: bookingId } }),
          prisma.stripePaymentRequest.findMany({
            where: { bookingId },
            orderBy: { createdAt: "desc" },
            take: 20,
          }),
        ]);
        if (!booking) return res.sendStatus(404);
        return res.json({
          ready: Boolean(credentials()),
          mode: credentials()?.mode ?? null,
          requests: requests.map(safeRequest),
        });
      } catch {
        return res.sendStatus(503);
      }
    }
  );

  app.post(
    "/api/admin/bookings/:id/payment-requests",
    requireAuth,
    async (req, res) => {
      const bookingId = req.params.id;
      const purpose = req.body?.purpose;
      const amountCents = req.body?.amountCents;
      if (
        !bookingId ||
        bookingId.length > 50 ||
        !["BALANCE", "ASSESSMENT"].includes(purpose) ||
        (purpose === "ASSESSMENT" &&
          (!Number.isSafeInteger(amountCents) || amountCents < 50 || amountCents > 2_500_000))
      )
        return res.status(400).json({ error: "Review the service and amount." });
      const config = credentials();
      if (!config)
        return res.status(503).json({
          error: "Stripe is not configured for this environment yet.",
        });

      try {
        const booking = await prisma.booking.findUnique({
          where: { id: bookingId },
        });
        if (!booking) return res.sendStatus(404);
        if (!booking.email?.trim())
          return res.status(409).json({
            error: "Add the customer's email before sending a secure payment link.",
          });
        if (booking.status === "CANCELLED")
          return res.status(409).json({
            error: "Cancelled requests cannot receive payment links.",
          });

        if (/^paid$/i.test(booking.paymentStatus?.trim() || "") || await prisma.invoice.count({where:{quote:{bookingId},status:{not:"VOIDED"}}}))
          return res.status(409).json({error:"This request is paid or has a linked invoice. Use its invoice payment history."});

        const paid = await prisma.stripePaymentRequest.aggregate({
          where: { bookingId, status: "PAID" },
          _sum: { amountCents: true },
        });
        const previouslyPaid = paid._sum.amountCents || 0;
        let cents: number;
        let description: string;
        if (purpose === "BALANCE") {
          const due = parseCadAmount(booking.quoteAmount);
          if (due === null)
            return res.status(409).json({
              error: "Save a valid fixed CAD quote before requesting the service balance.",
            });
          cents = due - previouslyPaid;
          if (cents < 50)
            return res.status(409).json({
              error: "There is no payable balance. Check the quote and recorded payments.",
            });
          description = `${booking.repairType} — remaining service balance`;
        } else {
          cents = amountCents;
          const due = parseCadAmount(booking.quoteAmount);
          if (due !== null && cents + previouslyPaid > due)
            return res.status(409).json({
              error: "The assessment amount exceeds the remaining quoted balance.",
            });
          description = `${booking.repairType} — inspection or assessment`;
        }

        const slot = bookingId;
        let existing = await prisma.stripePaymentRequest.findUnique({ where: { activeSlot: slot } });
        if (existing && (existing.amountCents !== cents || existing.purpose !== purpose)) {
          return res.status(409).json({
            error: existing.status === "OPEN"
              ? "An active Stripe link already exists for a different amount. Use that link or wait for it to expire before sending a revised amount."
              : "A payment request is already being prepared. Refresh this booking shortly.",
          });
        }
        if (existing?.status === "OPEN" && existing.stripeSessionId) {
          try {
            const remote = await stripeRequest<CheckoutSession>(config, "GET", `/checkout/sessions/${encodeURIComponent(existing.stripeSessionId)}`);
            if (remote.status === "open" && remote.url && remote.amount_total === cents && remote.currency?.toLowerCase() === "cad") {
              let emailSent = Boolean(existing.emailSentAt);
              if (!emailSent && !booking.emailOptOut) emailSent = await sendPaymentEmail(existing, booking);
              return res.json({ request: safeRequest(existing), emailSent, reused: true });
            }
            if (remote.payment_status === "paid" || remote.status === "complete") {
              return res.status(409).json({ error: "Stripe is confirming the existing payment. Refresh this booking shortly." });
            }
            if (remote.status === "expired") {
              existing = await prisma.stripePaymentRequest.update({ where: { id: existing.id }, data: { status: "EXPIRED", activeSlot: null } });
            } else {
              return res.status(409).json({ error: "The existing Stripe request is still active. Refresh this booking shortly." });
            }
          } catch {
            return res.status(503).json({ error: "Could not verify the existing Stripe payment request. Try again shortly." });
          }
        }

        const id = existing?.status === "CREATING" ? existing.id : randomUUID().replaceAll("-", "");
        let paymentRequest: any;
        if (existing?.status === "CREATING") {
          paymentRequest = existing;
        } else {
          try {
            paymentRequest = await prisma.$transaction(async tx=>{
              const current=await tx.booking.findUniqueOrThrow({where:{id:bookingId}});
              if(current.status==="CANCELLED" || current.email!==booking.email || current.quoteAmount!==booking.quoteAmount ||
                current.paymentStatus!==booking.paymentStatus || await tx.invoice.count({where:{quote:{bookingId},status:{not:"VOIDED"}}}))
                throw Error("Refresh this booking");
              return tx.stripePaymentRequest.create({
              data: {
                id,
                bookingId,
                amountCents: cents,
                currency: "CAD",
                purpose,
                description: description.slice(0, 180),
                status: "CREATING",
                activeSlot: slot,
                expiresAt: new Date(Date.now() + 23 * 60 * 60 * 1000),
              },
              });
            });
          } catch {
            return res.status(409).json({ error: "A payment request already exists for this booking. Refresh to review it." });
          }
        }

        try {
          const base = getPublicBaseUrl().replace(/\/$/, "");
          const tracking = booking.customerToken
            ? `${base}/track/${encodeURIComponent(booking.customerToken)}`
            : `${base}/`;
          const expiresAt = Math.floor((paymentRequest.expiresAt?.getTime?.() ?? Date.now() + 23 * 60 * 60 * 1000) / 1000);
          const params = new URLSearchParams({
            mode: "payment",
            customer_email: booking.email.trim().toLowerCase(),
            client_reference_id: booking.id,
            "line_items[0][price_data][currency]": "cad",
            "line_items[0][price_data][unit_amount]": String(cents),
            "line_items[0][price_data][product_data][name]": "FixMyDoor Services payment",
            "line_items[0][price_data][product_data][description]": description.slice(0, 180),
            "line_items[0][quantity]": "1",
            success_url: `${tracking}?payment=processing`,
            cancel_url: `${tracking}?payment=not-completed`,
            expires_at: String(expiresAt),
            "metadata[booking_id]": booking.id,
            "metadata[payment_request_id]": id,
          });
          const checkout = await stripeRequest<CheckoutSession>(
            config,
            "POST",
            "/checkout/sessions",
            params,
            `fmd-payment-${id}`
          );
          if (
            !checkout.id ||
            !checkout.url ||
            checkout.currency?.toLowerCase() !== "cad" ||
            checkout.amount_total !== cents
          )
            throw new Error("Stripe returned an unexpected checkout");

          paymentRequest = await prisma.stripePaymentRequest.update({
            where: { id },
            data: {
              status: "OPEN",
              stripeSessionId: checkout.id,
              checkoutUrl: checkout.url,
              expiresAt: new Date(checkout.expires_at * 1000),
            },
          });
          const emailSent = config.mode !== "live" || booking.emailOptOut
            ? false
            : await sendPaymentEmail(paymentRequest, booking).catch(() => false);
          return res.status(201).json({
            request: safeRequest(paymentRequest),
            emailSent,
            emailSuppressed: config.mode !== "live" || booking.emailOptOut,
            emailSuppressedReason: config.mode !== "live" ? "test_mode" : booking.emailOptOut ? "customer_opt_out" : undefined,
            reused: false,
          });
        } catch (error) {
          await prisma.stripePaymentRequest.update({
            where: { id },
            data: { status: "FAILED", activeSlot: null },
          }).catch(() => undefined);
          console.error("Stripe checkout creation failed");
          return res.status(503).json({
            error: "Stripe could not create the payment request. No payment was taken.",
          });
        }
      } catch {
        return res.status(503).json({ error: "Could not prepare this payment request." });
      }
    }
  );

  app.post(
    "/api/admin/payment-requests/:id/resend",
    requireAuth,
    async (req, res) => {
      const id = req.params.id;
      if (!id || id.length > 80) return res.sendStatus(400);
      try {
        const request = await prisma.stripePaymentRequest.findUnique({
          where: { id },
        });
        if (!request) return res.sendStatus(404);
        const booking = await prisma.booking.findUnique({
          where: { id: request.bookingId },
        });
        if (!booking) return res.sendStatus(404);
        if (booking.emailOptOut || !booking.email?.trim())
          return res.status(409).json({
            error: "Email is stopped for this customer. Copy the secure link instead.",
          });
        if (credentials()?.mode !== "live")
          return res.status(409).json({ error: "Test-mode Stripe links are never emailed to customers." });
        if (request.status !== "OPEN" || !request.checkoutUrl)
          return res.status(409).json({
            error: "Only an open payment request can be resent.",
          });
        const sent = await sendPaymentEmail(request, booking);
        if (!sent)
          return res.status(503).json({ error: "The email provider did not accept the message." });
        return res.json({ emailSent: true });
      } catch {
        return res.status(503).json({ error: "Could not resend the payment email." });
      }
    }
  );

  app.post(
    "/api/admin/payment-requests/:id/send-receipt",
    requireAuth,
    async (req, res) => {
      const id = req.params.id;
      if (!id || id.length > 80) return res.sendStatus(400);
      try {
        const request = await prisma.stripePaymentRequest.findUnique({
          where: { id },
        });
        if (!request || request.status !== "PAID") return res.sendStatus(409);
        if (credentials()?.mode !== "live")
          return res.status(409).json({ error: "Test-mode payment receipts are never emailed to customers." });
        const booking = await prisma.booking.findUnique({
          where: { id: request.bookingId },
        });
        if (!booking) return res.sendStatus(404);
        if (booking.emailOptOut || !booking.email?.trim())
          return res.status(409).json({ error: "Customer email is unavailable." });
        const sent = await emailService.sendPaymentConfirmation(
          toBooking(booking),
          request.amountCents,
          request.purpose
        );
        if (!sent)
          return res.status(503).json({ error: "The email provider did not accept the receipt." });
        await prisma.stripePaymentRequest.update({
          where: { id },
          data: { confirmationEmailAt: new Date() },
        });
        return res.json({ emailSent: true });
      } catch {
        return res.status(503).json({ error: "Could not send the payment receipt." });
      }
    }
  );
}
