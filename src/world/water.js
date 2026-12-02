// Water surfaces: lakes, streams and rivers.
//
// land.js says where water is (waterAt: signed distance to the shore and the surface
// level) and carves the bed; this only lays a sheet over it, per 32 m cell, wherever a
// cell has water in it. The sheet runs a metre past the shore so the waterline is the
// smooth line where it meets the ground, and it fades out over the shallows.
// No textures to download: ripples come from the shared noise texture, the reflection
// from the same sky colours and sun as everything else.

import * as THREE from 'three';
import { waterAt, trailLongBridges, LB_WIDE, LB_TAPER, PLACE_PERIOD } from './land.js';
import { COLORS, glc, glcs, shared, makeNoiseTexture, skyBandGlsl, skyFogGlsl, skyZenithGlsl, skyRiseGlsl, jl, frontUniforms, FRONT_INIT_GLSL } from './env.js';
import { TIME, STYLE, ART, JOURNEY, WATERCOLOR } from '../timeofday.js';
import { rollFar } from './vistaplan.js';

const CELL = 32;
const STEP = 1; // metres between vertices: the shore is only as smooth as the ground mesh anyway
const N = CELL / STEP;
const _w = { level: 0, depth: 0, ford: 0 };
const FORD_SHORE = 0.4; // how deep a ford's riffle looks (as metres in from a shore): clear, with the gravel showing through

/** @param big true for a great lake's sheet (greatlake.js): calmer, paler far off, with the sun glittering on it */
export function makeWaterMaterial(big = false) {
  return new THREE.ShaderMaterial({
    defines: { ...(big ? { BIG_LAKE: 1 } : {}), ...(JOURNEY ? { OW_J_PIXEL: 1 } : {}) }, // (the journey: its look per fragment, a sheet's triangles are large; env.js "The front")
    fog: true,
    transparent: true,
    depthWrite: false,
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), tNoise: { value: makeNoiseTexture(256) }, uTime: shared.uTime, ...frontUniforms() },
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
      void main() {${FRONT_INIT_GLSL}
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
        vec3 sky = mix(${skyFogGlsl()}, ${skyZenithGlsl()}, pow(up, ${skyRiseGlsl()}));${skyBandGlsl('sky', 'up')}
        sky = mix(sky, OW_FOG_SUN, owSunScatter(r) * (1.0 - pow(up, 0.7) * 0.6));
        vec3 mirrored = mix(${JOURNEY ? jl('waterBank') : ART ? glcs(ART.water.bank) : 'vec3(0.035, 0.07, 0.04)'}, sky, smoothstep(BANK.x, BANK.y, r.y + (a.x - 0.5) * BANK.y * 0.27));
        float glint = pow(max(dot(r, OW_SUN), 0.0), 260.0) * ${TIME.glint[0].toFixed(1)};
        #ifdef BIG_LAKE
        // glitter: wavelets catching the sun in a broad path toward it
        float spark = texture2D(tNoise, p * 0.31 + vec2(uTime * 0.05, -uTime * 0.035)).a * texture2D(tNoise, p * 0.83 - vec2(uTime * 0.07, uTime * 0.04)).r;
        glint += pow(max(dot(r, OW_SUN), 0.0), 24.0) * smoothstep(0.3, 0.5, spark) * ${TIME.glint[1].toFixed(1)};
        #endif
        // the water itself: clear and green over the shallows, dark where it is deep
        float depth = max(-vShore, 0.0) * 0.45;
        vec3 body = mix(${JOURNEY ? jl('waterShallow') : ART ? glcs(ART.water.shallow) : 'vec3(0.11, 0.17, 0.12)'}, ${JOURNEY ? jl('waterDeep') : ART ? glcs(ART.water.deep) : 'vec3(0.014, 0.05, 0.05)'}, smoothstep(0.0, 1.1, depth));
${
          STYLE
            ? /* glsl */ `// the watercolour (timeofday.js STYLE): marbled washes of blue and teal that drift with the ripples (the noise already read)
        { float owM = sin((a.x + b.y) * ${STYLE.water[0].toFixed(1)} + (a.y - b.x) * 5.0);
          body = mix(body, mix(${glcs(STYLE.water[1])}, ${glcs(STYLE.water[2])}, smoothstep(-0.35, 0.35, owM)), ${STYLE.water[4].toFixed(2)});
          mirrored = mix(mirrored, ${glcs(STYLE.water[3])}, smoothstep(0.72, 0.9, owM) * ${STYLE.water[4].toFixed(2)});
          fresnel = min(fresnel, ${STYLE.water[5].toFixed(2)}); }
`
            : JOURNEY
              ? /* glsl */ `// the journey: the watercolour's marbled washes, by this water's share of them (skipped at 0)
        float owMarble = ${jl('marble')};
        if (owMarble > 0.0) { float owM = sin((a.x + b.y) * ${WATERCOLOR.water[0].toFixed(1)} + (a.y - b.x) * 5.0);
          body = mix(body, mix(${glcs(WATERCOLOR.water[1])}, ${glcs(WATERCOLOR.water[2])}, smoothstep(-0.35, 0.35, owM)), owMarble);
          mirrored = mix(mirrored, ${glcs(WATERCOLOR.water[3])}, smoothstep(0.72, 0.9, owM) * owMarble); }
        fresnel = min(fresnel, ${jl('mirror')});
`
              : ''
        }        vec3 col = mix(body, mirrored, fresnel) + ${glc(COLORS.sun)} * glint;
        float alpha = smoothstep(-0.05, 0.75, -vShore) * mix(0.8, 1.0, fresnel);
        gl_FragColor = vec4(col, alpha);
        #include <fog_fragment>
      }`,
  });
}

/**
 * A long bridge's river (land.js "Long bridges") is broad near the crossing: there its water is ONE
 * sheet over a block of whole cells (`rect`), at SHEET_STEP, instead of a hundred cells' meshes.
 * The block covers the broad water and its narrowing (LB_WIDE + LB_TAPER beyond where the trail
 * strays, p.xr); beyond it the river is an ordinary one, in ordinary cells.
 */
const SHEET_STEP = 2;
function sheetRect(cx, cz) {
  for (const lb of trailLongBridges(cz * CELL - PLACE_PERIOD, (cz + 1) * CELL + PLACE_PERIOD)) {
    const p = lb.place;
    const ax = p.xr + LB_WIDE + LB_TAPER + 8;
    const az = p.w + p.amp + 4;
    const r = { k: p.k, cx0: Math.floor((p.x0 - ax) / CELL), cx1: Math.floor((p.x0 + ax) / CELL), cz0: Math.floor((p.s0 - az) / CELL), cz1: Math.floor((p.s0 + az) / CELL) };
    if (cx >= r.cx0 && cx <= r.cx1 && cz >= r.cz0 && cz <= r.cz1) return r;
  }
  return null;
}

/** Build one cell's sheet (or a long bridge's block of cells, `nx` by `nz` at `step`), or null if it is dry. */
function buildCell(cx, cz, nx = 1, nz = 1, step = STEP) {
  const x0 = cx * CELL;
  const z0 = cz * CELL;
  if (nx === 1) {
    // cheap test first: the corners, the centre and the edge midpoints
    let near = false;
    for (let i = 0; i <= 2 && !near; i++) for (let j = 0; j <= 2 && !near; j++) near = waterAt(x0 + (i * CELL) / 2, z0 + (j * CELL) / 2) < CELL;
    if (!near) return null;
    waterAt(x0 + CELL / 2, z0 + CELL / 2, _w);
    if (_w.great) return null; // a great lake has one sheet of its own (greatlake.js)
  }
  const NX = (nx * CELL) / step;
  const NZ = (nz * CELL) / step;
  const R = NX + 1;
  const sd = new Float32Array(R * (NZ + 1));
  const level = new Float32Array(R * (NZ + 1)); // a lake is level; running water follows the land
  const ford = new Float32Array(R * (NZ + 1));
  let wet = false;
  for (let j = 0; j <= NZ; j++) {
    for (let i = 0; i < R; i++) {
      const d = waterAt(x0 + i * step, z0 + j * step, _w);
      sd[j * R + i] = d;
      level[j * R + i] = _w.level;
      if (_w.ford > 0) ford[j * R + i] = _w.ford; // (a ford's riffle, slowplan.js: a hand of water over pale gravel, so it reads as shallow)
      if (d < 1) wet = true;
    }
  }
  if (!wet) return null;
  const index = new Int32Array(R * (NZ + 1)).fill(-1);
  const pos = [];
  const shore = [];
  const idx = [];
  const vert = (i, j) => {
    const k = j * R + i;
    if (index[k] < 0) {
      index[k] = pos.length / 3;
      pos.push(x0 + i * step, level[k], z0 + j * step);
      shore.push(Math.min(sd[k] + (Math.max(sd[k], -FORD_SHORE) - sd[k]) * ford[k], 4));
    }
    return index[k];
  };
  for (let j = 0; j < NZ; j++) {
    for (let i = 0; i < NX; i++) {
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
    this.far = 1500; // ... and in a long view (vistaplan.js rollFar), as far ahead (in z) as the ground is drawn: the lake a kilometre off is no dry hole
    // (only ahead and behind: across, a stream runs on for ever and its far cells, sub-pixel, were 200 draw calls)
    this.material = makeWaterMaterial();
    this.group = new THREE.Group();
    this.group.name = 'water';
    scene.add(this.group);
    this.cells = new Map(); // "cx,cz" -> mesh, or null for a dry cell (or one in a long bridge's block)
    this.sheets = new Map(); // long bridge's place slot -> { mesh, rect }: its block's one sheet
    this.lastKey = '';
  }
  /** @param force build every missing cell now (loading, screenshots) instead of one per frame */
  update(camera, force = false) {
    const ccx = Math.floor(camera.position.x / CELL);
    const ccz = Math.floor(camera.position.z / CELL);
    const R = Math.ceil(this.range / CELL); // across (x)
    const RZ = Math.ceil((this.range + (this.far - this.range) * rollFar(camera.position.z)) / CELL); // along (z)
    const key = ccx + ',' + ccz + ',' + RZ;
    if (key !== this.lastKey) {
      this.lastKey = key;
      for (const [k, mesh] of this.cells) {
        const [x, z] = k.split(',');
        if (Math.abs(x - ccx) <= R + 1 && Math.abs(z - ccz) <= RZ + 1) continue;
        if (mesh) {
          this.group.remove(mesh);
          mesh.geometry.dispose();
        }
        this.cells.delete(k);
      }
      for (const [k, { mesh, rect }] of this.sheets) {
        if (ccx >= rect.cx0 - R - 1 && ccx <= rect.cx1 + R + 1 && ccz >= rect.cz0 - RZ - 1 && ccz <= rect.cz1 + RZ + 1) continue;
        if (mesh) {
          this.group.remove(mesh);
          mesh.geometry.dispose();
        }
        this.sheets.delete(k);
      }
      this.pending = [];
      for (let dz = -RZ; dz <= RZ; dz++) for (let dx = -R; dx <= R; dx++) if (!this.cells.has(ccx + dx + ',' + (ccz + dz))) this.pending.push([ccx + dx, ccz + dz, dx * dx + dz * dz]);
      this.pending.sort((a, b) => b[2] - a[2]); // nearest last
    }
    // two cells a frame; in a long view two wet ones and up to 64 in all (the cheap test: its far ring is thousands of dry cells)
    for (let budget = force ? Infinity : 2, dry = force ? Infinity : RZ > R ? 64 : 2; this.pending && this.pending.length && budget > 0 && dry > 0; ) {
      const [cx, cz] = this.pending.pop();
      const rect = sheetRect(cx, cz);
      if (rect) {
        // part of a long bridge's block: its one sheet, built the first time any of its cells is wanted
        if (!this.sheets.has(rect.k)) {
          const g = buildCell(rect.cx0, rect.cz0, rect.cx1 - rect.cx0 + 1, rect.cz1 - rect.cz0 + 1, SHEET_STEP);
          const mesh = g && new THREE.Mesh(g, this.material);
          if (mesh) {
            mesh.renderOrder = 2;
            this.group.add(mesh);
          }
          this.sheets.set(rect.k, { mesh, rect });
        }
        this.cells.set(cx + ',' + cz, null);
        budget--;
        dry--;
        continue;
      }
      const geo = buildCell(cx, cz);
      let mesh = null;
      if (geo) budget--;
      dry--; // (outside a long view two cells a frame, wet or dry, as ever)
      if (geo) {
        mesh = new THREE.Mesh(geo, this.material);
        mesh.renderOrder = 2; // after the ground (1), which it blends over
        this.group.add(mesh);
      }
      this.cells.set(cx + ',' + cz, mesh);
    }
  }
}
