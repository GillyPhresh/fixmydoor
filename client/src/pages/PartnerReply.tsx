import { useState } from "react";
import { Mail, ArrowUpRight, Copy } from "lucide-react";
export type PartnerDraft = {
  email: string;
  id: string;
  revision: string;
  title: string;
  body: string;
  fr: boolean;
  changed?: boolean;
  requirement?: [string, string];
  status: "READY" | "MINE" | "HELD" | "SENT";
};
export default function PartnerReply({
  fr,
  draft,
  refresh,
}: {
  fr: boolean;
  draft: PartnerDraft;
  refresh: () => void;
}) {
  const t = (a: string, b: string) => (fr ? b : a);
  const [busy, lock] = useState(false),
    [note, report] = useState("");
  const { id, revision, status } = draft;
  const requirement = draft.requirement?.[fr ? 1 : 0];
  const [checked, setChecked] = useState(false);
  const [copied, setCopied] = useState("");
  const address = (
    <div className="partner-address">
      <strong dir="ltr">
        <Mail size={16} aria-hidden /> {draft.email}
      </strong>
      {status !== "HELD" && status !== "SENT" && !draft.changed && (
        <button
          type="button"
          className="copy-address"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(draft.email);
              setCopied(t("Address copied", "Adresse copiée"));
            } catch {
              setCopied(
                t(
                  "Select the address to copy it.",
                  "Sélectionnez l’adresse pour la copier."
                )
              );
            }
          }}
        >
          <Copy size={16} />
          {t("Copy address", "Copier l’adresse")}
        </button>
      )}
      {copied && <small role="status">{copied}</small>}
    </div>
  );
  const signature = "\nFixMyDoor Services\nbooking@fixmydoor.ca";
  const message = draft.body + signature;
  const compose =
    "mailto:" +
    draft.email +
    "?subject=" +
    encodeURIComponent(draft.title) +
    "&body=" +
    encodeURIComponent(message.replace(/\n/g, "\r\n"));
  const gmail =
    "https://mail.google.com/mail/?" +
    new URLSearchParams({
      view: "cm",
      fs: "1",
      to: draft.email,
      su: draft.title,
      body: message,
    });
  async function act(action: "reserve" | "release" | "sent") {
    if (busy) return;
    if (
      action === "sent" &&
      !window.confirm(
        t(
          "Did you send the message from your email app?",
          "Avez-vous envoyé le courriel dans votre application ?"
        )
      )
    )
      return;
    lock(true);
    report("");
    try {
      const r = await fetch("/api/admin/outreach/partner", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id,
          revision,
          action,
          documentsReady:
            action === "reserve" && requirement && checked ? true : undefined,
        }),
      });
      if (!r.ok) throw Error();
      refresh();
    } catch {
      report(
        t(
          "This draft may have changed. Refresh before continuing.",
          "Ce brouillon a pu changer. Actualisez la liste avant de continuer."
        )
      );
    } finally {
      lock(false);
    }
  }
  if (status === "MINE" && draft.changed)
    return (
      <div className="reply-box partner-mail">
        {address}
        <p>
          {t(
            "This enquiry changed. Check your Sent folder before releasing an unsent draft.",
            "Le message a changé. Vérifiez vos envois avant de libérer un brouillon non envoyé."
          )}
        </p>
        <button disabled={busy} onClick={() => act("release")}>
          {t("Release unsent draft", "Libérer le brouillon non envoyé")}
        </button>
        <div role="status">{note}</div>
      </div>
    );
  if (status === "SENT" || status === "HELD")
    return (
      <div className="reply-box partner-mail partner-history">
        {address}
        <p role="status">
          {status === "SENT"
            ? t("Marked sent by management", "Envoi indiqué par la direction")
            : t(
                "Another manager is handling this enquiry.",
                "Une autre personne traite cette demande."
              )}
        </p>
      </div>
    );
  return (
    <div className="reply-box partner-mail">
      {address}
      {requirement && <p className="partner-requirement">{requirement}</p>}
      <details open={status === "MINE" || undefined}>
        <summary className="review-partner">
          {t("Review enquiry", "Vérifier le message")} ·{" "}
          {draft.fr ? "FR" : "EN"}
        </summary>
        <b className="partner-subject">{draft.title}</b>
        <p style={{ whiteSpace: "pre-line" }}>{message}</p>
        <small>
          {status === "READY" &&
            t(
              "Check the source, then reserve this draft to open it in Gmail or your mail app. You decide when to send.",
              "Vérifiez la source et réservez ce brouillon pour l’ouvrir dans Gmail ou votre messagerie. Vous décidez de l’envoi."
            )}
        </small>
        {status === "READY" ? (
          <>
            {requirement && (
              <label className="document-check">
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={e => setChecked(e.currentTarget.checked)}
                />
                {t(
                  "I checked the source and have the required documents ready.",
                  "J’ai consulté la source et préparé les documents requis."
                )}
              </label>
            )}
            <button
              className="reply-action"
              disabled={busy || (!!requirement && !checked)}
              onClick={() => act("reserve")}
            >
              {t("Take this enquiry", "Me réserver cette demande")}
            </button>
          </>
        ) : (
          <>
            {requirement && (
              <p>
                {t(
                  "Attach the requested documents yourself before sending.",
                  "Ajoutez les pièces demandées avant l’envoi."
                )}
              </p>
            )}
            <a
              className="compose-gmail"
              href={gmail}
              target="_blank"
              rel="noopener noreferrer"
            >
              {t("Open in Gmail", "Ouvrir dans Gmail")}{" "}
              <ArrowUpRight size={18} />
            </a>
            <a className="compose-mail" href={compose}>
              {t("Open in mail app", "Ouvrir dans la messagerie")}{" "}
              <ArrowUpRight size={18} />
            </a>
            <button
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(
                    [draft.email, draft.title, "", message].join("\n")
                  );
                  report(t("Copied", "Copié"));
                } catch {
                  report(
                    t(
                      "Select the text to copy.",
                      "Sélectionnez le texte à copier."
                    )
                  );
                }
              }}
            >
              <Copy size={16} />
              {t("Copy email and draft", "Copier l’adresse et le texte")}
            </button>
            <p>
              {t(
                "Check your sending account. After you send, mark it here to prevent a second reply.",
                "Vérifiez le compte utilisé. Après l’envoi, consignez-le ici pour éviter un doublon."
              )}
            </p>
            <button disabled={busy} onClick={() => act("sent")}>
              {t("Mark as sent", "Marquer comme envoyé")}
            </button>
            <button disabled={busy} onClick={() => act("release")}>
              {t("Release unsent draft", "Libérer le brouillon non envoyé")}
            </button>
          </>
        )}
        <div role="status">{note}</div>
      </details>
    </div>
  );
}
