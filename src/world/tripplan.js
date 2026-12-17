// The mushroom trip: where a field of mushrooms is, how far into it a point is, and how big its mushrooms grow.
//
// The owner (2026-12-08): "can you add a mushroom field for them to ride through?  I am thinking that they ride
// through the mushroom field and the art style changes to the low poly one as they ride through and then they are
// in the low poly world for the next couple of miles and are all talking about the trip they are on." and "the
// mushrooms should be normal size as they enter it and then as it switches to the low poly version they are HUGE
// mushrooms all around them." Design: docs/handoff/mushroom-trip-design.md; built: docs/features/mushroom-trip.md.
//
// A trip, in trail parameter (= z), along the way it is ridden:
//   a0 ... fa ......... g ......... the giant grove ......... b = x0 . e . x1 ...... e0
//   the field is land.js's own place ('mushroom', in the cabin slot of every 24th: slot 5, 29, 53 ...), a0 its start:
//   its mushrooms thicken from a few to all over ENTRY to fa and grow toward the gate g at its far end; the entry band
//   f0..f1 (FRONT m of trail, centred on g) is where the look changes; the giant grove from the gate to b = x0, the
//   whole trip; the exit band x0..x1 centred on e (TRIP_LEN m of trail past g); the field mirrored from e to e0,
//   shrinking. The ground is coloured and the tread a rainbow all the way (fieldGround, treadRainbow), fading after the
//   trees have come back (the owner: "I like how the trees came back to "normal" first and then the ground gradually did.").
//
// Built: the field (groundcover.js draws its mushrooms, mushrooms.js shapes them and the spores rising off their
// caps), the giants (forest.js treeLook), the trip's tree kit and the live Low-poly look (tripAt: per object in forest.js
// and groundcover.js, the sky, haze and light by the camera in env.js tripLook, handed over by main.js). The talk is a
// later phase (docs/features/mushroom-trip.md).
//
// How it fits the world:
//   * NOTHING that lays the world out reads this file: only the pictures (groundcover.js, forest.js, mushrooms.js, the
//     ground's colour in terrain.js),
//     main.js, the Start at stepper (checkpoints.js), segment timing (segments.js) and tools/where.mjs. The field
//     itself (open, nothing on its tread, every feature that stood there left out) is land.js's ("Mushroom field").
//   * It reads place records only and the burns (for the char); never the ground. Its numbers are by z (the trail
//     parameter), so a point's share is the same from anywhere and ridden either way.
//   * Never in the tutorial's field or with an editor section laid (asked at query time: the cached layout is the
//     base world's), nor with ?trip=0 (setTripDebug: the pictures only; the place stays, open meadow).
// (the base* names: a picker reads the world with no editor section laid over it, land.js "Sections")
import { placeAt, PLACE_PERIOD, MUSH_FIELD_SLOT, baseNearestTrail as nearestTrail, baseDirtDistance as dirtDistance, TRAIL_HALF_WIDTH, baseTrailAhead as trailAhead, baseTrailLength as trailLength, baseTrailX as trailX, baseTrailDX as trailDX, tutorialField, editorSection } from './land.js';
import { burnAt } from './burnplan.js';
import { hash2i, makeNoise2D, makeRng, smoothstep } from '../util.js';

const SEED = 77137;
// The field is a place of land.js's own ('mushroom', MUSH_FIELD_HALF either side of its middle: about 530 m of trail),
// open meadow with nothing on its tread (the owner: "I feel like you need a new section for the mushroom field rather
// than adding it to an existing area?"); its far end is the gate into the trip.
export const ENTRY = 150; // m of trail from where the field begins (a0) over which its mushrooms thicken from a few to all
export const FIELD = 160; // m of trail of the exit's field, shrinking (e to e0); ?trip=1's field from a0 to its gate
export const FRONT = 120; // m of trail: the entry band, centred on the gate (its end the field's) (and the exit band on e)
// m of trail from the gate to the exit: all of it the giant grove, all mushrooms underfoot. 3200 at first ("the next couple
// of miles"); then the owner: "Now that is trippy!  Ok, 1. It was too long.  It should be about 1/3 the length." (a0 to
// e0 3940 m of trail to about 1310: the field, land.js's place, as it was; the 3.2 km between cut to the grove)
export const TRIP_LEN = 570;
// across the trail: whole to FIELD_WIDE, gone by FIELD_EDGE (both moved by up to WOBBLE); the owner: "When I said
// Mushroom fild I meant ALL Mushrooms.  Like a field of mushrooms."
export const FIELD_WIDE = 46;
export const FIELD_EDGE = 82;
const WOBBLE = 12;
const TRIP_GROUP = 24; // place slots per group: at most one trip in each (about 17 km of trail)
export const TRIP_SPAN = 12480; // = TRIP_GROUP * PLACE_PERIOD (a literal: land.js is an import cycle; tests/trip.test.mjs holds them equal)
// The mushrooms' sizes (groundcover.js): MUSH_H metres tall where the field begins, growing by mushroomScale up to
// TRIP_GROW times that at the gate: 8 to 40 cm, decor with no collider (as flowers and ferns), "normal size" on the
// way in. The HUGE ones stand on the trees' own colliders (treeLook); ?tripscale=<n> previews a bigger ramp.
export const MUSH_H = [0.08, 0.2];
export const TRIP_GROW = 2;
export const MUSH_KINDS = 3; // red spotted, tan, violet glowing (mushrooms.js)
export const MUSH_CAP = [0.42, 0.5, 0.32]; // a kind's cap radius per metre of its height (mushrooms.js holds its shapes to these)
export const MUSH_CLEAR = 0.1; // m: a cap's edge stays this far off the tread (the meadow cards' rule)
const MUSH_CELL = 330; // mushrooms tried in a cover cell (12 m) where the field is whole: a carpet (about 2.3 a square metre; 250 before
// the owner's "The mushroom trip needs to be very colorful.  More mushrooms throughout, none of the grey ground, the ground
// should be covered with flowers and mushrooms.  Colorful and trippy.")
const FLOWER_CELL = 90; // bright flower cards tried in a cover cell where the field is whole (tripFlowers), with the mushrooms
const FLOWER_W = [0.7, 1.25]; // m: a flower card's width (the bold daisy card, half as tall)
// the cards' and the caps' colours: saturated, linear, over a white card / a pale cap (magenta, violet, blue, teal, lime, yellow, orange, red)
export const TRIP_HUES = [[1.35, 0.12, 0.85], [0.75, 0.25, 1.4], [0.3, 0.5, 1.45], [0.15, 1.2, 1.0], [0.7, 1.35, 0.15], [1.4, 1.2, 0.15], [1.45, 0.55, 0.08], [1.4, 0.15, 0.2]];
// The ground (terrain.js tripTerrainVariant): the trip's floor is coloured as far as GROUND_EDGE (wobbling as the field's
// sides do) and over GROUND_LEAD m of trail before its first mushrooms (and after its last): no grey ground. The owner:
// "The ground should be those trippy colors through the whole thing until you get through it." 
const GROUND_WIDE = 70;
const GROUND_EDGE = 115;
export const GROUND_LEAD = 60;
// The tread a rainbow (the owner: "What if the trail was a rainbow?"): the spectrum once every RAINBOW_PERIOD m of z, a
// cosine palette (treadRainbow; terrain.js builds its GLSL from these same numbers), as strong as the ground's colour.
export const RAINBOW_PERIOD = 40;
export const RAINBOW_PHASE = [0, 2 / 3, 1 / 3]; // r, g, b: a third of a turn apart (red, then yellow, green, cyan, blue, magenta)
export const RAINBOW_ACROSS = 0.3; // turns of the spectrum from the tread's centre to its edge: bands side by side across it
const VERGE = 0.3; // that share of them is moved into the band beside the tread, where the camera sees them pass

const noise = makeNoise2D(SEED);

let DEBUG = null; // setTripDebug: null (the world's trips), 'off', or { trip } (one laid where asked)

/** b such that trailLength(a, b) is len: in pieces of 40 m (trailLength takes at most 48 samples a call; trailAhead strides). */
function ahead(a, len) {
  let s = a;
  let left = len;
  while (left > 0.25) {
    const step = Math.min(left, 40);
    let b = trailAhead(s, step);
    for (let i = 0; i < 3; i++) {
      const err = step - trailLength(s, b);
      if (Math.abs(err) < 0.05) break;
      b = trailAhead(b, err);
    }
    left -= trailLength(s, b);
    s = b;
  }
  return s;
}

/** m of trail from a to b (b >= a), in pieces of 40 m (trailLength takes at most 48 samples a call). */
function lengthOf(a, b) {
  let L = 0;
  for (let s = a; s < b; s += 40) L += trailLength(s, Math.min(b, s + 40));
  return L;
}

/** The whole record of a trip whose field begins at a0 and is `field` m of trail to its gate (group k). */
function makeTrip(k, a0, field = FIELD) {
  const fa = ahead(a0, Math.min(ENTRY, field / 2)); // the field whole from here
  const f0 = ahead(a0, field - FRONT / 2);
  const g = ahead(f0, FRONT / 2);
  const f1 = ahead(g, FRONT / 2);
  const x0 = ahead(g, TRIP_LEN - FRONT / 2);
  const b = x0; // the giant grove's end: the exit band's start
  const e = ahead(x0, FRONT / 2);
  const x1 = ahead(e, FRONT / 2);
  const e0 = ahead(e, FIELD);
  return { k, a0, fa, f0, g, f1, b, x0, e, x1, e0, s: a0, len: TRIP_LEN };
}

/** Group k's trip: the one whose field is land.js's mushroom place in slot MUSH_FIELD_SLOT (the field's end its gate's band's). */
function makeGroup(k) {
  const p = placeAt(MUSH_FIELD_SLOT[0] + k * MUSH_FIELD_SLOT[1]);
  if (!p || p.type !== 'mushroom') return null;
  const a0 = p.s0 - p.half;
  return makeTrip(k, a0, lengthOf(a0, p.s0 + p.half) + FRONT / 2 - 20); // (the band's far edge f1 20 m of trail past the open field's end)
}

const groups = new Map();
function groupAt(k) {
  if (k < 0) return null;
  if (!groups.has(k)) groups.set(k, makeGroup(k));
  return groups.get(k);
}

/** Is there any trip on this page? Not in the tutorial's field, not with an editor section, not with ?trip=0. */
const tripsOn = () => DEBUG !== 'off' && tutorialField() === null && editorSection() === null; // (the game's own built-in section, sectionload.js OWNER_HILL, is trail: trips go on)

/**
 * ?trip= (main.js, before anything samples the world): 'off' no trips at all; { at: s } the world's trips replaced by
 * one whose small mushrooms begin at trail parameter s (for testing: `?trip=1` lays it just ahead of the start); null
 * the world's own.
 */
export function setTripDebug(v) {
  DEBUG = v === 'off' ? 'off' : v && Number.isFinite(v.at) ? { trip: makeTrip(-1, Math.max(0, v.at)) } : null;
}

/** Every trip whose small mushrooms begin (a0) in [s0, s1), in order: { k (its group), a0, fa, f0, g, f1, b (= x0), x0, e, x1, e0, s, len }. */
export function trailTrips(s0, s1, out = []) {
  if (!tripsOn()) return out;
  if (DEBUG) {
    if (DEBUG.trip.a0 >= s0 && DEBUG.trip.a0 < s1) out.push(DEBUG.trip);
    return out;
  }
  for (let k = Math.max(0, Math.floor(s0 / TRIP_SPAN)); k * TRIP_SPAN < s1; k++) {
    const t = groupAt(k);
    if (t && t.a0 >= s0 && t.a0 < s1) out.push(t);
  }
  return out;
}

/** The trip whose stretch (a0 to e0), widened by `margin` m of trail parameter, holds s; or null. */
export function tripZone(s, margin = 0) {
  if (!tripsOn()) return null;
  const t = DEBUG ? DEBUG.trip : groupAt(Math.floor(s / TRIP_SPAN)); // (a trip keeps EDGE_ROOM inside its group)
  return t && s >= t.a0 - margin && s <= t.e0 + margin ? t : null;
}

/** 0..1 at trail parameter z: how far the look has turned (the entry band f0..f1 up, the exit band x0..x1 down). */
export function tripAt(z) {
  const t = tripZone(z);
  if (!t) return 0;
  return z < t.x0 ? smoothstep(t.f0, t.f1, z) : 1 - smoothstep(t.x0, t.x1, z);
}

/** 0..1 at trail parameter z: how grown the mushrooms are (a0 to the gate up, whole to e, down to e0). */
export function tripRamp(z) {
  const t = tripZone(z);
  if (!t) return 0;
  return z < t.g ? smoothstep(t.a0, t.g, z) : z <= t.e ? 1 : 1 - smoothstep(t.e, t.e0, z);
}

/** How many times its smallest size a mushroom standing at z is drawn: 1 where the field begins, `grow` from the gate. */
export const mushroomScale = (z, grow = TRIP_GROW) => 1 + (grow - 1) * tripRamp(z);

/** 0..1 along the trail at z: how thick the field is (up from a0 to fa, whole through the grove to the exit e, gone by e0). */
function along(t, z) {
  if (z <= t.a0 || z >= t.e0) return 0;
  if (z < t.fa) return smoothstep(t.a0, t.fa, z);
  if (z <= t.e) return 1;
  return 1 - smoothstep(t.e, t.e0, z);
}
/** 0..1 at z (no wobble, on the centre line): for the spores and the talk. */
export function fieldAlong(z) {
  const t = tripZone(z);
  return t ? along(t, z) : 0;
}

/**
 * 0..1: how thick the mushrooms are at (x, z). Its sides wander in and out (FIELD_WIDE to FIELD_EDGE, by WOBBLE
 * over about 60 m); offsets are taken at the same z (the trail parameter), never from nearestTrail. None on a burn's
 * char (a burn may lie in the grove, never in the field: the hard list): its few hope flowers stand alone.
 */
export function fieldAt(x, z) {
  const t = tripZone(z);
  if (!t) return 0;
  const a = along(t, z);
  if (a <= 0) return 0;
  const dx = trailDX(z);
  const off = Math.abs(x - trailX(z)) / Math.sqrt(1 + dx * dx);
  const w = WOBBLE * noise(z / 60, 3.5 + (x > trailX(z) ? 9 : 0));
  return a * (1 - smoothstep(FIELD_WIDE + w, FIELD_EDGE + w, off)) * (1 - burnAt(x, z));
}

/** 0..1 along the trail at z: how coloured the ground (and the tread's rainbow) is, on the centre line (fieldGround's share). */
function groundAlong(t, z) {
  return Math.max(along(t, z), z < t.g ? smoothstep(t.a0 - GROUND_LEAD, t.a0 + GROUND_LEAD, z) : z > t.e ? 1 - smoothstep(t.e0 - GROUND_LEAD, t.e0 + GROUND_LEAD, z) : 0);
}

/**
 * 0..1 at (x, z): how coloured the ground is (terrain.js's trip variant of the ground: magenta, violet, teal and orange
 * patches off the tread, the tread a rainbow). The field's own share (along: whole from fa through the grove to the exit
 * e), widened: up from GROUND_LEAD before its first mushrooms (a0) to whole by GROUND_LEAD past it, the mirror at its end
 * (e0), so it fades after the trees have come back (they are themselves by x1); wider across than the mushrooms
 * (GROUND_WIDE to GROUND_EDGE). None on a burn's char.
 */
export function fieldGround(x, z) {
  const t = tripZone(z, GROUND_LEAD);
  if (!t) return 0;
  const a = groundAlong(t, z);
  if (a <= 0) return 0;
  const dx = trailDX(z);
  const off = Math.abs(x - trailX(z)) / Math.sqrt(1 + dx * dx);
  const w = WOBBLE * noise(z / 60, 3.5 + (x > trailX(z) ? 9 : 0));
  return a * (1 - smoothstep(GROUND_WIDE + w, GROUND_EDGE + w, off)) * (1 - burnAt(x, z));
}

/**
 * The tread's rainbow at z, `across` (-1..1: the signed distance from the centre line over the tread's half width): [r,
 * g, b] (linear, each 0..1), the spectrum once every RAINBOW_PERIOD m of z and RAINBOW_ACROSS of a turn from the centre
 * to either edge (so bands of it lie side by side across the tread and drift through the spectrum along it), smooth (a
 * cosine palette: 0.5 + 0.5 cos(2 pi (z / RAINBOW_PERIOD + RAINBOW_ACROSS across - RAINBOW_PHASE))). A fixed function
 * of where, nothing moves; the same from anywhere and ridden either way. terrain.js's trip ground draws exactly this on the tread (its GLSL is built
 * from RAINBOW_PERIOD and RAINBOW_PHASE), as strong as the ground's colour there (fieldGround, through the shader's
 * smoothstep(0.2, 0.7, ...)): a look only, no physics, collider or sound reads it.
 */
export function treadRainbow(z, across = 0, out = [0, 0, 0]) {
  const u = z / RAINBOW_PERIOD + RAINBOW_ACROSS * Math.max(-1, Math.min(1, across));
  for (let i = 0; i < 3; i++) out[i] = 0.5 + 0.5 * Math.cos(2 * Math.PI * (u - RAINBOW_PHASE[i]));
  return out;
}

/** 0..1 at z: how strong the tread's rainbow is on the centre line (the ground's share there, before the shader's smoothstep). */
export function rainbowAlong(z) {
  const t = tripZone(z, GROUND_LEAD);
  return t ? groundAlong(t, z) * (1 - burnAt(trailX(z), z)) : 0;
}

/**
 * Where tripState says the player is: { trip (record or null), phase ('out' | 'field' | 'band' | 'grove' | 'exit' |
 * 'tail'), t (tripAt), ramp (tripRamp), field (fieldAlong) }. For main.js's chatter state in a later phase.
 */
export function tripState(z) {
  const trip = tripZone(z);
  if (!trip) return { trip: null, phase: 'out', t: 0, ramp: 0, field: 0 };
  const phase = z < trip.f0 ? 'field' : z < trip.f1 ? 'band' : z < trip.x0 ? 'grove' : z < trip.x1 ? 'exit' : 'tail';
  return { trip, phase, t: tripAt(z), ramp: tripRamp(z), field: along(trip, z) };
}

// --- phase 2: which look each tree wears (forest.js asks once, when its cell is made: fixed by where it stands) ------
// The giants (the owner: "as it switches to the low poly version they are HUGE mushrooms all around them"): a forest
// tree drawn as a mushroom on its own trunk's collider (forest.js keeps the tree's `pi`, so its solid is the tree's).
// Their shapes, for mushrooms.js and the clearance rule here (three-free):
export const GIANT_H = 0.85; // a canopy tree's giant: this much of the tree's height ...
export const GIANT_CAP = 0.75; // ... its cap this much of the crown's radius ...
export const GIANT_LOW = 0.62; // ... the cap's underside this far up it; the stalk is the trunk (trunkRadius)
export const BUSH_GIANT_H = 1.5; // a bush's: 1.5 times the bush (2 to 4 m), cap 0.45 of its crown, the stalk thicker (no collider: bushes are soft)
export const BUSH_GIANT_CAP = 0.45;
export const CAP_FLOOR = 4.5; // m: a cap's underside over the tread (or within MUSH_CLEAR of it) is never lower: the camera (about 3 m) and a jump stay under it

/** 0..1 at z: the share of trees drawn as giants (up with the entry band, whole through the grove to the exit band, down through it). */
export function giantAt(z) {
  const t = tripZone(z);
  if (!t) return 0;
  if (z < t.f1) return smoothstep(t.f0, t.f1, z);
  if (z <= t.x0) return 1;
  return 1 - smoothstep(t.x0, t.x1, z);
}

/** A giant's numbers for a tree of metrics `m` (treemetrics.js row): { h (m tall at scale 1), cap (radius), low (underside), bush }. */
export function giantShape(m) {
  const bush = m.kind === 'bush';
  const h = m.height * (bush ? BUSH_GIANT_H : GIANT_H);
  return { h, cap: m.crownRadius * (bush ? BUSH_GIANT_CAP : GIANT_CAP), low: h * GIANT_LOW, bush };
}

/**
 * Can a tree of metrics `m` at `scale`, `ad` m from the tread's centre line (dirtDistance), be a giant? Its cap stays
 * MUSH_CLEAR off the tread, or (a canopy tree) its underside is CAP_FLOOR up. A brush run's bushes never are.
 */
export function giantFits(m, scale, ad) {
  if (m.name === 'brush') return false;
  const g = giantShape(m);
  if (g.cap * scale + MUSH_CLEAR < ad - TRAIL_HALF_WIDTH) return true;
  return !g.bush && g.low * scale >= CAP_FLOOR;
}

/**
 * How the tree at (x, z) is drawn: 0 as the launch style draws it, 1 in paper (Low-poly), 2 a giant mushroom. By a
 * hash of where it stands against the look's share (tripAt; only when `turn`: the launch look changes, Original) and
 * the giants' (giantAt): the same tree the same from anywhere, never by time. In the entry band one hash decides
 * both, so every tree that has turned there is a giant. A charred tree (`burnt`) is never a giant.
 */
export function treeLook(x, z, m, scale, ad, turn, burnt = false) {
  const look = turn ? tripAt(z) : 0;
  const giant = burnt ? 0 : giantAt(z);
  if (look <= 0 && giant <= 0) return 0;
  const u = hash2i(Math.floor(x * 16), Math.floor(z * 16), 6271) / 4294967296;
  if (u < giant && giantFits(m, scale, ad)) return 2;
  return u < look ? 1 : 0;
}

const _nt = { s: 0, d: 0 };
/**
 * The mushrooms of the cover's cell [x0, x0 + cell) x [z0, z0 + cell): [{ x, z, h (m tall), yaw, kind, tint }], from a
 * stream of the cell's own (nothing else in the cell moves). `density` the preset's cover density, `grow` the ramp's
 * top (TRIP_GROW, or ?tripscale). Each keeps its cap MUSH_CLEAR off the tread at its own size (fixed by where it
 * stands, never by time). groundcover.js then keeps them out of water, yards, landmarks and boulders (its `clear`).
 */
export function tripMushrooms(x0, z0, cell, { density = 1, grow = TRIP_GROW } = {}) {
  const out = [];
  const t = tripZone(z0 + cell / 2, cell);
  if (!t) return out;
  const peak = Math.max(along(t, z0), along(t, z0 + cell / 2), along(t, z0 + cell));
  if (peak <= 0) return out;
  const rng = makeRng(hash2i(Math.floor(x0 / cell), Math.floor(z0 / cell), SEED));
  const n = Math.round(MUSH_CELL * peak * density);
  let cx = 0;
  let cz = 0;
  for (let i = 0; i < n; i++) {
    // they grow in clumps: two in three stand within a metre of the one before
    let x;
    let z;
    if (i > 0 && rng() < 0.66) {
      x = Math.min(x0 + cell - 0.01, Math.max(x0, cx + (rng() - 0.5) * 1.6));
      z = Math.min(z0 + cell - 0.01, Math.max(z0, cz + (rng() - 0.5) * 1.6));
    } else {
      x = x0 + rng() * cell;
      z = z0 + rng() * cell;
      if (rng() < VERGE) {
        const dx = trailDX(z);
        const xv = trailX(z) + (rng() < 0.5 ? -1 : 1) * (TRAIL_HALF_WIDTH + 0.25 + rng() * 2.2) * Math.sqrt(1 + dx * dx);
        if (xv >= x0 && xv < x0 + cell) x = xv;
      }
      cx = x;
      cz = z;
    }
    const keep = rng();
    const kind = Math.floor(rng() * MUSH_KINDS);
    const h0 = MUSH_H[0] + (MUSH_H[1] - MUSH_H[0]) * rng() ** 2;
    const yaw = rng() * Math.PI * 2;
    const tint = 0.85 + rng() * 0.3;
    if (keep >= fieldAt(x, z)) continue;
    const h = h0 * mushroomScale(z, grow);
    if (dirtDistance(x, z, nearestTrail(x, z, _nt)) - MUSH_CAP[kind] * h < TRAIL_HALF_WIDTH + MUSH_CLEAR) continue;
    out.push({ x, z, h, yaw, kind, tint, hue: TRIP_HUES[hash2i(Math.floor(x * 64), Math.floor(z * 64), 3907) % TRIP_HUES.length] });
  }
  return out;
}

/**
 * The bright flower cards of the cover's cell (the owner: "the ground should be covered with flowers and mushrooms"):
 * [{ x, z, w (m wide), yaw, rgb }], as thick as the field (fieldAt), from a stream of the cell's own (a seed of its own:
 * the mushrooms' and every other draw stay as they were). Each one's card stays off the tread (the meadow cards' rule).
 */
export function tripFlowers(x0, z0, cell, { density = 1 } = {}) {
  const out = [];
  const t = tripZone(z0 + cell / 2, cell);
  if (!t) return out;
  const peak = Math.max(along(t, z0), along(t, z0 + cell / 2), along(t, z0 + cell));
  if (peak <= 0) return out;
  const rng = makeRng(hash2i(Math.floor(x0 / cell), Math.floor(z0 / cell), SEED + 31));
  const n = Math.round(FLOWER_CELL * peak * density);
  for (let i = 0; i < n; i++) {
    const x = x0 + rng() * cell;
    const z = z0 + rng() * cell;
    const keep = rng();
    let w = FLOWER_W[0] + (FLOWER_W[1] - FLOWER_W[0]) * rng();
    const yaw = rng() * Math.PI * 2;
    const rgb = TRIP_HUES[Math.floor(rng() * TRIP_HUES.length)];
    if (keep >= fieldAt(x, z)) continue;
    const room = dirtDistance(x, z, nearestTrail(x, z, _nt)) - TRAIL_HALF_WIDTH + 0.02;
    if (room < 0.15) continue;
    w = Math.min(w, 2 * room);
    out.push({ x, z, w, yaw, rgb });
  }
  return out;
}
