// Berm jumps: a boulder at the end of a berm that you can ride off and get air.
//
// The owner: "There should be some spots where there is a boulder at the end of a berm that you can
// ride off of and get air"; then "you can make some work in the reverse.  I assume at some point i
// will turn around and run it in reverse."
//
// At the end of some berms, on the OUTSIDE of the bend where the wall dies away, the ground rises
// into a smooth ramp of packed dirt that runs up onto a big mossy boulder and falls away beyond it:
// a natural kicker on the line a rider carving the wall comes out on. Ride the plain tread and it is
// not there (nothing of it reaches within JUMP_IN of the centre line); hold the wall's line out of the
// corner and it throws you. Most face the way the trail runs (at the berm's exit); about a third face
// the other way (at the berm's entry), for a rider coming back through the corner turned round.
//
// How it fits the world:
//   * This file decides where and what shape; land.js groundHeight adds the shape (jumpGround) to the
//     ground, so the terrain mesh, the physics and everything placed on it agree (the boulder's own
//     scan, groundcover.js, sits on the rise). It is ground like a berm's wall, not an obstacle: no
//     bonk timing, nothing solid, and the riding surface never steps (tests/bermjump.test.mjs).
//   * A jump has the shoulder to itself: the bench under it is widened to the tread's height and its
//     roughness swept off (so every jump rides the same whatever the hillside does), the line from the
//     wall over the boulder to the landing is packed dirt (out.q / out.b, like a wall: tread to the
//     physics, dirt to the terrain shader), and dirtDistance is 0 on it, so trees, grass, props and
//     animals keep off. The tread beside it is plain (land.js's roller and kicker gates and its ledges read
//     jumpHold: none from HOLD_EASE before its zone to as far after; its rocks and roots stay); the skills
//     features and the ranger posts keep away in their own files.
//   * THE PICKER NEVER SAMPLES THE GROUND OR THE TRAIL PROFILE (both read this back), nor calls a sign,
//     a bridge, a landmark, a skills feature or anybody's spot: the berm tables, the trail's curve,
//     landLie, land.js treadFree (place records and zones), water and cabins (records). chunkAt throws if anything it reads asks for a jump while a chunk is being laid out.
//     A warning sign stands 1.8 m off the centre line 22 to 45 m before a sharp bend: a jump keeps
//     clear of every sharp bend (tighter than SIGN_BEND) within SIGN_CLEAR after it, so none can be there.

// (the base* names: a picker reads the world with no editor section laid over it, land.js "Sections")
import { baseTrailBerms as trailBerms, baseBermSide as bermSide, baseTrailCurvature as trailCurvature, baseTrailDX as trailDX, baseTrailX as trailX, landLie, baseNearestTrail as nearestTrail, baseWaterAt as waterAt, cabinDistance, pickTreadFree as treadFree, inMushroomField } from './land.js';
import { hash2i, makeRng, smoothstep } from '../util.js';

const SEED = 51171;
export const JUMP_START = 400; // no jump before this (trail parameter)
export const JUMP_REVERSE = 1 / 3; // every berm with room for one has a jump; this many would rather face the other way (at its entry)
export const JUMP_C = 2.1; // m from the centre line to the middle of the ramp, on the bend's outside (a rider holding the wall's line is 1.7 to 2.1 m out)
export const JUMP_TOP = 0.5; // m either side of that at full height
export const JUMP_EASE = 0.7; // m over which it eases to nothing at its sides
export const JUMP_IN = JUMP_C - JUMP_TOP - JUMP_EASE; // 0.9 m: nothing of it nearer the centre line (the tread's edge is 0.8)
export const JUMP_H = [0.7, 0.95]; // m: the boulder's top above the tread
export const LIP_SLOPE = 0.27; // the ramp's slope at the lip (15 degrees): the ramp is H (u / L)^1.6, so L = 1.6 H / LIP_SLOPE (4.1 to 5.6 m)
export const JUMP_BACK = 3.2; // m of trail the far side falls over (a smoothstep: 0.33 at most, so riding into it the wrong way is a roller, not a wall)
export const JUMP_LAND = 16; // m of trail beyond the lip kept clear and smooth: the landing
export const JUMP_RUN = 10; // m of trail of packed dirt before the ramp's foot (out of the wall's fade)
const HOLD_EASE = 12; // m of trail parameter beyond the zone's fades over which the tread's rollers and kickers come back
const FADE = 6; // m of trail over which the bench, the dirt and the swept shoulder come and go at the zone's ends
const FOOT_WALL = 0.3; // m: the ramp's foot is where the wall on its side has died down to this (so the dirt runs on from the wall)
const WALL_FREE = 0.03; // m: no wall taller than this on its side from the lip to WALL_CLEAR beyond the landing
const WALL_CLEAR = 45; // m of trail (so two jumps' zones on one side never overlap, fades and all, whatever order they are asked for in)
const STRAIGHT = 1 / 40; // the trail bends no tighter than this under the ramp and the landing
const SIGN_BEND = 1 / 17; // no bend tighter than this (a warning sign's are 16.5 m and tighter) ...
const SIGN_CLEAR = 50; // ... within this much trail parameter after the zone (a sign stands at most 45 m of trail before its bend)
const UPHILL = 0.05; // the landing climbs no more than this along the way of travel
export const BOULDER_AT = 1.0; // m of trail past the lip: the middle of the boulder's scan (groundcover.js): it is the far side
export const BOULDER_L = 3.6; // m along the trail ...
export const BOULDER_W = 2.6; // ... and across it: wider than the ramp's top, its shoulders in the ground
export const BOULDER_UP = 0.08; // m its crown stands over the lip the wheel leaves from (a scan's top is a dome)
export const BOULDER_SINK = 1.0; // m of it below the tread: steep sides that show above the dirt
export const JUMP_REACH = JUMP_C + JUMP_TOP + JUMP_EASE + 8 + 0.5; // m: beyond this from the centre line nothing of a jump (the bench blends back to the wild ground over 8 m)
const CHUNK = 256;
const BUCKET = 32;

/** Tests only: `on` false leaves the ground as if no jump were built (the picker and the plain tread beside it stay). */
export const jumpShapes = { on: true };

const chunks = new Map();
const buckets = new Map();
let building = false;

/** Metres of trail per metre of trail parameter at s. */
const per = (s) => Math.sqrt(1 + trailDX(s) ** 2);

/** A berm's jump: at the end its seed prefers (the exit, or JUMP_REVERSE of the time the entry), else at the other; or null. */
function jumpFor(bend) {
  const rng = makeRng(hash2i(Math.round(bend.apex * 2), 7713, SEED));
  const dir = rng() < JUMP_REVERSE ? -1 : 1; // +1: launches a rider travelling toward +s (riding the trail the way it runs)
  const H = JUMP_H[0] + (JUMP_H[1] - JUMP_H[0]) * rng();
  const variant = rng();
  return makeJump(bend, dir, H, variant) || makeJump(bend, -dir, H, variant);
}
function makeJump(bend, dir, H, variant) {
  const side = bend.outside;
  // the foot: from the bend's apex out toward its exit (or entry) until the wall has died down
  let foot = bend.apex;
  const stop = dir > 0 ? bend.w1 : bend.w0;
  while ((foot - stop) * dir < 0 && bermSide(foot, side) > FOOT_WALL) foot += dir * 0.25;
  const m = per(foot);
  const L = (1.6 * H) / LIP_SLOPE;
  const lip = foot + (dir * L) / m;
  const start = foot - (dir * JUMP_RUN) / m; // the packed dirt begins
  const end = lip + (dir * JUMP_LAND) / per(lip); // the landing ends
  const lo = Math.min(start, end);
  const hi = Math.max(start, end);
  if (lo - FADE < JUMP_START) return null;
  // ordinary trail all round: no place or zone (the tread's own rollers, kickers and ledges make way
  // for it: land.js reads jumpHold)
  for (let q = lo - FADE; q <= hi + FADE; q += 1) if (!treadFree(q)) return null;
  // straight under the ramp and the landing
  const r0 = Math.min(foot, end);
  const r1 = Math.max(foot, end);
  for (let q = r0; q <= r1; q += 0.5) if (trailCurvature(q) > STRAIGHT) return null;
  // no wall on its own side from the lip (its own berm's tail dies away under the ramp) to WALL_CLEAR
  // beyond the landing: so no other jump on this side can come near it, whichever is asked for first
  // (a wall across the tread is no matter: a jump there stands on the other side)
  const far = end + (dir * WALL_CLEAR) / per(end);
  for (let q = Math.min(lip, far); q <= Math.max(lip, far); q += 0.5) if (bermSide(q, side) > WALL_FREE) return null;
  // no sharp bend (so no warning sign) for SIGN_CLEAR after any of it (its own bend too, for one at the entry)
  for (let q = lo - 4; q <= hi + SIGN_CLEAR; q += 0.5) {
    if (dir > 0 && q >= bend.s0 - 2 && q <= bend.s1 + 2) continue;
    if (trailCurvature(q) > SIGN_BEND) return null;
  }
  // the landing does not climb (the lie of the land: the tread is graded from it)
  if (((landLie(end) - landLie(lip)) * dir) / JUMP_LAND > UPHILL) return null;
  // the shoulder is the trail's own (not another leg's), and dry, and not a cabin's yard
  const nt = { s: 0, d: 0 };
  for (let q = lo; q <= hi; q += 1.5) {
    const dx = trailDX(q);
    const inv = 1 / Math.sqrt(1 + dx * dx);
    for (const d of [JUMP_C, JUMP_C + JUMP_TOP + JUMP_EASE + 1]) {
      const x = trailX(q) + inv * side * d;
      const z = q - dx * inv * side * d;
      nearestTrail(x, z, nt);
      if (Math.abs(nt.s - q) > 1.5 || Math.abs(nt.d - side * d) > 0.3) return null;
      if (waterAt(x, z) < 8 || cabinDistance(x, z) < 16) return null;
    }
  }
  return {
    lip, dir, side, H, L, m, foot, start, end, lo, hi,
    back: lip + (dir * JUMP_BACK) / m, // where the far side has fallen to nothing
    c: side * JUMP_C,
    lo0: lo - FADE / m, hi0: hi + FADE / m, // with the fades
    apex: bend.apex, w0: bend.w0, w1: bend.w1, bendS0: bend.s0, bendS1: bend.s1,
    face: dir > 0 ? 'forward' : 'reverse',
    variant,
  };
}

function chunkAt(c) {
  let ch = chunks.get(c);
  if (ch) return ch;
  if (building) throw new Error('bermjumps.js: a jump was asked for while a chunk was being laid out (the picker must not sample the ground)');
  building = true;
  try {
    ch = [];
    for (const b of trailBerms(c * CHUNK, (c + 1) * CHUNK)) {
      const j = jumpFor(b);
      if (j) ch.push(Object.assign(j, { out: inMushroomField(j.lo0, j.hi0) })); // (one in a mushroom field is laid out and left out of the world: land.js pickPlaceAt)
    }
  } finally {
    building = false;
  }
  chunks.set(c, ch);
  if (chunks.size > 64) chunks.delete(chunks.keys().next().value);
  return ch;
}
/** The jumps whose zone (with its fades) overlaps the BUCKET of trail parameter b. */
const pickBuckets = new Map();
function bucketAt(b, all = false) {
  const map = all ? pickBuckets : buckets; // (all: with the jumps left out of a mushroom field, as the pickers see the trail)
  let list = map.get(b);
  if (list) return list;
  list = [];
  const s0 = b * BUCKET;
  const s1 = s0 + BUCKET;
  const c = Math.floor(s0 / CHUNK);
  for (let k = c - 1; k <= c + 1; k++) {
    if (k < 0) continue;
    for (const j of chunkAt(k)) if ((all || !j.out) && j.hi0 > s0 && j.lo0 < s1) list.push(j);
  }
  map.set(b, list);
  if (map.size > 512) map.delete(map.keys().next().value);
  return list;
}

/**
 * Every berm jump whose lip lies in [s0, s1), in order: { lip, dir (+1: launches a rider going toward +s,
 * the trail's own way; -1 the other way), face ('forward' | 'reverse'), side (+1: on the +x side),
 * c (signed offset of its middle from the centre line), H (m), L (m of ramp), foot, start (where the
 * dirt begins), end (where the landing ends), lo / hi (the zone), apex / w0 / w1 (its berm) }.
 */
/** (the pickers' list: every jump, those left out of a mushroom field included) */
export const pickBermJumps = (s0, s1, out = []) => trailBermJumps(s0, s1, out, true);
export function trailBermJumps(s0, s1, out = [], all = false) {
  for (let c = Math.max(0, Math.floor(s0 / CHUNK) - 1); c * CHUNK < s1 + CHUNK; c++) {
    for (const j of chunkAt(c)) if ((all || !j.out) && j.lip >= s0 && j.lip < s1) out.push(j);
  }
  return out.sort((a, b) => a.lip - b.lip);
}
/** The jump whose zone (widened by `margin` of trail parameter) holds s, or null. */
export function bermJumpNear(s, margin = 0) {
  if (s < JUMP_START - 40) return null;
  for (const j of bucketAt(Math.floor(s / BUCKET))) if (s >= j.lo - margin && s <= j.hi + margin) return j;
  if (margin > 0) for (const j of trailBermJumps(s - margin - 120, s + margin + 120)) if (s >= j.lo - margin && s <= j.hi + margin) return j;
  return null;
}

/** 1 across a jump's zone and its fades, easing to 0 over HOLD_EASE beyond: land.js's roller and kicker gates are scaled by 1 less this, and no ledge's lip is where it is above 0. */
export function jumpHold(s, all = false) {
  if (s < JUMP_START - 80) return 0;
  let h = 0;
  for (const j of bucketAt(Math.floor(s / BUCKET), all)) h = Math.max(h, 1 - smoothstep(0, HOLD_EASE, Math.max(j.lo0 - s, s - j.hi0)));
  // (the bucket holds the jumps whose zone and fades overlap it; the ease reaches HOLD_EASE further)
  for (const b of [Math.floor((s - HOLD_EASE) / BUCKET), Math.floor((s + HOLD_EASE) / BUCKET)]) {
    for (const j of bucketAt(b, all)) h = Math.max(h, 1 - smoothstep(0, HOLD_EASE, Math.max(j.lo0 - s, s - j.hi0)));
  }
  return h;
}

/** World (x, z) of the point d metres to the +x side of the centre line at trail parameter s. */
export function jumpPoint(s, d) {
  const dx = trailDX(s);
  const inv = 1 / Math.sqrt(1 + dx * dx);
  return [trailX(s) + inv * d, s - dx * inv * d];
}

/** The ramp's rise along it: u metres of trail along the way it launches, 0 at the lip. 0..1 of H. */
export function jumpAlong(j, u) {
  if (u <= -j.L || u >= JUMP_BACK) return 0;
  if (u <= 0) return Math.pow((u + j.L) / j.L, 1.6);
  return 1 - smoothstep(0, JUMP_BACK, u);
}
/** ... and across it: dd metres from its middle line. 0..1. */
export function jumpAcross(dd) {
  return 1 - smoothstep(JUMP_TOP, JUMP_TOP + JUMP_EASE, Math.abs(dd));
}

/**
 * What a jump does to the ground at trail parameter s, d metres from the centre line (nearestTrail's):
 * o.h the rise (m), o.bench how far (m) the tread's level bench reaches further out on its side,
 * o.flat 0..1 how much of the shoulder's roughness is swept off, o.dirt 0..1 packed dirt (the line from
 * the wall over the boulder and down the landing). Returns the jump, or null (o untouched).
 */
export function jumpGround(s, d, o) {
  if (!jumpShapes.on || s < JUMP_START - 40 || Math.abs(d) >= JUMP_REACH) return null;
  const list = bucketAt(Math.floor(s / BUCKET));
  for (let i = 0; i < list.length; i++) {
    const j = list[i];
    if (s <= j.lo0 || s >= j.hi0 || d * j.side <= 0) continue;
    const w = smoothstep(j.lo0, j.lo, s) * (1 - smoothstep(j.hi, j.hi0, s)); // the zone, faded at its ends
    const dd = d - j.c;
    o.h = j.H * jumpAlong(j, (s - j.lip) * j.dir * j.m) * jumpAcross(dd);
    o.bench = w * (JUMP_C + JUMP_TOP + JUMP_EASE + 0.8 - 0.95); // (the tread's bench is level out to 0.95 m)
    o.flat = w * smoothstep(JUMP_IN - 0.05, JUMP_IN + 0.1, Math.abs(d)); // (the tread itself keeps its roughness: nothing changes within JUMP_IN)
    o.dirt = w * (1 - smoothstep(0.9, 1.3, Math.abs(dd)));
    return j;
  }
  return null;
}
/** How far (s, d) is from a jump's packed dirt, sideways (0 on it); Infinity outside every jump's zone. For dirtDistance. */
export function jumpDirtDistance(s, d) {
  if (s < JUMP_START - 40 || Math.abs(d) >= JUMP_C + 6) return Infinity;
  for (const j of bucketAt(Math.floor(s / BUCKET))) {
    if (s <= j.lo || s >= j.hi || d * j.side <= 0) continue;
    return Math.max(0, Math.abs(d - j.c) - 1.3);
  }
  return Infinity;
}
