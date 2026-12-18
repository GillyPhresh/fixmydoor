import { approvedForJob } from "./compliance";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import {
  cityKey,
  provinces,
  onsiteCategories,
  validFsa,
} from "../shared/regions";
import { fsaDistanceKm, fsaPoint } from "./geography";

export const regionInput = z
  .object({
    province: z.enum(provinces),
    city: z.string().trim().max(100).transform(cityKey),
    fsa: z.string().trim().toUpperCase().max(3).default(""),
    category: z.enum(onsiteCategories),
  })
  .strict()
  .refine(v => !v.fsa || (!!v.city && validFsa(v.province, v.fsa)));

type Region = {
  province: string;
  city: string;
  fsa?: string;
  category: string;
};
type Store = Pick<Prisma.TransactionClient, "regionalCoverage" | "serviceGrant" | "job">;

export type TechnicianMatch = { technicianId: string; distanceKm: number };

export async function regionalTechnicianMatches(
  db: Store,
  region: Region,
  through = new Date(),
  excludeJobId?: string
) {
  const province = region.province.toUpperCase(),
    city = cityKey(region.city);
  const fsa = region.fsa?.trim().toUpperCase() || "";
  const destination = fsaPoint(province, fsa);
  if (
    !city ||
    !destination ||
    !onsiteCategories.some(c => c === region.category) ||
    (fsa && !validFsa(province, fsa))
  )
    return [];
  const rules = await db.regionalCoverage.findMany({
    where: { province, category: region.category, city: { in: ["", city] } },
  });
  if (!coversLocation(rules, fsa)) return [];
  const grants = await db.serviceGrant.findMany({
    where: {
      category: region.category,
      province,
      city: { in: ["", city] },
      expiresOn: { gte: through.toISOString().slice(0, 10) },
      technician: {
        status: "APPROVED",
        available: true,
        portalAccount: { is: { status: "ACTIVE" } },
      },
    },
    select: {
      technicianId: true,
      technician: {
        select: { province: true, baseFsa: true, serviceRadiusKm: true },
      },
    },
  });
  const matches = new Map<string, number>();
  for (const grant of grants) {
    const technician = grant.technician;
    if (technician.serviceRadiusKm < 1 || technician.serviceRadiusKm > 500) continue;
    const distanceKm = fsaDistanceKm(
      technician.baseFsa,
      technician.province,
      fsa,
      province
    );
    if (distanceKm === null || distanceKm > technician.serviceRadiusKm) continue;
    const distance = Math.round(distanceKm * 10) / 10;
    matches.set(
      grant.technicianId,
      Math.min(matches.get(grant.technicianId) ?? Number.POSITIVE_INFINITY, distance)
    );
  }
  const ranked = [...matches]
    .map(([technicianId, distanceKm]) => ({ technicianId, distanceKm }))
    .sort((a, b) => a.distanceKm - b.distanceKm || a.technicianId.localeCompare(b.technicianId));
  if (!ranked.length) return ranked;
  const pending = await db.job.findMany({
    where: {
      id: excludeJobId ? { not: excludeJobId } : undefined,
      status: { in: ["ASSIGNED", "SCHEDULED"] },
      technicianResponse: "PENDING",
      technicianId: { in: ranked.map(match => match.technicianId) },
      OR: [
        { technicianResponseDueAt: null },
        { technicianResponseDueAt: { gt: through } },
      ],
    },
    select: { technicianId: true },
  });
  const pendingIds = new Set(pending.flatMap(job => job.technicianId ? [job.technicianId] : []));
  return ranked.filter(match => !pendingIds.has(match.technicianId));
}

export async function regionalTechnicians(
  db: Store,
  region: Region,
  through = new Date()
) {
  return (await regionalTechnicianMatches(db, region, through)).map(
    match => match.technicianId
  );
}

export async function daysOff(db: Prisma.TransactionClient,ids:string[]){
  const events=await db.auditEvent.findMany({
    where:{entityType:"TechnicianDay",entityId:{in:ids}},
    select:{entityId:true,metadata:true,action:true}, orderBy:[{createdAt:"desc"},{id:"desc"}]
  });
  const seen=new Set<string>();
  return events.flatMap(event=>{
    const {start,end}=JSON.parse(event.metadata) as {start:string;end:string};
    const key=event.entityId+start;
    if(seen.has(key))return [];
    seen.add(key);
    return event.action==="BLOCK"&&Date.parse(end)>Date.now()?[{id:event.entityId,start,end}]:[];
  });
}

export async function jobTechnicianMatches(
  db: Prisma.TransactionClient,
  job: Region & { id?: string; quoteId: string; startsAt?: Date | null; endsAt?: Date | null },
  through = new Date()
) {
  const quote = await db.quotation.findUnique({
    where: { id: job.quoteId },
    select: {
      property: {
        select: { province: true, city: true, postalCode: true, country: true },
      },
      booking: {
        select: { serviceFsa: true, serviceProvince: true, city: true },
      },
    },
  });
  const property = quote?.property;
  if (
    property &&
    (!["CANADA", "CA"].includes(cityKey(property.country)) ||
      cityKey(property.city) !== cityKey(job.city) ||
      property.province.trim().toUpperCase() !== job.province)
  )
    return [];
  if (
    !property &&
    quote?.booking?.serviceProvince &&
    (quote.booking.serviceProvince !== job.province ||
      cityKey(quote.booking.city || "") !== cityKey(job.city))
  )
    return [];
  if(!job.id) return [];
  through=new Date(Math.max(through.getTime(),job.endsAt?.getTime()??0));
  const candidates = await regionalTechnicianMatches(
    db,
    {
      ...job,
      fsa:
        property?.postalCode.trim().slice(0, 3) ||
        quote?.booking?.serviceFsa ||
        "",
    },
    through,
    job.id
  );
  const ranked:TechnicianMatch[]=[];
  for(const m of candidates) if(await approvedForJob(db,job.id,m.technicianId,through))ranked.push(m);
  if (!ranked.length || !job.startsAt || !job.endsAt) return ranked;
  const busy = await db.job.findMany({
    where: {
      id: job.id ? { not: job.id } : undefined,
      technicianId: { in: ranked.map(match => match.technicianId) },
      status: { in: ["SCHEDULED","EN_ROUTE","ON_SITE", "IN_PROGRESS"] },
      startsAt: { lt: job.endsAt },
      endsAt: { gt: job.startsAt },
    },
    select: { technicianId: true },
  });
  const busyIds = new Set(busy.flatMap(row => row.technicianId ? [row.technicianId] : []));
  for(const block of await daysOff(db,ranked.map(m=>m.technicianId))){
    if(Date.parse(block.start)<job.endsAt.getTime()&&Date.parse(block.end)>job.startsAt.getTime())busyIds.add(block.id);
  }
  return ranked.filter(match => !busyIds.has(match.technicianId));
}

export async function jobTechnicians(
  db: Prisma.TransactionClient,
  job: Region & { id?: string; quoteId: string; startsAt?: Date | null; endsAt?: Date | null },
  through = new Date()
) {
  return (await jobTechnicianMatches(db, job, through)).map(
    match => match.technicianId
  );
}

export async function propertyTechnicians(
  db: Store,
  property: {
    country: string;
    city: string;
    province: string;
    postalCode: string;
  },
  category: string
) {
  if (!["CA", "CANADA"].includes(cityKey(property.country))) return [];
  return regionalTechnicians(db, {
    ...property,
    category,
    fsa: property.postalCode.slice(0, 3),
  });
}

export function coversLocation(
  rules: { active: boolean; fsa: string }[],
  fsa: string
) {
  // A request without a postal prefix cannot bypass a narrower suspension.
  if (rules.some(r => !r.active && (!r.fsa || !fsa || r.fsa === fsa)))
    return false;
  return rules.some(r => r.active && (!r.fsa || r.fsa === fsa));
}
