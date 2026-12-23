// Drawing in, far and soft (quality.js FAR, treeLod; docs/features/pop-in.md "Drawing in"). The owner,
// dictated: "There are a lot of pushes that I can see drawing in and it makes me a bit nautious. they need to come in
// further out". What is pinned: no level of detail is a hard cut (every band has width), the bands never overlap or
// start nearer than they did, and the small plants (the bushes) hand over further out than before.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pickQuality, treeLod, FAR, NEAR, FAR_WAS, COVER_FAR, COVER_WAS, GROW, coverFar, coverReach } from '../src/quality.js';

const CULL_MOVE = 1.5; // forest.js
const PRESETS = ['low', 'medium', 'high', 'ultra'];
const HEIGHTS = [1.4, 2.3, 8, 15, 21, 31]; // the brush, a bush, a sapling, the trees (forest prototypes)
const preset = (name, extra = {}) => ({ ...pickQuality(new URLSearchParams('q=' + name)), ...extra });

test('every level of detail cross-fades across a band of real width, nearest first', () => {
  for (const name of PRESETS) {
    const q = preset(name);
    for (const h of HEIGHTS) {
      const t = treeLod(q, h, CULL_MOVE);
      const at = `${name}, ${h} m`;
      assert.ok(t.band0 >= 3, `full mesh into mid LOD over ${t.band0} m (${at})`);
      assert.ok(t.bandImp >= q.lodBand, `mid LOD into billboard over ${t.bandImp} m (${at})`);
      assert.ok(t.fade0 - t.band0 > 2, `the full mesh starts to fade ${t.fade0 - t.band0} m out (${at})`);
      assert.ok(t.lod1 - t.bandImp > t.fade0, `the two bands overlap (${at}): ${t.lod1 - t.bandImp} <= ${t.fade0}`);
      assert.ok(t.lod1 <= q.lod1 + 1e-9 && t.lod0 <= q.lod0 + 1e-9, `nothing holds a mesh beyond the preset's own (${at})`);
    }
  }
});

test('the bands are no nearer than they were, and the small plants hand over further out', () => {
  for (const name of PRESETS) {
    for (const h of HEIGHTS) {
      const now = treeLod(preset(name), h, CULL_MOVE);
      const was = treeLod(preset(name, { popfar: false }), h, CULL_MOVE);
      const at = `${name}, ${h} m`;
      assert.ok(now.fade0 >= was.fade0 && now.lod1 >= was.lod1, `held at least as far (${at})`);
      assert.ok(now.band0 >= was.band0 && now.bandImp >= was.bandImp, `bands at least as wide (${at})`);
      // (widening a band inward was not shown to help: tools/fademeter.cjs; a band must not start nearer than it did)
      assert.ok(now.fade0 - now.band0 >= was.fade0 - was.band0 - 1e-9 && now.lod1 - now.bandImp >= was.lod1 - was.bandImp - 1e-9, `no band starts nearer (${at})`);
      if (h < 10) {
        assert.ok(now.lod1 > was.lod1 * 1.4, `a small plant's billboard comes in further out (${at}: ${was.lod1} -> ${now.lod1})`);
        assert.ok(now.fade0 > was.fade0, `a small plant's full mesh is held further (${at})`);
      }
    }
  }
});

test('?popfar=0 is the old recipe exactly', () => {
  const q = preset('high', { popfar: false });
  // forest.js before: f = clamp(h / 16, 0.45, 1); lod0, lod1 times f; band0 = min(0.6 lodBand, 0.3 lod0); band lodBand
  for (const h of HEIGHTS) {
    const f = Math.min(1, Math.max(0.45, h / 16));
    const t = treeLod(q, h, CULL_MOVE);
    assert.equal(t.lod0, q.lod0 * f);
    assert.equal(t.lod1, q.lod1 * f);
    assert.equal(t.band0, Math.min(q.lodBand * 0.6, q.lod0 * f * 0.3));
    assert.equal(t.bandImp, q.lodBand);
  }
  assert.deepEqual(Object.keys(FAR).sort(), Object.keys(NEAR).sort());
});

test('?popfar=key:value overrides one number of FAR', () => {
  const q = preset('high', { popfar: { smallLod1: 1 } });
  assert.equal(treeLod(q, 2, CULL_MOVE).lod1, q.lod1);
  assert.equal(treeLod(q, 2, CULL_MOVE).lod0, treeLod(preset('high'), 2, CULL_MOVE).lod0);
});

// The owner, of the lupines: "Ah yes, if those were further out then it would help tremendously.  Since they have color they are
// really noticible when they appear"; "Anything that has color that pops pulls your eyes to them when they appear".
const PLANTS = ['grass', 'flowers', 'lupine', 'fern', 'grass3d', 'mush'];
/** Where the nearest plant of a kind starts to grow out of the ground (m). */
const sprout = (q, k, table) => coverReach(q, k, table) * table.near * GROW.plant[0];

test('every plant comes into view clearly further out than it did, the coloured ones furthest', () => {
  for (const name of PRESETS) {
    const q = preset(name);
    for (const k of PLANTS) {
      assert.ok(coverReach(q, k, COVER_FAR) >= coverReach(q, k, COVER_WAS) - 1e-9, `${name}, ${k}: no shorter a reach`);
      assert.ok(sprout(q, k, COVER_FAR) > 1.6 * sprout(q, k, COVER_WAS), `${name}, ${k}: ${sprout(q, k, COVER_WAS).toFixed(1)} -> ${sprout(q, k, COVER_FAR).toFixed(1)} m`);
    }
    for (const c of ['flowers', 'lupine']) for (const g of ['grass', 'fern', 'grass3d']) assert.ok(sprout(q, c, COVER_FAR) > 1.2 * sprout(q, g, COVER_FAR), `${name}: ${c} before ${g}`);
  }
  const high = preset('high');
  assert.ok(sprout(high, 'lupine', COVER_FAR) > 55 && sprout(high, 'flowers', COVER_FAR) > 60, 'on High nothing coloured starts nearer than 55 m');
});

test('?drawin=0 is what it was, ?drawin=key:n one other number', () => {
  assert.equal(coverFar('0'), COVER_WAS);
  assert.deepEqual(coverFar(null), COVER_FAR);
  assert.deepEqual(Object.keys(COVER_WAS), Object.keys(COVER_FAR));
  const high = preset('high');
  assert.equal(coverReach(high, 'lupine', COVER_WAS), 64 * 0.43);
  assert.equal(coverReach(high, 'lupine', coverFar('lupine:1,near:0.8')), 64);
  assert.equal(coverFar('lupine:1,near:0.8').near, 0.8);
  assert.deepEqual(coverFar('nonsense:4'), COVER_FAR);
  for (const h of HEIGHTS) {
    const f = Math.min(1, Math.max(0.45, h / 16));
    const t = treeLod({ ...high, drawin: false }, h, CULL_MOVE);
    assert.equal(t.lod0, high.lod0 * Math.max(f, 0.75));
    assert.equal(t.lod1, high.lod1 * Math.max(f, 0.75));
  }
  assert.deepEqual(Object.keys(FAR_WAS), Object.keys(FAR));
});

test('both renderers and the culling take the shrink band from the one table', () => {
  const src = (f) => readFileSync(new URL('../src/' + f, import.meta.url), 'utf8');
  const tsl = src('gpu/foliage.js');
  const shrink = tsl.slice(tsl.indexOf('export function owShrink'), tsl.indexOf('// --- wind and the rider'));
  const glsl = src('world/groundcover.js');
  const pars = glsl.slice(glsl.indexOf('export const SHRINK_PARS'), glsl.indexOf('export const WIND_PARS'));
  for (const [name, text] of [['foliage.js owShrink', shrink], ['groundcover.js SHRINK_PARS', pars]]) {
    assert.ok(text.includes('RANK_NEAR') && text.includes('GROW.plant') && text.includes('GROW.solid'), name);
    assert.ok(!/0\.(5|8|85|72|98)\b/.test(text), `${name}: a number of its own`);
  }
  assert.match(glsl, /nearest \/ l\.reach - RANK_NEAR\) \/ \(1 - RANK_NEAR\)/);
});
