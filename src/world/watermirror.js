// What the water mirrors (LOOK2, docs/features/water.md): the real trees and banks round the camera, as one small picture.
//
// A flat mirror shows what a camera as far under the water as the real one is over it would see, looking up. Of the far
// shore that is a skyline: for each direction, how high the trees stand (a slope, metres up per metre along). So there is
// no reflection pass: every frame the trees and banks near water (from the forest's own cells) are laid into MW directions
// by MH distances, and the shader reads it once. A texel of row j is the highest thing further off than row j's distance,
// so a tree on the near bank is not mirrored in the water beyond it. The trees fill rows 0 to MH - 1: slope, 1 / distance,
// brightness, colour (-1 bare or charred, 0 conifer, 1 autumn gold); the banks the MH rows after: slope, 1 / distance,
// brightness (under 0: burnt, not grassy), and how far up the trees' crowns begin (a slope too, 0 where a trunk stands: under it, light between the trunks). Exact for a still surface; the ripples (rippleTexture) break it.
//
// Pure arithmetic but for the two textures; tests/watermirror.test.mjs rides it with a made-up forest.

import * as THREE from 'three';
import { waterAt, groundHeight, openness } from './land.js';
import { burnAt } from './burnplan.js';
import { sunDir } from './env.js';

export const MW = 768; // directions, over MIRROR_SPAN
export const MH = 8; // distances (and as many rows again for the banks)
export const MIRROR_SPAN = 2.7; // radians of directions, centred on the camera's (the widest view is about 1.8 across, more where it looks down)
export const ROW0 = 3; // m: row 0's distance ...
export const ROW_STEP = 0.9; // ... and each further row this many doublings on
const CELL = 32; // forest.js's cells
const REACH = 240; // m from the camera that trees are mirrored from
const SHORE = 34; // m back from the shore that a tree still shows over the ones in front of it
const BANK = 4; // m between a cell's bank samples
const BLUR = 7; // directions either way that a bank's top is evened over
const REGATHER = 5; // m the camera moves between gatherings of the lists
const RETRY = 20; // frames between looks for a cell the forest has not grown (it may be past its reach)
const STRIDE = 10; // x, z, top over its water, half width, shape, brightness, colour, the water's level, where its crown begins, half its trunk's width (a bank: the way it runs, x and z)
const OPEN = 9; // (a slope nothing reaches: no crown there)
const GOLD = { conifer: 0, broadleaf: 0.3, aspen: 0.95, bush: 0.1 };
export const RIPPLE_N = 256;

const f32 = new Float32Array(1);
const u32 = new Uint32Array(f32.buffer);
/** A float as a half (0 .. 65504 and their negatives; tiny ones to 0). */
export function half(v) {
  f32[0] = v;
  const b = u32[0];
  const e = ((b >>> 23) & 255) - 112;
  const s = (b >>> 16) & 0x8000;
  return e <= 0 ? s : e >= 31 ? s | 0x7bff : s | (e << 10) | ((b >>> 13) & 0x3ff);
}

const _w = { level: 0, depth: 0, ford: 0, shelf: 0 };
/** Metres of water over the bed at a point `sd` from the shore (land.js groundHeight's own bed), under 0 on the bank; `w` is waterAt's out. */
export function waterDepth(sd, w) {
  const bed = Math.min(-0.15 - (0.45 - 0.36 * (w.shelf || 0)) * sd, w.depth);
  return w.ford > 0 ? bed + (Math.min(bed, 0.08) - bed) * w.ford : bed;
}

export class WaterMirror {
  constructor() {
    this.data = new Uint16Array(MW * MH * 8);
    this.f16 = globalThis.Float16Array ? new globalThis.Float16Array(this.data.buffer) : null; // (the browser's own floats to halves, many times as fast)
    this.px = new Float32Array(MW * MH * 8);
    const tex = (this.texture = new THREE.DataTexture(this.data, MW, MH * 2, THREE.RGBAFormat, THREE.HalfFloatType));
    tex.minFilter = tex.magFilter = THREE.LinearFilter;
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.generateMipmaps = false;
    tex.needsUpdate = true;
    this.uniform = { value: tex };
    this.view = { value: new THREE.Vector4(0, 0, 0, 0) }; // the camera's x and z; the first direction; unused
    this.T = new Float32Array(MW * MH * 2);
    this.D = new Float32Array(MW * MH * 2);
    this.L = new Float32Array(MW * MH * 2);
    this.C = new Float32Array(MW * MH * 2);
    this.cells = new Map(); // forest cell key -> Float32Array of what stands by water in it (STRIDE each), or null
    this.near = []; // the lists within REACH
    this.x = this.z = Infinity;
    this.line = new Float32Array(MW);
    this.tones = new Float32Array(MW);
    this.sin = new Float32Array(MW);
    this.cos = new Float32Array(MW);
    this.missing = 0; // frames until the lists are gathered again, for want of a cell
    this.drawn = 0;
  }

  /** What by the water in forest cell (cx, cz) can be mirrored: its trees within SHORE of a shore, and the banks. */
  _list(cx, cz, cell, protos) {
    const x0 = cx * CELL;
    const z0 = cz * CELL;
    if (!(waterAt(x0 + CELL / 2, z0 + CELL / 2, _w) < SHORE + CELL)) return null;
    const out = [];
    for (let i = 0; i < cell.n; i++) {
      const x = cell.xs[i];
      const z = cell.zs[i];
      const sd = waterAt(x, z, _w);
      if (!(sd < SHORE)) continue;
      const o = i * 6; // (forest.js IMP_STRIDE: x, y, z, scale, prototype, tint)
      const p = protos[cell.pi[i]];
      const s = cell.imp[o + 3];
      const burnt = !!(cell.burnt && cell.burnt[i]);
      const y = cell.imp[o + 1] - _w.level;
      const bush = p.kind === 'bush';
      if (bush && sd > 12) continue;
      out.push(x, z, y + p.height * s * 0.98, burnt ? Math.max(0.16, p.trunkRadius * s * 0.8) : p.crownRadius * s * (p.kind === 'conifer' ? 0.9 : 0.82), burnt ? 2 : p.kind === 'conifer' ? 0 : 1, burnt ? 0.6 : 0.85 + 1.3 * (cell.imp[o + 5] - 1), burnt ? -1 : (GOLD[p.kind] ?? 0) + (cell.imp[o + 5] - 1) * 0.3, _w.level, y + (burnt || bush ? 0 : p.height * s * (p.kind === 'conifer' ? 0.3 : 0.34)), p.trunkRadius * s);
    }
    for (let j = 0; j < CELL / BANK; j++) {
      for (let i = 0; i < CELL / BANK; i++) {
        let x = x0 + (i + 0.5) * BANK;
        let z = z0 + (j + 0.5) * BANK;
        const sd = waterAt(x, z, _w);
        if (!(sd > -1 && sd < BANK * 0.9)) continue;
        // from here straight to the shore, and back up the bank from it
        const gx = waterAt(x + 0.5, z) - sd;
        const gz = waterAt(x, z + 0.5) - sd;
        const g = Math.hypot(gx, gz);
        if (!(g > 0.1 && g < 2)) continue;
        const burn = burnAt(x, z);
        const lum = burn > 0.5 ? 1.1 : 0.4 + 1.5 * openness(x, z) ** 2;
        for (const up of [0.4, 2.6, 7]) {
          const bx = x + (gx / g) * (up - sd);
          const bz = z + (gz / g) * (up - sd);
          const top = groundHeight(bx, bz) - _w.level + 0.3 * (1 - burn) * Math.min(1, up / 2);
          if (!(top > 0)) continue;
          // (no longer than it can run straight along the shore: on a point it would stand out over the water)
          let long = BANK * 0.8;
          while (long > 1 && (waterAt(bx - (gz / g) * long, bz + (gx / g) * long) < up * 0.5 || waterAt(bx + (gz / g) * long, bz - (gx / g) * long) < up * 0.5)) long *= 0.6;
          // (a burnt one's brightness is under 0: ash, not grass)
          out.push(bx, bz, top, long, 3, (burn > 0.5 ? -1 : 1) * lum * (up < 1 ? 0.55 : 1), 0, _w.level, -gz / g, gx / g);
        }
      }
    }
    return out.length ? new Float32Array(out) : null;
  }

  _gather(forest, x, z, all) {
    this.x = x;
    this.z = z;
    this.near.length = 0;
    this.missing = 0;
    let budget = all ? Infinity : 2;
    for (let cz = Math.floor((z - REACH) / CELL); cz <= Math.floor((z + REACH) / CELL); cz++) {
      for (let cx = Math.floor((x - REACH) / CELL); cx <= Math.floor((x + REACH) / CELL); cx++) {
        if (Math.hypot((cx + 0.5) * CELL - x, (cz + 0.5) * CELL - z) > REACH + CELL) continue;
        const key = cx + ',' + cz;
        let list = this.cells.get(key);
        if (list === undefined) {
          const cell = budget > 0 ? forest.cells.peek(cx, cz) : null;
          if (!cell) {
            this.missing ||= budget > 0 ? RETRY : 1; // (not grown yet, or the next frame's)
            continue;
          }
          list = this._list(cx, cz, cell, forest.protos);
          if (list) budget--;
          this.cells.set(key, list);
        }
        if (list) this.near.push(list);
      }
    }
    if (this.cells.size > 900) for (const k of [...this.cells.keys()].slice(0, 500)) this.cells.delete(k);
  }

  /** A length of bank, (dx, dz) from the camera and `c` under it: a line along the shore, each direction where it crosses it. */
  _bank(list, i, dx, dz, c, a0, step) {
    const { T, D, L } = this;
    const tx = list[i + 8];
    const tz = list[i + 9];
    const hl = list[i + 3];
    const across = dx * tz - dz * tx; // m from the camera to the line, signed
    // (over 0 looking at it from the water; from behind it, or along it, there is no bank to see)
    if (across < 0.3) return 0;
    const face = Math.min(1, across / 2);
    const two = Math.PI * 2;
    let a = Math.atan2(dx - tx * hl, dz - tz * hl) - a0;
    let b = Math.atan2(dx + tx * hl, dz + tz * hl) - a0;
    a -= Math.floor(a / two) * two;
    b -= Math.floor(b / two) * two;
    if (a > b) [a, b] = [b, a];
    if (b - a > Math.PI) [a, b] = [b - two, a]; // (across direction a0)
    const from = Math.max(0, Math.ceil(a / step));
    const to = Math.min(MW - 1, Math.floor(b / step));
    const h = list[i + 2] * face + c;
    for (let k = from; k <= to; k++) {
      const inv = (this.sin[k] * tz - this.cos[k] * tx) / across;
      if (!(inv > 1 / REACH && inv < 1 / ROW0)) continue;
      const o = (Math.min(MH - 1, Math.floor(Math.log2(1 / (inv * ROW0)) / ROW_STEP)) + MH) * MW + k;
      if (h * inv > T[o]) {
        T[o] = h * inv;
        D[o] = inv;
        L[o] = list[i + 5];
      }
    }
    return 1;
  }

  /**
   * Lay the skyline for a camera at (x, y, z) looking along `yaw` (atan2(dx, dz)). `all`: gather every list now.
   * Returns how many things were laid.
   */
  update(forest, x, y, z, yaw, all = false) {
    if (all || (this.missing && --this.missing === 0) || Math.hypot(x - this.x, z - this.z) > REGATHER) this._gather(forest, x, z, all);
    const { T, D, L, C, data, px } = this;
    const step = MIRROR_SPAN / MW;
    // the first direction, on a fixed grid of directions, so a turning camera does not resample the trees
    const a0 = (Math.floor(yaw / step) - MW / 2) * step;
    this.view.value.set(x, z, a0, 0);
    if (!this.near.length && !this.drawn) return 0;
    T.fill(0);
    D.fill(0);
    C.fill(0, 0, MW * MH);
    C.fill(OPEN, MW * MH);
    let n = 0;
    for (let k = 0; k < MW; k++) {
      this.sin[k] = Math.sin(a0 + k * step);
      this.cos[k] = Math.cos(a0 + k * step);
    }
    const sl = Math.hypot(sunDir.x, sunDir.z) || 1;
    for (const list of this.near) {
      for (let i = 0; i < list.length; i += STRIDE) {
        const dx = list[i] - x;
        const dz = list[i + 1] - z;
        const d = Math.hypot(dx, dz);
        if (d < ROW0 || d > REACH) continue;
        const c = y - list[i + 7];
        if (c <= 0.05) continue;
        if (list[i + 4] === 3) {
          n += this._bank(list, i, dx, dz, c, a0, step);
          continue;
        }
        let a = Math.atan2(dx, dz) - a0;
        a -= Math.floor(a / 6.2831853) * 6.2831853;
        const w = list[i + 3] / d; // half width, radians
        if (a - w > MIRROR_SPAN && a + w < 6.2831853) continue;
        if (a > MIRROR_SPAN + w) a -= 6.2831853;
        n++;
        const row = Math.min(MH - 1, Math.max(0, Math.floor(Math.log2(d / ROW0) / ROW_STEP)));
        const shape = list[i + 4];
        const top = list[i + 2];
        const foot = list[i + 8];
        // the side that faces the camera: lit when the sun is behind the camera
        const lit = 0.72 + 0.28 * Math.max(-1, Math.min(1, (-dx * sunDir.x - dz * sunDir.z) / (d * sl)));
        const lum = list[i + 5] * lit;
        const col = list[i + 6];
        const mid = a / step;
        const hw = Math.max(w / step, 0.6);
        const from = Math.max(0, Math.ceil(mid - hw));
        const to = Math.min(MW - 1, Math.floor(mid + hw));
        const inv = 1 / d;
        const keep = Math.min(1, (REACH - d) / 80); // (the furthest sink away, none is cut off)
        const seed = list[i] * 7.31 + list[i + 1] * 3.17;
        for (let k = from; k <= to; k++) {
          const off = (k - mid) / hw; // (-1 .. 1 across it: its shape is its own, whatever the directions' grid)
          const u = Math.abs(off);
          let h = top;
          if (shape === 0) h = foot + (top - foot) * (1 - u) * (0.93 + 0.07 * Math.sin(off * 11 + seed)); // a spire, a little ragged
          else if (shape === 1) h = foot + (top - foot) * (0.45 + 0.55 * Math.sqrt(Math.max(0, 1 - u * u))) * (0.95 + 0.05 * Math.sin(off * 7 + seed)); // a crown
          const t = (h * keep + c) * inv;
          const o = row * MW + k;
          if (t > T[o]) {
            T[o] = t;
            D[o] = inv;
            L[o] = lum * (1 - 0.25 * u);
            C[o] = col;
          }
        }
        // where the crowns begin, that way, and the trunk down to the ground
        const f = (foot * keep + c) * inv;
        for (let k = from, o = (row + MH) * MW + from; k <= to; k++, o++) if (f < C[o]) C[o] = f;
        const tw = Math.max(list[i + 9] / d / step, 0.5);
        for (let k = Math.max(0, Math.ceil(mid - tw)); k <= Math.min(MW - 1, Math.floor(mid + tw)); k++) C[(row + MH) * MW + k] = 0;
      }
    }
    // each row takes what is higher (a crown's foot: lower) in the rows beyond it
    for (const top of [MH, 0]) {
      for (let r = MH - 2; r >= 0; r--) {
        for (let k = 0, o = (top + r) * MW, q = o + MW; k < MW; k++, o++, q++) {
          const higher = T[q] > T[o];
          if (higher) {
            T[o] = T[q];
            D[o] = D[q];
            L[o] = L[q];
          }
          if (top ? C[q] < C[o] : higher) C[o] = C[q];
        }
      }
    }
    // a bank's top and tone run on from one length of it to the next: no steps
    for (let r = MH; r < MH * 2; r++) {
      const row = r * MW;
      let sum = 0;
      let tone = 0;
      let burnt = 0;
      let count = 0;
      const { line, tones } = this;
      for (let k = 0; k < MW; k++) {
        line[k] = T[row + k];
        tones[k] = L[row + k];
      }
      for (let k = -BLUR; k < MW; k++) {
        const on = k + BLUR;
        const off = k - BLUR - 1;
        if (on < MW && line[on] > 0) {
          sum += line[on];
          tone += Math.abs(tones[on]);
          burnt += Math.sign(tones[on]);
          count++;
        }
        if (off >= 0 && line[off] > 0) {
          sum -= line[off];
          tone -= Math.abs(tones[off]);
          burnt -= Math.sign(tones[off]);
          count--;
        }
        if (k < 0 || !(line[k] > 0)) continue;
        T[row + k] = sum / (Math.min(MW - 1, k + BLUR) - Math.max(0, k - BLUR) + 1);
        L[row + k] = (burnt < 0 ? -tone : tone) / count;
      }
    }
    // where the crowns begin is evened over too, the more the nearer the tree: the light under one close by has no hard edge
    for (let r = 0; r < MH; r++) {
      const row = (r + MH) * MW;
      const { line, tones } = this; // (running sums up to each: of those with a crown over them, and how many they are)
      let sum = 0;
      let count = 0;
      for (let k = 0; k < MW; k++) {
        if (C[row + k] < OPEN) {
          sum += C[row + k];
          count++;
        }
        line[k] = sum;
        tones[k] = count;
      }
      for (let k = 0; k < MW; k++) {
        const w = Math.min(8, Math.floor(110 * D[r * MW + k] - 1.7)); // (7 directions either way at 12 m, 1 at 40 m, none past that: far trunks are thinner)
        if (w < 1 || !(C[row + k] < OPEN)) continue;
        const to = Math.min(MW - 1, k + w);
        const from = k - w - 1;
        C[row + k] = Math.max(0, line[to] - (from >= 0 ? line[from] : 0)) / (tones[to] - (from >= 0 ? tones[from] : 0));
      }
    }
    for (let o = 0, p = 0; o < T.length; o++) {
      px[p++] = T[o];
      px[p++] = D[o];
      px[p++] = L[o];
      px[p++] = C[o];
    }
    if (this.f16) this.f16.set(px);
    else for (let p = 0; p < px.length; p++) data[p] = half(px[p]);
    this.drawn = n;
    this.texture.needsUpdate = true;
    return n;
  }
}

/** The one mirror every sheet of water reads (Water.update keeps it). */
export const mirror = /*@__PURE__*/ new WaterMirror();

/**
 * Tileable ripples: the slope of a sea of small waves running mostly along +u, its spread 1 (x in red, y in green, 0 at the
 * middle, RIPPLE_RANGE at the ends). Sums of whole waves, so it tiles; through a sine table, so it takes milliseconds.
 */
export const RIPPLE_RANGE = 4;
let ripples = null;
export function rippleTexture() {
  if (ripples) return ripples;
  const N = RIPPLE_N;
  const sine = new Float32Array(N).map((_, i) => Math.cos((i / N) * Math.PI * 2));
  const sx = new Float32Array(N * N);
  const sy = new Float32Array(N * N);
  let seed = 20261222;
  const rng = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
    return (seed >>> 0) / 4294967296;
  };
  let vx = 0;
  let vy = 0;
  for (let w = 0; w < 56; w++) {
    const k = 2.5 * Math.pow(18, rng()); // 2.5 to 45 waves a tile
    const a = (rng() + rng() + rng() - 1.5) * 1.5; // within about 60 degrees of the wind's way
    const kx = Math.round(k * Math.cos(a));
    const ky = Math.round(k * Math.sin(a));
    const m = Math.hypot(kx, ky);
    if (m < 2) continue;
    const amp = Math.pow(m, -0.35);
    const ax = (amp * kx) / m;
    const ay = (amp * ky) / m;
    vx += (ax * ax) / 2;
    vy += (ay * ay) / 2;
    const ph = Math.floor(rng() * N);
    for (let y = 0, o = 0; y < N; y++) {
      for (let x = 0; x < N; x++, o++) {
        const s = sine[(kx * x + ky * y + ph) & (N - 1)];
        sx[o] += ax * s;
        sy[o] += ay * s;
      }
    }
  }
  const g = 127.5 / RIPPLE_RANGE / Math.sqrt((vx + vy) / 2);
  const data = new Uint8Array(N * N * 4);
  for (let o = 0; o < N * N; o++) {
    data[o * 4] = Math.max(0, Math.min(255, 127.5 + sx[o] * g));
    data[o * 4 + 1] = Math.max(0, Math.min(255, 127.5 + sy[o] * g));
    data[o * 4 + 3] = 255;
  }
  const tex = (ripples = new THREE.DataTexture(data, N, N, THREE.RGBAFormat));
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4; // (seen at a graze: without it the mips blur the ripples away sideways too)
  tex.needsUpdate = true;
  return tex;
}
