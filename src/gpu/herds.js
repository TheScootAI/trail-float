// Animals and people posed by a bone texture (src/world/wildlife.js, src/world/traffic.js skinned()), in TSL. One row of the
// texture per animal or person on screen (`aSlot`), four texels a bone (the matrix's columns), rewritten on the CPU each
// frame. The same numbers as their SKIN_GLSL and PALETTE_GLSL: change both. docs/features/webgpu-port.md.
import { MeshLambertNodeMaterial } from 'three/webgpu';
import { vec3, mat3, ivec2, int, mix, attribute, varying, textureLoad, positionGeometry, normalGeometry, normalLocal, diffuseColor } from 'three/tsl';
import { place } from './foliage.js';
import { hidden } from './standin.js';

const row = () => int(attribute('aSlot', 'float').add(0.5));

/** The vertex's own matrix, as four columns: two bones (aSkin.x, aSkin.y), blended by the weight of the first (aSkin.z). */
function bonesOf(tex) {
  const skin = attribute('aSkin', 'vec3');
  const y = row().toVar();
  const a = int(skin.x.add(0.5)).mul(4).toVar();
  const b = int(skin.y.add(0.5)).mul(4).toVar();
  const at = (x, k) => textureLoad(tex, ivec2(x.add(k), y)).xyz;
  return [0, 1, 2, 3].map((k) => mix(at(b, k), at(a, k), skin.z).toVar());
}
const posed = ([x, y, z, o], p) => x.mul(p.x).add(y.mul(p.y)).add(z.mul(p.z)).add(o);

/**
 * `bones` { value: DataTexture }, `glow` the unlit share of the own colour (a coat in deep shade still reads), `palette` the
 * texel the clothes' four colours start at in the same row (people only: aPart picks, 0 keeps the vertex's own colour).
 * `depth`: the classic shadow material, for which this renderer has no use (the shadow pass takes this one's placing).
 */
export function herdMaterial(bones, { depth, glow, palette }) {
  if (depth) return hidden('ow-herd-depth');
  const mat = new MeshLambertNodeMaterial();
  mat.name = palette ? 'ow-folk' : 'ow-critter';
  const tex = bones.value;
  place(mat, (p) => {
    const m = bonesOf(tex);
    normalLocal.assign(mat3(m[0], m[1], m[2]).mul(normalGeometry)); // (before place() turns it with the instance)
    return posed(m, p);
  }, (p) => posed(bonesOf(tex), p));
  // the vertex's colour times its clothes', worked out per vertex (three multiplies in the instance's own shade itself)
  let col = attribute('color', 'vec3');
  if (palette) {
    const part = int(attribute('aPart', 'float').add(0.5));
    col = col.mul(part.equal(0).select(vec3(1), textureLoad(tex, ivec2(part.add(palette - 1), row())).rgb));
  }
  mat.colorNode = varying(col);
  mat.emissiveNode = diffuseColor.rgb.mul(glow);
  return mat;
}
