// Health (src/health.js, docs/features/health.md). The owner: "And i think we have a "health" meter. The
// more you fall the more damage you take. Falls at different speeds take more damage. And then the
// ambulance carts you off when you run out."
import test from 'node:test';
import assert from 'node:assert/strict';
import { CAUSE_FACTOR, Health, LOW, MAX_HEALTH, REGEN_DELAY, REGEN_EVERY, damageFor, impactDamage, speedDamage } from '../src/health.js';
import { Ambulance } from '../src/ambulance.js';
import { BoardSim, V_NOSE } from '../src/rider/physics.js';
import { autopilotSteer, autopilotThrottle, cruise, DT, MPH } from './helpers.mjs';

const mph = (m) => m / MPH;
const CAUSES = [...Object.keys(CAUSE_FACTOR), 'unknown'];

test('the speed table: about 4 at walking pace, 10 at 10 mph, 22ish at 20, 45 at 25, 70+ at 30', () => {
  const at = (m) => speedDamage(mph(m));
  assert.ok(Math.abs(at(3) - 4) < 0.01);
  assert.ok(Math.abs(at(10) - 10) < 0.01);
  assert.ok(Math.abs(at(15) - 18) < 0.01);
  assert.ok(Math.abs(at(20) - 24) < 0.01);
  assert.ok(Math.abs(at(25) - 45) < 0.01);
  assert.ok(at(30) >= 70);
  assert.equal(damageFor('rock', mph(15)), 18);
  assert.equal(damageFor('tree', mph(20)), 24);
  assert.equal(damageFor('water', mph(10)), 3, 'a splash: 0.3');
  assert.equal(damageFor('brush', mph(10)), 5, 'the bushes: 0.5');
  assert.equal(damageFor('sideways', mph(20)), 26, '1.1');
  assert.equal(damageFor('nosedive', mph(20)), 31, '1.3');
});

test('damage never falls as speed rises, for every cause, either way of travel', () => {
  for (const cause of CAUSES) {
    let last = 0;
    for (let m = 0; m <= 45; m += 0.05) {
      const d = damageFor(cause, mph(m));
      assert.ok(d >= last, `${cause} at ${m.toFixed(2)} mph: ${d} < ${last}`);
      assert.equal(damageFor(cause, -mph(m)), d, 'riding switch counts the same');
      assert.ok(d >= 1 && d <= MAX_HEALTH);
      last = d;
    }
  }
  // the raw curves are smooth and monotone between the table's points
  let a = 0;
  let b = 0;
  for (let v = 0; v < 25; v += 0.01) {
    const s = speedDamage(v);
    const i = impactDamage(v);
    assert.ok(s >= a - 1e-9 && i >= b - 1e-9, `at ${v}`);
    a = s;
    b = i;
  }
});

test('a hard landing goes by its impact: 6.2 m/s already a big hit, 9 m/s far worse', () => {
  const slow = mph(10);
  const l62 = damageFor('landing', slow, { impact: 6.2 });
  const l9 = damageFor('landing', slow, { impact: 9 });
  assert.ok(l62 >= 16 && l62 <= 22, `${l62}`);
  assert.ok(l9 >= 38 && l9 <= 48, `${l9}`);
  assert.ok(damageFor('landing', mph(20), { impact: 6.2 }) > l62, 'faster still costs more');
  assert.equal(damageFor('landing', slow), damageFor('rock', slow), 'no impact known: by speed');
});

test('a 30 mph+ nosedive is a knockout (100); 29.9 mph is not', () => {
  assert.equal(damageFor('nosedive', V_NOSE), MAX_HEALTH);
  assert.equal(damageFor('nosedive', -mph(31)), MAX_HEALTH);
  assert.ok(damageFor('nosedive', mph(29.9)) < MAX_HEALTH);
  const h = new Health();
  const r = h.fall('nosedive', mph(30.2));
  assert.equal(r.damage, 100);
  assert.equal(r.out, true);
  assert.equal(h.value, 0);
});

test('falls: whole points, the meter never shows 0 while there is anything left, out takes nothing more', () => {
  const h = new Health();
  const r = h.fall('rock', mph(15));
  assert.equal(r.damage, 18);
  assert.equal(h.value, 82);
  assert.equal(h.falls, 1);
  assert.equal(h.taken, 18);
  assert.equal(h.lastCause, 'rock');
  h.value = 0.4;
  assert.equal(h.shown, 1);
  const k = h.fall('water', mph(3));
  assert.equal(k.out, true);
  assert.equal(h.value, 0);
  assert.equal(h.shown, 0);
  assert.deepEqual(h.fall('rock', mph(20)), { damage: 0, out: true, low: false });
  assert.equal(h.falls, 3);
});

test('"Take it easy" once on going under 25%, again only after healing well above', () => {
  const h = new Health();
  h.value = LOW + 10;
  assert.equal(h.fall('water', mph(10)).low, false, '35 -> 32');
  assert.equal(h.fall('rock', mph(10)).low, true, '32 -> 22');
  assert.equal(h.fall('water', mph(3)).low, false, 'once');
  h.step(REGEN_DELAY + REGEN_EVERY * 15, true);
  assert.ok(h.value > LOW + 10);
  assert.equal(h.fall('rock', mph(12)).low, true, 'again after healing');
});

test('healing: none for 15 s after a fall, then a point per 15 s of riding, capped at 100; never while not riding or out', () => {
  const h = new Health();
  h.fall('rock', mph(15)); // 82
  const run = (s, riding) => {
    for (let t = 0; t < s; t += DT) h.step(DT, riding);
  };
  run(REGEN_DELAY - 0.1, true);
  assert.equal(h.value, 82, 'not in the first 15 s');
  run(30, false);
  assert.equal(h.value, 82, 'not while fallen, paused, in a menu or standing');
  run(0.1 + REGEN_EVERY * 4, true);
  assert.ok(Math.abs(h.value - 86) < 0.02, `${h.value}`);
  run(REGEN_EVERY * 40, true);
  assert.equal(h.value, MAX_HEALTH, 'capped');
  h.fall('nosedive', mph(31));
  run(120, true);
  assert.equal(h.value, 0, 'out stays out');
});

test('reset: a new ride starts at 100 with no falls', () => {
  const h = new Health();
  h.fall('rock', mph(20));
  h.fall('landing', mph(10), { impact: 8 });
  h.reset();
  assert.deepEqual([h.value, h.falls, h.taken, h.lastCause, h.out], [100, 0, 0, '', false]);
});

test('?health=off: falls are counted but cost nothing (a 30 mph+ nosedive still brings the ambulance itself)', () => {
  const h = new Health();
  h.enabled = false;
  for (let i = 0; i < 20; i++) assert.equal(h.fall('rock', mph(25)).damage, 0);
  assert.equal(h.value, 100);
  assert.equal(h.falls, 20);
});

/** Falls at `m` mph `gap` s apart (riding between them) until out: the fall that does it. */
function fallsToOut(m, gap, cause = 'rock') {
  const h = new Health();
  for (let n = 1; n < 50; n++) {
    if (h.fall(cause, mph(m)).out) return n;
    for (let t = 0; t < gap; t += 0.05) h.step(0.05, true);
  }
  return Infinity;
}

test('the designed arc: 5 to 7 falls at 15 to 20 mph run you out (back to back or a minute apart)', () => {
  assert.equal(fallsToOut(15, 0), 6);
  assert.equal(fallsToOut(15, 60), 7);
  assert.equal(fallsToOut(20, 0), 5);
  assert.equal(fallsToOut(20, 60), 5);
  assert.ok(fallsToOut(10, 60) > 10, 'slow falls are forgiving');
  assert.ok(fallsToOut(5, 0) > 15);
  assert.equal(fallsToOut(25, 0), 3);
  assert.ok(fallsToOut(6, 30, 'water') > 30, 'splashes hardly hurt');
});

/** main.js's wiring, headless: the player's sim feeds health and the ambulance (only while riding); friends' sims feed nothing. */
function wire() {
  const health = new Health();
  const amb = new Ambulance();
  const player = new BoardSim([], 400);
  const friend = new BoardSim([], 404);
  let sent = 0;
  player.onCrash = (cause, v) => {
    if (amb.holds) return;
    const hit = health.fall(cause, v, {});
    if (amb.crash(cause, v, { x: 0, z: 1 }, hit.out)) sent++;
  };
  friend.onCrash = () => {}; // (friends.js: a friend's fall is chatter only)
  return { health, amb, player, friend, sent: () => sent };
}

test('a knockout sends exactly one ambulance and it holds the ride (respawn refuses); friends\' falls do nothing', () => {
  const w = wire();
  for (let i = 0; i < 30; i++) {
    w.friend.crashed = false;
    w.friend.v = mph(25);
    w.friend.crash('rock');
  }
  assert.equal(w.health.value, 100, 'friends falling do not hurt you');
  let n = 0;
  while (!w.amb.holds && n < 20) {
    w.player.crashed = false; // (get up)
    w.player.v = mph(15);
    w.player.crash('rock');
    w.player.crash('rock'); // a second call in the same fall is ignored by BoardSim.crash
    n++;
  }
  assert.equal(n, 6, 'six falls at 15 mph');
  assert.equal(w.health.falls, 6, 'once per crash event');
  assert.equal(w.sent(), 1);
  assert.equal(w.amb.reason, 'health');
  assert.equal(w.amb.holds, true);
  w.player.crashed = false;
  w.player.v = mph(31);
  w.player.crash('nosedive');
  assert.equal(w.sent(), 1, 'exactly one');
});

test('the autopilot over a long stretch with no falls stays at 100', () => {
  const sim = new BoardSim([], 1200);
  sim.obstacles = false;
  const h = new Health();
  sim.onCrash = (cause, v) => h.fall(cause, v);
  for (let t = 0; t < 150; t += DT) {
    sim.step(DT, { thr: autopilotThrottle(sim, cruise(7)(sim)), steer: autopilotSteer(sim), jump: false });
    h.step(DT, !sim.crashed && Math.abs(sim.v) > 1);
  }
  assert.equal(sim.crashed, false);
  assert.equal(h.value, 100);
  assert.equal(h.falls, 0);
});
