import { lazy, Suspense, useEffect, useState } from "react";
import { ArrowRight, Check } from "lucide-react";
import { areas } from "@shared/service-divisions";
import { useDesignLanguage } from "@/components/language";
import {
  PublicHeader,
  PublicFooter,
  bookingUrl,
  sceneAlt,
  scene,
} from "@/components/PublicChrome";
import NotFound from "./NotFound";

const Booking = lazy(() => import("./Home"));

const images: Record<string, string> = {
  "door-repair": "doors",
  furniture: "furniture",
  "home-repairs": "repairs",
  "property-care": "property",
  commercial: "commercial",
  remote: "remote",
  recurring: "maintenance",
  parts: "door-lever",
  technicians: "network",
  regions: "montreal",
};
export default function ServiceDivisions({ slug }: { slug?: string }) {
  const { language, local } = useDesignLanguage();
  const [category, setCategory] = useState("all");
  const categories = [
    ["all", local("All services", "Tous")],
    ["residential", local("Home repairs", "Résidentiel")],
    ["property", local("Property & business", "Immeubles et entreprises")],
    ["network", local("Network & coverage", "Réseau et secteurs")],
  ];
  const groups: Record<string, string[]> = {
    residential: [
      "door-repair",
      "furniture",
      "home-repairs",
      "parts",
      "remote",
    ],
    property: ["property-care", "commercial", "recurring"],
    network: ["technicians", "regions"],
  };
  const i = language === "fr" ? 1 : 0;
  const area = areas.find(a => a.slug === slug);
  const title =
    area?.title[i] ??
    local("FixMyDoor Services Directory", "Répertoire des services FixMyDoor");
  const heroScene = !area || area.slug === "door-repair" ? "doors" : images[area.slug];
  useEffect(() => {
    const prev = document.title;
    document.title = title + " | FixMyDoor Services";
    return () => {
      document.title = prev;
    };
  }, [title]);
  if (slug && !area) return <NotFound />;
  return (
    <div lang={language} className="fd-public">
      <PublicHeader />
      <main>
        <section className="fd-photo-hero">
          <picture>
            <source media="(max-width: 760px)" srcSet={scene(heroScene, "mobile")} />
            <img
              src={scene(heroScene, "hero")}
              alt={sceneAlt(heroScene, language)}
              width="1920"
              height="1080"
              fetchPriority="high"
            />
          </picture>
          <div className="fd-hero-inner">
            <div>
              <span className="fd-ribbon">
                {area?.status[i] ?? local("Our services", "Nos services")}
              </span>
              <h1>{title}</h1>
              <p>
                {area?.intro[i] ??
                  local(
                    "Request service anywhere in Canada. On-site appointments depend on approved, available technicians in your postal area.",
                    "Demandez un service partout au Canada. Les visites sur place dépendent de la disponibilité de techniciens approuvés dans votre secteur postal."
                  )}
              </p>
              <div className="fd-ctas">
                <a className="fd-hot" href={area?.href ?? bookingUrl}>
                  {area?.action[i] ??
                    local("Request a repair", "Demander une réparation")}{" "}
                  <ArrowRight />
                </a>
                <a
                  className="fd-outline"
                  href={area ? "/services" : "/services/remote"}
                >
                  {area
                    ? local("All services", "Tous les services")
                    : local("Remote consultation", "Consultation à distance")}
                </a>
              </div>
            </div>
          </div>
        </section>
        <div className="fd-bound">
          {area && (
            <section className="fd-service-detail">
              <h2>{local("Service details", "Détails du service")}</h2>
              <ul>
                {area.details.map(d => (
                  <li key={d[0]}>
                    <Check />
                    {d[i]}
                  </li>
                ))}
              </ul>
            </section>
          )}
          {area?.slug === "door-repair" && (
            <div className="fd-door-layout">
            <section className="fd-door-options">
              <h2>{local("Our door services", "Nos services de portes")}</h2>
              <div>
                {[
                  [
                    "door-repair",
                    "door-lever",
                    local("Door repair", "Réparation de portes"),
                  ],
                  [
                    "entry-door-installation",
                    "door-install",
                    local("Door installation", "Installation de portes"),
                  ],
                  [
                    "door-alignment",
                    "hinge",
                    local("Door alignment", "Réglage de portes"),
                  ],
                  [
                    "lock-rekeying",
                    "door-lever",
                    local("Locks & hardware", "Serrures et quincaillerie"),
                  ],
                ].map(([service, photo, label]) => (
                  <a key={service} href={bookingUrl + "?book=" + service}>
                    <img alt={sceneAlt(photo, language)} src={scene(photo)} width="960" height="720" loading="lazy" decoding="async" />
                    <b>{label} →</b>
                  </a>
                ))}
              </div>
            </section>
            <Suspense fallback={<a href={area.href}>{area.action[i]}</a>}>
              <Booking bookingOnly doorService />
            </Suspense>
            </div>
          )}
          <section className="fd-directory">
            <h2>
              {area
                ? local("Other services", "Autres services")
                : local("Explore our services", "Explorer nos services")}
            </h2>
            {!area && (
              <div className="fd-filters">
                {categories.map(([value, label]) => (
                  <button
                    key={value}
                    aria-pressed={category === value}
                    onClick={() => setCategory(value)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
            <div className="fd-directory-grid">
              {areas
                .filter(
                  a =>
                    a !== area &&
                    (area ||
                      category === "all" ||
                      groups[category]?.includes(a.slug))
                )
                .map(a => (
                  <a key={a.slug} href={"/services/" + a.slug}>
                    <img src={scene(images[a.slug])} alt={sceneAlt(images[a.slug], language)} width="960" height="720" loading="lazy" decoding="async" />
                    <div>
                      <small>{a.status[i]}</small>
                      <h3>{a.title[i]}</h3>
                      <p>{a.details[0][i]}</p>
                      <span>
                        {local("View service", "Voir le service")}{" "}
                        <ArrowRight size={16} />
                      </span>
                    </div>
                  </a>
                ))}
            </div>
          </section>
        </div>
      </main>
      <PublicFooter />
    </div>
  );
}
