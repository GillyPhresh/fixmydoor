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
type Campaign = {
  heading: string;
  services: string[];
  shareIntro: string;
  shareLabel: string;
  shareUrl: string;
  planIntro: string;
  planLabel: string;
  planUrl: string;
  socialHeading: string;
  socialLinks: { label: string; href: string }[];
  consent: string;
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
  campaign: Campaign;
  revision: string;
  consentSource: "GUEST_BOOKING" | "CUSTOMER_PORTAL";
};
type Notice = {
  id: string;
  title: string;
  fr: string;
  buyer: string;
  region: string;
  source?:string;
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
  feed: {sources?:Array<{source:string;checked:number;next:number;failed:boolean;status?:number}>; rows: Notice[]; checked: number; loading: boolean; failed: boolean };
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
        [n.id, n.title, n.fr, n.buyer, n.source, n.region].join(" ")
      ).includes(norm(filter.trim()))
  );
  return (
    <div className="reach">
      <div className="reach-head">
        <small>FIXMYDOOR · CANADA</small>
        <h1>{t("Outreach", "Prospection")}</h1>
        {page!==3&&<div role="status">
          <Bell size={18} />
          {unread.length} {unread.length===1?t("new tender","nouvel appel d’offres"):t("new tenders", "nouveaux appels d’offres")} ·{" "}
          {data?.total ?? 0} {data?.total===1?t("opt-in","inscription"):t("opt-ins", "inscriptions")}
        </div>}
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
            {t("Last successful check","Dernière vérification réussie")} ·{" "}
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
              "Verify current status, closing time and reply rules on the original notice. Weekly bulletins can lag behind changes.",
              "Vérifiez le statut, la clôture et le canal autorisé dans l’avis. Les bulletins hebdomadaires peuvent être décalés."
            )}
          </p>
          {data.feed.loading && (
            <p role="status">
              {t("Checking tender feeds…", "Vérification des flux…")}
            </p>
          )}
          {data.feed.sources?.map(source=><p key={source.source} role={source.failed?"alert":undefined}><b>{source.source}</b> · {source.failed?(t("Unavailable","Indisponible")+(source.status?" (HTTP "+source.status+")":"")+" · "+t("Next check","Nouvel essai")+" "+new Date(source.next).toLocaleString(fr?"fr-CA":"en-CA")):source.checked?new Date(source.checked).toLocaleString(fr?"fr-CA":"en-CA"):t("Checking…","Vérification…")}</p>)}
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
                <p>{t("Posted","Publié")} · {n.published?.slice(0,10)||"—"}</p>
                <p>{n.id}</p><Enquiry fr={fr||n.source==="SEAO"} name={n.buyer} reference={n.id}/>
                <a href={n.link} target="_blank" rel="noreferrer">
                  {n.source||"CanadaBuys"} <ArrowUpRight size={17} />
                </a>
              </article>
            ))}
          </div>
          <p>
            <a
              href="https://www.donneesquebec.ca/recherche/fr/dataset/systeme-electronique-dappel-doffres-seao" target="_blank" rel="noreferrer">SEAO · Données Québec · CC BY 4.0 ↗</a><a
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
            "Promotional sending is paused until the sender is verified and management activates it. Service replies are separate.",
            "Les envois promotionnels sont suspendus jusqu’à la vérification de l’expéditeur et à leur activation par la direction. Les réponses de service sont distinctes."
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
          <section className="reach-goal" aria-label={t("Opt-in email readiness", "Préparation des courriels autorisés") }>
            <div className="reach-goal-heading">
              <strong>{Math.min(people.length, 20)} / 20</strong>
              <span>{t("opted-in contacts ready to review · target 20", "contacts inscrits prêts à vérifier · objectif 20")}</span>
            </div>
            <div
              className="reach-progress"
              role="progressbar"
              aria-label={t("Opt-in contact planning target", "Objectif de planification des contacts inscrits")}
              aria-valuemin={0}
              aria-valuemax={20}
              aria-valuenow={Math.min(people.length, 20)}
            >
              <span style={{ width: `${Math.min(100, Math.round((people.length / 20) * 100))}%` }} />
            </div>
            <p>
              {t(
                "This is the eligible opted-in audience currently available for this topic and region. Twenty new email contacts every day cannot be guaranteed; public listings and scraped addresses are excluded. Review each prepared message, then use Approve & send now or select contacts to schedule.",
                "Il s’agit des contacts actuellement admissibles et inscrits pour ce sujet et cette région. Vingt nouveaux contacts courriel par jour ne peuvent pas être garantis; les annonces publiques et les adresses récupérées automatiquement sont exclues. Vérifiez chaque message, puis choisissez Approuver et envoyer ou sélectionnez des contacts à planifier."
              )}
            </p>
          </section>
          <h3>
            {people.length} {people.length===1?t("eligible contact","contact admissible"):t("eligible contacts", "contacts admissibles")} ·{" "}
            EN / FR
          </h3>
          <p>
            {t(
              "Only people who separately opted in through the guest booking form or customer portal appear here. A service request alone never subscribes anyone. Open each draft before selecting it. Up to 50 per day.",
              "Seules les personnes qui ont choisi séparément de s’inscrire dans le formulaire de réservation ou le portail client figurent ici. Une demande de service seule n’inscrit personne. Vérifiez chaque message avant de le sélectionner. Maximum de 50 par jour."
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
                {t("Opted in", "Inscription")} {p.captured.slice(0, 10)} · {p.consentSource === "GUEST_BOOKING" ? t("Guest booking form", "Formulaire de réservation invité") : t("Customer portal", "Portail client")}
              </small>
              <h3>{p.draft.title}</h3>
              <p>{p.draft.body}</p>
              <p><a href={p.draft.url} target="_blank" rel="noopener noreferrer">{p.draft.button}</a></p>
              <section className="campaign-preview" aria-label={t("Full email preview", "Aperçu complet du courriel")}>
                <h4>{p.campaign.heading}</h4>
                <ul>{p.campaign.services.map(item=><li key={item}>{item}</li>)}</ul>
                <p>{p.campaign.shareIntro} <a href={p.campaign.shareUrl} target="_blank" rel="noopener noreferrer">{p.campaign.shareLabel}</a></p>
                {p.campaign.planUrl&&<p>{p.campaign.planIntro} <a href={p.campaign.planUrl} target="_blank" rel="noopener noreferrer">{p.campaign.planLabel}</a></p>}
                <p>{p.campaign.socialHeading}: {p.campaign.socialLinks.map((link,index)=><span key={link.href}>{index>0?" · ":""}<a href={link.href} target="_blank" rel="noopener noreferrer">{link.label}</a></span>)}</p>
                <small>{p.campaign.consent}<br />FixMyDoor Services · {data.postal}<br />{p.draft.fr?"Se désabonner":"Unsubscribe"}</small>
              </section>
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
