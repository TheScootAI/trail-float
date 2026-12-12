// Stepping off at a stop and the quick stop (src/rider/stepoff.js, physics.js QS_*; docs/features/step-off.md):
// the state machine headless, the quick stop's numbers on the real board, and (with three.js, through the real
// pose solver) the stepped-off pose for regular and goofy riders.
import test from 'node:test';
import assert from 'node:assert/strict';
import { STEP, StepOff, boardRest } from '../src/rider/stepoff.js';
import { BoardSim, QS_END, QS_LOCK, QS_SCRAPE, TAIL_TURN_GRACE, V_PUSHBACK, quickBrake } from '../src/rider/physics.js';
import { trailGrandHills, trailLongSteeps } from '../src/world/land.js';
import { applyControls } from '../src/controls.js';
import { autopilotSteer, DT, MPH } from './helpers.mjs';

const F = 1 / 60;
const STILL = { v: 0, grounded: true, busy: false, thr: 0, steer: 0, jump: false };
function run(so, seconds, s, each) {
  for (let t = 0; t < seconds; t += F) {
    so.step(F, typeof s === 'function' ? s(t) : s);
    if (each) each(so, t);
  }
  return so;
}

test('stood still with no input it steps off after DWELL, eased over OFF_T', () => {
  const so = run(new StepOff(), STEP.DWELL - 0.05, STILL);
  assert.equal(so.state, 'on');
  assert.equal(so.w, 0);
  run(so, 0.1, STILL);
  assert.equal(so.state, 'off');
  assert.ok(so.w > 0 && so.w < 0.2, `just begun ${so.w}`);
  run(so, STEP.OFF_T / 2 - 0.05, STILL);
  assert.ok(so.w > 0.3 && so.w < 0.7, `half way ${so.w}`);
  run(so, STEP.OFF_T, STILL);
  assert.equal(so.w, 1);
  assert.equal(so.braking, false, 'stepping off by itself never brakes');
});

test('no step-off while moving, holding a stick, steering, holding jump, in the air, busy or disabled', () => {
  const cases = [
    ['rolling', { v: 0.5 }],
    ['stick forward', { thr: 0.3 }],
    ['stick back', { thr: -0.3 }],
    ['steering', { steer: 0.5 }],
    ['jump held', { jump: true }],
    ['in the air', { grounded: false }],
    ['fallen / getting up / not riding', { busy: true }],
  ];
  for (const [what, extra] of cases) {
    const so = run(new StepOff(), 5, { ...STILL, ...extra });
    assert.equal(so.state, 'on', what);
    assert.equal(so.w, 0, what);
  }
  const so = new StepOff();
  so.enabled = false;
  run(so, 5, STILL);
  assert.equal(so.w, 0, 'disabled (the title screen)');
});

test('a new ride starts stepped off (reset({ off: true })); a reset after a fall does not; a push puts the foot back on', () => {
  // the owner: "And they should start in this position when the game starts."
  const so = new StepOff();
  so.reset({ off: true });
  assert.equal(so.state, 'off');
  assert.equal(so.w, 1, 'standing off from the very first frame: no easing in');
  so.step(F, STILL);
  assert.equal(so.w, 1, 'and still off the next step');
  // the title screen's backdrop (disabled): a rider put down standing off stays so while the board stands still ...
  so.enabled = false;
  run(so, 3, STILL);
  assert.equal(so.state, 'off', 'disabled, stood still: stays off (the title screen shows the start pose)');
  assert.equal(so.w, 1);
  // ... and Ride (enabled) starts from that pose: nothing pops, the foot stays down until the player rides
  so.enabled = true;
  run(so, 2, STILL);
  assert.equal(so.w, 1, 'riding, no input yet: still off');
  so.step(F, { ...STILL, thr: 0.5 });
  assert.equal(so.state, 'on', 'a push forward');
  assert.ok(so.w < 1 && so.w > 0.5, `the foot starts back at once (${so.w})`);
  run(so, STEP.ON_T, { ...STILL, thr: 0.5, v: 1 });
  assert.equal(so.w, 0, 'back on within ON_T');
  // disabled never steps off by itself, and rolling, in the air or busy puts the foot back
  for (const [what, extra] of [['rolling', { v: 1 }], ['in the air', { grounded: false }], ['busy', { busy: true }]]) {
    const d = new StepOff();
    d.reset({ off: true });
    d.enabled = false;
    d.step(F, { ...STILL, ...extra });
    assert.equal(d.state, 'on', `disabled, ${what}`);
    assert.equal(d.w, 0, `disabled, ${what}`);
  }
  // a fall's reset (Rider.startFall / endFall, a respawn) is plain reset(): straight back on, as before
  const fell = new StepOff();
  fell.reset({ off: true });
  fell.reset();
  assert.equal(fell.state, 'on');
  assert.equal(fell.w, 0);
  run(fell, STEP.DWELL - 0.05, STILL);
  assert.equal(fell.w, 0, 'after a respawn: the dwell as ever, not off at once');
});

test('a Rider: a new ride stands off at frame 0, a fall and getting up put the foot back on', async () => {
  const { Rider } = await import('../src/rider/rider.js');
  const r = new Rider({ seed: 3 });
  r.stepOff.reset({ off: true });
  assert.equal(r.offW, 1, 'new ride: off at once');
  r.endFall(); // (what a respawn after a fall calls)
  assert.equal(r.offW, 0, 'respawn after a fall: on');
});

test('any riding input steps back on at once; the board gets the input the same step', () => {
  for (const [what, extra] of [['forward', { thr: 0.5 }], ['back', { thr: -0.5 }], ['steer', { steer: 0.6 }], ['jump', { jump: true }], ['rolling away', { v: 1 }], ['in the air', { grounded: false }]]) {
    const so = run(new StepOff(), 3, STILL);
    assert.equal(so.w, 1);
    so.step(F, { ...STILL, ...extra });
    assert.equal(so.state, 'on', what);
    assert.equal(so.braking, false, `${what}: nothing holds the board`);
    assert.ok(so.w < 1, `${what}: the foot starts back at once`);
    run(so, STEP.ON_T, { ...STILL, ...extra });
    assert.equal(so.w, 0, `${what}: back on within ON_T`);
  }
  // the board itself: a push forward moves it off from the very first step whatever the step-off state
  const sim = new BoardSim([], 0);
  for (let i = 0; i < 240; i++) sim.step(DT, { thr: 0, steer: 0, jump: false });
  assert.equal(sim.v, 0, 'stands still');
  sim.quickStop = false; // (what main.js sets from `braking`, false once a push has stepped the rider on)
  for (let i = 0; i < 12; i++) sim.step(DT, { thr: 1, steer: 0, jump: false });
  assert.ok(sim.v > 0, 'moving off within 0.1 s, as from any standstill (the lean takes a moment to build: physics.js)');
});

test('the button: off at once standing still, again to step on; a stick held through the press waits for the middle', () => {
  const so = run(new StepOff(), 0.2, STILL);
  so.press();
  so.step(F, STILL);
  assert.equal(so.state, 'off', 'off at once, no dwell');
  run(so, 1, STILL);
  so.press();
  so.step(F, STILL);
  assert.equal(so.state, 'on', 'the button again: back on');
  // pressed with the stick held (a keyboard W held while tapping X)
  const s2 = run(new StepOff(), 0.2, { ...STILL, thr: 0.12 });
  s2.press();
  s2.step(F, { ...STILL, thr: 0.4 });
  run(s2, 1, { ...STILL, thr: 0.4 });
  assert.equal(s2.state, 'off', 'the held stick does not count');
  run(s2, 0.1, STILL);
  s2.step(F, { ...STILL, thr: 0.4 });
  assert.equal(s2.state, 'on', 'a fresh push does');
});

test('pressed moving it is a quick stop: braking until stopped, then off; a fresh push forward or the button calls it off; never in the air', () => {
  const so = new StepOff();
  so.press();
  so.step(F, { ...STILL, v: 8 });
  assert.equal(so.state, 'stopping');
  assert.equal(so.braking, true);
  so.step(F, { ...STILL, v: 7.9, thr: -0.5 });
  assert.equal(so.braking, true, 'leaning back keeps braking');
  so.step(F, { ...STILL, v: 0.2 });
  assert.equal(so.state, 'off');
  assert.equal(so.braking, false);
  const c = new StepOff();
  c.press();
  c.step(F, { ...STILL, v: 8 });
  c.step(F, { ...STILL, v: 7.8, thr: 0.8 });
  assert.equal(c.state, 'on', 'pushed forward: riding again');
  const b = new StepOff();
  b.press();
  b.step(F, { ...STILL, v: -6 }); // (riding switch)
  b.step(F, { ...STILL, v: -5.9, thr: 0.8 });
  assert.equal(b.state, 'stopping', 'riding switch, forward on the stick is back: still braking');
  b.press();
  b.step(F, { ...STILL, v: -5.8 });
  assert.equal(b.state, 'on', 'the button again');
  const a = new StepOff();
  a.press();
  a.step(F, { ...STILL, v: 8, grounded: false });
  assert.equal(a.state, 'on', 'in the air: nothing');
  assert.equal(a.braking, false);
  const f = new StepOff();
  f.press();
  f.step(F, { ...STILL, v: 8 });
  f.step(F, { ...STILL, v: 8, busy: true });
  assert.equal(f.braking, false, 'a fall ends it');
  assert.equal(f.w, 0);
});

test('a quick stop: the front foot starts to come off just before the standstill (FOOT_LEAD), still braking', () => {
  const so = new StepOff();
  so.press();
  so.step(F, { ...STILL, v: 8, decel: 8 });
  assert.equal(so.w, 0, 'not at speed');
  // slowing at 4.5 m/s2: the time left is speed / 4.5; under FOOT_LEAD the foot goes, the board still braking
  let v = 3;
  let lifted = null;
  while (so.state === 'stopping' && v > 0) {
    v = Math.max(0, v - 4.5 * F);
    so.step(F, { ...STILL, v, decel: 4.5 });
    if (lifted === null && so.w > 0) lifted = v;
  }
  assert.ok(lifted !== null && lifted < 4.5 * STEP.FOOT_LEAD + 0.1 && lifted > 4.5 * STEP.FOOT_LEAD - 0.2, `the foot lifted at ${lifted} m/s`);
  assert.equal(so.state, 'off');
  assert.ok(so.w > 0.4, `the foot is well on its way at the standstill (w ${so.w.toFixed(2)})`);
  // called off at the last moment: the foot goes back
  const c = new StepOff();
  c.press();
  c.step(F, { ...STILL, v: 8 });
  for (let i = 0; i < 6; i++) c.step(F, { ...STILL, v: 0.8, decel: 5 });
  assert.ok(c.w > 0 && c.state === 'stopping');
  c.press();
  run(c, 0.5, { ...STILL, v: 0.8 });
  assert.equal(c.state, 'on');
  assert.equal(c.w, 0, 'back on');
  // without a deceleration it falls back to DECEL_MIN: 0.6 m/s
  const d = new StepOff();
  d.press();
  d.step(F, { ...STILL, v: 8 });
  d.step(F, { ...STILL, v: 0.7 });
  assert.equal(d.w, 0);
  d.step(F, { ...STILL, v: 0.5 });
  assert.ok(d.w > 0);
});

/** Ride the trailhead up to `target` m/s, then quick stop. */
function quickStop(target, { mode = 'skyline', switchRide = false, tail = false } = {}) {
  const sim = new BoardSim([], 0);
  sim.obstacles = false;
  sim.tailDrag = tail;
  applyControls(sim, mode);
  const sgn = switchRide ? -1 : 1;
  let t = 0;
  while (sgn * sim.v < target && t < 60) {
    sim.step(DT, { thr: sgn, steer: switchRide ? 0 : autopilotSteer(sim), jump: false });
    t += DT;
  }
  const from = Math.abs(sim.v);
  const out = { from, time: 0, dist: 0, peak: 0, crashed: false, maxOverload: 0, reversed: false, pushback: sim.pushback, minScrape: 1, maxFace: 0, maxLoad: 0, slam: 0 };
  sim.quickStop = true;
  let prev = sim.v;
  while (Math.abs(sim.v) > 0 && out.time < 10) {
    sim.step(DT, { thr: 0, steer: switchRide ? 0 : autopilotSteer(sim), jump: false });
    out.time += DT;
    out.dist += Math.abs(sim.v) * DT;
    if (Math.abs(sim.v) > 1.5 && out.time > 0.15) out.minScrape = Math.min(out.minScrape, sim.tailScrape); // (the slam is down in a tenth of a second; it fades under 1 m/s)
    out.maxFace = Math.max(out.maxFace, sim.faceScrape);
    out.maxLoad = Math.max(out.maxLoad, sim.tailLoad);
    out.slam = sim.qsSlam;
    if (sim.v !== 0) out.peak = Math.max(out.peak, (Math.abs(prev) - Math.abs(sim.v)) / DT); // (the last step snaps from QS_END to held still)
    out.maxOverload = Math.max(out.maxOverload, sim.overload);
    if (Math.sign(sim.v) === -Math.sign(prev) && sim.v !== 0) out.reversed = true;
    if (sim.crashed) out.crashed = true;
    prev = sim.v;
  }
  // stopped: the button is let go of (stepoff.js says off), nothing pushed: it stays put
  sim.quickStop = false;
  let drift = 0;
  for (let i = 0; i < 360; i++) {
    sim.step(DT, { thr: 0, steer: 0, jump: false });
    drift = Math.max(drift, Math.abs(sim.v));
  }
  out.drift = drift;
  out.sim = sim;
  return out;
}

test('the quick stop slams the tail: 25 mph to a stop in under 2 s (motor and drag), never a fall or a nosedive, and it stays stopped', () => {
  const r = quickStop(25 / MPH);
  console.log(`quick stop from ${(r.from * MPH).toFixed(1)} mph: ${r.time.toFixed(2)} s, ${r.dist.toFixed(1)} m, peak ${r.peak.toFixed(2)} m/s2`);
  assert.ok(!r.crashed, 'no fall');
  // (before the slam, the motor alone (physics.js QS_BRAKE), 2026-12-03: 2.88 s, about 2.9, and 13.3 m from 25 mph, 2.41 s / 9.2 m from 20, 1.96 s / 5.9 m from 15)
  assert.ok(r.time > 1.5 && r.time < 2.1, `25 mph to a stop in ${r.time} s`);
  assert.ok(r.dist > 7 && r.dist < 10, `25 mph to a stop in ${r.dist} m`);
  assert.ok(r.peak > 7.5 && r.peak < 9, `peak deceleration ${r.peak} m/s2 (the motor's 4.4, the tail's ${QS_SCRAPE}, drag and rolling)`);
  for (const [mph, maxT, maxD] of [
    [20, 1.7, 7],
    [15, 1.4, 4.5],
  ]) {
    const q = quickStop(mph / MPH);
    assert.ok(!q.crashed && q.time < maxT && q.dist < maxD, `${mph} mph: ${q.time.toFixed(2)} s, ${q.dist.toFixed(1)} m`);
  }
  // the slam: the scrape (sound, dust, rumble) all the way, but no load, no face (so no HUD line, no voices), tail drag on or off
  for (const tail of [false, true]) {
    const q = quickStop(20 / MPH, { tail });
    assert.ok(q.minScrape > 0.9, `tail ${tail}: scraping (${q.minScrape})`);
    assert.equal(q.maxFace, 0, `tail ${tail}: not a face's scrape`);
    assert.equal(q.maxLoad, 0, `tail ${tail}: no tail load`);
    assert.ok(!q.crashed);
    assert.ok(q.sim.qsSlam === 0 && q.sim.tailScrape === 0, 'let go: the tail comes up, the scrape stops');
  }
  assert.equal(r.maxOverload, 0, 'no overload builds: never a nosedive');
  assert.ok(!r.reversed, 'never rolls back the other way');
  assert.ok(r.drift < 0.05, `held still after (${r.drift})`);
  // the brake law itself
  assert.ok(quickBrake(10) > 4.3 && quickBrake(10) <= 4.4);
  assert.ok(quickBrake(0.3) >= 2 && quickBrake(0.3) < 2.1);
  // from 12 mph: quicker, gentler
  const s = quickStop(12 / MPH);
  assert.ok(!s.crashed && s.time > 0.7 && s.time < 1.4, `12 mph: ${s.time} s`);
});

/** Up to `mph` on the trailhead, then a quick stop held for `secs` with the stick at `steer`: what the board did. */
function slamSteer(steer, { mph = 18, tail = true, switchRide = false, secs = 0.9 } = {}) {
  const sim = new BoardSim([], 0);
  sim.obstacles = false;
  sim.tailDrag = tail;
  const sgn = switchRide ? -1 : 1;
  for (let t = 0; sgn * sim.v < mph / MPH && t < 60; t += DT) sim.step(DT, { thr: sgn, steer: switchRide ? 0 : autopilotSteer(sim), jump: false });
  const yaw0 = sim.yaw;
  sim.quickStop = true;
  let locked = false;
  for (let t = 0; t < secs && !sim.crashed && Math.abs(sim.v) > 0; t += DT) {
    sim.step(DT, { thr: 0, steer, jump: false });
    if (sim.tailTurnLock > 0 && sim.tailTurnSlam) locked = true;
  }
  return { sim, turned: Math.abs(sim.yaw - yaw0), locked };
}

// The owner, 2026-12-12: "Should the quick-stop slam lock steering? - Yes". The slam locks the turn the way a dragging tail
// does (physics.js QS_LOCK, TAIL_TURN_*): a little stick turns nothing, a hard one throws the rider (cause 'tail'); with
// the stick still it never falls by itself (the tests above); the friends (no tailDrag) are as before.
test('the slam locks steering: a little stick turns nothing, a hard one bails (tail); still, never a fall; mirrored; friends unchanged', () => {
  const still = slamSteer(0);
  const light = slamSteer(0.3);
  assert.ok(!light.sim.crashed && light.locked, 'a light stick in the slam: locked, no fall');
  assert.ok(Math.abs(light.turned - still.turned) < 0.02, `a light stick turns nothing (${light.turned.toFixed(3)} vs ${still.turned.toFixed(3)} rad)`);
  const hard = slamSteer(0.9);
  assert.ok(hard.sim.crashed && hard.sim.crashCause === 'tail' && hard.sim.tailTurnFall && hard.sim.tailTurnSlam, `a hard stick in the slam bails: ${hard.sim.crashCause}`);
  assert.equal(hard.sim.overload, 0, 'never a nosedive');
  // riding switch: the same
  const sw = slamSteer(0.9, { switchRide: true });
  assert.ok(sw.sim.crashed && sw.sim.crashCause === 'tail' && sw.sim.tailTurnSlam, 'riding switch: mirrored');
  assert.ok(!slamSteer(0.3, { switchRide: true }).sim.crashed, 'riding switch: a light stick, no fall');
  // a friend's board (tailDrag off): the stick turns as it always did, never a fall
  const friend = slamSteer(0.9, { tail: false });
  assert.ok(!friend.sim.crashed && friend.turned > 0.2 && !friend.locked, `friends unchanged (turned ${friend.turned.toFixed(2)} rad)`);
  // held at a standstill the slam locks nothing: steering there never throws anyone
  const stop = slamSteer(0, { mph: 12, secs: 3 });
  assert.ok(Math.abs(stop.sim.v) === 0 && !stop.sim.crashed);
  for (let t = 0; t < 2; t += DT) stop.sim.step(DT, { thr: 0, steer: 1, jump: false });
  assert.ok(!stop.sim.crashed && !stop.sim.slamLive, 'stopped in a quick stop: steering hard is no fall');
  assert.ok(QS_LOCK > 0 && QS_LOCK < 1 && TAIL_TURN_GRACE > 0);
  // through the game's own path (main.js: sim.quickStop = so.braking each frame): steering does not call the stop off,
  // so the lock holds and a hard stick bails; a fall there starts again where it happened (no face's restart)
  const sim = new BoardSim([], 0);
  sim.obstacles = false;
  sim.tailDrag = true;
  for (let t = 0; sim.v < 18 / MPH && t < 60; t += DT) sim.step(DT, { thr: 1, steer: autopilotSteer(sim), jump: false });
  const so = new StepOff();
  so.press();
  let stoppingSteered = false;
  for (let t = 0; t < 1.2 && !sim.crashed; t += DT) {
    const input = { thr: 0, steer: 0.9, jump: false };
    so.step(DT, { v: sim.v, grounded: sim.grounded, busy: false, thr: input.thr, steer: input.steer, jump: false, decel: -(sim.accel || 0) * Math.sign(sim.v) });
    sim.quickStop = so.braking;
    if (so.braking) stoppingSteered = true;
    sim.step(DT, input);
  }
  assert.ok(stoppingSteered && sim.crashed && sim.crashCause === 'tail' && sim.tailTurnSlam, `the StepOff path: ${so.state}, ${sim.crashCause}`);
  const at = sim.z;
  sim.respawn();
  assert.ok(Math.abs(sim.z - at) < 30, 'started again by the spot, not sent back up a face');
});

test('the slam: never in the air; a crash clears it; with quickStop false nothing changes', () => {
  const sim = new BoardSim([], 0);
  sim.obstacles = false;
  sim.v = 8;
  sim.quickStop = true;
  for (let i = 0; i < 12; i++) sim.step(DT, { thr: 0, steer: autopilotSteer(sim), jump: false });
  assert.ok(sim.qsSlam > 0.9 && sim.tailScrape > 0.9, 'down on the ground');
  sim.grounded = false;
  sim.vy = 3;
  sim.y += 0.5;
  sim.step(DT, { thr: 0, steer: 0, jump: false }); // (one step in the air: it lands again at the end of it)
  assert.ok(sim.qsSlam < 0.95 && sim.tailScrape === 0, `in the air the tail comes up (${sim.qsSlam.toFixed(2)}), no scrape`);
  sim.crash('rock');
  assert.ok(sim.qsSlam === 0 && sim.tailScrape === 0);
  // never set: the step is the old one (a raw board, as the friends')
  const a = new BoardSim([], 0);
  for (let i = 0; i < 300; i++) a.step(DT, { thr: 0.6, steer: autopilotSteer(a), jump: false });
  assert.equal(a.qsSlam, 0);
  assert.equal(a.tailScrape, 0);
});

test('a quick stop on a steep face (grand hill plunge, long steeps): never a fall before it stands still', () => {
  // (stood still on a face too steep to stand on, the face's own tail rule can then throw you, as braking to a stop there
  // with the stick does: tail-drag.md. Before the slam a quick stop on the plunge could not stop at all and fell moving.)
  const starts = [];
  // (hill 61's 48 % plunge; hill 13, the owner's 76 % plunge and 54 % face since 2026-12-10, is below: too steep to stop on)
  for (const [a, b] of [trailGrandHills(0, 40000)[1], trailLongSteeps(0, 31200)[1]].map((k) => [k.s, k.end ?? k.s + 120])) {
    let n = 0;
    for (let s = a - 10; s < b && n < 2; s += 2) {
      const p = new BoardSim([], s);
      p.tailDrag = true;
      p.v = 1;
      p.step(DT, { thr: 0, steer: 0, jump: false });
      if (p.tailGrade >= 0.35) {
        starts.push(s);
        n++;
        s += 6;
      }
    }
  }
  assert.ok(starts.length >= 3, `faces found (${starts})`);
  for (const s of starts)
    for (const mph of [8, 10, 15, 20]) {
      const sim = new BoardSim([], s);
      sim.tailDrag = true;
      sim.v = mph / MPH;
      sim.quickStop = true;
      let t = 0;
      for (; t < 6 && !sim.crashed && Math.abs(sim.v) >= 0.3; t += DT) sim.step(DT, { thr: 0, steer: autopilotSteer(sim), jump: false });
      assert.ok(!sim.crashed, `s ${s} from ${mph} mph: no fall while stopping (${sim.crashCause})`);
      assert.ok(Math.abs(sim.v) < 0.3, `s ${s} from ${mph} mph: stopped within 6 s (${t.toFixed(2)})`);
    }
});

test("hill 13 (the owner's, 76 % plunge, 54 % face): a quick stop slams and slows, but the face is too steep to stop on: the tail throws you at a crawl", () => {
  // (measured 2026-12-10, from 8 to 20 mph anywhere from 6 to 58 m down: always cause tail, at 0.9 to 9 mph, never a nosedive;
  // 2026-12-12, the load loosened: at 0 to 5 mph, 25 m down and lower stopped first and thrown 0.4 to 0.9 s later.
  // An open question for the owner: CLAUDE.md's step-off rule says the quick stop never falls; on hill 13 it cannot hold.
  // Kept pinned on purpose after the owner's 2026-12-12 answer that the slam locks steering: the stick is still here.)
  const d = trailGrandHills(0, 31200)[0];
  for (const t of [8, 14, 40])
    for (const mph of [8, 20]) {
      const sim = new BoardSim([], d.s + t);
      sim.tailDrag = true;
      sim.v = mph / MPH;
      sim.quickStop = true;
      for (let u = 0; u < 6 && !sim.crashed && Math.abs(sim.v) >= 0.3; u += DT) sim.step(DT, { thr: 0, steer: autopilotSteer(sim), jump: false });
      // (since the tail load was loosened, 2026-12-12, it may come to a stop first and go down up to a second later, stopped on the face)
      for (let u = 0; u < 3 && !sim.crashed; u += DT) sim.step(DT, { thr: 0, steer: 0, jump: false });
      assert.equal(sim.crashCause, 'tail', `${t} m down from ${mph} mph`);
      assert.ok(Math.abs(sim.v) * MPH < 10.5, `${t} m down from ${mph} mph: down at ${(Math.abs(sim.v) * MPH).toFixed(1)} mph`);
    }
});

test('a quick stop in pushback just brakes; Redwood the same; riding switch it is mirrored', () => {
  const pb = quickStop(V_PUSHBACK + 0.8);
  assert.ok(pb.pushback > 0.3, 'it was in pushback');
  assert.ok(!pb.crashed && pb.maxOverload === 0 && pb.time < 3.2, `from pushback: ${pb.time} s`);
  const rw = quickStop(24 / MPH, { mode: 'redwood' });
  assert.ok(!rw.crashed && rw.time > 1.3 && rw.time < 2.1, `Redwood from 24 mph: ${rw.time} s`);
  const fw = quickStop(5);
  const sw = quickStop(5, { switchRide: true });
  assert.ok(sw.sim.v === 0 && !sw.crashed && !sw.reversed, 'riding switch: stops, never turns round');
  assert.ok(Math.abs(sw.time - fw.time) < 0.25, `switch ${sw.time} s, forward ${fw.time} s`);
  assert.ok(QS_END === STEP.V_STOP, 'the board is held still where the state machine counts it stopped');
});

test('who steps off how: Trooper and Bolt (the robots) the old way, everyone else beside the middle of the deck', async () => {
  const { offStyleOf, GOOFY } = await import('../src/rider/rider.js');
  assert.equal(offStyleOf('trooper'), 'back');
  assert.equal(offStyleOf('bolt'), 'back');
  for (const id of ['rootbeer', 'howlau', 'gent', 'michelle', 'ranger', 'pixie', 'mannequin', 'nobody']) assert.equal(offStyleOf(id), 'side', id);
  assert.ok(GOOFY.has('trooper') && GOOFY.has('ranger'), 'goofy is its own table');
});

test('the pose: nose foot on the ground (side: beside the middle of the deck, heel side; back: beside the nose, toe side), the rear on the tipped tail, hands on the hips, limbs whole, regular and goofy', async () => {
  const THREE = await import('three');
  const { Rider } = await import('../src/rider/rider.js');
  const { WHEEL_R } = await import('../src/rider/dims.js');
  const REST = 0.33; // (about the riding board's resting angle: workshop.js restAngle)
  // poseBoard's tilt frame: the axle, tipped tail down by the rest angle
  const board = { userData: { tilt: { matrix: new THREE.Matrix4().makeTranslation(0, WHEEL_R, 0).multiply(new THREE.Matrix4().makeRotationX(-REST)) } } };
  const sim = { x: 0, y: 0, z: 0, yaw: 0, lean: 0, steer: 0, yawRate: 0, thr: 0, pushback: 0, grounded: true, landing: 0, tuck: 0, preload: 0, absorb: 0, rough: 0, travelSign: 1, v: 0, latAccel: 0, jumpHeld: false, crashed: false };
  for (const style of ['side', 'back'])
  for (const goofy of [false, true]) {
    for (const legs of [0.45, 0.4, 0.5]) {
      const r = new Rider({ seed: 5 });
      r.goofy = goofy;
      r.offStyle = style;
      r.dims = { ...r.dims, thigh: legs, shin: legs };
      r.offForce = 1;
      for (let i = 0; i < 120; i++) r.update(sim, board, F, []);
      const J = r.j;
      const D = r.dims;
      const tag = `${style} ${goofy ? 'goofy' : 'regular'} legs ${legs}`;
      for (const s of ['L', 'R']) {
        assert.ok(Math.abs(J['hip' + s].distanceTo(J['knee' + s]) - D.thigh) < 1e-3 && Math.abs(J['knee' + s].distanceTo(J['ank' + s]) - D.shin) < 1e-3, `${tag}: leg ${s} keeps its length`);
        assert.ok(J['ha' + s].distanceTo(J.pelvis) < 0.26, `${tag}: hand ${s} on the hip (${J['ha' + s].distanceTo(J.pelvis).toFixed(2)} m from the pelvis)`);
        assert.ok(J['el' + s].distanceTo(J.pelvis) > J['ha' + s].distanceTo(J.pelvis), `${tag}: elbow ${s} out`);
      }
      // the nose foot: regular the left, goofy the right (the mirror); on the ground (side: heel side; back: ahead, toe side)
      const nose = goofy ? 'R' : 'L';
      const rear = goofy ? 'L' : 'R';
      const toeSide = goofy ? 1 : -1; // regular faces -X, goofy +X
      const fn = r.m.foot[goofy ? 1 : 0].position;
      assert.ok(Math.abs(fn.y) < 0.01, `${tag}: nose foot on the ground (${fn.y.toFixed(3)})`);
      if (style === 'back') assert.ok(Math.abs(J.rP.z) > 0.85, `${tag}: hips square across the board (${J.rP.z.toFixed(2)})`);
      if (style === 'back') assert.ok(fn.z > 0.25 && fn.x * toeSide > 0.1, `${tag}: nose foot ahead, toe side (${fn.x.toFixed(2)}, ${fn.z.toFixed(2)})`);
      else {
        // the owner: "I told you earlier that the rider should have his foot to the right of the board when stopped, i
        // meant left!   It is at the right distance though.  Just wrong side of the board."
        // (regular: the heel side, +X, the LEFT of the board seen from the chase camera behind; goofy: mirrored, -X)
        const heelSide = goofy ? -1 : 1;
        const toe = goofy ? J.toeR : J.toeL;
        assert.ok(Math.abs(fn.z) < 0.15 && Math.abs(J['ank' + nose].z) < 0.15, `${tag}: beside the middle of the deck, not ahead of the nose (z ${fn.z.toFixed(2)})`);
        assert.ok(fn.x * heelSide > 0.33 && fn.x * heelSide < 0.4 && J['ank' + nose].x * heelSide > 0.33, `${tag}: on the heel side, 36 cm out as before (foot ${fn.x.toFixed(2)})`);
        assert.ok(toe.x * heelSide > 0.16, `${tag}: the toe clear of the deck (${toe.x.toFixed(2)}; the pad is 11.7 cm half wide)`);
        assert.ok(J['knee' + nose].x * heelSide > 0.12, `${tag}: the knee outside the deck too (${J['knee' + nose].x.toFixed(2)})`);
        assert.ok(J.pelvis.x * heelSide > 0.05, `${tag}: the hips over the gap between the feet (${J.pelvis.x.toFixed(2)})`);
        assert.ok(J['knee' + rear].x * heelSide < 0, `${tag}: the rear knee bends toward the toe side, not through the deck the other way (${J['knee' + rear].x.toFixed(2)})`);
        assert.ok(Math.abs(J.rP.z) > 0.75 && Math.abs(J.rP.z) < 0.9, `${tag}: still facing the toe side, opened toward the nose (${J.rP.z.toFixed(2)})`);
      }
      if (style === 'back') assert.ok(J['ank' + nose].z > 0.25, `${tag}: nose ankle ${J['ank' + nose].z}`);
      const pad = new THREE.Vector3(0.005 * (goofy ? -1 : 1), 0, -0.245).applyMatrix4(board.userData.tilt.matrix);
      assert.ok(J['ank' + rear].z < -0.2 && J['ank' + rear].y < pad.y + 0.2, `${tag}: rear foot still on the tail pad`);
      assert.ok(J.pelvis.y > 0.85, `${tag}: standing, not squatting (${J.pelvis.y.toFixed(2)})`);
    }
  }
  // a quick stop's slam (sim.qsSlam 1, both feet still on, the board tipped onto its tail): the legs reach both pads
  for (const goofy of [false, true]) {
    for (const legs of [0.45, 0.4, 0.5]) {
      const r = new Rider({ seed: 5 });
      r.goofy = goofy;
      r.dims = { ...r.dims, thigh: legs, shin: legs };
      r.offForce = 0;
      for (let i = 0; i < 120; i++) r.update({ ...sim, v: 3, thr: -0.6, qsSlam: 1 }, board, F, []);
      const J = r.j;
      const tag = `slam ${goofy ? 'goofy' : 'regular'} legs ${legs}`;
      for (const s of ['L', 'R']) {
        assert.ok(Math.abs(J['hip' + s].distanceTo(J['knee' + s]) - legs) < 1e-3 && Math.abs(J['knee' + s].distanceTo(J['ank' + s]) - legs) < 1e-3, `${tag}: leg ${s} whole`);
        assert.ok(J['hip' + s].distanceTo(J['ank' + s]) < 2 * legs - 0.005, `${tag}: leg ${s} not stretched straight`);
      }
      for (const [i, z] of [[0, 0.245], [1, -0.245]].map(([i, z]) => [i, goofy ? -z : z])) { // (goofy: the right foot, 1, is at the nose)
        const pad = new THREE.Vector3(0, 0.196 - WHEEL_R + 0.002, z).applyMatrix4(board.userData.tilt.matrix);
        const f = r.m.foot[i].position;
        assert.ok(Math.hypot(f.y - pad.y, f.z - pad.z) < 0.02, `${tag}: foot ${i} on its pad`);
      }
    }
  }
  // riding (offForce 0, stepOff never stepped): the pose is exactly the riding one
  const a = new Rider({ seed: 9 });
  const b = new Rider({ seed: 9 });
  b.offForce = 0;
  const flat = { userData: { tilt: { matrix: new THREE.Matrix4().makeTranslation(0, WHEEL_R, 0) } } };
  for (let i = 0; i < 60; i++) {
    a.update({ ...sim, v: 5 }, flat, F, []);
    b.update({ ...sim, v: 5 }, flat, F, []);
  }
  for (const k of ['pelvis', 'head', 'ankL', 'ankR', 'haL', 'haR', 'elL', 'elR']) assert.ok(a.j[k].equals(b.j[k]), `${k} unchanged riding`);
});

// Riding switch (the owner, 2026-12-05: "When riding switch and i hit stop the back foot needs to be the one to stop.
// Right now it is making the front food slam down."): the end that goes down, slammed and then rested on, is the
// TRAILING one, and the foot that comes off is the leading one, all latched as the stop starts (stepoff.js `end`).
test('riding switch: a quick stop latches the trailing end (the nose); forward, a press stopped and the step-off by itself keep the tail', () => {
  const sw = new StepOff();
  sw.press();
  sw.step(F, { ...STILL, v: -5 });
  assert.equal(sw.state, 'stopping');
  assert.equal(sw.end, -1, 'riding switch: the nose goes down');
  run(sw, 2, { ...STILL, v: 0 });
  assert.equal(sw.state, 'off');
  assert.equal(sw.end, -1, 'kept at the standstill (travelSign is +1 again there)');
  sw.step(F, { ...STILL, thr: 0.5 }); // (back on: the same foot goes back, still -1 while it eases)
  assert.equal(sw.state, 'on');
  assert.equal(sw.end, -1);
  const fw = new StepOff();
  fw.press();
  fw.step(F, { ...STILL, v: 5 });
  assert.equal(fw.end, 1, 'forward: the tail');
  sw.press();
  sw.step(F, { ...STILL, v: 5 });
  assert.equal(sw.end, 1, 'the next stop, forward: the tail again');
  const auto = new StepOff();
  auto.end = -1;
  run(auto, STEP.DWELL + 0.1, STILL);
  assert.equal(auto.state, 'off');
  assert.equal(auto.end, 1, 'stepping off by itself: the tail, as ever');
  const at = new StepOff();
  at.end = -1;
  at.press();
  at.step(F, STILL);
  assert.equal(at.end, 1, 'the button stood still: the tail');
  const mid = new StepOff();
  mid.press();
  mid.step(F, { ...STILL, v: -5 });
  run(mid, 2, STILL);
  mid.press();
  run(mid, STEP.ON_T / 2, STILL); // (the button: back on, the tail foot on its way back) ...
  assert.ok(mid.state === 'on' && mid.u > 0);
  mid.press();
  mid.step(F, STILL); // ... and again before it is there: off again on the same end, never a swap mid-ease
  assert.equal(mid.end, -1);
  const r = new StepOff();
  r.end = -1;
  r.reset({ off: true });
  assert.equal(r.end, 1, 'a new ride starts on the tail');
});

test('riding switch: the trailing end stays down from the slam to well after the standstill (the board as main.js poses it)', () => {
  const REST = 0.33;
  for (const sgn of [1, -1]) {
    const sim = new BoardSim([], 0);
    sim.obstacles = false;
    applyControls(sim, 'skyline');
    const so = new StepOff();
    let t = 0;
    while (sgn * sim.v < 5 && t < 30) {
      sim.step(DT, { thr: sgn, steer: 0, jump: false });
      t += DT;
    }
    so.press();
    let stoppedAt = null;
    let worst = Infinity;
    for (let i = 0; i * DT < 4; i++) {
      so.step(DT, { v: sim.v, grounded: sim.grounded, busy: false, thr: 0, steer: 0, jump: false, decel: -(sim.accel || 0) * Math.sign(sim.v) });
      sim.quickStop = so.braking;
      sim.step(DT, { thr: 0, steer: 0, jump: false });
      const slam = sim.qsSlam * (1 - so.w);
      const rest = boardRest(so.w, slam, so.end, REST, sim.slope, sim.pitch);
      if (sgn > 0) assert.equal(rest, so.w * REST + (slam > 0 ? slam * (sim.slope + sim.travelSign * REST - sim.pitch) : 0), 'forward: bit for bit the old pose');
      // the deck against the ground, + nose up: the trailing end (forward the tail, switch the nose) is the low one
      const trailingDown = sgn * (sim.pitch + rest - sim.slope);
      if (i * DT > 0.15) worst = Math.min(worst, trailingDown);
      if (stoppedAt === null && sim.v === 0) stoppedAt = i * DT;
    }
    assert.ok(stoppedAt !== null && stoppedAt < 2, `${sgn > 0 ? 'forward' : 'switch'}: stopped (${stoppedAt})`);
    assert.equal(so.state, 'off');
    assert.equal(so.end, sgn, 'the end latched');
    assert.ok(worst > 0.25, `${sgn > 0 ? 'forward' : 'switch'}: the trailing end down all the way, never the leading one (least ${worst.toFixed(3)} rad)`);
  }
});

test('riding switch, the pose: the tail foot comes off beside the middle of the deck (the mirror of the nose foot), the nose foot stays on its pad on the dirt, regular and goofy', async () => {
  const THREE = await import('three');
  const { Rider } = await import('../src/rider/rider.js');
  const { WHEEL_R } = await import('../src/rider/dims.js');
  const REST = 0.33;
  const tipped = (a) => ({ userData: { tilt: { matrix: new THREE.Matrix4().makeTranslation(0, WHEEL_R, 0).multiply(new THREE.Matrix4().makeRotationX(a)) } } });
  const sim = { x: 0, y: 0, z: 0, yaw: 0, lean: 0, steer: 0, yawRate: 0, thr: 0, pushback: 0, grounded: true, landing: 0, tuck: 0, preload: 0, absorb: 0, rough: 0, travelSign: 1, v: 0, latAccel: 0, jumpHeld: false, crashed: false };
  const pose = (goofy, style, end, legs = 0.45) => {
    const r = new Rider({ seed: 5 });
    r.goofy = goofy;
    r.offStyle = style;
    r.dims = { ...r.dims, thigh: legs, shin: legs };
    r.offForce = 1;
    r.offEndForce = end;
    const board = tipped(-REST * end); // (poseBoard's tilt: -(rest); the nose down for end -1)
    for (let i = 0; i < 120; i++) r.update(sim, board, F, []);
    return { r, board };
  };
  for (const style of ['side', 'back'])
  for (const goofy of [false, true])
  for (const legs of [0.45, 0.4, 0.5]) {
    const { r, board } = pose(goofy, style, -1, legs);
    const J = r.j;
    const tag = `switch ${style} ${goofy ? 'goofy' : 'regular'} legs ${legs}`;
    // regular: the left foot is on the nose (stays), the right on the tail (comes off); goofy the other way round
    const stays = goofy ? 'R' : 'L';
    const offS = goofy ? 'L' : 'R';
    const offFoot = r.m.foot[offS === 'L' ? 0 : 1].position;
    const heelSide = goofy ? -1 : 1;
    for (const s of ['L', 'R']) assert.ok(Math.abs(J['hip' + s].distanceTo(J['knee' + s]) - legs) < 1e-3 && Math.abs(J['knee' + s].distanceTo(J['ank' + s]) - legs) < 1e-3, `${tag}: leg ${s} whole`);
    assert.ok(Math.abs(offFoot.y) < 0.01, `${tag}: the tail foot on the ground (${offFoot.y.toFixed(3)})`);
    if (style === 'side') {
      assert.ok(Math.abs(offFoot.z) < 0.15, `${tag}: beside the middle of the deck (z ${offFoot.z.toFixed(2)})`);
      assert.ok(offFoot.x * heelSide > 0.33 && offFoot.x * heelSide < 0.4, `${tag}: on the heel side, 36 cm out (${offFoot.x.toFixed(2)})`);
      assert.ok(J.pelvis.z > 0, `${tag}: the hips a little toward the nose, over the gap to the planted foot (the mirror of forward's 6 cm back) (${J.pelvis.z.toFixed(2)})`);
      assert.ok(J.fP.z < -0.2, `${tag}: opened toward the tail (${J.fP.z.toFixed(2)})`);
    } else assert.ok(offFoot.z < -0.25 && offFoot.x * heelSide < -0.1, `${tag}: behind the tail, toe side (${offFoot.x.toFixed(2)}, ${offFoot.z.toFixed(2)})`);
    const pad = new THREE.Vector3(0, 0, 0.245).applyMatrix4(board.userData.tilt.matrix);
    assert.ok(J['ank' + stays].z > 0.2 && J['ank' + stays].y < pad.y + 0.2, `${tag}: the nose foot still on the nose pad, down on the dirt`);
    assert.ok(J.pelvis.y > 0.85, `${tag}: standing (${J.pelvis.y.toFixed(2)})`);
    for (const s of ['L', 'R']) assert.ok(J['ha' + s].distanceTo(J.pelvis) < 0.26, `${tag}: hand ${s} on the hip`);
  }
  // the mirror, fore and aft: the switch pose's feet are the forward pose's with z negated and the feet swapped
  for (const goofy of [false, true]) {
    const a = pose(goofy, 'side', 1).r;
    const b = pose(goofy, 'side', -1).r;
    for (const [p, q] of [['ankL', 'ankR'], ['ankR', 'ankL']]) {
      const m = a.j[p].clone();
      m.z = -m.z;
      assert.ok(m.distanceTo(b.j[q]) < 0.02, `${goofy ? 'goofy' : 'regular'}: ${q} switch is ${p} forward mirrored (${m.distanceTo(b.j[q]).toFixed(3)} m)`);
    }
    assert.ok(Math.abs(a.j.pelvis.z + b.j.pelvis.z) < 0.02 && Math.abs(a.j.pelvis.x - b.j.pelvis.x) < 0.02, 'the hips mirrored');
  }
  // a quick stop's slam riding switch (both feet on, the nose down): the legs reach both pads, the hips sit back toward the nose
  for (const goofy of [false, true]) {
    const r = new Rider({ seed: 5 });
    r.goofy = goofy;
    r.offForce = 0;
    r.offEndForce = -1;
    const board = tipped(REST);
    for (let i = 0; i < 120; i++) r.update({ ...sim, v: -3, travelSign: -1, thr: 0.6, qsSlam: 1 }, board, F, []);
    for (const [i, z] of [[0, 0.245], [1, -0.245]].map(([i, z]) => [i, goofy ? -z : z])) {
      const pad = new THREE.Vector3(0, 0.196 - WHEEL_R + 0.002, z).applyMatrix4(board.userData.tilt.matrix);
      const f = r.m.foot[i].position;
      assert.ok(Math.hypot(f.y - pad.y, f.z - pad.z) < 0.02, `slam switch ${goofy ? 'goofy' : 'regular'}: foot ${i} on its pad`);
    }
  }
});
