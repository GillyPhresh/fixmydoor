import { prisma } from "./prisma";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import type { Express, RequestHandler } from "express";
type Tx = Prisma.TransactionClient;
export const choice = z.enum([
  "full",
  "help",
  "link",
  "arrival",
  "completion",
  "deposit",
]);
const rules = z
  .object({
    percent: z.number().int().min(10).max(90),
    limit: z.number().int().min(0).max(200),
    enabled: z.boolean(),
  })
  .strict();
export async function policy(tx: Tx) {
  const row = await tx.auditEvent.findFirst({
    where: { entityType: "RecoveryRules" },
    orderBy: { createdAt: "desc" },
  });
  return row
    ? rules.parse(JSON.parse(row.metadata))
    : { percent: 25, limit: 200, enabled: true };
}
export async function state(tx: Tx, id: string) {
  const events = await tx.auditEvent.findMany({
    where: { entityType: "Recovery", entityId: id },
    orderBy: { createdAt: "desc" },
  });
  return {
    events,
    stop: events.some(e => e.action === "stop"),
    approved: events.find(e => e.action.startsWith("approve-")),
    request: events.find(e =>
      ["arrival", "completion", "help", "link"].includes(e.action)
    )?.action,
  };
}
type Bill = {
  id: string;
  totalCents: number;
  paidCents: number;
  status: string;
  createdBy: string;
};
function eligible(i: Bill, mode?: string | null) {
  return (
    i.createdBy === "fixed-service" &&
    mode === "ONSITE" &&
    i.status === "ISSUED" &&
    !i.paidCents
  );
}
export async function deferred(tx: Tx, i: Bill, mode?: string | null) {
  if (!eligible(i, mode)) return false;
  const a = (await state(tx, i.id)).approved;
  return (
    !!a &&
    a.metadata === String(i.totalCents) &&
    !(await tx.invoicePayment.count({ where: { invoiceId: i.id } }))
  );
}
export async function schedule(
  tx: Tx,
  i: Bill,
  b: { visitMode: string; customerConsent: boolean; emailOptOut: boolean },
  actorId: string,
  method: z.infer<typeof choice>,
  expected: number | undefined,
  quoteId: string,
  dueOn: string
) {
  const p = await policy(tx);
  if (method === "link" && (!b.customerConsent || b.emailOptOut)) throw Error();
  if (method === "arrival" || method === "completion") {
    if (!eligible(i, b.visitMode) || i.totalCents >= p.limit * 100)
      throw Error();
  }
  if (method === "deposit") {
    if (
      !eligible(i, b.visitMode) ||
      !p.enabled ||
      i.totalCents < 20000 ||
      i.totalCents > 50000 ||
      expected !== Math.round((i.totalCents * p.percent) / 100)
    )
      throw Error();
    await tx.quotationDeposit.create({
      data: {
        quoteId,
        dueOn,
        amountCents: expected,
        basisPoints: p.percent * 100,
        agreedTermsReference: "Checkout deposit • balance on completion",
        createdBy: actorId,
      },
    });
  }
  await tx.auditEvent.create({
    data: {
      actorId,
      actorType: "CUSTOMER",
      entityType: "Recovery",
      entityId: i.id,
      action: method,
      metadata: String(i.totalCents),
    },
  });
  const steps: [string, number][] = [["office", 1440]];
  if (method === "arrival" || method === "completion" || method === "help")
    steps.push(["request", 0]);
  if (b.customerConsent && !b.emailOptOut) {
    if (method === "link") steps.push(["link", 0]);
    if (!["arrival", "completion", "help"].includes(method))
      steps.push(["help", 15], ["options", 180], ["final", 2880]);
  }
  for (const [key, min] of steps)
    await tx.billingNotice.create({
      data: {
        invoiceId: i.id,
        id:
          key === "final"
            ? "auto-" + i.id + "-0"
            : "recover-" + key + "-" + i.id,
        kind: ["request", "office"].includes(key) ? "Office" : "Retry",
        nextAt: new Date(Date.now() + min * 60000),
      },
    });
}
export async function queueLink(
  tx: Tx,
  id: string,
  actorId: string,
  actorType: string
) {
  const i = await tx.invoice.findFirstOrThrow({
    where: {
      ...open,
      id,
      quote: {
        ...open.quote,
        booking: {
          status: { not: "CANCELLED" },
          customerConsent: true,
          emailOptOut: false,
        },
      },
    },
  });
  if (
    (await state(tx, id)).stop ||
    i.paidCents >= i.totalCents ||
    (await tx.billingNotice.count({
      where: {
        invoiceId: id,
        kind: "Retry",
        OR: [
          { state: "accepted", nextAt: { gt: new Date(Date.now() - 600000) } },
          {
            id: { startsWith: "manual-" },
            createdAt: { gt: new Date(Date.now() - 600000) },
          },
        ],
      },
    }))
  )
    throw Error();
  await tx.billingNotice.create({
    data: {
      id: "manual-" + id + "-" + Math.floor(Date.now() / 600000),
      invoiceId: id,
      kind: "Retry",
    },
  });
  await tx.auditEvent.create({
    data: {
      actorType,
      actorId,
      entityType: "Recovery",
      entityId: id,
      action: "resend",
    },
  });
}
export function registerRecovery(app: Express, auth: RequestHandler) {
  const path = "/api/admin/recovery";
  app.get("/api/collection-policy", async (req, res) => {
    res.json(await policy(prisma));
  });
  app.get(path, auth, async (req, res) => {
    const p = await policy(prisma);
    const rows = await prisma.invoice.findMany({
      where: open,
      select: {
        id: true,
        number: true,
        customerName: true,
        totalCents: true,
        paidCents: true,
        createdBy: true,
        issuedAt: true,
        status: true,
        quote: {
          select: {
            booking: {
              select: {
                email: true,
                phone: true,
                customerConsent: true,
                emailOptOut: true,
                visitMode: true,
              },
            },
            depositRequest: { select: { amountCents: true } },
          },
        },
        attempts: { select: { status: true } },
        payments: { select: { id: true }, take: 1 },
      },
      orderBy: { issuedAt: "desc" },
      take: 200,
    });
    const ids = rows.map(i => i.id);
    const notices = await prisma.billingNotice.findMany({
      where: { invoiceId: { in: ids } },
      orderBy: { createdAt: "desc" },
    });
    const events = await prisma.auditEvent.findMany({
      where: { entityType: "Recovery", entityId: { in: ids } },
      orderBy: { createdAt: "desc" },
    });
    res.set("Cache-Control", "no-store").json({
      policy: p,
      rows: rows.map(i => {
        const b = i.quote.booking!;
        const history = events.filter(e => e.entityId === i.id);
        return {
          id: i.id,
          name: i.customerName,
          number: i.number,
          phone: b.phone,
          email: b.email,
          total: i.totalCents,
          due: i.totalCents - i.paidCents,
          when: i.issuedAt,
          eligible:
            eligible(i, b.visitMode) &&
            i.totalCents < p.limit * 100 &&
            !i.payments.length &&
            !i.quote.depositRequest,
          mail: b.customerConsent && !b.emailOptOut,
          history: history.map(e => ({ action: e.action, at: e.createdAt })),
          attempts: i.attempts.map(a => a.status),
          notices: notices
            .filter(n => n.invoiceId === i.id)
            .map(n => ({
              kind: n.kind,
              state: n.state,
              at: n.state === "queued" ? n.nextAt : n.createdAt,
            })),
        };
      }),
    });
  });
  app.post(path, auth, async (req, res) => {
    try {
      if (!req.is("application/json")) throw Error();
      const actorId = req.session.adminId!;
      if (!actorId) throw Error();
      const body = z
        .union([
          z.object({ policy: rules, expected: rules }).strict(),
          z
            .object({
              id: z.string(),
              due: z.number().int(),
              action: z.enum([
                "resend",
                "stop",
                "approve-arrival",
                "approve-completion",
              ]),
            })
            .strict(),
        ])
        .parse(req.body);
      await prisma.$transaction(async tx => {
        if ("policy" in body) {
          const current = await policy(tx);
          if (
            current.enabled !== body.expected.enabled ||
            current.limit !== body.expected.limit ||
            current.percent !== body.expected.percent
          )
            throw Error("Refresh payment settings");
          await tx.auditEvent.create({
            data: {
              actorId,
              actorType: "ADMIN",
              entityType: "RecoveryRules",
              entityId: "default",
              action: "settings",
              metadata: JSON.stringify(body.policy),
            },
          });
          return;
        }
        const { id, action, due } = body;
        const i = await tx.invoice.findFirstOrThrow({
          where: { ...open, id },
          include,
        });
        if (due <= 0 || i.totalCents - i.paidCents !== due) throw Error();
        if (action === "resend") return queueLink(tx, id, actorId, "ADMIN");
        if (
          action !== "stop" &&
          (!eligible(i, i.quote.booking?.visitMode) ||
            i.totalCents >= (await policy(tx)).limit * 100 ||
            i.payments.length ||
            i.quote.depositRequest ||
            (await state(tx, id)).approved)
        )
          throw Error();
        await tx.auditEvent.create({
          data: {
            actorType: "ADMIN",
            actorId,
            entityType: "Recovery",
            entityId: id,
            action,
            metadata: String(i.totalCents),
          },
        });
        if (
          action !== "stop" &&
          i.quote.booking?.customerConsent &&
          !i.quote.booking.emailOptOut
        ) {
          await tx.billingNotice.create({
            data: { id: "terms-" + id, invoiceId: id, kind: "Terms" },
          });
        }
      });
      res.json({ ok: true });
    } catch {
      res.sendStatus(409);
    }
  });
}
const include = {
  quote: { include: { booking: true, depositRequest: true } },
  attempts: { select: { status: true } },
  payments: true,
} as const;
const open = {
  status: { in: ["ISSUED", "PARTIALLY_PAID"] },
  quote: { status: "ACCEPTED", booking: { status: { not: "CANCELLED" } } },
  payments: { none: { cents: { lt: 0 } } },
};
export async function requestHelp(
  tx: Tx,
  id: string,
  action: "help" | "stop" | "arrival" | "completion"
) {
  const i = await tx.invoice.findFirstOrThrow({
    where: { ...open, id },
    include,
  });
  if (action === "arrival" || action === "completion") {
    const flow = await state(tx, id);
    if (
      !eligible(i, i.quote.booking?.visitMode) ||
      i.totalCents >= (await policy(tx)).limit * 100 ||
      i.payments.length ||
      i.quote.depositRequest ||
      flow.approved ||
      ["arrival", "completion"].includes(flow.request || "")
    )
      throw Error();
  }
  await tx.auditEvent.upsert({
    where: { id: "guest-" + action + "-" + id },
    update: {},
    create: {
      id: "guest-" + action + "-" + id,
      actorType: "CUSTOMER",
      actorId: "invoice-link",
      action,
      entityType: "Recovery",
      entityId: id,
    },
  });
  if (action !== "stop")
    await tx.billingNotice.upsert({
      where: { id: "recover-request-" + id },
      update: {},
      create: { id: "recover-request-" + id, invoiceId: id, kind: "Office" },
    });
}
