// The air every ported material shares, in TSL: noise, the sun in the haze, the canopy dapple and the fog. The same
// numbers as src/world/env.js ATMOSPHERE_GLSL and installShaderPatches (the reference until the port is done): change
// both. docs/features/webgpu-port.md.
import { Fn, float, mix, vec2, vec3, vec4, uniform, reference, renderGroup, output, positionView, positionWorld, cameraPosition } from 'three/tsl';
import { sunDir, COLORS, DAPPLE_DEEPEN } from '../world/env.js';
import { TIME } from '../timeofday.js';

const col3 = (c) => vec3(c.r, c.g, c.b);
/** A plain [r, g, b] array as a node. */
export const rgb = (c) => vec3(c[0], c[1], c[2]);
export const SUN = vec3(sunDir.x, sunDir.y, sunDir.z);
export const FOG_SUN = col3(COLORS.fogSun);

const lives = new WeakMap();
/**
 * A game uniform holder ({ value }, env.js `shared` and its like) as a node, read again once a render: what the game writes
 * into it needs no change. One node per holder, so materials that share the holder share the uniform.
 */
export function live(holder) {
  let n = lives.get(holder);
  if (!n) lives.set(holder, (n = uniform(holder.value).setGroup(renderGroup).onRenderUpdate(() => holder.value)));
  return n;
}
/**
 * A uniform that differs from material to material (a prototype's height, a layer's range) but not in the shader: read from
 * `mesh.material.ow[name].value` for each object drawn, in the colour pass and the shadow pass alike. `mat.ow` is the bag of
 * holders the GLSL builder put in shader.uniforms. Materials built of the same nodes then share one program.
 */
const bags = new Map();
export function perMaterial(name, type) {
  const key = name + type;
  if (!bags.has(key)) bags.set(key, reference(`material.ow.${name}.value`, type));
  return bags.get(key);
}
/**
 * The drawn object's own material's texture (`map`, `normalMap`), in the shadow pass too: there three's materialReference looks
 * at the shadow material, finds none and the build fails. Shared by every material of a family, as perMaterial is.
 */
export const ownMap = (name = 'map') => {
  if (!bags.has(name)) bags.set(name, reference('material.' + name, 'texture'));
  return bags.get(name);
};

export const owHash = /*@__PURE__*/ Fn(([p]) => {
  const p3 = p.xyx.mul(0.1031).fract().toVar();
  p3.addAssign(p3.dot(p3.yzx.add(33.33)));
  return p3.x.add(p3.y).mul(p3.z).fract();
}, { p: 'vec2', return: 'float' });

export const owNoise = /*@__PURE__*/ Fn(([p]) => {
  const i = p.floor().toVar();
  const f = p.fract().toVar();
  f.assign(f.mul(f).mul(f.mul(-2).add(3)));
  return mix(mix(owHash(i), owHash(i.add(vec2(1, 0))), f.x), mix(owHash(i.add(vec2(0, 1))), owHash(i.add(vec2(1, 1))), f.x), f.y);
}, { p: 'vec2', return: 'float' });

/** How strongly the sun lights the haze in a direction (unit, from the eye). */
export const owSunScatter = (dir) => dir.dot(SUN).max(0).pow(TIME.scatter[0]).mul(TIME.scatter[1]);

/** The sun through the canopy at a world point, 0..1: what stands in for shadows past the shadow map. `open` 0..1: the ground's openness (a low sun only). */
export function owCanopyShade(p, open = null) {
  const q = p.xz.sub(vec2(sunDir.x / sunDir.y, sunDir.z / sunDir.y).mul(p.y)).mul(0.13).toVar();
  const n = owNoise(q).mul(0.62).add(owNoise(q.mul(2.9).add(7.3)).mul(0.38));
  if (!(DAPPLE_DEEPEN > 0) || !open) return n.smoothstep(0.5, 0.74);
  const shut = float(open).oneMinus();
  return n.smoothstep(shut.mul(DAPPLE_DEEPEN).add(0.5), shut.mul(DAPPLE_DEEPEN * 0.7).add(0.74));
}

/** How far the haze has closed over a point `depth` m in front of the eye, and its colour toward it. `density` a node. */
export function owFog(density, colour, depth, world) {
  const toward = owSunScatter(world.sub(cameraPosition).normalize()).toVar();
  let e = density.mul(density).mul(depth).mul(depth);
  if (TIME.hazeSun > 0) e = e.mul(toward.mul(TIME.hazeSun).add(1));
  return { amount: e.negate().exp().oneMinus(), colour: mix(colour, FOG_SUN, toward) };
}

let fogDensity, fogColour;
/** The scene's fog for every material at once (scene.fogNode beats scene.fog), reading scene.fog's own colour and density. */
export function installFog(scene) {
  fogDensity = uniform(0).setGroup(renderGroup).onRenderUpdate(() => scene.fog.density);
  fogColour = uniform(scene.fog.color).setGroup(renderGroup);
  scene.fogNode = Fn(() => {
    const f = owFog(fogDensity, fogColour, positionView.z.negate(), positionWorld);
    return vec4(mix(output.rgb, f.colour, f.amount), output.a);
  })();
}
/** The scene's fog density and colour as nodes (the landmarks' own thinner fog). After installFog. */
export const sceneFog = () => ({ density: fogDensity, colour: fogColour });
