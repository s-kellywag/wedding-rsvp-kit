# Wedding RSVP Kit

> **About this repo:** a de-identified, generally adoptable version of a real wedding site. Guests, the couple, venues and photos are replaced with invented ones, and the couple, events and guest list are set in config and a spreadsheet so any couple can adopt it.

A bilingual (English + Brazilian Portuguese) wedding website where every
household gets a **private RSVP link**. The link shows only the events that
household is invited to, asks for a +1 or children only when the invitation
allows them, and the server enforces those limits no matter what the browser
sends. The backend is a Google Apps Script on the guest-list spreadsheet the
couple already keeps, so there is no database to run. It is for couples (or
the friend who builds their site) whose guests speak two languages and whose
invitations differ per family.

This is a public-safe copy of a real wedding site. The couple, **Shelly &
Ignacius**, the venue, **The Glasshouse, Harbor Hill**, and all twelve guest
households are invented, and every image is a placeholder or drawn for the
kit.

| Home (EN, 1166px) | RSVP form (PT-BR, phone) | Already answered (EN) |
|---|---|---|
| ![Home page in English](docs/screenshots/home-en.png) | ![RSVP form in Portuguese](docs/screenshots/rsvp-form-pt.png) | ![Prefilled review screen with Update RSVP](docs/screenshots/rsvp-answered-en.png) |

More in [`docs/screenshots/`](docs/screenshots/): the schedule, the party
step with a +1 and a child, and the desktop RSVP layout. All were taken from
this build running against the mock backend (`npm run screenshots`).

## Quick start (mock backend, no Google account)

Needs Node 20+ (22 recommended, see `.nvmrc`) and `python3`.

```bash
git clone <this repo> wedding-rsvp-kit && cd wedding-rsvp-kit
npm ci
npm run build                      # runs the i18n parity check, then astro build
npx playwright install chromium    # once, for the e2e test and screenshots (shared Playwright cache)
npm test                           # mock-backend unit tests + the end-to-end test
```

To click through it yourself:

```bash
npm run mock                       # terminal 1: mock backend on 127.0.0.1:8787
cp .env.example .env               # RSVP_WEBAPP_URL=http://127.0.0.1:8787
npm run dev                        # terminal 2
open http://localhost:4321/rsvp?t=demo   # or paste it into a browser
```

In `npm run dev`, Astro answers the unprefixed pages (`/rsvp`, `/share`, `/wedding-party`) with a 404
status because of the i18n routing setting, although they render normally. The built site serves them
as ordinary pages. The request the form sends to `/api/rsvp` is shown in `demo/e2e.mjs`.

Demo tokens: `demo` (everything), `family`, `partial`, `answered`, `long`,
`ptbr`, `solo`, `plusone`, `kids`, `rehearsal`, `solo-pt`, `wedding-only`,
and anything starting with `bad`. See [`demo/README.md`](demo/README.md).

The mock writes only to `demo/out/` (git-ignored). It never sends email or
messages; "email me my link" requests are logged there as dry runs.

## Architecture

```mermaid
flowchart LR
  G["Guest opens<br/>/rsvp?t=token"] --> P["Astro page<br/>(static) + Svelte<br/>RSVP island"]
  P -- "GET / POST text/plain" --> API["/api/rsvp<br/>server proxy<br/>(hides backend URL)"]
  API -- "RSVP_WEBAPP_URL" --> GAS["Apps Script Web App<br/>Code.gs"]
  GAS --> S[("Google Sheet<br/>Guests + RSVP tabs<br/>+ hidden RSVP_Log")]
  API -. "local dev / tests" .-> M["Mock backend<br/>scripts/rsvp-mock-backend.py"]
  M -.-> O[("demo/out/*.json")]
  subgraph Build
    C["src/config/wedding.ts"] --> P
    I["i18n parity check<br/>scripts/i18n-parity.mjs"] -->|fails build if a key, file or page is missing in one language| P
  end
```

- **Token, not login.** Each guest row gets a random token (two UUIDs,
  about 244 bits). Only `sha256(token)` is used as the lookup key; the
  plaintext lives only in the `RSVP_Link` cell the couple sends out.
- **Entitlements are server-side.** `doGet` returns only the invited events
  (an uninvited family-only event is never even named). `doPost` re-validates
  everything: answers for uninvited events are dropped, adults are clamped to
  `plusOneAllowed`, children to `childrenAllowed`, ages to 0-17, and free text
  is neutralized against spreadsheet formula injection. Clamps are reported
  back as `adjustments` so the form can tell the guest.
- **The proxy.** The browser only talks to same-origin `/api/rsvp`, which
  forwards to the Apps Script URL held in a server-only env var. Requests are
  `text/plain` with no custom headers, so there is no CORS preflight.
- **Language.** Both locales are URL-prefixed (`/en/`, `/pt-br/`). The RSVP
  link stays `/rsvp?t=…`; if the household's stored language is Portuguese,
  the form moves itself to `/pt-br/rsvp` with the token intact.
- **i18n parity guard.** `npm run build` first runs
  `scripts/i18n-parity.mjs`, which fails the build if any UI string key,
  content file or page exists in one language and not the other (with an
  explicit, checked list of English-only pages).
- **One config file.** `src/config/wedding.ts` holds the couple, date, venue,
  events, languages, contact and theme tokens. Components read it; none of
  them name the couple.

```
src/config/wedding.ts        the one file to edit
src/pages/                   en/, pt-br/, rsvp, share, gallery, api/rsvp.ts
src/components/RSVPForm.svelte   the stepper island (one question per screen)
src/i18n/                    ui.ts + rsvp.ts dictionaries (EN + PT-BR)
src/content/                 events + FAQ, one folder per locale
apps-script/                 the Google Apps Script backend
scripts/rsvp-mock-backend.py the local stand-in, same contract and rules
demo/                        synthetic guests + the end-to-end test
tests/                       unit tests for the server-side rules
```

## Security notes

- Tokens are bearer secrets: anyone holding a link can answer for that
  household, so the form greets the guest by name and offers a "this isn't
  me" path. Leaked tokens can be rotated per row in `setup.gs`.
- No guest data reaches the client beyond the one household the token names.
- "Email me my link" always answers `{ok:true}` and only ever sends to the
  address typed, so it can't be used to find out who is invited.
- All outbound email in the Apps Script is off unless the Script Property
  `SEND_EMAILS` is `true`.
- No secrets are in the repo. Environment variable **names** only:
  `RSVP_WEBAPP_URL` (required for a real backend), and the optional gates
  `RSVP_SOFT_OPEN`, `RSVP_PREVIEW_OPEN`, `RSVP_ANNOUNCE`. Apps Script Script
  Properties: `ADMIN_TOKEN`, `NOTIFY_EMAIL`, `SEND_EMAILS` (all optional).

## How Claude built it

The original site was built for a real wedding between June and October 2026,
in about 86 commits. Honest split of who did what:

- **Claude Design** produced the visual direction: the palette, type, the
  icon style and, later, a restyle of the RSVP page with measured contrast
  fixes. The build mapped it onto the token layer in `tailwind.config.mjs` so
  design changes never touched component logic. (This public copy swaps in a
  new palette, fonts and drawn SVG icons, but keeps the token structure.)
- **Claude Code** built the Astro site, the Svelte RSVP form, the `/api/rsvp`
  proxy, the Apps Script backend, the i18n parity check and the mock backend.
  The work was organized from a written **agent-team spec** that split it
  into roles: a project lead to review deliverables, a "couple proxy" that
  answered fact questions from a source-facts file and was forbidden to
  invent any, builders for architecture, i18n, content in both languages,
  pages and the RSVP backend, and a QA/accessibility role for the final pass
  (WCAG AA, phone widths, language parity, RSVP paths). The commit history
  shows the build and the later fixes; it does not record how strictly each
  wave's review gate was run.
- **The mock backend** let agents test every RSVP path (and screenshot it)
  without ever touching the real guest sheet or a real guest.
- **A Claude artifact** was used to mock up the mood board before it became
  a site page.
- **Humans decided** every fact on the real site (dates, venue, who is invited
  to what, the RSVP deadline) and ran the live RSVP tests on their own
  phones.

This showcase copy was prepared by a Claude Code session: an allowlist export
of the original files, every string and comment rewritten for the invented
couple, a new config file, drawn placeholder images, a synthetic guest list,
a stateful mock with the same clamp rules as `Code.gs`, unit tests, and the
browser end-to-end test. A separate checker agent, which had not written any
of it, then compared the copy against the original line by line for leaks and
paraphrases, and its findings were fixed before publishing.

## Make it yours

1. **Edit `src/config/wedding.ts`:** names, date, time zone, venue, RSVP
   deadline, contact email, registry and playlist links, events and theme.
   The Apps Script can't import it, so also set `DISTRIBUTION_BASE` in
   `apps-script/setup.gs` and `COUPLE_NAMES` in `apps-script/link-request.gs`.
   The long-form wedding date is written out in the `det.lead` and
   `meta.desc` strings in `src/i18n/ui.ts`.
2. **Write your words per locale:** `src/i18n/ui.ts` (site furniture),
   `src/i18n/rsvp.ts` (the RSVP flow), `src/content/events/` and
   `src/content/faq/` (one folder per language, same file names). Run
   `npm run check:i18n` until it passes.
3. **Add photos:** replace the placeholder tiles in
   `src/components/Gallery.astro` and the story tiles in `Home.astro`, and
   record each image's source in `ASSETS.md`. Regenerate the link-preview
   card with `npm run og-image`.
4. **Set up the Sheet:** follow [`apps-script/README.md`](apps-script/README.md)
   (make a copy, import your guest list, run `runFullSetup`, deploy the Web
   App).
5. **Deploy** anywhere Astro supports on-demand routes, and set
   `RSVP_WEBAPP_URL` there. The config ships with the Vercel adapter; swap it
   in `astro.config.mjs` for another host.

Adding or renaming an event touches three places: `events` in the config,
`EVENTS` in `apps-script/Code.gs`, and `RSVP_HEADERS` in
`apps-script/setup.gs` (plus its labels in `src/i18n/rsvp.ts` and a content
file per locale).

## Limits and known issues

- **Two languages, four events, out of the box.** The locale pair (EN +
  PT-BR) and the four event keys are wired through the dictionaries, the
  parity check and the Apps Script columns; changing them is a code change,
  not just config.
- **The invitation sender was dropped.** The original had a 1,200-line
  `invites.gs` that drafted personalized invitation emails and chat-app
  messages from the sheet. It was full of real message text, so it is not in
  this copy; send each household its `RSVP_Link` yourself.
- **Photo uploads** (`/share`, `photos.gs`, `photo-notify.gs`) work against
  any Drive the script owner has (`setupPhotoFolders` creates the folders), but
  this repo only tests them against the mock, which records uploads without
  storing images.
- **Apps Script behavior** (quotas, the 302 redirect to
  `googleusercontent.com`, cold starts) can only be verified from a deployed
  origin; the mock does not reproduce it.
- **Shared devices:** the token is remembered in `localStorage`, so the last
  person to open their link on a device is who the site assumes you are.
- `npm run build` runs on macOS and Linux shells as written (it sets an env
  var inline to turn off Astro telemetry); on Windows use WSL or Git Bash.
- The site loads its fonts from Google Fonts; the e2e test blocks those
  requests so the test stays fully local.
- The `.gs` files are checked here only for syntax (`node --check`); there are
  no automated tests against real Google services.

## License

MIT, see [`LICENSE`](LICENSE). The synthetic guest list and demo copy are also
offered under CC BY 4.0 (see `demo/README.md`). Image sources are listed in
[`ASSETS.md`](ASSETS.md).
