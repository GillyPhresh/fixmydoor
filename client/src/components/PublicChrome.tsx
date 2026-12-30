import { registration } from "../../../shared/registration";
import InstallApp from "./InstallApp";
import {ServiceFinder} from "./Interface";
import { SOCIAL_LINKS } from "@/lib/socialLinks";
import { useEffect, useRef, useState } from "react";
import { ArrowRight, Menu, MapPin, Phone, Mail, X, House, LayoutGrid, CalendarDays, UserRound, type LucideIcon } from "lucide-react";
import { useDesignLanguage } from "./language";
import "../pages/canadian.css";
import "../pages/phone.css";

export const bookingUrl = "/request-a-repair";
const photoByScene: Record<string, string> = {
  technician: "door-repair",
  doors: "catalog-modern-wood-main-entrance-door",
  porch: "door-repair",
  "door-repair": "door-repair",
  "door-lever": "hardware-parts",
  "door-install": "door-installation",
  hinge: "door-repair",
  entry: "door-repair",
  furniture: "catalog-bedroom-furniture-installation",
  repairs: "catalog-front-door-locksmith-rekeying",
  property: "catalog-modern-farmhouse-entry-door",
  commercial: "catalog-built-in-office-furniture",
  maintenance: "recurring-maintenance",
  remote: "remote-consultations",
  helpdesk: "remote-consultations",
  faq: "remote-consultations",
  network: "technician-network",
  montreal: "service-areas",
  "booking-door": "door-repair",
};

const photoAlt: Record<string, [string, string]> = {
  "catalog-built-in-office-furniture": ["Fitted office cabinetry and open shelves", "Armoires et étagères intégrées dans un bureau"],
  "catalog-modern-farmhouse-entry-door": ["Covered porch with a glazed entry door", "Porche couvert avec porte d’entrée vitrée"],
  "catalog-front-door-locksmith-rekeying": ["Hands fitting hardware to a wooden door", "Pose de quincaillerie sur une porte en bois"],
  "catalog-bedroom-furniture-installation": ["Upholstered bed in a furnished bedroom", "Lit rembourré dans une chambre aménagée"],
  "catalog-modern-wood-main-entrance-door": ["Wood entry door framed by pale stone", "Porte d’entrée en bois encadrée de pierre claire"],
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
      <img className="fd-house-mark" src={location.pathname === "/" ? "/icons/fixmydoor-app-192.png" : "/fixmydoor-official-logo.png"} alt="" />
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
  const toggle = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const desktop = window.matchMedia("(min-width: 1101px)");
    const close = () => setOpen(false);
    const outside = (event: Event) => {
      if (event.target instanceof Element && !event.target.closest("#fd-public-nav, .fd-menu-toggle")) close();
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        close();
        toggle.current?.focus();
      }
    };
    desktop.addEventListener("change", close);
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    document.addEventListener("keydown", escape);
    return () => {
      desktop.removeEventListener("change", close);
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);
  const links = [
    ["/", local("Home", "Accueil")],
    ["/services", "Services"],
    ["/services/commercial", local("Commercial", "Entreprises")],
    ["/services/recurring", local("Maintenance plans", "Entretien")],
    ["/technician-application", local("Apply for work", "Postuler")],
    ["/about", local("About", "À propos")],
    ["/contact", "Contact"],
  ];
  return (
    <header className="fd-public-header">
      <div className="fd-utility">
        <div>
          <span className="fd-utility-location">
            <MapPin /> {local("Serving all of Canada","Partout au Canada")}
          </span>
          <span className="fd-utility-services">
            {local(
              "Door repair & installation · Furniture assembly · Property maintenance",
              "Réparation et pose de portes · Montage de meubles · Entretien immobilier"
            )}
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
          ref={toggle}
          className="fd-menu-toggle"
          type="button"
          aria-controls="fd-public-nav"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          aria-label={local("Navigation menu", "Menu de navigation")}
        >
          {open ? <X /> : <Menu />}
        </button>
        <nav id="fd-public-nav" data-open={open} onClick={() => setOpen(false)}>
          {links.map(([href, label]) => (
            <a
              key={href}
              href={href}
              aria-current={location.pathname === href ? "page" : undefined}
            >
              {label}
            </a>
          ))}
          <a className="fd-phone-account" href="/portal/login">
            <UserRound aria-hidden="true" size={18} /> {local("Client account", "Espace client")}
          </a>
        </nav>
        <ServiceFinder/>
        <button
          className="fd-lang"
          type="button"
          onClick={() => setLanguage(language === "en" ? "fr" : "en")}
        >
          {language === "en" ? "FR" : "EN"}
        </button>
        <a className="fd-sign" href="/portal/login">
          {local("Client account", "Espace client")}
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
      <div className="fd-footer-grid">
        <section className="fd-footer-brand">
          <a href="/"><Wordmark /></a>
          <p>{local("We repair and install doors, assemble and restore furniture, and maintain homes and commercial properties across Canada.", "Partout au Canada, nous réparons et installons les portes, montons et restaurons les meubles et entretenons les propriétés résidentielles et commerciales.")}</p>
          <InstallApp fr={local("en","fr")==="fr"}/><div className="fd-footer-social">
            {SOCIAL_LINKS.map(({ href, label, Icon }) => href ? (
              <a key={label} href={href} aria-label={label} title={label}><Icon aria-hidden="true" /></a>
            ) : (
              <span key={label} role="img" aria-label={label} title={label}><Icon aria-hidden="true" /></span>
            ))}
          </div>
        </section>
        <section>
          <b>{local("Our services", "Nos services")}</b>
          <a href="/services/door-repair">{local("Door repair & installation", "Réparation et installation de portes")}</a>
          <a href="/services/furniture">{local("Furniture services", "Services de meubles")}</a>
          <a href="/services/home-repairs">{local("Home repairs", "Réparations résidentielles")}</a>
          <a href="/services/property-care">{local("Property maintenance", "Entretien immobilier")}</a>
          <a href="/services/commercial">{local("Commercial services", "Services commerciaux")}</a>
          <a href="/services/remote">
            {local("Remote consultations", "Consultations à distance")}
          </a>
        </section>
        <section>
          <b>{local("Company", "Entreprise")}</b>
          <a href="/about">{local("About us", "À propos")}</a>
          <a href="/projects">{local("Project gallery","Nos réalisations")}</a>
          <a href="/coverage">{local("Service areas", "Secteurs desservis")}</a>
          <a href="/technician-application">
            {local("Apply as a technician", "Postuler comme technicien")}
          </a>
          <a href="/portal/login">
            {local("Account sign in", "Espace client")}
          </a>
          <a href="/portal/register">{local("Create a customer account", "Créer un compte client")}</a>
          <a href="/#google-reviews">{local("Google reviews", "Avis Google")}</a>
          <a href="/faq">FAQ</a>
        </section>
        <section>
          <b>{local("Contact us", "Nous joindre")}</b>
          <a href="tel:+14383471823">+1 (438) 347-1823</a>
          <a href="mailto:booking@fixmydoor.ca">booking@fixmydoor.ca</a>
          <span>{local("All 10 provinces and 3 territories", "Les 10 provinces et les 3 territoires")}</span>
          <a href="/coverage">{local("Check service availability", "Vérifier la disponibilité")}</a>
        </section>
        <section className="fd-footer-updates">
          {location.pathname!=="/" && <img className="fd-footer-map" src="/brand-scenes/canada.svg" alt="" width="210" height="128" loading="lazy"/>}
          <b>{local("Find service in your area", "Trouver un service dans votre secteur")}</b>
          <p>{local("Enter your postal code to check appointment availability for the work you need.", "Entrez votre code postal pour vérifier les disponibilités pour vos travaux.")}</p>
          <a className="fd-footer-coverage" href="/coverage">{local("Check service coverage", "Vérifier les secteurs desservis")} <ArrowRight aria-hidden="true" /></a>
          <div className="fd-payment-brands" role="group" aria-label={local("Card payments through Stripe", "Paiements par carte avec Stripe")}>
            <img src="/payment-brands/stripe.svg" width="54" height="28" alt="Stripe" />
            <img src="/payment-brands/visa.svg" width="44" height="28" alt="Visa" />
            <img src="/payment-brands/mastercard.svg" width="44" height="28" alt="Mastercard" />
            <img src="/payment-brands/amex.svg" width="44" height="28" alt="American Express" />
            <img src="/payment-brands/discover.svg" width="44" height="28" alt="Discover" />
          </div>
        </section>
      </div>
      <div className="fd-footer-bottom">
        <small className="fd-copyright">© {new Date().getFullYear()} FixMyDoor Services<br />{registration}</small>
        <nav aria-label={local("Legal links", "Liens juridiques")}>
          <a href="/privacy-policy">{local("Privacy policy", "Confidentialité")}</a>
          <a href="/terms-and-conditions">{local("Terms of service", "Conditions d’utilisation")}</a>
        </nav>
      </div>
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
