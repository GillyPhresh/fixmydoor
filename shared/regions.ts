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
export const onsiteCategories = ["ASSEMBLY", "MAINTENANCE"] as const;
const bookingCategories: Record<string, string> = {
  "property-maintenance": "MAINTENANCE",
  "furniture-assembly": "ASSEMBLY",
  "furniture-installation": "ASSEMBLY",
  "furniture-repair": "MAINTENANCE",
  "door-alignment": "MAINTENANCE",
  "door-repair": "MAINTENANCE",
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
