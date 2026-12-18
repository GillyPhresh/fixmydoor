import { useState } from "react";
import { CalendarDays, Navigation, Check } from "lucide-react";
import "./visit.css";

type VisitData = {
  status: string;
  startsAt?: string | Date | null;
  endsAt?: string | Date | null;
  reference?: string | null;
  category: string;
  id: string;
};
const steps = [
  ["ASSIGNED", "Assigned", "Attribuée"],
  ["SCHEDULED", "Scheduled", "Planifiée"],
  ["EN_ROUTE", "En route", "En route"],
  ["ON_SITE", "Arrived", "Sur place"],
  ["IN_PROGRESS", "Working", "Travaux"],
  ["COMPLETION_SUBMITTED", "Review", "Examen"],
  ["COMPLETED", "Complete", "Terminée"],
];
function time(d: string | Date) {
  return new Date(d).toISOString().replace(/[-:]/g, "").slice(0, 15) + "Z";
}
export function Visit({
  job,
  fr,
  address,
}: {
  job: VisitData;
  fr: boolean;
  address?: string;
}) {
  const pos = steps.findIndex(
    ([s]) =>
      s === (job.status === "REVIEW" ? "COMPLETION_SUBMITTED" : job.status)
  );
  if (pos < 0) return null;
  const calendar =
    pos === 1 &&
    job.startsAt &&
    job.endsAt &&
    new Date(job.endsAt).getTime() > Date.now()
      ? [
          "BEGIN:VCALENDAR",
          "VERSION:2.0",
          "PRODID:-//FixMyDoor//Visit//EN",
          "BEGIN:VEVENT",
          "UID:" + encodeURIComponent(job.id) + "@fixmydoor.ca",
          "DTSTAMP:" + time(new Date()),
          "DTSTART:" + time(job.startsAt),
          "DTEND:" + time(job.endsAt),
          "SUMMARY:FixMyDoor Services",
          "END:VEVENT",
          "END:VCALENDAR",
          "",
        ].join("\r\n")
      : null;
  return (
    <div className="visit">
      <ol>
        {steps.map(([s, en, f], i) => (
          <li
            key={s}
            className={i <= pos ? "reached" : ""}
            aria-current={i === pos ? "step" : undefined}
          >
            <b>{i < pos ? <Check size={14} /> : i + 1}</b>
            {fr ? f : en}
          </li>
        ))}
      </ol>
      <div>
        {calendar && (
          <a
            download="FixMyDoor.ics"
            href={
              "data:text/calendar;charset=utf-8," + encodeURIComponent(calendar)
            }
          >
            <CalendarDays size={17} />
            {fr ? "Ajouter au calendrier" : "Add to calendar"}
          </a>
        )}
        {address && pos >= 1 && pos <= 4 && (
          <a
            target="_blank"
            rel="noreferrer"
            href={
              "https://www.google.com/maps/dir/?api=1&destination=" +
              encodeURIComponent(address)
            }
          >
            <Navigation size={17} />
            {fr ? "Itinéraire" : "Directions"}
          </a>
        )}
      </div>
    </div>
  );
}

type Row = VisitData & {
  technicianId: string | null;
  city: string;
  province: string;
  description: string;
};
export function DispatchBoard({
  jobs,
  select,
  t,
}: {
  jobs: Row[];
  select: (id: string) => void;
  t: (en: string, fr: string) => string;
}) {
  const [day, setDay] = useState(""),
    [q, search] = useState("");
  const [range, setRange] = useState("day");
  function matches(value: Date | string | null | undefined) {
    if (!day) return true;
    if (!value) return false;
    const when = new Date(value).toLocaleDateString("sv-SE");
    if (range === "month") return when.slice(0, 7) === day.slice(0, 7);
    if (range === "week")
      return when >= day && Date.parse(when) < Date.parse(day) + 7 * 86400000;
    return when === day;
  }
  const results = jobs
    .filter(
      j =>
        matches(j.startsAt) &&
        [j.reference, j.description, j.city, j.province, j.category]
          .join(" ")
          .toLowerCase()
          .includes(q.toLowerCase().trim())
    )
    .sort(
      (a, b) =>
        Number(["COMPLETED", "CANCELLED"].includes(a.status)) -
          Number(["COMPLETED", "CANCELLED"].includes(b.status)) ||
        (a.startsAt ? +new Date(a.startsAt) : Infinity) -
          (b.startsAt ? +new Date(b.startsAt) : Infinity)
    );
  return (
    <section className="dispatch-list">
      <label>
        {t("Find a job", "Rechercher une intervention")}
        <input
          type="search"
          value={q}
          onChange={e => search(e.target.value)}
          placeholder={t(
            "City, service or reference",
            "Ville, service ou référence"
          )}
        />
      </label>
      <label>
        {t("Visit date · local time", "Date de visite · heure locale")}
        <input type="date" value={day} onChange={e => setDay(e.target.value)} />
      </label>
      <label>
        {t("Schedule range", "Période")}
        <select
          value={range}
          onChange={e => {
            setRange(e.target.value);
            if (!day) setDay(new Date().toLocaleDateString("sv-SE"));
          }}
        >
          <option value="day">{t("Day", "Jour")}</option>
          <option value="week">
            {t("7 days from date", "7 jours à partir de la date")}
          </option>
          <option value="month">{t("Calendar month", "Mois civil")}</option>
        </select>
      </label>
      <strong aria-live="polite">
        {results.length}{" "}
        {results.length === 1
          ? t("job", "intervention")
          : t("jobs", "interventions")}
      </strong>
      {(q || day) && (
        <button
          type="button"
          onClick={() => {
            search("");
            setDay("");
          }}
        >
          {t("Clear search and date", "Effacer la recherche et la date")}
        </button>
      )}
      {results.map(j => (
        <button
          type="button"
          className="visit-row"
          key={j.id}
          onClick={() => {
            select(j.id);
            requestAnimationFrame(() =>
              document.getElementById("dispatch-detail")?.focus()
            );
          }}
        >
          <strong>
            {j.reference || j.category} · {j.city}, {j.province}
          </strong>
          <span>{j.description}</span>
          <small>
            {j.startsAt
              ? new Date(j.startsAt).toLocaleString()
              : t("No appointment", "Sans rendez-vous")}{" "}
            · {j.status.replaceAll("_", " ")}
          </small>
        </button>
      ))}
    </section>
  );
}
