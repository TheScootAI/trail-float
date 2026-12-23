// Slow areas (src/world/slowplan.js): boulder gardens, trail splits and fords. The owner: "Need more
// areas to force a slowdown. Some stream crossings with large flat rocks to go over. Some sections with
// boulders to work around, etc. trail splits but each side is only half as wide."
// Then: "For the stream crossing the rocks need to be closer together all the way across like you could
// actually ride over them. And I can drive full throttle into them and i just slow down, but i should crash
// if I don't go like 12mph or less through it is what I meant. They are areas that require slowdown, not
// force slowdown. Same for any other areas you added for slow down spots."
//
// Everything here is checked on EVERY area of the first 31 km (z 0 to 31200), not the first.
import test from 'node:test';
import assert from 'node:assert/strict';
import { BoardSim, steerToward, trailAim, aimOffset, laneOffset, V_FORD, V_BOULDER, V_SPLIT, SLOW_CRASH, SLOW_BACK, slowSpeed, trailSpeed, CLIP_V, CLIP_VN } from '../src/rider/physics.js';
import { applyControls, holdThrottle } from '../src/controls.js';
import { wrapAngle, deepestOverlap } from '../src/util.js';
import {
  surfaceHeight, groundHeight, nearestTrail, cabinDistance, trailLength, trailAhead, trailX, trailDX, placeAt, PLACE_PERIOD, waterAt, landmarkCollide, trailPlaces, trailSteepDrops,
  trailLongSteeps, trailRutSections, trailPumps, bermStrength, trailSigns, trailSlowSigns, signCollide, trailObstacles, trailBridges, trailDrops, SIGN_OFFSET, TRAIL_HALF_WIDTH,
} from '../src/world/land.js';
import { trailSkills } from '../src/world/skillplan.js';
import { trailBrush } from '../src/world/brushplan.js';
import { blocked } from '../src/world/fauna.js';
import {
  trailBoulders, trailSplits, trailFords, slowZone, slowHold, trailLane, corridorAt, boulderCollide, slabAt, splitShape, fordNear, SLOW_SPAN, SLOW_SIGN_LEAD, areaSpacing, SPLIT_SPACING,
  BOULDER_LEN, BOULDER_MIN, GARDEN_SPLIT_SPACING, GARDEN_STEEP, BOULDER_HALF, BOULDER_GAP, BOULDER_R, SPLIT_LEN, SPLIT_TAPER, SPLIT_ISLAND, SPLIT_HALF, FORD_DEEP, SLAB_PROUD, SLAB_STAGGER, FLANK_GAP, FLANK_REACH, FLANK_R, FLANK_COVER, FLANK_RUN, BOULDER_MID, SKILLS_PICK, PATH_SWERVE_HALF, PATH_ROCK_CLEAR,
} from '../src/world/slowplan.js';
import { splitBeams, skillPoint, skillLocal, skillLineY, skillDeckAt } from '../src/world/skillplan.js';
import { autopilotSteer, autopilotThrottle, cruise, inParts, offLine, DT } from './helpers.mjs';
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
/** Ride from `from` to `to` with the autopilot (on `pick`'s path of a split) at `v`; follow: capped by trailSpeed like every follower; redwood: Redwood's own throttle holding v (controls.js). */
function rideThrough(from, to, v, { pick = 1, follow = false, steer = null, seconds = 90, redwood = false, slowFalls = true } = {}) {
  const sim = new BoardSim([], from);
  sim.slowFalls = slowFalls;
  autopilotSteer.pick = pick;
  const r = { sim, crashed: null, vmin: Infinity, vmax: 0, vIn: 0, bonks: 0, bumps: 0 };
  sim.onBonk = () => r.bonks++;
  sim.onBump = () => r.bumps++; // (a bounce off a boulder below crash speed: the controller's knock)
  for (let t = 0; t < seconds && sim.z < to; t += DT) {
    const thr = redwood ? holdThrottle(sim.v, v) : cruise(v)(sim);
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
  assert.ok(gardens.length >= 6, `${gardens.length} boulder gardens in ${km.toFixed(1)} km of trail`); // (6 since the first grand hill took the one at 6892)
  assert.ok(splits.length >= 10, `${splits.length} splits`); // (11 since "add more trail splits ... make the split last WAY longer", 2026-11-30: room for 150 m and more is the limit)
  // every stream is forded (its bridge is gone); a river keeps its bridge
  const streams = trailPlaces(0, FAR).filter((p) => p.type === 'stream');
  assert.equal(fords.length, streams.length);
  assert.ok(fords.length >= 6);
  for (const br of trailBridges(0, FAR)) assert.equal(br.place.type, 'river');
  const pieces = [];
  for (let s = 0; s < FAR; s += 1700) pieces.push(...trailBoulders(s, s + 1700), ...trailSplits(s, s + 1700));
  assert.deepEqual(pieces.map((z) => z.a).sort((p, q) => p - q), areas.map((z) => z.a));
  // (the owner, 2026-12-01: "make the rock boulder sections twice as long, they are great", then "And loosening the garden
  // spacing still feels like it would help": each asks for BOULDER_LEN, 80 to 146 m, and is 80 at the least (BOULDER_MIN);
  // measured: 84, 92, 81, 125, 86 and 105 m, 573 m in all; 340 before the first change, 444 after it)
  for (const z of gardens) assert.ok(z.len >= BOULDER_MIN - 0.5 && z.len <= BOULDER_LEN[1] + 0.5, `${name(z)}: ${z.len.toFixed(0)} m`);
  assert.equal(BOULDER_MIN, BOULDER_LEN[0]);
  assert.ok(gardens.reduce((n, z) => n + z.len, 0) >= 560, gardens.map((z) => z.len.toFixed(0)).join(' '));
  for (const z of splits) assert.ok(z.len >= SPLIT_LEN[0] - 0.5 && z.len <= SPLIT_LEN[1] + 0.5, `${name(z)}: ${z.len.toFixed(0)} m`);
  // (a garden laid out after a split keeps GARDEN_SPLIT_SPACING from it; a split keeps SPLIT_SPACING from a garden of a group before it)
  for (let i = 1; i < areas.length; i++) {
    const [p, q] = [areas[i - 1], areas[i]];
    const need = p.kind !== q.kind ? (q.kind === 'split' && q.g > p.g ? SPLIT_SPACING : GARDEN_SPLIT_SPACING) : areaSpacing(q.kind, p.kind);
    assert.ok(q.a0 - p.b0 >= need, `${name(q)}: ${(q.a0 - p.b0).toFixed(0)} m after the last`);
  }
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
    for (const d of steeps) assert.ok(apart(z.a0, z.b0, d.s - (z.kind === 'boulders' ? GARDEN_STEEP : 100), d.end + 20, 0), `${name(z)} and the steep drop at ${d.s.toFixed(0)}`); // (a garden ends 60 m before its sign at the nearest: GARDEN_STEEP)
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
    for (const q of z.rocks) {
      if (q.role === 'flank') assert.ok(q.r >= FLANK_R[0] - 1e-9 && q.r <= FLANK_R[1] + 1e-9);
      else assert.ok(q.r >= BOULDER_R[0] * 0.8 - 1e-9 && q.r <= BOULDER_R[1] + 1e-9);
    }
    // never a wall: any two boulders 0.9 m apart (BOULDER_GAP), two of the flanks FLANK_GAP 1.5 m (the owner: "You built a wall on either side.  I meant to just have a them scattered")
    for (let i = 0; i < z.rocks.length; i++) {
      for (let j = i + 1; j < z.rocks.length; j++) {
        const p = z.rocks[i];
        const q = z.rocks[j];
        const gap = Math.hypot(p.x - q.x, p.z - q.z) - p.r - q.r;
        assert.ok(gap >= (p.role === 'flank' && q.role === 'flank' ? FLANK_GAP : BOULDER_GAP - 0.05), `${name(z)}: two boulders (${p.role}, ${q.role}) ${gap.toFixed(2)} m apart`);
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

test('a ford: shallow over the whole riffle, 10 to 28 flat slabs 0.9 to 1.7 m across, their tops just above the water', () => {
  const w = {};
  for (const f of fords) {
    assert.ok(f.slabs.length >= 10 && f.slabs.length <= 28, `${name(f)}: ${f.slabs.length} slabs`);
    assert.ok(2 * f.half >= 8 && 2 * f.half <= 16);
    for (const q of f.slabs) {
      assert.ok(2 * q.b >= 0.9 - 1e-9 && 2 * q.b <= 1.7 + 1e-9, `${name(f)}: a slab ${(2 * q.b).toFixed(2)} m across`);
      assert.ok(Math.abs(q.top - f.water - SLAB_PROUD) < 1e-9);
    }
    // the line crosses: slabs along the whole bed, close to the centre line
    const line = f.slabs.filter((q) => q.role === 'line');
    assert.ok(line.length >= 8 && line.every((q) => Math.abs(q.d) <= SLAB_STAGGER + 1e-9), `${name(f)}: ${line.length} slabs in its line`);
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

// "the rocks need to be closer together all the way across like you could actually ride over them"
test('a ford\'s slabs make one path from bank to bank: on and 20 cm either side of the centre line the wheel is never in the water, never back down on the gravel', () => {
  const w = {};
  for (const f of fords) {
    for (const d of [-0.2, 0, 0.2]) {
      let on = null; // where the wheel is first held up by a slab
      let off = null; // ... and last
      let wet = 0;
      let dip = 0;
      for (let s = f.s0 - f.half - 3; s <= f.s0 + f.half + 3; s += 0.03) {
        const [x, z] = point(s, d);
        const g = surfaceHeight(x, z);
        const b = slabAt(x, z, g);
        if (waterAt(x, z, w) < 0 && w.level > g + b) wet++;
        if (b > 0) {
          on ??= s;
          off = s;
          dip = Math.max(dip, f.top - g - b);
        }
      }
      assert.equal(wet, 0, `${name(f)}, d ${d}: the wheel in the water at ${wet} samples`);
      assert.ok(on !== null, `${name(f)}, d ${d}: no slab`);
      // between the first slab and the last, the slabs hold it all the way: their tops meet, a couple of centimetres at most between two
      for (let s = on; s <= off; s += 0.03) {
        const [x, z] = point(s, d);
        const g = surfaceHeight(x, z);
        assert.ok(slabAt(x, z, g) > 0 || g >= f.top - 0.005, `${name(f)}, d ${d}: back on the gravel at ${(s - f.s0).toFixed(2)}`);
      }
      assert.ok(dip < 0.04, `${name(f)}, d ${d}: the slabs' tops dip ${dip.toFixed(3)} m between two`);
    }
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

for (const [i, { part, items }] of inParts(areas, 3).entries()) test(`the autopilot rides every area at 3, 5 m/s and 12 mph without a wipe-out (both paths of a split), Redwood at 10 and 13 mph too, and its followers slow for them (${part})`, () => {
  for (const z of items) {
    for (const v of [3, 5, 12 / 2.23694]) {
      for (const pick of z.kind === 'split' ? [1, -1] : [1]) {
        const r = rideThrough(z.a0 - 30, z.b0 + 10, v, { pick, seconds: 200 });
        assert.equal(r.crashed, null, `${name(z)} at ${v} m/s (path ${pick}): ${r.crashed}`);
        assert.ok(r.sim.z >= z.b0 + 10, `${name(z)} at ${v} m/s: stuck at ${r.sim.z.toFixed(0)}`);
      }
    }
    for (const mph of [10, 13]) {
      const r = rideThrough(z.a0 - 30, z.b0 + 10, mph / 2.23694, { redwood: true, seconds: 200 });
      assert.equal(r.crashed, null, `${name(z)}, Redwood at ${mph} mph: ${r.crashed}`);
    }
    // a follower (the friends, the menu backdrop) slows for it
    assert.ok(slowSpeed((z.a + z.b) / 2) <= (z.kind === 'split' ? V_SPLIT : V_BOULDER) + 0.01 && trailSpeed((z.a + z.b) / 2) <= V_SPLIT + 0.01); // (a split's plain path at 20 mph: friends keep up, buddy.js LEFT_BEHIND)
    if (!areas.some((q) => q !== z && q.b0 > z.a0 - 260 && q.a0 < z.a0 - 140)) assert.equal(slowSpeed(z.a0 - 200), Infinity); // (a split may stand SPLIT_SPACING from another area)
  }
  for (const f of inParts(fords, 3)[i].items) {
    for (const v of [3, 5, 12 / 2.23694]) {
      const r = rideThrough(f.s0 - f.half - 40, f.s0 + f.half + 10, v);
      assert.equal(r.crashed, null, `${name(f)} at ${v} m/s: ${r.crashed}`);
      assert.equal(r.bonks, 0, `${name(f)} at ${v} m/s: a slab knocked the board`);
    }
    for (const mph of [10, 13]) {
      const r = rideThrough(f.s0 - f.half - 40, f.s0 + f.half + 10, mph / 2.23694, { redwood: true });
      assert.equal(r.crashed, null, `${name(f)}, Redwood at ${mph} mph: ${r.crashed}`);
    }
    assert.ok(Math.abs(slowSpeed(f.s0) - V_FORD) < 1e-9);
    const r = rideThrough(f.s0 - f.half - 40, f.s0 + f.half + 10, 6, { follow: true });
    assert.equal(r.crashed, null);
    assert.ok(r.sim.z >= f.s0 + f.half + 10, `${name(f)}: a follower stalled at ${(r.sim.z - f.s0).toFixed(1)}`);
  }
});

// "They are areas that require slowdown, not force slowdown."
test('too fast is a fall, not a slowdown: at 15 and 20 mph, held, every ford is a wipe-out (rock), a fall there starts again before it, and a split or a boulder garden is no limit (the boulders themselves are solid)', () => {
  const all = [...areas.map((z) => ({ z, from: z.a0 - 30, to: z.b0 + 10 })), ...fords.map((f) => ({ z: f, from: f.s0 - f.half - 40, to: f.s0 + f.half + 10 }))];
  for (const { z, from, to } of all) {
    for (const mph of [15, 20]) {
      for (const pick of z.kind === 'split' ? [1, -1] : [1]) {
        for (const redwood of [false, true]) {
          const r = rideThrough(from, to, mph / 2.23694, { pick, redwood });
          if (z.kind === 'split') assert.ok(!r.crashed, `${name(z)} at ${mph} mph${redwood ? ' (Redwood)' : ''}, path ${pick}: ${r.crashed}`);
          else if (z.kind === 'boulders') continue; // (no limit: the autopilot's weave may or may not clip one at speed)
          else assert.equal(r.crashed, 'rock', `${name(z)} at ${mph} mph${redwood ? ' (Redwood)' : ''}, path ${pick}: ${r.crashed}`);
        }
      }
    }
    if (z.kind) continue; // (a split or garden: no limit)
    // the fall is the full wipe-out; respawn() puts the rider SLOW_BACK before the area, at a standstill
    const r = rideThrough(from, to, 20 / 2.23694);
    const a = z.kind ? z.a : z.s0 - z.half - 1;
    r.sim.respawn();
    const back = trailLength(nearestTrail(r.sim.x, r.sim.z, {}).s, a);
    assert.ok(Math.abs(back - SLOW_BACK) < 1 && r.sim.v === 0, `${name(z)}: started again ${back.toFixed(1)} m of trail before it`);
  }
  // friends never are: SLOW_CRASH holds only for a sim with slowFalls
  const f = fords[0];
  const sim = new BoardSim([], f.s0 - f.half - 40);
  sim.slowFalls = false;
  for (let t = 0; t < 20 && sim.z < f.s0 + f.half + 5; t += DT) sim.step(DT, { thr: cruise(8)(sim), steer: autopilotSteer(sim) });
  assert.equal(sim.crashed, false, `slowFalls false: ${sim.crashCause}`);
  assert.ok(V_FORD < SLOW_CRASH && V_BOULDER < SLOW_CRASH); // (only a ford throws for SLOW_CRASH; a split's V_SPLIT is 20 mph, its plain path tested at that below)
});

test('nothing in a ford drags: coasting in at 13 mph the board crosses losing about what plain tread takes', () => {
  for (const f of fords) {
    const sim = new BoardSim([], f.s0 - f.half - 30);
    sim.slowFalls = false;
    let vIn = null;
    let worst = 0; // the hardest slowing on the slabs' flat tops (m/s^2)
    let wet = 0;
    let bonks = 0;
    sim.onBonk = () => bonks++;
    for (let t = 0; t < 30 && sim.z < f.s0 + f.half + 1; t += DT) {
      const inside = sim.z > f.s0 - f.half - 1;
      if (inside && vIn === null) vIn = sim.v;
      const v0 = sim.v;
      sim.step(DT, { thr: inside ? 0 : cruise(5.8)(sim), steer: autopilotSteer(sim) });
      if (sim.bump > 0.15 && Math.abs(sim.slope) < 0.01) worst = Math.max(worst, (v0 - sim.v) / DT);
      wet += sim.wet;
    }
    // on the flat tops only plain tread's rolling resistance and air (0.22 + about 0.3 at 5.5 m/s); it was a knock of 11% and the water's drag
    assert.ok(worst < 0.75, `${name(f)}: slowing at ${worst.toFixed(2)} m/s^2 on the slabs`);
    assert.equal(wet, 0, `${name(f)}: in the water`);
    assert.equal(bonks, 0, `${name(f)}: a slab knocked`);
    assert.ok(sim.v > vIn - 2.2, `${name(f)}: ${vIn.toFixed(2)} m/s in, ${sim.v.toFixed(2)} out`);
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
    const fast = rideThrough(z.a - 30, z.b + 5, 7, { steer: centre, seconds: 30, slowFalls: false }); // (SLOW_CRASH off: it is the boulder that throws the rider here)
    assert.equal(fast.crashed, 'rock', `${name(z)}: down the centre line at 7 m/s: ${fast.crashed}`);
    const slow = rideThrough(z.a - 10, z.b + 5, 1.3, { steer: centre, seconds: 140 }); // (long enough to ride the longest garden: it must stop at a boulder, not run out of time)
    assert.equal(slow.crashed, null, `${name(z)}: down the centre line at 1.3 m/s: ${slow.crashed}`);
    assert.ok(slow.sim.z < z.b, `${name(z)}: rode straight through at 1.3 m/s`);
    // between the two: a bounce, felt (sim.onBump: main.js plays the knock rumble), not a fall
    const mid = rideThrough(z.a - 10, z.b + 5, 2.0, { steer: centre, seconds: 70 }); // (CRASH_ROCK 2.4: the owner hit one at 9 mph and only bounced)
    assert.equal(mid.crashed, null, `${name(z)}: down the centre line at 2.0 m/s: ${mid.crashed}`);
    assert.ok(mid.bumps >= 1, `${name(z)}: no bump reported at 2.0 m/s`);
  }
});

// (the owner, 2026-12-08: "I also hit a rock and just bounced off.  Not all rocks, there is some condition that causes it".) Two:
// in the game groundcover.js holds a copy of every boulder (kind 'rock'), and met before the boulders' own list it judged a square
// hit at CRASH_TREE 3.2, not CRASH_ROCK 2.4: 5.4 to 7.2 mph square into a boulder bounced the board back (headless, with no
// groundcover, it was a fall, so no test saw it). And a boulder clipped at an angle at any speed sent the board backwards at a
// quarter of its speed with no fall (only the speed across it counted): now from CLIP_V (9 mph) a clip is a fall.
test('a boulder in the game (with groundcover\'s copy of it in the list): square at 6.5 mph a fall, clipped at 15 and 20 mph a fall, Skyline and Redwood; under CLIP_V a glancing hit still bounces', () => {
  const rocks = [...gardens, ...splits].flatMap((z) => z.rocks);
  const solids = new Float32Array(rocks.flatMap((b) => [b.x, b.z, b.r]));
  const cover = { kind: 'rock', collide: (x, z, r, out) => deepestOverlap(solids, x, z, r, out, null) }; // (groundcover.js's circles, as main.js lists it)
  // a garden boulder on the tread with open ground for 2 m before it
  const b = gardens.flatMap((z) => z.rocks).find((q, _, all) => q.r >= 0.3 && q.role !== 'flank' && !all.some((o) => o !== q && Math.hypot(o.x - q.x, o.z - q.z) < o.r + q.r + 2 && o.z < q.z + 0.5));
  assert.ok(b, 'a lone garden boulder');
  const ride = (mph, deg, mode = 'skyline') => {
    const v = mph / 2.23694;
    const a = (deg * Math.PI) / 180;
    const rt = b.r + 0.2; // (physics.js BOARD_R)
    const x = b.x + rt * Math.sin(a);
    const z = b.z - rt * Math.cos(a) - 2.5;
    const sim = new BoardSim([cover], z);
    if (mode === 'redwood') applyControls(sim, 'redwood');
    sim.obstacles = false;
    const y = surfaceHeight(x, z);
    Object.assign(sim, { x, z, yaw: 0, v, y, fy: y, groundY: y });
    let bumps = 0;
    sim.onBump = () => bumps++;
    for (let t = 0; t < 1.6 && !sim.crashed && sim.v >= 0; t += DT) sim.step(DT, { thr: Math.max(-1, Math.min(0.85, (v - sim.v) * 0.7)), steer: 0, jump: false });
    return { crashed: sim.crashed ? sim.crashCause : null, back: sim.v < 0, bumps };
  };
  for (const mode of ['skyline', 'redwood']) {
    assert.equal(ride(7.5, 0, mode).crashed, 'rock', `${mode}: square at about 6.5 mph (5.4 to 7.2: bounced before)`);
    for (const deg of [45, 60, 70]) for (const mph of [15, 20]) assert.equal(ride(mph, deg, mode).crashed, 'rock', `${mode}: clipped at ${deg} degrees, ${mph} mph`);
  }
  assert.ok(CLIP_V * 2.23694 > 8.5 && CLIP_V * 2.23694 < 9.5 && CLIP_VN === 1);
  // slower than CLIP_V a glancing hit is still a bump, not a fall: the board stopped and pushed back, felt (onBump)
  const slow = ride(6, 45);
  assert.equal(slow.crashed, null, 'a glancing hit at 6 mph');
  assert.ok(slow.back && slow.bumps >= 1);
});

test('a split\'s island is off the tread like any other ground (no drag of its own); either path rides as tread', () => {
  let rocks = 0;
  for (const z of splits) {
    // (somewhere along the whole part away from the paths' boulders and the lanes' swerves round them)
    let t = SPLIT_TAPER + 20;
    while (z.swerves.some((q) => Math.abs(q.t - t) < PATH_SWERVE_HALF + 12) || z.rocks.some((q) => q.role === 'island' && Math.abs(q.t - t) < 2)) t += 1;
    const mid = trailAhead(z.a, t);
    const v = {};
    for (const [what, lane] of [['island', () => 0], ['path', (s) => trailLane(s, 1)]]) {
      const sim = new BoardSim([], trailAhead(mid, -12));
      // put it on its line at 6 m/s
      const s0 = trailAhead(mid, -12);
      const [x, zz] = point(s0, lane(s0));
      sim.x = x;
      sim.z = zz;
      sim.v = 5.5; // (under SLOW_CRASH)
      let onTrail = 1;
      let rock = false;
      sim.onBump = () => (rock = true); // (the island's own low rocks stand in its middle: met, they stop the board, which is not the ground's doing)
      for (let t = 0; t < 1.5; t += DT) {
        const nt = nearestTrail(sim.x, sim.z, {});
        const aimS = trailAhead(nt.s, 4);
        const [ax, az] = point(aimS, lane(aimS));
        sim.step(DT, { thr: 0, steer: steerToward(wrapAngle(Math.atan2(ax - sim.x, az - sim.z) - sim.yaw)) });
        onTrail = Math.min(onTrail, sim.onTrail);
        if (sim.crashed) break;
      }
      v[what] = { v: sim.v, onTrail, crashed: sim.crashed, rock: rock || sim.crashCause === 'rock' };
    }
    if (v.island.rock) {
      rocks++;
      continue;
    }
    assert.ok(v.path.onTrail > 0.95 && v.island.onTrail < 0.05, `${name(z)}: onTrail ${v.path.onTrail.toFixed(2)} on a path, ${v.island.onTrail.toFixed(2)} on the island`);
    // off-tread rolling only (ROLL_OFF 1.15 m/s^2 against the tread's 0.22): about 1.4 m/s more over 1.5 s and the bump onto it (ISLAND_DRAG added 0.6/s * speed on top)
    assert.ok(!v.island.crashed && !v.path.crashed, `${name(z)}: a fall at 5.5 m/s`);
    assert.ok(v.island.v < v.path.v && v.island.v > v.path.v - 2.0, `${name(z)}: ${v.island.v.toFixed(1)} m/s after 1.5 s on the island, ${v.path.v.toFixed(1)} on a path`);
  }
  assert.ok(rocks <= splits.length / 2, `${rocks} of ${splits.length} island runs met a rock`);
});

const everyArea = [...areas, ...fords.map((f) => ({ ...f, kind: 'ford', a: f.s0 - f.half, b: f.s0 + f.half, a0: f.s0 - f.half - 30, b0: f.s0 + f.half + 10 }))];
for (const { part, items } of inParts(everyArea, 4)) test(`friends ride every area at 10 and 15 mph: nobody falls, nobody is left behind; in a split both take the plain path, never the beams (${part})`, () => {
  for (const z of items) {
    for (const mph of [10, 15]) {
      const w = world({ start: z.a0 - 90, friends: 2, every: [1e9, 1e9] });
      let both = 0;
      const check = () => {
        for (const b of w.buddies) assert.ok(!b.sim.crashed, `${name(z)} at ${mph} mph: a friend came off (${b.sim.crashCause}) at ${b.sim.z.toFixed(1)}`);
        if (z.kind === 'split') {
          const [p, q] = w.buddies.map((b) => nearestTrail(b.sim.x, b.sim.z, {}));
          if (p.s > z.a + SPLIT_TAPER + 3 && p.s < z.b - SPLIT_TAPER - 3 && q.s > z.a + SPLIT_TAPER + 3 && q.s < z.b - SPLIT_TAPER - 3) {
            both++;
            for (const n of [p, q]) assert.ok(Math.sign(n.d) === -SKILLS_PICK, `${name(z)} at ${mph} mph: a friend on the beams' path (d ${n.d.toFixed(2)})`);
          }
          for (const b of w.buddies) assert.equal(b.sim.deck, null, `${name(z)} at ${mph} mph: a friend on a beam`);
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

// The owner, 2026-11-30: "and add more trail splits and have one side have a skills obsticle like this.
// again, i can go as fast as I can control, don't force me to go slow through those.  And make the split
// last WAY longer." Then: "put a boulder or two in the middle of splits to make it harder. Put more
// boulders to the sides of the boulder sections so you can't just go around them."
test('every split is long (150 m and more whole), its beams on one path, the other path plain', () => {
  let withBeams = 0;
  for (const z of splits) {
    assert.ok(z.len >= 150 - 0.5, `${name(z)}: ${z.len.toFixed(0)} m`);
    assert.ok(trailLength(z.a, z.b) >= 150 + 2 * SPLIT_TAPER - 2);
    const beams = splitBeams(z);
    if (beams.length) withBeams++;
    for (const f of beams) {
      // on the skills path's lane: the lane keeps within the beam's wander of its line, all along it
      for (let u = 0; u <= f.L; u += 0.25) {
        const [x, zz] = skillPoint(f, u, 0);
        const nt = nearestTrail(x, zz, {});
        assert.ok(Math.abs(nt.d - trailLane(nt.s, SKILLS_PICK)) < f.wander + 0.02, `${name(z)}: a beam ${Math.abs(nt.d - trailLane(nt.s, SKILLS_PICK)).toFixed(2)} m off its path's lane`);
        assert.ok(Math.abs(nt.d - trailLane(nt.s, -SKILLS_PICK)) > 1.5, `${name(z)}: a beam by the plain path`);
      }
      // its surface never steps along its line or along the lane, every 3 cm
      for (const lane of [false, true]) {
        let last = null;
        for (let u = -3; u <= f.L + 3; u += 0.03) {
          let x;
          let zz;
          if (lane) {
            const s = trailAhead(f.s, u - f.L / 2);
            [x, zz] = point(s, trailLane(s, SKILLS_PICK));
          } else [x, zz] = skillPoint(f, u, 0);
          const y = surfaceHeight(x, zz);
          if (last !== null) assert.ok(Math.abs(y - last) < 0.012, `${name(z)}: a step of ${(y - last).toFixed(3)} m on a beam (${lane ? 'lane' : 'line'}) at u ${u.toFixed(2)}`);
          last = y;
        }
      }
      const [mx, mz] = skillPoint(f, f.L / 2, 0);
      assert.equal(skillDeckAt(mx, mz), f);
      const up = surfaceHeight(mx, mz) - groundHeight(mx, mz);
      assert.ok(up > f.top - 0.13 && up < f.top + 0.26, `${name(z)}: a beam ${up.toFixed(2)} m up`); // (the ground under it is within 0.12 m above and 0.25 m below its baseline)
    }
    // the plain path: no timber anywhere on it
    for (const s of range(z.a, z.b, 0.25)) {
      const [x, zz] = point(s, trailLane(s, -SKILLS_PICK));
      assert.equal(skillDeckAt(x, zz), null, `${name(z)}: timber on the plain path at s ${s.toFixed(1)}`);
    }
  }
  assert.ok(withBeams >= splits.length - 2, `beams on ${withBeams} of ${splits.length} splits`);
});

test('a boulder on each path of a split: whoever rides the path\'s middle meets it, the lane swerves round it with a clear line beside it', () => {
  for (const z of splits) {
    const onPath = z.rocks.filter((q) => q.role === 'path');
    for (const sg of [1, -1]) assert.ok(onPath.some((q) => q.pick === sg), `${name(z)}: no boulder on path ${sg}`);
    const c = z.island + SPLIT_HALF;
    for (const q of onPath) {
      // on the path's outer half: in the way of its middle line
      assert.ok(Math.abs(q.d) - q.r < c, `${name(z)}: a path boulder ${Math.abs(q.d).toFixed(2)} m out, the path's middle ${c.toFixed(2)}`);
      // the clear tread between it and the path's inner edge
      assert.ok(Math.abs(q.d) - q.r - (c - SPLIT_HALF) >= PATH_ROCK_CLEAR - 1e-6);
      // the lane clears it: every 10 cm of trail near it, at least 0.5 m from its surface
      for (const s of range(q.s - 10, q.s + 10, 0.1)) {
        const [x, zz] = point(s, trailLane(s, q.pick));
        assert.ok(Math.hypot(x - q.x, zz - q.z) - q.r >= 0.45, `${name(z)}: the lane passes ${(Math.hypot(x - q.x, zz - q.z) - q.r).toFixed(2)} m from a path boulder`);
      }
    }
  }
  // the plain path at 12 and 20 mph, and every path boulder solid: down a path's middle with no swerve at 7 m/s is a fall
  for (const z of splits) {
    for (const mph of [12, 20]) {
      const r = rideThrough(z.a0 - 30, z.b0 + 10, mph / 2.23694, { pick: -SKILLS_PICK, seconds: 120 });
      assert.equal(r.crashed, null, `${name(z)}: the plain path at ${mph} mph: ${r.crashed}`);
      assert.ok(r.sim.z >= z.b0 + 10);
    }
    const q = z.rocks.find((p) => p.role === 'path' && p.pick === -SKILLS_PICK);
    const c = Math.sign(q.d) * (z.island + SPLIT_HALF);
    const middle = (sim) => {
      const nt = nearestTrail(sim.x, sim.z, {});
      const aimS = trailAhead(nt.s, 4);
      const [ax, az] = point(aimS, c * splitShape(aimS).w);
      return steerToward(wrapAngle(Math.atan2(ax - sim.x, az - sim.z) - sim.yaw));
    };
    const r = rideThrough(trailAhead(q.s, -40), trailAhead(q.s, 10), 7, { steer: middle, seconds: 20 });
    assert.equal(r.crashed, 'rock', `${name(z)}: down the path's middle at 7 m/s into its boulder: ${r.crashed}`);
  }
});

// The owner: "Put more boulders to the sides of the boulder sections so you can't just go around them." Then, of the
// two tight rows that made: "couple more boulders in the trail in the boulder section.  You built a wall on either
// side.  I meant to just have a them scattered on the sides of the trail and go quite a bit out from the trail so it
// is not easy to just go around all the boulders."
test('a boulder garden: boulders scattered well out either side (no wall), so no line round it runs clear; a couple more in the corridor', () => {
  for (const z of gardens) {
    const flank = z.rocks.filter((q) => q.role === 'flank');
    assert.ok(z.rocks.length >= 1.5 * z.len && z.rocks.length <= 2.1 * z.len, `${name(z)}: ${z.rocks.length} boulders in ${z.len.toFixed(0)} m`); // (the same density however long: 1.68 to 1.81 a metre measured, 1.73 to 1.88 before; 60 to 130 when gardens were 40 to 73 m)
    const mids = z.rocks.filter((q) => q.role === 'mid').length;
    assert.ok(mids >= BOULDER_MID[0] && mids <= BOULDER_MID[1], `${name(z)}: ${mids} more boulders in the corridor`);
    for (const sg of [-1, 1]) {
      const side = flank.filter((q) => Math.sign(q.d) === sg);
      // well out: each side reaches 10 m and more (and no further than FLANK_REACH), thinning: fewer beyond FLANK_COVER than within it
      const reach = Math.max(...side.map((q) => Math.abs(nearestTrail(q.x, q.z, {}).d) + q.r));
      assert.ok(reach >= 10 && reach <= FLANK_REACH + 0.3, `${name(z)}: side ${sg} reaches ${reach.toFixed(1)} m out`);
      const beyond = side.filter((q) => Math.abs(q.d) > FLANK_COVER).length;
      assert.ok(beyond >= 2 && beyond < side.length / 3, `${name(z)}: side ${sg}: ${beyond} of ${side.length} beyond ${FLANK_COVER} m`);
      // any line along the garden from 3 to 11 m out (a board's radius, 0.15, wide; water counts as in the way) meets a boulder within about 12 m (world metres along it; FLANK_RUN, measured 8.5 to 12.7 on the outside of a bend)
      for (let d = 3.0; d <= 11.0001; d += 0.1) {
        let free = 0;
        let worst = 0;
        let last = null;
        for (const s of range(trailAhead(z.a, 3), trailAhead(z.b, -3), 0.1)) {
          const [x, zz] = point(s, sg * d);
          const step = last ? Math.hypot(x - last[0], zz - last[1]) : 0;
          last = [x, zz];
          const hit = boulderCollide(x, zz, 0.15, {}) !== null || waterAt(x, zz) < 0.3;
          free = hit ? 0 : free + step;
          worst = Math.max(worst, free);
        }
        assert.ok(worst < FLANK_RUN + 1, `${name(z)}: a line ${d.toFixed(1)} m out (side ${sg}) runs ${worst.toFixed(1)} m clear`);
      }
    }
    // each stands on the garden's own ground: nearer its own stretch of trail than any other, dry, clear of a landmark's and a sign's solids and a cabin
    const o = {};
    for (const q of flank) {
      const nt = nearestTrail(q.x, q.z, {});
      assert.ok(Math.abs(nt.d) > Math.abs(q.d) - 0.6 && Math.abs(nt.s - q.s) < 3 + Math.abs(q.d), `${name(z)}: a flank boulder nearer another stretch of trail`);
      assert.ok(waterAt(q.x, q.z) >= q.r + 0.4, `${name(z)}: a flank boulder in the water`);
      assert.equal(landmarkCollide(q.x, q.z, q.r + 0.3, o), null, `${name(z)}: a flank boulder in a landmark`);
      assert.equal(signCollide(q.x, q.z, q.r + 0.3, o), null, `${name(z)}: a flank boulder on a sign post`);
      assert.ok(cabinDistance(q.x, q.z) > q.r + 8, `${name(z)}: a flank boulder in a cabin's yard`);
      assert.ok(blocked(q.x, q.z), `${name(z)}: an animal may be put inside a flank boulder`);
      assert.ok(boulderCollide(q.x, q.z, 0.1, o) !== null, `${name(z)}: a flank boulder ${q.d.toFixed(1)} m out is not solid`);
    }
  }
});

test('a flank boulder is solid like the corridor\'s: riding at one 5 to 8 m out at 7 m/s ends in a fall (rock) or, met glancing, a bounce that stops the board', () => {
  for (const z of gardens) {
    for (const sg of [-1, 1]) {
      // the flank boulder 5 to 8 m out nearest the garden's middle, ridden at along its own offset from before the garden
      const q = z.rocks.filter((p) => p.role === 'flank' && p.d * sg >= 5 && p.d * sg <= 8).sort((p, o) => Math.abs(p.t - z.len / 2) - Math.abs(o.t - z.len / 2))[0];
      const out = (sim) => {
        const nt = nearestTrail(sim.x, sim.z, {});
        const aimS = trailAhead(nt.s, 5);
        const w = Math.min(1, Math.max(0, (aimS - (z.a - 25)) / 15)); // (out to its offset before the garden begins)
        const [ax, az] = point(aimS, q.d * w);
        return steerToward(wrapAngle(Math.atan2(ax - sim.x, az - sim.z) - sim.yaw));
      };
      const r = rideThrough(z.a - 40, z.b + 5, 7, { steer: out, seconds: 30 });
      const nt = nearestTrail(r.sim.x, r.sim.z, {});
      // (a boulder met glancing, under CRASH_TREE across it, is a bounce like the corridor's: the board stops against it)
      assert.ok(r.crashed === 'rock' || (r.crashed === null && r.bumps >= 1 && nt.s < q.s + 2), `${name(z)}: ${q.d.toFixed(1)} m out (side ${sg}) at 7 m/s: ${r.crashed}, ${r.bumps} bumps, ended at s ${(nt.s - z.a).toFixed(1)}`);
      assert.ok(Math.abs(nt.d) > 3.5 && nt.s > z.a - 2 && nt.s < q.s + 2, `${name(z)}: it ended ${nt.d.toFixed(1)} m out at s ${(nt.s - z.a).toFixed(1)}`);
    }
  }
});
