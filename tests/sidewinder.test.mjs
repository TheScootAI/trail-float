// Sidewinder (src/world/land.js, src/world/sidewinder.js): the Sierra Sidewinder Trail near South
// Lake Tahoe, rebuilt from its GPX track as a place on the endless trail: a zone of switchbacks
// that only goes down. This file is about the place as the endless trail has it (slots 8 and 9);
// tests/sidewinder-course.test.mjs is the ride that starts with one.
// What is held to the GPX is read here from the raw track (tools/data/sidewinder.json), not from
// the table land.js is built with.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { A_LAT_TRAIL, BoardSim } from '../src/rider/physics.js';
import { redwoodThrottle } from '../src/controls.js';
import { Buddy } from '../src/rider/buddy.js';
import * as L from '../src/world/land.js';
import { SW_GRADE_MAX } from '../src/world/sidewinder.js';
import { autopilotSteer, autopilotThrottle, cruise, DT, offLine } from './helpers.mjs';

const { bermStrength, trailBerms, biome, granite, groundHeight, nearestTrail, placeAt, signCollide, surfaceHeight, trailAhead, trailCurvature, trailDX, trailHeight, trailLandmarks, trailLength, trailObstacles, trailPlaces, trailSigns, trailSteepDrops, trailheadSigns, trailX, treeDensity, PLACE_PERIOD, TRAIL_HALF_WIDTH } = L;

// the real track: metres along it and elevation, from the 79 GPX points
const GPX = JSON.parse(fs.readFileSync(new URL('../tools/data/sidewinder.json', import.meta.url))).points;
const along = [0];
for (let i = 1; i < GPX.length; i++) along.push(along[i - 1] + Math.hypot(GPX[i][0] - GPX[i - 1][0], GPX[i][1] - GPX[i - 1][1]));
const REAL_LENGTH = along[along.length - 1];
const REAL_DROP = GPX[0][2] - GPX[GPX.length - 1][2];
const realElev = (d) => {
  let i = 1;
  while (i < along.length - 1 && along[i] < d) i++;
  return GPX[i - 1][2] + (GPX[i][2] - GPX[i - 1][2]) * Math.min(1, Math.max(0, (d - along[i - 1]) / (along[i] - along[i - 1])));
};

const ALL = trailPlaces(0, 31200).filter((p) => p.type === 'sidewinder');
const sw = ALL[0];
/** Trail parameter `metres` of trail below the top of the descent. */
const down = (p, metres) => {
  let s = p.top;
  for (let left = metres; left > 0; left -= 10) s = trailAhead(s, Math.min(10, left));
  return s;
};

test('a Sidewinder is a place two slots long: the first 4 km in, the next 12.5 km on', () => {
  assert.deepEqual(ALL.map((p) => p.k), [8, 32, 56]);
  assert.equal(sw.s0, 8.5 * PLACE_PERIOD);
  assert.equal(placeAt(8), sw);
  assert.equal(placeAt(9), sw, 'one record for both slots');
  assert.equal(trailPlaces(sw.s0 - 600, sw.s0 + 600).filter((p) => p.type === 'sidewinder').length, 1, 'listed once');
  for (const p of ALL) {
    for (const f of ['s0', 'half', 'head', 'top', 'bottom', 'level', 'drop', 'length', 'fall', 'xc']) assert.ok(Number.isFinite(p[f]), `Sidewinder at ${p.s0}: ${f}`);
    assert.ok(p.side === 1 || p.side === -1);
    assert.ok(p.s0 - p.half > (p.k - 0.5) * PLACE_PERIOD && p.s0 + p.half < (p.k + 1.5) * PLACE_PERIOD, 'inside its two slots');
    assert.ok(p.head > p.s0 - p.half && p.head < p.top && p.top < p.bottom && p.bottom < p.s0 + p.half);
  }
  // the neighbours are what they were
  assert.deepEqual([7, 10, 14].map((k) => placeAt(k).type), ['greatlake', 'lake', 'mountain']);
});

test('the tread follows the real track: its length, its 90.9 m of descent, and its grade 100 m by 100 m', () => {
  assert.ok(Math.abs(REAL_LENGTH - 1416) < 2 && Math.abs(REAL_DROP - 90.9) < 0.05, 'the GPX file is the track this was built from');
  for (const p of ALL) {
    const where = `Sidewinder at ${p.s0}`;
    // the descent is as long as the real track, to a few percent (the zigzag swings about a line that wanders differently under each)
    assert.ok(Math.abs(trailLength(p.top, p.s0) + trailLength(p.s0, p.bottom) - p.length) < 2, `${where}: length ${p.length.toFixed(0)}`);
    assert.ok(Math.abs(p.length / REAL_LENGTH - 1) < 0.05, `${where}: ${p.length.toFixed(0)} m of trail for ${REAL_LENGTH.toFixed(0)} m of track`);
    assert.ok(Math.abs(trailHeight(p.top) - trailHeight(p.bottom) - REAL_DROP) < 0.3, `${where}: drops ${(trailHeight(p.top) - trailHeight(p.bottom)).toFixed(1)} m`);
    assert.ok(Math.abs(trailHeight(p.top) - p.level) < 0.05);
    // grade over each 100 m of the real track against the same fraction of the built trail
    const k = p.length / REAL_LENGTH;
    let worst = 0;
    let at = 0;
    let sum = 0;
    let n = 0;
    for (let d = 0; d + 100 <= REAL_LENGTH; d += 100) {
      const real = (realElev(d + 100) - realElev(d)) / 100;
      const a = down(p, d * k);
      const b = down(p, (d + 100) * k);
      const built = (trailHeight(b) - trailHeight(a)) / trailLength(a, b);
      const err = Math.abs(built - real / k);
      if (err > worst) [worst, at] = [err, d];
      sum += err;
      n++;
    }
    // (the built tread eases in from level at the top and out to level at the bottom, where the track ends on a 17% chute:
    // the last 100 m carries the largest difference; everywhere else it is the 30 m smoothing)
    assert.ok(worst < 0.04, `${where}: ${(worst * 100).toFixed(1)}% off the real grade at ${at} m`);
    assert.ok(sum / n < 0.012, `${where}: ${((sum / n) * 100).toFixed(2)}% off the real grade on average`);
    // the real shape: all but level for the first 250 m (it climbs 4.5 m), the high point there, and two chutes
    const high = trailHeight(down(p, 240 * k)) - trailHeight(p.top);
    assert.ok(high > 2.5 && high < 6, `${where}: ${high.toFixed(1)} m above the start at 240 m`);
    const grade = (d0, d1) => (trailHeight(down(p, d1 * k)) - trailHeight(down(p, d0 * k))) / ((d1 - d0) * k);
    assert.ok(grade(950, 1000) < -0.11 && grade(1200, 1350) < -0.1, `${where}: the chutes are ${(grade(950, 1000) * 100).toFixed(0)}% and ${(grade(1200, 1350) * 100).toFixed(0)}%`);
    assert.ok(Math.abs(grade(1050, 1150)) < 0.03, `${where}: the bench before the last chute is ${(grade(1050, 1150) * 100).toFixed(1)}%`);
  }
});

test('never steeper than the cap a metre of trail, never climbing much, and the riding surface never steps', () => {
  for (const p of ALL) {
    let steepest = 0;
    let climb = 0;
    let step = 0;
    let at = 0;
    for (let s = p.s0 - p.half - 40; s < p.s0 + p.half + 40; ) {
      const s2 = trailAhead(s, 1);
      const g = (trailHeight(s2) - trailHeight(s)) / trailLength(s, s2);
      if (Math.abs(s - p.s0) < p.half - 60) {
        if (-g > steepest) [steepest, at] = [-g, s - p.s0];
        climb = Math.max(climb, g);
      }
      // what the wheel rides on, along the centre line, 0.1 m of the parameter at a time (both ends of the zone included)
      for (let q = s; q < s2; q += 0.1) step = Math.max(step, Math.abs(surfaceHeight(trailX(q + 0.1), q + 0.1) - surfaceHeight(trailX(q), q)) / Math.hypot(0.1, trailX(q + 0.1) - trailX(q)));
      s = s2;
    }
    assert.ok(steepest <= SW_GRADE_MAX + 0.005, `Sidewinder at ${p.s0}: ${(steepest * 100).toFixed(1)}% at ${at.toFixed(0)}`);
    assert.ok(steepest > 0.15, `Sidewinder at ${p.s0}: the steepest is only ${(steepest * 100).toFixed(1)}%`);
    assert.ok(climb < 0.08, `Sidewinder at ${p.s0}: climbs at ${(climb * 100).toFixed(1)}%`);
    assert.ok(step < 0.3, `Sidewinder at ${p.s0}: the surface rises ${step.toFixed(2)} m a metre of trail`);
  }
});

test('eleven to fourteen hairpins, left then right, none tighter than 6 m, each flagged as a berm', () => {
  for (const p of ALL) {
    const where = `Sidewinder at ${p.s0}`;
    assert.ok(p.hairpins.length >= 10 && p.hairpins.length <= 14, `${where}: ${p.hairpins.length} hairpins`);
    p.hairpins.forEach((h, i) => {
      assert.ok(Math.abs(trailDX(h.s)) < 0.01 && Math.abs(trailX(h.s) - h.x) < 0.01, `${where}: hairpin ${i} is not an apex`);
      assert.ok(h.radius >= 6 && h.radius < 30, `${where}: hairpin ${i} is ${h.radius.toFixed(1)} m`);
      assert.equal(h.banked, true);
      if (i) assert.notEqual(h.turn, p.hairpins[i - 1].turn, `${where}: two ${h.turn} hairpins running`);
      if (i) assert.ok(h.s > p.hairpins[i - 1].s);
    });
    // most are real hairpins (under 12 m)
    assert.ok(p.hairpins.filter((h) => h.radius < 12).length >= 10, `${where}: ${p.hairpins.map((h) => h.radius.toFixed(1))}`);
    let tightest = Infinity;
    let at = 0;
    for (let s = p.s0 - p.half - 20; s < p.s0 + p.half + 20; s += 0.25) {
      const R = 1 / trailCurvature(s);
      if (R < tightest) [tightest, at] = [R, s - p.s0];
    }
    assert.ok(tightest >= 6, `${where}: a bend of ${tightest.toFixed(1)} m radius at ${at.toFixed(0)}`);
    // the trail joins the ordinary trail at both ends without a jump or a kink
    for (const e of [p.s0 - p.half, p.s0 + p.half]) {
      assert.ok(Math.abs(trailX(e + 1e-4) - trailX(e - 1e-4)) < 0.01, `${where}: the trail jumps at ${e - p.s0}`);
      assert.ok(Math.abs(trailDX(e + 1e-4) - trailDX(e - 1e-4)) < 0.01, `${where}: the trail kinks at ${e - p.s0}`);
    }
  }
});

test('every hairpin has its warning sign, pointing the way the autopilot turns; a trailhead sign stands at the top', () => {
  const signs = trailSigns(sw.s0 - sw.half - 60, sw.s0 + sw.half);
  for (const h of sw.hairpins.filter((h) => h.radius < 12)) {
    const mine = signs.filter((g) => g.bend.s0 <= h.s && g.bend.s1 >= h.s);
    assert.equal(mine.length, 1, `hairpin at ${h.s.toFixed(0)} has ${mine.length} signs`);
    assert.equal(mine[0].severity, 'hairpin');
    assert.equal(mine[0].dir, h.turn, `hairpin at ${h.s.toFixed(0)}`);
  }
  for (const p of ALL) {
    const heads = trailheadSigns(p.s0 - p.half, p.s0 + p.half);
    assert.equal(heads.length, 1, `Sidewinder at ${p.s0}: ${heads.length} trailhead signs`);
    const g = heads[0];
    assert.equal(g.kind, 'trailhead');
    assert.ok(g.s > p.head + 10 && g.s < p.top, `the sign stands at ${g.s.toFixed(0)}, the run-in is ${p.head} to ${p.top}`);
    assert.ok(Math.abs(Math.abs(nearestTrail(g.x, g.z, {}).d) - 1.8) < 0.2);
    assert.ok(signCollide(g.x + 0.05, g.z, 0.2, {}), 'its post is solid');
    assert.equal(trailheadSigns(g.s - 1, g.s + 1)[0], g);
    assert.equal(trailheadSigns(g.s + 1, g.s + 400).length, 0);
  }
});

test('nearestTrail picks the right switchback, the tread is level across and the ground never steps', () => {
  let seed = 4242;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  let worst = 0;
  for (let i = 0; i < 600; i++) {
    const s = sw.s0 + (rnd() * 2 - 1) * (sw.half + 10);
    const dx = trailDX(s);
    const inv = 1 / Math.sqrt(1 + dx * dx);
    const d = (rnd() * 2 - 1) * 8;
    const x = trailX(s) + inv * d;
    const z = s - dx * inv * d;
    let best = Infinity;
    for (let t = z - 9; t <= z + 9; t += 0.01) best = Math.min(best, Math.hypot(trailX(t) - x, t - z));
    if (best > 8) continue;
    worst = Math.max(worst, Math.abs(Math.abs(nearestTrail(x, z, {}).d) - best));
  }
  assert.ok(worst < 0.2, `nearestTrail off by ${worst.toFixed(2)} m`);
  let tilt = 0;
  for (let s = sw.s0 - sw.half; s < sw.s0 + sw.half; s += 0.5) {
    const dx = trailDX(s);
    const inv = 1 / Math.sqrt(1 + dx * dx);
    if (Math.abs(bermStrength(s)) > 0.001) continue; // (a berm's wall begins 0.3 m inside the centre line: the next test)
    tilt = Math.max(tilt, Math.abs(groundHeight(trailX(s) + inv * 0.6, s - dx * inv * 0.6) - groundHeight(trailX(s) - inv * 0.6, s + dx * inv * 0.6)));
  }
  assert.ok(tilt < 0.02, `the tread tilts ${(tilt * 100).toFixed(1)} cm across`);
  // straight lines across the whole zone and out past both ends and both sides, in 0.2 m steps
  let step = 0;
  for (let i = 0; i < 240; i++) {
    const x0 = sw.xc + (rnd() * 2 - 1) * 230;
    const z0 = sw.s0 + (rnd() * 2 - 1) * (sw.half + 60);
    const a = rnd() * Math.PI * 2;
    let prev = groundHeight(x0, z0);
    for (let t = 0.2; t < 60; t += 0.2) {
      const h = groundHeight(x0 + Math.cos(a) * t, z0 + Math.sin(a) * t);
      step = Math.max(step, Math.abs(h - prev));
      prev = h;
    }
  }
  assert.ok(step < 0.45, `the ground steps ${step.toFixed(2)} m in 0.2 m`);
});

test('every switchback is a berm: a wall 0.6 m high on the outside of the bend, nothing on the inside', () => {
  for (const p of ALL) {
    const walls = trailBerms(p.s0 - p.half, p.s0 + p.half);
    for (const h of p.hairpins.filter((h) => h.radius < 12 && Math.abs(h.s - p.s0) < 350)) {
      const where = `Sidewinder at ${p.s0}, hairpin at ${h.s.toFixed(0)}`;
      const mine = walls.filter((b) => b.s0 <= h.s && b.s1 >= h.s);
      assert.equal(mine.length, 1, `${where}: ${mine.length} berms`);
      assert.equal(mine[0].dir, h.turn, where);
      assert.ok(Math.abs(mine[0].height - 0.6) < 0.02, `${where}: ${mine[0].height.toFixed(2)} m`);
      // at the apex the trail runs along z: the outside of the bend is where the trail is not
      const out = Math.sign(trailX(h.s) - trailX(h.s + 6));
      const tread = groundHeight(h.x, h.s);
      const crest = groundHeight(h.x + out * 2.7, h.s) - tread;
      const inside = groundHeight(h.x - out * 1.2, h.s) - tread;
      assert.ok(crest > 0.4 && crest < 1.0, `${where}: the crest is ${crest.toFixed(2)} m above the tread`);
      assert.ok(Math.abs(inside) < 0.25, `${where}: the inside is ${inside.toFixed(2)} m off the tread`);
    }
    // the walls are the bends' own: none on the level run-in or the run-out
    assert.ok(walls.every((b) => b.apex > p.top && b.apex < p.bottom));
    assert.ok(walls.length >= 10, `Sidewinder at ${p.s0}: ${walls.length} berms`);
  }
});

/** A board standing d metres to the +x side of the centre line at s, rolling at v (as tests/berms.test.mjs). */
function boardAt(s, d, v) {
  const sim = new BoardSim([], s);
  const dx = trailDX(s);
  const inv = 1 / Math.sqrt(1 + dx * dx);
  sim.x = trailX(s) + inv * d;
  sim.z = s - dx * inv * d;
  sim.y = sim.fy = sim.groundY = surfaceHeight(sim.x, sim.z);
  sim.v = v;
  sim.obstacles = false;
  return sim;
}

test('the walls carry a turn, and overshooting one is not a launch', () => {
  let strong = 0;
  let n = 0;
  let most = 0;
  for (const p of ALL) {
    for (const b of trailBerms(p.s0 - p.half, p.s0 + p.half)) {
      const where = `berm at ${b.apex}`;
      // 1.8 m up the wall, turning into the bend: never less than the flat tread's grip, mostly a good deal more
      const sim = boardAt(b.apex, b.outside * 1.8, 9);
      for (let t = 0; t < 0.25; t += DT) sim.step(DT, { thr: 0.3, steer: b.dir === 'right' ? 1 : -1 });
      const onWall = Math.abs(sim.latAccel / sim.steer);
      assert.ok(sim.grounded && !sim.crashed, where);
      assert.ok(onWall > A_LAT_TRAIL + 0.3, `${where}: ${onWall.toFixed(1)} m/s^2 on the wall`);
      if (onWall > A_LAT_TRAIL + 2) strong++;
      n++;
      // half a radian off the line and straight over the crest, with nobody steering: the hillside falls
      // away beyond a hairpin, so this is the worst a berm does (0.85 m walls wiped riders out here)
      for (const v of [4, 8]) {
        const o = boardAt(b.apex, 0, v);
        o.yaw += b.outside * 0.5;
        let high = 0;
        for (let t = 0; t < 2.5 && !o.crashed; t += DT) {
          o.step(DT, { thr: 0, steer: 0 });
          high = Math.max(high, o.y - surfaceHeight(o.x, o.z));
        }
        assert.equal(o.crashed, false, `${where} at ${v} m/s: ${o.crashCause}`);
        most = Math.max(most, high);
      }
    }
  }
  assert.ok(strong / n > 0.7, `${strong} of ${n} walls give 2 m/s^2 more than the flat`);
  assert.ok(most < 1.2, `${most.toFixed(2)} m of air off a crest`);
});

test('Redwood riders, who only steer, hold every switchback at 10, 13 and 15 mph', () => {
  for (const mph of [10, 13, 15]) {
    const sim = new BoardSim([], sw.head);
    sim.obstacles = false;
    let off = 0;
    const nt = {};
    for (let t = 0; t < 600 && sim.z < sw.s0 + sw.half; t += DT) {
      sim.step(DT, { thr: redwoodThrottle(sim.v, mph * 0.44704), steer: autopilotSteer(sim) }); // (no slowing for the bends: trailSpeed is not asked)
      assert.equal(sim.crashed, false, `${mph} mph: ${sim.crashCause} at ${sim.z.toFixed(0)}`);
      off = Math.max(off, offLine(sim.x, sim.z, nt));
    }
    assert.ok(sim.z >= sw.s0 + sw.half, `${mph} mph: only got to ${sim.z.toFixed(0)}`);
    assert.ok(off < 0.5, `${mph} mph: ${off.toFixed(2)} m off the centre line`);
  }
});

test('the land does not come back up: everything beyond lies lower by the fall, to either side as well', () => {
  for (const p of ALL) {
    assert.ok(p.fall < -70 && p.fall > -115, `Sidewinder at ${p.s0}: the land falls ${p.fall.toFixed(1)} m`);
    // far off to both sides the hills are the same hills, on ground that much lower (a smooth hillside, not the terraces)
    for (const off of [-900, 900]) {
      let before = 0;
      let after = 0;
      for (let i = 0; i < 40; i++) {
        before += groundHeight(p.xc + off + i * 7, p.s0 - p.half - 400 + i * 9) / 40;
        after += groundHeight(p.xc + off + i * 7, p.s0 + p.half + 40 + i * 9) / 40;
      }
      assert.ok(Math.abs(after - before - p.fall) < 22, `Sidewinder at ${p.s0}: ${off} m to the side the land falls ${(after - before).toFixed(1)} m, the trail ${p.fall.toFixed(1)}`);
    }
    // the tread leaves the zone on the lie of the land: no ramp steeper than the hills' own just beyond either end
    for (const e of [p.s0 - p.half - 30, p.s0 + p.half + 30]) {
      const g = Math.abs(trailHeight(e + 15) - trailHeight(e - 15)) / trailLength(e - 15, e + 15);
      assert.ok(g < 0.2, `Sidewinder at ${p.s0}: ${(g * 100).toFixed(0)}% at ${(e - p.s0).toFixed(0)}`);
    }
  }
  // the place after the first is built on the lower ground: its tread is about a drop below the Sidewinder's top
  const next = placeAt(10);
  assert.ok(next.level < sw.level - 60, `the lake after is at ${next.level.toFixed(1)}, the trailhead at ${sw.level.toFixed(1)}`);
});

test('the hillside is the trail\'s own: no rocks, roots, drops, steep drops or landmarks, and Tahoe\'s open pines', () => {
  assert.equal(trailObstacles(sw.s0 - sw.half + 40, sw.s0 + sw.half - 40).length, 0);
  assert.equal(trailSteepDrops(sw.s0 - sw.half - 30, sw.s0 + sw.half + 30).length, 0);
  assert.equal(trailLandmarks(sw.top, sw.bottom).length, 0);
  let thin = 0;
  let n = 0;
  for (let s = sw.top + 20; s < sw.bottom - 20; s += 7) {
    const x = trailX(s) + 6;
    assert.ok(granite(x, s) > 0.99 && biome(x, s) < -2.9, `not granite at ${s}`);
    thin += treeDensity(x, s);
    n++;
  }
  assert.ok(thin / n > 0.1 && thin / n < 0.4, `mean tree density ${(thin / n).toFixed(2)}`);
  // and none of it outside the zone
  for (const s of [sw.s0 - sw.half - 5, sw.s0 + sw.half + 5, 1040, 3640]) assert.equal(granite(trailX(s), s), 0);
});

test('the autopilot and two friends ride it top to bottom at 4, 7 and 10.5 m/s without a wipe-out', () => {
  const start = sw.head;
  const end = sw.s0 + sw.half + 20;
  for (const speed of [4, 7, 10.5]) {
    const player = new BoardSim([], start);
    player.obstacles = false;
    const buddies = [new Buddy(0), new Buddy(1)];
    for (const b of buddies) {
      b.place(player);
      b.nextFall = Infinity;
      b.yieldIn = Infinity;
    }
    let off = 0;
    const friendOff = [0, 0];
    let fastest = 0;
    let over = 0;
    let t = 0;
    const nt = {};
    for (; t < 700 && player.z < end; t += DT) {
      player.step(DT, { thr: autopilotThrottle(player, cruise(speed)(player)), steer: autopilotSteer(player) });
      assert.equal(player.crashed, false, `${speed} m/s: the autopilot wiped out (${player.crashCause}) at ${player.z.toFixed(0)}`);
      for (const b of buddies) {
        b.step(DT, player);
        assert.equal(b.sim.crashed, false, `${speed} m/s: a friend wiped out (${b.sim.crashCause}) at ${b.sim.z.toFixed(0)}`);
      }
      off = Math.max(off, offLine(player.x, player.z, nt)); // (off its line: a slow area's lane, slowplan.js)
      fastest = Math.max(fastest, player.v);
      over = Math.max(over, player.overload);
      buddies.forEach((b, i) => {
        if (b.age - b.waitedAt > 8) friendOff[i] = Math.max(friendOff[i], offLine(b.sim.x, b.sim.z, nt));
      });
    }
    assert.ok(player.z >= end, `${speed} m/s: only got to ${player.z.toFixed(0)} in ${t.toFixed(0)} s`);
    assert.ok(off < TRAIL_HALF_WIDTH + 0.3, `${speed} m/s: the autopilot ran ${off.toFixed(2)} m off the centre line`);
    assert.ok(fastest < speed + 0.6, `${speed} m/s: ran away to ${fastest.toFixed(1)} m/s down the chutes`);
    assert.ok(over < 0.5, `${speed} m/s: overload ${over.toFixed(2)}`);
    // (friends ride either side of the centre line: a little wider than on a mountain, down a 20% chute at speed)
    buddies.forEach((b, i) => assert.ok(friendOff[i] < TRAIL_HALF_WIDTH + 0.5, `${speed} m/s: a friend ran ${friendOff[i].toFixed(2)} m off the centre line`));
  }
});

test('the same Sidewinder however it is asked for', async () => {
  // a fresh copy of the module, asked from the far end first
  const F = await import('../src/world/land.js?fresh-sidewinder');
  const far = F.trailPlaces(0, 31200).filter((p) => p.type === 'sidewinder').reverse();
  assert.equal(far.length, ALL.length);
  far.reverse().forEach((p, i) => {
    for (const f of ['k', 's0', 'side', 'head', 'top', 'bottom', 'level', 'length', 'fall', 'xc']) assert.equal(p[f], ALL[i][f], `${f} of the Sidewinder at ${p.s0}`);
    assert.deepEqual(p.hairpins, ALL[i].hairpins);
  });
  for (let s = sw.s0 - 600; s < sw.s0 + 600; s += 37.3) {
    assert.equal(F.trailHeight(s), trailHeight(s));
    assert.equal(F.groundHeight(trailX(s) + 40, s), groundHeight(trailX(s) + 40, s));
  }
  // beyond the third the land is three falls down, whichever was asked for first
  assert.equal(F.trailHeight(30500), trailHeight(30500));
});
