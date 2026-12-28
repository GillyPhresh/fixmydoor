import {ready as paymentReady} from "./service-pay";
import type { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { jobTechnicianMatches } from "./regions";

type DispatchJob = {
  id: string;
  quoteId: string;
  category: string;
  province: string;
  city: string;
  declinedTechnicianIds?: string;
  technicianId?: string | null;
  technicianResponse?: string;
  technicianResponseDueAt?: Date | null;
  version?: number;
  status?: string;
  startsAt?: Date | null;
  endsAt?: Date | null;
};

export function technicianOfferHours() {
  const value = Number(process.env.FMD_TECHNICIAN_OFFER_WINDOW_HOURS ?? "24");
  return Number.isInteger(value) && value >= 1 && value <= 72 ? value : 24;
}

export function technicianOfferDeadline(now = new Date()) {
  return new Date(now.getTime() + technicianOfferHours() * 60 * 60 * 1000);
}

export function declinedTechnicianSet(serialized = "[]") {
  try {
    const value: unknown = JSON.parse(serialized);
    return new Set(Array.isArray(value) ? value.filter((id): id is string => typeof id === "string") : []);
  } catch {
    return new Set<string>();
  }
}

export async function nextEligibleTechnician(
  db: Prisma.TransactionClient,
  job: DispatchJob,
  excluded: Iterable<string> = [],
  through = new Date()
) {
  if (!(await paymentReady(db,job.quoteId))) return null;
  const excludedIds = new Set(excluded);
  if (job.technicianId) excludedIds.add(job.technicianId);
  return (await jobTechnicianMatches(db, job, through)).find(
    match => !excludedIds.has(match.technicianId)
  ) ?? null;
}

export async function expireTechnicianOffers(
  db: typeof prisma = prisma,
  now = new Date()
) {
  const expired = await db.job.findMany({
    where: {
      status: { in: ["ASSIGNED", "SCHEDULED"] },
      technicianResponse: "PENDING",
      technicianId: { not: null },
      technicianResponseDueAt: { lte: now },
    },
    select: { id: true },
    take: 100,
    orderBy: { technicianResponseDueAt: "asc" },
  });
  let processed = 0;

  for (const candidate of expired) {
    const changed = await db.$transaction(async tx => {
      const job = await tx.job.findUnique({ where: { id: candidate.id } });
      if (
        !job || !job.technicianId ||
        !["ASSIGNED", "SCHEDULED"].includes(job.status) ||
        job.technicianResponse !== "PENDING" ||
        !job.technicianResponseDueAt || job.technicianResponseDueAt > now
      ) return false;

      const previousTechnicianId = job.technicianId;
      const excluded = declinedTechnicianSet(job.declinedTechnicianIds);
      excluded.add(previousTechnicianId);
      const next = await nextEligibleTechnician(tx, job, excluded, now);
      const status = next ? "ASSIGNED" : "READY";
      const updated = await tx.job.updateMany({
        where: {
          id: job.id,
          version: job.version,
          technicianId: previousTechnicianId,
          status: job.status,
          technicianResponse: "PENDING",
          technicianResponseDueAt: { lte: now },
        },
        data: {
          status,
          technicianId: next?.technicianId ?? null,
          startsAt: null,
          endsAt: null,
          technicianResponse: next ? "PENDING" : "EXPIRED",
          technicianResponseAt: next ? null : now,
          technicianResponseDueAt: next ? technicianOfferDeadline(now) : null,
          declinedTechnicianIds: JSON.stringify([...excluded]),
          version: { increment: 1 },
        },
      });
      if (!updated.count) return false;

      await tx.jobEvent.create({
        data: { jobId: job.id, status: "OFFER_EXPIRED", technicianId: previousTechnicianId, actor: "dispatch" },
      });
      if (next) {
        await tx.jobEvent.create({
          data: { jobId: job.id, status: "ASSIGNED", technicianId: next.technicianId, actor: "dispatch" },
        });
      }
      await tx.auditEvent.create({
        data: {
          actorType: "system",
          actorId: "national-dispatch",
          action: next ? "JOB_REOFFERED_AFTER_EXPIRY" : "JOB_OFFER_EXPIRED_NO_TECHNICIAN",
          entityType: "job",
          entityId: job.id,
          metadata: JSON.stringify({ previousTechnicianId, distanceKm: next?.distanceKm ?? null }),
        },
      });
      return true;
    });
    if (changed) {
      processed += 1;
      const {portalAlert}=await import("./booking-alerts");
      await portalAlert("job",candidate.id);
    }
  }

  return processed;
}
