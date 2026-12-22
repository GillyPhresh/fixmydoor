const url =
  "https://canadabuys.canada.ca/opendata/pub/openTenderNotice-ouvertAvisAppelOffres.csv";
const clean = (v = "") => v.trim().replace(/\s+/g, " ").slice(0, 300);
const subjects = [
  [
    "Doors",
    /\b(?:doors?|doorways?|portes?|charnières?|hinges?|weatherstripping)\b/i,
  ],
  [
    "Furniture",
    /\b(?:furniture|furnishings|meubles?|mobilier|ébénisterie|millwork|cabinetry)\b/i,
  ],
  [
    "Property care",
    /\b(?:building repairs?|building maintenance|property maintenance|facility maintenance|handyman|carpentry|menuiserie|entretien (?:des |de )?(?:immeubles?|bâtiments?)|rénovation intérieure)\b/i,
  ],
] as const;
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
  const rows = new Map<
    string,
    {
      id: string;
      title: string;
      fr: string;
      buyer: string;
      region: string;
      address: string;
      phone: string;
      email: string;
      fit: string;
      close: string;
      link: string;
      published: string;
    }
  >();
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
    const fit = subjects.find(([, rx]) => rx.test(title + " " + fr))?.[0];
    if (!fit) continue;
    const id = field("referenceNumber"),
      close = field("tenderClosingDate");
    if (
      !id ||
      !/^open$/i.test(field("tenderStatus")) ||
      !Number.isFinite(Date.parse(close)) ||
      Date.parse(close) + 86400000 < now
    )
      continue;
    const link = field("noticeURL");
    rows.set(id, {
      id,
      title: title || fr,
      fr,
      buyer: field("contractingEntityName"),
      region:
        field("regionsOfDelivery") || field("contractingEntityAddressProvince"),
      address: [
        "contractingEntityAddressLine",
        "contractingEntityAddressCity",
        "contractingEntityAddressProvince",
        "contractingEntityAddressPostalCode",
      ]
        .map(field)
        .filter(Boolean)
        .join(", "),
      phone: field("contactInfoPhone"),
      email: field("contactInfoEmail"),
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
let result = {
    rows: [] as ReturnType<typeof tenders>,
    checked: 0,
    failed: false,
  },
  next = 0,
  active: Promise<void> | undefined;
async function update() {
  try {
    const r = await fetch(url, {
      redirect: "error",
      signal: AbortSignal.timeout(60000),
    });
    if (!r.ok || !r.body) throw Error();
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const data of r.body as any) {
      size += data.length;
      if (size > 32_000_000) throw Error();
      chunks.push(Buffer.from(data));
    }
    result = {
      rows: tenders(Buffer.concat(chunks).toString("utf8")),
      checked: Date.now(),
      failed: false,
    };
    next = Date.now() + 12 * 3600000;
  } catch {
    result.failed = true;
    next = Date.now() + 900000;
  }
}
export function signals() {
  if (Date.now() > next && !active)
    active = update().finally(() => {
      active = undefined;
    });
  return { ...result, loading: !!active };
}
