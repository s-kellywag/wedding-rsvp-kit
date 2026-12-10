/* ============================================================================
   Content collections (Astro 5 Loader API). DIRECTORY-PER-LOCALE with identical
   slugs: src/content/events/en/wedding.md + src/content/events/pt-BR/wedding.md.
   The glob id is "<locale>/<slug>" (e.g. "pt-BR/wedding"); helpers in
   src/lib/content.ts split that into { locale, slug }.

   ONE Zod schema per collection, shared across locales → a missing/mistyped
   field fails the build. Event *eligibility* is NOT modeled here; it lives in
   the RSVP data layer (apps-script/Code.gs). Content for every event exists in both
   locales regardless of who is invited.
   ============================================================================ */

import { defineCollection, z } from 'astro:content';
import { glob } from 'astro/loaders';

/** Who an event is open to — a CONTENT label (the visible tag), not the
 *  authoritative gate. Server-side entitlement enforcement is the RSVP layer. */
const audience = z.enum(['all', 'selected', 'family', 'everyone']);

const events = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/events' }),
  schema: z.object({
    title: z.string(),
    /** Sort order on the schedule timeline. */
    order: z.number().int(),
    /** Human date label, e.g. "Sat, Sep 18, 2027". */
    dateLabel: z.string().optional(),
    /** Time-of-day label, e.g. "Late afternoon". */
    timeLabel: z.string().optional(),
    venueName: z.string().optional(),
    mapUrl: z.string().url().optional(),
    audience: audience,
    /** Accent token name for this event's tag (matches a Tailwind color
     *  token: coral | teal | ocean | palm | gold | shell). */
    accent: z.enum(['coral', 'teal', 'ocean', 'palm', 'gold', 'shell']),
    /** Set true when details are still placeholders, so the UI can render a
     *  "details to follow" note instead of inventing specifics. */
    detailsPending: z.boolean().default(false),
  }),
});

const faq = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/faq' }),
  schema: z.object({
    question: z.string(),
    order: z.number().int(),
  }),
});

export const collections = { events, faq };
