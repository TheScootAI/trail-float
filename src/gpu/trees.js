// The trees' materials (src/world/trees.js makeLeafMaterial, makeBarkMaterial, makeDepthMaterial), in TSL. Every prototype's
// numbers come by perMaterial, so all the trees share one shader each for leaves and bark. The depth materials have no
// counterpart: the shadow pass takes the placing below (castShadowPositionNode) from the material that is seen.
import { DoubleSide, Color } from 'three';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import { bool, vec3, vec4, dot, sin, cos, mix, step, float, positionGeometry, positionWorld, cameraPosition, materialReference, instanceIndex, varying } from 'three/tsl';
import { live, perMaterial, ownMap } from './atmosphere.js';
import { LeafMaterial, place, origin, owSway, owPushLocal, owKeep, fadeLevels, unpremultiply } from './foliage.js';
import { smoothBias } from './cover.js';
import { shared } from '../world/env.js';
import { TIME } from '../timeofday.js';
import { LOOK2 } from '../styles.js';
import { LEAF_TEXELS } from '../world/trees.js';

const treeH = perMaterial('uTreeH', 'float');
const fade = perMaterial('uFade', 'vec2');
const fadeIn = perMaterial('uFadeIn', 'vec2');
const cap = perMaterial('uShadowCap', 'vec2');
const time = live(shared.uTime);
const wind = live(shared.uWind);

const bend = (p) => owSway(p, origin, treeH);
const bark = (p0) => {
  const p = bend(p0).toVar();
  // thin stems bend with their leaves; the higher up a stem, the more it gives
  return p.add(owPushLocal(p, perMaterial('uBarkFlex', 'float').mul(positionGeometry.y.div(treeH).mul(1.6).clamp(0, 1))));
};
const leaves = (p0) => {
  const t = time.mul(wind.w).toVar();
  const fl = dot(positionGeometry, vec3(1.7, 2.3, 1.1)).add(origin.x).toVar();
  const flutter = vec3(sin(t.mul(3.7).add(fl)), sin(t.mul(2.9).add(fl.mul(1.3))), cos(t.mul(3.3).add(fl.mul(0.7))));
  const p = bend(p0.add(flutter.mul(wind.z.mul(0.05).mul(perMaterial('uFlutter', 'float'))))).toVar();
  return p.add(owPushLocal(p, float(1)));
};
/** In the shadow pass a caster at the edge of the set thins to a line about its trunk; at a low sun a crown is narrower too (trees.js patchTree). */
const casting = (shape, crown) => (p0) => {
  const k = origin.xz.distance(live(shared.uEye).xz).smoothstep(cap.x, cap.y).oneMinus().mul(crown);
  return shape(p0).mul(vec3(k, 1, k));
};

export function leafMaterial(map, alphaTest, uniforms) {
  const mat = new LeafMaterial({ map, alphaTest: Math.min(alphaTest, 0.4), side: DoubleSide, vertexColors: true });
  mat.name = 'ow-leaf';
  // WebGLRenderer cuts the shadow of a material with alphaToCoverage at 0.5, whatever its alphaTest; this one does not, and
  // crowns shaded a tenth more ground. (Read when drawn: main.js turns alphaToCoverage on after the materials are made.)
  mat.ow = { ...uniforms, uShadowCut: { get value() { return mat.alphaToCoverage ? 0.5 : 0; } } };
  place(mat, leaves, casting(leaves, TIME.crownShadow));
  const photo = ownMap();
  mat.maskShadowNode = photo.a.greaterThanEqual(perMaterial('uShadowCut', 'float'));
  mat.colorNode = vec4(unpremultiply(photo), 1);
  // keep coverage as cards shrink with distance, then dither out into the next level. (Alpha goes in the opacity: the shadow
  // pass takes the map's own and the colour's, never this, so its cut-out has no dither.)
  const cut = perMaterial('uLeafCut', 'vec2'); // (LOOK2: trees.js, how much the cover grows a metre and where a small card is cut)
  const alpha = photo.a.mul(positionWorld.distance(cameraPosition).mul(LOOK2 ? cut.x : 0.018).add(1));
  if (LOOK2) {
    // (trees.js cutLeaf: the leaf's own edge and the fade after it; a bush's leaves let less light through)
    fadeLevels(mat, fade, fadeIn, LEAF_TEXELS, cut.y);
    mat.opacityNode = alpha;
    mat.owGlow = perMaterial('uLeafGlow', 'float');
  } else mat.opacityNode = alpha.mul(owKeep(fade, fadeIn).select(1, 0));
  mat.customProgramCacheKey = () => 'ow-leaf';
  return mat;
}

export function barkMaterial(src, uniforms) {
  const mat = new MeshStandardNodeMaterial({ map: src.map, normalMap: src.normalMap, roughnessMap: src.roughnessMap, roughness: 1, metalness: 0, color: new Color(0.82, 0.8, 0.78) });
  mat.name = 'ow-bark';
  mat.normalScale.set(1.4, 1.4);
  mat.userData.burnFrom = { value: 1e9 }; // the first charred tree in the instance buffer (forest.js)
  mat.ow = { ...uniforms, uBurnFrom: mat.userData.burnFrom };
  place(mat, bark, casting(bark, 1));
  mat.receivedShadowPositionNode = smoothBias();
  if (LOOK2) fadeLevels(mat, fade, fadeIn);
  else mat.maskNode = owKeep(fade, fadeIn);
  mat.maskShadowNode = bool(true);
  const above = positionWorld.y.sub(varying(origin.y));
  const c0 = ownMap().rgb.mul(materialReference('color', 'color')).toVar();
  // moss + damp darkening toward the root flare
  const c = mix(c0, c0.mul(vec3(0.55, 0.78, 0.36)).add(vec3(0, 0.012, 0)), above.smoothstep(0, 2.2).oneMinus().mul(0.55)).toVar();
  // charred: flat charcoal, a little greyer and browner up high
  const char = mix(vec3(0.032, 0.029, 0.027), vec3(0.07, 0.06, 0.05), above.smoothstep(3, 14).mul(0.7)).mul(dot(c, vec3(0.333)).mul(0.6).add(0.8));
  mat.colorNode = vec4(mix(c, char, varying(step(perMaterial('uBurnFrom', 'float'), float(instanceIndex))).greaterThan(0.5).select(1, 0)), 1);
  mat.customProgramCacheKey = () => 'ow-bark';
  return mat;
}
