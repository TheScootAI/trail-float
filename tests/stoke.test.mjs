// Stoke (src/stoke.js; docs/features/stoke.md): the player's own points and odometer. Pure counters first, then the
// real world ridden (a flow section's walls, every kind of skills feature, the side trail) through the same readFrame
// main.js uses.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SWITCH_MULT, Stoke, Coverage, Odometer, ODO_KEY, M_PER_POINT, SIDE_TRAIL_MULT, BONK_POINTS, CLEAN_HOLD, BERM_CAP, BERM_V_MIN, SKILL_POINTS,
  parseOdometer, distText, pointsText, readFrame, newFrame, FALL_SHARE, FALL_CAP, fallCost,
} from '../src/stoke.js';
import { BoardSim, steerToward } from '../src/rider/physics.js';
import { nearestTrail, surfaceHeight, trailLength, trailAhead, trailFlows, bermStrength, trailDX, trailX } from '../src/world/land.js';
import { sideTrailAt, trailSideTrails, sidePoint } from '../src/world/sidetrailplan.js';
import { skillLocal, skillPoint, trailSkills, trailBeams } from '../src/world/skillplan.js';
import { wrapAngle } from '../src/util.js';
import { cruise, DT, MPH } from './helpers.mjs';

const WORLD = { nearestTrail, surfaceHeight, sideTrailAt, trailLength, skillLocal };

/** A frame on the main tread at parameter s (1 m of trail per unit), moving at v. */
const mainF = (s, v = 5, more = {}) => ({ ...newFrame(), speed: v, s, sToM: 1, onMain: true, ...more });
/** Ride s from a to b in steps of `step`, each `dt` long. */
function rideLine(st, a, b, { step = 0.5, v = 5, make = (s) => mainF(s, v) } = {}) {
  const dir = Math.sign(b - a);
  for (let s = a; dir > 0 ? s <= b : s >= b; s += dir * step) st.step(step / v, make(s));
}

test('distance: a point every 10 m of NEW trail; back and forth over it pays nothing; riding switch past the start pays', () => {
  assert.equal(M_PER_POINT, 10);
  const st = new Stoke();
  rideLine(st, 100, 1100);
  assert.equal(st.points, 100, '1 km: 100 points');
  rideLine(st, 1100, 600); // back down it (turned round, or riding switch): all covered
  rideLine(st, 600, 1100);
  rideLine(st, 1100, 100);
  assert.equal(st.points, 100, 'back and forth: nothing more');
  rideLine(st, 100, 0); // on past where it began: new trail
  assert.equal(st.points, 110);
  assert.equal(st.byKind.distance, 110);
  assert.ok(st.rideM > 3000, 'the odometer counts every metre ridden, both ways');
});

test('distance: standing still, a crash, off the tread and a teleport pay nothing', () => {
  const st = new Stoke();
  for (let i = 0; i < 600; i++) st.step(1 / 60, mainF(50, 0)); // stood still
  for (let i = 0; i < 600; i++) st.step(1 / 60, mainF(50 + i * 0.05, 3, { crashed: true })); // sliding in a fall
  for (let i = 0; i < 600; i++) st.step(1 / 60, mainF(100 + i * 0.1, 6, { onMain: false })); // off the tread
  assert.equal(st.points, 0);
  st.step(0.1, mainF(1000));
  st.step(0.1, mainF(3000)); // a respawn, a checkpoint, a mountain's other leg: rebased, never paid
  assert.equal(st.points, 0);
  rideLine(st, 3000, 3100);
  assert.equal(st.points, 10);
});

test('the side trail counts x SIDE_TRAIL_MULT, only on its own tread, and not twice', () => {
  assert.equal(SIDE_TRAIL_MULT, 10);
  const st = new Stoke();
  const sideF = (u) => ({ ...newFrame(), speed: 3, side: 0, u });
  rideLine(st, 0, 100, { v: 3, make: sideF });
  assert.equal(st.points, 100, '100 m of side trail: 100 points (10 m of main trail pays 1)');
  assert.equal(st.byKind.side, 100);
  rideLine(st, 100, 0, { v: 3, make: sideF });
  assert.equal(st.points, 100, 'back down it: nothing');
  assert.ok(st.sideM > 199);
  // off its tread (side -1, not on the main tread either): nothing
  rideLine(st, 0, 50, { v: 3, make: (u) => ({ ...newFrame(), speed: 3, side: -1, u }) });
  assert.equal(st.points, 100);
});

test('bonks pay by the HUD tier; a landing pays once ridden away from it, not if it falls', () => {
  const st = new Stoke();
  assert.equal(st.bonk('bonk'), BONK_POINTS.bonk);
  assert.equal(st.bonk('big'), 25);
  assert.equal(st.bonk('max'), 50);
  assert.equal(st.points, 85);
  st.landed(0.2, 0);
  for (let i = 0; i < 60; i++) st.step(1 / 60, mainF(10, 0)); // too short a hop: nothing
  assert.equal(st.points, 85);
  st.landed(0.8, 0.6);
  let ev = null;
  for (let t = 0; t < CLEAN_HOLD + 0.1; t += 1 / 60) {
    const e = st.step(1 / 60, mainF(10, 0));
    if (e.kind) ev = { ...e };
  }
  assert.equal(ev.kind, 'landing');
  assert.equal(ev.label, 'drop');
  assert.ok(ev.points >= 30 && ev.points <= 60, `${ev.points}`);
  const before = st.points;
  st.landed(1, 0);
  st.step(0.1, mainF(10, 0));
  st.fell(false); // (a fall where the points do not count: only the cancelling; the cost is the next test's)
  for (let i = 0; i < 60; i++) st.step(1 / 60, mainF(10, 0, { crashed: i < 30 }));
  assert.equal(st.points, before, 'a landing that falls pays nothing');
});

// The owner, 2026-12-12: "Should a fall ever cost points? - Yes" (until then points only went up).
test('a fall costs FALL_SHARE of this ride\'s points, rounded, at most FALL_CAP, never below zero; it still cancels what waited to pay', () => {
  assert.equal(FALL_SHARE, 0.1);
  assert.equal(FALL_CAP, 250);
  assert.deepEqual([0, 3, 4, 5, 9, 370, 1234, 2500, 9999].map(fallCost), [0, 0, 0, 1, 1, 37, 123, 250, 250]);
  const st = new Stoke();
  st.bonk('max');
  st.bonk('max');
  st.bonk('max');
  st.bonk('big'); // 175
  st.landed(1, 0); // waiting to pay
  assert.equal(st.fell(), 18, '10 % of 175, rounded');
  assert.equal(st.points, 157);
  assert.equal(st.lost, 18);
  assert.equal(st.falls, 1);
  for (let i = 0; i < 60; i++) st.step(1 / 60, mainF(10, 0, { crashed: i < 30 }));
  assert.equal(st.points, 157, 'the landing that fell pays nothing, as before');
  // again and again: it shrinks, never below zero
  for (let k = 0; k < 200; k++) st.fell();
  assert.ok(st.points >= 0 && st.points < 5, `${st.points}`);
  assert.equal(st.fell(), 0, 'under 5 points a fall costs nothing');
  // capped: a big ride loses at most FALL_CAP a fall
  const big = new Stoke();
  for (let k = 0; k < 100; k++) big.bonk('max'); // 5000
  assert.equal(big.fell(), FALL_CAP);
  assert.equal(big.points, 5000 - FALL_CAP);
  // fell(false): nothing taken (main.js passes stokeOn(): not riding, the tutorial, a section, the ambulance)
  assert.equal(big.fell(false), 0);
  assert.equal(big.points, 5000 - FALL_CAP);
  // byKind is what was earned; points = earned - lost
  const earned = Object.values(big.byKind).reduce((a, b) => a + b, 0);
  assert.equal(big.points, earned - big.lost);
  // a fresh ride starts clean
  big.newRide();
  assert.ok(big.points === 0 && big.lost === 0 && big.falls === 0);
});

test('the best ride is the ride\'s points as they stand: a fall after the peak takes its cost off the record too', () => {
  const mem = new Map();
  const storage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
  mem.set(ODO_KEY, JSON.stringify({ total: 0, side: 0, best: 100 }));
  const odo = new Odometer(storage);
  const st = new Stoke();
  for (let k = 0; k < 10; k++) st.bonk('max'); // 500
  assert.equal(odo.save(st), true);
  assert.equal(odo.best, 500);
  st.fell(); // -50
  odo.save(st);
  assert.equal(odo.best, 450, 'the record follows the ride down');
  assert.equal(odo.bestWith(st), 450);
  for (let k = 0; k < 40; k++) st.fell();
  odo.save(st);
  assert.equal(odo.best, 100, 'never under the best before this ride');
  assert.equal(parseOdometer(mem.get(ODO_KEY)).best, 100);
  // the next ride starts from the record as it stood
  odo.newRide();
  st.newRide();
  st.bonk('bonk');
  assert.equal(odo.save(st), false);
  assert.equal(odo.best, 100);
});

test('berms: up the wall at speed pays by the metre, capped a wall; standing on a wall or slow pays nothing', () => {
  const st = new Stoke();
  const wall = (q, v, key = 7) => mainF(0, v, { bermQ: q, bermH: 1.2, bermKey: key, onMain: false });
  for (let i = 0; i < 300; i++) st.step(1 / 60, wall(0.7, 0)); // stood on it
  for (let i = 0; i < 300; i++) st.step(1 / 60, wall(0.7, BERM_V_MIN - 0.3)); // under 8 mph
  for (let i = 0; i < 300; i++) st.step(1 / 60, wall(0.2, 8)); // at its foot
  assert.equal(st.points, 0);
  let last = null;
  for (let i = 0; i < 90; i++) {
    const e = st.step(1 / 60, wall(0.8, 8)); // 12 m up the wall
    if (e.kind) last = { ...e };
  }
  assert.equal(last.kind, 'berm');
  assert.ok(st.byKind.berm >= 4 && st.byKind.berm <= 6, `${st.byKind.berm} for 12 m`);
  // off the wall: the pass ends with its total
  let done = null;
  for (let i = 0; i < 30; i++) {
    const e = st.step(1 / 60, mainF(0, 8));
    if (e.kind === 'berm' && e.done) done = { ...e };
  }
  assert.equal(done.points, st.byKind.berm);
  // back and forth on the same wall: never more than BERM_CAP
  for (let k = 0; k < 20; k++) {
    for (let i = 0; i < 90; i++) st.step(1 / 60, wall(0.9, 8));
    for (let i = 0; i < 30; i++) st.step(1 / 60, mainF(0, 8));
  }
  assert.equal(st.byKind.berm, BERM_CAP);
  for (let i = 0; i < 90; i++) st.step(1 / 60, wall(0.9, 8, 8)); // the next wall pays
  assert.ok(st.byKind.berm > BERM_CAP);
});

test('skills: end to end pays SKILL_POINTS by kind at any speed; off it partway, or a fall, pays nothing; once a pass', () => {
  const f = { kind: 'skinny', L: 10 };
  const ride = (st, from, to, v, { fall = -1, off = -1 } = {}) => {
    let paid = 0;
    const dir = Math.sign(to - from);
    for (let u = from; dir > 0 ? u <= to : u >= to; u += dir * v / 60) {
      const e = st.step(1 / 60, mainF(0, v, { deck: off >= 0 && (dir > 0 ? u > off : u < off) ? null : f, deckU: u, crashed: fall >= 0 && u > fall }));
      if (e.kind === 'skill') paid += e.points;
    }
    for (let i = 0; i < 60; i++) {
      const e = st.step(1 / 60, mainF(0, v));
      if (e.kind === 'skill') paid += e.points;
    }
    return paid;
  };
  const st = new Stoke();
  assert.equal(ride(st, 0, 10, 1), SKILL_POINTS.skinny, 'slow and clean');
  assert.equal(ride(st, 10, 0, 6), SKILL_POINTS.skinny, 'the other way, quick: again (a new pass)');
  assert.equal(ride(st, 0, 10, 3, { off: 5 }), 0, 'off its side half way');
  assert.equal(ride(st, 0, 10, 3, { fall: 7 }), 0, 'a fall on it');
  assert.equal(ride(st, 4, 10, 3), 0, 'on from its side, half way along');
  // back and forth on it without leaving: one pass, paid once
  const st2 = new Stoke();
  let paid = 0;
  for (let k = 0; k < 4; k++) {
    for (let u = k % 2 ? 10 : 0; k % 2 ? u >= 0 : u <= 10; u += (k % 2 ? -1 : 1) * 0.05) {
      const e = st2.step(1 / 60, mainF(0, 3, { deck: f, deckU: u }));
      if (e.kind === 'skill') paid += e.points;
    }
  }
  for (let i = 0; i < 60; i++) if (st2.step(1 / 60, mainF(0, 3)).kind === 'skill') paid += SKILL_POINTS.skinny;
  assert.equal(paid, SKILL_POINTS.skinny);
  for (const k of ['log', 'seesaw', 'skinny', 'drop', 'beam', 'beamShort', 'wave']) assert.ok(SKILL_POINTS[k] >= 100 && SKILL_POINTS[k] <= 300, k);
});

test('Coverage merges what it covers', () => {
  const c = new Coverage();
  assert.equal(c.cover(0, 10), 10);
  assert.equal(c.cover(20, 30), 10);
  assert.equal(c.cover(5, 25), 10);
  assert.equal(c.cover(30, 0), 0);
  assert.equal(c.iv.length, 2);
  assert.equal(c.length, 30);
  assert.equal(c.cover(NaN, 4), 0);
});

test('the odometer: lifetime distance, side trail and best points saved on the device; bad or no storage is harmless; units', () => {
  const mem = new Map();
  const storage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)) };
  const st = new Stoke();
  const odo = new Odometer(storage);
  assert.equal(odo.total, 0);
  rideLine(st, 0, 1000);
  st.step(0.1, { ...newFrame(), speed: 3, side: 0, u: 0 });
  rideLine(st, 0, 30, { v: 3, make: (u) => ({ ...newFrame(), speed: 3, side: 0, u }) });
  assert.equal(odo.save(st), true, 'a first ride is the best');
  odo.save(st); // (twice: nothing counted twice)
  const o = parseOdometer(mem.get(ODO_KEY));
  assert.ok(Math.abs(o.total - st.rideM) < 1 && o.side >= 30 && o.best === st.points, mem.get(ODO_KEY));
  // the next ride adds to it
  const odo2 = new Odometer(storage);
  const st2 = new Stoke();
  rideLine(st2, 0, 500);
  assert.equal(odo2.save(st2), false, 'fewer points: no best');
  assert.ok(Math.abs(odo2.total - (st.rideM + st2.rideM)) < 2);
  // nothing saved, junk, a storage that throws
  for (const t of [null, '', '{', '[]', '{"total":"x","best":-4}']) assert.deepEqual(parseOdometer(t), { total: 0, side: 0, best: 0 });
  const bad = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };
  const odo3 = new Odometer(bad);
  assert.doesNotThrow(() => odo3.save(st));
  assert.doesNotThrow(() => new Odometer(null).save(st));
  assert.equal(distText(1609.344, false), '1.00 mi');
  assert.equal(distText(2500, true), '2.50 km');
  assert.equal(pointsText(1234567), '1,234,567');
});

// --- the real world, through readFrame --------------------------------------------------------------

/** Ride a BoardSim with `steer(sim)` at `mph`, feeding a Stoke as main.js does, until `done(sim)`. */
function rideWorld(sim, { mph, steer, done, seconds = 60 }) {
  const st = new Stoke();
  const f = newFrame();
  const sc = { prevS: NaN };
  const events = [];
  for (let t = 0; t < seconds && !done(sim); t += DT) {
    sim.step(DT, { thr: cruise(mph / MPH)(sim), steer: steer(sim), jump: false });
    const e = st.step(DT, readFrame(sim, WORLD, f, sc));
    if (e.kind) events.push({ ...e });
    if (sim.crashed) break;
  }
  for (let i = 0; i < 120; i++) {
    const e = st.step(DT, readFrame(sim, WORLD, f, sc));
    if (e.kind) events.push({ ...e });
  }
  return { st, sim, events };
}

const beside = (s, d) => {
  const dx = trailDX(s);
  const inv = 1 / Math.sqrt(1 + dx * dx);
  return [trailX(s) + inv * d, s - dx * inv * d];
};
/** (flow.test.mjs lineSteer) a line `out` m up the wall wherever there is one. */
function lineSteer(sim, out) {
  const nt = nearestTrail(sim.x, sim.z, {});
  const tz = trailAhead(nt.s, 3 + Math.abs(sim.v) * 0.45);
  const T = bermStrength(tz);
  const [x, z] = beside(tz, Math.sign(T) * out * Math.min(1, Math.abs(T) / 0.6));
  return steerToward(wrapAngle(Math.atan2(x - sim.x, z - sim.z) - sim.yaw));
}

test('berms in the world: the flow section at z 522 ridden wall to wall earns style points, its centre line next to none', () => {
  const fl = trailFlows(0, 2000)[0];
  assert.ok(fl && fl.a > 400 && fl.a < 700, 'the first flow section');
  const run = (out) => {
    const sim = new BoardSim([], fl.a - 6);
    sim.v = 15 / MPH;
    return rideWorld(sim, { mph: 15, steer: (s) => lineSteer(s, out), done: (s) => s.z > fl.b + 4 });
  };
  const walls = run(2);
  const centre = run(0);
  assert.equal(walls.sim.crashed, false);
  assert.ok(walls.st.byKind.berm >= 2 * fl.berms.length, `wall to wall: ${walls.st.byKind.berm} berm points over ${fl.berms.length} walls`);
  assert.ok(walls.st.byKind.berm <= BERM_CAP * fl.berms.length);
  assert.ok(walls.events.some((e) => e.kind === 'berm' && e.done), 'a pass total is shown');
  assert.ok(centre.st.byKind.berm <= 2, `the centre line: ${centre.st.byKind.berm}`);
  assert.ok(walls.st.byKind.distance > 0 && centre.st.byKind.distance > 0, 'and the distance');
});

/** Ride skills feature f along its line from 8 m before it to 8 m past it; `offAt`: veer off its side from this u. */
function rideSkill(f, mph, offAt = Infinity) {
  const [x0, z0] = skillPoint(f, -8, 0);
  const sim = new BoardSim([], nearestTrail(x0, z0, {}).s);
  sim.wobbleFalls = false;
  sim.x = x0;
  sim.z = z0;
  sim.y = sim.fy = sim.groundY = surfaceHeight(x0, z0);
  sim.yaw = sim.moveYaw = f.yaw;
  sim.v = mph / MPH;
  const loc = {};
  return rideWorld(sim, {
    mph,
    steer: (s) => {
      skillLocal(f, s.x, s.z, loc);
      const [ax, az] = skillPoint(f, loc.u + Math.max(3, s.v * 0.5), loc.u > offAt ? 1.6 : 0);
      return steerToward(wrapAngle(Math.atan2(ax - s.x, az - s.z) - s.yaw));
    },
    done: (s) => skillLocal(f, s.x, s.z, loc).u > f.L + 8,
    seconds: 20,
  });
}

test('skills in the world: every kind (and a split\'s beams) ridden end to end pays its points; veering off half way pays none', () => {
  const feats = trailSkills(0, 31200);
  const one = {};
  for (const f of feats) one[f.kind] ??= f;
  const beams = trailBeams(0, 31200);
  one.beam = beams.find((b) => b.kind === 'beam');
  one.beamShort = beams.find((b) => b.kind === 'beamShort');
  for (const [kind, f] of Object.entries(one)) {
    for (const mph of [7, 12]) {
      const r = rideSkill(f, mph);
      const paid = r.events.filter((e) => e.kind === 'skill');
      assert.equal(r.sim.crashed, false, `${kind} at ${mph} mph: ${r.sim.crashCause}`);
      assert.equal(paid.length, 1, `${kind} at ${mph} mph: ${paid.length} payouts`);
      assert.equal(paid[0].points, SKILL_POINTS[kind], kind);
    }
    if (kind === 'drop') continue; // (its deck stands 0.7 m up: off its side is a fall, which pays nothing either)
    const off = rideSkill(f, 7, f.L * 0.45);
    assert.equal(off.events.filter((e) => e.kind === 'skill').length, 0, `${kind}: off its side half way, ${off.st.byKind.skill}`);
  }
});

test('the side trail in the world: ridden down it pays x10 its own metres; friends never score (no Stoke but the player\'s)', () => {
  const t = trailSideTrails(0, 4000)[0];
  const p = {};
  sidePoint(t.trail, t.length - 20, p);
  const sim = new BoardSim([], p.z);
  sim.x = p.x;
  sim.z = p.z;
  sim.y = sim.fy = sim.groundY = surfaceHeight(p.x, p.z);
  sim.yaw = sim.moveYaw = wrapAngle(p.yaw + Math.PI); // facing down it
  const at = {};
  const q = {};
  const r = rideWorld(sim, {
    mph: 5,
    steer: (s) => {
      const a = sideTrailAt(s.x, s.z, 3, at);
      if (!a) return 0;
      sidePoint(t.trail, Math.max(0, a.u - 2.5), q);
      return steerToward(wrapAngle(Math.atan2(q.x - s.x, q.z - s.z) - s.yaw));
    },
    done: (s) => (sideTrailAt(s.x, s.z, 3, at)?.u ?? 0) < t.length - 45,
    seconds: 30,
  });
  assert.equal(r.sim.crashed, false, r.sim.crashCause);
  assert.ok(r.st.byKind.side >= 15, `${r.st.byKind.side} points for about 25 m of side trail`);
  assert.equal(r.st.byKind.distance, 0, 'none of it as main trail');
  assert.ok(r.st.sideM > 20);
});

test('riding switch scores SWITCH_MULT (1.25x) for everything: distance, bonks, landings, skills, arrivals; a fall is 10% as it stands', () => {
  assert.equal(SWITCH_MULT, 1.25);
  const st = new Stoke();
  st.mult = SWITCH_MULT;
  rideLine(st, 100, 1100);
  assert.equal(st.points, 125, '1 km: 125 points');
  assert.equal(st.bonk('max'), 63, '50 x 1.25, rounded');
  assert.equal(st.arrived('x'), 250);
  st.landed(0.8, 0);
  const base = st.points;
  for (let i = 0; i < 4; i++) st.step(0.2, mainF(2000 + i, 5));
  assert.equal(st.points - base, Math.round(5 * Math.round((10 + 25 * 0.8) / 5) * 1.25), 'a landing');
  st.mult = 1;
  const n = st.bonk('bonk');
  assert.equal(n, 10, 'forward again: 1x');
});
