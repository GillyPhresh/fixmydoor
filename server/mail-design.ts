import type { Booking } from "../shared/types";
import { zoneFor } from "../shared/appointment";
import { formatBookingDisplayId } from "../shared/booking-code";

export type PaymentView = {
  kind:
    | "full"
    | "advance"
    | "deposit"
    | "balance"
    | "paid"
    | "review"
    | "quote"
    | "unknown"
    | "closed"
    | "processing";
  cents?: number;
  scope?: string;
};
export function escapeMail(v: unknown) {
  return String(v ?? "").replace(
    /[&<>"']/g,
    c =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!
  );
}
const e = escapeMail;
type Row = [string, unknown];
export function localStamp(
  value: string,
  province = "",
  existing?: string,
  fr = false
) {
  const d = new Date(value);
  if (!Number.isFinite(+d)) return "—";
  const zone = zoneFor(province, existing);
  return (
    new Intl.DateTimeFormat(fr ? "fr-CA" : "en-CA", {
      timeZone: zone,
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
      timeZoneName: "short",
    }).format(d) +
    " (" +
    zone +
    ")"
  );
}
function dateOnly(v: string, fr: boolean) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || !Number.isFinite(Date.parse(v)))
    return v;
  return new Intl.DateTimeFormat(fr ? "fr-CA" : "en-CA", {
    dateStyle: "long",
    timeZone: "UTC",
  }).format(new Date(v));
}
export function card(
  base: string,
  o: {
    title: string;
    tag: string;
    copy: string;
    button: string;
    url: string;
    rows?: Row[];
    note?: string;
    extra?: string;
    logo?: string;
    fr?: boolean;
    contact: string;
  }
) {
  const rows = (o.rows || []).filter(
    ([, v]) => v !== null && v !== undefined && v !== ""
  );
  const help = o.fr
    ? "Besoin d’aide? Répondez à ce courriel ou appelez-nous."
    : "Questions? Reply to this email or call us.";
  const html = `<!doctype html><html lang="${o.fr ? "fr" : "en"}"><head><meta name="viewport" content="width=device-width,initial-scale=1"><meta charset="utf-8"></head>
 <body style="margin:0;background:#f6f1e9"><div style="display:none;max-height:0;overflow:hidden">${e(o.title + " · " + o.copy)}</div>
 <table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td align="center" style="padding:12px 6px">
 <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="table-layout:fixed;max-width:580px;background:white;font:16px/1.5 Arial,sans-serif;color:#321f16;border-radius:16px;overflow:hidden;text-align:left;word-wrap:break-word;overflow-wrap:anywhere">
 <tr><td style="padding:14px 20px;border-bottom:3px solid #df8928"><img width="50" alt="" src="${e(o.logo || base + "/email-mark-v1.png")}" style="vertical-align:middle;margin-right:10px"><b style="font-size:18px">FixMyDoor Services</b></td></tr>
 <tr><td style="padding:20px;background:#402313;color:white"><b style="font-size:12px;letter-spacing:1.5px;color:#ffcf84">${e(o.tag)}</b><h1 style="font-size:26px;line-height:1.18;margin:7px 0 0">${e(o.title)}</h1></td></tr>
 <tr><td style="padding:20px"><div style="white-space:pre-line">${e(o.copy)}</div>
 ${o.url ? `<a href="${e(o.url)}" style="display:block;text-align:center;font-weight:bold;background:#b73506;color:white;padding:14px 10px;margin:18px 0;border-radius:9px;text-decoration:none">${e(o.button)} &rarr;</a>` : ""}
 ${o.note ? `<p style="color:#664733;font-size:14px">${e(o.note)}</p>` : ""}
 ${rows.map(([k, v]) => `<div style="background:#fdf7ed;border-bottom:1px solid #eadacc;padding:10px 14px"><b style="display:block;color:#74401f;font-size:13px">${e(k)}</b><div style="white-space:pre-line">${e(v)}</div></div>`).join("")}
 ${o.extra || ""}</td></tr><tr><td style="padding:16px 20px;background:#fff2de;font-size:14px">${help}<br><a style="color:#733412" href="tel:+14383471823">+1 (438) 347-1823</a> · <a style="color:#733412" href="mailto:${e(o.contact)}">${e(o.contact)}</a><br><a style="color:#733412" href="${e(base)}">fixmydoor.ca</a> · Canada</td></tr></table></td></tr></table></body></html>`;
  return {
    html,
    text: [
      o.title,
      o.copy,
      o.url && o.button + " — " + o.url,
      o.note,
      ...rows.map(([k, v]) => k + ": " + v),
      help,
      "+1 (438) 347-1823 · " + o.contact,
      base,
    ]
      .filter(Boolean)
      .join("\n\n"),
  };
}
export function bookingMail(
  b: Booking,
  p: PaymentView,
  mode: "admin" | "new" | "status" | "reminder",
  base: string,
  contact: string,
  adminUrl = "",
  logo?: string
) {
  const admin = mode === "admin",
    fr = !admin && b.mailLanguage === "fr",
    t = (en: string, f: string) => (fr ? f : en);
  const money = p.cents
    ? new Intl.NumberFormat(fr ? "fr-CA" : "en-CA", {
        style: "currency",
        currency: "CAD",
        currencyDisplay: "code",
      }).format(p.cents / 100)
    : "";
  const due = ["full", "advance", "deposit", "balance"].includes(p.kind);
  const payment =
    {
      full: t("Payment incomplete", "Paiement à terminer"),
      advance: t("Inspection deposit unpaid", "Acompte d’inspection à payer"),
      deposit: t("Deposit due", "Acompte à payer"),
      balance: t("Balance due", "Solde à payer"),
      paid: t("Payment received", "Paiement reçu"),
      quote: t(
        "Quote requested · no payment due yet",
        "Devis demandé · rien à payer pour le moment"
      ),
      review: t(
        "Price to be confirmed · no payment due yet",
        "Prix à confirmer · rien à payer pour le moment"
      ),
      processing: t(
        "Checkout started · check payment status",
        "Paiement commencé · vérifiez son état"
      ),
      unknown: t("Check payment status", "Vérifiez l’état du paiement"),
      closed: t("Request cancelled", "Demande annulée"),
    }[p.kind] + (money ? " · " + money : "");
  const ref = formatBookingDisplayId(b),
    service = b.repairType.replace(/-/g, " ");
  const status = {
    PENDING: t("Awaiting scheduling", "En attente de planification"),
    CONFIRMED: t("Appointment confirmed", "Rendez-vous confirmé"),
    COMPLETED: t("Work completed", "Travaux terminés"),
    IN_PROGRESS: t("Work in progress", "Travaux en cours"),
    CANCELLED: t("Request cancelled", "Demande annulée"),
  }[b.status];
  const title = admin
    ? "New request · " + service
    : mode === "reminder"
      ? t("Appointment reminder", "Rappel de rendez-vous")
      : mode === "status"
        ? status
        : due
          ? payment
          : t("We received your request", "Demande reçue");
  const stamp = (s: string) => localStamp(s, b.serviceProvince, b.timeZone, fr);
  const when =
    b.appointmentTime && b.status === "CONFIRMED"
      ? stamp(b.appointmentTime)
      : "";
  const next = due
    ? t(
        "Open your private link to review the price and pay securely with Stripe. No account needed. If you just paid, check the balance before trying again.",
        "Ouvrez votre lien privé pour vérifier le prix et payer avec Stripe, sans compte. Si vous venez de payer, vérifiez d’abord le solde."
      )
    : p.kind === "processing"
      ? t(
          "Check your statement before retrying. If your bank shows a charge, reply to us first.",
          "Consultez votre relevé avant de réessayer. Si un débit apparaît, écrivez-nous."
        )
      : p.kind === "paid"
        ? t(
            "Thank you. No further payment is needed for this invoice.",
            "Merci. Cette facture est réglée."
          )
        : p.kind === "closed"
          ? t(
              "Reply if you need help with a refund or a new date.",
              "Répondez pour toute question sur un remboursement ou une nouvelle date."
            )
          : p.kind === "unknown"
            ? t(
                "Reply if you need help verifying your balance.",
                "Écrivez-nous pour vérifier votre solde."
              )
            : t(
                "We’ll review the work with you and confirm the price before you pay.",
                "Nous vérifierons les travaux avec vous et confirmerons le prix avant le paiement."
              );
  const copy = admin
    ? "Review the scope and payment status before scheduling."
    : t("Hello ", "Bonjour ") +
      b.name.trim().split(/\s+/)[0] +
      ",\n" +
      (when
        ? when + "\n"
        : b.status === "PENDING"
          ? t(
              "Your preferred date is a request. We’ll confirm your appointment separately.",
              "La date souhaitée reste à confirmer. Nous confirmerons le rendez-vous séparément."
            ) + "\n"
          : "") +
      (title === payment ? "" : payment + ". ") +
      next;
  const url = admin
    ? adminUrl
    : b.customerToken
      ? base + "/track/" + encodeURIComponent(b.customerToken)
      : "";
  const rows: Row[] = [
    [t("Service", "Service"), service],
    [t("Payment", "Paiement"), payment],
    [t("Scope", "Travaux"), p.scope],
    [t("Status", "État"), status],
    [t("Appointment", "Rendez-vous"), when],
    [
      t("Preferred date", "Date souhaitée"),
      b.preferredDate && dateOnly(b.preferredDate, fr),
    ],
    [
      t("Address", "Adresse"),
      [b.address, b.city, b.serviceProvince, b.country]
        .filter(Boolean)
        .join(", "),
    ],
    [t("Received", "Demande reçue"), stamp(b.createdAt)],
    [t("Reference", "Référence"), ref],
  ];
  if (admin)
    rows.unshift(
      ["Customer", b.name],
      [
        "Contact",
        [b.phone, b.email, b.preferredContactMethod]
          .filter(Boolean)
          .join(" · "),
      ],
      ["Urgency", b.urgency]
    );
  if (admin || mode === "new")
    rows.push(
      [t("Details", "Détails"), b.message],
      [t("Photos received", "Photos reçues"), b.photos?.length || undefined],
      ...[
        ["Request", b.requestScope],
        ["Dimensions", b.dimensions],
        ["Quantity", b.quantity],
        ["Material", b.material],
        ["Finish", b.color],
        ["Swing", b.swingDirection],
        ["Delivery", b.deliveryNeeded],
        ["Installation", b.installationNeeded],
        ["Budget", b.budget],
      ]
        .filter(r => r[1])
        .map(([k, v]) => [k!, v] as Row)
    );
  const subject =
    (admin
      ? "New request | " + payment + " | " + service
      : mode === "new"
        ? due
          ? payment
          : t("Request received", "Demande reçue")
        : mode === "reminder"
          ? title
          : b.status === "CONFIRMED"
            ? t("Appointment confirmation", "Confirmation de rendez-vous")
            : t("Service request update", "Mise à jour de la demande")) +
    " | FixMyDoor Services | " +
    ref;
  return {
    subject: subject.replace(/[\r\n]/g, " "),
    ...card(base, {
      logo,
      fr,
      contact,
      title,
      tag: admin ? "SERVICE DESK" : t("SERVICE REQUEST", "DEMANDE DE SERVICE"),
      copy,
      rows,
      url,
      button: admin
        ? "Review request"
        : due
          ? t("Review and pay", "Vérifier et payer")
          : t("View my request", "Voir ma demande"),
      note: admin
        ? "Sign in to manage this request."
        : t(
            "Keep this link private. Share fixmydoor.ca with friends instead.",
            "Gardez ce lien privé. Pour vos proches, partagez fixmydoor.ca."
          ),
    }),
  };
}
