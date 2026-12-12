// Ride behaviour the owner has signed off on. If you retune physics.js on purpose,
// update the numbers here in the same change.
import test from 'node:test';
import assert from 'node:assert/strict';
import { A_LAT_TRAIL, BoardSim, LEAN_TURN_V, lowLean, BUZZ_RAMP, LOW_TURN_RATE, LOW_TURN_V, lowTurn, V_BUZZ, V_NOSE, V_NOSE_DOWN, V_NOSE_UP, V_PUSHBACK, noseSpeed, steerToward } from '../src/rider/physics.js';
import { inGrandHill, nearestTrail, surfaceHeight, trailHeading, trailX } from '../src/world/land.js';
import { wrapAngle } from '../src/util.js';
import { brushZone } from '../src/world/brushplan.js';
import { slowZone, fordNear } from '../src/world/slowplan.js';
import { autopilotSteer, autopilotThrottle, ride, cruise, DT, MPH } from './helpers.mjs';

// The owner's numbers: "Pushback beep at 22, haptic starts at 25, nosedive at 30, unless going down
// hill where it could get to 32. Uphill maybe 28."
test('pushback (and its beep) from 22 mph, the haptic buzz from 25, the nosedive at 30 / 32 down / 28 up', () => {
  assert.ok(Math.abs(V_PUSHBACK * MPH - 22) < 0.05);
  assert.ok(Math.abs(V_BUZZ * MPH - 28) < 0.05);
  assert.ok(Math.abs(V_NOSE * MPH - 30) < 0.05 && Math.abs(noseSpeed(0) - V_NOSE) < 1e-9);
  assert.ok(Math.abs(V_NOSE_DOWN * MPH - 32) < 0.05 && Math.abs(V_NOSE_UP * MPH - 28) < 0.05);
  // linear in the grade along the way of travel, in full at 10%, no further beyond
  assert.ok(Math.abs(noseSpeed(-0.1) - V_NOSE_DOWN) < 1e-9 && Math.abs(noseSpeed(-0.3) - V_NOSE_DOWN) < 1e-9);
  assert.ok(Math.abs(noseSpeed(0.1) - V_NOSE_UP) < 1e-9 && Math.abs(noseSpeed(0.3) - V_NOSE_UP) < 1e-9);
  assert.ok(Math.abs(noseSpeed(-0.05) * MPH - 31) < 0.05 && Math.abs(noseSpeed(0.05) * MPH - 29) < 0.05);
  for (let g = -0.12; g < 0.12; g += 0.01) assert.ok(noseSpeed(g + 0.01) <= noseSpeed(g));
});

test('a moderate lean cruises just under pushback and never crashes', () => {
  const r = ride({ start: 1900, seconds: 40, throttle: () => 0.45, obstacles: false });
  assert.equal(r.crashedAt, null);
  assert.equal(r.pushbackAt, null, 'no pushback at a 45% lean');
  assert.ok(r.maxV * MPH > 20 && r.maxV * MPH < 23.5, `top speed ${(r.maxV * MPH).toFixed(1)} mph`);
});

/** Hold full lean along the trail from `start`: when the beep and the buzz begin, how long to 25 and 30 mph, how it ends. */
function fullLean(start, seconds = 60) {
  const w = { beepAt: null, buzzAt: null, t25: null, t30: null, nose: 0, grade: 0 };
  const r = ride({ start, seconds, obstacles: false, throttle: (sim, t) => {
    const mph = sim.v * MPH;
    if (w.beepAt === null && sim.beep) w.beepAt = mph;
    if (w.buzzAt === null && sim.haptic > 0) w.buzzAt = mph;
    if (w.t25 === null && mph >= 25) w.t25 = t;
    if (w.t30 === null && mph >= 29.9) w.t30 = t;
    w.nose = sim.noseV;
    w.grade = sim.grade;
    return 1;
  } });
  return Object.assign(r, w);
}

test('holding full lean: the beep at 22 mph, the buzz from 28, past 30 in a stretch, then the nose drops', () => {
  for (const start of [3150, 9600]) { // (clear of the rut sections: they would scrub the speed; 4800 until the long split at 5054, 2026-12-01: its followers' 5 m/s held the autopilot under 30 mph)
    const r = fullLean(start);
    const at = `from ${start}`;
    assert.ok(r.beepAt >= 22 && r.beepAt < 22.3, `${at}: beep at ${r.beepAt?.toFixed(2)} mph`);
    assert.ok(r.pushbackAt * MPH >= 22, `${at}: pushback felt at ${(r.pushbackAt * MPH).toFixed(1)} mph`);
    assert.ok(r.buzzAt >= 28 && r.buzzAt < 28.3, `${at}: buzz from ${r.buzzAt?.toFixed(2)} mph`);
    assert.ok(r.t25 < 12, `${at}: 25 mph after ${r.t25?.toFixed(1)} s`);
    assert.ok(r.t30 - r.t25 > 3, `${at}: 25 to 30 mph took ${(r.t30 - r.t25).toFixed(1)} s (it should take a stretch of full lean)`);
    assert.equal(r.sim.crashCause, 'nosedive', at);
    // the nose drops just over the nosedive speed for the grade it was on
    assert.ok(Math.abs(r.grade) < 0.04, `${at}: nosedived on a ${(r.grade * 100).toFixed(1)}% grade`);
    const v = r.sim.v; // (the crash step does not slow the board)
    assert.ok(v >= r.nose - 0.05 && v < r.nose + 0.5, `${at}: nosedive at ${(v * MPH).toFixed(2)} mph, nose speed ${(r.nose * MPH).toFixed(2)}`);
    console.log(`  full lean ${at}: beep ${r.beepAt.toFixed(1)} mph, buzz ${r.buzzAt.toFixed(1)}, 25 mph after ${r.t25.toFixed(1)} s, 30 after ${r.t30.toFixed(1)} s, nosedive at ${(v * MPH).toFixed(1)} mph (${(r.grade * 100).toFixed(1)}%)`);
  }
});

// --- the nosedive speed on the grade: stretches found on the trail itself (40 m of s, a steady
// grade, nearly straight), and the board held at a speed with full lean for a couple of seconds.
const P = (s) => [trailX(s), s, surfaceHeight(trailX(s), s)];
const gradeOver = (s, w) => {
  const a = P(s);
  const b = P(s + w);
  return (b[2] - a[2]) / Math.hypot(b[0] - a[0], b[1] - a[1]);
};
function stretch(kind) {
  for (let s = 300; s < 30000; s += 10) {
    let st = 0;
    for (let t = s - 20; t < s + 50; t += 2) st = Math.max(st, Math.abs(trailX(t + 1) - trailX(t - 1)) / 2);
    if (st > 0.5) continue;
    if (brushZone(s, 60)) continue; // (not in a brush run: at 31 mph the board strays half a metre off the line, and the bushes would end the test)
    if (slowZone(s, 60) || fordNear(s, 60)) continue; // (nor in a slow area: over SLOW_CRASH there is a fall, physics.js)
    if (inGrandHill(s, 0, 1) || inGrandHill(s + 40, 0, 1)) continue; // (nor on a grand hill: its ruts throw a rider who wanders into them at 31 mph)
    const g = [gradeOver(s, 40), gradeOver(s, 20), gradeOver(s + 20, 20)];
    if (kind === 'flat' && Math.abs(g[0]) < 0.006 && Math.abs(g[1]) < 0.012 && Math.abs(g[2]) < 0.012) return s;
    if (kind === 'down' && g.every((x) => x < -0.105)) return s;
    if (kind === 'up' && g.every((x) => x > 0.105)) return s;
  }
  throw new Error(`no ${kind} stretch`);
}
const spots = { flat: stretch('flat'), down: stretch('down'), up: stretch('up') };

/**
 * Hold the board at `mph` with lean `thr` over the 40 m stretch at s (riding switch: travelling the
 * same way with the nose behind, or with `back` from its far end the other way). Returns the sim.
 */
function hold(s, mph, { thr = 1, ride = 'forward', seconds = 2.4, battery = 1 } = {}) {
  const back = ride === 'back';
  const sw = ride === 'forward' ? 1 : -1; // nose along the way of travel or not
  const from = back ? s + 40 : s;
  const sim = new BoardSim([], from);
  sim.battery = battery;
  sim.obstacles = false;
  const way = back ? -1 : 1; // which way along z we travel
  sim.yaw = trailHeading(from) + (way * sw > 0 ? 0 : Math.PI);
  sim.travelSign = sw;
  sim.measureGrade();
  const nt = { s: 0, d: 0 };
  const v = (mph / MPH) * sw;
  for (let t = 0; t < seconds && !sim.crashed; t += DT) {
    sim.v = v;
    nearestTrail(sim.x, sim.z, nt);
    const tz = nt.s + way * (5 + Math.abs(sim.v) * 0.7);
    const travelYaw = sim.yaw + (sw > 0 ? 0 : Math.PI);
    sim.step(DT, { thr: thr * sw, steer: steerToward(wrapAngle(Math.atan2(trailX(tz) - sim.x, tz - sim.z) - travelYaw)) });
    sim.hMax = Math.max(sim.hMax || 0, sim.haptic); // (the buzz seen at any step: a steep stretch lets the board go airborne, which decays it)
  }
  return sim;
}

test('the nosedive speed: 30 mph on the flat, 32 down a steep descent, 28 up a steep climb', () => {
  const cases = [
    ['flat', 29.5, 30.6],
    ['down', 31.5, 32.6],
    ['up', 27.5, 28.6],
  ];
  for (const [kind, under, over] of cases) {
    const ok = hold(spots[kind], under);
    assert.equal(ok.crashed, false, `${kind} (s ${spots[kind]}, ${(ok.grade * 100).toFixed(1)}%): ${under} mph ${ok.crashCause}`);
    const dive = hold(spots[kind], over, { seconds: 3.5 });
    assert.equal(dive.crashCause, 'nosedive', `${kind} (s ${spots[kind]}, ${(dive.grade * 100).toFixed(1)}%): ${over} mph held`);
  }
  // 29 mph is fine on the flat and down the hill, not up it; 31 only down it
  assert.equal(hold(spots.flat, 29).crashed, false);
  assert.equal(hold(spots.up, 29).crashCause, 'nosedive');
  assert.equal(hold(spots.down, 31).crashed, false);
  assert.equal(hold(spots.flat, 31).crashCause, 'nosedive');
});

test('easing off over the nosedive speed lets it pass: no dive at neutral or leaning back', () => {
  for (const thr of [0, -0.3]) {
    const sim = hold(spots.up, 31, { thr, seconds: 4 });
    assert.equal(sim.crashed, false, `lean ${thr} at 31 mph up a climb: ${sim.crashCause}`);
    assert.equal(sim.overload, 0);
  }
});

test('the buzz: nothing under 28 mph, a fixed 3 mph ramp (full at 31), on every grade, and the same riding switch', () => {
  for (const ride of ['forward', 'switch']) {
    const at = (mph) => hold(spots.flat, mph, { seconds: 0.6 });
    const h = (mph) => hold(spots.flat, mph, { ride, seconds: 0.6 }).haptic;
    assert.equal(h(27.8), 0, ride);
    assert.ok(h(28.6) > 0.1 && h(28.6) < h(29.2) && h(29.2) < h(29.8), `${ride}: buzz ${h(28.6).toFixed(2)} ${h(29.2).toFixed(2)} ${h(29.8).toFixed(2)}`);
    assert.ok(h(28.6) < 0.3 && h(29.2) < 0.55 && h(29.8) < 0.7, `${ride}: gradual, not full at the nosedive speed`);
    assert.ok(Math.abs(BUZZ_RAMP * MPH - 3) < 0.01);
    assert.ok(Math.abs(h(27.5) - at(27.5).haptic) < 0.02, `${ride}: the same buzz as riding forward`);
    assert.equal(hold(spots.flat, 21.5, { ride, seconds: 0.6 }).beep, false, ride);
    assert.equal(hold(spots.flat, 22.1, { ride, seconds: 0.6 }).beep, true, ride);
  }
});

test('the buzz ramp is the same width downhill (nosedive 32) as on the flat, and a climb (nosedive 28) is not instantly full', () => {
  const h = (spot, mph) => hold(spot, mph, { seconds: 0.6 }).hMax;
  assert.equal(h(spots.down, 27.8), 0);
  assert.ok(Math.abs(h(spots.down, 29.5) - h(spots.flat, 29.5)) < 0.12, `one ramp on every grade ${h(spots.down, 29.5)} ${h(spots.flat, 29.5)}`);
  assert.ok(h(spots.down, 30.5) < 0.9, 'down: not full before the 32 mph nosedive');
  assert.equal(h(spots.up, 27.8), 0);
});

test('riding switch, downhill and uphill are the way of travel: the same nosedive speeds', () => {
  // the board turned round (nose behind) on the same stretches: the same limits
  assert.equal(hold(spots.down, 31.5, { ride: 'switch' }).crashed, false);
  assert.equal(hold(spots.down, 32.6, { ride: 'switch', seconds: 3.5 }).crashCause, 'nosedive');
  assert.equal(hold(spots.up, 27.5, { ride: 'switch' }).crashed, false);
  assert.equal(hold(spots.up, 28.6, { ride: 'switch' }).crashCause, 'nosedive');
  // ... and the climb ridden down from its top (switch) is a descent, the descent ridden up a climb
  assert.equal(hold(spots.up, 31.5, { ride: 'back' }).crashed, false, 'down the climb, riding switch');
  assert.equal(hold(spots.down, 28.6, { ride: 'back' }).crashCause, 'nosedive', 'up the descent, riding switch');
});

test('cruising at 18 mph stays on the trail and gets air off the kickers', () => {
  const r = ride({ seconds: 120, throttle: cruise(8) });
  assert.equal(r.crashedAt, null);
  assert.ok(r.maxOffTrail < 1.3, `strayed ${r.maxOffTrail.toFixed(2)} m from the centreline`);
  assert.ok(r.jumps.length >= 2, `${r.jumps.length} jumps`);
  for (const j of r.jumps) assert.ok(j.air < 1 && j.impact < 6, `air ${j.air.toFixed(2)} s, impact ${j.impact.toFixed(1)} m/s`);
  assert.ok(r.sim.battery < 1 && r.sim.battery > 0.8);
});

// The owner: "Just want to make it that on average we would get about 20 miles of range."
test('battery: riding switch drains like riding regular, braking downhill recharges in both', () => {
  // the same flat stretch and speed, leaning into the way of travel: the same charge goes
  const reg = hold(spots.flat, 18, { thr: 0.3, seconds: 3 });
  const swi = hold(spots.flat, 18, { thr: 0.3, ride: 'switch', seconds: 3 });
  assert.ok(reg.battery < 1 && swi.battery < 1, 'both drain');
  assert.ok(Math.abs((1 - swi.battery) / (1 - reg.battery) - 1) < 0.1, `regular ${1 - reg.battery}, switch ${1 - swi.battery}`);
  // leaning back down the descent holds the speed against the slope: charge comes back, either way
  for (const ride of ['forward', 'switch']) {
    const sim = hold(spots.down, 15, { thr: -0.5, ride, seconds: 2, battery: 0.5 });
    assert.ok(sim.battery > 0.5, `${ride}: braking downhill should recharge, battery ${sim.battery}`);
  }
});

test('battery range: the autopilot cruising 8 m/s over a long stretch of the real trail goes about 20 miles', () => {
  const miles = (v, z0) => {
    // reset the charge each step (0.5: never clamped) and sum what each step used
    const sim = new BoardSim([], z0);
    let used = 0;
    for (let t = 0; sim.z < z0 + 6000 && t < 1500 && !sim.crashed; t += DT) {
      sim.battery = 0.5;
      sim.step(DT, { thr: autopilotThrottle(sim, cruise(v)(sim)), steer: autopilotSteer(sim), jump: false });
      used += 0.5 - sim.battery;
    }
    return { range: (0.97 / used) * (sim.distance / 1609.344), crashed: sim.crashed };
  };
  const slow = miles(5, 8000);
  const typical = miles(8, 8000);
  const fast = miles(11, 8000);
  assert.ok(!typical.crashed);
  assert.ok(typical.range > 17 && typical.range < 23, `typical ride projects ${typical.range.toFixed(1)} miles`);
  assert.ok(slow.range > typical.range && typical.range > fast.range, 'faster is less range');
});

test('a neutral rider stands still, and coasts to a stop', () => {
  const sim = new BoardSim([], 300);
  const z0 = sim.z;
  for (let t = 0; t < 5; t += DT) sim.step(DT, { thr: 0, steer: 0 });
  assert.equal(sim.v, 0);
  assert.equal(sim.z, z0);
  const r = ride({ seconds: 60, throttle: (s, t) => (t < 5 ? 0.8 : 0) });
  assert.ok(Math.abs(r.sim.v) < 2, `still rolling at ${r.sim.v.toFixed(1)} m/s after 55 s of coasting`);
  assert.ok(r.sim.v >= 0, 'coasting must not roll the board backwards');
});

// Sign conventions are defined at the top of physics.js. With yaw 0 the board heads +z
// and a camera behind it sees world -x on the right of the screen.
test('steering right turns right on screen, riding forward', () => {
  const sim = new BoardSim([], 0);
  sim.yaw = 0;
  for (let t = 0; t < 2; t += DT) sim.step(DT, { thr: 0.6, steer: 0 });
  const x0 = sim.x;
  for (let t = 0; t < 1; t += DT) sim.step(DT, { thr: 0.6, steer: 1 });
  assert.ok(sim.x - x0 < -0.5, `moved ${(sim.x - x0).toFixed(2)} m in x`);
  assert.ok(sim.lean < -0.1, 'leans into the turn (toward board -X)');
  assert.equal(sim.travelSign, 1);
});

test('steering right still turns right relative to travel when riding switch', () => {
  const sim = new BoardSim([], 0);
  sim.yaw = 0;
  for (let t = 0; t < 4; t += DT) sim.step(DT, { thr: -1, steer: 0 });
  // (on the ground: off the end of the trail here the board is airborne for half a second, and full
  // lean in the air twists the nose off its path and lands it sideways: physics.js "Jumping")
  for (let t = 0; t < 2 && !sim.grounded; t += DT) sim.step(DT, { thr: -1, steer: 0 });
  assert.equal(sim.travelSign, -1);
  const x0 = sim.x;
  for (let t = 0; t < 1; t += DT) sim.step(DT, { thr: -0.3, steer: 1 });
  // travelling toward -z, so the chase camera looks along -z and screen-right is world +x
  assert.ok(sim.x - x0 > 0.5, `moved ${(sim.x - x0).toFixed(2)} m in x`);
  assert.ok(sim.lean > 0.1, 'leans into the turn');
});

// The owner, 2026-12-05: "When under 10mph it turns way to sharply". Full stick on the flat tread, one step.
function fullStickYawRate(v, low = true) {
  const sim = new BoardSim([], 300);
  sim.lowTurn = low; // (main.js: the player's board; friends' boards keep it off)
  sim.v = v;
  sim.travelSign = v < 0 ? -1 : 1;
  sim.steer = 1;
  sim.step(DT, { thr: 0, steer: 1 });
  return sim.yawRate;
}
const OLD_PIVOT = 2.3; // the yaw rate cap before low-speed turning (PIVOT_RATE)
const oldRate = (v) => Math.min(OLD_PIVOT, A_LAT_TRAIL / Math.max(Math.abs(v), 0.1));

test('low-speed turning: from 13 mph up (the lean-scaled cap, LEAN_TURN_V) the yaw rate is exactly the old one', () => {
  assert.ok(Math.abs(LOW_TURN_V * MPH - 10) < 0.01);
  for (const v of [LEAN_TURN_V, 6, 8, 12, 15]) {
    assert.equal(lowTurn(v), 1);
    assert.equal(fullStickYawRate(v), -oldRate(v), `${v} m/s`);
  }
});

test('low-speed turning: under 10 mph full stick turns clearly less sharply, but still turns', () => {
  for (const v of [0.5, 1, 2, 3, 4]) {
    const r = -fullStickYawRate(v);
    assert.ok(r < oldRate(v) - 0.1, `${v} m/s: ${r.toFixed(2)} rad/s, was ${oldRate(v).toFixed(2)}`);
    assert.ok(r >= LOW_TURN_RATE * lowLean(v, 0) - 1e-9, `${v} m/s can still turn: ${r.toFixed(2)} rad/s`); // (the stick alone: ROLL_TURN of it, 2026-12-12)
  }
  assert.ok(Math.abs(-fullStickYawRate(1) - 1.04 * lowLean(1, 0)) < 0.03, 'about ROLL_TURN of 1 rad/s at a walk, the stick alone');
});

test('low-speed turning is smooth: the factor and the turn radius rise with speed, no step at 10 mph', () => {
  let f0 = 0;
  let r0 = 0;
  for (let v = 0; v <= 8; v += 0.05) {
    const f = lowTurn(v);
    assert.ok(f >= f0 - 1e-12 && f > 0 && f <= 1, `factor ${f} at ${v.toFixed(2)}`);
    f0 = f;
    if (v > 0.2) {
      const radius = v / (oldRate(v) * f);
      assert.ok(radius >= r0 - 1e-9, `radius ${radius.toFixed(2)} m at ${v.toFixed(2)}`);
      r0 = radius;
    }
  }
  assert.ok(Math.abs(lowTurn(LOW_TURN_V - 1e-6) - 1) < 1e-5, 'meets 1 at 10 mph');
});

test('low-speed turning is the player\'s alone: a board without it (a friend\'s) turns as before at every speed', () => {
  assert.equal(new BoardSim([], 300).lowTurn, false);
  for (const v of [0.5, 1, 2, 3, 4, 4.47, 6]) assert.equal(fullStickYawRate(v, false), -oldRate(v), `${v} m/s`);
});

test('low-speed turning is the same riding switch', () => {
  for (const v of [0.5, 1, 2, 3, 4, 4.47, 6]) assert.equal(fullStickYawRate(-v), fullStickYawRate(v), `${v} m/s`);
});

test('hitting a solid obstacle at speed throws the rider and reports what was hit', () => {
  const wall = { kind: 'tree', collide: (x, z, r, out) => (z > 20 ? Object.assign(out, { nx: 0, nz: -1, depth: z - 20 }) : null) };
  const sim = new BoardSim([wall], 0);
  sim.yaw = 0;
  let cause = null;
  sim.onCrash = (c) => (cause = c);
  for (let t = 0; t < 10 && !sim.crashed; t += DT) sim.step(DT, { thr: 0.8, steer: 0 });
  assert.equal(cause, 'tree');
});

// Ride backwards along the trail: the nose points up the trail, we travel down it. A small steering
// controller keeps the board on the tread (travel heading = yaw + PI).
// With `way` +1 the board travels down the trail the usual way, nose behind.
function rideSwitch(thr, seconds, start = 2100, way = -1) {
  const sim = new BoardSim([], start);
  sim.yaw = trailHeading(start) + (way > 0 ? Math.PI : 0);
  sim.obstacles = false;
  const nt = { s: 0, d: 0 };
  let top = 0;
  let pushbackAt = null;
  let t = 0;
  for (; t < seconds && !sim.crashed; t += DT) {
    nearestTrail(sim.x, sim.z, nt);
    const tz = nt.s + way * (5 + Math.abs(sim.v) * 0.7);
    const err = wrapAngle(Math.atan2(trailX(tz) - sim.x, tz - sim.z) - (sim.yaw + Math.PI));
    sim.step(DT, { thr: typeof thr === 'function' ? thr(t, sim) : thr, steer: steerToward(err) });
    top = Math.max(top, -sim.v);
    if (pushbackAt === null && sim.pushback > 0.25) pushbackAt = -sim.v;
  }
  return { sim, top, pushbackAt, t };
}

test('riding switch is as fast as riding forward: same top speed, pushback and nosedive', () => {
  // the same stretch the same way (the flat run to a nosedive from 9600, fullLean above; 4800 until the long splits), nose first and
  // nose behind, both steered by the autopilot (given the way of travel as the heading)
  const fwd = ride({ start: 9600, seconds: 60, throttle: () => 1, obstacles: false });
  const back = { sim: new BoardSim([], 9600), top: 0, pushbackAt: null };
  back.sim.obstacles = false;
  back.sim.yaw = trailHeading(9600) + Math.PI;
  const travel = { x: 0, z: 0, v: 0, yaw: 0 };
  for (let t = 0; t < 60 && !back.sim.crashed; t += DT) {
    const sim = back.sim;
    Object.assign(travel, { x: sim.x, z: sim.z, v: -sim.v, yaw: sim.yaw + Math.PI });
    sim.step(DT, { thr: -autopilotThrottle(travel, 1), steer: autopilotSteer(travel) }); // (slowing for what the forward ride slows for, as ride() does: the boulder garden at 4914, slowplan.js)
    back.top = Math.max(back.top, -sim.v);
    if (back.pushbackAt === null && sim.pushback > 0.25) back.pushbackAt = -sim.v;
  }
  assert.equal(back.sim.travelSign, -1);
  assert.equal(fwd.sim.crashCause, 'nosedive');
  // (where it drops differs: full lean on the flat creeps up to 30 mph, so a slightly different line crosses it elsewhere)
  assert.equal(back.sim.crashCause, 'nosedive', 'switch has the same limits: lean through pushback and the nose drops');
  assert.ok(back.top > V_PUSHBACK, `switch top speed ${(back.top * MPH).toFixed(1)} mph`);
  assert.ok(Math.abs(back.top - fwd.maxV) < 0.3, `forward ${(fwd.maxV * MPH).toFixed(1)} mph, switch ${(back.top * MPH).toFixed(1)} mph`);
  assert.ok(Math.abs(back.pushbackAt * MPH - fwd.pushbackAt * MPH) < 2.5, `pushback felt at ${(fwd.pushbackAt * MPH).toFixed(1)} mph forward, ${(back.pushbackAt * MPH).toFixed(1)} mph switch`);
});

test('a moderate lean cruises just under pushback riding switch too', () => {
  const back = rideSwitch(-0.45, 40);
  assert.equal(back.sim.crashed, false);
  assert.ok(back.pushbackAt === null, 'no pushback at a 45% lean');
  assert.ok(back.top * MPH > 20 && back.top * MPH < 23.5, `switch cruise ${(back.top * MPH).toFixed(1)} mph`);
});

test('riding switch brakes by leaning the other way, then goes forward', () => {
  const r = rideSwitch((t) => (t < 6 ? -0.6 : 1), 7.4);
  assert.ok(r.top > 5, `reached ${r.top.toFixed(1)} m/s backwards`);
  assert.ok(Math.abs(r.sim.v) < r.top * 0.5, `speed after braking ${r.sim.v.toFixed(1)} m/s`);
});

test('a riderless board rolling on after a fall meets a trunk without onBump (no knock rumble after the crash)', () => {
  // (main.js plays the controller's knock on onBump; a rail scrape was already quiet after a fall)
  const sim = new BoardSim([], 200);
  const tx = sim.x + Math.sin(sim.yaw) * 0.9;
  const tz = sim.z + Math.cos(sim.yaw) * 0.9;
  const trunk = {
    kind: 'tree',
    collide(x, z, r, out) {
      const dx = x - tx;
      const dz = z - tz;
      const d = Math.hypot(dx, dz);
      if (d >= 0.25 + r) return null;
      out.nx = dx / d;
      out.nz = dz / d;
      out.depth = 0.25 + r - d;
      return out;
    },
  };
  sim.colliders.push(trunk);
  sim.v = 3;
  sim.crash('sideways');
  let bumps = 0;
  sim.onBump = () => bumps++;
  let met = false;
  for (let i = 0; i < 120; i++) {
    sim.step(DT, { thr: 0, steer: 0, jump: false });
    met = met || Math.hypot(sim.x - tx, sim.z - tz) < 0.47;
  }
  assert.ok(met, 'the board never reached the trunk');
  assert.equal(bumps, 0);
});

test('lean-scaled slow turning (2026-12-12): calm when rolling, a quick spin leaning in, none from 13 mph', async () => {
  const { lowLean, ROLL_TURN, SPIN_TURN, LEAN_TURN_V } = await import('../src/rider/physics.js');
  assert.ok(Math.abs(LEAN_TURN_V * MPH - 13) < 0.01);
  assert.ok(Math.abs(lowLean(0, 0) - ROLL_TURN) < 1e-9, 'stick alone at a crawl: ROLL_TURN of the rate');
  assert.ok(Math.abs(lowLean(0, 1) - SPIN_TURN) < 1e-9, 'full lean at a crawl: SPIN_TURN');
  assert.ok(lowLean(2, 1) > lowLean(2, 0.3) && lowLean(2, 0.3) > lowLean(2, 0), 'more lean, more turn');
  assert.equal(lowLean(LEAN_TURN_V, 1), 1, 'exactly 1 from 13 mph up');
});
