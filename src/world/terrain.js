// Endless terrain: a quadtree of square tiles around the camera. Every tile has the
// same vertex grid, so near tiles resolve the trail bed at 0.5 m while far tiles span
// hundreds of metres. Skirts hide the cracks between detail levels.

import * as THREE from 'three';
import { groundHeight, biome, openness, TRAIL_HALF_WIDTH } from './land.js';
import { makeNoiseTexture, DAPPLE_DEEPEN, LOW_SUN, shared, sunDir, glv, glcs, jl, FRONT_INIT_GLSL } from './env.js';
import { ART } from '../timeofday.js';
import { burnAt } from './burnplan.js';
import { vistaOpen, rollFar } from './vistaplan.js';
import { INK, STYLE, TIME, JOURNEY, CARTOON } from '../timeofday.js';

const N = 32; // segments per tile side
const ROOT = 512; // (a 512 m tile, 16 m vertices, is only ever drawn beyond SPLIT[512]: in a long view, past 640 m)
const MIN = 16;
// A tile of size S is split when the camera is closer than SPLIT[S] to it.
const SPLIT = { 32: 30, 64: 70, 128: 160, 256: 330, 512: 640 };
const VIEW = 520;
const glvSun = glv(sunDir);
const sunY = sunDir.y.toFixed(5);
const FAR_VIEW = 1500; // ... and in a long view (vistaplan.js rollFar), out to where the trail is still seen (docs/features/vista.md, "Long views")

const _sample = { h: 0, d: 0, t: 0, s: 0, q: 0, b: 0 };

// --- Ink and wash (?style=ink, the default on this branch; docs/features/art-styles.md). Left out of the
// shader text in the default style. The ground photos are read this many times coarser (log2: mips), and
// the tread gets a pen line along each edge: a fixed width on screen (INK_EDGE_PX phone pixels, so it is as
// confident far off as near), wobbling with the edge's own noise, fading out by INK_EDGE_FADE metres.
const INK_TEX_BLUR = 4;
const INK_EDGE_PX = 1.3;
const INK_EDGE_FADE = [45, 110];
const INK_TREAD_LIFT = TIME.sunElevation < 20 ? 0.7 : 0.35; // (a low sun leaves more of the tread in shade)
// (`share`: '' for the ink style; in the journey the section's share of ink, a uniform, and the block is skipped at 0)
const inkTrailGlsl = (share = '') => /* glsl */ `
    // ink: a pen line along the tread's edge (not on a berm's wall; the split's two paths get theirs too)
    ${share ? `if (${share} > 0.0) {` : '{'}
      float owPx = max(fwidth(td), 1e-4) * uInkPx;
      float owLine = 1.0 - smoothstep(0.5 * ${INK_EDGE_PX.toFixed(2)}, 0.5 * ${INK_EDGE_PX.toFixed(2)} + 0.9, abs(td - edge - 0.05) / owPx);
      owLine *= (1.0 - smoothstep(${INK_EDGE_FADE[0].toFixed(1)}, ${INK_EDGE_FADE[1].toFixed(1)}, owFar)) * (1.0 - wall)${share ? ` * ${share}` : ''};
      col = mix(col, col * 0.06, owLine);
      col *= 1.0 + ${INK_TREAD_LIFT.toFixed(2)}${share ? ` * ${share}` : ''} * ribbon * (1.0 - owLine); // the tread paler still: paper even in shade, where the washes hatch
    }`;
const INK_TRAIL_GLSL = inkTrailGlsl();

function buildTileGeometry(x0, z0, size) {
  const cell = size / N;
  const G = N + 3; // height grid includes one extra ring for normals
  const heights = new Float32Array(G * G);
  const trail = new Float32Array(G * G);
  const signed = new Float32Array(G * G); // the same, signed across the trail where it is the trail's own (below)
  const bermQ = new Float32Array(G * G); // where across a berm (land.js groundHeight: out.q, out.b)
  const bermH = new Float32Array(G * G);
  for (let j = 0; j < G; j++) {
    for (let i = 0; i < G; i++) {
      groundHeight(x0 + (i - 1) * cell, z0 + (j - 1) * cell, _sample);
      heights[j * G + i] = _sample.h;
      trail[j * G + i] = _sample.t; // (how far from the tread: a split's two paths are two ribbons, land.js groundHeight out.t)
      // Signed where |d| is the distance from the tread (the plain trail: not a split's paths or a circuit's), so a far tile's
      // vertices 4 or 8 m apart either side of the tread interpolate through zero on it and the ribbon survives (unsigned, two
      // vertices 4 m either side read 4 m from it all the way across: the trail was gone past about 100 m). docs/features/vista.md
      signed[j * G + i] = Math.abs(Math.abs(_sample.d) - _sample.t) < 1e-4 ? _sample.d : _sample.t;
      bermQ[j * G + i] = _sample.q;
      bermH[j * G + i] = _sample.b;
    }
  }
  // Vertex grid: (N+1)^2 real vertices + a skirt ring => (N+3)^2
  const V = N + 3;
  const pos = new Float32Array(V * V * 3);
  const nor = new Float32Array(V * V * 3);
  const land = new Float32Array(V * V * 4);
  const berm = new Float32Array(V * V * 4); // berm q, berm h, how burnt (burnplan.js), how much a vista's open valley (vistaplan.js)
  const skirt = size * 0.03 + 0.4;
  let minY = Infinity;
  let maxY = -Infinity;
  for (let j = 0; j < V; j++) {
    for (let i = 0; i < V; i++) {
      const ci = Math.min(Math.max(i - 1, 0), N);
      const cj = Math.min(Math.max(j - 1, 0), N);
      const isSkirt = ci !== i - 1 || cj !== j - 1;
      const gi = ci + 1;
      const gj = cj + 1;
      const h = heights[gj * G + gi];
      const k = j * V + i;
      const wx = x0 + ci * cell;
      const wz = z0 + cj * cell;
      pos[k * 3] = ci * cell;
      pos[k * 3 + 1] = isSkirt ? h - skirt : h;
      pos[k * 3 + 2] = cj * cell;
      if (h < minY) minY = h;
      if (h > maxY) maxY = h;
      const hx = heights[gj * G + gi + 1] - heights[gj * G + gi - 1];
      const hz = heights[(gj + 1) * G + gi] - heights[(gj - 1) * G + gi];
      const inv = 1 / Math.sqrt(hx * hx + hz * hz + 4 * cell * cell);
      nor[k * 3] = -hx * inv;
      nor[k * 3 + 1] = 2 * cell * inv;
      nor[k * 3 + 2] = -hz * inv;
      land[k * 4] = trail[gj * G + gi];
      land[k * 4 + 1] = openness(wx, wz);
      land[k * 4 + 2] = biome(wx, wz);
      land[k * 4 + 3] = signed[gj * G + gi];
      berm[k * 4] = bermQ[gj * G + gi];
      berm[k * 4 + 1] = bermH[gj * G + gi];
      berm[k * 4 + 2] = burnAt(wx, wz);
      berm[k * 4 + 3] = 1 - vistaOpen(wx, wz);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geo.setAttribute('aLand', new THREE.BufferAttribute(land, 4));
  geo.setAttribute('aBerm', new THREE.BufferAttribute(berm, 4));
  // the CPU copies are only needed for the upload
  for (const a of Object.values(geo.attributes)) a.onUpload(freeArray);
  geo.setIndex(sharedIndex());
  const cy = (minY + maxY) / 2;
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(size / 2, cy, size / 2), Math.hypot(size * 0.7072, (maxY - minY) / 2 + skirt));
  geo.boundingBox = new THREE.Box3(new THREE.Vector3(0, minY - skirt, 0), new THREE.Vector3(size, maxY, size));
  return geo;
}

function freeArray() {
  this.array = null;
}

let _index = null;
function sharedIndex() {
  if (_index) return _index;
  const V = N + 3;
  const idx = new Uint16Array((V - 1) * (V - 1) * 6);
  let p = 0;
  for (let j = 0; j < V - 1; j++) {
    for (let i = 0; i < V - 1; i++) {
      const a = j * V + i;
      const b = a + 1;
      const c = a + V;
      const d = c + 1;
      idx[p++] = a;
      idx[p++] = c;
      idx[p++] = b;
      idx[p++] = b;
      idx[p++] = c;
      idx[p++] = d;
    }
  }
  _index = new THREE.BufferAttribute(idx, 1);
  return _index;
}

/** Ground layers: file stem under assets/ground/ and metres per texture repeat. */
export const GROUND_LAYERS = [
  { name: 'needles', tile: 2.4 }, // conifer floor: needles, cones, twigs
  { name: 'leaves', tile: 1.9 }, // broadleaf / aspen litter
  { name: 'grass', tile: 2.8 }, // mossy grass in clearings and along the verge
  { name: 'trail', tile: 2.3 }, // packed dirt and pebbles of the tread
];

/**
 * Ground material: four photoscanned layers (Poly Haven, see tools/pack_ground.py)
 * chosen by biome, openness and distance to the trail, blended by their height maps so
 * pebbles poke through litter instead of cross-fading, with per-layer normal and
 * roughness and, close to the camera, parallax depth.
 *
 * @param textures { needles: { col, nrm }, leaves: ..., grass: ..., trail: ... }
 *   col = albedo (rgb) + height (a); nrm = normal xy (rg) + roughness (b)
 */
export function makeTerrainMaterial(textures, renderer, quality) {
  const aniso = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  for (const layer of GROUND_LAYERS) {
    const { col, nrm } = textures[layer.name];
    for (const t of [col, nrm]) {
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = aniso;
    }
    col.colorSpace = THREE.SRGBColorSpace;
    nrm.colorSpace = THREE.NoColorSpace;
  }
  const noiseTex = makeNoiseTexture(256);

  const mat = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 });
  const J = JOURNEY; // the journey (timeofday.js): the three styles' ground numbers are uniforms here (env.js shared.owJG, owJG2)
  const G = ART && ART.ground; // the cartoon look (timeofday.js): the photos read from a coarser mip (smooth, and cheaper), flatter bumps, clean colours
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.tNoise = { value: noiseTex };
    shader.uniforms.uFar = shared.uFar;
    if (INK || J) shader.uniforms.uInkPx = shared.uInkPx;
    GROUND_LAYERS.forEach((layer, i) => {
      shader.uniforms[`tCol${i}`] = { value: textures[layer.name].col };
      shader.uniforms[`tNrm${i}`] = { value: textures[layer.name].nrm };
    });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nattribute vec4 aLand;\nattribute vec4 aBerm;\nvarying vec4 vLand;\nvarying vec4 vBerm;\nvarying vec3 vOwN;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvLand = aLand;\nvBerm = aBerm;\nvOwN = normal;`);

    const layers = GROUND_LAYERS.map((l, i) => ({ i, uv: `uv${i}`, scale: (1 / l.tile).toFixed(5) }));
    // (ink and the watercolour: the photos read coarser, so the ground is washes and not a photo; docs/features/art-styles.md)
    const grad = (l) => (J ? `${l.scale} * owJG.x` : STYLE ? (l.scale * STYLE.groundMip).toFixed(5) : INK ? `${l.scale} * ${INK_TEX_BLUR.toFixed(1)}` : l.scale);
    const sampleAll = (target, sampler) => layers.map((l) => `if (w[${l.i}] > 0.004) ${target}${l.i} = textureGrad(${sampler}${l.i}, ${l.uv} + par * ${l.scale}, dx * ${grad(l)}, dy * ${grad(l)});`).join('\n      ');

    if (J) shader.fragmentShader = shader.fragmentShader.replace('void main() {', 'void main() {' + FRONT_INIT_GLSL);
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
uniform sampler2D tNoise;
uniform float uFar; // 0..1 how far into a long view the camera is (env.js shared.uFar, vistaplan.js rollView)${INK || J ? '\nuniform float uInkPx; // screen pixels per pixel of the phone held sideways (post.js)' : ''}
${layers.map((l) => `uniform sampler2D tCol${l.i};\nuniform sampler2D tNrm${l.i};`).join('\n')}
varying vec4 vLand; // x: how far from the tread; y: openness; z: biome; w: x signed across the plain trail
varying vec4 vBerm; // x, y: a berm (below); z: how burnt the land is (world/burnplan.js; ruts.js too); w: a vista's open valley (vistaplan.js)
varying vec3 vOwN;
vec3 owGroundN;
float owGroundRough;
// height blend: the layer that stands proud wins, softened over a small depth
vec4 owHeightBlend(vec4 w, vec4 h) {
  vec4 hw = mix(vec4(-8.0), h + w * 1.7, step(0.004, w));
  float top = max(max(hw.x, hw.y), max(hw.z, hw.w)) - 0.22;
  vec4 b = max(hw - top, 0.0);
  return b / (b.x + b.y + b.z + b.w);
}`,
      )
      .replace(
        '#include <map_fragment>',
        /* glsl */ `
  {${J ? `
    // the journey: this ground's own look (env.js "The front": the shares at its world z)
    vec4 owJG = vec4(${jl('groundBlur')}, ${jl('groundNormal')}, ${jl('groundFlat')}, ${jl('grassy')}); // the photos' footprint (times); bumps; how flat-coloured; more floor grass
    vec3 owJG2 = vec3(${jl('mottle')}, ${jl('inkEdge')}, ${jl('parallax')}); // pigment mottle; the tread's pen line; parallax` : ''}
    vec2 wxz = vWPos.xz;
    vec2 dx = dFdx(wxz)${G ? ` * ${G.blur.toFixed(1)}` : ''};
    vec2 dy = dFdy(wxz)${G ? ` * ${G.blur.toFixed(1)}` : ''};
    vec4 nzL = texture2D(tNoise, wxz * 0.012);
    vec4 nzM = texture2D(tNoise, wxz * 0.09);
    vec4 nzS = texture2D(tNoise, wxz * 0.73);
    ${layers.map((l) => `vec2 uv${l.i} = wxz * ${l.scale};`).join('\n    ')}

    // --- where each layer belongs: x = trail distance, y = openness, z = biome
    // (w, signed, crosses zero on the tread between vertices far apart; where the nearest point on the trail jumps, on the
    // inside of a bend or between a mountain's legs, it crosses zero too, but there x, unsigned, stays 6 m and more: x wins)
    float td = mix(abs(vLand.w), abs(vLand.x), smoothstep(4.5, 6.5, abs(vLand.x)));
    // the tread must read at a glance from a low camera: a fairly clean edge ...
    float edge = ${TRAIL_HALF_WIDTH.toFixed(2)} + (nzS.r - 0.5) * 0.26 + (nzM.g - 0.5) * 0.2;
    // a vista's valley (world/vistaplan.js): far off, the tread's worn verge reads as part of it, so it holds its width in pixels
    // a little longer (1.6 m is 2 px at 300 m on the phone held sideways); nothing changes within 150 m
    float owVista = vBerm.w;
    // In a long view (uFar) the ground out past where trees are drawn (340 m on High) is all open meadow, like the corridor:
    // beyond its edges there would be bare forest floor otherwise. And the tread widens with distance on out to a kilometre
    // and more (3 m either side at 1 km: about 2 px), and is paler.
    float owFar = distance(vWPos, cameraPosition);
    float owLong = uFar * smoothstep(300.0, 450.0, owFar);
    owVista = max(owVista, owLong);
    if (owVista > 0.0) edge += owVista * (0.9 * smoothstep(150.0, 450.0, owFar) + uFar * min(2.2, 0.0026 * max(owFar - 400.0, 0.0)));
    float tread = 1.0 - smoothstep(edge - 0.16, edge + 0.2, td);
    // a berm (x: 0..1 up its wall, 1..2 down its back; y: its height here) is packed dirt
    // like the tread, a shade darker, with a pale worn lip along its crest
    float wall = smoothstep(0.03, 0.13, vBerm.y + (nzS.r - 0.5) * 0.04);
    float lip = wall * (1.0 - smoothstep(0.04, 0.2, abs(vBerm.x - 1.0)));
    float ribbon = tread;
    tread = max(tread, wall);
    float verge = (1.0 - smoothstep(1.0, 4.0, td)) * 0.22;
    float grassy = max(smoothstep(0.42, 0.62, nzM.g * 0.55 + nzL.r * 0.35 + nzS.g * 0.25 + vLand.y * 0.55 - 0.08 + verge${J ? ' + owJG.w' : G ? ` + ${G.grassy.toFixed(2)}` : ''}), owLong);
    float leafy = smoothstep(0.05, 0.4, vLand.z + (nzM.b - 0.5) * 0.5);
    vec4 w = vec4((1.0 - leafy) * (1.0 - grassy), leafy * (1.0 - grassy), grassy, 0.0) * (1.0 - tread);
    w.w = tread;

    vec2 par = vec2(0.0);
    vec4 c0 = vec4(0.0), c1 = vec4(0.0), c2 = vec4(0.0), c3 = vec4(0.0);
    ${sampleAll('c', 'tCol')}
    vec4 b = owHeightBlend(w, vec4(c0.a, c1.a, c2.a, c3.a));
#ifdef OW_PARALLAX
    // one refinement step near the camera: slide the lookup along the view ray by the height
    float owDist = distance(vWPos, cameraPosition);
    if (owDist < 16.0${J ? ' && owJG2.z > 0.0' : ''}) {
      vec3 v = normalize(cameraPosition - vWPos);
      float h = dot(b, vec4(c0.a, c1.a, c2.a, c3.a));
      par = v.xz / max(v.y, 0.3) * (h - 0.55) * 0.055 * (1.0 - smoothstep(9.0, 16.0, owDist))${J ? ' * owJG2.z' : ''};
      ${sampleAll('c', 'tCol')}
      b = owHeightBlend(w, vec4(c0.a, c1.a, c2.a, c3.a));
    }
#endif
    w = b;
    vec4 n0 = vec4(0.5, 0.5, 1.0, 1.0), n1 = n0, n2 = n0, n3 = n0;
    ${INK || (STYLE && !STYLE.groundNormal) ? '// (ink, the watercolour: flat washes, no normal maps read)' : J ? `if (owJG.y > 0.0) {\n      ${sampleAll('n', 'tNrm')}\n    }` : sampleAll('n', 'tNrm')}

    // ... pale, dry, packed dirt against the darker forest floor ...
    vec3 col = c0.rgb * b.x + c1.rgb * b.y + c2.rgb * b.z + c3.rgb * b.w * vec3(1.82, 1.69, 1.48);${G ? `
    // the cartoon look: each layer mostly its own clean colour, the photo only a soft texture in it
    col = mix(col, ${glcs(G.needles)} * b.x + ${glcs(G.leaves)} * b.y + ${glcs(G.grass)} * b.z + ${glcs(G.trail)} * b.w, ${G.flat.toFixed(2)});` : J ? `
    // the journey: the cartoon's clean colours, by the section's share of them
    if (owJG.z > 0.0) col = mix(col, ${glcs(CARTOON.ground.needles)} * b.x + ${glcs(CARTOON.ground.leaves)} * b.y + ${glcs(CARTOON.ground.grass)} * b.z + ${glcs(CARTOON.ground.trail)} * b.w, owJG.z);` : ''}
    // large-scale variation so the photo repeats never line up: damp hollows, sun-dried rises
    // (much less of it on the tread, which should stay one readable ribbon)
    col *= mix(0.78 + 0.5 * nzL.g, 0.96 + 0.12 * nzL.g, b.w);
    col = mix(col, col * vec3(0.72, 0.7, 0.66), smoothstep(0.55, 0.8, nzM.r) * (1.0 - tread) * 0.6);
    // ... and a darker, damper shoulder just outside it, where feet and wheels never go
    float shoulder = smoothstep(edge - 0.1, edge + 0.25, td) * (1.0 - smoothstep(edge + 0.5, edge + 1.7, td)) * (1.0 - wall);
    col *= 1.0 - 0.22 * shoulder;
    col *= mix(vec3(1.0), vec3(0.7, 0.66, 0.62), wall * (1.0 - ribbon) * (1.0 - lip)) * (1.0 + 0.3 * lip);
    // worn centre line of the tread is a touch paler and smoother
    float worn = ribbon * (1.0 - smoothstep(0.0, 0.5, td));
    col *= 1.0 + 0.12 * worn;
    // a Sidewinder's hillside (land.js granite, carried as a biome far below the noise's range):
    // pale decomposed granite, greyer and lighter than forest dirt, the tread palest of all
    float granite = smoothstep(-1.3, -2.6, vLand.z);
    // (off the tread only: the tread keeps its own warm dirt, a little brighter, so it still reads at a glance)
    col = mix(col, vec3(dot(col, vec3(0.3333))) * vec3(1.02, 1.0, 0.95) + 0.02, granite * 0.66 * (1.0 - tread));
    col *= 1.0 + 0.2 * granite * tread;
    // a burnt forest (world/burnplan.js): off the tread the floor is char, with drifts of pale grey ash;
    // the tread keeps its own dirt, so it reads all the better against it. A ragged edge from the noise.
    float owBurn = smoothstep(0.0, 1.0, vBerm.z * 1.4 - 0.25 + (nzM.g - 0.5) * 0.5) * (1.0 - tread);
    if (owBurn > 0.0) {
      float owG = dot(col, vec3(0.3333));
      float owAsh = smoothstep(0.66, 0.9, nzM.b * 0.65 + nzS.r * 0.45 + nzL.g * 0.2);
      vec3 owChar = vec3(owG) * vec3(0.17, 0.16, 0.15) + 0.002;
      col = mix(col, mix(owChar, vec3(owG) * vec3(0.62, 0.6, 0.58) + 0.015, owAsh * 0.45), owBurn);
    }
    col *= 1.0 + 0.12 * vBerm.z * tread; // (and the tread a shade paler there, so it holds out against the char at a low sun too)
    // a vista's valley: greener meadow grass and an evener sward (off the tread), so the pale tread winding through it reads from far up
    owNoCanopy = owVista; // (and no canopy dapple on it beyond the shadow map: there are no trees to cast it; env.js)
    if (owVista > 0.0) {
      float owSward = owVista * b.z * (1.0 - tread);
      col = mix(col, col * vec3(0.8, 1.05, 0.62) * (1.06 - 0.24 * nzL.g), owSward * 0.85);
      col *= 1.0 + 0.14 * owVista * tread;
      // a long view: the folds of the land shaded harder (the slope's lean to the sun, so far hills read as hills), the far tread paler
      if (uFar > 0.0) {
        float owLean = clamp(dot(normalize(vOwN), ${glvSun}) - ${sunY}, -0.15, 0.15);
        col *= 1.0 + uFar * owVista * (2.2 * owLean * (1.0 - tread) + 0.3 * tread * smoothstep(200.0, 600.0, owFar));
      }
    }${INK ? INK_TRAIL_GLSL : J ? inkTrailGlsl('owJG2.y') : ''}
    diffuseColor.rgb *= col;${J ? `
    // the journey: the watercolour's pigment mottle, from the noise already read
    diffuseColor.rgb *= 1.0 + owJG2.x * (nzM.a * 0.6 + nzS.b * 0.4 - 0.5) * (1.0 - 0.6 * b.w);` : ''}${STYLE ? `
    // the watercolour: plain Lambert on the ground (env.js owBandNL), and its pigment mottle from the noise already read
    owWash = 0.0;
    diffuseColor.rgb *= 1.0 + ${(STYLE.mottle[1] * 2).toFixed(3)} * (nzM.a * 0.6 + nzS.b * 0.4 - 0.5) * (1.0 - 0.6 * b.w);` : ''}

    vec3 nb = n0.xyz * b.x + n1.xyz * b.y + n2.xyz * b.z + n3.xyz * b.w;
    vec2 nxy = (nb.xy * 2.0 - 1.0) * ${J ? 'owJG.y' : G ? G.normal.toFixed(2) : '1.25'};
    // texture u runs along world +x and v along world +z
    owGroundN = normalize(normalize(vOwN) + vec3(nxy.x, 0.0, nxy.y));
    owGroundRough = clamp(nb.z * (1.0 - 0.12 * worn), 0.35, 1.0);${DAPPLE_DEEPEN > 0 ? '\n    owOpen = vLand.y; // forest ground keeps less sun in the dapple at a low sun (env.js)' : ''}${LOW_SUN ? '\n    owGround = 1.0; // level ground takes more of a grazing sun (env.js LOW_SUN_GLSL)\n    owRim = 0.0;' : ''}
  }
`,
      )
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor = owGroundRough;`)
      .replace('#include <normal_fragment_maps>', `normal = normalize(mat3(viewMatrix) * owGroundN);`);
  };
  const parallax = quality.parallax && !INK && !STYLE && !G; // (ink, the watercolour, the cartoon: a flat wash has nothing for parallax to show)
  if (parallax) mat.defines = { ...mat.defines, OW_PARALLAX: '' };
  if (J) mat.defines = { ...mat.defines, OW_J_PIXEL: '' }; // (the journey: the look per fragment, not per vertex: far tiles' triangles are large, and change with the level of detail)
  if (STYLE) mat.defines = { ...mat.defines, OW_NO_MOTTLE: '' }; // (the fog chunk's pigment mottle: the terrain has its own, from the noise it reads anyway)
  mat.customProgramCacheKey = () => 'ow-terrain6' + (parallax ? '-p' : '') + (INK ? '-ink' : '');
  // (a single style's text differs with the style, but a page has one style: the key need not say which)
  return mat;
}

/**
 * The same ground material with vertex colours multiplied in (the same shader patch, the same
 * textures: a separate program only for the `vertexColors` define). world/ruts.js draws a long
 * steep's ruts with it, darkening the grooves.
 */
export function terrainVariant(base, key) {
  const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, vertexColors: true });
  m.onBeforeCompile = base.onBeforeCompile;
  m.defines = { ...base.defines };
  m.customProgramCacheKey = () => base.customProgramCacheKey() + '-' + key;
  return m;
}

class Tile {
  constructor(x, z, size) {
    this.x = x;
    this.z = z;
    this.size = size;
    this.mesh = null;
    this.lastUsed = 0;
  }
}

export class Terrain {
  constructor(scene, material) {
    this.material = material;
    this.view = VIEW; // m out to which the ground is drawn: VIEW, or more in a long view (update)
    this.group = new THREE.Group();
    this.group.name = 'terrain';
    scene.add(this.group);
    this.tiles = new Map();
    this.visible = [];
    this.wanted = [];
    this.pending = [];
    this.lastX = Infinity;
    this.lastZ = Infinity;
    this.dirty = false; // the wanted tile set differs from what is on screen
    this.frame = 0;
  }

  _collect(x, z, size, cx, cz, out) {
    const dx = Math.max(x - cx, 0, cx - (x + size));
    const dz = Math.max(z - cz, 0, cz - (z + size));
    const dist = Math.hypot(dx, dz);
    if (dist > this.view) return;
    if (size > MIN && dist < SPLIT[size]) {
      const h = size / 2;
      this._collect(x, z, h, cx, cz, out);
      this._collect(x + h, z, h, cx, cz, out);
      this._collect(x, z + h, h, cx, cz, out);
      this._collect(x + h, z + h, h, cx, cz, out);
    } else {
      out.push(x, z, size, dist);
    }
  }

  _tile(x, z, size) {
    const key = `${size}:${x}:${z}`;
    let t = this.tiles.get(key);
    if (!t) {
      t = new Tile(x, z, size);
      this.tiles.set(key, t);
    }
    return t;
  }

  _build(t) {
    const geo = buildTileGeometry(t.x, t.z, t.size);
    const mesh = new THREE.Mesh(geo, this.material);
    mesh.position.set(t.x, 0, t.z);
    mesh.receiveShadow = true;
    // The ground shader is the costliest in the scene and most of the ground is hidden
    // behind trunks and undergrowth: draw it after them so the depth test rejects it.
    mesh.renderOrder = 1;
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    mesh.visible = false;
    this.group.add(mesh);
    t.mesh = mesh;
  }

  /** @param {boolean} sync build everything needed right now (used while loading) */
  update(camX, camZ, sync = false) {
    this.frame++;
    if (Math.hypot(camX - this.lastX, camZ - this.lastZ) > 3 || sync) {
      this.lastX = camX;
      this.lastZ = camZ;
      // a long view draws the ground further out, grown and shrunk with the camera's z (vistaplan.js rollFar: the end of the ground stays in the haze)
      const view = (this.view = VIEW + (FAR_VIEW - VIEW) * rollFar(camZ));
      const list = [];
      const r0x = Math.floor((camX - view) / ROOT);
      const r1x = Math.floor((camX + view) / ROOT);
      const r0z = Math.floor((camZ - view) / ROOT);
      const r1z = Math.floor((camZ + view) / ROOT);
      for (let rz = r0z; rz <= r1z; rz++) for (let rx = r0x; rx <= r1x; rx++) this._collect(rx * ROOT, rz * ROOT, ROOT, camX, camZ, list);
      this.wanted = [];
      this.pending = [];
      for (let i = 0; i < list.length; i += 4) {
        const t = this._tile(list[i], list[i + 1], list[i + 2]);
        t.dist = list[i + 3];
        this.wanted.push(t);
        if (!t.mesh) this.pending.push(t);
      }
      this.pending.sort((a, b) => b.dist - a.dist); // pop() takes nearest
      this.dirty = true;
    }
    // Build a few tiles per frame; swap the visible set once the new one is complete.
    const budget = sync ? Infinity : 1; // ~1 ms per tile on the main thread
    let built = 0;
    while (this.pending.length && built < budget) {
      this._build(this.pending.pop());
      built++;
    }
    if (this.dirty && this.pending.length === 0) {
      for (const t of this.visible) t.mesh.visible = false;
      for (const t of this.wanted) {
        t.mesh.visible = true;
        t.lastUsed = this.frame;
      }
      this.visible = this.wanted;
      this.dirty = false;
      this._evict();
    }
  }

  _evict() {
    if (this.tiles.size < 700) return;
    const old = [...this.tiles.entries()].filter(([, t]) => t.lastUsed !== this.frame && t.mesh).sort((a, b) => a[1].lastUsed - b[1].lastUsed);
    for (let i = 0; i < old.length - 250; i++) {
      const [key, t] = old[i];
      this.group.remove(t.mesh);
      t.mesh.geometry.setIndex(null); // index buffer is shared between tiles
      t.mesh.geometry.dispose();
      this.tiles.delete(key);
    }
  }
}
