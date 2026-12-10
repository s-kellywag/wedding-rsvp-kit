/* ============================================================================
   link-request.gs — "email me my RSVP link".

   A guest who lost their invitation message can type their email address on
   /rsvp and have their personal link sent to that address. Nothing else about the
   guest list is exposed.

   ▶ Wire-up: ONE line at the top of doPost in Code.gs (beside the uploadPhoto
     branch), then Deploy → Manage deployments → Edit → New version. Keeping the
     logic here means Code.gs — which handles every RSVP read and write — gains
     a single line.

   THREE RULES THIS FILE EXISTS TO ENFORCE:

   1. The reply to the browser is ALWAYS `{ok:true}`, whether the address matched,
      didn't match, was rate-limited or blew up. Everyone at this wedding knows
      everyone else's name and email, so a different answer for a match would
      turn this into a "who's invited?" oracle.
   2. The link is only ever SENT to the address supplied — never returned to the
      browser. So typing someone else's address just mails them their own link.
   3. The address is never written to RSVP_Log. The log records that a request
      happened, not whose.

   OUTBOUND EMAIL IS OFF BY DEFAULT: nothing is sent unless the Script
   Property SEND_EMAILS is 'true' (see _sendOrLog_ in Code.gs). With it off,
   the would-be email is written to the execution log instead.

   Requires Code.gs (CONTACTS_TAB, RSVP_TAB, _headerMap_, _json_, _sha256Hex_,
   _appendLog_, _sendOrLog_).
   ============================================================================ */

/** Per-address requests allowed per hour. Low: a guest needs one, not ten, and
 *  MailApp's daily quota (~100 on a consumer account) is shared with the photo
 *  notifier. */
var LINK_REQ_MAX_PER_HOUR = 3;

function _handleLinkRequest_(payload) {
  var neutral = _json_({ ok: true }); // the ONLY thing this ever returns
  try {
    var email = String((payload && payload.email) || '').trim().toLowerCase();
    if (!email || email.indexOf('@') < 1 || email.length > 254) return neutral;

    // Rate limit per address, so nobody can flood a guest's inbox.
    var cache = CacheService.getScriptCache();
    var key = 'linkreq_' + _sha256Hex_(email).slice(0, 24);
    var seen = parseInt(cache.get(key) || '0', 10);
    if (seen >= LINK_REQ_MAX_PER_HOUR) return neutral;
    cache.put(key, String(seen + 1), 3600);

    var found = _findHouseholdByEmail_(email);
    if (!found || !found.link) {
      _appendLog_('-', 'requestLink', 'no_match', {}); // never the address
      return neutral;
    }

    _sendLinkEmail_(email, found, (payload && payload.language) || found.language);
    _appendLog_('-', 'requestLink', 'sent', {});
    return neutral;
  } catch (err) {
    // Even a crash must not tell the caller anything.
    try { _appendLog_('-', 'requestLink', 'error: ' + String(err), {}); } catch (e) {}
    return neutral;
  }
}

/**
 * Find the household whose personal link belongs to this address.
 *
 * Email lives on the contacts tab; RSVP_Link lives on the RSVP tab. They're
 * joined by Guest_ID. A +1's address resolves to their primary's household, so a
 * spouse asking gets the right link rather than nothing.
 */
function _findHouseholdByEmail_(email) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var contacts = ss.getSheetByName(CONTACTS_TAB);
  var rsvp = ss.getSheetByName(RSVP_TAB);
  if (!contacts || !rsvp) return null;

  var cVals = contacts.getDataRange().getValues();
  var c = _headerMap_(cVals[0]);
  if (c['Email'] == null) return null;

  var guestId = '';
  var primaryName = '';
  for (var i = 1; i < cVals.length; i++) {
    var cell = String(cVals[i][c['Email']] || '').trim().toLowerCase();
    if (!cell || cell.indexOf(email) === -1) continue;
    // The cell may hold several addresses; require an exact match on one.
    var parts = cell.split(/[,;\s]+/);
    var hit = false;
    for (var p = 0; p < parts.length; p++) if (parts[p] === email) hit = true;
    if (!hit) continue;

    if (c['Guest_ID'] != null) guestId = String(cVals[i][c['Guest_ID']] || '').trim();
    if (c['Primary Guest'] != null) primaryName = String(cVals[i][c['Primary Guest']] || '').trim();
    // A primary's own row has no "Primary Guest" value; fall back to their name.
    if (!primaryName && c['Name'] != null) primaryName = String(cVals[i][c['Name']] || '').trim();
    break;
  }
  if (!guestId && !primaryName) return null;

  var rVals = rsvp.getDataRange().getValues();
  var r = _headerMap_(rVals[0]);
  if (r['RSVP_Link'] == null) return null;

  for (var j = 1; j < rVals.length; j++) {
    var rowId = r['Guest_ID'] != null ? String(rVals[j][r['Guest_ID']] || '').trim() : '';
    var rowName = r['Primary_Name'] != null ? String(rVals[j][r['Primary_Name']] || '').trim() : '';
    var match = (guestId && rowId === guestId) || (primaryName && rowName === primaryName);
    if (!match) continue;
    var link = String(rVals[j][r['RSVP_Link']] || '').trim();
    if (!link) return null; // no link issued yet — say nothing
    return {
      link: link,
      name: rowName || primaryName,
      language: r['RSVP_Language'] != null ? String(rVals[j][r['RSVP_Language']] || 'en') : 'en',
    };
  }
  return null;
}

/** The couple's names as they sign emails. Match src/config/wedding.ts. */
var COUPLE_NAMES = 'Shelly & Ignacius';

/** Send the link. Bilingual, and styled inline so Apple Mail renders it. */
function _sendLinkEmail_(to, found, language) {
  var pt = String(language) === 'pt-BR';
  var name = found.name ? String(found.name).split(' ')[0] : '';

  var subject = pt ? 'Seu link de confirmação: ' + COUPLE_NAMES : 'Your RSVP link: ' + COUPLE_NAMES;
  var hi = name ? (pt ? 'Oi ' + name + '!' : 'Hi ' + name + '!') : (pt ? 'Oi!' : 'Hi!');
  var lead = pt
    ? 'Aqui está seu link pessoal para confirmar presença. Ele é só seu — por favor, não repasse.'
    : "Here's your personal RSVP link. It's yours alone, so please don't forward it.";
  var button = pt ? 'Confirmar presença' : 'Open my RSVP';
  var tail = pt
    ? 'Se precisar de qualquer coisa, é só responder este e-mail.'
    : 'If you need anything, just reply to this email.';

  var html =
    '<div style="font-family:-apple-system,BlinkMacSystemFont,\'SF Pro Text\',Helvetica,Arial,sans-serif;' +
      'font-size:15px;line-height:1.6;color:#1c1813;max-width:520px;">' +
      '<p style="margin:0 0 10px 0;font-size:15px;color:#1c1813;">' + hi + '</p>' +
      '<p style="margin:0 0 22px 0;font-size:15px;color:#1c1813;">' + lead + '</p>' +
      '<p style="margin:0 0 22px 0;">' +
        '<a href="' + found.link + '" style="font-family:-apple-system,BlinkMacSystemFont,Helvetica,' +
          'Arial,sans-serif;font-size:15px;font-weight:600;color:#ffffff;background-color:#bf3a27;' +
          'padding:13px 24px;border-radius:24px;text-decoration:none;display:inline-block;">' +
          button + '</a>' +
      '</p>' +
      '<p style="margin:0 0 18px 0;font-size:13px;line-height:1.5;color:#6e6e73;word-break:break-all;">' +
        found.link + '</p>' +
      '<p style="margin:0;font-size:14px;line-height:1.55;color:#6e6e73;">' + tail + '</p>' +
    '</div>';

  _sendOrLog_(function () {
    MailApp.sendEmail({
      to: to,
      subject: subject,
      body: hi + '\n\n' + lead + '\n\n' + found.link + '\n\n' + tail,
      htmlBody: html,
      name: COUPLE_NAMES,
    });
  }, 'link email for ' + found.name + ' (' + (pt ? 'pt-BR' : 'en') + ')');
}

/**
 * Manual check before deploying a new version. With SEND_EMAILS off (the
 * default) this only logs the match and a dry run; nothing is sent.
 */
function testLinkRequest() {
  var email = 'guest01@wedding.example'; // a demo/guests.csv address
  var found = _findHouseholdByEmail_(String(email).trim().toLowerCase());
  if (!found) {
    Logger.log('No household found for that address — a guest would get the neutral reply.');
    return;
  }
  Logger.log('Matched: ' + found.name + ' (' + found.language + ')\nLink: ' + found.link);
  _sendLinkEmail_(email, found, found.language);
  Logger.log('Done (see the dry-run line above unless SEND_EMAILS is on).');
}
