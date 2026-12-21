import { createHash } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { tiers } from "../shared/plans";

type DB = Prisma.TransactionClient;
const hash = (s: string) => createHash("sha256").update(s).digest("hex");
export const referralCode = (id: string) =>
  "FMD-" +
  hash("referral:" + id)
    .slice(0, 12)
    .toUpperCase();
const kind = z.enum(["loyalty", "referral", "priority"]);
export const requestBenefit = z
  .object({
    kind,
    index: z.number().int().positive(),
    booking: z.string().min(1).max(100).optional(),
  })
  .strict();
export const decideBenefit = z
  .object({
    id: z.string().regex(/^benefit-[a-f0-9]{64}$/),
    state: z.enum(["approved", "completed", "declined"]),
    reply: z.string().trim().max(1200),
  })
  .strict();
type Info = { kind: z.infer<typeof kind>; index: number; booking?: string };
const normalized = (s: string) => s.trim().toLowerCase();
const phone = (s: string) => s.replace(/\D/g, "").slice(-10);
const identity = (
  a: { phone: string; email: string },
  b: { phone: string; email: string }
) =>
  (!!a.email && normalized(a.email) === normalized(b.email)) ||
  (phone(a.phone).length === 10 && phone(a.phone) === phone(b.phone));
const qualifies = (
  i: {
    status: string;
    currency: string;
    issuedAt: Date | null;
    paidCents: number;
    totalCents: number;
    payments: { cents: number }[];
  } | null
) =>
  !!i &&
  i.status === "PAID" &&
  i.currency === "CAD" &&
  !!i.issuedAt &&
  i.totalCents > 0 &&
  i.totalCents === i.paidCents &&
  i.payments.every(p => p.cents >= 0) &&
  i.payments.reduce((n, p) => n + p.cents, 0) === i.totalCents;
const invoice = {
  select: {
    status: true,
    currency: true,
    issuedAt: true,
    paidCents: true,
    totalCents: true,
    payments: { select: { cents: true } },
  },
};
export async function progress(db: DB, id: string) {
  const person = await db.customer.findUniqueOrThrow({
    where: { id },
    select: { phone: true, email: true },
  });
  const code = referralCode(id);
  const candidates = await db.booking.findMany({
    where: {
      message: { startsWith: "[Code: " + code + "]" },
      status: { not: "CANCELLED" },
      NOT: { customerId: id },
    },
    select: { id: true, email: true, phone: true, customerId: true },
    orderBy: { createdAt: "asc" },
  });
  const ids = [
    ...new Set([
      id,
      ...candidates.flatMap(c => (c.customerId ? [c.customerId] : [])),
    ]),
  ];
  const jobs = await db.job.findMany({
    where: { status: "COMPLETED", quote: { customerId: { in: ids } } },
    select: {
      id: true, completedAt:true, createdAt:true,
      quote: {
        select: {
          customerId: true,
          bookingId: true,
          invoice,
          customer: { select: { email: true, phone: true } },
          booking: { select: { status: true } },
        },
      },
    },
    orderBy: [{ completedAt: "asc" }, { createdAt: "asc" }, { id: "asc" }],
  });
  const paid = jobs.filter(
    j => j.quote.booking?.status !== "CANCELLED" && qualifies(j.quote.invoice)
  );
  const count = paid.filter(j => j.quote.customerId === id).length;
  const earnedDates:Date[]=[];
  const accepted: typeof candidates = [];
  for (const c of candidates) {
    if (identity(person, c) || accepted.some(r => identity(r, c))) continue;
    const first = paid.find(j => j.quote.customerId === c.customerId);
    if (
      first &&
      first.quote.bookingId === c.id &&
      !identity(person, first.quote.customer)
    )
      {accepted.push(c);earnedDates.push(first.completedAt??first.createdAt);}
  }
  const plan = await db.planMembership.findUnique({ where: { slot: id } });
  const tier = tiers.find(t => t.id === plan?.tier);
  const member =
    plan?.owner === id &&
    tier &&
    plan.state === "active" &&
    plan.renews &&
    plan.renews > Date.now() / 1000
      ? { tier: tier.id, until: plan.renews, ends: plan.ends }
      : null;
  const bookings = member
    ? await db.booking.findMany({
        where: { customerId: id, status: "PENDING" },
        select: { id: true, repairType: true },
        orderBy: { createdAt: "desc" },
      })
    : [];
  return { earnedDates,count, code, referred: accepted.length, member, bookings };
}
export async function history(db: DB, customer?: string) {
  const requests = await db.auditEvent.findMany({
    where: { entityType: "BenefitRequest", entityId: customer },
    orderBy: { createdAt: "desc" },
  });
  const events = await db.auditEvent.findMany({
    where: {
      entityType: "BenefitDecision",
      entityId: { in: requests.map(r => r.id) },
    },
  });
  return requests.map(r => {
    const decision =
      events.find(d => d.entityId === r.id && d.action !== "approved") ??
      events.find(d => d.entityId === r.id);
    const info: Info = JSON.parse(r.metadata);
    return {
      ...info,
      id: r.id,
      customer: r.entityId,
      created: r.createdAt,
      state: decision?.action ?? "requested",
      reply: decision ? (JSON.parse(decision.metadata).reply as string) : "",
    };
  });
}
function eligible(p: Awaited<ReturnType<typeof progress>>, info: Info) {
  return info.kind === "priority"
    ? p.bookings.some(b => b.id === info.booking)
    : info.kind === "loyalty"
      ? p.count >= info.index * 3
      : p.referred >= info.index;
}
export async function request(
  db: DB,
  id: string,
  actor: string,
  input: z.infer<typeof requestBenefit>
) {
  const p = await progress(db, id);
  const past = (await history(db, id)).filter(r => r.kind === input.kind);
  const priority = input.kind === "priority";
  if (
    priority !== !!input.booking ||
    (!priority && past.some(r => ["requested", "approved"].includes(r.state)))
  )
    return false;
  const info = { ...input, index: priority ? 1 : past.length + 1 };
  if (input.index !== info.index || !eligible(p, info)) return false;
  const key =
    "benefit-" +
    hash(JSON.stringify([id, input.kind, input.booking ?? info.index]));
  if (past.some(r => r.id === key)) return false;
  await db.auditEvent.create({
    data: {
      id: key,
      entityType: "BenefitRequest",
      entityId: id,
      actorType: "PORTAL",
      actorId: actor,
      action: "requested",
      metadata: JSON.stringify(info),
    },
  });
  return true;
}
export async function decide(
  db: DB,
  actor: string,
  input: z.infer<typeof decideBenefit>
) {
  const r = await db.auditEvent.findUnique({ where: { id: input.id } });
  if (!r || r.entityType !== "BenefitRequest") return false;
  const current = (await history(db, r.entityId)).find(i => i.id === r.id)!;
  if (
    input.state === "completed"
      ? current.state !== "approved"
      : input.state === "approved"
        ? current.state !== "requested"
        : !["approved", "requested"].includes(current.state)
  )
    return false;
  if (input.state !== "approved" && input.reply.length < 5) return false;
  if (
    input.state !== "declined" &&
    !eligible(await progress(db, r.entityId), current)
  ) {
    if (
      input.state !== "completed" ||
      current.kind !== "priority" ||
      !(await db.booking.count({
        where: {
          id: current.booking,
          customerId: r.entityId,
          status: "CONFIRMED",
        },
      }))
    )
      return false;
  }
  await db.auditEvent.create({
    data: {
      id: input.id + (input.state === "approved" ? "-approve" : "-close"),
      entityType: "BenefitDecision",
      entityId: r.id,
      actorType: "ADMIN",
      actorId: actor,
      action: input.state,
      metadata: JSON.stringify({ reply: input.reply }),
    },
  });
  return true;
}
