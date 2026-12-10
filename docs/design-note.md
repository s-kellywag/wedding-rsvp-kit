# Design note

One page on how the look works, so you can restyle without touching logic.

- **Tokens, not values.** Components use token names only (`bg-paper`,
  `text-ink-soft`, `text-brand`, `font-display`). The site palette and fonts
  live in `theme` in `src/config/wedding.ts`; `tailwind.config.mjs` spreads
  them in. The RSVP page has its own page-scoped `rsvp-*` tokens.
- **Accessible coral.** `brand` is decorative. Anything that carries meaning
  on the sand RSVP surface uses `brand-deep` (fills behind cream text, 4.9:1)
  or `brand-ink` (coral text, 6.1:1). Errors are never color alone: they carry
  a `!` badge and words.
- **Coral means chosen.** On the RSVP form, coral marks a selected answer and
  the submit button, nothing else. A question still needing an answer gets an
  ink edge. Yes and No are styled identically so declining is never the lesser
  path.
- **One question per screen.** The form is a stepper sized to sit on the art
  at phone width. Answering an event advances by itself; a review screen at
  the end lets the guest change anything, and a household that already
  replied lands straight on it.
- **PT-BR runs longer.** Portuguese copy is 15-30% longer than English, so
  layouts wrap rather than truncate; the `long` demo token is the worst case.
- **Motion is optional.** The hero icons float and drift away from the cursor
  only when the visitor allows motion and has a pointer.
