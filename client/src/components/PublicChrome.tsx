import { SOCIAL_LINKS } from "@/lib/socialLinks";
import { useState } from "react";
import { ArrowRight, Menu, MapPin, Phone, Mail, X, House, LayoutGrid, CalendarDays, UserRound, type LucideIcon } from "lucide-react";
import { useDesignLanguage } from "./language";
import "../pages/canadian.css";

export const bookingUrl = "/request-a-repair";
export const scene = (name: string) => "/brand-scenes/" + name + ".webp";

export function Wordmark() {
  return (
    <span className="fd-wordmark">
      <img className="fd-house-mark" src="/brand-scenes/fixmydoor-official-mark.png" alt="" />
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
