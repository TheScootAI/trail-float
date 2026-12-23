// What the water mirrors (LOOK2, docs/features/water.md): the real trees and banks round the camera, as one small picture.
//
// A flat sheet shows what a camera as far under the water as the real one is over it would see, looking up. So there is no
// reflection pass: every frame the trees and banks near water (from the forest's own cells) are painted, nearest first, into
// a picture of MW directions by MH slopes (metres up per metre along) as that camera sees them. A thing `y` m over the water,
// `d` m off, seen from `c` m over it, stands at the slope (y + c) / d. The water before it is at slopes over c / d and the
// water beyond it under that, so a tree on the near bank is never mirrored in the water beyond it, and nothing has to be
// looked up by distance. The picture holds each thing's colour, lit and in its haze, and how much of the texel it covers:
// the shader only has to filter it, and every edge is as soft as the reads are wide.
//
// The trees are the forest's own, from the pictures its far billboards are drawn with (`learn`: read back once, small), so a
// spire is a spire and there is light between the trunks. Texels: the root of the light (times its cover), and the cover.
// After the picture come GAP_ROWS rows of the same directions and slopes: how far off the water there is, as a share of how
// far off the shore behind it is (a ripple at a bank's foot cannot throw it far).
//
// Pure arithmetic but for the two textures and `learn`; tests/watermirror.test.mjs rides it with a made-up forest.

import * as THREE from 'three';
import { waterAt, groundHeight, openness } from './land.js';
import { burnAt } from './burnplan.js';
import { sunDir, COLORS } from './env.js';
import { TIME } from '../timeofday.js';

export const MW = 512; // directions, over MIRROR_SPAN
export const MH = 64; // slopes (slopeRow)
export const GAP_ROWS = 16;
export const MIRROR_SPAN = 2.7; // radians of directions, centred on the camera's (the widest view is about 1.8 across, more where it looks down)
export const KNEE = 0.3; // rows go by s / (s + KNEE): as fine as the screen's near the horizon, coarser the steeper
export const TOP = 1.075; // ... so that the last row is a slope of 4
const NEAR = 2.5; // m: nothing nearer is mirrored
const CELL = 32; // forest.js's cells
const REACH = 240; // m from the camera that trees are mirrored from
const SHORE = 60; // m back from the shore that a tree still shows over and between the ones in front of it
const BANK = 4; // m between a cell's bank samples
const REGATHER = 5; // m the camera moves between gatherings of the lists
const RETRY = 20; // frames between looks for a cell the forest has not grown (it may be past its reach)
export const STRIDE = 11; // x, z, its foot over its water, the water's level, shape (-1 a bank, -2 a plain thing), then
// a tree: height, half width, tint, red and blue of its hue; a bank: brightness (under 0: burnt), half length, the way it runs (x and z), 1 at the water's edge;
// a plain thing: height, half width (under 0: a point at its top, a sail), red, green, blue; last its distance from the camera
export const RIPPLE_N = 256;
export const slopeRow = (s, rows = MH) => (s / (s + KNEE)) * TOP * rows; // (a row's middle is at + 0.5)
export const rowSlope = (r, rows = MH) => (KNEE * r) / Math.max(TOP * rows - r, 0.01);

const _w = { level: 0, depth: 0, ford: 0, shelf: 0 };
/** Metres of water over the bed at a point `sd` from the shore (land.js groundHeight's own bed), under 0 on the bank; `w` is waterAt's out. */
export function waterDepth(sd, w) {
  const bed = Math.min(-0.15 - (0.45 - 0.36 * (w.shelf || 0)) * sd, w.depth);
  return w.ford > 0 ? bed + (Math.min(bed, 0.08) - bed) * w.ford : bed;
}

// --- the trees' shapes -----------------------------------------------------------------

export const SW = 32; // a shape's texels across ...
export const SH = 64; // ... and up, its foot first
const XL = 6; // halvings across (32 .. 1), by YL up (64 .. 1): a tree far off is low in the picture and still broad
const YL = 7;
/**
 * A tree's picture (SW x SH x 4 floats: light, premultiplied, and cover; its foot first) at every size it can be drawn at:
 * one Uint8Array a size, roots of the light (not times the cover) and the cover, and after the last texel of it where each
 * row's first and last texels with anything in them are.
 */
export function shapeOf(px) {
  const levels = [];
  let row = px;
  for (let y = 0; y < YL; y++) {
    let at = row;
    for (let x = 0; x < XL; x++) {
      const w = SW >> x;
      const h = SH >> y;
      const out = new Uint8Array(w * h * 4 + h * 2);
      for (let i = 0; i < w * h * 4; i += 4) {
        const a = at[i + 3];
        for (let c = 0; c < 3; c++) out[i + c] = a > 0.004 ? Math.min(255, Math.sqrt(at[i + c] / a) * 255 + 0.5) : 0;
        out[i + 3] = Math.min(255, a * 255 + 0.5);
      }
      for (let j = 0; j < h; j++) {
        let lo = w;
        let hi = -1;
        for (let i = 0; i < w; i++) {
          if (out[(j * w + i) * 4 + 3] < 4) continue;
          if (lo === w) lo = i;
          hi = i;
        }
        out[w * h * 4 + j * 2] = lo;
        out[w * h * 4 + j * 2 + 1] = hi + 1; // (0: an empty row)
      }
      levels.push(out);
      if (w > 1) {
        const next = new Float32Array((w / 2) * h * 4);
        for (let j = 0, o = 0; j < h; j++) for (let i = 0; i < w / 2; i++) for (let c = 0; c < 4; c++, o++) next[o] = (at[(j * w + i * 2) * 4 + c] + at[(j * w + i * 2 + 1) * 4 + c]) / 2;
        at = next;
      }
    }
    const h = SH >> y;
    if (h > 1) {
      const next = new Float32Array(SW * (h / 2) * 4);
      for (let j = 0, o = 0; j < h / 2; j++) for (let i = 0; i < SW * 4; i++, o++) next[o] = (row[j * 2 * SW * 4 + i] + row[(j * 2 + 1) * SW * 4 + i]) / 2;
      row = next;
    }
  }
  return levels;
}
/** A made-up tree until the forest's own are in: `kind` 'conifer' a spire of boughs, 'burnt' a pole, else a crown on a trunk. */
function madeUp(kind) {
  const px = new Float32Array(SW * SH * 4);
  const bush = kind === 'bush';
  for (let j = 0, o = 0; j < SH; j++) {
    const y = (j + 0.5) / SH;
    for (let i = 0; i < SW; i++, o += 4) {
      const u = Math.abs(((i + 0.5) / SW) * 2 - 1);
      const trunk = !bush && u < 0.05 * (1.1 - y) + 0.01;
      let half = 0;
      if (kind === 'conifer') half = y > 0.22 ? ((1 - y) / 0.78) * (0.72 + 0.28 * Math.abs(Math.sin(y * 38 + (i < SW / 2 ? 0 : 1.1)))) : 0;
      else if (kind !== 'burnt') half = Math.sqrt(Math.max(0, 1 - ((y - (bush ? 0.45 : 0.66)) / (bush ? 0.55 : 0.34)) ** 2)) * (0.86 + 0.14 * Math.sin(y * 29 + i));
      const a = trunk ? 1 : Math.min(1, Math.max(0, (half - u) * 6)) * 0.92;
      const c = trunk && half < u ? [0.09, 0.075, 0.06] : kind === 'aspen' ? [0.32, 0.2, 0.05] : [0.07, 0.11, 0.045];
      for (let k = 0; k < 3; k++) px[o + k] = c[k] * a;
      px[o + 3] = a;
    }
  }
  return shapeOf(px);
}

const lerp = (a, b, t) => a + (b - a) * t;
const root = (v) => (v < 1 ? Math.sqrt(v) : 1);
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

export class WaterMirror {
  constructor() {
    this.data = new Uint8Array(MW * (MH + GAP_ROWS) * 4);
    const tex = (this.texture = new THREE.DataTexture(this.data, MW, MH + GAP_ROWS, THREE.RGBAFormat));
    tex.minFilter = tex.magFilter = THREE.LinearFilter;
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.generateMipmaps = false;
    tex.needsUpdate = true;
    this.uniform = { value: tex };
    this.view = { value: new THREE.Vector4(0, 0, 0, 0) }; // the camera's x and z; the first direction; unused
    this.fog = { density: 0.0062, color: COLORS.fog }; // (the scene's: Water hands it over)
    this.bankLight = [0.05, 0.07, 0.03]; // a bank's own light, grassy ...
    this.ashLight = [0.03, 0.03, 0.03]; // ... and burnt (water.js WATER)
    this.shapes = []; // by forest.js's tiles: each prototype, then each charred
    this.spare = {}; // made up, by kind
    this.cells = new Map(); // forest cell key -> Float32Array of what stands by water in it (STRIDE each), or null
    this.near = []; // the lists within REACH
    this.things = new Map(); // what else stands in water or floats on it: owner -> Float32Array (STRIDE each; greatlake.js)
    this.x = this.z = Infinity;
    this.sin = new Float32Array(MW);
    this.cos = new Float32Array(MW);
    this.haze = new Float32Array(MW * 3); // the haze's colour that way
    this.thick = new Float32Array(MW); // ... and how much thicker it is
    this.feet = new Float32Array(MW * GAP_ROWS); // the slope of the shore's foot, where one is
    this.shore = new Float32Array(MW); // the slope of the foot of the shore painted last that way (0: none yet)
    this.slopes = new Float32Array(MH).map((_, r) => rowSlope(r + 0.5));
    this.line = new Float32Array((SW + 3) * 4); // one row of a tree, lit
    this.keys = new Float64Array(1024);
    this.refs = [];
    this.missing = 0; // frames until the lists are gathered again, for want of a cell
    this.drawn = 0;
  }

  /**
   * Take the trees' shapes from the pictures the forest's far billboards are drawn with (forest.js _bakeImpostors): each tile
   * read back once, a tile at a time, and scaled down. Until then (and in the tests) they are made up. `top`: the rows of a
   * target count from its top (the WebGPU renderer). Resolves to how many are in.
   */
  async learn(renderer, forest, top) {
    const { atlas, tileInfo } = forest;
    const shapes = [];
    for (const t of tileInfo) {
      const x = Math.round(t.u0 * atlas.width);
      const y = Math.round(t.v0 * atlas.height);
      const w = Math.round(t.du * atlas.width);
      const h = Math.round(t.dv * atlas.height);
      let raw;
      if (renderer.isWebGLRenderer) raw = await renderer.readRenderTargetPixelsAsync(atlas, x, y, w, h, new Uint8Array(w * h * 4));
      else raw = await renderer.readRenderTargetPixelsAsync(atlas, x, y, w, h);
      if (!raw) return 0;
      raw = new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength);
      const stride = raw.length >= w * h * 4 + (h - 1) ? Math.ceil((w * 4) / 256) * 256 : w * 4; // (WebGPU's rows are whole 256s of bytes)
      const px = new Float32Array(SW * SH * 4);
      const n = new Float32Array(SW * SH);
      for (let j = 0; j < h; j++) {
        const sj = Math.floor(((top ? h - 1 - j : j) * SH) / h);
        for (let i = 0; i < w; i++) {
          const s = sj * SW + Math.floor((i * SW) / w);
          const o = j * stride + i * 4;
          for (let c = 0; c < 3; c++) px[s * 4 + c] += TO_LINEAR[raw[o + c]];
          px[s * 4 + 3] += raw[o + 3] / 255;
          n[s]++;
        }
      }
      for (let s = 0; s < n.length; s++) for (let c = 0; c < 4; c++) px[s * 4 + c] /= n[s];
      shapes.push(shapeOf(px));
    }
    this.shapes = shapes;
    return shapes.length;
  }

  /** What by the water in forest cell (cx, cz) can be mirrored: its trees within SHORE of a shore, and the banks. */
  _list(cx, cz, cell, protos, tileInfo) {
    const x0 = cx * CELL;
    const z0 = cz * CELL;
    if (!(waterAt(x0 + CELL / 2, z0 + CELL / 2, _w) < SHORE + CELL)) return null;
    const out = [];
    for (let i = 0; i < cell.n; i++) {
      const x = cell.xs[i];
      const z = cell.zs[i];
      const sd = waterAt(x, z, _w);
      if (!(sd < SHORE)) continue;
      const o = i * 6; // (forest.js IMP_STRIDE: x, y, z, scale, prototype and hue, tint)
      const p = protos[cell.pi[i]];
      const bush = p.kind === 'bush';
      if (bush && sd > 14) continue;
      const s = cell.imp[o + 3];
      const burnt = !!(cell.burnt && cell.burnt[i]);
      const shape = cell.pi[i] + (burnt ? protos.length : 0);
      const tile = tileInfo[shape];
      const hue = (cell.imp[o + 4] - Math.round(cell.imp[o + 4])) * 1.25 * (bush ? 0.4 : 0.3); // (trees.js plantHue)
      out.push(x, z, cell.imp[o + 1] - _w.level - tile.h * s * 0.01, _w.level, shape, tile.h * s, (tile.w * s) / 2, cell.imp[o + 5], 1.05 + hue, 1 - hue, 0);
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
        for (const up of [0.4, 2.6, 7, 15]) {
          const bx = x + (gx / g) * (up - sd);
          const bz = z + (gz / g) * (up - sd);
          const top = groundHeight(bx, bz) - _w.level + 0.3 * (1 - burn) * Math.min(1, up / 2);
          if (!(top > 0)) continue;
          // (no longer than it can run straight along the shore: on a point it would stand out over the water)
          let long = BANK * 0.8;
          while (long > 1 && (waterAt(bx - (gz / g) * long, bz + (gx / g) * long) < up * 0.5 || waterAt(bx + (gz / g) * long, bz - (gx / g) * long) < up * 0.5)) long *= 0.6;
          out.push(bx, bz, top, _w.level, -1, (burn > 0.5 ? -1 : 1) * lum * (up < 1 ? 0.5 : 1), long, -gz / g, gx / g, up < 1 ? 1 : 0, 0);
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
          list = this._list(cx, cz, cell, forest.protos, forest.tileInfo);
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
    const { data, haze, thick, feet, shore } = this;
    const tx = list[i + 7];
    const tz = list[i + 8];
    const hl = list[i + 6];
    const across = dx * tz - dz * tx; // m from the camera to the line, signed
    // (over 0 looking at it from the water; from behind it, or along it, there is no bank to see)
    if (across < 0.3) return 0;
    const two = Math.PI * 2;
    let a = Math.atan2(dx - tx * hl, dz - tz * hl) - a0;
    let b = Math.atan2(dx + tx * hl, dz + tz * hl) - a0;
    a -= Math.floor(a / two) * two;
    b -= Math.floor(b / two) * two;
    if (a > b) [a, b] = [b, a];
    if (b - a > Math.PI) [a, b] = [b - two, a]; // (across direction a0)
    const from = Math.max(0, Math.ceil(a / step));
    const to = Math.min(MW - 1, Math.floor(b / step));
    const h = list[i + 2] * Math.min(1, across / 2);
    const burnt = list[i + 5] < 0;
    const own = burnt ? this.ashLight : this.bankLight;
    const lum = Math.max(Math.abs(list[i + 5]), 0.22);
    const rho = this.fog.density ** 2;
    const seed = Math.abs(Math.floor(list[i] * 37 + list[i + 1] * 91 + list[i + 2] * 13)) & 255; // (its own patches, fixed in the world)
    const mid = dx * tx + dz * tz; // m along the line from the point nearest the camera to its middle
    for (let k = from; k <= to; k++) {
      const inv = (this.sin[k] * tz - this.cos[k] * tx) / across;
      if (!(inv > 1 / REACH && inv < 1 / NEAR)) continue;
      const d = 1 / inv;
      // its ends sink into the next length of it, or into the water
      const along = (this.sin[k] * tx + this.cos[k] * tz) * d - mid;
      const t = Math.abs(along / hl);
      const high = h * clamp01((1 - t) * 3.2);
      const s0 = c * inv;
      const r0 = slopeRow(s0);
      const r1 = slopeRow((c + high) * inv);
      if (list[i + 9]) {
        const f = Math.floor(slopeRow(s0, GAP_ROWS)) * MW + k; // (the water's edge: where the shore stands)
        if (f < feet.length && s0 > feet[f]) feet[f] = s0;
        shore[k] = s0;
      }
      const m = Math.min(MH, Math.ceil(r1));
      let r = Math.max(0, Math.floor(r0));
      let o = (r * MW + k) * 4;
      let c0 = -1; // (its light and its haze, worked out if any of it is to be seen)
      let c1 = 0;
      let c2 = 0;
      for (; r < m; r++, o += MW * 4) {
        const left = 255 - data[o + 3];
        if (left < 4) continue;
        if (c0 < 0) {
          const air = Math.exp(-rho * thick[k] * d * d);
          const lit = lum * air * (0.45 + 0.75 * patch(along * 0.7 + seed) + 0.35 * patch(along * 2.1 + seed * 2));
          c0 = root(own[0] * lit + haze[k * 3] * (1 - air));
          c1 = root(own[1] * lit + haze[k * 3 + 1] * (1 - air));
          c2 = root(own[2] * lit + haze[k * 3 + 2] * (1 - air));
        }
        const cover = (r1 > r + 1 ? 1 : r1 - r) * left; // (down to the texel's foot: no light between a bank and the water)
        data[o] += c0 * cover;
        data[o + 1] += c1 * cover;
        data[o + 2] += c2 * cover;
        data[o + 3] += cover;
      }
    }
    return 1;
  }

  /** A plain upright thing of one colour (a reed, a post, a hull, a sail), (dx, dz) from the camera, `d` off, `c` over its water. */
  _thing(list, i, dx, dz, d, c, a0, step) {
    let a = Math.atan2(dx, dz) - a0;
    a -= Math.floor(a / 6.2831853) * 6.2831853;
    const inv = 1 / d;
    const half = Math.abs(list[i + 6]) * inv; // radians
    if (a - half > MIRROR_SPAN && a + half < 6.2831853) return 0;
    if (a > MIRROR_SPAN + half) a -= 6.2831853;
    const { data, haze, slopes } = this;
    const foot = c + list[i + 2];
    const high = list[i + 5];
    const r0 = slopeRow(foot * inv);
    const r1 = slopeRow((foot + high) * inv);
    const mid = a / step + 0.5;
    const w = half / step;
    const from = Math.max(0, Math.floor(mid - w));
    const to = Math.min(MW, Math.ceil(mid + w));
    if (from >= to) return 0;
    const k0 = Math.min(MW - 1, Math.max(0, Math.round(mid - 0.5)));
    const air = Math.exp(-(this.fog.density ** 2) * this.thick[k0] * d * d);
    const c0 = root(list[i + 7] * PLAIN[0] * air + haze[k0 * 3] * (1 - air));
    const c1 = root(list[i + 8] * PLAIN[1] * air + haze[k0 * 3 + 1] * (1 - air));
    const c2 = root(list[i + 9] * PLAIN[2] * air + haze[k0 * 3 + 2] * (1 - air));
    const point = list[i + 6] < 0;
    for (let r = Math.max(0, Math.floor(r0)); r < r1 && r < MH; r++) {
      const tall = Math.min(r + 1, r1) - Math.max(r, r0);
      const wide = point ? w * clamp01(1 - (slopes[r] * d - foot) / high) : w;
      for (let k = from, o = (r * MW + from) * 4; k < to; k++, o += 4) {
        const left = 255 - data[o + 3];
        if (left < 4) continue;
        const cover = Math.max(0, Math.min(k + 1, mid + wide) - Math.max(k, mid - wide)) * tall * left;
        data[o] += c0 * cover;
        data[o + 1] += c1 * cover;
        data[o + 2] += c2 * cover;
        data[o + 3] += cover;
      }
    }
    return 1;
  }

  /** A tree, (dx, dz) from the camera, `d` off, `c` over its water: its shape, lit from where the sun is, in its haze. */
  _tree(list, i, dx, dz, d, c, a0, step, protos) {
    let a = Math.atan2(dx, dz) - a0;
    a -= Math.floor(a / 6.2831853) * 6.2831853;
    const w = list[i + 6] / d; // half width, radians
    if (a - w > MIRROR_SPAN && a + w < 6.2831853) return 0;
    if (a > MIRROR_SPAN + w) a -= 6.2831853;
    const { data, haze, slopes, line } = this;
    const id = list[i + 4];
    const inv = 1 / d;
    const keep = Math.min(1, (REACH - d) / 80); // (the furthest sink away, none is cut off)
    const high = list[i + 5] * keep;
    const foot = c + list[i + 2];
    const r0 = slopeRow(Math.max(0, foot * inv));
    const r1 = slopeRow((foot + high) * inv);
    const c0 = (a - w) / step + 0.5; // (a direction's texel is k - 0.5 .. k + 0.5)
    const c1 = (a + w) / step + 0.5;
    const from = Math.max(0, Math.floor(c0));
    const to = Math.min(MW, Math.ceil(c1));
    if (from >= to || r1 - r0 < 0.2) return 0;
    // The shore it stands behind (painted already, being nearer): there is no water to mirror it under that one's foot, nor any
    // if there is no shore before it
    const { shore } = this;
    let low = 0;
    let some = 9;
    for (const k of [from, (from + to) >> 1, to - 1]) {
      if (shore[k] > low) low = shore[k];
      if (shore[k] > 0 && shore[k] < some) some = shore[k];
    }
    if (!low) return 0;
    const least = Math.max(0, Math.floor(slopeRow(some)) - 1);
    if (r1 <= least) return 0;
    let lx = 0;
    while (lx < XL - 1 && SW >> lx > (c1 - c0) * 1.3) lx++;
    let ly = 0;
    while (ly < YL - 1 && SH >> ly > (r1 - r0) * 1.3) ly++;
    const p = protos[id % Math.max(1, protos.length)];
    const kind = p ? (id >= protos.length ? 'burnt' : p.kind) : 'conifer';
    const shape = this.shapes[id] || (this.spare[kind] ||= madeUp(kind));
    const tex = shape[ly * XL + lx];
    const sw = SW >> lx;
    const sh = SH >> ly;
    const rows = sw * sh * 4;
    // the light on it, low and high in the crown (forest.js, the billboards' own: a rounded crown, its skirt in shade)
    const toward = (-dx * sunDir.x - dz * sunDir.z) * inv;
    const L = LIGHTS;
    const bush = kind === 'bush' ? 0.5 : 0;
    const centre = kind === 'conifer' ? 0.3 : 0.5;
    const tint = list[i + 7];
    const hue = [list[i + 8], 1, list[i + 9]];
    for (let e = 0; e < 2; e++) {
      const y = 0.2 + 0.7 * e;
      const up = bush + y * (1 - bush);
      const ny = (y - centre) * 1.3 + 0.25;
      const len = Math.hypot(ny, 0.75);
      const nl = (toward * 0.75 + ny * sunDir.y) / len;
      const front = clamp01(nl * 0.75 + 0.25);
      const back = clamp01(-nl * 0.7 + 0.15) * TIME.leaf[0] + Math.max(0, -toward) ** 3 * TIME.leaf[1];
      const shade = 0.12 + 0.43 * e;
      for (let q = 0; q < 3; q++) L[e * 3 + q] = ((lerp(GROUND[q], SKY[q], (ny / len) * 0.5 + 0.5) * (0.4 + 0.5 * up) + SUN[q] * (front + TIME.leaf[2][q] * back) * shade) / Math.PI) * DIM * tint * hue[q];
    }
    const k0 = Math.min(MW - 1, Math.max(0, Math.round((c0 + c1) / 2 - 0.5)));
    const air = Math.exp(-(this.fog.density ** 2) * this.thick[k0] * d * d); // (all the way from the eye: the shader takes the water's own share off again)
    const fine = c1 - c0 > 14;
    const across = sw / (c1 - c0);
    const a0h = haze[k0 * 3] * (1 - air);
    const a1h = haze[k0 * 3 + 1] * (1 - air);
    const a2h = haze[k0 * 3 + 2] * (1 - air);
    const rowTo = Math.min(MH, Math.ceil(r1));
    for (let r = Math.max(least, Math.floor(r0)); r < rowTo; r++) {
      const sl = slopes[r];
      const y = (sl * d - foot) / high; // 0 .. 1 up it
      const yy = y * sh - 0.5;
      if (yy < -1 || yy >= sh) continue;
      let j = Math.floor(yy);
      const g = yy - j;
      const up = clamp01((y - 0.2) / 0.7);
      const m0 = lerp(L[0], L[3], up) * air * ONE;
      const m1 = lerp(L[1], L[4], up) * air * ONE;
      const m2 = lerp(L[2], L[5], up) * air * ONE;
      const p0 = j < 0 ? -1 : j * sw * 4;
      const p1 = j + 1 >= sh ? -1 : (j + 1) * sw * 4;
      // where along the row there is anything of it, and still to be seen past what is nearer
      let lo = sw;
      let hi = 0;
      if (p0 >= 0) {
        lo = tex[rows + j * 2];
        hi = tex[rows + j * 2 + 1];
      }
      if (p1 >= 0) {
        lo = Math.min(lo, tex[rows + j * 2 + 2]);
        hi = Math.max(hi, tex[rows + j * 2 + 3]);
      }
      if (lo >= hi) continue;
      let k = Math.max(from, Math.floor(c0 + (lo - 0.5) / across - 0.5));
      let end = Math.min(to, Math.ceil(c0 + (hi + 0.5) / across + 0.5));
      let o = (r * MW + k) * 4;
      while (k < end && data[o + 3] > 251) {
        k++;
        o += 4;
      }
      while (end > k && data[(r * MW + end) * 4 - 1] > 251) end--;
      if (k >= end) continue;
      // this row of it, between two of the shape's: lit, hazed, times its cover (a clear texel either side)
      const near = g < 0.5 ? (p0 < 0 ? p1 : p0) : p1 < 0 ? p0 : p1;
      const h = 1 - g;
      if (fine) {
        lo = Math.max(lo, Math.floor((k + 0.5 - c0) * across - 0.5));
        hi = Math.min(hi, Math.ceil((end - 0.5 - c0) * across + 0.5));
        line.fill(0, lo * 4, lo * 4 + 4);
        line.fill(0, hi * 4 + 4, hi * 4 + 8);
        for (let s = lo, n = lo * 4 + 4; s < hi; s++, n += 4) {
          let cover = ((p0 < 0 ? 0 : tex[p0 + s * 4 + 3] * h) + (p1 < 0 ? 0 : tex[p1 + s * 4 + 3] * g)) * COVER; // (0 .. 1: leaves a texel mostly covers hide what is behind, as the billboards' do)
          if (cover > 1) cover = 1;
          const q = near + s * 4;
          line[n + 3] = cover;
          if (cover < 0.004) line[n] = line[n + 1] = line[n + 2] = 0;
          else {
            line[n] = root(tex[q] * tex[q] * m0 + a0h) * cover;
            line[n + 1] = root(tex[q + 1] * tex[q + 1] * m1 + a1h) * cover;
            line[n + 2] = root(tex[q + 2] * tex[q + 2] * m2 + a2h) * cover;
          }
        }
        for (; k < end; k++, o += 4) {
          const left = 255 - data[o + 3];
          if (left < 4) continue;
          const u = (k + 0.5 - c0) * across + 0.5; // (in line's texels: 0.5 the clear one's middle)
          if (u < lo || u >= hi + 1) continue;
          const n = (u | 0) * 4;
          const f = (u - (u | 0)) * left;
          const e = left - f;
          data[o] += line[n] * e + line[n + 4] * f;
          data[o + 1] += line[n + 1] * e + line[n + 5] * f;
          data[o + 2] += line[n + 2] * e + line[n + 6] * f;
          data[o + 3] += line[n + 3] * e + line[n + 7] * f;
        }
      } else {
        // a far one: a row of it is of one colour
        const w = near + (sw >> 1) * 4; // (half way across)
        const x = sw > 1 ? w - 4 : w;
        const t = tex[w + 3] >= tex[x + 3] ? w : x;
        const l0 = root(tex[t] * tex[t] * m0 + a0h);
        const l1 = root(tex[t + 1] * tex[t + 1] * m1 + a1h);
        const l2 = root(tex[t + 2] * tex[t + 2] * m2 + a2h);
        for (; k < end; k++, o += 4) {
          const left = 255 - data[o + 3];
          if (left < 4) continue;
          const u = (k + 0.5 - c0) * across - 0.5;
          if (u < -1 || u >= sw) continue;
          const i0 = Math.floor(u);
          const f = u - i0;
          const at = i0 * 4 + 3;
          let cover = 0;
          if (i0 >= 0) cover = ((p0 < 0 ? 0 : tex[p0 + at] * h) + (p1 < 0 ? 0 : tex[p1 + at] * g)) * (1 - f);
          if (i0 + 1 < sw) cover += ((p0 < 0 ? 0 : tex[p0 + at + 4] * h) + (p1 < 0 ? 0 : tex[p1 + at + 4] * g)) * f;
          cover *= COVER * left;
          if (cover > left) cover = left;
          data[o] += l0 * cover;
          data[o + 1] += l1 * cover;
          data[o + 2] += l2 * cover;
          data[o + 3] += cover;
        }
      }
    }
    return 1;
  }

  /**
   * Paint what the water mirrors for a camera at (x, y, z) looking along `yaw` (atan2(dx, dz)). `all`: gather every list now.
   * Returns how many things were painted.
   */
  update(forest, x, y, z, yaw, all = false) {
    if (all || (this.missing && --this.missing === 0) || Math.hypot(x - this.x, z - this.z) > REGATHER) this._gather(forest, x, z, all);
    const { data, feet } = this;
    const step = MIRROR_SPAN / MW;
    // the first direction, on a fixed grid of directions, so a turning camera does not resample the trees
    const a0 = (Math.floor(yaw / step) - MW / 2) * step;
    this.view.value.set(x, z, a0, 0);
    if (!this.near.length && !this.things.size && !this.drawn) return 0;
    data.fill(0);
    feet.fill(0);
    this.shore.fill(0);
    const fog = this.fog.color;
    const same = this.a0 === a0 && this.fogWas === fog.r + fog.g * 7 + fog.b * 49;
    this.a0 = a0;
    this.fogWas = fog.r + fog.g * 7 + fog.b * 49;
    for (let k = same ? MW : 0; k < MW; k++) {
      const s = (this.sin[k] = Math.sin(a0 + k * step));
      const c = (this.cos[k] = Math.cos(a0 + k * step));
      const sun = Math.max(0, s * sunDir.x + c * sunDir.z) ** TIME.scatter[0] * TIME.scatter[1]; // (env.js owSunScatter)
      this.thick[k] = 1 + TIME.hazeSun * sun;
      this.haze[k * 3] = lerp(fog.r, COLORS.fogSun.r, sun);
      this.haze[k * 3 + 1] = lerp(fog.g, COLORS.fogSun.g, sun);
      this.haze[k * 3 + 2] = lerp(fog.b, COLORS.fogSun.b, sun);
    }
    // everything within reach, nearest first
    let n = 0;
    const { refs, near } = this;
    const beside = near.length;
    for (const list of this.things.values()) near.push(list);
    for (const list of near) {
      for (let i = 0; i < list.length; i += STRIDE) {
        const d = Math.hypot(list[i] - x, list[i + 1] - z);
        if (d < NEAR || d > REACH || y - list[i + 3] <= 0.05) continue;
        if (n === this.keys.length) {
          const more = new Float64Array(n * 2);
          more.set(this.keys);
          this.keys = more;
        }
        list[i + 10] = d;
        refs[n] = list;
        refs[n + REFS] = i;
        this.keys[n] = Math.round(d * 256) * REFS + n;
        n++;
      }
    }
    near.length = beside;
    const order = this.keys.subarray(0, n).sort();
    let laid = 0;
    for (let q = 0; q < n; q++) {
      const at = order[q] % REFS;
      const list = refs[at];
      const i = refs[at + REFS];
      const dx = list[i] - x;
      const dz = list[i + 1] - z;
      const c = y - list[i + 3];
      if (list[i + 4] === -1) laid += this._bank(list, i, dx, dz, c, a0, step);
      else laid += list[i + 4] < 0 ? this._thing(list, i, dx, dz, list[i + 10], c, a0, step) : this._tree(list, i, dx, dz, list[i + 10], c, a0, step, forest.protos);
    }
    // the shore behind each stretch of water, from the far ones in: how far off the water is, as a share of it
    let last = -9; // (the last direction with a shore: a crack between two lengths of bank takes its neighbour's)
    for (let k = 0; k < MW; k++) {
      let foot = 0;
      if (this.shore[k] > 0) last = k;
      else if (k - last < 9) for (let o = k; o < feet.length; o += MW) feet[o] = feet[o - k + last];
      for (let r = 0; r < GAP_ROWS; r++) {
        const s = rowSlope(r + 0.5, GAP_ROWS);
        const here = feet[r * MW + k];
        const next = r + 1 < GAP_ROWS ? feet[(r + 1) * MW + k] : 0;
        if (here) foot = here;
        data[((MH + r) * MW + k) * 4] = here || next ? 255 : Math.min(1, foot / s) * 255;
      }
    }
    this.drawn = laid;
    this.texture.needsUpdate = true;
    return laid;
  }
}
const DIM = 0.5; // (measured against the trees on a far shore: a wood shades itself more than one billboard does)
// a bank's light and dark patches (tufts, bare earth) along it, 0 .. 1: one flat colour gave a ripple nothing to break up
const PATCH = Float32Array.from({ length: 256 }, (_, i) => (Math.abs(Math.sin(i * 127.1 + 3.7) * 43758.5453) % 1));
const patch = (u) => {
  const i = Math.floor(u);
  const f = u - i;
  const a = PATCH[i & 255];
  return a + (PATCH[(i + 1) & 255] - a) * f * f * (3 - 2 * f);
};
const REFS = 1 << 16; // (more things than there can be)
const COVER = 1.6 / 255; // (a billboard draws solid what its tile covers by IMP_FULL: trees.js)
const ONE = 1 / (255 * 255);
const LIGHTS = new Float32Array(6);
const SKY = COLORS.hemiSky.toArray().map((v) => v * TIME.hemiIntensity);
const GROUND = COLORS.hemiGround.toArray().map((v) => v * TIME.hemiIntensity);
const SUN = COLORS.sun.toArray().map((v) => v * TIME.sunIntensity);
const PLAIN = SKY.map((v, i) => (GROUND[i] * 0.4 + v * 0.6 + SUN[i] * 0.3) / Math.PI); // (the light on a plain thing's side)
const TO_LINEAR = new Float32Array(256).map((_, i) => (i / 255 <= 0.04045 ? i / 255 / 12.92 : ((i / 255 + 0.055) / 1.055) ** 2.4));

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
