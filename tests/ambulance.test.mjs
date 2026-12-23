// The ambulance (src/ambulance.js, docs/features/ambulance.md). The owner: "If you crash from a
// 30mph+ nosedive there should be an ambulance and the ride is over."
import test from 'node:test';
import assert from 'node:assert/strict';
import { Ambulance, AMBULANCE_V, APPROACH, DISPATCH_DELAY, SHOW_TIME, STOP_GAP, NOSE, needsAmbulance, rideStats, rideOverLine, clock } from '../src/ambulance.js';
import { BoardSim, V_NOSE, steerToward } from '../src/rider/physics.js';
import { nearestTrail, surfaceHeight, trailHeading, trailX } from '../src/world/land.js';
import { wrapAngle } from '../src/util.js';
import { DT, MPH } from './helpers.mjs';

const mph = (m) => m / MPH;
const body = (s, d = 0) => ({ x: trailX(s) + d, z: s });

test('30 mph: AMBULANCE_V is the nosedive speed on the flat', () => {
  assert.equal(AMBULANCE_V, V_NOSE);
  assert.ok(Math.abs(AMBULANCE_V * MPH - 30) < 0.01);
});

test('only a nosedive at 30 mph or more sends it; riding switch counts', () => {
  assert.equal(needsAmbulance('nosedive', mph(29.9)), false);
  assert.equal(needsAmbulance('nosedive', mph(30.1)), true);
  assert.equal(needsAmbulance('nosedive', -mph(30.1)), true, 'riding switch: |v|');
  assert.equal(needsAmbulance('nosedive', -mph(29.9)), false);
  for (const cause of ['rock', 'tree', 'landing', 'sideways', 'water', 'cabin', 'sign', 'landmark', 'wobble', '']) assert.equal(needsAmbulance(cause, mph(40)), false, cause);
});

test('a slow nosedive, then a fast one in the same ride: one ambulance, for the fast one', () => {
  const a = new Ambulance();
  assert.equal(a.crash('nosedive', mph(29.9), { x: 0, z: 1 }), false);
  assert.equal(a.holds, false);
  assert.equal(a.crash('rock', mph(35), { x: 0, z: 1 }), false);
  assert.equal(a.crash('nosedive', mph(31), { x: 0, z: 1 }), true);
  assert.equal(a.state, 'dispatched');
  assert.ok(Math.abs(a.speed * MPH - 31) < 1e-9);
  assert.equal(a.crash('nosedive', mph(33), { x: 0, z: 1 }), false, 'one per ride');
});

test('health knockout: any cause sends it once (reason health); a 30 mph+ nosedive stays reason nosedive', () => {
  const a = new Ambulance();
  assert.equal(a.crash('rock', mph(15), { x: 0, z: 1 }), false, 'not out: a fall as before');
  assert.equal(a.crash('rock', mph(15), { x: 0, z: 1 }, true), true, 'out of health');
  assert.equal(a.reason, 'health');
  assert.equal(a.cause, 'rock');
  assert.equal(a.holds, true, 'respawn() refuses while it holds the ride');
  assert.equal(a.crash('landing', mph(10), { x: 0, z: 1 }, true), false, 'exactly one');
  assert.equal(a.crash('nosedive', mph(31), { x: 0, z: 1 }, true), false);
  a.reset();
  assert.equal(a.reason, '');
  assert.equal(a.crash('nosedive', mph(31), { x: 0, z: 1 }, true), true);
  assert.equal(a.reason, 'nosedive', 'a big nosedive keeps its own reason (and its screen)');
  const b = new Ambulance();
  assert.equal(b.crash('water', mph(6), { x: 0, z: 1 }, true), true);
  assert.equal(b.reason, 'health');
});

/** Run an ambulance to the end beside a body lying at trail point s; returns the states seen, in order, with their times. */
function runOut(a, b, seconds = 40, dt = 1 / 60) {
  const seen = [{ state: a.state, t: 0 }];
  let t = 0;
  let minGap = Infinity;
  let maxV = 0;
  for (; t < seconds && a.state !== 'over'; t += dt) {
    a.step(dt, b);
    if (a.state !== seen[seen.length - 1].state) seen.push({ state: a.state, t });
    if (a.shown) minGap = Math.min(minGap, Math.hypot(a.x - b.x, a.z - b.z));
    maxV = Math.max(maxV, a.v);
    assert.ok(Number.isFinite(a.x) && Number.isFinite(a.y) && Number.isFinite(a.z), 'finite');
  }
  return { seen, t, minGap, maxV };
}

test('the sequence: dispatched -> arriving -> stopped -> over, in order and on time; it stops short of the body, off to the side', () => {
  for (const s of [600, 2400, 9100]) {
    for (const way of [1, -1]) {
      const a = new Ambulance();
      const b = body(s, 0.6);
      a.crash('nosedive', mph(31), { x: 0, z: way });
      const r = runOut(a, b);
      assert.deepEqual(r.seen.map((x) => x.state), ['dispatched', 'arriving', 'stopped', 'over'], `s ${s}`);
      for (let i = 1; i < r.seen.length; i++) assert.ok(r.seen[i].t >= r.seen[i - 1].t);
      assert.ok(Math.abs(r.seen[1].t - DISPATCH_DELAY) < 0.05);
      const drive = r.seen[2].t - r.seen[1].t;
      assert.ok(drive > APPROACH / 12 && drive < APPROACH / 12 + 6, `drove in ${drive.toFixed(1)} s`);
      assert.ok(Math.abs(r.seen[3].t - r.seen[2].t - SHOW_TIME) < 0.05);
      assert.ok(r.maxV <= 12 + 1e-9);
      // where it stopped: its middle STOP_GAP + NOSE along the trail from the body, on the other side
      const gap = Math.hypot(a.x - b.x, a.z - b.z);
      assert.ok(gap > STOP_GAP + NOSE - 1.2 && gap < STOP_GAP + NOSE + 1.5, `s ${s}: ${gap.toFixed(2)} m from the body`);
      assert.ok(r.minGap > STOP_GAP + 1, `s ${s}: never over the body (closest ${r.minGap.toFixed(2)} m)`);
      const n = nearestTrail(a.x, a.z, {});
      assert.ok(n.d < -0.8, `s ${s}: the other side from the body (d ${n.d.toFixed(2)})`);
      // came from ahead of where the player was going, so it faces back at them
      const way2 = Math.cos(a.yaw - trailHeading(n.s));
      assert.ok(way2 * way < -0.8, `s ${s}: faces the way it came`);
      assert.ok((n.s - b.z) * way > 0, `s ${s}: stopped on the ahead side`);
      assert.ok(Math.abs(a.y - surfaceHeight(a.x, a.z)) < 0.6, 'on the ground');
      // the medics got out and are beside the rider
      assert.equal(a.medics.length, 2);
      for (const m of a.medics) {
        const d = Math.hypot(m.x - b.x, m.z - b.z);
        assert.ok(d > 0.5 && d < 1.3, `a medic ${d.toFixed(2)} m from the rider`);
      }
      assert.equal(a.over, true);
      assert.equal(a.holds, true);
    }
  }
});

test('Ride again (reset) clears it: idle, nothing shown, and a new ride may send one again', () => {
  const a = new Ambulance();
  a.crash('nosedive', mph(32), { x: 0, z: 1 });
  runOut(a, body(1500));
  a.reset();
  assert.equal(a.state, 'idle');
  assert.equal(a.holds, false);
  assert.equal(a.shown, false);
  assert.equal(a.medics.length, 0);
  assert.equal(a.crash('nosedive', mph(30.5), { x: 0, z: 1 }), true);
});

test('the ride-over numbers, in the HUD units', () => {
  assert.equal(clock(0), '0:00');
  assert.equal(clock(65.9), '1:05');
  assert.equal(clock(3725), '1:02:05');
  const us = Object.fromEntries(rideStats({ distance: 1609.344 * 2.5, time: 125, top: mph(31.24), nose: mph(30.4), metric: false }));
  assert.deepEqual(us, { Distance: '2.50 mi', 'Ride time': '2:05', 'Top speed': '31.2 mph', 'Nosedive at': '30.4 mph', Falls: '0', 'Damage taken': '0' });
  const si = Object.fromEntries(rideStats({ distance: 4020, time: 59, top: 10, nose: 13.5, metric: true }));
  assert.deepEqual(si, { Distance: '4.02 km', 'Ride time': '0:59', 'Top speed': '36.0 km/h', 'Nosedive at': '48.6 km/h', Falls: '0', 'Damage taken': '0' });
  // out of health: the fall that did it instead of a nosedive speed, and the falls and damage taken
  const ko = Object.fromEntries(rideStats({ distance: 1609.344, time: 300, top: mph(20), nose: 0, metric: false, falls: 6, taken: 104.4, reason: 'health', lastFall: 'a hard landing' }));
  assert.deepEqual(ko, { Distance: '1.00 mi', 'Ride time': '5:00', 'Top speed': '20.0 mph', 'Last fall': 'Hard landing', Falls: '6', 'Damage taken': '104' });
  assert.match(rideOverLine('health', 'a hard landing'), /^Out of health after a hard landing\./);
  assert.match(rideOverLine('nosedive'), /nosedive/);
});

// --- with the board: held at 31 mph with full lean on a flat stretch of the real trail, it nosedives
// and that sends the ambulance; at 29 mph it does not dive at all.
function flatStretch() {
  for (let s = 300; s < 30000; s += 10) {
    let st = 0;
    for (let t = s - 20; t < s + 50; t += 2) st = Math.max(st, Math.abs(trailX(t + 1) - trailX(t - 1)) / 2);
    if (st > 0.5) continue;
    const g = (a, w) => (surfaceHeight(trailX(a + w), a + w) - surfaceHeight(trailX(a), a)) / w;
    if (Math.abs(g(s, 40)) < 0.006 && Math.abs(g(s, 20)) < 0.012 && Math.abs(g(s + 20, 20)) < 0.012) return s;
  }
  throw new Error('no flat stretch');
}
function holdAt(s, mphHeld, sw = 1) {
  const sim = new BoardSim([], s);
  sim.obstacles = false;
  sim.yaw = trailHeading(s) + (sw > 0 ? 0 : Math.PI);
  sim.travelSign = sw;
  sim.measureGrade();
  const amb = new Ambulance();
  let sent = false;
  sim.onCrash = (cause, v) => {
    sent = amb.crash(cause, v, { x: Math.sin(sim.yaw) * sim.travelSign, z: Math.cos(sim.yaw) * sim.travelSign });
  };
  const nt = { s: 0, d: 0 };
  for (let t = 0; t < 3.5 && !sim.crashed; t += DT) {
    sim.v = mph(mphHeld) * sw;
    nearestTrail(sim.x, sim.z, nt);
    const tz = nt.s + 5 + Math.abs(sim.v) * 0.7;
    const travelYaw = sim.yaw + (sw > 0 ? 0 : Math.PI);
    sim.step(DT, { thr: sw, steer: steerToward(wrapAngle(Math.atan2(trailX(tz) - sim.x, tz - sim.z) - travelYaw)) });
  }
  return { sim, sent, amb };
}

test('the board: full lean held at 31 mph on the flat nosedives and sends the ambulance, riding switch too; 29 mph does neither', () => {
  const s = flatStretch();
  for (const sw of [1, -1]) {
    const r = holdAt(s, 31, sw);
    assert.equal(r.sim.crashCause, 'nosedive', `sw ${sw}`);
    assert.equal(r.sent, true, `sw ${sw}`);
    assert.ok(r.amb.speed * MPH > 30.9);
    // and it runs out to the ride being over, beside where the board went down
    const out = runOut(r.amb, { x: r.sim.x, z: r.sim.z });
    assert.equal(out.seen.at(-1).state, 'over');
  }
  const slow = holdAt(s, 29);
  assert.equal(slow.sim.crashed, false);
  assert.equal(slow.sent, false);
});
