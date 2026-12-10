/* ============================================================================
   src/config/wedding.ts: the ONE file to edit to make this site yours.

   Couple, date, venue, events, languages, contact and theme tokens all live
   here. No component names the couple or the venue directly; they read this
   file. Guest-facing prose lives per locale in src/i18n/*.ts and
   src/content/**, which you rewrite in your own words.

   This file is dependency-free on purpose: tailwind.config.mjs imports the
   theme tokens from it, and so does the Astro build.

   Everything below is INVENTED demo data: Shelly & Ignacius are not real people,
   and "The Glasshouse, Harbor Hill" is not a real venue.
   ============================================================================ */

export const WEDDING = {
  /** The two names, in the order they appear everywhere. */
  couple: { first: 'Shelly', second: 'Ignacius' },
  /** Hashtag in the footer. Empty string hides it. */
  hashtag: '#ShellyAndIgnacius',

  /** Public site origin. Used for canonical URLs, hreflang and the links
   *  setup.gs writes into the guest sheet. Replace with your own domain. */
  siteUrl: 'https://wedding.example',

  /** IANA time zone the events happen in, and the short label shown after
   *  times. Every date on the site is formatted in this zone. */
  timeZone: 'America/New_York',
  timeZoneLabel: 'ET',

  /** The main event. `start` is the ceremony start (drives the countdown). */
  date: {
    start: '2027-09-18T16:45:00-04:00',
    /** Short form for the hero and footer. */
    short: '09.18.27',
  },

  venue: {
    name: 'The Glasshouse',
    area: 'Harbor Hill',
    city: 'Seaview',
    /** A maps link. Leave '' to hide the "View on map" link. */
    mapUrl: '',
  },

  /** Reply-by date, shown on the RSVP page. */
  rsvpDeadline: '2027-07-01T12:00:00-04:00',

  /** Is RSVP collection open? The demo ships open so the mock backend works
   *  out of the box. Env vars can open it on a closed build (see
   *  src/lib/rsvp-gate.ts). */
  rsvpLive: true,

  /** Where guests reach the couple. Shown on the RSVP help links. */
  contact: {
    email: 'hello@wedding.example',
  },

  /** Optional outbound links. '' hides the button. */
  links: {
    registry: '',
    playlist: '',
  },

  /** Locales. The first is the default. Both are URL-prefixed (/en/, /pt-br/). */
  locales: ['en', 'pt-BR'] as const,
  htmlLang: { en: 'en-US', 'pt-BR': 'pt-BR' },

  /** The gated events, in schedule order. `key` is the stable wire key the
   *  RSVP API and the Apps Script columns use (Invited_<Key>, Resp_<Key>).
   *  Add or rename an event here AND in apps-script/Code.gs EVENTS AND in
   *  apps-script/setup.gs RSVP_HEADERS; the labels live in src/i18n/rsvp.ts. */
  events: [
    { key: 'beachPicnic', date: '2027-09-16T12:00:00-04:00', icon: 'umbrella' },
    { key: 'rehearsalDinner', date: '2027-09-17T12:00:00-04:00', icon: 'glass' },
    { key: 'ceremonyReception', date: '2027-09-18T12:00:00-04:00', icon: 'flower' },
    { key: 'dayAfterBrunch', date: '2027-09-19T12:00:00-04:00', icon: 'sun' },
  ],

  /** Theme tokens. tailwind.config.mjs reads these; components only ever use
   *  the token names (text-brand, bg-paper ...), never hex values. */
  theme: {
    colors: {
      paper: '#ffffff',
      'paper-2': '#f2f1ea',
      card: '#ffffff',
      ink: { DEFAULT: '#1d1f1a', soft: '#5d6157', faint: '#8e9288' },
      line: { DEFAULT: '#e5e6dd', 2: '#f1f2ea' },
      brand: '#d0543c',
      coral: '#d0543c',
      teal: '#2f8a84',
      ocean: '#2d4f8a',
      palm: '#3f7d4e',
      gold: '#d99a2b',
      shell: '#d98ca0',
      sand: '#d8c39a',
    },
    fonts: {
      display: ['"Fraunces"', 'Georgia', 'serif'],
      body: ['"Jost"', '-apple-system', 'system-ui', 'sans-serif'],
      mono: ['"Space Mono"', 'ui-monospace', 'monospace'],
    },
    /** Google Fonts stylesheet for the faces above. */
    fontsCss:
      'https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,500;9..144,700&family=Jost:ital,wght@0,300;0,400;0,500;0,600;1,400&family=Space+Mono:wght@400;700&display=swap',
  },
} as const;

export type WeddingConfig = typeof WEDDING;
export type EventIcon = (typeof WEDDING.events)[number]['icon'];

/** "Shelly & Ignacius" */
export const COUPLE_NAMES = `${WEDDING.couple.first} & ${WEDDING.couple.second}`;
