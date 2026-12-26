import { useState, useRef } from "react";
import type { Dashboard } from "./Portal";
type Job = NonNullable<Dashboard["jobs"]>[number];
const storage = "fmd-shift-v1";
export async function encryptShift(jobs: Job[], password: string) {
  const encoder = new TextEncoder();
  const salt = crypto.getRandomValues(new Uint8Array(16)),
    iv = crypto.getRandomValues(new Uint8Array(12));
  const base = await crypto.subtle.importKey(
    "raw",
    encoder.encode(password),
    "PBKDF2",
    false,
    ["deriveKey"]
  );
  const key = await crypto.subtle.deriveKey(
    { name: "PBKDF2", salt, iterations: 600000, hash: "SHA-256" },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt"]
  );
  const saved = Date.now();
  const visits = jobs
    .filter(
      j =>
        j.technicianResponse === "ACCEPTED" &&
        j.startsAt &&
        ["SCHEDULED", "EN_ROUTE", "ON_SITE", "IN_PROGRESS"].includes(j.status)
    )
    .map(({ category, reference, startsAt, endsAt, status }) => ({
      category,
      reference,
      startsAt,
      endsAt,
      status,
    }));
  if (!visits.length || password.length < 12) throw Error("Unavailable");
  const cipher = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    encoder.encode(JSON.stringify({ saved, visits }))
  );
  return JSON.stringify({
    iv: [...iv],
    salt: [...salt],
    data: Array.from(new Uint8Array(cipher)),
    expires: saved + 86400000,
  });
}
export function Shift({
  jobs,
  fr,
  choose,
  day,
}: {
  jobs: Job[];
  fr: boolean;
  choose: (v: string) => void;
  day: string;
}) {
  const [busy, setBusy] = useState(false),
    [note, setNote] = useState("");
  const start = useRef<number[] | null>(null);
  function move(n: number) {
    const date = day ? new Date(day + "T12:00:00") : new Date();
    date.setDate(date.getDate() + n);
    choose(date.toLocaleDateString("sv-SE"));
  }
  return (
    <>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 4,
          touchAction: "pan-y",
        }}
        onTouchStart={e => {
          const p = e.touches[0];
          start.current =
            e.touches.length === 1 ? [p.clientX, p.clientY] : null;
        }}
        onTouchEnd={e => {
          const p = e.changedTouches[0];
          if (
            start.current &&
            Math.abs(start.current[1] - p.clientY) < 35 &&
            Math.abs(start.current[0] - p.clientX) > 55
          )
            move(p.clientX < start.current[0] ? 1 : -1);
          start.current = null;
        }}
      >
        <button
          type="button"
          aria-label={fr ? "Jour précédent" : "Previous day"}
          onClick={() => move(-1)}
        >
          ←
        </button>
        <strong aria-live="polite">
          {day
            ? new Date(day + "T12:00:00").toLocaleDateString(
                fr ? "fr-CA" : "en-CA",
                { weekday: "short", month: "short", day: "numeric" }
              )
            : fr
              ? "Toutes"
              : "All dates"}
        </strong>
        <button
          type="button"
          aria-label={fr ? "Jour suivant" : "Next day"}
          onClick={() => move(1)}
        >
          →
        </button>
      </div>
      <details>
        <summary>{fr ? "Horaire hors ligne" : "Offline schedule"}</summary>
        <p>
          {fr
            ? "Sauvegardez vos visites acceptées sur votre appareil personnel pendant 24 h. La copie reste après déconnexion et remplace la précédente."
            : "Save accepted visits on your personal device for 24 hours. The copy stays after sign-out and replaces the previous copy."}
        </p>
        <form
          onSubmit={async e => {
            e.preventDefault();
            const form = e.currentTarget;
            setBusy(true);
            try {
              const password = String(new FormData(form).get("password"));
              const registration =
                await navigator.serviceWorker.getRegistration("/");
              if (
                !registration?.active ||
                !(await caches.match("/portal-offline.html")) ||
                !(await caches.match("/shift-v1.js"))
              )
                throw Error();
              localStorage.setItem(storage, await encryptShift(jobs, password));
              form.reset();
              setNote(fr ? "Horaire enregistré." : "Schedule saved.");
            } catch {
              setNote(
                fr
                  ? "Vérifiez les visites acceptées et rechargez en ligne."
                  : "Check for accepted visits and reload online before saving."
              );
            } finally {
              setBusy(false);
            }
          }}
        >
          <label>
            {fr
              ? "Phrase secrète distincte (12 caractères minimum)"
              : "Separate offline passphrase (12+ characters)"}
            <input
              type="password"
              autoComplete="new-password"
              required
              minLength={12}
              maxLength={128}
              name="password"
            />
          </label>
          <button type="submit" disabled={busy}>
            {fr ? "Enregistrer" : "Save schedule"}
          </button>
        </form>
        <p role="status">{note}</p>
        <a href={"/portal-offline.html" + (fr ? "#fr" : "")}>
          {fr ? "Ouvrir ou supprimer la copie" : "Open or remove offline copy"}{" "}
          →
        </a>
      </details>
    </>
  );
}
export function WorkCamera({
  fr,
  save,
  label,
  captureOnly = false,
}: {
  fr: boolean;
  save: (image: string) => void;
  label?: string;
  captureOnly?: boolean;
}) {
  const [error, setError] = useState(false),
    [busy, setBusy] = useState(false);
  async function load(file?: File) {
    if (!file) return;
    setBusy(true);
    setError(false);
    try {
      if (!file.type.startsWith("image/") || file.size > 20000000)
        throw Error();
      const img = await createImageBitmap(file);
      const canvas = document.createElement("canvas"),
        scale = Math.min(1, 1800 / Math.max(img.width, img.height));
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      canvas
        .getContext("2d")!
        .drawImage(img, 0, 0, canvas.width, canvas.height);
      img.close();
      let value = canvas.toDataURL("image/jpeg", 0.87);
      if (value.length > 2300000) value = canvas.toDataURL("image/jpeg", 0.65);
      if (value.length > 2300000 || value.length < 100) throw Error();
      save(value);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div>
      {(captureOnly ? [true] : [true, false]).map(camera => (
        <label
          key={String(camera)}
          style={{
            display: "block",
            padding: 10,
            background: "#fff2dc",
            borderRadius: 10,
            marginBlock: 6,
            cursor: "pointer",
          }}
        >
          {camera && label ? label : camera
            ? fr
              ? "Prendre une photo"
              : "Take a photo"
            : fr
              ? "Choisir une photo"
              : "Choose a photo"}
          <input
            type="file"
            accept="image/*"
            capture={camera ? "environment" : undefined}
            disabled={busy}
            onChange={e => {
              void load(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
        </label>
      ))}
      {error && (
        <p role="alert">
          {fr
            ? "Choisissez une image JPEG plus petite."
            : "Please choose a smaller JPEG."}
        </p>
      )}
    </div>
  );
}
