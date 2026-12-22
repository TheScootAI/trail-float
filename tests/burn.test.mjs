// Burnt forest (src/world/burnplan.js). The owner: "Dis you ever do a burnt forrest section?" then "Ok,
// if you just use the trees we have with no texture or leaves they look burnt.  Try that first.  Try 400m"
//
// Everything here is checked on EVERY burn of the first 31 km (both courses), not the first.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import {
  PLACE_PERIOD, trailLength, trailX, trailDX, trailPlaces, trailLongBridges, trailLandmarks, trailSteepDrops, trailLongSteeps, trailRutSections, trailGrandHills, trailPumps,
} from '../src/world/land.js';
import { trailBrush } from '../src/world/brushplan.js';
import { trailBoulders, trailSplits, trailFords } from '../src/world/slowplan.js';
import { trailBermJumps } from '../src/world/bermjumps.js';
import { trailSkills } from '../src/world/skillplan.js';
import { trailBurns, burnAt, burnStrength, burnZone, hopeFlowers, HOPE_OFF, BURN_LEN, BURN_RAMP, BURN_WIDE, BURN_EDGE, BURN_SPAN, BURN_START } from '../src/world/burnplan.js';
import { nearestTrail, dirtDistance, TRAIL_HALF_WIDTH } from '../src/world/land.js';

const FAR = 31200;
const all = trailBurns(0, FAR);
const name = (z) => `the burn at s ${z.a.toFixed(0)}`;
const overlaps = (z, a, b) => z.b0 > a && z.a0 < b;

test('a group is BURN_SPAN = 12 place slots (no top-level value may come from land.js: the imports are a cycle)', () => {
  assert.equal(BURN_SPAN, 12 * PLACE_PERIOD);
});

test('every burn is 400 m of trail whole, fades in and out over BURN_RAMP, inside its own group; the first within 6 km', () => {
  assert.ok(all.length >= 4, `${all.length} burns in 31 km`);
  assert.ok(all[0].a < 6000 && all[0].a0 >= BURN_START, `the first is at s ${all[0].a.toFixed(0)}`);
  for (const z of all) {
    assert.ok(Math.abs(trailLength(z.a, z.b) - BURN_LEN) < 2, `${name(z)}: ${trailLength(z.a, z.b).toFixed(1)} m whole`);
    assert.ok(Math.abs(trailLength(z.a0, z.a) - BURN_RAMP) < 2 && Math.abs(trailLength(z.b, z.b0) - BURN_RAMP) < 2, `${name(z)}: ramps`);
    assert.ok(z.a0 >= z.g * BURN_SPAN + 30 && z.b0 <= (z.g + 1) * BURN_SPAN - 30, `${name(z)}: inside its group`);
  }
  for (let i = 1; i < all.length; i++) assert.ok(all[i].a0 > all[i - 1].b0 + 1000, 'apart');
});

test('never on open land or where the trees are cleared for something else (checked against the lists themselves)', () => {
  for (const z of all) {
    for (const p of trailPlaces(z.a0 - 1000, z.b0 + 1000)) {
      const r = p.type === 'mountain' ? 250 : p.type === 'greatlake' ? 250 : p.type === 'sidewinder' ? p.half : p.type === 'meadow' ? p.half : p.type === 'cabin' ? 30 : -1;
      if (r >= 0) assert.ok(!overlaps(z, p.s0 - r, p.s0 + r), `${name(z)}: on a ${p.type} at ${p.s0.toFixed(0)}`);
    }
    for (const b of trailLongBridges(z.a0 - 1000, z.b0 + 1000)) assert.ok(!overlaps(z, b.a - 30, b.b + 30), `${name(z)}: a long bridge`);
    for (const b of trailBrush(z.a0 - 2000, z.b0 + 1000)) assert.ok(!overlaps(z, b.a0, b.b0), `${name(z)}: a brush run`);
    for (const h of trailGrandHills(0, FAR)) assert.ok(!overlaps(z, h.a, h.b), `${name(z)}: a grand hill`);
    for (const p of trailPumps(z.a0 - 1000, z.b0 + 1000)) assert.ok(!overlaps(z, p.a, p.b), `${name(z)}: a pump track`);
    // the landmarks that clear the forest: a power line's cut, the turbines' hillside, a barn's meadow, a TV tower's mountain
    for (const m of trailLandmarks(z.a0 - 1000, z.b0 + 1000)) {
      if (['powerline', 'turbines', 'barn', 'tvtower'].includes(m.type)) assert.ok(!overlaps(z, m.s - 60, m.s + 60), `${name(z)}: a ${m.type} at ${m.s.toFixed(0)}`);
    }
  }
});

test("the tread's own features: the first burn holds none; the others as few as their group has room for (soft)", () => {
  const inside = (z) => {
    const got = [];
    const add = (kind, a, b) => overlaps(z, a, b) && got.push(kind);
    for (const d of trailSteepDrops(z.a0 - 500, z.b0 + 500)) add('steep', d.s - 20, d.s + 20);
    for (const d of trailLongSteeps(z.a0 - 500, z.b0 + 500)) add('long', d.a, d.b);
    for (const d of trailRutSections(z.a0 - 500, z.b0 + 500)) add('ruts', d.a, d.b);
    for (const d of trailBermJumps(z.a0 - 500, z.b0 + 500)) add('bermjump', d.lo, d.hi);
    for (const d of trailSplits(z.a0 - 500, z.b0 + 500)) add('split', d.a, d.b);
    for (const d of trailBoulders(z.a0 - 500, z.b0 + 500)) add('boulders', d.a, d.b);
    for (const d of trailFords(z.a0 - 500, z.b0 + 500)) add('ford', d.s0 - d.half, d.s0 + d.half);
    for (const d of trailSkills(z.a0 - 500, z.b0 + 500)) add('skill', d.s - 6, d.s + 6);
    return got;
  };
  assert.deepEqual(inside(all[0]), [], 'the first one is clear of everything');
  for (const z of all) {
    const got = inside(z);
    assert.ok(got.filter((k) => k !== 'skill').length <= z.soft, `${name(z)}: ${got} (soft ${z.soft})`);
    console.log(`  ${name(z)} (z ${z.a0.toFixed(0)} to ${z.b0.toFixed(0)}): ${got.length ? got.join(', ') : 'nothing else'} in it`);
  }
});

test('the field: whole on the tread from a to b, nothing beyond the ends or BURN_EDGE, and smooth (no step a terrain tile or a tree could show)', () => {
  for (const z of all) {
    for (let s = z.a; s <= z.b; s += 5) assert.ok(burnAt(trailX(s), s) > 0.999, `${name(z)}: ${burnAt(trailX(s), s)} on the centre line at ${s.toFixed(0)}`);
    for (const s of [z.a0 - 25, z.b0 + 25]) for (const d of [-40, 0, 40]) assert.equal(burnAt(trailX(s) + d, s), 0, `${name(z)}: beyond its ends`);
    for (let s = z.a + 20; s <= z.b - 20; s += 20) {
      const dx = trailDX(s);
      const k = Math.sqrt(1 + dx * dx);
      for (const side of [-1, 1]) {
        assert.equal(burnAt(trailX(s) + side * (BURN_EDGE + 16) * k, s), 0, `${name(z)}: beyond its edge`);
        assert.ok(burnAt(trailX(s) + side * (BURN_WIDE - 16) * k, s) > 0.999, `${name(z)}: whole within BURN_WIDE`);
      }
    }
    // smooth: across a 1 m step anywhere in it the field changes by little
    let worst = 0;
    for (let s = z.a0 - 20; s < z.b0 + 20; s += 3.7) {
      for (let d = -110; d < 110; d += 3.1) {
        const x = trailX(s) + d;
        worst = Math.max(worst, Math.abs(burnAt(x + 1, s) - burnAt(x, s)), Math.abs(burnAt(x, s + 1) - burnAt(x, s)));
      }
    }
    // (the offset is taken at the same z, so far out on a bend it changes faster than a metre per metre: 0.115 at worst, 97 m out)
    assert.ok(worst < 0.15, `${name(z)}: the field steps ${worst.toFixed(3)} in a metre`);
    assert.equal(burnStrength(z.s), 1);
    assert.equal(burnZone(z.s), z);
  }
  assert.equal(burnAt(0, 100), 0);
});

test('stable: a fresh copy asked backwards and in pieces lays out the same burns', async () => {
  const F = await import('../src/world/burnplan.js?fresh');
  const back = [];
  for (let g = Math.floor(FAR / BURN_SPAN); g >= 0; g--) back.unshift(...F.trailBurns(g * BURN_SPAN, Math.min(FAR, (g + 1) * BURN_SPAN)));
  assert.deepEqual(back.map((z) => [z.a0, z.b0]), all.map((z) => [z.a0, z.b0]));
});

test('nothing in the world reads it, and its picker reads records only: no other feature can move', () => {
  const src = new URL('../src/', import.meta.url);
  const users = [];
  const walk = (dir) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      if (e.isDirectory()) walk(new URL(e.name + '/', dir));
      else if (e.name.endsWith('.js') && e.name !== 'burnplan.js' && /from '[./]*(world\/)?burnplan\.js'/.test(readFileSync(new URL(e.name, dir), 'utf8'))) users.push(e.name);
    }
  };
  walk(src);
  assert.deepEqual(users.sort(), ['checkpoints.js', 'forest.js', 'groundcover.js', 'ruts.js', 'segments.js', 'terrain.js', 'tripplan.js', 'watermirror.js']); // (tripplan.js: the mushroom trip's picker keeps its field out of a burn; watermirror.js only draws the reflection)
  const code = readFileSync(new URL('world/burnplan.js', src), 'utf8').replace(/\/\/.*$/gm, '');
  for (const word of ['groundHeight', 'surfaceHeight', 'landLie', 'treeDensity', 'landmark', 'Landmark', 'trailSkills', 'skillplan', 'trailBerms', 'trailBridges', 'Sign', "from 'three'"]) assert.ok(!code.includes(word), `burnplan.js reads ${word}`);
});

test('the Sidewinder course: its burns keep off the Sidewinder too, and are as long', () => {
  const script = `
    const L = await import(${JSON.stringify(new URL('../src/world/land.js', import.meta.url).href)});
    L.setCourse('sidewinder');
    const B = await import(${JSON.stringify(new URL('../src/world/burnplan.js', import.meta.url).href)});
    const burns = B.trailBurns(0, ${FAR});
    const sw = L.trailPlaces(0, ${FAR}).filter((p) => p.type === 'sidewinder' || p.type === 'mountain' || p.type === 'greatlake' || p.type === 'meadow');
    console.log(JSON.stringify(burns.map((z) => ({ a0: z.a0, b0: z.b0, len: L.trailLength(z.a, z.b), hit: sw.filter((p) => z.b0 > p.s0 - p.half && z.a0 < p.s0 + p.half).map((p) => p.type) }))));`;
  const out = JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', script], { encoding: 'utf8' }).trim().split('\n').pop());
  assert.ok(out.length >= 4, `${out.length} burns`);
  assert.ok(out[0].a0 < 6000, `the first at ${out[0].a0}`);
  for (const z of out) {
    assert.ok(Math.abs(z.len - BURN_LEN) < 2, `${z.a0}: ${z.len}`);
    assert.deepEqual(z.hit, [], `the burn at ${z.a0.toFixed(0)}`);
  }
});

// The owner: "Add just a couple of flowers in the burnt forrest as signs of hope.  Just a couple."
test('every burn has a few signs of hope (2 to 12 flowers in 2 to 4 clusters), none on the tread, the same every time', () => {
  const nt = { s: 0, d: 0 };
  for (const z of all) {
    const f = hopeFlowers(z);
    assert.ok(f.length >= 2 && f.length <= 12, `${name(z)}: ${f.length} hope flowers`);
    assert.deepEqual(hopeFlowers(z), f, 'deterministic');
    const clusters = new Set(f.map((p) => Math.round(p.s / 50)));
    assert.ok(clusters.size >= 2 && clusters.size <= 4, `${name(z)}: ${clusters.size} clusters`);
    for (const p of f) {
      assert.ok(p.s >= z.a && p.s <= z.b, `${name(z)}: a flower in the burn's whole part`);
      nearestTrail(p.x, p.z, nt);
      const d = dirtDistance(p.x, p.z, nt);
      // (a card is at most 0.8 m wide here: groundcover.js holds its half width to the room off the tread)
      assert.ok(d >= TRAIL_HALF_WIDTH + 0.5, `${name(z)}: a flower ${d.toFixed(2)} m from the centre line is on or at the tread`);
      assert.ok(Math.abs(nt.d) >= HOPE_OFF[0] - 0.3 && Math.abs(nt.d) <= 6, `${name(z)}: ${nt.d.toFixed(2)} m off the line`);
      assert.ok(burnAt(p.x, p.z) > 0.9, `${name(z)}: a hope flower stands in the char`);
    }
  }
});
