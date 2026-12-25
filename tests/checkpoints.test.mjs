// Checkpoints (src/checkpoints.js): start a ride a little before a trail feature. The owner: "I need a way
// to start at different checkpoints so i can test different areas. I did not even get to any ruts that time."
import test from 'node:test';
import assert from 'node:assert/strict';
import { KINDS, KIND_IDS, LEAD, RANDOM_KINDS, RANDOM_N, clearAt, randomOk, featureAt, formatStart, nextOccurrence, parseStart, randomStart, startFor, startLabel, stepKind } from '../src/checkpoints.js';
import { BoardSim } from '../src/rider/physics.js';
import { nearestTrail, trailLength, trailPlaces, trailRutSections } from '../src/world/land.js';
import { GROUND_LEAD, trailTrips } from '../src/world/tripplan.js';
import { autopilotSteer, autopilotThrottle, cruise, DT } from './helpers.mjs';

test('the stepper: Start, then every kind, round and round; labels and the saved form read back', () => {
  assert.equal(KIND_IDS[0], 'start');
  for (const k of ['ruts', 'long', 'steep', 'berm', 'pump', 'ford', 'boulders', 'split', 'brush', 'burn', 'skill', 'mountain', 'sidewinder', 'lake', 'bridge', 'landmark']) assert.ok(KIND_IDS.includes(k), k);
  assert.equal(stepKind('start', -1), KIND_IDS[KIND_IDS.length - 1]);
  assert.equal(stepKind(KIND_IDS[KIND_IDS.length - 1], 1), 'start');
  let k = 'start';
  for (let i = 0; i < KIND_IDS.length; i++) k = stepKind(k, 1);
  assert.equal(k, 'start');
  assert.equal(startLabel({ kind: 'start', n: 0 }), 'Start');
  assert.equal(startLabel({ kind: 'ruts', n: 1 }), 'Ruts 2');
  assert.deepEqual(parseStart('ruts'), { kind: 'ruts', n: 0 });
  assert.deepEqual(parseStart('Ruts:3'), { kind: 'ruts', n: 2 });
  assert.deepEqual(parseStart(formatStart({ kind: 'pump', n: 4 })), { kind: 'pump', n: 4 });
  assert.deepEqual(parseStart('start'), { kind: 'start', n: 0 });
  for (const bad of [null, '', 'nowhere', 'ruts:x', '12', 'ruts:2:3']) assert.equal(parseStart(bad), null, String(bad));
});

test('every kind has a first checkpoint, LEAD metres of trail or a little more before it, where a board can be put down', () => {
  for (const { id } of KINDS) {
    if (id === 'start' || id === 'random') continue;
    for (const n of id === 'ring' ? [0] : [0, 1]) { // (the ring world: one test spot)
      const st = startFor(id, n);
      assert.ok(st, `no ${id} ${n + 1}`);
      const lead = trailLength(st.s, st.at);
      assert.ok(lead >= LEAD - 3 && lead < LEAD + 140, `${id} ${n + 1}: starts ${lead.toFixed(0)} m before it`);
      assert.ok(clearAt(st.s) || lead > LEAD + 100, `${id} ${n + 1}: the start at ${st.s.toFixed(0)} is not clear`);
      if (n > 0) assert.ok(st.at > featureAt(id, n - 1), `${id}: in order`);
    }
  }
  // the ruts are where trailRutSections says, in order, and Next walks them and wraps round
  const ruts = trailRutSections(0, 31200);
  for (let i = 0; i < 3; i++) assert.ok(Math.abs(startFor('ruts', i).at - ruts[i].a) < 1);
  assert.equal(nextOccurrence('ruts', 0), 1);
  // the Sidewinder ride starts at its head: nothing before it is offered
  const head = trailPlaces(0, 31200).find((p) => p.type === 'sidewinder').head;
  assert.ok(startFor('landmark', 0, head).at >= head);
  assert.ok(startFor('landmark', 0, head).s >= head);
});

test('from each checkpoint the autopilot rides into the feature without a fall', () => {
  const kinds = KINDS.filter((k) => k.list).map((k) => [k.id, 0]).concat([['ruts', 1], ['ruts', 2]]);
  for (const [id, n] of kinds) {
    const st = startFor(id, n);
    const sim = new BoardSim([], st.s);
    sim.obstacles = false; // (a test of where it starts, not of bonking a rock on the way)
    const nt = {};
    let t = 0;
    for (; t < 40 && !sim.crashed; t += DT) {
      sim.step(DT, { thr: autopilotThrottle(sim, cruise(5)(sim)), steer: autopilotSteer(sim) });
      if (nearestTrail(sim.x, sim.z, nt).s > st.at + 2) break;
    }
    assert.equal(sim.crashed, false, `${id} ${n + 1}: ${sim.crashCause} at ${sim.z.toFixed(0)}`);
    assert.ok(nt.s > st.at, `${id} ${n + 1}: ${(st.at - nt.s).toFixed(0)} m short after ${t.toFixed(0)} s`);
  }
});

// a seeded [0, 1) source (mulberry32), so the draws below are the same every run
const seeded = (seed) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

test('Random (the owner: "Have an option for the section selection for random so I can start at a random spot"): a kind and one of its first few, from the pickers', () => {
  // in the stepper right after Start; reads "Random"; ?start=random and the carried form read back
  assert.equal(stepKind('start', 1), 'random');
  assert.equal(startLabel({ kind: 'random', n: 0 }), 'Random');
  assert.deepEqual(parseStart('random'), { kind: 'random', n: 0 });
  assert.deepEqual(parseStart('Random'), { kind: 'random', n: 0 });
  assert.equal(formatStart({ kind: 'random', n: 0, spot: { kind: 'ruts', n: 2 } }), 'random');
  assert.ok(!RANDOM_KINDS.includes('start') && !RANDOM_KINDS.includes('random'));
  assert.equal(RANDOM_KINDS.length, KINDS.length - 4); // (nor the mushroom field: below; nor the ring world, a test spot: ringworld.test)
  // a draw goes at most one occurrence past what has been searched (a far one's first lookup is slow): here every
  // kind's first RANDOM_N are found first, so the draws below can be any of them and repeat with the same seed
  for (const k of RANDOM_KINDS) startFor(k, RANDOM_N - 1);
  // each draw is exactly a checkpoint startFor gives (same s, same feature), of a listed kind, among the first RANDOM_N
  const rng = seeded(7);
  const seen = new Set();
  let last = null;
  for (let i = 0; i < 40; i++) {
    const d = randomStart(rng, 0, last);
    assert.ok(d, 'a draw');
    assert.ok(RANDOM_KINDS.includes(d.kind), d.kind);
    assert.ok(d.n >= 0 && d.n < RANDOM_N, `${d.kind} ${d.n}`);
    const st = startFor(d.kind, d.n);
    assert.equal(d.s, st.s);
    assert.equal(d.at, st.at);
    if (last) assert.ok(d.kind !== last.kind || d.n !== last.n, 'never the last spot again');
    seen.add(d.kind);
    last = d;
  }
  assert.ok(seen.size >= 10, `spread over the kinds: ${seen.size}`);
  // the same seed draws the same spots; a different one does not
  const a = [seeded(3), seeded(3), seeded(4)].map((r) => [0, 1, 2].map(() => randomStart(r)).map((d) => `${d.kind}:${d.n}`).join());
  assert.equal(a[0], a[1]);
  assert.notEqual(a[0], a[2]);
  // the rng's edge (just under 1) still lands on a real kind and occurrence
  const top = randomStart(() => 0.999999);
  assert.ok(top && RANDOM_KINDS.includes(top.kind));
  // the Sidewinder ride: nothing before its head is drawn
  const head = trailPlaces(0, 31200).find((p) => p.type === 'sidewinder').head;
  const r2 = seeded(11);
  for (let i = 0; i < 10; i++) assert.ok(randomStart(r2, head).s >= head);
});

test('Random never starts at a mushroom field (the owner: "you should never start there."), whatever kind it draws', () => {
  assert.ok(!RANDOM_KINDS.includes('trip'));
  assert.ok(KIND_IDS.includes('trip'), 'the stepper still offers it');
  // the fields, from the place records (tripplan.js trailTrips), not numbers written here
  const trips = trailTrips(0, 80000);
  assert.ok(trips.length >= 2, 'fields to keep away from');
  const near = (s, m) => trips.some((t) => s >= t.a0 - m && s <= t.e0 + m);
  // some other kind's checkpoint does land in or by a field: randomOk turns those down
  const caught = RANDOM_KINDS.flatMap((k) => [0, 1, 2, 3, 4].map((n) => startFor(k, n)).filter(Boolean)).filter((st) => near(st.s, GROUND_LEAD) || near(st.at, 0));
  for (const st of caught) assert.equal(randomOk(st), false);
  for (const seed of [1, 2, 5, 9, 21, 77]) {
    const rng = seeded(seed);
    let last = null;
    for (let i = 0; i < 60; i++) {
      const d = randomStart(rng, 0, last);
      assert.ok(d && d.kind !== 'trip');
      assert.ok(!near(d.s, GROUND_LEAD), `seed ${seed}: ${d.kind} ${d.n + 1} starts at ${d.s.toFixed(0)}, by a mushroom field`);
      assert.ok(!near(d.at, 0), `seed ${seed}: ${d.kind} ${d.n + 1}'s feature at ${d.at.toFixed(0)} is in a mushroom field`);
      last = d;
    }
  }
  // even an rng that always asks for the same kind and occurrence never gets one by a field
  for (const v of [0, 0.25, 0.5, 0.75, 0.999999]) {
    const d = randomStart(() => v);
    assert.ok(d && randomOk(d) && d.kind !== 'trip');
  }
});

test('the Start at list: every kind with a list, each with its first checkpoints, all startable', async () => {
  const { startList, LIST_MAX } = await import('../src/checkpoints.js');
  const list = startList(0);
  assert.ok(list.length >= 15, 'most kinds have some');
  for (const k of list) {
    assert.ok(k.count >= 1 && k.count <= LIST_MAX, k.id);
    assert.ok(startFor(k.id, k.count - 1, 0), `${k.id} last`);
  }
  assert.ok(list.some((k) => k.id === 'side') && list.some((k) => k.id === 'dest'), 'side and destination trails are on it');
  assert.ok(!list.some((k) => k.id === 'start' || k.id === 'random'));
});
