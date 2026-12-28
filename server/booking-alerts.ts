import {enqueuePortal,portalDestination} from "./portal-alerts";
export function portalAlert(topic:Parameters<typeof enqueuePortal>[0],id:string){
  if(live())return enqueuePortal(topic,id).catch(()=>console.warn("Portal alert unavailable",topic));
}
import {runReminders} from "./appointment-push";
import { nearbyOwnerArea } from "./montreal";
import { registerClient, queueClient, eligible } from "./client-alerts";
import { createRequire } from "node:module";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createHash, createHmac, ECDH, randomUUID } from "node:crypto";
import type { Express, RequestHandler } from "express";
import rateLimit from "express-rate-limit";
import { prisma } from "./prisma";
import { assessmentInvoice, stripePaid } from "./remote-consultation";
import { managers } from "./auth";
import { isStagingMode } from "./staging";
import { emailService, getPublicBaseUrl } from "./email";
import { toBooking } from "./bookings";
const push = createRequire(import.meta.url)("web-push");
export const live = () =>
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
type Update={title:string;fr:string;url:string};
type Payload={update?:Update;finance?:"paid"|"unpaid";invoice?:string};

export function executiveTargets(devices:{endpoint:string;stamp:string}[],payload:Payload){
  const event=randomUUID();
  return devices.map(d=>{
    const target=digest(d.endpoint+"|"+d.stamp);
    return {id:digest(event+"|"+target),bookingId:"",status:"OPS_PUSH:"+target+":"+JSON.stringify(payload)};
  });
}
async function broadcast(payload:Payload) {
  if(!live())return false;
  const jobs=executiveTargets(await prisma.managementDevice.findMany(),payload);
  if(!jobs.length)return false;
  await prisma.$transaction(jobs.map(data=>prisma.bookingNotice.create({data})));
  const results=await Promise.allSettled(jobs.map(j=>handleNotice(j.id)));
  return results.some(r=>r.status==="fulfilled" && ["received","awaiting","unconfirmed"].includes(r.value));
}
export function financeAlert(finance:"paid"|"unpaid",invoice?:string){
  return broadcast({finance,invoice});
}
export async function managementPush(update:Update){
  await broadcast({update});
}
async function deliver(
  device: { endpoint: string; keys: string; adminId: string; stamp: string },
  booking?: string,
  notice?: string,finance?:string,update?:{title:string;fr:string;url:string}, invoice?:string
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
        JSON.stringify({
          booking: booking || null,
          notice,
          update,finance,invoice,proof: notice ? receipt(notice, vapid.privateKey) : undefined,
        }),
        {
          TTL: update||finance?1800:booking ? 3600 : 120,
          urgency: "high",
          timeout: 9000,
          vapidDetails: { subject: "mailto:booking@fixmydoor.ca", ...vapid },
        }
      );
      return true;
    } catch (e: any) {
      console.warn(
        "Management push attempt failed",
        Number(e.statusCode) || "network"
      );
      if ([404, 410].includes(e.statusCode))
        await prisma.managementDevice.deleteMany({ where });
      if (e.statusCode && e.statusCode < 500 && e.statusCode !== 429) break;
      if (i < 2) await new Promise(r => setTimeout(r, 1500 * (i + 1)));
    }
  }
  console.warn("Management push not accepted");
  return false;
}
const receipt = (id: string, key: string) =>
  createHmac("sha256", key)
    .update("push-receipt:" + id)
    .digest("hex");
const digest = (value: string) =>
  createHash("sha256").update(value).digest("hex");
// Persist both deliveries before returning checkout to the browser.
export async function queueMail(bookingId:string,login?:{portalAccountId?:string;portalCredentialVersion?:number}){
 const jobs=["CLIENT_EMAIL","OFFICE_EMAIL"].map(status=>({
   bookingId,status,id:digest((status==="CLIENT_EMAIL"?"client-email:":"office-email:")+bookingId)
 }));
 await prisma.$transaction(jobs.map(data=>prisma.bookingNotice.upsert({where:{id:data.id},create:data,update:{}})));
 void Promise.all(jobs.map(job=>handleNotice(job.id,login))).catch(()=>console.warn("Booking mail deferred"));
}

export async function retryClientEmail(bookingId: string) {
  if (!live()) return;
  const id = digest("client-email:" + bookingId);
  await prisma.bookingNotice.upsert({
    where: { id },
    create: {
      id,
      bookingId,
      status: "CLIENT_EMAIL",
      nextAt: new Date(Date.now() + 60000),
    },
    update: {},
  });
}
export async function alertManagers(bookingId: string) {
  if (!live()) return;
  const booking = await prisma.booking.findUnique({ where: { id: bookingId } });
  if (!booking) return;
  const devices = await prisma.managementDevice.findMany({
    select: { endpoint: true, stamp: true },
  });
  const targets = [
    ...Array.from(managers.keys(), email => ["EXEC_EMAIL", digest(email)]),
    ...devices.map(d => ["EXEC_PUSH", digest(d.endpoint + "|" + d.stamp)]),
  ];
  // Each destination retries independently. Never store subscription URLs in the activity log.
  const jobs = targets.map(([status, target]) => ({
    bookingId,
    status,
    id: digest(bookingId + "|" + status + "|" + target),
  }));
  await prisma.$transaction(
    jobs.map(data =>
      prisma.bookingNotice.upsert({
        where: { id: data.id },
        create: data,
        update: {},
      })
    )
  );
  await Promise.all([
    queueClient(booking, "NEW"),
    ...jobs.map(job => handleNotice(job.id)),
  ]);
}
async function sendManager(job: {
  id: string;
  bookingId: string;
  status: string;
}) {
  const matches = (target: string) =>
    job.id === digest(job.bookingId + "|" + job.status + "|" + digest(target));
  if (job.status === "EXEC_EMAIL") {
    const email = Array.from(managers.keys()).find(matches);
    return email
      ? emailService.sendExecutiveAlert(email, job.bookingId, job.id)
      : null;
  }
  const device = (await prisma.managementDevice.findMany()).find(d =>
    matches(d.endpoint + "|" + d.stamp)
  );
  return device ? deliver(device, job.bookingId, job.id) : null;
}
export async function executiveDelivery(now=new Date()){
  const [admins,devices,notices]=await Promise.all([
    prisma.admin.findMany({where:{username:{in:Array.from(managers.keys())}},select:{id:true,username:true,password:true}}),
    prisma.managementDevice.findMany({select:{adminId:true,stamp:true,endpoint:true}}),
    prisma.bookingNotice.findMany({
      where:{createdAt:{gte:new Date(+now-7*86400000)},OR:[{status:"EXEC_PUSH"},{status:{startsWith:"OPS_PUSH:"}}]},
      orderBy:{createdAt:"desc"},take:500,select:{status:true,id:true,state:true,createdAt:true,bookingId:true}
    })
  ]);
  return Array.from(managers,([username,role])=>{
    const admin=admins.find(a=>a.username===username);
    const registered=admin?devices.filter(d=>d.adminId===admin.id):[];
    const current=registered.filter(d=>d.stamp===digest(username+":"+admin!.password)&&validEndpoint(d.endpoint));
    const latest=current.map(d=>{
      const key=digest(d.endpoint+"|"+d.stamp);
      return notices.find(n=>n.status.startsWith("OPS_PUSH:"+key+":")||
        (n.status==="EXEC_PUSH"&&n.id===digest(n.bookingId+"|EXEC_PUSH|"+key)));
    });
    const count=(state:string)=>latest.filter(n=>n?.state===state).length;
    const posted=count("received"),pending=count("queued")+count("awaiting");
    const checked=latest.filter(Boolean).length;
    const at=latest.reduce((max,n)=>Math.max(max,n?+n.createdAt:0),0);
    return {role:role.title,current:current.length,stale:registered.length-current.length,
      checked,posted,pending,unconfirmed:checked-posted-pending,at:at?new Date(at):null};
  });
}

export function registerAlerts(app: Express, auth: RequestHandler) {
  app.get("/api/admin/devices/status",auth,async(_req,res,next)=>{
    res.set("Cache-Control","private, no-store");
    try{res.json({enabled:live(),roles:await executiveDelivery()})}catch(error){next(error)}
  });
  app.get("/api/client-push/open/:id", async (req, res, next) => {
    try {
      res.set("Cache-Control", "private,no-store");
      const token = req.headers.cookie?.match(
        /(?:^|; *)fmd_visit=([A-Za-z0-9_-]{20,80})(?:;|$)/
      )?.[1];
      const b =
        token &&
        (await prisma.booking.findUnique({
          where: { customerToken: token },
          select: { id: true },
        }));
      if (
        !b ||
        !(await prisma.clientDevice.count({
          where: { id: req.params.id, bookingId: b.id },
        }))
      ) {
        res
          .status(403)
          .type("text")
          .send(
            "Please open the private tracking link in your FixMyDoor email. / Ouvrez le lien de suivi dans votre courriel FixMyDoor."
          );
        return;
      }
      res.redirect("/track/" + token);
    } catch (e) {
      next(e);
    }
  });
  app.get("/api/client-push/key", (_req, res) =>
    res
      .set("Cache-Control", "no-store")
      .json({ publicKey: keys()?.publicKey ?? null })
  );
  app.post(
    "/api/client-push/guest",
    rateLimit({ windowMs: 60000, max: 20 }),
    async (req, res, next) => {
      try {
        const token = req.body?.token;
        if (
          !live() ||
          typeof token !== "string" ||
          token.length < 20 ||
          token.length > 80
        )
          return res.sendStatus(400);
        const b = await prisma.booking.findUnique({
          where: { customerToken: token },
          select: { id: true },
        });
        if (!b) return res.sendStatus(404);
        await registerClient(req, res, { bookingId: b.id }, validEndpoint);
      } catch (e) {
        next(e);
      }
    }
  );
  app.post(
    "/api/push/received",
    rateLimit({ windowMs: 60000, max: 120 }),
    async (req, res, next) => {
      try {
        const { notice, proof } = req.body ?? {};
        const key = keys()?.privateKey;
        if (
          !key ||
          typeof notice !== "string" ||
          !/^([0-9a-f]{64})$/.test(notice) ||
          receipt(notice, key) !== proof
        )
          return res.sendStatus(400);
        await prisma.bookingNotice.updateMany({
          where: {
            id: notice,
            OR: [
              { status: "EXEC_PUSH" },
              { status:{startsWith:"OPS_PUSH:"} },
              { status: { startsWith:"PORTAL_PUSH:" } },
              { status: { startsWith:"AUTO_PUSH_" } },
              { status: { startsWith: "CLIENT_PUSH:" } },
            ],
            attempts: { gt: 0 },
          },
          data: { state: "received" },
        });
        res.sendStatus(204);
      } catch (e) {
        next(e);
      }
    }
  );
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
          if (!found) return res.json({ enabled: false });
          const current = JSON.parse(found.keys);
          const target = digest(endpoint + "|" + stamp);
          const latest = (
            await prisma.bookingNotice.findMany({
              where: { OR:[{status:"EXEC_PUSH"},{status:{startsWith:"OPS_PUSH:"+target+":"}}] },
              orderBy: { createdAt: "desc" },
              take: 100,
              select: {
                id: true,
                bookingId: true,status:true,
                state: true,
                createdAt: true,
              },
            })
          ).find(n => n.status.startsWith("OPS_PUSH:")||n.id === digest(n.bookingId + "|EXEC_PUSH|" + target));
          return res.json({
            enabled:
              !pair ||
              (current.auth === pair.auth && current.p256dh === pair.p256dh),
            latest: latest && { state: latest.state, at: latest.createdAt },
          });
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
        where: {
          bookingId: row.id,
          status: row.status,
          appointment: row.appointmentTime,
        },
        orderBy: { createdAt: "desc" },
        select: { state: true },
      });
      res
        .set("Cache-Control", "private,no-store")
        .json({ ...toBooking(row), offerRichard: row.visitMode!=="REMOTE" && (!row.staffAssigned || row.staffAssigned==="Not assigned") && nearbyOwnerArea(row), notification: notice?.state });
    } catch (e) {
      next(e);
    }
  });
  if(live()){
    let running=false;
    async function automatic(){
      if(running)return;
      running=true;
      try{
        await runReminders(new Date(),async(device,g,id,guest)=>{
          const vapid=keys();
          const TTL=Math.floor((g.expires-Date.now())/1000);
          if(!vapid||!validEndpoint(device.endpoint)||TTL<=0)return false;
          try{
            await push.sendNotification({endpoint:device.endpoint,keys:JSON.parse(device.keys)},JSON.stringify({
              period:g.period,role:g.role,count:g.count,guest,
              booking:g.period==="prepare"?g.id:undefined,record:g.role==="customer"&&g.period==="prepare"?g.id:undefined,
              time:new Date(g.start).toLocaleString("en-CA",{timeZone:g.zone,weekday:"short",hour:"numeric",minute:"2-digit",timeZoneName:"short"}),
              notice:id,proof:receipt(id,vapid.privateKey)
            }),{TTL,urgency:"high",timeout:9000,vapidDetails:{subject:"mailto:booking@fixmydoor.ca",...vapid}});
            return true;
          }catch(e:any){
            if([404,410].includes(e.statusCode)){
              const where={endpoint:device.endpoint,keys:device.keys};
              await prisma.clientDevice.deleteMany({where});
              await prisma.managementDevice.deleteMany({where});
            }
            return false;
          }
        });
      }catch{console.warn("Automatic appointment push deferred")}
      finally{running=false}
    }
    setInterval(automatic,30000).unref();
    void automatic();
  }
  if (!isStagingMode)
    setInterval(
      () => flush().catch(() => console.warn("Booking email retry deferred")),
      30000
    ).unref();
}
async function handleJobCompletionNotice(id:string) {
  if(!live())return "queued";
  const now=new Date();
  const claim=await prisma.jobCompletionNotice.updateMany({
    where:{id,state:{in:["queued","awaiting"]},nextAt:{lte:now}},
    data:{attempts:{increment:1},nextAt:new Date(Date.now()+180000)}
  });
  if(!claim.count)return "queued";
  const notice=await prisma.jobCompletionNotice.findUniqueOrThrow({where:{id}});
  const job=await prisma.job.findUnique({where:{id:notice.jobId},include:{quote:{include:{customer:true,booking:true}}}});
  let state="skipped";
  const customer=job?.quote.customer;
  const booking=job?.quote.booking;
  const recipient=booking?(booking.emailOptOut?"":booking.email):customer?.email||"";
  if(job?.status==="COMPLETED" && recipient.trim() && process.env.SESSION_SECRET){
    const recipientHash = createHash("sha256").update(recipient.trim().toLowerCase()).digest("hex");
    const token = createHmac("sha256",process.env.SESSION_SECRET)
      .update(JSON.stringify(["completion-v1",notice.id,notice.generation,recipientHash])).digest("base64url");
    const saved = await prisma.jobCompletionNotice.updateMany({
      where:{id,state:"queued",generation:notice.generation,attempts:notice.attempts},
      data:{tokenHash:createHash("sha256").update(token).digest("hex"),recipientHash,
        expiresAt:notice.expiresAt ?? new Date(Date.now()+14*86400000)}
    });
    if (!saved.count) return "skipped";
    const language=booking ? toBooking(booking).mailLanguage : undefined;
    const fr=language ? language==="fr" : job.city.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toUpperCase()==="MONTREAL";
    const sent=await emailService.sendJobCompletionEmail(
      recipient,job.reference,job.category,job.customerSummary,
      fr,getPublicBaseUrl()+"/work-confirmation?lang="+(fr?"fr":"en")+"#"+token,
      "job-"+notice.id+"-"+notice.generation
    ).catch(()=>false);
    state=sent?"accepted":notice.attempts>=5?"failed":"queued";
  }
  await prisma.jobCompletionNotice.updateMany({
    where:{id,state:"queued",generation:notice.generation,attempts:notice.attempts},
    data:{state,nextAt:new Date(Date.now()+60000*2**notice.attempts)}
  });
  return state;
}
export async function handleNotice(id: string,login?:{portalAccountId?:string;portalCredentialVersion?:number}) {
  const now = new Date();
  const claim = await prisma.bookingNotice.updateMany({
    where: { id, state: { in: ["queued", "awaiting"] }, nextAt: { lte: now } },
    data: { attempts: { increment: 1 }, nextAt: new Date(Date.now() + 180000) },
  });
  if (!claim.count) return "queued";
  const job = await prisma.bookingNotice.findUniqueOrThrow({ where: { id } });
  const row = job.bookingId ? await prisma.booking.findUnique({ where: { id: job.bookingId } }) : null;
  const reminder =
    job.status === "REMINDER_24H" ? 24 : job.status === "REMINDER_2H" ? 2 : 0;
  let state = "skipped";
  if(job.status.startsWith("OPS_PUSH:")){
    const target=job.status.split(":")[1];
    const payload:Payload=JSON.parse(job.status.slice(10+target.length));
    if(live() && +now-job.createdAt.getTime()<1800000){
      const device=(await prisma.managementDevice.findMany()).find(d=>digest(d.endpoint+"|"+d.stamp)===target);
      if(device){
        const sent=await deliver(device,undefined,id,payload.finance,payload.update,payload.invoice);
        state=sent?(job.attempts===1?"awaiting":"unconfirmed"):job.attempts>=4?"failed":"queued";
      }
    }
  }else if(job.status.startsWith("PORTAL_PUSH:")){
    const vapid=keys();
    const dest=vapid && Date.now()-job.createdAt.getTime()<1800000 ? await portalDestination(job.status):null;
    if(dest && validEndpoint(dest.device.endpoint)){
      const {device,kind,id:record}=dest;
      try{
        await push.sendNotification({endpoint:device.endpoint,keys:JSON.parse(device.keys)},
          JSON.stringify({portal:kind,record,notice:id,proof:receipt(id,vapid.privateKey)}),
          {urgency:"high",TTL:900,timeout:9000,vapidDetails:{subject:"mailto:booking@fixmydoor.ca",...vapid}});
        state=job.attempts===1?"awaiting":"unconfirmed";
      }catch(e:any){
        if([404,410].includes(e.statusCode)){
          await prisma.clientDevice.deleteMany({where:{id:device.id,keys:device.keys}});
          state="failed";
        }else state=job.attempts>=4?"failed":"queued";
      }
    }
  }else if (job.status === "CLIENT_EMAIL"||job.status==="OFFICE_EMAIL") {
    if (
      row &&
      row.status === "PENDING" &&
      row.email &&
      !row.emailOptOut &&
      live()
    ) {
      const payment=await (await import("./service-desk")).mailPayment(row.id,login).catch(()=>({kind:"unknown" as const}));
      const sent = await (job.status==="CLIENT_EMAIL"?
        emailService.sendBookingConfirmation(toBooking(row),id,payment):
        emailService.sendAdminNotification(toBooking(row),id,payment)).catch(()=>false);
      state = sent ? "accepted" : job.attempts >= 5 ? "failed" : "queued";
    }
  } else if (job.status.startsWith("REMOTE_")) {
    const consultation = await prisma.remoteConsultation.findUnique({ where: { bookingId: job.bookingId } });
    const invoice = consultation ? await prisma.invoice.findFirst({
      where: { quoteId: consultation.quoteId, status: "PAID", quote: { status: "ACCEPTED" } },
      select: assessmentInvoice,
    }) : null;
    const scheduledAt = consultation?.scheduledAt.getTime() ?? 0;
    const isReminder = job.status.startsWith("REMOTE_REMINDER_");
    const validReminder = job.status === "REMOTE_REMINDER_24H"
      ? scheduledAt > Date.now() + 3 * 3600000
      : job.status === "REMOTE_REMINDER_2H"
        ? scheduledAt > Date.now() + 15 * 60000
        : !isReminder;
    const kind = job.status === "REMOTE_COMPLETION"
      ? "completed"
      : job.status === "REMOTE_REMINDER_24H"
        ? "reminder24"
        : job.status === "REMOTE_REMINDER_2H"
          ? "reminder2"
          : "confirmation";
    if (
      row && live() && (kind === "completed" ? row.status === "COMPLETED" :
        row.status === "CONFIRMED" && !consultation?.completedAt && scheduledAt > Date.now()) &&
      row.appointmentTime === consultation?.scheduledAt.toISOString() &&
      (job.status === "REMOTE_COMPLETION" || job.appointment === consultation?.scheduledAt.toISOString()) &&
      consultation?.meetingUrl && stripePaid(invoice) &&
      validReminder &&
      (kind !== "completed" || Boolean(consultation.completedAt && consultation.customerSummary.trim()))
    ) {
      await queueClient(row,job.status+":"+id).catch(()=>console.warn("Video push unavailable"));
      if(row.email?.trim()&&!row.emailOptOut){
      const sent = await emailService.sendRemoteConsultationNotice(
        toBooking(row),
        consultation,
        id,
        kind
      ).catch(() => false);
      state = sent ? "accepted" : job.attempts >= 5 ? "failed" : "queued";
      }
    }
  } else if (job.status.startsWith("CLIENT_PUSH:")) {
    const [, deviceId, status, kind] = job.status.split(":");
    const device = await prisma.clientDevice.findUnique({
      where: { id: deviceId },
    });
    const vapid = keys();
    if (
      vapid &&
      row &&
      row.status === status &&
      row.appointmentTime === job.appointment &&
      device &&
      validEndpoint(device.endpoint) &&
      (await eligible(device, row)) &&
      Date.now() - job.createdAt.getTime() < 3600000
    ) {
      try {
        await push.sendNotification(
          { endpoint: device.endpoint, keys: JSON.parse(device.keys) },
          JSON.stringify({
            client: true,record:device.bookingId?undefined:row.id,
            guest: device.bookingId ? device.id : null,
            status,
            kind,
            notice: id,
            proof: receipt(id, vapid.privateKey),
          }),
          {
            urgency: "high",
            TTL: 3600,
            timeout: 9000,
            vapidDetails: { subject: "mailto:booking@fixmydoor.ca", ...vapid },
          }
        );
        state = job.attempts === 1 ? "awaiting" : "unconfirmed";
      } catch (e: any) {
        if ([404, 410].includes(e.statusCode))
          await prisma.clientDevice.deleteMany({ where: { id: deviceId,keys:device.keys } });
        state = job.attempts >= 5 ? "failed" : "queued";
      }
    }
  } else if (job.status.startsWith("EXEC_")) {
    if (row && live() && Date.now() - job.createdAt.getTime() < 3600000) {
      const delivered = await sendManager(job).catch(() => false);
      if (job.status === "EXEC_PUSH" && delivered)
        state = job.attempts === 1 ? "awaiting" : "unconfirmed";
      else
        state =
          delivered === null
            ? "skipped"
            : delivered
              ? "accepted"
              : job.attempts >= 5
                ? "failed"
                : "queued";
    }
  } else if (
    row &&
    (reminder
      ? row.customerConsent &&
        row.status === "CONFIRMED" &&
        Date.parse(job.appointment || "") >
          Date.now() + (reminder === 24 ? 3 * 3600000 : 15 * 60000)
      : row.status === job.status) &&
    (row.appointmentTime || null) === (job.appointment || null) &&
    !toBooking(row).emailOptOut &&
    row.email?.trim() &&
    !isStagingMode
  ) {
    if (live()&&!reminder)
      await queueClient(row, job.status + ":" + job.id).catch(() =>
        console.warn("Client notification queue unavailable")
      );
    const ok = await emailService
      .sendStatusUpdate(toBooking(row), id, Boolean(reminder))
      .catch(() => false);
    state = ok ? "accepted" : job.attempts >= 5 ? "failed" : "queued";
  }
  await prisma.bookingNotice.updateMany({
    where: { id, state: { not: "received" } },
    data: { state, nextAt: new Date(Date.now() + 60000 * 2 ** job.attempts) },
  });
  return state;
}
async function flush() {
  if (live()) {
    const fresh = await prisma.booking.findMany({
      where: { createdAt: { gte: new Date(Date.now() - 300000) } },
      select: { id: true },
      take: 100,
      orderBy: { createdAt: "desc" },
    });
    if (fresh.length) {
      const existing = await prisma.bookingNotice.findMany({
        where: {
          bookingId: { in: fresh.map(b => b.id) },
          status: "EXEC_EMAIL",
        },
        select: { bookingId: true },
      });
      for (const b of fresh)
        if (!existing.some(n => n.bookingId === b.id))
          await alertManagers(b.id);
    }
  }
  const rows = await prisma.bookingNotice.findMany({
    where: {
      state: { in: ["queued", "awaiting"] },
      nextAt: { lte: new Date() },
    },
    take: 20,
    orderBy: { nextAt: "asc" },
  });
  await Promise.all(rows.map(row => handleNotice(row.id)));
  const completionRows=await prisma.jobCompletionNotice.findMany({
    where:{state:{in:["queued","awaiting"]},nextAt:{lte:new Date()}},
    take:8,orderBy:{nextAt:"asc"}
  });
  await Promise.all(completionRows.map(row=>handleJobCompletionNotice(row.id)));
}
