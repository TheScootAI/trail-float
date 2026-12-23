// Analytic description of the land: the trail centreline, the height field and the
// "biome" fields that drive vegetation. Everything here is a pure function of world
// position so physics, meshing and object placement all agree and the world is endless.

import { clamp, makeNoise2D, makeRng, hash2i, smoothstep } from '../util.js';
import { SW_HALF, SW_CORE, SW_A, SW_P, SW_ZIG, SW_LINE, SW_DROP, sidewinderProfile, profileAt } from './sidewinder.js';
import { skillSurface, skillDeckAt } from './skillplan.js'; // (a cycle: that file reads this one, at call time only)
import { brushHold, trailBrush } from './brushplan.js'; // (likewise: a brush run keeps the tread to itself, see ordinary)
import { slowHold, slowCore, splitShape, fordOf, fordNear, slowZone, trailFords, trailBoulders, trailSplits, FORD_LOW, FORD_DEEP, FORD_BANK, FORD_WIDE, TREAD, SLOW_SIGN_LEAD, SLOW_LEAD } from './slowplan.js'; // (likewise: a boulder garden or a split, and a stream's ford)

const SEED = 20261;
const nA = makeNoise2D(SEED + 1);
const nB = makeNoise2D(SEED + 2);
const nC = makeNoise2D(SEED + 3);
const nD = makeNoise2D(SEED + 4);
const nBiome = makeNoise2D(SEED + 5);
const nDens = makeNoise2D(SEED + 6);

export const TRAIL_HALF_WIDTH = 0.8; // packed dirt half width (m)
const TREAD_DISH = 0.05; // the tread is this much lower along its centre line
const TRAIL_BLEND = 8; // distance over which the bench cut blends back to natural ground

// --- Trail centreline: x = trailX(z). Sum of incommensurate sines gives an endless,
// never-repeating singletrack that wanders but always makes forward progress in +z.
const TA = [38, 18, 6, 1.6];
const TK = [0.0117, 0.0271, 0.0613, 0.131];
const TP = [0.5, 2.1, 4.0, 1.0];

function wanderX(z) {
  return (
    TA[0] * Math.sin(z * TK[0] + TP[0]) +
    TA[1] * Math.sin(z * TK[1] + TP[1]) +
    TA[2] * Math.sin(z * TK[2] + TP[2]) +
    TA[3] * Math.sin(z * TK[3] + TP[3])
  );
}
function wanderDX(z) {
  return (
    TA[0] * TK[0] * Math.cos(z * TK[0] + TP[0]) +
    TA[1] * TK[1] * Math.cos(z * TK[1] + TP[1]) +
    TA[2] * TK[2] * Math.cos(z * TK[2] + TP[2]) +
    TA[3] * TK[3] * Math.cos(z * TK[3] + TP[3])
  );
}

// --- Mountains: a ridge lying across the route, which the trail climbs in switchbacks,
// follows along the crest to a lookout at its end, and descends the same way.
//
// The trail is x = f(z), so it cannot double back in z; a switchback here is a leg that runs
// nearly across the slope (about 73 degrees off the z axis) and turns through a hairpin onto
// the next. Inside a mountain's zone the wander above gives way to a zigzag,
//     x = xc + side * A * cos(W * (z - s0)),
// whose hairpins fall at z = s0 (the lookout, on the crest), s0 +- P/2 and s0 +- P.
// The ridge is terraced to suit: its height depends on z alone across the width the trail
// uses, and climbs by exactly GRADE per metre of TRAIL (not of z), so the tread lies on the
// hillside at one steady grade - gentle benches along the rows of hairpins, steep faces
// between them. See CLAUDE.md, "Mountains", before changing a number here.
const MTN_HALF = 250; // m either side of s0 that the mountain shapes anything (inside its slot: see PLACE_PERIOD)
const MTN_CORE = 195; // the face is built within this; the ring beyond it is the foot, easing back to the lie of the land
const MTN_TOP = 35; // half length of the level crest
const MTN_A = 95; // half width of the zigzag
const MTN_P = 182; // z-length of one full zig and zag
const MTN_W = (2 * Math.PI) / MTN_P;
const MTN_GRADE = 0.115; // rise per metre of trail
const MTN_SHOULDER = 9; // the terraced face runs this far beyond the hairpins...
const MTN_TAPER = 85; // ...then the ridge falls away to nothing over this (see mtnBand)
const MTN_STEP = 0.5; // spacing of the height table
const MTN_ZIG = [130, 250]; // the zigzag is whole inside the first radius and gone by the second
const MTN_LINE = [150, 250]; // likewise the ironing of the line it swings about
const MTN_WHOLE = Math.min(MTN_ZIG[0], MTN_LINE[0]); // inside this the trail is the plain zigzag
// The numbers a zone's zigzag is laid out with, carried by its record as `g`: a mountain's, and
// the Sidewinder's (a downhill of the same construction with a tighter pitch: see "Sidewinder" below).
const MTN_G = { half: MTN_HALF, core: MTN_CORE, A: MTN_A, W: MTN_W, zig: MTN_ZIG, line: MTN_LINE, whole: MTN_WHOLE };
const SW_G = { half: SW_HALF, core: SW_CORE, A: SW_A, W: (2 * Math.PI) / SW_P, zig: SW_ZIG, line: SW_LINE, whole: Math.min(SW_ZIG[0], SW_LINE[0]) };
const mountains = new Map();
// (PLACE_ORDER is declared with the places below; this is only called once the module has loaded)
const isMountainSlot = (k) => k >= 1 && PLACE_ORDER[(k - 1) % PLACE_ORDER.length] === 'mountain' && swOfSlot(k) < 0;

// 1 inside r = a, 0 beyond r = b, with no kink at either end (a kink in the trail's line is a
// bend of a few metres' radius: the first version had one where the zigzag began)
const ease = (a, b, r) => {
  const t = clamp((r - a) / (b - a), 0, 1);
  return 1 - t * t * t * (10 - 15 * t + 6 * t * t);
};
const easeD = (a, b, r) => {
  const t = (r - a) / (b - a);
  return t <= 0 || t >= 1 ? 0 : (-30 * t * t * (1 - t) * (1 - t)) / (b - a);
};
// The wander in two parts: its long swings, and the short wiggles on top of them.
const sweepX = (z) => TA[0] * Math.sin(z * TK[0] + TP[0]) + TA[1] * Math.sin(z * TK[1] + TP[1]);
const sweepDX = (z) => TA[0] * TK[0] * Math.cos(z * TK[0] + TP[0]) + TA[1] * TK[1] * Math.cos(z * TK[1] + TP[1]);
const wiggleX = (z) => TA[2] * Math.sin(z * TK[2] + TP[2]) + TA[3] * Math.sin(z * TK[3] + TP[3]);
const wiggleDX = (z) => TA[2] * TK[2] * Math.cos(z * TK[2] + TP[2]) + TA[3] * TK[3] * Math.cos(z * TK[3] + TP[3]);
/**
 * The line the zigzag swings about: the wander's long swings, with its short wiggles ironed
 * out toward the middle. (Pulling the whole wander straight was tried: where it stood 60 m off
 * to one side at the foot, the pull itself was a bend of under 5 m radius.)
 */
function mtnLine(m, z) {
  const r = Math.abs(z - m.s0);
  const line = m.g.line;
  return r <= line[0] ? sweepX(z) : sweepX(z) + (1 - ease(line[0], line[1], r)) * wiggleX(z);
}
let _mdx = 0;
/** The trail on a mountain: returns x and leaves dx/dz in _mdx (one pass: the hot path of nearestOnMountain). */
function mtnTrail(m, z) {
  const g = m.g;
  const dz = z - m.s0;
  const r = Math.abs(dz);
  const c = Math.cos(g.W * dz);
  const sn = Math.sin(g.W * dz);
  if (r <= g.whole) {
    _mdx = sweepDX(z) - m.side * g.A * g.W * sn;
    return sweepX(z) + m.side * g.A * c;
  }
  const sg = dz < 0 ? -1 : 1;
  const w1 = 1 - ease(g.line[0], g.line[1], r);
  const ea = ease(g.zig[0], g.zig[1], r);
  const wig = wiggleX(z);
  _mdx = sweepDX(z) + w1 * wiggleDX(z) - easeD(g.line[0], g.line[1], r) * sg * wig + m.side * g.A * (easeD(g.zig[0], g.zig[1], r) * sg * c - ea * g.W * sn);
  return sweepX(z) + w1 * wig + m.side * g.A * ea * c;
}
const mtnTrailX = mtnTrail;
function mtnTrailDX(m, z) {
  mtnTrail(m, z);
  return _mdx;
}
/** The mountain of slot k: where it stands, the level of its foot and the height of its face along z. */
function mountain(k) {
  let m = mountains.get(k);
  if (!m) {
    const s0 = k * PLACE_PERIOD;
    m = { k, s0, g: MTN_G, xc: sweepX(s0), side: hash2i(k, 733, SEED) & 1 ? 1 : -1 };
    // the lookout: the hairpin on the crest (the line it swings about is seldom square to z, so not quite at s0)
    let lz = s0;
    for (let i = 0; i < 6; i++) {
      mtnTrail(m, lz);
      lz -= _mdx / (mtnTrailDX(m, lz + 0.01) - mtnTrailDX(m, lz - 0.01)) * 0.02;
    }
    m.lz = lz;
    m.lx = mtnTrail(m, lz);
    // the lie of the land at each foot (the hills low-passed, as the tread's profile has them)
    const foot = (s) => {
      let h = 0;
      for (let i = -4; i <= 4; i++) h += PROFILE_W[i + 4] * baseHeight(mtnTrail(m, s + i * 10), s + i * 10); // (as smoothBase, which cannot be called from here)
      return h;
    };
    m.foot = foot(s0 - (MTN_CORE + MTN_HALF) / 2);
    const drop = (m.drop = foot(s0 + (MTN_CORE + MTN_HALF) / 2) - m.foot); // the far foot stands this much higher
    // Climb at GRADE per metre of trail up one side, hold the crest, come down the other.
    // The two feet are rarely level: the crest splits the difference so both grades stay close.
    const n = Math.round((2 * MTN_HALF) / MTN_STEP);
    const mid = n / 2;
    const H = (m.H = new Float32Array(n + 1));
    const rate = (i) => {
      const z = s0 - MTN_HALF + (i + 0.5) * MTN_STEP;
      const r = Math.abs(z - s0);
      const dx = mtnTrailDX(m, z);
      return smoothstep(MTN_TOP, MTN_TOP + 20, r) * (1 - smoothstep(MTN_CORE - 20, MTN_CORE, r)) * Math.sqrt(1 + dx * dx) * MTN_STEP;
    };
    let up = 0;
    let down = 0;
    for (let i = 0; i < mid; i++) up += rate(i);
    for (let i = mid; i < n; i++) down += rate(i);
    // (grades G(1 + a) up and G(1 - a) down, with a chosen so the descent ends on the far foot)
    const a = (drop / MTN_GRADE - (up - down)) / (up + down);
    m.top = MTN_GRADE * (1 + a) * up; // crest above the near foot
    for (let i = 0; i < mid; i++) H[i + 1] = H[i] + MTN_GRADE * (1 + a) * rate(i);
    for (let i = mid; i < n; i++) H[i + 1] = H[i] - MTN_GRADE * (1 - a) * rate(i);
    mountains.set(k, m);
    if (mountains.size > 8) mountains.delete(mountains.keys().next().value);
  }
  return m;
}
/**
 * The zone of switchbacks that holds world z (or trail parameter s), or null: a mountain, or a
 * Sidewinder (`m.sw` is set on those). Both are laid out by the numbers in `m.g`.
 */
function mountainAt(z) {
  const k = Math.round(z / PLACE_PERIOD);
  if (isMountainSlot(k)) return Math.abs(z - k * PLACE_PERIOD) >= MTN_HALF ? null : mountain(k);
  const n = swOfSlot(k);
  return n < 0 || !inSidewinder(n, z) ? null : sidewinder(n);
}
/**
 * 1 across the width the trail uses, falling to 0 beyond the hairpins at either end of the
 * ridge. The fall starts abruptly and steeply, a few metres outside the lookout's rail, and
 * eases out at the bottom: a broad round shoulder there left nothing to look down on.
 */
function mtnBand(m, x, z) {
  // (measured from the line the zigzag swings about, not from xc: toward the foot that line
  // bends away to meet the wander, and a band that stayed put left the outer hairpins hanging
  // off its edge, the hills showing through under them at 25% and more)
  const t = (Math.abs(x - mtnLine(m, z)) - (m.g.A + MTN_SHOULDER)) / MTN_TAPER;
  return t <= 0 ? 1 : t >= 1 ? 0 : Math.pow(1 - t, 2.2);
}
/** Height of the face above the near foot at z. */
function mtnFace(m, z) {
  const u = (z - m.s0 + m.g.half) / MTN_STEP;
  const last = m.H.length - 1;
  if (u <= 0) return 0;
  if (u >= last) return m.H[last];
  const i = Math.floor(u);
  return m.H[i] + (m.H[i + 1] - m.H[i]) * (u - i);
}
/**
 * The ground with the mountain on it. Under the ridge the rolling hills are pressed flat to
 * the level of its foot (or the tread, which climbs at a set grade, could not lie on the
 * ground) and the face is raised on that; `hills` is what the land would otherwise be, and
 * `bumps` the part of it kept so the face is not a ruled surface.
 */
function mtnGround(m, x, z, hills, bumps) {
  if (m.sw) return swGround(m, x, z, hills, bumps);
  const band = mtnBand(m, x, z);
  if (band <= 0) return hills;
  const flat = ease(MTN_CORE, MTN_HALF, Math.abs(z - m.s0));
  const far = z > m.s0 ? m.drop : 0; // each side is measured from its own foot, so the face is back to nothing at both ends
  return hills + band * (flat * (m.foot + far + bumps - hills) + mtnFace(m, z) - far);
}

// --- Sidewinder: a real downhill (the Sierra Sidewinder Trail near South Lake Tahoe), rebuilt
// from its GPX track as a zone of switchbacks that only goes down. See sidewinder.js for what is
// taken from the track, and CLAUDE.md, "Sidewinder", before changing anything here.
//
// It is a mountain's zigzag with a tighter pitch (SW_G), two slots of the place rotation long,
// its middle on the boundary between them. Its face is not a climb and a descent but the real
// track's elevation against distance, stretched over the length of the trail through the zone:
// level at the top, benches, chutes, 90.9 m lower at the bottom. The land does not come back up:
// everything beyond the zone lies lower by `fall` (the datum, below), which is part of
// baseHeight, so every place, pad and water level further on is simply built that much lower.
//
// Which ride it is (`course`): on the endless trail a Sidewinder takes slots 8 and 9, then 32
// and 33, ... (every fourth mountain and the stream after it; the first is 4 km in). The Sidewinder
// ride is the same world with one more at the very start, in slots 1 and 2.
export const COURSES = ['endless', 'sidewinder'];
let course = 'endless';
const SW_FIRST = 8;
const SW_EVERY = 24;
/** Choose the ride. Call it before anything has sampled the world (boot does; a change of course reloads the page). */
export function setCourse(name) {
  if (!COURSES.includes(name)) name = 'endless';
  if (name === course) return;
  if (places.size || profileBlocks.size || sidewinders.size || mountains.size || landmarks.size || steeps.size || longs.size || rutSecs.size) throw new Error('setCourse: the world has already been sampled');
  course = name;
}
export const getCourse = () => course;
/** The first of the two slots of Sidewinder n (0, 1, 2 ...). */
const swSlot = (n) => (course !== 'sidewinder' ? SW_FIRST + n * SW_EVERY : n === 0 ? 1 : SW_FIRST + (n - 1) * SW_EVERY);
/** Which Sidewinder slot k belongs to, or -1. */
function swOfSlot(k) {
  const extra = course === 'sidewinder' ? 1 : 0;
  if (extra && (k === 1 || k === 2)) return 0;
  const r = k - SW_FIRST;
  if (r < 0) return -1;
  const i = r % SW_EVERY;
  return i > 1 ? -1 : (r - i) / SW_EVERY + extra;
}
const swMiddle = (n) => (swSlot(n) + 0.5) * PLACE_PERIOD;
const inSidewinder = (n, z) => Math.abs(z - swMiddle(n)) < SW_HALF;
const sidewinders = new Map();
const swFalls = [0]; // swFalls[n]: how far the land lies below where it began, before Sidewinder n
function swBefore(n) {
  while (swFalls.length <= n) swFalls.push(swFalls[swFalls.length - 1] + sidewinder(swFalls.length - 1).fall);
  return swFalls[n];
}
/** Sidewinder n: where it stands, the height of its tread along z and the fall of the land it leaves behind it. */
function sidewinder(n) {
  let m = sidewinders.get(n);
  if (m) return m;
  const k = swSlot(n);
  const s0 = (k + 0.5) * PLACE_PERIOD;
  m = { k, n, s0, g: SW_G, sw: true, xc: sweepX(s0), side: hash2i(k, 739, SEED) & 1 ? 1 : -1 };
  // the lie of the land at the top and at the bottom (the hills alone, low-passed as the tread's profile has them)
  const foot = (s) => {
    let h = 0;
    for (let i = -4; i <= 4; i++) h += PROFILE_W[i + 4] * hills(mtnTrail(m, s + i * 10), s + i * 10);
    return h;
  };
  m.foot = foot(s0 - (SW_CORE + SW_HALF) / 2);
  // metres of trail from the top of the descent, against z
  const cells = Math.round((2 * SW_HALF) / MTN_STEP);
  const L = (m.L = new Float32Array(cells + 1));
  for (let i = 0; i < cells; i++) {
    const z = s0 - SW_HALF + (i + 0.5) * MTN_STEP;
    const dx = mtnTrailDX(m, z);
    L[i + 1] = L[i] + (Math.abs(z - s0) < SW_CORE ? Math.sqrt(1 + dx * dx) * MTN_STEP : 0);
  }
  m.length = L[cells];
  // the tread: the real track's elevation at the same fraction of the way down
  const prof = sidewinderProfile(m.length);
  const H = (m.H = new Float32Array(cells + 1));
  for (let i = 0; i <= cells; i++) H[i] = profileAt(prof, L[i] / m.length);
  // The land either side of the zone falls by the same amount, but as one smooth hillside (the
  // tread's height low-passed over 140 m of z): the terraces are the trail's, not the valley's.
  // At the bottom it meets the lie of the land there, so the fall is the drop less what the
  // hills do between the two ends.
  m.fall = -SW_DROP + m.foot - foot(s0 + (SW_CORE + SW_HALF) / 2);
  const S = (m.S = new Float32Array(cells + 1));
  const W = Math.round(70 / MTN_STEP);
  let sum = 0;
  for (let j = -W; j <= W; j++) sum += H[Math.max(0, j)];
  for (let i = 0; i <= cells; i++) {
    S[i] = (sum / (2 * W + 1)) * (m.fall / -SW_DROP);
    sum += H[Math.min(cells, i + W + 1)] - H[Math.max(0, i - W)];
  }
  S[cells] = m.fall;
  sidewinders.set(n, m);
  if (sidewinders.size > 4) sidewinders.delete(sidewinders.keys().next().value);
  return m;
}
const swTable = (m, T, z) => {
  const u = (z - m.s0 + SW_HALF) / MTN_STEP;
  const last = T.length - 1;
  if (u <= 0) return T[0];
  if (u >= last) return T[last];
  const i = Math.floor(u);
  return T[i] + (T[i + 1] - T[i]) * (u - i);
};
/**
 * How far the lie of the land at z is below where it began: the falls of every Sidewinder
 * behind, and of the one z is in. A function of z alone, and 0 before the first.
 */
function datum(z) {
  const first = (SW_FIRST + 0.5) * PLACE_PERIOD - SW_HALF;
  let n;
  if (course === 'sidewinder') {
    if (z <= 1.5 * PLACE_PERIOD - SW_HALF) return 0;
    n = z < first ? 0 : 1 + Math.floor((z - first) / (SW_EVERY * PLACE_PERIOD));
  } else {
    if (z <= first) return 0;
    n = Math.floor((z - first) / (SW_EVERY * PLACE_PERIOD));
  }
  if (z >= swMiddle(n) + SW_HALF) return swBefore(n + 1);
  return swBefore(n) + swTable(sidewinder(n), sidewinder(n).S, z);
}
/**
 * The ground with a Sidewinder on it (as mtnGround): across the width the trail uses the hills
 * are pressed flat and the ground is the tread's own height at that z, so the tread lies on the
 * hillside; beyond the band it is the hills on the smooth hillside (`base`, datum and all).
 */
function swGround(m, x, z, base, bumps) {
  const band = mtnBand(m, x, z);
  if (band <= 0) return base;
  const flat = ease(SW_CORE, SW_HALF, Math.abs(z - m.s0));
  return base + band * flat * (m.foot + swBefore(m.n) + swTable(m, m.H, z) + bumps - base);
}
/** Each hairpin of a Sidewinder, top to bottom: { s, x, turn: 'left' | 'right' (as the rider turns), radius, banked }. */
function swHairpins(m) {
  const out = [];
  let prev = mtnTrailDX(m, m.s0 - SW_HALF);
  for (let z = m.s0 - SW_HALF + 0.5; z <= m.s0 + SW_HALF; z += 0.5) {
    const dx = mtnTrailDX(m, z);
    if (dx * prev < 0) {
      let a = z - 0.5;
      let b = z;
      for (let i = 0; i < 24; i++) {
        const c = (a + b) / 2;
        if (mtnTrailDX(m, c) * prev > 0) a = c;
        else b = c;
      }
      const radius = 1 / trailCurvature(a);
      // (heading +z, +x is on the rider's left: dx going from + to - is a turn to the right)
      // every one is a berm: `banked` is what a banked-turn builder reads (see CLAUDE.md "Sidewinder")
      if (radius < 30) out.push({ s: a, x: mtnTrail(m, a), turn: prev > 0 ? 'right' : 'left', radius, banked: true });
    }
    if (dx !== 0) prev = dx;
  }
  return out;
}

// --- Great lakes: a large lake lying ACROSS the route, which the trail rides round the end of.
//
// The trail is x = f(z), so it cannot circle a lake. What it can do is what a shore path does
// at the end of one: swing out to the side along the near shore (a leg about 60 degrees off the
// z axis), sweep round the lake's end through about 120 degrees in one long wide arc, and come
// back along the far shore to the line it left. The lake is on the inside of the turn all the
// way, and its length runs off across the route into the haze.
// Inside the zone the wander's long swings give way to a cubic that joins them at both ends
// (position and slope: no kink) and its short wiggles are ironed out toward the middle, as on a
// mountain; the detour is added to that line as a bulge to one side. The bulge is a table made by
// integrating a curvature profile along the trail: entry bend, straight leg, main arc, leg,
// exit bend, each eased into the next. See CLAUDE.md, "Great lakes", before changing a number.
const GL_EVERY = 12; // one slot in twelve (the second meadow of every other round of PLACE_ORDER): the first is slot 7
const GL_FIRST = 7;
const GL_HALF = 250; // m either side of s0 that the trail is the lake's own line (inside its slot)
const GL_LINE = [150, 250]; // the wander's short wiggles are ironed out inside the first radius and whole again by the second
const GL_STEP = 0.5; // spacing of the bulge table
const GL_RAMP = 30; // m of trail over which one curvature eases into the next
const GL_CELL = 4; // spacing of the shore-distance grid (at 2 m a lake took 106 ms to work out; the shore is smooth at this scale)
const GL_V = 250; // the grid's half extent along z ...
const GL_U = [-370, 300]; // ... and its extent across the route (toward the bulge is +)
const greatLakes = new Map();
const isGreatLakeSlot = (k) => k >= GL_FIRST && (k - GL_FIRST) % GL_EVERY === 0;
const sstep = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * t * (10 - 15 * t + 6 * t * t));

/** The great lake of slot k: its trail (the joining cubic and the bulge table) and, when first asked, its shore grid. */
function greatLake(k) {
  let g = greatLakes.get(k);
  if (g) return g;
  const s0 = k * PLACE_PERIOD;
  const rng = makeRng(hash2i(k, 9133, SEED));
  g = { k, s0, side: rng() < 0.5 ? -1 : 1, R: 74 + rng() * 12, theta: ((57 + rng() * 5) * Math.PI) / 180, R2: 58 + rng() * 10, leg: 40 + rng() * 14, seed: rng() * 100, grid: null };
  // the lake: how far it runs off across the route, its half width along it, and the island
  g.len = 250 + rng() * 30;
  g.w0 = 92 + rng() * 10;
  g.iu = 34 + rng() * 22;
  g.iv = (rng() - 0.5) * 36;
  g.ir = 15 + rng() * 4;
  // the line the bulge is added to: a cubic from the wander at one end of the zone to the wander at the other
  g.za = s0 - GL_HALF;
  g.xa = sweepX(g.za);
  g.da = sweepDX(g.za);
  g.xb = sweepX(s0 + GL_HALF);
  g.db = sweepDX(s0 + GL_HALF);
  // the bulge, apex outward: curvature along the trail, integrated to heading, then to (x, z)
  const a = g.R * g.theta - GL_RAMP / 2; // the main arc holds its radius this far from the apex
  const l1 = a + GL_RAMP + g.leg; // the bend back toward the route begins
  const l2 = l1 + g.R2 * g.theta; // ... and begins to end
  const le = l2 + GL_RAMP;
  const H = 0.05;
  const xs = [0];
  const ds = [0];
  let phi = 0;
  let x = 0;
  let z = 0;
  let next = GL_STEP;
  for (let l = 0; l < le + 1; l += H) {
    const m = l + H / 2;
    const kappa = -(1 - sstep((m - a) / GL_RAMP)) / g.R + (sstep((m - l1) / GL_RAMP) * (1 - sstep((m - l2) / GL_RAMP))) / g.R2;
    const p0 = phi;
    phi += kappa * H;
    const x1 = x + Math.sin((p0 + phi) / 2) * H;
    const z1 = z + Math.cos((p0 + phi) / 2) * H;
    while (z1 >= next) {
      const t = (next - z) / (z1 - z);
      xs.push(x + (x1 - x) * t);
      ds.push(Math.tan(p0 + (phi - p0) * t));
      next += GL_STEP;
    }
    x = x1;
    z = z1;
  }
  const n = xs.length - 1;
  g.X = new Float32Array(n + 1);
  g.D = new Float32Array(n + 1);
  for (let i = 0; i <= n; i++) {
    g.X[i] = xs[i] - xs[n];
    g.D[i] = i === n ? 0 : ds[i];
  }
  g.reach = n * GL_STEP; // the bulge is nothing beyond this |z - s0|
  g.bulge = g.X[0]; // how far out the apex stands
  g.xc = glTrail(g, s0) - g.side * g.bulge; // the line at s0: the lake is laid out about (xc, s0)
  greatLakes.set(k, g);
  if (greatLakes.size > 4) greatLakes.delete(greatLakes.keys().next().value);
  return g;
}
/** The great lake whose zone holds world z (or trail parameter s), or null. */
function greatLakeAt(z) {
  const k = Math.round(z / PLACE_PERIOD);
  if (!isGreatLakeSlot(k) || Math.abs(z - k * PLACE_PERIOD) >= GL_HALF) return null;
  return greatLake(k);
}
let _gdx = 0;
/** The trail by a great lake: returns x and leaves dx/dz in _gdx. */
function glTrail(g, z) {
  // the joining cubic
  const L = 2 * GL_HALF;
  const t = (z - g.za) / L;
  const t2 = t * t;
  const t3 = t2 * t;
  let x = (2 * t3 - 3 * t2 + 1) * g.xa + (t3 - 2 * t2 + t) * L * g.da + (-2 * t3 + 3 * t2) * g.xb + (t3 - t2) * L * g.db;
  _gdx = ((6 * t2 - 6 * t) * (g.xa - g.xb)) / L + (3 * t2 - 4 * t + 1) * g.da + (3 * t2 - 2 * t) * g.db;
  const v = Math.abs(z - g.s0);
  if (v > GL_LINE[0]) {
    const w = 1 - ease(GL_LINE[0], GL_LINE[1], v);
    const wig = wiggleX(z);
    x += w * wig;
    _gdx += w * wiggleDX(z) - easeD(GL_LINE[0], GL_LINE[1], v) * (z < g.s0 ? -1 : 1) * wig;
  }
  // the bulge (a cubic through the table's values and slopes)
  if (v < g.reach) {
    const u = v / GL_STEP;
    const i = Math.floor(u);
    const f = u - i;
    const f2 = f * f;
    const f3 = f2 * f;
    const m0 = g.D[i] * GL_STEP;
    const m1 = g.D[i + 1] * GL_STEP;
    x += g.side * ((2 * f3 - 3 * f2 + 1) * g.X[i] + (f3 - 2 * f2 + f) * m0 + (-2 * f3 + 3 * f2) * g.X[i + 1] + (f3 - f2) * m1);
    _gdx += g.side * (z < g.s0 ? -1 : 1) * (((6 * f2 - 6 * f) * (g.X[i] - g.X[i + 1])) / GL_STEP + (3 * f2 - 4 * f + 1) * g.D[i] + (3 * f2 - 2 * f) * g.D[i + 1]);
  }
  return x;
}

// The lake itself is laid out in world space about (xc, s0): u across the route (+ toward the
// bulge), v along it. Its shore is the trail's own line moved GL_GAP and more to the inside
// round the end, a wavering bank either side further off, and a round far end; rounded where
// they meet. The distance to it is worked out once per lake on a 2 m grid (the distance to the
// trail is a search along it: far too slow for every terrain vertex) and read off bilinearly.
const GL_GAP = 7; // trail centre to the water's edge at the nearest
const rmax = (a, b, r) => Math.min(Math.max(a + r, b + r), 0) + Math.hypot(Math.max(a + r, 0), Math.max(b + r, 0)) - r; // max(a, b) with the corner rounded to radius r
/** How far (u, v) is inside the island's shore (negative: outside it). */
function glIsle(g, u, v) {
  const du = u - g.iu;
  const dv = v - g.iv;
  const r = Math.hypot(du, dv);
  if (r > g.ir * 1.4) return g.ir - r;
  return g.ir * (1 + 0.16 * nC(du / 9 + g.seed, dv / 9)) - r;
}
function glGrid(g) {
  if (g.grid) return g.grid;
  const nu = Math.round((GL_U[1] - GL_U[0]) / GL_CELL) + 1;
  const nv = Math.round((2 * GL_V) / GL_CELL) + 1;
  const grid = new Float32Array(nu * nv);
  // the trail through the zone as a polyline, in (u, v)
  const SEG = 4;
  const np = Math.round((2 * GL_HALF) / SEG) + 1;
  const pu = new Float32Array(np);
  const pv = new Float32Array(np);
  for (let i = 0; i < np; i++) {
    pv[i] = -GL_HALF + i * SEG;
    pu[i] = g.side * (glTrail(g, g.s0 + pv[i]) - g.xc);
  }
  const LOOK = 112; // no further along the trail than this is searched: beyond WATER_REACH + the gap nothing depends on it
  for (let j = 0; j < nv; j++) {
    const v = -GL_V + j * GL_CELL;
    const ut = g.side * (glTrail(g, g.s0 + Math.max(-GL_HALF, Math.min(GL_HALF, v))) - g.xc); // the trail at this v
    const i0 = Math.max(0, Math.floor((v - LOOK + GL_HALF) / SEG));
    const i1 = Math.min(np - 2, Math.ceil((v + LOOK + GL_HALF) / SEG));
    for (let i = 0; i < nu; i++) {
      const u = GL_U[0] + i * GL_CELL;
      // the banks either side and the far end
      const vc = 8 * nD(u / 110, g.seed + 3);
      const wide = g.w0 + 22 * smoothstep(-20, 60, -u);
      const wp = wide + 13 * nC(u / 48, g.seed + 11) + 5 * nC(u / 17, g.seed + 5);
      const wm = wide + 13 * nC(u / 48, g.seed + 37) + 5 * nC(u / 17, g.seed + 23);
      const body = rmax(Math.max(v - vc - wp, vc - v - wm) * 0.93, -(u + g.len), 70);
      // the trail's side: the nearest point of the trail, and which side of it this is
      let sd = body;
      if (u - ut > -LOOK && body < WATER_REACH + 30) {
        let best = Infinity;
        let bv = v;
        for (let q = i0; q <= i1; q++) {
          const ex = pu[q + 1] - pu[q];
          const t = Math.max(0, Math.min(1, ((u - pu[q]) * ex + (v - pv[q]) * SEG) / (ex * ex + SEG * SEG)));
          const d2 = (u - pu[q] - ex * t) * (u - pu[q] - ex * t) + (v - pv[q] - SEG * t) * (v - pv[q] - SEG * t);
          if (d2 < best) {
            best = d2;
            bv = pv[q] + SEG * t;
          }
        }
        // (the gap wavers along the shore, except at the beach by the apex)
        const gap = GL_GAP + 4.5 * (0.5 + 0.5 * nC(bv / 35, g.seed + 51)) * smoothstep(22, 55, Math.abs(bv));
        const d = Math.sqrt(best);
        sd = rmax(gap - (u < ut ? d : -d), body, 22);
      }
      const isle = glIsle(g, u, v);
      grid[j * nu + i] = isle > -40 ? Math.max(sd, isle) : sd;
    }
  }
  g.nu = nu;
  g.nv = nv;
  return (g.grid = grid);
}
/** Signed distance from (x, z) to the great lake's shore (negative in the water; Infinity outside the grid). */
function glWater(g, x, z) {
  const fu = (g.side * (x - g.xc) - GL_U[0]) / GL_CELL;
  const fv = (z - g.s0 + GL_V) / GL_CELL;
  const grid = glGrid(g);
  if (!(fu >= 0 && fv >= 0 && fu < g.nu - 1 && fv < g.nv - 1)) return Infinity;
  const i = Math.floor(fu);
  const j = Math.floor(fv);
  const a = fu - i;
  const b = fv - j;
  const k = j * g.nu + i;
  return (grid[k] * (1 - a) + grid[k + 1] * a) * (1 - b) + (grid[k + g.nu] * (1 - a) + grid[k + g.nu + 1] * a) * b;
}
/** 0..1: how much open water lies about (x, z). The haze thins over a great lake (env.js), as it does up a mountain. */
export function lakeOpen(x, z) {
  const k = Math.round(z / PLACE_PERIOD);
  if (!isGreatLakeSlot(k)) return 0;
  return 1 - smoothstep(8, 60, glWater(greatLake(k), x, z));
}
/** The great lakes whose places lie in [s0, s1): the place records (see makePlace). */
export function trailGreatLakes(s0, s1, out = []) {
  for (const p of trailPlaces(s0, s1)) if (p.type === 'greatlake') out.push(p);
  return out;
}

/** How far the ground at (x, z) has been raised above the lie of the land: 0 except on a mountain. */
export function relief(x, z) {
  const m = mountainAt(z);
  if (!m) return 0;
  // (a Sidewinder: how far above its bottom, so the haze thins at the top as on a mountain)
  if (m.sw) return (swTable(m, m.H, z) + SW_DROP) * mtnBand(m, x, z) * ease(SW_CORE, SW_HALF, Math.abs(z - m.s0));
  return mtnFace(m, z) * mtnBand(m, x, z);
}

// --- Pump tracks: the line of the trail through one (the rest is in "Berms and the pump track" below)
// A pump track fills the gap after each mountain: the half slot the landmarks leave empty.
// Inside its zone the wander's short wiggles give way to an S of banked bends,
//     x = sweep(z) + (1 - e) * wiggle(z) + e * amp * sin(W * (z - zc)),
// with e easing in and out over PUMP_RAMP at the ends. The S's period and hand are searched
// for, per zone, so that no bend in the zone is tighter than PUMP_RADIUS: nothing there needs a
// warning sign, and friends and autopilots ride it like ordinary trail (wanderOnly stays true).
const PUMP_OFF = MTN_HALF + 8; // the zone begins this far beyond the mountain's s0
const PUMP_LEN = 170; // ...and is this long (in s) if the next place leaves room
const PUMP_MIN = 130; // shorter than this and there is no pump track
const PUMP_RAMP = 40; // m of s over which the S takes over from the wiggles at each end
const PUMP_RADIUS = 17.6; // m: the tightest bend allowed (SIGN_RADIUS is 16.5)
const PUMP_STEP = 0.5; // spacing of the zone's arc-length table
const pumps = new Map();
function pumpEnv(p, z) {
  return 1 - ease(0, PUMP_RAMP, Math.min(z - p.a, p.b - z));
}
/** The trail in a pump zone: returns x and leaves dx/dz in _mdx. */
function pumpTrail(p, z) {
  const near = z - p.a < p.b - z;
  const r = near ? z - p.a : p.b - z;
  const e = 1 - ease(0, PUMP_RAMP, r);
  const ed = -easeD(0, PUMP_RAMP, r) * (near ? 1 : -1);
  const ph = p.W * (z - p.zc);
  const S = p.amp * Math.sin(ph);
  const wig = wiggleX(z);
  _mdx = sweepDX(z) + (1 - e) * wiggleDX(z) - ed * wig + e * p.amp * p.W * Math.cos(ph) + ed * S;
  return sweepX(z) + (1 - e) * wig + e * S;
}
function makePump(k) {
  const a = k * PLACE_PERIOD + PUMP_OFF;
  // room: up to where the next place begins to shape the tread or the ground
  const next = placeAt(k + 1);
  let b = a + PUMP_LEN;
  if (next) {
    const reach = next.type === 'mountain' ? MTN_HALF : next.flat ? next.flat[0] + Math.max(next.flat[1], 40) : (next.half || 100) + 50;
    b = Math.min(b, next.s0 - reach - 6);
  }
  if (b - a < PUMP_MIN) return null;
  const rng = makeRng(hash2i(k, 6271, SEED));
  const p = { k, a, b, zc: (a + b) / 2, amp: 0, W: 1, P: 0, dir: 1, radius: Infinity };
  // the S: the first period and hand (in a seeded order) that keep every bend wider than PUMP_RADIUS
  const first = Math.floor(rng() * 22);
  // (where the wander itself turns tighter than that inside the zone, under the ramps at its ends,
  // the zone is held to being no tighter than the wander was)
  let limit = 1 / PUMP_RADIUS;
  for (let z = a + 0.25; z < b; z += 0.5) {
    const dx = wanderDX(z);
    limit = Math.max(limit, (1.02 * Math.abs(wanderDX(z + 0.05) - wanderDX(z - 0.05))) / 0.1 / Math.pow(1 + dx * dx, 1.5));
  }
  let best = null;
  search: for (const kS of [1 / 21, 1 / 23, 1 / 25, 1 / 28, 1 / 32, 1 / 40]) {
    for (let c = 0; c < 22; c++) {
      const i = (first + c) % 22;
      p.P = 52 + (i >> 1) * 2;
      p.dir = i & 1 ? 1 : -1;
      p.W = (2 * Math.PI) / p.P;
      p.amp = (p.dir * kS) / (p.W * p.W);
      let worst = 0;
      for (let z = a + 0.25; z < b && (!best || worst < best.worst); z += 0.5) {
        pumpTrail(p, z + 0.05);
        const d1 = _mdx;
        pumpTrail(p, z - 0.05);
        const d0 = _mdx;
        const dx = (d0 + d1) / 2;
        worst = Math.max(worst, Math.abs(d1 - d0) / 0.1 / Math.pow(1 + dx * dx, 1.5));
      }
      if (!best || worst < best.worst) best = { worst, P: p.P, dir: p.dir, W: p.W, amp: p.amp };
      if (worst <= limit) break search;
    }
  }
  // (if nothing kept to the limit, the gentlest that was found: the list of zones says how tight)
  Object.assign(p, best);
  p.radius = 1 / best.worst;
  // metres of trail from the start of the zone, every PUMP_STEP of s
  const n = Math.ceil((b - a) / PUMP_STEP);
  const U = (p.U = new Float32Array(n + 1));
  for (let i = 0; i < n; i++) {
    pumpTrail(p, a + (i + 0.5) * PUMP_STEP);
    U[i + 1] = U[i] + Math.sqrt(1 + _mdx * _mdx) * PUMP_STEP;
  }
  p.length = U[n]; // metres of trail in the zone
  // What is built on the tread, in metres of trail: a level run-in (the circuit's spur leaves
  // it), rollers, a table-top where the S runs straight through the middle, rollers, a run-out.
  const uc = pumpU(p, p.zc);
  const want = 7.7 + rng() * 1.2;
  p.rollerH = 0.36 + rng() * 0.08;
  p.tableH = 0.5;
  p.table = uc - PUMP_TABLE / 2;
  p.runs = [[PUMP_LEAD, p.table - 1], [p.table + PUMP_TABLE + 1, p.length - 12]].map(([u0, u1]) => {
    const count = Math.max(1, Math.round((u1 - u0) / want));
    return { u0, u1, count, L: (u1 - u0) / count };
  });
  p.rollers = p.runs[0].count + p.runs[1].count;
  // The tread's own grade through the zone: the lie of the land evened out over PUMP_EVEN * 3
  // either way (ordinary trail evens it over 40 m), taking over and giving back over
  // PUMP_GRADE_RAMP at each end. A mountain's foot is anything but level, and rollers on a 12%
  // climb stop a rider dead. (One straight line from end to end was tried: it left the tread
  // in cuttings with banks steeper than 1 in 1.) The circuit's ground is this same profile.
  const B = (p.B = new Float32Array(n + 1));
  const W = [1, 2, 3, 4, 3, 2, 1];
  for (let i = 0; i <= n; i++) {
    const z = Math.min(a + i * PUMP_STEP, b);
    const nat = pumpNatural(p, z);
    let even = 0;
    for (let q = -3; q <= 3; q++) even += (W[q + 3] / 16) * pumpNatural(p, z + q * PUMP_EVEN);
    B[i] = nat + smoothstep(0, PUMP_GRADE_RAMP, z - a) * smoothstep(0, PUMP_GRADE_RAMP, b - z) * (even - nat);
  }
  p.grade = (B[n] - B[0]) / p.length; // rise per metre of trail, end to end
  p.side = rng() < 0.5 ? -1 : 1; // which side of the trail the circuit is tried on first
  p.seed = rng();
  return p;
}
const PUMP_GRADE_RAMP = 25;
const PUMP_EVEN = 22;
const PUMP_SPUR = 30; // m of trail into the zone where the circuit's spur leaves
const PUMP_CIRCUIT = [12, 78]; // the circuit's centre line lies between these (m of z into the zone)
/** The hills low-passed along the trail (as smoothBase) at parameter s in or beside zone p, which is still being made. */
function pumpNatural(p, s) {
  let h = 0;
  for (let i = -4; i <= 4; i++) {
    const q = s + i * 10;
    h += PROFILE_W[i + 4] * baseHeight(q > p.a && q < p.b ? pumpTrail(p, q) : trailX(q), q);
  }
  return h;
}
/** The tread's height through zone p with nothing built on it, at parameter s (or world z, for the circuit's ground). */
function pumpBase(p, s) {
  const f = clamp((s - p.a) / PUMP_STEP, 0, p.B.length - 1.001);
  const i = Math.floor(f);
  return p.B[i] + (p.B[i + 1] - p.B[i]) * (f - i);
}
const ROLLER_SIDE = [1.2, 2.6]; // a roller is whole out to the first (m from the centre line) and gone by the second
const PUMP_LEAD = PUMP_SPUR + 6; // m of trail before the first roller: the run-in, and the spur's junction
const PUMP_TABLE = 11; // m of trail the table-top takes: 3.5 up, 4 across, 3.5 down
/** Metres of trail from the start of pump zone p to parameter s. */
function pumpU(p, s) {
  const f = (s - p.a) / PUMP_STEP;
  const last = p.U.length - 1;
  if (f <= 0) return 0;
  if (f >= last) return p.U[last];
  const i = Math.floor(f);
  return p.U[i] + (p.U[i + 1] - p.U[i]) * (f - i);
}
/** ...and the parameter s that is u metres of trail into the zone. */
function pumpS(p, u) {
  let lo = 0;
  let hi = p.U.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (p.U[mid] <= u) lo = mid;
    else hi = mid;
  }
  return p.a + (lo + clamp((u - p.U[lo]) / (p.U[hi] - p.U[lo]), 0, 1)) * PUMP_STEP;
}
/** Height of what is built on the tread u metres of trail into zone p: rollers and the table-top. */
function pumpBuilt(p, u) {
  for (const r of p.runs) if (u > r.u0 && u < r.u1) return (p.rollerH / 2) * (1 - Math.cos(((u - r.u0) * 2 * Math.PI) / r.L));
  const v = u - p.table;
  if (v <= 0 || v >= PUMP_TABLE) return 0;
  if (v < 3.5) return (p.tableH / 2) * (1 - Math.cos((v * Math.PI) / 3.5));
  if (v > PUMP_TABLE - 3.5) return (p.tableH / 2) * (1 - Math.cos(((PUMP_TABLE - v) * Math.PI) / 3.5));
  return p.tableH;
}
/** The pump zone after mountain slot k, or null if the next place leaves no room. */
function pumpZone(k) {
  let p = pumps.get(k);
  if (p === undefined) {
    p = makePump(k);
    pumps.set(k, p);
    if (pumps.size > 16) pumps.delete(pumps.keys().next().value);
  }
  return p;
}
/** The pump zone that holds world z (or trail parameter s), or null. */
function pumpAt(z) {
  const k = Math.round((z - PUMP_OFF - PUMP_LEN / 2) / PLACE_PERIOD);
  if (!isMountainSlot(k)) return null;
  const a = k * PLACE_PERIOD + PUMP_OFF;
  if (z <= a || z >= a + PUMP_LEN) return null;
  const p = pumpZone(k);
  return p && z < p.b ? p : null;
}

export function trailX(z) {
  const m = mountainAt(z);
  if (m) return mtnTrailX(m, z);
  const p = pumpAt(z);
  if (p) return pumpTrail(p, z);
  const g = greatLakeAt(z);
  return g ? glTrail(g, z) : wanderX(z);
}
export function trailDX(z) {
  const m = mountainAt(z);
  if (m) return mtnTrailDX(m, z);
  const p = pumpAt(z);
  if (p) {
    pumpTrail(p, z);
    return _mdx;
  }
  const g = greatLakeAt(z);
  if (!g) return wanderDX(z);
  glTrail(g, z);
  return _gdx;
}
/**
 * The trail parameter `dist` metres further along the trail than s (negative: back).
 * The parameter is world z, and a metre of z can be three or four metres of trail on a
 * switchback: anything that means "so many metres ahead" must come through here.
 */
export function trailAhead(s, dist) {
  const n = Math.max(1, Math.min(8, Math.ceil(Math.abs(dist) / 2.5)));
  for (let i = 0; i < n; i++) {
    const dx = trailDX(s);
    s += dist / n / Math.sqrt(1 + dx * dx);
  }
  return s;
}
/** Metres of trail from parameter a to parameter b (negative if b is behind a). */
export function trailLength(a, b) {
  const n = Math.max(1, Math.min(48, Math.ceil(Math.abs(b - a) / 3)));
  const h = (b - a) / n;
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const dx = trailDX(a + (i + 0.5) * h);
    sum += Math.sqrt(1 + dx * dx);
  }
  return sum * h;
}
/**
 * True if the trail between parameters a and b (a < b) is all ordinary wander, whose bends are
 * never tighter than 15 m: no mountain's switchbacks anywhere in it. Lets the riders' bend
 * search (physics.js trailSpeed) skip the work on almost all of the trail.
 */
export function wanderOnly(a, b) {
  for (let k = Math.round((a - MTN_HALF) / PLACE_PERIOD); k * PLACE_PERIOD - MTN_HALF <= b; k++) {
    if (isMountainSlot(k) && k * PLACE_PERIOD + MTN_HALF > a) return false;
  }
  // (nor a Sidewinder's: a and b are tens of metres apart, so the ends will do)
  const na = swOfSlot(Math.round(a / PLACE_PERIOD));
  const nb = swOfSlot(Math.round(b / PLACE_PERIOD));
  return !(na >= 0 && inSidewinder(na, a)) && !(nb >= 0 && inSidewinder(nb, b));
}
/** Curvature of the trail's centre line at parameter s (1/m: one over the radius of the bend). */
export function trailCurvature(s) {
  const dx = trailDX(s);
  const ddx = (trailDX(s + 0.1) - trailDX(s - 0.1)) / 0.2;
  return Math.abs(ddx) / Math.pow(1 + dx * dx, 1.5);
}
/** Heading (radians, 0 = +z, positive toward +x) of the trail at parameter z. */
export function trailHeading(z) {
  return Math.atan(trailDX(z));
}

/**
 * Closest point on the trail to (x, z). Writes s (the trail parameter = z of the
 * closest centreline point) and d (signed lateral distance, + to the +x side).
 */
export function nearestTrail(x, z, out) {
  const m = mountainAt(z);
  if (m) return nearestOnMountain(m, x, z, out);
  let s = z;
  const dx0 = x - trailX(z);
  if (Math.abs(dx0) > 130) {
    out.s = z;
    out.d = dx0 * 0.6;
    return out;
  }
  for (let i = 0; i < 3; i++) {
    const f = trailX(s);
    const fp = trailDX(s);
    s -= (s - z + fp * (f - x)) / (1 + fp * fp);
  }
  const ex = x - trailX(s);
  const ez = z - s;
  const dist = Math.sqrt(ex * ex + ez * ez);
  out.s = s;
  out.d = ex >= 0 ? dist : -dist;
  return out;
}

const _cand = [0, 0, 0, 0, 0];
/**
 * nearestTrail among switchbacks. Starting from the point on the trail at the same z, as the
 * plain version does, lands on whichever leg that happens to be. Here the legs passing above
 * and below the point are found directly (where the zigzag crosses the point's x, or the
 * hairpin if it never does) and each is refined; the nearer wins.
 */
function nearestOnMountain(m, x, z, out) {
  const g = m.g;
  const MTN_W = g.W;
  const lo = m.s0 - g.half;
  const hi = m.s0 + g.half;
  let n = 0;
  const amp = g.A * ease(g.zig[0], g.zig[1], Math.abs(z - m.s0));
  if (amp > g.A * 0.6) {
    const phi = MTN_W * (z - m.s0);
    const a = Math.acos(Math.max(-1, Math.min(1, ((x - mtnLine(m, z)) * m.side) / amp)));
    const turn = Math.round(phi / (2 * Math.PI)) * 2 * Math.PI;
    // the crossings either side of phi: +-a in this turn, and the nearer one of each neighbour
    _cand[0] = m.s0 + (turn - a) / MTN_W;
    _cand[1] = m.s0 + (turn + a) / MTN_W;
    _cand[2] = m.s0 + (phi < turn ? turn - 2 * Math.PI + a : turn + 2 * Math.PI - a) / MTN_W;
    _cand[3] = z; // (the crossings are only exact for the whole zigzag about a straight line)
    n = Math.abs(z - m.s0) <= g.whole - 30 ? 3 : 4;
  } else {
    // at the foot, where the zigzag is dying away: look along the trail either side
    const reach = Math.min(Math.abs(x - mtnTrailX(m, z)), 80);
    _cand[0] = z;
    _cand[1] = z - reach * 0.35;
    _cand[2] = z + reach * 0.35;
    _cand[3] = z - reach * 0.8;
    _cand[4] = z + reach * 0.8;
    n = 5;
  }
  let best = Infinity;
  let bs = z;
  for (let i = 0; i < n; i++) {
    let s = _cand[i];
    for (let j = 0; j < 5; j++) {
      // (beyond the zone the trail is the wander again: a nearest point can lie just outside)
      const f = s > lo && s < hi ? mtnTrail(m, s) : wanderX(s);
      if (s <= lo || s >= hi) _mdx = wanderDX(s);
      const step = (s - z + _mdx * (f - x)) / (1 + _mdx * _mdx);
      s -= step;
      // close enough, or so far off that nobody needs it exactly (this runs for every terrain vertex)
      if (Math.abs(step) < 0.02 || (j > 0 && (f - x) * (f - x) + (s - z) * (s - z) > 1600)) break;
    }
    const ex = x - (s > lo && s < hi ? mtnTrail(m, s) : wanderX(s));
    const d2 = ex * ex + (z - s) * (z - s);
    if (d2 < best) {
      best = d2;
      bs = s;
    }
  }
  out.s = bs;
  out.d = x - trailX(bs) >= 0 ? Math.sqrt(best) : -Math.sqrt(best);
  return out;
}

// --- Places -----------------------------------------------------------------------
// Somewhere to arrive at, every PLACE_PERIOD metres of trail, in a fixed rotation: a
// meadow to ride out into, a lake the trail skirts, ... Each is a small record of numbers;
// the height field, the vegetation fields, the water mesh and the physics all read the
// same record, so they agree (see "One world function" in CLAUDE.md).
export const PLACE_PERIOD = 520; // must exceed twice the reach of the largest place (lake half length + WATER_REACH)
const PLACE_ORDER = ['meadow', 'mountain', 'stream', 'lake', 'cabin', 'river'];
const places = new Map();
const win = (s, s0, half, ramp) => 1 - smoothstep(half, half + ramp, Math.abs(s - s0));

function makePlace(k) {
  if (k < 1) return null; // nothing before the first slot: the start is plain forest
  const sw = swOfSlot(k);
  if (sw >= 0) {
    // A Sidewinder: one record for both its slots (trailPlaces lists it once, under the first).
    const m = sidewinder(sw);
    if (k !== m.k) return placeAt(m.k);
    const top = m.s0 - SW_CORE;
    return { k, type: 'sidewinder', s0: m.s0, side: m.side, half: SW_HALF, xc: m.xc, seed: 0, head: m.s0 - SW_HALF + 20, top, bottom: m.s0 + SW_CORE, level: m.foot + swBefore(sw), drop: SW_DROP, length: m.length, fall: m.fall, hairpins: swHairpins(m) };
  }
  const rng = makeRng(hash2i(k, 4517, SEED));
  const type = isGreatLakeSlot(k) ? 'greatlake' : PLACE_ORDER[(k - 1) % PLACE_ORDER.length]; // (a great lake takes a meadow's slot)
  const jitter = (rng() - 0.5) * 60;
  const s0 = k * PLACE_PERIOD + (type === 'mountain' || type === 'greatlake' ? 0 : jitter); // a mountain fills its slot: no room to shift
  const p = { k, type, s0, side: rng() < 0.5 ? -1 : 1, level: smoothBase(s0), seed: rng() * 100 };
  if (type === 'mountain') {
    const m = mountain(k);
    p.side = m.side;
    p.half = MTN_HALF;
    p.top = m.top; // metres climbed
    p.level = m.foot + m.top; // the crest (the tread's height along it)
    p.xc = m.xc;
    // the lookout: the hairpin at the end of the crest, and which way is out over the edge
    p.lx = m.lx;
    p.lz = m.lz;
  } else if (type === 'greatlake') {
    // A large lake across the route, which the trail rides round the end of (see greatLake above).
    const g = greatLake(k);
    p.side = g.side; // the side the trail swings out to; the lake runs off to the other
    p.half = 150;
    p.xc = g.xc; // the lake is laid out about (xc, s0): u = side * (x - xc) across the route, v = z - s0 along it
    p.bulge = g.bulge; // how far out the apex of the arc stands
    p.len = g.len; // the far end of the lake is this far the other way
    p.level = (smoothBase(s0 - 250) + smoothBase(s0 + 250)) / 2; // (midway between the land at the two ends of the zone, so neither ramp is steep)
    p.flat = [120, 128];
    p.water = p.level - 0.8;
    p.depth = 2.4;
    p.island = { x: g.xc + g.side * g.iu, z: s0 + g.iv, r: g.ir };
    // the beach: where the arc's apex comes nearest the water
    p.beach = { x: trailX(s0) - g.side * GL_GAP, z: s0, r: 16 };
    // a cabin by the far shore, on the outside of the trail and facing the water across it
    const cs = trailAhead(s0, 92);
    const dx = trailDX(cs);
    const inv = 1 / Math.sqrt(1 + dx * dx);
    const off = g.side * (13 + rng() * 2);
    p.cabin = { k, s0: cs, level: p.level, w: 6.2, d: 4.6, cx: trailX(cs) + inv * off, cz: cs - dx * inv * off, yaw: Math.atan2(-g.side * inv, g.side * dx * inv) };
    // ... with a fire ring out in front of it, between the porch and the trail
    p.fire = { x: p.cabin.cx + Math.sin(p.cabin.yaw) * 7.4, z: p.cabin.cz + Math.cos(p.cabin.yaw) * 7.4 };
    // a dock on the way in: its foot on the bank, and the way it runs out over the water (square to the trail)
    const ds = trailAhead(s0, -58);
    const ddx = trailDX(ds);
    const dinv = 1 / Math.sqrt(1 + ddx * ddx);
    const ux = -g.side * dinv;
    const uz = g.side * ddx * dinv;
    let d = 3;
    while (d < 20 && glWater(g, trailX(ds) + ux * d, ds + uz * d) > 1.5) d += 0.25;
    p.dock = { s: ds, x: trailX(ds) + ux * d, z: ds + uz * d, ux, uz };
    // (lakeplan.js lays out the rest: the boats, the birds, the benches)
  } else if (type === 'meadow') {
    p.half = 85 + rng() * 35; // along the trail
    p.radius = 55 + rng() * 30; // either side of it
  } else if (type === 'lake') {
    p.half = 75 + rng() * 25;
    p.width = 32 + rng() * 12; // at its widest
    p.gap = 5.5; // trail centre to the water's edge
    p.flat = [p.half, 70]; // the trail runs level along the shore: [half length, ramp]
    p.water = p.level - 0.8; // water surface
    p.depth = 1.6;
  } else if (type === 'stream' || type === 'river') {
    // Running water crosses the trail, which goes over on a bridge. Its course is a wavy
    // line in world space, z = s0 + amp * sin((x - x0) / wave): it crosses at (x0, s0).
    const river = type === 'river';
    p.x0 = trailX(s0);
    p.w = river ? 4.5 + rng() * 2 : 0.9 + rng() * 0.5; // half width
    p.amp = river ? 9 + rng() * 6 : 3 + rng() * 3;
    p.wave = river ? 65 + rng() * 25 : 24 + rng() * 10;
    p.flat = [river ? 16 : 9, 45];
    p.half = p.flat[0];
    p.water = p.level - (river ? 1.3 : FORD_LOW); // at the crossing; further off it follows the lie of the land (a stream is forded: slowplan.js fordOf)
    p.depth = river ? 1.4 : 0.45;
  } else if (type === 'cabin') {
    // A log cabin in a clearing, set back from the trail and facing it, on a levelled pad.
    const dx = trailDX(s0);
    const inv = 1 / Math.sqrt(1 + dx * dx);
    const off = p.side * (12 + rng() * 3);
    p.cx = trailX(s0) + inv * off;
    p.cz = s0 - dx * inv * off;
    p.yaw = Math.atan2(-p.side * inv, p.side * dx * inv); // its front (+z of the cabin) looks at the trail
    p.w = 6.2; // along the front
    p.d = 4.6; // front to back
    p.flat = [14, 40];
    p.half = 14;
  }
  return p;
}
/** The place in slot k (see PLACE_PERIOD), or null. Read-only. */
export function placeAt(k) {
  let p = places.get(k);
  if (p === undefined) {
    p = makePlace(k);
    places.set(k, p);
    if (places.size > 64) places.delete(places.keys().next().value);
  }
  return p;
}
/** The place whose slot covers trail parameter s (or world z: near the trail they agree to a few metres). */
const placeNear = (s) => placeAt(Math.round(s / PLACE_PERIOD));
/** Every place with its centre in [s0, s1). */
export function trailPlaces(s0, s1, out = []) {
  for (let k = Math.ceil(s0 / PLACE_PERIOD - 0.5); ; k++) {
    const p = placeAt(k);
    if (p && p.s0 >= s1) break;
    if (k * PLACE_PERIOD - 40 >= s1) break;
    if (p && p.s0 >= s0 && (p.type !== 'sidewinder' || p.k === k)) out.push(p);
  }
  return out;
}
/**
 * 1 on ordinary trail, 0 where the tread has been levelled for a place (beside water):
 * no rollers, kickers, drops, rocks or roots there. A meadow keeps them all.
 */
function ordinary(s) {
  // (a brush run has the tread to itself as well: smooth sailing, brushplan.js. Taken as the least of
  // the two, so where its ease overlaps another's nothing jumps)
  // (and so does a boulder garden or a trail split, slowplan.js)
  return Math.min(ordinaryOwn(s), 1 - brushHold(s), 1 - slowHold(s));
}
function ordinaryOwn(s) {
  const pz = pumpAt(s); // a pump track has its own rollers, and nothing to trip over
  if (pz) return 0;
  const k = Math.round((s - PUMP_OFF - PUMP_LEN / 2) / PLACE_PERIOD);
  if (isMountainSlot(k)) {
    const a = k * PLACE_PERIOD + PUMP_OFF;
    if (s > a - 14 && s < a + PUMP_LEN + 14) {
      const z = pumpZone(k);
      if (z && s < z.b + 14) return smoothstep(2, 14, s <= z.a ? z.a - s : s - z.b);
    }
  }
  const steep = Math.max(steepZone(s), longZone(s), rutZone(s));
  if (steep > 0) return 1 - steep; // a steep drop, a long steep or a rut section has the tread to itself (see "Steep drops", "Long steeps", "Rut sections")
  const p = placeNear(s);
  if (p && p.type === 'mountain') return 1 - win(s, p.s0, MTN_CORE + 10, 30); // a climb is feature enough
  if (p && p.type === 'sidewinder') return 1 - win(s, p.s0, SW_HALF - 30, 30); // and so is a descent
  return p && p.flat ? 1 - win(s, p.s0, p.flat[0] + 10, 30) : 1;
}

/**
 * Offset of (x, z) from the trail, measured at the same z and scaled to metres across the
 * trail. Unlike nearestTrail it is single-valued and continuous everywhere (the nearest
 * point jumps on the inside of a bend), so shapes tens of metres wide are built on it.
 */
function offTrail(x, z) {
  const dx = trailDX(z);
  return (x - trailX(z)) / Math.sqrt(1 + dx * dx);
}
const WATER_REACH = 90; // how far from a shore the ground is still shaped by the water
const BERM = 0.06; // the grade at which land starts to fall away from a shore
/**
 * Water. Returns the signed distance to the nearest shoreline in metres (negative in the
 * water, Infinity when there is none about); if `out` is given also writes out.level (the
 * water surface) and out.depth (the deepest the bed goes).
 */
export function waterAt(x, z, out) {
  const p = placeNear(z);
  if (out) out.shelf = out.isle = out.great = out.ford = 0;
  if (!p || p.water === undefined) return Infinity;
  if (p.type === 'greatlake') {
    const sd = glWater(greatLake(p.k), x, z);
    if (out) out.great = 1;
    if (out && sd < WATER_REACH) {
      out.level = p.water;
      out.depth = p.depth;
      // (what groundHeight shapes differently here: a beach shelves gently, the island is a mound)
      out.shelf = 1 - smoothstep(p.beach.r, p.beach.r + 14, Math.hypot(x - p.beach.x, z - p.beach.z));
      out.isle = sd > 0 && Math.hypot(x - p.island.x, z - p.island.z) < p.island.r * 1.4 ? 1 : 0;
    }
    return sd;
  }
  if (p.type === 'lake') {
    if (Math.abs(z - p.s0) > p.half + WATER_REACH) return Infinity;
    if (out) {
      out.level = p.water;
      out.depth = p.depth;
    }
    const a = (z - p.s0) / p.half;
    const dd = offTrail(x, z) * p.side;
    // beyond either end: the distance to the tip of the lens
    if (a <= -1 || a >= 1) return Math.hypot(Math.abs(z - p.s0) - p.half, dd - p.gap);
    // a lens along the trail: the near shore keeps `gap` from the tread, the far shore bulges out
    const far = p.gap + p.width * Math.sqrt(1 - a * a) * (0.8 + 0.2 * nC(z / 31, p.seed));
    return Math.max(p.gap - dd, dd - far);
  }
  // stream or river
  const zc = p.s0 + p.amp * Math.sin((x - p.x0) / p.wave);
  let sd = Math.abs(z - zc) - p.w;
  if (p.type === 'stream' && sd < WATER_REACH + 30) {
    // a ford (slowplan.js): where the trail crosses, the stream spreads out into a shallow riffle along it
    const f = fordOf(p);
    const off = Math.abs(offTrail(x, z));
    const k = 1 - smoothstep(FORD_WIDE[0] + 1, FORD_WIDE[1] + 8, off);
    if (k > 0) {
      const dx = trailDX(z);
      const riffle = Math.abs(z - zc) * Math.sqrt(1 + dx * dx) - f.half; // (in metres of trail)
      sd += (Math.min(sd, riffle) - sd) * k;
    }
    if (out) out.ford = 1 - smoothstep(FORD_WIDE[0], FORD_WIDE[1], off);
  }
  if (sd > WATER_REACH) return Infinity;
  if (out) {
    // level where the trail crosses, then following the big shapes of the land so the
    // water is never left in a trench or up on a dyke a long way from the trail
    const far = smoothstep(30, 110, Math.abs(x - p.x0));
    out.level = p.water + (far > 0 ? (bigHills(x, zc) - bigHills(p.x0, p.s0)) * far : 0);
    out.depth = p.depth;
  }
  return sd;
}

/** Distance from (x, z) to the middle of the cabin of the place here, or Infinity. */
export function cabinDistance(x, z) {
  const p = placeNear(z);
  if (p && p.cabin) return Math.min(Math.hypot(x - p.cabin.cx, z - p.cabin.cz), Math.hypot(x - p.fire.x, z - p.fire.z) + 2.6); // (a great lake's cabin, and the fire ring in its yard)
  return p && p.type === 'cabin' ? Math.hypot(x - p.cx, z - p.cz) : Infinity;
}
/** Each cabin whose place lies in [s0, s1): the place record (cx, cz, yaw, w, d, level). */
export function trailCabins(s0, s1, out = []) {
  for (const p of trailPlaces(s0, s1)) if (p.type === 'cabin') out.push(p);
  return out;
}

// A bridge carries the tread over running water: the span is wherever the water has cut
// the ground away from under the trail. The deck is the tread's own height.
export const BRIDGE_HALF_WIDTH = 1.25;
const BRIDGE_RAMP = 1;
function bridgeOf(p) {
  if (p.bridge === undefined) {
    p.bridge = null;
    if (p.type === 'river') { // (a stream is forded: slowplan.js)
      let a = Infinity;
      let b = -Infinity;
      // the water crosses at an angle, so look across the whole width of the deck
      for (let s = p.s0 - 60; s <= p.s0 + 60; s += 0.25) {
        const dx = trailDX(s);
        const inv = 1 / Math.sqrt(1 + dx * dx);
        for (let d = -BRIDGE_HALF_WIDTH; d <= BRIDGE_HALF_WIDTH; d += BRIDGE_HALF_WIDTH / 2) {
          if (groundHeight(trailX(s) + inv * d, s - dx * inv * d) < trailHeight(s) - 0.2) {
            a = Math.min(a, s);
            b = Math.max(b, s);
          }
        }
      }
      if (b > a) p.bridge = { place: p, sA: a - 0.5, sB: b + 0.5 };
    }
  }
  return p.bridge;
}
/** Each bridge whose place lies in [s0, s1): { place, sA, sB } (trail parameters of its two ends). */
export function trailBridges(s0, s1, out = []) {
  for (const p of trailPlaces(s0, s1)) if (bridgeOf(p)) out.push(p.bridge);
  return out;
}
const _snt = { s: 0, d: 0 };
const _srf = { h: 0, s: 0, d: 0, t: 0, q: 0, b: 0, r: 0, g: 0, rh: 0, ra: 0, deck: null, under: 0 }; // surfaceHeight's own (_snt is written by sign placement, which groundHeight can set off the first time it reaches a landmark)
/**
 * What a wheel rides on: the ground, a bridge deck where there is one, or a skills feature's
 * timber on the tread. Same contract as groundHeight (out.h, out.d, out.s), and out.deck:
 * the skills feature under this spot, or null, and out.under: the surface there without it. Meshes
 * use groundHeight; only things that travel on the surface use this.
 */
export function surfaceHeight(x, z, out) {
  const o = out || _srf;
  o.deck = null;
  o.r = o.g = 0; // (no ruts unless rutAt finds them)
  const h0 = groundHeight(x, z, o);
  // ruts (a long steep's, a rut section's) are in the riding surface, not the ground: far too narrow for the terrain mesh (see "Long steeps")
  const h = h0 + rutAt(o.s, o.d, out);
  if (out) out.h = h;
  // a skills feature on the tread (skillplan.js): timber laid over the ground, never at a bridge or a long steep
  o.under = h; // (what is under the timber, if this is on it: a board beside one measures its bank on this)
  const sk = skillSurface(x, z, h, o);
  if (o.deck) return sk;
  const p = placeNear(z);
  if (p && p.flat && p.type !== 'lake' && Math.abs(o.d) < BRIDGE_HALF_WIDTH) {
    const br = bridgeOf(p);
    if (br && o.s > br.sA - BRIDGE_RAMP && o.s < br.sB + BRIDGE_RAMP) {
      // The deck keeps the tread's slight dish and eases into the ground over the last
      // BRIDGE_RAMP metres at each end: the surface must never step along the trail (the
      // board treats a step up as a launch).
      const deck = trailHeight(o.s) - TREAD_DISH * (1 - smoothstep(0.0, TRAIL_HALF_WIDTH, Math.abs(o.d)));
      if (deck > h) {
        const on = smoothstep(0, BRIDGE_RAMP, Math.min(o.s - (br.sA - BRIDGE_RAMP), br.sB + BRIDGE_RAMP - o.s));
        const y = h + (deck - h) * on;
        if (out) out.h = y;
        return y;
      }
    }
  }
  return h;
}

/** True while a wheel at (x, z) is on a bridge deck proper (the ramps at either end are the ground's: no planks there). */
export function onDeck(x, z) {
  const sk = skillDeckAt(x, z);
  if (sk) return sk.kind !== 'log'; // a skills feature's planks sound the same (a log does not)
  const p = placeNear(z);
  if (!p || !p.flat || p.type === 'lake') return false;
  const br = bridgeOf(p);
  if (!br) return false;
  const o = _snt;
  groundHeight(x, z, o);
  return Math.abs(o.d) < BRIDGE_HALF_WIDTH && o.s > br.sA && o.s < br.sB;
}

// --- Steep drops ----------------------------------------------------------------------
// The owner: "there should be some spots where the other riders come to a stop at and
// contemplate going forward because the drop is so steep. Always a fun time." A steep drop is a
// chute / roll-in on the ordinary trail: the tread climbs gently for 40 m, runs level to a lip,
// falls about 2 m down a face of about 30 degrees in 6 m of trail, and eases out through a
// transition into a hollow it then climbs gently out of. It is part of the trail profile
// (rawProfile adds steepProfile), so the ground, the physics and everything placed on it agree,
// and it is a smooth curve, never a step: at walking pace the wheel stays on the ground all the
// way down, at speed the lip throws a jump that comes down on the transition.
//   * one candidate per PLACE_PERIOD slot at a seeded spot, by arithmetic on the place records
//     alone (the picker must never sample the ground: groundHeight reads the profile it shapes);
//   * never before STEEP_START, inside a mountain's zone, where the tread is levelled for water,
//     a bridge or a cabin, beside a landmark's half slot, in a meadow's middle (its barn), nor
//     where the trail is bending (the face runs straight down the fall line);
//   * within its footprint (steepZone) there are no rollers, kickers, ledges, rocks or roots.
// The same record is read by groundcover.js (the log on the lip), signs.js (the STEEP DROP
// sign), physics.js (steepSpeed: followers brake for it) and buddy.js (friends stop to think).
export const STEEP_START = 300; // no lip before this (the tutorial signs end at about 130 m)
const STEEP_CLIMB = 34; // m of trail of gentle climb before the level run-up
const STEEP_LEVEL = 4; // m of level tread before the lip: somewhere to stand and look down
const STEEP_LIP = 1.2; // m of trail over which the lip rolls over to the full grade
const STEEP_OUT = 5.6; // m of trail of transition at the bottom, the grade easing to nothing
const STEEP_GRADE = 0.6; // the face at its steepest (rise over run: 31 degrees)
const STEEP_CLIMB_OUT = 36; // m of trail to climb back out of the hollow
const STEEP_BEFORE = STEEP_CLIMB + STEEP_LEVEL + 4; // footprint in trail parameter before the lip ...
const STEEP_AFTER = 48; // ... and after it
const STEEP_SPACING = 560; // m of trail parameter between one lip and the next, at the least
const STEEP_KEEP = 1;// share of the slots with room for one that have one
const steeps = new Map();

function makeSteep(k) {
  if (k < 0) return null;
  const B = k * PLACE_PERIOD;
  const rng = makeRng(hash2i(k, 6101, SEED));
  const keep = rng() < STEEP_KEEP;
  const at = rng();
  const size = rng();
  const side = rng() < 0.5 ? -1 : 1;
  if (!keep) return null;
  // where a lip may not be: [from, to] in trail parameter
  const no = [[-Infinity, STEEP_START]];
  const prev = steepSlot(k - 1) || steepSlot(k - 2);
  if (prev) no.push([-Infinity, prev.s + STEEP_SPACING]);
  for (const p of [placeAt(k), placeAt(k + 1)]) {
    if (!p) continue;
    // (a meadow keeps its features, but its barn stands near the middle)
    const r = p.type === 'mountain' ? MTN_HALF + 12 : p.type === 'sidewinder' ? SW_HALF + 12 : p.flat ? p.flat[0] + p.flat[1] + 12 : 56;
    no.push([p.s0 - r - STEEP_AFTER, p.s0 + r + STEEP_BEFORE]);
  }
  // the gap after a mountain holds its pump track (rollers, berm turns, the circuit beside the run-in)
  const pump = isMountainSlot(k) ? pumpZone(k) : null;
  if (pump) no.push([pump.a - STEEP_AFTER - 14, pump.b + STEEP_BEFORE + 14]);
  // the landmark of the gap after place k (if that gap has one) stands within 80 m of its middle
  if (GAP_LANDMARK[(((k - 1) % 6) + 6) % 6]) no.push([B + LANDMARK_PERIOD - 70 - STEEP_AFTER * 0.5, B + LANDMARK_PERIOD + 70 + STEEP_BEFORE * 0.5]);
  const free = (s) => no.every(([a, b]) => s < a || s > b);
  const straight = (s) => {
    for (let q = s - 10; q <= s + 14; q += 4) if (Math.abs(trailDX(q)) > 0.9) return false;
    return Math.abs(trailDX(s + 5) - trailDX(s - 3)) < 0.3; // nor on a bend: the fall line is straight
  };
  // ... and the lie of the land (the hills as the tread follows them: smoothBase, which is not the
  // profile) must suit it: all but level up to the lip, and not climbing beyond it, or the hill
  // takes back what the face falls (one on a 15% climb fell 1.1 m, not 2)
  const lies = (s) => {
    const at = smoothBase(s);
    const before = (at - smoothBase(s - 6)) / 6;
    const after = (smoothBase(s + 8) - at) / 8;
    return Math.abs(before) < 0.07 && after < 0.03 && after > -0.09;
  };
  const start = Math.floor(at * PLACE_PERIOD);
  for (let i = 0; i < PLACE_PERIOD; i += 2) {
    const s = B + ((start + i) % PLACE_PERIOD);
    if (!free(s) || !straight(s) || !lies(s)) continue;
    const dx = trailDX(s);
    const w = Math.sqrt(1 + dx * dx); // metres of trail per metre of the parameter, here
    const h = 1.6 + 0.4 * size; // how far the face falls
    const run = h / STEEP_GRADE - STEEP_LIP / 2 - STEEP_OUT / 2; // m of trail at the full grade
    const len = STEEP_LIP + run + STEEP_OUT; // m of trail from the lip to the bottom
    return { k, s, x: trailX(s), z: s, h, len, run, w, up: h * 0.45, grade: STEEP_GRADE, side, end: s + len / w, heading: Math.atan(dx) };
  }
  return null;
}
function steepSlot(k) {
  if (k < 0) return null;
  let d = steeps.get(k);
  if (d === undefined) {
    // (each depends on the one before, for the spacing: fill from the nearest known slot up, not by recursion)
    let k0 = k;
    while (k0 > 0 && !steeps.has(k0 - 1)) k0--;
    for (let i = k0; i <= k; i++) if (!steeps.has(i)) steeps.set(i, (d = makeSteep(i)));
  }
  return d;
}
/** The steep drop whose footprint (climb, face, hollow) covers trail parameter s, or null. */
function steepNear(s) {
  const k = Math.floor(s / PLACE_PERIOD);
  for (let i = k + 1; i >= k - 1; i--) {
    const d = steepSlot(i);
    if (d && s > d.s - STEEP_BEFORE - 12 && s < d.s + STEEP_AFTER + 12) return d;
  }
  return null;
}
/** 1 inside a steep drop's footprint, 0 away from it, eased over the last 12 m at each end. */
function steepZone(s) {
  const d = steepNear(s);
  return d ? 1 - smoothstep(0, 12, Math.max(d.s - STEEP_BEFORE - s, s - d.s - STEEP_AFTER)) : 0;
}
/** What a steep drop adds to the tread's height at trail parameter s (0 away from one). */
function steepProfile(s) {
  const d = steepNear(s);
  if (!d) return 0;
  const t = (s - d.s) * d.w; // metres of trail from the lip (the trail is all but straight here)
  if (t <= 0) return d.up * smoothstep(-STEEP_LEVEL - STEEP_CLIMB, -STEEP_LEVEL, t);
  // the face: the grade rolls on over the lip, holds, and eases off through the transition
  let fall;
  const a = STEEP_LIP;
  const b = a + d.run;
  if (t < a) fall = (t * t) / (2 * a);
  else if (t < b) fall = a / 2 + (t - a);
  else if (t < d.len) fall = a / 2 + d.run + (t - b) - ((t - b) * (t - b)) / (2 * STEEP_OUT);
  else fall = a / 2 + d.run + STEEP_OUT / 2;
  return d.up - d.grade * fall + (d.h - d.up) * smoothstep(d.len + 2, d.len + 2 + STEEP_CLIMB_OUT, t);
}
/**
 * Each steep drop whose lip lies in [s0, s1): { s (the lip), x, z, h (m the face falls), len (m
 * of trail from the lip to the bottom), end (trail parameter of the bottom), grade (the face at
 * its steepest), w (metres of trail per metre of s there), side (+1: its sign stands on the +x
 * side), heading }. Read-only objects, in order.
 */
export function trailSteepDrops(s0, s1, out = []) {
  for (let k = Math.max(0, Math.floor(s0 / PLACE_PERIOD)); k * PLACE_PERIOD < s1; k++) {
    const d = steepSlot(k);
    if (d && d.s >= s0 && d.s < s1) out.push(d);
  }
  return out;
}
/** The (short) steep drop a rider at trail parameter s is coming to or is on (lip within `ahead` m of s, bottom not yet behind), or null. */
function shortAhead(s, ahead) {
  const k = Math.floor(s / PLACE_PERIOD);
  for (let i = k; i <= k + 1; i++) {
    const d = steepSlot(i);
    if (d && s < d.end + 3 && d.s - s < ahead) return d;
  }
  return null;
}
/**
 * The steep drop a rider at trail parameter s is coming to or is on (lip within `ahead` m of s,
 * bottom not yet behind), or null: a short one (trailSteepDrops) or a long steep
 * (trailLongSteeps, `kind: 'long'`), which share the fields everybody who brakes or stops for
 * one reads (s, end, len, w, side, heading). Their footprints keep LONG_CLEAR apart, so at
 * most one is ever ahead.
 */
export function steepAhead(s, ahead = 90) {
  return shortAhead(s, ahead) || longAhead(s, ahead);
}

/**
 * The STEEP DROP sign of a drop: the same record as a warning sign (signSpot), `kind: 'steep'`,
 * standing STEEP_SIGN_LEAD metres of trail before the lip, 1.8 m off the centre line. Not in
 * trailSigns (those warn of bends, and the tests hold them to the geometry); signCollide and
 * signDistance include it.
 */
export const STEEP_SIGN_LEAD = 26;
function steepSign(d) {
  if (d.sign === undefined) {
    d.sign = null;
    for (const side of [d.side, -d.side]) {
      for (const slide of [0, -3, 3, -6, 6]) {
        const g = signSpot({ s0: d.s, dir: null, severity: 'steep' }, STEEP_SIGN_LEAD + slide, side * SIGN_OFFSET);
        if (!g) continue;
        g.kind = 'steep';
        g.drop = d;
        d.sign = g;
        return g;
      }
    }
  }
  return d.sign;
}
/** The STEEP DROP signs standing at trail parameters in [s0, s1), in order. */
export function trailSteepSigns(s0, s1, out = []) {
  for (const d of trailSteepDrops(s0, s1 + STEEP_SIGN_LEAD + 12)) {
    const g = steepSign(d);
    if (g && g.s >= s0 && g.s < s1) out.push(g);
  }
  return out;
}
/** The STEEP DROP sign standing within a few metres of world z, or null (for signDistance / signCollide). */
function steepSignNear(z) {
  const d = shortAhead(z - 3, STEEP_SIGN_LEAD + 16);
  const g = d ? steepSign(d) : null;
  return g && Math.abs(g.z - z) < 8 ? g : trailheadNear(z);
}
// The trailhead sign of a Sidewinder ("SIERRA SIDEWINDER"): one post, 25 m of trail past the
// place's `head`, on the level run-in. Drawn by signs.js (kind 'trailhead'), a post like any other.
export const TRAILHEAD_LEAD = 25;
function trailheadSign(p) {
  if (p.sign === undefined) {
    p.sign = null;
    for (const side of [-1, 1]) {
      // (heading +z, -x is on the rider's right: the sign stands there if it can)
      for (const slide of [0, 3, -3, 6, -6]) {
        const g = signSpot({ s0: trailAhead(p.head, TRAILHEAD_LEAD), dir: null, severity: 'trailhead' }, slide, side * SIGN_OFFSET);
        if (!g) continue;
        g.kind = 'trailhead';
        g.place = p;
        return (p.sign = g);
      }
    }
  }
  return p.sign;
}
/** The trailhead signs standing at trail parameters in [s0, s1), in order. */
export function trailheadSigns(s0, s1, out = []) {
  for (const p of trailPlaces(s0 - 2 * PLACE_PERIOD, s1 + 2 * PLACE_PERIOD)) {
    const g = p.type === 'sidewinder' ? trailheadSign(p) : null;
    if (g && g.s >= s0 && g.s < s1) out.push(g);
  }
  return out;
}
function trailheadNear(z) {
  const p = placeNear(z);
  const g = p && p.type === 'sidewinder' ? trailheadSign(p) : null;
  return g && Math.abs(g.z - z) < 8 ? g : null;
}

// --- Long steeps -------------------------------------------------------------------------
// The owner: "The steeps you have are ok, but i was thinking of much longer steeps. Like 25 meter
// long steeps with ruts. Leave the ones you have though. That first one is a good intro one."
// A long steep (a chute) is a second, rarer kind beside the short steep drops, which are
// untouched (they never read this). In metres of trail from the lip (`t`, through an arc-length
// table: the footprint is 110 to 170 m of trail and not quite straight). Rebuilt on the owner's
// "The long steep is not steep at all. It needs to be really steep and long.":
//   * a climb of `cin` m (LONG_CLIMB..LONG_CLIMB_MAX, as long as what it climbs needs at LONG_RAMP) to a
//     level run-up of LONG_LEVEL m (where friends stand),
//   * a lip that rolls over on a LONG_LIP_R radius, a face held at `grade` (0.33 to 0.44: 18 to 24 degrees)
//     for most of `len` (36 to 52 m, falling 11 to 17 m), a transition of LONG_OUT m at the bottom,
//   * LONG_FLAT m of level run-out and a climb of `cout` m back up to the land.
// The tread is not the land with a shape added (15 m added to rolling hills would be a causeway
// and a trench): inside the footprint it IS the design, an absolute height, blended into the
// land over the two climbs; the hillside either side follows it (longCut: a gully, not a trench).
// It may not sit on land climbing hard across the face (LONG_LAND), the cut and fill are held to
// LONG_CUT and LONG_FILL by easing the grade, and of the sites in a slot the one that falls furthest wins.
//   * Ruts (rutAt): two or three worn grooves along the fall line, 0.28 to 0.38 m wide, 0.10 to
//     0.18 m deep, 0.6 to 0.8 m apart, wandering a little, deepest and steadiest on the face and
//     fading out over the top of the face and down the run-out. They are far too narrow for the
//     terrain mesh (0.5 m vertices), so like a bridge deck they are in surfaceHeight (what a wheel
//     rides on), not groundHeight: the grooves' floors lie at the tread, the ridges between them
//     and the spoil either side stand proud of it, and world/ruts.js draws that surface as a
//     fine strip laid over the ground (which stays whole underneath).
//   * Sited like a short one, by arithmetic on the place records and smoothBase alone (never the
//     ground, never a landmark): one candidate per slot, never before LONG_START, at least
//     LONG_SPACING after the last one, its footprint LONG_CLEAR from any steep drop's, never in a
//     mountain's or great lake's zone, a pump track, where the tread is levelled for water, a
//     bridge or a cabin, beside a landmark's half slot or a meadow's middle, nor on a bend.
//   * Within the footprint (longZone) no rollers, kickers, ledges, rocks, roots or berms.
export const LONG_START = 1000; // no lip before this (the first short one, at 353, is the intro)
const LONG_LEVEL = 8; // m of level run-up before the lip: friends stand 2.6 and 6.2 m back
const LONG_LIP_R = 11; // m: the radius the lip rolls over on (its length is grade * this): no air below about 10.7 m/s
const LONG_OUT = 10; // m of trail of transition at the bottom (a 25 m radius at 0.4)
const LONG_FLAT = 12; // m of level run-out
// The two climbs, up to the run-up and back up out of the bottom, are as long as what they climb needs:
// straight at LONG_RAMP between eases over LONG_EASE of their length at each end (ramp), LONG_CLIMB m at the least and LONG_CLIMB_MAX at the most.
const LONG_RAMP = 0.18;
const LONG_EASE = 0.3;
const LONG_CLIMB = 26;
const LONG_CLIMB_MAX = 90;
const LONG_SPACING = 800; // m of trail parameter between one lip and the next, at the least
export const LONG_CLEAR = 40; // m of ordinary trail between a long steep's footprint and a short steep drop's, at the least
const LONG_KEEP = 1; // share of the slots with room for one that have one (room is rare: the short ones take most of it)
const LONG_LAND = [-0.08, 0.22]; // how much the land itself may fall per metre of trail across the face (a little climb is allowed)
const LONG_CUT = 12; // m: the deepest the bottom may lie under the land ...
const LONG_FILL = 7; // ... and the highest the run-up may stand over it
const LONG_GRADE_MIN = 0.33; // the face is never gentler than this (eased from the seeded grade where the land will not take it)
const LONG_EASY = 0.24; // the steepest grade anywhere in the footprint but the face (over 1 m of trail, the land under it included)
const LONG_TRY = 14; // sites tried in a slot, those where the land itself falls most first ...
const LONG_GOOD = 14; // ... until one falls this far (m)
const longs = new Map();

function makeLong(k) {
  if (k < 0) return null;
  const B = k * PLACE_PERIOD;
  const rng = makeRng(hash2i(k, 7331, SEED));
  const keep = rng() < LONG_KEEP;
  const at = rng();
  const len = 42 + 10 * rng();
  const grade = 0.37 + 0.07 * rng();
  const side = rng() < 0.5 ? -1 : 1;
  const ruts = [];
  const three = rng() < 0.45;
  const centres = three ? [-0.62, 0, 0.62] : [-0.38, 0.38];
  // the ruts wander together (the line the wheels took), each a little on its own as well
  const sway = { amp: 0.05 + 0.05 * rng(), lam: 11 + 8 * rng(), ph: rng() * Math.PI * 2 };
  for (const c of centres) {
    ruts.push({
      c: c + (rng() - 0.5) * 0.05, // where across the tread (m, + toward +x)
      hw: 0.14 + 0.05 * rng(), // half its width
      dep: (three && c === 0 ? 0.13 : 0.1) + 0.05 * rng(), // how deep on the face
      amp: 0.01 + 0.015 * rng(), // how far it wanders by itself ...
      lam: 6 + 6 * rng(), // ... over how many metres of trail
      ph: rng() * Math.PI * 2,
      amp2: 0.02 + 0.02 * rng(), // (and a shorter wobble, off the face)
      lam2: 3.5 + 2.5 * rng(),
      ph2: rng() * Math.PI * 2,
    });
  }
  ruts.sway = sway;
  if (!keep || B + PLACE_PERIOD <= LONG_START) return null;
  // Where the footprint may not reach, in trail parameter: [from, to, core]. A `core` one only keeps
  // the run-up, the face and the run-out with half of each climb out of it. (a metre of trail is never
  // more than a metre of s, so footprints in metres of trail laid on s are never too short)
  const no = [];
  for (const p of [placeAt(k - 1), placeAt(k), placeAt(k + 1)]) {
    if (!p) continue;
    // a mountain's or a great lake's zone, the tread levelled beside water or at a cabin, a meadow's barn
    // (and the reach of any place that states a half length)
    const r = Math.max(56, p.type === 'mountain' ? MTN_HALF + 12 : 0, p.flat ? p.flat[0] + p.flat[1] + 12 : 0, p.half ? p.half + 12 : 0);
    no.push([p.s0 - r, p.s0 + r, false]);
  }
  for (const j of [k - 1, k]) {
    // a pump track (the gap after a mountain)
    const pump = isMountainSlot(j) ? pumpZone(j) : null;
    if (pump) no.push([pump.a - 14, pump.b + 14, false]);
    // the landmark of the gap after place j stands within 80 m of its middle; a power line's wires cross the tread
    const lm = GAP_LANDMARK[(((j - 1) % 6) + 6) % 6];
    const m = j * PLACE_PERIOD + LANDMARK_PERIOD;
    if (lm === 'powerline') no.push([m - 80, m + 80, false]);
    else if (lm) no.push([m - 70, m + 70, true]);
  }
  // the short steep drops stay exactly where they are: the two footprints keep LONG_CLEAR of ordinary trail between them
  for (let i = k - 2; i <= k + 2; i++) {
    const d = steepSlot(i);
    if (d) no.push([d.s - STEEP_BEFORE - LONG_CLEAR, d.s + STEEP_AFTER + LONG_CLEAR, false]);
  }
  const prev = longSlot(k - 1) || longSlot(k - 2) || longSlot(k - 3);
  const first = Math.max(LONG_START, prev ? prev.s + LONG_SPACING : -Infinity);
  /** True if a footprint from a to b, its core from ca to cb, is clear of them all. */
  const clear = (a, b, ca, cb) => no.every(([x, y, core]) => (core ? cb < x || ca > y : b < x || a > y));
  const fb0 = LONG_LEVEL + LONG_CLIMB;
  const fa0 = 36 + LONG_FLAT + LONG_CLIMB; // (the shortest face tried)
  // the face follows the trail down the fall line: no bend on it tighter than 20 m, nothing in the footprint tighter than 16 m
  const straight = (s, a, b) => {
    for (let q = s - 6; q <= s + len + 4; q += 2) if (trailCurvature(q) > 1 / 20 || Math.abs(trailDX(q)) > 1.1) return false;
    for (let q = a; q <= b; q += 4) if (trailCurvature(q) > 1 / 16) return false;
    return true;
  };
  // the lie of the land (smoothBase, which is not the profile): not climbing hard across the face (so
  // the cut stays a few metres), all but level to the run-up, and not climbing hard beyond the bottom
  // (falling beyond it, the land comes down to meet the run-out: the best sites)
  const lies = (s) => {
    const w = Math.sqrt(1 + trailDX(s) ** 2);
    const bot = s + len / w;
    const fall = (smoothBase(s) - smoothBase(bot)) / len;
    const before = (smoothBase(s) - smoothBase(s - 14 / w)) / 14;
    const after = (smoothBase(bot + 50 / w) - smoothBase(bot)) / 50;
    return fall > LONG_LAND[0] && fall < LONG_LAND[1] && before > -0.12 && before < 0.08 && after < 0.09 && after > -0.12;
  };
  // every 2 m of the slot where the shortest footprint is clear, the land lies right and the trail is
  // straight; tried in order of how far the land itself falls from the run-up to beyond the bottom
  const start = Math.floor(at * PLACE_PERIOD);
  const sites = [];
  for (let i = 0; i < PLACE_PERIOD; i += 2) {
    const s = B + ((start + i) % PLACE_PERIOD);
    if (s < first || !clear(s - fb0, s + fa0, s - fb0, s + fa0) || !lies(s) || !straight(s, s - fb0, s + fa0)) continue;
    sites.push({ s, fall: smoothBase(s - 20) - smoothBase(s + len + 30), i });
  }
  sites.sort((p, q) => q.fall - p.fall || p.i - q.i);
  // where the land will not take the seeded face, a gentler or a shorter one, or another split of cut and fill
  // (at each site the longest face that fits, then the steepest; of the sites, the one that falls furthest)
  let best = null;
  for (const { s } of sites.slice(0, LONG_TRY)) {
    const d = fitLong(s);
    if (d && (!best || d.h > best.h + 0.3)) best = d;
    if (best && best.h >= LONG_GOOD) break;
  }
  return best;
  function fitLong(s) {
    for (const l of [len, Math.max(40, len - 6), 36]) {
      for (let g = grade; g >= LONG_GRADE_MIN - 1e-9; g -= 0.03) {
        for (const share of [0.38, 0.25, 0.5]) {
          const d = buildLong(k, s, l, g, side, ruts, share);
          if (!d) continue;
          if (!clear(d.a, d.b, alongTrail(d.s, -LONG_LEVEL - d.cin / 2), alongTrail(d.end, LONG_FLAT + d.cout / 2))) continue;
          if (!straight(s, d.a, d.b)) continue;
          return d;
        }
      }
    }
    return null;
  }
}
/**
 * The record of a long steep with its lip at s: the arc-length table and the design heights; null
 * if the land will not take it (more than LONG_CUT of cut or LONG_FILL of fill, or a climb steeper than LONG_EASY).
 */
function buildLong(k, s, len, grade, side, ruts, share = 0.38) {
  const STEP = 0.5;
  const end = alongTrail(s, len);
  const land = smoothBase(s);
  const landFall = land - smoothBase(end); // what the land itself falls across the face
  // the run-up is raised `up` over the land and the bottom lies `dig` under it (share and 1 - share of
  // what the face falls beyond the land): where the land climbs, ease the grade rather than dig a canyon
  const reachOf = (g) => (g * LONG_LIP_R) / 2 + (len - g * LONG_LIP_R - LONG_OUT) + LONG_OUT / 2; // m of trail at the full grade it takes to fall h
  for (let i = 0; i < 4; i++) grade = Math.min(grade, (landFall + Math.min(LONG_CUT / (1 - share), LONG_FILL / share)) / reachOf(grade));
  if (grade < LONG_GRADE_MIN) return null;
  const lip = grade * LONG_LIP_R;
  const run = len - lip - LONG_OUT;
  const h = grade * reachOf(grade); // how far the face falls
  const up = clamp(share * (h - landFall), 0.4, LONG_FILL);
  const top = land + up;
  const dig = land - landFall - (top - h);
  if (dig > LONG_CUT + 0.05) return null;
  const climb = (m) => clamp(Math.abs(m) / (LONG_RAMP * (1 - LONG_EASE)), LONG_CLIMB, LONG_CLIMB_MAX);
  const cin = climb(up);
  const cout = climb(dig);
  const n0 = Math.ceil((LONG_LEVEL + cin) / STEP);
  const n1 = Math.ceil((len + LONG_FLAT + cout) / STEP);
  const S = new Float64Array(n0 + n1 + 1); // trail parameter at t = (i - n0) * STEP metres of trail from the lip
  S[n0] = s;
  for (let i = n0 - 1; i >= 0; i--) S[i] = alongTrail(S[i + 1], -STEP);
  for (let i = n0 + 1; i <= n0 + n1; i++) S[i] = alongTrail(S[i - 1], STEP);
  const dx = trailDX(s);
  const d = {
    kind: 'long', k, s, x: trailX(s), z: s, h, len, lip, run, grade, up, top, bottom: top - h, dig, side, end: S[n0 + Math.round(len / STEP)], rutEnd: S[n0 + Math.round((len + 18) / STEP)], cin, cout,
    w: Math.sqrt(1 + dx * dx), heading: Math.atan(dx), ruts,
    a: S[0], b: S[n0 + n1], S, n0, STEP,
  };
  // everything but the face must stay gentle: the two climbs, with the lie of the land under them
  // (smoothBase stands in for the profile here, which it is but for what is built on it)
  let prev = longProfile(d, S[0], smoothBase(S[0]));
  for (let i = 2; i <= n0 + n1; i += 2) {
    const t = (i - n0) * STEP;
    const y = longProfile(d, S[i], smoothBase(S[i]));
    if ((t <= 0 || t > len + 2) && Math.abs(y - prev) > LONG_EASY * 2 * STEP) return null;
    prev = y;
  }
  // what the design stands over the land (+) or lies under it (-), for the hillside either side (longCut)
  const off = new Float32Array(n0 + n1 + 1);
  for (let i = 0; i <= n0 + n1; i++) {
    const base = smoothBase(S[i]);
    off[i] = longProfile(d, S[i], base) - base;
  }
  d.off = off;
  return d;
}
function longSlot(k) {
  if (k < 0) return null;
  let d = longs.get(k);
  if (d === undefined) {
    let k0 = k;
    while (k0 > 0 && !longs.has(k0 - 1)) k0--;
    for (let i = k0; i <= k; i++) if (!longs.has(i)) longs.set(i, (d = makeLong(i)));
  }
  return d;
}
/** The long steep whose footprint covers trail parameter s (with `margin` more either end), or null. */
function longNear(s, margin = 0) {
  if (s < LONG_START - 400) return null;
  const k = Math.floor(s / PLACE_PERIOD);
  for (let i = k + 1; i >= k - 1; i--) {
    const d = longSlot(i);
    if (d && s > d.a - margin && s < d.b + margin) return d;
  }
  return null;
}
/** Metres of trail from a long steep's lip to trail parameter s (inside its footprint). */
function longT(d, s) {
  const S = d.S;
  let lo = 0;
  let hi = S.length - 1;
  if (s <= S[0]) return -d.n0 * d.STEP - (S[0] - s);
  if (s >= S[hi]) return (hi - d.n0) * d.STEP + (s - S[hi]);
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (S[m] > s) hi = m;
    else lo = m;
  }
  return (lo + (s - S[lo]) / (S[hi] - S[lo]) - d.n0) * d.STEP;
}
/** 1 inside a long steep's footprint, 0 away from it, eased over 12 m beyond each end. */
function longZone(s) {
  const d = longNear(s, 12);
  return d ? 1 - smoothstep(0, 12, Math.max(d.a - s, s - d.b)) : 0;
}
const LONG_SIDE = [3, 2.6, 34]; // the hillside follows the design out to [0] m from the centre line, then eases back to the land over [1] m per metre of cut or fill (no more than [2] m in all)
/**
 * What a long steep's design adds to the wild ground at (x, z): its cut (-) or fill (+) at that z,
 * carried out across the hillside on offTrail (single-valued: a wide shape), so the face runs down
 * a gully between banks of the land's own slope rather than a trench with walls. 0 away from one.
 */
function longCut(x, z) {
  const d = longNear(z);
  if (!d) return 0;
  const u = longT(d, z) / d.STEP + d.n0;
  const i = Math.floor(u);
  if (i < 0 || i >= d.off.length - 1) return 0;
  const off = d.off[i] + (d.off[i + 1] - d.off[i]) * (u - i);
  const across = Math.abs(offTrail(x, z));
  const [w0, per, wmax] = LONG_SIDE;
  return across <= w0 ? off : off * (1 - smoothstep(w0, w0 + Math.min(wmax, 4 + per * Math.abs(off)), across));
}
/**
 * 0..1 how much forest a long steep leaves at (x, z): its gully is open from the run-up to the
 * run-out, LONG_OPEN m either side of the centre line and thinning over as many again (on offTrail),
 * so the face can be seen falling away and no bough hangs in the chase camera's face. 1 elsewhere.
 */
const LONG_OPEN = 11;
function longOpen(x, z) {
  const d = longNear(z, 0);
  if (!d) return 1;
  const t = longT(d, z);
  const along = smoothstep(-LONG_LEVEL - 14, -LONG_LEVEL - 2, t) * (1 - smoothstep(d.len + LONG_FLAT, d.len + LONG_FLAT + 14, t));
  if (along <= 0) return 1;
  return 1 - along * (1 - smoothstep(LONG_OPEN, 2 * LONG_OPEN, Math.abs(offTrail(x, z))));
}
/** The tread's height at trail parameter s in a long steep's footprint, `land` being what it would be without it. */
function longProfile(d, s, land) {
  const t = longT(d, s);
  if (t < -LONG_LEVEL) return land + (d.top - land) * ramp((t + LONG_LEVEL + d.cin) / d.cin);
  if (t <= 0) return d.top;
  const a = d.lip;
  const b = a + d.run;
  let fall;
  if (t < a) fall = (t * t) / (2 * a);
  else if (t < b) fall = a / 2 + (t - a);
  else if (t < d.len) fall = a / 2 + d.run + (t - b) - ((t - b) * (t - b)) / (2 * LONG_OUT);
  else fall = a / 2 + d.run + LONG_OUT / 2;
  const y = d.top - d.grade * fall;
  const back = ramp((t - d.len - LONG_FLAT) / d.cout);
  return y + (land - y) * back;
}
/** 0..1 over u in 0..1: quadratic ease over the first and last LONG_EASE, straight between (C1, like smoothstep but less steep in the middle). */
function ramp(u) {
  if (u <= 0) return 0;
  if (u >= 1) return 1;
  const e = LONG_EASE;
  const m = 1 / (1 - e); // slope of the straight part
  if (u < e) return (m * u * u) / (2 * e);
  if (u > 1 - e) return 1 - (m * (1 - u) * (1 - u)) / (2 * e);
  return (m * e) / 2 + m * (u - e);
}
/** How deep the ruts are here along a long steep (0..1): steady on the face, fading over its top and down the run-out. */
function rutStrength(d, t) {
  return smoothstep(0.5, 6, t) * (1 - smoothstep(d.len + 2, d.len + 18, t));
}
const RUT_EDGE = 0.4; // m beyond the outer grooves' walls over which the spoil falls back to the ground
/**
 * What the ruts add to the riding surface at (trail parameter s, signed distance d from the
 * centre line), in m: the grooves' floors lie at 0, the ridges between them and the spoil either
 * side stand proud. 0 away from a long steep. `out`, if given, gets `r`: the strength here (0..1), and `g`: how far down into a groove (1 on the floor of the deepest).
 */
function rutAt(s, dd, out) {
  if (out) out.r = out.g = out.rh = out.ra = 0;
  if (Math.abs(dd) > 1.6) return 0;
  const d = longNear(s) || rutSecNear(s);
  if (!d) return 0;
  const t = longT(d, s);
  const long = d.kind === 'long';
  const st = long ? rutStrength(d, t) : secStrength(d, t);
  if (st <= 0) return 0;
  if (out) out.r = st;
  let top = 0;
  let cut = 0;
  let outer = 0;
  let deep = null; // the groove the wheel is deepest in, for its direction
  for (const r of d.ruts) {
    const c = long ? longRutC(d, r, t) : secRutC(r, t);
    const dep = long ? longRutDep(d, r, t) : secRutDep(r, t);
    if (dep <= 0) continue;
    top = Math.max(top, dep);
    outer = Math.max(outer, Math.abs(c) + r.hw);
    const u = (dd - c) / r.hw;
    if (u > -1 && u < 1) {
      const k = dep * (0.5 + 0.5 * Math.cos(Math.PI * u));
      if (k > cut) {
        cut = k;
        deep = r;
      }
    }
  }
  const edge = 1 - smoothstep(outer, outer + RUT_EDGE, Math.abs(dd));
  const rh = st * Math.max(0, top * edge - cut);
  if (out) {
    out.g = top > 0 ? st * Math.min(1, cut / top) : 0; // how far down into a groove: 1 on the floor of the deepest
    out.rh = rh;
    // the direction the groove runs, as an angle from the trail's own heading (+ toward +x: yaw increasing)
    if (deep) out.ra = Math.atan(((long ? longRutC(d, deep, t + 0.25) - longRutC(d, deep, t - 0.25) : secRutC(deep, t + 0.25) - secRutC(deep, t - 0.25)) / 0.5));
  }
  return rh;
}
/** Where across the tread (m, + toward +x) a long steep's rut runs, t m of trail from the lip. */
function longRutC(d, r, t) {
  const face = smoothstep(0, 4, t) * (1 - smoothstep(d.len, d.len + 6, t)); // steadier on the face
  const wob = 1.6 - 0.8 * face;
  const sw = d.ruts.sway;
  const shift = sw.amp * Math.sin((t * Math.PI * 2) / sw.lam + sw.ph);
  return r.c + wob * (shift + r.amp * Math.sin((t * Math.PI * 2) / r.lam + r.ph) + r.amp2 * Math.sin((t * Math.PI * 2) / r.lam2 + r.ph2) * (1 - face));
}
/** ... and how deep it is there. */
function longRutDep(d, r, t) {
  const face = smoothstep(0, 4, t) * (1 - smoothstep(d.len, d.len + 6, t));
  return r.dep * (0.75 + 0.25 * face) * (1 + 0.12 * Math.sin(t * 0.9 + r.ph2));
}
/** True at trail parameter s and `d` m from the centre line if that is within `reach` of the tread in a long steep's footprint (fauna.js blocked). */
export function inLongSteep(s, d, reach = 10) {
  return Math.abs(d) < reach && !!longNear(s, 10);
}
/** What the ruts add to the riding surface at (x, z) (land.js nearestTrail picks the trail point), for world/ruts.js. */
export function rutHeight(x, z, out) {
  const nt = nearestTrail(x, z, _rnt);
  return rutAt(nt.s, nt.d, out);
}
const _rnt = { s: 0, d: 0 };
/** The long steep a rider at trail parameter s is coming to or is on (lip within `ahead` m, bottom not yet behind), or null. */
function longAhead(s, ahead) {
  if (s < LONG_START - 400) return null;
  const k = Math.floor(s / PLACE_PERIOD);
  for (let i = k; i <= k + 1; i++) {
    const d = longSlot(i);
    if (d && s < d.end + 3 && d.s - s < ahead) return d;
  }
  return null;
}
/**
 * Each long steep whose lip lies in [s0, s1): { kind: 'long', s (the lip), x, z, h (m the face
 * falls), len (m of trail from the lip to the bottom of the face), end (trail parameter of the
 * bottom), grade (the face), w, side (+1: its sign stands on the +x side), heading, ruts: [{ c
 * (m across), hw (half width), dep (depth on the face), ... }], a / b (trail parameters where the
 * footprint begins and ends) }. Read-only objects, in order.
 */
export function trailLongSteeps(s0, s1, out = []) {
  for (let k = Math.max(0, Math.floor(s0 / PLACE_PERIOD)); k * PLACE_PERIOD < s1; k++) {
    const d = longSlot(k);
    if (d && d.s >= s0 && d.s < s1) out.push(d);
  }
  return out;
}
/** The LONG STEEP sign of a long steep: like the STEEP DROP sign, `kind: 'longsteep'`, LONG_SIGN_LEAD m of trail before the lip (well before it: there is braking to do). */
export const LONG_SIGN_LEAD = 50;
function longSign(d) {
  if (d.sign === undefined) {
    d.sign = null;
    for (const side of [d.side, -d.side]) {
      for (const slide of [0, -3, 3, -6, 6]) {
        const g = signSpot({ s0: d.s, dir: null, severity: 'longsteep' }, LONG_SIGN_LEAD + slide, side * SIGN_OFFSET);
        if (!g) continue;
        g.kind = 'longsteep';
        g.drop = d;
        d.sign = g;
        return g;
      }
    }
  }
  return d.sign;
}
/** The LONG STEEP signs standing at trail parameters in [s0, s1), in order. */
export function trailLongSigns(s0, s1, out = []) {
  for (const d of trailLongSteeps(s0, s1 + LONG_SIGN_LEAD + 12)) {
    const g = longSign(d);
    if (g && g.s >= s0 && g.s < s1) out.push(g);
  }
  return out;
}
/** The LONG STEEP sign standing within a few metres of world z, or null (for signDistance / signCollide). */
function longSignNear(z) {
  const d = longAhead(z - 3, LONG_SIGN_LEAD + 16);
  const g = d ? longSign(d) : null;
  return g && Math.abs(g.z - z) < 8 ? g : null;
}

// --- Slow areas' signs ---------------------------------------------------------------------
// A FORD / SLOW, BOULDERS / SLOW or SPLIT / NARROW sign (signs.js) SLOW_SIGN_LEAD m of trail before
// each ford's water, boulder garden and trail split (world/slowplan.js), on a side of its own seed;
// its post is solid (signCollide) like a STEEP DROP sign's.
function slowSign(z) {
  if (z.sign === undefined) {
    z.sign = null;
    const kind = z.kind || 'ford';
    const at = kind === 'ford' ? z.s0 - z.half : z.a;
    const side0 = hash2i(Math.round(at), 3301, SEED) & 1 ? 1 : -1;
    for (const side of [side0, -side0]) {
      for (const slide of [0, -3, 3, -6, 6]) {
        const g = signSpot({ s0: at, dir: null, severity: kind }, SLOW_SIGN_LEAD + slide, side * SIGN_OFFSET);
        if (!g) continue;
        g.kind = kind;
        g.area = z;
        z.sign = g;
        return g;
      }
    }
  }
  return z.sign;
}
/** The FORD, BOULDERS and SPLIT signs standing at trail parameters in [s0, s1), in order. */
export function trailSlowSigns(s0, s1, out = []) {
  const list = [...trailFords(s0 - 20, s1 + SLOW_SIGN_LEAD + 30), ...trailBoulders(s0 - 200, s1 + 200), ...trailSplits(s0 - 200, s1 + 200)];
  const got = [];
  for (const z of list) {
    const g = slowSign(z);
    if (g && g.s >= s0 && g.s < s1) got.push(g);
  }
  got.sort((a, b) => a.s - b.s);
  for (const g of got) out.push(g);
  return out;
}
/** The slow area sign standing within a few metres of world z, or null (for signDistance / signCollide). */
function slowSignNear(z) {
  const f = fordNear(z + SLOW_SIGN_LEAD, 12);
  if (f) {
    const g = slowSign(f);
    if (g && Math.abs(g.z - z) < 8) return g;
  }
  const a = slowZone(z, SLOW_LEAD + 10);
  if (a) {
    const g = slowSign(a);
    if (g && Math.abs(g.z - z) < 8) return g;
  }
  return null;
}

// --- Rut sections ---------------------------------------------------------------------------
// The owner, of the long steeps: "The ruts were nice. I would actually add those in some more
// places and we need to slow through them and they can rock your board sideways if you don't pick
// the right lines." A rut section is a stretch of ordinary tread, RUT_LEN m of trail, worn into two
// or three grooves like a long steep's (the same rutAt, the same strip in world/ruts.js, the same
// physics), on level ground. The grooves do not simply run straight: in a 'wander' section they sway
// across the tread together, in a 'cross' one two of them swap sides, in a 'fork' one a groove splits
// and the old branch peters out. Riding a groove is smooth; riding across them at speed is not
// (physics.js "Ruts"). Sited like a long steep, by arithmetic on the place records, smoothBase and
// the curvature alone (never the ground, never a landmark, never anything that reads ordinary()):
// one candidate per slot, never before RUT_START, RUT_SPACING after the last one, its footprint
// clear of every place's zone, pump track, landmark, short steep and long steep, on straight trail.
// Inside it (rutZone) no rollers, kickers, ledges, rocks or roots: the ruts are the feature.
export const RUT_START = 1400; // m: none before this (past the tutorial signs and the bonk sign's rock)
const RUT_SPACING = 450; // m of trail parameter from the end of one to the start of the next, at the least
const RUT_KEEP = 0.85; // share of the slots with room for one that have one
const RUT_LEN = [25, 60]; // m of trail
const RUT_CLEAR = 20; // m kept from a steep drop's or a long steep's footprint
const RUT_FADE = 4; // m of trail over which the grooves deepen at the start and fill in at the end
const RUT_PATTERNS = ['wander', 'cross', 'fork'];
const rutSecs = new Map();

function makeRutSec(k) {
  if (k < 0) return null;
  const B = k * PLACE_PERIOD;
  const rng = makeRng(hash2i(k, 4421, SEED));
  const keep = rng() < RUT_KEEP;
  const at = rng();
  const len = RUT_LEN[0] + (RUT_LEN[1] - RUT_LEN[0]) * rng();
  const pattern = RUT_PATTERNS[Math.floor(rng() * RUT_PATTERNS.length) % RUT_PATTERNS.length];
  const three = pattern === 'wander' && rng() < 0.5;
  const ruts = [];
  const groove = (c0, c1, ta, tb) => ({
    c0, c1, ta, tb, // across the tread (m, + toward +x): from c0 to c1 between ta and tb m of trail in
    hw: 0.14 + 0.05 * rng(), // half its width
    dep: 0.08 + 0.06 * rng(), // how deep
    w: 0, lam: 20, ph: 0, // how far it sways, over how many metres
    f: [-1e6, -1e6 + 1, 1e6, 1e6 + 1], // and where it begins and ends: deepening from f[0] to f[1], filling in from f[2] to f[3] (m of trail)
    ph2: rng() * Math.PI * 2,
  });
  if (pattern === 'wander') {
    // they sway across the tread together: riding straight down the middle crosses them
    const w = three ? 0.1 + 0.05 * rng() : 0.18 + 0.1 * rng();
    const lam = 18 + 12 * rng();
    const ph = rng() * Math.PI * 2;
    for (const c of three ? [-0.55, 0, 0.55] : [-0.38, 0.38]) ruts.push(Object.assign(groove(c, c, 0, 1), { w, lam, ph }));
  } else if (pattern === 'cross') {
    // two grooves swap sides on a long diagonal
    const ta = len * (0.2 + 0.15 * rng());
    const tb = Math.min(len - RUT_FADE - 1, ta + 14 + 6 * rng());
    const flip = rng() < 0.5 ? 1 : -1;
    ruts.push(groove(-0.4 * flip, 0.4 * flip, ta, tb), groove(0.4 * flip, -0.4 * flip, ta, tb));
  } else {
    // a fork: one groove splits, the new branch heads for the middle and the old line peters out
    const side = rng() < 0.5 ? 1 : -1;
    const tf = len * (0.25 + 0.15 * rng());
    const te = Math.min(len - RUT_FADE - 1, tf + 12 + 6 * rng());
    ruts.push(groove(-0.38 * side, -0.38 * side, 0, 1));
    const old = groove(0.38 * side, 0.38 * side, 0, 1);
    old.f = [-1e6, -1e6 + 1, te - 4, te];
    const branch = groove(0.38 * side, 0.02 * side, tf, tf + 11);
    branch.f = [tf, tf + 5, 1e6, 1e6 + 1];
    ruts.push(old, branch);
  }
  if (!keep || B + PLACE_PERIOD <= RUT_START) return null;
  // where it may not reach, in trail parameter (a metre of trail is never more than a metre of s)
  const no = [];
  for (const p of [placeAt(k - 1), placeAt(k), placeAt(k + 1)]) {
    if (!p) continue;
    const r = Math.max(56, p.type === 'mountain' ? MTN_HALF + 12 : 0, p.type === 'sidewinder' ? SW_HALF + 12 : 0, p.type === 'greatlake' ? 300 : 0, p.flat ? p.flat[0] + p.flat[1] + 12 : 0, p.half ? p.half + 12 : 0);
    no.push([p.s0 - r, p.s0 + r]);
  }
  for (const j of [k - 1, k, k + 1]) {
    const pump = isMountainSlot(j) ? pumpZone(j) : null;
    if (pump) no.push([pump.a - 20, pump.b + 20]);
    const lm = GAP_LANDMARK[(((j - 1) % 6) + 6) % 6];
    const m = j * PLACE_PERIOD + LANDMARK_PERIOD;
    if (lm === 'powerline') no.push([m - 80, m + 80]); // (the others stand off the tread, and ruts change nothing but the tread)
  }
  for (let i = k - 2; i <= k + 2; i++) {
    const d = steepSlot(i);
    if (d) no.push([d.s - STEEP_BEFORE - RUT_CLEAR, d.s + STEEP_AFTER + RUT_CLEAR]);
    const q = longSlot(i);
    if (q) no.push([q.a - RUT_CLEAR, q.b + RUT_CLEAR]);
  }
  // a brush run (brushplan.js, which never reads this: it is picked first) keeps its smooth tread and its approaches
  for (const z of trailBrush(B - 2 * PLACE_PERIOD, B + 2 * PLACE_PERIOD)) no.push([z.a0 - RUT_CLEAR, z.b0 + RUT_CLEAR]);
  const prev = rutSecSlot(k - 1) || rutSecSlot(k - 2) || rutSecSlot(k - 3);
  const first = Math.max(RUT_START, prev ? prev.end + RUT_SPACING : -Infinity);
  // straight (no berm on it: those begin at bends tighter than 45 m) and on level ground
  const ok = (s) => {
    if (s < first) return false;
    if (!no.every(([a, b]) => s + len + 4 < a || s - 4 > b)) return false;
    for (let q = s - 12; q <= s + len + 12; q += 2) if (trailCurvature(q) > 1 / 24 || Math.abs(trailDX(q)) > 1.1) return false;
    return Math.abs(smoothBase(s + len) - smoothBase(s)) / len < 0.08;
  };
  const start = Math.floor(at * PLACE_PERIOD);
  for (let i = 0; i < PLACE_PERIOD; i += 2) {
    const s = B + ((start + i) % PLACE_PERIOD);
    if (!ok(s)) continue;
    const STEP = 0.5;
    const n0 = 4;
    const n1 = Math.ceil(len / STEP) + 4;
    const S = new Float64Array(n0 + n1 + 1); // trail parameter at t = (i - n0) * STEP metres of trail from the start
    S[n0] = s;
    for (let j = n0 - 1; j >= 0; j--) S[j] = alongTrail(S[j + 1], -STEP);
    for (let j = n0 + 1; j <= n0 + n1; j++) S[j] = alongTrail(S[j - 1], STEP);
    const end = S[n0 + Math.round(len / STEP)];
    return { kind: 'ruts', k, s, end, rutEnd: end, len, pattern, x: trailX(s), z: s, ruts, a: S[0], b: S[n0 + n1], S, n0, STEP };
  }
  return null;
}
function rutSecSlot(k) {
  if (k < 0) return null;
  let d = rutSecs.get(k);
  if (d === undefined) {
    let k0 = k;
    while (k0 > 0 && !rutSecs.has(k0 - 1)) k0--;
    for (let i = k0; i <= k; i++) if (!rutSecs.has(i)) rutSecs.set(i, (d = makeRutSec(i)));
  }
  return d;
}
/** The rut section whose footprint covers trail parameter s (with `margin` more either end), or null. */
function rutSecNear(s, margin = 0) {
  if (s < RUT_START - 100) return null;
  const k = Math.floor(s / PLACE_PERIOD);
  for (let i = k + 1; i >= k - 1; i--) {
    const d = rutSecSlot(i);
    if (d && s > d.a - margin && s < d.b + margin) return d;
  }
  return null;
}
/** 1 inside a rut section, 0 away from it, eased over 12 m beyond each end (ordinary: nothing else on the tread there). */
function rutZone(s) {
  const d = rutSecNear(s, 12);
  return d ? 1 - smoothstep(0, 12, Math.max(d.a - s, s - d.b)) : 0;
}
/** How deep a section's grooves are, t m of trail from its start (0..1). */
function secStrength(d, t) {
  return smoothstep(0, RUT_FADE, t) * (1 - smoothstep(d.len - RUT_FADE, d.len, t));
}
/** Where across the tread (m, + toward +x) a section's groove runs, t m of trail in. */
function secRutC(r, t) {
  return r.c0 + (r.c1 - r.c0) * smoothstep(r.ta, r.tb, t) + r.w * Math.sin((t * Math.PI * 2) / r.lam + r.ph);
}
/** ... and how deep it is there (0 before it begins and after it ends). */
function secRutDep(r, t) {
  return r.dep * (1 + 0.1 * Math.sin(t * 0.8 + r.ph2)) * smoothstep(r.f[0], r.f[1], t) * (1 - smoothstep(r.f[2], r.f[3], t));
}
/**
 * Each rut section starting in [s0, s1): { kind: 'ruts', s (start), end (trail parameter of its end),
 * len (m of trail), pattern ('wander' | 'cross' | 'fork'), x, z, ruts: [{ c0, c1, ta, tb, hw, dep, w, lam, ph, f }],
 * a / b (the trail parameters its strip and zone run between) }. Read-only objects, in order.
 */
export function trailRutSections(s0, s1, out = []) {
  for (let k = Math.max(0, Math.floor(s0 / PLACE_PERIOD) - 1); k * PLACE_PERIOD < s1; k++) {
    const d = rutSecSlot(k);
    if (d && d.s >= s0 && d.s < s1) out.push(d);
  }
  return out;
}
/**
 * The ruts a rider at trail parameter s is coming to or is in: a rut section, or a long steep (whose
 * ruts run from its lip to `rutEnd`, down its run-out), with its start within `ahead` m of s and
 * `rutEnd` not yet behind; or null. (physics.js rutSpeed, the HUD's warning)
 */
export function rutAhead(s, ahead = 40) {
  if (s < Math.min(RUT_START, LONG_START) - 100) return null;
  const k = Math.floor(s / PLACE_PERIOD);
  for (let i = k - 1; i <= k + 1; i++) {
    const d = rutSecSlot(i);
    if (d && s < d.rutEnd + 1 && d.s - s < ahead) return d;
    const q = longSlot(i);
    if (q && s < q.rutEnd + 1 && q.s - s < ahead) return q;
  }
  return null;
}

// --- Height field ---------------------------------------------------------------

/** Only the biggest shapes of the land (what a river would follow). */
function bigHills(x, z) {
  return 12 * nA(x / 430, z / 430) + 4.2 * nB(x / 175, z / 175);
}
/** Large rolling hills. Smooth enough for the trail to follow. */
function hills(x, z) {
  return 12 * nA(x / 430, z / 430) + 4.2 * nB(x / 175, z / 175) + 1.3 * nC(x / 62, z / 62);
}
/** The lie of the land: the hills, on a datum that falls with every Sidewinder behind (see "Sidewinder"). */
function baseHeight(x, z) {
  return hills(x, z) + datum(z);
}
/** Natural ground roughness that the trail bed is cut through. */
function detailHeight(x, z) {
  return 0.75 * nD(x / 23, z / 23) + 0.22 * nC(x / 6.3 + 40, z / 6.3) + 0.05 * nD(x / 1.7 + 9, z / 1.7);
}

// The trail's own elevation profile: the hills low-passed along the trail so the
// tread is graded like a built path, plus rollers / pump bumps in places.
const PROFILE_STEP = 1;
const PROFILE_BLOCK = 256;
const profileBlocks = new Map();

const PROFILE_W = [0.03, 0.07, 0.12, 0.17, 0.22, 0.17, 0.12, 0.07, 0.03];

// Where the profile features sit. One function each, shared by the profile itself and by
// the code that keeps rocks off the ramps and lays a log on each drop's lip.
const ROLLER_LENGTH = 8.5;
const KICKER_PERIOD = 31;
const KICKER_LENGTH = 4.6;
const DROP_PERIOD = 53; // one ledge per period in the stretches that have them
const DROP_CLIMB = 30; // metres of gentle climb up to the ledge
const DROP_LIP = 33; // offset of the lip within the period; the fall takes the next metre
const DROP_HEIGHT = 0.8;
const mod = (s, m) => ((s % m) + m) % m;
const rollerGate = (s) => smoothstep(0.35, 0.6, nB(s / 140, 77.7)) * ordinary(s);
const kickerGate = (s) => smoothstep(0.38, 0.52, nC(s / 95, 12.3)) * (1 - rollerGate(s)) * ordinary(s);
/** False on a kicker's ramp (the tread's own, from its foot to its lip): skillplan.js keeps its features and their run-ins off them. */
export const treadPlain = (s) => !(kickerGate(s) > 0 && mod(s, KICKER_PERIOD) < KICKER_LENGTH);
// the gate is read at the lip, so one whole climb + ledge shares a single height
const dropGate = (s) => {
  const lip = Math.floor(s / DROP_PERIOD) * DROP_PERIOD + DROP_LIP;
  const size = 0.62 + 0.38 * (hash2i(Math.floor(s / DROP_PERIOD), 77, SEED) / 4294967296); // ledges of 0.5 to 0.8 m
  return size * smoothstep(-0.05, 0.2, nD(lip / 120, 17.9)) * (1 - smoothstep(0, 0.3, kickerGate(lip) + rollerGate(lip))) * (ordinary(lip) === 1 && ordinary(lip - DROP_CLIMB) === 1 ? 1 : 0);
};

/** The hills low-passed along the trail (+-40 m): what the tread would be with nothing built on it. */
export const landLie = (s) => smoothBase(s); // (brushplan.js: a brush run's tread is exactly this)
function smoothBase(s) {
  let h = 0;
  for (let i = -4; i <= 4; i++) {
    const q = s + i * 10;
    h += PROFILE_W[i + 4] * baseHeight(trailX(q), q);
  }
  return h;
}

function rawProfile(s) {
  // 9-tap smoothing window along the trail: the tread is graded like a built path,
  // cutting through rises and filling dips instead of following every bump.
  let h = smoothBase(s);
  // beside water the tread runs level
  const place = placeNear(s);
  if (place && place.flat) h += (place.level - h) * win(s, place.s0, place.flat[0], place.flat[1]);
  // a mountain lifts the tread exactly as it lifts the ground under it (added after the
  // smoothing: low-passed along z, the terraces would smear into one ramp far too steep at the hairpins)
  const mtn = mountainAt(s);
  if (mtn) h = mtnGround(mtn, trailX(s), s, h, 0);
  // a pump track's rollers and table-top, laid out in metres of trail
  const pump = pumpAt(s);
  if (pump) h = pumpBase(pump, s) + pumpBuilt(pump, pumpU(pump, s));
  // a long steep: inside its footprint the tread is its design, blended into the land over the two climbs
  const long = longNear(s);
  if (long) h = longProfile(long, s, h);
  // Rollers: sections of rhythmic bumps you can pump or pop off at speed.
  const gate = rollerGate(s);
  h += gate * 0.26 * (0.5 - 0.5 * Math.cos((s * Math.PI * 2) / ROLLER_LENGTH));
  // Kickers: a ramp with a real lip every ~31 m in some stretches. Carry speed and you fly.
  const kg = kickerGate(s);
  const kp = mod(s, KICKER_PERIOD);
  if (kg > 0 && kp < KICKER_LENGTH) h += kg * 0.44 * (kp < 3.4 ? Math.pow(kp / 3.4, 1.6) : 1 - (kp - 3.4) / 1.2);
  // Drops: the tread climbs gently for 30 m, runs level, then falls off a ledge within a
  // metre. Roll off it with speed and the ground is gone from under the wheel.
  const dg = dropGate(s);
  if (dg > 0) {
    const dp = mod(s, DROP_PERIOD);
    h += dg * DROP_HEIGHT * (dp < DROP_CLIMB ? smoothstep(0, DROP_CLIMB, dp) : dp <= DROP_LIP ? 1 : Math.max(0, 1 - (dp - DROP_LIP)));
  }
  return h + steepProfile(s); // a steep drop: see "Steep drops"
}
function profileBlock(bi) {
  let b = profileBlocks.get(bi);
  if (!b) {
    b = new Float32Array(PROFILE_BLOCK + 3);
    const s0 = bi * PROFILE_BLOCK * PROFILE_STEP;
    for (let i = 0; i < PROFILE_BLOCK + 3; i++) b[i] = rawProfile(s0 + (i - 1) * PROFILE_STEP);
    profileBlocks.set(bi, b);
    if (profileBlocks.size > 64) profileBlocks.delete(profileBlocks.keys().next().value);
  }
  return b;
}
/** Trail tread elevation at trail parameter s (Catmull-Rom through cached samples). */
export function trailHeight(s) {
  const u = s / PROFILE_STEP;
  const iu = Math.floor(u);
  const bi = Math.floor(iu / PROFILE_BLOCK);
  const b = profileBlock(bi);
  const i = iu - bi * PROFILE_BLOCK + 1;
  const t = u - iu;
  const p0 = b[i - 1];
  const p1 = b[i];
  const p2 = b[i + 1];
  const p3 = b[i + 2];
  return p1 + 0.5 * t * (p2 - p0 + t * (2 * p0 - 5 * p1 + 4 * p2 - p3 + t * (3 * (p1 - p2) + p3 - p0)));
}

const _s = { s: 0, d: 0 };
const _wat = { level: 0, depth: 0, shelf: 0, isle: 0, great: 0, ford: 0 };
const _spl = { w: 0, c: 0, rw: 0.8, island: 0 };
const ISLAND_RISE = 0.07; // m a split's island stands above its two paths, in the middle (a smooth mound: no kerb)
/**
 * Sample the ground. Returns height; if `out` is given also writes
 * out.h, out.d (signed distance to trail centre), out.s (trail parameter).
 */
export function groundHeight(x, z, out) {
  const nt = nearestTrail(x, z, _s);
  // (kept: the first look at a landmark below sites it, which samples the ground again with the same _s)
  const ns = nt.s;
  const nd = nt.d;
  const ad = Math.abs(nt.d);
  const mtn = mountainAt(z);
  const wild = (mtn ? mtnGround(mtn, x, z, baseHeight(x, z), 1.3 * nC(x / 62, z / 62)) : baseHeight(x, z)) + detailHeight(x, z) + longCut(x, z);
  let h;
  let lumps = 0; // what the shoulder's roughness adds to h here
  // a berm on the outside of a bend: a wall of packed dirt, as smooth as the tread
  _bq = 0;
  _bh = 0;
  const berm = ad < BERM_REACH ? bermAt(nt.s, nt.d) : 0;
  // a trail split (slowplan.js): two paths half as wide round an island. `tad` is how far from the
  // nearer path this is, as |d| reads on the ordinary trail (0.8 the edge); the bench is widened to
  // take the outer path (`bad`)
  splitShape(ns, _spl);
  let tad = ad;
  let bad = ad;
  if (_spl.w > 0) {
    tad = Math.max(0, TREAD + Math.abs(ad - _spl.c) - _spl.rw);
    bad = Math.max(0, ad - _spl.w * _spl.island);
  }
  if (bad >= TRAIL_BLEND) {
    h = wild;
  } else {
    const th = trailHeight(nt.s);
    // slightly dished tread with a soft shoulder (lumpy, except where a berm's wall has been built on it)
    lumps = 0.035 * nD(x / 0.9, z / 0.9) * smoothstep(0.5, 1.4, tad) * (1 - smoothstep(0.02, 0.12, berm)) * (1 - Math.max(longZone(nt.s), rutZone(nt.s))); // (and swept off a long steep or a rut section: the ruts are its roughness)
    let tread = th - TREAD_DISH * (1 - smoothstep(0.0, TRAIL_HALF_WIDTH, tad)) + lumps;
    if (_spl.w > 0 && ad < _spl.c) tread += ISLAND_RISE * smoothstep(0.9, 1.7, tad); // (a split's island: a low mound between the paths)
    // A pump track's rollers and table-top are mounds of dirt across the tread, not waves in the
    // whole hillside: beyond the shoulder the ground stays as it would lie without them, so each
    // one stands up to be seen. Their sides are packed dirt like a berm's wall.
    const pz = ad > ROLLER_SIDE[0] ? pumpAt(nt.s) : null;
    if (pz) {
      const built = pumpBuilt(pz, pumpU(pz, nt.s));
      if (built > 0) {
        const off = smoothstep(ROLLER_SIDE[0], ROLLER_SIDE[1], ad);
        tread -= built * off;
        if (_bq === 0 && off < 1) {
          _bq = 0.5;
          _bh = built * (1 - off);
        }
      }
    }
    if (bad <= TRAIL_HALF_WIDTH + 0.15) {
      h = tread;
    } else {
      const w = smoothstep(TRAIL_HALF_WIDTH + 0.15, TRAIL_BLEND, bad);
      h = tread + (wild - tread) * w;
      lumps *= 1 - w;
    }
  }
  h += berm;
  // a pump track's circuit beside the trail
  let td = nd; // signed distance to the nearest tread: the trail's, or the circuit's
  const pz = pumpNear(z);
  if (pz) {
    const c = circuitOf(pz);
    if (c) {
      h = circuitGround(c, x, z, h, ad);
      if (_cd < ad) td = _cd;
      // the spur is tread from the trail's edge on: the shoulder's lumps (a washboard at speed) are swept off it
      if (_cspur < 1.8 && lumps !== 0) h -= lumps * (1 - _cw) * (1 - smoothstep(0.8, 1.8, _cspur));
    }
  }
  // a cabin stands on a level pad at the height of the tread
  const cd = cabinDistance(x, z);
  if (cd < 11) h += (placeNear(z).level - h) * (1 - smoothstep(5.5, 11, cd));
  const bq = _bq;
  const bh = _bh;
  h = landmarkPad(x, z, h); // and so does a landmark, at the height of its own ground
  _bq = bq; // (siting one samples the ground: put back what this sample found)
  _bh = bh;
  // water: the bed slopes down from the shore and the bank up from it; ground that would
  // lie below the surface nearby is built up into a rim the land falls away from gently,
  // so the water always sits in a basin
  const sd = waterAt(x, z, _wat);
  if (sd < WATER_REACH) {
    const rim = _wat.level + 0.15;
    // (at a ford, slowplan.js, the tread itself eases down into a shallow riffle and out again: no bank is cut beside it)
    const fd = _wat.ford;
    if (sd <= 0) {
      const bed = Math.max(rim + (0.45 - 0.36 * _wat.shelf) * sd, _wat.level - _wat.depth); // the bed, cut or filled
      h = fd > 0 ? bed + (Math.max(h + FORD_BANK * sd, _wat.level - FORD_DEEP) - bed) * fd : bed;
    } else {
      const bank = Math.min(h, rim + (0.6 - 0.48 * _wat.shelf) * sd);
      h = bank + (h - bank) * fd;
    }
    if (_wat.isle) h = rim + 2.3 * smoothstep(0, 11, sd) + 0.3 * detailHeight(x, z); // a great lake's island: a low mound, whatever the land would have been
    // (the land falls away from the rim gently at first, then faster: by WATER_REACH the
    // support is far below any real ground, so nothing steps where it ends)
    if (sd > 1.5) h = Math.max(h, rim - BERM * (sd - 1.5) - 0.004 * (sd - 1.5) * (sd - 1.5));
    else if (sd > 0) h = Math.max(h, rim);
  }
  if (out) {
    out.h = h;
    out.d = td;
    out.t = td !== nd ? Math.abs(td) : tad; // how far from the tread, as |d| reads on the ordinary trail (a split's paths, a circuit's)
    out.s = ns;
    out.q = _bq; // where across a berm this is: 0 none, 0..1 up the wall, 1..2 down its back
    out.b = _bh; // ...and how high the berm stands here (m)
  }
  return h;
}

// --- Things on the tread ------------------------------------------------------------
// Rocks and root mats lying on the trail. They are far too small for the terrain mesh
// (1 m vertices) so they are NOT part of groundHeight(): physics adds obstacleAt() on top
// of it and groundcover.js draws a scanned rock or bark roots on each one. Both read the
// same list, so what you see is what the wheel hits.

const OB_SEG = 7; // at most one obstacle per 7 m of trail
const obstacles = new Map();

function makeObstacle(k) {
  const rng = makeRng(hash2i(k, 911, SEED));
  const s = (k + 0.15 + 0.7 * rng()) * OB_SEG;
  // rock gardens: long stretches where nearly every slot is filled, sparse elsewhere
  const rocky = smoothstep(0.15, 0.45, nC(s / 170, 55.5));
  if (rng() > 0.2 + 0.6 * rocky) return null;
  if (s > -12 && s < 14) return null; // a clean start
  if (ordinary(s) < 1) return null; // and nothing to trip over at a place
  // keep the ramps, lips and landings clear
  if (kickerGate(s) > 0 && mod(s + 3, KICKER_PERIOD) < KICKER_LENGTH + 9) return null;
  if (dropGate(s) > 0 && mod(s - (DROP_LIP - 7), DROP_PERIOD) < 18) return null;
  const dx = trailDX(s);
  const inv = 1 / Math.sqrt(1 + dx * dx);
  const root = rng() < 0.42;
  // a = half length along the trail, b = half width across it, d = offset from the centre line
  const h = root ? 0.06 + rng() * 0.04 : 0.09 + rng() * 0.09;
  const a = root ? 0.36 + rng() * 0.1 : 0.22 + rng() * 0.12;
  const b = root ? 0.95 : 0.24 + rng() * 0.14;
  const d = root ? (rng() - 0.5) * 0.3 : (rng() * 2 - 1) * 0.5;
  const yaw = Math.atan(dx) + (root ? (rng() - 0.5) * 0.6 : rng() * Math.PI);
  return { k, type: root ? 'root' : 'rock', s, x: trailX(s) + inv * d, z: s - dx * inv * d, yaw, sin: Math.sin(yaw), cos: Math.cos(yaw), h, a, b, variant: rng() };
}
function obstacle(k) {
  let o = obstacles.get(k);
  if (o === undefined) {
    o = makeObstacle(k);
    obstacles.set(k, o);
    if (obstacles.size > 600) obstacles.delete(obstacles.keys().next().value);
  }
  return o;
}

/** Every rock / root mat whose trail parameter lies in [s0, s1). Read-only objects. */
export function trailObstacles(s0, s1, out = []) {
  for (let k = Math.floor(s0 / OB_SEG); k * OB_SEG < s1; k++) {
    const o = obstacle(k);
    if (o && o.s >= s0 && o.s < s1) out.push(o);
  }
  return out;
}

/**
 * Height of the rock or root under (x, z) above the ground, 0 almost everywhere.
 * If `out` is given and something is there, out.ob is the obstacle.
 */
export function obstacleAt(x, z, out) {
  let best = 0;
  for (let k = Math.floor((z - 1.5) / OB_SEG), k1 = Math.floor((z + 1.5) / OB_SEG); k <= k1; k++) {
    const o = obstacle(k);
    if (!o) continue;
    const ex = x - o.x;
    const ez = z - o.z;
    const u = (ex * o.sin + ez * o.cos) / o.a; // along the obstacle
    const w = (ex * o.cos - ez * o.sin) / o.b; // across it
    if (u <= -1 || u >= 1 || w <= -1 || w >= 1) continue;
    // rocks are domes; root mats are a flat-topped strip right across the tread
    const y = o.h * (1 - u * u) * (o.type === 'root' ? 1 - w * w * w * w : 1 - w * w);
    if (y > best) {
      best = y;
      if (out) out.ob = o;
    }
  }
  return best;
}

/** Each drop whose lip lies in [s0, s1): { s (the lip), h (how far the tread falls) }. */
export function trailDrops(s0, s1, out = []) {
  for (let k = Math.floor((s0 - DROP_LIP) / DROP_PERIOD); ; k++) {
    const s = k * DROP_PERIOD + DROP_LIP;
    if (s >= s1) break;
    const h = dropGate(s) * DROP_HEIGHT;
    if (s >= s0 && h > 0.05) out.push({ s, h });
  }
  return out;
}

// --- Sharp bends and their warning signs ---------------------------------------------
// A sharp bend is one the tyre cannot hold at the board's own speed limit: with 6 m/s^2 of
// grip on the tread (physics.js A_LAT_TRAIL) the tightest circle at pushback speed (22 mph,
// V_PUSHBACK) is 16.1 m. Tighter than that over a few metres of trail and a rider has to
// slow down or run wide, so a sign stands a few seconds before it. tests/signs.test.mjs
// holds these numbers to the physics. The ordinary trail's bends are 15 m and wider, so only
// its very tightest are signed (about one in 3 km of trail); a mountain's hairpins all are (five in a km).
export const SIGN_RADIUS = 16.5; // m: a bend tighter than this (mean over BEND_WINDOW) is sharp and gets a sign
export const HAIRPIN_RADIUS = 12; // m: tighter than this it is a hairpin (the sign carries chevrons)
export const SIGN_LEAD = 30; // m of trail from the sign to where the bend begins (3 s at 22 mph)
export const SIGN_OFFSET = 1.8; // m from the centre line to the post: clear of the 0.8 m tread and the riding line, and far enough out to show past the riders ahead
export const SIGN_POST_RADIUS = 0.06;
const BEND_WINDOW = 6; // m of trail the bend's radius is measured over: a kink shorter than this is not a corner
const BEND_MERGE = SIGN_LEAD + 5; // bends closer together than this are one corner with one sign
const SIGN_SLIDE = [0, -2.5, 2.5, -5, 5, -7.5, 7.5, 10, 12.5, 15]; // other leads to try when the spot is taken
const SIGN_CHUNK = PLACE_PERIOD; // bends are found a chunk of the trail parameter at a time...
const SIGN_MARGIN = 120; // ...looking this far beyond both ends, so one on a boundary is neither doubled nor lost
const SIGN_STEP = 0.25; // on a grid of the trail parameter that is the same whichever chunk asks
const signChunks = new Map();

/** The trail parameter `dist` metres of trail on from s, in half-metre steps (trailAhead takes at most eight). */
function alongTrail(s, dist) {
  const n = Math.ceil(Math.abs(dist) / 0.5);
  for (let i = 0; i < n; i++) {
    const dx = trailDX(s);
    s += dist / n / Math.sqrt(1 + dx * dx);
  }
  return s;
}
/** Mean curvature (1/m) over BEND_WINDOW metres of trail about s: positive where the trail turns toward +x. */
function bendCurvature(s) {
  return (Math.atan(trailDX(trailAhead(s, BEND_WINDOW / 2))) - Math.atan(trailDX(trailAhead(s, -BEND_WINDOW / 2)))) / BEND_WINDOW;
}
/** Where a sign for a bend may stand `lead` metres before it, d metres to the +x side of the centre line; or null. */
function signSpot(bend, lead, d) {
  const s = alongTrail(bend.s0, -lead);
  const dx = trailDX(s);
  const inv = 1 / Math.sqrt(1 + dx * dx);
  const x = trailX(s) + inv * d;
  const z = s - dx * inv * d;
  // really beside this stretch of tread: not where another leg of a switchback comes by
  nearestTrail(x, z, _snt);
  if (Math.abs(Math.abs(_snt.d) - SIGN_OFFSET) > 0.15 || Math.abs(_snt.s - s) > 1) return null;
  if (waterAt(x, z) < 3 || cabinDistance(x, z) < 9) return null; // not in the water or on its bank, nor in the cabin's yard
  const p = placeNear(s);
  if (p) {
    if (p.type === 'mountain' && Math.hypot(x - p.lx, z - p.lz) < 18) return null; // the lookout has its own furniture
    const br = bridgeOf(p);
    if (br && s > br.sA - 4 && s < br.sB + 4) return null;
  }
  // The board faces back down the trail at whoever is coming, turned a little toward the tread.
  // (x, z) is the foot of the post; the face looks along (sin yaw, cos yaw).
  return { s, x, z, yaw: Math.atan(dx) + Math.PI + 0.2 * Math.sign(d), dir: bend.dir, severity: bend.severity, side: Math.sign(d), lead, bend };
}
function makeSignChunk(c) {
  // every run of the grid where the trail is tighter than SIGN_RADIUS
  const runs = [];
  let run = null;
  const i0 = Math.round((c * SIGN_CHUNK - SIGN_MARGIN) / SIGN_STEP);
  const i1 = Math.round(((c + 1) * SIGN_CHUNK + SIGN_MARGIN) / SIGN_STEP);
  for (let i = Math.max(i0, 0); i <= i1; i++) {
    const s = i * SIGN_STEP;
    const k = bendCurvature(s);
    if (Math.abs(k) > 1 / SIGN_RADIUS) {
      if (!run) runs.push((run = { s0: s, s1: s, apex: s, k: 0, turn: 0 }));
      run.s1 = s;
      if (Math.abs(k) > Math.abs(run.k)) {
        run.k = k;
        run.apex = s;
      }
    } else run = null;
  }
  // runs close together are one corner: the sign tells of the first, and of the tightest
  const bends = [];
  let last = null;
  for (const r of runs) {
    if (last && trailLength(last.s1, r.s0) < BEND_MERGE) {
      last.s1 = r.s1;
      if (Math.abs(r.k) > 1 / last.radius) {
        last.radius = 1 / Math.abs(r.k);
        last.apex = r.apex;
      }
      continue;
    }
    // The trail runs toward +z, and seen from behind +x is on the LEFT (physics.js: increasing
    // yaw turns left), so a bend toward +x is a left-hander. Pinned by tests/signs.test.mjs.
    bends.push((last = { s0: r.s0, s1: r.s1, apex: r.apex, radius: 1 / Math.abs(r.k), dir: r.k > 0 ? 'left' : 'right', severity: 'sharp' }));
  }
  const chunk = { bends: [], signs: [] };
  for (const b of bends) {
    if (b.s0 < c * SIGN_CHUNK || b.s0 >= (c + 1) * SIGN_CHUNK) continue; // a bend belongs to the chunk it begins in
    if (b.radius < HAIRPIN_RADIUS) b.severity = 'hairpin';
    chunk.bends.push(b);
    // on the outside of the bend, where the eye is already going; failing that, across the tread
    const outside = b.dir === 'left' ? -SIGN_OFFSET : SIGN_OFFSET;
    let sign = null;
    for (const d of [outside, -outside]) {
      for (const slide of SIGN_SLIDE) if ((sign = signSpot(b, SIGN_LEAD + slide, d))) break;
      if (sign) break;
    }
    if (sign && sign.s > 2) chunk.signs.push(sign); // (nothing behind the start line)
  }
  return chunk;
}
/**
 * Tutorial signs by the start line (the owner: "add signs at the start of the trail like that to
 * intro the controls and then one by a rock to show how to bonk"): the same brown and white park
 * signs, saying LEAN, STEER and JUMP, then BONK a few metres before the first rock on the tread.
 * `before` is metres of trail before that rock, so they follow it if the obstacles change; `side`
 * is which side of the tread (+1: the +x side, the rider's LEFT heading +z). They warn of no bend
 * and are not in trailSigns / trailBends (the real ones the tests hold to the geometry); the
 * drawing, the posts and the plants' clearance include them.
 */
export const TUTORIAL_SIGNS = [
  // 32 m of trail between one and the next (the owner: "have the signs be much further apart",
  // then "spread out some more": first 6.5 m, then 18 m)
  { kind: 'tut-lean', before: 109.5, side: -1 },
  { kind: 'tut-steer', before: 77.5, side: 1 },
  { kind: 'tut-jump', before: 45.5, side: -1 },
  { kind: 'tut-bonk', before: 13.5, side: 1 },
];
/** The BONK sign stands before this rock on the tread: the fourth (115 m, 12 cm; the first three are at 36, 61 and 74 m). */
const TUTORIAL_ROCK = 4;
/** The rock (not a root mat) lying on the tread that the BONK sign stands before: the TUTORIAL_ROCK-th. */
export function tutorialRock() {
  const t = { s: 0, d: 0 };
  let n = 0;
  for (const o of trailObstacles(0, 400)) {
    if (o.type !== 'rock') continue;
    nearestTrail(o.x, o.z, t);
    if (Math.abs(t.d) < TRAIL_HALF_WIDTH && ++n === TUTORIAL_ROCK) return o;
  }
  return null;
}
let tutorial = null;
let tutorialReach = -Infinity; // world z beyond which no tutorial post stands (with a margin)
export function tutorialSigns() {
  if (!tutorial) {
    tutorial = [];
    const rock = tutorialRock();
    for (const f of rock ? TUTORIAL_SIGNS : []) {
      const s = alongTrail(rock.s, -f.before);
      let g = null;
      for (const slide of [0, 1, -1, 2, -2, 3]) if ((g = signSpot({ s0: s, dir: null, severity: 'tutorial' }, slide, f.side * SIGN_OFFSET))) break;
      if (!g) continue;
      g.kind = f.kind;
      g.rock = rock;
      tutorial.push(g);
      tutorialReach = Math.max(tutorialReach, g.z + 8);
    }
  }
  return tutorial;
}
function signChunk(c) {
  let chunk = signChunks.get(c);
  if (!chunk) {
    chunk = makeSignChunk(c);
    signChunks.set(c, chunk);
    if (signChunks.size > 12) signChunks.delete(signChunks.keys().next().value);
  }
  return chunk;
}
/**
 * Each sharp bend that begins in [s0, s1): { s0, s1 (trail parameters where it begins and
 * ends), apex, radius (the tightest, m), dir: 'left' | 'right', severity: 'sharp' | 'hairpin' }.
 */
export function trailBends(s0, s1, out = []) {
  for (let c = Math.max(0, Math.floor(s0 / SIGN_CHUNK)); c * SIGN_CHUNK < s1; c++) {
    for (const b of signChunk(c).bends) if (b.s0 >= s0 && b.s0 < s1) out.push(b);
  }
  return out;
}
const SIGN_BACK = 60; // a sign stands this much of the trail parameter before its bend at the very most
/**
 * The warning sign of each sharp bend, for signs standing at trail parameters in [s0, s1):
 * { s, x, z (the foot of the post), yaw (its face looks along (sin yaw, cos yaw)), dir (the
 * way the bend goes), severity, side (+1: the post is on the +x side of the tread), lead
 * (metres of trail to the bend), bend }. Read-only objects, in order along the trail.
 */
export function trailSigns(s0, s1, out = []) {
  for (let c = Math.max(0, Math.floor(s0 / SIGN_CHUNK)); c * SIGN_CHUNK < s1 + SIGN_BACK; c++) {
    for (const g of signChunk(c).signs) if (g.s >= s0 && g.s < s1) out.push(g);
  }
  return out;
}
/** Distance from (x, z) to the nearest sign post (Infinity if none is within a few metres). */
export function signDistance(x, z) {
  let best = Infinity;
  if (tutorial === null) tutorialSigns();
  if (z < tutorialReach) for (const g of tutorial) best = Math.min(best, Math.hypot(g.x - x, g.z - z));
  const pz = pumpNear(z);
  if (pz && pumpSign(pz)) best = Math.min(best, Math.hypot(pz.sign.x - x, pz.sign.z - z));
  const steep = steepSignNear(z);
  if (steep) best = Math.min(best, Math.hypot(steep.x - x, steep.z - z));
  const long = longSignNear(z);
  if (long) best = Math.min(best, Math.hypot(long.x - x, long.z - z));
  const slow = slowSignNear(z);
  if (slow) best = Math.min(best, Math.hypot(slow.x - x, slow.z - z));
  const c0 = Math.max(0, Math.floor((z - 4) / SIGN_CHUNK));
  for (let c = c0; c * SIGN_CHUNK < z + 4 + SIGN_BACK; c++) {
    for (const g of signChunk(c).signs) {
      if (Math.abs(g.z - z) < 8) best = Math.min(best, Math.hypot(g.x - x, g.z - z));
    }
  }
  return best;
}
/**
 * The posts as something to run into: same contract as Forest.collide (null, or `out` filled
 * with the outward normal and depth for a circle at (x, z)).
 */
export function signCollide(x, z, radius, out) {
  if (tutorial === null) tutorialSigns();
  const pz = pumpNear(z);
  const steep = steepSignNear(z);
  for (const post of [pz && pumpSign(pz), steep, longSignNear(z), slowSignNear(z)]) {
    if (!post) continue;
    const ex = x - post.x;
    const ez = z - post.z;
    const rr = radius + SIGN_POST_RADIUS;
    const d2 = ex * ex + ez * ez;
    if (d2 < rr * rr) {
      const d = Math.sqrt(d2) || 1e-6;
      out.nx = ex / d;
      out.nz = ez / d;
      out.depth = rr - d;
      return out;
    }
  }
  if (z < tutorialReach) {
    for (const g of tutorial) {
      const ex = x - g.x;
      const ez = z - g.z;
      const rr = radius + SIGN_POST_RADIUS;
      const d2 = ex * ex + ez * ez;
      if (d2 >= rr * rr) continue;
      const d = Math.sqrt(d2) || 1e-6;
      out.nx = ex / d;
      out.nz = ez / d;
      out.depth = rr - d;
      return out;
    }
  }
  const c0 = Math.max(0, Math.floor((z - 1) / SIGN_CHUNK));
  for (let c = c0; c * SIGN_CHUNK < z + 1 + SIGN_BACK; c++) {
    for (const g of signChunk(c).signs) {
      const ex = x - g.x;
      const ez = z - g.z;
      const rr = radius + SIGN_POST_RADIUS;
      const d2 = ex * ex + ez * ez;
      if (d2 >= rr * rr) continue;
      const d = Math.sqrt(d2) || 1e-6;
      out.nx = ex / d;
      out.nz = ez / d;
      out.depth = rr - d;
      return out;
    }
  }
  return null;
}

// --- Landmarks -------------------------------------------------------------------------
// Things people built that you can see from a long way off (the owner: "Some more things like
// a tv tower, etc as well"). One stands in every half slot of the place rotation that has
// room for it:
//   on a mountain's crest          a TV tower (the showpiece: a guyed lattice mast in a fenced compound)
//   in a meadow                    a red barn with a silo and a paddock
//   between stream and lake        a power line crossing the trail (lattice pylons, a cut through the forest)
//   between lake and cabin         a fire lookout (a cab on timber legs, stairs up through them)
//   between cabin and river        wind turbines on the higher ground to one side
//   between river and meadow       an old water tower on stilts (also at 260 m, before the first meadow)
// The two gaps beside a mountain stay empty: its zone fills its slot. Like a place, a landmark
// is a record of numbers that everything reads: groundHeight levels its pad, treeDensity
// clears round it, landmarkCollide is what a board runs into, world/landmarks.js draws it.
// Rules: nothing nearer the centre line than LANDMARK_CLEAR, a pad's influence ends before the
// tread (the riding surface is untouched), never in water, a cabin's yard, a lookout or the
// first LANDMARK_START metres (the tutorial signs).
export const LANDMARK_PERIOD = PLACE_PERIOD / 2; // half slots: even = the place itself, odd = the gap after it
export const LANDMARK_START = 150; // world z before which no part of a landmark stands
export const LANDMARK_CLEAR = 3; // m from the centre line to the nearest solid part of any landmark
const GAP_LANDMARK = [null, null, 'powerline', 'firetower', 'turbines', 'watertower']; // by the place before the gap (PLACE_ORDER)
export const TV_HEIGHT = 154; // mast and antenna, above its pad
const landmarks = new Map();
const _lnt = { s: 0, d: 0 };
let siting = 0;

/** How much the ground varies over a disc of radius r about (x, z). */
function groundSpread(x, z, r) {
  let lo = Infinity;
  let hi = -Infinity;
  for (const k of [0.5, 1]) {
    for (let a = 0; a < 8; a++) {
      const h = groundHeight(x + Math.cos(a * 0.7854 + k) * r * k, z + Math.sin(a * 0.7854 + k) * r * k);
      lo = Math.min(lo, h);
      hi = Math.max(hi, h);
    }
  }
  return hi - lo;
}
/** May something of radius r stand at (x, z)? Not near water, a cabin, a mountain (unless told) or the start. */
function landmarkRoom(x, z, r, onMountain = false) {
  if (z - r < LANDMARK_START) return false;
  if (waterAt(x, z) < r + 5 || cabinDistance(x, z) < r + 16) return false;
  return onMountain || (!mountainAt(z - r) && !mountainAt(z + r));
}
/** A spot `d` metres to the +x side of the trail at parameter s, facing the trail; or null if it will not do. */
function landmarkSite(s, d, r, spread) {
  const dx = trailDX(s);
  const inv = 1 / Math.sqrt(1 + dx * dx);
  const x = trailX(s) + inv * d;
  const z = s - dx * inv * d;
  nearestTrail(x, z, _lnt);
  if (Math.abs(Math.abs(_lnt.d) - Math.abs(d)) > 1.5) return null; // the trail comes closer somewhere else
  if (!landmarkRoom(x, z, r) || groundSpread(x, z, r) > spread) return null;
  return { s: _lnt.s, x, z, y: groundHeight(x, z), yaw: Math.atan2(trailX(_lnt.s) - x, _lnt.s - z), side: Math.sign(d), dist: Math.abs(_lnt.d) };
}
/** Local (lx to the right, lz toward the trail) to world, for a record with x, z, yaw. */
export function landmarkPoint(lm, lx, lz, out = [0, 0]) {
  const c = Math.cos(lm.yaw);
  const s = Math.sin(lm.yaw);
  out[0] = lm.x + lx * c + lz * s;
  out[1] = lm.z - lx * s + lz * c;
  return out;
}
const lmCircle = (lm, lx, lz, r) => {
  const [x, z] = landmarkPoint(lm, lx, lz);
  lm.solids.push({ x, z, r });
};
const lmBox = (lm, lx, lz, hw, hd) => {
  const [x, z] = landmarkPoint(lm, lx, lz);
  lm.solids.push({ x, z, hw, hd, yaw: lm.yaw });
};

/** How far a solid (a circle, or a box sampled along its edges) stands from the trail's centre line. */
export function solidClearance(o) {
  if (o.r !== undefined) return Math.abs(nearestTrail(o.x, o.z, _lnt).d) - o.r;
  const sn = Math.sin(o.yaw);
  const cs = Math.cos(o.yaw);
  let best = Infinity;
  for (let a = -1; a <= 1; a += 0.25) {
    for (const [lx, lz] of [[a * o.hw, -o.hd], [a * o.hw, o.hd], [-o.hw, a * o.hd], [o.hw, a * o.hd]]) {
      best = Math.min(best, Math.abs(nearestTrail(o.x + lx * cs + lz * sn, o.z - lx * sn + lz * cs, _lnt).d));
    }
  }
  return best;
}

function makeLandmark(j) {
  if (j < 1) return null;
  const k = j >> 1;
  const rng = makeRng(hash2i(j, 9151, SEED));
  const place = placeAt(k);
  let lm = null;
  if (j % 2 === 0) {
    if (!place) return null;
    if (place.type === 'mountain') lm = makeTvTower(place, rng);
    else if (place.type === 'meadow') {
      // a barn out in the field, its doors toward the trail
      const side = rng() < 0.5 ? -1 : 1;
      const along = (rng() - 0.5) * place.half * 0.5;
      const off = 27 + rng() * 7;
      for (const [sd, sl] of [[side, 0], [-side, 0], [side, 20], [-side, 20], [side, -20], [-side, -20]]) {
        if ((lm = landmarkSite(place.s0 + along + sl, sd * off, 13, 3))) break;
      }
      if (lm) {
        lm.type = 'barn';
        lm.height = 9.4;
        lm.w = 8; // across the front
        lm.d = 12; // front to back
        lm.silo = { lx: -(lm.w / 2 + 2.3), lz: -2.5, r: 1.7, h: 11.5 };
        lm.paddock = { x0: lm.w / 2, x1: lm.w / 2 + 11, z0: -lm.d / 2, z1: lm.d / 2 - 1 }; // a rail fence on three sides, the barn's wall the fourth
        lm.pad = [10, 17];
        lm.clear = [{ x: lm.x, z: lm.z, r: 15, soft: 8 }];
        lm.solids = [];
        lmBox(lm, 0, 0, lm.w / 2 + 0.1, lm.d / 2 + 0.1);
        lmCircle(lm, lm.silo.lx, lm.silo.lz, lm.silo.r);
        const p = lm.paddock;
        lmBox(lm, (p.x0 + p.x1) / 2, p.z0, (p.x1 - p.x0) / 2, 0.08);
        lmBox(lm, (p.x0 + p.x1) / 2, p.z1, (p.x1 - p.x0) / 2, 0.08);
        lmBox(lm, p.x1, (p.z0 + p.z1) / 2, 0.08, (p.z1 - p.z0) / 2);
      }
    }
  } else {
    const type = GAP_LANDMARK[(((k - 1) % 6) + 6) % 6];
    if (!type) return null;
    const sw = swOfSlot(k);
    if (sw >= 0 && Math.abs(j * LANDMARK_PERIOD - swMiddle(sw)) < SW_HALF - 60) return null; // a Sidewinder has its hillside to itself
    const s = (j * LANDMARK_PERIOD) + (rng() - 0.5) * 40;
    const side = rng() < 0.5 ? -1 : 1;
    if (type === 'powerline') lm = makePowerLine(s, side, rng);
    else if (type === 'turbines') lm = makeTurbines(s, rng);
    else {
      const off = 19 + rng() * 4;
      for (const sl of [0, 15, -15, 30, -30, 45, -45, 60, -60]) {
        for (const sd of [side, -side]) if ((lm = landmarkSite(s + sl, sd * off, 8, 2.2))) break;
        if (lm) break;
      }
      if (lm) {
        lm.type = type;
        lm.pad = [4.6, 8];
        lm.clear = [{ x: lm.x, z: lm.z, r: 14, soft: 10 }];
        // ...and open ground along the trail either way: a tower 18 m tall fits in the picture
        // from 60 m back, not from beside it, and the forest would hide it until then
        lm.field = { s: lm.s, side: lm.side, half: 60, ramp: 35, d0: -7, d1: lm.dist + 12 };
        lm.reach = 110;
        lm.solids = [];
        if (type === 'firetower') {
          lm.height = 19.5;
          lm.floor = 13; // the cab's floor
          lm.foot = 2.8; // half the spacing of the legs at the ground...
          lm.neck = 1.9; // ...and under the cab
          for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) lmCircle(lm, a * lm.foot, b * lm.foot, 0.2);
        } else {
          lm.height = 17.5;
          lm.floor = 10.5; // the underside of the tank
          lm.ring = 2.5; // radius of the ring of six legs
          lm.tank = 2.9; // radius of the tank
          for (let i = 0; i < 6; i++) lmCircle(lm, Math.cos((i * Math.PI) / 3) * lm.ring, Math.sin((i * Math.PI) / 3) * lm.ring, 0.18);
          lmCircle(lm, 0, 0, 0.2);
        }
      }
    }
  }
  if (!lm) return null;
  lm.j = j;
  lm.reach = lm.reach || 26; // nothing of it (pad, clearing, solids) lies further than this from (x, z)
  // nothing solid may stand on or beside the tread, whatever the layout did
  for (const o of lm.solids) if (solidClearance(o) < LANDMARK_CLEAR) return null;
  return lm;
}

/** The TV tower on a mountain: on the level crest, beside the tread, well away from the lookout. */
function makeTvTower(p, rng) {
  // the flattest spot on the crest that is 17 to 19 m from the tread and out of the lookout's way
  let best = null;
  for (let dz = -24; dz <= 24; dz += 3) {
    for (let x = p.xc - 111; x <= p.xc + 111; x += 3) {
      const z = p.s0 + dz;
      const d = Math.abs(nearestTrail(x, z, _lnt).d);
      if (d < 17 || d > 19 || Math.hypot(x - p.lx, z - p.lz) < 55) continue;
      const spread = groundSpread(x, z, 13);
      if (!best || spread < best.spread) best = { x, z, spread, s: _lnt.s, dist: d };
    }
  }
  if (!best || best.spread > 2.5) return null;
  const lm = { type: 'tvtower', s: best.s, x: best.x, z: best.z, y: groundHeight(best.x, best.z), dist: best.dist, side: Math.sign(best.x - trailX(best.s)) || 1 };
  lm.yaw = Math.atan2(trailX(lm.s) - lm.x, lm.s - lm.z);
  lm.height = TV_HEIGHT;
  lm.mast = 140; // the lattice; the antenna stands on it
  lm.half = 8; // the fenced compound, a square about the mast
  lm.hut = { lx: 4.3, lz: -3.6, hw: 1.7, hd: 2.3, h: 2.7 };
  lm.pad = [11.6, 14.6];
  lm.clear = [{ x: lm.x, z: lm.z, r: 13, soft: 5 }];
  lm.solids = [];
  lmBox(lm, 0, lm.half, lm.half, 0.08);
  lmBox(lm, 0, -lm.half, lm.half, 0.08);
  lmBox(lm, lm.half, 0, 0.08, lm.half);
  lmBox(lm, -lm.half, 0, 0.08, lm.half);
  lmCircle(lm, 0, 0, 1.6);
  lmBox(lm, lm.hut.lx, lm.hut.lz, lm.hut.hw, lm.hut.hd);
  // Guy wires: three levels to three anchors 120 degrees apart, turned so that no anchor
  // stands near a leg of the trail (the switchbacks pass on several sides).
  lm.guyLevels = [45, 90, 132];
  let room = -1;
  for (let i = 0; i < 12; i++) {
    const t = (i * Math.PI) / 18;
    const set = [];
    let near = Infinity;
    for (let g = 0; g < 3; g++) {
      // each anchor may step a little aside or in or out to find room
      let pick = null;
      for (const R of [52, 45, 59]) {
        for (const w of [0, 0.2, -0.2]) {
          const a = t + w + (g * 2 * Math.PI) / 3;
          const x = lm.x + Math.cos(a) * R;
          const z = lm.z + Math.sin(a) * R;
          const d = Math.min(8, Math.abs(nearestTrail(x, z, _lnt).d));
          if (!pick || d > pick.d) pick = { x, z, d };
        }
      }
      near = Math.min(near, pick.d);
      set.push(pick);
    }
    if (near > room) {
      room = near;
      lm.anchors = set;
    }
  }
  for (const a of lm.anchors) {
    a.y = groundHeight(a.x, a.z);
    lm.solids.push({ x: a.x, z: a.z, r: 0.7 });
  }
  lm.reach = 62;
  return lm;
}

const PYLON_SPAN = 125;
/**
 * A power line crossing the trail: four pylons on a straight line and the cut through the
 * forest under it. The line is laid through two points: where it crosses the tread, and a
 * pylon standing `off` metres beside the trail `ahead` metres further on. So it crosses at a
 * slant, the tread runs in the cut for 60 m or so, and a rider looks along the cut at a pylon
 * beside the trail ahead with the wires swooping over. (Square on, the cut was a gap passed
 * in two seconds with the pylons out of the picture; laid at a set angle to the trail's
 * bearing at the crossing it was no better, because that bearing swings 20 degrees either
 * way with the trail's wiggles.)
 */
function makePowerLine(s, side, rng) {
  const off0 = 21 + rng() * 5;
  for (const [sd, ahead, off, sl] of [[side, 40, off0, 0], [-side, 40, off0, 0], [side, 40, off0, 30], [-side, 40, off0, 30], [side, 40, off0, -30], [-side, 40, off0, -30], [side, 30, 30, 0], [-side, 30, 30, 0], [side, 25, 38, 0], [-side, 25, 38, 0], [side, 25, 38, 30], [-side, 25, 38, -30]]) {
    const cx = trailX(s + sl);
    const cz = s + sl;
    const sp = alongTrail(cz, ahead);
    const dxp = trailDX(sp);
    const inv = 1 / Math.sqrt(1 + dxp * dxp);
    const px = trailX(sp) + inv * sd * off;
    const pz = sp - dxp * inv * sd * off;
    const near = Math.hypot(px - cx, pz - cz); // along the line from the crossing to the pylon ahead
    const h = Math.atan2(px - cx, pz - cz);
    const ux = Math.sin(h);
    const uz = Math.cos(h);
    const pylons = [];
    let ok = true;
    for (let i = -2; i <= 1 && ok; i++) {
      const t = near + i * PYLON_SPAN;
      const x = cx + ux * t;
      const z = cz + uz * t;
      ok = landmarkRoom(x, z, 5) && Math.abs(nearestTrail(x, z, _lnt).d) > 14;
      pylons.push({ x, z, y: groundHeight(x, z), t });
    }
    if (!ok) continue;
    const lm = { type: 'powerline', s: cz, x: cx, z: cz, y: groundHeight(cx, cz), yaw: h, side: sd, height: 31 };
    lm.dist = Math.abs(nearestTrail(pylons[2].x, pylons[2].z, _lnt).d); // the pylon just ahead of the crossing
    lm.pylons = pylons;
    lm.line = { x: cx, z: cz, ux, uz, t0: pylons[0].t, t1: pylons[pylons.length - 1].t };
    // each span sags as far as the ground under it allows
    lm.arms = [[20.5, 6.4], [25, 5]]; // cross-arms: height above the pylon's foot, half length
    lm.hang = 1.3; // the insulators hang this far below an arm
    lm.sags = [];
    for (let i = 0; i + 1 < pylons.length; i++) {
      const p = pylons[i];
      const q = pylons[i + 1];
      let sag = 6.5;
      for (let u = 0.1; u < 0.95; u += 0.1) {
        const top = p.y + (q.y - p.y) * u + lm.arms[0][0] - lm.hang;
        const room = top - groundHeight(p.x + (q.x - p.x) * u, p.z + (q.z - p.z) * u) - 9; // keep 9 m clear
        sag = Math.min(sag, Math.max(1, room / (4 * u * (1 - u))));
      }
      lm.sags.push(sag);
    }
    lm.clear = pylons.map((p) => ({ x: p.x, z: p.z, r: 5, soft: 4 }));
    lm.cut = [14, 24]; // the cut through the forest under the line: bare within the first, whole forest beyond the second
    lm.solids = [];
    for (const p of pylons) for (const [e, f] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) lm.solids.push({ x: p.x + (uz * e + ux * f) * 2.9, z: p.z + (-ux * e + uz * f) * 2.9, r: 0.25 });
    lm.reach = 2 * PYLON_SPAN + near + 25;
    return lm;
  }
  return null;
}
/** Height of a conductor above the foot line of span i at fraction u along it: arm is an entry of lm.arms. */
export function powerLineHeight(lm, i, u, arm = lm.arms[0]) {
  const p = lm.pylons[i];
  const q = lm.pylons[i + 1];
  return p.y + (q.y - p.y) * u + arm[0] - lm.hang - 4 * lm.sags[i] * u * (1 - u);
}

/**
 * Three wind turbines in a row along the trail, on the higher ground to one side of it, and
 * the open hillside they stand on: the forest is cleared from the trail out past the masts
 * (lm.field), or nobody riding by would ever see them.
 */
function makeTurbines(s, rng) {
  const mean = (sd) => baseHeight(trailX(s) + sd * 75, s) + baseHeight(trailX(s - 80) + sd * 75, s - 80) + baseHeight(trailX(s + 80) + sd * 75, s + 80);
  const side = mean(1) >= mean(-1) ? 1 : -1;
  const masts = [];
  let far = 0;
  for (const dz of [-92, 0, 92]) {
    const z = s + dz + (rng() - 0.5) * 16;
    const off = 52 + rng() * 20;
    const x = trailX(z) + side * off * Math.sqrt(1 + trailDX(z) * trailDX(z));
    const spin = 0.5 + rng() * 0.25; // radians a second
    const phase = rng() * 6.283;
    const turn = (rng() - 0.5) * 0.3; // each faces the wind a little differently
    if (!landmarkRoom(x, z, 8) || Math.abs(nearestTrail(x, z, _lnt).d) < 40) continue;
    far = Math.max(far, off);
    masts.push({ x, z, y: groundHeight(x, z), spin, phase, turn });
  }
  if (masts.length < 2) return null;
  const mid = masts[masts.length >> 1];
  const lm = { type: 'turbines', s, x: mid.x, z: mid.z, y: mid.y, yaw: 0, side, dist: Math.abs(nearestTrail(mid.x, mid.z, _lnt).d), height: 68 };
  lm.masts = masts;
  lm.hub = 46;
  lm.blade = 22;
  lm.clear = masts.map((m) => ({ x: m.x, z: m.z, r: 6, soft: 6 }));
  lm.field = { s, side, half: 125, ramp: 40, d0: -16, d1: far + 26 }; // open ground: along the trail, and from a little across it out past the masts
  lm.solids = masts.map((m) => ({ x: m.x, z: m.z, r: 1.9 }));
  lm.reach = 215;
  return lm;
}

/** The landmark of half slot j (see LANDMARK_PERIOD), or null. Read-only. */
export function landmarkAt(j) {
  let lm = landmarks.get(j);
  if (lm === undefined) {
    landmarks.set(j, null); // (while it is being sited the ground is the ground without it)
    siting++;
    lm = makeLandmark(j);
    siting--;
    landmarks.set(j, lm);
    if (landmarks.size > 48) landmarks.delete(landmarks.keys().next().value);
  }
  return lm;
}
/**
 * Every landmark standing at trail parameters in [s0, s1), in order: { j, type ('tvtower' |
 * 'barn' | 'powerline' | 'firetower' | 'turbines' | 'watertower'), s (the trail parameter it
 * stands beside), x, z, y (its foot), yaw (its front looks along (sin yaw, cos yaw), at the
 * trail), side, dist (m from the centre line), height, solids, ... }.
 */
export function trailLandmarks(s0, s1, out = []) {
  for (let j = Math.max(1, Math.floor(s0 / LANDMARK_PERIOD) - 1); (j - 1) * LANDMARK_PERIOD < s1; j++) {
    const lm = landmarkAt(j);
    if (lm && lm.s >= s0 && lm.s < s1) out.push(lm);
  }
  return out;
}
/** The ground with a landmark's pad levelled into it (called by groundHeight). */
function landmarkPad(x, z, h) {
  const j = Math.floor(z / LANDMARK_PERIOD);
  for (let i = j; i <= j + 1; i++) {
    // (while one is being sited no other is: siting samples the ground, and each would site the
    // next for ever. Pads are far too far apart for one to lie under another's samples.)
    let lm = landmarks.get(i);
    if (lm === undefined && !siting) lm = landmarkAt(i);
    if (!lm || !lm.pad) continue;
    const ex = x - lm.x;
    const ez = z - lm.z;
    const r1 = lm.pad[1];
    if (ex > r1 || ex < -r1 || ez > r1 || ez < -r1) continue;
    h += (lm.y - h) * (1 - smoothstep(lm.pad[0], r1, Math.sqrt(ex * ex + ez * ez)));
  }
  return h;
}
/** 0 where a landmark keeps the ground clear of trees (its yard, a power line's cut), 1 away from them all. */
export function landmarkOpen(x, z) {
  let open = 1;
  if (z < LANDMARK_START) return 1; // the start is as it was
  const j = Math.floor(z / LANDMARK_PERIOD);
  for (let i = j; i <= j + 1; i++) {
    const lm = landmarkAt(i);
    if (!lm) continue;
    const ex = x - lm.x;
    const ez = z - lm.z;
    if (ex * ex + ez * ez > (lm.reach + 20) * (lm.reach + 20)) continue;
    for (const c of lm.clear) open = Math.min(open, smoothstep(c.r, c.r + c.soft, Math.hypot(x - c.x, z - c.z)));
    if (lm.cut) {
      const l = lm.line;
      const t = (x - l.x) * l.ux + (z - l.z) * l.uz;
      if (t > l.t0 - 10 && t < l.t1 + 10) open = Math.min(open, smoothstep(lm.cut[0], lm.cut[1], Math.abs((x - l.x) * l.uz - (z - l.z) * l.ux)));
    }
    if (lm.field) {
      const f = lm.field;
      const along = win(z, f.s, f.half, f.ramp);
      if (along > 0) {
        const d = offTrail(x, z) * f.side;
        open = Math.min(open, 1 - along * smoothstep(f.d0 - 14, f.d0, d) * (1 - smoothstep(f.d1, f.d1 + 22, d)));
      }
    }
  }
  return open;
}
/** Distance from (x, z) to the nearest solid part of a landmark (negative inside one; Infinity if none is about). */
export function landmarkDistance(x, z) {
  let best = Infinity;
  const j = Math.floor(z / LANDMARK_PERIOD);
  for (let i = j; i <= j + 1; i++) {
    const lm = landmarkAt(i);
    if (!lm) continue;
    const ex = x - lm.x;
    const ez = z - lm.z;
    if (ex * ex + ez * ez > (lm.reach + 20) * (lm.reach + 20)) continue;
    if (lm.pad) best = Math.min(best, Math.sqrt(ex * ex + ez * ez) - lm.pad[0]); // nothing grows on a pad
    for (const o of lm.solids) {
      if (o.r !== undefined) best = Math.min(best, Math.hypot(x - o.x, z - o.z) - o.r);
      else {
        const sn = Math.sin(o.yaw);
        const cs = Math.cos(o.yaw);
        const lx = Math.abs((x - o.x) * cs - (z - o.z) * sn) - o.hw;
        const lz = Math.abs((x - o.x) * sn + (z - o.z) * cs) - o.hd;
        best = Math.min(best, lx > 0 && lz > 0 ? Math.hypot(lx, lz) : Math.max(lx, lz));
      }
    }
  }
  return best;
}
/**
 * A landmark's solid parts (walls, fences, legs, masts) as something to run into: same
 * contract as Forest.collide (null, or `out` filled with the outward normal and depth of the
 * deepest hit for a circle at (x, z)).
 */
export function landmarkCollide(x, z, radius, out) {
  let hit = null;
  const j = Math.floor(z / LANDMARK_PERIOD);
  for (let i = j; i <= j + 1; i++) {
    const lm = landmarkAt(i);
    if (!lm) continue;
    const ex = x - lm.x;
    const ez = z - lm.z;
    if (ex * ex + ez * ez > (lm.reach + 2) * (lm.reach + 2)) continue;
    for (const o of lm.solids) {
      const dx = x - o.x;
      const dz = z - o.z;
      if (o.r !== undefined) {
        const rr = radius + o.r;
        const d2 = dx * dx + dz * dz;
        if (d2 >= rr * rr) continue;
        const d = Math.sqrt(d2) || 1e-6;
        if (hit && rr - d <= out.depth) continue;
        out.nx = dx / d;
        out.nz = dz / d;
        out.depth = rr - d;
        hit = out;
      } else {
        // into the box's frame, and out through its nearest wall (as a cabin's)
        const sn = Math.sin(o.yaw);
        const cs = Math.cos(o.yaw);
        const lx = dx * cs - dz * sn;
        const lz = dx * sn + dz * cs;
        const px = o.hw + radius - Math.abs(lx);
        const pz = o.hd + radius - Math.abs(lz);
        if (px <= 0 || pz <= 0) continue;
        const depth = Math.min(px, pz);
        if (hit && depth <= out.depth) continue;
        const nxl = px < pz ? Math.sign(lx) || 1 : 0;
        const nzl = px < pz ? 0 : Math.sign(lz) || 1;
        out.nx = nxl * cs + nzl * sn;
        out.nz = -nxl * sn + nzl * cs;
        out.depth = depth;
        hit = out;
      }
    }
  }
  return hit;
}

// --- Vegetation fields ------------------------------------------------------------

/** -1..1: negative = conifer stands, positive = broadleaf / aspen groves. */
export function biome(x, z) {
  const b = nBiome(x / 310, z / 310) + 0.25 * nBiome(x / 90 + 50, z / 90);
  // (a Sidewinder's hillside is all conifers, and far below anything the noise reaches:
  // terrain.js reads that as granite and paints the ground pale)
  const g = granite(x, z);
  return g > 0 ? b + (GRANITE_BIOME - b) * g : b;
}
export const GRANITE_BIOME = -3;
/**
 * 0..1: how much (x, z) is a Sidewinder's hillside (Tahoe: tall pines standing apart on pale
 * decomposed granite, boulders, next to no undergrowth). 0 everywhere else.
 */
export function granite(x, z) {
  const m = mountainAt(z);
  return m && m.sw ? mtnBand(m, x, z) * ease(SW_CORE, SW_HALF, Math.abs(z - m.s0)) : 0;
}
/** 0..1 tree density; low values are sunny clearings / meadows. */
export function treeDensity(x, z) {
  const open = landmarkOpen(x, z) * pumpOpen(x, z) * longOpen(x, z); // a landmark's yard, a power line's cut, a pump track's clearing, a long steep's gully
  return open > 0 ? placeDensity(x, z) * open : 0;
}
function placeDensity(x, z) {
  const v = nDens(x / 120, z / 120) * 0.8 + nDens(x / 37 + 11, z / 37) * 0.2;
  let dens = 1 - smoothstep(0.42, 0.72, v);
  const p = placeNear(z);
  if (!p) return dens;
  if (p.type === 'meadow') {
    if (Math.abs(z - p.s0) > p.half + 50) return dens;
    // an open field: no trees for `radius` either side of the trail, with a ragged edge
    const edge = p.radius + 14 * nC(x / 23, z / 23 + p.seed);
    dens *= 1 - win(z, p.s0, p.half, 45) * (1 - smoothstep(edge, edge + 22, Math.abs(offTrail(x, z))));
  } else if (p.water !== undefined) {
    const sd = waterAt(x, z);
    if (sd < 14) dens *= smoothstep(2, 14, sd); // nothing grows in the water, little on the shore
    if (p.type === 'greatlake') {
      if (Math.hypot(x - p.island.x, z - p.island.z) < p.island.r) return sd > 4 ? 0.6 : 0; // the island always has its trees
      dens *= smoothstep(13, 26, Math.hypot(x - p.cabin.cx, z - p.cabin.cz)); // the cabin's clearing
      dens *= smoothstep(5, 9, Math.hypot(x - p.dock.x, z - p.dock.z)) * smoothstep(p.beach.r - 3, p.beach.r + 6, Math.hypot(x - p.beach.x, z - p.beach.z)); // nothing grows through the dock or on the sand
    }
  } else if (p.type === 'cabin') {
    dens *= smoothstep(13, 26, Math.hypot(x - p.cx, z - p.cz)); // the cabin's clearing
  } else if (p.type === 'sidewinder') {
    // Tahoe: tall pines standing well apart on open granite, all down the hillside
    dens *= 1 - 0.6 * granite(x, z);
  } else if (p.type === 'mountain') {
    const m = mountainAt(z);
    if (m) {
      // the forest thins as the face climbs and the crest is all but bare: you came up for the view
      const up = relief(x, z) / m.top;
      dens *= 1 - smoothstep(0.02, 0.55, up) * 0.94; // (open by a third of the way up: the legs above and below are part of the view)
      // the lookout, and nothing standing in the way of what it looks out over
      const out = (x - p.lx) * p.side;
      dens *= smoothstep(16, 38, Math.hypot(x - p.lx, z - p.lz)) * (out > 0 ? smoothstep(60, 110, Math.hypot(out, (z - p.lz) * 1.6)) : 1);
    }
  }
  return dens;
}
/** 0..1 how open (meadow-like) a spot is; drives grass + flowers. */
export function openness(x, z) {
  return (1 - treeDensity(x, z)) * (1 - 0.85 * granite(x, z)); // (open granite is not a meadow: grit, not grass)
}

// --- Berms and the pump track ----------------------------------------------------------
// (the owner: "Add a pump track section and some berms to ride up on corners", and then: a
// real BMX pump track is a closed circuit you lap over and over, pumping for speed.)
//
// A BERM is a banked wall of packed dirt on the outside of a bend. Its strength along the
// trail is a table of the trail parameter (signed: which side is the outside), built a chunk
// at a time from the trail's own curvature, so it rises and falls with the bend and cannot
// step; across the trail it is one profile of the distance from the centre line (nearestTrail's
// d: on the outside of a bend the nearest point is unique). groundHeight adds it, so the mesh,
// the physics (physics.js: the bank carries part of the turn) and the plants all have it.
//
// A PUMP TRACK is a zone after each mountain (see pumpTrail above for its line): rollers and a
// table-top on the tread, a berm on every bend, and beside its run-in a CIRCUIT, a closed
// oval of rollers and two berm turns that is tread like the trail's (groundHeight's out.d is
// the distance to the nearest tread of either).
const BERM_W = 2.7; // m from the centre line to the crest of the wall
const BERM_IN = 0.3; // the wall begins this far to the inside of the centre line
const BERM_BACK = 2.6; // m from the crest down the back to the ground
export const BERM_REACH = BERM_W + BERM_BACK; // nothing of a berm is further than this from the centre line
// m: the wall on every switchback of a Sidewinder. Lower than a pump track's 0.85: the ground beyond a
// hairpin falls away down the hillside, and a rider who overshot one at 8 m/s was thrown 1.6 m up off a
// 0.85 m crest and wiped out landing at five hairpins of 33 (0.7 m: two; 0.6 m: none, 1.0 m of air at most)
const SW_BERM = 0.6;
export const BERM_START = 130; // no berm before this (the tutorial signs' stretch stays as it was)
const BERM_K0 = 1 / 45; // a bend, for this purpose, is where the trail is tighter than 45 m
// The wall grows over BERM_RAMP metres of trail, starting BERM_LEAD before the bend does, and
// goes the same way after it. (It first rose with the curvature itself: a bend that tightens
// in 5 m then raised its wall in 5 m, and at 10 m/s that is a kicker: boards flew off it.)
const BERM_RAMP = 9;
const BERM_LEAD = 3;
const BERM_STEP = 0.5;
const BERM_CHUNK = 256; // m of the trail parameter per table
const BERM_MARGIN = 120; // ...scanned this far beyond both ends, so a bend on a boundary is whole from either side
const bermChunks = new Map();
let _bq = 0;
let _bh = 0;

/** The wall's cross-section: 0..1 of its height at dOut metres to the outside of the centre line. Leaves _bq. */
function bermProfile(dOut) {
  if (dOut <= -BERM_IN || dOut >= BERM_REACH) {
    _bq = 0;
    return 0;
  }
  if (dOut <= BERM_W) {
    _bq = (dOut + BERM_IN) / (BERM_W + BERM_IN);
    return _bq * _bq * (0.75 + 0.25 * (3 - 2 * _bq)); // (mostly a parabola, eased a little at the crest: the lip does not throw a rider)
  }
  const t = (dOut - BERM_W) / BERM_BACK;
  _bq = 1 + t;
  return 1 - t * t * (3 - 2 * t);
}
function signedCurvature(s) {
  const dx = trailDX(s);
  return (trailDX(s + 0.1) - trailDX(s - 0.1)) / 0.2 / Math.pow(1 + dx * dx, 1.5);
}
/** How high a bend's berm is built (0: none). `i` is the grid index of its apex, k its tightest curvature, turn its angle. */
function bermHeightFor(i, k, turn) {
  const s = i * BERM_STEP;
  if (s < BERM_START) return 0;
  if (pumpAt(s)) return 0.98; // every bend of a pump track
  const zone = mountainAt(s);
  if (zone) return zone.sw && Math.abs(s - zone.s0) < SW_CORE ? SW_BERM : 0; // a mountain's tread is level across by rule (tests/mountain.test.mjs), hairpins included; a Sidewinder's switchbacks are all berms
  // The ordinary trail: a real corner (25 degrees and more) tighter than 32 m. Four in five of
  // those under 24 m get one, a third of the wider ones: a feature every couple of hundred
  // metres, not a wall on every curve.
  if (k < 1 / 32 || turn < 0.44) return 0;
  const chance = k > 1 / 24 ? 0.8 : 0.35;
  if (hash2i(i, 3391, SEED) / 4294967296 >= chance) return 0;
  return 0.6 + 0.37 * smoothstep(1 / 32, 1 / 20, k);
}
/** 0 where no berm may stand whatever the bend: beside water, at a cabin, on a lookout, by a pump track's circuit. */
function bermAllowed(s) {
  const pz = pumpAt(s);
  if (pz) return smoothstep(PUMP_SPUR + 34, PUMP_SPUR + 46, pumpU(pz, s)); // (not beside the circuit)
  const zone = mountainAt(s);
  if (zone) return zone.sw ? 1 : 0;
  let a = 1;
  // ...fading out over the last metres before a mountain's zone or a pump track begins, so nothing is cut off square
  const k = Math.round(s / PLACE_PERIOD);
  if (isMountainSlot(k)) a = smoothstep(0, 12, Math.abs(s - k * PLACE_PERIOD) - MTN_HALF);
  const kp = Math.round((s - PUMP_OFF) / PLACE_PERIOD);
  if (isMountainSlot(kp) && pumpZone(kp)) a *= smoothstep(0, 12, Math.abs(kp * PLACE_PERIOD + PUMP_OFF - s));
  a *= 1 - Math.max(steepZone(s), longZone(s), rutZone(s), brushHold(s), slowCore(s)); // a steep drop, a long steep, a rut section, a brush run, a boulder garden or a split has the tread to itself
  const p = placeNear(s);
  return p && p.flat ? a * (1 - win(s, p.s0, p.flat[0] + 10, 30)) : a;
}
function makeBermChunk(c) {
  const n = BERM_CHUNK / BERM_STEP;
  const m = BERM_MARGIN / BERM_STEP;
  const i0 = c * n - m;
  const count = n + 2 * m + 1;
  const K = new Float32Array(count);
  const D = new Float32Array(count);
  for (let j = 0; j < count; j++) {
    const s = (i0 + j) * BERM_STEP;
    K[j] = signedCurvature(s);
    const dx = trailDX(s);
    D[j] = BERM_STEP * Math.sqrt(1 + dx * dx);
  }
  const chunk = { T: new Float32Array(n + 1), bends: [] };
  const U = new Float32Array(count); // metres of trail from the start of the scan
  for (let q = 1; q < count; q++) U[q] = U[q - 1] + (D[q - 1] + D[q]) / 2;
  let j = 0;
  while (j < count) {
    if (Math.abs(K[j]) <= BERM_K0) {
      j++;
      continue;
    }
    const sg = Math.sign(K[j]);
    let e = j;
    let peak = j;
    let turn = 0;
    while (e < count && K[e] * sg > BERM_K0) {
      if (K[e] * sg > K[peak] * sg) peak = e;
      turn += K[e] * sg * D[e];
      e++;
    }
    // (a run cut off by the edge of the scan is 120 m from this chunk: it has nothing to say here)
    if (j > 0 && e < count) {
      const k = Math.abs(K[peak]);
      const H = bermHeightFor(i0 + peak, k, turn);
      if (H > 0) {
        const u0 = U[j] - BERM_LEAD;
        const u1 = U[e - 1] + BERM_LEAD;
        let top = 0;
        for (let q = Math.max(0, j - 40); q < Math.min(count, e + 40); q++) {
          if (U[q] <= u0 || U[q] >= u1) continue;
          const t = q - m;
          const v = H * smoothstep(0, BERM_RAMP, U[q] - u0) * smoothstep(0, BERM_RAMP, u1 - U[q]) * bermAllowed((i0 + q) * BERM_STEP);
          // (added, not set: where an S turns the other way within a few metres the two walls' feet overlap)
          if (t >= 0 && t <= n) chunk.T[t] += -sg * v; // a bend toward +x has its outside on the -x side
          top = Math.max(top, v);
        }
        // +x is the rider's LEFT heading +z (physics.js), so a bend toward +x is a left-hander
        if (peak - m >= 0 && peak - m < n && top > 0.05) chunk.bends.push({ s0: (i0 + j) * BERM_STEP, s1: (i0 + e - 1) * BERM_STEP, apex: (i0 + peak) * BERM_STEP, radius: 1 / k, turn, dir: sg > 0 ? 'left' : 'right', outside: -sg, height: top });
      }
    }
    j = e;
  }
  return chunk;
}
function bermChunk(c) {
  let chunk = bermChunks.get(c);
  if (!chunk) {
    chunk = makeBermChunk(c);
    bermChunks.set(c, chunk);
    if (bermChunks.size > 24) bermChunks.delete(bermChunks.keys().next().value);
  }
  return chunk;
}
/** The berm at trail parameter s: its height in metres, signed by the side its wall stands on (+: the +x side). */
export function bermStrength(s) {
  const c = Math.floor(s / BERM_CHUNK);
  if (c < 0) return 0;
  const T = bermChunk(c).T;
  const f = (s - c * BERM_CHUNK) / BERM_STEP;
  const i = Math.min(Math.floor(f), T.length - 2);
  return T[i] + (T[i + 1] - T[i]) * (f - i);
}
/** Height of the berm at d metres from the centre line (nearestTrail's d) at parameter s. Leaves _bq, _bh. */
function bermAt(s, d) {
  const T = bermStrength(s);
  if (T === 0) return 0;
  const y = Math.abs(T) * bermProfile(T > 0 ? d : -d);
  if (y > 0) _bh = y;
  else _bq = 0;
  return y;
}
/**
 * Every bend with a berm whose apex lies in [s0, s1): { s0, s1 (where the bend begins and
 * ends), apex, radius (the tightest, m), turn (radians), dir: 'left' | 'right', outside (+1:
 * the wall is on the +x side), height (m at the crest) }.
 */
export function trailBerms(s0, s1, out = []) {
  for (let c = Math.max(0, Math.floor(s0 / BERM_CHUNK)); c * BERM_CHUNK < s1; c++) {
    for (const b of bermChunk(c).bends) if (b.apex >= s0 && b.apex < s1) out.push(b);
  }
  return out;
}

// The circuit: a stadium (two straights, two half circles) lying beside the pump track's run-in.
const CIRC_R = 7; // radius of the two berm turns (centre line)
const CIRC_STRAIGHT = 21; // length of each straight
const CIRC_ROLLERS = 3; // rollers on each straight
const CIRC_ROLLER_H = 0.4;
const CIRC_BERM = 1.0; // height of the turns' walls
const CIRC_RAMP = 9; // m over which a turn's wall grows, starting CIRC_LEAD before the turn does (see BERM_RAMP)
const CIRC_LEAD = 3.5;
const CIRC_PAD = 5.5; // the ground is the circuit's own out to this far outside the centre line...
const CIRC_BLEND = 10; // ...and back to the lie of the land over this
const CIRC_CLEAR = 9.5; // m the circuit's centre line keeps from the trail's
export const CIRCUIT_LAP = 2 * CIRC_STRAIGHT + 2 * Math.PI * CIRC_R; // metres round
const _cnt = { s: 0, d: 0 };
let _cd = Infinity; // distance to the circuit's tread (or its spur) at the last point looked at
let _cspur = Infinity; // ...to the spur alone
let _cw = 0; // ...and how much of the ground there is the circuit's (0..1)
let _ca = 0; // (circuitEval) signed distance from the centre line, + outside the loop
let _ct = 0; // ...metres round the lap
let _cturn = 0; // ...0 on a straight, rising to 1 in a turn
let _cs = -1; // ...metres along the straight, or -1 in a turn
function circuitEval(c, x, z) {
  const ex = x - c.x;
  const ez = z - c.z;
  const a = ex * c.tx + ez * c.tz;
  const b = ex * c.nx + ez * c.nz;
  const hs = CIRC_STRAIGHT / 2;
  if (a >= -hs && a <= hs) {
    _ca = Math.abs(b) - CIRC_R;
    _cturn = smoothstep(-CIRC_LEAD, CIRC_RAMP - CIRC_LEAD, -Math.min(hs - a, hs + a)); // (the walls begin on the straights' last metres)
    if (b < 0) {
      _cs = a + hs;
      _ct = _cs;
    } else {
      _cs = hs - a;
      _ct = CIRC_STRAIGHT + Math.PI * CIRC_R + _cs;
    }
    return;
  }
  const end = a > 0 ? 1 : -1;
  const ea = Math.abs(a) - hs;
  _ca = Math.hypot(ea, b) - CIRC_R;
  const arc = CIRC_R * (Math.atan2(end * b, ea) + Math.PI / 2); // from the straight it leaves
  _cs = -1;
  _ct = (end > 0 ? CIRC_STRAIGHT : 2 * CIRC_STRAIGHT + Math.PI * CIRC_R) + arc;
  _cturn = smoothstep(-CIRC_LEAD, CIRC_RAMP - CIRC_LEAD, arc) * smoothstep(-CIRC_LEAD, CIRC_RAMP - CIRC_LEAD, Math.PI * CIRC_R - arc);
}
/** The point on the circuit's centre line t metres round the lap: writes out.x, out.z, out.yaw (the way the lap goes). */
export function circuitPoint(c, t, out = {}) {
  t = mod(t, CIRCUIT_LAP);
  const hs = CIRC_STRAIGHT / 2;
  const turn = Math.PI * CIRC_R;
  let a;
  let b;
  let ha; // heading in the circuit's own frame: components along a and b
  let hb;
  if (t < CIRC_STRAIGHT) [a, b, ha, hb] = [t - hs, -CIRC_R, 1, 0];
  else if (t < CIRC_STRAIGHT + turn) {
    const f = (t - CIRC_STRAIGHT) / CIRC_R - Math.PI / 2;
    [a, b, ha, hb] = [hs + CIRC_R * Math.cos(f), CIRC_R * Math.sin(f), -Math.sin(f), Math.cos(f)];
  } else if (t < 2 * CIRC_STRAIGHT + turn) [a, b, ha, hb] = [hs - (t - CIRC_STRAIGHT - turn), CIRC_R, -1, 0];
  else {
    const f = (t - 2 * CIRC_STRAIGHT - turn) / CIRC_R - Math.PI / 2;
    [a, b, ha, hb] = [-hs - CIRC_R * Math.cos(f), -CIRC_R * Math.sin(f), Math.sin(f), -Math.cos(f)];
  }
  out.x = c.x + a * c.tx + b * c.nx;
  out.z = c.z + a * c.tz + b * c.nz;
  out.yaw = Math.atan2(ha * c.tx + hb * c.nx, ha * c.tz + hb * c.nz);
  return out;
}
/** The circuit of pump zone p (sited the first time it is asked for), or null if there is no room for one. */
function circuitOf(p) {
  if (p.circuit !== undefined) return p.circuit;
  p.circuit = null; // (while it is sited the ground is the ground without it)
  const sJ = pumpS(p, PUMP_SPUR); // the spur leaves the run-in here
  const dx = trailDX(sJ);
  const inv = 1 / Math.sqrt(1 + dx * dx);
  const tx = dx * inv; // along the trail
  const tz = inv;
  const xJ = trailX(sJ);
  const hs = CIRC_STRAIGHT / 2;
  // every way it could lie (either side, three distances off, four along): the one that needs the least earth moved
  let best = null;
  const pt = {};
  for (const side of [p.side, -p.side]) {
    for (const off of [CIRC_CLEAR + CIRC_R, CIRC_CLEAR + CIRC_R + 3, CIRC_CLEAR + CIRC_R + 6]) {
      next: for (const fwd of [16, 20, 12, 24]) {
        // The +x side normal of the trail is (inv, -dx * inv). The circuit's own cross axis points
        // away from the trail, so its near straight (b = -R) is lapped the way the trail runs.
        const c = { p, sJ, xJ, zJ: sJ, side, tx, tz, nx: side * inv, nz: -side * dx * inv, x: xJ + tx * fwd + inv * side * off, z: sJ + tz * fwd - dx * inv * side * off };
        // Its ground is level (lapping a tilted oval is no fun: a neutral rider stalled on the uphill
        // straight and one with a little lean flew off the downhill turn), at the height of the tread
        // where the spur leaves it, so the spur is level too; the trail goes on at its own grade and
        // the ground between the two eases. (At the height of the tread abreast of its middle the
        // spur was a ramp of up to 2 m in 5.)
        const level = (c.level = pumpBase(p, sJ));
        let cut = Math.abs(groundHeight(c.x, c.z) - level);
        for (let t = 0; t < CIRCUIT_LAP; t += 2) {
          circuitPoint(c, t, pt);
          if (pt.z < p.a + PUMP_CIRCUIT[0] || pt.z > p.a + PUMP_CIRCUIT[1]) continue next;
          if (Math.abs(nearestTrail(pt.x, pt.z, _cnt).d) < CIRC_CLEAR) continue next;
          // (and a little way outside the lap, where the walls and the pad's edge are)
          cut = Math.max(cut, Math.abs(groundHeight(pt.x, pt.z) - level), Math.abs(groundHeight(pt.x + (pt.x - c.x) * 0.4, pt.z + (pt.z - c.z) * 0.4) - level));
        }
        if (best && cut >= best.cut - (side === p.side ? 0 : 0.25)) continue; // (the seeded side unless the other is clearly better)
        c.cut = cut;
        // the spur: from the trail to the near straight, slanting forward so it merges into the lap,
        // and meeting it in the trough after the first roller (clear of the turn's wall, which
        // begins on the straight's last metres: it first came in across that, a 0.3 m bank)
        const aJ = CIRC_STRAIGHT / CIRC_ROLLERS - hs;
        c.qx = c.x + aJ * tx - CIRC_R * c.nx;
        c.qz = c.z + aJ * tz - CIRC_R * c.nz;
        c.reach = hs + CIRC_R + CIRC_PAD + CIRC_BLEND + 1;
        c.lap = CIRCUIT_LAP;
        // where a friend waits while the player is in the circuit: on the trail, just past the spur
        c.wait = pumpS(p, PUMP_SPUR + 6);
        best = c;
      }
    }
  }
  return (p.circuit = best);
}
const segDistance = (x, z, x0, z0, x1, z1) => {
  const ux = x1 - x0;
  const uz = z1 - z0;
  const t = clamp(((x - x0) * ux + (z - z0) * uz) / (ux * ux + uz * uz), 0, 1);
  return Math.hypot(x - x0 - ux * t, z - z0 - uz * t);
};
/** What the circuit builds at the point circuitEval last looked at, above its level: rollers and berm walls. */
function circuitBuilt() {
  _bq = 0;
  let y = 0;
  if (_cs >= 0) {
    const L = CIRC_STRAIGHT / CIRC_ROLLERS;
    y = (CIRC_ROLLER_H / 2) * (1 - Math.cos((_cs * 2 * Math.PI) / L)) * (1 - smoothstep(ROLLER_SIDE[0], ROLLER_SIDE[1] + 0.4, Math.abs(_ca)));
  }
  const w = _cturn > 0 ? CIRC_BERM * _cturn * bermProfile(_ca) : 0;
  if (w > 0) _bh = w;
  else if (y > 0) {
    // (a roller's sides are packed dirt, as on the trail's)
    _bq = 0.5;
    _bh = y;
  } else _bq = 0;
  return y + w;
}
/** The ground with circuit c built into it. `ad` is the distance to the trail's centre line, whose tread is left alone. Leaves _cd. */
function circuitGround(c, x, z, h, ad) {
  _cd = _cspur = Infinity;
  _cw = 0;
  const ex = x - c.x;
  const ez = z - c.z;
  if (ex * ex + ez * ez > c.reach * c.reach) return h;
  circuitEval(c, x, z);
  const w = (_cw = (1 - smoothstep(CIRC_PAD, CIRC_PAD + CIRC_BLEND, _ca)) * smoothstep(2, 7.5, ad));
  _cspur = segDistance(x, z, c.xJ, c.zJ, c.qx, c.qz);
  _cd = Math.min(Math.abs(_ca), _cspur);
  if (w <= 0) return h;
  const q = _bq; // (the trail's own berm, if this is on one: kept where the circuit builds nothing)
  const b = _bh;
  const built = circuitBuilt();
  if (_bq === 0) {
    _bq = q;
    _bh = b * (1 - w);
  } else _bh *= w;
  return h + (c.level + built - h) * w;
}
/** The pump zone whose circuit, sign or clearing might reach world z, or null. */
function pumpNear(z) {
  const k = Math.round((z - PUMP_OFF - PUMP_LEN / 2) / PLACE_PERIOD);
  if (!isMountainSlot(k)) return null;
  const a = k * PLACE_PERIOD + PUMP_OFF;
  if (z <= a - 30 || z >= a + PUMP_LEN + 30) return null;
  return pumpZone(k);
}
/** 0 where a pump track keeps the ground clear of trees (along its tread, and its circuit), 1 away from it. */
function pumpOpen(x, z) {
  const p = pumpNear(z);
  if (!p) return 1;
  const along = 1 - smoothstep(0, 20, z < p.a ? p.a - z : z > p.b ? z - p.b : 0);
  let open = along > 0 ? 1 - along * (1 - smoothstep(7, 18, Math.abs(offTrail(x, z)))) : 1;
  const c = circuitOf(p);
  if (c) {
    const ex = x - c.x;
    const ez = z - c.z;
    if (ex * ex + ez * ez < (c.reach + 12) * (c.reach + 12)) {
      circuitEval(c, x, z);
      open = Math.min(open, smoothstep(8, 17, _ca));
    }
  }
  return open;
}
/** The PUMP TRACK sign of zone p: by the run-in, just before the spur, on the circuit's side. Same record as a warning sign's. */
function pumpSign(p) {
  if (p.sign === undefined) {
    const c = circuitOf(p);
    const side = c ? c.side : p.side;
    const s = pumpS(p, PUMP_SPUR - 7);
    const dx = trailDX(s);
    const inv = 1 / Math.sqrt(1 + dx * dx);
    const d = side * 2.1;
    p.sign = { s, x: trailX(s) + inv * d, z: s - dx * inv * d, yaw: Math.atan(dx) + Math.PI + 0.2 * side, kind: 'pump', side, zone: p };
  }
  return p.sign;
}
/**
 * Every pump track whose zone begins in [s0, s1): { k, a, b (trail parameters where it begins
 * and ends), length (metres of trail), radius (its tightest bend), rollers (how many), rollerH,
 * runs, table (metres of trail to the table-top), tableH, circuit (or null), sign }.
 */
export function trailPumps(s0, s1, out = []) {
  for (let k = Math.max(1, Math.floor((s0 - PUMP_OFF) / PLACE_PERIOD)); k * PLACE_PERIOD + PUMP_OFF < s1; k++) {
    if (!isMountainSlot(k)) continue;
    const p = pumpZone(k);
    if (!p || p.a < s0) continue;
    circuitOf(p);
    pumpSign(p);
    out.push(p);
  }
  return out;
}
/** The PUMP TRACK signs standing at trail parameters in [s0, s1) (for signs.js: drawn like the tutorial signs). */
export function pumpSigns(s0, s1, out = []) {
  for (const p of trailPumps(s0 - 20, s1)) if (p.sign.s >= s0 && p.sign.s < s1) out.push(p.sign);
  return out;
}
/** Metres of trail from the start of pump track p to parameter s, and back (for tests and tools). */
export const pumpDistance = (p, s) => pumpU(p, s);
export const pumpParameter = (p, u) => pumpS(p, u);
/**
 * The circuit (x, z) is in or beside (within `margin` metres outside its centre line, or on its spur), or null:
 * { x, z (its middle), sJ (where its spur leaves the trail), wait (where friends wait), level, lap }.
 */
export function pumpCircuitAt(x, z, margin = 3) {
  const p = pumpNear(z);
  const c = p && circuitOf(p);
  if (!c) return null;
  const ex = x - c.x;
  const ez = z - c.z;
  if (ex * ex + ez * ez > c.reach * c.reach) return null;
  circuitEval(c, x, z);
  if (_ca < margin) return c;
  // ...or on its spur, clear of the trail's own tread
  return segDistance(x, z, c.xJ, c.zJ, c.qx, c.qz) < Math.min(margin, 3) && Math.abs(nearestTrail(x, z, _cnt).d) > 2 ? c : null;
}
/** Where on circuit c the point (x, z) is: writes out.t (metres round the lap) and out.d (from its centre line, + outside). */
export function circuitNearest(c, x, z, out = {}) {
  circuitEval(c, x, z);
  out.t = _ct;
  out.d = _ca;
  return out;
}
/**
 * How far (x, z) is from built dirt, for whatever grows or lies about: the distance to the
 * nearest tread (the trail's, a circuit's or its spur's), and 0 anywhere on a berm.
 * `nt` is nearestTrail(x, z)'s result, which every caller already has.
 */
export function dirtDistance(x, z, nt) {
  let d = Math.abs(nt.d);
  splitShape(nt.s, _spl);
  if (_spl.w > 0) return Math.max(0, TREAD + Math.abs(d - _spl.c) - _spl.rw); // a split's two paths (slowplan.js)
  if (d < BERM_REACH && bermAt(nt.s, nt.d) > 0.03) return 0;
  if (d < ROLLER_SIDE[1] - 0.5) {
    const pz = pumpAt(nt.s);
    if (pz && pumpBuilt(pz, pumpU(pz, nt.s)) > 0.1) return 0; // the sides of a roller
  }
  const p = pumpNear(z);
  const c = p && circuitOf(p);
  if (c) {
    const ex = x - c.x;
    const ez = z - c.z;
    if (ex * ex + ez * ez < c.reach * c.reach) {
      circuitEval(c, x, z);
      _bh = 0;
      if (circuitBuilt() > 0.03 && _bq > 0 && _bh > 0.03) return 0;
      d = Math.min(d, Math.abs(_ca), segDistance(x, z, c.xJ, c.zJ, c.qx, c.qz));
    }
  }
  return d;
}
