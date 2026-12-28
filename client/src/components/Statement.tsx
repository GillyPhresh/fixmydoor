import { useState, type ReactNode } from "react";
import { dayKey } from "../../../shared/workday";
import "./statement.css";
export type Entry = {
  job: string;
  approvedOn: string | null;
  releaseOn: string | null;
  settledOn: string | null;
  settledBy: string | null;
  review: boolean;
  payoutApproved: boolean;
  reconciled: boolean;
  approved: null | {
    labour: number;
    percent: number;
    fee: number;
    technician: number;
  };
  name?: string;
  invoice?: string;
  completedOn?: string | null;
  cap?: number;
  completionEmailState?: string;
  transferPending?: boolean;
};
export function stage(r: Entry) {
  if (r.transferPending) return "pending";
  if (r.review) return "review";
  if (r.completionEmailState && r.completionEmailState !== "confirmed") return "email";
  if (!r.approved && !r.cap) return "review";
  if (!r.approved) return "split";
  if (!r.approved.technician) return "zero";
  if (r.reconciled) return r.settledBy === "bank" ? "bank" : "stripe";
  return r.payoutApproved ? "ready" : "approval";
}
export function Statement<R extends Entry>({
  rows,
  fr,
  actions,
}: {
  rows: R[];
  fr: boolean;
  actions?: (row: R) => ReactNode;
}) {
  const [query, search] = useState(""),
    [status, filter] = useState("all"),
    [month, choose] = useState("");
  const t = (en: string, f: string) => (fr ? f : en);
  const money = (c: number) =>
    new Intl.NumberFormat(fr ? "fr-CA" : "en-CA", {
      style: "currency",
      currency: "CAD",
    }).format(c / 100);
  const date = (v: string) => dayKey(new Date(v), "America/Toronto");
  const labels = {
    all: t("All stages", "Toutes les étapes"),
    ...(actions ? { split: t("Set commission", "Fixer la commission") } : {}),
    approval: t("Awaiting payout approval", "Versement à autoriser"),
    pending: t("Stripe transfer under review", "Transfert Stripe à vérifier"),
    ready: t("Approved for payout", "Versement autorisé"),
    bank: t("Bank transfer recorded", "Virement bancaire enregistré"),
    stripe: t("Stripe transfer verified", "Transfert Stripe vérifié"),
    zero: t("No payout due", "Aucun versement dû"),
    review: t("Needs review", "À vérifier"),
    email: t("Completion email pending", "Courriel de fin en attente"),
  };
  const selected = rows.filter(
    r =>
      (!month || (r.approvedOn && date(r.approvedOn).startsWith(month))) &&
      [r.job, r.name, r.invoice]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()) &&
      (status === "all" || stage(r) === status)
  );
  const sum = (f: (r: R) => number) =>
    money(selected.reduce((n, r) => n + f(r), 0));
  return (
    <div className="paybook">
      <div className="payfilters">
        <label>
          {t("Search", "Recherche")}
          <input
            type="search"
            value={query}
            onChange={e => search(e.target.value)}
            placeholder={
              actions
                ? t("Name, job or invoice", "Nom, travail ou facture")
                : t("Job reference", "Référence")
            }
          />
        </label>
        <label>
          {t("Status", "Statut")}
          <select value={status} onChange={e => filter(e.target.value)}>
            {Object.entries(labels).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t("Split month · Toronto", "Mois de répartition · Toronto")}
          <input
            type="month"
            value={month}
            onChange={e => choose(e.target.value)}
          />
        </label>
        <button
          type="button"
          onClick={() => {
            choose("");
            filter("all");
            search("");
          }}
        >
          {t("Reset", "Réinitialiser")}
        </button>
      </div>
      <div className="paytotals">
        {[
          [
            t("Technician earnings", "Gains du technicien"),
            sum(r => r.approved?.technician || 0),
          ],
          [t("Commission", "Commission"), sum(r => r.approved?.fee || 0)],
          [
            t("Approved, unsettled", "Autorisés, à régler"),
            sum(r => (stage(r) === "ready" ? r.approved!.technician : 0)),
          ],
          [
            t("Transfers recorded", "Transferts enregistrés"),
            sum(r => (r.reconciled ? r.approved?.technician || 0 : 0)),
          ],
        ].map(([title, value]) => (
          <div key={title}>
            {title}
            <strong>{value}</strong>
          </div>
        ))}
      </div>
      <p role="status">
        {selected.length}{" "}
        {t(
          "jobs · Filtered totals in CAD. Only current approved splits count.",
          "travaux · Totaux filtrés en CAD. Seules les répartitions approuvées et valides sont comptées."
        )}
      </p>
      {!selected.length && (
        <p>{t("No matching earnings.", "Aucun gain correspondant.")}</p>
      )}
      <div className="paygrid">
        {selected.map(r => (
          <article key={r.job} className="payentry">
            <strong>{r.name || r.job}</strong>{" "}
            {actions && (
              <div>
                {r.job} · {r.invoice}
              </div>
            )}
            <span data-step={stage(r)}>{labels[stage(r)]}</span>
            {r.approved && (
              <dl>
                {[
                  [t("Labour", "Main-d’œuvre"), money(r.approved.labour)],
                  [
                    "FixMyDoor · " + r.approved.percent + "%",
                    money(r.approved.fee),
                  ],
                  [t("Technician", "Technicien"), money(r.approved.technician)],
                ].map(([key, value]) => (
                  <div key={key}>
                    <dt>{key}</dt>
                    <dd>{value}</dd>
                  </div>
                ))}
              </dl>
            )}
            {r.approvedOn && (
              <small>
                {t("Split", "Répartition")} · {date(r.approvedOn)}
              </small>
            )}
            {r.releaseOn && (
              <small>
                {t("Authorized", "Autorisé")} · {date(r.releaseOn)}
              </small>
            )}
            {r.settledOn && (
              <small>
                {t("Transfer logged", "Transfert inscrit")} ·{" "}
                {date(r.settledOn)}
              </small>
            )}
            {r.review && (
              <p>
                {t(
                  "Check the invoice and assignment before proceeding.",
                  "Vérifiez la facture et l’affectation avant de continuer."
                )}
              </p>
            )}
            {actions?.(r)}
          </article>
        ))}
      </div>
    </div>
  );
}
