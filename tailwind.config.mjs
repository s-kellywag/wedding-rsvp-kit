/** @type {import('tailwindcss').Config} */

/* ============================================================================
   THEMEABLE TOKEN LAYER.

   All visual values are NAMED SEMANTIC TOKENS. Components reference these
   tokens only (e.g. `text-ink`, `bg-paper`, `text-brand`, `font-display`) and
   never hard-code hex/px/font literals. To restyle the site, edit the `theme`
   block in src/config/wedding.ts (site palette + fonts) or the RSVP-page
   tokens below, not the markup or logic.
   ============================================================================ */
import { WEDDING } from './src/config/wedding.ts';

export default {
  content: ['./src/**/*.{astro,html,js,jsx,md,mdx,svelte,ts,tsx}'],
  theme: {
    extend: {
      colors: {
        // Site palette from src/config/wedding.ts.
        ...WEDDING.theme.colors,

        /* --------------------------------------------------------------------
           Two accessible coral shades (Claude Design RSVP restyle §6). The base
           `brand` fails AA on sand — 3.3:1 as text, 3.5:1 behind white type —
           so it is now decorative only. These replace it for anything that
           carries meaning, and the rest of the site should adopt them when it
           gets the same sweep.
           -------------------------------------------------------------------- */
        'brand-deep': '#bf3a27', // fills behind cream type — 4.9:1
        'brand-ink': '#a8321f', // coral TEXT + links on sand — 6.1:1
        'brand-hover': '#ca412f', // hover — as light as AA allows behind cream (4.6:1)
        'brand-press': '#a5301f', // the pressed / in-flight button
        cream: '#fbf7ec', // type on any coral fill — 5.1:1 on brand-deep

        /* --------------------------------------------------------------------
           RSVP restyle palette — `rsvp-*` is deliberately page-scoped. The
           sunset art needs a sand page and warm-white cards, which is
           NOT what the rest of the site is built on, so these sit alongside the
           existing surface tokens rather than replacing them. When the homepage
           gets the same treatment, these values become the site defaults and
           the prefix goes away.
           -------------------------------------------------------------------- */
        'rsvp-paper': '#f4f1e8', // page surface (warm sand)
        'rsvp-paper-2': '#efe9dc', // second surface — helper cards
        'rsvp-card': '#fffdf8', // card surface (warm white, never pure white)
        'rsvp-ink': '#241f1a', // warm near-black
        'rsvp-ink-soft': '#5f574c', // secondary copy — 7.0:1 on rsvp-paper
        'rsvp-ink-faint': '#948b7d', // placeholders ONLY, never meaning
        'rsvp-line': '#e2dac9', // hairlines + dividers
        'rsvp-line-2': '#cfc4ae', // ALL card + input borders (at 1.5px)
        'rsvp-pill-line': '#d8cdb7', // the unselected radio pill's edge

        /* Sunset ramp, for the RSVP page art. */
        peach: '#f8b296', // the band's placeholder color before it loads
        // The artwork's one blue. Kept for the eventual site-wide sweep (it is
        // meant to retire the teal/ocean pair) but NOT used on /rsvp — filling
        // the photo CTA with it fails AA both ways round; see the note in
        // RsvpShareCta.svelte.
        bay: '#4f7597',

        /* Advisory surface — the deadline pill and the party-size clamp note. */
        note: '#fbefd8',
        'note-line': '#e8c98b',
        'note-ink': '#5f4a22', // 7.4:1 on note
        'note-badge': '#8a6418', // the `?` badge glyph

        /* Error surface — never the only signal; always with `!` and words. */
        'err-bg': '#fbeae6',
        'err-line': '#e3b3a9',
        'err-ink': '#7a2617', // 8.2:1 on err-bg

        /* "Not yet" rather than "broken" — the gated control's dashed edge. */
        'quiet-line': '#c3b79f',
        'sending-ink': '#f6d9d2', // label on the in-flight button

        /* Neutral badge for the "briefly unavailable" state. */
        mist: '#e4ebf1',
        'mist-line': '#a9bccc',

      },
      fontFamily: {
        display: [...WEDDING.theme.fonts.display],
        body: [...WEDDING.theme.fonts.body],
        mono: [...WEDDING.theme.fonts.mono],
      },
      letterSpacing: {
        eyebrow: '.34em',
        label: '.16em',
        legend: '.18em', // RSVP card legends
        action: '.22em', // the RSVP submit button
      },
      fontSize: {
        // The RSVP h1 sits above a 215px artwork band, so it runs tighter than
        // the site's .section-h ramp.
        'rsvp-h1': 'clamp(40px, 13vw, 56px)',
        'rsvp-action': '15px', // the submit label
        'rsvp-copy': '15px', // secondary copy in the RSVP helper cards
        'rsvp-badge': '17px', // the ? / ! state badges
        'rsvp-micro': '13px', // small mono: loading label, select chevron, error `!`
      },
      maxWidth: {
        container: '1160px',
      },
      spacing: {
        'section-y': 'clamp(64px, 9vw, 120px)',
        pad: 'clamp(20px, 5vw, 64px)',
      },
      borderRadius: {
        card: '18px',
        pill: '40px',
      },
      boxShadow: {
        card: '0 10px 30px rgba(28, 24, 19, 0.07)',
        'card-hover': '0 18px 40px rgba(28, 24, 19, 0.08)',
        btn: '0 8px 20px rgba(223, 79, 61, 0.26)',

        /* RSVP restyle: a printed-paper edge, not a glow. */
        'rsvp-card': '0 2px 0 #efe7d6',
        'rsvp-card-attn': '0 2px 0 #dfd6c2', // under a card that needs an answer
        'rsvp-btn': '0 3px 0 #8f2a1b', // the raised coral edge (a darker brand-deep), pressed on :active
        'rsvp-pill': 'inset 0 1px 0 #ffffff', // the unselected pill's paper highlight
        /* Lifts the content sheet off the artwork behind it (the value is Claude
           Design's own `page` shadow from §1). */
        'rsvp-page': '0 18px 40px -24px rgba(36,31,26,.45)',
      },
      backgroundImage: {
        /* Soft two-stop wash so an unselected pill reads as paper, not a block. */
        'rsvp-pill-rest': 'linear-gradient(180deg,#fffdf8 0%,#faf5ea 100%)',
        /* The cross-stitch seam — a 2px dashed rule that repeats down the page. */
        'rsvp-seam': 'repeating-linear-gradient(90deg,#cfc4ae 0 6px,transparent 6px 12px)',
      },
      keyframes: {
        'fade-in-up': {
          '0%': { opacity: '0', transform: 'translateY(16px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        /* The three loading dots. Reduced-motion is handled globally in
           global.css, which flattens all animation to 0.001ms. */
        'rsvp-dot': {
          '0%, 100%': { opacity: '0.35' },
          '50%': { opacity: '1' },
        },
      },
      animation: {
        'fade-in-up': 'fade-in-up 0.6s ease-out forwards',
        'rsvp-dot': 'rsvp-dot 1.2s ease-in-out infinite',
      },
    },
  },
  plugins: [],
};
