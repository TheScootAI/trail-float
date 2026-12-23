// Slow areas: stretches of trail that make a rider slow down. Boulder gardens, trail splits and fords.
//
// The owner: "Need more areas to force a slowdown. Some stream crossings with large flat rocks to go
// over. Some sections with boulders to work around, etc. trail splits but each side is only half as
// wide."
//
//   * A BOULDER GARDEN (`trailBoulders`): BOULDER_LEN of trail where boulders 0.7 to 1.4 m across stand
//     in and beside the tread in a slalom. They are laid out round a corridor first: its centre line
//     weaves BOULDER_AMP either way over legs of BOULDER_LEG, and no boulder comes nearer it than
//     BOULDER_HALF, so a line BOULDER_HALF * 2 wide always runs through (by construction; the tests
//     sample it). Boulders are solid (boulderCollide: physics.js runs every board into them, a wipe-out
//     faster than CRASH_TREE, cause 'rock').
//   * A TRAIL SPLIT (`trailSplits`): the tread forks round an island SPLIT_ISLAND wide into two paths
//     half as wide as the tread (0.8 m), and joins again. `splitTread(s, ad)` is how far from the
//     nearest tread a point is, measured as the ordinary trail's |d| would be (0.8 is the edge):
//     land.js groundHeight writes it as out.t, which the terrain paints and physics.js rides (onTrail).
//   * A FORD (`fordOf(p)`): every stream place is crossed through the water, not on a bridge: a riffle
//     FORD_HALF either way along the trail, shallow over a gravel bed, with a staggered line of flat
//     stepping slabs (`slabAt`, a bump on the surface the way a rock is: physics.js). land.js waterAt and
//     groundHeight shape the water from the same record.
//
// How it fits the world (the rules of brushplan.js, which this copies):
//   * No three.js, no DOM: the tests ride it. world/slowareas.js draws it.
//   * A boulder garden or a split has the tread to itself: land.js ordinary() is the least of its own,
//     a brush run's and 1 - slowHold(s), so there are no rollers, kickers, ledges, rocks or roots, and
//     no berm (bermAllowed). So THE PICKER NEVER SAMPLES THE GROUND OR THE TRAIL PROFILE: place records,
//     the steep drops, the long steeps, the rut sections, the brush runs, the trail curve, the water and
//     cabins (place records) and landLie only. groupAt throws if anything asks for an area while one is
//     being laid out.
//   * Picked after the brush runs and the rut sections (which never read this), before the skills
//     features (skillplan.js keeps off these), the posts, the animals and the traffic (their own files).
//   * Where: in order along the trail, at most one garden and one split in each group of SLOW_GROUP
//     place slots, SLOW_SPACING of trail parameter from each other and from the last, on straight-ish
//     level trail clear of every place's zone, steep, long steep, rut section, brush run and power line.

import { placeAt, PLACE_PERIOD, trailSteepDrops, trailLongSteeps, trailRutSections, cabinDistance, waterAt, landLie, trailCurvature, trailX, trailDX, nearestTrail } from './land.js';
import { trailBrush } from './brushplan.js';
import { hash2i, makeRng, smoothstep } from '../util.js';

const SEED = 51677;
export const SLOW_START = 2400; // no garden or split before this (m of trail parameter): the first stretches stay plain (the tutorial, the first pump track, the stretches the oldest tests ride)
const SLOW_GROUP = 4; // place slots per group
export const SLOW_SPAN = SLOW_GROUP * 520; // m of trail parameter per group (PLACE_PERIOD slots: no top-level value may be read from land.js, the imports are a cycle; the test holds the two equal)
export const SLOW_SPACING = 250; // m of trail parameter between the footprints of any two slow areas, at the least
export const SLOW_LEAD = 30; // m of trail of plain tread before an area (its sign stands SLOW_SIGN_LEAD in) ...
export const SLOW_TAIL = 12; // ... and after it
export const SLOW_EASE = 30; // m of trail parameter beyond the footprint over which the tread's own features come back (ordinary)
export const SLOW_SIGN_LEAD = 24; // m of trail before an area (or a ford's water) that its sign stands
const RUN_ON = 300; // m of trail parameter a footprint may run on into the next group
const STEP = 1; // m of trail parameter the picker looks at
const ARC = 0.5; // m of trail between the rows of an area's arc-length table
const GRADE_MAX = 0.12; // the steepest the lie of the land may be along an area (over 4 m)
const BEND_MAX = 1 / 24; // no tighter along an area or 12 m either side of it (no berm of a real corner is lost) ...
const SIGN_BEND = 1 / 17; // ... and none a warning sign would stand for within SIGN_AHEAD after it
const SIGN_AHEAD = 70;
const STRAIGHT = 6; // m of trail either side of a footprint that is held to BEND_MAX as well

// Boulder gardens
export const BOULDER_LEN = [40, 90]; // m of trail
export const BOULDER_LEG = [10, 12.5]; // m of trail from one swing of the corridor to the next (half its wavelength): at 7 m/s the worst asks 4.6 m/s^2 of the 6 the tread grips with, at 9 m/s 7.6 (too much)
export const BOULDER_AMP = [0.8, 0.95]; // m the corridor's centre line swings either side of the trail's (1.6 to 1.9 m from swing to swing): a gate boulder stands 0.25 to 0.4 m across the centre line
export const BOULDER_HALF = 0.55; // m from the corridor's centre line to the nearest boulder, at the least: a line 1.1 m wide
export const BOULDER_R = [0.35, 0.7]; // m: a boulder's radius (0.7 to 1.4 m across)
export const BOULDER_GAP = 0.9; // m between two boulders, at the least: no walls
export const BOULDER_REACH = 2.7; // m from the centre line that no boulder reaches past (a landmark's solids keep 3 m)

// Trail splits
export const SPLIT_LEN = [40, 90]; // m of trail the two paths run whole (the tapers come on top)
export const SPLIT_TAPER = 12; // m of trail over which the tread forks (and joins again)
export const SPLIT_ISLAND = [1.0, 2.0]; // m: half the island's width (2 to 4 m between the paths)
export const SPLIT_HALF = 0.4; // m: half a path's width (the tread's is 0.8)
export const TREAD = 0.8; // m: the tread's own half width (land.js TRAIL_HALF_WIDTH)

// Fords
export const FORD_HALF = [5, 8]; // m of trail either side of the crossing that the riffle reaches along the trail
export const FORD_LOW = 0.25; // m the water lies below the tread's level at a ford (the bank eases down to it)
export const FORD_DEEP = 0.08; // m of water over the gravel where the trail crosses (WADE_DEPTH is 0.22)
export const FORD_BANK = 0.12; // the grade the tread eases down into the water at
export const FORD_WIDE = [3, 6]; // m off the trail: the riffle and its gentle bank are whole to the first, the stream's own channel by the second
export const SLAB_PROUD = 0.08; // m a slab's flat top stands above the water
const SLAB_EDGE = 0.3; // m over which a slab's rim rounds off to the bed

function frame(s, out) {
  const dx = trailDX(s);
  const inv = 1 / Math.sqrt(1 + dx * dx);
  out.x = trailX(s);
  out.inv = inv;
  out.dx = dx;
  return out;
}
const _f = { x: 0, inv: 1, dx: 0 };
/** World point d metres to the +x side of the trail at parameter s. */
function worldAt(s, d, out) {
  frame(s, _f);
  out.x = _f.x + _f.inv * d;
  out.z = s - _f.dx * _f.inv * d;
  return out;
}
/** An arc-length table: S[i] is the trail parameter i * ARC metres of trail from s0, for n rows. */
function arcTable(s0, len) {
  const n = Math.ceil(len / ARC) + 1;
  const S = new Float64Array(n);
  S[0] = s0;
  for (let i = 1; i < n; i++) {
    // (midpoint step: a metre of parameter is up to 1.5 m of trail here)
    const dx0 = trailDX(S[i - 1]);
    const mid = S[i - 1] + ARC / 2 / Math.sqrt(1 + dx0 * dx0);
    const dx = trailDX(mid);
    S[i] = S[i - 1] + ARC / Math.sqrt(1 + dx * dx);
  }
  return S;
}
/** Metres of trail from the table's start to parameter s (clamped to the table). */
function tOf(S, s) {
  const n = S.length;
  if (s <= S[0]) return 0;
  if (s >= S[n - 1]) return (n - 1) * ARC;
  let lo = 0;
  let hi = n - 1;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (S[m] <= s) lo = m;
    else hi = m;
  }
  return (lo + (s - S[lo]) / (S[hi] - S[lo])) * ARC;
}
/** The trail parameter t metres of trail from the table's start. */
function sOf(S, t) {
  const u = Math.max(0, Math.min(S.length - 1.0001, t / ARC));
  const i = Math.floor(u);
  return S[i] + (S[i + 1] - S[i]) * (u - i);
}

// --- The picker -------------------------------------------------------------------------------

export function excluded(lo, top, extra) {
  const no = [...extra];
  for (let k = Math.floor(lo / PLACE_PERIOD) - 1; k <= Math.ceil(top / PLACE_PERIOD) + 1; k++) {
    const p = placeAt(k);
    if (!p) continue;
    let r = 0;
    let r1 = 0;
    if (p.type === 'mountain') {
      r = 250 + 30;
      r1 = 250 + 8 + 170 + 14 + SLOW_EASE + 4; // (its gap holds its pump track: the zone, its circuit and its sign)
    } else if (p.type === 'greatlake') r = 250 + 30;
    else if (p.type === 'sidewinder') r = p.half + 40;
    else if (p.type === 'meadow') r = p.half * 0.6; // open land: its barn stands within a quarter of that of the middle, its yard 23 m across
    else if (p.type === 'stream') r = p.flat[0] + p.flat[1] + 12; // a ford: its riffle and its sign
    else if (p.type === 'cabin' || p.type === 'lake') r = 0; // (a cabin's yard: cabinDistance below; a lake's shore keeps 5.5 m from the centre line, and the water test below keeps 7)
    else if (p.flat) r = p.flat[0] + 30; // water's level tread and its bridge
    if (r) no.push([p.s0 - r, p.s0 + Math.max(r, r1)]);
    // a stream's gap holds a power line: its pylons stand 14 m out and more, so only the wires' crossing is kept clear
    if (p.type === 'stream') no.push([(2 * k + 1) * (PLACE_PERIOD / 2) - 40, (2 * k + 1) * (PLACE_PERIOD / 2) + 40]);
  }
  for (const d of trailSteepDrops(lo - PLACE_PERIOD, top + PLACE_PERIOD)) no.push([d.s - 112, d.s + 60]); // (a steep drop's footprint and sign, and the approach on which friends lead up to its lip to stop and look: buddy.js _ponder)
  for (const d of trailLongSteeps(lo - PLACE_PERIOD, top + PLACE_PERIOD)) no.push([d.a - 20, d.b + 20]);
  for (const d of trailRutSections(lo - PLACE_PERIOD, top + PLACE_PERIOD)) no.push([d.a - 20, d.b + 20]);
  for (const z of trailBrush(lo - 2 * PLACE_PERIOD, top + PLACE_PERIOD)) no.push([z.a0 - 20, z.b0 + 20]);
  return no;
}

/** One area of `kind` ('boulders' | 'split') in [lo, hi), its footprint ending by top; or null. */
function pickSite(g, kind, lo, hi, top, no) {
  if (hi <= lo) return null;
  const rng = makeRng(hash2i(g, kind === 'split' ? 2 : 1, SEED));
  const LEN = kind === 'split' ? SPLIT_LEN : BOULDER_LEN;
  const want = LEN[0] + (LEN[1] - LEN[0]) * rng(); // as long as this if there is room
  const extra = kind === 'split' ? 2 * SPLIT_TAPER : 0;
  const free = (s) => no.every(([a, b]) => s < a || s > b);
  const n = Math.floor((top + SIGN_AHEAD + 12 - lo) / STEP) + 1;
  const ok = new Uint8Array(n);
  const bendOk = new Uint8Array(n);
  const T = new Float64Array(n + 1); // metres of trail from lo
  const lie = new Float32Array(n + 4);
  for (let i = 0; i < n + 4; i++) lie[i] = landLie(lo + (i - 2) * STEP);
  for (let i = 0; i < n; i++) {
    const s = lo + i * STEP;
    const dx = trailDX(s);
    const per = Math.sqrt(1 + dx * dx);
    T[i + 1] = T[i] + per * STEP;
    const k = trailCurvature(s);
    bendOk[i] = k <= SIGN_BEND ? 1 : 0;
    if (k > BEND_MAX || Math.abs(lie[i + 4] - lie[i]) / (4 * STEP * per) > GRADE_MAX || !free(s)) continue;
    const x = trailX(s);
    if (waterAt(x, s) < 5 || cabinDistance(x, s) < 30) continue; // (the shore at least 5 m from the centre line: a boulder or a path reaches 2.8)
    ok[i] = 1;
  }
  // metres of trail -> index
  const idxAt = (i0, metres) => {
    let i = i0;
    while (i < n - 1 && T[i] - T[i0] < metres) i++;
    return i;
  };
  let best = null;
  let end = 0;
  for (let i = 0; i < n && lo + i * STEP < hi; i += 2) {
    if (!ok[i]) continue;
    if (end <= i) for (end = i; end < n && ok[end]; end++);
    // the footprint: SLOW_LEAD + the area + SLOW_TAIL, and STRAIGHT either side kept straight too (the berm rule)
    const ia = idxAt(i, SLOW_LEAD + STRAIGHT);
    const room = T[end - 1] - T[ia] - SLOW_TAIL - STRAIGHT;
    let len = Math.min(want, room - extra);
    if (len < LEN[0]) continue;
    let ib = idxAt(ia, len + extra);
    let ie = idxAt(ib, SLOW_TAIL + STRAIGHT);
    if (lo + ie * STEP > top) continue;
    // no bend a warning sign would stand for just beyond it
    let signOk = true;
    for (let j = ie; j < n && T[j] - T[ie] < SIGN_AHEAD; j++) if (!bendOk[j]) signOk = false;
    if (!signOk) continue;
    const climb = Math.abs(lie[ib + 2] - lie[ia + 2]) / Math.max(1, T[ib] - T[ia]);
    const score = len / 40 - 4 * climb + 0.5 * (hash2i(i, g + (kind === 'split' ? 7919 : 0), SEED) / 4294967296);
    if (!best || score > best.score) best = { score, a: lo + ia * STEP, b: lo + ib * STEP, a0: lo + idxAt(i, STRAIGHT) * STEP, b0: lo + idxAt(ib, SLOW_TAIL) * STEP, len };
  }
  if (!best) return null;
  return kind === 'split' ? buildSplit(g, best, rng) : buildBoulders(g, best, rng);
}

function makeGroup(g, prevEnd, made) {
  const G0 = g * SLOW_SPAN;
  const lo = Math.max(G0, SLOW_START, prevEnd + SLOW_SPACING);
  const hi = G0 + SLOW_SPAN;
  const top = hi + RUN_ON;
  const no = excluded(lo, top, []);
  const out = [];
  // whichever kind there have been fewer of so far first (room is scarce: the other may find none), then the other, SLOW_SPACING from it
  for (const kind of made.split < made.boulders ? ['split', 'boulders'] : ['boulders', 'split']) {
    const z = pickSite(g, kind, lo, hi, top, no);
    if (!z) continue;
    out.push(z);
    no.push([z.a0 - SLOW_SPACING, z.b0 + SLOW_SPACING]);
  }
  out.sort((p, q) => p.a - q.a);
  return out;
}

const groups = [];
const made = { boulders: 0, split: 0 };
let building = false;
function groupAt(g) {
  if (g < 0) return [];
  while (groups.length <= g) {
    if (building) throw new Error('slowplan: an area was asked for while one was being laid out (the picker must read nothing that reads it back)');
    building = true;
    try {
      let prevEnd = -Infinity;
      for (let i = groups.length - 1; i >= 0 && prevEnd === -Infinity; i--) if (groups[i].length) prevEnd = groups[i][groups[i].length - 1].b0;
      const zs = makeGroup(groups.length, prevEnd, made);
      for (const z of zs) made[z.kind]++;
      groups.push(zs);
    } finally {
      building = false;
    }
  }
  return groups[g];
}

// --- Boulder gardens -----------------------------------------------------------------------------

/** The corridor's centre line, t metres of trail into garden z (m, + toward +x). */
export function corridorAt(z, t) {
  if (t <= 0 || t >= z.len) return 0;
  const ramp = smoothstep(0, z.leg, t) * (1 - smoothstep(z.len - z.leg, z.len, t));
  return z.amp * ramp * Math.sin((Math.PI * t) / z.leg + z.ph);
}
function buildBoulders(g, site, rng) {
  const { a, b, a0, b0, len } = site;
  const z = { kind: 'boulders', g, a0, a, b, b0, len, s: (a + b) / 2, leg: 0, amp: 0, ph: 0, rocks: [], S: null };
  z.leg = BOULDER_LEG[0] + (BOULDER_LEG[1] - BOULDER_LEG[0]) * rng();
  z.amp = BOULDER_AMP[0] + (BOULDER_AMP[1] - BOULDER_AMP[0]) * rng();
  z.ph = rng() < 0.5 ? 0 : Math.PI;
  z.S = arcTable(a, len + 1);
  const H = BOULDER_HALF;
  // how close boulder (t0, d0, r) comes to the corridor's centre line (sampled every 0.1 m of trail)
  const clearance = (t0, d0, r) => {
    let m = Infinity;
    for (let t = t0 - r - H - 0.6; t <= t0 + r + H + 0.6; t += 0.1) m = Math.min(m, Math.hypot(t - t0, d0 - corridorAt(z, t)));
    return m - r;
  };
  const rocks = [];
  const tryRock = (t0, d0, r, role) => {
    if (t0 - r < 1 || t0 + r > len - 1) return false;
    if (Math.abs(d0) + r > BOULDER_REACH) return false;
    if (clearance(t0, d0, r) < H) return false;
    for (const q of rocks) if (Math.hypot(q.t - t0, q.d - d0) < q.r + r + BOULDER_GAP + 0.2) return false; // (+0.2: measured along the trail's own frame, which a bend squeezes on its inside)
    rocks.push({ t: t0, d: d0, r, role });
    return true;
  };
  // a gate at every swing: one boulder on the inside of it, nudging into the tread, and one across the corridor from it
  for (let k = 0; ; k++) {
    const t = z.leg * (k + 0.5 - z.ph / Math.PI); // where sin(pi t / leg + ph) is +-1
    if (t > len) break;
    if (t < z.leg * 0.5) continue;
    const c = corridorAt(z, t);
    const sg = Math.sign(c) || 1;
    for (let tries = 0; tries < 6; tries++) {
      const r = BOULDER_R[0] + (BOULDER_R[1] - BOULDER_R[0]) * rng();
      const dt = (rng() - 0.5) * 1.2;
      if (tryRock(t + dt, c - sg * (H + r + 0.01 + 0.04 * rng()), r, 'gate')) break;
    }
    for (let tries = 0; tries < 6; tries++) {
      const r = BOULDER_R[0] + (BOULDER_R[1] - BOULDER_R[0]) * 0.8 * rng();
      const dt = (rng() - 0.5) * 2.5 + sg * 1.5;
      if (tryRock(t + dt, corridorAt(z, t + dt) + sg * (H + r + 0.05 + 0.25 * rng()), r, 'outer')) break;
    }
  }
  // and a scatter further out, either side
  const fill = Math.round(len / 3.5);
  for (let i = 0, made = 0; i < fill * 8 && made < fill; i++) {
    const r = BOULDER_R[0] * 0.8 + (BOULDER_R[1] - BOULDER_R[0] * 0.8) * rng();
    const t = 1 + rng() * (len - 2);
    const d = (rng() < 0.5 ? -1 : 1) * (1.4 + rng() * 1.3);
    if (tryRock(t, d, r, 'fill')) made++;
  }
  rocks.sort((p, q) => p.t - q.t);
  const w = { x: 0, z: 0 };
  for (const q of rocks) {
    q.s = sOf(z.S, q.t);
    worldAt(q.s, q.d, w);
    q.x = w.x;
    q.z = w.z;
    q.seed = rng(); // (the picture: which shape, how it is turned, how tall)
  }
  z.rocks = rocks;
  return z;
}

// --- Trail splits ------------------------------------------------------------------------------

function buildSplit(g, site, rng) {
  const { a, b, a0, b0, len } = site;
  const z = { kind: 'split', g, a0, a, b, b0, len, L: len + 2 * SPLIT_TAPER, s: (a + b) / 2, island: 0, S: null, rocks: [] };
  z.island = SPLIT_ISLAND[0] + (SPLIT_ISLAND[1] - SPLIT_ISLAND[0]) * rng();
  z.S = arcTable(a, z.L + 1);
  // a few low rocks in the middle of the island (solid: ridden into across the island, a rock)
  const rocks = [];
  const n = 2 + Math.floor(rng() * 3);
  for (let i = 0, tries = 0; i < n && tries < 30; tries++) {
    const r = 0.18 + 0.14 * rng();
    const t = SPLIT_TAPER + 6 + rng() * (len - 12);
    const room = z.island - 0.45 - r; // at least 0.45 m from the paths' inner edges
    if (room <= 0) break;
    const d = (rng() * 2 - 1) * room;
    if (rocks.some((q) => Math.hypot(q.t - t, q.d - d) < q.r + r + 1.5)) continue;
    rocks.push({ t, d, r, role: 'island' });
    i++;
  }
  const w = { x: 0, z: 0 };
  for (const q of rocks) {
    q.s = sOf(z.S, q.t);
    worldAt(q.s, q.d, w);
    q.x = w.x;
    q.z = w.z;
    q.seed = rng();
  }
  z.rocks = rocks;
  return z;
}
/** How far the split is forked, t metres of trail from its start: 0 one tread, 1 two paths. */
export function splitW(z, t) {
  return smoothstep(0, SPLIT_TAPER, t) * (1 - smoothstep(z.L - SPLIT_TAPER, z.L, t));
}
const _sh = { w: 0, c: 0, rw: TREAD, island: 0 };
/** The split's shape at trail parameter s: w (0..1), c (m from the centre line to each path's middle), rw (a path's half width). */
export function splitShape(s, out = _sh) {
  out.w = out.c = 0;
  out.rw = TREAD;
  out.island = 0;
  const z = splitZone(s);
  if (!z || s <= z.a || s >= z.b) return out;
  const w = splitW(z, tOf(z.S, s));
  out.w = w;
  out.c = w * (z.island + SPLIT_HALF);
  out.rw = TREAD - (TREAD - SPLIT_HALF) * w;
  out.island = z.island;
  return out;
}
/**
 * How far from the tread a point |d| metres off the centre line at s is, as the ordinary trail's |d|
 * would read (0.8 is the edge): in a split, measured from the nearer path. `ad` is returned unchanged
 * anywhere else.
 */
export function splitTread(s, ad) {
  const z = splitZone(s);
  if (!z || s <= z.a || s >= z.b) return ad;
  const w = splitW(z, tOf(z.S, s));
  if (w <= 0) return ad;
  const c = w * (z.island + SPLIT_HALF);
  const rw = TREAD - (TREAD - SPLIT_HALF) * w;
  return Math.max(0, TREAD + Math.abs(ad - c) - rw);
}
/** How far the outer edge of a split's paths is beyond the tread's own edge at s (m): the bench is widened by it. */
export function splitWiden(s) {
  const z = splitZone(s);
  if (!z || s <= z.a || s >= z.b) return 0;
  return splitW(z, tOf(z.S, s)) * z.island;
}

// --- Fords -------------------------------------------------------------------------------------

/**
 * The ford of stream place p: { s0 (the crossing), half (m of trail the riffle reaches either way), top
 * (the slabs' flat tops), slabs: [{ s, t, d, x, z, a, b, yaw, sin, cos, h, seed }], S (arc table from
 * s0 - half - 4) }. Built from the place record alone, kept on it.
 */
export function fordOf(p) {
  if (!p || p.type !== 'stream') return null;
  if (p.ford) return p.ford;
  const rng = makeRng(hash2i(p.k, 991, SEED));
  const half = FORD_HALF[0] + (FORD_HALF[1] - FORD_HALF[0]) * rng();
  const t0 = half + 4;
  const S = arcTable(p.s0 - 30, 60); // (60 m of trail from 30 m of parameter before the crossing: more than a riffle needs)
  const tc = tOf(S, p.s0); // the crossing, in metres of the table
  const top = p.water + SLAB_PROUD;
  const flat = half - (FORD_LOW + FORD_DEEP) / FORD_BANK; // the bed is flat within this of the crossing
  const slabs = [];
  const add = (t, d, a, b, role) => {
    const s = sOf(S, tc + t);
    const dx = trailDX(s);
    const inv = 1 / Math.sqrt(1 + dx * dx);
    const yaw = Math.atan(dx) + (rng() - 0.5) * 0.5;
    slabs.push({ type: 'slab', role, s, t, d, x: trailX(s) + inv * d, z: s - dx * inv * d, a, b, yaw, sin: Math.sin(yaw), cos: Math.cos(yaw), top, h: FORD_DEEP + SLAB_PROUD, seed: rng(), variant: rng() }); // (h: what it stands over the gravel, as a rock's height: physics.js _meet)
  };
  // the line: slab after slab across, staggered either side of the centre line, gaps of wet gravel between
  let side = rng() < 0.5 ? -1 : 1;
  let a = 0.32 + 0.22 * rng();
  let t = -flat + a + 0.1;
  while (t + a <= flat - 0.1) {
    const b = 0.45 + 0.35 * rng(); // half its width: 0.9 to 1.6 m across
    add(t, side * (0.12 + 0.3 * rng()), a, b, 'line');
    side = -side;
    const a1 = 0.32 + 0.22 * rng();
    t += a + 0.25 + 0.3 * rng() + a1;
    a = a1;
  }
  // and some beside the line, further out in the riffle
  const extra = 2 + Math.floor(rng() * 3);
  for (let i = 0, tries = 0; i < extra && tries < 20; tries++) {
    const ea = 0.35 + 0.25 * rng();
    const eb = 0.45 + 0.3 * rng();
    const et = (rng() * 2 - 1) * (flat - ea - 0.2);
    const ed = (rng() < 0.5 ? -1 : 1) * (1.5 + rng() * 0.9);
    if (slabs.some((q) => Math.abs(q.t - et) < q.a + ea + 0.3 && Math.abs(q.d - ed) < q.b + eb + 0.3)) continue;
    add(et, ed, ea, eb, 'side');
    i++;
  }
  p.ford = { k: p.k, s0: p.s0, half, flat, top, water: p.water, slabs, S, tc, t0 };
  return p.ford;
}
const placeNear = (s) => placeAt(Math.round(s / PLACE_PERIOD));
/** The ford whose riffle (and `margin` m of trail parameter more) covers s, or null. */
export function fordNear(s, margin = 0) {
  const p = placeNear(s);
  if (!p || p.type !== 'stream') return null;
  const f = fordOf(p);
  return Math.abs(s - f.s0) < f.half + 4 + margin ? f : null;
}
/** Every ford whose crossing lies in [s0, s1), in order. */
export function trailFords(s0, s1, out = []) {
  for (let k = Math.max(1, Math.ceil(s0 / PLACE_PERIOD - 0.5)); (k - 0.5) * PLACE_PERIOD < s1 + 60; k++) {
    const p = placeAt(k);
    if (p && p.type === 'stream' && p.s0 >= s0 && p.s0 < s1) out.push(fordOf(p));
  }
  return out;
}
/**
 * How far a slab's top stands over `ground` at (x, z): 0 off every slab, the full height on its flat top,
 * rounding off over SLAB_EDGE at its rim. If `out` is given and a slab is there, out.ob is the slab.
 */
export function slabAt(x, z, ground, out) {
  const f = fordNear(z, 2);
  if (!f) return 0;
  let best = 0;
  for (const q of f.slabs) {
    const ex = x - q.x;
    const ez = z - q.z;
    if (Math.abs(ez) > q.a + q.b || Math.abs(ex) > q.a + q.b) continue;
    const u = Math.abs(ex * q.sin + ez * q.cos); // along it
    const v = Math.abs(ex * q.cos - ez * q.sin); // across it
    if (u >= q.a || v >= q.b) continue;
    // a rounded rectangle: flat inside, its rim falling away over the last SLAB_EDGE (a smooth ramp, never a step)
    const e = Math.min(1 - smoothstep(q.a - SLAB_EDGE, q.a, u), 1 - smoothstep(q.b - SLAB_EDGE, q.b, v));
    const y = (q.top - ground) * e;
    if (y > best) {
      best = y;
      if (out) out.ob = q;
    }
  }
  return best;
}

// --- Asking about them -------------------------------------------------------------------------

/** Every boulder garden whose middle is in [s0, s1), in order. */
export function trailBoulders(s0, s1, out = []) {
  return listKind('boulders', s0, s1, out);
}
/** Every trail split whose middle is in [s0, s1), in order. */
export function trailSplits(s0, s1, out = []) {
  return listKind('split', s0, s1, out);
}
function listKind(kind, s0, s1, out) {
  for (let g = Math.max(0, Math.floor(s0 / SLOW_SPAN) - 1); g * SLOW_SPAN < s1; g++) {
    for (const z of groupAt(g)) if (z.kind === kind && z.s >= s0 && z.s < s1) out.push(z);
  }
  return out;
}
/** The garden or split whose footprint, widened by `margin` m of trail parameter, holds s; or null. */
export function slowZone(s, margin = 0) {
  const g = Math.floor(s / SLOW_SPAN);
  for (let i = g + (s + margin >= (g + 1) * SLOW_SPAN ? 1 : 0); i >= g - 1; i--) {
    for (const z of groupAt(i)) if (s >= z.a0 - margin && s <= z.b0 + margin) return z;
  }
  return null;
}
/** The split whose path holds s (its footprint, widened by margin), or null. */
export function splitZone(s, margin = 0) {
  const z = slowZone(s, margin);
  return z && z.kind === 'split' ? z : null;
}
/** The boulder garden whose footprint (widened by margin) holds s, or null. */
export function boulderZone(s, margin = 0) {
  const z = slowZone(s, margin);
  return z && z.kind === 'boulders' ? z : null;
}
/** 1 on a garden's or a split's footprint, easing to 0 over SLOW_EASE beyond it: land.js ordinary() is at most 1 less this. */
export function slowHold(s) {
  const z = slowZone(s, SLOW_EASE);
  return z ? 1 - smoothstep(0, SLOW_EASE, Math.max(z.a0 - s, s - z.b0)) : 0;
}

/** 1 on a garden's or a split's footprint, easing to 0 over STRAIGHT beyond it: no berm there (land.js bermAllowed; within STRAIGHT of it the trail bends no tighter than BEND_MAX anyway). */
export function slowCore(s) {
  const z = slowZone(s, STRAIGHT);
  return z ? 1 - smoothstep(0, STRAIGHT, Math.max(z.a0 - s, s - z.b0)) : 0;
}
/**
 * Where across the trail (m, + toward +x, as nearestTrail's d) somebody following it should ride at
 * trail parameter s: the corridor's centre line in a boulder garden, the middle of one path of a
 * split (`pick` > 0 the +x path, < 0 the other), 0 anywhere else.
 */
export function trailLane(s, pick = 1) {
  const z = slowZone(s);
  if (!z || s <= z.a || s >= z.b) return 0;
  const t = tOf(z.S, s);
  if (z.kind === 'boulders') return corridorAt(z, t);
  return (pick < 0 ? -1 : 1) * splitW(z, t) * (z.island + SPLIT_HALF);
}

/** How sharply the lane (trailLane) bends at s (1/m), the most anywhere in the area: 0 outside one. physics.js trailAim shortens the look-ahead for it, as for a bend. */
export function laneBend(s) {
  const z = slowZone(s, 10);
  if (!z) return 0;
  return z.kind === 'boulders' ? z.amp * (Math.PI / z.leg) ** 2 : (6 * (z.island + SPLIT_HALF)) / (SPLIT_TAPER * SPLIT_TAPER);
}
/**
 * The boulders as something to run into: same contract as Forest.collide (null, or `out` filled with
 * the outward normal and depth for a circle of `radius` at (x, z)). The garden's and the island rocks.
 */
export function boulderCollide(x, z, radius, out) {
  const zn = slowZone(z, 4);
  if (!zn) return null;
  for (const q of zn.rocks) {
    const ex = x - q.x;
    const ez = z - q.z;
    const rr = q.r + radius;
    if (Math.abs(ez) > rr || Math.abs(ex) > rr) continue;
    const d2 = ex * ex + ez * ez;
    if (d2 >= rr * rr) continue;
    const d = Math.sqrt(d2) || 1e-6;
    out.nx = ex / d;
    out.nz = ez / d;
    out.depth = rr - d;
    out.rock = q;
    return out;
  }
  return null;
}
/** How far (x, z) is from the nearest boulder's surface (a garden's, a split island's), Infinity where there is none near. Nothing grows inside one. */
export function rockDistance(x, z) {
  const zn = slowZone(z, 6);
  if (!zn) return Infinity;
  let best = Infinity;
  for (const q of zn.rocks) {
    if (Math.abs(z - q.z) > 6) continue;
    best = Math.min(best, Math.hypot(x - q.x, z - q.z) - q.r);
  }
  return best;
}
/** A collider for lists of them (main.js: the ragdoll's). physics.js runs every board into the boulders itself, so it skips this one (`board: false`). */
export const BOULDERS = { kind: 'rock', board: false, collide: boulderCollide };

/** The slow area a rider at s is coming to or is in, starting within `ahead` m of parameter; or null. { kind, a (where it starts), b (where it ends), v (how fast followers take it) }. */
const _ah = { kind: '', a: 0, b: 0 };
export function slowAhead(s, ahead = 40) {
  const f = fordNear(s, ahead);
  if (f && s < f.s0 + f.half + 1) {
    _ah.kind = 'ford';
    _ah.a = f.s0 - f.half - 1;
    _ah.b = f.s0 + f.half + 1;
    return _ah;
  }
  const z = slowZone(s, ahead);
  if (!z || s > z.b || z.a - s > ahead) return null;
  _ah.kind = z.kind;
  _ah.a = z.a;
  _ah.b = z.b;
  return _ah;
}

const _nt = { s: 0, d: 0 };
/** True where (x, z) is in a garden, a split or a ford (within `margin` metres more along the trail, and 4 m either side of the tread's reach): nobody is put there. */
export function inSlow(x, z, margin = 0) {
  const zn = slowZone(z, margin + 40);
  const f = fordNear(z, margin + 10);
  if (!zn && !f) return false;
  nearestTrail(x, z, _nt);
  if (f && Math.abs(_nt.s - f.s0) < f.half + 2 + margin && Math.abs(_nt.d) < 8) return true;
  const q = slowZone(_nt.s, margin);
  return !!q && _nt.s > q.a - margin && _nt.s < q.b + margin && Math.abs(_nt.d) < 3 + 4;
}
