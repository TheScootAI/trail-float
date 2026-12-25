// The ring world, drawn (docs/features/ringworld.md; where and what shape: ringplan.js): an enormous band of land standing up out of the
// end of the valley, a planet and a moon behind it. Two small meshes laid over the sky dome (env.js) before anything else, by direction
// alone like the dome itself, so they stand still when the camera turns; the sky's own drifting clouds pass before them and its far ranges
// stand before the planet and round the band's foot.
//
// Only on a ride that picked it (`on`: main.js, Start at "Ring world"), and only near its place: the pictures are fetched when it comes
// near, the meshes built and their shaders warmed off the frame, and everything is let go of once it is behind ("Stream, use, drop").
// It fades with where the camera is (ringView), and once in over a second when it arrives late. The WebGPU renderer's shaders: src/gpu/ring.js.
import * as THREE from 'three';
import { ATMOSPHERE_GLSL, HORIZON, shared } from './env.js';
import { bandStrip, discQuads, ringNear, ringView, FADE_UP } from './ringplan.js';
import { TIME, TIME_NAME } from '../timeofday.js';
import { damp } from '../util.js';
import { kit } from '../gpu/kit.js';

export const LIGHT = 1.6; // the pictures' brightest light (tools/ring_bake.py SCALE)
/** How the planet's light reaches the eye: its colour, how thick the air is before it, and how much of the sky it hides. */
export const DISC = { day: { tint: [0.78, 0.8, 0.82], air: 0.05, hides: 0.4 }, sunset: { tint: [0.8, 0.46, 0.4], air: 0.05, hides: 0.4 } }[TIME_NAME];
export const CLOUDS = [0.85, 0.7]; // how much of the band, and of the planet, a cloud of the sky's hides
export const RANGES_BEFORE = [0.42, 0.8]; // from here to here across the band (0 its middle, 1 its rim) the far ranges come to stand before its foot: between them its land runs down into the valley

const VERT = /* glsl */ `
attribute float aAcross;
varying vec3 vDir;
varying vec2 vUv;
varying float vAcross;
void main() {
  vDir = position;
  vUv = uv;
  vAcross = aAcross;
  vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0);
  gl_Position = p.xyww;
}`;
const f = (n) => n.toFixed(4);
const FRAG = (disc) => /* glsl */ `
precision highp float;
varying vec3 vDir;
varying vec2 vUv;
varying float vAcross;
uniform sampler2D tMap;
uniform sampler2D tRanges;
uniform float uTime;
uniform float uShare;
${ATMOSPHERE_GLSL}
void main() {
  vec3 d = normalize(vDir);
  vec4 pic = texture2D(tMap, vUv);
  vec3 light = pow(pic.rgb, vec3(2.2)) * ${f(LIGHT)};
  // the sky dome's own clouds (env.js skyFrag), which pass before it
  vec2 q = d.xz / (d.y + 0.12) * 1.6 + vec2(uTime * 0.006, uTime * 0.002);
  float c = 0.0;
  float a = 0.5;
  for (int i = 0; i < 5; i++) { c += a * owNoise(q); q = q * 2.03 + 11.7; a *= 0.5; }
  float cloud = smoothstep(0.5, 0.78, c) * smoothstep(0.02, 0.22, d.y);
  // ... and its far ranges
  vec2 da = vec2(d.z, -d.x) * 0.15915494 / max(0.001, dot(d.xz, d.xz));
  vec2 uv = vec2(atan(d.x, d.z) * 0.15915494 + 0.5, (d.y - (${f(HORIZON.rows[0])})) / ${f(HORIZON.rows[1] - HORIZON.rows[0])});
  float land = textureGrad(tRanges, uv, vec2(dot(da, dFdx(d.xz)), dFdx(uv.y)), vec2(dot(da, dFdy(d.xz)), dFdy(uv.y))).a;
${disc ? `  float k = uShare * (1.0 - cloud * ${f(CLOUDS[1])}) * (1.0 - land) * smoothstep(0.0, 0.06, d.y);
  light *= vec3(${DISC.tint.map(f).join(', ')}) * exp(-${f(DISC.air)} / max(d.y, 0.02));
  gl_FragColor = vec4(light * k, clamp(dot(light, vec3(0.6)), 0.0, 1.0) * ${f(DISC.hides)} * k);` : `  float k = uShare * (1.0 - cloud * ${f(CLOUDS[0])}) * (1.0 - land * smoothstep(${f(RANGES_BEFORE[0])}, ${f(RANGES_BEFORE[1])}, abs(vAcross))) * (1.0 - smoothstep(${f(FADE_UP[0])}, ${f(FADE_UP[1])}, d.y));
  gl_FragColor = vec4(light, 1.0) * (pic.a * k);`}
}`;

/** One of its two materials: `disc` the planet and the moon, else the band. `ranges`: the sky's far ranges (env.sky.material.uniforms.tRanges). */
export function ringMaterial(map, ranges, disc, share) {
  if (kit.on) return kit.ringMaterial(map, ranges, disc, share);
  return new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FRAG(disc),
    uniforms: { tMap: { value: map }, tRanges: ranges, uTime: shared.uTime, uShare: share },
  });
}

export class RingWorld {
  /** @param url where the pictures are (assets/)  @param warm (meshes) => a promise: their shaders built off the frame (main.js warmPrograms) */
  constructor(scene, env, url, warm) {
    Object.assign(this, { scene, env, url, warm });
    this.on = false; // this ride picked it (main.js)
    this.set = null; // { textures, meshes } once they are in
    this.job = null; // the fetch under way
    this.share = { value: 0 }; // 0..1 how much of it is there now
    this.late = 1; // 0..1: it comes in over a second when its pictures were not in time
    this.ready = Promise.resolve(false);
  }

  /** Fetch the pictures, build the meshes, warm their shaders; then it may show. */
  _open() {
    const job = (this.job = {});
    const loader = new THREE.TextureLoader();
    this.ready = Promise.all([`ring_${TIME_NAME}.webp`, 'ring_planet.webp'].map((n) => loader.loadAsync(this.url + n)))
      .then(async (textures) => {
        const free = () => textures.forEach((t) => t.dispose());
        if (this.job !== job) return free(), false; // (picked something else meanwhile)
        const ranges = this.env.sky.material.uniforms.tRanges;
        const meshes = [[discQuads(), textures[1], true], [bandStrip(), textures[0], false]].map(([shape, map, disc], i) => {
          map.anisotropy = 4;
          const geo = new THREE.BufferGeometry();
          geo.setAttribute('position', new THREE.Float32BufferAttribute(shape.position, 3));
          geo.setAttribute('uv', new THREE.Float32BufferAttribute(shape.uv, 2));
          geo.setAttribute('aAcross', new THREE.Float32BufferAttribute(shape.across, 1));
          geo.setIndex(shape.index);
          const mat = ringMaterial(map, ranges, disc, this.share);
          Object.assign(mat, {
            name: disc ? 'ow-ring-planet' : 'ow-ring',
            side: THREE.DoubleSide,
            depthWrite: false,
            depthTest: true,
            fog: false,
            blending: THREE.CustomBlending, // (premultiplied, and in the opaque list as the sky is: transparent stays false)
            blendSrc: THREE.OneFactor,
            blendDst: THREE.OneMinusSrcAlphaFactor,
          });
          const mesh = new THREE.Mesh(geo, mat);
          mesh.name = mat.name;
          mesh.frustumCulled = false;
          mesh.renderOrder = 1000.1 + i / 10; // right after the sky (1000)
          return mesh;
        });
        const set = { textures, meshes };
        await this.warm(meshes);
        if (this.job !== job) return this._free(set), false;
        this.job = null;
        this.set = set;
        this.late = 0;
        for (const m of meshes) this.scene.add(m);
        return true;
      })
      .catch((err) => {
        console.warn('the ring world is unavailable:', err);
        return false;
      });
  }
  _free({ textures, meshes }) {
    for (const m of meshes) {
      this.scene.remove(m);
      m.geometry.dispose();
      m.material.dispose();
    }
    for (const t of textures) t.dispose();
  }
  /** Let go of everything (it is behind, or another start was picked). */
  drop() {
    this.job = null;
    if (this.set) this._free(this.set);
    this.set = null;
    this.share.value = 0;
  }

  /** @param snap a cut (a boot, a reset): no easing */
  update(camera, dt, snap = false) {
    const { x, z } = camera.position;
    const want = this.on && ringNear(z);
    if (!want) {
      if (this.set || this.job) this.drop();
      return;
    }
    if (!this.set) {
      if (!this.job) this._open();
      return;
    }
    this.late = snap ? 1 : damp(this.late, 1.05, 2.5, dt);
    this.share.value = Math.min(1, this.late) * ringView(x, z);
    for (const m of this.set.meshes) m.visible = this.share.value > 0.002;
  }
}
