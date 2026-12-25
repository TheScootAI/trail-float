// Analytic description of the land: the trail centreline, the height field and the
// "biome" fields that drive vegetation. Everything here is a pure function of world
// position so physics, meshing and object placement all agree and the world is endless.

import { clamp, makeNoise2D, makeRng, hash2i, smoothstep } from '../util.js';
import { parseSection, compileSection, WORLD_KINDS, SECTION_START, SECTION_ZONE, SECTION_MARGIN, DEFAULT_CURVE_SPAN, DEFAULT_HEIGHT_SPAN, SHIFT_IN, HEIGHT_IN, HEIGHT_OUT, shiftOut } from './sections.js'; // (the editor's sections: see "Sections" at the end)
import { SW_HALF, SW_CORE, SW_A, SW_P, SW_ZIG, SW_LINE, SW_DROP, sidewinderProfile, profileAt } from './sidewinder.js';
import { skillSurface, skillDeckAt, skillNearOwn, trailSkills, skillDeck, skillSpec, skillRecord, skillLineY, skillPoint, skillDistance } from './skillplan.js'; // (a cycle: that file reads this one, at call time only)
import { brushHold, trailBrush, pickBrush } from './brushplan.js'; // (likewise: a brush run keeps the tread to itself, see ordinary)
import { jumpGround, jumpDirtDistance, jumpHold, JUMP_REACH, trailBermJumps } from './bermjumps.js'; // (likewise: a boulder at the end of a berm, on its outside)
import { lakePlan } from './lakeplan.js'; // (likewise: what stands at a great lake, for "Sections" only)
import { vistaOpen } from './vistaplan.js'; // (likewise: a vista's open valley, for treeDensity only)
import { sideHas, sideGround, sideDirt, sideObstacleAt, sideSignNear, sideSigns, sideTrailZones, sideWater } from './sidetrailplan.js'; // (likewise: side trails, hooked in at the exported wrappers only: see fldGroundHeight)
import { slowHold, slowCore, splitShape, fordOf, fordNear, slowZone, trailFords, trailBoulders, trailSplits, FORD_LOW, FORD_DEEP, FORD_BANK, FORD_WIDE, TREAD, SLOW_SIGN_LEAD, SLOW_LEAD, boulderTall, rockDistance } from './slowplan.js'; // (likewise: a boulder garden or a split, and a stream's ford)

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
  let x;
  if (r <= g.whole) {
    _mdx = sweepDX(z) - m.side * g.A * g.W * sn;
    x = sweepX(z) + m.side * g.A * c;
  } else {
    const sg = dz < 0 ? -1 : 1;
    const w1 = 1 - ease(g.line[0], g.line[1], r);
    const ea = ease(g.zig[0], g.zig[1], r);
    const wig = wiggleX(z);
    _mdx = sweepDX(z) + w1 * wiggleDX(z) - easeD(g.line[0], g.line[1], r) * sg * wig + m.side * g.A * (easeD(g.zig[0], g.zig[1], r) * sg * c - ea * g.W * sn);
    x = sweepX(z) + w1 * wig + m.side * g.A * ea * c;
  }
  return m.wx ? x + legWeave(m, z) : x; // (a leg's S-bends: see "Mountain legs". Not while the mountain is being built: its heights, feet and lookout read the plain zigzag)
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
    const plain = new Float64Array(n);
    for (let i = 0; i < n; i++) plain[i] = rate(i);
    for (let i = 0; i < mid; i++) up += plain[i];
    for (let i = mid; i < n; i++) down += plain[i];
    // (grades G(1 + a) up and G(1 - a) down, with a chosen so the descent ends on the far foot)
    const a = (drop / MTN_GRADE - (up - down)) / (up + down);
    m.top = MTN_GRADE * (1 + a) * up; // crest above the near foot
    // The legs' S-bends (see "Mountain legs") are laid out on the plain zigzag; then the face is built on the trail as
    // it now runs, so the grade is one steady figure per metre of trail through every bend. The heights are the plain
    // zigzag's (the crest, both feet: m.top as above), so the grade is the plain one less the few tenths of a percent the
    // bends lengthen each side by.
    mountainLegs(m);
    let up1 = 0;
    let down1 = 0;
    for (let i = 0; i < mid; i++) up1 += rate(i);
    for (let i = mid; i < n; i++) down1 += rate(i);
    const gu = (MTN_GRADE * (1 + a) * up) / up1;
    const gd = (MTN_GRADE * (1 - a) * down) / down1;
    for (let i = 0; i < mid; i++) H[i + 1] = H[i] + gu * rate(i);
    for (let i = mid; i < n; i++) H[i + 1] = H[i] - gd * rate(i);
    // (beyond the face, at the far foot, the plain zigzag's sum to the last bit: the world past the mountain is as it was)
    let hp = 0;
    for (let i = 0; i < mid; i++) hp = Math.fround(hp + MTN_GRADE * (1 + a) * plain[i]);
    for (let i = mid; i < n; i++) {
      hp = Math.fround(hp - MTN_GRADE * (1 - a) * plain[i]);
      if (Math.abs(s0 - MTN_HALF + (i + 0.5) * MTN_STEP - s0) >= MTN_CORE) H[i + 1] = hp;
    }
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

// --- Mountain legs: the long legs of the zigzag, livened up.
// The owner: "one of those long boring sections is the ones around 1170M mark.  Those long straights down
// the hill." (earlier: "there are a few long stretches that are straight and kinda boring"). Between two
// hairpins a leg runs 130 to 280 m of trail with no bend under about 90 m radius away from its ends. On
// each leg, away from its hairpins (LEG_EXIT after one's apex, LEG_ENTRY before the next: its warning sign
// stands about 37 m before it) and off the crest (LEG_CREST of z either side of s0, the lookout's level):
// - a WEAVE: one or two whole waves (about LEG_WAVE m of trail) in the leg's dx/dz, swinging its heading
//   toward the fall line and back (6 to 15 degrees one way, 3 to 7 the other: x = f(z), and a leg is
//   already 70 to 80 degrees off the z axis), 1 to 3 m off the plain line, never under LEG_RADIUS (no
//   sign; a mountain has no berms). The face (m.H) is then built on the trail as it runs, so the grade
//   per metre of trail is one steady figure through every bend; the crest and both feet stand where they did;
// - SWELLS: the tread rises and falls LEG_SWELL m over about LEG_SWELL_WAVE m of trail, up only from the
//   face's steady grade (the face stays at most 15%; with the swells 20%);
// - ROCKS and ROOTS: makeObstacle's own, 2 to 5 a leg, LEG_ROCK_GAP m of trail apart (legRockSlots).
// Laid out in metres of the plain zigzag's trail (m.U). The weave is a table of x offsets, Hermite
// interpolated so trailDX is exactly the slope of trailX. A Sidewinder has none of it.
// tests/mountainlegs.test.mjs; docs/features/mountains.md, "Legs"; tools/straights.mjs --legs.
const LEG_EXIT = 25; // m of trail after a hairpin's apex before a leg's features begin ...
const LEG_ENTRY = 50; // ... and before the next one's apex they end (its sign, SIGN_LEAD + the bend, stays on the plain line)
const LEG_CREST = 37; // m of z either side of s0: the crest and the lookout keep the plain line and the level tread
const LEG_EASE = 30; // m of trail the weave and the swells grow over at either end of a leg's span
const LEG_MIN = 50; // m of trail: a shorter span is left as it was
const LEG_SWING = 1.6; // the most the weave adds to or takes from the leg's dx/dz (3 to 4 on a leg) ...
const LEG_DX = [1.5, 5.8]; // ... keeping it within these (|dx/dz|: 50 to 80 degrees off the z axis; a metre of z is at most 6 of trail, so the profile's 1 m samples still hold a swell)
const LEG_RADIUS = 38; // m: no bend of the weave tighter (a berm starts at 32 m, a sign at SIGN_RADIUS; a mountain has neither)
const LEG_WAVE = 70; // m of trail, one whole S (the span holds a whole number of them)
const LEG_SWELL = [0.3, 0.45]; // m: a swell's height (seeded per leg) ...
const LEG_SWELL_WAVE = 34; // ... and about this many m of trail crest to crest (whole swells to a span: the profile is sampled every m of z, 3 to 4 m of trail here)
const LEG_ROCKS = [2, 5]; // rocks and roots on a leg's span, at least LEG_ROCK_GAP m of trail apart, LEG_ROCK_END from its ends
const LEG_ROCK_GAP = 15;
const LEG_ROCK_END = 6;
/** The legs of mountain m, their spans and the weave and lift tables (m.wx, m.wd, m.lift). Called once, from mountain(k). */
function mountainLegs(m) {
  const step = MTN_STEP;
  const n = Math.round((2 * MTN_HALF) / step);
  const z0 = m.s0 - MTN_HALF;
  const D = new Float64Array(n + 1); // the plain zigzag's dx/dz at each node
  for (let i = 0; i <= n; i++) {
    mtnTrail(m, z0 + i * step);
    D[i] = _mdx;
  }
  const U = new Float64Array(n + 1); // metres of plain trail from z0
  for (let i = 1; i <= n; i++) U[i] = U[i - 1] + 0.5 * step * (Math.sqrt(1 + D[i - 1] * D[i - 1]) + Math.sqrt(1 + D[i] * D[i]));
  const uAt = (z) => {
    const f = clamp((z - z0) / step, 0, n - 1e-9);
    const i = Math.floor(f);
    return U[i] + (U[i + 1] - U[i]) * (f - i);
  };
  // the hairpins: where the leg turns back (dx/dz changes sign), on the face
  const pins = [];
  for (let i = 0; i < n; i++) {
    if (D[i] === 0 || Math.sign(D[i]) === Math.sign(D[i + 1])) continue;
    const z = z0 + (i + D[i] / (D[i] - D[i + 1])) * step;
    if (Math.abs(z - m.s0) <= MTN_CORE) pins.push(z);
  }
  const uc0 = uAt(m.s0 - LEG_CREST);
  const uc1 = uAt(m.s0 + LEG_CREST);
  m.legs = [];
  for (let j = 0; j + 1 < pins.length; j++) {
    let a = uAt(pins[j]) + LEG_EXIT;
    let b = uAt(pins[j + 1]) - LEG_ENTRY;
    if (a < uc1 && b > uc0) {
      // (the leg up to the lookout ends where the crest begins, and the one down from it begins where the crest ends)
      if (pins[j] + pins[j + 1] < 2 * m.s0) b = Math.min(b, uc0);
      else a = Math.max(a, uc1);
    }
    if (b - a < LEG_MIN) continue;
    const rng = makeRng(hash2i(m.k * 8 + j, 5113, SEED));
    const nw = Math.max(1, Math.round((b - a) / LEG_WAVE));
    const ns = Math.max(1, Math.round((b - a) / LEG_SWELL_WAVE));
    m.legs.push({
      j,
      a, // m of plain trail from z0 where its span begins and ends
      b,
      za: pins[j], // the hairpins it runs between (z)
      zb: pins[j + 1],
      sign: rng() < 0.5 ? -1 : 1, // which way the first bend goes
      weave: 0, // m: the most the weave moves the line in x (below)
      wave: (b - a) / nw,
      swell: LEG_SWELL[0] + rng() * (LEG_SWELL[1] - LEG_SWELL[0]),
      swellWave: (b - a) / ns,
      rocks: LEG_ROCKS[0] + Math.floor(rng() * (LEG_ROCKS[1] - LEG_ROCKS[0] + 1)),
      seed: rng(),
    });
  }
  // the tables: the weave (an x offset; its slope swings the leg's heading toward the fall line and back), its slope, the swells' lift
  const wx = new Float64Array(n + 1);
  const lift = new Float32Array(n + 1);
  const unit = new Float64Array(n + 1);
  for (const l of m.legs) {
    unit.fill(0);
    let i0 = n;
    let i1 = 0;
    for (let i = 0; i <= n; i++) {
      const u = U[i];
      if (u <= l.a || u >= l.b) continue;
      const e = smoothstep(l.a, l.a + LEG_EASE, u) * (1 - smoothstep(l.b - LEG_EASE, l.b, u));
      unit[i] = e * Math.sin((2 * Math.PI * (u - l.a)) / l.wave);
      lift[i] = l.swell * e * (0.5 - 0.5 * Math.cos((2 * Math.PI * (u - l.a)) / l.swellWave));
      i0 = Math.min(i0, i);
      i1 = Math.max(i1, i);
    }
    // as big as LEG_SWING asks, but the leg never runs steeper across z than LEG_DX[1] nor nearer the fall line than
    // LEG_DX[0], and never bends tighter than LEG_RADIUS (largest such, by bisection: a bend toward the fall line is the tight one)
    const lo = Math.max(1, i0);
    const hi = Math.min(n - 1, i1);
    let peak = 0;
    for (let i = lo; i <= hi; i++) peak = Math.max(peak, Math.abs(unit[i + 1] - unit[i - 1]) / (2 * step));
    const fits = (c, sign) => {
      for (let i = lo; i <= hi; i++) {
        const sg = sign * Math.sign(D[i] || 1);
        const dx = D[i] + c * sg * ((unit[i + 1] - unit[i - 1]) / (2 * step));
        const ddx = (D[i + 1] - D[i - 1]) / (2 * step) + c * sg * ((unit[i + 1] - 2 * unit[i] + unit[i - 1]) / (step * step));
        if (Math.abs(dx) > LEG_DX[1] || Math.abs(dx) < LEG_DX[0] || Math.sign(dx) !== Math.sign(D[i])) return false;
        if (Math.abs(ddx) / Math.pow(1 + dx * dx, 1.5) > 1 / LEG_RADIUS) return false;
      }
      return true;
    };
    const size = (sign) => {
      let c = peak > 0 ? LEG_SWING / peak : 0;
      if (fits(c, sign)) return c;
      let a0 = 0;
      for (let t = 0; t < 24; t++) {
        const mid = (a0 + c) / 2;
        if (fits(mid, sign)) a0 = mid;
        else c = mid;
      }
      return a0;
    };
    const c = size(l.sign);
    l.weave = c * l.sign;
    for (let i = i0; i <= i1; i++) wx[i] += l.weave * Math.sign(D[i] || 1) * unit[i];
  }
  const wd = new Float64Array(n + 1);
  for (let i = 1; i < n; i++) wd[i] = (wx[i + 1] - wx[i - 1]) / (2 * step);
  m.pins = pins;
  m.U = U;
  m.lift = lift;
  m.wd = wd;
  m.wx = wx; // (set last: mtnTrail adds the weave once this is there)
  // metres of trail as it now runs (the rocks are spaced by these)
  const Uw = (m.Uw = new Float64Array(n + 1));
  let prev = Math.hypot(1, mtnTrailDX(m, z0));
  for (let i = 1; i <= n; i++) {
    const d = Math.hypot(1, mtnTrailDX(m, z0 + i * step));
    Uw[i] = Uw[i - 1] + 0.5 * step * (prev + d);
    prev = d;
  }
}
/** The weave's x offset at z on mountain m (Hermite through the table), adding its slope to _mdx. */
function legWeave(m, z) {
  const f = (z - m.s0 + MTN_HALF) / MTN_STEP;
  if (f <= 0 || f >= m.wx.length - 1) return 0;
  const i = Math.floor(f);
  const p0 = m.wx[i];
  const p1 = m.wx[i + 1];
  if (p0 === 0 && p1 === 0 && m.wd[i] === 0 && m.wd[i + 1] === 0) return 0;
  const t = f - i;
  const h = MTN_STEP;
  const m0 = m.wd[i] * h;
  const m1 = m.wd[i + 1] * h;
  const t2 = t * t;
  const t3 = t2 * t;
  _mdx += ((6 * t2 - 6 * t) * p0 + (3 * t2 - 4 * t + 1) * m0 + (-6 * t2 + 6 * t) * p1 + (3 * t2 - 2 * t) * m1) / h;
  return (2 * t3 - 3 * t2 + 1) * p0 + (t3 - 2 * t2 + t) * m0 + (-2 * t3 + 3 * t2) * p1 + (t3 - t2) * m1;
}
/** What a mountain leg's swells add to the tread at s (m, never below 0). */
function legLift(s) {
  const m = mountainAt(s);
  if (!m || m.sw) return 0;
  const f = (s - m.s0 + MTN_HALF) / MTN_STEP;
  if (f <= 0 || f >= m.lift.length - 1) return 0;
  const i = Math.floor(f);
  return m.lift[i] + (m.lift[i + 1] - m.lift[i]) * (f - i);
}
/** The mountain whose leg span holds s (at least `pad` m of trail inside it), or null. */
function legAt(s, pad = 0) {
  const m = mountainAt(s);
  if (!m || m.sw || !m.legs.length) return null;
  const f = clamp((s - m.s0 + MTN_HALF) / MTN_STEP, 0, m.U.length - 1 - 1e-9);
  const i = Math.floor(f);
  const u = m.U[i] + (m.U[i + 1] - m.U[i]) * (f - i);
  return m.legs.some((l) => u > l.a + pad && u < l.b - pad) ? m : null;
}
/**
 * The obstacle slots (makeObstacle's k) that have a rock or a root on mountain m's legs: 2 to 5 a leg, seeded,
 * a root first then rocks and roots in turn as the slots allow, LEG_ROCK_GAP m of trail apart. Worked out the first time asked.
 */
function legRockSlots(m) {
  if (m.rockSlots) return m.rockSlots;
  const slots = new Set();
  const z0 = m.s0 - MTN_HALF;
  const uOf = (s, U = m.U) => {
    const f = clamp((s - z0) / MTN_STEP, 0, U.length - 1 - 1e-9);
    const i = Math.floor(f);
    return U[i] + (U[i + 1] - U[i]) * (f - i);
  };
  for (const l of m.legs) {
    const rng = makeRng(hash2i(m.k * 8 + l.j, 4027, SEED));
    const cand = [];
    for (let k = Math.floor(l.za / OB_SEG); k * OB_SEG < l.zb + OB_SEG; k++) {
      const r = makeRng(hash2i(k, 911, SEED)); // (makeObstacle's own draws: where in the slot, then whether it is a root)
      const s = (k + 0.15 + 0.7 * r()) * OB_SEG;
      r();
      const root = r() < 0.42;
      const u = uOf(s);
      if (s > l.za && s < l.zb && u > l.a && u < l.b) cand.push({ k, u: uOf(s, m.Uw), root, o: rng(), edge: u < l.a + LEG_ROCK_END || u > l.b - LEG_ROCK_END }); // (spaced in metres of the trail as it runs)
    }
    cand.sort((p, q) => p.o - q.o);
    const took = [];
    for (let i = 0; took.length < l.rocks && i < 2 * l.rocks; i++) {
      const want = i % 2 === 0; // (a root, a rock, ...: the first in the seeded order clear of those taken; either, once one kind runs out)
      const ok = (c) => !c.edge && !took.some((t) => Math.abs(t.u - c.u) < LEG_ROCK_GAP) && !took.includes(c);
      const c = cand.find((c) => c.root === want && ok(c)) || cand.find(ok);
      if (c) took.push(c);
    }
    // (a short span with room for one: a second from its last metres, if one is there)
    if (took.length < 2) {
      const c = cand.find((c) => c.edge && !took.some((t) => Math.abs(t.u - c.u) < LEG_ROCK_GAP));
      if (c) took.push(c);
    }
    for (const c of took) slots.add(c.k);
  }
  m.rockSlots = slots;
  return slots;
}
/** Each mountain leg with features whose span begins in [s0, s1): { k, j, a, b (z where its span begins and ends), length (m of trail), weave, wave, swell, swellWave, rocks }. tools/straights.mjs --legs, tests. */
export function trailMountainLegs(s0, s1, out = []) {
  for (const p of trailPlaces(s0 - MTN_HALF, s1 + MTN_HALF)) {
    if (p.type !== 'mountain') continue;
    const m = mountain(p.k);
    const z0 = m.s0 - MTN_HALF;
    const zOf = (u) => {
      let lo = 0;
      let hi = m.U.length - 1;
      while (hi - lo > 1) {
        const mid = (lo + hi) >> 1;
        if (m.U[mid] < u) lo = mid;
        else hi = mid;
      }
      return z0 + (lo + (u - m.U[lo]) / (m.U[hi] - m.U[lo])) * MTN_STEP;
    };
    for (const l of m.legs) {
      const a = zOf(l.a);
      if (a >= s0 && a < s1) out.push({ k: m.k, j: l.j, a, b: zOf(l.b), za: l.za, zb: l.zb, length: l.b - l.a, weave: l.weave, wave: l.wave, swell: l.swell, swellWave: l.swellWave, rocks: l.rocks });
    }
  }
  return out;
}
/** The swells a mountain leg adds to the tread at s (m): tests take it off to check the face's own grade. */
export const mountainLegLift = (s) => legLift(s);
/** The hairpins of the mountain of slot k (z of each apex, in order), as the legs are laid out between them. */
export function mountainHairpins(k) {
  return mountain(k).pins.slice();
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
  // the bulge, apex outward: curvature along the trail, integrated to heading, then to (x, z).
  // The designed arc sets how far out the apex stands (g.bulge); each side is then built with its
  // shore bends (see "Shore bends" below) and its leg lengthened until it stands exactly as far out.
  const plain = bulgeSide(g, g.leg, null);
  g.bulge = -plain.lat; // how far out the apex stands
  g.bends = shoreBendPlan(g);
  // the lateral is linear in the leg's length (the leg runs at theta off the route): two tries and the answer
  const build = (b) => {
    const l0 = g.leg + 12;
    const t0 = bulgeSide(g, l0, b);
    const t1 = bulgeSide(g, l0 + 10, b);
    const t = bulgeSide(g, l0 + (10 * (plain.lat - t0.lat)) / (t1.lat - t0.lat), b);
    return t;
  };
  g.xc = 0; // (glTrail needs none of the lake's layout: only the line and the bulge)
  g.sides = g.bends.map(build);
  // The line the bulge is added to leans and bends a little (the joining cubic), which tightens or
  // eases a bend on the way: so each bend is measured on the trail as built and set again until
  // it comes out at its seeded radius (twice is within a few per cent).
  for (let it = 0; it < 2; it++) {
    g.sides = g.bends.map((b, j) => {
      const sd = g.sides[j];
      const sg = j === 0 ? -1 : 1;
      const tight = (z0, z1) => {
        let k = 0;
        for (let v = z0; v <= z1; v += 0.25) k = Math.max(k, glCurvature(g, g.s0 + sg * v));
        return k;
      };
      b.k = Math.max(1 / 60, b.k + b.kS - tight(sd.zs[0], sd.zs[1]));
      b.len = 2 * (b.turn / b.k + SB_EASE);
      b.R2 = 1 / Math.max(1 / 60, 1 / b.R2 + b.k2 - tight(sd.zs[1], sd.zs[2]));
      return build(b);
    });
  }
  straightLake(g); // (the straights: swells and rollers on the shore of all)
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
  // the bulge (a cubic through the table's values and slopes), each side its own (the shore bends differ)
  const b = g.sides[z < g.s0 ? 0 : 1];
  if (v < b.reach) {
    const X = b.X;
    const D = b.D;
    const u = v / GL_STEP;
    const i = Math.floor(u);
    const f = u - i;
    const f2 = f * f;
    const f3 = f2 * f;
    const m0 = D[i] * GL_STEP;
    const m1 = D[i + 1] * GL_STEP;
    x += g.side * ((2 * f3 - 3 * f2 + 1) * X[i] + (f3 - 2 * f2 + f) * m0 + (-2 * f3 + 3 * f2) * X[i + 1] + (f3 - f2) * m1);
    _gdx += g.side * (z < g.s0 ? -1 : 1) * (((6 * f2 - 6 * f) * (X[i] - X[i + 1])) / GL_STEP + (3 * f2 - 4 * f + 1) * D[i] + (3 * f2 - 2 * f) * D[i + 1]);
  }
  return x;
}

// --- Shore bends: the great lakes' rides, bent.
// The owner (2026-12-10), of the long straights: "I like 1 and 2.  Add some of those humps we have
// here and there, a couple of rocks and roots as well.  and then bend a few". A lake's ride was one
// wide arc (R 74 to 86 m) between two straight legs and two gentle bends (R 58 to 68), 530 to 800 m
// of trail with no bend under 30 m. Now each side (its own seeded draws) has, from the apex outward:
// the main arc as it was; on the leg an S, toward the route and back (a point the shore path rounds:
// never further off the route than the leg, so never past its 57 to 62 degrees); and the bend back
// toward the route tightened (R 23 to 28, the old one's angle). The leg is lengthened until the apex
// stands where it did, so the lake, its beach and island keep their places; the dock, the cabin, the
// shore and its swells follow the trail (they sample it). Every bend stays wider than SIGN_RADIUS
// (no sign) and inside the lake's flat (no berm: beside water). docs/features/straights.md.
const SB_TURN = [24, 32]; // degrees: how far the leg's S swings toward the route (seeded per side)
const SB_R = [23, 27]; // m: the S's radius (each half held at it, eased in and out over SB_EASE)
const SB_EASE = 10;
const SB_GAP = 4; // m of trail between the main arc's ramp and the S, and between the S and the bend back
const SB_R2 = [23, 28]; // m: the bend back toward the route (was R2, 58 to 68)
const SB_RAMP2 = 12; // m of trail over which it eases in and out (GL_RAMP is longer than the bend now is)
/** Each side's shore bends (0: the way in, 1: the way out), from their own rng (the lake's draws are untouched). */
function shoreBendPlan(g) {
  const rng = makeRng(hash2i(g.k, 7717, SEED));
  return [0, 1].map(() => {
    const turn = ((SB_TURN[0] + rng() * (SB_TURN[1] - SB_TURN[0])) * Math.PI) / 180;
    const k = 1 / (SB_R[0] + rng() * (SB_R[1] - SB_R[0]));
    const R2 = SB_R2[0] + rng() * (SB_R2[1] - SB_R2[0]);
    return { turn, k, len: 2 * (turn / k + SB_EASE), R2, kS: k, k2: 1 / R2 }; // (kS, k2: the curvature each is to come out at on the trail)
  });
}
/** A held curvature k from l0, `len` long, eased in and out over SB_EASE m each (it turns k * (len - SB_EASE)). */
const sbPulse = (m, l0, len, k) => (m <= l0 || m >= l0 + len ? 0 : k * sstep((m - l0) / SB_EASE) * (1 - sstep((m - l0 - len + SB_EASE) / SB_EASE)));
/**
 * One side of a great lake's bulge, apex outward, with a leg `leg` m long and the shore bends `b`
 * (null: the designed arc alone). Returns { X, D, reach, lat }: x off the line every GL_STEP of z
 * (0 at the far end), dx/dz, the |z - s0| beyond which it is nothing, and the apex's x before the shift.
 */
function bulgeSide(g, leg, b) {
  const a = g.R * g.theta - GL_RAMP / 2; // the main arc holds its radius this far from the apex
  const l1 = a + GL_RAMP + leg; // the bend back toward the route begins
  const R2 = b ? b.R2 : g.R2;
  const ramp2 = b ? SB_RAMP2 : GL_RAMP;
  const l2 = l1 + R2 * g.theta; // ... and begins to end
  const le = l2 + ramp2;
  const p0l = a + GL_RAMP + SB_GAP; // the leg's S: toward the route ...
  const p1l = p0l + (b ? b.len / 2 : 0); // ... and back
  const H = 0.05;
  const xs = [0];
  const ds = [0];
  let phi = 0;
  let x = 0;
  let z = 0;
  let next = GL_STEP;
  const zs = [0, 0, 0]; // |z - s0| where the S begins, where the bend back begins, where it ends
  const marks = [p0l - SB_GAP, l1 - SB_GAP, le];
  for (let l = 0; l < le + 1; l += H) {
    const m = l + H / 2;
    for (let j = 0; j < 3; j++) if (l <= marks[j]) zs[j] = z;
    let kappa = -(1 - sstep((m - a) / GL_RAMP)) / g.R + (sstep((m - l1) / ramp2) * (1 - sstep((m - l2) / ramp2))) / R2;
    if (b) kappa += sbPulse(m, p0l, b.len / 2, b.k) - sbPulse(m, p1l, b.len / 2, b.k);
    const q0 = phi;
    phi += kappa * H;
    const x1 = x + Math.sin((q0 + phi) / 2) * H;
    const z1 = z + Math.cos((q0 + phi) / 2) * H;
    while (z1 >= next) {
      const t = (next - z) / (z1 - z);
      xs.push(x + (x1 - x) * t);
      ds.push(Math.tan(q0 + (phi - q0) * t));
      next += GL_STEP;
    }
    x = x1;
    z = z1;
  }
  const n = xs.length - 1;
  const X = new Float32Array(n + 1);
  const D = new Float32Array(n + 1);
  for (let i = 0; i <= n; i++) {
    X[i] = xs[i] - xs[n];
    D[i] = i === n ? 0 : ds[i];
  }
  return { X, D, reach: n * GL_STEP, lat: xs[n], zs };
}
/** The curvature of a great lake's trail at z (glTrail's own, before the lake is cached). */
function glCurvature(g, z) {
  glTrail(g, z - 0.1);
  const d0 = _gdx;
  glTrail(g, z + 0.1);
  const d1 = _gdx;
  glTrail(g, z);
  return Math.abs((d1 - d0) / 0.2) / Math.pow(1 + _gdx * _gdx, 1.5);
}

// --- Straights: the great lakes' rides, livened up.
// The owner: "there are a few long stretches that are straight and kinda boring", then "I like 1
// and 2.  Add some of those humps we have here and there, a couple of rocks and roots as well.  and
// then bend a few". Measured (tools/straights.mjs): the ordinary wander is never straight (its short
// wiggles turn it about 270 degrees in every 300 m); the long stretches with no bend under 30 m
// radius are the great lakes' rides (530 to 800 m of trail each, the shore level and held clear of
// rollers, rocks and roots), the long bridge and the grand hill (straight on purpose, left alone).
// So on every great lake's shore: the land swells under the tread (up only, so it never nears the
// water), a set or two of the trail's own rollers (rawProfile's shape and size), and a few rocks and
// roots (makeObstacle's), all kept off the beach, the dock's foot and a mushroom trip's last metres.
// And bent: see "Shore bends" above (an S on each leg, the bend back tightened).
// Details: docs/features/straights.md.
const ST_TRIP = 100; // m of z before s0: the most a lake's straights reach back on the way in where a mushroom trip ends before it (its e0 is 114 m before)
const ST_SHORE = [130, 30]; // the shore's features are whole within [0] m of z of s0, gone over the next [1]
const ST_BEACH = [30, 18]; // ... and none within [0] of s0 (the beach, at the apex), whole again [1] further on
const ST_DOCK = [10, 10]; // ... nor within [0] m of the dock's foot, whole again [1] further on
const ST_CABIN = [10, 10]; // ... nor of the lake's cabin, by the trail on the way out
const ST_SWELL = [0.5, 0.8]; // m: how high a swell stands (seeded per lake) ...
const ST_WAVE = [36, 50]; // ... over this many metres of trail, crest to crest
const ST_ROLL_IN = [130, 190]; // m of trail before the apex where the way in's roller set may begin (its first foot, seeded) ...
const ST_ROLL_OUT = [75, 130]; // ... and after it, the way out's (slid a metre either way at a time, to 120, until the whole set is on the whole shore)
const ST_ROCKS = 2; // rocks on a great lake's shore, and as many roots, at least ST_ROCK_GAP m of trail apart
const ST_ROCK_GAP = 15;
const ST_STEP = 0.5; // spacing of a lake's trail-length table (m of z)
/** A great lake's straights: its swell (its own rng: the lake's is untouched). The rest is laid out when first asked (shoreTable). */
function straightLake(g) {
  const rng = makeRng(hash2i(g.k, 6047, SEED));
  g.trip = isMushroomSlot(g.k - 2); // a mushroom trip ends on its way in (tripplan.js): nothing of this before s0 - ST_TRIP
  g.swell = { h: ST_SWELL[0] + rng() * (ST_SWELL[1] - ST_SWELL[0]), wave: ST_WAVE[0] + rng() * (ST_WAVE[1] - ST_WAVE[0]), phase: rng() };
  g.rollIn = ST_ROLL_IN[0] + rng() * (ST_ROLL_IN[1] - ST_ROLL_IN[0]);
  g.rollOut = ST_ROLL_OUT[0] + rng() * (ST_ROLL_OUT[1] - ST_ROLL_OUT[0]);
  g.st = null;
}
/**
 * A lake's shore in metres of trail (a metre of z is up to two of trail on its legs): U[i], metres of trail from s0
 * to s0 - ST_SHORE total + i * ST_STEP (negative before s0), and the roller sets ({ a, b } in those metres). Worked out
 * the first time asked, once the lake is whole (greatLake cannot walk its own trail while it builds it).
 */
function shoreTable(g) {
  if (g.st) return g.st;
  const reach = ST_SHORE[0] + ST_SHORE[1];
  const n = Math.round((2 * reach) / ST_STEP);
  const U = new Float64Array(n + 1);
  for (let i = 1; i <= n; i++) {
    const dx = trailDX(g.s0 - reach + (i - 0.5) * ST_STEP);
    U[i] = U[i - 1] + ST_STEP * Math.sqrt(1 + dx * dx);
  }
  const mid = U[n / 2];
  for (let i = 0; i <= n; i++) U[i] -= mid;
  const st = { U, n, reach, rollers: [] };
  g.st = st;
  const sAt = (u) => {
    let lo = 0;
    let hi = n;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (U[m] < u) lo = m;
      else hi = m;
    }
    return g.s0 - reach + (lo + (u - U[lo]) / (U[hi] - U[lo])) * ST_STEP;
  };
  // a set of three: whole on the whole shore, foot to foot (the way in's is not laid after a trip: no room between its end and the dock)
  const fits = (a) => {
    for (let u = a - 2; u <= a + 3 * ROLLER_LENGTH + 2; u += 1) if (shoreStraight(sAt(u)) < 1) return false;
    return true;
  };
  for (const [a0, dir] of [[-g.rollIn - 3 * ROLLER_LENGTH, -1], [g.rollOut, 1]]) {
    if (g.trip && dir < 0) continue;
    for (let t = 0; t < 240; t++) {
      const a = a0 + (t % 2 ? -1 : 1) * Math.ceil(t / 2); // (the seeded spot, then a metre either side, then two ...)
      if (fits(a)) {
        st.rollers.push({ a, b: a + 3 * ROLLER_LENGTH });
        break;
      }
    }
  }
  return st;
}
/** Each roller set on a great lake's shore whose first foot lies in [s0, s1): { k, s (its first foot), e (its last), length (m of trail) }. tools/straights.mjs, tests. */
export function trailShoreRollers(s0, s1, out = []) {
  for (const l of trailGreatLakes(s0 - 300, s1 + 300)) {
    const g = greatLake(l.k);
    const st = shoreTable(g);
    for (const r of st.rollers) {
      let a = g.s0 - st.reach;
      let b = a;
      for (let i = 0; i <= st.n; i++) {
        const s = g.s0 - st.reach + i * ST_STEP;
        if (st.U[i] <= r.a) a = s;
        if (st.U[i] <= r.b) b = s;
      }
      if (a >= s0 && a < s1) out.push({ k: g.k, s: a, e: b, length: r.b - r.a });
    }
  }
  return out;
}
/** Metres of trail from a great lake's s0 to s (in its shore's reach). */
function shoreU(g, s) {
  const st = shoreTable(g);
  const f = clamp((s - g.s0 + st.reach) / ST_STEP, 0, st.n - 1e-9);
  const i = Math.floor(f);
  return st.U[i] + (st.U[i + 1] - st.U[i]) * (f - i);
}
/** 0..1: how much of a great lake's straights (swells, rollers, rocks, roots) the shore has at trail parameter s. */
function shoreStraight(s) {
  const g = greatLakeAt(s);
  if (!g) return 0;
  const v = Math.abs(s - g.s0);
  const p = placeAt(g.k);
  const dk = p && p.dock ? Math.abs(s - p.dock.s) : Infinity;
  const dc = p && p.cabin ? Math.abs(s - p.cabin.s0) : Infinity; // (the cabin's pad and fire ring come within 11 m of the tread: cabinDistance levels them)
  const [whole, fade] = g.trip && s < g.s0 ? [ST_TRIP - 10, 10] : ST_SHORE; // (after a trip, on the way in: whole to 90 m before s0, gone by 100)
  return (1 - smoothstep(whole, whole + fade, v)) * smoothstep(ST_BEACH[0], ST_BEACH[0] + ST_BEACH[1], v) * smoothstep(ST_DOCK[0], ST_DOCK[0] + ST_DOCK[1], dk) * smoothstep(ST_CABIN[0], ST_CABIN[0] + ST_CABIN[1], dc);
}
/** True within `pad` m of trail of one of a great lake's roller sets. */
function onShoreRollers(s, pad = 0) {
  const g = greatLakeAt(s);
  if (!g) return false;
  const u = shoreU(g, s);
  for (const r of shoreTable(g).rollers) if (u > r.a - pad && u < r.b + pad) return true;
  return false;
}
/**
 * The obstacle slots (makeObstacle's k) that have a rock or a root on a great lake's shore: ST_ROCKS of
 * each, seeded, on the whole of the shore's straights and off its rollers. Worked out the first time asked.
 */
function shoreRockSlots(g) {
  if (g.rockSlots) return g.rockSlots;
  const rng = makeRng(hash2i(g.k, 4021, SEED));
  const cand = [];
  for (let k = Math.floor((g.s0 - ST_SHORE[0]) / OB_SEG); k * OB_SEG < g.s0 + ST_SHORE[0]; k++) {
    const r = makeRng(hash2i(k, 911, SEED)); // (makeObstacle's own draws: where in the slot, then whether it is a root)
    const s = (k + 0.15 + 0.7 * r()) * OB_SEG;
    r();
    const root = r() < 0.42;
    if (shoreStraight(s) >= 1 && !onShoreRollers(s, 4)) cand.push({ k, u: shoreU(g, s), root, o: rng() });
  }
  cand.sort((a, b) => a.o - b.o);
  // a root, a rock, a root, a rock: each the first in the seeded order clear of those already taken
  const took = [];
  for (let i = 0; i < 2 * ST_ROCKS; i++) {
    const c = cand.find((c) => c.root === (i % 2 === 0) && !took.some((t) => Math.abs(t.u - c.u) < ST_ROCK_GAP));
    if (c) took.push(c);
  }
  g.rockSlots = new Set(took.map((c) => c.k));
  return g.rockSlots;
}
/** What a great lake's straights add to the tread at s (m: never below 0). Laid out in metres of trail. */
function shoreLift(s) {
  const e = shoreStraight(s);
  if (e <= 0) return 0;
  const g = greatLakeAt(s);
  const u = shoreU(g, s);
  const sw = g.swell;
  let h = sw.h * (0.5 - 0.5 * Math.cos(2 * Math.PI * (u / sw.wave + sw.phase)));
  for (const r of shoreTable(g).rollers) {
    const q = u - r.a;
    if (q > 0 && q < 3 * ROLLER_LENGTH) h += 0.26 * (0.5 - 0.5 * Math.cos((q * Math.PI * 2) / ROLLER_LENGTH)); // (rawProfile's rollers)
  }
  return e * h;
}

// The lake itself is laid out in world space about (xc, s0): u across the route (+ toward the
// bulge), v along it. Its shore is the trail's own line moved GL_GAP and more to the inside
// round the end, a wavering bank either side further off, and a round far end; rounded where
// they meet. The distance to it is worked out once per lake on a 2 m grid (the distance to the
// trail is a search along it: far too slow for every terrain vertex) and read off bilinearly.
const GL_GAP = 7; // trail centre to the water's edge at the nearest
const GL_BENDW = 14; // m the banks either side stand further out than they did before the shore bends (so the water follows the trail round its S on the legs)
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
      const wide = g.w0 + GL_BENDW + 22 * smoothstep(-20, 60, -u);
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
//     S's own radius at each apex), ph, pad (m of z at each end before the S begins) and fade were searched
//     for per site so that no bend is tighter than FLOW_RADIUS (no warning signs, trailSpeed stays Infinity:
//     friends and autopilots ride it like ordinary trail), nine walls, alternating. P 34: the apexes 17 m apart
//     and the walls overlapping (flowWall; the owner: "need to be spaces closer ... they need to overlap a bit").
const FLOW_LIST = [
  { k: 1, a: 522, b: 774, P: 34, R: 18.5, ph: (14 * Math.PI) / 8, pad: 40, fade: 20, skill: { kind: 'seesaw', s: 617 } },
  // (`skillSw`: what stood there on the Sidewinder ride, whose skills features are numbered from one fewer)
  { k: 85, a: 44106, b: 44355, P: 34, R: 18.5, ph: 0, pad: 40, fade: 20, skill: { kind: 'log', s: 44282 }, skillSw: { kind: 'drop', s: 44274 } },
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
  const pa = a + (f.pad || 0); // (the S swings between pa and pb: straight-ish tread, the wander's long turn alone, before and after it)
  const pb = b - (f.padB ?? f.pad ?? 0);
  const kappa = (u, z, k0, k1) => k0 + (k1 * (2 * z - a - b)) / (b - a) + K * sstep((z - pa) / f.fade) * sstep((pb - z) / f.fade) * Math.sin(W * u + f.ph);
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
/**
 * A flow section's wall along the trail (makeBermChunk): full height for FLOW_FULL m of trail about the apex (U[peak]),
 * growing and dying away over `least` m (BERM_RATE) either side, and NOT cut off where the trail bends the other way
 * as an ordinary S's walls are. The owner: "Those 8 berms that we did need to be spaces closer. Want to be able to go
 * right down one and up the other. So they need to overlap a bit." With the apexes ~17 m apart each wall's fall
 * runs on under the next one's rise (they stand on opposite sides: the berm table keeps the sides apart), so through
 * the crossover one face is coming down as the other goes up. Returns [u0, wA, wB, u1] and the scan's widened ends.
 */
const FLOW_FULL = 3;
function flowWall(U, peak, least, za, zb) {
  const wA = U[peak] - FLOW_FULL / 2;
  const wB = U[peak] + FLOW_FULL / 2;
  while (za > 0 && U[za] > wA - least) za--;
  while (zb < U.length - 1 && U[zb] < wB + least) zb++;
  return [wA - least, wA, wB, wB + least, za, zb];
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
  if (isMushroomSlot(k)) return 'mushroom'; // (a mushroom field takes a cabin's slot: "Mushroom field" below)
  return isGreatLakeSlot(k) ? 'greatlake' : PLACE_ORDER[(k - 1) % PLACE_ORDER.length]; // (a great lake takes a meadow's slot)
}
// A mushroom field (the owner: "I feel like you need a new section for the mushroom field rather than adding it to an
// existing area?"; docs/features/mushroom-trip.md): a place of its own, in the cabin's slot of every TRIP_GROUP-th
// group of slots (slot 5, 29, 53 ...: about 17 km of trail apart; the first about 3.6 km in). Open meadow ground across
// MUSH_FIELD_RADIUS either side, on the land as it lies (nothing levelled: it is gentle where the trail already is), the
// tread its own (ordinary 0: no rollers, kickers, rocks or roots), and every picker keeps off it as it keeps off a
// place (its half and a margin), so nothing else stands in it by construction. What grows there (the mushrooms, the
// spores) and the trip that follows its far end are pictures only: world/tripplan.js, groundcover.js, mushrooms.js.
export const MUSH_FIELD_SLOT = [5, 24]; // the first slot, then one in every this many (tripplan.js TRIP_SPAN is 24 slots)
export const MUSH_FIELD_HALF = 240; // m of trail parameter either side of its middle (about 530 m of trail of open field; under half a slot, so placeNear never hands its edge to a neighbour)
const MUSH_FIELD_RADIUS = 62; // m across the trail the field is open (a ragged edge, as a meadow's)
let pickView = false; // true while pickPlaceAt builds a slot as it was before the fields (a cabin)
function isMushroomSlot(k) {
  if (pickView || course === 'sidewinder' || k < MUSH_FIELD_SLOT[0] || (k - MUSH_FIELD_SLOT[0]) % MUSH_FIELD_SLOT[1] !== 0) return false;
  return swOfSlot(k) < 0 && PLACE_ORDER[(k - 1) % PLACE_ORDER.length] === 'cabin';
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
  const s0 = k * PLACE_PERIOD + (type === 'mountain' || type === 'greatlake' || type === 'mushroom' || isLongBridgeSlot(k) ? 0 : jitter); // (a mushroom field fills its slot too) // a mountain fills its slot: no room to shift (nor a long bridge's river)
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
  } else if (type === 'mushroom') {
    p.half = MUSH_FIELD_HALF; // along the trail
    p.radius = MUSH_FIELD_RADIUS; // either side of it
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
/**
 * The place in slot k as the pickers see it (the trail's features: steep drops, long steeps, ruts, skills, brush,
 * boulders, burns ...): a mushroom field's slot as the cabin it was before the fields came. Each picker lays its
 * features out exactly as before, and those that would stand in a field (inMushroomField) are left out of the
 * world, still counted, so every other one stays where it was (the grand hills' rule: "displaced features stay
 * counted"). Everything else reads placeAt.
 */
const pickPlaces = new Map();
export function pickPlaceAt(k) {
  if (!isMushroomSlot(k)) return placeAt(k);
  let p = pickPlaces.get(k);
  if (p === undefined) {
    pickView = true;
    try {
      p = makePlace(k);
    } finally {
      pickView = false;
    }
    pickPlaces.set(k, p);
  }
  return p;
}
export const MUSH_FIELD_CLEAR = 40; // m of trail parameter beyond a field's ends that a feature's footprint keeps off
/** True if trail parameters a to b come within `margin` of a mushroom field (a feature there is left out: pickPlaceAt). */
export function inMushroomField(a, b = a, margin = MUSH_FIELD_CLEAR) {
  for (let k = Math.round(a / PLACE_PERIOD) - 1, k1 = Math.round(b / PLACE_PERIOD) + 1; k <= k1; k++) {
    if (!isMushroomSlot(k)) continue;
    const s0 = k * PLACE_PERIOD; // (a field fills its slot: no jitter)
    if (b > s0 - MUSH_FIELD_HALF - margin && a < s0 + MUSH_FIELD_HALF + margin) return true;
  }
  return false;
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
function ordinary(s, pick = false) {
  // (a brush run has the tread to itself as well: smooth sailing, brushplan.js. Taken as the least of
  // the two, so where its ease overlaps another's nothing jumps)
  // (and so does a boulder garden or a trail split, slowplan.js)
  return Math.min(ordinaryOwn(s, pick), 1 - brushHold(s, pick), 1 - slowHold(s, pick)); // (pick: as the pickers see it, pickPlaceAt)
}
function ordinaryOwn(s, pick = false) {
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
  const steep = Math.max(steepZone(s, pick), longZone(s, pick), rutZone(s, pick), hillZone(s));
  if (steep > 0) return 1 - steep; // a steep drop, a long steep, a rut section or a grand hill has the tread to itself (see "Steep drops", "Long steeps", "Rut sections")
  const p = pick ? pickPlaceAt(Math.round(s / PLACE_PERIOD)) : placeNear(s); // (pick: as the pickers see it, pickPlaceAt)
  if (p && p.type === 'mountain') return 1 - win(s, p.s0, MTN_CORE + 10, 30); // a climb is feature enough
  if (p && p.type === 'sidewinder') return 1 - win(s, p.s0, SW_HALF - 30, 30); // and so is a descent
  if (p && p.type === 'mushroom') return 1 - win(s, p.s0, p.half, 30); // and a mushroom field: nothing on the tread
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
export { baseWaterAtImpl as baseWaterAt }; // (the base world's water: the pickers read it, as they read baseGroundHeight)
/**
 * The game's water: the base world's, and a side trail's destination pond (sidetrailplan.js sideWater), which only the
 * game sees (the physics, the water sheets, the forest, the animals), never a picker. Same contract as below.
 */
export function waterAt(x, z, out) {
  const sd = baseWaterAtImpl(x, z, out);
  if (!sideHas(z)) return sd;
  const pd = sideWater(x, z, _pw);
  if (pd >= sd) return sd;
  if (out) {
    out.shelf = out.isle = out.great = out.ford = 0;
    out.level = _pw.level;
    out.depth = _pw.depth;
  }
  return pd;
}
const _pw = { level: 0, depth: 0 };
function baseWaterAtImpl(x, z, out) {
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
function surfaceHeight(x, z, out, W) {
  const o = out || _srf;
  o.deck = null;
  o.r = o.g = 0; // (no ruts unless rutAt finds them)
  const h0 = groundHeight(x, z, o, W);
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
function onDeck(x, z) {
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
  const prev = steepChain(k - 1) || steepChain(k - 2);
  if (prev) no.push([-Infinity, prev.s + STEEP_SPACING]);
  for (const p of [pickPlaceAt(k), pickPlaceAt(k + 1)]) {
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
function steepChain(k) {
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
/** The steep drop in slot k, or null (one that would stand in a mushroom field is counted in the chain, steepChain, and left out here). */
function steepSlot(k) {
  const d = steepChain(k);
  if (d && d.out === undefined) d.out = inMushroomField(d.s - STEEP_BEFORE - 12, d.end + STEEP_CLIMB_OUT + 12);
  return d && !d.out ? d : null;
}
/** The steep drop whose footprint (climb, face, hollow) covers trail parameter s, or null. */
function steepNear(s, pick = false) {
  const k = Math.floor(s / PLACE_PERIOD);
  for (let i = k + 1; i >= k - 1; i--) {
    const d = pick ? steepChain(i) : steepSlot(i);
    if (d && s > d.s - STEEP_BEFORE - 12 && s < d.s + STEEP_AFTER + 12) return d;
  }
  return null;
}
/** 1 inside a steep drop's footprint, 0 away from it, eased over the last 12 m at each end. */
function steepZone(s, pick = false) {
  const d = steepNear(s, pick);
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
/** (the pickers' list: every one, those left out of a mushroom field included; pickPlaceAt) */
export const pickSteepDrops = (s0, s1, out = []) => trailSteepDrops(s0, s1, out, true);
export function trailSteepDrops(s0, s1, out = [], all = false) {
  for (let k = Math.max(0, Math.floor(s0 / PLACE_PERIOD)); k * PLACE_PERIOD < s1; k++) {
    const d = all ? steepChain(k) : steepSlot(k);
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
export const pickSteepSigns = (s0, s1, out = []) => trailSteepSigns(s0, s1, out, true); // (the pickers': with those left out of a mushroom field)
export function trailSteepSigns(s0, s1, out = [], all = false) {
  for (const d of trailSteepDrops(s0, s1 + STEEP_SIGN_LEAD + 12, [], all)) {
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
  for (const p of [pickPlaceAt(k - 1), pickPlaceAt(k), pickPlaceAt(k + 1)]) {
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
    const d = steepChain(i);
    if (d) no.push([d.s - STEEP_BEFORE - LONG_CLEAR, d.s + STEEP_AFTER + LONG_CLEAR, false]);
  }
  for (const L of hillLines4()) no.push([L.a - 40, L.e + 40, false]); // (and a grand hill)
  for (const f of flowList()) no.push([f.a - 40, f.b + 40, false]); // (and a flow section)
  const prev = longChain(k - 1) || longChain(k - 2) || longChain(k - 3);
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
function longChain(k) {
  if (k < 0) return null;
  let d = longs.get(k);
  if (d === undefined) {
    let k0 = k;
    while (k0 > 0 && !longs.has(k0 - 1)) k0--;
    for (let i = k0; i <= k; i++) if (!longs.has(i)) longs.set(i, (d = makeLong(i)));
  }
  return d;
}
/** The long steep in slot k, or null (as steepSlot: one in a mushroom field stays in the chain, longChain, and out of the world). */
function longSlot(k) {
  const d = longChain(k);
  if (d && d.out === undefined) d.out = inMushroomField(d.a, d.b);
  return d && !d.out ? d : null;
}
/** The long steep whose footprint covers trail parameter s (with `margin` more either end), or null. */
function longNear(s, margin = 0, pick = false) {
  if (s < LONG_START - 400) return null;
  const k = Math.floor(s / PLACE_PERIOD);
  for (let i = k + 1; i >= k - 1; i--) {
    const d = pick ? longChain(i) : longSlot(i);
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
function longZone(s, pick = false) {
  const d = longNear(s, 12, pick);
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
  return d ? rutOf(d, s, dd, out) : 0;
}
/** rutAt for the record d (a long steep, a rut section, a grand hill; an editor section's own ruts, "Sections"). `out`'s r, g, rh, ra are 0 on the way in. */
function rutOf(d, s, dd, out) {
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
function rutHeight(x, z, out) {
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
/** (the pickers' list: every one, those left out of a mushroom field included; pickPlaceAt) */
export const pickLongSteeps = (s0, s1, out = []) => trailLongSteeps(s0, s1, out, true);
export function trailLongSteeps(s0, s1, out = [], all = false) {
  for (let k = Math.max(0, Math.floor(s0 / PLACE_PERIOD)); k * PLACE_PERIOD < s1; k++) {
    const d = all ? longChain(k) : longSlot(k);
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
export const pickLongSigns = (s0, s1, out = []) => trailLongSigns(s0, s1, out, true); // (the pickers': with those left out of a mushroom field)
export function trailLongSigns(s0, s1, out = [], all = false) {
  for (const d of trailLongSteeps(s0, s1 + LONG_SIGN_LEAD + 12, [], all)) {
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

/** The grooves of a rut section `len` m of trail long, drawn from rng: { pattern, ruts }. (makeRutSec, and an editor section's ruts: "Sections".) */
function rutGrooves(rng, len) {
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
  return { pattern, ruts };
}
function makeRutSec(k) {
  if (k < 0) return null;
  const B = k * PLACE_PERIOD;
  const rng = makeRng(hash2i(k, 4421, SEED));
  const keep = rng() < RUT_KEEP;
  const at = rng();
  const len = RUT_LEN[0] + (RUT_LEN[1] - RUT_LEN[0]) * rng();
  const { pattern, ruts } = rutGrooves(rng, len);
  if (!keep || B + PLACE_PERIOD <= RUT_START) return null;
  // where it may not reach, in trail parameter (a metre of trail is never more than a metre of s)
  const no = [];
  for (const p of [pickPlaceAt(k - 1), pickPlaceAt(k), pickPlaceAt(k + 1)]) {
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
    const d = steepChain(i);
    if (d) no.push([d.s - STEEP_BEFORE - RUT_CLEAR, d.s + STEEP_AFTER + RUT_CLEAR]);
    const q = longChain(i);
    if (q) no.push([q.a - RUT_CLEAR, q.b + RUT_CLEAR]);
  }
  // a brush run (brushplan.js, which never reads this: it is picked first) keeps its smooth tread and its approaches
  for (const z of pickBrush(B - 2 * PLACE_PERIOD, B + 2 * PLACE_PERIOD)) no.push([z.a0 - RUT_CLEAR, z.b0 + RUT_CLEAR]);
  for (const L of hillLines4()) no.push([L.a - RUT_CLEAR, L.e + RUT_CLEAR]); // a grand hill has ruts of its own
  for (const f of flowList()) no.push([f.a - RUT_CLEAR, f.b + RUT_CLEAR]); // and a flow section is smooth
  const prev = rutSecChain(k - 1) || rutSecChain(k - 2) || rutSecChain(k - 3);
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
function rutSecChain(k) {
  if (k < 0) return null;
  let d = rutSecs.get(k);
  if (d === undefined) {
    let k0 = k;
    while (k0 > 0 && !rutSecs.has(k0 - 1)) k0--;
    for (let i = k0; i <= k; i++) if (!rutSecs.has(i)) rutSecs.set(i, (d = makeRutSec(i)));
  }
  return d;
}
/** The rut section in slot k, or null (as steepSlot: one in a mushroom field is left out). */
function rutSecSlot(k) {
  const d = rutSecChain(k);
  if (d && d.out === undefined) d.out = inMushroomField(d.a, d.b);
  return d && !d.out ? d : null;
}
/** The rut section whose footprint covers trail parameter s (with `margin` more either end), or null. */
function rutSecNear(s, margin = 0, pick = false) {
  if (s < RUT_START - 100) return null;
  const k = Math.floor(s / PLACE_PERIOD);
  for (let i = k + 1; i >= k - 1; i--) {
    const d = pick ? rutSecChain(i) : rutSecSlot(i);
    if (d && s > d.a - margin && s < d.b + margin) return d;
  }
  return null;
}
/** 1 inside a rut section, 0 away from it, eased over 12 m beyond each end (ordinary: nothing else on the tread there). */
function rutZone(s, pick = false) {
  const d = rutSecNear(s, 12, pick);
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
/** (the pickers' list: every one, those left out of a mushroom field included; pickPlaceAt) */
export const pickRutSections = (s0, s1, out = []) => trailRutSections(s0, s1, out, true);
export function trailRutSections(s0, s1, out = [], all = false) {
  for (let k = Math.max(0, Math.floor(s0 / PLACE_PERIOD) - 1); k * PLACE_PERIOD < s1; k++) {
    const d = all ? rutSecChain(k) : rutSecSlot(k);
    if (d && d.s >= s0 && d.s < s1) out.push(d);
  }
  return out;
}
/**
 * The ruts a rider at trail parameter s is coming to or is in: a rut section, or a long steep (whose
 * ruts run from its lip to `rutEnd`, down its run-out), with its start within `ahead` m of s and
 * `rutEnd` not yet behind; or null. (physics.js rutSpeed, the HUD's warning)
 */
function rutAhead(s, ahead = 40) {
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
// hill is a whole hillside: a crest, a straight face at one steady grade (hill 61: 0.26 over about 190 m of trail; hill 13, the owner's
// from the trail editor: 0.54 over 142 m), a transition and a run-out at the foot, the grass open and treeless across it.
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
  // `shape`: this hill's own profile numbers where they are not the shared ones (HILL_PLUNGE, HILL_PLUNGE_HOLD, HILL_LIP_R, HILL_MID_R,
  // HILL_OUT_R), by the editor's names. Hill 13's are the owner's, tested in the trail editor and handed over (2026-12-10: "Here are the
  // settings i just tested"): grade 0.54, face 141, plunge 0.76, lipR 16, midR 48, outR 49 (until then 0.26, 196 and the shared ones).
  { k: 13, a: 6706, grade: 0.54, face: 141, shape: { plunge: 0.76, lipR: 16, midR: 48, outR: 49 }, meander: [1.0, 76], weave: [0.7, 56, 0.6], side: 1, line: [12.45, 0.028, 0], ramps: [40, 60], skill: { kind: 'seesaw', s: 6863 } }, // (the brush run before it ends at 6664; no garden since gardens are 80 m at least: the one that stood here, 6868..6930, was 41 m, and the skills feature was a drop at 6851 beside it)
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
// (shared: a HILL_LIST row's `shape` gives a hill its own; hill 13 has plunge 0.76, lipR 16, midR 48, outR 49)
const HILL_LIP_R = 25; // m: the radius the lip rolls over on (no air below about 15 m/s; hill 13's 16 m: about 12.5 m/s)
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
// A section may reshape a grand hill (its `world`: { kind: 'grandHill', scope: 'one', k, params }; sections.js WORLD_KINDS;
// docs/features/editor.md "Reshaping a grand hill"). The owner: "I want to be able to make the adjustments in the editor, test
// ride it and then give you the new values though.  That is what the editor is for". The params are this file's own numbers by
// their names: `grade` and `face` from the hill's HILL_LIST row, and the profile's HILL_PLUNGE, HILL_PLUNGE_HOLD, HILL_LIP_R,
// HILL_MID_R, HILL_OUT_R (shared, under a row's own `shape`: hill 13's; an edit gives one hill its own). A hill's fall is in the datum (everything
// beyond it lies lower) and its face's length moves the line's meander, so an edit is not an overlay: it is laid like setGrandHills,
// before anything samples the world (setGrandHillEdits: the game's ?section= load, a section_check child). In a world already
// sampled (the editor) it is never laid; the editor previews it with grandHillPreview / grandHillDelta (the same maths, kept nowhere).
/** The profile's shared numbers a grand hill edit may change, by its params' names (a HILL_LIST row's `shape` overrides them: hill 13's). */
export const HILL_SHAPE = Object.freeze({ plunge: HILL_PLUNGE, plungeHold: HILL_PLUNGE_HOLD, lipR: HILL_LIP_R, midR: HILL_MID_R, outR: HILL_OUT_R });
/** Each param's name in this file (for the editor's "Copy values for Claude"). */
export const HILL_PARAM_CODE = Object.freeze({ grade: 'HILL_LIST[k].grade', face: 'HILL_LIST[k].face', plunge: 'HILL_PLUNGE', plungeHold: 'HILL_PLUNGE_HOLD', lipR: 'HILL_LIP_R', midR: 'HILL_MID_R', outR: 'HILL_OUT_R' });
/** Where hill k's number `q` lives in this file: its HILL_LIST row's own (`HILL_LIST[k].shape.plunge`) or the shared constant. */
export function hillParamCode(k, q) {
  const def = HILL_LIST.find((d) => d.k === k);
  return def?.shape && q in def.shape ? `HILL_LIST[k].shape.${q}` : HILL_PARAM_CODE[q];
}
const hillEdits = new Map(); // k -> the params an edit gives (only those that differ from the world's own)
/** A HILL_LIST row's own numbers: its grade and face, the shared profile, its own `shape` over it. */
const hillOwn = (def) => ({ grade: def.grade, face: def.face, ...HILL_SHAPE, ...(def.shape ?? {}) });
/** A HILL_LIST row's numbers, with the edit laid for it (if any). */
function hillParams(def) {
  return { ...hillOwn(def), ...(hillEdits.get(def.k) ?? {}) };
}
/** The world's own numbers of the grand hill at slot k (null: no grand hill there): { grade, face, plunge, plungeHold, lipR, midR, outR }. */
export function grandHillDefaults(k) {
  const def = HILL_LIST.find((d) => d.k === k);
  return def ? hillOwn(def) : null;
}
/** The grand hills' slots (13, 61) and their zones / lips (numbers: they read nothing). */
export function grandHillSlots() {
  return HILL_LIST.map((d) => ({ k: d.k, a: d.a, lip: d.a + HILL_CREST, e: d.k * PLACE_PERIOD + HILL_TO }));
}
/** Only the params that differ from hill k's own, in the table's order ({} for none). */
function hillDiff(k, params) {
  const own = grandHillDefaults(k);
  const out = {};
  for (const key of Object.keys(own)) if (params && key in params && params[key] !== own[key]) out[key] = params[key];
  return out;
}
/** The edits laid now: [{ k, params }] (params only where they differ from the world's own). */
export function grandHillEdits() {
  return [...hillEdits].map(([k, params]) => ({ k, params: { ...params } }));
}
/**
 * Lay grand hill edits ([{ k, params }], or none), before anything samples the world (like setGrandHills); laying what is
 * laid already is allowed at any time. Throws for a slot with no grand hill, or a world already sampled.
 */
export function setGrandHillEdits(list) {
  const next = new Map();
  for (const w of list ?? []) {
    if (!grandHillDefaults(w.k)) throw new Error(`there is no grand hill at slot ${w.k} (the grand hills are at ${HILL_LIST.map((d) => d.k).join(' and ')})`);
    const diff = hillDiff(w.k, w.params);
    if (Object.keys(diff).length) next.set(w.k, diff);
  }
  const key = (m) => JSON.stringify([...m].sort((p, q) => p[0] - q[0]));
  if (key(next) === key(hillEdits)) return;
  if (places.size || profileBlocks.size || sidewinders.size || mountains.size || landmarks.size || steeps.size || longs.size || rutSecs.size || hillRecs.length || flowRecs.size) {
    throw new Error('a grand hill edit is laid when a ride loads, before anything samples the world (this page has already sampled it)');
  }
  hillEdits.clear();
  for (const [k, v] of next) hillEdits.set(k, v);
  hillLines.length = 0; // (the face's length moves the foot and the meander's end)
}
const hillLines = [];
const hillRecs = [];
/** The straight line of hill i (cheap: wanderX alone), its zone [a, e] and where the lip is. */
function hillLine(i) {
  return hillLines[i] ?? (hillLines[i] = makeHillLine(i, hillParams(HILL_DEFS[i]).face));
}
/** Hill i's line with its face `face` m of z long (hillLine: the world's; grandHillPreview: an edit's, kept nowhere). */
function makeHillLine(i, face) {
  let L;
  {
    const def = HILL_DEFS[i];
    const a = def.a;
    const e = def.k * PLACE_PERIOD + HILL_TO;
    const lip = a + HILL_CREST;
    const zb = lip + face; // the foot of the face
    // the meander: the line swings gently from side to side down the face (the owner: "Water does not take a path straight
    // down. There should be a clean line down though, even if it turns a bit."), eased in below the plunge and out above the foot
    const zm0 = lip + 32;
    const zm1 = zb - 8;
    // the weave: the riding line (the trail's centre line) swings within the worn tread between the ruts (the owner: "grand hill ruts
    // still just run down the sides along the trail.  They don't really force you to find a line."): `weave` [amplitude, wavelength, phase]
    L = { i, a, e, lip, zb, zm0, zm1, mA: def.meander[0], mL: def.meander[1], wA: def.weave[0], wL: def.weave[1], wP: def.weave[2], z1: (a + e) / 2, x1: def.line[0], m: def.line[1], c: def.line[2], rin: def.ramps[0], rout: def.ramps[1] };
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
function hillLie(z, Lo = null) {
  let h = 0;
  for (let j = -4; j <= 4; j++) {
    const q = z + j * 10;
    const L = Lo !== null && q > Lo.a && q < Lo.e ? Lo : hillLineAt(q); // (Lo: an edit's line, for its preview)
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
  return hillRecs[i] ?? (hillRecs[i] = buildGrandHill(i, hillParams(HILL_DEFS[i]), hillLine(i)));
}
/** Hill i's record built with the numbers H (hillParams: grade, face, plunge, plungeHold, lipR, midR, outR) on the line L. Kept nowhere. */
function buildGrandHill(i, H, L) {
  let d;
  const def = HILL_DEFS[i];
  const { a, e, lip } = L;
  const G = H.grade;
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
  const P = H.plunge;
  const la = P * H.lipR;
  const lm = Math.max(1e-6, (P - G) * H.midR); // (an edit may make the face steeper than the plunge: grandHillProblems says so; this keeps it finite)
  const lo = G * H.outR;
  const p1 = la + H.plungeHold; // the plunge ends ...
  const p2 = p1 + lm; // ... and the face's grade is reached
  const slope = (t) => (t <= 0 ? 0 : t < la ? (P * t) / la : t < p1 ? P : t < p2 ? P - ((P - G) * (t - p1)) / lm : t < tb - lo ? G : t < tb ? (G * (tb - t)) / lo : 0);
  const lie = new Float32Array(n + 1);
  for (let j = 0; j <= n; j++) lie[j] = hillLie(Z(j), L);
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
  d = {
    kind: 'hill', i, k: def.k, s: lip, x: hillX(L, lip), z: lip, a, b: e, end: zb, len: tb, h, grade: G, side: def.side,
    w: Math.sqrt(1 + dxl * dxl), heading: Math.atan(dxl), top: lie[0] + before, fall: D[n], before,
    rutEnd: e, rut0, rut1, plunge, design, D, T, lie, n, ruts, S, n0, STEP: HILL_STEP, line: L, trees: null,
    params: { ...H }, shape: { la, hold: H.plungeHold, lm: (P - G) * H.midR, lo, p2, tb }, // (the numbers it was built with, and the lengths of its parts: grandHillProblems)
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
// --- a grand hill edit's preview and what its numbers say (see setGrandHillEdits) ---
const HILL_RUNOUT_MIN = 50; // m of z a run-out needs from the foot of the face to the zone's end (the tread after it reads the land 40 m back: smoothBase)
const HILL_GRAV = 9.81;
/**
 * What hill record d's numbers come to: { lip, a, b, foot (z), len (m of trail from the lip to the foot), h (m the hill falls
 * from the lip to the foot), plungeLen, plungeFall (from the lip to where the face's grade is reached), fall (how much lower
 * the land lies beyond the hill), steepest (its steepest rise per m of trail over 4 m), step (m it falls in 0.25 m of z at
 * most), airMph (the lip throws a wheel off from this speed: sqrt(g * lipR)), runout (m of z from the foot to the zone's end),
 * grooves (how many ruts were laid), params }.
 */
function hillStats(d) {
  const { design, T, n } = d;
  let steepest = 0;
  let step = 0;
  let j4 = 0;
  for (let j = 0; j <= n; j++) {
    while (j4 < n && T[j4] < T[j] + 4) j4++;
    if (T[j4] - T[j] > 3.5) steepest = Math.max(steepest, Math.abs(design[j4] - design[j]) / (T[j4] - T[j]));
    if (j) step = Math.max(step, Math.abs(design[j] - design[j - 1]) / 2); // (the tables are 0.5 m of z apart: half of it in 0.25 m)
  }
  return {
    k: d.k, lip: d.s, a: d.a, b: d.b, foot: d.end, len: d.len, h: d.h, plungeLen: d.plunge.len, plungeFall: d.plunge.fall, fall: d.fall,
    steepest, step, airMph: Math.sqrt(HILL_GRAV * d.params.lipR) * 2.23694, runout: d.b - d.end, grooves: d.ruts.length, params: { ...d.params },
  };
}
/** What is wrong with hill record d's shape: [{ severity: 'error' | 'warn', rule, message }] (grades and steps: sectioncheck.js). */
function hillProblems(d) {
  const H = d.params;
  const sh = d.shape;
  const out = [];
  const m = (v) => `${v.toFixed(1)} m`;
  if (H.plunge < H.grade) out.push({ severity: 'error', rule: 'hill-shape', message: `the plunge (HILL_PLUNGE ${H.plunge}) is gentler than the face (grade ${H.grade}): the plunge is the steep drop in, at least as steep as the face it eases onto` });
  const need = sh.la + sh.hold + Math.max(0, sh.lm) + sh.lo;
  if (need > sh.tb) out.push({ severity: 'error', rule: 'hill-shape', message: `the lip's roll-over (${m(sh.la)}), the plunge held (${m(sh.hold)}), its ease onto the face (${m(Math.max(0, sh.lm))}) and the foot's transition (${m(sh.lo)}) need ${m(need)} of trail, and the face is ${m(sh.tb)}: a longer face, or smaller radii or a shorter hold` });
  if (d.b - d.end < HILL_RUNOUT_MIN) out.push({ severity: 'error', rule: 'hill-runout', message: `the face ends ${m(d.b - d.end)} before the hill's zone does (at ${Math.round(d.b)}, where the mountain begins): a run-out needs ${HILL_RUNOUT_MIN} m, so the face may be at most ${Math.floor(d.b - HILL_RUNOUT_MIN - d.s)} m` });
  if (!d.ruts.length) out.push({ severity: 'warn', rule: 'hill-ruts', message: 'no room for ruts on the face (they run where the line is straight, below the plunge, to 4 m above the foot)' });
  return out;
}
const HILL_PREVIEWS = new Map(); // `${k}|${params}` -> preview (the base world never changes under an editor)
/**
 * Grand hill k as an edit's params would make it, without laying anything (the editor's preview; setSection's report):
 * { k, params (every number), own (the world's own numbers), live (true: this is the hill laid now), rec (its record),
 *   stats, ownStats (hillStats of the world's own), problems (hillProblems) }, or null for a slot with no grand hill.
 */
export function grandHillPreview(k, params) {
  const i = HILL_DEFS.findIndex((d) => d.k === k);
  if (i < 0) return null;
  const own = grandHillDefaults(k);
  const H = { ...own, ...hillDiff(k, params) };
  const key = `${k}|${JSON.stringify(H)}`;
  let p = HILL_PREVIEWS.get(key);
  if (p) return p;
  const laid = grandHill(i);
  const same = (A) => Object.keys(own).every((q) => A[q] === H[q]);
  const rec = same(laid.params) ? laid : buildGrandHill(i, H, makeHillLine(i, H.face));
  const isOwn = (A) => Object.keys(own).every((q) => A[q] === own[q]);
  const ownRec = isOwn(laid.params) ? laid : isOwn(H) ? rec : buildGrandHill(i, own, makeHillLine(i, own.face));
  p = { k, params: H, own, live: rec === laid, rec, stats: hillStats(rec), ownStats: hillStats(ownRec), problems: hillProblems(rec) };
  if (HILL_PREVIEWS.size > 64) HILL_PREVIEWS.clear();
  HILL_PREVIEWS.set(key, p);
  return p;
}
/**
 * How much grand hill edits ([{ k, params }]) would raise the land at world z over the world laid now (negative: lower): inside
 * an edited hill's zone the change of its datum, beyond it the change of its fall (everything after a hill lies that much lower
 * or higher). The datum is z's alone, so this is the ground's and the tread's change everywhere (to the centimetres a moved
 * meander makes when `face` changes: the grooves are laid again too). The editor's 3D and profile preview; null when nothing changes.
 */
export function grandHillDelta(list) {
  const parts = [];
  for (const w of list ?? []) {
    const p = grandHillPreview(w.k, w.params);
    if (!p || p.live) continue;
    const i = HILL_DEFS.findIndex((d) => d.k === w.k);
    parts.push({ a: p.rec.a, e: p.rec.b, rec: p.rec, laid: grandHill(i), dFall: p.rec.fall - grandHill(i).fall });
  }
  if (!parts.length) return null;
  return (z) => {
    let dy = 0;
    for (const q of parts) {
      if (z <= q.a) continue;
      dy += z >= q.e ? q.dFall : hillTable(q.rec, q.rec.D, z) - hillTable(q.laid, q.laid.D, z);
    }
    return dy;
  };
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
export const FLOW_SIGN_IN = 4; // m of trail into the zone that it stands (the first wall begins 45 to 50 m on: the S is centred in the zone)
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
const rollerGate = (s, pick = false) => smoothstep(0.35, 0.6, nB(s / 140, 77.7)) * ordinary(s, pick) * (1 - jumpHold(s, pick));
const kickerGate = (s, pick = false) => smoothstep(0.38, 0.52, nC(s / 95, 12.3)) * (1 - rollerGate(s, pick)) * ordinary(s, pick) * (1 - jumpHold(s, pick));
/** False on a kicker's ramp (the tread's own, from its foot to its lip): skillplan.js keeps its features and their run-ins off them. */
const treadPlain = (s, pick = false) => !(kickerGate(s, pick) > 0 && mod(s, KICKER_PERIOD) < KICKER_LENGTH);
const pickTreadPlain = (s) => treadPlain(s, true); // (the pickers': skillplan.js)
/** Ordinary trail at s as far as places and zones go (ordinary() is 1; the profile's gates are not asked): for bermjumps.js's picker, which must not read the profile. */
export const treadFree = (s) => ordinaryOwn(s) === 1 && brushHold(s) === 0 && slowHold(s) === 0;
/** treadFree as the pickers see it (bermjumps.js): the features left out of a mushroom field still hold their tread (pickPlaceAt). */
export const pickTreadFree = (s) => ordinaryOwn(s, true) === 1 && brushHold(s, true) === 0 && slowHold(s, true) === 0;
// the gate is read at the lip, so one whole climb + ledge shares a single height
const dropGate = (s, pick = false) => {
  const lip = Math.floor(s / DROP_PERIOD) * DROP_PERIOD + DROP_LIP;
  const size = 0.62 + 0.38 * (hash2i(Math.floor(s / DROP_PERIOD), 77, SEED) / 4294967296); // ledges of 0.5 to 0.8 m
  return size * smoothstep(-0.05, 0.2, nD(lip / 120, 17.9)) * (1 - smoothstep(0, 0.3, kickerGate(lip, pick) + rollerGate(lip, pick))) * (ordinary(lip, pick) === 1 && ordinary(lip - DROP_CLIMB, pick) === 1 && jumpHold(lip - 1, pick) === 0 && jumpHold(lip + 2, pick) === 0 ? 1 : 0);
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
  h += shoreLift(s); // (a great lake's shore: its swells and rollers, on the level tread: see "Straights")
  // a mountain lifts the tread exactly as it lifts the ground under it (added after the
  // smoothing: low-passed along z, the terraces would smear into one ramp far too steep at the hairpins)
  const mtn = mountainAt(s);
  if (mtn) h = mtnGround(mtn, trailX(s), s, h, 0) + legLift(s); // (and a leg's swells on it: see "Mountain legs")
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
function groundHeight(x, z, out, W) {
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
    let c;
    if (W) {
      const bq = _bq; // (an edited circuit is sited the first time it is asked for, which samples the ground: put back what this sample found)
      const bh = _bh;
      c = W.circuit(pz);
      _bq = bq;
      _bh = bh;
    } else c = circuitOf(pz);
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
  const sd = baseWaterAtImpl(x, z, _wat);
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

function makeObstacle(k, pick = false) {
  const rng = makeRng(hash2i(k, 911, SEED));
  const s = (k + 0.15 + 0.7 * rng()) * OB_SEG;
  // rock gardens: long stretches where nearly every slot is filled, sparse elsewhere
  const rocky = smoothstep(0.15, 0.45, nC(s / 170, 55.5));
  const sparse = rng() > 0.2 + 0.6 * rocky;
  const leg = legAt(s);
  if (leg) {
    // a mountain's leg (see "Mountain legs"): a few rocks and roots, its own pick (no other slot changes)
    if (!legRockSlots(leg).has(k)) return null;
  } else if (shoreStraight(s) >= 1) {
    // a great lake's shore (see "Straights"): two rocks and two roots, off its rollers (its own pick: no other slot changes)
    if (!shoreRockSlots(greatLakeAt(s)).has(k)) return null;
  } else {
    if (sparse) return null;
    if (s > -12 && s < 14) return null; // a clean start
    if (ordinary(s, pick) < 1) return null; // and nothing to trip over at a place
  }
  if (flowAt(s)) return null; // nor anywhere in a flow section (its first and last metres are still ordinary to the profile: flowHold)
  // keep the ramps, lips and landings clear
  if (kickerGate(s, pick) > 0 && mod(s + 3, KICKER_PERIOD) < KICKER_LENGTH + 9) return null;
  if (dropGate(s, pick) > 0 && mod(s - (DROP_LIP - 7), DROP_PERIOD) < 18) return null;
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
const pickObstacles = new Map(); // (as the pickers see the trail: pickPlaceAt)
function obstacle(k, pick = false) {
  const map = pick ? pickObstacles : obstacles;
  let o = map.get(k);
  if (o === undefined) {
    o = makeObstacle(k, pick);
    map.set(k, o);
    if (map.size > 600) map.delete(map.keys().next().value);
  }
  return o;
}

/** Every rock / root mat whose trail parameter lies in [s0, s1). Read-only objects. */
function trailObstacles(s0, s1, out = [], pick = false) {
  for (let k = Math.floor(s0 / OB_SEG); k * OB_SEG < s1; k++) {
    const o = obstacle(k, pick);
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
const pickTrailObstacles = (s0, s1, out = []) => trailObstacles(s0, s1, out, true); // (the pickers': skillplan.js)
const pickTrailDrops = (s0, s1, out = []) => trailDrops(s0, s1, out, true);
function trailDrops(s0, s1, out = [], pick = false) {
  for (let k = Math.floor((s0 - DROP_LIP) / DROP_PERIOD); ; k++) {
    const s = k * DROP_PERIOD + DROP_LIP;
    if (s >= s1) break;
    const h = dropGate(s, pick) * DROP_HEIGHT;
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
export const signFace = (g) => g.face ?? g.kind ?? g.severity + '-' + g.dir; // (face: a sign with words of its own, as a destination's fork)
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
  if (baseWaterAtImpl(x, z) < 3 || cabinDistance(x, z) < 9) return null; // not in the water or on its bank, nor in the cabin's yard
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
 * signs, saying LEAN, STEER and JUMP, then BONK a few metres before the first rock on the tread,
 * then LOOK (look behind) and TAUNT past it.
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
  // the two buttons beyond the sticks and jump, after the rock (a negative `before` is metres of
  // trail past it; the owner: "will need signs spaced out at the start to explaing the L1 and R1
  // buttons too"): LOOK (hold R1 / RB) 35 m of trail past BONK, between the rock at 115 and the
  // next at 159; TAUNT (L1 / LB) 78 m on, clear of the ledge at 192 and the rock at 222 (s today:
  // 134.1, 205.5). Both well before the traffic's START (400) and the next sign (the steep sign, 329).
  { kind: 'tut-look', before: -21, side: -1 },
  { kind: 'tut-taunt', before: -99, side: 1 },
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
const _posts = [];
/**
 * The one sign of each kind that stands by world z (or null in its place), into _posts: the pump
 * track's, the steep drop's, the long steep's, the grand hill's, the slow area's, the long bridge's
 * and the flow section's. Not the tutorial's, the sharp bends' (signChunk) or the skills' (skillplan.js).
 */
function postsNear(z) {
  // (all seven looked up before any is written: a lookup that builds lazily may itself ask for signs)
  const pz = pumpNear(z);
  const pump = pz && pumpSign(pz);
  const steep = steepSignNear(z);
  const long = longSignNear(z);
  const hill = hillSignNear(z);
  const slow = slowSignNear(z);
  const bridge = bridgeSignNear(z);
  const flow = flowSignNear(z);
  _posts[7] = sideSignNear(z); // (a side trail's SIDE TRAIL sign: sidetrailplan.js)
  _posts[0] = pump;
  _posts[1] = steep;
  _posts[2] = long;
  _posts[3] = hill;
  _posts[4] = slow;
  _posts[5] = bridge;
  _posts[6] = flow;
  return _posts;
}
/** `out` filled as signCollide's for a circle (x, z, radius) against the post at (px, pz), or null if they do not meet. */
function postPush(px, pz, x, z, radius, out) {
  const ex = x - px;
  const ez = z - pz;
  const rr = radius + SIGN_POST_RADIUS;
  const d2 = ex * ex + ez * ez;
  if (!(d2 < rr * rr)) return null;
  const d = Math.sqrt(d2) || 1e-6;
  out.nx = ex / d;
  out.nz = ez / d;
  out.depth = rr - d;
  return out;
}
/** Distance from (x, z) to the nearest sign post (Infinity if none is within a few metres). */
export function signDistance(x, z) {
  let best = Infinity;
  if (FIELD !== null) for (const g of FIELD.signs) if (Math.abs(g.z - z) < 8 && Math.abs(g.x - x) < 8) best = Math.min(best, Math.hypot(g.x - x, g.z - z)); // (the tutorial's playground: within a few metres only, as the rest)
  if (tutorial === null) tutorialSigns();
  if (z < tutorialReach) for (const g of tutorial) best = Math.min(best, Math.hypot(g.x - x, g.z - z));
  for (const g of postsNear(z)) if (g) best = Math.min(best, Math.hypot(g.x - x, g.z - z));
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
  if (FIELD !== null) for (const g of FIELD.signs) if (postPush(g.x, g.z, x, z, radius, out)) return out; // (the tutorial's playground)
  for (const g of postsNear(z)) if (g && postPush(g.x, g.z, x, z, radius, out)) return out;
  if (z < tutorialReach) for (const g of tutorial) if (postPush(g.x, g.z, x, z, radius, out)) return out;
  const c0 = Math.max(0, Math.floor((z - 1) / SIGN_CHUNK));
  for (let c = c0; c * SIGN_CHUNK < z + 1 + SIGN_BACK; c++) for (const g of signChunk(c).signs) if (postPush(g.x, g.z, x, z, radius, out)) return out;
  return null;
}
const _near = [];
/** Every sign whose post stands within `reach` m (< 8) of world z, the skills' (`skills`) too, into _near. */
function nearSigns(z, reach, skills) {
  if (tutorial === null) tutorialSigns();
  _near.length = 0;
  const pz = pumpNear(z);
  const sk = skills && skillNearOwn(z);
  for (const g of [pz && pumpSign(pz), steepSignNear(z), longSignNear(z), hillSignNear(z), slowSignNear(z), bridgeSignNear(z), flowSignNear(z), sideSignNear(z), sk && sk.sign]) if (g && Math.abs(g.z - z) < reach) _near.push(g);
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
  if (FIELD !== null) for (const g of FIELD.signs) if (Math.abs(g.z - z) < 3 && Math.abs(g.x - x) < 3 && signPanelHit(g, x, z, radius, y0, y1, out, px, pz)) return out; // (the tutorial's playground)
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
  if (baseWaterAtImpl(x, z) < r + 5 || cabinDistance(x, z) < r + 16) return false;
  return onMountain || (!mountainAt(z - r) && !mountainAt(z + r));
}
/** A spot `d` metres to the +x side of the trail at parameter s, facing the trail; or null if it will not do. */
function landmarkSite(s, d, r, spread) {
  if (inFlow(s)) return null; // (a flow section has its stretch to itself: a meadow's barn was kept out of one only by chance)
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
  Object.defineProperty(lm, 'more', { value: lmMore(lm), enumerable: false }); // (collide-only: see lmMore; not in the record's JSON)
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
      if (d < 17 || d > 19 || Math.hypot(x - p.lx, z - p.lz) < 68) continue; // (55 until the legs' weave moved the one on the mountain at 26000 to 65 m: its pad reached the lookout. Every other tower stands 70 m and more off)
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
    // (a braced base, a stair's foot: solid to run into, but not in `solids`, which places the plants and
    // vets the clearance; every one stands inside the yard those already keep. See lmMore.)
    if (lm.more) for (const o of lm.more) hit = solidHit(o, x, z, radius, out, hit);
  }
  return hit;
}
/**
 * The parts of a landmark drawn solid near the ground that `solids` leaves open (the owner: "All
 * objects like these should be collisions"): a lattice or a braced frame has X-braces from its feet up
 * every face, so its whole footprint is a wall to a rider, and a fire lookout's first flight of stairs
 * starts on the ground between its legs. Only landmarkCollide reads them (`solids` also places the
 * trees and the cover and decides whether a landmark is built, and those stay exactly as they were).
 */
function lmMore(lm) {
  const more = [];
  const at = (lx, lz) => landmarkPoint(lm, lx, lz);
  if (lm.type === 'firetower') {
    const [x, z] = at(0, 0);
    more.push({ x, z, hw: lm.foot, hd: lm.foot, yaw: lm.yaw }); // (landmarks.js buildFireTower: the legs' feet, an X on each face from 0.25 m up)
  } else if (lm.type === 'watertower') {
    const [x, z] = at(0, 0);
    more.push({ x, z, r: lm.ring + 0.5 }); // (buildWaterTower: the legs splay out to ring + 0.5 at the ground, tie rods from 0.3 m up between them)
    const [lx, lz] = at(-(lm.tank + 1.12), 0);
    more.push({ x: lx, z: lz, r: 0.3 }); // the ladder's foot, out beyond the legs
  } else if (lm.type === 'powerline') {
    for (const p of lm.pylons) more.push({ x: p.x, z: p.z, hw: 2.9, hd: 2.9, yaw: lm.yaw }); // (buildPowerLine: the lattice body from its four legs at 2.9 m)
  }
  return more;
}
/** One solid (a circle { x, z, r } or a turned box { x, z, hw, hd, yaw }) against a circle at (x, z): `hit`, or `out` if deeper. */
function solidHit(o, x, z, radius, out, hit) {
  const dx = x - o.x;
  const dz = z - o.z;
  if (o.r !== undefined) {
    const rr = radius + o.r;
    const d2 = dx * dx + dz * dz;
    if (d2 >= rr * rr) return hit;
    const d = Math.sqrt(d2) || 1e-6;
    if (hit && rr - d <= out.depth) return hit;
    out.nx = dx / d;
    out.nz = dz / d;
    out.depth = rr - d;
    return out;
  }
  const sn = Math.sin(o.yaw);
  const cs = Math.cos(o.yaw);
  const lx = dx * cs - dz * sn;
  const lz = dx * sn + dz * cs;
  const px = o.hw + radius - Math.abs(lx);
  const pz = o.hd + radius - Math.abs(lz);
  if (px <= 0 || pz <= 0) return hit;
  const depth = Math.min(px, pz);
  if (hit && depth <= out.depth) return hit;
  const nxl = px < pz ? Math.sign(lx) || 1 : 0;
  const nzl = px < pz ? 0 : Math.sign(lz) || 1;
  out.nx = nxl * cs + nzl * sn;
  out.nz = -nxl * sn + nzl * cs;
  out.depth = depth;
  return out;
}

// --- Cabins: what a board runs into ------------------------------------------------
// The walls were all there was; the chimney, the porch posts and the wood pile stand outside them
// (structures.js buildCabin places them from these parts). A great lake's cabin is the same
// cabin (lakeplan.js lakeCollide). Tops are world heights: a leaning body is held only by what stands
// above it (physics.js "Body"); the walls and the chimney are taller than any rider.
export const CABIN_LOG = 0.28; // a wall log's diameter (buildCabin DIA)
/** A cabin's solid parts in its own frame (+z out of the front door, +x to its right): boxes { lx, lz, hw, hd, top } (top above its pad). */
export function cabinParts(c) {
  if (c._parts) return c._parts;
  const W = c.w;
  const D = c.d;
  const front = D / 2 + CABIN_LOG / 2;
  const parts = [
    { lx: 0, lz: 0, hw: W / 2 + 0.25, hd: D / 2 + 0.25, top: Infinity }, // the walls (as they always were)
    { lx: -W / 2 - 0.42, lz: -0.5, hw: 0.39, hd: 0.41, top: Infinity }, // the field-stone chimney up the left end wall
    { lx: W / 2 + 0.55, lz: -0.625, hw: 0.23, hd: 0.68, top: 0.82 }, // the wood pile against the right end wall (four rows of 0.2 m)
  ];
  for (const xs of [-1, 1]) parts.push({ lx: -0.9 + xs * 1.2, lz: front + 1.35, hw: 0.06, hd: 0.06, top: 2.2 }); // the porch roof's two posts
  Object.defineProperty(c, '_parts', { value: parts, enumerable: false }); // (not in the record's JSON: the world's list hashes)
  return parts;
}
/**
 * A circle at (x, z) against cabin c (a place record: cx, cz, yaw, w, d, level): Forest.collide's contract
 * (null, or `out` with the outward normal and depth of the deepest hit, `hit` kept if deeper). With y, only
 * what stands above world height y counts.
 */
export function cabinCollide(c, x, z, radius, out, hit = null, y = -Infinity) {
  if (Math.abs(x - c.cx) > 9 || Math.abs(z - c.cz) > 9) return hit;
  const sn = Math.sin(c.yaw);
  const cs = Math.cos(c.yaw);
  const lx = (x - c.cx) * cs - (z - c.cz) * sn;
  const lz = (x - c.cx) * sn + (z - c.cz) * cs;
  for (const p of cabinParts(c)) {
    if (c.level + p.top <= y) continue;
    const ex = lx - p.lx;
    const ez = lz - p.lz;
    const px = p.hw + radius - Math.abs(ex);
    const pz = p.hd + radius - Math.abs(ez);
    if (px <= 0 || pz <= 0) continue;
    const depth = Math.min(px, pz);
    if (hit && depth <= out.depth) continue;
    const nxl = px < pz ? Math.sign(ex) || 1 : 0;
    const nzl = px < pz ? 0 : Math.sign(ez) || 1;
    out.nx = nxl * cs + nzl * sn;
    out.nz = -nxl * sn + nzl * cs;
    out.depth = depth;
    hit = out;
  }
  return hit;
}

// --- A mountain's lookout ---------------------------------------------------------------
// The furniture at the hairpin on the end of a mountain's crest: a log bench facing out over the drop,
// a log rail fence on an arc along the outside of the bend, a signpost and a stone cairn. This is the
// plan (where every piece is and what it is), structures.js buildLookout draws it and LOOKOUTS is what a
// board and a rider's body run into: the same list, so the two halves agree (the owner, at the first
// one: "I was able to ride right through all these objects.   All objects like these should be
// collisions"). Nothing stands nearer the centre line than LOOK_CLEAR (a piece's middle; the solids'
// edges are tested by tests/mountain.test.mjs).
export const LOOK_CLEAR = 2.6; // nothing nearer the centre line than this: the tread is 0.8 m, the rider leans over it
const LOOK_BEND = 8.8; // radius of the hairpin at the lookout (MTN_A * MTN_W^2, inverted)
const _lk = { s: 0, d: 0 };
const lookouts = new Map();
/**
 * The plan of mountain p's lookout (cached): { boxes, logs, solids }. A piece is [x, y, z, sx, sy, sz,
 * tone, shade, yaw, rz] (world position and size; tone 'timber' or 'stone', its colour times shade,
 * structures.js picks the style's own); a box's size is along its axes, a log's long axis is its x.
 * A solid is a circle { x, z, r, top } or a turned box { x, z, hw, hd, yaw, top } (top: world height).
 */
export function lookoutPlan(p) {
  let plan = lookouts.get(p.k);
  if (plan && plan.p === p) return plan;
  const boxes = [];
  const logs = [];
  const solids = [];
  const rng = makeRng(Math.round(p.s0) + 13);
  const out = p.side; // world x direction of the view
  // a local frame on the lookout: u outward over the drop, v along the edge (world z); y is
  // taken from the ground at each piece's own foot, so nothing floats or sinks where it slopes
  const X = (u) => p.lx + out * u;
  const ground = (u, v) => groundHeight(X(u), p.lz + v);
  const clear = (u, v) => Math.abs(nearestTrail(X(u), p.lz + v, _lk).d) >= LOOK_CLEAR;
  // yaw that turns local +x (the long axis of a LOG) to run along world direction (du, dv)
  const yawAlong = (du, dv) => Math.atan2(-dv, du * out);
  /** A piece centred at (u, v), `y` above the ground there. rz tilts a log's axis up before the yaw. */
  const add = (list, u, v, y, sx, sy, sz, tone, shade, yaw = 0, rz = 0, base = ground(u, v)) => {
    if (clear(u, v)) list.push([X(u), base + y, p.lz + v, sx, sy, sz, tone, shade, yaw, rz]);
  };
  const circle = (u, v, r, top) => {
    if (clear(u, v)) solids.push({ x: X(u), z: p.lz + v, r, top });
  };
  const UPRIGHT = Math.PI / 2; // a LOG on end
  const T = 'timber';

  // Bench, its back to the trail, looking out. The seat is level; each leg reaches its own ground.
  const bu = 4.2;
  const bv = -0.6;
  const seatY = Math.max(ground(bu, bv - 0.6), ground(bu, bv + 0.6)) + 0.46;
  for (const e of [-0.6, 0.6]) {
    const g = ground(bu, bv + e);
    add(logs, bu, bv + e, (seatY - 0.04 - g + 0.1) / 2 - 0.1, seatY - 0.04 - g + 0.1, 0.32, 0.32, T, 0.8 + rng() * 0.2, 0, UPRIGHT);
  }
  // seat: a split log, flat face up (a plank on a half-sunk log reads the same at a few metres)
  add(boxes, bu, bv, 0, 0.4, 0.08, 1.7, T, 0.95, 0, 0, seatY);
  add(logs, bu - 0.02, bv, -0.11, 1.62, 0.2, 0.34, T, 0.75, yawAlong(0, 1), 0, seatY);
  // back rest: two uprights behind the seat carry a log at shoulder height
  for (const e of [-0.62, 0.62]) {
    const g = ground(bu - 0.24, bv + e);
    const h = seatY + 0.5 - g + 0.1;
    add(boxes, bu - 0.24, bv + e, h / 2 - 0.1, 0.1, h, 0.1, T, 0.7);
  }
  add(logs, bu - 0.24, bv, 0.36, 1.65, 0.17, 0.17, T, 0.9, yawAlong(0, 1), 0, seatY);
  // solid: the seat and its back as one block (u from the back rest to the seat's front, v its length), to the back log's top
  if (clear(bu, bv)) solids.push({ x: X(bu - 0.1), z: p.lz + bv, hw: 0.32, hd: 0.88, yaw: 0, top: seatY + 0.45 });

  // Edge rail: posts and two rails on a shallow arc about the hairpin's centre, so it runs
  // the same distance outside the bend all along it.
  const R = LOOK_BEND + 6.6;
  const ARC = 0.68; // radians either side of straight out
  const POSTS = 9;
  const at = (a) => [R * Math.cos(a) - LOOK_BEND, R * Math.sin(a)]; // (u, v) on the arc
  const pts = [];
  for (let i = 0; i < POSTS; i++) {
    const a = -ARC + (2 * ARC * i) / (POSTS - 1) + (rng() - 0.5) * 0.03;
    const [u, v] = at(a);
    const h = 1.0 + (rng() - 0.5) * 0.12;
    const g = ground(u, v);
    pts.push([u, v, g, clear(u, v)]);
    add(logs, u, v, (h + 0.35) / 2 - 0.35, h + 0.35, 0.15, 0.15, T, 0.7 + rng() * 0.2, 0, UPRIGHT);
    circle(u, v, 0.08, g + h);
  }
  for (let i = 0; i + 1 < pts.length; i++) {
    const [u0, v0, g0_, c0] = pts[i];
    const [u1, v1, g1, c1] = pts[i + 1];
    if (!c0 || !c1) continue;
    const du = u1 - u0;
    const dv = v1 - v0;
    const len = Math.hypot(du, dv);
    const tilt = Math.atan2(g1 - g0_, len);
    for (const [y, dia] of [[0.48, 0.1], [0.88, 0.12]]) {
      add(logs, (u0 + u1) / 2, (v0 + v1) / 2, y, len / Math.cos(tilt) + 0.18, dia, dia, T, 0.8 + rng() * 0.25, yawAlong(du, dv), tilt, (g0_ + g1) / 2);
    }
    // solid: the bay between two posts, a thin wall along the chord to the top rail's top (at its higher end)
    if (clear((u0 + u1) / 2, (v0 + v1) / 2)) solids.push({ x: X((u0 + u1) / 2), z: p.lz + (v0 + v1) / 2, hw: 0.06, hd: len / 2, yaw: Math.atan2(out * du, dv), top: Math.max(g0_, g1) + 0.94 });
  }

  // Signpost: a square post with two boards, faced back toward the trail so arriving riders read it
  const su = 3.0;
  const sv = 3.2;
  const POST_H = 2.35;
  add(boxes, su, sv, (POST_H + 0.4) / 2 - 0.4, 0.16, POST_H + 0.4, 0.16, T, 0.75);
  add(boxes, su, sv, POST_H + 0.05, 0.24, 0.1, 0.24, T, 0.6); // cap
  add(boxes, su - 0.1, sv, POST_H - 0.3, 0.05, 0.3, 1.0, T, 1.05, 0.08);
  add(boxes, su - 0.1, sv - 0.1, POST_H - 0.68, 0.05, 0.26, 0.8, T, 0.95, -0.1);
  circle(su, sv, 0.11, ground(su, sv) + POST_H + 0.1);
  // Cairn: field stones stacked to a point. Cooler than the chimney's tint: a stack of small
  // boxes in brown reads as a pile of wood blocks.
  const cu = 3.6;
  const cv = 4.4;
  const cg = ground(cu, cv);
  let y = -0.08;
  for (let i = 0; i < 7; i++) {
    const w = 0.95 - i * 0.12 + (rng() - 0.5) * 0.06;
    const h = 0.26 - i * 0.012;
    add(boxes, cu + (rng() - 0.5) * 0.1, cv + (rng() - 0.5) * 0.1, y + h / 2, w, h, w * (0.85 + rng() * 0.2), 'stone', 0.7 + rng() * 0.45, rng() * Math.PI, 0, cg);
    y += h * 0.94;
  }
  circle(cu, cv, 0.5, cg + y); // (the bottom stone is about 0.95 m across and turned any way; the stack tapers)

  plan = { p, boxes, logs, solids };
  lookouts.set(p.k, plan);
  if (lookouts.size > 16) lookouts.delete(lookouts.keys().next().value);
  return plan;
}
/** The lookout near (x, z), or null: a mountain's place record whose lookout is within `reach` m. */
function lookoutNear(x, z, reach) {
  const k = Math.round(z / PLACE_PERIOD);
  for (let i = k - 1; i <= k + 1; i++) {
    const p = placeAt(i);
    if (p && p.type === 'mountain' && Math.abs(x - p.lx) < reach && Math.abs(z - p.lz) < reach) return p;
  }
  return null;
}
/** A circle at (x, z) against the lookout furniture: Forest.collide's contract. With y, only what stands above world height y. */
export function lookoutCollide(x, z, radius, out, y = -Infinity) {
  const p = lookoutNear(x, z, 20);
  if (!p) return null;
  let hit = null;
  for (const o of lookoutPlan(p).solids) if (o.top > y) hit = solidHit(o, x, z, radius, out, hit);
  return hit;
}
/** What every board and a tumbling rider runs into at a lookout (main.js's collider list); crash cause 'landmark'. */
export const LOOKOUTS = {
  kind: 'landmark',
  collide: (x, z, radius, out) => lookoutCollide(x, z, radius, out),
  collideAbove: (x, z, radius, y, out) => lookoutCollide(x, z, radius, out, y),
};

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
let WOOD = null;
/** A wood that stands only on this ride: (x, z) => 0..1, at least how dense the forest is there, or null (every ride but the ring world's: ringplan.js ringWood). Whatever has cells laid out from treeDensity must lay them out again (main.js). */
export function setWood(fn) {
  WOOD = fn;
}
/** 0..1 how much of this ride's own wood stands at (x, z). */
export const woodAt = (x, z) => (WOOD === null ? 0 : WOOD(x, z));
/** 0..1 tree density; low values are sunny clearings / meadows. */
function treeDensity(x, z, W) {
  return WOOD === null ? wildDensity(x, z, W) : Math.max(wildDensity(x, z, W), WOOD(x, z));
}
function wildDensity(x, z, W) {
  const open = landmarkOpen(x, z) * pumpOpen(x, z, W) * flowOpen(x, z) * longOpen(x, z) * hillOpen(x, z) * vistaOpen(x, z); // a landmark's yard, a power line's cut, a pump track's clearing, a long steep's gully, a grand hill's open hillside, a vista's valley (vistaplan.js)
  return open > 0 ? placeDensity(x, z) * open : 0;
}
function placeDensity(x, z) {
  const v = nDens(x / 120, z / 120) * 0.8 + nDens(x / 37 + 11, z / 37) * 0.2;
  let dens = 1 - smoothstep(0.42, 0.72, v);
  const p = placeNear(z);
  if (!p) return dens;
  if (p.type === 'meadow' || p.type === 'mushroom') {
    if (Math.abs(z - p.s0) > p.half + 50) return dens;
    // an open field: no trees for `radius` either side of the trail, with a ragged edge
    const edge = p.radius + 14 * nC(x / 23, z / 23 + p.seed);
    dens *= 1 - win(z, p.s0, p.half, 45) * (1 - smoothstep(edge, edge + 22, Math.abs(offTrail(x, z))));
  } else if (p.water !== undefined) {
    const sd = baseWaterAtImpl(x, z);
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
function openness(x, z, W) {
  return (1 - treeDensity(x, z, W)) * (1 - 0.85 * granite(x, z)); // (open granite is not a meadow: grit, not grass)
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
  const gl = greatLakeAt(s); // (a great lake's shore bends are beside the water, the bend back included: none to the bulge's end and 5 m on, whole 20 m further)
  if (gl) a *= smoothstep(5, 25, Math.abs(s - gl.s0) - gl.sides[s < gl.s0 ? 0 : 1].reach);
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
        let u0 = Math.max(wA - Math.max(BERM_RAMP, least), lo);
        let u1 = Math.min(wB + Math.max(BERM_RAMP, least), hi);
        wA = Math.max(wA, u0 + least); // (a short run-up: full height a little later, never a steeper rise)
        wB = Math.min(wB, u1 - least);
        if (flowAt(sAt(peak))) [u0, wA, wB, u1, za, zb] = flowWall(U, peak, least, za, zb); // (a flow section's walls overlap: see flowWall)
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
// The owner's size (2026-12-05, made in the trail editor: "so if I give you this, can you make the pump tracks this
// big?"); until then 7 m turns, 21 m straights, 0.4 m rollers, 1.0 m walls (CIRC_OLD, still the last fallback).
const CIRC_R = 14; // radius of the two berm turns (centre line)
const CIRC_STRAIGHT = 36; // length of each straight
const CIRC_ROLLERS = 3; // rollers on each straight
const CIRC_ROLLER_H = 0.52;
const CIRC_BERM = 1.3; // height of the turns' walls
const CIRC_RAMP = 9; // m over which a turn's wall grows, starting CIRC_LEAD before the turn does (see BERM_RAMP)
const CIRC_LEAD = 3.5;
const CIRC_PAD = 5.5; // the ground is the circuit's own out to this far outside the centre line...
const CIRC_BLEND = 10; // ...and back to the lie of the land over this
const CIRC_CLEAR = 9.5; // m the circuit's centre line keeps from the trail's
export const CIRCUIT_LAP = 2 * CIRC_STRAIGHT + 2 * Math.PI * CIRC_R; // metres round
/** The circuit's shape, read-only (for the trail editor's drawing): the lap is the near straight (t 0 to
 * `straight`), a turn, the far straight, a turn; `rollers` crests per straight; a turn's wall `wallIn` to
 * `wallOut` m outside the centre line, its crest at `crest`. */
export const CIRCUIT_SHAPE = Object.freeze({ radius: CIRC_R, straight: CIRC_STRAIGHT, rollers: CIRC_ROLLERS, rollerH: CIRC_ROLLER_H, berm: CIRC_BERM, pad: CIRC_PAD, blend: CIRC_BLEND, wallIn: -BERM_IN, crest: BERM_W, wallOut: BERM_REACH });
/**
 * A circuit's own dimensions (an editor section may give every circuit others: "Sections", world edits):
 * R the first turn's radius (the one the near straight runs into), taper how much smaller the second
 * turn is (0: a stadium; otherwise an egg, the straights no longer parallel), straight the length of each
 * straight, rollers on each, their height, the turns' wall height. Every reader takes them from the
 * record (c.R, c.R2, c.straight, c.rollers, c.rollerH, c.berm, c.ramp, c.lap), never from the constants.
 */
export const CIRC_DEFAULT = Object.freeze({ R: CIRC_R, taper: 0, straight: CIRC_STRAIGHT, rollers: CIRC_ROLLERS, rollerH: CIRC_ROLLER_H, berm: CIRC_BERM });
/** The loop before the owner's size (2026-12-05): a pump track with no room for any bigger one keeps it. */
const CIRC_OLD = Object.freeze({ R: 7, taper: 0, straight: 21, rollers: 3, rollerH: 0.4, berm: 1.0 });
/**
 * What a pump track gets, in order: the owner's size; where that does not fit, the same shape with shorter straights
 * (down to 12 m), then with the straights back at 36 m and smaller turns, half a metre at a time, each with its
 * straights shortened again; the old loop when nothing bigger fits. Rollers (3 a straight), their height and the
 * walls stay the owner's.
 */
const CIRC_TRIES = (() => {
  const out = [];
  for (let R = CIRC_R; R >= 7; R -= 0.5) for (let st = CIRC_STRAIGHT; st >= 12; st -= 1) out.push(Object.freeze({ ...CIRC_DEFAULT, R, straight: st }));
  out.push(CIRC_OLD);
  return out;
})();
/** Write dims d onto circuit record c (the derived numbers too). The world's own give CIRCUIT_LAP to the bit. */
function circuitDims(c, d) {
  c.R = d.R;
  c.R2 = d.R - (d.taper || 0);
  c.straight = d.straight;
  c.rollers = d.rollers;
  c.rollerH = d.rollerH;
  c.berm = d.berm;
  c.ramp = CIRC_RAMP * Math.max(1, d.berm); // (a taller wall grows no faster than the world's: a wall that grows too fast is a kicker)
  c.egg = c.R2 !== c.R;
  if (!c.egg) {
    c.lap = 2 * c.straight + 2 * Math.PI * c.R;
    c.span1 = c.span2 = Math.PI * c.R;
    c.half = c.straight / 2 + c.R; // how far the lap reaches either way along its axis
    return c;
  }
  // an egg: two circles (R at +hh along the axis, R2 at -hh) and the two straights tangent to both
  const dR = c.R - c.R2;
  const h = Math.sqrt(c.straight * c.straight + dR * dR); // between the turns' centres
  c.hh = h / 2;
  c.sphi = dR / h; // sin of the straights' slant
  c.cphi = Math.sqrt(1 - c.sphi * c.sphi);
  c.phi = Math.asin(c.sphi);
  c.span1 = c.R * (Math.PI + 2 * c.phi); // the bigger turn wraps more than half round
  c.span2 = c.R2 * (Math.PI - 2 * c.phi);
  c.lap = 2 * c.straight + c.span1 + c.span2;
  c.half = c.hh + Math.max(c.R, c.R2);
  return c;
}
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
  if (c.egg) return eggEval(c, a, b);
  const hs = c.straight / 2;
  if (a >= -hs && a <= hs) {
    _ca = Math.abs(b) - c.R;
    _cturn = smoothstep(-CIRC_LEAD, c.ramp - CIRC_LEAD, -Math.min(hs - a, hs + a)); // (the walls begin on the straights' last metres)
    if (b < 0) {
      _cs = a + hs;
      _ct = _cs;
    } else {
      _cs = hs - a;
      _ct = c.straight + Math.PI * c.R + _cs;
    }
    return;
  }
  const end = a > 0 ? 1 : -1;
  const ea = Math.abs(a) - hs;
  _ca = Math.hypot(ea, b) - c.R;
  const arc = c.R * (Math.atan2(end * b, ea) + Math.PI / 2); // from the straight it leaves
  _cs = -1;
  _ct = (end > 0 ? c.straight : 2 * c.straight + Math.PI * c.R) + arc;
  _cturn = smoothstep(-CIRC_LEAD, c.ramp - CIRC_LEAD, arc) * smoothstep(-CIRC_LEAD, c.ramp - CIRC_LEAD, Math.PI * c.R - arc);
}
/** circuitEval on an egg, at (a, b) in its own frame (a along the axis, b across it, - toward the trail). */
function eggEval(c, a, b) {
  // (symmetric about its axis: k is how far along the far side's straight from the second turn's tangent point)
  const pb = Math.abs(b);
  const k = (a + c.hh) * c.cphi + pb * c.sphi;
  const L = c.straight;
  if (k >= 0 && k <= L) {
    _ca = -(a + c.hh) * c.sphi + pb * c.cphi - c.R2;
    _cturn = smoothstep(-CIRC_LEAD, c.ramp - CIRC_LEAD, -Math.min(k, L - k));
    if (b < 0) {
      _cs = k;
      _ct = k;
    } else {
      _cs = L - k;
      _ct = L + c.span1 + _cs;
    }
    return;
  }
  _cs = -1;
  let arc;
  let span;
  if (k > L) {
    _ca = Math.hypot(a - c.hh, b) - c.R;
    arc = c.R * (Math.atan2(b, a - c.hh) + Math.PI / 2 + c.phi);
    span = c.span1;
    _ct = L + arc;
  } else {
    _ca = Math.hypot(a + c.hh, b) - c.R2;
    arc = c.R2 * (Math.atan2(-b, -(a + c.hh)) + Math.PI / 2 - c.phi);
    span = c.span2;
    _ct = 2 * L + c.span1 + arc;
  }
  _cturn = smoothstep(-CIRC_LEAD, c.ramp - CIRC_LEAD, arc) * smoothstep(-CIRC_LEAD, c.ramp - CIRC_LEAD, span - arc);
}
/** The point on the circuit's centre line t metres round the lap: writes out.x, out.z, out.yaw (the way the lap goes). */
export function circuitPoint(c, t, out = {}) {
  t = mod(t, c.lap);
  let a;
  let b;
  let ha; // heading in the circuit's own frame: components along a and b
  let hb;
  if (c.egg) {
    const L = c.straight;
    if (t < L) [a, b, ha, hb] = [-c.hh - c.R2 * c.sphi + t * c.cphi, -c.R2 * c.cphi - t * c.sphi, c.cphi, -c.sphi];
    else if (t < L + c.span1) {
      const f = -Math.PI / 2 - c.phi + (t - L) / c.R;
      [a, b, ha, hb] = [c.hh + c.R * Math.cos(f), c.R * Math.sin(f), -Math.sin(f), Math.cos(f)];
    } else if (t < 2 * L + c.span1) {
      const u = t - L - c.span1;
      [a, b, ha, hb] = [c.hh - c.R * c.sphi - u * c.cphi, c.R * c.cphi - u * c.sphi, -c.cphi, -c.sphi];
    } else {
      const f = Math.PI / 2 + c.phi + (t - 2 * L - c.span1) / c.R2;
      [a, b, ha, hb] = [-c.hh + c.R2 * Math.cos(f), c.R2 * Math.sin(f), -Math.sin(f), Math.cos(f)];
    }
  } else {
    const hs = c.straight / 2;
    const turn = Math.PI * c.R;
    if (t < c.straight) [a, b, ha, hb] = [t - hs, -c.R, 1, 0];
    else if (t < c.straight + turn) {
      const f = (t - c.straight) / c.R - Math.PI / 2;
      [a, b, ha, hb] = [hs + c.R * Math.cos(f), c.R * Math.sin(f), -Math.sin(f), Math.cos(f)];
    } else if (t < 2 * c.straight + turn) [a, b, ha, hb] = [hs - (t - c.straight - turn), c.R, -1, 0];
    else {
      const f = (t - 2 * c.straight - turn) / c.R - Math.PI / 2;
      [a, b, ha, hb] = [-hs - c.R * Math.cos(f), -c.R * Math.sin(f), Math.sin(f), -Math.cos(f)];
    }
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
  for (const d of CIRC_TRIES) {
    const c = siteCircuit(p, d);
    if (c) return (p.circuit = c);
  }
  return null;
}
const CIRC_FWD = [16, 20, 12, 24, 8, 28, 4, 32]; // m along the trail from the spur's junction to the circuit's middle, in the order tried
/** No circuit in any zone: the ground an edited circuit is sited on (the world's own taken out, as circuitOf's is while it sites). */
const W_NONE = Object.freeze({ circuit: () => null });
/**
 * Site a circuit of dims d beside pump zone p by the world's own rules (centre line 12 to 78 m into the zone and
 * CIRC_CLEAR from the trail, off water, cabins and landmarks, its spur meeting the near straight in a trough at
 * about 37 degrees; of either side, three distances off and eight along, the least earth moved), or null.
 * `edit` is a section's ({ side, why: Set }): the world's own circuit taken out of the ground (W_NONE), its side
 * kept, each refusal's reason added to `why`.
 */
function siteCircuit(p, d, edit) {
  const W = edit ? W_NONE : undefined;
  const sJ = pumpS(p, PUMP_SPUR); // the spur leaves the run-in here
  const dx = trailDX(sJ);
  const inv = 1 / Math.sqrt(1 + dx * dx);
  const tx = dx * inv; // along the trail
  const tz = inv;
  const xJ = trailX(sJ);
  const Rm = Math.max(d.R, d.R - (d.taper || 0));
  // every way it could lie (either side, three distances off, four along): the one that needs the least earth moved
  let best = null;
  const pt = {};
  for (const side of edit ? [edit.side] : [p.side, -p.side]) {
    for (const off of [CIRC_CLEAR + Rm, CIRC_CLEAR + Rm + 3, CIRC_CLEAR + Rm + 6]) {
      next: for (const fwd of CIRC_FWD) {
        // The +x side normal of the trail is (inv, -dx * inv). The circuit's own cross axis points
        // away from the trail, so its near straight (b = -R) is lapped the way the trail runs.
        const c = { p, sJ, xJ, zJ: sJ, side, tx, tz, nx: side * inv, nz: -side * dx * inv, x: xJ + tx * fwd + inv * side * off, z: sJ + tz * fwd - dx * inv * side * off };
        circuitDims(c, d);
        // Its ground is level (lapping a tilted oval is no fun: a neutral rider stalled on the uphill
        // straight and one with a little lean flew off the downhill turn), at the height of the tread
        // where the spur leaves it, so the spur is level too; the trail goes on at its own grade and
        // the ground between the two eases. (At the height of the tread abreast of its middle the
        // spur was a ramp of up to 2 m in 5.)
        const level = (c.level = pumpBase(p, sJ));
        let cut = Math.abs(groundHeight(c.x, c.z, undefined, W) - level);
        for (let t = 0; t < c.lap; t += 2) {
          circuitPoint(c, t, pt);
          if (pt.z < p.a + PUMP_CIRCUIT[0] || pt.z > p.a + PUMP_CIRCUIT[1]) {
            if (edit) edit.why.add('the room along the trail (its middle 12 to 78 m into the pump track)');
            continue next;
          }
          if (Math.abs(nearestTrail(pt.x, pt.z, _cnt).d) < CIRC_CLEAR) {
            if (edit) edit.why.add(`the trail (the loop keeps ${CIRC_CLEAR} m from it)`);
            continue next;
          }
          // (and a little way outside the lap, where the walls and the pad's edge are)
          const ox = pt.x + (pt.x - c.x) * 0.4;
          const oz = pt.z + (pt.z - c.z) * 0.4;
          cut = Math.max(cut, Math.abs(groundHeight(pt.x, pt.z, undefined, W) - level), Math.abs(groundHeight(ox, oz, undefined, W) - level));
          if (baseWaterAtImpl(pt.x, pt.z) < CIRC_PAD + 3 || baseWaterAtImpl(ox, oz) < 3 || cabinDistance(pt.x, pt.z) < 14 || landmarkDistance(pt.x, pt.z) < 10) {
            if (edit) edit.why.add('water, a cabin or a landmark');
            continue next;
          }
        }
        let q = null;
        // (the spur: to the trough between two rollers where it meets the straight at the angle the world's
        // own do, about 37 degrees, and never squarer than 50: a rider coming in square overshoots the lap's tread)
        const n = c.rollers;
        for (let i = 1; i < Math.max(2, n); i++) {
          const tJ = n > 1 ? (i * c.straight) / n : 0.3 * c.straight;
          if (c.straight - tJ < CIRC_LEAD + 1.5) continue; // (clear of the turn's wall, which begins on the straight's last metres)
          circuitPoint(c, tJ, pt);
          const fw = (pt.x - xJ) * Math.sin(pt.yaw) + (pt.z - sJ) * Math.cos(pt.yaw); // (along the straight it merges into: an egg's are not the trail's way)
          const sw = Math.abs((pt.x - xJ) * Math.cos(pt.yaw) - (pt.z - sJ) * Math.sin(pt.yaw));
          const ang = Math.atan2(sw, fw);
          if (!q || Math.abs(ang - 0.65) < Math.abs(q.ang - 0.65)) q = { ang, x: pt.x, z: pt.z };
        }
        if (!q || q.ang > 0.87) {
          if (edit) edit.why.add('a spur that would meet the loop too square');
          continue;
        }
        if (best && cut >= best.cut - (side === p.side ? 0 : 0.25)) continue; // (the seeded side unless the other is clearly better)
        c.cut = cut;
        // the spur: from the trail to the near straight, slanting forward so it merges into the lap
        c.qx = q.x;
        c.qz = q.z;
        c.reach = c.half + CIRC_PAD + CIRC_BLEND + 1;
        // where a friend waits while the player is in the circuit: on the trail, just past the spur
        c.wait = pumpS(p, PUMP_SPUR + 6);
        best = c;
      }
    }
  }
  return best;
}
const segDistance = (x, z, x0, z0, x1, z1) => {
  const ux = x1 - x0;
  const uz = z1 - z0;
  const t = clamp(((x - x0) * ux + (z - z0) * uz) / (ux * ux + uz * uz), 0, 1);
  return Math.hypot(x - x0 - ux * t, z - z0 - uz * t);
};
/** What the circuit builds at the point circuitEval last looked at, above its level: rollers and berm walls. */
function circuitBuilt(c) {
  _bq = 0;
  let y = 0;
  if (_cs >= 0) {
    const L = c.straight / c.rollers;
    y = (c.rollerH / 2) * (1 - Math.cos((_cs * 2 * Math.PI) / L)) * (1 - smoothstep(ROLLER_SIDE[0], ROLLER_SIDE[1] + 0.4, Math.abs(_ca)));
  }
  const w = _cturn > 0 ? c.berm * _cturn * bermProfile(_ca) : 0;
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
  const built = circuitBuilt(c);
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
/** Zone p's circuit: the world's own, or a section's edited one (W: "Sections", world edits). */
const circuitFor = (p, W) => (W ? W.circuit(p) : circuitOf(p));
/** 0 where a pump track keeps the ground clear of trees (along its tread, and its circuit), 1 away from it. */
function pumpOpen(x, z, W) {
  const p = pumpNear(z);
  if (!p) return 1;
  const along = 1 - smoothstep(0, 20, z < p.a ? p.a - z : z > p.b ? z - p.b : 0);
  let open = along > 0 ? 1 - along * (1 - smoothstep(7, 18, Math.abs(offTrail(x, z)))) : 1;
  const c = circuitFor(p, W);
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
function trailPumps(s0, s1, out = []) {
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
function pumpCircuitAt(x, z, margin = 3, W) {
  const p = pumpNear(z);
  const c = p && circuitFor(p, W);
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
function dirtDistance(x, z, nt, W) {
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
  const c = p && circuitFor(p, W);
  if (c) {
    const ex = x - c.x;
    const ez = z - c.z;
    if (ex * ex + ez * ez < c.reach * c.reach) {
      circuitEval(c, x, z);
      _bh = 0;
      if (circuitBuilt(c) > 0.03 && _bq > 0 && _bh > 0.03) return 0;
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
/** The stretches of trail parameter the active section's height points lift ([[lo, hi], ...] in order); none with no section. (checkpoints.js: no Start at on a section's hill.) */
export const sectionHeightSpans = () => (SEC === null ? NONE : SEC.heightSpans);
/** The section an editor test ride laid (?section=), or null: never the game's own built-in one (sectionload.js OWNER_HILL), which is part of the trail, so records and trips go on as with none. */
export const editorSection = () => (SEC !== null && SEC.report !== null && !SEC.report.builtin ? SEC.report : null);
const NONE = Object.freeze([]);
/** The active section's own timber (skillplan.js records: a seesaw, a balance beam, a log ride), in order; none with no section, and none while a picker looks at the base world (baseWorld). */
// (and the tutorial's playground's, when its field is laid: land.js "The tutorial field"; a section and the field are never both laid)
export const sectionSkills = () => (SEC !== null ? SEC.skills : FIELD !== null ? FIELD.skills : NONE);
/** The active section's own boulders ({ x, z, r, seed, role, top, s, d }: slowplan.js's record), likewise. */
export const sectionRocks = () => (SEC === null ? NONE : SEC.rocks);
/** True within `margin` m of a section's timber or boulder: the animals and whoever stands by the trail, placed on the base world, keep off. */
export function sectionSolid(x, z, margin = 0) {
  if (SEC === null) return false;
  if (SEC.W !== null && pumpCircuitAt(x, z, 8 + margin, SEC.W)) return true; // (an edited pump circuit, wherever it is: the animals and posts were placed by the world's own)
  if (z <= SEC.a || z >= SEC.b) return false;
  for (const q of SEC.rocks) if (Math.hypot(x - q.x, z - q.z) < q.r + margin) return true;
  for (const q of SEC.trees) if (Math.hypot(x - q.x, z - q.z) < q.r + 0.3 + margin) return true;
  for (const f of SEC.skills) {
    const u = (x - f.x0) * f.ux + (z - f.z0) * f.uz;
    const w = Math.abs((x - f.x0) * f.uz - (z - f.z0) * f.ux);
    if (u > -margin && u < f.L + margin && w < f.plank + margin) return true;
  }
  return false;
}
/**
 * The section's boulder a rider at trail parameter s is coming to or passing, if it stands in or beside the tread
 * (within `ahead` m of parameter): { s, lo, hi } (it and the room a board needs are between lo and hi m across,
 * + toward +x), or null. (buddy.js: a friend rides round it.)
 */
export function sectionRockNear(s, ahead = 12) {
  if (SEC === null || !SEC.rocks.length) return null;
  let best = null;
  for (const q of SEC.rocks) if (q.lane && Math.abs(q.s - s) < ahead && (!best || Math.abs(q.s - s) < Math.abs(best.s - s))) best = q.lane;
  return best;
}
/**
 * The active section's own trees standing in [x0, x1) x [z0, z1) ({ id, s, d, x, z, species, name (the forest's prototype),
 * scale, yaw (radians), r (trunk radius, 0 for a bush), u }), for forest.js to lay in its cells; none with no section.
 */
export function sectionTreesIn(x0, z0, x1, z1) {
  if (SEC === null || !SEC.trees.length || z1 <= SEC.a || z0 >= SEC.b) return NONE;
  return SEC.trees.filter((q) => q.x >= x0 && q.x < x1 && q.z >= z0 && q.z < z1);
}
/** True where a section's curve moves the trail within `margin` m of z: animals and traffic, which are placed on the base world, keep out. */
export const sectionCurved = (z, margin = 0) => SEC !== null && SEC.hasCurve && SEC.inCurve(z, margin);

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
  if (SEC === null) return groundHeight(x, z, out);
  if (z <= SEC.a || z >= SEC.b) return groundHeight(x, z, out, SEC.W);
  const o = out || _sg;
  const xw = SEC.hasCurve ? secWarpX(x, z) : x;
  const h = groundHeight(xw, z, o, SEC.W) + secLift(o, x, xw, z);
  o.h = h;
  return h;
}
const _ss = { h: 0, s: 0, d: 0, t: 0, q: 0, b: 0, r: 0, g: 0, rh: 0, ra: 0, deck: null, under: 0 };
function secSurfaceHeight(x, z, out) {
  if (SEC === null) return surfaceHeight(x, z, out);
  if (z <= SEC.a || z >= SEC.b) return surfaceHeight(x, z, out, SEC.W);
  const o = out || _ss;
  const xw = SEC.hasCurve ? secWarpX(x, z) : x;
  const h0 = surfaceHeight(xw, z, o, SEC.W);
  const lift = secLift(o, x, xw, z);
  const h = h0 + lift;
  // the section's own ruts: grooves in the riding surface, as a rut section's are (never where the trail has its own)
  if (SEC.ruts.length && o.r === 0 && Math.abs(o.d) <= 1.6) {
    const d = secRutNear(o.s);
    if (d) {
      const rh = rutOf(d, o.s, o.d, o);
      o.h = h + rh;
      o.under += lift + rh;
      return h + rh;
    }
  }
  o.h = h;
  o.under += lift;
  // the section's own timber (skillplan.js records), laid over the ground as the trail's own is over the base ground
  if (o.deck === null) {
    const K = SEC.skills;
    for (let i = 0; i < K.length; i++) {
      if (Math.abs(z - K[i].zc) > K[i].L) continue;
      const y = skillDeck(K[i], x, z, h, o);
      if (o.deck !== null) return y;
    }
  }
  return h;
}
/** The section's own ruts whose strip covers trail parameter s, or null. */
function secRutNear(s) {
  for (const d of SEC.ruts) if (s > d.a && s < d.b) return d;
  return null;
}
/** (rutHeight, with a section's own ruts) */
function secRutHeight(x, z, out) {
  if (SEC === null || !SEC.ruts.length || z <= SEC.a || z >= SEC.b) return rutHeight(x, z, out);
  const nt = secNearestTrail(x, z, _snt2);
  const d = Math.abs(nt.d) <= 1.6 ? secRutNear(nt.s) : null;
  if (!d) return rutHeight(x, z, out);
  if (out) out.r = out.g = out.rh = out.ra = 0;
  return rutOf(d, nt.s, nt.d, out);
}
const _snt2 = { s: 0, d: 0 };
/** (rutAhead, likewise: followers slow for them, the HUD warns) */
function secRutAhead(s, ahead = 40) {
  if (SEC !== null) for (const d of SEC.ruts) if (s < d.rutEnd + 1 && d.s - s < ahead) return d;
  return rutAhead(s, ahead);
}
/** The active section's own rut stretches (trailRutSections' records, kind 'ruts'), for world/ruts.js; none with no section. */
export const sectionRuts = () => (SEC === null ? NONE : SEC.ruts);
/** (onDeck, with a section's timber: planks sound as planks, a log does not) */
function secOnDeck(x, z) {
  if (FIELD !== null && FIELD.skills.length) {
    // (the tutorial playground's timber: planks to the wheel's sound, as any skills feature's but a log)
    _fs.deck = null;
    fldSurfaceHeight(x, z, _fs);
    if (_fs.deck !== null && _fs.deck.field) return _fs.deck.kind !== 'log';
  }
  if (SEC !== null && SEC.skills.length && z > SEC.a && z < SEC.b) {
    _ss.deck = null;
    secSurfaceHeight(x, z, _ss);
    if (_ss.deck !== null && _ss.deck.authored) return _ss.deck.kind !== 'log';
  }
  return onDeck(x, z);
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
  if (SEC === null) return treeDensity(x, z);
  return !SEC.hasCurve || z <= SEC.a || z >= SEC.b ? treeDensity(x, z, SEC.W) : treeDensity(secWarpX(x, z), z, SEC.W);
}
function secOpenness(x, z) {
  if (SEC === null) return openness(x, z);
  return !SEC.hasCurve || z <= SEC.a || z >= SEC.b ? openness(x, z, SEC.W) : openness(secWarpX(x, z), z, SEC.W);
}
function secDirtDistance(x, z, nt) {
  if (SEC === null) return sideHas(z) ? Math.min(dirtDistance(x, z, nt), sideDirt(x, z)) : dirtDistance(x, z, nt); // (a side trail's tread is dirt too: sidetrailplan.js)
  if (SEC.berms.length && Math.abs(nt.d) < BERM_REACH && secBermAt(nt.s, nt.d) > 0.03) return 0;
  return Math.min(dirtDistance(x, z, nt, SEC.W), sideDirt(x, z));
}
/** (pumpCircuitAt, with a section's edited circuits) */
function secPumpCircuitAt(x, z, margin = 3) {
  return SEC === null ? pumpCircuitAt(x, z, margin) : pumpCircuitAt(x, z, margin, SEC.W);
}
/** (trailPumps, with a section's edited circuits: an edited zone is a copy { ...p, circuit, edited: true }; the record itself is the world's) */
function secTrailPumps(s0, s1, out = []) {
  if (SEC === null || SEC.W === null) return trailPumps(s0, s1, out);
  const n = out.length;
  trailPumps(s0, s1, out);
  for (let i = n; i < out.length; i++) {
    const p = out[i];
    const c = SEC.W.circuit(p);
    if (c !== p.circuit) out[i] = { ...p, circuit: c, edited: true };
  }
  return out;
}

// World edits ("world" in a section: sections.js WORLD_KINDS; docs/handoff/editor-world-edits.md). The owner: "I
// wanted to edit the pump track circle trail near 1332m but it does not show in the editor", "I want to be able to
// edit everything in the editor", "all pump tracks should update when I change one". An edit is not tied to the zone:
// one entry gives EVERY pump circuit along the trail other dimensions. Each is sited again by the world's own rules
// (siteCircuit, on the ground with the world's own circuit taken out, its side and spur kept); where it does not fit,
// that pump track keeps the world's own. The world's records are never changed (every picker keeps reading them): the
// wrappers hand the edited record (W.circuit) to groundHeight, surfaceHeight, treeDensity, dirtDistance, pumpCircuitAt
// and trailPumps through their last argument, which nested calls (siting a landmark, a cabin, the circuit itself) never
// pass, so no memo of the world's is ever made from edited ground.
/** How far the report and the editor look for pump tracks (z 0 to this: seven of them). */
export const WORLD_EDIT_RANGE = 31200;
const EDIT_SITES = new Map(); // `${dims}|${k}` -> { c, why }: the base world never changes, so a siting is kept across sections (the editor lays one at every drag)
/** A world edit of the pump circuits: dims for circuitDims. `{ circuit(p), why(p) }`. */
function circuitEdit(dims) {
  const key = JSON.stringify(dims);
  const site = (p) => {
    const kk = `${key}|${p.k}`;
    let e = EDIT_SITES.get(kk);
    if (e === undefined) {
      const base = circuitOf(p);
      e = { c: base, why: [] };
      if (base) {
        const edit = { side: base.side, why: new Set() };
        const c = siteCircuit(p, dims, edit);
        if (c) {
          c.edited = true;
          e.c = c;
        } else e.why = edit.why.size ? [...edit.why] : ['no room'];
      }
      EDIT_SITES.set(kk, e);
      if (EDIT_SITES.size > 512) EDIT_SITES.delete(EDIT_SITES.keys().next().value);
    }
    return e;
  };
  return { dims, circuit: (p) => site(p).c, why: (p) => site(p).why };
}
const _wel = { h: 0, s: 0, d: 0, t: 0, q: 0, b: 0, r: 0, g: 0, rh: 0, ra: 0, deck: null, under: 0 };
/** What the active section's world edits change the riding surface by at (x, z) (0 with none): sectioncheck.js holds the trail's own tread to it. */
export function worldEditLift(x, z) {
  if (SEC === null || SEC.W === null) return 0;
  return surfaceHeight(x, z, _wel, SEC.W) - surfaceHeight(x, z, _wel);
}
/** A pumpCircuit entry's params as circuit dims (clamped to the table's ranges; the second turn kept 4 to 14 m). */
function pumpDims(params) {
  const P = WORLD_KINDS.pumpCircuit.params;
  const v = (k) => clampTo(params[k] ?? P[k].def, [P[k].min, P[k].max]);
  const R = v('radius');
  const R2 = clamp(R - v('taper'), 4, 14);
  return { R, taper: R - R2, straight: v('straight'), rollers: Math.round(v('rollers')), rollerH: v('rollerHeight'), berm: v('berm') };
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
/** True where the trail's own rocks and roots are not laid: under a section's timber and on its way in, and at a section's boulder on the tread. */
function secHidden(s) {
  for (const h of SEC.hide) if (s > h[0] && s < h[1]) return true;
  return false;
}
/** (the trail's own rocks and roots where a curve moves the trail are not there: their places are the base line's; nor under a section's timber) */
function secTrailObstacles(s0, s1, out = []) {
  if (SEC === null || s1 <= SEC.a || s0 >= SEC.b) return trailObstacles(s0, s1, out);
  const n = out.length;
  trailObstacles(s0, s1, out);
  let k = n;
  for (let i = n; i < out.length; i++) if (!SEC.inCurve(out[i].s) && !secHidden(out[i].s)) out[k++] = out[i];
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
  if (best > 0 && (SEC.inCurve(_so.ob.s) || secHidden(_so.ob.s))) best = 0;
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
  // timber: the trail's own skills features (skillplan.js SPECS), `s` their middle, standing on the centre line. `as` is the game's kind; L, plank, hw, top and wander
  // are that kind's own (read when asked: skillplan.js and this file are a cycle), so a section's is as long as the trail's, whatever `length` the document has.
  get seesaw() {
    return { as: 'seesaw', gap: SECTION_TIMBER_GAP, ...skillSpec('seesaw') };
  },
  get beam() {
    return { as: 'skinny', gap: SECTION_TIMBER_GAP, ...skillSpec('skinny') };
  },
  get log() {
    return { as: 'log', gap: SECTION_TIMBER_GAP, ...skillSpec('log') };
  },
  ruts: { length: [10, 60], fade: RUT_FADE }, // a rut section's grooves (rutGrooves: wander, cross or fork, by the spot), `s` its middle, `length` m of trail
  boulder: { size: [0.35, 1.2], offset: [0.5, 5], line: 1.1, reach: 1.6 }, // a solid boulder of radius `size`, its middle `offset` m to `side` of the centre line; it must leave a line `line` m wide within `reach` m of the centre line
  // a tree of the forest's own prototypes (trees.js; one of `species`' names, picked by the spot), drawn and collided by forest.js. `trunk`: each
  // prototype's trunk radius at scale 1, rounded up (trees.js works it out from the ez-tree preset at load, which needs three.js: these were read
  // from window.__tf.forest.protos on 2026-12-03; re-read them if trees.js changes a tree); `clear`: no trunk nearer the centre line than this
  // (and never nearer than the forest's own rule for its trees); `cap` trees a section, at the most
  tree: {
    species: { pine: ['pineA', 'pineB', 'pineC'], oak: ['oakA', 'oakB'], ash: ['ashA', 'ashB'], aspen: ['aspenA', 'aspenB', 'aspenC'], bush: ['bushA', 'bushB', 'bushC'] },
    trunk: { pineA: 0.54, pineB: 0.45, pineC: 0.35, oakA: 0.54, oakB: 0.32, ashA: 0.71, ashB: 0.34, aspenA: 0.21, aspenB: 0.14, aspenC: 0.08, bushA: 0, bushB: 0, bushC: 0 },
    size: [0.6, 1.6], offset: [1.5, 30], clear: 1.5, cap: 200,
  },
};
export const SECTION_TIMBER_GAP = 3; // m of trail between the ends of two timber features of a section, at the least (each one's line runs on 1.25 m under the ground)
export const SECTION_TIMBER_STRAY = 0.6; // m the trail may stray from a section's straight timber, from 4 m before it to 4 m after (the trail's own keep within `wander`, 0.17 to 0.28 m, so that whoever follows the centre line stays on: on a section's the rider steers)
const SECTION_SKILL = { seesaw: 'seesaw', beam: 'skinny', log: 'log' };
export const SECTION_UNBUILT = ['sign']; // kinds the editor has that the game does not build yet (dropped, with a reason)
const clampTo = (v, r) => Math.max(r[0], Math.min(r[1], v));

// What a sculpt cannot go with wherever it is: water, a cabin and its yard, a landmark's pad and solids, what stands at a
// great lake. Until 2026-12-03 these were whole stretches of trail (a great lake's 266 m either way, a place's level tread,
// a landmark's reach), and the owner could not shape the ground "more than 100 m past the visible shoreline". Now they are
// looked for where they are: at each 2 m of trail, how far from the centre line the nearest of them stands (out to
// CLEAR_REACH); a sculpt is refused only where the band of ground it moves reaches one. The base world's, so kept for good.
const CLEAR_STEP = 2;
const CLEAR_REACH = 80;
const CLEAR_CURVE = shiftOut(0) + 4; // the band the smallest curve moves (for sectionBlockers' list; setSection asks with its own)
const clearCache = new Map();
function secClear(i) {
  let r = clearCache.get(i);
  if (r) return r;
  r = { c: Infinity, what: '' };
  const s = i * CLEAR_STEP;
  const dx = trailDX(s);
  const inv = 1 / Math.sqrt(1 + dx * dx);
  const p = placeNear(s);
  const solids = p && p.type === 'greatlake' ? baseWorld(() => lakePlan(p)).solids : NONE;
  scan: for (let d = 0; d <= CLEAR_REACH; d += 2) {
    for (let e = d === 0 ? 1 : -1; e <= 1; e += 2) {
      const x = trailX(s) + inv * d * e;
      const z = s - dx * inv * d * e;
      let what = null;
      if (baseWaterAtImpl(x, z) < 3) what = `the water of the ${p && p.water !== undefined ? (p.type === 'greatlake' ? 'great lake' : p.type) : 'place'} at ${Math.round(p ? p.s0 : s)}`;
      else if (cabinDistance(x, z) < 9) what = `the cabin at ${Math.round(p ? p.s0 : s)}`;
      else if (landmarkDistance(x, z) < 8) {
        let lm = null;
        for (const q of trailLandmarks(s - 400, s + 400)) if (!lm || Math.hypot(q.x - x, q.z - z) < Math.hypot(lm.x - x, lm.z - z)) lm = q;
        what = lm ? `the ${lm.type} at ${Math.round(lm.s)}` : 'a landmark';
      } else for (const q of solids) if (Math.hypot(x - q.x, z - q.z) < q.r + 3) what = `what stands at the great lake at ${Math.round(p.s0)}`;
      if (what) {
        r.c = d;
        r.what = what;
        break scan;
      }
    }
  }
  clearCache.set(i, r);
  return r;
}
/**
 * Everything of the base world between lo and hi (trail parameter) that a sculpt cannot go with:
 * [{ what, a, b, curve (true: only a curve minds it), timber (true: on the tread itself), clear (true: found by
 * secClear, within HEIGHT_OUT m of the trail, or within a curve's band if `curve`) }].
 */
function secThings(lo, hi) {
  const T = [];
  const add = (what, a, b, curve = false, timber = false) => {
    if (b > lo && a < hi) T.push({ what, a, b, curve, timber });
  };
  const at = (s) => Math.round(s);
  // (a mountain and a Sidewinder are their zigzag from end to end: never sculpted. The other places only where their water and buildings are: below)
  for (let k = Math.max(0, Math.round(lo / PLACE_PERIOD) - 1); k <= Math.round(hi / PLACE_PERIOD) + 1; k++) {
    const p = placeAt(k);
    if (!p) continue;
    const r = p.type === 'mountain' ? MTN_HALF : p.type === 'sidewinder' ? p.half : 0;
    if (r) add(`the ${p.type} at ${at(p.s0)} (its ground, ${at(p.s0 - r)} to ${at(p.s0 + r)})`, p.s0 - r, p.s0 + r);
  }
  for (const p of trailPumps(lo - 2 * PLACE_PERIOD, hi + 2 * PLACE_PERIOD)) add(`the pump track at ${at(p.a)}`, p.a - 36, p.b + 36);
  for (const f of flowList()) add(`the flow section at ${f.a}`, f.a - 10, f.b + 10);
  for (const h of grandHillZones()) add(`the grand hill at ${at(h.a)}`, h.a - 70, h.b + 20);
  for (const d of trailSteepDrops(lo - PLACE_PERIOD, hi + PLACE_PERIOD)) add(`the steep drop at ${at(d.s)}`, d.s - 56, d.s + 62);
  for (const d of trailLongSteeps(lo - PLACE_PERIOD, hi + PLACE_PERIOD)) add(`the long steep at ${at(d.a)}`, d.a - 20, d.b + 20);
  for (const d of trailRutSections(lo - PLACE_PERIOD, hi + PLACE_PERIOD)) add(`the rut section at ${at(d.a)}`, d.a - 10, d.b + 10);
  for (const br of trailBridges(lo - PLACE_PERIOD, hi + PLACE_PERIOD)) add(`the bridge at ${at(br.sA)}`, br.sA - 32, br.sB + 32);
  for (const z of trailBrush(lo - 900, hi + 900)) add(`the brush run at ${at(z.a0)}`, z.a0 - 30, z.b0 + 30);
  for (const z of trailBoulders(lo - 600, hi + 600)) add(`the boulder garden at ${at(z.a0)}`, z.a0 - 12, z.b0 + 12);
  for (const z of trailSplits(lo - 600, hi + 600)) add(`the trail split at ${at(z.a0)}`, z.a0 - 12, z.b0 + 12);
  for (const f of trailFords(lo - PLACE_PERIOD, hi + PLACE_PERIOD)) add(`the ford at ${at(f.s0)}`, f.s0 - f.half - 40, f.s0 + f.half + 30);
  for (const k of trailSkills(lo - 100, hi + 100)) add(`the ${k.kind} at ${at(k.s)}`, k.s - k.L / 2 - 24, k.s + k.L / 2 + 12, false, true);
  for (const j of trailBermJumps(lo - 200, hi + 200)) add(`the berm jump at ${at(j.lip)}`, Math.min(j.foot, j.back) - 8, Math.max(j.foot, j.back) + 8, false, true);
  const tutorialIn = (s0, s1) => tutorialSigns().filter((g) => g.s >= s0 && g.s < s1); // (a zone may begin before the last of them)
  const signs = [trailSigns, trailSteepSigns, trailLongSigns, trailHillSigns, trailSlowSigns, trailBridgeSigns, trailFlowSigns, pumpSigns, trailheadSigns, sideSigns, tutorialIn];
  for (const t of sideTrailZones()) add(`the side trail at ${at(t.a)} (sidetrailplan.js)`, t.a - 12, t.b + 12);
  for (const list of signs) for (const g of list(lo - 20, hi + 20)) add(`the sign at ${at(g.s)}`, g.s - 6, g.s + 6);
  for (const b of trailBerms(lo - 80, hi + 80)) add(`the trail's own berm at ${at(b.apex)} (its bend would no longer be the one it was built on)`, b.w0, b.w1, true);
  for (const b of trailBends(lo - 120, hi + 120)) add(`the sharp bend at ${at(b.apex)}`, b.s0 - 5, b.s1 + 5, true);
  // water, cabins, landmarks: the stretches where one stands within a height point's band, and (curve) within a curve's
  for (const curve of [false, true]) {
    let run = null;
    for (let i = Math.floor(lo / CLEAR_STEP); i <= Math.ceil(hi / CLEAR_STEP) + 1; i++) {
      const c = i <= Math.ceil(hi / CLEAR_STEP) ? secClear(i) : null;
      const hit = c !== null && (curve ? c.c > HEIGHT_OUT && c.c <= CLEAR_CURVE : c.c <= HEIGHT_OUT);
      if (hit && run && run.name === c.what) {
        run.b = i * CLEAR_STEP + 1;
        run.near = Math.min(run.near, c.c);
      } else {
        if (run) {
          add(`${run.name} (${run.near < 1 ? 'on the trail' : `${run.near} m from the trail`})`, run.a, run.b, curve);
          if (T.length && T[T.length - 1].a === run.a) T[T.length - 1].clear = true;
        }
        run = hit ? { name: c.what, a: i * CLEAR_STEP - 1, b: i * CLEAR_STEP + 1, near: c.c } : null;
      }
    }
  }
  return T;
}
/** Why nothing may be sculpted between lo and hi within `band` m of the trail (`curve`: by a curve), or null. `things` is secThings' list. */
function secBlocked(things, lo, hi, curve, band) {
  for (const t of things) if (!t.clear && (curve || !t.curve) && t.b > lo && t.a < hi) return t.what;
  for (let i = Math.ceil(lo / CLEAR_STEP); i <= Math.floor(hi / CLEAR_STEP); i++) {
    const c = secClear(i);
    if (c.c <= band) return `${c.what} (${c.c < 1 ? 'on the trail' : `${c.c} m from the trail`})`;
  }
  return null;
}
/** Everything between lo and hi (trail parameter) that a section's sculpt or tread feature cannot go with: [{ what, a, b, curve, timber, circle? }] (for the editor to shade). */
export const sectionBlockers = (lo, hi) => secThings(lo, hi);
/** Why no tread feature (rock, root, kicker, drop, berm) may stand at trail parameter s of the base world, or null: where the trail's own may not. */
function secTreadTaken(things, s) {
  for (const t of things) if (t.timber && t.b > s && t.a < s) return t.what;
  const why = secBlocked(things, s - 1, s + 1, false, 3); // (was: wherever ordinary(s) < 1, which is also every place's level tread: only what is really there now)
  if (why) return why;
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
 * `builtin`: the game's own section (sectionload.js OWNER_HILL, laid on every ordinary ride): its report says so, and
 * editorSection() does not count it.
 */
export function setSection(input, { builtin = false } = {}) {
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
  Object.assign(S, { mounds: [], berms: [], obstacles: [], drops: [], kickers: [], skills: [], rocks: [], ruts: [], trees: [], hide: [], P: null, P0: 0, report: null, W: null });
  // edits to the world's own things: not tied to the zone (see "World edits")
  const world = [];
  for (const w of doc.world ?? []) {
    if (w.kind === 'grandHill') {
      // a grand hill is not laid here: its fall is the datum, so setGrandHillEdits lays it before the world is sampled (the
      // game's ?section= load). `live`: this is the hill laid now; otherwise the numbers are its preview (the editor)
      const p = grandHillPreview(w.k, w.params);
      const same = !!p && !Object.keys(hillDiff(w.k, w.params)).length;
      world.push({ id: w.id, kind: w.kind, scope: w.scope, k: w.k, params: w.params, same, live: !!p && p.live, why: p ? null : `there is no grand hill at slot ${w.k}`, stats: p ? p.stats : null, own: p ? p.ownStats : null, problems: p ? p.problems : [] });
      if (p) built.push(w.id);
      continue;
    }
    if (w.kind !== 'pumpCircuit') continue;
    const dims = pumpDims(w.params);
    const same = Object.keys(CIRC_DEFAULT).every((k) => dims[k] === CIRC_DEFAULT[k]);
    if (!same) S.W = circuitEdit(dims);
    const sites = [];
    for (const p of trailPumps(0, WORLD_EDIT_RANGE)) {
      const base = circuitOf(p);
      if (!base) continue;
      const c = S.W ? S.W.circuit(p) : base;
      sites.push({ k: p.k, a: p.a, fits: c !== base || same, why: c !== base || same ? null : S.W.why(p).join('; '), lap: c.lap, cut: c.cut, side: c.side });
    }
    world.push({ id: w.id, kind: w.kind, scope: w.scope, params: w.params, dims, same, sites, fit: sites.filter((q) => q.fits).length, of: sites.length });
    built.push(w.id);
  }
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
    S.drops.sort((p, q) => p.s - q.s); // (in order along the trail, as the section's other lists)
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
          if (baseWaterAtImpl(x, z) < 1.5) why = 'water';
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
    // timber: a seesaw, a balance beam, a log ride (the owner placed two seesaws in a row and wanted to ride them). The trail's
    // own records (skillplan.js skillRecord: one definition for the deck, the walls, the picture and the friends' way round),
    // standing on the SECTION's line and ground: a straight line fitted to the trail's over its length, as trySite's is.
    const _nt = { s: 0, d: 0 };
    for (const f of feats) {
      const kind = SECTION_SKILL[f.kind];
      if (!kind) continue;
      const sp = skillSpec(kind);
      const L = sp.L;
      const sa = secTrailAhead(f.s, -L / 2);
      const sb = secTrailAhead(f.s, L / 2);
      const lo = sa - 8; // (its way in ...
      const hi = sb + 4; // ... and its way out)
      let why = !inside(sa - 2, sb + 2) ? `a spot that reaches within ${SECTION_MARGIN} m of the zone's end (it is ${L} m long)` : secBlocked(things, lo, hi, false, 3);
      if (!why && S.skills.some((g) => sb + SECTION_TIMBER_GAP > g.sa && sa - SECTION_TIMBER_GAP < g.sb)) why = `another timber feature of this section (leave ${SECTION_TIMBER_GAP} m between the end of one and the start of the next)`;
      if (!why && raw.some((r) => r.hi + 6 > lo && r.lo - 6 < hi)) why = 'a kicker or drop of this section';
      for (let q = lo; !why && q <= hi; q += 0.5) {
        if (!treadPlain(q - 2)) why = 'a kicker of the trail\'s own (a board would come at the timber in the air)';
        else if (jumpHold(q) > 0) why = 'a berm jump';
        else if (bermSide(q, 1) > 0 || bermSide(q, -1) > 0 || secBermSide(q, 1) > 0 || secBermSide(q, -1) > 0) why = 'a berm (the tread is banked there: timber stands on level tread)';
      }
      if (!why && trailDrops(lo - 12, hi + 3).length) why = 'a ledge of the trail\'s own';
      let rec = null;
      if (!why) {
        const ax = secTrailX(sa);
        const bx = secTrailX(sb);
        const len = Math.hypot(bx - ax, sb - sa);
        const ux = (bx - ax) / len;
        const uz = (sb - sa) / len;
        const sag = (secTrailX(f.s) - (ax + bx) / 2) * uz - (f.s - (sa + sb) / 2) * ux; // (how far the trail's middle stands from the chord: the line is moved half way, so the trail strays as far either side)
        const cx = (ax + bx) / 2 + (sag / 2) * uz;
        const cz = (sa + sb) / 2 - (sag / 2) * ux;
        rec = skillRecord(kind, `sec:${f.id}`, f.s, cx - (ux * L) / 2, cz - (uz * L) / 2, ux, uz);
        rec.sa = sa;
        rec.sb = sb;
        rec.y0 = secGroundHeight(rec.x0, rec.z0);
        skillPoint(rec, L, 0, _p);
        rec.grade = (secGroundHeight(_p[0], _p[1]) - rec.y0) / L;
        if (Math.abs(rec.grade) > 0.12) why = `a grade of ${Math.round(Math.abs(rec.grade) * 100)}% (timber stands on a grade of 12% at the most)`;
        // the trail keeps to its line (whoever follows the trail must stay on a plank 0.5 to 0.9 m wide) ...
        for (let u = -4; !why && u <= L + 4; u += 0.5) {
          skillPoint(rec, u, 0, _p);
          const d = Math.abs(secNearestTrail(_p[0], _p[1], _nt).d);
          if (u >= rec.u0 && u <= rec.u1) rec.dev = Math.max(rec.dev, d);
          if (d > SECTION_TIMBER_STRAY) why = `a bend: the trail strays ${d.toFixed(2)} m off a straight ${L} m of timber there (${SECTION_TIMBER_STRAY} m at the most)`;
        }
        // ... and the ground under it is near its line: the ends come up out of the ground (no step), no hump buries the deck
        for (let u = rec.u0; !why && u <= rec.u1 + 1e-6; u += 0.25) {
          for (const w of [-sp.hw, 0, sp.hw]) {
            skillPoint(rec, u, w, _p);
            const g = secGroundHeight(_p[0], _p[1]);
            const dev = g - (rec.y0 + rec.grade * u);
            const end = Math.min(u - rec.u0, rec.u1 - u);
            if (dev > 0.2 || dev < -0.35 || (end < 1.5 && Math.abs(dev) > 0.12)) why = `ground that is not even enough (it is ${Math.abs(dev).toFixed(2)} m ${dev > 0 ? 'above' : 'below'} the timber's line ${u.toFixed(1)} m along it)`;
            else if (end < 0.3 && g < skillLineY(rec, u) + 0.02) why = 'ground that falls away at its end (the timber would start with a step)';
          }
          if (!why) {
            skillPoint(rec, u, 0.5, _p);
            const gl = secGroundHeight(_p[0], _p[1]);
            skillPoint(rec, u, -0.5, _p);
            if (Math.abs(gl - secGroundHeight(_p[0], _p[1])) > 0.23) why = 'a tread that slopes across (a board is carried off the timber\'s line)';
          }
        }
      }
      if (why) {
        drop(f, f.kind, `at ${why}`);
        continue;
      }
      S.skills.push(rec);
      S.hide.push([sa - 6, sb + 3]); // (none of the trail's own rocks or roots under it, on its way in or where it lets the wheel down)
      built.push(f.id);
    }
    S.skills.sort((p, q) => p.s - q.s);
    // ruts: a rut section's own grooves in the tread (rutGrooves, rutOf), `length` m of trail about s
    for (const f of feats) {
      if (f.kind !== 'ruts') continue;
      const len = clampTo(f.length ?? 25, SECTION_BUILDS.ruts.length);
      const STEP = 0.5;
      const n0 = 4;
      const n1 = Math.ceil(len / STEP) + 4;
      const T = new Float64Array(n0 + n1 + 1); // trail parameter at (i - n0) * STEP metres of trail from its start (longT)
      T[n0] = secTrailAhead(f.s, -len / 2);
      for (let j = n0 - 1; j >= 0; j--) T[j] = secTrailAhead(T[j + 1], -STEP);
      for (let j = n0 + 1; j <= n0 + n1; j++) T[j] = secTrailAhead(T[j - 1], STEP);
      const lo = T[0];
      const hi = T[n0 + n1];
      let why = !inside(lo, hi) ? `a spot that reaches within ${SECTION_MARGIN} m of the zone's end (it is ${Math.round(len)} m long)` : secBlocked(things, lo, hi, false, 3);
      if (!why && S.ruts.some((d) => hi > d.a - 2 && lo < d.b + 2)) why = 'other ruts of this section';
      if (!why && S.skills.some((g) => hi > g.sa - 8 && lo < g.sb + 6)) why = 'a timber feature of this section, or its way on or off';
      if (!why && raw.some((r) => r.hi + 6 > lo && r.lo - 6 < hi)) why = 'a kicker or drop of this section';
      for (let q = lo; !why && q <= hi; q += 0.5) {
        if (!treadPlain(q - 2)) why = 'a kicker of the trail\'s own';
        else if (jumpHold(q) > 0) why = 'a berm jump';
        else if (bermSide(q, 1) > 0 || bermSide(q, -1) > 0 || secBermSide(q, 1) > 0 || secBermSide(q, -1) > 0) why = 'a berm (ruts lie on level tread)';
      }
      if (!why && trailDrops(lo - 3, hi + 3).length) why = 'a ledge of the trail\'s own';
      if (why) {
        drop(f, 'ruts', `at ${why}`);
        continue;
      }
      const end = T[n0 + Math.round(len / STEP)];
      const { pattern, ruts } = rutGrooves(makeRng(hash2i(Math.round(f.s * 8), Math.round(len * 16) + 5519, SEED)), len);
      S.ruts.push({ kind: 'ruts', k: -1 - S.ruts.length, s: T[n0], end, rutEnd: end, len, pattern, x: secTrailX(T[n0]), z: T[n0], ruts, a: lo, b: hi, S: T, n0, STEP, authored: f.id });
      S.hide.push([lo - 1, hi + 1]); // (the ruts are the feature: none of the trail's own rocks or roots in them)
      built.push(f.id);
    }
    S.ruts.sort((p, q) => p.s - q.s); // (in order along the trail, whatever the document's order: rutAhead takes the first ahead)
    // boulders: slowplan.js's record (a circle, solid for boards and bodies; groundcover.js draws it), beside the tread or in it
    for (const f of feats) {
      if (f.kind !== 'boulder') continue;
      const B = SECTION_BUILDS.boulder;
      const r = clampTo(f.size ?? 0.7, B.size);
      const d = (f.side === 'right' ? -1 : 1) * clampTo(Math.abs(f.offset ?? 3.2), B.offset);
      trailPoint(f.s, d, _p);
      const onTread = Math.abs(d) - r < B.reach;
      let why = !inside(f.s - r - 1, f.s + r + 1) ? `a spot within ${SECTION_MARGIN} m of the zone's end` : secBlocked(things, f.s - r - 1, f.s + r + 1, false, Math.abs(d) + r + 2);
      if (!why && onTread) {
        const free = Math.max(B.reach - (Math.abs(d) + r), Math.abs(d) - r + B.reach); // the room left on its own side, and on the other
        if (free < B.line) why = `the middle of the tread: it leaves a line ${Math.max(0, free).toFixed(1)} m wide past it (a board needs ${B.line} m): a smaller boulder, or further out`;
        else if (S.skills.some((g) => f.s + r > g.sa - 8 && f.s - r < g.sb + 6)) why = 'a timber feature of this section, or its way on or off';
        else if (raw.some((q) => q.hi + 6 > f.s - r && q.lo - 3 < f.s + r)) why = 'the ramp, lip or landing of a kicker or drop of this section';
        else if (S.rocks.some((q) => q.lane && Math.abs(q.s - f.s) < 6)) why = 'another boulder of this section in the tread (6 m between them, so there is a way round each)';
        else if (jumpHold(f.s) > 0) why = 'a berm jump';
        else if (S.ruts.some((g) => f.s + r > g.a && f.s - r < g.b)) why = 'ruts of this section';
      }
      if (!why && S.rocks.some((q) => Math.hypot(q.x - _p[0], q.z - _p[1]) < q.r + r + 0.3)) why = 'another boulder of this section';
      if (!why && signDistance(_p[0], _p[1]) < r + 1) why = 'a sign post';
      if (why) {
        drop(f, 'boulder', `at ${why}`);
        continue;
      }
      const seed = hash2i(Math.round(f.s * 8), Math.round(d * 64) + 977, SEED) / 4294967296;
      const q = { x: _p[0], z: _p[1], r, seed, role: 'garden', s: f.s, d, authored: f.id, lane: null, top: 0 };
      q.top = secGroundHeight(q.x, q.z) + boulderTall(q); // (its crown, on the section's ground: slowplan.js boulderTop reads this)
      if (onTread) {
        q.lane = { s: f.s, lo: d - r - 0.55, hi: d + r + 0.55 };
        S.hide.push([f.s - r - 1.5, f.s + r + 1.5]);
      }
      S.rocks.push(q);
      built.push(f.id);
    }
    // trees: the forest's own (forest.js lays them in its cells and draws them, solid like its trunks); off the tread
    const _nt3 = { s: 0, d: 0 };
    for (const f of feats) {
      if (f.kind !== 'tree') continue;
      const T = SECTION_BUILDS.tree;
      const species = T.species[f.species] ? f.species : 'pine';
      const bush = species === 'bush';
      const scale = clampTo(f.size ?? 1, T.size);
      const off = clampTo(Math.abs(f.offset ?? 4), T.offset);
      const d = (f.side === 'right' ? -1 : 1) * off;
      trailPoint(f.s, d, _p);
      const u = hash2i(Math.round(f.s * 8), Math.round(d * 64) + 6271, SEED) / 4294967296;
      const names = T.species[species];
      const name = names[Math.floor(u * names.length) % names.length];
      const r = T.trunk[name] * scale; // (a bush's is 0: soft, as the forest's are)
      const clear = Math.max(T.clear, TRAIL_HALF_WIDTH + (bush ? 0.5 : 0.55 + r * 1.6)); // (the forest's own rule for how near the tread a trunk stands)
      const near = Math.abs(secNearestTrail(_p[0], _p[1], _nt3).d);
      let why = S.trees.length >= T.cap ? `the most trees a section holds (${T.cap}: each is drawn and collided like the forest's own)` : null;
      if (!why && (!inside(f.s - 3, f.s + 3) || _p[1] < a + SECTION_MARGIN || _p[1] > b - SECTION_MARGIN)) why = `a spot within ${SECTION_MARGIN} m of the zone's end`;
      if (!why && (off < clear || near < clear)) why = `the tread: this ${bush ? 'bush' : `${name} trunk`} (size ${scale.toFixed(2)}) must stand at least ${clear.toFixed(1)} m from the centre line (it is ${Math.min(off, near).toFixed(1)} m)`;
      if (!why && secDirtDistance(_p[0], _p[1], _nt3) < clear) why = 'a berm (its wall is ridden: the forest keeps its trunks off it too)'; // (forest.js's own rule: dirtDistance, 0 on any berm)
      if (!why && baseWaterAtImpl(_p[0], _p[1]) < 2.5) why = 'water';
      if (!why && cabinDistance(_p[0], _p[1]) < 8) why = 'a cabin';
      if (!why && landmarkDistance(_p[0], _p[1]) < 1.5) why = 'a landmark';
      if (!why && signDistance(_p[0], _p[1]) < 2.4) why = 'a sign post';
      if (!why && (pumpCircuitAt(_p[0], _p[1], 4) || pumpCircuitAt(_p[0], _p[1], 4, S.W))) why = 'a pump track\'s circuit';
      if (!why && skillDistance(_p[0], _p[1]) < 2) why = 'a skills feature, or the lane on or off it';
      if (!why && rockDistance(_p[0], _p[1]) < 2) why = 'a boulder';
      if (!why && S.trees.some((q) => Math.hypot(q.x - _p[0], q.z - _p[1]) < q.r + r + 0.6)) why = 'another tree of this section (their trunks would meet)';
      if (why) {
        drop(f, 'tree', `at ${why}`);
        continue;
      }
      S.trees.push({ id: f.id, s: f.s, d, x: _p[0], z: _p[1], species, name, scale, yaw: (((f.yaw ?? 0) % 360) * Math.PI) / 180, r, u });
      built.push(f.id);
    }
    // rocks and roots: the trail's own (makeObstacle), where the trail's own may lie
    for (const f of feats) {
      if (f.kind !== 'rock' && f.kind !== 'root') continue;
      let why = !inside(f.s - 1, f.s + 1) ? `a spot within ${SECTION_MARGIN} m of the zone's end` : secTreadTaken(things, f.s);
      if (!why && S.skills.some((g) => f.s > g.sa - 6 && f.s < g.sb + 3)) why = 'a timber feature of this section, or its way on or off';
      if (!why && S.rocks.some((q) => q.lane && Math.abs(q.s - f.s) < q.r + 1.5)) why = 'a boulder of this section';
      if (!why && S.ruts.some((g) => f.s > g.a - 1 && f.s < g.b + 1)) why = 'ruts of this section';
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
  S.report = { doc, name: doc.name, author: doc.author, zone: { a, b }, applied: { curve: S.curve.length, height: S.height.length, terrain: S.mounds.length, features: built.length - world.length, ...(world.length ? { world: world.length } : {}) }, built, dropped, world, ...(builtin ? { builtin: true } : {}) };
  return S.report;
}

// --- The tutorial field ------------------------------------------------------------------------
// The owner: "Could take place in an empty area with just a few rocks to bonk?"; then "The tutorial was suppose
// to take place in a big empty area with just a few rocks to learn to bonk.  No trail.  A whole new area just for
// the tutorial". A field of its own, laid only for ?tutorial=1 (tutorial.js tutorialField, main.js), far off to the
// side of the trail, where nothing of the trail's reaches: a level floor out to `flat` m from its middle, the land
// rising round it as a basin (the floor is the lowest of the land within `out`, less FIELD_SINK, and eases into the
// land's own between `flat` and `out`), no trees inside `trees[0]` (the forest whole again by `trees[1]`), and the
// lesson's rocks: the trail's own kind (makeObstacle's dome, SECTION_BUILDS.rock), in obstacleAt and trailObstacles
// (their `s` is their z, the trail parameter's own meaning). The names below wrap the section's (and so the base
// world's): with no field each is the section's own, byte for byte, and outside `out` it is too. Nothing above this
// line reads FIELD, so no picker or place moves for it (but for a few lookups that add the playground's things where the
// field is laid: sectionSkills, signDistance, signCollide, signPanelCollide, secOnDeck; none moves a pick). docs/features/tutorial.md.
let FIELD = null;
const FIELD_SINK = 1; // m the floor lies under the lowest of the land round it
const FIELD_GRID = 10; // m: the spacing that lowest is looked for at
const FIELD_FIRM = 0.05; // the floor is firm (tread-like to the wheel) until the rim has risen this far into the land's own
/** The tutorial field laid now ({ x, z, h (its floor), flat, out, trees, rocks }), or null. */
export const tutorialField = () => FIELD;
/**
 * Lay the tutorial field (`def`: { x, z, flat, out, trees: [bare, whole], rocks: [{ id, x, z, size } or { id, kind: 'root', x, z, yaw }] }), or take it up (null).
 * Returns the laid record. Laid before anything samples the world (main.js at boot), as a section is.
 */
export function setTutorialField(def) {
  FIELD = null;
  if (!def) return null;
  const { x, z, flat, out } = def;
  let lo = Infinity;
  for (let dz = -out; dz <= out; dz += FIELD_GRID) for (let dx = -out; dx <= out; dx += FIELD_GRID) if (dx * dx + dz * dz <= out * out) lo = Math.min(lo, secGroundHeight(x + dx, z + dz));
  const R = SECTION_BUILDS.rock;
  const play = def.play || null;
  const rocks = [...(def.rocks || []), ...(play ? play.rocks.map((r) => ({ ...r, play: true })) : [])].map((r, i) => {
    if (r.kind === 'root') {
      // a root mat (the trail's "log": SECTION_BUILDS.root, makeObstacle's middle one) right across the lesson's line, `yaw` its way
      const RT = SECTION_BUILDS.root;
      const yaw = r.yaw ?? 0;
      return { k: -1001 - i, type: 'root', s: r.z, x: r.x, z: r.z, yaw, sin: Math.sin(yaw), cos: Math.cos(yaw), h: RT.h, a: RT.a, b: RT.b, variant: 0.5, authored: r.id || 'field-root' + (i + 1), field: true, ...(r.play ? { play: true } : {}), ...(r.mid ? { mid: true } : {}) };
    }
    const t = (clampTo(r.size ?? 0.4, R.size) - R.size[0]) / (R.size[1] - R.size[0]);
    const variant = hash2i(Math.round(r.x * 8), Math.round(r.z * 8) + 4409, SEED) / 4294967296;
    const yaw = variant * Math.PI;
    const half = R.half[0] + t * (R.half[1] - R.half[0]);
    return { k: -1001 - i, type: 'rock', s: r.z, x: r.x, z: r.z, yaw, sin: Math.sin(yaw), cos: Math.cos(yaw), h: R.h[0] + t * (R.h[1] - R.h[0]), a: half, b: half, variant, authored: r.id || 'field-rock' + (i + 1), field: true, ...(r.play ? { play: true } : {}), ...(r.mid ? { mid: true } : {}) };
  });
  rocks.sort((p, q) => p.s - q.s);
  const h = lo - FIELD_SINK;
  // the playground (tutorial.js playgroundDef): its skills timber laid on the level floor (skillplan.js records, as an editor
  // section's: drawn by skills.js through sectionSkills, ridden through fldSurfaceHeight), its signs (the lesson's faces), its
  // slalom poles (a look only, as the markers), and its loop (paint only: fldGroundHeight's `t`, the dirt; the ground never changes)
  const skills = (play ? play.skills : []).map((q) => {
    const L = skillSpec(q.kind).L;
    const rec = skillRecord(q.kind, 'tut:' + q.id, q.z0 + (q.uz * L) / 2, q.x0, q.z0, q.ux, q.uz);
    rec.y0 = h;
    rec.grade = 0;
    rec.field = true;
    return rec;
  });
  FIELD = {
    x, z, h, flat, out, trees: def.trees || [flat, out], rocks, markers: (def.markers || []).map((p) => ({ x: p.x, z: p.z })), // (markers: posts to see the rocks by, a look only: no collider)
    skills, signs: play ? play.signs.map((g) => ({ ...g })) : [], poles: play ? play.poles.map((p) => ({ ...p })) : [],
    loop: play ? { x: play.x, z: play.z, half: play.half, R: play.R, w: play.HALF_W } : null,
  };
  return FIELD;
}
/** 0 on the field's level floor, rising to 1 where the land is its own again (`out`). */
function fieldW(x, z) {
  const dx = x - FIELD.x;
  const dz = z - FIELD.z;
  if (dx > FIELD.out || dx < -FIELD.out || dz > FIELD.out || dz < -FIELD.out) return 1;
  return smoothstep(FIELD.flat, FIELD.out, Math.sqrt(dx * dx + dz * dz));
}
/**
 * What may grow at (x, z) in the field (groundcover.js): 0 outside it (all as ever), 1 on it (grass and flowers kept
 * short, no stone, stump, log, branch, fern or clump to trip on), 2 within `clear` m of a lesson rock (bare ground: the rock shows).
 */
export function tutorialFieldCover(x, z, clear = 6) {
  if (FIELD === null) return 0;
  const dx = x - FIELD.x;
  const dz = z - FIELD.z;
  if (dx * dx + dz * dz >= FIELD.trees[1] * FIELD.trees[1]) return 0;
  for (const o of FIELD.rocks) if (Math.hypot(x - o.x, z - o.z) < clear) return 2;
  // (the playground: its dirt ring and everything inside it bare, no grass, flowers or ferns; the owner: "in the middle make it
  // the darker dirt or green grass with no flowers or grass objects, just totally flat")
  if (FIELD.loop !== null && loopOff(x, z) < FIELD.loop.w + 0.6) return 2;
  return 1;
}
/** m off the playground loop's centre line (+ outside), or Infinity with none (tutorial.js playgroundPlace's d). */
function loopOff(x, z) {
  const q = FIELD.loop;
  if (q === null) return Infinity;
  const qz = Math.max(q.z - q.half, Math.min(q.z + q.half, z));
  return Math.hypot(x - q.x, z - qz) - q.R;
}
const _fg = { h: 0, d: 0, t: 0, s: 0, q: 0, b: 0 };
function fldGroundHeight(x, z, out) {
  const w = FIELD === null ? 1 : fieldW(x, z);
  if (w === 1) {
    // a side trail's bench (sidetrailplan.js): cut into what the game sees, never into the base world the pickers read
    // (outside the tutorial's field too: the world there is the same with it laid)
    if (!sideHas(z)) return secGroundHeight(x, z, out);
    const o = out || _fg;
    return sideGround(x, z, secGroundHeight(x, z, o), o);
  }
  const o = out || _fg;
  const h = FIELD.h + (secGroundHeight(x, z, o) - FIELD.h) * w;
  o.h = h;
  // the playground's loop: a ring of dirt to the terrain (how far from the tread, scaled so its edge reads as the trail's: a
  // paint only; the owner: "I wanted the trail around in a circle like you had it"). Its middle is the floor's own ground.
  if (out && FIELD.loop !== null) {
    const t = (Math.abs(loopOff(x, z)) * TRAIL_HALF_WIDTH) / FIELD.loop.w;
    if (t < o.t) o.t = t;
  }
  return h;
}
const _fs = { h: 0, s: 0, d: 0, t: 0, q: 0, b: 0, r: 0, g: 0, rh: 0, ra: 0, deck: null, under: 0 };
function fldSurfaceHeight(x, z, out) {
  const w = FIELD === null ? 1 : fieldW(x, z);
  if (w === 1) {
    if (!sideHas(z)) return secSurfaceHeight(x, z, out);
    const o = out || _fs;
    const h0 = secSurfaceHeight(x, z, o);
    if (o.deck !== null) return h0; // (timber on the main tread: never a side trail's)
    return (o.under = sideGround(x, z, h0, o));
  }
  const o = out || _fs;
  const h = FIELD.h + (secSurfaceHeight(x, z, o) - FIELD.h) * w;
  o.h = o.under = h;
  // the floor rides as firm as the tread (physics.js onTrail reads t): on duff and grass (ROLL_OFF) a full lean
  // tops out at 22 mph, under the buzz, and the pushback step could not be done. The rim is the land's own.
  if (w < FIELD_FIRM) o.t = (1.5 * w) / FIELD_FIRM;
  // the playground's timber (skillplan.js records), laid over the floor as an editor section's is (secSurfaceHeight)
  if (o.deck === null) {
    const K = FIELD.skills;
    for (let i = 0; i < K.length; i++) {
      if (Math.abs(z - K[i].zc) > K[i].L || Math.abs(x - K[i].xc) > K[i].L) continue;
      const y = skillDeck(K[i], x, z, h, o);
      if (o.deck !== null) return y;
    }
  }
  return h;
}
/** (the forest's density, nothing on the field) */
function fieldTrees(x, z) {
  const dx = x - FIELD.x;
  const dz = z - FIELD.z;
  const [a, b] = FIELD.trees;
  if (dx > b || dx < -b || dz > b || dz < -b) return 1;
  return smoothstep(a, b, Math.sqrt(dx * dx + dz * dz));
}
function fldTreeDensity(x, z) {
  if (FIELD === null) return secTreeDensity(x, z);
  const k = fieldTrees(x, z);
  return k === 1 ? secTreeDensity(x, z) : k === 0 ? 0 : secTreeDensity(x, z) * k;
}
function fldOpenness(x, z) {
  if (FIELD === null || fieldTrees(x, z) === 1) return secOpenness(x, z);
  return (1 - fldTreeDensity(x, z)) * (1 - 0.85 * granite(x, z)); // (openness's own rule, on the field's density)
}
function fldObstacleAt(x, z, out) {
  let best = sideObstacleAt(x, z, secObstacleAt(x, z, out), out); // (and a side trail's rocks and roots: sidetrailplan.js)
  if (FIELD === null) return best;
  for (const o of FIELD.rocks) {
    if (o.z < z - 1.5 || o.z > z + 1.5) continue;
    const ex = x - o.x;
    const ez = z - o.z;
    const u = (ex * o.sin + ez * o.cos) / o.a;
    const w = (ex * o.cos - ez * o.sin) / o.b;
    if (u <= -1 || u >= 1 || w <= -1 || w >= 1) continue;
    const y = o.h * (1 - u * u) * (o.type === 'root' ? 1 - w * w * w * w : 1 - w * w); // (makeObstacle's dome, or its root mat)
    if (y > best) {
      best = y;
      if (out) out.ob = o;
    }
  }
  return best;
}
function fldTrailObstacles(s0, s1, out = []) {
  const n0 = out.length;
  secTrailObstacles(s0, s1, out);
  if (FIELD === null) return out;
  const n = out.length;
  for (const o of FIELD.rocks) if (o.s >= s0 && o.s < s1) out.push(o);
  if (out.length > n) {
    const tail = out.splice(n0).sort((p, q) => p.s - q.s);
    for (const o of tail) out.push(o);
  }
  return out;
}

export {
  secTrailX as trailX, secTrailDX as trailDX, secTrailAhead as trailAhead, secTrailLength as trailLength, secTrailCurvature as trailCurvature, secTrailHeading as trailHeading,
  secWanderOnly as wanderOnly, secNearestTrail as nearestTrail, fldGroundHeight as groundHeight, fldSurfaceHeight as surfaceHeight, secTrailHeight as trailHeight,
  fldTreeDensity as treeDensity, fldOpenness as openness, secDirtDistance as dirtDistance, secPumpCircuitAt as pumpCircuitAt, secTrailPumps as trailPumps, secBermSideAll as bermSide, secBermStrength as bermStrength, secTrailBerms as trailBerms,
  fldTrailObstacles as trailObstacles, fldObstacleAt as obstacleAt, secTrailDrops as trailDrops, secTreadPlain as treadPlain, secOnDeck as onDeck, secRutHeight as rutHeight, secRutAhead as rutAhead,
  // the base world's own, for the pickers (see above): whatever picks where things stand reads these
  trailX as baseTrailX, trailDX as baseTrailDX, trailAhead as baseTrailAhead, trailLength as baseTrailLength, trailCurvature as baseTrailCurvature, trailHeading as baseTrailHeading,
  wanderOnly as baseWanderOnly, nearestTrail as baseNearestTrail, groundHeight as baseGroundHeight, surfaceHeight as baseSurfaceHeight, trailHeight as baseTrailHeight,
  treeDensity as baseTreeDensity, openness as baseOpenness, dirtDistance as baseDirtDistance, bermSide as baseBermSide, bermStrength as baseBermStrength, trailBerms as baseTrailBerms,
  trailObstacles as baseTrailObstacles, obstacleAt as baseObstacleAt, trailDrops as baseTrailDrops, treadPlain as baseTreadPlain, pickTrailObstacles, pickTrailDrops, pickTreadPlain, pumpCircuitAt as basePumpCircuitAt, trailPumps as baseTrailPumps,
  // the numbers an authored feature is built with (the editor's validator reads them here)
  BERM_RAMP_MIN, BERM_RATE, DROP_HEIGHT, DROP_CLIMB, DROP_LIP, KICKER_LENGTH, KICKER_HEIGHT, TRAIL_BLEND,
};
