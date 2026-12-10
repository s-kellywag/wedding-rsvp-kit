/* ============================================================================
   i18n configuration: PURE module (no Astro imports).
   Safe to import from Astro components AND from the Node parity script.

   EN + PT-BR are CO-EQUAL. Both locales are URL-prefixed (/en/, /pt-br/).
   - `Locale` is the BCP-47 code used in data + <html lang> + Intl.
   - The English variant is en-US (set in src/config/wedding.ts).
   ============================================================================ */

import { WEDDING } from '../config/wedding';

export const LOCALES = WEDDING.locales;
export type Locale = (typeof LOCALES)[number];

export const DEFAULT_LOCALE: Locale = LOCALES[0];

/** URL path segment per locale (/pt-br/, not /pt-BR/). */
export const LOCALE_PATH: Record<Locale, string> = {
  en: 'en',
  'pt-BR': 'pt-br',
};

/** BCP-47 tag for <html lang> + Intl formatting. */
export const HTML_LANG: Record<Locale, string> = WEDDING.htmlLang;

/** Short label for the language toggle. */
export const LOCALE_LABEL: Record<Locale, string> = {
  en: 'EN',
  'pt-BR': 'PT',
};

/** Resolve a URL path segment (e.g. "pt-br") back to a Locale. */
export function pathToLocale(segment: string | undefined): Locale | undefined {
  return LOCALES.find((l) => LOCALE_PATH[l] === segment);
}
