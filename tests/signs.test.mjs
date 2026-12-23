// Warning signs before the sharp bends (land.js: trailBends, trailSigns, signCollide).
import test from 'node:test';
import assert from 'node:assert/strict';
import { A_LAT_TRAIL, BoardSim, V_PUSHBACK, rutSpeed, slowSpeed, steepSpeed, trailSpeed } from '../src/rider/physics.js';
import {
  HAIRPIN_RADIUS, SIGN_LEAD, SIGN_OFFSET, SIGN_RADIUS, TRAIL_HALF_WIDTH,
  TUTORIAL_SIGNS, tutorialSigns, tutorialRock, obstacleAt, trailObstacles, cabinDistance, nearestTrail, signCollide, signDistance, trailAhead, trailBends, trailBridges, trailDX, trailLength, trailPlaces, trailSigns, trailX, waterAt,
} from '../src/world/land.js';
import { autopilotSteer, autopilotThrottle, DT } from './helpers.mjs';

const END = 31200; // sixty places: ten mountains among them
const signs = trailSigns(0, END);
const bends = trailBends(0, END);
const onMountain = (s) => trailPlaces(s - 300, s + 300).some((p) => p.type === 'mountain' && Math.abs(s - p.s0) < p.half);
const onSidewinder = (s) => trailPlaces(s - 600, s + 600).some((p) => p.type === 'sidewinder' && Math.abs(s - p.s0) < p.half);

test('a sharp bend is one the tyre cannot hold at pushback speed', () => {
  const tightest = (V_PUSHBACK * V_PUSHBACK) / A_LAT_TRAIL; // 16.1 m
  assert.ok(SIGN_RADIUS >= tightest && SIGN_RADIUS < tightest + 1, `SIGN_RADIUS ${SIGN_RADIUS} against ${tightest.toFixed(1)} m`);
  assert.ok(HAIRPIN_RADIUS < SIGN_RADIUS);
});

test('every sharp bend has exactly one sign, the right distance before it', () => {
  // the bends, found here without land.js's help: heading change over each 6 m of trail, a metre at a time
  const found = [];
  let s = 40;
  let inBend = null;
  while (s < END - 100) {
    const R = 6 / Math.abs(Math.atan(trailDX(trailAhead(s, 3))) - Math.atan(trailDX(trailAhead(s, -3))));
    if (R < SIGN_RADIUS - 0.4) {
      if (!inBend) found.push((inBend = { s0: s, R }));
      inBend.R = Math.min(inBend.R, R);
      inBend.s1 = s;
    } else inBend = null;
    s = trailAhead(s, 1);
  }
  assert.ok(found.length > 50, `only ${found.length} sharp bends in ${END} m`);
  assert.equal(signs.length, bends.length, 'a bend without a sign, or a sign without a bend');
  for (const f of found) {
    // the one sign whose bend this is (bends close together share one)
    const mine = signs.filter((g) => g.bend.s0 <= f.s0 + 1.5 && g.bend.s1 >= f.s1 - 1.5);
    assert.equal(mine.length, 1, `bend at ${f.s0.toFixed(0)} (${f.R.toFixed(1)} m) has ${mine.length} signs`);
    const g = mine[0];
    assert.equal(g.severity, f.R < HAIRPIN_RADIUS - 0.4 ? 'hairpin' : g.bend.radius < HAIRPIN_RADIUS ? 'hairpin' : 'sharp');
  }
  for (const g of signs) {
    const lead = trailLength(g.s, g.bend.s0);
    assert.ok(lead > SIGN_LEAD - 9 && lead < SIGN_LEAD + 17, `sign at ${g.s.toFixed(0)} is ${lead.toFixed(1)} m before its bend`);
    assert.ok(Math.abs(lead - g.lead) < 1.5, `sign at ${g.s.toFixed(0)}: says ${g.lead} m, is ${lead.toFixed(1)}`);
  }
  // one sign per corner: never two within a few seconds of each other
  for (let i = 1; i < signs.length; i++) {
    const gap = trailLength(signs[i - 1].s, signs[i].s);
    assert.ok(gap > SIGN_LEAD, `signs at ${signs[i - 1].s.toFixed(0)} and ${signs[i].s.toFixed(0)} are ${gap.toFixed(0)} m apart`);
  }
  // all of a mountain's hairpins, and a few of the ordinary trail's tightest bends
  const up = signs.filter((g) => onMountain(g.bend.apex));
  assert.ok(up.length >= 35 && up.filter((g) => g.severity === 'hairpin').length >= 32, `${up.length} signs on seven mountains`);
  // ... and of a Sidewinder's (three in 31 km, eleven hairpins each)
  const down = signs.filter((g) => onSidewinder(g.bend.apex));
  assert.ok(down.length >= 30 && down.filter((g) => g.severity === 'hairpin').length >= 27, `${down.length} signs on three Sidewinders`);
  const plain = signs.length - up.length - down.length;
  assert.ok(plain >= 3 && plain <= 30, `${plain} signs on the ordinary trail`);
  assert.ok(signs.every((g) => g.severity === 'sharp' || onMountain(g.bend.apex) || onSidewinder(g.bend.apex)), 'a hairpin off the mountain');
});

test('the list is the same however it is asked for', () => {
  const key = (list) => list.map((g) => `${g.s.toFixed(3)}:${g.x.toFixed(3)}:${g.dir}:${g.severity}`).join(' ');
  const whole = key(signs);
  // in pieces that split anywhere, backwards (the cache holds only a dozen chunks), then again
  for (const step of [137, 520, 1111]) {
    const parts = [];
    for (let a = Math.floor(END / step) * step; a >= 0; a -= step) parts.unshift(...trailSigns(a, Math.min(a + step, END)));
    assert.equal(key(parts), whole, `in ${step} m pieces`);
  }
  assert.equal(key(trailSigns(0, END)), whole);
});

test('a slow stretch for the hairpins ahead (trailSpeed) always has a sign behind it', () => {
  // wherever the riders' own bend search asks for less than 7 m/s, the player has passed a sign within the last 80 m
  let slow = 0;
  for (let s = 100; s < END - 100; s += 2) {
    if (trailSpeed(s) >= 7) continue;
    if (steepSpeed(s) < 7) continue; // slowing for a steep drop: that has a sign of its own (tests/steepdrop.test.mjs)
    if (rutSpeed(s) < 7) continue; // slowing for ruts: riders see them (tests/ruts.test.mjs)
    if (slowSpeed(s) < 7) continue; // slowing for a ford, a boulder garden or a split: each has a sign of its own (tests/slowareas.test.mjs)
    slow++;
    const back = trailAhead(trailAhead(trailAhead(s, -20), -20), -20);
    const near = trailSigns(back - 20, s + 0.01).filter((g) => trailLength(g.s, s) < 80 && trailLength(g.s, s) >= 0);
    assert.ok(near.length >= 1, `slowing to ${trailSpeed(s).toFixed(1)} m/s at ${s} with no sign behind`);
  }
  assert.ok(slow > 200, `only ${slow} slow samples`);
});

test('signs stand beside the tread, clear of water, bridges, cabins and lookouts, and face the rider', () => {
  const nt = {};
  const bridges = trailBridges(0, END);
  for (const g of signs) {
    nearestTrail(g.x, g.z, nt);
    assert.ok(Math.abs(nt.d) > TRAIL_HALF_WIDTH + 0.5 && Math.abs(nt.d) < SIGN_OFFSET + 0.2, `sign at ${g.s.toFixed(0)} is ${nt.d.toFixed(2)} m from the centre line`);
    assert.equal(Math.sign(nt.d), g.side);
    assert.ok(waterAt(g.x, g.z) >= 3, `sign at ${g.s.toFixed(0)} is in or by the water`);
    assert.ok(cabinDistance(g.x, g.z) >= 9, `sign at ${g.s.toFixed(0)} is in a cabin's yard`);
    for (const b of bridges) assert.ok(g.s < b.sA - 3 || g.s > b.sB + 3, `sign at ${g.s.toFixed(0)} is on a bridge`);
    for (const p of trailPlaces(g.s - 400, g.s + 400)) if (p.type === 'mountain') assert.ok(Math.hypot(g.x - p.lx, g.z - p.lz) > 15, `sign at ${g.s.toFixed(0)} is on the lookout`);
    // its face looks back down the trail, and a little toward the tread
    const dx = trailDX(g.s);
    const inv = 1 / Math.sqrt(1 + dx * dx);
    const fx = Math.sin(g.yaw);
    const fz = Math.cos(g.yaw);
    assert.ok(fx * -dx * inv + fz * -inv > 0.95, `sign at ${g.s.toFixed(0)} does not face the oncoming rider`);
    assert.ok((trailX(g.s) - g.x) * fx + (g.s - g.z) * fz > 0, `sign at ${g.s.toFixed(0)} is turned away from the tread`);
    assert.ok(signDistance(g.x + 0.3, g.z) < 0.31);
  }
  assert.equal(signDistance(trailX(300), 300), Infinity);
  // both sides of the trail are used, and outside the bend unless something is in the way
  assert.ok(signs.filter((g) => g.side === (g.dir === 'left' ? -1 : 1)).length > signs.length * 0.9);
});

test('the arrow points the way the board has to steer (steer > 0 is right)', () => {
  // Not reasoned from the geometry: ride each bend and see which way the autopilot leans.
  let left = 0;
  let right = 0;
  for (const g of signs.slice(0, 26)) {
    const sim = new BoardSim([], trailAhead(g.s, -5));
    sim.obstacles = false;
    let sum = 0;
    let n = 0;
    const nt = {};
    for (let t = 0; t < 40 && !sim.crashed; t += DT) {
      const steer = autopilotSteer(sim);
      sim.step(DT, { thr: autopilotThrottle(sim, 0.5), steer, jump: false });
      nearestTrail(sim.x, sim.z, nt);
      if (nt.s > g.bend.s1) break;
      if (nt.s >= g.bend.s0) {
        sum += steer;
        n++;
      }
    }
    assert.ok(!sim.crashed && n > 20, `the ride through the bend at ${g.bend.s0.toFixed(0)} did not get there`);
    assert.equal(g.dir, sum > 0 ? 'right' : 'left', `sign at ${g.s.toFixed(0)} says ${g.dir}, the board steered ${(sum / n).toFixed(2)} on average`);
    // and the same from the lie of the trail: the tangent after the bend lies to that side of the tangent before it
    const a = Math.atan(trailDX(g.bend.s0));
    const b = Math.atan(trailDX(g.bend.s1));
    // (the board's left is (cos yaw, 0, -sin yaw): +x when heading along +z)
    const toLeft = Math.sin(b) * Math.cos(a) - Math.cos(b) * Math.sin(a);
    assert.equal(g.dir, toLeft > 0 ? 'left' : 'right');
    if (g.dir === 'left') left++;
    else right++;
  }
  assert.ok(left >= 5 && right >= 5, `${left} left, ${right} right`);
});

test('riding into a post is a crash, and the tread beside it is clear', () => {
  const g = signs[0];
  const hit = {};
  assert.ok(signCollide(g.x + 0.1, g.z, 0.2, hit));
  assert.ok(hit.nx > 0.99 && Math.abs(hit.depth - 0.16) < 1e-6);
  assert.equal(signCollide(trailX(g.s), g.s, 0.2, hit), null);
  // straight at it at 6 m/s
  const dx = trailDX(g.s);
  const yaw = Math.atan(dx);
  const sim = new BoardSim([{ kind: 'sign', collide: signCollide }], g.s);
  sim.obstacles = false;
  sim.x = g.x - Math.sin(yaw) * 6;
  sim.z = g.z - Math.cos(yaw) * 6;
  sim.yaw = yaw;
  sim.v = 6;
  sim.step(DT, { thr: 0, steer: 0, jump: false });
  sim.v = 6;
  for (let t = 0; t < 3 && !sim.crashed; t += DT) sim.step(DT, { thr: 0.4, steer: 0, jump: false });
  assert.ok(sim.crashed, 'rode through the post');
  assert.equal(sim.crashCause, 'sign');
  // and down the middle of the tread past every sign, nothing is touched
  for (const s of signs) {
    for (let d = -20; d <= 20; d += 0.5) {
      const q = trailAhead(s.s, d);
      for (const off of [-0.7, 0, 0.7]) {
        const k = trailDX(q);
        const inv = 1 / Math.sqrt(1 + k * k);
        assert.equal(signCollide(trailX(q) + inv * off, q - k * inv * off, 0.2, hit), null);
      }
    }
  }
});

test('tutorial signs by the start line: LEAN, STEER, JUMP, then BONK just before the fourth rock', () => {
  const tut = tutorialSigns();
  assert.equal(tut.length, TUTORIAL_SIGNS.length, 'a tutorial sign found no spot');
  assert.deepEqual(tut.map((g) => g.kind), ['tut-lean', 'tut-steer', 'tut-jump', 'tut-bonk']);
  const t = { s: 0, d: 0 };
  for (let i = 0; i < tut.length; i++) {
    const g = tut[i];
    nearestTrail(g.x, g.z, t);
    assert.ok(Math.abs(Math.abs(t.d) - SIGN_OFFSET) < 0.2, `${g.kind} stands ${t.d.toFixed(2)} m from the trail`);
    assert.ok(Math.abs(t.d) > TRAIL_HALF_WIDTH + 0.8, `${g.kind} is on the tread`);
    assert.ok(!signs.includes(g), 'a tutorial sign is not one of the real ones');
    assert.ok(signCollide(g.x, g.z, 0.3, {}), `${g.kind}: the post can be hit`);
    assert.ok(signDistance(g.x + 0.5, g.z) < 0.6, `${g.kind}: plants see the post`);
    assert.ok(g.s > 2, `${g.kind} is behind the start line`);
    if (i) assert.ok(trailLength(tut[i - 1].s, g.s) > 28, `${tut[i - 1].kind} and ${g.kind} crowd each other`);
  }
  // the rock: a real one, on the tread (the fourth; a root mat and three rocks come before it)
  const rock = tutorialRock();
  assert.ok(rock && rock.type === 'rock' && rock.h >= 0.09, 'no rock to bonk');
  assert.ok(obstacleAt(rock.x, rock.z) > 0.08, 'the rock is not there for the wheel');
  nearestTrail(rock.x, rock.z, t);
  assert.ok(Math.abs(t.d) < TRAIL_HALF_WIDTH, 'the rock is off the tread');
  const bonk = tut[3];
  assert.equal(bonk.rock, rock);
  const lead = trailLength(bonk.s, rock.s);
  assert.ok(lead >= 8 && lead <= 16, `the BONK sign is ${lead.toFixed(1)} m of trail before the rock`);
  // the controls come first, and well before the rock
  for (const g of tut.slice(0, 3)) assert.ok(g.s < bonk.s, `${g.kind} is after the BONK sign`);
});
