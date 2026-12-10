# Image and font sources

This repo contains **no photographs and no likeness of any real person.** Every
image is either drawn for this kit as SVG code or rendered from that SVG.

| File | Source |
|------|--------|
| `public/assets/icons/*.svg` (umbrella, glass, flower, sun, shell, palm, wave, boat, fish, chair, lighthouse, kite) | Drawn as hand-written SVG for this kit by Claude Code. MIT, like the code. |
| `public/assets/rsvp-art.svg` | Invented harbor-at-sunset scene with a glasshouse, hand-written SVG for this kit by Claude Code. MIT. |
| `public/favicon.svg` | "S&I" monogram, hand-written SVG. MIT. |
| `public/og-image.png` | Rendered by `scripts/make-og-image.mjs` from the config and `rsvp-art.svg` (headless Chromium screenshot). MIT. |
| Gallery and "Our Story" tiles | Not images: CSS color blocks with an icon and a "Photo placeholder" label (`src/components/Gallery.astro`, `Home.astro`). |
| `docs/screenshots/*.png` | Screenshots of this build running against the mock backend with the synthetic guests (`scripts/screenshots.mjs`). MIT. |

Fonts are not bundled. Fraunces, Jost and Space Mono load from Google Fonts at
runtime (SIL Open Font License 1.1), set in `src/config/wedding.ts`.
