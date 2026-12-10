/* ============================================================================
   photo-notify.gs — email when guest photos are waiting for approval.

   Guest uploads land in the Pending folder and stay invisible until someone
   moves them across. Nobody watches a Drive folder, so photos can sit there for
   weeks; this emails you when new ones arrive.

   ▶ ONE-TIME: run `installPhotoNotifyTrigger` (checks hourly).
     Run `testPhotoNotify` first to confirm the email arrives and looks right.
     Run `removePhotoNotifyTrigger` to stop.

   A DIGEST, NOT ONE EMAIL PER UPLOAD. Two reasons: a table of ten guests all
   uploading at once would mean ten emails, and Apps Script on a consumer Google
   account allows roughly 100 emails a day — a busy wedding weekend could exhaust
   that and then fail silently. So this checks on a timer and emails only when the
   pending count has GONE UP since the last email.

   Recipient: the `NOTIFY_EMAIL` Script Property if set, otherwise the account
   that owns the script. Like every email in this kit it is OFF unless the
   Script Property SEND_EMAILS is 'true'; otherwise it logs a dry run.

   Requires photos.gs (PHOTO_PROP + the folder IDs it stores).
   ============================================================================ */

var NOTIFY_PROP = {
  email: 'NOTIFY_EMAIL', // optional override; defaults to the script owner
  lastCount: 'PHOTO_NOTIFY_LAST_COUNT',
  lastAt: 'PHOTO_NOTIFY_LAST_AT',
};

/** How many thumbnails to show in the email. */
var NOTIFY_MAX_THUMBS = 6;

/**
 * The scheduled check. Emails only when there are pending photos AND the count
 * has risen since the last email — so approving some, or a quiet hour, sends
 * nothing.
 */
function notifyPendingPhotos() {
  var props = PropertiesService.getScriptProperties();
  var pendingId = props.getProperty(PHOTO_PROP.pending);
  if (!pendingId) {
    Logger.log('No pending folder — run setupPhotoFolders() first.');
    return;
  }

  var pending = DriveApp.getFolderById(pendingId);
  var files = [];
  var it = pending.getFiles();
  while (it.hasNext()) files.push(it.next());

  var count = files.length;
  var last = parseInt(props.getProperty(NOTIFY_PROP.lastCount) || '0', 10);

  if (count === 0) {
    props.setProperty(NOTIFY_PROP.lastCount, '0');
    Logger.log('Nothing pending.');
    return;
  }
  if (count <= last) {
    Logger.log('Pending: ' + count + ' — already told you about ' + last + '. No email.');
    return;
  }

  _sendPendingPhotoEmail_(files, count, count - last, pending.getUrl());
  props.setProperty(NOTIFY_PROP.lastCount, String(count));
  props.setProperty(NOTIFY_PROP.lastAt, new Date().toISOString());
  Logger.log('Emailed: ' + count + ' pending (' + (count - last) + ' new).');
}

/** Send now regardless of state, to check the setup works. */
function testPhotoNotify() {
  var props = PropertiesService.getScriptProperties();
  var pendingId = props.getProperty(PHOTO_PROP.pending);
  if (!pendingId) throw new Error('Run setupPhotoFolders() first.');
  var pending = DriveApp.getFolderById(pendingId);
  var files = [];
  var it = pending.getFiles();
  while (it.hasNext()) files.push(it.next());
  _sendPendingPhotoEmail_(files, files.length, files.length, pending.getUrl());
  Logger.log('Test digest done for ' + _notifyRecipient_() + ' (' + files.length + ' pending).');
}

function _notifyRecipient_() {
  var override = PropertiesService.getScriptProperties().getProperty(NOTIFY_PROP.email);
  return override || Session.getEffectiveUser().getEmail();
}

/**
 * Apple Mail ignores CSS classes and stylesheets, so every element carries its
 * own inline style, with explicit font-family/size/line-height and hex colors.
 * Thumbnails are embedded inline (Drive's own thumbnails) so the photos can be
 * judged from the phone without opening Drive.
 */
function _sendPendingPhotoEmail_(files, count, newCount, folderUrl) {
  // Newest first, so a big backlog still shows what just came in.
  files.sort(function (a, b) {
    return b.getDateCreated().getTime() - a.getDateCreated().getTime();
  });

  var tz = Session.getScriptTimeZone();
  var inlineImages = {};
  var rows = '';

  for (var i = 0; i < files.length && i < NOTIFY_MAX_THUMBS; i++) {
    var f = files[i];
    var who = String(f.getDescription() || '').replace(/^Uploaded by:\s*/, '') || 'a guest';
    var when = Utilities.formatDate(f.getDateCreated(), tz, 'd MMM, h:mm a');
    var cid = 'thumb' + i;
    var thumb = '';
    try {
      var t = f.getThumbnail();
      if (t) {
        inlineImages[cid] = t;
        thumb = '<img src="cid:' + cid + '" width="120" alt="" ' +
                'style="display:block;border-radius:10px;border:1px solid #d2d2d7;" />';
      }
    } catch (e) {
      // Thumbnails aren't always ready straight after upload — text is enough.
    }
    if (!thumb) {
      thumb = '<div style="width:120px;height:90px;border-radius:10px;background-color:#f4f1e8;' +
              'border:1px solid #d2d2d7;"></div>';
    }
    rows +=
      '<tr>' +
        '<td style="padding:0 14px 14px 0;vertical-align:top;">' + thumb + '</td>' +
        '<td style="padding:0 0 14px 0;vertical-align:top;font-family:-apple-system,BlinkMacSystemFont,' +
          '\'SF Pro Text\',Helvetica,Arial,sans-serif;font-size:14px;line-height:1.5;color:#1c1813;">' +
          '<strong style="font-size:14px;color:#1c1813;">' + _esc_(who) + '</strong><br />' +
          '<span style="font-size:13px;color:#6e6e73;">' + _esc_(when) + '</span><br />' +
          '<a href="' + f.getUrl() + '" style="font-size:13px;color:#bf3a27;">Open in Drive</a>' +
        '</td>' +
      '</tr>';
  }

  var more = count > NOTIFY_MAX_THUMBS ? (count - NOTIFY_MAX_THUMBS) : 0;
  var headline = count === 1 ? '1 photo is waiting for you' : count + ' photos are waiting for you';
  var subject = count === 1
    ? '1 wedding photo to approve'
    : count + ' wedding photos to approve';

  var html =
    '<div style="font-family:-apple-system,BlinkMacSystemFont,\'SF Pro Text\',Helvetica,Arial,sans-serif;' +
      'font-size:15px;line-height:1.6;color:#1c1813;max-width:560px;">' +
      '<p style="font-family:-apple-system,BlinkMacSystemFont,Helvetica,Arial,sans-serif;font-size:19px;' +
        'line-height:1.3;color:#1c1813;margin:0 0 6px 0;"><strong>' + headline + '</strong></p>' +
      '<p style="font-family:-apple-system,BlinkMacSystemFont,Helvetica,Arial,sans-serif;font-size:14px;' +
        'line-height:1.5;color:#6e6e73;margin:0 0 20px 0;">' +
        newCount + (newCount === 1 ? ' new since' : ' new since') + ' the last email. ' +
        'Guest photos stay hidden from the gallery until you approve them.</p>' +
      '<table cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;">' + rows + '</table>' +
      (more
        ? '<p style="font-family:-apple-system,BlinkMacSystemFont,Helvetica,Arial,sans-serif;font-size:14px;' +
          'line-height:1.5;color:#6e6e73;margin:0 0 20px 0;">…and ' + more + ' more.</p>'
        : '') +
      '<p style="margin:22px 0 8px 0;">' +
        '<a href="' + folderUrl + '" style="font-family:-apple-system,BlinkMacSystemFont,Helvetica,Arial,' +
          'sans-serif;font-size:15px;font-weight:600;color:#ffffff;background-color:#bf3a27;' +
          'padding:12px 22px;border-radius:24px;text-decoration:none;display:inline-block;">' +
          'Review in Drive</a>' +
      '</p>' +
      '<p style="font-family:-apple-system,BlinkMacSystemFont,Helvetica,Arial,sans-serif;font-size:13px;' +
        'line-height:1.55;color:#6e6e73;margin:16px 0 0 0;">' +
        'To approve: drag the good ones into the <em>Approved (guests)</em> folder — or run ' +
        '<code style="font-size:12px;">approveAllPending()</code> in the Apps Script editor to approve ' +
        'everything at once. Anything you leave in Pending stays invisible.</p>' +
    '</div>';

  var plain =
    headline + ' (' + newCount + ' new).\n\n' +
    'Guest photos stay hidden until approved.\n' +
    'Review: ' + folderUrl + '\n\n' +
    'To approve: drag them into the "Approved (guests)" folder, or run approveAllPending().';

  _sendOrLog_(function () {
    MailApp.sendEmail({
      to: _notifyRecipient_(),
      subject: subject,
      body: plain,
      htmlBody: html,
      inlineImages: inlineImages,
      name: 'Wedding Photos',
    });
  }, 'pending-photo digest: ' + headline);
}

function _esc_(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Check hourly. Replaces any existing trigger, so it's safe to re-run. */
function installPhotoNotifyTrigger() {
  removePhotoNotifyTrigger();
  ScriptApp.newTrigger('notifyPendingPhotos').timeBased().everyHours(1).create();
  Logger.log('Hourly check installed. Emails go to ' + _notifyRecipient_() +
             ' — and only when the pending count rises.');
}

function removePhotoNotifyTrigger() {
  var removed = 0;
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'notifyPendingPhotos') {
      ScriptApp.deleteTrigger(t);
      removed++;
    }
  });
  Logger.log('Removed ' + removed + ' photo-notify trigger(s).');
}
