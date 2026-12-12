// Straights (land.js "Straights", tools/straights.mjs): the owner, "there are a few long stretches that are
// straight and kinda boring", then "I like 1 and 2.  Add some of those humps we have here and there, a couple of
// rocks and roots as well.  and then bend a few". The long straights are the great lakes' rides; their level shore
// now swells, has the trail's own rollers and a few rocks and roots. docs/features/straights.md.
import test from 'node:test';
import assert from 'node:assert/strict';
import { BoardSim, STEP_MAX } from '../src/rider/physics.js';
import { baseTrailHeight, baseTrailLength, baseTrailObstacles, groundHeight, trailGreatLakes, trailBerms, trailShoreRollers, trailSigns, trailLength, waterAt, trailX, placeAt, PLACE_PERIOD } from '../src/world/land.js';
import { trailTrips } from '../src/world/tripplan.js';
import { findStraights } from '../tools/straights.mjs';
import { autopilotSteer, autopilotThrottle, cruise, DT, MPH } from './helpers.mjs';

const LAKES = trailGreatLakes(0, 80000);
const TRIPS = trailTrips(0, 80000);
const inTrip = (s, pad = 0) => TRIPS.some((t) => s > t.a0 - pad && s < t.e0 + pad);

test('the long straights left are the long bridge and the grand hill: no lake, no ordinary trail', () => {
  // before the shore bends there were 7: the five great lakes' rides (529 to 801 m of trail) as well
  const list = findStraights(0, 31200);
  assert.equal(list.length, 2, list.map((s) => s.a).join(', '));
  const kinds = list.map((st) => placeAt(Math.round((st.a + st.b) / 2 / PLACE_PERIOD))?.type);
  assert.ok(!kinds.includes('greatlake'), kinds.join(', '));
  for (const st of list) assert.ok(st.length >= 300 && st.radius >= 30);
});

test('every great lake\'s ride is bent: no near-straight stretch over 250 m of trail, four bends and more on its shore', () => {
  // (near-straight: no bend tighter than 30 m, tools/straights.mjs's measure; the runs that reach into the lake's zone)
  let worst = 0;
  for (const l of LAKES) {
    const runs = findStraights(l.s0 - 420, l.s0 + 420, 30, 1).filter((r) => r.b > l.s0 - 250 && r.a < l.s0 + 250);
    const longest = Math.max(...runs.map((r) => r.length));
    worst = Math.max(worst, longest);
    assert.ok(longest < 250, `lake at ${l.s0}: ${longest.toFixed(0)} m of trail with no bend under 30 m`);
    // the leg's S and the bend back, either side: each at least one stretch under 30 m between the runs
    const bends = runs.filter((r) => r.a > l.s0 - 170 && r.a < l.s0 + 170).length;
    assert.ok(bends >= 4, `lake at ${l.s0}: ${bends} bends on its shore`);
  }
  assert.ok(worst > 200, `the longest is ${worst.toFixed(0)} m (the middle, round the apex, is meant to stay long: the beach)`);
});

// the riding surface itself (groundHeight on the centre line: what the wheel rides, after the cabin's pad, the bank and the beach)
const tread = (s) => groundHeight(trailX(s), s);

test('every lake shore swells and has rollers: the surface only rises from the level, 0.75 m over the water', () => {
  for (const l of LAKES) {
    let lo = Infinity;
    let hi = -Infinity;
    for (let s = l.s0 - 120; s <= l.s0 + 120; s += 0.5) {
      const h = tread(s);
      lo = Math.min(lo, h);
      hi = Math.max(hi, h);
    }
    assert.ok(Math.abs(lo - l.water - 0.75) < 0.05, `lake at ${l.s0}: the surface's lowest is ${(lo - l.water).toFixed(2)} m over the water`);
    assert.ok(hi - lo > 0.4 && hi - lo < 1.16, `lake at ${l.s0}: the shore rises ${(hi - lo).toFixed(2)} m`);
    // the profile and the surface agree on the shore (nothing else levels the tread there: the dock, the cabin and the beach are kept clear)
    for (let s = l.s0 - 160; s <= l.s0 + 160; s += 0.5) assert.ok(Math.abs(tread(s) - (baseTrailHeight(s) - 0.05)) < 0.03, `lake at ${l.s0}: surface off the profile at ${(s - l.s0).toFixed(0)}`);
  }
});

test('the rollers are the trail\'s own: three in a set, 25.5 m of trail, one or two sets a shore', () => {
  for (const l of LAKES) {
    const sets = trailShoreRollers(l.s0 - 200, l.s0 + 200);
    const trip = TRIPS.some((t) => t.e0 > l.s0 - 200 && t.e0 < l.s0);
    assert.equal(sets.length, trip ? 1 : 2, `lake at ${l.s0}: ${sets.length} roller sets`);
    for (const r of sets) {
      assert.ok(Math.abs(baseTrailLength(r.s, r.e) - 25.5) < 1.2, `lake at ${l.s0}: a set ${baseTrailLength(r.s, r.e).toFixed(1)} m of trail`);
      assert.ok(Math.abs(r.s - l.s0) > 48 && Math.abs(r.e - l.s0) < 130 && Math.abs((r.s + r.e) / 2 - l.cabin.s0) > 15, `lake at ${l.s0}: a set at ${(r.s - l.s0).toFixed(0)}`);
    }
  }
});

test('the riding surface never steps along a lake shore', () => {
  for (const l of LAKES.slice(0, 5)) {
    let worst = 0;
    for (let s = l.s0 - 160; s < l.s0 + 160; s += 0.25) worst = Math.max(worst, Math.abs(tread(s + 0.25) - tread(s)));
    assert.ok(worst < 0.1, `lake at ${l.s0}: ${worst.toFixed(3)} m in 0.25 m`);
  }
});

test('a couple of rocks and roots on every shore: off the beach, the dock, a trip and each other', () => {
  for (const l of LAKES) {
    const obs = baseTrailObstacles(l.s0 - 135, l.s0 + 135);
    assert.ok(obs.length >= 2 && obs.length <= 6, `lake at ${l.s0}: ${obs.length} on the shore`);
    assert.ok(obs.some((o) => o.type === 'root') && obs.some((o) => o.type === 'rock'), `lake at ${l.s0}: ${obs.map((o) => o.type).join(', ')}`);
    for (const o of obs) {
      assert.ok(Math.abs(o.s - l.s0) > 30, `lake at ${l.s0}: one on the beach at ${(o.s - l.s0).toFixed(0)}`);
      assert.ok(Math.abs(o.s - l.cabin.s0) > 10, `lake at ${l.s0}: one by the cabin`);
      for (const r of trailShoreRollers(l.s0 - 200, l.s0 + 200)) assert.ok(o.s < r.s - 1 || o.s > r.e + 1, `lake at ${l.s0}: one on a roller`);
      assert.ok(Math.abs(o.s - l.dock.s) > 10, `lake at ${l.s0}: one at the dock's foot`);
      assert.ok(!inTrip(o.s, 10), `lake at ${l.s0}: one in a mushroom trip at ${o.s.toFixed(0)}`);
      assert.ok(waterAt(o.x, o.z) > 5, `lake at ${l.s0}: one by the water`);
    }
  }
});

test('nothing of the straights reaches into a mushroom trip, and no lake has a berm or a sign by its shore', () => {
  for (const l of LAKES) {
    for (let s = l.s0 - 250; s < l.s0 + 250; s += 1) {
      if (!inTrip(s, 1)) continue;
      // a trip ends 114 m before the lake after it: its tread there is the plain lake approach (no lift from the straights)
      assert.ok(s < l.s0 - 100, `lake at ${l.s0}: trip at ${(s - l.s0).toFixed(0)}`);
    }
    assert.equal(trailSigns(l.s0 - 150, l.s0 + 150).length, 0, `lake at ${l.s0}: a sign`);
    assert.equal(trailBerms(l.s0 - 150, l.s0 + 150).length, 0, `lake at ${l.s0}: a berm`);
  }
  assert.ok(TRIPS.length >= 3);
});

test('the autopilot rides every shore at 17 mph with the rocks and roots on: no fall, no speed wobble', () => {
  for (const l of LAKES.slice(0, 5)) {
    const sim = new BoardSim([], l.s0 - 175);
    const thr = cruise(17 / MPH);
    let wob = 0;
    let t = 0;
    for (; t < 90 && sim.z < l.s0 + 165; t += DT) {
      sim.step(DT, { thr: autopilotThrottle(sim, thr(sim)), steer: autopilotSteer(sim) });
      assert.equal(sim.crashed, false, `lake at ${l.s0}: ${sim.crashCause} at ${(sim.z - l.s0).toFixed(0)}`);
      wob = Math.max(wob, sim.swA);
    }
    assert.ok(sim.z >= l.s0 + 165, `lake at ${l.s0}: got to ${(sim.z - l.s0).toFixed(0)}`);
    assert.equal(wob, 0, `lake at ${l.s0}: a speed wobble`);
    assert.ok(Math.abs(sim.x - trailX(sim.z)) < 1.5);
  }
  assert.ok(trailLength(0, 31200) > 43000);
});
