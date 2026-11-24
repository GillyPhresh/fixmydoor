import { useEffect } from "react";
import { ArrowRight, ChevronRight } from "lucide-react";
import { useDesignLanguage } from "@/components/language";
import NotFound from "./NotFound";
import "./service-divisions.css";

import { areas } from "@shared/service-divisions";

export default function ServiceDivisions({ slug }: { slug?: string }) {
  const { language, setLanguage, local } = useDesignLanguage();
  const n = language === "fr" ? 1 : 0;
  const item = areas.find(a => a.slug === slug);
  const label = local("Service directory", "Répertoire des services");
  useEffect(() => {
    const last = document.title;
    const lang = document.documentElement.lang;
    document.title = (item?.title[n] ?? label) + " | FixMyDoor Services";
    document.documentElement.lang = language;
    return () => {
      document.title = last;
      document.documentElement.lang = lang;
    };
  }, [item, label, n, language]);
  if (slug && !item) return <NotFound />;
  const other = item ? areas.filter(a => a !== item) : areas;
  return (
    <div className="divisions">
      <header>
        <a href="/">
          <img
            width="110"
            height="60"
            src="/img5150-transparent.png"
            alt="FixMyDoor Services"
          />
        </a>
        <nav>
          <a href="/services">{label}</a>
          <button onClick={() => setLanguage(n ? "en" : "fr")}>
            {n ? "English" : "Français"}
          </button>
        </nav>
      </header>
      <main>
        <section className="division-hero">
          <div>
            <p className="division-status">
              {item?.status[n] ?? "Montréal · Québec"}
            </p>
            <h1>
              {item?.title[n] ??
                local(
                  "Care for your home and property.",
                  "Pour votre maison et votre immeuble."
                )}
            </h1>
            <p>
              {item?.intro[n] ??
                local(
                  "Find a repair, discuss a property project or explore what FixMyDoor is developing next.",
                  "Demandez une réparation, discutez d’un projet immobilier ou découvrez les services en développement."
                )}
            </p>
            <a className="division-action" href={item?.href ?? "#directory"}>
              {item?.action[n] ??
                local("Explore services", "Explorer les services")}{" "}
              <ArrowRight size={18} />
            </a>
          </div>
          <img
            src={"/service-preview/" + (item?.photo ?? "richard") + ".webp"}
            alt=""
          />
        </section>
        {item && (
          <section className="division-detail">
            <h2>{local("What to consider", "Points à considérer")}</h2>
            <ul>
              {item.details.map(d => (
                <li key={d[0]}>{d[n]}</li>
              ))}
            </ul>
          </section>
        )}
        <section id="directory">
          <h2>{item ? local("Other services", "Autres services") : label}</h2>
          <div className="division-grid">
            {other.map(a => (
              <a key={a.slug} href={"/services/" + a.slug}>
                <small>{a.status[n]}</small>
                <h3>
                  {a.title[n]} <ChevronRight size={18} />
                </h3>
              </a>
            ))}
          </div>
        </section>
      </main>
      <footer>FixMyDoor Services · Montréal</footer>
    </div>
  );
}
