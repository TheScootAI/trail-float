// Berms on the bends, the pump track after each mountain and the circuit beside it
// (land.js: trailBerms, bermStrength, trailPumps, pumpCircuitAt; physics.js: the bank and the pump).
// The owner: "Add a pump track section and some berms to ride up on corners".
import test from 'node:test';
import assert from 'node:assert/strict';
import { A_LAT_TRAIL, BANK_MAX, BoardSim, G, PUMP, V_PUSHBACK, steerToward, trailSpeed } from '../src/rider/physics.js';
import { Buddy } from '../src/rider/buddy.js';
import {
  BERM_REACH, BERM_START, CIRCUIT_LAP, SIGN_RADIUS, TRAIL_HALF_WIDTH,
  bermStrength, cabinDistance, inLongSteep, circuitNearest, circuitPoint, dirtDistance, groundHeight, nearestTrail, pumpCircuitAt, pumpDistance, pumpParameter, pumpSigns, signCollide,
  surfaceHeight, trailAhead, trailBends, trailBerms, trailBridges, trailCurvature, trailDrops, trailDX, trailHeight, trailLandmarks, trailLength, trailObstacles, trailPlaces, trailPumps, trailSigns, trailX, treeDensity, tutorialSigns, waterAt,
} from '../src/world/land.js';
import { wrapAngle } from '../src/util.js';
import { brushZone } from '../src/world/brushplan.js';
import { autopilotSteer, autopilotThrottle, cruise, DT, offLine } from './helpers.mjs';

const END = 31200; // sixty places: seven mountains (three more of their slots are Sidewinders), and so seven pump tracks
const pumps = trailPumps(0, END);
const places = trailPlaces(0, END + 600);
// (a Sidewinder's switchbacks are all berms, on hairpins ridden slowly: tests/sidewinder.test.mjs has those.
// Here its zone is set aside like a mountain's, and `berms` is every other berm.)
const zone = (p) => p.type === 'mountain' || p.type === 'sidewinder';
const onMountain = (s) => places.some((p) => zone(p) && Math.abs(s - p.s0) < p.half);
const berms = trailBerms(0, END).filter((b) => !onMountain(b.apex));
const inPump = (s) => pumps.some((p) => s > p.a && s < p.b);
const plain = berms.filter((b) => !inPump(b.apex));
/** The point d metres to the +x side of the centre line at parameter s. */
const beside = (s, d) => {
  const dx = trailDX(s);
  const inv = 1 / Math.sqrt(1 + dx * dx);
  return [trailX(s) + inv * d, s - dx * inv * d];
};
const signed = (s) => (trailDX(s + 0.1) - trailDX(s - 0.1)) / 0.2 / Math.pow(1 + trailDX(s) ** 2, 1.5);
const sample = { h: 0, d: 0, s: 0, q: 0, b: 0 };

test('berms stand on a good share of the real corners, never on a mountain or before the tutorial is over', () => {
  // about one every 200 m of the ordinary trail, plus every bend of every pump track (a brush run has
  // the tread to itself: 13 fewer since they came, measured 2026-11-30)
  assert.ok(plain.length >= 100 && plain.length <= 220, `${plain.length} berms on the ordinary trail in ${END} m`);
  assert.ok(berms.length - plain.length >= 3 * pumps.length, `${berms.length - plain.length} berms on ${pumps.length} pump tracks`);
  for (const b of berms) {
    assert.ok(b.apex >= BERM_START, `a berm at ${b.apex}`);
    assert.ok(!onMountain(b.apex), `a berm on the mountain at ${b.apex}`);
    assert.ok(b.height > 0.05 && b.height <= 1.0, `berm at ${b.apex}: ${b.height.toFixed(2)} m high`);
    assert.ok(b.radius < 45, `berm at ${b.apex} on a ${b.radius.toFixed(0)} m bend`);
    if (!inPump(b.apex)) assert.ok(b.radius <= 32 && b.turn > 0.43, `berm at ${b.apex}: ${b.radius.toFixed(0)} m, ${(b.turn * 57.3).toFixed(0)} degrees`);
  }
  // most of the tight ones have one, few of the wide ones
  let tight = 0;
  let tightWith = 0;
  let s = 200;
  while (s < END) {
    const k = trailCurvature(s);
    if (k > 1 / 22 && !onMountain(s) && !inPump(s) && !inLongSteep(s, 0) && !brushZone(s, 30)) { // (a long steep or a brush run has the tread to itself: no berms)
      tight++;
      if (Math.abs(bermStrength(s)) > 0.2) tightWith++;
    }
    s += 2;
  }
  // (0.6 before the long steeps: what bends there are just beyond one fade out with it)
  assert.ok(tightWith / tight > 0.57 && tightWith / tight < 0.95, `${Math.round((100 * tightWith) / tight)}% of the trail tighter than 22 m is bermed`);
});

test('the list and the table are the same however they are asked for', () => {
  const key = (list) => list.map((b) => `${b.apex}:${b.dir}:${b.height.toFixed(4)}`).join(' ');
  const whole = key(trailBerms(0, END)); // (a Sidewinder's too)
  for (const step of [137, 256, 1111]) {
    const parts = [];
    for (let a = Math.floor(END / step) * step; a >= 0; a -= step) parts.unshift(...trailBerms(a, Math.min(a + step, END)));
    assert.equal(key(parts), whole, `in ${step} m pieces`);
  }
  const at = [321.3, 1024, 1366.2, 2306.7, 12800, 25600.25];
  const first = at.map(bermStrength);
  trailBerms(0, END); // (walks every chunk: the cache has turned over)
  assert.deepEqual(at.map(bermStrength), first);
});

test('a berm is on the outside of its bend, rises and falls with it, and never steps along the trail', () => {
  let worst = 0;
  for (let s = 0; s < END; s += 0.25) {
    const T = bermStrength(s);
    if (T === 0) continue;
    // the wall is on the side the trail turns away from
    if (Math.abs(T) > 0.02) assert.ok(T * signed(s) < 0, `the berm at ${s} is on the inside of its bend`);
    worst = Math.max(worst, Math.abs(bermStrength(s + 0.1) - T));
  }
  assert.ok(worst < 0.03, `a berm's crest changes ${(worst * 100).toFixed(1)} cm in 0.1 m of s`);
  for (const b of berms.filter((x) => x.height > 0.3 && Math.abs(bermStrength(x.apex)) > 0.3).slice(0, 60)) {
    // across the apex: nothing on the inside, a wall up to 36 degrees on the outside, its crest about 2.7 m out
    const T = bermStrength(b.apex);
    assert.equal(Math.sign(T), b.outside);
    const [xi, zi] = beside(b.apex, -b.outside * 1.5);
    groundHeight(xi, zi, sample);
    // (on a pump track the inside has the sides of the rollers: marked q = 0.5, never a wall's crest)
    if (inPump(b.apex)) assert.ok(sample.b === 0 || sample.q === 0.5);
    else assert.equal(sample.b, 0, `berm at ${b.apex}: dirt on the inside of the bend`);
    let steepest = 0;
    let top = 0;
    let prev = null;
    for (let d = 0; d <= BERM_REACH + 0.5; d += 0.1) {
      const [x, z] = beside(b.apex, b.outside * d);
      groundHeight(x, z, sample);
      top = Math.max(top, sample.b);
      if (prev !== null && d <= 2.7) steepest = Math.max(steepest, (sample.b - prev) / 0.1);
      prev = sample.b;
    }
    assert.ok(Math.abs(top - Math.abs(T)) < 0.03, `berm at ${b.apex}: ${top.toFixed(2)} m against ${Math.abs(T).toFixed(2)}`);
    assert.ok(steepest < BANK_MAX + 0.03, `berm at ${b.apex}: ${((Math.atan(steepest) * 180) / Math.PI).toFixed(0)} degrees`);
    if (Math.abs(T) > 0.8) assert.ok(steepest > Math.tan((21 * Math.PI) / 180), `berm at ${b.apex}: only ${((Math.atan(steepest) * 180) / Math.PI).toFixed(0)} degrees at the lip`);
    // and along it, on the wall, the surface a wheel rides on never jumps (0.1 m of trail at a time)
    for (const d of [0.8, 1.6, 2.4]) {
      let last = null;
      for (let s = b.s0 - 2; s < b.s1 + 2; s = trailAhead(s, 0.1)) {
        const [x, z] = beside(s, b.outside * d);
        const y = surfaceHeight(x, z) - trailHeight(s); // (against the tread, which has its own kickers and drops)
        if (last !== null) assert.ok(Math.abs(y - last) < 0.05, `berm at ${b.apex}: the wall steps ${(Math.abs(y - last) * 100).toFixed(0)} cm at ${s.toFixed(1)}, ${d} m out`);
        last = y;
      }
    }
  }
});

test('no berm in water, on a bridge, in a cabin yard, under a sign post or against a landmark', () => {
  const bridges = trailBridges(0, END);
  for (let s = BERM_START; s < END; s += 1) {
    const T = bermStrength(s);
    if (Math.abs(T) < 0.03) continue;
    for (const d of [0.5, 2, 3.5]) {
      const [x, z] = beside(s, Math.sign(T) * d);
      assert.ok(waterAt(x, z) > 1.5, `berm at ${s} is ${waterAt(x, z).toFixed(1)} m from water`);
      assert.ok(cabinDistance(x, z) > 9, `berm at ${s} in a cabin's yard`);
    }
    assert.ok(!bridges.some((br) => s > br.sA - 6 && s < br.sB + 6), `berm on the bridge at ${s}`);
  }
  for (const g of [...trailSigns(0, END), ...tutorialSigns()]) {
    groundHeight(g.x, g.z, sample);
    assert.ok(sample.b < 0.12, `the sign at ${g.s.toFixed(0)} stands ${sample.b.toFixed(2)} m up a berm`);
  }
  for (const lm of trailLandmarks(0, END)) {
    for (const o of lm.solids) {
      groundHeight(o.x, o.z, sample);
      assert.equal(sample.b, 0, `${lm.type} at ${lm.s.toFixed(0)} has a solid on a berm`);
    }
  }
});

test('plants keep off the berms: dirtDistance is 0 on a wall, and the trail distance elsewhere', () => {
  const nt = {};
  let walls = 0;
  for (const b of berms.slice(0, 40)) {
    const [x, z] = beside(b.apex, b.outside * 2);
    if (Math.abs(bermStrength(b.apex)) < 0.3) continue;
    assert.equal(dirtDistance(x, z, nearestTrail(x, z, nt)), 0);
    walls++;
    const [xi, zi] = beside(b.apex, -b.outside * 2);
    if (!inPump(b.apex)) assert.ok(Math.abs(dirtDistance(xi, zi, nearestTrail(xi, zi, nt)) - 2) < 0.05);
  }
  assert.ok(walls > 20);
});

// --- physics: the bank -----------------------------------------------------------------

/** A board standing on the trail at parameter s, d metres to the +x side, moving along it at v. */
function boardAt(s, d, v) {
  const sim = new BoardSim([], s);
  const [x, z] = beside(s, d);
  sim.x = x;
  sim.z = z;
  sim.y = sim.fy = sim.groundY = surfaceHeight(x, z);
  sim.v = v;
  sim.obstacles = false;
  return sim;
}
/** True if the tread through a bend has nothing of its own to throw a board (a kicker, a drop, rollers): these tests are about the wall. */
function smoothTread(b) {
  let last = null;
  let lastSlope = null;
  for (let s = trailAhead(b.s0, -25); s < b.s1 + 8; s = trailAhead(s, 0.25)) {
    const y = trailHeight(s);
    if (last !== null) {
      const slope = (y - last) / 0.25;
      if (lastSlope !== null && Math.abs(slope - lastSlope) / 0.25 > 0.05) return false; // (a 0.26 m roller's crest is 0.07, a kicker's lip far more)
      lastSlope = slope;
    }
    last = y;
  }
  return true;
}
const big = berms.filter((b) => !inPump(b.apex) && b.height > 0.8 && Math.abs(bermStrength(b.apex)) > 0.8 && b.radius < 21 && smoothTread(b));

test('a berm carries the turn: more lateral acceleration on the wall than the tyre has on the flat', () => {
  assert.ok(big.length >= 12, `${big.length} big berms on a smooth tread`);
  for (const b of big.slice(0, 12)) {
    // into the bend (steer > 0 turns right), 1.8 m up the wall
    const into = b.dir === 'right' ? 1 : -1;
    let sim = boardAt(b.apex, b.outside * 1.8, 9);
    for (let t = 0; t < 0.25; t += DT) sim.step(DT, { thr: 0.3, steer: into });
    const onWall = Math.abs(sim.latAccel / sim.steer); // (the lean is still building: per unit of it)
    const bank = Math.tan(Math.abs(sim.bank));
    assert.ok(onWall > A_LAT_TRAIL + 2, `berm at ${b.apex}: ${onWall.toFixed(1)} m/s^2 on the wall`);
    // ...by the banked-turn law, g (mu + t) / (1 - mu t), t the bank's tangent less the dead band (0.05):
    // at least g * t more than the flat
    const mu = A_LAT_TRAIL / G;
    const law = (G * (mu + bank - 0.05)) / (1 - mu * (bank - 0.05));
    assert.ok(Math.abs(onWall - law) < 1.5, `berm at ${b.apex}: ${onWall.toFixed(1)} against ${law.toFixed(1)}`);
    assert.ok(onWall > A_LAT_TRAIL + G * (bank - 0.05) - 0.5);
    assert.ok(sim.grounded && !sim.crashed);
    // the board sits on the wall: rolled the way the surface is (it rises toward the outside)
    assert.equal(Math.sign(sim.bank), b.outside, 'bank is + where the ground rises toward board +X, which is +x heading +z');
    // turning up the wall instead, the tyre has less than on the flat
    sim = boardAt(b.apex, b.outside * 1.8, 9);
    for (let t = 0; t < 0.12; t += DT) sim.step(DT, { thr: 0.3, steer: -into });
    assert.ok(Math.abs(sim.latAccel / sim.steer) < A_LAT_TRAIL - 1, `berm at ${b.apex}: ${Math.abs(sim.latAccel / sim.steer).toFixed(1)} m/s^2 turning up the wall`);
  }
  // on the flat tread it is what it always was
  const sim = new BoardSim([], 5);
  sim.obstacles = false;
  sim.v = 9;
  let most = 0;
  for (let t = 0; t < 0.3; t += DT) {
    sim.step(DT, { thr: 0.3, steer: 1 });
    most = Math.max(most, Math.abs(sim.latAccel / sim.steer));
  }
  assert.ok(most <= A_LAT_TRAIL + 0.01 && most > A_LAT_TRAIL - 0.2, `${most.toFixed(2)} m/s^2 on the flat`);
});

test('a rider who is not steering is drawn gently down a side slope', () => {
  for (const b of big.slice(0, 8)) {
    const sim = boardAt(b.apex, b.outside * 2, 6);
    for (let t = 0; t < 0.1; t += DT) sim.step(DT, { thr: 0, steer: 0 });
    assert.ok(sim.grounded && !sim.crashed);
    // toward the inside of the bend, which is downhill: a fraction of a metre per second squared
    assert.equal(Math.sign(sim.latAccel), -b.outside, 'pulled up the wall');
    assert.ok(Math.abs(sim.latAccel) > 0.3 && Math.abs(sim.latAccel) < 1.5, `pulled at ${Math.abs(sim.latAccel).toFixed(2)} m/s^2`);
    // and on the flat tread nothing pulls at all
    const flat = boardAt(b.apex, -b.outside * 0.3, 6);
    for (let t = 0; t < 0.1; t += DT) flat.step(DT, { thr: 0, steer: 0 });
    assert.ok(Math.abs(flat.latAccel) < 1e-9);
  }
});

/** Steer for a line `out` metres up the wall wherever there is one (0: the centre line), like autopilotSteer otherwise. */
function bermLineSteer(sim, out) {
  const nt = nearestTrail(sim.x, sim.z, {});
  const aim = 3 + Math.abs(sim.v) * 0.45;
  const tz = trailAhead(nt.s, aim);
  const T = bermStrength(tz);
  const [x, z] = beside(tz, Math.sign(T) * out * Math.min(1, Math.abs(T) / 0.6));
  return steerToward(wrapAngle(Math.atan2(x - sim.x, z - sim.z) - sim.yaw));
}

test('carving up the wall holds a bend at a speed the flat tread cannot', () => {
  // the tightest bermed bends: at 10.8 m/s a 17 m bend asks 6.9 m/s^2, more than the tyre's 6
  const tight = berms.filter((b) => !inPump(b.apex) && b.height > 0.8 && Math.abs(bermStrength(b.apex)) > 0.8 && b.radius < 18.5 && smoothTread(b)).slice(0, 8);
  assert.ok(tight.length >= 4, `${tight.length} tight bermed bends on a smooth tread`);
  let held = 0;
  for (const b of tight) {
    const need = (10.8 * 10.8) / b.radius;
    assert.ok(need > A_LAT_TRAIL + 0.25);
    const sim = new BoardSim([], trailAhead(b.s0, -40));
    sim.obstacles = false;
    sim.v = 10.8;
    let wide = 0;
    let most = 0;
    let slowest = 99;
    const nt = {};
    while (sim.z < b.s1 + 6 && !sim.crashed) {
      sim.step(DT, { thr: 0.6, steer: bermLineSteer(sim, 1.5) });
      sim.v = Math.max(sim.v, 10.8); // (held at speed: this is about the line, not the motor)
      sim.overload = 0;
      nearestTrail(sim.x, sim.z, nt);
      if (nt.s > b.s0 && nt.s < b.s1) {
        wide = Math.max(wide, nt.d * b.outside);
        most = Math.max(most, Math.abs(sim.latAccel));
        slowest = Math.min(slowest, sim.v);
      }
    }
    assert.equal(sim.crashed, false, `berm at ${b.apex}: ${sim.crashCause}`);
    assert.ok(wide < 2.7, `berm at ${b.apex}: went ${wide.toFixed(2)} m out, over the crest`);
    if (most > A_LAT_TRAIL + 0.5) held++;
  }
  assert.ok(held >= tight.length - 1, `only ${held} of ${tight.length} bends were carried by their berm`);
});

test('riding over the top of a berm is a tumble down its back at worst, not a launch', () => {
  for (const b of big.slice(0, 10)) {
    for (const v of [4, 8]) {
      const sim = boardAt(b.apex, 0, v);
      sim.yaw += -b.outside * -0.5; // half a radian toward the wall (increasing yaw turns toward +x)
      let high = 0;
      for (let t = 0; t < 2.5 && !sim.crashed; t += DT) {
        sim.step(DT, { thr: 0, steer: 0 });
        high = Math.max(high, sim.y - surfaceHeight(sim.x, sim.z));
      }
      assert.equal(sim.crashed, false, `berm at ${b.apex} at ${v} m/s: ${sim.crashCause}`);
      assert.ok(high < 1.2, `berm at ${b.apex} at ${v} m/s: ${high.toFixed(2)} m of air off the crest`);
    }
  }
});

test('the autopilot rides every bend, bermed or not: 20 km flat out, and the first 6 km at cruising speed', () => {
  // (from each mountain's foot to the next one's: the climbs have no berms, are ridden at a
  // crawl, and tests/mountain.test.mjs rides them)
  const mountains = places.filter(zone);
  for (const [speed, km] of [[10, 20], [7, 6]]) {
    let far = 0;
    let start = 0;
    for (const m of mountains) {
      const end = Math.min(m.s0 - m.half - 10, km * 1000);
      if (end <= start) break;
      const sim = new BoardSim([], start);
      const nt = {};
      for (let t = 0; sim.z < end; t += DT) {
        sim.step(DT, { thr: autopilotThrottle(sim, cruise(speed)(sim)), steer: autopilotSteer(sim) });
        assert.equal(sim.crashed, false, `${speed} m/s: ${sim.crashCause} at ${sim.z.toFixed(0)}`);
        assert.ok(t < 600, `${speed} m/s: stuck at ${sim.z.toFixed(0)}`);
        if (sim.grounded) far = Math.max(far, offLine(sim.x, sim.z, nt)); // (off its line: a slow area's lane, slowplan.js)
      }
      start = m.s0 + m.half + 2;
    }
    assert.ok(far < TRAIL_HALF_WIDTH + 0.1, `${speed} m/s: ${far.toFixed(2)} m off the centre line`);
  }
});

// --- the pump track ---------------------------------------------------------------------

test('a pump track follows every mountain: the first inside 2.5 km of trail, then every few km', () => {
  const mountains = places.filter((p) => p.type === 'mountain' && p.s0 < END - 600);
  assert.equal(pumps.length, mountains.length);
  assert.ok(pumps.length >= 7);
  const first = trailLength(0, pumps[0].a);
  assert.ok(first > 1200 && first < 2500, `the first pump track is ${first.toFixed(0)} m of trail in`);
  for (let i = 0; i < pumps.length; i++) {
    const p = pumps[i];
    const m = mountains[i];
    assert.ok(p.a > m.s0 + m.half && p.a < m.s0 + m.half + 20, 'it begins where the mountain ends');
    assert.ok(p.length > 150 && p.length < 250, `pump track at ${p.a}: ${p.length.toFixed(0)} m of trail`);
    if (i) assert.ok(p.a - pumps[i - 1].a > 2500 && p.a - pumps[i - 1].a < 6500); // (twice as far where the mountain between is a Sidewinder)
    // clear of the next place, of water, of landmarks, and of everything the ordinary trail has on it
    const next = places.find((q) => q.s0 > p.b);
    if (next.flat) assert.ok(p.b < next.s0 - next.flat[0] - next.flat[1], `pump track at ${p.a} runs into the ${next.type}`);
    for (let s = p.a; s <= p.b; s += 2) assert.ok(waterAt(trailX(s), s) > 15, `water ${waterAt(trailX(s), s).toFixed(0)} m from the pump track at ${s}`);
    assert.equal(trailLandmarks(p.a - 20, p.b + 20).length, 0);
    assert.equal(trailObstacles(p.a, p.b).length, 0, 'rocks on a pump track');
    assert.equal(trailDrops(p.a - 5, p.b + 30).length, 0, 'a drop on a pump track');
  }
});

test('its bends are an S no tighter than the ordinary trail and need no warning sign', () => {
  let roomy = 0;
  let both = 0;
  for (const p of pumps) {
    // (where the wander itself turns tighter under the zone's ends, the zone is no tighter than it was)
    assert.ok(p.radius > 15, `pump track at ${p.a}: a ${p.radius.toFixed(1)} m bend`);
    if (p.radius >= 17.3) roomy++;
    assert.ok(Math.abs(p.amp) > 2 && Math.abs(p.amp) < 7 && p.P >= 52 && p.P <= 72);
    // riders are not slowed for it (trailSpeed is for bends under 15 m)
    for (let s = p.a; s < p.b; s += 5) assert.equal(trailSpeed(s), Infinity);
    // berm turns one way and the other: three or more with full walls, but for a zone the wander left little room in
    const mine = berms.filter((b) => b.apex > p.a && b.apex < p.b && b.height > 0.6);
    assert.ok(mine.length >= (p.radius < 17.3 ? 1 : 3), `pump track at ${p.a}: ${mine.length} berm turns`);
    if (new Set(mine.map((b) => b.dir)).size === 2) both++;
  }
  // (where the long sweep of the trail is itself a bend one way, the S only shows on that side)
  assert.ok(both >= pumps.length - 3, `${both} of ${pumps.length} have berm turns both ways`);
  assert.ok(roomy >= pumps.length - 2, `${roomy} of ${pumps.length} keep every bend over 17.3 m`);
  const sharp = trailBends(0, END).filter((b) => inPump(b.apex));
  // (only where the wander was that tight already: the sign is the truth there)
  assert.ok(sharp.length <= 2, `${sharp.length} signed bends in pump tracks`);
  assert.ok(sharp.every((b) => b.radius > 15 && b.severity === 'sharp' && pumps.find((p) => b.apex > p.a && b.apex < p.b).radius < 17.3));
  assert.ok(SIGN_RADIUS < 17.3);
});

test('its rollers are laid out in metres of trail, smooth, and sized to be pumped', () => {
  const variety = new Set();
  for (const p of pumps) {
    assert.ok(p.rollers >= 14 && p.rollers <= 24, `${p.rollers} rollers`);
    assert.ok(p.rollerH >= 0.36 && p.rollerH <= 0.44);
    variety.add(`${p.rollers}:${p.dir}`);
    for (const r of p.runs) {
      assert.ok(r.L > 6.8 && r.L < 9.6, `rollers ${r.L.toFixed(2)} m apart`);
      // the crest: where a board leaves the ground, v^2 * curvature = g
      const lift = Math.sqrt(G / ((p.rollerH / 2) * (2 * Math.PI / r.L) ** 2));
      assert.ok(lift > 7.5 && lift < 11, `rollers ${r.L.toFixed(1)} m apart lift off at ${lift.toFixed(1)} m/s`);
    }
    // the tread itself, every 0.1 m of trail: no step, slopes a board can ride, crests every roller's length
    let last = null;
    let steepest = 0;
    let crests = 0;
    let rising = false;
    for (let u = 0; u < p.length; u += 0.1) {
      const s = pumpParameter(p, u);
      const y = surfaceHeight(trailX(s), s);
      if (last !== null) {
        const slope = (y - last) / 0.1;
        steepest = Math.max(steepest, Math.abs(slope));
        if (rising && slope < -0.01) {
          crests++;
          rising = false;
        } else if (slope > 0.01) rising = true;
      }
      last = y;
    }
    assert.ok(steepest < 0.38, `pump track at ${p.a}: a slope of ${steepest.toFixed(2)}`); // (a roller's face is 0.19 at most, the table's ramp 0.22, on whatever grade the trail has there)
    assert.ok(crests >= p.rollers && crests <= p.rollers + 6, `pump track at ${p.a}: ${crests} crests for ${p.rollers} rollers and a table`);
    assert.ok(Math.abs(pumpDistance(p, pumpParameter(p, 77)) - 77) < 0.05);
  }
  assert.ok(variety.size >= 5, 'they are not all alike');
});

/** Ride pump track p from 40 m before it to its end. Returns what happened in it. */
function ridePump(p, { speed, thr, pumping = true, friends = false }) {
  const sim = new BoardSim([], p.a - 40);
  sim.pumping = pumping;
  sim.v = speed;
  const buddies = friends ? [new Buddy(0), new Buddy(1)] : [];
  for (const b of buddies) {
    b.place(sim);
    b.nextFall = Infinity;
    b.yieldIn = Infinity;
  }
  const r = { sim, off: 0, friendOff: 0, air: 0, longest: 0, pushback: 0, min: 99, max: 0, time: 0, pops: 0, buddies };
  sim.onPop = () => r.pops++;
  const nt = {};
  for (let t = 0; t < 300 && sim.z < p.b && !sim.crashed; t += DT) {
    const inside = sim.z > p.a + 12;
    sim.step(DT, { thr: inside && thr !== undefined ? thr : autopilotThrottle(sim, cruise(speed)(sim)), steer: autopilotSteer(sim), jump: false });
    for (const b of buddies) {
      b.step(DT, sim);
      if (b.sim.z > p.a && b.sim.z < p.b) r.friendOff = Math.max(r.friendOff, offLine(b.sim.x, b.sim.z, nt));
    }
    if (!inside) continue;
    r.time += DT;
    r.off = Math.max(r.off, offLine(sim.x, sim.z, nt));
    r.min = Math.min(r.min, sim.v);
    r.max = Math.max(r.max, sim.v);
    r.pushback = Math.max(r.pushback, sim.pushback);
    if (!sim.grounded) {
      r.air += DT;
      r.longest = Math.max(r.longest, sim.airTime);
    }
  }
  r.mean = trailLength(p.a + 12, sim.z) / r.time;
  return r;
}

test('the autopilot and the friends ride every pump track clean at 4, 7 and 10 m/s', () => {
  for (const p of [pumps[0], pumps[1], pumps[4], pumps[6]]) {
    for (const speed of [4, 7, 10]) {
      const r = ridePump(p, { speed, friends: true });
      const at = `pump track at ${p.a}, ${speed} m/s`;
      assert.equal(r.sim.crashed, false, `${at}: ${r.sim.crashCause}`);
      for (const b of r.buddies) assert.equal(b.sim.crashed, false, `${at}: a friend wiped out (${b.sim.crashCause})`);
      assert.ok(r.off < TRAIL_HALF_WIDTH + 0.3, `${at}: ${r.off.toFixed(2)} m off the centre line`);
      assert.ok(r.friendOff < TRAIL_HALF_WIDTH + 0.8, `${at}: a friend ${r.friendOff.toFixed(2)} m off the centre line`);
      assert.ok(r.pushback < 0.15, `${at}: pushback ${r.pushback.toFixed(2)} (the beep)`);
      // no air at trail speeds; small air off the crests flat out
      if (speed <= 7) assert.equal(r.air, 0, `${at}: ${r.air.toFixed(2)} s of air`);
      else assert.ok(r.longest < 0.4, `${at}: ${r.longest.toFixed(2)} s in the air off one crest`);
    }
  }
  const fast = ridePump(pumps[0], { speed: 10 });
  assert.ok(fast.air > 0.05, 'at 10 m/s the crests give a little air');
});

test('pumping: the same steady lean comes out of the rollers faster, and a neutral rider is carried through', () => {
  // (the tread runs through a zone at one steady grade, whatever the land does: up to 8% on the steepest)
  assert.ok(pumps.every((p) => Math.abs(p.grade) < 0.09));
  for (const p of pumps.slice(0, 2)) {
    assert.ok(Math.abs(p.grade) < 0.04);
    const lean = ridePump(p, { speed: 6, thr: 0.25 });
    const flat = ridePump(p, { speed: 6, thr: 0.25, pumping: false });
    const at = `pump track at ${p.a}`;
    assert.equal(lean.sim.crashed || flat.sim.crashed, false);
    // without pumping the rollers are worth nothing either way (what a flat stretch gives at this lean)
    assert.ok(flat.mean > 6 && flat.mean < 7.2, `${at}: ${flat.mean.toFixed(2)} m/s without pumping`);
    assert.ok(lean.mean > flat.mean + 0.8 && lean.mean < flat.mean + 2.6, `${at}: ${lean.mean.toFixed(2)} m/s against ${flat.mean.toFixed(2)}`);
    // it never pumps anyone into pushback
    assert.ok(lean.max < V_PUSHBACK && lean.pushback < 0.15, `${at}: ${lean.max.toFixed(2)} m/s`);
    const coast = ridePump(p, { speed: 6, thr: 0 });
    const dead = ridePump(p, { speed: 6, thr: 0, pumping: false });
    assert.ok(coast.sim.z >= p.b && coast.min > 2.5, `${at}: a neutral rider got to ${coast.sim.z.toFixed(0)}, slowest ${coast.min.toFixed(2)}`);
    assert.ok(dead.sim.z < p.b - 20, `${at}: a rider who does not pump rolled all the way through`);
  }
  assert.ok(PUMP > 1);
});

test('the jump button still hops on a pump track', () => {
  const p = pumps[0];
  const sim = new BoardSim([], p.a + 60);
  let pops = 0;
  let landed = 0;
  sim.onPop = () => pops++;
  sim.onLand = () => landed++;
  for (let t = 0; t < 4; t += DT) sim.step(DT, { thr: cruise(6)(sim), steer: autopilotSteer(sim), jump: t > 2 && t < 2.1 });
  assert.equal(pops, 1);
  assert.equal(landed, 1);
  assert.equal(sim.crashed, false);
});

test('a brown PUMP TRACK sign stands at each run-in, clear of the tread', () => {
  const signs = pumpSigns(0, END);
  assert.equal(signs.length, pumps.length);
  const nt = {};
  const hit = {};
  for (const g of signs) {
    assert.equal(g.kind, 'pump');
    const d = Math.abs(nearestTrail(g.x, g.z, nt).d);
    assert.ok(d > 1.8 && d < 2.4, `sign ${d.toFixed(2)} m from the centre line`);
    const u = pumpDistance(g.zone, g.s);
    assert.ok(u > 15 && u < pumpDistance(g.zone, g.zone.circuit.sJ) - 3, 'a few metres before the spur');
    assert.ok(signCollide(g.x, g.z, 0.2, hit), 'the post can be hit');
    assert.equal(signCollide(trailX(g.s), g.s, 0.2, hit), null);
  }
  // they are not warning signs: trailSigns still has exactly one per sharp bend (tests/signs.test.mjs)
  assert.ok(trailSigns(0, END).every((g) => g.kind === undefined));
});

// --- the circuit --------------------------------------------------------------------------

const circuits = pumps.map((p) => p.circuit);

test('every pump track has a circuit beside its run-in: a closed oval of tread 60 to 90 m round', () => {
  assert.ok(circuits.every(Boolean), 'a pump track without a circuit');
  assert.ok(CIRCUIT_LAP > 60 && CIRCUIT_LAP < 90, `${CIRCUIT_LAP.toFixed(1)} m a lap`);
  const nt = {};
  const pt = {};
  for (const c of circuits) {
    const p = c.p;
    let nearest = Infinity;
    let across = 0;
    for (let t = 0; t < CIRCUIT_LAP; t += 0.5) {
      circuitPoint(c, t, pt);
      nearest = Math.min(nearest, Math.abs(nearestTrail(pt.x, pt.z, nt).d));
      across = Math.max(across, Math.hypot(pt.x - c.x, pt.z - c.z));
      // tread: groundHeight says so, and a board on it is on trail
      groundHeight(pt.x, pt.z, sample);
      assert.ok(Math.abs(sample.d) < 0.05, `circuit at ${p.a}: ${sample.d.toFixed(2)} m from tread on its own centre line`);
      assert.ok(Math.abs(circuitNearest(c, pt.x, pt.z).d) < 1e-6);
      assert.ok(treeDensity(pt.x, pt.z) === 0, 'trees on the circuit');
      assert.ok(waterAt(pt.x, pt.z) > 10);
      assert.ok(pt.z > p.a - 2 && pt.z < p.b);
    }
    assert.ok(nearest >= 9.5 && nearest < 16, `circuit at ${p.a}: ${nearest.toFixed(1)} m from the trail at its nearest`);
    assert.ok(across * 2 > 30 && across * 2 < 40);
    // the spur joins the trail's run-in to the near straight
    const spur = Math.hypot(c.qx - c.xJ, c.qz - c.zJ);
    assert.ok(spur > 9 && spur < 28, `a spur of ${spur.toFixed(1)} m`);
    // ...at the tread's own height, and it meets the near straight, which is lapped the way the trail runs
    assert.ok(Math.abs(c.level - trailHeight(c.sJ)) < 0.02);
    assert.ok(Math.abs(circuitNearest(c, c.qx, c.qz).d) < 1e-6);
    const along = circuitPoint(c, circuitNearest(c, c.qx, c.qz).t, pt).yaw - Math.atan(trailDX(c.sJ));
    assert.ok(Math.cos(along) > 0.99, 'the near straight runs against the trail');
    for (let f = 0; f <= 1; f += 0.05) {
      groundHeight(c.xJ + (c.qx - c.xJ) * f, c.zJ + (c.qz - c.zJ) * f, sample);
      assert.ok(Math.abs(sample.d) < 0.05, 'the spur is tread');
    }
    assert.equal(pumpCircuitAt(c.x, c.z)?.p.a, p.a);
    assert.equal(pumpCircuitAt(trailX(p.a + 80), p.a + 80), null);
  }
});

test('the circuit leaves the trail alone, and its own surface never steps', () => {
  const pt = {};
  for (const c of circuits) {
    const p = c.p;
    // the trail's tread beside it is exactly the tread: its profile, dished, nothing else
    for (let s = p.a - 10; s < p.a + 60; s += 0.5) {
      for (const d of [-0.9, -0.4, 0, 0.4, 0.9]) {
        const [x, z] = beside(s, d);
        const dish = 0.05 * (1 - Math.min(1, Math.abs(d) / TRAIL_HALF_WIDTH) ** 2 * (3 - 2 * Math.min(1, Math.abs(d) / TRAIL_HALF_WIDTH)));
        if (Math.abs(bermStrength(s)) > 0) continue;
        assert.ok(Math.abs(surfaceHeight(x, z) - (trailHeight(s) - dish)) < 0.045, `circuit at ${p.a}: the trail's tread is off by ${(surfaceHeight(x, z) - trailHeight(s) + dish).toFixed(3)} at ${s}`);
      }
    }
    // round the lap, on the centre line and either side of it, 0.1 m at a time
    for (const side of [-1, 0, 1]) {
      let last = null;
      let proud = 0;
      const at = (t) => {
        circuitPoint(c, t, pt);
        return surfaceHeight(pt.x + Math.cos(pt.yaw) * side, pt.z - Math.sin(pt.yaw) * side);
      };
      for (let t = 0; t <= CIRCUIT_LAP + 0.1; t += 0.1) {
        const y = at(t);
        if (last !== null) assert.ok(Math.abs(y - last) < 0.04, `circuit at ${p.a}: a step of ${(Math.abs(y - last) * 100).toFixed(0)} cm at ${t.toFixed(1)} m round`);
        last = y;
        // a roller's crest stands this far above the troughs either side of it (they are 7 m apart)
        if (side === 0) proud = Math.max(proud, y - (at(t - 3.5) + at(t + 3.5)) / 2);
      }
      if (side === 0) assert.ok(proud > 0.3 && proud < 0.5, `rollers ${proud.toFixed(2)} m high`);
    }
    // straight lines across the whole thing: the ground is one surface (the turns' walls are the steepest thing)
    let seed = 7 + p.k;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    let step = 0;
    for (let i = 0; i < 60; i++) {
      const a = rnd() * Math.PI * 2;
      const x0 = c.x - Math.cos(a) * 32;
      const z0 = c.z - Math.sin(a) * 32;
      const off = (rnd() - 0.5) * 30;
      let prev = null;
      for (let t = 0; t < 64; t += 0.2) {
        const h = groundHeight(x0 + Math.cos(a) * t - Math.sin(a) * off, z0 + Math.sin(a) * t + Math.cos(a) * off);
        if (prev !== null) step = Math.max(step, Math.abs(h - prev));
        prev = h;
      }
    }
    assert.ok(step < 0.3, `circuit at ${p.a}: the ground steps ${step.toFixed(2)} m in 0.2 m`);
  }
});

/** Lap circuit c from a rolling start at v0 with a fixed lean. Steers at a point a little way round the centre line. */
function lap(c, { thr, v0 = 5, pumping = true, laps = 6, seconds = 150 }) {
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
  r.speed = r.times.length ? CIRCUIT_LAP / r.times[r.times.length - 1] : 0;
  return r;
}

test('lapping the circuit: pumping alone keeps a neutral rider going; without it they roll to a stop', () => {
  for (const c of [circuits[0], circuits[4]]) {
    const at = `circuit at ${c.p.a}`;
    const coast = lap(c, { thr: 0 });
    assert.equal(coast.sim.crashed, false, `${at}: ${coast.sim.crashCause}`);
    assert.equal(coast.times.length, 6, `${at}: ${coast.times.length} laps on pumping alone`);
    assert.ok(coast.speed > 4 && coast.speed < 5.8, `${at}: ${coast.speed.toFixed(2)} m/s a lap on pumping alone`);
    assert.ok(Math.abs(coast.times[5] - coast.times[4]) < 0.5, 'and it has settled');
    assert.ok(coast.off < 1.2 && coast.onTrail > 0.9, `${at}: ${coast.off.toFixed(2)} m off its centre line`);
    assert.equal(coast.air, 0);
    const dead = lap(c, { thr: 0, pumping: false });
    assert.ok(dead.times.length < 2 && Math.abs(dead.sim.v) < 0.5, `${at}: ${dead.times.length} laps without pumping`);
    // with a little lean: up the walls of the turns, faster than the same lean without pumping
    const lean = lap(c, { thr: 0.2 });
    const flat = lap(c, { thr: 0.2, pumping: false });
    assert.equal(lean.sim.crashed || flat.sim.crashed, false);
    assert.equal(lean.times.length, 6);
    assert.ok(lean.speed > flat.speed + 1 && lean.speed < 8.6, `${at}: ${lean.speed.toFixed(2)} m/s against ${flat.speed.toFixed(2)}`);
    assert.ok(lean.bank > 0.3 && lean.lat > A_LAT_TRAIL + 2, `${at}: banked ${((lean.bank * 180) / Math.PI).toFixed(0)} degrees, ${lean.lat.toFixed(1)} m/s^2`);
  }
});

test('the spur of every circuit rides in from the trail without a bump, and merges into the lap', () => {
  for (const c of circuits) {
    const at = `circuit at ${c.p.a}`;
    const sim = new BoardSim([], trailAhead(c.sJ, -12));
    const n = {};
    const a = {};
    let entered = -1;
    let air = 0;
    let wide = 0;
    for (let t = 0; t < 22; t += DT) {
      circuitNearest(c, sim.x, sim.z, n);
      let steer;
      if (entered < 0 && sim.z < c.sJ - 1.5) steer = autopilotSteer(sim);
      else {
        if (entered < 0 && Math.abs(n.d) < 1.2) entered = t;
        if (entered >= 0) circuitPoint(c, n.t + 3.5, a);
        else [a.x, a.z] = [c.qx, c.qz];
        steer = steerToward(wrapAngle(Math.atan2(a.x - sim.x, a.z - sim.z) - sim.yaw));
      }
      sim.step(DT, { thr: cruise(5)(sim), steer });
      assert.equal(sim.crashed, false, `${at}: ${sim.crashCause}`);
      if (!sim.grounded) air += DT;
      if (entered >= 0 && t > entered + 2) wide = Math.max(wide, Math.abs(n.d));
      // tread all the way: the trail's, the spur's, the circuit's
      assert.ok(sim.onTrail > 0.4, `${at}: off the tread on the way in`);
    }
    assert.ok(entered > 0, `${at}: never got in`);
    assert.equal(air, 0, `${at}: ${air.toFixed(2)} s of air riding in`);
    assert.ok(wide < 1.5, `${at}: ${wide.toFixed(2)} m off the lap's centre line`);
  }
});

test('with more lean the walls still hold: 0.4 laps at 8 m/s without going over the top', () => {
  const r = lap(circuits[0], { thr: 0.4 });
  assert.equal(r.sim.crashed, false);
  assert.equal(r.times.length, 6);
  assert.ok(r.speed > 7.5 && r.speed < 9, `${r.speed.toFixed(2)} m/s`);
  assert.ok(r.off < 2.7, `${r.off.toFixed(2)} m out in the turns`); // (under the crest; it runs wide onto the grass for a moment coming out of each)
});

test('riding switch: the bank and the pump work the same way round', () => {
  // the same wall, the same spot, facing the other way and travelling backwards along the nose
  const b = big[0];
  const into = b.dir === 'right' ? 1 : -1; // steer is relative to the way of travel, switch or not
  const fwd = boardAt(b.apex, b.outside * 1.8, 8);
  const sw = boardAt(b.apex, b.outside * 1.8, -8);
  sw.yaw = wrapAngle(sw.yaw + Math.PI);
  for (let t = 0; t < 0.25; t += DT) {
    fwd.step(DT, { thr: 0.3, steer: into });
    sw.step(DT, { thr: -0.3, steer: into });
  }
  assert.equal(sw.travelSign, -1);
  assert.equal(Math.sign(sw.bank), -Math.sign(fwd.bank), 'the ground rises on the other side of a board turned round');
  const a = Math.abs(fwd.latAccel / fwd.steer);
  const c = Math.abs(sw.latAccel / sw.steer);
  assert.ok(c > A_LAT_TRAIL + 2 && Math.abs(a - c) < 0.6, `${c.toFixed(1)} m/s^2 switch against ${a.toFixed(1)}`);
  // both turn the same way over the ground
  const nt = {};
  assert.ok(Math.abs(nearestTrail(fwd.x, fwd.z, nt).d - nearestTrail(sw.x, sw.z, nt).d) < 0.15);
  // and a neutral rider is carried through the rollers backwards as forwards
  const p = pumps[0];
  const out = [1, -1].map((dir) => {
    const sim = new BoardSim([], pumpParameter(p, 40));
    if (dir < 0) sim.yaw = wrapAngle(sim.yaw + Math.PI);
    sim.v = 6 * dir;
    let pumped = 0;
    for (let t = 0; t < 12; t += DT) {
      const real = sim.yaw;
      // (the autopilot steers a board that faces the way it goes)
      if (dir < 0) sim.yaw = wrapAngle(real + Math.PI);
      const steer = autopilotSteer({ x: sim.x, z: sim.z, yaw: sim.yaw, v: Math.abs(sim.v) });
      sim.yaw = real;
      sim.step(DT, { thr: 0, steer });
      pumped += sim.pump * DT;
    }
    assert.equal(sim.crashed, false);
    return { v: sim.v * dir, pumped, z: sim.z };
  });
  assert.ok(out[1].pumped > 3 && Math.abs(out[0].pumped - out[1].pumped) < 0.25 * out[0].pumped, `pumped ${out[0].pumped.toFixed(1)} m/s forward, ${out[1].pumped.toFixed(1)} switch`);
  assert.ok(out[1].v > 3 && Math.abs(out[0].z - out[1].z) < 8, `switch ${out[1].v.toFixed(1)} m/s at ${out[1].z.toFixed(0)}, forward ${out[0].v.toFixed(1)} at ${out[0].z.toFixed(0)}`);
});

test('friends wait on the trail by the spur while the player laps, and ride on when they come out', () => {
  const c = circuits[0];
  const p = c.p;
  const player = new BoardSim([], p.a - 30);
  player.obstacles = false;
  const buddies = [new Buddy(0), new Buddy(1)];
  for (const b of buddies) {
    b.place(player);
    b.nextFall = Infinity;
    b.yieldIn = Infinity;
  }
  const step = (input) => {
    player.step(DT, input);
    for (const b of buddies) {
      b.step(DT, player);
      assert.equal(b.sim.crashed, false, `a friend wiped out (${b.sim.crashCause}) at ${b.sim.z.toFixed(0)}`);
      // a friend never rides into the circuit
      assert.equal(pumpCircuitAt(b.sim.x, b.sim.z, 1), null, 'a friend in the circuit');
    }
  };
  // ride up to the spur, turn in along it, then lap
  while (player.z < c.sJ - 3) step({ thr: cruise(5)(player), steer: autopilotSteer(player) });
  const n = {};
  const a = {};
  let t = 0;
  let entered = false;
  for (; t < 45; t += DT) {
    circuitNearest(c, player.x, player.z, n);
    if (Math.abs(n.d) < 1.5) entered = true;
    if (entered) circuitPoint(c, n.t + 3.5, a);
    else [a.x, a.z] = [c.qx, c.qz];
    step({ thr: cruise(5)(player), steer: steerToward(wrapAngle(Math.atan2(a.x - player.x, a.z - player.z) - player.yaw)) });
    assert.equal(player.crashed, false, `the player wiped out (${player.crashCause})`);
  }
  assert.ok(entered && pumpCircuitAt(player.x, player.z), 'the player is lapping');
  const nt = {};
  for (const b of buddies) {
    assert.equal(b.state, 'pit');
    assert.ok(Math.abs(b.sim.v) < 0.3, `a friend still moving at ${b.sim.v.toFixed(1)} m/s`);
    nearestTrail(b.sim.x, b.sim.z, nt);
    assert.ok(Math.abs(nt.d) < 1.5 && Math.abs(trailLength(c.wait, nt.s)) < 8, `a friend waits ${trailLength(c.wait, nt.s).toFixed(1)} m of trail from the spur, ${nt.d.toFixed(1)} m off it`);
  }
  // back on the trail (put there: this is about the friends) and away
  player.reset(c.sJ);
  for (t = 0; t < 25; t += DT) step({ thr: cruise(6)(player), steer: autopilotSteer(player) });
  assert.ok(player.z > c.sJ + 60);
  for (const b of buddies) {
    assert.notEqual(b.state, 'pit');
    assert.ok(Math.abs(b.gap) < 60, `a friend is ${b.gap.toFixed(0)} m away after the player rode on`); // (they have a pace of their own, and ride off)
  }
});

// --- beside everything else on the trail ------------------------------------------------------

test('pump tracks, circuits and berms keep clear of steep drops and great lakes, and the other way round', async () => {
  const { trailSteepDrops } = await import('../src/world/land.js');
  const steep = trailSteepDrops(0, END);
  assert.ok(steep.length >= 26, `${steep.length} steep drops in 31 km`);
  for (const d of steep) {
    // a steep drop's footprint: 42 m of climb and run-up before the lip, 48 m after it
    for (const p of pumps) assert.ok(d.s + 48 < p.a - 10 || d.s - 42 > p.b + 10, `the steep drop at ${d.s} is in the pump track at ${p.a}`);
    for (let s = d.s - 42; s <= d.s + 48; s += 1) assert.equal(bermStrength(s), 0, `a berm at ${s}, in the steep drop at ${d.s}`);
    assert.equal(pumpCircuitAt(d.x, d.z, 12), null);
  }
  const lakes = places.filter((p) => p.type === 'greatlake');
  assert.ok(lakes.length >= 4, `${lakes.length} great lakes`);
  for (const g of lakes) {
    // a pump track follows a mountain and a great lake comes before one: never the same gap
    for (const p of pumps) assert.ok(p.b < g.s0 - 300 || p.a > g.s0 + 300, `the pump track at ${p.a} against the great lake at ${g.s0}`);
    for (const c of circuits) assert.ok(Math.abs(c.z - g.s0) > 300);
  }
  const pt = {};
  for (const c of circuits) {
    for (let t = 0; t < CIRCUIT_LAP; t += 3) {
      circuitPoint(c, t, pt);
      assert.ok(waterAt(pt.x, pt.z) > 10, 'water by a circuit');
    }
  }
});

test('no animal is put in a circuit, on its spur or on a berm wall', async () => {
  const { blocked } = await import('../src/world/fauna.js');
  const pt = {};
  for (const c of circuits) {
    assert.ok(blocked(c.x, c.z), 'the infield');
    for (let t = 0; t < CIRCUIT_LAP; t += 4) {
      circuitPoint(c, t, pt);
      assert.ok(blocked(pt.x, pt.z) && blocked(pt.x + (pt.x - c.x) * 0.3, pt.z + (pt.z - c.z) * 0.3));
    }
    for (const f of [0.35, 0.5, 0.75]) assert.ok(blocked(c.xJ + (c.qx - c.xJ) * f, c.zJ + (c.qz - c.zJ) * f), 'the spur');
  }
  for (const b of big.slice(0, 12)) {
    for (const d of [1, 2, 3]) assert.ok(blocked(...beside(b.apex, b.outside * d)), `the wall of the berm at ${b.apex}`);
  }
});
