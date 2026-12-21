import { postTransactionalEmail } from "./transactional-email";
import nodemailer from "nodemailer";
import { setDefaultResultOrder } from "node:dns";
import { existsSync } from "fs";
import { resolve } from "path";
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

function getCustomerEmailMetadata(type: "booking" | "status" | "review" | "broadcast" | "test", referenceId?: string) {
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
    resolve(process.cwd(), "client/public/fixmydoor-official-logo.png"),
    resolve(process.cwd(), "dist/public/fixmydoor-official-logo.png"),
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
  const logoSrc = options.hosted ? `${getPublicBaseUrl()}/fixmydoor-official-logo.png?v=20261211` : `cid:${LOGO_CID}`;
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

function formatSubmittedAt(value: string) {
  const submittedAt = new Date(value);
  return Number.isNaN(submittedAt.getTime()) ? escapeHtml(value) : submittedAt.toLocaleString();
}

function formatOptionalRow(label: string, value?: string | null) {
  return value ? `<p><strong>${label}:</strong> ${escapeHtml(value)}</p>` : "";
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

function statusMessage(status: BookingStatus) {
  switch (status) {
    case "CONFIRMED":
      return "Your request has been confirmed. We will follow the appointment details shared with you.";
    case "IN_PROGRESS":
      return "Your request is now in progress.";
    case "COMPLETED":
      return "Your request has been marked as completed. Thank you for trusting FixMyDoor Services.";
    case "CANCELLED":
      return "Your request has been cancelled. Contact us if you need to reopen it.";
    default:
      return "Your request is still pending. Our staff will contact you soon.";
  }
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

  async sendBookingConfirmation(booking: Booking) {
    if (!this.canSendEmail()) {
      console.warn("Email service not initialized");
      return false;
    }

    if (!booking.email?.trim()) {
      console.warn("Booking confirmation skipped because customer email is missing");
      return false;
    }

    const businessEmail = getBusinessEmail();
    const subject = "FixMyDoor Services - Booking Confirmation";
    const useResend = this.getProviderName() === "resend";
    const logoAttachment = useResend ? undefined : getLogoAttachment();
    const trackingUrl = booking.customerToken ? `${getPublicBaseUrl()}/track/${booking.customerToken}` : "";
    const bookingDisplayId = formatBookingDisplayId(booking);
    const logoHtml = renderEmailLogo(logoAttachment, { hosted: useResend });
    const html = `
      <div style="font-family: Arial, sans-serif; max-width: 640px; margin: 0 auto; background:#fffaf2; border:1px solid #ead8bf; border-radius:22px; overflow:hidden;">
        <div style="background:#2f241c; padding:24px 24px 20px; text-align:center;">
          ${logoHtml}
          <p style="margin:0; color:#f7efe4; font-size:13px; letter-spacing:1.5px; text-transform:uppercase;">Door & Furniture Repair Services</p>
        </div>

        <div style="padding:28px;">
        <h1 style="color:#6B4423; margin:0 0 14px;">We received your request</h1>
        <p style="font-size:16px; line-height:1.6; color:#3a281f;">Hi ${escapeHtml(booking.name)},</p>
        <p style="font-size:16px; line-height:1.6; color:#3a281f;">Thanks for contacting FixMyDoor Services. Your request is now in our system, and our staff will contact you soon to confirm the details.</p>

        <div style="background:#F5F1E8; padding:20px; border-radius:16px; margin:22px 0; color:#3a281f;">
          <h3 style="margin-top:0; color:#6B4423;">Your request details</h3>
          <p><strong>Booking ID:</strong> ${escapeHtml(bookingDisplayId)}</p>
          <p><strong>Request:</strong> ${escapeHtml(booking.repairType)}</p>
          <p><strong>Address:</strong> ${escapeHtml(booking.address)}</p>
          ${formatOptionalRow("City / Province", booking.city)}
          ${formatOptionalRow("Country", booking.country)}
          ${formatOptionalRow("Time Zone", booking.timeZone)}
          ${formatOptionalRow("Preferred Contact", booking.preferredContactMethod)}
          ${formatOptionalRow("Urgency", booking.urgency)}
          ${formatOptionalRow("Request Type", booking.requestScope)}
          ${formatOptionalRow("Currency", booking.currency)}
          <p><strong>Phone:</strong> ${escapeHtml(booking.phone)}</p>
          <p><strong>Preferred Date:</strong> ${displayValue(booking.preferredDate, "To be scheduled")}</p>
          ${formatOptionalRow("Size / Measurements", booking.dimensions)}
          ${formatOptionalRow("Quantity", booking.quantity)}
          ${formatOptionalRow("Material", booking.material)}
          ${formatOptionalRow("Color / Finish", booking.color)}
          ${formatOptionalRow("Swing Direction", booking.swingDirection)}
          ${formatOptionalRow("Delivery Needed", booking.deliveryNeeded)}
          ${formatOptionalRow("Installation Needed", booking.installationNeeded)}
          ${formatOptionalRow("Budget", booking.budget)}
          ${booking.message ? `<p><strong>Message:</strong> ${escapeHtml(booking.message)}</p>` : ""}
          ${booking.photos?.length ? `<p><strong>Photos:</strong> ${booking.photos.length} image(s) received</p>` : ""}
          <p><strong>Status:</strong> ${booking.status}</p>
        </div>

        ${trackingUrl ? `<p style="font-size:16px; line-height:1.6; color:#3a281f;">Check your appointment and pay eligible charges securely with Stripe. A booking confirmation is not a receipt.</p>
        <p><a href="${escapeHtml(trackingUrl)}" style="display:inline-block; background:#b46532; color:#ffffff; padding:12px 18px; border-radius:12px; text-decoration:none; font-weight:700;">Track Request &amp; Pay / Suivre et payer</a></p>` : ""}

        <p style="font-size:16px; line-height:1.6; color:#3a281f;">You can reach us here if you need to add anything:</p>
        <p style="font-size:15px; color:#3a281f;"><strong>Phone:</strong> +1 (438) 347-1823</p>
        <p style="font-size:15px; color:#3a281f;"><strong>Email:</strong> <a href="mailto:${escapeHtml(businessEmail)}" style="color:#b46532;">${escapeHtml(businessEmail)}</a></p>

        <p style="font-size:16px; line-height:1.6; color:#3a281f;">Thank you for trusting FixMyDoor Services with your repair needs.</p>
        <p style="font-size:16px; line-height:1.6; color:#3a281f;">Best regards,<br><strong>FixMyDoor Services</strong></p>
        </div>
      </div>
    `;

    try {
      const text = [
        `Hi ${booking.name},`,
        "",
        "Thanks for contacting FixMyDoor Services. Your request is now in our system, and our staff will contact you soon to confirm the details.",
        "",
        `Booking ID: ${bookingDisplayId}`,
        `Request: ${booking.repairType}`,
        `Address: ${booking.address}`,
        `City / Province: ${booking.city || "Not specified"}`,
        `Country: ${booking.country || "Not specified"}`,
        `Phone: ${booking.phone}`,
        `Preferred Date: ${booking.preferredDate || "To be scheduled"}`,
        `Message: ${booking.message || "None"}`,
        trackingUrl ? `Track request and check payment options: ${trackingUrl}` : "",
        "",
        "Phone: +1 (438) 347-1823",
        `Email: ${businessEmail}`,
        "",
        "Best regards,",
        "FixMyDoor Services",
      ].filter(Boolean).join("\n");

      const sent = await this.sendEmail({
        from: this.config?.from,
        to: booking.email,
        replyTo: businessEmail,
        subject,
        text,
        html,
        ...getCustomerEmailMetadata("booking", bookingDisplayId),
        attachments: logoAttachment ? [logoAttachment] : undefined,
      }, "Customer booking confirmation", (error) => {
        this.lastSendError = summarizeEmailError(error);
      });
      if (!sent) {
        return false;
      }
      console.log(`Booking confirmation email sent to ${booking.email}`);
      return true;
    } catch (error) {
      console.error("Failed to send booking confirmation email:", error);
      return false;
    }
  }

  async sendBillingNotice(to:string,noticeId:string,kind:string,number:string,cents:number,org:string,paymentPath?:string,guest=false){
    if(!this.canSendEmail())return false;
    const url=getPublicBaseUrl()+"/portal"+(org?"?org="+encodeURIComponent(org):"")+"#portal-invoices";
    const amount="CAD "+(Math.abs(cents)/100).toFixed(2);
    const title=kind==="Retry"?"Resume payment / Reprendre le paiement":kind==="Deposit"?"Deposit reminder / Rappel d’acompte":kind==="Receipt"?"Payment received / Paiement reçu":kind==="Refund"?"Refund recorded / Remboursement enregistré":kind==="Overdue"?"Invoice reminder / Rappel de facture":"Invoice issued / Facture émise";
    const pay=paymentPath?getPublicBaseUrl()+paymentPath:"";
    if(guest && pay){
      const message=title+" · "+number+" · "+amount;
      const label=kind==="Receipt"||kind==="Refund"?"View statement / Voir le relevé (7 days / 7 jours)":"Pay securely without an account / Payer sans compte (7 days / 7 jours)";
      return this.sendEmail({from:this.config?.from,to,replyTo:getBusinessEmail(),noticeId,subject:"FixMyDoor Services | "+title,
        text:[message,label,pay].join("\n"),
        html:'<h2>FixMyDoor Services</h2><p>'+escapeHtml(message)+'</p><a href="'+escapeHtml(pay)+'">'+label+'</a>'},"Guest invoice");
    }
    const text=title+" · "+number+" · "+amount+(pay?"\nPay securely / Payer en ligne (7 days / 7 jours)\n"+pay:"");
    return this.sendEmail({from:this.config?.from,to,replyTo:getBusinessEmail(),noticeId,subject:"FixMyDoor Services | "+title,
      text:text+"\nView your invoice and payment history / Consultez votre facture et vos paiements\n"+url,
      html:'<div style="font-family:Arial;background:#fff7ed;color:#40230f;padding:24px"><strong>FixMyDoor Services</strong><h2>'+escapeHtml(title)+'</h2><p>'+escapeHtml(number)+' · '+amount+'</p>'+(pay?'<p><a style="display:inline-block;padding:14px;background:#ab3909;color:white;border-radius:9px" href="'+escapeHtml(pay)+'">Pay securely / Payer en ligne</a> · 7 days / 7 jours</p>':'')+'<p>Sign in to view your invoice, current balance and receipts.</p><p>Connectez-vous pour consulter votre facture, votre solde et vos reçus.</p><a style="display:inline-block;padding:14px;background:#ab3909;color:white;border-radius:9px" href="'+escapeHtml(url)+'">View invoice / Voir la facture</a></div>'},"Billing notice");
  }

  async sendExecutiveAlert(to:string,id:string,noticeId?:string){
    if(!this.canSendEmail())return false;
    const url=getAdminDashboardUrl()+"?tab=jobs&booking="+encodeURIComponent(id);
    return this.sendEmail({from:this.config?.from,to,noticeId,replyTo:getBusinessEmail(),subject:"FixMyDoor Services | New service request",
      text:"A service request is ready for review. Sign in to manage the appointment: "+url,
      html:'<div style="font-family:Arial;padding:24px;background:#fff7ed;color:#40230f"><strong>FixMyDoor Services</strong><h2>New service request</h2><p>Sign in to review this request and arrange the appointment.</p><a style="display:inline-block;padding:14px 20px;background:#ad3609;color:white;border-radius:10px" href="'+escapeHtml(url)+'">Review booking</a></div>'},"Executive booking alert");
  }

  async sendAdminNotification(booking: Booking) {
    if (!this.canSendEmail()) {
      console.warn("Email service not initialized");
      return false;
    }

    const businessEmail = getBusinessEmail();
    const adminEmail = normalizeEnvValue(process.env.ADMIN_EMAIL) || businessEmail || this.config?.auth.user;
    const adminUrl = getAdminDashboardUrl()+"?tab=jobs&booking="+encodeURIComponent(booking.id);
    const mapQuery = getBookingMapQuery(booking);
    const mapsUrl = getGoogleMapsUrl(booking);
    const photoAttachments = getPhotoAttachments(booking);
    const useResend = this.getProviderName() === "resend";
    const logoAttachment = useResend ? undefined : getLogoAttachment();
    const logoHtml = `<div style="text-align:center; background:#2f241c; padding:24px; border-radius:18px 18px 0 0;">${renderEmailLogo(logoAttachment, { marginBottom: "0", textSize: "28px", hosted: useResend })}</div>`;
    const subject = `New FixMyDoor Services Booking: ${cleanSubjectValue(booking.name)} - ${cleanSubjectValue(booking.repairType)}`;
    const bookingDisplayId = formatBookingDisplayId(booking);
    const text = [
      "New FixMyDoor Services booking received",
      "",
      `Booking ID: ${bookingDisplayId}`,
      `Name: ${booking.name}`,
      `Phone: ${booking.phone}`,
      `Email: ${booking.email}`,
      `Address: ${booking.address}`,
      `City / Province: ${booking.city || "Not specified"}`,
      `Country: ${booking.country || "Not specified"}`,
      `Time Zone: ${booking.timeZone || "Not specified"}`,
      `Preferred Contact: ${booking.preferredContactMethod || "Not specified"}`,
      `Urgency: ${booking.urgency || "Not specified"}`,
      `Request Type: ${booking.requestScope || "Not specified"}`,
      `Currency: ${booking.currency || "Not specified"}`,
      `Map Search: ${mapQuery}`,
      `Google Maps: ${mapsUrl}`,
      `Service: ${booking.repairType}`,
      `Preferred Date: ${booking.preferredDate || "Not specified"}`,
      `Size / Measurements: ${booking.dimensions || "Not specified"}`,
      `Quantity: ${booking.quantity || "Not specified"}`,
      `Material: ${booking.material || "Not specified"}`,
      `Color / Finish: ${booking.color || "Not specified"}`,
      `Swing Direction: ${booking.swingDirection || "Not specified"}`,
      `Delivery Needed: ${booking.deliveryNeeded || "Not specified"}`,
      `Installation Needed: ${booking.installationNeeded || "Not specified"}`,
      `Budget: ${booking.budget || "Not specified"}`,
      `Photos: ${booking.photos?.length || 0}`,
      `Message: ${booking.message || "None"}`,
      `Status: ${booking.status}`,
      `Submitted: ${formatSubmittedAt(booking.createdAt)}`,
      "",
      `Admin Dashboard: ${adminUrl}`,
    ].join("\n");
    const html = `
      <div style="font-family: Arial, sans-serif; max-width: 640px; margin: 0 auto; background:#fffaf2; border:1px solid #ead8bf; border-radius:18px; overflow:hidden;">
        ${logoHtml}
        <div style="padding:24px;">
        <h1 style="color: #6B4423; margin-top:0;">New Booking Alert</h1>
        <p>A new booking has been received. Review the details below and follow up with the customer.</p>

        <div style="background: #F5F1E8; padding: 20px; border-radius: 8px; margin: 20px 0;">
          <h3>Customer Details:</h3>
          <p><strong>Booking ID:</strong> ${escapeHtml(bookingDisplayId)}</p>
          <p><strong>Name:</strong> ${escapeHtml(booking.name)}</p>
          <p><strong>Phone:</strong> ${escapeHtml(booking.phone)}</p>
          <p><strong>Email:</strong> <a href="mailto:${escapeHtml(booking.email)}">${escapeHtml(booking.email)}</a></p>
          <p><strong>Address:</strong> ${escapeHtml(booking.address)}</p>
          ${formatOptionalRow("City / Province", booking.city)}
          ${formatOptionalRow("Country", booking.country)}
          ${formatOptionalRow("Time Zone", booking.timeZone)}
          ${formatOptionalRow("Preferred Contact", booking.preferredContactMethod)}
          ${formatOptionalRow("Urgency", booking.urgency)}
          ${formatOptionalRow("Request Type", booking.requestScope)}
          ${formatOptionalRow("Currency", booking.currency)}
          <p><strong>Map Search:</strong> ${escapeHtml(mapQuery)}</p>
          <p><a href="${escapeHtml(mapsUrl)}" style="display:inline-block; background:#2f241c; color:#ffffff; padding:10px 14px; border-radius:10px; text-decoration:none; font-weight:700;">Open Customer Location in Google Maps</a></p>
          <p><strong>Service:</strong> ${escapeHtml(booking.repairType)}</p>
          <p><strong>Preferred Date:</strong> ${displayValue(booking.preferredDate)}</p>
          ${formatOptionalRow("Size / Measurements", booking.dimensions)}
          ${formatOptionalRow("Quantity", booking.quantity)}
          ${formatOptionalRow("Material", booking.material)}
          ${formatOptionalRow("Color / Finish", booking.color)}
          ${formatOptionalRow("Swing Direction", booking.swingDirection)}
          ${formatOptionalRow("Delivery Needed", booking.deliveryNeeded)}
          ${formatOptionalRow("Installation Needed", booking.installationNeeded)}
          ${formatOptionalRow("Budget", booking.budget)}
          <p><strong>Photos:</strong> ${booking.photos?.length || 0} image(s)${photoAttachments.length ? " attached to this email" : ""}</p>
          ${booking.message ? `<p><strong>Message:</strong> <span style="white-space: pre-wrap;">${escapeHtml(booking.message)}</span></p>` : "<p><strong>Message:</strong> None</p>"}
          <p><strong>Status:</strong> ${booking.status}</p>
          <p><strong>Submitted:</strong> ${formatSubmittedAt(booking.createdAt)}</p>
        </div>

        <p>Please log in to the admin dashboard to manage this booking.</p>
        <p><a href="${escapeHtml(adminUrl)}" style="background: #D97706; color: white; padding: 10px 20px; text-decoration: none; border-radius: 5px;">View in Admin Dashboard</a></p>
        </div>
      </div>
    `;

    try {
      const sent = await this.sendEmail({
        from: this.config?.from,
        to: adminEmail,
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
    const trackingUrl = booking.customerToken ? `${getPublicBaseUrl()}/track/${booking.customerToken}` : "";
    const confirmed=booking.status==="CONFIRMED";
    const date=booking.appointmentTime?new Date(booking.appointmentTime):null;
    let appointment=booking.appointmentTime;
    if(date&&Number.isFinite(date.getTime())){
      try{appointment=new Intl.DateTimeFormat("en-CA",{weekday:"long",month:"long",day:"numeric",year:"numeric",hour:"numeric",minute:"2-digit",timeZone:booking.timeZone||"UTC",timeZoneName:"short"}).format(date)}catch{appointment=date.toUTCString()}
    }
    const subject = reminder?"Appointment reminder / Rappel de rendez-vous | FixMyDoor Services":confirmed?"Appointment confirmation | FixMyDoor Services - "+formatBookingDisplayId(booking):`FixMyDoor Services request update: ${booking.status.replace("_", " ")}`;
    const useResend = this.getProviderName() === "resend";
    const logoAttachment = useResend ? undefined : getLogoAttachment();
    const bookingDisplayId = formatBookingDisplayId(booking);
    const html = `
      <div style="font-family: Arial, sans-serif; max-width: 620px; margin: 0 auto; background:#fffaf2; border:1px solid #ead8bf; border-radius:20px; overflow:hidden;">
        <div style="background:#2f241c; padding:22px; text-align:center;">
          ${renderEmailLogo(logoAttachment, { marginBottom: "0", textSize: "28px", hosted: useResend })}
        </div>
        <div style="padding:26px; color:#3a281f;">
          <h1 style="color:#6B4423; margin-top:0;">${reminder?"Appointment reminder / Rappel de rendez-vous":confirmed?"Your appointment is confirmed":"Your request status changed"}</h1>
          <p>Dear ${escapeHtml(booking.name)},</p>
          <p>${reminder?"Your appointment is coming up. Reply if you need to reschedule. / Votre rendez-vous approche. Répondez à ce courriel pour demander un changement.":confirmed?"Thank you for choosing FixMyDoor Services. We are pleased to confirm your service appointment. Please review the details below and reply to this email if you need to reschedule.":escapeHtml(statusMessage(booking.status))}</p>
          ${formatOptionalRow("Service",booking.repairType.replace(/-/g," "))}
          <div style="background:#F5F1E8; padding:18px; border-radius:14px; margin:20px 0;">
            <p><strong>Booking ID:</strong> ${escapeHtml(bookingDisplayId)}</p>
            <p><strong>Current Status:</strong> ${escapeHtml(booking.status.replace("_", " "))}</p>
            ${formatOptionalRow("Appointment Time", appointment)}
            ${formatOptionalRow("Quote Amount", booking.quoteAmount)}
            ${formatOptionalRow("Invoice Status", booking.invoiceStatus)}
            ${formatOptionalRow("Payment Status", booking.paymentStatus)}
            ${formatOptionalRow("Staff Assigned", booking.staffAssigned)}
          </div>
          ${trackingUrl ? `<p><a href="${escapeHtml(trackingUrl)}" style="display:inline-block; background:#b46532; color:#ffffff; padding:12px 18px; border-radius:12px; text-decoration:none; font-weight:700;">Track Request &amp; Pay / Suivre et payer</a></p>` : ""}
          <p>You can reach us at <a href="mailto:${escapeHtml(businessEmail)}" style="color:#b46532;">${escapeHtml(businessEmail)}</a> or +1 (438) 347-1823.</p>
          <p>Best regards,<br><strong>FixMyDoor Services</strong></p>
        </div>
      </div>
    `;

    try {
      const sent = await this.sendEmail({
        from: this.config?.from,
        to: booking.email,
        replyTo: businessEmail,
        subject,
        html,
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
