import {Suggestions,towns} from "@/components/Choices";
import {applyLocationDefault} from "@/components/language";
import { Agreement,Interests,PolicyLink } from "./Policies";
import {policyVersion,scopes} from "../../../shared/scopes";
import { PublicHeader, PublicFooter } from "@/components/PublicChrome";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { ArrowLeft, ArrowRight, CheckCircle2, ClipboardList, MapPin, ShieldCheck, Wrench } from "lucide-react";
import axios from "axios";
import { useDesignLanguage } from "@/components/language";
import "./commercial.css";
import "./recruitment-apply.css";

import { jurisdictionNames, onsiteCategories, provinces, validFsa } from "../../../shared/regions";
const statuses = ["NEW", "SCREENING", "INTERVIEW", "ONBOARDING", "CLOSED"] as const;
type Status = typeof statuses[number];
type Application = {
  id: string; name: string; email: string; phone: string; city: string; province: string;
  serviceFsa: string; serviceRadiusKm: number; requestedCategories: string;
  experience: string; status: Status; reviewNote: string; version: number;
};
const labels: Record<Status, [string, string]> = {
  NEW: ["New", "Nouvelles"], SCREENING: ["Screening", "Présélection"],
  INTERVIEW: ["Interview", "Entretien"], ONBOARDING:["Qualification review","Vérification des qualifications"], CLOSED: ["Closed", "Fermées"],
};
function Header({ staff = false }: { staff?: boolean }) {
  const { language, setLanguage, local } = useDesignLanguage();
  return <header className="fd-recruit-header">
    <div className="fd-wrap">
      <a className="fd-recruit-brand" href={staff ? "/admin/commercial" : "/"}><ArrowLeft aria-hidden="true" />{staff ? local("Service management", "Gestion des services") : "FixMyDoor Services"}</a>
      <button className="fd-button fd-button-outline" type="button" onClick={() => setLanguage(language === "en" ? "fr" : "en")} lang={language === "en" ? "fr" : "en"}>{language === "en" ? "Français" : "English"}</button>
    </div>
  </header>;
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="fd-field"><span>{label}</span>{children}</label>;
}

export function TechnicianApplicationPage() {
  const { language, local } = useDesignLanguage();
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const posting = useRef(false);
  const [issue,setIssue] = useState("");
  function postalArea(value:string) {
    return value.toUpperCase().replace(/[ -]/g,"").slice(0,3);
  }
  function suggestRegion(field:HTMLInputElement) {
    const region=field.form?.elements.namedItem("province") as HTMLSelectElement|null;
    if(region && !region.value){
      const match=provinces.filter(p=>validFsa(p,postalArea(field.value)));
      if(match.length===1)region.value=match[0];
    }
  }
  const confirmation = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (state === "sent") confirmation.current?.focus(); }, [state]);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if(posting.current)return;
    const form = event.currentTarget;
    const formData = new FormData(form);
    const flag=(selector:string,message:string)=>{
      setIssue(message);
      const input=form.querySelector<HTMLElement>(selector);
      input?.focus();
      input?.scrollIntoView({block:"center"});
    };
    for(const [name,value] of formData)if(typeof value==="string" && name!=="requestedCategories")formData.set(name,value.trim());
    const postal=String(formData.get("serviceFsa")).toUpperCase().replace(/[ -]/g,"");
    const area=postalArea(postal);
    if(!validFsa(String(formData.get("province")),area) || (postal.length!==3 && !/^...\d[ABCEGHJ-NPRSTVWXYZ]\d$/.test(postal)))
      return flag("[name=serviceFsa]",local("Check your postal code and province or territory.","Vérifiez votre code postal et votre province ou territoire."));
    formData.set("serviceFsa",area);
    if(!formData.has("requestedCategories"))
      return flag("input[type=search]",local("Select at least one skill before applying.","Sélectionnez au moins une compétence."));
    if(String(formData.get("experience")).length<10)
      return flag("[name=experience]",local("Add a short example of the work you do.","Donnez un exemple de vos travaux."));
    setIssue("");
    posting.current=true;
    const data = {
      ...Object.fromEntries(formData),
      accepted:formData.has("accepted"),language,policyVersion,
      requestedCategories: formData.getAll("requestedCategories").map(String),
    };
    setState("sending");
    try {
      await axios.post("/api/technician-applications", data);
      setState("sent");
    } catch {
      setState("error");
    } finally {posting.current=false;}
  }

  return <main className="fd-recruit" lang={language} data-no-translate>
    <PublicHeader/>
    <section className="fd-recruit-intro">
      <img className="recruit-photo" fetchPriority="high" src="/brand-scenes/technician-canada.webp" width="1536" height="1024" alt=""/>
      <div className="fd-wrap">
        <p className="fd-kicker"><Wrench aria-hidden="true" />{local("Technician network", "Réseau de techniciens")}</p>
        <h1>{local("Join the FixMyDoor Technician Network", "Rejoignez le réseau de techniciens FixMyDoor.")}</h1>
        <p>{local("Apply from any province or territory. Tell us where you work and what you do. No account or résumé required.","Postulez partout au Canada. Indiquez votre secteur et vos compétences. Aucun compte ni CV requis.")}</p>
        <a className="fd-button recruit-start" href="#application">{local("Start application","Commencer ma candidature")} <ArrowRight aria-hidden="true"/></a>
      </div>
    </section>
    <div className="fd-wrap fd-recruit-layout" id="application">
      <section className="fd-surface fd-apply">
        {state === "sent" ? <div className="fd-success" role="status"><CheckCircle2 aria-hidden="true" />
          <h2 tabIndex={-1} ref={confirmation}>{local("Application received.", "Candidature reçue.")}</h2>
          <p>{local("Our team will review your details and contact you if there’s a match.", "Notre équipe étudiera votre dossier et vous contactera si votre profil répond à nos besoins.")}</p>
          <a className="fd-button fd-button-outline" href="/">{local("Return to the website", "Retour au site")}</a>
        </div> : <form onSubmit={submit} onChange={()=>{if(issue)setIssue("");if(state==="error")setState("idle")}} aria-busy={state === "sending"}>
          <h2>{local("Apply to join", "Poser votre candidature")}</h2>
          <fieldset><legend><span className="step-mark">1</span>{local("Contact and location", "Coordonnées et emplacement")}</legend>
            <div className="fd-field-grid">
              <Field label={local("Full name", "Nom complet")}><input name="name" autoComplete="name" required minLength={2} maxLength={120} /></Field>
              <Field label={local("Email address", "Adresse courriel")}><input name="email" type="email" autoComplete="email" required maxLength={180} /></Field>
              <Field label={local("Phone number", "Téléphone")}><input name="phone" type="tel" autoComplete="tel" required minLength={7} maxLength={35} /></Field>
              <Field label={local("City", "Ville")}><Suggestions id="recruit-cities" items={towns()}/><input name="city" autoComplete="address-level2" list="recruit-cities" required minLength={2} maxLength={100} onChange={e=>applyLocationDefault(e.target.value)}/></Field>
              <Field label={local("Province or territory", "Province ou territoire")}><select name="province" required defaultValue={provinces.find(p=>p===new URLSearchParams(location.search).get("region"))??""}><option value="">{local("Select a province or territory", "Sélectionner une province ou un territoire")}</option>{provinces.map(p => <option key={p} value={p}>{jurisdictionNames[p][language === "en" ? 0 : 1]} ({p})</option>)}</select></Field>
              <Field label={local("Postal code or first 3 characters", "Code postal ou 3 premiers caractères")}><input name="serviceFsa" autoComplete="postal-code" autoCapitalize="characters" required minLength={3} maxLength={7} placeholder="H3G" onChange={e=>suggestRegion(e.currentTarget)}/></Field>
              <Field label={local("Service radius", "Rayon de service")}><select name="serviceRadiusKm" required defaultValue="50">{[25, 50, 100, 250, 500].map(km => <option value={km} key={km}>{km} km</option>)}</select></Field>
            </div>
            <p className="fd-help">{local("Only the first three postal characters are sent. We confirm your service area before assigning work.", "Seuls les trois premiers caractères du code postal sont envoyés. Nous confirmons votre secteur avant toute affectation.")}</p>
          </fieldset>
          <fieldset><legend><span className="step-mark">2</span>{local("Services and qualifications", "Services et qualifications")}</legend>
            <Interests/>
            <Field label={local("Tell us about the work you do", "Décrivez les travaux que vous réalisez")}>
              <textarea name="experience" placeholder={local("For example, I’ve repaired doors and fitted hinges for three years.","Par exemple, je répare des portes et pose des charnières depuis trois ans.")} aria-describedby="application-summary" required minLength={10} maxLength={2000} rows={4} />
            </Field>
            <p className="fd-help" id="application-summary">{local("Include your specialties and experience. Do not upload or enter licence numbers, ID, or insurance documents here; we will request required documents securely during screening.", "Précisez vos spécialités et votre expérience. Ne téléversez pas et ne saisissez pas de numéros de permis, pièces d’identité ou documents d’assurance ici; nous demanderons les documents requis de façon sécurisée pendant la présélection.")}</p>
          </fieldset>
          <h3><span className="step-mark">3</span>{local("Review and submit","Vérifier et envoyer")}</h3>
          <Agreement/><p className="fd-help"><a href="/privacy-policy">{local("Privacy policy", "Politique de confidentialité")}</a></p>
          {issue && <p className="fd-error" role="alert">{issue}</p>}
          {state === "error" && <p className="fd-error" role="alert">{local("We couldn’t submit your application. Check your entries or try again shortly.", "L’envoi a échoué. Vérifiez vos renseignements ou réessayez dans quelques instants.")}</p>}
          <button type="submit" className="fd-button fd-button-primary" disabled={state === "sending"}>{state === "sending" ? local("Submitting…", "Envoi en cours…") : local("Submit application", "Envoyer la candidature")} <ArrowRight aria-hidden="true" /></button>
        </form>}
      </section>
      <aside className="fd-recruit-process"><PolicyLink/>
        <h2>{local("What happens next", "Les prochaines étapes")}</h2>
        <ol>
          <li><MapPin aria-hidden="true" /><div><h3>{local("Service area review", "Examen du secteur")}</h3><p>{local("We check where you work and the services you offer.", "Nous vérifions votre secteur et les services que vous offrez.")}</p></div></li>
          <li><ClipboardList aria-hidden="true" /><div><h3>{local("Conversation and screening", "Entretien et présélection")}</h3><p>{local("If there’s a match, we’ll contact you for more information.", "Si votre profil correspond à nos besoins, nous vous contacterons pour en savoir plus.")}</p></div></li>
          <li><ShieldCheck aria-hidden="true" /><div><h3>{local("Qualification review", "Vérification des qualifications")}</h3><p>{local("We verify applicable qualifications before assigning work.", "Nous vérifions les qualifications requises avant d’attribuer des travaux.")}</p></div></li>
        </ol>
      </aside>
    </div>
    <PublicFooter/>
  </main>;
}

export function RecruitmentReviewPage() {
  const { language, local } = useDesignLanguage();
  const [status, setStatus] = useState<Status>(()=>statuses.find(v=>v===new URLSearchParams(location.search).get("stage"))??"NEW");
  const [page, setPage] = useState(0);
  const [revision, reload] = useState(0);
  const [rows, setRows] = useState<Application[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<"auth" | "load" | "save" | "conflict" | "saved" | null>(null);
  const [invitationLinks, setInvitationLinks] = useState<Record<string, string>>({});
  const [inviting, setInviting] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const url = "/api/admin/technician-applications";

  useEffect(() => {
    const controller = new AbortController();
    setLoaded(false);
    setRows([]);
    setHasMore(false);
    axios.get<{ records: Application[]; hasMore: boolean }>(url, {
      params: { status, page }, signal: controller.signal,
    }).then(({ data }) => {
      setRows(data.records);
      setHasMore(data.hasMore);
      setLoaded(true);
    }).catch(error => {
      if (controller.signal.aborted) return;
      setNotice(axios.isAxiosError(error) && error.response?.status === 401 ? "auth" : "load");
    });
    return () => controller.abort();
  }, [status, page, revision]);

  async function save(event: FormEvent<HTMLFormElement>, row: Application) {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setNotice(null);
    try {
      await axios.patch(url + "/" + encodeURIComponent(row.id), { ...data, version: row.version });
      setNotice("saved");
      reload(n => n + 1);
    } catch (error) {
      setNotice(axios.isAxiosError(error) && error.response?.status === 409 ? "conflict" : "save");
    } finally {
      setBusy(false);
    }
  }

  async function inviteForVerification(row: Application) {
    setInviting(row.id);
    setNotice(null);
    try {
      const { data } = await axios.post<{ invitationUrl?: string }>("/api/admin/portal/invitations", { kind: "TECHNICIAN", entityId: "application-" + row.id });
      if (data.invitationUrl) setInvitationLinks(current => ({ ...current, [row.id]: data.invitationUrl! }));
      setNotice("saved");
    } catch {
      setNotice("save");
    } finally {
      setInviting(null);
    }
  }

  const notices = {
    auth: local("Sign in to review applications.", "Connectez-vous pour examiner les candidatures."),
    load: local("Unable to load applications.", "Impossible de charger les candidatures."),
    save: local("Unable to save the review.", "Impossible d’enregistrer l’évaluation."),
    conflict: local("This application changed. Reload before editing.", "La candidature a changé. Rechargez-la avant de la modifier."),
    saved: local("Review saved.", "Évaluation enregistrée."),
  };
  return <main className="fd-recruit fd-review" lang={language} data-no-translate>
    <Header staff />
    <div className="fd-wrap fd-review-body">
      <p className="fd-kicker"><ClipboardList aria-hidden="true" />{local("Recruitment", "Recrutement")}</p>
      <h1>{local("Technician applications", "Candidatures de techniciens")}</h1>
      <p>{local("Review applicants before verifying qualifications in technician management.", "Examinez les candidatures avant de vérifier les qualifications dans la gestion des techniciens.")}</p>
      <div className="fd-work-nav fd-review-filters" role="group" aria-label={local("Filter by status", "Filtrer par statut")}>
        {statuses.map(value => <button key={value} type="button" disabled={busy} aria-pressed={status === value} onClick={() => { setStatus(value); setPage(0); setNotice(null); }}>{local(...labels[value])}</button>)}
      </div>
      {notice && <p className={notice === "saved" ? "fd-success" : "fd-error"} role={notice === "saved" ? "status" : "alert"}>{notices[notice]} {notice === "auth" && <a href="/admin">{local("Open sign-in", "Ouvrir la connexion")}</a>} {["load", "conflict"].includes(notice) && <button className="fd-button fd-button-outline" onClick={() => { setNotice(null); reload(n => n + 1); }}>{local("Reload", "Recharger")}</button>}</p>}
      {!loaded && !notice && <p role="status">{local("Loading applications…", "Chargement des candidatures…")}</p>}
      {loaded && rows.length === 0 && <p className="fd-surface fd-no-results">{local("No applications in this status.", "Aucune candidature pour ce statut.")}</p>}
      <div className="fd-review-list">
        {rows.map(row => <article className="fd-surface fd-applicant" key={row.id + ":" + row.version}>
          <div className="fd-applicant-head">
            <div className="fd-avatar" aria-hidden="true">{row.name.trim().slice(0, 1).toUpperCase()}</div>
            <div><h2>{row.name}</h2><p><MapPin aria-hidden="true" /> {row.city}, {row.province}</p></div>
            <span className="fd-status" data-state={row.status}>{local(...labels[row.status])}</span>
          </div>
          <details className="fd-disclosure">
            <summary>{local("Open application", "Ouvrir la candidature")}</summary>
            <dl className="fd-applicant-details">
              <div><dt>{local("Email address", "Adresse courriel")}</dt><dd>{row.email}</dd></div>
              <div><dt>{local("Phone number", "Téléphone")}</dt><dd>{row.phone}</dd></div>
              <div><dt>{local("Service base and radius", "Point de départ et rayon")}</dt><dd>{row.serviceFsa} · {row.serviceRadiusKm} km</dd></div>
              <div><dt>{local("Requested service categories", "Catégories de services demandées")}</dt><dd>{(() => { try { return JSON.parse(row.requestedCategories).map((code:string)=>scopes.find(s=>s.code===code)?.[language]??code).join(", "); } catch { return ""; } })()}</dd></div>
              <div><dt>{local("Services and qualifications", "Services et qualifications")}</dt><dd>{row.experience}</dd></div>
            </dl>
            {["CLOSED","ONBOARDING"].includes(row.status) ? <>
              <p>{row.reviewNote}</p>
              {row.status === "ONBOARDING" && <div className="fd-actions">
                <button className="fd-button fd-button-primary" type="button" disabled={busy || inviting === row.id} onClick={() => void inviteForVerification(row)}>{inviting === row.id ? local("Creating secure invitation…", "Création de l’invitation sécurisée…") : local("Invite applicant to upload verification documents", "Inviter la personne à téléverser ses documents de vérification")}</button>
                {invitationLinks[row.id] && <a className="fd-button fd-button-outline" href={invitationLinks[row.id]}>{local("Open technician portal invitation", "Ouvrir l’invitation au portail technicien")}</a>}
              </div>}
            </> : <form onSubmit={event => void save(event, row)}>
              <Field label={local("Review status", "Statut de l’évaluation")}><select name="status" defaultValue={row.status === "NEW" ? "SCREENING" : row.status}>
                {statuses.filter(value => value !== "NEW" && (value !== "ONBOARDING" || row.status==="INTERVIEW")).map(value => <option key={value} value={value}>{local(...labels[value])}</option>)}
              </select></Field>
              <Field label={local("Staff review note", "Note d’évaluation")}><textarea name="note" required minLength={5} maxLength={1000} defaultValue={row.reviewNote} /></Field>
              <button className="fd-button fd-button-primary" disabled={busy}>{local("Save review", "Enregistrer l’évaluation")}</button>
            </form>}
          </details>
        </article>)}
      </div>
      {(page > 0 || hasMore) && <div className="fd-actions">
        <button className="fd-button fd-button-outline" disabled={!page || busy} onClick={() => setPage(n => n - 1)}>{local("Previous", "Précédent")}</button>
        <button className="fd-button fd-button-outline" disabled={!hasMore || busy} onClick={() => setPage(n => n + 1)}>{local("Next", "Suivant")}</button>
      </div>}
    </div>
  </main>;
}
