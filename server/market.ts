import { prisma } from "./prisma";
import { provinces, jurisdictionNames } from "../shared/regions";
type Region = (typeof provinces)[number];
const sources: [
  string,
  string,
  Region | "CA",
  "property" | "business",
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
    "Commercial facilities and repairs · vendors@hawksfs.com · 888-598-0050",
    "Entretien et réparation de locaux commerciaux · vendors@hawksfs.com · 888-598-0050",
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
    "property",
    "Condo service providers",
    "Services aux copropriétés",
    "https://www.condo1.ca/become-a-vendor",
  ],
  [
    "TakeOn Property Services",
    "Vancouver",
    "BC",
    "property",
    "Strata maintenance contractors · info@takeonpropertyservices.ca",
    "Entretien de copropriétés · info@takeonpropertyservices.ca",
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
    "Contractor registration for quotes · info@jdepropertymgt.ca · 902-580-4381",
    "Inscription pour soumettre des devis · info@jdepropertymgt.ca · 902-580-4381",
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
async function check(url: string) {
  try {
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
      return "review";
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
    return detect(html);
  } catch {
    return "review";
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
  state: "unchecked",
  checked: 0,
}));
let last = 0,
  scanning = false;
export async function scan() {
  if (scanning || Date.now() - last < 86400000) return;
  scanning = true;
  try {
    for (let i = 0; i < directory.length; i += 3)
      await Promise.all(
        directory.slice(i, i + 3).map(async row => {
          row.state = await check(row.url);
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
import {replyDraft,liveReplies} from "./lead-replies";
export async function market() {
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
        repairType: true,email:true,customerConsent:true,emailOptOut:true,statusHistory:true,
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
        requestedCategories: true,email:true,
      },
    }),
  ]);
  const history=await prisma.auditEvent.findMany({where:{entityType:"LeadReply"},select:{entityId:true,action:true,createdAt:true}});
  const sent=new Map(history.map(h=>[h.entityId,h]));
  function compose(l:Parameters<typeof replyDraft>[0],kind:string){
   const draft=replyDraft(l,kind);
   if(!draft)return;
   const event=sent.get(draft.key);
   return {...draft,status:event?.action||"READY",at:event?.createdAt}
  }
  return {
    canReply:liveReplies(),
    directory,
    scanning,
    leads: [
      ...jobs.map(j => ({
        id: j.id,
        kind: "request",reply:compose(j,'request'),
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
        kind: "application",reply:compose(t,"application"),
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
