/* ============================================================================
   src/lib/rsvp.ts — typed client helpers for the RSVP API.

   The browser only ever talks to the same-origin /api/rsvp proxy (which hides
   the backend URL). These types mirror the API contract in apps-script/Code.gs
   and scripts/rsvp-mock-backend.py.
   Both calls resolve to a parsed JSON object; the API ALWAYS returns HTTP 200,
   so callers branch on the `ok` field, not the HTTP status.
   ============================================================================ */

import type { Locale } from '../i18n/config';
import { TOKEN_KEY } from './photos';
import { WEDDING } from '../config/wedding';

/** The gated events, by their stable wire key (from src/config/wedding.ts). */
export type EventKey = (typeof WEDDING.events)[number]['key'];

export const EVENT_KEYS: EventKey[] = WEDDING.events.map((e) => e.key);

/** A single yes/no/blank answer. Blank = not yet answered. */
export type YesNo = 'yes' | 'no' | '';

/** A +1 or child in the household's party. */
export interface Companion {
  name: string;
  type: 'adult' | 'child';
  /** Child's age in years (children only; omitted for adults). */
  age?: number;
  /** Per-event attendance; keys restricted to invited events. */
  perEvent: Partial<Record<EventKey, YesNo>>;
}

/* ---- GET ?t= response ---------------------------------------------------- */

export interface HouseholdEntitlements {
  /** Present keys = invited events ONLY. Un-invited events are omitted. */
  events: Partial<Record<EventKey, true>>;
  /** 0 or 1 — server clamps adults to this. */
  plusOneAllowed: number;
  /** 0–3 — server clamps children to this. */
  childrenAllowed: number;
}

export interface HouseholdCurrent {
  status: string; // Not Sent | Sent | Opened | Submitted | Declined-All
  perEvent: Partial<Record<EventKey, YesNo>>;
  companions: Companion[];
  dietary: string;
  songRequest: string;
  notes: string;
}

export interface RsvpGetSuccess {
  ok: true;
  household: { primaryName: string; primaryGuestId: string };
  language: Locale;
  entitlements: HouseholdEntitlements;
  current: HouseholdCurrent;
}

export interface RsvpError {
  ok: false;
  error: string; // missing_token | invalid_token | backend_unconfigured | …
  detail?: string;
}

export type RsvpGetResult = RsvpGetSuccess | RsvpError;

/* ---- POST request + response --------------------------------------------- */

export interface RsvpSubmitPayload {
  token: string;
  language: Locale;
  perEvent: Partial<Record<EventKey, YesNo>>;
  companions: Companion[];
  dietary: string;
  songRequest: string;
  notes: string;
}

export interface RsvpSubmitSuccess {
  ok: true;
  status: 'Submitted' | 'Declined-All';
  savedAt: string;
  /** Non-fatal server clamps (e.g. "children_clamped"). */
  adjustments: string[];
}

export type RsvpSubmitResult = RsvpSubmitSuccess | RsvpError;

/* ---- Calls --------------------------------------------------------------- */

const API_PATH = '/api/rsvp';

/** How long to wait before giving up on a request.
 *
 *  Apps Script cold-starts, and the serverless proxy in front of it has its own
 *  limit, so a request can stall. WITHOUT a timeout the promise may never settle
 *  and the UI sits on "Sending…" for ever with no way out — which is worse than
 *  an error, because the guest can't tell whether their answers were saved. On a
 *  timeout the caller gets a normal {ok:false} and can retry. */
const REQUEST_TIMEOUT_MS = 20_000;

/** fetch + an abort timer. Returns the response, or throws AbortError. */
async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  ms = REQUEST_TIMEOUT_MS,
): Promise<Response> {
  // AbortSignal.timeout() would be neater but isn't in older mobile Safari, and
  // guests often open links in a chat app's in-app browser.
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

/** Fetch the household's gated data for a token. Never throws on HTTP status. */
export async function fetchHousehold(token: string): Promise<RsvpGetResult> {
  try {
    const res = await fetchWithTimeout(`${API_PATH}?t=${encodeURIComponent(token)}`, {
      method: 'GET',
      headers: { accept: 'application/json' },
    });
    return (await res.json()) as RsvpGetResult;
  } catch (e) {
    // Both are retryable and neither is the guest's fault.
    return { ok: false, error: isAbort(e) ? 'timeout' : 'network_error' };
  }
}

/**
 * Submit (or update) an RSVP.
 *
 * CRITICAL: the body is sent as text/plain with NO custom headers so the
 * request stays CORS-simple all the way to GAS (no OPTIONS preflight). Do NOT
 * set content-type: application/json here — that would trigger a preflight GAS
 * can't answer once this ever talks to GAS directly.
 */
export async function submitRsvp(
  payload: RsvpSubmitPayload,
): Promise<RsvpSubmitResult> {
  try {
    const res = await fetchWithTimeout(API_PATH, {
      method: 'POST',
      headers: { 'content-type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload),
    });
    const text = await res.text();
    try {
      return JSON.parse(text) as RsvpSubmitResult;
    } catch {
      // Non-JSON (e.g. a 403/500 HTML page) — surface the status + a snippet so
      // the failure is diagnosable instead of a blank "network_error".
      return { ok: false, error: 'http_' + res.status, detail: text.slice(0, 160).replace(/\s+/g, ' ') };
    }
  } catch (e) {
    /* A timeout is NOT proof the RSVP failed to save — the write may have landed
       and only the reply been lost. The copy says "try again", and a resubmit
       upserts the same household row rather than duplicating it. */
    return {
      ok: false,
      error: isAbort(e) ? 'timeout' : 'network_error',
      detail: String(e),
    };
  }
}

/** True for an aborted (timed-out) request. */
function isAbort(e: unknown): boolean {
  return !!e && typeof e === 'object' && (e as { name?: string }).name === 'AbortError';
}

/**
 * Ask for the household's personal link to be emailed to `email`.
 *
 * The server ALWAYS answers ok:true — matched, not matched, rate-limited or
 * broken — so this can't be used to discover who's on the guest list. The only
 * failure this reports is not reaching the server at all, so the UI can say
 * "try again" rather than claiming an email is on its way when nothing was sent.
 */
export async function requestRsvpLink(
  email: string,
  language: Locale,
): Promise<{ ok: boolean }> {
  try {
    const res = await fetchWithTimeout(API_PATH, {
      method: 'POST',
      headers: { 'content-type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action: 'requestLink', email, language }),
    });
    const text = await res.text();
    try {
      return { ok: !!(JSON.parse(text) as { ok?: boolean }).ok };
    } catch {
      return { ok: false };
    }
  } catch {
    return { ok: false };
  }
}

/**
 * The household token for this visit (client-side only).
 *
 * Read from `?t=` and REMEMBERED, so a later tokenless visit still recognizes
 * the guest instead of dead-ending on "go and find the link we sent you". That
 * matters because the homepage's "Open my RSVP" button goes to /rsvp with no
 * token.
 *
 * Same storage key as the photo uploader (lib/photos.ts) because it's the same
 * token — so using either link teaches the site who you are for both.
 *
 * Trade-off worth knowing: on a SHARED device the last person to open their
 * link is who the site assumes you are. The form greets them by name and the
 * "this isn't me" card sits underneath, which is how the uploader handles it
 * too — but it's why we never auto-submit anything.
 */
export function tokenFromLocation(): string | null {
  if (typeof window === 'undefined') return null;
  let token = new URLSearchParams(window.location.search).get('t');
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else token = localStorage.getItem(TOKEN_KEY);
  } catch {
    /* storage blocked (private mode) — fall back to the URL only */
  }
  return token;
}
