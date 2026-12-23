// Art styles: THE registry and the pick (docs/features/art-styles-plan.md). The owner: "On the first start page
// that just had the Click to Float button, we can add in the different art styles to select to load up. Can we
// load that screen real quick and then load the rest of the app after with the correct textures."; "I just want
// 1-6, not 7 and 8." (Journey and Ink and wash are not wanted.) Storybook and Watercolour were removed (2026-12-05:
// "Remove storybook art style.", "Remove water color art style"): a saved or `?style=` pick of either is not a
// style any more, so it falls back to Original.
//
// The launch page no longer offers the pick (the owner: "can remove the art style selections from the menu now, I
// think the default is all we would go with at this point."): the registry, `?style=` and the save still work as below.
//
// A style is a LOOK ONLY: nothing in land.js, physics.js, the pickers, the colliders or the sound reads it. It is
// decided once, before any shader text is built, so a change is a fresh load of the game (like a detail preset).
//
// No three.js and no DOM beyond `location` / `localStorage` / the page's `window.__tfLaunch`: headless
// (tests/styles.test.mjs). In Node there is no page: the style is always `default`, so the tests and the
// autopilot see the game exactly as it has always been.
//
// Adding or enabling a style is ONE entry here: `status: 'ready'` lets `?style=` or a save pick it (a player would
// also need a control on a page), `'soon'` can never be picked.

/** localStorage key of the saved pick (`STYLE_KEY` is taken: boardstyle.js, the Workshop's `tf-board`). */
export const ART_KEY = 'tf-style';
export const DEFAULT_STYLE = 'default';

/**
 * The styles, in the owner's order. `id` is the `?style=` name and the saved value; `kit` names the set of
 * the style's OWN objects (trees, props, riders built in code: no scans downloaded) or is null for a style that
 * redraws the game's own objects (light, shader text and grade only).
 */
// Locked 2026-12-12 (the owner: "Lock the other art styles for now.  Want anyone who might help test things to concentrate on the default one right now"): flip a style back to 'ready' to open it.
export const STYLES = Object.freeze(
  [
    { id: 'default', label: 'Original', status: 'ready', kit: null },
    { id: 'lowpoly', label: 'Low-poly', status: 'soon', kit: 'lowpoly' },
    { id: 'pixar', label: 'Pixar', status: 'soon', kit: 'pixar' },
    { id: 'cartoon', label: 'Cartoon', status: 'soon', kit: null },
  ].map(Object.freeze),
);

/** The registry entry for an id, or null (own ids only: `constructor`, `__proto__` are not styles). */
export function styleOf(id) {
  return (typeof id === 'string' && STYLES.find((s) => s.id === id)) || null;
}

/** True when `id` is a style a player can have now. */
export function styleReady(id) {
  const s = styleOf(id);
  return !!s && s.status === 'ready';
}

/** The ids a player can have now, in order. */
export const readyStyles = () => STYLES.filter((s) => s.status === 'ready').map((s) => s.id);

/**
 * The style for a page: a pick made on this load (`hint`; no page sets one now), else the URL's `?style=`, else the
 * saved one, else Original; each only if it is ready. No page at all (`params` null: Node) is always Original.
 * @param {URLSearchParams|null} params
 * @param {string|null} [saved] localStorage's ART_KEY
 * @param {string|null} [hint] `window.__tfLaunch.style`, a pick made on the page for this load
 */
export function pickStyle(params, saved = null, hint = null) {
  if (!params) return DEFAULT_STYLE;
  if (params.get('tutorial') === '1') return DEFAULT_STYLE; // Learn to ride is always the Original look (the owner: "It always takes place in default art style")
  for (const id of [hint, params.get('style'), saved]) if (styleReady(id)) return id;
  return DEFAULT_STYLE;
}

/** The saved pick, or null (no storage, nothing saved). Not validated: pickStyle does that. */
export function savedStyle(storage) {
  try {
    return storage ? storage.getItem(ART_KEY) : null;
  } catch {
    return null; // (storage may be unavailable: a private window, a sandboxed frame)
  }
}

/** Remember a pick for the next visit. Only a ready style is ever written; returns whether it was. */
export function saveStyle(id, storage) {
  if (!styleReady(id)) return false;
  try {
    storage.setItem(ART_KEY, id);
    return true;
  } catch {
    return false;
  }
}

/** The page's localStorage, or null (reading the property itself can throw in a sandboxed frame). */
function pageStorage() {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

const PAGE = typeof location !== 'undefined';
/** The art style of this page, decided once when the module loads (before any shader is built). */
export const STYLE_NAME = PAGE
  ? pickStyle(new URLSearchParams(location.search), savedStyle(pageStorage()), (typeof window !== 'undefined' && window.__tfLaunch && window.__tfLaunch.style) || null)
  : DEFAULT_STYLE;
/** Which kit of own objects this page draws with, or null (the game's scans and grown trees). */
export const KIT = styleOf(STYLE_NAME).kit;

/**
 * Clear Light: Original's light and ground pass (docs/features/clear-light.md). Original only; `?clearlight=0`
 * turns it off for this load (A/B). Off in Node unless CLEARLIGHT=1, so tests/original-shader.test.mjs keeps
 * hashing the unchanged text and tests/clearlight.test.mjs hashes the new one.
 */
export const CLEAR_LIGHT = STYLE_NAME === DEFAULT_STYLE && (PAGE
  ? new URLSearchParams(location.search).get('clearlight') !== '0'
  : typeof process !== 'undefined' && !!process.env && process.env.CLEARLIGHT === '1');

/**
 * The second look pass on top of Clear Light (ferns, water, foliage, tread...). `?look=0` turns it off for this
 * load (A/B). Off in Node unless LOOK2=1, so the shader hash tests keep hashing the unchanged text.
 */
export const LOOK2 = CLEAR_LIGHT && (PAGE
  ? new URLSearchParams(location.search).get('look') !== '0'
  : typeof process !== 'undefined' && !!process.env && process.env.LOOK2 === '1');
