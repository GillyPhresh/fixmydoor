import { upcoming } from "../shared/upcoming";
import { recordGuestMarketingOptIn, registerOutreach } from "./outreach";
import { visitProblem, inMontreal } from "../shared/visit-policy";
import {queueClient} from "./client-alerts";
import {assignOpen,defaultStaff,nearbyOwnerArea,ownerSlotProblem} from "./montreal";
import {registerDesk,bookingOffer} from "./service-desk";
import {billingAdmin,billingWebhook} from "./memberships";
import {registerCommand} from "./command";
import {registerFactor,secondFactor} from "./executive-security";
import { regionalPages,cityPages } from "../shared/service-guide";
import {registerEarnings} from "./earnings";
import {registerOperations} from "./operations";
import {queueMail,live,retryClientEmail,alertManagers,handleNotice,registerAlerts,managementPush} from "./booking-alerts";
import { photoRouter } from "./photo";
import { inbox } from "./inbox";
import { mailActivity } from "./mail-activity";
import { createHash as managementHash } from "node:crypto";
import { bookingCategory, cityKey, provinces, validFsa } from "../shared/regions";
import { regionInput, regionalTechnicians } from "./regions";
import {registerOpportunities} from "./opportunities";
import "./env";
import express, { type Response } from "express";
import session from "express-session";
import { createServer } from "http";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { randomBytes, randomUUID } from "crypto";
import { registerCompliance } from "./compliance";
import { registerRecruitment } from "./recruitment";
import { registerCommercial } from "./commercial";
import { registerSandboxWebhook } from "./payment-sandbox";
import { registerStripeTestWebhook } from "./stripe-test-webhook";
import { AttachmentError, saveWithAttachments, registerAttachmentRoutes, startAttachmentCleanup } from "./attachments";
import { createBackupWindow, scheduleStagingBackupDrill, stagingBackupDrillEnabled } from "./backup-window";
import compression from "compression";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import { UnavailableAppointment, getClientIdForContact, parseStatusHistory, saveBooking, saveManualBooking, serializeStatusHistory, toBooking, validateBooking, validateBookingStatus, normalizeCall, callProblem, validateManualBooking } from "./bookings";
import { listAdminReviews, listReviews, saveAdminReview, saveReview, validateReview, validateReviewStatus } from "./reviews";
import { createContentItem, listAdminContent, listPublicContent, updateContentItem, validateContentItem } from "./content";
import { prisma } from "./prisma";
import { assessmentInvoice, stripePaid } from "./remote-consultation";
import { findAdminByUsername, managers, verifyPassword, hashPassword } from "./auth";
import { emailService, getPublicBaseUrl } from "./email";
import { parseCadAmount, registerStripeAdminRoutes, registerStripeWebhook } from "./stripe-payments";
import type { Booking, BookingStatusHistoryEntry, BookingUpdateRequest } from "@shared/types";
import { GOOGLE_REVIEW_URL } from "@shared/google-reviews";
import { reviewFeed } from "./google-reviews";
import { formatBookingDisplayId } from "@shared/booking-code";
import { serviceCatalog } from "@shared/services";
import { ghanaBranchSeoPage, normalizeSeoPath, resolveSeoPage, seoRouteAliases, serviceSeoPages, sitemapRoutes } from "@shared/seo";
import { assertStagingConfiguration, isStagingMode, markHtmlNoIndex, stagingAccessMiddleware, stagingRobotsTxt } from "./staging";
import { runStartupMigrations } from "./startup";
import { registerPortal } from "./portal";
import { expireTechnicianOffers } from "./dispatch";

declare module "express-session" {
  interface SessionData {
    adminId?: string;
    managerStamp?: string;
    uploadOwner?: string;
    portalAccountId?: string;
    portalCredentialVersion?: number;
    portalKind?: "CUSTOMER" | "TECHNICIAN" | "ORGANIZATION";
  }
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const defaultUploadDir =
  process.env.NODE_ENV === "production" && process.platform !== "win32"
    ? "/data/uploads"
    : path.resolve(process.cwd(), "uploads");
const uploadDir = process.env.UPLOAD_DIR || defaultUploadDir;
const PUBLIC_SITE_URL_TOKEN = "__PUBLIC_SITE_URL__";
const PUBLIC_IMAGE_URL_TOKEN = "__PUBLIC_IMAGE_URL__";
type SiteEventPayload = {
  type: "advert" | "review" | "notification";
  title: string;
  message: string;
  frTitle?: string;
  frMessage?: string;
  url?: string;
};
const siteEventClients = new Set<Response>();
const mediaTypes: Record<string, { extension: string; kind: "image" | "video" | "document" }> = {
  "image/png": { extension: "png", kind: "image" },
  "image/jpeg": { extension: "jpg", kind: "image" },
  "image/jpg": { extension: "jpg", kind: "image" },
  "image/webp": { extension: "webp", kind: "image" },
  "video/mp4": { extension: "mp4", kind: "video" },
  "video/webm": { extension: "webm", kind: "video" },
  "video/ogg": { extension: "ogg", kind: "video" },
  "application/pdf": { extension: "pdf", kind: "document" },
  "application/msword": { extension: "doc", kind: "document" },
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": { extension: "docx", kind: "document" },
};
const ADMIN_SESSION_MAX_AGE_MS = 8 * 60 * 60 * 1000;
const ADMIN_SENSITIVE_PATH_PATTERN = /^\/(?:admin(?:\/|$)|portal(?:\/|$)|api\/portal(?:\/|$)|api\/admin(?:\/|$)|api\/auth(?:\/|$)|api\/bookings(?:\/|$))/i;

function isStrongAdminPassword(password: string) {
  return (
    password.length >= 12 &&
    /[a-z]/.test(password) &&
    /[A-Z]/.test(password) &&
    /\d/.test(password) &&
    /[^A-Za-z0-9]/.test(password)
  );
}

function broadcastSiteEvent(event: SiteEventPayload) {
  const payload = JSON.stringify({
    ...event,
    id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
    sentAt: new Date().toISOString(),
  });

  siteEventClients.forEach((client) => {
    client.write(`event: site-update\ndata: ${payload}\n\n`);
  });
}

function announceAdvertUpdate(item: { category: string; active: boolean; title: string; description?: string | null }) {
  if (item.category !== "advert" || !item.active) return;

  const clean = (value: string | null | undefined, maxLength: number) =>
    (value || "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, maxLength);
  const title = clean(item.title, 120);
  if (!title) return;
  const description = clean(item.description, 180);
  const destination = "/#fixmydoor-promotion";
  broadcastSiteEvent({
    type: "advert",
    title: "A new FixMyDoor offer is live",
    message: description ? `${title} · ${description}` : title,
    frTitle: "Une nouvelle offre FixMyDoor est en ligne",
    frMessage: `Découvrez l’offre : ${title}${description ? ` · ${description}` : ""}`,
    url: destination,
  });

  const managerCopy = clean(`New FixMyDoor offer: ${title}${description ? ` · ${description}` : ""}`, 180);
  const managerFrench = clean(`Nouvelle offre FixMyDoor : ${title}${description ? ` · ${description}` : ""}`, 180);
  void managementPush({ title: managerCopy, fr: managerFrench, url: "/admin?tab=content" })
    .catch(() => console.warn("Promotion management alert deferred"));
}

function saveDataUrlMedia(dataUrl: unknown, options: { allowVideo: boolean; allowDocument?: boolean; maxBytes: number }) {
  if (typeof dataUrl !== "string") {
    throw new Error("Missing media data");
  }

  const match = dataUrl.match(/^data:([^;]+);base64,([a-z0-9+/=\s]+)$/i);
  if (!match) {
    throw new Error("Invalid media data");
  }

  const mimeType = match[1].toLowerCase();
  const mediaType = mediaTypes[mimeType];
  if (
    !mediaType ||
    (!options.allowVideo && mediaType.kind === "video") ||
    (!options.allowDocument && mediaType.kind === "document")
  ) {
    throw new Error("Unsupported media type");
  }

  const buffer = Buffer.from(match[2].replace(/\s/g, ""), "base64");
  if (buffer.byteLength <= 0 || buffer.byteLength > options.maxBytes) {
    throw new Error("Media file is too large");
  }

  const publicDir = path.join(uploadDir, "published");
  fs.mkdirSync(publicDir, { recursive: true });
  const fileName = `${Date.now()}-${randomUUID()}.${mediaType.extension}`;
  fs.writeFileSync(path.join(publicDir, fileName), buffer, { flag: "wx" });

  return {
    url: `/uploads/${fileName}`,
    kind: mediaType.kind,
    mimeType,
  };
}

function escapeHtml(value: unknown) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const TWO_HOURS_MS = 2 * 60 * 60 * 1000;
function isInternationalBooking(booking: Booking) {
  const country = (booking.country || "").trim().toLowerCase();
  const scope = (booking.requestScope || "").trim().toLowerCase();
  return Boolean(
    scope.includes("international") ||
    (country && !["canada", "ca", "can"].includes(country))
  );
}

function getDateKey(value: string | Date) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "";
  }

  return date.toISOString().slice(0, 10);
}

function isBookingInDateRange(booking: Booking, days: number) {
  const now = new Date();
  const todayKey = getDateKey(now);
  const startTime = new Date(`${todayKey}T00:00:00.000Z`).getTime();
  const endTime = startTime + days * 24 * 60 * 60 * 1000;
  const preferredTime = booking.preferredDate ? new Date(`${booking.preferredDate}T12:00:00.000Z`).getTime() : NaN;
  const createdTime = new Date(booking.createdAt).getTime();

  return (
    (!Number.isNaN(preferredTime) && preferredTime >= startTime && preferredTime < endTime) ||
    (!Number.isNaN(createdTime) && createdTime >= startTime && createdTime < endTime)
  );
}

function getBookingReminderTime(booking: Pick<Booking, "reminderAt">) {
  const reminderAt = booking.reminderAt?.trim();
  if (!reminderAt) {
    return Number.NaN;
  }

  const reminderTime = Date.parse(reminderAt);
  return Number.isFinite(reminderTime) ? reminderTime : Number.NaN;
}

function getDateTimeMs(value?: string | null) {
  const text = value?.trim();
  if (!text) {
    return Number.NaN;
  }

  const parsedTime = Date.parse(text);
  return Number.isFinite(parsedTime) ? parsedTime : Number.NaN;
}

function getTwoHourAppointmentReminderAt(appointmentTime?: string | null) {
  const appointmentMs = getDateTimeMs(appointmentTime);
  if (!Number.isFinite(appointmentMs)) {
    return "";
  }

  return new Date(Math.max(Date.now(), appointmentMs - TWO_HOURS_MS)).toISOString();
}

function isTwoHourAppointmentReminder(booking: Pick<Booking, "appointmentTime" | "reminderAt">) {
  const appointmentMs = getDateTimeMs(booking.appointmentTime);
  const reminderMs = getBookingReminderTime(booking);

  return (
    Number.isFinite(appointmentMs) &&
    Number.isFinite(reminderMs) &&
    Math.abs(reminderMs - (appointmentMs - TWO_HOURS_MS)) <= 90_000
  );
}

function buildDefaultAppointmentReminderNote(booking: Pick<Booking, "repairType">) {
  return `About 2 hours left to go and do the ${booking.repairType || "job"}. Check the customer details, route, tools, and parts before leaving.`;
}

function buildAdminReminderMessage(booking: Pick<Booking, "appointmentTime" | "reminderAt" | "reminderNote" | "repairType">, displayId: string) {
  const reminderText = booking.reminderNote?.trim() || (
    isTwoHourAppointmentReminder(booking)
      ? buildDefaultAppointmentReminderNote(booking)
      : "Follow up with this customer request."
  );

  if (isTwoHourAppointmentReminder(booking)) {
    return `${displayId} - ${reminderText}${booking.appointmentTime ? ` Appointment: ${booking.appointmentTime}.` : ""}`;
  }

  return `${displayId} - ${reminderText}`;
}

function matchesWorkflowFilter(booking: Booking, workflow: string) {
  switch (workflow) {
    case "TODAY":
      return isBookingInDateRange(booking, 1);
    case "THIS_WEEK":
      return isBookingInDateRange(booking, 7);
    case "INTERNATIONAL":
      return isInternationalBooking(booking);
    case "URGENT":
      return /urgent|same-day|emergency/i.test(booking.urgency || "");
    case "NEEDS_QUOTE":
      return !booking.quoteAmount;
    case "QUOTED":
      return Boolean(booking.quoteAmount);
    case "SCHEDULED":
      return Boolean(booking.appointmentTime);
    case "REMINDERS":
      return upcoming(booking);
    case "PAYMENT_PENDING":
      return Boolean(booking.quoteAmount) && !/^\s*paid\s*$/i.test(booking.paymentStatus || "");
    default:
      return true;
  }
}

async function sendBookingEmailsWithStatus(booking: Booking) {
  const results = await Promise.allSettled([
    emailService.sendBookingConfirmation(booking),
    emailService.sendAdminNotification(booking),
  ]);
  const [customerResult, adminResult] = results;
  const customerEmailSent = customerResult.status === "fulfilled" && customerResult.value === true;
  const adminEmailSent = adminResult.status === "fulfilled" && adminResult.value === true;

  if(!customerEmailSent)await retryClientEmail(booking.id).catch(()=>console.warn("Customer email retry unavailable"));
  if (!customerEmailSent || !adminEmailSent) {
    console.error("Booking saved, but one or more emails failed.", {
      bookingId: booking.id,
      customerEmailSent,
      adminEmailSent,
    });
  }

  return {
    queued: false,
    customer: customerEmailSent,
    admin: adminEmailSent,
  };
}

function emailStatusTimeout(ms: number) {
  return new Promise<{ queued: true; customer?: boolean; admin?: boolean }>((resolve) => {
    setTimeout(() => resolve({ queued: true }), ms);
  });
}

async function executeSchemaStatement(sql: string) {
  try {
    await prisma.$executeRawUnsafe(sql);
  } catch (error: any) {
    const message = String(error?.message || error);
    if (!/duplicate column name|already exists/i.test(message)) {
      throw error;
    }
  }
}

async function ensureDatabaseCompatibility() {
  const statements = [
    `CREATE TABLE IF NOT EXISTS "Booking" (
      "id" TEXT NOT NULL PRIMARY KEY,
      "clientId" TEXT,
      "name" TEXT NOT NULL,
      "phone" TEXT NOT NULL,
      "email" TEXT NOT NULL DEFAULT '',
      "address" TEXT NOT NULL,
      "city" TEXT,
      "country" TEXT,
      "timeZone" TEXT,
      "preferredContactMethod" TEXT,
      "urgency" TEXT,
      "requestScope" TEXT,
      "currency" TEXT,
      "repairType" TEXT NOT NULL,
      "preferredDate" TEXT,
      "message" TEXT,
      "status" TEXT NOT NULL DEFAULT 'PENDING',
      "customerToken" TEXT,
      "photos" TEXT,
      "dimensions" TEXT,
      "quantity" TEXT,
      "material" TEXT,
      "color" TEXT,
      "swingDirection" TEXT,
      "deliveryNeeded" TEXT,
      "installationNeeded" TEXT,
      "budget" TEXT,
      "customerConsent" BOOLEAN NOT NULL DEFAULT 0,
      "appointmentTime" TEXT,
      "quoteAmount" TEXT,
      "quoteNotes" TEXT,
      "invoiceStatus" TEXT,
      "paymentStatus" TEXT,
      "staffAssigned" TEXT,
      "adminNotes" TEXT,
      "reminderAt" TEXT,
      "reminderWindow" TEXT,
      "reminderNote" TEXT,
      "reminderSentAt" TEXT,
      "statusHistory" TEXT,
      "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`,
    `ALTER TABLE "Booking" ADD COLUMN "email" TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE "Booking" ADD COLUMN "clientId" TEXT`,
    `ALTER TABLE "Booking" ADD COLUMN "status" TEXT NOT NULL DEFAULT 'PENDING'`,
    `ALTER TABLE "Booking" ADD COLUMN "updatedAt" DATETIME NOT NULL DEFAULT '1970-01-01 00:00:00'`,
    `ALTER TABLE "Booking" ADD COLUMN "customerToken" TEXT`,
    `ALTER TABLE "Booking" ADD COLUMN "photos" TEXT`,
    `ALTER TABLE "Booking" ADD COLUMN "dimensions" TEXT`,
    `ALTER TABLE "Booking" ADD COLUMN "quantity" TEXT`,
    `ALTER TABLE "Booking" ADD COLUMN "material" TEXT`,
    `ALTER TABLE "Booking" ADD COLUMN "color" TEXT`,
    `ALTER TABLE "Booking" ADD COLUMN "swingDirection" TEXT`,
    `ALTER TABLE "Booking" ADD COLUMN "deliveryNeeded" TEXT`,
    `ALTER TABLE "Booking" ADD COLUMN "installationNeeded" TEXT`,
    `ALTER TABLE "Booking" ADD COLUMN "budget" TEXT`,
    `ALTER TABLE "Booking" ADD COLUMN "customerConsent" BOOLEAN NOT NULL DEFAULT 0`,
    `ALTER TABLE "Booking" ADD COLUMN "appointmentTime" TEXT`,
    `ALTER TABLE "Booking" ADD COLUMN "quoteAmount" TEXT`,
    `ALTER TABLE "Booking" ADD COLUMN "quoteNotes" TEXT`,
    `ALTER TABLE "Booking" ADD COLUMN "invoiceStatus" TEXT`,
    `ALTER TABLE "Booking" ADD COLUMN "paymentStatus" TEXT`,
    `ALTER TABLE "Booking" ADD COLUMN "staffAssigned" TEXT`,
    `ALTER TABLE "Booking" ADD COLUMN "adminNotes" TEXT`,
    `ALTER TABLE "Booking" ADD COLUMN "reminderAt" TEXT`,
    `ALTER TABLE "Booking" ADD COLUMN "reminderWindow" TEXT`,
    `ALTER TABLE "Booking" ADD COLUMN "reminderNote" TEXT`,
    `ALTER TABLE "Booking" ADD COLUMN "reminderSentAt" TEXT`,
    `ALTER TABLE "Booking" ADD COLUMN "emailOptOut" BOOLEAN NOT NULL DEFAULT 0`,
    `ALTER TABLE "Booking" ADD COLUMN "statusHistory" TEXT`,
    `ALTER TABLE "Booking" ADD COLUMN "city" TEXT`,
    `ALTER TABLE "Booking" ADD COLUMN "country" TEXT`,
    `ALTER TABLE "Booking" ADD COLUMN "timeZone" TEXT`,
    `ALTER TABLE "Booking" ADD COLUMN "preferredContactMethod" TEXT`,
    `ALTER TABLE "Booking" ADD COLUMN "urgency" TEXT`,
    `ALTER TABLE "Booking" ADD COLUMN "requestScope" TEXT`,
    `ALTER TABLE "Booking" ADD COLUMN "currency" TEXT`,
    `CREATE TABLE IF NOT EXISTS "Admin" (
      "id" TEXT NOT NULL PRIMARY KEY,
      "username" TEXT NOT NULL,
      "password" TEXT NOT NULL,
      "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`,
    `CREATE TABLE IF NOT EXISTS "Session" (
      "sid" TEXT NOT NULL PRIMARY KEY,
      "data" TEXT NOT NULL,
      "expiresAt" DATETIME NOT NULL,
      "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`,
    `ALTER TABLE "Session" ADD COLUMN "createdAt" DATETIME NOT NULL DEFAULT '1970-01-01 00:00:00'`,
    `ALTER TABLE "Session" ADD COLUMN "updatedAt" DATETIME NOT NULL DEFAULT '1970-01-01 00:00:00'`,
    `CREATE TABLE IF NOT EXISTS "Review" (
      "id" TEXT NOT NULL PRIMARY KEY,
      "name" TEXT NOT NULL,
      "location" TEXT,
      "rating" INTEGER NOT NULL DEFAULT 5,
      "quote" TEXT NOT NULL,
      "status" TEXT NOT NULL DEFAULT 'APPROVED',
      "adminNotes" TEXT,
      "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`,
    `ALTER TABLE "Review" ADD COLUMN "status" TEXT NOT NULL DEFAULT 'APPROVED'`,
    `ALTER TABLE "Review" ADD COLUMN "adminNotes" TEXT`,
    `CREATE TABLE IF NOT EXISTS "ContentItem" (
      "id" TEXT NOT NULL PRIMARY KEY,
      "category" TEXT NOT NULL,
      "title" TEXT NOT NULL,
      "description" TEXT,
      "tag" TEXT,
      "image" TEXT,
      "accentImage" TEXT,
      "items" TEXT,
      "bookingValue" TEXT,
      "sortOrder" INTEGER NOT NULL DEFAULT 0,
      "active" BOOLEAN NOT NULL DEFAULT 1,
      "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`,
    `CREATE TABLE IF NOT EXISTS "SmsDraft" (
      "id" TEXT NOT NULL PRIMARY KEY,
      "clientId" TEXT,
      "bookingId" TEXT,
      "clientName" TEXT NOT NULL,
      "phone" TEXT NOT NULL,
      "message" TEXT NOT NULL,
      "status" TEXT NOT NULL DEFAULT 'PENDING',
      "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "sentAt" DATETIME
    )`,
    `CREATE TABLE IF NOT EXISTS "StripePaymentRequest" (
      "id" TEXT NOT NULL PRIMARY KEY,
      "bookingId" TEXT NOT NULL,
      "amountCents" INTEGER NOT NULL,
      "currency" TEXT NOT NULL DEFAULT 'CAD',
      "purpose" TEXT NOT NULL,
      "description" TEXT NOT NULL,
      "status" TEXT NOT NULL DEFAULT 'CREATING',
      "activeSlot" TEXT,
      "stripeSessionId" TEXT,
      "checkoutUrl" TEXT,
      "expiresAt" DATETIME,
      "emailSentAt" DATETIME,
      "confirmationEmailAt" DATETIME,
      "paidAt" DATETIME,
      "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`,
    `CREATE TABLE IF NOT EXISTS "StripeWebhookEvent" (
      "id" TEXT NOT NULL PRIMARY KEY,
      "eventType" TEXT NOT NULL,
      "receivedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`,
    `ALTER TABLE "ContentItem" ADD COLUMN "updatedAt" DATETIME NOT NULL DEFAULT '1970-01-01 00:00:00'`,
    `CREATE UNIQUE INDEX IF NOT EXISTS "Admin_username_key" ON "Admin"("username")`,
    `CREATE UNIQUE INDEX IF NOT EXISTS "Booking_customerToken_key" ON "Booking"("customerToken")`,
    `CREATE INDEX IF NOT EXISTS "Booking_status_idx" ON "Booking"("status")`,
    `CREATE INDEX IF NOT EXISTS "Booking_createdAt_idx" ON "Booking"("createdAt")`,
    `CREATE INDEX IF NOT EXISTS "Booking_name_idx" ON "Booking"("name")`,
    `CREATE INDEX IF NOT EXISTS "Booking_email_idx" ON "Booking"("email")`,
    `CREATE INDEX IF NOT EXISTS "Booking_phone_idx" ON "Booking"("phone")`,
    `CREATE INDEX IF NOT EXISTS "Booking_clientId_idx" ON "Booking"("clientId")`,
    `CREATE INDEX IF NOT EXISTS "Booking_customerToken_idx" ON "Booking"("customerToken")`,
    `CREATE INDEX IF NOT EXISTS "Booking_reminderAt_idx" ON "Booking"("reminderAt")`,
    `CREATE INDEX IF NOT EXISTS "Booking_country_idx" ON "Booking"("country")`,
    `CREATE INDEX IF NOT EXISTS "Booking_urgency_idx" ON "Booking"("urgency")`,
    `CREATE INDEX IF NOT EXISTS "Booking_invoiceStatus_idx" ON "Booking"("invoiceStatus")`,
    `CREATE INDEX IF NOT EXISTS "Booking_paymentStatus_idx" ON "Booking"("paymentStatus")`,
    `CREATE INDEX IF NOT EXISTS "Session_expiresAt_idx" ON "Session"("expiresAt")`,
    `CREATE INDEX IF NOT EXISTS "Review_createdAt_idx" ON "Review"("createdAt")`,
    `CREATE INDEX IF NOT EXISTS "Review_rating_idx" ON "Review"("rating")`,
    `CREATE INDEX IF NOT EXISTS "Review_status_idx" ON "Review"("status")`,
    `CREATE INDEX IF NOT EXISTS "ContentItem_category_idx" ON "ContentItem"("category")`,
    `CREATE INDEX IF NOT EXISTS "ContentItem_active_idx" ON "ContentItem"("active")`,
    `CREATE INDEX IF NOT EXISTS "ContentItem_sortOrder_idx" ON "ContentItem"("sortOrder")`,
    `CREATE INDEX IF NOT EXISTS "SmsDraft_status_idx" ON "SmsDraft"("status")`,
    `CREATE INDEX IF NOT EXISTS "SmsDraft_createdAt_idx" ON "SmsDraft"("createdAt")`,
    `CREATE INDEX IF NOT EXISTS "SmsDraft_clientId_idx" ON "SmsDraft"("clientId")`,
    `CREATE INDEX IF NOT EXISTS "SmsDraft_bookingId_idx" ON "SmsDraft"("bookingId")`,
    `CREATE UNIQUE INDEX IF NOT EXISTS "StripePaymentRequest_activeSlot_key" ON "StripePaymentRequest"("activeSlot")`,
    `CREATE UNIQUE INDEX IF NOT EXISTS "StripePaymentRequest_stripeSessionId_key" ON "StripePaymentRequest"("stripeSessionId")`,
    `CREATE INDEX IF NOT EXISTS "StripePaymentRequest_bookingId_createdAt_idx" ON "StripePaymentRequest"("bookingId", "createdAt")`,
    `CREATE INDEX IF NOT EXISTS "StripePaymentRequest_bookingId_status_idx" ON "StripePaymentRequest"("bookingId", "status")`,
    `CREATE INDEX IF NOT EXISTS "StripeWebhookEvent_receivedAt_idx" ON "StripeWebhookEvent"("receivedAt")`,
  ];

  for (const statement of statements) {
    await executeSchemaStatement(statement);
  }
}

class PrismaSessionStore extends session.Store {
  get(sid: string, callback: (err: any, session?: session.SessionData | null) => void) {
    prisma.session.findUnique({ where: { sid } })
      .then(async (record) => {
        if (!record) {
          callback(null, null);
          return;
        }

        if (record.expiresAt <= new Date()) {
          await prisma.session.delete({ where: { sid } }).catch(() => undefined);
          callback(null, null);
          return;
        }

        callback(null, JSON.parse(record.data));
      })
      .catch((error) => callback(error));
  }

  set(sid: string, sessionData: session.SessionData, callback?: (err?: any) => void) {
    const expiresAt = sessionData.cookie?.expires
      ? new Date(sessionData.cookie.expires)
      : new Date(Date.now() + 24 * 60 * 60 * 1000);

    prisma.session.upsert({
      where: { sid },
      create: { sid, data: JSON.stringify(sessionData), expiresAt },
      update: { data: JSON.stringify(sessionData), expiresAt },
    })
      .then(() => callback?.())
      .catch((error) => callback?.(error));
  }

  destroy(sid: string, callback?: (err?: any) => void) {
    prisma.session.deleteMany({ where: { sid } })
      .then(() => callback?.())
      .catch((error) => callback?.(error));
  }

  touch(sid: string, sessionData: session.SessionData, callback?: (err?: any) => void) {
    const expiresAt = sessionData.cookie?.expires
      ? new Date(sessionData.cookie.expires)
      : new Date(Date.now() + 24 * 60 * 60 * 1000);

    prisma.session.updateMany({ where: { sid }, data: { expiresAt } })
      .then(() => callback?.())
      .catch((error) => callback?.(error));
  }
}

function normalizeOrigin(value?: string) {
  if (!value) {
    return "";
  }

  try {
    const url = new URL(value);
    return url.origin;
  } catch {
    return "";
  }
}

function allowedOriginsForRequest(req: express.Request) {
  const host = req.get("host");
  const origins = new Set([
    normalizeOrigin(process.env.PUBLIC_SITE_URL),
    normalizeOrigin(process.env.ADMIN_URL),
    normalizeOrigin(process.env.VITE_PUBLIC_SITE_URL),
    "http://localhost:3000",
    "http://127.0.0.1:3000",
  ].filter(Boolean));

  if (host === "www.fixmydoor.ca" || host === "fixmydoor.ca") {
    origins.add("https://fixmydoor.ca");
    origins.add("https://www.fixmydoor.ca");
  }
  if (host) {
    origins.add(`${req.protocol}://${host}`);
  }

  return origins;
}

function getPublicImageUrl() {
  return `${getPublicBaseUrl()}/og-fixmydoor-service.jpg`;
}

function isFrenchSeoRequest(pagePath = "/") {
  const queryIndex = pagePath.indexOf("?");
  if (queryIndex === -1) {
    return false;
  }

  try {
    const params = new URLSearchParams(pagePath.slice(queryIndex + 1));
    return (params.get("lang") || "").toLowerCase().startsWith("fr");
  } catch {
    return false;
  }
}

function appendFrenchQuery(url: string) {
  return `${url}${url.includes("?") ? "&" : "?"}lang=fr`;
}

function getLocalizedSeoPageValues(page: ReturnType<typeof resolveSeoPage>, isFrench: boolean) {
  return {
    title: isFrench && page.frenchTitle ? page.frenchTitle : page.title,
    description: isFrench && page.frenchDescription ? page.frenchDescription : page.description,
    keywords: isFrench && page.frenchKeywords ? page.frenchKeywords : page.keywords,
  };
}

function replacePublicUrlTokens(template: string) {
  return template
    .replaceAll(PUBLIC_SITE_URL_TOKEN, getPublicBaseUrl())
    .replaceAll(PUBLIC_IMAGE_URL_TOKEN, getPublicImageUrl());
}

function canonicalHostRedirectUrl(req: express.Request) {
  if (process.env.NODE_ENV !== "production") {
    return "";
  }

  let publicUrl: URL;
  try {
    publicUrl = new URL(getPublicBaseUrl());
  } catch {
    return "";
  }

  const canonicalHost = publicUrl.hostname.toLowerCase();
  if (!canonicalHost.startsWith("www.")) {
    return "";
  }

  const requestHost = (req.get("host") || "").split(":")[0].toLowerCase();
  const apexHost = canonicalHost.replace(/^www\./, "");
  if (requestHost !== apexHost) {
    return "";
  }

  return `${publicUrl.protocol}//${publicUrl.host}${req.originalUrl}`;
}

function replaceMetaContent(html: string, selector: "name" | "property", key: string, content: string) {
  const escapedKey = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const expression = new RegExp(`<meta ${selector}="${escapedKey}" content="[^"]*" \\/>`);
  const replacement = `<meta ${selector}="${key}" content="${escapeHtml(content)}" />`;
  return expression.test(html) ? html.replace(expression, replacement) : html.replace("</head>", `    ${replacement}\n  </head>`);
}

function renderPageStructuredData(pagePath: string) {
  const page = resolveSeoPage(pagePath);
  const isFrench = isFrenchSeoRequest(pagePath);
  const localizedPage = getLocalizedSeoPageValues(page, isFrench);
  const publicBaseUrl = getPublicBaseUrl();
  const canonicalBaseUrl = page.path === "/" ? `${publicBaseUrl}/` : `${publicBaseUrl}${page.path}`;
  const canonicalUrl = isFrench ? appendFrenchQuery(canonicalBaseUrl) : canonicalBaseUrl;
  const servicePage = serviceSeoPages[page.path];
  const region=[...regionalPages,...cityPages].find(r=>r.path===page.path);
  if(region) {
    const city=cityPages.find(c=>c.path===page.path);
    const province=regionalPages.find(r=>r.code===region.code)!;
    const label=(isFrench?province.frenchTitle:province.title).split(" | ")[0];
    const area={"@type":"AdministrativeArea",name:label,containedInPlace:{"@type":"Country",name:"Canada"}};
    const place=city?{"@type":"City",name:city.city,containedInPlace:area}:area;
    const crumbs=[["FixMyDoor", "/"],[isFrench?"Secteurs":"Service areas","/coverage"],[label,province.path],...(city?[[city.city,city.path]]:[])];
    const data={"@context":"https://schema.org","@type":"WebPage",url:canonicalUrl,name:localizedPage.title,description:localizedPage.description,inLanguage:isFrench?"fr-CA":"en-CA",about:place,
      breadcrumb:{"@type":"BreadcrumbList",itemListElement:crumbs.map(([name,path],i)=>({"@type":"ListItem",position:i+1,name,item:publicBaseUrl+path+(isFrench?"?lang=fr":"")}))},
      mainEntity:{"@type":"Service",serviceType:isFrench?"Réparation de portes, montage de meubles et entretien":"Door repair, furniture assembly and property maintenance",areaServed:place,provider:{"@type":"Organization",name:"FixMyDoor Services",url:publicBaseUrl}}};
    return '<script type="application/ld+json">'+JSON.stringify(data).replace(/</g,"\\u003c")+'</script>';
  }

  if (page.path === ghanaBranchSeoPage.path) {
    const structuredData = {
      "@context": "https://schema.org",
      "@graph": [
        {
          "@type": "LocalBusiness",
          "@id": `${canonicalUrl}#ghana-branch`,
          "name": "FixMyDoor Services Ghana",
          "url": canonicalUrl,
          "logo": `${publicBaseUrl}/fixmydoor-official-logo.png?v=20261211`,
          "image": getPublicImageUrl(),
          "description": localizedPage.description,
          "telephone": "+233559004048",
          "email": "booking@fixmydoor.ca",
          "address": {
            "@type": "PostalAddress",
            "addressLocality": "Kumasi",
            "addressCountry": "GH",
          },
          "areaServed": [
            { "@type": "City", "name": "Kumasi" },
            { "@type": "AdministrativeArea", "name": "Ashanti Region" },
            { "@type": "Country", "name": "Ghana" },
          ],
          "branchOf": {
            "@type": "LocalBusiness",
            "name": "FixMyDoor Services",
            "url": publicBaseUrl,
          },
          "employee": {
            "@type": "Person",
            "name": "Emmanuella Asare Konadu",
            "jobTitle": "Managing Director",
            "image": `${publicBaseUrl}/ghana-manager-emmanuella-asare-konadu.jpg`,
          },
          "knowsAbout": [
            "door wholesale Ghana",
            "door retail Ghana",
            "door installation Kumasi",
            "furniture sales Kumasi",
            "furniture installation Ghana",
            "door repairs Ghana",
            "furniture repairs Ghana",
          ],
          "priceRange": "$$",
        },
        {
          "@type": "BreadcrumbList",
          "@id": `${canonicalUrl}#breadcrumb`,
          "itemListElement": [
            {
              "@type": "ListItem",
              "position": 1,
              "name": "Home",
              "item": `${publicBaseUrl}/`,
            },
            {
              "@type": "ListItem",
              "position": 2,
              "name": "Ghana Branch",
              "item": canonicalUrl,
            },
          ],
        },
      ],
    };

    return `    <script type="application/ld+json">${JSON.stringify(structuredData).replace(/</g, "\\u003c")}</script>`;
  }

  if (!servicePage) {
    return "";
  }

  const structuredData = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "LocalBusiness",
        "@id": `${publicBaseUrl}/#business`,
        "name": "FixMyDoor Services",
        "url": publicBaseUrl,
        "logo": `${publicBaseUrl}/fixmydoor-official-logo.png?v=20261211`,
        "image": getPublicImageUrl(),
        "description": "FixMyDoor Services provides door repair and installation, furniture assembly and property maintenance across all 10 Canadian provinces and 3 territories.",
        "telephone": "+14383471823",
        "email": "booking@fixmydoor.ca",
        "address": {
          "@type": "PostalAddress",
          "streetAddress": "10158 Rue Berri",
          "addressLocality": "Montreal",
          "addressRegion": "QC",
          "postalCode": "H3L 2G6",
          "addressCountry": "CA",
        },
        "areaServed": {"@type":"Country","name":"Canada"},
        "openingHours": "Mo-Su 00:00-23:59",
        "geo": {
          "@type": "GeoCoordinates",
          "latitude": 45.5519558764642,
          "longitude": -73.6607124389078,
        },
        "hasMap": "https://www.google.com/maps/search/?api=1&query=10158%20Rue%20Berri%2C%20Montreal%2C%20QC%20H3L%202G6%2C%20Canada",
        "contactPoint": [
          {
            "@type": "ContactPoint",
            "telephone": "+14383471823",
            "contactType": "customer service",
            "areaServed": ["CA", "Worldwide"],
            "availableLanguage": ["English", "French"],
          },
        ],
        "knowsAbout": [
          "door repair Canada",
          "serrurier Canada",
          "locksmith Canada",
          "lock rekeying Canada",
          "door hardware replacement",
          "furniture repair Canada",
          "entry door installation Canada",
        ],
        "openingHoursSpecification": [
          {
            "@type": "OpeningHoursSpecification",
            "dayOfWeek": ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"],
            "opens": "00:00",
            "closes": "23:59",
          },
        ],
        "priceRange": "$$",
        "sameAs": [
          "https://www.facebook.com/share/1Mc9zS8fXa/?mibextid=wwXIfr",
          "https://www.instagram.com/fixmydoor_services?igsh=MWpqdXVmZDI2a3dyYw%3D%3D&utm_source=fixmydoor.ca&utm_medium=social_link&utm_campaign=montreal_quebec_canada",
          "https://x.com/fixmydoor?s=11",
          "https://www.yellowpages.ca/bus/Quebec/Montreal/FixMyDoor-Services/105313756.html",
        ],
      },
      {
        "@type": "Service",
        "@id": `${canonicalUrl}#service`,
        "name": servicePage.structuredServiceName,
        "description": localizedPage.description,
        "inLanguage": isFrench ? "fr-CA" : "en-CA",
        "provider": {
          "@id": `${publicBaseUrl}/#business`,
        },
        "areaServed": { "@type": "Country", "name": "Canada" },
        "serviceType": servicePage.structuredServiceName,
        "url": canonicalUrl,
      },
      {
        "@type": "FAQPage",
        "@id": `${canonicalUrl}#faq`,
        "mainEntity": buildServiceFaqs(servicePage).map((item) => ({
          "@type": "Question",
          "name": item.question,
          "acceptedAnswer": {
            "@type": "Answer",
            "text": item.answer,
          },
        })),
      },
      {
        "@type": "BreadcrumbList",
        "@id": `${canonicalUrl}#breadcrumb`,
        "itemListElement": [
          {
            "@type": "ListItem",
            "position": 1,
            "name": "Home",
            "item": `${publicBaseUrl}/`,
          },
          {
            "@type": "ListItem",
            "position": 2,
            "name": servicePage.eyebrow,
            "item": canonicalUrl,
          },
        ],
      },
    ],
  };

  return `    <script type="application/ld+json">${JSON.stringify(structuredData).replace(/</g, "\\u003c")}</script>`;
}

function buildServiceFaqs(servicePage: (typeof serviceSeoPages)[string]) {
  const faqByPath: Record<string, Array<{ question: string; answer: string }>> = {
    "/door-repair": [
      {
        question: "How do I know if my door needs repair or replacement?",
        answer: "If the frame is still solid and the door panel is not badly damaged, many sticking, sagging, rubbing, or latch problems can be repaired. FixMyDoor Services reviews the photos and recommends the practical option.",
      },
      {
        question: "Do you repair both interior and exterior doors?",
        answer: "Yes. FixMyDoor Services helps with interior doors, entry doors, exterior doors, frames, hinges, handles, latches, and alignment issues across Canada.",
      },
      {
        question: "What should I send for a door repair request?",
        answer: "Send photos of the full door, the damaged area, the hinges, the latch, and the frame. Add your location and a short note explaining what happens when you open, close, or lock the door.",
      },
      {
        question: "Can a sagging or scraping door be fixed without replacing it?",
        answer: "Often yes. Hinge adjustment, strike plate work, frame review, or minor fitting can make a door close properly again without a full replacement.",
      },
    ],
    "/entry-door-installation": [
      {
        question: "What measurements are needed for entry door installation?",
        answer: "Send the current door width, height, frame opening, swing direction, and photos from inside and outside. If you are unsure, FixMyDoor Services will explain what needs to be measured before ordering.",
      },
      {
        question: "Can you help choose the right front door before buying?",
        answer: "Yes. FixMyDoor Services can review the opening, preferred style, hardware needs, finish, and installation plan so the door choice makes sense before money is spent.",
      },
      {
        question: "Do you handle hardware matching for a new entry door?",
        answer: "Yes. Handles, locks, hinges, cylinders, door closers, and finish choices can be reviewed so the new entry door works properly with the frame and daily use.",
      },
      {
        question: "Can an old front door be replaced with a different style?",
        answer: "Usually yes, but the frame, swing direction, size, and hardware must be checked first. That helps avoid ordering a door that looks good but does not fit correctly.",
      },
    ],
    "/furniture-repair": [
      {
        question: "What types of furniture can FixMyDoor Services repair?",
        answer: "Common requests include sofa frames, chairs, cabinets, drawers, desks, shelves, loose joints, damaged supports, cabinet hinges, and drawer slides.",
      },
      {
        question: "Should I repair furniture or replace it?",
        answer: "If the main structure is still useful, repair or stronger replacement hardware may be more practical than buying new furniture. Photos help confirm the best route.",
      },
      {
        question: "What should I send for a furniture repair request?",
        answer: "Send photos of the full item, the damaged part, any missing hardware, and the area where the part connects. Include measurements if a replacement part may be needed.",
      },
      {
        question: "Can you help with drawer slides and cabinet hinges?",
        answer: "Yes. FixMyDoor Services can help repair, replace, or source drawer slides, cabinet hinges, soft-close runners, handles, brackets, and other furniture hardware.",
      },
    ],
    "/door-hardware": [
      {
        question: "What hardware can FixMyDoor Services help source?",
        answer: "Requests can include locks, hinges, handles, cylinders, door closers, latch parts, strike plates, cabinet hinges, drawer slides, brackets, and furniture repair parts.",
      },
      {
        question: "How do I avoid buying the wrong lock, hinge, or handle?",
        answer: "Send clear photos, measurements, finish preference, door thickness if available, and the problem you need to solve. FixMyDoor Services reviews compatibility before suggesting next steps.",
      },
      {
        question: "Can you help with both door and furniture parts?",
        answer: "Yes. The sourcing support covers door equipment, door hardware, furniture hardware, cabinet parts, drawer parts, and practical replacement fittings.",
      },
      {
        question: "Do you support international hardware requests?",
        answer: "Yes. Customers outside Canada can send photos, quantity, city, country, time zone, preferred currency, and delivery questions for review.",
      },
    ],
  };

  return faqByPath[servicePage.path] || [
    {
      question: `What information should I send for ${servicePage.eyebrow.toLowerCase()}?`,
      answer: `Send clear photos, your city or country, measurements if available, and a short note about the issue. FixMyDoor Services reviews those details before recommending repair, installation, replacement, or sourcing.`,
    },
    {
      question: "Can FixMyDoor Services help across Canada and internationally?",
      answer: "Yes. The business operates across Canada, and can also review international product sourcing or repair guidance requests.",
    },
    {
      question: "Will I know the next step before work starts?",
      answer: "Yes. The goal is to explain the practical next step clearly before customers spend money on the wrong door, lock, hinge, furniture part, or hardware item.",
    },
  ];
}

function renderAlternateLinks(canonicalBaseUrl: string, pagePath = "/") {
  if (normalizeSeoPath(pagePath) === ghanaBranchSeoPage.path) {
    return [
      `    <link rel="alternate" hreflang="en-gh" href="${escapeHtml(canonicalBaseUrl)}" />`,
      `    <link rel="alternate" hreflang="en-ca" href="${escapeHtml(getPublicBaseUrl())}/" />`,
      `    <link rel="alternate" hreflang="x-default" href="${escapeHtml(canonicalBaseUrl)}" />`,
    ].join("\n");
  }

  return [
    `    <link rel="alternate" hreflang="en-ca" href="${escapeHtml(canonicalBaseUrl)}" />`,
    `    <link rel="alternate" hreflang="fr-ca" href="${escapeHtml(appendFrenchQuery(canonicalBaseUrl))}" />`,
    `    <link rel="alternate" hreflang="x-default" href="${escapeHtml(canonicalBaseUrl)}" />`,
  ].join("\n");
}

function renderServiceFallbackMain(pagePath: string) {
  const page = resolveSeoPage(pagePath);
  const region=[...regionalPages,...cityPages].find(r=>r.path===page.path);
  if(region||page.path==="/coverage"){
    const fr=isFrenchSeoRequest(pagePath);
    const copy=getLocalizedSeoPageValues(page,fr);
    const links=[...regionalPages,...cityPages.filter(c=>c.code===region?.code)].map(r=>'<a href="'+r.path+(fr?'?lang=fr':'')+'">'+escapeHtml((fr?r.frenchTitle:r.title).split(" | ")[0])+'</a>').join(" · ");
    return '<main data-seo-fallback="true"><h1>'+escapeHtml(copy.title)+'</h1><p>'+escapeHtml(copy.description)+'</p><p>'+links+'</p><a href="/contact">'+(fr?"Nous contacter":"Contact us")+'</a></main>';
  }
  const servicePage = serviceSeoPages[page.path];

  if (!servicePage) {
    return "";
  }

  const publicBaseUrl = getPublicBaseUrl();
  const canonicalUrl = servicePage.path === "/" ? `${publicBaseUrl}/` : `${publicBaseUrl}${servicePage.path}`;
  const faqs = buildServiceFaqs(servicePage);

  return `<main data-seo-fallback="true" style="font-family: Arial, sans-serif; max-width: 980px; margin: 0 auto; padding: 32px 18px; color: #2f241c;">
        <img src="/fixmydoor-official-logo.png?v=20261211" alt="FixMyDoor Services logo" style="width: 180px; height: auto;" />
        <p style="font-weight: 700; color: #b46532; text-transform: uppercase; letter-spacing: .08em;">${escapeHtml(servicePage.eyebrow)}</p>
        <h1>${escapeHtml(servicePage.title)}</h1>
        <p>${escapeHtml(servicePage.description)}</p>
        <h2>What this service covers</h2>
        <ul>${servicePage.bullets.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>
        <h2>How FixMyDoor Services handles the request</h2>
        <ol>
          <li>Send photos, measurements, location, and the best way to contact you.</li>
          <li>FixMyDoor Services reviews the details and confirms the practical next step.</li>
          <li>The request is handled as repair, installation, replacement planning, or hardware sourcing.</li>
        </ol>
        <h2>Frequently asked questions</h2>
        ${faqs.map((item) => `<h3>${escapeHtml(item.question)}</h3><p>${escapeHtml(item.answer)}</p>`).join("")}
        <h2>Service areas</h2>
        <p>FixMyDoor Services repairs and installs doors, assembles furniture and maintains homes and commercial properties across Canada.</p>
        <h2>Contact FixMyDoor Services</h2>
        <p>Phone: <a href="tel:+14383471823">+1 (438) 347-1823</a></p>
        <p>Email: <a href="mailto:booking@fixmydoor.ca">booking@fixmydoor.ca</a></p>
        <p>WhatsApp: <a href="https://wa.me/233242011305">+233 24 201 1305</a></p>
        <p>Canonical page: <a href="${escapeHtml(canonicalUrl)}">${escapeHtml(canonicalUrl)}</a></p>
      </main>`;
}

function renderServiceFallbackContent(pagePath: string) {
  const fallbackMain = renderServiceFallbackMain(pagePath);

  return fallbackMain ? `    <noscript>
      ${fallbackMain}
    </noscript>` : "";
}

function renderIndexHtmlForPath(template: string, pagePath = "/") {
  const page = resolveSeoPage(pagePath);
  const isFrench = isFrenchSeoRequest(pagePath);
  const localizedPage = getLocalizedSeoPageValues(page, isFrench);
  const publicBaseUrl = getPublicBaseUrl();
  const canonicalBaseUrl = page.path === "/" ? `${publicBaseUrl}/` : `${publicBaseUrl}${page.path}`;
  const canonicalUrl = isFrench ? appendFrenchQuery(canonicalBaseUrl) : canonicalBaseUrl;
  const structuredData = renderPageStructuredData(pagePath);
  const isAdminPath = normalizeSeoPath(pagePath).startsWith("/admin");

  let html = replacePublicUrlTokens(template)
    .replace(/<html lang="[^"]*">/, `<html lang="${isFrench ? "fr-CA" : "en-CA"}">`)
    .replace(/<title>.*?<\/title>/s, `<title>${escapeHtml(localizedPage.title)}</title>`)
    .replace(/<link rel="canonical" href="[^"]*" \/>/, `<link rel="canonical" href="${escapeHtml(canonicalUrl)}" />`);

  if (/^\/portal(?:\/|$)/.test(normalizeSeoPath(pagePath))) {
    html=html.replace('href="/manifest.json"','href="/portal-manifest.json"');
  }
  if (isAdminPath) {
    html = html
      .replace(/<link id="fixmydoor-manifest" rel="manifest" href="[^"]*" \/>/, '<link id="fixmydoor-manifest" rel="manifest" href="/admin-manifest.json" />')
      .replace(/<link id="fixmydoor-apple-touch-icon" rel="apple-touch-icon" href="[^"]*" \/>/, '<link id="fixmydoor-apple-touch-icon" rel="apple-touch-icon" href="/icons/fixmydoor-official-192.png" />')
      .replace(/<meta name="application-name" content="[^"]*" \/>/, '<meta name="application-name" content="FixMyDoor Admin Dashboard" />')
      .replace(/<meta name="apple-mobile-web-app-title" content="[^"]*" \/>/, '<meta name="apple-mobile-web-app-title" content="FixMyDoor Admin" />')
      .replace(/<meta name="theme-color" content="[^"]*" \/>/, '<meta name="theme-color" content="#2F241C" />')
      .replace(/<meta name="robots" content="[^"]*" \/>/, '<meta name="robots" content="noindex, nofollow" />');
  }

  html = html
    .replace(/    <link rel="alternate" hreflang="en-ca" href="[^"]*" \/>\n    <link rel="alternate" hreflang="fr-ca" href="[^"]*" \/>\n    <link rel="alternate" hreflang="x-default" href="[^"]*" \/>/, renderAlternateLinks(canonicalBaseUrl, page.path));

  html = replaceMetaContent(html, "name", "description", localizedPage.description);
  html = replaceMetaContent(html, "name", "keywords", localizedPage.keywords);
  html = replaceMetaContent(html, "name", "language", isFrench ? "French, English" : "English, French");
  html = replaceMetaContent(html, "property", "og:title", localizedPage.title);
  html = replaceMetaContent(html, "property", "og:description", localizedPage.description);
  html = replaceMetaContent(html, "property", "og:url", canonicalUrl);
  html = replaceMetaContent(html, "property", "og:image", getPublicImageUrl());
  html = replaceMetaContent(html, "property", "og:image:width", "1200");
  html = replaceMetaContent(html, "property", "og:image:height", "630");
  html = replaceMetaContent(html, "property", "og:image:alt", "FixMyDoor Services door and furniture repair work");
  html = replaceMetaContent(html, "name", "twitter:title", localizedPage.title);
  html = replaceMetaContent(html, "name", "twitter:description", localizedPage.description);
  html = replaceMetaContent(html, "name", "twitter:image", getPublicImageUrl());
  html = replaceMetaContent(html, "name", "twitter:image:alt", "FixMyDoor Services door and furniture repair work");

  const serviceRootFallback = renderServiceFallbackMain(pagePath);
  if (serviceRootFallback) {
    html = html.replace('<div id="root"></div>', `<div id="root">\n      ${serviceRootFallback}\n    </div>`);
  }

  const serviceFallbackContent = renderServiceFallbackContent(pagePath);
  if (serviceFallbackContent) {
    html = html.replace(/    <noscript>[\s\S]*?<\/noscript>/, serviceFallbackContent);
  }

  const rendered = structuredData ? html.replace("</head>", `${structuredData}\n  </head>`) : html;
  return isStagingMode ? markHtmlNoIndex(rendered) : rendered;
}

function renderRobotsTxt() {
  const stagingRules = stagingRobotsTxt();
  if (stagingRules) return stagingRules;

  return [
    "User-agent: *",
    "Disallow: /admin",
    "Disallow: /admin/",
    "Disallow: /admin/notify",
    "Disallow: /api/admin/",
    "Disallow: /api/bookings",
    "Disallow: /api/bookings/",
    "Allow: /",
    "Allow: /llms.txt",
    "Allow: /security.txt",
    "",
    `Sitemap: ${getPublicBaseUrl()}/sitemap.xml`,
    "",
  ].join("\n");
}

function renderLlmsTxt() {
  const publicBaseUrl = getPublicBaseUrl();

  return [
    "# FixMyDoor Services",
    "",
    "FixMyDoor Services helps customers across Canada with door repair, lock rekeying, entry door installation, furniture repair, furniture installation, door hardware, furniture hardware, and product sourcing.",
    "",
    `Primary website: ${publicBaseUrl}/`,
    `Booking form: ${publicBaseUrl}/#contact`,
    "Phone: +1 438 347 1823",
    "Email: booking@fixmydoor.ca",
    "Address: 10158 Rue Berri, Montreal, Quebec H3L 2G6, Canada",
    "",
    "Important pages:",
    `- Door repair across Canada: ${publicBaseUrl}/door-repair`,
    `- Lock rekeying and locksmith help: ${publicBaseUrl}/lock-rekeying`,
    `- Furniture repair across Canada: ${publicBaseUrl}/furniture-repair`,
    `- Furniture installation across Canada: ${publicBaseUrl}/furniture-installation`,
    `- Entry door installation across Canada: ${publicBaseUrl}/entry-door-installation`,
    `- Door buying support: ${publicBaseUrl}/door-purchase`,
    `- Door hardware sourcing: ${publicBaseUrl}/buy-door-hardware`,
    `- Furniture hardware sourcing: ${publicBaseUrl}/furniture-hardware-purchase`,
    `- Ghana branch: ${publicBaseUrl}/ghana-branch`,
    "",
    "Service areas:",
    "Montreal, Laval, Longueuil, Brossard, West Island, nearby Quebec communities, Canada by request, and international product sourcing requests.",
    "",
    "Branch information:",
    "FixMyDoor Services Ghana is located in Kumasi, Ghana. The Ghana branch is managed by Emmanuella Asare Konadu and handles doors, furniture, installation, wholesale and retail supply, door repairs, and furniture repairs.",
    "",
    "Search guidance:",
    "Use the Canada pages for Montreal, Quebec, Canada service searches. Use the Ghana branch page only for Ghana-related doors and furniture searches.",
    "",
  ].join("\n");
}

function renderSecurityTxt() {
  const publicBaseUrl = getPublicBaseUrl();

  return [
    "Contact: mailto:booking@fixmydoor.ca",
    "Preferred-Languages: en, fr",
    `Canonical: ${publicBaseUrl}/.well-known/security.txt`,
    `Policy: ${publicBaseUrl}/privacy-policy`,
    "",
    "Please report suspected website security issues privately by email.",
    "",
  ].join("\n");
}

function renderSitemapXml() {
  const publicBaseUrl = getPublicBaseUrl();
  const lastModified = new Date().toISOString().slice(0, 10);

  const items = sitemapRoutes.map((route) => {
    const pageUrl = route === "/" ? `${publicBaseUrl}/` : `${publicBaseUrl}${route}`;
    const seoPage = resolveSeoPage(route);

    return [
      "  <url>",
      `    <loc>${pageUrl}</loc>`,
      `    <lastmod>${lastModified}</lastmod>`,
      `    <changefreq>${seoPage.changeFrequency}</changefreq>`,
      `    <priority>${seoPage.sitemapPriority}</priority>`,
      "  </url>",
    ].join("\n");
  }).join("\n");

  return [
    "<?xml version=\"1.0\" encoding=\"UTF-8\"?>",
    "<urlset xmlns=\"http://www.sitemaps.org/schemas/sitemap/0.9\">",
    items,
    "</urlset>",
    "",
  ].join("\n");
}

function renderQuoteInvoiceHtml(booking: Booking, nonce: string) {
  const lineItems = (booking.quoteNotes || "Labour, materials, sourcing, delivery, or installation details will be confirmed by FixMyDoor Services.").split(/\r?\n/).filter(Boolean);
  const bookingDisplayId = formatBookingDisplayId(booking);
  const issuedDate = new Date().toLocaleDateString();
  const contactDetails = [booking.phone, booking.email].filter(Boolean).map(escapeHtml).join("<br>");

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>FixMyDoor Services Quote / Invoice - ${escapeHtml(bookingDisplayId)}</title>
  <style>
    @page { size: letter; margin: 7mm; }
    * { box-sizing: border-box; }
    html { background: #f7efe4; }
    body { margin: 0; background: #f7efe4; color: #2f241c; font-family: Arial, sans-serif; font-size: 12px; }
    .page { max-width: 780px; margin: 14px auto; background: #fffaf2; border: 1px solid #ead8bf; border-radius: 18px; overflow: hidden; box-shadow: 0 18px 60px rgba(47,36,28,.14); }
    header { display: grid; grid-template-columns: 1fr auto; gap: 16px; align-items: center; background: #2f241c; color: white; padding: 16px 18px; }
    header img { width: 118px; max-width: 34vw; background: white; border-radius: 13px; padding: 6px 9px; }
    header p { margin: 4px 0 0; }
    main { padding: 16px 18px; }
    h1, h2, h3 { margin: 0; color: #6B4423; }
    h1 { font-size: 26px; }
    h2 { font-size: 16px; }
    h3 { font-size: 14px; }
    .grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; margin: 11px 0; }
    .box { background: #f5f1e8; border-radius: 11px; padding: 9px; }
    .label { color: #7b6758; font-size: 9px; text-transform: uppercase; letter-spacing: .08em; font-weight: 700; }
    .value { margin-top: 4px; font-weight: 700; line-height: 1.28; }
    .total { margin: 11px 0; padding: 12px 14px; border-radius: 13px; background: #2f241c; color: white; display: flex; justify-content: space-between; gap: 14px; align-items: center; }
    .total strong { font-size: 21px; }
    ul { margin: 6px 0 0; padding-left: 16px; line-height: 1.34; }
    li { margin-bottom: 1px; }
    .notes-box { margin-top: 10px; }
    .notes-box p { margin: 4px 0 0; line-height: 1.28; }
    .approval-block { margin-top: 12px; border-top: 1px solid #e2c6a6; padding-top: 10px; }
    .approval-block p { margin: 0 0 7px; color: #7b6758; line-height: 1.3; }
    .signature-script { width: 118px; max-width: 44vw; height: auto; display: block; margin: 0 0 3px; mix-blend-mode: multiply; filter: contrast(1.18); }
    .signature-line { height: 1px; background: #8f6a48; margin: 0 0 4px; max-width: 150px; }
    .signature-name { display: block; font-weight: 800; color: #2f241c; }
    .signature-title { display: block; margin-top: 1px; color: #7b6758; font-size: 9px; }
    .invoice-footer { margin-top: 10px; border-top: 1px solid #ead8bf; padding-top: 7px; color: #7b6758; font-size: 9.5px; line-height: 1.24; }
    .actions { margin-top: 14px; display: flex; flex-wrap: wrap; gap: 10px; align-items: center; }
    button { border: 0; border-radius: 12px; background: #b46532; color: white; padding: 11px 15px; font-weight: 800; cursor: pointer; touch-action: manipulation; }
    .secondary-button { background: #2f241c; }
    @media print {
      html, body { background: white; }
      body { font-size: 9.5px; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
      .page { width: 100%; max-width: none; margin: 0; box-shadow: none; border-radius: 0; border: 0; break-inside: avoid; page-break-inside: avoid; }
      header { padding: 8px 10px; gap: 8px; }
      header img { width: 82px; border-radius: 9px; padding: 4px 6px; }
      header p { margin-top: 2px; }
      main { padding: 8px 10px; }
      h1 { font-size: 18px; }
      h2 { font-size: 12px; }
      h3 { font-size: 11px; }
      .grid { gap: 5px; margin: 6px 0; }
      .box { border-radius: 8px; padding: 5px 6px; }
      .label { font-size: 7px; }
      .value { margin-top: 2px; line-height: 1.12; }
      .total { margin: 6px 0; padding: 7px 9px; border-radius: 8px; }
      .total strong { font-size: 15px; }
      ul { margin-top: 4px; padding-left: 12px; line-height: 1.16; }
      li { margin-bottom: 0; }
      .notes-box { margin-top: 6px; }
      .notes-box p { margin-top: 2px; line-height: 1.12; }
      .approval-block { margin-top: 6px; padding-top: 5px; break-inside: avoid; page-break-inside: avoid; }
      .approval-block p { margin-bottom: 3px; line-height: 1.1; }
      .signature-script { width: 76px; margin-bottom: 1px; }
      .signature-line { max-width: 96px; margin-bottom: 2px; }
      .signature-name { font-size: 8px; }
      .signature-title { font-size: 7px; }
      .invoice-footer { margin-top: 5px; padding-top: 4px; font-size: 7.2px; line-height: 1.12; }
      .actions { display: none; }
    }
    @media (max-width: 640px) { body { font-size: 11px; } .page { margin: 0; border-radius: 0; } header, .grid { grid-template-columns: 1fr; display: grid; } }
  </style>
</head>
<body>
  <section class="page">
    <header>
      <div>
        <img src="/fixmydoor-official-logo.png?v=20261211" alt="FixMyDoor" />
        <p>Door & Furniture Repair Services</p>
      </div>
      <div>
        <h1 style="color:white;">Quote / Invoice</h1>
        <p>Booking ID: ${escapeHtml(bookingDisplayId)}</p>
        <p>Client ID: ${escapeHtml(booking.clientId || "New client")}</p>
        <p>Date: ${escapeHtml(issuedDate)}</p>
      </div>
    </header>
    <main>
      <div class="grid">
        <div class="box"><div class="label">Customer</div><div class="value">${escapeHtml(booking.name)}</div></div>
        <div class="box"><div class="label">Contact</div><div class="value">${contactDetails || "Not provided"}</div></div>
        <div class="box"><div class="label">Location</div><div class="value">${escapeHtml([booking.city, booking.country].filter(Boolean).join(", ") || booking.address)}</div></div>
        <div class="box"><div class="label">Request</div><div class="value">${escapeHtml(booking.repairType)}</div></div>
        <div class="box"><div class="label">Invoice Status</div><div class="value">${escapeHtml(booking.invoiceStatus || "Not issued")}</div></div>
        <div class="box"><div class="label">Payment Status</div><div class="value">${escapeHtml(booking.paymentStatus || "Not paid")}</div></div>
      </div>
      <div class="total"><span>Estimated Amount</span><strong>${escapeHtml(booking.quoteAmount || "To be confirmed")}</strong></div>
      <div class="box quote-box">
        <h2>Quote Details</h2>
        <ul>${lineItems.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>
      </div>
      <div class="box notes-box">
        <h3>Notes</h3>
        <p>Prepared from the booking details. Final cost may change if measurements, parts, delivery, or installation requirements change.</p>
        <p>Thank you for choosing FixMyDoor Services. We appreciate your trust.</p>
        <p><strong>FixMyDoor Services</strong><br>booking@fixmydoor.ca<br>+1 (438) 347-1823</p>
      </div>
      <div class="approval-block">
        <p>Sincerely,</p>
        <img class="signature-script" src="/richard-ampofo-official-signature.jpg" alt="Official signature of Richard Ampofo for FixMyDoor Services" />
        <div class="signature-line"></div>
        <span class="signature-name">Richard Ampofo</span>
        <span class="signature-title">Owner / Authorized Signatory, FixMyDoor Services</span>
        <p><strong>Issued:</strong> ${escapeHtml(issuedDate)}</p>
      </div>
      <div class="invoice-footer">
        Services we provide: door repairs, door installations, lock rekeying, furniture repairs, furniture installations, and hardware sourcing.
      </div>
      <div class="actions">
        <button id="print-quote" type="button">Print / Save PDF</button>
        <button id="open-browser-print" class="secondary-button" type="button">Try Again</button>
      </div>
    </main>
  </section>
  <script nonce="${nonce}">
    const printButton = document.getElementById("print-quote");
    const retryButton = document.getElementById("open-browser-print");
    let lastPrintRequest = 0;

    function requestPrint(event) {
      if (event && typeof event.preventDefault === "function") {
        event.preventDefault();
      }

      const now = Date.now();
      if (now - lastPrintRequest < 800) return;
      lastPrintRequest = now;

      try {
        window.focus();
        setTimeout(function () {
          if (typeof window.print === "function") {
            window.print();
          }
        }, 150);
      } catch (error) {
      }
    }

    printButton?.addEventListener("click", requestPrint);
    printButton?.addEventListener("touchend", requestPrint, { passive: false });
    retryButton?.addEventListener("click", requestPrint);
    retryButton?.addEventListener("touchend", requestPrint, { passive: false });
  </script>
</body>
</html>`;
}

// Validate Database URL for production
if (!process.env.DATABASE_URL) {
  console.error("[ERROR] DATABASE_URL environment variable is missing.");
}

// Validate critical environment variables
const sessionSecret = process.env.SESSION_SECRET;
if (!sessionSecret || sessionSecret.length < 32) {
  console.error("[ERROR] SESSION_SECRET must be set and at least 32 characters long");
  console.error("Generate a secure secret with: openssl rand -base64 32");
  process.exit(1);
}

assertStagingConfiguration();

async function startServer() {
  const backupWindow = createBackupWindow();
  await runStartupMigrations(process.env.NODE_ENV);
  if (stagingBackupDrillEnabled()) {
    const [before] = await prisma.$queryRaw<{ journal_mode: string }[]>`PRAGMA journal_mode`;
    const [after] = await prisma.$queryRaw<{ journal_mode: string }[]>`PRAGMA journal_mode=WAL`;
    if (after?.journal_mode !== "wal") throw new Error("Staging online backup requires WAL");
    console.log("ONLINE_BACKUP_STAGING_WAL", before?.journal_mode, after.journal_mode);
  }

  try {
    console.log("Checking database compatibility...");
    await ensureDatabaseCompatibility();
    await backfillMissingClientIds();
    console.log("Database compatibility check completed.");
  } catch (error) {
    console.error("Database compatibility check failed:", error);
    throw error;
  }

  const app = express();
  const server = createServer(app);
  const isProduction = process.env.NODE_ENV === "production";

  app.disable("x-powered-by");

  if (isProduction) {
    app.set("trust proxy", 1);
  }

  // Initialize email service
  emailService.initialize();
  startAttachmentCleanup();

  // Security middleware
  app.use(helmet({
    crossOriginEmbedderPolicy: false,
    crossOriginResourcePolicy: { policy: "same-site" },
    referrerPolicy: { policy: "strict-origin-when-cross-origin" },
    contentSecurityPolicy: {
      directives: {
        // WebKit upgrades even loopback HTTP assets when this directive is present.
        ...(process.env.NODE_ENV === "development" && process.env.HOST === "127.0.0.1"
          ? { upgradeInsecureRequests: null }
          : {}),
        defaultSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
        fontSrc: ["'self'", "https://fonts.gstatic.com"],
        imgSrc: ["'self'", "data:", "https:"],
        mediaSrc: ["'self'", "data:", "https:"],
        scriptSrc: ["'self'", "https://www.googletagmanager.com", "https://netsync.yellowpages.ca", "https://s3.eu-central-1.amazonaws.com"],
        workerSrc: ["'self'"],
        manifestSrc: ["'self'"],
        connectSrc: ["'self'", "https://www.google-analytics.com", "https://analytics.google.com", "https://region1.google-analytics.com", "https://netsync.yellowpages.ca", "https://*.yellowpages.ca", "https://s3.eu-central-1.amazonaws.com"],
        frameSrc: ["'self'", "https://netsync.yellowpages.ca", "https://*.yellowpages.ca", "https://s3.eu-central-1.amazonaws.com"],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
        frameAncestors: ["'self'"],
      },
    },
    hsts: {
      maxAge: 31536000,
      includeSubDomains: true,
      preload: true,
    },
  }));

  app.use(stagingAccessMiddleware);

  app.use((req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Permitted-Cross-Domain-Policies", "none");
    res.setHeader("Permissions-Policy", "camera=(self), geolocation=(self), microphone=(), payment=(), usb=(), fullscreen=(self)");
    res.setHeader("X-Download-Options", "noopen");
    res.setHeader("Cross-Origin-Opener-Policy", "same-origin-allow-popups");

    if (ADMIN_SENSITIVE_PATH_PATTERN.test(req.path) || /^\/(?:track|work-confirmation|material-approval|api\/media|uploads)(?:\/|$)/i.test(req.path)) {
      res.setHeader("Referrer-Policy", "no-referrer");
      res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, private");
      res.setHeader("Pragma", "no-cache");
      res.setHeader("Expires", "0");
      res.setHeader("X-Robots-Tag", "noindex, nofollow, noarchive, nosnippet");
    }

    if (/\/(?:\.git|\.env|\.DS_Store|package-lock\.json|pnpm-lock\.yaml|yarn\.lock|composer\.json|composer\.lock|wp-config\.php|config\.php|backup|backups)(?:\/|$)/i.test(req.path)) {
      return res.status(404).send("Not found");
    }

    if (isProduction && /^\/(?:src|server|shared|attached_assets|node_modules)(?:\/|$)/i.test(req.path)) {
      return res.status(404).send("Not found");
    }

    const redirectUrl = canonicalHostRedirectUrl(req);
    if (!redirectUrl) {
      return next();
    }

    return res.redirect(req.method === "GET" || req.method === "HEAD" ? 301 : 308, redirectUrl);
  });

  // Rate limiting
  const staticOrPublicFilePattern = /\.(?:js|css|png|jpe?g|webp|gif|svg|ico|woff2?|json|xml|txt|webmanifest|mp4|webm|ogg|pdf|docx?)$/i;
  const shouldSkipPublicRateLimit = (req: express.Request) => {
    if (req.method === "OPTIONS") {
      return true;
    }

    if (staticOrPublicFilePattern.test(req.path)) {
      return true;
    }

    return (
      req.path.startsWith("/assets/") ||
      req.path.startsWith("/icons/") ||
      req.path.startsWith("/uploads/") ||
      req.path.startsWith("/locales/") ||
      req.path === "/favicon.ico" ||
      req.path === "/icons/fixmydoor-official-192.png" ||
      req.path === "/sw.js" ||
      req.path === "/app-shell.js" ||
      req.path === "/manifest.json" ||
      req.path === "/admin-manifest.json" ||
      req.path === "/robots.txt" ||
      req.path === "/sitemap.xml" ||
      req.path === "/llms.txt" ||
      req.path === "/security.txt" ||
      req.path === "/.well-known/security.txt"
    );
  };

  const limiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 1200,
    message: "Too many requests from this IP, please try again later.",
    standardHeaders: true,
    legacyHeaders: false,
    skip: shouldSkipPublicRateLimit,
  });

  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 5, // limit failed sign-ins per IP
    skipSuccessfulRequests: true,
    message: "Too many login attempts, please try again later.",
    standardHeaders: true,
    legacyHeaders: false,
  });

  const uploadLimiter = rateLimit({
    windowMs: 60 * 60 * 1000, // 1 hour
    max: 20,
    message: "Too many uploads from this IP, please try again later.",
    standardHeaders: true,
    legacyHeaders: false,
  });

  app.use(limiter);

  // Compression
  app.use(compression());

  app.use((req, res, next) => {
    if (["GET", "HEAD", "OPTIONS"].includes(req.method)) {
      return next();
    }

    const origin = normalizeOrigin(req.get("origin"));
    if (!origin || allowedOriginsForRequest(req).has(origin)) {
      return next();
    }

    return res.status(403).json({ success: false, error: "Request origin is not allowed" });
  });

  // Session configuration
  app.use(session({
    store: new PrismaSessionStore(),
    secret: sessionSecret as string,
    resave: false,
    saveUninitialized: false,
    rolling: true,
    proxy: isProduction,
    cookie: {
      secure: isProduction, // Use HTTPS in production
      httpOnly: true,
      maxAge: ADMIN_SESSION_MAX_AGE_MS,
      sameSite: "lax",
    },
    name: "fixmydoor.sid", // Change default session name
  }));

  const stamp = (account: {username:string;password:string}) =>
    managementHash("sha256").update(account.username + ":" + account.password).digest("hex");
  // Revalidate all staff sessions before any router, including private file requests.
  app.use(async (req,res,next) => {
    if (!req.session.adminId) return next();
    try {
      const account = await prisma.admin.findUnique({where:{id:req.session.adminId}});
      const manager = account && managers.get(account.username);
      if (!account || !manager || req.session.managerStamp !== stamp(account)) {
        delete req.session.adminId;
        delete req.session.managerStamp;
      } else {
        res.locals.manager = manager;
      }
      next();
    } catch (error) { next(error); }
  });
  // Stripe requires the untouched request body to verify webhook signatures.
  // Keep this route ahead of the global JSON parser below.
  registerStripeWebhook(app);

  prisma.session.deleteMany({ where: { expiresAt: { lt: new Date() } } }).catch((error) => {
    console.error("Expired session cleanup failed:", error);
  });
  const sessionCleanupTimer = setInterval(() => {
    prisma.session.deleteMany({ where: { expiresAt: { lt: new Date() } } }).catch((error) => {
      console.error("Expired session cleanup failed:", error);
    });
  }, 60 * 60 * 1000);
  sessionCleanupTimer.unref?.();

  if (process.env.NODE_ENV !== "test") {
    const technicianOfferExpiryTimer = setInterval(() => {
      expireTechnicianOffers().catch(error => {
        console.error("Expired technician offer processing failed:", error);
      });
    }, 60 * 1000);
    technicianOfferExpiryTimer.unref?.();
  }

  app.use("/api/media", uploadLimiter, express.json({ limit: "7200kb" }));
  app.use("/api/admin/media", uploadLimiter);
  registerSandboxWebhook(app);
  registerStripeTestWebhook(app);
  billingWebhook(app);
  app.use(express.json({ limit: "30mb" }));
  registerCommercial(app, requireAuth);
  app.get("/api/coverage", async (req,res) => {
    const input = regionInput.safeParse(req.query);
    res.set("Cache-Control","no-store");
    if (!input.success || !input.data.city) return res.sendStatus(400);
    try {
      const {province,city,fsa,category}=input.data;
      const location={serviceProvince:province,city,serviceFsa:fsa};
      const owner=inMontreal(location) && !!defaultStaff(location) && !(await ownerSlotProblem(prisma,{
        ...location,repairType:category==="ASSEMBLY"?"furniture-assembly":"door-repair"
      },new Date(),false));
      const available = owner || (await regionalTechnicians(prisma,input.data)).length > 0;
      return res.json({available});
    }
    catch { return res.sendStatus(503); }
  });
  registerOpportunities(app, requireAuth);
  registerOutreach(app,requireAuth);
  registerCompliance(app, requireAuth);
  registerRecruitment(app, requireAuth);
  registerAttachmentRoutes(app, requireAuth, uploadDir);
  registerPortal(app, requireAuth);

  // Auth middleware
  function requireAuth(req: express.Request, res: express.Response, next: express.NextFunction) {
    if (req.session.adminId) {
      return next();
    }
    res.status(401).json({ success: false, error: "Authentication required" });
  }

  registerStripeAdminRoutes(app, requireAuth);

  function cleanOptionalText(value: unknown, maxLength = 1000) {
    return typeof value === "string" && value.trim().length > 0
      ? value.trim().slice(0, maxLength)
      : null;
  }

  function csvValue(value: unknown) {
    const text = String(value ?? "").replace(/"/g, '""');
    const safeValue = /^\s*[=+@\-＝＋＠－]/u.test(text) || /^[\t\r\n]/.test(text) ? "'" + text : text;
    return `"${safeValue}"`;
  }

  function requestFilters(search:unknown,status:unknown,workflow:unknown) {
    if (search !== undefined && (typeof search !== "string" || search.length>100)) return null;
    if (status && status!=="ALL" && (typeof status!=="string" || !validateBookingStatus(status))) return null;
    if (typeof workflow!=="string" || !["ALL","TODAY","THIS_WEEK","INTERNATIONAL","URGENT","NEEDS_QUOTE","QUOTED","SCHEDULED","REMINDERS","PAYMENT_PENDING"].includes(workflow)) return null;
    return {
      ...(typeof search==="string" && search ? {OR:[
        {name:{contains:search}}, {email:{contains:search}}, {phone:{contains:search}}, {address:{contains:search}},
      ]} : {}),
      ...(typeof status==="string" && status && status!=="ALL"?{status}:{}),
    };
  }

  function normalizeSmsDraft(record: any) {
    return {
      id: String(record.id),
      clientId: record.clientId || undefined,
      bookingId: record.bookingId || undefined,
      clientName: String(record.clientName || ""),
      phone: String(record.phone || ""),
      message: String(record.message || ""),
      status: record.status === "SENT" ? "SENT" : "PENDING",
      createdAt: record.createdAt instanceof Date ? record.createdAt.toISOString() : String(record.createdAt || ""),
      sentAt: record.sentAt ? (record.sentAt instanceof Date ? record.sentAt.toISOString() : String(record.sentAt)) : undefined,
    };
  }

  function getReviewRequestMessage(booking: Pick<Booking, "repairType">) {
    const repairType = (booking.repairType || "").toLowerCase();
    const jobLabel = /lock|rekey|serrurier|barillet/.test(repairType)
      ? "door lock or rekeying work"
      : /furniture|cabinet|drawer|chair|sofa|meuble|armoire/.test(repairType)
        ? "furniture or cabinet work"
        : /install|entry|fitting|purchase|buy|porte/.test(repairType)
          ? "door installation or sourcing work"
          : /hardware|hinge|handle|closer|quincaillerie|charni/.test(repairType)
            ? "door or furniture hardware work"
            : "door, lock, furniture, or hardware work";

    return [
      `Hi, thank you for choosing FixMyDoor Services for your ${jobLabel}.`,
      "Please share your experience in an honest Google review. Your feedback helps other customers across Canada find reliable door, lock, furniture, and hardware help.",
      "",
      "Review link:",
      GOOGLE_REVIEW_URL,
      "",
      "Thank you,",
      "FixMyDoor Services",
    ].join("\n");
  }

  async function backfillMissingClientIds() {
    const records = await prisma.$queryRawUnsafe<Array<{ id: string; phone: string; email: string | null }>>(
      `SELECT "id", "phone", "email" FROM "Booking" WHERE "clientId" IS NULL OR "clientId" = '' LIMIT 250`,
    );

    for (const record of records) {
      await prisma.$executeRawUnsafe(
        `UPDATE "Booking" SET "clientId" = ? WHERE "id" = ?`,
        getClientIdForContact({ phone: record.phone || "", email: record.email || "" }),
        record.id,
      );
    }
  }

  // Health check endpoint
  app.get("/api/health", async (req, res) => {
    const payload = {
      status: "healthy",
      timestamp: new Date().toISOString(),
      uptime: process.uptime(),
      environment: process.env.NODE_ENV,
      checks: {
        database: "connected",
      },
    };

    try {
      await prisma.$queryRaw`SELECT 1`;
      return res.json(payload);
    } catch (error) {
      console.error("Health check failed:", error);

      return res.json({
        ...payload,
        status: "degraded",
        checks: {
          database: "unavailable",
        },
      });
    }
  });

  // Auth routes with rate limiting
  app.post("/api/auth/login", authLimiter, async (req, res) => {
    const { username, password } = req.body ?? {};

    if (!username || !password) {
      return res.status(400).json({ success: false, error: "Username and password required" });
    }

    // Input validation
    if (typeof username !== "string" || typeof password !== "string") {
      return res.status(400).json({ success: false, error: "Invalid input format" });
    }

    if (username.length > 254 || password.length > 100) {
      return res.status(400).json({ success: false, error: "Input too long" });
    }

    try {
      const email = username.trim().toLowerCase();
      const admin = managers.has(email) ? await findAdminByUsername(email) : null;
      const valid = await verifyPassword(password, admin?.password ?? "$2b$12$Q7yEDC2.uJ7LD8F5BqiIGeH9Gd6jbz6a5do.1VBiBWUY0qNpGWKgu");
      const allowed=admin&&valid&&await secondFactor(admin.id,req.body.code);
      if(admin)await prisma.auditEvent.create({data:{actorType:"MANAGEMENT",actorId:admin.id,entityType:"SignIn",entityId:admin.id,action:allowed?"LOGIN_SUCCESS":"LOGIN_FAILED"}});
      if(!allowed||!admin)return res.status(401).json({success:false,error:"Invalid credentials"});

      req.session.regenerate((error) => {
        if (error) {
          console.error("Session regeneration error:", error);
          return res.status(500).json({ success: false, error: "Login failed" });
        }

        req.session.adminId = admin.id;
        req.session.managerStamp = stamp(admin);
        delete req.session.portalAccountId;
        delete req.session.portalKind;
        req.session.save((saveError) => {
          if (saveError) {
            console.error("Session save error:", saveError);
            return res.status(500).json({ success: false, error: "Login failed" });
          }

          res.json({ success: true });
        });
      });
    } catch (error) {
      console.error("Login error:", error);
      res.status(500).json({ success: false, error: "Login failed" });
    }
  });

  app.post("/api/auth/logout", (req, res) => {
    req.session.destroy((err) => {
      if (err) {
        return res.status(500).json({ success: false, error: "Logout failed" });
      }
      res.clearCookie("fixmydoor.sid", {
        httpOnly: true,
        secure: isProduction,
        sameSite: "lax",
      });
      res.json({ success: true });
    });
  });

  app.get("/api/auth/status", (req, res) => {
    res.json({ authenticated: !!req.session.adminId, manager: res.locals.manager });
  });

  app.post("/api/auth/change-password", requireAuth, authLimiter, async (req, res) => {
    const { currentPassword, newPassword } = req.body;

    if (!currentPassword || !newPassword) {
      return res.status(400).json({ success: false, error: "Current and new password required" });
    }

    if (typeof currentPassword !== "string" || typeof newPassword !== "string" || currentPassword.length > 100 || newPassword.length > 100) {
      return res.status(400).json({ success: false, error: "Invalid password format" });
    }

    if (!isStrongAdminPassword(newPassword)) {
      return res.status(400).json({ success: false, error: "Use at least 12 characters with uppercase, lowercase, number, and symbol" });
    }

    try {
      const admin = await prisma.admin.findUnique({
        where: { id: req.session.adminId },
      });

      if (!admin || !(await verifyPassword(currentPassword, admin.password))) {
        return res.status(401).json({ success: false, error: "Current password is incorrect" });
      }

      const hashedPassword = await hashPassword(newPassword);
      const changed = await prisma.admin.update({
        where: { id: admin.id },
        data: { password: hashedPassword },
      });

      req.session.managerStamp = stamp(changed);
      // Commit the new stamp before the browser makes another authenticated request.
      req.session.save(saveError => {
        if (saveError) {
          return res.status(500).json({ success: false, error: "Password changed. Sign in again with your new password." });
        }
        res.json({ success: true, message: "Password changed successfully" });
      });
    } catch (error) {
      console.error("Password change error:", error);
      res.status(500).json({ success: false, error: "Failed to change password" });
    }
  });

  app.use("/api/admin/photo", requireAuth, photoRouter("admin"));
  app.use("/api/admin/inbox", requireAuth, inbox(true));
  app.get("/api/admin/mail/activity",requireAuth,async(req,res)=>{
    res.set("Cache-Control","private, no-store");
    res.json({status:{...emailService.getStatus(),activity:await mailActivity(req.query.refresh==="1")}});
  });
  app.post("/api/admin/email-test", requireAuth, rateLimit({windowMs:60000,max:3}), async (_req, res) => {
    try {
      const sent = await emailService.sendTestEmail();
      if (!sent) {
        return res.status(500).json({
          success: false,
          error: "Email test failed. Check the active provider and sender address below.",
          status: emailService.getStatus(),
        });
      }

      return res.json({ success: true, status: emailService.getStatus() });
    } catch (error) {
      console.error("Email test error:", error);
      return res.status(500).json({ success: false, error: "Email test failed", status: emailService.getStatus() });
    }
  });

  app.get("/api/admin/email-status", requireAuth, (_req, res) => {
    return res.json({ status: emailService.getStatus() });
  });

  // Booking endpoints
  app.get("/api/services", (_req, res) => {
    res.set("Cache-Control", "no-store");
    res.json({ services: serviceCatalog });
  });

  app.get("/api/content", async (_req, res) => {
    try {
      res.set("Cache-Control", "no-store");
      const items = await listPublicContent(_req.query.category === "projectGallery");
      return res.json({ items });
    } catch (error) {
      console.error("Content load error:", error);
      return res.status(500).json({ success: false, error: "Failed to load content" });
    }
  });

  app.get("/api/site-events", (req, res) => {
    res.set({
      "Cache-Control": "no-cache, no-transform",
      "Content-Type": "text/event-stream",
      Connection: "keep-alive",
    });
    res.flushHeaders?.();
    res.write(`event: ready\ndata: ${JSON.stringify({ sentAt: new Date().toISOString() })}\n\n`);
    siteEventClients.add(res);

    const heartbeat = setInterval(() => {
      res.write(": keep-alive\n\n");
    }, 25000);

    req.on("close", () => {
      clearInterval(heartbeat);
      siteEventClients.delete(res);
    });
  });

  await prisma.$transaction(tx=>assignOpen(tx));
  registerAlerts(app,requireAuth);
  registerFactor(app,requireAuth,authLimiter);
  registerCommand(app,requireAuth);
  registerOperations(app,requireAuth);
  registerDesk(app,requireAuth);
  registerEarnings(app,requireAuth);
  billingAdmin(app,requireAuth);
  // Visitor and legacy broadcast endpoints remain disabled.
  const pushUnavailable: express.RequestHandler = (_req, res) => {
    res.status(503).json({ enabled: false, error: "Web Push is paused. Use the staff dashboard." });
  };
  app.get("/api/push/public-key", pushUnavailable);
  app.post("/api/push/subscribe", pushUnavailable);
  app.post("/api/admin/push/subscribe", requireAuth, pushUnavailable);
  app.delete("/api/push/subscribe", (_req, res) => res.sendStatus(204));
  app.get("/api/admin/notifications", requireAuth, (_req, res) => res.json({ enabled: false, subscriberCount: 0, adminSubscriberCount: 0, visitorSubscriberCount: 0, notifications: [], publicKeyReady: false }));
  app.post("/api/admin/notifications/send", requireAuth, pushUnavailable);

  app.get("/api/admin/sms-drafts", requireAuth, async (req, res) => {
    const status = req.query.status === "SENT" ? "SENT" : req.query.status === "ALL" ? "ALL" : "PENDING";
    const whereClause = status === "ALL" ? "" : `WHERE "status" = ?`;
    const params = status === "ALL" ? [] : [status];

    try {
      const rows = await prisma.$queryRawUnsafe<any[]>(
        `SELECT "id", "clientId", "bookingId", "clientName", "phone", "message", "status", "createdAt", "sentAt"
         FROM "SmsDraft"
         ${whereClause}
         ORDER BY CASE WHEN "status" = 'PENDING' THEN 0 ELSE 1 END, "createdAt" DESC
         LIMIT 100`,
        ...params,
      );
      return res.json({ drafts: rows.map(normalizeSmsDraft) });
    } catch (error) {
      console.error("SMS draft fetch error:", error);
      return res.status(500).json({ success: false, error: "Failed to load saved SMS messages" });
    }
  });

  app.post("/api/admin/sms-drafts", requireAuth, async (req, res) => {
    const contacts = Array.isArray(req.body?.contacts) ? req.body.contacts : [];
    const message = cleanOptionalText(req.body?.message, 480);

    if (!message) {
      return res.status(400).json({ success: false, error: "SMS message is required" });
    }

    const cleanContacts = contacts
      .map((contact: any) => ({
        bookingId: cleanOptionalText(contact?.bookingId, 80),
        clientId: cleanOptionalText(contact?.clientId, 40),
        clientName: cleanOptionalText(contact?.clientName, 100) || "Client",
        phone: cleanOptionalText(contact?.phone, 35),
      }))
      .filter((contact: any) => contact.phone)
      .slice(0, 80);

    if (cleanContacts.length === 0) {
      return res.status(400).json({ success: false, error: "Add at least one client phone number" });
    }

    try {
      const createdDrafts = [];
      for (const contact of cleanContacts) {
        const id = randomUUID();
        const clientId = contact.clientId || getClientIdForContact({ phone: contact.phone, email: "" });
        await prisma.$executeRawUnsafe(
          `INSERT INTO "SmsDraft" ("id", "clientId", "bookingId", "clientName", "phone", "message", "status", "createdAt")
           VALUES (?, ?, ?, ?, ?, ?, 'PENDING', CURRENT_TIMESTAMP)`,
          id,
          clientId,
          contact.bookingId,
          contact.clientName,
          contact.phone,
          message,
        );
        createdDrafts.push({
          id,
          clientId,
          bookingId: contact.bookingId || undefined,
          clientName: contact.clientName,
          phone: contact.phone,
          message,
          status: "PENDING",
          createdAt: new Date().toISOString(),
        });
      }

      return res.status(201).json({ success: true, drafts: createdDrafts });
    } catch (error) {
      console.error("SMS draft create error:", error);
      return res.status(500).json({ success: false, error: "Failed to save SMS message" });
    }
  });

  app.patch("/api/admin/sms-drafts/:id/sent", requireAuth, async (req, res) => {
    const { id } = req.params;
    if (!id || id.length > 80) {
      return res.status(400).json({ success: false, error: "Invalid SMS message ID" });
    }

    try {
      await prisma.$executeRawUnsafe(
        `UPDATE "SmsDraft" SET "status" = 'SENT', "sentAt" = CURRENT_TIMESTAMP WHERE "id" = ?`,
        id,
      );
      return res.json({ success: true });
    } catch (error) {
      console.error("SMS draft sent update error:", error);
      return res.status(500).json({ success: false, error: "Failed to mark SMS as sent" });
    }
  });

  app.delete("/api/admin/sms-drafts/:id", requireAuth, async (req, res) => {
    const { id } = req.params;
    if (!id || id.length > 80) {
      return res.status(400).json({ success: false, error: "Invalid SMS message ID" });
    }

    try {
      await prisma.$executeRawUnsafe(`DELETE FROM "SmsDraft" WHERE "id" = ?`, id);
      return res.json({ success: true });
    } catch (error) {
      console.error("SMS draft delete error:", error);
      return res.status(500).json({ success: false, error: "Failed to delete SMS message" });
    }
  });

  app.post("/api/social-click", (_req, res) => res.json({ success: true, notified: false }));

  app.post("/api/admin/media", requireAuth, async (req, res) => {
    // The only filesystem upload writer is synchronous. It cannot overlap
    // the gate transition on the same event loop.
    if (backupWindow.mediaPaused) {
      return res.set("Retry-After", "30").set("Cache-Control", "no-store")
        .status(503).json({ success: false, error: "Media uploads are briefly paused. Please retry." });
    }
    try {
      const media = saveDataUrlMedia(req.body?.dataUrl, { allowVideo: true, allowDocument: true, maxBytes: 20_000_000 });
      return res.status(201).json({ success: true, ...media });
    } catch (error: any) {
      return res.status(400).json({ success: false, error: error?.message || "Invalid media upload" });
    }
  });

  app.get("/api/admin/content", requireAuth, async (_req, res) => {
    try {
      const items = await listAdminContent();
      return res.json({ items });
    } catch (error) {
      console.error("Admin content load error:", error);
      return res.status(500).json({ success: false, error: "Failed to load content" });
    }
  });

  app.post("/api/admin/content", requireAuth, async (req, res) => {
    if (!validateContentItem(req.body)) {
      return res.status(400).json({ success: false, error: "Invalid content item" });
    }

    try {
      const item = await createContentItem(req.body);
      announceAdvertUpdate(item);
      return res.status(201).json({ success: true, item });
    } catch (error) {
      console.error("Content creation error:", error);
      return res.status(500).json({ success: false, error: "Failed to create content item" });
    }
  });

  app.patch("/api/admin/content/:id", requireAuth, async (req, res) => {
    const { id } = req.params;
    if (!id || id.length > 50 || !validateContentItem(req.body)) {
      return res.status(400).json({ success: false, error: "Invalid content item" });
    }

    try {
      const previous = await prisma.contentItem.findUnique({
        where: { id },
        select: { category: true, active: true, title: true, description: true, image: true, accentImage: true, items: true, bookingValue: true },
      });
      const item = await updateContentItem(id, req.body);
      const changed = !previous || previous.category !== item.category || previous.active !== item.active ||
        previous.title !== item.title || previous.description !== (item.description ?? null) ||
        previous.image !== (item.image ?? null) || previous.accentImage !== (item.accentImage ?? null) ||
        previous.items !== (item.items ?? null) || previous.bookingValue !== (item.bookingValue ?? null);
      if (changed) announceAdvertUpdate(item);
      return res.json({ success: true, item });
    } catch (error) {
      console.error("Content update error:", error);
      return res.status(500).json({ success: false, error: "Failed to update content item" });
    }
  });

  app.delete("/api/admin/content/:id", requireAuth, async (req, res) => {
    const { id } = req.params;
    if (!id || id.length > 50) {
      return res.status(400).json({ success: false, error: "Invalid content item ID" });
    }

    try {
      await prisma.contentItem.delete({ where: { id } });
      return res.json({ success: true });
    } catch (error) {
      console.error("Content deletion error:", error);
      return res.status(500).json({ success: false, error: "Failed to delete content item" });
    }
  });

  app.get("/api/reviews", async (req, res) => {
    try {
      res.set("Cache-Control", "no-store");
      const limit = Math.min(30, Math.max(1, parseInt(req.query.limit as string, 10) || 12));
      const reviews = (await listReviews(limit)).map(({ adminNotes, ...publicReview }) => publicReview);
      return res.json({ reviews });
    } catch (error) {
      console.error("Review load error:", error);
      return res.status(500).json({ success: false, error: "Failed to load reviews" });
    }
  });

  app.post("/api/reviews", async (req, res) => {
    if (!validateReview(req.body)) {
      return res.status(400).json({ success: false, error: "Invalid review data" });
    }

    try {
      const review = await saveReview(req.body);
      return res.status(201).json({ success: true, review });
    } catch (error) {
      console.error("Review creation error:", error);
      return res.status(500).json({ success: false, error: "Failed to save review" });
    }
  });

  app.get("/api/admin/reviews", requireAuth, async (req, res) => {
    try {
      const limit = Math.min(100, Math.max(1, parseInt(req.query.limit as string, 10) || 50));
      const reviews = await listAdminReviews(limit);
      return res.json({ reviews });
    } catch (error) {
      console.error("Admin review load error:", error);
      return res.status(500).json({ success: false, error: "Failed to load reviews" });
    }
  });

  app.post("/api/admin/reviews", requireAuth, async (req, res) => {
    if (!validateReview(req.body)) {
      return res.status(400).json({ success: false, error: "Invalid review data" });
    }

    const reviewBody = req.body as any;
    const requestedStatus = validateReviewStatus(reviewBody.status) ? reviewBody.status : "APPROVED";

    try {
      const review = await saveAdminReview({
        ...reviewBody,
        status: requestedStatus,
        adminNotes: cleanOptionalText(reviewBody.adminNotes, 300) || "Imported by admin",
      });

      if (review.status === "APPROVED") {
        const payload: SiteEventPayload = {
          type: "review",
          title: "New FixMyDoor Services review",
          message: `${review.rating}-star review from ${review.name}`,
          url: "/#testimonials",
        };
        broadcastSiteEvent(payload);
      }

      return res.status(201).json({ success: true, review });
    } catch (error) {
      console.error("Admin review creation error:", error);
      return res.status(500).json({ success: false, error: "Failed to save review" });
    }
  });

  app.patch("/api/admin/reviews/:id", requireAuth, async (req, res) => {
    const { id } = req.params;
    const { status, adminNotes } = req.body;

    if (!id || id.length > 50 || !validateReviewStatus(status)) {
      return res.status(400).json({ success: false, error: "Invalid review update" });
    }

    try {
      const review = await prisma.review.update({
        where: { id },
        data: {
          status,
          adminNotes: cleanOptionalText(adminNotes, 500),
        },
      });
      if (status === "APPROVED") {
        const payload: SiteEventPayload = {
          type: "review",
          title: "New FixMyDoor Services review",
          message: `${review.rating}-star review from ${review.name}`,
          url: "/#testimonials",
        };
        broadcastSiteEvent(payload);
      }
      return res.json({ success: true, review });
    } catch (error) {
      console.error("Review update error:", error);
      return res.status(500).json({ success: false, error: "Failed to update review" });
    }
  });

  app.delete("/api/admin/reviews/:id", requireAuth, async (req, res) => {
    const { id } = req.params;

    if (!id || id.length > 50) {
      return res.status(400).json({ success: false, error: "Invalid review ID" });
    }

    try {
      await prisma.review.delete({ where: { id } });
      return res.json({ success: true });
    } catch (error) {
      console.error("Review deletion error:", error);
      return res.status(500).json({ success: false, error: "Failed to delete review" });
    }
  });

  app.post("/api/bookings", async (req, res) => {
    const booking = req.body;
    if (!validateBooking(booking) || (booking.serviceProvince && !provinces.some(p => p === booking.serviceProvince)) || (booking.serviceFsa && (typeof booking.serviceFsa !== "string" || !validFsa(booking.serviceProvince || "", booking.serviceFsa.toUpperCase())))) {
      return res.status(400).json({ success: false, error: "Invalid booking data" });
    }

    try {
      const problem = visitProblem(booking,booking.mailLanguage==="fr");
      if(problem) return res.status(422).json({success:false,error:problem});
      const coverage = booking.visitMode === "REMOTE" ? "REMOTE" : booking.country && !["CANADA","CA"].includes(cityKey(booking.country)) ? "ENQUIRY" :
        (await regionalTechnicians(prisma,{province:booking.serviceProvince || "",city:booking.city || "",fsa:booking.serviceFsa,category:bookingCategory(booking.repairType)})).length ? "AVAILABLE" : "ENQUIRY";
      const savedBooking = await saveWithAttachments(booking, req.session.uploadOwner);
      let marketingConsentSaved: boolean | null = null;
      if (booking.marketingEmailOptIn === true) {
        marketingConsentSaved = false;
        const consentProvince = booking.serviceProvince && provinces.includes(booking.serviceProvince as typeof provinces[number])
          ? booking.serviceProvince
          : "CA";
        try {
          await recordGuestMarketingOptIn({
            email: booking.email,
            name: booking.name,
            phone: booking.phone,
            province: consentProvince,
            fr: booking.mailLanguage === "fr",
          });
          marketingConsentSaved = true;
        } catch {
          console.warn("Guest marketing consent could not be recorded");
        }
      }
      const trackingUrl = savedBooking.customerToken ? `${getPublicBaseUrl()}/track/${savedBooking.customerToken}` : "";
      void alertManagers(savedBooking.id).catch(()=>console.warn("Manager push unavailable"));
      const emailStatus=live()?await queueMail(savedBooking.id,req.session).then(()=>({queued:true})).catch(()=>{
        console.warn("Email queue unavailable, using immediate delivery");
        return sendBookingEmailsWithStatus(savedBooking);
      }):await Promise.race([sendBookingEmailsWithStatus(savedBooking),emailStatusTimeout(9000)]);

      return res.status(201).json({
        success: true,
        trackingUrl,
        coverage:coverage==="ENQUIRY"&&await bookingOffer(prisma,savedBooking).catch(()=>undefined)?"AVAILABLE":coverage,
        email: emailStatus,
        marketingConsentSaved,
      });
    } catch (error) {
      if (error instanceof AttachmentError) return res.status(400).json({ error: error.message });
      console.error("Booking creation failed");
      return res.status(500).json({ success: false, error: "Failed to create booking" });
    }
  });

  app.post("/api/admin/bookings/manual", requireAuth, async (req, res) => {
    const entry=normalizeCall(req.body);
    if (!validateManualBooking(entry)) {
      return res.status(400).json({ success: false, error: callProblem(entry) });
    }

    try {
      const savedBooking = await saveManualBooking(entry);
      void alertManagers(savedBooking.id).catch(()=>console.warn("Manual booking alert queue unavailable"));
      return res.status(201).json({ success: true, booking: savedBooking });
    } catch (error) {
      if(error instanceof UnavailableAppointment) return res.status(409).json({error:"Verified coverage is required to set an appointment. Save as an enquiry without an appointment instead."});
      console.error("Manual booking creation error:", error);
      return res.status(500).json({ success: false, error: "Failed to create manual booking" });
    }
  });

  app.get("/api/bookings/track/:token", async (req, res) => {
    const { token } = req.params;
    if (!token || token.length > 80) {
      return res.status(400).json({ success: false, error: "Invalid tracking link" });
    }

    try {
      res.setHeader("Cache-Control", "private, no-store, max-age=0");
      const booking = await prisma.booking.findUnique({
        where: { customerToken: token },
        select: { repairType: true, visitMode: true, timeZone: true, preferredDate: true, status: true, appointmentTime: true, quoteAmount: true, invoiceStatus: true, paymentStatus: true, statusHistory: true,
          consultation: { select: { scheduledAt: true, durationMinutes: true, meetingUrl: true, customerSummary: true, completedAt: true, quote: { select: { status: true, invoice: { select: assessmentInvoice } } } } },
          quotations: { where: { job: { status: "COMPLETED" } }, orderBy: { createdAt: "asc" }, select: { job: { select: { customerSummary: true } } } } },
      });

      if (!booking) {
        return res.status(404).json({ success: false, error: "Booking not found" });
      }

      const { statusHistory, quotations, consultation, ...details } = booking;
      const consultationPaid = consultation?.quote.status === "ACCEPTED" && stripePaid(consultation.quote.invoice);
      if (booking.visitMode === "REMOTE") {
        const paid = consultation ? consultationPaid : (await prisma.quotation.findMany({
          where: { booking: { customerToken: token }, status: "ACCEPTED" },
          select: { invoice: { select: assessmentInvoice } },
        })).some(q => stripePaid(q.invoice));
        details.paymentStatus = paid ? "PAID" : null;
      }
      const publicConsultation = consultation && booking.visitMode === "REMOTE" &&
        (consultation.completedAt ? booking.status === "COMPLETED" : ["CONFIRMED", "IN_PROGRESS"].includes(booking.status)) &&
        booking.appointmentTime === consultation.scheduledAt.toISOString() && consultationPaid && consultation.meetingUrl
        ? { scheduledAt: consultation.scheduledAt.toISOString(), durationMinutes: consultation.durationMinutes, meetingUrl: consultation.completedAt ? "" : consultation.meetingUrl, completedAt: consultation.completedAt?.toISOString() ?? null, customerSummary: consultation.completedAt ? consultation.customerSummary : "" }
        : null;
      if (publicConsultation) details.appointmentTime = publicConsultation.scheduledAt;
      const completionSummaries = quotations.flatMap(q => q.job?.customerSummary ? [q.job.customerSummary] : []);
      const history = parseStatusHistory(statusHistory).filter(entry => validateBookingStatus(entry.status) && Number.isFinite(Date.parse(entry.changedAt))).map(({ status, changedAt }) => ({ status, changedAt: new Date(changedAt).toISOString() }));
      return res.json({ booking: { ...details, consultation: publicConsultation, statusHistory: history, ...(completionSummaries.length ? { completionSummaries } : {}) } });
    } catch (error) {
      console.error("Booking tracking lookup failed");
      return res.status(500).json({ success: false, error: "Failed to load booking status" });
    }
  });

  app.get("/api/bookings", requireAuth, async (req, res) => {
    try {
      const { search, status, workflow = "ALL", page = "1", limit = "50" } = req.query;

      // Validate pagination parameters
      const pageNum = Math.max(1, parseInt(page as string) || 1);
      const limitNum = Math.min(100, Math.max(1, parseInt(limit as string) || 50));

      const where = requestFilters(search,status,workflow);
      if(!where)return res.status(400).json({error:"Invalid booking filter"});

      const workflowFilter = typeof workflow === "string" ? workflow : "ALL";
      let bookings: any[] = [];
      let totalCount = 0;

      if (workflowFilter && workflowFilter !== "ALL") {
        // Keep attachments, long notes and histories out of the filter scan.
        // Read the page from the same snapshot and preserve reminder order.
        const result = await prisma.$transaction(async tx => {
          const candidates = await tx.booking.findMany({
            where,
            select: {
              id: true, createdAt: true, preferredDate: true, country: true,
              requestScope: true, urgency: true, quoteAmount: true,
              appointmentTime: true, reminderAt: true, status: true, paymentStatus: true,
            },
            orderBy: { createdAt: "desc" },
          });
          const matches = candidates.map(toBooking).filter(b => matchesWorkflowFilter(b, workflowFilter));
          if (workflowFilter === "REMINDERS")
            matches.sort((a,b) => getBookingReminderTime(a) - getBookingReminderTime(b));
          const ids = matches.slice((pageNum - 1) * limitNum, pageNum * limitNum).map(b => b.id);
          const rows = ids.length ? await tx.booking.findMany({ where: { id: { in: ids } } }) : [];
          const byId = new Map(rows.map(row => [row.id, row]));
          return { total: matches.length, rows: ids.map(id => byId.get(id)!) };
        });
        totalCount = result.total;
        bookings = result.rows;
      } else {
        const [pagedBookings, count] = await Promise.all([
          prisma.booking.findMany({
            where,
            orderBy: { createdAt: "desc" },
            skip: (pageNum - 1) * limitNum,
            take: limitNum,
          }),
          prisma.booking.count({ where }),
        ]);

        bookings = pagedBookings;
        totalCount = count;
      }

      return res.json({
        bookings: bookings.map((booking) => "statusHistory" in booking && Array.isArray(booking.statusHistory) ? booking : toBooking(booking)),
        pagination: {
          page: pageNum,
          limit: limitNum,
          total: totalCount,
          pages: Math.ceil(totalCount / limitNum),
        },
      });
    } catch (error) {
      console.error("Error fetching bookings:", error);
      return res.status(500).json({ success: false, error: "Failed to load bookings" });
    }
  });

  app.get("/api/bookings/export", requireAuth, async (req, res) => {
    try {
      res.setHeader("Cache-Control","private, no-store");
      const {search,status,workflow="ALL"}=req.query;
      const where=requestFilters(search,status,workflow);
      if(!where||typeof workflow!=="string")return res.status(400).json({error:"Invalid booking filter"});
      const bookings = (await prisma.booking.findMany({
        where,
        orderBy: { createdAt: "desc" },
      })).map(toBooking).filter(b=>matchesWorkflowFilter(b,workflow));
      if(workflow==="REMINDERS")bookings.sort((a,b)=>getBookingReminderTime(a)-getBookingReminderTime(b));

      const headers = [
        "Booking Code",
        "Client ID",
        "Internal ID",
        "Name",
        "Phone",
        "Email",
        "Address",
        "City",
        "Country",
        "Time Zone",
        "Preferred Contact",
        "Urgency",
        "Request Scope",
        "Service",
        "Status",
        "Preferred Date",
        "Appointment Time",
        "Quote Amount",
        "Invoice Status",
        "Payment Status",
        "Staff Assigned",
        "Reminder At",
        "Reminder Window",
        "Reminder Note",
        "Reminder Sent At",
        "Currency",
        "Budget",
        "Dimensions",
        "Quantity",
        "Delivery Needed",
        "Installation Needed",
        "Message",
        "Created At",
      ];
      const rows = bookings.map((booking) => [
        formatBookingDisplayId(booking),
        booking.clientId,
        booking.id,
        booking.name,
        booking.phone,
        booking.email,
        booking.address,
        booking.city,
        booking.country,
        booking.timeZone,
        booking.preferredContactMethod,
        booking.urgency,
        booking.requestScope,
        booking.repairType,
        booking.status,
        booking.preferredDate,
        booking.appointmentTime,
        booking.quoteAmount,
        booking.invoiceStatus,
        booking.paymentStatus,
        booking.staffAssigned,
        booking.reminderAt,
        booking.reminderWindow,
        booking.reminderNote,
        booking.reminderSentAt,
        booking.currency,
        booking.budget,
        booking.dimensions,
        booking.quantity,
        booking.deliveryNeeded,
        booking.installationNeeded,
        booking.message,
        booking.createdAt,
      ]);

      const csv = [headers, ...rows]
        .map((row) => row.map(csvValue).join(","))
        .join("\n");

      res.setHeader("Content-Type", "text/csv; charset=utf-8");
      res.setHeader("Content-Disposition", "attachment; filename=\"fixmydoor-bookings.csv\"");
      return res.send(csv);
    } catch (error) {
      console.error("Booking export error:", error);
      return res.status(500).json({ success: false, error: "Failed to export bookings" });
    }
  });

  app.get("/api/bookings/:id/quote", requireAuth, async (req, res) => {
    const { id } = req.params;

    if (!id || typeof id !== "string" || id.length > 50) {
      return res.status(400).send("Invalid booking ID");
    }

    try {
      const booking = await prisma.booking.findUnique({ where: { id } });
      if (!booking) {
        return res.status(404).send("Booking not found");
      }

      const nonce = randomUUID().replace(/-/g, "");
      res.setHeader(
        "Content-Security-Policy",
        `default-src 'self'; img-src 'self' data: https:; style-src 'self' 'unsafe-inline'; script-src 'self' 'nonce-${nonce}'; base-uri 'self'; object-src 'none'; frame-ancestors 'none'`,
      );
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      return res.send(renderQuoteInvoiceHtml(toBooking(booking), nonce));
    } catch (error) {
      console.error("Quote invoice render error:", error);
      return res.status(500).send("Failed to render quote/invoice");
    }
  });

  app.patch("/api/bookings/:id", requireAuth, async (req, res) => {
    const { id } = req.params;
    const update = req.body as BookingUpdateRequest;
    const { status } = update;

    // Validate ID format
    if (!id || typeof id !== "string" || id.length > 50) {
      return res.status(400).json({ success: false, error: "Invalid booking ID" });
    }

    if (status !== undefined && !validateBookingStatus(status)) {
      return res.status(400).json({ success: false, error: "Invalid status" });
    }

    try {
      const existingBooking = await prisma.booking.findUnique({ where: { id } });
      if (!existingBooking) {
        return res.status(404).json({ success: false, error: "Booking not found" });
      }

      const quoteChanged = "quoteAmount" in update && String(update.quoteAmount ?? "").trim() !== String(existingBooking.quoteAmount ?? "").trim();
      if (quoteChanged) {
        const activeBalanceRequest = await prisma.stripePaymentRequest.findFirst({
          where: { bookingId: id, purpose: "BALANCE", status: { in: ["CREATING", "OPEN"] } },
        });
        if (activeBalanceRequest) {
          const proposedDue = parseCadAmount(update.quoteAmount);
          const priorPayments = await prisma.stripePaymentRequest.aggregate({
            where: { bookingId: id, status: "PAID" },
            _sum: { amountCents: true },
          });
          if (proposedDue === null || proposedDue - (priorPayments._sum.amountCents || 0) !== activeBalanceRequest.amountCents) {
            return res.status(409).json({ success: false, error: "A secure Stripe link is already open for the current balance. Let it expire or settle it before changing the quote." });
          }
        }
        const recordedPayments = await prisma.stripePaymentRequest.aggregate({
          where: { bookingId: id, status: "PAID" },
          _sum: { amountCents: true },
        });
        if ((recordedPayments._sum.amountCents || 0) > 0 && parseCadAmount(update.quoteAmount) === null) {
          return res.status(409).json({ success: false, error: "Keep a valid CAD quote while Stripe payments are recorded for this booking." });
        }
      }

      const requestedPaymentStatus = typeof update.paymentStatus === "string" ? update.paymentStatus.trim().toLowerCase() : "";
      const requestedInvoiceStatus = typeof update.invoiceStatus === "string" ? update.invoiceStatus.trim().toLowerCase() : "";
      const paymentStatusChanged = "paymentStatus" in update && requestedPaymentStatus !== String(existingBooking.paymentStatus || "").trim().toLowerCase();
      const invoiceStatusChanged = "invoiceStatus" in update && requestedInvoiceStatus !== String(existingBooking.invoiceStatus || "").trim().toLowerCase();
      const isStripeControlledPaymentState =
        (paymentStatusChanged && ["paid", "partially paid"].includes(requestedPaymentStatus)) ||
        (invoiceStatusChanged && requestedInvoiceStatus === "paid");
      if (isStripeControlledPaymentState) {
        const totalDue = parseCadAmount("quoteAmount" in update ? update.quoteAmount : existingBooking.quoteAmount);
        const stripePayments = await prisma.stripePaymentRequest.aggregate({
          where: { bookingId: id, status: "PAID" },
          _sum: { amountCents: true },
        });
        const confirmedCents = stripePayments._sum.amountCents || 0;
        const validPaidState = totalDue !== null && (
          (requestedPaymentStatus === "paid" && confirmedCents >= totalDue) ||
          (requestedPaymentStatus === "partially paid" && confirmedCents > 0 && confirmedCents < totalDue) ||
          (requestedInvoiceStatus === "paid" && confirmedCents >= totalDue)
        );
        if (!validPaidState) {
          return res.status(409).json({ success: false, error: "Payment progress is updated automatically after Stripe confirms the matching payment. Create or review a secure payment request instead." });
        }
      }

      const previousStatus = existingBooking.status as Booking["status"];
      const nextStatus = status || previousStatus;
      const history = parseStatusHistory(existingBooking.statusHistory);

      if (status && status !== previousStatus) {
        history.push({
          status,
          changedAt: new Date().toISOString(),
        } as BookingStatusHistoryEntry);
      }

      const updateData: Record<string, unknown> = {
        status: nextStatus,
        statusHistory: serializeStatusHistory(history),
      };

      if ("appointmentTime" in update) {
        const appointmentTime = cleanOptionalText(update.appointmentTime, 160);
        updateData.appointmentTime = appointmentTime;

        updateData.reminderAt=appointmentTime?getTwoHourAppointmentReminderAt(appointmentTime)||null:null;
        updateData.reminderWindow=appointmentTime?"2 hours before appointment":null;
        updateData.reminderNote=appointmentTime?buildDefaultAppointmentReminderNote({repairType:existingBooking.repairType}):null;
        if(appointmentTime!==existingBooking.appointmentTime)updateData.reminderSentAt=null;
      }
      if ("quoteAmount" in update) updateData.quoteAmount = cleanOptionalText(update.quoteAmount, 80);
      if ("quoteNotes" in update) updateData.quoteNotes = cleanOptionalText(update.quoteNotes, 1000);
      if ("invoiceStatus" in update && String(existingBooking.invoiceStatus || "").trim().toLowerCase() !== "paid") {
        updateData.invoiceStatus = cleanOptionalText(update.invoiceStatus, 80);
      }
      // Verified Stripe payment records are the source of truth. Ignore payment
      // status values in admin drafts so saving other fields cannot undo them.
      if ("staffAssigned" in update) updateData.staffAssigned = cleanOptionalText(update.staffAssigned, 120);
      if ("adminNotes" in update) updateData.adminNotes = cleanOptionalText(update.adminNotes, 1000);
      const requestedEmailOptOut = "emailOptOut" in update ? update.emailOptOut === true : undefined;

      let conflict="The request changed. Refresh and try again.";
      const outcome = await prisma.$transaction(async tx => {
        const current = await tx.booking.findUniqueOrThrow({where:{id},include:{property:true}});
        if(current.status!==previousStatus||current.appointmentTime!==existingBooking.appointmentTime||(req.body.expectedStatus&&req.body.expectedStatus!==current.status)||("expectedAppointment" in update && req.body.expectedAppointment!==(current.appointmentTime||null)))return null;
        const appointment=("appointmentTime" in update?updateData.appointmentTime:current.appointmentTime) as string|null;
        if(nextStatus==="COMPLETED" && current.status!=="COMPLETED" &&
          await tx.job.count({where:{quote:{bookingId:id},status:{notIn:["COMPLETED","CANCELLED"]}}})){
          conflict="Review the technician’s location, photo and report under Dispatch before completing this booking.";return null;
        }
        const changingTime=appointment!==current.appointmentTime || !!(appointment && nextStatus==="CONFIRMED" && req.body.timeZone && req.body.timeZone!==current.timeZone);
        if((nextStatus==="CONFIRMED"&&(current.status!==nextStatus||changingTime))||changingTime&&appointment){
          if(!appointment||!(Date.parse(appointment)>Date.now())){conflict="Choose a future appointment date and time.";return null;}
          if(req.body.timeZone){
            try{new Intl.DateTimeFormat("en-CA",{timeZone:req.body.timeZone});}catch{conflict="Select a valid time zone.";return null}
            updateData.timeZone=req.body.timeZone;
          }
        }
        if(current.visitMode === "REMOTE" && (changingTime || (nextStatus !== current.status && nextStatus !== "CANCELLED"))) {
          conflict="Open Consultations to schedule or finish a paid video assessment.";
          return null;
        }
        if(current.visitMode === "REMOTE" && ["CONFIRMED", "IN_PROGRESS"].includes(nextStatus)) {
          const consultation = await tx.remoteConsultation.findUnique({ where: { bookingId: id }, include: { quote: { select: { invoice: { select: assessmentInvoice } } } } });
          const invoice = consultation?.quote.invoice;
          if(!consultation || !consultation.meetingUrl || !appointment || consultation.scheduledAt.toISOString() !== appointment || !stripePaid(invoice)) {
            conflict="A remote assessment can be confirmed or started only after its full invoice is paid, its time is saved and a Google Meet link is added.";
            return null;
          }
        }
        const setsAppointment = "appointmentTime" in update && !!updateData.appointmentTime && updateData.appointmentTime!==current.appointmentTime;
        if(current.visitMode !== "REMOTE" && (setsAppointment || (status !== current.status && (status==="CONFIRMED" || status==="IN_PROGRESS")))) {
          conflict="On-site scheduling needs a Canadian service address. Review the property, province and postal code.";
          const p = current.property;
          if(!p && req.body.location){
            const input=regionInput.safeParse({...req.body.location,category:bookingCategory(current.repairType)});
            if(!input.success||!input.data.city||!input.data.fsa){conflict="Check the city, province and first three postal code characters. Restricted service types require review.";return null;}
            updateData.serviceProvince=input.data.province;
            updateData.city=input.data.city;
            updateData.serviceFsa=input.data.fsa;
          }
          if(!["CA","CANADA"].includes(cityKey(p?.country || current.country || "Canada"))) return null;
          const address={...current,city:p?.city||String(updateData.city||current.city||""),serviceProvince:p?.province||String(updateData.serviceProvince||current.serviceProvince||""),serviceFsa:p?.postalCode.slice(0,3)||String(updateData.serviceFsa||current.serviceFsa||""),country:p?.country||current.country};
          const assigned=current.staffAssigned && current.staffAssigned!=="Not assigned" ? current.staffAssigned : null;
          const requested=req.body.assignRichard===true;
          if(requested && (nextStatus!=="CONFIRMED" || assigned || !nearbyOwnerArea(address))){
            conflict="Assignment unavailable or changed. Refresh the booking before confirming.";return null;
          }
          const staff=requested?"Richard":updateData.staffAssigned||assigned||defaultStaff(address);
          if(staff==="Richard" && (defaultStaff(address)||nearbyOwnerArea(address))){
            const problem=await ownerSlotProblem(tx,address,new Date(appointment||Date.now()));
            if(problem){conflict=problem;return null;}
            updateData.staffAssigned="Richard";
          } else {
          const matches = await regionalTechnicians(tx,{province:p?.province || String(updateData.serviceProvince||current.serviceProvince||""),city:p?.city || String(updateData.city||current.city||""),
            fsa:p?.postalCode.slice(0,3) || String(updateData.serviceFsa||current.serviceFsa||""),category:bookingCategory(current.repairType)},appointment&&Date.parse(appointment)>Date.now()?new Date(appointment):new Date());
          if(!matches.length){conflict="No eligible technician matches this service area and date. Check the province, postal code, active coverage and technician qualifications before confirming.";return null;}
          }
        }
        const saved = await tx.booking.update({where:{id},data:updateData as any});
        if (requestedEmailOptOut !== undefined) {
          await tx.$executeRaw`UPDATE "Booking" SET "emailOptOut" = ${requestedEmailOptOut ? 1 : 0} WHERE "id" = ${id}`;
          (saved as any).emailOptOut = requestedEmailOptOut;
        }
        const notify=nextStatus!==previousStatus||changingTime&&nextStatus==="CONFIRMED";
        const notice=notify&&!saved.emailOptOut&&saved.email?.trim()?await tx.bookingNotice.create({data:{bookingId:id,status:saved.status,appointment:saved.appointmentTime}}):null;
        if(notify || requestedEmailOptOut===true){
          await tx.bookingNotice.updateMany({where:{bookingId:id,status:{startsWith:"REMINDER_"},state:"queued"},data:{state:"skipped"}});
          if(notice && saved.customerConsent && saved.status==="CONFIRMED" && saved.appointmentTime){
            for(const hours of [24,2]){
              const nextAt=new Date(Date.parse(saved.appointmentTime)-hours*3600000);
              if(nextAt.getTime()>Date.now()+30*60000)
                await tx.bookingNotice.create({data:{bookingId:id,status:"REMINDER_"+hours+"H",appointment:saved.appointmentTime,nextAt}});
            }
          }
        }
        return {saved,notice,notify};
      });
      if(!outcome)return res.status(409).json({error:conflict});
      let booking=outcome.saved;
      if (quoteChanged) {
        const recordedPayments = await prisma.stripePaymentRequest.aggregate({
          where: { bookingId: id, status: "PAID" },
          _sum: { amountCents: true },
        });
        const confirmedCents = recordedPayments._sum.amountCents || 0;
        const totalDue = parseCadAmount(booking.quoteAmount);
        if (confirmedCents > 0 && totalDue !== null) {
          const fullyPaid = confirmedCents >= totalDue;
          await prisma.booking.update({
            where: { id },
            data: {
              paymentStatus: fullyPaid ? "Paid" : "Partially paid",
              invoiceStatus: fullyPaid ? "Paid" : "Invoice sent",
            },
          });
          booking.paymentStatus = fullyPaid ? "Paid" : "Partially paid";
          booking.invoiceStatus = fullyPaid ? "Paid" : "Invoice sent";
        }
      }
      const normalizedBooking = toBooking(booking);

      if(live()&&outcome.notify&&!outcome.notice)await queueClient(booking,booking.status+":"+booking.updatedAt.toISOString()).catch(()=>console.warn("Customer push unavailable"));
      const notification=outcome.notice?await Promise.race([
        handleNotice(outcome.notice.id).catch(()=>"queued"),
        new Promise<string>(resolve=>setTimeout(()=>resolve("queued"),4000))
      ]):outcome.notify?"skipped":"unchanged";
      res.json({...normalizedBooking,notification});
    } catch (error) {
      console.error("Error updating booking:", error);
      res.status(500).json({ success: false, error: "Failed to update booking" });
    }
  });

  app.delete("/api/bookings/:id", requireAuth, async (req, res) => {
    const { id } = req.params;

    if (!id || typeof id !== "string" || id.length > 50) {
      return res.status(400).json({ success: false, error: "Invalid booking ID" });
    }

    try {
      const paymentHistory = await prisma.stripePaymentRequest.count({ where: { bookingId: id } });
      if (paymentHistory > 0) {
        return res.status(409).json({ success: false, error: "This booking has Stripe payment history and cannot be deleted. Keep it for the financial record." });
      }
      await prisma.booking.delete({
        where: { id },
      });
      return res.json({ success: true });
    } catch (error) {
      if (error && typeof error === "object" && "code" in error && error.code === "P2003") {
        return res.status(409).json({success:false,error:"A quotation references this booking."});
      }
      console.error("Booking deletion failed");
      return res.status(500).json({ success: false, error: "Failed to delete booking" });
    }
  });

  app.get("/api/stats", requireAuth, async (req, res) => {
    try {
      const [
        totalBookings,
        pendingBookings,
        confirmedBookings,
        completedBookings,
        internationalBookings,
        urgentBookings,
        todayBookings,
        thisWeekBookings,
        thisMonthBookings,
        futureReminders,
        recentBookings,
      ] = await Promise.all([
        prisma.booking.count(),
        prisma.booking.count({ where: { status: "PENDING" } }),
        prisma.booking.count({ where: { status: "CONFIRMED" } }),
        prisma.booking.count({ where: { status: "COMPLETED" } }),
        prisma.booking.count({
          where: {
            OR: [
              { requestScope: { contains: "International" } },
              { country: { notIn: ["Canada", "canada", "CA", "ca", ""] } },
            ],
          } as any,
        }),
        prisma.booking.count({
          where: {
            OR: [
              { urgency: { contains: "Urgent" } },
              { urgency: { contains: "Emergency" } },
              { urgency: { contains: "Same-day" } },
            ],
          } as any,
        }),
        prisma.booking.count({
          where: {
            createdAt: {
              gte: new Date(new Date().setHours(0, 0, 0, 0)),
            },
          },
        }),
        prisma.booking.count({
          where: {
            createdAt: {
              gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000),
            },
          },
        }),
        prisma.booking.count({
          where: {
            createdAt: {
              gte: new Date(new Date().getFullYear(), new Date().getMonth(), 1),
            },
          },
        }),
        prisma.booking.findMany({
          where: { reminderAt: {gt:new Date().toISOString()}, status:{notIn:["COMPLETED","CANCELLED"]} },
          select:{id:true,status:true,reminderAt:true,appointmentTime:true,name:true,createdAt:true,repairType:true},
          orderBy:{reminderAt:"asc"}
        }),
        prisma.booking.findMany({
        take: 5,
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          name: true,
          status: true,
          createdAt: true,
          repairType: true,
        },
        }),
      ]);
      const pendingReminders=futureReminders.filter(b=>upcoming(b))
      const dueReminderBookings=pendingReminders.length
      const recentReminderBookings=pendingReminders.slice(0,5)

      res.json({
        totalBookings,
        pendingBookings,
        confirmedBookings,
        completedBookings,
        internationalBookings,
        urgentBookings,
        todayBookings,
        thisWeekBookings,
        thisMonthBookings,
        dueReminderBookings,
        recentBookings,
        recentReminderBookings,
      });
    } catch (error) {
      console.error("Stats fetch error:", error);
      res.status(500).json({ success: false, error: "Failed to fetch statistics" });
    }
  });

  // Serve static files from dist/public in production
  const staticPath =
    process.env.NODE_ENV === "production"
      ? path.resolve(__dirname, "public")
      : path.resolve(__dirname, "..", "dist", "public");
  const indexHtmlPath = path.join(staticPath, "index.html");

  const sendIndexHtml = (res: express.Response, pagePath = "/") => {
    try {
      const html = fs.readFileSync(indexHtmlPath, "utf8");
      if (/^\/track\//i.test(pagePath)) {
        return res.type("html").send(replaceMetaContent(replacePublicUrlTokens(html), "name", "robots", "noindex, nofollow, noarchive"));
      }
      const rendered = renderIndexHtmlForPath(html, pagePath);
      if (/^\/(?:portal(?:\/|$)|admin\/portals$)/i.test(pagePath)) {
        return res.type("html").send(replaceMetaContent(rendered, "name", "robots", "noindex, nofollow, noarchive"));
      }
      res.type("html").send(rendered);
    } catch (error) {
      console.error("Failed to render index.html:", error);
      res.status(500).send("Failed to load application");
    }
  };

  const isKnownClientRoute = (pagePath: string) => {
    const normalizedPath = normalizeSeoPath(pagePath);
    return (
      normalizedPath === "/" ||
      normalizedPath === "/admin" ||
      normalizedPath === "/admin/notify" ||
      normalizedPath === "/admin/commercial" ||
      normalizedPath === "/admin/opportunities" ||
      normalizedPath === "/admin/coverage" ||
      normalizedPath === "/admin/recruitment" ||
      normalizedPath === "/request-a-repair" ||
      normalizedPath === "/material-approval" || normalizedPath === "/work-confirmation" ||
      normalizedPath === "/technician-application" ||
      normalizedPath === "/technician-policy" ||
      normalizedPath === "/service-report" ||
      normalizedPath === "/coverage" ||
      normalizedPath === "/admin/portals" ||
      normalizedPath === "/portal" ||
      normalizedPath === "/portal/login" ||
      normalizedPath === "/portal/register" ||
      normalizedPath === "/portal/invite" ||
      normalizedPath === "/portal/recover" ||
      normalizedPath === "/privacy-policy" ||
      normalizedPath === "/terms-and-conditions" ||
      normalizedPath === ghanaBranchSeoPage.path ||
      normalizedPath === "/404" ||
      normalizedPath.startsWith("/track/") ||
      resolveSeoPage(normalizedPath).path === normalizedPath
    );
  };

  app.use((req, res, next) => {
    if (
      req.path === "/admin" ||
      req.path.startsWith("/admin/") ||
      req.path === "/portal" ||
      req.path.startsWith("/portal/") ||
      req.path === "/work-confirmation" || req.path.startsWith("/work-confirmation/") ||
      req.path === "/material-approval" ||
      req.path.startsWith("/material-approval/") ||
      req.path.startsWith("/api/admin/") ||
      req.path === "/api/bookings" ||
      req.path.startsWith("/api/bookings/")
    ) {
      res.setHeader("X-Robots-Tag", "noindex, nofollow, noarchive, nosnippet");
    }

    if ((req.method === "GET" || req.method === "HEAD") && req.path.length > 1 && req.path.endsWith("/")) {
      const query = req.url.includes("?") ? req.url.slice(req.url.indexOf("?")) : "";
      return res.redirect(301, `${req.path.replace(/\/+$/, "")}${query}`);
    }

    return next();
  });

  app.get("/robots.txt", (_req, res) => {
    res.setHeader("Cache-Control", isProduction ? "public, max-age=300" : "no-cache");
    res.type("text/plain").send(renderRobotsTxt());
  });

  app.get("/sitemap.xml", (_req, res) => {
    res.setHeader("Cache-Control", isProduction ? "public, max-age=300" : "no-cache");
    res.type("application/xml").send(renderSitemapXml());
  });

  app.get("/llms.txt", (_req, res) => {
    res.setHeader("Cache-Control", isProduction ? "public, max-age=300" : "no-cache");
    res.type("text/plain").send(renderLlmsTxt());
  });

  app.get(["/security.txt", "/.well-known/security.txt"], (_req, res) => {
    res.setHeader("Cache-Control", isProduction ? "public, max-age=300" : "no-cache");
    res.type("text/plain").send(renderSecurityTxt());
  });

  const googleReviews = reviewFeed();
  app.get("/api/google-reviews", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const cursor = req.query.cursor;
    if (cursor !== undefined && typeof cursor !== "string") return res.sendStatus(400);
    const result = await googleReviews(cursor);
    if (!result) return res.status(204).end();
    return res.json(result);
  });

  app.get(["/review", "/google-review"], (_req, res) => {
    res.setHeader("Cache-Control", isProduction ? "public, max-age=3600" : "no-cache");
    return res.redirect(301, GOOGLE_REVIEW_URL);
  });

  app.get(Object.keys(seoRouteAliases), (req, res) => {
    const canonicalPath = seoRouteAliases[normalizeSeoPath(req.path)];
    if (!canonicalPath) {
      return res.status(404).send("Not found");
    }

    const query = req.url.includes("?") ? req.url.slice(req.url.indexOf("?")) : "";
    return res.redirect(301, `${canonicalPath}${query}`);
  });

  app.get("/index.html", (req, res) => {
    const query = req.url.includes("?") ? req.url.slice(req.url.indexOf("?")) : "";
    return res.redirect(301, `/${query}`);
  });

  app.use(express.static(staticPath, {
    index: false,
    maxAge: 0,
    setHeaders: (res, filePath) => {
      if (!isProduction) {
        return;
      }

      if (filePath.endsWith("index.html") || filePath.endsWith("sw.js") || filePath.endsWith("manifest.json") || filePath.endsWith("app-shell.js")) {
        res.setHeader("Cache-Control", "no-store");
      } else if (/\.(?:js|css|png|jpe?g|webp|gif|svg|ico|woff2?)$/i.test(filePath)) {
        res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
      }
    },
  }));

  // Handle client-side routing - serve index.html for all routes
  app.get("*", (req, res) => {
    res.setHeader("Cache-Control", /^\/track\//i.test(req.path) ? "private, no-store" : isProduction ? "no-store" : "no-cache");
    if (!isKnownClientRoute(req.path)) {
      res.status(404);
    }
    sendIndexHtml(res, req.originalUrl || req.url || req.path);
  });

  const port = process.env.PORT || 3000;

  const host = process.env.HOST || (isProduction ? "0.0.0.0" : "127.0.0.1");
  server.listen(Number(port), host, () => {
    scheduleStagingBackupDrill(backupWindow);
    console.log(`Server running on http://localhost:${port}/`);
  });
}

startServer().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : "Unknown startup failure";
  console.error("[FATAL] Server startup failed; application will not listen:", message);
  process.exit(1);
});
