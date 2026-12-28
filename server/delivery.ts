import {portalAlert,live} from "./booking-alerts";
import {queueClient} from "./client-alerts";
import {liveStripe} from "./stripe-test-config";
import {ready as paymentReady} from "./service-pay";
import { complianceRole,record } from "./compliance";
import {
  Router,
  type Request,
  type Response,
  type RequestHandler,
} from "express";
import { cityKey, onsiteCategories, validFsa } from "../shared/regions";
import { regionInput, jobTechnicianMatches, jobTechnicians } from "./regions";
import { declinedTechnicianSet, nextEligibleTechnician, technicianOfferDeadline } from "./dispatch";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "./prisma";
import {MAX_JOB_SITE_DISTANCE_METERS, MAX_PHONE_LOCATION_ACCURACY_METERS} from "./job-safety";
import { emailService, getPublicBaseUrl } from "./email";
import { createHash } from "node:crypto";
import { randomBytes } from "node:crypto";
import { decodeDataUrl } from "./attachments";
import { nextStates, categories } from "../shared/delivery";

const text = (n: number) => z.string().trim().min(1).max(n);
const note = z.string().trim().max(2000).default("");
const area = text(100).transform(s =>
  s.normalize("NFC").toLocaleUpperCase("en-CA")
);
const category = z.enum(categories);
const technician = z
  .object({
    name: text(120),
    phone: text(40),
    email: z.email().max(180),
    province: area,
    city: area,
    baseFsa: z.string().trim().toUpperCase().length(3),
    serviceRadiusKm: z.coerce.number().int().min(10).max(500),
    experience: note,
    notes: note,
    available: z.boolean(),
  })
  .strict()
  .refine(value => validFsa(value.province, value.baseFsa));
const statuses = z.enum([
  "APPLICANT",
  "PENDING_VERIFICATION",
  "APPROVED",
  "SUSPENDED",
  "INACTIVE",
]);
const grant = z
  .object({
    category,
    province: area,
    city: z.string().trim().max(100).transform(cityKey).default(""),
    evidence: text(500),
    expiresOn: z.iso.date(),
    scopeReviewed: z.literal(true),
    licensingReviewed: z.literal(true),
  })
  .strict();
const jobInput = z
  .object({
    quoteId: text(100),
    category,
    province: area,
    city: area,
    location: text(300),
    internalNotes: note,
  })
  .strict();

const action = z
  .object({
    version: z.number().int().positive(),
    status: text(30),
    technicianId: text(100).optional(),
    startsAt: z.iso.datetime().optional(),
    endsAt: z.iso.datetime().optional(),
    workPerformed: note,
    materials: note,
    customerSummary: note,
    labourMinutes: z.number().int().nonnegative().max(100000).default(0),
  })
  .strict();
class Denied extends Error {}
function requireCondition(value: unknown, message: string): asserts value {
  if (!value) throw new Denied(message);
}
const handle =
  (fn: (req: Request, res: Response) => Promise<unknown>): RequestHandler =>
  async (req, res) => {
    try {
      await fn(req, res);
    } catch (e) {
      if (e instanceof Denied) {
        res.status(409).json({ error: e.message });
        return;
      }
      if (e instanceof z.ZodError) {
        res.status(400).json({ error: "Invalid fields" });
        return;
      }
      if (e instanceof Prisma.PrismaClientKnownRequestError) {
        if (e.code === "P2025") {
          res.sendStatus(404);
          return;
        }
        if (["P2002", "P2034", "P2028"].includes(e.code)) {
          res.status(409).json({ error: "Record changed. Refresh and retry." });
          return;
        }
      }
      res.status(500).json({ error: "Delivery operation failed" });
    }
  };
export function deliveryRoutes() {
  const r = Router();
  r.use(complianceRole);
  r.get("/expansion-demand", handle(async (_req,res) => {
    const [requests,applicants,grants] = await Promise.all([
      prisma.booking.groupBy({by:["serviceProvince","city"],where:{visitMode:"ONSITE",serviceProvince:{not:null},city:{not:null}},_count:{_all:true}}),
      prisma.technicianApplication.groupBy({by:["province","city"],where:{status:{not:"CLOSED"}},_count:{_all:true}}),
      prisma.serviceGrant.findMany({where:{expiresOn:{gte:new Date().toISOString().slice(0,10)},technician:{available:true,status:"APPROVED"}},select:{province:true,city:true,technicianId:true,category:true}})
    ]);
    const rows = new Map<string,{province:string;city:string;requests:number;applicants:number;technicians:Set<string>}>();
    function region(province:string,city:string) {
      const key = JSON.stringify([province,cityKey(city)]);
      const row = rows.get(key) ?? {province,city:cityKey(city),requests:0,applicants:0,technicians:new Set<string>()};
      rows.set(key,row); return row;
    }
    for(const r of requests) if(r.city && r.serviceProvince) region(r.serviceProvince,r.city).requests+=r._count._all;
    for(const r of applicants) region(r.province,r.city).applicants+=r._count._all;
    for(const g of grants) if(onsiteCategories.some(c=>c===g.category)) region(g.province,g.city).technicians.add(g.technicianId);
    res.json([...rows.values()].map(r=>({...r,technicians:r.technicians.size})).sort((a,b)=>b.requests-a.requests));
  }));
  r.get("/coverage", handle(async (_req,res) => res.json(await prisma.regionalCoverage.findMany({orderBy:[{province:"asc"},{city:"asc"},{category:"asc"}]}))));
  r.put("/coverage", handle(async (req,res) => {
    const {active,evidence,verified,...scope} = z.object({active:z.boolean(), evidence:text(500), verified:z.boolean()}).loose().parse(req.body);
    const region = regionInput.parse(scope);
    requireCondition(!active || verified,"Review licensing, insurance and operational coverage before activating");
    const review = {active,evidence,reviewer:String(req.session.adminId),reviewedAt:new Date()};
    const saved = await prisma.$transaction(async tx=>{
      const rule = await tx.regionalCoverage.upsert({where:{province_city_fsa_category:region},create:{...region,...review},update:review});
      await tx.auditEvent.create({data:{id:randomBytes(16).toString("hex"),actorType:"admin",actorId:review.reviewer,action:active?"REGION_ACTIVATED":"REGION_SUSPENDED",entityType:"regional_coverage",entityId:JSON.stringify(region),metadata:JSON.stringify({evidence})}});
      return rule;
    });
    res.json(saved);
  }));
  r.get(
    "/technicians",
    handle(async (req, res) => {
      const q = z
        .object({
          category: category.optional(),
          city: area.optional(),
          available: z.enum(["true", "false"]).optional(),
          name: z.string().max(120).optional(),
        })
        .parse(req.query);
      res.json(
        await prisma.technician.findMany({
          where: {
            name: { contains: q.name },
            available:
              q.available === undefined ? undefined : q.available === "true",
            ...(q.category || q.city
              ? { grants: { some: { category: q.category, city: q.city } } }
              : {}),
          },
          orderBy: { name: "asc" },
          include: {
            grants: true,
            documents: { select: { id: true, kind: true, originalName: true, mediaType: true, status: true, reviewNote: true, expiresOn: true, reviewer: true, reviewedAt: true, createdAt: true } },
            jobs: {
              select: {
                id: true,
                status: true,
                description: true,
                completedAt: true,
              },
            },
          },
        })
      );
    })
  );
  r.post(
    "/technicians",
    handle(async (req, res) =>
      res
        .status(201)
        .json(
          await prisma.technician.create({ data: technician.parse(req.body) })
        )
    )
  );
  r.put(
    "/technicians/:id",
    handle(async (req, res) =>
      res.json(
        await prisma.technician.update({
          where: { id: req.params.id },
          data: technician.parse(req.body),
        })
      )
    )
  );
  r.post(
    "/technicians/:id/review",
    handle(async (req, res) => {
      const { status } = z
        .object({ status: statuses })
        .strict()
        .parse(req.body);
      const from: Record<string, string[]> = {
        PENDING_VERIFICATION: ["APPLICANT", "SUSPENDED", "INACTIVE"],
        APPROVED: ["PENDING_VERIFICATION"],
        SUSPENDED: ["APPROVED"],
        INACTIVE: [
          "APPLICANT",
          "PENDING_VERIFICATION",
          "APPROVED",
          "SUSPENDED",
        ],
      };
      requireCondition(from[status], "Invalid review decision");
      await prisma.$transaction(async tx=>{
      const n = await tx.technician.updateMany({
        where: { id: req.params.id, status: { in: from[status] } },
        data: { status },
      });
      requireCondition(n.count, "Invalid technician transition");
      await record(tx,"STATUS",req.params.id,"admin:"+req.session.adminId,{status});
      });
      res.sendStatus(204);
    })
  );
  r.get("/technicians/:id/documents/:documentId", handle(async (req, res) => {
    const document = await prisma.technicianDocument.findFirst({ where: { id: req.params.documentId, technicianId: req.params.id }, select: { content: true, mediaType: true, originalName: true } });
    if (!document) { res.sendStatus(404); return; }
    res.type(document.mediaType).set("X-Content-Type-Options", "nosniff").set("Content-Disposition", `attachment; filename="${document.originalName.replace(/["\\\r\n]/g, "_")}"`).send(Buffer.from(document.content));
  }));
  r.post("/technicians/:id/documents/:documentId/review", handle(async (req, res) => {
    const input = z.object({ status: z.enum(["VERIFIED", "REJECTED"]), note: text(1000), expiresOn: z.union([z.iso.date(), z.literal("")]).optional() }).strict().parse(req.body);
    requireCondition(!input.expiresOn || input.expiresOn >= new Date().toISOString().slice(0, 10), "Document verification has expired");
    const reviewer = String(req.session.adminId);
    const updated = await prisma.technicianDocument.updateMany({
      where: { id: req.params.documentId, technicianId: req.params.id },
      data: { status: input.status, reviewNote: input.note, reviewer, reviewedAt: new Date(), expiresOn: input.expiresOn || null },
    });
    requireCondition(updated.count === 1, "Verification document not found");
    await prisma.auditEvent.create({ data: { id: randomBytes(16).toString("hex"), actorType: "admin", actorId: reviewer, action: `TECHNICIAN_DOCUMENT_${input.status}`, entityType: "technician_document", entityId: req.params.documentId, metadata: JSON.stringify({ technicianId: req.params.id, note: input.note }) } });
    res.sendStatus(204);
  }));
  r.post(
    "/technicians/:id/grants",
    handle(async (req, res) => {
      const { scopeReviewed, licensingReviewed, ...data } = grant.parse(
        req.body
      );
      requireCondition(
        data.expiresOn >= new Date().toISOString().slice(0, 10),
        "Verification expired"
      );
      const identity = {
        technicianId: req.params.id,
        category: data.category,
        city: data.city,
        province: data.province,
      };
      const reviewer = String(req.session.adminId);
      res.json(
        await prisma.$transaction(async tx=>{
          await record(tx,"GRANT",identity.technicianId,"admin:"+reviewer,{...identity,...data});
          return tx.serviceGrant.upsert({
          where: { technicianId_category_province_city: identity },
          create: { ...identity, ...data, reviewer },
          update: {
            evidence: data.evidence,
            expiresOn: data.expiresOn,
            reviewedAt: new Date(),
            reviewer,
          },
        });})
      );
    })
  );
  r.get(
    "/jobs",
    handle(async (_req, res) =>
      res.json(
        await prisma.job.findMany({
          include: {
            photos: { select: { id: true, kind: true } },
            completionNotice:{select:{state:true,respondedAt:true,expiresAt:true}},
            completionEvidence: { select: { id: true, technicianId: true, afterPhotoId: true, accuracyMeters: true, distanceMeters: true, siteLocationSetAt: true, submittedAt: true } },
            materialCashApprovals: { select: { id: true, technicianId: true, description: true, amountCents: true, status: true, emailState: true, customerConsentAt: true, managementApprovedAt: true, collectedAt: true, receivedAt: true, createdAt: true } },
            history: { orderBy: { createdAt: "asc" } },
            quote: {
              select: { customerId: true, propertyId: true, bookingId: true, invoice:{select:{id:true}} },
            },
          },
          orderBy: { createdAt: "desc" },
        })
      )
    )
  );
  r.post("/jobs/:id/completion-email",handle(async(req,res)=>{
    const now = new Date();
    const updated = await prisma.jobCompletionNotice.updateMany({
      where:{jobId:req.params.id,job:{status:"COMPLETED"},state:{in:["accepted","skipped","failed","disputed"]},
        OR:[{state:{not:"accepted"}},{nextAt:{lte:now}}]},
      data:{state:"queued",tokenHash:null,recipientHash:null,expiresAt:null,respondedAt:null,attempts:0,nextAt:now,generation:{increment:1}}
    });
    requireCondition(updated.count===1,"This confirmation is already queued, confirmed or too recent to resend.");
    res.sendStatus(204);
  }));
  r.post("/jobs/:id/material-cash/:approvalId/cancel",handle(async(req,res)=>{
    await prisma.$transaction(async tx=>{
      const change=await tx.jobMaterialCashApproval.updateMany({where:{id:req.params.approvalId,jobId:req.params.id,status:{in:["REQUESTED","CUSTOMER_CONSENTED","AUTHORIZED"]}},data:{status:"CANCELLED",tokenExpiresAt:new Date()}});
      requireCondition(change.count===1,"Only uncollected requests can be withdrawn.");
      await tx.auditEvent.create({data:{id:randomBytes(16).toString("hex"),actorType:"admin",actorId:String(req.session.adminId),action:"MATERIALS_WITHDRAWN",entityType:"job_material_cash",entityId:req.params.approvalId,metadata:JSON.stringify({jobId:req.params.id})}});
    });
    res.sendStatus(204);
  }));
  r.post("/jobs/:id/site-location", handle(async (req, res) => {
    const input = z.object({ version: z.number().int().positive(), latitude: z.number().min(41).max(84), longitude: z.number().min(-142).max(-52), addressConfirmed: z.literal(true) }).strict().parse(req.body);
    await prisma.$transaction(async tx => {
      const job = await tx.job.findUniqueOrThrow({ where: { id: req.params.id }, select: { id: true, location: true, city: true, province: true, version: true, status: true } });
      requireCondition(job.version === input.version && !["COMPLETION_SUBMITTED", "REVIEW", "CANCELLED", "COMPLETED"].includes(job.status), "Job changed or is closed for location edits. Refresh before setting its location.");
      const updated = await tx.job.updateMany({ where: { id: job.id, version: input.version }, data: { siteLatitude: input.latitude, siteLongitude: input.longitude, siteLocationSetAt: new Date(), version: { increment: 1 } } });
      requireCondition(updated.count === 1, "Job changed. Refresh and retry.");
      await tx.auditEvent.create({ data: { id: randomBytes(16).toString("hex"), actorType: "admin", actorId: String(req.session.adminId), action: "JOB_SITE_PIN_CONFIRMED", entityType: "job", entityId: job.id, metadata: JSON.stringify({ addressConfirmed: true }) } });
    });
    res.sendStatus(204);
  }));
  r.post("/jobs/:id/material-cash/:approvalId/decision", handle(async (req, res) => {
    const input = z.object({ decision: z.enum(["APPROVED", "DECLINED"]) }).strict().parse(req.body);
    await prisma.$transaction(async tx => {
      const approval = await tx.jobMaterialCashApproval.findFirst({ where: { id: req.params.approvalId, jobId: req.params.id, status: "CUSTOMER_CONSENTED", customerConsentAt:{not:null}, tokenExpiresAt:{gt:new Date()}, job:{status:"IN_PROGRESS"} } });
      requireCondition(approval, "The customer must consent to the exact materials and amount before staff review.");
      const updated = await tx.jobMaterialCashApproval.updateMany({ where: { id: approval.id, status: "CUSTOMER_CONSENTED" }, data: { status: input.decision === "APPROVED" ? "AUTHORIZED" : "MANAGEMENT_DECLINED", managementApprovedAt: input.decision === "APPROVED" ? new Date() : null } });
      requireCondition(updated.count === 1, "Materials request changed. Refresh and retry.");
      await tx.auditEvent.create({ data: { id: randomBytes(16).toString("hex"), actorType: "admin", actorId: String(req.session.adminId), action: `MATERIALS_CASH_${input.decision}`, entityType: "job_material_cash", entityId: approval.id, metadata: JSON.stringify({ jobId: req.params.id, amountCents: approval.amountCents }) } });
    });
    res.sendStatus(204);
  }));
  r.post("/jobs/:id/material-cash/:approvalId/resend", handle(async (req, res) => {
    const token = randomBytes(32).toString("base64url");
    const result = await prisma.$transaction(async tx => {
      const approval = await tx.jobMaterialCashApproval.findFirst({ where: { id: req.params.approvalId, jobId: req.params.id, status: "REQUESTED" }, include: { job: { include: { quote: { include: { customer: { select: { email: true } }, booking: { select: { email: true, emailOptOut: true } } } } } } } });
      requireCondition(approval, "Only a pending customer request can be resent.");
      requireCondition(!approval.job.quote.booking?.emailOptOut, "Customer email communication is unavailable.");
      const recipient = approval.job.quote.booking?.email || approval.job.quote.customer.email;
      requireCondition(z.email().safeParse(recipient).success, "Customer email is unavailable.");
      await tx.jobMaterialCashApproval.update({ where: { id: approval.id }, data: { tokenHash: createHash("sha256").update(token).digest("hex"), tokenExpiresAt: new Date(Date.now() + 48 * 60 * 60 * 1000), emailState: "PENDING" } });
      return { approval, recipient };
    });
    const sent = await emailService.sendMaterialCashApprovalRequest(result.recipient, result.approval.job.reference, result.approval.job.category, result.approval.description, result.approval.amountCents, getPublicBaseUrl() + "/material-approval?lang="+(result.approval.job.province==="QC"?"fr":"en")+"#" + token, result.approval.job.province === "QC", result.approval.id+"-"+randomBytes(8).toString("hex")).catch(() => false);
    await prisma.jobMaterialCashApproval.update({ where: { id: result.approval.id }, data: { emailState: sent ? "SENT" : "FAILED" } });
    if (!sent) { res.status(503).json({ error: "The consent email could not be sent. Check email settings and retry." }); return; }
    res.sendStatus(204);
  }));
  r.post("/jobs/:id/material-cash/:approvalId/received", handle(async (req, res) => {
    await prisma.$transaction(async tx => {
      const approval = await tx.jobMaterialCashApproval.findFirst({ where: { id: req.params.approvalId, jobId: req.params.id, status: "COLLECTED" } });
      requireCondition(approval, "Only cash already collected under a customer-consented and staff-approved materials request can be received.");
      const receipt = await tx.jobPhoto.findFirst({ where: { jobId: approval.jobId, kind: "MATERIAL_RECEIPT", technicianId:approval.technicianId, materialApprovalId:approval.id, createdAt: { gte: approval.collectedAt! } }, select: { id: true } });
      requireCondition(receipt, "The materials purchase receipt is missing.");
      const updated = await tx.jobMaterialCashApproval.updateMany({ where: { id: approval.id, status: "COLLECTED" }, data: { status: "RECEIVED", receivedAt: new Date() } });
      requireCondition(updated.count === 1, "Materials cash status changed. Refresh and retry.");
      await tx.auditEvent.create({ data: { id: randomBytes(16).toString("hex"), actorType: "admin", actorId: String(req.session.adminId), action: "MATERIALS_CASH_RECEIVED_BY_COMPANY", entityType: "job_material_cash", entityId: approval.id, metadata: JSON.stringify({ jobId: req.params.id, amountCents: approval.amountCents, receiptPhotoId: receipt.id }) } });
    });
    res.sendStatus(204);
  }));
  r.post(
    "/jobs/:id/photos",
    handle(async (req, res) => {
      const { kind, image } = z
        .object({
          kind: z.enum(["BEFORE", "AFTER"]), consent:z.literal(true),
          image: z.string().max(2400064),
        })
        .strict()
        .parse(req.body);
      let bytes: Buffer;
      try {
        bytes = await decodeDataUrl(image);
      } catch {
        res.status(400).json({ error: "Invalid job photo" });
        return;
      }
      await prisma.$transaction(async tx => {
        const job = await tx.job.findUniqueOrThrow({
          where: { id: req.params.id },
        });
        requireCondition(
          !["CANCELLED", "COMPLETED"].includes(job.status),
          "Job closed"
        );
        requireCondition(
          (await tx.jobPhoto.count({ where: { jobId: job.id } })) < 12,
          "Photo limit reached"
        );
        await record(tx,"PHOTO_CONSENT",job.id,"admin:"+req.session.adminId,{kind,consent:true});
        await tx.jobPhoto.create({
          data: { jobId: job.id, kind, image: bytes },
        });
      });
      res.sendStatus(201);
    })
  );
  r.get(
    "/jobs/:id/photos/:photoId",
    handle(async (req, res) => {
      const photo = await prisma.jobPhoto.findFirstOrThrow({
        where: { jobId: req.params.id, id: req.params.photoId },
      });
      res
        .type("image/jpeg")
        .set("X-Content-Type-Options", "nosniff")
        .send(Buffer.from(photo.image));
    })
  );
  r.post(
    "/jobs",
    handle(async (req, res) => {
      const data = jobInput.parse(req.body);
      const job = await prisma.$transaction(async tx => {
        const existing = await tx.job.findUnique({
          where: { quoteId: data.quoteId },
        });
        if (existing) return existing;
        const quote = await tx.quotation.findUniqueOrThrow({
          where: { id: data.quoteId },
          include: { lines: { orderBy: { position: "asc" } } },
        });
        requireCondition(
          quote.status === "ACCEPTED",
          "Only accepted quotations can become jobs"
        );
        if(liveStripe() && quote.totalCents>0){
          const invoice=await tx.invoice.findUnique({where:{quoteId:quote.id}});
          if(invoice?.createdBy==="booking-advance")requireCondition(invoice.status==="PAID"&&quote.bookingId&&await tx.booking.count({where:{id:quote.bookingId,requestScope:"On-site inspection"}}),"Only paid inspection visits can be assigned before a final quote.");
          requireCondition(invoice && ["ISSUED","PARTIALLY_PAID","PAID"].includes(invoice.status),"Issue an invoice before dispatch.");
        }
        requireCondition(await paymentReady(tx,quote.id),"Wait for payment before assigning this job.");
        const { notes, ...agreement } = quote;
        const created = await tx.job.create({
          data: {
            ...data,
            reference: "FMD-" + randomBytes(8).toString("hex").toUpperCase(),
            description: quote.description,
            agreement: JSON.stringify(agreement),
            history: {
              create: { status: "DRAFT", actor: String(req.session.adminId) },
            },
          },
        });
        const nearest = await nextEligibleTechnician(
          tx,
          created,
          declinedTechnicianSet(created.declinedTechnicianIds)
        );
        if (!nearest) return created;
        const offered = await tx.job.update({
          where: { id: created.id },
          data: {
            status: "ASSIGNED",
            technicianId: nearest.technicianId,
            technicianResponse: "PENDING",
            technicianResponseDueAt: technicianOfferDeadline(),
            version: { increment: 1 },
          },
        });
        await tx.jobEvent.create({
          data: {
            jobId: created.id,
            status: "ASSIGNED",
            technicianId: nearest.technicianId,
            actor: "dispatch",
          },
        });
        await tx.auditEvent.create({
          data: {
            id: randomBytes(16).toString("hex"),
            actorType: "system",
            actorId: "national-dispatch",
            action: "JOB_OFFERED_TO_NEAREST_TECHNICIAN",
            entityType: "job",
            entityId: created.id,
            metadata: JSON.stringify({ distanceKm: nearest.distanceKm }),
          },
        });
        return offered;
      });
      if(job.technicianId)await portalAlert("job",job.id);
      res.json(job);
    })
  );
  r.get(
    "/jobs/:id/eligible",
    handle(async (req, res) => {
      const job = await prisma.job.findUniqueOrThrow({
        where: { id: req.params.id },
      });
      const matches = await jobTechnicianMatches(prisma, job);
      const technicians = await prisma.technician.findMany({
        where: { id: { in: matches.map(match => match.technicianId) } },
        select: { id: true, name: true, jobs: { where: { id: { not: job.id }, status: { in: ["ASSIGNED","SCHEDULED","EN_ROUTE","ON_SITE","IN_PROGRESS"] } }, select: { id: true } } },
      });
      const byId = new Map(technicians.map(technician => [technician.id, technician]));
      res.json(matches.flatMap(match => {
        const technician = byId.get(match.technicianId);
        return technician ? [{ id: technician.id, name: technician.name, activeJobs: technician.jobs.length, distanceKm: match.distanceKm }] : [];
      }));
    })
  );
  r.post(
    "/jobs/:id/actions",
    handle(async (req, res) => {
      const a = action.parse(req.body);
      await prisma.$transaction(async tx => {
        const j = await tx.job.findUniqueOrThrow({
          where: { id: req.params.id },
        });
        requireCondition(
          j.version === a.version && nextStates[j.status]?.includes(a.status),
          "Invalid or stale job transition"
        );
        if (["SCHEDULED","ASSIGNED"].includes(a.status)) requireCondition(await paymentReady(tx,j.quoteId),"Wait for payment before dispatch.");
        let technicianId = j.technicianId,
          startsAt = j.startsAt,
          endsAt = j.endsAt;
        if (a.status === "ASSIGNED") {
          technicianId = a.technicianId ?? null;
          startsAt = endsAt = null;
        }
        if (["READY", "CANCELLED"].includes(a.status)) {
          technicianId = null;
          startsAt = endsAt = null;
        }
        if (a.status === "SCHEDULED") {
          requireCondition(j.technicianResponse==="ACCEPTED","The technician must accept first.");
          requireCondition(
            a.startsAt && a.endsAt,
            "Enter a start and end time"
          );
          startsAt = new Date(a.startsAt);
          endsAt = new Date(a.endsAt);
          requireCondition(
            endsAt > startsAt && endsAt > new Date(),
            "Invalid appointment interval"
          );
          requireCondition(
            !(await tx.job.count({
              where: {
                id: { not: j.id },
                technicianId,
                status: { in: ["SCHEDULED","EN_ROUTE","ON_SITE","IN_PROGRESS"] },
                startsAt: { lt: endsAt },
                endsAt: { gt: startsAt },
              },
            })),
            "Technician already scheduled"
          );
        }
        if (["ASSIGNED", "SCHEDULED", "IN_PROGRESS"].includes(a.status)) {
          requireCondition(
            technicianId &&
              (await jobTechnicians(tx,j,new Date(Math.max(Date.now(), endsAt?.valueOf() ?? 0)))).includes(technicianId),
            "Technician lacks current approval, availability or verified service coverage"
          );
        }
        if(["READY","CANCELLED","ASSIGNED","COMPLETED"].includes(a.status)){
          requireCondition(!(await tx.jobMaterialCashApproval.count({where:{jobId:j.id,status:{in:["REQUESTED","CUSTOMER_CONSENTED","AUTHORIZED","COLLECTED"]}}})), "Resolve the materials request before closing or reassigning this job.");
        }
        const done = a.status === "COMPLETED";
        if(done) requireCondition(j.workPerformed && j.customerSummary && j.labourMinutes>0,"Review the submitted completion report first.");
        if (done) {
          const proof = await tx.jobCompletionEvidence.findUnique({ where: { jobId: j.id } });
          requireCondition(proof && proof.technicianId === technicianId && proof.accuracyMeters <= MAX_PHONE_LOCATION_ACCURACY_METERS && proof.distanceMeters <= MAX_JOB_SITE_DISTANCE_METERS && j.siteLocationSetAt && proof.siteLocationSetAt.getTime() === j.siteLocationSetAt.getTime(), "A valid on-site GPS check, matching confirmed address pin, and technician completion proof are required.");
          requireCondition(await tx.jobPhoto.count({ where: { id: proof.afterPhotoId, jobId: j.id, technicianId, kind: "AFTER" } }) === 1, "The required private after-work photo is missing.");
        }
        if (done)
          requireCondition(
            a.customerSummary.trim().length >= 5,
            "Record the review decision"
          );
        if(a.status==="ON_HOLD" && ["COMPLETION_SUBMITTED","REVIEW"].includes(j.status)){
          const proof=await tx.jobCompletionEvidence.findUnique({where:{jobId:j.id}});
          if(proof){
            await record(tx,"RETURNED_FOR_REWORK",j.id,"admin:"+req.session.adminId,{afterPhotoId:proof.afterPhotoId,submittedAt:proof.submittedAt});
            await tx.jobCompletionEvidence.delete({where:{jobId:j.id}});
          }
        }
        const saved = await tx.job.updateMany({
          where: { id: j.id, version: a.version },
          data: {
            status: a.status,
            technicianId,
            startsAt,
            endsAt,
            version: { increment: 1 },
            ...(a.status === "ASSIGNED"
              ? { technicianResponse: "PENDING", technicianResponseAt: null, technicianResponseDueAt: technicianOfferDeadline(), declinedTechnicianIds: "[]" }
              : {}),
            ...(a.status === "READY" || a.status === "CANCELLED" || done
              ? { technicianResponseDueAt: null }
              : {}),
            ...(done
              ? {
                  completedAt: new Date(),

                }
              : {}),
          },
        });
        requireCondition(saved.count, "Job changed");
        await record(tx,"JOB_"+a.status,j.id,"admin:"+req.session.adminId,{technicianId,version:a.version,review:a.customerSummary});
        await tx.jobEvent.create({
          data: {
            jobId: j.id,
            status: a.status,
            actor: String(req.session.adminId),
            technicianId,
            startsAt,
            endsAt,
          },
        });
        if (done) {
          const quote = await tx.quotation.findUniqueOrThrow({where:{id:j.quoteId},select:{bookingId:true}});
          if(quote.bookingId){
            const changed=await tx.booking.updateMany({where:{id:quote.bookingId,status:{not:"CANCELLED"}},data:{status:"COMPLETED"}});
            requireCondition(changed.count===1,"Check the linked booking before closing this job.");
          }
          await tx.jobCompletionNotice.create({data:{jobId:j.id}});
        }
      });
      if(["ASSIGNED","SCHEDULED"].includes(a.status))await portalAlert("job",req.params.id);
      if(live()&&a.status==="COMPLETED") {
        await prisma.booking.findFirst({where:{quotations:{some:{job:{id:req.params.id}}},status:"COMPLETED"}})
          .then(b=>b && queueClient(b,"CLOSED:"+req.params.id)).catch(()=>console.warn("Completion push unavailable"));
      }
      res.sendStatus(204);
    })
  );
  return r;
}
