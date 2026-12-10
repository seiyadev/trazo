import type { Locale } from "@/i18n/locales";

/** Formas por categoría de Intl.PluralRules; `#` se reemplaza por el número formateado. */
export type PluralForms = Partial<Record<Intl.LDMLPluralRule, string>> & { other: string };

/** `plural(3, { one: "# tablero", other: "# tableros" })` → "3 tableros". */
export function createPlural(locale: Locale) {
  const rules = new Intl.PluralRules(locale);
  const numbers = new Intl.NumberFormat(locale);
  return (count: number, forms: PluralForms) =>
    (forms[rules.select(count)] ?? forms.other).replaceAll("#", numbers.format(count));
}

/** "a, b y c" / "a, b, and c". */
export function createList(locale: Locale) {
  const list = new Intl.ListFormat(locale, { type: "conjunction" });
  return (items: readonly string[]) => list.format(items);
}

export function createNumber(locale: Locale) {
  const numbers = new Intl.NumberFormat(locale);
  return (value: number) => numbers.format(value);
}
