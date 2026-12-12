// Switching riders without the wait: the rules for which character file to fetch next in the
// background, when that is allowed, which pick is the current one for each body (the last pick
// wins), and how many built characters each body keeps. No three.js, no DOM (tested).
//
// The owner: "The characters take to long to load when switching. Need to have a placeholder that
// goes there or something else." Measured: the download is the whole wait (8.2 s of 8.4 s at
// 1.6 Mbps; building the character is 25 to 45 ms), so the fix is fetching the files ahead and a
// stand-in on the board meanwhile. docs/features/rider-loading.md.

/** Characters with nothing to download. */
export const BUILT_IN = new Set(['mannequin']);

/**
 * The order to fetch the other characters in: the current pick's neighbours (the ‹ › arrows: next,
 * then previous), then outwards from it either way, skipping what is built in or already `have`.
 * @param ids every rider id in chip order  @param current the player's pick  @param have ids whose file is fetched or on its way
 */
export function prefetchOrder(ids, current, have = new Set()) {
  const n = ids.length;
  const at = Math.max(0, ids.indexOf(current));
  const out = [];
  for (let d = 0; d < n; d++) {
    for (const k of [at + d, at - d]) {
      const id = ids[((k % n) + n) % n];
      if (id !== current && !BUILT_IN.has(id) && !have.has(id) && !out.includes(id)) out.push(id);
    }
  }
  return out;
}

/**
 * May the game fetch characters nobody has picked yet? Not with Save-Data on, nor on a 2G link.
 * A browser without the Network Information API (iPhone Safari) says nothing: that is a yes.
 * @param connection navigator.connection, or undefined
 */
export function prefetchAllowed(connection) {
  if (!connection) return true;
  if (connection.saveData) return false;
  return !['slow-2g', '2g'].includes(connection.effectiveType);
}

/**
 * Which friend rides in which slot: a friend who stays keeps their slot (and the character built
 * for it), newcomers fill the free ones in pick order. Tapping a third friend in used to shift the
 * one who stayed into the other slot, rebuilding a character already on the trail.
 * @param current the slots' names now ('' empty)  @param names who rides along (at most `current.length`)
 */
export function keepSlots(current, names) {
  const want = names.filter(Boolean).slice(0, current.length);
  const out = current.map((n) => (n && want.includes(n) ? n : ''));
  for (const n of want) if (!out.includes(n)) out[out.indexOf('')] = n;
  return out;
}

/**
 * The current pick of each body ('player', 'friend0', 'friend1'): each pick is a ticket, a load
 * that settles after another pick for the same body was made is stale and is told so.
 * `pending` counts the bodies whose current pick has not arrived: what the Ride button waits for.
 */
export class Picks {
  constructor() {
    this.cur = new Map(); // body -> { name, n, done }
    this.n = 0;
  }
  /** A new pick for `body`. @returns its ticket */
  begin(body, name) {
    const t = { body, name, n: ++this.n, done: false };
    this.cur.set(body, t);
    return t;
  }
  /** A pick with nothing to wait for (a built-in character, an empty slot). */
  none(body, name = '') {
    const t = this.begin(body, name);
    t.done = true;
    return t;
  }
  /** Is this ticket still its body's current pick? */
  current(t) {
    return this.cur.get(t.body) === t;
  }
  /** The load for this ticket has settled (arrived or failed). @returns whether it is still current */
  settle(t) {
    t.done = true;
    return this.current(t);
  }
  /** The name `body` is waiting for, or null when nothing is outstanding. */
  waiting(body) {
    const t = this.cur.get(body);
    return t && !t.done ? t.name : null;
  }
  get pending() {
    let k = 0;
    for (const t of this.cur.values()) if (!t.done) k++;
    return k;
  }
}

/**
 * Built characters for one body, most recently used last. At most `cap` are kept, the one the
 * body wears included; the oldest of the others is handed to `dispose` and forgotten, so a
 * later pick builds it afresh from the downloaded file.
 */
export class Built {
  constructor(cap, dispose = () => {}) {
    this.cap = Math.max(1, cap);
    this.dispose = dispose;
    this.map = new Map(); // name -> character
    this.worn = '';
  }
  get(name) {
    if (!this.map.has(name)) return null;
    const v = this.map.get(name);
    this.map.delete(name);
    this.map.set(name, v); // most recently used
    return v;
  }
  has(name) {
    return this.map.has(name);
  }
  /** The body now wears `name` (or nobody built: ''); it is never evicted while worn. */
  wear(name) {
    this.worn = name;
    if (this.map.has(name)) this.get(name);
    this.trim();
  }
  put(name, value) {
    if (this.map.has(name) && this.map.get(name) !== value) this.dispose(this.map.get(name));
    this.map.delete(name);
    this.map.set(name, value);
    this.trim();
  }
  trim() {
    for (const name of this.map.keys()) {
      if (this.map.size <= this.cap) break;
      if (name === this.worn) continue;
      const v = this.map.get(name);
      this.map.delete(name);
      this.dispose(v);
    }
  }
  /** Forget `name` now (never the worn one): disposed, so a later pick builds it afresh. True if it was dropped. */
  drop(name) {
    if (name === this.worn || !this.map.has(name)) return false;
    const v = this.map.get(name);
    this.map.delete(name);
    this.dispose(v);
    return true;
  }
  get names() {
    return [...this.map.keys()];
  }
}
