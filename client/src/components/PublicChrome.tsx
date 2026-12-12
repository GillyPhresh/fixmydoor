import { SOCIAL_LINKS } from "@/lib/socialLinks";
import { useState } from "react";
import { ArrowRight, Menu, MapPin, Phone, Mail, X, House, LayoutGrid, CalendarDays, UserRound, type LucideIcon } from "lucide-react";
import { useDesignLanguage } from "./language";
import "../pages/canadian.css";

export const bookingUrl = "/request-a-repair";
const photoByScene: Record<string, string> = {
  technician: "door-repair",
  doors: "door-repair",
  porch: "door-repair",
  "door-repair": "door-repair",
  "door-lever": "hardware-parts",
  "door-install": "door-installation",
  hinge: "door-repair",
  entry: "door-repair",
  furniture: "furniture-assembly",
  repairs: "home-repairs",
  property: "property-maintenance",
  commercial: "commercial-services",
  maintenance: "recurring-maintenance",
  remote: "remote-consultations",
  helpdesk: "remote-consultations",
  faq: "remote-consultations",
  network: "technician-network",
  montreal: "service-areas",
  "booking-door": "door-repair",
};

const photoAlt: Record<string, [string, string]> = {
  "door-repair": [
    "Illustrative stock photo of a worker fitting a metal hinge.",
    "Photo illustrative sous licence d’un ouvrier qui ajuste une charnière métallique.",
  ],
  "door-installation": [
    "Illustrative stock photo of a worker fitting a window hinge during renovation.",
    "Photo illustrative sous licence d’un ouvrier qui pose une charnière de fenêtre pendant des travaux.",
  ],
  "furniture-assembly": [
    "Illustrative stock photo of a person assembling furniture.",
    "Photo illustrative sous licence d’une personne qui assemble un meuble.",
  ],
  "furniture-repair": [
    "Illustrative stock photo of a person repairing a wooden chair.",
    "Photo illustrative sous licence d’une personne qui répare une chaise en bois.",
  ],
  "home-repairs": [
    "Illustrative stock photo of a person drilling during a home repair.",
    "Photo illustrative sous licence d’une personne qui perce un mur pendant une réparation résidentielle.",
  ],
  "property-maintenance": [
    "Illustrative stock photo of an inspector checking a residential interior.",
    "Photo illustrative sous licence d’un inspecteur qui vérifie l’intérieur d’une résidence.",
  ],
  "commercial-services": [
    "Illustrative stock photo of a commercial site inspector with a clipboard.",
    "Photo illustrative sous licence d’un inspecteur de site commercial avec un porte-documents.",
  ],
  "remote-consultations": [
    "Illustrative stock photo of a person using a laptop for a video call.",
    "Photo illustrative sous licence d’une personne qui utilise un ordinateur portable pour un appel vidéo.",
  ],
  "recurring-maintenance": [
    "Illustrative stock photo of a worker inspecting a building.",
    "Photo illustrative sous licence d’un ouvrier qui inspecte un immeuble.",
  ],
  "hardware-parts": [
    "Illustrative stock photo of hands fitting a hinge into wood.",
    "Photo illustrative sous licence de mains qui posent une charnière dans le bois.",
  ],
  "technician-recruitment": [
    "Illustrative stock photo of carpenters assembling a wooden frame; they are not FixMyDoor staff.",
    "Photo illustrative sous licence de menuisiers qui assemblent un cadre en bois; ils ne font pas partie de l’équipe FixMyDoor.",
  ],
  "technician-network": [
    "Illustrative stock photo of technicians collaborating in a workshop; they are not FixMyDoor staff.",
    "Photo illustrative sous licence de techniciens qui collaborent dans un atelier; ils ne font pas partie de l’équipe FixMyDoor.",
  ],
  "service-areas": [
    "Montréal skyline at night; FixMyDoor is based in Montréal.",
    "Silhouette de Montréal la nuit; FixMyDoor est établi à Montréal.",
  ],
  "business-contracts": [
    "Illustrative stock photo of two people reviewing a clipboard.",
    "Photo illustrative sous licence de deux personnes qui consultent un porte-documents.",
  ],
};

export type ServicePhotoSize = "card" | "hero" | "mobile";
export const scene = (name: string, size: ServicePhotoSize = "card") => {
  const slug = photoByScene[name] ?? name;
  return `/service-photography/${slug}-${size}.webp`;
};
export const sceneAlt = (name: string, language: "en" | "fr" = "en") => {
  const slug = photoByScene[name] ?? name;
  return photoAlt[slug]?.[language === "fr" ? 1 : 0] ?? "";
};

export function Wordmark() {
  return (
    <span className="fd-wordmark">
      <img className="fd-house-mark" src="/icons/fixmydoor-app-128.png" alt="" />
      <span>
        <b>FixMyDoor</b>
        <small>Services</small>
      </span>
    </span>
  );
}
type DockLink = { href: string; label: string; icon: LucideIcon };

export function MobileDock({ links, label }: { links: DockLink[]; label: string }) {
  return (
    <nav className="fd-mobile-dock" aria-label={label}>
      {links.map(({ href, label: title, icon: Icon }) => (
        <a key={href} href={href} aria-current={location.pathname === href ? "page" : undefined}>
          <Icon aria-hidden="true" />
          <span>{title}</span>
        </a>
      ))}
    </nav>
  );
}
export function PublicHeader() {
  const { local, language, setLanguage } = useDesignLanguage();
  const [open, setOpen] = useState(false);
  const links = [
    ["/", local("Home", "Accueil")],
    ["/services", "Services"],
    ["/services/commercial", local("Commercial", "Entreprises")],
    ["/services/recurring", local("Maintenance plans", "Entretien")],
    ["/services/technicians", local("Technicians", "Techniciens")],
    ["/about", local("About", "À propos")],
    ["/contact", "Contact"],
  ];
  return (
    <header className="fd-public-header">
      <div className="fd-utility">
        <div>
          <span>
            <MapPin /> <a href="/coverage">{local("Check service coverage","Vérifier le secteur desservi")}</a>
          </span>
          <a href="tel:+14383471823">
            <Phone /> +1 (438) 347-1823
          </a>
          <a href="mailto:booking@fixmydoor.ca">
            <Mail /> booking@fixmydoor.ca
          </a>
        </div>
      </div>
      <div className="fd-header-inner">
        <a href="/" aria-label="FixMyDoor Services">
          <Wordmark />
        </a>
        <button
          className="fd-menu-toggle"
          type="button"
          aria-controls="fd-public-nav"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          aria-label={local("Navigation menu", "Menu de navigation")}
        >
          {open ? <X /> : <Menu />}
        </button>
        <nav id="fd-public-nav" data-open={open}>
          {links.map(([href, label]) => (
            <a
              key={href}
              href={href}
              aria-current={location.pathname === href ? "page" : undefined}
            >
              {label}
            </a>
          ))}
        </nav>
        <button
          className="fd-lang"
          type="button"
          onClick={() => setLanguage(language === "en" ? "fr" : "en")}
        >
          {language === "en" ? "FR" : "EN"}
        </button>
        <a className="fd-sign" href="/portal/login">
          {local("Sign in", "Connexion")}
        </a>
        <a className="fd-hot fd-nav-request" href={bookingUrl}>
          {local("Request a repair", "Demander un service")} <ArrowRight />
        </a>
      </div>
    </header>
  );
}
export function PublicFooter() {
  const { local } = useDesignLanguage();
  return (
    <>
    <footer className="fd-public-footer">
      <div>
        <section className="fd-footer-brand">
          <a href="/"><Wordmark /></a>
          <p>{local("Canadian door, furniture and property maintenance services.", "Services canadiens de réparation de portes et de meubles et d’entretien immobilier.")}</p>
          <div className="fd-footer-social">
            {SOCIAL_LINKS.map(({ href, label, Icon }) => (
              <a key={href} href={href} aria-label={label}><Icon aria-hidden="true" /></a>
            ))}
          </div>
        </section>
        <section>
          <b>Services</b>
          <a href="/services/door-repair">{local("Door repair & installation", "Réparation et installation de portes")}</a>
          <a href="/services/furniture">{local("Furniture services", "Services de meubles")}</a>
          <a href="/services/commercial">{local("Commercial services", "Services commerciaux")}</a>
          <a href="/services">{local("Service directory", "Répertoire")}</a>
          <a href="/services/remote">
            {local("Remote consultations", "Consultations à distance")}
          </a>
          <a href="/#shop">
            {local("Doors & hardware", "Portes et quincaillerie")}
          </a>
        </section>
        <section>
          <b>{local("Company", "Entreprise")}</b>
          <a href="/about">{local("About us", "À propos")}</a>
          <a href="/coverage">{local("Service areas", "Secteurs desservis")}</a>
          <a href="/services/technicians">
            {local("Technician network", "Réseau de techniciens")}
          </a>
          <a href="/portal/login">
            {local("Account sign in", "Espace client")}
          </a>
          <a href="/#before-after">
            {local("Recent projects", "Projets récents")}
          </a>
          <a href="/#testimonials">{local("Reviews", "Avis")}</a>
        </section>
        <section>
          <b>Contact</b>
          <a href="tel:+14383471823">+1 (438) 347-1823</a>
          <a href="mailto:booking@fixmydoor.ca">booking@fixmydoor.ca</a>
          <span>Montréal, Québec</span>
        </section>
        <section>
          <b>{local("Resources", "Ressources")}</b>
          <a href="/faq">FAQ</a>
          <a href="/privacy-policy">
            {local("Privacy policy", "Confidentialité")}
          </a>
          <a href="/terms-and-conditions">
            {local("Terms of service", "Conditions")}
          </a>
          <a href="/ghana-branch">
            {local("Ghana branch", "Succursale au Ghana")}
          </a>
        </section>
        <section className="fd-footer-updates">
          <b>{local("Stay updated", "Restez au courant")}</b>
          <p>{local("Follow service availability in your area.", "Suivez la disponibilité des services dans votre secteur.")}</p>
          <a href="/coverage">{local("Check my area", "Vérifier mon secteur")} →</a>
        </section>
      </div>
      <p className="fd-photo-disclosure">
        {local(
          "Some website photos are licensed stock images for illustration. People pictured are not verified FixMyDoor staff, partners, or customers, and the photos do not show FixMyDoor jobs.",
          "Certaines photos du site sont des images d’illustration sous licence. Les personnes photographiées ne sont pas des employés, partenaires ou clients confirmés de FixMyDoor, et les photos ne montrent pas des travaux réalisés par FixMyDoor."
        )}
      </p>
      <small className="fd-copyright">© {new Date().getFullYear()} FixMyDoor Services · Montréal, Québec, Canada</small>
    </footer>
    <MobileDock label={local("Main shortcuts", "Raccourcis principaux")} links={[
      { href: "/", label: local("Home", "Accueil"), icon: House },
      { href: "/services", label: "Services", icon: LayoutGrid },
      { href: bookingUrl, label: local("Book", "Réserver"), icon: CalendarDays },
      { href: "/portal", label: local("Portal", "Portail"), icon: UserRound },
    ]} />
    </>
  );
}
