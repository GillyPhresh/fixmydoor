import { useEffect, useRef, useState } from "react";
import axios from "axios";
import {
  Camera,
  KeyRound,
  MessagesSquare,
  RefreshCw,
  X,
  UserRound,
} from "lucide-react";
import "./account.css";

type Thread = {
  id: string;
  name: string;
  email: string;
  kind: string;
  unread: number;
};
type Message = {
  id: number;
  body: string;
  createdAt: string;
  staff: boolean;
  readAt: string | null;
};
export default function AccountTools({
  staff = false,
  fr = false,
}: {
  staff?: boolean;
  fr?: boolean;
}) {
  const base = staff ? "/api/admin" : "/api/portal";
  const tr = (en: string, french: string) => (fr ? french : en);
  const dialog = useRef<HTMLDialogElement>(null);
  const [image, setImage] = useState(""),
    [busy, lock] = useState(false),
    [notice, say] = useState("");
  const [view, setView] = useState("profile"),
    [threads, list] = useState<Thread[]>([]),
    [thread, select] = useState<Thread>(),
    [messages, show] = useState<Message[]>([]),
    [more, older] = useState(false);
  const [draft, write] = useState("");
  const token = useRef("");
  const failed = tr(
    "Could not complete this action. Please retry.",
    "Échec de l’action. Veuillez réessayer."
  );
  const profile = tr("My account", "Mon compte"),
    mail = tr("Messages", "Messages");
  useEffect(() => {
    axios
      .get(base + "/photo")
      .then(r => setImage(r.data.image || ""))
      .catch(() => say(failed));
  }, [base]);
  const [unread,count]=useState(0);
  useEffect(()=>{
    const update=()=>{if(!document.hidden)axios.get(base+"/inbox/unread",{timeout:8000}).then(r=>count(r.data.unread)).catch(()=>{})};
    update();
    const timer=setInterval(update,60000);
    window.addEventListener("focus",update);
    return ()=>{clearInterval(timer);window.removeEventListener("focus",update)};
  },[base]);
  async function run(action: () => Promise<void>) {
    if (busy) return;
    lock(true);
    say("");
    try {
      await action();
    } catch (e: any) {
      say(
        e.response?.status === 429
          ? tr(
              "Please wait before trying again.",
              "Veuillez patienter avant de réessayer."
            )
          : e.response?.status === 401
            ? tr(
                "Check your password or sign in again.",
                "Vérifiez le mot de passe ou reconnectez-vous."
              )
            : e.response?.status === 415
              ? tr(
                  "Choose a valid JPEG, PNG or WebP.",
                  "Choisissez une image JPEG, PNG ou WebP."
                )
              : failed
      );
    } finally {
      lock(false);
    }
  }
  const initialThread=useRef("");
  const handledInbox=useRef(false);
  useEffect(()=>{
    const target=new URLSearchParams(window.location.search).get("inbox");
    if(!handledInbox.current && target && /^[a-zA-Z0-9_-]{1,64}$/.test(target)){
      handledInbox.current=true;
      initialThread.current=staff?target:"";
      change("mail");
    }
  },[]);
  async function load(target?: Thread, before?: number) {
    const { data } = await axios.get(base + "/inbox", {
      params: { account: target?.id, before },
      timeout: 12000,
    });
    if (data.threads) {
      list(data.threads);
      const requested=initialThread.current;
      initialThread.current="";
      const match=data.threads.find((item:Thread)=>item.id===requested);
      if(match){select(match);await load(match);}
      return;
    }
    const rows: Message[] = data.messages;
    show(prev => (before ? [...rows, ...prev] : rows));
    older(data.more);
    const ids = rows.filter(m => !m.readAt && m.staff !== staff).map(m => m.id);
    if (ids.length)
      await axios.post(base + "/inbox/read", { account: target?.id, ids });
    count(n=>Math.max(0,n-ids.length));
  }
  function change(next: string, target?: Thread) {
    if (busy) return;
    if (
      draft &&
      !window.confirm(tr("Discard your draft?", "Effacer le brouillon ?"))
    )
      return;
    write("");
    token.current = "";
    say("");
    select(target);
    show([]);
    older(false);
    setView(next);
    if (!dialog.current?.open) dialog.current?.showModal();
    if (next === "mail") void run(() => load(target));
  }
  useEffect(()=>{
    const open=()=>{if(!dialog.current?.open)change("mail")};
    window.addEventListener("openInbox",open);
    return ()=>window.removeEventListener("openInbox",open);
  });
  return (
    <div className="fmd-account">
      <button
        type="button"
        aria-label={profile}
        title={profile}
        onClick={() => change("profile")}
      >
        {image ? <img src={image} alt="" /> : <UserRound size={20} />}
      </button>
      <button
        type="button"
        aria-label={mail}
        title={mail}
        onClick={() => change("mail")}
      >
        <MessagesSquare size={20} />
        {unread>0&&<span className="acct-badge" role="status">{unread>99?"99+":unread}</span>}
      </button>
      <dialog
        ref={dialog}
        onClose={() => {dialog.current?.querySelector("form")?.reset();setView("profile");}}
        aria-label={profile}
        onCancel={e => {
          if (busy) e.preventDefault();
        }}
      >
        <div className="acct-sheet">
          <div className="acct-top">
            <strong>{view === "mail" ? mail : profile}</strong>
            <button
              type="button"
              aria-label={tr("Close", "Fermer")}
              disabled={busy}
              onClick={() => dialog.current?.close()}
            >
              <X />
            </button>
          </div>
          <div className="acct-tabs">
            {[
              ["profile", tr("Profile", "Profil")],
              ["security", tr("Password", "Mot de passe")],
              ["mail", mail],
            ].map(([key, label]) => (
              <button
                type="button"
                disabled={busy}
                key={key}
                aria-pressed={key === view}
                onClick={() => change(key)}
              >
                {label}
              </button>
            ))}
          </div>
          {view === "profile" && (
            <>
              <div className="acct-portrait">
                {image ? <img alt="" src={image} /> : <Camera size={34} />}
              </div>
              <strong>
                {tr("Private profile photo", "Photo de profil privée")}
              </strong>
              <small>
                {tr(
                  "Only visible in your account. JPEG, PNG or WebP up to 5 MB.",
                  "Visible uniquement dans votre compte. JPEG, PNG ou WebP de 5 Mo maximum."
                )}
              </small>
              <input
                aria-label={tr("Upload photo", "Téléverser une photo")}
                type="file"
                accept="image/jpeg,image/webp,image/png"
                disabled={busy}
                onChange={e => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (!file) return;
                  if (file.size > 5_000_000)
                    return say(
                      tr("Maximum size is 5 MB.", "Taille maximale de 5 Mo.")
                    );
                  void run(async () => {
                    const input = await new Promise<string>(
                      (resolve, reject) => {
                        const reader = new FileReader();
                        reader.onload = () =>
                          resolve(String(reader.result).split(",")[1]);
                        reader.onerror = reject;
                        reader.readAsDataURL(file);
                      }
                    );
                    setImage(
                      (await axios.put(base + "/photo", { image: input })).data
                        .image
                    );
                    say(tr("Photo saved.", "Photo enregistrée."));
                  });
                }}
              />
              {image && (
                <button
                  disabled={busy}
                  onClick={() =>
                    run(async () => {
                      await axios.delete(base + "/photo");
                      setImage("");
                    })
                  }
                >
                  {tr("Remove photo", "Supprimer la photo")}
                </button>
              )}
            </>
          )}
          {view === "security" && (
            <form
              onSubmit={e => {
                e.preventDefault();
                const form = e.currentTarget;
                const values = new FormData(form);
                const currentPassword = String(values.get("current")),
                  newPassword = String(values.get("new"));
                if (
                  newPassword !== values.get("confirm") ||
                  newPassword === currentPassword ||
                  new TextEncoder().encode(newPassword).length > 72 ||
                  !/[a-z]/.test(newPassword) ||
                  !/[A-Z]/.test(newPassword) ||
                  !/[0-9]/.test(newPassword) ||
                  !/^[\s\S]*[^A-Za-z0-9]/.test(newPassword)
                )
                  return say(
                    tr(
                      "Use a different password that meets the rules and matches both entries.",
                      "Utilisez un nouveau mot de passe conforme et confirmez-le."
                    )
                  );
                void run(async () => {
                  await axios.post(
                    (staff ? "/api/auth" : base) + "/change-password",
                    { currentPassword, newPassword }
                  );
                  form.reset();
                  say(
                    tr(
                      "Password changed. Other sessions are signed out.",
                      "Mot de passe modifié. Les autres sessions sont déconnectées."
                    )
                  );
                });
              }}
            >
              <small>
                {tr(
                  "Use 12 or more characters with uppercase, lowercase, a number and a symbol. Maximum 72 bytes.",
                  "Au moins 12 caractères avec majuscule, minuscule, chiffre et symbole. Maximum de 72 octets."
                )}
              </small>
              {[
                tr("Current password", "Mot de passe actuel"),
                tr("New password", "Nouveau mot de passe"),
                tr("Confirm new password", "Confirmer le mot de passe"),
              ].map((label, i) => (
                <label key={label}>
                  {label}
                  <input
                    type="password"
                    required
                    minLength={i ? 12 : 1}
                    maxLength={i ? 72 : 100}
                    autoComplete={i ? "new-password" : "current-password"}
                    name={["current", "new", "confirm"][i]}
                  />
                </label>
              ))}
              <button className="acct-primary" disabled={busy}>
                <KeyRound size={17} />
                {tr("Change password", "Changer le mot de passe")}
              </button>
            </form>
          )}
          {view === "mail" && (
            <>
              <div className="acct-top">
                <strong>
                  {staff
                    ? thread?.name || "Support inbox"
                    : tr("FixMyDoor support", "Soutien FixMyDoor")}
                </strong>
                <button
                  aria-label={tr("Refresh", "Actualiser")}
                  disabled={busy}
                  onClick={() => run(() => load(thread))}
                >
                  <RefreshCw size={17} />
                </button>
              </div>
              {staff && !thread ? (
                <>
                  {!threads.length && !busy && !notice && (
                    <p>No conversations yet.</p>
                  )}
                  {threads.map(t => (
                    <button
                      className="acct-thread"
                      key={t.id}
                      disabled={busy}
                      onClick={() => change("mail", t)}
                    >
                      <b>
                        {t.name} {t.unread > 0 && " · " + t.unread + " unread"}
                      </b>
                      <small>
                        {t.kind} · {t.email}
                      </small>
                    </button>
                  ))}
                </>
              ) : (
                <>
                  {thread && <small>{thread.email}</small>}
                  {more && (
                    <button
                      disabled={busy}
                      onClick={() => run(() => load(thread, messages[0]?.id))}
                    >
                      {tr("Earlier messages", "Messages précédents")}
                    </button>
                  )}
                  {!messages.length && !busy && !notice && (
                    <p>
                      {tr(
                        "Start a conversation about a request or booking.",
                        "Posez une question sur votre demande ou réservation."
                      )}
                    </p>
                  )}
                  {messages.map(m => (
                    <div
                      className="acct-message"
                      key={m.id}
                      data-mine={m.staff === staff}
                    >
                      <small>
                        {m.staff
                          ? "FixMyDoor"
                          : thread?.name || tr("You", "Vous")}{" "}
                        ·{" "}
                        {new Date(m.createdAt).toLocaleString(
                          fr ? "fr-CA" : "en-CA"
                        )}
                      </small>
                      {m.body}
                    </div>
                  ))}
                  <form
                    onSubmit={e => {
                      e.preventDefault();
                      if (!draft.trim()) return;
                      void run(async () => {
                        token.current ||= crypto.randomUUID();
                        await axios.post(
                          base + "/inbox",
                          {
                            body: draft,
                            account: thread?.id,
                            token: token.current,
                          },
                          { timeout: 15000 }
                        );
                        token.current = "";
                        write("");
                        await load(thread);
                      });
                    }}
                  >
                    <label>
                      {tr("Message", "Message")}
                      <textarea
                        rows={3}
                        maxLength={1500}
                        required
                        disabled={busy}
                        value={draft}
                        onChange={e => {
                          write(e.target.value);
                          token.current = "";
                        }}
                      />
                    </label>
                    <small>
                      {tr(
                        "Keep passwords, payment and ID details private.",
                        "Ne partagez pas vos mots de passe, données de paiement ou pièces d’identité."
                      )}
                    </small>
                    <button
                      className="acct-primary"
                      disabled={busy || !draft.trim()}
                    >
                      {tr("Send message", "Envoyer le message")}
                    </button>
                  </form>
                </>
              )}
            </>
          )}
          {(busy || notice) && (
            <p role="status">{busy ? tr("Working…", "En cours…") : notice}</p>
          )}
        </div>
      </dialog>
    </div>
  );
}
