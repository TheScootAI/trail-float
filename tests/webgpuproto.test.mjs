// The WebGPU prototype's pure parts (proto/webgpu/, docs/features/webgpu-proto.md): the grass port draws the game's own
// grass (against cells dumped from the game itself), the compact form round-trips, the frustum is three's, and path A (the
// game's cell cull) never leaves out a blade path B's per-blade test keeps. The page itself (WebGPU) is not run here.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { grassCell, grassStretch, packCompact, packRgb, unpackRgb, densify, HIGH, CELL } from '../proto/webgpu/grassfield.js';
import { frustumPlanes, sphereIn, bladeVisible, cullReference, cellCull, ViewWatch, ranks, spanStats } from '../proto/webgpu/grasscull.js';

const FX = JSON.parse(readFileSync(new URL('./fixtures/webgpu-grass-cells.json', import.meta.url), 'utf8'));
const sum = (a) => {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * ((i % 7) + 1);
  return +s.toFixed(3);
};

test('the grass port is the game\'s grass: 144 cells dumped from the game (z 120 and z 500, High), every count and every number', () => {
  assert.equal(FX.q.coverDensity, HIGH.coverDensity);
  assert.equal(FX.q.grassKeep, HIGH.grassKeep);
  assert.equal(FX.q.vergeBias, HIGH.vergeBias);
  let blades = 0;
  for (const [cx, cz, n, ms, cs] of FX.cells) {
    const g = grassCell(cx, cz);
    assert.equal(g.n, n, `cell ${cx},${cz}: count`);
    assert.ok(Math.abs(sum(g.mats) - ms) < 1e-2 && Math.abs(sum(g.cols) - cs) < 1e-2, `cell ${cx},${cz}: the matrices and tints`);
    blades += n;
  }
  assert.ok(blades > 6000, 'a meadow and a forest stretch');
  for (const c of FX.full) {
    const g = grassCell(c.cx, c.cz);
    assert.deepEqual(Array.from(g.mats), c.mats, 'bit for bit');
    assert.deepEqual(Array.from(g.cols), c.cols);
  }
});

test('a stretch: cells cover the trail out to the reach, a cell\'s blades are contiguous, the compact form rebuilds the matrix', () => {
  const f = grassStretch(450, 510);
  assert.ok(f.n > 3000, 'the meadow at z 496');
  let o = 0;
  for (const c of f.cells) {
    assert.equal(c.first, o);
    o += c.n;
  }
  assert.equal(o, f.n);
  const k = packCompact(f);
  const rk = ranks(f);
  for (let i = 0; i < f.n; i += 7) {
    const [x, y, z, yaw, sx, sy, rgb, rank] = k.subarray(i * 8, i * 8 + 8);
    const m = f.mats.subarray(i * 16, i * 16 + 16);
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    const rebuilt = [c * sx, 0, -s * sx, 0, 0, sy, 0, 0, s * sx, 0, c * sx, 0, x, y, z, 1];
    for (let j = 0; j < 16; j++) assert.ok(Math.abs(rebuilt[j] - m[j]) < 1e-5, `blade ${i} element ${j}`);
    const [r, g, b] = unpackRgb(rgb);
    assert.ok(Math.abs(r - f.cols[i * 3]) <= 0.005 && Math.abs(g - f.cols[i * 3 + 1]) <= 0.005 && Math.abs(b - f.cols[i * 3 + 2]) <= 0.005, 'tint to 1/100');
    assert.equal(rank, rk[i]);
  }
  assert.equal(Math.fround(packRgb(2.55, 2.55, 2.55)), packRgb(2.55, 2.55, 2.55), 'exact in a float32');
});

test('frustumPlanes are THREE.Frustum\'s (WebGL and WebGPU depth); sphereIn is intersectsSphere', () => {
  for (const sys of [THREE.WebGLCoordinateSystem, THREE.WebGPUCoordinateSystem]) {
    const cam = new THREE.PerspectiveCamera(62, 844 / 390, 0.1, 900);
    cam.coordinateSystem = sys;
    cam.updateProjectionMatrix();
    cam.position.set(3, 2, 480);
    cam.lookAt(2, 1, 500);
    cam.updateMatrixWorld();
    const vp = new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    const fr = new THREE.Frustum().setFromProjectionMatrix(vp, sys);
    const planes = frustumPlanes(vp.elements, sys === THREE.WebGPUCoordinateSystem);
    fr.planes.forEach((p, i) => {
      const q = planes[i];
      assert.ok(Math.abs(p.normal.x - q[0]) + Math.abs(p.normal.y - q[1]) + Math.abs(p.normal.z - q[2]) + Math.abs(p.constant - q[3]) < 1e-6, `plane ${i}`);
    });
    const sph = new THREE.Sphere();
    for (let i = 0; i < 400; i++) {
      sph.center.set(-60 + (i % 20) * 6, (i % 3) - 1, 440 + Math.floor(i / 20) * 6);
      sph.radius = 0.5 + (i % 5);
      assert.equal(sphereIn(planes, sph.center.x, sph.center.y, sph.center.z, sph.radius), fr.intersectsSphere(sph));
    }
  }
});

test('path A (the game\'s cell cull) holds every blade path B keeps; B\'s count is far smaller; the view watch has the game\'s margins', () => {
  const f = grassStretch(420, 600);
  const k = packCompact(f);
  const cam = new THREE.PerspectiveCamera(62, 844 / 390, 0.1, 900);
  cam.coordinateSystem = THREE.WebGPUCoordinateSystem;
  cam.updateProjectionMatrix();
  for (const [x, z, tx, tz] of [[0, 470, 0, 490], [5, 500, -10, 530], [-20, 520, 30, 500]]) {
    cam.position.set(x, 1.6, z);
    cam.lookAt(tx, 0.8, tz);
    cam.updateMatrixWorld();
    const vp = new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    const planes = frustumPlanes(vp.elements, true);
    const pos = [cam.position.x, cam.position.y, cam.position.z];
    const spans = cellCull(f, pos, planes, HIGH.coverRange);
    const a = spanStats(spans);
    const inA = new Uint8Array(f.n);
    for (const [first, n] of spans) inA.fill(1, first, first + n);
    const b = cullReference(k, f.n, planes, pos, HIGH.coverRange, true);
    assert.ok(b.n > 200, 'B sees grass');
    for (const i of b.ids) assert.equal(inA[i], 1, `blade ${i} kept by B is in A's buffer`);
    assert.ok(a.n > b.n, `A ${a.n} holds more than B ${b.n} (the margins)`);
    assert.equal(a.floats, a.n * 20);
    // bladeVisible with float64 inputs agrees with the float32 reference on all but a handful at the boundary
    let diff = 0;
    for (let i = 0; i < f.n; i++) if (bladeVisible(k, i, planes, pos, HIGH.coverRange) !== (b.ids.includes(i))) diff++;
    assert.ok(diff <= 3, `${diff} on the boundary`);
  }
  const w = new ViewWatch();
  const q0 = [0, 0, 0, 1];
  assert.equal(w.moved([0.5, 1, 0.5], q0), true, 'the first view');
  assert.equal(w.moved([2, 1, 1.5], q0), false, '1.8 m: within CULL_MOVE');
  assert.equal(w.moved([3.2, 1, 0.5], q0), true, '2.7 m');
  const turn = (deg) => [0, Math.sin((deg * Math.PI) / 360), 0, Math.cos((deg * Math.PI) / 360)];
  assert.equal(w.moved([3.2, 1, 0.5], turn(8)), false, '8 degrees');
  assert.equal(w.moved([3.2, 1, 0.5], turn(9)), true, '9 degrees');
  assert.equal(w.moved([3.2, 1, 11.9], turn(9)), true, 'a new cell');
  assert.equal(CELL, 12);
});

test('the synthetic counts: the stretch\'s own blades and clones beside them, at least the target, deterministic', () => {
  const f = grassStretch(480, 520);
  const d = densify(f, 50000);
  assert.ok(d.n >= 50000 && d.synthetic >= 2);
  assert.equal(d.cells.length, f.cells.length);
  assert.deepEqual(Array.from(densify(f, 50000).mats.subarray(0, 64)), Array.from(d.mats.subarray(0, 64)));
  for (let i = 0; i < d.n; i += 101) {
    const p = Math.floor(i / d.synthetic) * d.synthetic; // (each blade is followed by its clones)
    for (const j of [0, 2, 5, 8, 10]) assert.ok(Math.abs(d.mats[i * 16 + j] - d.mats[p * 16 + j]) < 1e-6, 'same shape as its parent');
    assert.ok(Math.hypot(d.mats[i * 16 + 12] - d.mats[p * 16 + 12], d.mats[i * 16 + 14] - d.mats[p * 16 + 14]) <= 0.45 + 1e-4, 'beside it');
  }
});
