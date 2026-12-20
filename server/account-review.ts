import type { Express, RequestHandler } from "express";
import { prisma } from "./prisma";
import { complianceRole } from "./compliance";
import { local } from "../shared/appointment";

type Bill = {
  status: string;
  currency: string;
  totalCents: number;
  paidCents: number;
  dueOn: string;
};
export function aging(b: Bill, today: string) {
  const cents =
    b.currency === "CAD" && ["ISSUED", "PARTIALLY_PAID"].includes(b.status)
      ? Math.max(0, b.totalCents - b.paidCents)
      : 0;
  const days = (Date.parse(today) - Date.parse(b.dueOn)) / 86400000;
  const band = days > 60 ? 3 : days > 30 ? 2 : days > 0 ? 1 : 0;
  return { cents, band };
}
const today = () => local(new Date(), "America/Toronto").slice(0, 10);
const billFields = {
  status: true,
  currency: true,
  totalCents: true,
  paidCents: true,
  dueOn: true,
  number: true,
} as const;
export function registerAccountReview(app: Express, auth: RequestHandler) {
  const path = "/api/admin/account-review";
  app.get(path, auth, complianceRole, async (_, res, next) => {
    try {
      const asOf = today();
      const [customers, unlinked] = await prisma.$transaction([
        prisma.customer.findMany({
          orderBy: [{ name: "asc" }, { id: "asc" }],
          select: {
            id: true,
            name: true,
            category: true,
            properties: { select: { city: true } },
            bookings: { select: { city: true, status: true } },
            quotations: { select: { invoice: { select: billFields } } },
          },
        }),
        prisma.booking.findMany({
          where: {
            customerId: null,
            status: { in: ["PENDING", "CONFIRMED", "IN_PROGRESS"] },
          },
          orderBy: { createdAt: "desc" },
          select: {
            id: true,
            name: true,
            city: true,
            status: true,
            repairType: true,
          },
        }),
      ]);
      const accounts = customers.map(
        ({ bookings, properties, quotations, ...customer }) => {
          const bands = [0, 0, 0, 0],
            numbers: string[] = [];
          for (const { invoice } of quotations)
            if (invoice) {
              const { band, cents } = aging(invoice, asOf);
              bands[band] += cents;
              numbers.push(invoice.number);
            }
          return {
            ...customer,
            bands,
            numbers,
            cities: [
              ...new Set(
                [...properties, ...bookings].map(x => x.city).filter(Boolean)
              ),
            ],
            active: bookings.filter(b =>
              ["PENDING", "CONFIRMED", "IN_PROGRESS"].includes(b.status)
            ).length,
          };
        }
      );
      res
        .set("Cache-Control", "private,no-store")
        .json({ asOf, accounts, unlinked });
    } catch (e) {
      next(e);
    }
  });
  app.get(path + "/:id", auth, complianceRole, async (req, res, next) => {
    try {
      const asOf = today();
      const row = await prisma.customer.findUnique({
        where: { id: String(req.params.id) },
        select: {
          id: true,
          name: true,
          bookings: {
            select: {
              id: true,
              createdAt: true,
              status: true,
              repairType: true,
              city: true,
            },
          },
          quotations: {
            select: {
              id: true,
              status: true,
              createdAt: true,
              totalCents: true,
              currency: true,
              invoice: {
                select: {
                  ...billFields,
                  id: true,
                  createdAt: true,
                  payments: { select: { createdAt: true, cents: true } },
                },
              },
            },
          },
        },
      });
      if (!row) return void res.sendStatus(404);
      type Entry = {
        kind: string;
        date: Date;
        id: string;
        status?: string;
        title?: string;
        cents?: number;
        currency?: string;
        due?: string;
        balance?: number;
        band?: number;
      };
      const events: Entry[] = row.bookings.map(b => ({
        kind: "booking",
        id: b.id,
        date: b.createdAt,
        status: b.status,
        title: [b.repairType, b.city].filter(Boolean).join(" · "),
      }));
      for (const q of row.quotations) {
        events.push({
          kind: "quote",
          id: q.id,
          date: q.createdAt,
          status: q.status,
          cents: q.totalCents,
          currency: q.currency,
        });
        const i = q.invoice;
        if (!i) continue;
        const { cents, band } = aging(i, asOf);
        events.push({
          kind: "invoice",
          id: i.id,
          date: i.createdAt,
          title: i.number,
          status: i.status,
          cents: i.totalCents,
          currency: i.currency,
          due: i.dueOn,
          balance: cents,
          band,
        });
        for (const p of i.payments)
          events.push({
            kind: "payment",
            id: i.id,
            date: p.createdAt,
            title: i.number,
            cents: p.cents,
            currency: i.currency,
          });
      }
      res
        .set("Cache-Control", "private,no-store")
        .json({
          id: row.id,
          name: row.name,
          asOf,
          events: events.sort((a, b) => +b.date - +a.date),
        });
    } catch (e) {
      next(e);
    }
  });
}
