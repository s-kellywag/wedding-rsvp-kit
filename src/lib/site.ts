/* ============================================================================
   External links, the icon set and derived dates. Public values (safe in the
   client): this module IS imported by the Svelte islands, so nothing
   server-only belongs here. The RSVP open/closed gate lives in ./rsvp-gate.ts
   because it reads process.env; the backend URL is the server-only
   RSVP_WEBAPP_URL env var.
   ============================================================================ */

import type { Locale } from '../i18n/config';
import { WEDDING } from '../config/wedding';
import type { EventKey } from './rsvp';

export const SITE_LINKS = {
  /** Gift registry, link-out only. '' hides the button. */
  gifts: WEDDING.links.registry,
  /** The couple's shared playlist. '' hides the link. */
  playlist: WEDDING.links.playlist,
  /** Venue map pin. '' hides the link. */
  mapPin: WEDDING.venue.mapUrl,
} as const;

/** Flat SVG icon set in /assets/icons/ (drawn for this kit; see ASSETS.md).
 *  Transparent backgrounds, so they sit on any surface. */
export const ICONS = {
  umbrella: '/assets/icons/umbrella.svg',
  glass: '/assets/icons/glass.svg',
  flower: '/assets/icons/flower.svg',
  sun: '/assets/icons/sun.svg',
  shell: '/assets/icons/shell.svg',
  palm: '/assets/icons/palm.svg',
  wave: '/assets/icons/wave.svg',
  boat: '/assets/icons/boat.svg',
  fish: '/assets/icons/fish.svg',
  chair: '/assets/icons/chair.svg',
  lighthouse: '/assets/icons/lighthouse.svg',
  kite: '/assets/icons/kite.svg',
} as const;

export type IconName = keyof typeof ICONS;

/** RSVP deadline, rendered as the deadline pill on /rsvp, formatted per locale. */
export const RSVP_DEADLINE = new Date(WEDDING.rsvpDeadline);

/** When each event is. Single source of truth for the RSVP flow, formatted per
 *  locale at render time so EN and PT-BR can never drift. The homepage
 *  schedule carries the same dates as `dateLabel` strings in
 *  src/content/events/**; change both together. */
export const EVENT_DATES = Object.fromEntries(
  WEDDING.events.map((e) => [e.key, new Date(e.date)]),
) as Record<EventKey, Date>;

/** Icon per event, from the config. */
export const EVENT_ICONS = Object.fromEntries(
  WEDDING.events.map((e) => [e.key, ICONS[e.icon as IconName]]),
) as Record<EventKey, string>;

/** ---------------------------------------------------------------------------
 *  Where each locale's RSVP page lives.
 *
 *  `/rsvp` is deliberately UNPREFIXED: it is the URL in every personal link,
 *  so it can never move. Portuguese is served at the co-equal `/pt-br/rsvp`,
 *  and guests are routed there for themselves: the island follows the
 *  household's stored RSVP_Language, or an explicit ?lang=.
 *  --------------------------------------------------------------------------- */
export const RSVP_PATH: Record<Locale, string> = {
  en: '/rsvp',
  'pt-BR': '/pt-br/rsvp',
};

/** The same routes with the language pinned, for the manual toggle. ?lang= tells
 *  the island a human chose this, so it must not redirect them back. */
export const RSVP_LANG_PATH: Record<Locale, string> = {
  en: '/rsvp?lang=en',
  'pt-BR': '/pt-br/rsvp?lang=pt-BR',
};

/** mailto: link for the "message us" help paths, with a prefilled subject. */
export function contactHref(subject: string): string {
  return `mailto:${WEDDING.contact.email}?subject=${encodeURIComponent(subject)}`;
}
