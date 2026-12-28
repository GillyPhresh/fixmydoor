import { interest,source } from "./outreach";
import { visitProblem } from "../shared/visit-policy";
import {acceptFullQuote} from "./full-quote";
import {wallet} from "./benefits";
import {history as rewardHistory,request as claimBenefit,decide,requestBenefit,decideBenefit} from "./rewards";
import {registerClient} from "./client-alerts";
import {holdOffer} from "./offer-mail";
import {queueMail,retryClientEmail,live,validEndpoint} from "./booking-alerts";
import {defaultStaff} from "./montreal";
import {ready as paymentReady,startPayment} from "./service-pay";
import {connectKey,onboard,technicianState} from "./connect";
import {billingConfig,catalogue,selection,preflight,reserve,manage,launch,returnUrl,stripe} from "./memberships";
import {technicianStatement} from "./earnings";
import {alertManagers,portalAlert} from "./booking-alerts";
import { photoRouter } from "./photo";
import { inbox } from "./inbox";
import { compliancePortal,record } from "./compliance";
import { bookingCategory, cityKey, onsiteCategories, validFsa, provinces } from "../shared/regions";
import { daysOff, jobTechnicians, propertyTechnicians } from "./regions";
import { declinedTechnicianSet, nextEligibleTechnician, technicianOfferDeadline } from "./dispatch";
import { createStripeTestCheckout } from "./stripe-test-checkout";
import {payable} from "./stripe-invoice";
import { liveStripe, stripeTestWebhookSecret } from "./stripe-test-config";
import express, { type Request, type RequestHandler, type Response } from "express";
import rateLimit from "express-rate-limit";
import { randomBytes, randomUUID, createHash } from "node:crypto";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "./prisma";
import { verifyJobSiteLocation } from "./job-safety";
import { hashPassword, verifyPassword } from "./auth";
import { emailService, getPublicBaseUrl } from "./email";
import { decodeDataUrl } from "./attachments";
import { isStagingMode } from "./staging";
import { getClientIdForContact, toBooking } from "./bookings";

const emailSchema = z.email().trim().max(180).transform(value => value.toLowerCase());
const passwordSchema = z.string().min(12).max(100).regex(/[a-z]/).regex(/[A-Z]/).regex(/[0-9]/).regex(/[^A-Za-z0-9]/);
const organizationRoles = ["ORG_ADMIN", "PROPERTY_MANAGER", "REQUESTER", "BILLING"] as const;
function portalBaseUrl() {
  if (isStagingMode && process.env.RAILWAY_PUBLIC_DOMAIN) {
    const domain = process.env.RAILWAY_PUBLIC_DOMAIN;
    return new URL(/^https?:\/\//i.test(domain) ? domain : `https://${domain}`).origin;
  }
  if (process.env.NODE_ENV !== "production") return process.env.PORTAL_PUBLIC_BASE_URL || "http://localhost:4173";
  return getPublicBaseUrl();
}
const emailLink = (token: string) => `${portalBaseUrl()}/portal/invite#${token}`;
const tokenHash = (token: string) => createHash("sha256").update(token).digest("hex");

class PortalDenied extends Error {}
const deny: (condition: unknown, message: string) => asserts condition = (condition, message) => {
  if (!condition) throw new PortalDenied(message);
};

const safeRoute = (action: (req: Request, res: Response) => Promise<unknown>): RequestHandler => async (req, res) => {
  try {
    await action(req, res);
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({ error: "Check the supplied fields." });
      return;
    }
    if (error instanceof PortalDenied) {
      res.status(409).json({ error: error.message });
      return;
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === "P2025") { res.sendStatus(404); return; }
      if (error.code === "P2002" || error.code === "P2034" || error.code === "P2028") {
        res.status(409).json({ error: "The record changed. Refresh and retry." });
        return;
      }
    }
    res.status(500).json({ error: "The requested portal action failed." });
  }
};

function auditData(actorType: string, actorId: string, action: string, entityType: string, entityId: string, metadata: Record<string, string | number | boolean> = {}) {
  return { id: randomUUID(), actorType, actorId, action, entityType, entityId, metadata: JSON.stringify(metadata) };
}

async function accountFor(req: Request) {
  if (!req.session.portalAccountId) return null;
  const account = await prisma.portalAccount.findUnique({
    where: { id: req.session.portalAccountId },
    include: {
      customer: true,
      technician: { select: { id: true, name: true, email: true, phone: true, city: true, province: true, baseFsa: true, serviceRadiusKm: true, requestedCategories: true, experience: true, available: true, status: true } },
      organizationMemberships: {
        where: { status: "ACTIVE", revokedAt: null },
        include: { organization: { include: { customer: { select: { id: true } } } } },
      },
    },
  });
  if (!account || account.status !== "ACTIVE") return null;
  if (req.session.portalCredentialVersion !== account.credentialVersion) return null;
  if (account.kind === "TECHNICIAN" && !["APPROVED", "PENDING_VERIFICATION"].includes(account.technician?.status ?? "")) return null;
  if (account.kind === "ORGANIZATION" && !account.organizationMemberships.length) return null;
  return account;
}

async function activeScope(account: NonNullable<Awaited<ReturnType<typeof accountFor>>>, requestedOrganizationId?: string, canRequest = false) {
  if (account.kind === "CUSTOMER") {
    deny(account.customerId, "Customer account is not linked.");
    if (!requestedOrganizationId) return { customerId: account.customerId, organizationId: null, role: "CUSTOMER" as const };
  }
  const membership = account.organizationMemberships.find(item =>
    requestedOrganizationId ? item.organizationId === requestedOrganizationId : true
  );
  if (membership) {
    deny(membership.organization.status === "ACTIVE", "Organization access is unavailable.");
    if (canRequest) deny(["ORG_ADMIN", "PROPERTY_MANAGER", "REQUESTER"].includes(membership.role), "This organization role cannot submit service requests.");
    return { customerId: membership.organization.customerId, organizationId: membership.organizationId, role: membership.role };
  }
  deny(account.kind === "CUSTOMER" && !requestedOrganizationId, "Organization access is unavailable.");
  throw new PortalDenied("Organization access is unavailable.");
}

function privateJson(res: Response) {
  res.set({ "Cache-Control": "private, no-store, no-cache, must-revalidate", "Referrer-Policy": "no-referrer", "X-Robots-Tag": "noindex, nofollow, noarchive, nosnippet", "X-Content-Type-Options": "nosniff" });
}

const technicianDocumentInput = z.object({
  kind: z.enum(["TRADE_LICENSE", "INSURANCE", "TRAINING", "IDENTITY", "OTHER"]),
  fileName: z.string().trim().min(1).max(160),
  media: z.string().max(7_000_000),
  expiresOn: z.union([z.iso.date(), z.literal("")]).optional(),
}).strict();

function safeDocumentName(value: string, mediaType: string) {
  const stem = value.split(/[\\/]/).pop()!.replace(/[\u0000-\u001f\u007f]/g, "").replace(/[^\p{L}\p{N}._ -]/gu, "_").trim().slice(0, 120) || "technician-document";
  const extension = mediaType === "application/pdf" ? ".pdf" : ".jpg";
  return stem.replace(/\.(pdf|jpe?g|png|webp)$/i, "") + extension;
}

async function decodeTechnicianDocument(value: string) {
  const pdf = /^data:application\/pdf;base64,([a-z0-9+/]+={0,2})$/i.exec(value);
  if (pdf) {
    const content = Buffer.from(pdf[1], "base64");
    if (!content.length || content.length > 5_000_000 || content.subarray(0, 5).toString("ascii") !== "%PDF-") throw new Error("Invalid PDF");
    return { content, mediaType: "application/pdf" };
  }
  if (!/^data:image\/(?:png|jpe?g|webp);base64,/i.test(value)) throw new Error("Unsupported document");
  return { content: await decodeDataUrl(value, 5_000_000), mediaType: "image/jpeg" };
}

function classifyRequest(repairType: string, message: string) {
  const input = `${repairType} ${message}`.normalize("NFKC").toLocaleLowerCase("en-CA");
  const has = (terms: string[]) => terms.some(term => input.includes(term));
  const category = has(["electrical", "wiring", "outlet", "breaker"])
    ? "ELECTRICAL"
    : has(["locksmith", "rekey", "lock", "key", "deadbolt"])
      ? "LOCKSMITH"
      : has(["alarm", "security system", "access control"])
        ? "SECURITY_SYSTEM"
        : has(["assemble", "assembly", "furniture", "cabinet", "shelf"])
          ? "ASSEMBLY" : "MAINTENANCE";
  return {
    provider: "deterministic-demo",
    suggestedCategory: category,
    confidence: "rule-based, uncalibrated",
    nextAction: "Staff review required before eligibility, scheduling, pricing or customer communication.",
    modelClaim: false,
  };
}

import {queueLink} from "./recovery";
async function hasCurrentTechnicianGrant(db: Prisma.TransactionClient, technicianId: string, job: {id:string;quoteId:string;category:string;province:string;city:string;status?:string}) {
  return ["ASSIGNED","SCHEDULED","EN_ROUTE","ON_SITE","IN_PROGRESS"].includes(job.status??"") && (await jobTechnicians(db,job)).includes(technicianId);
}

export function registerPortal(
  app: express.Express,
  requireAdmin: RequestHandler,
  sendInvitation = (to: string, url: string, kind: "CUSTOMER" | "TECHNICIAN" | "ORGANIZATION") => emailService.sendPortalInvitation(to, url, kind),
  sendPasswordReset?: (to: string, url: string) => Promise<boolean>,
) {
  const authLimit = rateLimit({ windowMs: 15 * 60 * 1000, max: 8, standardHeaders: true, legacyHeaders: false });
  const recoveryLimit = rateLimit({ windowMs: 15 * 60 * 1000, max: 8, standardHeaders: true, legacyHeaders: false });
  const invitationAcceptLimit = rateLimit({ windowMs: 15 * 60 * 1000, max: 8, standardHeaders: true, legacyHeaders: false });
  const invitationCreateLimit = rateLimit({ windowMs: 15 * 60 * 1000, max: 8, standardHeaders: true, legacyHeaders: false });
  const portal = express.Router();
  app.use("/api/portal", portal);
  portal.use((_req, res, next) => { privateJson(res); next(); });

  const materialApprovalLimit = rateLimit({ windowMs: 60_000, max: 12, standardHeaders: true, legacyHeaders: false });
  const materialCashRequestLimit = rateLimit({ windowMs: 60_000, max: 6, standardHeaders: true, legacyHeaders: false });
  const materialToken = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
  portal.post("/public/work-confirmation",materialApprovalLimit,safeRoute(async(req,res)=>{
    const {token,decision}=z.object({token:materialToken,decision:z.enum(["CONFIRM","DISPUTE"]).optional()}).strict().parse(req.body);
    const result=await prisma.$transaction(async tx=>{
      const now=new Date();
      const row=await tx.jobCompletionNotice.findUnique({where:{tokenHash:tokenHash(token)},include:{
        job:{select:{reference:true,status:true,customerSummary:true,quote:{select:{
          customer:{select:{email:true}},booking:{select:{email:true}}
        }}}}
      }});
      const recipient=row?.job.quote.booking?.email ?? row?.job.quote.customer.email;
      deny(row && recipient && row.recipientHash===tokenHash(recipient.trim().toLowerCase()) &&
        row.job.status==="COMPLETED" && row.expiresAt && row.expiresAt>now &&
        row.state==="accepted" && !row.respondedAt, "This review link is unavailable.");
      if(!decision)return {reference:row.job.reference,summary:row.job.customerSummary};
      const change=await tx.jobCompletionNotice.updateMany({
        where:{id:row.id,state:"accepted",tokenHash:tokenHash(token),respondedAt:null,expiresAt:{gt:now}},
        data:{state:decision==="CONFIRM"?"confirmed":"disputed",respondedAt:now,tokenHash:null}
      });
      deny(change.count===1,"This job was already reviewed.");
      await tx.auditEvent.create({data:auditData("customer","email-link",decision==="CONFIRM"?"CUSTOMER_CONFIRMED_WORK":"CUSTOMER_DISPUTED_WORK","job",row.jobId,{generation:row.generation})});
      return {saved:true};
    });
    res.json(result);
  }));
  portal.post("/public/material-approval/lookup", materialApprovalLimit, safeRoute(async (req, res) => {
    const { token } = z.object({ token: materialToken }).strict().parse(req.body);
    const approval = await prisma.jobMaterialCashApproval.findUnique({ where: { tokenHash: tokenHash(token) }, select: { description: true, amountCents: true, status: true, tokenExpiresAt: true, job: { select: { reference: true } } } });
    if (!approval || approval.tokenExpiresAt <= new Date() || !["REQUESTED", "CUSTOMER_CONSENTED", "CUSTOMER_DECLINED", "AUTHORIZED", "MANAGEMENT_DECLINED", "COLLECTED", "RECEIVED"].includes(approval.status)) { res.status(404).json({ error: "This materials approval link is invalid or expired. Contact FixMyDoor for help." }); return; }
    res.json({ valid: true, reference: approval.job.reference, description: approval.description, amountCents: approval.amountCents, status: approval.status, expiresAt: approval.tokenExpiresAt.toISOString() });
  }));
  portal.post("/public/material-approval/decision", materialApprovalLimit, safeRoute(async (req, res) => {
    const { token, decision } = z.object({ token: materialToken, decision: z.enum(["CONSENT", "DECLINE"]) }).strict().parse(req.body);
    const now = new Date();
    await prisma.$transaction(async tx=>{
    const changed = await tx.jobMaterialCashApproval.updateMany({ where: { tokenHash: tokenHash(token), status: "REQUESTED", job:{status:"IN_PROGRESS", technicianResponse:"ACCEPTED"}, tokenExpiresAt: { gt: now } }, data: { status: decision === "CONSENT" ? "CUSTOMER_CONSENTED" : "CUSTOMER_DECLINED", customerConsentAt: decision === "CONSENT" ? now : null } });
    deny(changed.count===1,"This request has already been answered or has expired.");
    const row = await tx.jobMaterialCashApproval.findUniqueOrThrow({ where: { tokenHash: tokenHash(token) }, select: { id: true, jobId: true } });
    await tx.auditEvent.create({ data: auditData("customer-email-link", "materials-consent", decision === "CONSENT" ? "MATERIALS_CASH_CONSENT_GIVEN" : "MATERIALS_CASH_CONSENT_DECLINED", "job_material_cash", row.id, { jobId: row.jobId }) });
    });
    res.sendStatus(204);
  }));

  portal.post("/auth/register", invitationCreateLimit, safeRoute(async (req, res) => {
    const { email } = z.object({ email: emailSchema }).strict().parse(req.body);
    const exists = await prisma.portalAccount.findUnique({ where: { email }, select: { id: true } });
    if (!exists) {
      const token = randomBytes(32).toString("base64url");
      const invitation = await prisma.portalInvitation.create({ data: {
        email, kind: "CUSTOMER", createdBy: "public-customer-registration", tokenHash: tokenHash(token),
        expiresAt: new Date(Date.now() + 48 * 60 * 60 * 1000)
      } });
      let delivered = false;
      try { delivered = await sendInvitation(email, emailLink(token), "CUSTOMER"); }
      finally {
        if (!delivered) await prisma.portalInvitation.update({ where: { id: invitation.id }, data: { revokedAt: new Date() } });
      }
      if (!delivered) { res.status(503).json({ error: "Activation email is temporarily unavailable. Please try again later." }); return; }
    }
    res.sendStatus(202);
  }));

  portal.post("/invitations/accept", invitationAcceptLimit, safeRoute(async (req, res) => {
    const input = z.object({ token: z.string().min(40).max(120), name: z.string().trim().min(1).max(120), password: passwordSchema }).strict().parse(req.body);
    const now = new Date();
    const invitation = await prisma.portalInvitation.findUnique({ where: { tokenHash: tokenHash(input.token) } });
    deny(invitation && !invitation.acceptedAt && !invitation.revokedAt && invitation.expiresAt > now, "This invitation is invalid or expired.");
    if (invitation.kind === "TECHNICIAN") {
      const tech = await prisma.technician.findUnique({ where: { id: invitation.technicianId ?? "" }, select: { status: true, email: true } });
      deny(!!tech && ["APPROVED", "PENDING_VERIFICATION"].includes(tech.status) && tech.email.toLowerCase() === invitation.email.toLowerCase(), "Technician access is not currently approved.");
    }
    const selfRegistration = invitation.kind === "CUSTOMER" && !invitation.customerId && invitation.createdBy === "public-customer-registration";
    if (invitation.kind === "CUSTOMER" && !selfRegistration) {
      const customer = await prisma.customer.findUnique({ where: { id: invitation.customerId ?? "" }, select: { email: true, category: true } });
      deny(customer?.category === "Individual" && customer.email.toLowerCase() === invitation.email.toLowerCase(), "Customer invitation is no longer valid.");
    }
    if (invitation.kind === "ORGANIZATION") {
      const organization = await prisma.organization.findUnique({ where: { id: invitation.organizationId ?? "" }, select: { status: true } });
      deny(organization?.status === "ACTIVE" && invitation.organizationRole && organizationRoles.includes(invitation.organizationRole as typeof organizationRoles[number]), "Organization invitation is no longer valid.");
    }
    const passwordHash = await hashPassword(input.password);
    const account = await prisma.$transaction(async tx => {
      const used = await tx.portalInvitation.updateMany({ where: { id: invitation.id, acceptedAt: null, revokedAt: null, expiresAt: { gt: now } }, data: { acceptedAt: now } });
      deny(used.count === 1, "This invitation was already used or expired.");
      deny(!(await tx.portalAccount.findUnique({ where: { email: invitation.email } })), "An account already exists for this email address.");
      const customerId = selfRegistration ? (await tx.customer.create({ data: {
        name: input.name, email: invitation.email, category: "Individual", phone: "", preferredContactMethod: "Email", notes: ""
      } })).id : invitation.customerId;
      const created = await tx.portalAccount.create({ data: {
        email: invitation.email,
        name: input.name,
        passwordHash,
        kind: invitation.kind,
        ...(invitation.kind === "CUSTOMER" ? { customerId } : {}),
        ...(invitation.kind === "TECHNICIAN" ? { technicianId: invitation.technicianId } : {}),
      } });
      if (invitation.kind === "ORGANIZATION") {
        await tx.organizationMembership.create({ data: { accountId: created.id, organizationId: invitation.organizationId!, role: invitation.organizationRole!, invitedBy: invitation.createdBy } });
      }
      await tx.auditEvent.create({ data: auditData("portal", created.id, "INVITATION_ACCEPTED", "portal_account", created.id, { kind: invitation.kind }) });
      return created;
    });
    res.status(201).json({ success: true, email: account.email, kind: account.kind });
  }));

  portal.post("/auth/recovery", recoveryLimit, safeRoute(async (req, res) => {
    const { email } = z.object({ email: emailSchema }).strict().parse(req.body);
    const account = await prisma.portalAccount.findUnique({ where: { email }, select: { id: true, email: true, status: true, kind: true, technician: { select: { status: true } }, organizationMemberships: { where: { status: "ACTIVE", revokedAt: null }, select: { organization: { select: { status: true } } } } } });
    const eligible = account?.status === "ACTIVE" &&
      (account.kind !== "TECHNICIAN" || ["APPROVED", "PENDING_VERIFICATION"].includes(account.technician?.status ?? "")) &&
      (account.kind !== "ORGANIZATION" || account.organizationMemberships.some(membership => membership.organization.status === "ACTIVE"));
    let recoveryUrl: string | undefined;
    if (account && eligible) {
      const now = new Date();
      const token = randomBytes(32).toString("base64url");
      const reset = await prisma.$transaction(async tx => {
        await tx.portalPasswordReset.updateMany({ where: { accountId: account.id, consumedAt: null }, data: { consumedAt: now } });
        return tx.portalPasswordReset.create({ data: { id: randomUUID(), accountId: account.id, tokenHash: tokenHash(token), expiresAt: new Date(now.getTime() + 30 * 60 * 1000) } });
      });
      const candidateUrl = `${portalBaseUrl()}/portal/recover#${token}`;
      if ((process.env.NODE_ENV === "production" && !isStagingMode) || sendPasswordReset) {
        let delivered = false;
        try { delivered = sendPasswordReset ? await sendPasswordReset(account.email, candidateUrl) : await emailService.sendPortalPasswordReset(account.email, candidateUrl); } catch { delivered = false; }
        if (!delivered) await prisma.portalPasswordReset.update({ where: { id: reset.id }, data: { consumedAt: new Date() } });
      } else {
        recoveryUrl = candidateUrl;
      }
    }
    res.status(202).json({ accepted: true, message: "If this account is eligible, recovery instructions will be provided." , ...(recoveryUrl ? { recoveryUrl } : {}) });
  }));

  portal.post("/auth/recovery/complete", recoveryLimit, safeRoute(async (req, res) => {
    const { token, password } = z.object({ token: z.string().min(40).max(120), password: passwordSchema }).strict().parse(req.body);
    const now = new Date();
    const reset = await prisma.portalPasswordReset.findUnique({ where: { tokenHash: tokenHash(token) }, include: { account: { select: { id: true, status: true, kind: true, credentialVersion: true, technician: { select: { status: true } }, organizationMemberships: { where: { status: "ACTIVE", revokedAt: null }, select: { organization: { select: { status: true } } } } } } } });
    deny(reset && !reset.consumedAt && reset.expiresAt > now, "This recovery link is invalid or expired.");
    const account = reset.account;
    deny(account.status === "ACTIVE" &&
      (account.kind !== "TECHNICIAN" || ["APPROVED", "PENDING_VERIFICATION"].includes(account.technician?.status ?? "")) &&
      (account.kind !== "ORGANIZATION" || account.organizationMemberships.some(membership => membership.organization.status === "ACTIVE")), "This account is not eligible for recovery.");
    const passwordHash = await hashPassword(password);
    await prisma.$transaction(async tx => {
      const consumed = await tx.portalPasswordReset.updateMany({ where: { id: reset.id, consumedAt: null, expiresAt: { gt: now } }, data: { consumedAt: now } });
      deny(consumed.count === 1, "This recovery link is invalid, expired or already used.");
      await tx.portalAccount.update({ where: { id: account.id }, data: { passwordHash, credentialVersion: { increment: 1 } } });
      await tx.auditEvent.create({ data: auditData("portal", account.id, "PASSWORD_RECOVERED", "portal_account", account.id) });
    });
    res.sendStatus(204);
  }));

  portal.post("/auth/login", authLimit, safeRoute(async (req, res) => {
    const input = z.object({ email: emailSchema, password: z.string().min(1).max(100) }).strict().parse(req.body);
    const account = await prisma.portalAccount.findUnique({ where: { email: input.email }, include: { technician: { select: { status: true } }, organizationMemberships: { where: { status: "ACTIVE", revokedAt: null }, include: { organization: { select: { status: true } } } } } });
    const matches = account ? await verifyPassword(input.password, account.passwordHash) : false;
    const eligible = !!account && account.status === "ACTIVE" &&
      (account.kind !== "TECHNICIAN" || ["APPROVED", "PENDING_VERIFICATION"].includes(account.technician?.status ?? "")) &&
      (account.kind !== "ORGANIZATION" || account.organizationMemberships.some(m => m.organization.status === "ACTIVE"));
    if (!matches || !eligible) { res.status(401).json({ error: "Email or password is incorrect, or portal access is inactive." }); return; }
    await new Promise<void>((resolve, reject) => req.session.regenerate(error => error ? reject(error) : resolve()));
    req.session.portalAccountId = account.id;
    req.session.portalCredentialVersion = account.credentialVersion;
    req.session.portalKind = account.kind as "CUSTOMER" | "TECHNICIAN" | "ORGANIZATION";
    await new Promise<void>((resolve, reject) => req.session.save(error => error ? reject(error) : resolve()));
    await prisma.portalAccount.update({ where: { id: account.id }, data: { lastLoginAt: new Date() } });
    res.json({ success: true, kind: account.kind });
  }));

  portal.post("/auth/logout", (req, res) => req.session.destroy(error => {
    if (error) { res.sendStatus(500); return; }
    res.clearCookie("fixmydoor.sid", { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax" });
    res.sendStatus(204);
  }));

  portal.use(async (req, res, next) => {
    const account = await accountFor(req).catch(() => null);
    if (!account) { res.status(401).json({ error: "Portal sign-in required." }); return; }
    next();
  });

  portal.post("/push",authLimit,safeRoute(async(req,res)=>{
    const a=await accountFor(req);
    if(!a||!live()||(a.kind==="TECHNICIAN"&&a.technician?.status!=="APPROVED")){res.sendStatus(403);return}
    await registerClient(req,res,{accountId:a.id,credentialVersion:a.credentialVersion},validEndpoint);
  }));
  portal.post("/jobs/:id/receipt",safeRoute(async(req,res)=>{
    const account=await accountFor(req);
    deny(account?.kind==="CUSTOMER" && account.customerId,"Customer access required.");
    const input=z.object({signature:z.string().trim().min(2).max(100),rating:z.number().int().min(1).max(5),comment:z.string().trim().max(500),confirmed:z.literal(true)}).strict().parse(req.body);
    await prisma.$transaction(async tx=>{
      const job=await tx.job.findFirstOrThrow({where:{id:req.params.id,status:"COMPLETED",quote:{customerId:account.customerId!}},select:{id:true,reference:true}});
      await tx.auditEvent.create({data:{id:"receipt-"+job.id,entityType:"JobReceipt",entityId:job.id,actorType:"CUSTOMER",actorId:account.id,action:"ACKNOWLEDGED",metadata:JSON.stringify({...input,reference:job.reference})}});
    });
    res.sendStatus(204);
  }));
  portal.use("/photo",photoRouter("portal"));
  portal.use("/inbox",inbox(false));
  portal.post("/change-password",rateLimit({windowMs:15*60000,max:5,keyGenerator:(req:Request)=>req.session.portalAccountId!,skipSuccessfulRequests:true}),safeRoute(async(req,res)=>{
    const input=z.object({currentPassword:z.string().min(1).max(100),newPassword:passwordSchema}).strict().parse(req.body);
    const account=await accountFor(req);
    if(!account || !(await verifyPassword(input.currentPassword,account.passwordHash)))return res.status(401).json({error:"Check your current password."});
    if(input.currentPassword===input.newPassword || Buffer.byteLength(input.newPassword)>72)return res.sendStatus(400);
    const passwordHash=await hashPassword(input.newPassword);
    await prisma.$transaction(async tx=>{
      const changed=await tx.portalAccount.updateMany({where:{id:account.id,credentialVersion:account.credentialVersion,status:"ACTIVE"},data:{passwordHash,credentialVersion:{increment:1}}});
      deny(changed.count===1,"Sign in again.");
      await tx.portalPasswordReset.updateMany({where:{accountId:account.id,consumedAt:null},data:{consumedAt:new Date()}});
      await tx.auditEvent.create({data:auditData("portal",account.id,"PASSWORD_CHANGED","portal_account",account.id)});
    });
    req.session.portalCredentialVersion=account.credentialVersion+1;
    res.json({success:true});
  }));

  compliancePortal(portal,async req=>{
    const account=await accountFor(req);
    return account?.kind==="TECHNICIAN"?account.technicianId:null;
  });
  portal.get("/technician/documents", safeRoute(async (req, res) => {
    const account = await accountFor(req);
    deny(account?.kind === "TECHNICIAN" && account.technicianId, "Technician account required.");
    const documents = await prisma.technicianDocument.findMany({
      where: { technicianId: account.technicianId! },
      select: { id: true, kind: true, originalName: true, mediaType: true, status: true, reviewNote: true, expiresOn: true, createdAt: true },
      orderBy: { createdAt: "desc" },
    });
    res.json(documents);
  }));

  portal.post("/technician/documents", safeRoute(async (req, res) => {
    const account = await accountFor(req);
    deny(account?.kind === "TECHNICIAN" && account.technicianId, "Technician account required.");
    const input = technicianDocumentInput.parse(req.body);
    let decoded: Awaited<ReturnType<typeof decodeTechnicianDocument>>;
    try { decoded = await decodeTechnicianDocument(input.media); }
    catch { res.status(400).json({ error: "Choose a valid PDF or image up to 5 MB." }); return; }
    const id = randomUUID();
    const document = await prisma.$transaction(async tx => {
      const count = await tx.technicianDocument.count({ where: { technicianId: account.technicianId! } });
      deny(count < 10, "Document limit reached. Contact FixMyDoor support.");
      const saved = await tx.technicianDocument.create({ data: {
        id,
        technicianId: account.technicianId!,
        kind: input.kind,
        originalName: safeDocumentName(input.fileName, decoded.mediaType),
        mediaType: decoded.mediaType,
        content: decoded.content,
        expiresOn: input.expiresOn || null,
      }, select: { id: true, kind: true, originalName: true, mediaType: true, status: true, reviewNote: true, expiresOn: true, createdAt: true } });
      await tx.auditEvent.create({ data: auditData("technician", account.id, "VERIFICATION_DOCUMENT_UPLOADED", "technician_document", id, { kind: input.kind }) });
      return saved;
    });
    res.status(201).json(document);
  }));

  portal.get("/technician/documents/:documentId/download", safeRoute(async (req, res) => {
    const account = await accountFor(req);
    deny(account?.kind === "TECHNICIAN" && account.technicianId, "Technician account required.");
    const document = await prisma.technicianDocument.findFirst({ where: { id: req.params.documentId, technicianId: account.technicianId! }, select: { content: true, mediaType: true, originalName: true } });
    if (!document) { res.sendStatus(404); return; }
    res.type(document.mediaType).set("Content-Disposition", `attachment; filename="${document.originalName.replace(/["\\\r\n]/g, "_")}"`).send(Buffer.from(document.content));
  }));

  portal.get("/me", safeRoute(async (req, res) => {
    const account = await accountFor(req);
    if (!account) { res.sendStatus(401); return; }
    res.json({ id: account.id, name: account.name, email: account.email, kind: account.kind, organizations: account.organizationMemberships.map(m => ({ id: m.organization.id, name: m.organization.name, role: m.role })) });
  }));

  // Send invalidations only. All private content still comes from /dashboard.
  portal.get("/updates", rateLimit({ windowMs: 60000, max: 20 }), safeRoute(async (req, res) => {
    const org = typeof req.query.organizationId === "string" ? req.query.organizationId : undefined;
    const initial = await accountFor(req);
    if (!initial) { res.sendStatus(401); return; }
    const snapshot = async (account: typeof initial) => {
      if (account.kind === "TECHNICIAN") {
        const assigned = account.technician?.status === "APPROVED" ? await prisma.job.findMany({
          where: { technicianId: account.technicianId! }, orderBy: { id: "asc" }
        }) : [];
        const visible = [];
        for (const job of assigned) {
          if (await hasCurrentTechnicianGrant(prisma, account.technicianId!, job)) {
            visible.push([job.id, job.status, job.startsAt, job.endsAt]);
          }
        }
        return JSON.stringify([account.technician?.status, visible]);
      }
      const scope = await activeScope(account, org);
      const where = {customerId: scope.customerId, ...(scope.role === "REQUESTER" ? {requestedByPortalAccountId: account.id} : {})};
      const quote = {customerId: scope.customerId, ...(scope.role === "REQUESTER" ? {booking: where} : {})};
      const orderBy = {id: "asc"} as const;
      return JSON.stringify(await Promise.all([
        scope.role === "BILLING" ? [] : prisma.booking.findMany({where, orderBy, select:{id:true,status:true,appointmentTime:true}}),
        prisma.quotation.findMany({where:quote, orderBy, select:{id:true,status:true,version:true}}),
        prisma.invoice.findMany({where:{quote}, orderBy, select:{id:true,status:true,paidCents:true}}),
        scope.role === "BILLING" ? [] : prisma.job.findMany({where:{quote}, orderBy, select:{id:true,status:true,startsAt:true,endsAt:true}})
      ]));
    };
    let previous = await snapshot(initial);
    if (res.destroyed) return;
    res.set({"Content-Type":"text/event-stream", "Cache-Control":"private, no-store, no-transform", "X-Accel-Buffering":"no"});
    res.write("retry: 10000\n\n");
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      try {
        await new Promise<void>((resolve, reject) => req.session.reload(err => err ? reject(err) : resolve()));
        const account = await accountFor(req);
        if (!account || account.id !== initial.id) return res.end();
        const current = await snapshot(account);
        if (res.destroyed || res.writableEnded) return;
        if (!res.write(current === previous ? ": ping\n\n" : "data: changed\n\n")) return res.end();
        previous = current;
        timer = setTimeout(tick, 20000);
      } catch { res.end(); }
    };
    timer = setTimeout(tick, 20000);
    res.once("close", () => clearTimeout(timer));
  }));

  portal.get("/dashboard", safeRoute(async (req, res) => {
    const account = await accountFor(req);
    if (!account) { res.sendStatus(401); return; }
    if (account.kind === "TECHNICIAN") {
      const documents = await prisma.technicianDocument.findMany({ where: { technicianId: account.technicianId! }, select: { id: true, kind: true, originalName: true, mediaType: true, status: true, reviewNote: true, expiresOn: true, createdAt: true }, orderBy: { createdAt: "desc" } });
      const assignedJobs = account.technician?.status === "APPROVED" ? await prisma.job.findMany({ where: { technicianId: account.technicianId }, include: { photos: { select: { id: true, kind: true, createdAt: true } }, materialCashApprovals: { select: { id: true, description: true, amountCents: true, status: true, emailState: true, customerConsentAt: true, managementApprovedAt: true, tokenExpiresAt: true, createdAt: true } }, completionEvidence: { select: { id: true, accuracyMeters: true, distanceMeters: true, submittedAt: true } }, quote: { include: { customer: { select: { name: true, phone: true } }, property: { select: { address: true, city: true, province: true } }, booking: { select: { phone: true, address: true, appointmentTime: true } } } } }, orderBy: [{ startsAt: "asc" }, { createdAt: "desc" }] }) : [];
      const jobs = [] as typeof assignedJobs;
      for (const job of assignedJobs) if (await hasCurrentTechnicianGrant(prisma, account.technicianId!, job)) jobs.push(job);
      const receiptsForJobs=await prisma.auditEvent.findMany({where:{entityType:"JobReceipt",entityId:{in:assignedJobs.filter(j=>j.status==="COMPLETED").map(j=>j.id)}},select:{metadata:true}});
      const scores=receiptsForJobs.map(r=>{try{return Number(JSON.parse(r.metadata).rating)}catch{return NaN}}).filter(n=>Number.isInteger(n)&&n>=1&&n<=5);
      const rating=scores.length?{count:scores.length,average:scores.reduce((a,b)=>a+b,0)/scores.length}:null;
      const membership = await prisma.technicianMembership.findUnique({ where: { technicianId: account.technicianId! }, select: { plan: true, status: true, billingPeriod: true, startsOn: true, renewsOn: true, includedBenefits: true } });
      res.json({
        kind: "TECHNICIAN",
        daysOff: await daysOff(prisma,[account.technicianId!]),
        rating,
        connectReady: !!connectKey() && account.technician?.status==="APPROVED",
        statement: account.technician?.status==="APPROVED" ? await technicianStatement(account.technicianId!) : [],
        profile: account.technician && {
          id: account.technician.id,
          name: account.technician.name,
          phone: account.technician.phone,
          city: account.technician.city,
          province: account.technician.province,
          baseFsa: account.technician.baseFsa,
          serviceRadiusKm: account.technician.serviceRadiusKm,
          requestedCategories: account.technician.requestedCategories,
          experience: account.technician.experience,
          available: account.technician.available,
          status: account.technician.status,
        },
        documents,
        membership,
        jobs: jobs.map(job => {
          const accepted = job.technicianResponse === "ACCEPTED";
          return {
            id: job.id,
            reference: job.reference,
            category: job.category,
            status: job.status,
            technicianResponse: job.technicianResponse,
            technicianResponseDueAt: job.technicianResponseDueAt,
            startsAt: job.startsAt,
            endsAt: job.endsAt,
            location: accepted ? job.location : `${job.city}, ${job.province}`,
            description: accepted ? job.description : "New service opportunity",
            version: job.version,
            customer: accepted ? { name: job.quote.customer.name, phone: job.quote.customer.phone || job.quote.booking?.phone || "" } : undefined,
            property: accepted && job.quote.property
              ? { address: job.quote.property.address, city: job.quote.property.city, province: job.quote.property.province }
              : null,
            photos: accepted ? job.photos : [],
            sitePinSet: accepted && job.siteLatitude !== null && job.siteLongitude !== null && !!job.siteLocationSetAt,
            materialCashApprovals: accepted ? job.materialCashApprovals : [],
            completionEvidence: accepted ? job.completionEvidence : null,
          };
        }),
      });
      return;
    }
    const organizationId = typeof req.query.organizationId === "string" ? req.query.organizationId : undefined;
    const scope = await activeScope(account, organizationId);
    const requesterOnly = scope.role === "REQUESTER";
    const billingOnly = scope.role === "BILLING";
    const quotationWhere = { customerId: scope.customerId, ...(requesterOnly ? { booking: { requestedByPortalAccountId: account.id } } : {}) };
    const bookingWhere = { customerId: scope.customerId, ...(requesterOnly ? { requestedByPortalAccountId: account.id } : {}) };
    const [customer, properties, bookings, quotations, invoices, jobs, agreements, consents] = await Promise.all([
      scope.organizationId ? prisma.organization.findUnique({ where: { id: scope.organizationId }, select: { id: true, name: true, email: true, phone: true, status: true } }) : prisma.customer.findUnique({ where: { id: scope.customerId }, select: { id: true, name: true, email: true, phone: true, preferredContactMethod: true, category: true } }),
      billingOnly ? Promise.resolve([]) : prisma.property.findMany({ where: { customerId: scope.customerId }, select: { id: true, label: true, type: true, address: true, city: true, province: true, postalCode: true, country: true }, orderBy: { label: "asc" } }),
      billingOnly ? Promise.resolve([]) : prisma.booking.findMany({ where: bookingWhere, select: { id: true, visitMode: true, name: true, repairType: true, status: true, preferredDate: true, appointmentTime: true, createdAt: true, propertyId: true }, orderBy: { createdAt: "desc" } }),
      prisma.quotation.findMany({ where: quotationWhere, select: { createdAt:true,id: true, bookingId: true, propertyId: true, description: true, status: true, currency: true, expiresOn: true, subtotalCents: true, taxLabel: true, taxCents: true, totalCents: true, version: true, depositRequest: { select: { amountCents: true, dueOn: true } }, invoice: { select: { status: true, paidCents: true } }, lines: { orderBy: { position: "asc" }, select: { id: true, kind: true, description: true, quantity: true, unitCents: true } }, job: !billingOnly && { select: { id: true, reference: true, status: true, startsAt: true, endsAt: true, customerSummary: true, photos: { select: { id: true, kind: true } } } } }, orderBy: { createdAt: "desc" } }),
      prisma.invoice.findMany({ where: { quote: quotationWhere }, select: { id: true, number: true, description: true, lines: true, subtotalCents: true, taxLabel: true, taxCents: true, gstCents: true, qstCents: true, totalCents: true, paidCents: true, currency: true, status: true, dueOn: true, issuedAt: true, updatedAt: true, quote:{select:{status:true,depositRequest:{select:{amountCents:true,dueOn:true}}}}, attempts:{where:{status:"PENDING",provider:"STRIPE"},select:{cents:true}}, payments: { where: { method: { in: ["CASH", "CHEQUE", "BANK_TRANSFER", "STRIPE_TEST", "STRIPE_TEST_REFUND", "STRIPE", "STRIPE_REFUND"] } }, orderBy: [{ createdAt: "asc" }, { id: "asc" }], select: { id: true, cents: true, method: true, reference: true, createdAt: true } } }, orderBy: { createdAt: "desc" } }),
      billingOnly ? Promise.resolve([]) : prisma.job.findMany({ where: { quote: { customerId: scope.customerId, ...(requesterOnly ? { booking: { requestedByPortalAccountId: account.id } } : {}) } }, select: { id: true, reference: true, category: true, status: true, startsAt: true, endsAt: true, customerSummary: true, photos: { select: { id: true, kind: true } } }, orderBy: { createdAt: "desc" } }),
      billingOnly || requesterOnly ? Promise.resolve([]) : prisma.maintenanceAgreement.findMany({ where: { property: { customerId: scope.customerId } }, select: { id: true, propertyId: true, scope: true, startOn: true, endOn: true, months: true, cents: true, status: true, occurrences: { select: { period: true, dueOn: true, quote: { select: { status: true } } }, orderBy: { dueOn: "asc" } } }, orderBy: { createdAt: "desc" } }),
      scope.organizationId ? Promise.resolve([]) : prisma.communicationConsent.findMany({ where: { customerId: scope.customerId, purpose: "MARKETING" }, orderBy: { capturedAt: "desc" }, select: { channel: true, granted: true, capturedAt: true } }),
    ]);
    if (!customer) { res.sendStatus(404); return; }
    const currentConsent: Record<string, { granted: boolean; capturedAt: Date }> = {};
    for (const consent of consents) if (!currentConsent[consent.channel]) currentConsent[consent.channel] = { granted: consent.granted, capturedAt: consent.capturedAt };
    const receipts=account.kind==="CUSTOMER"?await prisma.auditEvent.findMany({where:{entityType:"JobReceipt",actorId:account.id},select:{entityId:true}}):[];
    res.json({ referral:account.kind==="CUSTOMER"?"FMD-"+tokenHash("referral:"+scope.customerId).slice(0,12).toUpperCase():undefined, receipts:receipts.map(r=>r.entityId),kind: account.kind, scope, customer, properties, bookings, quotations: quotations.map(({ invoice, ...quote }) => ({ ...quote, testCheckoutAvailable: Boolean(isStagingMode && stripeTestWebhookSecret() && /^(?:sk|rk)_test_[a-zA-Z0-9]+$/.test(process.env.FMD_STRIPE_TEST_SECRET_KEY ?? "") && ["CUSTOMER", "ORG_ADMIN", "BILLING"].includes(scope.role) && quote.status === "ACCEPTED" && quote.currency === "CAD" && quote.depositRequest && quote.depositRequest.amountCents >= 50 && quote.depositRequest.dueOn >= new Date().toISOString().slice(0, 10) && invoice?.status === "ISSUED" && invoice.paidCents === 0) })), invoices: invoices.map(({quote,attempts,...i}) => ({ ...i, ...(liveStripe() && payable(i,scope.role)?{pendingCents:attempts[0]?.cents,depositCents:!i.paidCents && quote.status==="ACCEPTED" && quote.depositRequest && quote.depositRequest.dueOn>=new Date().toISOString().slice(0,10) ? quote.depositRequest.amountCents:undefined}:{}), payments: i.issuedAt && ["ISSUED", "PARTIALLY_PAID", "PAID"].includes(i.status) ? i.payments : [], balanceCents: Math.max(0, i.totalCents - i.paidCents), onlinePaymentAvailable: Boolean(liveStripe() && !isStagingMode && payable(i,scope.role)) })), jobs, agreements, communicationPreferences: currentConsent, memberships: account.organizationMemberships.map(m => ({ id: m.organization.id, name: m.organization.name, role: m.role })) });
  }));

  portal.get("/connect/status",rateLimit({windowMs:60000,max:12,standardHeaders:true,legacyHeaders:false}),safeRoute(async(req,res)=>{
    const a=await accountFor(req);
    deny(a?.kind==="TECHNICIAN"&&a.technician?.status==="APPROVED"&&a.technicianId,"Technician approval required");
    res.set("Cache-Control","private,no-store").json({state:await technicianState(a.technicianId)});
  }));
  portal.post("/connect/onboard",authLimit,safeRoute(async(req,res)=>{
    const a=await accountFor(req),key=connectKey();
    deny(key&&a?.kind==="TECHNICIAN"&&a.technician?.status==="APPROVED"&&a.technicianId&&req.is("application/json")&&req.body?.confirmed===true,"Onboarding unavailable");
    res.json({url:await onboard(key,a.technicianId)});
  }));
  const planLimit=rateLimit({windowMs:60000,max:12,standardHeaders:true,legacyHeaders:false});
  const planScope=async(req:Request,org?:string)=>{
    const a=await accountFor(req);
    deny(a&&a.kind!=="TECHNICIAN","Sign in with a billing account.");
    const scope=await activeScope(a,org);
    deny(["CUSTOMER","ORG_ADMIN","BILLING"].includes(scope.role),"Billing access required.");
    return {owner:scope.customerId,actor:a.id,role:scope.role,back:returnUrl(scope.organizationId)};
  };
  portal.get("/rewards",safeRoute(async(req,res)=>{
    const {owner,role}=await planScope(req,z.string().max(100).optional().parse(req.query.org));
    deny(role!=="BILLING","Customer or organization administrator required.");
    const benefits=await wallet(prisma,owner);
    const claims=(await rewardHistory(prisma,owner)).map(({customer,...r})=>r);
    res.json({...benefits,claims});
  }));
  portal.post("/rewards",planLimit,safeRoute(async(req,res)=>{
    const {owner,actor,role}=await planScope(req,z.string().max(100).optional().parse(req.query.org));
    deny(role!=="BILLING","Customer or organization administrator required.");
    const input=requestBenefit.safeParse(req.body);
    if(!req.is("application/json")||!input.success)return void res.sendStatus(400);
    const ok=await prisma.$transaction(db=>claimBenefit(db,owner,actor,input.data)).catch(e=>{if(e.code==="P2002")return false;throw e});
    res.sendStatus(ok?201:409);
  }));
  portal.get("/membership",safeRoute(async(req,res)=>{
    const {owner}=await planScope(req,z.string().max(100).optional().parse(req.query.org));
    const row=await prisma.planMembership.findUnique({where:{slot:owner}});
    const history=await prisma.planMembership.findMany({where:{owner},select:{id:true}});
    const invoices=await prisma.planInvoice.findMany({where:{membership:{in:history.map(h=>h.id)}},orderBy:{issued:"desc"},take:12,select:{issued:true,paid:true,state:true}});
    const c=billingConfig();
    res.json({...await catalogue(),enabled:!!c?.enabled,configured:!!c,invoices,member:row&&{tier:row.tier,cycle:row.cycle,cents:row.cents,revision:row.revision,state:row.state,renews:row.renews,ends:row.ends}});
  }));
  portal.post("/membership",planLimit,safeRoute(async(req,res)=>{
    const {org,action,order}=z.object({org:z.string().max(100).optional(),action:z.enum(["join","manage","expire"]),order:selection.optional()}).strict().parse(req.body);
    const {owner,actor,back}=await planScope(req,org);
    const c=billingConfig();
    if(!c||!req.is("application/json"))return res.sendStatus(503);
    if(action==="join"){
      deny(c.enabled&&order,"Checkout unavailable");
      const verifiedPrice=await preflight(c,owner,order);
      const record=await reserve(owner,actor,order);
      deny(record,"Reload before continuing.");
      return res.json({url:await launch(c,record,back,verifiedPrice)});
    }
    const row=await prisma.planMembership.findUniqueOrThrow({where:{slot:owner}});
    if(action==="expire"){
      deny(row.session&&row.state==="pending","Refresh your plan.");
      const result=await stripe(c.key,"checkout/sessions/"+row.session+"/expire",{},"stop-"+row.id);
      deny(result.status==="expired"&&result.id===row.session,"Retry later.");
      await prisma.planMembership.updateMany({where:{id:row.id,state:"pending"},data:{slot:null,state:"expired"}});
      return res.sendStatus(204)
    }
    deny(row.stripeCustomer&&row.subscription,"Refresh your plan.");
    return res.json({url:await manage(c,row,back)});
  }));
  portal.post("/invoices/:id/checkout",authLimit,safeRoute(async(req,res)=>{
    const config=liveStripe();
    if(!config || isStagingMode){res.sendStatus(404);return;}
    const account=await accountFor(req);
    if(!account){res.sendStatus(401);return;}
    const input=z.object({organizationId:z.string().max(100).optional(), cents:z.number().int().positive(), deposit:z.boolean()}).strict().parse(req.body);
    const scope=await activeScope(account,input.organizationId);
    const session=await startPayment(config.key,req.params.id,input,scope).catch(()=>null);
    deny(session,"Reload your balance or resume the existing checkout.");
    res.set("Cache-Control","no-store").json({url:session.url});
  }));

  portal.post("/quotes/:id/deposit-checkout", authLimit, safeRoute(async (req, res) => {
    const key = process.env.FMD_STRIPE_TEST_SECRET_KEY;
    if (!stripeTestWebhookSecret() || !key || !isStagingMode) { res.sendStatus(404); return; }
    const account = await accountFor(req);
    if (!account) { res.sendStatus(401); return; }
    const input = z.object({ organizationId: z.string().max(100).optional() }).strict().parse(req.body);
    const scope = await activeScope(account, input.organizationId);
    deny(["CUSTOMER", "ORG_ADMIN", "BILLING"].includes(scope.role), "Billing access is required.");
    const checkout = createStripeTestCheckout(key);
    const attempt = await prisma.$transaction(async tx => {
      const quote = await tx.quotation.findFirst({
        where: { id: req.params.id, customerId: scope.customerId, status: "ACCEPTED", currency: "CAD" },
        include: { depositRequest: true, invoice: true },
      });
      const invoice = quote?.invoice;
      const deposit = quote?.depositRequest;
      deny(invoice && invoice.status === "ISSUED" && invoice.currency === "CAD" && invoice.paidCents === 0 &&
        deposit && deposit.amountCents >= 50 && deposit.amountCents <= invoice.totalCents &&
        deposit.dueOn >= new Date().toISOString().slice(0, 10), "A payable deposit and an issued invoice are required.");
      const existing = await tx.paymentAttempt.findFirst({
        where: { invoiceId: invoice.id, status: "PENDING", provider: { not: "STRIPE_TEST" } },
        select: { id: true },
      });
      deny(!existing, "A different payment is already in progress.");
      const record = await tx.paymentAttempt.upsert({
        where: { invoiceId_requestKey: { invoiceId: invoice.id, requestKey: "stripe-test-deposit-v1" } },
        update: {},
        create: { invoiceId: invoice.id, requestKey: "stripe-test-deposit-v1", provider: "STRIPE_TEST", cents: deposit.amountCents },
      });
      deny(record.status === "PENDING" && record.provider === "STRIPE_TEST" && record.cents === deposit.amountCents, "This deposit checkout is no longer available.");
      return record;
    });
    const session = await checkout({ attemptId: attempt.id, cents: attempt.cents, portalUrl: new URL("/portal", portalBaseUrl()).href });
    const saved = await prisma.paymentAttempt.updateMany({
      where: { id: attempt.id, status: "PENDING", OR: [{ checkoutSessionId: null }, { checkoutSessionId: session.id }] },
      data: { checkoutSessionId: session.id },
    });
    deny(saved.count === 1, "The deposit checkout changed. Refresh and try again.");
    res.json({ url: session.url });
  }));

  portal.patch("/profile", safeRoute(async (req, res) => {
    const input = z.object({ name: z.string().trim().min(1).max(120), phone: z.string().trim().max(35), preferredContactMethod: z.enum(["Email", "Phone", "SMS", "Email or phone"]) }).strict().parse(req.body);
    const account = await accountFor(req);
    deny(account?.kind === "CUSTOMER" && account.customerId, "A personal customer account is required.");
    const customer = await prisma.customer.update({ where: { id: account.customerId! }, data: { name: input.name, phone: input.phone, preferredContactMethod: input.preferredContactMethod }, select: { id: true, name: true, phone: true, preferredContactMethod: true } });
    await prisma.auditEvent.create({ data: auditData("portal", account.id, "PROFILE_UPDATED", "customer", customer.id) });
    res.json(customer);
  }));

  portal.put("/communication-preferences", safeRoute(async (req, res) => {
    const input = z.object({ emailMarketing: z.boolean(), smsMarketing: z.boolean(),interest:interest.optional() }).strict().parse(req.body);
    const account = await accountFor(req);
    deny(account?.kind === "CUSTOMER" && account.customerId, "A personal customer account is required.");
    await prisma.$transaction(async tx => {
      for (const [channel, granted] of [["EMAIL", input.emailMarketing], ["SMS", input.smsMarketing]] as const) {
        const consent=await tx.communicationConsent.create({ data: { id: randomUUID(), customerId: account.customerId!, channel, purpose: "MARKETING", granted, source: channel==="EMAIL"&&granted&&input.interest?source(account.email,input.interest):"CUSTOMER_PORTAL" } });
        if(channel==="EMAIL"&&granted)await holdOffer(tx,account.customerId!,consent.id);
      }
      await tx.auditEvent.create({ data: auditData("portal", account.id, "MARKETING_PREFERENCES_UPDATED", "customer", account.customerId!, { email: input.emailMarketing, sms: input.smsMarketing }) });
    });
    res.json({ emailMarketing: input.emailMarketing, smsMarketing: input.smsMarketing, promotionalDeliveryEnabled: false });
  }));

  portal.post("/days-off",safeRoute(async(req,res)=>{
    const account=await accountFor(req);
    deny(account?.kind==="TECHNICIAN"&&account.technicianId&&account.technician?.status==="APPROVED","Approved technician required.");
    const technicianId=account.technicianId!;
    const {start,end,block}=z.object({start:z.string().datetime(),end:z.string().datetime(),block:z.boolean()}).strict().parse(req.body);
    const duration=(Date.parse(end)-Date.parse(start))/3600000;
    deny(duration>=23&&duration<=25&&Date.parse(end)>Date.now()&&Date.parse(start)<Date.now()+366*86400000,"Select a day within the next year.");
    await prisma.$transaction(async tx=>{
      const active=await daysOff(tx,[technicianId]);
      if(block){
        deny(!active.some(r=>r.start===start),"Day already blocked.");
        deny(!await tx.job.findFirst({where:{technicianId,status:{in:["ASSIGNED","SCHEDULED","EN_ROUTE","ON_SITE","IN_PROGRESS"]},startsAt:{lt:new Date(end)},OR:[{endsAt:{gt:new Date(start)}},{endsAt:null}]}}),"Resolve assigned visits before blocking this day.");
      }else deny(active.some(r=>r.start===start&&r.end===end),"Day no longer blocked.");
      await tx.auditEvent.create({data:auditData("technician",account.id,block?"BLOCK":"OPEN","TechnicianDay",technicianId,{start,end})});
    });
    res.json({ok:true});
  }));

  portal.post("/properties",safeRoute(async(req,res)=>{
    const account=await accountFor(req);
    deny(account?.kind==="CUSTOMER"&&account.customerId,"A personal customer account is required.");
    const input=z.object({
      label:z.string().trim().min(2).max(80),address:z.string().trim().min(3).max(180),
      city:z.string().trim().min(2).max(100),province:z.enum(provinces),
      postalCode:z.string().trim().toUpperCase().regex(/^[ABCEGHJ-NPRSTVXY]\d[ABCEGHJ-NPRSTV-Z] ?\d[ABCEGHJ-NPRSTV-Z]\d$/)
    }).strict().parse(req.body);
    const postalCode=input.postalCode.replace(" ","").replace(/^(.{3})/,"$1 ");
    if(!validFsa(input.province,postalCode.slice(0,3))){res.status(400).json({message:"Postal code and province do not match."});return}
    const customerId=account.customerId!;
    const saved=await prisma.$transaction(async tx=>{
      if(await tx.property.count({where:{customerId}})>=50||await tx.property.findFirst({where:{customerId,address:input.address,postalCode}}))return false;
      const p=await tx.property.create({data:{...input,customerId,postalCode,type:"Residential",country:"Canada",notes:"",accessInstructions:""}});
      await tx.auditEvent.create({data:auditData("portal",account.id,"PROPERTY_ADDED","property",p.id)});
      return true;
    });
    res.status(saved?201:409).json(saved?{ok:true}:{message:"Address already saved or address limit reached."});
  }));

  portal.post("/requests", safeRoute(async (req, res) => {
    const input = z.object({ organizationId: z.string().max(100).optional(), propertyId: z.string().min(1).max(100), service: z.string().trim().min(2).max(160), visitMode: z.enum(["ONSITE", "REMOTE"]).default("ONSITE"), preferredDate: z.iso.date().optional(), message: z.string().trim().max(5000).default("") }).strict().parse(req.body);
    const account = await accountFor(req);
    deny(account && account.kind !== "TECHNICIAN", "Technician accounts cannot submit customer service requests.");
    const scope = await activeScope(account, input.organizationId, true);
    const property = await prisma.property.findFirst({ where: { id: input.propertyId, customerId: scope.customerId }, select: { id: true, address: true, city: true, country: true,province:true,postalCode:true } });
    deny(property, "Choose a property authorized for this account.");
    const customer = await prisma.customer.findUniqueOrThrow({ where: { id: scope.customerId }, select: { name: true, email: true, phone: true } });
    const customerToken = randomBytes(32).toString("base64url");
    const problem = visitProblem({ ...property, serviceProvince:property.province, serviceFsa:property.postalCode.slice(0,3), repairType:input.service, visitMode:input.visitMode });
    if(problem) return res.status(422).json({error:problem});
    const coverage = input.visitMode==="REMOTE" ? "REMOTE" : (await propertyTechnicians(prisma,property,bookingCategory(input.service))).length ? "AVAILABLE":"ENQUIRY";
    const booking = await prisma.booking.create({ data: { staffAssigned:defaultStaff({...property,serviceProvince:property.province}),serviceProvince:property.province,serviceFsa:property.postalCode.slice(0,3),name: customer.name, phone: customer.phone, email: customer.email, address: property.address, city: property.city, country: property.country, repairType: input.service, visitMode: input.visitMode, preferredDate: input.preferredDate, message: input.message, customerConsent: false, status: "PENDING", customerToken, clientId: getClientIdForContact({ phone: customer.phone, email: customer.email }), customerId: scope.customerId, propertyId: property.id, requestedByPortalAccountId: account.id } });
    await prisma.auditEvent.create({ data: auditData("portal", account.id, "SERVICE_REQUEST_CREATED", "booking", booking.id, { visitMode: input.visitMode, organizationId: scope.organizationId ?? "" }) });
    if (process.env.NODE_ENV === "production" && !isStagingMode) {
      void alertManagers(booking.id).catch(()=>console.warn("Push unavailable"));
      try { if(live())await queueMail(booking.id);else await Promise.all([emailService.sendBookingConfirmation(toBooking(booking)).catch(()=>false).then(async sent=>{if(!sent)await retryClientEmail(booking.id)}),emailService.sendAdminNotification(toBooking(booking))]); } catch { /* The durable request remains available in the portal; mail is retried by existing operations. */ }
    }
    res.status(201).json({ coverage,id: booking.id, status: booking.status, trackingUrl: `/track/${customerToken}` });
  }));

  portal.post("/quotations/:id/decision", safeRoute(async (req, res) => {
    const input = z.object({ organizationId: z.string().max(100).optional(), decision: z.enum(["ACCEPTED", "DECLINED"]), version: z.number().int().positive() }).strict().parse(req.body);
    const account = await accountFor(req);
    deny(account && account.kind !== "TECHNICIAN", "Technician accounts cannot respond to quotations.");
    const scope = await activeScope(account, input.organizationId);
    const today = new Date().toISOString().slice(0, 10);
    if(input.decision==="ACCEPTED"&&account.kind==="CUSTOMER"&&billingConfig()?.smallSupplier){
      const checkout=await prisma.$transaction(async tx=>{
        const q=await tx.quotation.findFirstOrThrow({where:{id:req.params.id,customerId:scope.customerId,status:"SENT",version:input.version}});
        if(!q.totalCents||q.currency!=="CAD"||q.bookingId&&await tx.quotation.count({where:{bookingId:q.bookingId,status:"ACCEPTED"}}))return;
        const pay=await acceptFullQuote(tx,{id:q.id,version:q.version,cents:q.totalCents},scope.customerId,account.id);
        await tx.auditEvent.create({data:auditData("portal",account.id,"QUOTATION_DECISION","quotation",q.id,{decision:input.decision})});
        return {pay,cents:q.totalCents};
      });
      if(checkout){res.set("Cache-Control","no-store").json(checkout);return}
    }
    const updated = await prisma.quotation.updateMany({ where: { id: req.params.id, customerId: scope.customerId, status: "SENT", expiresOn: { gte: today }, version: input.version }, data: { status: input.decision, version: { increment: 1 } } });
    deny(updated.count === 1, "This quotation is unavailable, expired or already answered.");
    await prisma.auditEvent.create({ data: auditData("portal", account.id, "QUOTATION_DECISION", "quotation", req.params.id, { decision: input.decision }) });
    res.sendStatus(204);
  }));

  portal.patch("/organizations/:id", safeRoute(async (req, res) => {
    const input = z.object({ name: z.string().trim().min(2).max(160), email: emailSchema, phone: z.string().trim().max(35) }).strict().parse(req.body);
    const account = await accountFor(req);
    deny(account, "Portal sign-in required.");
    const membership = account?.organizationMemberships.find(m => m.organizationId === req.params.id && m.role === "ORG_ADMIN");
    deny(membership, "Organization administrator access required.");
    const organization = await prisma.organization.update({ where: { id: req.params.id }, data: input, select: { id: true, name: true, email: true, phone: true, status: true } });
    await prisma.auditEvent.create({ data: auditData("portal", account.id, "ORGANIZATION_PROFILE_UPDATED", "organization", organization.id) });
    res.json(organization);
  }));

  portal.patch("/technician/profile", safeRoute(async (req, res) => {
    const input = z.object({ phone: z.string().trim().min(7).max(35), city: z.string().trim().min(2).max(100), province: z.string().trim().min(2).max(100), experience: z.string().trim().max(2000), available: z.boolean() }).strict().parse(req.body);
    const account = await accountFor(req);
    deny(account?.kind === "TECHNICIAN" && account.technicianId && account.technician?.status === "APPROVED", "Approved technician account required.");
    const profile = await prisma.technician.update({ where: { id: account.technicianId! }, data: input, select: { id: true, phone: true, city: true, province: true, experience: true, available: true } });
    await prisma.auditEvent.create({ data: auditData("technician", account.id, "PROFILE_UPDATED", "technician", profile.id) });
    res.json(profile);
  }));

  portal.post("/technician/jobs/:id/response", safeRoute(async (req, res) => {
    const { response, version } = z.object({ response: z.enum(["ACCEPTED", "DECLINED"]), version: z.number().int().positive() }).strict().parse(req.body);
    const account = await accountFor(req);
    deny(account?.kind === "TECHNICIAN" && account.technicianId && account.technician?.status === "APPROVED", "Approved technician account required.");
    await prisma.$transaction(async tx => {
      const job = await tx.job.findFirst({ where: { id: req.params.id, technicianId: account.technicianId }, select: { id: true, quoteId: true, category: true, province: true, city: true, status: true, version: true, technicianId: true, technicianResponse: true, technicianResponseDueAt: true, declinedTechnicianIds: true, startsAt: true, endsAt: true } });
      deny(job && job.version === version && ["ASSIGNED", "SCHEDULED"].includes(job.status), "This assignment cannot be changed.");
      deny(!job.technicianResponseDueAt || job.technicianResponseDueAt > new Date(), "This offer has expired. Refresh the job list for the next dispatch.");
      if (response === "ACCEPTED") deny((await jobTechnicians(tx, job)).includes(account.technicianId!), "Current verified service eligibility is required to accept this assignment.");
      if (response === "DECLINED") {
        deny(job.technicianResponse === "PENDING", "An accepted assignment must be changed by staff.");
        const excluded = declinedTechnicianSet(job.declinedTechnicianIds);
        excluded.add(account.technicianId!);
        const next = await nextEligibleTechnician(tx, job, excluded);
        const status = next ? "ASSIGNED" : "READY";
        const changed = await tx.job.updateMany({ where: { id: job.id, technicianId: account.technicianId, version, technicianResponse: "PENDING" }, data: { status, technicianId: next?.technicianId ?? null, startsAt: null, endsAt: null, technicianResponse: next ? "PENDING" : "DECLINED", technicianResponseAt: next ? null : new Date(), technicianResponseDueAt: next ? technicianOfferDeadline() : null, declinedTechnicianIds: JSON.stringify([...excluded]), version: { increment: 1 } } });
        deny(changed.count === 1, "The assignment changed. Refresh and retry.");
        await tx.jobEvent.create({ data: { jobId: job.id, status: "DECLINED", technicianId: account.technicianId, actor: account.id } });
        if (next) {
          await tx.jobEvent.create({ data: { jobId: job.id, status, technicianId: next.technicianId, actor: "dispatch" } });
          await tx.auditEvent.create({ data: auditData("system", "national-dispatch", "JOB_REOFFERED_AFTER_DECLINE", "job", job.id, { distanceKm: next.distanceKm }) });
        } else {
          await tx.auditEvent.create({ data: auditData("system", "national-dispatch", "JOB_DECLINED_NO_REMAINING_TECHNICIAN", "job", job.id, { declinedTechnicianIds: JSON.stringify([...excluded]) }) });
        }
      } else {
        const changed = await tx.job.updateMany({ where: { id: job.id, technicianId: account.technicianId, version, technicianResponse: "PENDING" }, data: { technicianResponse: "ACCEPTED", technicianResponseAt: new Date(), technicianResponseDueAt: null, version: { increment: 1 } } });
        deny(changed.count === 1, "The assignment changed. Refresh and retry.");
        await tx.jobEvent.create({ data: { jobId: job.id, status: "ACCEPTED", technicianId: account.technicianId, actor: account.id, startsAt: job.startsAt, endsAt: job.endsAt } });
      }
      await tx.auditEvent.create({ data: auditData("technician", account.id, `ASSIGNMENT_${response}`, "job", job.id) });
    });
    if(response==="DECLINED")await portalAlert("job",req.params.id);
    res.sendStatus(204);
  }));

  for(const [path,from,to] of [["en-route","SCHEDULED","EN_ROUTE"],["on-site","EN_ROUTE","ON_SITE"],["start","ON_SITE","IN_PROGRESS"]]){
    portal.post("/technician/jobs/:id/"+path,safeRoute(async(req,res)=>{
      const input=z.object({version:z.number().int().positive(),eta:z.number().int().min(1).max(240).optional(),safe:z.boolean().optional()}).strict().parse(req.body);
      const account=await accountFor(req);
      deny(account?.kind==="TECHNICIAN" && account.technicianId && (to!=="IN_PROGRESS"||input.safe===true),"Confirm the site is safe before work.");
      const technicianId=account.technicianId;
      await prisma.$transaction(async tx=>{
        const where={id:req.params.id,technicianId,version:input.version,status:from,technicianResponse:"ACCEPTED"};
        const job=await tx.job.findFirst({where});
        deny(job && await hasCurrentTechnicianGrant(tx,technicianId!,job),"Check your assignment, approvals and current step.");
        deny(await paymentReady(tx,job.quoteId),"Payment confirmation required. Contact dispatch.");
        deny((await tx.job.updateMany({where,data:{status:to,version:{increment:1}}})).count===1,"Assignment changed.");
        await tx.jobEvent.create({data:{jobId:job.id,status:to,technicianId,actor:account.id}});
        if(to==="EN_ROUTE"&&input.eta)await tx.auditEvent.create({data:{entityType:'Arrival',entityId:job.id,actorId:technicianId!,actorType:'TECHNICIAN',action:'ETA',metadata:new Date(Date.now()+input.eta*60000).toISOString()}})
        await record(tx,"JOB_"+to,job.id,"technician:"+technicianId,input);
      });
      await portalAlert("arrival",req.params.id);
      res.sendStatus(204);
    }));
  }

  portal.post("/technician/jobs/:id/payment-link",safeRoute(async(req,res)=>{
    const account=await accountFor(req);
    deny(account?.kind==="TECHNICIAN"&&account.technicianId,"Technician required.");
    await prisma.$transaction(async tx=>{
      const job=await tx.job.findFirst({where:{id:req.params.id,technicianId:account.technicianId,status:"IN_PROGRESS",technicianResponse:"ACCEPTED"}});
      deny(job&&await hasCurrentTechnicianGrant(tx,account.technicianId!,job),"Active assignment required.");
      const invoice=await tx.invoice.findUniqueOrThrow({where:{quoteId:job.quoteId}});
      await queueLink(tx,invoice.id,account.id,"TECHNICIAN");
    });
    res.json({ok:true});
  }));
  portal.post("/technician/jobs/:id/changes",safeRoute(async(req,res)=>{
    const input=z.object({details:z.string().trim().min(10).max(2000),materials:z.string().max(1000),estimate:z.string().max(200)}).strict().parse(req.body);
    const account=await accountFor(req);
    deny(account?.kind==="TECHNICIAN"&&account.technicianId,"Technician required.");
    await prisma.$transaction(async tx=>{
      const job=await tx.job.findFirst({where:{id:req.params.id,technicianId:account.technicianId,status:"IN_PROGRESS",technicianResponse:"ACCEPTED"}});
      deny(job&&await hasCurrentTechnicianGrant(tx,account.technicianId!,job),"Active assignment required.");
      await record(tx,"CHANGE",job.id,"technician:"+account.technicianId,input);
    });
    res.sendStatus(201);
  }));
  portal.post("/technician/jobs/:id/material-cash", materialCashRequestLimit, safeRoute(async (req, res) => {
    const input = z.object({ description: z.string().trim().min(8).max(500), amountCents: z.number().int().min(50).max(250000) }).strict().parse(req.body);
    const account = await accountFor(req);
    deny(account?.kind === "TECHNICIAN" && account.technicianId && account.technician?.status === "APPROVED", "Approved technician account required.");
    const token = randomBytes(32).toString("base64url");
    const approval = await prisma.$transaction(async tx => {
      const job = await tx.job.findFirst({ where: { id: req.params.id, technicianId: account.technicianId!, status: "IN_PROGRESS", technicianResponse: "ACCEPTED" }, include: { quote: { include: { customer: { select: { email: true } }, booking: { select: { email: true, emailOptOut: true } } } } } });
      deny(job && await hasCurrentTechnicianGrant(tx, account.technicianId!, job), "Current verified assignment required.");
      deny(!job.quote.booking?.emailOptOut, "Customer email communication is unavailable. Ask management to contact the customer.");
      const recipient = job.quote.booking?.email || job.quote.customer.email;
      deny(z.email().safeParse(recipient).success, "A customer email address is required for written consent.");
      deny(!(await tx.jobMaterialCashApproval.count({ where: { jobId: job.id, status: { in: ["REQUESTED", "CUSTOMER_CONSENTED", "AUTHORIZED", "COLLECTED"] } } })), "Resolve the existing materials request before creating another.");
      const saved = await tx.jobMaterialCashApproval.create({ data: { jobId: job.id, technicianId: account.technicianId!, description: input.description, amountCents: input.amountCents, tokenHash: tokenHash(token), tokenExpiresAt: new Date(Date.now() + 48 * 60 * 60 * 1000) } });
      await tx.auditEvent.create({ data: auditData("technician", account.id, "MATERIALS_CASH_REQUESTED", "job_material_cash", saved.id, { jobId: job.id, amountCents: input.amountCents }) });
      return { saved, recipient, reference: job.reference, category: job.category, fr: job.province === "QC" };
    });
    const sent = await emailService.sendMaterialCashApprovalRequest(approval.recipient, approval.reference, approval.category, input.description, input.amountCents, portalBaseUrl() + "/material-approval?lang="+(approval.fr?"fr":"en")+"#" + token, approval.fr, approval.saved.id).catch(() => false);
    await prisma.jobMaterialCashApproval.update({ where: { id: approval.saved.id }, data: { emailState: sent ? "SENT" : "FAILED" } });
    if (!sent) { res.status(503).json({ error: "The request was saved, but the consent email could not be sent. Ask management to resend it before collecting anything." }); return; }
    res.status(201).json({ id: approval.saved.id, status: approval.saved.status, emailState: "SENT" });
  }));

  portal.post("/technician/jobs/:id/material-cash/collected", safeRoute(async (req, res) => {
    const { approvalId } = z.object({ approvalId: z.string().min(1).max(100) }).strict().parse(req.body);
    const account = await accountFor(req);
    deny(account?.kind === "TECHNICIAN" && account.technicianId && account.technician?.status === "APPROVED", "Approved technician account required.");
    await prisma.$transaction(async tx => {
      const job = await tx.job.findFirst({ where: { id: req.params.id, technicianId: account.technicianId!, status: "IN_PROGRESS", technicianResponse: "ACCEPTED" } });
      deny(job && await hasCurrentTechnicianGrant(tx, account.technicianId!, job), "Current verified assignment required.");
      const approval = await tx.jobMaterialCashApproval.findFirst({ where: { id: approvalId, jobId: job.id, technicianId: account.technicianId!, status: "AUTHORIZED", customerConsentAt:{not:null},managementApprovedAt:{not:null},tokenExpiresAt:{gt:new Date()} } });
      deny(approval, "Customer consent and management approval are both required before cash collection.");
      const changed = await tx.jobMaterialCashApproval.updateMany({ where: { id: approval.id, status: "AUTHORIZED" }, data: { status: "COLLECTED", collectedAt: new Date() } });
      deny(changed.count === 1, "This approval changed. Refresh the job.");
      await tx.auditEvent.create({ data: auditData("technician", account.id, "MATERIALS_CASH_REPORTED_COLLECTED", "job_material_cash", approval.id, { jobId: job.id, amountCents: approval.amountCents }) });
    });
    res.sendStatus(204);
  }));

  portal.post("/technician/jobs/:id/complete", safeRoute(async (req, res) => {
    const input = z.object({ version: z.number().int().positive(), workPerformed: z.string().trim().min(5).max(4000), materials: z.string().trim().max(2000), customerSummary: z.string().trim().min(5).max(2000), labourMinutes: z.number().int().min(1).max(100000), latitude: z.number().min(-90).max(90), longitude: z.number().min(-180).max(180), capturedAt: z.number().int().positive(), accuracyMeters: z.number().positive().max(10000) }).strict().parse(req.body);
    const account = await accountFor(req);
    deny(account?.kind === "TECHNICIAN" && account.technicianId && account.technician?.status === "APPROVED", "Approved technician account required.");
    await prisma.$transaction(async tx => {
      const job = await tx.job.findFirst({ where: { id: req.params.id, technicianId: account.technicianId, version: input.version, status: "IN_PROGRESS", technicianResponse: "ACCEPTED" } });
      deny(input.labourMinutes>0 && input.workPerformed.trim().length>=5 && input.customerSummary.trim().length>=5,"Submit a detailed report and actual working time.");
      deny(job && await hasCurrentTechnicianGrant(tx, account.technicianId!, job), "Current verified service eligibility is required to complete this assignment.");
      const age=Date.now()-input.capturedAt;
      deny(age>=-15000 && age<=90000,"Get a fresh location at the service address and retry.");
      deny(!await tx.jobMaterialCashApproval.count({where:{jobId:job.id,status:{in:["REQUESTED","CUSTOMER_CONSENTED","AUTHORIZED","COLLECTED"]}}}), "Resolve pending materials requests and receipts with management first.");
      const locationCheck = verifyJobSiteLocation({ siteLatitude: job.siteLocationSetAt ? job.siteLatitude : null, siteLongitude: job.siteLocationSetAt ? job.siteLongitude : null, latitude: input.latitude, longitude: input.longitude, accuracyMeters: input.accuracyMeters });
      deny(locationCheck.ok, locationCheck.reason === "SITE_PIN_REQUIRED" ? "Management must confirm the service address pin before completion." : locationCheck.reason === "LOCATION_ACCURACY_TOO_LOW" ? "Phone location accuracy must be 30 metres or better. Move outdoors and retry." : "Phone location is more than 50 metres from the confirmed service address.");
      const started = await tx.jobEvent.findFirst({ where: { jobId: job.id, status: "IN_PROGRESS" }, orderBy: { createdAt: "desc" }, select: { createdAt: true } });
      const afterPhoto = await tx.jobPhoto.findFirst({ where: { jobId: job.id, technicianId: account.technicianId!, kind: "AFTER", ...(started ? { createdAt: { gte: started.createdAt } } : {}) }, orderBy: { createdAt: "desc" }, select: { id: true } });
      deny(started && afterPhoto, "Take and securely upload a clear after-work photo after starting this job.");
      deny(!(await tx.jobCompletionEvidence.findUnique({ where: { jobId: job.id }, select: { id: true } })), "Completion proof was already submitted.");
      const changed = await tx.job.updateMany({ where: { id: job.id, technicianId: account.technicianId, version: input.version, status: "IN_PROGRESS", technicianResponse: "ACCEPTED" }, data: { status: "COMPLETION_SUBMITTED", workPerformed: input.workPerformed, materials: input.materials, customerSummary: input.customerSummary, labourMinutes: input.labourMinutes, version: { increment: 1 } } });
      deny(changed.count === 1, "This job is not in progress or was already submitted.");
      await tx.jobCompletionEvidence.create({ data: { jobId: job.id, technicianId: account.technicianId!, afterPhotoId: afterPhoto.id, accuracyMeters: input.accuracyMeters, distanceMeters: locationCheck.distanceMeters!, siteLocationSetAt: job.siteLocationSetAt! } });
      await tx.jobEvent.create({ data: { jobId: req.params.id, status: "COMPLETION_SUBMITTED", technicianId: account.technicianId, actor: account.id } });
      await record(tx,"COMPLETION_REPORT",job.id,"technician:"+account.technicianId,{workPerformed:input.workPerformed,materials:input.materials,customerSummary:input.customerSummary,labourMinutes:input.labourMinutes,afterPhotoId:afterPhoto.id,accuracyMeters:input.accuracyMeters,distanceMeters:locationCheck.distanceMeters!});
      await tx.auditEvent.create({ data: auditData("technician", account.id, "JOB_COMPLETION_SUBMITTED", "job", req.params.id, { distanceMeters: Math.round(locationCheck.distanceMeters!), accuracyMeters: Math.round(input.accuracyMeters) }) });
    });
    res.sendStatus(204);
  }));

  portal.post("/jobs/:id/photos", safeRoute(async (req, res) => {
    const input = z.object({ kind: z.enum(["BEFORE", "AFTER", "MATERIAL_RECEIPT"]), consent:z.literal(true), image: z.string().max(2_400_064) }).strict().parse(req.body);
    const account = await accountFor(req);
    deny(account && account.kind === "TECHNICIAN", "Only an assigned technician can upload work photographs.");
    let bytes: Buffer;
    try { bytes = await decodeDataUrl(input.image); } catch { res.status(400).json({ error: "Unsupported or invalid image." }); return; }
    const saved = await prisma.$transaction(async tx => {
      const job = await tx.job.findUnique({ where: { id: req.params.id }, include: { quote: { select: { customerId: true } } } });
      deny(job, "Job not found.");
      const technicianId = account.technicianId;
      const authorized = account.kind === "TECHNICIAN" && account.technician?.status === "APPROVED" && technicianId !== null && job.technicianId === technicianId && job.technicianResponse === "ACCEPTED" && ["SCHEDULED","ON_SITE","IN_PROGRESS"].includes(job.status) && await hasCurrentTechnicianGrant(tx, technicianId, job);
      deny(authorized, "This job is not available to this account.");
      deny(input.kind !== "AFTER" || job.status === "IN_PROGRESS", "After-work photos are available while work is in progress.");
      const purchase = input.kind === "MATERIAL_RECEIPT" ? await tx.jobMaterialCashApproval.findFirst({
        where:{jobId:job.id, technicianId, status:"COLLECTED",collectedAt:{not:null}},
        select:{id:true}
      }) : null;
      if(input.kind === "MATERIAL_RECEIPT") deny(job.status==="IN_PROGRESS" && purchase,"A receipt must match the current approved purchase.");
      deny(await tx.jobPhoto.count({ where: { jobId: job.id } }) < 12, "Photo limit reached.");
      const photo = await tx.jobPhoto.create({ data: { id: randomUUID(), jobId: job.id, technicianId, materialApprovalId:purchase?.id, kind: input.kind, image: bytes }, select: { id: true, kind: true } });
      await tx.auditEvent.create({ data: auditData(account.kind === "TECHNICIAN" ? "technician" : "portal", account.id, "JOB_PHOTO_ADDED", "job", job.id, { kind: input.kind, consent: true }) });
      return photo;
    });
    res.status(201).json(saved);
  }));

  portal.get("/jobs/:id/photos/:photoId", safeRoute(async (req, res) => {
    const account = await accountFor(req);
    if (!account) { res.sendStatus(401); return; }
    const photo = await prisma.jobPhoto.findFirst({ where: { id: req.params.photoId, jobId: req.params.id }, include: { job: { include: { quote: { select: { customerId: true, booking: { select: { requestedByPortalAccountId: true } } } } } } } });
    if (!photo) { res.sendStatus(404); return; }
    let authorized = account.kind === "TECHNICIAN" && account.technician?.status === "APPROVED" && photo.job.technicianResponse === "ACCEPTED" && photo.job.technicianId === account.technicianId && await hasCurrentTechnicianGrant(prisma,account.technicianId!,photo.job);
    if (account.kind !== "TECHNICIAN") {
      try {
        const scope = await activeScope(account, typeof req.query.organizationId === "string" ? req.query.organizationId : undefined);
        authorized = photo.kind !== "MATERIAL_RECEIPT" && scope.role !== "BILLING" && scope.customerId === photo.job.quote.customerId &&
          (scope.role !== "REQUESTER" || photo.job.quote.booking?.requestedByPortalAccountId === account.id);
      } catch { authorized = false; }
    }
    if (!authorized) { res.sendStatus(404); return; }
    res.type("image/jpeg").set("Cache-Control", "private, no-store").send(Buffer.from(photo.image));
  }));

  const admin = express.Router();
  app.use("/api/admin/portal", admin);
  admin.use((_req, res, next) => { privateJson(res); next(); }, requireAdmin);
  admin.get("/rewards",safeRoute(async(_req,res)=>{
    const rows=await rewardHistory(prisma);
    const customers=await prisma.customer.findMany({where:{id:{in:rows.map(r=>r.customer)}},select:{id:true,name:true}});
    res.json(rows.map(r=>({...r,name:customers.find(c=>c.id===r.customer)?.name})));
  }));
  admin.post("/rewards",safeRoute(async(req,res)=>{
    const input=decideBenefit.safeParse(req.body);
    if(!req.is("application/json")||!input.success)return void res.sendStatus(400);
    const ok=await prisma.$transaction(db=>decide(db,String(req.session.adminId),input.data)).catch(e=>{if(e.code==="P2002")return false;throw e});
    res.sendStatus(ok?204:409);
  }));

  admin.get("/directory", safeRoute(async (_req, res) => {
    const [customers, technicians, organizations, accounts] = await Promise.all([
      prisma.customer.findMany({ select: { id: true, name: true, category: true, email: true }, orderBy: { name: "asc" } }),
      prisma.technician.findMany({ select: { id: true, name: true, email: true, status: true, membership: { select: { plan: true, status: true, billingPeriod: true, startsOn: true, renewsOn: true, includedBenefits: true } } }, orderBy: { name: "asc" } }),
      prisma.organization.findMany({ select: { id: true, customerId: true, name: true, email: true, status: true, memberships: { select: { id: true, role: true, status: true, account: { select: { email: true, name: true } } } } }, orderBy: { name: "asc" } }),
      prisma.portalAccount.findMany({ select: { id: true, email: true, name: true, kind: true, status: true }, orderBy: { createdAt: "desc" }, take: 250 }),
    ]);
    res.json({ customers, technicians, organizations, accounts });
  }));

  admin.post("/organizations", safeRoute(async (req, res) => {
    const input = z.object({ customerId: z.string().min(1).max(100), name: z.string().trim().min(2).max(160), externalId: z.string().trim().max(100).optional(), email: z.union([emailSchema, z.literal("")]), phone: z.string().trim().max(35), status: z.enum(["ACTIVE", "SUSPENDED", "INACTIVE"]).default("ACTIVE") }).strict().parse(req.body);
    const customer = await prisma.customer.findUnique({ where: { id: input.customerId }, select: { id: true, category: true } });
    deny(customer?.category === "Business", "Choose a business customer record.");
    const organization = await prisma.organization.upsert({ where: { customerId: input.customerId }, create: { id: randomUUID(), customerId: input.customerId, name: input.name, externalId: input.externalId || null, email: input.email, phone: input.phone, status: input.status }, update: { name: input.name, externalId: input.externalId || null, email: input.email, phone: input.phone, status: input.status }, select: { id: true, customerId: true, name: true, externalId: true, email: true, phone: true, status: true } });
    await prisma.auditEvent.create({ data: auditData("admin", String(req.session.adminId), "ORGANIZATION_SAVED", "organization", organization.id) });
    res.status(201).json(organization);
  }));

  admin.post("/invitations", invitationCreateLimit, safeRoute(async (req, res) => {
    const input = z.object({ kind: z.enum(["CUSTOMER", "TECHNICIAN", "ORGANIZATION"]), entityId: z.string().min(1).max(100), email: z.union([emailSchema, z.literal("")]).optional(), organizationRole: z.enum(organizationRoles).optional() }).strict().parse(req.body);
    const creator = String(req.session.adminId);
    let email: string;
    let customerId: string | undefined;
    let technicianId: string | undefined;
    let organizationId: string | undefined;
    if (input.kind === "CUSTOMER") {
      const customer = await prisma.customer.findUnique({ where: { id: input.entityId }, select: { id: true, email: true, category: true } });
      deny(customer?.category === "Individual" && customer.email.includes("@"), "Only an individual customer with a contact email can be invited this way.");
      email = customer.email.toLowerCase(); customerId = customer.id;
    } else if (input.kind === "TECHNICIAN") {
      const technician = await prisma.technician.findUnique({ where: { id: input.entityId }, select: { id: true, email: true, status: true } });
      deny(!!technician && ["APPROVED", "PENDING_VERIFICATION"].includes(technician.status) && technician.email.includes("@"), "Only a verified applicant or approved technician with a contact email can be invited.");
      email = technician.email.toLowerCase(); technicianId = technician.id;
    } else {
      const organization = await prisma.organization.findUnique({ where: { id: input.entityId }, select: { id: true, status: true } });
      deny(organization?.status === "ACTIVE" && input.email && input.email.includes("@") && input.organizationRole, "Choose an active organization, invitation email and role.");
      email = input.email!.toLowerCase(); organizationId = organization.id;
    }
    const existing = await prisma.portalAccount.findUnique({ where: { email } });
    if (existing) {
      deny(input.kind === "ORGANIZATION" && existing.kind === "ORGANIZATION", "A portal account already uses this email.");
      const membership = await prisma.organizationMembership.upsert({ where: { accountId_organizationId: { accountId: existing.id, organizationId: organizationId! } }, create: { accountId: existing.id, organizationId: organizationId!, role: input.organizationRole!, invitedBy: creator }, update: { role: input.organizationRole!, status: "ACTIVE", revokedAt: null, invitedBy: creator } });
      await prisma.auditEvent.create({ data: auditData("admin", creator, "ORGANIZATION_ACCESS_GRANTED", "organization_membership", membership.id, { role: membership.role }) });
      res.status(200).json({ membershipId: membership.id, status: "ACTIVE", email });
      return;
    }
    const rawToken = randomBytes(32).toString("base64url");
    const invitation = await prisma.$transaction(async tx => {
      await tx.portalInvitation.updateMany({ where: { email, kind: input.kind, acceptedAt: null, revokedAt: null }, data: { revokedAt: new Date() } });
      return tx.portalInvitation.create({ data: { id: randomUUID(), email, kind: input.kind, customerId, technicianId, organizationId, organizationRole: input.organizationRole, tokenHash: tokenHash(rawToken), expiresAt: new Date(Date.now() + 48 * 60 * 60 * 1000), createdBy: creator } });
    });
    let sent = false;
    if (process.env.NODE_ENV === "production" && !isStagingMode) {
      try { sent = await sendInvitation(email, emailLink(rawToken), input.kind); } catch { sent = false; }
    }
    if (!sent && process.env.NODE_ENV === "production" && !isStagingMode) {
      await prisma.portalInvitation.update({ where: { id: invitation.id }, data: { revokedAt: new Date() } });
      res.status(503).json({ error: "Invitation email could not be sent. No active invitation was left behind." });
      return;
    }
    await prisma.auditEvent.create({ data: auditData("admin", creator, "PORTAL_INVITATION_CREATED", "portal_invitation", invitation.id, { kind: input.kind, emailDelivered: sent }) });
    res.status(201).json({ id: invitation.id, status: sent ? "SENT" : "COPY_LINK", expiresAt: invitation.expiresAt, ...(sent ? {} : { invitationUrl: emailLink(rawToken) }) });
  }));

  admin.get("/invitations", safeRoute(async (_req, res) => {
    res.json(await prisma.portalInvitation.findMany({ select: { id: true, email: true, kind: true, organizationRole: true, expiresAt: true, acceptedAt: true, revokedAt: true, createdAt: true }, orderBy: { createdAt: "desc" }, take: 100 }));
  }));
  admin.post("/invitations/:id/revoke", safeRoute(async (req, res) => {
    const changed = await prisma.portalInvitation.updateMany({ where: { id: req.params.id, acceptedAt: null, revokedAt: null }, data: { revokedAt: new Date() } });
    deny(changed.count === 1, "Invitation is already used, expired or revoked.");
    await prisma.auditEvent.create({ data: auditData("admin", String(req.session.adminId), "PORTAL_INVITATION_REVOKED", "portal_invitation", req.params.id) });
    res.sendStatus(204);
  }));
  admin.post("/accounts/:id/suspend", safeRoute(async (req, res) => {
    const { status } = z.object({ status: z.enum(["ACTIVE", "SUSPENDED"]) }).strict().parse(req.body);
    const account = await prisma.portalAccount.update({ where: { id: req.params.id }, data: { status }, select: { id: true, kind: true, status: true } });
    await prisma.auditEvent.create({ data: auditData("admin", String(req.session.adminId), `PORTAL_ACCOUNT_${status}`, "portal_account", account.id) });
    res.json(account);
  }));
  admin.post("/memberships/:id/revoke", safeRoute(async (req, res) => {
    const changed = await prisma.organizationMembership.updateMany({ where: { id: req.params.id, status: "ACTIVE" }, data: { status: "REVOKED", revokedAt: new Date() } });
    deny(changed.count === 1, "Organization access is already inactive.");
    await prisma.auditEvent.create({ data: auditData("admin", String(req.session.adminId), "ORGANIZATION_ACCESS_REVOKED", "organization_membership", req.params.id) });
    res.sendStatus(204);
  }));

  admin.put("/technicians/:id/membership", safeRoute(async (req, res) => {
    const input = z.object({ plan: z.string().trim().min(2).max(100), status: z.enum(["INACTIVE", "ACTIVE", "SUSPENDED", "CANCELLED"]), billingPeriod: z.enum(["NONE", "MONTHLY", "ANNUAL"]), startsOn: z.union([z.iso.date(), z.literal("")]), renewsOn: z.union([z.iso.date(), z.literal("")]), includedBenefits: z.array(z.string().trim().min(1).max(160)).max(20), details: z.string().trim().max(1000).default("") }).strict().parse(req.body);
    const technician = await prisma.technician.findUnique({ where: { id: req.params.id }, select: { id: true } });
    deny(technician, "Technician not found.");
    const actor = String(req.session.adminId);
    const result = await prisma.$transaction(async tx => {
      const existing = await tx.technicianMembership.findUnique({ where: { technicianId: req.params.id } });
      const data = { plan: input.plan, status: input.status, billingPeriod: input.billingPeriod, startsOn: input.startsOn || null, renewsOn: input.renewsOn || null, includedBenefits: JSON.stringify(input.includedBenefits) };
      const membership = existing
        ? await tx.technicianMembership.update({ where: { id: existing.id }, data })
        : await tx.technicianMembership.create({ data: { ...data, technicianId: req.params.id } });
      await tx.technicianMembershipEvent.create({ data: { id: randomUUID(), membershipId: membership.id, action: input.status, actor, details: input.details } });
      await tx.auditEvent.create({ data: auditData("admin", actor, "TECHNICIAN_MEMBERSHIP_UPDATED", "technician_membership", membership.id, { status: input.status, billingPeriod: input.billingPeriod }) });
      return membership;
    });
    res.json({ id: result.id, plan: result.plan, status: result.status, billingPeriod: result.billingPeriod, startsOn: result.startsOn, renewsOn: result.renewsOn, includedBenefits: JSON.parse(result.includedBenefits) });
  }));

  admin.get("/ai/bookings", safeRoute(async (_req, res) => {
    const records = await prisma.booking.findMany({ select: { id: true, repairType: true, status: true, createdAt: true, message: true }, orderBy: { createdAt: "desc" }, take: 40 });
    res.json(records.map(({ message, ...booking }) => ({ ...booking, summary: (message || "").slice(0, 240) })));
  }));
  admin.post("/ai/bookings/:id/classify", safeRoute(async (req, res) => {
    const booking = await prisma.booking.findUnique({ where: { id: req.params.id }, select: { id: true, repairType: true, message: true } });
    if (!booking) { res.sendStatus(404); return; }
    const suggestion = classifyRequest(booking.repairType, booking.message || "");
    const saved = await prisma.aIInteraction.create({ data: { id: randomUUID(), purpose: "SERVICE_REQUEST_TRIAGE", entityType: "booking", entityId: booking.id, provider: suggestion.provider, output: JSON.stringify(suggestion) } });
    await prisma.auditEvent.create({ data: auditData("admin", String(req.session.adminId), "AI_SUGGESTION_CREATED", "booking", booking.id, { provider: suggestion.provider }) });
    res.json({ id: saved.id, ...suggestion });
  }));
  admin.post("/ai/:id/review", safeRoute(async (req, res) => {
    const { decision } = z.object({ decision: z.enum(["ACKNOWLEDGED", "DISMISSED"]) }).strict().parse(req.body);
    const saved = await prisma.aIInteraction.update({ where: { id: req.params.id }, data: { reviewedAt: new Date(), reviewedBy: `${req.session.adminId}:${decision}` }, select: { id: true, entityType: true, entityId: true } });
    await prisma.auditEvent.create({ data: auditData("admin", String(req.session.adminId), `AI_SUGGESTION_${decision}`, saved.entityType, saved.entityId) });
    res.sendStatus(204);
  }));
}
