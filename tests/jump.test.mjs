// Rocks, roots, drops and the jump button. The owner asked for obstacles to bonk over,
// good air for a well-timed jump, and drops to get air off; then "When i bonk, it should be, hold
// down jump to preload (the rider goes lower and lower) and then release jump right as i hit the
// rock for maximum bonk. If i also push the stick forward right at that moment I get an extra bonk
// boost." The RELEASE is the jump: every timing here is the moment the button is let go (a tap holds
// it 0.08 s). Numbers here are the tune that shipped; retune physics.js / land.js and these together.
import test from 'node:test';
import assert from 'node:assert/strict';
import { BoardSim, SW_SHOW, SW_MIN_H, SW_MIN_ROOT, SW_START_V, SW_SAVE_V, SW_HOLD, V_KNOCK, V_PUSHBACK, SW_CRASH, NEAR_COOL, V_HOP, JUMP_EARLY, BONK_LATE, LIP_LATE, PRELOAD_TAP, PRELOAD_TIME, PRELOAD_GAIN, PRELOAD_HOP, BOOST_WINDOW, UP_MAX, G, LAND_PULL, LAND_PULL_MIN, LAND_PULL_BEFORE, LAND_PULL_AFTER, LAND_EXTRA_MAX, LAND_READY, landAngle, LAND_ANGLE_MIN, LAND_ANGLE_MAX } from '../src/rider/physics.js';
import { groundHeight, nearestTrail, obstacleAt, rutAhead, trailDrops, trailSteepDrops, trailObstacles, trailX, TRAIL_HALF_WIDTH } from '../src/world/land.js';
import { autopilotSteer, autopilotThrottle, cruise, hitObstacle, offLine, ride, DT, MPH } from './helpers.mjs';
import { applyControls } from '../src/controls.js';
import { slowAhead } from '../src/world/slowplan.js';
const _rw = { s: 0, d: 0 };
/**
 * A Redwood rider (controls.js applyControls: the sticks as Skyline, capped at 25 mph) holds the stick full forward,
 * but eases to 10 mph for a ford, boulder garden or split ahead (over SLOW_CRASH there is a fall, physics.js) and for
 * ruts (over 15 mph in a groove is a fall, RUT_RIDE_V); the autopilot slows for the bends it cannot hold.
 */
const redwoodStick = (sim) => {
  const s = nearestTrail(sim.x, sim.z, _rw).s;
  return autopilotThrottle(sim, slowAhead(s, 40) || rutAhead(s, 40) ? cruise(10 / MPH)(sim) : 1);
};
import { Buddy } from '../src/rider/buddy.js';

const OBSTACLES = trailObstacles(0, 3000);
const bigRock = OBSTACLES.find((o) => o.type === 'rock' && o.h > 0.15);
const root = OBSTACLES.find((o) => o.type === 'root');

test('rocks and roots lie on the tread, and the height the wheel feels matches the list', () => {
  assert.ok(OBSTACLES.length > 40 && OBSTACLES.length < 250, `${OBSTACLES.length} obstacles in 3 km`); // (a sample-size floor: 50 until the flow section at 522 swept 18 off its 250 m, 48 since; it was 60 until the first boulder garden, at 2341, kept its footprint clear of rocks by design)
  assert.ok(OBSTACLES.some((o) => o.type === 'rock') && OBSTACLES.some((o) => o.type === 'root'));
  for (const o of OBSTACLES) {
    assert.ok(Math.abs(nearestTrail(o.x, o.z, {}).d) < TRAIL_HALF_WIDTH, `${o.type} at ${o.s.toFixed(0)} is off the tread`);
    assert.ok(o.h >= 0.05 && o.h <= 0.19);
    assert.ok(Math.abs(obstacleAt(o.x, o.z) - o.h) < 1e-9, 'full height at its centre');
    assert.equal(obstacleAt(o.x + o.sin * o.a * 1.05, o.z + o.cos * o.a * 1.05), 0, 'nothing just beyond its end');
  }
  assert.equal(trailObstacles(-12, 14).length, 0, 'the start is clear');
  assert.equal(obstacleAt(trailX(5), 5), 0);
});

test('drops are real ledges in the ground', () => {
  const drops = trailDrops(0, 5000);
  assert.ok(drops.length >= 5, `${drops.length} drops in 5 km`); // (5 km since the first mushroom field, 2360 to 2840 and kept clear 40 m beyond, took the ledge at 2365: 4 left in 3 km, the next at 4909) // (6 until the first boulder garden, at 2341, took one) // (8 until the steep drop that stood in the first pump track's zone moved to 1712, where a ledge was; 6 since the first long steep, at 2702, took one)
  assert.ok(drops[0].s < 150, 'one near the start to play on');
  for (const d of drops.filter((d) => d.h > 0.3)) {
    const lip = groundHeight(trailX(d.s), d.s);
    const below = groundHeight(trailX(d.s + 1.5), d.s + 1.5);
    assert.ok(lip - below > d.h * 0.8, `ledge at ${d.s} falls ${(lip - below).toFixed(2)} m, expected about ${d.h.toFixed(2)}`);
  }
});

test('a jump on plain ground is a small hop', () => {
  const sim = new BoardSim([], 1900);
  sim.obstacles = false;
  let air = 0;
  let peak = 0;
  let pressed = null;
  sim.onLand = () => pressed !== null && air === 0 && (air = sim.airTime);
  for (let t = 0; t < 12 && air === 0; t += DT) {
    // press once the board is up to speed on a level bit of trail
    if (pressed === null && sim.v > 6 && sim.grounded && Math.abs(sim.slope) < 0.03 && Math.abs(sim.vy) < 0.2) pressed = t;
    sim.step(DT, { thr: cruise(7)(sim), steer: autopilotSteer(sim), jump: pressed !== null && t < pressed + 0.1 });
    if (pressed !== null && !sim.grounded) peak = Math.max(peak, sim.y - groundHeight(sim.x, sim.z));
  }
  assert.ok(pressed !== null, 'found a level stretch');
  assert.ok(air > 0.3 && air < 0.5, `air ${air.toFixed(2)} s`);
  assert.ok(peak > 0.12 && peak < 0.3, `peak ${peak.toFixed(2)} m`);
});

test('riding over a rock without jumping knocks speed off but never crashes', () => {
  // (above 15 mph a knock costs more: physics.js "Consequence"; 10 m/s is 22 mph, and a dead-centre hit is no speed wobble)
  for (const [speed, lo] of [[4, 0.8], [7, 0.75], [10, 0.6]]) {
    const r = hitObstacle(bigRock, speed, null);
    assert.ok(r.bonked, 'the rider felt it');
    assert.equal(r.sim.crashed, false);
    assert.equal(r.up, 0, 'no jump happened');
    assert.ok(r.vAfter < r.vBefore * 0.93 && r.vAfter > r.vBefore * lo, `${r.vBefore.toFixed(1)} -> ${r.vAfter.toFixed(1)} m/s`);
  }
});

test('letting go of jump as the wheel meets a rock bonks off it for good air', () => {
  const r = hitObstacle(bigRock, 7, -0.05);
  assert.equal(r.bonked, false, 'a clean bonk does not knock the rider');
  assert.ok(r.bonk > 0.8, `bonk quality ${r.bonk.toFixed(2)}`);
  assert.ok(r.up > V_HOP * 1.5, `launch ${r.up.toFixed(2)} m/s against a ${V_HOP} m/s hop`);
  assert.ok(r.air > 0.55 && r.air < 0.9, `air ${r.air.toFixed(2)} s`);
  assert.ok(r.peak > 0.5 && r.peak < 1.0, `peak ${r.peak.toFixed(2)} m`);
  assert.equal(r.sim.crashed, false);
  // a root is lower, so it gives less than the rock but more than a hop
  const onRoot = hitObstacle(root, 7, -0.05);
  assert.ok(onRoot.up > V_HOP * 1.2 && onRoot.up < r.up, `root launch ${onRoot.up.toFixed(2)} m/s`);
});

test('timing decides the air: a release early or on time is best, late fades, too late is just a hop', () => {
  const up = (offset) => hitObstacle(bigRock, 7, offset).up;
  const onTime = up(-0.05);
  assert.equal(up(-(JUMP_EARLY - 0.02)), onTime, 'a release just inside the early window waits for the rock');
  const late = up(BONK_LATE * 0.5);
  const later = up(BONK_LATE * 0.9);
  assert.ok(onTime > late && late > later && later > V_HOP, `${onTime.toFixed(2)} > ${late.toFixed(2)} > ${later.toFixed(2)} > ${V_HOP}`);
  assert.equal(up(BONK_LATE + 0.05), V_HOP, 'after the window it is a plain hop');
  assert.equal(up(-0.4), V_HOP, 'far too early is a plain hop as well');
});

test('rolling off a drop at speed gets air, a jump at the lip gets more, and both land', () => {
  const d = trailDrops(0, 3000).find((d) => d.h > 0.7);
  // `press`: null = no jump, 'lip' = let go just before the wheel leaves, 'late' = just after it has.
  // The button goes down a tap (0.08 s of riding) before that, or `hold` seconds before for a preload.
  const fly = (speed, press, hold = 0.08, near = hold > 0.1) => {
    const sim = new BoardSim([], d.s - 30);
    sim.obstacles = false;
    const r = { air: 0, impact: 0, sim, charge: 0 };
    let down = false;
    let released = false;
    sim.onLand = (impact) => sim.z > d.s && r.air === 0 && Object.assign(r, { air: sim.airTime, impact });
    sim.onPop = (up, bonk, charge) => (r.charge = charge);
    for (let t = 0; t < 14 && sim.z < d.s + 15 && !sim.crashed; t += DT) {
      const lead = sim.v * hold; // metres ridden while the button is down
      if (press === 'lip' && sim.z > d.s - 1.2 - lead) down = true;
      if (press === 'late' && sim.z > d.s - (hold > 0.1 ? lead + 0.5 : lead * 0.5)) down = true; // (a preload builds on the ground only)
      // (a preload is let go AT the lip, within JUMP_EARLY of the wheel leaving: let go 1.2 m short it is a preloaded release
      // on plain ground, which stands the rider up since PRELOAD_HOP false: "The board is to heavy for that.")
      const go = press === 'lip' ? sim.z > d.s - (near ? sim.v * 0.1 : 1.2) : press === 'late' ? !sim.grounded && sim.airTime > LIP_LATE * 0.6 && sim.z > d.s - 1.5 : false;
      if (go && down) released = true;
      sim.step(DT, { thr: cruise(speed)(sim), steer: autopilotSteer(sim), jump: down && !released });
    }
    return r;
  };
  const slow = fly(2.5, null);
  assert.ok(slow.air < 0.1, 'creeping over it just rolls down');
  for (const speed of [5, 7, 10]) {
    const plain = fly(speed, null);
    assert.ok(plain.air > 0.25, `${speed} m/s: air ${plain.air.toFixed(2)} s`);
    assert.equal(plain.sim.crashed, false);
    for (const press of ['lip', 'late']) {
      const popped = fly(speed, press);
      // (at 10 m/s the board now comes to the lip at 9.3 m/s, not 8.5: the motor that reaches 30 mph pulls
      // harder above 15, so the plain flight is longer and the jump adds 0.14 s to it, not 0.16)
      assert.ok(popped.air > plain.air + (speed === 10 ? 0.13 : 0.15), `${speed} m/s, jump ${press}: ${popped.air.toFixed(2)} s against ${plain.air.toFixed(2)} s`);
      assert.equal(popped.sim.crashed, false, `landing impact ${popped.impact.toFixed(1)} m/s`);
      // a full preload let go at the lip: more air again, and it still lands
      const loaded = fly(speed, press, 0.8);
      assert.ok(loaded.charge > 0.9, `${speed} m/s, ${press}: preload ${loaded.charge.toFixed(2)}`);
      const tapped = press === 'lip' ? fly(speed, press, 0.08, true) : popped; // (a tap let go at the same spot)
      assert.ok(loaded.air > tapped.air && tapped.air > plain.air + 0.1, `${speed} m/s, preloaded ${press}: ${loaded.air.toFixed(2)} s against ${tapped.air.toFixed(2)} s (plain ${plain.air.toFixed(2)})`);
      assert.equal(loaded.sim.crashed, false, `preloaded ${press} at ${speed} m/s: landing impact ${loaded.impact.toFixed(1)} m/s`);
    }
  }
});

test('the autopilot (menu backdrop) rides rocks, roots and drops for five minutes without a wipe-out', () => {
  const r = ride({ seconds: 300, throttle: cruise(6.2) });
  assert.equal(r.crashedAt, null, r.sim.crashCause);
  assert.ok(r.bonks.length > 10, `${r.bonks.length} obstacles ridden over`);
  assert.ok(r.maxOffTrail < 1.3);
});

test('holding jump preloads: nothing for a tap, then lower and lower to full, and the board itself does not move', () => {
  const held = new BoardSim([], 1900);
  const free = new BoardSim([], 1900);
  held.obstacles = free.obstacles = false;
  const charge = [];
  let ups = [];
  held.onPop = (up, bonk, c) => ups.push({ up, bonk, c });
  for (let t = 0; t < 6; t += DT) {
    const thr = cruise(6)(free);
    const steer = autopilotSteer(free);
    const jump = t > 4 && t < 5.5; // held 1.5 s once up to speed, then let go
    free.step(DT, { thr, steer, jump: false });
    held.step(DT, { thr, steer, jump });
    if (t > 4 && t < 5.5) {
      charge.push({ t: t - 4, p: held.preload });
      // the preload is the rider's legs: the board, its height and its contact are the free board's exactly
      assert.equal(held.y, free.y, `height at ${(t - 4).toFixed(2)} s held`);
      assert.equal(held.groundY, free.groundY);
      assert.equal(held.grounded, free.grounded);
      assert.equal(held.v, free.v);
    }
  }
  const at = (s) => charge.find((c) => c.t >= s).p;
  assert.equal(at(PRELOAD_TAP - 0.02), 0, 'a tap has no preload');
  assert.ok(at(0.3) > 0.2 && at(0.3) < 0.6, `0.3 s held: ${at(0.3).toFixed(2)}`);
  for (let i = 1; i < charge.length; i++) assert.ok(charge[i].p >= charge[i - 1].p, 'it only grows while held');
  assert.ok(at(PRELOAD_TIME + 0.02) === 1 && charge.at(-1).p === 1, 'full by PRELOAD_TIME and capped at 1');
  // let go on plain ground: no ollie, the rider stands back up (the owner: "If I preload and then release without hitting
  // something to bonk, I should just stand back up, not actually ollie.  The board is to heavy for that."; PRELOAD_HOP)
  assert.equal(ups.length, 0, 'no jump');
  assert.equal(held.stoodUp, 1);
  assert.equal(held.preload, 0, 'stood up');
  assert.equal(held.y, free.y, 'the board never left the ground');
  // ?preloadhop=1 (BoardSim.preloadHop): the old ollie, a bigger hop than a tap's, by PRELOAD_GAIN
  const old = new BoardSim([], 1900);
  old.obstacles = false;
  old.preloadHop = true;
  ups = [];
  old.onPop = (up, bonk, c) => ups.push({ up, bonk, c });
  for (let t = 0; t < 6; t += DT) old.step(DT, { thr: cruise(6)(old), steer: autopilotSteer(old), jump: t > 4 && t < 5.5 });
  assert.equal(ups.length, 1);
  assert.ok(Math.abs(ups[0].up - V_HOP * (1 + PRELOAD_GAIN)) < 1e-9 && ups[0].c === 1, `hop ${ups[0].up.toFixed(2)} m/s`);
  assert.equal(old.preload, 0, 'the jump uses the charge up');
});

// The owner: "If I preload and then release without hitting something to bonk, I should just stand back up, not actually
// ollie.  The board is to heavy for that." (PRELOAD_HOP false; a TAP still hops, a bonk and a lip hop are as they were)
test('a preload let go on a clear tread stands the rider up: no air at 5, 10 and 20 mph, riding switch and in Redwood; a tap still hops', () => {
  assert.equal(PRELOAD_HOP, false);
  const FLAT = 2617; // (level and straight, nothing on it)
  for (const mode of ['skyline', 'switch', 'redwood']) {
    for (const mph of [5, 10, 20]) {
      const make = () => {
        const sim = new BoardSim([], FLAT - 40);
        sim.obstacles = false;
        if (mode === 'redwood') applyControls(sim, 'redwood');
        const sw = mode === 'switch' ? -1 : 1;
        if (sw < 0) sim.yaw += Math.PI;
        sim.travelSign = sw;
        sim.v = (sw * mph) / MPH;
        return sim;
      };
      const held = make(), free = make();
      const sw = held.travelSign;
      const pops = [];
      held.onPop = (up) => pops.push(up);
      const v = mph / MPH;
      for (let t = 0; t < 2.5; t += DT) {
        const thr = (s) => sw * Math.max(-1, Math.min(0.85, (v - sw * s.v) * 0.7));
        const jump = t > 0.5 && t < 1.3; // held 0.8 s: a full preload, let go on the plain tread
        free.step(DT, { thr: thr(free), steer: 0, jump: false, kick: 0 });
        held.step(DT, { thr: thr(held), steer: 0, jump, kick: 0 });
        if (t > 1.3) assert.equal(held.y, free.y, `${mode} ${mph} mph: the board stays on the ground (${(t - 1.3).toFixed(2)} s after the release)`);
      }
      const what = `${mode} at ${mph} mph`;
      assert.deepEqual(pops, [], `${what}: no jump`);
      assert.equal(held.stoodUp, 1, what);
      assert.equal(held.preload, 0, `${what}: stood back up`);
      assert.ok(!held.crashed, what);
    }
  }
  // a tap on the same tread still hops
  const tap = new BoardSim([], FLAT - 40);
  tap.obstacles = false;
  tap.v = 10 / MPH;
  let ups = 0;
  tap.onPop = () => ups++;
  for (let t = 0; t < 1; t += DT) tap.step(DT, { thr: 0.3, steer: 0, jump: t > 0.5 && t < 0.58 });
  assert.equal(ups, 1, 'a tap is a hop');
});

test('a preload still bonks exactly as before, and let go just before a drop lip still gets the lip hop with its charge', () => {
  for (const v of [4, 7, 10]) {
    for (const off of [-0.1, -0.05, 0.03]) {
      const a = hitObstacle(bigRock, v, off, { hold: 0.7 });
      const b = hitObstacle(bigRock, v, off, { hold: 0.7, preloadHop: true });
      assert.ok(a.bonk > 0 && a.charge > 0.5, `${v} m/s at ${off}: a bonk ${a.bonk.toFixed(2)}, charge ${a.charge.toFixed(2)}`);
      assert.deepEqual([a.up, a.bonk, a.air, a.peak], [b.up, b.bonk, b.air, b.peak], `${v} m/s at ${off}: as with the old ollie on`);
    }
  }
  // a release on plain tread just before a drop: within JUMP_EARLY of the wheel leaving, the lip hop (charged); well
  // before, the rider stands up and the board just rolls off
  const d = trailDrops(0, 3000).find((q) => q.h > 0.7);
  const off = (lead) => {
    const sim = new BoardSim([], d.s - 30);
    sim.obstacles = false;
    let pop = null;
    sim.onPop = (up, bonk, c) => (pop = { up, c });
    let rel = false;
    for (let t = 0; t < 12 && sim.z < d.s + 10; t += DT) {
      if (sim.z > d.s - 7 * lead) rel = true;
      sim.step(DT, { thr: cruise(7)(sim), steer: autopilotSteer(sim), jump: !rel && sim.z > d.s - 7 * (lead + 1) });
    }
    return { pop, stood: sim.stoodUp };
  };
  const at = off(0.08);
  assert.ok(at.pop && at.pop.c > 0.9 && Math.abs(at.pop.up - V_HOP * (1 + PRELOAD_GAIN * at.pop.c)) < 1e-9, `at the lip: ${JSON.stringify(at)}`);
  const early = off(0.4);
  assert.equal(early.pop, null, 'let go 0.4 s short of the lip: no jump');
  assert.equal(early.stood, 1);
});

test('a full preload let go right at the rock is the biggest bonk; early, late, or held through it is less', () => {
  const tap = hitObstacle(bigRock, 7, -0.03);
  const max = hitObstacle(bigRock, 7, -0.03, { hold: 0.7 });
  assert.ok(max.charge === 1 && tap.charge === 0);
  assert.equal(max.bonked, false, 'a clean bonk');
  assert.ok(max.up > tap.up * 1.12, `launch ${max.up.toFixed(2)} m/s against a tap's ${tap.up.toFixed(2)}`);
  assert.ok(max.peak > tap.peak + 0.15 && max.air > tap.air + 0.08, `peak ${max.peak.toFixed(2)} m / ${max.air.toFixed(2)} s against ${tap.peak.toFixed(2)} m / ${tap.air.toFixed(2)} s`);
  assert.ok(max.up <= UP_MAX && (max.up * max.up) / (2 * G) < 1.4, 'never more than about 1.35 m of launch');
  assert.equal(max.sim.crashed, false);
  const early = hitObstacle(bigRock, 7, -0.4, { hold: 0.7 });
  const late = hitObstacle(bigRock, 7, BONK_LATE * 0.7, { hold: 0.7 });
  assert.ok(early.bonk === 0 && early.up < max.up * 0.6, `let go far too early: a preloaded hop, ${early.up.toFixed(2)} m/s`);
  assert.ok(late.up < max.up && late.up > early.up, `late: ${late.up.toFixed(2)} m/s`);
  // still holding as the wheel meets it: ridden into unprepared, no bonk
  const holding = hitObstacle(bigRock, 7, 0.6, { hold: 1.0, held: true });
  assert.ok(holding.bonked && holding.up === 0, 'held through the rock: knocked, no jump');
  assert.ok(holding.vAfter < holding.vBefore * 0.95);
  // a root is lower, so it gives less than the rock here too
  const onRoot = hitObstacle(root, 7, -0.03, { hold: 0.7 });
  assert.ok(onRoot.up > V_HOP * 1.4 && onRoot.up < max.up, `root ${onRoot.up.toFixed(2)} m/s`);
});

test('the stick pushed forward as the button is let go boosts the bonk: more air, more speed; riding switch the same', () => {
  for (const ride of ['forward', 'switch']) {
    const plain = hitObstacle(bigRock, 7, -0.03, { hold: 0.7, ride });
    const boosted = hitObstacle(bigRock, 7, -0.03, { hold: 0.7, push: 0, ride });
    assert.equal(boosted.travelSign, ride === 'switch' ? -1 : 1);
    assert.ok(!plain.boosted && boosted.boosted, ride);
    assert.ok(boosted.peak > plain.peak + 0.07 && boosted.air > plain.air + 0.03, `${ride}: peak ${boosted.peak.toFixed(2)} against ${plain.peak.toFixed(2)} m`);
    assert.ok(boosted.vUp > plain.vUp + 0.2, `${ride}: ${boosted.vUp.toFixed(2)} m/s off the rock against ${plain.vUp.toFixed(2)}`);
    assert.ok(boosted.vLand > plain.vLand, `${ride}: and still faster after landing (${boosted.vLand.toFixed(2)} against ${plain.vLand.toFixed(2)} m/s)`);
    assert.equal(boosted.sim.crashed, false);
    // the push counts from BOOST_WINDOW before the release to BOOST_WINDOW after
    assert.ok(hitObstacle(bigRock, 7, -0.03, { hold: 0.7, push: -(BOOST_WINDOW - 0.04), ride }).boosted, `${ride}: pushed just before`);
    assert.ok(hitObstacle(bigRock, 7, -0.03, { hold: 0.7, push: BOOST_WINDOW - 0.04, ride }).boosted, `${ride}: pushed just after`);
    assert.ok(!hitObstacle(bigRock, 7, -0.03, { hold: 0.7, push: BOOST_WINDOW + 0.15, ride }).boosted, `${ride}: too late`);
    // pulled back (braking, whichever way round the board is) is no boost
    assert.ok(!hitObstacle(bigRock, 7, -0.03, { hold: 0.7, push: 0, pushDir: -1, ride }).boosted, `${ride}: stick pulled back`);
    // and a plain hop is never boosted
    assert.ok(!hitObstacle(bigRock, 7, -0.4, { hold: 0.7, push: 0, ride }).boosted, `${ride}: no rock, no boost`);
  }
});

test('the biggest bonk lands: every rock and root in 3 km at 4, 7 and 10 m/s, full preload, perfect release and the boost', () => {
  let worst = 0;
  let charged = 0;
  let runs = 0;
  for (const o of OBSTACLES) {
    for (const speed of [4, 7, 10]) {
      let r;
      try {
        r = hitObstacle(o, speed, -0.03, { hold: 1.5, push: 0 }); // (held long enough to be full however bumpy the approach: it charges on the ground only)
      } catch {
        continue; // (the odd one the wheel cannot be aimed at from 4 s out)
      }
      assert.equal(r.sim.crashed, false, `${o.type} at ${o.s.toFixed(0)}, ${speed} m/s: ${r.sim.crashCause} (landing ${r.impact.toFixed(1)} m/s)`);
      assert.ok(r.up <= UP_MAX && r.sim.lastUp <= UP_MAX + 1e-9);
      charged += r.charge > 0.99;
      runs++;
      worst = Math.max(worst, r.impact);
    }
  }
  assert.ok(charged > runs * 0.95, `${charged} of ${runs} runs fully preloaded`);
  console.log(`  hardest landing of a maxed bonk: ${worst.toFixed(1)} m/s`);
});

test('a tap at a kicker or drop lip adds the whole hop, however fast the ground already throws the board', () => {
  // (the jump's own lift is what UP_MAX limits, never the launch the ground gives)
  const sim = new BoardSim([], 1900);
  sim.obstacles = false;
  for (let t = 0; t < 4; t += DT) sim.step(DT, { thr: cruise(10)(sim), steer: autopilotSteer(sim), jump: false });
  // as if a big kicker had just thrown it: in the air, rising at 6 m/s, a few hundredths of a second ago
  Object.assign(sim, { grounded: false, airTime: 0.03, fvy: 6, vy: 6, fy: sim.y + 0.1, y: sim.y + 0.1, tuck: 0 });
  let up = null;
  sim.onPop = (u) => (up = u);
  sim.step(DT, { thr: 0, steer: 0, jump: true });
  const before = sim.fvy;
  sim.step(DT, { thr: 0, steer: 0, jump: false });
  assert.equal(up, V_HOP);
  assert.ok(Math.abs(sim.fvy - (before + V_HOP - G * DT)) < 1e-9, `rising at ${sim.fvy.toFixed(2)} m/s after the hop`);
});

test('a release that waits for a rock that never comes, with the board in the air by then, leaves the rider standing', () => {
  const sim = new BoardSim([], bigRock.s - 30);
  for (let t = 0; t < 4; t += DT) sim.step(DT, { thr: cruise(7)(sim), steer: autopilotSteer(sim), jump: false });
  // a full preload let go with a rock just ahead (the wait is on) ...
  Object.assign(sim, { jumpWait: 0.05, charge: 1, preload: 1 });
  // ... and before the wheel gets there the board leaves the ground
  Object.assign(sim, { grounded: false, airTime: 0.01, fvy: 1.5, vy: 1.5, fy: sim.y + 0.06, y: sim.y + 0.06 });
  let pops = 0;
  sim.onPop = () => pops++;
  for (let t = 0; t < 0.1; t += DT) sim.step(DT, { thr: 0, steer: 0, jump: false });
  assert.equal(pops, 0);
  assert.equal(sim.preload, 0, 'the crouch does not stick');
  assert.equal(sim.charge, 0);
});

// --- Consequence (physics.js header; the owner: "That is better and i think 7 is worth a shot", then "Hitting a
// rock on the side after 22mph would send you wobbling and if you don't release or slow the throttle you just
// go down hard"). Knocks are met directly (sim._meet) on a made-up rock lying along the trail, so the speed,
// height and where across it the wheel meets it are exact.
const FLAT = 2617; // a level, straight stretch of forest trail
function knockAt(mph, h, offFrac, { consequence = true, sw = 1, prepared = false, type = 'rock' } = {}) {
  const sim = new BoardSim([], FLAT);
  sim.obstacles = false;
  sim.consequence = consequence;
  if (sw < 0) sim.yaw += Math.PI;
  sim.v = (sw * mph) / MPH;
  sim.travelSign = sw;
  const cs = Math.cos(sim.yaw);
  const sn = Math.sin(sim.yaw);
  const b = 0.3;
  // centred `offFrac` of its half-width toward board +X, its long axis along the heading
  const ob = { type, x: sim.x + cs * offFrac * b, z: sim.z - sn * offFrac * b, a: 0.28, b, sin: sn, cos: cs, h, variant: 0.3 };
  if (prepared) sim.jumpWait = 0.05;
  const v0 = sim.v;
  sim._meet(ob, true);
  return { sim, loss: 1 - sim.v / v0 };
}
/** Ride on from a knock for `seconds` along the trail; `thr(t)` is the lean toward the way of travel. */
function rideOn(sim, seconds, thr) {
  const sw = sim.travelSign;
  const r = { crashedAt: null, maxRoll: 0, rollLate: 0, maxWobble: 0, savedAt: null };
  sim.onWobble = (p) => p === 'saved' && r.savedAt === null && (r.savedAt = t);
  let t = 0;
  for (; t < seconds; t += DT) {
    // (switch: steer for the trail as if forward, with the heading turned round)
    const steer = sw > 0 ? autopilotSteer(sim) : 0;
    sim.step(DT, { thr: sw * thr(t), steer, jump: false, kick: 0 });
    r.maxRoll = Math.max(r.maxRoll, Math.abs(sim.wobbleRoll));
    if (t > 0.6) r.rollLate = Math.max(r.rollLate, Math.abs(sim.wobbleRoll));
    r.maxWobble = Math.max(r.maxWobble, sim.speedWobble);
    if (sim.crashed) {
      r.crashedAt = t;
      break;
    }
  }
  return r;
}

test('a knock at or below 15 mph is exactly what it was; above, it costs more the faster and the taller', () => {
  for (const h of [0.1, 0.14, 0.18])
    for (const mph of [8, 12, 15]) {
      const on = knockAt(mph, h, 0);
      const off = knockAt(mph, h, 0, { consequence: false });
      assert.equal(on.loss, off.loss, `${h} m at ${mph} mph`);
      assert.equal(on.sim.wob, 0, 'no wobble');
      assert.equal(on.sim.yaw, new BoardSim([], FLAT).yaw, 'no kick');
    }
  assert.ok(V_KNOCK * MPH > 14.9 && V_KNOCK * MPH < 15.1);
  const tall20 = knockAt(20, 0.18, 0).loss;
  assert.ok(tall20 > 0.25 && tall20 < 0.3, `18 cm at 20 mph: ${(tall20 * 100).toFixed(0)}%`);
  assert.ok(knockAt(20, 0.1, 0).loss < 0.17, 'a low rock or a root costs less');
  assert.ok(knockAt(18, 0.14, 0).loss > knockAt(16, 0.14, 0).loss);
  assert.ok(knockAt(25, 0.18, 0).loss <= 0.45, 'capped');
  // a glancing hit pays only the base scrub
  assert.equal(knockAt(20, 0.18, 0.6).loss, knockAt(20, 0.18, 0.6, { consequence: false }).loss);
});

test('above 15 mph a knock rocks the board for about half a second and never throws the rider by itself', () => {
  const { sim } = knockAt(17.9, 0.18, 0.2);
  const yaw0 = new BoardSim([], FLAT).yaw;
  assert.ok(Math.abs(sim.yaw - yaw0) > 0.01, 'the heading is knocked off the line');
  const r = rideOn(sim, 3, () => 0.3);
  assert.equal(r.crashedAt, null);
  assert.ok(r.maxRoll > 0.02, `rocks ${r.maxRoll.toFixed(3)} rad`);
  assert.ok(r.rollLate < 0.01, `and has died away after 0.6 s (${r.rollLate.toFixed(4)})`);
  assert.equal(sim.swA, 0, 'no speed wobble at or under 18 mph');
  assert.ok(knockAt(25, 0.18, 0).sim.swA > 0, 'a centre hit at 25 mph is one now (the owner, 2026-12-01)');
});

test('the wobble is only a little (the owner: "WAAAAAAY to much wobble when going fast"): small roll, calm heading, rare', () => {
  const DEG = Math.PI / 180;
  // a knock at 17.9 mph (under the speed wobble's 18) on the tallest rock: a gentle sway of a few degrees, gone after 0.6 s
  const k = rideOn(knockAt(17.9, 0.18, 0.2).sim, 2, () => 0.3);
  assert.ok(k.maxRoll < 4 * DEG && k.maxRoll > 1 * DEG, `knock at 17.9 mph rocks ${(k.maxRoll / DEG).toFixed(1)} deg`);
  assert.ok(k.rollLate < 0.2 * DEG);
  // a speed wobble shows SW_SHOW of its internal swing: at its start, at its peak, up to the throw. "Squirrelly" (the
  // owner, 2026-12-01): 6 to 10 degrees from a 15 to 20 cm rock at 21 mph (the wobble starts over 20 mph now), never over 15 even at the throw
  for (const [h, lo] of [[0.15, 5], [0.18, 6]]) {
    const w = rideOn(knockAt(21, h, 0.5).sim, 2, () => 0.3);
    assert.ok(w.maxRoll > lo * DEG && w.maxRoll < 10 * DEG, `${h} m at 21 mph shows ${(w.maxRoll / DEG).toFixed(1)} deg`);
  }
  for (const mph of [23, 26, 29]) {
    const held = knockAt(mph, 0.18, 0.6);
    assert.ok(held.sim.swA > 0);
    const h = rideOn(held.sim, 4, () => 1);
    assert.equal(held.sim.crashCause, 'wobble');
    assert.ok(h.maxRoll < 15 * DEG, `${mph} mph: shows ${(h.maxRoll / DEG).toFixed(1)} deg at most`);
    assert.ok(h.maxRoll < SW_CRASH * SW_SHOW * 1.01);
  }
  // the chase camera follows the heading through a damping filter (camera.js): its aim moves under 0.3 deg a frame
  for (const [mph, thr] of [[20, 0.3], [26, 1]]) {
    const sim = knockAt(mph, 0.18, 0.6).sim;
    let cam = sim.yaw;
    let worst = 0;
    for (let t = 0; t < 2.5 && !sim.crashed; t += DT) {
      sim.step(DT, { thr, steer: autopilotSteer(sim), jump: false, kick: 0 });
      const rate = 2.4 + Math.min(2.5, Math.abs(sim.v) * 0.3);
      const step = (sim.moveYaw - cam) * (1 - Math.exp(-rate * DT));
      cam += step;
      worst = Math.max(worst, Math.abs(step));
    }
    assert.ok(worst < 0.3 * DEG, `camera aim steps ${(worst / DEG).toFixed(3)} deg a frame at ${mph} mph`);
  }
  // any rock of SW_MIN_H or taller and any root mat starts one, dead centre or glancing (a centre hit a smaller one)
  assert.equal(knockAt(25, SW_MIN_H - 0.02, 0.8).sim.swA, 0, 'a low rock: none');
  assert.ok(knockAt(25, 0.18, 0.4).sim.swA > 0, 'a hit not clearly glancing: one');
  assert.ok(knockAt(25, 0.18, 0).sim.swA < knockAt(25, 0.18, 0.9).sim.swA, 'dead centre smaller than glancing');
  assert.ok(knockAt(20.5, SW_MIN_H, 0).sim.swA > 0, 'a 13 cm rock, dead centre at 20.5 mph');
  assert.ok(knockAt(21, 0.06, 0, { type: 'root' }).sim.swA > 0, 'a root mat starts one over 20 mph (the owner: "And do roots cause wobble?  They should")');
  assert.equal(knockAt(19.5, 0.1, 0.5, { type: 'root' }).sim.swA, 0, 'under 20 mph none');
  assert.equal(knockAt(19.5, 0.1, 0.5, { type: 'root' }).sim.wob, 0, 'and no knock wobble from a root (nor ever in Redwood: tests/redwood.test.mjs)');

});

test('the speed wobble starts over 20 mph (SW_START_V) and not under it; an unprepared hit only', () => {
  assert.ok(Math.abs(SW_START_V * MPH - 20) < 0.02 && SW_SAVE_V * MPH < 18.01);
  assert.equal(knockAt(19.9, 0.18, 0.6).sim.swA, 0, 'under 20 mph: none');
  assert.ok(knockAt(20.1, 0.18, 0.6).sim.swA > 0, 'over 20 mph: one');
  assert.ok(knockAt(21, 0.15, 0).sim.swA > 0, 'a plain 15 cm rock rolled into square at 21 mph');
  assert.equal(knockAt(22, 0.18, 0.1, { prepared: true }).sim.swA, 0, 'a bonk: none');
  // it swings at its size for SW_HOLD, then really easing off (the lean at SW_EASE or less) recovers it within about a second
  const e = knockAt(21, 0.17, 0.5);
  const a0 = e.sim.swA;
  const r = rideOn(e.sim, 2, () => 0.3);
  assert.equal(r.crashedAt, null);
  assert.ok(r.savedAt >= SW_HOLD - 0.01 && r.savedAt < SW_HOLD + 0.05, `saved at ${r.savedAt}`);
  assert.ok(e.sim.swA === 0 && a0 > 0.1, 'gone inside 2 s');
  const g = knockAt(21, 0.17, 0.5);
  rideOn(g.sim, 1.0, () => 0.3); // 1 s after the hit
  assert.ok(g.sim.swA < 0.02, `a second after: ${g.sim.swA.toFixed(3)}`);
  // a lean of 1 or 0.9 with the speed kept over 18 mph throws the rider; a lean of 0.3 does not (the owner, 2026-12-01)
  assert.equal(rideOn(knockAt(24, 0.17, 0.9).sim, 4, () => 1).crashedAt === null, false);
  assert.equal(rideOn(knockAt(24, 0.17, 0.9).sim, 4, () => 0.9).crashedAt === null, false);
  assert.equal(rideOn(knockAt(24, 0.17, 0.9).sim, 4, () => 0.3).crashedAt, null);
});

test('a speed wobble: hold the throttle full and you go down hard, ease off and it dies away', () => {
  assert.equal(knockAt(19.9, 0.18, 0.6).sim.swA, 0, 'under 20 mph: none');
  for (const sw of [1, -1]) {
    const held = knockAt(24, 0.17, 0.6, { sw });
    assert.ok(held.sim.swA > 0, 'a glancing hit at 24 mph starts one');
    const h = rideOn(held.sim, 4, () => 1);
    assert.equal(held.sim.crashCause, 'wobble', `held on (${sw > 0 ? 'forward' : 'switch'})`);
    assert.ok(h.crashedAt > 1.15 && h.crashedAt < 2.35, `down after ${h.crashedAt.toFixed(2)} s`);
    assert.ok(h.maxWobble > 0.9);
    const eased = knockAt(24, 0.17, 0.6, { sw });
    const e = rideOn(eased.sim, 4, (t) => (t < 0.7 ? 1 : 0.1));
    assert.equal(e.crashedAt, null, 'eased off at 0.7 s: saved');
    assert.ok(e.savedAt > 0.69 && e.savedAt < 0.75, `saved at ${e.savedAt}`);
    assert.equal(eased.sim.swA, 0);
    assert.equal(eased.sim.speedWobble, 0);
  }
  // never sooner than about 1.2 s, however fast and however tall the rock: time to ease off
  for (const [mph, h] of [[29, 0.18], [26, 0.18], [22.5, 0.17]]) {
    const k = knockAt(mph, h, 0.6);
    const r = rideOn(k.sim, 4, () => 1);
    assert.equal(k.sim.crashCause, 'wobble');
    assert.ok(r.crashedAt > 1.15 && r.crashedAt < 2.35, `${h} m at ${mph} mph: down after ${r.crashedAt.toFixed(2)} s`);
  }
  // easing off at once, or a timed bonk, and nothing happens at all
  assert.equal(rideOn(knockAt(26, 0.18, 0.7).sim, 3, () => 0).crashedAt, null);
  for (const lean of [0.85, 0.9]) assert.ok(rideOn(knockAt(26, 0.18, 0.7).sim, 3, () => lean).crashedAt > 0, `a lean of ${lean} is a fall now (the owner, 2026-12-01: ease off, slow down or hold jump)`);
  assert.equal(rideOn(knockAt(26, 0.18, 0.7).sim, 3, () => 0.3).crashedAt, null, 'a lean of 0.3 is saved');
  {
    // holding jump on the ground (the preload crouch) saves it, whatever the stick
    const k = knockAt(26, 0.18, 0.7);
    let crashed = false;
    for (let t = 0; t < 3 && !crashed; t += DT) {
      k.sim.step(DT, { thr: 1, steer: autopilotSteer(k.sim), jump: t > 0.2, kick: 0 });
      crashed = k.sim.crashed;
    }
    assert.ok(!crashed && k.sim.swA === 0, 'holding jump saves it');
    // slowing under SW_SAVE_V (18 mph) saves it, however the stick is held after
    const s = knockAt(26, 0.18, 0.7);
    s.sim.v = SW_SAVE_V - 0.5;
    assert.equal(rideOn(s.sim, 3, () => 1).crashedAt, null, 'slowed under 18 mph: saved');
  }
  const bonk = knockAt(26, 0.18, 0.7, { prepared: true }).sim;
  assert.equal(bonk.swA, 0, 'a prepared bonk has no wobble');
  assert.equal(bonk.wob, 0);
  assert.ok(!bonk.grounded, 'it bonked');
  // the friends never have one (they float over rocks and roots, and could not start one anyway), and ?consequence=0 none at all
  const buddy = new Buddy(0);
  assert.equal(buddy.sim.obstacles, false);
  assert.equal(buddy.sim.wobbleFalls, false);
  const friend = new BoardSim([], FLAT);
  friend.wobbleFalls = false;
  friend.v = 11;
  friend._meet({ type: 'rock', x: friend.x + 0.2, z: friend.z, a: 0.28, b: 0.3, sin: 0, cos: 1, h: 0.18, variant: 0.3 }, true);
  assert.equal(friend.swA, 0);
  assert.equal(knockAt(26, 0.18, 0.7, { consequence: false }).sim.swA, 0);
  assert.equal(SW_CRASH, 0.6);
});

test('a near miss: a solid passing within 0.9 m above 12 mph, once per pass and then not for a while', () => {
  // two made-up trunks beside a straight: 1 m and 1.4 m off the centre line (radius 0.25: 0.75 m and 1.15 m from the board)
  const trunks = [FLAT + 30, 0.25, 1.0, FLAT + 33, 0.25, 1.4, FLAT + 40, 0.25, -1.0, FLAT + 95, 0.25, -1.0];
  const forest = {
    kind: 'tree',
    collide(x, z, radius, out) {
      let hit = null;
      for (let i = 0; i < trunks.length; i += 3) {
        const tz = trunks[i];
        const tx = trailX(tz) + trunks[i + 2];
        const d = Math.hypot(x - tx, z - tz);
        const rr = trunks[i + 1] + radius;
        if (d < rr && (!hit || rr - d > hit.depth)) hit = Object.assign(out, { nx: (x - tx) / d, nz: (z - tz) / d, depth: rr - d });
      }
      return hit;
    },
  };
  const run = (speed) => {
    const sim = new BoardSim([forest], FLAT);
    sim.obstacles = false;
    const fired = [];
    sim.onNearMiss = (v, side) => fired.push({ z: sim.z, v, side });
    sim.v = speed;
    for (let t = 0; t < 20 && sim.z < FLAT + 110; t += DT) sim.step(DT, { thr: cruise(speed)(sim), steer: autopilotSteer(sim), jump: false, kick: 0 });
    assert.equal(sim.crashed, false);
    return fired;
  };
  const fast = run(9);
  // the first (1 m off, on the left: +x is the left of travel down +z) fires as it comes abeam; the one 1.4 m off
  // does not count, the one at 40 is inside the cooldown, the one at 95 (more than NEAR_COOL later) fires again
  assert.equal(fast.length, 2, JSON.stringify(fast));
  assert.ok(Math.abs(fast[0].z - (FLAT + 30)) < 0.6, `abeam: ${fast[0].z.toFixed(2)}`);
  assert.equal(fast[0].side, 1);
  assert.equal(fast[1].side, -1);
  assert.ok((fast[1].z - fast[0].z) / fast[0].v > NEAR_COOL);
  assert.equal(run(5).length, 0, 'not at 11 mph');
});

// The long ride (no trees in plain Node: those are the browser's; tools in docs/features/speed-feel.md):
// Redwood at full stick (its 25 mph cap) and Skyline held at 22 over the real trail, every rock and root ridden into
// unprepared. At 20 mph or under, and in Redwood: no wobble and no fall; over 20 mph a Skyline rider who holds on falls
// to some (2026-12-01), and up to 22 mph nobody leaves the tread by more than 0.8 m after a knock.
function longRide(z1, mph, redwood) {
  const sim = new BoardSim([], 0);
  if (redwood) applyControls(sim, 'redwood');
  const st = { falls: 0, wobbles: 0, knocks: 0, off: 0, t: 0 };
  let knockT = -9;
  sim.onBonk = () => ((knockT = st.t), st.knocks++);
  sim.onWobble = (p) => p === 'start' && st.wobbles++;
  const target = mph / MPH;
  while (sim.z < z1 && st.t < 6000) {
    const steer = autopilotSteer(sim);
    const thr = redwood ? redwoodStick(sim) : autopilotThrottle(sim, cruise(target)(sim));
    const input = { thr, steer, jump: false, kick: redwood ? thr : 0 };
    sim.step(DT, input);
    st.t += DT;
    if (st.t - knockT < 2) st.off = Math.max(st.off, offLine(sim.x, sim.z)); // (off the line it rides: a slow area's lane, slowplan.js)
    if (sim.crashed) {
      st.falls++;
      sim.respawn();
    }
  }
  return st;
}
// (the owner, 2026-12-01: "when I am going over 20mph and run over logs and rocks in the trail, I should loose balance and bail
// if I do not slow down or press jump to lower myself". Redwood never speed-wobbles ("No rock wobble on redwood.": wobbleFalls
// off), so it rides through at up to 25 mph; the autopilot
// at 21 mph eases its lean under SW_EASE on the flat and saves every one: 17 wobbles, no fall; at 22, 51 wobbles and 19 falls.)
for (const [mph, redwood] of [[17, false], [25, true], [22, false]]) {
  test(`the long ride: a rider at 17 mph or Redwood at full stick (25 mph cap) never wobbles or falls; Skyline 22 meets speed wobbles and falls to some (${redwood ? 'Redwood' : `${mph} mph`})`, () => {
    const st = longRide(31200, mph, redwood);
    assert.ok(st.knocks > 270, `${st.knocks} knocks`); // (a sample-size floor: the brush runs, rut sections and mushroom fields keep about 3 km of tread clear of rocks by design. 280 until the fields: Redwood went from 283 to 279, none of them in a field)
    // (Redwood at full stick rides at up to 24 mph, and at that speed the autopilot itself runs wide through two stretches,
    // z 10665 and 17362: 1.02 and 0.90 m off with no rocks at all, 1.07 with them. That is the bend at 24 mph, not the knock,
    // and never a fall; Skyline at 22 keeps under 0.7 there)
    const offMax = redwood ? 1.3 : 0.8;
    assert.ok(st.off < offMax, `off the centre line ${st.off.toFixed(2)} m after a knock (the tread is 0.8 m either side)`);
    if (mph === 22) {
      assert.ok(st.wobbles > 0, 'Skyline 22 meets speed wobbles');
      assert.ok(st.falls > 0, `and falls to some (${st.falls} falls, ${st.wobbles} wobbles)`);
    } else {
      assert.equal(st.wobbles, 0, `no speed wobble at ${mph} mph`);
      assert.equal(st.falls, 0, `no falls at ${mph} mph`);
    }
  });
}

// ---- pulling back on the speed stick sticks a hard landing (physics.js "Jumping": LAND_PULL) ----
// A board thrown straight up from the tread at `up` m/s comes back down at about that speed, so
// the impact is the one under test; `pull(t)` (t = seconds from touchdown) is the stick's kick.
const CRASH = 6.2;
function landing(up, { pull = () => 0, thr = 0, sw = 1, ready = 0, before = null } = {}) {
  const run = (T) => {
    const sim = new BoardSim([], 100);
    sim.obstacles = false;
    sim.v = 6 * sw;
    sim.travelSign = sw;
    sim.grounded = false;
    sim.fy = sim.groundY + 0.05;
    sim.fvy = up;
    sim.ready = ready;
    if (before) before(sim); // (e.g. a knock just before the board left the ground)
    const r = { sim, impact: 0, touch: null, stuck: 0, vBefore: 0, vAfter: 0 };
    sim.onLand = (i) => ((r.impact = i), (r.touch = t), (r.vAfter = null));
    sim.onStick = () => r.stuck++;
    let t = 0;
    for (; t < 3; t += DT) {
      r.vBefore = sim.v;
      const rel = T == null ? -1 : t - T;
      sim.step(DT, { thr, kick: pull(rel), steer: 0, jump: false });
      if (r.touch === t && r.vAfter === null) r.vAfter = sim.v;
    }
    return r;
  };
  const dry = run(null);
  return Object.assign(run(dry.touch), { T: dry.touch });
}
const FULL = (a, b) => (t) => (t >= a && t <= b ? -1 : 0);

test('a hard landing still wipes you out, and pulling back on the speed stick around touchdown sticks it', () => {
  const plain = landing(6.8);
  assert.ok(plain.impact > CRASH + 0.4, `impact ${plain.impact.toFixed(2)}`);
  assert.equal(plain.sim.crashCause, 'landing');
  const pulled = landing(6.8, { pull: FULL(-0.2, 0.05) });
  assert.equal(pulled.sim.crashed, false, 'a full pull around touchdown lands it');
  assert.equal(pulled.stuck, 1, 'and says so once');
  // under the plain limit nothing changes: same speed with or without the pull, no "stuck"
  const soft = landing(4), softPulled = landing(4, { pull: FULL(-0.2, 0.05) });
  assert.equal(softPulled.stuck, 0);
  assert.equal(softPulled.vAfter, soft.vAfter, 'a small landing loses what it always did');
  // a stuck landing loses half the usual speed
  assert.ok(Math.abs(pulled.vAfter) > 6 * (1 - Math.min(0.25, pulled.impact * 0.02)) - 0.2);
});

test('the pull scales with the stick, and the limit is capped: 9.2 m/s with a full pull', () => {
  const half = (a, b) => (t) => (t >= a && t <= b ? -0.5 : 0);
  const extra = (k) => LAND_PULL * (0.2 + 0.8 * ((k - LAND_PULL_MIN) / (1 - LAND_PULL_MIN)));
  assert.ok(extra(0.5) > 0.5 && extra(0.5) < 1.2);
  assert.equal(landing(6.6, { pull: half(-0.2, 0.05) }).sim.crashed, false, 'half a pull saves a little over');
  assert.equal(landing(7.6, { pull: half(-0.2, 0.05) }).sim.crashed, true, 'but not much over');
  assert.equal(landing(6.8, { pull: (t) => (t >= -0.2 && t <= 0.05 ? -0.3 : 0) }).sim.crashed, true, 'a nudge under 0.4 is no pull');
  const limit = CRASH + LAND_PULL;
  assert.equal(landing(limit - 0.3, { pull: FULL(-0.2, 0.05) }).sim.crashed, false);
  assert.equal(landing(limit + 0.5, { pull: FULL(-0.2, 0.05) }).sim.crashed, true, 'a drop too big to stick still crashes');
  // a loaded bonk adds LAND_READY, and together they cap at LAND_EXTRA_MAX
  assert.ok(LAND_READY + LAND_PULL > LAND_EXTRA_MAX);
  assert.equal(landing(CRASH + LAND_EXTRA_MAX + 0.4, { pull: FULL(-0.2, 0.05), ready: 1 }).sim.crashed, true);
  assert.equal(landing(CRASH + LAND_EXTRA_MAX - 0.4, { pull: FULL(-0.2, 0.05), ready: 1 }).sim.crashed, false);
  assert.equal(landing(CRASH + 1.2, { ready: 1 }).sim.crashed, true, 'the readiness alone is 0.8');
});

test('the pull counts from 0.35 s before touchdown to 0.15 s after it, not outside', () => {
  const pre = landing(6.8, { pull: FULL(-0.34 - 0.1, -0.34) });
  assert.equal(pre.sim.crashed, false, `a pull ending ${LAND_PULL_BEFORE} s before touchdown counts`);
  assert.equal(landing(6.8, { pull: FULL(-0.8, -0.5) }).sim.crashed, true, 'too early');
  assert.equal(landing(6.8, { pull: FULL(0.05, 0.3) }).sim.crashed, false, 'just after touchdown still counts');
  assert.equal(landing(6.8, { pull: FULL(LAND_PULL_AFTER + 0.05, 0.6) }).sim.crashed, true, 'too late');
  assert.equal(landing(6.8, { pull: (t) => (t >= -2 ? -1 : 0) }).sim.crashed, false, 'held the whole way down');
  const late = landing(6.8, { pull: FULL(0.1, 0.4) });
  assert.equal(late.stuck, 1);
  const none = landing(6.8);
  assert.ok(none.sim.crashed && none.sim.crashCause === 'landing');
});

test('only the player\'s stick counts: Redwood and the friends send no kick, and riding switch mirrors', () => {
  assert.equal(landing(6.8, { thr: -1 }).sim.crashed, true, 'a negative throttle with no kick (Redwood, friends, the autopilot) gets nothing');
  assert.equal(landing(6.8, { thr: -1, sw: -1 }).sim.crashed, true);
  assert.equal(landing(6.8, { sw: -1, pull: FULL(-0.2, 0.05) }).sim.crashed, true, 'riding switch: the stick forward is not back');
  const sw = landing(6.8, { sw: -1, pull: (t) => (t >= -0.2 && t <= 0.05 ? 1 : 0) });
  assert.equal(sw.sim.crashed, false, 'riding switch: the stick forward is back');
  assert.equal(sw.stuck, 1);
});

test('real steep drops jumped at the lip: a hard landing crashes, a full pull sticks it', () => {
  const drops = trailSteepDrops(0, 31200);
  let crashed = 0;
  let saved = 0;
  for (const d of drops.slice(0, 12)) { // (12: the first 10 until the mushroom fields took 2447, a crash, and 14919; the 11th and 12th now, 15492 and 18032, bring the crashes back to 5)
    const fly = (pull) => {
      const sim = new BoardSim([], d.s - 30);
      let touch = null;
      let t = 0;
      sim.onLand = () => touch === null && sim.airTime > 0.15 && sim.z > d.s - 2 && (touch = t);
      for (; t < 14 && sim.z < d.s + 40 && !sim.crashed; t += DT) {
        const back = pull && (touch !== null || !sim.grounded);
        sim.step(DT, { thr: back ? -1 : cruise(11.18)(sim), kick: back ? -1 : 0, steer: autopilotSteer(sim), jump: sim.z > d.s - 1.2 - sim.v * 0.8 && sim.z < d.s - 1.2 });
      }
      return sim.crashed && sim.crashCause === 'landing';
    };
    if (fly(false)) {
      crashed++;
      if (!fly(true)) saved++;
    }
  }
  assert.ok(crashed >= 5, `${crashed} of 12 crash on a preloaded lip jump at 25 mph`);
  assert.equal(saved, crashed, 'every one is stuck by pulling back');
});

// ---- landing crooked bails (physics.js "Jumping": landAngle, AIR_TWIST) ----
// The owner: "When i land at an angle i should bail. The faster i am going the less the angle needs
// to be." In the air the board flies along moveYaw; steering past the carve it took off with twists
// the nose. At touchdown the slip angle between nose and path is held against landAngle(speed).
const DEG = Math.PI / 180;
const MPH20 = 20 * 0.44704;

/** A board thrown up from the tread at `v` (m/s along the nose, sw -1 riding switch) with its nose twisted `twist` rad off its path once airborne. */
function crooked(v, twist, { sw = 1, pull = 0, up = 2.5 } = {}) {
  const sim = new BoardSim([], 100);
  sim.obstacles = false;
  sim.v = v * sw;
  sim.travelSign = sw;
  sim.grounded = false;
  sim.fy = sim.groundY + 0.05;
  sim.fvy = up;
  sim.yaw += twist; // (moveYaw, the path, stays where it was)
  let landed = false;
  sim.onLand = () => (landed = true);
  const input = { thr: 0, kick: -pull * sw, steer: 0, jump: false };
  for (let t = 0; t < 2 && !landed; t += DT) sim.step(DT, input);
  for (let t = 0; t < 0.3; t += DT) sim.step(DT, input);
  return sim;
}

test('the landing angle limit shrinks with speed, between a ceiling and a floor', () => {
  let prev = Infinity;
  for (let v = 0; v <= 20; v += 0.25) {
    const a = landAngle(v);
    assert.ok(a <= prev + 1e-12, `not smaller at ${v} m/s`);
    assert.ok(a >= LAND_ANGLE_MIN - 1e-12 && a <= LAND_ANGLE_MAX + 1e-12);
    prev = a;
  }
  assert.equal(landAngle(1), LAND_ANGLE_MAX, 'slow: the ceiling (50 deg)');
  assert.equal(landAngle(15), LAND_ANGLE_MIN, 'flat out: the floor (10 deg)');
  assert.ok(landAngle(3) > 45 * DEG, `${(landAngle(3) / DEG).toFixed(1)} deg at 3 m/s`);
  assert.ok(landAngle(MPH20) > 12 * DEG && landAngle(MPH20) < 17 * DEG, `${(landAngle(MPH20) / DEG).toFixed(1)} deg at 20 mph`);
  assert.ok(landAngle(12) < 13 * DEG, `${(landAngle(12) / DEG).toFixed(1)} deg at 27 mph`);
});

test('landing crooked bails: at 20 mph a 20 degree twist is a crash, 8 is not; slow, 30 is fine; riding switch the same', () => {
  for (const sw of [1, -1]) {
    for (const sign of [1, -1]) {
      const straight = crooked(MPH20, 0, { sw });
      assert.equal(straight.crashed, false, 'a straight landing');
      const small = crooked(MPH20, sign * 8 * DEG, { sw });
      assert.equal(small.crashed, false, `8 deg at 20 mph (sw ${sw}): ${small.crashCause}`);
      assert.ok(Math.abs(small.v) > Math.abs(straight.v) * 0.99, `and it loses little more speed than a straight one: ${small.v.toFixed(2)} against ${straight.v.toFixed(2)}`);
      const big = crooked(MPH20, sign * 20 * DEG, { sw });
      assert.equal(big.crashCause, 'sideways', `20 deg at 20 mph (sw ${sw})`);
      assert.equal(crooked(3, sign * 30 * DEG, { sw }).crashed, false, '30 deg rolling at 3 m/s');
      assert.equal(crooked(3, sign * 55 * DEG, { sw }).crashCause, 'sideways', '55 deg even slow');
      assert.equal(crooked(12, sign * 13 * DEG, { sw }).crashCause, 'sideways', '13 deg at 27 mph');
    }
  }
});

test('pulling back does not save a crooked landing; a small twist with the pull still lands', () => {
  assert.equal(crooked(MPH20, 20 * DEG, { pull: 1 }).crashCause, 'sideways', 'sticking the landing is for impact, not angle');
  assert.equal(crooked(MPH20, 5 * DEG, { pull: 1 }).crashed, false);
});

/** Hop on the straight at `v` m/s (a tap); `steer(t, air)` is the stick. Returns the sim after touchdown (slip in sim.slip). */
function hopSteering(v, steer) {
  const sim = new BoardSim([], 100);
  sim.obstacles = false;
  sim.v = v;
  let landed = false;
  let flew = false;
  sim.onLand = () => flew && (landed = true);
  for (let t = 0; t < 3 && !landed && !sim.crashed; t += DT) {
    if (!sim.grounded) flew = true;
    sim.step(DT, { thr: cruise(v)(sim), kick: 0, steer: steer(t, !sim.grounded), jump: t > 0.4 && t < 0.48 });
  }
  return sim;
}

test('steering in the air twists the nose; carving through a hop does not', () => {
  // full lean from neutral once airborne: a deliberate twist, and at 20 mph a bail
  const twisted = hopSteering(MPH20, (t, air) => (air ? 1 : 0));
  assert.equal(twisted.crashCause, 'sideways', `slip ${(twisted.slip / DEG).toFixed(1)} deg`);
  assert.equal(hopSteering(MPH20, (t, air) => (air ? -1 : 0)).crashCause, 'sideways', 'either way');
  // the same at walking pace lands
  const slow = hopSteering(3, (t, air) => (air ? 1 : 0));
  assert.equal(slow.crashed, false, `slip ${(slow.slip / DEG).toFixed(1)} deg at 3 m/s`);
  assert.ok(slow.slip > 10 * DEG, `the nose did twist: ${(slow.slip / DEG).toFixed(1)} deg`);
  // a carve held from before the takeoff through the air, or let go in the air: lands straight (or
  // nearly: a lean still building as the wheel leaves twists by what it builds in the air)
  for (const s of [0.3, 0.6, 1]) {
    const held = hopSteering(MPH20, () => s);
    assert.equal(held.crashed, false, `carving at ${s}: ${held.crashCause}`);
    assert.ok(held.slip < 3 * DEG, `carving at ${s}: slip ${(held.slip / DEG).toFixed(2)} deg`);
    const eased = hopSteering(MPH20, (t, air) => (air ? 0 : s));
    assert.ok(eased.slip < 1 * DEG && !eased.crashed, `easing off a ${s} carve in the air: ${(eased.slip / DEG).toFixed(2)} deg`);
  }
  // a little more lean in the air than at takeoff is a small twist, and lands at 20 mph
  const nudge = hopSteering(MPH20, (t, air) => (air ? 0.55 : 0.3));
  assert.equal(nudge.crashed, false, `slip ${(nudge.slip / DEG).toFixed(1)} deg`);
  assert.ok(nudge.slip > 0.5 * DEG, `slip ${(nudge.slip / DEG).toFixed(2)} deg`);
});

test('ordinary riding never lands crooked: Redwood at full stick (25 mph cap) and Skyline at 25, hopping every rock and root, steering on the ground', () => {
  // (tools measure of the whole trail, z 0..31200, at 10 / 15 / 20 mph Redwood and 10..25 Skyline: the worst
  // landing used 49% of its limit, 8.5 deg at 7.8 m/s; here the first 4 km, which has every kind of air)
  for (const mode of ['redwood', 'skyline']) {
    const target = 25 * 0.44704; // (Skyline's; Redwood holds the stick forward)
    const sim = new BoardSim([], 0);
    if (mode === 'redwood') applyControls(sim, 'redwood');
    sim.wobbleFalls = false; // (its taps sometimes meet the rock still held: a knock, and at 25 mph a glancing one is a speed wobble, physics.js "Consequence"; landings are what this tests)
    let worst = 0;
    let lands = 0;
    let hold = 0;
    for (let t = 0; sim.z < 4000 && t < 900 && !sim.crashed; t += DT) {
      if (sim.grounded && hold <= 0 && obstacleAt(sim.x + Math.sin(sim.yaw) * sim.v * 0.1, sim.z + Math.cos(sim.yaw) * sim.v * 0.1) > 0) hold = 0.1;
      const input = { thr: mode === 'redwood' ? redwoodStick(sim) : autopilotThrottle(sim, cruise(target)(sim)), steer: autopilotSteer(sim), jump: hold > 0, kick: 0 };
      hold -= DT;
      const wasGrounded = sim.grounded;
      sim.step(DT, input);
      if (!wasGrounded && sim.grounded) {
        lands++;
        worst = Math.max(worst, sim.slip / landAngle(Math.abs(sim.v)));
      }
    }
    assert.equal(sim.crashed, false, `${mode}: ${sim.crashCause} at z ${sim.z.toFixed(0)}`);
    assert.ok(lands > 50, `${mode}: ${lands} landings`);
    assert.ok(worst < 0.65, `${mode}: the worst landing used ${(worst * 100).toFixed(0)}% of its angle limit`);
  }
});

// ---- consequence with the landing rules (the pull-back and the crooked-landing bail) ----
test('a knock or a speed wobble never makes a crooked landing, and a hard landing after a knock can still be stuck', () => {
  // a glancing rock at 24 mph starts a speed wobble and kicks the heading; a hop straight after it, the
  // throttle eased: the path turned with the nose, so it lands straight and the wobble dies away
  for (const ease of [true, false]) {
    const { sim } = knockAt(24, 0.16, 0.6);
    assert.ok(sim.swA > 0);
    assert.equal(sim.moveYaw, sim.yaw, 'the kick turns the path with the nose');
    let worst = 0;
    sim.onLand = () => (worst = Math.max(worst, sim.slip / landAngle(Math.abs(sim.v))));
    // (steering for the trail on the ground only: nothing past the takeoff carve in the air)
    for (let t = 0; t < 3 && !sim.crashed; t += DT) sim.step(DT, { thr: ease ? 0 : 1, steer: sim.grounded ? autopilotSteer(sim) : sim.steer0, jump: t > 0.02 && t < 0.1, kick: 0 });
    assert.ok(worst < 0.3, `the landing used ${(worst * 100).toFixed(0)}% of its angle limit`);
    if (ease) assert.equal(sim.crashed, false, `eased: ${sim.crashCause}`);
    else assert.equal(sim.crashCause, 'wobble', 'held: the wobble throws the rider, not the landing');
  }
  // a knock at 20 mph just before a hard landing: it still crashes plain, and a full pull still sticks it
  const knock = (sim) => {
    const cs = Math.cos(sim.yaw), sn = Math.sin(sim.yaw);
    sim.v = 9;
    sim._meet({ type: 'rock', x: sim.x + cs * 0.05, z: sim.z - sn * 0.05, a: 0.28, b: 0.3, sin: sn, cos: cs, h: 0.18, variant: 0.3 }, true);
  };
  assert.equal(landing(6.8, { before: knock }).sim.crashCause, 'landing');
  const pulled = landing(6.8, { before: knock, pull: FULL(-0.2, 0.05) });
  assert.equal(pulled.sim.crashed, false, `pulled: ${pulled.sim.crashCause}`);
  assert.equal(pulled.stuck, 1);
});

test('a board that crashed in the air (riderless) coming down is no landing: onLand is not called', () => {
  const sim = new BoardSim([], 200);
  sim.obstacles = false;
  sim.preloadHop = true; // (the old preloaded ollie, PRELOAD_HOP: a quick way into the air)
  const inp = { thr: 0.6, steer: 0, jump: false, kick: 0 };
  for (let i = 0; i < 240; i++) sim.step(DT, inp);
  inp.jump = true;
  for (let i = 0; i < 90; i++) sim.step(DT, inp); // a full preload ...
  inp.jump = false;
  sim.step(DT, inp); // ... let go: in the air
  assert.ok(!sim.grounded, 'airborne');
  const lands = [];
  sim.onLand = (impact) => lands.push(impact);
  sim.crash('wobble'); // (as _wobble does at SW_CRASH in the air)
  let down = false;
  for (let i = 0; i < 240; i++) {
    sim.step(DT, inp);
    down ||= sim.grounded;
  }
  assert.ok(down, 'the board came down');
  assert.deepEqual(lands, []);
});

test('a waiting landing that gets no pull throws the rider, and the rest of that step does not ride the board on (no motor after the throw)', () => {
  const sim = new BoardSim([], 100);
  sim.obstacles = false;
  sim.v = 6;
  sim.grounded = false;
  sim.fy = sim.groundY + 0.05;
  sim.fvy = 6.4; // (inside the band a late pull could still save: it waits LAND_PULL_AFTER)
  let at = null;
  let waiting = false;
  sim.onCrash = (cause) => (at = { cause, waited: waiting, v: sim.v });
  let after = null;
  for (let t = 0; t < 3 && after === null; t += DT) {
    waiting = !!sim.landWait;
    sim.step(DT, { thr: 0.3, kick: 0, steer: 0.2, jump: false });
    if (at) after = sim.v;
  }
  assert.ok(at, 'thrown');
  assert.equal(at.cause, 'landing');
  assert.ok(at.waited, 'by the wait running out (_pull), not at touchdown');
  assert.equal(after, at.v, `the board's speed after the throw: ${after} (at the throw ${at.v})`);
});
