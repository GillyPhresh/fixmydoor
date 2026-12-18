import { provinces, jurisdictionNames, postalLetters } from "./regions";
export const examples: Record<(typeof provinces)[number], string[]> = {
  AB: ["Calgary", "Edmonton", "Red Deer"],
  BC: ["Vancouver", "Victoria", "Kelowna"],
  MB: ["Winnipeg", "Brandon", "Thompson"],
  NB: ["Moncton", "Fredericton", "Saint John"],
  NL: ["St. John's", "Corner Brook", "Happy Valley-Goose Bay"],
  NS: ["Halifax", "Sydney", "Truro"],
  NT: ["Yellowknife", "Inuvik", "Hay River"],
  NU: ["Iqaluit", "Rankin Inlet", "Cambridge Bay"],
  ON: ["Toronto", "Ottawa", "Thunder Bay"],
  PE: ["Charlottetown", "Summerside", "Stratford"],
  QC: ["Montréal", "Québec", "Gatineau"],
  SK: ["Regina", "Saskatoon", "Prince Albert"],
  YT: ["Whitehorse", "Dawson City", "Watson Lake"],
};
export const regionalPages = provinces.map(code => {
  const [en, fr] = jurisdictionNames[code];
  const prefixes =
    code === "NT"
      ? "X0E, X0G, X1A"
      : code === "NU"
        ? "X0A, X0B, X0C"
        : postalLetters[code].split("").join(", ");
  const cities = examples[code];
  return {
    code,
    cities,
    prefixes,
    path: "/coverage/" + code.toLowerCase(),
    title: en + " | Door repair, furniture assembly & maintenance | FixMyDoor",
    frenchTitle: fr + " | Portes, montage de meubles et entretien | FixMyDoor",
    description:
      "Check on-site availability in " +
      en +
      " for door repair, assembly or maintenance. Enter your community and postal prefix (" +
      prefixes +
      ").",
    frenchDescription:
      fr +
      " — Vérifiez la disponibilité pour les portes, le montage de meubles ou l’entretien avec votre municipalité et votre préfixe postal (" +
      prefixes +
      ").",
    keywords: en + ", repair, assembly",
    frenchKeywords: fr + ", réparation, montage",
    sitemapPriority: "0.7",
    changeFrequency: "weekly" as const,
  };
});
const topics: [string, RegExp][] = [
  [
    "emergency",
    /\b(fire|smoke|gas leak|danger|break in|incendie|fumee|fuite de gaz|effraction)\b/,
  ],
  ["help", /\b(refund|complaint|dispute|remboursement|plainte|litige)\b/],
  [
    "account",
    /\b(invoice|payment|receipt|booking|reschedule|cancel|track|facture|paiement|recu|reservation|rendez vous|annuler|reporter|suivi)\b/,
  ],
  [
    "coverage",
    /\b(postal|coverage|service area|couverture|secteur|disponibilite)\b/,
  ],
  ["remote", /\b(video|remote|consultation|virtuel|distance)\b/],
  ["commercial", /\b(commercial|business|retail|entreprise|magasin)\b/],
  [
    "furniture",
    /\b(wardrobe|cabinet|sofa|desk|chair|assembly|furniture|meubles?|chaise|canape|armoire|montage|bureau)\b/,
  ],
  [
    "door-repair",
    /\b(doors?|hinges?|handles?|lock|portes?|charnieres?|poignee|serrure)\b/,
  ],
  [
    "property-care",
    /\b(maintenance|property|rental|entretien|immeuble|logement)\b/,
  ],
  ["home-repairs", /\b(shelf|shelves|handyman|shelving|etagere|bricolage)\b/],
];
export function guideTopic(text: string) {
  const clean = text
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^a-z0-9]+/g, " ");
  return topics.find(([, pattern]) => pattern.test(clean))?.[0] ?? "unknown";
}

export const cityPages=regionalPages.flatMap(region=>region.cities.map(city=>{
 const slug=city.normalize("NFD").replace(/[\u0300-\u036f']/g,"").toLowerCase().replace(/[^a-z0-9]+/g,"-");
 const label=city+", "+region.code;
 return {...region,city,path:region.path+"-"+slug,title:label+" | Door repair & maintenance | FixMyDoor",frenchTitle:label+" | Réparation de portes et entretien | FixMyDoor",
 description:"Check local availability in "+label+" for door repairs, furniture assembly and property maintenance using your postal prefix. Request a quote online.",
 frenchDescription:"Vérifiez les disponibilités à "+label+" pour les portes, le montage de meubles et l’entretien avec votre préfixe postal. Demandez un devis."};
}));
