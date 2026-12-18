import { useState } from "react";
import { ArrowRight, MessageCircle, Share2 } from "lucide-react";
import { areas } from "@shared/service-divisions";
import { guideTopic } from "@shared/service-guide";
import { useDesignLanguage } from "@/components/language";
import "./service-guide.css";

export function ShareArea({ path, fr }: { path: string; fr: boolean }) {
  const [fallback, show] = useState("");
  const [copied, setCopied] = useState(false);
  const url = location.origin + path + "?lang=" + (fr ? "fr" : "en");
  return (
    <div className="area-share">
      <button
        type="button"
        onClick={async () => {
          try {
            if (navigator.share)
              await navigator.share({ title: "FixMyDoor Services", url });
            else {
              await navigator.clipboard.writeText(url);
              setCopied(true);
            }
          } catch (e) {
            if ((e as Error).name !== "AbortError") show(url);
          }
        }}
      >
        <Share2 size={17} />
        {copied
          ? fr
            ? "Lien copié"
            : "Link copied"
          : fr
            ? "Partager cette page"
            : "Share this page"}
      </button>
      {fallback && (
        <input
          readOnly
          value={url}
          onFocus={e => e.target.select()}
          aria-label={fr ? "Lien" : "Link"}
        />
      )}
    </div>
  );
}

export function ServiceGuide() {
  const { language, local: l } = useDesignLanguage();
  const [topic, set] = useState("");
  const item = areas.find(a => a.slug === topic);
  const i = language === "fr" ? 1 : 0;
  const options: Record<string, [string, string]> = {
    account: [
      l(
        "Sign in to check bookings, invoices and payments.",
        "Connectez-vous pour consulter vos réservations, factures et paiements."
      ),
      "/portal/login",
    ],
    coverage: [
      l(
        "Check availability using your city and postal prefix.",
        "Vérifiez la disponibilité avec votre ville et votre préfixe postal."
      ),
      "/coverage",
    ],
    help: [
      l(
        "Send a private service report.",
        "Envoyez un rapport de service privé."
      ),
      "/service-report",
    ],
    unknown: [
      l(
        "Our team can help you choose the right service.",
        "Notre équipe peut vous aider à choisir le bon service."
      ),
      "/contact",
    ],
  };
  return (
    <section className="service-guide">
      <h2>
        <MessageCircle aria-hidden />
        {l("What do you need help with?", "Comment pouvons-nous vous aider ?")}
      </h2>
      <p>
        {l(
          "Describe the issue in a few words. Leave out personal details.",
          "Décrivez le problème en quelques mots, sans renseignements personnels."
        )}
      </p>
      <form
        onSubmit={e => {
          e.preventDefault();
          set(
            guideTopic(String(new FormData(e.currentTarget).get("question")))
          );
        }}
      >
        <input
          required
          pattern=".*\S.*"
          onChange={() => set("")}
          name="question"
          maxLength={220}
          autoComplete="off"
          aria-label={l("Service question", "Question sur le service")}
          placeholder={l(
            "My cabinet door won't close",
            "Ma porte d’armoire ne ferme plus"
          )}
        />
        <button>
          {l("Find help", "Trouver de l’aide")}
          <ArrowRight size={18} />
        </button>
      </form>
      <div role="status">
        {topic && (
          <article>
            {item ? (
              <>
                <strong>{item.title[i]}</strong>
                <p>{item.intro[i]}</p>
                <a href={"/services/" + item.slug}>{item.action[i]} →</a>
              </>
            ) : topic === "emergency" ? (
              l(
                "For immediate danger, contact local emergency services. This form is not monitored.",
                "En cas de danger immédiat, contactez les services d’urgence. Ce formulaire n’est pas surveillé."
              )
            ) : (
              <a href={options[topic][1]}>{options[topic][0]} →</a>
            )}
          </article>
        )}
      </div>
      <a href="/contact">{l("Talk to our team", "Contacter notre équipe")} →</a>
    </section>
  );
}
