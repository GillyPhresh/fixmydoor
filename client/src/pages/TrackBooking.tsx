import { ClientBell } from "../components/ClientBell";
import { preferred } from "../components/bookingDates";
import {priceCode,rateName} from "@shared/service-prices";
import { VisitTools } from "../components/ServiceDesk";
import axios from "axios";
import { useEffect, useState } from "react";
import { useRoute } from "wouter";
import { Calendar, Clock, Mail, Phone, Video } from "lucide-react";
import type { Booking } from "@shared/types";

type TrackedBooking = Pick<
  Booking,
  | "repairType"
  | "status"
  | "preferredDate"
  | "appointmentTime"
  | "quoteAmount"
  | "invoiceStatus"
  | "paymentStatus"
  | "visitMode"
  | "timeZone"
> & {
  statusHistory: { status: string; changedAt: string }[];
  consultation?: {
    scheduledAt: string;
    durationMinutes: number;
    meetingUrl: string;
    completedAt: string | null;
    customerSummary: string;
  } | null;
  completionSummaries?: string[];
};
import "./service-tracker.scss";
export default function TrackBooking() {
  const [, params] = useRoute<{ token: string }>("/track/:token");
  const token = params?.token ?? "";
  const [booking, setBooking] = useState<TrackedBooking | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [paymentNotice, setPaymentNotice] = useState("");
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    if (!token) {
      setError("This tracking link is missing a booking token.");
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    setLoading(true);
    setBooking(null);
    axios
      .get<{ booking: TrackedBooking }>(
        `/api/bookings/track/${encodeURIComponent(token)}`,
        { signal: controller.signal, timeout: 15000 }
      )
      .then(({ data }) => {
        setBooking(data.booking);
        setError("");
        const paymentAttempt = new URLSearchParams(window.location.search).get("payment");
        if (paymentAttempt === "processing") {
          const state = String(data.booking.paymentStatus || "").toLowerCase();
          setPaymentNotice(state === "paid" || state === "partially paid"
            ? "Stripe has confirmed your payment. This page shows the latest FixMyDoor status."
            : "Stripe returned you to FixMyDoor. We are waiting for its secure confirmation. If you just paid, refresh the payment status in a moment.");
        } else if (paymentAttempt === "not-completed") {
          setPaymentNotice("Stripe checkout was not completed. No payment was recorded for this checkout. Contact FixMyDoor if you need a new link.");
        }
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setError(
          "We could not find this booking. Please contact FixMyDoor Services if you need help."
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [token]);

  const refreshPaymentStatus = async () => {
    if (!token) return;
    setRefreshing(true);
    try {
      const { data } = await axios.get<{ booking: TrackedBooking }>(`/api/bookings/track/${encodeURIComponent(token)}`, { timeout: 15000 });
      setBooking(data.booking);
      const state = String(data.booking.paymentStatus || "").toLowerCase();
      setPaymentNotice(state === "paid" || state === "partially paid"
        ? "Stripe has confirmed your payment. This page shows the latest FixMyDoor status."
        : "Payment confirmation is still processing. Please check again shortly; do not pay a second time while Stripe is confirming it.");
    } catch {
      setPaymentNotice("We could not refresh the payment status right now. Please try again shortly.");
    } finally {
      setRefreshing(false);
    }
  };

  const [fr, setFr] = useState(
    () =>
      new URLSearchParams(location.search).get("lang") === "fr" ||
      document.documentElement.lang === "fr"
  );
  const t = (en: string, f: string) => (fr ? f : en);
  const label = (s: string) =>
    ({
      PENDING: t("Request received", "Demande reçue"),
      CONFIRMED: t("Appointment confirmed", "Rendez-vous confirmé"),
      IN_PROGRESS: t("Work in progress", "Travaux en cours"),
      COMPLETED: t("Work complete", "Travaux terminés"),
      CANCELLED: t("Request cancelled", "Demande annulée"),
    })[s] || s;
  const fmt = (value: string, zone?: string | null) => {
    const d = new Date(value);
    if (!Number.isFinite(+d)) return value;
    try {
      return d.toLocaleString(fr ? "fr-CA" : "en-CA", {
          day: "numeric",
          month: "short",
          year: "numeric",
          hour: "numeric",
          minute: "2-digit",
          timeZoneName: "short",
          ...(zone ? { timeZone: zone } : {}),
        });
    } catch {
      return d.toLocaleString(fr ? "fr-CA" : "en-CA");
    }
  };
  return (
    <main className="service-tracker" lang={fr ? "fr" : "en"}>
      <header>
        <a href="/">
          <img src="/email-mark-v1.png" alt="" />
          <span>
            FixMyDoor<small>Services</small>
          </span>
        </a>
        <button
          type="button"
          onClick={() => setFr(!fr)}
          aria-label={fr ? "English" : "Français"}
        >
          {fr ? "EN" : "FR"}
        </button>
      </header>
      {loading ? (
        <p role="status">
          {t("Opening your request…", "Ouverture de votre demande…")}
        </p>
      ) : error || !booking ? (
        <p role="alert">
          {t(
            error,
            "Demande introuvable. Vérifiez le lien ou contactez notre équipe."
          )}
        </p>
      ) : (
        <>
          <div className="visit-heading">
            <div>
              <span>{t("My service request", "Ma demande")}</span>
              <h1>{rateName(priceCode(booking.repairType)??booking.repairType.replaceAll("-", " "),fr)}</h1>
              <strong>
                <Clock size={16} />
                {label(booking.status)}
              </strong>
            </div>
            <img alt="" src="/email-service-v1.jpg" />
          </div>
          {paymentNotice && (
            <section className="mx-4 mt-4 rounded-2xl border border-[#e8c8a4] bg-[#fff7e9] p-4 text-sm leading-relaxed text-[#4b2a18] sm:mx-0" role="status">
              <p className="font-bold">{t("Payment update", "Mise à jour du paiement")}</p>
              <p className="mt-1">{paymentNotice}</p>
              {new URLSearchParams(window.location.search).get("payment") === "processing" && (
                <button type="button" onClick={() => void refreshPaymentStatus()} disabled={refreshing} className="mt-3 inline-flex min-h-10 items-center justify-center rounded-xl bg-[#6b2b12] px-4 font-bold text-white disabled:opacity-60">
                  {refreshing ? t("Checking…", "Vérification…") : t("Refresh payment status", "Actualiser le statut du paiement")}
                </button>
              )}
            </section>
          )}
          <div className="visit-content">
            <div id="booking-actions" className={booking.consultation ? "max-md:order-last scroll-mt-24" : ""}><VisitTools key={token} token={token} fr={fr} /></div>
            <aside>
              <section>
                <h2>
                  <Calendar />
                  {t("Appointment", "Rendez-vous")}
                </h2>
                {booking.status === "CANCELLED" ? (
                  label(booking.status)
                ) : booking.consultation ? null : booking.appointmentTime ? (
                  <strong>{fmt(booking.appointmentTime, booking.timeZone)}</strong>
                ) : (
                  <>
                    <strong>
                      {t("Preferred date", "Date souhaitée")} ·{" "}
                      {preferred(booking.preferredDate, fr)}
                    </strong>
                    <p>
                      {t(
                        "We’ll confirm your time separately.",
                        "Nous confirmerons l’heure séparément."
                      )}
                    </p>
                  </>
                )}
                {booking.visitMode === "REMOTE" && booking.status !== "CANCELLED" && !booking.consultation && (
                  <p className="mt-3 rounded-xl border border-[#ead8bf] bg-[#fff8ed] p-3 text-sm leading-relaxed">
                    {String(booking.paymentStatus || "").toLowerCase() === "paid"
                      ? t("Your payment is recorded. Management will add the confirmed time and private meeting link here.", "Votre paiement est enregistré. La direction ajoutera ici l’heure confirmée et le lien privé.")
                      : t("We’ll confirm your video call after Stripe verifies full payment. If you already paid, check your receipt or contact us before trying again.", "Nous confirmerons votre appel vidéo après la vérification du paiement intégral par Stripe. Si vous avez déjà payé, vérifiez votre reçu ou contactez-nous avant de réessayer.")}
                  </p>
                )}
                {booking.consultation && (
                  <div className="mt-4 rounded-2xl border border-[#ead8bf] bg-[#fff8ed] p-4">
                    <h3 className="flex items-center gap-2 font-bold"><Video size={18} />{t("20-minute video assessment", "Évaluation vidéo de 20 minutes")}</h3>
                    <p className="mt-2 font-semibold">{fmt(booking.consultation.scheduledAt, booking.timeZone)}</p>
                    {booking.consultation.meetingUrl && !booking.consultation.completedAt && (
                      <a className="mt-3 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#b6380a] px-4 py-3 font-bold text-white sm:w-auto" href={booking.consultation.meetingUrl} target="_blank" rel="noopener noreferrer">
                        <Video size={18} />{t("Join consultation", "Rejoindre la consultation")}
                      </a>
                    )}
                    {booking.consultation.completedAt && booking.consultation.customerSummary && (
                      <div className="mt-4 border-t border-[#ead8bf] pt-3">
                        <strong>{t("Your consultation summary", "Résumé de votre consultation")}</strong>
                        <p className="mt-1 whitespace-pre-wrap">{booking.consultation.customerSummary}</p>
                      </div>
                    )}
                    {!booking.consultation.completedAt && <p className="mt-3 text-sm leading-relaxed">{t("Check your camera and microphone. Have photos ready and show the problem from a safe position.", "Vérifiez la caméra et le micro. Préparez vos photos et montrez le problème en toute sécurité.")}</p>}
                    <p className="mt-3 text-xs leading-relaxed text-[#6b584b]">{t("Calls are not recorded by FixMyDoor by default. Video guidance cannot replace emergency help or licensed work.", "FixMyDoor n’enregistre pas les appels par défaut. Les conseils vidéo ne remplacent pas les services d’urgence ni les travaux réglementés.")}</p>
                    <p className="mt-2 text-xs leading-relaxed text-[#6b584b]">{t("The assessment covers video guidance only. Any repair, materials or on-site visit is quoted separately and depends on technician availability.", "L’évaluation couvre uniquement les conseils vidéo. Les réparations, matériaux et visites sur place font l’objet d’un devis distinct et dépendent de la disponibilité d’un technicien.")}</p>
                  </div>
                )}
                {booking.visitMode === "REMOTE" && booking.status === "CONFIRMED" && (
                  <p className="mt-3 text-sm leading-relaxed text-[#6b584b]">{t("Reschedule free at least 24 hours ahead. Management reviews cancellations and refunds.", "Report gratuit au moins 24 heures à l’avance. La direction examine les annulations et remboursements.")} <a className="font-semibold underline" href="#booking-actions" onClick={() => {
                    const details = document.querySelector<HTMLDetailsElement>("#booking-actions details");
                    if (details) details.open = true;
                  }}>{t("Change my booking", "Modifier ma réservation")}</a></p>
                )}
              </section>
              {(booking.quoteAmount ||
                booking.invoiceStatus ||
                booking.paymentStatus) && (
                <section>
                  <h2>{t("Billing", "Facturation")}</h2>
                  {booking.quoteAmount && (
                    <p>
                      {t("Quote", "Devis")} · {booking.quoteAmount}
                    </p>
                  )}
                  {booking.invoiceStatus && (
                    <p>
                      {t("Invoice", "Facture")} · {booking.invoiceStatus}
                    </p>
                  )}
                  {booking.paymentStatus && (
                    <p>
                      {t("Payment", "Paiement")} · {booking.paymentStatus}
                    </p>
                  )}
                </section>
              )}
              {booking.completionSummaries?.map((summary, i) => (
                <section key={i}>
                  <h2>{t("Completed work", "Travaux réalisés")}</h2>
                  <p>{summary}</p>
                </section>
              ))}
              <details>
                <summary>{t("Booking alerts", "Notifications")}</summary>
                <ClientBell token={token} fr={fr} />
              </details>
              {!!booking.statusHistory?.length && (
                <details>
                  <summary>{t("Status history", "Historique")}</summary>
                  {booking.statusHistory.map((entry, i) => (
                    <p key={i}>
                      <strong>{label(entry.status)}</strong>
                      <br />
                      {fmt(entry.changedAt)}
                    </p>
                  ))}
                </details>
              )}
            </aside>
          </div>
        </>
      )}
      <footer>
        <a href="tel:+14383471823">
          <Phone size={18} />
          +1 (438) 347-1823
        </a>
        <a href="mailto:booking@fixmydoor.ca">
          <Mail size={18} />
          booking@fixmydoor.ca
        </a>
      </footer>
    </main>
  );
}
