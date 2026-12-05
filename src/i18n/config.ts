/** UI languages. Portuguese (Portugal) is the default; English is optional. */
export const LOCALES = ["pt", "en"] as const;
export type Locale = (typeof LOCALES)[number];

export const DEFAULT_LOCALE: Locale = "pt";
export const LOCALE_COOKIE = "lang";

/** BCP 47 tag used for <html lang> and for dates and month names. */
export const INTL_LOCALE: Record<Locale, string> = { pt: "pt-PT", en: "en-GB" };

export function isLocale(v: unknown): v is Locale {
  return v === "pt" || v === "en";
}

/** Replaces {name} placeholders: fmt("Page {n} of {total}", { n: 1, total: 3 }). */
export function fmt(template: string, vars: Record<string, string | number> = {}): string {
  return template.replace(/\{(\w+)\}/g, (all, key: string) => (key in vars ? String(vars[key]) : all));
}

export interface Plural {
  one: string;
  other: string;
}

/** Picks the singular or plural form and fills in {n}. */
export function plural(n: number, forms: Plural): string {
  return fmt(n === 1 ? forms.one : forms.other, { n });
}
