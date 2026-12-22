// Drawing the trail traffic. world/passersby.js decides who is where and what they are doing
// (pure logic, tested headless); world/folk.js is the models and poses; this file puts them on
// screen: one InstancedMesh each for walkers (hikers and rangers), bikes (adults, and kids drawn at
// 0.6 to 0.7 the size), other onewheelers, and the rangers' parked trucks. `count` is managed here
// (a frustum test per person), skinning is a bone texture like world/wildlife.js (the same
// SKIN_GLSL), and each person on screen also gets four clothes colours in the same texture row
// (folk.js aPart), so four meshes make a crowd: at most eight draws with their shadows.
// Nothing is downloaded. Nobody here is a collider.

import * as THREE from 'three';
import { Passersby } from './passersby.js';
import { buildFolk } from './folk.js';
import { SKIN_GLSL } from './wildlife.js';
import { kit } from '../gpu/kit.js';
import { TIME } from '../timeofday.js';

const MAX_BONES = 20;
const ROW = MAX_BONES * 4 + 4; // texels in a person's row: bone matrices, then four colours
const MAX_SLOTS = 32;
const CAP = { hiker: 10, biker: 16, onewheel: 4, truck: 2 };
const SHADE_GLOW = 0.14 * TIME.shadeGlow; // of its own colour, unlit (as the wildlife: people in deep shade still read)

const PALETTE_GLSL = /* glsl */ `
attribute float aPart;
vec3 owPalette() {
  int k = int(aPart + 0.5);
  if (k == 0) return vec3(1.0);
  return texelFetch(uBones, ivec2(${MAX_BONES * 4} + k - 1, int(aSlot + 0.5)), 0).rgb;
}
`;

function skinned(material, bones, depth) {
  if (kit.on) return kit.herdMaterial(bones, { depth, glow: SHADE_GLOW, palette: MAX_BONES * 4 });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uBones = bones;
    let v = shader.vertexShader.replace('#include <common>', '#include <common>\n' + SKIN_GLSL + (depth ? '' : PALETTE_GLSL)).replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed = (owSkinMat() * vec4(transformed, 1.0)).xyz;');
    if (!depth) v = v.replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nobjectNormal = mat3(owSkinMat()) * objectNormal;').replace('#include <color_vertex>', '#include <color_vertex>\nvColor.rgb *= owPalette();');
    if (v === shader.vertexShader || !v.includes('owSkinMat() * vec4') || (!depth && !v.includes('owPalette();'))) console.warn('trail traffic skinning patch did not apply (three.js chunk changed?)');
    shader.vertexShader = v;
    if (!depth) {
      const f = shader.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * ' + SHADE_GLOW.toFixed(2) + ';');
      if (f === shader.fragmentShader) console.warn('trail traffic shade patch did not apply (three.js chunk changed?)');
      shader.fragmentShader = f;
    }
  };
  material.customProgramCacheKey = () => 'ow-folk-' + (depth ? 'depth' : 'colour');
  return material;
}

// Clothes: [shirt, trousers, hat, pack] for walkers; [jersey, shorts, helmet, frame] on bikes;
// [jacket, trousers, helmet, (unused: boards have no fender)] on boards.
const HIKER_SHIRTS = [0x2f6d8c, 0xb5452e, 0x6f8a3a, 0xd9b34a, 0x7b4f8e, 0xe2ddd0, 0x34505e, 0xc86f4a];
const HIKER_PANTS = [0x5b5446, 0x3b4250, 0x7a6a52, 0x2f3a33, 0x8a7d66];
const HIKER_HATS = [0xcdbb8e, 0x9a3a2e, 0x2c5a7a, 0x4f6a3a, 0xe8e2d2];
const PACKS = [0xc2502c, 0x2b5f8a, 0x3e6b36, 0x6b2f4f, 0x2e2e33, 0xd3a12e];
const KAREN_TOPS = [0xe59ab8, 0x9fd3c7, 0xc9a7e0, 0xf2e2a0]; // pastel, pressed
const KAREN_PANTS = [0xf1ede4, 0xd9cdb4, 0x9bb3c9]; // white or khaki capris
const KAREN_HATS = [0xffffff, 0xf4b6c8, 0xe9e2c8];
const KAREN_PACKS = [0x2a2a2e, 0xb04a6a, 0x5a7aa0];
const RANGER = [0xbfa978, 0x46553a, 0x8a6e45, 0x46553a]; // khaki shirt, green trousers, the flat hat
const MEDIC = [0xeef0f2, 0x22305a, 0x22305a, 0xc4262a]; // white shirt, navy trousers and cap, a red bag
const JERSEYS = [0x1f7ec2, 0xd8442b, 0x2fa36b, 0xf2c230, 0x8b3fb8, 0x202326, 0xe86a1c];
const SHORTS = [0x232629, 0x3a3f46, 0x4b4033, 0x2a3442];
const HELMETS = [0xf4f4f0, 0x1e1f22, 0xd23b2b, 0x2b78c8, 0x6fa83a];
const FRAMES = [0x1d77d1, 0xc72c2c, 0x2f8f5a, 0xe2e2df, 0xf0a020, 0x252629, 0x7d3fb0];
const KID_JERSEYS = [0xff4f9a, 0x26c6da, 0xffd31a, 0x7cdb2e, 0xff7a1a, 0x9b5cff];
const KID_HELMETS = [0xff2d55, 0x00b2ff, 0xffe600, 0x39e639, 0xff8c00, 0xc04dff];
const KID_FRAMES = [0xff3b30, 0x007aff, 0x34c759, 0xaf52de, 0xff9500, 0x5ac8fa];
const OW_JACKETS = [0xd8a419, 0xc2376e, 0x2a9d8f, 0xe76f51, 0x3d405b]; // never the friends' teal and moss or the player's orange
const OW_PANTS = [0x2b2d33, 0x3b4250, 0x5a4a3a];
const OW_HELMETS = [0x1e1f22, 0xf4f4f0, 0xd23b2b, 0xf2c230];

const _m = new THREE.Matrix4();
const _pm = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _c = new THREE.Color();
const _sphere = new THREE.Sphere();
const pickOf = (list, h, k) => list[Math.floor(h / k) % list.length];
const TRUCK_LOOK = { x: 0, y: 0, z: 0, size: 1, look0: 0 };

export class Traffic {
  /** @param forest the Forest (trunks the passers-by keep off). */
  constructor(scene, forest) {
    this.passersby = new Passersby({ trees: forest ? { collide: (x, z, r, out) => forest.collide(x, z, r, out) } : null });
    this.group = new THREE.Group();
    this.group.name = 'traffic';
    scene.add(this.group);
    this.frustum = new THREE.Frustum();
    this.time = 0;
    this.stats = { shown: 0, alive: 0 };
    this.extra = []; // walkers drawn here but not the director's: the ambulance's medics (world/rescue.js, src/ambulance.js)
    this.boneData = new Float32Array(ROW * 4 * MAX_SLOTS);
    this.boneTex = new THREE.DataTexture(this.boneData, ROW, MAX_SLOTS, THREE.RGBAFormat, THREE.FloatType);
    this.boneTex.minFilter = this.boneTex.magFilter = THREE.NearestFilter;
    this.boneTex.needsUpdate = true;
    const bones = { value: this.boneTex };
    this.material = skinned(new THREE.MeshLambertMaterial({ vertexColors: true }), bones, false);
    this.depthMaterial = skinned(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }), bones, true);
    this.models = buildFolk();
    this.meshes = {};
    for (const [name, model] of Object.entries(this.models)) {
      if (model.bones > MAX_BONES) throw new Error(name + ': too many bones');
      const cap = CAP[name];
      const mesh = new THREE.InstancedMesh(model.geometry, this.material, cap);
      mesh.name = 'traffic-' + name;
      mesh.count = 0;
      mesh.frustumCulled = false; // (count is managed here)
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      model.geometry.setAttribute('aSlot', new THREE.InstancedBufferAttribute(new Float32Array(cap), 1).setUsage(THREE.DynamicDrawUsage));
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.customDepthMaterial = this.depthMaterial;
      this.group.add(mesh);
      this.meshes[name] = mesh;
    }
  }

  /** Advance the traffic (seconds on the wall clock, 0 while paused: passersby.js step). riders: [{ x, z, vx, vz }], the player first. riding: the director runs. */
  step(dt, riders, riding) {
    this.time += dt;
    this.passersby.step(dt, riders, riding);
    return this.passersby.events;
  }

  /** Put the passers-by the camera can see into the buffers, posed. */
  update(camera) {
    const agents = this.passersby.agents;
    for (const mesh of Object.values(this.meshes)) mesh.count = 0;
    this.stats.alive = agents.length;
    this.stats.shown = 0;
    if (!agents.length && !this.extra.length) return;
    camera.updateMatrixWorld(); // (the chase camera may have moved since it was last drawn)
    this.frustum.setFromProjectionMatrix(_pm.multiplyMatrices(camera.projectionMatrix, _m.copy(camera.matrixWorld).invert()));
    let slot = 0;
    const put = (name, a, pitch, roll) => {
      const model = this.models[name];
      const mesh = this.meshes[name];
      if (slot >= MAX_SLOTS || mesh.count >= mesh.instanceMatrix.count) return;
      _sphere.center.set(a.x, a.y + model.tall * a.size * 0.5, a.z);
      _sphere.radius = model.tall * a.size * (name === 'truck' ? 1.6 : 0.75) + 0.4;
      if (!this.frustum.intersectsSphere(_sphere)) return;
      _q.setFromEuler(_e.set(-pitch, a.yaw, -roll, 'YXZ'));
      _m.compose(_p.set(a.x, a.y, a.z), _q, _s.setScalar(a.size));
      const i = mesh.count++;
      mesh.setMatrixAt(i, _m);
      mesh.geometry.attributes.aSlot.array[i] = slot;
      const at = slot * ROW * 4;
      model.apply(a, this.time, this.boneData, at);
      this._palette(a, name, at + MAX_BONES * 16);
      slot++;
    };
    for (const a of agents) {
      // a bike or a board pitches with the ground and leans into a bend; a walker stays upright
      const name = a.kind === 'hiker' || a.kind === 'ranger' ? 'hiker' : a.kind === 'onewheel' ? 'onewheel' : 'biker';
      put(name, a, name === 'hiker' ? 0 : a.pitch, name === 'hiker' ? 0 : a.lean);
    }
    for (const a of this.extra) put('hiker', a, 0, 0);
    for (const e of this.passersby.encounters) {
      if (!e.truck) continue;
      Object.assign(TRUCK_LOOK, e.truck);
      put('truck', TRUCK_LOOK, 0, 0);
    }
    this.stats.shown = slot;
    if (!slot) return;
    this.boneTex.needsUpdate = true;
    for (const mesh of Object.values(this.meshes)) {
      if (!mesh.count) continue;
      for (const attr of [mesh.instanceMatrix, mesh.geometry.attributes.aSlot]) {
        attr.clearUpdateRanges();
        attr.addUpdateRange(0, mesh.count * attr.itemSize);
        attr.needsUpdate = true;
      }
    }
  }

  _palette(a, name, at) {
    const h = a.look0;
    let cols;
    if (name === 'truck') cols = [0xffffff, 0xffffff, 0xffffff, 0xffffff];
    else if (a.kind === 'ranger') cols = RANGER;
    else if (a.kind === 'medic') cols = MEDIC;
    else if (a.karen) cols = [pickOf(KAREN_TOPS, h, 1), pickOf(KAREN_PANTS, h, 7), pickOf(KAREN_HATS, h, 41), pickOf(KAREN_PACKS, h, 233)];
    else if (a.kind === 'hiker') cols = [pickOf(HIKER_SHIRTS, h, 1), pickOf(HIKER_PANTS, h, 7), pickOf(HIKER_HATS, h, 41), pickOf(PACKS, h, 233)];
    else if (a.kind === 'kids') cols = [pickOf(KID_JERSEYS, h, 1), pickOf(SHORTS, h, 7), pickOf(KID_HELMETS, h, 41), pickOf(KID_FRAMES, h, 233)];
    else if (a.kind === 'onewheel') cols = [pickOf(OW_JACKETS, h, 1), pickOf(OW_PANTS, h, 7), pickOf(OW_HELMETS, h, 41), 0x1d1e20];
    else cols = [pickOf(JERSEYS, h, 1), pickOf(SHORTS, h, 7), pickOf(HELMETS, h, 41), pickOf(FRAMES, h, 233)];
    for (let k = 0; k < 4; k++) {
      _c.setHex(cols[k]); // (into the working, linear space, as the vertex colours)
      this.boneData[at + k * 4] = _c.r;
      this.boneData[at + k * 4 + 1] = _c.g;
      this.boneData[at + k * 4 + 2] = _c.b;
      this.boneData[at + k * 4 + 3] = 1;
    }
  }

  // --- debug hooks (window.__tf.passersby; see the playtest skill) --------------------
  /**
   * Start an encounter now: kind 'hiker' | 'biker' | 'onewheel' | 'kids' | 'ranger', mode 'oncoming' |
   * 'ahead' | 'overtake' | 'post' (standing by the trail), dist metres of trail. opts: { count, karen, truck }.
   */
  force(kind, mode = 'oncoming', dist = 60, opts = {}) {
    return this.passersby.force(kind, mode, dist, opts);
  }
  clear() {
    this.passersby.clear();
  }
}
