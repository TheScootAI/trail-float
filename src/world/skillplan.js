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

import {
  groundHeight, nearestTrail, trailX, trailDX, trailAhead, trailCurvature, placeAt, PLACE_PERIOD, waterAt, cabinDistance, landmarkDistance,
  trailSteepDrops, trailSteepSigns, trailLongSteeps, trailLongSigns, trailRutSections, trailLandmarks, trailPumps, pumpSigns, pumpCircuitAt, bermStrength, trailSigns, signDistance, trailDrops, trailBridges, trailObstacles, treadPlain,
} from './land.js';
import { postsBetween } from './passersby.js'; // (the rangers and the hikers who stand by the trail: read at call time only, as land.js is)
import { faunaBetween } from './fauna.js'; // (the animals, likewise)
import { trailBrush } from './brushplan.js'; // (the brush runs: they read nothing of this file)
import { trailBoulders, trailSplits, trailFords } from './slowplan.js'; // (the boulder gardens, splits and fords: likewise)
import { hash2i, makeRng } from '../util.js';

const SEED = 77123;
export const SKILL_START = 300; // no feature before this (the tutorial stretch)
export const SKILL_SPACING = 330; // m of trail parameter between one and the next, at the least
export const SKILL_KINDS = ['seesaw', 'skinny', 'drop', 'log', 'wave']; // in the order they come round
export const SKILL_SIGN_LEAD = 15; // m of trail from the sign to the start of the feature
const SIGN_OFFSET = 1.8; // as the other signs (land.js)
const POST_RADIUS = 0.06;
const EXT = 1.25; // m beyond each end that a feature's line runs on, down under the ground
const STEP = 0.05; // spacing of a profile table
const LANE = [7, 8]; // m before and after a feature kept clear of plants: the way in and the way out
const LANE_HALF = 1.5; // ...this far either side of its centre line (plus its own half width)

export const SEESAW_T = 0.15; // the plank's slope when an end is down (8.5 degrees)
export const SEESAW_TURN = 0.9; // m either side of the pivot within which it turns over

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

// Each kind: L (m long), plank (half width of the timber), hw (half width the wheel may be in:
// the timber's plus most of a tyre), top (how high it stands), h(u) (height above the baseline,
// defined from EXT before the start to EXT beyond the end, where it is under the baseline).
const SPECS = {
  seesaw: {
    L: 6, plank: 0.36, hw: 0.44, top: 0.45, wander: 0.28,
    h: (u) => 0.45 - SEESAW_T * (u - 3) * turn(u - 3),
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
  for (const slide of [0, 3, -3, 6]) {
    const s = trailAhead(f.s, -(f.L / 2 + SKILL_SIGN_LEAD + slide));
    const dx = trailDX(s);
    const inv = 1 / Math.sqrt(1 + dx * dx);
    const d = f.side * SIGN_OFFSET;
    const x = trailX(s) + inv * d;
    const z = s - dx * inv * d;
    if (signDistance(x, z) < 6 || waterAt(x, z) < 3) continue;
    return { s, x, z, yaw: Math.atan(dx) + Math.PI + 0.2 * f.side, kind: 'skills', side: f.side, skill: f };
  }
  return null;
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
  // the warning signs keep their stretch, and so does whoever stands by the trail (a ranger, a truck on the shoulder)
  for (const p of postsBetween(B - 100, B + PLACE_PERIOD + 100)) no.push([p.s - 24, p.s + 24]);
  for (const g of [...trailSigns(B - 100, B + PLACE_PERIOD + 100), ...trailSteepSigns(B - 100, B + PLACE_PERIOD + 100), ...trailLongSigns(B - 100, B + PLACE_PERIOD + 100), ...pumpSigns(B - 100, B + PLACE_PERIOD + 100)]) no.push([g.s - 20, g.s + 20]);
  for (const br of trailBridges(B - PLACE_PERIOD, B + 2 * PLACE_PERIOD)) no.push([br.sA - 32, br.sB + 32]);
  // a power line's cut: nothing is built under the wires
  for (const lm of trailLandmarks(B - 200, B + PLACE_PERIOD + 200)) if (lm.type === 'powerline') no.push([lm.s - 45, lm.s + 45]);
  for (const z of trailBrush(B - PLACE_PERIOD - 700, B + 2 * PLACE_PERIOD + 700)) no.push([z.a0 - 30, z.b0 + 30]); // a brush run has the tread to itself (brushplan.js)
  // so does a boulder garden or a trail split, and a ford with its sign (slowplan.js: picked before this, and never reads it)
  for (const z of [...trailBoulders(B - PLACE_PERIOD - 300, B + 2 * PLACE_PERIOD + 300), ...trailSplits(B - PLACE_PERIOD - 300, B + 2 * PLACE_PERIOD + 300)]) no.push([z.a0 - 12, z.b0 + 12]);
  for (const f of trailFords(B - PLACE_PERIOD, B + 2 * PLACE_PERIOD)) no.push([f.s0 - f.half - 40, f.s0 + f.half + 30]);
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
  for (const kind of order) {
    const half = SPECS[kind].L / 2;
    const free = (s) => no.every(([a, b]) => s < a - half || s > b + half);
    const straight = (s) => {
      // (no berm on the way in or under it, no leg at a slant; how far the trail may bend under it is trySite's test)
      for (let q = Math.round(s - half - 14); q <= s + half + 6; q += 3) if (!plain(q)) return false;
      // (and no kicker under it or just before it: the board would come at the ramp in the air)
      for (let q = s - half - 10; q <= s + half + 2; q += 0.25) if (!treadPlain(q)) return false;
      return true;
    };
    for (let i = 0; i < PLACE_PERIOD; i += 1) {
      const s = B + ((start + i) % PLACE_PERIOD);
      if (!free(s) || !straight(s)) continue;
      const f = trySite(kind, s, firstSide, k, animals);
      if (!f) continue;
      f.i = ordinal;
      f.sign = makeSign(f);
      return f;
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
        const f = makeSkill(slots.length, prev, n, counts);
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
  return slots[k];
}

/**
 * Every skills feature whose middle is at a trail parameter in [s0, s1), in order:
 * { i (which one, from 0), k, kind, s, side, x0, z0 (where it starts), ux, uz (the way it runs),
 * yaw, xc, zc (its middle), L, hw (half width the wheel may be in), plank (half width of the
 * timber), top, wander (how far the trail may stray off its line), dev (how far it does), y0, grade
 * (its baseline: y0 + grade * u), pump, oneWay, sign }.
 */
export function trailSkills(s0, s1, out = []) {
  for (let k = Math.max(0, Math.floor(s0 / PLACE_PERIOD)); k * PLACE_PERIOD < s1; k++) {
    const f = skillSlot(k);
    if (f && f.s >= s0 && f.s < s1) out.push(f);
  }
  return out;
}
/** The feature that may reach world z (its lanes included), or null. */
export function skillNear(z) {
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

// --- What the wheel rides on ----------------------------------------------------------------
/**
 * The riding surface at (x, z) where the ground there is h: the feature's deck if one stands over
 * this spot, else h. On a deck it writes o.deck (the feature) and o.h. (land.js surfaceHeight.)
 */
export function skillSurface(x, z, h, o) {
  const f = skillNear(z);
  if (!f) return h;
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
  const f = skillNear(z);
  if (!f) return Infinity;
  const ex = x - f.x0;
  const ez = z - f.z0;
  const u = ex * f.ux + ez * f.uz;
  const w = Math.abs(ex * f.uz - ez * f.ux);
  const du = Math.max(0, -LANE[0] - u, u - f.L - LANE[1]);
  const dw = Math.max(0, w - f.plank - LANE_HALF);
  let d = Math.hypot(du, dw);
  if (f.sign) d = Math.min(d, Math.hypot(x - f.sign.x, z - f.sign.z));
  return d;
}
/** How far (x, z) is from a feature's timber itself (Infinity when none is near): for whoever walks about beside the trail. */
export function skillTimber(x, z) {
  const f = skillNear(z);
  if (!f) return Infinity;
  const ex = x - f.x0;
  const ez = z - f.z0;
  const u = ex * f.ux + ez * f.uz;
  const w = Math.abs(ex * f.uz - ez * f.ux);
  return Math.hypot(Math.max(0, -u, u - f.L), Math.max(0, w - f.plank));
}
/** The sign posts as something to run into: same contract as Forest.collide. */
export function skillCollide(x, z, radius, out) {
  const f = skillNear(z);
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
