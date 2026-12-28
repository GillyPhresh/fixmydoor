import {invoicePackage} from "../shared/service-prices";
import {parseStatusHistory} from "./bookings";
import {registerPaymentReview} from "./payment-review";
import {registerAccountReview} from "./account-review";
import {registerVisits} from "./visits";
import {registerWorkQueue} from "./work-queue";
import {payPath} from "./service-pay";
import {ownSessions,summarize} from "./insights";
import { createHmac, timingSafeEqual } from "node:crypto";
import type { Express, RequestHandler } from "express";
import { z } from "zod";
import { prisma } from "./prisma";
import {heldOffers,offerPreview} from "./offer-mail";
import { emailService,getPublicBaseUrl } from "./email";
import { isStagingMode } from "./staging";
import { managers } from "./auth";
import { liveStripe } from "./stripe-test-config";

const CANADA = "America/Toronto";
const localDay = (d: Date) =>
  d.toLocaleDateString("en-CA", { timeZone: CANADA });
const open = ["ISSUED", "PARTIALLY_PAID"];
const actions = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("assign"),
    title: z.string().trim().min(2).max(150),
    owner: z.enum(["CEO", "CTO"]),
    due: z.iso.date(),
  }),
  z.object({
    action: z.literal("toggle"),
    id: z.string().max(120),
    done: z.boolean(),
  }),
  z.object({action:z.literal("revokeSession"),key:z.string().regex(/^[a-f0-9]{64}$/)}).strict(),
  z.object({ action: z.literal("signOutOthers") }).strict(),
  z.object({ action: z.literal("retryBooking"), id: z.string().max(120) }),
  z.object({ action: z.literal("retry"), id: z.string().max(120) }),
  z.object({ action: z.literal("remind"), id: z.string().max(120) }),
]);

import {financeAlert,portalAlert} from "./booking-alerts";
import {state as recoveryState} from "./recovery";
export async function processBilling(
  id: string,
  send = emailService.sendBillingNotice.bind(emailService),
  notify = financeAlert
) {
  if (isStagingMode) return;
  const claim = await prisma.billingNotice.updateMany({
    where: { id, state: "queued", nextAt: { lte: new Date() } },
    data: { attempts: { increment: 1 }, nextAt: new Date(Date.now() + 180000) },
  });
  if (!claim.count) return;
  const job = await prisma.billingNotice.findUniqueOrThrow({ where: { id } });
  const invoice = await prisma.invoice.findUniqueOrThrow({
    where: { id: job.invoiceId },
    include: {
      quote: {
        include: {
          booking: true,
          depositRequest:true,
          customer: { include: { organization: true } },
        },
      },
    },
  });
  const { customer, booking } = invoice.quote;
  const flow=await recoveryState(prisma,invoice.id);
  const closed=!open.includes(invoice.status)||booking?.status==="CANCELLED"||invoice.quote.status!=="ACCEPTED"||invoice.paidCents>=invoice.totalCents||!!await prisma.invoicePayment.count({where:{invoiceId:invoice.id,cents:{lt:0}}});
  const blocked=closed||flow.stop||!!flow.approved;
  if(job.kind==="Office"){
    const result=blocked||invoice.paidCents?"skipped":await notify("unpaid",invoice.id)?"accepted":"failed";
    await prisma.billingNotice.update({where:{id},data:{state:result}});
    return result;
  }
  const campaign=id.startsWith("recover-")||id.startsWith("auto-")&&flow.events.some(e=>["deposit","link","full"].includes(e.action))&&!invoice.paidCents;
  const manual=id.startsWith("manual-");
  const expires=id.startsWith("recover-help")?180:id.startsWith("recover-options")?1440:4320;
  const waiting=["help","arrival","completion"].includes(flow.request||"");
  if((job.kind==="Retry"&&(closed||flow.stop||(!manual&&(flow.approved||waiting))||
     (campaign||manual)&&!booking?.customerConsent||campaign&&(invoice.paidCents||Date.now()-+job.createdAt>expires*60000)))||
     (job.kind==="Terms"&&(closed||!flow.approved||!booking?.customerConsent))||
     (flow.stop&&["Overdue","Deposit"].includes(job.kind))){
    await prisma.billingNotice.update({where:{id},data:{state:"skipped"}});return "skipped";
  }
  // Only invite a retry if Stripe still reports an open unpaid checkout.
  if((campaign||manual)&&job.kind==="Retry"){
    const a=await prisma.paymentAttempt.findFirst({where:{invoiceId:invoice.id,status:"PENDING"}});
    if(a){
      const config=liveStripe();
      const s=config&&a.provider==="STRIPE"&&a.checkoutSessionId?
        await fetch("https://api.stripe.com/v1/checkout/sessions/"+encodeURIComponent(a.checkoutSessionId),{
          headers:{Authorization:"Bearer "+config.key},redirect:"error",signal:AbortSignal.timeout(7000)
        }).then(r=>r.ok?r.json():null).catch(()=>null):null;
      if(!s||s.id!==a.checkoutSessionId||!s.livemode||s.metadata?.fixmydoor!==a.id||s.client_reference_id!==a.id||s.amount_total!==a.cents||s.currency!=="cad"||s.status!=="open"||s.payment_status!=="unpaid"){
        const state=job.attempts<3?"queued":"skipped";
        await prisma.billingNotice.update({where:{id},data:{state,nextAt:new Date(Date.now()+300000)}});
        return state;
      }
    }
  }
  const org = customer.organization;
  const payment = job.paymentId
    ? await prisma.invoicePayment.findFirst({
        where: { id: job.paymentId, invoiceId: invoice.id },
      })
    : null;
  if(payment&&job.kind==="Receipt"&&job.attempts===1)await notify("paid",invoice.id).catch(()=>false);
  if(!org && job.attempts===1){
    if(payment&&job.kind==="Receipt")await portalAlert("receipt",invoice.id);
    if(!blocked&&job.id==="issue-"+invoice.id)await portalAlert("invoice",invoice.id);
  }
  const address = (org?.email || customer.email).trim().toLowerCase();
  const recipient = await prisma.portalAccount.findFirst({
    where: {
      status: "ACTIVE",
      email: address,
      ...(org
        ? {
            organizationMemberships: {
              some: {
                organizationId: org.id,
                status: "ACTIVE",
                role: { in: ["ORG_ADMIN", "BILLING"] },
                revokedAt: null,
              },
            },
          }
        : { customerId: customer.id, kind: "CUSTOMER" }),
    },
    select: { id: true },
  });
  const approval =
    (job.id==="issue-"+invoice.id || job.id.startsWith("auto-") || ["fixed-service","booking-advance","booking-balance"].includes(invoice.createdBy)) &&
    await prisma.auditEvent.findFirst({where:{id:"guest-pay-"+invoice.id,entityId:invoice.id,action:"GUEST_PAYMENT_EMAIL_APPROVED"}});
  const approvedAddress=!!approval && !!process.env.SESSION_SECRET && approval.metadata===JSON.stringify({
    addressHash:createHmac("sha256",process.env.SESSION_SECRET).update(address).digest("hex")
  });
  const guest=approvedAddress && !recipient && !org && customer.category==="Individual" && !!liveStripe();
  const automatic=!campaign&&job.id.startsWith("auto-");
  const pending=automatic&&await prisma.paymentAttempt.count({where:{invoiceId:invoice.id,status:"PENDING"}});
  if(pending&&job.kind==="Retry"&&job.attempts<5&&invoice.paidCents===0&&booking?.status!=="CANCELLED"){
    await prisma.billingNotice.update({where:{id},data:{nextAt:new Date(Date.now()+24*3600000)}});
    return "queued";
  }
  let state = "skipped";
  if (
    (!automatic || (!pending && invoice.quote.status==="ACCEPTED" && booking?.customerConsent && booking.status!=="CANCELLED" && job.id==="auto-"+invoice.id+"-"+invoice.paidCents && !await prisma.invoicePayment.count({where:{invoiceId:invoice.id,cents:{lt:0}}}))) &&
    (!approval || approvedAddress) && (recipient || guest) &&
    (!org || org.status === "ACTIVE") &&
    !booking?.emailOptOut &&
    z.email().safeParse(address).success &&
    (job.paymentId
      ? payment
      : open.includes(invoice.status) &&
        invoice.paidCents < invoice.totalCents &&
        (job.kind !== "Overdue" || invoice.dueOn < localDay(new Date())))
  ) {
    const sent = await send(
      address,
      id,
      job.kind==="Terms"?flow.approved!.action:job.kind,
      invoice.number,
      payment?.cents ?? (job.kind==="Deposit"&&invoice.quote.depositRequest?invoice.quote.depositRequest.amountCents:invoice.totalCents - invoice.paidCents),
      org?.id || "",
      (!payment || guest) && liveStripe()?payPath(invoice.id):undefined,guest,
      job.kind==="Refund"?undefined:invoicePackage(invoice,booking?.visitMode==="REMOTE"),
      parseStatusHistory(booking?.statusHistory)[0]?.mailLanguage==="fr",
      booking?.status==="PENDING"
    ).catch(() => false);
    state = sent ? "accepted" : job.attempts >= 5 ? "failed" : "queued";
  }
  await prisma.billingNotice.update({
    where: { id },
    data: { state, nextAt: new Date(Date.now() + 60000 * 2 ** job.attempts) },
  });
  return state;
}

export async function operationsReport(month: string,owner:string,current:string) {
  const today = localDay(new Date());
  const [
    invoices,
    payments,
    attempts,
    billing,
    mail,
    tasks,
    devices,
    regions,
    agenda,
    audit,
  ] = await Promise.all([
    prisma.invoice.findMany({
      where: { currency: "CAD", status: { in: open } },
      select: {
        id: true,
        number: true,
        customerName: true,
        dueOn: true,
        totalCents: true,
        paidCents: true,
      },
      orderBy: { dueOn: "asc" },
    }),
    prisma.invoicePayment.findMany({
      where: {
        invoice: { currency: "CAD" },
        method: {
          in: ["CASH", "CHEQUE", "BANK_TRANSFER", "STRIPE", "STRIPE_REFUND"],
        },
        createdAt: {
          gte: new Date(month + "-01T00:00:00Z"),
          lt: new Date(Date.parse(month + "-01T00:00:00Z") + 32 * 86400000),
        },
      },
      select: {
        createdAt: true,
        method: true,
        cents: true,
        invoice: { select: { id: true, number: true, quote:{select:{booking:{select:{serviceProvince:true}}}} } },
      },
      orderBy: { createdAt: "desc" },
    }),
    prisma.paymentAttempt.findMany({
      where: { provider: "STRIPE", status: "PENDING" },
      select: {
        invoiceId: true,
        cents: true,
        invoice: { select: { number: true } },
      },
    }),
    prisma.billingNotice.findMany({
      orderBy: { createdAt: "desc" },
      take: 100,
    }),
    prisma.bookingNotice.findMany({
      where:{NOT:{status:{startsWith:"AUTO_PUSH_"}},OR:[{status:{notIn:["REMINDER_24H","REMINDER_2H"]}},{attempts:{gt:0}}]},
      orderBy: { createdAt: "desc" },
      take: 100,
      select: {
        id: true,
        bookingId: true,
        status: true,
        state: true,
        attempts: true,
        createdAt: true,
      },
    }),
    prisma.operationsTask.findMany({
      orderBy: [{ done: "asc" }, { due: "asc" }],
      take: 150,
    }),
    prisma.managementDevice.groupBy({ by: ["adminId"], _count: true }),
    prisma.booking.groupBy({ by: ["serviceProvince"], _count: true }),
    prisma.booking.findMany({
      where: {
        status: "CONFIRMED",
        appointmentTime: { gte: new Date().toISOString() },
      },
      orderBy: { appointmentTime: "asc" },
      take: 40,
      select: {
        id: true,
        name: true,
        appointmentTime: true,
        timeZone: true,
        repairType: true,
      },
    }),
    prisma.auditEvent.findMany({
      where: { entityType: "Operations" },
      orderBy: { createdAt: "desc" },
      take: 20,
      select: { actorId: true, action: true, createdAt: true },
    }),
  ]);
  const outcomes=await prisma.booking.groupBy({by:["serviceProvince","status"],_count:true});
  const [renewals,receipts]=await Promise.all([
    prisma.maintenanceAgreement.findMany({where:{status:"ACTIVE",endOn:{lte:localDay(new Date(Date.now()+30*86400000))}},orderBy:{endOn:"asc"},select:{id:true,endOn:true,property:{select:{label:true}}}}),
    prisma.auditEvent.findMany({where:{entityType:"JobReceipt"},orderBy:{createdAt:"desc"},take:40,select:{id:true,metadata:true,createdAt:true}})
  ]);
  const admins = await prisma.admin.findMany({
    select: { id: true, username: true },
  });
  const role = (id: string) =>
    managers.get(admins.find(a => a.id === id)?.username || "")?.title;
  const sessions=(await ownSessions(prisma,owner,current)).map(s=>s.public);
  const requests=await prisma.booking.findMany({where:{createdAt:{gte:new Date(month+"-01T00:00:00Z"),lt:new Date(Date.parse(month+"-01T00:00:00Z")+32*86400000)}},select:{createdAt:true,serviceProvince:true,status:true,customerId:true,repairType:true}});
  const ledger = payments
    .map(p => ({ ...p, date: localDay(p.createdAt) }))
    .filter(p => p.date.startsWith(month));
  return {
    outcomes,
    renewals,
    feedback: receipts.map(({id,createdAt,metadata})=>{
      const {reference,rating,comment}=JSON.parse(metadata) as {reference:string;rating:number;comment:string};
      return {id,createdAt,reference,rating,comment};
    }),
    today,month,sessions,insights:summarize(month,requests,ledger),
    ledger,
    attempts,
    invoices: invoices.map(i => ({
      ...i,
      balance: i.totalCents - i.paidCents,
    })),
    tasks,
    regions,
    agenda,
    audit: audit.map(a => ({
      actor: role(a.actorId),
      action: a.action,
      createdAt: a.createdAt,
    })),
    devices: ["CEO", "CTO"].map(owner => ({
      owner,
      count: devices
        .filter(d => role(d.adminId) === owner)
        .reduce((sum, d) => sum + d._count, 0),
    })),
    heldOffers: await heldOffers(prisma),
    stripe: !!liveStripe(),
    email: !isStagingMode && !!process.env.RESEND_API_KEY,
    notices: [
      ...billing.map(b => ({
        id: b.id,
        label: b.kind,
        href: "/admin/commercial#invoice/" + b.invoiceId,
        state: b.state,
        attempts: b.attempts,
        createdAt: b.createdAt,
        billing: true,
      })),
      ...mail.map(m => ({
        id: m.id,
        label: m.status.startsWith("OPS_PUSH:")?"Management alert":m.status.startsWith("PORTAL_PUSH:")?"Portal · "+m.status.split(":")[1]:m.status.startsWith("CLIENT_PUSH:")?"Customer alert":m.status,
        href: m.bookingId?"/admin?tab=jobs&booking=" + m.bookingId:"/admin/notify",
        state: m.state,
        attempts: m.attempts,
        createdAt: m.createdAt,
        billing: false,
      })),
    ].sort((a, b) => +b.createdAt - +a.createdAt),
  };
}
export function registerOperations(app: Express, auth: RequestHandler) {
  app.get("/api/admin/operations/offer-preview",auth,(req,res)=>{
    res.set("Cache-Control","private, no-store").set("Referrer-Policy","no-referrer").type("html").send(offerPreview(getPublicBaseUrl(),"booking@fixmydoor.ca",req.query.lang==="fr"));
  });
  registerWorkQueue(app,auth);
  registerVisits(app,auth);
  registerAccountReview(app,auth);
  registerPaymentReview(app,auth);
  const route = "/api/admin/operations";
  app.get("/api/automation/operations",async(req,res,next)=>{
    const key=process.env.FMD_N8N_REPORT_KEY;
    const supplied=Buffer.from(req.get("X-FMD-Report")||"");
    if(!key||key.length<32||isStagingMode||supplied.length!==Buffer.byteLength(key)||!timingSafeEqual(supplied,Buffer.from(key))){
      res.sendStatus(404);return;
    }
    try{
      const [pending,overdue,billing,bookings,lateTasks]=await Promise.all([
        prisma.booking.count({where:{status:"PENDING"}}),
        prisma.invoice.count({where:{currency:"CAD",status:{in:open},dueOn:{lt:localDay(new Date())}}}),
        prisma.billingNotice.count({where:{state:"failed"}}),
        prisma.bookingNotice.count({where:{state:"failed",NOT:{status:{startsWith:"AUTO_PUSH_"}}}}),
        prisma.operationsTask.count({where:{done:false,due:{lt:localDay(new Date())}}})
      ]);
      res.set("Cache-Control","no-store").json({pending,overdue,failedEmails:billing+bookings,lateTasks,checkedAt:new Date()});
    }catch(e){next(e)}
  });
  app.get(route, auth, async (req, res, next) => {
    const month = req.query.month ?? localDay(new Date()).slice(0, 7);
    if (typeof month !== "string" || !/^20\d\d-(0[1-9]|1[012])$/.test(month)) {
      res.sendStatus(400);
      return;
    }
    try {
      res
        .set("Cache-Control", "private,no-store")
        .json(await operationsReport(month,req.session.adminId!,req.sessionID));
    } catch (e) {
      next(e);
    }
  });
  app.post(route, auth, async (req, res, next) => {
    const parsed = actions.safeParse(req.body);
    if (!parsed.success || !req.is("application/json")) {
      res.sendStatus(400);
      return;
    }
    const data = parsed.data;
    try {
      const ok = await prisma.$transaction(async tx => {
        let id = "";
        if(data.action==="revokeSession"){
          const target=(await ownSessions(tx,req.session.adminId!,req.sessionID)).find(s=>s.public.key===data.key&&!s.public.current)
          if(!target)return false
          id=data.key
          if(!(await tx.session.deleteMany({where:{sid:target.sid}})).count)return false
        } else if (data.action === "signOutOthers") {
          id=req.session.adminId!;
          if(!id || !req.sessionID) return false;
          await tx.$executeRaw`DELETE FROM "Session" WHERE sid <> ${req.sessionID} AND json_extract(CASE WHEN json_valid(data) THEN data ELSE '{}' END, '$.adminId') = ${id}`;
        } else if (data.action === "assign") {
          const { action, ...task } = data;
          id = (await tx.operationsTask.create({ data: task })).id;
        } else {
          id = data.id;
          if (data.action === "toggle") {
            if (
              !(
                await tx.operationsTask.updateMany({
                  where: { id, done: !data.done },
                  data: { done: data.done },
                })
              ).count
            )
              return false;
          } else if (data.action === "retryBooking") {
            // Keep the original notice ID and appointment for provider deduplication and worker checks.
            const changed = await tx.bookingNotice.updateMany({
              where: { id, state: "failed", NOT:{status:{startsWith:"AUTO_PUSH_"}} },
              data: { state: "queued", attempts: 0, nextAt: new Date() },
            });
            if (!changed.count) return false;
          } else if (data.action === "retry") {
            if (
              !(
                await tx.billingNotice.updateMany({
                  where: { id, state: "failed" },
                  data: { state: "queued", attempts: 0, nextAt: new Date() },
                })
              ).count
            )
              return false;
          } else {
            const today = localDay(new Date());
            const invoice = await tx.invoice.findFirst({
              where: {
                id,
                status: { in: open },
                dueOn: { lt: today },
                currency: "CAD",
              },
            });
            if (
              !invoice ||
              invoice.totalCents <= invoice.paidCents ||
              (await tx.billingNotice.count({
                where: {
                  invoiceId: id,
                  kind: "Overdue",
                  createdAt: { gte: new Date(Date.now() - 7 * 86400000) },
                },
              }))
            )
              return false;
            await tx.billingNotice.create({
              data: {
                id: "due-" + id + "-" + today,
                invoiceId: id,
                kind: "Overdue",
              },
            });
          }
        }
        await tx.auditEvent.create({
          data: {
            actorType: "ADMIN",
            actorId: req.session.adminId!,
            action:
              data.action === "toggle"
                ? data.done
                  ? "completed"
                  : "reopened"
                : data.action,
            entityType: "Operations",
            entityId: id,
          },
        });
        return true;
      });
      res.sendStatus(ok ? 204 : 409);
    } catch (e) {
      next(e);
    }
  });
  if (!isStagingMode && process.env.NODE_ENV === "production") {
    setInterval(async () => {
      try {
        const jobs = await prisma.billingNotice.findMany({
          where: { state: "queued", nextAt: { lte: new Date() } },
          orderBy: { nextAt: "asc" },
          take: 8,
        });
        for (const job of jobs) await processBilling(job.id);
      } catch {
        console.warn("Billing queue delayed");
      }
    }, 30000).unref();
  }
}
