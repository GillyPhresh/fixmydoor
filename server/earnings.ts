import {MAX_JOB_SITE_DISTANCE_METERS,MAX_PHONE_LOCATION_ACCURACY_METERS} from "./job-safety";
import {policy} from "./benefits";
import {registerReceipts} from "./receipts";
import { connectKey, transferMatches, inspectPlatform, destinationState } from "./connect";
import rateLimit from "express-rate-limit";
import { secondFactor } from "./executive-security";
import { transferKey, prepareTransfer, sendReservedTransfer } from "./technician-transfer";
import { stripe } from "./memberships";
export function eligibleLabour(lines: string, subtotal: number) {
  try {
    const rows = JSON.parse(lines);
    if (!Array.isArray(rows) || !rows.length) return 0;
    let net = 0,
      total = 0;
    for (const l of rows) {
      if (
        !["Labour", "Material"].includes(l.kind) ||
        !Number.isSafeInteger(l.quantity) ||
        l.quantity < 1 ||
        !Number.isSafeInteger(l.unitCents) ||
        l.unitCents < 0
      )
        return 0;
      const sum = l.quantity * l.unitCents;
      total += sum;
      if (l.kind === "Labour") net += sum;
    }
    return total === subtotal ? net : 0;
  } catch {
    return 0;
  }
}
import { createHash } from "node:crypto";
import type { Prisma } from "@prisma/client";
import type { Express, RequestHandler } from "express";
import { z } from "zod";
import { prisma } from "./prisma";

export function splitLabour(labour: number, percent: number) {
  if (
    !Number.isSafeInteger(labour) ||
    labour < 1 ||
    labour > 2147483647 ||
    !Number.isInteger(percent) ||
    percent < 0 ||
    percent > 100
  )
    throw Error("Invalid terms");
  const fee = Math.round((labour * percent) / 100);
  return { labour, percent, fee, technician: labour - fee };
}

async function records(
  tx: Prisma.TransactionClient,
  jobId?: string,
  technicianId?: string
) {
  const {commission}=await policy(tx);
  const jobs = await tx.job.findMany({
    where: {
      id: jobId,
      status: "COMPLETED",
      technicianId: technicianId ?? { not: null },
      quote: { invoice: { currency: "CAD", issuedAt: { not: null } } },
    },
    select: {
      id: true,
      reference: true,
      completedAt: true,
      completionEvidence: true,
      siteLocationSetAt:true,
      photos:{where:{kind:"AFTER"},select:{id:true,technicianId:true}},
      materialCashApprovals:{where:{status:{in:["REQUESTED","CUSTOMER_CONSENTED","AUTHORIZED","COLLECTED"]}},select:{id:true}},
      completionNotice:{select:{state:true,respondedAt:true}},
      technicianId: true,
      technician: { select: { name: true } },
      quote: {
        select: {
          bookingId: true,
          invoice: {
            select: {
              id: true,
              number: true,
              subtotalCents: true,
              lines: true,
              paidCents: true,
              totalCents: true,
              status: true,
              payments: {
                select: { id: true, method: true, cents: true },
                orderBy: { id: "asc" },
              },
            },
          },
        },
      },
    },
    orderBy: { completedAt: "desc" },
  });
  const approvals = await tx.auditEvent.findMany({
    where: {
      entityType: "JobEarnings",
      entityId: technicianId ? { in: jobs.map(j => j.id) } : jobId,
    },
    orderBy: { createdAt: "desc" },
  });
  const payouts = new Set(
    (
      await tx.auditEvent.findMany({
        where: {
          entityType: "PayoutApproval",
          entityId: { in: jobs.map(j => j.id) },
        },
        select: { id: true },
      })
    ).map(r => r.id)
  );
  const settlements = await tx.auditEvent.findMany({
    where: {
      entityType: { in: ["ConnectReconciliation", "BankSettlement"] },
      entityId: { in: jobs.map(j => j.id) },
    },
    orderBy: { createdAt: "desc" },
  });
  const pending = new Set((await tx.auditEvent.findMany({
    where:{entityType:"StripeTransferRequest",entityId:{in:jobs.map(j=>j.id)}},
    select:{entityId:true}
  })).map(e=>e.entityId));
  const releases = await tx.auditEvent.findMany({
    where: { id: { in: [...payouts] } },
    select: { id: true, createdAt: true },
  });
  return jobs.flatMap(job => {
    const { lines, ...i } = job.quote.invoice!;
    const cap = eligibleLabour(lines, i.subtotalCents);
    const prior = approvals.find(a => a.entityId === job.id);
    const proof=job.completionEvidence;
    const verified=proof && proof.technicianId===job.technicianId &&
      proof.siteLocationSetAt.getTime()===job.siteLocationSetAt?.getTime() &&
      proof.distanceMeters<=MAX_JOB_SITE_DISTANCE_METERS && proof.accuracyMeters<=MAX_PHONE_LOCATION_ACCURACY_METERS &&
      job.photos.some(p=>p.id===proof.afterPhotoId && p.technicianId===job.technicianId);
    const completionEmailState=job.completionNotice?.state??"missing";
    const paymentComplete =
      i.status === "PAID" &&
      i.totalCents === i.paidCents &&
      i.subtotalCents > 0 &&
      i.payments.every(p =>
        ["CASH", "BANK_TRANSFER", "CHEQUE", "STRIPE", "STRIPE_REFUND"].includes(
          p.method
        )
      ) &&
      i.payments.reduce((n, p) => n + p.cents, 0) === i.paidCents;
    const eligible=!!verified && !job.materialCashApprovals.length && completionEmailState==="confirmed" &&
      !!job.completionNotice?.respondedAt && paymentComplete;
    if ((!job.completionEvidence||!paymentComplete) && !prior) return [];
    const legacy = createHash("sha256")
      .update(JSON.stringify([job.id, job.technicianId, i]))
      .digest("hex");
    const token = createHash("sha256")
      .update(JSON.stringify([legacy, lines]))
      .digest("hex");
    const version = prior?.id === "earn-" + legacy ? legacy : token;
    const settlement = settlements.find(s => s.entityId === job.id);
    const release = releases.find(s => s.id === "release-" + version);
    const allocation = prior ? JSON.parse(prior.metadata) : null;
    const valid =
      allocation &&
      allocation.labour > 0 &&
      allocation.labour <= cap &&
      Number.isInteger(allocation.percent) &&
      allocation.percent >= 0 &&
      allocation.percent <= 100 &&
      allocation.technicianId === job.technicianId &&
      allocation.invoiceId === i.id;
    const split = valid
      ? splitLabour(allocation.labour, allocation.percent)
      : null;
    const matched =
      !settlement ||
      (release && JSON.parse(settlement.metadata).token === version);
    const approved =
      prior?.id === "earn-" + version &&
      eligible &&
      matched &&
      split &&
      allocation.fee === split.fee &&
      allocation.technician === split.technician
        ? split
        : null;
    return [
      {
        id: job.id,
        job: job.reference,
        name: job.technician?.name,
        invoice: i.number,
        invoiceId: i.id,
        cap,commission,projected:eligible&&cap>0?splitLabour(cap,commission):null,
        reconciled: !!settlement && !!approved,
        settledBy:
          settlement?.entityType === "BankSettlement"
            ? "bank"
            : settlement
              ? "stripe"
              : null,
        settledOn: settlement?.createdAt.toISOString() ?? null,
        releaseOn: release?.createdAt.toISOString() ?? null,
        completedOn: job.completedAt?.toISOString() ?? null,
        technicianId: job.technicianId,
        connect: !!connectKey(),
        transferPending: pending.has(job.id) && !settlement,
        canTransfer: !!transferKey() && !!approved && !release && !settlement && !pending.has(job.id)
          && i.payments.length===1 && i.payments[0].method==="STRIPE",
        token: version,
        eligible,
        completionEmailState,
        approved,
        approvedOn: approved ? prior!.createdAt.toISOString() : null,
        payoutApproved: !!approved && !!release,
        review: (!!prior || !!settlement) && !approved,
      },
    ];
  });
}

async function transferOrder(tx:Prisma.TransactionClient,id:string,token:string,cents:number) {
  const [row]=await records(tx,id);
  if (!row?.canTransfer || !row.eligible || row.review || !row.technicianId || row.token!==token
      || row.approved?.technician!==cents || row.payoutApproved || row.settledBy) throw Error("Ineligible");
  const technician=row.technicianId;
  await tx.technician.findFirstOrThrow({where:{id:technician,status:"APPROVED"},select:{id:true}});
  const link=await tx.auditEvent.findFirstOrThrow({where:{id:"connect-"+technician,entityType:"ConnectAccount",entityId:technician}});
  const payment=await tx.invoicePayment.findFirstOrThrow({where:{invoiceId:row.invoiceId,method:"STRIPE",actor:"stripe-webhook"}});
  const attempt=await tx.paymentAttempt.findFirstOrThrow({where:{invoiceId:row.invoiceId,provider:"STRIPE",
    paymentIntentId:payment.reference,cents:payment.cents,currency:"CAD",status:"SUCCEEDED",refundedCents:0}});
  return {job:row.job,token,technician,destination:JSON.parse(link.metadata).account as string,
    intent:payment.reference,attempt:attempt.id,gross:payment.cents,cents};
}

export async function technicianStatement(id: string) {
  if (!id) return [];
  return (await records(prisma, undefined, id))
    .filter(r => r.approved || r.review)
    .map(
      ({
        job,
        approved,
        review,
        payoutApproved,
        transferPending,
        reconciled,
        approvedOn,
        releaseOn,
        settledBy,
        settledOn,
      }) => ({
        job,
        approved,
        review,
        payoutApproved,
        transferPending,
        reconciled,
        approvedOn,
        releaseOn: approved ? releaseOn : null,
        settledBy: reconciled ? settledBy : null,
        settledOn: reconciled ? settledOn : null,
      })
    );
}

export function registerEarnings(app: Express, auth: RequestHandler) {
  registerReceipts(app,auth);
  const path = "/api/admin/earnings";
  app.get(path, auth, async (_req, res, next) => {
    try {
      res.set("Cache-Control", "no-store").json(await records(prisma));
    } catch (e) {
      next(e);
    }
  });
  app.post(path + "/transfer", auth, rateLimit({windowMs:60000,max:5,keyGenerator:(req:import("express").Request)=>req.session.adminId!}), async (req,res) => {
    const key = transferKey();
    if (!key) return void res.sendStatus(503);
    const input = z.object({id:z.string().min(1).max(120), token:z.string().regex(/^[a-f0-9]{64}$/),
      cents:z.number().int().positive(), code:z.string().regex(/^\d{6}$/), confirmed:z.literal(true)}).strict().safeParse(req.body);
    if (!req.is("application/json") || !input.success) return void res.sendStatus(400);
    const {id,token,cents,code}=input.data;
    const actorId=req.session.adminId!;
    try {
      if (!await secondFactor(actorId,code,true)) return void res.sendStatus(403);
      const order = await transferOrder(prisma,id,token,cents);
      const prepared = await prepareTransfer(order,key);
      // Recheck all local facts after the provider reads. Commit the unique claim BEFORE sending.
      await prisma.$transaction(async tx=>{
        const current = await transferOrder(tx,id,token,cents);
        if (JSON.stringify(current)!==JSON.stringify(order)) throw Error("Changed");
        const common={actorType:"ADMIN",actorId,entityId:id};
        await tx.auditEvent.create({data:{...common,id:"release-"+token,entityType:"PayoutApproval",
          action:"APPROVED_FOR_PAYOUT",metadata:JSON.stringify({token,cents})}});
        await tx.auditEvent.create({data:{...common,id:"stripe-request-"+id,entityType:"StripeTransferRequest",
          action:"TRANSFER_RESERVED",metadata:JSON.stringify(prepared)}});
      });
      const transfer=await sendReservedTransfer(prepared,key);
      await prisma.auditEvent.create({data:{id:"verified-"+transfer,entityId:id,actorType:"ADMIN",actorId,
        entityType:"ConnectReconciliation",action:"TRANSFER_VERIFIED",metadata:JSON.stringify({transfer,token})}});
      res.sendStatus(204);
    } catch {
      // A timeout may mean Stripe received the transfer. Never retry or switch to bank automatically.
      res.sendStatus(409);
    }
  });
  app.post(path + "/bank", auth, async (req, res, next) => {
    const input = z
      .object({
        id: z.string().min(1).max(120),
        token: z.string().regex(/^[a-f0-9]{64}$/),
        cents: z.number().int().positive().max(2147483647),
        reference: z
          .string()
          .trim()
          .regex(/^[A-Za-z0-9][A-Za-z0-9-]{5,63}$/),
        confirmed: z.literal(true),
      })
      .strict()
      .safeParse(req.body);
    if (!input.success || !req.is("application/json"))
      return void res.sendStatus(400);
    const { id, token, cents, reference } = input.data;
    const normalized = reference.toUpperCase().replaceAll("-", "");
    if (normalized.length < 6) return void res.sendStatus(400);
    try {
      const ok = await prisma.$transaction(async tx => {
        const [row] = await records(tx, id);
        if (
          !row?.approved ||
          !row.payoutApproved ||
          row.review ||
          row.reconciled ||
          row.token !== token ||
          row.transferPending ||
          row.approved.technician !== cents
        )
          return false;
        await tx.auditEvent.create({
          data: {
            id:
              "bank-paid-" +
              createHash("sha256").update(normalized).digest("hex"),
            actorType: "ADMIN",
            actorId: req.session.adminId!,
            entityType: "BankSettlement",
            entityId: id,
            action: "BANK_TRANSFER_RECORDED",
            metadata: JSON.stringify({
              token,
              cents,
              technicianId: row.technicianId,
              invoiceId: row.invoiceId,
              ending: normalized.slice(-4),
            }),
          },
        });
        return true;
      });
      res.sendStatus(ok ? 204 : 409);
    } catch (e: any) {
      if (e.code === "P2002") return void res.sendStatus(409);
      next(e);
    }
  });
  app.post(path + "/match",auth,async(req,res)=>{
    const key=connectKey();
    const data=z.object({id:z.string().min(1).max(120),token:z.string().length(64)}).strict().safeParse(req.body);
    if(!key||!req.is("application/json")||!data.success)return void res.sendStatus(400);
    try{
      const [row]=await records(prisma,data.data.id);
      if(!row?.approved||row.token!==data.data.token||!row.payoutApproved||row.reconciled||row.review)throw Error();
      const link=await prisma.auditEvent.findUniqueOrThrow({where:{id:"connect-"+row.technicianId}});
      const account=JSON.parse(link.metadata).account;
      if(!/^acct_[A-Za-z0-9]+$/.test(account))throw Error();
      if(await inspectPlatform(key)!=="verified")throw Error();
      const destination=await stripe(key,"accounts/"+account);
      if(destinationState(destination,row.technicianId!,account)!=="ready")throw Error();
      const list=await stripe(key,"transfers?limit=100&destination="+account);
      const matches=list.data.filter((t:unknown)=>transferMatches(t,account,row.job,row.approved!.technician));
      if(matches.length!==1)throw Error();
      res.set("Cache-Control","no-store").json({transfer:matches[0].id});
    }catch{res.sendStatus(409)}
  });
  app.post(path + "/reconcile", auth, async (req, res) => {
    const key = connectKey(),
      input = z
        .object({
          id: z.string().max(120),
          transfer: z.string().regex(/^tr_[A-Za-z0-9]{5,100}$/),
        })
        .strict()
        .safeParse(req.body);
    if (!key || !input.success || !req.is("application/json")) {
      res.sendStatus(400);
      return;
    }
    try {
      const { transfer, id } = input.data;
      if(await inspectPlatform(key)!=="verified")throw Error();
      const result = await stripe(key, "transfers/" + transfer);
      await prisma.$transaction(async db => {
        const [row] = await records(db, id);
        if (row?.transferPending) {
          const pending = await db.auditEvent.findUniqueOrThrow({where:{id:"stripe-request-"+id}});
          const reserved = JSON.parse(pending.metadata);
          if (result.source_transaction!==reserved.charge || result.metadata?.approval!==reserved.token
              || row.token!==reserved.token || result.destination!==reserved.destination) throw Error("Check reservation");
        }
        const job = await db.job.findUniqueOrThrow({ where: { id } });
        const link = await db.auditEvent.findUniqueOrThrow({
          where: { id: "connect-" + job.technicianId },
        });
        if (
          !row?.approved ||
          !row.payoutApproved ||
          row.reconciled ||
          result.id !== transfer ||
          !transferMatches(
            result,
            JSON.parse(link.metadata).account,
            row.job,
            row.approved.technician
          )
        )
          throw Error();
        await db.auditEvent.create({
          data: {
            id: "verified-" + transfer,
            actorType: "ADMIN",
            actorId: req.session.adminId!,
            entityId: id,
            entityType: "ConnectReconciliation",
            action: "TRANSFER_VERIFIED",
            metadata: JSON.stringify({ transfer, token: row.token }),
          },
        });
      });
      res.sendStatus(204);
    } catch {
      res.sendStatus(409);
    }
  });
  app.post(path + "/approval", auth, async (req, res, next) => {
    const input = z
      .object({
        id: z.string().min(1).max(120),
        token: z.string().regex(/^[a-f0-9]{64}$/),
        confirmed: z.literal(true),
      })
      .strict()
      .safeParse(req.body);
    if (!input.success || !req.is("application/json")) {
      res.sendStatus(400);
      return;
    }
    const { id, token } = input.data;
    try {
      const ok = await prisma.$transaction(async tx => {
        const [row] = await records(tx, id);
        if (
          !row?.approved ||
          row.payoutApproved ||
          row.reconciled ||
          row.token !== token ||
          !row.eligible ||
          row.approved.technician <= 0
        )
          return false;
        await tx.auditEvent.create({
          data: {
            id: "release-" + token,
            entityType: "PayoutApproval",
            entityId: id,
            actorType: "ADMIN",
            actorId: req.session.adminId!,
            action: "APPROVED_FOR_PAYOUT",
            metadata: JSON.stringify({
              cents: row.approved.technician,
              invoiceId: row.invoiceId,
            }),
          },
        });
        return true;
      });
      res.sendStatus(ok ? 204 : 409);
    } catch (e: any) {
      if (e.code === "P2002") {
        res.sendStatus(409);
        return;
      }
      next(e);
    }
  });
  app.post(path, auth, async (req, res, next) => {
    const input = z
      .object({
        id: z.string().min(1).max(120),
        token: z.string().regex(/^[a-f0-9]{64}$/),
        labour: z.number().int().positive().max(2147483647),
        percent: z.number().int().min(0).max(100),
        agreed: z.literal(true),
      })
      .strict()
      .safeParse(req.body);
    if (!input.success || !req.is("application/json")) {
      res.sendStatus(400);
      return;
    }
    try {
      const { id, token, labour, percent } = input.data;
      const ok = await prisma.$transaction(async tx => {
        const [row] = await records(tx, id);
        if (
          !row?.eligible ||
          row.approved ||
          row.review ||
          row.settledBy ||
          token !== row.token ||
          percent < row.commission || labour > row.cap
        )
          return false;
        const split = splitLabour(labour, percent);
        await tx.auditEvent.create({
          data: {
            id: "earn-" + token,
            entityType: "JobEarnings",
            entityId: id,
            actorType: "ADMIN",
            actorId: req.session.adminId!,
            action: "approved",
            metadata: JSON.stringify({
              ...split,
              invoiceId: row.invoiceId,
              technicianId: (await tx.job.findUniqueOrThrow({ where: { id } }))
                .technicianId,
            }),
          },
        });
        return true;
      });
      res.sendStatus(ok ? 204 : 409);
    } catch (e: any) {
      if (e.code === "P2002") {
        res.sendStatus(409);
        return;
      }
      next(e);
    }
  });
}
export type EarningsRow = Awaited<ReturnType<typeof records>>[number];
