// The two ways the prototype culls the grass, in plain JavaScript (no three.js, no DOM; tests/webgpuproto.test.mjs):
//   cellCull      path A, the game's own method (src/world/groundcover.js GroundCover.update / _viewMoved / Layer.push):
//                 a sphere per 12 m cell with a margin for the camera's next 2.5 m and 9 degrees, a ranked plant's leading
//                 share by the cell's nearest distance, rebuilt only when the camera has moved or turned that far.
//   bladeVisible  path B's test, per blade, exactly what the compute shader in gpu.js does (frustum planes against the blade's
//                 bounding sphere, and the blade's own ranked range), in float32 (Math.fround) so a CPU count can be held
//                 against the GPU's. cullReference counts it over every blade.
// The frustum planes come from frustumPlanes (the same rows THREE.Frustum.setFromProjectionMatrix takes).
import { CELL } from './grassfield.js';

export const CULL_TURN = (9 * Math.PI) / 180; // (groundcover.js)
export const CULL_SLACK = (0.5 * Math.PI) / 180;
export const CULL_MOVE = 2.5;
export const CULL_TURN_SIN = Math.sin(CULL_TURN);
export const RANK_NEAR = 0.5;
export const CARD_HALF = 0.58; // a cross card's half width in its 1 m box: 0.5 plus the planes' 0.08 offset
const f = Math.fround;

/**
 * Six planes [a, b, c, d] (inside: a x + b y + c z + d >= 0, normalised) from a column-major 4x4 view-projection matrix `m`.
 * `zeroToOne`: WebGPU's clip depth 0..w (the near plane is row 2), else WebGL's -w..w (row 3 + row 2).
 */
export function frustumPlanes(m, zeroToOne = true) {
  const r = (i) => [m[i], m[4 + i], m[8 + i], m[12 + i]];
  const [r0, r1, r2, r3] = [r(0), r(1), r(2), r(3)];
  const add = (a, b, s) => a.map((x, i) => x + s * b[i]);
  // (three's order: right, left, bottom, top, far, near)
  const planes = [add(r3, r0, -1), add(r3, r0, 1), add(r3, r1, 1), add(r3, r1, -1), add(r3, r2, -1), zeroToOne ? r2.slice() : add(r3, r2, 1)];
  return planes.map((p) => {
    const l = Math.hypot(p[0], p[1], p[2]);
    return p.map((x) => x / l);
  });
}

/** Does a sphere (cx, cy, cz, radius) touch the frustum? (as THREE.Frustum.intersectsSphere) */
export function sphereIn(planes, cx, cy, cz, radius) {
  for (const p of planes) if (p[0] * cx + p[1] * cy + p[2] * cz + p[3] < -radius) return false;
  return true;
}

/**
 * Path B's test for blade `i` of `compact` (grassfield.js packCompact: x, y, z, yaw, sx, sy, rgb, rank), all in float32 as the
 * shader does it. `planes` as uploaded (float32), `cam` [x, y, z], `reach` the layer's range (High 64 m).
 */
export function bladeVisible(compact, i, planes, cam, reach) {
  const o = i * 8;
  const x = compact[o];
  const y = compact[o + 1];
  const z = compact[o + 2];
  const sx = compact[o + 4];
  const sy = compact[o + 5];
  const rank = compact[o + 7];
  const dx = f(x - cam[0]);
  const dz = f(z - cam[2]);
  const dist = f(Math.sqrt(f(f(dx * dx) + f(dz * dz))));
  const r = f(f(reach) * f(RANK_NEAR + f(f(1 - RANK_NEAR) * rank)));
  if (!(dist < f(r * f(0.98)))) return false;
  const half = f(sy * f(0.5));
  const cy = f(y + half);
  const rad = f(Math.sqrt(f(f(f(sx * f(CARD_HALF)) ** 2) + f(half * half))));
  for (const p of planes) {
    const s = f(f(f(f(p[0] * x) + f(p[1] * cy)) + f(p[2] * z)) + p[3]);
    if (s < -rad) return false;
  }
  return true;
}

/** Path B's count on the CPU: every blade through bladeVisible. Returns { n, ids } (ids only with `withIds`). */
export function cullReference(compact, n, planes, cam, reach, withIds = false) {
  const p32 = planes.map((p) => p.map(f));
  const c32 = cam.map(f);
  const ids = withIds ? [] : null;
  let count = 0;
  for (let i = 0; i < n; i++) {
    if (bladeVisible(compact, i, p32, c32, reach)) {
      count++;
      if (ids) ids.push(i);
    }
  }
  return { n: count, ids };
}

/**
 * Path A, the game's cull of a grass layer: which leading share of each cell's blades go into the instance buffer.
 * `field` grassStretch's (cells with cx, cz, cy, first, n), `cam` [x, y, z], `planes` the camera's frustum, `reach` 64 on High.
 * Returns spans [[first, count], ...] in the order the game pushes them (by cell, the visible pass; grass casts no shadow).
 */
export function cellCull(field, cam, planes, reach) {
  const [px, , pz] = cam;
  const ccx = Math.floor(px / CELL);
  const ccz = Math.floor(pz / CELL);
  const R = Math.ceil(reach / CELL) + 1;
  const spans = [];
  for (const c of field.cells) {
    const dx = c.cx - ccx;
    const dz = c.cz - ccz;
    if (Math.abs(dx) > R || Math.abs(dz) > R || !c.n) continue;
    const mx = (c.cx + 0.5) * CELL;
    const mz = (c.cz + 0.5) * CELL;
    const dist = Math.hypot(mx - px, mz - pz);
    if (!sphereIn(planes, mx, c.cy + 1, mz, CELL * 0.71 + 2 + CULL_MOVE + dist * CULL_TURN_SIN)) continue;
    if (dist >= reach + CELL) continue;
    const nearest = Math.max(0, dist - CELL * 0.71 - CULL_MOVE);
    const frac = Math.min(1, Math.max(0, 1 - (nearest / reach - RANK_NEAR) / (1 - RANK_NEAR)));
    const room = Math.ceil(c.n * frac);
    if (room > 0) spans.push([c.first, room]);
  }
  return spans;
}

/** The game's _viewMoved: rebuild when the camera has moved CULL_MOVE, turned CULL_TURN (less the slack) or changed cell. */
export class ViewWatch {
  constructor() {
    this.pos = [NaN, 0, 0];
    this.quat = [0, 0, 0, 1];
    this.cell = '';
  }
  /** `pos` [x, y, z], `quat` [x, y, z, w]; true when the buffers must be culled again (and remembers this view). */
  moved(pos, quat, force = false) {
    const cell = Math.floor(pos[0] / CELL) + ',' + Math.floor(pos[2] / CELL);
    const d = Math.abs(quat[0] * this.quat[0] + quat[1] * this.quat[1] + quat[2] * this.quat[2] + quat[3] * this.quat[3]);
    const turned = 2 * Math.acos(Math.min(1, d)); // (THREE.Quaternion.angleTo)
    const far = (pos[0] - this.pos[0]) ** 2 + (pos[1] - this.pos[1]) ** 2 + (pos[2] - this.pos[2]) ** 2;
    if (!force && cell === this.cell && turned < CULL_TURN - CULL_SLACK && far < CULL_MOVE * CULL_MOVE) return false;
    this.pos = pos.slice();
    this.quat = quat.slice();
    this.cell = cell;
    return true;
  }
}

/** The rank of each blade, as the game's Layer.push gives it: 1 - (k + 0.5) / n for the k-th of a cell's n. */
export function ranks(field) {
  const out = new Float32Array(field.n);
  for (const c of field.cells) for (let k = 0; k < c.n; k++) out[c.first + k] = 1 - (k + 0.5) / c.n;
  return out;
}

/** Statistics a span list stands for: instances and the floats copied (16 matrix + 3 colour + 1 rank a blade, as the game). */
export function spanStats(spans) {
  let n = 0;
  for (const [, k] of spans) n += k;
  return { n, floats: n * 20 };
}
