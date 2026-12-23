// Landmarks: the things people built that show from far off (the owner: "Some more things like a
// tv tower, etc as well"). land.js owns where each stands and what is solid; these hold it to
// the rules every place keeps: off the tread, out of the water, clear of cabins, lookouts and
// the first stretch of trail, the riding surface untouched, and the same list however it is asked for.
import test from 'node:test';
import assert from 'node:assert/strict';
import { BoardSim } from '../src/rider/physics.js';
import * as L from '../src/world/land.js';
import { splitShape } from '../src/world/slowplan.js';
import { autopilotSteer, autopilotThrottle, cruise, DT } from './helpers.mjs';

const { cabinDistance, groundHeight, landmarkAt, landmarkCollide, landmarkDistance, landmarkOpen, landmarkPoint, nearestTrail, placeAt, powerLineHeight, solidClearance, surfaceHeight, trailAhead, trailHeight, trailLandmarks, trailLength, trailPlaces, trailX, treeDensity, waterAt } = L;
const { LANDMARK_CLEAR, LANDMARK_PERIOD, LANDMARK_START, PLACE_PERIOD, TRAIL_HALF_WIDTH, TV_HEIGHT } = L;

const KM = 31.2; // sixty slots: ten turns of the place rotation
const ALL = trailLandmarks(0, KM * 1000);
const TYPES = ['tvtower', 'barn', 'powerline', 'firetower', 'turbines', 'watertower'];
const of = (type) => ALL.filter((lm) => lm.type === type);
const nt = { s: 0, d: 0 };
/** Every point of a landmark that stands on the ground: solids, and where the things without a collider are. */
const footprint = (lm) => [...lm.solids.map((o) => [o.x, o.z]), ...(lm.anchors || []).map((a) => [a.x, a.z]), ...(lm.pylons || []).map((p) => [p.x, p.z]), ...(lm.masts || []).map((m) => [m.x, m.z]), ...(lm.type === 'powerline' ? [] : [[lm.x, lm.z]])]; // (a power line's own x, z is where it crosses the tread)

test('six kinds of landmark, one in every half slot that has room, about one in 520 m of route', () => {
  const count = Object.fromEntries(TYPES.map((t) => [t, of(t).length]));
  for (const t of TYPES) assert.ok(count[t] >= 5 && count[t] <= 10, `${count[t]} ${t} in ${KM} km`);
  assert.ok(ALL.length >= 50, `${ALL.length} landmarks`); // (a Sidewinder has none: three of them in 31 km)
  // in order along the trail, and never bunched: the gaps beside a mountain stay empty
  let lo = Infinity;
  let hi = 0;
  let total = 0;
  for (let i = 1; i < ALL.length; i++) {
    assert.ok(ALL[i].s > ALL[i - 1].s);
    const gap = trailLength(ALL[i - 1].s, ALL[i].s);
    lo = Math.min(lo, gap);
    hi = Math.max(hi, gap);
    total += gap;
  }
  const mean = total / (ALL.length - 1);
  assert.ok(lo > 150, `two landmarks ${lo.toFixed(0)} m of trail apart`);
  assert.ok(hi < 2700, `${hi.toFixed(0)} m of trail with no landmark`); // (the longest has a great lake and then a Sidewinder in it: 1.6 km of trail by itself)
  assert.ok(mean > 450 && mean < 800, `one every ${mean.toFixed(0)} m of trail`);
  // every mountain has its tower, every meadow its barn
  for (const p of trailPlaces(0, KM * 1000)) {
    if (p.type === 'mountain') assert.equal(landmarkAt(p.k * 2)?.type, 'tvtower', `no tower on the mountain at ${p.s0}`);
    if (p.type === 'meadow') assert.equal(landmarkAt(p.k * 2)?.type, 'barn', `no barn in the meadow at ${p.s0.toFixed(0)}`);
  }
  // the first of each, where the playtest notes say they are
  const first = Object.fromEntries(TYPES.map((t) => [t, Math.round(of(t)[0].s)]));
  assert.ok(first.watertower > 200 && first.watertower < 320 && first.barn < 600 && first.tvtower > 950 && first.tvtower < 1100, JSON.stringify(first));
});

test('the list is the same however it is asked for', async () => {
  // a fresh copy of the world, asked backwards and in pieces
  const F = await import('../src/world/land.js?fresh');
  const back = [];
  for (let s = Math.floor(KM * 1000 / 700) * 700; s >= 0; s -= 700) back.unshift(...F.trailLandmarks(s, Math.min(s + 700, KM * 1000)));
  assert.equal(back.length, ALL.length);
  back.forEach((b, i) => {
    const a = ALL[i];
    assert.deepEqual([b.j, b.type, b.s, b.x, b.z, b.y, b.yaw, b.solids.length], [a.j, a.type, a.s, a.x, a.z, a.y, a.yaw, a.solids.length]);
  });
  // and the ground under one is the same whether or not the list was built first
  const G = await import('../src/world/land.js?fresh2');
  for (const lm of ALL.slice(0, 12)) assert.equal(G.groundHeight(lm.x + 3, lm.z - 2), groundHeight(lm.x + 3, lm.z - 2));
});

test('nothing stands on the tread, in water, in a cabin yard, at a lookout or in the first 150 m', () => {
  assert.equal(trailLandmarks(0, LANDMARK_START).length, 0);
  const mountains = trailPlaces(0, KM * 1000).filter((p) => p.type === 'mountain');
  for (const lm of ALL) {
    const where = `${lm.type} at ${lm.s.toFixed(0)}`;
    for (const o of lm.solids) assert.ok(solidClearance(o) >= LANDMARK_CLEAR, `${where}: a solid ${solidClearance(o).toFixed(1)} m from the centre line`);
    for (const [x, z] of footprint(lm)) {
      assert.ok(z > LANDMARK_START, `${where}: stands at z ${z.toFixed(0)}`);
      assert.ok(Math.abs(nearestTrail(x, z, nt).d) >= LANDMARK_CLEAR, `${where}: ${Math.abs(nt.d).toFixed(1)} m from the tread`);
      assert.ok(waterAt(x, z) > 3, `${where}: ${waterAt(x, z).toFixed(1)} m from water`);
      assert.ok(cabinDistance(x, z) > 12, `${where}: ${cabinDistance(x, z).toFixed(1)} m from a cabin`);
      for (const m of mountains) assert.ok(Math.hypot(x - m.lx, z - m.lz) > 30, `${where}: at the lookout of ${m.s0}`);
      // only a TV tower stands on a mountain
      if (lm.type !== 'tvtower') assert.equal(L.relief(x, z), 0, `${where}: on a mountain`);
    }
  }
  // the start is as it was: no clearing, no pad, nothing solid
  for (let z = 0; z < LANDMARK_START; z += 3) {
    for (let x = -80; x <= 80; x += 8) {
      assert.equal(landmarkOpen(x, z), 1);
      assert.ok(landmarkDistance(x, z) > 2);
      assert.equal(landmarkCollide(x, z, 0.5, {}), null);
    }
  }
});

test('the riding surface is untouched and the ground never steps round a pad', () => {
  for (const lm of ALL) {
    const where = `${lm.type} at ${lm.s.toFixed(0)}`;
    if (!lm.pad) continue;
    // a pad ends before the tread: along the trail past it, the surface is the tread's own profile
    for (let s = lm.s - 40; s <= lm.s + 40; s += 1) {
      for (const d of [-TRAIL_HALF_WIDTH, 0, TRAIL_HALF_WIDTH]) {
        const x = trailX(s) + d;
        assert.ok(Math.hypot(x - lm.x, s - lm.z) > lm.pad[1], `${where}: the pad reaches the tread`);
      }
      const o = {};
      const y = surfaceHeight(trailX(s), s, o);
      if (o.deck) continue; // (a skills feature's timber on the tread: world/skillplan.js, tests/skills.test.mjs)
      if (o.r > 0) continue; // (ruts in the riding surface: a rut section, tests/ruts.test.mjs)
      if (splitShape(s).w > 0) continue; // (a trail split's island is on the centre line: tests/slowareas.test.mjs)
      assert.ok(Math.abs(y - (trailHeight(s) - 0.05)) < 0.02, `${where}: the tread moved at ${s}`);
    }
    // level under the thing, and no step anywhere out to beyond its edge
    for (let a = 0; a < 6.28; a += 0.4) {
      let prev = groundHeight(lm.x, lm.z);
      for (let r = 0.25; r < lm.pad[1] + 6; r += 0.25) {
        const h = groundHeight(lm.x + Math.cos(a) * r, lm.z + Math.sin(a) * r);
        if (r < lm.pad[0]) assert.ok(Math.abs(h - lm.y) < 0.02, `${where}: pad not level`);
        assert.ok(Math.abs(h - prev) < 0.3, `${where}: the ground steps ${(h - prev).toFixed(2)} m at ${r} m`);
        prev = h;
      }
    }
  }
});

test('the TV tower stands on the crest beside the tread, in the open, and shows from the meadow before', () => {
  const towers = of('tvtower');
  assert.ok(towers.length >= 7); // (ten mountain slots, three of them Sidewinders)
  for (const lm of towers) {
    const m = placeAt(lm.j / 2);
    const where = `tower on the mountain at ${m.s0}`;
    assert.equal(m.type, 'mountain');
    assert.ok(lm.dist > 14 && lm.dist < 22, `${where}: ${lm.dist.toFixed(1)} m from the tread`);
    assert.ok(Math.abs(lm.y - m.level) < 1.5, `${where}: ${(lm.y - m.level).toFixed(1)} m off the level of the crest`);
    assert.ok(Math.hypot(lm.x - m.lx, lm.z - m.lz) > 50, `${where}: too near the lookout`);
    assert.ok(lm.height === TV_HEIGHT && TV_HEIGHT > 140);
    // the fence is passed at a few metres: the nearest side of the compound is 6 to 13 m from the centre line
    const fence = Math.min(...lm.solids.filter((o) => o.hw !== undefined).map(solidClearance));
    assert.ok(fence > 6 && fence < 13, `${where}: the fence is ${fence.toFixed(1)} m from the tread`);
    // bare ground round it (the crest is all but bare anyway)
    for (let a = 0; a < 6.28; a += 0.5) assert.ok(treeDensity(lm.x + Math.cos(a) * 10, lm.z + Math.sin(a) * 10) === 0);
    // guys: three anchors, off the tread, and every wire well overhead wherever a leg of the trail passes under it
    assert.equal(lm.anchors.length, 3);
    for (const a of lm.anchors) {
      assert.ok(Math.abs(nearestTrail(a.x, a.z, nt).d) > 4, `${where}: an anchor ${Math.abs(nt.d).toFixed(1)} m from the tread`);
      for (const top of lm.guyLevels) {
        for (let u = 0.02; u < 1; u += 0.01) {
          const x = lm.x + (a.x - lm.x) * u;
          const z = lm.z + (a.z - lm.z) * u;
          if (Math.abs(nearestTrail(x, z, nt).d) > 2.5) continue;
          const y = lm.y + top + (a.y + 0.9 - lm.y - top) * u;
          assert.ok(y - surfaceHeight(x, z) > 6, `${where}: a guy ${(y - surfaceHeight(x, z)).toFixed(1)} m over the tread`);
        }
      }
    }
    // Seen from the meadow before the mountain (open ground, 500-odd m back): inside the far-draw
    // range of the Low preset (800 m) and its top a good way above any tree line.
    const meadow = placeAt(m.k - 1);
    assert.ok(['meadow', 'greatlake'].includes(meadow.type), meadow.type);
    const ex = trailX(meadow.s0);
    const ey = trailHeight(meadow.s0) + 2;
    const dist = Math.hypot(lm.x - ex, lm.z - meadow.s0);
    const top = (Math.atan2(lm.y + lm.height - ey, dist) * 180) / Math.PI;
    const foot = (Math.atan2(lm.y - ey, dist) * 180) / Math.PI;
    assert.ok(dist > 420 && dist < 640, `${where}: ${dist.toFixed(0)} m from the meadow`);
    assert.ok(top > 14 && foot > 1.5, `${where}: from the meadow its top is ${top.toFixed(1)} degrees up, its foot ${foot.toFixed(1)}`);
    // 25 m trees at the meadow's edge (60 m off at the least) hide up to 23 degrees: the meadow's far end is where it shows whole
    const edge = Math.hypot(lm.x - trailX(meadow.s0 + meadow.half), lm.z - meadow.s0 - meadow.half);
    assert.ok(edge < 560, `${where}: ${edge.toFixed(0)} m from the far end of the meadow`);
  }
});

test('a power line crosses the trail with room to spare, over a cut through the forest', () => {
  for (const lm of of('powerline')) {
    const where = `power line at ${lm.s.toFixed(0)}`;
    assert.equal(lm.pylons.length, 4);
    // the span over the trail: pylons either side of the crossing, the nearer one 25 to 50 m from the tread
    const i = lm.pylons.findIndex((p, k) => k + 1 < lm.pylons.length && p.t < 0 && lm.pylons[k + 1].t > 0);
    assert.ok(i >= 0, where);
    assert.ok(lm.dist > 15 && lm.dist < 45, `${where}: the pylon ahead is ${lm.dist.toFixed(0)} m from the tread`);
    const u = -lm.pylons[i].t / (lm.pylons[i + 1].t - lm.pylons[i].t);
    const over = powerLineHeight(lm, i, u) - surfaceHeight(lm.x, lm.z);
    assert.ok(over > 8, `${where}: the lowest wire is ${over.toFixed(1)} m over the tread`);
    // every span keeps clear of the ground
    for (let k = 0; k + 1 < lm.pylons.length; k++) {
      const p = lm.pylons[k];
      const q = lm.pylons[k + 1];
      for (let v = 0; v <= 1; v += 0.05) {
        const room = powerLineHeight(lm, k, v) - groundHeight(p.x + (q.x - p.x) * v, p.z + (q.z - p.z) * v);
        assert.ok(room > 6, `${where}: a wire ${room.toFixed(1)} m off the ground`);
      }
    }
    // the cut: nothing grows under the line, and the forest is whole 25 m to the side
    const l = lm.line;
    for (let t = l.t0; t <= l.t1; t += 20) {
      assert.equal(treeDensity(l.x + l.ux * t, l.z + l.uz * t), 0, `${where}: trees under the line`);
      assert.equal(landmarkOpen(l.x + l.ux * t + l.uz * 25, l.z + l.uz * t - l.ux * 25), 1);
    }
  }
});

test('towers and turbines stand in open ground that takes in the trail', () => {
  for (const lm of ALL.filter((l) => l.field)) {
    const where = `${lm.type} at ${lm.s.toFixed(0)}`;
    // between the trail and the thing nothing grows, 40 m up and down the trail from it
    for (const ds of [-40, 0, 40]) {
      const s = lm.s + ds;
      for (const d of [4, lm.dist * 0.5, lm.dist]) assert.ok(treeDensity(trailX(s) + lm.side * d, s) < 0.05, `${where}: trees ${d.toFixed(0)} m out at ${ds}`);
    }
    // and the field ends: across the trail from it the forest is as it was
    assert.equal(landmarkOpen(trailX(lm.s) - lm.side * 70, lm.s), 1, where);
    if (lm.type === 'turbines') {
      assert.ok(lm.masts.length >= 2 && lm.dist > 40 && lm.dist < 110, `${where}: ${lm.masts.length} masts, ${lm.dist.toFixed(0)} m off`);
      // the tip of a blade never comes near the ground
      assert.ok(lm.hub - lm.blade > 15);
    } else assert.ok(lm.dist > 17 && lm.dist < 26, `${where}: ${lm.dist.toFixed(1)} m from the tread`);
  }
  assert.equal(ALL.filter((l) => l.field).length, of('turbines').length + of('firetower').length + of('watertower').length);
});

test('a barn stands out in its meadow, doors to the trail', () => {
  for (const lm of of('barn')) {
    const m = placeAt(lm.j / 2);
    assert.equal(m.type, 'meadow');
    assert.ok(lm.dist > 24 && lm.dist < 38 && lm.dist < m.radius, `barn ${lm.dist.toFixed(0)} m off, meadow radius ${m.radius.toFixed(0)}`);
    assert.ok(Math.abs(lm.s - m.s0) < m.half, 'barn outside its meadow');
    // a point out of the front doors is nearer the trail than the barn is
    const [fx, fz] = landmarkPoint(lm, 0, 10);
    assert.ok(Math.abs(nearestTrail(fx, fz, nt).d) < lm.dist - 6, 'the doors face away from the trail');
  }
});

test('every solid part is something to run into, and only that', () => {
  const hit = { nx: 0, nz: 0, depth: 0 };
  let n = 0;
  for (const lm of ALL.slice(0, 18)) {
    for (const o of lm.solids) {
      n++;
      // from inside: pushed out, along a unit normal
      assert.ok(landmarkCollide(o.x + 0.05, o.z + 0.02, 0.2, hit), `${lm.type}: no hit inside a solid`);
      assert.ok(Math.abs(Math.hypot(hit.nx, hit.nz) - 1) < 1e-6 && hit.depth > 0);
      assert.ok(landmarkDistance(o.x, o.z) < 0);
      // moving out by the depth along the normal clears this solid (another may be touching)
      const reach = (o.r !== undefined ? o.r : Math.hypot(o.hw, o.hd)) + 3;
      const a = lm.j * 0.7;
      const [fx, fz] = [o.x + Math.cos(a) * reach, o.z + Math.sin(a) * reach];
      if (landmarkDistance(fx, fz) > 0.6) assert.equal(landmarkCollide(fx, fz, 0.2, hit), null, `${lm.type}: hit ${reach.toFixed(1)} m from a solid`);
    }
  }
  assert.ok(n > 100);
  // riding into the barn's wall, a tower's fence and a pylon's leg is a wipe-out with its own cause
  const collider = { kind: 'landmark', collide: landmarkCollide };
  const into = (x, z, tx, tz) => {
    const sim = new BoardSim([collider], 300);
    sim.obstacles = false;
    const yaw = Math.atan2(tx - x, tz - z);
    const y = surfaceHeight(x, z);
    Object.assign(sim, { x, z, yaw, v: 7, y, fy: y, groundY: y });
    let cause = '';
    sim.onCrash = (c) => (cause = c);
    for (let t = 0; t < 2 && !sim.crashed; t += DT) sim.step(DT, { thr: 0.6, steer: 0, jump: false });
    return cause || sim.crashCause;
  };
  const barn = of('barn')[0];
  assert.equal(into(...landmarkPoint(barn, 0, barn.d / 2 + 5), barn.x, barn.z), 'landmark');
  const tv = of('tvtower')[0];
  assert.equal(into(...landmarkPoint(tv, 2, tv.half + 5), ...landmarkPoint(tv, 2, 0)), 'landmark');
  const leg = of('powerline')[0].solids[5];
  assert.equal(into(leg.x - 3, leg.z - 4, leg.x, leg.z), 'landmark');
});

test('the trail itself rides clean past every kind of landmark', () => {
  const collider = { kind: 'landmark', collide: landmarkCollide };
  for (const type of TYPES) {
    const lm = of(type)[0];
    const sim = new BoardSim([collider], trailAhead(lm.s, -60));
    sim.obstacles = false;
    const end = trailAhead(lm.s, 60);
    let off = 0;
    for (let t = 0; t < 60 && nearestTrail(sim.x, sim.z, nt).s < end; t += DT) {
      sim.step(DT, { thr: autopilotThrottle(sim, cruise(8)(sim)), steer: autopilotSteer(sim), jump: false });
      off = Math.max(off, Math.abs(nearestTrail(sim.x, sim.z, nt).d));
      assert.ok(!sim.crashed, `${type} at ${lm.s.toFixed(0)}: ${sim.crashCause} at z ${sim.z.toFixed(0)}`);
    }
    assert.ok(nt.s >= end - 1 && off < 1.6, `${type}: reached ${nt.s.toFixed(0)} of ${end.toFixed(0)}, ${off.toFixed(1)} m off the line`);
  }
  assert.ok(LANDMARK_PERIOD * 2 === PLACE_PERIOD);
});
