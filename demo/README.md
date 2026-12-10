# demo/: synthetic guests and the no-Google route

Everything in this folder is invented. Names are "Guest One" ... "Guest Twelve",
emails use the reserved domain `wedding.example`, phones are `+00 0000 00xx`.

| File | What it is |
|------|------------|
| `make_guests.py` | Generates `guests.csv` (12 households covering every RSVP path). |
| `guests.csv` | The generated guest list. Its `Demo_Token` column is the `?t=` token the mock backend accepts; `Demo_Note` says what each row demonstrates. |
| `e2e.mjs` | The end-to-end test: real browser, real form, real `/api/rsvp` proxy, mock backend. |
| `out/` | Created at run time. The mock backend's only output (git-ignored). |

## One-command local route (no Google account)

```bash
npm ci
npx playwright install chromium   # once, for the e2e test and screenshots
npm run test:e2e
```

`npm run test:e2e` starts `scripts/rsvp-mock-backend.py` and `astro dev`,
fills the form at `/rsvp?t=demo` in headless Chromium, then checks
`demo/out/rsvps.json`. It also posts a payload the form would never send (an
uninvited event, an extra adult, five children for a household allowed none
and two) and asserts the server clamped it.

To click around yourself:

```bash
npm run mock                     # terminal 1: mock backend on :8787
cp .env.example .env             # RSVP_WEBAPP_URL=http://127.0.0.1:8787
npm run dev                      # terminal 2: http://localhost:4321/rsvp?t=demo
```

Try `?t=family`, `?t=partial`, `?t=answered`, `?t=long`, `?t=ptbr`,
`?t=bad`. The mock records submissions to `demo/out/rsvps.json`, and
"email me my link" requests to `demo/out/outbox.json` as **dry runs**. Nothing
is ever sent.

## The Google route

1. Create a blank Google Sheet and name it with the word **Copy** in it.
2. Rename the first tab to `Guests` and import `demo/guests.csv` into it.
3. Follow `apps-script/README.md`: paste the `.gs` files, run
   `runFullSetup`, deploy the Web App, and set `RSVP_WEBAPP_URL` to its
   `/exec` URL.

setup.gs mints its own random tokens; the `Demo_Token` column is only for the
mock. Outbound email stays off unless you set `SEND_EMAILS=true` in Script
Properties.

The guest list and demo copy are released under CC BY 4.0 as well as the
repo's MIT license, so you can reuse them in your own demos.
