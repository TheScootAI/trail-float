// What everything that grows shares, in TSL: placing an instance, shrinking at the end of its range, wind, the rider
// pushing through, the level-of-detail dither, light through a leaf. The same numbers as trees.js (SWAY_GLSL, PUSH_GLSL,
// LEAF_LIGHT_GLSL, LOD_FADE_GLSL) and groundcover.js (SHRINK_PARS, WIND_PARS): change both. docs/features/webgpu-port.md.
import { MeshLambertNodeMaterial, PhongLightingModel } from 'three/webgpu';
import {
  Fn, If, mix, step, uv, materialAlphaTest, float, vec2, vec3, vec4, mat3, dot, sin, attribute, referenceAttribute, varying, screenCoordinate,
  positionLocal, positionWorld, positionGeometry, normalLocal, normalView, normalViewGeometry, instanceColor, modelWorldMatrix, cameraPosition, positionViewDirection, diffuseColor,
} from 'three/tsl';
import { live, rgb, owHash } from './atmosphere.js';
import { shared } from '../world/env.js';
import { TIME } from '../timeofday.js';
import { RANK_NEAR, GROW } from '../quality.js';

const time = live(shared.uTime);
const wind = live(shared.uWind); // dir.x, dir.z, strength, speed
const rider = live(shared.uRider);
const wake = live(shared.uWake);
const riderDir = live(shared.uRiderDir);

// --- instances -----------------------------------------------------------------------------------------------------------
/** This instance's matrix. One node for the whole port: a second one would take four more vertex attributes (16 at most). */
export const M = referenceAttribute('instanceMatrix', 'mat4');
/** Where this instance stands (its group stands at the world's origin, as every instanced group in the game does). */
export const origin = M.element(3).xyz;

/**
 * Give `mat` a vertex shape the way the GLSL materials have it: `shape(p)` takes and returns a point in the instance's OWN
 * space, before the instance matrix (three's positionNode comes after it). `shadow(p)`: the shape in the shadow pass, when it
 * differs. An instanced mesh only.
 */
export function place(mat, shape, shadow = null) {
  mat.setupPosition = function (builder) {
    const { object } = builder;
    positionLocal.assign(shape(positionLocal));
    positionLocal.assign(M.mul(vec4(positionLocal, 1)).xyz);
    if (builder.hasGeometryAttribute('normal')) normalLocal.assign(turn(normalLocal));
    if (object.instanceColor) instanceColor.assign(vec3(referenceAttribute('instanceColor', 'vec3')));
    return positionLocal;
  };
  // (the shadow pass draws with a material of three's own, which takes this one's nodes: the whole placing goes in one)
  mat.castShadowPositionNode = Fn(() => M.mul(vec4((shadow || shape)(positionGeometry), 1)).xyz)();
  return mat;
}
/** A normal through the instance matrix, right under a scale that is not the same each way. */
const turn = (n) => {
  const m = mat3(M);
  return m.mul(n.div(vec3(dot(m.element(0), m.element(0)), dot(m.element(1), m.element(1)), dot(m.element(2), m.element(2))))).normalize();
};

/**
 * 1 near the camera, 0 at the edge of this instance's draw range (groundcover.js owShrink): multiply the vertex by it.
 * `ranked`: a plant, whose aRank gives it a range of its own (quality.js RANK_NEAR).
 */
export function owShrink(range, ranked) {
  const r = ranked ? range.mul(attribute('aRank', 'float').mul(1 - RANK_NEAR).add(RANK_NEAR)) : range;
  const [a, b] = ranked ? GROW.plant : GROW.solid;
  return origin.xz.distance(cameraPosition.xz).smoothstep(r.mul(a), r.mul(b)).oneMinus();
}

// --- wind and the rider --------------------------------------------------------------------------------------------------
/** Whole-tree sway of a local point; `treeH` the tree's height (m, before its scale). */
export const owSway = Fn(([p, o, treeH]) => {
  const ph = dot(o.xz, vec2(0.37, 0.23)).toVar();
  const hN = p.y.div(treeH).clamp(0, 1).toVar();
  const t = time.mul(wind.w).toVar();
  const s = sin(t.mul(0.83).add(ph)).mul(0.6).add(sin(t.mul(1.97).add(ph.mul(1.7))).mul(0.3)).add(sin(t.mul(3.1).add(ph.mul(0.6))).mul(0.1));
  const amp = wind.z.mul(hN).mul(hN).mul(treeH).mul(0.011).toVar();
  const by = wind.xy.mul(s.mul(amp).add(amp.mul(0.6)));
  return p.add(vec3(by.x, 0, by.y));
}, { p: 'vec3', o: 'vec3', treeH: 'float', return: 'vec3' });

/** Ground-level wind on a plant at `o`: how far (x, z) a vertex moves; `bend` how free it is (0 at the root). */
export const owGroundWind = Fn(([o, bend]) => {
  const ph = dot(o.xz, vec2(1.3, 1.7)).toVar();
  const t = time.mul(wind.w).toVar();
  const w = sin(t.mul(1.9).add(ph)).mul(0.6).add(sin(t.mul(3.7).add(ph.mul(1.3))).mul(0.4));
  const gust = sin(t.mul(0.31).add(o.x.mul(0.05)).add(o.z.mul(0.07))).mul(0.4).add(0.6);
  return wind.xy.mul(w.mul(gust).mul(0.09).add(0.05)).mul(bend).mul(wind.z);
}, { o: 'vec3', bend: 'float', return: 'vec2' });

const pushFrom = Fn(([p, who, reach, dir]) => {
  const out = vec3(0).toVar();
  If(who.w.greaterThan(0), () => {
    // the rider is a post 1.8 m tall standing on the board
    const d = vec3(p.x.sub(who.x), p.y.sub(p.y.clamp(who.y, who.y.add(1.8))), p.z.sub(who.z)).toVar();
    const k = d.length().smoothstep(0.3, reach).oneMinus().mul(who.w).toVar();
    If(k.greaterThan(0), () => {
      const away = d.xz.add(dir.xz.mul(0.7)).add(1e-4).normalize();
      out.assign(vec3(away.x.mul(0.6), -0.16, away.y.mul(0.6)).mul(k));
    });
  });
  return out;
}, { p: 'vec3', who: 'vec4', reach: 'float', dir: 'vec3', return: 'vec3' });
/** World offset of a point at world position `p`, shoved by the rider and the wake; `flex` 0 (a trunk) .. 1 (a leaf). */
export const owPush = (p, flex) => pushFrom(p, rider, float(1.6), riderDir).add(pushFrom(p, wake, float(1.3), riderDir).mul(0.65)).mul(flex);
/** The same for a point of an instance, given and returned in the instance's own space: add it to the point. */
export function owPushLocal(p, flex) {
  const m = mat3(M);
  return owPush(M.mul(vec4(p, 1)).xyz, flex).mul(m).div(dot(m.element(0), m.element(0)));
}

// --- level of detail -----------------------------------------------------------------------------------------------------
/** 1 nearer than fade.x m, 0 beyond fade.y, for a whole object standing at `o` (the metric the CPU picks the level by). */
export const owLodFade = (o, fade) => o.xz.distance(cameraPosition.xz).smoothstep(fade.x, fade.y).oneMinus();
/**
 * The dither between levels: true where THIS level keeps the pixel. `fade` its own way out, `fadeIn` the way out of the level
 * before it. Put it in `maskNode` (with maskShadowNode = bool(true): the shadow pass must not dither) or multiply alpha by it.
 */
export function owKeep(fade, fadeIn) {
  const h = owHash(screenCoordinate.xy).toVar();
  return h.lessThanEqual(varying(owLodFade(origin, fade)).mul(1.02)).and(h.greaterThanEqual(varying(owLodFade(origin, fadeIn))));
}

/**
 * LOOK2 (trees.js COVER_GLSL): how much of a pixel this level draws, `gone` and `come` 0..1 through its own way out and the way out of
 * the level before it. `smooth`: into samples, a share of them; else the dither above. Known when the shader is built: three
 * builds another when the samples go.
 */
export function owCover(gone, come, smooth) {
  if (!smooth) {
    const h = owHash(screenCoordinate.xy).toVar();
    return h.lessThanEqual(gone.oneMinus().mul(1.02)).and(h.greaterThanEqual(come.oneMinus())).select(1, 0);
  }
  const wipe = positionWorld.dot(vec3(0.031, 0.083, 0.023)).fract().mul(2).sub(1).abs(); // (between two shares the step runs along the tree, not from pixel to pixel)
  const f = gone.oneMinus().mul(2).min(1).mul(come.mul(2).min(1)).toVar();
  return wipe.sub(0.5).mul(f).mul(f.oneMinus()).add(f).clamp(0, 1);
}
/** Whether this shader draws into samples by its alpha. */
export const intoSamples = (builder) => builder.material.alphaToCoverage === true && builder.renderer.currentSamples > 0;
/** Fade a tree's material between its levels. A leaf's own cut-out comes first, in place of three's alpha test (trees.js cutLeaf; `texels`: its photo's size, `cut` the alpha it is cut at when drawn smaller than that). */
export function fadeLevels(mat, fade, fadeIn, texels = 0, cut = null) {
  const gone = varying(owLodFade(origin, fade).oneMinus());
  const come = varying(owLodFade(origin, fadeIn).oneMinus());
  const inner = mat.setupDiffuseColor;
  mat.setupDiffuseColor = function (builder) {
    const smooth = intoSamples(builder);
    const test = this._alphaTest;
    this._alphaTest = 0; // (kept for the shadow pass, which reads it from here)
    inner.call(this, builder);
    this._alphaTest = test;
    if (texels) {
      const u = uv().dFdx().toVar();
      const v = uv().dFdy().toVar();
      const px = u.dot(u).min(v.dot(v)).max(1e-12).sqrt().mul(texels).reciprocal().toVar();
      const at = mix(cut, materialAlphaTest, px.smoothstep(0.25, 1));
      if (!smooth) diffuseColor.a.assign(step(at, this.opacityNode)); // (not diffuseColor.a: three has made it 1 where there is no alphaToCoverage)
      else diffuseColor.a.assign(diffuseColor.a.mul(0.5).div(at).sub(0.5).mul(px.max(1)).add(0.5).clamp(0, 1));
    }
    diffuseColor.a.mulAssign(owCover(gone, come, smooth));
    diffuseColor.a.lessThanEqual(0).discard();
  };
}

// --- light through leaves ------------------------------------------------------------------------------------------------
/** nl = N.L, vl = (-V).L: how much sun a leaf gives back, and in what colour. `glow` (a node): how much of the light through it (trees.js BUSH_GLOW). */
export function owLeafLight(nl, vl, glow = null) {
  const front = nl.mul(0.75).add(0.25).clamp(0, 1);
  const back = nl.mul(-0.7).add(0.15).clamp(0, 1);
  const through = rgb(TIME.leaf[2]).mul(back.mul(TIME.leaf[0]).add(vl.clamp(0, 1).pow(3).mul(TIME.leaf[1])));
  return vec3(front).add(glow ? through.mul(glow) : through);
}
class LeafLightingModel extends PhongLightingModel {
  constructor(glow) {
    super(false);
    this.glow = glow;
  }
  direct({ lightDirection, lightColor, reflectedLight }) {
    const leaf = owLeafLight(normalView.dot(lightDirection), positionViewDirection.negate().dot(lightDirection), this.glow);
    reflectedLight.directDiffuse.addAssign(leaf.mul(lightColor).mul(diffuseColor.rgb).div(Math.PI));
  }
}
/** Lambert with the leaf light, normals that do not flip on back faces, one shadow tap (lights.js) and no back-light edge. */
export class LeafMaterial extends MeshLambertNodeMaterial {
  constructor(params) {
    super(params);
    this.normalNode = normalViewGeometry;
    this.owOneTap = true;
    this.owRim = 0;
    this.owGlow = null; // (a node: owLeafLight's glow)
  }
  setupLightingModel() {
    return new LeafLightingModel(this.owGlow);
  }
}

/** Leaf photos are stored premultiplied; undo it so cut-out edges keep their colour. */
export const unpremultiply = (t) => t.rgb.div(t.a.max(0.04));

