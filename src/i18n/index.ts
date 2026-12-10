export { errorMessage } from "@/i18n/errors";
export {
  EXCALIDRAW_LANG,
  LANGUAGE_PREFERENCES,
  LOCALES,
  type LanguagePreference,
  type Locale,
} from "@/i18n/locales";
export type { Messages } from "@/i18n/messages";
export { getLocale, getMessages, restoreDocumentLanguage, useLocale, useLocaleStore, useT } from "@/i18n/store";

/** Nombre de cada idioma en sí mismo: el selector se lee igual sin importar el idioma activo. */
export const LOCALE_NAMES = { "es-MX": "Español (México)", "en-US": "English (US)" } as const;
