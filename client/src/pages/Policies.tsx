import { useState, useEffect } from "react";
import axios from "axios";
import { ShieldCheck, Search, ChevronRight } from "lucide-react";
import { PublicHeader, PublicFooter } from "@/components/PublicChrome";
import { useDesignLanguage } from "@/components/language";
import { groups, policyVersion } from "../../../shared/scopes";
import {
  acceptanceEN,
  acceptanceFR,
  policyEN,
  policyFR,
} from "../../../shared/policy";
import "./policies.css";

export function PolicyLink() {
  const { local } = useDesignLanguage();
  return (
    <a
      className="policy-link"
      href="/technician-policy"
      target="_blank"
      rel="noopener"
    >
      {local(
        "Read the Technician Code of Conduct",
        "Lire le Code de conduite des techniciens"
      )}{" "}
      ↗
    </a>
  );
}
export function PaymentNotice() {
  const { local } = useDesignLanguage();
  return (
    <aside className="policy-note">
      <strong>
        <ShieldCheck size={20} />
        {local(
          "FixMyDoor Services — Customer payment & safety notice",
          "FixMyDoor Services — Paiement et sécurité des clients"
        )}
      </strong>
      <p>
        {local(
          "Pay FixMyDoor service and labour charges through our official payment system or directly with management. A technician must never take cash for labour, service fees, deposits or unapproved extras. The only field cash exception is an exact materials amount that you approve in writing and FixMyDoor management separately authorizes; the technician must provide a purchase receipt and report it. Never pay a personal account. Report any other direct-payment request.",
          "Payez les frais de service et de main-d’œuvre par notre système officiel ou directement à la direction. Un technicien ne peut jamais recevoir d’argent comptant pour la main-d’œuvre, les frais de service, un acompte ou un supplément non autorisé. La seule exception sur place concerne un montant exact pour des matériaux que vous avez approuvé par écrit et que la direction de FixMyDoor a autorisé séparément; le technicien doit fournir un reçu d’achat et le signaler. Ne payez jamais un compte personnel. Signalez toute autre demande de paiement direct."
        )}
      </p>
      <ReportLink />
    </aside>
  );
}
export function ReportLink() {
  const { local } = useDesignLanguage();
  return (
    <a
      className="policy-link"
      href="/service-report"
      target="_blank"
      rel="noopener"
    >
      {local(
        "Report an incident or appeal a decision",
        "Signaler un incident ou contester une décision"
      )}{" "}
      ↗
    </a>
  );
}
export function PolicyPage() {
  const { language, local } = useDesignLanguage();
  const sections = (language === "en" ? policyEN : policyFR).split(/\n\n(?=[A-ZÉÀÈ ,’&—-]{6,}\n)/);
  return (
    <div className="fd-public" lang={language}>
      <PublicHeader />
      <main className="policy-page">
        <small>FixMyDoor Services · {policyVersion}</small>
        <h1>
          {local(
            "FixMyDoor Services — Official Technician Code of Conduct and Service Agreement",
            "FixMyDoor Services — Code de conduite officiel et convention de services des techniciens"
          )}
        </h1>
        <p>
          {local(
            "Operating policy. Qualified Canadian legal review is required before use as a binding contractor agreement.",
            "Politique opérationnelle. Une révision juridique canadienne qualifiée est requise avant toute utilisation comme contrat exécutoire."
          )}
        </p>
        <ReportLink />
        {sections.map((section, i) => {
          const [heading, ...body] = section.trim().split("\n");
          return (
            <section key={i}>
              <h2>{heading}</h2>
              <p style={{ whiteSpace: "pre-line" }}>{body.join("\n").trim()}</p>
            </section>
          );
        })}
        <ReportLink />
      </main>
      <PublicFooter />
    </div>
  );
}
export function Interests() {
  const { language, local } = useDesignLanguage();
  const [search, setSearch] = useState("");
  const [chosen, setChosen] = useState<string[]>([]);
  const match = (s: string) =>
    s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  const term = match(search.trim());
  return (
    <div className="scope-picker">
      <p>
        {local(
          "Choose one or more skills. Never collect service fees. Materials cash requires a written report, customer consent and management approval for the exact amount. Report the collection and upload the purchase receipt.",
          "Choisissez au moins une compétence. Ne percevez jamais de frais de service. Pour les matériaux payés comptant, il faut un rapport écrit, le consentement du client et l’autorisation de la direction pour le montant exact. Déclarez le paiement et joignez le reçu."
        )}
      </p>
      <label>
        <Search size={18} />
        <input
          type="search"
          placeholder={local("Search skills", "Rechercher une compétence")}
          aria-label={local("Search skills", "Rechercher une compétence")}
          value={search}
          onChange={e => setSearch(e.target.value)}
        />
      </label>
      <b aria-live="polite">
        {chosen.length} {local("selected", "sélectionnées")}
      </b>
      {chosen.length>0 && <div className="chosen-skills">{groups.flatMap(g=>g.items).filter(i=>chosen.includes(i.code)).map(i=><button key={i.code} type="button" aria-label={local("Remove ","Retirer ")+i[language]} onClick={()=>setChosen(prev=>prev.filter(v=>v!==i.code))}>{i[language]} ×</button>)}</div>}
      {chosen.map(c => (
        <input key={c} type="hidden" name="requestedCategories" value={c} />
      ))}
      {groups.map(g => {
        const options = g.items.filter(i =>
          match(g[language] + " " + i[language]).includes(term)
        );
        if (!options.length) return null;
        return (
          <details key={g.en + !!term} open={!!term}>
            <summary>
              <ChevronRight size={19} />
              {g[language]}{" "}
              <span>
                {g.items.filter(i => chosen.includes(i.code)).length} /{" "}
                {g.items.length}
              </span>
            </summary>
            {options.map(i => (
              <label key={i.code}>
                <input
                  type="checkbox"
                  checked={chosen.includes(i.code)}
                  onChange={e =>
                    setChosen(
                      e.target.checked
                        ? [...chosen, i.code]
                        : chosen.filter(c => c !== i.code)
                    )
                  }
                />
                {i[language]}
              </label>
            ))}
          </details>
        );
      })}
      {!groups.some(g =>
        g.items.some(i => match(g[language] + " " + i[language]).includes(term))
      ) && (
        <p>
          {local(
            "No match. Add other skills below for staff review.",
            "Aucun résultat. Indiquez vos autres compétences ci-dessous pour examen."
          )}
        </p>
      )}
    </div>
  );
}
export function Agreement() {
  const { language, local } = useDesignLanguage();
  return (
    <aside className="policy-note">
      <PolicyLink />
      <label className="policy-check">
        <input name="accepted" type="checkbox" required />
        {language === "en" ? acceptanceEN : acceptanceFR}
      </label>
      <small>
        {local("Version", "Version")} {policyVersion}
      </small>
    </aside>
  );
}
type Centre = {
  accepted: boolean;
  notices: {
    id: number;
    severity: string;
    mandatory: boolean;
    seen: boolean;
    en: string;
    fr: string;
  }[];
  grants: {
    category: string;
    city: string;
    province: string;
    expiresOn: string;
  }[];
};
export function NoticeCentre() {
  const { language, local } = useDesignLanguage();
  const [data, set] = useState<Centre>();
  const [error, fail] = useState(false);
  const url = "/api/portal/technician/policies";
  async function refresh() {
    try {
      set((await axios.get(url)).data);
      fail(false);
    } catch {
      fail(true);
    }
  }
  useEffect(() => {
    void refresh();
  }, []);
  async function accept(noticeId?: number) {
    try {
      await axios.post(url, {
        accepted: true,
        language,
        policyVersion,
        noticeId,
      });
      location.reload();
    } catch {
      fail(true);
    }
  }
  return (
    <section className="policy-note">
      <h2>
        {local("Official Notices & Policies", "Avis et politiques officiels")}
      </h2>
      <p>
        {local(
          "Only accept work approved for the specific job and location. Never take payment or share customer details. Stop unsafe work. Report incidents immediately.",
          "Acceptez uniquement les travaux approuvés pour la mission et le lieu. Aucun encaissement ni partage de données client. Arrêtez tout travail dangereux. Signalez immédiatement les incidents."
        )}
      </p>
      <PolicyLink /> · <ReportLink />
      {error && (
        <p role="alert">
          {local(
            "Unable to update. Refresh and try again.",
            "Actualisation impossible. Rechargez et réessayez."
          )}
        </p>
      )}
      {data && (
        <>
          {!data.accepted ? (
            <form
              onSubmit={e => {
                e.preventDefault();
                void accept();
              }}
            >
              <Agreement />
              <button className="portal-primary">
                {local("Acknowledge policy", "Confirmer la lecture")}
              </button>
            </form>
          ) : (
            <p>✓ {policyVersion}</p>
          )}
          {data.notices.map(n => (
            <article key={n.id}>
              <b>{n.severity}</b>
              <p>{n[language]}</p>
              {n.mandatory && !n.seen ? (
                <button
                  className="portal-primary"
                  onClick={() => void accept(n.id)}
                >
                  {local("I have read this notice", "J’ai lu cet avis")}
                </button>
              ) : n.seen ? (
                "✓"
              ) : null}
            </article>
          ))}
          <details>
            <summary>
              {local(
                "Service grants and expiry dates",
                "Autorisations et échéances"
              )}
            </summary>
            {data.grants.map((g, i) => (
              <p key={i}>
                {g.category} · {g.city} {g.province} · {g.expiresOn}
              </p>
            ))}
          </details>
        </>
      )}
    </section>
  );
}
export function ReportPage() {
  const { local } = useDesignLanguage();
  const [ref, set] = useState(""),
    [error, fail] = useState(false);
  return (
    <div className="fd-public">
      <PublicHeader />
      <main className="policy-page">
        <h1>
          {local("Report a concern or appeal", "Signalement ou contestation")}
        </h1>
        <p>
          {local(
            "For immediate danger, contact emergency services first. Never include banking information, access codes or identity documents.",
            "En cas de danger immédiat, appelez les secours. N’incluez jamais de coordonnées bancaires, de codes d’accès ou de documents d’identité."
          )}
        </p>
        {ref ? (
          <p role="status">
            {local(
              "Report received. Keep this case number",
              "Signalement reçu. Conservez ce numéro"
            )}{" "}
            · {ref}
          </p>
        ) : (
          <form
            className="policy-form"
            onSubmit={async e => {
              e.preventDefault();
              try {
                set(
                  (
                    await axios.post(
                      "/api/service-reports",
                      Object.fromEntries(new FormData(e.currentTarget))
                    )
                  ).data.caseId
                );
              } catch {
                fail(true);
              }
            }}
          >
            <label>
              {local(
                "Job, account or case reference",
                "Référence de mission, compte ou dossier"
              )}
              <input name="reference" maxLength={120} required />
            </label>
            <label>
              {local("Contact email", "Courriel")}
              <input type="email" name="contact" required maxLength={180} />
            </label>
            <label>
              {local("Concern", "Objet")}
              <select name="type">
                {[
                  "PAYMENT",
                  "SAFETY",
                  "DAMAGE",
                  "PRIVACY",
                  "CONDUCT",
                  "INCOMPLETE",
                  "APPEAL",
                  "OTHER",
                ].map((v, i) => (
                  <option value={v} key={v}>
                    {local(
                      v,
                      [
                        "Paiement",
                        "Sécurité",
                        "Dommages",
                        "Confidentialité",
                        "Conduite",
                        "Travail incomplet",
                        "Contestation",
                        "Autre",
                      ][i]
                    )}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {local("What happened?", "Que s’est-il passé ?")}
              <textarea
                name="details"
                minLength={5}
                maxLength={2000}
                required
              />
            </label>
            <label>
              {local(
                "Evidence, dates or message references",
                "Preuves, dates ou références de messages"
              )}
              <textarea name="evidence" maxLength={2000} />
            </label>
            {error && (
              <p role="alert">
                {local(
                  "Unable to send. Please contact support.",
                  "Échec de l’envoi. Contactez l’assistance."
                )}
              </p>
            )}
            <button className="fd-hot">
              {local("Send to staff", "Envoyer à l’équipe")}
            </button>
          </form>
        )}
      </main>
      <PublicFooter />
    </div>
  );
}

export function ChangeRequest({ id }: { id: string }) {
  const { local: l } = useDesignLanguage();
  const [message, set] = useState("");
  return (
    <details>
      <summary>
        {l("Request additional work", "Demander des travaux supplémentaires")}
      </summary>
      <p>
        {l(
          "Do not begin extras. Staff must prepare a separate quotation for customer approval and a new assignment.",
          "N’effectuez aucun supplément. L’équipe doit préparer un devis distinct pour approbation du client et une nouvelle mission."
        )}
      </p>
      <form
        className="policy-form"
        onSubmit={async e => {
          e.preventDefault();
          const form = e.currentTarget;
          try {
            await axios.post(
              "/api/portal/technician/jobs/" + id + "/changes",
              Object.fromEntries(new FormData(form))
            );
            form.reset();
            set(l("Sent for review.", "Transmis pour examen."));
          } catch {
            set(l("Could not submit.", "Échec de l’envoi."));
          }
        }}
      >
        <label>
          {l("Work and supporting observations", "Travaux et observations")}
          <textarea name="details" required minLength={10} maxLength={2000} />
        </label>
        <label>
          {l("Materials", "Matériaux")}
          <input name="materials" maxLength={1000} />
        </label>
        <label>
          {l("Estimate for staff", "Estimation pour l’équipe")}
          <input name="estimate" maxLength={200} />
        </label>
        <button>{l("Send estimate to staff", "Transmettre à l’équipe")}</button>
        <p role="status">{message}</p>
      </form>
    </details>
  );
}

export function RestrictedPage() {
  const { local } = useDesignLanguage();
  return (
    <div className="fd-public">
      <PublicHeader />
      <main className="policy-page">
        <h1>
          {local(
            "Locksmith services unavailable",
            "Services de serrurerie indisponibles"
          )}
        </h1>
        <p>
          {local(
            "FixMyDoor does not accept or assign locksmith work. Report any unauthorized offer to our team.",
            "FixMyDoor n’accepte ni n’attribue de travaux de serrurerie. Signalez toute offre non autorisée à notre équipe."
          )}
        </p>
        <ReportLink />
      </main>
      <PublicFooter />
    </div>
  );
}
