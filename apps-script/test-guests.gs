/* ============================================================================
   test-guests.gs — seed a few labeled TEST households so you can run an
   end-to-end RSVP test, then remove them. Safe on a COPY of the sheet.

   Run `seedTestGuests` → read the Execution log for 5 ready-to-use links.
   Run `removeTestGuests` when you're done to delete every "ZZ TEST" row.

   Reuses the setup.gs steps (ensureGuestIds/createRsvpTabs/seedRsvpRows/
   seedTokens), so keep setup.gs in the same project. Each test guest's
   entitlements are then overridden directly on the RSVP tab so you can exercise
   every path: solo, +1, family-only rehearsal, children+ages, and the lot.
   ============================================================================ */

function seedTestGuests() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var CONTACTS = CONTACTS_TAB;
  var RSVPT = 'RSVP';

  // name + desired entitlements (plusOne 0/1 · children int · family bool)
  var TESTS = [
    { name: 'ZZ TEST — Solo',     plusOne: 0, children: 0, family: false },
    { name: 'ZZ TEST — Plus One', plusOne: 1, children: 0, family: false },
    { name: 'ZZ TEST — Family',   plusOne: 1, children: 0, family: true  },
    { name: 'ZZ TEST — Two Kids', plusOne: 0, children: 2, family: false },
    { name: 'ZZ TEST — The Lot',  plusOne: 1, children: 3, family: true  },
  ];

  var contacts = ss.getSheetByName(CONTACTS);
  if (!contacts) throw new Error('Contacts tab not found: ' + CONTACTS);

  // 1) Append any missing test rows to the Guests tab.
  var cValues = contacts.getDataRange().getValues();
  var cHeader = cValues[0];
  var ci = {};
  for (var i = 0; i < cHeader.length; i++) ci[cHeader[i]] = i;
  var nameCol = ci['Name'];
  if (nameCol == null) throw new Error('No "Name" column on the Guests tab.');
  var roleCol = ci['Guest Role'];

  var have = {};
  for (var r = 1; r < cValues.length; r++) have[String(cValues[r][nameCol]).trim()] = true;

  var toAppend = [];
  TESTS.forEach(function (t) {
    if (have[t.name]) return;
    var row = new Array(cHeader.length).fill('');
    row[nameCol] = t.name;
    if (roleCol != null) row[roleCol] = 'Primary';
    toAppend.push(row);
  });
  if (toAppend.length) {
    contacts.getRange(contacts.getLastRow() + 1, 1, toAppend.length, cHeader.length).setValues(toAppend);
  }

  // 2) Seed IDs + RSVP rows + tokens (reuses setup.gs).
  ensureGuestIds();
  createRsvpTabs();
  seedRsvpRows();
  seedTokens({ regenerateTokens: false });

  // 3) Override entitlements on the RSVP rows for the test guests, by name.
  var rsvp = ss.getSheetByName(RSVPT);
  var rValues = rsvp.getDataRange().getValues();
  var rHeader = rValues[0];
  var m = {};
  for (var j = 0; j < rHeader.length; j++) m[rHeader[j]] = j;

  var links = [];
  for (var rr = 1; rr < rValues.length; rr++) {
    var pname = String(rValues[rr][m['Primary_Name']] || '').trim();
    var match = null;
    TESTS.forEach(function (t) { if (t.name === pname) match = t; });
    if (!match) continue;
    rValues[rr][m['PlusOne_Allowed']] = !!match.plusOne;
    rValues[rr][m['Children_Allowed']] = match.children;
    rValues[rr][m['Invited_RehearsalDinner']] = !!match.family;
    links.push(match.name + '  →  ' + String(rValues[rr][m['RSVP_Link']] || '(no link)'));
  }
  rsvp.getRange(1, 1, rValues.length, rHeader.length).setValues(rValues);

  Logger.log('TEST GUEST LINKS (open each in a browser):\n\n' + links.join('\n\n'));
  return links;
}

/** Delete every "ZZ TEST" row from both the contacts and RSVP tabs. */
function removeTestGuests() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var targets = [
    [CONTACTS_TAB, 'Name'],
    ['RSVP', 'Primary_Name'],
  ];
  var removed = 0;
  targets.forEach(function (pair) {
    var sh = ss.getSheetByName(pair[0]);
    if (!sh) return;
    var vals = sh.getDataRange().getValues();
    var idx = vals[0].indexOf(pair[1]);
    if (idx < 0) return;
    for (var r = vals.length - 1; r >= 1; r--) {
      if (/^ZZ TEST/.test(String(vals[r][idx] || ''))) {
        sh.deleteRow(r + 1);
        removed++;
      }
    }
  });
  Logger.log('Removed ' + removed + ' ZZ TEST row(s) across both tabs.');
}
