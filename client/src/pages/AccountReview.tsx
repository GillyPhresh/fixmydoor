import { useState, useEffect } from "react";
import axios from "axios";
import { useDesignLanguage } from "@/components/language";
import "./visits.css";
import "./account-review.css";

type Account = {
  id: string;
  name: string;
  category: string;
  bands: number[];
  cities: string[];
  numbers: string[];
  active: number;
};
type Guest = {
  id: string;
  name: string;
  city: string;
  status: string;
  repairType: string;
};
type Entry = {
  kind: string;
  date: string;
  id: string;
  status?: string;
  title?: string;
  cents?: number;
  currency?: string;
  due?: string;
  balance?: number;
  band?: number;
};
type Directory = { accounts: Account[]; unlinked: Guest[]; asOf: string };
const root = "/api/admin/account-review";
const normal = (s: string) =>
  s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
const sum = (ns: number[]) => ns.reduce((a, b) => a + b, 0);
const commercial = "/admin/commercial#";
export default function AccountReview() {
  const { language, local: t, setLanguage } = useDesignLanguage();
  const [data, set] = useState<Directory>(),
    [id, select] = useState(""),
    [events, load] = useState<Entry[]>(),
    [query, search] = useState(""),
    [band, filter] = useState(-1),
    [limit, more] = useState(12),
    [error, fail] = useState(false),
    [rev, refresh] = useState(0),
    [open, onlyOpen] = useState(false);
  const labels = [
    t("Current", "À échoir"),
    t("1–30 days", "1–30 jours"),
    t("31–60 days", "31–60 jours"),
    t("61+ days", "61 jours et plus"),
  ];
  const names: Record<string, string> = {
    booking: t("Request", "Demande"),
    invoice: t("Invoice", "Facture"),
    quote: t("Quote", "Devis"),
    payment: t("Payment", "Paiement"),
  };
  const money = (v: number, currency = "CAD") =>
    new Intl.NumberFormat(language + "-CA", {
      style: "currency",
      currency,
    }).format(v / 100);
  useEffect(() => {
    const ctrl = new AbortController();
    const options = { signal: ctrl.signal, timeout: 15000 };
    fail(false);
    load(undefined);
    onlyOpen(false);
    if (id)
      axios
        .get(root + "/" + encodeURIComponent(id), options)
        .then(r => {
          if (!ctrl.signal.aborted) load(r.data.events);
        })
        .catch(() => {
          if (!ctrl.signal.aborted) fail(true);
        });
    else {
      set(undefined);
      axios
        .get(root, options)
        .then(r => {
          if (!ctrl.signal.aborted) set(r.data);
        })
        .catch(() => {
          if (!ctrl.signal.aborted) fail(true);
        });
    }
    return () => ctrl.abort();
  }, [id, rev]);
  function go(value: string) {
    select(value);
    window.scrollTo(0, 0);
  }
  const match = normal(query);
  const accounts = (data?.accounts || [])
    .filter(a =>
      normal([a.name, ...a.cities, ...a.numbers].join(" ")).includes(match)
    )
    .sort((a, b) => sum(b.bands.slice(1)) - sum(a.bands.slice(1)));
  const shown = accounts.filter(a => band < 0 || a.bands[band] > 0);
  const guests = (data?.unlinked || []).filter(b =>
    normal([b.name, b.city, b.repairType].join(" ")).includes(match)
  );
  const current = data?.accounts.find(a => a.id === id);
  const items = events?.filter(e => !open || e.balance);
  const choose = (n: number) => {
    filter(n);
    more(12);
  };
  return (
    <section className="visits account-review">
      <div className="v-head">
        <h1>{t("Account review", "Dossiers clients")}</h1>
        <button onClick={() => setLanguage(language === "en" ? "fr" : "en")}>
          {t("FR", "EN")}
        </button>
        <button onClick={() => refresh(rev + 1)}>
          {t("Refresh", "Actualiser")}
        </button>
      </div>
      {id && (
        <button onClick={() => go("")}>
          ← {t("Back to accounts", "Retour aux dossiers")}
        </button>
      )}
      {error ? (
        <div role="alert">
          {t(
            "Could not load records. Refresh to retry.",
            "Impossible de charger les dossiers. Actualisez la page."
          )}
        </div>
      ) : !data || (id && !events) ? (
        <p role="status">{t("Loading…", "Chargement…")}</p>
      ) : current ? (
        <>
          <h2>{current.name}</h2>
          <div className="v-tabs">
            <a href={commercial + "customer/" + encodeURIComponent(id)}>
              {t("Customer profile", "Profil client")} →
            </a>
            <a href={commercial + "newQuote/" + encodeURIComponent(id)}>
              {t("New quote", "Nouveau devis")} →
            </a>
          </div>
          <p>
            {t(
              "Creation dates in Toronto time · Current statuses",
              "Dates de création à Toronto · États actuels"
            )}
          </p>
          <label>
            <input
              type="checkbox"
              checked={open}
              onChange={e => onlyOpen(e.target.checked)}
            />
            {t(
              "Only unpaid CAD invoices",
              "Factures impayées en CAD seulement"
            )}
          </label>
          {!items?.length && (
            <p>
              {t("No matching activity.", "Aucune activité correspondante.")}
            </p>
          )}
          {items?.map((e, i) => (
            <article key={i}>
              <strong>
                {new Date(e.date).toLocaleDateString(language + "-CA", {
                  timeZone: "America/Toronto",
                })}{" "}
                · {names[e.kind]}
              </strong>
              <h2>
                {e.title} {e.cents != null && money(e.cents, e.currency)}
              </h2>
              {e.status && <p>{e.status.replaceAll("_", " ")}</p>}
              {!!e.balance && (
                <p className="v-risk">
                  {t("Remaining", "Solde")} {money(e.balance)} ·{" "}
                  {t("Due", "Échéance")} {e.due} · {labels[e.band!]}
                </p>
              )}
              <a
                href={
                  commercial +
                  (e.kind === "payment" ? "invoice" : e.kind) +
                  "/" +
                  encodeURIComponent(e.id)
                }
              >
                {t("Open record", "Consulter")} →
              </a>
            </article>
          ))}
        </>
      ) : (
        <>
          <input
            type="search"
            aria-label={t("Search", "Recherche")}
            placeholder={t(
              "Name, city or invoice number",
              "Nom, ville ou numéro de facture"
            )}
            value={query}
            onChange={e => {
              search(e.target.value);
              more(12);
            }}
          />
          <p>
            {t(
              "Outstanding CAD by days overdue · Toronto",
              "Soldes en CAD par jours de retard · Toronto"
            )}{" "}
            · {data.asOf}
          </p>
          <div className="v-tabs">
            {labels.map((label, i) => (
              <button
                key={i}
                aria-pressed={band === i}
                onClick={() => choose(band === i ? -1 : i)}
              >
                {label}
                <b>{money(sum(accounts.map(a => a.bands[i])))}</b>
              </button>
            ))}
          </div>
          <div className="v-tabs">
            <button aria-pressed={band === -1} onClick={() => choose(-1)}>
              {t("Accounts", "Clients")} · {accounts.length}
            </button>
            <button aria-pressed={band === 4} onClick={() => choose(4)}>
              {t("Unlinked", "Non liées")} · {guests.length}
            </button>
          </div>
          {band === 4 && (
            <p>
              {t(
                "Active requests without a customer record. Verify identity before linking.",
                "Demandes actives sans dossier client. Vérifiez l’identité avant de les associer."
              )}
            </p>
          )}
          {!(band === 4 ? guests : shown).length && (
            <p>{t("No matches.", "Aucun résultat.")}</p>
          )}
          <div className="v-list">
            {band === 4
              ? guests.slice(0, limit).map(b => (
                  <article key={b.id}>
                    <h2>{b.name}</h2>
                    <p>
                      {b.repairType} · {b.city} · {b.status}
                    </p>
                    <a
                      href={commercial + "booking/" + encodeURIComponent(b.id)}
                    >
                      {t("Review request", "Voir la demande")} →
                    </a>
                  </article>
                ))
              : shown.slice(0, limit).map(a => (
                  <article key={a.id}>
                    <h2>{a.name}</h2>
                    <p>
                      {a.category} · {a.cities.join(", ")}
                    </p>
                    <p>
                      {a.active} {t("active requests", "demandes actives")}
                    </p>
                    <strong>
                      {t("Outstanding", "Solde")} {money(sum(a.bands))}
                    </strong>
                    {sum(a.bands.slice(1)) > 0 && (
                      <p className="v-risk">
                        {t("Overdue", "En retard")}{" "}
                        {money(sum(a.bands.slice(1)))}
                      </p>
                    )}
                    <button onClick={() => go(a.id)}>
                      {t("View timeline", "Voir l’historique")} →
                    </button>
                  </article>
                ))}
          </div>
          {(band === 4 ? guests : shown).length > limit && (
            <button onClick={() => more(limit + 12)}>
              {t("Show more", "Afficher plus")}
            </button>
          )}
        </>
      )}
    </section>
  );
}
