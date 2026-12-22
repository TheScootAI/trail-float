// Great lakes: what you see of them. land.js owns the lake (its shore, the trail round its end,
// the island, the beach: greatLake / waterAt) and lakeplan.js says what stands where (the dock,
// the boats, the birds); this lays one sheet of water over each lake and draws the things.
//
// One sheet a lake, one draw call: the ordinary water (water.js) is a mesh per 32 m cell at 1 m
// a vertex, which for 8 hectares would be eighty draw calls and 160k triangles. Here the open
// water is 8 m blocks of two triangles and only the blocks the shore runs through are cut finer.
//
// The things are a handful of instanced meshes per lake, in the manner of structures.js: timber
// boxes and logs in the shared timber material (the dock, the benches, the rack), painted boxes
// (reeds, the lifebuoy, oars, masts, the angler), lily pads, hulls, sails and birds. Nothing is
// downloaded. Boats bob and the birds paddle on game time, so a pause stops them; what moves is
// a few dozen matrices a frame. Everything has a bounding sphere and is view-culled by three,
// and a lake is only built within BUILD of the camera.

import * as THREE from 'three';
import { unitBox as toonBox, unitLog as toonLog } from '../toon/kit.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { groundHeight, trailGreatLakes, waterAt, PLACE_PERIOD } from './land.js';
import { birdAt, boatAt, lakeCollide, lakeCollideAbove, lakePlan, DECK, DOCK_HEAD, DOCK_LENGTH, DOCK_WIDTH } from './lakeplan.js';
import { buildCabin } from './structures.js';
import { makeWaterMaterial } from './water.js';
import { mirror, waterDepth, STRIDE } from './watermirror.js';
import { makeRng } from '../util.js';
import { KIT, LOOK2 } from '../styles.js';

const BUILD = 520; // a lake is built when the camera is within this of its middle along the route ...
const DROP = 600; // ... and dropped beyond this
const BLOCK = 8; // m: open water
const FINE = 2; // m: along the shore
const _w = { level: 0, depth: 0, ford: 0, shelf: 0 };

/** One sheet over the whole lake: coarse where it is deep on every side, fine where the shore runs. */
function buildSheet(p) {
  const pos = [];
  const shore = [];
  const idx = [];
  const sd = (u, v) => waterAt(p.xc + p.side * u, p.s0 + v);
  const vert = (u, v, d) => {
    pos.push(p.xc + p.side * u, p.water, p.s0 + v);
    shore.push(LOOK2 ? -Math.max(waterDepth(waterAt(p.xc + p.side * u, p.s0 + v, _w), _w), -4) : Math.min(d, 4)); // (LOOK2: less the metres of water over the bed)
    return pos.length / 3 - 1;
  };
  const quad = (a, b, c, d) => (p.side > 0 ? idx.push(a, c, b, b, c, d) : idx.push(a, b, c, b, d, c)); // (u runs the other way on the other side: keep the faces up)
  const n = BLOCK / FINE;
  const row = new Float32Array((n + 1) * (n + 1));
  const ids = new Int32Array((n + 1) * (n + 1));
  for (let v0 = -176; v0 < 176; v0 += BLOCK) {
    for (let u0 = -Math.ceil((p.len + 8) / BLOCK) * BLOCK; u0 < p.bulge + 8; u0 += BLOCK) {
      const c = [sd(u0, v0), sd(u0 + BLOCK, v0), sd(u0, v0 + BLOCK), sd(u0 + BLOCK, v0 + BLOCK)];
      const mid = sd(u0 + BLOCK / 2, v0 + BLOCK / 2);
      if (Math.min(...c, mid) > BLOCK) continue; // dry
      if (Math.max(...c, mid) < -5) {
        quad(vert(u0, v0, c[0]), vert(u0 + BLOCK, v0, c[1]), vert(u0, v0 + BLOCK, c[2]), vert(u0 + BLOCK, v0 + BLOCK, c[3]));
        continue;
      }
      for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) row[j * (n + 1) + i] = sd(u0 + i * FINE, v0 + j * FINE);
      ids.fill(-1);
      const at = (i, j) => {
        const k = j * (n + 1) + i;
        if (ids[k] < 0) ids[k] = vert(u0 + i * FINE, v0 + j * FINE, row[k]);
        return ids[k];
      };
      for (let j = 0; j < n; j++) {
        for (let i = 0; i < n; i++) {
          const k = j * (n + 1) + i;
          // the sheet runs a little past the shore, so the waterline is where it meets the ground
          if (Math.min(row[k], row[k + 1], row[k + n + 1], row[k + n + 2]) > 1.5) continue;
          quad(at(i, j), at(i + 1, j), at(i, j + 1), at(i + 1, j + 1));
        }
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('aShore', new THREE.Float32BufferAttribute(shore, 1));
  geo.setIndex(idx);
  geo.computeBoundingSphere();
  return geo;
}

/**
 * The sand of the beach: a patch laid on the ground where the arc comes nearest the water,
 * fading out at its edges and under the water. (The terrain's own material knows trail, grass
 * and forest floor; a strip this small is not worth a fourth layer in it.) The beach shelves
 * at a steady gentle grade (land.js), so a patch sampled every metre lies on the coarser ground
 * tiles drawn far off as well as on the near ones.
 */
function buildSand(p) {
  const R = p.beach.r + 8;
  const n = 2 * R;
  const pos = [];
  const col = [];
  const idx = [];
  for (let j = 0; j <= n; j++) {
    for (let i = 0; i <= n; i++) {
      const x = p.beach.x - R + i;
      const z = p.beach.z - R + j;
      const sd = waterAt(x, z);
      const far = Math.hypot(x - p.beach.x, z - p.beach.z);
      const ragged = 2.5 * Math.sin(x * 0.9) * Math.sin(z * 0.7);
      // whole from the waterline to 4.5 m up the bank; gone by the tread, by 2 m out into the water and at the patch's rim
      const a = Math.max(0, Math.min(1, (R - 4 + ragged - far) / 6)) * Math.max(0, Math.min(1, (sd + 2.2) / 1.2)) * Math.max(0, Math.min(1, (6.0 + ragged * 0.3 - sd) / 1.5));
      pos.push(x, groundHeight(x, z) + 0.02, z);
      const g = 0.92 + 0.08 * Math.sin(x * 3.1 + z * 1.7);
      col.push(0.5 * g, 0.44 * g, 0.31 * g, a);
    }
  }
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const k = j * (n + 1) + i;
      if (col[k * 4 + 3] + col[(k + 1) * 4 + 3] + col[(k + n + 1) * 4 + 3] + col[(k + n + 2) * 4 + 3] === 0) continue;
      idx.push(k, k + n + 1, k + 1, k + 1, k + n + 1, k + n + 2);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

// --- shapes ---------------------------------------------------------------------------
const BOX = KIT === 'pixar' ? toonBox() : new THREE.BoxGeometry(1, 1, 1);
const LOG = KIT === 'pixar' ? toonLog() : new THREE.CylinderGeometry(0.5, 0.5, 1, 9).rotateZ(Math.PI / 2); // a unit log lying along x
const DISC = new THREE.CylinderGeometry(0.5, 0.5, 1, 9); // a unit disc, axis up: lily pads
const SAIL = new THREE.BufferGeometry(); // a unit right triangle in the y-z plane: luff up y, foot along +z
SAIL.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, 1, 0, 0, 0, 1], 3));
SAIL.setAttribute('normal', new THREE.Float32BufferAttribute([1, 0, 0, 1, 0, 0, 1, 0, 0], 3));

/**
 * An open hull: unit length along z (bow at +z), unit beam, unit depth (y = 0 at the keel
 * amidships, 1 at the gunwale). Pointed at the bow, full at the stern, with a little rocker
 * and sheer; stretched per boat into a rowboat, a canoe or a sailboat's hull. The top strake
 * is a darker band (vertex colour), so every boat has a rubbing strake for nothing.
 */
function makeHull() {
  const pos = [];
  const col = [];
  const idx = [];
  const NS = 11;
  const prof = [[0, 0], [0.5, 0.06], [0.86, 0.36], [0.98, 0.8], [1, 1]]; // (fraction of the half beam, fraction of the depth)
  for (let i = 0; i < NS; i++) {
    const t = i / (NS - 1) - 0.5; // -0.5 stern .. 0.5 bow
    const e = Math.abs(2 * t);
    const half = 0.5 * Math.pow(Math.max(0, 1 - Math.pow(e, t > 0 ? 2.2 : 4.5)), 0.6);
    const keel = 0.2 * Math.pow(e, 2.6);
    const sheer = 1 + 0.16 * e * e;
    for (const side of [-1, 1]) {
      for (let j = 0; j < prof.length; j++) {
        if (side > 0 && j === 0) continue; // the keel line is shared
        const y = keel + (sheer - keel) * prof[j][1];
        pos.push(side * half * prof[j][0], y, t);
        const shade = j === prof.length - 1 ? 0.5 : 1;
        col.push(shade, shade, shade);
      }
    }
  }
  const per = prof.length * 2 - 1; // vertices a station: 5 down the port side, 4 up the starboard
  // order across a station, port gunwale to starboard gunwale
  const across = (i) => [4, 3, 2, 1, 0, 5, 6, 7, 8].map((k) => i * per + k);
  for (let i = 0; i + 1 < NS; i++) {
    const a = across(i);
    const b = across(i + 1);
    for (let j = 0; j + 1 < a.length; j++) idx.push(a[j], b[j], a[j + 1], a[j + 1], b[j], b[j + 1]);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

/** A duck, bill toward +z, afloat with its waterline at y = 0: about 0.4 m long. A goose is the same bird scaled up, its neck stretched. */
function makeBird() {
  const part = (geo, x, y, z, rgb, rx = 0) => {
    const g = geo.toNonIndexed();
    g.rotateX(rx);
    g.translate(x, y, z);
    const n = g.attributes.position.count;
    const c = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) c.set(rgb, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    g.deleteAttribute('uv');
    return g;
  };
  const body = new THREE.SphereGeometry(0.5, 7, 5).scale(0.2, 0.15, 0.36);
  return mergeGeometries([
    part(body, 0, 0.045, 0, [1, 1, 1]),
    part(new THREE.BoxGeometry(0.1, 0.05, 0.12), 0, 0.1, -0.2, [1.5, 1.5, 1.5], -0.5), // tail, cocked up
    part(new THREE.BoxGeometry(0.055, 0.13, 0.06), 0, 0.15, 0.13, [0.9, 0.9, 0.9]), // neck
    part(new THREE.BoxGeometry(0.085, 0.075, 0.11), 0, 0.235, 0.15, [0.22, 0.42, 0.26]), // head
    part(new THREE.BoxGeometry(0.045, 0.022, 0.07), 0, 0.22, 0.235, [2.2, 1.5, 0.3]), // bill
  ]);
}
const HULL = makeHull();
const BIRD = makeBird();

const TIMBER = [1.0, 0.86, 0.7];
const GREY_TIMBER = [0.92, 0.9, 0.86]; // a dock weathers silver
const _m = new THREE.Matrix4();
const _b = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _c = new THREE.Color();
const _e = new THREE.Euler();
const _pose = { x: 0, z: 0, yaw: 0, bob: 0, roll: 0, pitch: 0 };
const shade = (rgb, k) => [rgb[0] * k, rgb[1] * k, rgb[2] * k];

/** A list of instances [x, y, z, sx, sy, sz, rgb, yaw, rz, rx] as one InstancedMesh (with `spare` more slots after them). */
function instanced(geometry, material, list, spare = 0) {
  const mesh = new THREE.InstancedMesh(geometry, material, list.length + spare);
  list.forEach(([x, y, z, sx, sy, sz, rgb, yaw = 0, rz = 0, rx = 0], i) => {
    mesh.setMatrixAt(i, _m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, yaw, rz, 'YXZ')), _s.set(sx, sy, sz)));
    mesh.setColorAt(i, _c.setRGB(rgb[0], rgb[1], rgb[2]));
  });
  for (let i = list.length; i < list.length + spare; i++) {
    mesh.setMatrixAt(i, _m.makeScale(0, 0, 0));
    mesh.setColorAt(i, _c.setRGB(1, 1, 1));
  }
  return mesh;
}

// What each kind of boat is made of. `hull` is [length, beam, depth, draught]; `parts` are
// boxes in the boat's own frame (origin on the waterline amidships, +z the bow, +x to port):
// [x, y, z, sx, sy, sz, rgb, yaw, rz, rx]; `sails` are [x, y, z, height, foot (negative: aft), yaw].
const WOOD = [0.5, 0.36, 0.22];
const BOATS = {
  rowboat: {
    hull: [3.5, 1.4, 0.52, 0.16],
    paint: [[0.62, 0.16, 0.12], [0.16, 0.34, 0.5], [0.12, 0.36, 0.3]], // (not a pale one: the third lies on the sand)
    parts: [
      [0, 0.2, -0.75, 1.16, 0.04, 0.24, WOOD], // thwarts
      [0, 0.2, 0.45, 1.2, 0.04, 0.24, WOOD],
      [0, 0.16, -1.42, 0.7, 0.04, 0.3, WOOD], // stern seat
      [0, -0.04, 0, 0.7, 0.03, 2.5, shade(WOOD, 0.8)], // bottom boards
      [0.68, 0.4, -0.25, 0.05, 0.05, 2.3, shade(WOOD, 1.4), 0.12, 0, 0.1], // oars, shipped
      [-0.68, 0.4, -0.25, 0.05, 0.05, 2.3, shade(WOOD, 1.4), -0.12, 0, 0.1],
    ],
  },
  canoe: {
    hull: [4.7, 0.9, 0.4, 0.1],
    paint: [[0.12, 0.4, 0.26], [0.7, 0.2, 0.12], [0.85, 0.62, 0.15]],
    parts: [
      [0, 0.2, -1.2, 0.62, 0.035, 0.2, WOOD],
      [0, 0.2, 1.1, 0.6, 0.035, 0.2, WOOD],
      [0, 0.22, 0, 0.84, 0.04, 0.06, WOOD], // the yoke
    ],
  },
  fishing: {
    hull: [4.3, 1.65, 0.6, 0.18],
    paint: [[0.5, 0.56, 0.52]],
    parts: [
      [0, 0.24, -1.0, 1.36, 0.04, 0.28, WOOD],
      [0, 0.24, 0.6, 1.4, 0.04, 0.28, WOOD],
      [0, 0.3, -2.0, 0.34, 0.5, 0.26, [0.12, 0.12, 0.13]], // outboard
      // somebody fishing: legs, body, head, a straw hat; the rod over the side and its line
      [0.05, 0.36, -0.86, 0.34, 0.2, 0.44, [0.2, 0.25, 0.4]],
      [0.05, 0.72, -1.0, 0.4, 0.56, 0.26, [0.7, 0.16, 0.12]],
      [0.05, 1.12, -0.99, 0.2, 0.22, 0.21, [0.85, 0.62, 0.48]],
      [0.05, 1.25, -0.99, 0.46, 0.03, 0.46, [0.86, 0.74, 0.42]],
      [0.05, 1.3, -0.99, 0.24, 0.1, 0.24, [0.86, 0.74, 0.42]],
      [1.25, 1.3, -0.72, 2.3, 0.025, 0.025, [0.1, 0.1, 0.1], 0.12, 0.42],
      [2.28, 0.86, -0.85, 0.012, 1.75, 0.012, [0.9, 0.9, 0.9]],
      [2.28, 0.0, -0.85, 0.08, 0.06, 0.08, [1.6, 0.3, 0.2]], // the float
    ],
  },
  sailboat: {
    hull: [5.8, 1.9, 0.85, 0.3],
    paint: [[0.92, 0.92, 0.88]],
    parts: [
      [0, 0.72, 0.5, 1.2, 0.36, 1.9, [0.9, 0.9, 0.86]], // cabin top
      [0, 0.74, 0.5, 1.24, 0.1, 1.5, [0.12, 0.25, 0.4]], // its windows, a dark band
      [0, 3.9, 0.9, 0.08, 6.6, 0.08, [0.82, 0.8, 0.74]], // mast
      [0.17, 1.3, -0.5, 0.06, 0.06, 2.8, [0.82, 0.8, 0.74], 0.12], // boom
      [0, 0.42, -2.0, 1.2, 0.05, 1.3, WOOD], // cockpit sole
      [0, 0.75, -2.2, 0.05, 0.5, 0.05, WOOD], // tiller post
    ],
    sails: [
      [0, 1.36, 0.86, 5.7, -2.7, 0.12],
      [0, 1.05, 1.0, 5.0, 1.75, 0.1],
    ],
  },
};
const BIRDS = {
  duck: { size: [1, 1, 1], colours: [[0.42, 0.33, 0.24], [0.5, 0.47, 0.42]] },
  goose: { size: [1.75, 2.0, 1.85], colours: [[0.62, 0.6, 0.56], [0.95, 0.95, 0.93]] },
};

/** LOOK2: what of a lake's things the water mirrors, as plain uprights (watermirror.js `things`): the reeds, the dock, then the boats (floatAt keeps them). */
function mirroredThings(p, plan, movers) {
  const out = [];
  const add = (x, z, foot, high, half, rgb) => out.push(x, z, foot, p.water, -2, high, half, rgb[0], rgb[1], rgb[2], 0);
  for (const r of plan.reeds) add(r.x, r.z, 0, Math.max(groundHeight(r.x, r.z) - p.water, 0) + r.h, 0.03, [0.085, 0.15, 0.045]);
  const d = plan.dock;
  for (const post of d.posts) add(post.x, post.z, 0, DECK + 0.46, 0.095, [0.3, 0.29, 0.28]);
  for (let a = 0.6; a < DOCK_LENGTH; a += 1.2) add(d.x + d.ux * a, d.z + d.uz * a, DECK - 0.25, 0.27, a > DOCK_LENGTH - 1.9 ? DOCK_HEAD / 2 : 0.75, [0.3, 0.29, 0.28]);
  const boats = [];
  for (const mv of movers) {
    if (mv.boat.mode === 'racked' || mv.boat.mode === 'beached') continue;
    boats.push({ mv, at: out.length });
    add(0, 0, 0, (mv.def.hull[2] - mv.def.hull[3]) * 1.05, 1, mv.colour);
    if (mv.boat.kind === 'fishing') add(0, 0, 0.3, 1, 0.22, [0.6, 0.2, 0.15]);
    if (!mv.sails.length) continue;
    add(0, 0, 0, 7.2, 0.05, [0.82, 0.8, 0.74]);
    for (const [, y, , h] of mv.sails) add(0, 0, y, h, -1, [1.5, 1.48, 1.4]);
  }
  return { list: new Float32Array(out), boats };
}
const _f = { x: 0, z: 0, yaw: 0, bob: 0, roll: 0, pitch: 0 };
/** ... the boats of it where they are at `time`, as broad as they look from the camera. */
function floatAt({ list, boats }, camera, time) {
  for (const { mv, at } of boats) {
    const b = boatAt(mv.boat, time, _f);
    const toward = Math.atan2(b.x - camera.position.x, b.z - camera.position.z) - b.yaw;
    const side = Math.abs(Math.sin(toward));
    const s = Math.sin(b.yaw);
    const c = Math.cos(b.yaw);
    let i = at;
    const put = (along, half) => {
      list[i] = b.x + s * along;
      list[i + 1] = b.z + c * along;
      if (half) list[i + 6] = half;
      i += STRIDE;
    };
    put(0, (mv.def.hull[0] * side + mv.def.hull[1] * Math.abs(Math.cos(toward))) * 0.46);
    if (mv.boat.kind === 'fishing') put(-1, 0);
    if (!mv.sails.length) continue;
    put(0.9, 0);
    for (const [, , z, , foot] of mv.sails) put(z + foot * 0.33, -Math.max(0.05, Math.abs(foot) * 0.5 * side));
  }
}

export class GreatLakes {
  /** @param timber the structures' shared timber material (its textures arrive later and swap in) */
  constructor(scene, timber) {
    this.kind = 'cabin'; // crash cause reported by the physics for the things here that are solid
    this.timber = timber;
    this.water = makeWaterMaterial(true);
    this.paint = new THREE.MeshLambertMaterial();
    this.hull = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    this.sail = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, color: new THREE.Color(1.5, 1.48, 1.4) });
    this.sand = new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    this.group = new THREE.Group();
    this.group.name = 'greatlakes';
    scene.add(this.group);
    this.built = new Map(); // slot -> { place, plan, group, ... }
    this.time = 0;
  }

  _build(p) {
    const plan = lakePlan(p);
    const rng = makeRng(p.k * 977 + 5);
    const group = new THREE.Group();
    const sheet = new THREE.Mesh(buildSheet(p), this.water);
    sheet.renderOrder = 2; // after the ground (1), which it blends over
    group.add(sheet);
    const sand = new THREE.Mesh(buildSand(p), this.sand);
    sand.renderOrder = 1; // with the ground, under the water
    sand.receiveShadow = true;
    group.add(sand);

    const boxes = []; // timber
    const logs = [];
    const paint = []; // plain colours
    const discs = [];
    const UPRIGHT = Math.PI / 2; // rz that stands a LOG on end
    const deckY = p.water + DECK;

    // --- the dock: planks across two stringers, on posts that go down to the bed
    const d = plan.dock;
    const along = (a, e) => [d.x + d.ux * a + d.uz * e, d.z + d.uz * a - d.ux * e];
    const PLANK = 0.24;
    for (let a = 0; a < DOCK_LENGTH - 1.8; a += PLANK) {
      const [x, z] = along(a + PLANK / 2, (rng() - 0.5) * 0.04);
      boxes.push([x, deckY - 0.03, z, DOCK_WIDTH + rng() * 0.06, 0.05, PLANK - 0.025, shade(GREY_TIMBER, 0.78 + rng() * 0.3), d.yaw]);
    }
    for (let a = DOCK_LENGTH - 1.8; a < DOCK_LENGTH; a += PLANK) {
      const [x, z] = along(a + PLANK / 2, (rng() - 0.5) * 0.04);
      boxes.push([x, deckY - 0.03, z, DOCK_HEAD + rng() * 0.06, 0.05, PLANK - 0.025, shade(GREY_TIMBER, 0.78 + rng() * 0.3), d.yaw]);
    }
    for (const e of [-0.7, 0.7]) {
      const [x, z] = along(DOCK_LENGTH / 2, e);
      boxes.push([x, deckY - 0.15, z, 0.12, 0.2, DOCK_LENGTH, shade(GREY_TIMBER, 0.55), d.yaw]);
    }
    for (const post of d.posts) {
      const top = deckY + 0.42 + rng() * 0.1;
      const len = top - post.bed + 0.4;
      logs.push([post.x, top - len / 2, post.z, len, 0.19, 0.19, shade(GREY_TIMBER, 0.6 + rng() * 0.2), 0, UPRIGHT]);
    }
    // the painter of the boat tied alongside (a rope from a post to its bow, near enough)
    {
      const [x, z] = along(DOCK_LENGTH - 3.2, 1.2);
      paint.push([x, deckY - 0.08, z, 0.03, 0.03, 1.1, [0.8, 0.74, 0.6], d.yaw + 0.9, 0, 0.3]);
    }
    // a lifebuoy on a post at the foot of it
    {
      const y = groundHeight(plan.buoy.x, plan.buoy.z);
      boxes.push([plan.buoy.x, y + 0.75, plan.buoy.z, 0.11, 1.7, 0.11, shade(TIMBER, 0.7), d.yaw]);
      boxes.push([plan.buoy.x, y + 1.62, plan.buoy.z, 0.5, 0.05, 0.3, shade(TIMBER, 0.6), d.yaw]); // a little roof over it
      // the ring faces back along the dock, toward the trail
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        const r = 0.26;
        const ox = Math.cos(a) * r;
        paint.push([plan.buoy.x + d.uz * ox - d.ux * 0.09, y + 1.2 + Math.sin(a) * r, plan.buoy.z - d.ux * ox - d.uz * 0.09, 0.19, 0.1, 0.08, i % 5 < 3 ? [1.5, 1.45, 1.35] : [1.4, 0.16, 0.1], d.yaw, a + Math.PI / 2]);
      }
    }

    // --- the canoe rack beside the cabin: two frames, two arms each
    {
      const r = plan.rack;
      const sn = Math.sin(r.yaw);
      const cs = Math.cos(r.yaw);
      for (const e of [-1.5, 1.5]) {
        const x = r.x + sn * e;
        const z = r.z + cs * e;
        const y = groundHeight(x, z);
        boxes.push([x, y + 0.75, z, 0.11, 1.7, 0.11, shade(TIMBER, 0.75), r.yaw]);
        for (const h of [0.56, 1.19]) boxes.push([x, y + h, z, 1.3, 0.08, 0.09, shade(TIMBER, 0.85), r.yaw]);
      }
    }
    // --- the fire ring: stones, a few logs laid in, embers; and log benches round it
    {
      const f = plan.fire;
      const y = groundHeight(f.x, f.z);
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2 + rng() * 0.2;
        const w = 0.26 + rng() * 0.12;
        paint.push([f.x + Math.sin(a) * 0.62, y + 0.08, f.z + Math.cos(a) * 0.62, w, 0.2 + rng() * 0.08, w * 0.8, shade([0.3, 0.3, 0.32], 0.7 + rng() * 0.5), a + rng()]);
      }
      for (let i = 0; i < 4; i++) logs.push([f.x, y + 0.2, f.z, 0.78, 0.11, 0.11, shade([0.5, 0.42, 0.36], 0.5 + rng() * 0.3), (i / 4) * Math.PI + rng() * 0.3, 0.5]);
      paint.push([f.x, y + 0.06, f.z, 0.5, 0.08, 0.5, [3.2, 1.1, 0.25], 0.6]); // embers: brighter than white, so they bloom where bloom is on
      for (const b of plan.benches) {
        const by = groundHeight(b.x, b.z);
        logs.push([b.x, by + 0.3, b.z, 1.6, 0.36, 0.36, shade(TIMBER, 0.8 + rng() * 0.2), b.yaw - Math.PI / 2]);
        boxes.push([b.x, by + 0.47, b.z, 0.3, 0.04, 1.5, shade(TIMBER, 1.0), b.yaw]); // the top of the log, flattened to sit on
      }
    }

    // --- reeds in the shallows and lily pads beyond them
    for (const r of plan.reeds) {
      const bed = groundHeight(r.x, r.z);
      const top = Math.max(bed, p.water) + r.h;
      const g = 0.75 + rng() * 0.5;
      paint.push([r.x, (top + bed) / 2, r.z, 0.035, top - bed, 0.02, [0.085 * g, 0.15 * g, 0.045 * g], r.yaw, r.lean]);
      if (r.head) paint.push([r.x - Math.cos(r.yaw) * Math.sin(r.lean) * (top - bed) * 0.5, top - 0.02, r.z + Math.sin(r.yaw) * Math.sin(r.lean) * (top - bed) * 0.5, 0.055, 0.2, 0.055, [0.1, 0.06, 0.03], r.yaw, r.lean]);
    }
    for (const l of plan.lilies) {
      const g = 0.7 + rng() * 0.5;
      discs.push([l.x, p.water + 0.012, l.z, l.r * 2, 0.014, l.r * 2 * (0.8 + rng() * 0.2), [0.2 * g, 0.42 * g, 0.16 * g], l.yaw]);
      if (l.flower) {
        paint.push([l.x, p.water + 0.05, l.z, 0.13, 0.06, 0.13, [1.5, 1.45, 1.4], l.yaw]);
        paint.push([l.x, p.water + 0.075, l.z, 0.06, 0.05, 0.06, [1.6, 1.3, 0.3], l.yaw + 0.8]);
      }
    }

    // --- what moves: the boats' hulls and fittings, the sails, the birds
    const movers = []; // each boat: where its instances start
    let nHull = 0;
    let nPart = paint.length;
    let nSail = 0;
    const hullColours = [];
    const partInit = [];
    const seen = {};
    for (const b of plan.boats) {
      const def = BOATS[b.kind];
      const n = (seen[b.kind] = (seen[b.kind] || 0) + 1) - 1;
      const racked = b.mode === 'racked';
      const mv = { boat: b, def, hull: nHull++, part: nPart, parts: racked ? [] : def.parts, sail: nSail, sails: def.sails || [], colour: def.paint[n % def.paint.length] };
      hullColours.push(def.paint[n % def.paint.length]); // (each boat of a kind the next colour on)
      if (b.mode === 'beached') {
        const sn = Math.sin(b.yaw);
        const cs = Math.cos(b.yaw);
        const half = def.hull[0] / 2;
        const bow = groundHeight(b.x + sn * half, b.z + cs * half);
        const stern = groundHeight(b.x - sn * half, b.z - cs * half);
        mv.y = Math.max((bow + stern) / 2, groundHeight(b.x, b.z)) + 0.1; // (clear of the sand patch, which is drawn a little proud of the ground)
        mv.pitch = -Math.atan2(bow - stern, def.hull[0]);
      } else if (racked) {
        mv.y = groundHeight(b.x, b.z) + b.y + def.hull[2] * 1.07 - def.hull[3]; // upside down: the gunwales rest on the arms
      } else mv.y = p.water - def.hull[3];
      nPart += mv.parts.length;
      nSail += mv.sails.length;
      for (const part of mv.parts) partInit.push(part[6]);
      movers.push(mv);
    }
    const nStatic = paint.length;
    const meshes = {
      boxes: instanced(BOX, this.timber, boxes),
      logs: instanced(LOG, this.timber, logs),
      paint: instanced(BOX, this.paint, paint, nPart - nStatic),
      discs: instanced(DISC, this.paint, discs),
      hulls: instanced(HULL, this.hull, [], nHull),
      sails: instanced(SAIL, this.sail, [], nSail),
    };
    partInit.forEach((rgb, i) => meshes.paint.setColorAt(nStatic + i, _c.setRGB(rgb[0], rgb[1], rgb[2])));
    hullColours.forEach((rgb, i) => meshes.hulls.setColorAt(i, _c.setRGB(rgb[0], rgb[1], rgb[2])));
    meshes.boxes.castShadow = meshes.logs.castShadow = true;
    // birds
    const birds = [];
    for (const f of plan.flocks) {
      const kind = BIRDS[f.kind];
      for (let i = 0; i < f.n; i++) birds.push({ flock: f, i, size: kind.size, colour: kind.colours[(i + (f.seed | 0)) % kind.colours.length], ox: 0, oz: 0 });
    }
    meshes.birds = instanced(BIRD, this.hull, [], birds.length);
    birds.forEach((b, i) => meshes.birds.setColorAt(i, _c.setRGB(b.colour[0], b.colour[1], b.colour[2])));
    for (const mesh of Object.values(meshes)) {
      mesh.receiveShadow = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      group.add(mesh);
    }
    // what moves is bounded once, generously: boats wander a few metres, the sailboat round the island
    const all = new THREE.Sphere(new THREE.Vector3(p.xc + p.side * (p.bulge - 60), p.water, p.s0), 260);
    for (const k of ['paint', 'hulls', 'sails', 'birds']) meshes[k].boundingSphere = all.clone();
    for (const k of ['boxes', 'logs', 'discs']) meshes[k].computeBoundingSphere();
    // the cabin (structures.js builds it; its walls are in lakeCollide)
    group.add(buildCabin(p.cabin, this.timber));
    const entry = { place: p, plan, group, sheet, sand, meshes, movers, birds, nStatic, last: -1 };
    this._animate(entry, this.time, 0, null);
    if (LOOK2) mirror.things.set(p.k, (entry.mirrored = mirroredThings(p, plan, movers)).list);
    return entry;
  }

  /** Put everything that moves where it is at game time `time`. */
  _animate(e, time, dt, rider) {
    const { meshes, place: p } = e;
    for (const mv of e.movers) {
      const b = boatAt(mv.boat, time, _pose);
      const [len, beam, depth] = mv.def.hull;
      const racked = mv.boat.mode === 'racked';
      // the boat's frame: origin on its waterline amidships
      _b.compose(_p.set(b.x, mv.y + b.bob + (racked ? 0 : mv.def.hull[3]), b.z), _q.setFromEuler(_e.set((mv.pitch || 0) + b.pitch, b.yaw, racked ? Math.PI : b.roll, 'YXZ')), _s.set(1, 1, 1));
      meshes.hulls.setMatrixAt(mv.hull, _m.compose(_p.set(0, -mv.def.hull[3], 0), _q.identity(), _s.set(beam, depth, len)).premultiply(_b));
      mv.parts.forEach(([x, y, z, sx, sy, sz, , yaw = 0, rz = 0, rx = 0], i) => {
        meshes.paint.setMatrixAt(mv.part + i, _m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, yaw, rz, 'YXZ')), _s.set(sx, sy, sz)).premultiply(_b));
      });
      mv.sails.forEach(([x, y, z, h, foot, yaw], i) => {
        meshes.sails.setMatrixAt(mv.sail + i, _m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(0, yaw, 0)), _s.set(1, h, foot)).premultiply(_b));
      });
    }
    e.birds.forEach((bd, i) => {
      const f = bd.flock;
      const b = birdAt(f, bd.i, time, _pose);
      // They keep clear of a rider: paddling birds swim off the other way, the geese on the sand
      // take to the water. A nudge that eases in and out; nothing is simulated.
      let tx = 0;
      let tz = 0;
      if (rider) {
        const ex = b.x - rider.x;
        const ez = b.z - rider.z;
        const far = Math.hypot(ex, ez);
        const shy = f.ashore ? 11 : 15;
        if (far < shy) {
          const push = (shy - far) * (f.ashore ? 1.1 : 0.7);
          tx = f.ashore ? -p.side * push * 0.2 + (ex / (far || 1)) * push * 0.5 : (ex / (far || 1)) * push;
          tz = (ez / (far || 1)) * push * (f.ashore ? 0.5 : 1);
          if (f.ashore) {
            // toward the water: the lake is across the trail from here, on the far side from the rider
            const sd0 = waterAt(b.x, b.z);
            const sdx = waterAt(b.x + 1, b.z) - sd0;
            const sdz = waterAt(b.x, b.z + 1) - sd0;
            const g = Math.hypot(sdx, sdz) || 1;
            tx = (-sdx / g) * push;
            tz = (-sdz / g) * push;
          } else if (waterAt(b.x + tx, b.z + tz) > -0.8) tx = tz = 0; // never up the bank
        }
      }
      const k = 1 - Math.exp(-dt * 1.6);
      bd.ox += (tx - bd.ox) * k;
      bd.oz += (tz - bd.oz) * k;
      const x = b.x + bd.ox;
      const z = b.z + bd.oz;
      const moving = Math.hypot(tx - bd.ox, tz - bd.oz) > 0.3;
      const yaw = moving ? Math.atan2(tx - bd.ox, tz - bd.oz) : b.yaw;
      const y = f.ashore ? Math.max(groundHeight(x, z) + 0.05 * bd.size[1], p.water) : p.water;
      meshes.birds.setMatrixAt(i, _m.compose(_p.set(x, y + b.bob, z), _q.setFromEuler(_e.set(0, yaw, 0)), _s.set(bd.size[0], bd.size[1], bd.size[2])));
    });
    for (const k of ['hulls', 'sails', 'birds']) meshes[k].instanceMatrix.needsUpdate = true;
    const im = meshes.paint.instanceMatrix;
    im.clearUpdateRanges();
    im.addUpdateRange(e.nStatic * 16, (meshes.paint.count - e.nStatic) * 16);
    im.needsUpdate = true;
  }

  /**
   * @param time game time in seconds (boats bob and birds paddle on it; it stands still while paused)
   * @param rider { x, z } of the player's board: the birds keep clear of it
   */
  update(camera, time, rider = null) {
    const z = camera.position.z;
    for (const [k, e] of this.built) {
      if (Math.abs(e.place.s0 - z) <= DROP) continue;
      this.group.remove(e.group);
      e.group.traverse((o) => {
        if (o.isInstancedMesh) o.dispose();
        else if (o === e.sheet || o === e.sand) o.geometry.dispose();
      });
      this.built.delete(k);
      mirror.things.delete(k);
    }
    for (const p of trailGreatLakes(z - BUILD - PLACE_PERIOD, z + BUILD + PLACE_PERIOD)) {
      if (Math.abs(p.s0 - z) >= BUILD || this.built.has(p.k)) continue;
      const e = this._build(p);
      this.built.set(p.k, e);
      this.group.add(e.group);
    }
    const dt = Math.max(0, Math.min(0.1, time - this.time));
    this.time = time;
    for (const e of this.built.values()) {
      // (only while somebody could see it move: within the haze)
      if (Math.abs(e.place.s0 - z) < 330 && e.last !== time) {
        this._animate(e, time, dt, rider);
        e.last = time;
      }
      if (e.mirrored) floatAt(e.mirrored, camera, time);
    }
  }

  /** The dock's posts, the benches, the beached boat, the cabin's walls...; same contract as Forest.collide. */
  collide(x, z, radius, out) {
    for (const e of this.built.values()) {
      if (Math.abs(z - e.place.s0) > 200) continue;
      return lakeCollide(e.plan, x, z, radius, out);
    }
    return null;
  }

  /** collide for a body part at world height y (physics.js "Body"): a bench or the fire ring lies low, a post does not. */
  collideAbove(x, z, radius, y, out) {
    for (const e of this.built.values()) {
      if (Math.abs(z - e.place.s0) > 200) continue;
      return lakeCollideAbove(e.plan, x, z, radius, y, out);
    }
    return null;
  }
}
