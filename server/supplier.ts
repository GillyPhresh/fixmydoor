import { prisma } from "./prisma";

// Other provincial sales taxes require their own review.
export function permittedTax(cents: number, label: string) {
  return cents === 0 || /^(PST|RST|TVP|TVD)$/i.test(label.trim());
}

export function quarterStarts(now: Date) {
  const local = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Toronto",
    month: "numeric",
    year: "numeric",
  }).formatToParts(now);
  const year = Number(local.find(x => x.type === "year")!.value);
  const month = Number(local.find(x => x.type === "month")!.value);
  return Array.from({ length: 6 }, (_, i) => {
    const m = Math.floor((month - 1) / 3) * 3 + 3 * (i - 4);
    // Toronto is on standard time in January and daylight time in April, July and October.
    return new Date(Date.UTC(year, m, 1, m % 12 === 0 ? 5 : 4));
  });
}
export function thresholds(q: number[]) {
  const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
  const previous = sum(q.slice(0, 4)),
    rolling = sum(q.slice(1)),
    current = q[4];
  const peak = Math.max(previous, rolling);
  return {
    previous,
    rolling,
    current,
    level:
      [3000000, 2800000, 2500000, 2000000].find(limit => peak >= limit) ?? 0,
    exceeded: peak > 3000000,
  };
}
export async function supplierWatch(now = new Date()) {
  const dates = quarterStarts(now);
  const [jobs, plans] = await Promise.all([
    prisma.invoice.findMany({
      where: {
        issuedAt: { gte: dates[0], lte: now },
        status: { notIn: ["VOIDED", "DRAFT"] },
      },
      select: { issuedAt: true, subtotalCents: true },
    }),
    prisma.planInvoice.findMany({
      where: {
        issued: {
          gte: dates[0].getTime() / 1000,
          lte: Math.floor(now.getTime() / 1000),
        },
        state: "paid",
      },
      select: { issued: true, paid: true, tax: true },
    }),
  ]);
  const totals = [0, 0, 0, 0, 0];
  function add(ms: number, cents: number) {
    const index = dates.findIndex(d => d.getTime() > ms) - 1;
    if (index >= 0) totals[index] += cents;
  }
  for (const job of jobs) add(job.issuedAt!.getTime(), job.subtotalCents);
  for (const p of plans) add(p.issued * 1000, Math.max(0, p.paid - p.tax));
  return thresholds(totals);
}
