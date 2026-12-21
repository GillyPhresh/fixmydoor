import {
  reasons,
  visitWarnings,
  type Followups,
  type Reason,
} from "../../../shared/visit-followups";
import { useEffect, useState } from "react";
import axios from "axios";
import { ChevronLeft, ChevronRight, RefreshCw } from "lucide-react";
import { useDesignLanguage } from "@/components/language";
import { local } from "../../../shared/appointment";
import "./visits.css";

type Row = {
  id: string;
  name: string;
  city: string;
  service: string;
  staff: string | null;
  status: string;
  remote: boolean;
  zone: string;
  wall: string | null;
  checks: Record<string, boolean>;
  version: string;
  followups: Followups;
  start: number | null;
  invoices: { id: string; status: string }[];
};
const path = "/api/admin/visits";
export default function Visits() {
  const { language, local: t, setLanguage } = useDesignLanguage();
  const [rows, setRows] = useState<Row[]>([]),
    [busy, setBusy] = useState(true),
    [error, setError] = useState(false),
    [query, search] = useState(""),
    [view, show] = useState(() => new URLSearchParams(window.location.search).get("schedule") === "week" ? 6 : 0);
  const [day, setDay] = useState(() =>
    local(new Date(), "America/Toronto").slice(0, 10)
  );
  async function load() {
    setBusy(true);
    try {
      const { data } = await axios.get<Row[]>(path, { timeout: 12000 });
      setRows(data);
      setError(false);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    void load();
  }, []);
  const [now, tick] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => tick(new Date()), 60000);
    return () => clearInterval(timer);
  }, []);
  async function mark(
    row: Row,
    change:
      | { step: string; checked: boolean }
      | { reason: Reason; task: Followups[Reason] | null }
  ) {
    setBusy(true);
    try {
      const { data } = await axios.post<Row>(
        path,
        { id: row.id, version: row.version, ...change },
        { timeout: 12000 }
      );
      setRows(list => list.map(x => (x.id === data.id ? data : x)));
    } catch {
      setError(true);
      document.querySelector(".visits")?.scrollIntoView();
    } finally {
      setBusy(false);
    }
  }
  function move(days: number) {
    setDay(
      new Date(Date.parse(day) + days * 86400000).toISOString().slice(0, 10)
    );
  }
  const before = [
    ["access", t("Access arranged", "Accès organisé")],
    ["materials", t("Tools or files ready", "Outils ou fichiers prêts")],
    ["briefed", t("Team briefed", "Équipe informée")],
  ];
  const after = [
    ["work", t("Work report reviewed", "Rapport vérifié")],
    ["customer", t("Customer follow-up complete", "Suivi client terminé")],
    ["billing", t("Billing reviewed", "Facturation vérifiée")],
  ];
  const done = (r: Row) => r.status === "COMPLETED";
  const closed = (r: Row) =>
    !Object.keys(r.followups).length && after.every(([key]) => r.checks[key]);
  const labels = {
    parts: t("Waiting for parts", "Pièces attendues"),
    access: t("Access issue", "Problème d’accès"),
    return: t("Return visit", "Visite de retour"),
  };
  const risks: Record<string, string> = {
    late: t("Overdue", "En retard"),
    due: t("Due today", "À faire aujourd’hui"),
    staff: t("Unassigned", "Sans affectation"),
    time: t("Missing time", "Heure manquante"),
    past: t("Start time passed", "Heure prévue dépassée"),
    prep: t(
      "Within 24 h · preparation incomplete",
      "Moins de 24 h · préparation incomplète"
    ),
  };
  const warnings = new Map(rows.map(r => [r.id, visitWarnings(r, now)]));
  const due = (r: Row) =>
    Object.values(r.followups)
      .map(v => v.due)
      .sort()[0] || "9999";
  const groups = [
    rows.filter(r => !done(r) && r.wall?.startsWith(day)),
    rows.filter(r => !done(r)),
    rows.filter(r => done(r) && !closed(r)),
    rows.filter(r => done(r) && closed(r)),
    rows.filter(r => warnings.get(r.id)?.length),
    rows.filter(r => Object.keys(r.followups).length),
    rows.filter(r => {
      if (done(r) || !r.wall || !r.start || r.start <= +now) return false;
      const today = new Date(local(now, r.zone).slice(0, 10));
      return Date.parse(r.wall.slice(0, 10)) < +today + (7 - (today.getUTCDay() + 6) % 7) * 86400000;
    }),
  ];
  const list = groups[view]
    .filter(r =>
      [
        r.name,
        r.service,
        r.city,
        r.staff,
        ...reasons.map(k =>
          r.followups[k]
            ? [labels[k], r.followups[k]?.owner, r.followups[k]?.detail].join(
                " "
              )
            : ""
        ),
      ]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase())
    )
    .sort((a, b) =>
      view === 6 ? (a.start ?? 0) - (b.start ?? 0) : view >= 4
        ? due(a).localeCompare(due(b)) ||
          (a.wall || "").localeCompare(b.wall || "")
        : (view >= 2 ? -1 : 1) * (a.wall || "").localeCompare(b.wall || "")
    );
  return (
    <section className="visits">
      <div className="v-head">
        <h1>{t("Visit planner", "Visites")}</h1>
        <button onClick={() => setLanguage(language === "en" ? "fr" : "en")}>
          {t("FR", "EN")}
        </button>
        <button
          disabled={busy}
          onClick={load}
          aria-label={t("Refresh", "Actualiser")}
        >
          <RefreshCw size={18} />
        </button>
      </div>
      <p>
        {t(
          "Times are local to each service address. Internal checks never change a booking or send a message.",
          "Heure locale du lieu de service. Les vérifications internes ne modifient aucune réservation et aucun message ne sera envoyé."
        )}
      </p>
      {error && (
        <div role="alert">
          {t(
            "Unable to verify changes. Refresh before editing.",
            "Modification non vérifiée. Actualisez avant de modifier."
          )}{" "}
          <button onClick={load}>{t("Refresh", "Actualiser")}</button>
        </div>
      )}
      <div className="v-tabs">
        {[
          t("Daily", "Journée"),
          t("All active", "En cours"),
          t("Closeout", "À vérifier"),
          t("Reviewed", "Vérifiées"),
          t("Attention", "Alertes"),
          t("Follow-ups", "Suivis"),
          t("This week", "Cette semaine"),
        ].map((label, i) => (
          <button key={i} aria-pressed={view === i} onClick={() => show(i)}>
            {label} · {groups[i].length}
          </button>
        ))}
      </div>
      {view === 0 && (
        <div className="v-date">
          <button
            aria-label={t("Previous day", "Jour précédent")}
            onClick={() => move(-1)}
          >
            <ChevronLeft />
          </button>
          <input
            aria-label={t("Date", "Date")}
            type="date"
            value={day}
            onChange={e => {
              if (/^\d{4}-\d\d-\d\d$/.test(e.target.value))
                setDay(e.target.value);
            }}
          />
          <button
            aria-label={t("Next day", "Jour suivant")}
            onClick={() => move(1)}
          >
            <ChevronRight />
          </button>
        </div>
      )}
      <input
        type="search"
        aria-label={t("Search visits", "Rechercher une visite")}
        placeholder={t(
          "Customer, city, service or staff",
          "Client, ville, service ou équipe"
        )}
        value={query}
        onChange={e => search(e.target.value)}
      />
      <span role="status">
        {busy
          ? t("Updating…", "Mise à jour…")
          : !list.length && !error
            ? t("No matching visits.", "Aucune visite correspondante.")
            : ""}
      </span>
      <div className="v-list">
        {list.map(r => {
          const tasks = done(r) ? after : before;
          return (
            <article key={r.id}>
              <strong>
                {r.wall
                  ? r.wall.replace("T", " ") +
                    " · " +
                    r.zone.replace("America/", "").replaceAll("_", " ")
                  : t("Time missing", "Heure manquante")}
              </strong>
              <h2>{r.name}</h2>
              <p>
                {r.service.replaceAll("-", " ")} ·{" "}
                {r.remote ? t("Remote", "À distance") : r.city}
              </p>
              <p>
                {done(r)
                  ? t("Completed", "Terminée")
                  : r.status === "CONFIRMED"
                    ? t("Confirmed", "Confirmée")
                    : t("In progress", "En cours")}{" "}
                · {r.staff || t("Check assignment", "Affectation à vérifier")}
              </p>
              {!!warnings.get(r.id)?.length && (
                <p className="v-risk">
                  {warnings
                    .get(r.id)
                    ?.map(k => risks[k])
                    .join(" · ")}
                </p>
              )}
              {reasons.map(reason => {
                const task = r.followups[reason];
                if (done(r) && reason !== "return" && !task) return null;
                const today = local(now, r.zone).slice(0, 10);
                return (
                  <details
                    className="v-task"
                    key={reason + JSON.stringify(task)}
                  >
                    <summary>
                      {task ? "● " : "+ "}
                      {labels[reason]}
                      {task && " · " + task.owner + " · " + task.due}
                    </summary>
                    <form
                      onSubmit={e => {
                        e.preventDefault();
                        const data = new FormData(e.currentTarget);
                        void mark(r, {
                          reason,
                          task: {
                            owner: data.get("owner") as "CEO" | "CTO",
                            due: String(data.get("due")),
                            detail: String(data.get("detail")),
                          },
                        });
                      }}
                    >
                      <label>
                        {t("Responsible", "Responsable")}
                        <select
                          name="owner"
                          defaultValue={task?.owner || ""}
                          required
                        >
                          <option value="">{t("Choose", "Choisir")}</option>
                          <option>CEO</option>
                          <option>CTO</option>
                        </select>
                      </label>
                      <label>
                        {t("Follow up by", "Échéance")}
                        <input
                          name="due"
                          type="date"
                          required
                          min={task && task.due < today ? task.due : today}
                          defaultValue={task?.due || today}
                        />
                      </label>
                      <label>
                        {t(
                          "Next action · no sensitive data",
                          "Action · aucune donnée sensible"
                        )}
                        <input
                          name="detail"
                          maxLength={160}
                          pattern=".*\S.*"
                          required
                          defaultValue={task?.detail}
                        />
                      </label>
                      <button disabled={busy || error}>
                        {t("Save follow-up", "Enregistrer le suivi")}
                      </button>
                      {task && (
                        <button
                          type="button"
                          disabled={busy || error}
                          onClick={() => mark(r, { reason, task: null })}
                        >
                          {t("Mark resolved", "Marquer comme résolu")}
                        </button>
                      )}
                    </form>
                  </details>
                );
              })}
              <h3>
                {done(r)
                  ? t("Closeout", "Clôture")
                  : t("Handoff", "Préparation")}{" "}
                · {tasks.filter(([k]) => r.checks[k]).length}/3
              </h3>
              {!done(r) && (r.followups.parts || r.followups.access) && (
                <small>
                  {t(
                    "Resolve open issues before marking the corresponding checks.",
                    "Résolvez les problèmes avant de cocher les cases correspondantes."
                  )}
                </small>
              )}
              {tasks.map(([key, label]) => (
                <label key={key}>
                  <input
                    type="checkbox"
                    disabled={
                      busy ||
                      error ||
                      !!(
                        (key === "materials" && r.followups.parts) ||
                        (key === "access" && r.followups.access)
                      )
                    }
                    checked={!!r.checks[key]}
                    onChange={e =>
                      mark(r, { step: key, checked: e.target.checked })
                    }
                  />
                  {label}
                </label>
              ))}
              {done(r) && !r.invoices.length && (
                <a href="/admin/commercial#invoices">
                  {t(
                    "No linked invoice · Review billing",
                    "Aucune facture liée · Vérifier"
                  )}
                </a>
              )}
              {r.invoices.map(i => (
                <a
                  key={i.id}
                  href={"/admin/commercial#invoice/" + encodeURIComponent(i.id)}
                >
                  {t("Invoice", "Facture")} · {i.status.replaceAll("_", " ")}
                </a>
              ))}
              <a href={"/admin?tab=jobs&booking=" + encodeURIComponent(r.id)}>
                {t("Open booking", "Voir la réservation")} →
              </a>
            </article>
          );
        })}
      </div>
    </section>
  );
}
