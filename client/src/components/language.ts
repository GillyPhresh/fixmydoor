import { useSyncExternalStore } from "react";

const storageKey = "fixmydoor-language";
const changeEvent = "fixmydoor-language-change";
type Language = "en" | "fr";

function readLanguage(): Language {
  return localStorage.getItem(storageKey) === "fr" ? "fr" : "en";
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
  const language = useSyncExternalStore(subscribe, readLanguage, (): Language => "en");
  const setLanguage = (value: Language) => {
    localStorage.setItem(storageKey, value);
    window.dispatchEvent(new Event(changeEvent));
  };
  return { language, setLanguage, local: (en: string, fr: string) => language === "fr" ? fr : en };
}
