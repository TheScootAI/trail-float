// The speed scale (the owner: "lets try adjusting the speed.  it still feels a slow."; "to be clear on speed.  What is
// 30mph now should be what 20 feels like I think"; of three readings, "Real speed up 1.5x, numbers stay"; "i think it is a
// simple adjustment of the math is all for the speed."). The world plays SPEED_SCALE times faster than the wall clock
// (physics.js worldDt, main.js tick); the sim, its speeds and thresholds are untouched. docs/features/speed.md "Speed scale".
import test from 'node:test';
import assert from 'node:assert/strict';
import { BoardSim, AIR_STRETCH, airPace, airStretch, SPEED_SCALE, worldDt, speedScale, V_PUSHBACK, V_BUZZ, V_NOSE, V_NOSE_DOWN, V_NOSE_UP, REDWOOD_MAX, SW_START_V, PRELOAD_TIME, JUMP_EARLY, BONK_LATE } from '../src/rider/physics.js';
import { readFileSync } from 'node:fs';
import { setTutorialField, surfaceHeight, trailCurvature, trailHeight, trailObstacles } from '../src/world/land.js';
import { TUT } from '../src/tutorial.js';
import { trailBermJumps } from '../src/world/bermjumps.js';
import { rideJump } from './bermjump-ride.mjs';
import { ride, cruise, hitObstacle, autopilotSteer, autopilotThrottle, DT, MPH } from './helpers.mjs';

test('the constant is 1.25, ?speedscale= compares, and a scale of 1 is the wall clock bit for bit', () => {
  assert.equal(SPEED_SCALE, 1.25);
  for (const dt of [0, 1 / 60, 1 / 120, 0.1, 0.016666, 0.0333333, Math.PI / 100]) {
    assert.ok(Object.is(worldDt(dt, 1), dt), `worldDt(${dt}, 1)`);
    assert.equal(worldDt(dt), dt * 1.25);
  }
  const q = (s) => speedScale(new URLSearchParams(s));
  assert.equal(q(''), 1.25);
  assert.equal(q('speedscale=1'), 1);
  assert.equal(q('speedscale=2'), 2);
  for (const bad of ['speedscale=0', 'speedscale=-1', 'speedscale=abc', 'speedscale=', 'speedscale=50', 'speedscale=default']) assert.equal(q(bad), 1.25, bad);
  assert.equal(speedScale(null), 1.25);
  // the one saved on the device (main.js: the last one asked for) holds when the address says nothing; the address wins
  assert.equal(speedScale(new URLSearchParams(''), '1.35'), 1.35);
  assert.equal(speedScale(new URLSearchParams('speedscale=1.75'), '1.35'), 1.75);
  assert.equal(speedScale(new URLSearchParams('speedscale=default'), '1.35'), 1.25);
  for (const bad of ['', 'abc', '0', '9', null, undefined]) assert.equal(speedScale(new URLSearchParams(''), bad), 1.25, String(bad));
});

test("the owner's numbers are the board's own speed, not scaled", () => {
  const mph = (v) => Math.round(v * MPH);
  assert.deepEqual([V_PUSHBACK, V_BUZZ, V_NOSE, V_NOSE_DOWN, V_NOSE_UP, REDWOOD_MAX, SW_START_V].map(mph), [22, 28, 30, 32, 28, 25, 20]);
});

// The same autopilot rides as before the speed scale (commit a956626), with the sim's clock at 1: where each ended.
// These numbers were taken from the code BEFORE the change; they move only if the board's own physics moves.
const BEFORE = [
  [[0, 20, 60, 0], [-27.155414984657686, -2.2345569235672906, 408.37302940822565, 8.542486449157847, 0.25027033465062587, 457.66579647167407, null, null, 3, 8]],
  // (re-taken 2026-12-10, "Mountain legs": this ride climbs the first mountain's two legs up, which now weave, swell and
  // have rocks and roots: the board is the same, the ground under it moved; was 4.7929458948241574, 32.37440390554198,
  // 1004.4877749715605, 5.934063302775823, 1.2742063989472125, 263.00215043532035, null, null, 26, 0)
  [[900, 15, 45, 1.7], [5.509396793729779, 32.374471518473165, 1004.7230786928906, 5.935705279222377, 1.2743328607871849, 261.4149518955484, null, null, 26, 3]],
  [[4800, 40, 40, 0], [46.56487192821632, -87.01920299208619, 4895.0966948483965, 10.606992334627536, -0.45550153186866327, 110.11299064783854, 12.724999999999918, 'wobble', 1, 1]],
  // (the fourth rode from 2400 until the first mushroom field, 2360 to 2840, took that stretch's ledges and rocks: it rides
  // from 3600 now, numbers taken at 77ede29, the last commit before the fields, whose board still matched all four above)
  // (re-taken 2026-12-10, "Straights": this ride runs the first great lake's shore, which now has swells, rollers and
  // a rock and two roots: the board is the same, the ground under it moved; was 40.18882832544635, -4.551178634007492,
  // 3905.964663294643, 9.007875515827822, -0.23860354668786155, 372.26907211251637, null, null, 17, 4)
  // (re-taken 2026-12-12, "Shore bends": the shore now has an S on each leg and a tighter bend back, so the line under
  // the board moved again (no fall, 17 jumps as before, 6 bonks for 5); was 40.452728043839876, -4.54067456124952,
  // 3904.9422661268413, 8.883557351320091, -0.25076546299942226, 371.27081946052425, null, null, 17, 5)
  [[3600, 25, 40, 2.3], [41.53381785230242, -4.5323396477696, 3901.0168695546763, 9.285348797784565, -0.25852828416120577, 366.98692994543825, null, null, 17, 6]],
];
test('the board itself is as it was: four autopilot rides end where they did before the speed scale', () => {
  for (const [[start, mph, secs, jumpEvery], want] of BEFORE) {
    // (their jumps are 0.35 s holds: preloaded, so on plain ground the old ollie, PRELOAD_HOP true, as when they were taken)
    const r = ride({ start, seconds: secs, throttle: cruise(mph / MPH), jump: jumpEvery ? (sim, t) => t % jumpEvery < 0.35 : () => false, preloadHop: true });
    const s = r.sim;
    assert.equal(s.clock, 1, 'a board is on the wall clock unless main.js says otherwise');
    const got = [s.x, s.y, s.z, s.v, s.yaw, s.distance, r.crashedAt, s.crashCause || null, r.jumps.length, r.bonks.length];
    got.forEach((g, i) => {
      if (typeof want[i] === 'number' && typeof g === 'number') assert.ok(Math.abs(g - want[i]) <= 1e-9 * Math.max(1, Math.abs(want[i])), `ride from ${start} at ${mph} mph, value ${i}: ${g} against ${want[i]}`);
      else assert.equal(g, want[i], `ride from ${start} at ${mph} mph, value ${i}`);
    });
  }
});

/** main.js tick()'s loop: `wall` seconds of 60 Hz frames at `scale`, an autopilot holding `mph` on the board's own speed. */
function loop(scale, wall, mph, start = 0) {
  const sim = new BoardSim([], start);
  sim.clock = sim.pace = scale;
  const thr = cruise(mph / MPH);
  let acc = 0;
  let steps = 0;
  let top = 0;
  for (let f = 0; f < wall * 60; f++) {
    acc += worldDt(1 / 60, scale);
    while (acc >= DT) {
      sim.step(DT, { thr: autopilotThrottle(sim, thr(sim)), steer: autopilotSteer(sim), jump: false });
      acc -= DT;
      steps++;
    }
    top = Math.max(top, Math.abs(sim.v));
  }
  return { sim, steps, top };
}

test('at 1.5 a shown 20 mph covers the ground a shown 30 would: 1.5 times the metres per wall second, the same path', () => {
  const a = loop(1, 30, 20);
  const b = loop(1.5, 30, 20);
  assert.ok(!a.sim.crashed && !b.sim.crashed);
  assert.ok(Math.abs(b.steps / a.steps - 1.5) < 0.001, `steps ${a.steps} and ${b.steps}`);
  assert.ok(b.top < 20.6 / MPH && a.top < 20.6 / MPH, `the number stays 20: ${(a.top * MPH).toFixed(1)}, ${(b.top * MPH).toFixed(1)}`);
  const ratio = b.sim.distance / a.sim.distance;
  assert.ok(ratio > 1.45 && ratio < 1.56, `metres in 30 s of wall clock: ${a.sim.distance.toFixed(0)} and ${b.sim.distance.toFixed(0)} (x${ratio.toFixed(3)})`);
  // the same path: 20 s at 1.5 is 30 s at 1, step for step (no rock on this stretch is hit, the wheel never leaves the
  // ground: on the ground the clocks change nothing)
  const c = loop(1.5, 20, 20);
  assert.ok(Math.abs(c.sim.z - a.sim.z) < 0.5 && Math.abs(c.sim.x - a.sim.x) < 0.5, `z ${a.sim.z.toFixed(2)} and ${c.sim.z.toFixed(2)}`);
});

test('what the rider times by hand keeps its wall-clock length: the preload', () => {
  const held = (clock, wall) => {
    const sim = new BoardSim([], 40);
    sim.obstacles = false;
    sim.clock = sim.pace = clock;
    for (let t = 0; t < 3; t += DT) sim.step(DT, { thr: 0.3, steer: 0, jump: false });
    for (let t = 0; t < wall * clock - 1e-9; t += DT) sim.step(DT, { thr: 0.3, steer: 0, jump: true });
    return sim.preload;
  };
  assert.ok(held(1, PRELOAD_TIME) > 0.98);
  assert.ok(held(1.5, PRELOAD_TIME) > 0.98, 'full after the same time on the wall clock');
  assert.ok(Math.abs(held(1.5, 0.36) - held(1, 0.36)) < 0.03, 'and half way the same');
});

test('... and the bonk window: a release 0.12 s of wall clock before the rock is a bonk at either pace', () => {
  const rock = trailObstacles(0, 3000).find((o) => o.type === 'rock' && o.h >= 0.14);
  const v = 12 / MPH;
  // (offset and hold are sim seconds: 0.12 s of wall clock is 0.18 at 1.5, outside JUMP_EARLY as written)
  assert.ok(0.12 * 1.5 > JUMP_EARLY && 0.12 < JUMP_EARLY);
  assert.ok(hitObstacle(rock, v, -0.12).bonk > 0.5, 'clock 1');
  assert.ok(hitObstacle(rock, v, -0.12 * 1.5, { clock: 1.5, hold: 0.08 * 1.5 }).bonk > 0.5, 'clock 1.5');
  assert.equal(hitObstacle(rock, v, -0.12 * 1.5).bonk, 0, 'the same sim seconds on the wall clock: too early, a plain hop');
  // late: BONK_LATE after contact still counts, fading; past it nothing
  assert.ok(hitObstacle(rock, v, 0.08 * 1.5, { clock: 1.5, hold: 0.08 * 1.5 }).bonk > 0, '0.08 s late at 1.5');
  assert.ok(0.08 * 1.5 > BONK_LATE);
  assert.equal(hitObstacle(rock, v, 0.08 * 1.5).bonk, 0, 'the same sim seconds at 1: too late');
});

test('... and the speed wobble: held, it throws after the same wall-clock time at either pace; easing off saves it', () => {
  // (tests/jump.test.mjs knockAt / rideOn, with the sim's clock: a 17 cm rock met at 24 mph, not prepared)
  const wobble = (clock, thr) => {
    const sim = new BoardSim([], 2617); // (a level, straight stretch: jump.test.mjs FLAT)
    sim.obstacles = false;
    sim.clock = sim.pace = clock;
    sim.v = 24 / MPH;
    const cs = Math.cos(sim.yaw), sn = Math.sin(sim.yaw), b = 0.3;
    sim._meet({ type: 'rock', x: sim.x + cs * 0.9 * b, z: sim.z - sn * 0.9 * b, a: 0.28, b, sin: sn, cos: cs, h: 0.17, variant: 0.3 }, true);
    assert.ok(sim.swA > 0, 'a speed wobble starts');
    let saved = null, flips = 0, was = 0, t = 0;
    sim.onWobble = (p) => p === 'saved' && saved === null && (saved = t / clock);
    for (; t < 6 * clock && !sim.crashed; t += DT) {
      sim.step(DT, { thr, steer: autopilotSteer(sim), jump: false, kick: 0 });
      const s = Math.sign(sim.wobbleRoll);
      if (s && was && s !== was) flips++;
      if (s) was = s;
    }
    return { wall: t / clock, crashed: sim.crashed, cause: sim.crashCause, saved, hz: flips / 2 / (t / clock) };
  };
  const a = wobble(1, 1), b = wobble(1.5, 1);
  assert.ok(a.crashed && b.crashed && a.cause === 'wobble' && b.cause === 'wobble');
  assert.ok(Math.abs(a.wall - b.wall) < 0.15, `thrown after ${a.wall.toFixed(2)} s at 1, ${b.wall.toFixed(2)} s of wall clock at 1.5`);
  assert.ok(Math.abs(a.hz - b.hz) < 0.4, `swings ${a.hz.toFixed(2)} a second at 1, ${b.hz.toFixed(2)} at 1.5 (the owner: "the wobble is to fast back and forth")`);
  const c = wobble(1, 0.3), d = wobble(1.5, 0.3);
  assert.ok(!c.crashed && !d.crashed && c.saved !== null && d.saved !== null);
  assert.ok(Math.abs(c.saved - d.saved) < 0.1, `saved at ${c.saved} s and ${d.saved} s`);
});

// --- The feel pass (docs/features/speed.md "Feel pass"). The owner, of the world at 1.25: "I think you should take a pass.
// Hikers, animails, bikers, should not be faster.  Other onewheelers would be so they pass by us.  And then the physics for
// everything should feel right." What the rider's own body does keeps the wall clock; what the trail asks of the board
// (its path, its speeds, its braking distance) keeps the world's.

/** A hop on a level floor (the tutorial's field with nothing on it) at `mph`, the button held `hold` wall seconds; `steer` held in the air. */
function levelHop(scale, mph, hold = 0.08, steer = 0) {
  const F = setTutorialField({ ...TUT.FIELD, rocks: [] });
  try {
    const sim = new BoardSim([], F.z);
    sim.reset(F.z, { x: F.x, z: F.z - 60, yaw: 0 });
    sim.obstacles = false;
    sim.clock = sim.pace = scale;
    sim.preloadHop = true; // (a held hop on plain ground is the old ollie: PRELOAD_HOP)
    sim.v = mph / MPH;
    let t = 0;
    const r = { impact: 0, peak: 0 };
    sim.onLand = (impact) => (r.impact = impact);
    const step = (jump, st = 0) => {
      sim.step(DT, { thr: Math.max(-1, Math.min(0.85, (mph / MPH - sim.v) * 0.7)), steer: st, jump });
      t += DT;
    };
    while (t < 1.5 * scale) step(false);
    for (const t0 = t; t < t0 + hold * scale - 1e-9; ) step(true);
    step(false);
    assert.ok(!sim.grounded, 'the release is the jump');
    const t0 = t, x0 = sim.x, z0 = sim.z, y0 = sim.groundY;
    while (!sim.grounded && t < t0 + 5) {
      step(false, steer);
      r.peak = Math.max(r.peak, sim.y - y0);
    }
    return { ...r, air: (t - t0) / scale, simAir: sim.airTime, dist: Math.hypot(sim.x - x0, sim.z - z0), slip: sim.slip, crashed: sim.crashed };
  } finally {
    setTutorialField(null);
  }
}

// (The next three are the feel pass's air stretch as a mechanism, BoardSim.pace = 1.25: ?airstretch=1. The game's default since
// the owner's "I am getting way to much air from bonks now." is AIR_STRETCH 0, pace 1: pinned further down.)
test('feel pass at AIR_STRETCH 1: a hop hangs as long on the wall clock at 1.25 as at 1, as high, lands as hard, and carries 1.25 times as far', () => {
  for (const mph of [10, 15, 20, 25]) {
    for (const hold of [0.08, 0.7]) {
      const a = levelHop(1, mph, hold), b = levelHop(1.25, mph, hold);
      const what = `${mph} mph, held ${hold} s: ${a.air.toFixed(3)} s, ${a.peak.toFixed(3)} m, ${a.dist.toFixed(2)} m, impact ${a.impact.toFixed(2)} at 1; ${b.air.toFixed(3)} s, ${b.peak.toFixed(3)} m, ${b.dist.toFixed(2)} m, impact ${b.impact.toFixed(2)} at 1.25`;
      assert.ok(a.air > 0.35 && !a.crashed && !b.crashed, what);
      assert.ok(Math.abs(b.air - a.air) < 0.02, what); // (without the pass: 0.8 of it, 0.32 s for 0.40)
      assert.ok(Math.abs(b.peak - a.peak) < 0.015, what);
      assert.ok(Math.abs(b.impact - a.impact) < 0.12, what);
      assert.ok(Math.abs(b.dist / a.dist - 1.25) < 0.04, what);
      assert.ok(Math.abs(b.simAir / 1.25 - b.air) < 0.02, 'sim.airTime is world seconds: main.js shows and judges airTime / SCALE');
    }
  }
  // steering in the air twists the nose no further for the longer flight (a crooked landing is as near, or as far)
  const a = levelHop(1, 18, 0.08, 0.5), b = levelHop(1.25, 18, 0.08, 0.5);
  assert.ok(a.slip > 0.05 && Math.abs(b.slip - a.slip) < 0.01, `slip ${a.slip.toFixed(3)} rad at 1, ${b.slip.toFixed(3)} at 1.25`);
});

test('feel pass at AIR_STRETCH 1: up a climb and down a descent a hop is as high above the hill, and lands as hard', () => {
  // a steady grade on a straight (its rocks are taken off: hop() rides with sim.obstacles false. Until the first mushroom
  // field took the brush run that kept rocks off 2960, this also asked for a stretch with none, which changed nothing ridden)
  const steady = (want) => {
    for (let s = 600; s < 20000; s += 5) {
      let ok = true;
      for (let q = -15; q <= 25 && ok; q += 5) if (Math.abs((trailHeight(s + q + 2) - trailHeight(s + q - 2)) / 4 - want) > 0.03 || trailCurvature(s + q) > 1 / 60) ok = false;
      if (ok) return s;
    }
    return null;
  };
  const hop = (scale, s, mph) => {
    const sim = new BoardSim([], s - (mph / MPH) * 2.5);
    sim.obstacles = false;
    sim.clock = sim.pace = scale;
    sim.v = mph / MPH;
    let t = 0;
    const r = { peak: 0, impact: 0 };
    const step = (jump) => {
      sim.step(DT, { thr: cruise(mph / MPH)(sim), steer: autopilotSteer(sim), jump });
      t += DT;
    };
    while (sim.z < s - 1 && t < 20) step(false);
    assert.ok(sim.grounded);
    for (const t0 = t; t < t0 + 0.08 * scale - 1e-9; ) step(true);
    step(false);
    sim.onLand = (impact) => (r.impact = impact);
    const t0 = t;
    while (!sim.grounded && t < t0 + 5) {
      step(false);
      r.peak = Math.max(r.peak, sim.y - surfaceHeight(sim.x, sim.z));
    }
    return { ...r, air: (t - t0) / scale };
  };
  for (const want of [0.12, -0.12]) {
    const s = steady(want);
    assert.ok(s !== null, `no steady ${want} grade on the first 20 km`);
    for (const mph of [12, 18]) {
      const a = hop(1, s, mph), b = hop(1.25, s, mph);
      const what = `grade ${want} at s ${s}, ${mph} mph: ${a.air.toFixed(2)} s, ${a.peak.toFixed(2)} m, impact ${a.impact.toFixed(2)} at 1; ${b.air.toFixed(2)} s, ${b.peak.toFixed(2)} m, impact ${b.impact.toFixed(2)} at 1.25`;
      assert.ok(Math.abs(b.air - a.air) < 0.04 && Math.abs(b.peak - a.peak) < 0.03 && Math.abs(b.impact - a.impact) < 0.15, what);
    }
  }
});

test('feel pass: on the ground the board is the world\'s: the stick, acceleration and braking keep their metres', () => {
  const flat = (scale, v = 0) => {
    const sim = new BoardSim([], 2617); // (a level, straight stretch: jump.test.mjs FLAT)
    sim.obstacles = false;
    sim.clock = sim.pace = scale;
    sim.v = v;
    return sim;
  };
  // 0 to 22 mph, a full lean back from 25, a full steer for a second: step for step what they were (a braking distance and
  // the metres a turn takes to start are part of how hard the trail is: "corners are as hard as before at each shown
  // mph"), so 1.25 times quicker on the wall clock
  const run = (scale, from, to, thr) => {
    const sim = flat(scale, from);
    let t = 0;
    for (; (thr > 0 ? sim.v < to : sim.v > to) && t < 30; t += DT) sim.step(DT, { thr, steer: autopilotSteer(sim), jump: false });
    return { t, m: sim.distance, x: sim.x, z: sim.z };
  };
  for (const [from, to, thr] of [[0, 22 / MPH, 1], [25 / MPH, 0.2, -1]]) {
    assert.deepEqual(run(1.25, from, to, thr), run(1, from, to, thr));
  }
  const turn = (scale) => {
    const sim = flat(scale, 10 / MPH);
    for (let t = 0; t < 1; t += DT) sim.step(DT, { thr: 0.3, steer: 1, jump: false });
    return [sim.x, sim.z, sim.yaw, sim.lean, sim.steer, sim.thr];
  };
  assert.deepEqual(turn(1.25), turn(1));
});

test('feel pass at AIR_STRETCH 1: a berm jump hangs as long at 1.25, carries 1.25 times as far and lands', () => {
  // (the take-off's look ahead, BoardSim._takeoff: a version that credited the grade at the lip launched boards off crests)
  const jumps = trailBermJumps(0, 12000);
  assert.ok(jumps.length >= 5);
  for (const j of jumps) {
    for (const v of [8, 12]) {
      const at = (k) => {
        const sim = new BoardSim([], j.lip);
        sim.clock = sim.pace = k;
        return rideJump(j, v, { sim });
      };
      const a = at(1), b = at(1.25);
      const what = `jump at ${j.lip.toFixed(0)}, ${v} m/s: ${a.air.toFixed(2)} s, ${a.dist.toFixed(1)} m at 1; ${(b.air / 1.25).toFixed(2)} s, ${b.dist.toFixed(1)} m at 1.25 (${b.cause})`;
      assert.ok(!a.crashed && !b.crashed, what);
      assert.ok(Math.abs(b.air / 1.25 - a.air) < 0.06, what);
      assert.ok(b.dist / a.dist > 1.12 && b.dist / a.dist < 1.38, what);
    }
  }
  // on level ground the look ahead finds nothing to make up (a step between the two landing spots, the side of a skinny,
  // is left alone too: tests/skills.test.mjs "its side is a wall" ridden with every board at pace 1.25 found that)
  const F = setTutorialField({ ...TUT.FIELD, rocks: [] });
  try {
    const sim = new BoardSim([], F.z);
    sim.reset(F.z, { x: F.x, z: F.z - 60, yaw: 0 });
    sim.pace = 1.25;
    sim.v = 8;
    sim.fvy = 2;
    const fvy = sim.fvy;
    sim._takeoff(sim.x, sim.z, sim.y);
    assert.equal(sim.fvy, fvy, 'level ground: nothing to make up');
  } finally {
    setTutorialField(null);
  }
});

// The amendment (the owner, after the feel pass: "I am getting way to much air from bonks now."): AIR_STRETCH 0, so a flight
// is the world's again, as before the feel pass. A perfect bonk off the first big rock hangs 0.70 s of wall clock (0.88 with
// the stretch), a preloaded one 0.78 (1.00), as high as ever, and carries no further than before the feel pass.
test('the air trim: a bonk hangs about 0.55 s of wall clock at 1.25 (0.62 preloaded; 0.7 and 0.8 before the 2026-12-05 cut), as high, and carries 0.8 times the stretched flight', () => {
  assert.equal(AIR_STRETCH, 0);
  assert.equal(airPace(1.25), 1);
  assert.equal(airPace(1.25, 1), 1.25);
  assert.equal(airPace(1), 1);
  const q = (x) => airStretch(new URLSearchParams(x));
  assert.equal(q(''), 0);
  assert.equal(q('airstretch=1'), 1);
  assert.equal(q('airstretch=0.5'), 0.5);
  for (const bad of ['airstretch=-1', 'airstretch=2', 'airstretch=abc', 'airstretch=']) assert.equal(q(bad), 0, bad);
  const rock = trailObstacles(0, 3000).find((o) => o.type === 'rock' && o.h > 0.15);
  const S = 1.25;
  for (const v of [5, 7]) {
    for (const [hold, lo, hi] of [[0.08, 0.48, 0.62], [0.7, 0.55, 0.72]]) {
      const game = hitObstacle(rock, v, -0.05 * S, { clock: S, hold: hold * S }); // (helpers.mjs: pace airPace(clock), as main.js)
      const one = hitObstacle(rock, v, -0.05, { hold }); // scale 1
      const what = `${v} m/s held ${hold} s: ${(game.air / S).toFixed(2)} s of wall clock, ${game.peak.toFixed(2)} m at 1.25; ${one.air.toFixed(2)} s, ${one.peak.toFixed(2)} m at 1`;
      assert.ok(game.bonk > 0.8 && !game.sim.crashed, what);
      assert.equal(game.sim.pace, 1, what);
      assert.ok(game.air / S > lo && game.air / S < hi, what);
      assert.ok(Math.abs(game.air - one.air) < 0.03, `the same flight in world seconds: ${what}`);
      assert.ok(Math.abs(game.peak - one.peak) < 0.03, `as high: ${what}`);
    }
  }
});

test('feel pass, main.js: who gets which clock', () => {
  // (main.js needs a browser: its wiring is read, not run)
  const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  assert.match(main, /\n\s+animals\(dt\);/, 'the animals and the trail traffic are stepped on the wall clock');
  assert.match(main, /const v = s\.crashed \? 0 : s\.v \* SCALE;/, '... and told the riders\' speed over the ground');
  assert.match(main, /traffic\.passersby\.pace = SCALE;/, 'the other onewheelers ride the world\'s clock');
  assert.match(main, /sim\.clock = SCALE;/, "the player's board: the hands");
  assert.match(main, /const AIR_PACE = airPace\(SCALE, airStretch\(params\)\);\n\s+sim\.pace = AIR_PACE;/, '... and the body in the air (AIR_STRETCH, ?airstretch=)');
  assert.match(main, /slot\.buddy\.sim\.pace = AIR_PACE;/, "the friends' boards fly as the player's does");
  assert.doesNotMatch(main, /buddy\.sim\.clock\s*=/, "a friend's hand-timed windows stay the world's (its riding is its own)");
  const rider = readFileSync(new URL('../src/rider/rider.js', import.meta.url), 'utf8');
  assert.match(rider, /this\.ragdoll\.step\(dt, colliders\)/, 'a fall tumbles on the wall clock');
});
