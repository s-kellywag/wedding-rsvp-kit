/* ============================================================================
   i18n helpers that depend on the request URL. Import from .astro files.
   Pure locale config lives in ./config; UI strings in ./ui.
   ============================================================================ */

import {
  LOCALES,
  DEFAULT_LOCALE,
  LOCALE_PATH,
  pathToLocale,
  type Locale,
} from './config';

/** Determine the active locale from a request URL's first path segment. */
export function getLocaleFromUrl(url: URL): Locale {
  const segment = url.pathname.split('/').filter(Boolean)[0];
  return pathToLocale(segment) ?? DEFAULT_LOCALE;
}

/**
 * Return the path to the SAME page in `target` locale, preserving the rest of
 * the route. Used by the language toggle so a switch keeps you in place.
 */
export function switchLocalePath(url: URL, target: Locale): string {
  const segments = url.pathname.split('/').filter(Boolean);
  if (segments.length === 0) {
    return `/${LOCALE_PATH[target]}/`;
  }
  // First segment is the locale; replace it.
  segments[0] = LOCALE_PATH[target];
  const trailing = url.pathname.endsWith('/') ? '/' : '';
  return `/${segments.join('/')}${trailing}`;
}

/** Build a localized path from a locale + a bare (locale-less) path. */
export function localePath(locale: Locale, path = ''): string {
  const clean = path.replace(/^\/+/, '');
  return `/${LOCALE_PATH[locale]}/${clean}`;
}

/** All locales paired with their URL path — handy for hreflang loops. */
export function localeAlternates(url: URL) {
  return LOCALES.map((locale) => ({
    locale,
    path: switchLocalePath(url, locale),
  }));
}
