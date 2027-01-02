import { useEffect, useRef, useState } from "react";
import { ArrowRight, Bell, Volume2, X } from "lucide-react";
import { useDesignLanguage } from "@/components/language";
import { toast } from "sonner";
import "../pages/promotion.css";

export type Promotion = { id: string; title: string; description?: string; image?: string; items?: string; bookingValue?: string; category?: string; active?: boolean; sortOrder?: number };
const videoMedia = (src?: string) => !!src && (src.startsWith("data:video/") || /\.(mp4|webm|ogg)(?:[?#]|$)/i.test(src));
const documentMedia = (src?: string) => !!src && /\.(pdf|docx?|xlsx?)(?:[?#]|$)/i.test(src) && /^(https?:\/\/|\/)/i.test(src);
function pushKeyBytes(value: string) {
  const padded = value + "=".repeat((4 - value.length % 4) % 4);
  return Uint8Array.from(atob(padded.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
}

function PromotionNotifications({ fr }: { fr: boolean }) {
  const t = (en: string, french: string) => fr ? french : en;
  const dialog = useRef<HTMLDialogElement>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [connected, setConnected] = useState(false);
  const supported = typeof window !== "undefined" && "Notification" in window && "PushManager" in window && "serviceWorker" in navigator;
  async function inspect() {
    dialog.current?.showModal();
    setMessage("");
    if (!supported) return;
    try {
      const reg = await navigator.serviceWorker.getRegistration("/");
      const sub = await reg?.pushManager.getSubscription();
      setConnected(Notification.permission === "granted" && !!sub);
    } catch { setConnected(false); }
  }
  async function enable() {
    if (!supported || busy) return;
    setBusy(true);
    setMessage("");
    try {
      const permission = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
      if (permission !== "granted") {
        setMessage(t("Notifications are blocked or were declined. You can change this in your browser settings.", "Les notifications sont bloquées ou refusées. Vous pouvez modifier ce choix dans les réglages du navigateur."));
        return;
      }
      const response = await fetch("/api/push/public-key");
      if (!response.ok) throw Error();
      const { publicKey } = await response.json();
      if (!publicKey) throw Error();
      const reg = await navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" });
      await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription() || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: pushKeyBytes(publicKey) });
      const saved = await fetch("/api/push/subscribe", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...sub.toJSON(), audience: "visitor" }) });
      if (!saved.ok) throw Error();
      setConnected(true);
      setMessage(t("Notifications are enabled on this device.", "Les notifications sont activées sur cet appareil."));
    } catch {
      setMessage(t("Notifications could not be connected. Please try again later.", "Impossible d’activer les notifications. Réessayez plus tard."));
    } finally { setBusy(false); }
  }
  return <>
    <button type="button" className="fd-promo-bell" onClick={() => void inspect()} aria-label={t("Notification settings", "Réglages des notifications")}>
      <Bell size={17} className="fixmydoor-ad-bell" aria-hidden="true" />
    </button>
    <dialog ref={dialog} className="fd-promo-notifications" aria-labelledby="fd-promo-notifications-title">
      <button type="button" className="fd-promo-dialog-close" onClick={() => dialog.current?.close()} aria-label={t("Close", "Fermer")}><X size={19}/></button>
      <span className="fd-promo-notifications-icon"><Bell size={24}/></span>
      <h2 id="fd-promo-notifications-title">{t("FixMyDoor notifications", "Notifications FixMyDoor")}</h2>
      <p>{t("Choose whether to receive service updates and offers on this device.", "Choisissez de recevoir les mises à jour et les offres sur cet appareil.")}</p>
      {!supported && <p>{t("This browser does not support push notifications. On iPhone, open the installed Home Screen app in a supported browser.", "Ce navigateur ne prend pas en charge les notifications push. Sur iPhone, ouvrez l’application ajoutée à l’écran d’accueil.")}</p>}
      {supported && <button type="button" className="fd-promo-primary" disabled={busy} onClick={() => void enable()}>
        {busy ? t("Connecting…", "Connexion…") : connected ? t("Refresh notification connection", "Actualiser la connexion") : t("Enable notifications", "Activer les notifications")}
      </button>}
      <p role="status">{message}</p>
    </dialog>
  </>;
}

export default function PublicPromotion({ adverts }: { adverts?: Promotion[] }) {
  const { local, language } = useDesignLanguage();
  const [remoteAds, setRemoteAds] = useState<Promotion[]>([]);
  const [index, setIndex] = useState(0);
  const [dismissed, setDismissed] = useState(false);
  const [playing, setPlaying] = useState(true);
  const [expanded, setExpanded] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const preview = useRef<HTMLVideoElement>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const ads = adverts || remoteAds;
  const signature = ads.map(a => a.id).join(",");
  useEffect(() => {
    if (adverts) return;
    const controller = new AbortController();
    const loadAds = () => fetch("/api/content", { signal: controller.signal }).then(r => r.ok ? r.json() : null).then(data => {
      if (!Array.isArray(data?.items)) return;
      setRemoteAds(data.items.filter((a: Promotion) => a.category === "advert" && a.active).sort((a: Promotion,b: Promotion)=>(a.sortOrder || 0)-(b.sortOrder || 0)));
    }).catch(()=>{});
    void loadAds();
    const events = new EventSource("/api/site-events");
    const onSiteUpdate = (event: Event) => {
      try {
        const payload = JSON.parse((event as MessageEvent).data) as { type?: string; title?: string; message?: string; frTitle?: string; frMessage?: string; url?: string };
        if (payload.type !== "advert") return;
        void loadAds();
        const french = language === "fr";
        toast.message(french ? payload.frTitle || payload.title || "Nouvelle offre FixMyDoor" : payload.title || "A new FixMyDoor offer is live", {
          description: french ? payload.frMessage || payload.message : payload.message,
          action: {
            label: french ? "Voir l’offre" : "View offer",
            onClick: () => window.location.assign(payload.url || "/#fixmydoor-promotion"),
          },
        });
      } catch {
        // Ignore malformed server events and keep the live advert visible.
      }
    };
    events.addEventListener("site-update", onSiteUpdate);
    return () => {
      controller.abort();
      events.removeEventListener("site-update", onSiteUpdate);
      events.close();
    };
  }, [adverts, language]);
  useEffect(() => {
    if (signature) setDismissed(sessionStorage.getItem("fixmydoor-compact-promo") === signature);
  }, [signature]);
  useEffect(() => {
    if (ads.length < 2) return;
    const timer = window.setInterval(() => setIndex(i => (i + 1) % ads.length), 7000);
    return () => window.clearInterval(timer);
  }, [signature]);
  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    setPlaying(!media.matches);
    const change = () => setPlaying(!media.matches);
    media.addEventListener("change", change);
    return () => media.removeEventListener("change", change);
  }, []);
  useEffect(() => {
    const video = preview.current;
    if (!video) return;
    const update = () => {
      if (playing && !expanded && document.visibilityState === "visible") {
        video.muted = true;
        video.playsInline = true;
        void video.play().catch(() => {});
      } else video.pause();
    };
    update();
    video.addEventListener("canplay", update);
    document.addEventListener("visibilitychange", update);
    return () => {
      video.removeEventListener("canplay", update);
      document.removeEventListener("visibilitychange", update);
    };
  }, [playing, expanded, index, signature, dismissed, ads[index]?.image]);
  if (!ads.length || dismissed) return null;
  const ad = ads[index] || ads[0];
  const video = videoMedia(ad.image);
  const dismiss = () => { sessionStorage.setItem("fixmydoor-compact-promo",signature); setDismissed(true); };
  const open = (button: HTMLButtonElement) => { trigger.current = button; setExpanded(true); dialog.current?.showModal(); };
  const booking = "/request-a-repair?service="+encodeURIComponent(ad.bookingValue || "consultation");
  const documentUrl = documentMedia(ad.items) ? ad.items : undefined;
  return <>
    <aside id="fixmydoor-promotion" className="fd-promo" aria-label={local("FixMyDoor promotion","Promotion FixMyDoor")}>
      <div className="fd-promo-heading">
        <span className="fd-promo-label"><span className="fd-promo-dot" />{local("Sponsored","Commandité")}</span>
        <div className="fd-promo-tools">
          <PromotionNotifications fr={language === "fr"}/>
          <button type="button" className="fd-promo-close" onClick={dismiss} aria-label={local("Dismiss promotion","Fermer la promotion")}><X size={16}/></button>
        </div>
      </div>
      <button type="button" className="fd-promo-media" onClick={e=>open(e.currentTarget)} aria-label={local("View promotion details","Voir les détails de la promotion")}>
        {video ? <video key={ad.image} ref={preview} src={ad.image} muted playsInline loop autoPlay={playing} preload="auto" /> :
          ad.image && <img src={ad.image} alt="" decoding="async"/>}
      </button>
      <div className="fd-promo-copy">
        <strong title={ad.title}>{ad.title}</strong>
        {ad.description && <p className="fd-promo-description">{ad.description}</p>}
        <div className="fd-promo-actions">
          <button type="button" onClick={e=>open(e.currentTarget)}>{local("View offer","Voir l’offre")} <ArrowRight size={13}/></button>
          {ads.length>1 && <span className="fd-promo-pages" aria-label={local("Promotion number","Promotion numéro")}>{index+1}/{ads.length}</span>}
        </div>
      </div>
    </aside>
    <dialog ref={dialog} className="fd-promo-dialog" aria-labelledby="fd-promo-title" onClose={()=>{setExpanded(false);trigger.current?.focus();}}
      onClick={e=>{if(e.target===e.currentTarget)dialog.current?.close();}}>
      <div className="fd-promo-dialog-header"><div><small>{local("FixMyDoor Services · Sponsored","Services FixMyDoor · Commandité")}</small><h2 id="fd-promo-title">{ad.title}</h2></div>
        <button type="button" className="fd-promo-dialog-close" onClick={()=>dialog.current?.close()} aria-label={local("Close","Fermer")}><X size={20}/></button>
      </div>
      {ad.image && <div className="fd-promo-dialog-media">
        {video ? expanded && <video key={ad.image} src={ad.image} controls autoPlay={playing} muted playsInline loop preload="auto"/> : <img src={ad.image} alt=""/>}
      </div>}
      <div className="fd-promo-dialog-body"><p>{ad.description}</p>
        {documentUrl ? <a href={documentUrl} target="_blank" rel="noreferrer" className="fd-promo-primary">{local("View details","Voir les détails")} <ArrowRight size={17}/></a> :
          <a href={booking} className="fd-promo-primary">{local("Request service","Demander le service")} <ArrowRight size={17}/></a>}
        {video && <small><Volume2 size={15}/>{local("Use the video controls to turn on sound.","Utilisez les commandes vidéo pour activer le son.")}</small>}
      </div>
    </dialog>
  </>;
}
