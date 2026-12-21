import { useState, useEffect } from "react";
import axios from "axios";
import {
  ArrowUpRight,
  RefreshCw,
  Receipt,
  HardHat,
  Bell,
  Building2,
  Check,
} from "lucide-react";
import { useDesignLanguage } from "@/components/language";
import "./work-queue.css";

type Row = {
  alert?: {
    kind: "preview" | "history";
    role: string;
    time: string;
    slots?: string[][];
    devices?: number;
    attempts?: number;
    period?: string;
  };
  stage?: string;
  service?: string;
  city?: string;
  received?: string;
  createQuote?: string;
  key: string;
  area: string;
  name: string;
  reason: string;
  date?: string;
  href: string;
  cents?: number;
  urgent?: boolean;
  owner?: string;
  due?: string;
  version: string | null;
  done: boolean;
};
type Queue = {
  items: Row[];
  today: string;
  outstanding: number;
  overdue: number;
};
const translations: Record<string, string> = {
  Weekly: "Semaine",
  Daily: "Journée",
  Preparation: "Préparation",
  Technician: "Technicien",
  Unknown: "Destinataire inconnu",
  Registered: "Appareil inscrit",
  "No registered device": "Aucun appareil inscrit",
  "No remaining alerts": "Aucun autre rappel prévu",
  "Device receipt": "Réception sur l’appareil",
  "No device receipt": "Réception non confirmée",
  "Provider accepted": "Accepté par le fournisseur",
  "Send failed": "Échec de l’envoi",
  Sending: "Envoi en cours",
  "Window closed": "Délai dépassé",
  "Check delivery": "Vérifier l’envoi",
  "Check assignment": "Vérifier l’affectation",
  "Awaiting technician": "En attente du technicien",
  "Set job schedule": "Planifier l’intervention",
  "Scheduled visit": "Intervention planifiée",
  "Completed · review invoice": "Travaux terminés · vérifier la facture",
  "Expires within 7 days": "Expire dans les 7 jours",
  "Check existing amounts": "Vérifier les montants existants",
  "Prepare quotation": "Préparer le devis",
  "Verify customer before quoting": "Vérifier le client avant le devis",
  "Accepted · review invoicing": "Accepté · vérifier la facturation",
  "Expired · review terms": "Expiré · vérifier les conditions",
  "Finish draft quote": "Terminer le devis",
  "Awaiting quote response": "Réponse au devis attendue",
  "Review draft": "Vérifier le brouillon",
  "Overdue balance": "Solde en retard",
  "Open balance": "Solde à payer",
  "Review application": "Examiner la candidature",
  Screening: "Présélection",
  Interview: "Entretien",
  "Qualification review": "Vérification des qualifications",
  "Portal inactive": "Portail inactif",
  Unavailable: "Indisponible",
  "No current service grant": "Aucune autorisation de service valide",
  "Document review pending": "Documents à vérifier",
  "No current verified documents": "Aucun document vérifié valide",
  "Review expired records": "Examiner les dossiers expirés",
  "Renewal within 30 days": "Renouvellement sous 30 jours",
  "Add first property": "Ajouter le premier immeuble",
  "No active agreement": "Aucune entente active",
  "Agreement ended": "Entente terminée",
  Status: "Statut",
  applicant: "candidat",
  suspended: "suspendu",
  rejected: "refusé",
};
export default function WorkQueue({
  pipeline = false,
}: {
  pipeline?: boolean;
}) {
  const reminders =
    !pipeline &&
    new URLSearchParams(window.location.search).get("reminders") === "1";
  const [stage, setStage] = useState("all");
  const { language, local: t, setLanguage } = useDesignLanguage();
  const [data, set] = useState<Queue>(),
    [area, select] = useState(reminders ? "Reminders" : "Money"),
    [q, search] = useState(""),
    [filter, filterBy] = useState(
      reminders ? "preview" : pipeline ? "all" : "open"
    ),
    [busy, lock] = useState(false),
    [error, fail] = useState(false),
    [saved, mark] = useState("");
  const url = "/api/admin/work-queue";
  const money = (v: number) =>
    new Intl.NumberFormat(language + "-CA", {
      style: "currency",
      currency: "CAD",
    }).format(v / 100);
  const label = (v: string) => (language === "en" ? v : translations[v] || v);
  const reason = (r: Row) =>
    language === "en"
      ? r.reason
      : translations[r.reason] ||
        r.reason
          .split(" · ")
          .map(v => translations[v] || v)
          .join(" · ");
  const date = (v: string) =>
    new Date(v + "T12:00:00Z").toLocaleDateString(language + "-CA", {
      timeZone: "UTC",
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  async function load(body?: object) {
    lock(true);
    fail(false);
    mark("");
    try {
      if (body) await axios.post(url, body, { timeout: 15000 });
      set(
        (
          await axios.get(url + (reminders ? "?reminders=1" : ""), {
            timeout: 15000,
          })
        ).data
      );
      if (body) mark(t("Follow-up saved.", "Suivi enregistré."));
    } catch {
      fail(true);
    } finally {
      lock(false);
    }
  }
  useEffect(() => {
    void load();
  }, []);
  const sections = [
    ["Money", t("Collections", "Facturation"), Receipt],
    ["Team", t("Technicians", "Techniciens"), HardHat],
    ["Business", t("Commercial", "Entreprises"), Building2],
  ] as const;
  const stages: Record<string, string> = {
    all: t("All stages", "Toutes les étapes"),
    intake: t("No linked quote", "Sans devis lié"),
    draft: t("Draft", "Brouillon"),
    sent: t("Sent", "Envoyé"),
    expiring: t("Expires in 7 days or less", "Expire sous 7 jours"),
    expired: t("Expired", "Expiré"),
    accepted: t("Accepted, no invoice", "Accepté sans facture"),
    completed: t("Finished, no invoice", "Terminé sans facture"),
  };
  const quotes = data?.items.filter(r => r.stage) ?? [];
  const rows = pipeline
    ? quotes.filter(r => stage === "all" || r.stage === stage)
    : (data?.items.filter(r => r.area === area) ?? []);
  const visible = rows.filter(
    r =>
      (filter === "all" ||
        (r.alert &&
          (filter === r.alert.kind ||
            (filter === "issues" && r.urgent && !r.done) ||
            filter === r.alert.role)) ||
        (filter === "dispatch" && r.key.startsWith("dispatch:")) ||
        (filter === "done"
          ? r.done
          : !r.done &&
            (filter === "open" ||
              (filter === "free"
                ? !r.owner
                : filter === "due"
                  ? (r.due || r.date || "9999") <= data!.today
                  : r.owner === filter)))) &&
      [
        r.name,
        reason(r),
        r.city,
        r.service,
        r.alert && label(r.alert.role),
        r.alert?.time,
        r.alert?.period && label(r.alert.period),
      ]
        .join(" ")
        .toLowerCase()
        .includes(q.trim().toLowerCase())
  );
  return (
    <section className={pipeline ? "workq pipeline" : "workq"}>
      <header>
        <h1>
          {reminders
            ? t("Push reminders", "Rappels push")
            : pipeline
              ? t("Quote pipeline", "Suivi des devis")
              : t("Work queue", "Suivis")}
        </h1>
        <button onClick={() => setLanguage(language === "en" ? "fr" : "en")}>
          {t("FR", "EN")}
        </button>
        <button
          disabled={busy}
          aria-label={t("Refresh", "Actualiser")}
          onClick={() => void load()}
        >
          <RefreshCw size={18} />
        </button>
      </header>
      {!pipeline && (
        <a
          className="alert-link"
          href={reminders ? "/admin?tab=queue" : "/admin?tab=queue&reminders=1"}
        >
          <Bell size={18} />
          {reminders
            ? t("Back to work queue", "Retour aux suivis")
            : t("Review push reminders", "Consulter les rappels push")}
          <ArrowUpRight size={16} />
        </a>
      )}
      {reminders ? (
        <>
          <nav aria-label={t("Push reminders", "Rappels push")}>
            {[
              ["preview", t("Next 7 days", "7 prochains jours")],
              ["history", t("History", "Historique")],
              ["issues", t("Needs review", "À vérifier")],
            ].map(([k, title]) => (
              <button
                key={k}
                aria-pressed={filter === k}
                onClick={() => {
                  filterBy(k);
                  search("");
                }}
              >
                <strong>
                  {
                    rows.filter(r =>
                      k === "issues" ? r.urgent && !r.done : r.alert?.kind === k
                    ).length
                  }
                </strong>
                <span>{title}</span>
              </button>
            ))}
          </nav>
          <p>
            {t(
              "Upcoming visits show local times. History includes the latest 200 device sends in seven days. A receipt confirms device delivery, not that someone read the alert.",
              "Heures locales des visites. Historique des 200 derniers envois aux appareils sur sept jours. La réception ne garantit pas la lecture."
            )}
          </p>
        </>
      ) : pipeline ? (
        <>
          <nav aria-label={t("Stages", "Étapes")}>
            {Object.entries(stages).map(([key, label]) => {
              const members = quotes.filter(
                r => key === "all" || r.stage === key
              );
              return (
                <button
                  key={key}
                  aria-pressed={stage === key}
                  onClick={() => {
                    setStage(key);
                    filterBy("all");
                    search("");
                  }}
                >
                  <span>{label}</span>
                  <strong>{members.length}</strong>
                  {!["all", "intake"].includes(key) && (
                    <span>
                      {money(members.reduce((n, r) => n + (r.cents ?? 0), 0))}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
          <p>
            {t(
              "CAD quote totals before filters. Follow-ups are internal. Check existing prices and payments before quoting or invoicing.",
              "Totaux des devis en CAD avant filtrage. Suivis internes. Vérifiez les prix et paiements avant de créer un devis ou une facture."
            )}
          </p>
        </>
      ) : (
        <>
          <nav>
            {sections.map(([key, name, Icon]) => (
              <button
                key={key}
                aria-pressed={area === key}
                onClick={() => {
                  select(key);
                  search("");
                  filterBy("open");
                  mark("");
                }}
              >
                <Icon size={18} />
                <strong>
                  {data?.items.filter(i => i.area === key && !i.done).length ??
                    "–"}
                </strong>
                <span>{name}</span>
              </button>
            ))}
          </nav>
          {data && area === "Money" && (
            <div className="wq-money">
              <span>
                {t("Outstanding CAD", "Solde CAD")}
                <b>{money(data.outstanding)}</b>
              </span>
              <span>
                {t("Overdue CAD", "En retard CAD")}
                <b>{money(data.overdue)}</b>
              </span>
            </div>
          )}
          <p>
            {area === "Money"
              ? t(
                  "Totals include issued and partially paid invoices. Completing a follow-up leaves the balance unchanged.",
                  "Les totaux incluent les factures émises et partiellement payées. Terminer un suivi ne change pas le solde."
                )
              : area === "Team"
                ? t(
                    "Review gaps before dispatch. Job eligibility is checked separately.",
                    "Vérifiez les dossiers avant l’affectation. L’admissibilité est vérifiée séparément."
                  )
                : t(
                    "Review properties without coverage and agreements ending within 30 days.",
                    "Vérifiez les immeubles sans entente et les renouvellements sous 30 jours."
                  )}
          </p>
        </>
      )}
      <div className="wq-controls">
        <input
          type="search"
          value={q}
          placeholder={t("Search this list", "Rechercher")}
          aria-label={t("Search", "Rechercher")}
          onChange={e => search(e.target.value)}
        />
        <select
          aria-label={t("Filter", "Filtrer")}
          value={filter}
          onChange={e => filterBy(e.target.value)}
        >
          {pipeline && (
            <option value="all">
              {t("All follow-ups", "Tous les suivis")}
            </option>
          )}
          {Object.entries({
            ...(reminders
              ? {
                  preview: t("Next 7 days", "7 prochains jours"),
                  history: t("History", "Historique"),
                  issues: t("Needs review", "À vérifier"),
                  Richard: "Richard",
                  Technician: label("Technician"),
                  Client: "Client",
                }
              : {}),
            ...(area === "Team"
              ? {
                  dispatch: t("Dispatch & schedule", "Affectations et horaire"),
                }
              : {}),
            open: t("All open", "En cours"),
            free: t("Unassigned", "Sans responsable"),
            due: t("Due by today", "À faire aujourd’hui"),
            CEO: "CEO",
            CTO: "CTO",
            done: t("Followed up", "Traités"),
          }).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
      </div>
      {error && (
        <p role="alert">
          {t(
            "Could not verify the latest changes. Refresh before editing.",
            "Modifications non vérifiées. Actualisez avant de modifier."
          )}
        </p>
      )}
      <small role="status">
        {busy
          ? t("Updating…", "Actualisation…")
          : saved ||
            t(visible.length + " results", visible.length + " résultats")}
      </small>
      {data && !visible.length && (
        <p className="wq-empty">
          {t("No matching follow-ups.", "Aucun suivi correspondant.")}
        </p>
      )}
      <div className="wq-list">
        {visible.map(r => (
          <article key={r.key + String(r.version)}>
            <header>
              <h2>{r.name}</h2>
              {r.cents !== undefined && <strong>{money(r.cents)}</strong>}
            </header>
            {r.alert && (
              <div className="alert-body">
                <strong>
                  {label(r.alert.role)} ·{" "}
                  {r.alert.kind === "preview"
                    ? t("Visit", "Visite")
                    : label(r.alert.period || "")}
                </strong>
                <div>
                  {r.alert.kind === "preview"
                    ? r.alert.time
                    : new Date(r.alert.time).toLocaleString(language + "-CA", {
                        dateStyle: "medium",
                        timeStyle: "short",
                      })}
                </div>
                {r.alert.slots?.map(([kind, time]) => (
                  <div key={kind}>
                    <span>{label(kind)}</span> <b>{time.replace("T", " ")}</b>
                  </div>
                ))}
                <small>
                  {r.alert.kind === "preview"
                    ? t("Registered devices", "Appareils inscrits") +
                      " · " +
                      r.alert.devices
                    : t("Attempts", "Tentatives") + " · " + r.alert.attempts}
                </small>
              </div>
            )}
            {pipeline && (
              <>
                <b>{stages[r.stage!]}</b>
                <p>{[r.service, r.city].filter(Boolean).join(" · ")}</p>
                {r.received && (
                  <small>
                    {t("Created", "Création")} · {date(r.received)}
                  </small>
                )}
              </>
            )}
            <p className={r.urgent ? "wq-late" : ""}>
              {reason(r)}
              {r.date &&
                !(pipeline && r.stage === "intake") &&
                " · " + date(r.date)}
              {r.stage === "intake" &&
                r.urgent &&
                t(" · 24+ hours", " · 24 h ou plus")}
            </p>
            {r.key.startsWith("dispatch:") && <p>{r.service}</p>}
            {r.alert && r.urgent && !r.done && (
              <p>
                {t(
                  "Check the schedule and notification permissions before contacting the recipient. Assigning a follow-up sends no message.",
                  "Vérifiez l’horaire et les autorisations avant de contacter le destinataire. Attribuer un suivi n’envoie aucun message."
                )}
              </p>
            )}
            <a href={r.href}>
              {t("Open record", "Voir le dossier")}
              <ArrowUpRight size={16} />
            </a>
            {r.createQuote && (
              <a href={r.createQuote}>
                {t("New quotation", "Nouveau devis")} <ArrowUpRight size={16} />
              </a>
            )}
            <details>
              <summary>
                {r.done ? <Check size={16} /> : null}
                {r.owner
                  ? r.owner + " · " + date(r.due!)
                  : t("Assign follow-up", "Attribuer le suivi")}
              </summary>
              <form
                onSubmit={e => {
                  e.preventDefault();
                  const f = new FormData(e.currentTarget);
                  const toggle =
                    (e.nativeEvent as SubmitEvent).submitter?.getAttribute(
                      "value"
                    ) === "toggle";
                  void load({
                    key: r.key,
                    version: r.version,
                    due: f.get("due"),
                    owner: f.get("owner"),
                    done: toggle ? !r.done : false,
                  });
                }}
              >
                <label>
                  {t("Owner", "Responsable")}
                  <select name="owner" required defaultValue={r.owner || ""}>
                    <option disabled value="">
                      —
                    </option>
                    <option>CEO</option>
                    <option>CTO</option>
                  </select>
                </label>
                <label>
                  {t("Follow-up date", "Date de suivi")}
                  <input
                    required
                    type="date"
                    name="due"
                    min={r.due && r.due < data!.today ? r.due : data!.today}
                    defaultValue={r.due || data!.today}
                  />
                </label>
                {!r.done && (
                  <button disabled={busy || error}>
                    {t("Save", "Enregistrer")}
                  </button>
                )}
                {r.owner && (
                  <button value="toggle" disabled={busy || error}>
                    {r.done
                      ? t("Reopen", "Rouvrir")
                      : t("Complete follow-up", "Terminer le suivi")}
                  </button>
                )}
              </form>
            </details>
          </article>
        ))}
      </div>
    </section>
  );
}
