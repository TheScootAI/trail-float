// Drawing between two physics steps (src/rider/drawview.js): even motion at any frame rate, nothing drawn across a
// teleport, and never a bit of it back into the ride.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { DrawView, SNAP_DIST } from '../src/rider/drawview.js';
import { BoardSim, SPEED_SCALE } from '../src/rider/physics.js';
import { Buddy, separate } from '../src/rider/buddy.js';
import { PileUp } from '../src/pileup.js';
import { poseBoard } from '../src/rider/board.js';
import { Rider } from '../src/rider/rider.js';
import { makeRng, wrapAngle } from '../src/util.js';
import { autopilotSteer, DT } from './helpers.mjs';

/** Frames of `dt()` wall seconds on the game's accumulator (main.js tick); each(frame, seen) after each. */
function frames(sim, dt, n, input, each) {
  const eye = new DrawView(sim);
  let acc = 0;
  for (let i = 0; i < n; i++) {
    acc += dt(i) * SPEED_SCALE;
    while (acc >= DT) {
      eye.before();
      sim.step(DT, input(sim));
      eye.after();
      acc -= DT;
    }
    each(i, eye.at(acc / DT), acc / DT);
  }
}

/** Mean |second difference| / 4 of `a` over its mean: 0.2 for steps of 2 and 3 in turn, 0 for even motion. */
const judder = (a) => {
  let s = 0;
  for (let i = 2; i < a.length; i++) s += Math.abs(a[i] - 2 * a[i - 1] + a[i - 2]) / 4;
  return s / (a.length - 2) / (a.reduce((x, y) => x + Math.abs(y), 0) / a.length);
};

test('even motion on screen at 60, 120, 144 Hz and an uneven clock, where the last step alone judders', () => {
  const clocks = { 60: () => 1 / 60, 120: () => 1 / 120, 144: () => 1 / 144, 'uneven 60': (i) => 1 / 60 + ((i * 7919) % 13 / 13 - 0.5) * 0.004 };
  for (const [name, dt] of Object.entries(clocks)) {
    for (const [ride, input] of Object.entries({
      steady: (s) => ({ thr: Math.max(-1, Math.min(1, (8 - s.v) * 0.7)), steer: autopilotSteer(s) }),
      carving: (s) => ({ thr: Math.max(-1, Math.min(1, (7 - s.v) * 0.7)), steer: autopilotSteer(s) + 0.4 * Math.sin(s.distance / 2) }),
      'pulling away': (s) => ({ thr: 0.8, steer: autopilotSteer(s) }),
    })) {
      const sim = new BoardSim([], 120);
      sim.obstacles = false;
      if (ride !== 'pulling away') sim.v = 7;
      const got = { drawn: [], last: [], wheel: [] };
      let p = null;
      frames(sim, dt, 240, input, (i, seen) => {
        const q = { x: seen.x, y: seen.y, z: seen.z, X: sim.x, Y: sim.y, Z: sim.z, w: seen.wheelAngle };
        if (p && i > 60) {
          got.drawn.push(Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z) / dt(i));
          got.last.push(Math.hypot(q.X - p.X, q.Y - p.Y, q.Z - p.Z) / dt(i));
          got.wheel.push((q.w - p.w) / dt(i));
        }
        p = q;
      });
      assert.ok(!sim.crashed);
      assert.ok(judder(got.drawn) < 0.005, `${name}, ${ride}: board judder ${judder(got.drawn)}`);
      assert.ok(judder(got.wheel) < 0.005, `${name}, ${ride}: wheel judder ${judder(got.wheel)}`);
      assert.ok(judder(got.last) > 0.02, `${name}, ${ride}: the raw state judders (${judder(got.last)}), or this test proves nothing`);
    }
  }
});

test('at most one step behind, between the two steps, the short way round; the sim itself at alpha 1', () => {
  const sim = { x: 0, y: 0, z: 0, yaw: 3.13, moveYaw: -3.1, v: 8, varial: 0.98, stance: 1, grounded: true };
  const eye = new DrawView(sim);
  assert.equal(eye.at(0.5), sim, 'before any step: the sim');
  eye.before();
  Object.assign(sim, { x: 0.1, yaw: -3.13, moveYaw: 3.1, varial: 0, stance: -1, grounded: false });
  eye.after();
  assert.equal(eye.at(1), sim);
  const s = eye.at(0.25);
  assert.ok(Math.abs(s.x - 0.025) < 1e-12);
  assert.ok(Math.abs(wrapAngle(s.yaw - 3.13)) < 0.02 && Math.abs(wrapAngle(s.moveYaw + 3.1)) < 0.09, 'across the half turn, not back through 0');
  assert.equal(s.varial, 0, 'a landed varial is over, not half way back');
  assert.equal(s.stance, -1);
  assert.equal(s.grounded, false, 'what is not drawn between reads through to the sim');
  assert.deepEqual([sim.x, sim.yaw, sim.varial], [0.1, -3.13, 0], 'the sim is not written');
});

test('nothing is drawn between two places: a respawn, a checkpoint, a friend put back', () => {
  const sim = new BoardSim([], 300);
  const eye = new DrawView(sim);
  const step = () => (eye.before(), sim.step(DT, { thr: 0.5, steer: 0 }), eye.after());
  step();
  assert.notEqual(eye.at(0.5), sim);
  sim.reset(900); // (between two frames, and the next frame has no step in it: 120 Hz and up)
  assert.equal(eye.at(0.5), sim);
  step();
  const s = eye.at(0.5);
  assert.ok(Math.hypot(s.x - sim.x, s.z - sim.z) < 0.01, 'the step after it starts from the new place');
  sim.yaw += 1; // (turned where it stands)
  assert.equal(eye.at(0.5), sim);
  eye.before();
  sim.z += SNAP_DIST + 0.1; // (moved by the step itself)
  eye.after();
  assert.equal(eye.at(0.5), sim);
});

const fakeBoard = () => {
  const board = new THREE.Group();
  board.userData = { tilt: new THREE.Group(), wheel: new THREE.Group() };
  return board;
};

/** The player and two friends as main.js tick() rides and draws them, with falls; every number of the ride in one list. */
function ride(smooth, dt) {
  const random = Math.random;
  Math.random = makeRng(11); // (a thrown body's joints: rider.js startFall)
  try {
    const mk = (i, sim) => ({ sim, board: fakeBoard(), rider: new Rider({ seed: 3 + i }), eye: new DrawView(sim) });
    const player = new BoardSim([], 420);
    const buddies = [0, 1].map((i) => new Buddy(i));
    for (const b of buddies) (b.mates = buddies.filter((o) => o !== b)), (b.collide = true), b.place(player);
    const all = [mk(0, player), ...buddies.map((b, i) => mk(i + 1, b.sim))];
    all[1].rider.goofy = true;
    const pile = new PileUp();
    pile.collide = true;
    let falls = 0;
    player.onCrash = (cause) => (falls++, all[0].rider.startFall(player, cause));
    buddies.forEach((b, i) => {
      b.onFall = (cause) => (falls++, all[i + 1].rider.startFall(b.sim, cause));
      b.onUp = () => all[i + 1].rider.endFall(0.8);
    });
    const log = [];
    const note = (o) => Object.keys(o).sort().forEach((k) => /number|boolean/.test(typeof o[k]) && log.push(+o[k]));
    let acc = 0;
    let apart = 0;
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    for (let f = 0, t = 0; t < 14; f++) {
      const d = dt(f);
      t += d;
      acc += d * SPEED_SCALE;
      if (f === 200) player.crash('nosedive');
      if (f === 460) buddies[0].sim.crash('rock');
      if (player.crashed && all[0].rider.settled) player.respawn(), all[0].rider.endFall();
      while (acc >= DT) {
        for (const r of all) r.eye.before();
        player.step(DT, { thr: Math.max(-1, Math.min(1, (6.5 - player.v) * 0.7)), steer: autopilotSteer(player), jump: f % 97 > 90, kick: 0 });
        buddies.forEach((b, i) => {
          pile.hazardsFor(i, b.hazards);
          b.step(DT, player, all[0].rider.fall.active ? all[0].rider.body : player);
        });
        separate(player, buddies.map((b) => b.sim), undefined, 0, DT);
        pile.step(DT, all.map((r, i) => ({ id: i ? i - 1 : 'player', sim: r.sim, body: r.rider.fall.active ? r.rider.body : null })));
        for (const r of all) r.eye.after();
        acc -= DT;
      }
      for (const r of all) {
        poseBoard(r.board, r.sim);
        if (smooth) {
          r.rider.advance(r.sim, r.board, d, []);
          const seen = r.eye.at(acc / DT);
          if (seen !== r.sim) poseBoard(r.board, seen);
          r.rider.draw(seen, r.board, true);
          r.rider.root.updateMatrix();
          a.copy(r.rider.j.pelvis).applyMatrix4(r.rider.root.matrix);
          apart = Math.max(apart, a.distanceTo(b.copy(r.rider.real.j.pelvis).applyMatrix4(r.rider.real.m)));
        } else r.rider.update(r.sim, r.board, d, []); // (as it was: one pose, of the sim)
        note(r.sim);
        const g = r.rider;
        log.push(...g.ragdoll.p, ...g.ragdoll.q, g.crouch, g.crouchV, g.headLook, ...g.armL.toArray(), ...g.armR.toArray(), ...g.body.toArray());
      }
      buddies.forEach(note);
    }
    return { log, falls, apart };
  } finally {
    Math.random = random;
  }
}

test('the ride is bit for bit the same drawn or not: boards, friends, falls, where the bodies lie', () => {
  for (const [name, dt] of [['60 Hz', () => 1 / 60], ['uneven', (i) => 1 / 90 + ((i * 7919) % 13) * 0.0009]]) {
    const plain = ride(false, dt);
    const drawn = ride(true, dt);
    assert.ok(plain.falls >= 2, 'somebody fell');
    assert.ok(drawn.apart > 0.02 && drawn.apart < 0.3, `drawn apart from where the sim is (${drawn.apart} m), or this proves nothing`);
    assert.equal(drawn.log.length, plain.log.length);
    const at = plain.log.findIndex((x, i) => !Object.is(x, drawn.log[i]));
    assert.equal(at, -1, `${name}: the first number that differs`);
  }
});

test('main.js: the deciding half reads the sim, the tools draw where it is', () => {
  const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  assert.match(main, /const bodyOf = \(r, s\) => \(r\.fall\.active \? r\.body : s\);/, 'where a body lies is Rider.body, never the drawn root');
  assert.doesNotMatch(main, /fall\.active \? \w+(\.\w+)*\.root\.position/);
  assert.match(main, /function tick\(dt, inp, smooth = false\)/);
  assert.match(main, /update\(dt, SMOOTH\);/, "the game's own frames smooth");
  assert.equal([...main.matchAll(/\btick\(step, /g)].length, 2, '__tf.run and the tutorial step as before (no smooth)');
});
