import { useEffect, useState } from "react";
import {
  ArrowDown,
  ArrowRight,
  ArrowUpRight,
  ChevronDown,
  DoorOpen,
  MapPin,
  Menu,
  X,
} from "lucide-react";
import { useDesignLanguage } from "@/components/language";
import EntranceViewer from "@/components/apex/EntranceViewer";
import { DETAIL, OPEN } from "@/components/apex/motion";
import type { SceneView } from "@/components/apex/architecture";
import "./apex.css";

const studies = [
  {
    view: "entry",
    name: ["Entrance", "Entrée"],
    finish: ["Walnut & limestone", "Noyer et calcaire"],
  },
  {
    view: "hardware",
    name: ["Hardware", "Quincaillerie"],
    finish: ["Brushed bronze pull", "Poignée en bronze brossé"],
  },
  {
    view: "interior",
    name: ["Interior", "Intérieur"],
    finish: ["Custom wood joinery", "Menuiserie sur mesure"],
  },
] as const;
const services = [
  {
    title: ["Door repair & alignment", "Réparation et réglage de portes"],
    copy: [
      "A door that rubs, sticks or swings unevenly deserves a closer look. Show us the fit and tell us where it catches.",
      "Votre porte frotte ou ferme mal? Montrez-nous le point de contact et décrivez le problème.",
    ],
    route: "door-alignment",
    image: "entry",
    material: ["Door alignment", "Réglage de porte"],
  },
  {
    title: ["Entrance installation", "Installation de portes"],
    copy: [
      "Plan a new entrance around the opening, frame and hardware. Send measurements or a photo to start the conversation.",
      "Planifiez une nouvelle entrée selon l’ouverture, le cadre et la quincaillerie. Transmettez les dimensions ou une photo.",
    ],
    route: "entry-door-installation",
    image: "hardware",
    material: ["Entry installation", "Installation de porte"],
  },
  {
    title: ["Furniture & fittings", "Meubles et assemblages"],
    copy: [
      "Request a repair or adjustment for furniture, cabinetry and fittings. A photo helps us understand the material and the work involved.",
      "Demandez une réparation ou un ajustement de meuble ou de quincaillerie. Une photo nous aidera à évaluer le matériau et les travaux.",
    ],
    route: "furniture-repair",
    image: "interior",
    material: ["Furniture repair", "Réparation de meubles"],
  },
] as const;

export default function Apex() {
  const { language, setLanguage, local } = useDesignLanguage();
  const [view, setView] = useState<SceneView>("entry"),
    [open, setOpen] = useState(false);
  const [scrub, setScrub] = useState<number | null>(null);
  const [service, setService] = useState(0),
    [menu, setMenu] = useState(false);
  const i = language === "fr" ? 1 : 0;
  const active = services[service];
  const study = studies.find(s => s.view === view)!;
  useEffect(() => {
    const oldTitle = document.title,
      oldLang = document.documentElement.lang;
    document.title = local(
      "The entrance | FixMyDoor Services",
      "L’entrée | FixMyDoor Services"
    );
    document.documentElement.lang = language;
    return () => {
      document.title = oldTitle;
      document.documentElement.lang = oldLang;
    };
  }, [language]);
  useEffect(() => {
    if (!menu) return;
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMenu(false);
        document.querySelector<HTMLButtonElement>(".ax-menu-button")?.focus();
      }
    };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [menu]);
  const request = "/#booking-form";
  const links = (
    <>
      <a href="#ax-services" onClick={() => setMenu(false)}>
        {local("Our services", "Nos services")}
      </a>
      <a href="/portal/login">{local("Client portal", "Espace client")}</a>
    </>
  );
  function toggleDoor() {
    setScrub(null);
    setView("entry");
    if (view === "interior") {
      setOpen(false);
    } else setOpen(value => !value);
  }
  function scrubTo(t: number) {
    setScrub(t);
    setOpen(t >= (DETAIL + OPEN) / 2);
    setView(
      t > (OPEN + 1) / 2
        ? "interior"
        : t >= DETAIL / 2 && t < (DETAIL + OPEN) / 2
          ? "hardware"
          : "entry"
    );
  }
  return (
    <main className="ax" lang={language} data-no-translate>
      <a className="ax-skip" href="#ax-book">
        {local("Skip to booking", "Passer à la demande")}
      </a>
      <header className="ax-nav">
        <a
          className="ax-brand"
          href="/"
          aria-label={local("FixMyDoor home", "Accueil FixMyDoor")}
        >
          <img src="/logo.svg" alt="" />
          <span>
            FixMyDoor<small>SERVICES</small>
          </span>
        </a>
        <nav
          className="ax-mainlinks"
          aria-label={local("Main navigation", "Navigation principale")}
        >
          {links}
        </nav>
        <div className="ax-nav-end">
          <button
            className="ax-language"
            onClick={() => setLanguage(language === "en" ? "fr" : "en")}
            aria-label={local("Français", "English")}
          >
            {local("FR", "EN")}
          </button>
          <a className="ax-nav-book" href={request}>
            {local("Request service", "Demander un service")}{" "}
            <ArrowUpRight size={16} />
          </a>
          <button
            className="ax-menu-button"
            aria-label={local("Menu", "Menu")}
            aria-expanded={menu}
            aria-controls="ax-mobile-nav"
            onClick={() => setMenu(!menu)}
          >
            {menu ? <X /> : <Menu />}
          </button>
        </div>
        {menu && (
          <nav
            id="ax-mobile-nav"
            className="ax-mobile-nav"
            aria-label={local("Mobile navigation", "Navigation mobile")}
          >
            {links}
          </nav>
        )}
      </header>
      <section className="ax-hero" aria-labelledby="ax-title">
        <div className="ax-copy">
          <p className="ax-location">
            <span />
            Montréal, Québec
          </p>
          <h1 id="ax-title">
            {local("The art of", "L’art du")}
            <br /> <em>{local("a good fit.", "sur-mesure.")}</em>
          </h1>
          <p className="ax-intro">
            {local(
              "Door repair, furniture and installation services for the spaces you use every day.",
              "Réparation de portes, de meubles et services d’installation pour vos espaces de vie."
            )}
          </p>
          <a className="ax-primary" id="ax-book" href={request}>
            {local("Request a service", "Demander un service")}{" "}
            <ArrowUpRight size={18} />
          </a>
          <a className="ax-explore" href="#ax-services">
            <ArrowDown size={15} />
            {local("Explore services", "Explorer les services")}
          </a>
        </div>
        <div className="ax-scene-shell">
          <EntranceViewer
            open={open}
            view={view}
            scrub={scrub}
            onScrub={scrubTo}
            controlLabel={local("Explore the entrance", "Explorer l’entrée")}
            onDoor={toggleDoor}
            description={local(
              "Interactive architectural model of a walnut entrance with bronze hardware and a furnished interior",
              "Modèle architectural interactif d’une entrée en noyer avec une poignée en bronze et un intérieur meublé"
            )}
          />
          <div className="ax-cinematic-caption">
            <span>{study.finish[i]}</span>
            <button
              className="ax-door-button"
              aria-pressed={open || view === "interior"}
              onClick={toggleDoor}
            >
              <DoorOpen size={18} />
              {open || view === "interior"
                ? local("Close door", "Fermer la porte")
                : local("Open door", "Ouvrir la porte")}
            </button>
          </div>
        </div>
      </section>
      <div
        className="ax-rail"
        role="group"
        aria-label={local("Architectural views", "Vues architecturales")}
      >
        <span className="ax-rail-title">
          {local("Explore the model", "Explorer le modèle")}
        </span>
        {studies.map((s, index) => (
          <button
            key={s.view}
            aria-pressed={view === s.view}
            onClick={() => {
              setScrub(null);
              setView(s.view);
              setOpen(s.view === "interior");
              document.querySelector(".ax-scene-shell")?.scrollIntoView({
                block: "nearest",
                behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
                  ? "instant"
                  : "smooth",
              });
            }}
          >
            <span
              className={"ax-swatch ax-swatch-" + index}
              aria-hidden="true"
            />
            {s.name[i]}
            <ArrowUpRight size={16} />
          </button>
        ))}
      </div>
      <section
        className="ax-services"
        id="ax-services"
        aria-labelledby="ax-services-title"
      >
        <div className="ax-service-intro">
          <p className="ax-location">
            <MapPin size={14} />
            {local("Montréal services", "Services à Montréal")}
          </p>
          <h2 id="ax-services-title">
            {local("What needs", "Que faut-il")}{" "}
            <em>{local("attention?", "réparer?")}</em>
          </h2>
        </div>
        <div className="ax-directory">
          <div className="ax-list">
            {services.map((s, index) => (
              <div key={s.route} className="ax-disclosure">
                <h3>
                  <button
                    aria-expanded={index === service}
                    aria-controls={"ax-panel-" + index}
                    onClick={() => setService(index)}
                  >
                    {s.title[i]} <ChevronDown size={20} />
                  </button>
                </h3>
                <div id={"ax-panel-" + index} hidden={index !== service}>
                  <p>{s.copy[i]}</p>
                  <a href={"/?book=" + s.route + "#booking-form"}>
                    {local("Request this service", "Demander ce service")}{" "}
                    <ArrowRight size={16} />
                  </a>{" "}
                  <a className="ax-learn" href={"/" + s.route}>
                    {local("Service details", "Détails du service")}
                  </a>
                </div>
              </div>
            ))}
          </div>
          <figure className="ax-study-photo">
            <img
              key={active.image}
              src={"/apex/" + active.image + ".webp"}
              alt={active.material[i]}
              loading="lazy"
            />
          </figure>
        </div>
        <a className="ax-remote" href="/?visit=remote#booking-form">
          {local(
            "Request a remote consultation",
            "Demander une consultation à distance"
          )}{" "}
          <ArrowUpRight size={17} />
        </a>
      </section>
      <footer className="ax-footer">
        <span>FixMyDoor Services</span>
        <a href="/">
          {local("Visit the full website", "Visiter le site complet")}{" "}
          <ArrowUpRight size={16} />
        </a>
      </footer>
    </main>
  );
}
