// Finds: rail guards and bumpers lying on the trail, each unlocking its colour in the Workshop (docs/features/stoke.md
// "Finds"; boardstyle.js unlocks). Pure: no three.js, no DOM (tests/finds.test.mjs); world/findmeshes.js draws them.
//
// The owner: "I like the idea of having to find railguard and bumpers that are different colors to unlock those colors in
// the workshop though!  It gives a reason to go down the side trails.  Maybe behind a cabin and what not as well."; then
// "you can make 2 standard colors available to start for both rail guards and bumpers and then you find the rest.  have
// one guard and one bumper like 200m into the trail so people see you can find them."
//
// One find per locked colour per part (boardstyle.js LOCKABLE: 16 each, 32 in all). Each is laid from a place record the
// pickers already make (a cabin, a great lake's dock, a boulder garden, a trail split, a brush run, a ford, a steep drop,
// a mountain's lookout, a long bridge, the side trail, the start), never by sampling the ground for a spot, so its id and
// position are fixed: the same every ride, on every device. The owner: "don't put two findables behind the same cabin.
// Want to spread things out more": one find a cabin, and no two under 400 m apart (SPOTS below); then "The lime bumpers came way to close to the first found item. Need to space these finds out so it takes a while to find them all" (the main trail's are 920 m apart at the least). Nothing of the world moves for them: they are no collider, no ground, no obstacle. Only on the endless
// trail (none on the Sidewinder course, in the tutorial's field or a trail-editor section, nor in a mushroom trip).

import { baseTrailX, baseTrailDX, trailCabins, trailGreatLakes, trailLongBridges, trailSteepDrops, placeAt, trailObstacles, tutorialSigns, getCourse, tutorialField } from './land.js';
import { trailBoulders, trailSplits, trailFords } from './slowplan.js';
import { trailBrush } from './brushplan.js';
import { trailSideTrails, sidePoint, sideObstacles, sideDrops, sideDestFinds } from './sidetrailplan.js';
import { trailTrips } from './tripplan.js';
import { PALETTE } from '../boardstyle.js';

export const REACH = 1.5; // m (flat) from the board to a find that picks it up
export const FIND_Z_MAX = 38000; // every find lies before this z (about 49 km of trail)

const HINTS = {
  start: 'Find it near the start',
  early: 'Find it on the first stretch of trail',
  side: 'Find it on a side trail',
  cabin: 'Behind a cabin',
  lake: "By a great lake's dock",
  boulders: 'After a boulder garden',
  gardenpre: 'Before a boulder garden',
  splitpre: 'Before a trail split',
  steep: 'At the foot of a steep drop',
  brush: 'After a run of tall brush',
  ford: 'Past a stream ford',
  lookout: 'At a mountain lookout',
  bridge: 'By a long bridge',
};
export const findHint = (kind) => HINTS[kind] || 'Out on the trail';

// [kind, which, part, colour name, z]: `which` names the anchor (see anchor() below); z is about where it lies (the find is
// laid out from its anchor only when the board comes within LAY_AHEAD of that: no picker runs ahead of the ride for it).
// The owner (2026-12-12): "The lime bumpers came way to close to the first found item. Need to space these finds out so it
// takes a while to find them all". Order: the start rail guard (about 200 m in), the first bumper well after it (about 800 m,
// on the main trail), the side trail's two, then 28 along the main trail, 1.2 km apart on average and never under 920 m
// (but across a mushroom trip), one per cabin, the kinds mixed (never the same twice running), guard and bumper alternating.
const SPOTS = [
  // The five destinations (sidetrailplan.js sideDestFinds) hold a colour each: per destination the same-part row nearest it
  // is dropped and its colour goes to the row that had the destination's (so the late rows stand: no long gaps).
  ['start', 0, 'rail', 'Orange', 190],
  ['early', 0, 'bumper', 'Lime', 805],
  ['side', 0, 'rail', 'Teal', 889],
  ['side', 1, 'bumper', 'Pink', 1011],
  ['steep', 3, 'rail', 'Red', 1723],
  ['lake', 7, 'bumper', 'Yellow', 3589],
  ['splitpre', 2, 'rail', 'Blue', 4994],
  ['steep', 11, 'bumper', 'Graphite', 6123],
  // ['lookout', 14, 'rail', 'Sky', 7276], (dropped: the nearest guard row to dest:pond (Lime rail))
  // ['gardenpre', 4, 'bumper', 'Coral', 8408], (dropped: the nearest bumper row to dest:camp (Orange bumper), 94 m from it)
  ['lake', 19, 'rail', 'Purple', 9828], // (Purple, not Forest: Forest guards are dest:bigfoot's)
  ['ford', 21, 'bumper', 'Sand', 10941],
  // ['cabin', '23L', 'rail', 'Copper', 11982], (dropped: the nearest guard row to dest:stones (Graphite rail), 213 m from it)
  ['steep', 24, 'bumper', 'Teal', 12906],
  ['ford', 27, 'rail', 'Pink', 14080],
  ['lake', 31, 'bumper', 'Mint', 16074],
  // ['splitpre', 8, 'rail', 'Purple', 17418], (dropped: the nearest guard row to dest:bigfoot (Forest rail))
  ['brush', 4, 'bumper', 'Plum', 18574],
  ['lookout', 38, 'rail', 'Yellow', 19761],
  // ['steep', 40, 'bumper', 'Orange', 21163], (dropped: the nearest bumper row to dest:bear (Red bumper))
  ['lake', 43, 'rail', 'Copper', 22310], // (Copper, not Graphite: Graphite guards are dest:stones')
  ['ford', 45, 'bumper', 'Blue', 23401],
  ['cabin', '47L', 'rail', 'Mint', 24443],
  ['steep', 49, 'bumper', 'Copper', 25567],
  ['splitpre', 12, 'rail', 'Sand', 26890],
  ['lake', 55, 'bumper', 'Coral', 28551], // (Coral, not Red: Red bumpers are dest:bear's)
  ['splitpre', 14, 'rail', 'Plum', 29928],
  ['bridge', '60b', 'bumper', 'Sky', 31297],
  ['ford', 63, 'rail', 'Coral', 32780],
  ['cabin', '65L', 'bumper', 'Forest', 33789],
  ['lookout', 68, 'rail', 'Sky', 35367], // (Sky, not Lime: Lime guards are dest:pond's)
  ['steep', 70, 'bumper', 'Purple', 36788],
];

const START_AT = [188, 800]; // trail parameter of the start rail guard (about 200 m of trail in) and of the first bumper (about 800 m in), slid off rocks and signs
const START_D = [0.35, -0.35]; // m to the side of the centre line: on the tread, one each side
const SIDE_U = [17.5, 165]; // m along the side trail (187.5 m long): its two as far apart as it allows (147.5 m)
const SIDE_D = [0.22, -0.22]; // m off its line: on the tread (its half width is 0.45)
const CABIN_BACK = 5.2; // m behind a cabin's middle (its back wall is 2.3 m behind; trees keep 8 m off)
const CABIN_SIDE = 2.2; // m to either side of its middle
const DOCK_BACK = 1.6; // m back from a dock's foot toward the trail
const DOCK_ALONG = 1.4; // m along the shore beside it
const PAST = 4; // m of trail past the end of a boulder garden or a long bridge's ramp
const BEFORE = 30; // m of trail before the start of a boulder garden's or a split's footprint (its plain lead is that long)
const FOOT = 5; // m of trail past the bottom of a steep drop (the ground there is level again)
const FORD_PAST = 8; // m of trail past a ford's riffle

/** The point d m to the +x side of the main trail at parameter s. */
function onTrail(s, d) {
  const dx = baseTrailDX(s);
  const inv = 1 / Math.sqrt(1 + dx * dx);
  return { x: baseTrailX(s) + inv * d, z: s - dx * inv * d };
}
/** Slide s forward until nothing in `near(s)` is within `gap` m: never dropped. */
function slide(s, ok) {
  for (let i = 0; i < 40; i++, s += 1) if (ok(s)) return s;
  return s;
}

function anchor(kind, which, i, zHint) {
  switch (kind) {
    case 'start':
    case 'early': { // (the first bumper: the main trail about 800 m in, in plain sight)
      const obs = trailObstacles(kind === 'start' ? 100 : 700, kind === 'start' ? 320 : 940);
      const signs = tutorialSigns();
      const s = slide(START_AT[kind === 'start' ? i : 1], (s) => obs.every((o) => Math.abs(o.z - s) > 3) && signs.every((g) => Math.abs(g.z - s) > 3));
      return { ...onTrail(s, START_D[i]), s };
    }
    case 'side': {
      const t = trailSideTrails(0, 4000)[0];
      if (!t) return null;
      const obs = sideObstacles(t.a - 5, t.b + 5);
      const drops = sideDrops(t.a - 5, t.b + 5);
      const p = {};
      let u = SIDE_U[which];
      for (let k = 0; k < 60; k++, u += 0.5) {
        sidePoint(t.trail, u, p);
        const clearOb = obs.every((o) => Math.hypot(o.x - p.x, o.z - p.z) > 1.6);
        const clearDrop = drops.every((d) => Math.abs(d.u - u) > 4);
        if (clearOb && clearDrop) break;
      }
      sidePoint(t.trail, u, p);
      const d = SIDE_D[which];
      // the line's left / right: across its heading (yaw from +z toward +x)
      return { x: p.x + Math.cos(p.yaw) * d, z: p.z - Math.sin(p.yaw) * d, s: p.z, u, side: t.i };
    }
    case 'cabin': {
      const k = parseInt(which, 10);
      const c = trailCabins(k * 520 - 300, k * 520 + 300).find((q) => q.k === k);
      if (!c) return null;
      const lx = which.endsWith('L') ? -CABIN_SIDE : CABIN_SIDE;
      const lz = -CABIN_BACK;
      const sn = Math.sin(c.yaw);
      const cs = Math.cos(c.yaw);
      return { x: c.cx + lx * cs + lz * sn, z: c.cz - lx * sn + lz * cs, s: c.s0 };
    }
    case 'lake': {
      const p = trailGreatLakes(which * 520 - 300, which * 520 + 300).find((q) => q.k === which);
      if (!p || !p.dock) return null;
      const d = p.dock;
      return { x: d.x - d.ux * DOCK_BACK + d.uz * DOCK_ALONG, z: d.z - d.uz * DOCK_BACK - d.ux * DOCK_ALONG, s: d.s };
    }
    case 'boulders':
    case 'gardenpre': {
      const g = trailBoulders(zHint - 400, zHint + 400).find((z) => z.g === which);
      if (!g) return null;
      const s = kind === 'boulders' ? g.b0 + PAST : g.a0 - BEFORE;
      return { ...onTrail(s, 0), s };
    }
    case 'splitpre': {
      const g = trailSplits(zHint - 400, zHint + 400).find((z) => z.g === which);
      if (!g) return null;
      const s = g.a0 - BEFORE;
      return { ...onTrail(s, 0), s };
    }
    case 'steep': {
      const d = trailSteepDrops(which * 520, (which + 1) * 520).find((q) => q.k === which);
      if (!d) return null;
      const s = d.end + FOOT;
      return { ...onTrail(s, 0), s };
    }
    case 'brush': {
      const b = trailBrush(zHint - 400, zHint + 400).find((q) => q.g === which);
      if (!b) return null;
      const s = b.b0 + PAST;
      return { ...onTrail(s, 0), s };
    }
    case 'ford': {
      const f = trailFords(which * 520 - 100, which * 520 + 100).find((q) => q.k === which);
      if (!f) return null;
      const s = f.s0 + f.half + FORD_PAST;
      return { ...onTrail(s, 0), s };
    }
    case 'lookout': {
      const p = placeAt(which);
      if (!p || p.type !== 'mountain') return null;
      return { x: p.lx, z: p.lz, s: p.lz };
    }
    case 'at': {
      // a find added by addFinds: at main trail parameter z, `across` m to the side of its centre line (+x side
      // positive), or at a world point (x, z) when x is given, or where its `at()` says (asked only now: a destination's)
      if (which.at) {
        const p = which.at();
        return p ? { x: p.x, z: p.z, s: which.z } : null;
      }
      if (Number.isFinite(which.x)) return { x: which.x, z: which.z, s: which.z };
      return { ...onTrail(which.z, which.across || 0), s: which.z };
    }
    case 'bridge': {
      const k = parseInt(which, 10);
      const b = trailLongBridges(k * 520 - 300, k * 520 + 300).find((q) => q.k === k);
      if (!b) return null;
      const s = which.endsWith('a') ? b.a - PAST : b.b + PAST;
      return { ...onTrail(s, 0), s };
    }
  }
  return null;
}

export const LAY_AHEAD = 700; // m of z: a find is laid out from its anchor when the board comes this near

let LIST = null;
const trips = () => trailTrips(0, FIND_Z_MAX + 2000);
/**
 * Every find, in order: { id, i, kind, part, hex, name, hint, zHint, laid (false until lay()), x, z, s (the main trail
 * parameter near it), u, side }. Ids, colours and hints are known at once; positions when laid.
 */
export function allFinds() {
  if (LIST) return LIST;
  LIST = SPOTS.map(([kind, which, part, name, zHint], i) => {
    const hex = PALETTE.find((p) => p.name === name).hex;
    return { id: `${kind}:${which}:${part}`, i, kind, which, part, hex, name, hint: findHint(kind), zHint, laid: false, gone: false, replaced: null, x: NaN, z: NaN, s: NaN, u: null, side: -1 };
  });
  addFinds(sideDestFinds()); // the destinations at the end of the long side trails (sidetrailplan.js, destplan.js)
  return LIST;
}
/**
 * One find per colour per part, whatever the table says: where an added find (addFinds: a destination's) has the colour
 * and part of a SPOTS one, the added one stands and the SPOTS one is dropped (`replaced` names the find that took its
 * colour; it is `gone` and never laid). Between two added finds of one colour the first added stands. Deterministic, so
 * a branch that re-spreads SPOTS and one that adds destinations merge without counting colours by hand.
 */
function dedupe(list) {
  const keep = new Map(); // part + hex -> the find that stands
  for (const f of list) if (f.kind === 'at' && !keep.has(f.part + f.hex)) keep.set(f.part + f.hex, f);
  for (const f of list) if (f.kind !== 'at' && !keep.has(f.part + f.hex)) keep.set(f.part + f.hex, f);
  for (const f of list) {
    const k = keep.get(f.part + f.hex);
    if (k === f) continue;
    f.replaced = k.id;
    f.laid = true;
    f.gone = true;
  }
}
/**
 * Add finds to the table (a later feature's destination scene, a side trail's end ...). Each spec:
 *   { id (unique, stable: say 'pond:1'), kind: 'guard' | 'bumper' (or part: 'rail' | 'bumper'), color (a PALETTE name or
 *     hex), z (main trail parameter), across (m to the side of the main trail's centre line, + toward +x; default 0)
 *     or x (a world x: then (x, z) is the point itself), hint (the Workshop's line: where to look) }.
 * The colour must be a locked one (boardstyle.js LOCKABLE); one find per colour per part stands (dedupe: an added one
 * replaces the SPOTS one). Call before the ride reaches it (at import time is best); a duplicate id is ignored. Returns the records added.
 */
export function addFinds(specs) {
  const list = allFinds();
  const added = [];
  for (const sp of specs) {
    if (!sp || list.some((f) => f.id === sp.id)) continue;
    const part = sp.part || (sp.kind === 'guard' ? 'rail' : sp.kind === 'bumper' ? 'bumper' : null);
    const pal = PALETTE.find((p) => p.name === sp.color || p.hex === String(sp.color).toLowerCase());
    if (!part || !pal || !Number.isFinite(sp.z)) throw new Error(`finds.js addFinds: a find needs id, kind guard | bumper, a palette colour and z (${JSON.stringify(sp)})`);
    const f = { id: String(sp.id), i: list.length, kind: 'at', which: { z: sp.z, across: sp.across || 0, x: sp.x, at: sp.at || null }, part, hex: pal.hex, name: pal.name, hint: sp.hint || findHint('at'), zHint: sp.z, laid: false, gone: false, replaced: null, x: NaN, z: NaN, s: NaN, u: null, side: -1 };
    list.push(f);
    added.push(f);
  }
  dedupe(list);
  return added;
}

/** Lay find f out from its anchor (once). A find whose anchor is missing, or that would lie in a mushroom trip, is `gone`. */
export function lay(f) {
  if (f.laid) return f;
  f.laid = true;
  const a = anchor(f.kind, f.which, typeof f.which === 'number' ? f.which : f.i, f.zHint);
  if (!a || trips().some((t) => a.z > t.a0 - 30 && a.z < t.e0 + 30)) {
    f.gone = true; // (never in a mushroom trip: tested, none is)
    return f;
  }
  f.x = a.x;
  f.z = a.z;
  f.s = a.s;
  f.u = a.u ?? null;
  f.side = a.side ?? -1;
  return f;
}
/** Every find laid out (tests, tools: runs every picker out to FIND_Z_MAX, a second or two). */
export const layAll = () => allFinds().map(lay);
/** May finds be here at all? The endless trail only: not the Sidewinder course nor the tutorial's field (a section: main.js). */
export const findsOn = () => getCourse() === 'endless' && tutorialField() === null;
/** The find for (part, hex) (the one that stands: never one a destination's replaced), or null. */
export const findFor = (part, hex) => allFinds().find((f) => f.part === part && f.hex === hex && !f.replaced) || null;
/** The hint for a locked colour of `part`: where its find lies. */
export const hintFor = (part, hex) => {
  const f = findFor(part, hex);
  return f ? f.hint : 'Out on the trail';
};
/** The finds (laid out) whose z hint is within `r` of z, into `out` (reused). */
export function findsNear(z, r, out) {
  out.length = 0;
  if (!findsOn()) return out;
  for (const f of allFinds()) {
    if (Math.abs(f.zHint - z) > r) continue;
    lay(f);
    if (!f.gone) out.push(f);
  }
  return out;
}

/**
 * The find within REACH of (x, z) not yet `taken(f)`, or null. Cheap: one z test per find (32) before anything else;
 * one is laid out only as the board comes within LAY_AHEAD of it.
 */
export function findAt(x, z, taken) {
  if (!findsOn()) return null;
  for (const f of allFinds()) {
    if (Math.abs(f.zHint - z) > LAY_AHEAD) continue;
    if (!f.laid) lay(f);
    if (f.gone) continue;
    const dz = f.z - z;
    if (dz > REACH || dz < -REACH) continue;
    const dx = f.x - x;
    if (dx * dx + dz * dz <= REACH * REACH && !taken(f)) return f;
  }
  return null;
}
