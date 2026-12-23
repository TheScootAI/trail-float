// Ruts (land.js "Long steeps" and "Rut sections"): grooves a third of a metre wide down a long
// steep's face, and along the tread of a rut section.
// The terrain mesh has a vertex every half metre at best, so it cannot show them; and the wheel
// rides them (they are in surfaceHeight, not groundHeight). So, like a bridge deck, they are drawn
// here: one fine strip per long steep (laid over the tread from the top of the face to the end of the
// ruts down the run-out) and per rut section (its whole length), its vertices sampled from surfaceHeight itself (what the wheel rides on)
// a couple of centimetres proud, so the ground under it stays whole at every detail level and
// nothing has to be cut out of it. It uses the ground's own material (terrain.js terrainVariant: the
// same textures and shader, the tread's look from the same distance to the centre line), with
// vertex colours that darken the grooves and dust the ridges, and a scatter of grit.
//
// Cost: one draw call and about 30k triangles per long steep, 15 to 30k per rut section, within BUILD
// of the camera (one or two at a time); receives shadows, casts none.

import * as THREE from 'three';
import { biome, openness, rutHeight, surfaceHeight, trailDX, trailLongSteeps, trailRutSections, trailX } from './land.js';
import { terrainVariant } from './terrain.js';

const BUILD = 650; // m of world z: build a long steep's strip when its lip comes this close ...
const DROP = 800; // ... and drop it beyond this
const HALF = 1.45; // m either side of the centre line (the spoil ends by about 1.3)
const ACROSS = 0.06; // m between vertices across the tread: five or six to a groove
const ALONG = 0.2; // m of trail between rows
const LIFT = 0.025; // m the strip lies over the riding surface, so the terrain mesh never shows through
const T0 = -1.5; // m of trail from a long steep's lip where the strip begins (the ruts begin half a metre over it) ...
const T1 = 21; // ... and how far past the bottom of the face it runs (they fade out by 18)
const SEC = 1; // m of trail a rut section's strip runs beyond each of its ends (its grooves are gone by them)

const _r = { r: 0, g: 0 };
const hash = (i, j) => {
  let h = Math.imul(i * 374761393 + j * 668265263, 1274126177);
  h ^= h >>> 13;
  h = Math.imul(h, 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

/** The strip of one long steep or rut section, in metres about (d.x, 0, d.z). */
function buildStrip(d) {
  const cols = Math.round((2 * HALF) / ACROSS) + 1;
  const t0 = d.kind === 'long' ? T0 : -SEC;
  const t1 = d.kind === 'long' ? d.len + T1 : d.len + SEC;
  const rows = Math.round((t1 - t0) / ALONG) + 1;
  const pos = new Float32Array(rows * cols * 3);
  const col = new Float32Array(rows * cols * 3);
  const land = new Float32Array(rows * cols * 3);
  const berm = new Float32Array(rows * cols * 2);
  for (let j = 0; j < rows; j++) {
    const t = t0 + j * ALONG;
    // the trail parameter t metres of trail from the lip (the start) (the record's arc-length table)
    const u = (t / d.STEP) + d.n0;
    const iu = Math.max(0, Math.min(d.S.length - 2, Math.floor(u)));
    const s = d.S[iu] + (d.S[iu + 1] - d.S[iu]) * (u - iu);
    const dx = trailDX(s);
    const inv = 1 / Math.sqrt(1 + dx * dx);
    const cx = trailX(s);
    const open = openness(cx, s);
    const bio = biome(cx, s);
    for (let i = 0; i < cols; i++) {
      const q = -HALF + i * ACROSS;
      const x = cx + inv * q;
      const z = s - dx * inv * q;
      const k = j * cols + i;
      const y = surfaceHeight(x, z) + LIFT;
      pos[k * 3] = x - d.x;
      pos[k * 3 + 1] = y;
      pos[k * 3 + 2] = z - d.z;
      // grooves darker and browner, the ridges between them a touch paler and dustier, and grit
      rutHeight(x, z, _r);
      const g = _r.g;
      const ridge = _r.r * (1 - g) * (1 - Math.min(1, Math.max(0, (Math.abs(q) - 0.9) / 0.4)));
      const n = hash(i + 7919, j + Math.round(d.s));
      let c = 1 - 0.3 * g + 0.07 * ridge + (n - 0.5) * 0.08 * _r.r;
      if (n > 0.965) c *= 0.62 + 0.5 * hash(j, i); // a pebble, dark or pale
      pos[k * 3 + 1] = y;
      col[k * 3] = c;
      col[k * 3 + 1] = c * (1 - 0.05 * g);
      col[k * 3 + 2] = c * (1 - 0.1 * g);
      land[k * 3] = q;
      land[k * 3 + 1] = open;
      land[k * 3 + 2] = bio;
    }
  }
  const idx = new Uint32Array((rows - 1) * (cols - 1) * 6);
  let p = 0;
  for (let j = 0; j < rows - 1; j++) {
    for (let i = 0; i < cols - 1; i++) {
      const a = j * cols + i;
      const b = a + 1;
      const c = a + cols;
      const e = c + 1;
      idx[p++] = a;
      idx[p++] = c;
      idx[p++] = b;
      idx[p++] = b;
      idx[p++] = c;
      idx[p++] = e;
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('aLand', new THREE.BufferAttribute(land, 3));
  geo.setAttribute('aBerm', new THREE.BufferAttribute(berm, 2));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  geo.computeVertexNormals();
  // (the winding is the terrain's: a, c, b with rows running along +s; make sure the normals point up)
  const nrm = geo.attributes.normal.array;
  if (nrm[1] < 0) for (let k = 0; k < nrm.length; k++) nrm[k] = -nrm[k];
  geo.computeBoundingSphere();
  return geo;
}

export class Ruts {
  constructor(scene, terrainMaterial) {
    this.material = terrainVariant(terrainMaterial, 'ruts');
    this.group = new THREE.Group();
    this.group.name = 'ruts';
    scene.add(this.group);
    this.built = new Map(); // 'long 5816' / 'ruts 2755' -> mesh
    this.at = null;
  }

  update(camera) {
    const z = camera.position.z;
    if (this.at !== null && Math.abs(z - this.at) < 10) return;
    this.at = z;
    for (const d of [...trailLongSteeps(z - BUILD, z + BUILD), ...trailRutSections(z - BUILD, z + BUILD)]) {
      const key = d.kind + ' ' + d.s;
      if (this.built.has(key)) continue;
      const mesh = new THREE.Mesh(buildStrip(d), this.material);
      mesh.position.set(d.x, 0, d.z);
      mesh.receiveShadow = true;
      mesh.renderOrder = 1; // (with the ground: after the trunks and undergrowth, so the depth test rejects what they hide)
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      mesh.name = 'ruts ' + key;
      mesh.userData.s = d.s;
      this.group.add(mesh);
      this.built.set(key, mesh);
    }
    for (const [key, mesh] of this.built) {
      if (Math.abs(mesh.userData.s - z) < DROP) continue;
      this.group.remove(mesh);
      mesh.geometry.dispose();
      this.built.delete(key);
    }
  }
}
