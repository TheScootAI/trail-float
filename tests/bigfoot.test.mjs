// Bigfoot (src/world/fauna.js "Bigfoot"; the owner: "Add bigfoot as an animal"): the rare one, a
// glimpse and not an encounter. Pure logic: no three.js, no browser. The rider is a point moving
// along the centre line of the trail with a friend a little ahead, as in tests/fauna.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { Fauna, RARE, SPECIES, BIGFOOT_BLOCK, BIGFOOT_SPAN, BIGFOOT_WAKE, BIGFOOT_GONE, START_CLEAR, blocked, bigfootBetween, bigfootBlock, faunaBetween } from '../src/world/fauna.js';
import { nearestTrail, trailDX, trailLength, trailX, treeDensity, waterAt, cabinDistance } from '../src/world/land.js';

const Z = 31200; // the z the docs measure features over (43.4 km of trail)
const nt = { s: 0, d: 0 };
const offTrail = (a) => Math.abs(nearestTrail(a.x, a.z, nt).d);
const all = bigfootBetween(0, Z, 1);
const BF = RARE.bigfoot;

function glide(s, v) {
  const r = { s, x: trailX(s), z: s, vx: 0, vz: 0, v };
  r.step = (dt) => {
    const dx = trailDX(r.s);
    const inv = 1 / Math.sqrt(1 + dx * dx);
    r.s += r.v * dt * inv;
    r.x = trailX(r.s);
    r.z = r.s;
    r.vx = r.v * dx * inv;
    r.vz = r.v * inv;
  };
  r.step(0);
  return r;
}

test('every other animal is where it was: Bigfoot is not in faunaBetween (skills features read it)', () => {
  // the whole spawn list for 31 km of z, hashed on main before Bigfoot came (373 animals)
  const list = faunaBetween(0, Z, 1);
  // (383 and its hash since the mushroom fields: a field's open meadow and the features left out of it change where the animals may be. Before: 373, da726a68cf5a7837)
  // (382 and f0fff73031706e42 since the mountain legs, 2026-12-10: their S-bends and swells move the animals on the seven mountains
  // (z 974 to 25937, all within 195 m of a crest) by centimetres to 19 m, and one of a group of deer at z 19624 has no room; every
  // animal off the mountains as it was. Before: 383, acc7eff4d1160daa)
  assert.equal(list.length, 382);
  // (acc7eff4d1160daa since hill 13 took the owner's numbers, 2026-12-10: its shorter face moves the meander's end, and the two
  // animals beside it at z 6836 and 6842 by 4 to 11 cm; every other one as it was. Before: 911c9a40c4d0983c)
  // (472da7288aeb59bc since the shore bends, 2026-12-12: four turkeys and a hawk by the first lake, a fox by the second and
  // three deer by the fourth follow the bent shore (2 to 19 m), and a bear's cell picks a spot at z 3749 instead of 28700;
  // still 382, every animal away from the great lakes as it was. Before: f0fff73031706e42)
  assert.equal(createHash('sha256').update(JSON.stringify(list)).digest('hex').slice(0, 16), '472da7288aeb59bc');
  assert.ok(!list.some((a) => a.species === 'bigfoot'));
  assert.ok(!('bigfoot' in SPECIES), 'kept out of SPECIES: the tests that meet every species there would want him on every ride');
});

test('rare: a handful in 43 km of trail, never two close together', () => {
  const km = trailLength(0, Z) / 1000;
  assert.ok(all.length >= 3 && all.length <= 10, `${all.length} in ${km.toFixed(1)} km`);
  assert.ok(km / all.length >= 4, `one every ${(km / all.length).toFixed(1)} km of trail`);
  for (let i = 1; i < all.length; i++) {
    const dz = all[i].z - all[i - 1].z;
    assert.ok(dz >= BIGFOOT_BLOCK * (1 - BIGFOOT_SPAN) - 61, `${dz.toFixed(0)} m of z apart`); // (60: how far a spot may slide)
    assert.ok(trailLength(all[i - 1].z, all[i].z) >= 1200, `${trailLength(all[i - 1].z, all[i].z).toFixed(0)} m of trail apart`);
  }
  assert.ok(all.some((a) => a.cross) && all.some((a) => !a.cross), 'some stride over the trail, some only watch from the trees');
  // a lower preset keeps a subset
  const low = bigfootBetween(0, Z, 0.6).map((a) => a.id);
  for (const id of low) assert.ok(all.some((a) => a.id === id));
});

test('he stands well off the trail, among trees, where nobody is put', () => {
  for (const a of all) {
    const where = `Bigfoot at ${a.x.toFixed(1)}, ${a.z.toFixed(1)}`;
    assert.ok(a.z >= START_CLEAR + 240, where);
    assert.ok(!blocked(a.x, a.z), where);
    assert.ok(offTrail(a) >= (a.cross ? BF.crossOff[0] : BF.minOff) * 0.9 - 1e-6, where + ': ' + offTrail(a).toFixed(1) + ' m off');
    assert.ok(offTrail(a) >= 9.5, where);
    assert.ok(treeDensity(a.x, a.z) >= 0.25, where + ': no cover');
  }
});

test('deterministic by seed', async () => {
  const again = await import('../src/world/fauna.js?bigfoot-again');
  for (let b = 0; b < 14; b++) assert.deepEqual(again.bigfootBlock(b), bigfootBlock(b));
});

/** Ride a stretch with a friend 7 m ahead; collect what Bigfoot did. */
function ride(from, to, speed, range = 135, onStep) {
  const f = new Fauna({ density: 1, range, trees: null });
  const rider = glide(from, speed(from));
  const friend = glide(from + 7, speed(from));
  const log = { woke: [], states: {}, crossed: new Set(), gone: 0, minGap: Infinity, minTreadGap: Infinity, seen: new Set(), f };
  const DT = 1 / 15;
  const prev = new Map();
  while (rider.s < to) {
    rider.v = friend.v = speed(rider.s);
    rider.step(DT);
    friend.step(DT);
    for (const a of f.active) prev.set(a, [a.x, a.z, a.state]);
    f.step(DT, [rider, friend]);
    for (const a of f.active) {
      if (a.species !== 'bigfoot') continue;
      if (!log.seen.has(a.id)) {
        log.seen.add(a.id);
        log.woke.push(Math.hypot(a.x - rider.x, a.z - rider.z));
      }
      log.states[a.state] = (log.states[a.state] || 0) + 1;
      if (a.state === 'cross') log.crossed.add(a.id);
      for (const v of [a.x, a.y, a.z, a.yaw, a.v, a.phase, a.look]) assert.ok(Number.isFinite(v), 'not a number');
      const where = `Bigfoot (${a.state}) at ${a.x.toFixed(1)}, ${a.z.toFixed(1)}, rider at s ${rider.s.toFixed(0)}`;
      const was = prev.get(a);
      const moved = was && (was[0] !== a.x || was[1] !== a.z);
      if (moved) assert.ok(waterAt(a.x, a.z) > 0.5 && cabinDistance(a.x, a.z) > 6, where + ': into water or a cabin');
      for (const r of [rider, friend]) {
        const gap = Math.hypot(a.x - r.x, a.z - r.z);
        log.minGap = Math.min(log.minGap, gap);
        if (offTrail(a) < 3) log.minTreadGap = Math.min(log.minTreadGap, gap);
      }
      if (moved && a.state !== 'cross' && was[2] !== 'cross' && offTrail(a) < BF.keep) {
        const before = Math.abs(nearestTrail(was[0], was[1], nt).d);
        assert.ok(offTrail(a) >= before - 1e-9, where + ': stepped toward the tread');
      }
      if (moved && a.state === 'flee' && was[2] === 'flee' && a.dr < 35) assert.ok((a.x - was[0]) * a.rx + (a.z - was[1]) * a.rz >= -1e-9, where + ': a step toward the rider');
      // he may only vanish far off; wildlife.js asks only when he is out of view
      if (a.away) assert.ok(a.dr > BF.safe);
      if (f.vanish(a)) {
        assert.ok(a.dr >= BIGFOOT_GONE);
        log.gone++;
      }
    }
    if (onStep) onStep(f, rider);
  }
  return log;
}

test('a long ride: woken out of sight, a look, off into the woods, gone; never near a rider, never on the tread near one', () => {
  const log = ride(100, 31000, (s) => 6 + 5 * (0.5 + 0.5 * Math.sin(s * 0.011)));
  assert.ok(log.seen.size >= all.length - 1, `met ${log.seen.size} of ${all.length}`);
  for (const d of log.woke) assert.ok(d >= BIGFOOT_WAKE, `woken ${d.toFixed(0)} m from the player`);
  for (const s of ['idle', 'alert', 'flee']) assert.ok(log.states[s] > 0, 'never in state ' + s);
  assert.ok(log.crossed.size >= 1, 'nobody ever strode over the trail');
  assert.ok(log.gone >= 1, 'he never left');
  // (one who meant to cross but had no time stands 11 to 15 m off; the rest 22 to 40)
  assert.ok(log.minGap > BF.keep + 1, `${log.minGap.toFixed(1)} m from a rider`);
  assert.ok(log.minTreadGap > 20, `on the tread ${log.minTreadGap.toFixed(1)} m from a rider`);
});

test('riding fast or slow: he only crosses with time to spare, else he just slips away', () => {
  for (const v of [15, 4]) {
    const log = ride(100, 31000, () => v);
    assert.ok(log.minGap > BF.keep + 1, `${log.minGap.toFixed(1)} m from a rider`);
    assert.ok(log.minTreadGap > 20, `on the tread ${log.minTreadGap.toFixed(1)} m from a rider`);
    assert.equal(log.gone, all.length, 'each one went, out of sight');
  }
});

test('once gone he does not come back, even riding back past his spot', () => {
  const a0 = all.find((a) => !a.cross);
  const s0 = nearestTrail(a0.x, a0.z, nt).s;
  const log = ride(s0 - 300, s0 + 260, () => 7);
  assert.ok(log.f.gone.has(a0.id), 'he went');
  const f = log.f;
  const back = glide(s0 + 10, 0);
  for (let i = 0; i < 30; i++) f.step(1 / 15, [back]);
  assert.ok(!f.active.some((a) => a.id === a0.id));
});

test('a ride that starts beside him never puts him down in view', () => {
  const a0 = all[0];
  const f = new Fauna({ density: 1, range: 135 });
  const r = glide(nearestTrail(a0.x, a0.z, nt).s, 0);
  f.step(1 / 15, [r]);
  assert.ok(!f.active.some((a) => a.species === 'bigfoot'));
});

test('put down by hand (the debug hook) he stays, posed as asked', () => {
  const f = new Fauna({ density: 0 });
  const at = all.find((b) => !b.cross);
  const a = f.place('bigfoot', at.x, at.z, { state: 'flee' });
  const r = glide(nearestTrail(at.x, at.z, nt).s - 10, 0);
  for (let i = 0; i < 60; i++) f.step(1 / 15, [r]);
  assert.equal(a.state, 'flee');
  assert.ok(a.v > 0.5);
  assert.ok(!f.vanish(a));
  assert.ok(f.active.includes(a));
});
