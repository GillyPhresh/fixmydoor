import {packageTerms,localizedScope} from "../shared/service-prices";
import { postTransactionalEmail } from "./transactional-email";
import nodemailer from "nodemailer";
import { setDefaultResultOrder } from "node:dns";
import { existsSync } from "fs";
import { resolve } from "path";
import {bookingMail,card,escapeMail,localStamp,type PaymentView} from "./mail-design";
async function paymentFor(booking: Booking):Promise<PaymentView>{
 try{return await (await import("./service-desk")).mailPayment(booking.id)}
 catch{console.warn("Payment status unavailable for email");return {kind:"unknown"}}
}
import type { Booking, BookingStatus } from "../shared/types";
import { formatBookingDisplayId } from "../shared/booking-code";

interface EmailConfig {
  host: string;
  port: number;
  secure: boolean;
  auth: {
    user: string;
    pass: string;
  };
  from: string;
}

interface EmailRuntimeStatus {
  configured: boolean;
  verified: boolean;
  provider: "resend" | "smtp" | "none";
  host: string;
  port: number | null;
  secure: boolean;
  smtpUser: string;
  resendConfigured: boolean;
  resendFrom: string;
  from: string;
  businessEmail: string;
  adminEmail: string;
  publicBaseUrl: string;
  adminDashboardUrl: string;
  missing: string[];
  lastVerifyError: string;
  lastSendError: string;
  initializedAt: string;
}

const DEFAULT_BUSINESS_EMAIL = "booking@fixmydoor.ca";
const DEFAULT_FROM_EMAIL = "FixMyDoor Services <booking@fixmydoor.ca>";
const DEFAULT_PUBLIC_SITE_URL = "https://www.fixmydoor.ca";
const GOOGLE_REVIEW_URL = "https://g.page/r/CeZinY_kV0VcEAE/review";
const LOGO_CID = "fixmydoor-logo";
const EMAIL_LOGO_CARD_STYLE = "background:#ffffff; background-color:#ffffff; border:1px solid #ead8bf; border-radius:22px; padding:14px 22px; margin:0 auto 14px; box-shadow:0 14px 32px rgba(0,0,0,0.16);";
const EMAIL_LOGO_IMG_STYLE = "display:block; width:220px; max-width:100%; height:auto; margin:0 auto;";

try {
  setDefaultResultOrder("ipv4first");
} catch {
  // Older runtimes can ignore this; the transport also requests IPv4 explicitly.
}

function normalizeEnvValue(value?: string) {
  const trimmed = (value || "").trim();
  if (!trimmed) {
    return "";
  }

  const quote = trimmed[0];
  if ((quote === `"` || quote === `'`) && trimmed.endsWith(quote)) {
    return trimmed.slice(1, -1).trim();
  }

  return trimmed;
}

function normalizeSmtpPassword(value: string, host: string) {
  return /gmail|googlemail/i.test(host) ? value.replace(/\s+/g, "") : value;
}

function inferSmtpHost(user: string, host: string) {
  if (host) {
    return host;
  }

  const normalizedUser = user.toLowerCase();
  if (/@(?:gmail|googlemail)\.com$/.test(normalizedUser)) {
    return "smtp.gmail.com";
  }
  if (/@(?:outlook|hotmail|live)\.com$/.test(normalizedUser)) {
    return "smtp.office365.com";
  }

  return "";
}

function maskEmail(value: string) {
  const [name, domain] = value.split("@");
  if (!name || !domain) {
    return value ? "configured" : "";
  }

  return `${name.slice(0, 2)}***@${domain}`;
}

function summarizeEmailError(error: unknown) {
  const rawError = error as any;
  const pieces = [
    rawError?.code,
    rawError?.command,
    rawError?.responseCode ? `response ${rawError.responseCode}` : "",
    rawError?.message || String(error || ""),
  ].filter(Boolean);

  return pieces.join(" | ").replace(/\s+/g, " ").slice(0, 320);
}

function getBusinessEmail() {
  return normalizeEnvValue(process.env.BUSINESS_EMAIL) || normalizeEnvValue(process.env.ADMIN_EMAIL) || DEFAULT_BUSINESS_EMAIL;
}

function getOutboundFromEmail() {
  return normalizeEnvValue(process.env.RESEND_FROM_EMAIL) || normalizeEnvValue(process.env.FROM_EMAIL) || DEFAULT_FROM_EMAIL;
}

function getCustomerEmailMetadata(type: "booking" | "status" | "review" | "broadcast" | "test" | "consultation", referenceId?: string) {
  const businessEmail = getBusinessEmail();
  const safeReference = sanitizeSingleLine(referenceId || `${Date.now()}`, 80).replace(/[^a-zA-Z0-9_-]/g, "-");
  const category = type === "broadcast" ? "promotions" : "updates";

  return {
    headers: {
      "X-Entity-Ref-ID": `fixmydoor-${type}-${safeReference}`,
      "X-FixMyDoor-Email-Type": type,
      "X-FixMyDoor-Inbox-Category": category,
      "X-Auto-Response-Suppress": "OOF, AutoReply",
      "List-Unsubscribe": `<mailto:${businessEmail}?subject=Unsubscribe%20FixMyDoor%20Services>`,
    },
    tags: [
      { name: "business", value: "fixmydoor" },
      { name: "email_type", value: type },
      { name: "inbox_goal", value: category },
    ],
  };
}

function splitCustomerName(name?: string) {
  const parts = sanitizeSingleLine(name || "", 100).split(/\s+/).filter(Boolean);
  return {
    firstName: parts[0] || "",
    lastName: parts.length > 1 ? parts.slice(1).join(" ") : "",
  };
}

function parseEnvIdList(value?: string) {
  return normalizeEnvValue(value)
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean)
    .map((id) => ({ id }));
}

function isEnabledEnv(value?: string) {
  return /^(1|true|yes|on)$/i.test(normalizeEnvValue(value));
}

function getResendContactProperties(booking: Booking) {
  const bookingDisplayId = formatBookingDisplayId(booking);
  return {
    client_id: booking.clientId || "",
    booking_id: bookingDisplayId,
    latest_booking_status: booking.status,
    latest_service: booking.repairType || "",
    city: booking.city || "",
    country: booking.country || "",
    preferred_contact_method: booking.preferredContactMethod || "",
    source: "fixmydoor.ca",
  };
}

function getResendEventPayload(booking: Booking, extra: Record<string, string | number | boolean> = {}) {
  return {
    booking_id: formatBookingDisplayId(booking),
    client_id: booking.clientId || "",
    service: booking.repairType || "",
    status: booking.status,
    city: booking.city || "",
    country: booking.country || "",
    preferred_contact_method: booking.preferredContactMethod || "",
    email_opt_out: booking.emailOptOut === true,
    ...extra,
  };
}

function normalizePublicUrl(value?: string) {
  const rawValue = normalizeEnvValue(value);
  if (!rawValue) {
    return "";
  }

  const withProtocol = /^https?:\/\//i.test(rawValue) ? rawValue : `https://${rawValue}`;

  try {
    const url = new URL(withProtocol);
    const hostname = url.hostname.toLowerCase();
    const isLocalHost = hostname === "localhost" || hostname === "127.0.0.1" || hostname === "0.0.0.0" || hostname === "::1";

    if (process.env.NODE_ENV === "production" && isLocalHost) {
      return "";
    }

    return url.origin.replace(/\/+$/, "");
  } catch {
    return "";
  }
}

function getRailwayPublicBaseUrl() {
  const railwayDomain = normalizeEnvValue(process.env.RAILWAY_PUBLIC_DOMAIN);
  return railwayDomain ? normalizePublicUrl(railwayDomain) : "";
}

export function getPublicBaseUrl() {
  const adminRoot = normalizeEnvValue(process.env.ADMIN_URL).replace(/\/admin\/?$/, "");
  return (
    normalizePublicUrl(process.env.PUBLIC_SITE_URL) ||
    normalizePublicUrl(process.env.VITE_PUBLIC_SITE_URL) ||
    normalizePublicUrl(adminRoot) ||
    getRailwayPublicBaseUrl() ||
    (process.env.NODE_ENV === "production" ? DEFAULT_PUBLIC_SITE_URL : "http://localhost:3000")
  ).replace(/\/+$/, "");
}

export function getAdminDashboardUrl() {
  const configuredAdminUrl = normalizePublicUrl(process.env.ADMIN_URL);

  if (configuredAdminUrl) {
    return `${configuredAdminUrl.replace(/\/admin\/?$/, "")}/admin`;
  }

  return `${getPublicBaseUrl()}/admin`;
}

function getBookingMapQuery(booking: Booking) {
  return [booking.address, booking.city, booking.country].filter(Boolean).join(", ");
}

function getGoogleMapsUrl(booking: Booking) {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(getBookingMapQuery(booking))}`;
}

function escapeHtml(value: unknown) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function cleanSubjectValue(value: string) {
  return value.replace(/[\r\n]+/g, " ").trim();
}

function sanitizeSingleLine(value: string, maxLength = 120) {
  return cleanSubjectValue(String(value || "")).slice(0, maxLength);
}

function cleanBodyText(value: string, maxLength = 1000) {
  return String(value || "").replace(/\r/g, "").trim().slice(0, maxLength);
}

function displayValue(value?: string | null, fallback = "Not specified") {
  return value ? escapeHtml(value) : fallback;
}

function getLogoAttachment() {
  const candidates = [
    resolve(process.cwd(), "client/public/email-mark-v1.png"),
    resolve(process.cwd(), "dist/public/email-mark-v1.png"),
  ];
  const logoPath = candidates.find((candidate) => existsSync(candidate));

  return logoPath
    ? {
        filename: "fixmydoor-logo.png",
        path: logoPath,
        cid: LOGO_CID,
      }
    : undefined;
}

function renderEmailLogo(logoAttachment: ReturnType<typeof getLogoAttachment>, options: { marginBottom?: string; textSize?: string; hosted?: boolean } = {}) {
  const marginBottom = options.marginBottom ?? "14px";
  const textSize = options.textSize ?? "30px";
  const logoSrc = options.hosted ? `${getPublicBaseUrl()}/email-mark-v1.png` : `cid:${LOGO_CID}`;
  const content = logoAttachment || options.hosted
    ? `<img src="${logoSrc}" alt="FixMyDoor" width="220" style="${EMAIL_LOGO_IMG_STYLE} background:#ffffff; background-color:#ffffff;" />`
    : `<span style="display:block; color:#6B4423; font-size:${textSize}; font-weight:800; line-height:1.1;">FixMyDoor Services</span>`;

  return `
    <table role="presentation" align="center" cellpadding="0" cellspacing="0" border="0" bgcolor="#ffffff" style="${EMAIL_LOGO_CARD_STYLE} margin-bottom:${marginBottom};">
      <tr>
        <td align="center" bgcolor="#ffffff" style="background:#ffffff; background-color:#ffffff; border-radius:22px;">
          ${content}
        </td>
      </tr>
    </table>
  `;
}

async function sendMailWithRetry(transporter: any, options: Record<string, unknown>, label: string, onError?: (error: unknown) => void) {
  let lastError: unknown;

  for (let attempt = 1; attempt <= 2; attempt += 1) {
    try {
      await transporter.sendMail(options);
      if (attempt > 1) {
        console.log(`${label} email sent after retry`);
      }
      return true;
    } catch (error) {
      lastError = error;
      console.error(`${label} email attempt ${attempt} failed:`, error);
      await new Promise((resolve) => setTimeout(resolve, 900));
    }
  }

  console.error(`${label} email failed after retry:`, lastError);
  onError?.(lastError);
  return false;
}

function getPhotoAttachments(booking: Booking) {
  return (booking.photos || [])
    .map((photo, index) => {
      const match = photo.match(/^data:(image\/(?:png|jpe?g|webp));base64,(.+)$/i);
      if (!match) {
        return null;
      }

      const extension = match[1].includes("png") ? "png" : match[1].includes("webp") ? "webp" : "jpg";
      return {
        filename: `booking-photo-${index + 1}.${extension}`,
        content: Buffer.from(match[2], "base64"),
        contentType: match[1],
      };
    })
    .filter(Boolean);
}

function getReviewJobLabel(repairType?: string) {
  const value = (repairType || "").toLowerCase();
  if (/lock|rekey|serrurier|barillet/.test(value)) {
    return "door lock or rekeying service";
  }
  if (/furniture|cabinet|drawer|chair|sofa|meuble|armoire/.test(value)) {
    return "furniture or cabinet service";
  }
  if (/install|entry|fitting|purchase|buy|porte/.test(value)) {
    return "door installation or sourcing service";
  }
  if (/hardware|hinge|handle|closer|quincaillerie|charni/.test(value)) {
    return "door or furniture hardware service";
  }
  return "door, lock, furniture, or hardware service";
}

class EmailService {
  private transporter: any | null = null;
  private config: EmailConfig | null = null;
  private verified = false;
  private resendVerified = false;
  private lastVerifyError = "";
  private lastSendError = "";
  private initializedAt = "";

  private getResendApiKey() {
    return normalizeEnvValue(process.env.RESEND_API_KEY);
  }

  private getResendAudienceId() {
    return normalizeEnvValue(process.env.RESEND_AUDIENCE_ID);
  }

  private getResendFrom() {
    return getOutboundFromEmail();
  }

  private canUseResend() {
    return Boolean(this.getResendApiKey() && this.getResendFrom());
  }

  private canSendEmail() {
    return this.canUseResend() || Boolean(this.transporter && this.config);
  }

  initialize() {
    this.initializedAt = new Date().toISOString();
    this.verified = false;
    this.resendVerified = false;
    this.lastVerifyError = "";
    this.lastSendError = "";

    if (this.canUseResend()) {
      // A configured key alone does not confirm sender verification.
      console.log("Email service configured for Resend HTTPS delivery.");
      if (isEnabledEnv(process.env.RESEND_SETUP_AUTOMATION_EVENTS)) {
        this.ensureResendAutomationEvents().catch((error) => {
          console.warn("Resend automation event setup skipped:", summarizeEmailError(error));
        });
      }
    }

    const rawHost = normalizeEnvValue(process.env.SMTP_HOST);
    const user = normalizeEnvValue(process.env.SMTP_USER);
    const host = inferSmtpHost(user, rawHost);
    const port = parseInt(normalizeEnvValue(process.env.SMTP_PORT) || (/gmail/i.test(host) ? "465" : "587"), 10);
    const pass = normalizeSmtpPassword(normalizeEnvValue(process.env.SMTP_PASS), host);
    const from = normalizeEnvValue(process.env.FROM_EMAIL) || `FixMyDoor Services <${user}>`;

    if (!host || !user || !pass) {
      this.transporter = null;
      this.config = null;
      if (!this.canUseResend()) {
        this.lastVerifyError = "Email service is not configured. Set RESEND_API_KEY and RESEND_FROM_EMAIL in Railway, or set SMTP_USER and SMTP_PASS on a Railway plan that supports SMTP.";
        console.warn(this.lastVerifyError);
      }
      return this.canUseResend();
    }

    this.config = {
      host,
      port,
      secure: port === 465,
      auth: { user, pass },
      from,
    };

    this.transporter = nodemailer.createTransport({
      ...this.config,
      family: 4,
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 15000,
      tls: {
        servername: host,
      },
    });
    this.transporter.verify().then(
      () => {
        this.verified = true;
        this.lastVerifyError = "";
        console.log("Email service verified and ready.");
      },
      (error: unknown) => {
        this.verified = false;
        this.lastVerifyError = summarizeEmailError(error);
        console.error("Email service verification failed:", error);
      },
    );
    return true;
  }

  getStatus(): EmailRuntimeStatus {
    const rawHost = normalizeEnvValue(process.env.SMTP_HOST);
    const user = normalizeEnvValue(process.env.SMTP_USER);
    const host = this.config?.host || inferSmtpHost(user, rawHost);
    const pass = normalizeEnvValue(process.env.SMTP_PASS);
    const resendApiKey = this.getResendApiKey();
    const resendFrom = this.getResendFrom();
    const resendConfigured = Boolean(resendApiKey && resendFrom);
    const provider = resendConfigured ? "resend" : this.transporter && this.config ? "smtp" : "none";
    const missing = [
      resendApiKey && !resendFrom ? "RESEND_FROM_EMAIL" : "",
      !resendApiKey && !host ? "SMTP_HOST" : "",
      !resendApiKey && !user ? "SMTP_USER" : "",
      !resendApiKey && !pass ? "SMTP_PASS" : "",
    ].filter(Boolean);

    return {
      configured: Boolean(resendConfigured || (this.transporter && this.config && missing.length === 0)),
      verified: provider === "resend" ? this.resendVerified : this.verified,
      provider,
      host,
      port: this.config?.port || null,
      secure: Boolean(this.config?.secure),
      smtpUser: maskEmail(user),
      resendConfigured,
      resendFrom: resendFrom ? "configured" : "",
      from: this.config?.from || "",
      businessEmail: getBusinessEmail(),
      adminEmail: normalizeEnvValue(process.env.ADMIN_EMAIL) || getBusinessEmail(),
      publicBaseUrl: getPublicBaseUrl(),
      adminDashboardUrl: getAdminDashboardUrl(),
      missing,
      lastVerifyError: provider === "resend" ? "" : this.lastVerifyError,
      lastSendError: this.lastSendError,
      initializedAt: this.initializedAt,
    };
  }

  private getProviderName() {
    return this.canUseResend() ? "resend" : "smtp";
  }

  private async sendViaResend(options: Record<string, any>, label: string, onError?: (error: unknown) => void) {
    const apiKey = this.getResendApiKey();
    const from = this.getResendFrom();
    if (!apiKey || !from) {
      const error = new Error("Resend is missing RESEND_API_KEY or RESEND_FROM_EMAIL.");
      this.lastSendError = summarizeEmailError(error);
      onError?.(error);
      return false;
    }

    try {
      const attachments = (options.attachments || [])
        .filter((attachment: any) => attachment && !attachment.cid && attachment.filename && attachment.content)
        .map((attachment: any) => ({
          filename: attachment.filename,
          content: Buffer.isBuffer(attachment.content)
            ? attachment.content.toString("base64")
            : String(attachment.content),
        }));
      const { status, body: responseBody } = await postTransactionalEmail(apiKey, {
          from,
          to: Array.isArray(options.to) ? options.to : [options.to],
          reply_to: options.replyTo,
          subject: options.subject,
          html: options.html,
          text: options.text,
          headers: options.headers,
          tags: options.tags,
          attachments: attachments.length ? attachments : undefined,
      },fetch,undefined,options.noticeId);

      if (status === 403 && /domain is not verified/i.test(responseBody) && this.verified && this.transporter && this.config) {
        this.resendVerified = false;
        this.lastSendError = "Resend sender domain requires verification.";
        return sendMailWithRetry(this.transporter, { ...options, from: this.config.from }, label, onError);
      }
      if (status < 200 || status >= 300) {
        throw new Error(`Resend HTTP ${status}`);
      }

      this.resendVerified = true;
      this.lastSendError = "";
      console.log(`${label} email sent with Resend.`);
      return true;
    } catch (error) {
      this.resendVerified = false;
      this.lastSendError = summarizeEmailError(error);
      console.error(`${label} email failed with Resend:`, this.lastSendError);
      onError?.(error);
      return false;
    }
  }

  private async resendRequest(path: string, body: Record<string, unknown>, label: string, method = "POST") {
    const apiKey = this.getResendApiKey();
    if (!apiKey) {
      return false;
    }

    const response = await fetch(`https://api.resend.com${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });
    const responseBody = await response.text();

    if (!response.ok) {
      throw new Error(`${label} failed with Resend ${response.status}: ${responseBody.slice(0, 260)}`);
    }

    return true;
  }

  async ensureResendAutomationEvents() {
    if (!this.canUseResend()) {
      return false;
    }

    const events = [
      "fixmydoor.booking_created",
      "fixmydoor.status_updated",
      "fixmydoor.job_completed",
      "fixmydoor.email_stopped",
    ];
    const schema = {
      booking_id: "string",
      client_id: "string",
      service: "string",
      status: "string",
      city: "string",
      country: "string",
      preferred_contact_method: "string",
      email_opt_out: "boolean",
    };

    await Promise.all(events.map(async (eventName) => {
      try {
        await this.resendRequest("/events", { name: eventName, schema }, `Create ${eventName}`);
      } catch (error) {
        const message = summarizeEmailError(error);
        if (!/already|exist|duplicate|409/i.test(message)) {
          throw error;
        }
      }
    }));

    return true;
  }

  async syncResendContactForBooking(booking: Booking) {
    return false;
  }

  async sendResendAutomationEvent(event: "fixmydoor.booking_created" | "fixmydoor.status_updated" | "fixmydoor.job_completed" | "fixmydoor.email_stopped", booking: Booking, extra: Record<string, string | number | boolean> = {}) {
    return false;
  }

  private async sendEmail(options: Record<string, any>, label: string, onError?: (error: unknown) => void) {
    if (this.canUseResend()) {
      return this.sendViaResend(options, label, onError);
    }

    if (!this.transporter || !this.config) {
      console.warn("Email service not initialized");
      return false;
    }

    return sendMailWithRetry(this.transporter, options, label, onError);
  }

  async sendPortalInvitation(to: string, invitationUrl: string, kind: "CUSTOMER" | "TECHNICIAN" | "ORGANIZATION") {
    if (!this.canSendEmail()) return false;
    let link: URL;
    try {
      link = new URL(invitationUrl);
      if (link.origin !== getPublicBaseUrl() || link.pathname !== "/portal/invite" || !/^[A-Za-z0-9_-]{40,100}$/.test(link.hash.slice(1))) return false;
    } catch {
      return false;
    }
    const roleName = kind === "TECHNICIAN" ? "technician" : kind === "ORGANIZATION" ? "business" : "customer";
    const safeUrl = link.toString().replace(/&/g, "&amp;").replace(/\"/g, "&quot;");
    const html = `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;color:#392c23"><h1>FixMyDoor Services portal</h1><p>You have been invited to activate your ${roleName} portal access.</p><p>This single-use link expires in 48 hours. If you were not expecting it, you can ignore this email.</p><p><a href="${safeUrl}" style="display:inline-block;padding:12px 18px;background:#654526;color:#fff;border-radius:8px;text-decoration:none">Activate portal access</a></p><p>If the button does not work, open the link directly in your browser.</p></div>`;
    return this.sendEmail({
      to,
      from: getOutboundFromEmail(),
      subject: "Activate your FixMyDoor Services portal access",
      text: `You have been invited to activate your FixMyDoor Services ${roleName} portal. This single-use link expires in 48 hours: ${link.toString()}`,
      html,
    }, "Portal invitation");
  }

  async sendPortalPasswordReset(to: string, resetUrl: string) {
    if (!this.canSendEmail()) return false;
    let link: URL;
    try {
      link = new URL(resetUrl);
      if (link.origin !== getPublicBaseUrl() || link.pathname !== "/portal/recover" || !/^[A-Za-z0-9_-]{40,100}$/.test(link.hash.slice(1))) return false;
    } catch {
      return false;
    }
    const safeUrl = link.toString().replace(/&/g, "&amp;").replace(/\"/g, "&quot;");
    const html = `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;color:#392c23"><h1>FixMyDoor Services portal</h1><p>A password reset was requested for this account.</p><p>This single-use link expires in 30 minutes. If you did not request it, you can ignore this email.</p><p><a href="${safeUrl}">Reset portal password</a></p></div>`;
    return this.sendEmail({
      to,
      from: getOutboundFromEmail(),
      subject: "Reset your FixMyDoor Services portal password",
      text: `A password reset was requested for your FixMyDoor Services portal. This single-use link expires in 30 minutes: ${link.toString()}`,
      html,
    }, "Portal password reset");
  }


  async sendPaymentRequest(booking: Booking, amountCents: number, purpose: string, checkoutUrl: string | null) {
    if (!this.canSendEmail() || !booking.email?.trim() || !checkoutUrl) return false;
    let paymentUrl: URL;
    try {
      paymentUrl = new URL(checkoutUrl);
    } catch {
      return false;
    }
    if (paymentUrl.protocol !== "https:" || paymentUrl.hostname !== "checkout.stripe.com") return false;

    const amount = new Intl.NumberFormat("en-CA", { style: "currency", currency: "CAD" }).format(amountCents / 100);
    const reference = formatBookingDisplayId(booking);
    const label = purpose === "ASSESSMENT" ? "Inspection or assessment" : "Service balance";
    const creditNote = purpose === "ASSESSMENT" ? "Any paid assessment fee will be credited toward the saved final service balance." : "";
    const useResend = this.getProviderName() === "resend";
    const logoAttachment = useResend ? undefined : getLogoAttachment();
    const logoHtml = renderEmailLogo(logoAttachment, { hosted: useResend });
    const safeLink = escapeHtml(paymentUrl.toString());
    const html = `
      <div style="font-family:Arial,sans-serif;max-width:620px;margin:0 auto;background:#fffaf2;border:1px solid #ead8bf;border-radius:20px;overflow:hidden;color:#35251b;">
        <div style="background:#3d2113;padding:22px;text-align:center;">${logoHtml}<p style="margin:0;color:#f7efe4;font-size:13px;">A secure payment request for your FixMyDoor service</p></div>
        <div style="padding:24px;">
          <h1 style="margin:0 0 12px;color:#6b2b12;font-size:25px;">Your payment link is ready</h1>
          <p style="font-size:16px;line-height:1.6;">Hello ${escapeHtml(booking.name)},</p>
          <p style="font-size:16px;line-height:1.6;">Following your conversation with our team, we prepared a secure Stripe checkout for the service below. You can review the amount and payment methods on Stripe before paying.</p>
          <div style="margin:20px 0;padding:18px;background:#fff;border:1px solid #ead8bf;border-radius:14px;">
            <p style="margin:0 0 8px;"><strong>Service:</strong> ${escapeHtml(booking.repairType)}</p>
            <p style="margin:0 0 8px;"><strong>Payment:</strong> ${escapeHtml(label)}</p>
            <p style="margin:0 0 8px;"><strong>Amount (CAD):</strong> ${escapeHtml(amount)}</p>
            <p style="margin:0;"><strong>Reference:</strong> ${escapeHtml(reference)}</p>
          </div>
          ${creditNote ? `<p style="font-size:14px;line-height:1.6;">${escapeHtml(creditNote)}</p>` : ""}
          <p style="text-align:center;margin:24px 0;"><a href="${safeLink}" style="display:inline-block;background:#c73708;color:#fff;padding:14px 22px;border-radius:10px;text-decoration:none;font-weight:700;">Review and pay securely</a></p>
          <p style="font-size:13px;line-height:1.6;color:#6b584b;">This secure link expires in about 23 hours. FixMyDoor will update your payment status after Stripe confirms the payment. If you have questions or need the link again, reply to this email or contact us at <a href="mailto:${escapeHtml(getBusinessEmail())}" style="color:#a9330c;">${escapeHtml(getBusinessEmail())}</a> or +1 (438) 347-1823.</p>
          <p style="font-size:13px;line-height:1.6;color:#6b584b;">For your security, never send card details by email, text, or phone.</p>
          <p style="margin-top:22px;">Thank you,<br><strong>FixMyDoor Services</strong></p>
        </div>
      </div>`;
    try {
      return await this.sendEmail({
        from: this.config?.from,
        to: booking.email.trim().toLowerCase(),
        replyTo: getBusinessEmail(),
        subject: `Secure FixMyDoor payment request · ${reference}`,
        html,
          text: `Hello ${booking.name},\n\nFollowing your conversation with FixMyDoor Services, your ${label.toLowerCase()} for ${booking.repairType} is ready. Amount (CAD): ${amount}. Reference: ${reference}.${creditNote ? `\n\n${creditNote}` : ""}\n\nReview and pay securely: ${paymentUrl.toString()}\n\nThe link expires in about 23 hours. Your payment status updates after Stripe confirms payment. Never send card details by email, text, or phone.\n\nFixMyDoor Services | +1 (438) 347-1823 | ${getBusinessEmail()}`,
        ...getCustomerEmailMetadata("booking", reference),
        attachments: logoAttachment ? [logoAttachment] : undefined,
      }, "Stripe payment request email", (error) => {
        this.lastSendError = summarizeEmailError(error);
      });
    } catch (error) {
      this.lastSendError = summarizeEmailError(error);
      return false;
    }
  }

  async sendPaymentConfirmation(booking: Booking, amountCents: number, purpose: string) {
    if (!this.canSendEmail() || !booking.email?.trim()) return false;
    const amount = new Intl.NumberFormat("en-CA", { style: "currency", currency: "CAD" }).format(amountCents / 100);
    const reference = formatBookingDisplayId(booking);
    const label = purpose === "ASSESSMENT" ? "Inspection or assessment" : "Service balance";
    const creditNote = purpose === "ASSESSMENT" ? "Your paid assessment fee will be credited toward the saved final service balance." : "";
    const trackingUrl = booking.customerToken ? `${getPublicBaseUrl()}/track/${encodeURIComponent(booking.customerToken)}` : "";
    const useResend = this.getProviderName() === "resend";
    const logoAttachment = useResend ? undefined : getLogoAttachment();
    const logoHtml = renderEmailLogo(logoAttachment, { hosted: useResend });
    const html = `
      <div style="font-family:Arial,sans-serif;max-width:620px;margin:0 auto;background:#fffaf2;border:1px solid #ead8bf;border-radius:20px;overflow:hidden;color:#35251b;">
        <div style="background:#3d2113;padding:22px;text-align:center;">${logoHtml}<p style="margin:0;color:#f7efe4;font-size:13px;">Payment received by FixMyDoor Services</p></div>
        <div style="padding:24px;">
          <h1 style="margin:0 0 12px;color:#6b2b12;font-size:25px;">Thank you — your payment is confirmed</h1>
          <p style="font-size:16px;line-height:1.6;">Hello ${escapeHtml(booking.name)}, Stripe has confirmed your payment. Your FixMyDoor service request remains available in your customer tracking page.</p>
          <div style="margin:20px 0;padding:18px;background:#fff;border:1px solid #ead8bf;border-radius:14px;">
            <p style="margin:0 0 8px;"><strong>Service:</strong> ${escapeHtml(booking.repairType)}</p>
            <p style="margin:0 0 8px;"><strong>Payment:</strong> ${escapeHtml(label)}</p>
            <p style="margin:0 0 8px;"><strong>Amount received (CAD):</strong> ${escapeHtml(amount)}</p>
            <p style="margin:0;"><strong>Reference:</strong> ${escapeHtml(reference)}</p>
          </div>
          ${trackingUrl ? `<p style="text-align:center;margin:24px 0;"><a href="${escapeHtml(trackingUrl)}" style="display:inline-block;background:#c73708;color:#fff;padding:14px 22px;border-radius:10px;text-decoration:none;font-weight:700;">View your service request</a></p>` : ""}
          ${creditNote ? `<p style="font-size:14px;line-height:1.6;">${escapeHtml(creditNote)}</p>` : ""}
          <p style="font-size:14px;line-height:1.6;color:#6b584b;">This email confirms payment only. Our team will contact you about scheduling or the next step if anything remains to be arranged.</p>
          <p style="margin-top:22px;">Thank you,<br><strong>FixMyDoor Services</strong></p>
        </div>
      </div>`;
    try {
      return await this.sendEmail({
        from: this.config?.from,
        to: booking.email.trim().toLowerCase(),
        replyTo: getBusinessEmail(),
        subject: `Payment confirmed · ${reference} · FixMyDoor Services`,
        html,
        text: `Hello ${booking.name}, Stripe has confirmed your FixMyDoor Services payment.\n\nService: ${booking.repairType}\nPayment: ${label}\nAmount received (CAD): ${amount}\nReference: ${reference}${trackingUrl ? `\nTrack your request: ${trackingUrl}` : ""}${creditNote ? `\n\n${creditNote}` : ""}\n\nThis email confirms payment only. Our team will contact you about scheduling or the next step if needed.\n\nFixMyDoor Services | +1 (438) 347-1823 | ${getBusinessEmail()}`,
        ...getCustomerEmailMetadata("booking", `${reference}-payment`),
        attachments: logoAttachment ? [logoAttachment] : undefined,
      }, "Stripe payment confirmation email", (error) => {
        this.lastSendError = summarizeEmailError(error);
      });
    } catch (error) {
      this.lastSendError = summarizeEmailError(error);
      return false;
    }
  }

  async sendBookingConfirmation(booking: Booking, noticeId?:string, payment?:PaymentView) {
    if (!this.canSendEmail()) {
      console.warn("Email service not initialized");
      return false;
    }

    if (!booking.email?.trim()) {
      console.warn("Booking confirmation skipped because customer email is missing");
      return false;
    }

    const businessEmail = getBusinessEmail();
    const logoAttachment = this.canUseResend()?undefined:getLogoAttachment();
    const bookingDisplayId=formatBookingDisplayId(booking);
    try {
      const {html,text,subject}=bookingMail(booking,payment||await paymentFor(booking),"new",getPublicBaseUrl(),businessEmail,"",logoAttachment?"cid:"+LOGO_CID:undefined);
      const sent = await this.sendEmail({
        from: this.config?.from,
        to: booking.email,
        replyTo: businessEmail,
        subject,
        text,
        html,
        noticeId, ...getCustomerEmailMetadata("booking", bookingDisplayId),
        attachments: logoAttachment ? [logoAttachment] : undefined,
      }, "Customer booking confirmation", (error) => {
        this.lastSendError = summarizeEmailError(error);
      });
      if (!sent) {
        return false;
      }
      console.log("Booking acknowledgement accepted");
      return true;
    } catch (error) {
      console.error("Failed to send booking confirmation email:", error);
      return false;
    }
  }

  async sendBillingNotice(to:string,noticeId:string,kind:string,number:string,cents:number,org:string,paymentPath?:string,guest=false,pack?:{code:string;scope:string},fr=false,awaitingVisit=false){
    if(!this.canSendEmail())return false;
    const url=getPublicBaseUrl()+"/portal"+(org?"?org="+encodeURIComponent(org):"")+"#portal-invoices";
    const amount="CAD "+(Math.abs(cents)/100).toFixed(2);
    const pay=paymentPath?getPublicBaseUrl()+paymentPath:"";
    if(kind==="approve-arrival"||kind==="approve-completion"){
      const t=(en:string,f:string)=>fr?f:en;
      const title=kind==="approve-arrival"?t("Pay on arrival approved","Paiement à l’arrivée autorisé"):t("Pay on completion approved","Paiement à la fin des travaux autorisé");
      const message=card(getPublicBaseUrl(),{fr,title,amount,received:false,tag:number,contact:getBusinessEmail(),
        copy:t("Your balance is still due. Pay FixMyDoor directly using your secure link at the agreed time. Never send funds to a personal account. Appointment confirmation is separate.","Le solde reste dû. Payez directement FixMyDoor au moment convenu avec le lien sécurisé. N’envoyez jamais de fonds à un compte personnel. Le rendez-vous sera confirmé séparément."),
        url:pay||url,button:t("Review balance","Voir le solde")});
      return this.sendEmail({from:this.config?.from,to,replyTo:getBusinessEmail(),noticeId,subject:"FixMyDoor Services | "+title,...message},"Service invoice");
    }
    if(pack&&(kind==="Receipt"||kind==="Retry")){
      const t=(en:string,f:string)=>fr?f:en;
      const received=kind==="Receipt";
      const stage=noticeId.startsWith("recover-help-")?t("Need help with checkout?","Besoin d’aide pour payer ?"):noticeId.startsWith("recover-options-")?t("Review your payment options","Vos options de paiement"):noticeId.startsWith("auto-")?t("Payment reminder","Rappel de paiement"):t("Payment incomplete","Paiement à terminer");
      const title=received?(pack.code==="advance"?t("Inspection deposit received","Acompte d’inspection reçu"):t("Payment received","Paiement reçu")):stage;
      const message=card(getPublicBaseUrl(),{
        title:title+" · "+amount,fr,amount,received,tag:received?t("RECEIPT","REÇU"):t("INVOICE","FACTURE"),contact:getBusinessEmail(),
        copy:(received?t("Thank you for choosing FixMyDoor. Keep this receipt for your records.","Merci d’avoir choisi FixMyDoor. Conservez ce reçu."):t("Review your balance, request help or stop reminders using the link below. If you’ve paid, please don’t pay again.","Consultez le solde, demandez de l’aide ou arrêtez les rappels ci-dessous. Si vous avez payé, ne payez pas de nouveau."))+
          (awaitingVisit?t(" We’ll confirm your appointment separately."," Nous confirmerons votre rendez-vous séparément."):""),
        rows:[[t("Service","Service"),localizedScope(pack.scope,fr)],[t("What’s covered","Ce qui est inclus"),packageTerms(pack.code,fr)],[t("Invoice","Facture"),number]],
        url:pay||url,button:received?t("View receipt","Voir le reçu"):t("Review and pay","Vérifier et payer"),
        note:pay?t("Your private link is valid for 7 days.","Votre lien privé est valide pendant 7 jours."):undefined
      });
      return this.sendEmail({from:this.config?.from,to,replyTo:getBusinessEmail(),noticeId,subject:"FixMyDoor Services | "+title+" | "+amount,...message},"Service invoice");
    }
    const title=kind==="Retry"?"Resume payment / Reprendre le paiement":kind==="Deposit"?"Deposit reminder / Rappel d’acompte":kind==="Receipt"?"Payment received / Paiement reçu":kind==="Refund"?"Refund recorded / Remboursement enregistré":kind==="Overdue"?"Invoice reminder / Rappel de facture":"Invoice issued / Facture émise";

    const receipt=kind==="Receipt"||kind==="Refund";
    const summary=card(getPublicBaseUrl(),{
      title,tag:"FIXMYDOOR · "+amount,contact:getBusinessEmail(),
      copy:kind==="Retry"?"Payment incomplete. Check your balance before paying. If you’ve already paid, reply for help.\n\nPaiement à terminer. Vérifiez le solde avant de payer. Si vous avez déjà payé, écrivez-nous.":receipt?"Keep this record for your files. / Conservez ce relevé.":kind==="Deposit"?"Deposit due / Acompte à payer":"Payment outstanding / Paiement à effectuer",
      rows:[["Invoice / Facture",number],["CAD",amount]],
      url:pay||url,button:pay&&!receipt?"Review and pay / Vérifier et payer":"View statement / Voir le relevé",
      note:pay?"Private link valid for 7 days. / Lien privé valide pendant 7 jours.":undefined
    });
    return this.sendEmail({from:this.config?.from,to,replyTo:getBusinessEmail(),noticeId,subject:"FixMyDoor Services | "+title+" | "+amount,...summary},guest?"Guest invoice":"Billing notice");
  }

  canReply(){return this.canSendEmail()}
  async sendLeadReply(d:import("./lead-replies").Reply,noticeId:string){
    if(!this.canSendEmail())return false;
    const contact="booking@fixmydoor.ca";
    return this.sendEmail({from:this.config?.from,to:d.email,noticeId,replyTo:contact,subject:d.title,...card(getPublicBaseUrl(),{fr:d.fr,contact,title:d.title,tag:"FIXMYDOOR SERVICES",copy:d.body,button:d.fr?"Répondre à notre équipe":"Reply to our team",url:"mailto:"+contact})},"Requested follow-up");
  }
  async sendExecutiveAlert(to:string,id:string,noticeId?:string){
    if(!this.canSendEmail())return false;
    const url=getAdminDashboardUrl()+"?tab=jobs&booking="+encodeURIComponent(id);
    return this.sendEmail({from:this.config?.from,to,noticeId,replyTo:getBusinessEmail(),subject:"FixMyDoor Services | New service request",...card(getPublicBaseUrl(),{contact:getBusinessEmail(),title:"New service request",tag:"OPERATIONS",copy:"Sign in to check the payment status and arrange the appointment.",button:"Review request",url})},"Executive booking alert");
  }

  async sendAdminNotification(booking: Booking,noticeId?:string,payment?:PaymentView) {
    if (!this.canSendEmail()) {
      console.warn("Email service not initialized");
      return false;
    }

    const businessEmail = getBusinessEmail();
    const adminEmail = normalizeEnvValue(process.env.ADMIN_EMAIL) || businessEmail || this.config?.auth.user;
    const adminUrl = getAdminDashboardUrl()+"?tab=jobs&booking="+encodeURIComponent(booking.id);
    const photoAttachments = getPhotoAttachments(booking);
    const logoAttachment=this.canUseResend()?undefined:getLogoAttachment();
    try {
      const {html,text,subject}=bookingMail(booking,payment||await paymentFor(booking),"admin",getPublicBaseUrl(),businessEmail,adminUrl,logoAttachment?"cid:"+LOGO_CID:undefined);
      const sent = await this.sendEmail({
        from: this.config?.from,
        to: adminEmail,noticeId,
        replyTo: booking.email,
        subject,
        text,
        html,
        attachments: [...(logoAttachment ? [logoAttachment] : []), ...photoAttachments],
      }, "Admin booking notification", (error) => {
        this.lastSendError = summarizeEmailError(error);
      });
      if (!sent) {
        return false;
      }
      console.log("Admin notification email sent");
      return true;
    } catch (error) {
      console.error("Failed to send admin notification email:", error);
      return false;
    }
  }

  async sendMaterialCashApprovalRequest(to: string, reference: string, service: string, description: string, cents: number, linkValue: string, fr = false, approvalId = "") {
    if (!this.canSendEmail() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to) || !Number.isSafeInteger(cents) || cents < 50 || cents > 250000) return false;
    let link: URL;
    try {
      link = new URL(linkValue);
      if (link.origin !== getPublicBaseUrl() || link.pathname !== "/material-approval" || !/^[A-Za-z0-9_-]{43}$/.test(link.hash.slice(1))) return false;
    } catch { return false; }
    const amount = "CAD $" + (cents / 100).toFixed(2);
    const title = fr ? "Autorisation de matériaux à examiner" : "Materials request for your approval";
    const copy = fr
      ? `Votre technicien signale un achat nécessaire pour terminer le travail. Vérifiez les matériaux et le montant exact (${amount}) avant de répondre. Cette demande concerne uniquement les matériaux, pas la main-d’œuvre ni les frais de service. FixMyDoor doit aussi l’autoriser avant toute collecte d’argent comptant.`
      : `Your technician reports a purchase needed to finish the work. Review the exact materials and amount (${amount}) before you respond. This request is for materials only, not labour or service fees. FixMyDoor must also authorize it before any cash is collected.`;
    return this.sendEmail({
      from: this.config?.from,
      to,
      replyTo: getBusinessEmail(),
      noticeId: approvalId ? `material-consent-${approvalId}` : undefined,
      subject: `FixMyDoor Services | ${title} | ${amount}`,
      ...card(getPublicBaseUrl(), { fr, title, amount, tag: reference, contact: getBusinessEmail(), copy, rows: [[fr ? "Service" : "Service", service], [fr ? "Matériaux proposés" : "Proposed materials", description]], url: link.toString(), button: fr ? "Examiner et répondre" : "Review and respond", note: fr ? "Décision unique. Rouvrez ce lien privé sous 48 heures pour vérifier l’autorisation avant tout paiement." : "Respond once. Reopen this private link within 48 hours to verify management approval before handing over cash." }),
      ...getCustomerEmailMetadata("status", reference),
    }, "Materials approval request");
  }

  async sendJobCompletionEmail(to:string,reference:string,service:string,summary:string,fr:boolean,url:string,noticeId?:string) {
    if(!this.canSendEmail())return false;
    const t=(en:string,frText:string)=>fr?frText:en;
    const title=t("Please confirm your repair","Veuillez confirmer vos travaux");
    const message=card(getPublicBaseUrl(),{
      fr,title,tag:"JOB · "+reference,service,contact:getBusinessEmail(),
      copy:t("Our team reviewed the work report and photo. Please confirm that the work was completed or tell us if something needs attention. Technician payment stays on hold until you confirm. This does not charge you.",
        "Nous avons vérifié le rapport et la photo. Veuillez confirmer la fin des travaux ou signaler un problème. Le versement au technicien reste suspendu jusqu’à votre confirmation. Cette réponse ne vous coûte rien."),
      rows:[[t("Job reference","Référence du travail"),reference],[t("Work completed","Travaux effectués"),summary]],
      button:t("Review the work","Vérifier les travaux"),url,note:t("Your private link is valid for 14 days.","Ce lien privé est valide pendant 14 jours.")
    });
    return this.sendEmail({
      from:this.config?.from,to,replyTo:getBusinessEmail(),noticeId,
      subject:"FixMyDoor Services | "+title+" | "+reference,
      ...message,...getCustomerEmailMetadata("status",reference)
    },"Job completion notice");
  }

  async sendStatusUpdate(booking: Booking,noticeId?:string,reminder=false) {
    if (!this.canSendEmail()) {
      console.warn("Email service not initialized");
      return false;
    }

    if (!booking.email?.trim()) {
      console.warn("Status update email skipped because customer email is missing");
      return false;
    }

    const businessEmail = getBusinessEmail();
    const logoAttachment=this.canUseResend()?undefined:getLogoAttachment();
    const bookingDisplayId=formatBookingDisplayId(booking);
    try {
      const {html,text,subject}=bookingMail(booking,await paymentFor(booking),reminder?"reminder":"status",getPublicBaseUrl(),businessEmail,"",logoAttachment?"cid:"+LOGO_CID:undefined);
      const sent = await this.sendEmail({
        from: this.config?.from,
        to: booking.email,
        replyTo: businessEmail,
        subject,
        html,text,
        noticeId,
        ...getCustomerEmailMetadata("status", bookingDisplayId),
        attachments: logoAttachment ? [logoAttachment] : undefined,
      }, "Status update", (error) => {
        this.lastSendError = summarizeEmailError(error);
      });
      if (!sent) {
        return false;
      }
      console.log(`Status update email sent to ${booking.email}`);
      return true;
    } catch (error) {
      console.error("Failed to send status update email:", error);
      return false;
    }
  }

  async sendRemoteConsultationNotice(
    booking: Booking,
    consultation: { scheduledAt: Date; durationMinutes: number; meetingUrl: string; customerSummary: string },
    noticeId: string,
    kind: "confirmation" | "reminder24" | "reminder2" | "completed"
  ) {
    if (!this.canSendEmail() || !booking.email?.trim() || !booking.customerToken) return false;
    const fr = booking.mailLanguage === "fr";
    const t = (en: string, f: string) => fr ? f : en;
    const base = getPublicBaseUrl();
    const tracking = `${base}/track/${encodeURIComponent(booking.customerToken)}${fr ? "?lang=fr" : ""}`;
    const when = localStamp(consultation.scheduledAt.toISOString(), booking.serviceProvince, booking.timeZone, fr);
    const title = kind === "confirmation"
      ? t("Your video assessment is confirmed", "Votre évaluation vidéo est confirmée")
      : kind === "reminder24"
        ? t("Your video assessment is tomorrow", "Votre évaluation vidéo est prévue demain")
        : kind === "reminder2"
          ? t("Your video assessment starts in two hours", "Votre évaluation vidéo commence dans deux heures")
        : t("Your video assessment summary is ready", "Le résumé de votre évaluation vidéo est prêt");
    const summary = kind === "completed" && consultation.customerSummary.trim()
      ? `<div style="margin-top:20px;padding:16px;border:1px solid #ead8bf;border-radius:12px;background:#fffaf2"><strong>${t("Your consultation summary", "Résumé de la consultation")}</strong><p style="margin:8px 0 0;line-height:1.55">${escapeMail(consultation.customerSummary).replace(/\r?\n/g, "<br>")}</p></div>`
      : "";
    const message = card(base, {
      fr,
      title,
      tag: t("REMOTE ASSESSMENT", "ÉVALUATION À DISTANCE"),
      service: booking.repairType,
      contact: getBusinessEmail(),
      copy: kind === "completed"
        ? t("Thank you for meeting with FixMyDoor. Your notes and any next steps are available on your private booking page.", "Merci d’avoir rencontré FixMyDoor. Vos notes et les prochaines étapes sont disponibles sur votre page privée.")
        : kind === "reminder24"
          ? t("Your paid video assessment is scheduled for tomorrow. Check the time zone below and open your private booking page to review the preparation notes.", "Votre évaluation vidéo payée est prévue demain. Vérifiez le fuseau horaire ci-dessous et ouvrez votre page privée pour lire les conseils de préparation.")
          : kind === "reminder2"
            ? t("Your paid video assessment starts in about two hours. Please get your camera and a clear view of the problem ready, then join from your private booking page.", "Votre évaluation vidéo payée commence dans environ deux heures. Préparez votre caméra et une vue claire du problème, puis rejoignez l’appel depuis votre page privée.")
            : t("Your paid 20-minute video assessment is scheduled. Open your private booking page to review the time and join when it is time.", "Votre évaluation vidéo payée de 20 minutes est planifiée. Ouvrez votre page privée pour vérifier l’heure et rejoindre l’appel au moment prévu."),
      rows: kind === "completed" ? [] : [
        [t("Appointment", "Rendez-vous"), when],
        [t("Length", "Durée"), `${consultation.durationMinutes} ${t("minutes", "minutes")}`],
      ],
      url: tracking,
      button: kind === "completed"
        ? t("View consultation summary", "Voir le résumé de la consultation")
        : t("Open consultation and join", "Ouvrir la consultation et rejoindre"),
      note: kind === "completed"
        ? t("Keep your summary private. Reply to this email if you would like a separate repair quote.", "Gardez ce résumé confidentiel. Répondez à ce courriel pour demander un devis de réparation distinct.")
        : t("Check your camera and microphone, have photos ready and show the problem from a safe position. Use your private booking page to join. We don’t record by default. Reschedule free at least 24 hours ahead. Management reviews cancellations and refunds.", "Vérifiez la caméra et le micro, préparez vos photos et montrez le problème en toute sécurité. Rejoignez l’appel sur votre page privée. Aucun enregistrement par défaut. Report gratuit au moins 24 h à l’avance. La direction examine les annulations et remboursements."),
      extra: `${summary}<p style="margin-top:14px;font-size:13px;color:#705543;line-height:1.45">${t("The assessment covers video guidance only. Any repair, materials or on-site visit is quoted separately and depends on technician availability.", "L’évaluation couvre uniquement les conseils vidéo. Les réparations, matériaux et visites sur place font l’objet d’un devis distinct et dépendent de la disponibilité d’un technicien.")}</p>`,
    });
    const reference = formatBookingDisplayId(booking);
    return this.sendEmail({
      from: this.config?.from,
      to: booking.email.trim(),
      replyTo: getBusinessEmail(),
      noticeId,
      subject: `${title} | FixMyDoor Services | ${reference}`,
      ...message,
      ...getCustomerEmailMetadata("consultation", `${reference}-${kind}`),
    }, "Remote consultation email", error => {
      this.lastSendError = summarizeEmailError(error);
    });
  }

  async sendReviewRequest(booking: Booking) {
    return false;
  }

  async sendCustomerBroadcastEmail(to: string, payload: { title: string; message: string; url?: string; type?: "advert" | "notification" }) {
    return false;
  }

  async sendTestEmail(to = getBusinessEmail()) {
    if (!this.canSendEmail()) {
      console.warn("Email service not initialized");
      return false;
    }

    const useResend = this.getProviderName() === "resend";
    const logoAttachment = useResend ? undefined : getLogoAttachment();
    const html = `
      <div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;background:#fffaf2;border:1px solid #ead8bf;border-radius:20px;overflow:hidden;">
        <div style="background:#2f241c;padding:22px;text-align:center;">
          ${
            renderEmailLogo(logoAttachment, { marginBottom: "0", textSize: "28px", hosted: useResend })
          }
        </div>
        <div style="padding:24px;color:#3a281f;">
          <h1 style="color:#6B4423;margin-top:0;">FixMyDoor Services email test</h1>
          <p>This confirms the website can send emails through the configured SMTP account.</p>
          <p>If you received this message, booking emails should also deliver to customers and admin.</p>
        </div>
      </div>
    `;

    try {
      const sent = await this.sendEmail({
        from: this.config?.from,
        to,
        replyTo: getBusinessEmail(),
        subject: "FixMyDoor Services email test",
        html,
        ...getCustomerEmailMetadata("test", "email-test"),
        attachments: logoAttachment ? [logoAttachment] : undefined,
      }, "Test", (error) => {
        this.lastSendError = summarizeEmailError(error);
      });
      if (!sent) {
        return false;
      }
      console.log(`Test email sent to ${to}`);
      return true;
    } catch (error) {
      console.error("Failed to send test email:", error);
      return false;
    }
  }
}

export const emailService = new EmailService();
