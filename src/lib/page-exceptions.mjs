/* ============================================================================
   Pages that deliberately break a site-wide rule. Each entry is a decision the
   couple made; add a page here rather than loosening the check it would
   otherwise fail. Plain .mjs so the Node parity script and astro.config can
   both import it.
   ============================================================================ */

/** Route names (no locale, no slashes) that exist in English only. They are
 *  exempt from the EN/PT-BR page-parity check in scripts/i18n-parity.mjs,
 *  which still guards every other page.
 *    wedding-party: everyone in the wedding party reads English (demo decision). */
export const ENGLISH_ONLY_PAGES = ['wedding-party'];

/** Paths shared only by direct link: kept out of the sitemap in
 *  astro.config.mjs and marked noindex by the page itself. Never linked from
 *  the site's menu or footer. */
export const UNLISTED_PAGES = ['/wedding-party/'];
