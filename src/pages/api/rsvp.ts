/* ============================================================================
   /api/rsvp — server-side proxy to the Google Apps Script (GAS) Web App.

   WHY A PROXY: the GAS deployment URL is a SERVER-ONLY secret kept in the
   `RSVP_WEBAPP_URL` env var (NOT prefixed PUBLIC_, so it never enters the
   client bundle). The browser only ever talks to this same-origin endpoint;
   the real GAS URL — and therefore the backend choice — stays hidden and
   swappable.

   This route is on-demand (prerender = false). The Vercel adapter supports
   on-demand server routes even with output:'static' — they deploy as
   serverless functions while the rest of the site stays static.

   FORWARDING RULES (brief §7):
   • GET  ?t=<token>  → forwarded as a query param to GAS doGet.
   • POST text/plain  → forwarded verbatim as the body to GAS doPost, with the
     SAME Content-Type (text/plain;charset=utf-8) and NO custom headers, so the
     request stays CORS-simple end-to-end.
   • `fetch` follows the 302 GAS issues to script.googleusercontent.com
     automatically (redirect:'follow' is the default).
   • GAS always answers HTTP 200 with a JSON {ok:…} body; we relay that JSON.

   // VERIFY against live Vercel + Apps Script docs before production: that the
   // adapter keeps this route on-demand under output:'static', and that
   // server-side fetch follows the GAS 302 to googleusercontent.com.
   ============================================================================ */
import type { APIRoute } from 'astro';

export const prerender = false;

// no-store: this endpoint returns live data (household RSVP + the approved photo
// list). Without it, a browser can cache a GET response — e.g. an early empty/
// errored photo list — and keep serving it, so newly-approved photos never show.
const JSON_HEADERS = {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'no-store, max-age=0',
};

function ok(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: JSON_HEADERS });
}

/** Read the server-only GAS URL; never falls back to a PUBLIC_ var. */
function getWebAppUrl(): string | undefined {
  // import.meta.env is replaced at build; process.env covers runtime on Vercel.
  const fromMeta = (import.meta.env as Record<string, string | undefined>)
    .RSVP_WEBAPP_URL;
  const fromProc =
    typeof process !== 'undefined' ? process.env?.RSVP_WEBAPP_URL : undefined;
  return fromMeta || fromProc;
}

export const GET: APIRoute = async ({ url }) => {
  const webAppUrl = getWebAppUrl();
  if (!webAppUrl) {
    // Graceful: the page can show a "contact us" fallback instead of crashing.
    return ok({ ok: false, error: 'backend_unconfigured' }, 200);
  }

  // Forward all query params (t=<token> for RSVP, photos=1 for the gallery list).
  const target = new URL(webAppUrl);
  url.searchParams.forEach((v, k) => target.searchParams.set(k, v));

  try {
    const res = await fetch(target.toString(), {
      method: 'GET',
      redirect: 'follow', // follow GAS 302 → script.googleusercontent.com
    });
    const text = await res.text();
    // Relay GAS's JSON verbatim. If GAS returned non-JSON (e.g. an auth/HTML
    // error page), wrap it so the client still gets a clean {ok:false}.
    return relay(text);
  } catch (err) {
    return ok({ ok: false, error: 'upstream_unreachable' }, 200);
  }
};

export const POST: APIRoute = async ({ request }) => {
  const webAppUrl = getWebAppUrl();
  if (!webAppUrl) {
    return ok({ ok: false, error: 'backend_unconfigured' }, 200);
  }

  let body: string;
  try {
    body = await request.text();
  } catch {
    return ok({ ok: false, error: 'bad_request' }, 200);
  }

  try {
    const res = await fetch(webAppUrl, {
      method: 'POST',
      // CORS-simple: text/plain, no custom headers → no GAS OPTIONS preflight.
      headers: { 'content-type': 'text/plain;charset=utf-8' },
      body,
      redirect: 'follow',
    });
    const text = await res.text();
    return relay(text);
  } catch (err) {
    return ok({ ok: false, error: 'upstream_unreachable' }, 200);
  }
};

/** Pass GAS JSON straight through; defend against a non-JSON upstream body. */
function relay(text: string): Response {
  try {
    JSON.parse(text); // validate it's JSON
    return new Response(text, { status: 200, headers: JSON_HEADERS });
  } catch {
    return ok({ ok: false, error: 'upstream_bad_response' }, 200);
  }
}
