// Places to arrive at: meadows, mountains, streams, lakes, cabins and rivers (mountains have
// their own file, tests/mountain.test.mjs).
// The owner asked for "more things to explore ... just an adventure".
import test from 'node:test';
import assert from 'node:assert/strict';
import { BoardSim } from '../src/rider/physics.js';
import { cabinDistance, groundHeight, nearestTrail, placeAt, surfaceHeight, trailCabins, trailBridges, trailDX, trailHeight, trailHeading, trailPlaces, trailX, treeDensity, waterAt, BRIDGE_HALF_WIDTH, PLACE_PERIOD } from '../src/world/land.js';
import { cruise, ride, DT } from './helpers.mjs';

const PLACES = trailPlaces(0, 12000);
const lakes = PLACES.filter((p) => p.type === 'lake');
const meadows = PLACES.filter((p) => p.type === 'meadow');

test('there is somewhere to arrive at every few hundred metres, and the start is plain forest', () => {
  assert.equal(placeAt(0), null);
  assert.ok(PLACES[0].s0 > 300 && PLACES[0].s0 < 700, `first place at ${PLACES[0].s0.toFixed(0)} m`);
  for (let i = 1; i < PLACES.length; i++) {
    const gap = PLACES[i].s0 - PLACES[i - 1].s0;
    // (a Sidewinder is two slots long, its middle on the boundary between them)
    const wide = PLACES[i].type === 'sidewinder' || PLACES[i - 1].type === 'sidewinder' ? PLACE_PERIOD / 2 : 0;
    assert.ok(gap > PLACE_PERIOD + wide - 70 && gap < PLACE_PERIOD + wide + 70, `gap ${gap.toFixed(0)} m`);
  }
  // the rotation comes round every six places: each kind turns up three or four times in 12 km
  for (const type of ['mountain', 'stream', 'lake', 'cabin', 'river']) {
    const n = PLACES.filter((p) => p.type === type).length;
    assert.ok(n >= 3, `${n} ${type}s in 12 km`);
  }
  // ... but every second meadow (slots 7, 19, ...) is a great lake instead: tests/greatlake.test.mjs
  assert.equal(PLACES.filter((p) => p.type === 'greatlake').length, 2);
  assert.deepEqual(PLACES.filter((p) => p.type === 'greatlake').map((p) => p.k), [7, 19]);
  assert.ok(lakes.length >= 4 && meadows.length >= 2);
});

test('a meadow is open ground either side of the trail', () => {
  for (const m of meadows) {
    let open = 0;
    let n = 0;
    for (let s = m.s0 - m.half * 0.8; s <= m.s0 + m.half * 0.8; s += 10) {
      for (const d of [-40, -15, 15, 40]) {
        if (treeDensity(trailX(s) + d, s) < 0.05) open++;
        n++;
      }
    }
    assert.ok(open / n > 0.95, `meadow at ${m.s0.toFixed(0)}: ${Math.round((100 * open) / n)}% open`);
  }
});

test('a lake lies beside the trail: level tread, water a few metres off, never across it', () => {
  for (const l of lakes) {
    let nearest = Infinity;
    let lo = Infinity;
    let hi = -Infinity;
    for (let s = l.s0 - l.half; s <= l.s0 + l.half; s += 1) {
      nearest = Math.min(nearest, waterAt(trailX(s), s));
      lo = Math.min(lo, trailHeight(s));
      hi = Math.max(hi, trailHeight(s));
    }
    assert.ok(nearest > 5 && nearest < 7, `the tread stays ${nearest.toFixed(1)} m from the water`);
    assert.ok(hi - lo < 0.15, `the tread varies ${(hi - lo).toFixed(2)} m along the shore`);
    assert.ok(lo - l.water > 0.6 && lo - l.water < 1.1, `tread ${(lo - l.water).toFixed(2)} m above the water`);
    // out in the middle the bed is under water; on the far bank the ground is above it
    const h = trailHeading(l.s0);
    const at = (d) => [trailX(l.s0) + Math.cos(h) * d * l.side, l.s0 - Math.sin(h) * d * l.side];
    const mid = at(l.gap + 12);
    assert.ok(waterAt(...mid) < -3 && groundHeight(...mid) < l.water - 1, 'deep water in the middle');
    // the ground never steps where the lake's influence ends, and the water is never perched above its surroundings
    for (let d = -60; d <= 110; d += 2) {
      const [x, z] = at(d);
      const sd = waterAt(x, z);
      if (sd > 0 && sd < 6) assert.ok(groundHeight(x, z) > l.water - 0.4, `ground ${(groundHeight(x, z) - l.water).toFixed(2)} m against the water at ${sd.toFixed(1)} m from the shore`);
      assert.ok(Math.abs(groundHeight(x, z) - groundHeight(x + 0.5, z)) < 1.2);
    }
  }
});

test('riding into a lake is a wipe-out; riding along its shore is not', () => {
  const l = lakes[0];
  const along = ride({ start: l.s0 - l.half - 30, seconds: 40, throttle: cruise(7) });
  assert.equal(along.crashedAt, null, along.sim.crashCause);
  assert.ok(along.sim.z > l.s0 + l.half, 'rode the whole shore');

  const sim = new BoardSim([], l.s0);
  let cause = '';
  sim.onCrash = (c) => (cause = c);
  // turn toward the water and go
  for (let t = 0; t < 12 && !sim.crashed; t += DT) sim.step(DT, { thr: 0.6, steer: l.side > 0 ? -1 : 1 });
  // steer > 0 turns right, which is -x; the lake is on side `side` (+1 = +x)
  assert.equal(cause, 'water');
  assert.ok(waterAt(sim.x, sim.z) < 0, 'and the board is in the water');
});

const BRIDGES = trailBridges(0, 12000);

test('rivers cross the trail under a bridge that is flush with the tread (a stream is forded: tests/slowareas.test.mjs)', () => {
  const kinds = PLACES.filter((p) => p.type === 'river');
  assert.equal(BRIDGES.length, kinds.length, 'every river crossing has a bridge');
  for (const br of BRIDGES) {
    const p = br.place;
    const len = br.sB - br.sA;
    assert.ok(p.type === 'river' ? len > 10 && len < 26 : len > 2.5 && len < 8, `${p.type} bridge of ${len.toFixed(1)} m`);
    let wet = 0;
    for (let s = br.sA - 4; s <= br.sB + 4; s += 0.1) {
      const dx = trailDX(s);
      const inv = 1 / Math.sqrt(1 + dx * dx);
      for (const d of [-1.1, -0.5, 0, 0.5, 1.1]) {
        const x = trailX(s) + inv * d;
        const z = s - dx * inv * d;
        const y = surfaceHeight(x, z);
        // the riding surface never drops away under the deck, and never steps along the trail
        assert.ok(y > trailHeight(s) - 0.2, `surface ${(y - trailHeight(s)).toFixed(2)} m against the tread at ${(s - p.s0).toFixed(1)}, d=${d}`);
        const x2 = trailX(s + 0.1) + inv * d;
        assert.ok(Math.abs(surfaceHeight(x2, s + 0.1 - dx * inv * d) - y) < 0.06, 'a step along the deck');
        if (waterAt(x, z) < 0) wet++;
      }
    }
    assert.ok(wet > 20, 'there is water under it');
    assert.ok(trailHeight(p.s0) - p.water > 0.6, 'and the deck is clear of it');
  }
});

test('every bridge can be ridden at any speed; riding off its side ends in the water', () => {
  for (const br of BRIDGES.slice(0, 6)) {
    for (const speed of [4, 7, 10.5]) {
      // (at 10.5 m/s a glancing rock on the way in would start a speed wobble with the throttle held: physics.js "Consequence")
      const r = ride({ start: br.sA - 60, seconds: 26, throttle: cruise(speed), wobbleFalls: false });
      assert.equal(r.crashedAt, null, `${br.place.type} at ${speed} m/s: ${r.sim.crashCause}`);
      const air = r.jumps.filter((j) => j.z > br.sA - 3 && j.z < br.sB + 8);
      assert.equal(air.length, 0, `${br.place.type} at ${speed} m/s left the ground on the bridge`);
    }
  }
  for (const river of BRIDGES.filter((b) => b.place.type === 'river')) {
    // Circle on the spot: off one side, back against the side of the deck, and eventually in.
    // The deck's edge is a step in the surface; the board once took it for a ramp and was
    // thrown 150 m into the air. What counts is how far the board rises above where it left the
    // ground: rolling off the side of the deck it falls the deck's height into the river, which
    // is no throw (measured as height above the water, that fall read as 0.9 m of air).
    const sim = new BoardSim([], river.sA + 2);
    let highest = 0;
    let left = sim.y;
    for (let t = 0; t < 30 && !sim.crashed; t += DT) {
      sim.step(DT, { thr: 0.5, steer: 1 });
      if (sim.grounded) left = sim.y;
      else highest = Math.max(highest, sim.y - left);
    }
    assert.equal(sim.crashCause, 'water');
    assert.ok(highest < 0.5, `thrown ${highest.toFixed(1)} m into the air by the edge of the deck`);
  }
  // Ride square at the side of every deck from the bank: a wall or a kerb, never a ramp. (The
  // circle above happens not to meet a deck side on today's rivers; this does, at every bridge,
  // and throws the board 80 to 370 m up without the step rule in BoardSim._advance.)
  for (const br of BRIDGES) {
    for (const u of [0.15, 0.5, 0.85]) {
      for (const side of [-1, 1]) {
        const s = br.sA + (br.sB - br.sA) * u;
        const dx = trailDX(s);
        const inv = 1 / Math.sqrt(1 + dx * dx);
        const off = side * (BRIDGE_HALF_WIDTH + 1.2);
        const sim = new BoardSim([], s);
        sim.x = trailX(s) + inv * off;
        sim.z = s - dx * inv * off;
        sim.y = sim.fy = sim.groundY = surfaceHeight(sim.x, sim.z);
        sim.yaw = Math.atan2(trailX(s) - sim.x, s - sim.z);
        sim.v = 5;
        let highest = 0;
        let left = sim.y;
        for (let t = 0; t < 3 && !sim.crashed; t += DT) {
          sim.step(DT, { thr: 0.3, steer: 0 });
          if (sim.grounded) left = sim.y;
          else highest = Math.max(highest, sim.y - left);
        }
        assert.ok(highest < 0.5, `${br.place.type} at ${br.sA.toFixed(0)}: thrown ${highest.toFixed(1)} m up riding at the side of the deck`);
      }
    }
  }
});

test('a cabin stands in a clearing beside the trail, on level ground, facing it', () => {
  const cabins = trailCabins(0, 12000);
  assert.ok(cabins.length >= 3);
  for (const c of cabins) {
    const off = Math.abs(nearestTrail(c.cx, c.cz, {}).d);
    assert.ok(off > 10 && off < 17, `cabin ${off.toFixed(1)} m from the trail`);
    // the pad is level under the whole footprint, at the height of the tread
    for (const [dx, dz] of [[0, 0], [3, 2], [-3, 2], [3, -2], [-3, -2]]) {
      assert.ok(Math.abs(groundHeight(c.cx + dx, c.cz + dz) - c.level) < 0.05, 'pad not level');
    }
    assert.ok(Math.abs(trailHeight(c.s0) - c.level) < 0.05, 'pad level with the tread');
    // its front looks at the trail: a point out of the door is nearer the trail than the cabin is
    const fx = c.cx + Math.sin(c.yaw) * 6;
    const fz = c.cz + Math.cos(c.yaw) * 6;
    assert.ok(Math.abs(nearestTrail(fx, fz, {}).d) < off - 4, 'the door faces away from the trail');
    // nothing grows through it and the clearing is open
    assert.equal(treeDensity(c.cx, c.cz), 0);
    assert.ok(cabinDistance(c.cx + 2, c.cz + 1) < 3);
  }
});
