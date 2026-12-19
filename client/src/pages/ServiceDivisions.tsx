import {ServiceGuide} from "./ServiceGuide";
import ServiceCard from "@/components/ServiceCard";
import { lazy, Suspense, useEffect, useState } from "react";
import { ArrowRight, Check, LayoutGrid, DoorOpen, Sofa, Hammer, House, Building2, Video, Plus } from "lucide-react";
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
    ["all", local("All services","Tous les services"),LayoutGrid],
    ["door-repair",local("Door services","Portes"),DoorOpen],
    ["furniture",local("Furniture","Meubles"),Sofa],
    ["home-repairs",local("Home repairs","Réparations"),Hammer],
    ["property-care",local("Property maintenance","Entretien"),House],
    ["commercial",local("Commercial","Commercial"),Building2],
    ["remote",local("Consultation","Consultation"),Video],
    ["more",local("More","Plus"),Plus]
  ] as const;
  const core = categories.slice(1,-1).map(([slug])=>String(slug));
  const visibleAreas = areas.filter(a=>category === "all" ? core.includes(a.slug) : category === "more" ? !core.includes(a.slug) : a.slug === category);
  const i = language === "fr" ? 1 : 0;
  const area = areas.find(a => a.slug === slug);
  const inlineBooking = area?.href.startsWith("/request-a-repair");
  const actionHref = inlineBooking ? "#service-request" : area?.href;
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
    <div lang={language} className={area ? "fd-public fd-detail" : "fd-public fd-catalog"}>
      <PublicHeader />
      <main>
        <section className="fd-photo-hero">
          <picture>
            <source media="(max-width: 760px)" srcSet={scene(heroScene, "mobile")} />
            <img
              src={!area || area.slug === "door-repair" ? "/brand-scenes/craft-uniform.svg" : scene(heroScene, "hero")}
              alt=""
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
              {area?.slug==="recurring"&&<a className="fd-hot" href="/portal?membership=1#portal-invoices">{local("Compare membership prices","Comparer les abonnements")}</a>}
              {area?.slug==="technicians" && <a style={{textDecoration:"underline"}} href="/technician-policy">{local("Technician code and payment policy","Code des techniciens et politique de paiement")}</a>}
              <div className="fd-ctas">
                <a className="fd-hot" href={actionHref ?? bookingUrl}>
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
        <div className="fd-bound fd-service-ui">
          {area && (
            <div className="fd-service-journey">
              <section className="fd-service-guide">
                <h2>{local("Before you start", "Avant de commencer")}</h2>
                <ul>{area.details.map(detail => (
                  <li key={detail[0]}><Check size={18} aria-hidden="true" />{detail[i]}</li>
                ))}</ul>
                {inlineBooking && <p>{local("Send your request here. Our team will review the details and contact you about availability and next steps.", "Envoyez votre demande ici. Notre équipe examinera les détails et vous contactera pour discuter des disponibilités et de la suite.")}</p>}
              </section>
              <section id="service-request" className="fd-service-start">
                <h2>{area.action[i]}</h2>
                {inlineBooking ? <Suspense fallback={<p role="status">{local("Loading request form…", "Chargement du formulaire…")}</p>}>
                  <Booking key={area.slug} bookingOnly selectedArea={area} />
                </Suspense> : <a className="fd-hot" href={area.href}>{area.action[i]} <ArrowRight /></a>}
              </section>
            </div>
          )}
          {!area && <section className="fd-directory">
            <h2>{local("Explore our services", "Explorer nos services")}</h2>
              <label className="fd-phone-filter">
                {local("Filter services", "Filtrer les services")}
                <select value={category} onChange={event => setCategory(event.target.value)}>
                  {categories.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </label>
              <div className="fd-filters">
                {categories.map(([value, label, Icon]) => (
                  <button
                    key={value}
                    aria-pressed={category === value}
                    onClick={() => setCategory(value)}
                  >
                    <Icon aria-hidden="true"/>{label}
                  </button>
                ))}
              </div>
            <div className="service-card-grid">
              {visibleAreas.map(a => (
                <ServiceCard key={a.slug} href={"/services/" + a.slug}
                  image={scene(images[a.slug])} alt={sceneAlt(images[a.slug], language)}
                  title={a.title[i]} description={a.status[i]} features={a.details.slice(0,3).map(v=>v[i])}
                  icon={categories.find(([key])=>key===a.slug)?.[2]}
                  art={core.includes(a.slug) && a.slug!=="remote" ? images[a.slug] : undefined}
                  action={local("View service", "Voir le service")} />
              ))}
            </div>
          </section>}
        </div>
        {!area&&<ServiceGuide/>}
      </main>
      <PublicFooter />
    </div>
  );
}
