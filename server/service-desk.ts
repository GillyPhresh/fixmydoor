import {invoicePackage} from "../shared/service-prices";
import { visitProblem } from "../shared/visit-policy";
import {syncFees} from "./receipts";
import {wallet,best,label,reserve} from "./benefits";
import {serviceCodes as services, standardRate, priceCode} from "../shared/service-prices";
import { fullQuote, acceptFullQuote } from "./full-quote";
import {defaultStaff,nearbyOwnerArea,ownerSlotProblem} from "./montreal";
import {restricted} from "./compliance";
import type { Express, RequestHandler } from "express";
import type { Prisma, Booking } from "@prisma/client";
import { z } from "zod";
import { randomUUID, createHmac, timingSafeEqual } from "node:crypto";
import rateLimit from "express-rate-limit";
import { prisma } from "./prisma";
import { assessmentInvoice, stripePaid, callAvailable, callLength, scheduleNotices } from "./remote-consultation";
import { billingConfig } from "./memberships";
import { liveStripe } from "./stripe-test-config";
import {payable} from "./stripe-invoice";
import { amounts, payPath, ready } from "./service-pay";
import { jobTechnicians, regionalTechnicians, daysOff } from "./regions";
import { bookingCategory } from "../shared/regions";
import { instant, zoneFor, local } from "../shared/appointment";
import { settleVerifiedStripeCheckout } from "./stripe-test-settlement";
type Tx = Prisma.TransactionClient;
const day = 86400000;

const item = z.object({
  code: z.enum(services),
  cents: z.number().int().min(500).max(500000),
  scope: z.string().trim().min(8).max(180),
  enabled: z.boolean(),
});
export async function catalogue(tx: Tx) {
  const saved = await tx.auditEvent.findMany({
    where:{entityType:"ServiceRate",entityId:{in:[...services]}},
    orderBy:[{createdAt:"desc"},{id:"desc"}],
    select:{entityId:true,metadata:true}
  });
  return services.map(code=>{
    const last=saved.find(row=>row.entityId===code);
    return last?item.parse(JSON.parse(last.metadata)):standardRate(code);
  });
}
export function canMove(start: Date, now = Date.now()) {
  return start.getTime() >= now + day;
}
const range = (date: string, zone: string) =>
  ["09", "11", "13", "15"]
    .map(h => instant(date + "T" + h + ":00", zone))
    .filter(
      d =>
        d.getTime() > Date.now() + 3600000 &&
        d.getTime() < Date.now() + day * 60
    );
const active = ["SCHEDULED", "EN_ROUTE", "ON_SITE", "IN_PROGRESS"];
async function remoteOpenings(tx: Tx, date: string, zone: string, bookingId = "") {
  const slots: Date[] = [];
  // Offer weekday hours in Montréal, displayed on the customer's chosen day.
  for (const offset of [-1, 0, 1]) {
    const hostDate = new Date(Date.parse(date + "T00:00Z") + offset * day);
    if ([0, 6].includes(hostDate.getUTCDay())) continue;
    for (const start of range(hostDate.toISOString().slice(0, 10), "America/Toronto")) {
      if (local(start, zone).slice(0, 10) === date && await callAvailable(tx, bookingId, start))
        slots.push(start);
    }
  }
  return slots;
}
async function covered(tx: Tx, b: Booking, until: Date) {
  return regionalTechnicians(
    tx,
    {
      province: b.serviceProvince || "",
      fsa: b.serviceFsa || "",
      city: b.city || "",
      category: bookingCategory(b.repairType),
    },
    until
  );
}
const offerSchema=item;
const preview=z.object({email:z.string().max(320).optional(),
 visitMode:z.enum(["REMOTE","ONSITE"]),repairType:z.string().min(1).max(160),
 city:z.string().max(150),country:z.string().max(100),serviceProvince:z.string().max(4),serviceFsa:z.string().max(4),currency:z.string().max(12),
 requestScope:z.string().max(120).optional(),message:z.string().max(4000)
}).strict();
export async function bookingOffer(tx:Tx,b:Pick<Booking,"repairType"> & Partial<Pick<Booking,"requestScope"|"visitMode"|"country"|"serviceProvince"|"serviceFsa"|"city"|"currency"|"message"|"id"|"staffAssigned"|"appointmentTime">>){
 if(visitProblem(b))return;
 if(b.requestScope==="Quotation request"||!billingConfig()?.smallSupplier||b.currency&&b.currency!=="CAD")return;
 const rates=await catalogue(tx);
 if(b.visitMode==="REMOTE")return rates.find(r=>r.code==="remote"&&r.enabled);
 if(!["CA","CANADA"].includes((b.country||"").trim().toUpperCase())||!bookingCategory(b.repairType)||restricted.test(b.repairType+" "+(b.message||"")))return;
 const assigned=b.staffAssigned||defaultStaff(b);
 const owner=assigned==="Richard"&&(defaultStaff(b)||nearbyOwnerArea(b))&&
  !(await ownerSlotProblem(tx,b,b.appointmentTime?new Date(b.appointmentTime):new Date(),!!b.appointmentTime));
 if(assigned==="Richard"&&!owner)return;
 if(!owner&&!(await regionalTechnicians(tx,{province:b.serviceProvince||"",city:b.city||"",fsa:b.serviceFsa||"",category:bookingCategory(b.repairType)},new Date())).length)return;
 const code=b.requestScope==="On-site inspection"?"advance":priceCode(b.repairType);
 return rates.find(r=>r.code===code&&r.enabled);
}
type Login={portalAccountId?:string;portalCredentialVersion?:number};
async function owner(tx:Tx,email:string|undefined,login?:Login){
 if(!email||!login?.portalAccountId||login.portalCredentialVersion===undefined)return;
 const a=await tx.portalAccount.findFirst({where:{id:login.portalAccountId,status:"ACTIVE",kind:"CUSTOMER",credentialVersion:login.portalCredentialVersion},select:{email:true,customerId:true,customer:{select:{email:true}}}});
 const address=email.trim().toLowerCase();
 if(a?.customerId&&a.email.trim().toLowerCase()===address&&a.customer?.email.trim().toLowerCase()===address)return a.customerId;
}
async function reduced(tx:Tx,rate:z.infer<typeof item>|undefined,id?:string|null){
 if(!rate||!id||rate.code==="advance"||rate.code==="remote")return rate;
 const saving=best(rate.cents,await wallet(tx,id));
 return saving.cents&&rate.cents-saving.cents>=500?{...rate,cents:rate.cents-saving.cents,saving}:rate;
}
async function fixed(tx:Tx,b:Booking,login?:Login){
 if(!["PENDING","CONFIRMED"].includes(b.status)||b.requestScope==="Quotation request"||b.quoteAmount||b.paymentStatus||b.invoiceStatus||
 (b.status==="CONFIRMED"&&(!b.appointmentTime||Date.parse(b.appointmentTime)<=Date.now()))||
 (b.status==="PENDING"&&b.createdAt.getTime()<Date.now()-7*day)||
 await tx.quotation.count({where:{bookingId:b.id}}))return;
 if(b.customerId&&(!b.requestedByPortalAccountId||!await tx.portalAccount.count({where:{id:b.requestedByPortalAccountId,kind:"CUSTOMER",customerId:b.customerId,status:"ACTIVE"}})))return;
 return reduced(tx,await bookingOffer(tx,b),b.customerId||await owner(tx,b.email,login));
}
async function visibleInvoice(tx:Tx,b:Booking){
  const invoice = await tx.invoice.findFirst({
    orderBy:{issuedAt:"desc"},
    where: {
      OR:[{createdBy:{in:["fixed-service","booking-advance","booking-balance","accepted-online"]}},{quote:{customer:{category:"Individual",organization:null,email:b.email},booking:{email:b.email}}}],
      quote: { bookingId: b.id,customerId:b.customerId||"",status:"ACCEPTED" },
      status: { in: ["ISSUED", "PARTIALLY_PAID", "PAID"] },
    },
  });
  const authorized=invoice && (["fixed-service","booking-advance","booking-balance","accepted-online"].includes(invoice.createdBy)||await tx.auditEvent.findFirst({where:{id:"guest-pay-"+invoice.id,entityId:invoice.id,action:"GUEST_PAYMENT_EMAIL_APPROVED",metadata:JSON.stringify({addressHash:createHmac("sha256",process.env.SESSION_SECRET!).update(b.email.trim().toLowerCase()).digest("hex")})}}));
  return {invoice,authorized}
}

export async function mailPayment(id:string,login?:Login):Promise<import("./mail-design").PaymentView>{
 const b=await prisma.booking.findUnique({where:{id}});
 if(!b)return {kind:"unknown"};
 if(b.status==="CANCELLED")return {kind:"closed"};
 const {invoice:i,authorized}=await visibleInvoice(prisma,b);
 if(i){
   if(!authorized||i.currency!=="CAD"||!liveStripe())return {kind:"unknown"};
   const pack=invoicePackage(i,b.visitMode==="REMOTE");
   if(i.status==="PAID"&&i.paidCents===i.totalCents)return {kind:"paid",...pack};
   if(!payable(i,"CUSTOMER")||await prisma.invoicePayment.count({where:{invoiceId:i.id,cents:{lt:0}}}))return {kind:"unknown"};
   if(await prisma.paymentAttempt.count({where:{invoiceId:i.id,status:"PENDING"}}))return {kind:"processing",...pack};
   const deposit=await prisma.quotationDeposit.findUnique({where:{quoteId:i.quoteId}});
   const {due,deposit:advance}=amounts({...i,quote:{depositRequest:deposit,status:"ACCEPTED"}});
   return {...pack,kind:advance?"deposit":i.createdBy==="booking-advance"?"advance":i.paidCents?"balance":"full",cents:advance||due};
 }
 if(b.paymentStatus||b.invoiceStatus||b.quoteAmount||await prisma.quotation.count({where:{bookingId:id}}))return {kind:"unknown"};
 if(b.requestScope==="Quotation request")return {kind:"quote"};
 const rate=await fixed(prisma,b,login);
 if(rate&&liveStripe())return {kind:rate.code==="advance"?"advance":"full",cents:rate.cents,scope:rate.scope,code:rate.code};
 return {kind:b.status==="PENDING"?"review":"unknown"};
}

export function followUpAt(now:Date,zone:string){
 const next=new Date(+now+6*3600000);
 const hour=new Intl.DateTimeFormat("en-CA",{hour:"2-digit",hourCycle:"h23",timeZone:zone});
 while(Number(hour.format(next))<9||Number(hour.format(next))>=19)next.setMinutes(next.getMinutes()+30);
 return next;
}
import {choice,schedule,registerRecovery} from './recovery';
export async function purchase(tx: Tx, b: Booking, rate: z.infer<typeof offerSchema>,login?:Login,method:z.infer<typeof choice>='full',expected?:number) {
  const current = await fixed(tx, b,login);
  if (
    !current ||
    !rate.enabled ||
    current.cents !== rate.cents ||
    current.scope !== rate.scope ||
    current.code !== rate.code
  )
    throw Error();
  const linked=b.customerId||await owner(tx,b.email,login);
  const customer = linked?{id:linked}:await tx.customer.create({
    data: {
      name: b.name,
      email: b.email,
      phone: b.phone,
      preferredContactMethod: b.preferredContactMethod || "Email",
      category: "Individual",
      notes: "",
    },
  });
  const customerId = customer.id;
  if (
    !(
      await tx.booking.updateMany({
        where: { id: b.id, customerId: b.customerId, status: b.status },
        data: { customerId,...(!b.customerId&&linked?{requestedByPortalAccountId:login!.portalAccountId}:{}) },
      })
    ).count
  )
    throw Error();
  const line = {
    kind: "Labour",
    description: current.scope+("saving" in current?" · "+label(current.saving as ReturnType<typeof best>):""),
    quantity: 1,
    unitCents: current.cents,
  };
  const totals = {
    description: line.description,
    taxLabel: "",
    taxCents: 0,
    subtotalCents: current.cents,
    totalCents: current.cents,
  };
  const dueOn = new Date(Date.now() + day).toISOString().slice(0, 10);
  const quote = await tx.quotation.create({
    data: {
      ...totals,
      customerId,
      bookingId: b.id,
      notes: current.code==="advance"?"Inspection only · prepare final quote for full price":"Fixed service accepted online",
      status: "ACCEPTED",
      expiresOn: dueOn,
      lines: { create: { ...line, position: 0 } },
    },
  });
  if("saving" in current)await reserve(tx,customerId,quote.id,current.saving as ReturnType<typeof best>);
  const i = await tx.invoice.create({
    data: {
      ...totals,
      quoteId: quote.id,
      customerName: b.name,
      lines: JSON.stringify([line]),
      number: "INV-" + randomUUID().toUpperCase(),
      status: "ISSUED",
      issuedAt: new Date(),
      dueOn,
      createdBy: current.code==="advance"?"booking-advance":"fixed-service",
    },
  });
  const audit = {
    actorType: "CUSTOMER",
    actorId: customerId,
    entityType: "Invoice",
    entityId: i.id,
  };
  await tx.auditEvent.create({
    data: { ...audit, id: "prepay-" + quote.id, action: "PREPAYMENT_REQUIRED" },
  });
  if (b.customerConsent && !b.emailOptOut)
    await tx.auditEvent.create({
      data: {
        ...audit,
        id: "guest-pay-" + i.id,
        action: "GUEST_PAYMENT_EMAIL_APPROVED",
        metadata: JSON.stringify({
          addressHash: createHmac("sha256", process.env.SESSION_SECRET!)
            .update(b.email.trim().toLowerCase())
            .digest("hex"),
        }),
      },
    });
  await schedule(tx,i,b,customerId,method,expected,quote.id,dueOn);
  return payPath(i.id);
}
const input = z
  .object({
    token: z.string().min(16).max(80),
    action: z.enum(["view", "accept", "buy", "move", "cancel", "refund", "message"]),
    date: z.iso.date().optional(),
    start: z.iso.datetime().optional(),
    previous: z.iso.datetime().optional(),
    method:choice.optional(),expected:z.number().int().positive().optional(),rate: offerSchema.optional(),
    quote:z.object({id:z.string().max(100),version:z.number().int(),cents:z.number().int()}).strict().optional(),
    message: z.string().trim().max(500).optional(),
  })
  .strict();
export async function visit(tx: Tx, data: z.infer<typeof input>,login?:Login) {
  const b = await tx.booking.findUniqueOrThrow({
    where: { customerToken: data.token },
  });
  if(data.action==="accept"){
    const offer=await fullQuote(tx,b);
    if(!offer||!data.quote||offer.id!==data.quote.id||offer.version!==data.quote.version||offer.cents!==data.quote.cents)throw Error();
    return {pay:await acceptFullQuote(tx,offer,b.customerId!,"guest")};
  }
  if (data.action === "buy" && !data.rate) throw Error();
  if (data.action === "buy" && data.rate)
    return { pay: await purchase(tx, b, data.rate,login,data.method,data.expected) };
  const where = { entityType: "VisitThread", entityId: b.id };
  if (["cancel", "refund", "message"].includes(data.action)) {
    if (
      !data.message ||
      (await tx.auditEvent.count({
        where: {
          ...where,
          actorType: "CUSTOMER",
          createdAt: { gte: new Date(Date.now() - 3600000) },
        },
      })) >= 6
    )
      throw Error();
    const event = await tx.auditEvent.create({
      data: {
        ...where,
        actorId: "guest",
        actorType: "CUSTOMER",
        action: data.action,
        metadata: JSON.stringify({ text: data.message }),
      },
    });
    await tx.operationsTask.create({
      data: {
        id: event.id,
        title: "Guest " + data.action + " · " + b.id,
        owner: "Management",
        due: new Date().toISOString().slice(0, 10),
      },
    });
    return { saved: true };
  }
  const messages = (
    await tx.auditEvent.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: 20,
    })
  )
    .reverse()
    .map(e => ({
      staff: e.actorType === "ADMIN",
      text: JSON.parse(e.metadata).text,
      action: e.action,
    }));
  const zone = zoneFor(b.serviceProvince || "", b.timeZone || undefined);
  const jobs = await tx.job.findMany({
    where: { quote: { bookingId: b.id }, status: { in: active } },
    take: 2,
  });
  const job = b.visitMode !== "REMOTE" && jobs.length === 1 ? jobs[0] : undefined;
  const slots: string[] = [];
  const call = b.visitMode === "REMOTE" && b.status === "CONFIRMED" ?
    await tx.remoteConsultation.findUnique({
      where: { bookingId: b.id },
      include: { quote: { select: { status: true, invoice: { select: assessmentInvoice } } } },
    }) : null;
  const remoteStart = call && call.meetingUrl && !call.completedAt && call.quote.status === "ACCEPTED" &&
    stripePaid(call.quote.invoice) && b.appointmentTime === call.scheduledAt.toISOString() ? call.scheduledAt : undefined;
  const canMoveCall = remoteStart && canMove(remoteStart);
  if (data.date && remoteStart && canMoveCall) {
    for (const start of await remoteOpenings(tx, data.date, zone, b.id)) {
      if (+start !== +remoteStart && canMove(start)) slots.push(start.toISOString());
    }
    if (data.action === "move" && data.previous === remoteStart.toISOString() &&
        data.start && slots.includes(data.start)) {
      const scheduledAt = new Date(data.start);
      await tx.remoteConsultation.update({ where: { bookingId: b.id }, data: { scheduledAt } });
      await tx.booking.update({ where: { id: b.id }, data: { appointmentTime: data.start } });
      await scheduleNotices(tx, b.id, scheduledAt);
      await tx.operationsTask.create({ data: {
        title: "Video consultation rescheduled · " + b.id, owner: "Management",
        due: new Date().toISOString().slice(0, 10),
      } });
      return { saved: true, remote: true };
    }
  }
  const movable =
    job?.status === "SCHEDULED" &&
    job.startsAt &&
    job.endsAt &&
    job.technicianId &&
    job.technicianResponse === "ACCEPTED" &&
    canMove(job.startsAt) &&
    !["CANCELLED", "COMPLETED"].includes(b.status);
  if (data.date && movable && job?.startsAt && job.endsAt && job.technicianId) {
    const duration = job.endsAt.getTime() - job.startsAt.getTime();
    if (duration > 0 && duration <= 8 * 3600000)
      for (const startsAt of range(data.date, zone)) {
        const endsAt = new Date(+startsAt + duration);
        if (
          canMove(startsAt) &&
          +startsAt !== +job.startsAt &&
          local(endsAt, zone) <= data.date + "T18:00" &&
          (
            await jobTechnicians(tx, { ...job, startsAt, endsAt }, endsAt)
          ).includes(job.technicianId)
        )
          slots.push(startsAt.toISOString());
      }
    if (
      data.action === "move" &&
      data.start &&
      slots.includes(data.start) &&
      data.previous === job.startsAt.toISOString() &&
      (await ready(tx, job.quoteId))
    ) {
      const startsAt = new Date(data.start);
      const changed = await tx.job.updateMany({
        where: { id: job.id, status: "SCHEDULED", version: job.version },
        data: {
          startsAt,
          endsAt: new Date(+startsAt + duration),
          version: { increment: 1 },
        },
      });
      if (!changed.count) throw Error();
      await tx.booking.update({
        where: { id: b.id },
        data: {
          status: "CONFIRMED",
          appointmentTime: data.start,
          timeZone: zone,
          preferredDate: data.date,
          reminderAt: new Date(Date.parse(data.start)-7200000).toISOString(),
          reminderWindow:"2 hours before appointment",
          reminderNote:"Prepare for your upcoming appointment.",
          reminderSentAt: null,
        },
      });
      await tx.bookingNotice.updateMany({
        where: {
          bookingId: b.id,
          status: { startsWith: "REMINDER_" },
          state: "queued",
        },
        data: { state: "skipped" },
      });
      if (!b.emailOptOut && b.email)
        for (const hours of b.customerConsent ? [0, 24, 2] : [0]) {
          const nextAt = new Date(+startsAt - hours * 3600000);
          if (hours && +nextAt < Date.now()) continue;
          await tx.bookingNotice.create({
            data: {
              bookingId: b.id,
              appointment: data.start,
              status: hours ? "REMINDER_" + hours + "H" : "CONFIRMED",
              nextAt: hours ? nextAt : new Date(),
            },
          });
        }
      await tx.jobEvent.create({
        data: {
          jobId: job.id,
          status: "SCHEDULED",
          technicianId: job.technicianId,
          actor: "customer-reschedule",
        },
      });
      await tx.operationsTask.create({
        data: {
          title: "Confirm updated time with technician · " + job.reference,
          owner: "Management",
          due: new Date().toISOString().slice(0, 10),
        },
      });
      return { saved: true, notifyJob:job.id };
    }
  }
  if (data.action !== "view") throw Error();
  const {invoice,authorized}=await visibleInvoice(tx,b);
  const eta =
    job?.status === "EN_ROUTE"
      ? await tx.auditEvent.findFirst({
          where: { entityType: "Arrival", entityId: job.id },
          orderBy: { createdAt: "desc" },
        })
      : null;
  return {
    zone,
    slots,
    movable: !!(movable || canMoveCall),
    start: remoteStart ?? job?.startsAt,
    end: remoteStart ? new Date(+remoteStart + callLength) : job?.endsAt,
    eta: eta?.metadata,
    messages,
    quote: invoice?undefined:await fullQuote(tx,b),
    rate: await fixed(tx, b,login),
    pay: invoice && authorized && b.status !== "CANCELLED" ? payPath(invoice.id) : undefined,
  };
}

let cursor = "";
export async function reconcile(key: string, request = fetch) {
  const attempts = await prisma.paymentAttempt.findMany({
    where: {
      ...(cursor ? { id: { gt: cursor } } : {}),
      provider: "STRIPE",
      status: "PENDING",
      checkoutSessionId: { not: null },
    },
    orderBy: { id: "asc" },
    take: 20,
  });
  cursor = attempts.length === 20 ? attempts[19].id : "";
  for (const a of attempts) {
    try {
      const r = await request(
        "https://api.stripe.com/v1/checkout/sessions/" +
          encodeURIComponent(a.checkoutSessionId!),
        {
          headers: { Authorization: "Bearer " + key },
          redirect: "error",
          signal: AbortSignal.timeout(7000),
        }
      );
      if (!r.ok) continue;
      const s = await r.json();
      if (
        s.id !== a.checkoutSessionId ||
        s.livemode !== true ||
        s.currency !== "cad" ||
        s.metadata?.fixmydoor !== a.id ||
        s.client_reference_id !== a.id ||
        s.amount_total !== a.cents
      )
        continue;
      const paid =
        s.status === "complete" &&
        s.payment_status === "paid" &&
        /^pi_[a-zA-Z0-9]+$/.test(s.payment_intent);
      if (!paid && !(s.status === "expired" && s.payment_status === "unpaid"))
        continue;
      await settleVerifiedStripeCheckout({
        eventId: "recheck-" + a.id,
        attemptId: a.id,
        sessionId: s.id,
        cents: a.cents,
        paymentIntentId: s.payment_intent || null,
        kind: paid ? "SUCCEEDED" : "EXPIRED",
      });
    } catch {
      console.warn("Payment check deferred");
    }
  }
}
export async function reminders(now = new Date()) {
  const activation = await prisma.auditEvent.upsert({
    where: { id: "automatic-billing-start" },
    update: {},
    create: {
      id: "automatic-billing-start",
      action: "START",
      entityType: "BillingSchedule",
      entityId: "invoices",
      actorType: "SYSTEM",
      actorId: "worker",
    },
  });
  const rows = await prisma.invoice.findMany({
    where: {
      createdBy:{not:"booking-advance"},
      status: { in: ["ISSUED", "PARTIALLY_PAID"] },
      issuedAt: {
        gte: new Date(Math.max(+activation.createdAt, +now - 30 * day)),
        lte: new Date(+now - 6 * 3600000),
      },
      payments: { none: { cents: { lt: 0 } } },
      quote: {
        status: "ACCEPTED",
        booking: {
          customerConsent: true,
          emailOptOut: false,
          status: { not: "CANCELLED" },
        },
      },
    },
    include: {
      quote: { include: { depositRequest: true } },
      attempts: { select: { status: true } },
    },
  });
  for (const i of rows) {
    const today = now.toISOString().slice(0, 10);
    const deposit = i.paidCents === 0 && i.quote.depositRequest;
    const failed = i.attempts.some(a =>
      ["EXPIRED", "FAILED"].includes(a.status)
    );
    if(i.attempts.some(a=>a.status==="PENDING"))continue;
    const kind =
      failed && !i.paidCents
        ? "Retry"
        : deposit && deposit.dueOn === today
          ? "Deposit"
          : i.dueOn < today
            ? "Overdue"
            : "";
    if (!kind || i.paidCents >= i.totalCents) continue;
    if(await prisma.auditEvent.count({where:{entityType:'Recovery',entityId:i.id,action:{in:['stop','approve-arrival','approve-completion','help','arrival','completion']}}}))continue;
    const id = "auto-" + i.id + "-" + i.paidCents;
    await prisma.billingNotice.upsert({
      where: { id },
      update: {},
      create: { id, invoiceId: i.id, kind },
    });
  }
}
export function registerDesk(app: Express, auth: RequestHandler) {
  registerRecovery(app,auth);const url = "/api/admin/service-desk";
  const limit = rateLimit({ windowMs: 60000, max: 45 });
  app.post("/api/automation/missed-call", limit, async (req, res) => {
    const key = process.env.FMD_CALL_EVENT_KEY;
    const auth = Buffer.from(req.get("X-FMD-Call") || "");
    if (
      !key ||
      key.length < 32 ||
      process.env.STAGING_MODE === "true" ||
      auth.length !== Buffer.byteLength(key) ||
      !timingSafeEqual(auth, Buffer.from(key))
    )
      return void res.sendStatus(404);
    const body = z
      .object({
        eventId: z.string().regex(/^[a-zA-Z0-9_-]{5,100}$/),
        phone: z.string().regex(/^\+1[0-9]{10}$/),
      })
      .strict()
      .safeParse(req.body);
    if (!body.success) return void res.sendStatus(400);
    const id = "callback-" + body.data.eventId;
    try {
      await prisma.operationsTask.upsert({
        where: { id },
        update: {},
        create: {
          id,
          title: "Return missed call · " + body.data.phone,
          owner: "Management",
          due: local(new Date(), "America/Toronto").slice(0, 10),
        },
      });
      res.sendStatus(204);
    } catch {
      res.sendStatus(503);
    }
  });
  app.post("/api/openings", limit, async (req, res) => {
    res.set("Cache-Control", "no-store");
    if (req.body?.remote === true) {
      const remote = z.object({ remote: z.literal(true), date: z.iso.date(), zone: z.string().min(1).max(80) }).strict().safeParse(req.body);
      if (!remote.success || zoneFor("", remote.data.zone) !== remote.data.zone) return void res.sendStatus(400);
      const { date, zone } = remote.data;
      try {
        const starts = await remoteOpenings(prisma, date, zone);
        return void res.json({ zone, slots: starts.map(start => local(start, zone).slice(-5)) });
      } catch {
        return void res.sendStatus(503);
      }
    }
    const parsed = z
      .object({
        province: z.string().length(2),
        fsa: z.string().length(3),
        city: z.string().min(1).max(100),
        service: z.string().max(100),
        date: z.iso.date(),
      })
      .safeParse(req.body);
    if (!parsed.success) return void res.sendStatus(400);
    const { province, city, fsa, service, date } = parsed.data,
      zone = zoneFor(province);
    try {
      const slots = await prisma.$transaction(async tx => {
        const available: string[] = [];
        for (const start of range(date, zone)) {
          const end = new Date(+start + 7200000);
          const ids = await regionalTechnicians(
            tx,
            { province, city, fsa, category: bookingCategory(service) },
            end
          );
          if (!ids.length) continue;
          const blocks = await daysOff(tx, ids);
          const busy = await tx.job.findMany({
            where: {
              technicianId: { in: ids },
              status: { in: active },
              startsAt: { lt: end },
              endsAt: { gt: start },
            },
            select: { technicianId: true },
          });
          if (
            ids.some(
              id =>
                !busy.some(b => b.technicianId === id) &&
                !blocks.some(
                  b =>
                    b.id === id &&
                    Date.parse(b.start) < +end &&
                    Date.parse(b.end) > +start
                )
            )
          )
            available.push(local(start, zone).slice(-5));
        }
        return available;
      });
      res.json({ zone, slots });
    } catch {
      res.sendStatus(503);
    }
  });
  app.get("/api/service-prices",async(_req,res)=>{
    res.set("Cache-Control","no-store");
    try{res.json({prices:(await catalogue(prisma)).filter(r=>r.enabled)})}
    catch{res.sendStatus(503)}
  });
  app.post("/api/booking-offer",limit,async(req,res)=>{
    res.set("Cache-Control","private,no-store");
    const result=preview.safeParse(req.body);
    if(!result.success||!req.is("application/json"))return void res.sendStatus(400);
    try{
      const b=result.data;
      const rate=await reduced(prisma,await bookingOffer(prisma,b),await owner(prisma,b.email,req.session));
      res.json({rate:rate||null});
    }catch{res.sendStatus(503)}
  });
  app.post("/api/visit", limit, async (req, res) => {
    res.set("Cache-Control", "private,no-store");
    const parsed = input.safeParse(req.body);
    if (!parsed.success || !req.is("application/json"))
      return void res.sendStatus(400);
    try {
      const response=await prisma.$transaction(tx => visit(tx,parsed.data,req.session));
      if("notifyJob" in response && response.notifyJob){
        const {portalAlert}=await import("./booking-alerts");
        await portalAlert("job",response.notifyJob);
        res.json({saved:true});
      }else res.json(response);
    } catch {
      res.sendStatus(409);
    }
  });
  app.get(url, auth, async (req, res, next) => {
    try {
      res.set("Cache-Control", "private,no-store");
      const [prices, alerts, threads, payments, events] = await Promise.all([
        catalogue(prisma),
        prisma.bookingNotice.findMany({
          take: 40,
          orderBy: { createdAt: "desc" },
          select: {
            id: true,
            status: true,
            attempts: true,
            state: true,
            createdAt: true,
            bookingId: true,
          },
        }),
        prisma.auditEvent.findMany({
          where: { entityType: "VisitThread" },
          take: 60,
          orderBy: { createdAt: "desc" },
        }),
        prisma.paymentAttempt.findMany({
          where: { provider: "STRIPE" },
          orderBy: { id: "desc" },
          take: 50,
          select: {
            id: true,
            status: true,
            cents: true,
            refundedCents: true,
            paymentIntentId: true,
            invoice: { select: { id: true, number: true, customerName: true } },
          },
        }),
        prisma.auditEvent.findMany({
          where: { entityType: "StripeDispute" },
          orderBy: { createdAt: "desc" },
          take: 20,
        }),
      ]);
      res.json({
        prices,
        alerts:alerts.map(a=>({...a,status:a.status.startsWith("OPS_PUSH:")?"Management alert":a.status.startsWith("PORTAL_PUSH:")?"Portal · "+a.status.split(":")[1]:a.status.startsWith("CLIENT_PUSH:")?"Customer alert":a.status})),
        threads: threads.map(t => ({
          ...t,
          text: JSON.parse(t.metadata).text,
        })),
        payments,
        events,
      });
    } catch (e) {
      next(e);
    }
  });
  app.post(url, auth, async (req, res) => {
    const actorId = req.session.adminId!;
    try {
      const data = z
        .discriminatedUnion("action", [
          z.object({ action: z.literal("price"), rate: item }),
          z.object({
            action: z.literal("reply"),
            id: z.string().max(100),
            text: z.string().trim().min(1).max(500),
          }),
          z.object({
            action: z.literal("callback"),
            phone: z.string().regex(/^[+()0-9 .-]{7,25}$/),
          }),
        ])
        .parse(req.body);
      if (data.action === "price")
        await prisma.auditEvent.create({
          data: {
            actorId,
            actorType: "ADMIN",
            entityType: "ServiceRate",
            entityId: data.rate.code,
            action: "PUBLISH",
            metadata: JSON.stringify(data.rate),
          },
        });
      else if (data.action === "callback")
        await prisma.operationsTask.create({
          data: {
            owner: "Management",
            title: "Return missed call · " + data.phone,
            due: new Date().toISOString().slice(0, 10),
          },
        });
      else
        await prisma.$transaction(async tx => {
          const t = await tx.auditEvent.findFirstOrThrow({
            where: {
              id: data.id,
              entityType: "VisitThread",
              actorType: "CUSTOMER",
            },
          });
          if (
            !(
              await tx.operationsTask.updateMany({
                where: { id: t.id, done: false },
                data: { done: true },
              })
            ).count
          )
            throw Error();
          await tx.auditEvent.create({
            data: {
              id: "reply-" + t.id,
              entityType: "VisitThread",
              entityId: t.entityId,
              actorId,
              actorType: "ADMIN",
              action: "reply",
              metadata: JSON.stringify({ text: data.text }),
            },
          });
        });
      res.sendStatus(204);
    } catch {
      res.sendStatus(409);
    }
  });
  const stripe = liveStripe();
  if (stripe) {
    let running = false;
    setInterval(async () => {
      if (running) return;
      running = true;
      try {
        await reconcile(stripe.key);
        await reminders();
        await syncFees();
      } catch {
        console.warn("Payment checks deferred");
      } finally {
        running = false;
      }
    }, 900000).unref();
  }
}
