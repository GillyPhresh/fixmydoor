export function discountedUnit(cents: number, percent: number) {
  if (
    !Number.isSafeInteger(cents) ||
    cents < 0 ||
    cents > 2147483647 ||
    !Number.isInteger(percent) ||
    percent < 1 ||
    percent > 100
  )
    throw Error("Invalid amount");
  return Math.round((cents * (100 - percent)) / 100);
}
export function campaignCopy(area: string, fr: boolean, tag: string) {
  if (tag === "recruit")
    return fr
      ? "Vous travaillez en réparation de portes, en montage de meubles ou en entretien immobilier ? Rejoignez le réseau FixMyDoor (" +
          area +
          "). Indiquez vos compétences et vos secteurs de service pour commencer la vérification."
      : "Work in door repair, furniture assembly or property maintenance? Join the FixMyDoor network (" +
          area +
          "). Tell us your skills and service areas to start verification.";
  if (tag === "commercial")
    return fr
      ? "Gestionnaires immobiliers (" +
          area +
          ") · Planifiez les réparations de portes, le montage de mobilier et l’entretien de vos immeubles avec FixMyDoor. Précisez les sites, les travaux et vos disponibilités pour obtenir un devis."
      : "Property managers (" +
          area +
          ") · Plan door repairs, furniture assembly and maintenance across your buildings with FixMyDoor. Share your sites, scope and preferred dates for a quote.";
  return fr
    ? "Vérifiez la disponibilité des techniciens dans votre secteur (" +
        area +
        ")."
    : "Check local technician availability in your area (" + area + ").";
}

export function consolePages(csv:string){
 const lines=csv.trim().split(/\r?\n/);
 const rows:{url:string;clicks:number;impressions:number}[]=[];
 for(const line of lines.slice(1)){
 const match=line.match(/^"?(https:\/\/(?:www\.)?fixmydoor\.ca\/[^",\s]*)"?,\s*"?(\d+)"?,\s*"?(\d+)"?(?:,|$)/i);
 if(!match)continue;
 const url=new URL(match[1]);
 if(/^\/(admin|api|portal|track)(?:\/|$)/i.test(url.pathname))continue;
 rows.push({url:url.pathname+(url.searchParams.get("lang")==="fr"?"?lang=fr":""),clicks:Number(match[2]),impressions:Number(match[3])});
 }
 return rows.sort((a,b)=>b.impressions-a.impressions).slice(0,25);
}