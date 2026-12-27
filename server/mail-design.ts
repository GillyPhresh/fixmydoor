import { registration } from "../shared/registration";
import type { Booking } from "../shared/types";
import { zoneFor } from "../shared/appointment";
import { packageTerms,priceCode, rateName, localizedScope } from "../shared/service-prices";
import { formatBookingDisplayId } from "../shared/booking-code";

export const defaultMarketingPostalAddress = "10158 Rue Berri, Montreal, Quebec H3L 2G6, Canada";
export function marketingPostalAddress() {
  return process.env.FMD_MARKETING_POSTAL_ADDRESS?.trim() || defaultMarketingPostalAddress;
}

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
  code?: string;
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
    amount?: string;
    received?: boolean;
    service?: string;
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
  const tr = (en: string, fr: string) => (o.fr ? fr : en);
  const detail = (v: unknown) => e(v).replace(/\r?\n/g, "<br>");
  const amount = o.amount;
  const lead = amount ? o.title.replace(" · " + amount, "") : o.title;
  const cta = o.url
    ? `<a href="${e(o.url)}" style="display:block;text-align:center;padding:15px 10px;border-radius:10px;color:#fff;background:#c43b08;font:bold 16px/21px Arial,sans-serif;text-decoration:none">${e(o.button)} &nbsp; &rarr;</a>`
    : "";
  const receipt = rows
    .map(
      ([k, v]) =>
        `<tr><td valign="top" style="width:35%;padding:12px 5px 12px 0;border-bottom:1px solid #ede5db;font-size:13px;color:#775f50">${e(k)}</td><td style="padding:12px 0 12px 6px;border-bottom:1px solid #ede5db;font-size:14px;font-weight:bold;color:#391e11">${detail(v)}</td></tr>`
    )
    .join("");
  const html = `<!doctype html><html lang="${o.fr ? "fr" : "en"}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>@media(max-width:480px){.panel{padding:18px!important}.hero{font-size:24px!important}.brand{padding:13px 16px!important}.word{font-size:18px!important}.nation{font-size:11px!important}}</style></head>
<body style="margin:0;background:#f5f1eb"><div style="display:none;max-height:0;overflow:hidden">${e(o.title + " · " + o.copy)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:12px 6px">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:white;table-layout:fixed;max-width:610px;font:16px/1.48 Arial,sans-serif;color:#392115;border-radius:20px;overflow:hidden;text-align:left;word-break:break-word;overflow-wrap:anywhere">
<tr><td class="brand" style="padding:17px 28px">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td width="56"><img src="${e(o.logo || base + "/email-mark-v1.png")}" alt="" width="60" style="display:block;margin-left:-6px"></td>
<td style="line-height:1.05"><strong class="word" style="font-size:22px;letter-spacing:-.8px">FixMyDoor</strong><br><span style="font-size:14px">Services</span></td>
<td class="nation" align="right" style="font-size:12px;color:#884612;font-weight:bold">CANADA</td></tr></table></td></tr>
<tr><td bgcolor="#fff0d8"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="table-layout:fixed"><tr>
<td class="panel" style="padding:28px;width:53%;height:106px"><b style="color:#974414;font-size:11px;letter-spacing:1.5px">${e(o.tag)}</b>
<h1 class="hero" style="margin:7px 0;color:#3f1e0e;font:bold 32px/1.1 Arial,sans-serif;letter-spacing:-1px">${e(lead)}</h1>
${o.service ? `<span style="color:#664127;font-size:15px">${e(o.service)}</span>` : ""}</td>
<td width="40%" background="${e(base)}/email-service-v1.jpg" style="background-image:url('${e(base)}/email-service-v1.jpg');background-position:65% center;background-size:cover;background-repeat:no-repeat;border-left:4px solid #e7a139"></td>
</tr></table></td></tr>
<tr><td class="panel" style="padding:26px 30px">
${amount ? `<p style="font-size:13px;color:#795439;margin:0 0 2px">${o.received?tr("Amount received","Montant reçu"):tr("Amount due", "Montant à payer")}</p><strong style="font-size:30px;letter-spacing:-1px">${e(amount)}</strong>` : ""}
<p style="margin:${amount ? "10px" : "0"} 0 16px;line-height:1.55">${detail(o.copy)}</p>
${cta}
${o.note ? `<p style="font-size:13px;color:#705543;line-height:1.45;text-align:center;margin:10px 0 0">${e(o.note)}</p>` : ""}
${receipt ? `<h2 style="font-size:18px;margin:25px 0 0;padding-top:18px;border-top:2px solid #eab56b">${o.service ? tr("Request details", "Votre demande") : tr("Summary", "Récapitulatif")}</h2><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="table-layout:fixed;line-height:1.4">${receipt}</table>` : ""}
${o.extra || ""}</td></tr>
<tr><td class="panel" style="padding:22px 30px;background:#391f12;color:white;font-size:14px">
<strong style="font-size:18px;color:#ffd491">${tr("Need a hand?", "Besoin d’aide?")}</strong><br>${tr("Reply to this email or call our team.", "Répondez à ce courriel ou appelez notre équipe.")}<br>
<a href="tel:+14383471823" style="display:inline-block;padding:12px 14px 8px 0;color:white">+1 (438) 347-1823</a>
<a style="display:inline-block;padding:8px 0;color:white" href="mailto:${e(o.contact)}">${e(o.contact)}</a>
<div style="margin-top:10px;padding-top:12px;border-top:1px solid #795039"><a href="${e(base)}" style="color:#ffd491;text-decoration:none;font-weight:bold">fixmydoor.ca &nbsp; ↗</a><br><span style="color:#fff1db;font-size:13px">${registration}</span></div></td></tr></table></td></tr></table></body></html>`;

  return {
    html,
    text: [
      o.title,
      o.service,
      o.copy,
      o.url && o.button + " — " + o.url,
      o.note,
      ...rows.map(([k, v]) => k + ": " + v),
      help,
      "+1 (438) 347-1823 · " + o.contact,
      registration,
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
    service = rateName(priceCode(b.repairType) ?? b.repairType.replace(/-/g, " "), fr);
  const status = {
    PENDING: t("Awaiting scheduling", "En attente de planification"),
    CONFIRMED: t("Appointment confirmed", "Rendez-vous confirmé"),
    COMPLETED: t("Work completed", "Travaux terminés"),
    IN_PROGRESS: t("Work in progress", "Travaux en cours"),
    CANCELLED: t("Request cancelled", "Demande annulée"),
  }[b.status];
  const title = admin
    ? "New service request"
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
        "Pay securely with Stripe as a guest. If you’ve already paid, check your balance first.",
        "Payez avec Stripe sans créer de compte. Si vous avez déjà payé, vérifiez le solde."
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
              "We’ll confirm your visit separately.",
              "La date souhaitée reste à confirmer. Nous confirmerons le rendez-vous séparément."
            ) + "\n"
          : "") +
      (title === payment || p.kind === "closed" ? "" : payment + ". ") +
      next;
  const url = admin
    ? adminUrl
    : b.customerToken
      ? base +
        "/track/" +
        encodeURIComponent(b.customerToken) +
        (fr ? "?lang=fr" : "")
      : "";
  const rows: Row[] = [
    [t("Payment", "Paiement"), admin ? payment : undefined],
    [t("Scope", "Travaux"), p.scope && localizedScope(p.scope,fr)],
    [t("What’s covered","Ce qui est inclus"),p.code&&packageTerms(p.code,fr)],
    [t("Status", "État"), status],
    [t("Appointment", "Rendez-vous"), admin ? when : undefined],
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
      service,
      amount: due && mode === "new" ? money : undefined,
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
            "This link is private. Please keep it for your records.",
            "Ce lien est privé. Conservez-le pour vos dossiers."
          ),
    }),
  };
}
