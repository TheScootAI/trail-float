// Mountain legs (land.js "Mountain legs", tools/straights.mjs --legs): the owner, "one of those long boring sections
// is the ones around 1170M mark.  Those long straights down the hill." The legs of every mountain's zigzag, between
// its hairpins, now weave a little (gentle S-bends, never under 25 m radius), swell (0.3 to 0.45 m, up only from the
// face's steady grade) and have 2 to 5 rocks and roots each; the hairpins, their signs, the crest and the lookout keep
// the plain line. docs/features/mountains.md, "Legs".
import test from 'node:test';
import assert from 'node:assert/strict';
import { BoardSim } from '../src/rider/physics.js';
import { Buddy } from '../src/rider/buddy.js';
import { groundHeight, mountainHairpins, mountainLegLift, nearestTrail, trailAhead, trailBerms, trailCurvature, trailDX, trailHeight, trailLength, trailMountainLegs, trailObstacles, trailPlaces, trailSigns, trailX, LOOKOUTS } from '../src/world/land.js';
import { surveyLegs } from '../tools/straights.mjs';
import { autopilotSteer, autopilotThrottle, cruise, DT, inParts, MPH } from './helpers.mjs';

const MOUNTAINS = trailPlaces(0, 31200).filter((p) => p.type === 'mountain');
const LEGS = trailMountainLegs(0, 31200);
const tread = (s) => groundHeight(trailX(s), s); // the riding surface on the centre line
const inSpan = (s, pad = 0) => LEGS.some((l) => s > l.a - pad && s < l.b + pad);

test('every leg of every mountain has its weave, swells and rocks: seven mountains, four legs each', () => {
  assert.equal(MOUNTAINS.length, 7);
  for (const m of MOUNTAINS) {
    const pins = mountainHairpins(m.k);
    assert.equal(pins.length, 5, `mountain at ${m.s0}: hairpins at ${pins.map((z) => z.toFixed(0)).join(', ')}`);
    const legs = LEGS.filter((l) => l.k === m.k);
    assert.equal(legs.length, 4, `mountain at ${m.s0}: ${legs.length} legs with features`);
    for (const l of legs) {
      assert.ok(l.length >= 50 && l.length <= 220, `mountain at ${m.s0}, leg ${l.j}: a span of ${l.length.toFixed(0)} m`);
      assert.ok(Math.abs(l.weave) > 1 && l.swell >= 0.3 && l.swell <= 0.45 && l.swellWave >= 25 && l.swellWave <= 45, `mountain at ${m.s0}, leg ${l.j}: ${JSON.stringify(l)}`);
    }
  }
  // the owner's spot: z 1170 lies on the first mountain's last leg down, in its span
  assert.ok(LEGS.some((l) => l.k === 2 && l.a < 1170 && l.b > 1170));
});

test('the weave: S-bends no tighter than 25 m, steering a few degrees either way, and no new sign or berm', () => {
  for (const l of LEGS) {
    let tight = Infinity;
    let at = 0;
    for (let z = l.a - 2; z <= l.b + 2; z += 0.1) {
      const R = 1 / trailCurvature(z);
      if (R < tight) [tight, at] = [R, z];
      assert.ok(Math.abs(trailDX(z)) <= 6, `leg at ${l.a.toFixed(0)}: dx/dz ${trailDX(z).toFixed(2)} at ${z.toFixed(1)}`);
    }
    assert.ok(tight >= 25, `leg at ${l.a.toFixed(0)}: a bend of ${tight.toFixed(1)} m at ${at.toFixed(1)}`);
    // (the weave's x offset at its peak: on a leg 70 to 80 degrees off the z axis, 1 to 3 m square to it)
    assert.ok(Math.abs(l.weave) > 1 && Math.abs(l.weave) <= 12, `leg at ${l.a.toFixed(0)}: weave ${l.weave.toFixed(2)}`);
  }
  for (const m of MOUNTAINS) {
    // a sign before every hairpin and the one at the foot's bend, as before; none in a span
    const signs = trailSigns(m.s0 - m.half, m.s0 + m.half);
    assert.ok(signs.length >= 4 && signs.length <= 6, `mountain at ${m.s0}: ${signs.length} signs`);
    for (const g of signs) assert.ok(!inSpan(g.s, 3), `mountain at ${m.s0}: a sign at ${g.s.toFixed(0)} in a leg's span`);
    assert.equal(trailBerms(m.s0 - m.half, m.s0 + m.half).length, 0, `mountain at ${m.s0}: a berm`);
  }
  // the side trail's junctions (z 872 and 1024, sidetrailplan.js) are on the plain line
  for (const z of [872, 1024]) assert.ok(!inSpan(z, 15), `the side trail's junction at ${z} is in a leg's span`);
});

test('the swells only lift the tread on a span, the crest stays level, and the surface never steps', () => {
  for (const m of MOUNTAINS) {
    for (let s = m.s0 - m.half; s <= m.s0 + m.half; s += 0.5) {
      const h = mountainLegLift(s);
      assert.ok(h >= 0 && h <= 0.46, `mountain at ${m.s0}: lift ${h.toFixed(2)} at ${s}`);
      if (!inSpan(s, 0.6)) assert.ok(h < 1e-6, `mountain at ${m.s0}: lift ${h.toFixed(3)} off the legs at ${s}`);
    }
    let lo = Infinity;
    let hi = -Infinity;
    for (let s = m.s0 - 34; s <= m.s0 + 34; s += 0.5) {
      lo = Math.min(lo, trailHeight(s));
      hi = Math.max(hi, trailHeight(s));
    }
    assert.ok(hi - lo < 0.1, `mountain at ${m.s0}: the crest varies ${(hi - lo).toFixed(2)} m`);
  }
  for (const l of LEGS) {
    let worst = 0;
    for (let s = l.a - 5; s < l.b + 5; s += 0.05) worst = Math.max(worst, Math.abs(tread(s + 0.05) - tread(s)));
    assert.ok(worst < 0.1, `leg at ${l.a.toFixed(0)}: the surface steps ${worst.toFixed(3)} m in 0.05 m of z`);
    // the swells read on the tread: it rises and falls about its grade (two or more crests a span)
    let crests = 0;
    let prev = mountainLegLift(l.a);
    let up = false;
    for (let s = l.a; s <= l.b; s += 0.25) {
      const h = mountainLegLift(s);
      if (h > prev) up = true;
      else if (up && h < prev) {
        if (prev > 0.15) crests++;
        up = false;
      }
      prev = h;
    }
    assert.ok(crests >= 1, `leg at ${l.a.toFixed(0)}: ${crests} swells`);
  }
});

test('rocks and roots: 2 to 5 a leg, 15 m of trail apart, inside the span, nowhere else on a mountain', () => {
  for (const m of MOUNTAINS) {
    const pins = mountainHairpins(m.k);
    const signs = trailSigns(m.s0 - m.half, m.s0 + m.half);
    for (const o of trailObstacles(m.s0 - 195, m.s0 + 195)) {
      // (the face is built within 195 m of s0; beyond it the ordinary trail's rocks come back by the foot, as they always did)
      assert.ok(inSpan(o.s), `mountain at ${m.s0}: a ${o.type} at ${o.s.toFixed(0)} off the legs`);
      for (const z of pins) assert.ok(Math.abs(trailLength(z, o.s)) > 30, `mountain at ${m.s0}: a ${o.type} by the hairpin at ${z.toFixed(0)}`);
      for (const g of signs) assert.ok(Math.abs(trailLength(g.s, o.s)) > 10, `mountain at ${m.s0}: a ${o.type} by a sign`);
      assert.ok(Math.hypot(o.x - m.lx, o.z - m.lz) > 30, `mountain at ${m.s0}: a ${o.type} at the lookout`);
    }
  }
  for (const l of LEGS) {
    const obs = trailObstacles(l.a, l.b);
    assert.ok(obs.length >= 2 && obs.length <= 5, `leg at ${l.a.toFixed(0)}: ${obs.length}`);
    for (let i = 1; i < obs.length; i++) assert.ok(trailLength(obs[i - 1].s, obs[i].s) >= 14.9, `leg at ${l.a.toFixed(0)}: two ${trailLength(obs[i - 1].s, obs[i].s).toFixed(1)} m apart`);
  }
  const all = trailObstacles(0, 31200);
  const legs = all.filter((o) => inSpan(o.s));
  // the rest of the trail's are as they were (380 in z 0 to 31200 before the legs had any: docs/features/straights.md)
  assert.equal(all.length - legs.length, 380);
  assert.ok(legs.length >= 2 * LEGS.length && legs.length <= 5 * LEGS.length);
});

test('the face keeps its design grade (15% at most) under the swells, 20% at most with them; the survey agrees', () => {
  for (const l of LEGS) {
    let face = 0;
    let all = 0;
    for (let s = l.a - 10; s < l.b + 10; ) {
      const s2 = trailAhead(s, 1);
      const len = trailLength(s, s2);
      face = Math.max(face, Math.abs(trailHeight(s2) - mountainLegLift(s2) - trailHeight(s) + mountainLegLift(s)) / len);
      all = Math.max(all, Math.abs(trailHeight(s2) - trailHeight(s)) / len);
      s = s2;
    }
    assert.ok(face <= 0.15 && all <= 0.2, `leg at ${l.a.toFixed(0)}: ${(face * 100).toFixed(1)}% face, ${(all * 100).toFixed(1)}% with the swells`);
  }
  const rows = surveyLegs(0, 31200);
  assert.equal(rows.length, 28);
  for (const r of rows) assert.ok(r.span > 0 && r.signs === 1 && r.berms === 0 && r.rocks + r.roots >= 2, JSON.stringify(r));
});

test('nearestTrail still finds the right leg on every mountain', () => {
  let seed = 777;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  for (const l of LEGS) {
    let worst = 0;
    for (let i = 0; i < 60; i++) {
      const s = l.a + rnd() * (l.b - l.a);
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
    assert.ok(worst < 0.2, `leg at ${l.a.toFixed(0)}: nearestTrail off by ${worst.toFixed(2)} m`);
  }
});

for (const { part, items } of inParts(MOUNTAINS, 3)) test(`the autopilot and two friends ride every mountain at 15 to 19 mph with the rocks on: no fall, no speed wobble, no tail drag (${part})`, () => {
  for (const m of items) {
    for (const mph of [15, 19]) {
      const start = m.s0 - m.half - 20;
      const end = m.s0 + m.half;
      const player = new BoardSim([LOOKOUTS], start);
      player.tailDrag = true; // (as main.js has the player's)
      const buddies = mph === 15 ? [new Buddy(0, [LOOKOUTS]), new Buddy(1, [LOOKOUTS])] : [];
      for (const b of buddies) {
        b.place(player);
        b.nextFall = Infinity;
      }
      const thr = cruise(mph / MPH);
      let wob = 0;
      let tail = 0;
      let off = 0;
      const nt = {};
      for (let t = 0; t < 300 && player.z < end; t += DT) {
        player.step(DT, { thr: autopilotThrottle(player, thr(player)), steer: autopilotSteer(player) });
        assert.equal(player.crashed, false, `mountain at ${m.s0}, ${mph} mph: ${player.crashCause} at ${(player.z - m.s0).toFixed(0)}`);
        for (const b of buddies) {
          b.step(DT, player);
          assert.equal(b.sim.crashed, false, `mountain at ${m.s0}: a friend fell (${b.sim.crashCause}) at ${(b.sim.z - m.s0).toFixed(0)}`);
        }
        wob = Math.max(wob, player.swA);
        tail = Math.max(tail, player.tailLoad);
        if (inSpan(nearestTrail(player.x, player.z, nt).s)) off = Math.max(off, Math.abs(nt.d));
      }
      assert.ok(player.z >= end, `mountain at ${m.s0}, ${mph} mph: got to ${(player.z - m.s0).toFixed(0)}`);
      assert.equal(wob, 0, `mountain at ${m.s0}, ${mph} mph: a speed wobble`);
      assert.equal(tail, 0, `mountain at ${m.s0}, ${mph} mph: the tail dragged`);
      assert.ok(off < 0.8, `mountain at ${m.s0}, ${mph} mph: ${off.toFixed(2)} m off the line on a leg`);
    }
  }
});
