// Water surfaces: lakes, streams and rivers.
//
// land.js says where water is (waterAt: signed distance to the shore and the surface
// level) and carves the bed; this only lays a sheet over it, per 32 m cell, wherever a
// cell has water in it. The sheet runs a metre past the shore so the waterline is the
// smooth line where it meets the ground, and it fades out over the shallows.
// No textures to download: ripples come from the shared noise texture, the reflection
// from the same sky colours and sun as everything else.

import * as THREE from 'three';
import { waterAt } from './land.js';
import { COLORS, glc, shared, makeNoiseTexture, skyBandGlsl } from './env.js';
import { TIME } from '../timeofday.js';

const CELL = 32;
const STEP = 1; // metres between vertices: the shore is only as smooth as the ground mesh anyway
const N = CELL / STEP;
const _w = { level: 0, depth: 0, ford: 0 };
const FORD_SHORE = 0.4; // how deep a ford's riffle looks (as metres in from a shore): clear, with the gravel showing through

/** @param big true for a great lake's sheet (greatlake.js): calmer, paler far off, with the sun glittering on it */
export function makeWaterMaterial(big = false) {
  return new THREE.ShaderMaterial({
    defines: big ? { BIG_LAKE: 1 } : {},
    fog: true,
    transparent: true,
    depthWrite: false,
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), tNoise: { value: makeNoiseTexture(256) }, uTime: shared.uTime },
    vertexShader: /* glsl */ `
      attribute float aShore;
      varying float vShore;
      #include <common>
      #include <fog_pars_vertex>
      void main() {
        vShore = aShore;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D tNoise;
      uniform float uTime;
      varying float vShore;
      #include <common>
      #include <fog_pars_fragment>
      void main() {
        // two layers of ripples drifting across each other
        vec2 p = vWPos.xz;
        #ifdef BIG_LAKE
        // a big lake is calmer: a slow broad swell under fine ripples
        vec2 a = texture2D(tNoise, p * 0.019 + vec2(uTime * 0.006, uTime * 0.004)).rg;
        vec2 b = texture2D(tNoise, p * 0.097 - vec2(uTime * 0.016, -uTime * 0.011)).gb;
        const float ROUGH = 0.15;
        const vec2 BANK = vec2(0.006, 0.05); // the far bank is a thin dark line in it: the rest mirrors the sky
        #else
        vec2 a = texture2D(tNoise, p * 0.043 + vec2(uTime * 0.011, uTime * 0.007)).rg;
        vec2 b = texture2D(tNoise, p * 0.117 - vec2(uTime * 0.019, -uTime * 0.013)).gb;
        const float ROUGH = 0.26;
        const vec2 BANK = vec2(0.04, 0.3);
        #endif
        vec3 n = normalize(vec3((a.x + b.x - 1.0) * ROUGH, 1.0, (a.y + b.y - 1.0) * ROUGH));
        vec3 v = normalize(cameraPosition - vWPos);
        float fresnel = 0.03 + 0.97 * pow(1.0 - max(dot(n, v), 0.0), 5.0);
        vec3 r = reflect(-v, n);
        // what the surface mirrors: sky above, the dark line of the far bank near the horizon
        float up = max(r.y, 0.0);
        vec3 sky = mix(${glc(COLORS.fog)}, ${glc(COLORS.zenith)}, pow(up, 0.55));${skyBandGlsl('sky', 'up')}
        sky = mix(sky, OW_FOG_SUN, owSunScatter(r) * (1.0 - pow(up, 0.7) * 0.6));
        vec3 mirrored = mix(vec3(0.035, 0.07, 0.04), sky, smoothstep(BANK.x, BANK.y, r.y + (a.x - 0.5) * BANK.y * 0.27));
        float glint = pow(max(dot(r, OW_SUN), 0.0), 260.0) * ${TIME.glint[0].toFixed(1)};
        #ifdef BIG_LAKE
        // glitter: wavelets catching the sun in a broad path toward it
        float spark = texture2D(tNoise, p * 0.31 + vec2(uTime * 0.05, -uTime * 0.035)).a * texture2D(tNoise, p * 0.83 - vec2(uTime * 0.07, uTime * 0.04)).r;
        glint += pow(max(dot(r, OW_SUN), 0.0), 24.0) * smoothstep(0.3, 0.5, spark) * ${TIME.glint[1].toFixed(1)};
        #endif
        // the water itself: clear and green over the shallows, dark where it is deep
        float depth = max(-vShore, 0.0) * 0.45;
        vec3 body = mix(vec3(0.11, 0.17, 0.12), vec3(0.014, 0.05, 0.05), smoothstep(0.0, 1.1, depth));
        vec3 col = mix(body, mirrored, fresnel) + ${glc(COLORS.sun)} * glint;
        float alpha = smoothstep(-0.05, 0.75, -vShore) * mix(0.8, 1.0, fresnel);
        gl_FragColor = vec4(col, alpha);
        #include <fog_fragment>
      }`,
  });
}

/** Build one cell's sheet, or null if the cell is dry. */
function buildCell(cx, cz) {
  const x0 = cx * CELL;
  const z0 = cz * CELL;
  // cheap test first: the corners, the centre and the edge midpoints
  let near = false;
  for (let i = 0; i <= 2 && !near; i++) for (let j = 0; j <= 2 && !near; j++) near = waterAt(x0 + (i * CELL) / 2, z0 + (j * CELL) / 2) < CELL;
  if (!near) return null;
  waterAt(x0 + CELL / 2, z0 + CELL / 2, _w);
  if (_w.great) return null; // a great lake has one sheet of its own (greatlake.js)
  const R = N + 1;
  const sd = new Float32Array(R * R);
  const level = new Float32Array(R * R); // a lake is level; running water follows the land
  const ford = new Float32Array(R * R);
  let wet = false;
  for (let j = 0; j < R; j++) {
    for (let i = 0; i < R; i++) {
      const d = waterAt(x0 + i * STEP, z0 + j * STEP, _w);
      sd[j * R + i] = d;
      level[j * R + i] = _w.level;
      if (_w.ford > 0) ford[j * R + i] = _w.ford; // (a ford's riffle, slowplan.js: a hand of water over pale gravel, so it reads as shallow)
      if (d < 1) wet = true;
    }
  }
  if (!wet) return null;
  const index = new Int32Array(R * R).fill(-1);
  const pos = [];
  const shore = [];
  const idx = [];
  const vert = (i, j) => {
    const k = j * R + i;
    if (index[k] < 0) {
      index[k] = pos.length / 3;
      pos.push(x0 + i * STEP, level[k], z0 + j * STEP);
      shore.push(Math.min(sd[k] + (Math.max(sd[k], -FORD_SHORE) - sd[k]) * ford[k], 4));
    }
    return index[k];
  };
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      if (Math.min(sd[j * R + i], sd[j * R + i + 1], sd[(j + 1) * R + i], sd[(j + 1) * R + i + 1]) > 1) continue;
      const a = vert(i, j), b = vert(i + 1, j), c = vert(i, j + 1), d = vert(i + 1, j + 1);
      idx.push(a, c, b, b, c, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('aShore', new THREE.Float32BufferAttribute(shore, 1));
  geo.setIndex(idx);
  geo.computeBoundingSphere();
  return geo;
}

export class Water {
  constructor(scene, quality) {
    this.range = Math.min(quality.treeRange, 320);
    this.material = makeWaterMaterial();
    this.group = new THREE.Group();
    this.group.name = 'water';
    scene.add(this.group);
    this.cells = new Map(); // "cx,cz" -> mesh, or null for a dry cell
    this.lastKey = '';
  }
  /** @param force build every missing cell now (loading, screenshots) instead of one per frame */
  update(camera, force = false) {
    const ccx = Math.floor(camera.position.x / CELL);
    const ccz = Math.floor(camera.position.z / CELL);
    const R = Math.ceil(this.range / CELL);
    const key = ccx + ',' + ccz;
    if (key !== this.lastKey) {
      this.lastKey = key;
      for (const [k, mesh] of this.cells) {
        const [x, z] = k.split(',');
        if (Math.abs(x - ccx) <= R + 1 && Math.abs(z - ccz) <= R + 1) continue;
        if (mesh) {
          this.group.remove(mesh);
          mesh.geometry.dispose();
        }
        this.cells.delete(k);
      }
      this.pending = [];
      for (let dz = -R; dz <= R; dz++) for (let dx = -R; dx <= R; dx++) if (!this.cells.has(ccx + dx + ',' + (ccz + dz))) this.pending.push([ccx + dx, ccz + dz, dx * dx + dz * dz]);
      this.pending.sort((a, b) => b[2] - a[2]); // nearest last
    }
    for (let budget = force ? Infinity : 2; this.pending && this.pending.length && budget > 0; budget--) {
      const [cx, cz] = this.pending.pop();
      const geo = buildCell(cx, cz);
      let mesh = null;
      if (geo) {
        mesh = new THREE.Mesh(geo, this.material);
        mesh.renderOrder = 2; // after the ground (1), which it blends over
        this.group.add(mesh);
      }
      this.cells.set(cx + ',' + cz, mesh);
    }
  }
}
