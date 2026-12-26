import { useEffect, useState } from "react";
import axios from "axios";
import { useDesignLanguage } from "@/components/language";
import { Wordmark } from "@/components/PublicChrome";
import "./portal.css";

type Request = { valid: boolean; reference: string; description: string; amountCents: number; status: string; expiresAt: string };
export default function MaterialApproval() {
  const { language } = useDesignLanguage();
  const fr = language === "fr";
  const [token] = useState(() => window.location.hash.slice(1));
  const [request, setRequest] = useState<Request | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  useEffect(() => {
    if (!/^[A-Za-z0-9_-]{43}$/.test(token)) {
      setError(fr ? "Lien manquant ou invalide. Communiquez avec FixMyDoor." : "This link is missing or invalid. Contact FixMyDoor for help.");
      return;
    }
    void axios.post<Request>("/api/portal/public/material-approval/lookup", { token }, { withCredentials: true, headers: { "Cache-Control": "no-store" } })
      .then(result => setRequest(result.data))
      .catch(() => setError(fr ? "Ce lien est expiré ou déjà utilisé. Communiquez avec FixMyDoor." : "This link has expired or was already answered. Contact FixMyDoor."))
      .finally(() => window.history.replaceState(null, "", window.location.pathname));
  }, [token, fr]);
  const respond = async (decision: "CONSENT" | "DECLINE") => {
    setBusy(true); setError("");
    try {
      await axios.post("/api/portal/public/material-approval/decision", { token, decision }, { withCredentials: true, headers: { "Cache-Control": "no-store" } });
      setRequest(current => current ? { ...current, status: decision === "CONSENT" ? "CUSTOMER_CONSENTED" : "CUSTOMER_DECLINED" } : current);
      setMessage(decision === "CONSENT"
        ? (fr ? "Votre consentement est enregistré. Attendez l’autorisation distincte de FixMyDoor avant tout paiement comptant." : "Your consent is recorded. Wait for separate FixMyDoor approval before any cash payment.")
        : (fr ? "Votre refus est enregistré. Aucun paiement additionnel n’est autorisé." : "Your decline is recorded. No additional payment is authorized."));
    } catch {
      setError(fr ? "La réponse n’a pas pu être enregistrée. Réessayez ou communiquez avec FixMyDoor." : "Your response could not be recorded. Retry or contact FixMyDoor.");
    } finally { setBusy(false); }
  };
  const amount = request ? new Intl.NumberFormat(fr ? "fr-CA" : "en-CA", { style: "currency", currency: "CAD" }).format(request.amountCents / 100) : "";
  return <main className="portal-page" lang={fr ? "fr" : "en"}>
    <header className="portal-topline"><a className="portal-brand" href="/"><Wordmark/></a><span>{fr ? "Autorisation de matériaux" : "Materials approval"}</span></header>
    <section className="portal-auth-card customer-access">
      <div className="portal-eyebrow">{fr ? "VOTRE SÉCURITÉ" : "YOUR PAYMENT SAFETY"}</div>
      <h1>{fr ? "Vérifiez les matériaux proposés" : "Review the proposed materials"}</h1>
      <p>{fr ? "Le technicien doit signaler l’achat nécessaire. Votre réponse ne paie rien et n’autorise pas encore le technicien à recevoir de l’argent comptant." : "The technician must explain the required purchase. Your response does not charge you and does not yet authorize the technician to collect cash."}</p>
      {error && <div className="portal-error" role="alert">{error}</div>}
      {message && <div className="portal-notice" role="status">{message}</div>}
      {request && <div className="portal-list-row"><div><strong>{request.reference}</strong><p>{request.description}</p><p>{fr ? "Montant exact demandé" : "Exact amount requested"}: <strong>{amount}</strong></p><small>{fr ? "Matériaux seulement; main-d’œuvre et frais de service exclus." : "Materials only; labour and service fees are excluded."}</small></div></div>}
      {request?.status === "REQUESTED" && <div className="portal-actions"><button className="portal-primary" disabled={busy} onClick={() => void respond("CONSENT")}>{fr ? "Je consens à ce montant exact" : "I consent to this exact amount"}</button><button className="portal-secondary" disabled={busy} onClick={() => void respond("DECLINE")}>{fr ? "Je refuse" : "I decline"}</button></div>}
      {request && request.status !== "REQUESTED" && <p className="portal-notice" role="status">
        {request.status==="AUTHORIZED" && Date.parse(request.expiresAt)>Date.now() ?
          (fr?"La direction autorise ce montant exact pour les matériaux seulement. Valide jusqu’au ":"Management approved this exact amount for materials only. Valid until ")+new Date(request.expiresAt).toLocaleString(fr?"fr-CA":"en-CA") :
          ["COLLECTED","RECEIVED"].includes(request.status) ? (fr?"Le paiement a déjà été déclaré. Ne payez pas de nouveau.":"Collection was already reported. Do not pay again.") :
          request.status==="CUSTOMER_CONSENTED" ? (fr?"En attente de la direction. Rouvrez le lien avant tout paiement.":"Awaiting management approval. Reopen this link before paying.") :
          (fr?"Aucun paiement autorisé.":"No payment authorized.")}
      </p>}
      <p className="portal-help">{fr ? "Ne payez jamais un compte personnel. L’autorisation finale doit venir de FixMyDoor Services." : "Never pay a personal account. Final authorization must come from FixMyDoor Services."} · <a href="mailto:booking@fixmydoor.ca">booking@fixmydoor.ca</a></p>
    </section>
  </main>;
}
