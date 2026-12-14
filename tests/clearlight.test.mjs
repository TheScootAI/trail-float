// Clear Light (docs/features/clear-light.md): Original's light and ground pass, behind styles.js CLEAR_LIGHT.
// Off (Node's default, and ?clearlight=0 on a page) Original's shader text is the recorded one (tests/original-shader.test.mjs
// hashes it). On (CLEARLIGHT=1 here) the same pieces hash to the reviewed text pinned below, and the shared time presets
// keep their numbers for every other style.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const CLEAR = '3b74c9e2d2ca27b5a077eab9737d88d655d49b7c94d96f4ca35201307e5ae14a';
const SHADER_TEST = fileURLToPath(new URL('./original-shader.test.mjs', import.meta.url));
const dump = (env) => execFileSync(process.execPath, [SHADER_TEST, '--dump'], { env: { ...process.env, ...env }, encoding: 'utf8' }).match(/ORIGINAL = (\w+)/)[1];

test('off in Node: the flag is false and the day is the shared preset itself', async () => {
  const { CLEAR_LIGHT } = await import('../src/styles.js');
  const { TIME, TIME_PRESETS } = await import('../src/timeofday.js');
  assert.equal(CLEAR_LIGHT, false);
  assert.equal(TIME, TIME_PRESETS.day, 'the same object: not one number moved');
});

test("on: Original's shader text is the reviewed Clear Light text, and differs from the off text", () => {
  const on = dump({ CLEARLIGHT: '1' });
  const off = dump({ CLEARLIGHT: '' });
  assert.notEqual(on, off);
  assert.equal(on, CLEAR, 'Clear Light text changed: on purpose? record the new hash (CLEARLIGHT=1 node tests/original-shader.test.mjs --dump)');
});

test('the overlay changes only light and colour, never the sun direction, shadows or the headlight', async () => {
  const { CLEAR, TIME_PRESETS, styled } = await import('../src/timeofday.js');
  const allowed = new Set(['sun', 'sunIntensity', 'hemiSky', 'hemiGround', 'hemiIntensity', 'fog', 'fogSun', 'zenith', 'ranges', 'clouds', 'grade']);
  for (const name of ['day', 'sunset']) {
    for (const k of Object.keys(CLEAR.time[name])) assert.ok(allowed.has(k), `${name}.${k}`);
    const t = styled(TIME_PRESETS[name], CLEAR, name);
    for (const k of ['sunElevation', 'sunAzimuth', 'shadowBias', 'shadowNormalBias', 'headlight', 'fogScale', 'exposure']) assert.deepEqual(t[k], TIME_PRESETS[name][k], k);
  }
  assert.equal(TIME_PRESETS.day.sunIntensity, 4.2, 'the shared preset is untouched');
});
