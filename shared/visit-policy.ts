import { cityKey, validFsa, provinces } from "./regions";
import { priceCode, packages } from "./service-prices";

type Visit = {
  city?: string | null;
  country?: string | null;
  serviceProvince?: string | null;
  serviceFsa?: string | null;
  visitMode?: string | null;
  repairType?: string | null;
};

// Owner dispatch remains local even though intake is national.
export function inMontreal(v: Visit) {
  return cityKey(v.city || "") === "MONTREAL" &&
    ["CANADA", "CA"].includes(cityKey(v.country || "Canada")) &&
    (!v.serviceProvince || v.serviceProvince === "QC") &&
    (!v.serviceFsa || /^H[123489]/i.test(v.serviceFsa.trim()));
}
export function allowsVideo(service = "") {
  const name = cityKey(service);
  if (["REMOTE", "REMOTE CONSULTATION", "REMOTE CONSULTATIONS", "CONSULTATION A DISTANCE", "DOOR"].includes(name)) return true;
  return (["door-repair","door-alignment","hinge-repair","furniture-repair","home-repairs"] as const)
    .some(key => priceCode(service) === key || cityKey(packages[key][2]) === name);
}
export function visitProblem(v: Visit, fr = false) {
  if (v.visitMode === "REMOTE") return allowsVideo(v.repairType || "") ? "" :
    fr ? "Ce service exige une visite sur place." : "This service requires an on-site visit.";
  if (!v.city?.trim()) return fr ? "Indiquez la ville du service." : "Enter the city where you need service.";
  if (!["CANADA","CA"].includes(cityKey(v.country || "Canada")))
    return fr ? "Choisissez une adresse au Canada." : "Choose a Canadian service address.";
  const province = v.serviceProvince?.trim().toUpperCase();
  const fsa = v.serviceFsa?.trim().toUpperCase();
  if ((province && !provinces.some(code => code === province)) ||
      (province && fsa && !validFsa(province, fsa)) ||
      (cityKey(v.city) === "MONTREAL" && !inMontreal({...v,serviceProvince:province})))
    return fr ? "Vérifiez la ville, la province et le code postal." : "Check the city, province and postal code.";
  return "";
}
