// Side trails: a second, narrow, winding, technical ride line that leaves the main trail at one
// point and rejoins it at another. The owner: "I want to add some side trails.  These would be much
// more technical trails.  Narrower, more drops and rocks and roots.  Real windy.  They could be in
// spots where it would connect to parts of the main trail.   TO test it try adding one around 873m
// that goes up the hill and connects to the trail at the top around 1024m.  It is fine if it is only
// ridable going down versus up.  Try it and we can adjust"
//
// Pure (no three.js, no DOM): the list, each trail's line, tread, ledges, rocks, roots and signs.
// land.js hooks it in at its exported wrappers only (groundHeight, surfaceHeight, dirtDistance,
// obstacleAt), as it does an editor section: the base world (what every picker reads) never sees a
// side trail, so nothing else in the world moves because of one, and beyond SIDE_REACH of a line the
// exported world is the base world bit for bit. Details: docs/features/side-trails.md.
//
// The line: world z is the main trail's parameter and a side trail's too. x = X(z) for z from `a`
// to `b` (the junctions: main trail parameters). At each end it is tangent to the main trail (a Y),
// bends away at `turn`, then runs straight to the other end's bend with a weave of two sines on it.
// Metres along it are `u` (from a), read from a table: never z (a metre of z is up to three of path).
import { baseTrailX, baseTrailDX, baseGroundHeight, baseNearestTrail, baseTrailLength, TRAIL_HALF_WIDTH, baseWaterAt as waterAt, cabinDistance, landmarkDistance, lookoutCollide, trailBerms, signCollide, getCourse } from './land.js'; // (a cycle: land.js reads this file, at call time only)
import { hash2i, makeRng, smoothstep, deepestOverlap } from '../util.js';
import { sceneLayout, sceneRaise, sceneSpot, sceneSpur, segDist, SPUR_HALF, DESTS } from './destplan.js'; // (pure: what stands at a destination)
import { cabinCollide } from './land.js';

/**
 * The side trails. a, b: main trail parameters (z) of the two junctions, a < b. seed: the weave's
 * phases and where the ledges, rocks and roots fall. half: half width of the tread (the main
 * trail's is 0.8). weave, wave: how far (m) and how often (m of z) it winds. turn: how hard it
 * bends off the main trail at each end (dx/dz per metre of z). bulge: m the middle swings to +x.
 * drops, dropH: how many ledges, and their heights. rocks: how full the 3 m slots are; roots: the
 * share of them that are root mats. edge: how thick what lines its sides is (1; 0: nothing, the
 * open trail as first built: see "the edges" below). bank: how deep the ground drops off beside each
 * ledge (1: BANK; 0: none).
 */
const DEFAULT = Object.freeze({ seed: 1, half: 0.45, weave: 5.5, wave: 34, turn: 0.12, bulge: 0, peak: 0.5, drops: 7, dropH: [0.35, 0.55], rocks: 0.7, roots: 0.4, edge: 1, bank: 1, down: -1, dest: null });
// (peak: the share of the way from a to b where the bulge is widest; down: the way along the path (+1: from a toward b) its
// ledges are dropped riding; dest: a destination at the end of the ride out, destplan.js: { at (share of the path), off (m
// from the line, away from the main trail, to the middle of its clearing), r (the clearing's radius), pond (m: a pond's
// radius in it, or 0), id }. The defaults are the first trail's own, so its numbers are bit for bit what they were.)
export const SIDE_TRAILS_DEFAULT = Object.freeze([
  // the owner's test: from the hairpin at the foot of the first mountain (z 872) straight up its face to the crest (z 1024)
  Object.freeze({ a: 872, b: 1024, seed: 7 }),
  // Destinations (the owner, 2026-12-12: "they should be pretty long to get to the reward"; destplan.js). Each leaves the main
  // trail at a, rides out to its clearing at the middle of the way (the bulge's widest) and back in to rejoin at b: no dead
  // end. Each runs downhill a to b (down: +1), so its ledges drop riding on from the main trail. Found with
  // tools/destsearch.mjs: every junction clear of the trail's features, no field, trip, mountain, great lake or Sidewinder on it.
  Object.freeze({ a: 5670, b: 6230, seed: 11, bulge: -100, weave: 5.5, wave: 40, down: 1, half: 0.48, drops: 10, dropH: [0.3, 0.45], rocks: 0.55, roots: 0.5, dest: Object.freeze({ id: 'pond', at: 0.5, off: 20, r: 17, pond: 7.5, pondOff: 5 }) }),
  Object.freeze({ a: 7950, b: 8710, seed: 11, bulge: -100, weave: 5.5, wave: 44, down: 1, drops: 14, roots: 0.6, dest: Object.freeze({ id: 'camp', at: 0.5, off: 24, r: 22, pond: 11, pondOff: 9, depth: 1.2 }) }),
  Object.freeze({ a: 11910, b: 12370, seed: 11, bulge: 130, weave: 5.5, wave: 40, down: 1, drops: 11, dropH: [0.4, 0.6], rocks: 0.85, roots: 0.2, dest: Object.freeze({ id: 'stones', at: 0.5, off: 16, r: 14, pond: 0 }) }),
  Object.freeze({ a: 18000, b: 18580, seed: 11, bulge: -100, weave: 5.5, wave: 40, down: 1, half: 0.42, drops: 14, dropH: [0.35, 0.6], dest: Object.freeze({ id: 'bigfoot', at: 0.5, off: 14, r: 12, pond: 0 }) }),
  Object.freeze({ a: 20410, b: 21050, seed: 12, bulge: 130, weave: 6, wave: 44, down: 1, drops: 10, rocks: 0.6, roots: 0.45, dest: Object.freeze({ id: 'bear', at: 0.5, off: 17, r: 15, pond: 3.6, pondOff: 6 }) }),
]);

export const SIDE_BLEND = 3.5; // m beyond the tread's edge that its bench blends back into the land
export const SIDE_REACH = 5; // m: nothing of a side trail changes the ground further than this from its line
const SIDE_DISH = 0.03; // the tread is this much lower along its middle
const KEEP = [0.95, 3.2]; // m from the main trail's centre line: untouched within the first, all the side trail's from the second
const STEP = 0.25; // m of z between the table's samples
const SMOOTH = 5; // m of path either side that the tread's height is averaged over
const END_CLEAR = 8; // m of path from each junction with no rock or root
const DEST_CLEAR = 16; // m of path either side of a destination with no rock, root or ledge
const DROP_END = 14; // ... and no ledge
const DROP_FALL = 1.2; // m of path a ledge falls over
const OUT_RAMP = 30; // m of path a destination's trail ramps evenly up (or down) to the main trail at its way out
const DROP_RUN = 9; // m of path above a ledge that the tread runs flatter over
const BANK = 0.45; // m the ground beside a 0.45 m ledge drops off from the tread's edge (scaled by the ledge's height) ...
const BANK_IN = [0.3, 1.6]; // ... falling between these m past the tread's edge ...
const BANK_OUT = [2.3, 3.4]; // ... and coming back up between these (inside SIDE_BLEND: nothing beyond the bench changes)
const BANK_ALONG = [2.2, 4.6]; // m of path either side of the ledge's fall: whole within the first, nothing past the second
const VEG_CLEAR = 0.3; // m more than the main trail's rule that trunks, bushes and grass keep from the narrow tread's edge (a rider's body is as wide on it)
export const CLEAN = 0.42; // m of clean tread beside every rock, at the least
const REST_GRADE = 0.3; // the steepest tread a fall starts again on (under the tail drag's 37%)
const OB_SLOT = 2.5; // m of path: at most one rock or root in each (the main trail's is 7)
export const SIDE_SIGN_LEAD = 10; // m of main trail from a SIDE TRAIL sign to its fork
const SIGN_OFF = 1.8; // m from the main trail's centre line to the post (land.js SIGN_OFFSET)

let LIST = [];
let lo = Infinity; // the z range any of them reaches (the hooks' first test)
let hi = -Infinity;
let version = 0;
let HAS_DEST = false; // (any destination in the list: the first trail alone is bit for bit what it was)

/** Replace the list (the default if none given; [] turns side trails off). For tests, tools and the owner's next ones. */
export function setSideTrails(list = SIDE_TRAILS_DEFAULT) {
  LIST = list.map((t, i) => ({ ...DEFAULT, ...t, i, table: null, pe: Math.log(0.5) / Math.log(t.peak || DEFAULT.peak) }));
  lo = Infinity;
  hi = -Infinity;
  for (const t of LIST) {
    const far = t.dest ? t.dest.off + t.dest.r + SIDE_BLEND : 0; // (a destination's clearing stands off the line)
    lo = Math.min(lo, t.a - SIDE_REACH - 30 - far);
    hi = Math.max(hi, t.b + SIDE_REACH + 30 + far);
  }
  HAS_DEST = LIST.some((t) => t.dest);
  version++;
}
setSideTrails();
/**
 * False where no side trail can be: beyond the z any of them reaches, and anywhere in a world that is not the endless
 * trail's (the Sidewinder course, whose z 872 is another place; the tutorial's field). Every hook asks this first.
 */
// (the tutorial's field, 1.3 km off the main trail, leaves them be: none comes within 600 m of it (tests/destinations.test.mjs),
// and the world outside the field is the same with it laid, tests/tutorial.test.mjs)
const away = (z0, z1 = z0) => z1 < lo || z0 > hi || getCourse() !== 'endless';
/** True where world z is within reach of any side trail (land.js's hooks ask this first). */
export const sideHas = (z) => !away(z);
/** Bumped by every setSideTrails (whoever caches what stands near one). */
export const sideTrailsVersion = () => version;

// --- the line ------------------------------------------------------------------------------

/** The numbers of trail t's line (once): its ends on the main trail, the two bends off it, the straight between. */
function shape(t) {
  if (t.sh) return t.sh;
  const x0 = baseTrailX(t.a);
  const m0 = baseTrailDX(t.a);
  const x1 = baseTrailX(t.b);
  const m1 = baseTrailDX(t.b);
  // the straight's slope mm is where both bends end: found by iteration (each bend's length depends on it)
  let mm = (x1 - x0) / (t.b - t.a);
  let l0 = 0;
  let l1 = 0;
  let xA = x0;
  let xB = x1;
  for (let i = 0; i < 40; i++) {
    l0 = Math.abs(mm - m0) / t.turn;
    l1 = Math.abs(m1 - mm) / t.turn;
    xA = x0 + m0 * l0 + 0.5 * Math.sign(mm - m0) * t.turn * l0 * l0;
    xB = x1 - m1 * l1 + 0.5 * Math.sign(m1 - mm) * t.turn * l1 * l1;
    const span = t.b - l1 - (t.a + l0);
    if (span < 10) break;
    mm += 0.5 * ((xB - xA) / span - mm);
  }
  const rng = makeRng(hash2i(t.seed, 4177, 99));
  const k1 = (2 * Math.PI) / t.wave;
  const k2 = k1 / 0.57;
  t.sh = { x0, m0, x1, m1, mm, l0, l1, xA, xB, zA: t.a + l0, zB: t.b - l1, c0: Math.sign(mm - m0) * t.turn, c1: Math.sign(m1 - mm) * t.turn, k1, k2, p1: rng() * 6.283, p2: rng() * 6.283, A1: t.weave, A2: 0.15 * t.weave };
  return t.sh;
}
let _dx = 0;
const MOUTH_HALF = 0.8, MOUTH_RUN = [6, 18]; // (m: a junction's half width, and over which metres of path it narrows to the trail's own)
const sstep = (a, b, x) => {
  const u = x <= a ? 0 : x >= b ? 1 : (x - a) / (b - a);
  return u * u * (3 - 2 * u);
};
const sstepD = (a, b, x) => {
  if (x <= a || x >= b) return 0;
  const u = (x - a) / (b - a);
  return (6 * u * (1 - u)) / (b - a);
};
/** x of trail t's centre line at z (a <= z <= b; beyond its ends, the main trail); leaves dx/dz in _dx. */
function lineX(t, z) {
  if (z <= t.a || z >= t.b) {
    _dx = baseTrailDX(z);
    return baseTrailX(z);
  }
  const g = shape(t);
  let x;
  if (z < g.zA) {
    const e = z - t.a;
    x = g.x0 + g.m0 * e + 0.5 * g.c0 * e * e;
    _dx = g.m0 + g.c0 * e;
  } else if (z > g.zB) {
    const e = z - t.b;
    x = g.x1 + g.m1 * e + 0.5 * g.c1 * e * e;
    _dx = g.m1 + g.c1 * e;
  } else {
    x = g.xA + g.mm * (z - g.zA);
    _dx = g.mm;
  }
  // the weave, and the bulge: nothing of either at the ends (the forks are the plain bends)
  const f0 = t.a + 3;
  const f1 = Math.min(t.a + 24, g.zB);
  const f2 = Math.max(g.zB - 20, f0);
  const env = sstep(f0, f1, z) * (1 - sstep(f2, g.zB, z));
  if (env > 0) {
    const envD = sstepD(f0, f1, z) * (1 - sstep(f2, g.zB, z)) - sstep(f0, f1, z) * sstepD(f2, g.zB, z);
    const mid = (z - t.a) / (t.b - t.a);
    // (the bulge peaks at `peak` of the way: mid ** pe, which is mid itself for the first trail's 0.5)
    const bm = t.peak === 0.5 ? mid : Math.pow(mid, t.pe);
    const bD = t.peak === 0.5 ? 1 : t.pe * Math.pow(Math.max(mid, 1e-6), t.pe - 1);
    const w = g.A1 * Math.sin(g.k1 * z + g.p1) + g.A2 * Math.sin(g.k2 * z + g.p2) + t.bulge * Math.sin(Math.PI * bm);
    const wD = g.A1 * g.k1 * Math.cos(g.k1 * z + g.p1) + g.A2 * g.k2 * Math.cos(g.k2 * z + g.p2) + ((t.bulge * Math.PI * bD) / (t.b - t.a)) * Math.cos(Math.PI * bm);
    x += env * w;
    _dx += envD * w + env * wD;
  }
  return x;
}

// --- the table: metres of path, the tread's height, the ledges, rocks and roots -------------------

const SAMPLE_CHUNK = 500; // table samples a warm step takes (sideWarm)
/** Sample trail t's line in chunks (sideWarm takes one a frame): its x, metres along and the base ground under it. */
function sampleJob(t) {
  if (t.sjob) return t.sjob;
  const n = Math.round((t.b - t.a) / STEP);
  t.sjob = { n, i: 0, U: new Float32Array(n + 1), X: new Float32Array(n + 1), G: new Float32Array(n + 1), xmin: Infinity, xmax: -Infinity, slope: 0 };
  return t.sjob;
}
function sampleStep(j, t, all) {
  const { n, U, X, G } = j;
  const end = all ? n : Math.min(n, j.i + SAMPLE_CHUNK - 1);
  for (let i = j.i; i <= end; i++) {
    const z = t.a + i * STEP;
    X[i] = lineX(t, z);
    j.slope = Math.max(j.slope, Math.abs(_dx));
    j.xmin = Math.min(j.xmin, X[i]);
    j.xmax = Math.max(j.xmax, X[i]);
    if (i > 0) U[i] = U[i - 1] + Math.hypot(X[i] - X[i - 1], STEP);
    G[i] = baseGroundHeight(X[i], z);
  }
  j.i = end + 1;
}
function build(t) {
  const j = sampleJob(t);
  if (j.i <= j.n) sampleStep(j, t, true);
  const { n, U, X, G, xmin, xmax, slope } = j;
  const L = U[n];
  // the ground low-passed along the path (a triangle SMOOTH either side); past each end the line is the
  // main trail's own, so the average there is of the tread it joins
  const pre = [];
  const post = [];
  for (let j = 1; j * STEP <= SMOOTH; j++) {
    pre.push(baseGroundHeight(baseTrailX(t.a - j * STEP), t.a - j * STEP));
    post.push(baseGroundHeight(baseTrailX(t.b + j * STEP), t.b + j * STEP));
  }
  const m0 = Math.hypot(1, shape(t).m0); // (metres of path a metre of z beyond each end)
  const m1 = Math.hypot(1, shape(t).m1);
  const T = new Float32Array(n + 1);
  for (let i = 0; i <= n; i++) {
    let sum = 0;
    let wsum = 0;
    for (let j = i; j >= -pre.length; j--) {
      const d = j >= 0 ? U[i] - U[j] : U[i] + -j * STEP * m0;
      if (d > SMOOTH) break;
      const w = 1 - d / SMOOTH;
      sum += w * (j >= 0 ? G[j] : pre[-j - 1]);
      wsum += w;
    }
    for (let j = i + 1; j <= n + post.length; j++) {
      const d = j <= n ? U[j] - U[i] : L - U[i] + (j - n) * STEP * m1;
      if (d > SMOOTH) break;
      const w = 1 - d / SMOOTH;
      sum += w * (j <= n ? G[j] : post[j - n - 1]);
      wsum += w;
    }
    T[i] = sum / wsum;
  }
  // ledges: riding down (u falling) the tread runs flatter for DROP_RUN, then falls h within DROP_FALL
  const rng = makeRng(hash2i(t.seed, 9311, 99));
  const drops = [];
  const span = L - 2 * DROP_END;
  if (t.drops > 0 && span > 0) {
    const bin = span / t.drops;
    for (let k = 0; k < t.drops; k++) {
      const u = DROP_END + (k + 0.2 + 0.6 * rng()) * bin;
      let h = t.dropH[0] + (t.dropH[1] - t.dropH[0]) * rng();
      if (drops.length && u - drops[drops.length - 1].u < DROP_RUN) continue; // (never one in the flat run above another)
      if (t.dest && Math.abs(u - t.dest.at * L) < DEST_CLEAR) continue; // (nor by a destination: its stretch of tread is calm)
      if (t.dest && (t.down > 0 ? L - u : u) < OUT_RAMP + DROP_RUN) continue; // (nor on the ramp up out of it, below)
      if (t.dest) {
        // (a destination's trail is ridden down a to b over ground that also climbs here and there: where the tread climbs
        // over a ledge's fall, the ledge falls that much more, so the drop a rider meets is h all the same)
        const at = (v) => {
          let i = 0;
          while (i < n - 1 && U[i + 1] < v) i++;
          return T[i] + ((T[i + 1] - T[i]) * (v - U[i])) / Math.max(1e-6, U[i + 1] - U[i]);
        };
        h += Math.max(0, at(u + t.down * DROP_FALL) - at(u));
      }
      drops.push({ u, h, fall: t.down });
    }
    // riding the way `down` says (-1: from b toward a, the first trail's) the tread runs flatter for DROP_RUN, then falls h within DROP_FALL
    if (t.down < 0) for (let i = 0; i <= n; i++) for (const d of drops) T[i] += d.h * (sstep(d.u - DROP_FALL, d.u, U[i]) - sstep(d.u, d.u + DROP_RUN, U[i]));
    else for (let i = 0; i <= n; i++) for (const d of drops) T[i] += d.h * (sstep(d.u - DROP_RUN, d.u, U[i]) - sstep(d.u, d.u + DROP_FALL, U[i]));
  }
  // at the junctions the tread is the ground it joins, exactly
  for (let i = 0; i <= n; i++) {
    const k = sstep(1.5, 7, Math.min(U[i], L - U[i]));
    T[i] = G[i] + (T[i] - G[i]) * k;
  }
  if (t.dest) {
    // (a destination's trail climbs back out to the main trail at the end it is ridden out of, and the ground there can
    // rise metres in the last few, up the main trail's bench: the tread leans toward one even ramp over OUT_RAMP instead)
    const out = t.down > 0;
    const at = (v) => {
      let i = 0;
      while (i < n - 1 && U[i + 1] < v) i++;
      return T[i] + ((T[i + 1] - T[i]) * (v - U[i])) / Math.max(1e-6, U[i + 1] - U[i]);
    };
    const y1 = out ? T[n] : T[0];
    const y0 = at(out ? L - OUT_RAMP : OUT_RAMP);
    const R = new Float32Array(n + 1);
    for (let i = 0; i <= n; i++) {
      const e = out ? L - U[i] : U[i];
      if (e >= OUT_RAMP) { R[i] = T[i]; continue; }
      const w = 1 - sstep(OUT_RAMP * 0.5, OUT_RAMP, e);
      R[i] = T[i] + (y1 + ((y0 - y1) * e) / OUT_RAMP - T[i]) * w;
    }
    T.set(R);
  }
  t.table = { n, U, X, T, L, xmin, xmax, slope, drops, obstacles: null, signs: null };
  for (const d of drops) {
    Object.assign(d, pointAt(t, d.u), { trail: t.i });
    // the side the hillside falls away to beside it (+1: +x): there the ground drops off beside the lip (BANK)
    const c = Math.cos(d.yaw);
    const sn = Math.sin(d.yaw);
    d.bank = baseGroundHeight(d.x + c * 3, d.z - sn * 3) <= baseGroundHeight(d.x - c * 3, d.z + sn * 3) ? 1 : -1;
  }
  t.table.obstacles = makeObstacles(t, rng);
  return t.table;
}
const table = (t) => t.table || build(t);

/** Index (fractional) of the table sample at path metre u. */
function indexOf(tb, u) {
  let a = 0;
  let b = tb.n;
  while (b - a > 1) {
    const m = (a + b) >> 1;
    if (tb.U[m] <= u) a = m;
    else b = m;
  }
  return a + (u - tb.U[a]) / Math.max(1e-6, tb.U[b] - tb.U[a]);
}
/** The point of trail t at path metre u: { u, x, z, yaw (heading up the trail, toward b), y (the tread) }. */
function pointAt(t, u, out = {}) {
  const tb = table(t);
  const z = t.a + Math.min(tb.n, Math.max(0, indexOf(tb, u))) * STEP;
  out.u = u;
  out.z = z;
  out.x = lineX(t, z);
  out.yaw = Math.atan(_dx);
  out.y = treadAt(tb, t, z);
  return out;
}
// --- a destination's clearing (destplan.js says what stands in it) ---------------------------

const PAD_BLEND = 7; // m past a clearing's radius that its level pad blends back into the land
const POND_SINK = 0.32; // m a pond's water lies below its clearing's pad
/**
 * Trail t's destination clearing (once), or null: { id, x, z (its middle), y (the pad's level: the tread's height where the
 * trail passes it), r, u (m along the trail at it), side (+1: it lies to +x of the line), yaw (the line's there), pond (null,
 * or { x, z, r, level, depth }) }. Its middle stands `off` m from the line on the side away from the main trail.
 */
export function sideScene(t) {
  if (!t.dest) return null;
  if (t.scene) return t.scene;
  const tb = table(t);
  const d = t.dest;
  const p = pointAt(t, d.at * tb.L, {});
  const side = p.x >= baseTrailX(p.z) ? 1 : -1;
  const c = Math.cos(p.yaw);
  const sn = Math.sin(p.yaw);
  const x = p.x + c * side * d.off;
  const z = p.z - sn * side * d.off;
  let pond = null;
  if (d.pond > 0) {
    // the pond: out in the far half of the clearing, its near shore well off the tread
    const po = d.off + (d.pondOff ?? d.r * 0.3);
    pond = { x: p.x + c * side * po, z: p.z - sn * side * po, r: d.pond, level: p.y - POND_SINK, depth: d.depth ?? 0.9, seed: t.seed };
  }
  const at = {};
  // (what destplan.js lays out keeps off the trail's tread where it bends by the clearing: within r + 0.6 m of the tread's edge)
  const onTread = (ox, oz, r) => !!sideTrailAt(ox, oz, t.half + r + 0.6, at) && at.trail === t && Math.abs(at.d) < t.half + r + 0.6;
  t.scene = { id: d.id, trail: t.i, x, z, y: p.y, r: d.r, u: p.u, side, yaw: p.yaw, lx: p.x, lz: p.z, pond, onTread };
  return t.scene;
}
/** Signed distance (m) from (x, z) to scene q's pond shore (negative in the water); Infinity with none. */
function pondSd(q, x, z) {
  const P = q.pond;
  if (!P) return Infinity;
  const ex = x - P.x;
  const ez = z - P.z;
  const a = Math.atan2(ex, ez);
  const wob = 1 + 0.1 * Math.sin(3 * a + P.seed) + 0.06 * Math.sin(5 * a + 2 * P.seed); // (a pond, not a coin)
  return Math.hypot(ex, ez) - P.r * wob;
}
/** The clearing (x, z) is within `reach` m of, or null. */
function sceneNear(x, z, reach) {
  for (const t of LIST) {
    if (!t.dest) continue;
    const q = sideScene(t);
    const ex = x - q.x;
    const ez = z - q.z;
    const R = q.r + reach;
    if (ex > R || ex < -R || ez > R || ez < -R) continue;
    if (ex * ex + ez * ez < R * R) return q;
  }
  return null;
}
/**
 * The ground at (x, z) in a destination's clearing: a level pad at the tread's height (and what destplan.js raises on it:
 * Bigfoot's knoll), a pond's basin cut into it with a rim round it (the water always sits in a basin), and the dirt path
 * in from the trail painted (o.t, as a narrow tread's edge reads 0.8).
 */
const SCENE_REACH = 12; // m past a clearing's radius that its ground may differ from the land's: the pad's blend (PAD_BLEND), Bigfoot's knoll (destplan.js KNOLL: out to 10.5 past his clearing's 12)
function sceneGround(x, z, h, o) {
  const q = sceneNear(x, z, SCENE_REACH);
  if (!q) return h;
  const dist = Math.hypot(x - q.x, z - q.z);
  h += (q.y - h) * (1 - sstep(q.r * 0.75, q.r + PAD_BLEND, dist));
  h += sceneRaise(q, x, z);
  if (q.pond) {
    const sd = pondSd(q, x, z);
    const rim = q.pond.level + 0.12;
    if (sd <= 0) h = Math.max(q.pond.level - q.pond.depth, rim + 0.42 * sd); // the bed
    else {
      if (sd < 3) h = Math.min(h, rim + (h - rim) * sstep(0, 3, sd)); // the bank, down to the rim
      if (sd > 1.5) h = Math.max(h, rim - 0.06 * (sd - 1.5) - 0.004 * (sd - 1.5) * (sd - 1.5)); // (and never below it nearby)
      else h = Math.max(h, rim);
    }
  }
  const sp = segDist(spurOf(q), x, z);
  const te = Math.max(0, TRAIL_HALF_WIDTH + sp - SPUR_HALF);
  if (te < o.t) o.t = te;
  return h;
}
const spurOf = (q) => q.spur || (q.spur = sceneSpur(q));
/**
 * land.js's hook for waterAt: a destination's pond (signed distance to its shore, out.level / depth as waterAt's), or
 * Infinity. Only the game's world sees it: the base world (what the pickers read) has no pond.
 */
export function sideWater(x, z, out) {
  if (away(z)) return Infinity;
  const q = sceneNear(x, z, 12);
  if (!q || !q.pond) return Infinity;
  const sd = pondSd(q, x, z);
  if (out && sd < 12) {
    out.level = q.pond.level;
    out.depth = q.pond.depth;
  }
  return sd;
}
/** How far (x, z) is from the edge of any destination's clearing (negative inside it); Infinity away from all (forest.js, groundcover.js keep out). */
export function sceneClear(x, z) {
  if (away(z)) return Infinity;
  const q = sceneNear(x, z, 10);
  return q ? Math.hypot(x - q.x, z - q.z) - q.r : Infinity;
}
/** True inside a clearing whose ground is a bare yard (the kids camp, Bigfoot's): groundcover.js grows no plants there. */
export function sceneBare(x, z) {
  if (away(z)) return false;
  const q = sceneNear(x, z, 0);
  return !!q && (q.id === 'camp' || q.id === 'bigfoot');
}
/** Every destination clearing with z in [z0, z1) (destplan.js, the tests). */
export function sideScenes(z0, z1, out = []) {
  if (away(z0, z1)) return out;
  for (const t of LIST) {
    if (!t.dest) continue;
    const q = sideScene(t);
    if (q.z + q.r >= z0 && q.z - q.r < z1) out.push(q);
  }
  return out;
}

function treadAt(tb, t, z) {
  const f = Math.min(tb.n, Math.max(0, (z - t.a) / STEP));
  const i = Math.min(tb.n - 1, Math.floor(f));
  return tb.T[i] + (tb.T[i + 1] - tb.T[i]) * (f - i);
}
function pathAt(tb, t, z) {
  const f = Math.min(tb.n, Math.max(0, (z - t.a) / STEP));
  const i = Math.min(tb.n - 1, Math.floor(f));
  return tb.U[i] + (tb.U[i + 1] - tb.U[i]) * (f - i);
}

function makeObstacles(t, rng) {
  const tb = t.table;
  const out = [];
  let side = rng() < 0.5 ? 1 : -1;
  const p = {};
  for (let k = 0; (k + 1) * OB_SLOT < tb.L; k++) {
    const u = (k + 0.2 + 0.6 * rng()) * OB_SLOT;
    const fill = rng();
    const root = rng() < t.roots;
    const r1 = rng();
    const r2 = rng();
    const r3 = rng();
    const variant = rng();
    if (fill > t.rocks || u < END_CLEAR || u > tb.L - END_CLEAR) continue;
    if (tb.drops.some((d) => (d.fall < 0 ? u > d.u - DROP_FALL - 3 && u < d.u + 4 : u > d.u - 4 && u < d.u + DROP_FALL + 3))) continue; // a ledge's lip, fall and landing are clear
    if (t.dest && Math.abs(u - t.dest.at * tb.L) < DEST_CLEAR) continue; // (and the tread by a destination)
    if (t.dest) {
      // (a destination's trail, longer: nothing within 2.2 m of path of the one before (a rock's clean line is not crossed
      // by a root mat just past it), nor on a stretch that climbs the way it is ridden, past 30 %: at walking pace a root
      // there stalls the board)
      if (out.length && u - out[out.length - 1].u < 2.2) continue;
      const rise = (treadAt(tb, t, pointAt(t, Math.min(tb.L, u + 2), p).z) - treadAt(tb, t, pointAt(t, Math.max(0, u - 3), p).z)) / 5;
      if (rise * t.down > 0.3) continue;
    }
    pointAt(t, u, p);
    const cos = Math.cos(p.yaw);
    const sin = Math.sin(p.yaw);
    // a = half length along the trail, b = half width across it, d = offset from the centre line (land.js makeObstacle's record)
    let h;
    let a;
    let b;
    let d;
    let yaw;
    if (root) {
      h = 0.05 + r1 * 0.03;
      a = 0.26 + r2 * 0.08;
      b = t.half + 0.15;
      d = 0;
      yaw = p.yaw + (r3 - 0.5) * 0.5;
    } else {
      h = 0.08 + r1 * 0.08;
      a = 0.16 + r2 * 0.1;
      b = Math.min(0.16 + r3 * 0.08, t.half - CLEAN / 2); // (never wider than leaves CLEAN of tread beside it)
      side = -side; // (one edge, then the other: a slalom, and always a clean line on the far side)
      d = side * (t.half - b);
      yaw = p.yaw + (r3 - 0.5) * 1.2;
    }
    out.push({ k, type: root ? 'root' : 'rock', s: p.z, u, x: p.x + cos * d, z: p.z - sin * d, d, yaw, sin: Math.sin(yaw), cos: Math.cos(yaw), h, a, b, variant, side: true, trail: t.i });
  }
  return out;
}

// --- where a point is on a side trail --------------------------------------------------------

const _n = { s: 0, d: 0, t: null };
/** The nearest point of trail t's line to (x, z): writes out.s (its z), out.d (signed, + to +x); returns the distance. */
function nearestOn(t, x, z, out) {
  let best = Infinity;
  for (const seed of [z, z - 5, z + 5]) {
    let s = Math.min(t.b, Math.max(t.a, seed));
    for (let i = 0; i < 4; i++) {
      const f = lineX(t, s);
      s -= (s - z + _dx * (f - x)) / (1 + _dx * _dx);
      s = Math.min(t.b, Math.max(t.a, s));
    }
    const ex = x - lineX(t, s);
    const ez = z - s;
    const dist = Math.hypot(ex, ez);
    if (dist < best) {
      best = dist;
      out.s = s;
      out.d = ex >= 0 ? dist : -dist;
    }
  }
  return best;
}
/** The side trail within `reach` m of (x, z), or null; _n holds where on it. */
function near(x, z, reach) {
  if (away(z)) return null;
  for (const t of LIST) {
    if (z < t.a - reach || z > t.b + reach) continue;
    const tb = table(t);
    if (x < tb.xmin - reach || x > tb.xmax + reach) continue;
    if (Math.abs(x - lineX(t, Math.min(t.b, Math.max(t.a, z)))) > (reach + 1) * (1 + tb.slope)) continue;
    if (nearestOn(t, x, z, _n) < reach) {
      _n.t = t;
      return t;
    }
  }
  return null;
}

/**
 * The tread's half width at z on trail t's line: the mouth at each junction opens to MOUTH_HALF and
 * narrows to t.half over MOUTH_RUN, so the fork reads as a Y from the main trail (a 0.9 m ribbon
 * leaving at a shallow angle was lost in the duff in the screenshots).
 */
function halfAt(t, z) {
  const tb = table(t);
  const u = pathAt(tb, t, z);
  const e = Math.min(u, tb.L - u);
  return t.half + Math.max(0, MOUTH_HALF - t.half) * (1 - sstep(MOUTH_RUN[0], MOUTH_RUN[1], e));
}
/**
 * land.js's hook for groundHeight and surfaceHeight: the height h at (x, z) with any side trail's
 * bench cut into it, and `o` (the sample's record, always given: its t is the distance from the main
 * tread) updated: o.t the distance from the nearest tread as |d| reads on the main trail (so the
 * narrow tread's edge reads 0.8), o.d the side line's where it is the nearer.
 */
export function sideGround(x, z, h, o) {
  if (HAS_DEST) {
    const h1 = sceneGround(x, z, h, o);
    if (h1 !== h) o.h = h = h1;
  }
  const t = near(x, z, SIDE_REACH);
  if (!t) return h;
  const ad = Math.abs(_n.d);
  const half = halfAt(t, _n.s);
  const edge = half + SIDE_BLEND;
  if (ad >= edge) return h;
  const keep = sstep(KEEP[0], KEEP[1], o.t);
  // (the tread's paint and grip first: in the wedge of a fork, where the ground is still the main trail's shoulder, it is tread all the same)
  const te = Math.max(0, TRAIL_HALF_WIDTH + ad - half);
  if (te < o.t) {
    o.t = te;
    o.d = _n.d;
  }
  if (keep <= 0) return h;
  const w = (1 - sstep(half + 0.15, edge, ad)) * keep;
  const tread = treadAt(t.table, t, _n.s) - SIDE_DISH * (1 - sstep(0, half, ad));
  h += (tread - h) * w;
  // beside a ledge, on the side the hillside falls to, the ground drops off from the tread's edge (BANK): off the side there is a fall
  if (t.bank > 0 && ad > half + BANK_IN[0] && ad < half + BANK_OUT[1]) {
    const u = pathAt(t.table, t, _n.s);
    for (const d of t.table.drops) {
      const along = 1 - sstep(BANK_ALONG[0], BANK_ALONG[1], Math.abs(u - (d.u + 0.5 * d.fall)));
      if (along <= 0 || d.bank * _n.d < 0) continue;
      h -= BANK * t.bank * (d.h / 0.45) * along * keep * sstep(half + BANK_IN[0], half + BANK_IN[1], ad) * (1 - sstep(half + BANK_OUT[0], half + BANK_OUT[1], ad));
    }
  }
  o.h = h;
  return h;
}
/** land.js's hook for dirtDistance: how far (x, z) is from a side tread, as |d| reads on the main trail; Infinity away from all. */
export function sideDirt(x, z) {
  const t = near(x, z, 12);
  let d = t ? Math.max(0, TRAIL_HALF_WIDTH + Math.abs(_n.d) - halfAt(t, _n.s) - VEG_CLEAR) : Infinity;
  if (HAS_DEST) {
    const q = sceneNear(x, z, 2);
    if (q) d = Math.min(d, Math.max(0, TRAIL_HALF_WIDTH + segDist(spurOf(q), x, z) - SPUR_HALF - VEG_CLEAR)); // (and a clearing's dirt path)
  }
  return d;
}
/**
 * The side trail (x, z) is on or within `margin` m of, or null: { trail, u (metres along it from its
 * bottom junction), d (from its centre line), x, z, yaw (of the nearest point; yaw heads toward b), y, L }.
 */
export function sideTrailAt(x, z, margin = 3, out = {}) {
  const t = near(x, z, margin);
  if (!t) return null;
  const tb = t.table;
  out.trail = t;
  out.d = _n.d;
  out.z = _n.s;
  out.x = lineX(t, _n.s);
  out.yaw = Math.atan(_dx);
  out.u = pathAt(tb, t, _n.s);
  out.y = treadAt(tb, t, _n.s);
  out.L = tb.L;
  return out;
}
/**
 * Where a fall at `at` (sideTrailAt's record) starts again, riding up the trail (`up`) or down it: the
 * nearest point of the line, moved back the way the rider came until it is off every ledge and on a
 * grade a board can stand on (physics.js: stood still on a face the tail drags at once). { x, z, yaw, u }.
 */
export function sideRestart(at, up, out = {}) {
  const t = at.trail;
  const tb = table(t);
  const y = (u) => treadAt(tb, t, t.a + Math.min(tb.n, Math.max(0, indexOf(tb, Math.min(tb.L, Math.max(0, u))))) * STEP);
  let u = Math.min(tb.L - 1, Math.max(1, at.u));
  for (let i = 0; i < 24; i++) {
    const ledge = tb.drops.some((d) => (d.fall < 0 ? u > d.u - DROP_FALL - 2 && u < d.u + 1.5 : u > d.u - 1.5 && u < d.u + DROP_FALL + 2));
    if (!ledge && Math.abs(y(u + 1) - y(u - 1)) / 2 < REST_GRADE) break;
    u += up ? -0.75 : 0.75;
    if (u < 1 || u > tb.L - 1) break;
  }
  pointAt(t, Math.min(tb.L - 1, Math.max(1, u)), out);
  if (!up) out.yaw += Math.PI;
  return out;
}
/** The point `u` metres along side trail t from its bottom junction (see pointAt). */
export const sidePoint = (t, u, out) => pointAt(t, u, out);

// --- rocks and roots ---------------------------------------------------------------------

/** land.js's hook for obstacleAt: `best`, or the height of a side trail's rock or root under (x, z) if higher (out.ob set). */
export function sideObstacleAt(x, z, best, out) {
  if (away(z)) return best;
  for (const t of LIST) {
    if (z < t.a - 2 || z > t.b + 2) continue;
    const tb = table(t);
    if (x < tb.xmin - 2 || x > tb.xmax + 2) continue;
    for (const o of tb.obstacles) {
      const ez = z - o.z;
      if (ez > 1.5 || ez < -1.5) continue;
      const ex = x - o.x;
      const u = (ex * o.sin + ez * o.cos) / o.a;
      const w = (ex * o.cos - ez * o.sin) / o.b;
      if (u <= -1 || u >= 1 || w <= -1 || w >= 1) continue;
      const y = o.h * (1 - u * u) * (o.type === 'root' ? 1 - w * w * w * w : 1 - w * w); // (land.js obstacleAt's dome, or its root mat)
      if (y > best) {
        best = y;
        if (out) out.ob = o;
      }
    }
  }
  return best;
}
/** Every side trail's rock and root mat with world z in [z0, z1) (for groundcover.js: drawn as the main trail's are). */
export function sideObstacles(z0, z1, out = []) {
  if (away(z0, z1)) return out;
  for (const t of LIST) {
    if (z1 < t.a || z0 > t.b) continue;
    for (const o of table(t).obstacles) if (o.z >= z0 && o.z < z1) out.push(o);
  }
  return out;
}
/** Every ledge of a side trail with world z in [z0, z1): { u, h, x, z, yaw, y (the lip) }. */
export function sideDrops(z0, z1, out = []) {
  if (away(z0, z1)) return out;
  for (const t of LIST) {
    if (z1 < t.a || z0 > t.b) continue;
    for (const d of table(t).drops) if (d.z >= z0 && d.z < z1) out.push(d);
  }
  return out;
}

// --- the edges: what lines a side trail's sides -------------------------------------------------
//
// The owner, after riding the first one: "for the side trail the trail is good, but there is no reason
// to stay on it.  There is nothing on the sides.  I think it needs to have things on the side to force
// you to stay on it." So both sides are lined, from EDGE_FROM m of path in from each fork, with what
// makes leaving the tread a bad idea: boulders (BOULDERS in slowplan.js: solid, CRASH_ROCK), slim trees
// right at the edge (forest.js draws them; their trunks are its solids, CRASH_TREE), fallen logs lying
// along it (groundcover.js: solid) and chest-high bushes (forest.js; soft, but the wheel in them drags
// and ploughing in fast is a fall: physics.js reads sideBrushDepth as it does a brush run's). Behind that
// row a second and a third, looser, so the open hillside reads as a narrow corridor through thick stuff.
// Nothing forces a speed: the tread and its clean line are as they were; going off it is the risk.
//
// Every record is drawn from a hash of (seed, row, slot, side), never a cell's random numbers, and is
// checked against the TRUE nearest point of the line (a bend's inside comes nearer than the offset it
// was laid at), the main trail, the signs and the others. Nothing of an edge is further than EDGE_REACH
// from the line, nor nearer than EDGE_MAIN to the main trail's centre line: outside that the world is
// as it was, bit for bit (tests/sidetrail.test.mjs).
const EDGE_FROM = 16; // m of path from each junction: the mouth (MOUTH_RUN) stays open
export const EDGE_MAIN = 3.2; // m from the main trail's centre line that nothing of an edge comes nearer than (plus its own radius)
export const EDGE_REACH = 10; // m from the line: nothing of an edge stands further out
// Original's prototypes (forest.js p.trunkRadius, crownRadius), per unit of scale: the trunk is the solid, 0.55 of the crown the bush's reach (forest.js's clear rule)
export const EDGE_TRUNK = Object.freeze({ aspenA: 0.208, aspenB: 0.14, pineC: 0.342, pineD: 0.102 });
export const EDGE_BUSH = Object.freeze({ brush: 1.21 * 0.55, bushB: 1.27 * 0.55, bushA: 2.01 * 0.55 });
// the rows, nearest the tread first. `step`: m of path from one slot to the next (jittered); `gap`: m from the
// tread's edge to the nearer side of the thing (its surface: a trunk's bark, a boulder's flank, a bush's
// leaves, a log's side); `mix`: the share of slots each kind takes (the rest stay empty)
const EDGE_ROWS = [
  { step: 2.3, mix: { rock: 0.32, bush: 0.25, tree: 0.2, log: 0.18 }, gap: { rock: [0.3, 0.85], bush: [0.12, 0.45], tree: [0.75, 1.4], log: [0.4, 0.95] } },
  { step: 3.2, mix: { rock: 0.3, bush: 0.35, tree: 0.24 }, gap: { rock: [1.9, 3.4], bush: [1.6, 3.0], tree: [2.0, 3.6] } },
  { step: 5.5, mix: { rock: 0.25, bush: 0.25, tree: 0.33 }, gap: { rock: [3.6, 6.5], bush: [3.4, 6.5], tree: [3.8, 7.5] } },
];
const EDGE_GAP = 0.2; // m between two solids' surfaces, at the least (no two in one another)
const LEDGE_GATE = 0.3; // m from the tread's edge to a ledge's two lip boulders
const BUCKET = 4; // m of z per bucket of the lookups below

const hq = (seed, a, b) => hash2i(seed, a, b) / 4294967296;
/** The distance from (x, z) to trail t's line, and from its tread's edge (writes _e.s, _e.d). */
const _e = { s: 0, d: 0 };
function fromTread(t, x, z) {
  const dist = nearestOn(t, x, z, _e);
  return dist - halfAt(t, _e.s);
}
function edgesOf(t) {
  if (t.edges) return t.edges;
  const job = edgeJob(t);
  while (job.i < job.steps.length) job.steps[job.i++]();
  return t.edges;
}
/**
 * The edges are laid in steps (the lip boulders, then each row's each side, then the lookups), in the order a single pass
 * lays them, so the result is the same; sideWarm runs one step a frame ahead of the ride (a long trail's took 0.14 s at once).
 */
function edgeJob(t) {
  if (t.ejob) return t.ejob;
  const tb = table(t);
  const E = { rocks: [], trees: [], bushes: [], logs: [], solids: [], byZ: new Map(), bushZ: new Map() };
  const steps = [];
  t.ejob = { steps, i: 0 };
  if (!(t.edge > 0)) {
    steps.push(() => (t.edges = E));
    return t.ejob;
  }
  const nt = {};
  const col = {};
  const p = {};
  // [x, z, r] of everything laid so far, in 4 m cells (a long trail lays a thousand: tested against all, it took 0.2 s)
  const cells = new Map();
  const CELLW = 4;
  const RMAX = 2.2; // (the largest thing laid: a log's chain circle is small, a boulder at most 0.9 + its gap)
  const solid = {
    push(...v) {
      for (let i = 0; i < v.length; i += 3) {
        const key = Math.floor(v[i] / CELLW) * 65536 + Math.floor(v[i + 1] / CELLW);
        let c = cells.get(key);
        if (!c) cells.set(key, (c = []));
        c.push(v[i], v[i + 1], v[i + 2]);
      }
    },
  };
  const free = (x, z, r) => {
    const reach = r + RMAX + EDGE_GAP;
    for (let cx = Math.floor((x - reach) / CELLW); cx <= Math.floor((x + reach) / CELLW); cx++) {
      for (let cz = Math.floor((z - reach) / CELLW); cz <= Math.floor((z + reach) / CELLW); cz++) {
        const c = cells.get(cx * 65536 + cz);
        if (c) for (let i = 0; i < c.length; i += 3) if (Math.hypot(x - c[i], z - c[i + 1]) < r + c[i + 2] + EDGE_GAP) return false;
      }
    }
    return true;
  };
  // where a circle of radius r at (x, z) may stand, at least `gap` from the tread's edge
  const ok = (x, z, r, gap, big = 0) => {
    if (fromTread(t, x, z) < gap + r - 1e-6) return false;
    if (nearestOn(t, x, z, _e) > EDGE_REACH) return false;
    if (Math.abs(baseNearestTrail(x, z, nt).d) < EDGE_MAIN + r + big) return false;
    if (signCollide(x, z, r + 0.8, col)) return false;
    if (waterAt(x, z) < 2 || cabinDistance(x, z) < 6 || landmarkDistance(x, z) < 3) return false;
    if (t.dest && Math.hypot(x - sideScene(t).x, z - sideScene(t).z) < sideScene(t).r + r + 1) return false; // (the clearing is open)
    return true;
  };
  const place = (u, side, off) => {
    pointAt(t, u, p);
    const c = Math.cos(p.yaw);
    const s = Math.sin(p.yaw);
    return { x: p.x + c * side * off, z: p.z - s * side * off, yaw: p.yaw };
  };
  const rock = (x, z, r, seed, u, side, row) => {
    E.rocks.push({ x, z, r, seed, role: 'side', u, side, row, trail: t.i });
    solid.push(x, z, r);
  };
  // a ledge's lip: a boulder either side, tight, so the drop is a gate and not a ramp off the side
  steps.push(() => { for (const d of tb.drops) {
    for (const side of [-1, 1]) {
      const r = 0.42 + 0.18 * hq(t.seed, Math.round(d.u * 10), side > 0 ? 71 : 73);
      const u = d.u - 0.4 * d.fall;
      const q = place(u, side, halfAt(t, pointAt(t, u, p).z) + LEDGE_GATE + r);
      if (ok(q.x, q.z, r, LEDGE_GATE - 0.02) && free(q.x, q.z, r)) rock(q.x, q.z, r, hq(t.seed, Math.round(d.u * 10), 77), u, side, 0);
    }
  } });
  const dens = Math.min(1, t.edge);
  EDGE_ROWS.forEach((row, ri) => {
    for (const side of [-1, 1]) {
      steps.push(() => { for (let k = 0; ; k++) {
        const h = (n) => hq(t.seed * 131 + ri * 17 + (side > 0 ? 1 : 0), k, 5000 + n);
        const u = EDGE_FROM + (k + 0.15 + 0.7 * h(0)) * row.step;
        if (u > tb.L - EDGE_FROM) break;
        let pick = h(1) / dens;
        let kind = null;
        for (const [name, share] of Object.entries(row.mix)) {
          if (pick < share) {
            kind = name;
            break;
          }
          pick -= share;
        }
        if (!kind) continue;
        const [g0, g1] = row.gap[kind];
        const gap = g0 + (g1 - g0) * h(2);
        const half = halfAt(t, pointAt(t, u, p).z);
        if (kind === 'rock') {
          const r = ri === 0 ? 0.3 + 0.35 * h(3) : 0.4 + 0.5 * h(3);
          const q = place(u, side, half + gap + r);
          if (ok(q.x, q.z, r, g0) && free(q.x, q.z, r)) rock(q.x, q.z, r, h(4), u, side, ri);
        } else if (kind === 'tree') {
          const name = ri === 0 ? (h(3) < 0.6 ? 'aspenB' : 'aspenA') : ri === 1 ? (h(3) < 0.4 ? 'aspenA' : h(3) < 0.75 ? 'pineC' : 'aspenB') : h(3) < 0.5 ? 'pineC' : h(3) < 0.8 ? 'aspenA' : 'pineD';
          const scale = (name === 'pineC' ? 0.75 : 0.8) + 0.35 * h(4);
          const r = EDGE_TRUNK[name] * scale;
          const q = place(u, side, half + gap + r);
          if (!ok(q.x, q.z, r, g0, 0.6) || !free(q.x, q.z, r)) continue;
          E.trees.push({ x: q.x, z: q.z, name, scale, yaw: h(5) * Math.PI * 2, r, u, side, row: ri, tint: 0.85 + 0.3 * h(6), trail: t.i });
          solid.push(q.x, q.z, r);
        } else if (kind === 'bush') {
          const name = ri === 0 ? (h(3) < 0.7 ? 'brush' : 'bushB') : h(3) < 0.4 ? 'brush' : h(3) < 0.75 ? 'bushB' : 'bushA';
          const scale = 0.85 + 0.3 * h(4);
          const reach = EDGE_BUSH[name] * scale;
          const q = place(u, side, half + gap + reach);
          if (!ok(q.x, q.z, reach, g0)) continue;
          E.bushes.push({ x: q.x, z: q.z, name, scale, yaw: h(5) * Math.PI * 2, reach, u, side, row: ri, tint: 0.8 + 0.35 * h(6), trail: t.i });
        } else {
          // a fallen trunk lying along the tread, its ends a little further out than its middle or nearer
          const len = 2.2 + 1.8 * h(3);
          const r = 0.13 + 0.07 * h(4);
          const q = place(u, side, half + gap + r);
          const yaw = q.yaw + side * (h(5) - 0.35) * 0.35; // (along the trail, angled off it a little)
          const dx = Math.sin(yaw);
          const dz = Math.cos(yaw);
          const n = Math.ceil(len / (r * 2.2));
          const chain = [];
          let good = true;
          for (let i = 0; i <= n && good; i++) {
            const cx = q.x + dx * len * (i / n - 0.5);
            const cz = q.z + dz * len * (i / n - 0.5);
            good = ok(cx, cz, r, g0) && free(cx, cz, r);
            chain.push(cx, cz, r);
          }
          if (!good) continue;
          E.logs.push({ x: q.x, z: q.z, yaw, len, r, u, side, row: ri, chain, trail: t.i });
          solid.push(...chain);
        }
      } });
    }
  });
  steps.push(() => {
  // a destination's own boulders, bushes and trees (destplan.js sceneLayout: the cave's mouth, the bear's berry bushes ...)
  if (t.dest) {
    const lay = sceneLayout(sideScene(t));
    for (const q of lay.rocks) E.rocks.push({ ...q, role: 'scene', trail: t.i });
    for (const q of lay.bushes) E.bushes.push({ ...q, reach: EDGE_BUSH[q.name] * q.scale, role: 'scene', trail: t.i });
    for (const q of lay.trees) E.trees.push({ ...q, r: EDGE_TRUNK[q.name] * q.scale, role: 'scene', trail: t.i });
  }
  // the lookups by z: the boulders for slowplan.js's colliders, the bushes for the wheel
  const bucket = (map, z, r, item) => {
    for (let b = Math.floor((z - r - 2) / BUCKET); b <= Math.floor((z + r + 2) / BUCKET); b++) {
      if (!map.has(b)) map.set(b, []);
      map.get(b).push(item);
    }
  };
  for (const q of E.rocks) bucket(E.byZ, q.z, q.r, q);
  for (const q of E.bushes) bucket(E.bushZ, q.z, q.reach, q);
  // every solid but the boulders (which slowplan.js holds), as forest.js and groundcover.js make them: for tests and tools
  for (const q of E.trees) E.solids.push({ x: q.x, z: q.z, r: q.r, kind: 'tree' });
  for (const q of E.logs) for (let i = 0; i < q.chain.length; i += 3) E.solids.push({ x: q.chain[i], z: q.chain[i + 1], r: q.chain[i + 2] * 0.9, kind: 'log', log: q });
  t.edges = E;
  });
  return t.ejob;
}
const NONE = Object.freeze([]);
/** The boulders lining any side trail near world z (slowplan.js's colliders add them to a garden's: solid, CRASH_ROCK); NONE away from all. */
export function sideEdgeRocks(z) {
  if (away(z)) return NONE;
  let found = NONE;
  for (const t of LIST) {
    if (z < t.a - 4 || z > t.b + 4) continue;
    const list = edgesOf(t).byZ.get(Math.floor(z / BUCKET));
    if (list) found = found === NONE ? list : found.concat(list); // (two side trails side by side at one z: both)
  }
  return found;
}
/** Every edge boulder with z in [z0, z1) (groundcover.js draws them, as a garden's). */
export function sideBoulders(z0, z1, out = []) {
  if (away(z0, z1)) return out;
  for (const t of LIST) {
    if (z1 < t.a - EDGE_REACH || z0 > t.b + EDGE_REACH) continue;
    for (const q of edgesOf(t).rocks) if (q.z >= z0 && q.z < z1) out.push(q);
  }
  return out;
}
/** The trees and bushes lining any side trail in the box [x0, x1) x [z0, z1) (forest.js lays them in its cells: { x, z, name, scale, yaw, tint, r | reach }). */
export function sideTreesIn(x0, z0, x1, z1, out = []) {
  if (away(z0, z1)) return out;
  for (const t of LIST) {
    if (z1 < t.a - EDGE_REACH || z0 > t.b + EDGE_REACH) continue;
    const E = edgesOf(t);
    for (const list of [E.trees, E.bushes]) for (const q of list) if (q.x >= x0 && q.x < x1 && q.z >= z0 && q.z < z1) out.push(q);
  }
  return out;
}
/** The fallen logs lining any side trail with z in [z0, z1) (groundcover.js: drawn, and their `chain` of [x, z, r] its solids). */
export function sideLogs(z0, z1, out = []) {
  if (away(z0, z1)) return out;
  for (const t of LIST) {
    if (z1 < t.a - EDGE_REACH || z0 > t.b + EDGE_REACH) continue;
    for (const q of edgesOf(t).logs) if (q.z >= z0 && q.z < z1) out.push(q);
  }
  return out;
}
/** Every solid lining side trails with z in [z0, z1) but the boulders: { x, z, r, kind 'tree' | 'log' } as forest.js and groundcover.js hold them (tests, tools). */
export function sideEdgeSolids(z0, z1, out = []) {
  if (away(z0, z1)) return out;
  for (const t of LIST) {
    if (z1 < t.a - EDGE_REACH || z0 > t.b + EDGE_REACH) continue;
    for (const q of edgesOf(t).solids) if (q.z >= z0 && q.z < z1) out.push(q);
  }
  return out;
}
/** How far into an edge bush's leaves (x, z) is (m; 0 outside them all): physics.js's `brush`, as a brush run's. */
export function sideBrushDepth(x, z) {
  if (away(z)) return 0;
  let best = 0;
  for (const t of LIST) {
    if (z < t.a - 4 || z > t.b + 4) continue;
    const list = edgesOf(t).bushZ.get(Math.floor(z / BUCKET));
    if (!list) continue;
    for (const q of list) {
      const ez = z - q.z;
      if (ez > q.reach || ez < -q.reach) continue;
      best = Math.max(best, q.reach - Math.hypot(x - q.x, ez));
    }
  }
  return best;
}

// --- signs ---------------------------------------------------------------------------------

/**
 * Trail t's two SIDE TRAIL signs (land.js's sign record: s, x, z, yaw, kind 'sidetrail'), each
 * SIDE_SIGN_LEAD of main trail before its fork as a rider comes to it: the bottom one faces riders
 * coming up the main trail, the top one riders coming back down it. On the side the side trail leaves to.
 */
function signsOf(t) {
  const tb = table(t);
  if (tb.signs) return tb.signs;
  tb.signs = [];
  const nt = {};
  for (const end of [0, 1]) {
    const j = end ? t.b : t.a;
    const dir = end ? 1 : -1; // (the sign stands on the far side of the fork from the side trail: before it, as its riders come)
    // which side the side trail leaves to: where its line is 6 m of z in from the junction
    const zi = j - dir * 6;
    const side = lineX(t, zi) >= baseTrailX(zi) ? 1 : -1;
    for (const slide of [0, 3, -3, 6]) {
      let s = j;
      const want = dir * (SIDE_SIGN_LEAD + slide);
      for (let i = 0; i < 40; i++) s += want / 40 / Math.hypot(1, baseTrailDX(s));
      const dx = baseTrailDX(s);
      const inv = 1 / Math.sqrt(1 + dx * dx);
      const x = baseTrailX(s) + inv * side * SIGN_OFF;
      const z = s - dx * inv * side * SIGN_OFF;
      baseNearestTrail(x, z, nt);
      if (Math.abs(Math.abs(nt.d) - SIGN_OFF) > 0.2 || Math.abs(nt.s - s) > 1.5) continue; // (really beside this stretch: not where another leg comes by)
      if (signCollide(x, z, 1.2, {})) continue; // (not on top of another post)
      const g = { s, x, z, yaw: Math.atan(dx) + (end ? 0 : Math.PI) + 0.2 * side * (end ? -1 : 1), kind: 'sidetrail', side, end, trail: t.i };
      if (t.dest) {
        // a destination's fork names the place and how far: its own face, 'sidetrail:<id>:<km>' (signs.js paints it when near)
        const q = sideScene(t);
        const km = Math.max(0.1, Math.round((end ? tb.L - q.u : q.u) / 100) / 10);
        g.face = `sidetrail:${t.dest.id}:${km.toFixed(1)}`;
      }
      tb.signs.push(g);
      break;
    }
  }
  return tb.signs;
}
/** The SIDE TRAIL signs standing at main trail parameters in [s0, s1) (signs.js draws them; land.js's sign lists take them). */
export function sideSigns(s0, s1, out = []) {
  if (away(s0, s1)) return out;
  for (const t of LIST) for (const g of signsOf(t)) if (g.s >= s0 && g.s < s1) out.push(g);
  return out;
}
let _busy = false;
/** The SIDE TRAIL sign whose post stands within 8 m of world z, or null (land.js postsNear: a post to run into). */
export function sideSignNear(z) {
  if (_busy || away(z)) return null;
  _busy = true; // (placing one asks land.js for the posts already standing, which asks here)
  try {
    for (const t of LIST) {
      if (z < t.a - 40 || z > t.b + 40) continue;
      for (const g of signsOf(t)) if (Math.abs(g.z - z) < 8) return g;
    }
  } finally {
    _busy = false;
  }
  return null;
}

// --- the list, for tools, tests and the editor ------------------------------------------------

/**
 * Every side trail whose bottom junction lies in [s0, s1): { a, b (main trail parameters), length (m
 * of path), dest (a destination's id, or null), main (m of main trail it cuts off), half, rise (m, bottom to top), grade (its steepest,
 * over 2 m of path), radius (its tightest bend), drops, rocks, roots, x0, x1 }.
 */
export function trailSideTrails(s0, s1, out = []) {
  if (away(s0, s1)) return out;
  for (const t of LIST) {
    if (t.a < s0 || t.a >= s1) continue;
    out.push(sideTrailInfo(t));
  }
  return out;
}
function sideTrailInfo(t) {
  const tb = table(t);
  let grade = 0;
  let radius = Infinity;
  const p = {};
  const q = {};
  for (let u = 0; u + 2 <= tb.L; u += 0.5) {
    pointAt(t, u, p);
    pointAt(t, u + 2, q);
    grade = Math.max(grade, Math.abs(q.y - p.y) / 2);
    let turn = q.yaw - p.yaw;
    if (Math.abs(turn) > 1e-4) radius = Math.min(radius, 2 / Math.abs(turn));
  }
  const ob = tb.obstacles;
  return { i: t.i, a: t.a, b: t.b, dest: t.dest ? t.dest.id : null, length: tb.L, main: baseTrailLength(t.a, t.b), half: t.half, rise: tb.T[tb.n] - tb.T[0], grade, radius, drops: tb.drops.length, rocks: ob.filter((o) => o.type === 'rock').length, roots: ob.filter((o) => o.type === 'root').length, x0: tb.X[0], x1: tb.X[tb.n], trail: t };
}
/** The zones the editor keeps its sculpts out of: [{ a, b }] (land.js secThings). */
export const sideTrailZones = () => (away(lo, hi) ? [] : LIST.map((t) => ({ a: t.a, b: t.b })));

export const SIDE_GRADE_MAX = 1.07; // the editor's SECTION_GRADE_WARN: the owner climbed 18 m over 30 m
const FORK_RUN = 26; // m of path from each junction within which the two treads may still run side by side (a Y, not a T)
export const SIDE_RADIUS_MIN = 3.2; // m: the tightest bend a side trail may have
/**
 * Why side trail `info` (a trailSideTrails record) cannot stand where it does: a list of reasons,
 * empty if it is sound. Run on every entry by the test, and by `node tools/where.mjs sidetrail`.
 */
export function sideTrailProblems(info) {
  const t = info.trail;
  const tb = table(t);
  const why = [];
  if (!(t.b - t.a > 40)) why.push('its junctions are under 40 m of z apart');
  if (info.grade > SIDE_GRADE_MAX) why.push(`a grade of ${Math.round(info.grade * 100)}% (over ${Math.round(SIDE_GRADE_MAX * 100)}%)`);
  if (info.radius < SIDE_RADIUS_MIN) why.push(`a bend of ${info.radius.toFixed(1)} m radius (under ${SIDE_RADIUS_MIN} m)`);
  if (trailBerms(t.a - 30, t.b + 30).some((b) => (b.w1 > t.a - 15 && b.w0 < t.a + 15) || (b.w1 > t.b - 15 && b.w0 < t.b + 15))) why.push('a berm of the main trail stands at a junction');
  const p = {};
  const nt = {};
  const col = {};
  let post = false;
  let near = Infinity;
  for (let u = 0; u <= tb.L; u += 1) {
    pointAt(t, u, p);
    if (waterAt(p.x, p.z) < 12) why.push(`water within 12 m at ${Math.round(u)} m along`);
    if (cabinDistance(p.x, p.z) < 14) why.push(`a cabin within 14 m at ${Math.round(u)} m along`);
    if (landmarkDistance(p.x, p.z) < 4) why.push(`a landmark within 4 m at ${Math.round(u)} m along`);
    if (lookoutCollide(p.x, p.z, 2.5, col)) why.push(`a lookout's furniture at ${Math.round(u)} m along`);
    if (!post && signCollide(p.x, p.z, t.half + 0.5, col)) post = why.push(`a sign post on the tread at ${Math.round(u)} m along`) > 0;
    if (u > FORK_RUN && u < tb.L - FORK_RUN) near = Math.min(near, Math.abs(baseNearestTrail(p.x, p.z, nt).d));
    if (why.length > 8) break;
  }
  if (near < 6) why.push(`it comes within ${near.toFixed(1)} m of the main trail between its forks`);
  return why;
}

// --- a destination's colliders, its find, getting it ready ahead of the ride ---------------------------------------

const _sc = [];
/** The clearings within `reach` of world z (their layouts built): the colliders' first test. */
function scenesAbout(z, reach) {
  _sc.length = 0;
  if (!HAS_DEST || away(z)) return _sc;
  for (const t of LIST) {
    if (!t.dest || z < t.a - 60 || z > t.b + 60) continue;
    const q = sideScene(t);
    if (Math.abs(z - q.z) < q.r + reach) _sc.push(q);
  }
  return _sc;
}
const packed = (q) => q.packed || (q.packed = { xyz: new Float32Array(sceneLayout(q).solids.flatMap((o) => [o.x, o.z, o.r])), tops: new Float32Array(sceneLayout(q).solids.map((o) => q.y + o.top)) });
/**
 * What stands in the destinations' clearings that a board runs into (destplan.js sceneLayout solids: the standing stones,
 * the picnic tables, the flagpole, the sign posts ...): Forest.collide's contract. Every board's, headless too (main.js
 * puts it in BoardSim's list; the boulders are slowplan.js's, the trees forest.js's, as the edges' are).
 */
export const SCENE_SOLIDS = Object.freeze({
  kind: 'rock',
  collide(x, z, radius, out) {
    let hit = null;
    for (const q of scenesAbout(z, 4)) hit = deepestOverlap(packed(q).xyz, x, z, radius, out, hit);
    return hit;
  },
  collideAbove(x, z, radius, y, out) {
    let hit = null;
    for (const q of scenesAbout(z, 4)) {
      const P = packed(q);
      for (let i = 0, j = 0; i < P.xyz.length; i += 3, j++) {
        if (P.tops[j] <= y) continue;
        hit = deepestOverlap(P.xyz.subarray(i, i + 3), x, z, radius, out, hit);
      }
    }
    return hit;
  },
});
/** The kids camp's cabins (land.js cabinCollide on each): walls, chimney, wood pile, porch posts. */
export const SCENE_CABINS = Object.freeze({
  kind: 'cabin',
  collide(x, z, radius, out) {
    let hit = null;
    for (const q of scenesAbout(z, 10)) for (const c of sceneLayout(q).cabins) hit = cabinCollide(c, x, z, radius, out, hit);
    return hit;
  },
  collideAbove(x, z, radius, y, out) {
    let hit = null;
    for (const q of scenesAbout(z, 10)) for (const c of sceneLayout(q).cabins) hit = cabinCollide(c, x, z, radius, out, hit, y);
    return hit;
  },
});
/** The clearing (x, z) has arrived in (within ARRIVE_IN of its radius), or null: { id, name, x, z, r ... }. */
export function sceneAt(x, z, share = 0.8) {
  if (!HAS_DEST || away(z)) return null;
  for (const q of scenesAbout(z, 0)) if (Math.hypot(x - q.x, z - q.z) < q.r * share) return q;
  return null;
}
/**
 * The destinations' finds, as finds.js addFinds takes them: { id, kind, color, hint, z (about where), at() (the spot, laid
 * when the ride comes near: the trail's table is built then, not at boot) }.
 */
export function sideDestFinds() {
  const out = [];
  for (const t of SIDE_TRAILS_DEFAULT) {
    const d = t.dest && DESTS[t.dest.id];
    if (!d || !d.find) continue;
    out.push({ id: `dest:${t.dest.id}`, kind: d.find.kind, color: d.find.color, hint: d.find.hint, z: (t.a + t.b) / 2, at: () => {
      const tr = LIST.find((q) => q.dest && q.dest.id === t.dest.id);
      return tr && !away(tr.a) ? sceneSpot(sideScene(tr)) : null;
    } });
  }
  return out;
}
const WARM_AHEAD = 2600; // m of z before a side trail's first junction that its table and edges are made, a step a frame
/**
 * Make the side trail ahead of world z ready, one step a call (main.js calls it every frame while riding): its line
 * sampled in chunks, the rest of its table, then its edges a row at a time. The terrain and forest then find it built: a
 * long trail made at once took a tenth of a second and more. Returns true if it did something.
 */
export function sideWarm(z) {
  if (away(z - WARM_AHEAD, z + WARM_AHEAD)) return false;
  for (const t of LIST) {
    if (z < t.a - WARM_AHEAD || z > t.b + 60) continue;
    if (!t.table) {
      const j = sampleJob(t);
      if (j.i <= j.n) sampleStep(j, t, false);
      else build(t);
      return true;
    }
    if (!t.edges) {
      const job = edgeJob(t);
      job.steps[job.i++]();
      return true;
    }
    if (t.dest && !t.scene?.layout) {
      sceneLayout(sideScene(t));
      return true;
    }
  }
  return false;
}
