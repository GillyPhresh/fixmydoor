import { card, escapeMail, marketingPostalAddress } from "./mail-design";
import { tiers } from "../shared/plans";
import type { Prisma } from "@prisma/client";

// Portal welcome drafts are tied to one explicit portal opt-in.
// Guest booking consent is recorded separately by the outreach module.
// No welcome-offer send path exists in this module.
export async function holdOffer(
  tx: Prisma.TransactionClient,
  customerId: string,
  consentId: string
) {
  await tx.auditEvent.create({
    data: {
      id: "welcome-" + consentId,
      actorType: "SYSTEM",
      actorId: "offers",
      action: "WELCOME_OFFER_HELD",
      entityType: "OfferDraft",
      entityId: customerId,
    },
  });
}
export async function heldOffers(tx: Prisma.TransactionClient) {
  const [row] = await tx.$queryRaw<{ total: bigint }[]>`
 SELECT COUNT(DISTINCT c.customerId) AS total FROM CommunicationConsent c
 JOIN AuditEvent a ON a.id='welcome-'||c.id AND a.entityId=c.customerId AND a.action='WELCOME_OFFER_HELD'
 JOIN Customer u ON u.id=c.customerId
 WHERE c.channel='EMAIL' AND c.purpose='MARKETING' AND c.granted=1
 AND c.capturedAt>=${new Date(Date.now() - 7 * 86400000)}
 AND EXISTS (SELECT 1 FROM PortalAccount p WHERE p.customerId=c.customerId AND p.kind='CUSTOMER' AND p.status='ACTIVE' AND lower(p.email)=lower(u.email))
 AND NOT EXISTS (SELECT 1 FROM Booking b WHERE lower(b.email)=lower(u.email) AND b.emailOptOut=1)
 AND NOT EXISTS (SELECT 1 FROM CommunicationConsent newer WHERE newer.customerId=c.customerId AND newer.channel='EMAIL'
 AND newer.purpose='MARKETING' AND (newer.capturedAt>c.capturedAt OR (newer.capturedAt=c.capturedAt AND newer.granted=0)))`;
  return Number(row.total);
}
export function offerPreview(base: string, contact: string, fr = false) {
  const t = (en: string, f: string) => (fr ? f : en);
  const link = (path: string, label: string) =>
    `<a style="display:inline-block;margin:4px 10px 4px 0;padding:9px 0;font-weight:bold;color:#9c3109" href="${escapeMail(base + path)}">${label} →</a>`;
  const social = [
    [
      "Instagram · @fixmydoor_services",
      "https://www.instagram.com/fixmydoor_services/",
    ],
    ["Facebook", "https://www.facebook.com/share/1Mc9zS8fXa/?mibextid=wwXIfr"],
    ["X · @fixmydoor", "https://x.com/fixmydoor"],
    ["WhatsApp", "https://wa.me/233242011305"],
  ];
  const share = (path: string, label: string) =>
    `<a style="color:#843407;display:block;padding:10px 0" href="mailto:?subject=FixMyDoor%20Services&amp;body=${encodeURIComponent(label + " " + base + path)}">${label} ↗</a>`;
  const extra = `<h2 style="font-size:19px;margin:24px 0 4px">${t("More ways to get help", "D’autres façons de vous aider")}</h2>
 ${link("/services/remote", t("Get advice by video", "Consultation vidéo"))}
 ${link("/services/recurring", t("Plan maintenance", "Planifier l’entretien"))}
 <div style="background:#fff5e7;border-radius:13px;padding:16px;margin:14px 0 24px">
 <h2 style="font-size:19px;margin:0 0 6px">${t("Save on eligible labour", "Économisez sur la main-d’œuvre admissible")}</h2>
 <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
 ${tiers.map(p => `<tr><td style="border-bottom:1px solid #eddabe;padding:10px 0;font-weight:bold">${p.name}</td><td align="right" style="border-bottom:1px solid #eddabe;color:#9c3109;font-size:20px;font-weight:bold">${p.discount}%</td></tr>`).join("")}</table>
 <p style="font-size:13px;margin:10px 0 0">${t("Savings limits apply. See your account for prices and eligibility.", "Des limites s’appliquent. Consultez les tarifs et conditions dans votre compte.")}</p>
 ${link("/portal", t("Compare plans", "Comparer les forfaits"))}</div>
 <h2 style="font-size:19px;margin:0">${t("Pass it along", "Parlez-en à vos proches")}</h2>
 ${share("/request-a-repair", t("Share a repair link", "Partager le lien de réparation"))}
 ${share("/technician-application", t("Invite a technician to apply", "Inviter un technicien à postuler"))}
 <div style="border-top:1px solid #eadacc;padding-top:12px;margin-top:12px">
 ${social.map(([label, url]) => `<a href="${escapeMail(url)}" style="display:inline-block;background:#f9f2e9;border-radius:6px;color:#603924;padding:10px;margin:4px 3px;font-size:13px;text-decoration:none">${label}</a>`).join("")}</div>
 <div style="font-size:13px;margin-top:18px;padding-top:14px;border-top:1px solid #eadacc">FixMyDoor Services · ${escapeMail(marketingPostalAddress())}<br>${t("You opted in to offers. Manage your preferences at any time.", "Vous avez accepté les offres. Gérez vos préférences en tout temps.")} ${link("/portal", t("Preferences", "Préférences"))}</div>`;
  return card(base, {
    fr,
    contact,
    title: t("What can we fix for you?", "Que pouvons-nous réparer?"),
    tag: t("ACROSS CANADA", "PARTOUT AU CANADA"),
    copy: t(
      "From a sticking door to a rental between tenants, tell us what needs work. We’ll check availability in your area.",
      "Une porte qui coince, une armoire à monter ou un logement à préparer? Décrivez les travaux. Nous vérifierons les disponibilités dans votre région."
    ),
    button: t("Explore repair services", "Découvrir nos services"),
    url: base + "/services",
    extra,
  }).html;
}
