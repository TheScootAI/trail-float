// Brush runs: a long stretch of trail through chest-high bushes.
//
// The owner: "We should have a section of trail that runs through bushes that are chest high. This
// happens. A longish section too so we feel lost in it. Hard to tell what is coming up and not a lot
// of room for error. Can just be smooth sailing through it through, no logs or rocks."
//
// A brush run is BRUSH_LEN[0] to BRUSH_LEN[1] metres of trail where a wall of bushes 1.2 to 1.4 m
// tall stands from BRUSH_EDGE either side of the centre line (the tread is 0.8 m either side): stay
// on the tread and it is smooth sailing; drift off it and the wheel is in the brush (physics.js:
// heavy drag, a rough ride, and a wipe-out, cause 'brush', for ploughing in deep at speed;
// brushDepth below).
//
// How it fits the world:
//   * This file is the whole of it but the picture (forest.js plants the bushes) and the reactions
//     (physics, friends, traffic, animals). No three.js, no DOM: the tests ride it.
//   * A run has the tread to itself, as a steep drop does: land.js ordinary() is 0 across its
//     footprint (and eases back over BRUSH_EASE beyond it), so there are no rollers, kickers, ledges,
//     rocks or roots, and the tread is the lie of the land (landLie) and nothing else; nor berms
//     (bermAllowed reads brushHold too). Along a run the trail bends no tighter than BEND_MAX, so no
//     warning sign stands in it. Nothing else in the ground changes.
//   * So THE PICKER NEVER SAMPLES THE GROUND OR THE TRAIL PROFILE (both read it back through
//     ordinary) nor calls a landmark function, a sign, a bridge or a berm (each of those samples the
//     ground or reads brushHold): place records, the steep drops, the long steeps, the trail curve,
//     the water and cabins (place records) and landLie only. groupAt throws if anything it reads asks
//     for a run while one is being laid out. The landmarks keep out of its way by record (a power
//     line's crossing, in the gap after a stream, is kept clear here; a tower's pad is 11 m and more
//     from the centre line, turbines 40; a barn and a TV tower stand at a meadow or a mountain,
//     which a run never comes near). The skills features, the ranger posts, the animals and the trail
//     traffic keep off it in their own files.
//   * Where: in order along the trail, one in each group of BRUSH_GROUP place slots at the most,
//     beginning in that group (its footprint may run on into the next), at least BRUSH_SPACING of
//     trail parameter after the end of the one before: the free site that is longest, then bends
//     the most and climbs the least (a seeded nudge among near ties).

// (the base* names: a picker reads the world with no editor section laid over it, land.js "Sections")
import { grandHillZones, flowZones, pickPlaceAt as placeAt, inMushroomField, PLACE_PERIOD, pickSteepDrops as trailSteepDrops, pickLongSteeps as trailLongSteeps, cabinDistance, baseWaterAt as waterAt, landLie, baseTrailCurvature as trailCurvature, baseTrailLength as trailLength, baseTrailAhead as trailAhead, baseTrailX as trailX, baseTrailDX as trailDX, baseNearestTrail as nearestTrail } from './land.js';
import { hash2i, smoothstep } from '../util.js';

const SEED = 40213;
export const BRUSH_LEN = [200, 300]; // m of trail the brush stands whole along (the ramps come on top): as long as there is room for
export const BRUSH_RAMP = 14; // m of trail over which the bushes grow in at each end (and thin out at the other)
export const BRUSH_CLEAR = 12; // m of trail beyond each ramp that is just as plain: no rock, root, ledge, kicker, berm, skills feature
export const BRUSH_EASE = 30; // m of trail parameter beyond the footprint over which the tread's own features come back (ordinary)
export const BRUSH_EDGE = 1.0; // m from the centre line to the nearest bush stem (the tread's edge is at 0.8)
export const BRUSH_FACE = 0.95; // m from the centre line where the wheel is in the brush: the leaves reach in to here
export const BRUSH_WIDTH = 7.5; // m from the centre line the brush field reaches (canopy trees stand back beyond it)
export const BRUSH_START = 1000; // no run before this (m of trail parameter)
export const BRUSH_SPACING = 2400; // m of trail parameter from the end of one run's footprint to the start of the next, at the least
const BRUSH_GROUP = 8; // place slots per group: at most one run begins in each
export const BRUSH_SPAN = BRUSH_GROUP * 520; // m of trail parameter per group: BRUSH_GROUP slots of PLACE_PERIOD (no top-level value may be computed from land.js: the imports are a cycle; tests/brush.test.mjs holds the two equal)
const RUN_ON = 600; // m of trail parameter a footprint may run on into the next group
const STEP = 1; // m of trail parameter: what the picker looks at
const GRADE_MAX = 0.2; // the steepest the lie of the land may be along a run (over 4 m of parameter); flatter scores better
const BEND_MAX = 1 / 17; // no tighter than this along a run: the tightest that gets a warning sign is 16.5 m (over 6 m of trail)...
const SIGN_AHEAD = 70; // ...nor within this of its end (a warning sign stands up to 60 m before its bend)

function makeGroup(g, prev) {
  const G0 = g * BRUSH_SPAN;
  const lo = Math.max(G0, BRUSH_START, prev ? prev.b0 + BRUSH_SPACING : -Infinity); // where a footprint may begin ...
  const hi = G0 + BRUSH_SPAN; // ... up to here
  if (hi <= lo) return null;
  const top = hi + RUN_ON; // and it ends by here
  // the records: [from, to] in trail parameter no part of the footprint may touch
  const no = [];
  for (let k = Math.floor(lo / PLACE_PERIOD) - 1; k <= Math.ceil(top / PLACE_PERIOD) + 1; k++) {
    const p = placeAt(k);
    if (!p) continue;
    let r = 0;
    let r1 = 0;
    if (p.type === 'mountain') {
      r = 250 + 30;
      r1 = 250 + 8 + 170 + 14 + BRUSH_EASE + 4; // (its gap holds its pump track: the zone, its circuit and its sign; the ease of a run is kept off it, since bermAllowed defers to the pump zone there)
    } else if (p.type === 'greatlake') r = 250 + 30;
    else if (p.type === 'sidewinder') r = p.half + 40; // (its trailhead sign included)
    else if (p.type === 'meadow') r = p.half; // open land (its barn stands within a quarter of that of the middle, its yard 23 m across)
    else if (p.flat) r = p.flat[0] + 30; // water's level tread and its bridge, a cabin's yard (the water and the cabin themselves: below)
    if (r) no.push([p.s0 - r, p.s0 + Math.max(r, r1)]);
    // a stream's gap holds a power line: the cut under the wires, its pylons 14 m out and more
    if (p.type === 'stream') no.push([(2 * k + 1) * (PLACE_PERIOD / 2) - 110, (2 * k + 1) * (PLACE_PERIOD / 2) + 110]);
  }
  for (const d of trailSteepDrops(lo - PLACE_PERIOD, top + PLACE_PERIOD)) no.push([d.s - 54, d.s + 60]); // (its footprint: sign, climb, face and hollow, and 12 m)
  for (const d of trailLongSteeps(lo - PLACE_PERIOD, top + PLACE_PERIOD)) no.push([d.a - 12, d.b + 12]); // (its sign stands inside that)
  for (const h of grandHillZones()) no.push([h.a - 2, h.b + 12]); // (a grand hill's hillside: bounds that are numbers, read nothing of this file)
  for (const f of flowZones()) no.push([f.a - 30, f.b + 30]); // (a flow section, likewise)
  const free = (s) => no.every(([a, b]) => s < a || s > b);
  // every metre from lo to top (and SIGN_AHEAD beyond): plain, and free of the records
  const n = Math.floor((top + SIGN_AHEAD - lo) / STEP) + 1;
  const ok = new Uint8Array(n);
  const bendOk = new Uint8Array(n);
  const turn = new Float32Array(n + 1); // running totals: how much the trail turns (radians) ...
  const climb = new Float32Array(n + 1); // ... and how much it climbs or falls (m), for the score
  const lie = new Float32Array(n + 4); // the lie of the land at each metre (lie[i + 2] is at lo + i)
  for (let i = 0; i < n + 4; i++) lie[i] = landLie(lo + (i - 2) * STEP);
  for (let i = 0; i < n; i++) {
    const s = lo + i * STEP;
    const k = trailCurvature(s);
    const dx = trailDX(s);
    const per = Math.sqrt(1 + dx * dx); // metres of trail per metre of parameter, here
    bendOk[i] = k <= BEND_MAX ? 1 : 0;
    turn[i + 1] = turn[i] + k * per * STEP;
    const grade = Math.abs(lie[i + 4] - lie[i]) / (4 * STEP * per);
    climb[i + 1] = climb[i] + grade * per * STEP;
    if (!bendOk[i] || grade > GRADE_MAX || !free(s)) continue;
    const x = trailX(s);
    if (waterAt(x, s) < 25 || cabinDistance(x, s) < 30) continue;
    ok[i] = 1;
  }
  const idx = (s) => Math.round((s - lo) / STEP);
  const signFree = (b0) => {
    for (let j = idx(b0), j1 = Math.min(n - 1, idx(b0 + SIGN_AHEAD)); j <= j1; j++) if (!bendOk[j]) return false;
    return true;
  };
  let best = null;
  let end = 0; // the first index past i that is not ok
  for (let i = 0; i < n && lo + i * STEP < hi; i += 2) {
    if (!ok[i]) continue;
    if (end <= i) for (end = i; end < n && ok[end]; end++);
    const a0 = lo + i * STEP;
    const a = trailAhead(a0, BRUSH_CLEAR + BRUSH_RAMP); // where the brush is whole
    // as long as there is room for (and no longer than BRUSH_LEN[1]), ending inside `top`, with no signed bend just beyond
    const last = Math.min(lo + (end - 1) * STEP, top);
    let b = Math.min(trailAhead(last, -(BRUSH_RAMP + BRUSH_CLEAR)), trailAhead(a, BRUSH_LEN[1]));
    if (b <= a) continue;
    let b0 = trailAhead(b, BRUSH_RAMP + BRUSH_CLEAR);
    while (b > a && !signFree(b0)) {
      b = trailAhead(b, -10);
      b0 = trailAhead(b, BRUSH_RAMP + BRUSH_CLEAR);
    }
    let len = trailLength(a, b);
    if (len > BRUSH_LEN[1] * 1.02) {
      // (trailAhead walks 300 m in eight strides and can overshoot a winding run: bring it back to BRUSH_LEN[1] of trail)
      b = trailAhead(b, -(len - BRUSH_LEN[1]));
      b0 = trailAhead(b, BRUSH_RAMP + BRUSH_CLEAR);
      len = trailLength(a, b);
    }
    if (len < BRUSH_LEN[0]) continue;
    // longest first (a run you get lost in), then the bendiest (a corridor you cannot see down) and the flattest
    const ia = idx(a);
    const ib = idx(b);
    const score = len / 50 + (turn[ib] - turn[ia]) - (3 * (climb[ib] - climb[ia])) / len + 0.3 * (hash2i(i, g, SEED) / 4294967296);
    if (!best || score > best.score) best = { a0, a, b, b0, len, score };
  }
  if (!best) return null;
  const { a0, a, b, b0, len } = best;
  const ra = trailAhead(a0, BRUSH_CLEAR);
  const rb = trailAhead(b, BRUSH_RAMP);
  return { g, a0, ra, a, b, rb, b0, s: (a + b) / 2, len, turn: turn[idx(b)] - turn[idx(a)], grade: (climb[idx(b)] - climb[idx(a)]) / len }; // (grade: its mean steepness, up or down)
}

const groups = [];
let building = false;
function groupAt(g) {
  if (g < 0) return null;
  while (groups.length <= g) {
    if (building) throw new Error('brushplan: a run was asked for while one was being laid out (the picker must read nothing that reads it back)');
    building = true;
    try {
      let prev = null;
      for (let i = groups.length - 1; i >= 0 && !prev; i--) prev = groups[i];
      groups.push(makeGroup(groups.length, prev));
    } finally {
      building = false;
    }
  }
  return groups[g];
}
/** groupAt as the world sees it: a run that would stand in a mushroom field (land.js pickPlaceAt) is left out, still laid out in the chain. */
function groupOut(g) {
  const z = groupAt(g);
  if (z && z.out === undefined) z.out = inMushroomField(z.a0, z.b0);
  return z && !z.out ? z : null;
}

/**
 * Every brush run whose middle is in [s0, s1), in order: { g (its group), a0, ra, a, b, rb, b0, s, len,
 * turn (radians the trail turns along it), grade (its mean steepness) }. Trail parameters: the
 * footprint is [a0, b0] (the clear stretches included), the bushes grow in from ra to a, stand whole
 * from a to b (len metres of trail) and thin out to rb.
 */
/** (the pickers' list: every run, those left out of a mushroom field included) */
export const pickBrush = (s0, s1, out = []) => trailBrush(s0, s1, out, true);
export function trailBrush(s0, s1, out = [], all = false) {
  for (let g = Math.max(0, Math.floor(s0 / BRUSH_SPAN) - 1); g * BRUSH_SPAN < s1; g++) {
    const z = all ? groupAt(g) : groupOut(g);
    if (z && z.s >= s0 && z.s < s1) out.push(z);
  }
  return out;
}
/** The brush run whose footprint, widened by `margin` metres of trail parameter, holds s; or null. */
export function brushZone(s, margin = 0, all = false) {
  const g = Math.floor(s / BRUSH_SPAN);
  for (let i = g + (s + margin >= (g + 1) * BRUSH_SPAN ? 1 : 0); i >= g - 1; i--) {
    const z = all ? groupAt(i) : groupOut(i);
    if (z && s >= z.a0 - margin && s <= z.b0 + margin) return z;
  }
  return null;
}
/** 1 on a run's footprint, easing to 0 over BRUSH_EASE beyond it: land.js ordinary() is 1 less this. */
export function brushHold(s, all = false) {
  const z = brushZone(s, BRUSH_EASE, all);
  return z ? 1 - smoothstep(0, BRUSH_EASE, Math.max(z.a0 - s, s - z.b0)) : 0;
}
/** 0..1: how whole the brush is at trail parameter s (0 outside a run, 1 between a and b). */
export function brushStrength(s) {
  const z = brushZone(s);
  if (!z || s <= z.ra || s >= z.rb) return 0;
  return s < z.a ? smoothstep(z.ra, z.a, s) : s > z.b ? 1 - smoothstep(z.b, z.rb, s) : 1;
}
/**
 * How far into the brush a wheel at (s, d) is: metres beyond BRUSH_FACE, times how whole the brush
 * is there; 0 on the tread. s and d are nearestTrail's.
 */
export function brushDepth(s, d) {
  const ad = Math.abs(d);
  if (ad <= BRUSH_FACE) return 0;
  const w = brushStrength(s);
  return w > 0 ? (ad - BRUSH_FACE) * w : 0;
}
const _nt = { s: 0, d: 0 };
/**
 * True where (x, z) is in a brush run's field: within BRUSH_WIDTH of the centre line from where
 * the bushes begin to where they end, widened by `margin` metres along the trail. Nobody is put there.
 */
export function inBrush(x, z, margin = 0) {
  if (!brushZone(z, margin + 40)) return false; // (z is within a few metres of s near the trail)
  nearestTrail(x, z, _nt);
  const zn = brushZone(_nt.s, margin);
  return !!zn && Math.abs(_nt.d) < BRUSH_WIDTH && _nt.s > zn.ra - margin && _nt.s < zn.rb + margin;
}
