import { createHash } from "node:crypto";
import { z } from "zod";
import { prisma } from "./prisma";
import { regionalLanguage } from "../shared/upcoming";
import type { Express } from "express";

const hash = (s: string) => createHash("sha256").update(s).digest("hex");
// Only explicitly invited vendor enquiries on the reviewed page. A footer,
// search snippet, unrelated mailbox or registration form does not qualify.
const rules = new Map<string, [string, RegExp, string?]>([
  [
    "https://ridgely.ca/providers",
    ["providers", /questions first\?\s*email\s*$/i],
  ],
  [
    "https://www.nlhc.nl.ca/source-list-applications/",
    [
      "sourcelist",
      /source list application\.\s*applications must be emailed to\s*$/i,
    ],
  ],
  [
    "https://www.keilty.com/vendors",
    [
      "vendorcare",
      /(?:apply to become a vendor or email|reach them directly at|prefer email\? send your details to)\s*$/i,
    ],
  ],
  [
    "https://prefectpsi.ca/vendor-categories/",
    ["vendors", /email vendor relations\s*$/i],
  ],
  [
    "https://www.cfsj.qc.ca/devenir-fournisseur/",
    [
      "contratsetdevis",
      /informations pertinentes par courriel à l['’]adresse suivante\s*:\s*$/i,
    ],
  ],
  [
    "https://rrap.ca/supplier/",
    ["association", /become a supplier\s+questions\?\s*$/i, "rhppei.ca"],
  ],
  [
    "https://www.rentalcarepros.com/vendors.html",
    ["info", /prefer email\?\s*send documents directly to\s*$/i],
  ],
  [
    "https://www.citysearchcalgary.com/opportunities/vetted-vendor-partners",
    ["info", /wcb clearance letter.{0,400}must be emailed separately to\s*$/i],
  ],
  [
    "https://hawksfs.ca/vendor/",
    ["vendors", /questions\?\s*reach us directly\s*:\s*$/i, "hawksfs.com"],
  ],
  [
    "https://takeonpropertyservices.ca/vendors/",
    ["info", /questions\?\s*email\s*$/i],
  ],
  [
    "https://torontohousing.ca/partner-tchc/procurement-opportunities",
    [
      "procurement",
      /general vendor inquiries.{0,350}related to TCHC procurement\s*email\s*:\s*$/i,
    ],
  ],
  [
    "https://www.vantageproperty.ca/about-us/vendor-partnership",
    ["maintenance", /submit information\s*$/i],
  ],
  [
    "https://www.aspirepeakproperties.com/vendors-needed",
    ["maintenance", /send us your company info sheet\s*$/i],
  ],
]);
export function invitation(url: string, html: string) {
  const rule = rules.get(url);
  if (!rule) return;
  const [role, context, alternateDomain] = rule;
  const domain = alternateDomain || new URL(url).hostname.replace(/^www\./, "");
  const text = html
    .replace(
      /<!--[\s\S]*?-->|<(script|style|template|noscript)\b[^>]*>[\s\S]*?<\/\1>/gi,
      " "
    )
    .replace(
      /<a\b[^>]*\bhref=["']mailto:([a-z]+@[a-z0-9.-]+)(?:\?[^"']*)?["'][^>]*>([\s\S]*?)<\/a>/gi,
      " $2 $1 "
    )
    .replace(/<[^>]+>|&nbsp;|&#160;/gi, " ")
    .replace(/&#(?:39|x27);|&apos;/gi, "'")
    .replace(/&rsquo;|&#8217;/gi, "’")
    .replace(/\s+/g, " ");
  if (
    /not (?:currently )?accepting|no longer accepting|applications? closed|no solicitations?|do not (?:contact|email)|inscriptions fermées|aucune sollicitation/i.test(
      text
    )
  )
    return;
  // Match only the reviewed business inbox, never arbitrary page contacts.
  const email = role + "@" + domain;
  const recipient = new RegExp(
    "(?:^|\\s)" + email.replace(/\./g, "\\.") + "(?=$|[\\s,;()]|\\.(?:\\s|$))",
    "gi"
  );
  for (const m of text.matchAll(recipient)) {
    if (context.test(text.slice(Math.max(0, m.index! - 450), m.index)))
      return email;
  }
}
type Partner = {
  name: string;
  city: string;
  province: string;
  url: string;
  checked: number;
  expiresOn?: string;
  verifiedOn?: string;
  email?: string;
  state: string;
};
function vendorMessage(p: Partner, fr: boolean) {
  let title = fr
    ? "Inscription comme fournisseur de services"
    : "Vendor requirements for door repairs and maintenance";
  let text = fr
    ? "FixMyDoor Services propose des réparations de portes et de petits travaux d’entretien. Pourriez-vous nous indiquer les étapes d’inscription et les justificatifs requis pour votre secteur ?"
    : "FixMyDoor Services handles door repairs, furniture assembly and minor maintenance. We confirm local availability before committing to a visit. What are your insurance and registration requirements for service providers in " +
      p.city +
      "?";
  let requirement: [string, string] | undefined;
  switch (p.url) {
    case "https://ridgely.ca/providers":
      title = "Provider requirements for minor repairs on PEI";
      text =
        "FixMyDoor Services is interested in furniture assembly and minor repair requests in Charlottetown. Do you accept applications from service companies, and what local availability and insurance do you require?";
      break;
    case "https://www.nlhc.nl.ca/source-list-applications/":
      title = "Contractor source list application – FixMyDoor Services";
      text =
        "Please find our completed source list application attached. We would appreciate confirmation of receipt and any next steps for the trades and areas indicated on our form.";
      requirement = [
        "Applications only. Complete the official source list form, check eligibility and attach it before sending.",
        "Candidatures seulement. Vérifiez votre admissibilité, remplissez le formulaire officiel et joignez-le avant l’envoi.",
      ];
      break;
    case "https://rrap.ca/supplier/":
      title = "Question about supplier membership on PEI";
      text =
        "We’re reviewing your paid supplier membership for FixMyDoor Services. Can a repair company apply before establishing regular coverage on the Island? What local coverage and insurance do you require?";
      break;
    case "https://www.cfsj.qc.ca/devenir-fournisseur/":
      title =
        "Présentation de FixMyDoor Services pour votre fichier de fournisseurs";
      text =
        "FixMyDoor Services effectue des réparations et des ajustements de portes ainsi que de petits travaux d’entretien. Nous vérifions la disponibilité locale avant chaque intervention. Pourriez-vous nous préciser les documents à fournir pour inscrire notre entreprise dans ces catégories ?";
      break;
    case "https://torontohousing.ca/partner-tchc/procurement-opportunities":
      title = "General vendor registration question";
      text =
        "What is the registration process for firms interested in future door repair and minor maintenance contracts? We would like to review your eligibility requirements before applying.";
      break;
    case "https://www.keilty.com/vendors":
      title = "Ontario trade partner enquiry";
      text =
        "FixMyDoor Services handles door repairs and minor property maintenance. We’re expanding our technician network across Canada. Are you considering new trade partners in Ontario, and which cities and qualifications should we prioritise?";
      break;
    case "https://prefectpsi.ca/vendor-categories/":
      title = "Trade category for door repairs";
      text =
        "We’re reviewing your Metro Vancouver vendor categories for FixMyDoor Services. Which category covers door alignment, hinge repairs and hardware replacement, and what local qualifications do you require?";
      break;
    case "https://www.rentalcarepros.com/vendors.html":
      title = "Vendor Application – FixMyDoor Services";
      text =
        "Please review our vendor application for door repairs and minor property maintenance. We would appreciate confirmation of the next steps for your Calgary network.";
      requirement = [
        "Apply only if eligible. Attach WCB, insurance and any required trade certificates in your mail app.",
        "Vérifiez votre admissibilité. Joignez les attestations WCB, l’assurance et les certificats de métier requis dans votre messagerie.",
      ];
      break;
    case "https://www.aspirepeakproperties.com/vendors-needed":
      title = "Company information – FixMyDoor Services";
      text =
        "Please review our company information for your property maintenance network. We would be pleased to discuss your requirements for door adjustments and minor repair work.";
      requirement = [
        "Check your eligibility and attach the required company information sheet in your mail app.",
        "Vérifiez votre admissibilité et joignez la fiche de présentation requise dans votre messagerie.",
      ];
      break;
    case "https://www.citysearchcalgary.com/opportunities/vetted-vendor-partners":
      title = "Vetted vendor application documents – FixMyDoor Services";
      text =
        "Please find the supporting documents for our vendor application. Kindly confirm whether you need any other documents for your review.";
      requirement = [
        "Supporting documents only. Complete the vendor form first, then attach the requested documents before sending.",
        "Pièces justificatives seulement. Remplissez le formulaire, puis joignez les documents demandés avant l’envoi.",
      ];
      break;
  }
  return {
    title,
    body: fr
      ? "Bonjour,\n\n" + text + "\n\nMerci,"
      : "Hello " + p.name + " team,\n\n" + text + "\n\nThank you,",
    requirement,
  };
}

export function partnerDraft(p: Partner, now = Date.now()) {
  const { email } = p;
  if (
    (p.expiresOn && !(Date.parse(p.expiresOn) > now)) ||
    (p.verifiedOn &&
      !(
        Date.parse(p.verifiedOn) >= now - 14 * 86400000 &&
        Date.parse(p.verifiedOn) <= now
      )) ||
    !email ||
    /[\x00-\x1f\x7f]|%0[ad]|@|https?:/i.test(p.name + p.city) ||
    !Number.isFinite(p.checked) ||
    p.checked > now ||
    now - p.checked > 26 * 3600000 ||
    p.state !== "matched" ||
    !z.email().safeParse(email).success ||
    !/^[a-z][a-z0-9._-]*@[a-z0-9.-]+$/i.test(email)
  )
    return;
  const fr =
    p.url === "https://www.cfsj.qc.ca/devenir-fournisseur/" ||
    regionalLanguage(p.city, p.province) === "fr";
  const id = hash(email.toLowerCase());
  const { title, body, requirement } = vendorMessage(p, fr);
  return {
    email,
    fr,
    title,
    body,
    id,
    requirement,
    revision: hash(JSON.stringify([id, p.url, title, body, requirement])),
  };
}
const action = z
  .object({
    id: z.string().regex(/^[a-f0-9]{64}$/),
    revision: z.string().regex(/^[a-f0-9]{64}$/),
    action: z.enum(["reserve", "release", "sent"]),
    documentsReady: z.literal(true).optional(),
  })
  .strict();
const entityType = "PartnerEnquiry";
export async function partnerRows<T extends Partner>(rows: T[], actor: string) {
  const drafts = rows.map(row => partnerDraft(row));
  const ids = drafts.flatMap(d => (d ? [d.id] : []));
  const states = ids.length
    ? await prisma.auditEvent.findMany({
        where: {
          id: {
            in: ids.flatMap(id => [
              "partner-" + id,
              "stop-" + id,
              "invite-" + id,
            ]),
          },
        },
        select: { id: true, actorId: true, action: true, metadata: true },
      })
    : [];
  const history = new Map(states.map(s => [s.id, s]));
  const seen = new Set<string>();
  return rows.map(({ email, ...r }, i) => {
    const d = drafts[i];
    if (
      !d ||
      seen.has(d.id) ||
      history.has("stop-" + d.id) ||
      history.has("invite-" + d.id)
    )
      return { ...r, partner: undefined };
    seen.add(d.id);
    const status = history.get("partner-" + d.id);
    return {
      ...r,
      partner: {
        ...d,
        changed: status?.action === "HELD" && status.metadata !== d.revision,
        status:
          status?.action === "SENT"
            ? "SENT"
            : status?.action === "HELD"
              ? status.actorId === actor
                ? "MINE"
                : "HELD"
              : "READY",
      },
    };
  });
}

export function registerPartners(
  app: Express,
  route: string,
  load: () => Promise<Partner[]>
) {
  app.post(route + "/partner", async (req, res) => {
    const actorId = req.session?.adminId;
    const parsed = action.safeParse(req.body);
    if (!actorId || !req.is("application/json") || !parsed.success)
      return void res.sendStatus(400);
    const { id, revision, action: choice } = parsed.data;
    const key = "partner-" + id;
    try {
      const draft = (await load())
        .map(row => partnerDraft(row))
        .find(d => d?.id === id && d.revision === revision);
      if (!draft && choice === "reserve") return void res.sendStatus(409);
      if (
        parsed.data.documentsReady &&
        (choice !== "reserve" || !draft?.requirement)
      )
        return void res.sendStatus(400);
      if (
        choice === "reserve" &&
        draft?.requirement &&
        !parsed.data.documentsReady
      )
        return void res.sendStatus(409);
      const ok = await prisma.$transaction(async tx => {
        const previous = await tx.auditEvent.findUnique({ where: { id: key } });
        if (choice === "reserve") {
          if (previous && previous.action !== "RELEASED") return false;
          if (
            await tx.auditEvent.count({
              where: { id: { in: ["stop-" + id, "invite-" + id] } },
            })
          )
            return false;
          const data = {
            actorType: "admin",
            actorId,
            entityType,
            entityId: id,
            action: "HELD",
            metadata: revision,
            createdAt: new Date(),
          };
          if (!previous)
            await tx.auditEvent.create({ data: { id: key, ...data } });
          else await tx.auditEvent.update({ where: { id: key }, data });
          return true;
        }
        if (
          previous?.action !== "HELD" ||
          previous.actorId !== actorId ||
          (choice === "sent"
            ? previous.metadata !== revision
            : !draft && previous.metadata !== revision)
        )
          return false;
        await tx.auditEvent.update({
          where: { id: key },
          data: {
            action: choice === "release" ? "RELEASED" : "SENT",
            createdAt: new Date(),
          },
        });
        return true;
      });
      if (!ok) return void res.sendStatus(409);
      res.json({ ok: true });
    } catch {
      res.sendStatus(503);
    }
  });
}
