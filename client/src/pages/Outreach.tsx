import { useEffect, useState } from "react";
import {
  Building2,
  MailCheck,
  Bell,
  Search,
  ArrowUpRight,
  CheckCircle2,
} from "lucide-react";
import "./outreach.css";
import Market from "./Market";
type Draft = {
  title: string;
  body: string;
  url: string;
  button: string;
  topic: string;
  fr: boolean;
};
type Person = {
  key: string;
  name: string;
  email: string;
  topic: string;
  zone: string;
  captured: string;
  province: string;
  draft: Draft;
  revision: string;
};
type Notice = {
  id: string;
  title: string;
  fr: string;
  buyer: string;
  region: string;
  address: string;
  phone: string;
  email: string;
  fit: string;
  close: string;
  link: string;
  published: string;
};
import {Enquiry} from "./LeadReply";
type Board = {reply:string;
  ready: boolean;
  postal: string;
  total: number;
  accepted: number;
  review: number;
  people: Person[];
  queue: { key: string; name?: string; due: number }[];
  samples: Draft[];
  feed: { rows: Notice[]; checked: number; loading: boolean; failed: boolean };
};
export default function Outreach({ fr }: { fr: boolean }) {
  const t = (a: string, b: string) => (fr ? b : a);
  const [data, set] = useState<Board>(),
    [result,report]=useState(""),[page, tab] = useState(()=>({tenders:0,drafts:1,schedule:2,leads:3} as Record<string,number>)[new URLSearchParams(location.search).get("view")||""]??3), [area,setArea]=useState(""),
    [filter, search] = useState(""),
    [fit, choose] = useState(""),
    [error, say] = useState(""),
    [busy, lock] = useState(false),
    [revision, refresh] = useState(0),
    [topic, select] = useState("home"),
    [selected, pick] = useState<string[]>([]);
  const [seen, mark] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem("fmd-seen-tenders") || "[]");
    } catch {
      return [];
    }
  });
  const route = "/api/admin/outreach";
  useEffect(() => {
    let timer: number;
    const abort = new AbortController();
    async function load() {
      let delay = 60000;
      try {
        const r = await fetch(route, { signal: abort.signal });
        if (!r.ok) throw Error();
        const d = (await r.json()) as Board;
        if (!abort.signal.aborted) {
          set(d);
          say("");
          if (d.feed.loading) delay = 6000;
        }
      } catch {
        if (!abort.signal.aborted) {
          say(
            t(
              "Couldn’t load opportunities. Sign in again or retry.",
              "Chargement impossible. Reconnectez-vous ou réessayez."
            )
          );
          set(undefined);
        }
      }
      if (!abort.signal.aborted) timer = window.setTimeout(load, delay);
    }
    void load();
    return () => {
      abort.abort();
      clearTimeout(timer);
    };
  }, [revision, fr]);
  const notices = data?.feed.rows || [],
    unread = notices.filter(n => !seen.includes(n.id));
  const people =
    data?.people.filter(p => p.topic === topic && (!area||p.province===area)) || [];
  const targets = people.filter(p => selected.includes(p.revision));
  async function act(
    action: string,
    items: { key: string; revision: string }[]
  ) {
    if (busy || !items.length) return;
    if (action!=="send"&&
      !confirm(
        action === "approve"
          ? t(
              "Schedule the reviewed emails for these recipients?",
              "Planifier les courriels vérifiés pour ces personnes?"
            ) +
              " (" +
              items.length +
              ")"
          : t("Cancel this email?", "Annuler cet envoi?")
      )
    )
      return;
    lock(true);
    try {
      const r = await fetch(route, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          targets: items.map(({ key, revision }) => ({ key, revision })),
        }),
      });
      if (!r.ok) throw Error();
      if(action==="send"){
       const d=await r.json();report(d.status==="ACCEPTED"?t("Accepted by provider","Accepté par le fournisseur"):d.status==="QUEUED"?t("Queued for delivery","En attente d’envoi"):t("Delivery needs review","Envoi à vérifier"))
      }
      pick([]);
      refresh(n => n + 1);
    } catch {
      say(
        t(
          "Could not save. Refresh and review again.",
          "Échec. Actualisez la page et vérifiez à nouveau."
        )
      );
    } finally {
      lock(false);
    }
  }
  const sample = data?.samples.find(s => s.topic === topic && s.fr === fr);
  const norm = (s: string) =>
    s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  const results = notices.filter(
    n =>
      (!fit || n.fit === fit) &&
      norm(
        [n.id, n.title, n.fr, n.buyer, n.address, n.region].join(" ")
      ).includes(norm(filter.trim()))
  );
  return (
    <div className="reach">
      <div className="reach-head">
        <small>FIXMYDOOR · CANADA</small>
        <h1>{t("Outreach", "Prospection")}</h1>
        <div role="status">
          <Bell size={18} />
          {unread.length} {unread.length===1?t("new tender","nouvel appel d’offres"):t("new tenders", "nouveaux appels d’offres")} ·{" "}
          {data?.total ?? 0} {data?.total===1?t("opt-in","inscription"):t("opt-ins", "inscriptions")}
        </div>
      </div>
      <nav>
        {[
          t("Tenders", "Appels"),
          t("Drafts", "Brouillons"),
          t("Schedule", "Envois"), t("Local leads","Pistes"),
        ].map((name, i) => (
          <button key={name} aria-pressed={page === i} onClick={() => tab(i)}>
            {name}
          </button>
        ))}
      </nav>
      {result&&<p role="status">{result}</p>}
      {error && (
        <p role="alert">
          {error}{" "}
          <button onClick={() => refresh(n => n + 1)}>
            {t("Refresh", "Actualiser")}
          </button>
        </p>
      )}
      {!data && !error && (
        <p>{t("Checking opportunities…", "Recherche en cours…")}</p>
      )}
      {page===3 && <Market fr={fr} area={area} setArea={v=>{setArea(v);pick([])}} review={v=>{select(v);pick([]);tab(1)}}/>}
      {data && page === 0 && (
        <>
          <h2>
            <Building2 />
            {t("Open tenders", "Appels d’offres ouverts")}
          </h2>
          <p>
            CanadaBuys ·{" "}
            {data.feed.checked
              ? new Date(data.feed.checked).toLocaleString(
                  fr ? "fr-CA" : "en-CA"
                )
              : t("Waiting for data", "En attente")}
          </p>
          <div className="reach-tools">
            <label>
              <Search size={17} />
              <input
                aria-label={t("Search tenders", "Rechercher")}
                type="search"
                placeholder={t(
                  "Buyer, province or keyword",
                  "Acheteur, province ou mot"
                )}
                value={filter}
                onChange={e => search(e.target.value)}
              />
            </label>
            <select
              aria-label="Service"
              value={fit}
              onChange={e => choose(e.target.value)}
            >
              <option value="">{t("All services", "Tous les services")}</option>
              {["Doors", "Furniture", "Property care"].map((v, i) => (
                <option key={v} value={v}>
                  {fr ? ["Portes", "Meubles", "Entretien"][i] : v}
                </option>
              ))}
            </select>
          </div>
          <p>
            {t(
              "Check the scope, closing time and bid rules in the original notice. Buyer contacts are for tender enquiries only.",
              "Vérifiez les critères et l’heure de clôture dans l’avis. Coordonnées réservées aux questions sur le marché."
            )}
          </p>
          {data.feed.loading && (
            <p role="status">
              {t("Scanning CanadaBuys…", "Analyse de CanadaBuys…")}
            </p>
          )}
          {data.feed.failed&&<a href="https://canadabuys.canada.ca/" target="_blank" rel="noreferrer">{t("Search CanadaBuys directly","Voir les appels sur AchatsCanada")} ↗</a>}
          {data.feed.failed && (
            <p role="alert">
              {t(
                "Feed unavailable. Any previous results may be stale. Automatic retry in 15 minutes.",
                "Source indisponible. Les résultats peuvent être périmés. Nouvel essai dans 15 minutes."
              )}
            </p>
          )}
          <div className="reach-line">
            <strong>
              {results.length} {results.length===1?t("match","résultat"):t("matches", "résultats")}
            </strong>
            {!!unread.length && (
              <button
                onClick={() => {
                  const ids = notices.map(n => n.id);
                  mark(ids);
                  try {
                    localStorage.setItem(
                      "fmd-seen-tenders",
                      JSON.stringify(ids)
                    );
                  } catch {}
                }}
              >
                {t("Mark all seen", "Tout marquer comme lu")}
              </button>
            )}
          </div>
          <div className="reach-grid">
            {results.map(n => (
              <article key={n.id}>
                <small>
                  {!seen.includes(n.id) && "● "}
                  {n.fit} · {t("Closes", "Clôture")} {n.close}
                </small>
                <h3>{fr ? n.fr : n.title}</h3>
                <strong>{n.buyer}</strong>
                <p>{n.region.replaceAll("*", " · ")}</p>
                <details>
                  <summary>
                    {t("Buyer contact", "Contact de l’acheteur")}
                  </summary>
                  <p>{n.address}</p>
                  <p>
                    {n.email}
                    <br />
                    {n.phone}
                  </p>
                </details>
                <p>{n.id}</p><Enquiry fr={fr} name={n.buyer} reference={n.id}/>
                <a href={n.link} target="_blank" rel="noreferrer">
                  CanadaBuys <ArrowUpRight size={17} />
                </a>
              </article>
            ))}
          </div>
          <p>
            <a
              href="https://open.canada.ca/data/en/dataset/6abd20d4-7a1c-4b38-baa2-9525d0bb2fd2"
              rel="noreferrer"
              target="_blank"
            >
              CanadaBuys ·{" "}
              {t(
                "Contains information licensed under the Open Government Licence – Canada",
                "Contient des données visées par la Licence du gouvernement ouvert – Canada"
              )}
            </a>
          </p>
        </>
      )}
      {data && (page===1||page===2) && !data.ready && (
        <p className="reach-note">
          {t(
            "Marketing is paused. A postal address, verified sender and activation are required. Service replies are separate.",
            "Envois suspendus. Vérifiez les brouillons. Adresse postale, expéditeur vérifié et activation requis."
          )}
        </p>
      )}
      {data && page === 1 && (
        <>
          <h2>
            <MailCheck />
            {t("Review a campaign", "Vérifier une campagne")}
          </h2>
          <select
            aria-label={t("Audience", "Public")}
            value={topic}
            onChange={e => {
              select(e.target.value);
              pick([]);
            }}
          >
            {["home", "business", "trade"].map((v, i) => (
              <option key={v} value={v}>
                {fr
                  ? ["Résidents", "Entreprises", "Techniciens"][i]
                  : [
                      "Homeowners & tenants",
                      "Property managers",
                      "Technicians",
                    ][i]}
              </option>
            ))}
          </select>
          {area&&<button onClick={()=>{setArea("");pick([])}}>{area} · {t("Clear region","Effacer la région")} ×</button>}
          {sample && (
            <article>
              <small>{t("Sample · Québec", "Exemple · Québec")}</small>
              <h3>{sample.title}</h3>
              <p>{sample.body}</p>
              <a href={sample.url}>{sample.button} →</a>
              <p>
                FixMyDoor Services · booking@fixmydoor.ca
                <br />
                {data.postal}
              </p>
            </article>
          )}
          <h3>
            {people.length} {people.length===1?t("eligible contact","contact admissible"):t("eligible contacts", "contacts admissibles")} ·{" "}
            EN / FR
          </h3>
          <p>
            {t(
              "Only customers who chose this topic appear here. Open each draft before selecting it. Up to 50 per day.",
              "Seules les personnes inscrites à ce sujet figurent ici. Vérifiez chaque message avant de le sélectionner. Maximum de 50 par jour."
            )}
          </p>
          {people.map(p => (
            <details key={p.revision}>
              <summary>
                {p.name} · {p.province} · {p.draft.fr?"FR":"EN"} · {p.email}
              </summary>
              <p>
                {p.email} · {p.zone}
              </p>
              <small>
                {t("Opted in", "Inscription")} {p.captured.slice(0, 10)}
              </small>
              <h3>{p.draft.title}</h3>
              <p>{p.draft.body}</p>
              <a href={p.draft.url}>{p.draft.button}</a>
              <p>FixMyDoor Services · {data.reply} · {data.postal} · {p.draft.fr?"Se désabonner":"Unsubscribe"}</p>
              <button type="button" className="reply-action" disabled={!data.ready||busy} onClick={()=>act("send",[p])}>{t("Approve & send now","Approuver et envoyer")}</button>
              <label>
                <input
                  type="checkbox"
                  checked={selected.includes(p.revision)}
                  onChange={e =>
                    pick(
                      e.target.checked
                        ? [...selected, p.revision]
                        : selected.filter(x => x !== p.revision)
                    )
                  }
                />
                {t("Reviewed", "Vérifié")}
              </label>
            </details>
          ))}
          <button
            className="approve"
            disabled={
              !data.ready || busy || !targets.length || targets.length > 50
            }
            onClick={() => act("approve", targets)}
          >
            {t("Approve & schedule", "Approuver et planifier")} ·{" "}
            {targets.length}
          </button>
        </>
      )}
      {data && page === 2 && (
        <>
          <h2>
            <CheckCircle2 />
            {t("Scheduled invitations", "Invitations planifiées")}
          </h2>
          <p>
            {t(
              "Weekdays around 10 a.m. in the recipient’s regional time zone. Times below use your device clock.",
              "En semaine vers 10 h dans la région du destinataire. Heures affichées selon votre appareil."
            )}
          </p>
          <p>
            {data.accepted}{" "}
            {t("accepted by provider", "acceptés par le fournisseur")} ·{" "}
            {data.review} {t("need review", "à vérifier")}
          </p>
          {!data.queue.length && (
            <article>
              {t("No invitations scheduled.", "Aucun envoi planifié.")}
            </article>
          )}
          {data.queue.map(q => (
            <article key={q.key}>
              <strong>{q.name}</strong>
              <p>{new Date(q.due).toLocaleString()}</p>
              <button
                disabled={busy}
                onClick={() => act("cancel", [{ key: q.key, revision: "" }])}
              >
                {t("Cancel", "Annuler")}
              </button>
            </article>
          ))}
        </>
      )}
    </div>
  );
}
