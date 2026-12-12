import { useEffect } from "react";
import {
  ArrowRight,
  Building2,
  CalendarDays,
  DoorOpen,
  Hammer,
  House,
  MapPin,
  ShieldCheck,
  Sofa,
  Video,
  Award,
  ClipboardList,
  HardHat,
  Languages,
  LayoutGrid,
} from "lucide-react";
import {
  PublicHeader,
  PublicFooter,
  bookingUrl,
  sceneAlt,
  scene,
} from "@/components/PublicChrome";
import { useDesignLanguage } from "@/components/language";

export const publicServices = [
  {
    image: "doors",
    icon: DoorOpen,
    en: "Door repair & installation",
    fr: "Réparation et installation de portes",
    text: [
      "Repair, install or replace interior and exterior doors.",
      "Réparation, pose et entretien de portes.",
    ],
    href: "/services/door-repair",
  },
  {
    image: "furniture",
    icon: Sofa,
    en: "Furniture services",
    fr: "Services de meubles",
    text: [
      "Assembly, repair and restoration for home and office furniture.",
      "Montage, réparation et restauration.",
    ],
    href: "/services/furniture",
  },
  {
    image: "repairs",
    icon: Hammer,
    en: "Home repairs",
    fr: "Réparations résidentielles",
    text: [
      "Reliable help with everyday home repairs and improvements.",
      "Quincaillerie et petits travaux.",
    ],
    href: "/services/home-repairs",
  },
  {
    image: "property",
    icon: House,
    en: "Property maintenance",
    fr: "Entretien immobilier",
    text: [
      "Care for homes, rentals and multi-unit properties.",
      "Entretien des maisons et logements.",
    ],
    href: "/services/property-care",
  },
  {
    image: "commercial",
    icon: Building2,
    en: "Commercial services",
    fr: "Services commerciaux",
    text: [
      "Repairs for businesses and property managers.",
      "Demandes pour les gestionnaires.",
    ],
    href: "/services/commercial",
  },
  {
    image: "remote",
    icon: Video,
    en: "Remote consultations",
    fr: "Consultations à distance",
    text: [
      "Expert advice and an initial assessment online.",
      "Obtenez des conseils et une première évaluation à distance.",
    ],
    href: "/services/remote",
  },
];
export default function CanadianHome() {
  const { local, language } = useDesignLanguage();
  const i = language === "en" ? 0 : 1;
  useEffect(() => {
    document.documentElement.lang = language === "fr" ? "fr-CA" : "en-CA";
  }, [language]);
  const promotions = [
    {
      href: "/services/commercial",
      image: "commercial",
      icon: Building2,
      title: local(
        "Commercial & business services",
        "Services aux entreprises"
      ),
      body: local(
        "Plan repairs across offices, rentals and multi-unit properties.",
        "Planifiez les travaux pour vos bureaux, logements et immeubles."
      ),
    },
    {
      href: "/services/recurring",
      image: "maintenance",
      icon: CalendarDays,
      title: local("Maintenance plans", "Plans d’entretien"),
      body: local(
        "Build a maintenance schedule for your property.",
        "Préparez un calendrier d’entretien pour votre immeuble."
      ),
    },
    {
      href: "/services/remote",
      image: "remote",
      icon: Video,
      title: local("Remote consultation", "Consultation à distance"),
      body: local(
        "Show us the issue before arranging a visit.",
        "Montrez-nous le problème avant de prévoir une visite."
      ),
    },
    {
      href: "/technician-application",
      image: "network",
      icon: HardHat,
      title: local("Become a technician", "Devenir technicien"),
      body: local(
        "Apply with your skills and service area.",
        "Présentez votre expertise et votre secteur."
      ),
    },
  ];
  return (
    <div className="fd-public" lang={language}>
      <PublicHeader />
      <main>
        <section className="fd-photo-hero">
          <picture>
            <source media="(max-width: 760px)" srcSet={scene("doors", "mobile")} />
            <img
              alt={sceneAlt("doors", language)}
              fetchPriority="high"
              width="1920"
              height="1080"
              src={scene("doors", "hero")}
            />
          </picture>
          <div className="fd-hero-inner">
            <div>
              <span className="fd-ribbon">
                {local(
                  "Canadian home & property services",
                  "Services résidentiels et immobiliers au Canada"
                )}
              </span>
              <h1>
                {local(
                  "Professional Home, Furniture & Property Maintenance Services",
                  "Services professionnels de réparation résidentielle, de meubles et d’entretien immobilier"
                )}
              </h1>
              <p>
                {local(
                  "From door repairs and furniture work to property care, send a request from anywhere in Canada. On-site visits are confirmed only where an approved local technician is available.",
                  "Des portes aux meubles et à l’entretien immobilier, envoyez une demande depuis partout au Canada. Les visites sont confirmées uniquement lorsqu’un technicien local approuvé est disponible."
                )}
              </p>
              <div className="fd-benefits">
                <span>
                  <ShieldCheck />
                  {local("Reliable service", "Service fiable")}
                </span>
                <span>
                  <CalendarDays />
                  {local("Flexible scheduling", "Horaire flexible")}
                </span>
                <span>
                  <Award />
                  {local("Quality workmanship", "Travail soigné")}
                </span>
              </div>
              <div className="fd-ctas">
                <a className="fd-hot" href={bookingUrl}>
                  {local("Request a Repair", "Demander une réparation")}{" "}
                  <ArrowRight />
                </a>
                <a className="fd-outline" href={bookingUrl + "?intent=quote"}>
                  <ClipboardList />
                  {local("Get a Quote", "Obtenir un devis")}
                </a>
              </div>
            </div>
          </div>
        </section>
        <nav className="fd-service-shortcuts fd-bound" aria-label={local("Service categories", "Catégories de services")}>
          <a className="fd-shortcut-all" href="/services"><LayoutGrid aria-hidden="true" />{local("All services", "Tous les services")}</a>
          {publicServices.map(service => (
            <a key={service.href} href={service.href}><service.icon aria-hidden="true" />{i ? service.fr : service.en}</a>
          ))}
        </nav>
        <section className="fd-home-catalog fd-bound">
          <div className="fd-section-intro">
            <small>{local("Our services", "Nos services")}</small>
            <h2>
              {local(
                "Complete Home & Property Services",
                "Des services complets pour la maison et l’immobilier"
              )}
            </h2>
            <p>
              {local(
                "Door, furniture, home and property services for households and businesses.",
                "Portes, meubles, réparations résidentielles et entretien immobilier pour les particuliers et les entreprises."
              )}
            </p>
          </div>
          <div className="fd-service-cards">
            {publicServices.map(s => (
              <a key={s.href} href={s.href}>
                <img
                  src={scene(s.image)}
                  alt={sceneAlt(s.image, language)}
                  width="960"
                  height="720"
                  loading="lazy"
                  decoding="async"
                />
                <div>
                  <s.icon aria-hidden="true" />
                  <span>
                    <b>{i ? s.fr : s.en}</b>
                    <small>{s.text[i]}</small>
                  </span>
                  <span className="fd-card-cta">
                    {local("Get service", "Demander ce service")} <ArrowRight aria-hidden="true" />
                  </span>
                </div>
              </a>
            ))}
          </div>
        </section>
        <section className="fd-trust-strip fd-bound" aria-label={local("Why choose FixMyDoor", "Pourquoi choisir FixMyDoor")}>
          <div>
            <ShieldCheck aria-hidden="true" />
            <span><b>{local("Approved local technicians", "Techniciens locaux approuvés")}</b><small>{local("Visits confirmed for active coverage areas", "Visites confirmées dans les secteurs actifs")}</small></span>
          </div>
          <div>
            <CalendarDays aria-hidden="true" />
            <span><b>{local("Flexible scheduling", "Horaire flexible")}</b><small>{local("Choose a time that works for you", "Choisissez un moment qui vous convient")}</small></span>
          </div>
          <div>
            <MapPin aria-hidden="true" />
            <span><b>{local("Canadian-based", "Entreprise canadienne")}</b><small>{local("Based in Montréal, Québec", "Établie à Montréal, au Québec")}</small></span>
          </div>
          <div>
            <Languages aria-hidden="true" />
            <span><b>{local("Bilingual support", "Soutien bilingue")}</b><small>{local("English and French", "En anglais et en français")}</small></span>
          </div>
          <div>
            <Building2 aria-hidden="true" />
            <span><b>{local("Homes & businesses", "Maisons et entreprises")}</b><small>{local("Residential and commercial services", "Services résidentiels et commerciaux")}</small></span>
          </div>
        </section>
        <div className="fd-promos fd-bound">
          {promotions.map(p => (
            <a href={p.href} key={p.href}>
              <img
                alt={sceneAlt(p.image, language)}
                src={scene(p.image)}
                width="960"
                height="720"
                loading="lazy"
                decoding="async"
              />
              <div>
                <p.icon />
                <h3>{p.title}</h3>
                <p>{p.body}</p>
                <ArrowRight />
              </div>
            </a>
          ))}
        </div>
        <section className="fd-process fd-bound">
          <h2>
            {local(
              "Your repair in four steps",
              "Votre réparation en quatre étapes"
            )}
          </h2>
          {[
            local("Request a service", "Demander un service"),
            local("Review your quote", "Examiner le devis"),
            local("Schedule the repair", "Planifier les travaux"),
            local("Job complete", "Travaux terminés"),
          ].map((s, n) => (
            <div key={s}>
              <span>{n + 1}</span>
              <b>{s}</b>
            </div>
          ))}
        </section>
        <section className="fd-coverage">
          <img
            alt={sceneAlt("montreal", language)}
            src={scene("montreal")}
            width="960"
            height="720"
            loading="lazy"
            decoding="async"
          />
          <div>
            <MapPin />
            <h2>{local("Our service areas", "Nos secteurs desservis")}</h2>
            <p>
              {local(
                "Requests are welcome across Canada. On-site availability depends on an approved technician serving your postal area.",
                "Les demandes sont acceptées partout au Canada. La disponibilité sur place dépend d’un technicien approuvé dans votre secteur postal."
              )}
            </p>
            <a href="/services/regions">
              {local("View service areas", "Voir les secteurs")} <ArrowRight />
            </a>
          </div>
        </section>
      </main>
      <PublicFooter />
    </div>
  );
}
