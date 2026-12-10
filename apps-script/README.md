# apps-script/: the RSVP Google Apps Script Web App

> **Run this against a COPY of a sheet first.** `File → Make a copy`, rename it
> to include the word **Copy** or **Test** (setup.gs refuses to run on a sheet
> that doesn't look like a copy), and only point a live site at it when you're
> happy with it.

This folder holds the **container-bound** Apps Script that fronts a guest-list
Google Sheet and powers the gated, guest-list-keyed RSVP. "Container-bound"
means the script lives **inside** the spreadsheet (`Extensions → Apps Script`),
runs **as the owner**, and writes via `SpreadsheetApp`: no service account, no
Cloud project, no API keys.

| File | Purpose |
|------|---------|
| `Code.gs` | The Web App. `doGet(?t=)` returns one household's data (un-invited events omitted); `doPost` (text/plain) validates, clamps, upserts and logs. Optional admin `doGet(?admin=)`. Routes `?photos=1` and `{action:'uploadPhoto'}` to `photos.gs`, and `{action:'requestLink'}` to `link-request.gs`. Holds the `SEND_EMAILS` switch. |
| `setup.gs` | One-time, **non-destructive** setup: Guest_IDs, the `RSVP` + hidden `RSVP_Log` tabs, entitlements, tokens. Re-runnable. |
| `test-guests.gs` | Seeds five labeled "ZZ TEST" households (solo, +1, family, two kids, the lot), logs their links, and removes them again. |
| `link-request.gs` | "Email me my RSVP link". Always answers `{ok:true}` so it can't be used to discover who is invited. |
| `photos.gs` | Guest/couple photo uploads to Google Drive (token-gated, moderated). Creates its own folders; no IDs in code. |
| `photo-notify.gs` | Hourly digest when guest photos are waiting for approval. |

## Outbound email is OFF by default

Three things in this folder *can* send email: the couple's RSVP notification
(`Code.gs`), the link request (`link-request.gs`) and the photo digest
(`photo-notify.gs`). All three go through `_sendOrLog_` in `Code.gs`, which
only sends when the Script Property **`SEND_EMAILS`** is exactly `true`.
Unset, every would-be email is written to the execution log as a dry run.
The couple notification additionally needs **`NOTIFY_EMAIL`** set.

## Deploy steps

1. **Make a sheet.** Create a blank Google Sheet named e.g. "Wedding RSVP Copy".
   Rename the first tab to **`Guests`** and import `demo/guests.csv`
   (`File → Import → Upload → Replace current sheet`). The columns setup.gs
   reads are `Name`, `Guest Role`, `Email`, `Language`, `Immediate Family`,
   `Allowed +1`, `Allowed Children` and the optional `Invited_<Event>`
   overrides. `Phone`, `Household`, `Demo_Token` and `Demo_Note` are ignored.
2. **Open the bound editor:** `Extensions → Apps Script`. Add one file per
   `.gs` file in this folder and paste each in. They share one global scope, so
   keep them in the same project. (`photos.gs` and `link-request.gs` must be
   present: `Code.gs` calls into them.)
3. **Set your domain:** in `setup.gs`, set `DISTRIBUTION_BASE` to your site's
   `/rsvp` URL. In `link-request.gs`, set `COUPLE_NAMES`.
4. **Run `runFullSetup`** and grant the scopes. It adds `Guest_ID`, creates the
   `RSVP` tab, normalizes entitlements, sets the four `Invited_*` flags and
   writes a fresh random token per guest. Only `sha256(token)` is stored as the
   lookup key; the plaintext token lives only in the `RSVP_Link` cell.
   **Review `Invited_RehearsalDinner` by hand**: the family-only gate must be
   exact.
5. **(Optional) Script Properties** (`Project Settings → Script Properties`):
   `ADMIN_TOKEN` (enables the aggregate `?admin=` endpoint), `NOTIFY_EMAIL`,
   `SEND_EMAILS`. Leave them unset and nothing is exposed or sent.
6. **Deploy a versioned Web App:** `Deploy → New deployment → Web app`,
   *Execute as: Me*, *Who has access: Anyone* (the token is the credential).
   Copy the `/exec` URL. For later code changes use `Manage deployments → Edit
   → New version` so the URL stays the same.
7. **Wire the site:** set `RSVP_WEBAPP_URL=<the /exec URL>` as a server-only
   env var (never `PUBLIC_`). The browser only ever talks to `/api/rsvp`.
8. **Test** from your deployed origin with the links `test-guests.gs` logs:
   normal household, family-only event, no +1, child-cap overflow (server
   clamps), resubmit, bad token. Then run `removeTestGuests`.

**Photo uploads (optional):** run `setupPhotoFolders` once (creates three
Drive folders and a couple upload key, all stored in Script Properties), then
publish a new version. Approve guest photos by moving them from *Pending* to
*Approved*, or run `approveAllPending`.

## API contract

**`GET ?t=<token>`**
```json
{
  "ok": true,
  "household": { "primaryName": "Guest One", "primaryGuestId": "G00001" },
  "language": "en",
  "entitlements": {
    "events": { "beachPicnic": true, "ceremonyReception": true, "dayAfterBrunch": true },
    "plusOneAllowed": 1,
    "childrenAllowed": 2
  },
  "current": {
    "status": "Opened",
    "perEvent": { "beachPicnic": "", "ceremonyReception": "yes", "dayAfterBrunch": "" },
    "companions": [{ "name": "Guest One Partner", "type": "adult", "perEvent": { "ceremonyReception": "yes" } }],
    "dietary": "", "songRequest": "", "notes": ""
  }
}
```
Un-invited events are **omitted** from `entitlements.events` and
`current.perEvent`, so a guest never learns a family-only event exists.
Errors return HTTP 200 with `{ "ok": false, "error": "invalid_token" }` (also
`missing_token`, `rate_limited`, `server_error`).

**`POST`** (`Content-Type: text/plain;charset=utf-8`, no custom headers, so no
CORS preflight):
```json
{
  "token": "…",
  "language": "pt-BR",
  "perEvent": { "ceremonyReception": "yes", "beachPicnic": "no" },
  "companions": [{ "name": "Guest One Partner", "type": "adult", "perEvent": { "ceremonyReception": "yes" } }],
  "dietary": "Vegetarian", "songRequest": "…", "notes": "…"
}
```
Lock, resolve by `sha256(token)`, **re-validate and clamp** (reject
un-invited events; clamp adults to `plusOneAllowed`, children to
`childrenAllowed`, child ages to 0-17; neutralize leading `= + - @` so guest
text is never run as a formula), idempotent upsert, append to `RSVP_Log`:
```json
{ "ok": true, "status": "Submitted", "savedAt": "2027-…Z", "adjustments": ["children_clamped"] }
```
Always HTTP 200; branch on `ok`.

`scripts/rsvp-mock-backend.py` implements the same contract and the same
clamp rules locally (tested in `tests/test_mock_backend.py`).

## Hard rules

- **Additive only.** Never reorder or rename existing sheet columns; the
  parallel `RSVP` tab keyed by `Guest_ID` holds all new fields.
- **Never trust the client.** The form's gating is UX only; the server decides.
- **Tokens are bearer secrets.** Only the hash is a lookup key.
- **`RSVP_Log` carries no contact details**: only answers and the token hash.
