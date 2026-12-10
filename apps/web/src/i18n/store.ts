import { create } from "zustand";

import {
  isLanguagePreference,
  resolveLocale,
  type LanguagePreference,
  type Locale,
} from "@/i18n/locales";
import { MESSAGES, type Messages } from "@/i18n/messages";
import { LANGUAGE_STORAGE_KEY } from "@/lib/constants";

function systemLanguages(): readonly string[] {
  if (typeof navigator === "undefined") return [];
  return navigator.languages?.length ? navigator.languages : [navigator.language];
}

function readStoredPreference(): LanguagePreference {
  try {
    const value = localStorage.getItem(LANGUAGE_STORAGE_KEY);
    if (isLanguagePreference(value)) return value;
  } catch {
    // Almacenamiento bloqueado (modo privado, sandbox, Node): seguir el sistema.
  }
  return "auto";
}

/** Replica el script inline de index.html: el `lang` del documento es el idioma activo (WCAG 3.1.1). */
function applyToDocument(locale: Locale) {
  if (typeof document !== "undefined") document.documentElement.lang = locale;
}

interface LocaleState {
  preference: LanguagePreference;
  locale: Locale;
  setPreference: (preference: LanguagePreference) => void;
}

export const useLocaleStore = create<LocaleState>((set, get) => {
  const preference = readStoredPreference();
  const locale = resolveLocale(preference, systemLanguages());
  applyToDocument(locale);

  if (typeof window !== "undefined") {
    window.addEventListener("languagechange", () => {
      const next = resolveLocale(get().preference, systemLanguages());
      applyToDocument(next);
      set({ locale: next });
    });
  }

  return {
    preference,
    locale,
    setPreference: (next) => {
      try {
        if (next === "auto") localStorage.removeItem(LANGUAGE_STORAGE_KEY);
        else localStorage.setItem(LANGUAGE_STORAGE_KEY, next);
      } catch {
        // No se persiste; se aplica igualmente durante esta sesión.
      }
      const resolved = resolveLocale(next, systemLanguages());
      applyToDocument(resolved);
      set({ preference: next, locale: resolved });
    },
  };
});

export function useLocale(): Locale {
  return useLocaleStore((state) => state.locale);
}

/** Mensajes del idioma activo; el componente se vuelve a renderizar al cambiarlo. */
export function useT(): Messages {
  return MESSAGES[useLocale()];
}

/** Para módulos fuera de React (toasts lanzados desde acciones). */
export function getLocale(): Locale {
  return useLocaleStore.getState().locale;
}

export function getMessages(): Messages {
  return MESSAGES[getLocale()];
}

/** Excalidraw escribe su propio código (es-ES, en) en <html lang> al montarse: al salir se restaura el de la app. */
export function restoreDocumentLanguage() {
  applyToDocument(getLocale());
}
