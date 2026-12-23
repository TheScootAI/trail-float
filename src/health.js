// Health (docs/features/health.md). The owner (2026-11-30): "And i think we have a "health" meter. The
// more you fall the more damage you take. Falls at different speeds take more damage. And then the
// ambulance carts you off when you run out."
//
// Headless (no three.js, no DOM; tests/health.test.mjs). One per ride: 100 at the start, every fall of
// the player's takes damageFor(cause, speed, extra) off, and at 0 the ambulance comes (main.js onCrash
// passes `out` to ambulance.crash). A 30 mph+ nosedive is a knockout whatever is left (it already
// brings the ambulance). Friends' falls do nothing.
//
// Damage: a table by the speed the fall began at (|v| m/s, riding switch the same), read through a
// monotone cubic (Fritsch-Carlson: smooth, never falls as speed rises), times a factor per cause. A
// hard landing goes by its impact (m/s into the ground) instead, plus a quarter of the speed's share.
// Whole points only, so the number shown on a fall is exactly what the bar loses.
//
// Healing (not specified by the owner, our choice): none for REGEN_DELAY s after a fall, then
// 1 point per REGEN_EVERY s while riding (moving, upright, not paused, not in a menu), to 100.

import { V_NOSE } from './rider/physics.js';

export const MAX_HEALTH = 100;
export const LOW = 25; // % : "Take it easy", the red bar and its slow pulse
export const MID = 50; // % : amber below this
export const REGEN_EVERY = 15; // s of clean riding per point healed
export const REGEN_DELAY = 15; // s after a fall before any healing
export const REGEN_MIN_V = 1; // m/s: standing still is not riding
export const KO_V = V_NOSE; // m/s (30 mph): a nosedive this fast is a knockout (ambulance.js AMBULANCE_V)

const MPH = 2.23694;

/** Damage of an ordinary fall (factor 1) by the speed it began at: [mph, points]. */
export const SPEED_TABLE = [
  [0, 3],
  [3, 4],
  [10, 10],
  [15, 18],
  [20, 24],
  [25, 45],
  [30, 75],
  [35, 100],
];

/** Damage of a hard landing by its impact (m/s into the ground; CRASH_IMPACT 6.2 is the least that throws you): [m/s, points]. */
export const IMPACT_TABLE = [
  [0, 0],
  [6.2, 16],
  [7.5, 26],
  [9, 40],
  [12, 65],
  [16, 100],
];
export const LANDING_SPEED_SHARE = 0.25; // a hard landing adds this much of the speed table's damage

/** Cause factors on the speed table. 'landing' goes by impact; a 30 mph+ 'nosedive' is a knockout. */
export const CAUSE_FACTOR = {
  water: 0.3, // a splash: cold and wet, soft
  brush: 0.5, // swallowed by the bushes
  rut: 0.9,
  sideways: 1.1,
  wobble: 1.0,
  rock: 1.0,
  tree: 1.0,
  sign: 1.0,
  landmark: 1.0,
  cabin: 1.0,
  landing: 1.0,
  nosedive: 1.3,
};

/** What each fall is called on the Ride over screen. */
export const FALL_NAME = {
  nosedive: 'a nosedive', tree: 'a tree', rock: 'a rock', landing: 'a hard landing', sideways: 'a sideways landing', rut: 'the ruts',
  water: 'a splash', cabin: 'a cabin wall', sign: 'a trail sign', landmark: 'a landmark', brush: 'the bushes', wobble: 'a speed wobble',
};

/** Monotone cubic through table points (x ascending); linear beyond the last two. */
function monotone(table) {
  const n = table.length;
  const xs = table.map((p) => p[0]);
  const ys = table.map((p) => p[1]);
  const d = [];
  for (let i = 0; i < n - 1; i++) d.push((ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]));
  const m = [d[0]];
  for (let i = 1; i < n - 1; i++) m.push(d[i - 1] * d[i] <= 0 ? 0 : harmonic(d[i - 1], d[i], xs[i] - xs[i - 1], xs[i + 1] - xs[i]));
  m.push(d[n - 2]);
  return (x) => {
    if (x <= xs[0]) return ys[0];
    if (x >= xs[n - 1]) return ys[n - 1] + d[n - 2] * (x - xs[n - 1]);
    let i = 0;
    while (x > xs[i + 1]) i++;
    const h = xs[i + 1] - xs[i];
    const t = (x - xs[i]) / h;
    const t2 = t * t;
    const t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * ys[i + 1] + (t3 - t2) * h * m[i + 1];
  };
}
/** Fritsch-Butland weighted harmonic mean of the neighbouring slopes (keeps the cubic monotone). */
function harmonic(d0, d1, h0, h1) {
  const w1 = 2 * h1 + h0;
  const w2 = h1 + 2 * h0;
  return (w1 + w2) / (w1 / d0 + w2 / d1);
}

const bySpeed = monotone(SPEED_TABLE);
const byImpact = monotone(IMPACT_TABLE);

/** Points of an ordinary fall at `speed` m/s (either sign), before the cause factor. */
export function speedDamage(speed) {
  return bySpeed(Math.abs(speed) * MPH);
}
/** Points of a hard landing's impact (m/s). */
export function impactDamage(impact) {
  return byImpact(Math.max(0, impact));
}

/**
 * The damage of a fall: whole points, 1 at least, MAX_HEALTH for a knockout.
 * @param cause BoardSim.crash's cause
 * @param speed m/s the fall began at (signed is fine: riding switch counts the same)
 * @param extra { impact } for 'landing' (m/s into the ground, from onLand)
 */
export function damageFor(cause, speed, extra = {}) {
  if (cause === 'nosedive' && Math.abs(speed) >= KO_V) return MAX_HEALTH;
  let d;
  if (cause === 'landing' && extra.impact > 0) d = impactDamage(extra.impact) + LANDING_SPEED_SHARE * speedDamage(speed);
  else d = speedDamage(speed) * (CAUSE_FACTOR[cause] ?? 1);
  return Math.max(1, Math.min(MAX_HEALTH, Math.round(d)));
}

export class Health {
  constructor() {
    this.enabled = true; // ?health=off: falls cost nothing (for comparing)
    this.reset();
  }

  /** A new ride. */
  reset() {
    this.value = MAX_HEALTH;
    this.falls = 0;
    this.taken = 0; // points lost this ride (healing does not give them back)
    this.lastCause = '';
    this.lastDamage = 0;
    this.calm = 0; // s since the last fall, riding
    this.lowSaid = false; // "Take it easy" once per dip under LOW
  }

  get out() {
    return this.value <= 0;
  }
  /** What the meter shows: whole percent, never 0 while there is anything left. */
  get shown() {
    return this.value <= 0 ? 0 : Math.max(1, Math.round(this.value));
  }

  /**
   * The player fell. @returns { damage, out, low } (low: this fall took it under LOW for the first time since it was last above)
   * A ride already out takes nothing more.
   */
  fall(cause, speed, extra) {
    this.falls++;
    this.calm = 0;
    this.lastCause = cause;
    if (this.out) return { damage: 0, out: true, low: false };
    const damage = this.enabled ? Math.min(damageFor(cause, speed, extra), Math.ceil(this.value)) : 0;
    this.value = Math.max(0, this.value - damage);
    if (this.value < 0.5) this.value = 0;
    this.taken += damage;
    this.lastDamage = damage;
    const low = !this.out && this.shown < LOW && !this.lowSaid; // (the bar turns red under LOW too)
    if (low) this.lowSaid = true;
    return { damage, out: this.out, low };
  }

  /** dt s of game time; `riding` true while the player rides upright (not fallen, not paused, not in a menu). */
  step(dt, riding) {
    if (!riding || this.out || dt <= 0) return;
    this.calm += dt;
    if (this.calm <= REGEN_DELAY || this.value >= MAX_HEALTH) return;
    const heal = Math.min(dt, this.calm - REGEN_DELAY) / REGEN_EVERY;
    this.value = Math.min(MAX_HEALTH, this.value + heal);
    if (this.value > LOW + 10) this.lowSaid = false;
  }
}
