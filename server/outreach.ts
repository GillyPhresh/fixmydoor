import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import type { Express, RequestHandler } from "express";
import { prisma } from "./prisma";
import { isStagingMode } from "./staging";
import { zoneFor } from "../shared/appointment";
import { provinces } from "../shared/regions";
import { card, escapeMail } from "./mail-design";
import {registerReplies} from "./lead-replies";
import {collect,registerSignals} from "./management-signals";
import {registerDiscovery} from "./discovery";
import {market} from "./market";
import {startDaily,dailyState,registerDaily} from "./opportunity-worker";
import { signals } from "./tenders";
import rateLimit from "express-rate-limit";

const hash = (s: string) => createHash("sha256").update(s).digest("hex");
export function recipientKey(email: string) {
  const [local, host] = email.trim().toLowerCase().split("@");
  return hash(
    ["gmail.com", "googlemail.com"].includes(host)
      ? local.split("+")[0].replaceAll(".", "") + "@gmail.com"
      : email.trim().toLowerCase()
  );
}
const reply = "booking@fixmydoor.ca",
  base = "https://www.fixmydoor.ca";
const postal = () => process.env.FMD_MARKETING_POSTAL_ADDRESS?.trim() || "";
function ready() {
  return (
    !isStagingMode &&
    process.env.NODE_ENV === "production" &&
    process.env.RAILWAY_SERVICE_ID === "3f70cb91-a528-4931-80b3-5b2e47839a48" &&
    process.env.FMD_APPROVED_OUTREACH === "true" &&
    !!process.env.FMD_MARKETING_RESEND_KEY &&
    postal().length >= 14 &&
    !postal().includes("@") &&
    /[a-z]\d[a-z] ?\d[a-z]\d/i.test(postal())
  );
}
export const interest = z
  .object({
    topic: z.enum(["home", "business", "trade"]),
    province: z.enum(provinces),
    fr: z.boolean(),
  })
  .strict();
type Interest = z.infer<typeof interest>;
export function draft({ topic, fr, province }: Interest) {
  const t = (a: string, b: string) => (fr ? b : a);
  const trade = topic === "trade",
    business = topic === "business";
  const title = trade
    ? t(
        "Bring your repair skills to FixMyDoor",
        "Mettez vos compétences au service de FixMyDoor"
      )
    : business
      ? t(
          "Getting a property ready for the next tenant?",
          "Un logement à préparer pour la prochaine location?"
        )
      : t(
          "A door that sticks? Let’s take a look.",
          "Une porte qui coince? Regardons ensemble."
        );
  const body = trade
    ? t(
        "Tell us about the repairs you handle and where you work. We review qualifications before offering assignments. Know a skilled colleague? Share our application link.",
        "Parlez-nous de votre métier et de votre secteur. Nous vérifions les qualifications avant de proposer des mandats. Partagez le lien avec un collègue qualifié."
      )
    : (business
        ? t(
            "Plan door adjustments, furniture repairs and minor fixes between tenants.",
            "Planifiez les ajustements de portes et les petites réparations entre deux locations."
          )
        : t(
            "A photo of the gap around your door can help us understand why it rubs. Tell us what you’ve noticed.",
            "Une photo du contour de la porte peut aider à comprendre pourquoi elle frotte. Décrivez-nous le problème."
          )) +
      " " +
      (province === "QC"
        ? t(
            "Our team checks local availability across Canada. ",
            "Notre équipe vérifie les disponibilités locales partout au Canada. "
          )
        : "") +
      t(
        "For eligible repairs across Canada, book a video assessment for advice. You’ll see the price before paying. Know someone who needs help? Share our booking page.",
        "Au Canada, obtenez des conseils vidéo pour les réparations admissibles. Le prix est indiqué avant le paiement. Partagez notre page avec un proche qui en aurait besoin."
      );
  return {
    title,
    body,
    url:
      base +
      (trade ? "/technician-application" : "/request-a-repair?visit=remote"),
    button: trade
      ? t("Apply online", "Postuler en ligne")
      : t("Explore video advice", "Découvrir la consultation vidéo"),
  };
}
export function nextWindow(now: number, zone: string, minute: number) {
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: zone,
    hourCycle: "h23",
    hour: "2-digit",
    minute: "2-digit",
    weekday: "short",
  });
  for (
    let n = Math.ceil((now + 300000) / 60000) * 60000;
    n < now + 5 * 86400000;
    n += 60000
  ) {
    const parts = Object.fromEntries(
      fmt.formatToParts(n).map(p => [p.type, p.value])
    );
    if (
      !["Sat", "Sun"].includes(parts.weekday) &&
      parts.hour === "10" &&
      +parts.minute === minute
    )
      return n;
  }
  throw Error("Invalid window");
}
type Target = Interest & {
  name: string;
  email: string;
  customerId: string;
  consentId: string;
  key: string;
  zone: string;
  captured: string;
};
async function audience() {
  const eligible = await prisma.$queryRaw<
    {
      name: string;
      email: string;
      customerId: string;
      consentId: string;
      source: string;
      capturedAt: Date;
    }[]
  >`
 SELECT u.name,u.email,c.customerId,c.id AS consentId,c.source,c.capturedAt
 FROM CommunicationConsent c JOIN Customer u ON u.id=c.customerId
 JOIN PortalAccount p ON p.customerId=u.id AND p.kind='CUSTOMER' AND p.status='ACTIVE' AND lower(p.email)=lower(u.email)
 WHERE c.channel='EMAIL' AND c.purpose='MARKETING' AND c.granted=1 AND c.source LIKE 'OUTREACH1:%'
 AND NOT EXISTS (SELECT 1 FROM CommunicationConsent n WHERE n.customerId=u.id AND n.channel='EMAIL' AND n.purpose='MARKETING'
 AND (n.capturedAt>c.capturedAt OR (n.capturedAt=c.capturedAt AND n.granted=0)))
 AND NOT EXISTS (SELECT 1 FROM Booking b WHERE lower(b.email)=lower(u.email) AND b.emailOptOut=1)
 ORDER BY c.capturedAt DESC`;
  const map = new Map<string, Target>();
  for (const c of eligible) {
    if (!z.email().safeParse(c.email).success) continue;
    const key = recipientKey(c.email);
    if (map.has(key)) continue;
    const [_, bound, topic, province, lang] = c.source.split(":");
    const meta = interest.safeParse({ topic, province, fr: lang === "fr" });
    if (!meta.success || bound !== hash(c.email.trim().toLowerCase())) continue;
    map.set(key, {
      ...meta.data,
      key,
      name: c.name,
      email: c.email,
      customerId: c.customerId,
      consentId: c.consentId,
      zone: zoneFor(meta.data.province),
      captured: new Date(c.capturedAt).toISOString(),
    });
  }
  return map;
}
export function source(email: string, meta: Interest) {
  return [
    "OUTREACH1",
    hash(email.trim().toLowerCase()),
    meta.topic,
    meta.province,
    meta.fr ? "fr" : "en",
  ].join(":");
}
const record = (
  id: string,
  key: string,
  action: string,
  actorId: string,
  meta: object = {}
) => ({
  id,
  entityType: "Outreach",
  entityId: key,
  actorType: actorId === "worker" ? "system" : "admin",
  actorId,
  action,
  metadata: JSON.stringify(meta),
});
const signature = (t: Target) =>
  hash(JSON.stringify([t.consentId, draft(t), postal()]));
export async function outreachState() {
  const [people, events] = await Promise.all([
    audience(),
    prisma.auditEvent.findMany({
      where: { entityType: "Outreach" },
      select: {
        id: true,
        entityId: true,
        action: true,
        metadata: true,
        createdAt: true,
      },
    }),
  ]);
  const ids = new Set(events.map(x => x.id));
  const fresh = [...people.values()].filter(
    x =>
      !ids.has("invite-" + x.key) &&
      !ids.has("stop-" + x.key) &&
      !ids.has("person-" + x.customerId)
  );
  const queue = events
    .filter(
      e =>
        e.action === "APPROVED" &&
        !ids.has("claim-" + e.entityId) &&
        !ids.has("stop-" + e.entityId) &&
        !ids.has("cancel-" + e.entityId)
    )
    .map(e => ({
      ...(JSON.parse(e.metadata) as { due: number; revision: string }),
      key: e.entityId,
      created: +e.createdAt,
    }))
    .sort((a, b) => a.due - b.due);
  return { people, fresh, queue, events };
}
function render(t: Target, token: string) {
  const d = draft(t),
    stop = base + "/api/outreach/unsubscribe/" + token;
  const text = t.fr ? "Se désabonner" : "Unsubscribe";
  const msg = card(base, {
    ...d,
    contact: reply,
    fr: t.fr,
    tag: "FIXMYDOOR SERVICES",
    copy: d.body,
    extra:
      '<p style="font-size:14px">FixMyDoor Services · ' +
      escapeMail(postal()) +
      '<br><a href="' +
      stop +
      '">' +
      text +
      "</a></p>",
  });
  return {
    from: "FixMyDoor Services <" + reply + ">",
    reply_to: reply,
    to: [t.email],
    subject: d.title,
    html: msg.html,
    text:
      msg.text +
      "\nFixMyDoor Services · " +
      postal() +
      "\n" +
      text +
      " " +
      stop,
    headers: {
      "List-Unsubscribe": "<" + stop + ">",
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    },
  };
}
let running = false;
async function tick(immediate?:string) {
  if (!ready() || running) return;
  running = true;
  try {
    const { people, queue, events } = await outreachState();
    if (
      events.filter(
        x => x.action === "CLAIMED" && +x.createdAt > Date.now() - 86400000
      ).length >= 50
    )
      return;
    const item = immediate?queue.find(q=>q.key===immediate):queue[0];
    if (!item || item.due > Date.now()) return;
    const t = people.get(item.key);
    if (
      !t ||
      signature(t) !== item.revision ||
      Date.now() - item.created > 7 * 86400000
    ) {
      await prisma.auditEvent.create({
        data: record("cancel-" + item.key, item.key, "EXPIRED", "worker"),
      });
      return;
    }
    if (Date.now() - item.due > 3600000) {
      const due = nextWindow(
        Date.now(),
        t.zone,
        parseInt(item.key.slice(0, 4), 16) % 60
      );
      await prisma.auditEvent.update({
        where: { id: "invite-" + item.key },
        data: { metadata: JSON.stringify({ revision: item.revision, due }) },
      });
      return;
    }
    const token = randomBytes(32).toString("hex");
    await prisma.auditEvent.create({
      data: record("claim-" + t.key, t.key, "CLAIMED", "worker", {
        stop: hash(token),
      }),
    });
    let result = "REVIEW";
    try {
      const latest = (await audience()).get(t.key);
      if (
        !ready() ||
        !latest ||
        signature(latest) !== item.revision ||
        (await prisma.auditEvent.count({
          where: { id: { in: ["stop-" + t.key, "cancel-" + t.key] } },
        }))
      )
        result = "BLOCKED";
      else {
        const r = await fetch("https://api.resend.com/emails", {
          method: "POST",
          redirect: "error",
          signal: AbortSignal.timeout(12000),
          headers: {
            Authorization: "Bearer " + process.env.FMD_MARKETING_RESEND_KEY,
            "Content-Type": "application/json",
            "Idempotency-Key": "welcome-" + t.key,
          },
          body: JSON.stringify(render(latest, token)),
        });
        if (r.ok && ((await r.json()) as { id?: string }).id)
          result = "ACCEPTED";
      }
    } catch {}
    await prisma.auditEvent.create({
      data: record("result-" + t.key, t.key, result, "worker"),
    });
  } finally {
    running = false;
  }
}
export function registerOutreach(app: Express, staff: RequestHandler) {
  const limit = rateLimit({ windowMs: 60000, max: 60 });
  const route = "/api/admin/outreach";
  app.use(route, staff, limit, (_, res, next) => {
    res.set("Cache-Control", "private, no-store");
    next();
  });
  registerReplies(app,route);
  registerSignals(app,route+"/updates");
  registerDiscovery(app,route+"/discovery");
  registerDaily(app,route);
  app.get(route+"/market",async (req,res)=>{
    try{
      res.json(await market(req.session?.adminId,await dailyState()));
    }catch{res.sendStatus(503)}
  });
  app.get(route+"/alerts",(_,res)=>{
    const feed=signals();
    res.json({ids:feed.failed?[]:feed.rows.map(r=>r.id),loading:feed.loading});
  });
  app.get(route, async (_, res) => {
    try {
      const { fresh, queue, events, people } = await outreachState();
      res.json({
        feed: signals(),
        ready: ready(),
        postal: postal() || null,
        reply,
        people: fresh
          .slice(0, 200)
          .map(t => ({ ...t, draft: draft(t), revision: signature(t) })),
        total: fresh.length,
        queue: queue
          .slice(0, 50)
          .map(({ key, due }) => ({ key, due, name: people.get(key)?.name })),
        accepted: events.filter(e => e.action === "ACCEPTED").length,
        review: events.filter(e => e.action === "REVIEW").length,
        samples: ["home", "business", "trade"].flatMap(topic =>
          [false, true].map(fr => ({
            topic,
            fr,
            ...draft({ topic, province: "QC", fr } as Interest),
          }))
        ),
      });
    } catch {
      res.sendStatus(503);
    }
  });
  app.post(route, async (req, res) => {
    const input = z
      .object({
        action: z.enum(["approve", "cancel","send"]),
        targets: z
          .array(
            z.object({
              key: z.string().regex(/^[a-f0-9]{64}$/),
              revision: z.string().max(64),
            })
          )
          .min(1)
          .max(50),
      })
      .safeParse(req.body);
    if (!input.success || !req.is("application/json") || !req.session?.adminId)
      return res.sendStatus(400);
    const { action, targets } = input.data;
    if(action==="send"&&targets.length!==1)return res.sendStatus(400);
    if (action !== "cancel" && !ready()) return res.sendStatus(409);
    try {
      const { fresh, queue } = await outreachState();
      const list = targets.flatMap(({ key, revision }) => {
        if (action === "cancel") {
          if (!queue.some(e => e.key === key)) throw Error();
          return [
            record("cancel-" + key, key, "CANCELLED", req.session.adminId!),
          ];
        }
        const t = fresh.find(e => e.key === key);
        if (!t || signature(t) !== revision) throw Error();
        const due = action==='send'?Date.now():nextWindow(
          Date.now(),
          t.zone,
          parseInt(key.slice(0, 4), 16) % 60
        );
        return [
          record("invite-" + key, key, "APPROVED", req.session.adminId!, {
            revision,
            due,
          }),
          record(
            "person-" + t.customerId,
            key,
            "RESERVED",
            req.session.adminId!
          ),
        ];
      });
      await prisma.$transaction(list.map(data=>prisma.auditEvent.create({data})));
      if(action==="send"){
        await tick(targets[0].key).catch(()=>{});
        const delivery=await prisma.auditEvent.findUnique({where:{id:"result-"+targets[0].key}});
        return res.status(202).json({status:delivery?.action||"QUEUED"});
      }
      res.sendStatus(201);
    } catch {
      res.sendStatus(409);
    }
  });
  const path = "/api/outreach/unsubscribe/:token";
  app.get(path, (_, res) =>
    res
      .set({ "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" })
      .send(
        '<meta name="viewport" content="width=device-width"><h1>FixMyDoor Services</h1><form method="post"><button>Unsubscribe / Se désabonner</button></form>'
      )
  );
  app.post(path, async (req, res) => {
    if (!/^[a-f0-9]{64}$/.test(req.params.token)) return res.sendStatus(404);
    try {
      const entry = await prisma.auditEvent.findFirst({
        where: {
          entityType: "Outreach",
          action: "CLAIMED",
          metadata: JSON.stringify({ stop: hash(req.params.token) }),
        },
      });
      if (!entry) return res.sendStatus(404);
      const id = "stop-" + entry.entityId;
      await prisma.$transaction(async tx=>{
        if(await tx.auditEvent.findUnique({where:{id}}))return;
        const owner=await tx.auditEvent.findFirst({where:{entityType:"Outreach",entityId:entry.entityId,action:"RESERVED"}});
        await tx.auditEvent.create({data:record(id,entry.entityId,"UNSUBSCRIBED","worker")});
        if(owner)await tx.communicationConsent.create({data:{customerId:owner.id.slice(7),channel:"EMAIL",purpose:"MARKETING",granted:false,source:"ONE_CLICK"}});
      });
      res.send("Unsubscribed from FixMyDoor offers. Désabonnement confirmé.");
    } catch {
      res.sendStatus(503);
    }
  });
  if (process.env.NODE_ENV === "production" && !isStagingMode) {
    let polling=false;
    const monitor=async()=>{
      if(polling)return;
      polling=true;
      try{const {fresh}=await outreachState();await collect(signals(),fresh.map(t=>t.key))}
      catch{console.warn("Management signal check delayed")}finally{polling=false}
    };
    startDaily();
    void monitor();
    setInterval(() => {
      void monitor();
      void tick().catch(() => console.warn("Outreach check failed"));
    }, 60000).unref();
  }
}
