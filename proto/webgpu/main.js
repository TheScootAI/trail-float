// The WebGPU grass prototype (docs/features/webgpu-proto.md). Not part of the game: nothing in src/ imports this.
// Draws the game's own grass (grassfield.js, the port of groundcover.js's grass) along a 300 m meadow stretch two ways:
// Both paths run on WebGPURenderer: the comparison is of the culling method only, not of WebGL against WebGPU.
//   A  the game's way today: the CPU culls 12 m cells (grasscull.js cellCull, with the game's margins), copies the visible
//      blades' matrices, tints and ranks into instance buffers and uploads them, only when the camera has moved or turned
//      enough (ViewWatch), then draws them with one instanced draw.
//   B  GPU-driven: every blade sits in a storage buffer once. Each frame a compute pass zeroes the indirect draw's
//      arguments, a second culls every blade (frustum + the blade's own ranked range, grasscull.js bladeVisible is the same
//      test) and appends the survivors' ids with an atomic counter that IS the draw's instance count; the draw is
//      drawIndexedIndirect, so the CPU never learns the count (it is read back twice a second only for the readout).
// URL: ?mode=A|B ?count=game|100000|500000|1000000 ?still (camera parked) ?z=<metres> ?frames=<n> (stop after n, for tools)
// A count button reloads the page with ?count= (everything of the last count let go: a 1M field is about 100 MB of arrays,
// and three keeps a storage buffer's GPU copy until the page goes); each path's buffers are built the first time it is shown.
import * as THREE from 'three/webgpu';
import { Fn, If, storage, uniform, uniformArray, instanceIndex, positionLocal, cameraPosition, uv, texture, vec2, vec3, vec4, float, uint, smoothstep, mix, sin, cos, varyingProperty, attribute, atomicAdd, length, floor, mod, dot, mat4, distance } from 'three/tsl';
import { trailX, groundHeight } from '../../src/world/land.js';
import { grassStretch, densify, packCompact, HIGH } from './grassfield.js';
import { cellCull, cullReference, frustumPlanes, ViewWatch, ranks, spanStats, RANK_NEAR, CARD_HALF } from './grasscull.js';
import cardUrl from '../../public/assets/grass_card.webp?url';

const params = new URLSearchParams(location.search);
const Z0 = 350; // the stretch: the meadow at z 496 and the forest edges either side (High: about 25,000 blades)
const Z1 = 650;
const REACH = HIGH.coverRange; // 64 m, the grass layer's range on High
const SPEED = 7; // m/s along the trail (about 15 mph)
const el = (id) => document.getElementById(id);
const statsEl = el('stats');

const state = {
  mode: params.get('mode') === 'A' ? 'A' : 'B',
  count: params.get('count') || 'game',
  moving: !params.has('still'),
  s: +(params.get('z') || 400),
  frames: +(params.get('frames') || 0),
};

const renderer = new THREE.WebGPURenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.5)); // (the game's High cap)
renderer.setSize(innerWidth, innerHeight);
renderer.info.autoReset = false;
document.body.prepend(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9cc3e4);
scene.fog = null;
const camera = new THREE.PerspectiveCamera(58, innerWidth / innerHeight, 0.12, 1600);
addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
});

/** The game's grass card: three crossed 1 x 1 m quads, pivot at the base (groundcover.js crossCardGeometry(3)). */
function cardGeometry() {
  const pos = [];
  const uvs = [];
  const idx = [];
  for (let p = 0; p < 3; p++) {
    const a = (p / 3) * Math.PI + 0.3;
    const cx = Math.cos(a) * 0.5;
    const cz = Math.sin(a) * 0.5;
    const ox = Math.cos(a + 1.57) * 0.08 * (p - 1);
    const oz = Math.sin(a + 1.57) * 0.08 * (p - 1);
    const b = pos.length / 3;
    pos.push(-cx + ox, 0, -cz + oz, cx + ox, 0, cz + oz, cx + ox, 1, cz + oz, -cx + ox, 1, -cz + oz);
    uvs.push(0, 0, 1, 0, 1, 1, 0, 1);
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  return { pos: new Float32Array(pos), uvs: new Float32Array(uvs), idx };
}
const CARD = cardGeometry();
const INDEX_COUNT = CARD.idx.length;

const map = new THREE.TextureLoader().load(cardUrl);
map.colorSpace = THREE.SRGBColorSpace;

/** One look for both paths: the card texture, the blade's tint, darker at the base (as the game's card shader); unlit. */
function grassMaterial(positionFn) {
  const mat = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
  mat.alphaTest = 0.32;
  const vTint = varyingProperty('vec3', 'vTint');
  mat.positionNode = positionFn(vTint);
  const t = texture(map, uv());
  mat.colorNode = vec4(t.rgb.mul(vTint).mul(mix(float(0.5), float(1), smoothstep(0, 0.6, uv().y))).mul(0.85), t.a);
  return mat;
}
/** The game's shrink at the edge of a ranked plant's own range (groundcover.js SHRINK_PARS owShrink with OW_RANKED). */
const shrinkAt = (origin, rank) => {
  const r = float(REACH).mul(mix(float(RANK_NEAR), float(1), rank));
  return float(1).sub(smoothstep(r.mul(0.8), r.mul(0.98), distance(origin.xz, cameraPosition.xz)));
};

// ---------------------------------------------------------------------------------------------------------------
let field = null; // grassStretch / densify
let A = null;
let B = null;

function baseGeometry(Type = THREE.BufferGeometry) {
  const g = new Type();
  g.setAttribute('position', new THREE.BufferAttribute(CARD.pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(CARD.uvs, 2));
  g.setIndex(CARD.idx);
  return g;
}

/** Path A: the instance buffers the game keeps (matrix 16 floats, tint 3 and rank 1 a blade), filled by the CPU. */
function buildA() {
  const n = field.n;
  const g = baseGeometry(THREE.InstancedBufferGeometry);
  const ib = new THREE.InstancedInterleavedBuffer(new Float32Array(n * 16), 16);
  ib.setUsage(THREE.DynamicDrawUsage);
  for (let c = 0; c < 4; c++) g.setAttribute('iM' + c, new THREE.InterleavedBufferAttribute(ib, 4, c * 4));
  const cr = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4);
  cr.setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('iCR', cr);
  g.instanceCount = 0;
  const mat = grassMaterial((vTint) =>
    Fn(() => {
      const m = mat4(attribute('iM0', 'vec4'), attribute('iM1', 'vec4'), attribute('iM2', 'vec4'), attribute('iM3', 'vec4'));
      const c = attribute('iCR', 'vec4');
      const origin = attribute('iM3', 'vec4').xyz;
      vTint.assign(c.xyz);
      return m.mul(vec4(positionLocal.mul(shrinkAt(origin, c.w)), 1)).xyz;
    })(),
  );
  const mesh = new THREE.Mesh(g, mat);
  mesh.frustumCulled = false;
  const rk = ranks(field);
  return { mesh, g, ib, cr, rk, watch: new ViewWatch(), n: 0, rebuilds: 0, floats: 0, lastMs: 0, sumMs: 0 };
}

/** The game's per-frame step for a layer: cull the cells and copy their leading blades, only if the view moved. */
function stepA(force = false) {
  const p = camera.position;
  const q = camera.quaternion;
  if (!A.watch.moved([p.x, p.y, p.z], [q.x, q.y, q.z, q.w], force)) return 0;
  const t0 = performance.now();
  const spans = cellCull(field, [p.x, p.y, p.z], planesNow(), REACH);
  const mats = A.ib.array;
  const cr = A.cr.array;
  let n = 0;
  for (const [first, k] of spans) {
    mats.set(field.mats.subarray(first * 16, (first + k) * 16), n * 16); // (Layer.push: one copy a cell)
    for (let j = 0; j < k; j++) {
      cr[(n + j) * 4] = field.cols[(first + j) * 3];
      cr[(n + j) * 4 + 1] = field.cols[(first + j) * 3 + 1];
      cr[(n + j) * 4 + 2] = field.cols[(first + j) * 3 + 2];
      cr[(n + j) * 4 + 3] = A.rk[first + j];
    }
    n += k;
  }
  // (Layer.end: upload only the used part)
  A.ib.clearUpdateRanges();
  A.ib.addUpdateRange(0, n * 16);
  A.ib.needsUpdate = true;
  A.cr.clearUpdateRanges();
  A.cr.addUpdateRange(0, n * 4);
  A.cr.needsUpdate = true;
  A.g.instanceCount = n;
  A.n = n;
  A.rebuilds++;
  A.floats = spanStats(spans).floats;
  A.lastMs = performance.now() - t0; // (the cull and the copy; the upload itself happens in render)
  A.sumMs += A.lastMs;
  return A.lastMs;
}

/** Path B: all blades in a storage buffer (8 floats each), a visible-id list and the indirect draw's five arguments. */
function buildB() {
  const n = field.n;
  const compact = packCompact(field);
  const instAttr = new THREE.StorageBufferAttribute(compact, 4);
  const visAttr = new THREE.StorageBufferAttribute(new Uint32Array(n), 1);
  const argsAttr = new THREE.IndirectStorageBufferAttribute(new Uint32Array([INDEX_COUNT, 0, 0, 0, 0]), 5);
  const uPlanes = uniformArray([0, 1, 2, 3, 4, 5].map(() => new THREE.Vector4()), 'vec4');
  const uCam = uniform(new THREE.Vector3());

  const argsW = storage(argsAttr, 'uint', 5);
  const reset = Fn(() => {
    argsW.element(0).assign(uint(INDEX_COUNT)); // indexCount
    argsW.element(1).assign(uint(0)); // instanceCount: the cull below counts up from 0
    argsW.element(2).assign(uint(0)); // firstIndex
    argsW.element(3).assign(uint(0)); // baseVertex
    argsW.element(4).assign(uint(0)); // firstInstance
  })().compute(1);

  const instC = storage(instAttr, 'vec4', n * 2).toReadOnly();
  const visW = storage(visAttr, 'uint', n);
  const argsA = storage(argsAttr, 'uint', 5).toAtomic();
  const cull = Fn(() => {
    const i = instanceIndex;
    const a = instC.element(i.mul(2));
    const b = instC.element(i.mul(2).add(1));
    // the blade's own ranked range (the shrink reaches 0 at 0.98 of it), then its bounding sphere against the six planes
    const r = float(REACH).mul(mix(float(RANK_NEAR), float(1), b.w));
    const ok = length(a.xz.sub(uCam.xz)).lessThan(r.mul(0.98)).toVar();
    const half = b.y.mul(0.5);
    const centre = vec3(a.x, a.y.add(half), a.z);
    const rad = length(vec2(b.x.mul(CARD_HALF), half));
    for (let k = 0; k < 6; k++) {
      const p = uPlanes.element(k);
      ok.assign(ok.and(dot(p.xyz, centre).add(p.w).greaterThanEqual(rad.negate())));
    }
    If(ok, () => {
      const slot = atomicAdd(argsA.element(1), uint(1)); // (the old value: this blade's place in the list)
      visW.element(slot).assign(i);
    });
  })().compute(n);

  const instR = storage(instAttr, 'vec4', n * 2).toReadOnly();
  const visR = storage(visAttr, 'uint', n).toReadOnly();
  const g = baseGeometry();
  g.setIndirect(argsAttr);
  const mat = grassMaterial((vTint) =>
    Fn(() => {
      const id = visR.element(instanceIndex);
      const a = instR.element(id.mul(2));
      const b = instR.element(id.mul(2).add(1));
      const p = positionLocal.mul(shrinkAt(a.xyz, b.w));
      const c = cos(a.w);
      const s = sin(a.w);
      const lx = p.x.mul(b.x);
      const lz = p.z.mul(b.x);
      const rgb = b.z;
      vTint.assign(vec3(floor(rgb.div(65536)), mod(floor(rgb.div(256)), 256), mod(rgb, 256)).div(100));
      // (as THREE.Matrix4.compose with a yaw: column 0 = (c, 0, -s) * width, column 2 = (s, 0, c) * width)
      return vec3(c.mul(lx).add(s.mul(lz)), p.y.mul(b.y), c.mul(lz).sub(s.mul(lx))).add(a.xyz);
    })(),
  );
  const mesh = new THREE.Mesh(g, mat);
  mesh.frustumCulled = false;
  return { mesh, g, compact, argsAttr, reset, cull, uPlanes, uCam, gpuCount: null, readAt: 0, reading: false };
}

function stepB() {
  const planes = planesNow();
  planes.forEach((p, k) => B.uPlanes.array[k].set(p[0], p[1], p[2], p[3]));
  B.uCam.value.copy(camera.position);
  renderer.compute(B.reset);
  renderer.compute(B.cull);
}

function readCountB() {
  if (!B || B.reading) return;
  B.reading = true;
  renderer
    .getArrayBufferAsync(B.argsAttr)
    .then((buf) => (B.gpuCount = new Uint32Array(buf)[1]))
    .catch(() => {})
    .finally(() => B && (B.reading = false));
}

let planesCache = null;
function planesNow() {
  if (planesCache) return planesCache;
  camera.updateMatrixWorld();
  const vp = new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  planesCache = frustumPlanes(vp.elements, renderer.coordinateSystem === THREE.WebGPUCoordinateSystem);
  return planesCache;
}

// ---------------------------------------------------------------------------------------------------------------
/** The ground the grass stands on, for context: land.js groundHeight on a 2 m grid, the tread darker. */
function ground() {
  const W = 76;
  const step = 2;
  const nx = (2 * W) / step + 1;
  const nz = (Z1 - Z0 + 40) / step + 1;
  const pos = new Float32Array(nx * nz * 3);
  const col = new Float32Array(nx * nz * 3);
  for (let j = 0; j < nz; j++) {
    const z = Z0 - 20 + j * step;
    const tx = trailX(z);
    for (let i = 0; i < nx; i++) {
      const x = tx - W + i * step;
      const o = (j * nx + i) * 3;
      pos.set([x, groundHeight(x, z) - 0.02, z], o);
      const tread = Math.abs(x - tx) < 1.1;
      col.set(tread ? [0.36, 0.27, 0.18] : [0.2, 0.27, 0.1], o);
    }
  }
  const idx = [];
  for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const a = j * nx + i;
    idx.push(a, a + nx, a + 1, a + 1, a + nx, a + nx + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setIndex(idx);
  const m = new THREE.Mesh(g, new THREE.MeshBasicNodeMaterial({ vertexColors: true }));
  m.frustumCulled = false;
  return m;
}

/** The chase camera: 3.6 m behind and 1.9 m over a rider on the trail at s, looking 10 m up it. */
function placeCamera(s) {
  const z = s - 3.6;
  camera.position.set(trailX(z), groundHeight(trailX(z), z) + 1.9, z);
  const lz = s + 10;
  camera.lookAt(trailX(lz), groundHeight(trailX(lz), lz) + 0.6, lz);
  camera.updateMatrixWorld();
  planesCache = null;
}

// ---------------------------------------------------------------------------------------------------------------
const base = grassStretch(Z0, Z1);
const gpuTimer = new THREE.GPUTimer(renderer);
const T = { cpu: 0, gpu: null, gpuOk: null, frames: 0, last: performance.now(), fps: 0, fpsN: 0, fpsT: performance.now() };

function setCount(c) {
  state.count = c;
  field = c === 'game' ? base : densify(base, +c);
  setMode(state.mode);
  syncButtons();
}
function setMode(m) {
  state.mode = webgpu ? m : 'A';
  if (state.mode === 'A' && !A) A = buildA();
  if (state.mode === 'B' && !B) B = buildB();
  if (A) scene.remove(A.mesh);
  if (B) scene.remove(B.mesh);
  scene.add(state.mode === 'A' ? A.mesh : B.mesh);
  if (state.mode === 'A') stepA(true);
  T.cpu = 0;
  T.gpu = null;
  syncButtons();
}
function syncButtons() {
  for (const b of document.querySelectorAll('[data-mode]')) {
    b.classList.toggle('sel', b.dataset.mode === state.mode);
    b.disabled = b.dataset.mode === 'B' && !webgpu;
  }
  for (const b of document.querySelectorAll('[data-count]')) b.classList.toggle('sel', b.dataset.count === state.count);
  el('move').textContent = state.moving ? 'Pause ride' : 'Ride on';
}

let webgpu = false;
async function start() {
  await renderer.init();
  webgpu = !!renderer.backend.isWebGPUBackend; // (WebGPURenderer falls back to WebGL 2 without a word: then B is off)
  scene.add(ground());
  placeCamera(state.s);
  setCount(state.count);
  document.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => setMode(b.dataset.mode)));
  document.querySelectorAll('[data-count]').forEach((b) =>
    b.addEventListener('click', () => {
      if (b.dataset.count === state.count) return;
      statsEl.textContent = 'building ' + b.dataset.count + '…';
      const u = new URLSearchParams(location.search);
      u.set('count', b.dataset.count);
      u.set('mode', state.mode);
      location.search = u.toString();
    }),
  );
  el('move').addEventListener('click', () => ((state.moving = !state.moving), syncButtons()));
  el('hide').addEventListener('click', () => el('ui').classList.toggle('min'));
  renderer.setAnimationLoop(frame);
}

let lastT = performance.now();
function frame() {
  const now = performance.now();
  const dt = Math.min(0.1, (now - lastT) / 1000);
  lastT = now;
  T.fpsN++;
  if (now - T.fpsT >= 500) {
    T.fps = (T.fpsN * 1000) / (now - T.fpsT);
    T.fpsN = 0;
    T.fpsT = now;
  }
  if (state.moving) {
    state.s += SPEED * dt;
    if (state.s > Z1 - 20) state.s = Z0 + 30;
  }
  placeCamera(state.s);
  renderer.info.reset();
  const t0 = performance.now();
  const timing = T.gpuOk !== false && !state.frames;
  if (timing) gpuTimer.begin();
  if (state.mode === 'A') stepA();
  else stepB();
  renderer.render(scene, camera);
  const res = timing ? gpuTimer.end() : null;
  const cpu = performance.now() - t0;
  T.cpu = T.cpu ? T.cpu * 0.9 + cpu * 0.1 : cpu;
  if (res)
    res.then((r) => {
      if (r === null) return void (T.gpuOk = false);
      T.gpuOk = true;
      T.gpu = T.gpu == null ? r.delta : T.gpu * 0.9 + r.delta * 0.1;
    });
  if (state.mode === 'B' && now - (B.readAt || 0) > 500) {
    B.readAt = now;
    readCountB();
  }
  T.frames++;
  if (T.frames % 10 === 1) showStats();
  if (state.frames && T.frames >= state.frames) {
    renderer.setAnimationLoop(null);
    readCountB();
    window.__proto.ready = true;
  }
}

function showStats() {
  const drawn = state.mode === 'A' ? A.n : B.gpuCount;
  const lines = [
    `${webgpu ? 'WebGPU' : 'WebGL 2 fallback: no WebGPU here, B is off'}   ${T.fps.toFixed(0)} fps`,
    `blades ${field.n.toLocaleString()}${field.synthetic ? ` (synthetic: the game's x${field.synthetic})` : ' (the game\'s, High)'}`,
    `drawn  ${drawn == null ? '…' : drawn.toLocaleString()}${state.mode === 'A' ? '  (whole cells, with the margin)' : '  (read back from the GPU)'}`,
    `CPU    ${T.cpu.toFixed(2)} ms a frame (cull, upload, compute, render submit)`,
    `GPU    ${T.gpuOk === false ? 'n/a (no timestamp-query here)' : T.gpu == null ? '…' : T.gpu.toFixed(2) + ' ms a frame (compute + draw)'}`,
  ];
  if (state.mode === 'A') lines.push(`A      ${A.rebuilds} rebuilds, last ${A.lastMs.toFixed(2)} ms (mean ${(A.sumMs / Math.max(1, A.rebuilds)).toFixed(2)}), ${(A.floats * 4 / 1024).toFixed(0)} KB copied`);
  if (webgpu) lines.push('A and B both run on WebGPU here: this compares the culling, not WebGL against WebGPU');
  statsEl.textContent = lines.join('\n');
}

window.__proto = {
  ready: false,
  state,
  get webgpu() {
    return webgpu;
  },
  get field() {
    return { n: field.n, synthetic: field.synthetic || 0 };
  },
  get drawnA() {
    return A ? A.n : null;
  },
  get gpuCount() {
    return B ? B.gpuCount : null;
  },
  /** path B's count on the CPU for the current camera (grasscull.js cullReference: B's test, in float32) */
  reference() {
    const p = camera.position;
    return cullReference(B ? B.compact : packCompact(field), field.n, planesNow(), [p.x, p.y, p.z], REACH).n;
  },
  /** draw one frame now in mode m (for tools/: the loop may be stopped) and read B's count back */
  async still(m) {
    setMode(m);
    placeCamera(state.s);
    if (m === 'A') stepA(true);
    else stepB();
    renderer.render(scene, camera);
    if (m === 'B') {
      const buf = await renderer.getArrayBufferAsync(B.argsAttr);
      B.gpuCount = new Uint32Array(buf)[1];
    }
    return m === 'A' ? A.n : B.gpuCount;
  },
  stats: () => statsEl.textContent,
  gpu: () => ({ cpu: T.cpu, gpu: T.gpu, gpuOk: T.gpuOk, fps: T.fps }),
};

start().catch((e) => {
  statsEl.textContent = 'Could not start: ' + e.message;
  console.error(e);
});
