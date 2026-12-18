import { useState } from "react";
import axios from "axios";
import "./visit.css";

export function VisitActions({
  fr,
  id,
  complete = false,
}: {
  fr: boolean;
  id: string;
  complete?: boolean;
}) {
  const l = (en: string, f: string) => (fr ? f : en);
  const [mode, setMode] = useState("move");
  const [state, setState] = useState("");
  const [attempt, setAttempt] = useState({ body: "", token: "" });
  if (state === "done")
    return (
      <p role="status">
        {complete
          ? l(
              "Thank you. Your signed review is saved.",
              "Merci. Votre avis signé est enregistré."
            )
          : l(
              "Request sent. Your booking remains unchanged until our team confirms.",
              "Demande envoyée. Votre réservation reste inchangée jusqu’à notre confirmation."
            )}
      </p>
    );
  return (
    <form
      className="visit-actions"
      onSubmit={async e => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        setState("busy");
        try {
          if (complete)
            await axios.post(
              "/api/portal/jobs/" + encodeURIComponent(id) + "/receipt",
              {
                signature: f.get("signature"),
                confirmed: true,
                rating: Number(f.get("rating")),
                comment: f.get("comment"),
              }
            );
          else {
            const body = [
              mode === "move"
                ? l("Reschedule request", "Changement de date")
                : l("Cancellation request", "Annulation demandée"),
              id,
              f.get("day"),
              f.get("comment"),
            ]
              .filter(Boolean)
              .join(" · ");
            const token =
              body === attempt.body ? attempt.token : crypto.randomUUID();
            setAttempt({ body, token });
            await axios.post("/api/portal/inbox", { body, token });
          }
          setState("done");
        } catch {
          setState("error");
        }
      }}
    >
      <h3>
        {complete
          ? l("Confirm completed work", "Confirmer les travaux")
          : l("Change this booking", "Modifier la réservation")}
      </h3>
      {complete ? (
        <>
          <label>
            {l("Your rating", "Votre note")}
            <select required name="rating" defaultValue="">
              <option value="">
                {l("Choose a rating", "Choisir une note")}
              </option>
              {[5, 4, 3, 2, 1].map(i => (
                <option key={i} value={i}>
                  {i} / 5
                </option>
              ))}
            </select>
          </label>
          <label>
            {l("Type your full name to sign", "Signez avec votre nom complet")}
            <input required name="signature" minLength={2} maxLength={100} />
          </label>
          <label>
            <input type="checkbox" required />{" "}
            {l(
              "I confirm the work was completed.",
              "Je confirme la fin des travaux."
            )}
          </label>
        </>
      ) : (
        <>
          <label>
            {l("Request type", "Demande")}
            <select value={mode} onChange={e => setMode(e.target.value)}>
              <option value="move">{l("Reschedule", "Reporter")}</option>
              <option value="cancel">{l("Cancel booking", "Annuler")}</option>
            </select>
          </label>
          {mode === "move" && (
            <label>
              {l("Preferred date", "Date souhaitée")}
              <input
                required
                name="day"
                type="date"
                min={new Date().toLocaleDateString("sv-SE")}
              />
            </label>
          )}
          <small>
            {l(
              "Your appointment stays in place until management confirms.",
              "Le rendez-vous reste en vigueur jusqu’à confirmation."
            )}
          </small>
        </>
      )}
      <label>
        {l(
          "Private note to management (optional)",
          "Note privée à la direction (facultative)"
        )}
        <textarea name="comment" maxLength={500} />
      </label>
      {state === "error" && (
        <p role="alert">
          {l(
            "Could not save. Refresh to check the current status.",
            "Échec. Actualisez pour vérifier le statut."
          )}
        </p>
      )}
      <button type="submit" disabled={state === "busy"}>
        {state === "busy"
          ? "…"
          : complete
            ? l("Sign and submit", "Signer et envoyer")
            : l("Send request", "Envoyer la demande")}
      </button>
    </form>
  );
}
