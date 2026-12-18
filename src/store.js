/**
 * Local persistence for the artwork customisations made in the admin atelier.
 *
 * Everything lives in the browser (IndexedDB): text fields as JSON and
 * uploaded images as Blobs. There is no backend and no database server —
 * the homepage reads the same store on boot and applies any saved override.
 */

export const SYNC_CHANNEL = 'aurelia-artworks-sync';
const SYNC_PING_KEY = 'aurelia-artworks-ping';
const DB_NAME = 'aurelia-atelier';
const DB_VERSION = 1;
const STORE_NAME = 'artworks';

/** Editable text fields of an artwork module. */
export const TEXT_KEYS = ['title', 'tagline', 'lead', 'body', 'linkName', 'linkUrl'];

const asString = (value) => (value == null ? '' : String(value));

/** Split a body value (blank-line separated string, or legacy array) into paragraphs. */
export function splitParagraphs(value) {
  if (Array.isArray(value)) {
    return value.map((p) => asString(p).replace(/\r\n?/g, '\n').trim()).filter(Boolean);
  }
  return asString(value)
    .replace(/\r\n?/g, '\n')
    .split(/\n[ \t]*\n+/)
    .map((p) =>
      p
        .split('\n')
        .map((line) => line.trim())
        .join('\n')
        .trim()
    )
    .filter(Boolean);
}

const normalizeBody = (value) => splitParagraphs(value).join('\n\n');

/** Records saved before the field set was slimmed down carry titleZh / metUrl etc. */
function isLegacyText(src) {
  return (
    !('linkName' in src) &&
    !('linkUrl' in src) &&
    ('titleZh' in src || 'metUrl' in src || 'artist' in src || 'quote' in src)
  );
}

/** Snapshot the editable text of an artwork (defaults or already overridden). */
export function pickText(art) {
  const out = {};
  for (const key of TEXT_KEYS) {
    if (key === 'body') out.body = normalizeBody(art.body);
    else out[key] = asString(art[key]);
  }
  return out;
}

export function cloneText(text) {
  return JSON.parse(JSON.stringify(text));
}

/** Canonical, trimmed shape used for comparisons and for storage. */
export function normalizeText(text) {
  const src = text && typeof text === 'object' ? text : {};
  const clean = (value) => asString(value).replace(/\r\n?/g, '\n').trim();
  const legacy = isLegacyText(src);
  const out = {};
  out.title = clean(legacy ? src.titleZh || src.title : src.title);
  out.tagline = clean(src.tagline);
  out.lead = clean(src.lead);
  out.body = normalizeBody(src.body);
  out.linkName =
    clean(src.linkName) || (legacy && clean(src.metUrl) ? 'The Metropolitan Museum of Art' : '');
  out.linkUrl = clean(src.linkUrl) || (legacy ? clean(src.metUrl) : '');
  return out;
}

export function textsEqual(a, b) {
  return JSON.stringify(normalizeText(a)) === JSON.stringify(normalizeText(b));
}

/** Copy an override snapshot onto an artwork entry (mutates `art`). */
export function applyText(art, text) {
  if (!text || typeof text !== 'object') return;
  const t = normalizeText(text);
  art.title = t.title;
  art.tagline = t.tagline;
  art.lead = t.lead;
  art.body = splitParagraphs(t.body);
  art.linkName = t.linkName;
  art.linkUrl = t.linkUrl;
}

/* ------------------------------------------------------------------ */
/*  IndexedDB                                                          */
/* ------------------------------------------------------------------ */
let dbPromise = null;

function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is not available in this browser'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'slug' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Unable to open the local store'));
    req.onblocked = () => reject(new Error('The local store is blocked by another tab'));
  });
  dbPromise.catch(() => {
    dbPromise = null;
  });
  return dbPromise;
}

/** @returns {Promise<Record<string, {slug:string, text?:object, image?:object, updatedAt?:number}>>} */
export async function loadAllOverrides() {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const req = db.transaction(STORE_NAME, 'readonly').objectStore(STORE_NAME).getAll();
    req.onsuccess = () => {
      const map = {};
      for (const rec of req.result || []) {
        if (rec && typeof rec.slug === 'string') map[rec.slug] = rec;
      }
      resolve(map);
    };
    req.onerror = () => reject(req.error || new Error('Unable to read the local store'));
  });
}

export async function saveOverride(record) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(record);
    tx.oncomplete = () => resolve(record);
    tx.onerror = () => reject(tx.error || new Error('Unable to write to the local store'));
    tx.onabort = () => reject(tx.error || new Error('The local store write was aborted'));
  });
}

export async function deleteOverride(slug) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(slug);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Unable to update the local store'));
    tx.onabort = () => reject(tx.error || new Error('The local store write was aborted'));
  });
}

export async function clearOverrides() {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Unable to clear the local store'));
    tx.onabort = () => reject(tx.error || new Error('The local store write was aborted'));
  });
}

/* ------------------------------------------------------------------ */
/*  Frame fitting (uploaded images reshape the gilded frame)           */
/* ------------------------------------------------------------------ */

/**
 * Vertical clearance of the picture wall in world metres: from the top of
 * the dado rail to the bottom of the frieze. Every frame (mouldings + crest
 * excluded, like the original hanging) must stay inside this band.
 */
export const FRAME_SLOT = Object.freeze({ top: 5.34, bottom: 1.42 });

/** Remember an artwork's original hanging box before any override refits it. */
function frameBase(art) {
  if (!art._frameBase) {
    art._frameBase = {
      aspect: art.imageAspect,
      outerW: art.position.w + 2 * art.frameWidth,
      y: art.position.y,
      fw: art.frameWidth,
    };
  }
  return art._frameBase;
}

/**
 * Fit a frame for an image of `aspect` (width / height) into the artwork's bay.
 *
 * - The frame is never wider than the original one, so it cannot collide
 *   with the pilasters on either side.
 * - It is never taller than the dado-to-frieze band, so a tall portrait in a
 *   landscape bay shrinks in width instead of hitting the cornice.
 * - The moulding width stays constant; inside it the canvas takes the exact
 *   aspect of the image, so nothing is cropped or stretched.
 *
 * With the artwork's original aspect the result reproduces the default
 * hanging exactly, which keeps the stock gallery pixel-identical.
 */
export function fitFrameToAspect(art, aspect) {
  const base = frameBase(art);
  const a = Number.isFinite(aspect) && aspect > 0 ? aspect : base.aspect;
  const fw = base.fw;
  const maxCanvasW = Math.max(0.4, base.outerW - 2 * fw);
  const maxCanvasH = Math.max(0.4, FRAME_SLOT.top - FRAME_SLOT.bottom - 2 * fw);
  const w = Math.min(maxCanvasW, maxCanvasH * a);
  const h = w / a;
  const half = h / 2 + fw;
  let y = base.y;
  if (y + half > FRAME_SLOT.top) y = FRAME_SLOT.top - half;
  if (y - half < FRAME_SLOT.bottom) y = FRAME_SLOT.bottom + half;
  return { aspect: a, w, h, y, fw, outerW: w + 2 * fw, outerH: h + 2 * fw };
}

/** Apply a fitted layout onto the live artwork entry before the 3D scene builds. */
export function applyFrameAspect(art, aspect) {
  const fit = fitFrameToAspect(art, aspect);
  art.imageAspect = fit.aspect;
  art.position.w = fit.w;
  art.position.y = fit.y;
  return fit;
}

/* ------------------------------------------------------------------ */
/*  Homepage integration                                               */
/* ------------------------------------------------------------------ */

/**
 * Apply every saved override onto the in-memory artwork list.
 * Uploaded image Blobs are exposed through object URLs for the WebGL
 * texture loader and the DOM <img> elements; their real aspect ratio
 * replaces the stock one so the frame is rebuilt to match the picture.
 */
export async function applyStoredOverrides(list) {
  const records = await loadAllOverrides();
  let applied = 0;
  for (const art of list) {
    const rec = records[art.slug];
    if (!rec) continue;
    let touched = false;
    if (rec.text) {
      applyText(art, rec.text);
      touched = true;
    }
    const img = rec.image;
    if (img && typeof Blob !== 'undefined' && img.full instanceof Blob) {
      art.image = URL.createObjectURL(img.full);
      art.thumb = URL.createObjectURL(img.thumb instanceof Blob ? img.thumb : img.full);
      const aspect = img.width > 0 && img.height > 0 ? img.width / img.height : null;
      if (aspect) applyFrameAspect(art, aspect);
      touched = true;
    }
    if (touched) applied++;
  }
  return applied;
}

/** Tell any open homepage tab that the saved collection changed. */
export function notifyArtworkUpdate() {
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const channel = new BroadcastChannel(SYNC_CHANNEL);
      channel.postMessage({ type: 'artworks-updated' });
      channel.close();
    }
  } catch {
    /* ignore */
  }
  try {
    window.localStorage.setItem(SYNC_PING_KEY, String(Date.now()));
  } catch {
    /* ignore */
  }
}

/** Subscribe a page to update notifications coming from the admin page. */
export function subscribeArtworkUpdates(callback) {
  let channel = null;
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      channel = new BroadcastChannel(SYNC_CHANNEL);
      channel.addEventListener('message', (e) => {
        if (e.data && e.data.type === 'artworks-updated') callback();
      });
    }
  } catch {
    channel = null;
  }
  const onStorage = (e) => {
    if (e.key === SYNC_PING_KEY) callback();
  };
  window.addEventListener('storage', onStorage);
  return () => {
    try {
      if (channel) channel.close();
    } catch {
      /* ignore */
    }
    window.removeEventListener('storage', onStorage);
  };
}
