import { useState } from "react";
import { Mail, ArrowUpRight, Copy } from "lucide-react";
export type PartnerDraft = {
  email: string;
  id: string;
  revision: string;
  title: string;
  body: string;
  fr: boolean;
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
  const signature = "\nFixMyDoor Services\nbooking@fixmydoor.ca";
  const message = draft.body + signature;
  const compose =
    "mailto:" +
    draft.email +
    "?subject=" +
    encodeURIComponent(draft.title) +
    "&body=" +
    encodeURIComponent(message.replace(/\n/g, "\r\n"));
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
        body: JSON.stringify({ id, revision, action }),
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
  if (status === "SENT" || status === "HELD")
    return (
      <p role="status">
        {status === "SENT"
          ? t("Marked sent by management", "Envoi indiqué par la direction")
          : t(
              "Another manager is handling this enquiry.",
              "Une autre personne traite cette demande."
            )}
      </p>
    );
  return (
    <div className="reply-box partner-mail">
      <strong>
        <Mail size={16} /> {draft.email}
      </strong>
      <details open={status === "MINE" || undefined}>
        <summary>
          {t("Review enquiry", "Vérifier le message")} ·{" "}
          {draft.fr ? "FR" : "EN"}
        </summary>
        <b>{draft.title}</b>
        <p style={{ whiteSpace: "pre-line" }}>{message}</p>
        <small>
          {t(
            "Check the source first. Vendor enquiries only.",
            "Vérifiez la source. Questions de fournisseurs uniquement."
          )}
        </small>
        {status === "READY" ? (
          <button
            className="reply-action"
            disabled={busy}
            onClick={() => act("reserve")}
          >
            {t("Take this enquiry", "Me réserver cette demande")}
          </button>
        ) : (
          <>
            <a className="compose-mail" href={compose}>
              {t("Open draft in email", "Ouvrir le courriel")}{" "}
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
                "Send from your work mailbox, then record it here.",
                "Envoyez depuis votre boîte professionnelle, puis consignez l’envoi ici."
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
