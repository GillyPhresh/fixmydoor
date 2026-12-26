import {postalAreas,Suggestions,towns} from "@/components/Choices";
import {applyLocationDefault} from "@/components/language";
import {regionalPages,cityPages} from "@shared/service-guide";
import {ServiceGuide,ShareArea} from "./ServiceGuide";
import { useEffect, useState, type FormEvent } from "react";
import { PublicHeader, PublicFooter } from "@/components/PublicChrome";
import { useDesignLanguage } from "@/components/language";
import { validFsa, jurisdictionNames, onsiteCategories, provinces } from "../../../shared/regions";
import "./commercial.css";
import "./coverage.css";

const staffApi = "/api/admin/commercial/delivery/coverage";
const categoryLabels: Record<(typeof onsiteCategories)[number], [string, string]> = {
  ASSEMBLY: ["Furniture assembly and installation", "Montage et installation de meubles"],
  MAINTENANCE: ["Door, furniture and property maintenance", "Entretien des portes, meubles et propriétés"],
};
type Rule = {
  province: string;
  city: string;
  fsa: string;
  category: string;
  active: boolean;
};
export default function Coverage({ staff = false,code }: { staff?: boolean;code?:string }) {
  const { local, language } = useDesignLanguage();
  const [service,setService]=useState<(typeof onsiteCategories)[number]>("MAINTENANCE")
  const [selected,select]=useState(code)
  const cityPage=cityPages.find(r=>r.path==="/coverage/"+selected);
  const region=cityPage??regionalPages.find(r=>r.path==="/coverage/"+selected)
  useEffect(()=>{if(!staff)applyLocationDefault(cityPage?.city||"",region?.code)},[staff,selected]);
  const fr=language==="fr"
  const [demand, setDemand] = useState<
    {
      province: string;
      city: string;
      requests: number;
      applicants: number;
      technicians: number;
    }[]
  >([]);
  const [rules, setRules] = useState<Rule[]>([]);
  const [state, setState] = useState("idle");
  const [revision, refresh] = useState(0);
  useEffect(() => {
    if (!staff) return;
    const controller = new AbortController();
    fetch("/api/admin/commercial/delivery/expansion-demand", {
      signal: controller.signal,
    })
      .then(async r => {
        if (r.ok) setDemand(await r.json());
      })
      .catch(() => {});
    fetch(staffApi, { signal: controller.signal })
      .then(async r => {
        if (!r.ok) throw Error();
        setRules(await r.json());
      })
      .catch(() => {
        if (!controller.signal.aborted) setState("error");
      });
    return () => controller.abort();
  }, [staff, revision]);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fields = new FormData(e.currentTarget);
    const scope = Object.fromEntries(
      ["province", "city", "fsa", "category"].map(k => [
        k,
        String(fields.get(k) || "").trim(),
      ])
    );
    if(!staff&&!validFsa(scope.province,scope.fsa.toUpperCase())){setState("invalid");return}
    setState("loading");
    try {
      const response = staff
        ? await fetch(staffApi, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              ...scope,
              active: fields.get("status") === "active",
              verified: fields.has("verified"),
              evidence: fields.get("evidence"),
            }),
          })
        : await fetch("/api/coverage?" + new URLSearchParams(scope));
      if (!response.ok) throw Error();
      if (staff) {
        setState("saved");
        refresh(n => n + 1);
      } else
        setState(
          (await response.json()).available ? "available" : "unavailable"
        );
    } catch {
      setState("error");
    }
  }
  return (
    <>
      {!staff && <PublicHeader />}
      <main className={"cm-shell fd-coverage"+(staff?" staff-coverage":"")}>
        <div className={staff?"":"area-header"}>
        <h1>
          {staff
            ? local("Regional service controls", "Gestion des secteurs")
            : region ? (cityPage?.city??jurisdictionNames[region.code][fr?1:0])+local(" service availability"," · Disponibilité des services") : local(
                "Check on-site service coverage",
                "Vérifier le service sur place"
              )}
        </h1>
        <p>
          {local(
            "We accept service requests across Canada. On-site appointments are confirmed only where an approved, available technician covers the postal area.",
            "Nous acceptons les demandes partout au Canada. Les rendez-vous sur place sont confirmés uniquement là où un technicien approuvé et disponible couvre le secteur postal."
          )}
        </p>
        {region&&<p><strong>{local("Postal prefixes","Préfixes postaux")} · {region.prefixes}</strong></p>}
        {region&&!staff&&<div style={{display:"flex",gap:12,flexWrap:"wrap"}}>{cityPages.filter(c=>c.code===region.code).map(c=><a key={c.path} href={c.path+(fr?"?lang=fr":"")}>{c.city} →</a>)}</div>}
        {region&&!staff&&<section style={{paddingBlock:12}}>
          <h2>{local("Request a quote in ","Demander un devis · ")}{cityPage?.city??jurisdictionNames[region.code][fr?1:0]}</h2>
          <p>{local("For a door repair, include a photo of the hinge or latch and tell us where the door sticks. For furniture assembly, include the model and number of items.","Pour une réparation de porte, ajoutez une photo de la charnière ou du loquet et indiquez où la porte coince. Pour le montage de meubles, précisez le modèle et la quantité.")}</p>
          <div style={{display:"flex",gap:12,flexWrap:"wrap"}}>{[["/request-a-repair",local("Request a repair","Demander une réparation")],["/services/commercial",local("Property management","Gestion immobilière")],["/technician-application",local("Apply as a technician","Devenir technicien")]].map(([path,label])=><a key={path} style={{paddingBlock:10}} href={path+"?region="+region.code+(fr?"&lang=fr":"")}>{label} →</a>)}</div>
        </section>}
        {!staff&&<ShareArea key={language+selected} path={region?.path??"/coverage"} fr={fr}/>}
        </div>
        <form
          className="cm-panel"
          onSubmit={submit}
          onChange={() => setState("idle")}
        >
          <fieldset disabled={state === "loading"}>
            <label>
              Province / {local("Territory", "Territoire")}
              <select name="province" required defaultValue={region?.code??""} onChange={e=>{if(!staff)select(e.target.value.toLowerCase())}}>
                <option value="">{local("Select a province or territory", "Sélectionner une province ou un territoire")}</option>
                {provinces.map(p => (
                  <option key={p} value={p}>{jurisdictionNames[p][language === "en" ? 0 : 1]} ({p})</option>
                ))}
              </select>
            </label>
            <label>
              {local("City", "Ville")}
              <input required={!staff} maxLength={100} name="city" onChange={e=>{if(!staff)applyLocationDefault(e.target.value,region?.code)}} key={selected} defaultValue={cityPage?.city??""} list="community-options"/><Suggestions id="community-options" items={towns(region?.code)}/>
            </label>
            <label>
              {local(
                "First three postal code characters",
                "Trois premiers caractères du code postal"
              )}
              <Suggestions id="coverage-prefix" items={postalAreas(region?.code)}/><input list="coverage-prefix" name="fsa" required={!staff} autoCapitalize="characters" autoComplete="postal-code" maxLength={3} pattern="[A-Za-z][0-9][A-Za-z]" />
            </label>
            <label>
              {local("Service category", "Catégorie de service")}
              <select name="category" value={service} onChange={e=>setService(e.target.value as typeof service)}>
                {onsiteCategories.map(category => (
                  <option key={category} value={category}>
                    {staff ? local(...categoryLabels[category]) : category==="ASSEMBLY"?local("Furniture assembly","Montage de meubles"):local("Repairs & upkeep","Réparations et entretien")}
                  </option>
                ))}
              </select>
              {!staff&&<small>{local(...categoryLabels[service])}</small>}
            </label>
            {staff && (
              <>
                <p>
                  {local(
                    "Leave the city blank for a province-wide rule. Suspensions take precedence.",
                    "Laissez la ville vide pour une règle provinciale. Les suspensions sont prioritaires."
                  )}
                </p>
                <label>
                  {local("Decision", "Décision")}
                  <select name="status">
                    <option value="suspended">
                      {local("Suspend", "Suspendre")}
                    </option>
                    <option value="active">
                      {local("Activate", "Activer")}
                    </option>
                  </select>
                </label>
                <label>
                  {local(
                    "Reason and verification reference",
                    "Motif et référence de vérification"
                  )}
                  <input required maxLength={500} name="evidence" />
                </label>
                <label>
                  <input type="checkbox" name="verified" />
                  {local(
                    "I verified licensing, insurance, technician availability and operating coverage.",
                    "J’ai vérifié les permis, les assurances, la disponibilité des techniciens et la couverture opérationnelle."
                  )}
                </label>
              </>
            )}
            <button>
              {staff
                ? local("Save decision", "Enregistrer")
                : local("Check availability", "Vérifier la disponibilité")}
            </button>
          </fieldset>
        </form>
        <div role="status">
          {state==="invalid"&&local("Check that the postal prefix matches your province or territory.","Vérifiez que le préfixe postal correspond à votre province ou territoire.")}
          {state === "saved" &&
            local("Decision saved.", "Décision enregistrée.")}
          {state === "error" &&
            local(
              "Unable to complete this request. Check the fields and your access.",
              "Impossible de traiter la demande. Vérifiez les champs et votre accès."
            )}
          {state === "available" && (
            <p>
              {local(
                "Local coverage is available. Staff will confirm the appointment.",
                "Ce secteur est desservi. Notre équipe confirmera le rendez-vous."
              )}{" "}
              <a href="/request-a-repair">
                {local("Request a repair", "Demander une réparation")}
              </a>
            </p>
          )}
          {state === "unavailable" && (
            <p>
              {local(
                "We need to confirm availability for this area. You can still request service without paying.",
                "Nous devons confirmer la disponibilité locale. Vous pouvez soumettre une demande sans paiement."
              )}{" "}

              <a href="/request-a-repair">
                {local("Request service", "Demander un service")}
              </a>
            </p>
          )}
        </div>
        {staff && (
          <section>
            <h2>
              {local(
                "Regional demand and recruiting",
                "Demandes et recrutement par région"
              )}
            </h2>
            <ul>
              {demand.map(d => (
                <li key={d.province + d.city}>
                  {d.city}, {d.province} · {d.requests}{" "}
                  {local("requests", "demandes")} · {d.applicants}{" "}
                  {local("applicants", "candidatures")} · {d.technicians}{" "}
                  {local("eligible technicians", "techniciens admissibles")}
                </li>
              ))}
            </ul>
          </section>
        )}
        {staff && (
          <ul>
            {rules.map(r => (
              <li key={[r.province, r.city, r.fsa, r.category].join("/")}>
                {[r.province, r.city, r.fsa, r.category]
                  .filter(Boolean)
                  .join(" · ")}{" "}
                —{" "}
                {r.active
                  ? local("Active", "Actif")
                  : local("Suspended", "Suspendu")}
              </li>
            ))}
          </ul>
        )}
        {!staff&&<><section className="area-links"><h2>{local("Service areas across Canada","Secteurs desservis au Canada")}</h2>
        <p>{local("Choose a province or territory to check your community.","Choisissez une province ou un territoire pour vérifier votre localité.")}</p><div>{regionalPages.map(r=><a key={r.code} aria-current={r===region?"page":undefined} href={r.path+(fr?"?lang=fr":"")}>{jurisdictionNames[r.code][fr?1:0]} <span>→</span></a>)}</div></section><ServiceGuide/></>}
      </main>
      {!staff && <PublicFooter/>}
    </>
  );
}
