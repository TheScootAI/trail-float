// The second look pass's horizon (styles.js LOOK2, docs/features/clear-light.md "Second look pass: the horizon"): the baked strip fits the
// shader's rows, its skyline leaves the sunset sun in the open, and `?look=0` keeps the old sky text.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const water = (env) => JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e',
  "const { shared, skyAirGlsl, farLandGlsl } = await import('./src/world/env.js'); const { makeWaterMaterial } = await import('./src/world/water.js'); const m = makeWaterMaterial(true); console.log(JSON.stringify({ text: m.fragmentShader, sky: skyAirGlsl(), land: farLandGlsl(), air: m.uniforms.uAir === shared.uAir }));"],
  { cwd: ROOT, env: { ...process.env, ...env }, encoding: 'utf8' }));
const run = (env) => JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e',
  "const m = await import('./src/world/env.js'); const { TIME_PRESETS } = await import('./src/timeofday.js'); console.log(JSON.stringify({ text: m.skyText(), H: m.HORIZON, sun: TIME_PRESETS.sunset }));"],
  { cwd: ROOT, env: { ...process.env, ...env }, encoding: 'utf8' }));
const on = run({ CLEARLIGHT: '1', LOOK2: '1' });

test('the look on: one strip, no sine hills; off: the strip and crags of before', () => {
  const off = run({ CLEARLIGHT: '1', LOOK2: '' });
  assert.ok(on.text.includes('vec4 land = textureGrad(tRanges') && !on.text.includes('sin(az'));
  assert.ok(off.text.includes('vec4 rock = textureGrad(tRanges') && off.text.includes('sin(az') && !off.text.includes('vec4 land'));
});

test('the strip: square texels, open sky on top, solid at the foot, a pass under the sunset sun and high peaks elsewhere', async () => {
  const { data, info } = await sharp(ROOT + 'public/assets/ranges2.webp').raw().toBuffer({ resolveWithObject: true });
  const { width: W, height: h, channels } = info;
  const [lo, hi] = on.H.rows;
  assert.equal(channels, 4);
  assert.ok(Math.abs(h - (W / (2 * Math.PI)) * (hi - lo)) <= 1, `${W} x ${h} for rows ${lo} to ${hi}`);
  const line = Array.from({ length: W }, (_, x) => {
    assert.equal(data[x * 4 + 3], 0);
    assert.equal(data[((h - 1) * W + x) * 4 + 3], 255);
    let y = 0;
    while (data[(y * W + x) * 4 + 3] < 128) y++;
    return hi - (y / h) * (hi - lo);
  });
  const rad = Math.PI / 180;
  const sunY = Math.sin(on.sun.sunElevation * rad);
  for (let a = on.sun.sunAzimuth - 8; a <= on.sun.sunAzimuth + 8; a++) assert.ok(line[Math.floor((a / 360 + 0.5) * W)] < sunY - 0.05, `the skyline at ${a} degrees`);
  assert.ok(Math.max(...line) > 0.15, 'an alpine wall');
  // (no seam where the turn closes)
  assert.ok(Math.abs(line[0] - line[W - 1]) < 0.004);
});

test('aerial perspective: up to a far treetop the range is haze, as the trees that end there are; its peaks are clear of it', async () => {
  const { pickQuality } = await import('../src/quality.js');
  const q = pickQuality(new URLSearchParams('q=high'), { touch: false });
  const share = (y) => 1 - Math.exp(-((q.fogDensity * on.H.air / y) ** 3)); // (env.js LOOK_RANGES, before the strip's own haze)
  const top = 28 / q.treeRange; // a 31 m pine at the edge of what is drawn, over the eye
  assert.ok(share(top) > 0.85, `${share(top).toFixed(2)} of haze behind the last treetops`);
  assert.ok(share(0.18) < 0.3, `${share(0.18).toFixed(2)} of haze on the peaks`);
  assert.ok(on.text.includes('uAir') && on.text.includes('owSkyAir(d, fogC)'));
});

test('the water mirrors the same sky and the same haze on the range as the dome draws; `?look=0` does not', () => {
  const w = water({ CLEARLIGHT: '1', LOOK2: '1' });
  for (const part of [w.sky, w.land]) assert.ok(part.length > 200 && w.text.includes(part) && on.text.includes(part));
  assert.ok(w.air, 'one density for both');
  assert.ok(/owSkyAir\(to/.test(w.text) && /owFarLand\(land, to/.test(w.text));
  assert.ok(!water({ CLEARLIGHT: '1', LOOK2: '' }).text.includes('owFarLand'));
});
