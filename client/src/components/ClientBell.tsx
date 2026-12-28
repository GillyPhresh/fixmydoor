import { Bell, X } from "lucide-react";
import { useRef, useState } from "react";
import axios from "axios";
import "./client-bell.css";

export function ClientBell({
  token,
  fr = false,
  technician = false,
}: {
  token?: string;
  fr?: boolean;
  technician?: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [info, say] = useState(""),
    [busy, lock] = useState(false),
    [enabled, set] = useState(false),
    [key, save] = useState("");
  const t = (a: string, b: string) => (fr ? b : a);
  const url = token ? "/api/client-push/guest" : "/api/portal/push";
  async function action(mode: "enable" | "remove" | "check") {
    lock(true);
    say("");
    try {
      if (
        !(
          "Notification" in window &&
          "PushManager" in window &&
          "serviceWorker" in navigator
        )
      ) {
        say(
          t(
            "On iPhone, add this page to your Home Screen in Safari and open it there. Otherwise use a browser that supports notifications.",
            "Sur iPhone, ajoutez cette page à votre écran d’accueil depuis Safari, puis ouvrez-la. Sinon, utilisez un navigateur compatible."
          )
        );
        return;
      }
      if (
        mode === "enable" &&
        (await Notification.requestPermission()) !== "granted"
      ) {
        say(
          t(
            "Allow notifications in device settings.",
            "Autorisez les notifications dans les réglages."
          )
        );
        return;
      }
      if (mode === "check") {
        const { data } = await axios.get("/api/client-push/key");
        if (!data.publicKey) throw Error();
        save(data.publicKey);
      }
      await navigator.serviceWorker.register("/sw.js", {
        updateViaCache: "none",
      });
      const reg = await navigator.serviceWorker.ready;
      let sub = await reg.pushManager.getSubscription();
      if(mode==="check"&&Notification.permission!=="granted"){
        set(false);
        if(Notification.permission==="denied")say(t("Notifications are blocked in your device settings.","Les notifications sont bloquées dans les réglages de votre appareil."));
        return;
      }
      if (!sub && mode === "enable")
        sub = await reg.pushManager.subscribe({
          applicationServerKey: key,
          userVisibleOnly: true,
        });
      if (!sub) {
        set(false);
        return;
      }
      const { data } = await axios.post(url, {
        ...sub.toJSON(),
        token,
        action: mode,
      });
      set(!!data?.enabled);
      if (mode === "enable") {
        say(
          t(
            "Phone alerts enabled. Email updates continue separately.",
            "Notifications activées. Les courriels continuent séparément."
          )
        );
      }
    } catch {
      say(
        t(
          "Could not connect. Check permissions and reopen this panel.",
          "Connexion impossible. Vérifiez les autorisations et réessayez."
        )
      );
    } finally {
      lock(false);
    }
  }
  const label = t("Notifications", "Notifications");
  return (
    <span className="client-bell">
      <button
        type="button"
        aria-label={label}
        onClick={() => {
          dialog.current?.showModal();
          void action("check");
        }}
      >
        <Bell size={20} />
        {token && t("Phone alerts", "Notifications")}
      </button>
      <dialog ref={dialog} aria-label={label}>
        <button
          type="button"
          aria-label={t("Close", "Fermer")}
          onClick={() => dialog.current?.close()}
        >
          <X />
        </button>
        <h2>{label}</h2>
        {technician ? (
          <a href="#portal-work" onClick={() => dialog.current?.close()}>
            {t("Review assigned work", "Voir les missions")}
          </a>
        ) : null}
          <>
            <p>
              {technician ? t("Get job offers, schedule changes, support replies and visit reminders.","Recevez les offres, changements d’horaire, réponses et rappels de visite.") : token
                ? t(
                    "Get updates for this request on this device.",
                    "Recevez les mises à jour de cette demande sur cet appareil."
                  )
                : t(
                    "Get service updates, support replies, personal quotes and invoice alerts.",
                    "Recevez les mises à jour, les réponses du soutien et les avis de devis et de factures personnels."
                  )}
            </p>
            <button
              type="button"
              disabled={busy || !key}
              onClick={() => void action(enabled ? "remove" : "enable")}
            >
              {enabled
                ? t("Turn off phone alerts", "Désactiver les notifications")
                : t("Enable phone alerts", "Activer les notifications")}
            </button>
            <p>{t("Monday overview and daily alerts at 5 AM, plus a reminder two hours before each appointment. Times are local to the service address.","Aperçu du lundi et rappels quotidiens à 5 h, puis deux heures avant chaque rendez-vous, à l’heure du lieu de service.")}</p>
            <p role="status">{busy ? t("Connecting…", "Connexion…") : info}</p>
          </>
      </dialog>
    </span>
  );
}
