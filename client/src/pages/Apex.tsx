import { useEffect } from "react";
import { ArrowDown, ArrowRight, ArrowUpRight, MapPin } from "lucide-react";
import { useDesignLanguage } from "@/components/language";
import "./apex.css";

const services = [
  {
    slug: "door-repair",
    image: "doors",
    title: ["Door repairs", "Réparation de portes"],
    detail: [
      "Sticking doors, uneven gaps and worn hinges.",
      "Portes qui frottent, jeux irréguliers et charnières usées.",
    ],
  },
  {
    slug: "furniture-repair",
    image: "furniture",
    title: ["Furniture repairs", "Réparation de meubles"],
    detail: [
      "Loose joints, damaged frames and drawers that catch.",
      "Assemblages desserrés, cadres abîmés et tiroirs qui coincent.",
    ],
  },
  {
    slug: "furniture-installation",
    image: "installation",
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
        ? "Réparations à Montréal | FixMyDoor Services"
        : "Home repairs in Montréal | FixMyDoor Services";
  }, [language]);
  return (
    <div className="repair">
      <a className="skip" href="#request">
        {local("Skip to request", "Aller à la demande")}
      </a>
      <header className="mast wrap">
        <a href="/" className="logo">
          <img
            src="/img5150-transparent.png"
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
        <section className="hero wrap" aria-labelledby="repair-title">
          <div className="intro">
            <p className="location">
              <MapPin size={15} />
              {local("Montréal, Québec", "Montréal, Québec")}
            </p>
            <h1 id="repair-title">
              {local("Home repairs.", "Réparations à domicile.")}
              <br />
              <span>{local("In good hands.", "Entre bonnes mains.")}</span>
            </h1>
            <p className="lede">
              {local(
                "Door repairs, furniture fixes and careful installations for homes and businesses in Montréal.",
                "Réparation de portes et de meubles, montage et installation pour les résidences et commerces de Montréal."
              )}
            </p>
          </div>
          <figure className="work-photo">
            <img
              className="portrait"
              src="/service-preview/richard.webp"
              alt={local(
                "Richard Ampofo adjusting hardware on a wooden front door",
                "Richard Ampofo ajuste la quincaillerie d’une porte d’entrée en bois"
              )}
              fetchPriority="high"
            />
            <img
              className="work-detail"
              src="/service-preview/workshop.webp"
              alt=""
            />
            <figcaption>
              {local(
                "Richard Ampofo, FixMyDoor Services",
                "Richard Ampofo, FixMyDoor Services"
              )}
            </figcaption>
          </figure>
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
                "A door that sticks. A drawer that slips. A piece of furniture worth keeping. We help Montréal homeowners and businesses put the things they use every day back in working order.",
                "Une porte qui frotte. Un tiroir qui coince. Un meuble qu’on tient à garder. Nous aidons les particuliers et les commerces de Montréal à remettre en état ce qui leur sert tous les jours."
              )}
            </p>
            <a className="text-link" href="#services">
              {local("Explore our services", "Découvrir nos services")}{" "}
              <ArrowDown size={16} />
            </a>
          </div>
        </section>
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
                    src={"/service-preview/" + s.image + ".webp"}
                    alt=""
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
            </div>
          </div>
        </section>
      </main>
      <footer className="wrap">
        <strong>FixMyDoor Services</strong>
        <span>Montréal, Québec</span>
        <a href="/portal/login">
          {local("Client portal", "Espace client")} <ArrowUpRight size={15} />
        </a>
      </footer>
    </div>
  );
}
