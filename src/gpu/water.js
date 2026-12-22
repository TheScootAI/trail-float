// Lakes, streams and rivers (src/world/water.js makeWaterMaterial, Original's branches), in TSL: two layers of ripples,
// the sky mirrored in them with the far bank's dark line under it, the sun's glint, and a body that is clear and green
// over the shallows. The numbers are the GLSL's, whose comments say why. The Water and GreatLakes classes are unchanged:
// the geometry carries `aShore`, metres to the shore, less than 0 in the water. docs/features/webgpu-port.md.
import { NodeMaterial } from 'three/webgpu';
import { Fn, vec2, vec3, vec4, mix, smoothstep, reflect, dot, texture, attribute, positionWorld, cameraPosition } from 'three/tsl';
import { SUN, FOG_SUN, live, owSunScatter } from './atmosphere.js';
import { skyBand } from './sky.js';
import { COLORS, SKY_RISE, shared, makeNoiseTexture } from '../world/env.js';
import { TIME } from '../timeofday.js';

const col3 = (c) => vec3(c.r, c.g, c.b);
let noise = null; // (one for both sheets: it takes a while to work out)

/** @param big a great lake's sheet: calmer, paler far off, with the sun glittering on it */
export function waterMaterial(big) {
  const tNoise = texture((noise ||= makeNoiseTexture(256)));
  const time = live(shared.uTime);
  const drift = (x, y) => vec2(time.mul(x), time.mul(y));
  const ROUGH = big ? 0.15 : 0.26;
  const BANK = big ? [0.006, 0.05] : [0.04, 0.3]; // a big lake's far bank is a thin dark line in it: the rest mirrors the sky
  const mat = new NodeMaterial();
  mat.name = 'ow-water' + (big ? '-big' : '');
  mat.transparent = true;
  mat.depthWrite = false;
  mat.fragmentNode = Fn(() => {
    const shore = attribute('aShore', 'float').negate().toVar(); // (metres into the water)
    // two layers of ripples drifting across each other; a big lake's are a slow broad swell under fine ones
    const p = positionWorld.xz.toVar();
    const a = tNoise.sample(p.mul(big ? 0.019 : 0.043).add(big ? drift(0.006, 0.004) : drift(0.011, 0.007))).rg.toVar();
    const b = tNoise.sample(p.mul(big ? 0.097 : 0.117).sub(big ? drift(0.016, -0.011) : drift(0.019, -0.013))).gb.toVar();
    const slope = a.add(b).sub(1).mul(ROUGH);
    const n = vec3(slope.x, 1, slope.y).normalize().toVar();
    const v = cameraPosition.sub(positionWorld).normalize().toVar();
    const fresnel = dot(n, v).clamp(0, 1).oneMinus().pow(5).mul(0.97).add(0.03).toVar();
    const r = reflect(v.negate(), n).toVar();
    // what the surface mirrors: sky above, the dark line of the far bank near the horizon
    const up = r.y.max(0).toVar();
    const sky = skyBand(mix(col3(COLORS.fog), col3(COLORS.zenith), up.pow(+SKY_RISE)), up).toVar();
    sky.assign(mix(sky, FOG_SUN, owSunScatter(r).mul(up.pow(0.7).mul(0.6).oneMinus())));
    const mirrored = mix(vec3(0.035, 0.07, 0.04), sky, smoothstep(BANK[0], BANK[1], r.y.add(a.x.sub(0.5).mul(BANK[1] * 0.27))));
    const toSun = dot(r, SUN).max(0).toVar();
    const glint = toSun.pow(260).mul(TIME.glint[0]).toVar();
    if (big) {
      // glitter: wavelets catching the sun in a broad path toward it
      const spark = tNoise.sample(p.mul(0.31).add(drift(0.05, -0.035))).a.mul(tNoise.sample(p.mul(0.83).sub(drift(0.07, 0.04))).r);
      glint.addAssign(toSun.pow(24).mul(smoothstep(0.3, 0.5, spark)).mul(TIME.glint[1]));
    }
    // the water itself: clear and green over the shallows, dark where it is deep
    const body = mix(vec3(0.11, 0.17, 0.12), vec3(0.014, 0.05, 0.05), smoothstep(0, 1.1, shore.max(0).mul(0.45)));
    const col = mix(body, mirrored, fresnel).add(col3(COLORS.sun).mul(glint));
    return vec4(col, smoothstep(-0.05, 0.75, shore).mul(fresnel.mul(0.2).add(0.8)));
  })();
  return mat; // (the haze is scene.fogNode's, over whatever a fragmentNode returns)
}
