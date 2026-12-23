// Shared helpers for the headless tests: everything here runs in plain Node, with no
// browser and no three.js, because physics / land / ragdoll / util are kept free of both.
import { aimOffset, BoardSim, laneOffset, steerToward, trailAim, trailSpeed } from '../src/rider/physics.js';
import { trailAhead, trailDX, trailX, nearestTrail, groundHeight } from '../src/world/land.js';
import { wrapAngle } from '../src/util.js';
import { trailLane } from '../src/world/slowplan.js';
import { redwoodInput } from '../src/controls.js';

export const DT = 1 / 120;
export const MPH = 2.23694;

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

/** The same trail-following autopilot the game uses for its menu backdrop (main.js autopilot()). */
export function autopilotSteer(sim) {
  const nt = nearestTrail(sim.x, sim.z, {});
  const aim = trailAim(nt.s, sim.v); // look-ahead in metres of trail
  const tz = trailAhead(nt.s, aim);
  const dx = trailDX(tz);
  const off = (aimOffset(nt.s, tz, sim.v, aim) + laneOffset(nt.s, tz, sim.v, aim, autopilotSteer.pick)) / Math.sqrt(1 + dx * dx); // (outward in a bend, or it cuts the inside; a boulder garden's corridor, a split's path)
  return steerToward(wrapAngle(Math.atan2(trailX(tz) + off - sim.x, tz - dx * off - sim.z) - sim.yaw));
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
export function ride({ start = 0, seconds, throttle, jump = () => false, obstacles = true, wobbleFalls = true }) {
  const sim = new BoardSim([], start);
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
 * toward the way of travel, the stick's -1); `ride: 'redwood'` drives through controls.js redwoodInput
 * (held at `speed`, the stick's push never reaching the board). `held: true`
 * holds the button from `hold` seconds before contact and never lets go. Returns what happened:
 * whether the rider was knocked (`bonked`), the launch speed, bonk quality and preload reported by
 * onPop, whether it was boosted, the air time and peak height of the jump, the speed just before and
 * just after contact, at take-off (`vUp`, after any boost) and after landing (`vLand`).
 */
export function hitObstacle(ob, speed, offset, { hold = 0.08, push = null, pushDir = 1, held = false, ride = 'forward' } = {}) {
  const sw = ride === 'switch' ? -1 : 1;
  const easy = { thr: 0, steer: 0, jump: false, kick: 0 };
  const run = (releaseAt, contactAt) => {
    const sim = new BoardSim([], ob.s - speed * 4);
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
      sim.step(DT, ride === 'redwood' ? redwoodInput(easy, input, sim.v, speed) : input);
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
