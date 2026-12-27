import PartnerReply, { type PartnerDraft } from "./PartnerReply";
import Discovery from "./Discovery";
import { useEffect, useState } from "react";
import { ArrowUpRight, Search, MapPin } from "lucide-react";
import { provinces, jurisdictionNames } from "../../../shared/regions";
import { LeadReply, type DraftReply } from "./LeadReply";
type Entry = {
  partner?: PartnerDraft;
  id?: string;
  evidence?: string;
  reply?: DraftReply;
  name: string;
  province: string;
  city: string;
  kind: string;
  detail: string;
  href: string;
  label: string;
  stamp: string;
  rank: number;
};
type Results = {
  canReply: boolean;
  scanning: boolean;
  daily?: {
    day: string;
    current: boolean;
    checked: number;
    directoryStatus: string;
    search?: {
      enabled: boolean;
      total: number;
      completed: number;
      items: Array<{ url: string; kind: string; province: string }>;
    };
  };
  directory: Array<{
    partner?: PartnerDraft;
    evidence?: string;
    verifiedOn?: string;
    name: string;
    city: string;
    province: string;
    kind: string;
    state: string;
    checked: number;
    url: string;
    en: string;
    fr: string;
  }>;
  leads: Array<{
    reply?: DraftReply;
    id: string;
    kind: string;
    name: string;
    city: string | null;
    province: string;
    date: string;
    detail: string;
  }>;
};
export default function Market({
  fr,
  area,
  setArea,
  review,
}: {
  fr: boolean;
  area: string;
  setArea: (v: string) => void;
  review: (v: string) => void;
}) {
  const t = (en: string, frText: string) => (fr ? frText : en);
  const [data, set] = useState<Results>(),
    [kind, choose] = useState(""),
    [stage, filterStage] = useState("READY"),
    [query, search] = useState(""),
    [error, fail] = useState(false),
    [retry, bump] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    let timer: number;
    async function load() {
      try {
        const r = await fetch("/api/admin/outreach/market", {
          signal: controller.signal,
        });
        if (!r.ok) throw Error();
        const result: Results = await r.json();
        if (controller.signal.aborted) return;
        set(result);
        fail(false);
        timer = window.setTimeout(load, result.scanning ? 6000 : 60000);
      } catch {
        if (!controller.signal.aborted) {
          fail(true);
          set(undefined);
        }
      }
    }
    void load();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [retry]);
  const labels: Record<string, string> = {
    request: t("Pending repairs", "Demandes en attente"),
    application: t("New applicants", "Candidatures"),
    property: t("Property managers & owners", "Gestionnaires et propriétaires"),
    condo: t("Condo & strata", "Copropriétés"),
    portal: t("Procurement portals", "Portails publics"),
    business: t("Businesses & suppliers", "Entreprises et fournisseurs"),
  };
  const date = (v: string | number) =>
    new Date(v).toLocaleDateString(fr ? "fr-CA" : "en-CA", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  const norm = (s: string) =>
    s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  const all: Entry[] = [
    ...(data?.leads || []).map(l => ({
      ...l,
      city: l.city || "",
      stamp: date(l.date),
      rank: 0,
      href:
        l.kind === "application"
          ? "/admin/recruitment"
          : "/admin?tab=jobs&booking=" + encodeURIComponent(l.id),
      label:
        l.kind === "application"
          ? t("Review applications", "Voir les candidatures")
          : t("Open request", "Voir la demande"),
    })),
    ...(data?.directory || []).map(d => ({
      ...d,
      detail: fr ? d.fr : d.en,
      href: d.url,
      stamp: d.verifiedOn
        ? t("Invitation checked", "Invitation vérifiée") + " · " + d.verifiedOn
        : d.partner
          ? t("Vendor enquiry", "Demande fournisseur") + " · " + date(d.checked)
          : d.state === "manual"
            ? t("Use official site", "Voir le site officiel")
            : d.checked
              ? (d.state === "matched"
                  ? t("Registration wording found", "Mention d’inscription")
                  : t("Check manually", "À vérifier")) +
                " · " +
                date(d.checked)
              : t("Unchecked", "Non vérifié"),
      label:
        d.url === "https://amesca.ca/partenaires"
          ? t("Open partner form", "Ouvrir le formulaire de partenariat")
          : t("Check original source", "Vérifier la source"),
      rank: (d.province === "CA" ? 4 : 1) + (d.state === "matched" ? 0 : 1),
    })),
  ];
  const stageOf = (e: Entry) => {
    if (e.partner) {
      if (e.partner.status === "SENT") return "ACCEPTED";
      if (e.partner.status === "HELD" || e.partner.changed) return "REVIEW";
      return e.partner.requirement ? "DOCS" : "READY";
    }
    return (
      (e.reply?.status === "SENDING" ? "REVIEW" : e.reply?.status) || "SOURCE"
    );
  };
  const filtered = all
    .filter(
      e =>
        (!kind || kind === e.kind) &&
        (!area || e.province === area || e.province === "CA") &&
        norm(
          [
            e.name,
            e.reply?.email,
            e.partner?.email,
            e.city,
            e.detail,
            e.province,
            labels[e.kind],
          ].join(" ")
        ).includes(norm(query.trim()))
    )
    .sort(
      (a, b) =>
        Number(stageOf(b) === "READY") - Number(stageOf(a) === "READY") ||
        Number(stageOf(b) === "DOCS") - Number(stageOf(a) === "DOCS") ||
        a.rank - b.rank
    );
  const entries = filtered.filter(e => !stage || stageOf(e) === stage);
  const daily = data?.daily;
  const searchRun = daily?.search;
  const ready = new Set(
    filtered
      .filter(e => stageOf(e) === "READY")
      .map(e => (e.partner?.email || e.reply?.email)?.toLowerCase())
  );
  const docs = filtered.filter(e => stageOf(e) === "DOCS").length;
  const gaps = provinces.filter(
    p => !all.some(e => stageOf(e) === "READY" && e.province === p)
  );
  const links =
    searchRun?.items.filter(l => !area || l.province === area) || [];

  return (
    <section>
      <h2 className="daily-title">
        <MapPin />
        {t("Daily opportunities", "Occasions du jour")}
      </h2>
      {data && (
        <div className="daily-brief">
          <div className="reach-line">
            <strong>
              {ready.size}{" "}
              {t(
                "inboxes ready for a quick reply",
                "adresses pour une réponse rapide"
              )}
            </strong>
            <span>
              {data.scanning
                ? t("Checking sources…", "Vérification…")
                : daily?.current
                  ? new Date(daily.checked).toLocaleString(
                      fr ? "fr-CA" : "en-CA",
                      {
                        month: "short",
                        day: "numeric",
                        hour: "numeric",
                        minute: "2-digit",
                      }
                    )
                  : t("Awaiting scan", "En attente")}
            </span>
          </div>
          {docs > 0 && (
            <p>
              {t(
                "Applications requiring documents",
                "Candidatures avec pièces à joindre"
              )}{" "}
              · {docs}
            </p>
          )}
          <details>
            <summary>
              {t("Daily scan & coverage", "Recherche et couverture")}
            </summary>
            <p>
              {t(
                "6 a.m. Montréal time. Requests and applications update throughout the day.",
                "À 6 h, heure de Montréal. Les demandes et candidatures sont actualisées en continu."
              )}
            </p>
            <p>
              {t(
                "Regions without a ready email",
                "Régions sans adresse disponible"
              )}{" "}
              · {gaps.join(", ") || "—"}
            </p>
            <p>
              {data.directory.filter(d => d.state === "matched").length}{" "}
              {t("partner pages matched", "pages partenaires trouvées")} ·{" "}
              {data.directory.filter(d => d.state === "unavailable").length}{" "}
              {t("unreachable", "inaccessibles")}
            </p>
            {daily?.directoryStatus === "failed" && (
              <p role="alert">
                {t(
                  "Approved business file unavailable",
                  "Fichier commercial indisponible"
                )}
              </p>
            )}
            {searchRun &&
              (searchRun.enabled ? (
                <p>
                  {t("Web searches completed", "Recherches Web terminées")} ·{" "}
                  {searchRun.completed}/{searchRun.total}
                </p>
              ) : (
                <p>
                  {t(
                    "Extended web search is off. Public feeds and partner checks run independently.",
                    "Recherche Web étendue désactivée. Les flux publics et les partenaires sont vérifiés séparément."
                  )}
                </p>
              ))}
          </details>
        </div>
      )}
      <div className="reply-tabs">
        {["", "READY", "DOCS", "ACCEPTED", "SOURCE", "REVIEW"].map((v, n) => (
          <button
            key={v}
            aria-pressed={stage === v}
            onClick={() => filterStage(v)}
          >
            {
              [
                t("All", "Tout"),
                t("To reply", "À traiter"),
                t("Documents", "Documents"),
                t("Sent", "Envoyé"),
                t("Source only", "Source seule"),
                t("Check", "À vérifier"),
              ][n]
            }{" "}
            <b>{filtered.filter(e => !v || stageOf(e) === v).length}</b>
          </button>
        ))}
      </div>
      <details className="source-tools daily-filters">
        <summary>
          {t("Filter and search", "Filtrer et rechercher")}
          {area && " · " + area}
          {kind && " · " + labels[kind]}
          {query && " · " + query}
        </summary>
        <div className="reach-tools market-tools">
          <select
            aria-label={t("Province or territory", "Province ou territoire")}
            value={area}
            onChange={e => setArea(e.target.value)}
          >
            <option value="">{t("All Canada", "Tout le Canada")}</option>
            {provinces.map(p => (
              <option key={p} value={p}>
                {jurisdictionNames[p][Number(fr)]}
              </option>
            ))}
          </select>
          <select
            aria-label={t("Source", "Source")}
            value={kind}
            onChange={e => choose(e.target.value)}
          >
            <option value="">{t("All sources", "Toutes les sources")}</option>
            {Object.entries(labels).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
          <label>
            <Search size={18} />
            <input
              type="search"
              value={query}
              onChange={e => search(e.target.value)}
              aria-label={t("Search leads", "Rechercher")}
              placeholder={t(
                "Company, email, city or trade",
                "Entreprise, courriel, ville ou métier"
              )}
            />
          </label>
        </div>
      </details>
      {error ? (
        <button onClick={() => bump(n => n + 1)}>
          {t("Unable to load. Retry", "Erreur. Réessayer")}
        </button>
      ) : !data ? (
        <p role="status">{t("Loading…", "Chargement…")}</p>
      ) : (
        <>
          <p role="status">
            {entries.length}{" "}
            {stage === "READY"
              ? t("drafts", "brouillons")
              : t("results", "résultats")}{" "}
            ·{" "}
            {data.scanning
              ? t("Checking websites…", "Vérification en cours…")
              : t(
                  stage === "READY"
                    ? "Review each recipient and message"
                    : "Requests, applications and partner sources",
                  stage === "READY"
                    ? "Vérifiez le destinataire et le message"
                    : "Demandes, candidatures et sources partenaires"
                )}
          </p>
          {!entries.length && (
            <div className="inbox-empty">
              <p>
                {stage === "READY"
                  ? t(
                      "No new quick replies here. Sent keeps the addresses you’ve already contacted. Source only lists websites without a verified email for this request.",
                      "Aucune nouvelle réponse rapide ici. Les adresses déjà contactées restent sous Envoyé. Source seule regroupe les sites sans courriel vérifié pour cette demande."
                    )
                  : t(
                      "No results in this view.",
                      "Aucun résultat dans cette vue."
                    )}
              </p>
              {(area || kind || query) && (
                <button
                  onClick={() => {
                    setArea("");
                    choose("");
                    search("");
                  }}
                >
                  {t("Clear filters", "Effacer les filtres")}
                </button>
              )}
              {stage === "READY" && docs > 0 && (
                <button onClick={() => filterStage("DOCS")}>
                  {t("View applications", "Voir les dossiers")} · {docs}
                </button>
              )}
              {stage !== "" && filtered.length > 0 && (
                <button onClick={() => filterStage("")}>
                  {t("View all", "Tout afficher")}
                </button>
              )}
            </div>
          )}
          <div className="reach-grid">
            {entries.map(e => (
              <article key={e.id || e.href}>
                <small>
                  {labels[e.kind]} ·{" "}
                  {e.province === "CA" ? t("National", "National") : e.province}
                </small>
                <h3>{e.name}</h3>
                <strong>{e.city}</strong>
                <p>{e.detail}</p>
                <small>{e.stamp}</small>
                {e.partner && e.evidence && <p>{e.evidence}</p>}
                {e.partner ? (
                  <PartnerReply
                    key={e.partner.id + e.partner.status + e.partner.revision}
                    fr={fr}
                    draft={e.partner}
                    refresh={() => bump(n => n + 1)}
                  />
                ) : e.id ? (
                  <LeadReply
                    key={e.reply?.revision}
                    id={e.id}
                    draft={e.reply}
                    kind={e.kind}
                    fr={fr}
                    enabled={data.canReply}
                  />
                ) : (
                  <small className="source-only">
                    {e.kind === "portal"
                      ? t(
                          "Follow the reply instructions on the individual bid.",
                          "Suivez les consignes de l’appel d’offres."
                        )
                      : t(
                          "No verified email for this enquiry. Follow the instructions on the official page.",
                          "Aucun courriel vérifié pour cette demande. Suivez les consignes du site officiel."
                        )}
                    {e.href === "https://brydgespm.com/forms" && (
                      <a
                        href="https://brydgespm.com/pdf/Contractors-Pre-Qualification-Checklist.pdf"
                        rel="noreferrer"
                        target="_blank"
                      >
                        {t(
                          "Contractor checklist (PDF)",
                          "Liste de préqualification (PDF)"
                        )}{" "}
                        <ArrowUpRight size={18} />
                      </a>
                    )}
                  </small>
                )}
                <a
                  href={e.href}
                  target={e.rank ? "_blank" : undefined}
                  rel="noreferrer"
                >
                  {e.label}
                  <ArrowUpRight size={18} />
                </a>
              </article>
            ))}
          </div>
        </>
      )}
      {!!links.length && (
        <details className="source-tools">
          <summary>
            {t("New web links to verify", "Liens Web à vérifier")} ·{" "}
            {links.length}
          </summary>
          <p>
            {t(
              "Confirm the date, location, need and permitted reply method on each site. Search matches are unverified.",
              "Vérifiez la date, le lieu, le besoin et le canal de réponse sur chaque site. Résultats non vérifiés."
            )}
          </p>
          {links.map(l => (
            <a key={l.url} href={l.url} target="_blank" rel="noreferrer">
              {l.province} ·{" "}
              {l.kind === "home"
                ? t("Residential", "Résidentiel")
                : l.kind === "trade"
                  ? t("Trade", "Métier")
                  : t("Business", "Entreprise")}{" "}
              · {new URL(l.url).hostname} ↗
            </a>
          ))}
        </details>
      )}
      <details className="source-tools">
        <summary>
          {t("Listing search & imports", "Recherche et importations")}
        </summary>
        <Discovery fr={fr} area={area} />
      </details>
      {kind === "application" && (
        <article>
          <h3>{t("Find local candidates", "Trouver des candidats")}</h3>
          <p>
            {t(
              "Search by occupation and region, then use Job Match for eligible job postings.",
              "Recherchez par métier et région et utilisez le Jumelage pour les offres admissibles."
            )}
          </p>
          <a
            href="https://www.jobbank.gc.ca/hiring/dashboard-available-workers"
            target="_blank"
            rel="noreferrer"
          >
            Job Bank <ArrowUpRight size={18} />
          </a>
        </article>
      )}
      <details className="reach-note">
        <summary>
          {t("Supplier checks & campaigns", "Fournisseurs et campagnes")}
        </summary>
        {t(
          "Each partner inbox is checked daily for its stated purpose. Confirm local availability before committing to work. Only opted-in contacts appear in marketing campaigns.",
          "Chaque adresse partenaire est vérifiée quotidiennement selon l’usage prévu. Confirmez la disponibilité locale avant de vous engager. Seuls les abonnés figurent dans les campagnes."
        )}
        <button
          className="approve"
          onClick={() =>
            review(
              kind === "application"
                ? "trade"
                : kind === "request"
                  ? "home"
                  : "business"
            )
          }
        >
          {t("Review opt-in drafts", "Vérifier les brouillons")} {area}
        </button>
      </details>
    </section>
  );
}
