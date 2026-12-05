import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { DEFAULT_LOCALE, INTL_LOCALE, LOCALE_COOKIE, isLocale, type Locale } from "./config";
import { MESSAGES } from "./messages";

/** The visitor's UI language, from the language cookie. Portuguese unless they picked English. */
export const getLocale = cache(async (): Promise<Locale> => {
  const value = (await cookies()).get(LOCALE_COOKIE)?.value;
  return isLocale(value) ? value : DEFAULT_LOCALE;
});

/** Everything a server component or action needs to render text in the current language. */
export async function getI18n() {
  const locale = await getLocale();
  return { locale, m: MESSAGES[locale], intl: INTL_LOCALE[locale] };
}
