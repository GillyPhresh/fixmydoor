import { createHash } from "node:crypto";
import type { Express, RequestHandler } from "express";
import { prisma } from "./prisma";
import { managers } from "./auth";
import { dayKey } from "../shared/workday";
import { isStagingMode } from "./staging";
import { z } from "zod";
import { createSign } from "node:crypto";
const zone = "America/Toronto",
  today = () => dayKey(new Date(), zone);
export async function brief() {
  const date = today();
  const [pending, unread, due, failed, failedBilling, logins, quotes, surveys] =
    await Promise.all([
      prisma.booking.count({ where: { status: "PENDING" } }),
      prisma.supportMessage.count({ where: { staff: false, readAt: null } }),
      prisma.operationsTask.count({
        where: { done: false, due: { lte: date } },
      }),
      prisma.bookingNotice.count({ where: { state: "failed" } }),
      prisma.billingNotice.count({ where: { state: "failed" } }),
      prisma.auditEvent.count({
        where: {
          action: "LOGIN_FAILED",
          entityType: "SignIn",
          createdAt: { gte: new Date(Date.now() - 86400000) },
        },
      }),
      prisma.quotation.findMany({
        where: {
          status: "SENT",
          expiresOn: { gte: date },
          createdAt: { lte: new Date(Date.now() - 72 * 3600000) },
        },
        select: { id: true, description: true, expiresOn: true },
        orderBy: { expiresOn: "asc" },
        take: 40,
      }),
      prisma.job.findMany({
        where: {
          status: "COMPLETED",
          completedAt: { gte: new Date(Date.now() - 30 * 86400000) },
        },
        select: { id: true, reference: true },
        take: 100,
        orderBy: { completedAt: "desc" },
      }),
    ]);
  const done = new Set(
    (
      await prisma.auditEvent.findMany({
        where: {
          entityType: "JobReceipt",
          entityId: { in: surveys.map(j => j.id) },
        },
        select: { entityId: true },
      })
    ).map(r => r.entityId)
  );
  return {
    date,
    pending,
    unread,
    due,
    failed: failed + failedBilling,
    logins,
    quotes,
    surveys: surveys.filter(j => !done.has(j.id)),
  };
}
async function snapshot() {
  const date = today(),
    id = "brief-" + date;
  if (
    Number(
      new Intl.DateTimeFormat("en-GB", {
        timeZone: zone,
        hour: "2-digit",
        hourCycle: "h23",
      }).format(new Date())
    ) < 7 ||
    (await prisma.auditEvent.findUnique({ where: { id } }))
  )
    return;
  const { pending, unread, due, failed, logins } = await brief();
  await prisma.auditEvent.upsert({
    where: { id },
    update: {},
    create: {
      id,
      actorId: "daily",
      actorType: "SYSTEM",
      action: "SUMMARY",
      entityType: "BusinessDay",
      entityId: date,
      metadata: JSON.stringify({ pending, unread, due, failed, logins }),
    },
  });
}
export async function command(q: string) {
  const [stats, people, admins, events, history, offers, referrals] = await Promise.all([
    brief(),
    prisma.customer.findMany({
      where: {
        OR: [
          { name: { contains: q } },
          { email: { contains: q } },
          { phone: { contains: q } },
        ],
      },
      select: {
        id: true,
        name: true,
        category: true,
        _count: {
          select: { bookings: true, properties: true, quotations: true },
        },
      },
      orderBy: { createdAt: "desc" },
      take: 20,
    }),
    prisma.admin.findMany({ select: { id: true, username: true } }),
    prisma.auditEvent.findMany({
      where: {
        actorType: { in: ["ADMIN", "admin", "staff", "MANAGEMENT"] },
        action: { contains: q },
      },
      orderBy: { createdAt: "desc" },
      select: {
        actorId: true,
        createdAt: true,
        action: true,
        entityType: true,
      },
      take: 40,
    }),
    prisma.auditEvent.findMany({
      where: { entityType: "BusinessDay" },
      take: 7,
      orderBy: { createdAt: "desc" },
    }),
    prisma.auditEvent.findMany({
      where: { entityType: "Offer" },
      orderBy: { createdAt: "desc" },
      take: 30,
    }),
    prisma.booking.findMany({where:{message:{startsWith:"[Code: "}},select:{id:true,message:true,createdAt:true,status:true},orderBy:{createdAt:"desc"},take:50}),
  ]);
  return {
    ...stats,
    referrals: referrals.flatMap(({message,...b})=>{
      const code=message?.match(/^\[Code: ([A-Z0-9-]{4,24})\]/)?.[1];
      return code?[{...b,code}]:[];
    }),
    people: people.map(p => ({
      ...p,
      referral:
        "FMD-" +
        createHash("sha256")
          .update("referral:" + p.id)
          .digest("hex")
          .slice(0, 12)
          .toUpperCase(),
    })),
    events: events.map(({ actorId, ...e }) => ({
      ...e,
      role:
        managers.get(admins.find(a => a.id === actorId)?.username ?? "")
          ?.title ?? "Staff",
    })),
    history: history.map(h => ({
      date: h.entityId,
      ...JSON.parse(h.metadata),
    })),
    offers: offers.map(o => JSON.parse(o.metadata)),
    n8n: !isStagingMode && (process.env.FMD_N8N_REPORT_KEY?.length ?? 0) >= 32,
  };
}
export const offerSchema = z
  .object({
    code: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z0-9-]{4,24}$/),
    percent: z.number().int().min(1).max(100),
    expires: z.iso.date(),
  })
  .strict();
async function searchStats() {
  const raw = process.env.FMD_GSC_SERVICE_ACCOUNT;
  if (!raw || isStagingMode) return null;
  const { client_email, private_key } = JSON.parse(raw);
  const iat = Math.floor(Date.now() / 1000),
    aud = "https://oauth2.googleapis.com/token";
  const part = (v: object) =>
    Buffer.from(JSON.stringify(v)).toString("base64url");
  const payload =
    part({ alg: "RS256", typ: "JWT" }) +
    "." +
    part({
      iss: client_email,
      scope: "https://www.googleapis.com/auth/webmasters.readonly",
      aud,
      iat,
      exp: iat + 600,
    });
  const assertion =
    payload +
    "." +
    createSign("RSA-SHA256").update(payload).sign(private_key, "base64url");
  const token = await fetch(aud, {
    method: "POST",
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
    signal: AbortSignal.timeout(8000),
  });
  if (!token.ok) throw Error("Authorization failed");
  const date = (n: number) =>
    new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);
  const result = await fetch(
    "https://www.googleapis.com/webmasters/v3/sites/sc-domain%3Afixmydoor.ca/searchAnalytics/query",
    {
      method: "POST",
      headers: {
        Authorization: "Bearer " + (await token.json()).access_token,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        startDate: date(30),
        endDate: date(3),
        dimensions: ["page"],
        rowLimit: 10,
      }),
      signal: AbortSignal.timeout(8000),
    }
  );
  if (!result.ok) throw Error("Search unavailable");
  return (await result.json()).rows ?? [];
}
export function registerCommand(app: Express, auth: RequestHandler) {
  const run = () =>
    snapshot().catch(() => console.warn("Daily summary unavailable"));
  run();
  setInterval(run, 900000).unref();
  const path = "/api/admin/command";
  app.get(path, auth, async (req, res, next) => {
    try {
      res.set("Cache-Control", "no-store").json(
        await command(
          String(req.query.q ?? "")
            .trim()
            .slice(0, 80)
        )
      );
    } catch (e) {
      next(e);
    }
  });
  app.get(path + "/search", auth, async (req, res) => {
    try {
      res.set("Cache-Control", "no-store").json({ rows: await searchStats() });
    } catch {
      res.sendStatus(503);
    }
  });
  app.get(path+"/offers/:code",auth,async(req,res,next)=>{
    try{
      const code=String(req.params.code).toUpperCase();
      const row=await prisma.auditEvent.findFirst({where:{entityType:"Offer",id:"offer-"+code}});
      const offer=offerSchema.safeParse(row&&JSON.parse(row.metadata));
      if(!offer.success||offer.data.expires<today()){res.sendStatus(404);return}
      res.set("Cache-Control","no-store").json(offer.data);
    }catch(err){next(err)}
  });
  app.post(path + "/offers", auth, async (req, res, next) => {
    const parsed = offerSchema.safeParse(req.body);
    if (
      !req.is("application/json") ||
      !parsed.success ||
      parsed.data.expires < today()
    ) {
      res.sendStatus(400);
      return;
    }
    try {
      const offer = parsed.data;
      await prisma.auditEvent.create({
        data: {
          id: "offer-" + offer.code,
          entityType: "Offer",
          entityId: offer.code,
          action: "OFFER_CREATED",
          actorType: "ADMIN",
          actorId: req.session.adminId!,
          metadata: JSON.stringify(offer),
        },
      });
      res.sendStatus(201);
    } catch (e: any) {
      if (e.code === "P2002") res.sendStatus(409);
      else next(e);
    }
  });
}
