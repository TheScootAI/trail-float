// The water's mirror (src/world/watermirror.js, docs/features/water.md): the trees and banks painted by direction and slope are
// what a flat sheet of water shows. Ridden with made-up lists: no forest, no renderer.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { WaterMirror, shapeOf, slopeRow, rowSlope, waterDepth, rippleTexture, MW, MH, GAP_ROWS, MIRROR_SPAN, SW, SH, STRIDE, RIPPLE_N, RIPPLE_RANGE } from '../src/world/watermirror.js';

const EYE = 3; // m over the water
const forest = { protos: [{ kind: 'conifer' }], tileInfo: [], cells: { peek: () => null } };
/** A mirror holding one list, painted from (x, 3, 0) looking along +z. `at(a, s, c)`: the picture at angle a and slope s. */
function laid(things, yaw = 0, x = 0) {
  const m = new WaterMirror();
  m._gather = () => (m.near = [new Float32Array(things.flat())]);
  const n = m.update(forest, x, EYE, 0, yaw);
  const texel = (a, r, c) => m.data[(r * MW + Math.round((a - m.view.value.z) / (MIRROR_SPAN / MW))) * 4 + c] / 255;
  return { m, n, at: (a, s, c = 3) => texel(a, Math.floor(slopeRow(s)), c), gap: (a, s) => texel(a, MH + Math.floor(slopeRow(s, GAP_ROWS)), 0) };
}
const tree = (x, z, high, half = 3) => [x, z, 0, 0, 0, high, half, 1, 1, 1, 0];
const bank = (z, high = 1, way = -1) => [0, z, high, 0, -1, 1, 60, way, 0, 1, 0]; // (120 m of it, running along x)
const post = (x, z, high, half) => [x, z, 0, 0, -2, high, half, 0.5, 0.5, 0.5, 0];

test('the rows are slopes, there and back', () => {
  for (const s of [0.01, 0.1, 0.5, 2]) assert.ok(Math.abs(rowSlope(slopeRow(s)) - s) < 1e-6);
  assert.ok(slopeRow(4) < MH + 1);
});

test('a tree stands in the mirror as high as a flat sheet shows it, and tapers to its top', () => {
  const { n, at } = laid([bank(58, 0.4), tree(0, 60, 15)]);
  assert.equal(n, 2);
  const s = (y) => (EYE + y) / 60; // (what stands y m over the water, 60 m off)
  assert.ok(at(0, s(8)) > 0.8, 'its crown');
  assert.ok(at(0, s(17.5)) < 0.1, 'sky over it');
  assert.ok(at(0.2, s(8)) < 0.01, 'and beside it');
  const wide = (y) => { let w = 0; for (let k = -40; k <= 40; k++) w += at(k * 0.004, s(y)); return w; };
  assert.ok(wide(12.5) < wide(5) * 0.6, 'a spire: narrower the higher');
  assert.ok(wide(2) < wide(5) * 0.5, 'and under its crown only the trunk');
});

test('no cliffs: down the side of a tree no texel goes from all to nothing', () => {
  const { at } = laid([bank(38), tree(0, 40, 15)]);
  const step = MIRROR_SPAN / MW;
  for (const y of [6, 8, 10, 12]) {
    let most = 0;
    for (let k = 3; k < 40; k++) most = Math.max(most, Math.abs(at(k * step, (EYE + y) / 40) - at((k + 1) * step, (EYE + y) / 40)));
    assert.ok(most < 0.75, `${y} m up: ${most}`);
  }
});

test('the nearer hides the further, and only from the water before it', () => {
  const { at } = laid([bank(38, 0.5), bank(78, 4), tree(0, 80, 20)]);
  assert.ok(at(0, 3.2 / 38, 1) > 0, 'the near bank');
  assert.ok(at(0, 6 / 78, 3) > 0.9, 'the far one, in the water beyond the near one');
  assert.ok(laid([tree(0, 80, 20)]).n === 0, 'a tree with no water before it is not painted');
});

test('a bank is a line: each direction meets it where it runs', () => {
  const { at, gap } = laid([bank(40)]);
  for (const a of [0, 0.5, -0.8]) {
    const d = 40 / Math.cos(a);
    assert.ok(at(a, (EYE + 0.5) / d) > 0.9, `${a}`);
    assert.ok(at(a, (EYE + 1.4) / d) < 0.1, `over it, ${a}`);
    assert.ok(Math.abs(gap(a, 0.3) - 3 / d / 0.3) < 0.05, 'how far off the water is, of how far the shore is');
    assert.ok(gap(a, 3.1 / d) > 0.9, 'at its foot: all the way');
  }
  assert.equal(laid([bank(40, 1, 1)]).n, 0, 'and from behind it there is none');
});

test('a reed is a hair and a sail comes to a point', () => {
  const reed = laid([post(0, 10, 2, 0.02)]);
  assert.ok(reed.at(0, 0.4) > 0.1 && reed.at(0, 0.4) + reed.at(0.006, 0.4) + reed.at(-0.006, 0.4) < 0.9);
  const sail = laid([post(0, 20, 6, -1.5)]);
  assert.ok(sail.at(0.05, 3.5 / 20) > 0.9 && sail.at(0.05, 8 / 20) < 0.1 && sail.at(0, 7.5 / 20) > 0.3);
});

test('turning the camera does not resample the trees, and a step to the side moves them smoothly', () => {
  const things = [bank(58), tree(5, 60, 15)];
  const a = laid(things, 0);
  const b = laid(things, 0.2);
  const step = MIRROR_SPAN / MW;
  for (let k = 5; k < 30; k++) for (const s of [0.1, 0.2]) assert.ok(Math.abs(a.at(k * step, s) - b.at(k * step, s)) < 0.02);
  // a frame of riding (0.27 m): 60 m off that is under a texel, so no texel may jump by more than its neighbours differ
  const c = laid(things, 0, 0.27);
  let worst = 0;
  for (let k = 5; k < 40; k++) for (const s of [0.1, 0.15, 0.2]) {
    const own = [-1, 0, 1].map((o) => a.at((k + o) * step, s));
    const was = c.at(k * step, s);
    worst = Math.max(worst, was - Math.max(...own), Math.min(...own) - was);
  }
  assert.ok(worst < 0.12, `${worst}`);
});

test("a shape is every size of its picture, its cover kept, and where each row begins and ends", () => {
  const px = new Float32Array(SW * SH * 4);
  for (let j = 0; j < SH; j++) for (let i = 8; i < 24; i++) px.set([0.04, 0.09, 0.01, 1], (j * SW + i) * 4);
  const levels = shapeOf(px);
  assert.equal(levels[0][(5 * SW + 10) * 4 + 1], 77, 'the root of the light');
  const n = levels[0].length - SH * 2;
  assert.deepEqual([levels[0][n], levels[0][n + 1]], [8, 24]);
  assert.equal(levels[5][3], 128, 'a texel across: half of it covered');
  assert.equal(STRIDE, tree(0, 0, 1).length);
});

test("the water's depth is the bed's (land.js groundHeight)", async () => {
  const { groundHeight, waterAt, trailX } = await import('../src/world/land.js');
  let seen = 0;
  for (const z of [2000, 3560, 3700]) {
    for (let d = 0; d < 60; d += 1.5) {
      const w = {};
      const x = trailX(z) + d;
      const sd = waterAt(x, z, w);
      if (!(sd < -0.5) || w.isle) continue;
      seen++;
      assert.ok(Math.abs(w.level - groundHeight(x, z) - waterDepth(sd, w)) < 0.02, `z ${z}, ${d} m left`);
    }
  }
  assert.ok(seen > 20);
});

test('ripples: a slope with no lean of its own, its spread 1', () => {
  const d = rippleTexture().image.data;
  for (const c of [0, 1]) {
    let sum = 0;
    for (let i = c; i < d.length; i += 4) sum += d[i];
    assert.ok(Math.abs(sum / (RIPPLE_N * RIPPLE_N) - 127.5) < 1.5);
  }
  let v = 0;
  for (let i = 0; i < d.length; i += 4) v += (((d[i] - 127.5) / 127.5) * RIPPLE_RANGE) ** 2 + (((d[i + 1] - 127.5) / 127.5) * RIPPLE_RANGE) ** 2;
  assert.ok(Math.abs(v / (2 * RIPPLE_N * RIPPLE_N) - 1) < 0.1, `spread ${v / (2 * RIPPLE_N * RIPPLE_N)}`);
});

test('the classic water declares every uniform its shader is given (one missing: no water at all there)', () => {
  // (in its own process: LOOK2 is off in Node unless asked for before the first import)
  const src = `const { makeWaterMaterial } = await import('./src/world/water.js');
    for (const big of [false, true]) {
      const { uniforms, fragmentShader: f, vertexShader: v } = makeWaterMaterial(big);
      if (!uniforms.tMirror) throw new Error('not the mirror water');
      for (const k of Object.keys(uniforms)) if (/^[tu][A-Z]/.test(k) && !new RegExp('uniform \\\\w+ ' + k + ';').test(v + f)) throw new Error(k + ' is not declared');
    }`;
  const { status, stderr } = spawnSync(process.execPath, ['--input-type=module', '-e', src], { cwd: new URL('..', import.meta.url), env: { ...process.env, CLEARLIGHT: '1', LOOK2: '1' }, encoding: 'utf8' });
  assert.equal(status, 0, stderr);
});

test('the light shafts know what is over the horizon, whichever way v runs (util.js skyRow)', async () => {
  const THREE = await import('three');
  const { skyRow } = await import('../src/util.js');
  const cam = new THREE.PerspectiveCamera(62, 844 / 390, 0.1, 1000);
  cam.position.set(3, 40, 7);
  for (const [to, roll] of [[[30, 30, 60], 0], [[-20, 47, 9], 0.2], [[3.5, 10, 12], -0.1]]) {
    cam.lookAt(...to);
    cam.rotateZ(roll);
    cam.updateMatrixWorld(true);
    const up = skyRow(cam, new THREE.Vector3());
    const down = skyRow(cam, new THREE.Vector3(), true);
    for (const [u, v] of [[0.1, 0.2], [0.5, 0.5], [0.9, 0.85]]) {
      const ray = new THREE.Vector3(u * 2 - 1, v * 2 - 1, 0.5).unproject(cam).sub(cam.position);
      const y = ray.y / -ray.clone().transformDirection(cam.matrixWorldInverse).z / ray.length(); // (metres up per metre ahead)
      assert.ok(Math.abs(up.dot(new THREE.Vector3(u, v, 1)) - y) < 1e-5);
      assert.ok(Math.abs(down.dot(new THREE.Vector3(u, 1 - v, 1)) - y) < 1e-5);
    }
  }
});
