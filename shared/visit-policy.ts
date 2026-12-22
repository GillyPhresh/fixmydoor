import { cityKey } from "./regions";
import { priceCode, packages } from "./service-prices";

type Visit = {
  city?: string | null;
  country?: string | null;
  serviceProvince?: string | null;
  serviceFsa?: string | null;
  visitMode?: string | null;
  repairType?: string | null;
};

// Temporary owner-only coverage. A visual assessment never includes physical work.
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
  if (!v.city?.trim() && (!v.serviceProvince || v.serviceProvince === "QC") && !v.serviceFsa)
    return fr ? "Indiquez la ville du service." : "Enter the city where you need service.";
  return inMontreal(v) ? "" : fr
    ? "Aucun technicien disponible à cette adresse. Les visites sont temporairement limitées à Montréal."
    : "No technician is available at this address. On-site visits are temporarily limited to Montréal.";
}
