// Great lakes (src/world/land.js): a large lake lying across the route, which the trail rides
// round the end of in one long wide arc with the water on the inside. The owner: "I didn't feel
// like it was a lake ... add a new large lake to go around with the items."
// The trail is x = f(z) and cannot circle anything: what is pinned here is what it does instead.
import test from 'node:test';
import assert from 'node:assert/strict';
import { BoardSim } from '../src/rider/physics.js';
import { Buddy } from '../src/rider/buddy.js';
import { cabinDistance, groundHeight, lakeOpen, nearestTrail, placeAt, trailAhead, trailBends, trailCurvature, trailDX, trailGreatLakes, trailHeight, trailLength, trailPlaces, trailSigns, trailX, treeDensity, waterAt, PLACE_PERIOD, TRAIL_HALF_WIDTH } from '../src/world/land.js';
import { birdAt, boatAt, lakeCollide, lakePlan, CLEAR, DOCK_LENGTH } from '../src/world/lakeplan.js';
import { autopilotSteer, autopilotThrottle, cruise, ride, DT } from './helpers.mjs';

// the cheap checks run on every great lake in 80 km (13 of them: the land differs under each); the costly ones on the first two
const LAKES = trailGreatLakes(0, 80000);
const NEAR = LAKES.slice(0, 2);
const first = LAKES[0];
const DEG = 180 / Math.PI;
const ST_LIFT = 0.8 + 0.26 + 0.1; // land.js "Straights": the highest swell with a roller on it, over the level (and the level's own 0.1)
const signedCurvature = (s) => {
  const dx = trailDX(s);
  return (trailDX(s + 0.1) - trailDX(s - 0.1)) / 0.2 / Math.pow(1 + dx * dx, 1.5);
};
/** The point `d` metres to the lake's side of the trail at parameter s (negative: away from it). */
const inside = (l, s, d) => {
  const dx = trailDX(s);
  const inv = 1 / Math.sqrt(1 + dx * dx);
  return [trailX(s) - l.side * inv * d, s + l.side * dx * inv * d];
};
/** The main arc: the stretch about the apex where the trail keeps turning the same way. */
function mainArc(l) {
  const sg = Math.sign(signedCurvature(l.s0));
  let a = l.s0;
  let b = l.s0;
  while (Math.sign(signedCurvature(a - 0.5)) === sg && a > l.s0 - 240) a -= 0.5;
  while (Math.sign(signedCurvature(b + 0.5)) === sg && b < l.s0 + 240) b += 0.5;
  return [a, b, sg];
}

test('the first great lake is 3.6 km in, they come round every 6.2 km, and nothing before it has moved', () => {
  assert.equal(first.k, 7);
  assert.equal(first.s0, 7 * PLACE_PERIOD);
  assert.deepEqual(LAKES.map((l) => l.k).slice(0, 4), [7, 19, 31, 43]);
  assert.equal(LAKES.length, 13);
  // slots 1 to 6 are what they always were (the first mountain is the second place); slots 8 and 9 are the Sidewinder (tests/sidewinder.test.mjs)
  assert.deepEqual([1, 2, 3, 4, 5, 6, 8, 9, 10, 13, 14].map((k) => placeAt(k).type), ['meadow', 'mountain', 'stream', 'lake', 'mushroom', 'river', 'sidewinder', 'sidewinder', 'lake', 'meadow', 'mountain']);
  assert.equal(placeAt(2).s0, 1040);
  for (const l of LAKES) {
    for (const f of ['s0', 'xc', 'bulge', 'len', 'level', 'water', 'depth']) assert.ok(Number.isFinite(l[f]), `lake at ${l.s0}: ${f}`);
    assert.ok(l.side === 1 || l.side === -1);
    assert.deepEqual(placeAt(l.k), l, 'the same record every time');
    assert.equal(trailPlaces(l.s0 - 10, l.s0 + 10)[0].k, l.k);
  }
  // not all on one side, not all one size
  assert.ok(new Set(LAKES.map((l) => l.side)).size === 2);
  assert.ok(new Set(LAKES.map((l) => Math.round(l.bulge))).size > 3);
});

test('the trail leaves the wander and rejoins it without a kink', () => {
  for (const l of LAKES) {
    for (const e of [l.s0 - 250, l.s0 + 250, l.s0 - 150, l.s0 + 150, l.s0]) {
      assert.ok(Math.abs(trailX(e + 1e-4) - trailX(e - 1e-4)) < 0.01, `lake at ${l.s0}: the trail jumps at ${e - l.s0}`);
      assert.ok(Math.abs(trailDX(e + 1e-4) - trailDX(e - 1e-4)) < 0.01, `lake at ${l.s0}: the trail kinks at ${e - l.s0}`);
    }
  }
});

test('round the end of the lake in one wide arc: about 120 degrees, bent but never sharp, never past 70 degrees off the route', () => {
  let leastTurn = Infinity;
  let mostTurn = 0;
  let tightestArc = Infinity;
  let shortest = Infinity;
  for (const l of LAKES) {
    const [a, b] = mainArc(l);
    const turn = Math.abs(Math.atan(trailDX(b)) - Math.atan(trailDX(a))) * DEG;
    const len = trailLength(a, b);
    leastTurn = Math.min(leastTurn, turn);
    mostTurn = Math.max(mostTurn, turn);
    shortest = Math.min(shortest, len);
    assert.ok(turn >= 105 && turn <= 135, `lake at ${l.s0}: the arc turns ${turn.toFixed(0)} degrees`);
    assert.ok(len >= 160 && len <= 340, `lake at ${l.s0}: the arc is ${len.toFixed(0)} m of trail`);
    // the lake is on the inside of that turn: it bends toward -side (heading +z, a bend toward +x has positive curvature)
    assert.equal(Math.sign(signedCurvature(l.s0)), -l.side, `lake at ${l.s0}: the arc bends away from the lake`);
    let steepest = 0;
    let tight = Infinity;
    let tightAll = Infinity;
    for (let s = l.s0 - 250; s <= l.s0 + 250; s += 0.25) {
      steepest = Math.max(steepest, Math.abs(trailDX(s)));
      const R = 1 / trailCurvature(s);
      tightAll = Math.min(tightAll, R);
      if (Math.abs(s - l.s0) <= 150) tight = Math.min(tight, R);
    }
    tightestArc = Math.min(tightestArc, tight);
    // (the legs are 57 to 62 degrees off the z axis by design, and the line they are added to leans a little)
    assert.ok(Math.atan(steepest) * DEG < 70, `lake at ${l.s0}: a leg ${(Math.atan(steepest) * DEG).toFixed(0)} degrees off the route`);
    // the shore bends (land.js "Shore bends": the leg's S, R 23 to 27, and the bend back, R 23 to 28; the joining line
    // tightens one a little): tighter than the 30 m that counts as a bend (tools/straights.mjs), never sharp (SIGN_RADIUS)
    assert.ok(tight >= 20, `lake at ${l.s0}: a bend of ${tight.toFixed(0)} m radius on the way round`);
    assert.ok(tightAll >= 15, `lake at ${l.s0}: a bend of ${tightAll.toFixed(1)} m radius where the wander comes back`);
    // nothing here is sharp enough for a warning sign, and none stands in the zone for a bend beyond it... in the water
    assert.equal(trailBends(l.s0 - 200, l.s0 + 200).length, 0, `lake at ${l.s0}: a signed bend by the lake`);
    for (const g of trailSigns(l.s0 - 260, l.s0 + 260)) assert.ok(waterAt(g.x, g.z) >= 3, `lake at ${l.s0}: a sign in the water`);
  }
  // what the documentation says of them
  assert.ok(leastTurn > 108 && mostTurn < 130, `arcs turn ${leastTurn.toFixed(0)} to ${mostTurn.toFixed(0)} degrees`);
  assert.ok(tightestArc > 21 && tightestArc < 30, `tightest ${tightestArc.toFixed(0)} m`);
  assert.ok(shortest > 165, `shortest arc ${shortest.toFixed(0)} m`);
});

test('the water is on the inside all the way round, 7 m and more from the tread, and never across it', () => {
  for (const l of LAKES) {
    let nearest = Infinity;
    let a = null;
    let b = null;
    for (let s = l.s0 - 259; s <= l.s0 + 259; s += 0.5) {
      const sd = waterAt(trailX(s), s);
      nearest = Math.min(nearest, sd);
      // the whole tread and the riding line either side of it are dry
      for (const d of [-1.5, 1.5]) assert.ok(waterAt(...inside(l, s, d)) > 5, `lake at ${l.s0}: water ${waterAt(...inside(l, s, d)).toFixed(1)} m from the tread at ${(s - l.s0).toFixed(0)}`);
      if (sd < 14) {
        if (a === null) a = s;
        b = s;
      }
    }
    assert.ok(nearest > 6.9 && nearest < 7.6, `lake at ${l.s0}: the tread comes ${nearest.toFixed(1)} m from the water`);
    // along the shore: water within 14 m on the lake's side at every step, dry land on the other
    const len = trailLength(a, b);
    assert.ok(len >= 215, `lake at ${l.s0}: the trail follows the shore for ${len.toFixed(0)} m`);
    assert.ok(a < l.s0 - 75 && b > l.s0 + 75, `lake at ${l.s0}: shore from ${(a - l.s0).toFixed(0)} to ${(b - l.s0).toFixed(0)}`);
    for (let s = a; s <= b; s += 2) {
      assert.ok(waterAt(...inside(l, s, 18)) < 0, `lake at ${l.s0}: no water inside the trail at ${(s - l.s0).toFixed(0)}`);
      assert.ok(waterAt(...inside(l, s, -12)) > 15, `lake at ${l.s0}: water outside the trail at ${(s - l.s0).toFixed(0)}`);
    }
    // level along the shore, 0.8 m above the water (but for the straights' swells and rollers, which only rise from it:
    // land.js "Straights"); and no steeper than ordinary trail on the way in and out
    let lo = Infinity;
    let hi = -Infinity;
    for (let s = a; s <= b; s += 1) {
      lo = Math.min(lo, trailHeight(s));
      hi = Math.max(hi, trailHeight(s));
    }
    assert.ok(hi - lo < ST_LIFT, `lake at ${l.s0}: the tread varies ${(hi - lo).toFixed(2)} m along the shore`);
    assert.ok(Math.abs(lo - l.water - 0.8) < 0.1, `lake at ${l.s0}: tread ${(lo - l.water).toFixed(2)} m above the water`);
    for (let s = l.s0 - 250; s < l.s0 + 215; s += 2) {
      const e = trailAhead(trailAhead(s, 8), 7);
      const grade = Math.abs(trailHeight(e) - trailHeight(s)) / 15;
      assert.ok(grade < 0.16, `lake at ${l.s0}: ${(grade * 100).toFixed(0)}% at ${(s - l.s0).toFixed(0)}`);
    }
  }
});

test('it is a big lake in a basin, inside its slot, with an island', () => {
  for (const l of LAKES) {
    // across the route it runs from under the arc's apex to `len` beyond the line: 330 m and more of open water
    let wet = 0;
    let far = 0;
    let wide = 0;
    for (let u = -360; u <= 290; u += 5) {
      let row = 0;
      for (let v = -255; v <= 255; v += 5) {
        const sd = waterAt(l.xc + l.side * u, l.s0 + v);
        if (sd < 0) {
          wet++;
          row++;
          assert.ok(Math.abs(v) < 165, `lake at ${l.s0}: water ${v} m along the route`);
        }
        // (WATER_REACH is 90 m: the land is shaped no further than that from a shore, and never at the slot's edge)
        if (Math.abs(v) > 250) assert.ok(!(sd < 90), `lake at ${l.s0}: the lake still shapes the ground at the edge of its slot`);
      }
      if (row) far = far || u;
      wide = Math.max(wide, row * 5);
    }
    assert.ok((wet * 25) / 1e4 > 6.5, `lake at ${l.s0}: ${((wet * 25) / 1e4).toFixed(1)} ha`);
    assert.ok(far < -240 && wide > 180, `lake at ${l.s0}: reaches ${-far} m beyond the line, ${wide} m wide`);
    // the island: land with water all round it, standing clear of the surface, with trees
    const i = l.island;
    assert.ok(waterAt(i.x, i.z) > 8, `lake at ${l.s0}: the island's middle is ${waterAt(i.x, i.z).toFixed(1)} m from its shore`);
    assert.ok(groundHeight(i.x, i.z) - l.water > 1.5, `lake at ${l.s0}: the island stands ${(groundHeight(i.x, i.z) - l.water).toFixed(1)} m out of the water`);
    assert.ok(treeDensity(i.x, i.z) > 0.5);
    for (let a = 0; a < 6.28; a += 0.4) {
      const sd = waterAt(i.x + Math.cos(a) * (i.r + 12), i.z + Math.sin(a) * (i.r + 12));
      assert.ok(sd < -3, `lake at ${l.s0}: the island joins the shore`);
    }
    const off = Math.hypot(i.x - trailX(l.s0), i.z - l.s0);
    assert.ok(off > 60 && off < 115, `lake at ${l.s0}: the island is ${off.toFixed(0)} m from the apex of the arc`);
    // the haze thins over the water and nowhere else
    assert.equal(lakeOpen(i.x, i.z + i.r + 20), 1);
    assert.equal(lakeOpen(trailX(l.s0 - 255), l.s0 - 255), 0);
    assert.ok(lakeOpen(trailX(l.s0), l.s0) > 0.9);
  }
  for (const l of NEAR) {
    // the ground never steps and the water is never perched: straight lines all over the zone, in 0.25 m steps
    let seed = 77;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    let step = 0;
    for (let n = 0; n < 220; n++) {
      const x0 = l.xc + l.side * (-340 + rnd() * 600);
      const z0 = l.s0 + (rnd() * 2 - 1) * 275;
      const a = rnd() * Math.PI * 2;
      let prev = groundHeight(x0, z0);
      for (let t = 0.25; t < 50; t += 0.25) {
        const x = x0 + Math.cos(a) * t;
        const z = z0 + Math.sin(a) * t;
        const h = groundHeight(x, z);
        step = Math.max(step, Math.abs(h - prev));
        prev = h;
        const sd = waterAt(x, z);
        if (sd > 0 && sd < 6) assert.ok(h > l.water - 0.4, `lake at ${l.s0}: ground ${(h - l.water).toFixed(2)} m against the water ${sd.toFixed(1)} m from the shore`);
        if (sd < -30) assert.ok(h < l.water - 2, `lake at ${l.s0}: only ${(l.water - h).toFixed(2)} m deep ${(-sd).toFixed(0)} m out`);
      }
    }
    // (0.45 until the straights raised the shore's tread up to 0.8 m: one sampled line down the bank beside it at s0 - 85
    // now drops 0.46 in 0.25 m. Square across the trail the bank beside the tread already dropped 0.73 there before)
    assert.ok(step < 0.5, `lake at ${l.s0}: the ground steps ${step.toFixed(2)} m in 0.25 m`);
  }
});

test('nearestTrail holds on the steep legs', () => {
  for (const l of NEAR) {
    let seed = 4242;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    let worst = 0;
    for (let i = 0; i < 500; i++) {
      const s = l.s0 + (rnd() * 2 - 1) * 255;
      const dx = trailDX(s);
      const inv = 1 / Math.sqrt(1 + dx * dx);
      const d = (rnd() * 2 - 1) * 8;
      const x = trailX(s) + inv * d;
      const z = s - dx * inv * d;
      let best = Infinity;
      for (let t = z - 9; t <= z + 9; t += 0.01) best = Math.min(best, Math.hypot(trailX(t) - x, t - z));
      worst = Math.max(worst, Math.abs(Math.abs(nearestTrail(x, z, {}).d) - best));
    }
    assert.ok(worst < 0.1, `lake at ${l.s0}: nearestTrail off by ${worst.toFixed(2)} m`);
  }
});

test('the autopilot and the friends ride right round at any speed, on the tread and out of the water', () => {
  const limit = TRAIL_HALF_WIDTH + 0.3;
  // a friend keeps to its own side of the tread (buddy.js sideAt) and swings a little wider through the shore bends' S
  // (1.2 to 1.5 m at its widest: on the ordinary trail they ride up to 2.4 m off), still 5 m and more from the water
  const friendLimit = TRAIL_HALF_WIDTH + 0.8;
  for (const l of NEAR) {
    const start = l.s0 - 290;
    const end = l.s0 + 262;
    for (const speed of [4, 7, 10.5]) {
      const player = new BoardSim([], start);
      player.obstacles = false;
      const buddies = [new Buddy(0), new Buddy(1)];
      for (const b of buddies) b.yieldIn = Infinity;
      for (const b of buddies) {
        b.place(player);
        b.nextFall = Infinity;
      }
      let off = 0;
      const friendOff = [0, 0];
      const ahead = [0, 0];
      let n = 0;
      let t = 0;
      let slowest = Infinity;
      const nt = {};
      for (; t < 300 && player.z < end; t += DT) {
        player.step(DT, { thr: autopilotThrottle(player, cruise(speed)(player)), steer: autopilotSteer(player) });
        assert.equal(player.crashed, false, `${speed} m/s: the autopilot wiped out (${player.crashCause}) at ${(player.z - l.s0).toFixed(0)}`);
        for (const b of buddies) {
          b.step(DT, player);
          assert.equal(b.sim.crashed, false, `${speed} m/s: a friend wiped out (${b.sim.crashCause}) at ${(b.sim.z - l.s0).toFixed(0)}`);
          assert.ok(waterAt(b.sim.x, b.sim.z) > 3, `${speed} m/s: a friend at the water's edge`);
        }
        nearestTrail(player.x, player.z, nt);
        if (Math.abs(nt.s - l.s0) > 250) continue;
        off = Math.max(off, Math.abs(nt.d));
        if (t > 8) slowest = Math.min(slowest, player.v);
        n++;
        buddies.forEach((b, i) => {
          if (b.age - b.waitedAt > 8) friendOff[i] = Math.max(friendOff[i], Math.abs(nearestTrail(b.sim.x, b.sim.z, nt).d)); // (a friend pulled over stands off the tread)
          if (b.gap > 1) ahead[i]++;
        });
      }
      assert.ok(player.z >= end, `${speed} m/s: only got to ${(player.z - l.s0).toFixed(0)} in ${t.toFixed(0)} s`);
      assert.ok(off < limit, `${speed} m/s: the autopilot ran ${off.toFixed(2)} m off the centre line`);
      // nothing to brake for: the arc is taken at the speed asked
      assert.ok(slowest > speed * 0.8, `${speed} m/s: slowed to ${slowest.toFixed(1)} m/s`);
      buddies.forEach((b, i) => {
        assert.ok(friendOff[i] < friendLimit, `${speed} m/s: a friend ran ${friendOff[i].toFixed(2)} m off the centre line`);
        assert.ok(ahead[i] / n > 0.8, `${speed} m/s: a friend was ahead only ${Math.round((100 * ahead[i]) / n)}% of the way round`);
      });
    }
  }
  // and with the rocks and roots back on the trail either side of it, on three more lakes
  for (const l of LAKES.slice(2, 5)) {
    const r = ride({ start: l.s0 - 200, seconds: 75, throttle: cruise(8) });
    assert.equal(r.crashedAt, null, `lake at ${l.s0}: ${r.sim.crashCause}`);
    assert.ok(r.sim.z > l.s0 + 150, `lake at ${l.s0}: got to ${(r.sim.z - l.s0).toFixed(0)}`);
  }
});

test('riding into the great lake is a wipe-out, from the beach too', () => {
  for (const [at, why] of [[-60, 'the bank'], [0, 'the beach']]) {
    const sim = new BoardSim([], first.s0 + at);
    let cause = '';
    sim.onCrash = (c) => (cause = c);
    // steer > 0 turns right, which is -x; the lake is on the -side side of the trail
    // (a quarter turn toward it, then straight on: held, the turn is a circle smaller than the gap)
    for (let t = 0; t < 14 && !sim.crashed; t += DT) sim.step(DT, { thr: 0.6, steer: t < 1.1 ? (first.side > 0 ? 1 : -1) : 0 });
    assert.equal(cause, 'water', why);
    assert.ok(waterAt(sim.x, sim.z) < 0, 'and the board is in the water');
  }
  // the beach shelves: a board can be ridden along the wet edge
  const b = first.beach;
  const wet = [b.x - first.side * 1.2, b.z];
  assert.ok(waterAt(...wet) < 0 && first.water - groundHeight(...wet) < 0.15, `the beach is ${(first.water - groundHeight(...wet)).toFixed(2)} m deep 1.2 m out`);
  assert.ok(cabinDistance(first.cabin.cx, first.cabin.cz) === 0);
});

test('the dock, the boats and the birds: where the plan puts them, on every lake', () => {
  const nt = {};
  const off = (x, z) => Math.abs(nearestTrail(x, z, nt).d);
  for (const l of LAKES) {
    const plan = lakePlan(l);
    assert.equal(lakePlan(l), plan, 'one plan a lake');
    // the dock: its foot on the bank beside the trail, its end well out over deep water
    const d = plan.dock;
    assert.ok(waterAt(d.x, d.z) > 0.5 && waterAt(d.x, d.z) < 3, `lake at ${l.s0}: the dock's foot is ${waterAt(d.x, d.z).toFixed(1)} m from the water`);
    assert.ok(off(d.x, d.z) > 4 && off(d.x, d.z) < 12, `lake at ${l.s0}: the dock's foot is ${off(d.x, d.z).toFixed(1)} m from the trail`);
    const end = [d.x + d.ux * DOCK_LENGTH, d.z + d.uz * DOCK_LENGTH];
    assert.ok(waterAt(...end) < -9 && l.water - groundHeight(...end) > 2, `lake at ${l.s0}: the dock ends in ${(l.water - groundHeight(...end)).toFixed(1)} m of water`);
    assert.ok(d.posts.length >= 12);
    for (const post of d.posts) assert.ok(off(post.x, post.z) > CLEAR, `lake at ${l.s0}: a dock post on the tread`);
    // nothing solid on or beside the tread, in the water beyond wading, or outside the lake's own slot
    assert.ok(plan.solids.length > 15);
    for (const s of plan.solids) {
      assert.ok(off(s.x, s.z) - s.r > CLEAR - 0.6, `lake at ${l.s0}: something solid ${(off(s.x, s.z) - s.r).toFixed(1)} m from the centre line`);
      assert.ok(Math.abs(s.z - l.s0) < 200);
    }
    for (const b of plan.benches) assert.ok(off(b.x, b.z) > CLEAR + 1 && cabinDistance(b.x, b.z) < 6, `lake at ${l.s0}: a bench out of the yard`);
    assert.ok(plan.benches.length >= 2, `lake at ${l.s0}: ${plan.benches.length} benches`);
    assert.ok(off(plan.fire.x, plan.fire.z) > 4.5, `lake at ${l.s0}: the fire ring is ${off(plan.fire.x, plan.fire.z).toFixed(1)} m from the trail`);
    assert.ok(Math.hypot(plan.rack.x - l.cabin.cx, plan.rack.z - l.cabin.cz) < 8 && off(plan.rack.x, plan.rack.z) > 6);
    // the cabin: 13 to 15 m back on the outside of the trail, dry, on a level pad, looking at the water over the trail
    const c = l.cabin;
    assert.ok(off(c.cx, c.cz) > 11 && off(c.cx, c.cz) < 16 && waterAt(c.cx, c.cz) > 18, `lake at ${l.s0}: cabin ${off(c.cx, c.cz).toFixed(1)} m from the trail, ${waterAt(c.cx, c.cz).toFixed(0)} from the water`);
    for (const [dx, dz] of [[0, 0], [3, 2], [-3, -2]]) assert.ok(Math.abs(groundHeight(c.cx + dx, c.cz + dz) - c.level) < 0.05, 'pad not level');
    assert.ok(waterAt(c.cx + Math.sin(c.yaw) * 30, c.cz + Math.cos(c.yaw) * 30) < 0, `lake at ${l.s0}: the cabin does not face the water`);
    assert.equal(treeDensity(c.cx, c.cz), 0);
    assert.equal(treeDensity(d.x, d.z), 0);
    // the boats: three rowboats (one tied up, one adrift, one on the sand), canoes afloat and racked, a fishing boat, a sailboat
    const kinds = plan.boats.map((b) => b.kind + ':' + b.mode).sort();
    assert.deepEqual(kinds, ['canoe:drift', 'canoe:racked', 'canoe:racked', 'fishing:anchored', 'rowboat:beached', 'rowboat:drift', 'rowboat:moored', 'sailboat:sail']);
    const pose = {};
    for (const b of plan.boats) {
      for (let t = 0; t < 900; t += 7.3) {
        boatAt(b, t, pose);
        const sd = waterAt(pose.x, pose.z);
        if (b.mode === 'racked') assert.ok(sd > 15);
        else if (b.mode === 'beached') assert.ok(sd > 0.3 && sd < 3 && off(pose.x, pose.z) > CLEAR + 1.2, `lake at ${l.s0}: the beached boat is ${sd.toFixed(1)} m from the water, ${off(pose.x, pose.z).toFixed(1)} from the trail`);
        else assert.ok(sd < (b.kind === 'sailboat' ? -6 : -4), `lake at ${l.s0}: the ${b.kind} (${b.mode}) is ${(-sd).toFixed(1)} m from the shore at ${t.toFixed(0)} s`);
        assert.ok(Math.abs(pose.bob) < 0.06 && Math.abs(pose.roll) < 0.25);
      }
    }
    // the sailboat goes right round the island
    const sail = plan.boats.find((b) => b.kind === 'sailboat');
    assert.ok(sail.r >= l.island.r + 12 && sail.r <= l.island.r + 30);
    // the birds: on the water (or, the geese on the sand, at its edge), never on the tread
    assert.ok(plan.flocks.reduce((n, f) => n + f.n, 0) >= 15 && plan.flocks.some((f) => f.kind === 'goose') && plan.flocks.some((f) => f.ashore));
    for (const f of plan.flocks) {
      for (let i = 0; i < f.n; i++) {
        for (let t = 0; t < 600; t += 11.7) {
          birdAt(f, i, t, pose);
          const sd = waterAt(pose.x, pose.z);
          if (f.ashore) assert.ok(sd > -1 && sd < 5 && off(pose.x, pose.z) > CLEAR, `lake at ${l.s0}: a goose ashore ${sd.toFixed(1)} m from the water`);
          else assert.ok(sd < -1.5, `lake at ${l.s0}: a ${f.kind} ${(-sd).toFixed(1)} m from the shore`);
        }
      }
    }
    assert.ok(plan.lilies.length >= 20 && plan.reeds.length >= 60, `lake at ${l.s0}: ${plan.lilies.length} lily pads, ${plan.reeds.length} reeds`);
    for (const p of plan.lilies) assert.ok(waterAt(p.x, p.z) < -1);
    for (const r of plan.reeds) assert.ok(Math.abs(waterAt(r.x, r.z)) < 3 && off(r.x, r.z) > CLEAR);
  }
});

test('the dock and the cabin are solid; the autopilot never touches any of it', () => {
  const plan = lakePlan(first);
  const hit = {};
  const post = plan.dock.posts[0];
  assert.ok(lakeCollide(plan, post.x + 0.1, post.z, 0.2, hit) && hit.depth > 0);
  assert.ok(lakeCollide(plan, first.cabin.cx, first.cabin.cz, 0.2, hit));
  assert.equal(lakeCollide(plan, trailX(first.s0), first.s0, 0.2, hit), null);
  // a ride right round with the plan as a collider: nothing is hit (a hit would slow or crash the board)
  const sim = new BoardSim([{ kind: 'cabin', collide: (x, z, r, out) => lakeCollide(plan, x, z, r, out) }], first.s0 - 200);
  sim.obstacles = false;
  let touched = 0;
  for (let t = 0; t < 90 && sim.z < first.s0 + 200; t += DT) {
    sim.step(DT, { thr: autopilotThrottle(sim, cruise(8)(sim)), steer: autopilotSteer(sim) });
    if (lakeCollide(plan, sim.x, sim.z, 0.6, hit)) touched++;
  }
  assert.equal(sim.crashed, false);
  assert.ok(sim.z >= first.s0 + 200);
  assert.equal(touched, 0, 'the autopilot came within 0.6 m of something solid');
  // riding at the dock from the trail ends at its posts or in the water, never under it and away
  const d = plan.dock;
  const b = new BoardSim([{ kind: 'cabin', collide: (x, z, r, out) => lakeCollide(plan, x, z, r, out) }], first.dock.s);
  b.yaw = Math.atan2(d.ux, d.uz);
  b.v = 6;
  for (let t = 0; t < 6 && !b.crashed; t += DT) b.step(DT, { thr: 0.5, steer: 0 });
  assert.ok(b.crashed, 'rode through the dock');
  assert.ok(['cabin', 'water'].includes(b.crashCause), b.crashCause);
});
