// Drawing the wildlife. world/fauna.js decides who is where and what they are doing (pure
// logic, tested headless); world/critters.js is the models and their poses; this file puts
// the animals in view on screen:
//   * one InstancedMesh per species (plus one for the soft blob under each animal), `count`
//     managed here like every instanced mesh in the game: only animals inside the view
//     frustum are in the buffers, and a species with nobody in view is not drawn at all;
//   * skinning by a bone texture: one row of matrices per animal on screen, written on the
//     CPU each frame (a dozen animals at most; up to 80 in the mushroom trip's herd), read in the vertex shader. The material is a
//     patched MeshLambertMaterial, so fog, sun and shadows come from the shared chunks.
// Nothing is downloaded. Animals are not colliders.

import * as THREE from 'three';
import { Fauna } from './fauna.js';
import { buildCritters, buildCritter, LAZY_CRITTERS, MAX_BONES } from './critters.js';
import { nearestTrail, trailAhead, trailDX, trailX } from './land.js';
import { kit } from '../gpu/kit.js';
import { TIME } from '../timeofday.js';

const MAX_SLOTS = 80; // animals on screen at once, all species together (was 48: the mushroom trip's herd; 72 awake at most there at Ultra's range)
// instances per species. The mushroom trip's herd ("And it needs like 10x the animals running along with us."): over
// the first four trips at Ultra's range at most 39 deer, 22 turkeys, 13 foxes, 11 rabbits, 8 squirrels awake at once
// (fauna.js; caps were 18, 12, 6, 6, 8). Runners are put in first (update): an overflow drops one far off, never the herd.
const CAP = { deer: 44, bear: 4, squirrel: 10, rabbit: 14, fox: 16, turkey: 24, hawk: 6, bigfoot: 2 };
const BLOBS = 64; // soft shade patches (was 32)
const LAZY_KEEP = 20; // s: a LAZY species' mesh (Bigfoot) is dropped this long after the last one was awake
const TILT = 0.75; // how much of the ground's slope a standing animal leans with
const SHADE_GLOW = 0.16 * TIME.shadeGlow; // of its own colour, unlit (more at sunset: timeofday.js)
const BLOB_RANGE = 70; // m: beyond this the soft shadow is not worth its pixels

export const SKIN_GLSL = /* glsl */ `
attribute vec3 aSkin;
attribute float aSlot;
uniform highp sampler2D uBones;
mat4 owBone(float b) {
  int x = int(b + 0.5) * 4;
  int y = int(aSlot + 0.5);
  return mat4(texelFetch(uBones, ivec2(x, y), 0), texelFetch(uBones, ivec2(x + 1, y), 0), texelFetch(uBones, ivec2(x + 2, y), 0), texelFetch(uBones, ivec2(x + 3, y), 0));
}
mat4 owSkinMat() {
  return owBone(aSkin.x) * aSkin.z + owBone(aSkin.y) * (1.0 - aSkin.z);
}
`;

function skinned(material, bones, depth) {
  if (kit.on) return kit.herdMaterial(bones, { depth, glow: SHADE_GLOW });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uBones = bones;
    let v = shader.vertexShader.replace('#include <common>', '#include <common>\n' + SKIN_GLSL).replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed = (owSkinMat() * vec4(transformed, 1.0)).xyz;');
    if (!depth) v = v.replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nobjectNormal = mat3(owSkinMat()) * objectNormal;');
    if (v === shader.vertexShader || !v.includes('owSkinMat() * vec4')) console.warn('wildlife skinning patch did not apply (three.js chunk changed?)');
    shader.vertexShader = v;
    if (!depth) {
      // A coat keeps a little of its own colour in deep shade: under the pines a deer at 25 m
      // was a dark shape on dark ground. (The signs do the same with their paint.)
      const f = shader.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * ' + SHADE_GLOW.toFixed(2) + ';');
      if (f === shader.fragmentShader) console.warn('wildlife shade patch did not apply (three.js chunk changed?)');
      shader.fragmentShader = f;
    }
  };
  material.customProgramCacheKey = () => 'ow-critter-' + (depth ? 'depth' : 'colour');
  return material;
}

function blobTexture() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 64;
  const g = cv.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 2, 32, 32, 32);
  grad.addColorStop(0, 'rgba(0,0,0,1)');
  grad.addColorStop(0.55, 'rgba(0,0,0,0.6)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(cv);
}

const _m = new THREE.Matrix4();
const _pm = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _x = new THREE.Vector3();
const _y = new THREE.Vector3();
const _z = new THREE.Vector3();
const _c = new THREE.Color();
const _order = []; // (update: the animals in the order they get a slot)
const _sphere = new THREE.Sphere();
const _nt = { s: 0, d: 0 };

export class Wildlife {
  /** @param forest the Forest: trunks to run round and climb. @param quality the preset (quality.fauna). */
  constructor(scene, forest, quality) {
    const q = quality.fauna || { density: 1, range: 120, shadows: true };
    this.fauna = new Fauna({
      density: q.density,
      range: q.range,
      trees: forest ? { collide: (x, z, r, out) => forest.collide(x, z, r, out), nearestTrunk: (x, z, reach, out, accept) => forest.nearestTrunk(x, z, reach, out, accept) } : null,
    });
    this.group = new THREE.Group();
    this.group.name = 'wildlife';
    scene.add(this.group);
    this.frustum = new THREE.Frustum();
    this.time = 0;
    this.stats = { shown: 0, awake: 0 };

    this.boneData = new Float32Array(MAX_BONES * 4 * MAX_SLOTS * 4);
    this.boneTex = new THREE.DataTexture(this.boneData, MAX_BONES * 4, MAX_SLOTS, THREE.RGBAFormat, THREE.FloatType);
    this.boneTex.minFilter = this.boneTex.magFilter = THREE.NearestFilter;
    this.boneTex.needsUpdate = true;
    const bones = { value: this.boneTex };
    this.material = skinned(new THREE.MeshLambertMaterial({ vertexColors: true }), bones, false);
    this.depthMaterial = skinned(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }), bones, true);

    this.shadows = q.shadows !== false;
    this.models = buildCritters();
    this.meshes = {};
    for (const [name, model] of Object.entries(this.models)) this._mesh(name, model);
    this.lazyUntil = {}; // LAZY species (Bigfoot): built when one wakes, dropped LAZY_KEEP s after the last ("Stream, use, drop")

    // the soft patch of shade under each animal: it is what sits them on the ground, far more
    // than a cast shadow a few pixels long (and it is there beyond the shadow map too)
    const blobGeo = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
    this.blobs = new THREE.InstancedMesh(blobGeo, new THREE.MeshBasicMaterial({ map: blobTexture(), color: 0x0a0c06, transparent: true, opacity: 0.42, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }), BLOBS);
    this.blobs.name = 'wildlife-shade';
    this.blobs.count = 0;
    this.blobs.frustumCulled = false;
    this.blobs.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.blobs.renderOrder = 1;
    this.group.add(this.blobs);
  }

  _mesh(name, model) {
    const cap = CAP[name] || 4;
    const mesh = new THREE.InstancedMesh(model.geometry, this.material, cap);
    mesh.name = 'wildlife-' + name;
    mesh.count = 0;
    mesh.frustumCulled = false; // (count is managed here: only what the camera can see is in the buffer)
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3).fill(1), 3);
    mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    model.geometry.setAttribute('aSlot', new THREE.InstancedBufferAttribute(new Float32Array(cap), 1).setUsage(THREE.DynamicDrawUsage));
    mesh.castShadow = this.shadows;
    mesh.receiveShadow = true;
    mesh.customDepthMaterial = this.depthMaterial;
    this.group.add(mesh);
    this.meshes[name] = mesh;
    return mesh;
  }

  /**
   * A LAZY species (Bigfoot) is built when one is awake (woken 70 m and more away, out of sight: a
   * few hundred triangles, the shared material, no new shader) and dropped LAZY_KEEP s after the last one.
   */
  _lazy(active) {
    for (const name of LAZY_CRITTERS) {
      if (active.some((a) => a.species === name)) {
        this.lazyUntil[name] = this.time + LAZY_KEEP;
        if (!this.models[name]) this._mesh(name, (this.models[name] = buildCritter(name)));
      } else if (this.models[name] && !(this.time < this.lazyUntil[name])) {
        const mesh = this.meshes[name];
        this.group.remove(mesh);
        mesh.geometry.dispose();
        mesh.dispose();
        delete this.meshes[name];
        delete this.models[name];
      }
    }
  }

  /** Advance the animals (game time: 0 while paused). `riders`: [{ x, z, vx, vz }], the player first. */
  step(dt, riders) {
    this.time += dt;
    this.fauna.step(dt, riders);
    return this.fauna.events;
  }

  /** Put the animals the camera can see into the instance buffers, posed. */
  update(camera) {
    const active = this.fauna.active;
    this._lazy(active);
    for (const mesh of Object.values(this.meshes)) mesh.count = 0;
    this.blobs.count = 0;
    this.stats.awake = active.length;
    this.stats.shown = 0;
    if (!active.length) return;
    this.frustum.setFromProjectionMatrix(_pm.multiplyMatrices(camera.projectionMatrix, _m.copy(camera.matrixWorld).invert()));
    let slot = 0;
    // the runners first (the trip's herd beside the camera), then the rest in the order they woke
    _order.length = 0;
    for (const a of active) if (a.state === 'pace') _order.push(a);
    if (_order.length) for (const a of active) if (a.state !== 'pace') _order.push(a);
    for (const a of _order.length ? _order : active) {
      const model = this.models[a.species];
      const mesh = this.meshes[a.species];
      if (slot >= MAX_SLOTS || mesh.count >= mesh.instanceMatrix.count) continue;
      const size = model.scale * a.size;
      const y = a.y + a.lift;
      _sphere.center.set(a.x, y + model.tall * size * 0.45, a.z);
      _sphere.radius = model.tall * size * 0.9 + 0.3;
      if (!this.frustum.intersectsSphere(_sphere)) {
        if (a.away) this.fauna.vanish(a); // (Bigfoot, far off and out of view: gone for this ride)
        continue;
      }

      if (a.mode === 'trunk' && a.trunk) {
        // clinging to bark: back to the open air, nose up the trunk (or down it, coming down)
        _y.set(Math.sin(a.ang), 0, Math.cos(a.ang));
        _x.set(Math.cos(a.ang), 0, -Math.sin(a.ang)); // round the trunk
        const moving = a.state === 'perch' ? 0 : 0.45;
        _z.set(0, a.up < 0 ? -1 : 1, 0).addScaledVector(_x, (a.up < 0 ? -1 : 1) * a.spin * moving).normalize();
        _x.crossVectors(_y, _z).normalize();
        _y.crossVectors(_z, _x);
        _m.makeBasis(_x, _y, _z).scale(_s.setScalar(size)).setPosition(a.x, y, a.z);
      } else if (a.mode === 'air') {
        _q.setFromEuler(_e.set(0, a.yaw, -a.bank, 'YXZ'));
        _m.compose(_p.set(a.x, y, a.z), _q, _s.setScalar(size));
      } else {
        _q.setFromEuler(_e.set(-a.pitch * TILT, a.yaw, a.roll * TILT, 'YXZ'));
        _m.compose(_p.set(a.x, y, a.z), _q, _s.setScalar(size));
        if (model.blob && this.blobs.count < this.blobs.instanceMatrix.count && camera.position.distanceToSquared(_p) < BLOB_RANGE * BLOB_RANGE) {
          _p.y += 0.05;
          _m.compose(_p, _q, _s.set(model.blob[0] * size * 1.5, 1, model.blob[1] * size * 1.35));
          this.blobs.setMatrixAt(this.blobs.count++, _m);
          _p.y -= 0.05;
          _m.compose(_p, _q, _s.setScalar(size));
        }
      }
      const i = mesh.count++;
      mesh.setMatrixAt(i, _m);
      // no two alike: each animal a shade lighter or darker, warmer or cooler
      const h = Math.sin(a.id * 12.9898) * 43758.5453;
      const k = h - Math.floor(h);
      const h2 = Math.sin(a.id * 78.233) * 12543.31;
      const w = h2 - Math.floor(h2);
      _c.setRGB(0.9 + 0.2 * k + 0.05 * w, 0.9 + 0.2 * k, 0.9 + 0.2 * k - 0.05 * w);
      mesh.setColorAt(i, _c);
      mesh.geometry.attributes.aSlot.array[i] = slot;
      model.apply(a, this.time, this.boneData, slot * MAX_BONES * 16);
      slot++;
    }
    this.stats.shown = slot;
    if (!slot) return;
    this.boneTex.needsUpdate = true;
    for (const mesh of Object.values(this.meshes)) {
      if (!mesh.count) continue;
      for (const attr of [mesh.instanceMatrix, mesh.instanceColor, mesh.geometry.attributes.aSlot]) {
        attr.clearUpdateRanges();
        attr.addUpdateRange(0, mesh.count * attr.itemSize);
        attr.needsUpdate = true;
      }
    }
    if (this.blobs.count) {
      this.blobs.instanceMatrix.clearUpdateRanges();
      this.blobs.instanceMatrix.addUpdateRange(0, this.blobs.count * 16);
      this.blobs.instanceMatrix.needsUpdate = true;
    }
  }

  // --- debug hooks (window.__tf.wildlife; see the playtest skill) ----------------------

  /**
   * Put an animal `ahead` metres of trail in front of `from` ({ x, z }) and `off` metres to the
   * side of the centre line (+: the +x side). opts as Fauna.place: { yaw, state, buck, pin }.
   * `opts.face`: 'trail' turns it side-on to the trail's direction, 'rider' toward `from`.
   */
  spawn(species, from, ahead = 15, off = 4, opts = {}) {
    nearestTrail(from.x, from.z, _nt);
    const s = trailAhead(_nt.s, ahead);
    const dx = trailDX(s);
    const inv = 1 / Math.sqrt(1 + dx * dx);
    const x = trailX(s) + inv * off;
    const z = s - dx * inv * off;
    const o = { pin: true, ...opts };
    if (opts.face === 'rider') o.yaw = Math.atan2(from.x - x, from.z - z);
    else if (opts.yaw == null) o.yaw = Math.atan(dx) + (off > 0 ? -1 : 1) * 1.3; // three-quarters on, looking across the trail
    return this.fauna.place(species, x, z, o);
  }
  /** Remove the animals put down by hand; `all` also sends the world's own away (density 0). */
  clear(all = false) {
    this.fauna.extra.length = 0;
    if (all) {
      this.fauna.density = 0;
      this.fauna.cells.clear();
      this.fauna.bigfoot.clear();
    }
  }
}
