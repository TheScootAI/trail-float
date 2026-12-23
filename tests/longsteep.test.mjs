// Long steeps (land.js trailLongSteeps): a second, rarer kind of steep beside the short steep
// drops, 36 to 52 m of face at 33 to 44 % falling 11 to 17 m, with ruts worn down it. The owner:
// "The steeps you have are ok, but i was thinking of much longer steeps. Like 25 meter long steeps
// with ruts. Leave the ones you have though. That first one is a good intro one."; then "The long
// steep is not steep at all. It needs to be really steep and long."
// The count and "the short ones did not move" are checked over the first 31 km; everything about
// their shape and how they ride over the first 65 km (11 of them), so that more than one site is checked.
import test from 'node:test';
import assert from 'node:assert/strict';
import { BoardSim, RUT_ALIGN, RUT_PULL, V_PUSHBACK, V_ROLL, noseSpeed, steepSpeed, trailSpeed } from '../src/rider/physics.js';
import { Buddy } from '../src/rider/buddy.js';
import { blocked } from '../src/world/fauna.js';
import { steepLimit } from '../src/world/passersby.js';
import {
  LONG_CLEAR, LONG_SIGN_LEAD, LONG_START, SIGN_OFFSET,
  bermStrength, cabinDistance, groundHeight, inLongSteep, nearestTrail, rutHeight, signCollide, signDistance, steepAhead, surfaceHeight, trailAhead, trailBridges,
  trailCurvature, trailDrops, trailDX, trailHeight, trailLandmarks, trailLength, trailLongSigns, trailLongSteeps, trailObstacles, trailPlaces, trailPumps, trailSteepDrops,
  trailSteepSigns, trailX, waterAt,
} from '../src/world/land.js';
import { autopilotSteer, cruise, DT } from './helpers.mjs';
import { world } from './passersby-harness.mjs';

const END = 31200;
const FAR = 65000;
const near = trailLongSteeps(0, END);
const longs = trailLongSteeps(0, FAR);
const key = (list) => list.map((d) => `${d.s}:${d.h.toFixed(3)}:${d.side}:${d.ruts.length}`).join(' ');

/** The point `t` metres of trail from a long steep's lip and `q` m across (+ toward +x), with its riding surface. */
function at(d, t, q = 0) {
  const s = trailAhead(d.s, t);
  const dx = trailDX(s);
  const inv = 1 / Math.sqrt(1 + dx * dx);
  const x = trailX(s) + inv * q;
  const z = s - dx * inv * q;
  return { s, x, z, y: surfaceHeight(x, z) };
}

test('the short steep drops are exactly where they were', () => {
  const shorts = trailSteepDrops(0, END);
  assert.equal(shorts.length, 26); // (as main has them: the Sidewinder took two slots)
  assert.deepEqual(shorts.slice(0, 4).map((d) => d.s), [353, 1712, 2447, 3253]);
  assert.equal(trailSteepSigns(0, END).length, 26);
  assert.ok(shorts.every((d) => d.kind === undefined), 'trailSteepDrops lists only the short ones');
});

test('one every 8 to 15 km of trail, clear of each other and of every short one', () => {
  // (the short ones and the places take almost every gap there is, and a footprint is 110 to 170 m: see "Long steeps" in CLAUDE.md)
  assert.ok(near.length >= 3 && near.length <= 6, `${near.length} long steeps in 31 km`);
  assert.deepEqual(near.slice(0, 2).map((d) => d.s), [5816, 13163]);
  assert.ok(longs.length >= 9, `${longs.length} in 65 km`);
  assert.ok(longs.some((d) => d.ruts.length === 2) && longs.some((d) => d.ruts.length === 3), 'two ruts on some, three on others');
  const shorts = trailSteepDrops(0, FAR + 1000);
  for (let i = 0; i < longs.length; i++) {
    const d = longs[i];
    assert.equal(d.kind, 'long');
    assert.ok(d.s >= LONG_START);
    if (i) assert.ok(d.s - longs[i - 1].s >= 800, `two long steeps ${d.s - longs[i - 1].s} m apart at ${d.s}`);
    // (footprints: the short one's from 42 m before its lip to 48 m after it, in the trail parameter)
    for (const q of shorts) assert.ok(d.a - (q.s + 48) >= LONG_CLEAR || q.s - 42 - d.b >= LONG_CLEAR, `a long steep at ${d.s} comes within ${LONG_CLEAR} m of the steep drop at ${q.s}`);
  }
});

test('the list is the same however it is asked for, and steepAhead finds both kinds', () => {
  const whole = key(longs.filter((d) => d.s < 40000));
  for (const step of [520, 3333]) {
    const parts = [];
    for (let a = Math.floor(40000 / step) * step; a >= 0; a -= step) parts.unshift(...trailLongSteeps(a, Math.min(a + step, 40000)));
    assert.equal(key(parts), whole, `in ${step} m pieces`);
  }
  for (const d of longs) {
    assert.equal(steepAhead(d.s - 30), d);
    assert.equal(steepAhead(d.s + d.len / 2), d, 'still on it down the face');
    assert.equal(steepAhead(d.s - 200), null);
    assert.equal(steepAhead(d.end + 10), null);
  }
});

test('none on a mountain, by water, at a bridge, a cabin, a pump track or a landmark, nor on a bend', () => {
  const bridges = trailBridges(0, FAR + 1000);
  for (const d of longs) {
    for (const p of trailPlaces(d.s - 700, d.s + 700)) {
      if (p.type === 'mountain' || p.type === 'sidewinder' || p.type === 'greatlake') assert.ok(d.b < p.s0 - (p.type === 'greatlake' ? 250 : p.half) || d.a > p.s0 + (p.type === 'greatlake' ? 250 : p.half), `long steep at ${d.s} is in the ${p.type} at ${p.s0}`);
      if (p.flat) assert.ok(d.b < p.s0 - p.flat[0] - p.flat[1] || d.a > p.s0 + p.flat[0] + p.flat[1], `long steep at ${d.s} is where the tread is levelled for the ${p.type} at ${p.s0.toFixed(0)}`);
    }
    for (const b of bridges) assert.ok(d.b < b.sA || d.a > b.sB, `long steep at ${d.s} is at a bridge`);
    for (const p of trailPumps(d.s - 600, d.s + 600)) assert.ok(d.b < p.a - 10 || d.a > p.b + 10, `long steep at ${d.s} is in the pump track at ${p.a}`);
    for (let s = d.a; s <= d.b; s += 3) {
      assert.ok(waterAt(trailX(s), s) > 25, `water by the long steep at ${d.s}`);
      assert.ok(cabinDistance(trailX(s), s) > 40, `a cabin by the long steep at ${d.s}`);
    }
    for (const lm of trailLandmarks(d.s - 600, d.s + 600)) assert.ok(lm.s < d.s - 60 || lm.s > d.end + 60, `the ${lm.type} at ${lm.s.toFixed(0)} stands by the long steep at ${d.s}`);
    for (let t = -4; t <= d.len + 4; t += 1) assert.ok(trailCurvature(trailAhead(d.s, t)) < 1 / 18, `the face of the long steep at ${d.s} is on a bend`);
    // the tread has it to itself: nothing on it, no ledges, no berms
    assert.equal(trailObstacles(d.a, d.b).length, 0, `something lies on the tread of the long steep at ${d.s}`);
    assert.equal(trailDrops(d.a, d.b).filter((o) => o.h > 0.05).length, 0, `a ledge in the long steep at ${d.s}`);
    for (let s = d.a + 4; s <= d.b - 12; s += 1) assert.equal(bermStrength(s), 0, `a berm in the long steep at ${d.s}`); // (one beyond an end may ramp up over its last metres)
  }
});

test('the profile: a level run-up, a long face at a steady 33 to 44 %, a transition and a run-out; never a step', () => {
  const grades = [];
  const falls = [];
  for (const d of longs) {
    assert.ok(d.len >= 36 && d.len <= 52, `long steep at ${d.s}: ${d.len.toFixed(1)} m of face`);
    // a level place to stand before the lip (friends stand 2.6 and 6.2 m back)
    const run = Math.abs(trailHeight(trailAhead(d.s, -7)) - trailHeight(trailAhead(d.s, -0.5)));
    assert.ok(run < 0.05, `long steep at ${d.s}: the run-up falls ${run.toFixed(2)} m`);
    const fall = trailHeight(d.s) - trailHeight(d.end);
    assert.ok(fall > 10 && fall < 18.5, `long steep at ${d.s} falls ${fall.toFixed(2)} m`);
    falls.push(fall);
    // the grade per metre of trail over half a metre: steady down most of the face
    let max = 0;
    let held = 0;
    for (let t = 0; t < d.len; t += 0.25) {
      const a = trailAhead(d.s, t);
      const b = trailAhead(d.s, t + 0.5);
      const g = (trailHeight(a) - trailHeight(b)) / 0.5;
      max = Math.max(max, g);
      if (g > d.grade - 0.02) held += 0.25;
    }
    assert.ok(max > 0.32 && max < 0.46, `long steep at ${d.s}: steepest ${max.toFixed(3)}`);
    assert.ok(held > 15, `long steep at ${d.s}: only ${held} m at the full grade`);
    grades.push(max);
    // everything else in the footprint is gentle (with the lie of the land in it): the climbs at LONG_EASY
    const t0 = -8 - d.cin;
    const t1 = d.len + 12 + d.cout;
    for (let t = t0; t < t1 - 1; t += 1) {
      if (t > -1 && t < d.len + 2) continue;
      const g = Math.abs(trailHeight(trailAhead(d.s, t + 1)) - trailHeight(trailAhead(d.s, t)));
      assert.ok(g < 0.25, `long steep at ${d.s}: ${g.toFixed(3)} at ${t} m from the lip`);
    }
    // the cut and fill are held to LONG_CUT and LONG_FILL
    assert.ok(d.up <= 7.05 && d.dig <= 12.05, `long steep at ${d.s}: raised ${d.up.toFixed(2)}, dug ${d.dig.toFixed(2)}`);
    // smooth all the way, on the centre line and down each rut: no step along the trail, sampled every 3 cm
    for (const q of [0, ...d.ruts.map((r) => r.c), -0.95, 0.95]) {
      let prev = at(d, t0 + 1, q).y; // (the footprint: beyond it the ordinary trail has ledges, which are steps by design)
      for (let t = t0 + 1; t < t1 - 1; t += 0.03) {
        const y = at(d, t, q).y;
        assert.ok(Number.isFinite(y), 'NaN in the surface');
        assert.ok(Math.abs(y - prev) < 0.03, `long steep at ${d.s}, ${q.toFixed(2)} m across: a step of ${(y - prev).toFixed(3)} m at ${t.toFixed(2)} m`);
        prev = y;
      }
    }
    // the ground either side follows it down (a gully, not a trench with walls): 6 m out the bank is no steeper than 1 in 1
    for (const t of [d.len * 0.5, d.len + 6]) {
      for (const q of [-1, 1]) {
        const a = at(d, t, q * 3);
        const b = at(d, t, q * 6);
        const ga = groundHeight(a.x, a.z);
        const gb = groundHeight(b.x, b.z);
        assert.ok(Math.abs(gb - ga) < 3.2, `long steep at ${d.s}, ${t.toFixed(0)} m down: the bank rises ${(gb - ga).toFixed(2)} m from 3 to 6 m out`);
      }
    }
  }
  console.log(`  faces ${Math.min(...grades).toFixed(2)} to ${Math.max(...grades).toFixed(2)} (${((Math.atan(Math.min(...grades)) * 180) / Math.PI).toFixed(0)} to ${((Math.atan(Math.max(...grades)) * 180) / Math.PI).toFixed(0)} degrees), falling ${Math.min(...falls).toFixed(1)} to ${Math.max(...falls).toFixed(1)} m`);
});

/** The grooves across the tread `t` m of trail from the lip: [{ c, depth, width }] measured off the riding surface. */
function grooves(d, t) {
  const p = [];
  for (let q = -1.5; q <= 1.5001; q += 0.01) {
    const a = at(d, t, q);
    p.push({ q, r: a.y - groundHeight(a.x, a.z) });
  }
  const out = [];
  for (let i = 1; i < p.length - 1; i++) {
    if (!(p[i].r <= p[i - 1].r && p[i].r < p[i + 1].r)) continue;
    let l = i;
    while (l > 0 && p[l - 1].r >= p[l].r) l--;
    let r = i;
    while (r < p.length - 1 && p[r + 1].r >= p[r].r) r++;
    const depth = Math.min(p[l].r, p[r].r) - p[i].r;
    if (depth < 0.03) continue;
    // width at half depth
    const half = p[i].r + depth / 2;
    let a = i;
    while (a > l && p[a].r < half) a--;
    let b = i;
    while (b < r && p[b].r < half) b++;
    out.push({ c: p[i].q, depth, width: (b - a) * 0.01 * 2 }); // (the full width is about twice the width at half depth for a cosine groove)
  }
  return out;
}

test('ruts: two or three grooves, a third of a metre wide and 10 to 18 cm deep, deepest on the face, fading out at both ends', () => {
  for (const d of longs) {
    for (const f of [0.3, 0.55, 0.8]) {
      const g = grooves(d, d.len * f);
      assert.equal(g.length, d.ruts.length, `long steep at ${d.s}, ${(d.len * f).toFixed(0)} m down: ${g.length} grooves`);
      for (const r of g) {
        assert.ok(r.depth > 0.07 && r.depth < 0.21, `long steep at ${d.s}: a groove ${r.depth.toFixed(3)} m deep`);
        assert.ok(r.width > 0.2 && r.width < 0.45, `long steep at ${d.s}: a groove ${r.width.toFixed(2)} m wide`);
        assert.ok(Math.abs(r.c) < 0.85, 'on the tread');
      }
      for (let i = 1; i < g.length; i++) assert.ok(g[i].c - g[i - 1].c > 0.5 && g[i].c - g[i - 1].c < 1.0, `long steep at ${d.s}: grooves ${(g[i].c - g[i - 1].c).toFixed(2)} m apart`);
    }
    // none on the run-up (where friends stand) or past the end; shallower down the run-out than on the face
    for (const t of [-8, -3, 0, d.len + 20, d.len + 30]) for (let q = -1.5; q <= 1.5; q += 0.05) assert.equal(rutHeight(at(d, t, q).x, at(d, t, q).z), 0, `ruts ${t} m from the lip at ${d.s}`);
    const face = Math.max(...grooves(d, d.len / 2).map((r) => r.depth));
    const late = grooves(d, d.len + 13).map((r) => r.depth);
    assert.ok(late.length === 0 || Math.max(...late) < face * 0.6, `long steep at ${d.s}: as deep down the run-out as on the face`);
  }
});

/** Ride down a long steep: `speed` up to the lip, then `lean` (null: keep holding `speed`). */
function send(d, speed, { lean = null, hop = false, q = null } = {}) {
  const sim = new BoardSim([], trailAhead(d.s, -45));
  sim.obstacles = false;
  const r = { sim, air: 0, impact: 0, vBottom: 0, off: 0, face: 0, inRut: 0, faceFrom: trailAhead(d.s, 14), stopAt: null }; // (a wheel let go at the lip may drift across the shallow tops of the ruts before one takes it)
  let pressed = null;
  sim.onLand = (impact) => {
    if (sim.z < d.s) return;
    r.air = Math.max(r.air, sim.airTime);
    r.impact = Math.max(r.impact, impact);
  };
  for (let t = 0; t < 60 && sim.z < d.end + 40 && !sim.crashed; t += DT) {
    const past = sim.z > d.s;
    if (hop && pressed === null && sim.z > d.s - 0.3 - sim.v * 0.08) pressed = t; // (a tap let go 0.3 m before the lip: the release is the jump)
    // (in a rut: ride the run-up toward it, and then leave the steering alone)
    let steer = autopilotSteer(sim);
    if (q !== null && sim.z < d.end) steer = past ? 0 : steerAt(sim, d, q); // (and at the bottom, the autopilot again: let go in the hollow, the banks of the gully turn a board round)
    sim.step(DT, { thr: past && lean !== null ? lean : cruise(speed)(sim), steer, jump: pressed !== null && t < pressed + 0.08 });
    if (past && !sim.grounded) r.off += DT;
    if (r.vBottom === 0 && sim.z >= d.end) r.vBottom = sim.v;
    if (past && r.stopAt === null && Math.abs(sim.v) < 0.05) {
      r.stopAt = trailLength(d.s, sim.z);
      if (lean !== null && lean < 0) break;
    }
    if (sim.z > r.faceFrom && sim.z < d.end) {
      r.face++;
      if (sim.rut > 0.15) r.inRut++; // (down in a groove, not up on a ridge)
    }
  }
  return r;
}
/** Steering for a line `q` m across the tread, a few metres ahead. */
function steerAt(sim, d, q) {
  const nt = nearestTrail(sim.x, sim.z, {});
  const s = trailAhead(nt.s, 3);
  const dx = trailDX(s);
  const inv = 1 / Math.sqrt(1 + dx * dx);
  const ang = Math.atan2(trailX(s) + inv * q - sim.x, s - dx * inv * q - sim.z) - sim.yaw;
  return Math.max(-1, Math.min(1, -Math.atan2(Math.sin(ang), Math.cos(ang)) * 2.6));
}

test('braked, it is ridden to the bottom at 3 to 6 m/s with the wheel on the ground; let go, it runs away; down a rut too', () => {
  const bottoms = { 3: [], 6: [], 9: [] };
  const stops = [];
  for (const d of longs) {
    for (const speed of [3, 6]) {
      const r = send(d, speed);
      assert.equal(r.sim.crashed, false, `long steep at ${d.s}, ${speed} m/s: ${r.sim.crashCause}`);
      assert.ok(r.off < 0.05, `long steep at ${d.s}, ${speed} m/s: ${r.off.toFixed(2)} s off the ground`);
      assert.ok(Math.abs(r.vBottom - speed) < 0.6, `long steep at ${d.s}: held ${speed} m/s, ${r.vBottom.toFixed(1)} at the bottom`);
    }
    for (const speed of [3, 6, 9]) {
      const r = send(d, speed, { lean: 0 }); // rolled in, then hands off: the slope and the drag decide
      assert.equal(r.sim.crashed, false, `long steep at ${d.s}, coasting from ${speed}: ${r.sim.crashCause}`);
      assert.ok(r.off < 0.05, `long steep at ${d.s}, coasting from ${speed}: in the air`);
      bottoms[speed].push(r.vBottom);
    }
    // full brake from 6 m/s at the lip: it stops on the face (the hold gives out, the brake does not)
    const b = send(d, 6, { lean: -1 });
    assert.equal(b.sim.crashed, false);
    assert.ok(b.stopAt !== null && b.stopAt < d.len, `long steep at ${d.s}: braking from 6 m/s at the lip, stopped ${b.stopAt === null ? 'never' : b.stopAt.toFixed(1) + ' m down'}`);
    stops.push(b.stopAt);
    // down a rut at walking pace with nobody steering: it stays in it to the bottom
    const g = d.ruts[d.ruts.length - 1];
    const r = send(d, 4, { q: g.c });
    assert.equal(r.sim.crashed, false);
    assert.ok(r.face > 40 && r.inRut > 0.85 * r.face, `long steep at ${d.s}: down a groove for ${r.inRut} of ${r.face} steps on the face`);
  }
  const span = (a) => `${Math.min(...a).toFixed(1)} to ${Math.max(...a).toFixed(1)}`;
  // let go at walking pace, it is past 16 mph by the bottom and never under the nosedive speed (no lean, no nosedive)
  for (const v of bottoms[3]) assert.ok(v > 7.2 && v < noseSpeed(-0.4), `coasting from 3 m/s: ${v.toFixed(1)} at the bottom`);
  for (const v of bottoms[9]) assert.ok(v > 7.5, `coasting from 9 m/s: ${v.toFixed(1)} at the bottom`);
  console.log(`  coasting from the lip, at the bottom: from 3 m/s ${span(bottoms[3])}, from 6 ${span(bottoms[6])}, from 9 ${span(bottoms[9])} m/s; full brake from 6 m/s stops ${span(stops)} m down`);
});

test('at speed: a hop off the lip lands on the face, and leaning hard down it runs into pushback, a nosedive or the ruts', () => {
  const bails = {};
  for (const d of longs) {
    for (const speed of [9, 11]) {
      const r = send(d, speed, { lean: 0, hop: true });
      assert.ok(!r.sim.crashed || r.sim.crashCause === 'rut', `long steep at ${d.s}, hop at ${speed}: ${r.sim.crashCause}`);
      assert.ok(r.air > 0.3 && r.impact < 5, `long steep at ${d.s}: ${r.air.toFixed(2)} s of air, landing at ${r.impact.toFixed(1)} m/s`);
    }
    const hard = send(d, 9, { lean: 1 });
    if (hard.sim.crashed) {
      assert.ok(['nosedive', 'rut'].includes(hard.sim.crashCause), hard.sim.crashCause);
      bails[hard.sim.crashCause] = (bails[hard.sim.crashCause] || 0) + 1;
    } else assert.ok(hard.vBottom > V_PUSHBACK, `long steep at ${d.s}: full lean down it, ${hard.vBottom.toFixed(1)} m/s at the bottom`);
  }
  const n = Object.values(bails).reduce((a, b) => a + b, 0);
  assert.ok(n >= longs.length / 2, `leaning hard down the face from 9 m/s, only ${n} of ${longs.length} wiped out`);
  console.log(`  leaning hard down the face from 9 m/s: ${JSON.stringify(bails)} of ${longs.length}`);
});

/** A board in rut `ri` 6 m down the face at `v`, steering `steer` from the start: how far before it is out. */
function rutRide(d, ri, v, steer, yawErr = 0, off = 0) {
  const sim = new BoardSim([], d.s);
  sim.obstacles = false;
  const p = at(d, 6, d.ruts[ri].c);
  // (the groove's floor: the lowest point within a few centimetres of where it was designed)
  let best = p;
  for (let q = d.ruts[ri].c - 0.2; q <= d.ruts[ri].c + 0.2; q += 0.01) {
    const a = at(d, 6, q);
    if (a.y < best.y) best = { ...a, q };
  }
  const c0 = best.q ?? d.ruts[ri].c;
  const s0 = trailAhead(d.s, 6);
  const dx = trailDX(s0);
  const inv = 1 / Math.sqrt(1 + dx * dx);
  sim.x = trailX(s0) + inv * (c0 + off);
  sim.z = s0 - dx * inv * (c0 + off);
  sim.y = sim.fy = sim.groundY = surfaceHeight(sim.x, sim.z);
  sim.yaw = Math.atan(dx) + yawErr;
  sim.v = v;
  sim.fvy = sim.vy = -v * d.grade / Math.sqrt(1 + d.grade * d.grade); // (already going down the face with it, not launched off it)
  sim.measureGrade();
  const nt = {};
  let c = c0; // where the groove is now (it wanders): its floor, looked for near where it was
  let n = 0;
  for (let t = 0; t < 3; t += DT) {
    sim.step(DT, { thr: cruise(v)(sim), steer });
    assert.ok(Number.isFinite(sim.x) && Number.isFinite(sim.y));
    if (sim.crashed) return { crashed: sim.crashCause, out: null };
    nearestTrail(sim.x, sim.z, nt);
    if (n++ % 6 === 0) {
      const ds = trailDX(nt.s);
      const iv = 1 / Math.sqrt(1 + ds * ds);
      let lo = Infinity;
      const c1 = c;
      for (let q = c1 - 0.12; q <= c1 + 0.12; q += 0.02) {
        const y = surfaceHeight(trailX(nt.s) + iv * q, nt.s - ds * iv * q);
        if (y < lo) {
          lo = y;
          c = q;
        }
      }
    }
    // (out: more than a groove's width from it, across the trail)
    if (Math.abs(nt.d - c) > d.ruts[ri].hw + 0.12) return { out: trailLength(s0, nt.s), t };
    if (nt.s > d.end) break;
  }
  return { out: null };
}

test('a rut holds a wheel nobody steers, and a firm steer gets it out (at walking pace safely; at 16 mph it may throw you)', () => {
  let thrown = 0;
  for (const d of longs) {
    d.ruts.forEach((r, ri) => {
      for (const [yawErr, off] of [[0, 0], [0.05, 0.08], [-0.06, -0.05]]) { // (a 7 degree slant toward the outside climbs out of an outer rut over its spoil)
        const k = rutRide(d, ri, 4, 0, yawErr, off);
        assert.equal(k.out, null, `long steep at ${d.s}, rut ${ri}: a free wheel left it after ${k.out && k.out.toFixed(1)} m`);
      }
      for (const steer of [0.5, -0.5]) {
        const k = rutRide(d, ri, 4, steer);
        assert.ok(!k.crashed && k.out !== null && k.out < 5, `long steep at ${d.s}, rut ${ri}: steering ${steer} at 4 m/s took ${k.out} m to get out (${k.crashed})`);
      }
      // faster, it takes a firmer steer (the walls turn a fast wheel less, but the groove still holds it
      // along), and climbing out over a ridge at 7 m/s (16 mph) is a kick that may throw the rider (physics.js "Ruts")
      const fast = rutRide(d, ri, 7, 0.7);
      assert.ok((fast.out !== null && fast.out < 9) || fast.crashed === 'rut', `long steep at ${d.s}, rut ${ri}: at 7 m/s steering 0.7 took ${fast.out} m (${fast.crashed})`);
      if (fast.crashed) thrown++;
    });
  }
  console.log(`  RUT_PULL ${RUT_PULL}, RUT_ALIGN ${RUT_ALIGN}; steering out at 7 m/s threw the rider ${thrown} times`);
});

test('followers roll it at V_ROLL all the way down; traffic too; wildlife keeps out of it', () => {
  for (const d of longs) {
    assert.ok(Math.abs(steepSpeed(d.s) - V_ROLL) < 1e-9);
    for (const t of [2, d.len / 2, d.len - 1]) assert.ok(Math.abs(steepSpeed(trailAhead(d.s, t)) - V_ROLL) < 1e-9, `${t} m down`);
    assert.equal(steepSpeed(d.end + 5), Infinity);
    assert.ok(trailSpeed(d.s - 5) <= steepSpeed(d.s - 5));
    for (const t of [0, d.len / 2]) for (const dir of [1, -1]) assert.equal(steepLimit(trailAhead(d.s, t), dir, 2), 3.2, `traffic ${dir > 0 ? "down" : "up"} the long steep at ${d.s}`);
    for (const t of [-6, 3, d.len / 2, d.len + 10, d.len + 30]) {
      const p = at(d, t, 4);
      assert.ok(blocked(p.x, p.z), `an animal could stand ${t} m from the lip of the long steep at ${d.s}`);
      assert.ok(inLongSteep(p.s, 4));
    }
  }
});

test('the LONG STEEP sign stands 50 m of trail before the lip, beside the tread, and is solid', () => {
  const signs = trailLongSigns(0, FAR);
  assert.equal(signs.length, longs.length);
  for (const g of signs) {
    assert.equal(g.kind, 'longsteep');
    const lead = trailLength(g.s, g.drop.s);
    assert.ok(lead > LONG_SIGN_LEAD - 7 && lead < LONG_SIGN_LEAD + 7, `sign ${lead.toFixed(1)} m before the lip at ${g.drop.s}`);
    const nt = nearestTrail(g.x, g.z, {});
    assert.ok(Math.abs(Math.abs(nt.d) - SIGN_OFFSET) < 0.2);
    assert.ok(signDistance(g.x, g.z) < 0.01);
    assert.ok(signCollide(g.x, g.z, 0.2, { nx: 0, nz: 0, depth: 0 }), 'the post is solid');
  }
});

// --- friends and everybody else ---------------------------------------------------------------

/** A player and two buddies coming up to long steep `d`; `plan(toLip)` is the player's target speed. */
function scene(d, plan, seconds) {
  const player = new BoardSim([], trailAhead(d.s, -110));
  player.obstacles = false;
  const buddies = [new Buddy(0), new Buddy(1)];
  for (const b of buddies) {
    b.place(player);
    b.mates = buddies.filter((o) => o !== b);
    b.nextFall = Infinity;
    b.yieldIn = Infinity;
  }
  const log = { player, buddies, stood: [null, null], went: [null, null], passed: null };
  const nt = {};
  for (let t = 0; t < seconds; t += DT) {
    const toLip = player.z < d.s ? trailLength(player.z, d.s) : 0;
    player.step(DT, { thr: cruise(plan(toLip, t))(player), steer: autopilotSteer(player) });
    if (log.passed === null && player.z > d.s) log.passed = t;
    buddies.forEach((b, i) => {
      b.step(DT, player);
      const ph = b.ponder ? b.ponder.phase : '';
      if (ph === 'wait' && !log.stood[i]) {
        nearestTrail(b.sim.x, b.sim.z, nt);
        log.stood[i] = { t, toLip: trailLength(nt.s, d.s), side: nt.d };
      }
      if (ph === 'go' && !log.went[i]) log.went[i] = { t, why: b.ponder.why };
    });
  }
  return log;
}

test('friends stop at the lip to think about it, then roll it at walking pace, and nobody wipes out', () => {
  for (const d of longs.slice(0, 3)) {
    const g = scene(d, (toLip) => (toLip < 16 ? 0 : 6), 75);
    const [a, b] = g.stood;
    assert.ok(a && b, `long steep at ${d.s}: ${g.stood.filter(Boolean).length} friends stopped`);
    for (const s of g.stood) assert.ok(s.toLip > 1.8 && s.toLip < 7.5 && Math.abs(s.side) > 0.6 && Math.abs(s.side) < 1.1, `long steep at ${d.s}: stood ${s.toLip.toFixed(1)} m short, ${s.side.toFixed(2)} across`);
    assert.ok(g.went.every((w) => w && w.why === 'alone'), `long steep at ${d.s}: they did not go`);
    for (const bd of g.buddies) {
      assert.equal(bd.sim.crashed, false, bd.sim.crashCause);
      assert.ok(bd.sim.z > d.end, `long steep at ${d.s}: a friend is still at the top`);
    }
  }
  // ... and with a player who rolls straight in, they follow
  for (const d of longs.slice(0, 4)) {
    const g = scene(d, () => 5, 50);
    assert.equal(g.player.crashed, false);
    for (const bd of g.buddies) {
      assert.equal(bd.sim.crashed, false, `long steep at ${d.s}: a friend wiped out (${bd.sim.crashCause})`);
      assert.equal(bd.ponder, null, `long steep at ${d.s}: a friend is still thinking about it`);
      assert.ok(Math.abs(bd.gap) < 70, `long steep at ${d.s}: a friend is ${bd.gap.toFixed(0)} m from the player`); // (they ride the ruts at V_RUT down the run-out; the player held 5 m/s)
      assert.ok(bd.sim.z > d.end, `long steep at ${d.s}: a friend is still on the face`);
    }
  }
});

test('the autopilot, two friends and the trail traffic ride down it together: no wipe-outs, no NaN, traffic slow on the face', () => {
  let onFace = 0;
  for (const d of longs.slice(0, 2)) {
    const w = world({ start: trailAhead(d.s, -160), seed: 11, every: [8, 20], startAt: 0 }); // (traffic every 8 to 20 m of s: plenty come by)
    let fast = 0;
    let on = 0;
    let nan = false;
    w.run(70, 6, () => {
      for (const a of w.traffic.agents) {
        if (![a.x, a.y, a.z, a.v].every(Number.isFinite)) nan = true;
        if (a.s > d.s + 1 && a.s < d.end - 1) {
          on++;
          if (a.v > 3.6) fast++;
        }
      }
    });
    assert.equal(nan, false);
    assert.equal(fast, 0, `long steep at ${d.s}: traffic went down the face fast`);
    onFace += on;
    assert.equal(w.player.crashed, false, `long steep at ${d.s}: the player wiped out (${w.player.crashCause})`);
    assert.ok(w.player.z > d.end + 20, `long steep at ${d.s}: the player got to ${w.player.z.toFixed(0)}`);
    for (const b of w.buddies) assert.equal(b.sim.crashed, false, `long steep at ${d.s}: a friend wiped out (${b.sim.crashCause})`);
  }
  assert.ok(onFace > 0, 'nobody of the trail traffic came by a face (the test proved nothing)');
  console.log(`  trail traffic on a face: ${onFace} frames, none of them faster than 3.6 m/s`);
});
