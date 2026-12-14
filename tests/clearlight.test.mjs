// Clear Light (docs/features/clear-light.md): Original's light and ground pass, behind styles.js CLEAR_LIGHT.
// Off (Node's default, and ?clearlight=0 on a page) Original's shader text is the recorded one (tests/original-shader.test.mjs
// hashes it). On (CLEARLIGHT=1 here) the same pieces hash to the reviewed text pinned below, and the shared time presets
// keep their numbers for every other style.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import sharp from 'sharp';

const CLEAR = '3b74c9e2d2ca27b5a077eab9737d88d655d49b7c94d96f4ca35201307e5ae14a';
// The page's sky dome (env.js skyText(); original-shader.test.mjs does not hash it): off, the text before Clear Light; on,
// Codex's relief strip (tRanges) and craggy near ranges in place of the three sine outlines.
const SKY_OFF = 'f9453967a1b8d352ff7f5171107c3fb85efa8e8994778d64bf8092bf233b0f7a';
const SKY_ON = '2ead248938efab872d5219152adb006f15f83fface5728ae5ae7a4b04e2990ed';
const ROOT = fileURLToPath(new URL('..', import.meta.url));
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

const sky = (on) => execFileSync(process.execPath, ['--input-type=module', '-e',
  "const m = await import('./src/world/env.js'); const { createHash } = await import('node:crypto'); console.log(createHash('sha256').update(m.skyText()).digest('hex') + ' ' + m.skyText().includes('tRanges'));"],
  { cwd: ROOT, env: { ...process.env, CLEARLIGHT: on ? '1' : '' }, encoding: 'utf8' }).trim().split(' ');

test('the sky: off is the old text byte for byte; on samples the relief strip, one horizon path', () => {
  assert.deepEqual(sky(false), [SKY_OFF, 'false']);
  assert.deepEqual(sky(true), [SKY_ON, 'true'], 'Clear Light sky changed: on purpose? record the new hash');
});

test("Codex's lupine clump: packed buffers agree and the triangle count is bounded", () => {
  const mesh = JSON.parse(readFileSync(ROOT + 'public/assets/props/lupine.json', 'utf8'));
  const vertices = Buffer.from(mesh.position, 'base64').length / 6;
  assert.ok(Number.isInteger(vertices) && vertices > 0);
  for (const attr of ['color', 'normal']) assert.equal(Buffer.from(mesh[attr], 'base64').length, vertices * 3);
  const faces = Buffer.from(mesh.index, 'base64');
  assert.ok(faces.length > 0 && faces.length % 6 === 0 && faces.length / 6 <= 600);
  for (let i = 0; i < faces.length; i += 2) assert.ok(faces.readUInt16LE(i) < vertices);
});

test("Codex's relief strip: a clear sky row on top, a solid row at the foot, a full turn wide", async () => {
  const { data, info } = await sharp(ROOT + 'public/assets/ranges.webp').raw().toBuffer({ resolveWithObject: true });
  assert.deepEqual([info.width, info.height, info.channels], [4096, 192, 4]);
  for (let x = 0; x < info.width; x++) {
    assert.equal(data[x * 4 + 3], 0);
    assert.equal(data[((info.height - 1) * info.width + x) * 4 + 3], 255);
  }
});
