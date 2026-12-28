import { createHash } from "node:crypto";
import { prisma } from "./prisma";
import { managementPush } from "./booking-alerts";
import type { Express } from "express";
import { z } from "zod";
import type { signals } from "./tenders";
const links: Record<string, [string, string, string]> = {
  approvals: ["Materials request ready for approval", "Demande de matériel à autoriser", "/admin/commercial#delivery"],
  cash: ["Materials payment needs reconciliation","Paiement de matériel à vérifier","/admin/commercial#delivery"],
  proof: ["Job completion ready for review","Fin des travaux à vérifier","/admin/commercial#delivery"],
  assignment: ["Jobs need a technician","Interventions à affecter","/admin/commercial#delivery"],
  expired: ["Technician response overdue","Réponse du technicien en retard","/admin/commercial#delivery"],
  documents: ["Technician documents to review","Documents de techniciens à vérifier","/admin/commercial#delivery"],
  consultation: ["Video consultation needs a meeting link","Lien de visioconférence à ajouter","/admin/commercial#remote"],
  candidates: [
    "New technician applications",
    "Nouvelles candidatures",
    "/admin/recruitment",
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
    "/admin?inbox=1",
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
    "/admin/commercial#overview",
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
  fresh: string[]|null,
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
  const [apps, events, messages, bills, quotes, tasks, reports, payments, materials, jobs, docs, remote] =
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
        select: { id: true, accountId: true },
      }),
      prisma.billingNotice.findMany({
        where: { state: "failed", createdAt: recent },
        select: { id: true, invoiceId:true },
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
      prisma.jobMaterialCashApproval.findMany({
        where:{OR:[{status:"CUSTOMER_CONSENTED",tokenExpiresAt:{gt:now},job:{status:"IN_PROGRESS"}},{status:"COLLECTED"}]},
        select:{id:true,status:true,job:{select:{quoteId:true}}}
      }),
      prisma.job.findMany({
        where:{OR:[{status:{in:["COMPLETION_SUBMITTED","REVIEW"]}},{technicianId:null,status:"READY"},
          {status:{in:["ASSIGNED","SCHEDULED"]},technicianResponse:"PENDING",technicianResponseDueAt:{lte:now}}]},
        select:{id:true,quoteId:true,status:true}
      }),
      prisma.technicianDocument.findMany({where:{status:"PENDING"},select:{id:true,technicianId:true}}),
      prisma.remoteConsultation.findMany({where:{scheduledAt:{gt:now},meetingUrl:"",completedAt:null,booking:{status:"CONFIRMED"}},select:{bookingId:true}}),
    ]);
  const ids = (rows: { id: string | number }[]) => rows.map(r => String(r.id));
  const find = (type: string, action: string) =>
    events.filter(e => e.entityType === type && e.action === action);
  const reviewed = new Set(find("Discovery", "REVIEWED").map(e => e.entityId));
  const groups: Record<string, string[]> = {
    approvals: ids(materials.filter(m=>m.status==="CUSTOMER_CONSENTED")),
    cash: ids(materials.filter(m=>m.status==="COLLECTED")),
    proof: ids(jobs.filter(j=>["COMPLETION_SUBMITTED","REVIEW"].includes(j.status))),
    assignment: ids(jobs.filter(j=>j.status==="READY")),
    expired: ids(jobs.filter(j=>["ASSIGNED","SCHEDULED"].includes(j.status))),
    documents: ids(docs),
    consultation: remote.map(r=>r.bookingId),
    candidates: ids(apps),
    ...(fresh?{drafts:fresh}:{}),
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
  const changed: {title:string;fr:string;url:string}[] = [];
  const destination=(key:string,id:string)=>{
    const route=links[key][2];
    if(!/^[\w-]{1,64}$/.test(id))return route;
    if(key==="quotes")return "/admin/commercial#quote/"+id;
    if(key==="billing")return "/admin/commercial#invoice/"+bills.find(b=>b.id===id)!.invoiceId;
    if(key==="payments")return "/admin/commercial#invoice/"+id;
    if(key==="consultation")return "/admin/commercial#booking/"+id;
    if(key==="documents")return "/admin/commercial?tech="+docs.find(d=>d.id===id)!.technicianId+"#delivery";
    if(key==="messages")return "/admin?inbox="+encodeURIComponent(messages.find(m=>String(m.id)===id)!.accountId);
    if(["approvals","cash","proof","assignment","expired"].includes(key)){
      const quote=materials.find(m=>m.id===id)?.job.quoteId||jobs.find(j=>j.id===id)?.quoteId;
      if(quote)return "/admin/commercial#delivery/"+quote;
    }
    return route;
  };
  for (const [key, items] of Object.entries(groups)) {
    const prev = events.find(
      e => e.entityType === "Signal" && e.entityId === key
    );
    const version = digest(items);
    const last=prev && JSON.parse(prev.metadata);
    if (last?.version === version && last.members) continue;
    const members=items.map(id=>digest([id]));
    const known=new Set(last?.members||[]);
    const added=items.filter((_,i)=>!known.has(members[i]));
    const data = {
      metadata: JSON.stringify({ version, count: items.length, members, url:items.length===1?destination(key,items[0]):undefined }),
      createdAt: now,
    };
    if (prev) {
      const updated = await prisma.auditEvent.updateMany({
        where: { id: "signal-" + key, metadata: prev.metadata },
        data,
      });
      if(updated.count && last.members && added.length){
        const [title,fr,url]=links[key];
        changed.push({title,fr,url:added.length===1?destination(key,added[0]):url});
      }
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
  for(const item of changed)await push(item).catch(()=>console.warn("Management alert queue unavailable"));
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
            url:JSON.parse(r.metadata).url||url,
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
