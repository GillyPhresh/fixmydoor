// CAD cents. The same service and scope have one price across Canadian coverage areas.
export const serviceCodes = [
 "door-repair","door-alignment","hinge-repair","door-installation","door-replacement",
 "entry-door-installation","furniture-assembly","furniture-repair","home-repairs",
 "property-maintenance","commercial-maintenance","recurring-maintenance","remote","advance"
] as const;
export type ServiceCode = typeof serviceCodes[number];
export const packages: Record<ServiceCode,[number,string,string,string,string]> = {
 "door-repair":[15900,"Door repair","Réparation de porte","One door · minor repairs up to 75 min","Une porte · réparations mineures, 75 min max."],
 "door-alignment":[12900,"Door alignment","Alignement","Adjust one rubbing door · up to 60 min","Ajustement d’une porte qui frotte · 60 min max."],
 "hinge-repair":[13900,"Hinge repair","Charnières","Refit up to 3 hinges on one door · 60 min max.","Ajuster jusqu’à 3 charnières sur une porte · 60 min max."],
 "door-installation":[24900,"Interior door installation","Pose intérieure","Hang one supplied, pre-cut interior door in a ready frame · 2 h max.","Pose d’une porte intérieure précoupée fournie, cadre prêt · 2 h max."],
 "door-replacement":[29900,"Interior door replacement","Remplacement intérieur","Swap one matching interior door, existing frame · 2.5 h, no disposal","Remplacement à l’identique, cadre existant · 2 h 30, sans évacuation"],
 "entry-door-installation":[49900,"Entry door installation","Pose de porte d’entrée","Fit one supplied single entry door in a ready frame · 4 h, no locks","Pose d’une porte simple fournie, cadre prêt · 4 h, sans serrure"],
 "furniture-assembly":[14900,"Furniture assembly","Montage de meuble","One standard flat-pack item · up to 90 min, no wall mounting","Un meuble en kit standard · 90 min max., sans fixation murale"],
 "furniture-repair":[14900,"Furniture repair","Réparation de meuble","One item · minor joint or drawer repair, 75 min max.","Un meuble · réparation mineure de joint ou tiroir, 75 min max."],
 "home-repairs":[14900,"Home repair","Réparation résidentielle","Minor household fixes at one address · 75 min max.","Petits travaux à une adresse · 75 min max."],
 "property-maintenance":[21900,"Property maintenance","Entretien immobilier","One unit · routine upkeep and minor fixes, 2 h max.","Un logement · entretien courant et petits travaux, 2 h max."],
 "commercial-maintenance":[24900,"Commercial visit","Visite commerciale","One business location · minor repairs, 2 h max., single visit","Un local · réparations mineures, 2 h max., visite unique"],
 "recurring-maintenance":[19900,"Maintenance visit","Visite d’entretien","One routine maintenance visit · 90 min max., no auto-renewal","Une visite d’entretien · 90 min max., sans renouvellement"],
 remote:[4900,"Remote consultation","Consultation à distance","20-minute remote assessment","Évaluation à distance de 20 minutes"],
 advance:[4900,"Inspection deposit","Acompte d’inspection","On-site inspection · credited to final invoice","Inspection sur place · acompte déduit de la facture finale"]
};
const aliases: Record<string,ServiceCode> = {
 "furniture-installation":"furniture-assembly","home-repairs-&-installation":"home-repairs",
 "general-home-repair":"home-repairs","home-repair":"home-repairs",
 "property-maintenance-repair":"property-maintenance","commercial-service-agreements":"commercial-maintenance",
 "door-repair-installation":"door-repair","door-repair-and-installation":"door-repair"
};
export function priceCode(service:string){
 const key=service.trim().toLowerCase().replace(/\s+/g,"-");
 return Object.hasOwn(aliases,key)?aliases[key]:serviceCodes.find(c=>c===key&&c!=="remote"&&c!=="advance");
}
export function standardRate(code:ServiceCode){
 const [cents,,,en,fr]=packages[code];
 return {code,cents,scope:en+" / "+fr,enabled:true};
}
export function rateName(code:string,fr=false){
 return Object.hasOwn(packages,code)?packages[code as ServiceCode][fr?2:1]:code;
}
export function localizedScope(scope:string,fr=false){
 const parts=scope.split(" / ");
 return parts.length===2?parts[fr?1:0]:scope;
}

export function packageTerms(code:string,fr:boolean) {
  if(code==="remote") return fr ? "Consultation vidéo uniquement. Les travaux sur place sont exclus." : "Video advice only. On-site work is separate.";
  if(code==="advance") return fr ? "Nous déduirons cet acompte de la facture finale. Vous approuverez le devis avant les travaux." : "We’ll credit this deposit to your final invoice. You’ll approve the quote before repairs begin.";
  return fr ? "La visite locale et la main-d’œuvre sont incluses. Les pièces, matériaux et travaux supplémentaires exigent votre accord et sont facturés séparément." : "Includes the local visit and labour. Parts, materials and extra work cost more and need your approval.";
}

export function invoicePackage(i:{createdBy:string;description:string},remote:boolean) {
  if(!["fixed-service","booking-advance"].includes(i.createdBy))return;
  const code=i.createdBy==="booking-advance"?"advance":remote?"remote":"visit";
  const scope=i.description.replace(/ · (Member \/ Membre|Referral \/ Parrainage) −CA\$[0-9.]+$/,"");
  return {code,scope};
}
