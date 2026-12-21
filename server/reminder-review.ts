import type { Prisma } from "@prisma/client";
import { local } from "../shared/appointment";
import { scheduledVisits, previewDevices } from "./appointment-push";

const day = 86400000;
export function deliveryState(state: string, age: number) {
  if (state === "received") return "Device receipt";
  if (state === "failed") return "Send failed";
  if (state === "accepted")
    return age >= 15 * 60000 ? "No device receipt" : "Provider accepted";
  if (state === "scheduled")
    return age >= 15 * 60000 ? "Window closed" : "Sending";
  return "Check delivery";
}

export function timings(start: number, zone: string, now: Date) {
  const wall = local(new Date(start), zone);
  const today = local(now, zone);
  const date = wall.slice(0, 10);
  const monday = new Date(
    Date.parse(date) - ((new Date(date).getUTCDay() + 6) % 7) * day
  );
  const slots = [
    ["Weekly", monday.toISOString().slice(0, 10) + "T05:00"],
    ["Daily", date + "T05:00"],
    ["Preparation", local(new Date(start - 7200000), zone)],
  ];
  return slots.filter(([label, at]) =>
    label === "Preparation" ? start - 7200000 >= +now : at >= today && at < wall
  );
}

export type ReminderItem = {
  area: "Reminders";
  key: string;
  name: string;
  reason: string;
  href: string;
  urgent: boolean;
  alert: {
    kind: "preview" | "history";
    role: string;
    time: string;
    slots?: string[][];
    devices?: number;
    attempts?: number;
    period?: string;
  };
};
function audience(role: string) {
  return role === "owner"
    ? "Richard"
    : role === "tech"
      ? "Technician"
      : role === "guest" || role === "customer"
        ? "Client"
        : "Unknown";
}
export async function reviewReminders(db: Prisma.TransactionClient, now: Date) {
  const visits = (await scheduledVisits(now, false, db)).filter(
    v => v.start <= +now + 7 * day
  );
  const reachable = await previewDevices(db, visits);
  const log = await db.bookingNotice.findMany({
    where: {
      status: { startsWith: "AUTO_PUSH_" },
      createdAt: { gte: new Date(+now - 7 * day) },
    },
    orderBy: { createdAt: "desc" },
    take: 200,
    select: {
      id: true,
      bookingId: true,
      status: true,
      state: true,
      attempts: true,
      createdAt: true,
    },
  });
  const ids = [
    ...new Set([...visits.map(v => v.id), ...log.map(n => n.bookingId)]),
  ];
  const bookings = await db.booking.findMany({
    where: { id: { in: ids } },
    select: { id: true, name: true },
  });
  const jobs = await db.job.findMany({
    where: { id: { in: ids } },
    select: { id: true, reference: true, quoteId: true },
  });
  function record(id: string) {
    const j = jobs.find(j => j.id === id);
    if (j)
      return {
        name: j.reference,
        href: "/admin/commercial#delivery/" + encodeURIComponent(j.quoteId),
      };
    const booking = bookings.find(b => b.id === id);
    return booking
      ? {
          name: booking.name,
          href: "/admin?tab=jobs&booking=" + encodeURIComponent(id),
        }
      : { name: "—", href: "/admin?tab=visits" };
  }
  const rows = new Map<string, ReminderItem>();
  for (const v of visits) {
    const role = audience(v.role);
    const key = "alert:visit:" + v.id + ":" + v.start + ":" + role;
    const devices = reachable.filter(
      r => r.id === v.id && audience(r.role) === role
    ).length;
    const slots = timings(v.start, v.zone, now);
    const reason = !slots.length
      ? "No remaining alerts"
      : devices
        ? "Registered"
        : "No registered device";
    rows.set(key, {
      area: "Reminders",
      key,
      ...record(v.id),
      urgent: !devices && !!slots.length,
      reason,
      alert: {
        kind: "preview",
        role,
        time:
          local(new Date(v.start), v.zone).replace("T", " ") + " · " + v.zone,
        slots,
        devices,
      },
    });
  }
  for (const n of log) {
    const [, , period, role] = n.status.split("_");
    const reason = deliveryState(n.state, +now - +n.createdAt);
    const key = "alert:log:" + n.id;
    rows.set(key, {
      area: "Reminders",
      key,
      ...record(n.bookingId),
      reason,
      urgent: [
        "Send failed",
        "No device receipt",
        "Window closed",
        "Check delivery",
      ].includes(reason),
      alert: {
        kind: "history",
        role: audience(role),
        time: n.createdAt.toISOString(),
        attempts: n.attempts,
        period:
          period === "DAY"
            ? "Daily"
            : period === "WEEK"
              ? "Weekly"
              : "Preparation",
      },
    });
  }
  return [...rows.values()];
}
