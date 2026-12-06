import { useState } from "react";
import { ArrowRight, Menu, MapPin, Phone, Mail, X } from "lucide-react";
import { useDesignLanguage } from "./language";
import "../pages/canadian.css";

export const bookingUrl = "/request-a-repair";
export const scene = (name: string) => "/brand-scenes/" + name + ".webp";

export function Wordmark() {
  return (
    <span className="fd-wordmark">
      <img className="fd-house-mark" src="/brand-scenes/mark.webp" alt="" />
      <span>
        <b>FixMyDoor</b>
        <small>Services</small>
      </span>
    </span>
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
    <footer className="fd-public-footer">
      <div>
        <a href="/">
          <Wordmark />
        </a>
        <section>
          <b>Services</b>
          <a href="/services">{local("Service directory", "Répertoire")}</a>
          <a href="/services/remote">
            {local("Remote consultations", "Consultations à distance")}
          </a>
          <a href="/#shop">
            {local("Doors & hardware", "Portes et quincaillerie")}
          </a>
        </section>
        <section>
          <b>FixMyDoor</b>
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
      </div>
    </footer>
  );
}
