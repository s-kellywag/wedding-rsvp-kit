/* ============================================================================
   src/lib/photos.ts — client helpers for guest photo upload + gallery display.

   Uploads go through the same /api/rsvp proxy as the RSVP (POST with
   action:'uploadPhoto'); the gallery list is a GET ?photos=1. Images are
   resized in the browser BEFORE upload to keep payloads small (fast + Drive
   stays lean). Display uses Google Drive's sized thumbnail URLs.
   ============================================================================ */

const API = '/api/rsvp';

export interface PhotoList {
  ok: boolean;
  guests: string[]; // Drive file IDs (approved guest photos)
  couple: string[]; // Drive file IDs (couple photos)
  error?: string;
}

/** Drive thumbnail URL for a file id. `-p` asks Google for a face/subject-aware
 *  smart crop, `-h` sets the box (default 4:3 to match the gallery tiles) so the
 *  image arrives pre-cropped and centered on faces.
 *  VERIFY `-p` is honored on the /d/ host on real uploads; fallback is `-c`
 *  (plain center crop) if not. */
export function drivePhoto(id: string, width = 800, height?: number): string {
  const h = height ?? Math.round((width * 3) / 4);
  return `https://lh3.googleusercontent.com/d/${id}=w${width}-h${h}-p`;
}

/** Large, UNCROPPED Drive URL for the click-to-expand lightbox. No `-h`/`-p`,
 *  so Google scales to `size` on the long edge preserving aspect ratio (and
 *  auto-applies EXIF orientation) — the whole photo, full-frame, no clipped faces. */
export function drivePhotoFull(id: string, size = 1600): string {
  return `https://lh3.googleusercontent.com/d/${id}=w${size}`;
}

/** Fetch the approved photo list. Memoized so multiple gallery islands share
 *  one request per page load. */
let _listPromise: Promise<PhotoList> | null = null;
export function listPhotos(): Promise<PhotoList> {
  if (!_listPromise) {
    _listPromise = fetch(`${API}?photos=1`, { headers: { accept: 'application/json' }, cache: 'no-store' })
      .then((r) => r.json())
      .catch(() => ({ ok: false, guests: [], couple: [], error: 'network_error' }) as PhotoList);
  }
  return _listPromise;
}

export interface UploadResult {
  ok: boolean;
  status?: 'pending' | 'published';
  error?: string;
}

/**
 * Resize an image file in-browser to a max dimension, returning base64 JPEG.
 * Keeps uploads to a few hundred KB regardless of the original camera size.
 */
function resizeToBase64(file: File, maxDim = 1600, quality = 0.82): Promise<{ base64: string; mimeType: string }> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      let { width, height } = img;
      if (width > maxDim || height > maxDim) {
        const scale = maxDim / Math.max(width, height);
        width = Math.round(width * scale);
        height = Math.round(height * scale);
      }
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) return reject(new Error('no canvas context'));
      ctx.drawImage(img, 0, 0, width, height);
      const dataUrl = canvas.toDataURL('image/jpeg', quality);
      resolve({ base64: dataUrl.split(',')[1] ?? '', mimeType: 'image/jpeg' });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('could not read image (HEIC? export to JPEG)'));
    };
    img.src = url;
  });
}

/** Upload one photo. `coupleKey` (optional) tags it as a couple photo. */
export async function uploadPhoto(
  token: string,
  file: File,
  coupleKey?: string,
): Promise<UploadResult> {
  try {
    const { base64, mimeType } = await resizeToBase64(file);
    if (!base64) return { ok: false, error: 'resize_failed' };
    const res = await fetch(API, {
      method: 'POST',
      headers: { 'content-type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        action: 'uploadPhoto',
        token,
        coupleKey: coupleKey || undefined,
        filename: file.name,
        mimeType,
        dataBase64: base64,
      }),
    });
    const text = await res.text();
    try {
      return JSON.parse(text) as UploadResult;
    } catch {
      return { ok: false, error: 'http_' + res.status };
    }
  } catch (e) {
    return { ok: false, error: String((e as Error).message || e) };
  }
}

/** Read ?t= and ?k= from the current URL (token + optional couple key).
 *  A household token is *remembered* (localStorage) the first time a guest
 *  arrives with one, so that a later tokenless visit — e.g. tapping the
 *  homepage/gallery "Share your photos" button — still recognizes them rather
 *  than dead-ending on "open your personal link". The couple key is never
 *  persisted (it's a shared secret, kept to the explicit ?k= link). */
/** One household token, one storage key — shared with lib/rsvp.ts, so opening
 *  an RSVP link also recognizes the guest on /share, and vice versa. */
export const TOKEN_KEY = 'wedding_rsvp_token';
export function uploadParamsFromLocation(): { token: string | null; coupleKey: string | null } {
  if (typeof window === 'undefined') return { token: null, coupleKey: null };
  const p = new URLSearchParams(window.location.search);
  let token = p.get('t');
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else token = localStorage.getItem(TOKEN_KEY);
  } catch {
    /* storage blocked (private mode) — fall back to URL only */
  }
  return { token, coupleKey: p.get('k') };
}

/** Coarse, locale-agnostic category for an upload error. Raw codes come from
 *  both the proxy (rsvp.ts) and GAS (photos.gs); see uploadPhoto / the backend.
 *  The guest-facing wording is localized in PhotoUpload.svelte (EN + PT-BR),
 *  keyed off these stable categories — so messages stay co-equal across locales. */
export type UploadErrorCode = 'unreadable' | 'too_large' | 'rate_limited' | 'token' | 'generic';
export function uploadErrorCode(error?: string): UploadErrorCode {
  const e = error || '';
  // Browser couldn't decode the image — almost always an iPhone HEIC.
  if (e === 'resize_failed' || e === 'no_data' || e === 'not_an_image' || /could not read image/i.test(e)) {
    return 'unreadable';
  }
  if (e === 'too_large') return 'too_large';
  if (e === 'rate_limited') return 'rate_limited';
  // No / unrecognized household → likely opened without a personal link.
  if (e === 'missing_token' || e === 'invalid_token') return 'token';
  // Everything else (server / proxy / network) — not the guest's fault.
  return 'generic';
}
