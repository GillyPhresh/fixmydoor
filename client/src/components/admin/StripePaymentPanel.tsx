import { useCallback, useEffect, useMemo, useState } from "react";
import axios from "axios";
import { CheckCircle2, Copy, ExternalLink, LoaderCircle, Mail, RefreshCw, Send, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

type PaymentRequest = {
  id: string;
  amountCents: number;
  currency: "CAD";
  purpose: "BALANCE" | "ASSESSMENT";
  description: string;
  status: "CREATING" | "OPEN" | "PAID" | "EXPIRED" | "FAILED" | string;
  checkoutUrl: string | null;
  expiresAt: string | null;
  emailSentAt: string | null;
  confirmationEmailAt: string | null;
  paidAt: string | null;
  createdAt: string | null;
};

type PaymentRequestsResponse = { ready: boolean; mode?: "live" | "test" | null; requests: PaymentRequest[] };
type Props = {
  bookingId: string;
  bookingReference: string;
  serviceName: string;
  quoteAmount?: string | null;
  customerEmail: string;
  emailOptOut?: boolean;
};

const formatCad = (cents: number) => new Intl.NumberFormat("en-CA", { style: "currency", currency: "CAD" }).format(cents / 100);

export function StripePaymentPanel({ bookingId, bookingReference, serviceName, quoteAmount, customerEmail, emailOptOut }: Props) {
  const [requests, setRequests] = useState<PaymentRequest[]>([]);
  const [ready, setReady] = useState(false);
  const [stripeMode, setStripeMode] = useState<"live" | "test" | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [purpose, setPurpose] = useState<"BALANCE" | "ASSESSMENT">("BALANCE");
  const [assessmentAmount, setAssessmentAmount] = useState("49.00");

  const refresh = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    try {
      const { data } = await axios.get<PaymentRequestsResponse>(`/api/admin/bookings/${encodeURIComponent(bookingId)}/payment-requests`);
      setRequests(data.requests || []);
      setReady(data.ready === true);
      setStripeMode(data.mode ?? null);
    } catch {
      if (!quiet) toast.error("Could not load Stripe payment requests.");
    } finally {
      if (!quiet) setLoading(false);
    }
  }, [bookingId]);

  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => void refresh(true), 20_000);
    return () => window.clearInterval(timer);
  }, [refresh]);

  const hasOpen = useMemo(() => requests.some((request) => request.status === "OPEN"), [requests]);
  const assessmentCents = Math.round(Number(assessmentAmount) * 100);
  const validAssessment = /^\d{1,7}(?:\.\d{1,2})?$/.test(assessmentAmount.trim()) && Number.isSafeInteger(assessmentCents) && assessmentCents >= 50 && assessmentCents <= 2_500_000;

  const createPaymentRequest = async () => {
    setBusy(true);
    try {
      const { data } = await axios.post<{ request: PaymentRequest; emailSent: boolean; emailSuppressed?: boolean; emailSuppressedReason?: "test_mode" | "customer_opt_out" }>(
        `/api/admin/bookings/${encodeURIComponent(bookingId)}/payment-requests`,
        { purpose, ...(purpose === "ASSESSMENT" ? { amountCents: assessmentCents } : {}) },
      );
      await refresh(true);
      if (data.emailSent) toast.success("Secure Stripe link created and emailed to the customer.");
      else if (data.emailSuppressedReason === "test_mode") toast.success("Stripe test link created. Customer email is suppressed in test mode.");
      else if (data.emailSuppressed) toast.success("Secure Stripe link is ready. Email is stopped for this customer; copy the link to share it.");
      else toast.warning("Secure Stripe link is ready, but the email provider did not accept the message. Copy the link or retry the email.");
    } catch (error) {
      const message = axios.isAxiosError(error) ? error.response?.data?.error : undefined;
      toast.error(message || "Could not create the Stripe payment request.");
      await refresh(true);
    } finally {
      setBusy(false);
    }
  };

  const copyLink = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Secure Stripe link copied.");
    } catch {
      toast.error("Clipboard access is unavailable on this device. Open the link and copy it from the address bar.");
    }
  };

  const resend = async (id: string, receipt = false) => {
    setBusy(true);
    try {
      await axios.post(`/api/admin/payment-requests/${encodeURIComponent(id)}/${receipt ? "send-receipt" : "resend"}`);
      toast.success(receipt ? "Payment receipt emailed to the customer." : "Payment link emailed to the customer.");
      await refresh(true);
    } catch (error) {
      const message = axios.isAxiosError(error) ? error.response?.data?.error : undefined;
      toast.error(message || "The email could not be sent.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="rounded-2xl border border-[#e8c8a4] bg-gradient-to-br from-[#fffaf2] to-white p-4 shadow-sm sm:p-5" aria-label="Stripe payment request">
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#6b2b12] text-white"><ShieldCheck className="h-5 w-5" /></span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-black text-[#432719]">Secure Stripe payment</h3>
              <p className="mt-0.5 text-xs text-muted-foreground">For calls and email requests · {bookingReference}</p>
            </div>
            <Button type="button" variant="outline" size="sm" className="h-9 bg-white" onClick={() => void refresh()} disabled={loading || busy} aria-label="Refresh payment requests">
              <RefreshCw className={`mr-1.5 h-4 w-4 ${loading ? "animate-spin" : ""}`} /> Refresh
            </Button>
          </div>
          <p className="mt-3 text-sm leading-relaxed text-[#5a4739]">Choose the agreed amount, then send the customer to Stripe’s hosted checkout. Never take or enter card details by phone or email.</p>
          {!customerEmail.trim() && <p className="mt-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm font-semibold text-amber-950">Add the customer’s email to this booking before creating a payment request.</p>}
          {emailOptOut && <p className="mt-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">Email is stopped for this customer. The link can be copied and shared through a permitted channel.</p>}
          {!ready && <p className="mt-3 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-900">Stripe is not configured for this environment. Payment requests are disabled until the appropriate Stripe key and webhook secret are configured.</p>}
          {ready && stripeMode === "test" && <p className="mt-3 rounded-xl border border-sky-200 bg-sky-50 p-3 text-sm text-sky-950"><strong>Stripe test mode.</strong> Links here cannot collect live funds and are never emailed to customers. Use them only for sandbox checks.</p>}

          <div className="mt-4 grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            <div>
              <Label htmlFor={`payment-purpose-${bookingId}`}>Payment type</Label>
              <Select value={purpose} onValueChange={(value: "BALANCE" | "ASSESSMENT") => setPurpose(value)}>
                <SelectTrigger id={`payment-purpose-${bookingId}`} className="mt-1 min-h-11 bg-white"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="BALANCE">Full quoted service balance</SelectItem>
                  <SelectItem value="ASSESSMENT">Inspection / assessment fee</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {purpose === "ASSESSMENT" ? (
              <div>
                <Label htmlFor={`assessment-amount-${bookingId}`}>Assessment fee (CAD)</Label>
                <Input id={`assessment-amount-${bookingId}`} inputMode="decimal" value={assessmentAmount} onChange={(event) => setAssessmentAmount(event.target.value)} className="mt-1 min-h-11 bg-white" aria-invalid={!validAssessment} />
                <p className="mt-1 text-xs text-muted-foreground">Confirm this fee with the customer first. Any paid assessment is credited toward the saved service balance.</p>
              </div>
            ) : (
              <div className="rounded-xl border border-[#ead8bf] bg-white p-3">
                <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">Saved service quote</p>
                <p className="mt-1 text-sm font-bold text-[#6b2b12]">{serviceName || "Service"}</p>
                <p className="mt-1 text-lg font-black text-[#6b2b12]">{quoteAmount?.trim() || "No saved quote"}</p>
                {!quoteAmount?.trim() && <p className="mt-1 text-xs text-muted-foreground">Save the agreed CAD quote in the workflow before creating the full balance link.</p>}
              </div>
            )}
          </div>
          <Button type="button" onClick={() => void createPaymentRequest()} disabled={busy || loading || !ready || !customerEmail.trim() || hasOpen || (purpose === "BALANCE" && !quoteAmount?.trim()) || (purpose === "ASSESSMENT" && !validAssessment)} className="mt-4 min-h-12 w-full bg-[#c73708] text-base font-bold hover:bg-[#a92e07]">
            {busy ? <LoaderCircle className="mr-2 h-4 w-4 animate-spin" /> : <Mail className="mr-2 h-4 w-4" />}
            {emailOptOut ? "Create secure Stripe link" : "Create link and email customer"}
          </Button>
          {hasOpen && <p className="mt-2 text-xs leading-relaxed text-muted-foreground">An open request already exists. Use its link below or let it expire before creating a different amount.</p>}

          <div className="mt-4 space-y-2">
            {loading && requests.length === 0 ? <p className="rounded-xl border bg-white p-3 text-sm text-muted-foreground">Loading payment history…</p> : null}
            {!loading && requests.length === 0 ? <p className="rounded-xl border bg-white p-3 text-sm text-muted-foreground">No Stripe payment requests have been sent for this booking.</p> : null}
            {requests.map((request) => (
              <article key={request.id} className="rounded-xl border border-[#ead8bf] bg-white p-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-black text-[#432719]">{formatCad(request.amountCents)}</p>
                    <p className="text-xs text-muted-foreground">{request.purpose === "ASSESSMENT" ? "Inspection / assessment" : "Service balance"}{request.createdAt ? ` · ${new Date(request.createdAt).toLocaleString()}` : ""}</p>
                  </div>
                  <span className={`rounded-full px-2.5 py-1 text-xs font-black ${request.status === "PAID" ? "bg-emerald-100 text-emerald-800" : request.status === "OPEN" ? "bg-amber-100 text-amber-900" : "bg-slate-100 text-slate-700"}`}>
                    {request.status === "PAID" ? "Paid by Stripe" : request.status === "OPEN" ? "Awaiting payment" : request.status}
                  </span>
                </div>
                {request.expiresAt && request.status === "OPEN" && <p className="mt-1 text-xs text-muted-foreground">Link expires {new Date(request.expiresAt).toLocaleString()}.</p>}
                {request.status === "OPEN" && request.checkoutUrl && (
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <Button type="button" variant="outline" size="sm" className="min-h-10 bg-white" onClick={() => void copyLink(request.checkoutUrl!)}><Copy className="mr-1.5 h-4 w-4" /> Copy link</Button>
                    <Button type="button" variant="outline" size="sm" className="min-h-10 bg-white" onClick={() => void resend(request.id)} disabled={busy || Boolean(emailOptOut)}><Send className="mr-1.5 h-4 w-4" /> Email again</Button>
                    <a className="col-span-2 inline-flex min-h-10 items-center justify-center gap-2 rounded-md border bg-white px-3 text-sm font-semibold text-[#6b2b12]" href={request.checkoutUrl} target="_blank" rel="noreferrer"><ExternalLink className="h-4 w-4" /> Preview Stripe checkout</a>
                  </div>
                )}
                {request.status === "PAID" && (
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                    <p className="flex items-center gap-1.5 text-xs font-semibold text-emerald-800"><CheckCircle2 className="h-4 w-4" /> Confirmed by Stripe{request.paidAt ? ` · ${new Date(request.paidAt).toLocaleString()}` : ""}</p>
                    <Button type="button" variant="outline" size="sm" onClick={() => void resend(request.id, true)} disabled={busy || Boolean(emailOptOut)}>Send receipt</Button>
                  </div>
                )}
              </article>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
