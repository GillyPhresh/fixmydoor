import { createHash } from "node:crypto";
import type { Express } from "express";
import { z } from "zod";
import { prisma } from "./prisma";
import { isStagingMode } from "./staging";
import { regionalLanguage } from "../shared/upcoming";
import { parseStatusHistory } from "./bookings";
import { emailService } from "./email";
const hash = (v: string) => createHash("sha256").update(v).digest("hex");
export const liveReplies = () =>
  !isStagingMode &&
  process.env.NODE_ENV === "production" &&
  process.env.RAILWAY_SERVICE_ID === "3f70cb91-a528-4931-80b3-5b2e47839a48" &&
  emailService.canReply();
type Lead = {
  id: string;
  email: string;
  name: string;
  city: string | null;
  customerConsent?: boolean;
  emailOptOut?: boolean;
  statusHistory?: string | null;
  repairType?: string;
  province?: string;
  serviceProvince?: string | null;
};
export function replyDraft(l: Lead, kind: string) {
  const tech = kind === "application";
  if (
    !z.email().safeParse(l.email.trim()).success ||
    (!tech && (!l.customerConsent || l.emailOptOut))
  )
    return;
  const fr =
    ((!tech && parseStatusHistory(l.statusHistory)[0]?.mailLanguage) ||
      regionalLanguage(l.city || "", l.province || l.serviceProvince || "")) ===
    "fr";
  const t = (en: string, f: string) => (fr ? f : en);
  const hello =
    t("Hello", "Bonjour") + " " + l.name.trim().split(/\s+/)[0] + ", ";
  const title = tech
    ? t(
        "Next steps for your technician application",
        "Votre candidature technique — prochaines étapes"
      )
    : t(
        "A quick question about your service request",
        "Votre demande de service — précisions"
      );
  const montreal =
    regionalLanguage(l.city || "", l.serviceProvince || l.province || "") ===
    "fr";
  const scope = montreal
    ? ""
    : t(
        " Our team checks local availability across Canada. ",
        " Notre équipe vérifie les disponibilités locales partout au Canada. "
      );
  const body =
    hello +
    (tech
      ? t(
          "thank you for applying to FixMyDoor Services." +
            (montreal
              ? " "
              : scope + "We’re reviewing candidates for future coverage. ") +
            "Could you reply with the areas you cover and two convenient times for a short introductory call? Please include your time zone. We’ll confirm a time by email. Please keep identity and banking documents out of email.",
          "merci pour votre candidature chez FixMyDoor Services." +
            (montreal
              ? " "
              : scope +
                "Nous étudions les candidatures pour une couverture future. ") +
            "Pourriez-vous indiquer les secteurs desservis et deux disponibilités pour un court appel, avec votre fuseau horaire ? Nous confirmerons par courriel. Ne joignez aucun document bancaire ou d’identité."
        )
      : t(
          "thank you for contacting FixMyDoor Services." +
            (montreal
              ? " "
              : scope +
                "We can check whether your request qualifies for video advice. ") +
            "Could you confirm whether you still need assistance and suggest two convenient times to reach you? If you had trouble at checkout, reply here and we’ll help you check the balance. Please don’t send card details. We’ll confirm availability separately.",
          "merci d’avoir contacté FixMyDoor Services." +
            (montreal
              ? " "
              : scope +
                "Nous pouvons vérifier si votre demande se prête à une consultation vidéo. ") +
            "Avez-vous toujours besoin d’aide ? Proposez-nous deux moments pour vous joindre. En cas de difficulté de paiement, répondez ici et nous vérifierons le solde. Ne communiquez aucune donnée de carte. Nous confirmerons nos disponibilités séparément."
        ));
  const email = l.email.trim(),
    key = hash(kind + "-" + l.id);
  return {
    key,
    fr,
    email,
    title,
    body,
    revision: hash(
      JSON.stringify([key, email, title, body, l.repairType, l.city])
    ),
  };
}
export type Reply = NonNullable<ReturnType<typeof replyDraft>>;
const input = z
  .object({
    kind: z.enum(["request", "application"]),
    id: z.string().min(1).max(120),
    revision: z.string().regex(/^[a-f0-9]{64}$/),
  })
  .strict();
export async function submitReply(
  body: unknown,
  actorId: string,
  send: (d: Reply, id: string) => Promise<boolean>
) {
  const { kind, id, revision } = input.parse(body);
  const claim = await prisma.$transaction(async tx => {
    const lead =
      kind === "application"
        ? await tx.technicianApplication.findFirst({
            where: { id, status: "NEW" },
          })
        : await tx.booking.findFirst({ where: { id, status: "PENDING" } });
    const draft = lead && replyDraft(lead, kind);
    if (!draft || draft.revision !== revision) throw Error();
    const key = "lead-mail-" + draft.key;
    if (
      (await tx.auditEvent.count({
        where: {
          entityType: "LeadReply",
          actorId,
          createdAt: { gt: new Date(Date.now() - 3600000) },
        },
      })) >= 40
    )
      throw Error();
    await tx.auditEvent.create({
      data: {
        id: key,
        actorType: "ADMIN",
        actorId,
        entityType: "LeadReply",
        entityId: draft.key,
        action: "SENDING",
        metadata: JSON.stringify({ revision }),
      },
    });
    return { key, draft };
  });
  const accepted = await send(claim.draft, claim.key).catch(() => false);
  await prisma.auditEvent.update({
    where: { id: claim.key },
    data: { action: accepted ? "ACCEPTED" : "REVIEW" },
  });
  return accepted;
}
export function registerReplies(app: Express, route: string) {
  app.post(route + "/reply", async (req, res) => {
    if (!req.session?.adminId || !req.is("application/json"))
      return void res.sendStatus(400);
    if (!liveReplies()) return void res.sendStatus(503);
    try {
      const ok = await submitReply(req.body, req.session.adminId, (d, id) =>
        emailService.sendLeadReply(d, id)
      );
      res.status(ok ? 200 : 502).json({ accepted: ok });
    } catch {
      res.sendStatus(409);
    }
  });
}
