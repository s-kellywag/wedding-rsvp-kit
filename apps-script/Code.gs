/* ============================================================================
   Code.gs: Wedding RSVP Kit Web App (container-bound to the guest sheet)

   This script fronts the couple's Google Sheet and powers the
   guest-list-keyed, entitlement-gated RSVP. It is CONTAINER-BOUND:
   open the sheet → Extensions → Apps Script, and this file lives there.

   ── HARD RULES (do not relax) ──────────────────────────────────────────────
   • Never trust the client. Every event/+1/child value is RE-VALIDATED and
     CLAMPED server-side against the household's stored entitlements.
   • doGet returns ONLY the requesting household's data, with un-invited events
     OMITTED entirely (a non-family guest never learns the rehearsal dinner
     exists).
   • Tokens are bearer secrets. Only sha256(token) is ever stored; the plaintext
     token arrives in the request and is hashed, never written back.
   • doPost is CORS-simple: the client sends Content-Type text/plain with NO
     custom headers, so GAS never needs to answer an OPTIONS preflight.
   • GAS always returns HTTP 200; callers branch on the JSON `ok` field. fetch
     transparently follows the 302 to script.googleusercontent.com.

   DEPLOY: Execute as: Me · Who has access: Anyone · VERSIONED (see README.md).
   Run setup.gs ONCE first (against a COPY of the sheet).

   // VERIFY against live developers.google.com/apps-script docs before
   // production: ContentService MimeType, LockService timeouts, CacheService
   // limits, Utilities.computeDigest signature, and current Web-App CORS /
   // 302-redirect behavior. The research run had no web access.
   ============================================================================ */

/* ---- Shared constants. MUST match setup.gs. ------------------------------ */
var CONTACTS_TAB = 'Guests';
var RSVP_TAB = 'RSVP';

/* The five statuses the dashboard funnel accepts, keyed by their lower-cased
   form so a hand-typed variant maps back to the canonical spelling. */
var RSVP_STATUS_CANON = {
  'not sent': 'Not Sent',
  'sent': 'Sent',
  'opened': 'Opened',
  'submitted': 'Submitted',
  'declined-all': 'Declined-All',
};
var LOG_TAB = 'RSVP_Log';

// The four gated events. `key` is the stable wire/column suffix; `invitedCol`
// and `respCol` are the RSVP-tab header names.
var EVENTS = [
  { key: 'beachPicnic',        invitedCol: 'Invited_BeachPicnic',        respCol: 'Resp_BeachPicnic' },
  { key: 'rehearsalDinner',    invitedCol: 'Invited_RehearsalDinner',    respCol: 'Resp_RehearsalDinner' },
  { key: 'ceremonyReception',  invitedCol: 'Invited_CeremonyReception',  respCol: 'Resp_CeremonyReception' },
  { key: 'dayAfterBrunch',     invitedCol: 'Invited_DayAfterBrunch',     respCol: 'Resp_DayAfterBrunch' },
];

var VALID_LANGS = { 'en': true, 'pt-BR': true };

// Throttle: max submissions per token per window (CacheService is best-effort).
var THROTTLE_MAX = 8;
var THROTTLE_WINDOW_SEC = 60;

/* ============================================================================
   doGet — token resolution OR optional admin roll-up.
   ============================================================================ */
function doGet(e) {
  try {
    var params = (e && e.parameter) || {};

    // Public photo-gallery list (no token needed).
    if (params.photos != null) {
      return _json_(_listApprovedPhotos_());
    }

    // Optional admin endpoint, guarded by ADMIN_TOKEN in Script Properties.
    if (params.admin != null) {
      return _handleAdmin_(params.admin);
    }

    var token = params.t;
    if (!token) return _json_({ ok: false, error: 'missing_token' });

    var tokenHash = _sha256Hex_(token);
    var ctx = _resolveHousehold_(tokenHash);
    if (!ctx) return _json_({ ok: false, error: 'invalid_token' });

    // Mark "Opened" if still in an earlier status (best-effort; no lock needed
    // for a status nudge — a submit will overwrite it authoritatively).
    _markOpenedBestEffort_(ctx);

    return _json_(_buildHouseholdView_(ctx));
  } catch (err) {
    return _json_({ ok: false, error: 'server_error', detail: String(err) });
  }
}

/* ============================================================================
   doPost — validate, clamp, upsert, log. Always HTTP 200 + JSON.
   ============================================================================ */
function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    // text/plain body → JSON. (No preflight; GAS exposes the raw body in
    // e.postData.contents regardless of the declared text/plain type.)
    var payload;
    try {
      payload = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    } catch (parseErr) {
      return _json_({ ok: false, error: 'bad_request' });
    }

    // Photo upload (token-gating happens inside the handler).
    if (payload.action === 'uploadPhoto') {
      return _handlePhotoUpload_(payload);
    }

    // "Email me my RSVP link" — no token, by definition (see link-request.gs).
    if (payload.action === 'requestLink') {
      return _handleLinkRequest_(payload);
    }

    var token = payload.token;
    if (!token) return _json_({ ok: false, error: 'missing_token' });

    var tokenHash = _sha256Hex_(token);

    // Lightweight per-token throttle (CacheService; best-effort, not a hard
    // limit). Keeps a forwarded link from being hammered.
    if (_throttled_(tokenHash)) {
      return _json_({ ok: false, error: 'rate_limited' });
    }

    // Serialize all writes. 30s is generous for a single-row upsert.
    lock.waitLock(30000);

    var ctx = _resolveHousehold_(tokenHash);
    if (!ctx) return _json_({ ok: false, error: 'invalid_token' });

    // ---- RE-VALIDATE + CLAMP (authoritative; never trust the client) -------
    var ent = ctx.entitlements;
    var details = [];

    // Language.
    var lang = VALID_LANGS[payload.language] ? payload.language : (ctx.row[ctx.col.RSVP_Language] || 'en');

    // Per-event responses: accept ONLY invited events; coerce to yes/no/''.
    var perEvent = {};
    var anyYes = false;
    var anyInvited = false;
    EVENTS.forEach(function (ev) {
      var invited = _truthy_(ctx.row[ctx.col[ev.invitedCol]]);
      if (!invited) {
        // Reject any attempt to answer an un-invited event.
        if (payload.perEvent && payload.perEvent[ev.key] != null) {
          details.push('event_not_invited:' + ev.key);
        }
        return;
      }
      anyInvited = true;
      var raw = payload.perEvent ? payload.perEvent[ev.key] : '';
      var v = _normYesNo_(raw);
      perEvent[ev.key] = v;
      if (v === 'yes') anyYes = true;
    });

    // Companions. Clamp adults to plusOneAllowed (0/1) and children to
    // childrenAllowed (0–3). Sanitize names. Each companion's perEvent map is
    // clamped to invited events only.
    var companionsIn = Array.isArray(payload.companions) ? payload.companions : [];
    var adults = [];
    var children = [];
    companionsIn.forEach(function (c) {
      if (!c || typeof c !== 'object') return;
      var type = (c.type === 'child') ? 'child' : 'adult';
      var name = _sanitizeText_(String(c.name == null ? '' : c.name)).slice(0, 80);
      var cPerEvent = {};
      EVENTS.forEach(function (ev) {
        if (!_truthy_(ctx.row[ctx.col[ev.invitedCol]])) return;
        var raw = c.perEvent ? c.perEvent[ev.key] : '';
        cPerEvent[ev.key] = _normYesNo_(raw);
      });
      var entry = { name: name, type: type, perEvent: cPerEvent };
      if (type === 'child') {
        // Child's age in years (0–17). Keep null when not provided.
        var hasAge = c.age != null && c.age !== '' && !isNaN(Number(c.age));
        entry.age = hasAge ? _clampInt_(c.age, 0, 17) : null;
        children.push(entry);
      } else {
        adults.push(entry);
      }
    });

    // Clamp counts. Drop overflow companions (do not error — just clamp).
    if (adults.length > ent.plusOneAllowed) {
      details.push('adults_clamped');
      adults = adults.slice(0, ent.plusOneAllowed);
    }
    if (children.length > ent.childrenAllowed) {
      details.push('children_clamped');
      children = children.slice(0, ent.childrenAllowed);
    }
    var companions = adults.concat(children);

    // Free text — sanitize against Sheets formula injection + length-cap.
    var dietary = _sanitizeText_(String(payload.dietary == null ? '' : payload.dietary)).slice(0, 500);
    var songRequest = _sanitizeText_(String(payload.songRequest == null ? '' : payload.songRequest)).slice(0, 300);
    var notes = _sanitizeText_(String(payload.notes == null ? '' : payload.notes)).slice(0, 1000);

    // Status: Declined-All if invited to ≥1 event but said yes to none and
    // brought no companions; else Submitted.
    var status;
    if (anyInvited && !anyYes && companions.length === 0) {
      status = 'Declined-All';
    } else {
      status = 'Submitted';
    }

    var savedAt = new Date();

    // ---- UPSERT onto the primary's RSVP row (idempotent) -------------------
    EVENTS.forEach(function (ev) {
      if (ctx.col[ev.respCol] != null) {
        ctx.row[ctx.col[ev.respCol]] = (perEvent[ev.key] != null) ? perEvent[ev.key] : '';
      }
    });
    ctx.row[ctx.col.Companions_JSON] = JSON.stringify(companions);
    ctx.row[ctx.col.Companion_Count_Adults_Confirmed] =
      adults.filter(function (a) { return _companionAttendsAny_(a); }).length;
    ctx.row[ctx.col.Companion_Count_Children_Confirmed] =
      children.filter(function (a) { return _companionAttendsAny_(a); }).length;
    // Human-readable denormalized columns (parallel order so name ↔ age line
    // up). Companions_JSON remains the machine-readable source of truth.
    if (ctx.col.Companion_Adults_Names != null) {
      ctx.row[ctx.col.Companion_Adults_Names] =
        adults.map(function (a) { return a.name; }).filter(String).join(', ');
    }
    if (ctx.col.Companion_Children_Names != null) {
      ctx.row[ctx.col.Companion_Children_Names] =
        children.map(function (c) { return (c.name && String(c.name).trim()) ? c.name : '—'; }).join(', ');
    }
    if (ctx.col.Companion_Children_Ages != null) {
      ctx.row[ctx.col.Companion_Children_Ages] =
        children.map(function (c) { return c.age == null ? '—' : c.age; }).join(', ');
    }
    ctx.row[ctx.col.Dietary_Needs] = dietary;
    ctx.row[ctx.col.Song_Request] = songRequest;
    ctx.row[ctx.col.Notes_From_Guest] = notes;
    ctx.row[ctx.col.RSVP_Language] = lang;
    ctx.row[ctx.col.RSVP_Status] = status;
    ctx.row[ctx.col.RSVP_Timestamp] = savedAt;

    // Write the whole row back in one setValues call.
    ctx.sheet.getRange(ctx.rowIndex, 1, 1, ctx.row.length).setValues([ctx.row]);

    // ---- AUDIT LOG (append-only; no full PII) ------------------------------
    _appendLog_(tokenHash, 'submit', (details.length ? ('clamped:' + details.join(',')) : 'ok'), {
      language: lang,
      perEvent: perEvent,
      companions: companions,
      dietary: dietary,
      songRequest: songRequest,
      notes: notes,
      status: status,
    });

    // Mirror a status summary into the guest tab's RSVP column (best-effort).
    try {
      _mirrorToContacts_(ctx, status, perEvent, adults, children);
    } catch (mirrorErr) {}

    // Notify the couple of this RSVP (best-effort; must never break the save).
    try {
      _notifyRsvp_(ctx, perEvent, adults, children, dietary, songRequest, notes, status);
    } catch (notifyErr) {}

    return _json_({
      ok: true,
      status: status,
      savedAt: savedAt.toISOString(),
      // Surface non-fatal clamps so the UI can gently inform the guest.
      adjustments: details,
    });
  } catch (err) {
    return _json_({ ok: false, error: 'server_error', detail: String(err) });
  } finally {
    try { lock.releaseLock(); } catch (e2) {}
  }
}

/* ============================================================================
   RSVP notification email to the couple (best-effort; failures never block
   the save). OFF unless BOTH Script Properties are set:
     NOTIFY_EMAIL = the address to notify
     SEND_EMAILS  = true   (the kit-wide switch for every outbound email)
   With SEND_EMAILS unset, the email is logged as a dry run instead of sent.
   ============================================================================ */
function _notifyEmail_() {
  try {
    var p = PropertiesService.getScriptProperties().getProperty('NOTIFY_EMAIL');
    return p ? p.trim() : '';
  } catch (e) {}
  return '';
}

/** The one switch for outbound email across the kit (Code.gs, link-request.gs,
 *  photo-notify.gs). Default: OFF, so a fresh deployment sends nothing. */
function _emailsEnabled_() {
  try {
    return String(PropertiesService.getScriptProperties().getProperty('SEND_EMAILS') || '')
      .toLowerCase() === 'true';
  } catch (e) {
    return false;
  }
}

/** Send, or log a dry run when SEND_EMAILS is not 'true'. */
function _sendOrLog_(sendFn, summary) {
  if (!_emailsEnabled_()) {
    Logger.log('[dry run, SEND_EMAILS is off] ' + summary);
    return false;
  }
  sendFn();
  return true;
}

function _notifyRsvp_(ctx, perEvent, adults, children, dietary, songRequest, notes, status) {
  var to = _notifyEmail_();
  if (!to) return;
  var name = String(ctx.row[ctx.col.Primary_Name] || ctx.row[ctx.col.Guest_ID] || 'Guest');
  var L = [];
  L.push(name + ' just RSVPed: ' + status + '.');
  L.push('');
  EVENTS.forEach(function (ev) {
    var v = perEvent[ev.key];
    if (v === 'yes' || v === 'no') L.push('• ' + ev.invitedCol.replace('Invited_', '') + ': ' + v);
  });
  if (adults.length) {
    L.push('');
    L.push('+1: ' + adults.map(function (a) { return a.name; }).filter(String).join(', '));
  }
  if (children.length) {
    L.push('');
    L.push('Children: ' + children.map(function (c) {
      var nm = (c.name && String(c.name).trim()) ? c.name : '(no name)';
      return nm + ' (age ' + (c.age == null ? '?' : c.age) + ')';
    }).join(', '));
  }
  if (dietary) L.push('\nDietary: ' + dietary);
  if (songRequest) L.push('Song: ' + songRequest);
  if (notes) L.push('Notes: ' + notes);
  L.push('\n(Wedding RSVP Kit)');
  _sendOrLog_(function () {
    GmailApp.sendEmail(to, 'RSVP: ' + name + ' (' + status + ')', L.join('\n'));
  }, 'RSVP notification for ' + name + ' (' + status + ')');
}

/* ============================================================================
   Dashboard mirror — write a concise status into the guest tab's existing
   `RSVP` column (keyed by Guest_ID) so a glance at the guest list shows it.
   Additive: touches only that one cell for the responding household. No-op if
   the guest tab has no `Guest_ID` or `RSVP` column.
   ============================================================================ */
function _mirrorToContacts_(ctx, status, perEvent, adults, children) {
  var contacts = ctx.ss.getSheetByName(CONTACTS_TAB);
  if (!contacts) return;
  var data = contacts.getDataRange().getValues();
  var hdr = data[0];
  var idCol = -1, rsvpCol = -1;
  for (var i = 0; i < hdr.length; i++) {
    if (hdr[i] === 'Guest_ID') idCol = i;
    if (hdr[i] === 'RSVP') rsvpCol = i;
  }
  if (idCol < 0 || rsvpCol < 0) return; // nothing to mirror into

  var gid = String(ctx.row[ctx.col.Guest_ID] || '');
  if (!gid) return;

  // Headcount = people attending the wedding (ceremonyReception), incl. party.
  var head = 0;
  if (perEvent.ceremonyReception === 'yes') head++;
  adults.forEach(function (a) { if (a.perEvent && a.perEvent.ceremonyReception === 'yes') head++; });
  children.forEach(function (c) { if (c.perEvent && c.perEvent.ceremonyReception === 'yes') head++; });

  var summary = (status === 'Declined-All') ? 'Declined'
    : (head > 0 ? ('Yes ×' + head) : 'Submitted'); // e.g. "Yes ×3"

  for (var r = 1; r < data.length; r++) {
    if (String(data[r][idCol]) === gid) {
      contacts.getRange(r + 1, rsvpCol + 1).setValue(summary);
      return;
    }
  }
}

/* ============================================================================
   Household resolution + view building
   ============================================================================ */

/**
 * Resolve a token hash to a household context: the RSVP sheet, the primary's
 * row (as a mutable array), its 1-based row index, and a header→index map.
 * Returns null if no RSVP row carries that hash.
 */
function _resolveHousehold_(tokenHash) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var rsvp = ss.getSheetByName(RSVP_TAB);
  if (!rsvp) return null;

  var values = rsvp.getDataRange().getValues();
  if (values.length < 2) return null;

  var header = values[0];
  var col = _headerMap_(header);
  if (col.RSVP_Token_Hash == null) return null;

  for (var r = 1; r < values.length; r++) {
    var row = values[r];
    if (tokenHash && String(row[col.RSVP_Token_Hash]) === tokenHash) {
      return {
        ss: ss,
        sheet: rsvp,
        header: header,
        col: col,
        row: row,
        rowIndex: r + 1, // 1-based, +1 for the header row
        entitlements: {
          plusOneAllowed: _truthy_(row[col.PlusOne_Allowed]) ? 1 : 0,
          childrenAllowed: _clampInt_(row[col.Children_Allowed], 0, 10),
        },
      };
    }
  }
  return null;
}

/** Build the doGet response: only invited events, current state, no other PII. */
function _buildHouseholdView_(ctx) {
  var row = ctx.row, col = ctx.col;

  var events = {};
  EVENTS.forEach(function (ev) {
    if (_truthy_(row[col[ev.invitedCol]])) {
      events[ev.key] = true; // invited; presence of the key is the signal
    }
    // Un-invited events are OMITTED entirely.
  });

  // Current per-event responses (only for invited events).
  var perEvent = {};
  EVENTS.forEach(function (ev) {
    if (_truthy_(row[col[ev.invitedCol]])) {
      perEvent[ev.key] = _normYesNo_(row[col[ev.respCol]]);
    }
  });

  var companions = [];
  try {
    var raw = row[col.Companions_JSON];
    if (raw) companions = JSON.parse(raw);
    if (!Array.isArray(companions)) companions = [];
  } catch (e) { companions = []; }

  var lang = VALID_LANGS[row[col.RSVP_Language]] ? row[col.RSVP_Language] : 'en';

  return {
    ok: true,
    household: {
      primaryName: _sanitizeText_(String(row[col.Primary_Name] || row[col.Guest_ID] || '')),
      primaryGuestId: String(row[col.Guest_ID] || ''),
    },
    language: lang,
    entitlements: {
      events: events, // { beachPicnic:true, ... } — invited only
      plusOneAllowed: ctx.entitlements.plusOneAllowed,
      childrenAllowed: ctx.entitlements.childrenAllowed,
    },
    current: {
      status: String(row[col.RSVP_Status] || 'Sent'),
      perEvent: perEvent,
      companions: companions,
      dietary: _sanitizeText_(String(row[col.Dietary_Needs] || '')),
      songRequest: _sanitizeText_(String(row[col.Song_Request] || '')),
      notes: _sanitizeText_(String(row[col.Notes_From_Guest] || '')),
    },
  };
}

/** Best-effort status nudge to "Opened" on a GET. No lock; submit is the truth. */
function _markOpenedBestEffort_(ctx) {
  try {
    var current = String(ctx.row[ctx.col.RSVP_Status] || '');
    if (current === '' || current === 'Not Sent' || current === 'Sent') {
      ctx.sheet.getRange(ctx.rowIndex, ctx.col.RSVP_Status + 1).setValue('Opened');
      ctx.row[ctx.col.RSVP_Status] = 'Opened';
    }
  } catch (e) { /* non-fatal */ }
}

/* ============================================================================
   Admin (optional) — guarded by ADMIN_TOKEN in Script Properties.
   ============================================================================ */
function _handleAdmin_(provided) {
  var expected = PropertiesService.getScriptProperties().getProperty('ADMIN_TOKEN');
  if (!expected || !_constantTimeEquals_(String(provided), String(expected))) {
    return _json_({ ok: false, error: 'unauthorized' });
  }

  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var rsvp = ss.getSheetByName(RSVP_TAB);
  if (!rsvp) return _json_({ ok: false, error: 'no_rsvp_tab' });

  var values = rsvp.getDataRange().getValues();
  var header = values[0];
  var col = _headerMap_(header);

  var counts = {};
  EVENTS.forEach(function (ev) { counts[ev.key] = { invited: 0, yes: 0, no: 0, pending: 0 }; });
  var statusCounts = {};
  var adultsConfirmed = 0, childrenConfirmed = 0;

  for (var r = 1; r < values.length; r++) {
    var row = values[r];
    EVENTS.forEach(function (ev) {
      if (_truthy_(row[col[ev.invitedCol]])) {
        counts[ev.key].invited++;
        var v = _normYesNo_(row[col[ev.respCol]]);
        if (v === 'yes') counts[ev.key].yes++;
        else if (v === 'no') counts[ev.key].no++;
        else counts[ev.key].pending++;
      }
    });
    /* RSVP_Status never holds 'Sent': generating a token means the link
       EXISTS, not that anyone has it. So derive the 'Sent' stage from
       RSVP_Link_Sent: ANY value there (a date, an 'x') means the link went
       out. Trim before testing so a stray space is not counted, and normalize
       the status case-insensitively so a hand-typed 'not sent' maps to the
       canonical spelling. Opened, Submitted and Declined-All are untouched. */
    var stRaw = String(row[col.RSVP_Status] == null ? '' : row[col.RSVP_Status]).trim();
    var st = stRaw === '' ? 'Not Sent' : stRaw;
    var stCanon = RSVP_STATUS_CANON[st.toLowerCase()];
    if (stCanon) st = stCanon;
    var linkSent = col.RSVP_Link_Sent != null
      ? String(row[col.RSVP_Link_Sent] == null ? '' : row[col.RSVP_Link_Sent]).trim()
      : '';
    if (st === 'Not Sent' && linkSent !== '') {
      st = 'Sent';
    }
    statusCounts[st] = (statusCounts[st] || 0) + 1;
    adultsConfirmed += _clampInt_(row[col.Companion_Count_Adults_Confirmed], 0, 99);
    childrenConfirmed += _clampInt_(row[col.Companion_Count_Children_Confirmed], 0, 99);
  }

  return _json_({
    ok: true,
    generatedAt: new Date().toISOString(),
    perEvent: counts,
    status: statusCounts,
    companionsConfirmed: { adults: adultsConfirmed, children: childrenConfirmed },
  });
}

/* ============================================================================
   Logging
   ============================================================================ */
function _appendLog_(tokenHash, action, validationResult, rawPayload) {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var log = ss.getSheetByName(LOG_TAB);
    if (!log) {
      log = ss.insertSheet(LOG_TAB);
      log.appendRow(['Timestamp', 'Token_Hash', 'Action', 'Validation_Result', 'Raw_JSON']);
      log.hideSheet();
    }
    // Raw_JSON intentionally excludes phone numbers / contact PII — it only
    // carries the RSVP answers the guest just submitted.
    log.appendRow([new Date(), tokenHash, action, validationResult, JSON.stringify(rawPayload)]);
  } catch (e) { /* logging must never break a submit */ }
}

/* ============================================================================
   Helpers — hashing, sanitizing, coercion, comparison, JSON output
   ============================================================================ */

/** sha256 hex of a string. Utilities.computeDigest returns signed bytes. */
function _sha256Hex_(str) {
  var bytes = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    str,
    Utilities.Charset.UTF_8
  );
  var hex = '';
  for (var i = 0; i < bytes.length; i++) {
    var b = (bytes[i] + 256) % 256; // unsign
    hex += (b < 16 ? '0' : '') + b.toString(16);
  }
  return hex;
}

/**
 * Sheets formula-injection guard. If free text begins with a dangerous lead
 * char (= + - @, optionally after whitespace), prefix a single quote so Sheets
 * treats it as literal text. Also strips ASCII control chars.
 */
function _sanitizeText_(s) {
  if (s == null) return '';
  // Control-char class written as \x escapes — no literal control bytes here.
  var out = String(s).replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '');
  var trimmed = out.replace(/^\s+/, '');
  if (/^[=+\-@]/.test(trimmed)) {
    out = "'" + out;
  }
  return out;
}

/** Coerce a cell/string to 'yes' | 'no' | ''. */
function _normYesNo_(v) {
  if (v === true) return 'yes';
  if (v === false) return 'no';
  var s = String(v == null ? '' : v).trim().toLowerCase();
  if (s === 'yes' || s === 'y' || s === 'true' || s === 'sim' || s === '1') return 'yes';
  if (s === 'no' || s === 'n' || s === 'false' || s === 'nao' || s === 'não' || s === '0') return 'no';
  return '';
}

/** Truthy interpretation of a boolean-ish cell (TRUE, "true", 1, "yes", "x"). */
function _truthy_(v) {
  if (v === true) return true;
  if (v === false || v == null) return false;
  var s = String(v).trim().toLowerCase();
  return s === 'true' || s === '1' || s === 'yes' || s === 'y' || s === 'sim' || s === 'x';
}

function _clampInt_(v, lo, hi) {
  var n = parseInt(v, 10);
  if (isNaN(n)) n = 0;
  return Math.max(lo, Math.min(hi, n));
}

function _companionAttendsAny_(c) {
  if (!c || !c.perEvent) return false;
  for (var k in c.perEvent) {
    if (c.perEvent[k] === 'yes') return true;
  }
  return false;
}

/** Build a header-name → 0-based-index map. */
function _headerMap_(header) {
  var map = {};
  for (var i = 0; i < header.length; i++) {
    var name = String(header[i]).trim();
    if (name) map[name] = i;
  }
  return map;
}

/** Constant-time string compare (admin token). */
function _constantTimeEquals_(a, b) {
  if (a.length !== b.length) {
    // Still walk to avoid trivial length timing; result is false.
    var dummy = 0;
    for (var j = 0; j < a.length; j++) dummy |= a.charCodeAt(j);
    return false;
  }
  var diff = 0;
  for (var i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

/** Per-token throttle via CacheService. Best-effort; returns true if over cap. */
function _throttled_(tokenHash) {
  try {
    var cache = CacheService.getScriptCache();
    var key = 'thr_' + tokenHash;
    var raw = cache.get(key);
    var n = raw ? parseInt(raw, 10) : 0;
    if (n >= THROTTLE_MAX) return true;
    cache.put(key, String(n + 1), THROTTLE_WINDOW_SEC);
    return false;
  } catch (e) {
    return false; // never block a legit guest on a cache hiccup
  }
}

/** JSON ContentService response. GAS always answers HTTP 200. */
function _json_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
