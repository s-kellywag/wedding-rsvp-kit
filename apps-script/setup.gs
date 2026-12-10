/* ============================================================================
   setup.gs — ONE-TIME, NON-DESTRUCTIVE migration + token seeding

   ┌──────────────────────────────────────────────────────────────────────────┐
   │  ⚠️  RUN THIS AGAINST A COPY OF THE SHEET FIRST.                           │
   │      File → Make a copy. Do NOT run on the live guest sheet until you      │
   │      have reviewed the Invited_RehearsalDinner ("immediate family")        │
   │      flags.                                                                │
   └──────────────────────────────────────────────────────────────────────────┘

   What it does (additive only — NEVER reorders/renames existing columns):
   1. Adds a `Guest_ID` column to the Guests tab (stable join key) if absent,
      and back-fills any blank IDs.
   2. Creates the parallel `RSVP` tab (keyed by Guest_ID), and a hidden
      append-only `RSVP_Log` tab.
   3. Seeds one RSVP row per guest row, copying the name + the join key,
      normalizing the entitlement columns:
        • `Allowed +1`        → PlusOne_Allowed   (bool)
        • `Allowed Children`  → Children_Allowed  (int 0–10)
        • `Language`          → RSVP_Language     (en | pt-BR)
      and setting the four Invited_* flags:
        • an `Invited_<Event>` column on the Guests tab wins when present
          (demo/guests.csv has them);
        • otherwise BeachPicnic / CeremonyReception / DayAfterBrunch → TRUE
          for all guests, and RehearsalDinner → TRUE only for immediate family
          (see _isImmediateFamily_).
   4. Generates a token (Utilities.getUuid() doubled) for every named row,
      stores sha256(token) in RSVP_Token_Hash, and writes the distribution
      link `<DISTRIBUTION_BASE>?t=<token>` into RSVP_Link. The PLAINTEXT token
      lives ONLY in that link cell, never in its own column.

   Re-running is safe (idempotent): existing Guest_IDs/tokens are preserved
   unless you pass {regenerateTokens:true} to seedTokens().

   // VERIFY against live developers.google.com/apps-script docs before
   // production: Utilities.getUuid / computeDigest signatures, insertSheet /
   // hideSheet behavior. No web access during authoring.
   ============================================================================ */

/* Shared with Code.gs. Declared here with `var` too so setup.gs is
   SELF-CONTAINED — it runs even if Code.gs hasn't been pasted yet. `var`
   permits the same global to be declared in both files (same value), so this
   does not conflict with Code.gs. (Top-level `const`/`let` are NOT shared
   across .gs files in the V8 runtime — that's why this must be `var`.) */
var CONTACTS_TAB = 'Guests';
var RSVP_TAB = 'RSVP';
var LOG_TAB = 'RSVP_Log';

/* Your site's RSVP route. Matches `siteUrl` in src/config/wedding.ts. */
var DISTRIBUTION_BASE = 'https://wedding.example/rsvp';

/* The column headers read from the Guests tab (see demo/guests.csv). */
var CONTACT_HEADERS = {
  name: 'Name',
  guestRole: 'Guest Role',          // 'Primary' | '+1'
  primaryGuest: 'Primary Guest',    // the primary a +1 belongs to (optional)
  language: 'Language',             // en | pt-BR (optional; default en)
  allowedPlusOne: 'Allowed +1',     // TRUE/FALSE
  allowedChildrenNum: 'Allowed Children', // numeric per-household cap
};

/* The RSVP tab schema. ORDER here defines the tab's column order. */
var RSVP_HEADERS = [
  'Guest_ID',
  'Primary_Name',
  'Guest_Role',                 // mirror for convenience (Primary / +1)
  'RSVP_Token_Hash',            // sha256(token); Primary rows only
  'RSVP_Link',                  // the …/rsvp?t=<plaintext token> link (Primary only)
  'RSVP_Link_Sent',             // date the link was sent (any value = sent)
  'Invited_BeachPicnic',
  'Invited_RehearsalDinner',
  'Invited_CeremonyReception',
  'Invited_DayAfterBrunch',
  'PlusOne_Allowed',            // bool
  'Children_Allowed',           // int 0–3
  'Resp_BeachPicnic',
  'Resp_RehearsalDinner',
  'Resp_CeremonyReception',
  'Resp_DayAfterBrunch',
  'Companions_JSON',
  'Companion_Count_Adults_Confirmed',
  'Companion_Adults_Names',
  'Companion_Count_Children_Confirmed',
  'Companion_Children_Names',
  'Companion_Children_Ages',
  'Dietary_Needs',
  'Song_Request',
  'Notes_From_Guest',
  'RSVP_Language',
  'RSVP_Status',                // Not Sent / Sent / Opened / Submitted / Declined-All
  'RSVP_Timestamp',
];

/* ============================================================================
   ENTRY POINT — run this once. Wraps the steps in order.
   ============================================================================ */
/* GO-LIVE entry point — identical to runFullSetup but SKIPS the copy-name
   safety guard. Use ONLY on the real sheet, and ONLY after you've made a
   backup (File → Make a copy). All steps are additive + idempotent. */
function runFullSetupLive() {
  ensureGuestIds();
  createRsvpTabs();
  seedRsvpRows();
  var summary = seedTokens({ regenerateTokens: false });
  Logger.log(
    'LIVE RSVP setup complete. Tokens generated for ' + summary.tokensCreated +
    ' households; RehearsalDinner (immediate family) flagged for ' + summary.familyFlagged +
    ' rows.\n⚠️ REVIEW the Invited_RehearsalDinner column by hand before sending any invites.'
  );
}

function runFullSetup() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  _guardIsCopy_(ss);

  ensureGuestIds();
  createRsvpTabs();
  seedRsvpRows();
  var summary = seedTokens({ regenerateTokens: false });

  // Report to the execution log (NOT a ui.alert — a modal blocks/hangs when the
  // function is run from the Apps Script editor).
  Logger.log(
    'RSVP setup complete.\n' +
    'Tokens generated for ' + summary.tokensCreated + ' guest rows (primaries AND +1s \u2014 ' +
    'each person answers for themselves).\n' +
    'RehearsalDinner (immediate family) flagged TRUE for ' + summary.familyFlagged + ' rows.\n' +
    '⚠️ NOW REVIEW the Invited_RehearsalDinner column by hand — the family ' +
    'list is a HEURISTIC and MUST be confirmed before going live. ' +
    'Then send each household its RSVP_Link.'
  );
}

/* ============================================================================
   STEP 1 — Guest_ID on the Guests tab
   ============================================================================ */
function ensureGuestIds() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(CONTACTS_TAB);
  if (!sheet) throw new Error('Contacts tab not found: ' + CONTACTS_TAB);

  var values = sheet.getDataRange().getValues();
  var header = values[0];
  var col = _headerMap_(header);

  var idCol = col['Guest_ID'];
  if (idCol == null) {
    // Append a new column at the far right — never reorder existing ones.
    idCol = header.length; // 0-based index of the new column
    sheet.getRange(1, idCol + 1).setValue('Guest_ID');
  }

  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return;

  var idRange = sheet.getRange(2, idCol + 1, lastRow - 1, 1);
  var ids = idRange.getValues();
  var changed = false;
  for (var i = 0; i < ids.length; i++) {
    if (!ids[i][0]) {
      ids[i][0] = 'G' + Utilities.formatString('%05d', i + 1);
      changed = true;
    }
  }
  if (changed) idRange.setValues(ids);
}

/* ============================================================================
   STEP 2 — create RSVP + RSVP_Log tabs
   ============================================================================ */
function createRsvpTabs() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();

  var rsvp = ss.getSheetByName(RSVP_TAB);
  if (!rsvp) {
    rsvp = ss.insertSheet(RSVP_TAB);
  }
  // Write/refresh the header row (additive; never destroys data rows).
  rsvp.getRange(1, 1, 1, RSVP_HEADERS.length).setValues([RSVP_HEADERS]);
  rsvp.setFrozenRows(1);

  var log = ss.getSheetByName(LOG_TAB);
  if (!log) {
    log = ss.insertSheet(LOG_TAB);
    log.getRange(1, 1, 1, 5).setValues([['Timestamp', 'Token_Hash', 'Action', 'Validation_Result', 'Raw_JSON']]);
    log.setFrozenRows(1);
  }
  log.hideSheet();
}

/* ============================================================================
   STEP 3 — seed one RSVP row per contact (normalize entitlements + invites)
   ============================================================================ */
function seedRsvpRows() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var contacts = ss.getSheetByName(CONTACTS_TAB);
  var rsvp = ss.getSheetByName(RSVP_TAB);
  if (!contacts || !rsvp) throw new Error('Run createRsvpTabs() and ensureGuestIds() first.');

  var cValues = contacts.getDataRange().getValues();
  var cHeader = cValues[0];
  var c = _headerMap_(cHeader);

  var rHeader = rsvp.getRange(1, 1, 1, RSVP_HEADERS.length).getValues()[0];
  var r = _headerMap_(rHeader);

  // Index existing RSVP rows by Guest_ID so we don't duplicate on re-run.
  var existing = {};
  var rExisting = rsvp.getDataRange().getValues();
  for (var er = 1; er < rExisting.length; er++) {
    var gid = String(rExisting[er][r['Guest_ID']] || '');
    if (gid) existing[gid] = er + 1; // 1-based row index
  }

  var familyFlagged = 0;
  var rowsToAppend = [];

  for (var i = 1; i < cValues.length; i++) {
    var crow = cValues[i];
    var guestId = String(crow[c['Guest_ID']] || '');
    if (!guestId) continue;

    var role = String(crow[c[CONTACT_HEADERS.guestRole]] || '').trim();
    var isPrimary = /primary/i.test(role) || role === '';
    var name = String(crow[c[CONTACT_HEADERS.name]] || '');

    // Normalize entitlements.
    var plusOne = c[CONTACT_HEADERS.allowedPlusOne] != null
      ? _truthy_(crow[c[CONTACT_HEADERS.allowedPlusOne]])
      : false;
    var childrenAllowed = _normalizeChildrenAllowed_(crow, c);
    var lang = c[CONTACT_HEADERS.language] != null
      ? String(crow[c[CONTACT_HEADERS.language]] || '').trim() : '';
    if (lang !== 'pt-BR') lang = 'en';

    // Invited flags. An Invited_<Event> column on the Guests tab wins;
    // otherwise beach picnic / wedding / brunch = ALL guests, and the
    // rehearsal dinner = immediate family ONLY (review by hand!).
    var family = _isImmediateFamily_(crow, c);
    var inv = {
      Invited_BeachPicnic: _invitedOverride_(crow, c, 'Invited_BeachPicnic', true),
      Invited_RehearsalDinner: _invitedOverride_(crow, c, 'Invited_RehearsalDinner', family),
      Invited_CeremonyReception: _invitedOverride_(crow, c, 'Invited_CeremonyReception', true),
      Invited_DayAfterBrunch: _invitedOverride_(crow, c, 'Invited_DayAfterBrunch', true),
    };
    if (inv.Invited_RehearsalDinner) familyFlagged++;

    // Build the RSVP row in RSVP_HEADERS order.
    var newRow = new Array(RSVP_HEADERS.length).fill('');
    newRow[r['Guest_ID']] = guestId;
    newRow[r['Primary_Name']] = name;
    newRow[r['Guest_Role']] = isPrimary ? 'Primary' : '+1';
    Object.keys(inv).forEach(function (k) { newRow[r[k]] = inv[k]; });
    newRow[r['PlusOne_Allowed']] = plusOne;
    newRow[r['Children_Allowed']] = childrenAllowed;
    newRow[r['RSVP_Language']] = lang;
    newRow[r['RSVP_Status']] = 'Not Sent';
    // Token columns are filled by seedTokens() (primary rows only).

    var existingRowIndex = existing[guestId];
    if (existingRowIndex) {
      // Update the entitlement/invite fields in place; PRESERVE any existing
      // responses + token (idempotent re-run).
      var live = rsvp.getRange(existingRowIndex, 1, 1, RSVP_HEADERS.length).getValues()[0];
      live[r['Primary_Name']] = name;
      live[r['Guest_Role']] = newRow[r['Guest_Role']];
      Object.keys(inv).forEach(function (k) { live[r[k]] = inv[k]; });
      live[r['PlusOne_Allowed']] = plusOne;
      if (!live[r['RSVP_Language']]) live[r['RSVP_Language']] = lang;
      // Preserve a MANUALLY-entered Children_Allowed when the Guests tab has
      // no allowance source column — so you can just type numbers into the
      // RSVP tab's Children_Allowed and re-runs won't clobber them.
      if (_hasChildrenSource_(c)) live[r['Children_Allowed']] = childrenAllowed;
      rsvp.getRange(existingRowIndex, 1, 1, RSVP_HEADERS.length).setValues([live]);
    } else {
      rowsToAppend.push(newRow);
    }
  }

  if (rowsToAppend.length) {
    var startRow = rsvp.getLastRow() + 1;
    rsvp.getRange(startRow, 1, rowsToAppend.length, RSVP_HEADERS.length).setValues(rowsToAppend);
  }

  Logger.log('Seeded/updated RSVP rows. Immediate-family flagged: ' + familyFlagged);
  return { familyFlagged: familyFlagged };
}

/* ============================================================================
   STEP 4 — generate per-household tokens (PRIMARY rows only)
   ============================================================================ */
function seedTokens(opts) {
  opts = opts || {};
  var regenerate = !!opts.regenerateTokens;

  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var rsvp = ss.getSheetByName(RSVP_TAB);
  if (!rsvp) throw new Error('RSVP tab missing — run createRsvpTabs()/seedRsvpRows() first.');

  var values = rsvp.getDataRange().getValues();
  var header = values[0];
  var r = _headerMap_(header);

  var tokensCreated = 0;
  for (var i = 1; i < values.length; i++) {
    var row = values[i];
    /* EVERY GUEST WITH A ROW GETS THEIR OWN TOKEN, not just primaries, so
       each person answers for themselves. This works because nothing downstream
       assumes otherwise: _resolveHousehold_ in Code.gs matches on the token hash
       alone and returns THAT row, and doPost writes back to that row's index. So
       a +1 with their own token gets their own form, driven by their own
       Invited_* columns, and their answer lands on their own row.

       A row still needs a NAME to be worth a token \u2014 an empty row is a
       placeholder, and minting a live credential for it would create a working
       link that belongs to nobody. */
    var rowName = String(row[r['Primary_Name']] || '').trim();
    if (!rowName) continue;

    var hasToken = !!row[r['RSVP_Token_Hash']];
    if (hasToken && !regenerate) continue;

    // Doubled UUID → ~244 bits of entropy; well above the ≥122-bit target.
    var token = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
    var hash = _sha256Hex_(token);
    var link = DISTRIBUTION_BASE + '?t=' + token;

    row[r['RSVP_Token_Hash']] = hash;
    row[r['RSVP_Link']] = link; // plaintext token lives ONLY here
    /* Status is deliberately NOT touched here. Generating a token means the link
       EXISTS, not that a guest has been sent it — and nothing in these scripts
       sends anything. Marking every household "Sent" the moment tokens are
       generated destroys the one signal that tells you who still needs their
       link. Distribution is recorded in RSVP_Link_Sent (invites.gs stamps it);
       doGet moves the status on to "Opened" when a guest actually arrives. */
    values[i] = row;
    tokensCreated++;
  }

  if (tokensCreated) {
    rsvp.getRange(1, 1, values.length, header.length).setValues(values);
  }

  Logger.log('Tokens created/rotated: ' + tokensCreated);
  return { tokensCreated: tokensCreated, familyFlagged: _countFamilyFlagged_(values, r) };
}

/* ============================================================================
   "Immediate family" flag: MUST be confirmed by a human.
   ============================================================================ */
/**
 * Decide whether a guest is invited to the family-only rehearsal dinner.
 *
 * ⚠️⚠️⚠️  THIS IS A HEURISTIC, NOT GROUND TRUTH.  ⚠️⚠️⚠️
 * The existing sheet has NO explicit "immediate family" column. This function
 * looks for an OPTIONAL helper column the couple can add — `Immediate Family`
 * (TRUE/FALSE) — and uses it when present. If that column is absent it returns
 * FALSE for everyone (fail-safe: nobody is shown the rehearsal dinner) and the
 * setup log tells you to fill the flags by hand.
 *
 * DO NOT infer family membership from surnames automatically: too error-prone
 * (married names, shared surnames). A human decides.
 */
function _isImmediateFamily_(crow, c) {
  // Preferred: an explicit human-maintained column.
  if (c['Immediate Family'] != null) {
    return _familyFlagTrue_(crow[c['Immediate Family']]);
  }
  if (c['Invited_RehearsalDinner'] != null) {
    return _familyFlagTrue_(crow[c['Invited_RehearsalDinner']]);
  }
  // Fail-safe default: not family → rehearsal dinner stays hidden.
  return false;
}

/**
 * Is this "Immediate Family" cell a yes?
 *
 * NOT the same as _truthy_: the column carries more than booleans. "PARTY" marks
 * the wedding party, who ARE invited to the rehearsal dinner; plain _truthy_
 * would read that as false and hide the event from them.
 *
 * Anything not listed here — blank, FALSE, NO, or a value nobody told us about —
 * counts as NOT family, so the family-only event stays hidden by default. Run
 * `reportFamilyFlags` to see every value actually present before relying on this.
 */
function _familyFlagTrue_(v) {
  if (v === true) return true;
  if (v === false || v == null) return false;
  var s = String(v).trim().toLowerCase();
  return (
    s === 'true' || s === '1' || s === 'yes' || s === 'y' || s === 'sim' || s === 'x' ||
    s === 'party'
  );
}

/**
 * READ-ONLY. Lists every distinct value in the Guests tab's "Immediate Family"
 * column, how many rows carry it, and whether it will be treated as family.
 *
 * Run this BEFORE seedRsvpRows/runFullSetupLive. If a value you meant as "yes"
 * shows up as NOT family, add it to _familyFlagTrue_ before running anything —
 * a wrong answer here either hides the rehearsal dinner from family or shows a
 * family-only event to a guest who shouldn't see it.
 */
function reportFamilyFlags() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var contacts = ss.getSheetByName(CONTACTS_TAB);
  if (!contacts) throw new Error('Contacts tab not found: ' + CONTACTS_TAB);
  var values = contacts.getDataRange().getValues();
  var c = _headerMap_(values[0]);

  var colName = c['Immediate Family'] != null ? 'Immediate Family'
    : (c['Invited_RehearsalDinner'] != null ? 'Invited_RehearsalDinner' : null);
  if (!colName) {
    Logger.log('No "Immediate Family" column on the Guests tab — EVERY row would be\n' +
               'treated as NOT family, and the rehearsal dinner would be hidden from everyone.');
    return;
  }

  var counts = {};
  for (var i = 1; i < values.length; i++) {
    var raw = values[i][c[colName]];
    var key = (raw === '' || raw == null) ? '(blank)' : String(raw).trim();
    counts[key] = (counts[key] || 0) + 1;
  }

  var lines = [];
  var familyRows = 0;
  Object.keys(counts).sort().forEach(function (k) {
    var isFam = k !== '(blank)' && _familyFlagTrue_(k);
    if (isFam) familyRows += counts[k];
    lines.push('  ' + (isFam ? 'FAMILY    ' : 'not family') + '  ' +
               counts[k] + ' row(s)  "' + k + '"');
  });

  Logger.log('Column: ' + colName + '\n' + lines.join('\n') +
             '\n\nRows that will be invited to the rehearsal dinner: ' + familyRows +
             '\nAnything above marked "not family" that you meant as yes must be added to' +
             '\n_familyFlagTrue_ BEFORE you run seedRsvpRows or runFullSetupLive.');
}

/**
 * READ-ONLY. The family flag by ROLE, because entitlement is per-HOUSEHOLD.
 *
 * A token resolves to the PRIMARY's RSVP row, and that row alone decides whether
 * the rehearsal dinner appears. So a "+1" marked as family whose primary is NOT marked
 * means that household never sees the event — the flag is on a row nobody's link
 * points at. This lists those cases by name.
 *
 * Run before or after setup; it changes nothing either way.
 */
function reportFamilyByRole() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var contacts = ss.getSheetByName(CONTACTS_TAB);
  if (!contacts) throw new Error('Contacts tab not found: ' + CONTACTS_TAB);
  var values = contacts.getDataRange().getValues();
  var c = _headerMap_(values[0]);
  var colName = c['Immediate Family'] != null ? 'Immediate Family' : 'Invited_RehearsalDinner';
  if (c[colName] == null) throw new Error('No family column found.');

  var primaries = 0, plusOnes = 0;
  var flaggedPrimaryNames = {};
  var rows = [];

  for (var i = 1; i < values.length; i++) {
    var name = String(values[i][c[CONTACT_HEADERS.name]] || '').trim();
    if (!name) continue;
    var role = String(values[i][c[CONTACT_HEADERS.guestRole]] || '').trim();
    var isPrimary = /primary/i.test(role) || role === '';
    var fam = _familyFlagTrue_(values[i][c[colName]]);
    var belongsTo = c[CONTACT_HEADERS.primaryGuest] != null
      ? String(values[i][c[CONTACT_HEADERS.primaryGuest]] || '').trim() : '';

    if (fam && isPrimary) { primaries++; flaggedPrimaryNames[name] = true; }
    if (fam && !isPrimary) plusOnes++;
    rows.push({ name: name, isPrimary: isPrimary, fam: fam, belongsTo: belongsTo });
  }

  // The dangerous case: a +1 flagged as family, primary not.
  var orphans = [];
  rows.forEach(function (r) {
    if (r.fam && !r.isPrimary && r.belongsTo && !flaggedPrimaryNames[r.belongsTo]) {
      orphans.push('  ' + r.name + '  →  primary "' + r.belongsTo + '" is NOT flagged');
    }
  });

  Logger.log(
    'Family-flagged rows: ' + (primaries + plusOnes) +
    '\n  households (Primary rows) : ' + primaries + '   ← this is how many will see the rehearsal dinner' +
    '\n  +1 rows                   : ' + plusOnes + '   (their own row is never fetched)' +
    '\n\n' +
    (orphans.length
      ? 'MISMATCHES — flagged +1 whose primary is not flagged (' + orphans.length + '):\n' +
        orphans.join('\n') +
        '\n\nFix by flagging the PRIMARY in the "' + colName + '" column, then re-run seedRsvpRows.'
      : 'No mismatches: every flagged +1 belongs to a flagged primary.')
  );
}

/* ============================================================================
   Entitlement normalization helpers
   ============================================================================ */
/** Children_Allowed from the numeric `Allowed Children` column (0-10). */
function _normalizeChildrenAllowed_(crow, c) {
  if (c[CONTACT_HEADERS.allowedChildrenNum] != null) {
    var n = parseInt(crow[c[CONTACT_HEADERS.allowedChildrenNum]], 10);
    if (!isNaN(n)) return Math.max(0, Math.min(10, n));
  }
  return 0;
}

/** True if the Guests tab carries the children-allowance column. When false,
 *  setup PRESERVES a hand-entered Children_Allowed on the RSVP tab. */
function _hasChildrenSource_(c) {
  return c[CONTACT_HEADERS.allowedChildrenNum] != null;
}

/** An `Invited_<Event>` column on the Guests tab, when present, decides that
 *  event for the row; otherwise `fallback` does. */
function _invitedOverride_(crow, c, header, fallback) {
  if (c[header] == null) return !!fallback;
  var raw = crow[c[header]];
  if (raw === '' || raw == null) return !!fallback;
  return _truthy_(raw);
}

function _countFamilyFlagged_(values, r) {
  var n = 0;
  for (var i = 1; i < values.length; i++) {
    if (_truthy_(values[i][r['Invited_RehearsalDinner']])) n++;
  }
  return n;
}

/* ============================================================================
   Safety guard — refuse to run on anything that looks like the LIVE sheet.
   ============================================================================ */
/**
 * Soft guard: if the spreadsheet name doesn't look like a copy, prompt the
 * operator to confirm. Renaming the live copy to include "Copy" / "COPY" /
 * "TEST" passes silently. This is a guard rail, not a hard lock.
 */
function _guardIsCopy_(ss) {
  var name = ss.getName() || '';
  if (/copy|cópia|copia|test|teste|sandbox/i.test(name)) return; // looks safe
  // Non-blocking guard: a ui.alert/prompt HANGS when run from the editor (it
  // waits for a click in the spreadsheet tab → 6-min timeout). Throw instead.
  // (File → Make a copy names the sheet "Copy of …", which passes silently.)
  throw new Error(
    'Safety stop: this spreadsheet is named "' + name + '", which does not look like a copy. ' +
    'Run setup on a COPY (File → Make a copy) and rename it to include the word "Copy", ' +
    'then re-run runFullSetup. This protects the live guest sheet.'
  );
}
