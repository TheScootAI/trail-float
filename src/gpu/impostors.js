// The far trees (src/world/forest.js _bakeImpostors, _makeImpostorMesh). NOT PORTED: hidden, and nothing is baked while
// `impostors` is false. docs/features/webgpu-port.md, package "impostors".
import { hidden } from './standin.js';

export const impostors = false; // true: forest.js bakes the atlas
/** Patch the material a tree's leaves are baked with (GLSL: UNPREMULTIPLY_GLSL). */
export const bakeLeaf = (mat) => mat;
/** `tiles` [Vector4 u0, v0, du, dv], `sizes` [Vector4 w, h, fade-in start, crown centre], `band` the fade's width (m). */
export function impostorMaterial(atlas, tiles, sizes, band) {
  const mat = hidden('ow-impostor');
  mat.uniforms = { tAtlas: { value: atlas } };
  return mat;
}
