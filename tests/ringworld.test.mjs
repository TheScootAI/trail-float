// The ring world (src/world/ringplan.js; docs/features/ringworld.md). The owner: "What if at some point you come to a place where it is
// like you are on a ring world like in halo?" and, with a picture, "I think it would go straight up.  Like this." A test spot, there only
// on a ride that picked it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as RP from '../src/world/ringplan.js';
import { LEAD, RANDOM_KINDS, KIND_IDS, countOf, startFor, startLabel, parseStart } from '../src/checkpoints.js';
import { groundHeight, trailX, treeDensity } from '../src/world/land.js';
import { rollAt, ROLL_FIRST } from '../src/world/vistaplan.js';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

test('one spot, in the first long view, picked at Start at and never by Random', () => {
  const r = RP.ringSpot();
  const v = rollAt(ROLL_FIRST);
  assert.ok(r.s > v.foot && r.s < v.b, 'past the foot of its mountain, on the open land');
  assert.equal(countOf('ring'), 1);
  assert.ok(KIND_IDS.includes('ring') && !RANDOM_KINDS.includes('ring'));
  assert.deepEqual(parseStart('ring'), { kind: 'ring', n: 0 });
  assert.equal(startLabel({ kind: 'ring', n: 0 }), 'Ring world 1');
  const st = startFor('ring', 0);
  assert.ok(st.at - st.s > LEAD - 40 && st.at - st.s < LEAD + 60, `the start ${(st.at - st.s).toFixed(0)} m before the brow`);
  // from there the trail is seen going down and away, with no forest between
  const eye = groundHeight(trailX(st.s), st.s) + 2;
  let seen = 0;
  for (let d = 100; d <= 900; d += 20) {
    const z = st.s + d;
    const slope = (groundHeight(trailX(z), z) + 0.3 - eye) / d;
    let clear = true;
    for (let k = 20; k < d; k += 10) {
      const x = trailX(st.s) + ((trailX(z) - trailX(st.s)) * k) / d;
      if ((groundHeight(x, st.s + k) - eye) / k > slope + 0.002) clear = false;
      assert.ok(treeDensity(x, st.s + k) < 0.02, `forest at ${d} m`);
    }
    seen += clear;
  }
  assert.ok(seen >= 8, `the trail shows at ${seen} of 41 points ahead`);
});

test('it comes and goes with where the camera is, gently', () => {
  const r = RP.ringSpot();
  const st = startFor('ring', 0);
  assert.equal(RP.ringView(trailX(st.s), st.s), 1, 'all of it at the start');
  assert.equal(RP.ringView(0, 1000), 0);
  assert.equal(RP.ringView(trailX(r.a - 1), r.a - 1), 0);
  assert.equal(RP.ringView(trailX(r.b + 1), r.b + 1), 0);
  assert.equal(RP.ringView(trailX(r.s) + 700, r.s), 0, 'not deep in the forest beside it');
  let last = RP.ringView(trailX(r.a - 50), r.a - 50);
  let most = 0;
  for (let z = r.a - 50; z < r.b + 50; z++) {
    const v = RP.ringView(trailX(z), z);
    most = Math.max(most, Math.abs(v - last));
    last = v;
  }
  assert.ok(most < 0.02, `at most ${most.toFixed(3)} of it a metre`);
  assert.ok(RP.ringNear(r.s) && RP.ringNear(r.a - 300) && !RP.ringNear(r.b + 900) && !RP.ringNear(0));
});

test('it goes straight up: wide as the valley at its foot, then rims that hardly lean', () => {
  const half = (el) => RP.bandAt(el).half;
  assert.ok(half(1.5) > 40, 'the foot is as wide as the view');
  for (let el = 1; el < 14; el++) assert.ok(half(el + 1) < half(el), 'narrower as it climbs');
  assert.ok(half(12) < 11 && half(12) > 6);
  for (let el = 14; el < 32; el++) assert.ok(Math.abs(half(el + 1) - half(el)) < 0.65, `${el}: near upright`);
  // the strip: whole, in one plane across (so its picture is not bent), every point over the horizon
  for (const g of [RP.bandStrip(), RP.discQuads()]) {
    const n = g.position.length / 3;
    assert.equal(g.uv.length, n * 2);
    assert.equal(g.across.length, n);
    assert.ok(Math.max(...g.index) === n - 1 && g.index.length / 3 < 250, `${g.index.length / 3} triangles`);
    assert.ok(g.uv.every((c) => c >= -1e-9 && c <= 1 + 1e-9));
  }
  const s = RP.bandStrip();
  for (let i = 1; i < s.position.length; i += 3) assert.ok(s.position[i] > 0);
  // the band's middle stands over its bearing, and the picture's left (u 1) is the +x side, the rider's left
  const D = Math.PI / 180;
  const last = 2 * 30;
  const mid = [0, 1, 2].map((k) => (s.position[last * 3 + k] + s.position[(last + 1) * 3 + k]) / 2);
  assert.ok(Math.abs(Math.atan2(mid[0], mid[2]) / D - RP.RING_AZ) < 2);
  assert.ok(s.position[(last + 1) * 3] > s.position[last * 3]);
});

test('the picture was painted for this shape (tools/ring_bake.py has the same numbers)', () => {
  const py = read('tools/ring_bake.py');
  assert.match(py, new RegExp(`RADIUS, WIDE = ${RP.RADIUS}\\.0, ${RP.WIDE}\\.0`));
  assert.match(py, new RegExp(`TH0, TH1 = ${RP.TH0}\\.0, ${RP.TH1}\\.0`));
  assert.match(py, new RegExp(`MARGIN = ${RP.MARGIN}\\n`));
  assert.match(py, new RegExp(`\\nAZ = ${RP.RING_AZ}\\.0 `));
  assert.match(py, new RegExp(`EYE_X = [\\d.]+, ${RP.EYE_X}\\.0`));
  assert.match(py, /SCALE = 1\.6\n/);
  assert.match(read('src/world/ringworld.js'), /LIGHT = 1\.6;/);
  for (const f of ['ring_day', 'ring_sunset', 'ring_planet']) {
    const b = readFileSync(new URL(`../public/assets/${f}.webp`, import.meta.url));
    assert.equal(b.toString('latin1', 8, 12), 'WEBP');
    assert.ok(b.length < 400000, `${f}: ${b.length} bytes`);
  }
});

test('a ride that did not pick it has none of it', () => {
  const main = read('src/main.js');
  assert.match(main, /ring\.on = startPick\.kind === 'ring' && LOOK2 && !KIT && !ART && !TUTORIAL;/);
  // nothing that lays out the world knows of it
  for (const f of ['land.js', 'vistaplan.js', 'forest.js', 'groundcover.js', 'terrain.js', 'env.js']) assert.ok(!/ringplan|ringworld/.test(read('src/world/' + f)), f);
});
