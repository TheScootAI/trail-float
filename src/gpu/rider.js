// The riders' own light: src/rider/skin.js riderSkyLight in TSL. docs/features/webgpu-port.md.
import { smoothBias } from './cover.js';
import { Fn, vec3, diffuseColor, materialEmissive, normalWorld, normalView, positionViewDirection } from 'three/tsl';

const SKY = vec3(0.36, 0.52, 0.82);
const DIRT = vec3(0.22, 0.16, 0.09);

/** Clear Light's fill and sheen, on top of the material's own emissive (Bolt's visor). They are light coming in after the
 * lights, not shaded by them, so the emissive sum is where they belong (no character has an occlusion map, which would
 * darken the GLSL's). One node for every material, so characters alike still share a program. */
const skyLight = Fn(() => {
  const up = normalWorld.y.toVar();
  const sky = up.smoothstep(-0.25, 0.85).toVar();
  const fill = SKY.mul(sky).add(DIRT.mul(up.negate().smoothstep(-0.1, 0.8))); // (smoothstep(0.1, -0.8, up): WGSL wants the edges in order)
  const face = normalView.dot(positionViewDirection).saturate().oneMinus();
  const sheen = SKY.mul(sky.mul(sky)).mul(face.mul(face).mul(face).mul(0.11).add(0.012));
  return materialEmissive.add(fill.mul(diffuseColor.rgb.mul(0.55).add(0.012))).add(sheen);
})();

const bias = smoothBias(); // (or a sleeve's folds and the inside of a cuff look the shadow up off the cloth)

/** `mat`: a character's own MeshStandardMaterial, from its file; patched in place (three's conversion keeps a node set on it). */
export function riderSkyLight(mat) {
  mat.emissiveNode = skyLight;
  mat.receivedShadowPositionNode = bias;
}
