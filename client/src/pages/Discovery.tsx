import { useState, useEffect } from "react";
import { jurisdictionNames, provinces } from "../../../shared/regions";
type Lead = {
  province: string;
  city: string;
  id: string;
  need: string;
  date: string;
  url: string;
  kind: string;
  approved: string;
  foundAt?: string;
};
const path = "/api/admin/outreach/discovery";
function torontoDay(value: Date | string) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Toronto",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(value));
  const part = (type: string) => parts.find(item => item.type === type)?.value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}
export default function Discovery({ fr, area }: { fr: boolean; area: string }) {
  const t = (en: string, f: string) => (fr ? f : en);
  const [rows, set] = useState<Lead[]>([]),
    [status, say] = useState(""),
    [busy, wait] = useState(false),
    [kind, choose] = useState(""),
    [edits, edit] = useState<Record<string, string>>({});
  const labels: Record<string, string> = {
    home: t("Homeowners", "Particuliers"),
    business: t("Businesses", "Entreprises"),
    trade: t("Technicians", "Techniciens"),
  };
  async function load(payload?: object) {
    wait(true);
    try {
      if (payload) {
        const response = await fetch(path, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        if (!response.ok) throw Error();
        const result = await response.json();
        say(
          result.ok
            ? t(
                "Approved for manual reply. Nothing sent.",
                "Réponse manuelle approuvée. Aucun envoi."
              )
            : t("New links added", "Nouveaux liens") + " · " + result.count
        );
      }
      const r = await fetch(path);
      if (!r.ok) throw Error();
      const data = await r.json();
      if (!Array.isArray(data)) throw Error();
      set(data);
    } catch {
      say(
        t(
          "Could not refresh. Check the file, dates and session, then reload.",
          "Vérifiez le fichier, les dates et la session puis rechargez."
        )
      );
    } finally {
      wait(false);
    }
  }
  useEffect(() => {
    void load();
  }, []);
  const visible = rows.filter(
    l => (!area || area === l.province) && (!kind || kind === l.kind)
  );
  const foundToday = rows.filter(
    l => l.foundAt && torontoDay(l.foundAt) === torontoDay(new Date())
  ).length;
  const progress = Math.min(100, Math.round((foundToday / 20) * 100));
  const slug = area && provinces.find(p => p === area);
  const region = slug
    ? jurisdictionNames[slug][0].toLowerCase().replaceAll(" ", "-")
    : "canada";
  function message(l: Lead) {
    const local = l.province === "QC" && /^montr[eé]al$/i.test(l.city);
    const intro =
      l.kind === "trade"
        ? t(
            "Are you still looking for repair work in",
            "Cherchez-vous encore des mandats de réparation à"
          )
        : t("Do you still need help in", "Avez-vous toujours besoin d’aide à");
    const next =
      l.kind === "trade"
        ? t(
            "We are reviewing technicians for future assignments. If interested, please share your specialties and availability. Work depends on demand and qualification review.",
            "Nous évaluons les candidatures pour de futurs mandats selon la demande et les qualifications. Quelles sont vos spécialités et disponibilités ?"
          )
        : local
          ? t(
              "Could you share the scope and preferred timing? We can check availability in Montréal before quoting.",
              "Pourriez-vous préciser les travaux et vos disponibilités ? Nous vérifierons notre disponibilité à Montréal avant de proposer un devis."
            )
          : t(
              "We currently offer on-site visits only in Montréal. Would you like us to check whether video guidance is appropriate for this repair?",
              "Nos visites sont limitées à Montréal. Souhaitez-vous vérifier si des conseils vidéo conviennent à cette réparation ?"
            );
    return (
      t("Hello,", "Bonjour,") +
      "\n\n" +
      intro +
      " " +
      l.city +
      "?\n" +
      l.need +
      "\n\n" +
      next +
      "\n\nFixMyDoor Services"
    );
  }
  return (
    <details className="discovery" open>
      <summary>
        {t("Daily search", "Recherche quotidienne")} · {visible.length}
      </summary>
      <section className="discovery-goal" aria-label={t("Daily scan progress", "Progression de la recherche quotidienne")}>
        <div className="discovery-goal-heading">
          <strong>{foundToday} / 20</strong>
          <span>{t("new public listings recorded today across Canada", "nouvelles annonces publiques consignées aujourd’hui au Canada")}</span>
        </div>
        <div
          className="discovery-progress"
          role="progressbar"
          aria-label={t("Daily public-listing target", "Objectif quotidien d’annonces publiques")}
          aria-valuemin={0}
          aria-valuemax={20}
          aria-valuenow={Math.min(20, foundToday)}
        >
          <span style={{ width: `${progress}%` }} />
        </div>
        <p>
          {t(
            "Twenty is a research target, not a guaranteed result. Never pad the scan. Public listings are for review and permitted replies; they are not permission to send marketing email.",
            "Vingt est un objectif de recherche, pas un résultat garanti. N’ajoutez jamais de faux résultats. Les annonces publiques servent à la vérification et aux réponses autorisées; elles ne donnent pas la permission d’envoyer des courriels promotionnels."
          )}
        </p>
      </section>
      <p>
        {t(
          "Import the dated JSON report from this PC. Only the last 14 days are shown. Verify each listing and use its permitted reply channel.",
          "Importez le rapport JSON daté de ce PC. Seuls les 14 derniers jours sont affichés. Vérifiez chaque annonce et son mode de réponse autorisé."
        )}
      </p>
      <div className="reach-tools">
        <select
          aria-label={t("Daily audience", "Public du jour")}
          value={kind}
          onChange={e => choose(e.target.value)}
        >
          <option value="">{t("All audiences", "Tous les publics")}</option>
          {Object.entries(labels).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        <label>
          {t("Import report", "Importer le rapport")}
          <input
            disabled={busy}
            type="file"
            accept=".json"
            onChange={async e => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (!f) return;
              try {
                if (f.size > 100000) throw Error();
                await load({ rows: JSON.parse(await f.text()) });
              } catch {
                say(
                  t(
                    "Choose a JSON report under 100 KB.",
                    "Choisissez un fichier JSON de moins de 100 ko."
                  )
                );
              }
            }}
          />
        </label>
      </div>
      <p role="status">{busy ? t("Checking…", "Vérification…") : status}</p>
      <div className="reach-grid">
        {visible.map(l => {
          const body = l.approved || edits[l.id] || message(l);
          return (
            <article key={l.id}>
              <small>
                {labels[l.kind]} · {l.date}
              </small>
              <h3>
                {l.city} · {l.province}
              </h3>
              <p>{l.need}</p>
              <a target="_blank" rel="noreferrer" href={l.url}>
                {t("Check listing", "Vérifier l’annonce")} ↗{" "}
                {new URL(l.url).hostname}
              </a>
              <details>
                <summary>
                  {l.approved
                    ? t(
                        "Approved · manual reply",
                        "Approuvé · réponse manuelle"
                      )
                    : t("Review reply", "Réviser la réponse")}
                </summary>
                <textarea
                  aria-label={t("Reply", "Réponse")}
                  readOnly={!!l.approved}
                  rows={9}
                  maxLength={1500}
                  value={
                    edits[l.id] !== undefined && !l.approved
                      ? edits[l.id]
                      : body
                  }
                  onChange={e => edit({ ...edits, [l.id]: e.target.value })}
                />
                {l.approved ? (
                  <button
                    onClick={() =>
                      navigator.clipboard.writeText(body).then(
                        () => say(t("Copied", "Copié")),
                        () => say(t("Copy manually", "Copiez manuellement"))
                      )
                    }
                  >
                    {t("Copy reply", "Copier")}
                  </button>
                ) : (
                  <button
                    className="approve"
                    disabled={busy || (edits[l.id] ?? body).trim().length < 15}
                    onClick={() => load({ id: l.id, body })}
                  >
                    {t("Approve text only", "Approuver le texte seulement")}
                  </button>
                )}
              </details>
            </article>
          );
        })}
      </div>
      <strong>
        {t("Browse listings", "Consulter les annonces")} · {area || "Canada"}
      </strong>
      <div className="discovery-links">
        {["individuals-jobs", "business-jobs", "handymen"].map((route, i) => (
          <a
            key={route}
            href={"https://meetahandyman.com/" + route + "/" + region}
            target="_blank"
            rel="noreferrer"
          >
            {Object.values(labels)[i]} ↗
          </a>
        ))}
      </div>
    </details>
  );
}
