// Side trails (world/sidetrailplan.js). The owner: "I want to add some side trails.  These would be
// much more technical trails.  Narrower, more drops and rocks and roots.  Real windy.  They could be in
// spots where it would connect to parts of the main trail.   TO test it try adding one around 873m that
// goes up the hill and connects to the trail at the top around 1024m.  It is fine if it is only ridable
// going down versus up.  Try it and we can adjust"
//
// Everything is checked on EVERY entry of the list. docs/features/side-trails.md.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { BoardSim, STEP_MAX, TAIL_MOMENTUM, TAIL_MOM_V, TAIL_TOUCH, TAIL_TRIM_BACK, TAIL_TRIM_FWD, steerToward } from '../src/rider/physics.js';
import {
  TRAIL_HALF_WIDTH, baseDirtDistance, baseGroundHeight, baseNearestTrail, baseObstacleAt, baseSurfaceHeight, dirtDistance, groundHeight, nearestTrail, obstacleAt,
  sectionBlockers, signCollide, signDistance, surfaceHeight, trailHeight, trailLength, trailObstacles, trailX,
} from '../src/world/land.js';
import {
  CLEAN, SIDE_GRADE_MAX, SIDE_RADIUS_MIN, SIDE_REACH, SIDE_TRAILS_DEFAULT, setSideTrails, sideDrops, sideObstacles, sideScene, sidePoint, sideSigns, sideTrailAt, sideTrailProblems, trailSideTrails,
  EDGE_MAIN, EDGE_REACH, sideBoulders, sideBrushDepth, sideEdgeRocks, sideEdgeSolids, sideLogs, sideTreesIn, sideTrailsVersion,
} from '../src/world/sidetrailplan.js';
import { boulderCollide, boulderCollideAbove, rockDistance } from '../src/world/slowplan.js';
import { deepestOverlap, deepestOverlapAbove } from '../src/util.js';
import { blocked } from '../src/world/fauna.js';
import { smoothstep, wrapAngle } from '../src/util.js';
import { buildTileGeometry } from '../src/world/terrain.js';
import { autopilotSteer, cruise, DT, MPH, ride } from './helpers.mjs';
import { crew } from './pileup-crew.mjs';

const FAR = 66000;
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const trails = trailSideTrails(0, FAR);

/**
 * The colliders forest.js and groundcover.js make of what lines a side trail (its trees' trunks, kind
 * 'tree'; its logs, kind 'rock', low enough for a body to pass over): headless there is no forest, so
 * the rides below are given them as main.js lists the game's. (The boulders are every board's own,
 * slowplan.js BOULDERS.) The game's solids were checked against this list in the browser.
 * Laid once for each list of side trails, and looked up by z (`byZ`): there are 3800 of them, and asked one by one for
 * every step of every ride they were most of this file's 14 minutes.
 */
let _edges = null;
function edgeColliders() {
  if (_edges?.version === sideTrailsVersion()) return _edges.cols;
  const all = sideEdgeSolids(0, FAR);
  const mk = (kind, list, top) => {
    const near = byZ(list, (some) => ({ solids: new Float32Array(some.flatMap((q) => [q.x, q.z, q.r])), tops: new Float32Array(some.map(top)) }));
    return {
      kind,
      collide: (x, z, r, out) => {
        const q = near(z, r);
        return q ? deepestOverlap(q.solids, x, z, r, out, null) : null;
      },
      collideAbove: (x, z, r, y, out) => {
        const q = near(z, r);
        return q ? deepestOverlapAbove(q.solids, q.tops, x, z, r, y, out, null) : null;
      },
    };
  };
  const cols = [mk('tree', all.filter((q) => q.kind === 'tree'), () => Infinity), mk('rock', all.filter((q) => q.kind === 'log'), (q) => groundHeight(q.log.x, q.log.z) + 1.75 * q.log.r)];
  _edges = { version: sideTrailsVersion(), cols };
  return cols;
}
/**
 * `list` ({ z, r }) by world z: near(z, r) is `make` of every one a circle of radius r at z could touch, in the list's own
 * order (so whatever takes the first of two equals takes the same one as from the whole list), or null with none.
 */
function byZ(list, make = (some) => some) {
  const CELL = 2;
  const REACH = 1.5; // (m: the widest circle asked for; physics.js NEAR_R is the board's near-miss ring)
  const cells = new Map();
  for (const q of list) {
    // (+1 cm: the colliders hold them as Float32)
    for (let k = Math.floor((q.z - q.r - REACH - 0.01) / CELL); k <= Math.floor((q.z + q.r + REACH + 0.01) / CELL); k++) {
      if (!cells.has(k)) cells.set(k, []);
      cells.get(k).push(q);
    }
  }
  for (const [k, some] of cells) cells.set(k, make(some));
  return (z, r) => {
    if (r > REACH) throw new Error(`asked ${r} m round, laid for ${REACH}`);
    return cells.get(Math.floor(z / CELL)) || null;
  };
}

/**
 * A destination's clearing (sidetrailplan.js sideScene; tests/destinations.test.mjs tests it): its stretch of trail t (u
 * within the clearing's radius and the pad's blend) and its ground (within the radius and SCENE_REACH 12 m) are that
 * test's, not this one's: a pad, a pond, a dirt path in, a knoll; the edges open there onto the clearing.
 */
const sceneStretch = (t, u) => {
  if (!t.trail.dest) return false;
  const q = sideScene(t.trail);
  const p = sidePoint(t.trail, u, {});
  return Math.abs(u - q.u) < q.r + 8 || Math.hypot(p.x - q.x, p.z - q.z) < q.r + 4; // (and where the line bends round it)
};
const inScene = (t, x, z) => !!t.trail.dest && Math.hypot(x - sideScene(t.trail).x, z - sideScene(t.trail).z) < sideScene(t.trail).r + 13;

/**
 * How a rider who commits leans on a face, riding `dir` (as rideSide's; the tail-drag rule, physics.js "Tail drag"): at
 * least as far forward as the tread's fall underfoot asks, and braking no harder than it allows, so the trailing end just
 * clears the dirt (rideSide also leans at least the board's own `tailNeed`). With the tail down the stick turns nothing
 * (TAIL_TURN_*), so on a side trail's steep stretches this is how the line is held: measured 2026-12-10, a margin of
 * -0.06 to +0.03 rad on TAIL_TOUCH rides clean at 6 to 10 mph; leaning 0.1 rad further runs to 14 mph and off the 4 m
 * bend 40 m along.
 */
function commitFloor(t, u, dir, v) {
  const a = sidePoint(t, u + 1, {}).y;
  const b = sidePoint(t, Math.max(0, u - 1), {}).y;
  const x = Math.atan(Math.max(0, (-dir * (a - b)) / 2)) - TAIL_MOMENTUM * smoothstep(TAIL_MOM_V[0], TAIL_MOM_V[1], Math.abs(v)) - TAIL_TOUCH;
  return Math.max(-1, Math.min(1, x >= 0 ? x / TAIL_TRIM_FWD : x / TAIL_TRIM_BACK));
}

/**
 * Ride side trail `info` along its line (dir -1: down from its top junction, 1: up from its bottom) holding `mph`, among
 * what lines it, committed on the faces (`commitFloor`).
 */
function rideSide(info, dir, mph, set = {}, cols = edgeColliders()) {
  const t = info.trail;
  const sim = new BoardSim(cols, t.a);
  const p = sidePoint(t, dir < 0 ? info.length - 1 : 1, {});
  sim.reset(t.a, { x: p.x, z: p.z, yaw: dir < 0 ? p.yaw + Math.PI : p.yaw });
  sim.tailDrag = true; // (the player's board: main.js)
  Object.assign(sim, set);
  const at = {};
  const aim = {};
  const r = { sim, done: false, off: 0, onTrail: 1, top: 0, air: 0, u: 0, time: 0 };
  for (; r.time < 700 && !sim.crashed; r.time += DT) { // (a destination's trail is 900 m: over 5 minutes at 6 mph)
    const s = sideTrailAt(sim.x, sim.z, 10, at);
    if (!s) break;
    r.u = s.u;
    if (dir < 0 ? s.u < 2 : s.u > info.length - 2) {
      r.done = true;
      break;
    }
    sidePoint(t, Math.max(0, Math.min(info.length, s.u + dir * (1.6 + Math.abs(sim.v) * 0.3))), aim);
    // (committed: braking to hold `mph` on a face lifts the nose and drags the tail, and with it down the turn is locked:
    // braked hard after the 65 % ledge 134 m along, at 6 mph the rider dragged into the bend below and left the tread,
    // 0.63 m off. Leaning on as tools/tailride.mjs --commit does (tailNeed + 0.1 on any face past 20 %) never scrapes but
    // runs to 13.6 mph and off the 4 m bend 40 m along. The stick is let go while it drags: pushed, it throws the rider.)
    const steer = sim.tailTurnLock > 0 ? 0 : steerToward(wrapAngle(Math.atan2(aim.x - sim.x, aim.z - sim.z) - sim.yaw));
    let thr = Math.max(Math.max(-1, Math.min(0.85, (mph / MPH - sim.v) * 0.7)), commitFloor(t, s.u, dir, sim.v));
    if (sim.tailGrade > 0.2) thr = Math.max(thr, Math.min(1, sim.tailNeed)); // (and what the board itself says this face asks)
    sim.step(DT, { thr, steer });
    const mouth = s.u < 18 || s.u > info.length - 18; // (sidetrailplan.js MOUTH_RUN: by a fork the tread widens to 0.8 m)
    if (!mouth && Math.abs(s.d) > r.off) r.offU = s.u;
    if (!mouth) r.off = Math.max(r.off, Math.abs(s.d));
    r.onTrail = Math.min(r.onTrail, sim.onTrail);
    r.top = Math.max(r.top, Math.abs(sim.v) * MPH);
    if (!sim.grounded) r.air += DT;
    if (r.time > 5 && Math.abs(sim.v) < 0.05) break; // stalled
  }
  return r;
}

test('the list: the owner\'s test trail, from the foot hairpin at z 872 to the crest at z 1024', () => {
  assert.equal(trails.length, SIDE_TRAILS_DEFAULT.length);
  assert.ok(trails.length >= 1);
  const t = trails[0];
  assert.ok(Math.abs(t.a - 873) <= 3 && Math.abs(t.b - 1024) <= 3, 'around 873 m and around 1024 m, as the pause screen reads z');
  assert.ok(t.rise > 30, `it goes up the hill: ${t.rise.toFixed(1)} m`);
});

test('every side trail is sound where it stands: narrow, winding, within real grades, clear of everything', () => {
  for (const t of trails) {
    assert.deepEqual(sideTrailProblems(t), [], `the side trail at ${t.a}`);
    assert.ok(t.half <= 0.6 * TRAIL_HALF_WIDTH, `narrower: ${t.half} against the main trail's ${TRAIL_HALF_WIDTH}`);
    assert.ok(t.radius >= SIDE_RADIUS_MIN && t.radius < 8, `real windy: its tightest bend is ${t.radius.toFixed(1)} m (the main trail's ordinary bends are 15 m and wider)`);
    assert.ok(t.grade <= SIDE_GRADE_MAX, `its steepest 2 m is ${Math.round(t.grade * 100)}%`);
    assert.ok(t.length > Math.hypot(t.b - t.a, t.x1 - t.x0) * 1.15, 'it winds: at least 15% longer than the straight line between its forks');
    if (!t.trail.dest) assert.ok(t.length < t.main, `a short cut: ${t.length.toFixed(0)} m against ${t.main.toFixed(0)} m of main trail`);
    assert.ok(Math.abs(t.main - trailLength(t.a, t.b)) < 1e-6);
  }
});

test('both ends join the main trail with no step, and the surface never steps along or across it', () => {
  const o = {};
  const p = {};
  for (const t of trails) {
    // the two junctions are the main tread's own surface
    for (const [u, s] of [[0, t.a], [t.length, t.b]]) {
      sidePoint(t.trail, u, p);
      assert.ok(Math.abs(p.x - trailX(s)) < 0.02 && Math.abs(p.z - s) < 0.02, 'the line ends on the main centre line');
      assert.equal(surfaceHeight(p.x, p.z), baseSurfaceHeight(p.x, p.z));
      assert.ok(Math.abs(surfaceHeight(p.x, p.z) - trailHeight(s)) < 0.08);
    }
    // along the line, and along lines either side of it, in 5 cm steps
    let worst = 0;
    for (const d of [0, 0.3, -0.3, 0.9, -0.9, 2.5, -2.5]) {
      let prev = null;
      for (let u = 0; u <= t.length; u += 0.05) {
        sidePoint(t.trail, u, p);
        const h = surfaceHeight(p.x + Math.cos(p.yaw) * d, p.z - Math.sin(p.yaw) * d, o);
        if (prev !== null) worst = Math.max(worst, Math.abs(h - prev));
        prev = h;
      }
    }
    assert.ok(worst < 0.09, `the most the surface moves in 5 cm of path is ${worst.toFixed(3)} m (a ledge is a ramp; STEP_MAX is ${STEP_MAX})`);
    // the whole corridor, a grid of 20 cm (the bench reaches further than its tightest bend's radius)
    let grid = 0;
    const xa = Math.min(t.x0, t.x1) - 20;
    const xb = Math.max(t.x0, t.x1) + 20;
    let row = null;
    // (a step the base world has of its own, out where a destination's wide box reaches the main trail's features, is not this one's;
    // and a destination's clearing, its knoll's steep face too, is tests/destinations.test.mjs's. The base world is asked only about
    // a step bigger than the biggest so far: no other could change `grid`)
    const own = (q) => !inScene(t, q.x, q.z) && q.h !== baseGroundHeight(q.x, q.z);
    const step = (p1, p2) => {
      const by = Math.abs(p1.h - p2.h);
      if (by > grid && (own(p1) || own(p2))) grid = by;
    };
    for (let z = t.a - 8; z <= t.b + 8; z += 0.2) {
      const cur = [];
      for (let x = xa, i = 0; x <= xb; x += 0.2, i++) {
        const q = { x, z, h: groundHeight(x, z) };
        if (i > 0) step(q, cur[i - 1]);
        if (row) step(q, row[i]);
        cur.push(q);
      }
      row = cur;
    }
    assert.ok(grid < (t.trail.dest ? 0.31 : 0.28), `${t.trail.dest?.id ?? t.a}: the ground about it never moves more than ${grid.toFixed(3)} m in 20 cm`); // (a destination's: its ramp out onto the main trail's bench and the bank beside it read up to 0.30)
    // across the forks, a grid of 10 cm
    for (const s of [t.a, t.b]) {
      let step = 0;
      for (let z = s - 14; z <= s + 14; z += 0.1) {
        let prev = null;
        const x0 = trailX(s);
        for (let x = x0 - 14; x <= x0 + 14; x += 0.1) {
          const h = groundHeight(x, z);
          if (prev !== null) step = Math.max(step, Math.abs(h - prev));
          prev = h;
        }
      }
      assert.ok(step < 0.15, `the ground across the fork at ${s} never moves more than ${step.toFixed(3)} m in 10 cm`);
    }
  }
});

test('the tread is narrow to the wheel and to the paint: out.t reads the main trail\'s 0.8 at its edge', () => {
  const o = {};
  const p = {};
  for (const t of trails) {
    for (let u = 30; u < t.length - 30; u += 7.3) {
      if (sceneStretch(t, u)) continue; // (the dirt path into a destination's clearing leaves the tread there)
      sidePoint(t.trail, u, p);
      const at = (d) => (surfaceHeight(p.x + Math.cos(p.yaw) * d, p.z - Math.sin(p.yaw) * d, o), o.t);
      assert.ok(Math.abs(at(0) - (TRAIL_HALF_WIDTH - t.half)) < 0.02);
      assert.ok(Math.abs(at(t.half) - TRAIL_HALF_WIDTH) < 0.03 && Math.abs(at(-t.half) - TRAIL_HALF_WIDTH) < 0.03, 'the edge of the tread');
      assert.ok(at(t.half + 0.8) > TRAIL_HALF_WIDTH + 0.7, 'off it: no grip of the tread\'s 0.8 m beyond the edge');
      assert.ok(Math.abs(o.d) < 2, 'out.d is the side line\'s there');
      // on the line the ground is the tread's (flat across it: within the dish)
      assert.ok(Math.abs(groundHeight(p.x, p.z) - p.y) < 0.04);
      assert.ok(dirtDistance(p.x, p.z, nearestTrail(p.x, p.z, {})) < 0.1, 'dirt to whatever grows: as the middle of the main tread');
      assert.ok(dirtDistance(p.x + 1.2, p.z, nearestTrail(p.x + 1.2, p.z, {})) < 5, '... and beside it, as beside the main tread');
    }
  }
});

test('the main tread is never touched, and beyond a side trail\'s reach the world is the base world bit for bit', () => {
  const o = {};
  const b = {};
  const at = {};
  for (const t of trails) {
    // the main tread, right through both forks
    for (let s = t.a - 30; s <= t.b + 30; s += 0.37) {
      for (const d of [0, 0.35, -0.35, 0.8, -0.8]) {
        const x = trailX(s) + d;
        assert.equal(surfaceHeight(x, s, o), baseSurfaceHeight(x, s, b));
        if (Math.abs(d) < 0.5) assert.ok(o.t <= b.t && b.t - o.t < 0.5, 'tread stays tread');
      }
    }
    // everywhere about it: equal exactly beyond SIDE_REACH of its line (dirt: beyond 12 m)
    let changed = 0;
    let same = 0;
    for (let z = t.a - 60; z <= t.b + 60; z += 1.9) {
      for (let x = Math.min(t.x0, t.x1) - 80; x <= Math.max(t.x0, t.x1) + 80; x += 2.3) {
        if (inScene(t, x, z)) continue; // (a destination's clearing: its pad, pond and knoll reach past SIDE_REACH)
        const near = sideTrailAt(x, z, SIDE_REACH + 0.001, at);
        const g = groundHeight(x, z, o);
        const g0 = baseGroundHeight(x, z, b);
        if (near) {
          if (g !== g0) changed++;
          continue;
        }
        same++;
        assert.equal(g, g0);
        assert.equal(o.t, b.t);
        assert.equal(o.d, b.d);
        assert.equal(surfaceHeight(x, z), baseSurfaceHeight(x, z));
        if (!sideTrailAt(x, z, 12.001, at)) assert.equal(dirtDistance(x, z, nearestTrail(x, z, {})), baseDirtDistance(x, z, baseNearestTrail(x, z, {})));
        if (!sideObstacles(z - 2, z + 2).length) assert.equal(obstacleAt(x, z), baseObstacleAt(x, z));
      }
    }
    assert.ok(changed > 50 && same > 2000, `${changed} samples on the bench, ${same} beyond it`);
  }
  // the main trail's own lists are the base world's: no side obstacle among them
  for (const t of trails) assert.ok(trailObstacles(t.a - 50, t.b + 50).every((ob) => !ob.side));
});

test('turned off, the world is the base world everywhere', () => {
  const t = trails[0];
  const on = [];
  const pts = [];
  for (let u = 3; u < t.length; u += 3.1) {
    const p = sidePoint(t.trail, u, {});
    pts.push([p.x + 0.2, p.z]);
    on.push(groundHeight(p.x + 0.2, p.z));
  }
  setSideTrails([]);
  try {
    assert.equal(trailSideTrails(0, FAR).length, 0);
    assert.equal(sideSigns(0, FAR).length, 0);
    let differ = 0;
    pts.forEach(([x, z], i) => {
      assert.equal(groundHeight(x, z), baseGroundHeight(x, z));
      assert.equal(surfaceHeight(x, z), baseSurfaceHeight(x, z));
      if (groundHeight(x, z) !== on[i]) differ++;
    });
    assert.ok(differ > pts.length / 2, 'and with it on, the bench is cut there');
  } finally {
    setSideTrails();
  }
  assert.equal(trailSideTrails(0, FAR).length, trails.length);
});

test('rocks and roots: denser than the main trail\'s, the wheel meets what is listed, and a clean line always exists', () => {
  for (const t of trails) {
    const obs = sideObstacles(t.a - 5, t.b + 5).filter((o) => o.trail === t.i);
    const rocks = obs.filter((o) => o.type === 'rock');
    const roots = obs.filter((o) => o.type === 'root');
    assert.ok(rocks.length >= 4 && roots.length >= 3, `${rocks.length} rocks, ${roots.length} roots`);
    const perKm = (obs.length / t.length) * 1000;
    const main = (trailObstacles(0, 31200).length / trailLength(0, 31200)) * 1000;
    assert.ok(perKm > 2 * main, `${perKm.toFixed(0)} a km against the main trail's ${main.toFixed(0)}`);
    const drops = sideDrops(t.a, t.b);
    const p = {};
    for (const o of obs) {
      assert.ok(o.u > 8 - 1e-6 && o.u < t.length - 8 + 1e-6, 'none by a fork');
      assert.ok(drops.every((d) => o.u < d.u - 4 || o.u > d.u + 3.9), 'none on a ledge, its fall or its landing');
      assert.ok(Math.abs(obstacleAt(o.x, o.z) - o.h) < 1e-9, 'the wheel meets it');
      assert.equal(baseObstacleAt(o.x, o.z), 0);
      if (o.type === 'root') {
        assert.ok(o.h <= 0.09, 'a root mat is low enough to ride over');
        continue;
      }
      // a rock: a lane CLEAN wide beside it with nothing in it, from a metre before to a metre after
      let run = 0;
      let best = 0;
      for (let d = -t.half; d <= t.half + 1e-9; d += 0.01) {
        let clear = true;
        for (let du = -1; du <= 1 && clear; du += 0.05) {
          sidePoint(t.trail, o.u + du, p);
          if (obstacleAt(p.x + Math.cos(p.yaw) * d, p.z - Math.sin(p.yaw) * d) > 0.03) clear = false; // (a root mat's feathered end is not a blocker)
        }
        run = clear ? run + 0.01 : 0;
        best = Math.max(best, run);
      }
      assert.ok(best >= CLEAN - 0.06, `${t.trail.dest?.id ?? t.a}: a clean line ${best.toFixed(2)} m wide past the rock at ${o.u.toFixed(0)} m along`);
    }
  }
});

test('ledges: several, each a real fall within a board length and a half, none by a fork', () => {
  for (const t of trails) {
    const drops = sideDrops(t.a, t.b);
    assert.ok(drops.length >= 3, `${drops.length} ledges`);
    assert.equal(drops.length, t.drops);
    for (const d of drops) {
      assert.ok(d.u > 13.9 && d.u < t.length - 13.9);
      const top = sidePoint(t.trail, d.u, {}).y;
      const foot = sidePoint(t.trail, d.u + 1.2 * d.fall, {}).y; // (fall: which way it drops, the trail's `down`)
      assert.ok(top - foot >= (t.trail.dest ? 0.3 : d.h * 0.95) && d.h >= 0.3, // (a destination's trail, ridden down a to b, has its ledges on stretches that also climb: 0.3 m at least, all the same)
        `${t.trail.dest?.id ?? t.a}: the ledge at ${d.u.toFixed(0)} m falls ${(top - foot).toFixed(2)} m in 1.2 m`);
    }
  }
});

for (const t of trails) {
  test(`ridden DOWN from the top fork to the bottom at a modest speed, on the tread all the way, without a fall (${t.trail.dest?.id ?? t.a})`, () => {
    const down = t.trail.down; // (-1: down from b to a, as trail 0; +1: a destination's, down from a to b)
    for (const mph of [6, 8, 10]) {
      const r = rideSide(t, down, mph);
      assert.ok(!r.sim.crashed, `${t.trail.dest?.id ?? t.a}: down at ${mph} mph: fell (${r.sim.crashCause}) ${r.u.toFixed(0)} m from the bottom`);
      assert.ok(r.done, `${t.trail.dest?.id ?? t.a}: down at ${mph} mph: stopped at ${r.u.toFixed(0)} m of ${t.length.toFixed(0)} (${r.time.toFixed(0)} s, ${(Math.abs(r.sim.v) * MPH).toFixed(1)} mph)`);
      assert.ok(r.off <= t.half && r.onTrail > 0.9, `${t.trail.dest?.id ?? t.a}: down at ${mph} mph: ${r.off.toFixed(2)} m off the line at the most (${r.offU?.toFixed(0)} m along), grip ${r.onTrail.toFixed(2)}`);
      assert.ok(r.top < 14, `down at ${mph} mph: committed on the faces, ${r.top.toFixed(1)} mph at the most`);
    }
    // ... and it is technical: carrying speed it cannot be held (off the tread, or a fall)
    const fast = rideSide(t, down, 17);
    assert.ok(fast.sim.crashed || !fast.done || fast.off > t.half + 0.3, 'at 17 mph the line is lost');
  });
}

test('ridden UP: this one can be climbed with speed, and stalls at walking pace (the owner: fine if it is only ridable going down)', () => {
  const t = trails[0];
  const r = rideSide(t, 1, 9);
  assert.ok(!r.sim.crashed && r.done, `up at 9 mph: ${r.sim.crashed ? 'fell (' + r.sim.crashCause + ')' : 'stopped'} at ${r.u.toFixed(0)} m of ${t.length.toFixed(0)}`);
});

test('the main trail rides exactly as it did, through both forks', () => {
  const t = trails[0];
  const go = () => ride({ start: t.a - 40, seconds: 150, throttle: cruise(5.5) });
  const on = go();
  assert.equal(on.crashedAt, null);
  assert.ok(on.sim.z > t.b + 20, `it rode past the top fork (z ${on.sim.z.toFixed(0)})`);
  assert.ok(on.maxOffTrail < 0.6);
  setSideTrails([]);
  let off;
  try {
    off = go();
  } finally {
    setSideTrails();
  }
  assert.equal(on.sim.x, off.sim.x);
  assert.equal(on.sim.z, off.sim.z);
  assert.equal(on.sim.v, off.sim.v);
});

test('a fall on a side trail starts again on it, facing the way it was ridden', () => {
  const t = trails[0];
  const sim = new BoardSim([], t.a);
  const p = sidePoint(t.trail, t.length * 0.5, {});
  sim.reset(t.a, { x: p.x + 0.3, z: p.z, yaw: p.yaw + Math.PI });
  sim.crashed = true;
  sim.crashCause = 'rock';
  sim.respawn();
  const at = sideTrailAt(sim.x, sim.z, 1);
  assert.ok(at && Math.abs(at.d) < 0.05 && Math.abs(at.u - t.length * 0.5) < 1, 'on the side line, where it fell');
  assert.ok(Math.cos(sim.yaw - (p.yaw + Math.PI)) > 0.9, 'facing down, as it was ridden');
  assert.ok(!sim.crashed);
  // on the main trail a fall is the main trail's, as ever
  sim.reset(t.a - 30);
  sim.crashed = true;
  sim.respawn();
  assert.ok(Math.abs(nearestTrail(sim.x, sim.z, {}).d) < 1.5);
});

const EDGES = edgeColliders();
// (a test for each trail: thousands of short rides, which tools/testsum.mjs can then run side by side)
for (const t of trails) {
  test(`a fall anywhere on it starts again where a board can stand: off every ledge, and it does not fall again (${t.trail.dest?.id ?? t.a})`, () => {
    for (let u = 4; u < t.length - 4; u += 1.3) {
      for (const dir of [-1, 1]) {
        const p = sidePoint(t.trail, u, {});
        const sim = new BoardSim([], t.a);
        sim.tailDrag = true;
        sim.reset(t.a, { x: p.x, z: p.z, yaw: dir < 0 ? p.yaw + Math.PI : p.yaw });
        sim.crashed = true;
        sim.crashCause = 'rock';
        sim.respawn();
        if (Math.abs(nearestTrail(p.x, p.z, {}).d) <= 3) {
          // in a fork, where the two treads are one: the main trail's own restart
          assert.ok(Math.abs(nearestTrail(sim.x, sim.z, {}).d) < 1.5);
          continue;
        }
        const at = sideTrailAt(sim.x, sim.z, 1);
        assert.ok(at && Math.abs(at.d) < 0.05, 'on the side line');
        assert.ok(dir < 0 ? at.u >= u - 0.01 && at.u < u + 19 : at.u <= u + 0.01 && at.u > u - 19, 'where it fell, or a little back the way it came');
        assert.ok(sideDrops(t.a, t.b).every((d) => (d.fall < 0 ? at.u < d.u - 3.19 || at.u > d.u + 1.49 : at.u > d.u + 3.19 || at.u < d.u - 1.49)), 'not on a ledge'); // (mirrored where it falls riding a to b)
        // (held to the line, among the edges: since them, a board let run straight on from a bend meets a boulder, rightly)
        const aim = {};
        const on = {};
        for (const thr of [0, 0.3]) {
          const b = new BoardSim(EDGES, t.a);
          b.tailDrag = true;
          b.reset(t.a, { x: sim.x, z: sim.z, yaw: sim.yaw });
          for (let i = 0; i < 3 / DT && !b.crashed; i++) {
            const s = sideTrailAt(b.x, b.z, 10, on);
            const go = s ? Math.cos(wrapAngle(b.yaw - s.yaw)) >= 0 : true;
            if (s) sidePoint(t.trail, Math.max(0, Math.min(t.length, s.u + (go ? 1 : -1) * (1.6 + Math.abs(b.v) * 0.3))), aim);
            b.step(DT, { thr, steer: s ? steerToward(wrapAngle(Math.atan2(aim.x - b.x, aim.z - b.z) - b.yaw)) : 0 });
          }
          assert.ok(!b.crashed, `a fall ${u.toFixed(0)} m along (riding ${dir < 0 ? 'down' : 'up'}) starts again at ${at.u.toFixed(0)} m and falls again (${b.crashCause}) with the lean at ${thr}`);
        }
      }
    }
  });
}

test('only the endless trail has them: none on the Sidewinder course', () => {
  const src = `
    import { setCourse, groundHeight, baseGroundHeight, obstacleAt, baseObstacleAt, signCollide, trailX } from './src/world/land.js';
    import { trailSideTrails, sideSigns, sideObstacles, sideTrailAt } from './src/world/sidetrailplan.js';
    setCourse('sidewinder');
    let bad = trailSideTrails(0, 66000).length + sideSigns(0, 66000).length + sideObstacles(0, 66000).length;
    for (let z = 860; z < 1040; z += 0.7) for (const d of [0, 0.4, 3, 40, 45]) {
      const x = trailX(z) + d;
      if (groundHeight(x, z) !== baseGroundHeight(x, z) || obstacleAt(x, z) !== baseObstacleAt(x, z) || sideTrailAt(x, z, 5)) bad++;
    }
    console.log(bad);`;
  assert.equal(execFileSync(process.execPath, ['--input-type=module', '-e', src], { cwd: ROOT, encoding: 'utf8' }).trim(), '0');
});

test('a SIDE TRAIL sign before each fork, beside the main trail, solid, clear of both treads', () => {
  for (const t of trails) {
    const signs = sideSigns(t.a - 60, t.b + 60).filter((g) => g.trail === t.i);
    assert.equal(signs.length, 2);
    const [low, high] = signs;
    assert.ok(low.s < t.a && low.s > t.a - 20 && high.s > t.b && high.s < t.b + 20, 'one before the bottom fork as riders come up, one beyond the top fork for riders coming back down');
    for (const g of signs) {
      assert.equal(g.kind, 'sidetrail');
      assert.ok(Math.abs(Math.abs(nearestTrail(g.x, g.z, {}).d) - 1.8) < 0.2, 'beside the main tread');
      assert.ok(!sideTrailAt(g.x, g.z, t.half + 0.5), 'not on the side tread');
      assert.ok(signCollide(g.x, g.z, 0.1, {}), 'a post to run into');
      assert.ok(signDistance(g.x, g.z) < 0.01);
    }
    // each faces the riders it is for: the low one back down the trail, the high one up it
    assert.ok(Math.cos(low.yaw) < 0 || Math.abs(Math.sin(low.yaw)) > 0.5);
    assert.ok(sectionBlockers(t.a - 100, t.b + 100).some((k) => /side trail/.test(k.what)), 'the editor keeps its sculpts out of it');
  }
});

test('friends keep to the main trail while the player takes the side trail, and nobody falls or is lost', () => {
  const t = trails[0];
  const w = crew({ start: t.a - 30, friends: 2, speed: 4 });
  const at = {};
  const aim = {};
  let onSide = 0;
  let friendOff = 0;
  w.input = () => {
    const p = w.player;
    // up the main trail to the fork, then up the side line (as rideSide), then on along the main trail
    const s = p.z > t.a - 1 ? sideTrailAt(p.x, p.z, 6, at) : null;
    if (!s || s.u > t.length - 1.5) return null;
    onSide++;
    sidePoint(t.trail, Math.min(t.length, s.u + 1.6 + Math.abs(p.v) * 0.3), aim);
    return { thr: Math.max(-1, Math.min(0.85, (9 / MPH - p.v) * 0.7)), steer: steerToward(wrapAngle(Math.atan2(aim.x - p.x, aim.z - p.z) - p.yaw)) };
  };
  const input = w.input;
  w.input = (time) => input(time) || { thr: cruise(4)(w.player), steer: autopilotSteer(w.player) };
  w.run(140, () => {
    for (const b of w.buddies) {
      assert.ok(Number.isFinite(b.sim.x) && Number.isFinite(b.sim.z) && Number.isFinite(b.sim.v));
      friendOff = Math.max(friendOff, Math.abs(nearestTrail(b.sim.x, b.sim.z, {}).d));
    }
  });
  assert.ok(onSide > 20 / DT, `the player rode the side trail (${(onSide * DT).toFixed(0)} s on it)`);
  assert.ok(!w.player.crashed && w.falls.player === 0 && w.falls.friends === 0, 'nobody fell');
  assert.ok(w.player.z > t.b, 'the player came out at the top fork and rode on');
  assert.ok(friendOff < 2.5, `the friends never left the main trail (${friendOff.toFixed(2)} m off it at the most)`);
  for (const b of w.buddies) assert.ok(Math.abs(trailLength(b.sim.z, w.player.z)) < 400, 'and they are on their way round, not lost');
});

test('nothing stands on it: no animal is placed on or beside a side trail', () => {
  for (const t of trails) {
    for (let u = 10; u < t.length - 10; u += 4) {
      const p = sidePoint(t.trail, u, {});
      assert.ok(blocked(p.x, p.z) && blocked(p.x + 2, p.z));
    }
  }
});

test('the checker names what is wrong with a side trail that cannot stand', () => {
  try {
    setSideTrails([{ a: 872, b: 1024, seed: 7, weave: 14, wave: 16 }]);
    const [bad] = trailSideTrails(0, FAR);
    assert.ok(sideTrailProblems(bad).some((w) => /radius/.test(w)), 'too tight a bend');
    setSideTrails([{ a: 2030, b: 2110, seed: 3 }]); // through the first lake
    const [wet] = trailSideTrails(0, FAR);
    assert.ok(sideTrailProblems(wet).length > 0, 'water');
  } finally {
    setSideTrails();
  }
});

// --- the edges. The owner, after riding the first one: "for the side trail the trail is good, but there is no
// reason to stay on it.  There is nothing on the sides.  I think it needs to have things on the side to force
// you to stay on it." (sidetrailplan.js "the edges")

/** Everything lining trail `t` (boulders, trees, bushes, logs), each with `kind`. */
function edgeThings(t) {
  const of = (q) => q.trail === t.i;
  return [
    ...sideBoulders(t.a - 20, t.b + 20).filter(of).map((q) => ({ ...q, kind: 'rock' })),
    ...sideTreesIn(-1e6, t.a - 20, 1e6, t.b + 20).filter(of).map((q) => ({ ...q, kind: q.reach === undefined ? 'tree' : 'bush' })),
    ...sideLogs(t.a - 20, t.b + 20).filter(of).map((q) => ({ ...q, kind: 'log' })),
  ];
}
/** Is a board (BOARD_R 0.2) at (x, z) in anything solid lining a side trail (or, with `bush`, deep in its bushes)? */
const solidsNear = byZ(sideEdgeSolids(0, FAR));
const solidAt = (x, z) => !!solidsNear(z, 0.2)?.some((q) => Math.hypot(x - q.x, z - q.z) < q.r + 0.2);
const blockedAt = (x, z, solid = solidAt, bush = true) => !!boulderCollide(x, z, 0.2, {}) || solid(x, z) || (bush && sideBrushDepth(x, z) > 0.4);
/** The share of places along trail t from which a board `off` m beyond the tread's edge meets something within 4 m of riding on. */
function meetShare(t, off, solid, bush) {
  const p = {};
  let n = 0;
  let hit = 0;
  for (let u = 16; u < t.length - 20; u += 0.5) {
    if (sceneStretch(t, u)) continue;
    for (const side of [-1, 1]) {
      n++;
      for (let du = 0; du <= 4; du += 0.1) {
        sidePoint(t.trail, u + du, p);
        const d = side * (t.half + off);
        if (blockedAt(p.x + Math.cos(p.yaw) * d, p.z - Math.sin(p.yaw) * d, solid, bush)) {
          hit++;
          break;
        }
      }
    }
  }
  return hit / n;
}
/** Boards steered straight off trail t's tread at 12 mph, every 9 m of path, both ways: the share that fall within 3 s. */
function steerOffFalls(t, cols) {
  let falls = 0;
  let tries = 0;
  const p = {};
  for (let u = 24; u < t.length - 24; u += 9) {
    for (const side of [-1, 1]) {
      sidePoint(t.trail, u, p);
      const sim = new BoardSim(cols, t.a);
      sim.reset(t.a, { x: p.x, z: p.z, yaw: p.yaw + side * 0.55 });
      sim.v = 12 / MPH;
      tries++;
      for (let i = 0; i < 360 && !sim.crashed; i++) sim.step(DT, { thr: Math.max(-1, Math.min(0.85, (12 / MPH - sim.v) * 0.7)), steer: 0 });
      if (sim.crashed) falls++;
    }
  }
  return falls / tries;
}
/** `fn` with the side trails as built but nothing lining them (edge: 0): the control. */
function bare(fn) {
  setSideTrails(SIDE_TRAILS_DEFAULT.map((q) => ({ ...q, edge: 0 })));
  try {
    return fn(trailSideTrails(0, FAR));
  } finally {
    setSideTrails();
  }
}

test('the edges: boulders, trees, bushes and logs line BOTH sides the whole way, several of each per 100 m', () => {
  for (const t of trails) {
    const all = edgeThings(t);
    const per100 = (k) => (all.filter((q) => q.kind === k).length / t.length) * 100;
    for (const [k, least] of [['rock', 25], ['tree', 20], ['bush', 15], ['log', 2]]) assert.ok(per100(k) >= least, `${per100(k).toFixed(1)} ${k}s per 100 m of path (at least ${least})`);
    for (const side of [-1, 1]) {
      // the row by the tread: never more than 10 m of path without something beside it (16 m from each fork: the mouths stay open)
      const us = all.filter((q) => q.side === side && q.row === 0).map((q) => q.u).sort((a, b) => a - b);
      let gap = us[0] - 16;
      for (let i = 1; i < us.length; i++) if (!sceneStretch(t, (us[i] + us[i - 1]) / 2)) gap = Math.max(gap, us[i] - us[i - 1]); // (open onto a destination's clearing)
      gap = Math.max(gap, t.length - 16 - us[us.length - 1]);
      assert.ok(gap <= 10, `${t.trail.dest?.id ?? t.a}: side ${side}: ${gap.toFixed(1)} m of path with nothing beside the tread`);
    }
  }
});

test('the edges: leaving the tread by a metre meets something within 4 m in most places (and on the open trail, nowhere)', () => {
  for (const t of trails) {
    const all = meetShare(t, 1, solidAt, true);
    const solid = meetShare(t, 1, solidAt, false);
    const none = bare((list) => meetShare(list[t.i], 1, () => false, true));
    assert.ok(all >= 0.85, `${t.trail.dest?.id ?? t.a}: a metre off the tread, ${Math.round(100 * all)}% of places meet a boulder, trunk, log or the bushes within 4 m`);
    assert.ok(solid >= 0.75, `${t.trail.dest?.id ?? t.a}: ... ${Math.round(100 * solid)}% something solid`);
    assert.equal(none, 0, 'with nothing lining it, nothing there');
  }
});

test('the edges keep off the tread, its clean line and the main trail: nothing nearer than its gap, measured from the TRUE nearest point', () => {
  const at = {};
  const nt = {};
  const p = {};
  for (const t of trails) {
    for (const q of edgeThings(t)) {
      if (q.role === 'scene') continue; // (what stands in a destination's clearing: tests/destinations.test.mjs)
      const r = q.kind === 'bush' ? q.reach : q.r;
      const s = sideTrailAt(q.x, q.z, 30, at);
      const half = t.half + (0.8 - t.half) * 0; // (the mouths are unlined: the trail's own half width)
      const off = Math.abs(s.d) - half - r;
      const least = { rock: 0.28, tree: 0.74, bush: 0.1, log: 0.38 }[q.kind];
      assert.ok(off >= least - 1e-3, `a ${q.kind} ${off.toFixed(2)} m from the tread's edge at ${q.u.toFixed(0)} m along`);
      assert.ok(Math.abs(s.d) - r <= EDGE_REACH + 1e-6, `within ${EDGE_REACH} m of the line`);
      assert.ok(Math.abs(baseNearestTrail(q.x, q.z, nt).d) >= EDGE_MAIN + r - 1e-6, 'off the main trail and its shoulders');
      assert.ok(!signCollide(q.x, q.z, r + 0.5, {}), 'clear of every sign post');
    }
    // on the tread itself, and on the clean line past every rock, nothing of an edge at all
    for (let u = 0; u <= t.length; u += 0.25) {
      sidePoint(t.trail, u, p);
      for (const d of [-t.half, -t.half / 2, 0, t.half / 2, t.half]) {
        const x = p.x + Math.cos(p.yaw) * d;
        const z = p.z - Math.sin(p.yaw) * d;
        assert.equal(sideBrushDepth(x, z), 0);
        assert.equal(boulderCollide(x, z, 0.2, {}), null, `a boulder on the tread at ${u.toFixed(1)} m along`);
        assert.ok(!solidAt(x, z), `a trunk or log on the tread at ${u.toFixed(1)} m along`);
      }
    }
  }
});

test('the edges change nothing but what stands beside a side trail: the ground, the main trail and the far world are as they were', () => {
  const t = trails[0];
  const pts = [];
  for (let z = t.a - 40; z <= t.b + 40; z += 1.3) for (let x = Math.min(t.x0, t.x1) - 60; x <= Math.max(t.x0, t.x1) + 60; x += 1.7) pts.push([x, z]);
  const sample = () => pts.map(([x, z]) => [groundHeight(x, z), surfaceHeight(x, z), obstacleAt(x, z), boulderCollide(x, z, 0.3, {}) ? 1 : 0, sideBrushDepth(x, z), rockDistance(x, z)]);
  const on = sample();
  const at = {};
  const nt = {};
  setSideTrails(SIDE_TRAILS_DEFAULT.map((q) => ({ ...q, edge: 0 })));
  let bare;
  let ridden;
  try {
    assert.equal(sideEdgeSolids(0, FAR).length + sideBoulders(0, FAR).length + sideTreesIn(-1e6, 0, 1e6, FAR).length + sideLogs(0, FAR).length, 0, 'edge: 0 lines nothing');
    bare = sample();
    ridden = rideSide(trailSideTrails(0, FAR)[0], -1, 8, {}, []);
  } finally {
    setSideTrails();
  }
  let near = 0;
  pts.forEach(([x, z], i) => {
    // the ground, the surface, the tread's rocks and roots, and what keeps plants off a garden's boulders: never touched by an edge
    assert.equal(on[i][0], bare[i][0]);
    assert.equal(on[i][1], bare[i][1]);
    assert.equal(on[i][2], bare[i][2]);
    assert.equal(on[i][5], bare[i][5]);
    // the colliders differ only within the corridor (EDGE_REACH of the line), and never by the main trail
    const inside = sideTrailAt(x, z, EDGE_REACH + 1.5, at) && Math.abs(baseNearestTrail(x, z, nt).d) > EDGE_MAIN - 0.5;
    if (inside) {
      if (on[i][3] !== bare[i][3] || on[i][4] !== bare[i][4]) near++;
      return;
    }
    assert.equal(on[i][3], bare[i][3], `a boulder collider outside the corridor at ${x.toFixed(1)}, ${z.toFixed(1)}`);
    assert.equal(on[i][4], bare[i][4]);
  });
  assert.ok(near > 50, `${near} samples in the corridor meet an edge`);
  // the main trail's colliders, all along it and its shoulders through both forks
  for (let s = t.a - 60; s <= t.b + 60; s += 0.4) for (const d of [0, 0.8, -0.8, 1.6, -1.6]) assert.equal(sideEdgeRocks(s).some((q) => Math.hypot(trailX(s) + d - q.x, s - q.z) < q.r + 0.5), false);
  // and with nothing beside it, the same line down rode exactly as before
  assert.ok(ridden.done && !ridden.sim.crashed);
});

test('the edges are what stops a rider who leaves the line: carried off it fast, a fall; ridden on it at 6 to 10 mph, never', () => {
  const t = trails[0];
  for (const mph of [6, 8, 10]) {
    const r = rideSide(t, -1, mph);
    assert.ok(r.done && !r.sim.crashed, `down at ${mph} mph among the edges`);
  }
  // a board steered straight off the tread at 12 mph meets the edge and falls, in most places; with nothing lining it, it mostly rides on
  const lined = steerOffFalls(t, edgeColliders());
  const open = bare((list) => steerOffFalls(list[t.i], []));
  assert.ok(lined >= 0.7, `${Math.round(100 * lined)}% of boards steered off the tread at 12 mph fell within 3 s`);
  assert.ok(lined - open >= 0.5, `... against ${Math.round(100 * open)}% with nothing lining it (tail drag, the tread's rocks, the slope)`);
});

test('beside each ledge the ground drops off on the side the hillside falls to: off the side of a lip there is a fall', () => {
  const t = trails[0];
  const p = {};
  const look = () => sideDrops(t.a, t.b).map((d) => {
    sidePoint(t.trail, d.u - 0.5, p);
    const off = d.bank * (t.half + 2);
    return groundHeight(p.x + Math.cos(p.yaw) * off, p.z - Math.sin(p.yaw) * off) - p.y;
  });
  const with_ = look();
  setSideTrails(SIDE_TRAILS_DEFAULT.map((q) => ({ ...q, bank: 0 })));
  let without;
  try {
    without = look();
  } finally {
    setSideTrails();
  }
  sideDrops(t.a, t.b).forEach((d, i) => assert.ok(without[i] - with_[i] >= 0.3 * (d.h / 0.45), `beside the ledge at ${d.u.toFixed(0)} m the ground is ${(without[i] - with_[i]).toFixed(2)} m lower`));
});

test('the ground mesh draws dirt only where a tread is: no phantom path between the main trail and a side trail', () => {
  // aLand.w goes through zero on the tread; anywhere else it is a line of dirt that is not there (terrain.js settleSigns)
  const zero = (z0, size) => {
    const out = { real: 0, phantom: 0 };
    const x0 = Math.floor(trailX(z0) / size - 1) * size;
    for (const x of [x0, x0 + size, x0 + 2 * size]) {
      const land = buildTileGeometry(x, z0, size).attributes.aLand.array;
      const V = 35;
      for (let k = 0; k < V * V; k++) {
        for (const n of [k % V < V - 1 ? k + 1 : k, k + V < V * V ? k + V : k]) {
          if (land[k * 4 + 3] * land[n * 4 + 3] >= 0) continue;
          if (land[k * 4] + land[n * 4] > (size / 32) * 1.3) out.phantom++;
          else out.real++;
        }
      }
    }
    return out;
  };
  for (const t of trails.slice(0, 6)) {
    for (const end of [t.a, t.b]) for (const size of [16, 32]) {
      for (let z = Math.floor((end - 48) / size) * size; z < end + 48; z += size) assert.equal(zero(z, size).phantom, 0, `a ${size} m tile at z ${z}`);
    }
  }
  assert.ok(zero(256, 256).real > 20, 'the far tiles still find the plain trail between vertices 8 m apart');
});
