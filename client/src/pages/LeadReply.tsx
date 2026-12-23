import { useState } from "react";
import { Mail, Send, Copy, CheckCircle2 } from "lucide-react";
export type DraftReply = {
  email: string;
  title: string;
  body: string;
  status: string;
  revision: string;
  fr: boolean;
};
export function LeadReply({
  fr,
  id,
  kind,
  draft,
  enabled,
}: {
  fr: boolean;
  id: string;
  kind: string;
  draft?: DraftReply;
  enabled: boolean;
}) {
  const t = (a: string, b: string) => (fr ? b : a);
  const [outcome, set] = useState("");
  if (!draft)
    return (
      <small>
        {t(
          "Email unavailable or contact permission missing. Review the record.",
          "Courriel ou autorisation manquante. Vérifiez le dossier."
        )}
      </small>
    );
  const status = outcome || draft.status;
  const sent = status === "ACCEPTED";
  async function send() {
    if (!draft || status !== "READY" || !enabled) return;
    set("SENDING");
    try {
      const r = await fetch("/api/admin/outreach/reply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, kind, revision: draft.revision }),
      });
      set(r.ok && (await r.json()).accepted ? "ACCEPTED" : "REVIEW");
    } catch {
      set("REVIEW");
    }
  }
  return (
    <div className="reply-box">
      <strong>
        <Mail size={17} /> {draft.email}
      </strong>
      <details>
        <summary>
          {t("Review reply", "Vérifier la réponse")} · {draft.fr ? "FR" : "EN"}
        </summary>
        <p>
          <b>{draft.title}</b>
        </p>
        <p>{draft.body}</p>
        <small>FixMyDoor Services · booking@fixmydoor.ca</small>
        {status === "READY" && enabled && (
          <button type="button" className="reply-action" onClick={send}>
            <Send size={17} />
            {t("Send email", "Envoyer le courriel")}
          </button>
        )}
      </details>
      <div role="status">
        {sent ? (
          <>
            <CheckCircle2 size={17} />{" "}
            {t("Accepted by email provider", "Accepté par le fournisseur")}
          </>
        ) : status === "SENDING" ? (
          t("Sending…", "Envoi…")
        ) : status !== "READY" ? (
          t(
            "Check delivery history before contacting again.",
            "Vérifiez l’historique avant toute relance."
          )
        ) : !enabled ? (
          t(
            "Preview only · Service email unavailable",
            "Aperçu · Service de courriel indisponible"
          )
        ) : null}
      </div>
    </div>
  );
}
export function Enquiry({
  fr,
  name,
  reference,
}: {
  fr: boolean;
  name: string;
  reference?: string;
}) {
  const [note, set] = useState("");
  const body = reference
    ? fr
      ? "Bonjour, concernant l’appel d’offres " +
        reference +
        ", pourriez-vous confirmer la procédure de demande de précisions et les exigences de visite des lieux ? Merci."
      : "Hello, regarding tender " +
        reference +
        ", could you confirm the clarification process and whether a site visit is required? Thank you."
    : fr
      ? "Bonjour à l’équipe de " +
        name +
        ", nous souhaitons connaître vos conditions d’inscription pour les fournisseurs en réparation de portes et entretien immobilier. Pourriez-vous préciser les zones desservies et les documents requis ? Merci."
      : "Hello " +
        name +
        " team, could you share your supplier registration process for door repairs and property maintenance? We’d like to confirm the service areas and documentation you require before applying. Thank you.";
  return (
    <details className="reply-box">
      <summary>
        {fr ? "Message pour le canal officiel" : "Official enquiry draft"}
      </summary>
      <p>{body}</p>
      <p>FixMyDoor Services · booking@fixmydoor.ca</p>
      <small>
        {fr
          ? "Utilisez uniquement le canal autorisé par la source."
          : "Use only the enquiry channel permitted by the listing."}
      </small>
      <button
        type="button"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(
              body + "\nFixMyDoor Services · booking@fixmydoor.ca"
            );
            set(fr ? "Copié" : "Copied");
          } catch {
            set(fr ? "Sélectionnez le texte" : "Select the text to copy");
          }
        }}
      >
        <Copy size={16} />
        {note || (fr ? "Copier" : "Copy enquiry")}
      </button>
    </details>
  );
}
