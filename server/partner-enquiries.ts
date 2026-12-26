import { createHash } from "node:crypto";
import { z } from "zod";
import { prisma } from "./prisma";
import { regionalLanguage } from "../shared/upcoming";
import type { Express } from "express";

const hash = (s: string) => createHash("sha256").update(s).digest("hex");
// Only explicitly invited vendor enquiries on the reviewed page. A footer,
// search snippet, unrelated mailbox or registration form does not qualify.
const rules = new Map<string, [string, RegExp]>([
  [
    "https://hawksfs.ca/vendor/",
    ["vendors", /questions\?\s*reach us directly\s*:\s*$/i],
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
  const [role, context] = rule;
  const domain =
    url === "https://hawksfs.ca/vendor/"
      ? "hawksfs.com"
      : new URL(url).hostname.replace(/^www\./, "");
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
    .replace(/\s+/g, " ");
  if (
    /not (?:currently )?accepting|no longer accepting|applications? closed|no solicitations?|do not (?:contact|email)|inscriptions fermées|aucune sollicitation/i.test(
      text
    )
  )
    return;
  for (const m of text.matchAll(
    /(?:^|\s)((?:vendors|maintenance|procurement|info)@[a-z0-9.-]*[a-z])(?=$|[\s,;()]|\.(?:\s|$))/gi
  )) {
    const email = m[1].toLowerCase();
    if (
      email === role + "@" + domain &&
      context.test(text.slice(Math.max(0, m.index! - 450), m.index))
    )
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
export function partnerDraft(p: Partner, now = Date.now()) {
  const { email } = p;
  if (
    (p.expiresOn && Date.parse(p.expiresOn) <= now) ||
    (p.verifiedOn && Date.parse(p.verifiedOn) < now - 14 * 86400000) ||
    !email ||
    /[\x00-\x1f\x7f]|%0[ad]|@|https?:/i.test(p.name + p.city) ||
    !Number.isFinite(p.checked) ||
    p.checked > now ||
    now - p.checked > 26 * 3600000 ||
    p.state !== "matched" ||
    !z.email().safeParse(email).success
  )
    return;
  const fr = regionalLanguage(p.city, p.province) === "fr";
  const id = hash(email.toLowerCase());
  const local = p.province === "CA" || fr;
  const title = fr
    ? "Inscription comme fournisseur à Montréal"
    : local
      ? "Vendor coverage in Montréal"
      : "Future vendor eligibility in " + p.city;
  const body = fr
    ? "Bonjour,\n\nFixMyDoor Services effectue des réparations de portes et de petits travaux d’entretien à Montréal. Quelles sont les exigences en matière d’assurance et les étapes pour devenir fournisseur auprès de votre équipe ?\n\nMerci,"
    : "Hello " +
      p.name +
      " team,\n\n" +
      (local
        ? "FixMyDoor Services handles door repairs and minor maintenance in Montréal. Do you currently accept vendors for that area? If so, could you share the insurance requirements and next steps?"
        : "We saw your vendor information for " +
          p.city +
          ". Our on-site team currently serves Montréal only. Before recruiting local technicians, could we check what qualifications and coverage you require for future applicants? We are not offering local dispatch at this time.") +
      "\n\nThank you,";
  return {
    email,
    fr,
    title,
    body,
    id,
    revision: hash(JSON.stringify([id, p.url, title, body])),
  };
}
const action = z
  .object({
    id: z.string().regex(/^[a-f0-9]{64}$/),
    revision: z.string().regex(/^[a-f0-9]{64}$/),
    action: z.enum(["reserve", "release", "sent"]),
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
        select: { id: true, actorId: true, action: true },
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
      return r;
    seen.add(d.id);
    const status = history.get("partner-" + d.id);
    return {
      ...r,
      partner: {
        ...d,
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
          (!draft && previous.metadata !== revision)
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
