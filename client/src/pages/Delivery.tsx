import {Choice,Province,postalAreas,towns} from "@/components/Choices";
import { MapView } from "@/components/Map";
import {useDesignLanguage} from "@/components/language";
import {DispatchBoard} from "./Visit";
import {ComplianceDesk} from "./ComplianceDesk";
import { useEffect, useState, type FormEvent } from "react";
import axios from "axios";
import type { Technician, Job, JobEvent, ServiceGrant, TechnicianDocument } from "@prisma/client";
import { categories, nextStates } from "../../../shared/delivery";

const api = axios.create({ baseURL: "/api/admin/commercial/delivery" });
type Tech = Technician & {
  grants: ServiceGrant[];
  documents: Pick<TechnicianDocument, "id" | "kind" | "originalName" | "mediaType" | "status" | "reviewNote" | "expiresOn" | "reviewer" | "reviewedAt" | "createdAt">[];
  jobs: Pick<Job, "id" | "description" | "status">[];
};
type Order = Job & {
  completionNotice?: {state:string;expiresAt:string|null;respondedAt:string|null}|null;
  photos: { id: string; kind: string }[];
  completionEvidence: { id: string; technicianId: string; afterPhotoId: string; accuracyMeters: number; distanceMeters: number; submittedAt: Date } | null;
  materialCashApprovals: { id: string; technicianId: string; description: string; amountCents: number; status: string; emailState: string; customerConsentAt: Date | null; managementApprovedAt: Date | null; collectedAt: Date | null; receivedAt: Date | null; createdAt: Date }[];
  history: JobEvent[];
  quote: {
    invoice:{id:string}|null;
    customerId: string;
    bookingId: string | null;
    propertyId: string | null;
  };
};
type T = (en: string, fr: string) => string;
const money = (cents: number, currency = "CAD") => new Intl.NumberFormat(undefined, { style: "currency", currency }).format(cents / 100);
function fields(e: FormEvent<HTMLFormElement>) {
  e.preventDefault();
  return Object.fromEntries(
    Array.from(new FormData(e.currentTarget), ([k, v]) => [k, String(v)])
  );
}
function Input({
  name,
  label,
  value = "",
  type = "text",
  optional = false,
  options,
}: {
  name: string;
  label: string;
  value?: string;
  type?: string;
  optional?: boolean;
  options?: string[];
}) {
  const {local}=useDesignLanguage();
  const radiusOptions=["10","15","20","25","30","40","50","75","100","150","200","250","300","500"];
  const experienceOptions=["0–1","1–3","3–5","5–10","10+"].map(n=>n+local(" years"," ans"));
  if(name==="serviceRadiusKm" && value && !radiusOptions.includes(value))radiusOptions.unshift(value);
  if(name==="experience" && value && !experienceOptions.includes(value))experienceOptions.unshift(value);
  return (
    <label className="cm-field">
      {label}
      {name==="province" ? <Province value={value} required={!optional}/> :
       name==="baseFsa" ? <Choice name={name} value={value} required={!optional} options={[...new Set([...(options||[]), ...(value&&options?.includes(value)===false?[value]:[])])]} allowOther={false}/> :
       ["city","experience","serviceRadiusKm"].includes(name) ? <Choice name={name} value={value} required={!optional} type={type} options={options||(name==="serviceRadiusKm"?radiusOptions:name==="experience"?experienceOptions:undefined)} allowOther={name==="city"}/> :
       <input name={name} defaultValue={value} type={type} required={!optional}/>}
    </label>
  );
}
function Category() {
  return (
    <select name="category" aria-label="Service category">
      {categories.map(c => (
        <option key={c}>{c}</option>
      ))}
    </select>
  );
}
function useList<R>(path: string, rev: number) {
  const [rows, set] = useState<R[]>([]),
    [error, fail] = useState(false);
  useEffect(() => {
    const ctl = new AbortController();
    fail(false);
    set([]);
    api
      .get<R[]>(path, { signal: ctl.signal })
      .then(r => set(r.data))
      .catch(() => {
        if (!ctl.signal.aborted) fail(true);
      });
    return () => ctl.abort();
  }, [path, rev]);
  return { rows, error };
}
export default function Delivery({ quoteId, t }: { quoteId: string; t: T }) {
  const [area,setArea]=useState<string>()
  const [rev, refresh] = useState(0),
    [error, fail] = useState(""),
    [busy, lock] = useState(false),
    [techId, selectTech] = useState(()=>new URLSearchParams(location.search).get("tech")||""),
    [jobId, selectJob] = useState(""),
    [filter, setFilter] = useState(""),
    [unassigned, onlyOpen] = useState(false);
  useEffect(()=>setArea(undefined),[techId]);
  const techs = useList<Tech>("/technicians?" + filter, rev),
    jobs = useList<Order>("/jobs", rev);
  const tech = techs.rows.find(x => x.id === techId),
    job =
      jobs.rows.find(x => x.id === jobId) ||
      jobs.rows.find(x => quoteId && x.quoteId === quoteId);
  async function save(fn: () => Promise<unknown>) {
    if (busy) return;
    lock(true);
    fail("");
    try {
      await fn();
      refresh(x => x + 1);
    } catch (e) {
      fail(
        axios.isAxiosError(e) && typeof e.response?.data?.error === "string"
          ? e.response.data.error
          : t("Could not save.", "Échec de l’enregistrement.")
      );
    } finally {
      lock(false);
    }
  }
  return (
    <fieldset disabled={busy}>
      <h2>{t("Service delivery", "Interventions")}</h2>
      <ComplianceDesk jobs={jobs.rows} techs={techs.rows}/>
      {(error || techs.error || jobs.error) && (
        <p role="alert">
          {error || t("Could not load records.", "Chargement impossible.")}{" "}
          <button onClick={() => refresh(x => x + 1)}>
            {t("Retry", "Réessayer")}
          </button>
        </p>
      )}
      <h3>{t("Technicians", "Techniciens")}</h3>
      <form
        onSubmit={e => {
          const f = fields(e);
          setFilter(
            new URLSearchParams(
              Object.entries(f).filter(([, v]) => v)
            ).toString()
          );
        }}
      >
        <Input name="name" label={t("Name", "Nom")} optional />
        <Input
          name="city"
          label={t("Coverage city", "Ville desservie")}
          optional
        />
        <select aria-label="Category filter" name="category">
          <option value="">{t("All services", "Tous les services")}</option>
          {categories.map(c => (
            <option key={c}>{c}</option>
          ))}
        </select>
        <select aria-label="Availability" name="available">
          <option value="">
            {t("Any availability", "Toute disponibilité")}
          </option>
          <option value="true">{t("Available", "Disponible")}</option>
          <option value="false">{t("Unavailable", "Indisponible")}</option>
        </select>
        <button>{t("Search", "Rechercher")}</button>
      </form>
      <select
        aria-label="Technician"
        value={tech?.id || ""}
        onChange={e => selectTech(e.target.value)}
      >
        <option value="">{t("New technician", "Nouveau technicien")}</option>
        {techs.rows.map(p => (
          <option value={p.id} key={p.id}>
            {p.name} · {p.status}
          </option>
        ))}
      </select>
      <form
        key={tech?.id || "new"} onChange={e=>{const input=e.target as HTMLSelectElement;if(input.name==="province")setArea(input.value)}}
        onSubmit={e => {
          const f = fields(e);
          void save(async () => {
            const data = { ...f, available: f.available === "on" };
            if (tech) await api.put("/technicians/" + tech.id, data);
            else {
              const r = await api.post("/technicians", data);
              setFilter("");
              selectTech(r.data.id);
            }
          });
        }}
      >
        <Input
          name="name"
          label={t("Full name", "Nom complet")}
          value={tech?.name}
        />
        <Input
          name="email"
          type="email"
          label={t("Email", "Courriel")}
          value={tech?.email}
        />
        <Input
          name="phone"
          label={t("Phone", "Téléphone")}
          value={tech?.phone}
        />
        <Input name="province" label="Province" value={tech?.province} />
        <Input name="city" label={t("City", "Ville")} value={tech?.city} options={towns(area??tech?.province)} />
        <Input name="baseFsa" label={t("Technician service postal area (first 3 characters)", "Secteur postal du technicien (3 premiers caractères)")} value={tech?.baseFsa} options={postalAreas(area??tech?.province)} />
        <Input name="serviceRadiusKm" type="number" label={t("Maximum service radius (km)", "Rayon de service maximal (km)")} value={tech?.serviceRadiusKm ? String(tech.serviceRadiusKm) : "50"} />
        <Input
          name="experience"
          label={t("Experience", "Expérience")}
          value={tech?.experience}
          optional
        />
        <Input
          name="notes"
          label={t("Private notes", "Notes internes")}
          value={tech?.notes}
          optional
        />
        <label>
          <input
            type="checkbox"
            name="available"
            defaultChecked={tech?.available}
          />{" "}
          {t("Available for dispatch", "Disponible pour affectation")}
        </label>
        <button>{t("Save technician", "Enregistrer le technicien")}</button>
      </form>
      {tech && (
        <section>
          <h4>
            {tech.name} · {tech.status}
          </h4>
          {(
            {
              APPLICANT: ["PENDING_VERIFICATION", "INACTIVE"],
              PENDING_VERIFICATION: ["APPROVED", "INACTIVE"],
              APPROVED: ["SUSPENDED", "INACTIVE"],
              SUSPENDED: ["PENDING_VERIFICATION", "INACTIVE"],
              INACTIVE: ["PENDING_VERIFICATION"],
            }[tech.status] || []
          ).map(status => (
            <button
              key={status}
              onClick={() =>
                save(() =>
                  api.post("/technicians/" + tech.id + "/review", { status })
                )
              }
            >
              {status}
            </button>
          ))}
          <h4>{t("Verified coverage", "Autorisations vérifiées")}</h4>
          {tech.grants.map(g => (
            <p key={g.id}>
              {g.category} · {g.city || t("Province-wide", "Toute la province")}, {g.province} · {g.evidence} ·{" "}
              {g.expiresOn}
            </p>
          ))}
          <form
            onSubmit={e => {
              const f = fields(e);
              void save(() =>
                api.post("/technicians/" + tech.id + "/grants", {
                  ...f,
                  scopeReviewed: f.scopeReviewed === "on",
                  licensingReviewed: f.licensingReviewed === "on",
                })
              );
            }}
          >
            <Category />
            <Input
              name="city"
              label={t("Authorized city (blank for province-wide scope)", "Ville autorisée (vide pour toute la province)")}
              optional
            />
            <Input name="province" label="Province" />
            <Input
              name="expiresOn"
              type="date"
              label={t("Valid through", "Valide jusqu’au")}
            />
            <Input
              name="evidence"
              label={t(
                "Private verification reference",
                "Référence privée de vérification"
              )}
            />
            <label>
              <input name="scopeReviewed" required type="checkbox" />
              {t("Service scope verified", "Portée vérifiée")}
            </label>
            <label>
              <input name="licensingReviewed" required type="checkbox" />
              {t(
                "Licensing requirements reviewed",
                "Exigences de licence vérifiées"
              )}
            </label>
            <button>
              {t("Record verification", "Consigner la vérification")}
            </button>
          </form>
          <h4>{t("Verification documents", "Documents de vérification")}</h4>
          {tech.documents.length ? tech.documents.map(document => <article className="cm-card" key={document.id}>
            <p><strong>{document.kind.replaceAll("_", " ")}</strong> · {document.originalName} · {document.status}{document.expiresOn ? ` · ${document.expiresOn}` : ""}</p>
            {document.reviewNote && <p>{document.reviewNote}</p>}
            <a href={`${api.defaults.baseURL}/technicians/${encodeURIComponent(tech.id)}/documents/${encodeURIComponent(document.id)}`} target="_blank" rel="noreferrer">{t("Download private document", "Télécharger le document privé")}</a>
            <form onSubmit={e => { e.preventDefault(); const f = new FormData(e.currentTarget); const note = String(f.get("note") || ""); const status = String(f.get("status") || "VERIFIED"); void save(() => api.post(`/technicians/${tech.id}/documents/${document.id}/review`, { status, note, expiresOn: String(f.get("expiresOn") || "") })); }}>
              <label>{t("Staff review note", "Note d’examen")}<input name="note" required minLength={1} maxLength={1000} defaultValue={document.reviewNote} /></label>
              <Input name="expiresOn" label={t("Valid through (if applicable)", "Valide jusqu’au (s’il y a lieu)")} type="date" optional />
              <button type="submit" onClick={e => { const form = e.currentTarget.form; if (form) { const status = form.querySelector<HTMLSelectElement>("[name=status]"); if (status) status.value = "VERIFIED"; } }}>{t("Mark verified", "Marquer comme vérifié")}</button>
              <button type="submit" onClick={e => { const form = e.currentTarget.form; if (form) { const status = form.querySelector<HTMLSelectElement>("[name=status]"); if (status) status.value = "REJECTED"; } }}>{t("Reject document", "Refuser le document")}</button>
              <select name="status" aria-label={t("Document decision", "Décision sur le document")} defaultValue="VERIFIED" hidden><option>VERIFIED</option><option>REJECTED</option></select>
            </form>
          </article>) : <p>{t("No documents submitted.", "Aucun document transmis.")}</p>}
          <h4>{t("Assigned jobs", "Interventions attribuées")}</h4>
          {tech.jobs.map(j => (
            <button key={j.id} onClick={() => selectJob(j.id)}>
              {j.description} · {j.status}
            </button>
          ))}
        </section>
      )}
      <h3>{t("Jobs", "Interventions")}</h3>
      {quoteId && !jobs.rows.some(j => j.quoteId === quoteId) && (
        <form
          onSubmit={e => {
            const f = fields(e);
            void save(async () =>
              selectJob((await api.post("/jobs", { ...f, quoteId })).data.id)
            );
          }}
        >
          <Category />
          <Input name="city" label={t("City", "Ville")} />
          <Input name="province" label="Province" />
          <Input
            name="location"
            label={t("Service location", "Lieu de service")}
          />
          <Input
            name="internalNotes"
            label={t("Private job notes", "Notes internes")}
            optional
          />
          <button>{t("Create job", "Créer l’intervention")}</button>
        </form>
      )}
      <label>
        <input
          type="checkbox"
          checked={unassigned}
          onChange={e => onlyOpen(e.target.checked)}
        />
        {t("Unassigned jobs only", "Interventions à attribuer")}
      </label>
      <DispatchBoard t={t} select={selectJob} jobs={jobs.rows.filter(
          j =>
            !unassigned ||
            (!j.technicianId &&
              ["DRAFT", "READY", "ON_HOLD"].includes(j.status))
        )}/><div tabIndex={-1} id="dispatch-detail"/>
      {job && (
        <JobDetail
          key={job.id + job.version}
          job={job}
          rev={rev}
          save={save}
          t={t}
        />
      )}
    </fieldset>
  );
}
function JobSitePin({ job, save, t }: { job: Order; save: (work: () => Promise<unknown>) => Promise<void>; t: T }) {
  const [open, setOpen] = useState(false);
  const [pin, setPin] = useState<google.maps.LatLngLiteral | null>(job.siteLatitude !== null && job.siteLongitude !== null ? { lat: job.siteLatitude, lng: job.siteLongitude } : null);
  const [mapError, setMapError] = useState("");
  const embedded=Boolean(import.meta.env.VITE_FRONTEND_FORGE_API_KEY && import.meta.env.VITE_FRONTEND_FORGE_API_URL);
  const address = [job.location, job.city, job.province, "Canada"].filter(Boolean).join(", ");
  return <section className="my-4 rounded-2xl border border-border bg-card p-4">
    <h4 className="font-bold">{t("Verified job-site pin", "Emplacement vérifié du chantier")}</h4>
    <p className="text-sm text-muted-foreground">{job.siteLocationSetAt ? t("A management-confirmed pin is on file.", "Un emplacement confirmé par la direction est enregistré.") : t("Confirm the street-level job location before the technician closes this job. Drag or click the map to adjust the pin.", "Confirmez l’emplacement du chantier avant la clôture. Cliquez sur la carte pour ajuster le repère.")}</p>
    {!open ? <button type="button" className="mt-3 rounded-xl border px-4 py-2" onClick={() => setOpen(true)}>{job.siteLocationSetAt ? t("Review or update location pin", "Vérifier ou modifier l’emplacement") : t("Set job location", "Définir l’emplacement")}</button> : <>
      <p className="mt-2 text-sm">{address}</p>
      <a className="mt-2 inline-block py-2 font-bold underline" href={"https://www.google.com/maps/search/?api=1&query="+encodeURIComponent(address)} target="_blank" rel="noreferrer">{t("Find the service entrance on Google Maps", "Trouver l’entrée sur Google Maps")} ↗</a>
      {embedded && <MapView className="mt-3 h-64 overflow-hidden rounded-xl" initialCenter={pin || { lat: 45.5019, lng: -73.5674 }} initialZoom={job.siteLocationSetAt ? 17 : 12} onMapReady={map => {
        const marker = new google.maps.Marker({ map, draggable: true, position: pin || { lat: 45.5019, lng: -73.5674 } });
        const set = (value: google.maps.LatLngLiteral) => { marker.setPosition(value); map.setCenter(value); setPin(value); };
        marker.addListener("dragend", () => { const value = marker.getPosition(); if (value) set(value.toJSON()); });
        map.addListener("click", (event: google.maps.MapMouseEvent) => { if (event.latLng) set(event.latLng.toJSON()); });
        if (pin) { marker.setPosition(pin); map.setCenter(pin); }
        else new google.maps.Geocoder().geocode({ address, componentRestrictions:{country:"CA"}, region: "CA" }, (results, status) => {
          const point = results?.[0]?.geometry.location;
          if (status === "OK" && point) {
            map.setCenter(point); map.setZoom(18);
            const first=results?.[0];
            if (first && !first.partial_match && first.geometry.location_type==="ROOFTOP") set(point.toJSON());
            else {marker.setPosition(point);setMapError(t("Select the exact building entrance to confirm the pin.","Sélectionnez l’entrée exacte du bâtiment pour confirmer le repère."));}
          }
          else setMapError(t("Map could not locate this address. Find it on Google Maps and click the building entrance on the map.", "La carte n’a pas trouvé l’adresse. Repérez-la sur Google Maps, puis cliquez sur l’entrée du bâtiment."));
        });
      }}/>}
      <details className="my-3" open={!embedded||!!mapError}>
        <summary>{t("Set verified coordinates manually","Entrer les coordonnées vérifiées")}</summary>
        <p className="text-sm my-2">{t("Press and hold the entrance on your phone, or right-click on a computer. Copy the latitude and longitude here. Check the pin before confirming.","Maintenez le doigt sur l’entrée ou faites un clic droit sur ordinateur. Copiez la latitude et la longitude ici. Vérifiez le repère avant de confirmer.")}</p>
        <label>{t("Service entrance coordinates (latitude, longitude)","Coordonnées de l’entrée (latitude, longitude)")}
          <input type="text" className="w-full rounded-xl border p-3" autoComplete="off" defaultValue={pin ? pin.lat+", "+pin.lng : ""} placeholder="45.5019, -73.5674" onChange={e=>{
            const parts=e.target.value.trim().split(/,\s*/);
            const [lat,lng]=parts.map(Number);
            setPin(parts.length===2 && lat>=41 && lat<=84 && lng>=-142 && lng<=-52?{lat,lng}:null);
          }}/>
        </label>
      </details>
      {mapError && <p role="status" className="mt-2 text-sm">{mapError}</p>}
      {pin && <a target="_blank" rel="noreferrer" className="font-bold underline" href={"https://www.google.com/maps/search/?api=1&query="+pin.lat+","+pin.lng}>{t("Check selected pin","Vérifier le repère")} · {pin.lat.toFixed(6)}, {pin.lng.toFixed(6)} ↗</a>}
      <p className="mt-2 text-sm">{pin ? t("Pin selected. Confirm that it marks the actual service address.", "Repère sélectionné. Confirmez qu’il indique l’adresse réelle du service.") : t("Select the exact service address on the map.", "Sélectionnez l’adresse exacte du service sur la carte.")}</p>
      <button type="button" className="mt-3 rounded-xl bg-primary px-4 py-2 text-primary-foreground disabled:opacity-50" disabled={!pin} onClick={() => pin && void save(() => api.post("/jobs/" + job.id + "/site-location", { version: job.version, latitude: pin.lat, longitude: pin.lng, addressConfirmed: true }))}>{t("Confirm job-site pin", "Confirmer l’emplacement")}</button>
    </>}
  </section>;
}

function JobDetail({
  job,
  rev,
  save,
  t,
}: {
  job: Order;
  rev: number;
  save: (f: () => Promise<unknown>) => Promise<void>;
  t: T;
}) {
  const eligible = useList<{ id: string; name: string; activeJobs:number; distanceKm: number }>(
      "/jobs/" + job.id + "/eligible",
      rev
    ),
    [status, next] = useState(nextStates[job.status]?.[0] || "");
  const agreement = JSON.parse(job.agreement) as { totalCents: number };
  return (
    <section>
      <h3>
        {job.description} · {job.status}
      </h3>
      <p>
        {job.id} · {job.category} · {job.location}, {job.city}, {job.province} ·
        CAD {(agreement.totalCents / 100).toFixed(2)}
      </p>
      <a href={"#customer/" + job.quote.customerId}>
        {t("Customer", "Client")}
      </a>{" "}
      · <a href={"#quote/" + job.quoteId}>{t("Quotation", "Devis")}</a>{" "}
      {job.quote.invoice&&<a href={"#invoice/"+job.quote.invoice.id}>{t("Invoice","Facture")}</a>}
      {job.quote.propertyId && (
        <a
          href={
            "#property/" + job.quote.customerId + "/" + job.quote.propertyId
          }
        >
          {t("Property", "Propriété")}
        </a>
      )}{" "}
      {job.quote.bookingId && (
        <a href={"#booking/" + job.quote.bookingId}>
          {t("Booking and photos", "Demande et photos")}
        </a>
      )}
      <p>
        {job.reference} · {job.internalNotes}
      </p>
      {!["COMPLETED","REVIEW","COMPLETION_SUBMITTED","CANCELLED"].includes(job.status) && <JobSitePin job={job} save={save} t={t}/>}
      {job.completionNotice && <section className="my-4 grid gap-3 rounded-xl border p-4">
        <strong>{t("Customer verification","Confirmation du client")}</strong>
        {job.completionNotice.state==="confirmed"? t("Customer confirmed the work.","Travaux confirmés par le client.") :
         job.completionNotice.state==="disputed"? t("Problem reported. Contact the customer before asking again. Payout held.","Problème signalé. Communiquez avec le client avant de redemander sa confirmation. Versement suspendu.") :
         job.completionNotice.state==="accepted"? t("Email accepted. Waiting for the customer. Payout held.","Courriel accepté. Versement suspendu en attente de la confirmation du client.") :
         job.completionNotice.state==="queued"? t("Confirmation email queued. Payout held.","Courriel en attente. Versement suspendu.") :
         t("Email unavailable. Check the customer address. Payout held.","Envoi impossible. Vérifiez l’adresse. Versement suspendu.")}
        {["accepted","disputed","failed","skipped"].includes(job.completionNotice.state) &&
         <button type="button" className="rounded-xl border px-3 py-3" onClick={()=>window.confirm(t("Send a new secure review link? Only request another review after resolving any problem.","Envoyer un nouveau lien après la résolution de tout problème ?")) && void save(()=>api.post("/jobs/"+job.id+"/completion-email"))}>{t("Request confirmation again","Redemander la confirmation")}</button>}
      </section>}
      {job.completionEvidence && <p className="rounded-xl border border-border p-3 text-sm">{t("Technician phone GPS check", "Vérification GPS du technicien")}: {Math.round(job.completionEvidence.distanceMeters)} m from pin · ±{Math.round(job.completionEvidence.accuracyMeters)} m · {new Date(job.completionEvidence.submittedAt).toLocaleString()}</p>}
      {job.materialCashApprovals?.length > 0 && <section className="my-4 rounded-2xl border border-border bg-card p-4"><h4 className="font-bold">{t("Materials cash requests", "Demandes d’argent pour matériaux")}</h4>{job.materialCashApprovals.map(item => <article key={item.id} className="my-3 rounded-xl border border-border p-3"><strong>{money(item.amountCents, "CAD")} · {item.status.replaceAll("_", " ")}</strong><p>{item.description}</p><p className="text-sm">{item.customerConsentAt ? t("Customer consent recorded", "Consentement du client enregistré") : t("Waiting for customer consent", "En attente du consentement du client")} · {t("Consent email", "Courriel de consentement")}: {item.emailState}</p><div className="flex flex-wrap gap-2">{item.status === "CUSTOMER_CONSENTED" && <><button type="button" className="rounded-xl bg-primary px-3 py-2 text-primary-foreground" onClick={() => void save(() => api.post(`/jobs/${job.id}/material-cash/${item.id}/decision`, { decision: "APPROVED" }))}>{t("Authorize exact amount", "Autoriser le montant exact")}</button><button type="button" className="rounded-xl border px-3 py-2" onClick={() => void save(() => api.post(`/jobs/${job.id}/material-cash/${item.id}/decision`, { decision: "DECLINED" }))}>{t("Decline", "Refuser")}</button></>}{["REQUESTED","CUSTOMER_CONSENTED","AUTHORIZED"].includes(item.status) && <button type="button" className="rounded-xl border px-3 py-2" onClick={()=>window.confirm(t("Withdraw this unused request? Confirm no cash was taken.","Retirer cette demande inutilisée ? Confirmez qu’aucun argent n’a été reçu.")) && void save(()=>api.post(`/jobs/${job.id}/material-cash/${item.id}/cancel`))}>{t("Withdraw request","Retirer la demande")}</button>}{item.status === "REQUESTED" && <button type="button" className="rounded-xl border px-3 py-2" onClick={() => void save(() => api.post(`/jobs/${job.id}/material-cash/${item.id}/resend`))}>{t("Resend consent email", "Renvoyer le courriel de consentement")}</button>}{item.status === "COLLECTED" && <button type="button" className="rounded-xl bg-primary px-3 py-2 text-primary-foreground" onClick={() => window.confirm(t("Confirm FixMyDoor has physically received this exact cash amount from the technician?", "Confirmez que FixMyDoor a physiquement reçu ce montant exact du technicien ?")) && void save(() => api.post(`/jobs/${job.id}/material-cash/${item.id}/received`))}>{t("Confirm cash received by FixMyDoor", "Confirmer la réception par FixMyDoor")}</button>}</div></article>)}</section>}
      {job.workPerformed && (
        <p>
          {job.workPerformed} · {job.labourMinutes} min · {job.materials} ·{" "}
          {job.customerSummary}
        </p>
      )}
      {job.photos.map(p => (
        <a
          key={p.id}
          href={
            "/api/admin/commercial/delivery/jobs/" + job.id + "/photos/" + p.id
          }
          target="_blank"
          rel="noreferrer"
        >
          {p.kind} · {p.id}{" "}
        </a>
      ))}
      {!["CANCELLED", "COMPLETED"].includes(job.status) && (
        <form
          onSubmit={e => {
            e.preventDefault();
            const values = new FormData(e.currentTarget),
              file = values.get("photo");
            void save(async () => {
              if (!(file instanceof File) || file.size > 1800000)
                throw Error("Photo size");
              const image = await new Promise<string>((resolve, reject) => {
                const r = new FileReader();
                r.onload = () => resolve(String(r.result));
                r.onerror = reject;
                r.readAsDataURL(file);
              });
              await api.post("/jobs/" + job.id + "/photos", {
                kind: values.get("kind"), consent:values.has("consent"),
                image,
              });
            });
          }}
        >
          <label><input type="checkbox" name="consent" required/>{t("Photo consent confirmed","Consentement confirmé")}</label>
          <label>
            {t(
              "Work photo (maximum 1.8 MB)",
              "Photo de chantier (maximum 1,8 Mo)"
            )}
            <input
              type="file"
              name="photo"
              accept="image/jpeg,image/png,image/webp"
              required
            />
          </label>
          <select aria-label="Photo stage" name="kind">
            <option value="BEFORE">{t("Before", "Avant")}</option>
            <option value="AFTER">{t("After", "Après")}</option>
          </select>
          <button>
            {t("Save private photo", "Enregistrer la photo privée")}
          </button>
        </form>
      )}
      <ol>
        {job.history.map(h => (
          <li key={h.id}>
            {new Date(h.createdAt).toLocaleString()} · {h.status}{" "}
            {h.technicianId}{" "}
            {h.startsAt && new Date(h.startsAt).toLocaleString()}{" "}
            {h.endsAt && new Date(h.endsAt).toLocaleString()}
          </li>
        ))}
      </ol>
      {status && (
        <form
          onSubmit={e => {
            const f = fields(e);
            void save(() =>
              api.post("/jobs/" + job.id + "/actions", {
                ...f,
                status,
                version: job.version,
                ...(status === "SCHEDULED"
                  ? {
                      startsAt: new Date(f.startsAt).toISOString(),
                      endsAt: new Date(f.endsAt).toISOString(),
                    }
                  : {}),

              })
            );
          }}
        >
          <select
            aria-label="Next status"
            value={status}
            onChange={e => next(e.target.value)}
          >
            {nextStates[job.status].map(s => (
              <option key={s}>{s}</option>
            ))}
          </select>
          {status === "ASSIGNED" && (
            <label>
              {t("Eligible technician", "Technicien admissible")}
              <select name="technicianId" required defaultValue="">
                <option value="">
                  {t("Choose technician", "Choisir un technicien")}
                </option>
                {eligible.rows.map(p => (
                  <option key={p.id} value={p.id}>
                    {p.name} · {p.activeJobs} {t("active","en cours")} · {t(`≈ ${p.distanceKm} km (postal-area estimate)`, `≈ ${p.distanceKm} km (estimation par secteur postal)`)}
                  </option>
                ))}
              </select>
              {eligible.error &&
                t("Could not load eligibility.", "Admissibilité indisponible.")}
            </label>
          )}
          {status === "SCHEDULED" && (
            <>
              <Input
                name="startsAt"
                label={t("Start (local time)", "Début (heure locale)")}
                type="datetime-local"
              />
              <Input
                name="endsAt"
                label={t("End (local time)", "Fin (heure locale)")}
                type="datetime-local"
              />
            </>
          )}
          {status === "COMPLETED" && <Input name="customerSummary" label={t("Review decision and evidence checked","Décision et preuves vérifiées")}/>}
          <button>{t("Update job", "Mettre à jour")}</button>
        </form>
      )}
    </section>
  );
}
