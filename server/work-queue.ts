import { complianceRole } from "./compliance";
import type { Express, RequestHandler } from "express";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "./prisma";
import { createHash } from "node:crypto";

type Item = {
  key: string;
  area: "Money" | "Team" | "Business";
  name: string;
  reason: string;
  href: string;
  date?: string;
  cents?: number;
  urgent?: boolean;
};
const change = z
  .object({
    key: z.string().min(1).max(150),
    version: z.iso.datetime().nullable(),
    owner: z.enum(["CEO", "CTO"]),
    due: z.iso.date(),
    done: z.boolean(),
  })
  .strict();
const taskId = (key: string) =>
  "work-" + createHash("sha256").update(key).digest("hex");
export async function workQueue(
  db: Prisma.TransactionClient,
  now = new Date()
) {
  const today = now.toLocaleDateString("en-CA", {
    timeZone: "America/Toronto",
  });
  const horizon = new Date(Date.parse(today) + 30 * 86400000)
    .toISOString()
    .slice(0, 10);
  const items: Item[] = [];
  const quotes = await db.quotation.findMany({
    where: {
      OR: [
        { status: { in: ["DRAFT", "SENT"] } },
        { status: "ACCEPTED", invoice: null },
      ],
    },
    select: {
      id: true,
      status: true,
      expiresOn: true,
      totalCents: true,
      currency: true,
      customer: { select: { name: true } },
    },
  });
  for (const q of quotes) {
    const accepted = q.status === "ACCEPTED";
    items.push({
      key: "quote:" + q.id + ":" + q.status,
      area: "Money",
      name: q.customer.name,
      reason: accepted
        ? "Accepted · review invoicing"
        : q.expiresOn < today
          ? "Expired · review terms"
          : q.status === "DRAFT"
            ? "Finish draft quote"
            : "Awaiting quote response",
      date: accepted ? undefined : q.expiresOn,
      cents: q.currency === "CAD" ? q.totalCents : undefined,
      href: "/admin/commercial#quote/" + q.id,
    });
  }
  const invoices = await db.invoice.findMany({
    where: {
      status: { in: ["DRAFT", "ISSUED", "PARTIALLY_PAID"] },
      currency: "CAD",
    },
    select: {
      id: true,
      status: true,
      number: true,
      totalCents: true,
      paidCents: true,
      dueOn: true,
      customerName: true,
    },
  });
  let outstanding = 0,
    overdue = 0;
  for (const i of invoices) {
    const draft = i.status === "DRAFT",
      cents = i.totalCents - i.paidCents;
    if (cents <= 0) continue;
    const late = !draft && i.dueOn < today;
    if (!draft) outstanding += cents;
    if (late) overdue += cents;
    items.push({
      key: "invoice:" + i.id + ":" + (draft ? "draft" : "balance"),
      area: "Money",
      name: i.customerName,
      reason:
        (draft ? "Review draft" : late ? "Overdue balance" : "Open balance") +
        " · " +
        i.number,
      cents,
      date: draft ? undefined : i.dueOn,
      urgent: late,
      href: "/admin/commercial#invoice/" + i.id,
    });
  }
  const applications = await db.technicianApplication.findMany({
    where: { status: { in: ["NEW", "SCREENING", "INTERVIEW", "ONBOARDING"] } },
    select: { id: true, name: true, status: true, province: true },
  });
  for (const a of applications)
    items.push({
      key: "application:" + a.id + ":" + a.status,
      area: "Team",
      name: a.name,
      reason:
        a.province +
        " · " +
        {
          NEW: "Review application",
          SCREENING: "Screening",
          INTERVIEW: "Interview",
          ONBOARDING: "Qualification review",
        }[a.status],
      href: "/admin/recruitment?stage=" + a.status,
    });
  const techs = await db.technician.findMany({
    select: {
      id: true,
      name: true,
      status: true,
      available: true,
      portalAccount: { select: { status: true } },
      grants: { select: { expiresOn: true } },
      documents: { select: { status: true, expiresOn: true } },
    },
  });
  for (const tech of techs) {
    const reasons: string[] = [];
    if (tech.status !== "APPROVED")
      reasons.push("Status · " + tech.status.toLowerCase());
    if (tech.portalAccount?.status !== "ACTIVE")
      reasons.push("Portal inactive");
    if (!tech.available) reasons.push("Unavailable");
    if (!tech.grants.some(g => g.expiresOn >= today))
      reasons.push("No current service grant");
    if (tech.documents.some(d => d.status === "PENDING"))
      reasons.push("Document review pending");
    if (
      !tech.documents.some(
        d => d.status === "VERIFIED" && (!d.expiresOn || d.expiresOn >= today)
      )
    )
      reasons.push("No current verified documents");
    const date = [
      ...tech.grants,
      ...tech.documents.filter(d => d.status === "VERIFIED"),
    ]
      .flatMap(d =>
        d.expiresOn && d.expiresOn <= horizon ? [d.expiresOn] : []
      )
      .sort()[0];
    if (date)
      reasons.push(
        date < today ? "Review expired records" : "Renewal within 30 days"
      );
    if (reasons.length)
      items.push({
        key: "tech:" + tech.id,
        area: "Team",
        name: tech.name,
        reason: reasons.join(" · "),
        date,
        href: "/admin/commercial?tech=" + tech.id + "#delivery",
      });
  }
  const businesses = await db.customer.findMany({
    where: { category: "Business" },
    select: {
      id: true,
      name: true,
      properties: {
        select: {
          id: true,
          label: true,
          agreements: {
            where: { status: "ACTIVE" },
            select: { id: true, endOn: true },
          },
        },
      },
    },
  });
  for (const c of businesses) {
    if (!c.properties.length)
      items.push({
        key: "business:" + c.id,
        area: "Business",
        name: c.name,
        reason: "Add first property",
        href: "/admin/commercial#customer/" + c.id,
      });
    for (const p of c.properties) {
      const base = {
        area: "Business" as const,
        name: c.name,
        href: "/admin/commercial#property/" + c.id + "/" + p.id,
      };
      if (!p.agreements.length)
        items.push({
          ...base,
          key: "property:" + p.id,
          reason: p.label + " · No active agreement",
        });
      for (const a of p.agreements)
        if (a.endOn <= horizon)
          items.push({
            ...base,
            key: "renew:" + a.id + ":" + a.endOn,
            reason:
              p.label +
              (a.endOn < today
                ? " · Agreement ended"
                : " · Renewal within 30 days"),
            date: a.endOn,
          });
    }
  }
  const tasks = new Map(
    (
      await db.operationsTask.findMany({
        where: { id: { startsWith: "work-" } },
      })
    ).map(t => [t.id, t])
  );
  return {
    today,
    outstanding,
    overdue,
    items: items
      .map(i => {
        const t = tasks.get(taskId(i.key));
        return {
          ...i,
          owner: t?.owner,
          due: t?.due,
          done: t?.done ?? false,
          version: t?.updatedAt.toISOString() ?? null,
        };
      })
      .sort(
        (a, b) =>
          Number(a.done) - Number(b.done) ||
          Number(!!b.urgent) - Number(!!a.urgent) ||
          (a.due || a.date || "9999").localeCompare(
            b.due || b.date || "9999"
          ) ||
          a.name.localeCompare(b.name)
      ),
  };
}

export function registerWorkQueue(app: Express, auth: RequestHandler) {
  const path = "/api/admin/work-queue";
  app.get(path, auth, complianceRole, async (_req, res, next) => {
    try {
      res
        .set("Cache-Control", "private,no-store")
        .json(await workQueue(prisma));
    } catch (e) {
      next(e);
    }
  });
  app.post(path, auth, complianceRole, async (req, res, next) => {
    const parsed = change.safeParse(req.body);
    if (!req.is("application/json") || !parsed.success)
      return void res.sendStatus(400);
    const { key, owner, due, version, done } = parsed.data;
    try {
      const ok = await prisma.$transaction(async tx => {
        const queue = await workQueue(tx);
        const row = queue.items.find(i => i.key === key);
        if (
          !row ||
          version !== row.version ||
          (!done && due < queue.today && due !== row.due)
        )
          return false;
        const id = taskId(key);
        const data = {
          owner,
          due,
          done,
          title: (row.name + " · " + row.reason).slice(0, 150),
        };
        await tx.operationsTask.upsert({
          where: { id },
          create: { id, ...data },
          update: data,
        });
        await tx.auditEvent.create({
          data: {
            actorType: "ADMIN",
            actorId: req.session.adminId!,
            action: done ? "FOLLOW_UP_DONE" : "FOLLOW_UP_SET",
            entityType: "Operations",
            entityId: id,
            metadata: JSON.stringify({ key, owner, due }),
          },
        });
        return true;
      });
      res.sendStatus(ok ? 204 : 409);
    } catch (e) {
      next(e);
    }
  });
}
