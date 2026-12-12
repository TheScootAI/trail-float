// Trail skills features: the odd mountain-bike-park obstacle standing right in the trail.
//
// The owner: "Should add the occasional mountain bike obstacle near the side of the trail.
// Seesaw, balance beam, etc. they are fun on onewheels too." Then: "Put the mountain bike skill
// things right in the middle of the path actually because they are hard to see."
//
// Five kinds, all timber, each standing ON the centre line of a straight stretch of trail and
// running along it: whoever rides the middle of the tread rolls up a ramp, along it and off the
// far end; whoever would rather not rides round it on the tread beside it (the friends do).
//   seesaw  a plank on a pivot: up the low end, it tips as the wheel crosses the middle
//   skinny  a balance beam, 0.6 m wide and half a metre up, a ramp at each end
//   drop    a ladder ramp up to a level deck that simply ends: 0.7 m of air to the tread
//   log     a log ride: narrower and lower than the skinny, and round
//   wave    a wooden roller coaster: two humps of boardwalk, pumped like dirt rollers
// (Not built: a wall ride. The board rides a height field and the physics counts no bank steeper
// than BANK_MAX, 35 degrees; a wall ride is 60 and more. Nor a gap: at low speed it is a pit.)
//
// How it fits the world:
//   * This file is the whole of it for everything but the picture (world/skills.js draws): where
//     they stand, their shape, what the wheel rides on. No three.js, no DOM: the tests ride it.
//   * A feature is laid over the ground the way a bridge deck is: land.js surfaceHeight() asks
//     skillSurface() everywhere. groundHeight(), the trail profile, treeDensity() and every other
//     record are NOT touched, so nothing that was there before has moved, and the picker may
//     sample the ground as it likes.
//   * The deck is max(ground, line): the line is a straight baseline between the ground at the
//     two ends plus the feature's profile, and it runs on EXT beyond each end, down under the
//     ground. So along the feature the surface never steps (the ramp comes up out of the ground
//     wherever the ground happens to be); across it the edge is a real edge: ride off the side and the
//     wheel drops to the ground, ride into the side and it is a wall (physics.js STEP_MAX).
//   * It is straight and the trail is not quite: a site is only taken where the centre line keeps
//     within the kind's `wander` of the timber's line, so a rider following the trail (the
//     autopilot, the menu backdrop) stays on even the narrow ones. No rock, root, kicker or ledge
//     of the tread's own under it or on its way in.
//   * The seesaw needs no state. The plank's slope is a function of where the wheel is along it:
//     +SEESAW_T (near end down) before the pivot, turning over within SEESAW_TURN of it, -SEESAW_T
//     beyond. What the wheel rides is therefore one fixed curve (up to the pivot, over, down), and
//     the picture tilts the plank by the same function of the player's position, so the plank is
//     always under the wheel. It works from either end and riding switch, and stopping on the
//     pivot balances it level.
//
// Sign conventions: a feature's frame is u along it (the way the trail runs, +z-ish) and w
// across, + toward the rider's left (board +X in physics.js): (x, z) = start + u * (ux, uz) +
// w * (uz, -ux). `side` is the side of the trail its sign stands on (+1: the +x side, the rider's left).

// (the base* names: a picker reads the world with no editor section laid over it, land.js "Sections")
import {
  baseGroundHeight as groundHeight, baseNearestTrail as nearestTrail, baseTrailX as trailX, baseTrailDX as trailDX, baseTrailAhead as trailAhead, baseTrailCurvature as trailCurvature, pickPlaceAt as placeAt, inMushroomField, PLACE_PERIOD, baseWaterAt as waterAt, cabinDistance, landmarkDistance,
  grandHillZones, trailHillSigns, pickSteepDrops as trailSteepDrops, pickSteepSigns as trailSteepSigns, pickLongSteeps as trailLongSteeps, pickLongSigns as trailLongSigns, pickRutSections as trailRutSections, trailLandmarks, baseTrailPumps as trailPumps, pumpSigns, basePumpCircuitAt as pumpCircuitAt, baseBermStrength as bermStrength, trailSigns, signDistance, pickTrailDrops as trailDrops, trailBridges, pickTrailObstacles as trailObstacles, pickTreadPlain as treadPlain, flowZones,
  SIGN_OFFSET, SIGN_POST_RADIUS as POST_RADIUS, signPanelHit, // (the signs' one geometry; read at call time only)
  sectionSkills, // (an editor section's own timber, land.js "Sections": never read by a picker, see the end of this file)
} from './land.js';
import { postsBetween } from './passersby.js'; // (the rangers and the hikers who stand by the trail: read at call time only, as land.js is)
import { faunaBetween } from './fauna.js'; // (the animals, likewise)
import { trailBrush, pickBrush } from './brushplan.js'; // (the brush runs: they read nothing of this file)
import { trailBoulders, trailSplits, pickBoulders, pickSplits, trailFords, splitZone, splitLanePoint, SKILLS_PICK, SPLIT_TAPER, PATH_SWERVE_HALF } from './slowplan.js'; // (the boulder gardens, splits and fords: likewise)
import { trailBermJumps, pickBermJumps, jumpDirtDistance } from './bermjumps.js'; // (the berm jumps: likewise)
import { hash2i, makeRng } from '../util.js';

const SEED = 77123;
export const SKILL_START = 300; // no feature before this (the tutorial stretch)
export const SKILL_SPACING = 330; // m of trail parameter between one and the next, at the least
export const SKILL_KINDS = ['seesaw', 'skinny', 'drop', 'log', 'wave']; // in the order they come round
export const SKILL_SIGN_LEAD = 15; // m of trail from the sign to the start of the feature
const EXT = 1.25; // m beyond each end that a feature's line runs on, down under the ground
const STEP = 0.05; // spacing of a profile table
const LANE = [7, 8]; // m before and after a feature kept clear of plants: the way in and the way out
const LANE_HALF = 1.5; // ...this far either side of its centre line (plus its own half width)

// The seesaw's plank is SEESAW_L long (the owner: "See saws need to be a couple feet longer": 6 m
// became 6.6). The picker still sites it by its old 6 m footprint (SPECS.seesaw.L, with the old
// profile): every pick, and so every feature after it, the kinds included, is where it was. Once a
// site is taken the record is lengthened (lengthen()) on the same line and baseline, 0.3 m at each end
// where that keeps the picker's own rules. The ends keep their heights: the near end on the ground, the far one
// 2 x 0.45 m up, so the slope is a little gentler.
export const SEESAW_L = 6.6;
export const SEESAW_T = 0.45 / (SEESAW_L / 2); // the plank's slope when an end is down (0.136: 7.8 degrees)
export const SEESAW_TURN = 0.9; // m either side of the pivot within which it turns over
const PICK_T = 0.15; // ... and as the picker sees it (the 6 m plank's: never change, the picks depend on it)

// --- Shapes -----------------------------------------------------------------------------
// A ramp of height H over r metres: a straight grade from the ground (and on down under it:
// see EXT) that eases out over the last c metres at the top. The top is the convex part, what
// would throw a fast board, so it is long: g / c is its curvature, and v^2 * that must stay under g.
function ramp(u, r, H, c) {
  if (u >= r) return H;
  const g = H / (r - c / 2);
  if (u > r - c) return H - (g * (r - u) * (r - u)) / (2 * c);
  return g * u;
}
/** What turns the seesaw over: -1 well before the pivot, +1 well beyond (t = metres past the pivot). */
const turn = (t) => (t <= -SEESAW_TURN ? -1 : t >= SEESAW_TURN ? 1 : Math.sin((t * Math.PI) / (2 * SEESAW_TURN)));

/** A wooden wave's profile: a ramp of r metres (eased over c) up to 0.3 m at each end, and between them humps 0.26 m high, lam apart. */
function waveH(L, r, c, lam) {
  return (u) => {
    const m = Math.min(u, L - u);
    if (m < r) return ramp(m, r, 0.3, c);
    return 0.3 + 0.13 * (1 - Math.cos(((u - r) * 2 * Math.PI) / lam));
  };
}
// The owner wanted the wave longer with its humps further apart. Each site takes the first of these that
// trySite and the slot's own rules accept there (the chord refitted to the longer length about the same
// middle): 16.4 m with two humps 6 m apart, 14.4 m with them 5 m apart, else the picked 12.8 m with them
// 4.8 m apart on shorter ramps. The picker itself still sites the old 12.8 m wave: no pick moves.
const WAVE_LADDER = ['wave16', 'wave14', 'wave12'];

// Each kind: L (m long), plank (half width of the timber), hw (half width the wheel may be in:
// the timber's plus most of a tyre), top (how high it stands), h(u) (height above the baseline,
// defined from EXT before the start to EXT beyond the end, where it is under the baseline).
const SPECS = {
  seesaw: {
    L: 6, plank: 0.36, hw: 0.44, top: 0.45, wander: 0.28, // (L: the footprint the picker sites; the plank is SEESAW_L)
    h: (u) => 0.45 - PICK_T * (u - 3) * turn(u - 3),
  },
  // the plank as built (not one of SKILL_KINDS: what a seesaw's record rides once sited, lengthen())
  seesawBuilt: {
    L: SEESAW_L,
    h: (u) => 0.45 - SEESAW_T * (u - SEESAW_L / 2) * turn(u - SEESAW_L / 2),
  },
  skinny: {
    L: 10, plank: 0.3, hw: 0.38, top: 0.5, wander: 0.22,
    h: (u) => ramp(Math.min(u, 10 - u), 3.4, 0.5, 1.5),
  },
  drop: {
    L: 8.4, plank: 0.5, hw: 0.58, top: 0.7, oneWay: true, wander: 0.4,
    // Up the ladder, along the deck, and off the end, which is just that: an end. The one step in
    // any of these surfaces, and it only goes down: from below it is a wall (a face of any length
    // is climbed a kerb at a time by the physics' step rule, which is no way up a ladder drop).
    h: (u) => ramp(u, 6, 0.7, 1.6),
  },
  log: {
    L: 9.5, plank: 0.25, hw: 0.32, top: 0.52, wander: 0.17,
    h: (u) => ramp(Math.min(u, 9.5 - u), 3, 0.52, 1.4),
  },
  wave: {
    L: 12.8, plank: 0.45, hw: 0.53, top: 0.56, pump: true, wander: 0.38,
    h: (u) => {
      const m = Math.min(u, 12.8 - u);
      if (m < 2.2) return ramp(m, 2.2, 0.3, 1.2);
      return 0.3 + 0.13 * (1 - Math.cos(((u - 2.2) * 2 * Math.PI) / 4.2));
    },
  },
  // The wave as built (WAVE_LADDER, growWave: not SKILL_KINDS). `wave` above is what the picker sites, as before.
  wave16: { L: 16.4, plank: 0.45, hw: 0.53, top: 0.56, pump: true, wander: 0.38, h: waveH(16.4, 2.2, 1.2, 6) },
  wave14: { L: 14.4, plank: 0.45, hw: 0.53, top: 0.56, pump: true, wander: 0.38, h: waveH(14.4, 2.2, 1.2, 5) },
  wave12: { L: 12.8, plank: 0.45, hw: 0.53, top: 0.56, pump: true, wander: 0.38, h: waveH(12.8, 1.6, 1.0, 4.8) },
  // A split's balance beam (splitBeams, below; not one of SKILL_KINDS): the owner's photo, a raised
  // timber skinny with a brick cap, 0.5 m wide and 0.3 m up, on one path of a split. Its ramps are long
  // and their tops gentle (curvature g / c 0.053: at 12 m/s that asks 7.6 of the 9.8 m/s^2 that would
  // lift a board), because a split has no speed rule: whoever takes the beam takes it at their speed.
  beam: {
    L: 11, plank: 0.25, hw: 0.33, top: 0.3, wander: 0.18,
    h: (u) => ramp(Math.min(u, 11 - u), 3.5, 0.3, 2.5),
  },
  // ... and a shorter one where the path bends too much for that (ramp tops 0.065: 9.4 of 9.8 at 12 m/s)
  beamShort: {
    L: 7.5, plank: 0.25, hw: 0.33, top: 0.25, wander: 0.18,
    h: (u) => ramp(Math.min(u, 7.5 - u), 3, 0.25, 2),
  },
};
const tables = {};
function table(kind) {
  let t = tables[kind];
  if (!t) {
    const sp = SPECS[kind];
    const n = Math.round((sp.L + (sp.oneWay ? EXT : 2 * EXT)) / STEP);
    t = tables[kind] = new Float32Array(n + 1);
    for (let i = 0; i <= n; i++) t[i] = sp.h(i * STEP - EXT);
  }
  return t;
}
/** Height of feature f's riding line above its baseline, u metres along it (-EXT..L + EXT: under the baseline beyond its ends). */
export function skillProfile(f, u) {
  const t = f.P;
  const q = Math.max(0, Math.min(t.length - 1.0001, (u + EXT) / STEP));
  const i = Math.floor(q);
  return t[i] + (t[i + 1] - t[i]) * (q - i);
}
/** World height of f's riding line u metres along it (whatever the ground does). */
export const skillLineY = (f, u) => f.y0 + f.grade * u + skillProfile(f, u);
/** dy/du of a seesaw's plank when the wheel (or the player) is u metres along it. */
export const seesawSlope = (f, u) => -SEESAW_T * turn(u - f.L / 2);
/** Where (u, w) of f's frame is in the world. */
export function skillPoint(f, u, w, out = [0, 0]) {
  out[0] = f.x0 + f.ux * u + f.uz * w;
  out[1] = f.z0 + f.uz * u - f.ux * w;
  return out;
}

// --- Where they stand ---------------------------------------------------------------------
const slots = []; // by PLACE_PERIOD slot: a feature or null. Filled in order: each depends on the one before.
let building = false;
const _nt = { s: 0, d: 0 };
const _pt = [0, 0];

function trySite(kind, s, side, k, animals) {
  const sp = SPECS[kind];
  const L = sp.L;
  // Its line: straight, fitted to the trail's centre line over its length (the chord between the
  // trail's points at its two ends, moved half way toward the trail between them, so the trail
  // wanders as far to one side of it as to the other).
  const sa = trailAhead(s, -L / 2);
  const sb = trailAhead(s, L / 2);
  const ax = trailX(sa);
  const bx = trailX(sb);
  const len = Math.hypot(bx - ax, sb - sa);
  const ux = (bx - ax) / len;
  const uz = (sb - sa) / len;
  // (how far the trail's middle stands from the chord, + toward the rider's left)
  const sm = trailAhead(s, 0);
  const sag = (trailX(sm) - (ax + bx) / 2) * uz - (sm - (sa + sb) / 2) * ux;
  const cx = (ax + bx) / 2 + (sag / 2) * uz;
  const cz = (sa + sb) / 2 - (sag / 2) * ux;
  const f = { k, kind, s, side, L, hw: sp.hw, plank: sp.plank, top: sp.top, wander: sp.wander, pump: !!sp.pump, oneWay: !!sp.oneWay, x0: cx - (ux * L) / 2, z0: cz - (uz * L) / 2, ux, uz, yaw: Math.atan2(ux, uz), xc: cx, zc: cz, P: table(kind) };
  f.reach = L / 2 + SKILL_SIGN_LEAD + 12; // (its sign stands furthest out)
  f.u0 = -EXT; // the line runs from here ...
  f.u1 = sp.oneWay ? L : L + EXT; // ... to here (a drop's deck just ends)
  // no animal lives where it would stand (a hawk circles overhead and does not mind)
  for (const a of animals) {
    const ex = a.x - f.x0;
    const ez = a.z - f.z0;
    const u = ex * ux + ez * uz;
    if (u > -LANE[0] - 4 && u < L + LANE[1] + 4 && Math.abs(ex * uz - ez * ux) < sp.plank + LANE_HALF + 4) return null;
  }
  // no rock or root on the tread under it, nor just before it, nor where a drop comes down
  for (const o of trailObstacles(s - L / 2 - 9, s + L / 2 + 9)) {
    const u = (o.x - f.x0) * ux + (o.z - f.z0) * uz;
    if (u > f.u0 - 4 && u < f.u1 + (sp.oneWay ? 6 : 1.5)) return null;
  }
  // the ground it stands on: a straight line from one end to the other, and the ground near it
  f.y0 = groundHeight(f.x0, f.z0);
  skillPoint(f, L, 0, _pt);
  f.grade = (groundHeight(_pt[0], _pt[1]) - f.y0) / L;
  if (Math.abs(f.grade) > 0.09) return null;
  // On the centre line all along: whoever rides the middle of the tread rides its middle. The
  // trail may wander off its straight line by no more than the kind allows (sp.wander), from a
  // little before the way on to a little after the way off.
  const onLine = (u) => {
    skillPoint(f, u, 0, _pt);
    nearestTrail(_pt[0], _pt[1], _nt);
    if (u >= f.u0 && u <= f.u1) f.dev = Math.max(f.dev, Math.abs(_nt.d));
    return Math.abs(_nt.d) <= sp.wander && Math.abs(_nt.s - (s + (u - L / 2) * uz)) < 4;
  };
  f.dev = 0; // (how far the trail wanders off its line along it, at the most: friends.js rides round it by that much more)
  // The ground at u metres along (i counts quarter metres: what else is about is asked every metre).
  const lies = (u, i) => {
    const on = u >= f.u0 && u <= f.u1;
    for (const w of [-sp.hw, 0, sp.hw]) {
      skillPoint(f, u, w, _pt);
      const g = groundHeight(_pt[0], _pt[1]);
      const dev = g - (f.y0 + f.grade * u);
      if (!on) {
        if (Math.abs(dev) > 0.4) return false; // the way in and the landing are easy ground
        if (u > -5 && u < L + 5 && Math.abs(dev) > 0.3) return false;
      } else {
        // a hump may bury the foot of a ramp but not the deck; a hollow only makes the fall off the side longer
        if (dev > 0.2 || dev < -0.35) return false;
        const end = Math.min(u - f.u0, f.u1 - u);
        if (end < 1.5 && Math.abs(dev) > 0.12) return false; // the ends come up out of the ground where they are drawn to
        if (end < 0.3 && !(sp.oneWay && u > L / 2) && g < f.y0 + f.grade * u + skillProfile(f, u) + 0.02) return false; // ...and the line starts under it: no step
      }
    }
    // ...and not across a slope: a board coming at a skinny along a 1 in 4 bank is carried off its line before it gets there
    if (u > -5 && u < L + 5) {
      skillPoint(f, u, 0.5, _pt);
      const gl = groundHeight(_pt[0], _pt[1]);
      skillPoint(f, u, -0.5, _pt);
      if (Math.abs(gl - groundHeight(_pt[0], _pt[1])) > 0.23) return false;
    }
    if (i % 4 !== 0) return true;
    skillPoint(f, u, 0, _pt);
    if (waterAt(_pt[0], _pt[1]) < 8 || cabinDistance(_pt[0], _pt[1]) < 16) return false;
    if (landmarkDistance(_pt[0], _pt[1]) < 10) return false;
    if (pumpCircuitAt(_pt[0], _pt[1], 8)) return false;
    if (signDistance(_pt[0], _pt[1]) < 4.5) return false;
    return true;
  };
  // (Every 2 m first, then every quarter metre: the same tests, so the same answer, but most
  // sites fail on the coarse pass and a slot's whole search is a few milliseconds, not sixty.)
  const n = Math.round((L + 13) / 0.25);
  const m = Math.round((L + 8) / 0.25);
  for (let i = 0; i <= m; i += 8) if (!onLine(-4 + i * 0.25)) return null;
  for (let i = 0; i <= n; i += 8) if (!lies(-6 + i * 0.25, i)) return null;
  for (let i = 0; i <= m; i++) if (i % 8 !== 0 && !onLine(-4 + i * 0.25)) return null;
  for (let i = 0; i <= n; i++) if (i % 8 !== 0 && !lies(-6 + i * 0.25, i)) return null;
  return f;
}

/** The sign for f: a post SIGN_OFFSET off the centre line on the feature's side, before it. Same record as the other signs'. */
function makeSign(f) {
  for (const [slide, side] of [[0, f.side], [3, f.side], [-3, f.side], [6, f.side], [0, -f.side], [3, -f.side]]) { // (across the tread only where its own side is a berm jump's line)
    const s = trailAhead(f.s, -(f.L / 2 + SKILL_SIGN_LEAD + slide));
    const dx = trailDX(s);
    const inv = 1 / Math.sqrt(1 + dx * dx);
    const d = side * SIGN_OFFSET;
    const x = trailX(s) + inv * d;
    const z = s - dx * inv * d;
    if (signDistance(x, z) < 6 || waterAt(x, z) < 3 || jumpDirtDistance(s, d) < 1) continue; // (nor on a berm jump's line: bermjumps.js)
    return { s, x, z, yaw: Math.atan(dx) + Math.PI + 0.2 * side, kind: 'skills', side, skill: f };
  }
  return null;
}

/**
 * A sited feature as built. Everything about where it stands (s, the middle, the line, the sign, reach)
 * is the pick's; a seesaw's plank is then SEESAW_L long, the extra 0.6 m added at its ends on the same
 * baseline (y0, grade carried back to the new start; dev measured along the longer plank). Half at each
 * end where that keeps trySite's rules (no rock or root from 4 m before the line to 1.5 m after it, the
 * line under the ground at its ends: no step), else the most even split that does, else none (it stays 6 m:
 * none does, today). f.foot keeps the footprint it was picked by: skillDistance's lanes are measured from
 * it, so the plants and posts placed round it are as they were.
 */
const SPLITS = [0.5, 0.75, 0.25, 1, 0]; // share of the extra length at the near end, in the order tried
function lengthen(f) {
  if (f.kind !== 'seesaw') return f;
  const sp = SPECS.seesawBuilt;
  const extra = SEESAW_L - f.L;
  const P = table('seesawBuilt');
  const obstacles = trailObstacles(f.s - SEESAW_L / 2 - 9, f.s + SEESAW_L / 2 + 9);
  for (const share of SPLITS) {
    const d = extra * share;
    const g = { x0: f.x0 - f.ux * d, z0: f.z0 - f.uz * d, ux: f.ux, uz: f.uz, y0: f.y0 - f.grade * d, grade: f.grade, P };
    const u0 = -EXT;
    const u1 = sp.L + EXT;
    if (obstacles.some((o) => {
      const u = (o.x - g.x0) * f.ux + (o.z - g.z0) * f.uz;
      return u > u0 - 4 && u < u1 + 1.5;
    })) continue;
    let ok = true;
    for (let u = u0; ok && u <= u1 + 1e-9; u += 0.05) {
      if (u > u0 + 0.3 && u < u1 - 0.3) continue;
      for (const w of [-f.hw, 0, f.hw]) {
        skillPoint(g, u, w, _pt);
        if (groundHeight(_pt[0], _pt[1]) < skillLineY(g, u) + 0.02) ok = false;
      }
    }
    if (!ok) continue;
    f.foot = { x0: f.x0, z0: f.z0, y0: f.y0, L: f.L, dev: f.dev, share };
    f.x0 = g.x0;
    f.z0 = g.z0;
    f.y0 = g.y0;
    f.L = sp.L;
    f.u1 = u1;
    f.P = P;
    // how far the trail strays off the line along the longer plank (the friends ride round it by that much more: buddy.js)
    for (let u = f.u0; u <= f.u1 + 1e-9; u += 0.25) {
      skillPoint(f, u, 0, _pt);
      nearestTrail(_pt[0], _pt[1], _nt);
      f.dev = Math.max(f.dev, Math.abs(_nt.d));
    }
    return f;
  }
  return f;
}

/**
 * A sited wave as built: the first of WAVE_LADDER that fit(variant) finds a site for, at the same middle
 * (s). Its line (refitted), baseline, length, profile and dev replace the pick's; s, the sign (now 13 to
 * 15 m before it), reach and the rest are the pick's, and f.foot keeps the picked geometry (skillDistance's
 * lanes, which take in the longer wave).
 */
function growWave(f, fit) {
  for (const v of WAVE_LADDER) {
    const g = v === 'wave12' ? f : fit(v);
    if (!g) continue;
    f.foot = { x0: f.x0, z0: f.z0, y0: f.y0, L: f.L, dev: f.dev, ux: f.ux, uz: f.uz, yaw: f.yaw, xc: f.xc, zc: f.zc, grade: f.grade, variant: v };
    for (const key of ['x0', 'z0', 'y0', 'L', 'dev', 'ux', 'uz', 'yaw', 'xc', 'zc', 'grade', 'u1']) f[key] = g[key];
    f.P = table(v);
    return f;
  }
  return f;
}

function makeSkill(k, prev, ordinal, counts) {
  const B = k * PLACE_PERIOD;
  const rng = makeRng(hash2i(k, 7331, SEED));
  const start = Math.floor(rng() * PLACE_PERIOD);
  const firstSide = rng() < 0.5 ? -1 : 1;
  // where the middle of one may not be: [from, to] in trail parameter (each widened below by half the feature's length)
  const no = [[-Infinity, SKILL_START + 12]];
  if (prev) no.push([-Infinity, prev.s + SKILL_SPACING]);
  for (const p of [placeAt(k), placeAt(k + 1)]) {
    if (!p) continue;
    // (a mountain, a great lake and a Sidewinder have the trail to themselves for the whole of their zone; beyond the level tread
    // of the others the tests on the water and the cabin themselves decide)
    const r = p.type === 'mountain' || p.type === 'greatlake' ? 250 + 16 : p.type === 'sidewinder' ? p.half + 16 : p.flat ? p.flat[0] + 20 : 0;
    if (r) no.push([p.s0 - r - 12, p.s0 + r + 12]);
  }
  // a pump track (its zone and the run-in to its circuit), a steep drop (the climb to it, the hollow beyond)
  for (const p of trailPumps(B - 2 * PLACE_PERIOD, B + 2 * PLACE_PERIOD)) no.push([p.a - 36, p.b + 36]);
  for (const d of trailSteepDrops(B - PLACE_PERIOD, B + 2 * PLACE_PERIOD)) no.push([d.s - 56, d.s + 62]);
  for (const d of trailLongSteeps(B - PLACE_PERIOD, B + 2 * PLACE_PERIOD)) no.push([d.a - 20, d.b + 20]); // (and a long steep, its run-up to the end of its run-out)
  for (const d of trailRutSections(B - PLACE_PERIOD, B + 2 * PLACE_PERIOD)) no.push([d.a - 10, d.b + 10]); // (and a rut section: the ruts are its feature)
  for (const h of grandHillZones()) no.push([h.a - 70, h.b + 20]); // (and a grand hill: its sign, crest, face and run-out)
  for (const f of flowZones()) no.push([f.a - 40, f.b + 20]); // (and a flow section: its sign and its berms)
  // the warning signs keep their stretch, and so does whoever stands by the trail (a ranger, a truck on the shoulder)
  for (const p of postsBetween(B - 100, B + PLACE_PERIOD + 100)) no.push([p.s - 24, p.s + 24]);
  for (const g of [...trailSigns(B - 100, B + PLACE_PERIOD + 100), ...trailSteepSigns(B - 100, B + PLACE_PERIOD + 100), ...trailLongSigns(B - 100, B + PLACE_PERIOD + 100), ...trailHillSigns(B - 100, B + PLACE_PERIOD + 100), ...pumpSigns(B - 100, B + PLACE_PERIOD + 100)]) no.push([g.s - 20, g.s + 20]);
  for (const br of trailBridges(B - PLACE_PERIOD, B + 2 * PLACE_PERIOD)) no.push([br.sA - 32, br.sB + 32]);
  // a power line's cut: nothing is built under the wires
  for (const lm of trailLandmarks(B - 200, B + PLACE_PERIOD + 200)) if (lm.type === 'powerline') no.push([lm.s - 45, lm.s + 45]);
  for (const z of pickBrush(B - PLACE_PERIOD - 700, B + 2 * PLACE_PERIOD + 700)) no.push([z.a0 - 30, z.b0 + 30]); // a brush run has the tread to itself (brushplan.js)
  // so does a boulder garden or a trail split, and a ford with its sign (slowplan.js: picked before this, and never reads it)
  for (const z of [...pickBoulders(B - PLACE_PERIOD - 300, B + 2 * PLACE_PERIOD + 300), ...pickSplits(B - PLACE_PERIOD - 300, B + 2 * PLACE_PERIOD + 300)]) no.push([z.a0 - 12, z.b0 + 12]);
  for (const f of trailFords(B - PLACE_PERIOD, B + 2 * PLACE_PERIOD)) no.push([f.s0 - f.half - 40, f.s0 + f.half + 30]);
  // a berm jump (bermjumps.js): no timber beside its ramp and boulder (a friend skirting it would ride up the ramp's side); its sign keeps off the line (makeSign)
  for (const j of pickBermJumps(B - 200, B + PLACE_PERIOD + 200)) no.push([Math.min(j.foot, j.back) - 8, Math.max(j.foot, j.back) + 8]);
  // The tread's own ledges, rocks and roots: the timber stands on the tread, so none of those
  // under it, nor on the way in or the landing (a kicker: see straight, below)
  for (const d of trailDrops(B - 60, B + PLACE_PERIOD + 60)) no.push([d.s - 3, d.s + 12]);
  // (a rock or a root under the timber, or where a drop lands: trySite)
  const animals = faunaBetween(B - 60, B + PLACE_PERIOD + 60, 1).filter((a) => a.species !== 'hawk');
  // (what the trail does at each metre is asked once for the whole slot: every kind and every spot reads it)
  const plains = new Map();
  const plain = (q) => {
    let ok = plains.get(q);
    if (ok === undefined) plains.set(q, (ok = Math.abs(trailCurvature(q)) <= 1 / 22 && Math.abs(trailDX(q)) <= 1.2 && bermStrength(q) === 0));
    return ok;
  };
  // The kinds come round in order, the one there are fewest of so far first (so a kind that is
  // hard to place, a long one, is tried first next time and none is left out for long)
  const turn0 = prev ? SKILL_KINDS.indexOf(prev.kind) + 1 : 0;
  const order = SKILL_KINDS.map((_, j) => SKILL_KINDS[(turn0 + j) % SKILL_KINDS.length]);
  order.sort((a, b) => (counts[a] || 0) - (counts[b] || 0)); // (stable: ties keep their turn)
  const free = (s, half) => no.every(([a, b]) => s < a - half || s > b + half);
  const straight = (s, half) => {
    // (no berm on the way in or under it, no leg at a slant; how far the trail may bend under it is trySite's test)
    for (let q = Math.round(s - half - 14); q <= s + half + 6; q += 3) if (!plain(q)) return false;
    // (and no kicker under it or just before it: the board would come at the ramp in the air)
    for (let q = s - half - 10; q <= s + half + 2; q += 0.25) if (!treadPlain(q)) return false;
    return true;
  };
  for (const kind of order) {
    const half = SPECS[kind].L / 2;
    const free0 = (s) => free(s, half);
    const straight0 = (s) => straight(s, half);
    for (let i = 0; i < PLACE_PERIOD; i += 1) {
      const s = B + ((start + i) % PLACE_PERIOD);
      if (!free0(s) || !straight0(s)) continue;
      const f = trySite(kind, s, firstSide, k, animals);
      if (!f) continue;
      f.i = ordinal;
      f.sign = makeSign(f);
      if (kind === 'wave') return growWave(f, (v) => free(s, SPECS[v].L / 2) && straight(s, SPECS[v].L / 2) && trySite(v, s, firstSide, k, animals));
      return lengthen(f);
    }
  }
  return null;
}
function skillSlot(k) {
  if (k < 0) return null;
  if (k >= slots.length) {
    if (building) return null; // (the picker looks at the ground and at who stands where, which may ask about the surface: there is no feature yet)
    building = true;
    try {
      let prev = null;
      let n = 0;
      for (const f of slots) {
        if (f) {
          prev = f;
          n++;
        }
      }
      while (slots.length <= k) {
        const counts = {};
        for (const g of slots) if (g) counts[g.kind] = (counts[g.kind] || 0) + 1;
        // (a grand hill's slot keeps the feature that stood there before, unplaced: counted, so every later one is as it was)
        const hill = grandHillZones().find((h) => h.k === slots.length) || flowZones().find((h) => h.skill && h.k === slots.length); // (and a flow section's slot: land.js FLOW_LIST)
        const f = hill ? { k: hill.k, kind: hill.skill.kind, s: hill.skill.s, i: n, phantom: true } : makeSkill(slots.length, prev, n, counts);
        slots.push(f);
        if (f) {
          prev = f;
          n++;
        }
      }
    } finally {
      building = false;
    }
  }
  const f = slots[k];
  if (f && !f.phantom && f.out === undefined) f.out = inMushroomField(f.s - 40, f.s + 40); // (one that would stand in a mushroom field is laid out, counted and left out: land.js pickPlaceAt)
  return f && (f.phantom || f.out) ? null : f;
}

/**
 * Every skills feature whose middle is at a trail parameter in [s0, s1), in order:
 * { i (which one, from 0), k, kind, s, side, x0, z0 (where it starts), ux, uz (the way it runs),
 * yaw, xc, zc (its middle), L, hw (half width the wheel may be in), plank (half width of the
 * timber), top, wander (how far the trail may stray off its line), dev (how far it does), y0, grade
 * (its baseline: y0 + grade * u), pump, oneWay, sign; a seesaw also foot: { x0, z0, y0, L, dev, share } the footprint it was picked by }.
 * L, x0, z0, y0, u1, dev are the timber as built (a seesaw's plank SEESAW_L), everything else is the pick's.
 */
export function trailSkills(s0, s1, out = []) {
  for (let k = Math.max(0, Math.floor(s0 / PLACE_PERIOD)); k * PLACE_PERIOD < s1; k++) {
    const f = skillSlot(k);
    if (f && f.s >= s0 && f.s < s1) out.push(f);
  }
  return out;
}
/** The trail's own feature that may reach world z (its lanes included), or null. (skillNear, at the end of this file, also knows an editor section's.) */
export function skillNearOwn(z) {
  return baseNear(z);
}
function baseNear(z) {
  const k = Math.floor(z / PLACE_PERIOD);
  let f = skillSlot(k);
  if (f && Math.abs(z - f.zc) < f.reach) return f;
  const r = z - k * PLACE_PERIOD;
  if (r < 45) f = skillSlot(k - 1);
  else if (r > PLACE_PERIOD - 45) f = skillSlot(k + 1);
  else return null;
  return f && Math.abs(z - f.zc) < f.reach ? f : null;
}
/** The signs of the features, standing at trail parameters in [s0, s1) (for signs.js). */
export function skillSigns(s0, s1, out = []) {
  for (const f of trailSkills(s0, s1 + 60)) if (f.sign && f.sign.s >= s0 && f.sign.s < s1) out.push(f.sign);
  return out;
}

// --- A split's balance beams ------------------------------------------------------------------
// The owner: "add more trail splits and have one side have a skills obsticle like this. again, i can go
// as fast as I can control, don't force me to go slow through those." Every split's SKILLS_PICK path
// (slowplan.js: the rider's right) carries balance beams one after another along its whole part, each
// standing on that path's lane (its centre, where trailLane rides) the way a skills feature stands on
// the trail's centre line; the other path stays plain dirt for whoever would rather not. They are the
// same records as the features (kind 'beam'), so the surface, the physics (deck, wide slope, walls) and
// the drawing are the features' own; they are not in trailSkills (no sign of their own, no slot, the
// friends' SKIRT does not see them: the friends take the plain path, buddy.js splitPick). Built the first
// time anything asks, from the split record and the ground (which reads nothing of this).
export const BEAM_GAP = [24, 40]; // m of path between one beam's end and the next one's start
const BEAM_IN = 4; // m of path before and after a beam that the lane must keep to its line too (the way on and off)
const NO_BEAMS = [];
let beamBuilding = false;
const _lp = { s: 0, d: 0, x: 0, z: 0 };

/** Fit a beam to split z's skills path from t metres of trail on, or null. */
function fitBeam(z, t, i, kind) {
  const sp = SPECS[kind];
  const L = sp.L;
  splitLanePoint(z, t, SKILLS_PICK, _lp);
  const ax = _lp.x;
  const az = _lp.z;
  splitLanePoint(z, t + L, SKILLS_PICK, _lp); // (a metre of path is a metre of trail within a few per cent: the beam is fitted to its own chord)
  const len = Math.hypot(_lp.x - ax, _lp.z - az);
  const ux = (_lp.x - ax) / len;
  const uz = (_lp.z - az) / len;
  // across the chord, + toward the rider's left: (uz, -ux); the lane's sag at the middle, halved, so it strays as far either side
  splitLanePoint(z, t + L / 2, SKILLS_PICK, _lp);
  const sag = (_lp.x - (ax + ux * len / 2)) * uz - (_lp.z - (az + uz * len / 2)) * ux;
  const x0 = ax + (sag / 2) * uz;
  const z0 = az - (sag / 2) * ux;
  const f = { k: `beam${Math.round(z.a)}:${i}`, kind, beam: true, split: z, s: 0, side: SKILLS_PICK, L, hw: sp.hw, plank: sp.plank, top: sp.top, wander: sp.wander, pump: false, oneWay: false, x0, z0, ux, uz, yaw: Math.atan2(ux, uz), xc: x0 + (ux * L) / 2, zc: z0 + (uz * L) / 2, P: table(BUILT[kind] || kind), u0: -EXT, u1: L + EXT, dev: 0, sign: null };
  f.reach = L / 2 + 6;
  // the lane keeps within `wander` of its line from BEAM_IN before it to BEAM_IN after
  for (let q = -BEAM_IN; q <= L + BEAM_IN; q += 0.5) {
    splitLanePoint(z, t + q, SKILLS_PICK, _lp);
    const w = Math.abs((_lp.x - x0) * uz - (_lp.z - z0) * ux);
    if (q >= f.u0 && q <= f.u1) f.dev = Math.max(f.dev, w);
    if (w > sp.wander) return null;
  }
  f.s = splitLanePoint(z, t + L / 2, SKILLS_PICK, _lp).s;
  // the ground: near a straight line from one end to the other, the ends coming up out of it (no step)
  f.y0 = groundHeight(x0, z0);
  skillPoint(f, L, 0, _pt);
  f.grade = (groundHeight(_pt[0], _pt[1]) - f.y0) / L;
  if (Math.abs(f.grade) > 0.12) return null;
  for (let u = f.u0; u <= f.u1 + 1e-6; u += 0.25) {
    for (const w of [-sp.hw, 0, sp.hw]) {
      skillPoint(f, u, w, _pt);
      const g = groundHeight(_pt[0], _pt[1]);
      const dev = g - (f.y0 + f.grade * u);
      if (dev > 0.12 || dev < -0.25) return null;
      const end = Math.min(u - f.u0, f.u1 - u);
      if (end < 1.5 && Math.abs(dev) > 0.08) return null;
      if (end < 0.3 && g < skillLineY(f, u) + 0.02) return null;
    }
  }
  return f;
}
function buildBeams(z) {
  const out = [];
  const rng = makeRng(hash2i(z.g, Math.round(z.a), 4471));
  // (clear of its path's boulders and the lane's swerve round them)
  const clear = (t, L) => z.swerves.every((q) => q.pick !== SKILLS_PICK || t + L + BEAM_IN < q.t - PATH_SWERVE_HALF || t - BEAM_IN > q.t + PATH_SWERVE_HALF);
  // the long beam where the path is straight enough for it, else the short one
  for (let t = SPLIT_TAPER + BEAM_IN + 2 + rng() * 6; t <= z.L - SPLIT_TAPER - BEAM_IN - 2 - SPECS.beamShort.L; ) {
    let f = null;
    for (const kind of ['beam', 'beamShort']) {
      const L = SPECS[kind].L;
      if (!f && t + L <= z.L - SPLIT_TAPER - BEAM_IN - 2 && clear(t, L)) f = fitBeam(z, t, out.length, kind);
    }
    if (f) {
      out.push(f);
      t += f.L + BEAM_GAP[0] + (BEAM_GAP[1] - BEAM_GAP[0]) * rng();
    } else t += 1;
  }
  return out;
}
/** The balance beams on split z's skills path, in order along it (built the first time asked). */
export function splitBeams(z) {
  if (z.beams) return z.beams;
  if (beamBuilding) return NO_BEAMS; // (the fit reads the ground, which never asks for a deck; this is only a guard)
  beamBuilding = true;
  try {
    z.beams = buildBeams(z);
  } finally {
    beamBuilding = false;
  }
  return z.beams;
}
/** Every split beam whose middle is at a trail parameter in [s0, s1), in order. */
export function trailBeams(s0, s1, out = []) {
  for (const z of trailSplits(s0 - 400, s1 + 400)) for (const f of splitBeams(z)) if (f.s >= s0 && f.s < s1) out.push(f);
  return out;
}
/** The split beam that may reach world z (its way on and off included), or null. */
export function beamNear(z) {
  const sp = splitZone(z, 20);
  if (!sp) return null;
  let best = null;
  for (const f of splitBeams(sp)) if (Math.abs(z - f.zc) < f.reach && (!best || Math.abs(z - f.zc) < Math.abs(z - best.zc))) best = f;
  return best;
}

// --- What the wheel rides on ----------------------------------------------------------------
/**
 * The riding surface at (x, z) where the ground there is h: the feature's deck if one stands over
 * this spot, else h. On a deck it writes o.deck (the feature) and o.h. (land.js surfaceHeight.)
 */
export function skillSurface(x, z, h, o) {
  const f = baseNear(z);
  const y = f ? deckOf(f, x, z, h, o) : h;
  if (y > h) return y;
  const b = beamNear(z); // (a split's balance beam: the same record, kind 'beam')
  return b ? deckOf(b, x, z, h, o) : h;
}
export function skillDeck(f, x, z, h, o) {
  return deckOf(f, x, z, h, o);
}
function deckOf(f, x, z, h, o) {
  const ex = x - f.x0;
  const ez = z - f.z0;
  const w = ex * f.uz - ez * f.ux;
  if (w > f.hw || w < -f.hw) return h;
  const u = ex * f.ux + ez * f.uz;
  if (u <= f.u0 || u >= f.u1) return h;
  const y = skillLineY(f, u);
  if (y <= h) return h;
  if (o) {
    o.deck = f;
    o.h = y;
  }
  return y;
}
/**
 * The surface at (x, z) as feature f's deck would have it if the deck were wide: for the slope
 * under a board that is on f, whose samples fore and aft may fall off the side of a skinny.
 * h is the surface there by surfaceHeight.
 */
export function skillWide(f, x, z, h) {
  const u = (x - f.x0) * f.ux + (z - f.z0) * f.uz;
  return u <= f.u0 || u >= f.u1 ? h : Math.max(h, skillLineY(f, u));
}
/**
 * The side of f's timber that a wheel at (x, z), on the ground beside it, is up against: writes
 * the wall's outward normal (out.nx, out.nz). Its long sides face across it; the end of a drop
 * faces along it. (physics.js: a glancing touch slides along the wall instead of stopping dead.)
 */
export function skillWall(f, x, z, out) {
  const ex = x - f.x0;
  const ez = z - f.z0;
  const u = ex * f.ux + ez * f.uz;
  const w = ex * f.uz - ez * f.ux;
  if (Math.abs(w) < f.hw && (u <= f.u0 || u >= f.u1)) {
    const e = u >= f.u1 ? 1 : -1;
    out.nx = e * f.ux;
    out.nz = e * f.uz;
  } else {
    const e = w >= 0 ? 1 : -1;
    out.nx = e * f.uz;
    out.nz = -e * f.ux;
  }
  return out;
}
/** Where (x, z) is in f's frame: writes out.u, out.w. */
export function skillLocal(f, x, z, out = {}) {
  const ex = x - f.x0;
  const ez = z - f.z0;
  out.u = ex * f.ux + ez * f.uz;
  out.w = ex * f.uz - ez * f.ux;
  return out;
}
/** The feature whose deck a wheel at (x, z) is on, or null. */
export function skillDeckAt(x, z) {
  _o.deck = null;
  skillSurface(x, z, groundHeight(x, z), _o);
  return _o.deck;
}
const _o = { deck: null, h: 0 };

/**
 * How far (x, z) is from a feature, for whatever grows, stands or wanders about: 0 on its timber
 * and on the lanes kept clear before and after it, the distance to those otherwise, also the
 * distance to its sign's post. Infinity when none is near.
 */
export function skillDistance(x, z) {
  let d = baseDistance(x, z);
  for (const f of sectionSkills()) if (d > 0 && Math.abs(z - f.zc) < f.reach) d = Math.min(d, laneOf(f, x, z)); // (an editor section's: its timber and its lanes)
  return d;
}
function baseDistance(x, z) {
  const f = baseNear(z);
  const b = beamNear(z);
  const db = b ? timberOf(b, x, z) : Infinity; // (a split's beam: its timber only, the island and the other path beside it grow as they do)
  if (!f) return db;
  let d = laneOf(f, x, z);
  if (f.sign) d = Math.min(d, Math.hypot(x - f.sign.x, z - f.sign.z));
  return Math.min(d, db);
}
/** How far (x, z) is from f's timber and the lanes kept clear before and after it. */
function laneOf(f, x, z) {
  const g = f.foot || f; // (a seesaw or a wave: the lanes are its picked footprint's, which take in the longer timber)
  const ux = g.ux ?? f.ux;
  const uz = g.uz ?? f.uz;
  const ex = x - g.x0;
  const ez = z - g.z0;
  const u = ex * ux + ez * uz;
  const w = Math.abs(ex * uz - ez * ux);
  const du = Math.max(0, -LANE[0] - u, u - g.L - LANE[1]);
  const dw = Math.max(0, w - f.plank - LANE_HALF);
  return Math.hypot(du, dw);
}
/** How far (x, z) is from a feature's timber itself (Infinity when none is near): for whoever walks about beside the trail. A split's beams too. */
export function skillTimber(x, z) {
  const f = baseNear(z);
  const b = beamNear(z);
  let d = Math.min(f ? timberOf(f, x, z) : Infinity, b ? timberOf(b, x, z) : Infinity);
  for (const g of sectionSkills()) if (Math.abs(z - g.zc) < g.reach) d = Math.min(d, timberOf(g, x, z));
  return d;
}
function timberOf(f, x, z) {
  const ex = x - f.x0;
  const ez = z - f.z0;
  const u = ex * f.ux + ez * f.uz;
  const w = Math.abs(ex * f.uz - ez * f.ux);
  return Math.hypot(Math.max(0, -u, u - f.L), Math.max(0, w - f.plank));
}
/** A feature's sign panel as something a rider's body runs into: land.js signPanelCollide's contract. */
export function skillPanelCollide(x, z, radius, y0, y1, out, px, pz) {
  const f = baseNear(z);
  const g = f && f.sign;
  return g ? signPanelHit(g, x, z, radius, y0, y1, out, px, pz) : null;
}
/** The sign posts as something to run into: same contract as Forest.collide. */
export function skillCollide(x, z, radius, out) {
  const f = baseNear(z);
  const g = f && f.sign;
  if (!g) return null;
  const ex = x - g.x;
  const ez = z - g.z;
  const rr = radius + POST_RADIUS;
  const d2 = ex * ex + ez * ez;
  if (d2 >= rr * rr) return null;
  const d = Math.sqrt(d2) || 1e-6;
  out.nx = ex / d;
  out.nz = ez / d;
  out.depth = rr - d;
  return out;
}

// --- An editor section's timber (land.js "Sections") ------------------------------------------
// A section may stand a seesaw, a balance beam or a log ride of its own on its tread. They are the
// same records as the trail's own (the same SPECS, the same deck, walls and drawing), but they are
// NOT in trailSkills and not in skillSurface: those are read by pickers and by the base world's
// surface, which a section never changes. land.js keeps them (sectionSkills: none while a picker
// looks at the base world), lays their decks in its own surfaceHeight wrapper (skillDeck), and
// whoever must know about them asks here: skillNear (the friends ride round), skillDistance and
// skillTimber (plants, animals, traffic), world/skills.js (the picture).
/** What the game builds of `kind`: { L, plank, hw, top, wander, oneWay }, or null. */
// A seesaw is built at its plank's length (SEESAW_L, profile seesawBuilt), not the 6 m footprint the trail's picker sites.
const BUILT = { seesaw: 'seesawBuilt' };
export function skillSpec(kind) {
  const sp = SPECS[kind];
  return sp ? { L: SPECS[BUILT[kind] || kind].L, plank: sp.plank, hw: sp.hw, top: sp.top, wander: sp.wander, oneWay: !!sp.oneWay } : null;
}
/**
 * A feature record of `kind` whose timber starts at (x0, z0) and runs along (ux, uz): everything but
 * the ground it stands on (y0, grade) and how far the trail strays from it (dev), which are the caller's
 * to measure on the world it is laid in. `k` is its key (unique among everything world/skills.js draws).
 */
export function skillRecord(kind, k, s, x0, z0, ux, uz) {
  const sp = SPECS[kind];
  const L = SPECS[BUILT[kind] || kind].L;
  return {
    k, kind, s, side: 1, L, hw: sp.hw, plank: sp.plank, top: sp.top, wander: sp.wander, pump: !!sp.pump, oneWay: !!sp.oneWay,
    x0, z0, ux, uz, yaw: Math.atan2(ux, uz), xc: x0 + (ux * L) / 2, zc: z0 + (uz * L) / 2, P: table(BUILT[kind] || kind),
    u0: -EXT, u1: sp.oneWay ? L : L + EXT, reach: L / 2 + 20, y0: 0, grade: 0, dev: 0, sign: null, authored: true,
  };
}
export const SKILL_EXT = EXT;
/** The feature that may reach world z (its lanes included), or null: the trail's own, or an editor section's (the nearest of those). */
export function skillNear(z) {
  let best = null;
  for (const f of sectionSkills()) if (Math.abs(z - f.zc) < f.reach && (!best || Math.abs(z - f.zc) < Math.abs(z - best.zc))) best = f;
  return best || baseNear(z);
}
