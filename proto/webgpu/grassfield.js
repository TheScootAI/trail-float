// The game's grass layer, without three.js: the grass-card loop of src/world/groundcover.js _genCell, ported line for line so
// the WebGPU prototype (proto/webgpu/) draws the game's own grass. Same cells (12 m), same seeds (rng 4242, vrng 5151), same
// spot / clear rules, same thinning (GRASS_THIN, GRASS_NEAR, grassKeep), same burn and mushroom-field cuts, the instance
// matrix composed as THREE.Matrix4.compose does it. The grass loop is the first thing in a cell that draws from rng, so the
// port can match the game exactly: tests/webgpuproto.test.mjs checks it against a fixture, and the page checks it against the
// game itself (?check). Not ported: the tutorial's field (never in the endless ride) and the trip twins (grass has none).
// Pure: no three.js, no DOM.
import { groundHeight, nearestTrail, treeDensity, granite, trailX, trailDX, waterAt, cabinDistance, signDistance, landmarkDistance, dirtDistance, TRAIL_HALF_WIDTH } from '../../src/world/land.js';
import { skillDistance } from '../../src/world/skillplan.js';
import { inBrush } from '../../src/world/brushplan.js';
import { burnAt } from '../../src/world/burnplan.js';
import { tripZone, fieldAt } from '../../src/world/tripplan.js';
import { rockDistance } from '../../src/world/slowplan.js';
import { sceneClear, sceneBare } from '../../src/world/sidetrailplan.js';
import { clamp, hash2i, makeRng, smoothstep } from '../../src/util.js';

export const CELL = 12; // (groundcover.js CELL)
const VERGE_BAND = 1.3;
const GRASS_THIN = [2.2, 7];
const GRASS_NEAR = 0.5;
const GRASS_GROW = 0.45;
const GRASS_GROW_H = 0.2;
const MUSH_REPLACE = 1;
/** main.js sets quality.vergeBias to this (0 with ?speedfx=0). */
export const VERGE_BIAS = 0.45;

/** The High preset's numbers the grass reads (src/quality.js PRESETS.high; vergeBias from main.js). */
export const HIGH = { coverDensity: 1, coverRange: 64, grassKeep: 0.25, vergeBias: VERGE_BIAS };

/**
 * One cell's grass, as the game makes it: { mats: Float32Array (16 a blade, column-major, as THREE.Matrix4.elements),
 * cols: Float32Array (rgb), n }. `q` the quality record (HIGH above, or the game's own).
 */
export function grassCell(cx, cz, q = HIGH) {
  const rng = makeRng(hash2i(cx, cz, 4242));
  const vrng = makeRng(hash2i(cx, cz, 5151));
  const x0 = cx * CELL;
  const z0 = cz * CELL;
  const d = q.coverDensity;
  const mats = [];
  const cols = [];
  const nt = { s: 0, d: 0 };
  const v = { x: 0, y: 0, z: 0 };
  const s = { x: 1, y: 1, z: 1 };
  let qy = 0; // the yaw quaternion (0, qy, 0, qw): THREE.Quaternion.setFromAxisAngle(UP, yaw)
  let qw = 1;
  const col = { r: 0, g: 0, b: 0 };

  const trip = tripZone(z0 + CELL / 2, CELL);
  const dens = treeDensity(x0 + CELL / 2, z0 + CELL / 2);
  const gran = granite(x0 + CELL / 2, z0 + CELL / 2);
  const open = (1 - dens) * (1 - 0.85 * gran);

  const bias = q.vergeBias || 0;
  const keep = clamp(q.grassKeep ?? 1, 0.05, 1);
  const near = Math.max(keep, q.grassNear ?? GRASS_NEAR);
  const thinNear = q.grassThin || GRASS_THIN;
  const [gw, gh] = q.grassGrow || [GRASS_GROW, GRASS_GROW_H];
  let thinned = false;
  let grow = 1;
  let growH = 1;
  const clear = (x, z, minTrail, thin = false) => {
    thinned = false;
    grow = growH = 1;
    nearestTrail(x, z, nt);
    const dd = dirtDistance(x, z, nt);
    if (dd < minTrail || waterAt(x, z) < 0.6 || cabinDistance(x, z) < 5.5) return null;
    if (Math.abs(nt.d) < 4 && signDistance(x, z) < 0.9) return null;
    if (landmarkDistance(x, z) < 0.6) return null;
    if (skillDistance(x, z) < 0.3) return null;
    if (inBrush(x, z)) return null;
    if (rockDistance(x, z) < 0.25) return null;
    if (sceneClear(x, z) < 1 && (!thin || sceneBare(x, z))) return null;
    if (thin && (keep < 1 || near < 1)) {
      const k = near - (near - keep) * smoothstep(thinNear[0], thinNear[1], dd);
      if (hash2i(Math.floor(x * 29), Math.floor(z * 29), 3301) / 4294967296 >= k) {
        thinned = true;
        v.x = x;
        v.y = 0;
        v.z = z;
        return v;
      }
      grow = k ** -gw;
      growH = k ** -gh;
    }
    v.x = x;
    v.y = groundHeight(x, z);
    v.z = z;
    return v;
  };
  const spot = (minTrail, verge = false, thin = false) => {
    let x = x0 + rng() * CELL;
    const z = z0 + rng() * CELL;
    if (verge && bias > 0 && vrng() < bias) {
      const dx = trailDX(z);
      const xv = trailX(z) + (vrng() < 0.5 ? -1 : 1) * (minTrail + 0.05 + vrng() * VERGE_BAND) * Math.sqrt(1 + dx * dx);
      if (xv >= x0 && xv < x0 + CELL) x = xv;
    }
    return clear(x, z, minTrail, thin);
  };
  const yaw = (a) => {
    const h = a / 2;
    qy = Math.sin(h);
    qw = Math.cos(h);
  };
  const tint = () => {
    const dry = rng();
    col.r = 0.3 + dry * 0.3;
    col.g = 0.46 + dry * 0.16;
    col.b = 0.1 + dry * 0.07;
    const k = 0.85 + rng() * 0.5;
    col.r *= k;
    col.g *= k;
    col.b *= k;
    return col;
  };
  const put = (c) => {
    if (thinned) return;
    if (grow !== 1) {
      s.x *= grow;
      s.y *= growH;
      s.z *= grow;
    }
    if (hash2i(Math.floor(v.x * 32), Math.floor(v.z * 32), 7718) / 4294967296 < burnAt(v.x, v.z)) return;
    if (trip && hash2i(Math.floor(v.x * 32), Math.floor(v.z * 32), 9917) / 4294967296 < MUSH_REPLACE * fieldAt(v.x, v.z)) return;
    // THREE.Matrix4.compose(v, q, s) with q = (0, qy, 0, qw)
    const y2 = qy + qy;
    const yy = qy * y2;
    const wy = qw * y2;
    mats.push((1 - yy) * s.x, 0, (0 - wy) * s.x, 0, 0, s.y, 0, 0, (0 + wy) * s.z, 0, (1 - yy) * s.z, 0, v.x, v.y, v.z, 1);
    cols.push(c.r, c.g, c.b);
  };

  // grass cards: thick in clearings and along the sunny trail verge, thin under canopy (groundcover.js, as it is)
  const nGrass = Math.round((26 + open * 300) * d);
  for (let i = 0; i < nGrass; i++) {
    if (!spot(TRAIL_HALF_WIDTH + 0.45, true, true)) continue;
    const ad = Math.abs(nt.d);
    const verge = 1 - smoothstep(1.3, 3.5, ad);
    if (rng() > 0.25 + open * 0.75 + verge * 0.3) continue;
    const h = (0.28 + rng() * 0.42) * (0.7 + open * 0.6) * (1 - verge * 0.35 * (ad < 1.4 ? 1 : 0));
    const w = 0.55 + rng() * 0.5;
    v.y -= 0.03;
    yaw(rng() * 6.283);
    s.x = w;
    s.y = h;
    s.z = w;
    put(tint());
  }
  return { mats: new Float32Array(mats), cols: new Float32Array(cols), n: mats.length / 16, cy: groundHeight(x0 + CELL / 2, z0 + CELL / 2) };
}

/**
 * The grass of a stretch of trail: every cell from z0 to z1 within `half` m of the trail's centre line (the cells the game
 * would stream round a rider on it, out to its reach). Returns { cells: [{ cx, cz, cy, first, n }], n, mats, cols } with all
 * instances packed in cell order (a cell's blades are contiguous: [first, first + n)).
 */
export function grassStretch(z0, z1, half = 64 + CELL, q = HIGH) {
  const keys = new Set();
  for (let z = Math.floor(z0 / CELL) * CELL; z < z1; z += CELL) {
    for (const zz of [z, z + CELL - 0.01]) {
      const tx = trailX(zz);
      for (let cx = Math.floor((tx - half) / CELL); cx <= Math.floor((tx + half) / CELL); cx++) keys.add(cx + ',' + Math.floor(zz / CELL));
    }
  }
  const cells = [];
  const parts = [];
  let n = 0;
  for (const k of keys) {
    const [cx, cz] = k.split(',').map(Number);
    const g = grassCell(cx, cz, q);
    cells.push({ cx, cz, cy: g.cy, first: n, n: g.n });
    parts.push(g);
    n += g.n;
  }
  const mats = new Float32Array(n * 16);
  const cols = new Float32Array(n * 3);
  for (let i = 0, o = 0; i < parts.length; i++) {
    mats.set(parts[i].mats, o * 16);
    cols.set(parts[i].cols, o * 3);
    o += parts[i].n;
  }
  return { cells, n, mats, cols };
}

/**
 * The synthetic stress counts (100k / 500k / 1M): the stretch's own blades, each with `k - 1` clones scattered within
 * `r` m round it (heights from the ground: land.js groundHeight), so the field keeps the game's layout, only denser. Not the
 * game's density: labelled synthetic on the page. Deterministic. Returns the same shape as grassStretch (cells re-counted).
 */
export function densify(field, target, r = 0.45) {
  const k = Math.max(1, Math.ceil(target / Math.max(1, field.n)));
  if (k === 1) return field;
  const cells = [];
  const mats = new Float32Array(field.n * k * 16);
  const cols = new Float32Array(field.n * k * 3);
  const rnd = makeRng(9001);
  let o = 0;
  for (const c of field.cells) {
    const first = o;
    for (let i = c.first; i < c.first + c.n; i++) {
      for (let j = 0; j < k; j++) {
        mats.set(field.mats.subarray(i * 16, i * 16 + 16), o * 16);
        cols.set(field.cols.subarray(i * 3, i * 3 + 3), o * 3);
        if (j > 0) {
          const a = rnd() * Math.PI * 2;
          const rr = Math.sqrt(rnd()) * r;
          const x = mats[o * 16 + 12] + Math.cos(a) * rr;
          const z = mats[o * 16 + 14] + Math.sin(a) * rr;
          mats[o * 16 + 12] = x;
          mats[o * 16 + 13] = groundHeight(x, z) - 0.03;
          mats[o * 16 + 14] = z;
        }
        o++;
      }
    }
    cells.push({ ...c, first, n: o - first });
  }
  return { cells, n: o, mats, cols, synthetic: k };
}

/**
 * The compact form the GPU path stores, 8 floats a blade: x, y, z (the blade's foot), yaw, width, height, rgb (packRgb), rank
 * (1 - (k + 0.5) / n for the k-th of its cell's n, as the game's Layer.push gives it; a blade's own range follows from it).
 */
export function packCompact(field) {
  const out = new Float32Array(field.n * 8);
  for (const cell of field.cells) {
    for (let k = 0; k < cell.n; k++) {
      const i = cell.first + k;
      const m = field.mats.subarray(i * 16, i * 16 + 16);
      const sx = Math.hypot(m[0], m[1], m[2]);
      const yawA = Math.atan2(m[8], m[0]); // (col 2's x over col 0's x: sin and cos of the yaw; sx = sz, so the scale cancels)
      const c = field.cols.subarray(i * 3, i * 3 + 3);
      out.set([m[12], m[13], m[14], yawA, sx, m[5], packRgb(c[0], c[1], c[2]), 1 - (k + 0.5) / cell.n], i * 8);
    }
  }
  return out;
}

/** rgb (each 0..2.55: the tints run up to ~1.1) as one float, 8 bits a channel at 1/100 steps: exact in a float32. */
export function packRgb(r, g, b) {
  const q = (x) => Math.max(0, Math.min(255, Math.round(x * 100)));
  return q(r) * 65536 + q(g) * 256 + q(b);
}
export function unpackRgb(p) {
  return [Math.floor(p / 65536) / 100, (Math.floor(p / 256) % 256) / 100, (p % 256) / 100];
}
