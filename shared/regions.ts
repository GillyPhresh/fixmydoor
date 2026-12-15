export const provinces = [
  "AB",
  "BC",
  "MB",
  "NB",
  "NL",
  "NS",
  "NT",
  "NU",
  "ON",
  "PE",
  "QC",
  "SK",
  "YT",
] as const;
export const jurisdictionNames: Record<(typeof provinces)[number], [string, string]> = {
  AB: ["Alberta", "Alberta"],
  BC: ["British Columbia", "Colombie-Britannique"],
  MB: ["Manitoba", "Manitoba"],
  NB: ["New Brunswick", "Nouveau-Brunswick"],
  NL: ["Newfoundland and Labrador", "Terre-Neuve-et-Labrador"],
  NS: ["Nova Scotia", "Nouvelle-Écosse"],
  NT: ["Northwest Territories", "Territoires du Nord-Ouest"],
  NU: ["Nunavut", "Nunavut"],
  ON: ["Ontario", "Ontario"],
  PE: ["Prince Edward Island", "Île-du-Prince-Édouard"],
  QC: ["Quebec", "Québec"],
  SK: ["Saskatchewan", "Saskatchewan"],
  YT: ["Yukon", "Yukon"],
};
// Every category still requires an individual administrator approval and a
// current service grant before dispatch. Regulated work is never inferred from
// an applicant's self-reported skills.
export const onsiteCategories = [
  "ASSEMBLY",
  "MAINTENANCE",
  "LOCKSMITH",
  "SECURITY_SYSTEM",
  "ELECTRICAL",
] as const;
const bookingCategories: Record<string, string> = {
  "home-repairs-&-installation": "MAINTENANCE",
  "recurring-maintenance": "MAINTENANCE",
  "commercial-service-agreements": "MAINTENANCE",
  "property-maintenance": "MAINTENANCE",
  "property-maintenance-repair": "MAINTENANCE",
  "commercial-maintenance": "MAINTENANCE",
  "home-repair": "MAINTENANCE",
  "home-repairs": "MAINTENANCE",
  "general-home-repair": "MAINTENANCE",
  "door-repair-installation": "MAINTENANCE",
  "door-repair-and-installation": "MAINTENANCE",
  "door-installation": "MAINTENANCE",
  "entry-door-installation": "MAINTENANCE",
  "door-replacement": "MAINTENANCE",
  "hinge-repair": "MAINTENANCE",
  "furniture-assembly": "ASSEMBLY",
  "furniture-installation": "ASSEMBLY",
  "furniture-repair": "MAINTENANCE",
  "door-alignment": "MAINTENANCE",
  "door-repair": "MAINTENANCE",
  "lock-rekeying": "LOCKSMITH",
  "locksmith": "LOCKSMITH",
  "security-system": "SECURITY_SYSTEM",
  electrical: "ELECTRICAL",
};
export function bookingCategory(service: string) {
  return Object.hasOwn(
    bookingCategories,
    service.trim().toLowerCase().replace(/\s+/g, "-")
  )
    ? bookingCategories[service.trim().toLowerCase().replace(/\s+/g, "-")]
    : "";
}
export const cityKey = (city: string) =>
  city
    .trim()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toUpperCase()
    .replace(/\s+/g, " ");
const postalLetters: Record<string, string> = {
  NL: "A",
  NS: "B",
  PE: "C",
  NB: "E",
  QC: "GHJ",
  ON: "KLMNP",
  MB: "R",
  SK: "S",
  AB: "T",
  BC: "V",
  YT: "Y",
  NT: "X",
  NU: "X",
};
export function validFsa(province: string, fsa: string) {
  if (
    !/^[ABCEGHJ-NPRSTVXY]\d[ABCEGHJ-NPRSTVWXYZ]$/.test(fsa) ||
    !postalLetters[province]?.includes(fsa[0])
  )
    return false;
  if (province === "NU") return ["X0A", "X0B", "X0C"].includes(fsa);
  if (province === "NT") return ["X0E", "X0G", "X1A"].includes(fsa);
  return true;
}
