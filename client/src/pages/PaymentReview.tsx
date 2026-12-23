import { useState, useEffect } from "react";
import axios from "axios";
import { RefreshCw } from "lucide-react";
import { useDesignLanguage } from "@/components/language";
import "./visits.css";
import "./payment-review.css";
type Row = {
  id: string;
  number: string;
  customerName: string;
  status: string;
  totalCents: number;
  paidCents: number;
  net: number;
  pending: number;
  refunds: number;
  hasRefund: boolean;
  flags: string[];
  deposit: null | {
    amountCents: number;
    remaining: number;
    dueOn: string;
    late: boolean;
  };
  notices: {
    kind: string;
    state: string;
    createdAt: string;
    nextAt: string;
    attempts: number;
  }[];
};
export default function PaymentReview() {
  const { language, local: t, setLanguage } = useDesignLanguage();
  const [data, set] = useState<{ rows: Row[]; today: string }>(),
    [busy, lock] = useState(true),
    [error, fail] = useState(false),
    [tab, show] = useState(0),
    [q, search] = useState(""),
    [limit, more] = useState(10);
  async function load() {
    lock(true);
    fail(false);
    try {
      set(
        (await axios.get("/api/admin/payment-review", { timeout: 15000 })).data
      );
    } catch {
      fail(true);
      set(undefined);
    } finally {
      lock(false);
    }
  }
  useEffect(() => {
    void load();
  }, []);
  const money = (n: number) =>
    new Intl.NumberFormat(language + "-CA", {
      style: "currency",
      currency: "CAD",
    }).format(n / 100);
  const date = (s: string) =>
    new Date(s).toLocaleString(language + "-CA", {
      timeZone: "UTC",
      dateStyle: "medium",
      timeStyle: "short",
    }) + " UTC";
  const text: Record<string, string> = {
    ledger: t(
      "Payment entries differ from paid total",
      "Écart entre paiements et total payé"
    ),
    status: t(
      "Check invoice status and amount",
      "Vérifier le statut et le montant"
    ),
    checkout: t(
      "Check pending payment sessions",
      "Vérifier les séances de paiement"
    ),
    terms: t("Check deposit terms", "Vérifier les modalités de l’acompte"),
    queued: t("Queued", "En attente"),
    accepted: t("Provider accepted", "Accepté par le fournisseur"),
    failed: t("Failed", "Échec"),
    skipped: t("Skipped", "Non envoyé"),
    Receipt: t("Receipt", "Reçu"),
    Invoice: t("Invoice", "Facture"),
    Deposit: t("Deposit", "Acompte"),
    Overdue: t("Overdue", "En retard"),
    PAID: t("Paid", "Payée"),
    ISSUED: t("Issued", "Émise"),
    PARTIALLY_PAID: t("Partly paid", "Paiement partiel"),
  };
  const normalize = (s: string) =>
    s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
  const rows = (data?.rows || []).filter(r =>
    normalize(r.customerName + " " + r.number).includes(normalize(q))
  );
  const deposits = rows
    .filter(r => r.deposit)
    .sort(
      (a, b) =>
        Number(!!b.deposit?.remaining) - Number(!!a.deposit?.remaining) ||
        a.deposit!.dueOn.localeCompare(b.deposit!.dueOn)
    );
  const groups = [
    rows,
    deposits,
    rows.filter(r => r.flags.length),
    rows.filter(r => r.hasRefund),
    rows.filter(r => r.pending),
    rows.filter(r =>
      r.notices.some(n => n.state === "failed" || n.state === "skipped")
    ),
  ];
  const labels = [
    t("Invoices", "Factures"),
    t("Deposits", "Acomptes"),
    t("Discrepancies", "Écarts"),
    t("Refunds", "Remboursements"),
    t("Pending checkouts", "Paiements en attente"),
    t("Unsent emails", "Courriels non envoyés"),
  ];
  return (
    <section className="visits pay-review">
      <a
        className="inline-flex min-h-11 items-center font-semibold underline"
        href="/admin?tab=recovery&settings=1"
      >
        {t("Payment settings", "Paramètres de paiement")} →
      </a>
      <div className="v-head">
        <h1>{t("Payment review", "Suivi des paiements")}</h1>
        <button onClick={() => setLanguage(language === "en" ? "fr" : "en")}>
          {t("FR", "EN")}
        </button>
        <button
          aria-label={t("Refresh", "Actualiser")}
          disabled={busy}
          onClick={load}
        >
          <RefreshCw size={18} />
        </button>
      </div>
      <p>
        {t(
          "Issued CAD invoices and recorded transactions. Provider acceptance does not confirm inbox delivery.",
          "Factures émises en CAD et opérations enregistrées. L’acceptation par le fournisseur ne confirme pas la réception."
        )}
      </p>
      <input
        type="search"
        aria-label={t("Search", "Recherche")}
        placeholder={t(
          "Customer or invoice number",
          "Client ou numéro de facture"
        )}
        value={q}
        onChange={e => {
          search(e.target.value);
          more(10);
        }}
      />
      {error ? (
        <p role="alert">
          {t(
            "Could not load payments. Refresh to retry.",
            "Chargement impossible. Actualisez la page."
          )}
        </p>
      ) : busy ? (
        <p role="status">{t("Loading…", "Chargement…")}</p>
      ) : (
        <>
          <div className="pay-summary">
            <span>
              {t("Uncovered deposits", "Acomptes restants")}
              <b>
                {money(deposits.reduce((n, r) => n + r.deposit!.remaining, 0))}
              </b>
            </span>
            <span>
              {t("Past due", "En retard")}
              <b>
                {money(
                  deposits.reduce(
                    (n, r) => n + (r.deposit!.late ? r.deposit!.remaining : 0),
                    0
                  )
                )}
              </b>
            </span>
          </div>
          <small>
            {t(
              "Deposits count toward invoice balances. Dates use UTC.",
              "Les acomptes font partie du solde des factures. Dates en UTC."
            )}{" "}
            · {data?.today}
          </small>
          <div className="v-tabs">
            {labels.map((label, i) => (
              <button
                key={i}
                aria-pressed={tab === i}
                onClick={() => {
                  show(i);
                  more(10);
                }}
              >
                {label} · {groups[i].length}
              </button>
            ))}
          </div>
          {!groups[tab].length && (
            <p role="status">
              {t("No matching invoices.", "Aucune facture correspondante.")}
            </p>
          )}
          <div className="v-list">
            {groups[tab].slice(0, limit).map(r => (
              <article key={r.id}>
                <strong>
                  {r.number} · {text[r.status]}
                </strong>
                <h2>{r.customerName}</h2>
                <p>
                  {t("Paid", "Payé")} {money(r.paidCents)} /{" "}
                  {money(r.totalCents)}
                </p>
                {r.deposit && (
                  <p className={r.deposit.late ? "v-risk" : ""}>
                    {text.Deposit} {money(r.deposit.amountCents)} ·{" "}
                    {r.deposit.dueOn}
                    <br />
                    {t("Remaining deposit", "Acompte restant")}{" "}
                    {money(r.deposit.remaining)}
                  </p>
                )}
                {r.flags.map(k => (
                  <p key={k} className="v-risk">
                    {text[k]}
                  </p>
                ))}
                {!!r.pending && (
                  <p>
                    {labels[4]} · {r.pending}
                  </p>
                )}
                <p>
                  {t("Net entries", "Écritures nettes")} {money(r.net)} ·{" "}
                  {t("Credits", "Crédits")} {money(r.refunds)}
                </p>
                <details open={tab === 5}>
                  <summary>
                    {t("Billing emails", "Courriels de facturation")} ·{" "}
                    {r.notices.length}
                  </summary>
                  {r.notices.map((n, i) => (
                    <div key={i}>
                      <b>
                        {text[n.kind] || n.kind} · {text[n.state] || n.state}
                      </b>
                      <br />
                      {t("Queued", "Créé")} {date(n.createdAt)} ·{" "}
                      {t("Attempts", "Tentatives")} {n.attempts}
                      {n.state === "queued" && (
                        <p>
                          {t("Next attempt", "Prochain essai")} ·{" "}
                          {date(n.nextAt)}
                        </p>
                      )}
                    </div>
                  ))}
                </details>
                <a
                  href={"/admin/commercial#invoice/" + encodeURIComponent(r.id)}
                >
                  {t("Review invoice", "Voir la facture")} →
                </a>
              </article>
            ))}
          </div>
          {groups[tab].length > limit && (
            <button onClick={() => more(limit + 10)}>
              {t("Show more", "Afficher plus")}
            </button>
          )}
        </>
      )}
    </section>
  );
}
