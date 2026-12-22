// Masts and turbines seen from kilometres off (src/world/landmarks.js patchFarFog, LIGHT_VERT, LIGHT_FRAG), in TSL: steel
// that rises out of the haze, and the warning lights on it. docs/features/webgpu-port.md.
import { NodeMaterial } from 'three/webgpu';
import { Fn, If, Discard, vec3, vec4, mix, smoothstep, output, uniform, attribute, varyingProperty, positionView, positionWorld, cameraPosition } from 'three/tsl';
import { live, owFog, sceneFog } from './atmosphere.js';
import { skyAir } from './sky.js';
import { LOOK2 } from '../styles.js';
import { quads, atPoint, onPoint, pointView } from './particles.js';
import { shared } from '../world/env.js';

/** The steel and the wires: they outlast the haze high up. `far` the density of the thin haze there; `rise`: landmarks.js RISE. */
export function farFog(mat, far, rise) {
  mat.fog = false; // (its own, here)
  mat.outputNode = Fn(() => {
    const { density, colour } = sceneFog();
    const depth = positionView.z.negate();
    const near = owFog(density, colour, depth, positionWorld);
    if (LOOK2) {
      // (landmarks.js RISE: clear of the haze only where it stands higher in the view than the hazed treetops before it)
      const to = positionWorld.sub(cameraPosition).normalize().toVar();
      const reach = depth.mul(+(far * rise.thin).toFixed(6)).pow(3).negate().exp().oneMinus();
      const share = near.amount.toVar();
      return vec4(mix(output.rgb, mix(near.colour, skyAir(to, colour), to.y.smoothstep(0.03, 0.1)), mix(share, share.min(reach), to.y.smoothstep(rise.from, rise.to))), output.a);
    }
    const lift = smoothstep(4, 42, positionWorld.y.sub(cameraPosition.y));
    const amount = near.amount.toVar();
    const thin = depth.mul(+far.toFixed(6)).pow(4).negate().exp().oneMinus(); // (a harder edge: clear, then gone)
    return vec4(mix(output.rgb, near.colour, mix(amount, amount.min(thin), lift)), output.a);
  })();
  return mat;
}

/** `density`: how fast a light dims with distance. landmarks.js writes uScale (px a metre at 1 m) and uMinPx. */
export function landmarkLightMaterial(density) {
  const uScale = uniform(400);
  const uMinPx = uniform(3);
  const mat = new NodeMaterial();
  mat.name = 'ow-landmark-light';
  mat.transparent = true;
  mat.depthWrite = false;
  mat.fog = false;
  const lit = varyingProperty('float', 'owLit');
  const fade = varyingProperty('float', 'owFade');
  mat.vertexNode = Fn(() => {
    const blink = attribute('aBlink', 'vec3'); // period (s), phase, share of it lit
    const dist = pointView.z.negate().toVar();
    const t = live(shared.uTime).div(blink.x).add(blink.y).fract().toVar();
    const on = smoothstep(0, 0.06, t).mul(smoothstep(blink.z, blink.z.add(0.12), t).oneMinus()).toVar();
    lit.assign(on.mul(0.7).add(0.3));
    const k = dist.mul(+density.toFixed(6)).toVar();
    fade.assign(k.mul(k).negate().exp());
    return atPoint(pointView, uMinPx.mul(on.mul(0.25).add(0.75)).max(attribute('aSize', 'float').mul(uScale).div(dist)));
  })();
  mat.fragmentNode = Fn(() => {
    const r = onPoint.sub(0.5).length().mul(2).toVar();
    const core = smoothstep(0.35, 0.8, r).oneMinus().toVar();
    const glow = smoothstep(0, 1, r).oneMinus().toVar();
    const a = core.add(glow.mul(glow).mul(0.5)).mul(lit).mul(fade).toVar();
    If(a.lessThan(0.01), () => {
      Discard();
    });
    return vec4(mix(vec3(0.9, 0.03, 0.01), vec3(1.9, 0.14, 0.07), core.mul(lit)), a.min(1));
  })();
  mat.uniforms = { uScale, uMinPx };
  return mat;
}
/** `geo`: position, aBlink (period, phase, share lit), aSize. */
export const sprites = quads;
