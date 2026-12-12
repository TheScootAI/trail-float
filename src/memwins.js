// Memory wins (docs/features/memory-budget.md, "Memory wins"): CPU copies that are dead weight once the GPU
// has its own are let go after the upload (the characters' decoded ImageBitmaps, the sign atlas's canvas, the
// grown trees' geometry arrays), and a lost WebGL context is refilled from what is kept (main.js restoreGraphics).
// One switch for the lot: MEMWINS, or ?memwins=0 / ?memwins=1 for one page (not remembered), so a build can be
// compared with and without. Pure: no three.js, no DOM (tests/memwins.test.mjs).

/** On unless a page says otherwise. */
export const MEMWINS = true;

/** Whether the memory wins are on for a page with these URL parameters (a URLSearchParams, or anything with get()). */
export function memwinsOn(params, fallback = MEMWINS) {
  const v = params && params.get ? params.get('memwins') : null;
  if (v == null) return fallback;
  const s = String(v).trim().toLowerCase();
  if (s === '' || s === '1' || s === 'on' || s === 'true' || s === 'yes') return true;
  if (s === '0' || s === 'off' || s === 'false' || s === 'no') return false;
  return fallback;
}

/**
 * The switch for this page (main.js sets `on` before anything is built) and what has been let go so far, in bytes
 * (bitmaps: width x height x 4; the sign canvas: its backing store; trees: the typed arrays' byteLength).
 * `restores` counts lost contexts refilled, `lost` contexts lost.
 */
export const memwins = { on: false, freed: { bitmaps: 0, signCanvas: 0, treeArrays: 0 }, closed: 0, restores: 0, lost: 0 };

/**
 * Let a shared thing go once every user of it has been uploaded. `items` are the users (textures), `keyOf(item)`
 * the thing they share (a texture's Source, whose data is the ImageBitmap; null: never let go), `release(key)`
 * frees it. Returns `uploaded(item)`, to call after each upload (three's texture.onUpdate): true when that upload
 * was the last one its key waited for and the key was released. Later calls for a released key do nothing (a
 * re-upload after a lost context arms a new tracker: track again).
 */
export function releaseAfterUpload(items, keyOf, release) {
  const waiting = new Map(); // key -> Set of items not uploaded yet
  for (const it of items) {
    const k = keyOf(it);
    if (k == null) continue;
    let s = waiting.get(k);
    if (!s) waiting.set(k, (s = new Set()));
    s.add(it);
  }
  return (it) => {
    const k = keyOf(it);
    const s = k == null ? null : waiting.get(k);
    if (!s || !s.delete(it) || s.size) return false;
    waiting.delete(k);
    release(k);
    return true;
  };
}

/** Bytes a decoded image of w x h holds (RGBA8, no mipmaps: what an ImageBitmap or a canvas backing store costs). */
export const imageBytes = (w, h) => Math.max(0, w | 0) * Math.max(0, h | 0) * 4;
