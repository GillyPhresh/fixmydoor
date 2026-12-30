import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Maximize2, X } from "lucide-react";
import {
  PublicHeader,
  PublicFooter,
  bookingUrl,
} from "@/components/PublicChrome";
import { useDesignLanguage } from "@/components/language";
import feature from "./Images/real/wood-glass-front-door.jpg";
import entry from "./Images/real/modern-wood-main-entrance-door.jpg";
import storage from "./Images/real/grey-cabinet-installation.jpg";
import office from "./Images/real/office-furniture-suite.jpg";
import hardware from "./Images/real/commercial-door-closer.jpg";
import bedroom from "./Images/real/bed-frame-installation.jpg";
import glazing from "./Images/real/wood-office-glass-door.jpg";
import "./projects.css";

type Project = {
  src: string;
  title: string;
  description: string;
  group: string;
};
type Post = {
  category: string;
  active: boolean;
  image: string;
  title: string;
  description?: string;
  tag?: string;
};
export default function Projects() {
  const { language, local: t } = useDesignLanguage();
  const [posts, setPosts] = useState<Project[]>([]);
  const [filter, setFilter] = useState("");
  const [current, select] = useState<Project | null>(null);
  const viewer = useRef<HTMLDialogElement>(null);
  const heading = t("Project gallery", "Nos réalisations");
  useEffect(() => {
    const previous = document.title;
    document.title = heading + " | FixMyDoor Services";
    window.scrollTo({ top: 0, behavior: "instant" });
    return () => {
      document.title = previous;
    };
  }, [heading]);
  useEffect(() => {
    const ctrl = new AbortController();
    fetch("/api/content?category=projectGallery", { signal: ctrl.signal })
      .then(async r => (r.ok ? (await r.json()).items : []))
      .then((items: Post[]) => {
        if (!Array.isArray(items) || ctrl.signal.aborted) return;
        setPosts(
          items
            .filter(
              p =>
                p.active &&
                p.category === "projectGallery" &&
                p.title &&
                p.image
            )
            .map(p => ({
              src: p.image,
              title: p.title,
              description: p.description || "",
              group: "published",
            }))
        );
      })
      .catch(() => {});
    return () => ctrl.abort();
  }, []);
  const groups: Record<string, string> = {
    doors: t("Doors", "Portes"),
    furniture: t("Furniture", "Meubles"),
    business: t("Commercial", "Commercial"),
    published: t("Our work", "Nos projets"),
  };
  const samples: Project[] = [
    {
      src: entry,
      group: "doors",
      title: t("Front door installation", "Installation d’une porte d’entrée"),
      description: t(
        "A close look at the fit of the door, frame and threshold. For a similar project, include a photo of the entire opening.",
        "Pour un projet semblable, joignez une photo de toute l’ouverture afin de montrer le cadre et le seuil."
      ),
    },
    {
      src: storage,
      group: "furniture",
      title: t("Cabinet installation", "Installation d’armoires"),
      description: t(
        "Tell us how many units you have and whether the doors, drawers or handles need fitting.",
        "Précisez le nombre de caissons et les portes, tiroirs ou poignées à installer."
      ),
    },
    {
      src: office,
      group: "business",
      title: t("Office furniture setup", "Aménagement de bureau"),
      description: t(
        "Share the number of workstations, the floor plan and any building access restrictions.",
        "Indiquez le nombre de postes de travail, le plan et les contraintes d’accès à l’immeuble."
      ),
    },
    {
      src: hardware,
      group: "doors",
      title: t("Door closer adjustment", "Réglage de ferme-porte"),
      description: t(
        "Does the door slam or stop short of the latch? Include a photo of the closer and its mounting points.",
        "La porte claque ou reste entrouverte? Ajoutez une photo du ferme-porte et de ses fixations."
      ),
    },
    {
      src: bedroom,
      group: "furniture",
      title: t("Bed frame assembly", "Montage de lit"),
      description: t(
        "Include the bed size and a link to the assembly instructions if you have them.",
        "Indiquez la taille du lit et ajoutez un lien vers la notice de montage si vous l’avez."
      ),
    },
    {
      src: glazing,
      group: "business",
      title: t("Office entry doors", "Portes de bureau"),
      description: t(
        "Show the hinges and frame, and let us know when the space is available for work.",
        "Montrez les charnières et le cadre, puis précisez quand les lieux seront accessibles."
      ),
    },
  ];
  const featured = {
    src: feature,
    group: "doors",
    title: t("Wood and glass entry doors", "Portes d’entrée en bois et verre"),
    description: t(
      "Share the width and height of the opening and a photo of the existing frame so we can assess the fit.",
      "Indiquez la largeur et la hauteur de l’ouverture et joignez une photo du cadre existant pour évaluer les dimensions."
    ),
  };
  const all = [...posts, ...samples];
  const visible = filter ? all.filter(x => x.group === filter) : all;
  const slides =
    filter && filter !== "doors" ? visible : [featured, ...visible];
  const index = slides.findIndex(
    x => x.src === current?.src && x.title === current?.title
  );
  function step(n: number) {
    select(slides[(index + n + slides.length) % slides.length]);
  }
  function open(p: Project) {
    select(p);
    viewer.current?.showModal();
  }
  return (
    <div className="fd-public" lang={language}>
      <PublicHeader />
      <main className="pg fd-bound">
        <section className="pg-hero">
          <div>
            <span className="pg-kicker">
              {t("FixMyDoor • Canada", "FixMyDoor • Canada")}
            </span>
            <h1>{heading}</h1>
            <p>
              {t(
                "Find a project like yours. Open a photo to see what details to share when you request a repair or installation.",
                "Trouvez un projet semblable au vôtre. Ouvrez une photo pour voir les détails à fournir avec votre demande."
              )}
            </p>
            <a className="fd-hot" href={bookingUrl}>
              {t("Request a repair", "Demander une réparation")}{" "}
              <ArrowRight size={18} />
            </a>
          </div>
          <button
            className="pg-cover"
            onClick={() => {
              setFilter("");
              open(featured);
            }}
            aria-label={featured.title}
          >
            <img src={featured.src} alt={featured.title} fetchPriority="high" />
            <span>
              {t("Example", "Exemple")} · {featured.title}
              <Maximize2 size={18} />
            </span>
          </button>
        </section>
        <div
          className="pg-tools"
          role="group"
          aria-label={t("Filter projects", "Filtrer les projets")}
        >
          {[
            "",
            ...Object.keys(groups).filter(k => all.some(x => x.group === k)),
          ].map(k => (
            <button
              key={k}
              aria-pressed={filter === k}
              onClick={() => setFilter(k)}
            >
              {groups[k] || t("All", "Tout")}
            </button>
          ))}
        </div>
        <div className="pg-grid">
          {visible.map((p, i) => (
            <button
              className="pg-tile"
              key={p.src.slice(-32) + i}
              onClick={() => open(p)}
            >
              <img
                src={p.src}
                alt=""
                loading={i < 2 ? "eager" : "lazy"}
                decoding="async"
              />
              <span>
                <small>
                  {p.group === "published"
                    ? groups.published
                    : t("Example", "Exemple") + " · " + groups[p.group]}
                </small>
                <strong>
                  {p.title}
                  <Maximize2 size={17} />
                </strong>
              </span>
            </button>
          ))}
        </div>
        <aside>
          <strong>
            {t("Have a different project in mind?", "Un autre projet en tête?")}
          </strong>
          <a href={bookingUrl + "?intent=quote"}>
            {t("Request a quote", "Demander un devis")} →
          </a>
        </aside>
      </main>
      <dialog
        ref={viewer}
        className="pg-modal"
        aria-labelledby="pg-caption"
        onClose={() => select(null)}
        onKeyDown={e => {
          if (e.key === "ArrowRight") step(1);
          if (e.key === "ArrowLeft") step(-1);
        }}
      >
        <div className="pg-controls">
          <button
            aria-label={t("Previous photo", "Photo précédente")}
            onClick={() => step(-1)}
          >
            <ArrowLeft />
          </button>
          <span aria-live="polite">
            {index + 1} / {slides.length}
          </span>
          <button
            aria-label={t("Next photo", "Photo suivante")}
            onClick={() => step(1)}
          >
            <ArrowRight />
          </button>
          <button
            aria-label={t("Close", "Fermer")}
            onClick={() => viewer.current?.close()}
          >
            <X />
          </button>
        </div>
        {current && (
          <>
            <img src={current.src} alt={current.title} />
            <section>
              <small>
                {current.group === "published"
                  ? groups.published
                  : t("Service example", "Exemple de service")}
              </small>
              <h2 id="pg-caption">{current.title}</h2>
              <p>{current.description}</p>
              <a
                href={bookingUrl}
                className="fd-hot"
                onClick={() => viewer.current?.close()}
              >
                {t("Request a similar project", "Demander un projet similaire")}{" "}
                <ArrowRight size={18} />
              </a>
            </section>
          </>
        )}
      </dialog>
      <PublicFooter />
    </div>
  );
}
