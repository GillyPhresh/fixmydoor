import { registration } from "../../../shared/registration";
import { useEffect } from "react";
import {
  ArrowDown,
  ArrowRight,
  ArrowUpRight,
  MapPin,
  CalendarDays,
  Building2,
  Wrench,
  DoorOpen,
  Hammer,
  Headphones,
} from "lucide-react";
import { useDesignLanguage } from "@/components/language";
import "./apex.css";

const services = [
  {
    slug: "door-repair",
    image: "door-repair",
    title: ["Door repairs", "Réparation de portes"],
    detail: [
      "Sticking doors, uneven gaps and worn hinges.",
      "Portes qui frottent, jeux irréguliers et charnières usées.",
    ],
  },
  {
    slug: "furniture-repair",
    image: "furniture-repair",
    title: ["Furniture repairs", "Réparation de meubles"],
    detail: [
      "Loose joints, damaged frames and drawers that catch.",
      "Assemblages desserrés, cadres abîmés et tiroirs qui coincent.",
    ],
  },
  {
    slug: "furniture-installation",
    image: "furniture-assembly",
    title: ["Assembly & installation", "Montage et installation"],
    detail: [
      "Furniture assembly, cabinetry and hardware fitting.",
      "Montage de meubles, installation d’armoires et pose de quincaillerie.",
    ],
  },
] as const;

export default function Apex() {
  const { language, setLanguage, local } = useDesignLanguage();
  const i = language === "fr" ? 1 : 0;
  useEffect(() => {
    document.documentElement.lang = language === "fr" ? "fr-CA" : "en-CA";
    document.title =
      language === "fr"
        ? "Réparations partout au Canada | FixMyDoor Services"
        : "Home repairs across Canada | FixMyDoor Services";
  }, [language]);
  return (
    <div className="repair">
      <a className="skip" href="#request">
        {local("Skip to request", "Aller à la demande")}
      </a>
      <header className="mast wrap">
        <a href="/" className="logo">
          <img
            src="/fixmydoor-official-logo.png?v=20261211"
            alt="FixMyDoor Services"
            width="1280"
            height="698"
          />
        </a>
        <nav aria-label={local("Main navigation", "Navigation principale")}>
          <a href="/services">{local("Services", "Services")}</a>
          <a href="#about">{local("About us", "À propos")}</a>
          <a href="/portal/login">{local("Client portal", "Espace client")}</a>
        </nav>
        <div className="tools">
          <button
            type="button"
            onClick={() => setLanguage(i ? "en" : "fr")}
            lang={i ? "en" : "fr"}
            aria-label={local("Français", "English")}
          >
            {i ? "EN" : "FR"}
          </button>
          <a className="contact" href="#request">
            {local("Get in touch", "Nous joindre")} <ArrowUpRight size={17} />
          </a>
        </div>
      </header>
      <main>
        <section className="handoff-hero" aria-labelledby="repair-title">
          <picture className="handoff-photo">
            <source media="(max-width: 760px)" srcSet="/service-photography/door-repair-mobile.webp" />
            <img
              alt="Illustrative stock photo of a worker fitting a metal hinge."
              fetchPriority="high"
              width="1920"
              height="1080"
              src="/service-photography/door-repair-hero.webp"
            />
          </picture>
          <div className="handoff-inner wrap">
            <div className="handoff-lead">
              <p>
                <MapPin size={16} /> Canada
              </p>
              <h1 id="repair-title">
                {local(
                  "Door, furniture & property repairs",
                  "Réparation de portes, de meubles et entretien immobilier"
                )}
              </h1>
              <p>
                {local(
                  "Repairs and installations for homes, rentals and businesses across Canada.",
                  "Réparations et installations pour les résidences, logements locatifs et commerces du Canada."
                )}
              </p>
              <a className="handoff-book" href="#request">
                {local("Request a repair", "Demander une réparation")}{" "}
                <ArrowRight size={17} />
              </a>
            </div>
            <nav
              className="handoff-quick"
              aria-label={local("Quick links", "Accès rapides")}
            >
              <a href="/?visit=remote#booking-form">
                <Headphones />
                <span>
                  {local("Remote consultation", "Consultation à distance")}
                </span>
                <ArrowRight />
              </a>
              <a href="/services/commercial">
                <Building2 />
                <span>{local("For businesses", "Pour les entreprises")}</span>
                <ArrowRight />
              </a>
              <a href="/technician-application">
                <Wrench />
                <span>
                  {local(
                    "Join our technician network",
                    "Devenir technicien partenaire"
                  )}
                </span>
                <ArrowRight />
              </a>
            </nav>
          </div>
        </section>
        <nav
          className="handoff-strip wrap"
          aria-label={local("Browse by service", "Parcourir les services")}
        >
          <a href="/door-repair">
            <DoorOpen />
            {local("Door repairs", "Portes")}
          </a>
          <a href="/furniture-repair">
            <Hammer />
            {local("Furniture", "Meubles")}
          </a>
          <a href="/services/property-care">
            <Building2 />
            {local("Property care", "Entretien immobilier")}
          </a>
          <a href="/services/recurring">
            <CalendarDays />
            {local("Maintenance plans", "Entretien périodique")}
          </a>
        </nav>

        <section
          className="catalog"
          id="services"
          aria-labelledby="services-title"
        >
          <div className="wrap">
            <h2 id="services-title">
              {local("How we can help", "Nos services")}
            </h2>
            <div className="cards">
              {services.map(s => (
                <a className="card" key={s.slug} href={"/" + s.slug}>
                  <img
                    src={"/service-photography/" + s.image + "-card.webp"}
                    alt={s.image === "door-repair"
                      ? "Illustrative stock photo of a worker fitting a metal hinge."
                      : s.image === "furniture-repair"
                        ? "Illustrative stock photo of a person repairing a wooden chair."
                        : "Illustrative stock photo of a person assembling furniture."}
                    loading="lazy"
                    width="600"
                    height="380"
                  />
                  <div>
                    <h3>{s.title[i]}</h3>
                    <ArrowUpRight size={19} />
                  </div>
                  <p>{s.detail[i]}</p>
                </a>
              ))}
              <a className="card" href="/services/property-care">
                <img
                  src="/service-photography/property-maintenance-card.webp"
                  alt="Illustrative stock photo of an inspector checking a residential interior."
                  width="600"
                  height="380"
                  loading="lazy"
                />
                <div>
                  <h3>
                    {local("Property maintenance", "Entretien immobilier")}
                  </h3>
                  <ArrowUpRight size={19} />
                </div>
                <p>
                  {local(
                    "Repairs for rental units and shared spaces.",
                    "Réparations dans les logements et les espaces communs."
                  )}
                </p>
              </a>
            </div>
          </div>
        </section>
        <section
          className="about wrap"
          id="about"
          aria-labelledby="about-title"
        >
          <h2 id="about-title" className="section-label">
            {local("About FixMyDoor", "À propos de FixMyDoor")}
          </h2>
          <div>
            <p>
              {local(
                "A door that sticks. A drawer that slips. A piece of furniture worth keeping. We help Canadian homeowners and businesses put the things they use every day back in working order.",
                "Une porte qui frotte. Un tiroir qui coince. Un meuble qu’on tient à garder. Nous aidons les particuliers et les commerces du Canada à remettre en état ce qui leur sert tous les jours."
              )}
            </p>
            <a className="text-link" href="#services">
              {local("Explore our services", "Découvrir nos services")}{" "}
              <ArrowDown size={16} />
            </a>
          </div>
        </section>
        <section className="wrap handoff-request">
          {" "}
          <form
            className="request"
            id="request"
            action="/#booking-form"
            method="get"
            aria-labelledby="request-title"
          >
            <h2 id="request-title">
              {local("Start a repair request", "Demander une réparation")}
            </h2>
            <p>
              {local(
                "Tell us what you need. Add your details and photos in the next step.",
                "Choisissez un service. À l’étape suivante, ajoutez vos coordonnées et vos photos."
              )}
            </p>
            <label htmlFor="repair-service">
              {local("What needs fixing?", "De quel service avez-vous besoin?")}
            </label>
            <select id="repair-service" name="book" required defaultValue="">
              <option value="" disabled>
                {local("Choose a service", "Choisir un service")}
              </option>
              {services.map(s => (
                <option key={s.slug} value={s.slug}>
                  {s.title[i]}
                </option>
              ))}
              <option value="entry-door-installation">
                {local(
                  "Entry door installation",
                  "Installation de porte d’entrée"
                )}
              </option>
            </select>
            <label htmlFor="repair-visit">
              {local("Appointment type", "Type de rendez-vous")}
            </label>
            <select id="repair-visit" name="visit" defaultValue="onsite">
              <option value="onsite">
                {local("On-site visit", "Visite sur place")}
              </option>
              <option value="remote">
                {local("Remote consultation", "Consultation à distance")}
              </option>
            </select>
            <button type="submit">
              {local("Continue request", "Continuer la demande")}
              <ArrowRight size={19} />
            </button>
          </form>
        </section>
      </main>
      <footer className="wrap">
        <strong>FixMyDoor Services</strong>
        <span>{registration}</span>
        <a href="/portal/login">
          {local("Client portal", "Espace client")} <ArrowUpRight size={15} />
        </a>
        <small className="photo-note">
          {local(
            "Illustrative stock photos are licensed for this website. People pictured are not verified FixMyDoor staff, partners, or customers, and the photos do not show FixMyDoor jobs.",
            "Les photos illustratives sous licence sont utilisées sur ce site. Les personnes photographiées ne sont pas des employés, partenaires ou clients confirmés de FixMyDoor, et les photos ne montrent pas des travaux réalisés par FixMyDoor."
          )}
        </small>
      </footer>
    </div>
  );
}
