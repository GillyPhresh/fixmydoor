import { createHash } from "node:crypto";
import type { Prisma } from "@prisma/client";
import type { Express, RequestHandler } from "express";
import { z } from "zod";
import { prisma } from "./prisma";

export function splitLabour(labour: number, percent: number) {
  if (
    !Number.isSafeInteger(labour) ||
    labour < 1 ||
    labour > 2147483647 ||
    !Number.isInteger(percent) ||
    percent < 0 ||
    percent > 100
  )
    throw Error("Invalid terms");
  const fee = Math.round((labour * percent) / 100);
  return { labour, percent, fee, technician: labour - fee };
}

async function records(
  tx: Prisma.TransactionClient,
  jobId?: string,
  technicianId?: string
) {
  const jobs = await tx.job.findMany({
    where: {
      id: jobId,
      status: "COMPLETED",
      technicianId: technicianId ?? { not: null },
      quote: { invoice: { currency: "CAD", issuedAt: { not: null } } },
    },
    select: {
      id: true,
      reference: true,
      technicianId: true,
      technician: { select: { name: true } },
      quote: {
        select: {
          invoice: {
            select: {
              id: true,
              number: true,
              subtotalCents: true,
              paidCents: true,
              totalCents: true,
              status: true,
              payments: {
                select: { id: true, method: true, cents: true },
                orderBy: { id: "asc" },
              },
            },
          },
        },
      },
    },
    orderBy: { completedAt: "desc" },
  });
  const approvals = await tx.auditEvent.findMany({
    where: {
      entityType: "JobEarnings",
      entityId: technicianId ? { in: jobs.map(j => j.id) } : jobId,
    },
    orderBy: { createdAt: "desc" },
  });
  const payouts = new Set(
    (
      await tx.auditEvent.findMany({
        where: {
          entityType: "PayoutApproval",
          entityId: { in: jobs.map(j => j.id) },
        },
        select: { id: true },
      })
    ).map(r => r.id)
  );
  return jobs.flatMap(job => {
    const i = job.quote.invoice!;
    const prior = approvals.find(a => a.entityId === job.id);
    const eligible =
      i.status === "PAID" &&
      i.totalCents === i.paidCents &&
      i.subtotalCents > 0 &&
      i.payments.every(p =>
        ["CASH", "BANK_TRANSFER", "CHEQUE", "STRIPE", "STRIPE_REFUND"].includes(
          p.method
        )
      ) &&
      i.payments.reduce((n, p) => n + p.cents, 0) === i.paidCents;
    if (!eligible && !prior) return [];
    const token = createHash("sha256")
      .update(JSON.stringify([job.id, job.technicianId, i]))
      .digest("hex");
    const approved =
      prior?.id === "earn-" + token && eligible
        ? (JSON.parse(prior.metadata) as ReturnType<typeof splitLabour>)
        : null;
    return [
      {
        id: job.id,
        job: job.reference,
        name: job.technician?.name,
        invoice: i.number,
        invoiceId: i.id,
        cap: i.subtotalCents,
        token,
        eligible,
        approved,
        approvedOn: approved ? prior!.createdAt.toISOString() : null,
        payoutApproved: !!approved && payouts.has("release-" + token),
        review: !!prior && !approved,
      },
    ];
  });
}

export async function technicianStatement(id: string) {
  if (!id) return [];
  return (await records(prisma, undefined, id))
    .filter(r => r.approved || r.review)
    .map(({ job, approved, review, payoutApproved }) => ({
      job,
      approved,
      review,
      payoutApproved,
    }));
}

export function registerEarnings(app: Express, auth: RequestHandler) {
  const path = "/api/admin/earnings";
  app.get(path, auth, async (_req, res, next) => {
    try {
      res.set("Cache-Control", "no-store").json(await records(prisma));
    } catch (e) {
      next(e);
    }
  });
  app.post(path + "/approval", auth, async (req, res, next) => {
    const input = z
      .object({
        id: z.string().min(1).max(120),
        token: z.string().regex(/^[a-f0-9]{64}$/),
        confirmed: z.literal(true),
      })
      .strict()
      .safeParse(req.body);
    if (!input.success || !req.is("application/json")) {
      res.sendStatus(400);
      return;
    }
    const { id, token } = input.data;
    try {
      const ok = await prisma.$transaction(async tx => {
        const [row] = await records(tx, id);
        if (
          !row?.approved ||
          row.payoutApproved ||
          row.token !== token ||
          !row.eligible ||
          row.approved.technician <= 0
        )
          return false;
        await tx.auditEvent.create({
          data: {
            id: "release-" + token,
            entityType: "PayoutApproval",
            entityId: id,
            actorType: "ADMIN",
            actorId: req.session.adminId!,
            action: "APPROVED_FOR_PAYOUT",
            metadata: JSON.stringify({
              cents: row.approved.technician,
              invoiceId: row.invoiceId,
            }),
          },
        });
        return true;
      });
      res.sendStatus(ok ? 204 : 409);
    } catch (e: any) {
      if (e.code === "P2002") {
        res.sendStatus(409);
        return;
      }
      next(e);
    }
  });
  app.post(path, auth, async (req, res, next) => {
    const input = z
      .object({
        id: z.string().min(1).max(120),
        token: z.string().regex(/^[a-f0-9]{64}$/),
        labour: z.number().int().positive().max(2147483647),
        percent: z.number().int().min(0).max(100),
        agreed: z.literal(true),
      })
      .strict()
      .safeParse(req.body);
    if (!input.success || !req.is("application/json")) {
      res.sendStatus(400);
      return;
    }
    try {
      const { id, token, labour, percent } = input.data;
      const ok = await prisma.$transaction(async tx => {
        const [row] = await records(tx, id);
        if (
          !row?.eligible ||
          row.approved ||
          token !== row.token ||
          labour > row.cap
        )
          return false;
        const split = splitLabour(labour, percent);
        await tx.auditEvent.create({
          data: {
            id: "earn-" + token,
            entityType: "JobEarnings",
            entityId: id,
            actorType: "ADMIN",
            actorId: req.session.adminId!,
            action: "approved",
            metadata: JSON.stringify({
              ...split,
              invoiceId: row.invoiceId,
              technicianId: (await tx.job.findUniqueOrThrow({ where: { id } }))
                .technicianId,
            }),
          },
        });
        return true;
      });
      res.sendStatus(ok ? 204 : 409);
    } catch (e: any) {
      if (e.code === "P2002") {
        res.sendStatus(409);
        return;
      }
      next(e);
    }
  });
}
export type EarningsRow = Awaited<ReturnType<typeof records>>[number];
