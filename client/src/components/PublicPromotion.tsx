import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, X } from "lucide-react";
import { useDesignLanguage } from "@/components/language";
import "../pages/promotion.css";

type Promotion = { id: string; title: string; description?: string; image?: string; items?: string; bookingValue?: string; category: string; active: boolean; sortOrder: number };
export default function PublicPromotion() {
  const { local } = useDesignLanguage();
  const [ads, setAds] = useState<Promotion[]>([]);
  const [index, setIndex] = useState(0);
  const [dismissed, setDismissed] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/content", { signal: controller.signal }).then(r => r.ok ? r.json() : null).then(data => {
      if (!Array.isArray(data?.items)) return;
      const items: Promotion[] = data.items.filter((a: Promotion) => a.category === "advert" && a.active).sort((a: Promotion,b: Promotion) => a.sortOrder-b.sortOrder);
      setAds(items);
      const signature = items.map(a=>a.id).join(",");
      setDismissed(sessionStorage.getItem("fixmydoor-compact-promo") === signature);
    }).catch(()=>{});
    return ()=>controller.abort();
  }, []);
  if (!ads.length || dismissed) return null;
  const ad = ads[index] || ads[0];
  const next = (step: number) => setIndex(i=>(i+step+ads.length)%ads.length);
  const dismiss = () => {sessionStorage.setItem("fixmydoor-compact-promo",ads.map(a=>a.id).join(","));setDismissed(true);};
  const booking = "/request-a-repair?service="+encodeURIComponent(ad.bookingValue || "consultation");
  const documentUrl = ad.items && /\.(pdf|docx?|xlsx?)(?:[?#]|$)/i.test(ad.items) && /^https:\/\//i.test(ad.items) ? ad.items : undefined;
  return <>
    <aside className="fd-promo" aria-label={local("FixMyDoor promotion","Promotion FixMyDoor")}>
      <button type="button" className="fd-promo-image" onClick={()=>dialog.current?.showModal()} aria-label={local("Preview promotion","Aperçu de la promotion")}>
        {ad.image && (/\.(mp4|webm)(?:[?#]|$)/i.test(ad.image) ? <video src={ad.image} muted playsInline preload="metadata"/> : <img src={ad.image} alt="" decoding="async"/>)}
      </button>
      <div className="fd-promo-copy">
        <span className="fd-promo-label">{local("Sponsored","Commandité")}</span>
        <strong title={ad.title}>{ad.title}</strong>
        <div className="fd-promo-actions">
          <button type="button" onClick={()=>dialog.current?.showModal()}>{local("View offer","Voir l’offre")} <ArrowRight size={13}/></button>
          {ads.length>1 && <div className="fd-promo-pages">
            <button type="button" onClick={()=>next(-1)} aria-label={local("Previous promotion","Promotion précédente")}><ArrowLeft size={14}/></button>
            <span>{index+1}/{ads.length}</span>
            <button type="button" onClick={()=>next(1)} aria-label={local("Next promotion","Promotion suivante")}><ArrowRight size={14}/></button>
          </div>}
        </div>
      </div>
      <button type="button" className="fd-promo-close" onClick={dismiss} aria-label={local("Dismiss promotion","Fermer la promotion")}><X size={16}/></button>
    </aside>
    <dialog ref={dialog} className="fd-promo-dialog" onClick={e=>{if(e.target===e.currentTarget)dialog.current?.close();}}>
      <button className="fd-promo-dialog-close" onClick={()=>dialog.current?.close()} aria-label={local("Close","Fermer")}><X size={20}/></button>
      {ad.image && (/\.(mp4|webm)(?:[?#]|$)/i.test(ad.image) ? <video src={ad.image} controls playsInline/> : <img src={ad.image} alt=""/>)}
      <div><small>{local("Sponsored by FixMyDoor Services","Commandité par FixMyDoor Services")}</small><h2>{ad.title}</h2><p>{ad.description}</p>
        {documentUrl ? <a href={documentUrl} target="_blank" rel="noreferrer">{local("View details","Voir les détails")}</a> :
          <a href={booking}>{local("Request service","Demander le service")} <ArrowRight size={16}/></a>}
      </div>
    </dialog>
  </>;
}
