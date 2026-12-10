/* ============================================================================
   Content-collection helpers. Entries use directory-per-locale ids like
   "pt-BR/wedding" — these split that into { locale, slug } and filter a
   collection to one locale, sorted by `order`.
   ============================================================================ */

import { getCollection, type CollectionEntry, type CollectionKey } from 'astro:content';
import { LOCALES, LOCALE_PATH, type Locale } from '../i18n/config';

/** Split a glob id ("pt-BR/wedding") into its locale + slug.
 *  NOTE: Astro slugifies entry ids to lowercase, so the on-disk "pt-BR/…" dir
 *  arrives here as "pt-br/…". Match case-insensitively against each locale's
 *  code AND its URL path form so both "pt-BR" and "pt-br" resolve to 'pt-BR'. */
export function parseId(id: string): { locale: Locale | undefined; slug: string } {
  const idx = id.indexOf('/');
  if (idx === -1) return { locale: undefined, slug: id };
  const seg = id.slice(0, idx);
  const lower = seg.toLowerCase();
  const locale = LOCALES.find((l) => l.toLowerCase() === lower || LOCALE_PATH[l] === lower);
  return { locale, slug: id.slice(idx + 1) };
}

/** All entries of a collection for one locale, sorted by `order` when present. */
export async function getLocalized<C extends CollectionKey>(
  collection: C,
  locale: Locale,
): Promise<CollectionEntry<C>[]> {
  const all = await getCollection(collection);
  const mine = all.filter((entry) => parseId(entry.id).locale === locale);
  return mine.sort((a, b) => {
    const ao = (a.data as { order?: number }).order ?? 0;
    const bo = (b.data as { order?: number }).order ?? 0;
    return ao - bo;
  });
}
