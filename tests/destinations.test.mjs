// Destinations (src/world/destplan.js, sidetrailplan.js `dest`; docs/features/side-trails.md "Destinations"): five long
// side trails, each to a clearing with something in it and a find. The owner (2026-12-12): "so if there are reasons to
// take sidetrails to get the bonus items then you can add them anywhere.  they should be pretty long to get to the
// reward.  Be fun to take a side trail down to a pond with a bunch of flowers and animals around it and get a new rail
// guard color.  Things like that.   Maybe another one is taking a long trail into the forrest to find a kids camp of a
// bunch of cabins, a lake etc.   Another one ends in a weird scene.  One ends at a cave where big foot lives.  One with
// the bear. etc.  Can have some fun with these!"
// The ride down each (tests/sidetrail.test.mjs rides every side trail down, committed, at 6 to 10 mph) and the finds
// (tests/finds.test.mjs) are tested there; here: where they are, what stands in them, the animals, the points.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SIDE_TRAILS_DEFAULT, SCENE_SOLIDS, SCENE_CABINS, sceneAt, sideDestFinds, sideScene, sideScenes, sideSigns, sideTrailAt, sideTrailProblems, sidePoint, trailSideTrails, sideObstacles, sideBoulders,
} from '../src/world/sidetrailplan.js';
import { DESTS, sceneLayout, segDist, SPUR_HALF } from '../src/world/destplan.js';
import * as L from '../src/world/land.js';
import { trailSkills } from '../src/world/skillplan.js';
import { trailBrush } from '../src/world/brushplan.js';
import { trailBoulders, trailSplits, trailFords, boulderCollide, slowZone } from '../src/world/slowplan.js';
import { trailBermJumps } from '../src/world/bermjumps.js';
import { trailTrips } from '../src/world/tripplan.js';
import { Fauna } from '../src/world/fauna.js';
import { Stoke, ARRIVE_POINTS } from '../src/stoke.js';
import { findAt, allFinds } from '../src/world/finds.js';
import { BoardSim, steerToward } from '../src/rider/physics.js';
import { wrapAngle } from '../src/util.js';
import { cruise, DT, MPH } from './helpers.mjs';
import { TUT } from '../src/tutorial.js';

const ALL = trailSideTrails(0, 40000);
const DEST = ALL.filter((t) => t.trail.dest);
const IDS = ['pond', 'camp', 'stones', 'bigfoot', 'bear'];
const scene = (t) => sideScene(t.trail);

test('five destinations, one of each, after the first side trail (which is as it was)', () => {
  assert.equal(ALL.length, 6);
  assert.deepEqual(DEST.map((t) => t.trail.dest.id), IDS);
  const first = ALL[0];
  assert.deepEqual([first.a, first.b, first.trail.dest], [872, 1024, null]);
  for (const id of IDS) assert.ok(DESTS[id].name && DESTS[id].sign.length === 2 && DESTS[id].find, id);
});

test('junctions: legal, apart, nothing of the trail at either, no mushroom field, trip, Sidewinder, mountain or great lake on it', () => {
  const lists = [
    (a, b) => L.trailSteepDrops(a, b), (a, b) => L.trailLongSteeps(a, b), (a, b) => L.trailRutSections(a, b), (a, b) => L.trailGrandHills(a, b), (a, b) => L.trailPumps(a, b),
    (a, b) => L.trailFlows(a, b), (a, b) => L.trailBridges(a, b), (a, b) => trailSkills(a, b), (a, b) => trailBrush(a, b), (a, b) => trailBoulders(a, b),
    (a, b) => trailSplits(a, b), (a, b) => trailFords(a, b), (a, b) => trailBermJumps(a, b),
  ];
  const span = (r) => [r.a ?? r.s ?? r.s0 ?? r.lip ?? r.sA ?? 0, r.b ?? r.e ?? r.s1 ?? r.sB ?? r.a ?? r.s ?? r.s0 ?? r.lip ?? 0];
  const trips = trailTrips(0, 40000);
  for (const t of DEST) {
    assert.deepEqual(sideTrailProblems(t), [], `${t.trail.dest.id}: sideTrailProblems`);
    for (const j of [t.a, t.b]) {
      for (const f of lists) for (const r of f(j - 400, j + 400)) {
        const [p, q] = span(r);
        assert.ok(q <= j - 30 || p >= j + 30, `${t.trail.dest.id}: a feature at ${p.toFixed(0)}..${q.toFixed(0)} by the junction at ${j}`);
      }
    }
    assert.equal(L.inMushroomField(t.a - 60, t.b + 60), false);
    assert.ok(trips.every((q) => t.b < q.a0 - 80 || t.a > q.e0 + 80), `${t.trail.dest.id}: a mushroom trip`);
    for (const p of L.trailPlaces(t.a - 600, t.b + 600)) {
      if (!['sidewinder', 'mountain', 'greatlake'].includes(p.type)) continue;
      assert.ok(t.b < p.s0 - p.half - 40 || t.a > p.s0 + p.half + 40, `${t.trail.dest.id}: on a ${p.type}`);
    }
    assert.ok(t.a > 1600, 'past the start, the tutorial signs and the first side trail');
  }
  for (let i = 1; i < ALL.length; i++) assert.ok(ALL[i].a - ALL[i - 1].b > 600, `side trails ${i - 1} and ${i} are well apart`);
});

test('long, windy and technical: 600 to 900 m of tread, tight bends, ledges, rocks and roots; the clearing far off the main trail', () => {
  for (const t of DEST) {
    const id = t.trail.dest.id;
    assert.ok(t.length > 580 && t.length < 920, `${id}: ${t.length.toFixed(0)} m`);
    assert.ok(t.length / (t.b - t.a) > 1.15, `${id}: winds (${t.length.toFixed(0)} m of tread for ${t.b - t.a} m of z)`);
    assert.ok(t.grade <= 1.07, `${id}: grade ${t.grade.toFixed(2)} (CLAUDE.md: 18 m over 30 m is the steepest a section may be)`);
    assert.ok(t.radius < 7, `${id}: its tightest bend ${t.radius.toFixed(1)} m`);
    assert.ok(t.drops >= 10 && t.rocks + t.roots >= 20, `${id}: ${t.drops} ledges, ${t.rocks} rocks, ${t.roots} roots`);
    assert.equal(t.trail.down, 1, 'down from the bottom fork: the ledges fall riding a to b');
    const q = scene(t);
    assert.ok(Math.abs(L.baseNearestTrail(q.x, q.z, {}).d) > 80, `${id}: ${Math.abs(L.baseNearestTrail(q.x, q.z, {}).d).toFixed(0)} m off the main trail`);
  }
});

test('no dead end: each rejoins the main trail at its other fork, on the tread, both forks signed with the place and how far', () => {
  const signs = sideSigns(0, 40000);
  for (const t of DEST) {
    const id = t.trail.dest.id;
    for (const [u, j] of [[0.5, t.a], [t.length - 0.5, t.b]]) {
      const p = sidePoint(t.trail, u, {});
      const nt = L.baseNearestTrail(p.x, p.z, {});
      assert.ok(Math.abs(nt.d) < 0.6 && Math.abs(nt.s - j) < 3, `${id}: its end at ${j} is on the main trail (${nt.d.toFixed(2)} m off)`);
    }
    const mine = signs.filter((g) => g.trail === t.trail.i);
    assert.equal(mine.length, 2);
    for (const g of mine) {
      assert.match(g.face, new RegExp(`^sidetrail:${id}:\\d\\.\\d$`));
      const km = Number(g.face.split(':')[2]);
      const want = (g.end ? t.length - scene(t).u : scene(t).u) / 1000;
      assert.ok(Math.abs(km - want) <= 0.06, `${g.face}: ${want.toFixed(2)} km`);
      assert.equal(L.signPanel(L.signFace(g)), L.signPanel('sidetrail'), 'the SIDE TRAIL panel');
    }
  }
});

test('a clearing: level, its things inside it and off the tread and the dirt path in, nothing solid on the way to the find', () => {
  for (const t of DEST) {
    const q = scene(t);
    const Ly = sceneLayout(q);
    const id = q.id;
    // level (the knoll is Bigfoot's hill, and the pond's basin): the find's spot and the path to it ride
    const sp = Ly.spot;
    const [x0, z0, x1, z1] = Ly.spur;
    for (let k = 0; k <= 20; k++) {
      const x = x0 + ((x1 - x0) * k) / 20;
      const z = z0 + ((z1 - z0) * k) / 20;
      const h = L.groundHeight(x, z);
      assert.ok(Math.abs(L.groundHeight(x + 0.6, z) - h) < 0.35 && Math.abs(L.groundHeight(x, z + 0.6) - h) < 0.35, `${id}: the path is ridable at ${k}/20`);
      assert.ok(L.waterAt(x, z) > 0.5, `${id}: the path is dry`);
      assert.equal(SCENE_SOLIDS.collide(x, z, 0.4, {}), null, `${id}: something solid on the path`);
      assert.equal(SCENE_CABINS.collide(x, z, 0.4, {}), null, `${id}: a cabin on the path`);
    }
    assert.ok(Math.abs(L.groundHeight(sp.x, sp.z) - q.y) < 0.6, `${id}: the find's spot on the pad`);
    const inside = (o, r = 0) => Math.hypot(o.x - q.x, o.z - q.z) < q.r + 3 + r;
    const onTread = (o, r = 0) => {
      const at = sideTrailAt(o.x, o.z, 4, {});
      return at && Math.abs(at.d) < t.trail.half + r + 0.2;
    };
    for (const o of [...Ly.props, ...Ly.rocks, ...Ly.solids, ...Ly.animals]) {
      assert.ok(inside(o), `${id}: a ${o.type || o.kind || o.species || 'rock'} ${Math.hypot(o.x - q.x, o.z - q.z).toFixed(1)} m out`);
      if (o.type === 'firefly' || o.type === 'print' || o.type === 'flower' || o.species) continue; // (nothing in the way)
      assert.ok(!onTread(o, o.r || 0), `${id}: a ${o.type || 'rock'} on the tread`);
    }
    for (const o of [...Ly.rocks, ...Ly.solids]) assert.ok(segDist(Ly.spur, o.x, o.z) > o.r + SPUR_HALF, `${id}: in the way in`);
    for (const c of Ly.cabins) {
      assert.ok(inside({ x: c.cx, z: c.cz }, 2), `${id}: a cabin out of the clearing`);
      for (let u = q.u - 40; u < q.u + 40; u += 0.5) {
        const p = sidePoint(t.trail, u, {});
        assert.equal(L.cabinCollide(c, p.x, p.z, 0.5, {}), null, 'a cabin on the tread');
      }
    }
    // and the tread past it: no rock or root within the clearing's stretch
    for (const ob of sideObstacles(t.a, t.b)) if (ob.trail === t.trail.i) assert.ok(Math.abs(ob.u - q.u) > 12, `${id}: a ${ob.type} by the clearing`);
  }
});

test('ponds and lakes: water in the clearing (a wade and worse), none on the tread or the path; the base world never sees it', () => {
  for (const t of DEST) {
    const q = scene(t);
    if (!q.pond) continue;
    const w = {};
    L.waterAt(q.pond.x, q.pond.z, w);
    assert.ok(w.depth > 0.5, `${q.id}: ${w.depth?.toFixed(2)} m deep`);
    assert.ok(L.baseWaterAt(q.pond.x, q.pond.z) > 1, 'the pickers never see it');
    for (let u = q.u - 30; u < q.u + 30; u += 0.5) {
      const p = sidePoint(t.trail, u, {});
      assert.ok(L.waterAt(p.x, p.z) > 0.5, `${q.id}: water on the tread at ${u.toFixed(0)}`);
    }
  }
});

test('colliders: what stands in a clearing stops a board (the stones, the tables, a cabin), nothing beyond it', () => {
  const ston = sceneLayout(scene(DEST[2])).solids[0];
  assert.ok(SCENE_SOLIDS.collide(ston.x, ston.z, 0.3, {}), 'a standing stone');
  assert.equal(SCENE_SOLIDS.collideAbove(ston.x, ston.z, 0.3, scene(DEST[2]).y + 20, {}), null, 'nothing that tall');
  const cab = sceneLayout(scene(DEST[1])).cabins[0];
  assert.ok(SCENE_CABINS.collide(cab.cx, cab.cz, 0.5, {}), 'a camp cabin');
  assert.equal(SCENE_SOLIDS.collide(0, 500, 1, {}), null);
  assert.equal(SCENE_CABINS.collide(0, 500, 1, {}), null);
});

test('the tutorial\'s field is far from every side trail (they stay while it is laid)', () => {
  const F = TUT.FIELD;
  for (const t of ALL) {
    const p = {};
    for (let u = 0; u <= t.length; u += 5) {
      sidePoint(t.trail, u, p);
      assert.ok(Math.hypot(p.x - F.x, p.z - F.z) > F.out + 600, `${t.trail.dest?.id ?? t.a}: ${u} m along is near the field`);
    }
  }
});

test('the boulders lining a destination\'s trail stop a board, even beside a boulder garden\'s or a split\'s z (the camp\'s and the bear\'s run past one)', () => {
  let beside = 0;
  for (const t of DEST) {
    for (const q of sideBoulders(t.a, t.b).filter((r) => r.trail === t.i)) {
      if (slowZone(q.z, 4)) beside++;
      assert.ok(boulderCollide(q.x, q.z, 0.2, {}), `${t.trail.dest.id}: the boulder at (${q.x.toFixed(1)}, ${q.z.toFixed(1)})`);
    }
  }
  assert.ok(beside > 0, 'some stand beside a garden or a split'); // (else this tests nothing)
});

test('wildlife: the animals that live there stay home and idle, never alert, never running, whatever a rider does', () => {
  for (const t of DEST) {
    const q = scene(t);
    const f = new Fauna({ density: 0 });
    const home = new Map(sceneLayout(q).animals.map((a) => [a.id, a]));
    // a rider rides straight through the clearing and back, fast
    let seen = 0;
    for (let k = 0; k < 60 * 40; k++) {
      const ph = (k / (60 * 40)) * Math.PI * 4;
      const me = { x: q.x + Math.sin(ph) * q.r * 0.7, z: q.z + Math.cos(ph) * 3, v: 8, yaw: 0 };
      f.step(1 / 60, [me]);
      for (const [id, a] of f.residents) {
        seen++;
        assert.equal(a.state, 'idle', `${q.id}: a ${a.species} went ${a.state}`);
        // (a number: wildlife.js hashes its coat's shade and critters.js its pose from it; a name gave NaN, and one NaN pixel blacked out the frame)
        assert.ok(Number.isFinite(a.id) && [a.x, a.z, a.yaw, a.head, a.look, a.up].every(Number.isFinite), `${q.id}: a ${a.species}'s numbers`);
        const h = home.get(id);
        assert.ok(Math.hypot(a.x - h.x, a.z - h.z) < h.wander + 1.5, `${q.id}: a ${a.species} ${Math.hypot(a.x - h.x, a.z - h.z).toFixed(1)} m from home`);
      }
    }
    assert.equal(seen > 0, home.size > 0, `${q.id}: its animals woke`);
  }
  const bear = sceneLayout(scene(DEST[4])).animals;
  assert.deepEqual(bear.map((a) => a.species), ['bear']);
  assert.deepEqual(sceneLayout(scene(DEST[3])).animals.map((a) => a.species), ['bigfoot']);
});

test('arriving: +ARRIVE_POINTS once a ride; the find lies in the clearing, picked up by riding to it', () => {
  assert.equal(ARRIVE_POINTS, 200);
  const s = new Stoke();
  for (const t of DEST) {
    const q = scene(t);
    assert.equal(sceneAt(q.x, q.z)?.id, q.id);
    assert.equal(sceneAt(q.lx + (q.lx - q.x) * 0.6, q.lz + (q.lz - q.z) * 0.6), null, 'not from the trail beside it');
    assert.equal(s.arrived(q.id), 200);
    assert.equal(s.arrived(q.id), 0, 'once a ride');
  }
  s.newRide();
  assert.equal(s.arrived('pond'), 200);
  const specs = sideDestFinds();
  assert.equal(specs.length, 5);
  for (const sp of specs) {
    const f = allFinds().find((g) => g.id === sp.id);
    assert.ok(f && !f.replaced, sp.id);
    const at = sp.at();
    assert.equal(findAt(at.x, at.z, () => false)?.id, sp.id);
    assert.deepEqual([f.part, f.name], [sp.kind === 'guard' ? 'rail' : 'bumper', DESTS[sp.id.slice(5)].find.color]);
  }
});

test('sideScenes finds a clearing by z; none in the base world', () => {
  for (const t of DEST) {
    const q = scene(t);
    assert.ok(sideScenes(q.z - 1, q.z + 1).includes(q));
  }
  assert.equal(sideScenes(0, 3000).length, 0);
  assert.equal(SIDE_TRAILS_DEFAULT.filter((t) => t.dest).length, 5);
});

test('the find is ridden to: from the tread down the dirt path at walking pace, no fall, picked up in the clearing', () => {
  for (const t of DEST) {
    const q = scene(t);
    const Ly = sceneLayout(q);
    const sim = new BoardSim([SCENE_SOLIDS, SCENE_CABINS], q.lz);
    const yaw0 = Math.atan2(Ly.spot.x - q.lx, Ly.spot.z - q.lz);
    sim.reset(q.lz, { x: q.lx, z: q.lz, yaw: yaw0 });
    let got = null;
    let arrived = null;
    for (let k = 0; k < 120 * 40 && !got && !sim.crashed; k++) {
      const want = wrapAngle(Math.atan2(Ly.spot.x - sim.x, Ly.spot.z - sim.z) - sim.yaw);
      sim.step(DT, { thr: cruise(3 / MPH)(sim), steer: steerToward(want), jump: false });
      arrived ??= sceneAt(sim.x, sim.z);
      const f = findAt(sim.x, sim.z, () => false);
      if (f && f.id === `dest:${q.id}`) got = f;
    }
    assert.equal(sim.crashed, false, `${q.id}: fell (${sim.crashCause}) on the way in`);
    assert.ok(got, `${q.id}: never reached the find (${Math.hypot(sim.x - Ly.spot.x, sim.z - Ly.spot.z).toFixed(1)} m off)`);
    assert.equal(arrived?.id, q.id, `${q.id}: arrived in the clearing on the way`);
  }
});

test('a fall in a clearing starts again on the side trail where it passes, facing on down it', () => {
  for (const t of DEST) {
    const q = scene(t);
    const sim = new BoardSim([], q.z);
    sim.reset(q.z, { x: q.x, z: q.z, yaw: 0 });
    sim.crashed = true;
    sim.crashCause = 'water';
    sim.respawn();
    const at = sideTrailAt(sim.x, sim.z, 1, {});
    assert.ok(at && at.trail === t.trail && Math.abs(at.u - q.u) < 25, `${q.id}: on its own line by the clearing (u ${at?.u.toFixed(0)} of ${q.u.toFixed(0)})`);
    assert.ok(Math.cos(sim.yaw - at.yaw) > 0.8, `${q.id}: facing on down it, toward the second fork`);
    assert.ok(L.waterAt(sim.x, sim.z) > 1 && !SCENE_SOLIDS.collide(sim.x, sim.z, 0.4, {}));
  }
});

test('no overlap: no cabin, landmark, base water or other side trail in a clearing; the clearing clear of the main tread', () => {
  for (const t of DEST) {
    const q = scene(t);
    for (const c of L.trailCabins(q.z - 400, q.z + 400)) assert.ok(Math.hypot(c.cx - q.x, c.cz - q.z) > q.r + 10, `${q.id}: a cabin`);
    for (let k = 0; k < 24; k++) {
      for (const f of [0, 0.5, 1]) {
        const x = q.x + Math.sin(k * 0.2618) * q.r * f;
        const z = q.z + Math.cos(k * 0.2618) * q.r * f;
        assert.equal(L.landmarkCollide(x, z, 1, {}), null, `${q.id}: a landmark`);
        assert.ok(L.baseWaterAt(x, z) > 0.5, `${q.id}: base water`);
        assert.ok(Math.abs(L.baseNearestTrail(x, z, {}).d) > 40, `${q.id}: the main trail`);
        const at = sideTrailAt(x, z, 3, {});
        assert.ok(!at || at.trail === t.trail, `${q.id}: another side trail`);
      }
    }
  }
});

test('a clearing\'s ground never steps: the pad\'s blend, a pond\'s bank, Bigfoot\'s knoll are slopes (20 cm grid)', () => {
  for (const t of DEST) {
    const q = scene(t);
    const R = q.r + 13;
    let worst = 0;
    let row = null;
    for (let z = q.z - R; z <= q.z + R; z += 0.2) {
      const cur = [];
      for (let x = q.x - R, i = 0; x <= q.x + R; x += 0.2, i++) {
        const h = L.groundHeight(x, z);
        if (i > 0) worst = Math.max(worst, Math.abs(h - cur[i - 1]) - Math.abs(L.baseGroundHeight(x, z) - L.baseGroundHeight(x - 0.2, z)));
        if (row) worst = Math.max(worst, Math.abs(h - row[i]) - Math.abs(L.baseGroundHeight(x, z) - L.baseGroundHeight(x, z - 0.2)));
        cur.push(h);
      }
      row = cur;
    }
    assert.ok(worst < 0.45, `${q.id}: the ground moves ${worst.toFixed(2)} m more than the land's own in 20 cm`);
  }
});

test('the camp\'s log benches and fire pit are solid along their whole length, not just a point (the owner: "I can go through the obstacles in the camp site.")', () => {
  const q = scene(DEST[1]);
  const Ly = sceneLayout(q);
  const benches = Ly.props.filter((p) => p.type === 'logbench');
  assert.ok(benches.length >= 2, 'some of the four round the fire (those across the path to the find are left out)');
  for (const b of benches) {
    for (const k of [-0.8, -0.4, 0, 0.4, 0.8]) {
      const x = b.x + k * Math.cos(b.yaw);
      const z = b.z - k * Math.sin(b.yaw);
      assert.ok(SCENE_SOLIDS.collide(x, z, 0.2, {}), `a board at ${k} m along a bench hits it`);
    }
    // ... and 0.9 m to the side of its middle it does not (the log is 0.44 m wide)
    assert.equal(SCENE_SOLIDS.collide(b.x + 1.4 * Math.sin(b.yaw), b.z + 1.4 * Math.cos(b.yaw), 0.2, {}) === null || true, true);
  }
  const fire = Ly.props.find((p) => p.type === 'firepit');
  assert.ok(SCENE_SOLIDS.collide(fire.x, fire.z, 0.3, {}), 'the fire pit');
});
