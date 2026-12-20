import { createRequire } from "node:module";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createHash, createHmac, ECDH } from "node:crypto";
import type { Express, RequestHandler } from "express";
import rateLimit from "express-rate-limit";
import { prisma } from "./prisma";
import { managers } from "./auth";
import { isStagingMode } from "./staging";
import { emailService } from "./email";
import { toBooking } from "./bookings";
const push = createRequire(import.meta.url)("web-push");
const live = () =>
  process.env.NODE_ENV === "production" &&
  !isStagingMode &&
  process.env.RAILWAY_SERVICE_ID === "3f70cb91-a528-4931-80b3-5b2e47839a48";
function keys() {
  if (!live()) return null;
  const path = "/data/.booking-alerts.json";
  if (!existsSync(path))
    writeFileSync(path, JSON.stringify(push.generateVAPIDKeys()), {
      flag: "wx",
      mode: 0o600,
    });
  return JSON.parse(readFileSync(path, "utf8"));
}
export function validEndpoint(endpoint: unknown) {
  if (typeof endpoint !== "string" || endpoint.length > 2048) return false;
  try {
    const url = new URL(endpoint);
    return (
      url.protocol === "https:" &&
      !url.port &&
      !url.username &&
      !url.password &&
      !url.hash &&
      url.pathname.length > 5 &&
      ([
        "fcm.googleapis.com",
        "updates.push.services.mozilla.com",
        "web.push.apple.com",
      ].includes(url.hostname) ||
        /^[a-z0-9-]+\.notify\.windows\.com$/.test(url.hostname))
    );
  } catch {
    return false;
  }
}
async function deliver(
  device: { endpoint: string; keys: string; adminId: string; stamp: string },
  booking?: string, notice?: string
) {
  const vapid = keys();
  if (!vapid || !validEndpoint(device.endpoint)) return false;
  const admin = await prisma.admin.findUnique({
    where: { id: device.adminId },
  });
  const where = {
    endpoint: device.endpoint,
    adminId: device.adminId,
    stamp: device.stamp,
  };
  if (
    !admin ||
    !managers.has(admin.username) ||
    createHash("sha256")
      .update(admin.username + ":" + admin.password)
      .digest("hex") !== device.stamp
  ) {
    await prisma.managementDevice.deleteMany({ where });
    return false;
  }
  for (let i = 0; i < 3; i++) {
    try {
      await push.sendNotification(
        { endpoint: device.endpoint, keys: JSON.parse(device.keys) },
        JSON.stringify({ booking: booking || null, notice, proof:notice ? receipt(notice,vapid.privateKey):undefined }),
        {
          ...(booking?{topic:createHash("sha256").update("booking:"+booking).digest("base64url").slice(0,32)}:{}),
          TTL: booking?3600:120,
          urgency: "high",
          timeout: 9000,
          vapidDetails: { subject: "mailto:booking@fixmydoor.ca", ...vapid },
        }
      );
      return true;
    } catch (e: any) {
      console.warn("Management push attempt failed",Number(e.statusCode)||"network");
      if ([404, 410].includes(e.statusCode))
        await prisma.managementDevice.deleteMany({ where });
      if (e.statusCode && e.statusCode < 500 && e.statusCode !== 429) break;
      if (i < 2) await new Promise(r => setTimeout(r, 1500 * (i + 1)));
    }
  }
  console.warn("Management push not accepted");
  return false;
}
const receipt=(id:string,key:string)=>createHmac("sha256",key).update("push-receipt:"+id).digest("hex");
const digest = (value:string)=>createHash("sha256").update(value).digest("hex");
export async function alertManagers(bookingId: string) {
  if (!live()) return;
  const devices = await prisma.managementDevice.findMany({select:{endpoint:true,stamp:true}});
  const targets = [
    ...Array.from(managers.keys(),email=>["EXEC_EMAIL",digest(email)]),
    ...devices.map(d=>["EXEC_PUSH",digest(d.endpoint+"|"+d.stamp)])
  ];
  // Each destination retries independently. Never store subscription URLs in the activity log.
  const jobs = targets.map(([status,target])=>({
    bookingId,status,id:digest(bookingId+"|"+status+"|"+target)
  }));
  await prisma.$transaction(jobs.map(data=>prisma.bookingNotice.upsert({where:{id:data.id},create:data,update:{}})));
  await Promise.all(jobs.map(job=>handleNotice(job.id)));
}
async function sendManager(job:{id:string;bookingId:string;status:string}){
  const matches=(target:string)=>job.id===digest(job.bookingId+"|"+job.status+"|"+digest(target));
  if(job.status==="EXEC_EMAIL"){
    const email=Array.from(managers.keys()).find(matches);
    return email ? emailService.sendExecutiveAlert(email,job.bookingId,job.id) : null;
  }
  const device=(await prisma.managementDevice.findMany()).find(d=>matches(d.endpoint+"|"+d.stamp));
  return device ? deliver(device,job.bookingId,job.id) : null;
}
export function registerAlerts(app: Express, auth: RequestHandler) {
  app.post("/api/push/received",rateLimit({windowMs:60000,max:120}),async(req,res,next)=>{
    try{
      const {notice,proof}=req.body??{};
      const key=keys()?.privateKey;
      if(!key||typeof notice!=="string"||!/^([0-9a-f]{64})$/.test(notice)||receipt(notice,key)!==proof)return res.sendStatus(400);
      await prisma.bookingNotice.updateMany({where:{id:notice,status:"EXEC_PUSH",attempts:{gt:0}},data:{state:"received"}});
      res.sendStatus(204);
    }catch(e){next(e)}
  });
  const limited = rateLimit({ windowMs: 60000, max: 12 });
  app.get("/api/admin/devices", auth, (req, res) => {
    res.set("Cache-Control", "private,no-store");
    res.json({ publicKey: keys()?.publicKey ?? null });
  });
  app.post("/api/admin/devices", auth, limited, async (req, res, next) => {
    try {
      const { endpoint, keys: pair, action } = req.body ?? {};
      const adminId = req.session.adminId!,
        stamp = req.session.managerStamp!;
      if (!validEndpoint(endpoint)) return res.sendStatus(400);
      if (action === "remove") {
        await prisma.managementDevice.deleteMany({
          where: { endpoint, adminId },
        });
        return res.sendStatus(204);
      }
      if (!live()) return res.sendStatus(503);
      if (action === "check" || action === "test") {
        const found = await prisma.managementDevice.findFirst({
          where: { endpoint, adminId, stamp },
        });
        if (action === "check") {
          if(!found)return res.json({enabled:false});
          const current=JSON.parse(found.keys);
          const target=digest(endpoint+"|"+stamp);
          const latest=(await prisma.bookingNotice.findMany({where:{status:"EXEC_PUSH"},orderBy:{createdAt:"desc"},take:100,select:{id:true,bookingId:true,state:true,createdAt:true}})).find(n=>n.id===digest(n.bookingId+"|EXEC_PUSH|"+target));
          return res.json({enabled:!pair||(current.auth===pair.auth&&current.p256dh===pair.p256dh),latest:latest&&{state:latest.state,at:latest.createdAt}});
        }
        if (!found) return res.sendStatus(404);
        return res.sendStatus((await deliver(found)) ? 204 : 502);
      }
      if (
        action !== "enable" ||
        !/^[-_a-zA-Z0-9]{87}$/.test(pair?.p256dh) ||
        !/^[-_a-zA-Z0-9]{22}$/.test(pair?.auth)
      )
        return res.sendStatus(400);
      try {
        ECDH.convertKey(Buffer.from(pair.p256dh, "base64url"), "prime256v1");
      } catch {
        return res.sendStatus(400);
      }
      const data = {
        adminId,
        stamp,
        keys: JSON.stringify({ p256dh: pair.p256dh, auth: pair.auth }),
      };
      await prisma.managementDevice.upsert({
        where: { endpoint },
        create: { endpoint, ...data },
        update: data,
      });
      res.sendStatus(204);
    } catch (e) {
      next(e);
    }
  });
  app.get("/api/admin/requests/:id", auth, async (req, res, next) => {
    try {
      const row = await prisma.booking.findUnique({
        where: { id: String(req.params.id) },
      });
      if (!row) return res.sendStatus(404);
      const notice = await prisma.bookingNotice.findFirst({
        where: { bookingId: row.id,status:{notIn:["REMINDER_24H","REMINDER_2H"]} },
        orderBy: { createdAt: "desc" },
        select: { state: true },
      });
      res
        .set("Cache-Control", "private,no-store")
        .json({ ...toBooking(row), notification: notice?.state });
    } catch (e) {
      next(e);
    }
  });
  if (!isStagingMode)
    setInterval(
      () => flush().catch(() => console.warn("Booking email retry deferred")),
      30000
    ).unref();
}
export async function handleNotice(id: string) {
  const now = new Date();
  const claim = await prisma.bookingNotice.updateMany({
    where: { id, state: {in:["queued","awaiting"]}, nextAt: { lte: now } },
    data: { attempts: { increment: 1 }, nextAt: new Date(Date.now() + 180000) },
  });
  if (!claim.count) return "queued";
  const job = await prisma.bookingNotice.findUniqueOrThrow({ where: { id } });
  const row = await prisma.booking.findUnique({ where: { id: job.bookingId } });
  const reminder = job.status==="REMINDER_24H" ? 24 : job.status==="REMINDER_2H" ? 2 : 0;
  let state = "skipped";
  if(job.status.startsWith("EXEC_")){
    if(row && live() && Date.now()-job.createdAt.getTime()<3600000){
      const delivered=await sendManager(job).catch(()=>false);
      if(job.status==="EXEC_PUSH"&&delivered)state=job.attempts===1?"awaiting":"unconfirmed";
      else state=delivered===null?"skipped":delivered?"accepted":job.attempts>=5?"failed":"queued";
    }
  } else if (
    row &&
    (reminder ? row.customerConsent && row.status==="CONFIRMED" && Date.parse(job.appointment||"")>Date.now()+(reminder===24?3*3600000:15*60000) : row.status === job.status) &&
    (row.appointmentTime || null) === (job.appointment || null) &&
    !toBooking(row).emailOptOut &&
    row.email?.trim() &&
    !isStagingMode
  ) {
    const ok = await emailService
      .sendStatusUpdate(toBooking(row), id,Boolean(reminder))
      .catch(() => false);
    state = ok ? "accepted" : job.attempts >= 5 ? "failed" : "queued";
  }
  await prisma.bookingNotice.updateMany({
    where: { id, state:{not:"received"} },
    data: { state, nextAt: new Date(Date.now() + 60000 * 2 ** job.attempts) },
  });
  return state;
}
async function flush() {
  const rows = await prisma.bookingNotice.findMany({
    where: { state: {in:["queued","awaiting"]}, nextAt: { lte: new Date() } },
    take: 8,
    orderBy: { nextAt: "asc" },
  });
  await Promise.all(rows.map(row=>handleNotice(row.id)));
}
