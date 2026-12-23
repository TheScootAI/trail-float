// Slow areas (src/world/slowplan.js): boulder gardens, trail splits and fords. The owner: "Need more
// areas to force a slowdown. Some stream crossings with large flat rocks to go over. Some sections with
// boulders to work around, etc. trail splits but each side is only half as wide."
//
// Everything here is checked on EVERY area of the first 31 km (z 0 to 31200), not the first.
import test from 'node:test';
import assert from 'node:assert/strict';
import { BoardSim, steerToward, trailAim, aimOffset, laneOffset, V_FORD, V_BOULDER, SLAB_SAFE, slowSpeed, trailSpeed } from '../src/rider/physics.js';
import { wrapAngle } from '../src/util.js';
import {
  surfaceHeight, groundHeight, nearestTrail, trailLength, trailAhead, trailX, trailDX, placeAt, PLACE_PERIOD, waterAt, landmarkCollide, trailPlaces, trailSteepDrops,
  trailLongSteeps, trailRutSections, trailPumps, bermStrength, trailSigns, trailSlowSigns, signCollide, trailObstacles, trailBridges, trailDrops, SIGN_OFFSET, TRAIL_HALF_WIDTH,
} from '../src/world/land.js';
import { trailSkills } from '../src/world/skillplan.js';
import { trailBrush } from '../src/world/brushplan.js';
import { blocked } from '../src/world/fauna.js';
import {
  trailBoulders, trailSplits, trailFords, slowZone, slowHold, trailLane, corridorAt, boulderCollide, slabAt, splitShape, fordNear, SLOW_SPAN, SLOW_SPACING, SLOW_SIGN_LEAD,
  BOULDER_LEN, BOULDER_HALF, BOULDER_GAP, BOULDER_R, SPLIT_LEN, SPLIT_TAPER, SPLIT_ISLAND, FORD_DEEP, SLAB_PROUD,
} from '../src/world/slowplan.js';
import { autopilotSteer, autopilotThrottle, cruise, offLine, DT } from './helpers.mjs';
import { world } from './passersby-harness.mjs';

const FAR = 31200;
const gardens = trailBoulders(0, FAR);
const splits = trailSplits(0, FAR);
const fords = trailFords(0, FAR);
const areas = [...gardens, ...splits].sort((a, b) => a.a - b.a);
const name = (z) => `the ${z.kind || 'ford'} at s ${(z.a ?? z.s0).toFixed(0)}`;
const point = (s, d) => {
  const dx = trailDX(s);
  const inv = 1 / Math.sqrt(1 + dx * dx);
  return [trailX(s) + inv * d, s - dx * inv * d];
};
const range = (a, b, step) => {
  const out = [];
  for (let s = a; s <= b; s += step) out.push(s);
  return out;
};
/** Ride from `from` to `to` with the autopilot (on `pick`'s path of a split) at `v`; follow: capped by trailSpeed like every follower. */
function rideThrough(from, to, v, { pick = 1, follow = false, steer = null, seconds = 90 } = {}) {
  const sim = new BoardSim([], from);
  autopilotSteer.pick = pick;
  const r = { sim, crashed: null, vmin: Infinity, vmax: 0, vIn: 0, bonks: 0 };
  sim.onBonk = () => r.bonks++;
  for (let t = 0; t < seconds && sim.z < to; t += DT) {
    const thr = cruise(v)(sim);
    sim.step(DT, { thr: follow ? autopilotThrottle(sim, thr) : thr, steer: steer ? steer(sim) : autopilotSteer(sim), jump: false });
    if (sim.crashed) {
      r.crashed = sim.crashCause;
      break;
    }
    r.vmin = Math.min(r.vmin, sim.v);
    r.vmax = Math.max(r.vmax, sim.v);
  }
  autopilotSteer.pick = 1;
  return r;
}

test('the cycle of imports holds no top-level value: a group is SLOW_SPAN = 4 place slots', () => {
  assert.equal(SLOW_SPAN, 4 * PLACE_PERIOD);
});

test('there are boulder gardens, splits and fords every few km, the same however the list is asked for', () => {
  const km = trailLength(0, FAR) / 1000;
  assert.ok(gardens.length >= 7, `${gardens.length} boulder gardens in ${km.toFixed(1)} km of trail`);
  assert.ok(splits.length >= 7, `${splits.length} splits`);
  // every stream is forded (its bridge is gone); a river keeps its bridge
  const streams = trailPlaces(0, FAR).filter((p) => p.type === 'stream');
  assert.equal(fords.length, streams.length);
  assert.ok(fords.length >= 6);
  for (const br of trailBridges(0, FAR)) assert.equal(br.place.type, 'river');
  const pieces = [];
  for (let s = 0; s < FAR; s += 1700) pieces.push(...trailBoulders(s, s + 1700), ...trailSplits(s, s + 1700));
  assert.deepEqual(pieces.map((z) => z.a).sort((p, q) => p - q), areas.map((z) => z.a));
  for (const z of gardens) assert.ok(z.len >= BOULDER_LEN[0] - 0.5 && z.len <= BOULDER_LEN[1] + 0.5, `${name(z)}: ${z.len.toFixed(0)} m`);
  for (const z of splits) assert.ok(z.len >= SPLIT_LEN[0] - 0.5 && z.len <= SPLIT_LEN[1] + 0.5, `${name(z)}: ${z.len.toFixed(0)} m`);
  for (let i = 1; i < areas.length; i++) assert.ok(areas[i].a0 - areas[i - 1].b0 >= SLOW_SPACING, `${name(areas[i])}: ${(areas[i].a0 - areas[i - 1].b0).toFixed(0)} m after the last`);
});

test('no area overlaps another feature: places, steeps, long steeps, ruts, brush, pump tracks, skills, bridges, berms, warning signs', () => {
  const steeps = trailSteepDrops(0, FAR + 600);
  const longs = trailLongSteeps(0, FAR + 600);
  const ruts = trailRutSections(0, FAR + 600);
  const brush = trailBrush(0, FAR + 600);
  const pumps = trailPumps(0, FAR + 600);
  const skills = trailSkills(0, FAR + 600);
  const bridges = trailBridges(0, FAR + 600);
  const apart = (a0, b0, a, b, margin) => b0 + margin < a || a0 - margin > b;
  for (const z of areas) {
    for (const d of steeps) assert.ok(apart(z.a0, z.b0, d.s - 100, d.end + 20, 0), `${name(z)} and the steep drop at ${d.s.toFixed(0)}`);
    for (const d of longs) assert.ok(apart(z.a0, z.b0, d.a, d.b, 12), `${name(z)} and the long steep at ${d.s.toFixed(0)}`);
    for (const d of ruts) assert.ok(apart(z.a0, z.b0, d.a, d.b, 12), `${name(z)} and the ruts at ${d.s.toFixed(0)}`);
    for (const d of brush) assert.ok(apart(z.a0, z.b0, d.a0, d.b0, 12), `${name(z)} and the brush run at ${d.a.toFixed(0)}`);
    for (const d of pumps) assert.ok(apart(z.a0, z.b0, d.a, d.b, 20), `${name(z)} and the pump track at ${d.a.toFixed(0)}`);
    for (const d of skills) assert.ok(apart(z.a0, z.b0, d.s - d.L / 2, d.s + d.L / 2, 10), `${name(z)} and the ${d.kind} at ${d.s.toFixed(0)}`); // (skillplan.js keeps 12 m of parameter)
    for (const d of bridges) assert.ok(apart(z.a0, z.b0, d.sA, d.sB, 30), `${name(z)} and the bridge at ${d.sA.toFixed(0)}`);
    for (const p of trailPlaces(z.a0 - 600, z.b0 + 600)) {
      if (p.type === 'mountain' || p.type === 'greatlake') assert.ok(apart(z.a0, z.b0, p.s0 - 250, p.s0 + 250, 20), `${name(z)} in the ${p.type} at ${p.s0.toFixed(0)}`);
      if (p.type === 'sidewinder') assert.ok(apart(z.a0, z.b0, p.s0 - p.half, p.s0 + p.half, 20), `${name(z)} in a Sidewinder`);
      if (p.type === 'stream') assert.ok(apart(z.a0, z.b0, p.s0 - 20, p.s0 + 20, 20), `${name(z)} at a ford`);
    }
    for (const s of range(z.a0, z.b0, 1)) assert.equal(bermStrength(s), 0, `${name(z)}: a berm at ${s.toFixed(0)}`);
    for (const g of trailSigns(z.a0 - 80, z.b0 + 80)) assert.ok(g.s < z.a0 || g.s > z.b0, `${name(z)}: a warning sign at ${g.s.toFixed(0)}`);
    // the tread has itself: no rock, root or ledge in the footprint
    for (const o of trailObstacles(z.a0, z.b0)) assert.fail(`${name(z)}: a ${o.type} at ${o.s.toFixed(1)}`);
    for (const d of trailDrops(z.a0, z.b0)) assert.fail(`${name(z)}: a ledge at ${d.s.toFixed(0)}`);
    assert.equal(slowHold((z.a0 + z.b0) / 2), 1);
  }
  for (const f of fords) {
    for (const d of skills) assert.ok(Math.abs(d.s - f.s0) > f.half + 25, `${name(f)} and the ${d.kind} at ${d.s.toFixed(0)}`);
    for (const o of trailObstacles(f.s0 - f.half - 2, f.s0 + f.half + 2)) assert.fail(`${name(f)}: a ${o.type} in the water at ${o.s.toFixed(1)}`);
  }
});

test('nothing solid of a landmark or a sign post stands in a corridor or on a path', () => {
  const out = {};
  for (const z of areas) {
    for (const s of range(z.a, z.b, 0.5)) {
      for (const pick of [1, -1]) {
        const [x, zz] = point(s, trailLane(s, pick));
        assert.equal(landmarkCollide(x, zz, 0.6, out), null, `${name(z)}: a landmark at s ${s.toFixed(1)}`);
        assert.equal(signCollide(x, zz, 0.6, out), null, `${name(z)}: a sign post at s ${s.toFixed(1)}`);
      }
    }
  }
});

test('the riding surface never steps: along every lane and across the paths, every 3 cm', () => {
  const o = {};
  for (const z of areas) {
    for (const d0 of z.kind === 'split' ? [-2.6, -1.8, -1.2, -0.6, 0, 0.6, 1.2, 1.8, 2.6] : [-0.9, -0.45, 0, 0.45, 0.9]) {
      let last = null;
      for (let s = z.a0; s <= z.b0; s += 0.03) {
        const [x, zz] = point(s, d0 + (z.kind === 'boulders' ? trailLane(s) : 0));
        const y = surfaceHeight(x, zz, o);
        if (last !== null) assert.ok(Math.abs(y - last) < 0.03, `${name(z)}: a step of ${(y - last).toFixed(3)} m at s ${s.toFixed(2)}, d ${d0}`);
        last = y;
      }
    }
  }
  for (const f of fords) {
    for (const d0 of [-1.5, -0.9, -0.3, 0, 0.3, 0.9, 1.5]) {
      let last = null;
      for (let s = f.s0 - f.half - 6; s <= f.s0 + f.half + 6; s += 0.03) {
        const [x, zz] = point(s, d0);
        const g = surfaceHeight(x, zz, o);
        const y = g + slabAt(x, zz, g); // (a slab rides as a bump on the surface: physics.js)
        if (last !== null) assert.ok(Math.abs(y - last) < 0.04, `${name(f)}: a step of ${(y - last).toFixed(3)} m at ${(s - f.s0).toFixed(2)}, d ${d0}`);
        last = y;
      }
    }
  }
});

test('a boulder garden always leaves a clear line at least 1 m wide, its boulders 0.9 m apart, never a wall', () => {
  for (const z of gardens) {
    assert.ok(z.rocks.length >= 8, `${name(z)}: ${z.rocks.length} boulders`);
    for (const q of z.rocks) assert.ok(q.r >= BOULDER_R[0] * 0.8 - 1e-9 && q.r <= BOULDER_R[1] + 1e-9);
    for (let i = 0; i < z.rocks.length; i++) {
      for (let j = i + 1; j < z.rocks.length; j++) {
        const p = z.rocks[i];
        const q = z.rocks[j];
        assert.ok(Math.hypot(p.x - q.x, p.z - q.z) - p.r - q.r >= BOULDER_GAP - 0.05, `${name(z)}: two boulders ${(Math.hypot(p.x - q.x, p.z - q.z) - p.r - q.r).toFixed(2)} m apart`);
      }
    }
    // the clear width across the trail through the corridor's centre line, every 25 cm of trail parameter
    let narrowest = Infinity;
    let blocking = 0;
    for (const s of range(z.a, z.b, 0.25)) {
      const lane = trailLane(s);
      const free = (d) => boulderCollide(...point(s, d), 0, {}) === null;
      assert.ok(free(lane), `${name(z)}: the corridor's line is in a boulder at s ${s.toFixed(2)}`);
      let lo = lane;
      let hi = lane;
      while (lo > lane - 3 && free(lo - 0.02)) lo -= 0.02;
      while (hi < lane + 3 && free(hi + 0.02)) hi += 0.02;
      narrowest = Math.min(narrowest, hi - lo);
      if (!free(0)) blocking++;
    }
    assert.ok(narrowest >= 1.0, `${name(z)}: the clear line narrows to ${narrowest.toFixed(2)} m`);
    assert.ok(narrowest >= 2 * BOULDER_HALF - 0.1);
    // and the boulders stand in the way of the centre line: a slalom, not a fence beside the trail (at least two of them across it)
    const across = z.rocks.filter((q) => { const nt = nearestTrail(q.x, q.z, {}); return Math.abs(nt.d) < q.r - 0.15; });
    assert.ok(across.length >= 2 && blocking >= 4, `${name(z)}: ${across.length} boulders across the centre line, blocking it at ${blocking} samples`);
  }
});

test('a split is two paths half as wide as the tread round an island 2 to 4 m wide', () => {
  const o = {};
  for (const z of splits) {
    assert.ok(z.island >= SPLIT_ISLAND[0] && z.island <= SPLIT_ISLAND[1]);
    const mid = (z.a + z.b) / 2;
    // across the middle: where the surface is tread (out.t, what the terrain paints and physics.js rides)
    const runs = [];
    let run = null;
    for (let d = -4; d <= 4; d += 0.01) {
      groundHeight(...point(mid, d), o);
      const on = o.t <= TRAIL_HALF_WIDTH;
      if (on && !run) runs.push((run = [d, d]));
      else if (on) run[1] = d;
      else run = null;
    }
    assert.equal(runs.length, 2, `${name(z)}: ${runs.length} stretches of tread across its middle`);
    for (const [a, b] of runs) assert.ok(Math.abs(b - a - 0.8) < 0.04, `${name(z)}: a path ${(b - a).toFixed(2)} m wide`);
    const island = runs[1][0] - runs[0][1];
    assert.ok(island > 2 * SPLIT_ISLAND[0] - 0.05 && island < 2 * SPLIT_ISLAND[1] + 0.05, `${name(z)}: an island ${island.toFixed(2)} m wide`);
    // symmetric about the centre line
    assert.ok(Math.abs(runs[0][0] + runs[1][1]) < 0.04);
    // and a single tread of 1.6 m before and after
    for (const s of [z.a - 2, z.b + 2]) {
      let on = 0;
      for (let d = -2; d <= 2; d += 0.01) if (groundHeight(...point(s, d), o) !== null && o.t <= TRAIL_HALF_WIDTH) on += 0.01;
      assert.ok(Math.abs(on - 1.6) < 0.05, `${name(z)}: ${on.toFixed(2)} m of tread at s ${s.toFixed(0)}`);
    }
    // the fork grows in over SPLIT_TAPER, with no jump in where the paths are
    let last = 0;
    for (const s of range(z.a, z.b, 0.25)) {
      const c = splitShape(s).c;
      assert.ok(Math.abs(c - last) < 0.12, `${name(z)}: the paths jump ${(c - last).toFixed(2)} m at s ${s.toFixed(2)}`);
      last = c;
    }
    assert.ok(trailLength(z.a, z.b) > z.len + 2 * SPLIT_TAPER - 2);
  }
});

test('a ford: shallow over the whole riffle, 6 to 14 flat slabs 0.9 to 1.6 m across, their tops just above the water', () => {
  const w = {};
  for (const f of fords) {
    assert.ok(f.slabs.length >= 6 && f.slabs.length <= 14, `${name(f)}: ${f.slabs.length} slabs`);
    assert.ok(2 * f.half >= 8 && 2 * f.half <= 16);
    for (const q of f.slabs) {
      assert.ok(2 * q.b >= 0.9 - 1e-9 && 2 * q.b <= 1.6 + 1e-9, `${name(f)}: a slab ${(2 * q.b).toFixed(2)} m across`);
      assert.ok(Math.abs(q.top - f.water - SLAB_PROUD) < 1e-9);
    }
    // the line crosses: slabs along the whole bed, staggered either side
    const line = f.slabs.filter((q) => q.role === 'line');
    assert.ok(line.length >= 3 && line.some((q) => q.d > 0) && line.some((q) => q.d < 0));
    // wherever a wheel can be in the riffle, the water is under WADE_DEPTH (0.22): no swim
    let wet = 0;
    for (const s of range(f.s0 - f.half - 2, f.s0 + f.half + 2, 0.2)) {
      for (const d of [-2.4, -1.5, -0.8, 0, 0.8, 1.5, 2.4]) {
        const [x, z] = point(s, d);
        if (waterAt(x, z, w) >= 0) continue;
        wet++;
        const deep = w.level - surfaceHeight(x, z);
        assert.ok(deep < 0.15, `${name(f)}: ${deep.toFixed(2)} m of water at ${(s - f.s0).toFixed(1)}, d ${d}`);
      }
    }
    assert.ok(wet > 50, `${name(f)}: hardly any water (${wet})`);
    const [x, z] = point(f.s0, 0);
    waterAt(x, z, w);
    assert.ok(Math.abs(w.level - surfaceHeight(x, z) - FORD_DEEP) < 0.03, 'the gravel lies FORD_DEEP under the water at the crossing');
  }
});

test('which path is the left one is found by riding it: pick +1 rides on the rider\'s left', () => {
  for (const z of splits) {
    const sim = new BoardSim([], z.a - 30);
    autopilotSteer.pick = 1;
    for (let t = 0; t < 60 && sim.z < (z.a + z.b) / 2; t += DT) sim.step(DT, { thr: cruise(4)(sim), steer: autopilotSteer(sim) });
    const nt = nearestTrail(sim.x, sim.z, {});
    const [cx, cz] = point(nt.s, 0);
    // board +X (cos yaw, -sin yaw) is the rider's left (physics.js header)
    const left = (sim.x - cx) * Math.cos(sim.yaw) - (sim.z - cz) * Math.sin(sim.yaw);
    assert.ok(left > z.island, `${name(z)}: ${left.toFixed(2)} m to the left`);
  }
});

test('the autopilot rides every area at 3, 5 and 7 m/s without a wipe-out (both paths of a split), and its followers slow for them', () => {
  for (const z of areas) {
    for (const v of [3, 5, 7]) {
      for (const pick of z.kind === 'split' ? [1, -1] : [1]) {
        const r = rideThrough(z.a0 - 30, z.b0 + 10, v, { pick });
        assert.equal(r.crashed, null, `${name(z)} at ${v} m/s (path ${pick}): ${r.crashed}`);
        assert.ok(r.sim.z >= z.b0 + 10, `${name(z)} at ${v} m/s: stuck at ${r.sim.z.toFixed(0)}`);
      }
    }
    // a follower (the friends, the menu backdrop) slows for it
    assert.ok(slowSpeed((z.a + z.b) / 2) <= 5.01 && trailSpeed((z.a + z.b) / 2) <= 5.01);
    assert.equal(slowSpeed(z.a0 - 200), Infinity);
  }
  for (const f of fords) {
    for (const v of [3, 5, 7]) {
      const r = rideThrough(f.s0 - f.half - 40, f.s0 + f.half + 10, v);
      assert.equal(r.crashed, null, `${name(f)} at ${v} m/s: ${r.crashed}`);
    }
    assert.ok(Math.abs(slowSpeed(f.s0) - V_FORD) < 1e-9);
  }
});

test('a ford is heavy going: speed bleeds off in the water, and a follower at V_FORD crosses without stalling', () => {
  for (const f of fords) {
    // ridden in at 7 m/s and let go at the water's edge: the gravel takes most of it within the riffle
    const sim = new BoardSim([], f.s0 - f.half - 30);
    let vEdge = null;
    let vMid = null;
    for (let t = 0; t < 30 && sim.z < f.s0 + 1; t += DT) {
      const inWater = sim.z > f.s0 - f.half;
      if (inWater && vEdge === null) vEdge = sim.v;
      sim.step(DT, { thr: inWater ? 0 : cruise(7)(sim), steer: autopilotSteer(sim) });
    }
    vMid = sim.v;
    assert.ok(vEdge > 6.5 && vMid < vEdge - 2, `${name(f)}: ${vEdge?.toFixed(1)} m/s at the edge, ${vMid.toFixed(1)} in the middle`);
    // a follower
    const r = rideThrough(f.s0 - f.half - 40, f.s0 + f.half + 10, 6, { follow: true });
    assert.equal(r.crashed, null);
    assert.ok(r.sim.z >= f.s0 + f.half + 10, `${name(f)}: a follower stalled at ${(r.sim.z - f.s0).toFixed(1)}`);
  }
});

test('a slab met fast knocks like a rock; rolled onto slowly it does not', () => {
  for (const f of fords) {
    const q = f.slabs.filter((s) => s.role === 'line')[0];
    // straight at its middle from 25 m back along the trail
    const at = (v) => {
      const sim = new BoardSim([], trailAhead(q.s, -25));
      let knocks = 0;
      sim.onBonk = () => sim.z > q.z - 3 && knocks++;
      const steer = (s) => (s.z < q.z - 0.6 ? steerToward(wrapAngle(Math.atan2(q.x - s.x, q.z - s.z) - s.yaw)) : 0);
      for (let t = 0; t < 20 && sim.z < q.z + 1; t += DT) sim.step(DT, { thr: cruise(v)(sim), steer: steer(sim) });
      return knocks;
    };
    assert.ok(at(7.5) >= 1, `${name(f)}: no knock at 7.5 m/s`);
    assert.equal(at(SLAB_SAFE - 1.2), 0, `${name(f)}: a knock at walking pace`);
  }
});

test('a boulder is solid: ridden into fast it is a wipe-out (rock); brushed slowly it only stops the board', () => {
  // the centre line runs through the gate boulders: a rider who does not weave meets one
  const centre = (sim) => {
    const nt = nearestTrail(sim.x, sim.z, {});
    const aim = trailAim(nt.s, sim.v);
    const tz = trailAhead(nt.s, aim);
    const dx = trailDX(tz);
    const off = aimOffset(nt.s, tz, sim.v, aim) / Math.sqrt(1 + dx * dx);
    return steerToward(wrapAngle(Math.atan2(trailX(tz) + off - sim.x, tz - dx * off - sim.z) - sim.yaw));
  };
  for (const z of gardens) {
    const fast = rideThrough(z.a - 30, z.b + 5, 7, { steer: centre, seconds: 30 });
    assert.equal(fast.crashed, 'rock', `${name(z)}: down the centre line at 7 m/s: ${fast.crashed}`);
    const slow = rideThrough(z.a - 10, z.b + 5, 1.3, { steer: centre, seconds: 40 });
    assert.equal(slow.crashed, null, `${name(z)}: down the centre line at 1.3 m/s: ${slow.crashed}`);
    assert.ok(slow.sim.z < z.b, `${name(z)}: rode straight through at 1.3 m/s`);
  }
});

test('a split\'s island is heavy going and off the tread; either path rides as tread', () => {
  for (const z of splits) {
    const mid = (z.a + z.b) / 2;
    const v = {};
    for (const [what, lane] of [['island', () => 0], ['path', (s) => trailLane(s, 1)]]) {
      const sim = new BoardSim([], trailAhead(mid, -12));
      // put it on its line at 6 m/s
      const s0 = trailAhead(mid, -12);
      const [x, zz] = point(s0, lane(s0));
      sim.x = x;
      sim.z = zz;
      sim.v = 6;
      let onTrail = 1;
      for (let t = 0; t < 1.5; t += DT) {
        const nt = nearestTrail(sim.x, sim.z, {});
        const aimS = trailAhead(nt.s, 4);
        const [ax, az] = point(aimS, lane(aimS));
        sim.step(DT, { thr: 0, steer: steerToward(wrapAngle(Math.atan2(ax - sim.x, az - sim.z) - sim.yaw)) });
        onTrail = Math.min(onTrail, sim.onTrail);
        if (sim.crashed) break;
      }
      v[what] = { v: sim.v, onTrail, crashed: sim.crashed };
    }
    assert.ok(v.path.onTrail > 0.95 && v.island.onTrail < 0.05, `${name(z)}: onTrail ${v.path.onTrail.toFixed(2)} on a path, ${v.island.onTrail.toFixed(2)} on the island`);
    assert.ok(v.island.v < v.path.v - 2, `${name(z)}: ${v.island.v.toFixed(1)} m/s after 1.5 s on the island, ${v.path.v.toFixed(1)} on a path`);
  }
});

test('friends ride every area at 10 and 15 mph: nobody falls, nobody is left behind; in a split two friends take a path each', () => {
  for (const z of [...areas, ...fords.map((f) => ({ ...f, kind: 'ford', a: f.s0 - f.half, b: f.s0 + f.half, a0: f.s0 - f.half - 30, b0: f.s0 + f.half + 10 }))]) {
    for (const mph of [10, 15]) {
      const w = world({ start: z.a0 - 90, friends: 2, every: [1e9, 1e9] });
      let both = 0;
      const check = () => {
        for (const b of w.buddies) assert.ok(!b.sim.crashed, `${name(z)} at ${mph} mph: a friend came off (${b.sim.crashCause}) at ${b.sim.z.toFixed(1)}`);
        if (z.kind === 'split') {
          const [p, q] = w.buddies.map((b) => nearestTrail(b.sim.x, b.sim.z, {}));
          if (p.s > z.a + SPLIT_TAPER + 3 && p.s < z.b - SPLIT_TAPER - 3 && q.s > z.a + SPLIT_TAPER + 3 && q.s < z.b - SPLIT_TAPER - 3) {
            both++;
            assert.ok(Math.sign(p.d) !== Math.sign(q.d), `${name(z)} at ${mph} mph: both friends on one path`);
          }
        }
      };
      for (let i = 0; i < 200 && w.player.z < z.b0 + 40; i++) w.run(1, mph / 2.23694, check);
      assert.ok(w.player.z >= z.b0 + 40, `${name(z)} at ${mph} mph: the player never got through`);
      for (const b of w.buddies) assert.ok(b.sim.z > z.b - 80, `${name(z)} at ${mph} mph: a friend fell far behind (at s ${b.sim.z.toFixed(0)})`);
    }
  }
});

test('each area has its sign before it, beside the tread, its post solid; animals and posts keep out', () => {
  const signs = trailSlowSigns(0, FAR);
  assert.equal(signs.length, areas.length + fords.length);
  const out = {};
  for (const g of signs) {
    const z = g.area;
    const at = z.kind ? z.a : z.s0 - z.half;
    const lead = trailLength(g.s, at);
    assert.ok(lead > SLOW_SIGN_LEAD - 7 && lead < SLOW_SIGN_LEAD + 7, `${g.kind} sign ${lead.toFixed(1)} m before it`);
    const nt = nearestTrail(g.x, g.z, {});
    assert.ok(Math.abs(Math.abs(nt.d) - SIGN_OFFSET) < 0.2);
    assert.ok(signCollide(g.x, g.z, 0.2, out), 'its post is solid');
    assert.ok(['ford', 'boulders', 'split'].includes(g.kind));
  }
  for (const z of areas) {
    for (const s of range(z.a, z.b, 4)) for (const d of [-2, 0, 2]) assert.ok(blocked(...point(s, d)), `${name(z)}: an animal could stand at s ${s.toFixed(0)}, ${d} m`);
  }
  for (const f of fords) for (const d of [-2, 0, 2]) assert.ok(blocked(...point(f.s0, d)));
  assert.ok(fordNear(fords[0].s0));
  assert.equal(slowZone(-100), null);
  // the off-line measure the other tests use: 0 on a lane
  const z = splits[0];
  const [x, zz] = point((z.a + z.b) / 2, trailLane((z.a + z.b) / 2, -1));
  assert.ok(offLine(x, zz) < 1e-6);
  assert.ok(Math.abs(corridorAt(gardens[0], 0)) < 1e-9);
});
