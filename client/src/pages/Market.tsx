import Discovery from "./Discovery";
import { useEffect, useState } from "react";
import { ArrowUpRight, Search, MapPin } from "lucide-react";
import { provinces, jurisdictionNames } from "../../../shared/regions";
import { LeadReply, Enquiry, type DraftReply } from "./LeadReply";
type Entry = {
  id?: string;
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
  directory: Array<{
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
    [stage, filterStage] = useState(""),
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
      stamp: d.checked
        ? (d.state === "matched"
            ? t("Registration wording found", "Mention d’inscription")
            : t("Check manually", "À vérifier")) +
          " · " +
          date(d.checked)
        : t("Unchecked", "Non vérifié"),
      label: t("Visit supplier page", "Voir la page fournisseur"),
      rank: (d.province === "CA" ? 4 : 1) + (d.state === "matched" ? 0 : 1),
    })),
  ];
  const entries = all
    .filter(e => !stage || e.reply?.status === stage)
    .filter(
      e =>
        (!kind || kind === e.kind) &&
        (!area || e.province === area || e.province === "CA") &&
        norm(
          [
            e.name,
            e.reply?.email,
            e.city,
            e.detail,
            e.province,
            labels[e.kind],
          ].join(" ")
        ).includes(norm(query.trim()))
    )
    .sort((a, b) => a.rank - b.rank);
  return (
    <section>
      <h2>
        <MapPin />
        {t("Local opportunities", "Occasions locales")}
      </h2>
      <div className="reply-tabs">
        {["", "READY", "ACCEPTED", "REVIEW"].map((v, n) => (
          <button
            key={v}
            aria-pressed={stage === v}
            onClick={() => filterStage(v)}
          >
            {
              [
                t("All", "Tout"),
                t("To reply", "À traiter"),
                t("Sent", "Envoyé"),
                t("Check", "À vérifier"),
              ][n]
            }{" "}
            <b>{all.filter(e => !v || e.reply?.status === v).length}</b>
          </button>
        ))}
      </div>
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
              "City, trade or company",
              "Ville, métier ou entreprise"
            )}
          />
        </label>
      </div>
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
      <details className="reach-note"><summary>{t('Supplier checks & campaigns','Fournisseurs et campagnes')}</summary>
        {t(
          "Supplier pages are checked daily for registration language. Confirm local coverage and demand directly. Only opted-in contacts appear in drafts.",
          "Vérification quotidienne des mentions d’inscription. Confirmez les besoins et la couverture locale. Seuls les abonnés figurent dans les brouillons."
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
      {error ? (
        <button onClick={() => bump(n => n + 1)}>
          {t("Unable to load. Retry", "Erreur. Réessayer")}
        </button>
      ) : !data ? (
        <p role="status">{t("Loading…", "Chargement…")}</p>
      ) : (
        <>
          <p role="status">
            {entries.length} {t("results", "résultats")} ·{" "}
            {data.scanning
              ? t("Checking websites…", "Vérification en cours…")
              : t(
                  "Latest 200 per internal list plus supplier pages",
                  "200 derniers par liste interne et pages fournisseurs"
                )}
          </p>
          {!entries.length&&<p>{t("No matching leads. Try another filter.","Aucune piste. Essayez un autre filtre.")}</p>}<div className="reach-grid">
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
                {e.id ? (
                  <LeadReply
                    key={e.reply?.revision}
                    id={e.id}
                    draft={e.reply}
                    kind={e.kind}
                    fr={fr}
                    enabled={data.canReply}
                  />
                ) : (
                  <Enquiry fr={fr} name={e.name} />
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
    </section>
  );
}
