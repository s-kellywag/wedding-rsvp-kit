/* ============================================================================
   src/lib/rsvp-gate.ts — is RSVP collection open, and is it announced?

   SERVER-ONLY, and deliberately its own module: it reads `process.env`, which
   must never end up in a client bundle. Import it from .astro files only —
   `lib/site.ts` is imported by the Svelte islands, so this cannot live there.

   THREE STATES, because a soft launch is not a launch:

     1. Closed (default)         /rsvp shows the gate · homepage says "opening soon"
     2. Soft-launched            /rsvp works for anyone holding a personal link ·
                                 homepage STILL says "opening soon", so the other
                                 guests aren't invited to hunt for a link they
                                 haven't been sent
     3. Live (rsvpLive: true in the config)   both open

   State 2 is what you want while testing with a handful of trusted guests: the
   form is only ever reachable with a valid token anyway, so opening it does not
   expose anything — but the homepage button is a public announcement, and that
   should wait for the real send.

   WHY TWO ENV SOURCES: `import.meta.env` is populated from `.env` FILES at build
   time. Vercel (and CI generally) supplies variables as the system environment,
   which arrives in `process.env` instead — and coerced to a BOOLEAN, not the
   string "true". Reading one source, or comparing to a string, fails silently on
   Vercel with the variable correctly set. The same trap is
   documented in src/pages/api/rsvp.ts for RSVP_WEBAPP_URL.
   ============================================================================ */

import { WEDDING } from '../config/wedding';

/** The real switch (`rsvpLive` in src/config/wedding.ts). TRUE = the personal
 *  links work AND the homepage invites everyone to RSVP. The demo ships TRUE. */
const RSVP_COLLECTION_LIVE: boolean = WEDDING.rsvpLive;

/** True when an env var is set to "true", whatever type/case it arrives as. */
function envTrue(name: string): boolean {
  const fromFile = (import.meta.env as Record<string, unknown>)[name];
  const fromSystem = typeof process !== 'undefined' ? process.env?.[name] : undefined;
  return String(fromFile ?? fromSystem ?? '').toLowerCase() === 'true';
}

/** Does /rsvp render the real form?
 *  `RSVP_SOFT_OPEN=true` on production for a soft launch with a few trusted
 *  guests; `RSVP_PREVIEW_OPEN=true` on Vercel's Preview scope for design review. */
export const RSVP_OPEN =
  RSVP_COLLECTION_LIVE || envTrue('RSVP_SOFT_OPEN') || envTrue('RSVP_PREVIEW_OPEN');

/** Does the HOMEPAGE tell everyone RSVPs are open (a live "Open my RSVP" button
 *  rather than a disabled "Opening soon")?
 *
 *  Separate from RSVP_OPEN on purpose: the form is token-gated, so opening it
 *  exposes nothing, whereas the homepage button is a public announcement. Set
 *  `RSVP_ANNOUNCE=true` to announce without a code change — reversible from your
 *  host's env settings (a redeploy applies it). The full launch flips
 *  RSVP_COLLECTION_LIVE and makes both true for good. */
export const RSVP_ANNOUNCED = RSVP_COLLECTION_LIVE || envTrue('RSVP_ANNOUNCE');
