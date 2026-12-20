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
  invoices: { id: string; status: string }[];
};
const path = "/api/admin/visits";
export default function Visits() {
  const { language, local: t, setLanguage } = useDesignLanguage();
  const [rows, setRows] = useState<Row[]>([]),
    [busy, setBusy] = useState(true),
    [error, setError] = useState(false),
    [query, search] = useState(""),
    [view, show] = useState(0);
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
  async function mark(row: Row, step: string, checked: boolean) {
    setBusy(true);
    try {
      const { data } = await axios.post<Row>(
        path,
        { id: row.id, version: row.version, step, checked },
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
  const closed = (r: Row) => after.every(([key]) => r.checks[key]);
  const groups = [
    rows.filter(r => !done(r) && r.wall?.startsWith(day)),
    rows.filter(r => !done(r)),
    rows.filter(r => done(r) && !closed(r)),
    rows.filter(r => done(r) && closed(r)),
  ];
  const list = groups[view]
    .filter(r =>
      [r.name, r.service, r.city, r.staff]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase())
    )
    .sort(
      (a, b) =>
        (view >= 2 ? -1 : 1) * (a.wall || "").localeCompare(b.wall || "")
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
              <h3>
                {done(r)
                  ? t("Closeout", "Clôture")
                  : t("Handoff", "Préparation")}{" "}
                · {tasks.filter(([k]) => r.checks[k]).length}/3
              </h3>
              {tasks.map(([key, label]) => (
                <label key={key}>
                  <input
                    type="checkbox"
                    disabled={busy || error}
                    checked={!!r.checks[key]}
                    onChange={e => mark(r, key, e.target.checked)}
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
