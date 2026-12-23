// Analytic description of the land: the trail centreline, the height field and the
// "biome" fields that drive vegetation. Everything here is a pure function of world
// position so physics, meshing and object placement all agree and the world is endless.

import { clamp, makeNoise2D, makeRng, hash2i, smoothstep } from '../util.js';
import { parseSection, compileSection, SECTION_START, SECTION_ZONE, SECTION_MARGIN, DEFAULT_CURVE_SPAN, DEFAULT_HEIGHT_SPAN, SHIFT_IN, HEIGHT_IN, HEIGHT_OUT, shiftOut } from './sections.js'; // (the editor's sections: see "Sections" at the end)
import { SW_HALF, SW_CORE, SW_A, SW_P, SW_ZIG, SW_LINE, SW_DROP, sidewinderProfile, profileAt } from './sidewinder.js';
import { skillSurface, skillDeckAt, skillNear, trailSkills } from './skillplan.js'; // (a cycle: that file reads this one, at call time only)
import { brushHold, trailBrush } from './brushplan.js'; // (likewise: a brush run keeps the tread to itself, see ordinary)
import { jumpGround, jumpDirtDistance, jumpHold, JUMP_REACH, trailBermJumps } from './bermjumps.js'; // (likewise: a boulder at the end of a berm, on its outside)
import { vistaOpen } from './vistaplan.js'; // (likewise: a vista's open valley, for treeDensity only)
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
export const MTN_HALF = 250; // m either side of s0 that the mountain shapes anything (inside its slot: see PLACE_PERIOD)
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
/** The line the trail swings about at z: the wander's two long sine terms (a mountain's zigzag swings about it, near enough). vistaplan.js. */
export const sweepLine = sweepX;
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
  if (places.size || profileBlocks.size || sidewinders.size || mountains.size || landmarks.size || steeps.size || longs.size || rutSecs.size || hillRecs.length || flowRecs.size) throw new Error('setCourse: the world has already been sampled');
  course = name;
  flowDefs = null; // (the flow sections of this course: flowList)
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
  return swDatum(z) + hillDatum(z); // (and every grand hill's: see "Grand hills")
}
/** The Sidewinders' part of the datum. */
function swDatum(z) {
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
  return base + band * flat * (m.foot + swBefore(m.n) + hillDatum(m.s0) + swTable(m, m.H, z) + bumps - base);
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

// --- Flow sections ---------------------------------------------------------------------------
// The owner: "Another good couple of features would be for a section to have like 8-10 high berms
// alternating on either side of the trail so you can ride up one, turn, ride down and back up the
// other side.  It is very flowy." A flow section is a stretch where the trail leaves the wander for a
// steady S of its own (flowLineOf: designed by its curvature) with a tall berm on the outside of every
// bend, left, right, left, right: no rollers, rocks, roots, kickers or ledges (ordinary 0), the tread
// evened like a pump track's. The walls are ordinary berms (makeBermChunk finds the bends; FLOW_BERM
// is their height), so the bank law, the mesh, the dirt's colour and the plants need nothing new.
//   * FLOW_LIST is a list of numbers, not a picker (as HILL_LIST, and for the same reason): a section
//     changes the trail's own line, which every picker reads (the curve, smoothBase), so its bounds
//     can depend on nothing. Each stands in the one window of its stretch that nothing the owner asked
//     for uses (docs/features/flow-section.md: the trail is packed; there is one such window in the
//     first 31 km, a meadow's slot before a mountain, and the next is 44 km in). What stood in it goes:
//     ordinary berms and their jumps, rocks, roots, a ledge, a kicker, a sharp bend's sign, and one skills feature
//     (`skill`: skillplan.js counts it, unplaced, so every later one is as it was).
//   * Outside [a, b] the world is exactly as it was without them (tests/flow.test.mjs): the line is
//     the wander's again at both ends, and the lie of the land (smoothBase) is read along the wander
//     inside a zone (lieX), so no tread beside one feels the S.
//   * The line is designed by its curvature (flowLineOf): P (m of trail per full S: two berms), R (m: the
//     S's own radius at each apex), ph and fade were searched for per site so that no bend is tighter than
//     FLOW_RADIUS (no warning signs, trailSpeed stays Infinity: friends and autopilots ride it like
//     ordinary trail) and every wall has room to grow no faster than BERM_RATE.
const FLOW_LIST = [
  { k: 1, a: 522, b: 774, P: 53, R: 18.5, ph: (3 * Math.PI) / 8, fade: 28, skill: { kind: 'seesaw', s: 617 } },
  // (`skillSw`: what stood there on the Sidewinder ride, whose skills features are numbered from one fewer)
  { k: 85, a: 44106, b: 44355, P: 53, R: 18.5, ph: (3 * Math.PI) / 8, fade: 20, skill: { kind: 'log', s: 44282 }, skillSw: { kind: 'drop', s: 44274 } },
];
const FLOW_RAMP = 45; // m of z over which the section's own evened tread takes over from the lie of the land at each end
export const FLOW_RADIUS = 17.6; // m: no bend of a flow section is tighter (PUMP_RADIUS; SIGN_RADIUS is 16.5)
export const FLOW_BERM = 1.4; // m: every bend's wall (the ordinary trail's tallest and a pump track's are 1.21 and 1.22)
const FLOW_STEP = 0.5; // spacing of a section's tables (m of z)
const FLOW_EVEN = 22; // the tread is the lie of the land evened over 3 x this either way (as a pump track's)
const FLOW_HOLD = 14; // m of z inside each end over which the ordinary trail's rocks, kickers and rollers die away
let flowOn = true;
let flowDefs = null; // the sections of this course (a Sidewinder's slots have none): made when first asked for, after setCourse
let flowLo = Infinity;
let flowHi = -Infinity;
const flowRecs = new Map();
/** Leave the flow sections out (only for checking the world with them against the world without). Before anything has sampled the world, like setCourse. */
export function setFlowSections(on) {
  if (places.size || profileBlocks.size || steeps.size || longs.size || rutSecs.size || bermChunks.size || flowRecs.size) throw new Error('setFlowSections: the world has already been sampled');
  flowOn = !!on;
  flowDefs = null;
}
function flowList() {
  if (!flowDefs) {
    flowDefs = flowOn ? FLOW_LIST.filter((d) => swOfSlot(Math.round(d.a / PLACE_PERIOD)) < 0 && swOfSlot(Math.round(d.b / PLACE_PERIOD)) < 0) : [];
    flowLo = flowDefs.length ? flowDefs[0].a : Infinity;
    flowHi = flowDefs.length ? flowDefs[flowDefs.length - 1].b : -Infinity;
  }
  return flowDefs;
}
/** The flow section whose zone holds world z (a < z < b), or null: its line of FLOW_LIST. */
function flowAt(z) {
  if (!flowDefs) flowList();
  if (z <= flowLo || z >= flowHi) return null;
  for (let i = 0; i < flowDefs.length; i++) {
    const d = flowDefs[i];
    if (z > d.a && z < d.b) return d;
  }
  return null;
}
let _fdx = 0;
/**
 * The line of a flow section, designed by its curvature (so every bend is as tight as it is meant to be,
 * whatever way the trail is heading): from the wander's own point and heading at `a`, the heading turns at
 *     k0 + k1 * t + (1 / R) * env * sin(2 pi u / P + ph)      per metre of trail u
 * (t: -1 at a to 1 at b along z; env: 0 at both ends, 1 from `fade` m of z inside them), and k0 and k1 are
 * solved for so that it arrives on the wander's point and heading at `b`: the long turn the wander makes across
 * the zone is spread evenly along it, and the S swings about that. Tables on a FLOW_STEP grid of z (x and
 * dx/dz, read back as a cubic through them); `tight`: the smallest radius anywhere on it. For FLOW_LIST lines
 * (and for searching for them: docs/features/flow-section.md).
 */
export function flowLineOf(f) {
  const { a, b } = f;
  const n = Math.round((b - a) / FLOW_STEP);
  const xa = wanderX(a);
  const tha = Math.atan(wanderDX(a));
  const xb = wanderX(b);
  const thb = Math.atan(wanderDX(b));
  const W = (2 * Math.PI) / f.P;
  const K = 1 / f.R;
  const DU = 0.05;
  const X = new Float64Array(n + 1);
  const D = new Float64Array(n + 1);
  const U = new Float64Array(n + 1);
  const res = [0, 0];
  let tight = Infinity;
  const kappa = (u, z, k0, k1) => k0 + (k1 * (2 * z - a - b)) / (b - a) + K * sstep((z - a) / f.fade) * sstep((b - z) / f.fade) * Math.sin(W * u + f.ph);
  const run = (k0, k1, fill) => {
    let x = xa;
    let z = a;
    let th = tha;
    let u = 0;
    let i = 1;
    if (fill) {
      X[0] = xa;
      D[0] = Math.tan(tha);
      tight = Infinity;
    }
    for (let guard = 0; guard < 200000; guard++) {
      const k = kappa(u, z, k0, k1);
      const thm = th + (k * DU) / 2;
      const zm = z + (Math.cos(thm) * DU) / 2;
      const km = kappa(u + DU / 2, zm, k0, k1);
      const th1 = th + km * DU;
      const cm = Math.cos(th + (km * DU) / 2);
      const sm = Math.sin(th + (km * DU) / 2);
      const z1 = z + cm * DU;
      const x1 = x + sm * DU;
      if (fill) {
        tight = Math.min(tight, 1 / Math.abs(km));
        // every grid line of z crossed in this step (the step is all but straight)
        while (i <= n && a + i * FLOW_STEP <= z1) {
          const w = (a + i * FLOW_STEP - z) / (z1 - z);
          X[i] = x + (x1 - x) * w;
          D[i] = Math.tan(th + (th1 - th) * w);
          U[i] = u + DU * w;
          i++;
        }
      }
      if (z1 >= b) {
        const w = (b - z) / (z1 - z);
        res[0] = x + (x1 - x) * w - xb;
        res[1] = th + (th1 - th) * w - thb;
        if (fill) {
          for (; i <= n; i++) {
            X[i] = x + (x1 - x) * w;
            D[i] = Math.tan(th + (th1 - th) * w);
            U[i] = u + DU * w;
          }
        }
        return;
      }
      if (!(cm > 0.2)) break; // (the line has turned across the route: not a trail this world can hold)
      x = x1;
      z = z1;
      th = th1;
      u += DU;
    }
    res[0] = res[1] = NaN;
  };
  // Newton on (k0, k1): two unknowns, two residuals (where it arrives, and which way it is heading there)
  let k0 = (thb - tha) / ((b - a) * 1.1);
  let k1 = 0;
  for (let it = 0; it < 12; it++) {
    run(k0, k1, false);
    const [r0, r1] = res;
    if (!(Math.abs(r0) + Math.abs(r1) > 1e-10)) break;
    const h = 1e-6;
    run(k0 + h, k1, false);
    const a00 = (res[0] - r0) / h;
    const a10 = (res[1] - r1) / h;
    run(k0, k1 + h, false);
    const a01 = (res[0] - r0) / h;
    const a11 = (res[1] - r1) / h;
    const det = a00 * a11 - a01 * a10;
    k0 -= (r0 * a11 - r1 * a01) / det;
    k1 -= (a00 * r1 - a10 * r0) / det;
  }
  run(k0, k1, true);
  // (it arrives within a nanometre: the last grid point is the wander's own, so the line is whole at b)
  const miss = Math.hypot(res[0], res[1]);
  X[n] = xb;
  D[n] = Math.tan(thb);
  return { a, b, n, X, D, U, k0, k1, tight, miss, length: U[n] };
}
/** The trail in a flow section: returns x and leaves dx/dz in _fdx (a cubic through the line's tables, and its slope). */
function flowTrail(f, z) {
  const L = f.line || (f.line = flowLineOf(f));
  const v = clamp((z - f.a) / FLOW_STEP, 0, L.n - 1e-9);
  const i = Math.floor(v);
  const t = v - i;
  const x0 = L.X[i];
  const x1 = L.X[i + 1];
  const m0 = L.D[i] * FLOW_STEP;
  const m1 = L.D[i + 1] * FLOW_STEP;
  const c2 = 3 * (x1 - x0) - 2 * m0 - m1;
  const c3 = 2 * (x0 - x1) + m0 + m1;
  _fdx = (m0 + t * (2 * c2 + 3 * c3 * t)) / FLOW_STEP;
  return x0 + t * (m0 + t * (c2 + c3 * t));
}
/** Where the lie of the land is read at parameter q: on the trail, but along the wander inside a flow section (see above). */
const lieX = (q) => (flowAt(q) ? wanderX(q) : trailX(q));
/**
 * Flow section f's record: { kind: 'flow', k, a, b (its zone), s (= a), length (m of trail), grade (rise per
 * metre of trail, end to end), sign } and its tables (U: m of trail from a; E: the evened lie of the land), FLOW_STEP of z apart.
 */
function flowRec(f) {
  let r = flowRecs.get(f.a);
  if (r) return r;
  const { a, b } = f;
  flowTrail(f, a);
  const L = f.line;
  const n = L.n;
  // The tread: the lie of the land along the section's own line, evened over 3 x FLOW_EVEN either way (a
  // flow trail runs at an easy grade: a hump in it is a climb that takes the speed the berms are ridden
  // with), taking over from the lie the rest of the world reads (smoothBase) over FLOW_RAMP at each end.
  const lie = (z) => {
    let h = 0;
    for (let i = -4; i <= 4; i++) {
      const q = z + i * 10;
      h += PROFILE_W[i + 4] * baseHeight(trailX(q), q);
    }
    return h;
  };
  const E = new Float64Array(n + 1);
  const Wt = [1, 2, 3, 4, 3, 2, 1];
  for (let i = 0; i <= n; i++) {
    const z = a + i * FLOW_STEP;
    for (let q = -3; q <= 3; q++) E[i] += (Wt[q + 3] / 16) * lie(z + q * FLOW_EVEN);
  }
  r = { kind: 'flow', k: f.k, a, b, s: a, x: trailX(a), z: a, length: L.length, grade: (smoothBase(b) - smoothBase(a)) / L.length, tight: L.tight, U: L.U, E, skill: f.skill };
  flowRecs.set(f.a, r);
  return r;
}
/**
 * The tread's height through flow section f at parameter s, where the lie of the land is h: the evened lie, eased in
 * and out. (Exactly h for the first and last FLOW_EDGE m: the profile is a curve through samples a metre apart, and
 * the tread just outside the zone reads the two inside it.)
 */
const FLOW_EDGE = 2.5;
function flowBase(f, s, h) {
  const w = smoothstep(FLOW_EDGE, FLOW_RAMP, s - f.a) * smoothstep(FLOW_EDGE, FLOW_RAMP, f.b - s);
  if (w <= 0) return h;
  const E = flowRec(f).E;
  const u = clamp((s - f.a) / FLOW_STEP, 0, E.length - 1.001);
  const i = Math.floor(u);
  return h + w * (E[i] + (E[i + 1] - E[i]) * (u - i) - h);
}
/** 1 where a flow section has the tread to itself, easing to 0 at both ends of its zone (inside it: nothing outside changes). */
function flowHold(s) {
  const f = flowAt(s);
  return f ? smoothstep(FLOW_EDGE, FLOW_HOLD, Math.min(s - f.a, f.b - s)) : 0;
}
/** 0 where a flow section keeps the ground clear of trees (so the next wall, and the one after, are seen coming), 1 away from it. */
const FLOW_OPEN = [8, 18]; // no tree within the first (m from the centre line), the forest whole again by the second
function flowOpen(x, z) {
  const f = flowAt(z);
  if (!f) return 1;
  const along = smoothstep(0, 25, Math.min(z - f.a, f.b - z)); // (inside the zone: nothing outside it changes)
  return along > 0 ? 1 - along * (1 - smoothstep(FLOW_OPEN[0], FLOW_OPEN[1], Math.abs(offTrail(x, z)))) : 1;
}
/** The flow sections' zones [a, b] (the pickers keep off them), and the skills feature each displaced. */
export function flowZones() {
  return flowList().map((d) => ({ k: d.k, a: d.a, b: d.b, skill: course === 'sidewinder' ? d.skillSw : d.skill }));
}
/** True inside a flow section's zone (within `margin` m of z beyond it). */
export function inFlow(s, margin = 0) {
  for (const d of flowList()) if (s > d.a - margin && s < d.b + margin) return true;
  return false;
}
/**
 * Every flow section whose zone begins in [s0, s1): { kind: 'flow', k, a, b, s (= a), length (m of trail),
 * grade, berms: [the trailBerms records of its walls, in order], sign }.
 */
export function trailFlows(s0, s1, out = []) {
  for (const d of flowList()) {
    if (d.a < s0 || d.a >= s1) continue;
    const r = flowRec(d);
    if (!r.berms) {
      r.berms = trailBerms(d.a, d.b);
      r.count = r.berms.length; // how many walls ...
      r.height = Math.max(0, ...r.berms.map((w) => w.height)); // ... and the tallest (m)
    }
    out.push(r);
  }
  return out;
}

// --- Long bridges ---------------------------------------------------------------------------
// The owner: "is there a really long bridge to go over?  Because that sound is so satisfying!!!!"
// Every LB_EVERY-th slot from LB_FIRST (a river's: z 18.7, 31.2, 43.7 km ...) the river is a broad
// one, 2 * w across where the trail meets it, and the trail crosses on a timber deck 190 to 240 m
// of trail long. (Earlier rivers each have a short steep drop, a brush run or a rut section close
// by, which a long bridge would push away, and the owner asked for the steep drops to stay.) It is
// a river place like any other (makePlace: no jitter, a wide `flat`, so everything that keeps clear
// of a place's level tread keeps clear of it) and its bridge is found the same way (bridgeOf). Near
// it the trail's short wiggles are ironed out, as on a mountain's line: only the long sweeps are
// left. Away from the trail the river narrows to an ordinary one (waterAt), so its water is one
// sheet near the crossing (water.js), not a hundred cells. Details: docs/features/long-bridges.md.
export const LB_FIRST = 36;
export const LB_EVERY = 24;
const isLongBridgeSlot = (k) => k >= LB_FIRST && (k - LB_FIRST) % LB_EVERY === 0; // (k = 0 mod 6: a river's slot)
const LB_W = [80, 108]; // half width of the river where the trail crosses (m of z)
const LB_BANK = 16; // m of level tread beyond the water at each end
const LB_RAMP = 90; // ...then the tread eases back to the lie of the land over this
const LB_EASE = 60; // m of z over which the wiggles come back, beyond the level tread
const LB_DROP = 1.6; // the water lies this far below the deck
export const LB_WIDE = 40; // the river is its full width out to this far beyond where the trail strays over it (m of x) ...
export const LB_TAPER = 200; // ... and narrows to an ordinary river's LB_NARROW over this
const LB_NARROW = 6;
const longRivers = new Map();
function longRiver(k) {
  let r = longRivers.get(k);
  if (!r) {
    const rng = makeRng(hash2i(k, 5167, SEED));
    const w = LB_W[0] + rng() * (LB_W[1] - LB_W[0]);
    r = { k, s0: k * PLACE_PERIOD, w, amp: 2 + rng() * 2, wave: 90 + rng() * 30, line: [w + LB_BANK, w + LB_BANK + LB_EASE] };
    longRivers.set(k, r);
  }
  return r;
}
function longRiverAt(z) {
  const k = Math.round(z / PLACE_PERIOD);
  if (!isLongBridgeSlot(k)) return null;
  const r = longRiver(k);
  return Math.abs(z - r.s0) < r.line[1] ? r : null;
}
let _ldx = 0;
/** The trail at a long bridge: the wander without its wiggles near the river; returns x and leaves dx/dz in _ldx. */
function lbTrail(r, z) {
  const v = Math.abs(z - r.s0);
  const w1 = 1 - ease(r.line[0], r.line[1], v);
  const wig = wiggleX(z);
  _ldx = sweepDX(z) + w1 * wiggleDX(z) - easeD(r.line[0], r.line[1], v) * (z < r.s0 ? -1 : 1) * wig;
  return sweepX(z) + w1 * wig;
}

function trailX(z) {
  const m = mountainAt(z);
  if (m) return mtnTrailX(m, z);
  const p = pumpAt(z);
  if (p) return pumpTrail(p, z);
  const fl = flowAt(z);
  if (fl) return flowTrail(fl, z);
  const g = greatLakeAt(z);
  if (g) return glTrail(g, z);
  const lb = longRiverAt(z);
  if (lb) return lbTrail(lb, z);
  const hl = hillLineAt(z); // a grand hill's straight line
  return hl ? hillX(hl, z) : wanderX(z);
}
function trailDX(z) {
  const m = mountainAt(z);
  if (m) return mtnTrailDX(m, z);
  const p = pumpAt(z);
  if (p) {
    pumpTrail(p, z);
    return _mdx;
  }
  const fl = flowAt(z);
  if (fl) {
    flowTrail(fl, z);
    return _fdx;
  }
  const g = greatLakeAt(z);
  if (!g) {
    const lb = longRiverAt(z);
    if (!lb) {
      const hl = hillLineAt(z);
      return hl ? hillDX(hl, z) : wanderDX(z);
    }
    lbTrail(lb, z);
    return _ldx;
  }
  glTrail(g, z);
  return _gdx;
}
/**
 * The trail parameter `dist` metres further along the trail than s (negative: back).
 * The parameter is world z, and a metre of z can be three or four metres of trail on a
 * switchback: anything that means "so many metres ahead" must come through here.
 */
function trailAhead(s, dist) {
  const n = Math.max(1, Math.min(8, Math.ceil(Math.abs(dist) / 2.5)));
  for (let i = 0; i < n; i++) {
    const dx = trailDX(s);
    s += dist / n / Math.sqrt(1 + dx * dx);
  }
  return s;
}
/** Metres of trail from parameter a to parameter b (negative if b is behind a). */
function trailLength(a, b) {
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
function wanderOnly(a, b) {
  for (let k = Math.round((a - MTN_HALF) / PLACE_PERIOD); k * PLACE_PERIOD - MTN_HALF <= b; k++) {
    if (isMountainSlot(k) && k * PLACE_PERIOD + MTN_HALF > a) return false;
  }
  // (nor a Sidewinder's: a and b are tens of metres apart, so the ends will do)
  const na = swOfSlot(Math.round(a / PLACE_PERIOD));
  const nb = swOfSlot(Math.round(b / PLACE_PERIOD));
  return !(na >= 0 && inSidewinder(na, a)) && !(nb >= 0 && inSidewinder(nb, b));
}
/** Curvature of the trail's centre line at parameter s (1/m: one over the radius of the bend). */
function trailCurvature(s) {
  const dx = trailDX(s);
  const ddx = (trailDX(s + 0.1) - trailDX(s - 0.1)) / 0.2;
  return Math.abs(ddx) / Math.pow(1 + dx * dx, 1.5);
}
/** Heading (radians, 0 = +z, positive toward +x) of the trail at parameter z. */
function trailHeading(z) {
  return Math.atan(trailDX(z));
}

/**
 * Closest point on the trail to (x, z). Writes s (the trail parameter = z of the
 * closest centreline point) and d (signed lateral distance, + to the +x side).
 */
function nearestTrail(x, z, out) {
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
/**
 * The type of the place in slot k without building it (null before slot 1): what placeAt(k).type
 * is, from the rotation alone ('sidewinder' for both of a Sidewinder's slots). Cheap: segments.js
 * names every slot with it.
 */
export function slotType(k) {
  if (k < 1) return null;
  if (swOfSlot(k) >= 0) return 'sidewinder';
  return isGreatLakeSlot(k) ? 'greatlake' : PLACE_ORDER[(k - 1) % PLACE_ORDER.length]; // (a great lake takes a meadow's slot)
}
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
    return { k, type: 'sidewinder', s0: m.s0, side: m.side, half: SW_HALF, xc: m.xc, seed: 0, head: m.s0 - SW_HALF + 20, top, bottom: m.s0 + SW_CORE, level: m.foot + swBefore(sw) + hillDatum(m.s0), drop: SW_DROP, length: m.length, fall: m.fall, hairpins: swHairpins(m) };
  }
  const rng = makeRng(hash2i(k, 4517, SEED));
  const type = slotType(k);
  const jitter = (rng() - 0.5) * 60;
  const s0 = k * PLACE_PERIOD + (type === 'mountain' || type === 'greatlake' || isLongBridgeSlot(k) ? 0 : jitter); // a mountain fills its slot: no room to shift (nor a long bridge's river)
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
    if (river && isLongBridgeSlot(k)) {
      // a long bridge's broad river (see "Long bridges"), with a long level run either side
      const r = longRiver(k);
      p.long = true;
      p.w = r.w;
      p.wn = LB_NARROW; // (its width away from the crossing)
      p.amp = r.amp;
      p.wave = r.wave;
      p.flat = [r.w + LB_BANK, LB_RAMP];
      p.half = p.flat[0];
      const e = p.flat[0] + LB_RAMP;
      p.level = (smoothBase(s0 - e) + smoothBase(s0 + e)) / 2; // (the land at the two ends of the ramps, evened: neither ramp is steep)
      p.water = p.level - LB_DROP;
      p.depth = 1.5;
      // how far the trail strays across from x0 while over the water: the river is wide and level out to here (and LB_WIDE beyond)
      let xr = 0;
      for (let s = s0 - p.half; s <= s0 + p.half; s += 2) xr = Math.max(xr, Math.abs(trailX(s) - p.x0));
      p.xr = xr;
    }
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
  const fh = flowHold(s); // a flow section: berms and nothing else
  if (fh > 0) return 1 - fh;
  const k = Math.round((s - PUMP_OFF - PUMP_LEN / 2) / PLACE_PERIOD);
  if (isMountainSlot(k)) {
    const a = k * PLACE_PERIOD + PUMP_OFF;
    if (s > a - 14 && s < a + PUMP_LEN + 14) {
      const z = pumpZone(k);
      if (z && s < z.b + 14) return smoothstep(2, 14, s <= z.a ? z.a - s : s - z.b);
    }
  }
  const steep = Math.max(steepZone(s), longZone(s), rutZone(s), hillZone(s));
  if (steep > 0) return 1 - steep; // a steep drop, a long steep, a rut section or a grand hill has the tread to itself (see "Steep drops", "Long steeps", "Rut sections")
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
  // (a long bridge's river is broad where the trail crosses and narrows away from it)
  let sd = Math.abs(z - zc) - (p.long ? p.wn + (p.w - p.wn) * (1 - smoothstep(p.xr + LB_WIDE, p.xr + LB_WIDE + LB_TAPER, Math.abs(x - p.x0))) : p.w);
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
    const far = smoothstep(30 + (p.xr || 0), 110 + (p.xr || 0), Math.abs(x - p.x0)); // (level all the way under a long bridge)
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
      const R = p.long ? p.half + 20 : 60;
      for (let s = p.s0 - R; s <= p.s0 + R; s += 0.25) {
        const dx = trailDX(s);
        const inv = 1 / Math.sqrt(1 + dx * dx);
        for (let d = -BRIDGE_HALF_WIDTH; d <= BRIDGE_HALF_WIDTH; d += BRIDGE_HALF_WIDTH / 2) {
          if (groundHeight(trailX(s) + inv * d, s - dx * inv * d) < trailHeight(s) - 0.2) {
            a = Math.min(a, s);
            b = Math.max(b, s);
          }
        }
      }
      if (b > a) p.bridge = { place: p, sA: a - 0.5, sB: b + 0.5, long: !!p.long };
    }
  }
  return p.bridge;
}
/** Each bridge whose place lies in [s0, s1): { place, sA, sB } (trail parameters of its two ends; `long`: a long bridge's). */
export function trailBridges(s0, s1, out = []) {
  for (const p of trailPlaces(s0, s1)) if (bridgeOf(p)) out.push(p.bridge);
  return out;
}
/**
 * Each long bridge (see "Long bridges") whose place lies in [s0, s1), from the place record alone
 * (no ground sampled: checkpoints.js, where.mjs): { kind: 'longbridge', k, s0, a, b (trail
 * parameters about where the deck begins and ends), w, place }. trailBridges has its exact ends.
 */
export function trailLongBridges(s0, s1, out = []) {
  for (const p of trailPlaces(s0, s1)) if (p.long) out.push(p.lb || (p.lb = { kind: 'longbridge', k: p.k, s0: p.s0, a: p.s0 - p.w - 3, b: p.s0 + p.w + 3, w: p.w, place: p }));
  return out;
}
/** The long bridge whose deck runs past trail parameter s (with `pad` m of it either end), or null: { place, sA, sB, long }. */
export function longDeckNear(s, pad = 0) {
  const p = placeNear(s);
  if (!p || !p.long) return null;
  const br = bridgeOf(p);
  return br && s > br.sA - pad && s < br.sB + pad ? br : null;
}
// The LONG BRIDGE sign (signs.js): LB_SIGN_LEAD m of trail before the deck, on a side of its own
// seed; its post is solid (signCollide) like the other signs'.
export const LB_SIGN_LEAD = 30;
function bridgeSign(p) {
  const br = bridgeOf(p); // (null while it is being found: then nothing is kept)
  if (!br) return null;
  if (p.lbSign === undefined) {
    p.lbSign = null;
    const side0 = hash2i(p.k, 3307, SEED) & 1 ? 1 : -1;
    for (const side of [side0, -side0]) {
      for (const slide of [0, -3, 3, -6, 6]) {
        const g = signSpot({ s0: br.sA, dir: null, severity: 'bridge' }, LB_SIGN_LEAD + slide, side * SIGN_OFFSET);
        if (!g) continue;
        g.kind = 'bridge';
        g.bridge = br;
        p.lbSign = g;
        return g;
      }
    }
  }
  return p.lbSign;
}
/** The LONG BRIDGE signs standing at trail parameters in [s0, s1), in order. */
export function trailBridgeSigns(s0, s1, out = []) {
  for (const p of trailPlaces(s0 - PLACE_PERIOD / 2, s1 + PLACE_PERIOD / 2)) {
    const g = p.long ? bridgeSign(p) : null;
    if (g && g.s >= s0 && g.s < s1) out.push(g);
  }
  return out;
}
/** The LONG BRIDGE sign standing within a few metres of world z, or null (for signDistance / signCollide). */
function bridgeSignNear(z) {
  const k = Math.round((z + LB_SIGN_LEAD) / PLACE_PERIOD);
  if (!isLongBridgeSlot(k)) return null;
  const p = placeAt(k);
  const g = p && p.long ? bridgeSign(p) : null;
  return g && Math.abs(g.z - z) < 8 ? g : null;
}
const _snt = { s: 0, d: 0 };
const _srf = { h: 0, s: 0, d: 0, t: 0, q: 0, b: 0, r: 0, g: 0, rh: 0, ra: 0, deck: null, under: 0 }; // surfaceHeight's own (_snt is written by sign placement, which groundHeight can set off the first time it reaches a landmark)
/**
 * What a wheel rides on: the ground, a bridge deck where there is one, or a skills feature's
 * timber on the tread. Same contract as groundHeight (out.h, out.d, out.s), and out.deck:
 * the skills feature under this spot, or null, and out.under: the surface there without it. Meshes
 * use groundHeight; only things that travel on the surface use this.
 */
function surfaceHeight(x, z, out) {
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

/**
 * The deck's height under (x, z) where that is on a bridge's deck proper, else -Infinity: what a
 * body lying on a bridge lies on (ragdoll.js: the ground under the planks is the river bed).
 */
export function deckHeight(x, z) {
  const p = placeNear(z);
  if (!p || p.type !== 'river') return -Infinity;
  const br = bridgeOf(p);
  if (!br || z < br.sA - 3 || z > br.sB + 3) return -Infinity;
  nearestTrail(x, z, _rn);
  if (Math.abs(_rn.d) >= BRIDGE_HALF_WIDTH || _rn.s <= br.sA || _rn.s >= br.sB) return -Infinity;
  return trailHeight(_rn.s) - TREAD_DISH * (1 - smoothstep(0.0, TRAIL_HALF_WIDTH, Math.abs(_rn.d)));
}

// --- A long bridge's hand rails (the owner: "oh I can just go off the side of bridges.  THe railings
// do nothing."). One geometry: structures.js draws the rails and their posts on these lines,
// physics.js runs every board into them (its own response: a scrape along, or a fall on the deck),
// and ragdoll.js runs every body into them, so a fall on the deck stays on the deck. A rail stands
// along the deck proper only (sA to sB, as onDeck), so the ramps at both ends stay open. A short
// river bridge has kerbs and low posts, no rails: off its side is the river, as before.
export const RAIL_D = BRIDGE_HALF_WIDTH + 0.06; // m from the centre line to each rail's line
export const RAIL_POST = 0.08; // m: half a post's thickness; the posts' faces are the wall
export const RAIL_TOP = 1.07; // m above the deck: the top of the top rail
const RAIL_BAND = 1.2; // m past a rail's line that a body with no last position (the ragdoll's) still counts as come from the deck
const _rn = { s: 0, d: 0 };
const _rp = { s: 0, d: 0 };
/** The span of bridge br's rails, { a, b } (trail parameters), or null: only a long bridge has them. */
export function bridgeRails(br) {
  return br && br.long ? { a: br.sA, b: br.sB } : null;
}
/**
 * A circle of `radius` at (x, z) against a long bridge's rails: null, or `out` filled with the
 * normal to push it out along and the depth (Forest.collide's contract). Which side of a rail it
 * is on comes from where it was, (px, pz), when given (a board: it cannot tunnel, and one beside
 * the bridgehead meets the rail's outside); without it, anything within RAIL_BAND of the outside is
 * taken to have come through from the deck and goes back onto it. The rail's ends are posts.
 */
export function railCollide(x, z, radius, out, px, pz) {
  const br = longDeckNear(z, 3);
  if (!br) return null;
  nearestTrail(x, z, _rn);
  const s = _rn.s;
  const d = _rn.d;
  const ad = Math.abs(d);
  if (s >= br.sA && s <= br.sB) {
    // (a board that was past the end of the span came in through the opening if it is within the rail lines now)
    nearestTrail(px ?? x, pz ?? z, _rp);
    const was = _rp.s >= br.sA && _rp.s <= br.sB;
    const inside = px === undefined ? ad < RAIL_D + RAIL_BAND : Math.abs(was ? _rp.d : d) < RAIL_D;
    const side = d >= 0 ? 1 : -1;
    let depth;
    let sense; // +1: pushed toward the centre line
    if (inside) {
      depth = ad - (RAIL_D - RAIL_POST - radius);
      sense = 1;
    } else {
      depth = RAIL_D + RAIL_POST + radius - ad;
      sense = -1;
    }
    if (depth <= 0) return null;
    const dx = trailDX(s);
    const inv = 1 / Math.sqrt(1 + dx * dx);
    out.nx = -sense * side * inv; // (the unit vector toward +d is (inv, -dx inv))
    out.nz = sense * side * dx * inv;
    out.depth = depth;
    return out;
  }
  // past either end of the span: the end posts
  const e = s < br.sA ? br.sA : br.sB;
  const dx = trailDX(e);
  const inv = 1 / Math.sqrt(1 + dx * dx);
  const rr = RAIL_POST + radius;
  for (const sd of [-RAIL_D, RAIL_D]) {
    const ex = x - (trailX(e) + inv * sd);
    const ez = z - (e - dx * inv * sd);
    const d2 = ex * ex + ez * ez;
    if (d2 >= rr * rr) continue;
    const dist = Math.sqrt(d2) || 1e-6;
    out.nx = ex / dist;
    out.nz = ez / dist;
    out.depth = rr - dist;
    return out;
  }
  return null;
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
  for (const L of hillLines4()) no.push([L.a - STEEP_AFTER - 2, L.e + STEEP_BEFORE + 12]); // a grand hill has its hillside to itself
  for (const f of flowList()) no.push([f.a - STEEP_AFTER - 2, f.b + STEEP_BEFORE + 12]); // and a flow section its berms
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
  return shortAhead(s, ahead) || longAhead(s, ahead) || hillAhead(s, ahead);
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
  for (const L of hillLines4()) no.push([L.a - 40, L.e + 40, false]); // (and a grand hill)
  for (const f of flowList()) no.push([f.a - 40, f.b + 40, false]); // (and a flow section)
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
  if (Math.abs(dd) > 3.4) return 0;
  const d = longNear(s) || rutSecNear(s) || hillNear(s);
  if (!d) return 0;
  const long = d.kind === 'long';
  const hill = d.kind === 'hill'; // (a grand hill's: beside the line, a crown down the middle; its grooves stand further out)
  if (!hill && Math.abs(dd) > 1.6) return 0;
  const t = longT(d, s);
  const st = long ? rutStrength(d, t) : hill ? hillRutStrength(d, t) : secStrength(d, t);
  if (st <= 0) return 0;
  if (out) out.r = st;
  let top = 0;
  let cut = 0;
  let outer = 0;
  let deep = null; // the groove the wheel is deepest in, for its direction
  for (const r of d.ruts) {
    const c = long ? longRutC(d, r, t) : hill ? hillRutC(d, r, t) : secRutC(r, t);
    const dep = long ? longRutDep(d, r, t) : hill ? hillRutDep(r, t) : secRutDep(r, t);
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
  let rh;
  if (hill) {
    // (a grand hill's grooves stand apart, each its own spoil: the ribbon between them lies at the tread, the spoil rises to each)
    let plat = 0;
    for (const r of d.ruts) {
      const dep = hillRutDep(r, t);
      if (dep > 0) plat = Math.max(plat, dep * (1 - smoothstep(r.hw, r.hw + RUT_EDGE, Math.abs(dd - hillRutC(d, r, t)))));
    }
    rh = st * Math.max(0, plat - cut);
    top = deep ? hillRutDep(deep, t) : top;
  } else {
    const edge = 1 - smoothstep(outer, outer + RUT_EDGE, Math.abs(dd));
    rh = st * Math.max(0, top * edge - cut);
  }
  if (out && hill) {
    // (a grand hill's crown is a line of its own, not a ridge between grooves: in the ruts, `r`, only near one,
    // so riding the crown fast is riding the line (physics.js RUT_RIDE_V: over 15 mph IN a groove is a fall))
    let gap = Infinity;
    for (const r of d.ruts) if (hillRutDep(r, t) > 0) gap = Math.min(gap, Math.abs(dd - hillRutC(d, r, t)) - r.hw);
    out.r = st * (1 - smoothstep(0.06, 0.2, gap));
  }
  if (out) {
    out.g = top > 0 ? st * Math.min(1, cut / top) : 0; // how far down into a groove: 1 on the floor of the deepest
    out.rh = rh;
    // the direction the groove runs, as an angle from the trail's own heading (+ toward +x: yaw increasing)
    if (deep) out.ra = Math.atan((long ? longRutC(d, deep, t + 0.25) - longRutC(d, deep, t - 0.25) : hill ? hillRutC(d, deep, t + 0.25) - hillRutC(d, deep, t - 0.25) : secRutC(deep, t + 0.25) - secRutC(deep, t - 0.25)) / 0.5);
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
// A FORD, BOULDERS or SPLIT sign, "12 MPH MAX" (signs.js), SLOW_SIGN_LEAD m of trail before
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
  for (const L of hillLines4()) no.push([L.a - RUT_CLEAR, L.e + RUT_CLEAR]); // a grand hill has ruts of its own
  for (const f of flowList()) no.push([f.a - RUT_CLEAR, f.b + RUT_CLEAR]); // and a flow section is smooth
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

// --- Grand hills ----------------------------------------------------------------------------
// The owner, of the long steeps: "And you still are not getting what i mean my a long steep hill.
// Leave what you have, add two more spots though that are like THIS." (two photos: a bare grassy
// hillside with one long straight dirt line and its ruts running straight down the face). A grand
// hill is a whole hillside: a crest, a straight face of 250 m and more of trail at one steady grade
// (0.25 and 0.26), a transition and a run-out at the foot, the grass open and treeless across it.
// See docs/features/grand-hills.md before changing anything here.
//   * Two of them, no more (the owner asked for two spots), each in the one window of its stretch
//     that nothing else uses: meadows 13 and 61, from just past the brush run / steep drop before
//     them (`a`: their tread reads the land 40 m ahead, smoothBase, so nothing changes before
//     a - 40 ... they are left exactly as they were) to just before the mountain after them (`e`).
//     The bounds are numbers, so nothing they depend on can depend on them (datum reads them).
//   * The land itself falls: like a Sidewinder's, a hill's fall is part of the datum (a function of
//     z alone), so the whole hillside goes down with the tread and everything beyond it lies `fall`
//     lower. Across a band either side of the trail the rolling hills are pressed to the lie along
//     the trail (hillPress), so the face falls straight away from you, not across.
//   * The trail's wiggles are ironed out (hillX): the face runs straight down the fall line.
//   * The tread is the design (hillTread): no rollers, kickers, ledges, rocks, roots or berms
//     (ordinary 0); ruts beside the line (rutAt: a crown down the middle to ride, grooves either
//     side that hold a wheel and throw a rider who climbs out of one fast).
//   * Friends stop at the crest and ride it at V_HILL (steepAhead, kind 'hill'); traffic keeps off.
// `line`: the line the face follows, x = line[0] + line[1] u + line[2] u^2 (u = z - the zone's middle), and the ramps (m of z) the
// trail eases onto it and back off over: searched for (docs/features/grand-hills.md) so the face and run-out bend least; the crest
// keeps a bend of the wander's own. The first is dead straight; the second sweeps round a long curve (radius 200 to 340 m), as the
// wander there swings 60 m to one side and back within the window.
const HILL_LIST = [
  // `skill`, `slow`: the skills feature and the boulder garden that stood here before (skillplan.js and slowplan.js count them, unplaced,
  // so every later one stays as it was)
  // `face`: m of z from the lip to the foot of the face (about 190 m of trail); `meander`: [amplitude m, wavelength m of z] of the line's swing down the face
  { k: 13, a: 6706, grade: 0.26, face: 196, meander: [1.0, 76], weave: [0.7, 56, 0.6], side: 1, line: [12.45, 0.028, 0], ramps: [40, 60], skill: { kind: 'seesaw', s: 6863 } }, // (the brush run before it ends at 6664; no garden since gardens are 80 m at least: the one that stood here, 6868..6930, was 41 m, and the skills feature was a drop at 6851 beside it)
  { k: 61, a: 31686, grade: 0.26, face: 188, meander: [0.9, 72], weave: [0.7, 52, 2.1], side: -1, line: [58.97, -0.147, -0.0025], ramps: [40, 45], skill: { kind: 'wave', s: 31928 } }, // (the steep drop before it: its footprint ends at 31644)
];
let HILL_DEFS = HILL_LIST; // (setGrandHills(false) empties it: tests/grandhill.test.mjs checks the snapshots above against the world without them)
let hillFirst = HILL_LIST[0].a - 1; // world z before which, and ...
let hillLast = HILL_LIST[HILL_LIST.length - 1].k * PLACE_PERIOD + 266 + 1; // ... after which there is no hill
/** Leave the grand hills out (only for checking HILL_LIST's snapshots against the world without them). Before anything has sampled the world, like setCourse. */
export function setGrandHills(on) {
  if (places.size || profileBlocks.size || steeps.size || longs.size || rutSecs.size || hillRecs.length) throw new Error('setGrandHills: the world has already been sampled');
  HILL_DEFS = on ? HILL_LIST : [];
  hillFirst = on ? HILL_LIST[0].a - 1 : Infinity;
  hillLast = on ? HILL_LIST[HILL_LIST.length - 1].k * PLACE_PERIOD + 266 + 1 : -Infinity;
}
const HILL_TO = 266; // the zone ends this far past its slot's middle (the mountain after it begins at 270)
const HILL_CREST = 22; // m of z from the start of the zone to the lip
// The drop into it (the owner: "the grand hill is actually a bit too long.  It still does not feel steep at the top.  It needs a drop
// into it I think."): the lip rolls over on HILL_LIP_R into a plunge at HILL_PLUNGE, held HILL_PLUNGE_HOLD m, then eases on HILL_MID_R
// to the face's own grade; the foot's transition is on HILL_OUT_R. The slope is piecewise linear in metres of trail: no step, no kink.
const HILL_LIP_R = 25; // m: the radius the lip rolls over on (no air below about 15 m/s)
const HILL_PLUNGE = 0.48; // the plunge's grade
const HILL_PLUNGE_HOLD = 10; // m of trail held at it
const HILL_MID_R = 40; // m: the radius the plunge eases onto the face on
const HILL_OUT_R = 60; // m: the radius of the transition at the foot
const HILL_STEP = 0.5; // spacing of a hill's tables (m of z)
const HILL_BAND = [45, 150]; // the hillside is pressed to the line's lie out to [0] m either side, easing back to the land's own by [1]
const HILL_OPEN = [90, 145]; // no trees out to [0] m either side of the face, thinning back in by [1]
const HILL_RUT_LANE = [0, 0.55]; // m beyond the ribbon's edge: a groove's near lane and far one
const HILL_RIBBON = 0.8; // m from the riding line to the nearest groove wall, at the least: the clean ribbon is 1.6 m and more
const HILL_RUT_LEN = [30, 70]; // m of trail a groove runs
const HILL_RUT_FADE = 6; // m over which one deepens and fills in
const HILL_TREES = [12, 14]; // trees per hill scattered near the top (seeded) ...
const HILL_LEFT = [6, 10]; // ... and more on the left ...
const HILL_LEFT_T = [-10, 60];
const HILL_LEFT_OFF = [7.5, 18];
const HILL_EDGE = [3, 5]; // ... and out at the edge further down
const HILL_EDGE_OFF = [25, 40];
const HILL_TREE_OFF = [7.5, 20]; // ... this far either side of the line ...
const HILL_TREE_T = [-14, 70]; // ... from before the lip to this far down, most near the top
export const HILL_SIGN_LEAD = 45; // m of trail from the GRAND HILL sign to the lip
const hillLines = [];
const hillRecs = [];
/** The straight line of hill i (cheap: wanderX alone), its zone [a, e] and where the lip is. */
function hillLine(i) {
  let L = hillLines[i];
  if (!L) {
    const def = HILL_DEFS[i];
    const a = def.a;
    const e = def.k * PLACE_PERIOD + HILL_TO;
    const lip = a + HILL_CREST;
    const zb = lip + def.face; // the foot of the face
    // the meander: the line swings gently from side to side down the face (the owner: "Water does not take a path straight
    // down. There should be a clean line down though, even if it turns a bit."), eased in below the plunge and out above the foot
    const zm0 = lip + 32;
    const zm1 = zb - 8;
    // the weave: the riding line (the trail's centre line) swings within the worn tread between the ruts (the owner: "grand hill ruts
    // still just run down the sides along the trail.  They don't really force you to find a line."): `weave` [amplitude, wavelength, phase]
    L = hillLines[i] = { i, a, e, lip, zb, zm0, zm1, mA: def.meander[0], mL: def.meander[1], wA: def.weave[0], wL: def.weave[1], wP: def.weave[2], z1: (a + e) / 2, x1: def.line[0], m: def.line[1], c: def.line[2], rin: def.ramps[0], rout: def.ramps[1] };
  }
  return L;
}
/** Every grand hill's line (the pickers keep off their zones: a / e). */
function hillLines4() {
  return HILL_DEFS.map((_, i) => hillLine(i));
}
/** The grand hill zones' bounds [a, e] (skillplan.js, slowplan.js, brushplan.js keep off them), and the skills feature each displaced: see "Grand hills". */
export function grandHillZones() {
  return HILL_DEFS.map((d, i) => ({ k: d.k, a: hillLine(i).a, b: hillLine(i).e, skill: d.skill, slow: d.slow }));
}
/** The hill line whose zone holds world z (a < z < e), or null. */
function hillLineAt(z) {
  if (z < hillFirst || z > hillLast) return null;
  for (let i = 0; i < HILL_DEFS.length; i++) {
    const L = hillLine(i);
    if (z > L.a && z < L.e) return L;
  }
  return null;
}
/** How much of the straight line the trail is at z (0 at a and e, 1 between the ramps), and its slope along z in _hw. */
let _hw = 0;
function hillIron(L, z) {
  if (z < L.a + L.rin) {
    const t = (z - L.a) / L.rin;
    _hw = (30 * t * t * (1 - t) * (1 - t)) / L.rin;
    return sstep(t);
  }
  if (z > L.e - L.rout) {
    const t = (L.e - z) / L.rout;
    _hw = (-30 * t * t * (1 - t) * (1 - t)) / L.rout;
    return sstep(t);
  }
  _hw = 0;
  return 1;
}
/** The meander's offset from the line at z (m, + toward +x), and its slope along z in _hmd. */
let _hmd = 0;
function hillMeander(L, z) {
  if (z <= L.zm0 || z >= L.zm1) {
    _hmd = 0;
    return 0;
  }
  const half = L.mL / 2;
  const u = (z - L.zm0) / half;
  const v = (L.zm1 - z) / half;
  const e0 = sstep(u);
  const e1 = sstep(v);
  const de0 = u > 0 && u < 1 ? (30 * u * u * (1 - u) * (1 - u)) / half : 0;
  const de1 = v > 0 && v < 1 ? (-30 * v * v * (1 - v) * (1 - v)) / half : 0;
  const k = (2 * Math.PI) / L.mL;
  const kw = (2 * Math.PI) / L.wL;
  const p = z - L.zm0;
  // the tread's own meander, and the riding line's weave within it (hillWeave)
  const f = L.mA * Math.sin(k * p) + L.wA * Math.sin(kw * p + L.wP);
  const df = L.mA * k * Math.cos(k * p) + L.wA * kw * Math.cos(kw * p + L.wP);
  _hmd = df * e0 * e1 + f * (de0 * e1 + e0 * de1);
  return f * e0 * e1;
}
/** How far the riding line (the trail's centre line) stands from the middle of a grand hill's worn tread at z (m, + toward +x). */
function hillWeave(L, z) {
  if (z <= L.zm0 || z >= L.zm1) return 0;
  const half = L.mL / 2;
  const p = z - L.zm0;
  const kw = (2 * Math.PI) / L.wL;
  return L.wA * Math.sin(kw * p + L.wP) * sstep(p / half) * sstep((L.zm1 - z) / half);
}
/** The weave at trail parameter s on a grand hill (0 off one): dirtDistance and ruts.js centre the worn tread on the line less this. */
export function hillWeaveAt(s) {
  const L = hillLineAt(s);
  return L ? hillWeave(L, s) : 0;
}
function hillX(L, z) {
  const w = hillIron(L, z);
  const x = wanderX(z);
  const u = z - L.z1;
  return x + w * (L.x1 + (L.m + L.c * u) * u - x) + hillMeander(L, z);
}
function hillDX(L, z) {
  const w = hillIron(L, z);
  const dw = _hw;
  const x = wanderX(z);
  const dx = wanderDX(z);
  const u = z - L.z1;
  hillMeander(L, z);
  return dx + dw * (L.x1 + (L.m + L.c * u) * u - x) + w * (L.m + 2 * L.c * u - dx) + _hmd;
}
/** The hills low-passed along a hill's line (+-40 m, as smoothBase, without the datum): its lie. (Beyond the zone the wander stands in for the trail.) */
function hillLie(z) {
  let h = 0;
  for (let j = -4; j <= 4; j++) {
    const q = z + j * 10;
    const L = hillLineAt(q);
    h += PROFILE_W[j + 4] * hills(L ? hillX(L, q) : wanderX(q), q);
  }
  return h;
}
/**
 * Hill i's record: kind 'hill', s (the lip), a / b (its zone), end (the bottom of the transition),
 * len (m of trail from the lip to the bottom), h (m the face falls), grade, fall (how much lower the
 * land lies beyond it), top (the crest's height), side (its sign's side), the tables (design: the
 * tread less `top`; D: what it adds to the datum; T: m of trail from the lip; on a z grid from a,
 * HILL_STEP apart) and the arc-length table S (trail parameter every HILL_STEP m of trail) the ruts use.
 */
function grandHill(i) {
  let d = hillRecs[i];
  if (d) return d;
  const def = HILL_DEFS[i];
  const L = hillLine(i);
  const { a, e, lip } = L;
  const G = def.grade;
  const n = Math.round((e - a) / HILL_STEP);
  const Z = (j) => a + j * HILL_STEP;
  // metres of trail from the lip
  const T = new Float32Array(n + 1);
  for (let j = 1; j <= n; j++) {
    const dx = hillDX(L, Z(j) - HILL_STEP / 2);
    T[j] = T[j - 1] + Math.sqrt(1 + dx * dx) * HILL_STEP;
  }
  const jl = Math.round((lip - a) / HILL_STEP);
  const t0 = T[jl];
  for (let j = 0; j <= n; j++) T[j] -= t0;
  const zb = L.zb; // the bottom of the transition
  const jb = Math.round((zb - a) / HILL_STEP);
  const tb = T[jb];
  // the slope down the hill (+ falling), m of trail from the lip: roll over, plunge, ease onto the face, the face, the foot
  const P = HILL_PLUNGE;
  const la = P * HILL_LIP_R;
  const lm = (P - G) * HILL_MID_R;
  const lo = G * HILL_OUT_R;
  const p1 = la + HILL_PLUNGE_HOLD; // the plunge ends ...
  const p2 = p1 + lm; // ... and the face's grade is reached
  const slope = (t) => (t <= 0 ? 0 : t < la ? (P * t) / la : t < p1 ? P : t < p2 ? P - ((P - G) * (t - p1)) / lm : t < tb - lo ? G : t < tb ? (G * (tb - t)) / lo : 0);
  const lie = new Float32Array(n + 1);
  for (let j = 0; j <= n; j++) lie[j] = hillLie(Z(j));
  const design = new Float32Array(n + 1);
  const D = new Float32Array(n + 1);
  const crest = lip - a;
  const F = new Float64Array(n + 1); // how far it has fallen from the lip
  for (let j = jl + 1; j <= n; j++) {
    // (Simpson over each step: the slope is piecewise linear, so this is all but exact)
    const ta = T[j - 1];
    const tc = T[j];
    F[j] = F[j - 1] + ((tc - ta) * (slope(ta) + 4 * slope((ta + tc) / 2) + slope(tc))) / 6;
  }
  for (let j = 0; j <= n; j++) {
    const z = Z(j);
    const t = T[j];
    let y;
    if (z <= lip) {
      // the crest is level (the approach eases up or down to it: hillTread); the land under it eases from its own lie to the crest's
      design[j] = 0;
      D[j] = -(lie[j] - lie[0]) * sstep((z - a) / crest);
      continue;
    } else {
      y = -F[j];
      if (z > zb) y += (lie[j] - lie[jb]) * sstep((z - zb) / (e - zb)); // the run-out eases back to the lie of the land
    }
    design[j] = y;
    D[j] = y - (lie[j] - lie[0]); // the datum falls with the tread, the hills' own rise and fall taken out
  }
  // earlier hills' falls and the Sidewinders' before this one
  let before = swDatum(a);
  for (let q = 0; q < i; q++) before += grandHill(q).fall;
  const h = F[jb];
  let jp = jl;
  while (jp < n && T[jp] < p2) jp++;
  const plunge = { len: p2, grade: P, fall: F[jp] }; // (from the lip to where the face's own grade is reached)
  // arc-length table for the ruts and their strip (trail parameter every HILL_STEP m of trail from a)
  const tA = T[0];
  const tE = T[n];
  const m = Math.floor((tE - tA) / HILL_STEP);
  const S = new Float64Array(m + 1);
  let jj = 0;
  for (let q = 0; q <= m; q++) {
    const t = tA + q * HILL_STEP;
    while (jj < n - 1 && T[jj + 1] < t) jj++;
    S[q] = Z(jj) + ((t - T[jj]) / (T[jj + 1] - T[jj])) * HILL_STEP;
  }
  const n0 = Math.round(-tA / HILL_STEP);
  const rng = makeRng(hash2i(def.k, 5113, SEED));
  const rut0 = Math.max(T[Math.min(n, Math.round(L.rin / HILL_STEP))], p2 + 2); // (below the plunge)
  const rut1 = Math.min(tb - 4, T[Math.max(0, Math.round((e - L.rout - a) / HILL_STEP))]);
  const zAt = (t) => {
    const u = clamp(t / HILL_STEP + n0, 0, S.length - 1.001);
    const q = Math.floor(u);
    return S[q] + (S[q + 1] - S[q]) * (u - q);
  };
  // The ruts: water-cut grooves of HILL_RUT_LEN m each, staggered and overlapping down the face, either side of the riding line
  // in a near lane (HILL_RUT_LANE[0] m out) or a far one ([1]), wandering a little of their own. The riding line weaves within the
  // worn tread (hillWeave), so the grooves cross the tread from side to side and the clean ribbon between them is somewhere else at
  // every point. Kept: a groove's wall 0.82 m from the line at the least (the ribbon), 0.15 m from any other, inside the worn tread.
  const ruts = [];
  const pos = (r, t) => r.side * (r.d0 + r.dA * Math.sin((t * Math.PI * 2) / r.dL + r.ph));
  const fits = (r) => {
    for (let t = r.t0; t <= r.t1; t += 0.5) {
      const c = pos(r, t);
      if (Math.abs(c) - r.hw - r.dA * 0 < HILL_RIBBON + 0.02) return false;
      if (Math.abs(c + hillWeave(L, zAt(t))) + r.hw > HILL_WORN + 0.8) return false; // (inside the worn tread)
      for (const q of ruts) if (q.side === r.side && t >= q.t0 && t <= q.t1 && Math.abs(c - pos(q, t)) - r.hw - q.hw < 0.15) return false;
    }
    return true;
  };
  for (const side of [1, -1]) {
    let t = rut0 - 6 + 14 * rng();
    let lane = rng() < 0.5 ? 0 : 1;
    let tries = 0;
    while (t < rut1 - 12 && tries++ < 60) {
      const len = HILL_RUT_LEN[0] + (HILL_RUT_LEN[1] - HILL_RUT_LEN[0]) * rng();
      const r = {
        side, t0: t, t1: Math.min(t + len, rut1 + 4), d0: 0, dA: 0.04 + 0.06 * rng(), dL: 30 + 30 * rng(), ph: rng() * Math.PI * 2,
        hw: 0.14 + 0.03 * rng(), dep: 0.1 + 0.05 * rng(), ph2: rng() * Math.PI * 2,
      };
      const jit = 0.06 * rng();
      let put = false;
      for (const ln of [lane, 1 - lane]) {
        r.d0 = HILL_RIBBON + 0.03 + r.hw + r.dA + HILL_RUT_LANE[ln] + jit;
        if (fits(r)) {
          ruts.push(r);
          lane = 1 - ln;
          put = true;
          break;
        }
      }
      t += put ? len * (0.3 + 0.4 * rng()) : 8; // (no room there: try a little further down)
    }
  }
  // a loose handful of trees near the crest and down the upper face's sides (the owner: "maybe a few trees near the top to show
  // the angle a bit more?"): HILL_TREES, HILL_TREE_OFF m out, thinning to none HILL_TREE_T m down; forest.js plants them
  const trees = [];
  const nTrees = HILL_TREES[0] + Math.floor(rng() * (HILL_TREES[1] - HILL_TREES[0] + 1));
  for (let q = 0; q < nTrees; q++) {
    const t = HILL_TREE_T[0] + (HILL_TREE_T[1] - HILL_TREE_T[0]) * Math.pow(rng(), 1.8);
    const off = (rng() < 0.5 ? -1 : 1) * (HILL_TREE_OFF[0] + (HILL_TREE_OFF[1] - HILL_TREE_OFF[0]) * rng());
    trees.push({ t, off, scale: 0.85 + 0.35 * rng(), u: rng() });
  }
  // then more on the left (+x, the rider's left going down) at the top, spaced irregularly, so their trunks stand against the
  // slope (the owner: "Try a few more trees on the left at the top and then a couple near the edge further down to try and show depth?")
  const nLeft = HILL_LEFT[0] + Math.floor(rng() * (HILL_LEFT[1] - HILL_LEFT[0] + 1));
  for (let q = 0; q < nLeft; q++) {
    const t = HILL_LEFT_T[0] + ((HILL_LEFT_T[1] - HILL_LEFT_T[0]) * (q + 0.2 + 0.6 * rng())) / nLeft;
    trees.push({ t, off: HILL_LEFT_OFF[0] + (HILL_LEFT_OFF[1] - HILL_LEFT_OFF[0]) * rng(), scale: 0.85 + 0.4 * rng(), u: rng() });
  }
  // ... and a few out at the hillside's edge further down, spread out
  const nEdge = HILL_EDGE[0] + Math.floor(rng() * (HILL_EDGE[1] - HILL_EDGE[0] + 1));
  for (let q = 0; q < nEdge; q++) {
    const t = 80 + ((tb - 85) * (q + 0.25 + 0.5 * rng())) / nEdge;
    const off = (q % 2 ? -1 : 1) * (HILL_EDGE_OFF[0] + (HILL_EDGE_OFF[1] - HILL_EDGE_OFF[0]) * rng());
    trees.push({ t, off, scale: 0.9 + 0.4 * rng(), u: rng() });
  }
  const dxl = hillDX(L, lip);
  // the ruts run where the line is straight: from the end of the ramp onto it (the crest keeps a bend of the wander's own) to the
  // start of the ramp off it (the face's foot bends back to the wander)
  d = hillRecs[i] = {
    kind: 'hill', i, k: def.k, s: lip, x: hillX(L, lip), z: lip, a, b: e, end: zb, len: tb, h, grade: G, side: def.side,
    w: Math.sqrt(1 + dxl * dxl), heading: Math.atan(dxl), top: lie[0] + before, fall: D[n], before,
    rutEnd: e, rut0, rut1, plunge, design, D, T, lie, n, ruts, S, n0, STEP: HILL_STEP, line: L, trees: null,
  };
  // the trees, placed on the trail's own frame t m from the lip
  d.trees = trees.map((tr) => {
    const u = clamp(tr.t / HILL_STEP + n0, 0, S.length - 1.001);
    const q = Math.floor(u);
    const s = S[q] + (S[q + 1] - S[q]) * (u - q);
    const dx = hillDX(L, s);
    const inv = 1 / Math.sqrt(1 + dx * dx);
    return { t: tr.t, off: tr.off, x: hillX(L, s) + inv * tr.off, z: s - dx * inv * tr.off, scale: tr.scale, u: tr.u };
  });
  return d;
}
/** Read a hill's z table at z (clamped to its ends). */
function hillTable(d, A, z) {
  const u = (z - d.a) / HILL_STEP;
  if (u <= 0) return A[0];
  if (u >= d.n) return A[d.n];
  const j = Math.floor(u);
  return A[j] + (A[j + 1] - A[j]) * (u - j);
}
/** What the grand hills add to the datum at z: the falls of those behind, and the one z is in. */
function hillDatum(z) {
  if (z <= hillFirst) return 0;
  let sum = 0;
  for (let i = 0; i < HILL_DEFS.length; i++) {
    const L = hillLine(i);
    if (z <= L.a) break;
    const d = grandHill(i);
    sum += z >= L.e ? d.fall : hillTable(d, d.D, z);
  }
  return sum;
}
/** The grand hill whose zone covers trail parameter s (with `margin` more either end), or null. */
function hillNear(s, margin = 0) {
  if (s < hillFirst - margin) return null;
  for (let i = 0; i < HILL_DEFS.length; i++) {
    const L = hillLine(i);
    if (s > L.a - margin && s < L.e + margin) return grandHill(i);
  }
  return null;
}
/** 1 inside a grand hill's zone and the last 8 m up to it, 0 away from it, eased over 30 m beyond that and 12 m past its end (ordinary: nothing else on the tread, no kicker on the way up to the crest). */
function hillZone(s) {
  const d = hillNear(s, 38);
  return d ? 1 - Math.max(smoothstep(0, 30, d.a - 8 - s), smoothstep(0, 12, s - d.b)) : 0;
}
const HILL_IN = [35, 12]; // the design takes over from the tread there would be from this far before the zone to this far into it (the lie read 40 m ahead already feels the hill there)
/** The tread at trail parameter s on a grand hill (or HILL_IN[0] before it): the design, taking over from `h` (what it would be) and handing back over the last 15 m. */
function hillTread(d, s, h) {
  const w = smoothstep(d.a - HILL_IN[0], d.a + HILL_IN[1], s) * (1 - smoothstep(d.b - 15, d.b, s));
  return h + (d.top + hillTable(d, d.design, s) - h) * w;
}
/**
 * What a grand hill does to the wild ground at (x, z) (added to it): across a band either side of
 * the trail the rolling hills are pressed to the lie along the line (the smallest of them kept), so
 * the face falls straight down the line, not across it. 0 away from one.
 */
function hillPress(x, z, d) {
  const along = sstep((z - d.a) / 30) * sstep((d.b - z) / 30);
  if (along <= 0) return 0;
  const off = Math.abs(offTrail(x, z));
  if (off >= HILL_BAND[1]) return 0;
  const w = along * (1 - smoothstep(HILL_BAND[0], HILL_BAND[1], off));
  const xt = trailX(z);
  const target = hillTable(d, d.lie, z) + 1.3 * (nC(x / 62, z / 62) - nC(xt / 62, z / 62)) * 0.6;
  return w * (target - hills(x, z));
}
/** 0..1 how much forest a grand hill leaves at (x, z): none on the face, HILL_OPEN either side; 1 elsewhere. */
function hillOpen(x, z) {
  const d = hillNear(z, 90);
  if (!d) return 1;
  const along = smoothstep(d.a - 90, d.a - 40, z) * (1 - smoothstep(d.b, d.b + 45, z)); // (by z: the face may run across the slope a little)
  if (along <= 0) return 1;
  const edge = HILL_OPEN[0] + 10 * nC(x / 41, z / 41 + 7);
  return 1 - along * (1 - smoothstep(edge, edge + HILL_OPEN[1] - HILL_OPEN[0], Math.abs(offTrail(x, z))));
}
export const HILL_WORN = 1.4; // m either side that a grand hill's dirt is wider than the tread (dirtDistance: the ground's colour, the grass kept off it)
/** 0..1 how worn a grand hill's line is at trail parameter s: from just before the lip to the end of the run-out. */
export function hillWorn(s) {
  const d = hillNear(s, 20);
  return d ? smoothstep(d.s - 10, d.s + 2, s) * (1 - smoothstep(d.end + 10, d.b + 15, s)) : 0;
}
/** 0..1 how much (x, z) is out on a grand hill's open hillside, for the haze (env.js: it thins there, so the whole face shows from the crest and from the foot). */
export function hillView(x, z) {
  const d = hillNear(z, 80);
  if (!d) return 0;
  const along = smoothstep(d.a - 80, d.a - 20, z) * (1 - smoothstep(d.b + 20, d.b + 80, z));
  return along > 0 ? along * (1 - smoothstep(60, 160, Math.abs(offTrail(x, z)))) : 0;
}
/** 0..1 how bare a grand hill leaves (x, z): 1 on its open hillside (forest.js: no saplings there and few bushes; trees by treeDensity). */
export function hillBare(x, z) {
  return 1 - hillOpen(x, z) * vistaOpen(x, z); // (and a vista's open valley: vistaplan.js)
}
/** How deep a hill's ruts are, t m of trail from the lip (0..1): where the line is straight, `rut0` to `rut1`. */
function hillRutStrength(d, t) {
  return smoothstep(d.rut0, d.rut0 + 8, t) * (1 - smoothstep(d.rut1 - 10, d.rut1, t));
}
function hillRutC(d, r, t) {
  return r.side * (r.d0 + r.dA * Math.sin((t * Math.PI * 2) / r.dL + r.ph));
}
/** Where across the tread (m from the centre line, + toward +x) groove r of hill d runs, t m of trail from its lip (tests). */
export const hillRutCentre = (d, r, t) => hillRutC(d, r, t);
/** The trees a grand hill plants (forest.js) with x in [x0, x1) and z in [z0, z1): { x, z, scale, u (0..1: which kind) }. */
export function hillTreesIn(x0, z0, x1, z1, out = []) {
  for (const d of trailGrandHills(z0 - 120, z1 + 120)) for (const tr of d.trees) if (tr.x >= x0 && tr.x < x1 && tr.z >= z0 && tr.z < z1) out.push(tr);
  return out;
}
function hillRutDep(r, t) {
  if (t <= r.t0 || t >= r.t1) return 0;
  return r.dep * (1 + 0.15 * Math.sin(t * 0.7 + r.ph2)) * smoothstep(r.t0, r.t0 + HILL_RUT_FADE, t) * (1 - smoothstep(r.t1 - HILL_RUT_FADE, r.t1, t));
}
/** True at trail parameter s and `dd` m from the centre line if that is within `reach` of a grand hill's tread (fauna.js blocked). */
export function inGrandHill(s, dd, reach = 14) {
  return Math.abs(dd) < reach && !!hillNear(s, 10);
}
/**
 * Each grand hill whose lip lies in [s0, s1): { kind: 'hill', s (the lip), a / b (its zone), end (the
 * bottom of the face), len (m of trail from the lip to the bottom), h (m the face falls), grade, fall
 * (how much lower the land lies beyond it), x, z, w, heading, side, ruts }. Read-only objects, in order.
 */
export function trailGrandHills(s0, s1, out = []) {
  for (let i = 0; i < HILL_DEFS.length; i++) {
    const L = hillLine(i);
    if (L.lip >= s0 && L.lip < s1) out.push(grandHill(i));
  }
  return out;
}
/** The grand hill a rider at trail parameter s is coming to or is on (lip within `ahead` m, bottom not yet behind), or null. */
function hillAhead(s, ahead) {
  if (s < hillFirst - ahead - 50) return null;
  for (let i = 0; i < HILL_DEFS.length; i++) {
    const L = hillLine(i);
    if (L.lip - s < ahead && s < L.zb + 3) return grandHill(i);
  }
  return null;
}
/** The GRAND HILL sign of a hill: like the LONG STEEP sign, `kind: 'grandhill'`, HILL_SIGN_LEAD m of trail before the lip, on its `side`. */
function hillSign(d) {
  if (d.sign === undefined) {
    d.sign = null;
    for (const side of [d.side, -d.side]) {
      for (const slide of [0, -3, 3, -6, 6]) {
        const g = signSpot({ s0: d.s, dir: null, severity: 'grandhill' }, HILL_SIGN_LEAD + slide, side * SIGN_OFFSET);
        if (!g) continue;
        g.kind = 'grandhill';
        g.drop = d;
        d.sign = g;
        return g;
      }
    }
  }
  return d.sign;
}
/** The GRAND HILL signs standing at trail parameters in [s0, s1), in order. */
export function trailHillSigns(s0, s1, out = []) {
  for (const d of trailGrandHills(s0, s1 + HILL_SIGN_LEAD + 12)) {
    const g = hillSign(d);
    if (g && g.s >= s0 && g.s < s1) out.push(g);
  }
  return out;
}
/** The GRAND HILL sign standing within a few metres of world z, or null (for signDistance / signCollide). */
function hillSignNear(z) {
  const d = hillAhead(z - 3, HILL_SIGN_LEAD + 16);
  const g = d ? hillSign(d) : null;
  return g && Math.abs(g.z - z) < 8 ? g : null;
}

// The FLOW SECTION sign: brown and white like the PUMP TRACK sign, by the tread where a section begins.
export const FLOW_SIGN_IN = 4; // m of trail into the zone that it stands (the first wall begins about 10 m on)
function flowSign(r) {
  if (r.sign === undefined) {
    r.sign = null;
    const first = trailBerms(r.a, r.b)[0];
    const away = first ? -first.outside : 1; // across the tread from the first wall
    for (const side of [away, -away]) {
      for (const slide of [0, 2, -2, 4]) {
        const g = signSpot({ s0: r.a, dir: null, severity: 'flow' }, -FLOW_SIGN_IN - slide, side * SIGN_OFFSET);
        if (!g) continue;
        g.kind = 'flow';
        g.zone = r;
        r.sign = g;
        return g;
      }
    }
  }
  return r.sign;
}
/** The FLOW SECTION signs standing at trail parameters in [s0, s1), in order. */
export function trailFlowSigns(s0, s1, out = []) {
  for (const r of trailFlows(s0 - 30, s1 + 30)) {
    const g = flowSign(r);
    if (g && g.s >= s0 && g.s < s1) out.push(g);
  }
  return out;
}
/** The FLOW SECTION sign standing within a few metres of world z, or null (for signDistance / signCollide). */
function flowSignNear(z) {
  const list = flowList();
  if (z < flowLo - 12 || z > flowHi) return null;
  for (const d of list) {
    if (Math.abs(z - d.a - FLOW_SIGN_IN) > 16) continue;
    const g = flowSign(flowRec(d));
    return g && Math.abs(g.z - z) < 8 ? g : null;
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
// (none beside a berm jump, bermjumps.js: the bench under its ramp and landing is the tread's height, so the tread is plain there; its rocks and roots stay)
const rollerGate = (s) => smoothstep(0.35, 0.6, nB(s / 140, 77.7)) * ordinary(s) * (1 - jumpHold(s));
const kickerGate = (s) => smoothstep(0.38, 0.52, nC(s / 95, 12.3)) * (1 - rollerGate(s)) * ordinary(s) * (1 - jumpHold(s));
/** False on a kicker's ramp (the tread's own, from its foot to its lip): skillplan.js keeps its features and their run-ins off them. */
const treadPlain = (s) => !(kickerGate(s) > 0 && mod(s, KICKER_PERIOD) < KICKER_LENGTH);
/** Ordinary trail at s as far as places and zones go (ordinary() is 1; the profile's gates are not asked): for bermjumps.js's picker, which must not read the profile. */
export const treadFree = (s) => ordinaryOwn(s) === 1 && brushHold(s) === 0 && slowHold(s) === 0;
// the gate is read at the lip, so one whole climb + ledge shares a single height
const dropGate = (s) => {
  const lip = Math.floor(s / DROP_PERIOD) * DROP_PERIOD + DROP_LIP;
  const size = 0.62 + 0.38 * (hash2i(Math.floor(s / DROP_PERIOD), 77, SEED) / 4294967296); // ledges of 0.5 to 0.8 m
  return size * smoothstep(-0.05, 0.2, nD(lip / 120, 17.9)) * (1 - smoothstep(0, 0.3, kickerGate(lip) + rollerGate(lip))) * (ordinary(lip) === 1 && ordinary(lip - DROP_CLIMB) === 1 && jumpHold(lip - 1) === 0 && jumpHold(lip + 2) === 0 ? 1 : 0);
};

/** The hills low-passed along the trail (+-40 m): what the tread would be with nothing built on it. */
export const landLie = (s) => smoothBase(s); // (brushplan.js: a brush run's tread is exactly this)
function smoothBase(s) {
  let h = 0;
  for (let i = -4; i <= 4; i++) {
    const q = s + i * 10;
    h += PROFILE_W[i + 4] * baseHeight(lieX(q), q); // (lieX: the trail, or the wander inside a flow section)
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
  // a flow section: its evened tread
  const flow = flowAt(s);
  if (flow) h = flowBase(flow, s, h);
  // a long steep: inside its footprint the tread is its design, blended into the land over the two climbs
  const long = longNear(s);
  if (long) h = longProfile(long, s, h);
  // a grand hill: its design, from the crest to the run-out
  const hill = hillNear(s, HILL_IN[0]);
  if (hill) h = hillTread(hill, s, h);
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
function trailHeight(s) {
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
const _jmp = { h: 0, bench: 0, flat: 0, dirt: 0 };
const _spl = { w: 0, c: 0, rw: 0.8, island: 0 };
const ISLAND_RISE = 0.07; // m a split's island stands above its two paths, in the middle (a smooth mound: no kerb)
/**
 * Sample the ground. Returns height; if `out` is given also writes
 * out.h, out.d (signed distance to trail centre), out.s (trail parameter).
 */
function groundHeight(x, z, out) {
  const nt = nearestTrail(x, z, _s);
  // (kept: the first look at a landmark below sites it, which samples the ground again with the same _s)
  const ns = nt.s;
  const nd = nt.d;
  const ad = Math.abs(nt.d);
  const mtn = mountainAt(z);
  const gh = mtn ? null : hillNear(z);
  const wild = (mtn ? mtnGround(mtn, x, z, baseHeight(x, z), 1.3 * nC(x / 62, z / 62)) : baseHeight(x, z)) + detailHeight(x, z) + longCut(x, z) + (gh ? hillPress(x, z, gh) : 0);
  let h;
  let lumps = 0; // what the shoulder's roughness adds to h here
  // a berm on the outside of a bend: a wall of packed dirt, as smooth as the tread
  _bq = 0;
  _bh = 0;
  const berm = ad < BERM_REACH ? bermAt(nt.s, nt.d) : 0;
  // a berm jump (bermjumps.js): a ramp and a boulder on the shoulder at a berm's end, on a bench widened for it
  const jz = ad < JUMP_REACH ? jumpGround(ns, nd, _jmp) : null;
  const jump = jz ? _jmp.h : 0;
  const jumpFlat = jz ? _jmp.flat : 0;
  const jumpDirt = jz ? _jmp.dirt : 0;
  const jumpBench = jz ? _jmp.bench : 0;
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
  if (jumpBench > 0) bad = Math.max(0, bad - jumpBench);
  if (bad >= TRAIL_BLEND) {
    h = wild;
  } else {
    const th = trailHeight(nt.s);
    // slightly dished tread with a soft shoulder (lumpy, except where a berm's wall has been built on it)
    lumps = 0.035 * nD(x / 0.9, z / 0.9) * smoothstep(0.5, 1.4, tad) * (1 - smoothstep(0.02, 0.12, berm)) * (1 - Math.max(longZone(nt.s), rutZone(nt.s), jumpFlat)); // (and swept off a long steep or a rut section: the ruts are its roughness; and a berm jump's shoulder)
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
  h += berm + jump;
  if (jumpDirt > 0 && Math.max(jump, 0.15 * jumpDirt) > _bh) {
    _bq = 0.5; // packed dirt, as a roller's side: tread to the physics, dirt to the terrain shader
    _bh = Math.max(jump, 0.15 * jumpDirt);
  }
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
  if (flowAt(s)) return null; // nor anywhere in a flow section (its first and last metres are still ordinary to the profile: flowHold)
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
function trailObstacles(s0, s1, out = []) {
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
function obstacleAt(x, z, out) {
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
function trailDrops(s0, s1, out = []) {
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
// What a sign is, in metres: signs.js draws it from these and the physics runs into the same
// numbers (one geometry, as railCollide is for a bridge's rails). The post is a square stick on
// the foot (x, z); the panel is a thin plate SIGN_FACE_Z in front of it, centred on it, its width
// along the sign's own +x, which a yaw turns to (cos yaw, -sin yaw) in the world (three.js, about
// +y), facing along (sin yaw, cos yaw). The owner: "And if the rider hits a sign and not just the
// sign post they should go down."
export const SIGN_POST = 0.09; // the post's square section (drawn; SIGN_POST_RADIUS is its round stand-in)
export const SIGN_POST_TOP = 2.55;
export const SIGN_FACE_Z = SIGN_POST / 2 + 0.012;
const WARN_PANEL = { w: 1.0, h: 1.4, centre: 2.0 }; // a warning sign's portrait panel, 1.3 to 2.7 m up
const TUT_PANEL = { w: 1.2, h: 1.68, centre: 1.84 }; // every other kind's (1.2 times, a little lower: 1.0 to 2.68 m up) so lettering reads
for (const P of [WARN_PANEL, TUT_PANEL]) Object.assign(P, { bottom: P.centre - P.h / 2, top: P.centre + P.h / 2 });
/** The face a sign record shows: its `kind`, or a warning sign's severity and way ('hairpin-left'). */
export const signFace = (g) => g.kind ?? g.severity + '-' + g.dir;
/** A face's panel: { w, h (m), centre, bottom, top (m above the foot of the post) }. Warning faces are the small one. */
export function signPanel(face) {
  return face.startsWith('sharp-') || face.startsWith('hairpin-') ? WARN_PANEL : TUT_PANEL;
}
/**
 * A circle (x, z, radius) whose body spans heights y0 to y1 against sign g's panel, a plate with
 * no thickness: null, or `out` filled as Forest.collide does. (px, pz), where the circle was a step
 * before, says which side of the plate it is on, so a centre that has crossed it in one step is still
 * pushed back out the way it came (railCollide's rule). The foot's height is the mesh's own.
 */
export function signPanelHit(g, x, z, radius, y0, y1, out, px = x, pz = z) {
  const P = signPanel(signFace(g));
  const fx = Math.sin(g.yaw);
  const fz = Math.cos(g.yaw);
  const cx = g.x + fx * SIGN_FACE_Z;
  const cz = g.z + fz * SIGN_FACE_Z;
  const ex = x - cx;
  const ez = z - cz;
  const u = ex * fz - ez * fx; // along the width: (cos yaw, -sin yaw)
  const n = ex * fx + ez * fz; // out of the face
  const hw = P.w / 2;
  if (Math.abs(u) > hw + radius || Math.abs(n) > radius + 0.5) return null;
  const pn = (px - cx) * fx + (pz - cz) * fz;
  const side = pn !== 0 ? Math.sign(pn) : n !== 0 ? Math.sign(n) : 1;
  const du = u - clamp(u, -hw, hw);
  let nu = 0;
  let nn = side;
  let depth;
  if (du === 0 || Math.sign(n) !== side) {
    // square to the face (or through it this step): back out on the side it came from
    if (side * n >= radius) return null;
    depth = radius - side * n;
  } else {
    // round an edge
    const d = Math.hypot(du, n);
    if (d >= radius) return null;
    nu = du / d;
    nn = n / d;
    depth = radius - d;
  }
  if (g.foot === undefined) g.foot = groundHeight(g.x, g.z); // (as signs.js stands it; once, and never while a sign is being placed)
  if (y1 < g.foot + P.bottom || y0 > g.foot + P.top) return null; // under it or over it
  out.nx = nu * fz + nn * fx;
  out.nz = -nu * fx + nn * fz;
  out.depth = depth;
  return out;
}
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
  const hill = hillSignNear(z);
  if (hill) best = Math.min(best, Math.hypot(hill.x - x, hill.z - z));
  const slow = slowSignNear(z);
  if (slow) best = Math.min(best, Math.hypot(slow.x - x, slow.z - z));
  const lb = bridgeSignNear(z);
  if (lb) best = Math.min(best, Math.hypot(lb.x - x, lb.z - z));
  const fl = flowSignNear(z);
  if (fl) best = Math.min(best, Math.hypot(fl.x - x, fl.z - z));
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
  for (const post of [pz && pumpSign(pz), steep, longSignNear(z), hillSignNear(z), slowSignNear(z), bridgeSignNear(z), flowSignNear(z)]) {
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
const _near = [];
/** Every sign whose post stands within `reach` m (< 8) of world z, the skills' (`skills`) too, into _near. */
function nearSigns(z, reach, skills) {
  if (tutorial === null) tutorialSigns();
  _near.length = 0;
  const pz = pumpNear(z);
  const sk = skills && skillNear(z);
  for (const g of [pz && pumpSign(pz), steepSignNear(z), longSignNear(z), hillSignNear(z), slowSignNear(z), bridgeSignNear(z), sk && sk.sign]) if (g && Math.abs(g.z - z) < reach) _near.push(g);
  if (z < tutorialReach) for (const g of tutorial) if (Math.abs(g.z - z) < reach) _near.push(g);
  const c0 = Math.max(0, Math.floor((z - reach) / SIGN_CHUNK));
  for (let c = c0; c * SIGN_CHUNK < z + reach + SIGN_BACK; c++) for (const g of signChunk(c).signs) if (Math.abs(g.z - z) < reach) _near.push(g);
  return _near;
}
/**
 * The panels as something a rider's body runs into: a circle (x, z, radius) spanning heights y0 to
 * y1, coming from (px, pz). Same contract as signCollide; the skills' signs are skillplan.js's.
 */
export function signPanelCollide(x, z, radius, y0, y1, out, px, pz) {
  for (const g of nearSigns(z, 3, false)) if (signPanelHit(g, x, z, radius, y0, y1, out, px, pz)) return out;
  return null;
}
/** Whether any sign (the skills' too) stands within 8 m of world z: the traffic looks harder there (passersby.js). */
export const signsAbout = (z) => nearSigns(z, 8, true).length > 0;
export const SIGN_LANE_CLEAR = 0.45; // m between a panel's inner edge and the centre of a friend (or passer-by) going by: a board's 0.2 and room to wander
const _sl = { s: 0, d: 0 };
/**
 * How far off the centre line, on `side` (+1: the +x side), anyone keeping to the trail may be at
 * trail parameter s and stay SIGN_LANE_CLEAR clear of every sign's panel (Infinity where none
 * stands within 6 m of trail parameter). The panel's inner edge is measured on the panel itself.
 */
const laneCache = new Map(); // (by half metre of s and side: friends ask four times a step)
export function signLane(s, side) {
  const key = Math.round(s * 2) * 2 + (side > 0 ? 1 : 0);
  let lane = laneCache.get(key);
  if (lane !== undefined) return lane;
  if (laneCache.size > 512) laneCache.clear();
  lane = signLaneAt(Math.round(s * 2) / 2, side);
  laneCache.set(key, lane);
  return lane;
}
function signLaneAt(s, side) {
  let lane = Infinity;
  for (const g of nearSigns(s, 6, true)) {
    if (g.side !== side || Math.abs(g.s - s) > 6) continue;
    if (g.inner === undefined) {
      const hw = signPanel(signFace(g)).w / 2;
      const fx = Math.sin(g.yaw);
      const fz = Math.cos(g.yaw);
      g.inner = Infinity;
      for (const u of [-hw, hw]) g.inner = Math.min(g.inner, Math.abs(nearestTrail(g.x + fx * SIGN_FACE_Z + u * fz, g.z + fz * SIGN_FACE_Z - u * fx, _sl).d));
    }
    lane = Math.min(lane, g.inner - SIGN_LANE_CLEAR);
  }
  return lane;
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
    else if (place.type === 'meadow' && !HILL_DEFS.some((h) => h.k === k)) {
      // a barn out in the field, its doors toward the trail (not on a grand hill: its meadow is the hillside)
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
function treeDensity(x, z) {
  const open = landmarkOpen(x, z) * pumpOpen(x, z) * flowOpen(x, z) * longOpen(x, z) * hillOpen(x, z) * vistaOpen(x, z); // a landmark's yard, a power line's cut, a pump track's clearing, a long steep's gully, a grand hill's open hillside, a vista's valley (vistaplan.js)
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
function openness(x, z) {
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
const BERM_BACK = 3.3; // m from the crest down the back to the ground (2.6 until the walls went up 25%: a rider over the top fell further)
export const BERM_REACH = BERM_W + BERM_BACK; // nothing of a berm is further than this from the centre line
// m: the wall on every switchback of a Sidewinder. Lower than a pump track's 0.85: the ground beyond a
// hairpin falls away down the hillside, and a rider who overshot one at 8 m/s was thrown 1.6 m up off a
// 0.85 m crest and wiped out landing at five hairpins of 33 (0.7 m: two; 0.6 m: none, 1.0 m of air at most)
const SW_BERM = 0.6;
export const BERM_START = 130; // no berm before this (the tutorial signs' stretch stays as it was)
const BERM_K0 = 1 / 45; // a bend, for this purpose, is where the trail is tighter than 45 m
// The wall covers the WHOLE curve (the owner: "they do not go through the curve far enough. You need
// to be able to ride the berm through and out of the corners"): it stands at full height from where
// the trail starts to bend (tighter than BERM_EASE, at most BERM_EXT before the tight part, and at
// least BERM_LEAD before it) until it is straight again after the exit, and grows over BERM_RAMP
// metres of trail before that and dies away over as many after. (It first rose with the curvature
// itself: a bend that tightens in 5 m then raised its wall in 5 m, and at 10 m/s that is a kicker:
// boards flew off it. Never under BERM_RAMP_MIN 9 m, nor steeper than BERM_RATE: when the walls went
// up 25% the ramp went to 11 m and more, so a wall rises no faster along the trail than the old ones did.) A ramp never crosses the
// point where the trail turns the other way: an S's two walls each end there, and do not eat each other.
const BERM_RAMP = 11;
const BERM_RAMP_MIN = 9;
const BERM_RATE = 0.97 / 9; // m of wall per metre of trail at most: the old tallest wall over its 9 m ramp (a taller wall grows longer)
const BERM_LEAD = 2;
const BERM_EASE = 1 / 90; // m^-1: the trail is "straight again" below this curvature
const BERM_EXT = 22; // m: the most the full-height wall reaches beyond the tight part, either end
const BERM_STEP = 0.5;
const BERM_CHUNK = 256; // m of the trail parameter per table
const BERM_MARGIN = 160; // ...scanned this far beyond both ends, so a bend on a boundary is whole from either side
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
    // (mostly a parabola, eased at the crest: the lip does not throw a rider. 0.75 parabola + 0.25 smoothstep until the
    // walls went up 25%: at 1.21 m that lip was 31 degrees and threw a rider 1.24 m; 0.6 + 0.4 keeps it at 26, as the old 0.97 m wall's)
    return _bq * _bq * (0.6 + 0.4 * (3 - 2 * _bq));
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
  if (flowAt(s)) return turn >= 0.3 ? FLOW_BERM : 0; // every bend of a flow section (not a kink of the wander's where one begins)
  if (pumpAt(s)) return 1.22; // every bend of a pump track (0.98 until the owner's "The berms still need to be a bit taller")
  const zone = mountainAt(s);
  if (zone) return zone.sw && Math.abs(s - zone.s0) < SW_CORE ? SW_BERM : 0; // a mountain's tread is level across by rule (tests/mountain.test.mjs), hairpins included; a Sidewinder's switchbacks are all berms
  // The ordinary trail: a real corner (25 degrees and more) tighter than 32 m. Four in five of
  // those under 24 m get one, a third of the wider ones: a feature every couple of hundred
  // metres, not a wall on every curve.
  if (k < 1 / 32 || turn < 0.44) return 0;
  const chance = k > 1 / 24 ? 0.8 : 0.35;
  if (hash2i(i, 3391, SEED) / 4294967296 >= chance) return 0;
  return 0.75 + 0.46 * smoothstep(1 / 32, 1 / 20, k); // 0.75 to 1.21 m (0.6 to 0.97 until "a bit taller", 2026-11-30)
}
/** 0 where no berm may stand whatever the bend: beside water, at a cabin, on a lookout, by a pump track's circuit. */
function bermAllowed(s) {
  const fl = flowAt(s);
  if (fl) return smoothstep(0, 10, Math.min(s - fl.a, fl.b - s)); // (a flow section's walls stand inside its zone)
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
  a *= 1 - Math.max(steepZone(s), longZone(s), rutZone(s), hillZone(s), brushHold(s), slowCore(s)); // a steep drop, a long steep, a rut section, a grand hill, a brush run, a boulder garden or a split has the tread to itself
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
  // each side's walls apart (+x, -x): where two bends the same way share a stretch the wall is the
  // taller of the two there, never their sum; walls on opposite sides add as before
  const P = new Float32Array(n + 1);
  const N = new Float32Array(n + 1);
  const U = new Float32Array(count); // metres of trail from the start of the scan
  for (let q = 1; q < count; q++) U[q] = U[q - 1] + (D[q - 1] + D[q]) / 2;
  const sAt = (q) => (i0 + q) * BERM_STEP;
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
      if (H > 0 && bermAllowed(sAt(peak)) > 0.05) { // (not a wall left standing before a bend whose own stretch has none)
        // the whole curve: back from the tight part while the trail still bends this way (and
        // forward the same after it), to where it is straight again or BERM_EXT at most...
        let a = j;
        while (a > 0 && K[a - 1] * sg > BERM_EASE && U[j] - U[a - 1] <= BERM_EXT) a--;
        let b = e - 1;
        while (b < count - 1 && K[b + 1] * sg > BERM_EASE && U[b + 1] - U[e - 1] <= BERM_EXT) b++;
        // ...and where the trail really bends the other way (an S): no part of this wall beyond that.
        // Through the nearly straight crossover between them both walls stand, one each side (the
        // table keeps the two sides apart), so a rider carves off one and onto the next.
        const reach = BERM_EXT + BERM_RAMP + BERM_LEAD + 6;
        let za = a;
        while (za > 0 && K[za - 1] * sg > -BERM_EASE && U[a] - U[za - 1] <= reach) za--;
        let zb = b;
        while (zb < count - 1 && K[zb + 1] * sg > -BERM_EASE && U[zb + 1] - U[b] <= reach) zb++;
        let lo = K[Math.max(0, za - 1)] * sg <= -BERM_EASE ? U[za] : -Infinity;
        let hi = K[Math.min(count - 1, zb + 1)] * sg <= -BERM_EASE ? U[zb] : Infinity;
        // ...nor into a stretch that has the tread to itself (a zone's own fade can be quicker than a
        // wall may grow): the wall ends half way into its fade (half of what it is at the apex)
        const half = 0.5 * bermAllowed(sAt(peak));
        for (let q = peak; q >= za; q--) if (bermAllowed(sAt(q)) < half) { lo = Math.max(lo, U[q]); break; }
        for (let q = peak; q <= zb; q++) if (bermAllowed(sAt(q)) < half) { hi = Math.min(hi, U[q]); break; }
        let wA = Math.min(U[a], U[j] - BERM_LEAD); // full height from here...
        let wB = Math.max(U[b], U[e - 1] + BERM_LEAD); // ...to here
        const least = Math.max(BERM_RAMP_MIN, H / BERM_RATE);
        const u0 = Math.max(wA - Math.max(BERM_RAMP, least), lo);
        const u1 = Math.min(wB + Math.max(BERM_RAMP, least), hi);
        wA = Math.max(wA, u0 + least); // (a short run-up: full height a little later, never a steeper rise)
        wB = Math.min(wB, u1 - least);
        let top = 0;
        let q0 = -1;
        let q1 = -1;
        for (let q = za; q <= zb; q++) {
          if (U[q] <= u0 || U[q] >= u1) continue;
          const t = q - m;
          const v = H * smoothstep(u0, wA, U[q]) * smoothstep(u1, wB, U[q]) * bermAllowed(sAt(q));
          if (v <= 0) continue;
          if (q0 < 0) q0 = q;
          q1 = q;
          if (t >= 0 && t <= n) {
            if (sg < 0) P[t] = Math.max(P[t], v); // a bend toward +x has its outside on the -x side
            else N[t] = Math.max(N[t], v);
          }
          top = Math.max(top, v);
        }
        // +x is the rider's LEFT heading +z (physics.js), so a bend toward +x is a left-hander.
        // s0 / s1: the tight part (tighter than 45 m); w0 / w1: where the wall begins and ends.
        if (peak - m >= 0 && peak - m < n && top > 0.05) chunk.bends.push({ s0: sAt(j), s1: sAt(e - 1), apex: sAt(peak), radius: 1 / k, turn, dir: sg > 0 ? 'left' : 'right', outside: -sg, height: top, w0: sAt(q0), w1: sAt(q1) });
      }
    }
    j = e;
  }
  for (let t = 0; t <= n; t++) chunk.T[t] = P[t] - N[t];
  chunk.P = P;
  chunk.N = N;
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
/** The wall on one side at trail parameter s (side +1: the +x side, -1: the -x side), metres; 0 if none. */
function bermSide(s, side) {
  const c = Math.floor(s / BERM_CHUNK);
  if (c < 0) return 0;
  const W = side > 0 ? bermChunk(c).P : bermChunk(c).N;
  const f = (s - c * BERM_CHUNK) / BERM_STEP;
  const i = Math.min(Math.floor(f), W.length - 2);
  return W[i] + (W[i + 1] - W[i]) * (f - i);
}
/**
 * The berm at trail parameter s: its height in metres, signed by the side its wall stands on (+: the
 * +x side). In an S's crossover, where a wall stands each side, the +x one less the -x one (bermSide has each).
 */
function bermStrength(s) {
  const c = Math.floor(s / BERM_CHUNK);
  if (c < 0) return 0;
  const T = bermChunk(c).T;
  const f = (s - c * BERM_CHUNK) / BERM_STEP;
  const i = Math.min(Math.floor(f), T.length - 2);
  return T[i] + (T[i + 1] - T[i]) * (f - i);
}
/**
 * Height of the berm at d metres from the centre line (nearestTrail's d) at parameter s: the wall on
 * each side (both stand only in an S's crossover). Leaves _bq, _bh (of the taller of the two here).
 */
function bermAt(s, d) {
  const c = Math.floor(s / BERM_CHUNK);
  if (c < 0) return 0;
  const { P, N } = bermChunk(c);
  const f = (s - c * BERM_CHUNK) / BERM_STEP;
  const i = Math.min(Math.floor(f), P.length - 2);
  const p = P[i] + (P[i + 1] - P[i]) * (f - i);
  const m = N[i] + (N[i + 1] - N[i]) * (f - i);
  if (p === 0 && m === 0) return 0;
  const yp = p > 0 ? p * bermProfile(d) : 0;
  const qp = p > 0 ? _bq : 0;
  const ym = m > 0 ? m * bermProfile(-d) : 0;
  const qm = m > 0 ? _bq : 0;
  const y = yp + ym;
  _bq = yp >= ym ? qp : qm;
  if (y > 0) _bh = Math.max(yp, ym);
  else _bq = 0;
  return y;
}
/**
 * Every bend with a berm whose apex lies in [s0, s1): { s0, s1 (where the bend begins and
 * ends), apex, radius (the tightest, m), turn (radians), dir: 'left' | 'right', outside (+1:
 * the wall is on the +x side), height (m at the crest) }.
 */
function trailBerms(s0, s1, out = []) {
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
function dirtDistance(x, z, nt) {
  let d = Math.abs(nt.d);
  const worn = hillWorn(nt.s); // (a grand hill's line is worn bare HILL_WORN wider than the tread, as the owner's photos show it,
  if (worn > 0) d = Math.max(0, Math.abs(nt.d + hillWeaveAt(nt.s)) - HILL_WORN * worn); // centred on the tread's middle, which the riding line weaves about)
  splitShape(nt.s, _spl);
  if (_spl.w > 0) return Math.max(0, TREAD + Math.abs(d - _spl.c) - _spl.rw); // a split's two paths (slowplan.js)
  if (d < BERM_REACH && bermAt(nt.s, nt.d) > 0.03) return 0;
  d = Math.min(d, jumpDirtDistance(nt.s, nt.d)); // a berm jump's line of packed dirt (bermjumps.js)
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

// --- Sections ---------------------------------------------------------------------------------
// The owner: "What about making a trail editor that i could actually make some of these sections
// myself?"; "I just consider this a prototype that we may not keep so i do not want to screw
// anything up on the main game." A section (sections.js: the editor's JSON) is laid OVER the world,
// and the world under it is not touched: everything above this line is the base world, with or
// without a section, and none of it reads SEC. The names the rest of the game imports (trailX,
// groundHeight, ...) are the wrappers below; with no section each is `SEC === null ? base : ...`, so
// the game is the base world byte for byte, and outside a section's zone it is too, by construction
// (tests/sections.test.mjs holds both). The pickers (this file's own, and skillplan.js, slowplan.js,
// brushplan.js, bermjumps.js, burnplan.js, vistaplan.js, which import the base* names; fauna.js and
// passersby.js make their animals and posts inside baseWorld()) never see a section, so nothing of
// the world's own moves or goes because of one.
//   * `curve` shears the ground sideways with the trail: the ground at (x, z) is the base ground at
//     (x - shift(z) * w, z), w 1 within SHIFT_IN of the centre line and 0 beyond the section's
//     shiftOut. So the tread, its shoulder, the bench, the trees' clearance and every (s, d) the
//     physics reads go with the line; d is measured in the tread's own (base) metres, which on a
//     slanted stretch are shorter across the ground (sectioncheck.js reports a tread that narrows).
//   * `height` lifts the tread and the land HEIGHT_IN..HEIGHT_OUT beside it; `terrain` adds round
//     hills and hollows anywhere; authored kickers and drops are the profile's own shapes, on the
//     tread only (as rawProfile's are).
//   * Authored rocks, roots and berms are the game's own kinds with the game's own numbers, in the
//     same lists and tables (trailObstacles / obstacleAt, trailBerms / bermSide, out.q and out.b).
//   * What cannot go with a sculpt (a place's level tread and water, a bridge, a landmark, a pump
//     track, a steep, ruts, a skills feature, a slow area, a sign, a mountain...) is not suppressed:
//     the sculpt point or feature that would meet it is DROPPED, with a reason (setSection's report).
// Details: docs/features/editor.md.
let SEC = null;
/** Run fn with no section laid over the world (what a picker outside this file sees), and return what it returns. */
export function baseWorld(fn) {
  if (SEC === null) return fn();
  const s = SEC;
  SEC = null;
  try {
    return fn();
  } finally {
    SEC = s;
  }
}
/** The active section's report (setSection's), or null. */
export const getSection = () => (SEC ? SEC.report : null);
/** True where a section's curve moves the trail within `margin` m of z: animals and traffic, which are placed on the base world, keep out. */
export function sectionCurved(z, margin = 0) {
  if (SEC === null || !SEC.hasCurve) return false;
  // (never beyond the zone: outside it nothing changes, the animals and the traffic neither)
  const lo = Math.max(z - margin, SEC.a);
  const hi = Math.min(z + margin, SEC.b);
  return lo <= hi && SEC.inCurve((lo + hi) / 2, (hi - lo) / 2);
}

/** World x to the base world's x at the same z (the shear a curve makes). */
function secWarpX(x, z) {
  const c = SEC.shift(z);
  if (c === 0) return x;
  const lat = Math.abs(x - trailX(z) - c);
  return lat <= SHIFT_IN ? x - c : lat >= SEC.shiftOut ? x : x - c * (1 - smoothstep(SHIFT_IN, SEC.shiftOut, lat));
}
const secTrailX = (z) => (SEC === null ? trailX(z) : trailX(z) + SEC.shift(z));
const secTrailDX = (z) => (SEC === null ? trailDX(z) : trailDX(z) + SEC.shiftD(z));
// (the four below are trailAhead, trailLength, trailCurvature and trailHeading again, over the moved line: tests/sections.test.mjs holds them to the base's where nothing is moved)
function secTrailAhead(s, dist) {
  if (SEC === null || !SEC.hasCurve) return trailAhead(s, dist);
  const n = Math.max(1, Math.min(8, Math.ceil(Math.abs(dist) / 2.5)));
  for (let i = 0; i < n; i++) {
    const dx = secTrailDX(s);
    s += dist / n / Math.sqrt(1 + dx * dx);
  }
  return s;
}
function secTrailLength(a, b) {
  if (SEC === null || !SEC.hasCurve) return trailLength(a, b);
  const n = Math.max(1, Math.min(48, Math.ceil(Math.abs(b - a) / 3)));
  const h = (b - a) / n;
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const dx = secTrailDX(a + (i + 0.5) * h);
    sum += Math.sqrt(1 + dx * dx);
  }
  return sum * h;
}
function secTrailCurvature(s) {
  if (SEC === null || !SEC.hasCurve) return trailCurvature(s);
  const dx = secTrailDX(s);
  return Math.abs((secTrailDX(s + 0.1) - secTrailDX(s - 0.1)) / 0.2) / Math.pow(1 + dx * dx, 1.5);
}
const secTrailHeading = (z) => Math.atan(secTrailDX(z));
/** (physics.js trailSpeed looks for bends only where this is false: a curved stretch may have one) */
function secWanderOnly(a, b) {
  if (SEC !== null && SEC.hasCurve && (SEC.inCurve(a) || SEC.inCurve(b) || SEC.curveSpans.some((q) => q[0] >= a && q[0] <= b))) return false;
  return wanderOnly(a, b);
}
function secNearestTrail(x, z, out) {
  return SEC === null || !SEC.hasCurve ? nearestTrail(x, z, out) : nearestTrail(secWarpX(x, z), z, out);
}
/**
 * The point d metres to the +x side of the centre line at trail parameter s, into out ([x, z]): the
 * inverse of nearestTrail, with or without a section (in a curved stretch d is in the tread's own metres).
 */
export function trailPoint(s, d, out = [0, 0]) {
  const dx = trailDX(s);
  const inv = 1 / Math.sqrt(1 + dx * dx);
  out[1] = s - dx * inv * d;
  out[0] = trailX(s) + inv * d + (SEC === null ? 0 : SEC.shift(out[1]));
  return out;
}

/** The authored kickers' and drops' own height at s: a curve through samples PROFILE_STEP apart, as the profile is. */
function secProfile(s) {
  const P = SEC.P;
  const u = (s - SEC.P0) / PROFILE_STEP;
  const i = Math.floor(u);
  if (i < 1 || i > P.length - 3) return 0;
  const t = u - i;
  const p0 = P[i - 1];
  const p1 = P[i];
  const p2 = P[i + 1];
  const p3 = P[i + 2];
  if (p0 === 0 && p1 === 0 && p2 === 0 && p3 === 0) return 0;
  return p1 + 0.5 * t * (p2 - p0 + t * (2 * p0 - 5 * p1 + 4 * p2 - p3 + t * (3 * (p1 - p2) + p3 - p0)));
}
function secMound(x, z) {
  let sum = 0;
  const M = SEC.mounds;
  for (let i = 0; i < M.length; i++) {
    const m = M[i];
    const ex = x - m.x;
    const ez = z - m.z;
    const d2 = ex * ex + ez * ez;
    if (d2 < m.r2) sum += m.dy * 0.5 * (1 + Math.cos((Math.PI * Math.sqrt(d2)) / m.radius));
  }
  return sum === 0 ? 0 : sum * SEC.fade(z);
}
/** An authored berm's crest height (m) at trail parameter s; 0 outside it. */
function secWall(w, s) {
  if (s <= w.s0 || s >= w.s1) return 0;
  const f = (s - w.g0) / BERM_STEP;
  const i = Math.min(Math.floor(f), w.T.length - 2);
  return w.T[i] + (w.T[i + 1] - w.T[i]) * (f - i);
}
/** The authored walls on one side at s (the taller, where two overlap). */
function secBermSide(s, side) {
  let v = 0;
  for (const w of SEC.berms) if (w.outside === (side > 0 ? 1 : -1)) v = Math.max(v, secWall(w, s));
  return v;
}
/** The authored berms' height at (s, d). Leaves _bq (where across the wall) for the tallest. */
function secBermAt(s, d) {
  let y = 0;
  let q = 0;
  for (const w of SEC.berms) {
    const v = secWall(w, s);
    if (v <= 0) continue;
    const yw = v * bermProfile(w.outside > 0 ? d : -d);
    if (yw > y) {
      y = yw;
      q = _bq;
    }
  }
  _bq = q;
  return y;
}
/** What the section adds to the base ground at world (x, z), whose base sample (at xw) is o: its s and d. Writes o.q, o.b under an authored berm. */
function secLift(o, x, xw, z) {
  const S = SEC;
  const ad = Math.abs(o.d);
  let y = 0;
  if (S.hasHeight && ad < HEIGHT_OUT) {
    const l = S.liftRaw(o.s);
    if (l !== 0) y += l * S.fade(z) * (ad <= HEIGHT_IN ? 1 : 1 - smoothstep(HEIGHT_IN, HEIGHT_OUT, ad));
  }
  const onTread = ad <= TRAIL_HALF_WIDTH + 0.15 ? 1 : ad < TRAIL_BLEND ? 1 - smoothstep(TRAIL_HALF_WIDTH + 0.15, TRAIL_BLEND, ad) : 0;
  if (S.P !== null && onTread > 0) y += secProfile(o.s) * onTread;
  if (S.mounds.length) y += secMound(x, z);
  if (S.berms.length && ad < BERM_REACH) {
    const w = secBermAt(o.s, o.d);
    if (w > 0) {
      y += w;
      // (a wall is as smooth as the tread: the shoulder's lumps under it go, as under the trail's own berms)
      if (onTread > 0) y -= 0.035 * nD(xw / 0.9, z / 0.9) * smoothstep(0.5, 1.4, ad) * onTread * smoothstep(0.02, 0.12, w);
      if (w > o.b) {
        o.q = _bq;
        o.b = w;
      }
    }
  }
  return y;
}
const _sg = { h: 0, d: 0, t: 0, s: 0, q: 0, b: 0 };
function secGroundHeight(x, z, out) {
  if (SEC === null || z <= SEC.a || z >= SEC.b) return groundHeight(x, z, out);
  const o = out || _sg;
  const xw = SEC.hasCurve ? secWarpX(x, z) : x;
  const h = groundHeight(xw, z, o) + secLift(o, x, xw, z);
  o.h = h;
  return h;
}
const _ss = { h: 0, s: 0, d: 0, t: 0, q: 0, b: 0, r: 0, g: 0, rh: 0, ra: 0, deck: null, under: 0 };
function secSurfaceHeight(x, z, out) {
  if (SEC === null || z <= SEC.a || z >= SEC.b) return surfaceHeight(x, z, out);
  const o = out || _ss;
  const xw = SEC.hasCurve ? secWarpX(x, z) : x;
  const h0 = surfaceHeight(xw, z, o);
  const lift = secLift(o, x, xw, z);
  o.h = h0 + lift;
  o.under += lift;
  return h0 + lift;
}
/** (the centre line's own surface: the lift, an authored kicker or drop, and a hill that reaches the tread) */
function secTrailHeight(s) {
  if (SEC === null || s <= SEC.a || s >= SEC.b) return trailHeight(s);
  let h = trailHeight(s) + SEC.lift(s);
  if (SEC.P !== null) h += secProfile(s);
  if (SEC.mounds.length) h += secMound(trailX(s) + SEC.shift(s), s);
  return h;
}
function secTreeDensity(x, z) {
  return SEC === null || !SEC.hasCurve || z <= SEC.a || z >= SEC.b ? treeDensity(x, z) : treeDensity(secWarpX(x, z), z);
}
function secOpenness(x, z) {
  return SEC === null || !SEC.hasCurve || z <= SEC.a || z >= SEC.b ? openness(x, z) : openness(secWarpX(x, z), z);
}
function secDirtDistance(x, z, nt) {
  if (SEC !== null && SEC.berms.length && Math.abs(nt.d) < BERM_REACH && secBermAt(nt.s, nt.d) > 0.03) return 0;
  return dirtDistance(x, z, nt);
}
function secBermSideAll(s, side) {
  return SEC === null || !SEC.berms.length ? bermSide(s, side) : Math.max(bermSide(s, side), secBermSide(s, side));
}
function secBermStrength(s) {
  return SEC === null || !SEC.berms.length ? bermStrength(s) : bermStrength(s) + secBermSide(s, 1) - secBermSide(s, -1);
}
function secTrailBerms(s0, s1, out = []) {
  trailBerms(s0, s1, out);
  if (SEC !== null && SEC.berms.length) {
    let added = false;
    for (const w of SEC.berms) {
      if (w.apex >= s0 && w.apex < s1) {
        out.push(w);
        added = true;
      }
    }
    if (added) out.sort((p, q) => p.apex - q.apex);
  }
  return out;
}
/** (the trail's own rocks and roots where a curve moves the trail are not there: their places are the base line's) */
function secTrailObstacles(s0, s1, out = []) {
  if (SEC === null || s1 <= SEC.a || s0 >= SEC.b) return trailObstacles(s0, s1, out);
  const n = out.length;
  trailObstacles(s0, s1, out);
  let k = n;
  for (let i = n; i < out.length; i++) if (!SEC.inCurve(out[i].s)) out[k++] = out[i];
  out.length = k;
  let added = false;
  for (const o of SEC.obstacles) {
    if (o.s >= s0 && o.s < s1) {
      out.push(o);
      added = true;
    }
  }
  if (added) {
    const tail = out.splice(n).sort((p, q) => p.s - q.s);
    for (const o of tail) out.push(o);
  }
  return out;
}
const _so = { ob: null };
function secObstacleAt(x, z, out) {
  if (SEC === null || z <= SEC.a || z >= SEC.b) return obstacleAt(x, z, out);
  _so.ob = null;
  let best = obstacleAt(SEC.hasCurve ? secWarpX(x, z) : x, z, _so);
  if (best > 0 && SEC.inCurve(_so.ob.s)) best = 0;
  else if (best > 0 && out) out.ob = _so.ob;
  for (const o of SEC.obstacles) {
    if (o.z < z - 1.5 || o.z > z + 1.5) continue;
    const ex = x - o.x;
    const ez = z - o.z;
    const u = (ex * o.sin + ez * o.cos) / o.a;
    const w = (ex * o.cos - ez * o.sin) / o.b;
    if (u <= -1 || u >= 1 || w <= -1 || w >= 1) continue;
    const y = o.h * (1 - u * u) * (o.type === 'root' ? 1 - w * w * w * w : 1 - w * w);
    if (y > best) {
      best = y;
      if (out) out.ob = o;
    }
  }
  return best;
}
function secTrailDrops(s0, s1, out = []) {
  trailDrops(s0, s1, out);
  if (SEC !== null && SEC.drops.length) {
    let added = false;
    for (const d of SEC.drops) {
      if (d.s >= s0 && d.s < s1) {
        out.push(d);
        added = true;
      }
    }
    if (added) out.sort((p, q) => p.s - q.s);
  }
  return out;
}
const secTreadPlain = (s) => treadPlain(s) && !(SEC !== null && SEC.kickers.some((k) => s >= k.s && s < k.s + KICKER_LENGTH));

// What the game builds of each kind (sections.js SECTION_KINDS has the editor's ranges), with the game's own numbers.
const KICKER_HEIGHT = 0.44; // m: rawProfile's kicker at a full gate
export const SECTION_BUILDS = {
  rock: { size: [0.2, 0.6], h: [0.09, 0.18], half: [0.22, 0.38] }, // a rock of `size` is a dome `h` high and `half` m each way: makeObstacle's range, end to end
  root: { h: 0.08, a: 0.41, b: 0.95 }, // a root mat right across the tread: makeObstacle's middle one
  kicker: { height: [0.2, 0.6], length: KICKER_LENGTH, lip: 3.4 }, // `s` is the foot of the ramp; the lip is `lip` m on
  drop: { height: [0.3, DROP_HEIGHT], climb: DROP_CLIMB, level: DROP_LIP - DROP_CLIMB }, // `s` is the lip; the tread climbs over `climb` m before the `level` run to it
  berm: { height: [0.5, FLOW_BERM], ramp: BERM_RAMP_MIN, rate: BERM_RATE, start: BERM_START }, // `s` is its middle, `length` m of trail; it grows over max(ramp, height / rate) m at each end
};
export const SECTION_UNBUILT = ['seesaw', 'beam', 'log', 'boulder', 'ruts', 'sign']; // kinds the editor has that the game does not build yet (dropped, with a reason)
const clampTo = (v, r) => Math.max(r[0], Math.min(r[1], v));

/**
 * Everything of the base world between lo and hi (trail parameter) that a sculpt cannot go with:
 * [{ what, a, b, curve (true: only a curve minds it), timber (true: on the tread itself) }].
 */
function secThings(lo, hi) {
  const T = [];
  const add = (what, a, b, curve = false, timber = false) => {
    if (b > lo && a < hi) T.push({ what, a, b, curve, timber });
  };
  const at = (s) => Math.round(s);
  for (let k = Math.max(0, Math.round(lo / PLACE_PERIOD) - 1); k <= Math.round(hi / PLACE_PERIOD) + 1; k++) {
    const p = placeAt(k);
    if (!p || p.type === 'meadow') continue;
    const r = p.type === 'mountain' ? MTN_HALF : p.type === 'sidewinder' ? p.half : p.type === 'greatlake' ? 266 : p.flat ? p.flat[0] + p.flat[1] + 10 : 0;
    if (r) add(`the ${p.type === 'greatlake' ? 'great lake' : p.type} at ${at(p.s0)} (its ground, ${at(p.s0 - r)} to ${at(p.s0 + r)})`, p.s0 - r, p.s0 + r);
  }
  for (const p of trailPumps(lo - 2 * PLACE_PERIOD, hi + 2 * PLACE_PERIOD)) add(`the pump track at ${at(p.a)}`, p.a - 36, p.b + 36);
  for (const f of flowList()) add(`the flow section at ${f.a}`, f.a - 10, f.b + 10);
  for (const h of grandHillZones()) add(`the grand hill at ${at(h.a)}`, h.a - 70, h.b + 20);
  for (const d of trailSteepDrops(lo - PLACE_PERIOD, hi + PLACE_PERIOD)) add(`the steep drop at ${at(d.s)}`, d.s - 56, d.s + 62);
  for (const d of trailLongSteeps(lo - PLACE_PERIOD, hi + PLACE_PERIOD)) add(`the long steep at ${at(d.a)}`, d.a - 20, d.b + 20);
  for (const d of trailRutSections(lo - PLACE_PERIOD, hi + PLACE_PERIOD)) add(`the rut section at ${at(d.a)}`, d.a - 10, d.b + 10);
  for (const br of trailBridges(lo - PLACE_PERIOD, hi + PLACE_PERIOD)) add(`the bridge at ${at(br.sA)}`, br.sA - 32, br.sB + 32);
  // (a landmark stands off the trail: it minds a sculpt only where the sculpted band beside the trail comes within its reach, secBlocked)
  for (const lm of trailLandmarks(lo - 300, hi + 300)) {
    add(`the ${lm.type} at ${at(lm.s)}`, lm.z - lm.reach - 6, lm.z + lm.reach + 6);
    if (T.length && T[T.length - 1].what === `the ${lm.type} at ${at(lm.s)}`) T[T.length - 1].circle = { x: lm.x, z: lm.z, r: lm.reach + 6 };
  }
  for (const z of trailBrush(lo - 900, hi + 900)) add(`the brush run at ${at(z.a0)}`, z.a0 - 30, z.b0 + 30);
  for (const z of trailBoulders(lo - 600, hi + 600)) add(`the boulder garden at ${at(z.a0)}`, z.a0 - 12, z.b0 + 12);
  for (const z of trailSplits(lo - 600, hi + 600)) add(`the trail split at ${at(z.a0)}`, z.a0 - 12, z.b0 + 12);
  for (const f of trailFords(lo - PLACE_PERIOD, hi + PLACE_PERIOD)) add(`the ford at ${at(f.s0)}`, f.s0 - f.half - 40, f.s0 + f.half + 30);
  for (const k of trailSkills(lo - 100, hi + 100)) add(`the ${k.kind} at ${at(k.s)}`, k.s - k.L / 2 - 24, k.s + k.L / 2 + 12, false, true);
  for (const j of trailBermJumps(lo - 200, hi + 200)) add(`the berm jump at ${at(j.lip)}`, Math.min(j.foot, j.back) - 8, Math.max(j.foot, j.back) + 8, false, true);
  const signs = [trailSigns, trailSteepSigns, trailLongSigns, trailHillSigns, trailSlowSigns, trailBridgeSigns, trailFlowSigns, pumpSigns, trailheadSigns];
  for (const list of signs) for (const g of list(lo - 20, hi + 20)) add(`the sign at ${at(g.s)}`, g.s - 6, g.s + 6);
  for (const b of trailBerms(lo - 80, hi + 80)) add(`the trail's own berm at ${at(b.apex)} (its bend would no longer be the one it was built on)`, b.w0, b.w1, true);
  for (const b of trailBends(lo - 120, hi + 120)) add(`the sharp bend at ${at(b.apex)}`, b.s0 - 5, b.s1 + 5, true);
  return T;
}
/** Why nothing may be sculpted between lo and hi within `band` m of the trail (`curve`: by a curve), or null. `things` is secThings' list. */
function secBlocked(things, lo, hi, curve, band) {
  for (const t of things) {
    if (!((curve || !t.curve) && t.b > lo && t.a < hi)) continue;
    if (!t.circle) return t.what;
    const c = t.circle;
    for (let z = Math.max(lo, c.z - c.r); z <= Math.min(hi, c.z + c.r); z += 2) {
      const e = z - c.z;
      if (Math.abs(trailX(z) - c.x) < band + Math.sqrt(Math.max(0, c.r * c.r - e * e))) return t.what;
    }
  }
  return null;
}
/** Everything between lo and hi (trail parameter) that a section's sculpt or tread feature cannot go with: [{ what, a, b, curve, timber, circle? }] (for the editor to shade). */
export const sectionBlockers = (lo, hi) => secThings(lo, hi);
/** Why no tread feature (rock, root, kicker, drop, berm) may stand at trail parameter s of the base world, or null: where the trail's own may not. */
function secTreadTaken(things, s) {
  for (const t of things) if (t.timber && t.b > s && t.a < s) return t.what;
  if (ordinary(s) < 1) return secBlocked(things, s - 1, s + 1, false, 3) || 'a stretch where nothing stands on the tread (a place, or a feature that has the tread to itself)';
  if (jumpHold(s) > 0) return 'a berm jump';
  return null;
}

/**
 * Lay a section over the world (the editor's document, as text or as an object), or take it off
 * (null). Returns its report: { doc (as parsed), name, author, zone: { a, b }, applied: { curve, height, terrain,
 * features }, built: [ids], dropped: [{ id, kind, s, reason }] }; throws an Error that says why if the
 * document is not a section or its zone cannot be used. A point or feature that may not stand where it
 * is put is dropped, each with its reason, and the rest is laid. The base world is never changed, so
 * this may be called at any time as far as this file goes; whoever keeps what it sampled (the terrain,
 * the forest, physics.js's bends) must start afresh, which is why the game reloads the page for a section.
 */
export function setSection(input) {
  SEC = null;
  if (input === null || input === undefined) return null;
  const doc = parseSection(input);
  const { a, b } = doc.zone;
  if (a < SECTION_START) throw new Error(`Section "${doc.name}": zone.a (${a}) is before ${SECTION_START}: the start of the trail and its tutorial signs stay as they are`);
  if (b - a < SECTION_ZONE[0] || b - a > SECTION_ZONE[1]) throw new Error(`Section "${doc.name}": the zone is ${Math.round(b - a)} m long; it must be ${SECTION_ZONE[0]} to ${SECTION_ZONE[1]} m`);
  const dropped = [];
  const built = [];
  const drop = (f, kind, reason) => dropped.push({ id: f.id, kind, s: f.s, reason });
  const things = secThings(a - 40, b + 40);
  const inside = (lo, hi) => lo >= a + SECTION_MARGIN && hi <= b - SECTION_MARGIN;
  // the sculpt points: none where something of the world's own could not go with it
  const curveBand = shiftOut((doc.curve ?? []).reduce((m, p) => m + Math.abs(p.dx), 0)) + 4; // (no narrower than the band the ground is sheared over)
  const curve = (doc.curve ?? []).filter((p) => {
    const span = p.span > 0 ? p.span : DEFAULT_CURVE_SPAN;
    const why = p.dx === 0 ? null : secBlocked(things, Math.max(a, p.s - span), Math.min(b, p.s + span), true, curveBand);
    if (why) drop(p, 'curve', `its ${Math.round(span)} m either way would move ${why}`);
    return !why;
  });
  const height = (doc.height ?? []).filter((p) => {
    const span = p.span > 0 ? p.span : DEFAULT_HEIGHT_SPAN;
    const why = p.dy === 0 ? null : secBlocked(things, Math.max(a, p.s - span), Math.min(b, p.s + span), false, HEIGHT_OUT);
    if (why) drop(p, 'height', `its ${Math.round(span)} m either way would lift ${why}`);
    return !why;
  });
  const S = compileSection(doc, curve, height);
  Object.assign(S, { mounds: [], berms: [], obstacles: [], drops: [], kickers: [], P: null, P0: 0, report: null });
  const _p = [0, 0];
  // (placed on the moved line: SEC is set for trailPoint and the wrappers above, and taken off again if anything throws)
  SEC = S;
  try {
    for (const t of doc.terrain ?? []) {
      if (!(t.radius > 0) || t.dy === 0) continue;
      trailPoint(t.s, t.offset, _p);
      const why = secBlocked(things, _p[1] - t.radius, _p[1] + t.radius, false, Math.abs(t.offset) + t.radius);
      if (why) drop(t, 'terrain', `it would reshape ${why}`);
      else S.mounds.push({ id: t.id, s: t.s, offset: t.offset, dy: t.dy, radius: t.radius, x: _p[0], z: _p[1], r2: t.radius * t.radius });
    }
    const feats = doc.features;
    // kickers and drops: the profile's own shapes (rawProfile), where the trail's own may stand and none already does
    const raw = [];
    for (const f of feats) {
      if (f.kind !== 'kicker' && f.kind !== 'drop') continue;
      const B = SECTION_BUILDS[f.kind];
      const lo = f.kind === 'kicker' ? f.s : f.s - DROP_LIP;
      const hi = f.kind === 'kicker' ? f.s + KICKER_LENGTH : f.s + 1;
      let why = !inside(lo, hi) ? `a spot that reaches within ${SECTION_MARGIN} m of the zone's end (it is ${Math.round(hi - lo)} m long)` : null;
      for (let q = lo - 4; !why && q <= hi + 4; q += 1) {
        why = secTreadTaken(things, q);
        if (!why && (rollerGate(q) > 0.02 || !treadPlain(q) || dropGate(q) > 0)) why = 'the trail\'s own rollers, kicker or ledge';
      }
      if (!why && raw.some((r) => r.hi + 6 > lo && r.lo - 6 < hi)) why = 'another kicker or drop of this section';
      if (why) {
        drop(f, f.kind, `at ${why}`);
        continue;
      }
      const h = clampTo(f.height ?? (f.kind === 'kicker' ? KICKER_HEIGHT : DROP_HEIGHT), B.height);
      raw.push({ kind: f.kind, s: f.s, h, lo, hi });
      if (f.kind === 'kicker') S.kickers.push({ s: f.s, h, authored: f.id });
      else S.drops.push({ s: f.s, h, authored: f.id });
      built.push(f.id);
    }
    if (raw.length) {
      S.P0 = Math.floor(a) - 2;
      S.P = new Float32Array(Math.ceil(b) - S.P0 + 3);
      for (const r of raw) {
        for (let i = Math.max(0, Math.floor(r.lo - S.P0)); i < S.P.length && S.P0 + i <= r.hi + 1; i++) {
          const q = S.P0 + i * PROFILE_STEP;
          if (r.kind === 'kicker') {
            const kp = q - r.s;
            if (kp > 0 && kp < KICKER_LENGTH) S.P[i] += r.h * (kp < 3.4 ? Math.pow(kp / 3.4, 1.6) : 1 - (kp - 3.4) / 1.2);
          } else {
            const dp = q - (r.s - DROP_LIP);
            if (dp > 0) S.P[i] += r.h * (dp < DROP_CLIMB ? smoothstep(0, DROP_CLIMB, dp) : dp <= DROP_LIP ? 1 : Math.max(0, 1 - (dp - DROP_LIP)));
          }
        }
      }
    }
    // berms: a wall on the side asked for, growing no faster than the trail's own (BERM_RAMP_MIN, BERM_RATE)
    for (const f of feats) {
      if (f.kind !== 'berm') continue;
      const H = clampTo(f.height ?? 1, SECTION_BUILDS.berm.height);
      const L = f.length ?? 28;
      const least = Math.max(BERM_RAMP_MIN, H / BERM_RATE);
      const outside = f.side === 'right' ? -1 : 1;
      // (in metres of trail, on a BERM_STEP grid of the parameter that starts half its length back)
      let s0 = f.s;
      for (let u = 0; u < L / 2; u += 0.25) s0 -= 0.25 / Math.sqrt(1 + secTrailDX(s0) ** 2);
      const g0 = Math.floor(s0 / BERM_STEP) * BERM_STEP;
      const T = [0];
      let u = 0;
      let s1 = g0;
      while (u < L && T.length < 4000) {
        u += BERM_STEP * Math.sqrt(1 + secTrailDX(s1 + BERM_STEP / 2) ** 2);
        s1 += BERM_STEP;
        T.push(u < L ? H * smoothstep(0, least, u) * smoothstep(L, L - least, u) : 0);
      }
      T.push(0);
      let why = L < 2 * least ? `a length of ${L} m, too short for a ${H.toFixed(2)} m wall: it needs ${Math.ceil(2 * least)} m, or it rises like a kicker` : null;
      if (!why && g0 < BERM_START) why = `a spot before ${BERM_START}, where no berm stands`;
      if (!why && !inside(g0, s1)) why = `a spot that reaches within ${SECTION_MARGIN} m of the zone's end`;
      for (let q = g0; !why && q <= s1; q += 2) {
        why = secTreadTaken(things, q);
        if (!why && (bermAllowed(q) < 1 || pumpAt(q) || flowAt(q))) why = 'a stretch where no berm may stand (beside water, at a cabin, on a mountain, at a pump track)';
        if (!why && (bermSide(q, 1) > 0 || bermSide(q, -1) > 0)) why = 'a berm of the trail\'s own';
        if (!why && S.berms.some((w) => q > w.s0 && q < w.s1)) why = 'another berm of this section';
        for (let d = 1.5; !why && d <= BERM_REACH; d += 1.5) {
          const dx = trailDX(q);
          const inv = 1 / Math.sqrt(1 + dx * dx);
          const x = trailX(q) + inv * d * outside;
          const z = q - dx * inv * d * outside;
          if (waterAt(x, z) < 1.5) why = 'water';
          else if (cabinDistance(x, z) < 6) why = 'a cabin';
          else if (landmarkDistance(x, z) < 1) why = 'a landmark';
          else if (signDistance(x, z) < 0.8) why = 'a sign post';
        }
      }
      if (why) {
        drop(f, 'berm', `at ${why}`);
        continue;
      }
      S.berms.push({ s0: g0, s1, apex: f.s, radius: Infinity, turn: 0, dir: outside > 0 ? 'right' : 'left', outside, height: H, w0: g0, w1: s1, authored: f.id, g0, T: Float32Array.from(T) });
      built.push(f.id);
    }
    // rocks and roots: the trail's own (makeObstacle), where the trail's own may lie
    for (const f of feats) {
      if (f.kind !== 'rock' && f.kind !== 'root') continue;
      let why = !inside(f.s - 1, f.s + 1) ? `a spot within ${SECTION_MARGIN} m of the zone's end` : secTreadTaken(things, f.s);
      if (!why && ((kickerGate(f.s) > 0 && mod(f.s + 3, KICKER_PERIOD) < KICKER_LENGTH + 9) || (dropGate(f.s) > 0 && mod(f.s - (DROP_LIP - 7), DROP_PERIOD) < 18))) why = 'the ramp, lip or landing of a kicker or ledge of the trail\'s own';
      if (!why && (S.kickers.some((k) => f.s > k.s - 3 && f.s < k.s + KICKER_LENGTH + 6) || S.drops.some((d) => f.s > d.s - 7 && f.s < d.s + 11))) why = 'the ramp, lip or landing of a kicker or drop of this section';
      if (why) {
        drop(f, f.kind, `at ${why}`);
        continue;
      }
      const root = f.kind === 'root';
      const R = SECTION_BUILDS.rock;
      const t = root ? 0 : (clampTo(f.size ?? 0.4, R.size) - R.size[0]) / (R.size[1] - R.size[0]);
      const d = f.offset ?? 0;
      trailPoint(f.s, d, _p);
      const variant = hash2i(Math.round(f.s * 8), Math.round(d * 64) + 4409, SEED) / 4294967296;
      const yaw = Math.atan(secTrailDX(f.s)) + (root ? 0 : variant * Math.PI);
      const half = root ? 0 : R.half[0] + t * (R.half[1] - R.half[0]);
      S.obstacles.push({
        k: -1 - S.obstacles.length, type: f.kind, s: f.s, x: _p[0], z: _p[1], yaw, sin: Math.sin(yaw), cos: Math.cos(yaw),
        h: root ? SECTION_BUILDS.root.h : R.h[0] + t * (R.h[1] - R.h[0]), a: root ? SECTION_BUILDS.root.a : half, b: root ? SECTION_BUILDS.root.b : half, variant, authored: f.id,
      });
      built.push(f.id);
    }
    S.obstacles.sort((p, q) => p.s - q.s);
    for (const f of feats) if (SECTION_UNBUILT.includes(f.kind)) drop(f, f.kind, `the game does not build a "${f.kind}" from a section yet`);
  } catch (e) {
    SEC = null;
    throw e;
  }
  S.report = { doc, name: doc.name, author: doc.author, zone: { a, b }, applied: { curve: S.curve.length, height: S.height.length, terrain: S.mounds.length, features: built.length }, built, dropped };
  return S.report;
}

export {
  secTrailX as trailX, secTrailDX as trailDX, secTrailAhead as trailAhead, secTrailLength as trailLength, secTrailCurvature as trailCurvature, secTrailHeading as trailHeading,
  secWanderOnly as wanderOnly, secNearestTrail as nearestTrail, secGroundHeight as groundHeight, secSurfaceHeight as surfaceHeight, secTrailHeight as trailHeight,
  secTreeDensity as treeDensity, secOpenness as openness, secDirtDistance as dirtDistance, secBermSideAll as bermSide, secBermStrength as bermStrength, secTrailBerms as trailBerms,
  secTrailObstacles as trailObstacles, secObstacleAt as obstacleAt, secTrailDrops as trailDrops, secTreadPlain as treadPlain,
  // the base world's own, for the pickers (see above): whatever picks where things stand reads these
  trailX as baseTrailX, trailDX as baseTrailDX, trailAhead as baseTrailAhead, trailLength as baseTrailLength, trailCurvature as baseTrailCurvature, trailHeading as baseTrailHeading,
  wanderOnly as baseWanderOnly, nearestTrail as baseNearestTrail, groundHeight as baseGroundHeight, surfaceHeight as baseSurfaceHeight, trailHeight as baseTrailHeight,
  treeDensity as baseTreeDensity, openness as baseOpenness, dirtDistance as baseDirtDistance, bermSide as baseBermSide, bermStrength as baseBermStrength, trailBerms as baseTrailBerms,
  trailObstacles as baseTrailObstacles, obstacleAt as baseObstacleAt, trailDrops as baseTrailDrops, treadPlain as baseTreadPlain,
  // the numbers an authored feature is built with (the editor's validator reads them here)
  BERM_RAMP_MIN, BERM_RATE, DROP_HEIGHT, DROP_CLIMB, DROP_LIP, KICKER_LENGTH, KICKER_HEIGHT, TRAIL_BLEND,
};
