import { createHash } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { randomUUID } from "node:crypto";
import type { RequestHandler, Router, Express } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { prisma } from "./prisma";
import { scopes, policyVersion } from "../shared/scopes";
import { provinces, cityKey, bookingCategory } from "../shared/regions";
import {
  policyEN,
  policyFR,
  acceptanceEN,
  acceptanceFR,
} from "../shared/policy";

type DB = Prisma.TransactionClient;
const language = z.enum(["en", "fr"]);
const text = z.string().trim().min(5).max(2000);
const id = z.string().trim().min(1).max(120);
export const scopeCode = id.refine(code => scopes.some(s => s.code === code));
export const agreement = {
  accepted: z.literal(true),
  language,
  policyVersion: z.literal(policyVersion),
};
export const complianceRole: RequestHandler = (req, res, next) => {
  const ids = (process.env.FMD_COMPLIANCE_ADMIN_IDS || "")
    .split(",")
    .map(v => v.trim())
    .filter(Boolean);
  if (!req.session.adminId || !ids.includes(String(req.session.adminId))) {
    res
      .status(403)
      .json({ error: "Compliance administrator access required." });
    return;
  }
  next();
};
export async function record(
  db: DB,
  kind: string,
  subject: string,
  actor: string,
  data: object
) {
  const row = await db.complianceEntry.create({
    data: { kind, subject, actor, payload: JSON.stringify(data) },
  });
  await db.auditEvent.create({
    data: {
      id: randomUUID(),
      actorType: actor.split(":")[0],
      actorId: actor.slice(actor.indexOf(":") + 1),
      action: "COMPLIANCE_" + kind,
      entityType: "compliance",
      entityId: String(row.id),
      metadata: JSON.stringify({ subject }),
    },
  });
  return row;
}
export async function acknowledge(
  db: DB,
  subject: string,
  actor: string,
  lang: "en" | "fr"
) {
  return record(db, "POLICY", subject, actor, {
    language: lang,
    version: policyVersion,
    document: lang === "en" ? policyEN : policyFR,
    statement: lang === "en" ? acceptanceEN : acceptanceFR,
  });
}
async function latest(db: DB, kind: string, subject: string) {
  const row = await db.complianceEntry.findFirst({
    where: { kind, subject },
    orderBy: { id: "desc" },
  });
  return row ? { ...JSON.parse(row.payload), entryId: row.id } : null;
}
export async function notices(db: DB, tech: string, province: string) {
  const rows = await db.complianceEntry.findMany({
    where: {
      OR: [
        { kind: "NOTICE", subject: { in: ["CA", province] } },
        { kind: "ACK", subject: tech },
      ],
    },
    orderBy: { id: "desc" },
  });
  const seen = new Set(
    rows.filter(r => r.kind === "ACK").map(r => JSON.parse(r.payload).noticeId)
  );
  return rows
    .filter(r => r.kind === "NOTICE")
    .map(r => ({ ...JSON.parse(r.payload), id: r.id, seen: seen.has(r.id) }));
}
const restricted =
  /locksmith|rekey|deadbolt|\blocks?\b|cylinder|cylindre|barillet|lock[ -]?(pick|out|repair|install|replacement)|unlock|serrur|déverrouill|access control|contrôle d.accès|alarm|security system|système de sécurité|electric|électri|wiring|câblage|plumb|plomb|\bgas\b|\bgaz\b|hvac|cvac|chauffage|climatisation|fire protection|incendie|structur|construction|renovat|rénovat|roof|toitur|height|hauteur|asbestos|amiante|hazardous|matières dangereuses/i;
export async function jobScope(db: DB, jobId: string) {
  const job = await db.job.findUnique({
    where: { id: jobId },
    include: {
      quote: {
        include: { lines: true, booking: { select: { repairType: true } } },
      },
    },
  });
  const category = bookingCategory(job?.quote.booking?.repairType ?? "");
  if (category && !["MAINTENANCE", "ASSEMBLY"].includes(category)) return null;
  if (
    !job ||
    job.quote.status !== "ACCEPTED" ||
    restricted.test(
      [
        job.description,
        job.quote.description,
        job.quote.booking?.repairType,
        ...job.quote.lines.map(l => l.description),
      ].join(" ")
    )
  )
    return null;
  return {
    category: job.category,
    province: job.province,
    city: cityKey(job.city),
    fingerprint: createHash("sha256")
      .update(
        JSON.stringify([
          job.quoteId,
          job.category,
          job.city,
          job.province,
          job.location,
          job.description,
          job.quote.version,
          job.quote.description,
          job.quote.lines.map(l => l.description).sort(),
        ])
      )
      .digest("hex"),
  };
}
export async function approvedForJob(
  db: DB,
  jobId: string,
  tech: string,
  through = new Date()
) {
  const date = through.toISOString().slice(0, 10);
  const company = await latest(db, "COMPANY", jobId);
  if (!company?.approved || company.expiresOn < date) return false;
  const scope = await jobScope(db, jobId);
  if (
    !scope ||
    company.fingerprint !== scope.fingerprint ||
    !scopes.some(s => s.code === company.scope && s.category === scope.category)
  )
    return false;
  const provider = await latest(db, "PROVIDER", JSON.stringify([jobId, tech]));
  if (
    !provider?.approved ||
    provider.companyId !== company.entryId ||
    provider.expiresOn < date
  )
    return false;
  const profile = await db.technician.findUnique({
    where: { id: tech },
    include: {
      documents: {
        select: { kind: true, status: true, expiresOn: true, id: true },
      },
      portalAccount: { select: { status: true, kind: true } },
    },
  });
  if (
    profile?.status !== "APPROVED" ||
    !profile.available ||
    profile.portalAccount?.status !== "ACTIVE" ||
    profile.portalAccount.kind !== "TECHNICIAN"
  )
    return false;
  const restriction = await latest(db, "RESTRICTION", tech);
  if (restriction?.blocked) return false;
  const status = await latest(db, "STATUS", tech);
  if (status && status.entryId > provider.entryId) return false;
  if ((await latest(db, "POLICY", tech))?.version !== policyVersion)
    return false;
  if (
    (await notices(db, tech, scope.province)).some(n => n.mandatory && !n.seen)
  )
    return false;
  return company.documents.every((kind: string) =>
    profile.documents.some(
      d =>
        d.kind === kind &&
        provider.ids.includes(d.id) &&
        d.status === "VERIFIED" &&
        (d.expiresOn
          ? d.expiresOn >= date
          : !["TRADE_LICENSE", "INSURANCE"].includes(kind))
    )
  );
}
const expiry = z.iso
  .date()
  .refine(d => d >= new Date().toISOString().slice(0, 10));
const decision = { approved: z.boolean(), evidence: text, expiresOn: expiry };
const command = z.discriminatedUnion("kind", [
  z
    .object({
      kind: z.literal("COMPANY"),
      jobId: id,
      scope: scopeCode,
      source: z.url(),
      localReview: z.literal(true),
      licence: z.boolean(),
      insurance: z.boolean(),
      certificate: z.boolean().default(false),
      ...decision,
    })
    .strict(),
  z
    .object({
      kind: z.literal("PROVIDER"),
      jobId: id,
      tech: id,
      companyId: z.number().int().positive(),
      screened: z.literal(true),
      ...decision,
    })
    .strict(),
  z
    .object({
      kind: z.literal("NOTICE"),
      province: z.enum(["CA", ...provinces]),
      en: text,
      fr: text,
      severity: z.enum(["INFO", "IMPORTANT", "CRITICAL"]),
      mandatory: z.boolean(),
    })
    .strict(),
  z
    .object({
      kind: z.literal("RESTRICTION"),
      tech: id,
      blocked: z.boolean(),
      evidence: text,
    })
    .strict(),
  z
    .object({
      kind: z.literal("CHANGE_REVIEW"),
      requestId: z.number().int().positive(),
      quoteId: z.string().trim().max(120),
      evidence: text,
    })
    .strict(),
  z
    .object({
      kind: z.literal("CASE"),
      caseId: id,
      status: z.enum([
        "INVESTIGATING",
        "RESOLVED",
        "APPEAL_REVIEW",
        "REOPENED",
      ]),
      evidence: text,
    })
    .strict(),
]);
const guard =
  (handler: RequestHandler): RequestHandler =>
  async (req, res, next) => {
    res.set("Cache-Control", "private, no-store");
    try {
      await handler(req, res, next);
    } catch (e) {
      if (e instanceof z.ZodError)
        res
          .status(400)
          .json({ error: "Invalid or missing compliance fields." });
      else if (e instanceof ReviewError)
        res.status(409).json({ error: e.message });
      else res.sendStatus(503);
    }
  };
class ReviewError extends Error {}
export function registerCompliance(app: Express, auth: RequestHandler) {
  const admin = "/api/admin/compliance";
  app.post(
    "/api/service-reports",
    rateLimit({ windowMs: 3600000, max: 8 }),
    guard(async (req, res) => {
      const data = z
        .object({
          reference: id,
          contact: z.email().max(180),
          type: z.enum([
            "PAYMENT",
            "SAFETY",
            "DAMAGE",
            "PRIVACY",
            "CONDUCT",
            "INCOMPLETE",
            "APPEAL",
            "OTHER",
          ]),
          details: text,
          evidence: z.string().max(2000).optional(),
        })
        .strict()
        .parse(req.body);
      const caseId = randomUUID();
      await prisma.$transaction(tx =>
        record(tx, "REPORT", caseId, "public:unverified", data)
      );
      res.status(201).json({ caseId });
    })
  );
  app.get(
    admin,
    auth,
    complianceRole,
    guard(async (req, res) => {
      const rows = await prisma.complianceEntry.findMany({
        take: 60,
        where: {
          id: {
            lt: req.query.before
              ? z.coerce.number().int().positive().parse(req.query.before)
              : undefined,
          },
        },
        orderBy: { id: "desc" },
      });
      res.json(
        rows.map(({ payload, ...row }) => ({
          ...row,
          data: {
            ...JSON.parse(payload),
            document: undefined,
            statement: undefined,
            fingerprint: undefined,
          },
        }))
      );
    })
  );
  app.post(
    admin,
    auth,
    complianceRole,
    guard(async (req, res) => {
      const c = command.parse(req.body);
      const actor = "admin:" + req.session.adminId;
      await prisma.$transaction(async db => {
        if (c.kind === "NOTICE")
          return record(db, c.kind, c.province, actor, c);
        if (c.kind === "CHANGE_REVIEW") {
          const request = await db.complianceEntry.findFirstOrThrow({
            where: { id: c.requestId, kind: "CHANGE" },
          });
          const original = await db.job.findUniqueOrThrow({
            where: { id: request.subject },
            include: { quote: true },
          });
          if (await latest(db, "CHANGE_REVIEW", String(c.requestId)))
            throw new ReviewError("Already reviewed.");
          if (c.quoteId) {
            const extra = await db.quotation.findUnique({
              where: { id: c.quoteId },
            });
            const consent = await db.auditEvent.findFirst({
              where: {
                actorType: "portal",
                action: "QUOTATION_DECISION",
                entityType: "quotation",
                entityId: c.quoteId,
                createdAt: { gte: request.createdAt },
              },
            });
            if (
              !extra ||
              extra.id === original.quoteId ||
              extra.customerId !== original.quote.customerId ||
              extra.status !== "ACCEPTED" ||
              extra.createdAt < request.createdAt ||
              !consent ||
              JSON.parse(consent.metadata).decision !== "ACCEPTED"
            )
              throw new ReviewError(
                "A separate new quote accepted by this customer in the portal is required."
              );
          }
          return record(db, c.kind, String(c.requestId), actor, {
            ...c,
            jobId: request.subject,
            status: c.quoteId ? "SEPARATE_JOB_REQUIRED" : "DECLINED",
          });
        }
        if (c.kind === "CASE") {
          if (!(await latest(db, "REPORT", c.caseId)))
            throw new ReviewError("Report not found.");
          return record(db, c.kind, c.caseId, actor, c);
        }
        if (c.kind === "RESTRICTION") {
          await db.technician.findUniqueOrThrow({ where: { id: c.tech } });
          return record(db, c.kind, c.tech, actor, c);
        }
        if (c.kind === "COMPANY") {
          const job = await jobScope(db, c.jobId);
          if (
            !job ||
            !provinces.some(p => p === job.province) ||
            !job.city ||
            !scopes.some(s => s.code === c.scope && s.category === job.category)
          )
            throw new ReviewError(
              "Accepted quote and matching unrestricted scope required."
            );
          const documents = [
            "IDENTITY",
            "TRAINING",
            ...(c.licence ? ["TRADE_LICENSE"] : []),
            ...(c.insurance ? ["INSURANCE"] : []),
            ...(c.certificate ? ["OTHER"] : []),
          ];
          return record(db, c.kind, c.jobId, actor, {
            ...c,
            ...job,
            documents,
          });
        }
        const company = await latest(db, "COMPANY", c.jobId);
        if (!company?.approved || c.companyId !== company.entryId)
          throw new ReviewError("Refresh the company review first.");
        const docs = await db.technicianDocument.findMany({
          where: { technicianId: c.tech, status: "VERIFIED" },
          select: { id: true, kind: true, expiresOn: true },
        });
        if (
          c.approved &&
          !company.documents.every((k: string) =>
            docs.some(
              d =>
                d.kind === k &&
                (d.expiresOn
                  ? d.expiresOn >= c.expiresOn
                  : !["TRADE_LICENSE", "INSURANCE"].includes(k))
            )
          )
        )
          throw new ReviewError(
            "Verify required documents through the approval date."
          );
        return record(db, c.kind, JSON.stringify([c.jobId, c.tech]), actor, {
          ...c,
          ids: docs.map(d => d.id),
        });
      });
      res.sendStatus(204);
    })
  );
}
export function compliancePortal(
  portal: Router,
  who: (req: Parameters<RequestHandler>[0]) => Promise<string | null>
) {
  portal.get(
    "/technician/policies",
    guard(async (req, res) => {
      const tech = await who(req);
      if (!tech) {
        res.sendStatus(403);
        return;
      }
      const profile = await prisma.technician.findUniqueOrThrow({
        where: { id: tech },
        include: { grants: true, jobs: { select: { province: true } } },
      });
      const regions = new Set([
        profile.province,
        ...profile.grants.map(g => g.province),
        ...profile.jobs.map(j => j.province),
      ]);
      const list = (
        await Promise.all([...regions].map(p => notices(prisma, tech, p)))
      ).flat();
      res.json({
        accepted:
          (await latest(prisma, "POLICY", tech))?.version === policyVersion,
        notices: [...new Map(list.map(n => [n.id, n])).values()],
        grants: profile.grants.map(
          ({ category, province, city, expiresOn }) => ({
            category,
            province,
            city,
            expiresOn,
          })
        ),
      });
    })
  );
  portal.post(
    "/technician/policies",
    guard(async (req, res) => {
      const tech = await who(req);
      if (!tech) {
        res.sendStatus(403);
        return;
      }
      const input = z
        .object({
          ...agreement,
          noticeId: z.number().int().positive().optional(),
        })
        .strict()
        .parse(req.body);
      await prisma.$transaction(async tx => {
        if (!input.noticeId)
          return acknowledge(tx, tech, "technician:" + tech, input.language);
        const notice = await tx.complianceEntry.findFirst({
          where: { id: input.noticeId, kind: "NOTICE" },
        });
        const profile = await tx.technician.findUniqueOrThrow({
          where: { id: tech },
          include: { grants: true, jobs: true },
        });
        if (
          !notice ||
          ![
            "CA",
            profile.province,
            ...profile.grants.map(g => g.province),
            ...profile.jobs.map(j => j.province),
          ].includes(notice.subject)
        )
          throw new ReviewError("Unknown notice.");
        return record(tx, "ACK", tech, "technician:" + tech, input);
      });
      res.sendStatus(204);
    })
  );
}
