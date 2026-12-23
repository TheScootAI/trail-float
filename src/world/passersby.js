// Trail traffic: hikers, mountain bikers, kids on bikes and other onewheelers who share the
// trail with you, coming toward you and going your way (the owner: "Add mountain bikers randomly
// on the trail both coming and going. And then have other onewheelers just sending it full
// throttle on the track and hooting and hollering as they go by us. Both coming at us and
// passing us sometimes." / "Add hikers as well" / kids on bikes).
//
// No three.js and no DOM here (tests/passersby.test.mjs runs it headless, like fauna.js and
// buddy.js); world/traffic.js draws what this decides and main.js plays the sounds it asks for.
//
// THE DIRECTOR. Every ENCOUNTER_EVERY seconds of riding (seeded, so a session is repeatable),
// one encounter is started out of sight: an oncoming group well up the trail, a group going
// your way (slower than you) further up, or a faster one behind you that will overtake. At
// most MAX_ALIVE at once, nothing before START metres of trail (the tutorial signs' stretch), and
// never one whose way crosses a bridge or runs beside water. It is removed once it is DESPAWN
// metres of trail past you (and far from you on the ground: on a mountain another leg can be close).
//
// EVERYONE IS A POINT ON THE TRAIL: s (trail parameter), d (metres across it, + toward +x, as
// nearestTrail's d), dir (+1 travelling toward +s, -1 toward -s) and v (m/s along the trail).
// Moves are in metres of trail (trailAhead), never in s: on a switchback a metre of s is up to
// four metres of trail. Nobody is a physics collider. Instead each passer-by keeps out of the
// way of every rider (the player, the friends) and of the passers-by met before it:
//   * a LANE on the player's left (US trail manners: oncoming traffic keeps to its own right,
//     and overtakers pass on the left), LANE metres off the centre line; a group the player is
//     catching keeps to the other side;
//   * a lateral solver: everyone it will meet in the next few seconds forbids the band of d
//     within CLEAR of where they are; it takes the free d nearest its lane (also free of water,
//     a sign post, a cabin, a landmark, a trunk), on its own side if it can;
//   * brakes if nothing is free, and holds short of anywhere too narrow to pass (a bridge deck)
//     while a rider is near;
//   * a last push sideways keeps RIDER_SPACE (buddy.js) on the ground between centres.
// Speeds slow for bends in the direction of travel (bendLimit: trailSpeed only looks toward +s)
// and, for bikes, uphill.
//
// Conventions as in physics.js: heading = (sin yaw, 0, cos yaw). Heading +z, +x is on the LEFT.

import { cabinDistance, groundHeight, landmarkDistance, landmarkOpen, nearestTrail, pumpCircuitAt, steepAhead, trailLongSteeps, trailPumps, trailSteepDrops, placeAt, PLACE_PERIOD, signDistance, surfaceHeight, trailAhead, trailBridges, trailCurvature, trailDX, trailHeight, trailLength, trailX, waterAt } from './land.js';
import { RIDER_SPACE } from '../rider/buddy.js';
import { skillDistance, skillTimber } from './skillplan.js';
import { brushZone, brushStrength } from './brushplan.js';
import { slowZone, fordNear } from './slowplan.js';
import { clamp, damp, hash2i, makeRng, smoothstep, wrapAngle } from '../util.js';
import { PASSER_VOICE } from '../chatter.js';

export const START = 400; // m of trail from the start before anyone is met (the tutorial signs' stretch)
export const ENCOUNTER_EVERY = [20, 70]; // s of riding between two encounters
export const MAX_ALIVE = 2; // encounters at once
export const DESPAWN = 150; // m of trail past the player at which an encounter is removed
const DESPAWN_GROUND = 70; // ... and it must be this far on the ground as well
const DESPAWN_FAR = 320; // m of trail away, whichever way: removed whatever it is doing
const SPAWN_AHEAD = 140; // m of trail up the trail for oncoming and going-our-way groups
const SPAWN_BEHIND = 85; // m of trail behind for overtakers
const SPAWN_GROUND = 75; // m on the ground from every rider at least (switchback legs pass close)
const SLOW_HOLD = [240, 500]; // ... and likewise before a boulder garden, a trail split or a ford (world/slowplan.js): nobody is met in one
const BRUSH_HOLD = [320, 700]; // m of trail parameter before a brush run (world/brushplan.js) in which no oncoming encounter begins, and no other (one caught up with or overtaking can take a minute to pass)
const PATH_CHECK = 260; // m of the way an encounter will go that must be dry and bridge-free
export const CLEAR = 1.5; // m of d kept from anyone it is passing (RIDER_SPACE plus a margin)
const MEET_TIME = 3; // s ahead (or behind, if they are closing) that someone counts as being met
const LANE_MAX = 4.2; // m off the centre line at most
const LOOKOUT_LANE = 2.2; // m: nothing at a lookout stands nearer the centre line than 2.6
const NARROW = 1.4; // m: a lane narrower than this cannot be passed in: wait short of it

/**
 * The four kinds. speed: m/s [least, most]; group: how many [least, most]; gap: metres of trail
 * between one and the next in the group; modes: how they can be met; lane: metres off the centre
 * line; latV: m/s sideways at most; accel / brake: m/s^2; grip: lateral acceleration in a bend
 * (null: walking, no limit); weight: share of the encounters.
 */
export const KINDS = {
  hiker: { weight: 0.3, speed: [1.15, 1.5], group: [1, 3], gap: [1.9, 2.6], modes: ['oncoming', 'ahead'], lane: 1.25, aside: 1.9, latV: 1.1, accel: 1.2, brake: 3, grip: null, label: 'Hiker' },
  biker: { weight: 0.3, speed: [5.5, 8.5], group: [1, 2], gap: [4.5, 6.5], modes: ['oncoming', 'ahead', 'overtake'], lane: 1.35, latV: 2, accel: 1.8, brake: 4, grip: [2.6, 6.2], label: 'Biker' },
  onewheel: { weight: 0.25, speed: [11.2, 12.4], group: [1, 2], gap: [7, 10], modes: ['oncoming', 'overtake'], lane: 1.4, latV: 2.4, accel: 2.6, brake: 4.5, grip: [2.9, 7.5], label: 'Onewheeler' },
  kids: { weight: 0.15, speed: [3.2, 5.5], group: [3, 5], gap: [1.7, 2.8], modes: ['oncoming', 'ahead', 'overtake'], lane: 1.4, latV: 1.4, accel: 1.5, brake: 3.5, grip: [1.9, 4.5], label: 'Kid' },
  // a park ranger standing by the trail (not from the director: placed in the world, see postAt)
  ranger: { weight: 0, speed: [0, 0], group: [1, 1], gap: [0, 0], modes: ['post'], lane: 2.0, latV: 0.8, accel: 1, brake: 3, grip: null, label: 'Park ranger' }, // (not 'Ranger': that is a rider)
};
export const KIND_NAMES = Object.keys(KINDS);
export const PASSER_SPEAK_CHANCE = 0.25; // of encounters, the people in them say something as they pass (the owner: "No need for everyone who we pass to say something")
export const PASSER_GAP = 25; // s of riding at least between two different encounters' greetings (a bell is not a greeting)
export const P_KAREN = 0.25; // of hiker groups, led by one who will tell you off

// Standing by the trail: rangers ("Hey! You can't ride that here!") and now and then a hiker
// waiting to tell you off. Placed in the world by position, not by the director: each POST_CELL
// metres of z has at most one, from its own seeded stream.
export const POST_CELL = 600;
const P_RANGER = 0.37; // a ranger in a cell (most tries are turned down by the rules below): about one per 3.8 km of trail (was 0.55, one per 2.5 km: the owner asked for a third fewer)
const KAREN_FROM = 0.55; // (the waiting Karens keep the part of the roll they always had, so none of them moved)
const P_WAITING_KAREN = 0.12;
const P_TRUCK = 0.5; // a ranger's truck parked on the shoulder, where there is room for it
const POST_SEED = 60913;
const POST_LANE = [1.9, 2.3]; // m off the centre line (2.7 to 3 m off the tread): far enough out for the traffic to pass between them and the riders
const POST_SPAWN = [50, 210]; // m of trail ahead of the player in which a post is set up (out of sight)

// Shouting at the rider. Every spoken line of the strangers is here, by event key, in one table:
// the voice recording step reads these exact words (chatter.js plays a recording for an event
// when there is one, by variant index, and otherwise a synthesised stand-in with this subtitle).
export const SHOUTS = {
  ranger: ["Hey! You can't ride that here!", "Wheeled vehicles aren't allowed on this trail!", 'Stop right there!', "You're not supposed to be here!", 'This trail is closed to bikes and boards!', "Hey! I'm talking to you!"],
  karen: ['Slow down! There are CHILDREN here!', 'This is a hiking trail!', "I'm going to report you!", 'Do you have a permit for that?', 'Unbelievable!', 'Some of us are trying to enjoy nature!', "I'm calling the ranger!"],
};
const SHOUT_DIST = { ranger: 25, karen: 16 }; // m on the ground from the player
const SHOUT_REARM = 45; // m away before the same person shouts again

// What they say. One line an encounter is subtitled and spoken (the leader's); the others only make the sound.
// Every line is recorded, word for word, by each of its kind's voices (chatter.js PASSER_VOICE, tools/voices.mjs):
// a voice's take is passerScript(kind), and its voices.json entry has a list per mode in which item i is
// LINES[kind][mode][i]. The onlookers' comments the owner has heard people say ("Are you from the future?",
// "That looks so fun!", "How are you controlling that?") are hikers', kids' and bikers'; other onewheelers
// only hoot (and admire the board). Change a line and its kind's takes must be recorded again.
export const LINES = {
  hiker: {
    oncoming: ['Morning!', 'Hi there!', 'Nice ride!', 'Have a good one!', 'Cool board!', 'Are you from the future?', 'That looks so fun!', 'How are you controlling that?', 'What is that thing?', 'Is that electric?'],
    ahead: ['Go for it!', 'Have fun!', 'Nice one!', 'Enjoy!', 'That looks so fun!', 'How are you controlling that?', 'Is that electric?'],
  },
  biker: { oncoming: ['Hey!', 'Nice!', 'Howdy!', 'Rad board!', 'That looks so fun!'], ahead: ['All yours!', 'Go get it!', 'How fast does that go?'], overtake: ['On your left!', 'On your left, thanks!'] },
  onewheel: { oncoming: ['Whooo!', 'Yeehaw!', 'Send it!', 'Woo hoo!', 'Nice board!'], overtake: ['Whooo!', 'Send it!', 'Yeehaw!', 'Woo hoo!', 'Float on!'] },
  kids: {
    oncoming: ['Hi!', 'Wheee!', 'Cool board!', 'Hiii!', 'Are you from the future?', 'That looks so fun!', 'I want one!'],
    ahead: ['Wheee!', 'Whoa, cool board!', 'That looks so fun!', 'How fast does that go?', 'I want one!'],
    overtake: ['Look out!', 'Wheee!', 'Coming through!'],
  },
};
/** What each of a kind's voices records: every line of LINES[kind] once, in the order they first appear. */
export function passerScript(kind) {
  return [...new Set(Object.values(LINES[kind]).flat())];
}

const _a = { s: 0, d: 0 };
const _cand = new Float64Array(64);
const _score = new Float64Array(64);
const SOLVE_EVERY = 0.06; // s between two searches for a free line across the trail

/** The bridge spans near trail parameter s ({sA, sB}), kept per place slot. */
const _bridges = new Map();
function bridgesNear(s) {
  const k = Math.round(s / PLACE_PERIOD);
  let b = _bridges.get(k);
  if (!b) {
    b = trailBridges(k * PLACE_PERIOD - PLACE_PERIOD / 2, k * PLACE_PERIOD + PLACE_PERIOD / 2);
    if (_bridges.size > 64) _bridges.clear();
    _bridges.set(k, b);
  }
  return b;
}
function onBridge(s, pad = 1.5) {
  for (const b of bridgesNear(s)) if (s > b.sA - pad && s < b.sB + pad) return true;
  return false;
}
/** Metres of trail from s, going dir, to the near end of a bridge within `reach`; Infinity if none. */
function bridgeAhead(s, dir, reach) {
  let best = Infinity;
  for (const b of bridgesNear(trailAhead(s, dir * reach * 0.5))) {
    const end = dir > 0 ? b.sA - 1.5 : b.sB + 1.5;
    const ds = (end - s) * dir;
    if (ds < -0.5 || ds > reach) continue;
    best = Math.min(best, Math.max(0, Math.abs(trailLength(s, end))));
  }
  return best;
}

/** Metres of trail from a to b; far apart, just b - a (it only matters within a few tens of metres). */
const relOf = (a, b) => (Math.abs(b - a) > 60 ? b - a : trailLength(a, b));

/** World position of trail point (s, d) into out [x, z]. */
export function trailPoint(s, d, out) {
  const dx = trailDX(s);
  const inv = 1 / Math.sqrt(1 + dx * dx);
  out[0] = trailX(s) + inv * d;
  out[1] = s - dx * inv * d;
  return out;
}
const _p = [0, 0];

/** `dist` metres of trail from s (negative: back), in hops short enough for a switchback. */
export function trailWalk(s, dist) {
  const n = Math.ceil(Math.abs(dist) / 15);
  for (let i = 0; i < n; i++) s = trailAhead(s, dist / n);
  return s;
}

/**
 * The fastest a bike (or board) with lateral grip `grip` [in a hairpin, in a 22 m bend] rides at s
 * going `dir`: every bend in the next 36 m of trail that way, braking at `brake` in time.
 * Infinity where there is no bend under 22 m. (physics.js trailSpeed only looks toward +s.)
 */
const _limits = new Map();
export function bendLimit(s, dir, grip, brake) {
  const key = Math.round(s * 2) * 8 + (dir > 0 ? 4 : 0) + (grip[0] < 2.5 ? 0 : grip[0] < 2.8 ? 1 : 2);
  let lim = _limits.get(key);
  if (lim !== undefined) return lim;
  lim = Infinity;
  let t = s;
  for (let d = 0; d <= 36; d += 2) {
    const k = trailCurvature(t);
    if (k > 1 / 22) {
      const R = 1 / k;
      const a = grip[0] + (grip[1] - grip[0]) * smoothstep(9, 22, R);
      lim = Math.min(lim, Math.sqrt(a * R + 2 * brake * 0.6 * d)); // (braking planned gently: it starts in good time)
    }
    t = trailAhead(t, dir * 2);
  }
  if (_limits.size > 20000) _limits.clear();
  _limits.set(key, lim);
  return lim;
}

/**
 * A steep drop (land.js steepAhead) is rolled at STEEP_ROLL whichever way you meet it: down the
 * face like the friends, or up it (a 31 degree face is a walk for a bike): braking at `brake` in time.
 */
const STEEP_ROLL = 3.2;
export function steepLimit(s, dir, brake) {
  const d = steepAhead(dir > 0 ? s : s - 60, 120);
  if (!d) return Infinity;
  const a = d.s - 3;
  const b = d.end + 3;
  if (s >= a && s <= b) return STEEP_ROLL;
  const dist = dir > 0 ? (s < a ? trailLength(s, a) : Infinity) : s > b ? trailLength(b, s) : Infinity;
  return Math.sqrt(STEEP_ROLL * STEEP_ROLL + 2 * brake * 0.6 * dist);
}

/** A boulder garden, a trail split or a ford (world/slowplan.js) within `margin` m of trail parameter of s: the traffic keeps out of them. */
function slowAround(s, margin) {
  return !!(slowZone(s, margin) || fordNear(s, margin));
}

/** True where a passer-by may stand: off water, sign posts, a cabin, a landmark, out of a lookout's rail. */
function spotFree(s, d, x, z, trees) {
  if (onBridge(s, 1.5)) return Math.abs(d) <= 0.95; // a bridge deck: only its middle, and from a little before it
  if (brushStrength(s) > 0 && Math.abs(d) > 0.9) return false; // a brush run: only the tread (world/brushplan.js)
  if (waterAt(x, z) < 0.9) return false;
  if (signDistance(x, z) < 0.55) return false;
  if (cabinDistance(x, z) < 7) return false;
  if (landmarkDistance(x, z) < 1.2) return false;
  if (skillTimber(x, z) < 0.7) return false; // nor on a skills feature's timber (it stands on the tread: the lanes pass beside it)
  const p = placeAt(Math.round(z / PLACE_PERIOD));
  if (p && p.type === 'mountain' && Math.abs(d) > LOOKOUT_LANE && Math.hypot(x - p.lx, z - p.lz) < 24) return false;
  if (trees && trees.collide(x, z, 0.32, _hit)) return false;
  return true;
}
const _hit = { nx: 0, nz: 0, depth: 0 };

/**
 * Who stands by the trail in cell k (z from k * POST_CELL): null, or { k, kind: 'ranger' | 'karen',
 * s, side, d, x, z, truck: { s, d } | null }. A pure function of the world: never before START,
 * never on or near a bridge, by water, at a lookout, in a cabin's or a landmark's yard, or at a
 * hairpin (nowhere the trail bends tighter than 18 m within 25 m of trail).
 */
const _posts = new Map();
export function postAt(k) {
  if (_posts.has(k)) return _posts.get(k);
  const rng = makeRng(hash2i(k, 0, POST_SEED));
  const roll = rng();
  let post = null;
  const kind = roll < P_RANGER ? 'ranger' : roll >= KAREN_FROM && roll < KAREN_FROM + P_WAITING_KAREN ? 'karen' : null;
  for (let tries = 0; kind && tries < 10 && !post; tries++) {
    const s = k * POST_CELL + 60 + rng() * (POST_CELL - 120);
    const side = rng() < 0.5 ? -1 : 1;
    const d = side * (POST_LANE[0] + rng() * (POST_LANE[1] - POST_LANE[0]));
    const truck = kind === 'ranger' && rng() < P_TRUCK;
    if (s < START + 20 || !postSpotOk(s, d)) continue;
    post = { k, kind, s, side, d, truck: null };
    trailPoint(s, d, _p);
    post.x = _p[0];
    post.z = _p[1];
    // the truck, nose along the trail, 3 m further out and a few metres up the trail
    if (truck) {
      const ts = trailAhead(s, 4);
      const td = d + side * 3.1;
      if (postSpotOk(ts, td, 3.2) && postSpotOk(trailAhead(ts, 2.6), td, 3.2) && postSpotOk(trailAhead(ts, -2.6), td, 3.2)) post.truck = { s: ts, d: td };
    }
  }
  if (_posts.size > 512) _posts.clear();
  _posts.set(k, post);
  return post;
}
function postSpotOk(s, d, clear = 0) {
  if (onBridge(s, 25)) return false;
  if (brushZone(s, 30)) return false; // nor in a brush run (brushplan.js): nobody stands in the bushes
  if (slowAround(s, 30)) return false; // nor at a boulder garden, a split or a ford (slowplan.js)
  // not at a steep drop (its run-up, lip and face) nor at a pump track or its circuit
  if (trailSteepDrops(s - 60, s + 60).some((q) => s > q.s - 45 && s < q.end + 25)) return false;
  if (trailLongSteeps(s - 260, s + 120).some((q) => s > q.a - 5 && s < q.b + 5)) return false; // (nor in a long steep's gully, from the foot of its climb to the top of the one out)
  if (trailPumps(s - 300, s + 300).some((q) => s > q.a - 20 && s < q.b + 20)) return false;
  for (let q = -25; q <= 25; q += 5) if (trailCurvature(trailAhead(s, q)) > 1 / 18) return false; // not at a hairpin or a sharp bend
  trailPoint(s, d, _p);
  const x = _p[0];
  const z = _p[1];
  if (waterAt(x, z) < 6 + clear) return false;
  if (cabinDistance(x, z) < 20) return false;
  if (pumpCircuitAt(x, z, 6)) return false;
  if (landmarkDistance(x, z) < 8 + clear || landmarkOpen(x, z) < 0.6) return false;
  if (signDistance(x, z) < 2 + clear) return false;
  if (skillDistance(x, z) < 6 + clear) return false; // (skillplan.js keeps its features 24 m from a post: this is for a rule that changes)
  const p = placeAt(Math.round(z / PLACE_PERIOD));
  if (p && p.type === 'mountain' && Math.hypot(x - p.lx, z - p.lz) < 40) return false;
  const h = groundHeight(x, z);
  if (Math.abs(groundHeight(x + 1, z) - h) > 0.5 + clear * 0.1 || Math.abs(groundHeight(x, z + 1) - h) > 0.5 + clear * 0.1) return false; // nobody stands on a cliff
  return true;
}
/** Posts whose cells overlap z in [z0, z1]. */
export function postsBetween(z0, z1, out = []) {
  for (let k = Math.floor(z0 / POST_CELL); k <= Math.floor(z1 / POST_CELL); k++) {
    const p = postAt(k);
    if (p && p.s >= z0 && p.s < z1) out.push(p);
  }
  return out;
}

let NEXT_ID = 1;

export class Passersby {
  /**
   * opts: seed; trees ({ collide(x, z, r, out) }: the forest's trunks, or null headless); every
   * ([least, most] s between encounters); start (m of trail before the first); weights ({ kind: w }).
   */
  constructor(opts = {}) {
    this.rng = makeRng(opts.seed ?? 0x51ed);
    this.trees = opts.trees || null;
    this.every = opts.every || ENCOUNTER_EVERY;
    this.start = opts.start ?? START;
    this.weights = opts.weights || Object.fromEntries(KIND_NAMES.map((k) => [k, KINDS[k].weight]));
    this.encounters = []; // { id, kind, mode, side, pdir, members: [agent] }
    this.agents = []; // everyone, leaders first within an encounter
    this.events = []; // what happened this step: { type: 'cue', kind, sound, text, x, z, closing, label }
    this.timer = this._next();
    this.time = 0;
    this.srng = makeRng(((opts.seed ?? 0x51ed) ^ 0x5a1d) >>> 0 || 1); // which encounters speak (its own stream: nothing else moves)
    this.lastSpoke = -Infinity; // when the last encounter that spoke began to
    this.enabled = true; // the director (the encounters that come and go)
    this.postsOn = opts.posts ?? true; // the people standing by the trail (postAt)
    this.postAlive = new Set(); // cells whose post is set up now
    this.postT = 0;
    this.stats = { spawned: 0, refused: 0, posts: 0 };
    this._riders = []; // per step: riders with their trail coordinates
    this._last = null; // the player's last position (a jump of more than 40 m is a teleport)
  }
  _next() {
    return this.every[0] + this.rng() * (this.every[1] - this.every[0]);
  }
  _pick([a, b]) {
    return a + this.rng() * (b - a);
  }

  /** Remove everybody. */
  clear() {
    this.encounters.length = 0;
    this.agents.length = 0;
    this.postAlive.clear();
  }

  /** Encounters that came along (not the people standing by the trail). */
  get moving() {
    let n = 0;
    for (const e of this.encounters) if (e.mode !== 'post') n++;
    return n;
  }

  /**
   * Advance everyone by dt (game time). `riders`: [{ x, z, vx, vz }], the player first, then the
   * friends (where they are: on the board, or lying where they fell). `riding`: the director only
   * counts riding time (not the menu, not paused).
   */
  step(dt, riders, riding = true) {
    this.events.length = 0;
    if (!riders.length) return;
    this.time += dt;
    const pl = riders[0];
    if (this._last && Math.hypot(pl.x - this._last.x, pl.z - this._last.z) > 40) this.clear(); // a respawn or a teleport
    this._last = { x: pl.x, z: pl.z };
    // riders in trail coordinates, once per step
    const R = this._riders;
    R.length = riders.length;
    for (let i = 0; i < riders.length; i++) {
      const r = riders[i];
      nearestTrail(r.x, r.z, _a);
      const dx = trailDX(_a.s);
      const inv = 1 / Math.sqrt(1 + dx * dx);
      R[i] = { x: r.x, z: r.z, s: _a.s, d: _a.d, vs: (r.vx * dx + r.vz) * inv, player: i === 0 };
    }
    // the director
    if (riding && this.enabled && R[0].s >= this.start) { // (the clock starts once the tutorial stretch is behind)
      this.timer -= dt;
      if (this.timer <= 0) {
        if (this.moving < MAX_ALIVE && this._spawn(R)) this.timer = this._next();
        else this.timer = 3; // try again shortly
      }
    }
    // who stands by the trail ahead: set up out of sight, a few times a second
    this.postT -= dt;
    if (this.postsOn && this.postT <= 0) {
      this.postT = 0.4;
      this._posts(R);
    }
    for (const a of this.agents) this._stepAgent(a, dt, R);
    // gone far enough past
    for (let i = this.encounters.length - 1; i >= 0; i--) {
      const e = this.encounters[i];
      if (e.members.every((a) => this._gone(a, R[0]))) {
        this.encounters.splice(i, 1);
        if (e.post) this.postAlive.delete(e.post.k);
        for (const a of e.members) this.agents.splice(this.agents.indexOf(a), 1);
      }
    }
  }

  _gone(a, p) {
    const rel = trailLength(p.s, a.s); // + : the agent is further along +s than the player
    if (Math.abs(rel) > DESPAWN_FAR) return true;
    const away = rel * a.dir > 0 || Math.abs(a.v) < 0.1; // (moving away from the player)
    return away && Math.abs(rel) > DESPAWN && Math.hypot(a.x - p.x, a.z - p.z) > DESPAWN_GROUND;
  }

  /** Set up the posts (postAt) that are POST_SPAWN metres of trail ahead and not yet there. */
  _posts(R) {
    const p = R[0];
    const pdir = this._pdir(p);
    const z0 = pdir > 0 ? p.s - 10 : p.s - 260;
    for (const post of postsBetween(z0, z0 + 270)) {
      if (this.postAlive.has(post.k)) continue;
      const ahead = trailLength(p.s, post.s) * pdir;
      if (ahead < POST_SPAWN[0] || ahead > POST_SPAWN[1]) continue;
      if (!R.every((r) => Math.hypot(post.x - r.x, post.z - r.z) > 35)) continue; // (out of sight, a switchback's other leg included)
      if (this.trees && this.trees.collide(post.x, post.z, 0.35, _hit)) continue; // a trunk there: nobody today
      this.postAlive.add(post.k);
      this.begin(post.kind === 'ranger' ? 'ranger' : 'hiker', 'post', null, R, { post });
      this.stats.posts++;
    }
  }

  /** Which way the player is going along the trail (+1 toward +s), from their speed; +1 when still. */
  _pdir(p) {
    return p.vs < -0.5 ? -1 : 1;
  }

  /** Start an encounter, if there is a good place for one. Returns whether it did. */
  _spawn(R) {
    const p = R[0];
    if (p.s < this.start) return false;
    let total = 0;
    for (const k of KIND_NAMES) total += this.weights[k] || 0;
    let r = this.rng() * total;
    let kind = KIND_NAMES[0];
    for (const k of KIND_NAMES) {
      r -= this.weights[k] || 0;
      if (r <= 0) {
        kind = k;
        break;
      }
    }
    const K = KINDS[kind];
    const pv = Math.abs(p.vs);
    // which ways this kind can be met at the player's speed
    const modes = K.modes.filter((m) => (m === 'overtake' ? pv < K.speed[0] - 1.5 : m === 'ahead' ? pv > K.speed[1] + 2 : true));
    const roll = this.rng();
    let mode = 'oncoming';
    if (modes.length > 1) mode = roll < 0.5 ? 'oncoming' : modes[1 + Math.floor(this.rng() * (modes.length - 1))];
    const ok = this.begin(kind, mode, null, R);
    if (!ok) this.stats.refused++;
    return !!ok;
  }

  /**
   * Start an encounter of `kind` met `mode` ('oncoming' | 'ahead' | 'overtake' | 'post'), its leader
   * `dist` metres of trail from the player (ahead, or behind for an overtaker; null: the director's
   * own distances and checks). 'post': standing by the trail (opts.post: a postAt record; forced,
   * on the player's left, a ranger with opts.truck). opts.count: how many; opts.karen: a hiker
   * group led by one who will tell you off. Returns the encounter, or null if there was no good place.
   */
  begin(kind, mode, dist, R = this._riders, opts = {}) {
    const K = KINDS[kind];
    const p = R[0];
    const forced = dist != null;
    const pdir = this._pdir(p);
    const behind = mode === 'overtake';
    const dir = mode === 'oncoming' ? -pdir : pdir;
    const post = mode === 'post' ? opts.post || null : null;
    let s = post ? post.s : trailWalk(p.s, (behind ? -1 : 1) * pdir * (forced ? dist : behind ? SPAWN_BEHIND : SPAWN_AHEAD));
    if (!forced && mode !== 'post') {
      // out of sight: far enough from everybody on the ground (a switchback's next leg can be near)
      let tries = 0;
      const far = (q) => {
        trailPoint(q, 0, _p);
        return R.every((r) => Math.hypot(_p[0] - r.x, _p[1] - r.z) > SPAWN_GROUND);
      };
      while (!far(s) && tries++ < 12) s = trailWalk(s, (behind ? -1 : 1) * pdir * 20);
      if (!far(s)) return null;
      if (s < this.start) return null;
      // nobody is met in a brush run (no room to pass) nor on the way to one, BRUSH_HOLD ahead: whoever is met then has gone by before it
      const hold = mode === 'oncoming' ? BRUSH_HOLD[0] : BRUSH_HOLD[1];
      if (brushZone(p.s + (pdir * hold) / 2, hold / 2) || brushZone(s, 40)) return null; // (one behind the player is no matter, unless it starts in it)
      const sh = mode === 'oncoming' ? SLOW_HOLD[0] : SLOW_HOLD[1];
      if (slowAround(p.s + (pdir * sh) / 2, sh / 2) || slowAround(s, 40)) return null;
      // the way it will go must be dry and have no bridge: from where it starts, past the player, to beyond
      if (!this._pathOk(s, dir)) return null;
    }
    const n = mode === 'post' ? 1 : opts.count ?? Math.round(this._pick([K.group[0] - 0.49, K.group[1] + 0.49]));
    const side = post ? post.side : (mode === 'ahead' ? -1 : 1) * pdir; // the player's left (+x heading +s), or right for a group being caught
    const lane = post ? Math.abs(post.d) : mode === 'post' ? (POST_LANE[0] + POST_LANE[1]) / 2 : mode === 'overtake' ? Math.max(K.lane, 1.9) : K.lane; // (an overtaker goes round the player: wide enough to clear them)
    const speak = opts.speak ?? this.srng() < PASSER_SPEAK_CHANCE;
    const e = { id: NEXT_ID++, speak, forced: opts.speak === true, spoken: false, kind, mode, side, pdir, lane, post, truck: null, members: [] };
    const v0 = mode === 'post' ? 0 : this._pick(K.speed);
    const karen = kind === 'hiker' && (mode === 'post' || (opts.karen ?? this.rng() < P_KAREN));
    // a ranger's truck, parked on the shoulder
    const truck = post ? post.truck : kind === 'ranger' && opts.truck ? { s: trailAhead(s, 4), d: side * (lane + 3.1) } : null;
    if (truck) {
      trailPoint(truck.s, truck.d, _p);
      e.truck = { x: _p[0], z: _p[1], y: groundHeight(_p[0], _p[1]), yaw: Math.atan(trailDX(truck.s)) + (this.rng() < 0.5 ? Math.PI : 0) };
    }
    let at = s;
    for (let i = 0; i < n; i++) {
      // kids ride loosely: not in file, a bit of spacing, the last one lagging
      const gap = i === 0 ? 0 : this._pick(K.gap) + (kind === 'kids' && i === n - 1 && n > 2 ? this._pick([3, 6]) : 0);
      at = trailWalk(at, -dir * gap);
      const a = {
        id: NEXT_ID++,
        enc: e,
        kind,
        mode,
        index: i,
        leader: i === 0,
        s: at,
        d: side * lane,
        dir,
        v: Math.min(v0 * (forced ? 1 : 0.95), K.grip ? Math.min(bendLimit(at, dir, K.grip, K.brake), steepLimit(at, dir, K.brake)) : Infinity),
        v0: v0 * (1 + (i ? (this.rng() - 0.5) * 0.04 : 0)),
        gapWant: gap,
        offset: kind === 'kids' ? (this.rng() - 0.5) * 1.1 : 0, // across the lane (loose when nobody is near)
        wob: this.rng() * 6.28,
        x: 0,
        y: 0,
        z: 0,
        yaw: 0,
        yawRate: 0,
        pitch: 0,
        lean: 0,
        dist: this.rng() * 3, // metres travelled: the gait's phase
        state: mode === 'post' ? 'post' : 'go', // 'go' | 'aside' (a hiker letting you by) | 'hold' (waiting short of a narrow place) | 'post' (standing by the trail)
        asideT: 0,
        solveT: 0,
        best: undefined,
        wave: 0, // 0..1: an arm up
        look: 0, // head turned (rad, + to the left)
        said: false,
        size: kind === 'kids' ? 0.6 + this.rng() * 0.1 : 0.95 + this.rng() * 0.1,
        look0: Math.floor(this.rng() * 1e6), // which clothes (traffic.js)
        pole: kind === 'hiker' && this.rng() < 0.45,
        hat: kind === 'hiker' ? Math.floor(this.rng() * 3) : 0,
        karen: karen && i === 0, // she will tell you off
        cross: false, // arms crossed
        point: 0, // 0..1: an arm thrust out at the rider
        shoutArmed: true,
      };
      if (a.karen) {
        a.hat = this.rng() < 0.6 ? 3 : 0; // a visor, or a sun hat
        a.pole = false;
      }
      if (kind === 'ranger') a.hat = 0; // the flat hat
      if (kind === 'kids') a.v0 *= 1 + (this.rng() - 0.5) * 0.08;
      trailPoint(a.s, a.d, _p);
      a.x = _p[0];
      a.z = _p[1];
      a.y = surfaceHeight(a.x, a.z);
      const dx = trailDX(a.s);
      a.yaw = mode === 'post' ? Math.atan(dx) + (side > 0 ? -Math.PI / 2 : Math.PI / 2) : Math.atan(dx) + (dir < 0 ? Math.PI : 0); // (a post faces the trail)
      e.members.push(a);
      this.agents.push(a);
    }
    this.encounters.push(e);
    this.stats.spawned++;
    return e;
  }

  /** The trail from s, going dir, has no bridge and no water near its lanes. */
  _pathOk(s, dir) {
    let t = s;
    for (let m = 0; m <= PATH_CHECK; m += 6) {
      if (onBridge(t, 8) || brushZone(t, 20) || slowAround(t, 20)) return false; // (nor through a brush run: there is no room beside the tread for anybody to pass; nor a boulder garden, a split or a ford)
      for (const d of [-2.6, 0, 2.6]) {
        trailPoint(t, d, _p);
        if (waterAt(_p[0], _p[1]) < 1.5) return false;
      }
      t = trailAhead(t, -dir * 6 * (m < 120 ? 1 : 1));
    }
    // and the stretch it walks into beyond its start (it keeps coming while you ride toward it)
    t = s;
    for (let m = 0; m <= 60; m += 6) {
      if (onBridge(t, 8) || brushZone(t, 20) || slowAround(t, 20)) return false;
      trailPoint(t, 0, _p);
      if (waterAt(_p[0], _p[1]) < 1.5) return false;
      t = trailAhead(t, dir * 6);
    }
    return true;
  }

  _stepAgent(a, dt, R) {
    const K = KINDS[a.kind];
    const e = a.enc;
    const pl = R[0];
    // --- who is about: riders, and the passers-by met before this one (they have the way)
    const obs = this._obs || (this._obs = []);
    obs.length = 0;
    const vm = a.dir * a.v;
    let nearest = Infinity; // m on the ground to the nearest rider
    let playerDist = Infinity;
    let approaching = false; // a rider coming toward us (or catching us up)
    for (const r of R) {
      const g = Math.hypot(r.x - a.x, r.z - a.z);
      if (g < nearest) nearest = g;
      if (r.player) playerDist = g;
      const rel = relOf(a.s, r.s);
      const closing = (vm - r.vs) * Math.sign(rel || 1);
      if (closing > 0.4 && Math.abs(rel) < 40) approaching = true;
      obs.push(rel, r.d, closing, g);
    }
    for (const o of this.agents) {
      if (o === a) break; // (earlier ones only: they have the way, so nobody dodges in circles)
      if (o.enc === e) continue;
      const rel = relOf(a.s, o.s);
      const g = Math.hypot(o.x - a.x, o.z - a.z);
      obs.push(rel, o.d, (vm - o.dir * o.v) * Math.sign(rel || 1), g);
    }

    // --- the speed it would like
    let want = a.v0;
    let limit = Infinity;
    if (K.grip) {
      // bikes slow uphill and roll a bit quicker down
      const ahead = trailAhead(a.s, a.dir * 3);
      const grade = (trailHeight(ahead) - trailHeight(a.s)) / 3;
      if (a.kind !== 'onewheel') want *= clamp(1 - grade * 3.5, 0.45, 1.2);
      // and ease off a little passing people (not the onewheelers: they are sending it)
      if (a.kind !== 'onewheel' && nearest < 16) want *= 0.8;
      limit = Math.min(bendLimit(a.s, a.dir, K.grip, K.brake), steepLimit(a.s, a.dir, K.brake)); // whatever else: the bends and steep drops ahead
    }
    if (!a.leader) {
      // keep our place in the group: gapWant metres of trail behind the one in front
      const f = e.members[a.index - 1];
      const gap = trailLength(a.s, f.s) * a.dir;
      want = clamp(f.v + (gap - a.gapWant) * 0.9, 0, a.v0 * 1.35);
    }
    want = Math.min(want, limit);
    // a hiker steps off the tread and lets you by, facing you; and gets going once you are past
    if (a.mode === 'post') want = 0;
    else if (a.kind === 'hiker') {
      if (a.state !== 'aside' && (nearest < 26 && approaching)) {
        a.state = 'aside';
        a.asideT = 0;
      } else if (a.state === 'aside') {
        a.asideT += dt;
        if ((nearest > 8 && !approaching) || (a.asideT > 7 && !approaching) || nearest > 45) a.state = 'go';
      }
      if (a.state === 'aside') want = 0;
    }

    // --- across the trail: the free d nearest our lane
    const crowd = smoothstep(45, 20, nearest); // kids close up into a file when anyone is near
    let lane = e.lane + (a.kind === 'kids' ? a.offset * (1 - 0.85 * crowd) + 0.12 * Math.sin(this.time * 1.7 + a.wob) * (1 - crowd) : 0);
    if (a.state === 'aside') lane = K.aside;
    // (a kid follows the leader's line, loosely: the bunch goes round anyone on the same side)
    const lead = e.members[0];
    const pref = a.kind === 'kids' && !a.leader ? lead.d + (a.offset - lead.offset) * 0.6 * (1 - 0.85 * crowd) : e.side * lane;
    // (the search runs SOLVE_EVERY seconds apart: it is the costly part, and nobody moves far between)
    a.solveT -= dt;
    if (a.solveT <= 0 || a.best === undefined) {
      a.solveT = SOLVE_EVERY;
      a.best = this._solve(a, pref, obs);
    }
    const best = a.best;
    let target = Number.isNaN(best) ? a.d : best;
    // too narrow to pass someone ahead (a bridge deck): wait short of it while a rider is near
    const narrow = !(Math.abs(target) >= NARROW) && nearest < 70 && !onBridge(a.s, 0.5);
    if (Number.isNaN(best) || narrow) want = 0;
    if (a.state === 'hold' && !narrow && !Number.isNaN(best)) a.state = 'go';
    if (narrow && a.state === 'go') a.state = 'hold';
    if (narrow) target = a.d;
    // a bridge is one at a time: brake to a stop short of it while a rider is near (not once on it)
    if (nearest < 70 && !onBridge(a.s, 0.3)) {
      const to = bridgeAhead(a.s, a.dir, 6 + (a.v * a.v) / (2 * K.brake));
      if (to < Infinity) {
        want = Math.min(want, Math.sqrt(2 * K.brake * 0.8 * Math.max(0, to - 1)));
        if (want < 0.05) a.state = a.state === 'aside' ? 'aside' : 'hold';
      }
    }
    // brake for anyone in our way just ahead whom we cannot get round in time
    for (let i = 0; i < obs.length; i += 4) {
      const ahead = obs[i] * a.dir;
      if (ahead > 0 && ahead < 2 + a.v * 0.9 && Math.abs(target - obs[i + 1]) < CLEAR && Math.abs(a.d - obs[i + 1]) < CLEAR) want = 0;
    }
    const dd = clamp(target - a.d, -K.latV * dt, K.latV * dt);
    a.d += dd;

    // --- along the trail
    a.v = want > a.v ? Math.min(want, a.v + K.accel * dt) : Math.max(want, a.v - K.brake * dt);
    if (a.v > 0) a.s = trailAhead(a.s, a.dir * a.v * dt);

    // --- never on top of anyone: the last word, sideways (RIDER_SPACE on the ground)
    trailPoint(a.s, a.d, _p);
    for (const r of R) {
      const g = Math.hypot(_p[0] - r.x, _p[1] - r.z);
      if (g >= RIDER_SPACE) continue;
      const along = Math.abs(trailLength(r.s, a.s));
      const lat = Math.sqrt(Math.max(0, RIDER_SPACE * RIDER_SPACE - along * along)) + 0.02;
      a.d = r.d + (a.d >= r.d ? lat : -lat);
      trailPoint(a.s, a.d, _p);
    }
    // ... and the passers-by met before us (they have the way)
    for (const o of this.agents) {
      if (o === a) break;
      if (o.enc === e) continue;
      const g = Math.hypot(_p[0] - o.x, _p[1] - o.z);
      if (g >= RIDER_SPACE) continue;
      const along = Math.abs(relOf(o.s, a.s));
      const lat = Math.sqrt(Math.max(0, RIDER_SPACE * RIDER_SPACE - along * along)) + 0.02;
      a.d = o.d + (a.d >= o.d ? lat : -lat);
      trailPoint(a.s, a.d, _p);
    }

    // --- where that puts us, and which way we face
    const ox = a.x;
    const oz = a.z;
    a.x = _p[0];
    a.z = _p[1];
    const mx = a.x - ox;
    const mz = a.z - oz;
    const moved = Math.hypot(mx, mz);
    const yaw0 = a.yaw;
    if (a.mode === 'post') {
      // facing the trail; turning to keep the rider in view as they come by
      const dx = trailDX(a.s);
      const face = Math.atan(dx) + (e.side > 0 ? -Math.PI / 2 : Math.PI / 2);
      const want = playerDist < 35 ? Math.atan2(pl.x - a.x, pl.z - a.z) : face;
      a.yaw += clamp(wrapAngle(want - a.yaw), -1.8 * dt, 1.8 * dt);
    } else if (a.state === 'aside') {
      // turned toward the player, a little
      const toward = Math.atan2(pl.x - a.x, pl.z - a.z);
      a.yaw += clamp(wrapAngle(toward - a.yaw), -2.5 * dt, 2.5 * dt);
    } else if (moved > 1e-4) {
      a.yaw += wrapAngle(Math.atan2(mx, mz) - a.yaw) * (1 - Math.exp(-12 * dt));
    }
    a.yawRate = damp(a.yawRate, wrapAngle(a.yaw - yaw0) / Math.max(dt, 1e-6), 8, dt);
    a.dist += moved;
    const gy = surfaceHeight(a.x, a.z);
    a.y = Math.abs(gy - a.y) > 2 ? gy : damp(a.y, gy, 18, dt);
    if (a.kind !== 'hiker') {
      const sn = Math.sin(a.yaw);
      const cs = Math.cos(a.yaw);
      const span = a.kind === 'onewheel' ? 0.45 : 0.55 * a.size;
      const slope = Math.atan2(surfaceHeight(a.x + sn * span, a.z + cs * span) - surfaceHeight(a.x - sn * span, a.z - cs * span), 2 * span);
      a.pitch = damp(a.pitch, slope, 10, dt);
      // into the turn: lateral acceleration is v * yaw rate (+ yaw = turning left = leaning to +X, the left)
      a.lean = damp(a.lean, clamp(Math.atan((a.v * a.yawRate) / 9.81), -0.5, 0.5), 6, dt);
    }

    // --- waving and calling out, as the player comes by
    // ... or telling them off: a ranger, or a hiker who has had enough of wheels on her trail
    const scold = a.kind === 'ranger' ? 'ranger' : a.karen ? 'karen' : null;
    if (scold) {
      if (!a.shoutArmed && playerDist > SHOUT_REARM) a.shoutArmed = true;
      if (a.shoutArmed && playerDist < SHOUT_DIST[scold]) {
        a.shoutArmed = false;
        a.point = 1;
        const variant = Math.floor(this.rng() * SHOUTS[scold].length);
        this.events.push({ type: 'shout', event: scold, variant, text: SHOUTS[scold][variant], kind: a.kind, label: K.label, x: a.x, z: a.z, agent: a });
      }
      a.point = Math.max(0, a.point - dt * (playerDist < 14 ? 0.15 : 0.45));
      a.cross = a.karen && a.v < 0.1 && a.point < 0.05;
    }
    const greetAt = a.kind === 'onewheel' ? 22 : a.kind === 'hiker' ? 14 : a.mode === 'overtake' ? 16 : 15;
    if (!scold && !a.said && playerDist < greetAt && (a.mode !== 'overtake' || trailLength(pl.s, a.s) * a.dir < 0)) {
      a.said = true;
      a.wave = a.kind === 'onewheel' || a.kind === 'kids' || a.kind === 'hiker' || a.mode === 'oncoming' ? 1 : 0;
      this._cue(a, pl, R);
    }
    if (a.kind === 'biker' && a.mode === 'overtake' && a.leader && !a.belled && playerDist < 26) {
      a.belled = true;
      this.events.push({ type: 'cue', kind: a.kind, sound: 'bell', text: '', label: K.label, x: a.x, z: a.z, closing: Math.max(0, a.v - Math.abs(pl.vs)) });
    }
    if (a.wave > 0 && playerDist > 9) a.wave = Math.max(0, a.wave - dt * 0.8);
    const watch = a.state === 'aside' || playerDist < 10 || (a.mode === 'post' && playerDist < 35);
    a.look = damp(a.look, watch ? clamp(wrapAngle(Math.atan2(pl.x - a.x, pl.z - a.z) - a.yaw), -1.2, 1.2) : 0, 4, dt);
  }

  /** The free d nearest `pref` for agent a, given who it is meeting (obs); NaN if there is none. */
  _solve(a, pref, obs) {
    const e = a.enc;
    const look = trailAhead(a.s, a.dir * Math.min(8, 2 + a.v * 1.2)); // where we will be in a moment (time to move across)
    const mid = trailAhead(a.s, a.dir * Math.min(4, 1 + a.v * 0.6));
    let nc = 0;
    _cand[nc++] = pref;
    for (const m of [0.6, 1.0, 1.4, 1.8, 2.4, 3.0, 3.6]) _cand[nc++] = e.side * m;
    for (let i = 0; i < obs.length; i += 4) {
      if (!this._meets(obs, i) || nc > 60) continue;
      _cand[nc++] = obs[i + 1] + CLEAR + 0.05;
      _cand[nc++] = obs[i + 1] - CLEAR - 0.05;
    }
    // score the ones nobody is in the way of, then take the best that is free ground
    let n = 0;
    for (let c = 0; c < nc; c++) {
      const d = _cand[c];
      if (Math.abs(d) > LANE_MAX) continue;
      let blocked = false;
      for (let i = 0; i < obs.length && !blocked; i += 4) if (this._meets(obs, i) && Math.abs(d - obs[i + 1]) < CLEAR) blocked = true;
      if (blocked) continue;
      _cand[n] = d;
      _score[n++] = Math.abs(d - pref) + (Math.sign(d) !== Math.sign(e.side) ? 2.5 : 0) + 0.25 * Math.abs(d - a.d);
    }
    for (let k = 0; k < n; k++) {
      let bi = -1;
      for (let c = 0; c < n; c++) if (_score[c] < Infinity && (bi < 0 || _score[c] < _score[bi])) bi = c;
      if (bi < 0) break;
      const d = _cand[bi];
      _score[bi] = Infinity;
      trailPoint(look, d, _p);
      if (!spotFree(look, d, _p[0], _p[1], this.trees)) continue;
      trailPoint(mid, d, _p);
      if (!spotFree(mid, d, _p[0], _p[1], this.trees)) continue;
      if (!onBridge(a.s, 1.5)) return d;
      trailPoint(a.s, d, _p); // (still on a deck: no stepping off its side)
      if (spotFree(a.s, d, _p[0], _p[1], null)) return d;
    }
    return NaN;
  }

  /** Whether obstacle i (in the flat obs list: rel, d, closing, ground) is one we are meeting now. */
  _meets(obs, i) {
    const rel = Math.abs(obs[i]);
    const closing = obs[i + 2];
    return rel < 4.5 || obs[i + 3] < 4 || (closing > 0.3 && rel / closing < MEET_TIME);
  }

  _cue(a, pl, R) {
    const K = KINDS[a.kind];
    const sound0 = a.kind === 'kids' && a.index % 2;
    // only some encounters greet, and not two within PASSER_GAP; the rest ride by quietly (a kid's bell still rings)
    const e = a.enc;
    if (!e.spoken && e.speak && (e.forced || this.time - this.lastSpoke >= PASSER_GAP)) {
      e.spoken = true;
      this.lastSpoke = this.time;
    }
    if (!e.spoken && !sound0) return;
    const quiet = !e.spoken;
    const mode = LINES[a.kind][a.mode] ? a.mode : 'oncoming'; // the list the line comes from (and its recording)
    const lines = LINES[a.kind][mode];
    const sound = quiet ? 'bell' : a.kind === 'onewheel' ? (this.rng() < 0.5 ? 'whoop' : 'yeehaw') : a.kind === 'kids' ? (a.index % 2 ? 'bell' : 'kid') : a.kind === 'biker' ? (a.mode === 'overtake' ? 'call' : 'hey') : 'hey';
    const variant = a.leader && !quiet ? Math.floor(this.rng() * lines.length) : -1;
    const text = a.leader && !quiet ? lines[variant] : '';
    // whose voice: one of the kind's, the same for the whole encounter (from the leader's looks: no extra rng draw)
    const voices = PASSER_VOICE[a.kind];
    const voice = text && voices ? voices[a.look0 % voices.length] : '';
    const rel = trailLength(pl.s, a.s);
    const closing = (pl.vs - a.dir * a.v) * Math.sign(rel || 1); // + : coming together
    this.events.push({ type: 'cue', kind: a.kind, sound, text, voice, mode, variant, label: K.label, x: a.x, z: a.z, closing, size: a.size });
  }

  // --- debug hooks ------------------------------------------------------------------

  /** Start an encounter now, `dist` metres of trail from the player (see begin). */
  force(kind, mode = 'oncoming', dist = 60, opts = {}) {
    if (!this._riders.length) return null;
    return this.begin(kind, mode, dist, this._riders, { speak: true, ...opts });
  }
}
