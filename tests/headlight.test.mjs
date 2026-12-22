// The board's headlight (docs/features/headlight.md): the beam points the way the board travels,
// forward and riding switch, at any heading, and off is intensity 0 with the light still there.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import * as THREE from 'three';
import { addHeadlight, aimHeadlight } from '../src/rider/board.js';
import { WHEEL_R } from '../src/rider/dims.js';
import { TIME_PRESETS } from '../src/timeofday.js';

function rig() {
  const board = new THREE.Group();
  const tilt = new THREE.Group();
  board.add(tilt);
  board.userData.tilt = tilt;
  return { board, h: addHeadlight(board, TIME_PRESETS.sunset.headlight) };
}

test('the beam points the way of travel (yaw as poseBoard sets it; switch points it back)', () => {
  const { board, h } = rig();
  for (const yaw of [0, 0.3, -1.2, 2.8]) {
    for (const sign of [1, -1]) {
      board.rotation.y = yaw;
      aimHeadlight(h, sign, 1);
      board.updateMatrixWorld(true);
      const p = h.light.getWorldPosition(new THREE.Vector3());
      const d = h.light.target.getWorldPosition(new THREE.Vector3()).sub(p);
      const n = Math.hypot(d.x, d.z);
      // travel: (sin yaw, cos yaw) times travelSign, as main.js gives the ambulance and the foliage push
      assert.ok(Math.abs(d.x / n - Math.sin(yaw) * sign) < 1e-6 && Math.abs(d.z / n - Math.cos(yaw) * sign) < 1e-6, `yaw ${yaw} sign ${sign}`);
      assert.ok(d.y < 0, 'aimed down at the ground ahead');
      // the lamp is at the leading end of the board
      const lamp = p.sub(board.position);
      assert.ok(lamp.x * Math.sin(yaw) * sign + lamp.z * Math.cos(yaw) * sign > 0.3, 'at the leading end');
    }
  }
});

// The owner (2026-12-03): "I think it needs to light the ground less and light the distance more. I was
// riding into the the sunset and the ground was all lit up". The beam's shape, from the spec as three
// lights it (three's getSpotAttenuation and getDistanceAttenuation), on level ground with a level deck.
test('the beam lights the distance, not the ground at the rider\'s feet', () => {
  const s = TIME_PRESETS.sunset.headlight;
  const h = s.up + WHEEL_R; // lamp height over the ground
  const rad = Math.PI / 180;
  const axis = Math.atan(h / s.aim); // the axis's depression
  const coneCos = Math.cos(s.angle * rad), penCos = Math.cos(s.angle * rad * (1 - s.penumbra));
  const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const reach = (d) => (1 / Math.max(d ** s.decay, 0.01)) * Math.max(0, 1 - (d / s.distance) ** 4) ** 2;
  // light on the ground d m ahead of the lamp (grazing: times sin of the depression) and on an upright
  // face d m ahead on the axis (a trunk, a bush, a friend), in the same units
  const ground = (d) => { const dep = Math.atan(h / d); const r = Math.hypot(h, d); return s.intensity * smooth(coneCos, penCos, Math.cos(dep - axis)) * reach(r) * (h / r); };
  const upright = (d) => s.intensity * reach(d);
  assert.ok(axis < 1 * rad, 'nearly level: aimed far down the trail');
  assert.ok(s.angle <= 22 && s.distance >= 45, 'a narrow cone with a long reach');
  for (const d of [0.3, 0.8, 1.2]) assert.equal(ground(d), 0, `the ground ${d} m ahead is outside the cone`);
  // (the old beam, 90 cd at decay 2 aimed 12 m out in a 40 degree cone, put about 25 on the ground 1 m
  // ahead, its peak 29, and nothing on a trunk 30 m out: past its 20 m reach)
  for (let d = 1.3; d < 12; d += 0.1) assert.ok(ground(d) < 0.7 * upright(30), `the ground ${d.toFixed(1)} m ahead gets less than a trunk 30 m out`);
  assert.ok(upright(40) > upright(5) * 0.2, 'a trunk 40 m out gets at least a fifth of what a friend 5 m ahead does');
  assert.ok(upright(45) > 0 && upright(s.distance) === 0, 'it reaches past 45 m, and ends at its distance');
});

test('off is intensity 0, never removed (a light is baked into every program)', () => {
  const { board, h } = rig();
  aimHeadlight(h, 1, 0);
  assert.equal(h.light.intensity, 0);
  assert.equal(h.light.parent, board.userData.tilt);
  assert.equal(h.light.visible, true);
  assert.equal(h.light.castShadow, false);
  aimHeadlight(h, 1, 1);
  assert.equal(h.light.intensity, TIME_PRESETS.sunset.headlight.intensity);
});

// LOOK2's beam (docs/features/headlight.md "Friends keep their colour"): friends, signs and leaves in the beam burnt out to white.
const node = (code, env = {}) => JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', code], { env: { ...process.env, CLEARLIGHT: '', LOOK2: '', ...env }, cwd: new URL('..', import.meta.url), encoding: 'utf8' }).trim().split('\n').pop());
const LOOK = { CLEARLIGHT: '1', LOOK2: '1' };

test('the look pass only: ?look=0 has the old beam and the old glow; by day white does not glow', () => {
  const code = "const t = await import('./src/timeofday.js'); console.log(JSON.stringify([t.BEAM, t.BLOOM_FROM]))";
  assert.deepEqual(node(code), [null, 0.92]);
  const [beam, from] = node(code, LOOK);
  assert.ok(beam.cap[0] > 0 && beam.most[0] > 0);
  assert.ok(from > 1.8 && from < 2.7, 'over sunlit white (1.3 to 1.7), under the light bar (2.7)');
});

test('the beam patch goes into the spot loop, right before the material takes the light', () => {
  const [ok, warned, text] = node(`const THREE = await import('three'); const env = await import('./src/world/env.js'); const { pickQuality } = await import('./src/quality.js');
    const { installBeam } = await import('./src/rider/board.js'); const { BEAM } = await import('./src/timeofday.js');
    const w = []; console.warn = (...a) => w.push(a.join(' '));
    env.installShaderPatches(pickQuality(new URLSearchParams('q=high')), { headlight: true });
    const ok = installBeam(THREE.ShaderChunk, BEAM); console.log(JSON.stringify([ok, w, THREE.ShaderChunk.lights_fragment_begin]));`, LOOK);
  assert.equal(ok, true);
  assert.deepEqual(warned, []);
  const at = text.indexOf('spotLight.decay < 1.0');
  assert.ok(at > text.indexOf('getSpotLightInfo( spotLight,') && at < text.indexOf('if ( directLight.visible ) RE_Direct(', at));
  assert.equal(text.split('spotLight.decay < 1.0').length, 2, 'once');
  assert.ok(TIME_PRESETS.sunset.headlight.decay < 1, 'what tells the headlight from the Workshop lamp (decay 2)');
});

test('a friend 10 m out keeps their colour, the far trail its light, and the ground shows no tip', () => {
  const beam = node("const t = await import('./src/timeofday.js'); console.log(JSON.stringify(t.BEAM))", LOOK);
  const s = TIME_PRESETS.sunset.headlight;
  const h = s.up + WHEEL_R;
  const rad = Math.PI / 180;
  const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const reach = (d) => d ** -s.decay * Math.max(0, 1 - (d / s.distance) ** 4) ** 2;
  const cone = (o, a) => smooth(Math.cos(o.angle * rad), Math.cos(o.angle * (1 - o.penumbra) * rad), Math.cos(a));
  const ease = (x) => 1 / Math.sqrt(1 + x * x);
  // what a surface sends back (its colour's brightest channel `c`), `face` square on, at d m and `a` off the axis: before, now
  const old = (c, d, a, face) => (s.intensity * cone(s, a) * reach(d) * face * c) / Math.PI;
  const at = ([p, q], d) => p + (q - p) * smooth(...beam.far, d);
  const now = (c, d, a, face, cap = at(beam.cap, d)) => {
    const e = s.intensity * cone(beam, a) ** 2 * smooth(...beam.near, d) * reach(d) * face;
    const out = (c * e * ease(e / at(beam.most, d))) / Math.PI;
    return out * ease(out / cap);
  };
  const coat = [old(0.8, 10, 0, 1), now(0.8, 10, 0, 1)];
  assert.ok(coat[0] > 3 && coat[1] <= beam.cap[0] && coat[1] > beam.cap[0] * 0.8, `a pale coat 10 m out: ${coat}`);
  assert.ok(now(0.03, 10, 0, 1) < 0.05, 'black hair stays dark');
  // ("light the distance more": a trunk, a bush down the trail keeps what the beam gave it)
  for (const d of [26, 30, 40]) assert.ok(now(0.12, d, 0, 1) > 0.75 * old(0.12, d, 0, 1), `a trunk ${d} m out: ${old(0.12, d, 0, 1)} before, ${now(0.12, d, 0, 1)} now`);
  const dirt = (d) => [old, now].map((f) => f(0.35, Math.hypot(h, d), Math.atan(h / d) - Math.atan(h / s.aim), h / Math.hypot(h, d), beam.ground));
  for (const d of [12, 20, 30, 40]) assert.ok(dirt(d)[1] > 0.9 * dirt(d)[0], `the trail ${d} m out keeps its light: ${dirt(d)}`);
  // the brightest step between two spots half a metre apart: what drew the tip
  const step = (i) => { let m = 0; for (let d = 1; d < 12; d += 0.1) m = Math.max(m, Math.abs(dirt(d + 0.5)[i] - dirt(d)[i])); return m; };
  assert.ok(step(1) < 0.4 * step(0), `the edge is soft: ${step(0)} before, ${step(1)} now`);
});
