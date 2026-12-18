import { useRef, useState } from "react";
import {
  ArrowRight,
  Eye,
  EyeOff,
  Search,
  X,
  DoorOpen,
  Armchair,
  Hammer,
  Building2,
  Video,
  CalendarDays,
  MapPin,
  HardHat,
  Package,
  House,
} from "lucide-react";
import { areas } from "@shared/service-divisions";
import { useDesignLanguage } from "./language";

const icons: Record<string, typeof Search> = {
  "door-repair": DoorOpen,
  furniture: Armchair,
  "home-repairs": Hammer,
  "property-care": House,
  commercial: Building2,
  remote: Video,
  recurring: CalendarDays,
  parts: Package,
  technicians: HardHat,
  regions: MapPin,
};
const clean = (s: string) =>
  s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
export function ServiceFinder() {
  const { language, local: l } = useDesignLanguage();
  const [query, change] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const i = language === "fr" ? 1 : 0;
  const matches = areas.filter(a => {
    const text = clean([a.title, a.details, a.intro].flat(2).join(" "));
    return clean(query)
      .split(/\s+/)
      .every(word =>
        text.includes(word.length > 3 ? word.replace(/s$/, "") : word)
      );
  });
  return (
    <>
      <button
        type="button"
        className="ux-find"
        aria-label={l("Find a service", "Trouver un service")}
        onClick={() => {
          change("");
          dialog.current?.showModal();
          input.current?.focus();
        }}
      >
        <Search size={20} />
      </button>
      <dialog
        className="ux-finder"
        aria-labelledby="ux-search-title"
        ref={dialog}
        onClick={e => {
          if (e.target === dialog.current) dialog.current?.close();
        }}
      >
        <div>
          <div className="ux-search-top">
            <h2 id="ux-search-title">
              {l("Find a service", "Trouver un service")}
            </h2>
            <button
              type="button"
              aria-label={l("Close", "Fermer")}
              onClick={() => dialog.current?.close()}
            >
              <X size={22} />
            </button>
          </div>
          <label>
            <Search size={19} />
            <input
              ref={input}
              type="search"
              onKeyDown={e => {
                if (e.key === "Escape" && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  dialog.current?.close();
                }
              }}
              autoComplete="off"
              maxLength={90}
              aria-label={l("Search services", "Rechercher un service")}
              placeholder={l(
                "Try hinges, assembly or maintenance",
                "Charnières, montage, entretien…"
              )}
              value={query}
              onChange={e => change(e.target.value)}
            />
          </label>
          <div className="ux-matches" key={query}>
            {matches.map(a => {
              const Icon = icons[a.slug] || Hammer;
              return (
                <a
                  key={a.slug}
                  href={
                    ["regions", "technicians", "parts"].includes(a.slug)
                      ? a.href
                      : "/services/" + a.slug
                  }
                >
                  <span>
                    <Icon size={21} />
                  </span>
                  <strong>{a.title[i]}</strong>
                  <ArrowRight size={17} />
                </a>
              );
            })}
            {!matches.length && (
              <p role="status">
                {l(
                  "No match. Try a shorter description or ask our team.",
                  "Aucun résultat. Essayez un autre mot ou contactez notre équipe."
                )}
              </p>
            )}
          </div>
          <a href="/contact">
            {l(
              "Need help choosing? Contact us",
              "Besoin d’aide ? Contactez-nous"
            )}{" "}
            →
          </a>
        </div>
      </dialog>
    </>
  );
}

export function PasswordInput({
  fr = false,
  maxLength,
}: {
  fr?: boolean;
  maxLength?: number;
}) {
  const [visible, toggle] = useState(false);
  return (
    <span className="ux-password">
      <input
        type={visible ? "text" : "password"}
        name="password"
        autoComplete="current-password"
        required
        maxLength={maxLength}
      />
      <button
        type="button"
        aria-label={
          visible
            ? fr
              ? "Masquer le mot de passe"
              : "Hide password"
            : fr
              ? "Afficher le mot de passe"
              : "Show password"
        }
        onClick={() => toggle(v => !v)}
      >
        {visible ? <EyeOff size={19} /> : <Eye size={19} />}
      </button>
    </span>
  );
}
