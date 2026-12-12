// Wildlife (src/world/fauna.js): where animals are put, and what they do about a rider.
// Pure logic: no three.js, no browser. The "rider" here is a point moving along the centre
// line of the trail, which is the case that matters (nobody may be in its way).
import test from 'node:test';
import assert from 'node:assert/strict';
import { Fauna, SPECIES, SPAWN_CELL, START_CLEAR, blocked, faunaBetween, faunaCell, habitat } from '../src/world/fauna.js';
import { cabinDistance, groundHeight, nearestTrail, placeAt, PLACE_PERIOD, trailDX, trailLength, trailX, treeDensity, waterAt } from '../src/world/land.js';

const KM30 = 25500; // world z that holds a little over 30 km of trail (the mountains fold a lot of trail into little z)
const nt = { s: 0, d: 0 };
const offTrail = (a) => Math.abs(nearestTrail(a.x, a.z, nt).d);
const all = faunaBetween(0, KM30, 1);
const km = trailLength(0, KM30) / 1000;
const count = (list, species) => list.filter((a) => a.species === species).length;
const encounters = (list) => new Set(list.map((a) => Math.floor(a.id / 16) + ':' + a.herd)).size;

/** A rider gliding along the centre line at `v` m/s from trail parameter s. */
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
/** Bring a (standing) rider up the trail until they are `dist` metres from the animal. */
function comeWithin(rider, a, dist) {
  rider.v = 0;
  const end = nearestTrail(a.x, a.z, nt).s;
  for (rider.s = end - 90; rider.s < end; rider.s += 0.25) {
    rider.step(0);
    if (Math.hypot(a.x - rider.x, a.z - rider.z) <= dist) return;
  }
  assert.fail(`the trail does not pass within ${dist} m of the animal`);
}
/** A spot beside the trail at parameter s, `off` metres out, that is plain open ground. */
function beside(s, off) {
  const dx = trailDX(s);
  const inv = 1 / Math.sqrt(1 + dx * dx);
  return { x: trailX(s) + inv * off, z: s - dx * inv * off };
}

test('there is over 30 km of trail in the stretch these tests scan', () => {
  assert.ok(km > 30, `${km.toFixed(1)} km`);
});

test('spawns are a pure function of the world', async () => {
  const again = await import('../src/world/fauna.js?again'); // a second copy of the module: nothing cached
  for (const k of [4, 13, 29, 77, 260, 431]) {
    assert.deepEqual(again.faunaCell(k), faunaCell(k));
  }
  assert.deepEqual(again.faunaBetween(3000, 6000, 0.6).map((a) => a.id), faunaBetween(3000, 6000, 0.6).map((a) => a.id));
});

test('a lower preset keeps a subset of the animals', () => {
  const low = new Set(faunaBetween(0, KM30, 0.6).map((a) => a.id));
  const high = new Set(all.map((a) => a.id));
  assert.ok(low.size < high.size && low.size > high.size * 0.4);
  for (const id of low) assert.ok(high.has(id));
});

test('nobody is put in water, by a cabin, at a lookout, on the tread or among the tutorial signs', () => {
  assert.ok(all.length > 200);
  assert.equal(faunaBetween(-200, START_CLEAR, 1).length, 0, 'the first stretch belongs to the tutorial signs');
  assert.ok(START_CLEAR >= 130);
  for (const a of all) {
    const where = `${a.species} at ${a.x.toFixed(1)}, ${a.z.toFixed(1)}`;
    assert.ok(a.z >= START_CLEAR, where);
    if (a.species === 'hawk') continue; // it is in the air
    assert.ok(!blocked(a.x, a.z), where);
    assert.ok(waterAt(a.x, a.z) >= 3, where + ' is in or by water');
    assert.ok(cabinDistance(a.x, a.z) >= 14, where + ' is in a cabin yard');
    const p = placeAt(Math.round(a.z / PLACE_PERIOD));
    if (p && p.type === 'mountain') assert.ok(Math.hypot(a.x - p.lx, a.z - p.lz) >= 16, where + ' is on a lookout');
    // clear of the riding line: every leg of the trail, not only the one at the same z
    assert.ok(offTrail(a) >= SPECIES[a.species].minOff * 0.9 - 1e-6, where + ' is ' + offTrail(a).toFixed(2) + ' m from the centre line');
    assert.ok(offTrail(a) >= 1.5, where);
    assert.ok(Number.isFinite(groundHeight(a.x, a.z)));
  }
});

test('who lives where: deer in the open and at the edges, squirrels among trees, bears well back', () => {
  const by = {};
  for (const a of all) {
    if (a.species === 'hawk') continue; // (they are over the open country by rule: checked below)
    const h = habitat(nearestTrail(a.x, a.z, nt).s);
    (by[h] ||= []).push(a);
  }
  // (counted by encounter: a herd of three is one sighting)
  const share = (h, species) => encounters((by[h] || []).filter((a) => a.species === species)) / encounters(by[h] || []);
  assert.ok(share('meadow', 'deer') > share('forest', 'deer') + 0.15, `deer: meadow ${share('meadow', 'deer').toFixed(2)}, forest ${share('forest', 'deer').toFixed(2)}`);
  assert.ok(share('forest', 'squirrel') > 0.25);
  assert.equal(count(by.meadow || [], 'squirrel'), 0, 'no squirrels out in a meadow');
  for (const a of all) {
    if (a.species === 'squirrel') assert.ok(treeDensity(a.x, a.z) >= 0.3);
    if (a.species === 'bear') assert.ok(offTrail(a) >= 13.5, 'a bear ' + offTrail(a).toFixed(1) + ' m from the trail');
    if (a.species === 'hawk') assert.ok(['meadow', 'open', 'mountain'].includes(habitat(a.cz)));
  }
  // every species turns up
  for (const s of Object.keys(SPECIES)) assert.ok(count(all, s) > 0, s);
  // the odd buck among the does
  const deer = all.filter((a) => a.species === 'deer');
  const bucks = deer.filter((a) => a.buck).length;
  assert.ok(bucks > 0 && bucks < deer.length * 0.35, `${bucks} bucks of ${deer.length} deer`);
});

test('an occasional delight: a sighting every 100 to 320 m of trail, a bear every few km', () => {
  for (const density of [1, 0.6]) {
    const list = faunaBetween(0, KM30, density);
    const per = (km * 1000) / encounters(list);
    assert.ok(per > 100 && per < 320, `density ${density}: a sighting every ${per.toFixed(0)} m`);
  }
  const bears = count(all, 'bear');
  // (0.65: a bear looks for the most open ground, and the long views, vistaplan.js, opened some: 19 bears became 21, two on the second one's open land)
  // (0.7 since the shore bends, 2026-12-12: the first great lake's way out is more open ground by the water, and a cell's bear
  // that stood at z 28700 now stands there, at 3749: 22 became 23 in these 34 km; the same 24 in 31 km of z either way)
  assert.ok(bears >= 5 && bears / km < 0.7, `${bears} bears in ${km.toFixed(1)} km`);
  assert.ok(bears < count(all, 'deer') / 3.8, 'bears are rare beside deer'); // (/ 4 until that bear: 23 beside 89 deer)
  // never a crowd: a cell holds a handful at most
  for (let k = 0; k * SPAWN_CELL < KM30; k++) assert.ok(faunaCell(k).length <= 7);
});

test('a deer grazes, looks up, bolts when the rider is close, and settles somewhere new', () => {
  const f = new Fauna({ density: 0 });
  const at = beside(300, 6);
  const deer = f.place('deer', at.x, at.z, { yaw: 0 });
  const rider = glide(240, 0);
  for (let i = 0; i < 100; i++) f.step(0.05, [rider]);
  assert.equal(deer.state, 'idle', 'nobody near: it keeps to itself');
  assert.ok(['graze', 'look', 'walk'].includes(deer.sub));
  // the rider rolls up to 22 m: head up, watching
  comeWithin(rider, deer, 24);
  for (let i = 0; i < 20; i++) f.step(0.05, [rider]);
  assert.equal(deer.state, 'alert');
  assert.ok(deer.head < 0.3, 'head up');
  // ... and to 10 m: gone, with a snort
  comeWithin(rider, deer, 9);
  const heard = [];
  let fled = false;
  const from = { x: deer.x, z: deer.z };
  for (let i = 0; i < 400; i++) {
    f.step(0.05, [rider]);
    heard.push(...f.events.map((e) => e.type));
    if (deer.state === 'flee') fled = true;
  }
  assert.ok(fled, 'it bolted');
  assert.deepEqual(heard, ['snort']);
  assert.equal(deer.state, 'idle', 'and settled again');
  const ran = Math.hypot(deer.x - from.x, deer.z - from.z);
  assert.ok(ran > 15, `ran ${ran.toFixed(1)} m`);
  assert.ok(Math.hypot(deer.x - rider.x, deer.z - rider.z) > 30);
  assert.ok(offTrail(deer) > offTrail(from), 'away from the trail');
  assert.ok(Math.hypot(deer.homeX - deer.x, deer.homeZ - deer.z) < 12, 'home is where it stopped');
});

test('a group goes together', () => {
  const f = new Fauna({ density: 1 });
  // a cell with a herd of deer in it
  let cell = -1;
  for (let k = 4; k < 600 && cell < 0; k++) if (faunaCell(k).filter((a) => a.species === 'deer').length >= 2) cell = k;
  assert.ok(cell > 0);
  const lead = faunaCell(cell).find((a) => a.species === 'deer');
  const rider = glide(nearestTrail(lead.x, lead.z, nt).s - 60, 7);
  let together = 0;
  for (let i = 0; i < 400; i++) {
    rider.step(0.05);
    f.step(0.05, [rider]);
    together = Math.max(together, f.active.filter((a) => a.species === 'deer' && a.state === 'flee' && Math.floor(a.id / 16) === cell).length);
  }
  assert.ok(together >= 2, `${together} of the group fled at once`);
});

test('a bear stands up for a look, then ambles off: never toward the rider, never fast', () => {
  const f = new Fauna({ density: 0 });
  const at = beside(300, 22);
  const bear = f.place('bear', at.x, at.z, { yaw: 1 });
  const rider = glide(240, 3);
  let reared = 0;
  let maxV = 0;
  let heard = 0;
  let nearest = Infinity;
  for (let i = 0; i < 1200; i++) {
    if (rider.s < 300) rider.step(0.05);
    else rider.v = 0;
    const before = Math.hypot(bear.x - rider.x, bear.z - rider.z);
    const px = bear.x;
    const pz = bear.z;
    f.step(0.05, [rider]);
    heard += f.events.filter((e) => e.type === 'huff').length;
    reared = Math.max(reared, bear.up);
    maxV = Math.max(maxV, bear.v);
    nearest = Math.min(nearest, before);
    if (bear.state === 'flee') assert.ok((bear.x - px) * bear.rx + (bear.z - pz) * bear.rz >= -1e-9, 'a step toward the rider');
  }
  assert.ok(reared > 0.9, 'it reared up');
  assert.equal(heard, 1);
  assert.ok(maxV < 3, `it ambled (${maxV.toFixed(1)} m/s)`);
  assert.ok(nearest > 18, 'it kept its distance');
  assert.ok(Math.hypot(bear.x - rider.x, bear.z - rider.z) > 40, 'and left');
});

test('a squirrel runs to its tree, climbs round it, scolds, and comes down when it is quiet', () => {
  const at = beside(300, 3);
  const tree = beside(303, 7);
  const trunk = { x: tree.x, z: tree.z, r: 0.2 };
  const trees = {
    collide: () => null,
    nearestTrunk: (x, z, reach, out) => (Math.hypot(trunk.x - x, trunk.z - z) < reach ? Object.assign(out, trunk) : null),
  };
  const f = new Fauna({ density: 0, trees });
  const sq = f.place('squirrel', at.x, at.z, { yaw: 0 });
  const rider = glide(270, 5);
  const seen = new Set();
  const heard = [];
  let top = 0;
  let turned = 0;
  let lastAng = null;
  for (let i = 0; i < 1600; i++) {
    rider.step(0.05);
    f.step(0.05, [rider]);
    seen.add(sq.state);
    heard.push(...f.events.map((e) => e.type));
    top = Math.max(top, sq.lift);
    if (sq.mode === 'trunk') {
      if (lastAng !== null) turned += Math.abs(sq.ang - lastAng);
      lastAng = sq.ang;
      assert.ok(Math.abs(Math.hypot(sq.x - trunk.x, sq.z - trunk.z) - trunk.r) < 0.12, 'on the bark');
    }
  }
  for (const s of ['flee', 'climb', 'perch', 'descend', 'idle']) assert.ok(seen.has(s), 'never ' + s);
  assert.ok(top > 2.5, `climbed ${top.toFixed(1)} m`);
  assert.ok(turned > 2, 'went round the trunk');
  assert.ok(heard.includes('chatter'));
  assert.equal(sq.mode, 'ground');
  assert.equal(sq.lift, 0);
});

test('a rabbit only crosses ahead of a rider who is still well away, and is gone before they arrive', () => {
  let crossed = 0;
  let stayed = 0;
  for (let n = 0; n < 60; n++) {
    const f = new Fauna({ density: 0 });
    const s0 = 300 + n * 37;
    const at = beside(s0, n % 2 ? 2.6 : -2.6);
    if (blocked(at.x, at.z)) continue;
    const rabbit = f.place('rabbit', at.x, at.z, { yaw: n, seed: 100 + n * 7919 });
    const rider = glide(s0 - 45, 4 + (n % 5) * 1.8);
    let did = false;
    for (let i = 0; i < 400; i++) {
      rider.step(0.05);
      f.step(0.05, [rider]);
      if (rabbit.state === 'cross') did = true;
      const gap = Math.hypot(rabbit.x - rider.x, rabbit.z - rider.z);
      if (offTrail(rabbit) < 1.2) assert.ok(gap > 5, `a rabbit on the tread ${gap.toFixed(1)} m in front of the rider (run ${n})`);
      assert.ok(gap > 1.5, `a rabbit ${gap.toFixed(2)} m from the rider (run ${n})`);
    }
    if (did) {
      crossed++;
      assert.ok(Math.sign(nearestTrail(rabbit.x, rabbit.z, nt).d) !== Math.sign(n % 2 ? 2.6 : -2.6), 'it ended up on the other side');
    } else stayed++;
  }
  assert.ok(crossed >= 8, `${crossed} crossed`);
  assert.ok(stayed >= 4, `${stayed} stayed on their own side`);
});

test('standing on a slope an animal leans with it, a little', () => {
  // a mountain's face is the steepest ground there is
  const m = placeAt(2);
  assert.equal(m.type, 'mountain');
  const f = new Fauna({ density: 0 });
  let leaned = 0;
  for (let i = 0; i < 40; i++) {
    const at = beside(m.s0 - 150 + i * 6, i % 2 ? 9 : -9);
    const deer = f.place('deer', at.x, at.z, { yaw: i });
    f.step(0.05, [glide(m.s0 - 400, 0)]);
    assert.equal(deer.y, groundHeight(deer.x, deer.z), 'feet on the ground');
    assert.ok(Math.abs(deer.pitch) <= 0.5 && Math.abs(deer.roll) <= 0.4);
    if (Math.abs(deer.pitch) + Math.abs(deer.roll) > 0.05) leaned++;
  }
  assert.ok(leaned > 10, `${leaned} of 40 leaned`);
});

test('time stands still while paused', () => {
  const f = new Fauna({ density: 1 });
  const rider = glide(480, 6);
  for (let i = 0; i < 40; i++) {
    rider.step(0.05);
    f.step(0.05, [rider]);
  }
  const before = JSON.stringify(f.active.map((a) => [a.x, a.z, a.yaw, a.phase, a.state, a.t]));
  for (let i = 0; i < 10; i++) f.step(0, [rider]);
  assert.equal(JSON.stringify(f.active.map((a) => [a.x, a.z, a.yaw, a.phase, a.state, a.t])), before);
  assert.equal(f.events.length, 0);
});

test('a long ride: nobody in the way, nobody in the water, no step toward the rider, no NaN', () => {
  const trunks = { collide: () => null, nearestTrunk: (x, z, reach, out) => Object.assign(out, { x: x + 2.5 * Math.sign(nearestTrail(x, z, nt).d || 1), z: z + 1, r: 0.18 }) };
  const f = new Fauna({ density: 1, range: 110, trees: trunks });
  const rider = glide(100, 8);
  const friend = glide(107, 8); // someone riding along, a little ahead
  const states = {};
  const heard = {};
  const met = new Set();
  const prev = new Map();
  let steps = 0;
  const DT = 1 / 15;
  while (rider.s < 12500) {
    // the pace changes: slow through the mountains' switchbacks, quick on the flat
    rider.v = friend.v = 5 + 5 * (0.5 + 0.5 * Math.sin(rider.s * 0.013));
    rider.step(DT);
    friend.step(DT);
    for (const a of f.active) prev.set(a, [a.x, a.z, a.state]);
    f.step(DT, [rider, friend]);
    steps++;
    for (const e of f.events) heard[e.type] = (heard[e.type] || 0) + 1;
    for (const a of f.active) {
      met.add(a.species);
      states[a.state] = (states[a.state] || 0) + 1;
      for (const v of [a.x, a.y, a.z, a.yaw, a.pitch, a.roll, a.v, a.phase, a.lift, a.head, a.look, a.up]) assert.ok(Number.isFinite(v), `${a.species} ${a.state}: not a number`);
      if (a.mode === 'air') continue;
      const where = `${a.species} (${a.state}) at ${a.x.toFixed(1)}, ${a.z.toFixed(1)}, rider at s ${rider.s.toFixed(0)}`;
      const was = prev.get(a);
      const moved = was && (was[0] !== a.x || was[1] !== a.z);
      if (moved) assert.ok(waterAt(a.x, a.z) > 0.5, where + ': walked into water');
      if (moved) assert.ok(cabinDistance(a.x, a.z) > 6, where + ': walked into a cabin');
      for (const r of [rider, friend]) {
        const gap = Math.hypot(a.x - r.x, a.z - r.z);
        assert.ok(gap > 1.5, where + `: ${gap.toFixed(2)} m from a rider`);
        // (the player has the wider berth; a rabbit may nip over a little closer to a friend out in front)
        if (offTrail(a) < 1.2) assert.ok(gap > (r === rider ? 5 : 2.5), where + `: on the tread ${gap.toFixed(1)} m from a rider`);
      }
      // fleeing never brings it nearer whoever frightened it
      if (moved && a.state === 'flee' && was[2] === 'flee' && a.mode === 'ground' && a.dr < 35) {
        assert.ok((a.x - was[0]) * a.rx + (a.z - was[1]) * a.rz >= -1e-9, where + ': a step toward the rider');
      }
    }
  }
  assert.ok(steps > 10000);
  for (const s of Object.keys(SPECIES)) assert.ok(met.has(s), 'never met a ' + s);
  for (const s of ['idle', 'alert', 'flee', 'settle', 'cross', 'climb', 'perch', 'soar']) assert.ok(states[s] > 0, 'nobody was ever in state ' + s);
  for (const e of ['snort', 'chatter', 'huff', 'cry', 'gobble']) assert.ok(heard[e] > 0, 'never heard a ' + e);
});

// The speed scale (physics.js SPEED_SCALE; docs/features/speed.md "Who keeps the wall clock"). The owner: "Hikers,
// animails, bikers, should not be faster." main.js steps the animals on the wall clock and tells them how fast the riders
// really cover the ground (the board's speed times the scale): up to 30 mph shown is 37 over the ground at 1.25.
test('riders covering the ground at 1.25 times the old speeds: an animal moves at its own pace, and is never in the way', () => {
  // a deer bolting from a rider at 20 mph, and from one at 20 x 1.25: the same run, metre for metre a second
  const bolt = (v) => {
    const f = new Fauna({ density: 0 });
    const at = beside(300, 6);
    const deer = f.place('deer', at.x, at.z, { yaw: 0 });
    const rider = glide(200, v);
    let top = 0, fledAt = null;
    for (let i = 0; i < 3000 && rider.s < 420; i++) {
      rider.step(1 / 60);
      f.step(1 / 60, [rider]);
      if (deer.fleeing && fledAt === null) fledAt = Math.hypot(deer.x - rider.x, deer.z - rider.z);
      top = Math.max(top, deer.v);
      assert.ok(Math.hypot(deer.x - rider.x, deer.z - rider.z) > 5, 'never within 5 m');
    }
    return { top, fledAt };
  };
  const a = bolt(20 / 2.23694), b = bolt((20 * 1.25) / 2.23694);
  assert.ok(a.fledAt !== null && b.fledAt !== null);
  assert.ok(Math.abs(a.top - b.top) < 0.05 && a.top <= SPECIES.deer.run + 0.01, `a deer's top speed: ${a.top.toFixed(2)} and ${b.top.toFixed(2)} m/s`);
  assert.ok(b.fledAt >= a.fledAt - 0.5, `it bolts no later for a faster rider: ${a.fledAt.toFixed(1)} m and ${b.fledAt.toFixed(1)} m`);
  // a long ride at 12 to 16.5 m/s over the ground (a shown 21 to 30 mph at 1.25): nobody on the tread near a rider
  const trunks = { collide: () => null, nearestTrunk: (x, z, reach, out) => Object.assign(out, { x: x + 2.5 * Math.sign(nearestTrail(x, z, nt).d || 1), z: z + 1, r: 0.18 }) };
  const f = new Fauna({ density: 1, range: 110, trees: trunks });
  const rider = glide(100, 14);
  const friend = glide(107, 14);
  let fled = 0;
  while (rider.s < 12500) {
    rider.v = friend.v = 12 + 4.5 * (0.5 + 0.5 * Math.sin(rider.s * 0.013));
    rider.step(1 / 30);
    friend.step(1 / 30);
    f.step(1 / 30, [rider, friend]);
    for (const a of f.active) {
      if (a.mode === 'air') continue;
      if (a.fleeing) fled++;
      for (const r of [rider, friend]) {
        const gap = Math.hypot(a.x - r.x, a.z - r.z);
        assert.ok(gap > 1.5, `${a.species} (${a.state}) ${gap.toFixed(2)} m from a rider at s ${rider.s.toFixed(0)}`);
        if (offTrail(a) < 1.2) assert.ok(gap > (r === rider ? 5 : 2.5), `${a.species} (${a.state}) on the tread ${gap.toFixed(1)} m from a rider at s ${rider.s.toFixed(0)}`);
      }
    }
  }
  assert.ok(fled > 100, 'nobody ran from the riders: the test measures nothing'); // (a rabbit only crosses with time to spare: at these speeds it seldom does)
});
