// Shared helpers for the headless tests: everything here runs in plain Node, with no
// browser and no three.js, because physics / land / ragdoll / util are kept free of both.
import { aimOffset, BoardSim, steerShape, bodyPoints, laneOffset, steerToward, trailAim, trailSpeed, airPace } from '../src/rider/physics.js';
import { trailAhead, trailDX, trailX, nearestTrail, groundHeight, surfaceHeight, circuitNearest, circuitPoint, sectionRockNear, trailLength } from '../src/world/land.js';
import { smoothstep, wrapAngle } from '../src/util.js';
import { trailLane } from '../src/world/slowplan.js';
import { applyControls, holdThrottle } from '../src/controls.js';

/**
 * A steady rider holding `target` m/s: the player's steering and jump as they are, the throttle from
 * holdThrottle and no stick push (`kick` 0: no bonk boost, no pull-back). It was the old Redwood's input
 * (a picked speed held for you); the tests keep it as a steady rider. Writes into `out`.
 */
export function holdInput(out, input, v, target) {
  out.steer = input.steer;
  out.jump = input.jump;
  out.thr = holdThrottle(v, target);
  out.kick = 0;
  return out;
}

export const DT = 1 / 120;
export const MPH = 2.23694;

/**
 * `list` dealt out into `n` parts, [{ part: '1 of 3', items }]: every item is in exactly one. For a long test over every
 * area, sign or mountain, declared once a part, so that tools/testsum.mjs can run the parts side by side.
 */
export function inParts(list, n) {
  return Array.from({ length: n }, (_, i) => ({ part: `${i + 1} of ${n}`, items: list.filter((_, j) => j % n === i) }));
}

/**
 * How far (x, z) is from the line a rider means to ride: the trail's centre line, or in a boulder
 * garden its corridor and in a trail split the nearer of its two paths (world/slowplan.js trailLane).
 * What a test of "off the centre line" measures now that the centre line is a boulder or an island
 * there. Writes nearestTrail's answer into `nt` if given.
 */
export function offLine(x, z, nt = {}) {
  nearestTrail(x, z, nt);
  return Math.min(Math.abs(nt.d - trailLane(nt.s, 1)), Math.abs(nt.d - trailLane(nt.s, -1)));
}

/** The same trail-following autopilot the game uses for its menu backdrop (main.js autopilot()), but for an editor section's boulder in the tread, which this one rides round (main.js's does not). */
export function autopilotSteer(sim) {
  const nt = nearestTrail(sim.x, sim.z, {});
  const aim = trailAim(nt.s, sim.v); // look-ahead in metres of trail
  const tz = trailAhead(nt.s, aim);
  const dx = trailDX(tz);
  let side = aimOffset(nt.s, tz, sim.v, aim) + laneOffset(nt.s, tz, sim.v, aim, autopilotSteer.pick); // (outward in a bend, or it cuts the inside; a boulder garden's corridor, a split's path)
  // an editor section's boulder in the tread (land.js sectionRockNear): round it, as a friend rides round it (buddy.js). It used to be
  // ridden into and bounced off; a rock clipped at speed is a fall now (physics.js CLIP_V). No section: nothing (null).
  const rk = sectionRockNear(nt.s) || sectionRockNear(tz);
  if (rk && side > rk.lo && side < rk.hi) {
    const k = 1 - smoothstep(5, 12, Math.min(Math.abs(trailLength(rk.s, nt.s)), Math.abs(trailLength(rk.s, tz))));
    const left = rk.lo < -1.3 || (rk.hi <= 1.3 && rk.hi - side < side - rk.lo);
    if (k > 0) side += ((left ? rk.hi : rk.lo) - side) * k;
  }
  const off = side / Math.sqrt(1 + dx * dx);
  const st = steerToward(wrapAngle(Math.atan2(trailX(tz) + off - sim.x, tz - dx * off - sim.z) - sim.yaw));
  return sim.steerGain === undefined || sim.steerGain === 1 ? st : unshape(st, sim.steerGain); // (a plain {x, z, yaw, v} is Skyline)
}

/** A rider on a gentler board (Redwood: physics.js steerShape) asks for the stick that gives the turn wanted (the board's response inverted). */
function unshape(want, gain) {
  let lo = 0;
  let hi = 1;
  const a = Math.abs(want);
  for (let i = 0; i < 30; i++) {
    const m = (lo + hi) / 2;
    if (steerShape(m, gain) < a) lo = m;
    else hi = m;
  }
  return Math.sign(want) * hi;
}

autopilotSteer.pick = 1; // which path of a split it takes (slowplan.js trailLane: > 0 the +x one)

/** ... and its throttle: whatever lean `thr` asks for, but never faster than the bends ahead allow (trailSpeed). */
export function autopilotThrottle(sim, thr) {
  const limit = trailSpeed(nearestTrail(sim.x, sim.z, {}).s);
  return limit < Infinity ? Math.min(thr, cruise(limit)(sim)) : thr;
}

/**
 * Ride the trail on autopilot. `throttle(sim, t)` returns the lean (-1..1) and
 * `jump(sim, t)` whether the jump button is held. `obstacles: false` sweeps the rocks and
 * roots off the trail, for tests of the motor alone (`wobbleFalls: false` keeps them but never starts a speed wobble). Like the menu's autopilot it slows for a
 * mountain's hairpins whatever `throttle` says. Returns stats; stops early on a crash.
 */
export function ride({ start = 0, seconds, throttle, jump = () => false, obstacles = true, wobbleFalls = true, clock = 1, preloadHop = null }) {
  const sim = new BoardSim([], start);
  sim.clock = clock; // (physics.js BoardSim.clock and .pace, as main.js sets the player's: `seconds` stay sim seconds)
  sim.pace = airPace(clock);
  if (preloadHop !== null) sim.preloadHop = preloadHop; // (true: a preloaded release on plain ground hops, as before PRELOAD_HOP)
  sim.obstacles = obstacles;
  sim.wobbleFalls = wobbleFalls; // (false: no speed wobble, physics.js "Consequence", for a test of something else ridden flat out)
  const stats = { sim, maxV: 0, maxOffTrail: 0, maxAir: 0, jumps: [], bonks: [], pushbackAt: null, crashedAt: null };
  sim.onBonk = (h) => stats.bonks.push({ z: sim.z, h });
  sim.onLand = (impact) => stats.jumps.push({ z: sim.z, air: sim.airTime, impact });
  for (let t = 0; t < seconds; t += DT) {
    sim.step(DT, { thr: autopilotThrottle(sim, throttle(sim, t)), steer: autopilotSteer(sim), jump: jump(sim, t) });
    stats.maxV = Math.max(stats.maxV, sim.v);
    if (!sim.grounded) stats.maxAir = Math.max(stats.maxAir, sim.y - groundHeight(sim.x, sim.z));
    stats.maxOffTrail = Math.max(stats.maxOffTrail, offLine(sim.x, sim.z)); // (off the line it rides: a slow area's lane, slowplan.js)
    if (stats.pushbackAt === null && sim.pushback > 0.25) stats.pushbackAt = sim.v;
    if (sim.crashed) {
      stats.crashedAt = t;
      break;
    }
  }
  return stats;
}

/** Hold a target speed (m/s), as a rider feathering the lean would. */
export const cruise = (target) => (sim) => Math.max(-1, Math.min(0.85, (target - sim.v) * 0.7));

/**
 * Steer straight at an obstacle until the board is on it, then follow the trail again (riding switch: on at a point down the trail).
 * In the air it waits to land before turning back to the line: it never steers past the carve it took off with
 * (`steer0`), which would twist the nose off its path and land it sideways (physics.js "Jumping").
 */
function aimAt(sim, ob, sw = 1) {
  const s = aimSteer(sim, ob, sw);
  if (sim.grounded) return s;
  return Math.sign(s) === Math.sign(sim.steer0) ? Math.sign(s) * Math.min(Math.abs(s), Math.abs(sim.steer0)) : 0;
}
function aimSteer(sim, ob, sw) {
  if (sim.z > ob.z - 0.5 && sw > 0) return autopilotSteer(sim);
  const tz = sim.z > ob.z - 0.5 ? ob.z + 25 : ob.z;
  const tx = sim.z > ob.z - 0.5 ? trailX(tz) : ob.x;
  return steerToward(wrapAngle(Math.atan2(tx - sim.x, tz - sim.z) - sim.yaw - (sw < 0 ? Math.PI : 0)));
}

/**
 * Ride at a rock or root at `speed` and let go of jump `offset` seconds after the wheel meets
 * it (negative = before, null = never), having held it `hold` seconds (0.08 is a tap; the release
 * is the jump: physics.js "Jumping"). `push` (seconds from the release, or null) pushes the throttle
 * stick full forward for 0.05 s from then (input.kick and thr, as input.js sends them; `pushDir` -1
 * pulls it back instead). `ride: 'switch'` rides at it backwards (nose trailing; "forward" is then
 * toward the way of travel, the stick's -1); `ride: 'redwood'` is the same ride on a board set up
 * by controls.js applyControls for Redwood (its top speed and no speed wobble; the stick as it is). `clock`: the sim's clock
 * (offset and hold stay sim seconds). `held: true`
 * holds the button from `hold` seconds before contact and never lets go. Returns what happened:
 * whether the rider was knocked (`bonked`), the launch speed, bonk quality and preload reported by
 * onPop, whether it was boosted, the air time and peak height of the jump, the speed just before and
 * just after contact, at take-off (`vUp`, after any boost) and after landing (`vLand`).
 */
export function hitObstacle(ob, speed, offset, { hold = 0.08, push = null, pushDir = 1, held = false, ride = 'forward', clock = 1, plainSteer = false, preloadHop = null } = {}) {
  const sw = ride === 'switch' ? -1 : 1;
  const run = (releaseAt, contactAt) => {
    const sim = new BoardSim([], ob.s - speed * 4);
    if (ob.field) sim.reset(ob.s - speed * 4, { x: ob.x, z: ob.z - speed * 4, yaw: 0 }); // (a rock on the tutorial's field: no trail there, the run is along +z)
    if (ride === 'redwood') applyControls(sim, 'redwood');
    if (preloadHop !== null) sim.preloadHop = preloadHop; // (physics.js PRELOAD_HOP)
    if (plainSteer) sim.steerGain = 1; // (a test of the lean or the jump alone: Redwood's gentler steering would only move the line)
    sim.clock = clock; // (physics.js BoardSim.clock and .pace as main.js sets them: tests/speedscale.test.mjs)
    sim.pace = airPace(clock);
    if (sw < 0) sim.yaw = wrapAngle(sim.yaw + Math.PI);
    const r = { sim, contactAt: null, bonked: false, up: 0, bonk: 0, charge: 0, boosted: false, air: 0, peak: 0, vBefore: 0, vAfter: 0, vUp: 0, vLand: 0, impact: 0, maxPreload: 0 };
    let live = false; // ignore whatever the trail did on the way in
    sim.onBonk = () => (r.bonked = r.bonked || live);
    sim.onPop = (up, bonk, charge) => Object.assign(r, { up, bonk, charge });
    sim.onBoost = () => (r.boosted = true);
    sim.onLand = (impact) => live && r.air === 0 && Object.assign(r, { air: sim.airTime, impact, vLand: Math.abs(sim.v) });
    const pressAt = releaseAt == null ? null : releaseAt - hold;
    for (let t = 0; t < 12; t += DT) {
      if (contactAt !== undefined && t >= contactAt - 0.4) live = true;
      const vWas = sim.v;
      const jump = pressAt != null && t >= pressAt && (held || t < releaseAt);
      const pushing = push !== null && releaseAt != null && t >= releaseAt + push && t < releaseAt + push + 0.05;
      const thr = pushing ? sw * pushDir : sw * cruise(speed)({ v: sw * sim.v });
      const input = { thr, kick: pushing ? sw * pushDir : 0, steer: aimAt(sim, ob, sw), jump };
      sim.step(DT, input);
      r.maxPreload = Math.max(r.maxPreload, sim.preload);
      if (releaseAt != null && t < releaseAt) r.travelSign = sim.travelSign; // (as the button is let go)
      if (r.contactAt === null && sim.contactAge === 0 && Math.abs(sim.z - ob.z) < 1.5) {

        r.contactAt = t;
        r.vBefore = vWas; // speed on the step before the wheel met it ...
        r.vAfter = sim.v; // ... and on the step it did
        if (contactAt === undefined) return r; // the dry run only wanted this
      }
      if (live && !sim.grounded && r.vUp === 0 && sim.airTime > 0.2) r.vUp = Math.abs(sim.v);
      if (live && !sim.grounded) r.peak = Math.max(r.peak, sim.y - groundHeight(sim.x, sim.z));
      if (sim.z > ob.z + 12 || sim.crashed) break;
    }
    return r;
  };
  const contactAt = run(null).contactAt;
  if (contactAt === null) throw new Error(`never reached the ${ob.type} at ${ob.s.toFixed(0)}`);
  return run(offset === null ? null : contactAt + offset, contactAt);
}

/**
 * Ride a board straight at (tx, tz) from (x, z) at `speed` m/s, holding it, for up to `secs`: the sim
 * (crashed, crashCause) and the least distance its centre came to (tx, tz). For a solid off the trail
 * (a landmark's wall, a lookout's fence): no rocks or wobbles, and the ground wherever it is.
 */
export function rideAt(cols, x, z, tx, tz, speed, secs = 2) {
  const sim = new BoardSim(cols, z);
  sim.obstacles = false;
  sim.wobbleFalls = false;
  const yaw = Math.atan2(tx - x, tz - z);
  const y = surfaceHeight(x, z);
  Object.assign(sim, { x, z, yaw, v: speed, y, fy: y, groundY: y });
  let least = Math.hypot(tx - x, tz - z);
  for (let t = 0; t < secs && !sim.crashed; t += DT) {
    sim.step(DT, { thr: Math.max(-1, Math.min(0.85, (speed - sim.v) * 0.7)), steer: 0, jump: false });
    least = Math.min(least, Math.hypot(tx - sim.x, tz - sim.z));
  }
  return { sim, least };
}

/**
 * A rider carving a full-steer circle off z 300 (the run-up straight, then hard over) whose leaning body
 * meets a real collider at its most-leaned moment: `col` is moved (and turned) so that its point (tx, tz)
 * lies at body part `part`'s place then (or `beyond` m further out on the lean's side: a wide solid's near
 * edge at the part), with `along` (a heading) laid along the way of travel and
 * `ground` (the world height of the ground at tx, tz) at the board's. The board's own path is checked to
 * miss what it would hit, so a fall is the body's alone. Returns { sim, boardHits } (boardHits: the
 * dry run's board touched the moved collider at BOARD_R before the moment, so the test proves nothing; at:
 * the moment; crashT: when the ride fell, or null).
 */
export function leanInto(col, tx, tz, ground, { part = 'pelvis', along = 0, speed = 6, body = true, beyond = 0 } = {}) {
  const RUNUP = 2.5;
  const run = (cols) => {
    const sim = new BoardSim(cols, 300);
    sim.obstacles = false;
    sim.wobbleFalls = false;
    sim.bodyCollide = body;
    const trace = [];
    const pts = bodyPoints(sim);
    let crashT = null;
    for (let t = 0; t < 4.5 && !sim.crashed; t += DT) {
      sim.step(DT, { thr: Math.max(-1, Math.min(0.85, (speed - sim.v) * 0.7)), steer: t < RUNUP ? 0 : 1, jump: false });
      if (sim.crashed) crashT = t;
      bodyPoints(sim, pts);
      const p = pts.find((q) => q.name === part);
      trace.push({ t, x: sim.x, z: sim.z, y: sim.y, yaw: sim.yaw, lean: sim.lean, px: sim.x + Math.cos(sim.yaw) * p.off, pz: sim.z - Math.sin(sim.yaw) * p.off });
    }
    return { sim, trace, crashT };
  };
  const dry = run([]);
  let f = dry.trace[0];
  for (const q of dry.trace) if (q.t > RUNUP + 0.2 && Math.abs(q.lean) > Math.abs(f.lean)) f = q;
  const th = along - f.yaw; // a heading h in the ride is h + th at the collider
  const c = Math.cos(th);
  const sn = Math.sin(th);
  const dy = ground - f.y;
  const lat = Math.hypot(f.px - f.x, f.pz - f.z) || 1;
  const ax = f.px + ((f.px - f.x) / lat) * beyond;
  const az = f.pz + ((f.pz - f.z) / lat) * beyond;
  const map = (x, z) => {
    const ex = x - ax;
    const ez = z - az;
    return [tx + ex * c + ez * sn, tz - ex * sn + ez * c];
  };
  const back = (out) => {
    const nx = out.nx * c - out.nz * sn;
    const nz = out.nx * sn + out.nz * c;
    out.nx = nx;
    out.nz = nz;
    return out;
  };
  const moved = {
    kind: col.kind,
    collide: (x, z, r, out) => {
      const [qx, qz] = map(x, z);
      return col.collide(qx, qz, r, out) && back(out);
    },
    collideAbove: (x, z, r, y, out) => {
      const [qx, qz] = map(x, z);
      return (col.collideAbove ? col.collideAbove(qx, qz, r, y + dy, out) : col.collide(qx, qz, r, out)) && back(out);
    },
  };
  let boardHits = false;
  const o = {};
  for (const q of dry.trace) if (q.t <= f.t + 0.3 && moved.collide(q.x, q.z, 0.2, o)) boardHits = true;
  const r = run([moved]);
  return { sim: r.sim, boardHits, at: f.t, crashT: r.crashT };
}

/**
 * Lap pump circuit c (land.js trailPumps(...).circuit, the world's own or an edited one) from a rolling start at v0
 * with a fixed lean, steering at a point a little way round its centre line (tests/berms.test.mjs's steerer).
 * { sim, times (s a lap), off (m off its centre line at most), onTrail, air (s), bank, lat, speed (m/s, the last lap) }.
 */
export function lapCircuit(c, { thr, v0 = 5, pumping = true, laps = 6, seconds = 150 }) {
  const sim = new BoardSim([], c.sJ);
  const s = circuitPoint(c, 2, {});
  sim.x = s.x;
  sim.z = s.z;
  sim.yaw = s.yaw;
  sim.y = sim.fy = sim.groundY = surfaceHeight(s.x, s.z);
  sim.v = v0;
  sim.pumping = pumping;
  const r = { sim, times: [], off: 0, onTrail: 1, air: 0, bank: 0, lat: 0 };
  const n = {};
  const a = {};
  let lastT = 2;
  let began = 0;
  for (let t = 0; t < seconds && !sim.crashed && r.times.length < laps; t += DT) {
    circuitNearest(c, sim.x, sim.z, n);
    circuitPoint(c, n.t + 2.2 + Math.abs(sim.v) * 0.28, a);
    sim.step(DT, { thr, steer: steerToward(wrapAngle(Math.atan2(a.x - sim.x, a.z - sim.z) - sim.yaw)) });
    r.off = Math.max(r.off, Math.abs(n.d));
    r.onTrail = Math.min(r.onTrail, sim.onTrail);
    r.bank = Math.max(r.bank, Math.abs(sim.bank));
    r.lat = Math.max(r.lat, Math.abs(sim.latAccel));
    if (!sim.grounded) r.air += DT;
    if (n.t < lastT - 40) {
      r.times.push(t - began);
      began = t;
    }
    lastT = n.t;
    if (Math.abs(sim.v) < 0.3) break;
  }
  r.speed = r.times.length ? c.lap / r.times[r.times.length - 1] : 0;
  return r;
}
