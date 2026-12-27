import { invitation, partnerRows } from "./partner-enquiries";
import { prisma } from "./prisma";
import { provinces, jurisdictionNames } from "../shared/regions";
type Region = (typeof provinces)[number];
const sources: [
  string,
  string,
  Region | "CA",
  "property" | "business" | "condo" | "portal",
  string,
  string,
  string,
][] = [
  [
    "Brydges Property Management",
    "Winnipeg",
    "MB",
    "property",
    "Contractor prequalification forms",
    "Formulaires de préqualification des entrepreneurs",
    "https://brydgespm.com/forms",
  ],
  [
    "NB First",
    "New Brunswick",
    "NB",
    "business",
    "Provincial supplier programme · check eligibility",
    "Programme de fournisseurs provincial · vérifier les critères",
    "https://www.gnb.ca/content/snb/en/services-to-government/procurement/strategy/suppliers.html",
  ],
  [
    "Ridgely",
    "Charlottetown",
    "PE",
    "business",
    "Furniture assembly and minor repairs",
    "Montage de meubles et petites réparations",
    "https://ridgely.ca/providers",
  ],
  [
    "Rental Housing Providers of PEI",
    "Prince Edward Island",
    "PE",
    "property",
    "Rental owner network · paid supplier membership",
    "Réseau de propriétaires · adhésion payante",
    "https://rrap.ca/supplier/",
  ],
  [
    "Ville de Montréal",
    "Montréal",
    "QC",
    "business",
    "Municipal supplier registration",
    "Inscription au fichier des fournisseurs",
    "https://montreal.ca/en/register-city-supplier",
  ],
  [
    "CAPREIT",
    "Canada",
    "CA",
    "property",
    "Residential maintenance and vendor registration",
    "Entretien résidentiel et inscription des fournisseurs",
    "https://www.capreit.ca/partner-with-capreit/become-a-vendor/",
  ],
  [
    "Hero Canada",
    "Canada",
    "CA",
    "business",
    "Facility maintenance network",
    "Réseau d’entretien des bâtiments",
    "https://www.hfscanada.ca/new-vendor",
  ],
  [
    "Hawks Facility Solutions",
    "Canada",
    "CA",
    "business",
    "Commercial facilities and repairs",
    "Entretien et réparation de locaux commerciaux",
    "https://hawksfs.ca/vendor/",
  ],
  [
    "AMESCA",
    "Québec • Lévis",
    "QC",
    "property",
    "Property service partners",
    "Partenaires en services immobiliers",
    "https://amesca.ca/partenaires",
  ],
  [
    "Citysearch Rental Network",
    "Calgary",
    "AB",
    "property",
    "Rental property vendor screening",
    "Qualification des fournisseurs de logements locatifs",
    "https://www.citysearchcalgary.com/opportunities/vetted-vendor-partners",
  ],
  [
    "Condo1",
    "Toronto • Mississauga",
    "ON",
    "condo",
    "Condo service providers",
    "Services aux copropriétés",
    "https://www.condo1.ca/become-a-vendor",
  ],
  [
    "TakeOn Property Services",
    "Vancouver",
    "BC",
    "condo",
    "Strata maintenance contractors",
    "Entretien de copropriétés",
    "https://takeonpropertyservices.ca/vendors/",
  ],
  [
    "Rent Solutions",
    "Ontario",
    "ON",
    "property",
    "Rental turnover and repairs",
    "Remise en état de logements",
    "https://rentsolutions.ca/partners",
  ],
  [
    "JDE Property Management",
    "Nova Scotia",
    "NS",
    "property",
    "Contractor registration for quotes",
    "Inscription pour soumettre des devis",
    "https://www.jdepropertymgt.ca/register",
  ],
  [
    "R1 Property Services",
    "Regina",
    "SK",
    "business",
    "Subcontractor applications",
    "Candidatures de sous-traitants",
    "https://www.r1propertyservices.ca/subcontractors",
  ],
  [
    "NL Housing Corporation",
    "Newfoundland and Labrador",
    "NL",
    "property",
    "Housing maintenance contractor list",
    "Liste des entrepreneurs en entretien résidentiel",
    "https://www.nlhc.nl.ca/source-list-applications/",
  ],
  [
    "Office municipal d’habitation de Montréal",
    "Montréal",
    "QC",
    "property",
    "Supplier requirements for building contractors",
    "Exigences pour les entrepreneurs du bâtiment",
    "https://www.omhm.qc.ca/fr/contactez-nous",
  ],
  [
    "Toronto Community Housing",
    "Toronto",
    "ON",
    "property",
    "General vendor questions only",
    "Questions générales des fournisseurs",
    "https://torontohousing.ca/partner-tchc/procurement-opportunities",
  ],
  [
    "AspirePeak Properties",
    "Calgary / Edmonton",
    "AB",
    "condo",
    "Condo and rental vendor applications",
    "Demandes de fournisseurs pour copropriétés et logements",
    "https://www.aspirepeakproperties.com/vendors-needed",
  ],
  [
    "Vantage Property Management",
    "Kitchener / Waterloo",
    "ON",
    "property",
    "Rental property contractor submissions",
    "Candidatures de fournisseurs en gestion locative",
    "https://www.vantageproperty.ca/about-us/vendor-partnership",
  ],
  [
    "KEILTY",
    "Kingston • Ontario",
    "ON",
    "property",
    "Trade partners for managed properties",
    "Métiers et entretien des immeubles en gestion",
    "https://www.keilty.com/vendors",
  ],
  [
    "PREFECT PSI",
    "Metro Vancouver",
    "BC",
    "property",
    "Vendor relations and trade categories",
    "Relations avec les fournisseurs et catégories de métiers",
    "https://prefectpsi.ca/vendor-categories/",
  ],
  [
    "Corporation du Fort St-Jean",
    "Saint-Jean-sur-Richelieu",
    "QC",
    "business",
    "Supplier introductions and company information",
    "Présentation et inscription des fournisseurs",
    "https://www.cfsj.qc.ca/devenir-fournisseur/",
  ],
  [
    "Rental Care Pros",
    "Calgary",
    "AB",
    "property",
    "Vendor application with supporting documents",
    "Candidature de fournisseur avec pièces justificatives",
    "https://www.rentalcarepros.com/vendors.html",
  ],
  [
    "Yukon bids & tenders",
    "Yukon",
    "YT",
    "portal",
    "Review bids on the official portal",
    "Consulter les offres du portail officiel",
    "https://yukon.bidsandtenders.ca/Module/Tenders/en",
  ],
  [
    "GNWT Contract Event Opportunities",
    "Northwest Territories",
    "NT",
    "portal",
    "Review contract opportunities",
    "Consulter les marchés publics",
    "https://contracts.fin.gov.nt.ca/",
  ],
  [
    "Nunavut Tenders",
    "Nunavut",
    "NU",
    "portal",
    "Manual review on the official portal",
    "Vérification manuelle sur le portail officiel",
    "https://www.nunavuttenders.ca/",
  ],
];
export function detect(html: string) {
  const body = html
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]*>|&nbsp;/gi, " ")
    .replace(/\s+/g, " ");
  if (
    /no longer accepting|not (currently )?accepting|applications? closed|ne prenons plus|inscriptions fermées|captcha challenge/i.test(
      body
    )
  )
    return "review";
  return /vendor|contractor|service provider|supplier|partenaire|entrepreneur|partner|fournisseur/i.test(
    body
  ) &&
    /become|register|application|join|apply|looking for|sign up|devenir|rejoindre|devenez|inscription|pre-qualification|formulaire/i.test(
      body
    )
    ? "matched"
    : "review";
}
// Match a robots path against the actual request target, including the query.
// A rule like /*?lightbox=... applies to that query, not every public page.
// No regular expressions compiled from remote robots.txt content.
function blockedTarget(path: string, rule: string) {
  const anchored = rule.endsWith("$");
  const parts = (anchored ? rule.slice(0, -1) : rule).split("*");
  const first = parts.shift()!;
  if (!path.startsWith(first)) return false;
  if (!parts.length) return !anchored || path === first;
  let offset = first.length;
  const tail = parts.pop()!;
  for (const part of parts) {
    if (!part) continue;
    const at = path.indexOf(part, offset);
    if (at < 0) return false;
    offset = at + part.length;
  }
  return anchored
    ? path.length - tail.length >= offset && path.endsWith(tail)
    : path.includes(tail, offset);
}
export function allowsPage(robots: string, path: string) {
  let applies = false,
    hasRules = false;
  for (const raw of robots.split(/\r?\n/)) {
    const line = raw.split("#")[0].trim();
    const i = line.indexOf(":");
    if (i < 0) continue;
    const field = line.slice(0, i).trim().toLowerCase(),
      value = line.slice(i + 1).trim();
    if (field === "user-agent") {
      if (hasRules) applies = false;
      hasRules = false;
      applies ||=
        value === "*" ||
        (!!value && "fixmydoor".startsWith(value.toLowerCase()));
    } else {
      hasRules = true;
      if (!applies) continue;
      if (field === "crawl-delay" && Number(value) > 0) return false;
      if (field === "disallow" && value && blockedTarget(path, value))
        return false;
    }
  }
  return true;
}
async function check(url: string) {
  try {
    const target = new URL(url);
    const rules = await fetch(new URL("/robots.txt", target), {
      redirect: "error",
      headers: { "User-Agent": "FixMyDoor (+https://www.fixmydoor.ca)" },
      signal: AbortSignal.timeout(6000),
    });
    if (
      rules.status !== 404 &&
      rules.status !== 410 &&
      (!rules.ok ||
        Number(rules.headers.get("content-length")) > 200000 ||
        !allowsPage(await rules.text(), target.pathname + target.search))
    )
      return { state: "manual" };
    const r = await fetch(url, {
      redirect: "error",
      signal: AbortSignal.timeout(8500),
      headers: {
        "User-Agent": "FixMyDoor Vendor Directory (+https://www.fixmydoor.ca)",
      },
    });
    if (
      !r.ok ||
      !r.headers.get("content-type")?.includes("text/html") ||
      !r.body
    ) {
      await r.body?.cancel();
      return { state: "unavailable" };
    }
    const reader = r.body.getReader(),
      decoder = new TextDecoder();
    let html = "";
    try {
      while (html.length < 1500000) {
        const { done, value } = await reader.read();
        if (done) break;
        html += decoder.decode(value, { stream: true });
      }
    } finally {
      await reader.cancel();
    }
    if (html.length >= 1500000) return { state: "manual" };
    const state = detect(html),
      email =
        /captcha challenge|inscriptions fermées|ne prenons plus|not (?:currently )?accepting|no longer accepting|applications? closed/i.test(
          html
        )
          ? undefined
          : invitation(url, html);
    return { state: email ? "matched" : state, email };
  } catch {
    return { state: "unavailable" };
  }
}
const directory = sources.map(([name, city, province, kind, en, fr, url]) => ({
  name,
  city,
  province,
  kind,
  en,
  fr,
  url,
  state: kind === "portal" ? "manual" : "unchecked",
  email: undefined as string | undefined,
  verifiedOn: undefined as string | undefined,
  expiresOn: undefined as string | undefined,
  evidence: undefined as string | undefined,
  checked: 0,
}));
let last = 0,
  scanning = false;
export async function scan(force = false) {
  if (scanning || (!force && Date.now() - last < 86400000)) return;
  scanning = true;
  try {
    for (let i = 0; i < directory.length; i += 3)
      await Promise.all(
        directory.slice(i, i + 3).map(async row => {
          if (row.kind === "portal") return;
          const result = await check(row.url);
          row.state = result.state;
          row.email = "email" in result ? result.email : undefined;
          row.checked = Date.now();
        })
      );
    last = Date.now();
  } finally {
    scanning = false;
  }
}
export function region(value: string | null) {
  const s = value?.trim().toLowerCase();
  return (
    provinces.find(p =>
      [p, ...jurisdictionNames[p]].some(n => n.toLowerCase() === s)
    ) || ""
  );
}
import { replyDraft, liveReplies } from "./lead-replies";
export async function market(
  actor = "",
  state?: { directory: typeof directory; scanning: boolean; daily: unknown }
) {
  const [jobs, trade] = await Promise.all([
    prisma.booking.findMany({
      where: { status: "PENDING" },
      orderBy: { createdAt: "desc" },
      take: 200,
      select: {
        id: true,
        name: true,
        city: true,
        serviceProvince: true,
        repairType: true,
        email: true,
        customerConsent: true,
        emailOptOut: true,
        statusHistory: true,
        createdAt: true,
        customer: { select: { category: true } },
      },
    }),
    prisma.technicianApplication.findMany({
      where: { status: "NEW" },
      orderBy: { createdAt: "desc" },
      take: 200,
      select: {
        id: true,
        name: true,
        city: true,
        province: true,
        createdAt: true,
        requestedCategories: true,
        email: true,
      },
    }),
  ]);
  const history = await prisma.auditEvent.findMany({
    where: {
      entityType: "LeadReply",
      entityId: {
        in: [
          ...jobs.flatMap(j => replyDraft(j, "request")?.key || []),
          ...trade.flatMap(t => replyDraft(t, "application")?.key || []),
        ],
      },
    },
    select: { entityId: true, action: true, createdAt: true },
  });
  const sent = new Map(history.map(h => [h.entityId, h]));
  function compose(l: Parameters<typeof replyDraft>[0], kind: string) {
    const draft = replyDraft(l, kind);
    if (!draft) return;
    const event = sent.get(draft.key);
    return { ...draft, status: event?.action || "READY", at: event?.createdAt };
  }
  return {
    canReply: liveReplies(),
    directory: await partnerRows(state?.directory || directory, actor),
    scanning: state?.scanning ?? scanning,
    daily: state?.daily,
    leads: [
      ...jobs.map(j => ({
        id: j.id,
        kind: "request",
        reply: compose(j, "request"),
        name: j.name,
        city: j.city,
        province: region(j.serviceProvince),
        detail: [j.customer?.category, j.repairType]
          .filter(Boolean)
          .join(" · "),
        date: j.createdAt,
      })),
      ...trade.map(t => ({
        id: t.id,
        kind: "application",
        reply: compose(t, "application"),
        name: t.name,
        city: t.city,
        province: region(t.province),
        detail: t.requestedCategories
          .replace(/[\[\]"]/g, "")
          .replace(/,/g, ", "),
        date: t.createdAt,
      })),
    ].sort((a, b) => b.date.getTime() - a.date.getTime()),
  };
}
export function publicDirectory() {
  return directory;
}
