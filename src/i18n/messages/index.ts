import { enUS } from "@/i18n/messages/en-US";
import { esMX } from "@/i18n/messages/es-MX";
import type { Locale } from "@/i18n/locales";

/** La forma del catálogo es-MX es el contrato: en-US no compila si le falta o le sobra una llave. */
export type Messages = typeof esMX;

export const MESSAGES: Record<Locale, Messages> = { "es-MX": esMX, "en-US": enUS };
