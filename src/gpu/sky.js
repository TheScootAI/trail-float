// The sky dome (src/world/env.js skyFrag, Original's branches), in TSL: haze to zenith, clouds, Clear Light's baked far
// range with two lines of crags before it (LOOK2: one strip of real terrain), the sun.
import { BackSide } from 'three';
import { NodeMaterial } from 'three/webgpu';
import { Fn, If, Loop, float, vec2, vec3, vec4, mix, smoothstep, texture, attribute, varying, atan, sin, dot, dFdx, dFdy, mat3, cameraViewMatrix, cameraProjectionMatrix } from 'three/tsl';
import { SUN, FOG_SUN, rgb, owNoise, owSunScatter, live } from './atmosphere.js';
import { shared, SKY_RISE, SKY_CLEARS, HORIZON } from '../world/env.js';
import { TIME } from '../timeofday.js';
import { CLEAR_LIGHT, LOOK2 } from '../styles.js';

export const fbm = /*@__PURE__*/ Fn(([p0]) => {
  const p = p0.toVar();
  const a = float(0.5).toVar();
  const s = float(0).toVar();
  Loop(5, () => {
    s.addAssign(a.mul(owNoise(p)));
    p.assign(p.mul(2.03).add(11.7));
    a.mulAssign(0.5);
  });
  return s;
}, { p0: 'vec2', return: 'float' });

/** The rose band of a sunset just above the horizon (env.js skyBandGlsl): the sky and the water's mirror of it. */
export const skyBand = (c, h) => (TIME.band ? mix(c, rgb(TIME.band), h.smoothstep(0, 0.035).mul(h.mul(-9).exp()).mul(0.9)) : c);

/** LOOK2: the open sky in a direction `d`, clouds and ranges aside, `fog` the haze's colour (env.js skyAirGlsl, SKY_CLEARS). */
export const skyAir = /*@__PURE__*/ Fn(([d, fog]) => {
  const h = d.y.max(0).toVar();
  const c = skyBand(mix(fog, rgb(TIME.zenith), h.pow(+SKY_RISE).mul(h.smoothstep(0, SKY_CLEARS))), h);
  return mix(c, FOG_SUN, owSunScatter(d).mul(h.pow(0.7).mul(0.6).oneMinus()));
}, { d: 'vec3', fog: 'vec3', return: 'vec3' });

/**
 * LOOK2: what lies at a texel `land` of the far ranges' strip in the direction `d`, lit and in its `haze`, and how much of it there is
 * (env.js farLandGlsl, which says why): the sky's and the water's mirror's. `scatter`: owSunScatter(d).
 */
export const farLand = (land, d, haze, scatter) => {
  const H = HORIZON;
  const lie = mix(mix(mix(rgb(H.forest), rgb(H.grass), land.g.smoothstep(0, 0.4)), rgb(H.rock), land.g.smoothstep(0.4, 0.62)), rgb(H.snow), land.g.smoothstep(0.62, 1));
  const light = rgb(H.dark).mul(land.r.mul(0.9).add(0.5)).add(rgb(H.lit).mul(land.r.mul(d.dot(SUN).max(0).pow(4).mul(-0.55).add(1))));
  // (never crisper than a treeline that reaches as high: env.js HORIZON.air)
  const air = live(shared.uAir).mul(H.air).div(d.y.max(0.01)).toVar();
  const veil = land.b.oneMinus().mul(air.mul(air).mul(air).mul(TIME.hazeSun > 0 ? scatter.mul(TIME.hazeSun).add(1) : 1).negate().exp()).oneMinus();
  return vec4(mix(lie.mul(light), haze, veil), land.a.mul(d.y.smoothstep(H.rows[0] + 0.002, 0.03)));
};

/** `ranges`: Clear Light's far range (a clear texel until main.js puts ranges.webp in material.uniforms.tRanges.value). */
export function skyMaterial(ranges) {
  const T = TIME;
  const tRanges = texture(ranges);
  const sun = rgb(T.sun);
  const mat = new NodeMaterial();
  mat.name = 'ow-sky';
  const dirV = varying(attribute('position', 'vec3'), 'owDir');
  mat.vertexNode = Fn(() => {
    const p = cameraProjectionMatrix.mul(vec4(mat3(cameraViewMatrix).mul(attribute('position', 'vec3')), 1)).toVar();
    return vec4(p.xy, p.w, p.w); // (at the far plane)
  })();
  mat.fragmentNode = Fn(() => {
    const d = dirV.normalize().toVar();
    const h = d.y.max(0).toVar();
    const fog = rgb(T.fog);
    const col = (LOOK2 ? skyAir(d, fog) : skyBand(mix(fog, rgb(T.zenith), h.pow(+SKY_RISE)), h)).toVar();
    const sd = d.dot(SUN).max(0).toVar();
    // same inscatter term as the fog so horizon and fogged geometry match
    const scatter = owSunScatter(d).toVar();
    if (!LOOK2) col.assign(mix(col, FOG_SUN, scatter.mul(h.pow(0.7).mul(0.6).oneMinus())));
    If(d.y.greaterThan(0.02), () => {
      const cp = d.xz.div(d.y.add(0.12)).mul(1.6).add(vec2(live(shared.uTime).mul(0.006), live(shared.uTime).mul(0.002)));
      const c = fbm(cp).toVar();
      const cov = c.smoothstep(0.5, 0.78).mul(d.y.smoothstep(0.02, 0.22));
      const cc = mix(rgb(T.clouds[0]), rgb(T.clouds[1]), c.smoothstep(0.5, 0.9).mul(sd.mul(0.5).add(0.5)));
      col.assign(mix(col, cc, cov.mul(0.85)));
    });
    // the far ranges
    const az = atan(d.x, d.z).toVar();
    const haze = mix(fog, FOG_SUN, scatter).toVar();
    const rise = d.y.smoothstep(-0.004, 0.03).toVar();
    const disc = sun.mul(sd.smoothstep(0.9993, 0.9997)).mul(T.disc[0]);
    const glow = sun.mul(sd.pow(180).mul(T.disc[1]).add(sd.pow(24).mul(T.disc[2])));
    if (T.discBehindHills) col.addAssign(disc);
    const hills = rgb(T.ranges);
    if (LOOK2) {
      const H = HORIZON;
      const uv = vec2(az.mul(0.15915494).add(0.5), d.y.sub(H.rows[0]).div(H.rows[1] - H.rows[0])).toVar();
      const da = vec2(d.z, d.x.negate()).mul(0.15915494).div(dot(d.xz, d.xz).max(0.001)).toVar();
      const land = tRanges.sample(uv).grad(vec2(dot(da, dFdx(d.xz)), dFdx(uv.y)), vec2(dot(da, dFdy(d.xz)), dFdy(uv.y))).toVar();
      const far = farLand(land, d, haze, scatter).toVar();
      col.assign(mix(col, far.rgb, far.a));
    } else if (CLEAR_LIGHT) {
      // (gradients from the view direction, not from atan across its wrap: no seam)
      const uv = vec2(az.mul(0.15915494).add(0.146), h.div(0.255)).toVar();
      const da = vec2(d.z, d.x.negate()).mul(0.15915494).div(dot(d.xz, d.xz).max(0.001)).toVar();
      const rock = tRanges.sample(uv).grad(vec2(dot(da, dFdx(d.xz)), dFdx(uv.y)), vec2(dot(da, dFdy(d.xz)), dFdy(uv.y))).toVar();
      const shale = hills.mul(rock.r.mul(0.65).add(0.61)).add(sun.mul(rock.r.mul(0.085)));
      const snow = mix(rgb(T.clouds[0]).mul(0.68), rgb(T.clouds[1]), rock.r);
      const clearAir = h.smoothstep(0, 0.17).mul(rock.b.mul(-0.32).add(0.85));
      col.assign(mix(col, mix(haze, mix(shale, snow, rock.g), clearAir), rock.a.mul(rise)));
    }
    for (let i = LOOK2 ? 3 : CLEAR_LIGHT ? 1 : 0; i < 3; i++) {
      const wave = sin(az.mul(3 + i).add(1.3 + i * 2.1)).mul(0.5).add(sin(az.mul(7 + i * 2).add(4 + i)).mul(0.3)).add(sin(az.mul(13 + i * 5).add(0.7 * i)).mul(0.2));
      const line = wave.mul(0.042 - i * 0.009).add(0.125 - i * 0.036).toVar();
      if (CLEAR_LIGHT) {
        line.mulAssign(1.26 - 0.12 * i);
        line.addAssign(sin(az.mul(23).add(i)).add(sin(az.mul(51).add(i * 5)).mul(0.48)).add(sin(az.mul(117)).mul(0.22)).mul(0.018 - 0.004 * i));
        const under = smoothstep(line.sub(0.0015), line.add(0.0015), d.y).oneMinus();
        const ridge = smoothstep(-0.01, line, d.y);
        col.assign(mix(col, mix(haze, hills, ridge.mul(0.73).add(0.27).mul(0.32 + i * 0.19)), under.mul(rise)));
      } else {
        const under = smoothstep(line.sub(0.0035), line.add(0.0035), d.y).oneMinus();
        col.assign(mix(col, mix(haze, hills, rise.mul(0.3 + i * 0.17)), under));
      }
    }
    if (!T.discBehindHills) col.addAssign(disc);
    col.addAssign(glow);
    return vec4(col, 1);
  })();
  mat.side = BackSide;
  mat.depthWrite = false;
  mat.fog = false;
  mat.uniforms = { tRanges }; // (a texture node's .value takes a texture, as a uniform's did)
  return mat;
}
