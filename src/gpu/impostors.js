// The far trees (src/world/forest.js _bakeImpostors, _makeImpostorMesh), in TSL: the leaves' material for the atlas bake, and
// the billboards. The same numbers as the GLSL beside each call: change both. docs/features/webgpu-port.md.
import { NodeMaterial } from 'three/webgpu';
import { float, int, vec2, vec3, vec4, mix, texture, attribute, uniformArray, varying, screenCoordinate, positionGeometry, positionWorld, cameraPosition } from 'three/tsl';
import { SUN, owHash, owCanopyShade, ownMap } from './atmosphere.js';
import { owSway, owLodFade, owLeafLight, unpremultiply } from './foliage.js';
import { COLORS, SUN_INTENSITY, HEMI_INTENSITY } from '../world/env.js';

export const impostors = true; // forest.js bakes the atlas

const photo = ownMap();
const bakedLeaf = vec4(unpremultiply(photo), photo.a); // (one node for every tile: one shader)
/** Patch the material a tree's leaves are baked with, in place (GLSL: UNPREMULTIPLY_GLSL); three keeps the node when it converts it. */
export function bakeLeaf(mat) {
  mat.name = 'ow-bake-leaf';
  mat.colorNode = bakedLeaf;
  return mat;
}

const lit = (c, k) => vec3(c.r * k, c.g * k, c.b * k);

/** `tiles` [Vector4 u0, v0, du, dv], `sizes` [Vector4 w, h, fade-in start, crown centre], `band` the fade's width (m). */
export function impostorMaterial(atlas, tiles, sizes, band) {
  const mat = new NodeMaterial(); // (unlit by three: the light is worked out below; the fog is the scene's)
  mat.name = 'ow-impostor';
  mat.uniforms = { tAtlas: { value: atlas } }; // (forest.js restore() writes it)

  const iPos = attribute('iPos', 'vec4'); // xyz, scale
  const iData = attribute('iData', 'vec2'); // prototype index, tint
  const idx = int(iData.x.add(0.5));
  const tile = uniformArray(tiles, 'vec4').element(idx);
  const size = uniformArray(sizes, 'vec4').element(idx);
  const base = iPos.xyz;
  const quad = positionGeometry; // x -0.5 .. 0.5, y 0 .. 1

  const toCam = vec3(cameraPosition.x.sub(base.x), 0, cameraPosition.z.sub(base.z)).normalize();
  const right = vec3(toCam.z, 0, toCam.x.negate());
  const w = size.x.mul(iPos.w);
  const h = size.y.mul(iPos.w);
  mat.positionNode = base.add(owSway(right.mul(quad.x.mul(w)).add(vec3(0, quad.y.mul(h).sub(h.mul(0.01)), 0)), base, h));

  // A render target's rows count from the top here, on both backends, and so did the viewport each tile was baked through: the
  // tile is where the GLSL has it, but the tree in it hangs from its top edge, crown first.
  const at = varying(tile.xy.add(vec2(quad.x.add(0.5), quad.y.oneMinus()).mul(tile.zw)));
  const vQuad = varying(vec2(quad.x.mul(2), quad.y));
  const vFade = varying(owLodFade(base, vec2(size.z, size.z.add(band))).oneMinus());
  const tex = texture(atlas, at).onRenderUpdate(() => mat.uniforms.tAtlas.value).toVar();
  // the cut-out, and the dither complementary to the mesh's (foliage.js owKeep)
  mat.maskNode = tex.a.greaterThanEqual(0.42).and(owHash(screenCoordinate.xy).oneMinus().lessThanEqual(vFade.mul(1.02)));

  // rounded crown normal reconstructed from the billboard
  const n = varying(right).mul(vQuad.x.mul(0.9)).add(vec3(0, vQuad.y.sub(varying(size.w)).mul(1.3).add(0.25), 0)).add(varying(toCam).mul(0.75)).normalize().toVar();
  const viewDir = cameraPosition.sub(positionWorld).normalize();
  const leaf = owLeafLight(n.dot(SUN), viewDir.negate().dot(SUN));
  // canopy self shadowing: lit tops, shaded skirts, plus the shared dapple
  const dapple = owCanopyShade(positionWorld).toVar();
  const shade = mix(dapple.mul(0.5), dapple.mul(0.45).add(0.55), vQuad.y.smoothstep(0.25, 0.85));
  const hemi = mix(lit(COLORS.hemiGround, HEMI_INTENSITY), lit(COLORS.hemiSky, HEMI_INTENSITY), n.y.mul(0.5).add(0.5)).mul(mix(0.55, 1, vQuad.y));
  mat.colorNode = vec4(tex.rgb.mul(varying(iData.y)).mul(1 / Math.PI).mul(hemi.add(lit(COLORS.sun, SUN_INTENSITY).mul(leaf).mul(shade))), float(1));
  return mat;
}
