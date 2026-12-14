// The low-poly style's numbers (src/world/paper.js; docs/features/style-lowpoly.md) and the numbers a style's own
// trees and props are planted by (src/world/treemetrics.js). A style is a look only: these hold the parts of that
// promise Node can see. Which style a page is in is src/styles.js's pick (tests/styles.test.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { hex, PAPER, LOWPOLY, TIME_OVERLAY } from '../src/world/paper.js';
import { TIME, TIME_NAME, TIME_PRESETS, PAPER_STYLE, ART, styled } from '../src/timeofday.js';
import { KIT, STYLES } from '../src/styles.js';
import { TREE_METRICS, PROP_METRICS } from '../src/world/treemetrics.js';

test('in Node there is no page: no low-poly, and the time of day is the preset object itself', () => {
  assert.equal(PAPER_STYLE, null);
  assert.equal(KIT, null);
  assert.equal(TIME, TIME_PRESETS[TIME_NAME]);
  assert.equal(STYLES.find((s) => s.id === 'lowpoly').kit, 'lowpoly');
});

test('PAPER_STYLE follows styles.js STYLE_NAME (lowpoly only), never with ART', () => {
  const src = readFileSync(new URL('../src/timeofday.js', import.meta.url), 'utf8');
  assert.match(src, /export const PAPER_STYLE = STYLE_NAME === 'lowpoly' \? LOWPOLY : null;/);
  assert.match(src, /export const TIME = styled\(TIME_PRESETS\[TIME_NAME\], ART \|\| PAPER_STYLE \|\| \(CLEAR_LIGHT \? CLEAR : null\), TIME_NAME\);/ /* (Clear Light: Original only, styles.js CLEAR_LIGHT) */);
  for (const m of src.matchAll(/export const (ART) = ([^;]*);/g)) assert.ok(!m[2].includes("'lowpoly'"), m[1] + ' is keyed on lowpoly too');
  assert.ok(ART === null);
});

test('the low-poly lights a time of day by an overlay (plus its own skyMid, which only its sky reads); the headlight is kept', () => {
  for (const name of Object.keys(TIME_PRESETS)) {
    const preset = TIME_PRESETS[name];
    const lit = styled(preset, LOWPOLY, name);
    assert.equal(lit.sunElevation, preset.sunElevation);
    assert.equal(lit.headlight, preset.headlight);
    assert.deepEqual(Object.keys(lit).filter((k) => !(k in preset)), ['skyMid'], 'the one key of its own');
    assert.ok(!('skyMid' in preset), 'Original has no skyMid: env.js reads it under PAPER_STYLE only');
  }
});

test("a style never moves the sun, the caster set or the shadow biases (the pop-in rules were tuned to them)", () => {
  for (const [name, over] of Object.entries(TIME_OVERLAY)) {
    for (const key of ['sunElevation', 'sunAzimuth', 'casterCap', 'crownShadow', 'shadowBias', 'shadowNormalBias', 'dappleSun', 'headlight']) {
      assert.ok(!(key in over), `the style's ${name} overlay sets ${key}`);
    }
  }
});

test('hex() is sRGB to linear', () => {
  assert.deepEqual(hex(0x000000), [0, 0, 0]);
  assert.deepEqual(hex(0xffffff), [1, 1, 1]);
  const [r, g, b] = hex(0x808080);
  assert.ok(Math.abs(r - 0.2159) < 1e-3 && r === g && g === b);
  for (const list of Object.values(PAPER)) if (Array.isArray(list)) for (const c of list) assert.ok(Number.isInteger(c) && c >= 0 && c <= 0xffffff);
});

test('the tree metrics cover every prototype of trees.js TREE_DEFS, in its order, with its height and kind', () => {
  const src = readFileSync(new URL('../src/world/trees.js', import.meta.url), 'utf8');
  const defs = [...src.matchAll(/\{ name: '(\w+)', preset: '[^']+', seed: \d+, height: ([\d.]+), kind: '(\w+)'/g)].map((m) => ({ name: m[1], height: +m[2], kind: m[3] }));
  assert.equal(defs.length, 15);
  assert.deepEqual(TREE_METRICS.map((m) => m.name), defs.map((d) => d.name));
  for (const [i, m] of TREE_METRICS.entries()) {
    assert.equal(m.height, defs[i].height, m.name);
    assert.equal(m.kind, defs[i].kind, m.name);
    assert.ok(m.crownRadius > 0 && m.trunkRadius > 0 && m.trunkRadius < m.crownRadius, m.name);
    // lowReach[k] is the leaves' reach below k / 2 m: as long as trees.js makes it, and never shrinking with height
    assert.equal(m.lowReach.length, Math.ceil(m.height * 2) + 2, m.name);
    for (let k = 1; k < m.lowReach.length; k++) assert.ok(m.lowReach[k] >= m.lowReach[k - 1], m.name);
    assert.ok(Math.abs(m.lowReach.at(-1) - m.crownRadius) < 1e-4, `${m.name}: the full reach is the crown radius`);
  }
});

test("the prop metrics hold the scanned log's length and radius (a fallen trunk's colliders are laid out by them)", () => {
  const props = JSON.parse(readFileSync(new URL('../public/assets/props/props.json', import.meta.url), 'utf8'));
  assert.equal(PROP_METRICS.logLength, props.meshes.log_a.size[0]);
  assert.equal(PROP_METRICS.logRadius, props.meshes.log_a.size[1] / 2);
  assert.equal(PROP_METRICS.rockSize.length, 6);
  // rocks and stumps: the scans' extents (a cover collider's top, which body collision reads, is set by them)
  for (const [i, k] of ['a', 'b', 'c', 'd', 'e', 'f'].entries()) assert.deepEqual(PROP_METRICS.rockSize[i], props.meshes['rock_' + k].size.map((v) => +v.toFixed(3)), 'rock_' + k);
  for (const [i, k] of ['a', 'b'].entries()) assert.deepEqual(PROP_METRICS.stumpSize[i], props.meshes['stump_' + k].size.map((v) => +v.toFixed(3)), 'stump_' + k);
});
