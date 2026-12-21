import type { Prisma } from "@prisma/client";
import { jobTechnicians } from "./regions";
import { createHash } from "node:crypto";
import { prisma } from "./prisma";
import { local, zoneFor } from "../shared/appointment";
import { managers } from "./auth";

type Role = "owner" | "tech" | "customer" | "guest";
type Visit = {
  id: string;
  start: number;
  zone: string;
  role: Role;
  recipient: string;
};
type Window = "week" | "day" | "prepare";
type Group = Visit & {
  period: Window;
  count: number;
  expires: number;
  key: string;
};
const hash = (value: string) =>
  createHash("sha256").update(value).digest("hex");
const minute = 60000;
export function reminderGroups(visits: Visit[], now: Date) {
  const groups = new Map<string, Group>();
  for (const v of visits.sort((a, b) => a.start - b.start)) {
    if (!Number.isFinite(v.start) || v.start <= +now) continue;
    const wall = local(now, v.zone),
      today = wall.slice(0, 10);
    const day = local(new Date(v.start), v.zone).slice(0, 10);
    const delay = +now - (v.start - 120 * minute);
    function add(period: Window, expires: number) {
      const key = JSON.stringify([
        v.role,
        v.recipient,
        v.zone,
        period,
        period === "prepare" ? [v.id, v.start] : today,
      ]);
      const prior = groups.get(key);
      if (prior) prior.count++;
      else
        groups.set(key, {
          ...v,
          key,
          period,
          count: 1,
          expires: Math.min(v.start, expires),
        });
    }
    if (delay >= 0 && delay < 15 * minute)
      add("prepare", v.start - 105 * minute);
    if (wall.slice(11, 14) === "05:" && Number(wall.slice(14)) < 15) {
      const expires =
        +now +
        (15 - Number(wall.slice(14))) * minute -
        now.getUTCSeconds() * 1000 -
        now.getUTCMilliseconds();
      if (day === today) add("day", expires);
      if (
        new Date(today).getUTCDay() === 1 &&
        Date.parse(day) - Date.parse(today) < 7 * 86400000
      )
        add("week", expires);
    }
  }
  return [...groups.values()];
}
export async function scheduledVisits(
  now: Date,
  dueOnly = false,
  db: Prisma.TransactionClient = prisma
) {
  function due(start: number, zone: string) {
    if (!dueOnly) return true;
    const until = start - +now;
    if (until <= 120 * minute && until > 105 * minute) return true;
    const wall = local(now, zone);
    return wall.slice(11, 14) === "05:" && Number(wall.slice(14)) < 15;
  }
  const visits: Visit[] = [];
  const bookings = await db.booking.findMany({
    where: {
      status: { in: ["PENDING", "CONFIRMED"] },
      appointmentTime: { not: null },
    },
    select: {
      id: true,
      staffAssigned: true,
      appointmentTime: true,
      serviceProvince: true,
      timeZone: true,
      status: true,
      customerToken: true,
      customerId: true,
      requestedByPortalAccountId: true,
      quotations: {
        select: { job: { select: { status: true, technicianId: true } } },
      },
    },
  });
  for (const b of bookings) {
    const start = Date.parse(b.appointmentTime!);
    if (!(start > +now && start <= +now + 8 * 86400000)) continue;
    const base = {
      id: b.id,
      start,
      zone: zoneFor(b.serviceProvince || "", b.timeZone || undefined),
    };
    if (!due(start, base.zone)) continue;
    if (
      b.staffAssigned === "Richard" &&
      !b.quotations.some(
        q => q.job?.technicianId && q.job.status !== "CANCELLED"
      )
    )
      visits.push({ ...base, role: "owner", recipient: "CEO" });
    if (b.status !== "CONFIRMED") continue;
    if (b.customerToken)
      visits.push({ ...base, role: "guest", recipient: b.id });
    if (b.customerId) {
      const accounts = await db.portalAccount.findMany({
        where: {
          status: "ACTIVE",
          OR: [
            { kind: "CUSTOMER", customerId: b.customerId },
            ...(b.requestedByPortalAccountId
              ? [
                  {
                    id: b.requestedByPortalAccountId,
                    kind: "ORGANIZATION",
                    organizationMemberships: {
                      some: {
                        status: "ACTIVE",
                        revokedAt: null,
                        role: { not: "BILLING" },
                        organization: {
                          status: "ACTIVE",
                          customerId: b.customerId,
                        },
                      },
                    },
                  },
                ]
              : []),
          ],
        },
        select: { id: true },
      });
      for (const a of accounts)
        visits.push({ ...base, role: "customer", recipient: a.id });
    }
  }
  const jobs = await db.job.findMany({
    where: {
      status: "SCHEDULED",
      technicianResponse: "ACCEPTED",
      startsAt: { gt: now, lte: new Date(+now + 8 * 86400000) },
      technician: { status: "APPROVED" },
    },
    select: {
      id: true,
      technicianId: true,
      category: true,
      quoteId: true,
      city: true,
      startsAt: true,
      province: true,
      technician: {
        select: {
          portalAccount: { select: { id: true, kind: true, status: true } },
        },
      },
      quote: {
        select: { booking: { select: { status: true, timeZone: true } } },
      },
    },
  });
  for (const j of jobs) {
    const a = j.technician?.portalAccount,
      b = j.quote.booking;
    if (
      !a ||
      a.kind !== "TECHNICIAN" ||
      a.status !== "ACTIVE" ||
      (b && ["COMPLETED", "CANCELLED"].includes(b.status))
    )
      continue;
    if (
      !due(+j.startsAt!, zoneFor(j.province, b?.timeZone || undefined)) ||
      !j.technicianId ||
      !(await jobTechnicians(db, j)).includes(j.technicianId)
    )
      continue;
    visits.push({
      role: "tech",
      recipient: a.id,
      id: j.id,
      start: +j.startsAt!,
      zone: zoneFor(j.province, b?.timeZone || undefined),
    });
  }
  return visits;
}
type Device = { endpoint: string; keys: string };
export async function reminderTargets(
  db: Prisma.TransactionClient,
  groups: Group[]
) {
  const clients = await db.clientDevice.findMany();
  const admins = await db.managementDevice.findMany();
  const targets = new Map<string, { d: Device; g: Group; guest?: string }>();
  for (const g of groups.sort(
    (a, b) => Number(a.role === "guest") - Number(b.role === "guest")
  )) {
    const devices =
      g.role === "owner"
        ? admins
        : clients.filter(d =>
            g.role === "guest"
              ? d.bookingId === g.recipient
              : d.accountId === g.recipient
          );
    for (const d of devices) {
      if ("adminId" in d) {
        const a = await db.admin.findUnique({ where: { id: d.adminId } });
        if (
          !a ||
          managers.get(a.username)?.title !== "CEO" ||
          hash(a.username + ":" + a.password) !== d.stamp
        )
          continue;
      } else if (g.role !== "guest") {
        const account = await db.portalAccount.findUnique({
          where: { id: g.recipient },
          select: { credentialVersion: true, status: true },
        });
        if (
          !account ||
          account.status !== "ACTIVE" ||
          account.credentialVersion !== d.credentialVersion
        )
          continue;
      }
      const key = hash(g.key + "|" + d.endpoint);
      if (
        g.role === "guest" &&
        [...targets.values()].some(
          x =>
            x.g.role === "customer" &&
            x.d.endpoint === d.endpoint &&
            x.g.period === g.period &&
            x.g.zone === g.zone &&
            (g.period !== "prepare" || x.g.id === g.id)
        )
      )
        continue;
      targets.set(key, {
        d,
        g,
        guest: "id" in d && g.role === "guest" ? d.id : undefined,
      });
    }
  }
  return targets;
}
export async function previewDevices(
  db: Prisma.TransactionClient,
  visits: Visit[]
) {
  const groups = visits.map(v => ({
    ...v,
    period: "prepare" as const,
    key: JSON.stringify([v.id, v.role, v.recipient]),
    count: 1,
    expires: v.start,
  }));
  const targets = await reminderTargets(db, groups);
  return [...targets.values()].map(({ g }) => ({ id: g.id, role: g.role }));
}
export async function runReminders(
  now: Date,
  send: (
    d: Device,
    group: Group,
    id: string,
    guest?: string
  ) => Promise<boolean>
) {
  const groups = reminderGroups(await scheduledVisits(now, true), now);
  if (!groups.length) return;
  const targets = await reminderTargets(prisma, groups);
  for (const [id, { d, g, guest }] of targets) {
    const status = "AUTO_PUSH_" + g.period.toUpperCase() + "_" + g.role;
    const entry = await prisma.bookingNotice.upsert({
      where: { id },
      create: {
        id,
        bookingId: g.id,
        status,
        appointment: new Date(g.start).toISOString(),
        state: "scheduled",
        nextAt: now,
      },
      update: {},
    });
    if (entry.state !== "scheduled" || entry.nextAt > now) continue;
    const claim = await prisma.bookingNotice.updateMany({
      where: {
        id,
        state: "scheduled",
        nextAt: { lte: now },
        attempts: { lt: 4 },
      },
      data: { attempts: { increment: 1 }, nextAt: new Date(+now + 120000) },
    });
    if (!claim.count) continue;
    const ok = await send(d, g, id, guest).catch(() => false);
    await prisma.bookingNotice.updateMany({
      where: { id, state: "scheduled" },
      data: {
        state: ok ? "accepted" : entry.attempts >= 3 ? "failed" : "scheduled",
      },
    });
  }
}
