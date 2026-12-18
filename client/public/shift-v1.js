const fr = location.hash === "#fr" || navigator.language.startsWith("fr"),
  t = (en, f) => (fr ? f : en);
document.documentElement.lang = fr ? "fr" : "en";
const $ = s => document.querySelector(s),
  storage = "fmd-shift-v1",
  form = $("form");
$("h1").textContent = t("Offline schedule", "Horaire hors ligne");
$("#label").textContent = t("Offline passphrase", "Phrase secrète hors ligne");
$("form button").textContent = t("Unlock", "Déverrouiller");
$("#erase").textContent = t("Remove saved schedule", "Supprimer la copie");
$("a").textContent = t("Return to online portal", "Retour au portail en ligne");
let timer;
function lock() {
  clearTimeout(timer);
  $("main").replaceChildren();
  form.reset();
  const record = JSON.parse(localStorage.getItem(storage) || "null");
  if (record && record.expires < Date.now()) localStorage.removeItem(storage);
  form.hidden = !record || record.expires < Date.now();
  $("#notice").textContent = form.hidden
    ? t("No current schedule saved.", "Aucun horaire enregistré.")
    : t(
        "Read-only copy. Reconnect to verify changes.",
        "Copie en lecture seule. Reconnectez-vous pour vérifier les changements."
      );
}
lock();
$("#erase").onclick = () => {
  if (confirm(t("Remove this copy?", "Supprimer la copie ?"))) {
    localStorage.removeItem(storage);
    lock();
  }
};
window.addEventListener("pagehide", lock);
window.addEventListener("storage", lock);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) lock();
});
form.onsubmit = async e => {
  e.preventDefault();
  try {
    const raw = localStorage.getItem(storage),
      record = JSON.parse(raw);
    const base = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode($("#pass").value),
      "PBKDF2",
      false,
      ["deriveKey"]
    );
    const key = await crypto.subtle.deriveKey(
      {
        name: "PBKDF2",
        salt: new Uint8Array(record.salt),
        iterations: 600000,
        hash: "SHA-256",
      },
      base,
      { name: "AES-GCM", length: 256 },
      false,
      ["decrypt"]
    );
    const result = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: new Uint8Array(record.iv) },
      key,
      new Uint8Array(record.data)
    );
    const { saved, visits } = JSON.parse(new TextDecoder().decode(result));
    if (
      document.hidden ||
      raw !== localStorage.getItem(storage) ||
      Date.now() >= saved + 86400000
    )
      return lock();
    lock();
    form.hidden = true;
    const date = s => new Date(s).toLocaleString(fr ? "fr-CA" : "en-CA");
    $("#notice").textContent += t(" Saved ", " Enregistré le ") + date(saved);
    for (const j of visits) {
      const a = document.createElement("article");
      a.textContent = [
        j.reference,
        j.category,
        date(j.startsAt),
        j.status,
      ].join("\n");
      $("main").append(a);
    }
    timer = setTimeout(lock, Math.min(180000, saved + 86400000 - Date.now()));
  } catch {
    lock();
    $("#notice").textContent = t(
      "Unable to unlock this copy.",
      "Impossible de déverrouiller la copie."
    );
  }
};
