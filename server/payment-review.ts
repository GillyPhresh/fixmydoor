import type { Express, RequestHandler } from "express";
import { prisma } from "./prisma";
import { complianceRole } from "./compliance";

type Bill = {
  status: string;
  totalCents: number;
  paidCents: number;
  payments: { cents: number }[];
  attempts: { status: string; refundedCents: number }[];
  quote: { depositRequest: { amountCents: number; dueOn: string } | null };
};
export function reviewBill(b: Bill, today: string) {
  const net = b.payments.reduce((sum, p) => sum + p.cents, 0);
  const refunds = b.payments.reduce((sum, p) => sum + Math.max(0, -p.cents), 0);
  const pending = b.attempts.filter(a => a.status === "PENDING").length;
  const flags: string[] = [];
  if (net !== b.paidCents) flags.push("ledger");
  if (
    b.paidCents < 0 ||
    b.paidCents > b.totalCents ||
    (b.status === "PAID" && b.paidCents !== b.totalCents) ||
    (b.status === "PARTIALLY_PAID" &&
      (b.paidCents <= 0 || b.paidCents >= b.totalCents)) ||
    (b.status === "ISSUED" && b.paidCents !== 0)
  )
    flags.push("status");
  if (pending > 1 || (pending && b.paidCents >= b.totalCents))
    flags.push("checkout");
  const d = b.quote.depositRequest;
  if (d && (d.amountCents <= 0 || d.amountCents > b.totalCents))
    flags.push("terms");
  const remaining = d
    ? Math.min(
        Math.max(0, d.amountCents - b.paidCents),
        Math.max(0, b.totalCents - b.paidCents)
      )
    : 0;
  const deposit = d
    ? { ...d, remaining, late: remaining > 0 && d.dueOn < today }
    : null;
  return {
    net,
    refunds,
    pending,
    flags,
    deposit,
    hasRefund: refunds > 0 || b.attempts.some(a => a.refundedCents > 0),
  };
}
export function registerPaymentReview(app: Express, auth: RequestHandler) {
  app.get(
    "/api/admin/payment-review",
    auth,
    complianceRole,
    async (_, res, next) => {
      try {
        const today = new Date().toISOString().slice(0, 10);
        const [bills, notices] = await prisma.$transaction([
          prisma.invoice.findMany({
            where: {
              currency: "CAD",
              status: { in: ["ISSUED", "PARTIALLY_PAID", "PAID"] },
            },
            orderBy: { createdAt: "desc" },
            select: {
              id: true,
              number: true,
              customerName: true,
              status: true,
              totalCents: true,
              paidCents: true,
              quote: {
                select: {
                  depositRequest: {
                    select: { amountCents: true, dueOn: true },
                  },
                },
              },
              payments: { select: { cents: true } },
              attempts: { select: { status: true, refundedCents: true } },
            },
          }),
          prisma.billingNotice.findMany({
            orderBy: { createdAt: "desc" },
            select: {
              invoiceId: true,
              kind: true,
              state: true,
              createdAt: true,
              nextAt: true,
              attempts: true,
            },
          }),
        ]);
        const byInvoice = new Map<string, typeof notices>();
        for (const n of notices) {
          const list = byInvoice.get(n.invoiceId) ?? [];
          list.push(n);
          byInvoice.set(n.invoiceId, list);
        }
        const rows = bills.map(b => {
          const { id, number, customerName, status, totalCents, paidCents } = b;
          return {
            id,
            number,
            customerName,
            status,
            totalCents,
            paidCents,
            ...reviewBill(b, today),
            notices: byInvoice.get(id) ?? [],
          };
        });
        res.set("Cache-Control", "private,no-store").json({ today, rows });
      } catch (e) {
        next(e);
      }
    }
  );
}
