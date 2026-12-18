import InstallApp from "../components/InstallApp";
import {Shift} from "./FieldKit";
import { useState } from "react";
import type { Dashboard } from "./Portal";
import { provinces } from "../../../shared/regions";
import "./visit-tools.css";

export function AddressForm({
  fr,
  busy,
  save,
}: {
  fr: boolean;
  busy: boolean;
  save: (data: Record<string, string>) => void;
}) {
  return (
    <details className="visit-tools">
      <summary>＋ {fr ? "Ajouter une adresse" : "Add a saved address"}</summary>
      <form
        className="portal-form"
        onSubmit={e => {
          e.preventDefault();
          save(
            Object.fromEntries(new FormData(e.currentTarget)) as Record<
              string,
              string
            >
          );
        }}
      >
        <label>
          {fr ? "Nom du lieu" : "Property name"}
          <input required name="label" minLength={2} maxLength={80} />
        </label>
        <label>
          {fr ? "Adresse et unité" : "Street address and unit"}
          <input
            required
            autoComplete="street-address"
            name="address"
            minLength={3}
            maxLength={180}
          />
        </label>
        <label>
          {fr ? "Ville" : "City"}
          <input
            required
            autoComplete="address-level2"
            name="city"
            minLength={2}
            maxLength={100}
          />
        </label>
        <label>
          {fr ? "Province ou territoire" : "Province or territory"}
          <select
            required
            autoComplete="address-level1"
            name="province"
            defaultValue=""
          >
            <option value="">—</option>
            {provinces.map(p => (
              <option key={p}>{p}</option>
            ))}
          </select>
        </label>
        <label>
          {fr ? "Code postal" : "Postal code"}
          <input
            required
            name="postalCode"
            autoComplete="postal-code"
            placeholder="M5V 2T6"
            pattern="[a-zA-Z][0-9][a-zA-Z] ?[0-9][a-zA-Z][0-9]"
          />
        </label>
        <button className="fd-hot" disabled={busy}>
          {fr ? "Enregistrer" : "Save address"}
        </button>
      </form>
    </details>
  );
}

export function QuotePrint({
  quote: q,
  fr,
}: {
  quote: NonNullable<Dashboard["quotations"]>[number];
  fr: boolean;
}) {
  const [blocked, setBlocked] = useState(false);
  function print() {
    const w = window.open("", "_blank");
    setBlocked(!w);
    if (!w) return;
    w.opener = null;
    const d = w.document;
    d.title = "FixMyDoor · " + q.description;
    d.documentElement.lang = fr ? "fr" : "en";
    d.body.style.cssText =
      "font:16px/1.6 system-ui;color:#49240e;margin:6%;overflow-wrap:anywhere";
    const money = (c: number) =>
      new Intl.NumberFormat(fr ? "fr-CA" : "en-CA", {
        style: "currency",
        currency: q.currency,
      }).format(c / 100);
    function add(tag: string, text: string) {
      const el = d.createElement(tag);
      el.textContent = text;
      d.body.append(el);
    }
    add("h1", "FixMyDoor Services");
    add("h2", (fr ? "Devis" : "Quotation") + " · " + q.description);
    add("p", q.id + " · v" + q.version + " · " + q.status);
    add("p", (fr ? "Valable jusqu’au " : "Valid through ") + q.expiresOn);
    for (const l of q.lines)
      add("p", l.description + " · " + l.quantity + " × " + money(l.unitCents));
    add("hr", "");
    add("p", (fr ? "Sous-total " : "Subtotal ") + money(q.subtotalCents));
    add("p", q.taxLabel + " " + money(q.taxCents));
    add("h2", "Total (" + q.currency + ") " + money(q.totalCents));
    w.print();
  }
  return (
    <>
      <button className="fd-outline" type="button" onClick={print}>
        {fr ? "Imprimer ou enregistrer en PDF" : "Print or save PDF"}
      </button>
      {blocked && (
        <p role="alert">
          {fr
            ? "Autorisez les fenêtres contextuelles."
            : "Allow pop-ups to print."}
        </p>
      )}
    </>
  );
}

const localDay = (date: Date) =>
  new Intl.DateTimeFormat("sv-SE", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
export function TechnicianDay({
  data,
  fr,
  busy,
  save,
}: {
  data: Dashboard;
  fr: boolean;
  busy: boolean;
  save: (v: { start: string; end: string; block: boolean }) => void;
}) {
  const [day, choose] = useState(localDay(new Date()));
  const jobs = (data.jobs ?? [])
    .filter(j => j.startsAt && !["CANCELLED", "COMPLETED"].includes(j.status))
    .sort((a, b) => Date.parse(a.startsAt!) - Date.parse(b.startsAt!));
  const visits = jobs.filter(
    j => !day || localDay(new Date(j.startsAt!)) === day
  );
  const today = new Date(),
    limit = new Date();
  limit.setDate(today.getDate() + 30);
  const expiry = data.documents?.filter(
    d =>
      d.expiresOn &&
      d.expiresOn.slice(0, 10) <= localDay(limit) &&
      d.status !== "REJECTED"
  );
  return (
    <section className="visit-tools">
      <h3>{fr ? "Mon calendrier" : "My schedule"}</h3><InstallApp fr={fr}/><Shift jobs={jobs} fr={fr} day={day} choose={choose}/>
      {data.rating && (
        <strong>
          ★ {data.rating.average.toFixed(1)} / 5 · {data.rating.count}{" "}
          {fr ? "avis" : "reviews"}
        </strong>
      )}
      {expiry?.map(d => (
        <a className="expiry" key={d.id} href="#portal-documents">
          {d.kind} ·{" "}
          {d.expiresOn!.slice(0, 10) < localDay(today)
            ? fr
              ? "Expiré"
              : "Expired"
            : fr
              ? "Expire bientôt"
              : "Expires soon"}{" "}
          · {d.expiresOn!.slice(0, 10)} →
        </a>
      ))}
      <label>
        {fr ? "Visites · heure locale de l’appareil" : "Visits · device time"}
        <input type="date" value={day} onChange={e => choose(e.target.value)} />
      </label>
      <div>
        <button type="button" onClick={() => choose(localDay(new Date()))}>
          {fr ? "Aujourd’hui" : "Today"}
        </button>{" "}
        <button type="button" onClick={() => choose("")}>
          {fr ? "Toutes" : "All dates"} ({jobs.length})
        </button>
      </div>
      {data.profile?.status === "APPROVED" && (
        <>
          {day &&
            day >= localDay(today) &&
            !visits.length &&
            !data.daysOff?.some(r => localDay(new Date(r.start)) === day) && (
              <button
                disabled={busy}
                type="button"
                onClick={() => {
                  const start = new Date(day + "T00:00:00"),
                    end = new Date(start);
                  end.setDate(start.getDate() + 1);
                  save({
                    start: start.toISOString(),
                    end: end.toISOString(),
                    block: true,
                  });
                }}
              >
                {fr ? "Bloquer cette journée" : "Block this day"}
              </button>
            )}
          {data.daysOff?.map(({ start, end }) => (
            <button
              disabled={busy}
              type="button"
              key={start}
              onClick={() => save({ start, end, block: false })}
            >
              {localDay(new Date(start))} · {fr ? "Débloquer" : "Unblock"}
            </button>
          ))}
        </>
      )}
      {!visits.length && (
        <p>{fr ? "Aucune visite prévue." : "No scheduled visits."}</p>
      )}
      {visits.map(j => (
        <a key={j.id} href={"#visit-" + j.id}>
          <strong>{j.category} →</strong>
          <br />
          {new Date(j.startsAt!).toLocaleString(fr ? "fr-CA" : "en-CA", {
            dateStyle: "medium",
            timeStyle: "short",
          })}{" "}
          · {j.status}
        </a>
      ))}
    </section>
  );
}
