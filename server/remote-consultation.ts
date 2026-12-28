import type { Prisma } from "@prisma/client";

export const assessmentInvoice = {
  id: true, status: true, currency: true, paidCents: true, totalCents: true,
  attempts: {
    where: { status: "SUCCEEDED", provider: "STRIPE", currency: "CAD" },
    select: { cents: true, refundedCents: true, paymentIntentId: true },
  },
} as const;

type Invoice = Prisma.InvoiceGetPayload<{ select: typeof assessmentInvoice }>;

// Only settled platform checkouts count. Manual receipts and test checkouts
// must never unlock a live meeting.
export function stripePaid(invoice?: Invoice | null) {
  return !!invoice && invoice.status === "PAID" && invoice.currency === "CAD" &&
    invoice.totalCents > 0 && invoice.paidCents === invoice.totalCents &&
    invoice.attempts.every(a => !!a.paymentIntentId && a.cents > 0 && a.refundedCents === 0) &&
    invoice.attempts.reduce((sum, a) => sum + a.cents, 0) === invoice.totalCents;
}

export const callLength = 20 * 60000;
type Tx = Prisma.TransactionClient;

export async function callAvailable(tx: Tx, bookingId: string, start: Date, meetingUrl?: string) {
  return !(await tx.remoteConsultation.findFirst({
    where: {
      bookingId: { not: bookingId },
      OR: [
        ...(meetingUrl ? [{ meetingUrl }] : []),
        {
          completedAt: null,
          booking: { status: { in: ["CONFIRMED", "IN_PROGRESS"] } },
          scheduledAt: { gt: new Date(+start - callLength), lt: new Date(+start + callLength) },
        },
      ],
    },
    select: { bookingId: true },
  }));
}

export async function scheduleNotices(tx: Tx, bookingId: string, start: Date) {
  await tx.bookingNotice.updateMany({
    where: { bookingId, status: { startsWith: "REMOTE_" }, state: { in: ["queued", "awaiting"] } },
    data: { state: "skipped" },
  });
  const appointment = start.toISOString();
  const confirmation = await tx.bookingNotice.create({
    data: { bookingId, status: "REMOTE_CONFIRMATION", appointment },
  });
  for (const hours of [24, 2]) {
    const nextAt = new Date(+start - hours * 3600000);
    if (+nextAt <= Date.now() + 30 * 60000) continue;
    await tx.bookingNotice.create({
      data: { bookingId, status: "REMOTE_REMINDER_" + hours + "H", appointment, nextAt },
    });
  }
  return confirmation.id;
}
