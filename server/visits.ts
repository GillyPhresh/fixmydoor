import { reasons, type Followups } from "../shared/visit-followups";
import type { Express, RequestHandler } from "express";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "./prisma";
import { complianceRole } from "./compliance";
import { local, zoneFor } from "../shared/appointment";

const stages = ["CONFIRMED", "IN_PROGRESS", "COMPLETED"];
const fields = {
  id: true,
  name: true,
  city: true,
  status: true,
  repairType: true,
  appointmentTime: true,
  timeZone: true,
  serviceProvince: true,
  staffAssigned: true,
  visitMode: true,
  updatedAt: true,
  quotations: {
    select: {
      job: { select: { status: true, technician: { select: { name: true } } } },
      invoice: { select: { id: true, status: true } },
    },
  },
} as const;
type Visit = Prisma.BookingGetPayload<{ select: typeof fields }>;
const checklist = z
  .object({
    id: z.string().min(1).max(100),
    version: z.string().max(180),
    step: z.enum([
      "access",
      "materials",
      "briefed",
      "work",
      "customer",
      "billing",
    ]),
    checked: z.boolean(),
  })
  .strict();
const followup = z
  .object({
    id: z.string().min(1).max(100),
    version: z.string().max(180),
    reason: z.enum(reasons),
    task: z
      .object({
        owner: z.enum(["CEO", "CTO"]),
        detail: z.string().trim().min(1).max(160),
        due: z.iso.date(),
      })
      .strict()
      .nullable(),
  })
  .strict();
const change = z.union([checklist, followup]);
const entityType = "VisitChecklist";
function item(b: Visit, event?: { metadata: string; id: string }) {
  const zone = zoneFor(b.serviceProvince || "", b.timeZone || undefined);
  const date = b.appointmentTime ? new Date(b.appointmentTime) : null;
  const wall = date && Number.isFinite(+date) ? local(date, zone) : null;
  const last = event ? JSON.parse(event.metadata) : null;
  const checks = last?.appointment === b.appointmentTime ? last.checks : {};
  const job = b.quotations.find(
    q => q.job?.technician && q.job.status !== "CANCELLED"
  )?.job;
  const staff =
    job?.technician?.name ||
    (b.staffAssigned === "Not assigned" ? null : b.staffAssigned);
  const invoices = b.quotations.flatMap(q => (q.invoice ? [q.invoice] : []));
  return {
    id: b.id,
    name: b.name,
    city: b.city,
    status: b.status,
    service: b.repairType,
    remote: b.visitMode === "REMOTE",
    staff,
    wall,
    start: wall ? date!.getTime() : null,
    followups: (last?.followups ?? {}) as Followups,
    zone,
    invoices,
    checks,
    version: b.updatedAt.toISOString() + "/" + (event?.id || ""),
  };
}
export function registerVisits(app: Express, auth: RequestHandler) {
  const path = "/api/admin/visits";
  app.get(path, auth, complianceRole, async (_, res, next) => {
    try {
      const rows = await prisma.booking.findMany({
        where: { status: { in: stages } },
        select: fields,
      });
      const events = await prisma.auditEvent.findMany({
        where: { entityType },
        select: { entityId: true, id: true, metadata: true },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      });
      const latest = new Map(events.map(e => [e.entityId, e]));
      res
        .set("Cache-Control", "private,no-store")
        .json(rows.map(b => item(b, latest.get(b.id))));
    } catch (e) {
      next(e);
    }
  });
  app.post(path, auth, complianceRole, async (req, res, next) => {
    const parsed = change.safeParse(req.body);
    if (!req.is("application/json") || !parsed.success)
      return void res.sendStatus(400);
    const { id, version } = parsed.data;
    try {
      const result = await prisma.$transaction(async tx => {
        const b = await tx.booking.findUnique({
          where: { id },
          select: fields,
        });
        if (!b || !stages.includes(b.status)) return;
        const prior = await tx.auditEvent.findFirst({
          where: { entityType, entityId: id },
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        });
        const row = item(b, prior ?? undefined);
        if (row.version !== version) return;
        const checks = { ...row.checks },
          followups = { ...row.followups };
        const data = parsed.data;
        let step: string, action: string;
        if ("reason" in data) {
          step = data.reason;
          const existing = followups[data.reason];
          if (data.task) {
            if (
              data.task.due < local(new Date(), row.zone).slice(0, 10) &&
              data.task.due !== existing?.due
            )
              return;
            if (
              data.reason !== "return" &&
              b.status === "COMPLETED" &&
              !existing
            )
              return;
            followups[data.reason] = data.task;
            if (data.reason === "parts") checks.materials = false;
            if (data.reason === "access") checks.access = false;
            action = "VISIT_FOLLOWUP_SET";
          } else {
            if (!existing) return;
            delete followups[data.reason];
            action = "VISIT_FOLLOWUP_RESOLVED";
          }
        } else {
          step = data.step;
          if (
            (b.status === "COMPLETED") !==
            ["work", "customer", "billing"].includes(step)
          )
            return;
          if (
            data.checked &&
            ((step === "materials" && followups.parts) ||
              (step === "access" && followups.access))
          )
            return;
          checks[step] = data.checked;
          action = "VISIT_CHECK";
        }
        const event = await tx.auditEvent.create({
          data: {
            entityType,
            entityId: id,
            actorType: "ADMIN",
            actorId: req.session.adminId!,
            action,
            createdAt: new Date(
              Math.max(Date.now(), (prior?.createdAt.getTime() || 0) + 1)
            ),
            metadata: JSON.stringify({
              appointment: b.appointmentTime,
              checks,
              followups,
              step,
            }),
          },
        });
        return item(b, event);
      });
      if (!result) return void res.sendStatus(409);
      res.set("Cache-Control", "private,no-store").json(result);
    } catch (e) {
      next(e);
    }
  });
}
