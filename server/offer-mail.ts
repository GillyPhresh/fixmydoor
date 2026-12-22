import { card, escapeMail } from "./mail-design";
import { tiers } from "../shared/plans";
import type { Prisma } from "@prisma/client";

// A draft is tied to one explicit opt-in, never to a booking checkbox.
// No send path until sender details, unsubscribe processing and audience are approved.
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
  const extra = `<img width="540" alt="" style="display:block;width:100%;max-width:540px;border-radius:10px" src="${escapeMail(base)}/email-service-v1.jpg"><h2 style="font-size:19px">${t("One repair or a regular routine?", "Une réparation ou un entretien régulier?")}</h2>
 ${link("/services/remote", t("Get advice by video", "Consultation vidéo"))}
 ${link("/services/recurring", t("Plan recurring maintenance", "Planifier l’entretien"))}
 <p>${t("Memberships offer savings on eligible labour. Limits apply. Check current prices and eligibility in your account.", "Les abonnements offrent des économies sur la main-d’œuvre admissible. Des limites s’appliquent. Consultez les tarifs et les conditions dans votre compte.")}</p>
 ${tiers.map(p => `<div style="padding:10px;background:#fff5e9;border-bottom:1px solid white"><strong>${p.name}</strong> · ${p.discount}% ${t("off eligible labour", "sur la main-d’œuvre admissible")}</div>`).join("")}
 ${link("/portal", t("Compare memberships", "Comparer les abonnements"))}
 <h2 style="font-size:19px">${t("Know someone who could use a hand?", "Un proche a besoin d’aide?")}</h2>
 ${share("/request-a-repair", t("Share a repair link", "Partager le lien de réparation"))}
 ${share("/technician-application", t("Invite a skilled technician to apply", "Inviter un technicien à postuler"))}
 <hr style="border:0;border-top:1px solid #eadacc">
 ${social.map(([label, url]) => `<a href="${escapeMail(url)}" style="display:inline-block;color:#603924;padding:9px 14px 9px 0;font-size:14px">${label}</a>`).join("")}
 <p style="font-size:13px">${t("You opted in to offers. Change your email preferences in your account.", "Vous avez accepté les offres. Modifiez vos préférences dans votre compte.")} ${link("/portal", t("Preferences", "Préférences"))}</p>`;
  return card(base, {
    fr,
    contact,
    title: t("What needs fixing next?", "Que pouvons-nous réparer?"),
    tag: t("ACROSS CANADA", "PARTOUT AU CANADA"),
    copy: t(
      "A door that sticks, a wardrobe still in its box, or a rental between tenants? Tell us what you need. We’ll help you plan the work and check local availability.",
      "Une porte qui coince, une armoire à monter ou un logement à préparer? Décrivez les travaux. Nous vérifierons les disponibilités dans votre région."
    ),
    button: t("Explore repair services", "Découvrir nos services"),
    url: base + "/services",
    extra,
  }).html;
}
