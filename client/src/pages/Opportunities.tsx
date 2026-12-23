import {Choice} from "@/components/Choices";
import {provinces} from "../../../shared/regions";
import {Enquiry} from "./LeadReply";
import Outreach from "./Outreach";
import { useEffect, useState } from "react";
import { useDesignLanguage } from "@/components/language";
import "./commercial.css";
type Opportunity = {
  id: string;
  businessEmail?:string;businessPhone?:string;
  name: string;
  region: string;
  location: string;
  fit: string;
  signal: string;
  source: string;
  type: string;
  readiness:string;
};
type Result = {
  configured: boolean;
  opportunities: Opportunity[];
  total?: number;
};
export default function Opportunities() {
  const { local, language, setLanguage } = useDesignLanguage();
  const [query, setQuery] = useState(""),
    [result, setResult] = useState<Result | null>(null),
    [error, setError] = useState(0),
    [revision, refresh] = useState(0);
  useEffect(() => {
    const abort = new AbortController();
    setResult(null);
    setError(0);
    async function load() {
      try {
        const r = await fetch("/api/admin/opportunities?" + query, {
          signal: abort.signal,
        });
        if (!r.ok) {
          setError(r.status);
          return;
        }
        const data = await r.json();
        if (!abort.signal.aborted) {
          setError(0);
          setResult(data);
        }
      } catch {
        if (!abort.signal.aborted) setError(503);
      }
    }
    void load();
    const timer = setInterval(() => {
      if (!document.hidden) void load();
    }, 60000);
    return () => {
      abort.abort();
      clearInterval(timer);
    };
  }, [query, revision]);
  return (
    <main className="cm-shell" lang={language}>
      <header>
        <a href="/admin/coverage">{local("Regional coverage","Couverture régionale")}</a>
        <a href="/admin">← {local("Operations", "Opérations")}</a>
        <button onClick={() => setLanguage(language === "en" ? "fr" : "en")}>
          {local("Français", "English")}
        </button>
      </header>
      <Outreach fr={language==="fr"}/>
      <details><summary style={{fontWeight:700,cursor:"pointer",padding:"18px 0"}}>{local("Approved business directory","Répertoire commercial autorisé")}</summary>
      <form
        onSubmit={e => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          setQuery(
            new URLSearchParams(
              ["q", "region", "serviceFit"].map(k => [
                k,
                String(f.get(k) || ""),
              ])
            ).toString()
          );
          refresh(r => r + 1);
        }}
      >
        {[
          ["q", local("Search", "Rechercher")],
          ["region", local("Region", "Région")],
          ["serviceFit", local("Service", "Service")],
        ].map(([k, label]) => (
          <label key={k}>
            {label}
            <Choice name={k} allowOther={false} options={k==="region"?[...provinces]:k==="serviceFit"?["Door","Furniture","Handyman","Maintenance","Repair","Installation","Commercial","Porte","Meuble","Entretien"]:["Property","Commercial","Residential","Condo","Office","Rental","Hotel","Retail","Housing","Immeuble","Logement"]}/>
          </label>
        ))}
        <button>{local("Search opportunities", "Rechercher")}</button>
      </form>
      <section aria-live="polite">
        {error ? (
          <p>
            {error === 401 || error === 403 ? (
              <a href="/admin">
                {local("Sign in as staff", "Connexion du personnel")}
              </a>
            ) : (
              local(
                "The source is unavailable. Try again.",
                "La source est indisponible. Réessayez."
              )
            )}
          </p>
        ) : !result ? (
          <p>{local("Loading…", "Chargement…")}</p>
        ) : !result.configured ? (
          <p>
            {local(
              "An approved business opportunity source has yet to be connected.",
              "Une source approuvée doit encore être connectée."
            )}
          </p>
        ) : (
          <>
            <p>
              {result.total} {local("matches", "résultats")}
            </p>
            {result.opportunities.map(x => (
              <article key={x.id}>
                <h2>{x.name}</h2>
                <p>
                  {x.location} · {x.fit}
                </p>
                <p>{x.readiness==="LOCAL_CAPACITY" ? local("Local capacity verified · review bid requirements","Capacité locale vérifiée · examiner les exigences") : x.readiness==="EXPANSION" ? local("Regional coverage or recruitment needed","Couverture régionale ou recrutement nécessaire") : local("Service scope requires review","Périmètre du service à vérifier")}</p>
                <p>{x.signal}</p><p>{[x.businessPhone,x.businessEmail].filter(Boolean).join(" · ")}</p>
                <small>{x.source}</small><Enquiry fr={language==="fr"} name={x.name}/>
              </article>
            ))}
          </>
        )}
      </section>
      </details>
    </main>
  );
}
