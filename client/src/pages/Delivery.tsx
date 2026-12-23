import {Choice,Province,postalAreas,towns} from "@/components/Choices";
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
  photos: { id: string; kind: string }[];
  history: JobEvent[];
  quote: {
    invoice:{id:string}|null;
    customerId: string;
    bookingId: string | null;
    propertyId: string | null;
  };
};
type T = (en: string, fr: string) => string;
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
