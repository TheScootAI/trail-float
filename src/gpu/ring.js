// The ring world's two materials (src/world/ringworld.js), in TSL: the band's picture and the planet's, laid over the sky dome with
// the dome's own clouds and far ranges before them.
import { NodeMaterial } from 'three/webgpu';
import { Fn, float, vec2, vec3, vec4, mat3, texture, attribute, varying, atan, dot, dFdx, dFdy, cameraViewMatrix, cameraProjectionMatrix } from 'three/tsl';
import { live, rgb } from './atmosphere.js';
import { fbm } from './sky.js';
import { shared, HORIZON } from '../world/env.js';
import { FADE_UP } from '../world/ringplan.js';
import { LIGHT, DISC, CLOUDS, RANGES_BEFORE } from '../world/ringworld.js';

/** `ranges` the sky's own node of the far ranges' strip (sky.js), `share` { value } how much of it is there. */
export function ringMaterial(map, ranges, disc, share) {
  const mat = new NodeMaterial();
  const dirV = varying(attribute('position', 'vec3'), 'owDir');
  const uvV = varying(attribute('uv', 'vec2'), 'owRingUv');
  const acrossV = varying(attribute('aAcross', 'float'), 'owAcross');
  mat.vertexNode = Fn(() => {
    const p = cameraProjectionMatrix.mul(vec4(mat3(cameraViewMatrix).mul(attribute('position', 'vec3')), 1)).toVar();
    return vec4(p.xy, p.w, p.w); // (at the far plane)
  })();
  mat.fragmentNode = Fn(() => {
    const d = dirV.normalize().toVar();
    const pic = texture(map).sample(uvV).toVar();
    const light = pic.rgb.pow(vec3(2.2)).mul(LIGHT).toVar();
    const time = live(shared.uTime);
    const c = fbm(d.xz.div(d.y.add(0.12)).mul(1.6).add(vec2(time.mul(0.006), time.mul(0.002))));
    const cloud = c.smoothstep(0.5, 0.78).mul(d.y.smoothstep(0.02, 0.22)).toVar();
    const H = HORIZON;
    const uv = vec2(atan(d.x, d.z).mul(0.15915494).add(0.5), d.y.sub(H.rows[0]).div(H.rows[1] - H.rows[0])).toVar();
    const da = vec2(d.z, d.x.negate()).mul(0.15915494).div(dot(d.xz, d.xz).max(0.001)).toVar();
    const land = ranges.sample(uv).grad(vec2(dot(da, dFdx(d.xz)), dFdx(uv.y)), vec2(dot(da, dFdy(d.xz)), dFdy(uv.y))).a.toVar();
    const k = float(live(share)).toVar();
    if (disc) {
      k.mulAssign(cloud.mul(CLOUDS[1]).oneMinus().mul(land.oneMinus()).mul(d.y.smoothstep(0, 0.06)));
      light.mulAssign(rgb(DISC.tint).mul(float(-DISC.air).div(d.y.max(0.02)).exp()));
      return vec4(light.mul(k), dot(light, vec3(0.6)).clamp(0, 1).mul(DISC.hides).mul(k));
    }
    k.mulAssign(cloud.mul(CLOUDS[0]).oneMinus().mul(land.mul(acrossV.abs().smoothstep(RANGES_BEFORE[0], RANGES_BEFORE[1])).oneMinus()).mul(d.y.smoothstep(FADE_UP[0], FADE_UP[1]).oneMinus()));
    return vec4(light, 1).mul(pic.a.mul(k));
  })();
  return mat;
}
