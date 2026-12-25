// Checkpoints: start a ride a little before a trail feature, to try that part of the trail (the owner:
// "I need a way to start at different checkpoints so i can test different areas. I did not even get to
// any ruts that time."). Pure: no three.js, no DOM (tests/checkpoints.test.mjs). The places come from
// the world's own pickers (land.js, skillplan.js, brushplan.js, slowplan.js, burnplan.js, vistaplan.js, tripplan.js), which never sample the
// ground; main.js wires the title screen's "Start at" stepper and `?start=`. Details: docs/features/checkpoints.md.
import { inFlow, trailAhead, trailFlows, trailGrandHills, trailGreatLakes, trailLandmarks, trailLongBridges, trailLongSteeps, trailPlaces, trailPumps, trailRutSections, trailSteepDrops, trailBerms, sectionHeightSpans } from './world/land.js';
import { trailSkills } from './world/skillplan.js';
import { trailBrush } from './world/brushplan.js';
import { trailBurns } from './world/burnplan.js';
import { GROUND_LEAD, trailTrips, tripZone } from './world/tripplan.js';
import { trailVistas, trailRollVistas } from './world/vistaplan.js';
import { trailRings } from './world/ringplan.js';
import { trailBoulders, trailFords, trailSplits } from './world/slowplan.js';
import { trailBermJumps } from './world/bermjumps.js';
import { trailSideTrails } from './world/sidetrailplan.js';

/** Metres of trail between the start and the feature: time to get up to speed and see it coming. */
export const LEAD = 80;
/** How far along the trail a kind is looked for (beyond that a Next wraps round to the first). */
export const SEARCH_END = 80000;
const WINDOW = 2000;

const places = (type) => (a, b) => trailPlaces(a, b).filter((p) => p.type === type);

/**
 * The kinds, in the order the stepper shows them. `at(record)` is where the feature begins, in the
 * trail parameter s (the run-up of a zone, the foot of a mountain, the head of the Sidewinder).
 */
export const KINDS = [
  { id: 'start', label: 'Start' },
  { id: 'random', label: 'Random' }, // (no list of its own: each ride draws a kind and one of its first RANDOM_N, randomStart)
  { id: 'ruts', label: 'Ruts', list: trailRutSections, at: (r) => r.a },
  { id: 'long', label: 'Long steep', list: trailLongSteeps, at: (d) => d.a },
  { id: 'hill', label: 'Grand hill', list: trailGrandHills, at: (h) => h.s }, // (its lip: LEAD before it is the crest's approach)
  { id: 'steep', label: 'Steep drop', list: trailSteepDrops, at: (d) => d.s },
  { id: 'berm', label: 'Berm', list: (a, b) => trailBerms(a, b).filter((w) => !inFlow(w.apex)), at: (b) => b.w0 ?? b.s0 }, // (not a flow section's nine walls: that is 'flow')
  // (a berm jump: before its berm, so the ride carves the wall into it; one facing the other way, before the boulder: ride on through the berm, turn round and come back)
  { id: 'bermjump', label: 'Berm jump', list: trailBermJumps, at: (j) => (j.dir > 0 ? j.w0 : j.lip) },
  { id: 'pump', label: 'Pump track', list: trailPumps, at: (p) => p.a },
  { id: 'flow', label: 'Flow section', list: trailFlows, at: (f) => f.a },
  { id: 'ford', label: 'Ford', list: trailFords, at: (f) => f.s0 - f.half },
  { id: 'boulders', label: 'Boulders', list: trailBoulders, at: (z) => z.a0 },
  { id: 'split', label: 'Trail split', list: trailSplits, at: (z) => z.a0 ?? z.a },
  { id: 'brush', label: 'Brush run', list: trailBrush, at: (z) => z.a },
  { id: 'burn', label: 'Burnt forest', list: trailBurns, at: (z) => z.a0 }, // (where it begins to fade in)
  { id: 'trip', label: 'Mushroom field', list: trailTrips, at: (t) => t.a0 }, // (the field's start, land.js's mushroom place: the first small mushrooms, tripplan.js)
  // (the main trail LEAD before the fork, the SIDE TRAIL sign 10 m before it: turn in; the owner: "I need side trails as selectable starting points to test them.")
  { id: 'side', label: 'Side trail', list: trailSideTrails, at: (t) => t.a },
  { id: 'dest', label: 'Destination trail', list: (a, b) => trailSideTrails(a, b).filter((t) => t.dest), at: (t) => t.a }, // (the long ones that end at a clearing with a find)
  { id: 'skill', label: 'Skills', list: trailSkills, at: (k) => k.s },
  { id: 'mountain', label: 'Mountain', list: places('mountain'), at: (p) => p.s0 - p.half },
  { id: 'vista', label: 'Vista', list: trailVistas, at: (v) => v.s }, // (the lookout: LEAD before it is the crest, and then the way down with the view)
  { id: 'longview', label: 'Long view', list: trailRollVistas, at: (v) => v.s }, // (likewise: the second kind of vista, docs/features/vista.md)
  { id: 'ring', label: 'Ring world', list: trailRings, at: (r) => r.s }, // (a test spot: picked here, or it is not there at all; docs/features/ringworld.md)
  { id: 'sidewinder', label: 'Sidewinder', list: places('sidewinder'), at: (p) => p.head },
  { id: 'lake', label: 'Great lake', list: trailGreatLakes, at: (p) => p.s0 - p.half },
  { id: 'bridge', label: 'Long bridge', list: trailLongBridges, at: (b) => b.a },
  { id: 'landmark', label: 'Landmark', list: trailLandmarks, at: (l) => l.s },
];
export const KIND_IDS = KINDS.map((k) => k.id);
const byId = new Map(KINDS.map((k) => [k.id, k]));

// what has been found so far, per kind: { at: [s...], to: how far it has been searched }
const found = new Map();

/** Where the n-th (0-based) feature of `kind` begins (trail parameter), searching lazily; null if there is none within SEARCH_END. */
export function featureAt(kind, n) {
  const k = byId.get(kind);
  if (!k || !k.list) return null;
  let f = found.get(kind);
  if (!f) found.set(kind, (f = { at: [], to: 0 }));
  while (f.at.length <= n && f.to < SEARCH_END) {
    const a = f.to;
    const b = a + WINDOW;
    const got = k.list(a, b).map(k.at).filter((s) => Number.isFinite(s));
    // (a record is listed by its own key, which can lie a little either side of where it begins: keep order, drop repeats)
    for (const s of got.sort((x, y) => x - y)) if (!f.at.some((t) => Math.abs(t - s) < 1)) f.at.push(s);
    f.at.sort((x, y) => x - y);
    f.to = b;
  }
  return n < f.at.length ? f.at[n] : null;
}

/** How many of `kind` there are within SEARCH_END (walks the whole search: for tests and tools). */
export function countOf(kind) {
  featureAt(kind, 1e9);
  return found.get(kind)?.at.length ?? 0;
}

/**
 * True if a board can be put down at s: not on or by a skills feature, in a ford, at a steep drop or
 * in a long steep or a rut section (the start is LEAD before the feature itself, which may be close
 * behind another). Boulder gardens and splits are fine: BoardSim.reset puts the board in their
 * corridor (trailLane).
 */
export function clearAt(s) {
  if (trailSkills(s - 14, s + 14).length) return false;
  if (trailFords(s - 30, s + 30).length) return false;
  if (trailSteepDrops(s - 30, s + 40).length) return false;
  for (const d of trailLongSteeps(s - 300, s + 60)) if (s > d.a - 20 && s < d.b + 5) return false;
  for (const r of trailRutSections(s - 300, s + 60)) if (s > r.a - 10 && s < r.b + 5) return false;
  // (nor on a section's hill, the owner's at 1780..1840 included: stood still on its far face the tail drags, and its near
  // face is climbed with a run-up: 20 m of flat-ish trail before its foot. No section: none)
  for (const [lo, hi] of sectionHeightSpans()) if (s > lo - 20 && s < hi + 5) return false;
  return true;
}

/** s, or the first spot back down the trail from it (10 m at a time, up to 120 m) where the board can be put down (clearAt). */
export function clearBefore(s) {
  for (let i = 0; i < 12 && !clearAt(s); i++) s = trailAhead(s, -10);
  return s;
}

/** The index of the first feature of `kind` that begins at or after `home` (the course's own start). */
function firstAfter(kind, home) {
  let i = 0;
  for (let at = featureAt(kind, 0); at != null && at < home + LEAD / 2; at = featureAt(kind, ++i));
  return i;
}

/**
 * The start for the n-th (0-based) feature of `kind` beyond `home` (the course's own start: 0, or
 * the Sidewinder's head): LEAD metres of trail before it, slid back until the board can be put down
 * (clearAt), never before home. { s, at, n } or null if there is no such feature.
 */
export function startFor(kind, n = 0, home = 0) {
  const at = featureAt(kind, firstAfter(kind, home) + n);
  if (at == null) return null;
  const s = clearBefore(trailAhead(at, -LEAD));
  return { s: Math.max(home, s), at, n };
}

/**
 * Every checkpoint the Start at list shows (the owner: "if I click on the name it should show me a list of all the short cuts I can just scroll
 * through and select the one I want"): [{ id, label, count }] for each kind with a list, `count` the first LIST_MAX beyond `home` (each found
 * lazily, as Next does). The picks are { kind: id, n: 0 .. count - 1 }.
 */
export const LIST_MAX = 12;
export function startList(home = 0, max = LIST_MAX) {
  const out = [];
  for (const k of KINDS) {
    if (!k.list) continue;
    let count = 0;
    while (count < max && startFor(k.id, count, home)) count++;
    if (count) out.push({ id: k.id, label: k.label, count });
  }
  return out;
}

/** How many of each kind a random start picks among: the first few along the trail (each found lazily, as Next does). */
export const RANDOM_N = 5;
/**
 * The kinds a random start draws from: every one with a list (not Start, not Random itself), but never the
 * mushroom field (the owner: "you should never start there."; the stepper still offers it as a kind), nor the ring world (only a ride
 * that picked it has it, until the owner says).
 */
export const RANDOM_KINDS = KINDS.filter((k) => k.list && k.id !== 'trip' && k.id !== 'ring').map((k) => k.id);
/**
 * True if a random start may use this checkpoint: neither the start nor its feature in a mushroom field (tripplan.js
 * tripZone, a0 to e0, from the 'mushroom' place records), the start not within GROUND_LEAD of it either (its coloured
 * ground fades in that far out), whatever kind brought it there.
 */
export const randomOk = (st) => !tripZone(st.s, GROUND_LEAD) && !tripZone(st.at);

/**
 * A random checkpoint (the owner: "Have an option for the section selection for random so I can start at a
 * random spot"): a random kind, then one of its first RANDOM_N beyond `home` (no more than one past what
 * has been searched for that kind so far), from the pickers like any other (startFor). `rng` returns [0, 1) (tests pass a seeded one). `avoid` ({ kind, n }, the last draw) is
 * not drawn again when anything else can be. { kind, n, s, at } or null if no kind has one.
 */
export function randomStart(rng = Math.random, home = 0, avoid = null) {
  const pick = (m) => Math.min(m - 1, Math.floor(rng() * m));
  for (let tries = 0; tries < 8; tries++) {
    const kinds = RANDOM_KINDS.slice();
    while (kinds.length) {
      const kind = kinds.splice(pick(kinds.length), 1)[0];
      // (one of the first RANDOM_N, but at most one further than this kind has been searched so far: a far one's
      // first lookup can take seconds on a phone, so each draw pays for one new occurrence at most)
      let n = pick(Math.min(RANDOM_N, (found.get(kind)?.at.length ?? 0) + 1));
      // (fewer than that on this ride, or this one by a mushroom field: step down; none left: another kind)
      let st = startFor(kind, n, home);
      while ((!st || !randomOk(st)) && n > 0) st = startFor(kind, --n, home);
      if (!st || !randomOk(st)) continue;
      if (avoid && avoid.kind === kind && avoid.n === n && tries < 7) break; // (the same spot as last time: draw again)
      return { kind, n, s: st.s, at: st.at };
    }
  }
  return null;
}

/** The occurrence after n (wraps round to the first past the last one found). */
export function nextOccurrence(kind, n, home = 0) {
  return startFor(kind, n + 1, home) ? n + 1 : 0;
}

/** The kind before or after `kind` in the stepper (wraps round). */
export function stepKind(kind, dir) {
  const i = Math.max(0, KIND_IDS.indexOf(kind));
  const m = KIND_IDS.length;
  return KIND_IDS[(((i + dir) % m) + m) % m];
}

/** "Start", "Ruts 2", "Pump track 1". */
export function startLabel(pick) {
  const k = byId.get(pick?.kind) || KINDS[0];
  return k.id === 'start' || k.id === 'random' ? k.label : `${k.label} ${pick.n + 1}`;
}

/**
 * A pick from `?start=` or a saved string: "ruts", "ruts:2" (1-based, as the label says), "random" or "start".
 * Anything else is null. { kind, n } with n 0-based.
 */
export function parseStart(v) {
  if (v == null) return null;
  const m = String(v).trim().toLowerCase().match(/^([a-z]+)(?:[:#](\d+))?$/);
  if (!m || !byId.has(m[1])) return null;
  return { kind: m[1], n: m[2] ? Math.max(0, Number(m[2]) - 1) : 0 };
}
/** The string parseStart reads back. */
export const formatStart = (pick) => (pick?.kind === 'random' ? 'random' : pick && pick.kind !== 'start' ? `${pick.kind}:${pick.n + 1}` : 'start');
