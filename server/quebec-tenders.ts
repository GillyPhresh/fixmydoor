import { serviceFit } from "./tender-fit";
import type { Tender } from "./tenders";
import { z } from "zod";

export const seaoCatalog =
  "https://www.donneesquebec.ca/recherche/api/3/action/package_show?id=systeme-electronique-dappel-doffres-seao";
const file =
  /^https:\/\/www\.donneesquebec\.ca\/recherche\/dataset\/d23b2e02-085d-43e5-9e6e-e1d558ebfdd5\/resource\/[a-f0-9-]{36}\/download\/hebdo_(\d{8})_(\d{8})\.json$/;
const original =
  /^https:\/\/seao\.gouv\.qc\.ca\/avis-resultat-recherche\/consulter\?ItemId=[a-f0-9-]{36}$/i;
const day = 86400000;
const catalog = z.object({
  result: z.object({ resources: z.array(z.object({ url: z.string() })) }),
});
export function weeklyFiles(index: unknown, now: number) {
  const recent = new Date(now - 14 * day)
    .toISOString()
    .slice(0, 10)
    .replaceAll("-", "");
  const today = new Date(now).toISOString().slice(0, 10).replaceAll("-", "");
  const batches = new Map<string, string>();
  for (const { url } of catalog.parse(index).result.resources) {
    const match = url.match(file);
    if (
      match &&
      match[2] >= recent &&
      match[2] <= today &&
      match[1] <= match[2]
    )
      batches.set(match[2], url);
  }
  const dates = [...batches.keys()].sort().reverse();
  if (!dates.length) throw Error("Missing current weekly bulletin");
  return dates.slice(0, 3).map(date => batches.get(date)!);
}

// Keep only the latest event per procurement. A later cancellation, amendment
// or award must not resurrect the earlier notice from a different weekly file.
export function readBulletin(
  input: unknown,
  latest: Map<string, { time: number; notice?: Tender }>,
  now: number
) {
  const records = (input as { releases?: unknown })?.releases;
  if (!Array.isArray(records) || !records.length) throw Error("No releases");
  for (const record of records) {
    const t = record?.tender;
    const key = record?.ocid,
      time = Date.parse(record?.date);
    if (!t || typeof key !== "string" || !Number.isFinite(time) || time > now)
      continue;
    if ((latest.get(key)?.time ?? 0) > time) continue;
    latest.set(key, { time });
    if (
      t.status !== "active" ||
      t.procurementMethod !== "open" ||
      t.mainProcurementCategory === "goods"
    )
      continue;
    const published = t.tenderPeriod?.startDate,
      end = t.tenderPeriod?.endDate;
    if (
      !(
        Date.parse(published) <= now &&
        Date.parse(published) >= now - 14 * day &&
        Date.parse(end) > now
      )
    )
      continue;
    const title = String(t.title || "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 260);
    const fit = serviceFit(title);
    const link =
      Array.isArray(t.documents) &&
      t.documents.find((d: { url?: string }) => original.test(d?.url || ""))
        ?.url;
    if (
      !link ||
      !fit ||
      !/^ocds-[a-z0-9]+-\d+$/i.test(key) ||
      /@|\d(?:[\s().-]*\d){9}/.test(title)
    )
      continue;
    latest.set(key, {
      time,
      notice: {
        id: "SEAO-" + key.split("-").pop(),
        title,
        fr: title,
        fit,
        buyer: "SEAO",
        region: "QC",
        close: end.slice(0, 10),
        expires: Date.parse(end),
        published: published.slice(0, 10),
        link,
        source: "SEAO",
      },
    });
  }
}
export async function readText(url: string, limit: number) {
  const r = await fetch(url, {
    redirect: "error",
    signal: AbortSignal.timeout(75000),
    headers: {
      "User-Agent":
        "FixMyDoor opportunity research (+https://www.fixmydoor.ca)",
    },
  });
  if (!r.ok || !r.body || Number(r.headers.get("content-length")) > limit) {
    await r.body?.cancel();
    throw Error("Feed status " + r.status);
  }
  const reader = r.body.getReader(),
    decoder = new TextDecoder();
  let size = 0,
    s = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) throw Error("Feed oversize");
      s += decoder.decode(value, { stream: true });
    }
    return s + decoder.decode();
  } finally {
    await reader.cancel();
  }
}
export async function quebec(now = Date.now(), read = readText) {
  const files = weeklyFiles(JSON.parse(await read(seaoCatalog, 2000000)), now);
  const latest = new Map<string, { time: number; notice?: Tender }>();
  for (const url of files)
    readBulletin(JSON.parse(await read(url, 56000000)), latest, now);
  return [...latest.values()].flatMap(v => (v.notice ? [v.notice] : []));
}
