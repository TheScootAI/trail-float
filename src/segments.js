// Segment timing (the owner: "Lets add in some timing of segments.  Different parts of the ride and how
// quickly do i make it through those segments.  Remember the best times etc."). Pure: no three.js, no
// DOM (tests/segments.test.mjs); main.js steps a SegmentTimer for the player in game time, hud.js shows
// the running one, times.js lists the records. Details: docs/features/segments.md.
//
// A segment is a stretch of trail between two trail parameters a < b (world z, as everywhere in
// land.js): each place slot (520 m of z, "Mountain 2"), and the features with a clear start and end
// from the world's own pickers (long steeps, grand hills, rut sections, boulder gardens, trail splits,
// long bridges, the Sidewinder from its top to its bottom). Nothing here samples the ground. The
// pickers are asked only about a few hundred metres just ahead of the player (where the world has
// already built them), never from the start of the trail: a cold scan costs up to half a second.
import { PLACE_PERIOD, getCourse, editorSection, slotType, trailFlows, trailGrandHills, trailLength, trailLongBridges, trailLongSteeps, trailPlaces, trailRutSections } from './world/land.js';
import { trailBoulders, trailSplits } from './world/slowplan.js';
import { trailBurns } from './world/burnplan.js';
import { trailTrips } from './world/tripplan.js';
import { trailVistas, trailRollVistas } from './world/vistaplan.js';

/** localStorage key of the records: { v: 1, segs: { key: { label, kind, s, len, best, last, runs } } } (seconds, metres). */
export const STORE_KEY = 'tf-segment-bests';
/** A run is void once the player is this far (trail parameter) back behind its start line. */
export const BACK_OFF = 3;
/** A jump of the trail parameter in one step bigger than the board's own travel plus this is a teleport (or a cut across switchbacks): every run is void. */
export const JUMP = 10;
/** A run whose board travelled less than this share of the segment's trail length (less CUT_SLACK m) cut across: void. */
export const CUT_SHARE = 0.85;
export const CUT_SLACK = 10;

const TYPE_LABEL = { meadow: 'Meadow', mountain: 'Mountain', stream: 'Stream', lake: 'Lake', cabin: 'Cabin', river: 'River', greatlake: 'Great lake', sidewinder: 'Sidewinder', mushroom: 'Mushroom field' };

/** The course's prefix on every key: the Sidewinder ride lays the world out differently. (Read when asked, never at load: setCourse comes first.) */
const prefix = () => (getCourse() === 'sidewinder' ? 'sw/' : '');

// --- naming the slots: "Mountain 2" is the second mountain slot from the start, from slotType alone (cheap)
const ord = { course: null, n: [0], count: new Map() }; // ord.n[k]: slot k is the n-th of its type (a Sidewinder's second slot repeats its first's)
function ordinalOf(k) {
  if (ord.course !== getCourse()) Object.assign(ord, { course: getCourse(), n: [0], count: new Map() });
  for (let j = ord.n.length; j <= k; j++) {
    const t = slotType(j);
    // (a Sidewinder is two slots: the second one, after a first, is the same Sidewinder)
    const second = t === 'sidewinder' && slotType(j - 1) === 'sidewinder' && ord.n[j - 1] > 0 && !(j > 1 && slotType(j - 2) === 'sidewinder' && ord.n[j - 2] === ord.n[j - 1]);
    const n = second ? ord.n[j - 1] : (ord.count.get(t) || 0) + 1;
    ord.count.set(t, n);
    ord.n.push(n);
  }
  return ord.n[k];
}
/** "Mountain 2", "Great lake 1" (slot k >= 1). */
export function slotLabel(k) {
  return `${TYPE_LABEL[slotType(k)] || 'Trail'} ${ordinalOf(k)}`;
}

/** The feature kinds: how each is listed (its picker, and how far beyond its start line the picker lists it by) and where it runs. */
export const FEATURES = [
  { kind: 'long', label: 'Long steep', list: trailLongSteeps, ahead: 100, span: (d) => [d.a, d.b] },
  { kind: 'hill', label: 'Grand hill', list: trailGrandHills, ahead: 100, span: (d) => [d.a, d.b] },
  { kind: 'ruts', label: 'Ruts', list: trailRutSections, ahead: 100, span: (d) => [d.a, d.b] },
  { kind: 'flow', label: 'Flow section', list: trailFlows, ahead: 100, span: (f) => [f.a, f.b] },
  { kind: 'boulders', label: 'Boulders', list: trailBoulders, ahead: 200, span: (z) => [z.a, z.b] },
  { kind: 'split', label: 'Trail split', list: trailSplits, ahead: 200, span: (z) => [z.a, z.b] },
  { kind: 'bridge', label: 'Long bridge', list: trailLongBridges, ahead: 200, span: (b) => [b.a, b.b] },
  { kind: 'burn', label: 'Burnt forest', list: trailBurns, ahead: 300, span: (z) => [z.a, z.b] }, // (listed by its middle, about 180 m past a)
  { kind: 'trip', label: 'Mushroom trip', list: trailTrips, ahead: 50, span: (t) => [t.a0, t.e0] }, // (the whole trip, about 1.3 km of trail: the field, its giant grove and the way out; the field alone is its slot, "Mushroom field 1")
  { kind: 'vista', label: 'Vista', list: trailVistas, ahead: 100, span: (v) => [v.s, v.foot] }, // (the way down from the lookout to the mountain's foot, with the view)
  { kind: 'longview', label: 'Long view', list: trailRollVistas, ahead: 100, span: (v) => [v.s, v.b] }, // (the lookout and on across the land it looks over)
  // (the Sidewinder from its top, not its head: the Sidewinder ride starts at the head, and its run must count)
  { kind: 'sidewinder', label: 'Sidewinder', list: (s0, s1) => trailPlaces(s0, s1).filter((p) => p.type === 'sidewinder'), ahead: 500, span: (p) => [p.top, p.bottom] },
];

const kmLabel = (label, a) => `${label} · km ${(Math.max(0, a) / 1000).toFixed(1)}`;

/**
 * Every segment whose start line a lies in [s0, s1), in order of a: { key, kind, label, a, b, slot }.
 * Slots are [(k - 1/2), (k + 1/2)) x PLACE_PERIOD for k >= 1, except a Sidewinder's two (its own
 * segment, top to bottom, stands for them). Features are named by the kilometre (z) they start at;
 * a Sidewinder by its slot's ordinal.
 */
export function segmentsIn(s0, s1) {
  const out = [];
  const pre = prefix();
  for (let k = Math.max(1, Math.ceil(s0 / PLACE_PERIOD + 0.5)); (k - 0.5) * PLACE_PERIOD < s1; k++) {
    if (slotType(k) === 'sidewinder') continue;
    out.push({ key: `${pre}slot@${k}`, kind: 'slot', label: slotLabel(k), a: (k - 0.5) * PLACE_PERIOD, b: (k + 0.5) * PLACE_PERIOD, slot: true });
  }
  for (const f of FEATURES) {
    for (const r of f.list(s0 - 20, s1 + f.ahead)) {
      const [a, b] = f.span(r);
      if (!(a >= s0 && a < s1 && b > a)) continue;
      const key = `${pre}${f.kind}@${Math.round(a)}`;
      if (out.some((o) => o.key === key)) continue;
      out.push({ key, kind: f.kind, label: f.kind === 'sidewinder' ? slotLabel(r.k) : kmLabel(f.label, a), a, b, slot: false });
    }
  }
  return out.sort((x, y) => x.a - y.a);
}

/** Metres of trail from a to b, in pieces short enough for trailLength (it takes at most 48 samples a call). */
export function segLength(seg) {
  if (seg.len == null) {
    let sum = 0;
    for (let s = seg.a; s < seg.b; s += 40) sum += trailLength(s, Math.min(seg.b, s + 40));
    seg.len = sum;
  }
  return seg.len;
}

/** "0:48.3", "12:04.0" (minutes run on past an hour). */
export function formatTime(t) {
  if (!Number.isFinite(t) || t < 0) return '-';
  const d = Math.round(t * 10);
  const m = Math.floor(d / 600);
  const s = (d % 600) / 10;
  return `${m}:${s < 10 ? '0' : ''}${s.toFixed(1)}`;
}

/**
 * What a finished run says on screen, or null to stay quiet. A feature always says its time (with the
 * best before it, or "New best" when it beat one); a place slot (a minute or so of riding, all the
 * time) only when it beat a best there already was. A first time anywhere is never "New best".
 */
export function finishText(ev) {
  if (!ev || ev.void) return null;
  const { seg, time, prev } = ev;
  if (prev != null && time < prev) return `New best ${seg.label}  ${formatTime(time)}`;
  if (seg.slot) return null;
  return prev != null ? `${seg.label}  ${formatTime(time)}  (best ${formatTime(prev)})` : `${seg.label}  ${formatTime(time)}`;
}

function defaultStorage() {
  try {
    return globalThis.localStorage || null;
  } catch {
    return null;
  }
}

/**
 * Times the player through the segments. Stepped in game time only (main.js calls step() while
 * riding), so pause, the menus and the Workshop never count. A run starts when the trail parameter
 * crosses a segment's start line going forward and finishes when it crosses the end line; a fall is
 * part of the time (respawned() keeps the runs). Void, with no record: a reset inside the segment (a
 * new ride, Start at, Ride again: reset()), the ambulance (voidAll()), riding back behind the start
 * line, a jump of the trail parameter (a teleport, a cut across switchbacks) or a run whose board
 * travelled far less than the trail is long (cut across).
 */
export class SegmentTimer {
  /** @param opts { storage (a Storage-like object or null), list (segmentsIn), length (segLength) } */
  constructor({ storage = defaultStorage(), list = segmentsIn, length = segLength } = {}) {
    this.storage = storage;
    this.list = list;
    this.length = length;
    this.records = this._load();
    this.runs = []; // { seg, t, odo0, floor }
    this.lastS = null; // null: the next step only takes note of where the player is (no line is crossed)
    this.lastOdo = 0;
    this.buckets = new Map(); // 100 m of start lines each, as list() gave them
    this.lastFinish = null; // the last finished (or voided) run's event, for the hooks
  }

  _load() {
    try {
      const raw = this.storage && this.storage.getItem(STORE_KEY);
      const o = raw ? JSON.parse(raw) : null;
      const out = {};
      if (o && o.segs && typeof o.segs === 'object') {
        for (const [k, r] of Object.entries(o.segs)) if (r && Number.isFinite(r.best) && r.best > 0) out[k] = { label: String(r.label || k), kind: String(r.kind || ''), s: Number(r.s) || 0, len: Number(r.len) || 0, best: r.best, last: Number.isFinite(r.last) ? r.last : r.best, runs: Number(r.runs) || 1 };
      }
      return out;
    } catch {
      return {}; // (unreadable: start again)
    }
  }
  _save() {
    try {
      if (this.storage) this.storage.setItem(STORE_KEY, JSON.stringify({ v: 1, segs: this.records }));
    } catch {
      /* storage may be full or unavailable: the records last this visit */
    }
  }

  /** The segments whose start lines lie in (lo, hi]. */
  _between(lo, hi) {
    const out = [];
    for (let i = Math.floor(lo / 100); i <= Math.floor(hi / 100); i++) {
      let segs = this.buckets.get(i);
      if (!segs) {
        segs = this.list(i * 100, (i + 1) * 100);
        this.buckets.set(i, segs);
        if (this.buckets.size > 48) this.buckets.delete(this.buckets.keys().next().value);
      }
      for (const g of segs) if (g.a > lo && g.a <= hi) out.push(g);
    }
    return out;
  }

  /** A fresh start at trail parameter s (a new ride, Start at, Ride again): no runs; a segment s is inside of is not timed until its start line is crossed again. */
  reset(s, odo = 0) {
    this.runs = [];
    this.lastS = s;
    this.lastOdo = odo;
  }
  /** Every run is void (the ambulance has the ride); the next step starts afresh from wherever the player is. */
  voidAll() {
    this.runs = [];
    this.lastS = null;
  }
  /** After a fall the board is put back on the trail (sim.respawn: in a slow area, a little before it): the runs go on, the time with them. */
  respawned(s, odo = 0) {
    for (const r of this.runs) r.floor = Math.min(r.floor, s - BACK_OFF);
    if (this.lastS != null) this.lastS = s;
    this.lastOdo = odo;
  }

  /**
   * dt seconds of game time; s the player's trail parameter now, odo the board's odometer (sim.distance).
   * Returns the runs finished or voided in this step: [{ seg, time, prev, void? }] (prev: the best before).
   */
  step(dt, s, odo) {
    const done = [];
    if (this.lastS == null) {
      this.lastS = s;
      this.lastOdo = odo;
      return done;
    }
    const ds = s - this.lastS;
    const travel = Math.max(0, odo - this.lastOdo);
    if (Math.abs(ds) > travel + JUMP) {
      for (const r of this.runs) done.push({ seg: r.seg, time: r.t, void: 'jump' });
      this.runs = [];
      this.lastS = s;
      this.lastOdo = odo;
      return done;
    }
    for (const r of this.runs) r.t += dt;
    // the end lines (and the start lines behind)
    this.runs = this.runs.filter((r) => {
      if (s >= r.seg.b) {
        const over = ds > 0 ? Math.min(1, (s - r.seg.b) / ds) : 0;
        done.push(this._finish(r, r.t - dt * over, odo - travel * over));
        return false;
      }
      if (s < r.floor) {
        done.push({ seg: r.seg, time: r.t, void: 'back' });
        return false;
      }
      return true;
    });
    // the start lines crossed going forward
    if (ds > 0) {
      for (const seg of this._between(this.lastS, s)) {
        if (s >= seg.b || this.runs.some((r) => r.seg.key === seg.key)) continue;
        const f = (s - seg.a) / ds; // (the share of this step past the line)
        this.runs.push({ seg, t: dt * f, odo0: odo - travel * f, floor: seg.a - BACK_OFF });
      }
    }
    this.lastS = s;
    this.lastOdo = odo;
    if (done.length) this.lastFinish = done[done.length - 1];
    return done;
  }

  _finish(r, t, odo) {
    const seg = r.seg;
    const time = Math.round(t * 1000) / 1000; // (to the millisecond: no 4.999999 in the records)
    const len = this.length(seg);
    if (odo - r.odo0 < CUT_SHARE * len - CUT_SLACK) return { seg, time, void: 'cut' };
    if (editorSection()) return { seg, time, prev: null }; // (an editor section reshapes the trail: timed, never a record, the real ones left alone; the built-in hill, sectionload.js OWNER_HILL, is trail and keeps its records)
    let rec = this.records[seg.key];
    if (rec && Math.abs(rec.len - len) > Math.max(2, len * 0.02)) rec = null; // (the world changed under it: a different stretch now)
    const prev = rec ? rec.best : null;
    this.records[seg.key] = { label: seg.label, kind: seg.kind, s: Math.round(seg.a), len: Math.round(len * 10) / 10, best: prev != null ? Math.min(prev, time) : time, last: time, runs: (rec ? rec.runs : 0) + 1 };
    this._save();
    return { seg, time, prev };
  }

  /** The run to show: the shortest running segment (a feature inside its slot), or null. { label, t, best } */
  current() {
    let r = null;
    for (const x of this.runs) if (!r || x.seg.b - x.seg.a < r.seg.b - r.seg.a) r = x;
    if (!r) return null;
    const rec = this.records[r.seg.key];
    return { key: r.seg.key, label: r.seg.label, t: r.t, best: rec ? rec.best : null };
  }

  /** The records, for the Times screen: this course's first, then in order along the trail. [{ key, label, best, last, runs, course }] */
  table() {
    const pre = prefix();
    return Object.entries(this.records)
      .map(([key, r]) => ({ key, ...r, course: key.startsWith('sw/') ? 'sidewinder' : 'endless' }))
      .sort((x, y) => (x.key.startsWith(pre) === y.key.startsWith(pre) ? x.course.localeCompare(y.course) || x.s - y.s || (x.kind === 'slot') - (y.kind === 'slot') : x.key.startsWith(pre) ? -1 : 1));
  }
}
