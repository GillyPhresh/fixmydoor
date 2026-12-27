import {defaultStaff,ownerSlot} from "./montreal";
import { bookingCategory, cityKey, provinces, validFsa } from "../shared/regions";
import { regionalTechnicians } from "./regions";
export class UnavailableAppointment extends Error {}
import { createHash, randomUUID } from "crypto";
import { BookingRequest, Booking, BookingStatus, BookingStatusHistoryEntry, ManualBookingRequest } from "../shared/types";
import { prisma } from "./prisma";

const VALID_STATUSES: BookingStatus[] = ["PENDING", "CONFIRMED", "IN_PROGRESS", "COMPLETED", "CANCELLED"];
const OPTIONAL_TEXT_FIELDS = [
  "city",
  "country",
  "timeZone",
  "preferredContactMethod",
  "urgency",
  "requestScope",
  "currency",
  "dimensions",
  "quantity",
  "material",
  "color",
  "swingDirection",
  "deliveryNeeded",
  "installationNeeded",
  "budget",
] as const;
const MAX_PHOTO_COUNT = 3;
export const privatePhotoPattern = /^attachment:[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
const TWO_HOURS_MS = 2 * 60 * 60 * 1000;

function validateOptionalText(body: any, field: (typeof OPTIONAL_TEXT_FIELDS)[number], maxLength = 180) {
  return body[field] === undefined || (typeof body[field] === "string" && body[field].trim().length <= maxLength);
}

function validatePhotos(photos: unknown) {
  if (photos === undefined) {
    return true;
  }

  if (!Array.isArray(photos) || photos.length > MAX_PHOTO_COUNT) {
    return false;
  }

  return new Set(photos).size === photos.length && photos.every(photo => typeof photo === "string" && privatePhotoPattern.test(photo));
}

function parseJsonArray<T>(value: string | null | undefined, fallback: T[] = []): T[] {
  if (!value) {
    return fallback;
  }

  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : fallback;
  } catch {
    return fallback;
  }
}

export function serializeStatusHistory(history: BookingStatusHistoryEntry[]) {
  return JSON.stringify(history);
}

export function parseStatusHistory(value: string | null | undefined) {
  return parseJsonArray<BookingStatusHistoryEntry>(value);
}

export function toBooking(record: any): Booking {
  return {
    ...record,
    mailLanguage: parseStatusHistory(record.statusHistory)[0]?.mailLanguage,
    clientId: record.clientId ?? undefined,
    preferredDate: record.preferredDate ?? undefined,
    message: record.message ?? undefined,
    customerToken: record.customerToken ?? undefined,
    photos: parseJsonArray<string>(record.photos).map((_, index) => "/api/admin/bookings/" + encodeURIComponent(record.id) + "/photos/" + index),
    city: record.city ?? undefined,
    country: record.country ?? undefined,
    timeZone: record.timeZone ?? undefined,
    preferredContactMethod: record.preferredContactMethod ?? undefined,
    urgency: record.urgency ?? undefined,
    requestScope: record.requestScope ?? undefined,
    currency: record.currency ?? undefined,
    dimensions: record.dimensions ?? undefined,
    quantity: record.quantity ?? undefined,
    material: record.material ?? undefined,
    color: record.color ?? undefined,
    swingDirection: record.swingDirection ?? undefined,
    deliveryNeeded: record.deliveryNeeded ?? undefined,
    installationNeeded: record.installationNeeded ?? undefined,
    budget: record.budget ?? undefined,
    appointmentTime: record.appointmentTime ?? undefined,
    quoteAmount: record.quoteAmount ?? undefined,
    quoteNotes: record.quoteNotes ?? undefined,
    invoiceStatus: record.invoiceStatus ?? undefined,
    paymentStatus: record.paymentStatus ?? undefined,
    staffAssigned: record.staffAssigned ?? undefined,
    adminNotes: record.adminNotes ?? undefined,
    reminderAt: record.reminderAt ?? undefined,
    reminderWindow: record.reminderWindow ?? undefined,
    reminderNote: record.reminderNote ?? undefined,
    reminderSentAt: record.reminderSentAt ?? undefined,
    emailOptOut: Boolean(record.emailOptOut),
    statusHistory: parseStatusHistory(record.statusHistory),
    createdAt: record.createdAt instanceof Date ? record.createdAt.toISOString() : record.createdAt,
    updatedAt: record.updatedAt instanceof Date ? record.updatedAt.toISOString() : record.updatedAt,
  };
}

export function validateBooking(body: any): body is BookingRequest {
  const hasSubmittedAt = typeof body?.submittedAt === "string" && body.submittedAt.trim().length > 0;
  const submittedAt = hasSubmittedAt ? Date.parse(body.submittedAt) : Number.NaN;
  const submissionAgeMs = Date.now() - submittedAt;
  const hasSafeSubmissionTiming =
    hasSubmittedAt &&
    Number.isFinite(submittedAt) &&
    submissionAgeMs >= 1_200 &&
    submissionAgeMs <= 7 * 24 * 60 * 60 * 1000;
  const passedSecurityCheck =
    typeof body?.securityAnswer === "string" &&
    body.securityAnswer === "verified-customer";

  return (
    typeof body === "object" &&
    body !== null &&
    typeof body.name === "string" &&
    body.name.trim().length > 0 &&
    body.name.trim().length <= 100 &&
    typeof body.phone === "string" &&
    body.phone.trim().length > 0 &&
    body.phone.trim().length <= 35 &&
    typeof body.email === "string" &&
    body.email.trim().length > 0 &&
    body.email.trim().length <= 100 &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email.trim()) &&
    typeof body.address === "string" &&
    (body.visitMode === undefined || ["REMOTE", "ONSITE"].includes(body.visitMode)) &&
    (body.visitMode === "REMOTE" || body.address.trim().length > 0) &&
    body.address.trim().length <= 500 &&
    typeof body.repairType === "string" &&
    body.repairType.trim().length > 0 &&
    body.repairType.trim().length <= 100 &&
    (body.preferredDate === undefined || typeof body.preferredDate === "string") &&
    (body.message === undefined || (typeof body.message === "string" && body.message.length <= 1000)) &&
    (body.website === undefined || body.website === "") &&
    hasSafeSubmissionTiming &&
    passedSecurityCheck &&
    OPTIONAL_TEXT_FIELDS.every((field) => validateOptionalText(body, field)) &&
    validatePhotos(body.photos) &&
    body.customerConsent === true &&
    (body.marketingEmailOptIn === undefined || typeof body.marketingEmailOptIn === "boolean")
  );
}

export function validateBookingStatus(status: any): status is BookingStatus {
  return typeof status === "string" && VALID_STATUSES.includes(status as BookingStatus);
}

export function normalizeCall(input:unknown){
  const data = {...(input && typeof input==="object"?input:{})} as Record<string,unknown>;
  for (const [field,value] of Object.entries(data)) if(typeof value==="string") data[field]=value.trim();
  if(data.phone===undefined)data.phone="";
  if(!data.phone && data.email)data.preferredContactMethod="Email";
  if(typeof data.serviceProvince==="string") data.serviceProvince=data.serviceProvince.toUpperCase();
  if(typeof data.serviceFsa==="string"){
    const postal=data.serviceFsa.toUpperCase().replace(/[ -]/g,"");
    const fsa=/^[A-Z]\d[A-Z]\d[ABCEGHJ-NPRSTVWXYZ]\d$/.test(postal)?postal.slice(0,3):postal;
    data.serviceFsa=fsa;
    const candidates=provinces.filter(p=>validFsa(p,fsa));
    if(!data.serviceProvince&&candidates.length===1)data.serviceProvince=candidates[0];
  }
  return data;
}
export function callProblem(data:Record<string,unknown>){
  if(data.serviceFsa && (typeof data.serviceFsa!=="string"||!validFsa(String(data.serviceProvince||""),data.serviceFsa)))
    return "Check the province and postal code. Enter H3G or H3G 1H6, or leave the postal code blank.";
  for(const [field,label,max] of [["name","Customer name",100],["phone","Phone",35],["repairType","Service",100],["message","Request details",1000],["adminNotes","Notes",1000],["address","Address",500],["city","City",100]] as const){
    const v=String(data[field]??"");
    if(!v && ["name","repairType"].includes(field))return label+" is required.";
    if(v.length>max)return label+" must be "+max+" characters or fewer.";
  }
  return "Enter a phone number or a valid email address.";
}
export function validateManualBooking(body: any): body is ManualBookingRequest {
  if (!body || (body.serviceProvince && !provinces.some(p=>p===body.serviceProvince)) || (body.serviceFsa && (typeof body.serviceFsa!=="string" || !validFsa(body.serviceProvince || "",body.serviceFsa.toUpperCase())))) return false;
  const email = typeof body?.email === "string" ? body.email.trim() : "";

  return (
    typeof body === "object" &&
    body !== null &&
    typeof body.name === "string" &&
    body.name.trim().length > 0 &&
    body.name.trim().length <= 100 &&
    typeof body.phone === "string" &&
    (body.phone.trim().length > 0 || email.length > 0) &&
    body.phone.trim().length <= 35 &&
    (body.email===undefined || typeof body.email==="string") && (email === "" || (email.length <= 100 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) &&
    (body.address === undefined || (typeof body.address === "string" && body.address.trim().length <= 500)) &&
    (body.city === undefined || (typeof body.city === "string" && body.city.trim().length <= 100)) &&
    (body.country === undefined || (typeof body.country === "string" && body.country.trim().length <= 100)) &&
    (body.preferredContactMethod === undefined || (typeof body.preferredContactMethod === "string" && body.preferredContactMethod.trim().length <= 100)) &&
    (body.urgency === undefined || (typeof body.urgency === "string" && body.urgency.trim().length <= 100)) &&
    typeof body.repairType === "string" &&
    body.repairType.trim().length > 0 &&
    body.repairType.trim().length <= 100 &&
    (body.preferredDate === undefined || (typeof body.preferredDate === "string" && body.preferredDate.trim().length <= 60)) &&
    (body.appointmentTime === undefined || (typeof body.appointmentTime === "string" && body.appointmentTime.trim().length <= 160)) &&
    (body.message === undefined || (typeof body.message === "string" && body.message.length <= 1000)) &&
    (body.adminNotes === undefined || (typeof body.adminNotes === "string" && body.adminNotes.length <= 1000)) &&
    (body.customerConsent === undefined || typeof body.customerConsent === "boolean")
  );
}

function getManualReminderAt(appointmentTime?: string) {
  if (!appointmentTime) {
    return null;
  }

  const appointmentMs = Date.parse(appointmentTime);
  if (!Number.isFinite(appointmentMs)) {
    return null;
  }

  return new Date(Math.max(Date.now(), appointmentMs - TWO_HOURS_MS)).toISOString();
}

function normalizeClientKey(booking: Pick<BookingRequest, "phone" | "email">) {
  const phoneDigits = booking.phone?.replace(/\D/g, "") || "";
  const email = booking.email?.trim().toLowerCase() || "";
  return phoneDigits || email || randomUUID();
}

export function getClientIdForContact(booking: Pick<BookingRequest, "phone" | "email">) {
  const digest = createHash("sha1").update(normalizeClientKey(booking)).digest("hex").slice(0, 8).toUpperCase();
  return `FMD-C${digest}`;
}

export async function saveBooking(booking: BookingRequest, db: Pick<typeof prisma, "booking"> = prisma): Promise<Booking> {
  const statusHistory: BookingStatusHistoryEntry[] = [
    {
      status: "PENDING",
      changedAt: new Date().toISOString(),
      note: "Request received",
      mailLanguage: booking.mailLanguage==="fr"?"fr":"en",
    },
  ];

  // Sanitize inputs
  const sanitizedBooking = {
    staffAssigned:defaultStaff(booking),
    serviceProvince: booking.serviceProvince || null,
    serviceFsa: booking.serviceFsa?.toUpperCase() || null,
    visitMode: booking.visitMode ?? "ONSITE",
    clientId: getClientIdForContact(booking),
    name: booking.name.trim(),
    phone: booking.phone.trim(),
    email: booking.email.trim().toLowerCase(),
    address: booking.address.trim(),
    city: booking.city?.trim() || null,
    country: booking.country?.trim() || null,
    timeZone: booking.timeZone?.trim() || null,
    preferredContactMethod: booking.preferredContactMethod?.trim() || null,
    urgency: booking.urgency?.trim() || null,
    requestScope: booking.requestScope?.trim() || null,
    currency: booking.currency?.trim() || null,
    repairType: booking.repairType.trim(),
    preferredDate: booking.preferredDate?.trim() || null,
    message: booking.message?.trim() || null,
    customerToken: randomUUID().replace(/-/g, ""),
    photos: booking.photos?.length ? JSON.stringify(booking.photos) : null,
    dimensions: booking.dimensions?.trim() || null,
    quantity: booking.quantity?.trim() || null,
    material: booking.material?.trim() || null,
    color: booking.color?.trim() || null,
    swingDirection: booking.swingDirection?.trim() || null,
    deliveryNeeded: booking.deliveryNeeded?.trim() || null,
    installationNeeded: booking.installationNeeded?.trim() || null,
    budget: booking.budget?.trim() || null,
    customerConsent: booking.customerConsent === true,
    statusHistory: serializeStatusHistory(statusHistory),
  };

  const result = await db.booking.create({
    data: sanitizedBooking as any,
  });

  return toBooking(result);
}

export async function saveManualBooking(booking: ManualBookingRequest): Promise<Booking & {customerId:string|null}> {
  const appointmentTime = booking.appointmentTime?.trim() || null;
  const reminderAt = getManualReminderAt(appointmentTime || undefined);
  const statusHistory: BookingStatusHistoryEntry[] = [
    {
      status: "PENDING",
      changedAt: new Date().toISOString(),
      note: booking.phone ? "Manual phone request entered by admin" : "Email request entered by admin",
    },
  ];

  const result = await prisma.$transaction(async tx=>{
    if(appointmentTime) {
      const date = new Date(appointmentTime);
      if (!Number.isFinite(date.valueOf()) || !["CA","CANADA"].includes(cityKey(booking.country || "Canada")) || (defaultStaff(booking)?!await ownerSlot(tx,booking,date):!(await regionalTechnicians(tx,{
        province:booking.serviceProvince || "",fsa:booking.serviceFsa || "",city:booking.city || "",category:bookingCategory(booking.repairType)
      },new Date(Math.max(Date.now(),date.valueOf())))).length)) throw new UnavailableAppointment();
    }
    // A phone match alone must never expose a booking to an existing portal.
    const customer = await tx.customer.create({data:{
      name: booking.name.trim(), category:"Individual",
      email: booking.email?.trim().toLowerCase() || "", phone: booking.phone.trim(),
      preferredContactMethod:booking.preferredContactMethod?.trim() || "Phone call", notes:""
    }});
    return tx.booking.create({
    data: {
      staffAssigned:defaultStaff(booking),customerId:customer.id,
      serviceProvince:booking.serviceProvince || null,serviceFsa:booking.serviceFsa?.toUpperCase() || null,
      name: booking.name.trim(),
      clientId: getClientIdForContact({ phone: booking.phone, email: booking.email || "" }),
      phone: booking.phone.trim(),
      email: booking.email?.trim().toLowerCase() || "",
      address: booking.address?.trim() || "Address not confirmed",
      city: booking.city?.trim() || null,
      country: booking.country?.trim() || "Canada",
      preferredContactMethod: booking.preferredContactMethod?.trim() || "Phone call",
      urgency: booking.urgency?.trim() || null,
      requestScope: booking.phone ? "Manual phone request" : "Manual email request",
      repairType: booking.repairType.trim(),
      preferredDate: booking.preferredDate?.trim() || null,
      message: booking.message?.trim() || null,
      customerToken: randomUUID().replace(/-/g, ""),
      customerConsent: booking.customerConsent === true,
      appointmentTime,
      adminNotes: booking.adminNotes?.trim() || "Entered by management.",
      reminderAt,
      reminderWindow: reminderAt ? "2 hours before appointment" : null,
      reminderNote: reminderAt ? `About 2 hours left to go and do the ${booking.repairType.trim()} job. Check the customer details, route, tools, and parts before leaving.` : null,
      statusHistory: serializeStatusHistory(statusHistory),
    } as any,
  });
  });
  return {...toBooking(result),customerId:result.customerId};
}
