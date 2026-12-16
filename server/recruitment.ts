import { agreement, acknowledge, scopeCode, complianceRole } from "./compliance";
import { onsiteCategories, provinces, validFsa } from "../shared/regions";
import type { Express, RequestHandler } from "express";
import rateLimit from "express-rate-limit";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { prisma } from "./prisma";

const application = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.email().trim().max(180).transform(value => value.toLowerCase()),
  phone: z.string().trim().min(7).max(35),
  city: z.string().trim().min(2).max(100),
  province: z.enum(provinces),
  serviceFsa: z.string().trim().toUpperCase().length(3),
  serviceRadiusKm: z.coerce.number().int().min(10).max(500),
  requestedCategories: z.array(scopeCode).min(1).max(39), ...agreement,
  experience: z.string().trim().min(10).max(2000),
}).strict().refine(value => validFsa(value.province, value.serviceFsa));

const review = z.object({
  status: z.enum(["SCREENING", "INTERVIEW", "ONBOARDING", "CLOSED"]),
  note: z.string().trim().min(5).max(1000),
  version: z.number().int().positive(),
}).strict();

export function registerRecruitment(app: Express, staff: RequestHandler) {
  const root = "/api/technician-applications";
  const admin = "/api/admin/technician-applications";
  const limit = rateLimit({ windowMs: 60 * 60 * 1000, max: 6, standardHeaders: true, legacyHeaders: false });
  app.post(root, limit, async (req, res) => {
    res.set("Cache-Control", "no-store");
    const result = application.safeParse(req.body);
    if (!result.success) { res.sendStatus(400); return; }
    try {
      const {language,accepted,policyVersion,...data}=result.data;
      await prisma.$transaction(async tx=>{
        const applicant=await tx.technicianApplication.create({data:{...data,requestedCategories:JSON.stringify([...new Set(data.requestedCategories)])}});
        await acknowledge(tx,"applicant:"+applicant.id,"applicant:"+applicant.id,language);
      });
      res.sendStatus(202);
    } catch (e) {
      // A duplicate public submission cannot acknowledge for an existing applicant.
      res.sendStatus((e as {code?:string}).code==="P2002"?202:503);
    }
  });

  app.use(admin, (_req, res, next) => { res.set("Cache-Control", "private, no-store"); next(); }, staff, complianceRole);
  app.get(admin, async (req, res) => {
    const query = z.object({
      page: z.coerce.number().int().min(0).max(10000).default(0),
      status: z.enum(["NEW", "SCREENING", "INTERVIEW", "ONBOARDING", "CLOSED"]).default("NEW"),
    }).safeParse(req.query);
    if (!query.success) { res.sendStatus(400); return; }
    try {
      const rows = await prisma.technicianApplication.findMany({
        where: { status: query.data.status }, orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: 26, skip: query.data.page * 25,
      });
      res.json({ records: rows.slice(0, 25), hasMore: rows.length > 25 });
    } catch {
      res.sendStatus(503);
    }
  });

  app.patch(admin + "/:id", async (req, res) => {
    const input = review.safeParse(req.body);
    if (!input.success || !req.session.adminId) { res.sendStatus(400); return; }
    try {
      const changed = await prisma.$transaction(async tx => {
        const { status, note, version } = input.data;
        const result = await tx.technicianApplication.updateMany({
          where: { id: req.params.id, version, status: status === "ONBOARDING" ? "INTERVIEW" : { notIn:["CLOSED","ONBOARDING"] } },
          data: { status, reviewNote: note, version: { increment: 1 } },
        });
        if (!result.count) return false;
        if (status === "ONBOARDING") {
          const applicant = await tx.technicianApplication.findUniqueOrThrow({where:{id:req.params.id}});
          const existing = await tx.technician.findFirst({where:{email:{equals:applicant.email}}});
          if(existing) throw new Error("EXISTING_TECHNICIAN");
          await tx.technician.create({data:{id:"application-"+applicant.id,name:applicant.name,city:applicant.city.toUpperCase(),province:applicant.province,email:applicant.email,phone:applicant.phone,baseFsa:applicant.serviceFsa,serviceRadiusKm:applicant.serviceRadiusKm,requestedCategories:applicant.requestedCategories,experience:applicant.experience,notes:"",available:false,status:"PENDING_VERIFICATION"}});
        }
        await tx.auditEvent.create({ data: {
          id: randomUUID(), actorType: "admin", actorId: String(req.session.adminId),
          action: "TECHNICIAN_APPLICATION_" + status, entityType: "technician_application",
          entityId: req.params.id, metadata: "{}",
        } });
        return true;
      });
      res.sendStatus(changed ? 204 : 409);
    } catch (error) {
      if (error instanceof Error && error.message==="EXISTING_TECHNICIAN") { res.status(409).json({error:"Technician profile already exists. Review the existing profile."}); return; }
      res.sendStatus(503);
    }
  });
}
