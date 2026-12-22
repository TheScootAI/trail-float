// The mushroom field and the trip's paper world, in TSL: the mushrooms and their spores (src/world/mushrooms.js), the paper
// trees and giants (trees.js makePaperMaterial), the paper rocks, stumps and logs (groundcover.js paperCoverMaterial) and the
// paper sky (env.js tripSkyFrag). The same numbers as the GLSL beside each call: change both. docs/features/webgpu-port.md.
import { BackSide, Color, Mesh, BufferAttribute, InstancedBufferGeometry, AdditiveBlending, CustomBlending, SrcAlphaFactor, OneMinusSrcAlphaFactor } from 'three';
import { NodeMaterial, MeshLambertNodeMaterial } from 'three/webgpu';
import {
  Fn, If, bool, float, vec2, vec3, vec4, mat3, mix, step, dot, sin, cos, atan, attribute, varying, instanceIndex, viewportSize,
  positionGeometry, positionWorld, normalLocal, normalWorld, instanceColor, diffuseColor, cameraPosition, cameraViewMatrix, cameraProjectionMatrix,
} from 'three/tsl';
import { SUN, FOG_SUN, rgb, live, perMaterial, owHash, owSunScatter } from './atmosphere.js';
import { place, origin, owShrink, owSway, owPushLocal, owKeep } from './foliage.js';
import { fbm } from './sky.js';
import { shared } from '../world/env.js';
import { TIME } from '../timeofday.js';

// true: main.js tripKit builds the paper kit before a trip. Everything below is ported and was compared with it true; it waits
// for warmPrograms and tripKit in main.js, which read WebGLRenderer's info.programs (a list there, nothing here): true with
// today's main.js, no ride within 1.5 km of a trip starts.
export const trip = false;

/** Lambert in vertex colours, a facet a tone if `flat`; `name` is also its program's key. */
function paint(name, flat) {
  const mat = new MeshLambertNodeMaterial({ vertexColors: true, flatShading: flat });
  mat.name = name + (flat ? '-flat' : '');
  mat.customProgramCacheKey = () => mat.name;
  // the shadow map is looked up a bias along the vertex's own normal, as WebGLRenderer does, not along the facet's
  if (flat) mat.receivedShadowPositionNode = positionWorld.add(varying(normalLocal).normalize().sub(normalWorld).mul(TIME.shadowNormalBias));
  return mat;
}
const range = perMaterial('uRange', 'float');
const whole = (p) => p; // the shadow pass: WebGLRenderer's plain depth material never shrank a rock

// --- the field's mushrooms ---------------------------------------------------------------------------------------------------
/** Pale spots on a spotted cap (aMush.y): the nearest of a jittered lattice in the cap's own metres at 1 m tall. */
const spots = Fn(() => {
  const q = varying(positionGeometry).mul(vec3(9, 7, 9)).toVar();
  const c = q.floor().toVar();
  const j = sin(vec3(dot(c, vec3(127.1, 311.7, 74.7)), dot(c, vec3(269.5, 183.3, 246.1)), dot(c, vec3(113.5, 271.9, 124.6)))).mul(43758.5453).fract();
  return q.sub(c).sub(0.25).sub(j.mul(0.5)).length().smoothstep(0.2, 0.28).oneMinus();
});
const CAP_HUE = 0.72; // (mushrooms.js)
export function mushroomMaterial(uRange, { flat }) {
  const mat = paint('ow-mushroom', flat);
  mat.ow = { uRange };
  const mush = attribute('aMush', 'vec3'); // the glow, spots, the cap
  place(mat, (p) => p.mul(owShrink(range, true)));
  const placed = mat.setupPosition;
  mat.setupPosition = function (builder) {
    const p = placed.call(this, builder);
    // the cap takes the instance's hue, the stalk only its brightness (a hue's mean is about 0.75)
    const bright = dot(instanceColor, vec3(0.3333)).mul(1.33).min(1.15);
    instanceColor.assign(attribute('color', 'vec3').mul(mix(vec3(bright), instanceColor.mul(CAP_HUE), mush.z)));
    return p;
  };
  mat.setupDiffuseColor = () => {
    const col = vec3(instanceColor).toVar();
    If(varying(mush.y).greaterThan(0.5), () => {
      col.assign(mix(col, vec3(0.93, 0.9, 0.84), spots()));
    });
    diffuseColor.assign(vec4(col, 1));
  };
  mat.emissiveNode = diffuseColor.rgb.mul(varying(mush.x)).mul(0.45);
  return mat;
}

// --- the paper trees and giants ------------------------------------------------------------------------------------------------
// (trees.js's shapes without the flutter: a facet's corners move together)
const treeH = perMaterial('uTreeH', 'float');
const cap = perMaterial('uShadowCap', 'vec2');
const swaying = (flex) => (p0) => {
  const p = owSway(p0, origin, treeH).toVar();
  return p.add(owPushLocal(p, flex()));
};
const bark = swaying(() => perMaterial('uBarkFlex', 'float').mul(positionGeometry.y.div(treeH).mul(1.6).clamp(0, 1)));
const leaves = swaying(() => float(1));
/** In the shadow pass a caster at the edge of the set thins to a line about its trunk; at a low sun a crown is narrower too. */
const casting = (shape, crown) => (p0) => {
  const k = origin.xz.distance(live(shared.uEye).xz).smoothstep(cap.x, cap.y).oneMinus().mul(crown);
  return shape(p0).mul(vec3(k, 1, k));
};
/** What the twenty trees and giants of a kit have in common, made once: one shader each for stalks and caps, seen and casting. */
const common = {};
function paperParts(leaf) {
  const mask = owKeep(perMaterial('uFade', 'vec2'), perMaterial('uFadeIn', 'vec2'));
  if (leaf) return { mask };
  const c = varying(attribute('color', 'vec3'));
  const burnt = varying(step(perMaterial('uBurnFrom', 'float'), float(instanceIndex))).greaterThan(0.5);
  return { mask, color: vec4(burnt.select(vec3(0.03, 0.027, 0.026).mul(dot(c, vec3(0.333)).mul(2.5).add(0.7)), c), 1) };
}
export function paperTreeMaterial(uniforms, leaf, flat) {
  const mat = paint(leaf ? 'ow-paper-leaf' : 'ow-paper-bark', flat);
  mat.ow = uniforms;
  if (leaf) place(mat, leaves, casting(leaves, TIME.crownShadow));
  else place(mat, bark, casting(bark, 1));
  const it = (common[leaf ? 'leaf' : 'bark'] ||= { ...paperParts(leaf), cast: mat.castShadowPositionNode });
  mat.castShadowPositionNode = it.cast;
  mat.maskNode = it.mask;
  mat.maskShadowNode = bool(true); // (the shadow pass does not dither)
  if (!leaf) {
    mat.userData.burnFrom = { value: 1e9 }; // the first charred tree in the instance buffer (forest.js)
    mat.ow = { ...uniforms, uBurnFrom: mat.userData.burnFrom };
    mat.vertexColors = false; // (the char goes over them)
    mat.colorNode = it.color;
  }
  return mat;
}

/** The paper rocks, stumps and logs. The plants (`plant`, modes 'blade' and 'flower') are the Low-poly style's own: not ported. */
export function paperCoverMaterial(uRange, { plant, mode }) {
  if (plant || mode !== 'solid') return null;
  const mat = paint('ow-paper-prop', true);
  mat.ow = { uRange };
  return place(mat, (p) => p.mul(owShrink(range, false)), whole);
}

// --- the paper sky ---------------------------------------------------------------------------------------------------------------
/** The middle of the paper triangle a point lies in (env.js owTri). */
const owTri = Fn(([p]) => {
  const s = vec2(p.x.sub(p.y.mul(0.57735)), p.y.mul(1.1547)).toVar();
  const i = s.floor().toVar();
  const f = s.sub(i).toVar();
  const c = i.add(f.x.add(f.y).lessThan(1).select(vec2(0.33333), vec2(0.66667))).toVar();
  return vec2(c.x.add(c.y.mul(0.5)), c.y.mul(0.866025));
}, { p: 'vec2', return: 'vec2' });
const turnOf = (x) => x.mul(0.159155).add(0.25).fract();
const owSaw = (x) => turnOf(x).mul(2).sub(1).abs().mul(2).sub(1); // a sine folded into straight lines
const owSawD = (x) => turnOf(x).negate().add(0.5);

/** `T`: the low-poly's own time of day; .uniforms.uMix.value is the share (env.js tripLook). The haze toward the sun stays the page's. */
export function tripSkyMaterial(T) {
  const uMix = { value: 0 };
  const time = live(shared.uTime);
  const sun = rgb(T.sun);
  const dirV = varying(attribute('position', 'vec3'), 'owDir');
  const mat = new NodeMaterial();
  mat.vertexNode = Fn(() => {
    const p = cameraProjectionMatrix.mul(vec4(mat3(cameraViewMatrix).mul(attribute('position', 'vec3')), 1)).toVar();
    return vec4(p.xy, p.w, p.w); // (at the far plane)
  })();
  mat.fragmentNode = Fn(() => {
    const d = dirV.normalize().toVar();
    const h = d.y.max(0).toVar();
    const fog = rgb(T.fog);
    // the sky rises in a few soft-edged bands of paper
    const hb = h.pow(0.55).mul(6).toVar();
    hb.assign(hb.floor().add(hb.fract().smoothstep(0.42, 0.58)).div(6));
    const col = hb.lessThan(0.34).select(mix(fog, rgb(T.skyMid), hb.div(0.34)), mix(rgb(T.skyMid), rgb(T.zenith), hb.sub(0.34).div(0.66))).toVar();
    if (T.band) col.assign(mix(col, rgb(T.band), h.smoothstep(0, 0.035).mul(h.mul(-9).exp()).mul(0.9)));
    const sd = d.dot(SUN).max(0).toVar();
    const scatter = owSunScatter(d).toVar();
    col.assign(mix(col, FOG_SUN, scatter.mul(h.pow(0.7).mul(0.6).oneMinus())));
    If(d.y.greaterThan(0.02), () => {
      // clouds of flat triangles, each one tone, lit ones toward the top of a bank
      const cp = d.xz.div(d.y.add(0.12)).mul(1.6).add(vec2(time.mul(0.006), time.mul(0.002)));
      const cq = owTri(cp.mul(7)).div(7).toVar();
      const c = fbm(cq.mul(0.8).add(3.1)).toVar();
      const cov = step(0.6, c).mul(step(0.07, d.y));
      const cc = mix(rgb(T.clouds[0]), rgb(T.clouds[1]), c.sub(0.6).mul(9).add(owHash(cq.mul(91.7)).mul(0.5)).add(sd.mul(0.25)).clamp(0, 1));
      col.assign(mix(col, cc, cov.mul(0.92)));
    });
    const az = atan(d.x, d.z).toVar();
    const haze = mix(fog, FOG_SUN, scatter).toVar();
    const rise = d.y.smoothstep(-0.004, 0.03).toVar();
    const disc = sun.mul(sd.smoothstep(0.9993, 0.9997)).mul(T.disc[0]);
    if (T.discBehindHills) col.addAssign(disc);
    // angular ridgelines, a lit and a shaded side to each peak
    for (let i = 0; i < 3; i++) {
      const peaks = az.mul(7 + i * 2).add(4 + i).toVar();
      const wave = owSaw(az.mul(3 + i).add(1.3 + i * 2.1)).mul(0.5).add(owSaw(peaks).mul(0.3)).add(owSaw(az.mul(13 + i * 5).add(0.7 * i)).mul(0.2));
      const line = wave.mul(0.05 - i * 0.01).add(0.135 - i * 0.038);
      const side = step(0, owSawD(peaks)).mul(0.36).add(0.82);
      col.assign(mix(col, mix(haze, rgb(T.ranges).mul(side), rise.mul(0.3 + i * 0.2)), step(d.y, line)));
    }
    if (!T.discBehindHills) col.addAssign(disc);
    col.addAssign(sun.mul(sd.pow(180).mul(T.disc[1]).add(sd.pow(24).mul(T.disc[2]))));
    return vec4(col, live(uMix));
  })();
  mat.side = BackSide;
  mat.depthWrite = false;
  mat.fog = false;
  // blended, yet in the opaque list (transparent stays false): over the page's sky, under every transparent thing
  mat.blending = CustomBlending;
  mat.blendSrc = SrcAlphaFactor;
  mat.blendDst = OneMinusSrcAlphaFactor;
  mat.uniforms = { uMix };
  return mat;
}

// --- the spores --------------------------------------------------------------------------------------------------------------------
const RISE = 2.8; // m, and the next (mushrooms.js)
const SPORE_FAR = 26; // m
const SPORE = 0.07; // m across, by WebGL's rule for points: half the picture's height a metre at 1 m, whatever the lens
/**
 * `geo`: position (drift x, pace, drift z), aPhase, aSrc (the cap each leaves from); `strength` { value 0..1 }. A square a
 * spore: a WebGPU point is one pixel. The squares read the spores' own attribute objects and draw range, so what mushrooms.js
 * writes there (Spores.from) needs no copying.
 */
export function spores(geo, strength, look) {
  const g = new InstancedBufferGeometry();
  for (const [name, a] of Object.entries(geo.attributes)) g.setAttribute(name === 'position' ? 'aDrift' : name, Object.assign(a, { isInstancedBufferAttribute: true, meshPerAttribute: 1 }));
  g.setAttribute('position', new BufferAttribute(new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, -0.5, 0.5, 0, 0.5, 0.5, 0]), 3));
  g.setIndex([0, 1, 2, 2, 1, 3]);
  g.boundingSphere = geo.boundingSphere;
  Object.defineProperty(g, 'instanceCount', { get: () => geo.drawRange.count });

  const mat = new NodeMaterial();
  mat.name = 'ow-spores';
  mat.transparent = true;
  mat.depthWrite = false;
  mat.blending = AdditiveBlending;
  mat.fog = false;
  const corner = positionGeometry.xy;
  const drift = attribute('aDrift', 'vec3');
  const t = live(shared.uTime).mul(0.16).mul(drift.y).add(attribute('aPhase', 'float'));
  const u = t.div(6.283).fract();
  const sw = u.add(0.25);
  const at = attribute('aSrc', 'vec3').add(vec3(drift.x.mul(sw).add(sin(t.mul(3.1)).mul(0.22)), u.mul(RISE), drift.z.mul(sw).add(cos(t.mul(2.7)).mul(0.22))));
  mat.vertexNode = Fn(() => {
    const clip = cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(at, 1))).toVar();
    // (never under a pixel, as WebGL's points)
    const px = viewportSize.y.mul(0.5 * SPORE).div(clip.w).max(1);
    return vec4(clip.xy.add(corner.mul(px).mul(2).div(viewportSize).mul(clip.w)), clip.zw);
  })();
  const near = at.xz.distance(cameraPosition.xz).smoothstep(SPORE_FAR * 0.6, SPORE_FAR).oneMinus();
  const seen = varying(live(strength).mul(u.smoothstep(0, 0.1)).mul(u.smoothstep(0.55, 1).oneMinus()).mul(near).mul(sin(t.mul(9)).mul(0.4).add(0.6)));
  const r = dot(corner, corner).mul(4);
  const c = new Color(look === 'paper' ? 0xfff0a0 : 0xe8ffb0);
  mat.fragmentNode = vec4(vec3(c.r, c.g, c.b), seen.mul(r.oneMinus().max(0)));
  return new Mesh(g, mat);
}
