import type { Locale } from "@/i18n/locales";

const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ["year", 365 * 24 * 3600],
  ["month", 30 * 24 * 3600],
  ["week", 7 * 24 * 3600],
  ["day", 24 * 3600],
  ["hour", 3600],
  ["minute", 60],
];

/** Por debajo de esto se dice "ahora" / "now": los segundos exactos solo serían ruido. */
const JUST_NOW_SECONDS = 45;

const BYTE_UNITS = ["KB", "MB", "GB", "TB"];
const BYTES_PER_UNIT = 1024;

/** Construir un Intl.* cuesta; se reutiliza uno por idioma. */
function memoByLocale<T>(create: (locale: Locale) => T): (locale: Locale) => T {
  const cache = new Map<Locale, T>();
  return (locale) => {
    let value = cache.get(locale);
    if (!value) {
      value = create(locale);
      cache.set(locale, value);
    }
    return value;
  };
}

const relativeFormat = memoByLocale((locale) => new Intl.RelativeTimeFormat(locale, { numeric: "auto" }));
const dateFormat = memoByLocale(
  (locale) => new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", year: "numeric" }),
);
const bytesFormat = memoByLocale((locale) => new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }));
const collator = memoByLocale((locale) => new Intl.Collator(locale, { sensitivity: "base", numeric: true }));

/** "hace 5 minutos", "ayer", "3 weeks ago"… */
export function formatRelative(timestamp: number, locale: Locale, now = Date.now()): string {
  const seconds = Math.round((timestamp - now) / 1000);
  const relative = relativeFormat(locale);
  if (Math.abs(seconds) < JUST_NOW_SECONDS) return relative.format(0, "second");
  for (const [unit, size] of UNITS) {
    if (Math.abs(seconds) >= size) return relative.format(Math.round(seconds / size), unit);
  }
  return relative.format(Math.round(seconds / 60), "minute");
}

export function formatDate(timestamp: number, locale: Locale): string {
  return dateFormat(locale).format(timestamp);
}

export function formatBytes(bytes: number, locale: Locale): string {
  if (bytes < BYTES_PER_UNIT) return `${bytes} B`;
  let value = bytes / BYTES_PER_UNIT;
  let unit = 0;
  while (value >= BYTES_PER_UNIT && unit < BYTE_UNITS.length - 1) {
    value /= BYTES_PER_UNIT;
    unit += 1;
  }
  return `${bytesFormat(locale).format(value)} ${BYTE_UNITS[unit]}`;
}

/** Orden alfabético natural del idioma ("Tablero 2" antes que "Tablero 10"). */
export function compareText(a: string, b: string, locale: Locale): number {
  return collator(locale).compare(a, b);
}
