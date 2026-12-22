// Lakes, streams and rivers (src/world/water.js makeWaterMaterial). NOT PORTED: a flat sheet, see-through at the shore.
// docs/features/webgpu-port.md, package "water".
import { MeshBasicNodeMaterial } from 'three/webgpu';
import { attribute, vec3 } from 'three/tsl';

/** `big`: a great lake's sheet. */
export function waterMaterial(big) {
  const mat = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
  mat.name = 'ow-water' + (big ? '-big' : '');
  mat.colorNode = vec3(0.13, 0.2, 0.22);
  mat.opacityNode = attribute('aShore', 'float').negate().smoothstep(-0.05, 0.75).mul(0.85);
  return mat;
}
