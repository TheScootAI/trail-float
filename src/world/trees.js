// Tree prototypes. Each species variant is grown once with ez-tree (procedural
// branching + photo bark / leaf cards), converted to metres, and given our own
// materials: wind sway, backlit leaf translucency, soft "crown" normals and baked
// interior occlusion. The forest then instances these thousands of times.

import * as THREE from 'three';
import { Tree, TreePreset } from 'ez-tree';
import { downloads, fileName } from '../downloads.js';
import { shared, glcs } from './env.js';
import { TIME, ART } from '../timeofday.js';
import { smoothstep } from '../util.js';
import { PAPER_STYLE } from '../timeofday.js';
import { LOOK2 } from '../styles.js';
import { lowPolyTree, TREE_METRICS } from './lowpoly.js';
import { kit } from '../gpu/kit.js';
import { memwins } from '../memwins.js';

// Fewer, larger leaf cards and thinner twigs: shrubs are everywhere, so they must be cheap.
const bushTweak = (o) => {
  o.leaves.count = Math.ceil(o.leaves.count * 0.55);
  o.leaves.size *= 1.3;
  o.branch.segments[1] = 3;
  o.branch.segments[2] = 3;
  o.branch.sections[2] = 4;
  o.branch.sections[3] = 3;
};

// The brush of a brush run (world/brushplan.js, planted by forest.js): Bush 1's green ash leaves on
// fewer, coarser twigs and fewer, bigger cards. Thousands stand shoulder to shoulder along a run, so a
// wall of them must cost about what a third as many ordinary bushes do.
const brushTweak = (o) => {
  o.leaves.count = Math.ceil(o.leaves.count * 0.3);
  o.leaves.size *= 1.85;
  o.branch.children[0] = 5;
  for (const l of [0, 1, 2, 3]) o.branch.segments[l] = 3;
  o.branch.sections[0] = 3;
  o.branch.sections[1] = 3;
  o.branch.sections[2] = 3;
  o.branch.sections[3] = 2;
};

/**
 * kind: conifer | broadleaf | aspen | bush
 * height: target height in metres; keepLevels: branch levels kept in the mid LOD
 */
export const TREE_DEFS = [
  { name: 'pineA', preset: 'Pine Large', seed: 4411, height: 31, kind: 'conifer', keepLevels: 0, tweak: (o) => { o.branch.children[0] = 84; o.leaves.count = 16; o.leaves.size *= 1.12; } },
  { name: 'pineB', preset: 'Pine Large', seed: 9127, height: 25, kind: 'conifer', keepLevels: 0, tweak: (o) => { o.branch.children[0] = 72; o.leaves.count = 16; o.leaves.size *= 1.15; o.branch.start[1] = 0.36; } },
  { name: 'pineC', preset: 'Pine Medium', seed: 733, height: 18, kind: 'conifer', keepLevels: 0, tweak: (o) => { o.branch.children[0] = 64; o.leaves.count = 20; o.leaves.size *= 1.3; } },
  { name: 'pineD', preset: 'Pine Small', seed: 2861, height: 8, kind: 'conifer', keepLevels: 0, tweak: (o) => { o.branch.children[0] = Math.round(o.branch.children[0] * 0.55); o.branch.segments[1] = 4; o.branch.sections[1] = 5; o.leaves.count = Math.round(o.leaves.count * 0.7); o.leaves.size *= 1.3; } },
  { name: 'oakA', preset: 'Oak Large', seed: 5150, height: 21, kind: 'broadleaf', keepLevels: 1, tweak: (o) => { o.branch.segments[0] = 9; o.branch.sections[0] = 10; } },
  { name: 'oakB', preset: 'Oak Medium', seed: 808, height: 15, kind: 'broadleaf', keepLevels: 1, tweak: (o) => { o.branch.segments[0] = 8; o.branch.sections[0] = 10; } },
  { name: 'ashA', preset: 'Ash Large', seed: 3090, height: 23, kind: 'broadleaf', keepLevels: 1 },
  { name: 'ashB', preset: 'Ash Medium', seed: 1207, height: 14, kind: 'broadleaf', keepLevels: 1 },
  { name: 'aspenA', preset: 'Aspen Large', seed: 6021, height: 21, kind: 'aspen', keepLevels: 1 },
  { name: 'aspenB', preset: 'Aspen Medium', seed: 1418, height: 15, kind: 'aspen', keepLevels: 1 },
  { name: 'aspenC', preset: 'Aspen Small', seed: 77, height: 8, kind: 'aspen', keepLevels: 1 },
  { name: 'bushA', preset: 'Bush 1', seed: 311, height: 2.3, kind: 'bush', keepLevels: 0, tweak: bushTweak },
  { name: 'bushB', preset: 'Bush 2', seed: 2718, height: 1.7, kind: 'bush', keepLevels: 0, tweak: bushTweak },
  { name: 'bushC', preset: 'Bush 3', seed: 6283, height: 2.8, kind: 'bush', keepLevels: 0, tweak: bushTweak },
  { name: 'brush', preset: 'Bush 1', seed: 4127, height: 1.4, kind: 'bush', keepLevels: 0, tweak: brushTweak }, // (only in a brush run: forest.js _brushRun)
];

/**
 * LOOK2: the bushes' leaves. ez-tree's own tints (a mint green over a green photo, a sky blue over the pine's) came out neon in
 * full sun; these turn each species toward its own olive or grey-green (linear, over the photo's mean colour), and `glow` is how
 * much of the light THROUGH a leaf a bush gets (its leaves stand several deep). docs/features/clear-light.md "Second look pass".
 */
export const BUSH_LOOK = {
  bushA: [1.45, 0.98, 0.98], // the ash leaf: olive
  bushB: [0.4, 0.66, 1.2], // the aspen's gold leaf: gold turned to a yellow green
  bushC: [1.16, 0.95, 1.55], // the pine twig: grey green
  brush: [1.18, 0.92, 1.2], // the brush run's: olive
};
export const BUSH_GLOW = 0.5;
/**
 * LOOK2: the conifers. The spruce photo is a fresh yellow green (linear 0.11, 0.17, 0.03) and its needles came out as fat leafy lobes:
 * `tint` turns it to a dark blue green, `glow` is how much of the light through a leaf a needle lets by, `cut` the alpha a small
 * card is drawn solid from the half of (0.5: exactly what the needles cover; three's own cut and a gain that grew with distance
 * drew a third more, so a tree also changed shape as you came near), `spray` how wide and long a twig's card is to the photo's
 * square one (`sapling`: a small tree's, which has few; the same cards; the trees' size, colliders and shadows are the grown tree's as before).
 */
export const CONIFER = { tint: [0.68, 0.74, 1.6], glow: 0.45, cut: 0.46, spray: [0.7, 1.12], sapling: [0.95, 1.12] };
/** ez-tree's leaf photos are this many texels wide and high (cutLeaf). */
export const LEAF_TEXELS = 1024;
/** LOOK2, the far trees' billboards: their atlas holds true coverage, IMP_FULL of it is drawn solid; below IMP_CUT [a target without samples, with] nothing is. */
export const IMP_FULL = 0.8;
export const IMP_CUT = [0.5, 0.1];
/** LOOK2: samples of the target being drawn into (forest.js keeps it; adapt.js may shed them mid-ride). */
export const samples = { value: 0 };
/**
 * LOOK2, WebGL: how much of a pixel this level of detail draws, as coverage. `gone` 0..1 how far it is through its own way out,
 * `come` through the way out of the level before it. With samples the next level comes in over the first half of the band
 * and only then this one goes, each a share of the samples, so nothing is ever see-through; without, the dither of every pixel
 * (LOD_FADE_GLSL). Between two shares the step runs up or down the tree (`owWipe`: a slow wave through the world, a few metres long):
 * pixel by pixel, it was grain that crawled over every plain trunk in a fade, worst in a burn. TSL: gpu/foliage.js owCover.
 */
export const COVER_GLSL = /* glsl */ `
uniform float uSamples;
float owCover(float gone, float come) {
  if (uSamples < 1.5) {
    float h = owHash(gl_FragCoord.xy);
    return h <= (1.0 - gone) * 1.02 && h >= 1.0 - come ? 1.0 : 0.0;
  }
  float f = min(1.0, 2.0 - 2.0 * gone) * min(1.0, 2.0 * come);
  float owWipe = abs(fract(dot(vWPos, vec3(0.031, 0.083, 0.023))) * 2.0 - 1.0);
  return clamp(f + (owWipe - 0.5) * f * (1.0 - f), 0.0, 1.0);
}
`;
/** A LEAF_LIGHT_GLSL text whose light through the leaf is scaled by the GLSL expression `k`. */
export const leafGlow = (glsl, k) => glsl.replace('return vec3(front) + ', `return vec3(front) + ${k} * `);
/** LOOK2: a plant's own colour (0..1 `hue`: grey green .. olive) over its species', wider in bushes. The impostor's vertex shader has the same line (forest.js, gpu/impostors.js). */
export const plantHue = (hue, bush) => [1.05 + (hue - 0.5) * (bush ? 0.4 : 0.3), 1 + (0.5 - hue) * (bush ? 0.4 : 0.3)];

// --- GLSL shared by the tree meshes, their impostors (forest.js) and the ground cover.
// Keeping one copy is what makes the impostor cross-fade seamless.

/** Whole-tree wind sway. Needs `uniform float uTime; uniform vec4 uWind;` in scope. */
export const SWAY_GLSL = /* glsl */ `
vec3 owSway(vec3 p, vec3 origin, float treeH) {
  float ph = dot(origin.xz, vec2(0.37, 0.23));
  float hN = clamp(p.y / treeH, 0.0, 1.0);
  float t = uTime * uWind.w;
  float s = sin(t * 0.83 + ph) * 0.6 + sin(t * 1.97 + ph * 1.7) * 0.3 + sin(t * 3.1 + ph * 0.6) * 0.1;
  float amp = uWind.z * hN * hN * treeH * 0.011;
  p.xz += uWind.xy * (s * amp + amp * 0.6);
  return p;
}
`;

/**
 * The rider pushing through leaves, boughs, fronds and grass: anything within reach is
 * shoved aside and along the direction of travel, and eases back once the rider (and the
 * wake trailing behind) has moved on. One copy, used by the trees and the ground cover.
 * `flex` is how loose the vertex is, 0 (a trunk) .. 1 (a leaf).
 */
export const PUSH_GLSL = /* glsl */ `
uniform vec4 uRider;
uniform vec4 uWake;
uniform vec3 uRiderDir;
vec3 owPushFrom(vec3 p, vec4 who, float reach) {
  if (who.w <= 0.0) return vec3(0.0);
  // the rider is a post 1.8 m tall standing on the board
  vec3 d = vec3(p.x - who.x, p.y - clamp(p.y, who.y, who.y + 1.8), p.z - who.z);
  float k = (1.0 - smoothstep(0.3, reach, length(d))) * who.w;
  if (k <= 0.0) return vec3(0.0);
  vec2 away = normalize(d.xz + uRiderDir.xz * 0.7 + vec2(1e-4));
  return vec3(away.x * 0.6, -0.16, away.y * 0.6) * k;
}
/** World-space offset for a vertex at world position p. */
vec3 owPush(vec3 p, float flex) {
  return (owPushFrom(p, uRider, 1.6) + owPushFrom(p, uWake, 1.3) * 0.65) * flex;
}
#ifdef USE_INSTANCING
/** The same for a vertex of an instance, given and returned in the instance's own space. */
vec3 owPushLocal(vec3 local, float flex) {
  mat3 m = mat3(instanceMatrix);
  return (owPush((instanceMatrix * vec4(local, 1.0)).xyz, flex) * m) / dot(m[0], m[0]);
}
#endif
`;

/** Foliage response to the sun: wrap lighting plus transmitted light so backlit crowns glow. */
export const LEAF_LIGHT_GLSL = /* glsl */ `
vec3 owLeafLight(float nl, float vl) { // nl = N.L, vl = (-V).L
  float front = clamp(nl * 0.75 + 0.25, 0.0, 1.0);
  float back = clamp(-nl * 0.7 + 0.15, 0.0, 1.0);
  return vec3(front) + ${glcs(TIME.leaf[2])} * (back * ${TIME.leaf[0]} + pow(clamp(vl, 0.0, 1.0), 3.0) * ${TIME.leaf[1]});
}
`;

/**
 * Level-of-detail visibility of a whole object standing at `origin`: 1 inside fade.x
 * metres of the camera (horizontal distance, the same metric the CPU uses to pick the
 * LOD), 0 beyond fade.y. Meshes keep pixels where owHash <= fade; impostors keep the
 * complementary set, so across the band every pixel shows exactly one of them.
 */
export const LOD_FADE_GLSL = /* glsl */ `
float owLodFade(vec3 origin, vec2 fade) {
  return 1.0 - smoothstep(fade.x, fade.y, distance(origin.xz, cameraPosition.xz));
}
`;

/** Leaf photos are stored premultiplied; undo it so cut-out edges keep their colour. */
// (the cartoon look's leaf maps are drawn here with their colour bled under the cut-out: nothing to undo)
export const UNPREMULTIPLY_GLSL = ART ? '' : `diffuseColor.rgb /= max( diffuseColor.a, 0.04 );`;

// --- The cartoon look's foliage (timeofday.js ART.foliage): each leaf card is a rounded clump instead of a
// photo of a twig. A broadleaf's is a puff of round lobes, lit from the top left and shaded teal underneath;
// a conifer's a bough of stacked scalloped tiers. Drawn once per leaf type on a canvas: the colour is laid
// over the WHOLE tile (so no dark fringe shows at a mip-mapped edge) and the cut-out is a separate mask.
const _leafMaps = new Map();
function cartoonLeafMap(type) {
  if (_leafMaps.has(type)) return _leafMaps.get(type);
  const S = 256;
  const [light, mid, dark, rim] = ART.foliage.leaf[type] || ART.foliage.leaf.oak; // (rim: a lobe's own edge, between mid and dark)
  const mk = () => {
    const c = document.createElement('canvas');
    c.width = c.height = S;
    return c;
  };
  const colC = mk();
  const mskC = mk();
  const g = colC.getContext('2d');
  const m = mskC.getContext('2d');
  g.fillStyle = mid;
  g.fillRect(0, 0, S, S);
  m.fillStyle = '#000';
  m.fillRect(0, 0, S, S);
  m.fillStyle = '#fff';
  let h = type.length * 7919 + type.charCodeAt(0) * 104729;
  const rnd = () => {
    h = (Math.imul(h, 1664525) + 1013904223) | 0;
    return (h >>> 8) / 16777216;
  };
  // one lobe: a disc in the mask; in the colour a wider disc shaded from a highlight up and to the left
  // down to the shade colour at its lower rim (wider, so the lobe's colour reaches under its neighbours' edges)
  const lobe = (x, y, r) => {
    m.beginPath();
    m.arc(x, y, r, 0, 7);
    m.fill();
    const gr = g.createRadialGradient(x - r * 0.3, y - r * 0.42, r * 0.08, x, y, r * 1.12);
    gr.addColorStop(0, light);
    gr.addColorStop(0.7, mid);
    gr.addColorStop(1, rim);
    g.fillStyle = gr;
    g.beginPath();
    g.arc(x, y, r * 1.12, 0, 7);
    g.fill();
  };
  if (type === 'pine') {
    // a bough: tiers of scallops, the widest at the stem end (the bottom of the card), each over the one below
    const TIERS = 4;
    for (let k = 0; k < TIERS; k++) {
      const f = k / (TIERS - 1);
      const y = 214 - f * 168;
      const half = 96 * Math.pow(1 - f, 0.8) + 16;
      const n = Math.max(1, Math.round(half / 28));
      for (let i = 0; i < n; i++) {
        const u = n === 1 ? 0 : (i / (n - 1)) * 2 - 1;
        lobe(128 + u * (half - 24) + (rnd() - 0.5) * 6, y + Math.abs(u) * 14 + (rnd() - 0.5) * 6, 27 + (1 - f) * 9 + rnd() * 5);
      }
    }
  } else {
    // a puff: the lower lobes first, so the upper ones (the lit side) lie over them
    const lobes = [];
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * 6.283 + rnd() * 0.5;
      const d = 0.55 + rnd() * 0.45;
      lobes.push([128 + Math.cos(a) * d * 62, 124 + Math.sin(a) * d * 64, 38 + rnd() * 16]);
    }
    lobes.push([128, 118, 62]);
    lobes.sort((p, q) => q[1] - p[1]);
    for (const [x, y, r] of lobes) lobe(x, y, r);
  }
  // the whole clump is shaded toward its underside
  const under = g.createLinearGradient(0, 70, 0, 236);
  under.addColorStop(0, dark + '00');
  under.addColorStop(1, dark + 'b0');
  g.fillStyle = under;
  g.fillRect(0, 0, S, S);
  const col = g.getImageData(0, 0, S, S).data;
  const msk = m.getImageData(0, 0, S, S).data;
  const data = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const s = (y * S + x) * 4;
      const d = ((S - 1 - y) * S + x) * 4; // (a data texture's first row is the bottom of the card)
      data[d] = col[s];
      data[d + 1] = col[s + 1];
      data[d + 2] = col[s + 2];
      data[d + 3] = msk[s];
    }
  }
  const tex = new THREE.DataTexture(data, S, S, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  _leafMaps.set(type, tex);
  return tex;
}

const LEAF_LIGHTING = (LEAF_LIGHT_GLSL + THREE.ShaderChunk.lights_lambert_pars_fragment).replace(
  /float dotNL = saturate[^;]*;\s*vec3 irradiance = dotNL \* directLight\.color;\s*reflectedLight\.directDiffuse \+= irradiance \* BRDF_Lambert\( material\.diffuseColor \);/,
  /* glsl */ `
  vec3 owLeaf = owLeafLight( dot( geometryNormal, directLight.direction ), dot( -geometryViewDir, directLight.direction ) );
  reflectedLight.directDiffuse += owLeaf * directLight.color * BRDF_Lambert( material.diffuseColor );
`,
);
if (!LEAF_LIGHTING.includes('owLeaf =')) console.warn('leaf lighting patch did not apply (three.js chunk changed?)');

/** Give a Lambert foliage material the leaf lighting above, with normals that don't flip on back faces. */
export function patchLeafLighting(shader) {
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <lights_lambert_pars_fragment>', LEAF_LIGHTING)
    .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>\n#ifdef DOUBLE_SIDED\n normal *= faceDirection;\n#endif${TIME.rim > 0 ? '\n owRim = 0.0; // (a low sun: foliage has its own light from behind, no back-light edge; env.js)' : ''}`);
}

const TREE_VERT_PARS = /* glsl */ `
uniform float uTime;
uniform vec4 uWind;
uniform float uTreeH;
uniform float uFlutter;
uniform float uBarkFlex; // how far this plant's woody parts give way to the rider (bushes: a lot)
uniform vec2 uFade; // x: start, y: end of the fade-out into the next level of detail (m)
uniform vec2 uFadeIn; // x: start, y: end of the fade-out of the level before this one: this one keeps the complementary pixels
uniform vec2 uShadowCap; // shadow pass: casters shrink to nothing between these distances from the eye (m)
uniform vec3 uEye; // the main camera (in the shadow pass cameraPosition is the light's)
varying float vOwFade;
varying float vOwFadeIn;
varying float vOwBaseY;
${SWAY_GLSL}
${PUSH_GLSL}
${LOD_FADE_GLSL}
`;
const TREE_FRAG_PARS = /* glsl */ `
varying float vOwFade;
varying float vOwFadeIn;
varying float vOwBaseY;
`;
// owOrigin: this tree's base in the space `transformed` lives in; owOriginW: in world space
const ORIGIN_GLSL = /* glsl */ `
#ifdef USE_INSTANCING
  vec3 owOrigin = instanceMatrix[3].xyz;
  vec3 owOriginW = (modelMatrix * vec4(owOrigin, 1.0)).xyz;
#else
  vec3 owOrigin = modelMatrix[3].xyz;
  vec3 owOriginW = owOrigin;
#endif
`;
const BARK_VERT = /* glsl */ `
#include <begin_vertex>
${ORIGIN_GLSL}
${ART && ART.bark.flare ? `// the cartoon look: a trunk flares out to its roots (drawn only: the collider is the grown trunk's)
if (uBarkFlex < 0.5) transformed.xz *= 1.0 + ${ART.bark.flare.toFixed(2)} * exp(-position.y / (uTreeH * 0.035 + 0.25));
` : ''}transformed = owSway(transformed, owOrigin, uTreeH);
#ifdef USE_INSTANCING
// thin stems bend with their leaves; the higher up a stem, the more it gives
if (uBarkFlex > 0.0) transformed += owPushLocal(transformed, uBarkFlex * clamp(position.y / uTreeH * 1.6, 0.0, 1.0));
#endif
`;
const LEAF_VERT = /* glsl */ `
#include <begin_vertex>
${ORIGIN_GLSL}
{
  float t = uTime * uWind.w;
  float fl = dot(position, vec3(1.7, 2.3, 1.1)) + owOrigin.x;
  // leaf-card flutter
  vec3 flutter = vec3(sin(t * 3.7 + fl), sin(t * 2.9 + fl * 1.3), cos(t * 3.3 + fl * 0.7));
  transformed += flutter * (uWind.z * 0.05 * uFlutter);
  transformed = owSway(transformed, owOrigin, uTreeH);
#ifdef USE_INSTANCING
  transformed += owPushLocal(transformed, 1.0);
#endif
}
`;

/** Wind for any tree material; `lit` materials also get the LOD fade + base-height varyings. */
export function patchTree(shader, uniforms, leaf, lit) {
  Object.assign(shader.uniforms, uniforms);
  shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>\n${TREE_VERT_PARS}`).replace('#include <begin_vertex>', leaf ? LEAF_VERT : BARK_VERT);
  if (!lit) {
    // A caster near the edge of the caster set thins to a line about its trunk, so its shadow
    // narrows away instead of vanishing when the tree leaves the set. (Sinking it into the
    // ground instead makes a 150 m low-sun shadow draw back several metres for every metre
    // ridden; thinning moves its edges by centimetres. How much moves at all is set by the
    // cap: keep quality.shadowCap at 120 m or more, see docs/features/pop-in.md.)
    // (At a low sun a crown is also narrower to the light, TIME.crownShadow: whole crowns shade the
    // entire forest floor at 10 degrees; narrowed, their shadows are long stripes with sun between.)
    const crown = leaf && TIME.crownShadow !== 1 ? `\ntransformed.xz *= ${TIME.crownShadow.toFixed(2)};` : '';
    shader.vertexShader = shader.vertexShader.replace('#include <project_vertex>', `transformed.xz *= 1.0 - smoothstep(uShadowCap.x, uShadowCap.y, distance(owOriginW.xz, uEye.xz));${crown}\n#include <project_vertex>`);
    return;
  }
  shader.vertexShader = shader.vertexShader.replace('#include <fog_vertex>', `#include <fog_vertex>\nvOwFade = owLodFade(owOriginW, uFade);\nvOwFadeIn = owLodFade(owOriginW, uFadeIn);\nvOwBaseY = owOriginW.y;`);
  shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\n${TREE_FRAG_PARS}`);
  if (LOOK2) {
    shader.fragmentShader = shader.fragmentShader.replace('#include <fog_pars_fragment>', `#include <fog_pars_fragment>\n${COVER_GLSL}`); // (after env.js's owHash)
    shader.uniforms.uSamples = samples;
  }
}

// The cartoon look's clumps are solid where a photo of a twig was mostly air: a bough between the camera and the
// rider hid the rider. Leaves dither away close to the camera (a fade by distance in the shader: nothing pops).
const NEAR = ART ? ` * step( owH, smoothstep( ${ART.foliage.near[0].toFixed(1)}, ${ART.foliage.near[1].toFixed(1)}, distance( vWPos, cameraPosition ) ) * 1.02 )` : '';

/**
 * LOOK2: the leaf's cut-out. The fade between levels comes after the alpha test: inside the alpha its dither was also in the
 * fwidth three sharpens the edge with (alpha to coverage), so all through a fade every pixel beside a dropped one was half see-through:
 * the bushes' screen door. Nor is the edge three's: a small card's alpha is how much of the pixel it covers, and goes to the samples
 * as it is; only a photo drawn larger than it is has its edge sharpened, to one pixel (`owPx`: pixels a texel).
 */
function cutLeaf(shader) {
  shader.fragmentShader = leafGlow(shader.fragmentShader, 'uLeafGlow')
    .replace('#include <common>', `#include <common>\nuniform float uLeafGlow;\nuniform vec2 uLeafCut;`)
    .replace('#include <map_fragment>', `#include <map_fragment>
  ${UNPREMULTIPLY_GLSL}
  diffuseColor.a *= 1.0 + distance( vWPos, cameraPosition ) * uLeafCut.x; // (keep coverage as cards shrink with distance)
  { vec2 owU = dFdx( vMapUv ), owV = dFdy( vMapUv );
    float owPx = 1.0 / ( ${LEAF_TEXELS.toFixed(1)} * sqrt( max( min( dot( owU, owU ), dot( owV, owV ) ), 1e-12 ) ) );
    float owCut = mix( uLeafCut.y, alphaTest, smoothstep( 0.25, 1.0, owPx ) );
    if ( uSamples < 1.5 ) diffuseColor.a = step( owCut, diffuseColor.a );
    else diffuseColor.a = clamp( ( diffuseColor.a * 0.5 / owCut - 0.5 ) * max( 1.0, owPx ) + 0.5, 0.0, 1.0 ); }`)
    .replace('#include <alphatest_fragment>', `diffuseColor.a *= owCover( 1.0 - vOwFade, 1.0 - vOwFadeIn );
  if ( diffuseColor.a <= 0.0 ) discard;`);
}

function makeLeafMaterial(map, alphaTest, uniforms) {
  const ported = kit.on && kit.leafMaterial(map, alphaTest, uniforms);
  if (ported) return ported;
  const mat = new THREE.MeshLambertMaterial({
    map,
    alphaTest: Math.min(alphaTest, 0.4),
    side: THREE.DoubleSide,
    vertexColors: true,
  });
  mat.onBeforeCompile = (shader) => {
    patchTree(shader, uniforms, true, true);
    patchLeafLighting(shader);
    if (LOOK2) return cutLeaf(shader);
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <map_fragment>',
      /* glsl */ `
  #include <map_fragment>
  ${UNPREMULTIPLY_GLSL}
  // keep coverage as cards shrink with distance, then dither out into the impostor
  diffuseColor.a *= 1.0 + distance( vWPos, cameraPosition ) * 0.018;
  { float owH = owHash( gl_FragCoord.xy ); diffuseColor.a *= step( owH, vOwFade * 1.02 ) * step( vOwFadeIn, owH )${NEAR}; }
`,
    );
  };
  mat.defines = { OW_FOLIAGE_SHADOW: '' }; // one shadow-map tap, not five (env.js)
  mat.customProgramCacheKey = () => 'ow-leaf';
  return mat;
}

function makeBarkMaterial(src, uniforms, kind) {
  const ported = kit.on && kit.barkMaterial(src, uniforms);
  if (ported) return ported;
  const mat = new THREE.MeshStandardMaterial({
    map: src.map,
    normalMap: src.normalMap,
    roughnessMap: src.roughnessMap,
    roughness: 1,
    metalness: 0,
    color: new THREE.Color(0.82, 0.8, 0.78),
  });
  const B = ART && ART.bark;
  const barkColor = B && (kind === 'aspen' ? B.aspen : B.color); // (an aspen keeps its pale trunk)
  mat.normalScale.set(B ? B.normal : 1.4, B ? B.normal : 1.4);
  // A burnt forest (world/burnplan.js): forest.js puts a mesh's charred trees after its living
  // ones in the instance buffer and sets uBurnFrom to the first of them (their leaves are not drawn).
  mat.userData.burnFrom = { value: 1e9 };
  mat.onBeforeCompile = (shader) => {
    patchTree(shader, uniforms, false, true);
    shader.uniforms.uBurnFrom = mat.userData.burnFrom;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uBurnFrom;\nvarying float vOwBurnt;')
      .replace('#include <fog_vertex>', '#include <fog_vertex>\n#ifdef USE_INSTANCING\nvOwBurnt = step( uBurnFrom, float( gl_InstanceID ) );\n#else\nvOwBurnt = 0.0;\n#endif');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vOwBurnt;').replace(
      '#include <map_fragment>',
      /* glsl */ `
  #include <map_fragment>${B ? `
  // the cartoon look: red-brown bark, the photo only a soft grain in it
  diffuseColor.rgb = mix( diffuseColor.rgb, ${glcs(barkColor)} * ( 0.55 + 1.5 * dot( diffuseColor.rgb, vec3( 0.333 ) ) ), ${B.flat.toFixed(2)} );` : ''}
  ${LOOK2 ? 'diffuseColor.a = owCover( 1.0 - vOwFade, 1.0 - vOwFadeIn ); if ( diffuseColor.a <= 0.0 ) discard;' : '{ float owH = owHash( gl_FragCoord.xy ); if ( owH > vOwFade * 1.02 || owH < vOwFadeIn ) discard; }'}
  // moss + damp darkening toward the root flare
  {
    float owBase = 1.0 - smoothstep( 0.0, 2.2, vWPos.y - vOwBaseY );
    diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * vec3( 0.55, 0.78, 0.36 ) + vec3( 0.0, 0.012, 0.0 ), owBase * 0.55 );
  }
  // charred: flat charcoal (only a ghost of the bark photo), a little greyer and browner up high where the fire was cooler
  if ( vOwBurnt > 0.5 ) {
    float owUp = smoothstep( 3.0, 14.0, vWPos.y - vOwBaseY );
    diffuseColor.rgb = mix( vec3( 0.032, 0.029, 0.027 ), vec3( 0.07, 0.06, 0.05 ), owUp * 0.7 ) * ( 0.8 + 0.6 * dot( diffuseColor.rgb, vec3( 0.333 ) ) );
  }
`,
    );
  };
  mat.customProgramCacheKey = () => 'ow-bark' + (B && kind === 'aspen' ? '-aspen' : '');
  return mat;
}

/** Shadow-pass material: same wind as the visible mesh; leaves keep their cut-out. */
function makeDepthMaterial(uniforms, leafMap, alphaTest = 0, paperLeaf = false) {
  const leaf = !!leafMap || paperLeaf;
  const mat = new THREE.MeshDepthMaterial({ map: leafMap || null, alphaTest: leaf ? Math.min(alphaTest, 0.4) : 0, side: THREE.DoubleSide });
  mat.onBeforeCompile = (shader) => patchTree(shader, uniforms, leaf, false);
  mat.customProgramCacheKey = () => (leaf ? 'ow-leaf-depth' : 'ow-bark-depth');
  return mat;
}

/**
 * The low-poly style's tree material (paper.js, lowpoly.js): flat colour per facet, lit per facet, no photos.
 * The same wind, push, level-of-detail dither and shadow-caster thinning as the classic ones (patchTree), and
 * a charred trunk (burnplan.js) by the same uBurnFrom rule.
 */
function makePaperMaterial(uniforms, leaf, flat = true) {
  const ported = kit.on && kit.paperTreeMaterial(uniforms, leaf, flat);
  if (ported) return ported;
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: flat });
  if (!leaf) mat.userData.burnFrom = { value: 1e9 };
  mat.onBeforeCompile = (shader) => {
    patchTree(shader, uniforms, leaf, true);
    if (!leaf) {
      shader.uniforms.uBurnFrom = mat.userData.burnFrom;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uBurnFrom;\nvarying float vOwBurnt;')
        .replace('#include <fog_vertex>', '#include <fog_vertex>\n#ifdef USE_INSTANCING\nvOwBurnt = step( uBurnFrom, float( gl_InstanceID ) );\n#else\nvOwBurnt = 0.0;\n#endif');
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vOwBurnt;');
    }
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
  { float owH = owHash( gl_FragCoord.xy ); if ( owH > vOwFade * 1.02 || owH < vOwFadeIn ) discard; }${leaf ? '' : '\n  if ( vOwBurnt > 0.5 ) diffuseColor.rgb = vec3( 0.03, 0.027, 0.026 ) * ( 0.7 + 2.5 * dot( diffuseColor.rgb, vec3( 0.333 ) ) );'}
`,
    );
  };
  mat.customProgramCacheKey = () => (leaf ? 'ow-paper-leaf' : 'ow-paper-bark') + (flat ? '' : '-smooth'); // (smooth: a trip's giants in Cartoon and Pixar, mushrooms.js)
  return mat;
}

/**
 * One low-poly prototype: lowpoly.js's meshes on the classic tree's own numbers (treemetrics.js), so forest.js plants it exactly where the classic one stands.
 * Also a mushroom trip's (forest.js setAlt): `geo` a giant mushroom's (mushrooms.js giantGeometry), `flat` false for a smooth one.
 */
export function buildPaperPrototype(m, index, geo = lowPolyTree(m, index), flat = true) {
  const uniforms = {
    uTime: shared.uTime,
    uWind: shared.uWind,
    uTreeH: { value: geo.h || m.height },
    uFlutter: { value: 0 }, // (a facet's corners must move together)
    uBarkFlex: { value: m.kind === 'bush' ? 0.8 : m.height < 10 ? 0.35 : 0 },
    uRider: shared.uRider,
    uWake: shared.uWake,
    uRiderDir: shared.uRiderDir,
    uFade: { value: new THREE.Vector2(1e5, 1e5 + 1) },
    uFadeIn: { value: new THREE.Vector2(-2, -1) },
    uShadowCap: { value: new THREE.Vector2(1e5, 1e5 + 1) },
    uEye: shared.uEye,
  };
  const uniforms0 = { ...uniforms, uFade: { value: new THREE.Vector2(1e5, 1e5 + 1) }, uFadeIn: { value: new THREE.Vector2(-2, -1) } };
  return {
    name: m.name,
    kind: m.kind,
    height: geo.h || m.height,
    crownRadius: geo.cap || m.crownRadius,
    lowReach: Float32Array.from(m.lowReach),
    trunkRadius: m.trunkRadius,
    paper: true,
    flat,
    uniforms,
    uniforms0,
    bark: geo.bark,
    leaves: geo.leaves,
    shadowBark: geo.bark[1],
    shadowLeaves: geo.leaves[1],
    barkMat: makePaperMaterial(uniforms, false, flat),
    leafMat: makePaperMaterial(uniforms, true, flat),
    barkMat0: makePaperMaterial(uniforms0, false, flat),
    leafMat0: makePaperMaterial(uniforms0, true, flat),
    barkDepth: makeDepthMaterial(uniforms),
    leafDepth: makeDepthMaterial(uniforms, null, 0, true),
    leafTint: new THREE.Color(1, 1, 1),
  };
}

/** Make every leaf card `w` times as wide about its stem and `l` times as long from its foot (ez-tree's quads: tip, foot, foot, tip). */
function slimCards(pos, [w, l]) {
  const a = pos.array;
  for (let i = 0; i < a.length; i += 12) {
    for (let k = 0; k < 3; k++) {
      const foot = (a[i + 3 + k] + a[i + 6 + k]) / 2;
      const tip = foot + ((a[i + k] + a[i + 9 + k]) / 2 - foot) * l;
      const half = ((a[i + 6 + k] - a[i + 3 + k]) / 2) * w;
      a[i + k] = tip - half;
      a[i + 3 + k] = foot - half;
      a[i + 6 + k] = foot + half;
      a[i + 9 + k] = tip + half;
    }
  }
}

/** Grow one prototype and return geometry (in metres) + materials. */
function buildPrototype(def) {
  const tree = new Tree();
  const opts = structuredClone(TreePreset[def.preset]);
  if (def.tweak) def.tweak(opts);
  opts.seed = def.seed;
  tree.options.copy(opts);

  // record where each branch level ends in the index buffer (generation is breadth first)
  const levelEnd = [];
  const origGen = tree.generateBranch.bind(tree);
  tree.generateBranch = (branch) => {
    origGen(branch);
    levelEnd[branch.level] = tree.branches.indices.length;
  };
  tree.generate();

  const bGeo = tree.branchesMesh.geometry;
  const lGeo = tree.leavesMesh.geometry;
  bGeo.computeBoundingBox();
  lGeo.computeBoundingBox();
  const rawH = Math.max(bGeo.boundingBox.max.y, lGeo.boundingBox.max.y);
  const s = def.height / rawH;
  bGeo.scale(s, s, s);
  lGeo.scale(s, s, s);

  // --- crown profile for occlusion + soft normals
  const lp = lGeo.attributes.position;
  const BINS = 16;
  const rmax = new Float32Array(BINS).fill(0.01);
  let yMin = Infinity;
  let yMax = -Infinity;
  for (let i = 0; i < lp.count; i++) {
    const y = lp.getY(i);
    if (y < yMin) yMin = y;
    if (y > yMax) yMax = y;
  }
  const binOf = (y) => Math.min(BINS - 1, Math.max(0, Math.floor(((y - yMin) / (yMax - yMin + 1e-5)) * BINS)));
  let crownR = 0;
  for (let i = 0; i < lp.count; i++) {
    const r = Math.hypot(lp.getX(i), lp.getZ(i));
    const b = binOf(lp.getY(i));
    if (r > rmax[b]) rmax[b] = r;
    if (r > crownR) crownR = r;
  }
  // lowReach[k]: how far out the leaves below k / 2 m reach (forest.js: branches over the trail)
  const lowReach = new Float32Array(Math.ceil(def.height * 2) + 2);
  for (let i = 0; i < lp.count; i++) {
    const k = Math.max(0, Math.ceil(lp.getY(i) * 2));
    if (k < lowReach.length) lowReach[k] = Math.max(lowReach[k], Math.hypot(lp.getX(i), lp.getZ(i)));
  }
  for (let k = 1; k < lowReach.length; k++) lowReach[k] = Math.max(lowReach[k], lowReach[k - 1]);
  const cy = def.kind === 'conifer' ? yMin + (yMax - yMin) * 0.3 : (yMin + yMax) * 0.5;
  const normals = lGeo.attributes.normal;
  const colors = new Float32Array(lp.count * 3);
  const v = new THREE.Vector3();
  const n = new THREE.Vector3();
  for (let i = 0; i < lp.count; i++) {
    const x = lp.getX(i);
    const y = lp.getY(i);
    const z = lp.getZ(i);
    const r = Math.hypot(x, z);
    const rel = r / rmax[binOf(y)];
    const hN = (y - yMin) / (yMax - yMin + 1e-5);
    let ao = 0.34 + 0.66 * smoothstep(0.1, 0.95, rel);
    ao *= 0.72 + 0.28 * hN;
    colors[i * 3] = colors[i * 3 + 1] = colors[i * 3 + 2] = ao;
    v.set(x, (y - cy) * (def.kind === 'conifer' ? 0.35 : 0.9), z).normalize();
    if (def.kind === 'conifer') v.y += 0.45;
    n.set(normals.getX(i), normals.getY(i), normals.getZ(i));
    if (n.y < 0) n.negate();
    v.multiplyScalar(0.72).addScaledVector(n, 0.28).normalize();
    normals.setXYZ(i, v.x, v.y, v.z);
  }
  lGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  lGeo.computeBoundingSphere();
  bGeo.computeBoundingSphere();

  // --- mid LOD: trunk (+ main limbs) only
  const bLow = new THREE.BufferGeometry();
  bLow.setAttribute('position', bGeo.attributes.position);
  bLow.setAttribute('normal', bGeo.attributes.normal);
  bLow.setAttribute('uv', bGeo.attributes.uv);
  const cut = levelEnd[Math.min(def.keepLevels, levelEnd.length - 1)];
  bLow.setIndex(new THREE.BufferAttribute(bGeo.index.array.slice(0, cut), 1));
  bLow.boundingSphere = bGeo.boundingSphere;

  // --- thinned foliage: every `step`-th leaf card, enlarged by `grow` to keep the crown's density
  const perLeafVerts = opts.leaves.billboard === 'double' ? 8 : 4;
  const perLeafIdx = opts.leaves.billboard === 'double' ? 12 : 6;
  const leafCount = Math.floor(lp.count / perLeafVerts);
  const thinFoliage = (step, grow) => {
    const keep = Math.ceil(leafCount / step);
    const P = new Float32Array(keep * perLeafVerts * 3);
    const Nn = new Float32Array(keep * perLeafVerts * 3);
    const U = new Float32Array(keep * perLeafVerts * 2);
    const C = new Float32Array(keep * perLeafVerts * 3);
    const I = new Uint16Array(keep * perLeafIdx);
    const srcI = lGeo.index.array;
    const uvA = lGeo.attributes.uv;
    for (let k = 0; k < keep; k++) {
      const src = k * step * perLeafVerts;
      const dst = k * perLeafVerts;
      let cxs = 0, cys = 0, czs = 0;
      for (let j = 0; j < perLeafVerts; j++) { cxs += lp.getX(src + j); cys += lp.getY(src + j); czs += lp.getZ(src + j); }
      cxs /= perLeafVerts; cys /= perLeafVerts; czs /= perLeafVerts;
      for (let j = 0; j < perLeafVerts; j++) {
        const a = src + j, b = dst + j;
        P[b * 3] = cxs + (lp.getX(a) - cxs) * grow;
        P[b * 3 + 1] = cys + (lp.getY(a) - cys) * grow;
        P[b * 3 + 2] = czs + (lp.getZ(a) - czs) * grow;
        Nn[b * 3] = normals.getX(a); Nn[b * 3 + 1] = normals.getY(a); Nn[b * 3 + 2] = normals.getZ(a);
        U[b * 2] = uvA.getX(a); U[b * 2 + 1] = uvA.getY(a);
        C[b * 3] = colors[a * 3]; C[b * 3 + 1] = colors[a * 3 + 1]; C[b * 3 + 2] = colors[a * 3 + 2];
      }
      for (let j = 0; j < perLeafIdx; j++) I[k * perLeafIdx + j] = srcI[k * step * perLeafIdx + j] - src + dst;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(P, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(Nn, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(U, 2));
    g.setAttribute('color', new THREE.BufferAttribute(C, 3));
    g.setIndex(new THREE.BufferAttribute(I, 1));
    g.boundingSphere = lGeo.boundingSphere;
    return g;
  };
  // (the cartoon look: fewer, fuller clumps at every level, ART.foliage.thin; the crown's size, crownRadius and lowReach above are the grown tree's either way)
  const F = ART && ART.foliage;
  // What the sun sees: a sixth of the cards at 2.35 times the size (5.5 times the area, so
  // about the same cover). A shadow map cannot resolve individual leaves, so every tree casts
  // with this (and the mid-LOD trunk). It was a quarter at 1.9 until casters were picked by
  // where their shadow falls (CLAUDE.md "Pop-in"): at a low sun that is many more trees.
  const lShadow = F ? thinFoliage(F.thin[2][0], F.thin[2][1]) : thinFoliage(6, 2.35);
  if (LOOK2 && def.kind === 'conifer') slimCards(lp, def.height < 10 ? CONIFER.sapling : CONIFER.spray);
  const lLow = F ? thinFoliage(F.thin[1][0], F.thin[1][1]) : thinFoliage(2, 1.38); // mid LOD
  const lFull = F ? thinFoliage(F.thin[0][0], F.thin[0][1]) : lGeo;

  const srcBark = tree.branchesMesh.material;
  const srcLeaf = tree.leavesMesh.material;
  const uniforms = {
    uTime: shared.uTime,
    uWind: shared.uWind,
    uTreeH: { value: def.height },
    uFlutter: { value: def.kind === 'conifer' ? 0.5 : 1.0 },
    uBarkFlex: { value: def.kind === 'bush' ? 0.8 : def.height < 10 ? 0.35 : 0 },
    uRider: shared.uRider,
    uWake: shared.uWake,
    uRiderDir: shared.uRiderDir,
    uFade: { value: new THREE.Vector2(1e5, 1e5 + 1) },
    uFadeIn: { value: new THREE.Vector2(-2, -1) }, // nothing before it: keep every pixel
    uShadowCap: { value: new THREE.Vector2(1e5, 1e5 + 1) },
    uEye: shared.uEye,
    // (uLeafCut: how much a leaf's cover grows a metre, and the alpha it is cut at when drawn smaller than its photo)
    ...(LOOK2 ? { uLeafGlow: { value: def.kind === 'bush' ? BUSH_GLOW : def.kind === 'conifer' ? CONIFER.glow : 1 }, uLeafCut: { value: def.kind === 'conifer' ? new THREE.Vector2(0, CONIFER.cut) : new THREE.Vector2(0.018, Math.min(srcLeaf.alphaTest, 0.4)) } } : {}),
  };
  // The full mesh (LOD0) fades out into the mid LOD across uFade of its own; the mid LOD (LOD1)
  // keeps the complementary pixels there (uFadeIn) and fades into the impostor across uFade.
  const uniforms0 = { ...uniforms, uFade: { value: new THREE.Vector2(1e5, 1e5 + 1) }, uFadeIn: { value: new THREE.Vector2(-2, -1) } };
  // ez-tree shares bark textures between trees and stores the per-preset tiling in
  // texture.repeat; bake that tiling into this prototype's UVs instead.
  const barkTex = { map: srcBark.map, normalMap: srcBark.normalMap, roughnessMap: srcBark.roughnessMap };
  if (srcBark.map) {
    const rx = srcBark.map.repeat.x;
    const ry = srcBark.map.repeat.y;
    const uvA = bGeo.attributes.uv;
    for (let i = 0; i < uvA.count; i++) uvA.setXY(i, uvA.getX(i) * rx, uvA.getY(i) * ry);
    for (const t of Object.values(barkTex)) {
      if (!t) continue;
      t.repeat.set(1, 1);
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = 4; // bark is seen at grazing angles up the trunk
    }
  }
  // (a bush with aspen leaves wears the ash's green clump: gold is for the aspens themselves)
  const leafMap = F ? cartoonLeafMap(def.kind === 'bush' && opts.leaves.type === 'aspen' ? 'ash' : opts.leaves.type) : srcLeaf.map;
  leafMap.anisotropy = 2;

  const trunkRadius = (opts.branch.radius[0] || 1) * s * (def.kind === 'bush' ? 0.3 : 0.92);
  return {
    name: def.name,
    regrow: def, // (grown, so it can be grown again bit for bit: regrowTreeArrays)
    kind: def.kind,
    height: def.height,
    crownRadius: crownR,
    lowReach,
    trunkRadius,
    uniforms,
    uniforms0,
    bark: [bGeo, bLow],
    leaves: [lFull, lLow],
    shadowBark: bLow,
    shadowLeaves: lShadow,
    barkMat: makeBarkMaterial(barkTex, uniforms, def.kind), // LOD1 (and the shadow casters' colour pass, which draws nothing)
    leafMat: makeLeafMaterial(leafMap, srcLeaf.alphaTest, uniforms),
    barkMat0: makeBarkMaterial(barkTex, uniforms0, def.kind), // LOD0: same program, its own fade
    leafMat0: makeLeafMaterial(leafMap, srcLeaf.alphaTest, uniforms0),
    barkDepth: makeDepthMaterial(uniforms),
    leafDepth: makeDepthMaterial(uniforms, leafMap, srcLeaf.alphaTest),
    leafTint: LOOK2 && (BUSH_LOOK[def.name] || def.kind === 'conifer') ? new THREE.Color().setRGB(...(BUSH_LOOK[def.name] || CONIFER.tint)) : F ? new THREE.Color(srcLeaf.color).lerp(new THREE.Color(1, 1, 1), 0.6) : new THREE.Color(srcLeaf.color),
  };
}

/**
 * Grow every prototype. `onProgress(fraction)` is awaited after each one so the caller
 * can repaint: growing all fourteen takes a few hundred milliseconds.
 */
export async function buildPrototypes(onProgress) {
  const out = [];
  if (PAPER_STYLE) {
    // the low-poly style: fifteen folded-paper trees, nothing grown and no photos (lowpoly.js)
    TREE_DEFS.forEach((def, i) => out.push(buildPaperPrototype(TREE_METRICS.find((m) => m.name === def.name), i)));
    if (onProgress) await onProgress(1);
    return out;
  }
  for (const def of TREE_DEFS) {
    out.push(buildPrototype(def));
    if (onProgress) await onProgress(out.length / TREE_DEFS.length);
  }
  return out;
}

// --- memory wins (memwins.js; docs/features/memory-budget.md, D) ----------------------------------------------------
// A grown prototype's geometry (14.7 MB of typed arrays for the fifteen) is only read by the GPU once uploaded: each
// array is let go on its first upload, as terrain.js does for its tiles. After a lost WebGL context three would
// upload from those arrays again, so regrowTreeArrays grows the same trees again (seeded: the same arrays) and puts
// the arrays back into the same attribute objects. Only grown prototypes (`regrow`): the Pixar and Low-poly trees,
// and a mushroom trip's (rebuilt from scratch each trip), keep theirs.

/** The geometries a prototype draws with, each once (LOD1's trunk shares LOD0's attributes, the shadow trunk is LOD1's). */
const grown = (p) => !!p.regrow && !p.toon && !p.paper; // (toon/trees.js spreads a grown prototype into its own)

function protoGeometries(p) {
  return [...new Set([...p.bark, ...p.leaves, p.shadowBark, p.shadowLeaves])];
}

function treeAttributes(p) {
  const out = new Set();
  for (const g of protoGeometries(p)) {
    for (const a of Object.values(g.attributes)) out.add(a);
    if (g.index) out.add(g.index);
  }
  return out;
}

function freeTreeArray() {
  if (!this.array) return;
  memwins.freed.treeArrays += this.array.byteLength;
  this.array = null;
}

/** Let each grown prototype's arrays go on their first upload (memwins on). Bounding volumes are made first: three would compute them from the arrays. */
export function armTreeArrays(protos) {
  if (!memwins.on) return 0;
  let n = 0;
  for (const p of protos) {
    if (!grown(p)) continue;
    for (const g of protoGeometries(p)) if (!g.boundingSphere) g.computeBoundingSphere();
    for (const a of treeAttributes(p)) {
      a.onUpload(freeTreeArray);
      n++;
    }
  }
  return n;
}

/** Whether any prototype has let an array go. */
export function treeArraysFreed(protos) {
  return protos.some((p) => grown(p) && [...treeAttributes(p)].some((a) => !a.array));
}

/**
 * Grow the grown prototypes again and put each missing array back into its attribute (after a lost context). Returns
 * how many arrays came back; throws if a regrown tree does not match (then the page reloads: main.js). With
 * `check`, compares every array that is still there instead (a test: two growths must be equal).
 */
export function regrowTreeArrays(protos, check = false) {
  let n = 0;
  for (const p of protos) {
    if (!grown(p)) continue;
    if (!check && ![...treeAttributes(p)].some((a) => !a.array)) continue;
    const f = buildPrototype(p.regrow);
    const pairs = [...p.bark.map((g, i) => [g, f.bark[i]]), ...p.leaves.map((g, i) => [g, f.leaves[i]]), [p.shadowLeaves, f.shadowLeaves]];
    for (const [g, h] of pairs) {
      const list = Object.keys(g.attributes).map((k) => [g.attributes[k], h.attributes[k], k]);
      if (g.index) list.push([g.index, h.index, 'index']);
      for (const [a, b, k] of list) {
        if (!b || b.count !== a.count || b.itemSize !== a.itemSize) throw new Error(`regrown ${p.name}: ${k} does not match`);
        if (check) {
          if (a.array && (a.array.length !== b.array.length || a.array.some((v, i) => v !== b.array[i]))) throw new Error(`regrown ${p.name}: ${k} differs`);
          continue;
        }
        if (a.array) continue;
        a.array = b.array;
        a.needsUpdate = true;
        n++;
      }
    }
    for (const m of [f.barkMat, f.leafMat, f.barkMat0, f.leafMat0, f.barkDepth, f.leafDepth]) m.dispose();
  }
  return n;
}

/**
 * Resolve once every bark / leaf photo used by the prototypes has arrived. There is no
 * time limit (a phone on a slow connection can need a minute); it rejects only when
 * nothing is downloading any more and a photo is still missing, i.e. a download failed.
 */
export async function texturesReady(protos, onProgress) {
  const texs = new Set();
  for (const p of protos) for (const t of [p.barkMat.map, p.barkMat.normalMap, p.barkMat.roughnessMap, p.leafMat.map]) if (t) texs.add(t);
  for (;;) {
    let n = 0;
    for (const t of texs) if (t.image && t.image.complete !== false && t.image.width) n++;
    if (onProgress) onProgress(n, texs.size);
    if (n === texs.size) return;
    if (downloads.idle) throw new Error('could not download ' + (downloads.failed.map(fileName).join(', ') || 'the tree textures'));
    await new Promise((r) => setTimeout(r, 60));
  }
}
