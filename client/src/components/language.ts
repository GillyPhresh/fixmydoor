import { regionalLanguage } from "../../../shared/upcoming";
import { useSyncExternalStore } from "react";

const storageKey = "fixmydoor-language";
const changeEvent = "fixmydoor-language-change";
type Language = "en" | "fr";

if (
  typeof window !== "undefined" &&
  /^\/coverage(?:\/|$)/.test(window.location.pathname)
) {
  const requested = new URLSearchParams(window.location.search).get("lang");
  if (requested === "en" || requested === "fr")
    localStorage.setItem(storageKey, requested);
}

let regional: Language =
  typeof location !== "undefined" &&
  /^\/coverage\/qc-montreal\/?$/i.test(location.pathname)
    ? "fr"
    : "en";
export function applyLocationDefault(city: string, province = "") {
  const next = regionalLanguage(city, province);
  if (next !== regional) {
    regional = next;
    window.dispatchEvent(new Event(changeEvent));
  }
}
function readLanguage(): Language {
  const saved = localStorage.getItem(storageKey);
  return saved === "fr" || saved === "en" ? saved : regional;
}

function subscribe(update: () => void) {
  window.addEventListener(changeEvent, update);
  window.addEventListener("storage", update);
  return () => {
    window.removeEventListener(changeEvent, update);
    window.removeEventListener("storage", update);
  };
}

export function useDesignLanguage() {
  const language = useSyncExternalStore(
    subscribe,
    readLanguage,
    (): Language => "en"
  );
  const setLanguage = (value: Language) => {
    localStorage.setItem(storageKey, value);
    if (/^\/coverage(?:\/|$)/.test(location.pathname)) {
      const url = new URL(location.href);
      url.searchParams.set("lang", value);
      history.replaceState(history.state, "", url);
    }
    window.dispatchEvent(new Event(changeEvent));
  };
  return {
    language,
    setLanguage,
    local: (en: string, fr: string) => (language === "fr" ? fr : en),
  };
}
