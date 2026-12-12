// Destinations: draws what stands in each destination side trail's clearing (destplan.js sceneLayout says what and
// where; sidetrailplan.js sideScene where the clearing is). The pond's flowers, reeds and lily pads, the kids camp's
// cabins (structures.js buildCabin), fire, flag, tables, dock and canoes, the stone circle with its chair and glowing
// board, Bigfoot's cave mouth and footprints, the bear's berries and jumping fish, and every scene's signs.
//
// Stream, use, drop (CLAUDE.md): a scene is built when the camera comes within BUILD m of it, one at a time and BUDGET ms
// a frame (buildScene is a generator), and
// thrown away past DROP m. Each is a handful of draw calls: one merged mesh of plain colours, one of things that glow,
// one per sign's words, the cabins' instanced logs, the fireflies and fish (moved each frame). The boulders, bushes and
// trees in a clearing are not drawn here: groundcover.js and forest.js take them as they take a side trail's edges.
// The pond's water is water.js's (land.js waterAt). Nothing here is solid: the colliders are sidetrailplan.js's
// SCENE_SOLIDS / SCENE_CABINS, the same headless. docs/features/side-trails.md "Destinations".
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { groundHeight } from './land.js';
import { sideScenes } from './sidetrailplan.js';
import { sceneLayout, KNOLL } from './destplan.js';
import { buildCabin } from './structures.js';

const BUILD = 450; // m from the camera to a clearing's middle when it is built (it lies 90 m and more off the main trail, in the trees)
const DROP = 600; // m when it is thrown away
const BUDGET = 3; // ms a frame of building a scene, at most (but one step: the merge, a sign's canvas, a cabin)
const FONT = '"Trebuchet MS", Verdana, sans-serif';

const _m = new THREE.Matrix4();
const _p = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _e = new THREE.Euler();
const _c = new THREE.Color();

/** Collects coloured, placed geometry and merges it into a few meshes (meshes()). */
class Parts {
  constructor() {
    this.list = [];
  }
  /** geometry `geo` (not kept) at world (x, y, z), turned by yaw (and rx, rz), scaled, in colour hex / [r, g, b]. */
  add(geo, x, y, z, yaw, col, sx = 1, sy = 1, sz = 1, rx = 0, rz = 0) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    _m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, yaw, rz, 'YXZ')), _s.set(sx, sy, sz));
    g.applyMatrix4(_m);
    if (Array.isArray(col)) _c.setRGB(col[0], col[1], col[2]);
    else _c.setHex(col);
    const n = g.attributes.position.count;
    const c = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) c.set([_c.r, _c.g, _c.b], i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'color') g.deleteAttribute(k);
    this.list.push(g);
  }
  /** add, placed in a frame (ox, oy, oz, yaw): local (lx, ly, lz) turned with the frame. */
  local(geo, F, lx, ly, lz, col, sx = 1, sy = 1, sz = 1, yaw = 0, rx = 0, rz = 0) {
    const c = Math.cos(F.yaw);
    const s = Math.sin(F.yaw);
    this.add(geo, F.x + lx * c + lz * s, F.y + ly, F.z - lx * s + lz * c, F.yaw + yaw, col, sx, sy, sz, rx, rz);
  }
  /** Merges what was added into meshes of about `max` vertices each, pushed to `out`: a generator, a merge a step. */
  *meshes(material, out, max = 3000) {
    let chunk = [];
    let n = 0;
    const flush = () => {
      const g = mergeGeometries(chunk);
      for (const p of chunk) p.dispose();
      g.computeBoundingSphere();
      out.push(new THREE.Mesh(g, material));
      chunk = [];
      n = 0;
    };
    for (const g of this.list) {
      chunk.push(g);
      n += g.attributes.position.count;
      if (n >= max) {
        flush();
        yield;
      }
    }
    if (chunk.length) flush();
    this.list.length = 0;
  }
}

// unit shapes (shared; never disposed)
const BOX = new THREE.BoxGeometry(1, 1, 1);
const CYL = new THREE.CylinderGeometry(0.5, 0.5, 1, 8);
const CYL5 = new THREE.CylinderGeometry(0.5, 0.5, 1, 5);
const CONE = new THREE.ConeGeometry(0.5, 1, 6);
const BALL = new THREE.IcosahedronGeometry(0.5, 0);
const BALL1 = new THREE.IcosahedronGeometry(0.5, 1);
const ROCK = new THREE.DodecahedronGeometry(0.5, 0);
const DISC = new THREE.CircleGeometry(0.5, 10).rotateX(-Math.PI / 2);

/** A sign's words: a canvas texture of `lines` (the first bold), `bg` / `fg` colours. */
function signTexture(lines, bg, fg, w = 256, h = 128) {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const g = cv.getContext('2d');
  g.fillStyle = bg;
  g.fillRect(0, 0, w, h);
  g.strokeStyle = fg;
  g.lineWidth = 6;
  g.strokeRect(8, 8, w - 16, h - 16);
  g.fillStyle = fg;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const n = lines.length;
  lines.forEach((t, i) => {
    let px = i === 0 ? 34 : 24;
    g.font = `800 ${px}px ${FONT}`;
    const tw = g.measureText(t).width;
    if (tw > w - 36) g.font = `800 ${Math.floor((px * (w - 36)) / tw)}px ${FONT}`;
    g.fillText(t, w / 2, h * ((i + 1) / (n + 1)) + (i === 0 ? -2 : 4));
  });
  const map = new THREE.CanvasTexture(cv);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

/**
 * Builds scene q, a step at a time (a generator: Destinations.update runs it within BUDGET ms a frame, so preparing it
 * never holds up a frame); returns { group, flies?, fish?, dispose() }.
 */
function* buildScene(q, material, glow, timber) {
  const L = sceneLayout(q);
  const P = new Parts(); // plain colours
  const G = new Parts(); // glowing
  const group = new THREE.Group();
  group.name = 'dest:' + q.id;
  const owned = []; // textures and materials made for this scene
  const gy = (x, z) => groundHeight(x, z);
  const water = q.pond ? q.pond.level : 0;
  const stones = new Map();
  const anim = { flies: [], fish: [] };
  const board = (rec, w, h, lines, bg, fg, postH, posts) => {
    // a sign: posts and a board with its words, facing along rec.yaw
    const y = gy(rec.x, rec.z);
    const F = { x: rec.x, y, z: rec.z, yaw: rec.yaw };
    for (const lx of posts) P.local(BOX, F, lx, postH / 2, -0.06, 0x5b4630, 0.1, postH, 0.1);
    P.local(BOX, F, 0, postH - h / 2, 0, 0x6b4f33, w + 0.08, h + 0.08, 0.06);
    const map = signTexture(lines, bg, fg, 256, Math.round((256 * h) / w));
    const mat = new THREE.MeshLambertMaterial({ map, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.35 });
    owned.push(map, mat);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    const c = Math.cos(rec.yaw);
    const s = Math.sin(rec.yaw);
    face.position.set(rec.x + 0.035 * s, y + postH - h / 2, rec.z + 0.035 * c);
    face.rotation.y = rec.yaw;
    owned.push(face.geometry);
    group.add(face);
  };
  for (const r of L.props) if (r.type === 'stone') stones.set(r.i, r);

  let n = 0;
  for (const r of L.props) {
    if (++n % 4 === 0) yield;
    const y = gy(r.x, r.z);
    const F = { x: r.x, y, z: r.z, yaw: r.yaw };
    const s = r.s ?? 1;
    switch (r.type) {
      case 'flower': {
        P.local(CYL5, F, 0, 0.16 * s, 0, 0x4f8a2e, 0.025, 0.32 * s, 0.025);
        P.local(BALL, F, 0, 0.34 * s, 0, r.c, 0.13 * s, 0.07 * s, 0.13 * s);
        P.local(BALL, F, 0.06, 0.1 * s, 0, 0x5f9a38, 0.12, 0.03, 0.06, 0.4);
        break;
      }
      case 'reed': {
        for (let k = 0; k < 3; k++) {
          const a = k * 2.1;
          const h = (0.9 + 0.25 * k) * s;
          P.local(CONE, F, Math.sin(a) * 0.1, h / 2, Math.cos(a) * 0.1, 0x6f8f3a, 0.05, h, 0.05, 0, 0.08 * Math.sin(a), 0.08 * Math.cos(a));
        }
        P.local(CYL5, F, 0, 1.0 * s, 0, 0x5a3a22, 0.06, 0.22, 0.06);
        break;
      }
      case 'lily': {
        F.y = water + 0.02;
        P.local(DISC, F, 0, 0, 0, 0x3f7f35, 0.55 * s, 1, 0.55 * s);
        if (r.bloom) P.local(CONE, F, 0.05, 0.06, 0.05, 0xf3c6d8, 0.14, 0.12, 0.14);
        break;
      }
      case 'logbench':
        P.local(CYL, F, 0, 0.24, 0, 0x7a5636, 0.44, 1.8, 0.44, 0, 0, Math.PI / 2);
        P.local(CYL, F, 0.905, 0.24, 0, 0xb08a5c, 0.42, 0.02, 0.42, 0, 0, Math.PI / 2);
        break;
      case 'firepit': {
        for (let k = 0; k < 9; k++) {
          const a = (k / 9) * Math.PI * 2;
          P.local(ROCK, F, Math.sin(a) * 0.75, 0.1, Math.cos(a) * 0.75, 0x7d7a74, 0.32, 0.22, 0.3, a);
        }
        for (let k = 0; k < 4; k++) {
          const a = (k / 4) * Math.PI * 2 + 0.3;
          P.local(CYL5, F, Math.sin(a) * 0.18, 0.3, Math.cos(a) * 0.18, 0x4a3524, 0.09, 0.7, 0.09, a, 0.5, 0);
        }
        G.local(CONE, F, 0, 0.18, 0, [2.6, 1.0, 0.25], 0.36, 0.36, 0.36);
        G.local(CONE, F, 0.05, 0.3, -0.03, [2.8, 1.8, 0.4], 0.18, 0.4, 0.18);
        break;
      }
      case 'flagpole': {
        P.local(CYL, F, 0, 3.5, 0, 0xd8d8d0, 0.09, 7, 0.09);
        P.local(BALL, F, 0, 7.05, 0, 0xe8c040, 0.16, 0.16, 0.16);
        P.local(BOX, F, 0.75, 6.4, 0, 0x2f8f4a, 1.4, 0.85, 0.03);
        P.local(BOX, F, 0.75, 6.4, 0.02, 0xf2e6c0, 0.5, 0.3, 0.02); // (a pine on the camp flag, more or less)
        break;
      }
      case 'table': {
        P.local(BOX, F, 0, 0.76, 0, 0x8a6440, 1.8, 0.06, 0.78);
        for (const lz of [-0.62, 0.62]) P.local(BOX, F, 0, 0.45, lz, 0x7a5636, 1.8, 0.05, 0.26);
        for (const lx of [-0.7, 0.7]) {
          for (const sd of [-1, 1]) P.local(BOX, F, lx, 0.38, sd * 0.32, 0x6a4a2e, 0.07, 0.8, 0.07, 0, sd * 0.45, 0);
        }
        break;
      }
      case 'dock': {
        F.y = q.y + 0.12;
        const len = r.len ?? 6;
        for (let k = 0; k < Math.round(len / 0.32); k++) P.local(BOX, F, 0, 0.06, -len / 2 + 0.16 + k * 0.32, k % 3 ? 0x8f6a44 : 0x7f5c3a, 1.6, 0.06, 0.28);
        for (let k = 0; k <= 3; k++) for (const lx of [-0.75, 0.75]) P.local(CYL5, F, lx, -0.5, -len / 2 + (k * len) / 3, 0x5b4630, 0.14, 1.3, 0.14);
        break;
      }
      case 'canoe': {
        const yy = Math.max(y, water + 0.05);
        F.y = yy;
        P.local(BALL1, F, 0, 0.12, 0, r.c, 0.8, 0.5, 3.6);
        P.local(BOX, F, 0, 0.3, 0, 0x2a2420, 0.62, 0.04, 2.6); // (its open top, dark inside)
        P.local(BOX, F, 0, 0.28, 0, 0xc8a070, 0.7, 0.04, 0.08);
        break;
      }
      case 'campsign':
        yield;
        board(r, 2.6, 0.95, r.text, '#5b3a22', '#f3ead8', 2.4, [-1.3, 1.3]);
        break;
      case 'smallsign':
        yield;
        board(r, 1.3, 0.62, r.text, '#5b3a22', '#f3ead8', 1.4, [0]);
        break;
      case 'warnsign':
        yield;
        board(r, 1.5, 0.95, r.text, '#f2c230', '#1d1a14', 2.2, [0]);
        break;
      case 'stone': {
        const tone = 0.1 + 0.04 * ((r.i * 7) % 5) / 5; // (linear: [r, g, b] colours are setRGB's, so 0.1 shows as a weathered grey, 0.45 read near white)
        P.local(BOX, F, 0, r.h / 2 - 0.15, 0, [tone, tone * 0.98, tone * 0.93], r.w, r.h, r.d, 0, r.lean, 0);
        P.local(ROCK, F, 0, r.h - 0.12, 0, [tone * 0.95, tone * 0.93, tone * 0.88], r.w * 0.9, 0.28, r.d * 0.9);
        break;
      }
      case 'lintel': {
        const a = stones.get(r.i);
        const b = stones.get((r.i + 1) % r.N);
        if (!a || !b) break;
        const ya = gy(a.x, a.z) + a.h - 0.1;
        const yb = gy(b.x, b.z) + b.h - 0.1;
        const top = Math.min(ya, yb) + 0.2;
        const len = Math.hypot(b.x - a.x, b.z - a.z) + 1.0;
        P.add(BOX, (a.x + b.x) / 2, top, (a.z + b.z) / 2, Math.atan2(b.x - a.x, b.z - a.z), [0.11, 0.105, 0.1], 0.8, 0.45, len);
        break;
      }
      case 'chair': {
        // a lone green folding chair, facing the board
        P.local(BOX, F, 0, 0.45, 0, 0x2f6f4a, 0.48, 0.03, 0.44);
        P.local(BOX, F, 0, 0.75, -0.22, 0x2f6f4a, 0.48, 0.45, 0.03, 0, -0.15, 0);
        for (const lx of [-0.23, 0.23]) {
          P.local(CYL5, F, lx, 0.24, 0, 0xb8b8b8, 0.025, 0.62, 0.025, 0, 0.62, 0);
          P.local(CYL5, F, lx, 0.24, 0, 0xb8b8b8, 0.025, 0.62, 0.025, 0, -0.62, 0);
          P.local(CYL5, F, lx, 0.62, -0.2, 0xb8b8b8, 0.025, 0.55, 0.025, 0, -0.15, 0);
        }
        break;
      }
      case 'oddboard': {
        // a onewheel stood on its tail, glowing like a charger left on
        P.local(BOX, F, 0, 0.62, 0, 0x1d1d22, 0.27, 1.05, 0.1);
        P.local(CYL, F, 0, 0.62, 0.02, 0x222222, 0.3, 0.28, 0.3, 0, 0, Math.PI / 2);
        G.local(BOX, F, 0.145, 0.62, 0, [0.3, 2.6, 2.2], 0.025, 1.06, 0.11);
        G.local(BOX, F, -0.145, 0.62, 0, [0.3, 2.6, 2.2], 0.025, 1.06, 0.11);
        G.local(BOX, F, 0, 1.15, 0, [0.6, 2.8, 2.4], 0.3, 0.03, 0.11);
        G.local(DISC, F, 0, 0.03, 0, [0.12, 0.55, 0.5], 1.8, 1, 1.8); // (a pool of its light on the ground)
        break;
      }
      case 'firefly':
        anim.flies.push(r);
        break;
      case 'fish':
        anim.fish.push(r);
        break;
      case 'print': {
        F.y = y + 0.025;
        const fl = r.flip ? -1 : 1;
        P.local(DISC, F, 0, 0, 0, 0x3b2a1c, 0.32, 1, 0.62);
        P.local(DISC, F, 0, 0, 0.42, 0x3b2a1c, 0.3, 1, 0.3);
        for (let k = 0; k < 5; k++) P.local(DISC, F, fl * (-0.14 + k * 0.07), 0, 0.62 - Math.abs(k - 1.5) * 0.02, 0x3b2a1c, 0.08, 1, 0.09);
        break;
      }
      case 'berries': {
        for (let k = 0; k < 9; k++) {
          const a = k * 2.4 + r.yaw;
          const rr = (0.35 + 0.15 * ((k * 3) % 4) / 3) * s;
          P.local(BALL, F, Math.sin(a) * rr, (0.35 + 0.08 * (k % 5)) * s, Math.cos(a) * rr, k % 3 ? 0x2b3a8f : 0xb02a3a, 0.09, 0.09, 0.09);
        }
        break;
      }
      case 'stump':
        P.local(CYL, F, 0, 0.27, 0, 0x6a4a2e, 0.76, 0.6, 0.76);
        P.local(CYL, F, 0, 0.575, 0, 0xc8a070, 0.7, 0.02, 0.7);
        break;
      case 'cave':
        yield* caveMouth(P, q, r, gy);
        break;
      default:
        break;
    }
  }
  yield;
  const made = [];
  yield* P.meshes(material, made);
  for (const pm of made) {
    pm.castShadow = pm.receiveShadow = true;
    group.add(pm);
  }
  yield;
  made.length = 0;
  yield* G.meshes(glow, made);
  for (const gm of made) group.add(gm);
  for (const c of L.cabins) {
    yield;
    group.add(buildCabin(c, timber));
  }
  // the moving bits: fireflies and fish
  let flies = null;
  if (anim.flies.length) {
    flies = new THREE.InstancedMesh(BALL, glow, anim.flies.length);
    flies.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(anim.flies.length * 3), 3);
    flies.frustumCulled = false;
    group.add(flies);
  }
  let fish = null;
  if (anim.fish.length) {
    fish = new THREE.InstancedMesh(BALL1, material, anim.fish.length);
    fish.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(anim.fish.length * 3), 3);
    for (let i = 0; i < anim.fish.length; i++) fish.setColorAt(i, _c.setHex(0xc86a3a));
    fish.frustumCulled = false;
    group.add(fish);
  }
  return {
    q,
    group,
    flies,
    fish,
    anim,
    base: anim.flies.map((r) => gy(r.x, r.z)),
    water,
    dispose() {
      group.traverse((o) => {
        if (o.isInstancedMesh) o.dispose();
        if (o.isMesh && o.geometry && !SHARED.has(o.geometry)) o.geometry.dispose();
      });
      for (const t of owned) t.dispose();
    },
  };
}
const SHARED = new Set([BOX, CYL, CYL5, CONE, BALL, BALL1, ROCK, DISC]);

/**
 * Bigfoot's cave mouth: a dark arch laid on the knoll's steep face (destplan.js KNOLL), its rim of rock. A grid over the
 * arch, each point found up the face where the ground is that high, nudged out toward the yard: a hole in the hill
 * from the trail's side, whatever the hill's exact shape.
 */
function* caveMouth(P, q, r, gy) {
  const fx = Math.sin(r.yaw); // toward the trail (local +b)
  const fz = Math.cos(r.yaw);
  const base = gy(r.x + fx * 0.6, r.z + fz * 0.6) - 0.05;
  const W = r.w;
  const H = r.h;
  const NA = 10;
  const NT = 7;
  const pos = [];
  const col = [];
  const pt = (a, t) => {
    // up the face along -b from the yard, to where the ground stands t*H above the yard
    const want = base + t * H;
    let lo = 1.5;
    let hi = -(KNOLL.r + 2);
    const ax = r.x + fz * a;
    const az = r.z - fx * a;
    for (let k = 0; k < 18; k++) {
      const mid = (lo + hi) / 2;
      if (gy(ax + fx * mid, az + fz * mid) < want) lo = mid;
      else hi = mid;
    }
    return [ax + fx * (lo + 0.12), want + 0.04, az + fz * (lo + 0.12)];
  };
  const grid = [];
  for (let i = 0; i <= NA; i++) {
    const u = i / NA;
    const a = (u - 0.5) * W;
    const top = Math.sqrt(Math.max(0, 1 - (2 * u - 1) ** 2)) * 0.45 + 0.55; // (an arch: straight sides, a round top)
    const row = [];
    for (let j = 0; j <= NT; j++) {
      row.push(pt(a, (j / NT) * top));
      yield; // (each point is 18 looks at the ground)
    }
    grid.push(row);
  }
  for (let i = 0; i < NA; i++) {
    for (let j = 0; j < NT; j++) {
      const quad = [grid[i][j], grid[i + 1][j], grid[i + 1][j + 1], grid[i][j], grid[i + 1][j + 1], grid[i][j + 1]];
      for (const v of quad) pos.push(...v);
      const edge = Math.min(i, NA - 1 - i, NT - 1 - j);
      const k = edge === 0 ? 0.09 : 0.03; // (darkest deep in)
      for (let n = 0; n < 6; n++) col.push(k, k * 0.9, k * 0.8);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  // (its normals point out of the hole toward the yard whichever way the quads wind)
  const nrm = g.attributes.normal;
  for (let i = 0; i < nrm.count; i++) nrm.setXYZ(i, fx * 0.7, 0.7, fz * 0.7);
  P.list.push(g);
  // the rim: rocks round the arch
  for (let k = 0; k <= 8; k++) {
    const u = k / 8;
    const ang = Math.PI * u;
    const a = -Math.cos(ang) * (W / 2 + 0.35);
    const t = Math.sin(ang) * 1.0;
    const [x, y, z] = pt(a, Math.min(1, 0.5 + t * 0.5) * (k === 0 || k === 8 ? 0.35 : 1));
    P.add(ROCK, x + fx * 0.2, y, z + fz * 0.2, k * 1.3, [0.13, 0.12, 0.11], 0.9, 0.7, 0.8);
  }
}

/** The destinations' scenes near the camera, built and dropped as it moves. */
export class Destinations {
  constructor(scene, timber) {
    this.group = new THREE.Group();
    this.group.name = 'destinations';
    scene.add(this.group);
    this.timber = timber; // structures.js's material: the camp's cabins are its cabins
    this.material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, metalness: 0 });
    this.glow = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, fog: true }); // (brighter than white: it blooms where bloom is on)
    this.built = new Map(); // trail index -> built scene
    this._near = [];
    this.time = 0;
    this.job = null; // the scene being built: { k, it } (buildScene's steps)
  }

  update(camera, dt = 0) {
    this.time += dt;
    const { x, z } = camera.position;
    for (const [k, b] of this.built) {
      if (Math.hypot(b.q.x - x, b.q.z - z) > DROP) {
        this.group.remove(b.group);
        b.dispose();
        this.built.delete(k);
      }
    }
    if (this.job) {
      // a few of its steps a frame, BUDGET ms at most, then it joins the scene whole (450 m off, behind the trees)
      const t0 = performance.now();
      let r;
      do r = this.job.it.next();
      while (!r.done && performance.now() - t0 < BUDGET);
      if (r.done) {
        this.built.set(this.job.k, r.value);
        this.group.add(r.value.group);
        this.job = null;
      }
    } else {
      this._near.length = 0;
      for (const q of sideScenes(z - BUILD, z + BUILD, this._near)) {
        if (this.built.has(q.trail) || Math.hypot(q.x - x, q.z - z) > BUILD) continue;
        this.job = { k: q.trail, it: buildScene(q, this.material, this.glow, this.timber) }; // (one at a time)
        break;
      }
    }
    for (const b of this.built.values()) this._animate(b);
  }

  _animate(b) {
    const t = this.time;
    if (b.flies) {
      b.anim.flies.forEach((r, i) => {
        const ph = r.ph + t * 0.6;
        const on = 0.5 + 0.5 * Math.sin(t * 2.3 + r.ph * 3);
        _m.compose(_p.set(r.x + 0.6 * Math.sin(ph), b.base[i] + r.h + 0.25 * Math.sin(ph * 1.7), r.z + 0.6 * Math.cos(ph * 0.8)), _q.identity(), _s.setScalar(0.07));
        b.flies.setMatrixAt(i, _m);
        b.flies.setColorAt(i, _c.setRGB(1.6 * on + 0.1, 2.2 * on + 0.15, 0.4 * on));
      });
      b.flies.instanceMatrix.needsUpdate = true;
      b.flies.instanceColor.needsUpdate = true;
    }
    if (b.fish) {
      b.anim.fish.forEach((r, i) => {
        // now and then a fish jumps: a short arc out of the pool and back in
        const T = 5.5;
        const u = ((t + r.ph * 2) % T) / 0.9;
        _s.set(0.12, 0.12, 0.34); // (never a zero scale: three.js divides an instance's normal by it, and one NaN pixel blacks out the frame through bloom)
        const y = u > 1 ? b.water - 3 : b.water + 0.5 * Math.sin(u * Math.PI) - 0.05; // (between jumps it waits under the pond's floor)
        const along = (u - 0.5) * 0.8;
        _q.setFromEuler(_e.set(-Math.cos(Math.min(1, u) * Math.PI) * 0.9, r.yaw, 0, 'YXZ'));
        _m.compose(_p.set(r.x + Math.sin(r.yaw) * along, y, r.z + Math.cos(r.yaw) * along), _q, _s);
        b.fish.setMatrixAt(i, _m);
      });
      b.fish.instanceMatrix.needsUpdate = true;
    }
  }
}
