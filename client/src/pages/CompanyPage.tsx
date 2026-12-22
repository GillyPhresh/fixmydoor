import { registration } from "../../../shared/registration";
import {ServiceGuide} from "./ServiceGuide";
import {
  PublicHeader,
  PublicFooter,
  bookingUrl,
  scene,
} from "@/components/PublicChrome";
import { useDesignLanguage } from "@/components/language";
import {Phone,Mail,ClipboardList,Wrench,MapPin,Images, Plus, ArrowRight } from "lucide-react";

const questions = [
  [
    "What areas do you serve?",
    "Quels secteurs desservez-vous?",
    "Request service anywhere in Canada. Share the postal area so we can check for an approved local technician before confirming an on-site visit.",
    "Demandez un service partout au Canada. Indiquez le secteur postal afin que nous vérifiions la présence d’un technicien local approuvé avant de confirmer une visite.",
  ],
  [
    "How do I request a repair?",
    "Comment demander une réparation?",
    "Choose a service, describe the problem and provide your preferred schedule. We review the details before confirming an appointment.",
    "Choisissez un service, décrivez le problème et indiquez vos disponibilités. Nous examinons les détails avant de confirmer un rendez-vous.",
  ],
  [
    "Can I send photos?",
    "Puis-je joindre des photos?",
    "Yes. The booking form accepts up to three images of the issue, up to 1.8 MB each.",
    "Oui. Le formulaire accepte jusqu’à trois images du problème de 1,8 Mo chacune.",
  ],
  [
    "How do I find my quotation or invoice?",
    "Où trouver mon devis ou ma facture?",
    "Sign in to your customer or business portal to review the records linked to your account.",
    "Connectez-vous à votre portail client ou entreprise pour consulter les documents liés à votre compte.",
  ],
  [
    "Can my business request ongoing maintenance?",
    "Mon entreprise peut-elle demander un entretien récurrent?",
    "Use the commercial service page to discuss your sites, priorities and maintenance schedule.",
    "Consultez la page commerciale pour discuter de vos sites, priorités et besoins d’entretien.",
  ],
];
export default function CompanyPage({
  page,
}: {
  page: "about" | "contact" | "faq";
}) {
  const { local, language } = useDesignLanguage();
  const info = {
    about: [
      local("About FixMyDoor Services", "À propos de FixMyDoor Services"),
      local(
        "Home repairs, maintenance and property care, based in Montréal.",
        "Réparation résidentielle, entretien et services immobiliers à Montréal."
      ),
      "entry",
    ],
    contact: [
      local("Contact FixMyDoor", "Joindre FixMyDoor"),
      local(
        "Tell us about your repair, booking or property enquiry.",
        "Parlez-nous de votre réparation, rendez-vous ou projet immobilier."
      ),
      "helpdesk",
    ],
    faq: [
      local("Frequently asked questions", "Questions fréquentes"),
      local(
        "Answers about services, booking and your account.",
        "Des réponses sur nos services, vos rendez-vous et votre compte."
      ),
      "faq",
    ],
  }[page];
  return (
    <div className="fd-public" lang={language}>
      <PublicHeader />
      <main>
        <section className="fd-photo-hero">
          <img src={scene(info[2])} alt="" />
          <div className="fd-hero-inner">
            <div>
              <h1>{info[0]}</h1>
              <p>{info[1]}</p>
              <a href={bookingUrl} className="fd-hot">
                {local("Request a repair", "Demander une réparation")}{" "}
                <ArrowRight />
              </a>
            </div>
          </div>
        </section>
        {page==="faq"&&<ServiceGuide/>}<section className={"fd-info fd-bound ux-info ux-"+page}>
          {page === "faq" ? (
            questions.map(q => (
              <details key={q[0]}>
                <summary>{local(q[0], q[1])}<Plus size={20} aria-hidden/></summary>
                <p>{local(q[2], q[3])}</p>
              </details>
            ))
          ) : page === "contact" ? (
            <>
              <article><span className="ux-symbol"><Phone size={23} aria-hidden/></span>
                <h2>{local("Call us", "Appelez-nous")}</h2>
                <a href="tel:+14383471823">+1 (438) 347-1823</a>
              </article>
              <article><span className="ux-symbol"><Mail size={23} aria-hidden/></span>
                <h2>{local("Email", "Courriel")}</h2>
                <a href="mailto:booking@fixmydoor.ca">booking@fixmydoor.ca</a><p>{registration}</p>
              </article>
              <article><span className="ux-symbol"><ClipboardList size={23} aria-hidden/></span>
                <h2>{local("Existing request", "Demande existante")}</h2>
                <a href="/portal/login">
                  {local("Sign in to your portal", "Accéder au portail")}
                </a>
              </article>
            </>
          ) : (
            <>
              <article><span className="ux-symbol"><Wrench size={23} aria-hidden/></span>
                <h2>{local("Our work", "Notre travail")}</h2><p>{local("Proprietor","Propriétaire")} · {registration}</p>
                <p>
                  {local(
                    "We repair and install doors, furniture and hardware for homeowners, tenants and property teams.",
                    "Nous réparons et installons des portes, meubles et accessoires pour les propriétaires, locataires et gestionnaires."
                  )}
                </p>
                <a href="/services">
                  {local("Browse services", "Explorer les services")}
                </a>
              </article>
              <article><span className="ux-symbol"><MapPin size={23} aria-hidden/></span>
                <h2>{local("Our service area", "Nos secteurs")}</h2>
                <p>
                  {local(
                    "Customers can request service across Canada. On-site work is confirmed only in postal areas with approved, available technicians.",
                    "Les demandes sont acceptées partout au Canada. Les travaux sur place sont confirmés uniquement dans les secteurs postaux couverts par des techniciens approuvés et disponibles."
                  )}
                </p>
                <a href="/services/regions">
                  {local("Explore coverage", "Voir les secteurs")}
                </a>
              </article>
              <article><span className="ux-symbol"><Images size={23} aria-hidden/></span>
                <h2>{local("Our projects", "Nos projets")}</h2>
                <a href="/#before-after">
                  {local("View project gallery", "Voir les réalisations")}
                </a>
              </article>
            </>
          )}
        </section>
      </main>
      <PublicFooter />
    </div>
  );
}
