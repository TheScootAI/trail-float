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

import { nearestTrail, trailX, trailDX, groundHeight, waterAt, cabinDistance, treeDensity, relief, placeAt, PLACE_PERIOD, signDistance, landmarkDistance, landmarkOpen, dirtDistance, pumpCircuitAt, inLongSteep } from './land.js';
import { skillTimber } from './skillplan.js'; // (no animal is spawned at a skills feature: skillplan.js keeps its features off them)
import { inBrush } from './brushplan.js';
import { inSlow } from './slowplan.js';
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
export const SPECIES_NAMES = Object.keys(SPECIES);

// The idle loop of each species: [state, least seconds, most seconds, weight]. What a state
// means (head down, walking, upright) is in IDLE_KIND.
const IDLE = {
  deer: [['graze', 4, 10, 5], ['look', 1.5, 4, 3], ['walk', 2, 5, 2]],
  bear: [['amble', 5, 11, 5], ['sniff', 3, 6, 3], ['look', 2, 4, 1], ['rear', 3, 4.5, 0.6]],
  squirrel: [['sit', 0.5, 1.8, 4], ['scamper', 0.4, 1.1, 5], ['dig', 0.8, 2, 2]],
  rabbit: [['sit', 2, 6, 5], ['nibble', 2, 5, 4], ['hop', 0.5, 1.2, 1.5]],
  fox: [['trot', 3, 7, 5], ['look', 1.2, 3, 3], ['sniff', 1.5, 3, 2]],
  turkey: [['peck', 2, 5, 5], ['walk', 2, 5, 4], ['look', 1, 2.5, 2]],
};
// [head down 0..1, speed as a fraction of `walk`, upright 0..1]
const IDLE_KIND = {
  graze: [1, 0, 0], look: [0, 0, 0], walk: [0, 1, 0], amble: [0.25, 1, 0], sniff: [1, 0, 0], rear: [0, 0, 1],
  sit: [0, 0, 1], scamper: [0.3, 1, 0], dig: [1, 0, 0], nibble: [1, 0, 0], hop: [0, 1, 0], trot: [0.15, 1, 0], peck: [1, 0.25, 0],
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
  if (inLongSteep(_blk.s, _blk.d, 10)) return true; // nor in a long steep's gully (its run-up, face and run-out)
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
function spotBeside(s, off, species, out) {
  const sp = SPECIES[species];
  const dx = trailDX(s);
  const inv = 1 / Math.sqrt(1 + dx * dx);
  return spotAt(trailX(s) + inv * off, s - dx * inv * off, sp, species, out);
}
function spotAt(x, z, sp, species, out) {
  if (blocked(x, z)) return null;
  nearestTrail(x, z, _nt);
  if (Math.abs(_nt.d) < sp.minOff * 0.9) return null; // (another leg of a switchback, or the inside of a bend)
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
export function faunaCell(k) {
  let list = spawnCells.get(k);
  if (list) return list;
  list = [];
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
  }

  _wake(k) {
    const list = [];
    const herds = new Map();
    for (const s of faunaCell(k)) {
      if (s.rank >= this.density) continue;
      let herd = herds.get(s.herd);
      if (!herd) herds.set(s.herd, (herd = { alarm: -1 }));
      list.push(this._make(s, herd));
    }
    return list;
  }

  _make(s, herd) {
    const sp = SPECIES[s.species];
    const rng = makeRng(s.seed);
    const a = {
      id: s.id, species: s.species, sp, buck: !!s.buck, size: s.size, side: s.side || 1, herd, rng,
      x: s.x, z: s.z, y: 0, lift: 0, yaw: s.yaw, pitch: 0, roll: 0, v: 0,
      homeX: s.x, homeZ: s.z, wantYaw: s.yaw,
      state: 'idle', sub: '', t: 0, dur: 0, pin: false,
      phase: rng(), gallop: 0, head: 0, look: 0, up: 0, flag: 0, age: rng() * 100,
      dr: Infinity, rx: 0, rz: 1, rv: 0, closing: 0, ad: Infinity, fleeing: false, crossing: false,
      mode: 'ground', stand: false, trunk: null, ang: 0, climbTop: 0, spin: 1, lag: 0, calm: 0, reared: false,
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
    for (let k = k0; k <= k1; k++) for (const a of this.cells.get(0, k)) this.active.push(a);
    for (const a of this.extra) this.active.push(a);
    if (!(dt > 0)) return;
    dt = Math.min(dt, 0.1);
    this.time += dt;
    for (const a of this.active) {
      this._threat(a, riders);
      a.age += dt;
      a.t += dt;
      if (a.mode === 'air') this._hawk(a, dt);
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
      if (Math.hypot(hx, hz) > a.sp.wander) a.wantYaw = Math.atan2(hx, hz) + (a.rng() - 0.5) * 0.8;
      else if (a.species === 'squirrel' || a.species === 'fox') {
        nearestTrail(a.x, a.z, _nt);
        a.wantYaw = Math.atan(trailDX(_nt.s)) + (a.rng() < 0.5 ? Math.PI : 0) + (a.rng() - 0.5) * 0.9;
      } else a.wantYaw = a.yaw + (a.rng() - 0.5) * 2.6;
    }
  }

  _animal(a, dt) {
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
