import { createHash } from "node:crypto";
import { prisma } from "./prisma";
import { nationalSearch, type Candidate } from "./national-search";
import { approvedRows, approvedPartner } from "./opportunities";
import { registerPartners, partnerRows } from "./partner-enquiries";
import { scan, publicDirectory, region } from "./market";
import type { Express } from "express";

type Entry = ReturnType<typeof publicDirectory>[number];
type Summary = {
  day: string;
  checked: number;
  directory: Entry[];
  search: Awaited<ReturnType<typeof nationalSearch>>;
  directoryStatus: "missing" | "ok" | "failed";
};
const lease = 15 * 60000;
const snapshotKey = "opportunity-worker-current";
// Recheck the vendor directory after a rule change, even if today's earlier scan ran.
// Reuse that day's independent search results and provider budget.
const directoryVersion = "vendor-channels-2";
const runId = (day: string) =>
  "opportunity-worker-" + day + "-" + directoryVersion;
export function businessDay(now: number) {
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Toronto",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hourCycle: "h23",
  });
  const fields = Object.fromEntries(
    fmt.formatToParts(now).map(v => [v.type, v.value])
  );
  const day = [fields.year, fields.month, fields.day].join("-");
  return +fields.hour < 6
    ? new Date(Date.parse(day) - 86400000).toISOString().slice(0, 10)
    : day;
}
async function readApproved() {
  const file = process.env.FMD_APPROVED_OPPORTUNITIES_FILE;
  if (!file) return { rows: [], status: "missing" as const };
  try {
    const rows: Entry[] = [];
    for (const item of await approvedRows(file)) {
      const p = approvedPartner(item, Date.now()),
        province = region(item.region);
      if (p && province)
        rows.push({ ...p, province, kind: p.kind as Entry["kind"] });
      if (rows.length === 200) break;
    }
    return { rows, status: "ok" as const };
  } catch {
    return { rows: [], status: "failed" as const };
  }
}
export async function buildSummary(day: string): Promise<Summary> {
  const latest = await prisma.auditEvent.findUnique({
    where: { id: snapshotKey },
    select: { metadata: true },
  });
  const previous: Summary | undefined = latest
    ? JSON.parse(latest.metadata)
    : undefined;
  const [_, approved, search] = await Promise.all([
    scan(true),
    readApproved(),
    previous?.day === day
      ? previous.search
      : nationalSearch(
          process.env.FMD_DAILY_WEB_SEARCH === "true"
            ? process.env.FMD_BRAVE_SEARCH_KEY?.trim()
            : undefined
        ),
  ]);
  const unique = new Map(
    [...publicDirectory(), ...approved.rows].map(d => [d.url, d])
  );
  return {
    day,
    checked: Date.now(),
    search,
    directory: [...unique.values()],
    directoryStatus: approved.status,
  };
}
const base = {
  actorType: "system",
  actorId: "worker",
  entityType: "OpportunityRun",
};
export async function runDaily(now = Date.now(), build = buildSummary) {
  const day = businessDay(now),
    id = runId(day);
  const claimed = await prisma.$transaction(async tx => {
    const old = await tx.auditEvent.findUnique({ where: { id } });
    if (old && (old.action === "DONE" || +old.createdAt > now - lease))
      return false;
    const data = {
      ...base,
      action: "RUNNING",
      entityId: day,
      createdAt: new Date(now),
    };
    await tx.auditEvent.upsert({
      where: { id },
      create: { ...data, id },
      update: data,
    });
    return true;
  });
  if (!claimed) return;
  const report = await build(day);
  await prisma.$transaction(async tx => {
    const done = await tx.auditEvent.updateMany({
      where: { id, createdAt: new Date(now), action: "RUNNING" },
      data: {
        action: "DONE",
        metadata: JSON.stringify({
          checked: report.checked,
          sources: report.directory.length,
          queries: report.search.completed,
        }),
      },
    });
    if (!done.count || day !== businessDay(Date.now())) return;
    // A single replaceable snapshot. Never store individual leads, search
    // snippets or duplicate the CRM here. Only hashes survive across runs.
    const seen = await tx.auditEvent.findMany({
      where: {
        entityType: "Discovery",
        action: "FOUND",
        entityId: { in: report.search.items.map(r => fingerprint(r.url)) },
      },
      select: { entityId: true },
    });
    const excluded = new Set([
      ...seen.map(x => x.entityId),
      ...report.directory.map(d => fingerprint(d.url)),
    ]);
    const old = await tx.auditEvent.findUnique({ where: { id: snapshotKey } });
    const prior = old ? JSON.parse(old.metadata) : undefined;
    const retained = new Set<string>(
      old?.entityId === day
        ? prior?.search?.items?.map((item: Candidate) => fingerprint(item.url))
        : []
    );
    const recent: Record<string, number> = prior?.recent || {};
    for (const k in recent)
      if (recent[k] < now - 14 * 86400000) delete recent[k];
    let count = 0;
    report.search.items = report.search.items.filter((r: Candidate) => {
      const key = fingerprint(r.url);
      if (
        count >= 80 ||
        excluded.has(key) ||
        (recent[key] && !retained.has(key))
      )
        return false;
      excluded.add(key);
      count++;
      recent[key] = now;
      return true;
    });
    const data = {
      ...base,
      entityId: day,
      action: "SNAPSHOT",
      metadata: JSON.stringify({ ...report, recent }),
      createdAt: new Date(report.checked),
    };
    await tx.auditEvent.upsert({
      where: { id: snapshotKey },
      create: { ...data, id: snapshotKey },
      update: data,
    });
  });
}
function fingerprint(url: string) {
  return (
    "lead-" + createHash("sha256").update(url.replace(/\/$/, "")).digest("hex")
  );
}

export async function dailyState() {
  const day = businessDay(Date.now());
  const [latest, run] = await Promise.all([
    prisma.auditEvent.findUnique({ where: { id: snapshotKey } }),
    prisma.auditEvent.findUnique({
      where: { id: runId(day) },
    }),
  ]);
  const summary: Summary | undefined = latest
    ? JSON.parse(latest.metadata)
    : undefined;
  const current = summary?.day === day;
  const directory = current
    ? summary!.directory
    : publicDirectory().map(p => ({
        ...p,
        email: undefined,
        state: "unchecked",
        checked: 0,
      }));
  return {
    directory,
    scanning: run?.action === "RUNNING",
    daily: {
      day,
      checked: summary?.checked || 0,
      current,
      directoryStatus: summary?.directoryStatus,
      search: current ? summary!.search : undefined,
    },
  };
}
export function registerDaily(app: Express, route: string) {
  registerPartners(app, route, async () => (await dailyState()).directory);
}
export function startDaily() {
  let working = false,
    lastDay = "";
  async function tick() {
    const day = businessDay(Date.now());
    if (working || lastDay === day) return;
    working = true;
    try {
      await runDaily();
      const { daily, directory } = await dailyState();
      if (daily.current) {
        if (
          !(await prisma.auditEvent.findFirst({
            where: { id: runId(day), action: "DONE" },
            select: { id: true },
          }))
        )
          return;
        const partners = await partnerRows(directory, "");
        lastDay = day;
        // Report only aggregate readiness. Never log contacts, URLs or search terms.
        console.info(
          "Opportunity scan ready",
          JSON.stringify({
            day,
            matched: directory.filter(p => p.state === "matched").length,
            manual: directory.filter(p => p.state === "manual").length,
            unavailable: directory.filter(p => p.state === "unavailable")
              .length,
            vendorInboxes: new Set(
              directory.flatMap(p => (p.email ? [p.email] : []))
            ).size,
            readyVendorInboxes: partners.filter(
              p => p.partner?.status === "READY" && !p.partner.requirement
            ).length,
            documentInboxes: partners.filter(
              p => p.partner?.status === "READY" && p.partner.requirement
            ).length,
            markedSent: partners.filter(p => p.partner?.status === "SENT")
              .length,
            webQueries: daily.search?.completed ?? 0,
          })
        );
      }
    } catch {
      console.warn("Opportunity worker delayed");
    } finally {
      working = false;
    }
  }
  void tick();
  setInterval(() => void tick(), 60000).unref();
}
