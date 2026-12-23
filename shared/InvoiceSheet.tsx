import React from "react";
import { businessEmail, registration } from "./registration";

type Bill = {
  number: string;
  customerName?: string;
  description: string;
  issuedAt?: string | null;
  dueOn: string;
  status: string;
  lines?: string;
  totalCents: number;
  paidCents: number;
  subtotalCents?: number;
  taxCents?: number;
  taxLabel?: string;
  gstCents?: number;
  qstCents?: number;
  gstRegistration?: string;
  qstRegistration?: string;
};
type Item = { description: string; quantity: number; unitCents: number };
function parse(s?: string): Item[] {
  try {
    const rows = JSON.parse(s || "[]");
    return Array.isArray(rows) &&
      rows.every(
        x =>
          typeof x?.description === "string" &&
          Number.isFinite(x.quantity) &&
          Number.isSafeInteger(x.unitCents) &&
          Number.isSafeInteger(x.quantity * x.unitCents)
      )
      ? rows
      : [];
  } catch {
    return [];
  }
}
export function InvoiceSheet({
  bill: b,
  fr = false,
  customer,
  pay,
}: {
  bill: Bill;
  fr?: boolean;
  customer?: string;
  pay?: string;
}) {
  const t = (en: string, f: string) => (fr ? f : en);
  const locale = fr ? "fr-CA" : "en-CA";
  const formatter = new Intl.NumberFormat(locale, {
    style: "currency",
    currency: "CAD",
  });
  const money = (n: number) => formatter.format(n / 100);
  const day = (s?: string | null) =>
    s && !isNaN(Date.parse(s))
      ? new Intl.DateTimeFormat(locale, {
          day: "numeric",
          month: "short",
          year: "numeric",
          timeZone: s.length === 10 ? "UTC" : "America/Toronto",
        }).format(new Date(s))
      : "—";
  const items = parse(b.lines);
  const due = b.totalCents - b.paidCents;
  const open = ["ISSUED", "PARTIALLY_PAID"].includes(b.status);
  const overdue =
    open &&
    !!b.dueOn &&
    b.dueOn <
      new Intl.DateTimeFormat("en-CA", {
        timeZone: "America/Toronto",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(new Date());
  const tag =
    b.status === "DRAFT"
      ? t("Draft", "Brouillon")
      : b.status === "VOIDED"
        ? t("Void", "Annulée")
        : due === 0
          ? t("Paid", "Payée")
          : overdue
            ? t("Overdue", "En retard")
            : b.paidCents
              ? t("Partially paid", "Paiement partiel")
              : t("Open", "À régler");
  const row = (label: string, n: number) => (
    <div className="fi-row">
      <span>{label}</span>
      <b>{money(n)}</b>
    </div>
  );
  const other = (b.taxCents || 0) - (b.gstCents || 0) - (b.qstCents || 0);
  return (
    <article className="fi-sheet" lang={fr ? "fr" : "en"}>
      <div className="fi-top">
        <div className="fi-brand">
          <img src="/invoice-mark.webp" width="55" height="55" alt="" />
          <div>
            FixMyDoor<small>Services</small>
          </div>
        </div>
        <span className="fi-tag" data-paid={due === 0}>
          {tag}
        </span>
      </div>
      <div className="fi-head">
        <div>
          <strong>{t("Invoice", "Facture")}</strong>
          <small>{b.number}</small>
        </div>
        <div>
          <small>
            {open
              ? t("Balance due", "Solde dû")
              : b.status === "PAID"
                ? t("Balance", "Solde")
                : t("Total", "Total")}{" "}
            · CAD
          </small>
          <strong>
            {money(open || b.status === "PAID" ? due : b.totalCents)}
          </strong>
        </div>
      </div>
      <div className="fi-info">
        <div>
          <small>{t("Billed to", "Facturé à")}</small>
          <b>{customer || b.customerName}</b>
        </div>
        <div>
          <small>{t("Issued", "Émise le")}</small>
          {day(b.issuedAt)}
        </div>
        <div>
          <small>{t("Due date", "Échéance")}</small>
          {day(b.dueOn)}
        </div>
      </div>
      {b.description && !items.some(l => l.description === b.description) && (
        <div className="fi-description">{b.description}</div>
      )}
      <div className="fi-items">
        <div className="fi-row">
          <small>{t("Service or item", "Service ou article")}</small>
          <small>{t("Amount", "Montant")}</small>
        </div>
        {items.map((x, k) => (
          <div key={k} className="fi-row">
            <span>
              {x.description}
              <small>
                {x.quantity} × {money(x.unitCents)}
              </small>
            </span>
            <b>{money(x.quantity * x.unitCents)}</b>
          </div>
        ))}
        {!items.length && (
          <div>
            {t(
              "Contact us for item details.",
              "Contactez-nous pour le détail."
            )}
          </div>
        )}
      </div>
      <div className="fi-totals">
        {row(
          t("Subtotal", "Sous-total"),
          b.subtotalCents ?? b.totalCents - (b.taxCents || 0)
        )}
        {!!(b.gstRegistration || b.gstCents) &&
          row(
            (fr ? "TPS " : "GST ") + (b.gstRegistration || ""),
            b.gstCents || 0
          )}
        {!!(b.qstRegistration || b.qstCents) &&
          row(
            (fr ? "TVQ " : "QST ") + (b.qstRegistration || ""),
            b.qstCents || 0
          )}
        {!!other && row(b.taxLabel || "Tax", other)}
        {row("Total · CAD", b.totalCents)}
        {row(t("Payments received", "Paiements reçus"), b.paidCents)}
        {(open || b.status === "PAID") &&
          row(t("Remaining balance", "Solde restant"), due)}
      </div>
      {open && due > 0 && pay?.startsWith("/api/pay-service#") && (
        <a className="fi-action" href={pay}>
          {t("Review & pay with Stripe", "Vérifier et payer avec Stripe")} →
        </a>
      )}
      <div className="fi-foot">
        <b>
          {t("Questions about this invoice?", "Questions sur cette facture ?")}
        </b>
        <a href={"mailto:" + businessEmail}>{businessEmail}</a>
        <span>fixmydoor.ca · {registration}</span>
      </div>
    </article>
  );
}
