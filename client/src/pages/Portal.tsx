import { registration } from "../../../shared/registration";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { InvoiceSheet } from "../../../shared/InvoiceSheet";
import {Choice,Province} from "@/components/Choices";
import {applyLocationDefault} from "@/components/language";
import { provinces as CanadianRegions } from "@shared/regions";
import { allowsVideo,visitProblem } from "@shared/visit-policy";
import {localizedScope,rateName} from "@shared/service-prices";
import {openPayment} from "../components/ServiceDesk";
import {Rewards} from "../components/Rewards";
import {Statement,type Entry} from "../components/Statement";
import {ClientBell} from "../components/ClientBell";
import {preferred} from "../components/bookingDates";
import {Membership} from "@/components/Plans";
import {WorkCamera} from "./FieldKit";
import { AddressForm, QuotePrint, TechnicianDay } from "./VisitTools";
import {PasswordInput} from "@/components/Interface";
import {Visit} from "./Visit";
import AccountTools from "../components/AccountTools";
import { ChangeRequest,PaymentNotice,NoticeCentre,PolicyLink,ReportLink } from "./Policies";
import CustomerWorkspace from "./CustomerWorkspace";
import {MobileDock, Wordmark, scene} from "@/components/PublicChrome";
import { CalendarDays, ClipboardList, FileText, Printer, Wrench, House, UserRound } from "lucide-react";
import { useDesignLanguage } from "@/components/language";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import axios from "axios";
import { useLocation } from "wouter";
import "./portal.css";


type Kind = "CUSTOMER" | "TECHNICIAN" | "ORGANIZATION";
export type Account = { id: string; name: string; email: string; kind: Kind; organizations: { id: string; name: string; role: string }[] };
type Property = { id: string; label: string; type: string; address: string; city: string; province: string; postalCode: string; country: string };
type Booking = { id: string; visitMode: string; repairType: string; status: string; preferredDate?: string | null; appointmentTime?: string | null; createdAt: string; propertyId?: string | null };
type QuoteLine = { id: string; kind: string; description: string; quantity: number; unitCents: number };
type Quote = { createdAt?:string; id: string; description: string; status: string; currency: string; expiresOn: string; subtotalCents: number; taxLabel: string; taxCents: number; totalCents: number; version: number; lines: QuoteLine[]; testCheckoutAvailable?: boolean; depositRequest?: { amountCents: number; dueOn: string } | null; job?: { id: string; status: string } | null };
type InvoicePayment = { id: string; cents: number; method: string; reference: string; createdAt: string };
type Invoice = { issuedAt?:string; subtotalCents?:number; gstCents?:number; qstCents?:number; taxCents?:number; taxLabel?:string; gstRegistration?:string; qstRegistration?:string; id: string; number: string; description: string; totalCents: number; paidCents: number; balanceCents: number; currency: string; status: string; dueOn: string; lines?: string; onlinePaymentAvailable: boolean; pendingCents?:number; depositCents?:number; payments: InvoicePayment[] };
export function printRecordedPayment(invoice: Invoice, payment: InvoicePayment, customer: string, translate: (label: string) => string) {
  const receipt = window.open("", "_blank", "popup,width=620,height=650");
  if (!receipt) return false;
  receipt.opener = null;
  const doc = receipt.document;
  doc.title = translate("Payment receipt");
  doc.body.style.cssText = "font:16px system-ui;max-width:38rem;margin:3rem auto;padding:0 1.5rem";
  const heading = doc.createElement("h1");
  heading.textContent = translate("Payment receipt");
  doc.body.append(heading);
  for (const value of [
    "FixMyDoor Services",
    customer,
    translate("Receipt number") + ": " + payment.id,
    translate("Invoices") + ": " + invoice.number,
    payment.createdAt.slice(0, 10),
    money(payment.cents, invoice.currency) + " " + invoice.currency,
    payment.reference,
    translate("Balance due") + ": " + money(invoice.balanceCents, invoice.currency),
  ]) {
    const line = doc.createElement("p");
    line.textContent = value;
    doc.body.append(line);
  }
  receipt.focus();
  receipt.print();
  return true;
}
type Job = { id: string; reference?: string; category: string; status: string; startsAt?: string | null; endsAt?: string | null; technicianResponseDueAt?: string | null; customerSummary?: string; photos: { id: string; kind: string; createdAt: string }[]; technicianResponse?: string; version?: number; location?: string; description?: string; sitePinSet?: boolean; completionEvidence?: { accuracyMeters: number; distanceMeters: number; submittedAt: string } | null; materialCashApprovals?: { id: string; description: string; amountCents: number; status: string; emailState: string; customerConsentAt: string | null; managementApprovedAt: string | null; tokenExpiresAt: string; createdAt: string }[]; customer?: { name: string; phone: string }; property?: { address: string; city: string; province: string } | null };
type Membership = { plan: string; status: string; billingPeriod: string; startsOn?: string | null; renewsOn?: string | null; includedBenefits: string };
type TechnicianDocument = { id: string; kind: string; originalName: string; mediaType: string; status: string; reviewNote: string; expiresOn?: string | null; createdAt: string };
export type Dashboard = {
  referral?:string;
  receipts?:string[];
  daysOff?:{start:string;end:string}[];
  rating?:{count:number;average:number}|null;
  connectReady?:boolean;statement?:Entry[];
  kind: Kind;
  scope?: { customerId: string; organizationId: string | null; role: string };
  customer?: { id: string; name: string; email?: string; phone: string; preferredContactMethod?: string; category?: string; status?: string };
  profile?: { id: string; name: string; phone: string; city: string; province: string; baseFsa: string; serviceRadiusKm: number; requestedCategories: string; experience: string; available: boolean; status: string };
  documents?: TechnicianDocument[];
  properties?: Property[];
  bookings?: Booking[];
  quotations?: Quote[];
  invoices?: Invoice[];
  jobs?: Job[];
  agreements?: { id: string; propertyId: string; scope: string; startOn: string; endOn: string; cents: number; status: string }[];
  communicationPreferences?: Record<string, { granted: boolean; capturedAt: string }>;
  memberships?: { id: string; name: string; role: string }[];
  membership?: Membership | null;
};

const fr: Record<string, string> = {
  "Do not collect cash for labour or service. Materials cash is allowed only after the customer consents to the exact purchase and FixMyDoor management approves it.": "Ne percevez pas d’argent comptant pour la main-d’œuvre ou le service. Le comptant pour les matériaux est permis seulement après le consentement du client au montant exact et l’approbation de la direction de FixMyDoor.",
  "Verified job closeout": "Clôture vérifiée",
  "Request approval for required materials": "Demander l’autorisation pour les matériaux nécessaires",
  "Send for customer consent": "Envoyer au client pour consentement",
  "Report exact cash collected": "Signaler le montant exact reçu",
  "Verify location and submit completion": "Vérifier l’emplacement et envoyer",
  "Customer consent and FixMyDoor approval are both recorded. Collect only this exact amount, then report it. Upload the materials purchase receipt after buying the approved items.": "Le consentement du client et l’autorisation de FixMyDoor sont enregistrés. Percevez uniquement ce montant exact, puis signalez-le. Téléversez le reçu après l’achat des articles autorisés.",
  "Materials receipt uploaded securely.": "Reçu d’achat téléversé de façon sécurisée.",
  "Cash collection reported. FixMyDoor must confirm it received the cash.": "Le paiement comptant est signalé. FixMyDoor doit confirmer la réception des fonds.",
  "Completion evidence submitted for management review. The customer is emailed after the job is approved.": "Preuve de fin de travaux envoyée à la direction. Le client recevra un courriel après approbation.",
  "Materials used (no extra charge without approval)": "Matériaux utilisés (aucun frais supplémentaire sans autorisation)",
  "Print invoice / Save PDF":"Imprimer la facture / Enregistrer en PDF", "Subtotal before tax":"Sous-total avant taxes", "Issued on":"Date d’émission", "Taxes included":"Taxes incluses",
  "Pay balance":"Payer le solde","Pay deposit":"Payer l’acompte","Refresh invoice":"Actualiser la facture","Resume checkout":"Reprendre le paiement","Stripe refund":"Remboursement Stripe",
  "Checkout started. Check payment history before retrying.":"Paiement commencé. Vérifiez l’historique avant de réessayer.",
  "Secure card payment through Stripe":"Paiement par carte sécurisé avec Stripe",
  "Checkout unavailable. Refresh the invoice and check payment history before retrying.":"Paiement indisponible. Actualisez la facture et vérifiez l’historique avant de réessayer.",
  "Pay deposit (test mode)": "Payer en mode test", "Stripe test refund": "Remboursement de test Stripe", "Stripe test card": "Carte de test Stripe", "Unable to start test checkout.": "Impossible de lancer le paiement test.", "Requested deposit": "Acompte demandé", "Deposit due": "Date limite de paiement", "Payment receipt": "Reçu de paiement", "Receipt number": "Numéro de reçu", "Print receipt": "Imprimer le reçu", "Allow pop-ups to print the receipt.": "Autorisez les fenêtres contextuelles pour imprimer le reçu.", "Payment history": "Historique des paiements", Cash: "Espèces", Cheque: "Chèque", "Bank transfer": "Virement bancaire", "Invoice total": "Total de la facture", "Amount paid": "Montant payé", "Invoice details": "Détails de la facture", "Due date": "Échéance", "Payment reference": "Référence de paiement", "Issued": "Émise", "Partially paid": "Partiellement payée", "Paid": "Payée", "Voided": "Annulée", "Draft": "Brouillon", "Your approved assignments, availability and work reports.": "Vos mandats approuvés, vos disponibilités et vos rapports de travail.", "Customer portal": "Portail client", "Technician portal": "Portail technicien", "Business portal": "Portail entreprise", "Sign in": "Connexion", "Email address": "Adresse courriel", Password: "Mot de passe", "Full name": "Nom complet", "Create account": "Créer un compte", "Activate your access": "Activer votre accès", "Return to sign in": "Retour à la connexion", "Sign out": "Déconnexion", "English": "English", "Français": "Français", "Welcome back": "Bon retour", "Your services, organized": "Vos services, organisés", "Active services": "Services actifs", "Quotes to review": "Devis à examiner", "Balance due": "Solde dû", Properties: "Propriétés", "Service requests": "Demandes de service", "Request a service": "Demander un service", "Service type": "Type de service", "Visit type": "Type de visite", "On-site service": "Service sur place", "Remote consultation": "Consultation à distance", "Preferred date": "Date souhaitée", "Describe the work": "Décrivez le travail", Submit: "Envoyer", "Your request is in your portal.": "Votre demande est dans votre portail.", Quotations: "Devis", Accept: "Accepter", Decline: "Refuser", Invoices: "Factures", "Online payment is unavailable for this invoice. Contact FixMyDoor to arrange payment.": "Le paiement en ligne n’est pas disponible. Communiquez avec FixMyDoor pour organiser le paiement.", "Service history": "Historique des services", "Communication preferences": "Préférences de communication", "Promotional messages are optional and currently disabled by the business.": "Les communications promotionnelles sont facultatives et désactivées par l’entreprise.", "Save preferences": "Enregistrer les préférences", "Save profile": "Enregistrer le profil", Phone: "Téléphone", "Preferred contact": "Contact préféré", "Choose a property": "Choisir une propriété", "No properties are linked to this account yet.": "Aucune propriété n’est liée à ce compte.", "Contact FixMyDoor to add a property before requesting service.": "Communiquez avec FixMyDoor pour ajouter une propriété avant de demander un service.", "Assigned work": "Travaux assignés", Availability: "Disponibilité", Available: "Disponible", Unavailable: "Indisponible", "Membership foundation": "Adhésion", "No billing is active. Membership plans are records only.": "Aucune facturation n’est active. Les adhésions sont uniquement des dossiers.", "Accept assignment": "Accepter le mandat", "Decline assignment": "Refuser le mandat", "Start work": "Commencer le travail", "Submit completion report": "Envoyer le rapport de fin", "Work performed": "Travaux effectués", Materials: "Matériaux", "Customer summary": "Résumé client", "Labour minutes": "Minutes de travail", "Upload work photo": "Téléverser une photo du travail", "Before photo": "Photo avant", "After photo": "Photo après", "Materials purchase receipt": "Reçu d’achat des matériaux", "No assigned work right now.": "Aucun travail assigné pour le moment.", "No requests yet.": "Aucune demande pour le moment.", "No quotations to display.": "Aucun devis à afficher.", "No invoices to display.": "Aucune facture à afficher.", "Request additional work": "Demander un autre service", "Update organization profile": "Mettre à jour le profil de l’entreprise", "Organization": "Entreprise", "Membership role": "Rôle", "Upcoming appointment": "Prochain rendez-vous", "Completed": "Terminé", "Pending": "En attente", "In progress": "En cours", "Contact email changes require staff verification.": "Le changement de courriel nécessite une vérification par le personnel.", "Forgot password?": "Mot de passe oublié?", "Recover account": "Récupérer le compte", "Send recovery instructions": "Envoyer les instructions de récupération", "Set a new password": "Définir un nouveau mot de passe", "Complete password reset": "Terminer la réinitialisation", "Recovery link": "Lien de récupération", "Enter the email address linked to your portal account. If eligible, we will provide a recovery link.": "Saisissez l’adresse courriel associée à votre compte. Si celui-ci est admissible, un lien de récupération vous sera fourni.", "Use the verified recovery link sent for your portal account.": "Utilisez le lien de récupération vérifié envoyé pour votre compte.",
};
fr["Respond by"] = "Répondre avant";
Object.assign(fr, {
  "Verification documents": "Documents de vérification",
  "Securely upload requested licence, insurance or training documents. Staff must review them before regional service eligibility is granted.": "Téléversez de façon sécurisée les permis, preuves d’assurance ou formations demandés. L’équipe doit les examiner avant d’autoriser les services régionaux.",
  "Verification status": "État de la vérification",
  "Document type": "Type de document",
  "Trade licence": "Permis professionnel",
  "Insurance": "Assurance",
  "Training or qualification": "Formation ou qualification",
  "Identity document": "Pièce d’identité",
  "Other requested document": "Autre document demandé",
  "Expiry date (if applicable)": "Date d’expiration (s’il y a lieu)",
  "Choose PDF or image up to 5 MB": "Choisissez un PDF ou une image de 5 Mo maximum",
  "Upload document": "Téléverser le document",
  "Document uploaded for review.": "Document téléversé pour examen.",
  "No verification documents submitted yet.": "Aucun document de vérification transmis.",
  "Your account is awaiting verification. You can submit documents; job offers and availability stay disabled until staff approves your profile and coverage.": "Votre compte est en attente de vérification. Vous pouvez transmettre des documents; les offres et disponibilités restent désactivées jusqu’à l’approbation de votre profil et de votre secteur.",
  "Approved technician profile": "Profil de technicien approuvé",
  "Verified": "Vérifié",
  "Rejected": "Refusé",
});
const translate = (language: "EN" | "FR", value: string) => language === "FR" ? fr[value] ?? value : value;
const money = (cents: number, currency = "CAD") => new Intl.NumberFormat(undefined, { style: "currency", currency }).format(cents / 100);
const api = async <T,>(path: string, method = "GET", data?: unknown): Promise<T> => (await axios.request<T>({ url: path, method, data, withCredentials: true, headers: { "Cache-Control": "no-store" } })).data;

function PortalPriceList({fr}:{fr:boolean}){
  const [prices,setPrices]=useState<{code:string;scope:string;cents:number}[]>([]);
  useEffect(()=>{axios.get("/api/service-prices").then(({data})=>{if(Array.isArray(data.prices))setPrices(data.prices)}).catch(()=>{})},[]);
  return <><datalist id="portal-services">{prices.filter(p=>!["advance","remote"].includes(p.code)).map(p=><option key={p.code} value={p.code.replaceAll("-"," ")}>{rateName(p.code,fr)}</option>)}</datalist>
  {!!prices.length&&<details><summary>{fr?"Prix des services (CAD)":"Service prices (CAD)"}</summary>
    <p>{fr?"Visite locale et main-d’œuvre selon disponibilité. Pièces en sus.":"Local visits and labour subject to coverage. Parts extra."}</p>
    {prices.filter(p=>p.code!=="advance").map(p=><p key={p.code}><strong>{rateName(p.code,fr)} · CA${(p.cents/100).toFixed(2)}</strong><br/>{localizedScope(p.scope,fr)}</p>)}
  </details>}</>
}
function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="portal-field"><span>{label}</span>{children}</label>;
}
function Badge({ children }: { children: ReactNode }) {
  const value = String(children || "");
  const state = /complete|accepted|active|approved/i.test(value) ? "good" : /declin|cancel|suspend|overdue|reject/i.test(value) ? "bad" : "warm";
  return <span className={`portal-badge ${state}`}>{value.replaceAll("_", " ")}</span>;
}
function Card({ title, children, action, id }: { title: string; children: ReactNode; action?: ReactNode; id?: string }) {
  return <section className="portal-card" id={id}><div className="portal-card-head"><h2>{title}</h2>{action}</div>{children}</section>;
}

function StripeReadiness({fr}:{fr:boolean}){
 const [state,set]=useState("loading");
 useEffect(()=>{const abort=new AbortController();axios.get("/api/portal/connect/status",{signal:abort.signal,timeout:40000}).then(r=>set(r.data.state)).catch(()=>{if(!abort.signal.aborted)set("unavailable")});return()=>abort.abort()},[]);
 const messages:Record<string,string[]>={
  loading:["Checking Stripe…","Vérification Stripe…"],
  ready:["Stripe verification complete. Transfers and payouts enabled.","Vérification Stripe terminée. Transferts et versements activés."],
  pending:["Stripe verification pending.","Vérification Stripe en attente."],
  action:["Continue with Stripe to complete your details.","Complétez vos renseignements sur Stripe."],
  start:["Use Stripe to securely enter your bank details.","Saisissez vos coordonnées bancaires directement sur Stripe."],
  unavailable:["Stripe status unavailable. Contact management.","État Stripe indisponible. Contactez la direction."]
 };
 return <p role="status">{(messages[state]??messages.unavailable)[fr?1:0]}</p>
}
export default function Portal() {
  const [requestedService,setRequestedService]=useState("");
  const [siteId,setSiteId]=useState("");
  const [video,setVideo]=useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [location, setLocation] = useLocation();
  const { language: locale, setLanguage } = useDesignLanguage();
  const language = locale === "fr" ? "FR" : "EN";
  const [account, setAccount] = useState<Account | null>(null);
  const [dashboard, setDashboard] = useState<Dashboard | null>(null);
  useEffect(()=>{if(dashboard?.profile?.city)applyLocationDefault(dashboard.profile.city,dashboard.profile.province)},[dashboard?.profile?.city,dashboard?.profile?.province]);
  const [organizationId, setOrganizationId] = useState("");
  const [invitationToken, setInvitationToken] = useState("");
  const [recoveryToken, setRecoveryToken] = useState("");
  const [recoveryUrl, setRecoveryUrl] = useState("");
  const [invitationAccepted, setInvitationAccepted] = useState(false);
  const [inviteEmail, setInviteEmail] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [reports, setReports] = useState<Record<string, { workPerformed: string; materials: string; customerSummary: string; labourMinutes: number }>>({});
  const t = (value: string) => translate(language, value);

  const dashboardGeneration = useRef(0);
  const lastVisit=useRef(new Map<string,string>());
  const loadDashboard = useCallback(async (current: Account, orgId = "") => {
    const generation = ++dashboardGeneration.current;
    try {
      const suffix = orgId ? `?organizationId=${encodeURIComponent(orgId)}` : "";
      const result = await api<Dashboard>(`/api/portal/dashboard${suffix}`);
      if (generation === dashboardGeneration.current) {
        const alerts:string[]=[];
        for(const job of result.jobs??[]){
          const key=current.id+":"+job.id, prev=lastVisit.current.get(key);
          lastVisit.current.set(key,job.status);
          if(current.kind==="TECHNICIAN"||!prev||prev===job.status)continue;
          const fr=document.documentElement.lang.startsWith("fr");
          const message=job.status==="ON_SITE"?(fr?"Technicien sur place":"Technician has arrived"):job.status==="EN_ROUTE"?(fr?"Technicien en route":"Technician is on the way"):"";
          if(message)alerts.push((job.reference||job.category)+" · "+message);
        }
        if(alerts.length)setNotice(alerts.join(" / "));
        setDashboard(result);
      }
    } catch {
      if (generation !== dashboardGeneration.current) return;
      setDashboard(null);
      setError("Your portal data could not be loaded. Please refresh or sign in again.");
    }
    void current;
  }, []);

  const ready = Boolean(dashboard);
  useEffect(() => {
    if (!account || !ready || typeof EventSource === "undefined") return;
    const query = organizationId ? "?organizationId=" + encodeURIComponent(organizationId) : "";
    const feed = new EventSource("/api/portal/updates" + query);
    feed.onmessage = () => {
      setNotice(language === "FR" ? "Votre dossier a été mis à jour." : "Your service records have been updated.");
      void loadDashboard(account, organizationId);
    };
    return () => feed.close();
  }, [account, ready, language, organizationId, loadDashboard]);

  useEffect(()=>{
    const target=window.location.hash.slice(1);
    if(!dashboard||!ready||!account||!/^(booking|quote|invoice|visit)-[\w-]{1,64}$/.test(target))return;
    const element=document.getElementById(target);
    if(element){
      element.style.scrollMarginTop="6rem";
      element.scrollIntoView({block:"start"});
      element.animate?.([{backgroundColor:"#ffebce"},{backgroundColor:"transparent"}],{duration:2200});
    }
  },[!!dashboard,ready,account,organizationId]);
  useEffect(()=>{
    const target = window.location.hash.slice(1);
    if (!ready || !account || !/^(portal-work|portal-bookings|portal-invoices|visit-[a-zA-Z0-9_-]{1,50})$/.test(target)) return;
    document.getElementById(target)?.scrollIntoView();
    if (target !== "portal-invoices") return;
    if(new URLSearchParams(window.location.search).get("payment")!=="return")return;
    const timers=[2000,6000,15000].map(delay=>setTimeout(()=>void loadDashboard(account,organizationId),delay));
    return ()=>timers.forEach(clearTimeout);
  },[ready,account,organizationId,loadDashboard]);

  const hydrate = useCallback(async () => {
    try {
      const current = await api<Account>("/api/portal/me");
      setAccount(current);
      const selected=new URLSearchParams(window.location.search).get("org");
      const preferredOrg = selected && current.organizations?.some(o=>o.id===selected) ? selected : current.kind === "ORGANIZATION" ? current.organizations[0]?.id || "" : "";
      setOrganizationId(preferredOrg);
      await loadDashboard(current, preferredOrg);
    } catch {
      setAccount(null);
      setDashboard(null);
    }
  }, [loadDashboard]);

  useEffect(() => {
    if (location === "/portal/invite" || location === "/portal/recover") {
      const token = window.location.hash.slice(1);
      window.history.replaceState(null, "", window.location.pathname);
      if (location === "/portal/invite") setInvitationToken(token);
      else setRecoveryToken(token);
      return;
    }
    void hydrate();
  }, [location, hydrate]);

  const onLogin = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setError(""); setBusy(true);
    const form = new FormData(event.currentTarget);
    try {
      await api("/api/portal/auth/login", "POST", { email: String(form.get("email") || ""), password: String(form.get("password") || "") });
      await hydrate(); if(window.location.pathname!=="/portal")setLocation("/portal");
    } catch (e) { setError(axios.isAxiosError(e) ? e.response?.data?.error || "Sign-in failed." : "Sign-in failed."); }
    finally { setBusy(false); }
  };

  const onAcceptInvite = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setError(""); setBusy(true);
    const form = new FormData(event.currentTarget);
    const password = String(form.get("password") || "");
    if (password !== String(form.get("confirmPassword") || "")) { setError("The passwords do not match."); setBusy(false); return; }
    try {
      const result = await api<{ email: string }>("/api/portal/invitations/accept", "POST", { token: invitationToken, name: String(form.get("name") || ""), password });
      setInviteEmail(result.email); setInvitationAccepted(true); setInvitationToken(""); setNotice("Access activated. Sign in with the email address that received the invitation.");
    } catch (e) { setError(axios.isAxiosError(e) ? e.response?.data?.error || "Invitation could not be activated." : "Invitation could not be activated."); }
    finally { setBusy(false); }
  };

  const onRequestRecovery = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setError(""); setNotice(""); setRecoveryUrl(""); setBusy(true);
    const form = new FormData(event.currentTarget);
    try {
      const result = await api<{ accepted: boolean; recoveryUrl?: string }>("/api/portal/auth/recovery", "POST", { email: String(form.get("email") || "") });
      setRecoveryUrl(result.recoveryUrl || "");
      setNotice("If this account is eligible, recovery instructions will be provided.");
    } catch (e) { setError(axios.isAxiosError(e) ? e.response?.data?.error || "Recovery could not be started." : "Recovery could not be started."); }
    finally { setBusy(false); }
  };

  const onCompleteRecovery = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setError(""); setNotice(""); setBusy(true);
    const form = new FormData(event.currentTarget);
    const password = String(form.get("password") || "");
    if (password !== String(form.get("confirmPassword") || "")) { setError("The passwords do not match."); setBusy(false); return; }
    try {
      await api("/api/portal/auth/recovery/complete", "POST", { token: recoveryToken, password });
      setRecoveryToken(""); setLocation("/portal/login"); setNotice("Your password was updated. Sign in with your new password.");
    } catch (e) { setError(axios.isAxiosError(e) ? e.response?.data?.error || "The recovery link is invalid or expired." : "The recovery link is invalid or expired."); }
    finally { setBusy(false); }
  };

  const logout = async () => {
    await api("/api/portal/auth/logout", "POST").catch(() => undefined);
    lastVisit.current.clear(); ++dashboardGeneration.current; setAccount(null); setDashboard(null); setLocation("/portal/login");
  };
  const switchOrganization = async (id: string) => {
    setDashboard(null); setOrganizationId(id); setError(""); setNotice("");
    if (account) await loadDashboard(account, id);
  };
  const mutate = async (path: string, data: unknown, message: string) => {
    setBusy(true); setError(""); setNotice("");
    try { const result=await api<{pay?:string;cents?:number}>(path,"POST",data);
      if(path.endsWith("/decision")&&result?.pay&&result.cents){await openPayment({pay:result.pay},result.cents,locale==="fr");return}
      setNotice(message); if (account) await loadDashboard(account, organizationId); }
    catch (e) { setError(axios.isAxiosError(e) ? e.response?.data?.error || "The action failed." : "The action failed."); }
    finally { setBusy(false); }
  };

  const uploadTechnicianDocument = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const file = values.get("file");
    if (!(file instanceof File) || !file.size) { setError(t("Choose PDF or image up to 5 MB")); return; }
    if (file.size > 5_000_000) { setError(t("Choose PDF or image up to 5 MB")); return; }
    const reader = new FileReader();
    reader.onload = () => {
      const media = String(reader.result || "");
      if (!media.startsWith("data:application/pdf;") && !media.startsWith("data:image/")) { setError(t("Choose PDF or image up to 5 MB")); return; }
      void mutate("/api/portal/technician/documents", {
        kind: values.get("kind"), fileName: file.name, media,
        expiresOn: values.get("expiresOn") || undefined,
      }, t("Document uploaded for review."));
      form.reset();
    };
    reader.onerror = () => setError(t("Choose PDF or image up to 5 MB"));
    reader.readAsDataURL(file);
  };

  const activeCount = useMemo(() => dashboard?.jobs?.filter(job => !["COMPLETED", "CANCELLED"].includes(job.status)).length ?? 0, [dashboard]);
  const balance = useMemo(() => dashboard?.invoices?.reduce((sum, item) => sum + item.balanceCents, 0) ?? 0, [dashboard]);

  if (!account) {
    const registering = location === "/portal/register";
    const inviteMode = location === "/portal/invite";
    const recoveryMode = location === "/portal/recover";
    return <main className="portal-page" lang={language === "FR" ? "fr" : "en"}>
      <div className="portal-topline"><a className="portal-brand" href="/"><Wordmark/></a><button className="portal-quiet" onClick={() => setLanguage(locale === "en" ? "fr" : "en")}>{t(language === "EN" ? "Français" : "English")}</button></div>
      <section className="portal-auth-card customer-access">
        <div className="customer-access-banner" style={{ backgroundImage: "url(" + scene("doors") + ")" }} /><div className="portal-eyebrow">FixMyDoor Services</div>
        <h1>{registering ? t("Create account") : inviteMode ? t("Activate your access") : recoveryMode ? recoveryToken ? t("Set a new password") : t("Recover account") : t("Sign in")}</h1>
        <p>{registering ? (locale === "fr" ? "Recevez un lien par courriel pour créer votre compte client." : "Enter your email to receive a link to create your customer account.") : inviteMode ? (locale === "fr" ? "Choisissez un mot de passe pour activer votre accès." : "Choose a password to activate your portal access.") : recoveryMode ? recoveryToken ? t("Use the verified recovery link sent for your portal account.") : t("Enter the email address linked to your portal account. If eligible, we will provide a recovery link.") : "Access service requests, quotations, appointments and property history in one place."}</p>
        {notice && <div className="portal-notice">{notice}</div>}{error && <div className="portal-error" role="alert">{error}</div>}
        {inviteMode && !invitationToken && !invitationAccepted ? <p className="portal-error">This invitation link is missing or has expired. Ask FixMyDoor staff for a new invitation.</p> : null}
        {inviteMode && invitationToken && !invitationAccepted ? <form className="portal-form" onSubmit={onAcceptInvite}><PolicyLink/>
          <Field label={t("Full name")}><input name="name" required maxLength={120} autoComplete="name" /></Field>
          <Field label={t("Password")}><input name="password" required type="password" minLength={12} maxLength={100} autoComplete="new-password" /></Field>
          <small>Use at least 12 characters with uppercase, lowercase, number and symbol.</small>
          <Field label="Confirm password"><input name="confirmPassword" required type="password" minLength={12} maxLength={100} autoComplete="new-password" /></Field>
          <button className="portal-primary" disabled={busy}>{busy ? "Working…" : t("Create account")}</button>
        </form> : null}
        {recoveryMode && !recoveryToken ? <form className="portal-form" onSubmit={onRequestRecovery}>
          <Field label={t("Email address")}><input name="email" type="email" required autoComplete="username" /></Field>
          <button className="portal-primary" disabled={busy}>{busy ? "Working…" : t("Send recovery instructions")}</button>
          {recoveryUrl && <a href={recoveryUrl}>{t("Recovery link")}</a>}
        </form> : null}
        {recoveryMode && recoveryToken ? <form className="portal-form" onSubmit={onCompleteRecovery}>
          <Field label={t("Password")}><input name="password" required type="password" minLength={12} maxLength={100} autoComplete="new-password" /></Field>
          <small>Use at least 12 characters with uppercase, lowercase, number and symbol.</small>
          <Field label="Confirm password"><input name="confirmPassword" required type="password" minLength={12} maxLength={100} autoComplete="new-password" /></Field>
          <button className="portal-primary" disabled={busy}>{busy ? "Working…" : t("Complete password reset")}</button>
        </form> : null}
        {registering && error && <div className="portal-actions"><a href="/request-a-repair">{locale === "fr" ? "Demander une réparation" : "Request a repair"}</a><a href="/contact">{locale === "fr" ? "Nous contacter" : "Contact support"}</a></div>}
        {registering && <form className="portal-form" onSubmit={async event => {
          event.preventDefault();
          const email = new FormData(event.currentTarget).get("email");
          setBusy(true); setError(""); setNotice("");
          try {
            await api("/api/portal/auth/register", "POST", { email });
            setNotice(locale === "fr" ? "Consultez votre courriel pour activer votre nouveau compte. Déjà inscrit? Connectez-vous ou réinitialisez votre mot de passe." : "Check your email for a new account activation link. Already registered? Sign in or reset your password.");
          } catch (cause) {
            const status = axios.isAxiosError(cause) ? cause.response?.status : undefined;
            if (status === 429) setError(locale === "fr" ? "Trop de demandes. Réessayez dans 15 minutes." : "Too many attempts. Please try again in 15 minutes.");
            else if (status === 503) setError(locale === "fr" ? "Le courriel d’activation est indisponible. Vous pouvez demander une réparation sans compte." : "Activation email is unavailable. You can still request a repair without an account.");
            else setError(locale === "fr" ? "Impossible de traiter votre demande. Vérifiez votre connexion ou contactez-nous." : "We couldn’t process your request. Check your connection or contact us.");
          }
          finally { setBusy(false); }
        }}>
          <Field label={t("Email address")}><input name="email" type="email" autoComplete="email" maxLength={180} required /></Field>
          <button className="portal-primary" disabled={busy}>{locale === "fr" ? "Envoyer le lien d’activation" : "Email my activation link"}</button>
        </form>}
        {!registering && !inviteMode && !recoveryMode || invitationAccepted ? <form className="portal-form" onSubmit={onLogin}>
          <Field label={t("Email address")}><input name="email" type="email" required autoComplete="username" defaultValue={inviteEmail} /></Field>
          <Field label={t("Password")}><PasswordInput maxLength={100} fr={locale==="fr"}/></Field>
          <button className="portal-primary" disabled={busy}>{busy ? "Working…" : t("Sign in")}</button>
          <a href="/portal/recover">{t("Forgot password?")}</a>
        </form> : null}
        {registering || recoveryMode || inviteMode ? <a className="portal-auth-foot" href="/portal/login">{t("Return to sign in")}</a> : <a className="portal-auth-foot customer-register-link" href="/portal/register">{locale === "fr" ? "Nouveau client? Créer un compte" : "New customer? Create an account"} →</a>}
      </section>
    </main>;
  }

  if (!dashboard) return <main className="portal-page"><div className="portal-loading">{error || "Loading your secure portal…"}<button className="portal-secondary" onClick={() => void hydrate()}>Retry</button></div></main>;
  const technician = dashboard.kind === "TECHNICIAN";
  const properties = dashboard.properties || [];
  const role = dashboard.scope?.role || "CUSTOMER";
  const canRequest = !technician && role !== "BILLING";

  const site=properties.find(p=>p.id===siteId);
  const siteProblem=site?visitProblem({...site,serviceProvince:site.province,serviceFsa:site.postalCode?.slice(0,3),visitMode:video?"REMOTE":"ONSITE",repairType:requestedService},locale==="fr"):"";
  const submitRequest = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); const formElement = event.currentTarget; const form = new FormData(formElement);
    const response = await api<{ trackingUrl: string; coverage:string }>("/api/portal/requests", "POST", { propertyId: String(form.get("propertyId") || ""), service: String(form.get("service") || ""), visitMode: String(form.get("visitMode") || "ONSITE"), preferredDate: String(form.get("preferredDate") || "") || undefined, message: String(form.get("message") || ""), ...(organizationId ? { organizationId } : {}) }).catch(e => { setError(axios.isAxiosError(e) ? e.response?.data?.error || "Request could not be saved." : "Request could not be saved."); return null; });
    if(response && !organizationId && /^\/track\/[\w-]+$/.test(response.trackingUrl)){window.location.assign(response.trackingUrl);return}
    if (response) { setError(""); setNotice((response.coverage==="ENQUIRY" ? (locale==="fr" ? "Demande reçue. La couverture sur place reste à confirmer. " : "Enquiry received. On-site coverage is unconfirmed. ") : (locale==="fr" ? "Demande reçue. " : "Request received. ")) + response.trackingUrl); formElement.reset(); setSiteId("");setVideo(false);setRequestedService(""); if (account) await loadDashboard(account, organizationId); }
  };
  const submitProfile = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); const form = new FormData(event.currentTarget);
    await mutate("/api/portal/profile", { name: form.get("name"), phone: form.get("phone"), preferredContactMethod: form.get("preferredContactMethod") }, "Profile saved.");
  };
  const savePreferences = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); const form = new FormData(event.currentTarget);
    setBusy(true); setError("");
    try { await api("/api/portal/communication-preferences", "PUT", { ...(form.get("topic")&&form.get("region")&&form.get("emailMarketing")==="on"?{interest:{topic:form.get("topic"),province:form.get("region"),fr:locale==="fr"}}:{}),emailMarketing: form.get("emailMarketing") === "on", smsMarketing: form.get("smsMarketing") === "on" }); setNotice("Your communication preference was saved."); if (account) await loadDashboard(account, organizationId); }
    catch (e) { setError(axios.isAxiosError(e) ? e.response?.data?.error || "Preferences could not be saved." : "Preferences could not be saved."); }
    finally { setBusy(false); }
  };

  const portalTitle = technician ? t("Technician portal") : organizationId || account.kind === "ORGANIZATION" ? t("Business portal") : t("Customer portal");
  const recentRows = technician
    ? (dashboard.jobs ?? []).slice(0, 3).map(job => ({id: job.id, title: job.category, detail: job.reference, status: job.status}))
    : (dashboard.bookings ?? []).slice(0, 3).map(booking => ({id: booking.id, title: booking.repairType, detail: booking.createdAt.slice(0, 10), status: booking.status}));
  const isBusiness = Boolean(organizationId || account.kind === "ORGANIZATION");
  const nextJob = (dashboard.jobs ?? []).filter(job => job.startsAt && Date.parse(job.startsAt) >= Date.now() && ["ASSIGNED","SCHEDULED"].includes(job.status))
    .sort((a,b) => Date.parse(a.startsAt!) - Date.parse(b.startsAt!))[0];
  const links = [
    ...(dashboard.jobs ?? []).map(row => ({title: row.category, detail: row.reference ?? "", target: technician ? "portal-work" : "portal-history"})),
    ...(dashboard.bookings ?? []).map(row => ({title: row.repairType, detail: row.status, target: "portal-bookings"})),
    ...properties.map(row => ({title: row.label, detail: row.address, target: "portal-properties"})),
    ...(dashboard.invoices ?? []).map(row => ({title: row.number, detail: row.description, target: "portal-invoices"})),
    ...(dashboard.quotations ?? []).map(row => ({title: row.description, detail: t("Quotations"), target: "portal-quotes"}))
  ];
  const matches = links.filter(row => (row.title+" "+row.detail).toLowerCase().includes(searchTerm.trim().toLowerCase())).slice(0,6);

  const accountPanels = technician ? <></> : <>
        <Card id="portal-requests" title={t("Request a service")}>
          {properties.length === 0 ? <p className="portal-empty">{t("No properties are linked to this account yet.")} {t("Contact FixMyDoor to add a property before requesting service.")}</p> : canRequest ? <form className="portal-form" onSubmit={submitRequest}>
            <Field label={t("Choose a property")}><select name="propertyId" required defaultValue="" onChange={e=>setSiteId(e.target.value)}><option value="" disabled>{t("Choose a property")}</option>{properties.map(property => <option key={property.id} value={property.id}>{property.label} · {property.address}</option>)}</select></Field>
            <Field label={t("Service type")}><input name="service" onChange={e=>{setRequestedService(e.target.value);if(!allowsVideo(e.target.value))setVideo(false)}} required minLength={2} maxLength={160} list="portal-services" placeholder="e.g. Door alignment" /><PortalPriceList fr={locale==="fr"}/></Field>
            <Field label={t("Visit type")}><select name="visitMode" value={video?"REMOTE":"ONSITE"} onChange={e=>setVideo(e.target.value==="REMOTE")}><option value="ONSITE">{t("On-site service")}</option>{allowsVideo(requestedService)&&<option value="REMOTE">{t("Remote consultation")}</option>}</select></Field>
            {siteProblem&&<p role="alert">{siteProblem}</p>}
            <Field label={t("Preferred date")}><input name="preferredDate" type="date" min={new Date().toISOString().slice(0, 10)} /></Field>
            <Field label={t("Describe the work")}><textarea name="message" maxLength={5000} /></Field>
            <button className="portal-primary" disabled={busy||!!siteProblem}>{t("Submit")}</button></form> : <p className="portal-empty">This account has billing-only access. Ask an organization administrator to submit requests.</p>}
        </Card>
        <Card id="portal-bookings" title={t("Service requests")}>
          {(dashboard.bookings || []).length ? <div className="portal-stack">{dashboard.bookings?.map(booking => <article className="portal-list-row" id={"booking-"+booking.id} key={booking.id}><div><strong>{isBusiness ? booking.repairType : <a href={"#portal-booking/"+booking.id}>{booking.repairType} →</a>}</strong><small>{new Date(booking.createdAt).toLocaleDateString()} · {booking.visitMode === "REMOTE" ? t("Remote consultation") : t("On-site service")}{booking.preferredDate ? ` · ${locale==="fr"?"Visite souhaitée":"Preferred visit"} ${preferred(booking.preferredDate,locale==="fr")}` : ""}</small></div><Badge>{booking.status}</Badge></article>)}</div> : <p className="portal-empty">{t("No requests yet.")}</p>}
        </Card>
        <Card id="portal-quotes" title={t("Quotations")}>
          {(dashboard.quotations || []).length ? <div className="portal-stack">{dashboard.quotations?.map(quote => <article className="portal-job" id={"quote-"+quote.id} key={quote.id}><div className="portal-card-head"><h3>{quote.description}</h3><Badge>{quote.status}</Badge></div><QuotePrint quote={quote} fr={locale==="fr"}/><p>Valid through {quote.expiresOn} · {money(quote.totalCents, quote.currency)}</p>{quote.depositRequest && quote.status === "ACCEPTED" && <p>{t("Requested deposit")}: {money(quote.depositRequest.amountCents, quote.currency)} · {t("Deposit due")}: {quote.depositRequest.dueOn}</p>}<ul className="portal-lines">{quote.lines.map(line => <li key={line.id}>{line.description} · {line.quantity} × {money(line.unitCents, quote.currency)}</li>)}</ul>{quote.testCheckoutAvailable && <button type="button" className="portal-primary" disabled={busy} onClick={async () => {
                  setBusy(true);
                  setError("");
                  try {
                    const { data } = await axios.post<{ url: string }>("/api/portal/quotes/" + encodeURIComponent(quote.id) + "/deposit-checkout", organizationId ? { organizationId } : {});
                    const destination = new URL(data.url);
                    if (destination.origin !== "https://checkout.stripe.com") throw new Error("Unexpected checkout destination");
                    window.location.assign(destination.href);
                  } catch {
                    setError(t("Unable to start test checkout."));
                    setBusy(false);
                  }
                }}>{t("Pay deposit (test mode)")}</button>}{quote.status === "SENT" && <div className="portal-actions"><button className="portal-primary" disabled={busy} onClick={() => void mutate("/api/portal/quotations/" + quote.id + "/decision", { decision: "ACCEPTED", version: quote.version, ...(organizationId ? { organizationId } : {}) }, "Quotation accepted.")}>{!organizationId&&quote.totalCents>0?(locale==="fr"?"Accepter et passer au paiement":"Accept & continue to payment"):t("Accept")}</button><button className="portal-secondary" disabled={busy} onClick={() => void mutate("/api/portal/quotations/" + quote.id + "/decision", { decision: "DECLINED", version: quote.version, ...(organizationId ? { organizationId } : {}) }, "Quotation declined.")}>{t("Decline")}</button></div>}</article>)}</div> : <p className="portal-empty">{t("No quotations to display.")}</p>}
        </Card>
        <Card id="portal-invoices" title={t("Invoices")}><PaymentNotice/>
          {(dashboard.invoices || []).length ? <div className="portal-stack">
            {dashboard.invoices?.map(invoice => <InvoiceCard organizationId={organizationId} key={invoice.id} invoice={invoice} t={t} customer={dashboard.customer?.name ?? ""} />)}
          </div> : <p className="portal-empty">{t("No invoices to display.")}</p>}
          {role==="ORG_ADMIN"&&<Rewards key={organizationId} org={organizationId} fr={locale==="fr"}/>}
          {["CUSTOMER","ORG_ADMIN","BILLING"].includes(role)&&<Membership key={organizationId} org={organizationId}/> }
        </Card>
        <Card id="portal-history" title={t("Service history")}>
          {(dashboard.jobs || []).length ? <div className="portal-stack">{dashboard.jobs?.map(job => <article className="portal-job" id={"visit-"+job.id} key={job.id}><div><strong>{job.reference || job.category}</strong><small>{job.category} · {job.startsAt ? new Date(job.startsAt).toLocaleString() : ""}</small><Visit job={job} fr={locale==="fr"}/>{job.customerSummary && <small>{job.customerSummary}</small>}{job.photos.map(photo => <a className="portal-photo" key={photo.id} href={`/api/portal/jobs/${job.id}/photos/${photo.id}${organizationId ? `?organizationId=${organizationId}` : ""}`} target="_blank" rel="noreferrer">{photo.kind} photo</a>)}</div><Badge>{job.status}</Badge></article>)}</div> : <p className="portal-empty">{t("No requests yet.")}</p>}
        </Card>
        <Card id="portal-properties" title={t("Properties")}>{account.kind==="CUSTOMER"&&<AddressForm fr={locale==="fr"} busy={busy} save={data=>mutate("/api/portal/properties",data,locale==="fr"?"Adresse enregistrée":"Address saved")}/>}
          {properties.map(property => <article className="portal-list-row" key={property.id}><div><strong>{property.label}</strong><small>{property.type} · {property.address}, {property.city}, {property.province} {property.postalCode}</small></div><Badge>{property.country}</Badge></article>)}
          {dashboard.agreements?.map(agreement => <article className="portal-list-row" key={agreement.id}><div><strong>{t("Maintenance agreement")}</strong><small>{agreement.scope} · {agreement.startOn} – {agreement.endOn}</small></div><Badge>{agreement.status}</Badge></article>)}
        </Card>
        {dashboard.customer?.category === "Individual" && <Card id="portal-contact-profile" title={t("Your profile")}>
          <form className="portal-form" onSubmit={submitProfile}><Field label={t("Full name")}><input name="name" required defaultValue={dashboard.customer.name} /></Field><Field label={t("Email address")}><input value={dashboard.customer.email || account.email} readOnly /></Field><p className="portal-help">{t("Contact email changes require staff verification.")}</p><Field label={t("Phone")}><input name="phone" defaultValue={dashboard.customer.phone} /></Field><Field label={t("Preferred contact")}><select name="preferredContactMethod" defaultValue={dashboard.customer.preferredContactMethod || "Email"}><option>Email</option><option>Phone</option><option>SMS</option><option>Email or phone</option></select></Field><button className="portal-secondary" disabled={busy}>{t("Save profile")}</button></form>
          <form className="portal-preferences" onSubmit={savePreferences}><h3>{t("Communication preferences")}</h3><p>{locale==="fr"?"Choisissez un sujet et votre province pour recevoir une invitation par courriel. Vous pouvez retirer votre consentement à tout moment.":"Choose a topic and your province for a one-time email invitation. You can unsubscribe at any time."}</p>
            <label>{locale==="fr"?"Sujet":"Interest"}<select name="topic" defaultValue=""><option value="">—</option><option value="home">{locale==="fr"?"Réparations":"Home repairs"}</option><option value="business">{locale==="fr"?"Gestion immobilière":"Property management"}</option><option value="trade">{locale==="fr"?"Devenir technicien":"Technician opportunities"}</option></select></label>
            <label>Province<select name="region" defaultValue=""><option value="">—</option>{CanadianRegions.map(p=><option key={p}>{p}</option>)}</select></label>
            <label className="portal-check"><input type="checkbox" name="emailMarketing" defaultChecked={dashboard.communicationPreferences?.EMAIL?.granted || false} />{locale==="fr"?"J’accepte de recevoir les offres de FixMyDoor Services par courriel.":"I agree to receive email offers from FixMyDoor Services."}</label>
            <small>FixMyDoor Services · booking@fixmydoor.ca · +1 (438) 347-1823</small><label className="portal-check"><input type="checkbox" name="smsMarketing" defaultChecked={dashboard.communicationPreferences?.SMS?.granted || false} />SMS promotions</label><button className="portal-secondary" disabled={busy}>{t("Save preferences")}</button></form>
        </Card>}
        {dashboard.customer?.status && <Card title={t("Update organization profile")}>
          <p>{dashboard.customer.name} · {role.replaceAll("_", " ")}</p>
          {role === "ORG_ADMIN" && <form className="portal-form" onSubmit={async event => { event.preventDefault(); const f = new FormData(event.currentTarget); setBusy(true); try { await api(`/api/portal/organizations/${organizationId}`, "PATCH", { name: f.get("name"), email: f.get("email"), phone: f.get("phone") }); setNotice("Organization profile saved."); if (account) await loadDashboard(account, organizationId); } catch (e) { setError(axios.isAxiosError(e) ? e.response?.data?.error || "Organization could not be saved." : "Organization could not be saved."); } finally { setBusy(false); } }}><Field label="Organization name"><input name="name" defaultValue={dashboard.customer.name} required /></Field><Field label={t("Email address")}><input name="email" type="email" defaultValue={dashboard.customer.email} required /></Field><Field label={t("Phone")}><input name="phone" defaultValue={dashboard.customer.phone} /></Field><button className="portal-secondary">{t("Save profile")}</button></form>}
        </Card>}
</>;
  if (!technician && !isBusiness) return <CustomerWorkspace data={dashboard} account={account} panels={accountPanels.props.children}
    locale={locale} setLanguage={setLanguage} logout={logout} switchOrganization={switchOrganization}
    notice={notice} error={error} translate={t} printReceipt={printRecordedPayment}/>;

  return <main className="portal-page fd-dashboard" lang={language === "FR" ? "fr" : "en"}>
    <header className="portal-header">
      <a className="portal-brand" href="/"><Wordmark/></a>
      <strong className="portal-role-title">{portalTitle}</strong>
      <div className="portal-search">
        <input type="search" aria-label={locale === "fr" ? "Rechercher dans mon portail" : "Search my portal"}
          placeholder={locale === "fr" ? "Rechercher dans mon portail…" : "Search my portal…"}
          value={searchTerm} onChange={e => setSearchTerm(e.target.value)} onKeyDown={e => {if(e.key === "Escape") setSearchTerm("");}} />
        {searchTerm.trim() && <div className="portal-search-results">{matches.length ? matches.map((row,i) =>
          <a key={i} href={"#"+row.target} onClick={() => setSearchTerm("")}>{row.title}<small>{row.detail}</small></a>) :
          <p>{locale === "fr" ? "Aucun résultat" : "No matches"}</p>}</div>}
      </div>
      <div className="portal-header-actions"><ClientBell technician={!!technician} fr={locale==="fr"}/><AccountTools fr={locale==="fr"}/>
        {account.organizations.length > 0 && <label className="portal-org-select"><span>{t("Organization")}</span><select value={organizationId} onChange={event => void switchOrganization(event.target.value)}>{account.kind === "CUSTOMER" && <option value="">Personal account</option>}{account.organizations.map(org => <option key={org.id} value={org.id}>{org.name} · {t(org.role)}</option>)}</select></label>}
        <button className="portal-quiet" onClick={() => setLanguage(locale === "en" ? "fr" : "en")}>{t(language === "EN" ? "Français" : "English")}</button>
        <button className="portal-quiet" onClick={() => void logout()}>{t("Sign out")}</button>
      </div>
    </header>
    <section className="portal-hero" id="portal-overview">
      <img className="fd-portal-scene" alt="" src={technician ? "/brand-scenes/craft-uniform.svg" : "/brand-scenes/commercial-4x.webp"}/>
      <div><div className="portal-eyebrow">{technician ? t("Technician portal") : account.kind === "ORGANIZATION" || organizationId ? t("Business portal") : t("Customer portal")}</div><h1>{t("Welcome back")}, {technician ? dashboard.profile?.name : dashboard.customer?.name || account.name}</h1><p>{technician ? t("Your approved assignments, availability and work reports.") : t("Your services, organized")}</p></div>
      <div className="portal-hero-mark" aria-hidden="true">{technician ? <Wrench /> : <ClipboardList />}</div>
    </section>
    <nav className="fd-work-nav" aria-label={t("Your services, organized")}>
      <strong className="portal-rail-title">{portalTitle}</strong>
      <a href="#portal-overview"><ClipboardList/>{language === "FR" ? "Tableau de bord" : "Dashboard"}</a>
      {technician ? <><a href="#portal-profile"><CalendarDays/>{t("Availability")}</a><a href="#portal-work"><Wrench aria-hidden="true" />{t("Assigned work")}</a><a href="#portal-documents"><FileText/>{t("Verification documents")}</a></> : <>
        {canRequest && <a href="#portal-requests"><CalendarDays aria-hidden="true" />{t("Request a service")}</a>}
        <a href="#portal-bookings"><CalendarDays/>{t("Service requests")}</a>
        <a href="#portal-properties"><ClipboardList/>{t("Properties")}</a>
        <a href="#portal-history"><Wrench/>{t("Service history")}</a>
        <a href="#portal-quotes"><ClipboardList aria-hidden="true" />{t("Quotations")}</a>
        <a href="#portal-invoices"><FileText aria-hidden="true" />{t("Invoices")}</a>
      </>}
    </nav>
    {technician ? (
      <div className="portal-metrics"><div><Wrench/><span>{t("Assigned work")}</span><strong>{activeCount}</strong></div><div><CalendarDays/><span>{t("Availability")}</span><strong className={dashboard.profile?.available ? "portal-green" : "portal-muted"}>{dashboard.profile?.available ? t("Available") : t("Unavailable")}</strong></div><div><ClipboardList/><span>{locale==="fr"?"En cours":"In progress"}</span><strong>{dashboard.jobs?.filter(j=>j.status==="IN_PROGRESS").length ?? 0}</strong></div>
      <div><FileText/><span>{locale==="fr"?"Terminées":"Completed"}</span><strong>{dashboard.jobs?.filter(j=>j.status==="COMPLETED").length ?? 0}</strong></div></div>
    ) : (
      <div className="portal-metrics"><div><Wrench/><span>{t("Active services")}</span><strong>{activeCount}</strong></div><div><ClipboardList/><span>{t("Quotes to review")}</span><strong>{dashboard.quotations?.filter(q => q.status === "SENT").length ?? 0}</strong></div><div><FileText/><span>{t("Balance due")}</span><strong>{money(balance)}</strong></div><div><House/><span>{t("Properties")}</span><strong>{properties.length}</strong></div></div>
    )}
    {technician?<NoticeCentre/>:<PaymentNotice/>}<section className="fd-dashboard-summary">
      <article className="portal-highlight">
        <img alt="" src={isBusiness ? "/brand-scenes/property-4x.webp" : "/brand-scenes/repairs.webp"}/>
        <div><h2>{isBusiness ? t("Properties") : technician ? (locale === "fr" ? "Prochaine intervention" : "My next job") : t("Upcoming appointment")}</h2>
        {isBusiness ? <><strong>{properties[0]?.label ?? t("No properties are linked to this account yet.")}</strong><p>{properties[0]?.address}</p><a href="#portal-properties">{t("Properties")} →</a></> :
          nextJob ? <><strong>{nextJob.category}</strong><p>{new Date(nextJob.startsAt!).toLocaleString(locale === "fr" ? "fr-CA" : "en-CA")}</p><Badge>{t(nextJob.status)}</Badge></> :
          <p>{locale === "fr" ? "Aucun rendez-vous à venir." : "No upcoming appointments."}</p>}</div>
      </article>
      <article className="portal-recent">
        <h2>{technician ? t("Assigned work") : t("Service requests")}</h2>
        {recentRows.length ? <ul>{recentRows.map(row => <li key={row.id}>
          <a href={technician ? "#portal-work" : "#portal-bookings"}>{row.title}</a>
          <small>{row.detail}</small><Badge>{t(row.status)}</Badge>
        </li>)}</ul> : <p>{technician ? t("No assigned work right now.") : t("No requests yet.")}</p>}
      </article>
      <article><h2>{language === "FR" ? "Actions rapides" : "Quick actions"}</h2><div>
        {technician ? <><a className="fd-hot" href="#portal-work">{t("Assigned work")}</a><a className="fd-outline" href="#portal-profile">{t("Availability")}</a></> :
        <>{canRequest && <a className="fd-hot" href={properties.length ? "#portal-requests" : "/request-a-repair"}>{t("Request a service")}</a>}<a className="fd-outline" href="#portal-bookings">{language === "FR" ? "Mes demandes" : "My bookings"}</a><a className="fd-outline" href="#portal-quotes">{t("Quotations")}</a><a className="fd-outline" href="#portal-invoices">{t("Invoices")}</a></>}
      </div></article>
    </section>
    {notice && <div className="portal-notice" role="status">{notice}</div>}{error && <div className="portal-error" role="alert">{error}</div>}

    {technician ? <>
      {dashboard.profile?.status !== "APPROVED" && <p className="portal-notice">{t("Your account is awaiting verification. You can submit documents; job offers and availability stay disabled until staff approves your profile and coverage.")}</p>}
      {dashboard.profile?.status === "APPROVED" && <p className="portal-help">{language === "FR" ? "Secteur de service approuvé" : "Approved service area"}: {dashboard.profile.baseFsa} · {dashboard.profile.serviceRadiusKm} km</p>}
      <div className="portal-grid">
        <Card id="portal-profile" title={t("Technician portal")}><PolicyLink/><TechnicianDay data={dashboard} fr={locale==="fr"} busy={busy} save={data=>mutate("/api/portal/days-off",data,locale==="fr"?"Calendrier actualisé":"Schedule updated")}/>
          {dashboard.membership && <p>{t("Membership foundation")} · {dashboard.membership.plan}</p>}
          {dashboard.profile?.status === "APPROVED" ? <form className="portal-form" onSubmit={async event => { event.preventDefault(); const f = new FormData(event.currentTarget); setBusy(true); try { await api("/api/portal/technician/profile", "PATCH", { phone: f.get("phone"), city: f.get("city"), province: f.get("province"), experience: f.get("experience"), available: f.get("available") === "on" }); setNotice("Technician profile saved."); if (account) await loadDashboard(account); } catch (e) { setError(axios.isAxiosError(e) ? e.response?.data?.error || "Profile could not be saved." : "Profile could not be saved."); } finally { setBusy(false); } }}>
            <Field label={t("Phone")}><input name="phone" required defaultValue={dashboard.profile?.phone} /></Field><Field label="City"><Choice name="city" required value={dashboard.profile?.city} onPick={v=>applyLocationDefault(v)}/></Field><Field label="Province"><Province value={dashboard.profile?.province}/></Field><Field label="Skills and experience"><textarea name="experience" maxLength={2000} defaultValue={dashboard.profile?.experience} /></Field><label className="portal-check"><input name="available" type="checkbox" defaultChecked={dashboard.profile?.available} />{t("Available")}</label><button className="portal-secondary" disabled={busy}>{t("Save profile")}</button>
          </form> : <p className="portal-empty">{t("Your account is awaiting verification. You can submit documents; job offers and availability stay disabled until staff approves your profile and coverage.")}</p>}
          <div className="portal-membership"><h3>{t("Membership foundation")}</h3>{dashboard.membership ? <><strong>{dashboard.membership.plan}</strong><p><Badge>{dashboard.membership.status}</Badge> · {dashboard.membership.billingPeriod}</p><p>{safeBenefits(dashboard.membership.includedBenefits).join(" · ")}</p></> : <p>{t("No billing is active. Membership plans are records only.")}</p>}</div>
        </Card>
        <Card id="portal-documents" title={t("Verification documents")}>
          <p className="portal-help">{t("Securely upload requested licence, insurance or training documents. Staff must review them before regional service eligibility is granted.")}</p>
          <form className="portal-form" onSubmit={uploadTechnicianDocument}>
            <Field label={t("Document type")}><select name="kind"><option value="TRADE_LICENSE">{t("Trade licence")}</option><option value="INSURANCE">{t("Insurance")}</option><option value="TRAINING">{t("Training or qualification")}</option><option value="IDENTITY">{t("Identity document")}</option><option value="OTHER">{t("Other requested document")}</option></select></Field>
            <Field label={t("Expiry date (if applicable)")}><input name="expiresOn" type="date" /></Field>
            <Field label={t("Choose PDF or image up to 5 MB")}><input name="file" type="file" accept="application/pdf,image/jpeg,image/png,image/webp" required /></Field>
            <button className="portal-primary" disabled={busy}>{t("Upload document")}</button>
          </form>
          {(dashboard.documents || []).length ? <div className="portal-stack">{dashboard.documents?.map(document => {
            const kindLabel: Record<string, string> = { TRADE_LICENSE: "Trade licence", INSURANCE: "Insurance", TRAINING: "Training or qualification", IDENTITY: "Identity document", OTHER: "Other requested document" };
            const statusLabel: Record<string, string> = { PENDING: "Pending", VERIFIED: "Verified", REJECTED: "Rejected" };
            return <article className="portal-list-row" key={document.id}><div><strong>{t(kindLabel[document.kind] || "Other requested document")} · {document.originalName}</strong><small>{document.createdAt.slice(0, 10)}{document.expiresOn ? ` · ${document.expiresOn}` : ""}{document.reviewNote ? ` · ${document.reviewNote}` : ""}</small><a className="portal-photo" href={`/api/portal/technician/documents/${encodeURIComponent(document.id)}/download`}>{language === "FR" ? "Télécharger mon document" : "Download my document"}</a></div><Badge>{t(statusLabel[document.status] || document.status)}</Badge></article>;
          })}</div> : <p className="portal-empty">{t("No verification documents submitted yet.")}</p>}
        </Card>
        <Card id="portal-statement" title={locale==="fr"?"Relevé des gains":"Earnings statement"}>
          <p>{locale==="fr"?"Parts approuvées en CAD, avant versement.":"Approved CAD shares. Payouts are tracked separately."}</p>
          {dashboard.connectReady&&<StripeReadiness fr={locale==="fr"}/>}
          {dashboard.connectReady&&<button className="portal-primary" disabled={busy} onClick={async()=>{
 if(!confirm(locale==="fr"?"Continuer vers Stripe pour configurer les versements ?":"Continue to Stripe to set up payouts?"))return;
 setBusy(true);try{const r=await axios.post("/api/portal/connect/onboard",{confirmed:true});window.location.assign(r.data.url)}catch{alert(locale==="fr"?"Stripe indisponible":"Stripe unavailable")}finally{setBusy(false)}
 }}>{locale==="fr"?"Configurer les versements Stripe":"Set up Stripe payouts"}</button>}
          {!dashboard.statement?.length&&<p>{locale==="fr"?"Aucun gain approuvé.":"No approved earnings yet."}</p>}
          {!!dashboard.statement?.length&&<Statement rows={dashboard.statement} fr={locale==="fr"}/> }
        </Card>
        <Card id="portal-work" title={t("Assigned work")}>
          {(dashboard.jobs || []).length === 0 ? <p className="portal-empty">{t("No assigned work right now.")}</p> : <div className="portal-stack">{dashboard.jobs?.map(job => <article className="portal-job" id={"visit-"+job.id} key={job.id}>
            <div className="portal-card-head"><div><div className="portal-eyebrow">{job.reference || job.category}</div><h3>{job.description || job.category}</h3></div><Badge>{job.status}</Badge></div>
            <p>{job.property?.address || job.location}{job.property?.city ? ` · ${job.property.city}, ${job.property.province}` : ""}</p><p>{job.customer?.name} · {job.customer?.phone}</p>
            <p className="portal-notice">{t("Do not collect cash for labour or service. Materials cash is allowed only after the customer consents to the exact purchase and FixMyDoor management approves it.")}</p>
            {job.status==="IN_PROGRESS"&&job.technicianResponse==="ACCEPTED"&&<button className="portal-primary" disabled={busy} onClick={()=>void mutate("/api/portal/technician/jobs/"+job.id+"/payment-link",{},"Payment link queued for the billing contact.")}>{locale==="fr"?"Envoyer le lien de paiement FixMyDoor":"Email FixMyDoor payment link"}</button>}
            <Visit job={job} fr={locale==="fr"} address={job.technicianResponse==="ACCEPTED"?(job.property?[job.property.address,job.property.city,job.property.province,"Canada"].join(", "):job.location):undefined}/>
            {job.technicianResponse === "PENDING" && job.technicianResponseDueAt && <p className="portal-help">{t("Respond by")}: {new Date(job.technicianResponseDueAt).toLocaleString(language === "FR" ? "fr-CA" : "en-CA")}</p>}
            {job.startsAt && <p>{t("Upcoming appointment")}: {new Date(job.startsAt).toLocaleString()}</p>}
            {job.status === "ASSIGNED" && job.technicianResponse !== "ACCEPTED" && <div className="portal-actions"><button className="portal-primary" disabled={busy} onClick={() => void mutate(`/api/portal/technician/jobs/${job.id}/response`, { response: "ACCEPTED", version: job.version }, "Assignment accepted.")}>{t("Accept assignment")}</button><button className="portal-secondary" disabled={busy} onClick={() => void mutate(`/api/portal/technician/jobs/${job.id}/response`, { response: "DECLINED", version: job.version }, "Assignment declined and returned to dispatch.")}>{t("Decline assignment")}</button></div>}
            {job.status === "SCHEDULED" && job.technicianResponse !== "ACCEPTED" && <button className="portal-primary" disabled={busy} onClick={() => void mutate(`/api/portal/technician/jobs/${job.id}/response`, { response: "ACCEPTED", version: job.version }, "Assignment accepted.")}>{t("Accept assignment")}</button>}
            <PolicyLink/> · <ReportLink/>
            {job.status==="IN_PROGRESS"&&<ChangeRequest id={job.id}/>}
            {job.status === "IN_PROGRESS" && <form className="portal-form" onSubmit={event => { event.preventDefault(); const form = event.currentTarget; const values = new FormData(form); const amount = Math.round(Number(values.get("amount")) * 100); if (!Number.isSafeInteger(amount) || amount < 50 || amount > 250000) { setError(t("Enter a materials amount from CAD $0.50 to $2,500.00.")); return; } void mutate(`/api/portal/technician/jobs/${job.id}/material-cash`, { description: values.get("description"), amountCents: amount }, t("Materials request sent for written customer consent and management approval.")); form.reset(); }}>
              <h4>{t("Request approval for required materials")}</h4><p className="portal-help">{t("Describe the item and exact cost. This is materials only, not labour or a service fee. The customer must consent and FixMyDoor must approve before you may collect cash. Never request payment to a personal account.")}</p>
              <Field label={t("Materials and why they are needed")}><textarea name="description" required minLength={8} maxLength={500}/></Field><Field label={t("Exact amount (CAD)")}><input name="amount" type="number" min="0.50" max="2500.00" step="0.01" inputMode="decimal" required/></Field><button className="portal-secondary" disabled={busy}>{t("Send for customer consent")}</button>
            </form>}
            {(job.materialCashApprovals || []).map(approval => <article className="portal-notice" key={approval.id}><strong>{money(approval.amountCents, "CAD")} · {approval.status.replaceAll("_", " ")}</strong><p>{approval.description}</p>{approval.status === "REQUESTED" && <p>{t("Waiting for the customer's written email consent. Do not collect cash.")}</p>}{approval.status === "CUSTOMER_CONSENTED" && <p>{t("Customer consented. Wait for FixMyDoor management approval before collecting cash.")}</p>}{approval.status === "AUTHORIZED" && Date.parse(approval.tokenExpiresAt)<=Date.now() && <p role="alert">{t("Approval expired. Do not collect cash. Contact management.")}</p>}{approval.status === "AUTHORIZED" && Date.parse(approval.tokenExpiresAt)>Date.now() && <><strong>{t("Valid until")} {new Date(approval.tokenExpiresAt).toLocaleString()}</strong><p>{t("Customer consent and FixMyDoor approval are both recorded. Collect only this exact amount, then report it. Upload the materials purchase receipt after buying the approved items.")}</p><button className="portal-secondary" disabled={busy} onClick={() => void mutate(`/api/portal/technician/jobs/${job.id}/material-cash/collected`, { approvalId: approval.id }, t("Cash collection reported. FixMyDoor must confirm it received the cash."))}>{t("Report exact cash collected")}</button></>}{approval.status==="COLLECTED" && <WorkCamera fr={locale === "fr"} captureOnly label={locale === "fr" ? "Photographier le reçu d’achat" : "Take a photo of the purchase receipt"} save={image => { if (confirm(locale === "fr" ? "Le reçu ne montre-t-il que l’achat lié à cette demande ?" : "Does this receipt photo only show the purchase for this request?")) void mutate(`/api/portal/jobs/${job.id}/photos`, { consent: true, kind: "MATERIAL_RECEIPT", image }, t("Materials receipt uploaded securely.")); }}/>}{approval.status === "COLLECTED" && <p>{t("Cash collection reported. FixMyDoor management must confirm physical receipt before it is recorded.")}</p>}{approval.status === "RECEIVED" && <p>{t("FixMyDoor has confirmed receipt. This materials cash is tracked separately from labour and technician earnings.")}</p>}</article>)}
            {job.technicianResponse==="ACCEPTED" && ["SCHEDULED","EN_ROUTE","ON_SITE"].includes(job.status) && <button className="portal-primary" disabled={busy} onClick={()=>{
              const path=job.status==="SCHEDULED"?"en-route":job.status==="EN_ROUTE"?"on-site":"start";
              if(path==="start"&&!confirm(locale==="fr"?"Zone inspectée et travail sécuritaire ?":"Have you inspected the site and confirmed it is safe to work?"))return;
              const eta=path==="en-route"?prompt(locale==="fr"?"Arrivée estimée en minutes (facultatif)":"Estimated arrival in minutes (optional)"):"";
              if(eta===null)return;
              if(eta&&!/^(?:[1-9]|[1-9]\d|1\d\d|2[0-3]\d|240)$/.test(eta))return alert("1 – 240 min");
              void mutate("/api/portal/technician/jobs/"+job.id+"/"+path,{version:job.version,eta:eta?Number(eta):undefined,safe:path==="start"},"Job updated.");
            }}>{job.status==="SCHEDULED"?(locale==="fr"?"En route":"En route"):job.status==="EN_ROUTE"?(locale==="fr"?"Sur place":"On site"):t("Start work")}</button>}
            {job.status === "IN_PROGRESS" && <form className="portal-form" onSubmit={async event => { event.preventDefault(); if (!job.sitePinSet) { setError(t("Management must confirm the service address pin before completion.")); return; } if (!navigator.geolocation) { setError(t("Allow location access on this phone to verify the job site.")); return; } const f = new FormData(event.currentTarget); try { const position = await new Promise<GeolocationPosition>((resolve, reject) => navigator.geolocation.getCurrentPosition(resolve, reject, { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 })); await mutate(`/api/portal/technician/jobs/${job.id}/complete`, { version: job.version, workPerformed: f.get("workPerformed"), materials: f.get("materials"), customerSummary: f.get("customerSummary"), labourMinutes: Number(f.get("labourMinutes") || 0), capturedAt: Math.round(position.timestamp), latitude: position.coords.latitude, longitude: position.coords.longitude, accuracyMeters: position.coords.accuracy }, t("Completion evidence submitted for management review. The customer is emailed after the job is approved.")); } catch { setError(t("Location could not be verified. Enable precise location and retry at the service address.")); } }}>
              <h4>{t("Verified job closeout")}</h4><p className="portal-help">{job.sitePinSet ? t("At the service address, allow precise phone location and take a clear after-work photo. Management reviews the report before the customer receives a completion email or technician earnings become eligible.") : t("Management must confirm the exact service address pin first.")}</p>
              <Field label={t("Work performed")}><textarea name="workPerformed" required minLength={5} maxLength={4000} /></Field><Field label={t("Materials used (no extra charge without approval)")}><textarea name="materials" maxLength={2000} /></Field><Field label={t("Customer summary")}><textarea name="customerSummary" required minLength={5} maxLength={2000} /></Field><Field label={t("Labour minutes")}><input name="labourMinutes" type="number" required min={1} max={100000} /></Field><button className="portal-primary" disabled={busy || !job.sitePinSet || !job.photos.some(photo => photo.kind === "AFTER")}>{t("Verify location and submit completion")}</button><p className="portal-help">{t("An after-work photo and phone location within 50 m of the confirmed pin (accuracy 30 m or better) are required.")}</p>
            </form>}
            {(job.status === "SCHEDULED" || job.status === "IN_PROGRESS") && job.technicianResponse === "ACCEPTED" && <WorkCamera fr={locale==="fr"} captureOnly={job.status === "IN_PROGRESS"} label={locale === "fr" ? "Photographier le travail terminé" : "Take an after-work photo"} save={image=>{if(confirm(locale==="fr"?"Consentement obtenu et aucun détail privé inutile ?":"Consent obtained and unrelated private details excluded?"))void mutate(`/api/portal/jobs/${job.id}/photos`,{consent:true,kind:job.status==="SCHEDULED"?"BEFORE":"AFTER",image},locale==="fr"?"Photo enregistrée.":"Work photo uploaded securely.")}}/>}
            {job.photos.map(photo => <a key={photo.id} className="portal-photo" href={`/api/portal/jobs/${job.id}/photos/${photo.id}`} target="_blank" rel="noreferrer">{t(photo.kind === "MATERIAL_RECEIPT" ? "Materials purchase receipt" : photo.kind === "BEFORE" ? "Before photo" : "After photo")}</a>)}
          </article>)}</div>}
        </Card>
      </div>
    </> : <div className="portal-grid">{accountPanels.props.children}</div>}

    <MobileDock label={t("Your services, organized")} links={[
      { href: "#portal-overview", label: language === "FR" ? "Accueil" : "Home", icon: House },
      ...(technician ? [
        { href: "#portal-work", label: language === "FR" ? "Missions" : "Jobs", icon: Wrench },
        { href: "#portal-profile", label: language === "FR" ? "Profil" : "Profile", icon: UserRound },
      ] : [
        { href: "#portal-bookings", label: language === "FR" ? "Demandes" : "Bookings", icon: CalendarDays },
        { href: "#portal-quotes", label: language === "FR" ? "Devis" : "Quotes", icon: ClipboardList },
        { href: "#portal-invoices", label: t("Invoices"), icon: FileText },
      ]),
    ]}/>
    <footer className="portal-footer">FixMyDoor Services · {registration} · Montréal, Québec · <a href="/privacy-policy">Privacy</a> · <a href="/terms-and-conditions">Terms</a></footer>
  </main>;
}

function invoiceLines(serialized: string | undefined) {
  if (!serialized) return [];
  try {
    const data: unknown = JSON.parse(serialized);
    if (!Array.isArray(data)) return [];
    return data.flatMap((entry: unknown) => {
      if (typeof entry !== "object" || !entry ||
        !("description" in entry) || typeof entry.description !== "string" ||
        !("quantity" in entry) || typeof entry.quantity !== "number" ||
        !("unitCents" in entry) || typeof entry.unitCents !== "number") return [];
      return [{ description: entry.description, quantity: entry.quantity, cents: entry.unitCents }];
    });
  } catch {
    return [];
  }
}

const invoiceStatuses: Record<string, string> = {
  ISSUED: "Issued", PAID: "Paid", PARTIALLY_PAID: "Partially paid", VOIDED: "Voided", DRAFT: "Draft",
};

const paymentMethods: Record<string, string> = {
  STRIPE:"Stripe", STRIPE_REFUND:"Stripe refund", STRIPE_TEST_REFUND: "Stripe test refund", STRIPE_TEST: "Stripe test card",
  BANK_TRANSFER: "Bank transfer", CHEQUE: "Cheque", CASH: "Cash",
};

function printInvoice(i: Invoice, customer: string, t: (s: string) => string) {
  const popup = window.open("", "_blank", "popup,width=800,height=880");
  if (!popup) {
    window.alert(t("Allow pop-ups to print the receipt."));
    return;
  }
  popup.opener = null;
  const doc = popup.document;
  doc.title = "FixMyDoor " + i.number;
  doc.documentElement.lang = document.documentElement.lang;
  doc.body.className = "fi-page";
  const main = doc.createElement("main");
  doc.body.append(main);
  const style = doc.createElement("link");
  style.rel = "stylesheet";
  style.href = location.origin + "/invoice.css";
  const print = async () => {
    await Promise.all(Array.from(doc.images, img => img.decode().catch(() => {})));
    popup.focus();
    popup.print();
  };
  style.onload = print;
  style.onerror = print;
  flushSync(() => createRoot(main).render(
    <InvoiceSheet bill={i} customer={customer} fr={t("Issued on") === "Date d’émission"} />
  ));
  doc.head.append(style);
}

function InvoiceCard({ invoice, t, customer, organizationId }: { organizationId:string; invoice: Invoice; t: (label: string) => string; customer: string }) {
  const [paying,setPaying]=useState(false);
  const [issue,setIssue]=useState("");
  async function pay(cents:number,deposit:boolean){
    setPaying(true);setIssue("");
    try{
      const {data}=await axios.post("/api/portal/invoices/"+encodeURIComponent(invoice.id)+"/checkout",{cents,deposit,organizationId:organizationId||undefined},{timeout:18000});
      const target=new URL(data.url);
      if(target.origin!=="https://checkout.stripe.com"||target.username||target.password)throw Error();
      window.location.assign(target.href);
    }catch{
      setIssue(t("Checkout unavailable. Refresh the invoice and check payment history before retrying."));
      setPaying(false);
    }
  }
  const lines = invoiceLines(invoice.lines);
  return <article className="fd-invoice" id={"invoice-"+invoice.id}>
    <div className="fd-invoice-heading">
      <div><small>{t("Invoices")}</small><h3>{invoice.description}</h3></div>
      <span className="fd-status" data-state={invoice.status}>{t(invoiceStatuses[invoice.status] ?? invoice.status)}</span>
    </div>
    <dl className="fd-invoice-totals">
      <div><dt>{t("Invoice total")}</dt><dd>{money(invoice.totalCents, invoice.currency)}</dd></div>
      <div><dt>{t("Amount paid")}</dt><dd>{money(invoice.paidCents, invoice.currency)}</dd></div>
      <div><dt>{t("Balance due")}</dt><dd>{money(invoice.balanceCents, invoice.currency)}</dd></div>
    </dl>
    {invoice.issuedAt && ["ISSUED","PARTIALLY_PAID","PAID"].includes(invoice.status) && <button type="button" className="fd-button fd-button-outline" onClick={()=>printInvoice(invoice,customer,t)}><Printer size={17}/>{t("Print invoice / Save PDF")}</button>}
    {invoice.onlinePaymentAvailable && <div style={{display:"grid",gap:10,marginBlock:12}}>
      <small>{t("Secure card payment through Stripe")} · CAD · {invoice.number}</small>
      {invoice.pendingCents && <p role="status">{t("Checkout started. Check payment history before retrying.")}</p>}
      {invoice.depositCents && invoice.depositCents>=50 && invoice.depositCents<invoice.balanceCents && (!invoice.pendingCents||invoice.pendingCents===invoice.depositCents) ?
        <button className="fd-button fd-button-outline" disabled={paying} onClick={()=>pay(invoice.depositCents!,true)}>{t("Pay deposit")} · {money(invoice.depositCents,"CAD")}</button>:null}
      {(!invoice.pendingCents||invoice.pendingCents===invoice.balanceCents) && <button className="fd-button fd-hot" disabled={paying} onClick={()=>pay(invoice.balanceCents,false)}>{t(invoice.pendingCents?"Resume checkout":"Pay balance")} · {money(invoice.balanceCents,"CAD")}</button>}
      {issue && <p role="alert">{issue}</p>}
      {(issue||invoice.pendingCents) && <button className="portal-secondary" onClick={()=>window.location.reload()}>{t("Refresh invoice")}</button>}
    </div>}
    <details className="fd-disclosure">
      <summary>{t("Invoice details")}</summary>
      <p className="fd-reference">{invoice.number}</p>
      <p>{t("Due date")}: <time dateTime={invoice.dueOn}>{invoice.dueOn}</time></p>
      {lines.length > 0 && <ul className="fd-invoice-lines">{lines.map((line, i) =>
        <li key={i}><span>{line.description}</span><span>{line.quantity} × {money(line.cents, invoice.currency)}</span></li>)}</ul>}
    </details>
    {invoice.payments?.length > 0 && <details className="fd-disclosure">
      <summary>{t("Payment history")}</summary>
      <ul className="fd-payment-list">{invoice.payments.map(payment => <li key={payment.id}>
        <div><strong>{t(paymentMethods[payment.method] ?? payment.method)}</strong><time dateTime={payment.createdAt}>{payment.createdAt.slice(0, 10)}</time></div>
        <strong>{money(payment.cents, invoice.currency)}</strong>
        {payment.cents > 0 && <button type="button" className="fd-button fd-button-outline" onClick={() => {
          if (!printRecordedPayment(invoice, payment, customer, t)) window.alert(t("Allow pop-ups to print the receipt."));
        }}><Printer aria-hidden="true" />{t("Print receipt")}</button>}
      </li>)}</ul>
    </details>}
  </article>;
}

function safeBenefits(value: string) {
  try { const parsed: unknown = JSON.parse(value); return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string") : []; }
  catch { return []; }
}
