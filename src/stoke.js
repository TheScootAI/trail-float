// Stoke: the player's own points and odometer (docs/features/stoke.md). Pure: no three.js, no DOM, no land.js;
// main.js feeds it what the board did each frame (game time) and shows what it says (tests/stoke.test.mjs).
//
// The owner: "How can we add some game elements to this now?  Like points for bonking?  Milage?  Side trails are worth
// 5x points since they are slower?  Things to find that make sense to the onewheel community?"; then "Side trails 5x
// would be for distance is what I was thinking.  Maybe it should be 10x actually."; then "riding on berms is style
// points as well".
//
// Personal and local: never compared with the friends ("Friends, not a race"), never anyone's but the player's.
// No combo, no banking. A fall costs a share of this ride's points (the owner, 2026-12-12: "Should a fall ever cost
// points? - Yes"): FALL_SHARE of them, rounded, at most FALL_CAP a fall, never below zero (`fell`).
//
//   distance  1 point per M_PER_POINT m of trail, NEW trail only: a covered stretch pays once per ride (riding back and
//             forth over it pays nothing; riding switch is riding). On a side trail its own metres x SIDE_TRAIL_MULT.
//   bonk      BONK_POINTS by the HUD's own tiers (Bonk / Bonk! / Max bonk!)
//   landing   a jump or a ledge dropped and ridden away from (no fall within CLEAN_HOLD): by air time and drop
//   berm      up a berm's wall at speed: per metre carved, by how high; BERM_CAP a wall a ride
//   skill     a skills feature ridden end to end ("make sure the skill obstacles give some good points for riding
//             them end to end"): SKILL_POINTS by kind, at any speed, once per pass; off it partway pays nothing

export const M_PER_POINT = 10; // m of new trail a point
export const SIDE_TRAIL_MULT = 10; // a side trail's metres count this many times (the owner: "Maybe it should be 10x actually"; 5 was the first idea)
export const MIN_SPEED = 0.5; // m/s: slower than this nothing is ridden (a standstill earns nothing)
export const JUMP_S = 12; // a step of more than this along a line in one frame is a teleport (respawn, a mountain's other leg, a fork): rebased, never paid
export const BONK_POINTS = Object.freeze({ bonk: 10, big: 25, max: 50 }); // 'Bonk', 'Bonk!', 'Max bonk!' (main.js onPop's tiers)
export const LAND_MIN_AIR = 0.35; // s (wall clock) in the air before a landing pays
export const LAND_MIN_DROP = 0.4; // m lower than the take-off: a ledge dropped ('drop'), else 'air'
export const CLEAN_HOLD = 0.5; // s ridden on after a landing with no fall: then it pays
export const BERM_Q_MIN = 0.35; // how far up the wall (land.js surfaceHeight out.q: 0 its foot, 1 its crest) before it is style
export const BERM_Q_MAX = 1.05; // ... over the crest is not riding the wall
export const BERM_H_MIN = 0.35; // m: a wall at least this tall where the wheel is (out.b)
export const BERM_V_MIN = 8 / 2.23694; // m/s (8 mph)
export const BERM_PER_M = 0.5; // points a metre carved at the crest (scaled down to 0.67 of it at BERM_Q_MIN)
export const BERM_CAP = 20; // points one wall pays in a ride (back and forth on it pays no more)
export const BERM_BIN = 30; // m of trail parameter that a wall's key spans (with its side)
export const BERM_GAP = 0.3; // s off the wall that ends a pass (its toast shows the pass's total)

/** A skills feature ridden end to end (world/skillplan.js kinds; a split's beams are 'beam' / 'beamShort'): the tippier and narrower, the more. */
export const SKILL_POINTS = Object.freeze({ log: 250, seesaw: 200, skinny: 200, drop: 150, beam: 150, wave: 100, beamShort: 100 });
export const SKILL_DEFAULT = 100; // a kind not in the table (an editor section's)
export const SKILL_NAMES = Object.freeze({ log: 'log ride', seesaw: 'seesaw', skinny: 'skinny', drop: 'ladder drop', beam: 'beam', beamShort: 'beam', wave: 'wave' });
export const SKILL_END = 1.2; // m from each end of the timber that the pass must reach (in at one end, out at the other)
export const ARRIVE_POINTS = 200; // riding into a destination's clearing at the far end of a long side trail, once a ride (world/destplan.js)
export const SKILL_GAP = 0.4; // s off the timber (a hop over a wave's hump, a wobble) before the pass is over

// A fall (the player's onCrash while the points count: any cause, a pile-up too): this share of the ride's points goes,
// rounded, at most FALL_CAP; a fall with under 1 / FALL_SHARE / 2 points costs nothing. What was waiting to pay (a
// landing, a skills pass) is cancelled as before. The record of a best ride is the ride's points as they stand (Odometer).
// Riding switch scores more (the owner, 2026-12-12: "How about riding switch scores 1.25x multiplier for everything"): main.js sets `stoke.mult` each frame
// (`SWITCH_MULT` while `sim.travelSign` < 0, else 1). Everything earned scales: distance, side trails, bonks, landings, berms (and their cap), skills, arrivals.
// A fall still costs a share of the points as they stand.
export const SWITCH_MULT = 1.25;
export const FALL_SHARE = 0.1; // of this ride's points a fall takes ...
export const FALL_CAP = 250; // ... at most this many (a ride of 2,500 points and more: 250 a fall)
/** The points a fall takes from `points` (this ride's): FALL_SHARE of them, rounded, at most FALL_CAP, never more than there are. */
export const fallCost = (points) => Math.max(0, Math.min(FALL_CAP, Math.round(points * FALL_SHARE), Math.floor(points)));

/** The ground covered on one line, as merged intervals: cover(a, b) says how much of [a, b] is new. */
export class Coverage {
  constructor() {
    this.iv = []; // flat [lo0, hi0, lo1, hi1, ...], sorted, disjoint
  }
  reset() {
    this.iv.length = 0;
  }
  /** Cover [min(a,b), max(a,b)] and return the length of it not covered before. */
  cover(a, b) {
    let lo = Math.min(a, b);
    let hi = Math.max(a, b);
    if (!(hi > lo)) return 0;
    const iv = this.iv;
    let fresh = hi - lo;
    // the overlap with every interval it touches comes off; those intervals merge into it
    let i = 0;
    while (i < iv.length && iv[i + 1] < lo) i += 2;
    let j = i;
    while (j < iv.length && iv[j] <= hi) {
      fresh -= Math.max(0, Math.min(hi, iv[j + 1]) - Math.max(lo, iv[j]));
      lo = Math.min(lo, iv[j]);
      hi = Math.max(hi, iv[j + 1]);
      j += 2;
    }
    if (j - i === 2) {
      iv[i] = lo; // (the usual case, riding on from the edge of what is covered: no allocation)
      iv[i + 1] = hi;
    } else iv.splice(i, j - i, lo, hi);
    return Math.max(0, fresh);
  }
  /** Total length covered. */
  get length() {
    let n = 0;
    for (let i = 0; i < this.iv.length; i += 2) n += this.iv[i + 1] - this.iv[i];
    return n;
  }
}

/** What happened this frame that the HUD shows: one reused record (kind '' = nothing). */
function event() {
  return { kind: '', points: 0, label: '' };
}

export class Stoke {
  constructor() {
    this.main = new Coverage();
    this.sides = new Map(); // side trail index -> Coverage (its own metres along, u)
    this.ev = event();
    this.newRide();
  }

  /** A fresh ride: points and this ride's distances start again. */
  newRide() {
    this.points = 0;
    this.mult = this.mult || 1; // (set by main.js each frame: SWITCH_MULT riding switch)
    this.byKind = { distance: 0, side: 0, bonk: 0, landing: 0, berm: 0, skill: 0, arrive: 0 }; // (what was earned: the falls' cost is `lost`)
    this.lost = 0; // points taken by falls this ride (fallCost)
    this.falls = 0; // falls that cost something this ride
    this.arrivedAt = new Set(); // the destinations reached this ride (each pays ARRIVE_POINTS once)
    this.frac = 0; // distance points not yet whole
    this.rideM = 0; // m ridden this ride (the odometer's, any direction)
    this.sideM = 0; // ... of it on a side trail
    this.main.reset();
    for (const c of this.sides.values()) c.reset();
    this.lastS = NaN; // the main line's parameter last frame (NaN: rebase next time)
    this.lastU = NaN;
    this.lastSide = -1;
    this.landing = null; // a landing waiting CLEAN_HOLD: { left, air, drop }
    this.lastLanding = { left: 0, air: 0, drop: 0 }; // (reused)
    this.berm = { key: NaN, pass: 0, frac: 0, off: 0 }; // the pass going on: its key, points so far, a part point, time off the wall
    this.bermPaid = new Map(); // wall key -> points paid this ride
    this.onSide = false;
    this.skill = { f: null, lo: 0, hi: 0, off: 0, paid: false }; // the skills feature under the wheel: its record, the span of it ridden (m along), time off it
    this.skillDone = null; // a pass ridden end to end, waiting CLEAN_HOLD with no fall: { left, n, label }
    this.lastSkill = { left: 0, n: 0, label: '' }; // (reused)
  }

  _add(kind, n) {
    this.points += n;
    this.byKind[kind] += n;
    return n;
  }

  /**
   * The board rode into destination `id`'s clearing (main.js: sidetrailplan.js sceneAt), not falling: ARRIVE_POINTS the
   * first time this ride, 0 after (back and forth in it, or a fall and a restart there, pays no more).
   */
  arrived(id) {
    if (this.arrivedAt.has(id)) return 0;
    this.arrivedAt.add(id);
    const n = Math.round(ARRIVE_POINTS * this.mult);
    this._add('arrive', n);
    return n;
  }

  /** A bonk (main.js onPop: quality > 0.3): its points. tier 'bonk' | 'big' | 'max'. */
  bonk(tier) {
    const n = Math.round((BONK_POINTS[tier] || 0) * this.mult);
    this._add('bonk', n);
    return n;
  }

  /** The board came down (main.js onLand): `air` s in the air (wall clock), `drop` m lower than it took off. Pays after CLEAN_HOLD with no fall. */
  landed(air, drop) {
    if (!(air >= LAND_MIN_AIR)) return;
    const l = this.lastLanding;
    l.left = CLEAN_HOLD;
    l.air = air;
    l.drop = Math.max(0, drop || 0);
    this.landing = l;
  }

  /**
   * A fall: a landing waiting to pay does not (a skills pass waiting does not either: step sees the fall), and (`cost`, main.js: while the points count) it takes
   * fallCost of this ride's points. Returns the points taken (0: nothing).
   */
  fell(cost = true) {
    this.landing = null;
    const n = cost ? fallCost(this.points) : 0;
    if (n > 0) {
      this.points -= n;
      this.lost += n;
      this.falls++;
    }
    this.lastS = NaN; // (a fall starts again somewhere else: rebase)
    this.lastU = NaN;
    return n;
  }

  /**
   * One frame of riding (game seconds). `f` (main.js's reused record):
   *   speed (m/s, |v|), grounded, crashed,
   *   s (main trail parameter), sToM (m of trail per unit of s here), onMain (on the main tread, not a side trail),
   *   side (side trail index on whose tread the board is, or -1), u (m along it),
   *   bermQ, bermH (land.js surfaceHeight out.q / out.b under the wheel), bermKey (main.js: Math.round(s / BERM_BIN) * 2 + side),
   *   deck (the skills feature record whose timber is under the wheel: land.js surfaceHeight out.deck, or null), deckU (m along it: skillLocal).
   * Returns the frame's event (kind '' if none): 'skill', 'landing', 'berm' (a pass's running total; `done` when it ends).
   */
  step(dt, f) {
    const ev = this.ev;
    ev.kind = '';
    ev.points = 0;
    ev.label = '';
    ev.done = false;
    if (!(dt > 0)) return ev;
    const moving = f.speed > MIN_SPEED && !f.crashed;
    if (moving) {
      const m = f.speed * dt;
      this.rideM += m;
      if (f.side >= 0) this.sideM += m;
    }
    // --- distance: new ground on the line the board is on
    let fresh = 0;
    if (f.crashed) {
      this.lastS = NaN;
      this.lastU = NaN;
    } else if (f.side >= 0) {
      this.lastS = NaN; // (back on the main trail: from where the board comes out, not where it left)
      if (f.side !== this.lastSide) this.lastU = NaN;
      let c = this.sides.get(f.side);
      if (!c) this.sides.set(f.side, (c = new Coverage()));
      if (moving && Math.abs(f.u - this.lastU) <= JUMP_S) fresh = c.cover(this.lastU, f.u) * SIDE_TRAIL_MULT;
      this.lastU = f.u;
    } else if (f.onMain) {
      this.lastU = NaN;
      if (moving && Math.abs(f.s - this.lastS) <= JUMP_S) fresh = this.main.cover(this.lastS, f.s) * (f.sToM || 1);
      this.lastS = f.s;
    } else {
      this.lastS = NaN; // (off the tread: nothing; rebased when back on it)
      this.lastU = NaN;
    }
    this.lastSide = f.side;
    this.onSide = f.side >= 0;
    if (fresh > 0) {
      this.frac += (fresh * this.mult) / M_PER_POINT;
      const whole = Math.floor(this.frac);
      if (whole > 0) {
        this.frac -= whole;
        this._add(f.side >= 0 ? 'side' : 'distance', whole);
      }
    }
    // --- a skills feature ridden end to end: on its timber from within SKILL_END of one end to within it of the other,
    // never off it longer than SKILL_GAP, no fall; then CLEAN_HOLD ridden away from it
    const sk = this.skill;
    if (f.crashed) {
      sk.f = null;
      this.skillDone = null;
    } else {
      const deck = f.deck || null;
      if (deck && deck !== sk.f) {
        sk.f = deck;
        sk.lo = sk.hi = f.deckU;
        sk.off = 0;
        sk.paid = false;
      } else if (deck) {
        sk.off = 0;
        if (f.deckU < sk.lo) sk.lo = f.deckU;
        if (f.deckU > sk.hi) sk.hi = f.deckU;
      } else if (sk.f && (sk.off += dt) >= SKILL_GAP) sk.f = null;
      if (sk.f && !sk.paid && sk.lo <= SKILL_END && sk.hi >= sk.f.L - SKILL_END && (!deck || f.deckU <= SKILL_END || f.deckU >= sk.f.L - SKILL_END)) {
        // (paid once a pass: riding back over its own length without leaving it pays no more)
        sk.paid = true;
        const d = this.lastSkill;
        d.left = CLEAN_HOLD;
        d.n = SKILL_POINTS[sk.f.kind] ?? SKILL_DEFAULT;
        d.label = SKILL_NAMES[sk.f.kind] || 'skills';
        this.skillDone = d;
      }
      if (this.skillDone && !deck && (this.skillDone.left -= dt) <= 0) {
        const d = this.skillDone;
        this.skillDone = null;
        const sn = Math.round(d.n * this.mult);
        this._add('skill', sn);
        ev.kind = 'skill';
        ev.points = sn;
        ev.label = d.label;
        return ev;
      }
    }
    // --- a landing, once ridden away from
    if (this.landing) {
      if (f.crashed) this.landing = null;
      else if ((this.landing.left -= dt) <= 0) {
        const l = this.landing;
        this.landing = null;
        const n = Math.round(5 * Math.round((10 + 25 * Math.min(2, l.air) + 15 * Math.min(2, l.drop)) / 5) * this.mult);
        this._add('landing', n);
        ev.kind = 'landing';
        ev.points = n;
        ev.label = l.drop >= LAND_MIN_DROP ? 'drop' : 'air';
        return ev;
      }
    }
    // --- berms: up the wall at speed
    const b = this.berm;
    const onWall = moving && f.grounded && f.speed >= BERM_V_MIN && f.bermQ >= BERM_Q_MIN && f.bermQ <= BERM_Q_MAX && f.bermH >= BERM_H_MIN;
    if (onWall) {
      if (b.key !== f.bermKey) {
        if (b.pass > 0) {
          // (straight from one wall onto the next: the last pass's total is shown first)
          ev.kind = 'berm';
          ev.points = b.pass;
          ev.label = 'berm';
          ev.done = true;
        }
        b.key = f.bermKey;
        b.pass = 0;
        b.frac = 0;
      }
      b.off = 0;
      const paid = this.bermPaid.get(b.key) || 0;
      const cap = Math.round(BERM_CAP * this.mult);
      if (paid < cap) {
        b.frac += f.speed * dt * BERM_PER_M * this.mult * (0.5 + 0.5 * Math.min(1, f.bermQ));
        const whole = Math.min(Math.floor(b.frac), cap - paid);
        if (whole > 0) {
          b.frac -= whole;
          b.pass += whole;
          this.bermPaid.set(b.key, paid + whole);
          this._add('berm', whole);
          if (!ev.kind) {
            ev.kind = 'berm';
            ev.points = b.pass;
            ev.label = 'berm';
          }
        }
      }
    } else if (b.key === b.key) {
      // (NaN !== NaN: no pass going on)
      if ((b.off += dt) >= BERM_GAP) {
        if (b.pass > 0 && !ev.kind) {
          ev.kind = 'berm';
          ev.points = b.pass;
          ev.label = 'berm';
          ev.done = true;
        }
        b.key = NaN;
        b.pass = 0;
        b.frac = 0;
      }
    }
    return ev;
  }
}

// ---------------------------------------------------------------------------------- one frame, read off the world

/**
 * Fill Stoke.step's record `f` from a board (`sim`: x, z, v, grounded, crashed, onTrail, deck) and the world's own
 * readers, passed in so this file needs none of them (main.js and the tests pass land.js's, sidetrailplan.js's and
 * skillplan.js's): w = { nearestTrail, surfaceHeight, sideTrailAt, trailLength, skillLocal }. `fell` adds a fall the
 * sim does not hold (the rider's ragdoll). `sc` keeps this function's scratch records and the last frame's s.
 */
export function readFrame(sim, w, f, sc, fell = false) {
  sc.nt ??= {};
  sc.g ??= { h: 0, s: 0, d: 0, t: 0, q: 0, b: 0, deck: null };
  sc.side ??= {};
  sc.loc ??= {};
  const nt = w.nearestTrail(sim.x, sim.z, sc.nt);
  w.surfaceHeight(sim.x, sim.z, sc.g);
  const sd = w.sideTrailAt(sim.x, sim.z, 1, sc.side);
  f.speed = Math.abs(sim.v);
  f.grounded = sim.grounded;
  f.crashed = !!sim.crashed || fell;
  // on a side trail's tread (its half width and a little, away from the main trail): its own metres; else the main tread's
  const offMain = Math.abs(nt.d) > 3;
  f.side = sd && offMain && Math.abs(sd.d) < sd.trail.half + 0.35 ? sd.trail.i : -1;
  f.u = sd ? sd.u : 0;
  f.s = nt.s;
  f.onMain = f.side < 0 && sim.onTrail > 0.3 && !(sd && offMain);
  const ds = nt.s - sc.prevS;
  if (Math.abs(ds) > 1e-3 && Math.abs(ds) < JUMP_S) f.sToM = Math.abs(w.trailLength(sc.prevS, nt.s) / ds);
  sc.prevS = nt.s;
  f.bermQ = sc.g.q;
  f.bermH = sc.g.b;
  f.bermKey = Math.round(nt.s / BERM_BIN) * 2 + (nt.d > 0 ? 1 : 0);
  f.deck = sim.deck || null; // (the skills feature whose timber the board rides: physics.js reads land.js surfaceHeight out.deck)
  f.deckU = f.deck ? w.skillLocal(f.deck, sim.x, sim.z, sc.loc).u : 0;
  return f;
}
/** A fresh record for readFrame / Stoke.step. */
export const newFrame = () => ({ speed: 0, grounded: true, crashed: false, s: 0, sToM: 1, onMain: false, side: -1, u: 0, bermQ: 0, bermH: 0, bermKey: 0, deck: null, deckU: 0 });

// ---------------------------------------------------------------------------------- the odometer (saved)

export const ODO_KEY = 'tf-odometer';

/** The saved text (or null) -> { total, side (m, lifetime), best (most points in one ride) }. Never throws. */
export function parseOdometer(text) {
  const o = { total: 0, side: 0, best: 0 };
  if (typeof text !== 'string' || !text) return o;
  try {
    const j = JSON.parse(text);
    if (j && typeof j === 'object') {
      for (const k of ['total', 'side', 'best']) {
        const v = Number(j[k]);
        if (Number.isFinite(v) && v > 0) o[k] = v;
      }
    }
  } catch { /* the default */ }
  return o;
}
export function serialiseOdometer(o) {
  return JSON.stringify({ total: Math.round(o.total), side: Math.round(o.side), best: Math.round(o.best) });
}

/**
 * The lifetime numbers on this device, kept up from a ride's Stoke. `storage` is localStorage or a stand-in
 * ({ getItem, setItem }); every read and write is in try / catch (a private window, blocked storage).
 */
export class Odometer {
  constructor(storage) {
    this.storage = storage;
    let text = null;
    try {
      text = storage ? storage.getItem(ODO_KEY) : null;
    } catch { /* ignore */ }
    const o = parseOdometer(text);
    this.total = o.total; // m, before this ride
    this.side = o.side;
    this.best = o.best;
    this.bestBefore = o.best; // the best before this ride: a ride's record is its points as they stand (a fall takes some back)
    this.rideM = 0; // what of this ride is already in total / side
    this.rideSide = 0;
  }
  /** Fold in what the ride has added since last time and save. Returns true if this ride's points are a new best. */
  save(stoke) {
    this.total += Math.max(0, stoke.rideM - this.rideM);
    this.side += Math.max(0, stoke.sideM - this.rideSide);
    this.rideM = stoke.rideM;
    this.rideSide = stoke.sideM;
    const isBest = stoke.points > this.bestBefore;
    this.best = this.bestWith(stoke); // (not the ride's peak: a fall after it takes its cost off the record too)
    try {
      if (this.storage) this.storage.setItem(ODO_KEY, serialiseOdometer(this));
    } catch { /* ignore */ }
    return isBest;
  }
  /** The best ride's points with this ride's as they stand now. */
  bestWith(stoke) {
    return Math.max(this.bestBefore, Math.floor(stoke.points));
  }
  /** A new ride: nothing of it counted yet. */
  newRide() {
    this.bestBefore = this.best;
    this.rideM = 0;
    this.rideSide = 0;
  }
  /** Lifetime metres including the ride so far. */
  lifetime(stoke) {
    return this.total + Math.max(0, stoke.rideM - this.rideM);
  }
}

/** Metres as the HUD's units: '3.42 mi' or '5.50 km' (hud.js tf-units). */
export function distText(m, metric) {
  return metric ? (m / 1000).toFixed(m < 100000 ? 2 : 1) + ' km' : (m / 1609.344).toFixed(m < 160934 ? 2 : 1) + ' mi';
}
/** Points with thousands separators: '12,480'. */
export function pointsText(n) {
  return String(Math.floor(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}
