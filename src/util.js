// Small math + deterministic random helpers shared across the sim.

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
/** Frame-rate independent exponential approach. */
export const damp = (cur, target, rate, dt) => cur + (target - cur) * (1 - Math.exp(-rate * dt));
export const wrapAngle = (a) => {
  a = (a + Math.PI) % (Math.PI * 2);
  if (a < 0) a += Math.PI * 2;
  return a - Math.PI;
};

/** mulberry32 PRNG */
export function makeRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Integer hash of a 2D cell coordinate -> uint32 */
export function hash2i(x, y, seed = 0) {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 2147483647)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (h ^ (h >>> 16)) >>> 0;
}

// ---------------------------------------------------------------------------
// 2D simplex noise (seeded), returns roughly [-1, 1]
// ---------------------------------------------------------------------------
const F2 = 0.5 * (Math.sqrt(3) - 1);
const G2 = (3 - Math.sqrt(3)) / 6;
const GRAD = new Float32Array([1, 1, -1, 1, 1, -1, -1, -1, 1, 0, -1, 0, 0, 1, 0, -1, 0.7, 0.7, -0.7, 0.7, 0.7, -0.7, -0.7, -0.7]);

export function makeNoise2D(seed) {
  const rng = makeRng(seed);
  const perm = new Uint8Array(512);
  const p = new Uint8Array(256);
  for (let i = 0; i < 256; i++) p[i] = i;
  for (let i = 255; i > 0; i--) {
    const j = (rng() * (i + 1)) | 0;
    const t = p[i];
    p[i] = p[j];
    p[j] = t;
  }
  for (let i = 0; i < 512; i++) perm[i] = p[i & 255];

  return function noise(x, y) {
    const s = (x + y) * F2;
    const i = Math.floor(x + s);
    const j = Math.floor(y + s);
    const t = (i + j) * G2;
    const x0 = x - (i - t);
    const y0 = y - (j - t);
    const i1 = x0 > y0 ? 1 : 0;
    const j1 = 1 - i1;
    const x1 = x0 - i1 + G2;
    const y1 = y0 - j1 + G2;
    const x2 = x0 - 1 + 2 * G2;
    const y2 = y0 - 1 + 2 * G2;
    const ii = i & 255;
    const jj = j & 255;
    let n = 0;
    let tt = 0.5 - x0 * x0 - y0 * y0;
    if (tt > 0) {
      const g = (perm[ii + perm[jj]] % 12) * 2;
      tt *= tt;
      n += tt * tt * (GRAD[g] * x0 + GRAD[g + 1] * y0);
    }
    tt = 0.5 - x1 * x1 - y1 * y1;
    if (tt > 0) {
      const g = (perm[ii + i1 + perm[jj + j1]] % 12) * 2;
      tt *= tt;
      n += tt * tt * (GRAD[g] * x1 + GRAD[g + 1] * y1);
    }
    tt = 0.5 - x2 * x2 - y2 * y2;
    if (tt > 0) {
      const g = (perm[ii + 1 + perm[jj + 1]] % 12) * 2;
      tt *= tt;
      n += tt * tt * (GRAD[g] * x2 + GRAD[g + 1] * y2);
    }
    return 70 * n;
  };
}

// ---------------------------------------------------------------------------
// World-cell helpers shared by the forest and the ground cover
// ---------------------------------------------------------------------------

/**
 * Deterministic content for integer world cells, generated on demand and kept until
 * the cache outgrows `max`. Then up to `drop` of the oldest entries are discarded,
 * skipping any used since the owner last advanced `tick` (so cells in view survive);
 * a discarded cell is simply regenerated if the rider comes back.
 */
export class CellCache {
  constructor(generate, max, drop) {
    this.generate = generate;
    this.max = max;
    this.drop = drop;
    this.map = new Map();
    this.used = new Map(); // key -> tick of last use
    this.tick = 0; // owners bump this once per update
  }
  /** Forget everything (the generator's output has changed). */
  clear() {
    this.map.clear();
    this.used.clear();
  }
  /** The cell if it has already been generated (counts as a use), else undefined. */
  peek(cx, cz) {
    const key = (cx + 32768) * 65536 + (cz + 32768);
    const c = this.map.get(key);
    if (c !== undefined) this.used.set(key, this.tick);
    return c;
  }
  get(cx, cz) {
    const key = (cx + 32768) * 65536 + (cz + 32768);
    let c = this.map.get(key);
    if (c === undefined) {
      c = this.generate(cx, cz);
      this.map.set(key, c);
      if (this.map.size > this.max) this._evict();
    }
    this.used.set(key, this.tick);
    return c;
  }
  _evict() {
    let n = this.drop;
    for (const k of this.map.keys()) {
      if (this.used.get(k) >= this.tick - 1) continue;
      this.map.delete(k);
      this.used.delete(k);
      if (--n <= 0) break;
    }
  }
}

/**
 * Deepest overlap between a circle at (x, z) and a packed list of solid circles
 * [x, z, r, x, z, r, ...]. Writes the push-out normal and depth into `out` and returns
 * it when it beats `hit` (the best so far, or null); otherwise returns `hit` unchanged.
 */
export function deepestOverlap(solids, x, z, radius, out, hit) {
  for (let i = 0; i < solids.length; i += 3) {
    const dx = x - solids[i];
    const dz = z - solids[i + 1];
    const rr = solids[i + 2] + radius;
    const d2 = dx * dx + dz * dz;
    if (d2 >= rr * rr) continue;
    const d = Math.sqrt(d2) || 1e-4;
    if (hit && rr - d <= hit.depth) continue;
    hit = out;
    out.nx = dx / d;
    out.nz = dz / d;
    out.depth = rr - d;
  }
  return hit;
}

/**
 * deepestOverlap for a body part at world height y (physics.js "Body"): only the solids whose top
 * (`tops[i]`, world y, one per [x, z, r] triple) stands above y count. Same out and hit contract.
 */
export function deepestOverlapAbove(solids, tops, x, z, radius, y, out, hit) {
  for (let i = 0, j = 0; i < solids.length; i += 3, j++) {
    if (tops[j] <= y) continue;
    const dx = x - solids[i];
    const dz = z - solids[i + 1];
    const rr = solids[i + 2] + radius;
    const d2 = dx * dx + dz * dz;
    if (d2 >= rr * rr) continue;
    const d = Math.sqrt(d2) || 1e-4;
    if (hit && rr - d <= hit.depth) continue;
    hit = out;
    out.nx = dx / d;
    out.nz = dz / d;
    out.depth = rr - d;
  }
  return hit;
}

/**
 * Is tree `c` crowded out (forest.js, "Crowding")? Yes if a tree of its own layer with a higher
 * priority stands nearer than `k` times their mean crown radius, in any of `lists` (the candidates
 * of its cell and the eight round it). Trees are { x, z, r, layer, prio }. One round, no
 * iteration: the answer depends on the candidates alone, never on which cell was built first, and a
 * larger `k` crowds out a superset (tests/crowd.test.mjs).
 */
export function crowded(c, lists, k) {
  for (const list of lists) {
    for (const o of list) {
      if (o === c || o.layer !== c.layer || o.prio < c.prio || (o.prio === c.prio && (o.x < c.x || (o.x === c.x && o.z <= c.z)))) continue;
      const d = k * 0.5 * (c.r + o.r);
      const dx = o.x - c.x;
      const dz = o.z - c.z;
      if (dx * dx + dz * dz < d * d) return true;
    }
  }
  return false;
}

/**
 * Can a thing standing at (bx, bz), whose top is `top` metres above the lowest ground it could
 * shade, cast a shadow into the disc of radius `reach` round (px, pz)? Its shadow on the ground
 * runs down-sun from its foot, along the unit vector (dx, dz), for top / tanElev metres, and is
 * `width` wide either side (a crown). Shadow casters are picked with this, not by distance:
 * at a low sun a tree's shadow reaches from far up-sun of the camera (CLAUDE.md, "Pop-in").
 * Only the stretch of it from `t0` to `t1` metres from the foot counts (ShadeView below).
 */
export function castsInto(px, pz, reach, bx, bz, top, width, dx, dz, tanElev, t0 = 0, t1 = Infinity) {
  const len = Math.min(top > 0 ? top / tanElev : 0, t1);
  if (t0 > len) return false;
  let t = (px - bx) * dx + (pz - bz) * dz;
  t = t < t0 ? t0 : t > len ? len : t;
  const ex = px - bx - dx * t;
  const ez = pz - bz - dz * t;
  const r = reach + width;
  return ex * ex + ez * ez < r * r;
}

/**
 * Where real shadows can be seen from a camera, for whoever picks shadow casters (forest.js, groundcover.js;
 * docs/features/pop-in.md "Shade further ahead"): the ground within `plan.fade[1]` of it, inside the shadow map's box, and in view.
 * A shadow that lands behind the rider is not seen, so its caster is left out, which is what pays for the reach ahead; and one
 * shorter than SHORT_SHADE (a rock's, a bush's by day) is under a pixel tall past `plan.short` metres, so it goes there.
 * `plan`: env.js shadowPlan (`plan.half` 0: the whole disc, as it was).
 */
const SHORT_SHADE = 3.6; // m on level ground
export class ShadeView {
  constructor(plan) {
    this.plan = plan;
    this.n = new Float64Array(4); // the view's two sides: outward normals (x, z each)
  }

  /** @param turn, move how far the camera may turn (rad) and travel (m) before the next look */
  look(camera, turn, move) {
    const { fade, half, lead, short } = this.plan;
    const m = camera.matrixWorld.elements;
    const p = camera.projectionMatrix.elements;
    this.x = camera.position.x;
    this.z = camera.position.z;
    this.reach = fade[1] + move;
    this.near = half ? Math.min(this.reach, short + move) : this.reach;
    this.sides = this.side = false;
    if (!half) return this;
    const l = Math.hypot(m[8], m[10]);
    if (l < 1e-3) return this; // (straight down: the whole disc)
    const fx = -m[8] / l;
    const fz = -m[10] / l;
    // the box's two sides along the sun (its centre is `lead` ahead of the camera; env.js Environment.update)
    this.side = true;
    this.cx = this.x + fx * lead;
    this.cz = this.z + fz * lead;
    this.halfW = half + lead * turn + move;
    // the view's sides over the ground: the widest of the picture's four corners, however the camera is pitched and rolled
    let wide = 0;
    for (let i = 0; i < 4; i++) {
      const u = ((i & 1 ? 1 : -1) + p[8]) / p[0];
      const v = ((i & 2 ? 1 : -1) + p[9]) / p[5];
      const dx = m[0] * u + m[4] * v - m[8];
      const dz = m[2] * u + m[6] * v - m[10];
      wide = Math.max(wide, Math.abs(Math.atan2(dz * fx - dx * fz, dx * fx + dz * fz)));
    }
    wide += turn * 1.25; // (a turn of a pitched camera is a little more than that over the ground)
    this.sides = wide < 1.5;
    const back = move + 4;
    this.ox = this.x - fx * back;
    this.oz = this.z - fz * back;
    const s = Math.sin(wide);
    const c = Math.cos(wide);
    this.n.set([-s * fx - c * fz, -s * fz + c * fx, -s * fx + c * fz, -s * fz - c * fx]);
    return this;
  }

  /** Is (x, z) between the view's two sides? */
  sees(x, z) {
    const n = this.n;
    return !this.sides || ((x - this.ox) * n[0] + (z - this.oz) * n[1] <= 0 && (x - this.ox) * n[2] + (z - this.oz) * n[3] <= 0);
  }

  /**
   * Can a thing standing at (bx, bz), `top` m above the lowest ground in view, `width` m either side, throw a shadow there?
   * `tall`: its own height (m).
   */
  casts(bx, bz, top, width, tall = Infinity) {
    const { down, tanElev } = this.plan;
    const reach = tall < SHORT_SHADE * tanElev ? this.near : this.reach;
    if (this.side && Math.abs((bz - this.cz) * down[0] - (bx - this.cx) * down[1]) > this.halfW + width) return false;
    let t0 = 0;
    let t1 = Infinity;
    if (this.sides) {
      for (let i = 0; i < 4; i += 2) {
        const nx = this.n[i];
        const nz = this.n[i + 1];
        const out = (bx - this.ox) * nx + (bz - this.oz) * nz - width; // m outside this side at the foot
        const per = down[0] * nx + down[1] * nz; // ... and how much further out each metre down the shadow
        if (per > 1e-6) t1 = Math.min(t1, -out / per);
        else if (per < -1e-6) t0 = Math.max(t0, out / -per);
        else if (out > 0) return false;
      }
      if (t0 > t1) return false;
    }
    return castsInto(this.x, this.z, reach, bx, bz, top, width, down[0], down[1], tanElev, t0, t1);
  }
}

/**
 * How high the view looks at a point of the picture, as a row to multiply (u, v, 1) by: over 0 is over the horizon (metres up per metre
 * ahead). `down`: v runs down the picture (gpu/post.js; post.js: up).
 */
export function skyRow(cam, out, down = false) {
  const m = cam.matrixWorld.elements;
  const p = cam.projectionMatrix.elements;
  const x = m[1] / p[0];
  const y = (down ? -m[5] : m[5]) / p[5];
  return out.set(2 * x, 2 * y, -x - y - m[9]);
}
