import { useEffect, useState } from "react";
import axios from "axios";
import { BadgeDollarSign, RefreshCw } from "lucide-react";
import { localizedScope, rateName } from "@shared/service-prices";
import { useDesignLanguage } from "@/components/language";
import type { Rate } from "./ServiceDesk";

export default function ServicePrices() {
  const { language, local: t } = useDesignLanguage();
  const fr = language === "fr";
  const [prices, setPrices] = useState<Rate[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    axios.get("/api/service-prices", { signal: controller.signal, timeout: 12000 })
      .then(({ data }) => {
        if (!controller.signal.aborted) {
          setPrices(Array.isArray(data.prices) ? data.prices : []);
          setFailed(false);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [revision]);

  const cad = (cents: number) => new Intl.NumberFormat(fr ? "fr-CA" : "en-CA", {
    style: "currency", currency: "CAD",
  }).format(cents / 100);

  return <main className="mx-auto w-full max-w-6xl p-4 pb-24 sm:p-6 lg:p-8">
    <header className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-orange-200 bg-gradient-to-br from-orange-50 to-white p-4 sm:p-6">
      <div className="flex min-w-0 items-start gap-3">
        <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-orange-100 text-orange-800"><BadgeDollarSign size={23} /></span>
        <div>
          <p className="text-xs font-bold uppercase tracking-[.14em] text-orange-800">{t("CEO & CTO", "PDG et CTO")}</p>
          <h1 className="mt-1 text-2xl font-extrabold tracking-tight sm:text-3xl">{t("Service prices", "Tarifs des services")}</h1>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{t("Current published service rates and what each price includes.", "Tarifs publiés et détails de ce que comprend chaque prix.")}</p>
        </div>
      </div>
      <button type="button" onClick={() => { setPrices(null); setFailed(false); setRevision(x => x + 1); }} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-orange-300 bg-white px-4 text-sm font-bold text-orange-950 hover:bg-orange-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-700">
        <RefreshCw size={16} /> {t("Refresh prices", "Actualiser les tarifs")}
      </button>
    </header>

    <section aria-label={t("Published service price list", "Liste des tarifs publiés")}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-bold">{t("Published rates", "Tarifs publiés")}</h2>
        {prices && <span className="rounded-full bg-orange-100 px-3 py-1 text-sm font-semibold text-orange-950">{prices.length} {t("services · CAD", "services · CAD")}</span>}
      </div>
      {failed ? <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm">{t("Prices could not be loaded. Refresh to try again.", "Impossible de charger les tarifs. Actualisez pour réessayer.")}</div>
        : prices === null ? <p role="status" className="rounded-xl border bg-white p-4 text-sm">{t("Loading current prices…", "Chargement des tarifs actuels…")}</p>
        : prices.length === 0 ? <p role="status" className="rounded-xl border bg-white p-4 text-sm">{t("No services are currently published.", "Aucun service n’est actuellement publié.")}</p>
        : <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {prices.map(rate => <article key={rate.code} className="flex min-h-40 flex-col rounded-2xl border border-orange-200 bg-white p-4 shadow-sm sm:p-5">
            <div className="flex items-start justify-between gap-3">
              <h3 className="min-w-0 text-base font-bold leading-snug">{rateName(rate.code, fr)}</h3>
              <strong className="shrink-0 text-lg font-extrabold text-orange-800">{cad(rate.cents)}</strong>
            </div>
            <p className="mt-3 flex-1 text-sm leading-relaxed text-slate-700">{localizedScope(rate.scope, fr)}</p>
            <span className="mt-4 w-fit rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-800">{t("Published", "Publié")}</span>
          </article>)}
        </div>}
      <p className="mt-4 rounded-xl bg-amber-50 p-3 text-xs leading-relaxed text-amber-950">{t("These are the current published catalogue rates in CAD. Parts, materials, taxes, and separately approved extra work are not included unless the service scope says otherwise.", "Voici les tarifs publiés actuels du catalogue en CAD. Les pièces, matériaux, taxes et travaux supplémentaires approuvés séparément ne sont pas inclus, sauf indication contraire dans le détail du service.")}</p>
    </section>
  </main>;
}
