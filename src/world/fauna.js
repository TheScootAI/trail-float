// Wildlife: who lives where along the trail, and what each animal does about a rider.
//
// No three.js and no DOM here (tests/fauna.test.mjs runs it headless, like buddy.js);
// world/wildlife.js draws what this decides and main.js plays the sounds it asks for.
//
// SPAWNS are a pure function of the world: the trail is cut into SPAWN_CELL metres of z and
// each cell's seeded RNG says whether there is an encounter in it, of which species (by what
// the land is like there: meadow, forest, forest edge, mountainside) and where its animals
// stand. Nothing is kept globally: cells are woken as the rider comes within range and
// forgotten behind (a CellCache), so an animal you rode past is back at home if you return.
//
// BEHAVIOUR is a small state machine per animal:
//   idle    the species' own loop (a deer grazes, looks up, walks a few steps; a squirrel
//           scampers and freezes; a bear ambles and sniffs; a hawk circles)
//   alert   the player is within the species' alert radius: stop, head up, watch them
//   flee    within the spook radius (wider the faster the rider comes): away from the rider
//           AND away from the trail, steering round water, cabins and trunks
//   settle  far enough: slow down, look back, and that spot is home from now on
// A rabbit by the tread may `cross` ahead of a rider who is still far enough away; a squirrel
// runs to the nearest trunk on its own side and climbs it (`dash`, `climb`, `perch`,
// `descend`); a bear never runs unless you ride right at it: it rears up for a look and
// ambles off.
//
// Animals are NOT colliders and never block: nobody spawns nearer the centre line than its
// species' `minOff`, no step may take an animal into the tread's corridor (`keep`) except a
// crossing rabbit, and no fleeing step may bring it nearer the rider.
//
// Conventions as in physics.js: heading = (sin yaw, 0, cos yaw). Distances to the trail come
// from nearestTrail (on a mountain another leg of the trail can pass at the same z).

import { sideTrailAt, sideScenes } from './sidetrailplan.js';
import { sceneLayout } from './destplan.js'; // (the animals that live at a side trail's destination: tame, see _tame)
import { sectionSolid, nearestTrail, trailX, trailDX, groundHeight, waterAt, cabinDistance, treeDensity, relief, placeAt, PLACE_PERIOD, signDistance, landmarkDistance, landmarkOpen, dirtDistance, pumpCircuitAt, inLongSteep, inGrandHill, baseWorld, sectionCurved } from './land.js';
import { skillTimber } from './skillplan.js'; // (no animal is spawned at a skills feature: skillplan.js keeps its features off them)
import { inBrush } from './brushplan.js';
import { inSlow } from './slowplan.js';
import { tripAt } from './tripplan.js'; // (the mushroom trip: read through tripMood below, and nowhere else)
import { clamp, damp, hash2i, makeRng, wrapAngle, CellCache } from '../util.js';

export const SPAWN_CELL = 40; // m of z per spawn cell
export const START_CLEAR = 140; // nobody in the first metres of trail: that stretch is the tutorial signs'
const WATER_CLEAR = 3; // m from a shore at spawn
const CABIN_CLEAR = 14; // m from the middle of a cabin
const LOOKOUT_CLEAR = 16; // m from a mountain's lookout
const SLOPE_MAX = 0.5; // nobody is put to stand on anything steeper (rise over run)
const ENCOUNTER = 0.26; // chance of an encounter per cell at full density
const MEADOW_MORE = 1.7; // a meadow is where you look up and see deer: more goes on there
const BEAR = 0.032; // chance per cell that a bear is tried for (most tries find no good hillside)
const HAWK = 0.3; // chance per cell of open country that a bird of prey circles over it
const SEED = 48698;

/**
 * minOff / maxOff: metres from the centre line an animal may be put. keep: the corridor it
 * will not step into. alert / spook: radii (m) from the PLAYER (see _threat). walk / run: m/s. stride: metres per gait
 * cycle [walking, running]. turn: rad/s when frightened. safe: how far from the rider it runs.
 */
export const SPECIES = {
  deer: { minOff: 6, maxOff: 21, keep: 3.2, alert: 34, spook: 17, walk: 1.0, run: 9.5, stride: [1.5, 4.2], turn: 6, safe: 46, radius: 0.45, group: [1, 3], spread: 5, wander: 9 },
  bear: { minOff: 15, maxOff: 30, keep: 9, alert: 37, spook: 12, walk: 0.8, run: 2.3, stride: [1.7, 2.3], turn: 2.2, safe: 60, radius: 0.7, group: [1, 1], spread: 0, wander: 10 },
  squirrel: { minOff: 1.7, maxOff: 4.5, keep: 1.4, alert: 16, spook: 9.5, walk: 2.4, run: 5.4, stride: [0.5, 0.7], turn: 14, safe: 16, radius: 0.12, group: [1, 2], spread: 3, wander: 5 },
  rabbit: { minOff: 1.9, maxOff: 4.2, keep: 1.5, alert: 24, spook: 15, walk: 1.2, run: 7.2, stride: [0.7, 1.5], turn: 14, safe: 14, radius: 0.15, group: [1, 1], spread: 0, wander: 3 },
  fox: { minOff: 5, maxOff: 14, keep: 2.6, alert: 30, spook: 13, walk: 2.3, run: 8.2, stride: [1.0, 2.2], turn: 8, safe: 38, radius: 0.25, group: [1, 1], spread: 0, wander: 20 },
  turkey: { minOff: 4.5, maxOff: 14, keep: 2.4, alert: 24, spook: 11.5, walk: 0.7, run: 5.6, stride: [0.55, 1.1], turn: 8, safe: 26, radius: 0.3, group: [2, 4], spread: 3.2, wander: 7 },
  hawk: { minOff: 0, maxOff: 24, keep: 0, alert: 0, spook: 0, walk: 9, run: 9, stride: [1, 1], turn: 1, safe: 0, radius: 0.5, group: [1, 1], spread: 0, wander: 0 },
};

// The idle loop of each species: [state, least seconds, most seconds, weight]. What a state
// means (head down, walking, upright) is in IDLE_KIND.
const IDLE = {
  deer: [['graze', 4, 10, 5], ['look', 1.5, 4, 3], ['walk', 2, 5, 2]],
  bear: [['amble', 5, 11, 5], ['sniff', 3, 6, 3], ['look', 2, 4, 1], ['rear', 3, 4.5, 0.6]],
  squirrel: [['sit', 0.5, 1.8, 4], ['scamper', 0.4, 1.1, 5], ['dig', 0.8, 2, 2]],
  rabbit: [['sit', 2, 6, 5], ['nibble', 2, 5, 4], ['hop', 0.5, 1.2, 1.5]],
  fox: [['trot', 3, 7, 5], ['look', 1.2, 3, 3], ['sniff', 1.5, 3, 2]],
  turkey: [['peck', 2, 5, 5], ['walk', 2, 5, 4], ['look', 1, 2.5, 2]],
  bigfoot: [['stand', 3, 7, 5], ['look', 2, 4, 3], ['amble', 2, 4, 1]],
};
// [head down 0..1, speed as a fraction of `walk`, upright 0..1]
const IDLE_KIND = {
  graze: [1, 0, 0], look: [0, 0, 0], walk: [0, 1, 0], amble: [0.25, 1, 0], sniff: [1, 0, 0], rear: [0, 0, 1],
  stand: [0, 0, 0], sit: [0, 0, 1], scamper: [0.3, 1, 0], dig: [1, 0, 0], nibble: [1, 0, 0], hop: [0, 1, 0], trot: [0.15, 1, 0], peck: [1, 0.25, 0],
};

const _nt = { s: 0, d: 0 };
const _blk = { s: 0, d: 0 };
const _hit = { nx: 0, nz: 0, depth: 0 };
const _trunk = { x: 0, z: 0, r: 0 };
const placeNear = (z) => placeAt(Math.round(z / PLACE_PERIOD));

/**
 * True where no animal may stand at spawn: the start of the trail, water and its shore, a
 * cabin's yard, a mountain's lookout. ONE predicate: anything else that is built on the land
 * (a landmark's footprint) is added here and nowhere else.
 */
export function blocked(x, z) {
  if (z < START_CLEAR) return true;
  if (waterAt(x, z) < WATER_CLEAR) return true;
  if (cabinDistance(x, z) < CABIN_CLEAR) return true;
  if (landmarkDistance(x, z) < 5 || landmarkOpen(x, z) < 0.6) return true; // not in a landmark's yard, nor under a power line's cut
  // nor in or beside a pump track's circuit (its oval, its infield, its spur), nor on a berm's wall
  if (pumpCircuitAt(x, z, 8) || dirtDistance(x, z, nearestTrail(x, z, _blk)) < 0.05) return true;
  if (sideTrailAt(x, z, 3)) return true; // nor on or beside a side trail (sidetrailplan.js)
  if (inLongSteep(_blk.s, _blk.d, 10)) return true; // nor in a long steep's gully (its run-up, face and run-out)
  if (inGrandHill(_blk.s, _blk.d, 14)) return true; // nor on a grand hill's line (the open hillside either side is theirs)
  if (inBrush(x, z, 4)) return true; // nor in a brush run's bushes (brushplan.js)
  if (inSlow(x, z, 4)) return true; // nor in a boulder garden, a trail split or a ford (slowplan.js)
  const p = placeNear(z);
  if (p && p.type === 'mountain' && Math.hypot(x - p.lx, z - p.lz) < LOOKOUT_CLEAR) return true;
  return false;
}
/** The same for a step an animal is about to take: tighter, it only has to stay out. */
function noGo(x, z) {
  if (waterAt(x, z) < 1.4) return true;
  if (cabinDistance(x, z) < 8.5) return true;
  if (landmarkDistance(x, z) < 2.5) return true;
  if (skillTimber(x, z) < 1.5) return true; // nor onto a skills feature's timber
  if (pumpCircuitAt(x, z, 2)) return true; // people are lapping in there
  if (sideTrailAt(x, z, 1.5)) return true; // nor onto a side trail's tread
  const p = placeNear(z);
  if (p && p.type === 'mountain' && Math.hypot(x - p.lx, z - p.lz) < 9) return true;
  return false;
}
function slopeAt(x, z) {
  const h = groundHeight(x, z);
  return Math.hypot(groundHeight(x + 1, z) - h, groundHeight(x, z + 1) - h);
}
function pick(rng, list) {
  let total = 0;
  for (let i = 1; i < list.length; i += 2) total += list[i];
  let r = rng() * total;
  for (let i = 0; i < list.length; i += 2) {
    r -= list[i + 1];
    if (r <= 0) return list[i];
  }
  return list[0];
}

/** What the land is like where the trail passes z: 'meadow' | 'open' | 'edge' | 'forest' | 'mountain'. */
export function habitat(z) {
  const x = trailX(z);
  const p = placeNear(z);
  if (p && p.type === 'meadow' && Math.abs(z - p.s0) < p.half + 15) return 'meadow';
  if (relief(x, z) > 4) return 'mountain';
  // tree cover either side of the tread, a little way off
  const dx = trailDX(z);
  const inv = 1 / Math.sqrt(1 + dx * dx);
  const a = treeDensity(x + inv * 12, z - dx * inv * 12);
  const b = treeDensity(x - inv * 12, z + dx * inv * 12);
  const lo = Math.min(a, b);
  const hi = Math.max(a, b);
  if (hi < 0.3) return 'open';
  if (lo < 0.45) return 'edge';
  return 'forest';
}
const WHO = {
  meadow: ['deer', 7, 'turkey', 2, 'rabbit', 2.5, 'fox', 2],
  open: ['deer', 4, 'rabbit', 3, 'turkey', 2, 'fox', 2],
  edge: ['deer', 6, 'squirrel', 3, 'rabbit', 2.5, 'fox', 2, 'turkey', 1.3],
  forest: ['squirrel', 6, 'deer', 2.6, 'rabbit', 2.5, 'fox', 1.7, 'turkey', 0.8],
  mountain: ['deer', 4, 'rabbit', 2.5, 'fox', 2, 'squirrel', 1],
};

/** A spot `off` metres to one side of the trail at parameter s, or null if nobody may stand there. */
function spotBeside(s, off, species, out, minOff) {
  const sp = speciesOf(species);
  const dx = trailDX(s);
  const inv = 1 / Math.sqrt(1 + dx * dx);
  return spotAt(trailX(s) + inv * off, s - dx * inv * off, sp, species, out, minOff);
}
function spotAt(x, z, sp, species, out, minOff = sp.minOff) {
  if (blocked(x, z)) return null;
  nearestTrail(x, z, _nt);
  if (Math.abs(_nt.d) < minOff * 0.9) return null; // (another leg of a switchback, or the inside of a bend)
  if (species !== 'hawk') {
    if (slopeAt(x, z) > SLOPE_MAX) return null;
    if (signDistance(x, z) < 1.6) return null;
    if (species === 'squirrel' && treeDensity(x, z) < 0.3) return null; // a squirrel wants a tree to go up
  }
  out.x = x;
  out.z = z;
  out.side = _nt.d < 0 ? -1 : 1;
  return out;
}

const spawnCells = new Map();
/**
 * Everything that lives in spawn cell k (z from k * SPAWN_CELL), at full density: a list of
 * { id, species, x, z, yaw, rank, herd, buck, size, seed } (a hawk also has cx, cz, r, alt).
 * `rank` is 0..1: a preset with density q keeps the spawns with rank < q, so a lower preset's
 * animals are a subset of a higher one's. Read-only.
 */
export const faunaCell = (k) => spawnCells.get(k) || baseWorld(() => makeFaunaCell(k)); // (made on the base world: skillplan.js's picker reads them, land.js "Sections")
function makeFaunaCell(k) {
  let list = [];
  spawnCells.set(k, list);
  if (spawnCells.size > 256) spawnCells.delete(spawnCells.keys().next().value);
  if ((k + 1) * SPAWN_CELL <= START_CLEAR) return list;
  // (three streams, so tuning how often one kind turns up does not move the others)
  let rng = makeRng(hash2i(k, 7331, SEED));
  const z0 = k * SPAWN_CELL;
  const spot = { x: 0, z: 0, side: 1 };
  const add = (species, at, rank, herd, extra) => {
    const a = { id: k * 16 + list.length, species, x: at.x, z: at.z, side: at.side, yaw: rng() * Math.PI * 2, rank, herd, buck: false, size: 0.92 + rng() * 0.16, seed: (rng() * 4294967296) >>> 0, ...extra };
    list.push(a);
    return a;
  };

  // --- the ordinary encounter
  const zc = z0 + rng() * SPAWN_CELL;
  const here = habitat(zc);
  const roll = rng() / (ENCOUNTER * (here === 'meadow' ? MEADOW_MORE : 1));
  const side = rng() < 0.5 ? -1 : 1;
  if (roll < 1) {
    const species = pick(rng, WHO[here]);
    const sp = SPECIES[species];
    let lead = null;
    for (let i = 0; i < 6 && !lead; i++) {
      const off = sp.minOff + (sp.maxOff - sp.minOff) * Math.pow(rng(), 1.4); // more of them near than far
      lead = spotBeside(zc + (i ? (rng() - 0.5) * 16 : 0), (i < 3 ? side : -side) * off, species, spot);
    }
    if (lead) {
      const n = sp.group[0] + Math.floor(rng() * (sp.group[1] - sp.group[0] + 1));
      const first = add(species, lead, roll, 0);
      if (species === 'deer') first.buck = rng() < 0.3; // the odd buck; the rest of a group are does
      if (first.buck) first.size *= 1.1;
      for (let i = 1; i < n; i++) {
        for (let t = 0; t < 4; t++) {
          const ang = rng() * Math.PI * 2;
          const r = sp.spread * (0.45 + 0.55 * rng());
          if (spotAt(first.x + Math.sin(ang) * r, first.z + Math.cos(ang) * r, sp, species, spot)) {
            add(species, spot, roll, 0);
            break;
          }
        }
      }
    }
  }

  rng = makeRng(hash2i(k, 9151, SEED));
  // --- a bear: rare, well back from the trail, on the most open ground or the highest hillside of a few tries
  const broll = rng() / BEAR;
  const bz = z0 + rng() * SPAWN_CELL;
  if (broll < 1) {
    const sp = SPECIES.bear;
    let best = null;
    let bestScore = -Infinity;
    for (let i = 0; i < 6; i++) {
      const off = (rng() < 0.5 ? -1 : 1) * (sp.minOff + (sp.maxOff - sp.minOff) * rng());
      const at = spotBeside(bz + (rng() - 0.5) * 30, off, 'bear', spot);
      if (!at) continue;
      // somewhere it can be seen from the trail: little forest about, or up a slope
      const score = -treeDensity(at.x, at.z) + Math.min(1, relief(at.x, at.z) / 12) + 0.3 * slopeAt(at.x, at.z);
      if (score > bestScore) {
        bestScore = score;
        best = { x: at.x, z: at.z, side: at.side };
      }
    }
    if (best && bestScore > -0.62) add('bear', best, broll, 1);
  }

  // --- a bird of prey circling over open country
  rng = makeRng(hash2i(k, 1237, SEED));
  const hroll = rng() / HAWK;
  const hz = z0 + rng() * SPAWN_CELL;
  if (hroll < 1) {
    const r = 18 + rng() * 10;
    const off = (rng() - 0.5) * 30;
    const dx = trailDX(hz);
    const inv = 1 / Math.sqrt(1 + dx * dx);
    const cx = trailX(hz) + inv * off;
    const cz = hz - dx * inv * off;
    const hab = habitat(cz);
    // (low enough to be in the frame from 40 m off: the chase camera sees about 20 degrees above level)
    if (cz > START_CLEAR + 30 && (hab === 'meadow' || hab === 'open' || hab === 'mountain')) add('hawk', { x: cx + r, z: cz, side: 1 }, hroll, 2, { cx, cz, r, alt: 9 + rng() * 6, dir: rng() < 0.5 ? -1 : 1 });
  }
  return list;
}

// --- Bigfoot (the owner: "Add bigfoot as an animal") -------------------------------------
// The rare one: a glimpse, not an encounter. He is NOT in faunaCell / faunaBetween (skillplan.js
// and the tests read those: every other animal stays where it was, bit for bit). His own blocks
// of z, his own seeded stream: at most one candidate per BIGFOOT_BLOCK, put somewhere in the
// block's middle (BIGFOOT_SPAN), so two sightings are always at least (1 - span) of a block apart.
export const BIGFOOT_BLOCK = 2600; // m of z per block: one Bigfoot at most in each
export const BIGFOOT_CHANCE = 0.62; // chance a block has one (a spot must then be found)
export const BIGFOOT_SPAN = 0.5; // he stands in the middle half of his block
export const BIGFOOT_WAKE = 70; // m: never woken (put in the world) nearer the player than this
export const BIGFOOT_GONE = 70; // m: he may vanish once this far from the player AND out of view (wildlife.js)
const BIGFOOT_CROSS = 0.45; // share of sightings where he means to stride over the trail far ahead
const BIGFOOT_SEED = 108; // (picked from 60 tried: six in the first 31 km of z, three of them crossing, the first crossing at z 1795)

/** His numbers, as SPECIES has the others' (kept apart so loops over SPECIES do not expect him in every ride). */
export const RARE = {
  bigfoot: { minOff: 22, maxOff: 40, keep: 9, alert: 62, spook: 26, walk: 1.5, run: 5.5, stride: [1.9, 3.2], turn: 1.8, safe: 60, radius: 0.45, group: [1, 1], spread: 0, wander: 6, notice: 55, crossOff: [11, 15], clear: 22, margin: 1 },
};
const speciesOf = (name) => SPECIES[name] || RARE[name];

// --- The mushroom trip (the owner, 2026-12-08: "When they are on their trip there should be more animals and they
// should run along sise of them rather than away from them.  It is a good vibe trip!") ------------------------------
// docs/features/wildlife.md "On the trip". Where the trip's mood is 0 (everywhere but a trip) nothing below runs and
// every animal does what it always did, bit for bit. The extra animals are their own seeded stream per spawn cell
// (tripFaunaCell), never in faunaCell / faunaBetween (skillplan.js reads those: no skills feature moves).
/**
 * 0..1: how far the trip has taken hold at z (0 outside one; up across the entry band at the gate, down across the
 * exit band). THE ONE DOOR to tripplan.js: a rename there is a change to this line only.
 */
export const tripMood = (z) => tripAt(z);
// (then "And it needs like 10x the animals running along with us.": about 10 times the ordinary stream, and a herd
// running beside the riders the whole way through, not one or two)
export const TRIP_ENCOUNTER = 2.6; // extra encounters per cell where the mood is whole (the ordinary ENCOUNTER is 0.26 a cell: about 10 times as many animals)
const TRIP_TRIES = 6; // tries a cell, at TRIP_ENCOUNTER / TRIP_TRIES each: the encounters spread along the cell
const TRIP_WHO = ['deer', 8, 'rabbit', 3.5, 'fox', 3.5, 'turkey', 1, 'squirrel', 1]; // nothing scary: no bear (mostly the fast ones: a deer keeps up at 30 mph)
const TRIP_SEED = 61813;
export const PACE_MAX = 32; // animals running along at once
export const PACE_JOIN = 42; // m from the player within which one comes over to run along
export const PACE_LANE = [2, 4.8]; // m from the centre line a runner keeps (never nearer than PACE_LANE[0]: the tread is 0.8)
const PACE_ALONG = [-6, 26]; // m along the trail from the player: its place in the pack (+ ahead, where the camera looks)
export const PACE_WIDE = [0, 3, 6]; // m further out a runner swings to get round something on its side (a berm's wall) rather than peel off
const PACE_GAP = 2.2; // m between runners' centres the herd keeps (a deer is 1.6 m long)
const PACE_PUSH = 2.5; // 1/s: how hard two runners nearer than that ease apart
const PACE_PULL = 0.9; // 1/s: how hard it closes on its place
const PACE_LOST = 14; // m behind its place: it cannot keep up, and peels off
const PACE_STINT = [40, 90]; // s it runs along before it peels off, slows and watches you go
const PACE_REST = 30; // s before one that peeled off may come again
const COMPANY = new Set(['pace', 'peel', 'watch']);
// m/s a runner may go to keep up: near their real top speeds (deer and foxes 30 mph, a cottontail 25, a wild turkey
// about 19 on its feet, a grey squirrel 15). `run` in SPECIES is the everyday bolt from a rider, kept as it was.
export const PACE_TOP = { deer: 13.4, fox: 12.5, rabbit: 11, turkey: 8.5, squirrel: 6.7 };

const tripCells = new Map();
/**
 * The trip's extra animals in spawn cell k, whatever the mood (wake gates them by it: `gate` < tripMood(z)): the
 * same records as faunaCell's, ids from -1e6 down (no other animal's). A pure function of the world. Read-only.
 */
export const tripFaunaCell = (k) => tripCells.get(k) || baseWorld(() => makeTripCell(k));
function makeTripCell(k) {
  const list = [];
  tripCells.set(k, list);
  if (tripCells.size > 256) tripCells.delete(tripCells.keys().next().value);
  if ((k + 1) * SPAWN_CELL <= START_CLEAR) return list;
  const rng = makeRng(hash2i(k, 5521, TRIP_SEED));
  const spot = { x: 0, z: 0, side: 1 };
  for (let e = 0; e < TRIP_TRIES; e++) {
    const zc = k * SPAWN_CELL + ((e + rng()) * SPAWN_CELL) / TRIP_TRIES;
    const roll = rng() / (TRIP_ENCOUNTER / TRIP_TRIES);
    const gate = rng();
    const side = rng() < 0.5 ? -1 : 1;
    const species = pick(rng, TRIP_WHO);
    if (roll >= 1) continue;
    const sp = SPECIES[species];
    let lead = null;
    for (let i = 0; i < 6 && !lead; i++) {
      const off = sp.minOff + (sp.maxOff - sp.minOff) * Math.pow(rng(), 1.6);
      lead = spotBeside(zc + (i ? (rng() - 0.5) * 12 : 0), (i < 3 ? side : -side) * off, species, spot);
      if (lead && skillTimber(lead.x, lead.z) < 2) lead = null; // (not on a skills feature: skillplan.js knows only faunaCell's)
    }
    if (!lead) continue;
    const n = sp.group[0] + Math.floor(rng() * (sp.group[1] - sp.group[0] + 1));
    const herd = 10 + e;
    const at = [{ x: lead.x, z: lead.z, side: lead.side }];
    for (let i = 1; i < n; i++) {
      for (let t = 0; t < 4; t++) {
        const ang = rng() * Math.PI * 2;
        const r = sp.spread * (0.45 + 0.55 * rng());
        if (spotAt(at[0].x + Math.sin(ang) * r, at[0].z + Math.cos(ang) * r, sp, species, spot) && skillTimber(spot.x, spot.z) >= 2) {
          at.push({ x: spot.x, z: spot.z, side: spot.side });
          break;
        }
      }
    }
    for (const p of at) {
      list.push({ id: -1e6 - (k * 64 + list.length), species, x: p.x, z: p.z, side: p.side, yaw: rng() * Math.PI * 2, rank: roll, herd, buck: species === 'deer' && rng() < 0.3, size: 0.92 + rng() * 0.16, seed: (rng() * 4294967296) >>> 0, gate });
    }
  }
  return list;
}
/** Every extra trip animal with z in [z0, z1) that a preset of this density keeps and the trip's mood lets in now. */
export function tripFaunaBetween(z0, z1, density = 1, out = []) {
  for (let k = Math.floor(z0 / SPAWN_CELL) - 1; k * SPAWN_CELL < z1 + SPAWN_CELL; k++) {
    if (tripMood(k * SPAWN_CELL) <= 0 && tripMood((k + 1) * SPAWN_CELL) <= 0) continue;
    for (const a of tripFaunaCell(k)) if (a.rank < density && a.z >= z0 && a.z < z1 && a.gate < tripMood(a.z)) out.push(a);
  }
  return out;
}
/** A number 0..1 fixed by an animal's id and a salt (no draw from its rng). */
const idHash = (id, salt) => hash2i(Math.round(id), salt, TRIP_SEED) / 4294967296;

const bigBlocks = new Map();
/**
 * Bigfoot's spawn for block b (z from b * BIGFOOT_BLOCK), or null: { id, species: 'bigfoot',
 * x, z, side, yaw, rank, herd, size, seed, cross }. A pure function of the world. Read-only.
 */
export const bigfootBlock = (b) => (bigBlocks.has(b) ? bigBlocks.get(b) : baseWorld(() => makeBigfoot(b)));
function makeBigfoot(b) {
  let out = null;
  bigBlocks.set(b, out);
  if (bigBlocks.size > 64) bigBlocks.delete(bigBlocks.keys().next().value);
  const rng = makeRng(hash2i(b, 4441, BIGFOOT_SEED));
  const roll = rng() / BIGFOOT_CHANCE;
  const zc = (b + (1 - BIGFOOT_SPAN) / 2 + rng() * BIGFOOT_SPAN) * BIGFOOT_BLOCK;
  const cross = rng() < BIGFOOT_CROSS;
  const side = rng() < 0.5 ? -1 : 1;
  if (roll >= 1 || zc < START_CLEAR + 300) return out;
  const sp = RARE.bigfoot;
  const spot = { x: 0, z: 0, side: 1 };
  let best = null;
  let bestScore = -Infinity;
  let crossing = cross;
  for (let i = 0; i < 10; i++) {
    const zz = zc + (rng() - 0.5) * 60;
    const sd = i % 2 ? -side : side;
    // a crossing wants a plain stretch of trail (no other leg of a switchback near), both sides walkable
    const wantCross = crossing && i < 6 && habitat(zz) !== 'mountain';
    const off = wantCross ? sp.crossOff[0] + rng() * (sp.crossOff[1] - sp.crossOff[0]) : sp.minOff + rng() * (sp.maxOff - sp.minOff);
    const at = spotBeside(zz, sd * off, 'bigfoot', spot, wantCross ? sp.crossOff[0] : sp.minOff);
    if (!at) continue;
    // half hidden among trees: the more cover about him the better (the bear's score turned round)
    const score = treeDensity(at.x, at.z) - 0.4 * slopeAt(at.x, at.z) + (wantCross ? 1 : 0);
    if (score > bestScore) {
      bestScore = score;
      best = { x: at.x, z: at.z, side: at.side, cross: wantCross };
    }
  }
  if (!best || (!best.cross && treeDensity(best.x, best.z) < 0.25)) return out; // (no cover to stand in: no Bigfoot this block)
  out = { id: -1 - b, species: 'bigfoot', x: best.x, z: best.z, side: best.side, yaw: rng() * Math.PI * 2, rank: roll, herd: 3, buck: false, size: 0.96 + rng() * 0.08, seed: (rng() * 4294967296) >>> 0, cross: best.cross };
  bigBlocks.set(b, out);
  return out;
}

/** Every Bigfoot with z in [z0, z1) that a preset of this density keeps. */
export function bigfootBetween(z0, z1, density = 1, out = []) {
  for (let b = Math.floor(z0 / BIGFOOT_BLOCK); b * BIGFOOT_BLOCK < z1; b++) {
    const s = bigfootBlock(b);
    if (s && s.rank < density && s.z >= z0 && s.z < z1) out.push(s);
  }
  return out;
}

/** Every spawn with z in [z0, z1) that a preset of this density keeps. */
export function faunaBetween(z0, z1, density = 1, out = []) {
  for (let k = Math.floor(z0 / SPAWN_CELL) - 1; k * SPAWN_CELL < z1 + SPAWN_CELL; k++) {
    for (const a of faunaCell(k)) if (a.rank < density && a.z >= z0 && a.z < z1) out.push(a);
  }
  return out;
}

const STEER = [0, 0.45, -0.45, 0.95, -0.95, 1.5, -1.5, 2.2, -2.2];
const RUNNING = new Set(['flee', 'cross', 'dash']);

export class Fauna {
  /**
   * @param density 0..1 of the spawns kept (quality.js)
   * @param range   metres of z either side of the rider in which animals are awake
   * @param trees   optional { collide(x, z, radius, out), nearestTrunk(x, z, reach, out, accept) }: the forest
   */
  constructor({ density = 1, range = 120, trees = null } = {}) {
    this.density = density;
    this.range = range;
    this.trees = trees;
    this.cells = new CellCache((_, k) => this._wake(k), 28, 8);
    this.active = []; // the animals awake now (rebuilt every step)
    this.extra = []; // animals put down by hand (debug hook, tests)
    this.events = []; // what happened this step that can be heard: { type, species, x, z }
    this.time = 0;
    this.bigfoot = new Map(); // Bigfoot awake now, by id (his own blocks: bigfootBlock)
    this.gone = new Set(); // ids of Bigfoots who have vanished this ride: they do not come back
    this.pack = new Map(); // the trip's runners (and those who just peeled off), by id: kept awake wherever they run to
    this.ref = null; // the player on the trail this step, for the runners (_ref)
    this.residents = new Map(); // the animals living at a destination (destplan.js), awake now, by id
  }

  /**
   * Wake or sleep the animals that live at a side trail's destination (destplan.js sceneLayout animals: the pond's deer,
   * the bear in his berry bushes, Bigfoot at his cave). Tame: they keep to their own idle loop round home and only turn
   * their heads to a rider (_tame); never alert, never fleeing, never coming at anyone. Woken as their clearing comes
   * within range, as a cell's animals are.
   */
  _residents(me) {
    for (const [id, a] of this.residents) if (Math.abs(a.homeZ - me.z) > this.range + 40) this.residents.delete(id);
    for (const q of sideScenes(me.z - this.range, me.z + this.range)) {
      for (const s of sceneLayout(q).animals) {
        if (this.residents.has(s.id) || Math.abs(s.z - me.z) > this.range) continue;
        const a = this._make({ ...s, id: 4e9 + (s.seed >>> 0), side: 1, cx: s.x, cz: s.z, r: 16, alt: 14, dir: 1 }, { alarm: -1 }); // (an animal's id is a number: its pose and its coat's shade are hashed from it; the map keeps the name)
        a.resident = true;
        a.wander = s.wander;
        a.rank = 0;
        this.residents.set(s.id, a);
      }
    }
    for (const a of this.residents.values()) this.active.push(a);
  }

  /** A destination's animal (_residents): its idle loop round home, a look at a rider who comes near, nothing else. */
  _tame(a, dt) {
    if (a.state !== 'idle') this._idle(a);
    else if (a.t >= a.dur) this._idle(a);
    const kind = IDLE_KIND[a.sub] || IDLE_KIND.look;
    if (kind[1] > 0 && Math.hypot(a.homeX - a.x, a.homeZ - a.z) > a.wander) a.wantYaw = Math.atan2(a.homeX - a.x, a.homeZ - a.z); // (never far from home)
    let look = 0;
    if (kind[1] === 0 && a.dr < 30) look = clamp(wrapAngle(Math.atan2(-a.rx, -a.rz) - a.yaw), -1.2, 1.2); // (a glance at you, from where it stands)
    this._go(a, a.wantYaw, kind[1] * a.sp.walk, dt, 2.5);
    a.head = damp(a.head, kind[0], 4, dt);
    a.up = damp(a.up, kind[2], a.species === 'bear' ? 2.2 : 7, dt);
    a.look = damp(a.look, look, 5, dt);
    a.flag = damp(a.flag, 0, 8, dt);
  }

  /** Wake or sleep Bigfoot near the player. Never woken within BIGFOOT_WAKE of the player (no popping in). */
  _bigfoots(me) {
    const b0 = Math.floor((me.z - this.range) / BIGFOOT_BLOCK);
    const b1 = Math.floor((me.z + this.range) / BIGFOOT_BLOCK);
    for (const [id, a] of this.bigfoot) {
      if (Math.abs(a.homeZ - me.z) <= this.range + 40 && a.rank < this.density) continue;
      this.bigfoot.delete(id);
      if (a.state !== 'idle') this.gone.add(id); // (seen, and off into the woods: a glimpse is all you get)
    }
    for (let b = b0; b <= b1; b++) {
      const s = bigfootBlock(b);
      if (!s || s.rank >= this.density || this.gone.has(s.id) || this.bigfoot.has(s.id)) continue;
      if (Math.abs(s.z - me.z) > this.range) continue;
      if (sectionCurved(s.z, 30) || sectionSolid(s.x, s.z, 3)) continue;
      if (Math.hypot(s.x - me.x, s.z - me.z) < BIGFOOT_WAKE) {
        this.gone.add(s.id); // (the ride started beside him: he is not put down in view)
        continue;
      }
      const a = this._make(s, { alarm: -1 });
      a.cross = !!s.cross;
      a.rank = s.rank;
      this.bigfoot.set(s.id, a);
    }
    for (const a of this.bigfoot.values()) this.active.push(a);
  }

  /**
   * Bigfoot is out of sight (wildlife.js says so: not in the view) and far from the player: he is gone,
   * for the rest of this ride. Returns true if he went. A Bigfoot put down by hand stays.
   */
  vanish(a) {
    if (a.species !== 'bigfoot' || !a.away || a.dr < BIGFOOT_GONE || !this.bigfoot.has(a.id)) return false;
    this.bigfoot.delete(a.id);
    this.gone.add(a.id);
    return true;
  }

  _wake(k) {
    const list = [];
    const herds = new Map();
    for (const s of faunaCell(k)) {
      if (s.rank >= this.density) continue;
      if (sectionCurved(s.z, 30) || sectionSolid(s.x, s.z, 3)) continue; // (an editor section's curve moves the trail there: the animals' places are the base world's)
      let herd = herds.get(s.herd);
      if (!herd) herds.set(s.herd, (herd = { alarm: -1 }));
      list.push(this._make(s, herd));
    }
    if (tripMood(k * SPAWN_CELL) > 0 || tripMood((k + 1) * SPAWN_CELL) > 0) {
      // the trip's own extra animals, let in by the mood where each stands (so they thicken across the gate)
      for (const s of tripFaunaCell(k)) {
        if (s.rank >= this.density || s.gate >= tripMood(s.z)) continue;
        if (sectionCurved(s.z, 30) || sectionSolid(s.x, s.z, 3)) continue;
        let herd = herds.get(s.herd);
        if (!herd) herds.set(s.herd, (herd = { alarm: -1 }));
        list.push(this._make(s, herd));
      }
      for (const a of list) a.cellK = k; // (a runner is let go into this cell again: _packUp)
    }
    return list;
  }

  _make(s, herd) {
    const sp = speciesOf(s.species);
    const rng = makeRng(s.seed);
    const a = {
      id: s.id, species: s.species, sp, buck: !!s.buck, size: s.size, side: s.side || 1, herd, rng,
      x: s.x, z: s.z, y: 0, lift: 0, yaw: s.yaw, pitch: 0, roll: 0, v: 0,
      homeX: s.x, homeZ: s.z, wantYaw: s.yaw,
      state: 'idle', sub: '', t: 0, dur: 0, pin: false,
      phase: rng(), gallop: 0, head: 0, look: 0, up: 0, flag: 0, age: rng() * 100,
      dr: Infinity, rx: 0, rz: 1, rv: 0, closing: 0, ad: Infinity, fleeing: false, crossing: false,
      mode: 'ground', stand: false, pacing: false, trunk: null, ang: 0, climbTop: 0, spin: 1, lag: 0, calm: 0, reared: false,
      cx: s.cx, cz: s.cz, r: s.r, alt: s.alt, dir: s.dir || 1, bank: 0, flap: 0, cryIn: 6 + rng() * 20,
    };
    if (a.species === 'hawk') {
      a.mode = 'air';
      a.state = 'soar';
      a.ang = rng() * Math.PI * 2;
      a.y = groundHeight(a.cx, a.cz);
      this._hawk(a, 0);
    } else {
      a.y = groundHeight(a.x, a.z);
      nearestTrail(a.x, a.z, _nt);
      a.ad = Math.abs(_nt.d);
      this._idle(a);
      a.t = rng() * a.dur * 0.7; // (they are not all at the start of something as you arrive)
    }
    return a;
  }

  /**
   * Put an animal down by hand (the debug hook, and tests). opts: yaw, state (an idle state of
   * the species, or 'alert' | 'flee' | 'perch'), buck, pin (true: it keeps that state and ignores riders).
   */
  place(species, x, z, opts = {}) {
    const a = this._make({ id: 1e6 + this.extra.length, species, x, z, yaw: opts.yaw ?? 0, buck: opts.buck, size: opts.size ?? 1, seed: opts.seed ?? 12345 + this.extra.length * 977, side: 1, cx: x, cz: z, r: opts.r ?? 16, alt: opts.alt ?? 14, dir: 1 }, { alarm: -1 });
    a.pin = !!opts.pin;
    if (opts.state && species !== 'hawk') {
      if (IDLE_KIND[opts.state]) this._idle(a, opts.state);
      else this._set(a, opts.state);
      if (opts.state === 'flee') a.fleeing = true;
    }
    a.t = 0;
    this.extra.push(a);
    return a;
  }

  /**
   * Advance every animal near the riders. `riders` is a list of { x, z, vx, vz } (m, m/s):
   * the player first, then anyone riding along. Does nothing when dt is 0 (paused).
   */
  step(dt, riders) {
    this.events.length = 0;
    this.riders = riders;
    const me = riders[0];
    this.cells.tick++;
    this.active.length = 0;
    const k0 = Math.floor((me.z - this.range) / SPAWN_CELL);
    const k1 = Math.floor((me.z + this.range) / SPAWN_CELL);
    if (this.pack.size) {
      for (let k = k0; k <= k1; k++) for (const a of this.cells.get(0, k)) if (!this.pack.has(a.id)) this.active.push(a);
      this._packUp(me, k0, k1);
    } else for (let k = k0; k <= k1; k++) for (const a of this.cells.get(0, k)) this.active.push(a);
    this._bigfoots(me);
    this._residents(me);
    for (const a of this.extra) this.active.push(a);
    if (!(dt > 0)) return;
    dt = Math.min(dt, 0.1);
    this.time += dt;
    this.ref = null;
    for (const a of this.active) {
      this._threat(a, riders);
      a.age += dt;
      a.t += dt;
      if (a.resident) this._tame(a, dt);
      else if (a.mode === 'air') this._hawk(a, dt);
      else if (a.species === 'bigfoot') this._bigfoot(a, dt);
      else this._animal(a, dt);
    }
  }

  /**
   * The rider an animal minds is the PLAYER: how far, which way (rider -> animal), how fast, and
   * how fast they are closing. Friends ride 5 and 8.5 m ahead: keyed on whoever is nearest, a deer
   * bolted and a bear stood up a good 10 m further from the camera, too small to enjoy. The
   * friends still count where it is about getting out of the way (_mayCross).
   */
  _threat(a, riders) {
    const r = riders[0];
    const ex = a.x - r.x;
    const ez = a.z - r.z;
    const d = Math.hypot(ex, ez);
    const inv = 1 / (d || 1e-6);
    a.rx = ex * inv;
    a.rz = ez * inv;
    a.rv = Math.hypot(r.vx || 0, r.vz || 0);
    a.closing = (r.vx || 0) * a.rx + (r.vz || 0) * a.rz;
    a.dr = d;
  }

  _set(a, state) {
    a.state = state;
    a.t = 0;
    a.fleeing = state === 'flee' || state === 'cross' || state === 'dash';
    a.crossing = state === 'cross';
  }

  /** Begin an idle state: the one named, or the next in the species' loop. */
  _idle(a, sub) {
    const table = IDLE[a.species];
    let row = sub && table.find((r) => r[0] === sub);
    if (!row) {
      let total = 0;
      for (const r of table) if (r[0] !== a.sub) total += r[3];
      let pickAt = a.rng() * total;
      for (const r of table) {
        if (r[0] === a.sub) continue;
        row = r;
        pickAt -= r[3];
        if (pickAt <= 0) break;
      }
    }
    this._set(a, 'idle');
    a.sub = row ? row[0] : sub;
    a.dur = row ? row[1] + a.rng() * (row[2] - row[1]) : 3;
    const kind = IDLE_KIND[a.sub] || IDLE_KIND.look;
    if (kind[1] > 0) {
      // somewhere to walk: back toward home if it has strayed, along the trail for the ones
      // that work its edge, anywhere otherwise
      const hx = a.homeX - a.x;
      const hz = a.homeZ - a.z;
      if (Math.hypot(hx, hz) > (a.wander ?? a.sp.wander)) a.wantYaw = Math.atan2(hx, hz) + (a.rng() - 0.5) * 0.8;
      else if (a.species === 'squirrel' || a.species === 'fox') {
        nearestTrail(a.x, a.z, _nt);
        a.wantYaw = Math.atan(trailDX(_nt.s)) + (a.rng() < 0.5 ? Math.PI : 0) + (a.rng() - 0.5) * 0.9;
      } else a.wantYaw = a.yaw + (a.rng() - 0.5) * 2.6;
    }
  }

  _animal(a, dt) {
    if (!a.pin && a.mode === 'ground' && ((a.mood = tripMood(a.z)) > 0 || COMPANY.has(a.state))) return this._trip(a, dt);
    const sp = a.sp;
    const pinned = a.pin;
    // a faster rider is heard from further off
    const loud = clamp(0.72 + a.rv * 0.06, 0.72, 1.35);
    const spookR = sp.spook * loud;
    let wantV = 0;
    let wantYaw = a.yaw;
    let head = 0;
    let up = 0;
    let look = 0;
    let turn = 2.5;
    let flag = 0;
    const toRider = Math.atan2(-a.rx, -a.rz);

    if (a.state === 'idle') {
      const kind = IDLE_KIND[a.sub] || IDLE_KIND.look;
      head = kind[0];
      up = kind[2];
      wantV = kind[1] * sp.walk;
      wantYaw = a.wantYaw;
      if (a.species === 'squirrel' && a.sub === 'scamper') turn = 9;
      if (!pinned) {
        if (a.herd.alarm >= 0 && this.time - a.herd.alarm < 3) {
          // one of the group has bolted: the rest go a moment later
          if (a.lag <= 0) a.lag = 0.08 + a.rng() * 0.3;
          else if ((a.lag -= dt) <= 0) this._spook(a, false);
        } else if (a.dr < spookR) this._spook(a, true);
        else if (a.dr < sp.alert && a.calm <= 0) {
          this._set(a, 'alert');
          a.dur = 3 + a.rng() * 3;
          a.stand = a.species === 'bear' && !a.reared;
          if (a.stand) {
            a.reared = true;
            this.events.push({ type: 'huff', species: 'bear', x: a.x, z: a.z });
          }
        } else if (a.t >= a.dur) this._idle(a);
        a.calm -= dt;
      }
    } else if (a.state === 'alert') {
      // stock still, watching the rider; a bear stands up for a better look, the first time
      look = clamp(wrapAngle(toRider - a.yaw), -1.5, 1.5);
      if (a.species === 'bear') {
        up = a.stand && a.t < 3.6 ? 1 : 0;
        wantYaw = toRider;
        turn = 1.2;
        look = clamp(look, -0.5, 0.5);
      } else if (a.species === 'squirrel' || a.species === 'rabbit') up = 1;
      if (!pinned) {
        if (a.dr < spookR || (a.herd.alarm >= 0 && this.time - a.herd.alarm < 3)) this._spook(a, a.dr < spookR);
        else if (a.species === 'bear' && a.t > 4.2) {
          // seen enough: it ambles off (never toward you)
          this._set(a, 'flee');
          a.dur = 0;
        } else if (a.dr > sp.alert * 1.15 || a.t > a.dur + 6) {
          a.calm = a.dr > sp.alert ? 0 : 6; // a rider who stopped to watch: go back to grazing for a while
          this._idle(a);
        }
      }
    } else if (a.state === 'flee' || a.state === 'cross') {
      flag = 1;
      turn = sp.turn;
      // away from the rider and away from the trail at once (the trail is where riders come from)
      nearestTrail(a.x, a.z, _nt);
      const tdx = trailDX(_nt.s);
      const inv = 1 / Math.sqrt(1 + tdx * tdx);
      const sd = _nt.d < 0 ? -1 : 1;
      if (a.state === 'cross') {
        // over the tread to the other side, and on up the trail the way the rider is heading
        const fwd = a.crossFwd;
        wantYaw = Math.atan2(-a.crossSide * inv + tdx * inv * fwd * 0.55, a.crossSide * tdx * inv + inv * fwd * 0.55);
        wantV = sp.run;
        if (!pinned && sd === -a.crossSide && Math.abs(_nt.d) > 2.6) this._set(a, 'flee');
        else if (!pinned && a.t > 4) this._set(a, 'flee');
      } else {
        const near = clamp(1.4 - a.dr / 30, 0.25, 1); // the rider matters less the further off they are
        wantYaw = Math.atan2(a.rx * near + sd * inv * 0.9, a.rz * near - sd * tdx * inv * 0.9);
        const bear = a.species === 'bear';
        wantV = bear ? (a.dr < 10 ? 5.5 : sp.run) : sp.run;
        if (a.species === 'squirrel' && a.trunk) {
          // a squirrel makes for its tree
          wantYaw = Math.atan2(a.trunk.x - a.x, a.trunk.z - a.z);
          if (Math.hypot(a.trunk.x - a.x, a.trunk.z - a.z) < a.trunk.r + 0.3 && !pinned) {
            this._set(a, 'climb');
            a.mode = 'trunk';
            a.ang = Math.atan2(a.x - a.trunk.x, a.z - a.trunk.z);
            a.spin = a.rng() < 0.5 ? -1 : 1;
            a.climbTop = 2.6 + a.rng() * 2.2;
            a.v = 0;
            return this._onTrunk(a, dt);
          }
        }
        if (!pinned && ((a.dr > sp.safe && a.t > 1.5) || a.t > (bear ? 30 : 11))) {
          this._set(a, 'settle');
          a.dur = 2.5 + a.rng() * 2;
        }
      }
    } else if (a.state === 'settle') {
      // slowing, looking back at what frightened it; here is home now
      look = clamp(wrapAngle(toRider - a.yaw), -1.5, 1.5);
      wantV = a.t < 1 ? sp.walk : 0;
      flag = a.t < 1 ? 0.5 : 0;
      if (!pinned) {
        if (a.dr < spookR * 0.9) this._spook(a, false);
        else if (a.t > a.dur) {
          a.homeX = a.x;
          a.homeZ = a.z;
          a.calm = 4;
          a.herd.alarm = -1;
          this._idle(a);
        }
      }
    } else if (a.mode === 'trunk') {
      return this._onTrunk(a, dt);
    }

    this._go(a, wantYaw, wantV, dt, turn);
    a.head = damp(a.head, head, 4, dt);
    a.up = damp(a.up, up, a.species === 'bear' ? 2.2 : 7, dt);
    a.look = damp(a.look, look, 5, dt);
    a.flag = damp(a.flag, flag, 8, dt);
  }

  /**
   * The runners are kept awake wherever they run to (their home cell may be out of range by now), and let go once they
   * are back to their own business: into the cell that still holds them, or far behind and out of sight.
   */
  _packUp(me, k0, k1) {
    for (const [id, a] of this.pack) {
      if (!COMPANY.has(a.state) || a.mood <= 0) {
        const home = this.cells.peek(0, a.cellK);
        const housed = a.cellK >= k0 && a.cellK <= k1 && home && home.includes(a); // (its cell is awake and holds it)
        if (housed || Math.hypot(a.x - me.x, a.z - me.z) > 80) {
          this.pack.delete(id);
          a.pacing = false;
          if (!housed) continue; // (far behind, out of sight: gone; its cell's own copy is at home if it is woken again)
        }
      }
      this.active.push(a); // (the cell loop skipped it this step)
    }
  }

  /** The player on the trail, once a step: trail parameter, the way they ride it (either way), their velocity. */
  _ref() {
    if (this.ref) return this.ref;
    const r = this.riders[0];
    nearestTrail(r.x, r.z, _blk);
    const dx = trailDX(_blk.s);
    const inv = 1 / Math.sqrt(1 + dx * dx);
    const vx = r.vx || 0;
    const vz = r.vz || 0;
    const vt = vx * dx * inv + vz * inv;
    if (Math.abs(vt) > 0.3) this.lastDir = vt < 0 ? -1 : 1;
    const dir = this.lastDir || 1;
    let n = 0;
    for (const a of this.pack.values()) if (a.state === 'pace') n++;
    this.ref = { s: _blk.s, inv, dir, fx: dx * inv * dir, fz: inv * dir, vx, vz, v: Math.hypot(vx, vz), n };
    return this.ref;
  }

  /**
   * On the trip: nobody is frightened. An animal goes about its business, looks up at the riders going by, and when
   * the player comes near (riding, and no faster than it can run) it comes over to the trail and runs along beside
   * them, PACE_LANE metres out on its own side, a little ahead or behind, at their speed up to its own top speed;
   * after a stint, or as the trip lets go of the world, or when it cannot keep up, it peels off, slows, stops and
   * watches them go. A bear only watches. No sound, no raised tail (that is the alarm), never on the tread.
   */
  _trip(a, dt) {
    const sp = a.sp;
    const mood = a.mood;
    const P = this._ref();
    const toRider = Math.atan2(-a.rx, -a.rz);
    let wantV = 0;
    let wantYaw = a.yaw;
    let head = 0;
    let up = 0;
    let look = 0;
    let turn = 2.5;
    if (a.joinAt === undefined) {
      a.joinAt = 0.08 + 0.84 * idHash(a.id, 1); // the mood at which this one comes (so they come one by one across the gate)
      a.along = PACE_ALONG[0] + (PACE_ALONG[1] - PACE_ALONG[0]) * idHash(a.id, 2);
      const lane0 = Math.max(PACE_LANE[0], sp.keep + 0.5);
      a.lane = clamp(lane0 + Math.max(1.5, PACE_LANE[1] - lane0) * idHash(a.id, 3), PACE_LANE[0], PACE_LANE[1]); // (spread across the lane: a herd, not a file)
      a.stint = PACE_STINT[0] + (PACE_STINT[1] - PACE_STINT[0]) * idHash(a.id, 4);
      a.ran = 0;
    }
    if (mood <= 0) {
      // out of the trip (it ran out of the exit band): back to its own ways, calm a while
      a.pacing = false;
      a.calm = 6;
      this._idle(a);
      return this._animal(a, dt);
    }
    if (a.state !== 'idle' && !COMPANY.has(a.state)) {
      // frightened or crossing as the trip took hold: that is over (a squirrel on its trunk stays there)
      if (a.mode === 'trunk') return this._onTrunk(a, dt);
      this._idle(a);
    }
    const mayRun = sp !== SPECIES.bear && a.calm <= 0 && mood > a.joinAt && P.v > 2 && P.v < (PACE_TOP[a.species] || 0) * 1.05 && a.dr < PACE_JOIN && a.dr * (a.rx * P.fx + a.rz * P.fz) > -8; // (not one already left behind)

    if (a.state === 'idle') {
      const kind = IDLE_KIND[a.sub] || IDLE_KIND.look;
      head = kind[0];
      up = kind[2];
      wantV = kind[1] * sp.walk;
      wantYaw = a.wantYaw;
      if (mayRun && P.n < PACE_MAX && this._slot(a, P)) this._join(a, P);
      else if (a.dr < sp.alert * 0.8 && a.calm <= 0) {
        this._set(a, 'watch');
        a.dur = 3 + a.rng() * 3;
      } else if (a.t >= a.dur) this._idle(a);
      a.calm -= dt;
    } else if (a.state === 'watch') {
      // stock still (a bear too: it does not rear on the trip), watching the riders go by
      look = clamp(wrapAngle(toRider - a.yaw), -1.5, 1.5);
      if (a.species === 'squirrel' || a.species === 'rabbit') up = 1;
      if (sp === SPECIES.bear) {
        wantYaw = toRider;
        turn = 1.2;
        look = clamp(look, -0.5, 0.5);
      }
      if (a.pacing && a.ran < a.stint && mayRun && this._slot(a, P)) this._set(a, 'pace'); // (the player stopped, and goes on again)
      else if (a.t > a.dur && (!a.pacing || P.v > 2 || a.dr > PACE_JOIN)) {
        a.calm = a.pacing ? PACE_REST : 8;
        a.pacing = false;
        a.homeX = a.x;
        a.homeZ = a.z;
        this._idle(a);
      }
    } else if (a.state === 'pace') {
      a.ran += dt;
      const ok = this._slot(a, P);
      const ex = a.tx - a.x;
      const ez = a.tz - a.z;
      // room in the herd: eased apart from any runner nearer than PACE_GAP (they never pass through each other)
      let gx = 0;
      let gz = 0;
      for (const b of this.pack.values()) {
        if (b === a || b.state !== 'pace') continue;
        const bx = a.x - b.x;
        const bz = a.z - b.z;
        const d2 = bx * bx + bz * bz;
        if (d2 >= PACE_GAP * PACE_GAP) continue;
        const d = Math.sqrt(d2) || 1e-3;
        const push = (PACE_GAP - d) / d;
        gx += (d2 ? bx : idHash(a.id, 5) - 0.5) * push;
        gz += (d2 ? bz : 0.5 - idHash(a.id, 6)) * push;
      }
      const gAlong = gx * P.fx + gz * P.fz; // (mostly forward or back in the herd: out sideways only a little)
      gx = gAlong * P.fx + 0.3 * (gx - gAlong * P.fx);
      gz = gAlong * P.fz + 0.3 * (gz - gAlong * P.fz);
      const vx = P.vx + PACE_PULL * ex + PACE_PUSH * gx;
      const vz = P.vz + PACE_PULL * ez + PACE_PUSH * gz;
      wantV = Math.min(Math.hypot(vx, vz), PACE_TOP[a.species]);
      wantYaw = Math.atan2(vx, vz);
      turn = sp.turn;
      head = 0.1;
      const lost = ex * P.fx + ez * P.fz > PACE_LOST; // (its place is that far on ahead of it)
      if (P.v < 0.8) {
        this._set(a, 'watch'); // the player stopped: so does it, and waits
        a.dur = 4 + a.rng() * 4;
      } else if (!ok || lost || a.ran > a.stint || mood < a.joinAt * 0.8 || P.v > PACE_TOP[a.species] * 1.15) {
        a.ran = a.stint;
        this._set(a, 'peel');
      }
    } else if (a.state === 'peel') {
      // easing off: a few strides more, slowing, out from the trail a little
      nearestTrail(a.x, a.z, _nt);
      const tdx = trailDX(_nt.s);
      const inv = 1 / Math.sqrt(1 + tdx * tdx);
      const sd = _nt.d < 0 ? -1 : 1;
      const out = Math.atan2(P.fx + sd * inv * 0.5, P.fz - sd * tdx * inv * 0.5);
      wantYaw = a.yaw + clamp(wrapAngle(out - a.yaw), -0.6, 0.6);
      wantV = Math.max(0, a.v - PACE_TOP[a.species] * 0.6 * dt);
      turn = 1.5;
      if (a.v < 0.35 || a.t > 6) {
        this._set(a, 'watch');
        a.dur = 3 + a.rng() * 3;
      }
    }
    this._go(a, wantYaw, wantV, dt, turn);
    a.head = damp(a.head, head, 4, dt);
    a.up = damp(a.up, up, sp === SPECIES.bear ? 2.2 : 7, dt);
    a.look = damp(a.look, look, 5, dt);
    a.flag = damp(a.flag, 0, 8, dt);
  }

  /** Come over and run along: into the pack, on the side of the trail it is on. */
  _join(a, P) {
    this._set(a, 'pace');
    a.pacing = true;
    a.ran = 0;
    if (a.cellK === undefined) a.cellK = Math.floor(a.homeZ / SPAWN_CELL);
    this.pack.set(a.id, a);
    P.n++;
  }

  /**
   * Where its place beside the player is now (a.tx, a.tz), and whether that is ground it may be on: not blocked
   * (water, yards, gardens, brush, a long steep...), and beside THIS leg of the trail (not over on a switchback's next).
   * Asked of the ground four times a second; between, the place moves with the player.
   */
  _slot(a, P) {
    const s1 = P.s + P.dir * a.along * P.inv;
    const dx = trailDX(s1);
    const inv = 1 / Math.sqrt(1 + dx * dx);
    const sd = a.pacing && a.state !== 'idle' ? a.paceSide : (nearestTrail(a.x, a.z, _nt).d < 0 ? -1 : 1);
    if (!a.pacing || a.state === 'idle' || a.state === 'watch') a.paceSide = sd;
    const fresh = !(a.state === 'pace' && this.time - a.slotAt < 0.25);
    if (fresh) {
      // its own lane, or (a berm's wall, a bank in the way on its side) swung wide round it
      a.slotAt = this.time;
      a.slotOk = false;
      for (const w of PACE_WIDE) {
        const l = a.lane + w;
        const tx = trailX(s1) + inv * l * sd;
        const tz = s1 - dx * inv * l * sd;
        if (!blocked(tx, tz) && !noGo(tx, tz) && Math.abs(Math.abs(nearestTrail(tx, tz, _blk).d) - l) < 1.2 && Math.abs(_blk.s - s1) < 6) {
          a.wide = w;
          a.slotOk = true;
          break;
        }
        if (a.state !== 'pace') break; // (one only comes over to its own lane)
      }
      if (!a.slotOk) a.wide = 0;
    }
    const l = a.lane + (a.wide || 0);
    a.tx = trailX(s1) + inv * l * sd;
    a.tz = s1 - dx * inv * l * sd;
    return a.slotOk;
  }

  /**
   * Bigfoot: stands among the trees, sways, looks about. When the player comes into sight he
   * holds still for a look back at them, then walks off into the woods (lopes if they ride right
   * at him), glancing back once over his shoulder; never toward a rider, never onto the tread.
   * One who means to cross strides over the trail far ahead, only while every rider is far enough
   * away that he is over and gone before anyone gets there (_bigfootMayCross).
   */
  _bigfoot(a, dt) {
    const sp = a.sp;
    const pinned = a.pin;
    const toRider = Math.atan2(-a.rx, -a.rz);
    let wantV = 0;
    let wantYaw = a.yaw;
    let look = 0;
    let turn = sp.turn;
    if (a.state === 'idle') {
      const kind = IDLE_KIND[a.sub] || IDLE_KIND.look;
      wantV = kind[1] * sp.walk * 0.6;
      wantYaw = a.wantYaw;
      look = a.sub === 'look' ? 0.9 * Math.sin(a.t * 0.9 + a.id) : 0.25 * Math.sin(a.age * 0.4 + a.id);
      if (!pinned) {
        if (a.cross && a.dr < sp.notice && this._bigfootMayCross(a)) this._set(a, 'cross');
        else if (a.dr < (a.cross ? sp.notice : sp.alert)) {
          // (one who means to cross waits for the rider to come near enough to see it, then crosses or slips away)
          this._set(a, 'alert');
          a.dur = 1.2 + a.rng() * 1.4;
        } else if (a.t >= a.dur) this._idle(a);
      }
    } else if (a.state === 'alert') {
      // stock still, a long look at the rider
      look = clamp(wrapAngle(toRider - a.yaw), -1.2, 1.2);
      if (!pinned && (a.t > a.dur || a.dr < sp.spook)) this._set(a, 'flee');
    } else if (a.state === 'cross') {
      // over the tread, side-on to the rider, and on into the trees on the far side
      nearestTrail(a.x, a.z, _nt);
      const tdx = trailDX(_nt.s);
      const inv = 1 / Math.sqrt(1 + tdx * tdx);
      const fwd = a.crossFwd;
      wantYaw = Math.atan2(-a.crossSide * inv + tdx * inv * fwd * 0.2, a.crossSide * tdx * inv + inv * fwd * 0.2);
      wantV = sp.run;
      turn = 3;
      look = clamp(wrapAngle(toRider - a.yaw), -1.1, 1.1) * (a.t > 1.2 && a.t < 2.6 ? 1 : 0); // (the look over his shoulder, mid-stride)
      const sd = _nt.d < 0 ? -1 : 1;
      if (!pinned && ((sd === -a.crossSide && Math.abs(_nt.d) > sp.keep + 3) || a.t > 14)) this._set(a, 'flee');
    } else if (a.state === 'flee') {
      // away from the rider and away from the trail, at a walk (a lope if they come right at him)
      nearestTrail(a.x, a.z, _nt);
      const tdx = trailDX(_nt.s);
      const inv = 1 / Math.sqrt(1 + tdx * tdx);
      const sd = _nt.d < 0 ? -1 : 1;
      const near = clamp(1.4 - a.dr / 40, 0.25, 1);
      wantYaw = Math.atan2(a.rx * near + sd * inv * 1.1, a.rz * near - sd * tdx * inv * 1.1);
      wantV = a.dr < sp.spook ? sp.run : sp.walk;
      look = a.t > 1.5 && a.t < 3.2 ? clamp(wrapAngle(toRider - a.yaw), -1.3, 1.3) : 0;
      a.away = a.dr > sp.safe && a.t > 3; // far enough: he may vanish as soon as nobody is looking
    }
    this._go(a, wantYaw, wantV, dt, turn);
    a.look = damp(a.look, look, 3, dt);
    a.head = 0;
    a.up = 0;
    a.flag = 0;
  }

  /** May Bigfoot stride over the trail now? Only with every rider far off, or not coming, and the far side open. */
  _bigfootMayCross(a) {
    const sp = a.sp;
    nearestTrail(a.x, a.z, _nt);
    const d = _nt.d;
    if (Math.abs(d) > sp.crossOff[1] + 3) return false;
    const need = (Math.abs(d) + sp.keep) / sp.run + 1.5; // seconds until he is well clear on the far side
    for (const r of this.riders || []) {
      const gap = Math.hypot(a.x - r.x, a.z - r.z);
      const closing = ((r.vx || 0) * (a.x - r.x) + (r.vz || 0) * (a.z - r.z)) / (gap || 1e-6);
      if (gap < sp.clear || (closing > 0.3 && gap / closing < need + sp.margin)) return false;
    }
    const s = _nt.s;
    const tdx = trailDX(s);
    const inv = 1 / Math.sqrt(1 + tdx * tdx);
    const side = d < 0 ? -1 : 1;
    const fwd = a.rx * tdx * inv + a.rz * inv >= 0 ? 1 : -1; // (along the trail away from the player)
    for (const far of [4, 9, 14, 19]) {
      const px = trailX(s) - side * inv * far;
      const pz = s + side * tdx * inv * far;
      if (noGo(px, pz) || blocked(px, pz)) return false;
      if (Math.abs(nearestTrail(px, pz, _blk).d) < Math.min(far, sp.keep) * 0.7) return false; // (another leg of the trail just over there)
    }
    a.crossSide = side;
    a.crossFwd = fwd;
    return true;
  }

  /** Frightened: bolt (and take the group along). `first`: this one saw the rider itself and says so. */
  _spook(a, first) {
    const sp = a.sp;
    if (a.herd.alarm < 0 || this.time - a.herd.alarm >= 3) a.herd.alarm = this.time;
    a.lag = 0;
    if (first) {
      const type = { deer: 'snort', squirrel: 'chatter', turkey: 'gobble', bear: 'huff', rabbit: 'thump', fox: 'yip' }[a.species];
      this.events.push({ type, species: a.species, x: a.x, z: a.z });
    }
    a.trunk = null;
    if (a.species === 'squirrel' && this.trees && this.trees.nearestTrunk) {
      // the nearest trunk that is on its own side of the trail and not back toward the rider
      const side = this._side(a) < 0 ? -1 : 1;
      const ok = (tx, tz) => {
        nearestTrail(tx, tz, _nt);
        if ((_nt.d < 0 ? -1 : 1) !== side || Math.abs(_nt.d) <= sp.keep) return false;
        const ex = tx - a.x;
        const ez = tz - a.z;
        const d = Math.hypot(ex, ez) || 1e-6;
        return ((ex * a.rx + ez * a.rz) / d > 0.15 || d < 0.8) && !noGo(tx, tz); // (1: straight away from the rider)
      };
      const t = this.trees.nearestTrunk(a.x, a.z, 16, _trunk, ok);
      if (t && ok(t.x, t.z)) a.trunk = { x: t.x, z: t.z, r: t.r };
    }
    if (a.species === 'rabbit' && this._mayCross(a)) {
      this._set(a, 'cross');
      return;
    }
    this._set(a, 'flee');
  }

  _side(a) {
    nearestTrail(a.x, a.z, _nt);
    return _nt.d;
  }

  /**
   * A rabbit by the tread dashes across in front of you, but only when there is time to be
   * over and gone before anyone gets there, and somewhere to go on the far side.
   */
  _mayCross(a) {
    nearestTrail(a.x, a.z, _nt);
    const d = _nt.d;
    if (Math.abs(d) > 5.5) return false;
    const need = (Math.abs(d) + 3) / a.sp.run + 0.45;
    if (a.closing < 1) return false;
    // time enough before ANY rider is there (a friend out in front as well)
    for (const r of this.riders || []) {
      const gap = Math.hypot(a.x - r.x, a.z - r.z);
      const closing = ((r.vx || 0) * (a.x - r.x) + (r.vz || 0) * (a.z - r.z)) / (gap || 1e-6);
      if (gap < 6 || (closing > 0.5 && gap / closing < need)) return false;
    }
    if (a.rng() > 0.8) return false;
    const s = _nt.s;
    const tdx = trailDX(s);
    const inv = 1 / Math.sqrt(1 + tdx * tdx);
    const side = d < 0 ? -1 : 1;
    // which way along the trail is away from the rider
    const fwd = a.rx * tdx * inv + a.rz * inv >= 0 ? 1 : -1;
    for (const far of [3, 6, 10]) {
      const px = trailX(s) - side * inv * far + tdx * inv * fwd * far * 0.5;
      const pz = s + side * tdx * inv * far + inv * fwd * far * 0.5;
      if (noGo(px, pz)) return false;
    }
    a.crossSide = side;
    a.crossFwd = fwd;
    return true;
  }

  /** May the animal put a foot at (px, pz)? */
  _bad(a, px, pz) {
    if (noGo(px, pz)) return true;
    nearestTrail(px, pz, _nt);
    const ad = Math.abs(_nt.d);
    if (!a.crossing && ad < a.sp.keep && ad < a.ad) return true; // not onto the tread
    if (a.pacing && ad < PACE_LANE[0] && ad < a.ad) return true; // (a runner keeps its lane)
    if (a.fleeing && !a.crossing && a.dr < 35 && (px - a.x) * a.rx + (pz - a.z) * a.rz < 0) return true; // never nearer the rider
    if (a.trunk && Math.hypot(px - a.trunk.x, pz - a.trunk.z) < a.trunk.r + 0.6) return false; // (the tree it is making for is not in its way)
    if (this.trees && this.trees.collide(px, pz, a.sp.radius + 0.1, _hit)) return true;
    return false;
  }

  /** Turn toward a heading and walk, steering round what is in the way; follow the ground. */
  _go(a, wantYaw, wantV, dt, turn) {
    const sp = a.sp;
    if (wantV > 0.02) {
      const reach = Math.max(1.1, a.v * 0.4 + 0.7);
      let found = false;
      for (const off of STEER) {
        const y = wantYaw + off;
        if (this._bad(a, a.x + Math.sin(y) * reach, a.z + Math.cos(y) * reach)) continue;
        wantYaw = y;
        found = true;
        break;
      }
      if (!found) wantV = 0; // cornered: freeze
    }
    const err = wrapAngle(wantYaw - a.yaw);
    a.yaw = wrapAngle(a.yaw + clamp(err, -turn * dt, turn * dt));
    // no running until it has turned to face the way it means to go
    const facing = clamp((Math.cos(err) - 0.35) / 0.5, 0, 1);
    const acc = wantV > sp.walk * 1.5 ? sp.run * 3.5 : sp.walk * 3;
    a.v += clamp(wantV * facing - a.v, -acc * 2 * dt, acc * dt);
    if (a.v > 1e-3) {
      const sx = Math.sin(a.yaw) * a.v * dt;
      const sz = Math.cos(a.yaw) * a.v * dt;
      let nx = a.x + sx;
      let nz = a.z + sz;
      let ok = waterAt(nx, nz) > 1 && !(a.fleeing && !a.crossing && a.dr < 35 && sx * a.rx + sz * a.rz < 0);
      if (ok && this.trees) {
        const h = this.trees.collide(nx, nz, sp.radius, _hit);
        if (h) {
          nx += h.nx * h.depth;
          nz += h.nz * h.depth;
        }
      }
      let ad = a.ad;
      if (ok) {
        nearestTrail(nx, nz, _nt);
        ad = Math.abs(_nt.d);
        if (!a.crossing && ad < sp.keep && ad < a.ad) ok = false;
        if (a.pacing && ad < PACE_LANE[0] && ad < a.ad) ok = false;
      }
      if (ok) {
        a.x = nx;
        a.z = nz;
        a.ad = ad;
        const run = clamp((a.v - sp.walk * 1.3) / (sp.run * 0.5 - sp.walk * 1.3 + 1e-6), 0, 1);
        a.gallop = damp(a.gallop, run, 10, dt);
        a.phase += (a.v * dt) / (sp.stride[0] + (sp.stride[1] - sp.stride[0]) * a.gallop);
        // stand on the ground, leaning with it
        const y = groundHeight(a.x, a.z);
        const fy = groundHeight(a.x + Math.sin(a.yaw) * 0.6, a.z + Math.cos(a.yaw) * 0.6);
        const ry = groundHeight(a.x + Math.cos(a.yaw) * 0.6, a.z - Math.sin(a.yaw) * 0.6);
        a.y = y;
        a.pitch = damp(a.pitch, clamp(Math.atan2(fy - y, 0.6), -0.5, 0.5), 8, dt);
        a.roll = damp(a.roll, clamp(Math.atan2(ry - y, 0.6), -0.4, 0.4), 8, dt);
      } else a.v = 0;
    } else {
      a.gallop = damp(a.gallop, 0, 6, dt);
      if (a.pitch === 0 && a.roll === 0) {
        // (standing since it woke: lean with the slope once)
        const y = a.y;
        a.pitch = clamp(Math.atan2(groundHeight(a.x + Math.sin(a.yaw) * 0.6, a.z + Math.cos(a.yaw) * 0.6) - y, 0.6), -0.5, 0.5) || 1e-6;
        a.roll = clamp(Math.atan2(groundHeight(a.x + Math.cos(a.yaw) * 0.6, a.z - Math.sin(a.yaw) * 0.6) - y, 0.6), -0.4, 0.4) || 1e-6;
      }
    }
    a.lift = 0;
  }

  /** A squirrel on a trunk: up and round it, a pause near the top, and down again once it is quiet. */
  _onTrunk(a, dt) {
    const t = a.trunk;
    if (a.state === 'climb') {
      a.lift += 3.2 * dt;
      a.ang += a.spin * 3.4 * dt;
      a.up = 1;
      a.phase += dt * 5;
      if (a.lift >= a.climbTop) {
        a.lift = a.climbTop;
        this._set(a, 'perch');
        a.dur = 7 + a.rng() * 7;
        this.events.push({ type: 'chatter', species: 'squirrel', x: a.x, z: a.z });
      }
    } else if (a.state === 'perch') {
      a.up = 1;
      if (!a.pin && a.t > a.dur && a.dr > a.sp.alert) this._set(a, 'descend');
    } else if (a.state === 'descend') {
      a.up = -1; // head first
      a.lift -= 2.4 * dt;
      a.ang -= a.spin * 2 * dt;
      a.phase += dt * 4;
      if (a.dr < a.sp.spook && a.lift > 0.5) this._set(a, 'climb');
      else if (a.lift <= 0) {
        a.lift = 0;
        a.mode = 'ground';
        a.up = 0;
        a.yaw = a.ang; // facing away from the trunk
        a.homeX = a.x;
        a.homeZ = a.z;
        a.trunk = null;
        nearestTrail(a.x, a.z, _nt);
        a.ad = Math.abs(_nt.d);
        a.calm = 2;
        a.herd.alarm = -1;
        this._idle(a, 'sit');
        return;
      }
    }
    const r = t.r * Math.max(0.55, 1 - 0.05 * a.lift) + 0.05;
    a.x = t.x + Math.sin(a.ang) * r;
    a.z = t.z + Math.cos(a.ang) * r;
    a.yaw = a.ang + Math.PI; // belly to the bark
    a.flag = 1;
    a.v = 0;
  }

  /** A bird of prey on a thermal: round and round, wings out, a few beats now and then. */
  _hawk(a, dt) {
    const w = (a.sp.walk / a.r) * a.dir;
    a.ang += w * dt;
    a.x = a.cx + Math.sin(a.ang) * a.r;
    a.z = a.cz + Math.cos(a.ang) * a.r;
    a.yaw = wrapAngle(a.ang + (a.dir * Math.PI) / 2);
    a.lift = a.alt + 1.6 * Math.sin(a.age * 0.23) + 0.5 * Math.sin(a.age * 0.61);
    a.bank = a.dir * 0.42;
    a.v = a.sp.walk;
    // mostly gliding; a short run of wing beats every so often
    a.flap = damp(a.flap, Math.sin(a.age * 0.37) > 0.82 ? 1 : 0, 3, dt);
    a.phase += dt * 2.6 * (0.3 + a.flap);
    a.cryIn -= dt;
    if (a.cryIn <= 0) {
      a.cryIn = 22 + a.rng() * 30;
      if (a.dr < 110) this.events.push({ type: 'cry', species: 'hawk', x: a.x, z: a.z });
    }
  }
}
