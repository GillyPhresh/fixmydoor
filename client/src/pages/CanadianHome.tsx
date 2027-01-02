import PublicPromotion from "@/components/PublicPromotion";
import ServiceCard from "@/components/ServiceCard";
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
  Clock, Leaf, CheckCircle2,
} from "lucide-react";
import {
  PublicHeader,
  PublicFooter,
  bookingUrl,
  sceneAlt,
  scene,
} from "@/components/PublicChrome";
import GoogleReviews from "@/components/GoogleReviews";
import { useDesignLanguage } from "@/components/language";

export const publicServices = [
  {
    image: "doors",
    icon: DoorOpen,
    en: "Door repair & installation",
    fr: "Réparation et installation de portes",
    text: [
      "Repair, install, replace and maintain doors.",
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
      "Assembly, repair, restoration & maintenance.",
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
      "General repairs and handyman services.",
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
    <div className="fd-public fd-front" lang={language}>
      <PublicHeader />
      <main>
        <section className="fd-photo-hero">
          <picture>
            <img alt="" src="/brand-scenes/craft-uniform.svg" fetchPriority="high" width="1903" height="826" />
          </picture>
          <a className="fd-region" href="/coverage"><MapPin/>{local("Serving all of Canada","Partout au Canada")}<ArrowRight/></a>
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
                  "Door, Furniture & Property Repairs You Can Trust",
                  "Réparation de portes, de meubles et de maisons"
                )}
              </h1>
              <p>
                {local(
                  "Professional repairs, installation and maintenance for homes, rentals and businesses across Canada.",
                  "Réparations, installation et entretien pour les maisons, logements et entreprises au Canada."
                )}
              </p>
              <div className="fd-benefits">
                <span>
                  <ShieldCheck />
                  {local("Qualified professionals", "Équipe qualifiée")}
                </span>
                <span>
                  <Clock />
                  {local("Flexible scheduling", "Horaire flexible")}
                </span>
                <span>
                  <Award />
                  {local("Quality workmanship", "Travail soigné")}
                </span>
                <span><Leaf />{local("Canadian service","Service canadien")}</span>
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
        <section className="fd-home-catalog fd-bound fd-service-ui">
          <div className="fd-section-intro">
            <small>{local("Our services", "Nos services")}</small>
            <h2>
              {local(
                "Complete Home & Property Solutions",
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
          <div className="service-card-grid">
            {publicServices.slice(0,5).map(s => (
              <ServiceCard icon={s.icon} art={s.image} key={s.href} href={s.href} image={scene(s.image)}
                alt={sceneAlt(s.image, language)} title={i ? s.fr : s.image === "doors" ? "Door Services" : s.en}
                description={s.text[i]} action={local("Get service", "Demander ce service")} />
            ))}
          </div>
        </section>
        <div className="fd-promos fd-bound">
          {promotions.map((p,index) => (
            <a href={p.href} key={p.href}>
              <img
                alt=""
                src={p.image==="network" ? "/brand-scenes/craft-uniform.svg" : scene(p.image)}
                width="960"
                height="720"
                loading="lazy"
                decoding="async"
              />
              <div>
                <p.icon />
                <h3>{p.title}</h3>
                <p>{p.body}</p>
                <span>{[local("Explore services","Découvrir"),local("View plans","Voir les plans"),local("Book a consultation","Consulter"),local("Apply now","Postuler")][index]} <ArrowRight /></span>
              </div>
            </a>
          ))}
        </div>
        <section className="fd-process fd-bound">
          <h2>
            {local(
              "Get Your Repair Done in 4 Simple Steps",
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
              {[<Hammer/>,<ClipboardList/>,<CalendarDays/>,<CheckCircle2/>][n]}
              <b>{s}</b><small>{[local("Tell us what you need.","Expliquez vos besoins."),local("Check the work and price.","Vérifiez les travaux et le coût."),local("Confirm a convenient time.","Confirmez une heure."),local("Review the finished work.","Vérifiez le résultat.")][n]}</small>
            </div>
          ))}
        </section>
        <section className="fd-coverage">
          <img
            alt=""
            src={scene("montreal")}
            width="960"
            height="720"
            loading="lazy"
            decoding="async"
          />
          <div>
            <MapPin />
            <h2>{local("Service Across Canada", "Partout au Canada")}</h2>
            <p>
              {local(
                "We serve all 10 provinces and 3 territories. Check your postal code for local appointments.",
                "Nous desservons les 10 provinces et les 3 territoires. Vérifiez les disponibilités avec votre code postal."
              )}
            </p>
            <a href="/coverage">
              {local("View service areas", "Voir les secteurs")} <ArrowRight />
            </a>
          </div>
          <a href="/coverage" className="country-link" aria-label={local("Check Canadian coverage","Vérifier la couverture au Canada")}><img alt="" width="310" height="186" src="/brand-scenes/canada.svg" loading="lazy"/></a>
        </section>
        <div className="fd-bound"><GoogleReviews includeLocal /></div>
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
            <span><b>{local("Canadian-based", "Entreprise canadienne")}</b><small>{local("Serving Canada coast to coast", "D’un océan à l’autre")}</small></span>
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
      </main>
      <PublicPromotion />
      <PublicFooter />
    </div>
  );
}
