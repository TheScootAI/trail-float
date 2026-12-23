// Water surfaces: lakes, streams and rivers.
//
// land.js says where water is (waterAt: signed distance to the shore and the surface
// level) and carves the bed; this only lays a sheet over it, per 32 m cell, wherever a
// cell has water in it. The sheet runs a metre past the shore so the waterline is the
// smooth line where it meets the ground, and it fades out over the shallows.
// No textures to download: ripples come from the shared noise texture, the reflection
// from the same sky colours and sun as everything else.

import * as THREE from 'three';
import { waterAt, groundHeight, trailLongBridges, LB_WIDE, LB_TAPER, PLACE_PERIOD } from './land.js';
import { COLORS, SKY_RISE, HORIZON, glc, glcs, shared, makeNoiseTexture, skyBandGlsl, skyAirGlsl, farLandGlsl } from './env.js';
import { TIME, TIME_NAME, ART, PAPER_STYLE } from '../timeofday.js';
import { hex } from './paper.js';
import { kit } from '../gpu/kit.js';
import { rollFar } from './vistaplan.js';
import { trailFords } from './slowplan.js';
import { LOOK2 } from '../styles.js';
import { mirror, waterDepth, rippleTexture, RIPPLE_RANGE, MW, MH, GAP_ROWS, MIRROR_SPAN, KNEE, TOP } from './watermirror.js';

const CELL = 32;
const STEP = 1; // metres between vertices: the shore is only as smooth as the ground mesh anyway
const N = CELL / STEP;
const _w = { level: 0, depth: 0, ford: 0, shelf: 0 };
const FORD_SHORE = 0.4; // how deep a ford's riffle looks (as metres in from a shore): clear, with the gravel showing through

// The water since the second look pass (LOOK2; docs/features/water.md), for the GLSL here and the TSL in src/gpu/water.js.
// `spread`: the ripples' slope, one standard deviation (a small water is sheltered, a great lake has a breeze on it);
// `clear`: how much of the bed a metre of water hides (1/m); `tiles`: m a repeat of the two layers of ripples.
const LIGHT = [0, 1, 2].map((i) => [COLORS.hemiSky, COLORS.sun].reduce((sum, c, k) => sum + c.toArray()[i] * (k ? TIME.sunIntensity * Math.sin((TIME.sunElevation * Math.PI) / 180) * 0.3 : TIME.hemiIntensity * 0.6), 0));
const lit = (c) => c.map((v, i) => +(v * LIGHT[i]).toFixed(5));
export const WATER = {
  small: { spread: 0.026, clear: 0.85, tiles: [9.7, 3.3], drift: [0.3, 0.2] },
  big: { spread: 0.036, clear: 0.7, tiles: [13.1, 4.3], drift: [0.5, 0.3] },
  bank: lit([0.036, 0.05, 0.016]), // ... a grassy bank,
  body: lit([0.013, 0.031, 0.024]), // deep water: what light comes back out of it
  bare: lit([0.02, 0.02, 0.021]), // ... ash
  foam: lit([0.36, 0.38, 0.37]),
  // what is mirrored, read four times up the picture: where (in smears; more of them higher: the waves
  // that lean to the eye are the ones it sees), how much of each, and how far aside
  taps: [[-1.1, 0.16, 0.4], [-0.25, 0.3, -1], [0.65, 0.32, 1], [1.7, 0.22, -0.4]],
  glow: 0.5, // how much of the sky's glow round the sun is mirrored: all of it paled a sunset's orange toward white
  // the most a spark is, times the sun's colour. By day just under where the bloom starts (timeofday.js BLOOM_FROM): white on screen all the
  // same, where 14 fed the bloom a veil that jumped from frame to frame as sparks came and went. A sunset's are low already: as they were
  spark: Math.min(TIME.glint[0] * 1.6, TIME_NAME === 'day' ? 2 : Infinity),
  blur: 0.9, // a roughness in slope (a wave turns what it mirrors by twice its own lean)
};
mirror.bankLight = WATER.bank;
mirror.ashLight = WATER.bare;
/** The far mountains the sky is drawn with (env.js HORIZON: public/assets/ranges2.webp), for the water to mirror; clear until main.js has it. */
export const farRange = { value: new THREE.DataTexture(new Uint8Array(4), 1, 1) };
farRange.value.needsUpdate = true;

/** @param big true for a great lake's sheet (greatlake.js): calmer, paler far off, with the sun glittering on it */
export function makeWaterMaterial(big = false) {
  if (kit.on) return kit.waterMaterial(big);
  if (LOOK2) return makeMirrorWater(big);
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
        const float ROUGH = 0.15;${PAPER_STYLE ? '\n        const float PAPER_F = 5.0;' : ''}
        const vec2 BANK = vec2(0.006, 0.05); // the far bank is a thin dark line in it: the rest mirrors the sky
        #else
        vec2 a = texture2D(tNoise, p * 0.043 + vec2(uTime * 0.011, uTime * 0.007)).rg;
        vec2 b = texture2D(tNoise, p * 0.117 - vec2(uTime * 0.019, -uTime * 0.013)).gb;
        const float ROUGH = 0.26;${PAPER_STYLE ? '\n        const float PAPER_F = 1.3;' : ''}
        const vec2 BANK = vec2(0.04, 0.3);
        #endif
        vec3 n = normalize(vec3((a.x + b.x - 1.0) * ROUGH, 1.0, (a.y + b.y - 1.0) * ROUGH));
        vec3 v = normalize(cameraPosition - vWPos);
        float fresnel = 0.03 + 0.97 * pow(1.0 - max(dot(n, v), 0.0), 5.0);
        vec3 r = reflect(-v, n);
        // what the surface mirrors: sky above, the dark line of the far bank near the horizon
        float up = max(r.y, 0.0);
        vec3 sky = mix(${glc(COLORS.fog)}, ${glc(COLORS.zenith)}, pow(up, ${SKY_RISE}));${skyBandGlsl('sky', 'up')}
        sky = mix(sky, OW_FOG_SUN, owSunScatter(r) * (1.0 - pow(up, 0.7) * 0.6));
        vec3 mirrored = mix(${ART ? glcs(ART.water.bank) : 'vec3(0.035, 0.07, 0.04)'}, sky, smoothstep(BANK.x, BANK.y, r.y + (a.x - 0.5) * BANK.y * 0.27));
        float glint = pow(max(dot(r, OW_SUN), 0.0), 260.0) * ${TIME.glint[0].toFixed(1)};
        #ifdef BIG_LAKE
        // glitter: wavelets catching the sun in a broad path toward it
        float spark = texture2D(tNoise, p * 0.31 + vec2(uTime * 0.05, -uTime * 0.035)).a * texture2D(tNoise, p * 0.83 - vec2(uTime * 0.07, uTime * 0.04)).r;
        glint += pow(max(dot(r, OW_SUN), 0.0), 24.0) * smoothstep(0.3, 0.5, spark) * ${TIME.glint[1].toFixed(1)};
        #endif
        // the water itself: clear and green over the shallows, dark where it is deep
        float depth = max(-vShore, 0.0) * 0.45;
${PAPER_STYLE ? `        // (the low-poly style: a sheet of paper facets drifting, each one flat tone from shallow to deep, the odd one
        // catching the sky, and a white cut edge along the shore)
        vec2 pc = owTri((p + vec2(uTime * 0.25, uTime * 0.11)) / PAPER_F) * PAPER_F;
        float hf = owHash(pc * 3.17);
        float hg = owHash(pc * 1.31 + 9.7);
        vec3 body = mix(${glcs(hex(PAPER_STYLE.paper.water.shallow))}, ${glcs(hex(PAPER_STYLE.paper.water.deep))}, smoothstep(0.0, 1.1, depth + (hf - 0.5) * 0.5));
        body *= 0.9 + 0.2 * hg;
        float fr = floor(fresnel * 3.0 + hf) / 3.0;
        vec3 col = mix(body, mix(sky, vec3(1.0), 0.25), clamp(fr, 0.0, 1.0) * 0.6) + ${glc(COLORS.sun)} * min(glint, 1.5) * step(0.6, hg);
        float foam = (1.0 - smoothstep(0.1, 0.16 + 0.1 * hf, -vShore)) * step(0.02, -vShore);
        col = mix(col, vec3(0.95, 0.97, 0.95), foam * 0.85);
        float alpha = step(0.02, -vShore) * mix(0.82, 1.0, clamp(fr + foam, 0.0, 1.0));` : `        vec3 body = mix(${ART ? glcs(ART.water.shallow) : 'vec3(0.11, 0.17, 0.12)'}, ${ART ? glcs(ART.water.deep) : 'vec3(0.014, 0.05, 0.05)'}, smoothstep(0.0, 1.1, depth));
        vec3 col = mix(body, mirrored, fresnel) + ${glc(COLORS.sun)} * glint;
        float alpha = smoothstep(-0.05, 0.75, -vShore) * mix(0.8, 1.0, fresnel);`}
        gl_FragColor = vec4(col, alpha);
        #include <fog_fragment>
      }`,
  });
}

const v3 = (c) => `vec3(${c.map((v) => v.toFixed(5)).join(', ')})`;
/**
 * LOOK2's water. A flat sheet mirrors the picture that watermirror.js paints round the camera (the real trees and banks), two
 * layers of small ripples break it, and what they are too small and far to show as waves smears it up and down, as a breeze
 * does. Behind the trees stand the sky's own mountains. Under that the bed shows through as far as the water is clear.
 */
function makeMirrorWater(big) {
  const W = big ? WATER.big : WATER.small;
  const H = HORIZON;
  const ROWS = MH + GAP_ROWS;
  return new THREE.ShaderMaterial({
    fog: true,
    transparent: true,
    depthWrite: false,
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), tNoise: { value: makeNoiseTexture(256) }, tRipple: { value: rippleTexture() }, tMirror: mirror.uniform, tFar: farRange, uMirror: mirror.view, uAir: shared.uAir, uTime: shared.uTime },
    vertexShader: /* glsl */ `
      attribute float aShore;
      varying float vDepth;
      #include <common>
      #include <fog_pars_vertex>
      void main() {
        vDepth = -aShore;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D tNoise;
      uniform sampler2D tRipple;
      uniform sampler2D tMirror;
      uniform sampler2D tFar;
      uniform vec4 uMirror;
      uniform float uAir;
      uniform float uTime;
      varying float vDepth;
      #include <common>
      #include <fog_pars_fragment>
      ${skyAirGlsl()}${farLandGlsl()}
      // the picture at an angle (radians on from its first) and a slope: the root of the light times the cover, and the cover
      vec4 owMirror(float a, float s) {
        return textureLod(tMirror, vec2(a * ${(1 / MIRROR_SPAN).toFixed(6)} + ${(0.5 / MW).toFixed(6)}, clamp(s / (s + ${KNEE.toFixed(2)}) * ${(TOP * MH).toFixed(3)}, 0.5, ${(MH - 0.5).toFixed(1)}) * ${(1 / ROWS).toFixed(6)}), 0.0);
      }
      void main() {
        vec2 p = vWPos.xz;
        vec3 toEye = cameraPosition - vWPos;
        float dist = length(toEye);
        vec3 v = toEye / dist;
        float still = max(v.y, 0.002) / max(length(v.xz), 0.001); // the slope a flat sheet would mirror at
        // gusts: some of the sheet ruffled, some of it slick
        float gust = 0.2 + 1.25 * smoothstep(0.3, 0.7, texture2D(tNoise, p * 0.0137 + vec2(uTime * 0.0023, uTime * 0.0011)).r);
        // the waves a pixel here can show, and the rest of them
        float pix = dist * 0.0022 / max(v.y, 0.01);
        float lost = pix * pix / (pix * pix + 0.06);
        vec2 q = vec2(p.y * 0.93 + p.x * 0.367, p.x * 0.93 - p.y * 0.367); // (along the wind, across it)
        vec2 a = texture2D(tRipple, q * ${(1 / W.tiles[0]).toFixed(5)} + vec2(uTime * ${(W.drift[0] / W.tiles[0]).toFixed(5)}, 0.0), 1.2).rg - 0.5; // (a mip softer than its pixels: what is mirrored turns on them, and sharp ones boil as the ride goes by)
        vec2 b = texture2D(tRipple, vec2(q.x * 0.8 + q.y * 0.6, q.y * 0.8 - q.x * 0.6) * ${(1 / W.tiles[1]).toFixed(5)} + vec2(uTime * ${(W.drift[1] / W.tiles[1]).toFixed(5)}, 0.0), 1.2).rg - 0.5;
        float spread = ${W.spread.toFixed(4)} * gust;
        a = (a * 0.8 + vec2(b.x * 0.8 - b.y * 0.6, b.y * 0.8 + b.x * 0.6) * 0.6) * ${(2 * RIPPLE_RANGE).toFixed(1)} * spread * (1.0 - 0.8 * lost);
        vec2 slope = vec2(a.x * 0.367 + a.y * 0.93, a.x * 0.93 - a.y * 0.367);
        vec3 n = normalize(vec3(slope.x, 1.0, slope.y));
        float face = max(dot(n, v), 0.02);
        float rough = spread * lost;
        float fresnel = 0.02 + 0.98 * pow(1.0 - face, 5.0 - 13.0 * rough) / (1.0 + 22.7 * pow(rough, 1.5));
        vec3 r = reflect(-v, n);
        // the slope of what is mirrored: small waves that lean to the eye are the ones it sees, so far water mirrors higher sky
        float turned = r.y / max(length(r.xz), 0.001);
        float rise = sqrt(turned * turned + 1.7 * rough * rough);
        float up = rise / sqrt(1.0 + rise * rise);
        vec3 level = normalize(vec3(r.x, 0.0, r.z));
        // the sky's own colours and the far mountains in it, in the same haze (env.js skyAirGlsl, farLandGlsl), softer than they stand
        vec3 to = normalize(vec3(level.x, rise, level.z)); // (to.y is up)
        vec3 sky = owSkyAir(to, ${glc(COLORS.fog)});
        if (up < ${H.rows[1].toFixed(3)}) {
          vec4 land = textureLod(tFar, vec2(atan(r.x, r.z) * 0.15915494 + 0.5, (up - (${H.rows[0]})) / ${(H.rows[1] - H.rows[0]).toFixed(3)}), log2(6.0 + 1100.0 * rough + 14.0 * still));
          land = owFarLand(land, to, mix(${glc(COLORS.fog)}, OW_FOG_SUN, owSunScatter(to)), uAir);
          sky = mix(sky, land.rgb, land.a);
        }
        float toSun = max(dot(to, OW_SUN), 0.0); // (and the sky's glow round the sun: without it the water under a low sun was duller than the sky it shows)
        sky += ${glc(COLORS.sun)} * (pow(toSun, 180.0) * ${(TIME.disc[1] * WATER.glow).toFixed(3)} + pow(toSun, 24.0) * ${(TIME.disc[2] * WATER.glow).toFixed(3)});
        // the trees and banks round it. A ripple turns what it mirrors the more the further off that is behind it: at a bank's
        // foot not at all. What would fall under the shore's foot is other water: folded back up
        float dir = atan(r.x, r.z) - uMirror.z;
        dir -= floor(dir * 0.15915494) * 6.2831853;
        float near = textureLod(tMirror, vec2(dir * ${(1 / MIRROR_SPAN).toFixed(6)} + ${(0.5 / MW).toFixed(6)}, (${MH.toFixed(1)} + clamp(still / (still + ${KNEE.toFixed(2)}) * ${(TOP * GAP_ROWS).toFixed(3)}, 0.5, ${(GAP_ROWS - 0.5).toFixed(1)})) * ${(1 / ROWS).toFixed(6)}), 0.0).r;
        float gap = 1.0 - near;
        float foot = still * near;
        float at = still + (turned - still) * gap - foot;
        float smear = (0.006 + ${WATER.blur.toFixed(2)} * rough + 0.03 * still) * gap;
        float wide = 0.002 + 0.02 * still + 0.05 * rough; // (and a little sideways: leaves, not a paper edge)
        vec4 seen = vec4(0.0);
${WATER.taps.map(([k, w, x]) => `        seen += ${w.toFixed(3)} * owMirror(dir + ${x.toFixed(2)} * wide, foot + abs(at + ${k.toFixed(3)} * smear));`).join('\n')}
        vec3 root = seen.rgb / max(seen.a, 0.004);
        // (painted in the haze of the whole way to it: less the haze from here to the eye, which the fog adds to all of it)
        float clearAir = exp(-fogDensity * fogDensity * dist * dist${TIME.hazeSun > 0 ? ` * (1.0 + ${TIME.hazeSun.toFixed(1)} * owSunScatter(-v))` : ''});
        vec3 thing = max(root * root - mix(fogColor, OW_FOG_SUN, owSunScatter(-v)) * (1.0 - clearAir), 0.0) / max(clearAir, 0.05);
        vec3 mirrored = mix(sky, thing, seen.a);
        // the sun on it
        float glint = 0.0;
        if (dot(r, OW_SUN) > 0.95) {
          // (wavelets finer than the rest of it needs: a patch of sparks, not one white blot)
          vec2 f = (textureLod(tRipple, q * 1.13 - vec2(uTime * 0.21, 0.0), max(log2(pix * 290.0), 0.0)).rg - 0.5) * ${(2 * RIPPLE_RANGE).toFixed(1)} * spread;
          glint = min(pow(max(dot(normalize(r + vec3(f.x, 0.0, f.y) * 2.0), OW_SUN), 0.0), 2200.0) * ${(TIME.glint[0] * 1.6).toFixed(1)}, ${WATER.spark.toFixed(1)}) * (1.0 - seen.a);
        }
        // through it: the bed, as far as the water is clear, then the water's own colour
        float water = max(vDepth, 0.0);
        float clear = exp(-${W.clear.toFixed(3)} * water * (1.0 + 1.0 / sqrt(1.0 - (1.0 - face * face) * 0.5627)));
        vec3 body = ${v3(WATER.body)};
        float alpha = 1.0 - (1.0 - fresnel) * clear;
        vec3 col = (fresnel * mirrored + (1.0 - fresnel) * (1.0 - clear) * body + ${glc(COLORS.sun)} * glint) / alpha;
        alpha *= smoothstep(-0.14, -0.02, vDepth);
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
  const deep = LOOK2 ? new Float32Array(R * (NZ + 1)) : null; // LOOK2: aShore is less the metres of water over the bed, not to the shore
  let wet = false;
  for (let j = 0; j <= NZ; j++) {
    for (let i = 0; i < R; i++) {
      const d = waterAt(x0 + i * step, z0 + j * step, _w);
      sd[j * R + i] = d;
      level[j * R + i] = _w.level;
      if (_w.ford > 0) ford[j * R + i] = _w.ford; // (a ford's riffle, slowplan.js: a hand of water over pale gravel, so it reads as shallow)
      if (deep) deep[j * R + i] = d < 40 ? waterDepth(d, _w) : -4;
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
      shore.push(deep ? -Math.max(deep[k], -4) : Math.min(sd[k] + (Math.max(sd[k], -FORD_SHORE) - sd[k]) * ford[k], 4));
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

/**
 * LOOK2: what the water does to a ford's slabs. The slabs are the ground cover's rocks (groundcover.js, "a ford's flat stepping
 * slabs"); this lays the same scans over them once more, see-through but for a dark wet band just over the water and a thin
 * broken line of foam where it laps. One ford at a time; a handful of instances, gone by WASH_FAR.
 */
const WASH_FAR = 45;
const washLevel = { value: 0 };
function makeWash() {
  if (kit.on) return kit.washMaterial(washLevel, WASH_FAR);
  return new THREE.ShaderMaterial({
    fog: true,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -4,
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), tNoise: { value: makeNoiseTexture(256) }, uTime: shared.uTime, uLevel: washLevel },
    vertexShader: /* glsl */ `
      #include <common>
      #include <fog_pars_vertex>
      void main() {
        vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D tNoise;
      uniform float uTime;
      uniform float uLevel;
      #include <common>
      #include <fog_pars_fragment>
      void main() {
        float over = vWPos.y - uLevel;
        vec4 nz = texture2D(tNoise, vWPos.xz * 0.73);
        float wet = 1.0 - smoothstep(0.015, 0.075, over + (nz.r - 0.5) * 0.05);
        float lap = over - 0.004 - 0.006 * sin(uTime * 2.1 + 14.0 * nz.b);
        float foam = (1.0 - smoothstep(0.002, 0.011, abs(lap))) * smoothstep(0.48, 0.62, texture2D(tNoise, vWPos.xz * 0.41 + vec2(uTime * 0.02, 0.0)).g);
        float seen = smoothstep(-0.012, -0.004, over) * (1.0 - smoothstep(${(WASH_FAR * 0.6).toFixed(1)}, ${WASH_FAR.toFixed(1)}, distance(vWPos, cameraPosition)));
        gl_FragColor = vec4(mix(vec3(0.006, 0.007, 0.007), ${v3(WATER.foam)}, foam), max(wet * 0.6, foam * 0.6) * seen);
        #include <fog_fragment>
      }`,
  });
}

export class Water {
  constructor(scene, quality, forest = null, cover = null) {
    this.scene = scene;
    this.forest = forest; // (what the water mirrors: watermirror.js)
    this.cover = cover; // (its rock scans: the wash on a ford's slabs)
    this.washed = null; // the ford whose slabs are washed now
    this.washes = [];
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
  /** The wash of the ford near z, if its rocks have come (they load behind the title screen). */
  _wash(z) {
    const f = trailFords(z - WASH_FAR - 20, z + WASH_FAR + 20)[0] || null;
    if (f === this.washed) return;
    const { rockSize, layers } = this.cover;
    const rocks = rockSize && rockSize.map((_, k) => layers.find((l) => l.key === `rock${k}`));
    if (f && !(rocks && rocks.every(Boolean))) return;
    for (const m of this.washes) {
      this.group.remove(m);
      m.dispose(); // (its instances: the scan's geometry is the ground cover's)
    }
    this.washes = [];
    this.washed = f;
    if (!f) return;
    washLevel.value = f.water;
    this.washMaterial ||= makeWash();
    const m = new THREE.Matrix4();
    const at = new THREE.Vector3();
    const turn = new THREE.Quaternion();
    const s = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0);
    rocks.forEach((rock, k) => {
      const slabs = f.slabs.filter((q) => Math.floor(q.variant * rockSize.length) === k);
      if (!slabs.length) return;
      const mesh = new THREE.InstancedMesh(rock.layer.mesh.geometry, this.washMaterial, slabs.length);
      slabs.forEach((q, i) => {
        // (groundcover.js's own numbers for a slab)
        const sy = (q.top - groundHeight(q.x, q.z) + 0.16) / rockSize[k][1];
        s.set((2.1 * q.b) / rockSize[k][0], sy, (2.1 * q.a) / rockSize[k][2]);
        mesh.setMatrixAt(i, m.compose(at.set(q.x, q.top + 0.04 - rockSize[k][1] * sy, q.z), turn.setFromAxisAngle(up, q.yaw), s));
      });
      mesh.computeBoundingSphere();
      mesh.renderOrder = 3; // (over the water, which has already covered what is under it)
      this.group.add(mesh);
      this.washes.push(mesh);
    });
  }
  /** What the water mirrors this frame (LOOK2), once the camera, the boats and the haze are where it is drawn. @param force every list now */
  reflect(camera, force = false) {
    if (!LOOK2 || !this.forest) return;
    const e = camera.matrixWorld.elements;
    if (this.scene.fog) mirror.fog = this.scene.fog;
    mirror.update(this.forest, camera.position.x, camera.position.y, camera.position.z, Math.atan2(-e[8], -e[10]), force);
  }
  /** @param force build every missing cell now (loading, screenshots) instead of one per frame */
  update(camera, force = false) {
    if (LOOK2 && this.cover) this._wash(camera.position.z);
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
