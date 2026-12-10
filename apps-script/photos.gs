/* ============================================================================
   photos.gs — guest photo upload + gallery, backed by Google Drive.

   Token-gated (only invited guests, via their RSVP token), MODERATED (guest
   uploads land in a Pending folder until you approve them), stored in Drive.
   Couple uploads (carrying the secret couple key) skip moderation and show
   under "Captured by us".

   Integrates with Code.gs's single Web App:
     • doGet  ?photos=1            → _listApprovedPhotos_()  (public; no token)
     • doPost {action:'uploadPhoto', token, dataBase64, mimeType, filename,
               coupleKey?}         → _handlePhotoUpload_()

   ▶ ONE-TIME: run `setupPhotoFolders` → creates the Drive folders + a couple
     key, stores their IDs in Script Properties, and logs the folder links +
     the couple upload key. Re-runnable (idempotent). No folder IDs live in
     code: each deployment makes its own folders.
   ▶ TO APPROVE guest photos: review the Pending folder in Drive, then either
     drag good ones into the Approved folder, or run `approveAllPending`.

   // VERIFY against developers.google.com/apps-script Drive service docs:
   // File.moveTo / setSharing signatures + Drive payload/exec limits.
   ============================================================================ */

var PHOTO_PROP = {
  pending: 'PHOTOS_PENDING_ID',
  guests: 'PHOTOS_GUESTS_ID',
  couple: 'PHOTOS_COUPLE_ID',
  coupleKey: 'COUPLE_PHOTO_KEY',
};
var PHOTO_MAX_BYTES = 12 * 1024 * 1024; // 12 MB hard cap per file (client resizes first)
var PHOTO_MAX_PER_MIN = 12; // per-token upload throttle

function setupPhotoFolders() {
  var props = PropertiesService.getScriptProperties();
  function ensure(key, name) {
    var id = props.getProperty(key);
    if (id) { try { return DriveApp.getFolderById(id); } catch (e) {} }
    var f = DriveApp.createFolder(name);
    props.setProperty(key, f.getId());
    return f;
  }
  var pending = ensure(PHOTO_PROP.pending, 'Wedding Photos - Pending (guest, awaiting approval)');
  var guests = ensure(PHOTO_PROP.guests, 'Wedding Photos - Approved (guests)');
  var couple = ensure(PHOTO_PROP.couple, 'Wedding Photos - Our Photos (couple)');
  var key = props.getProperty(PHOTO_PROP.coupleKey);
  if (!key) {
    key = Utilities.getUuid().replace(/-/g, '').slice(0, 12);
    props.setProperty(PHOTO_PROP.coupleKey, key);
  }
  Logger.log(
    'Photo folders ready.\n' +
    'Pending (review here): ' + pending.getUrl() + '\n' +
    'Approved — guests:     ' + guests.getUrl() + '\n' +
    'Our photos — couple:   ' + couple.getUrl() + '\n\n' +
    'COUPLE UPLOAD KEY: ' + key + '\n' +
    'Couple upload link (no token needed; keep it private):\n' +
    '  ' + DISTRIBUTION_BASE.replace(/\/rsvp$/, '/share') + '?k=' + key
  );
}

function _handlePhotoUpload_(payload) {
  try {
    var props = PropertiesService.getScriptProperties();
    var coupleKey = props.getProperty(PHOTO_PROP.coupleKey);
    var isCouple = !!(coupleKey && payload.coupleKey && payload.coupleKey === coupleKey);

    // Guests must present a valid household token; the couple use the secret key
    // (no token needed) and their photos publish straight to "Captured by us".
    var uploader = 'the couple';
    if (!isCouple) {
      if (!payload.token) return _json_({ ok: false, error: 'missing_token' });
      var ctx = _resolveHousehold_(_sha256Hex_(payload.token));
      if (!ctx) return _json_({ ok: false, error: 'invalid_token' });
      uploader = String(ctx.row[ctx.col.Primary_Name] || '');
    }

    // Throttle: per-token bucket for guests, a shared 'couple' bucket otherwise.
    var cache = CacheService.getScriptCache();
    var ck = 'photo_' + (isCouple ? 'couple' : _sha256Hex_(payload.token).slice(0, 16));
    var n = parseInt(cache.get(ck) || '0', 10);
    if (n >= PHOTO_MAX_PER_MIN) return _json_({ ok: false, error: 'rate_limited' });
    cache.put(ck, String(n + 1), 60);

    var b64 = payload.dataBase64 || '';
    if (!b64) return _json_({ ok: false, error: 'no_data' });
    var bytes = Utilities.base64Decode(b64);
    if (bytes.length > PHOTO_MAX_BYTES) return _json_({ ok: false, error: 'too_large' });

    var mime = payload.mimeType || 'image/jpeg';
    if (String(mime).indexOf('image/') !== 0) return _json_({ ok: false, error: 'not_an_image' });
    var name = payload.filename ? String(payload.filename).replace(/[^\w.\- ]/g, '_').slice(0, 80) : 'photo.jpg';
    var blob = Utilities.newBlob(bytes, mime, name);

    var folderId = isCouple ? props.getProperty(PHOTO_PROP.couple) : props.getProperty(PHOTO_PROP.pending);
    if (!folderId) return _json_({ ok: false, error: 'not_setup' }); // run setupPhotoFolders()

    var file = DriveApp.getFolderById(folderId).createFile(blob);
    try { file.setDescription('Uploaded by: ' + uploader); } catch (e) {}
    if (isCouple) {
      try { file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); } catch (e) {}
      cache.remove('photo_list');
    }
    return _json_({ ok: true, status: isCouple ? 'published' : 'pending' });
  } catch (err) {
    return _json_({ ok: false, error: 'server_error', detail: String(err) });
  }
}

/** Public list of APPROVED photo file-ids (guests + couple). Cached 60s. */
function _listApprovedPhotos_() {
  try {
    var cache = CacheService.getScriptCache();
    var cached = cache.get('photo_list');
    if (cached) return JSON.parse(cached);

    var props = PropertiesService.getScriptProperties();
    function ids(folderId) {
      var out = [];
      if (!folderId) return out;
      var it = DriveApp.getFolderById(folderId).getFiles();
      while (it.hasNext()) {
        var f = it.next();
        if (String(f.getMimeType()).indexOf('image/') !== 0) continue;
        try { f.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); } catch (e) {}
        out.push(f.getId());
      }
      return out;
    }
    var result = {
      ok: true,
      guests: ids(props.getProperty(PHOTO_PROP.guests)),
      couple: ids(props.getProperty(PHOTO_PROP.couple)),
    };
    cache.put('photo_list', JSON.stringify(result), 60);
    return result;
  } catch (err) {
    return { ok: false, error: 'server_error', detail: String(err), guests: [], couple: [] };
  }
}

/** Approve everything currently in Pending → Approved (guests), share + publish. */
function approveAllPending() {
  var props = PropertiesService.getScriptProperties();
  var pend = props.getProperty(PHOTO_PROP.pending);
  var appr = props.getProperty(PHOTO_PROP.guests);
  if (!pend || !appr) throw new Error('Run setupPhotoFolders() first.');
  var dest = DriveApp.getFolderById(appr);
  var it = DriveApp.getFolderById(pend).getFiles();
  var moved = 0;
  while (it.hasNext()) {
    var f = it.next();
    try { f.moveTo(dest); } catch (e) {
      // Fallback for older runtimes: add to dest, remove from pending.
      dest.addFile(f);
      DriveApp.getFolderById(pend).removeFile(f);
    }
    try { f.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); } catch (e2) {}
    moved++;
  }
  CacheService.getScriptCache().remove('photo_list');
  Logger.log('Approved (moved to guests folder): ' + moved + ' photo(s).');
}
