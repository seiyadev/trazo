/** Idiomas de la interfaz. El primero que coincide con el sistema gana; si ninguno, DEFAULT_LOCALE. */
export const LOCALES = ["es-MX", "en-US"] as const;
export type Locale = (typeof LOCALES)[number];

/** "auto" sigue los idiomas del sistema (navigator.languages). */
export const LANGUAGE_PREFERENCES = ["auto", ...LOCALES] as const;
export type LanguagePreference = (typeof LANGUAGE_PREFERENCES)[number];

export const DEFAULT_LOCALE: Locale = "en-US";

/** Cualquier variante regional cae en la que soportamos (es-ES, es-AR… → es-MX). */
const LOCALE_BY_LANGUAGE: Record<string, Locale> = { es: "es-MX", en: "en-US" };

/**
 * Excalidraw 0.18.1 no tiene es-MX ni en-US y ante un código desconocido cae a inglés sin avisar:
 * cada idioma de la app se mapea al suyo.
 */
export const EXCALIDRAW_LANG: Record<Locale, string> = { "es-MX": "es-ES", "en-US": "en" };

export function isLocale(value: unknown): value is Locale {
  return LOCALES.includes(value as Locale);
}

export function isLanguagePreference(value: unknown): value is LanguagePreference {
  return LANGUAGE_PREFERENCES.includes(value as LanguagePreference);
}

/** Primer idioma del sistema que la app soporta, en orden de preferencia. */
export function localeFromLanguages(languages: readonly string[]): Locale {
  for (const tag of languages) {
    const language = tag.trim().toLowerCase().split("-")[0];
    if (Object.hasOwn(LOCALE_BY_LANGUAGE, language)) return LOCALE_BY_LANGUAGE[language];
  }
  return DEFAULT_LOCALE;
}

export function resolveLocale(preference: LanguagePreference, languages: readonly string[]): Locale {
  return preference === "auto" ? localeFromLanguages(languages) : preference;
}
