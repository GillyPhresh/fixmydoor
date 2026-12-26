import { serviceFit } from "./tender-fit";
import { quebec, readText } from "./quebec-tenders";
export type Tender = {
  id: string;
  title: string;
  fr: string;
  buyer: string;
  region: string;
  fit: string;
  close: string;
  link: string;
  published: string;
  expires: number;
  source: "CanadaBuys" | "SEAO";
};
const url =
  "https://canadabuys.canada.ca/opendata/pub/openTenderNotice-ouvertAvisAppelOffres.csv";
const clean = (v = "") => v.trim().replace(/\s+/g, " ").slice(0, 300);
// RFC 4180 quoted fields may contain newlines, including long bilingual descriptions.
function* records(csv: string) {
  let row: string[] = [],
    value = "",
    quoted = false;
  for (let i = 0; i < csv.length; i++) {
    const c = csv[i];
    if (c === '"') {
      if (quoted && csv[i + 1] === '"') {
        value += '"';
        i++;
      } else quoted = !quoted;
    } else if (!quoted && (c === "," || c === "\n")) {
      row.push(value.trim());
      value = "";
      if (c === "\n") {
        yield row;
        row = [];
      }
    } else value += c;
  }
  if (quoted) throw Error("Incomplete open data file");
  if (value || row.length) yield [...row, value.trim()];
}
export function tenders(csv: string, now = Date.now()) {
  let headers: string[] = [];
  const rows = new Map<string, Tender>();
  for (const row of records(csv)) {
    if (!headers.length) {
      headers = row;
      if (
        !headers.includes("title-titre-eng") ||
        !headers.includes("referenceNumber-numeroReference")
      )
        throw Error("Unknown format");
      continue;
    }
    const field = (k: string) =>
      clean(row[headers.findIndex(h => h.split("-")[0] === k)]);
    const title = field("title"),
      fr = clean(row[headers.indexOf("title-titre-fra")]) || title;
    const fit = serviceFit(title + " " + fr);
    if (!fit) continue;
    const id = field("referenceNumber"),
      close = field("tenderClosingDate");
    if (
      !id ||
      !/^open$/i.test(field("tenderStatus")) ||
      !Number.isFinite(Date.parse(close)) ||
      Date.parse(close) <= now
    )
      continue;
    // CanadaBuys-native notices often omit noticeURL. Their public detail
    // page is keyed by the CB reference. Never guess a third-party link.
    const supplied = field("noticeURL");
    const link = !supplied && /^cb-\d{1,6}-\d{1,16}$/i.test(id)
      ? "https://canadabuys.canada.ca/en/tender-opportunities/tender-notice/" + id.toLowerCase()
      : supplied;
    rows.set(id, {
      id,
      title: title || fr,
      fr,
      buyer: field("contractingEntityName"),
      region:
        field("regionsOfDelivery") || field("contractingEntityAddressProvince"),
      expires: Date.parse(close),
      source: "CanadaBuys",
      fit,
      close: close.slice(0, 10),
      published: field("publicationDate"),
      link: /^https:\/\/canadabuys\.canada\.ca\//i.test(link)
        ? link
        : "https://canadabuys.canada.ca/en/tender-opportunities/tender-notices",
    });
  }
  if (!headers.length) throw Error("Empty feed");
  return [...rows.values()].sort(
    (a, b) =>
      b.published.localeCompare(a.published) || a.close.localeCompare(b.close)
  );
}

type Status = {
  source: Tender["source"];
  checked: number;
  failed: boolean;
  next: number;
  rows: Tender[];
  status?: number;
};
const feeds: Status[] = (["CanadaBuys", "SEAO"] as const).map(source => ({
  source,
  checked: 0,
  failed: false,
  next: 0,
  rows: [],
}));
let active: Promise<void> | undefined;
async function refresh(f: Status) {
  try {
    f.rows =
      f.source === "SEAO"
        ? await quebec()
        : tenders(await readText(url, 48000000));
    f.checked = Date.now();
    f.next = f.checked + (f.source === "SEAO" ? 24 : 12) * 3600000;
    f.failed = false;
    f.status = undefined;
  } catch (e) {
    f.rows = [];
    f.failed = true;
    f.status =
      Number((e as Error)?.message?.match(/^Feed status (\d+)$/)?.[1]) ||
      undefined;
    f.next = Date.now() + (f.status === 403 ? 12 * 3600000 : 900000);
  }
}
export function signals() {
  const now = Date.now();
  const due = feeds.filter(f => f.next <= now);
  if (!active && due.length)
    active = (async () => {
      for (const source of due) await refresh(source);
    })().finally(() => {
      active = undefined;
    });
  const rows = feeds
    .filter(f => !f.failed)
    .flatMap(f => f.rows)
    .filter(
      r =>
        r.expires > now &&
        Date.parse(r.published) <= now &&
        Date.parse(r.published) + 15 * 86400000 > now &&
        !r.link.endsWith("/tender-opportunities/tender-notices")
    )
    .sort((a, b) => b.published.localeCompare(a.published));
  return {
    rows,
    loading: !!active,
    checked: Math.max(...feeds.map(f => f.checked)),
    failed: feeds.every(f => f.failed),
    sources: feeds.map(({ rows, ...s }) => s),
  };
}
