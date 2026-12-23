import { createHash } from "node:crypto";
import { prisma } from "./prisma";
import { managementPush } from "./booking-alerts";
import type { Express } from "express";
import { z } from "zod";
import type { signals } from "./tenders";
const links: Record<string, [string, string, string]> = {
  candidates: [
    "New technician applications",
    "Nouvelles candidatures",
    "/admin/opportunities?view=leads",
  ],
  leads: [
    "Imported opportunities to review",
    "Pistes importées à vérifier",
    "/admin/opportunities?view=leads",
  ],
  drafts: [
    "Opt-in drafts ready for review",
    "Brouillons avec consentement",
    "/admin/opportunities?view=drafts",
  ],
  failures: [
    "Outreach delivery needs review",
    "Envois à vérifier",
    "/admin/opportunities?view=schedule",
  ],
  replies: [
    "Follow-up email needs review",
    "Suivi à vérifier",
    "/admin/opportunities?view=leads",
  ],
  tenders: [
    "Open tenders",
    "Appels d’offres ouverts",
    "/admin/opportunities?view=tenders",
  ],
  deadline: [
    "Tenders closing within two days",
    "Appels d’offres à échéance proche",
    "/admin/opportunities?view=tenders",
  ],
  outage: [
    "Tender feed unavailable",
    "Flux d’appels d’offres indisponible",
    "/admin/opportunities?view=tenders",
  ],
  messages: [
    "Unread support messages",
    "Messages non lus",
    "/admin?tab=business",
  ],
  billing: [
    "Billing delivery failures",
    "Échecs d’envoi de factures",
    "/admin?tab=recovery",
  ],
  quotes: [
    "Accepted quotes awaiting an invoice",
    "Devis acceptés à facturer",
    "/admin?tab=pipeline",
  ],
  tasks: [
    "Open tasks due today or overdue",
    "Tâches à traiter",
    "/admin?tab=business",
  ],
  reports: [
    "Recent service reports",
    "Signalements récents",
    "/admin/commercial",
  ],
  payments: [
    "Failed checkout attempts on unpaid invoices",
    "Échecs de paiement sur factures ouvertes",
    "/admin?tab=payments",
  ],
};
export function digest(keys: string[]) {
  return createHash("sha256")
    .update(JSON.stringify([...new Set(keys)].sort()))
    .digest("hex");
}
export async function collect(
  feed: ReturnType<typeof signals>,
  fresh: string[],
  push = managementPush
) {
  const now = new Date(),
    recent = { gte: new Date(+now - 86400000) },
    day = new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Toronto",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(now);
  const [apps, events, messages, bills, quotes, tasks, reports, payments] =
    await Promise.all([
      prisma.technicianApplication.findMany({
        where: { status: "NEW" },
        select: { id: true },
      }),
      prisma.auditEvent.findMany({
        where: {
          entityType: { in: ["Discovery", "Outreach", "LeadReply", "Signal"] },
        },
        select: {
          entityType: true,
          entityId: true,
          action: true,
          createdAt: true,
          metadata: true,
        },
      }),
      prisma.supportMessage.findMany({
        where: { staff: false, readAt: null },
        select: { id: true },
      }),
      prisma.billingNotice.findMany({
        where: { state: "failed", createdAt: recent },
        select: { id: true },
      }),
      prisma.quotation.findMany({
        where: { status: "ACCEPTED", invoice: null },
        select: { id: true },
      }),
      prisma.operationsTask.findMany({
        where: { done: false, due: { lte: day } },
        select: { id: true },
      }),
      prisma.complianceEntry.findMany({
        where: { kind: "REPORT", createdAt: recent },
        select: { id: true },
      }),
      prisma.paymentAttempt.findMany({
        where: {
          status: "FAILED",
          invoice: { status: { in: ["ISSUED", "PARTIALLY_PAID"] } },
        },
        select: { invoiceId: true },
      }),
    ]);
  const ids = (rows: { id: string | number }[]) => rows.map(r => String(r.id));
  const find = (type: string, action: string) =>
    events.filter(e => e.entityType === type && e.action === action);
  const reviewed = new Set(find("Discovery", "REVIEWED").map(e => e.entityId));
  const groups: Record<string, string[]> = {
    candidates: ids(apps),
    drafts: fresh,
    messages: ids(messages),
    billing: ids(bills),
    quotes: ids(quotes),
    tasks: ids(tasks),
    reports: ids(reports),
    payments: [...new Set(payments.map(p => p.invoiceId))],
    leads: find("Discovery", "FOUND")
      .filter(
        e => !reviewed.has(e.entityId) && +now - +e.createdAt < 14 * 86400000
      )
      .map(e => e.entityId),
    failures: find("Outreach", "REVIEW").map(e => e.entityId),
    replies: find("LeadReply", "REVIEW").map(e => e.entityId),
  };
  if (!feed.loading) {
    groups.outage = feed.failed ? ["offline"] : [];
    if (!feed.failed) {
      groups.tenders = ids(feed.rows);
      groups.deadline = ids(
        feed.rows.filter(
          t =>
            t.close >= day &&
            t.close <= new Date(+now + 172800000).toISOString().slice(0, 10)
        )
      );
    }
  }
  const changed: string[] = [];
  for (const [key, items] of Object.entries(groups)) {
    const prev = events.find(
      e => e.entityType === "Signal" && e.entityId === key
    );
    const version = digest(items);
    if (prev && JSON.parse(prev.metadata).version === version) continue;
    const data = {
      metadata: JSON.stringify({ version, count: items.length }),
      createdAt: now,
    };
    if (prev) {
      const updated = await prisma.auditEvent.updateMany({
        where: { id: "signal-" + key, metadata: prev.metadata },
        data,
      });
      if (
        updated.count &&
        items.length &&
        items.length >= JSON.parse(prev.metadata).count
      )
        changed.push(key);
    } else
      await prisma.auditEvent.create({
        data: {
          id: "signal-" + key,
          actorType: "SYSTEM",
          actorId: "monitor",
          entityType: "Signal",
          entityId: key,
          action: "CURRENT",
          ...data,
        },
      });
  }
  if (changed.length) {
    const [title, fr, url] = links[changed[0]];
    await push(
      changed.length === 1
        ? { title, fr, url }
        : {
            title: "Management updates to review",
            fr: "Suivis de gestion à consulter",
            url: "/admin/notify",
          }
    );
  }
}
export function registerSignals(app: Express, path: string) {
  app.get(path, async (req, res) => {
    const seen = await prisma.auditEvent.findUnique({
      where: { id: "signal-seen-" + req.session.adminId },
    });
    const rows = await prisma.auditEvent.findMany({
      where: { entityType: "Signal" },
      orderBy: { createdAt: "desc" },
    });
    res.json({
      rows: rows
        .filter(r => links[r.entityId])
        .map(r => {
          const [title, fr, url] = links[r.entityId];
          return {
            title,
            fr,
            url,
            count: JSON.parse(r.metadata).count,
            at: r.createdAt,
            unread: !seen || r.createdAt > seen.createdAt,
          };
        })
        .filter(x => x.count > 0),
    });
  });
  app.post(path, async (req, res) => {
    const actorId = req.session.adminId;
    const stamp = z.iso.datetime().safeParse(req.body?.through);
    if (
      !actorId ||
      !req.is("application/json") ||
      !stamp.success ||
      Date.parse(stamp.data) > Date.now()
    )
      return void res.sendStatus(400);
    const id = "signal-seen-" + actorId,
      createdAt = new Date(stamp.data);
    await prisma.auditEvent.upsert({
      where: { id },
      update: { createdAt },
      create: {
        id,
        actorId,
        actorType: "ADMIN",
        entityType: "SignalRead",
        entityId: actorId,
        action: "READ",
        createdAt,
      },
    });
    res.sendStatus(204);
  });
}
