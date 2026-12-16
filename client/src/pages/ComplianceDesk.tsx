import { useState, useEffect } from "react";
import axios from "axios";
import { scopes } from "../../../shared/scopes";
import { provinces } from "../../../shared/regions";
import { useDesignLanguage } from "@/components/language";
import "./policies.css";

type Row = {
  id: number;
  kind: string;
  subject: string;
  actor: string;
  createdAt: string;
  data: Record<string, unknown>;
};
const endpoint = "/api/admin/compliance";
export function ComplianceDesk({
  jobs,
  techs,
}: {
  jobs: {
    id: string;
    reference: string;
    city: string;
    province: string;
    description: string;
  }[];
  techs: { id: string; name: string }[];
}) {
  const { local: l, language } = useDesignLanguage();
  const [kind, choose] = useState("COMPANY"),
    [rows, set] = useState<Row[]>([]),
    [message, say] = useState("");
  async function load(before?: number) {
    try {
      const batch = (await axios.get<Row[]>(endpoint, { params: { before } }))
        .data;
      set(prev => (before ? [...prev, ...batch] : batch));
    } catch {
      say(
        l(
          "Compliance administrator access required.",
          "Accès administrateur de conformité requis."
        )
      );
    }
  }
  useEffect(() => {
    void load();
  }, []);
  const provider = kind === "PROVIDER",
    company = kind === "COMPANY";
  return (
    <details className="policy-note">
      <summary>
        {l(
          "Compliance, reports and notices",
          "Conformité, signalements et avis"
        )}
      </summary>
      <p>
        {l(
          "Review the accepted quote and task at this address. Record company authority first, then verify each provider against that decision. Changing the company review invalidates old provider approvals.",
          "Vérifiez le devis accepté et la tâche à cette adresse. Confirmez l’autorisation de l’entreprise puis chaque prestataire. Une nouvelle décision invalide les approbations précédentes."
        )}
      </p>
      <select
        aria-label={l("Review type", "Type de décision")}
        value={kind}
        onChange={e => choose(e.target.value)}
      >
        {[
          "COMPANY",
          "PROVIDER",
          "RESTRICTION",
          "NOTICE",
          "CASE",
          "CHANGE_REVIEW",
        ].map((v, i) => (
          <option key={v} value={v}>
            {l(
              [
                "Company & scope",
                "Technician approval",
                "Restrict or reinstate",
                "Publish notice",
                "Review report or appeal",
                "Review extra work",
              ][i],
              [
                "Entreprise et tâche",
                "Approbation du technicien",
                "Restriction ou rétablissement",
                "Publier un avis",
                "Signalement ou recours",
                "Travaux supplémentaires",
              ][i]
            )}
          </option>
        ))}
      </select>
      <form
        className="policy-form"
        key={kind}
        onSubmit={async e => {
          e.preventDefault();
          const form = e.currentTarget;
          const d: Record<string, unknown> = {
            kind,
            ...Object.fromEntries(new FormData(form)),
          };
          for (const key of [
            "approved",
            "licence",
            "insurance",
            "certificate",
            "localReview",
            "screened",
            "blocked",
            "mandatory",
          ])
            if (key in d) d[key] = d[key] === "yes";
          if (kind === "CHANGE_REVIEW") d.requestId = Number(d.requestId);
          if (provider) d.companyId = Number(d.companyId);
          try {
            await axios.post(endpoint, d);
            form.reset();
            say(l("Saved to the audit history.", "Décision enregistrée."));
            await load();
          } catch (err) {
            say(
              (axios.isAxiosError(err) && err.response?.data.error) ||
                l("Unable to save.", "Enregistrement impossible.")
            );
          }
        }}
      >
        {(company || provider) && (
          <label>
            {l("Assignment", "Mission")}
            <select name="jobId" required defaultValue="">
              <option value="">—</option>
              {jobs.map(j => (
                <option key={j.id} value={j.id}>
                  {j.reference} · {j.city}, {j.province} · {j.description}
                </option>
              ))}
            </select>
          </label>
        )}
        {company && (
          <>
            <label>
              {l("Exact task", "Tâche précise")}
              <select name="scope" required defaultValue="">
                <option value="">—</option>
                {scopes.map(s => (
                  <option value={s.code} key={s.code}>
                    {s[language]} · {s.category}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {l("Regulatory source URL", "Source réglementaire")}
              <input name="source" type="url" required />
            </label>
            {["licence", "insurance", "certificate"].map((n, i) => (
              <label key={n}>
                {i === 2
                  ? l(
                      "Additional certificate (Other)",
                      "Certificat supplémentaire (Autre)"
                    )
                  : i
                    ? l("Provider insurance", "Assurance du prestataire")
                    : l("Provider licence", "Permis du prestataire")}
                <select name={n} required defaultValue="">
                  <option value="">—</option>
                  <option value="yes">{l("Required", "Obligatoire")}</option>
                  <option value="no">
                    {l(
                      "Verified inapplicable",
                      "Non applicable après vérification"
                    )}
                  </option>
                </select>
              </label>
            ))}
            <label>
              <input type="checkbox" name="localReview" required value="yes" />{" "}
              {l(
                "I checked the exact work, provincial or territorial and municipal rules, company licences, permits and insurance.",
                "J’ai vérifié la tâche, les règles provinciales ou territoriales et municipales, les licences, permis et assurances de l’entreprise."
              )}
            </label>
          </>
        )}
        {(provider || kind === "RESTRICTION") && (
          <label>
            {l("Technician", "Technicien")}
            <select name="tech" required defaultValue="">
              <option value="">—</option>
              {techs.map(t => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>
        )}
        {provider && (
          <>
            <label>
              {l(
                "Company decision number from history",
                "Numéro de décision de l’entreprise"
              )}
              <input type="number" name="companyId" min={1} required />
            </label>
            <label>
              <input type="checkbox" required name="screened" value="yes" />{" "}
              {l(
                "Identity, contact, training, experience, certificates and any required lawful screening, references and work authorization checked.",
                "Identité, coordonnées, formation, expérience, certificats et contrôles légaux requis, références et droit de travailler vérifiés."
              )}
            </label>
          </>
        )}
        {(provider || company) && (
          <>
            <select name="approved" aria-label={l("Decision", "Décision")}>
              <option value="no">{l("Block", "Bloquer")}</option>
              <option value="yes">{l("Approve", "Approuver")}</option>
            </select>
            <label>
              {l("Valid through", "Valide jusqu’au")}
              <input type="date" name="expiresOn" required />
            </label>
          </>
        )}
        {kind === "RESTRICTION" && (
          <select name="blocked" aria-label="Restriction">
            <option value="yes">
              {l("Block assignments", "Bloquer les missions")}
            </option>
            <option value="no">
              {l("Reinstate after review", "Rétablir après examen")}
            </option>
          </select>
        )}
        {kind === "NOTICE" ? (
          <>
            <select name="province" aria-label="Region">
              {["CA", ...provinces].map(p => (
                <option key={p}>{p}</option>
              ))}
            </select>
            <select name="severity" aria-label="Severity">
              <option>INFO</option>
              <option>IMPORTANT</option>
              <option>CRITICAL</option>
            </select>
            <select name="mandatory" aria-label="Acknowledgment">
              <option value="yes">{l("Mandatory", "Obligatoire")}</option>
              <option value="no">{l("Optional", "Facultatif")}</option>
            </select>
            <label>
              English
              <textarea name="en" minLength={5} required />
            </label>
            <label>
              Français
              <textarea name="fr" minLength={5} required />
            </label>
          </>
        ) : (
          <>
            {kind === "CHANGE_REVIEW" && (
              <>
                <label>
                  {l("Change request number", "Numéro de demande")}
                  <input type="number" min={1} name="requestId" required />
                </label>
                <label>
                  {l(
                    "Separate customer-approved quote ID, leave blank to decline. Dispatch separately.",
                    "Identifiant du nouveau devis accepté en ligne. Laisser vide pour refuser. Attribuer séparément."
                  )}
                  <input name="quoteId" />
                </label>
              </>
            )}
            {kind === "CASE" && (
              <>
                <label>
                  {l("Case number", "Numéro de dossier")}
                  <input name="caseId" required />
                </label>
                <select name="status" aria-label="Status">
                  <option>INVESTIGATING</option>
                  <option>RESOLVED</option>
                  <option>APPEAL_REVIEW</option>
                  <option>REOPENED</option>
                </select>
              </>
            )}
            <label>
              {l(
                "Evidence and reasons for decision",
                "Preuves et motifs de la décision"
              )}
              <textarea
                name="evidence"
                minLength={5}
                maxLength={2000}
                required
              />
            </label>
          </>
        )}
        <button>{l("Record decision", "Enregistrer")}</button>
      </form>
      <p role="status">{message}</p>
      <h3>{l("Reports and audit history", "Signalements et historique")}</h3>
      {rows.map(r => (
        <details key={r.id}>
          <summary>
            #{r.id} · {r.kind} · {r.subject}
          </summary>
          <p>
            {r.actor} · {new Date(r.createdAt).toLocaleString()}
          </p>
          {Object.entries(r.data).map(([k, v]) => (
            <p key={k}>
              <b>{k}</b> {String(v)}
            </p>
          ))}
        </details>
      ))}
      {rows.length >= 60 && (
        <button onClick={() => void load(rows.at(-1)?.id)}>
          {l("Older entries", "Historique précédent")}
        </button>
      )}
    </details>
  );
}
