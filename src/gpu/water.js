// Lakes, streams and rivers (src/world/water.js makeWaterMaterial, Original's branches), in TSL: two layers of ripples,
// the sky mirrored in them with the far bank's dark line under it, the sun's glint, and a body that is clear and green
// over the shallows. The numbers are the GLSL's, whose comments say why. The Water and GreatLakes classes are unchanged:
// the geometry carries `aShore`, metres to the shore, less than 0 in the water (LOOK2: less the metres of water over the
// bed). docs/features/webgpu-port.md.
import { NodeMaterial } from 'three/webgpu';
import { Fn, If, float, sin, vec2, vec3, vec4, mix, smoothstep, reflect, dot, atan, texture, attribute, positionWorld, cameraPosition } from 'three/tsl';
import { SUN, FOG_SUN, rgb, live, owSunScatter, owFog, sceneFog } from './atmosphere.js';
import { skyBand } from './sky.js';
import { COLORS, SKY_RISE, HORIZON, shared, makeNoiseTexture } from '../world/env.js';
import { TIME } from '../timeofday.js';
import { LOOK2 } from '../styles.js';
import { WATER, farRange } from '../world/water.js';
import { mirror, rippleTexture, RIPPLE_RANGE, MW, MH, GAP_ROWS, MIRROR_SPAN, KNEE, TOP } from '../world/watermirror.js';

const col3 = (c) => vec3(c.r, c.g, c.b);
let noise = null; // (one for both sheets: it takes a while to work out)

/** @param big a great lake's sheet: calmer, paler far off, with the sun glittering on it */
export function waterMaterial(big) {
  if (LOOK2) return mirrorWater(big ? WATER.big : WATER.small, big ? '-big' : '');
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

/** The wet band and the line of foam on a ford's slabs (src/world/water.js makeWash). `level`: { value }, the water's; gone by `reach` m. */
export function washMaterial(level, reach) {
  const tNoise = texture((noise ||= makeNoiseTexture(256)));
  const time = live(shared.uTime);
  const mat = new NodeMaterial();
  mat.name = 'ow-wash';
  mat.transparent = true;
  mat.depthWrite = false;
  mat.polygonOffset = true;
  mat.polygonOffsetFactor = -1;
  mat.polygonOffsetUnits = -4;
  mat.fragmentNode = Fn(() => {
    const over = positionWorld.y.sub(live(level)).toVar();
    const nz = tNoise.sample(positionWorld.xz.mul(0.73)).toVar();
    const wet = over.add(nz.r.sub(0.5).mul(0.05)).smoothstep(0.015, 0.075).oneMinus();
    const lap = over.sub(0.004).sub(sin(time.mul(2.1).add(nz.b.mul(14))).mul(0.006));
    const foam = lap.abs().smoothstep(0.002, 0.011).oneMinus().mul(tNoise.sample(positionWorld.xz.mul(0.41).add(vec2(time.mul(0.02), 0))).g.smoothstep(0.48, 0.62)).toVar();
    const seen = over.smoothstep(-0.012, -0.004).mul(positionWorld.distance(cameraPosition).smoothstep(reach * 0.6, reach).oneMinus());
    return vec4(mix(vec3(0.006, 0.007, 0.007), rgb(WATER.foam), foam), wet.mul(0.6).max(foam.mul(0.6)).mul(seen));
  })();
  return mat;
}

/** LOOK2's water (src/world/water.js makeMirrorWater, whose comments say why): `W` its numbers. */
function mirrorWater(W, name) {
  const tNoise = texture((noise ||= makeNoiseTexture(256)));
  const tRipple = texture(rippleTexture());
  const tMirror = texture(mirror.texture);
  const uMirror = live(mirror.view);
  const time = live(shared.uTime);
  const tFar = texture(farRange.value).onRenderUpdate(() => farRange.value); // (main.js hands it over)
  const ROWS = MH + GAP_ROWS;
  const row = (s, rows) => s.div(s.add(KNEE)).mul(TOP * rows).clamp(0.5, rows - 0.5);
  const across = (a) => a.div(MIRROR_SPAN).add(0.5 / MW);
  const picture = (a, s) => tMirror.sample(vec2(across(a), row(s, MH).div(ROWS))).level(0);
  const mat = new NodeMaterial();
  mat.name = 'ow-water2' + name;
  mat.transparent = true;
  mat.depthWrite = false;
  mat.fragmentNode = Fn(() => {
    const depth = attribute('aShore', 'float').negate().toVar(); // (metres of water over the bed)
    const p = positionWorld.xz.toVar();
    const toEye = cameraPosition.sub(positionWorld).toVar();
    const dist = toEye.length().toVar();
    const v = toEye.div(dist).toVar();
    const still = v.y.max(0.002).div(v.xz.length().max(0.001)).toVar();
    const gust = tNoise.sample(p.mul(0.0137).add(vec2(time.mul(0.0023), time.mul(0.0011)))).r.smoothstep(0.3, 0.7).mul(1.25).add(0.2);
    // the waves a pixel here can show, and the rest of them
    const pix = dist.mul(0.0022).div(v.y.max(0.01)).toVar();
    const lost = pix.mul(pix).div(pix.mul(pix).add(0.06)).toVar();
    const q = vec2(p.y.mul(0.93).add(p.x.mul(0.367)), p.x.mul(0.93).sub(p.y.mul(0.367))).toVar(); // (along the wind, across it)
    const drift = (i) => vec2(time.mul(W.drift[i] / W.tiles[i]), 0);
    const a0 = tRipple.sample(q.mul(1 / W.tiles[0]).add(drift(0))).bias(1.2).rg.sub(0.5).toVar();
    const b = tRipple.sample(vec2(q.x.mul(0.8).add(q.y.mul(0.6)), q.y.mul(0.8).sub(q.x.mul(0.6))).mul(1 / W.tiles[1]).add(drift(1))).bias(1.2).rg.sub(0.5).toVar();
    const spread = gust.mul(W.spread).toVar();
    const a = a0.mul(0.8).add(vec2(b.x.mul(0.8).sub(b.y.mul(0.6)), b.y.mul(0.8).add(b.x.mul(0.6))).mul(0.6)).mul(2 * RIPPLE_RANGE).mul(spread).mul(lost.mul(-0.8).add(1)).toVar();
    const n = vec3(a.x.mul(0.367).add(a.y.mul(0.93)), 1, a.x.mul(0.93).sub(a.y.mul(0.367))).normalize().toVar();
    const face = dot(n, v).max(0.02).toVar();
    const rough = spread.mul(lost).toVar();
    const fresnel = face.oneMinus().pow(rough.mul(-13).add(5)).mul(0.98).div(rough.pow(1.5).mul(22.7).add(1)).add(0.02).toVar();
    const r = reflect(v.negate(), n).toVar();
    // the slope of what is mirrored
    const turned = r.y.div(r.xz.length().max(0.001)).toVar();
    const rise = turned.mul(turned).add(rough.mul(rough).mul(1.7)).sqrt().toVar();
    const up = rise.div(rise.mul(rise).add(1).sqrt()).toVar();
    const level = vec3(r.x, 0, r.z).normalize().toVar();
    const sky = skyBand(mix(col3(COLORS.fog), col3(COLORS.zenith), up.pow(+SKY_RISE)), up).toVar();
    const scatter = owSunScatter(vec3(level.x, rise, level.z).normalize()).toVar();
    sky.assign(mix(sky, FOG_SUN, scatter.mul(up.pow(0.7).mul(0.6).oneMinus())));
    // the far mountains in it (sky.js)
    const H = HORIZON;
    If(up.lessThan(H.rows[1]), () => {
      const land = tFar.sample(vec2(atan(r.x, r.z).mul(0.15915494).add(0.5), up.sub(H.rows[0]).div(H.rows[1] - H.rows[0]))).level(rough.mul(1100).add(still.mul(14)).add(6).log2()).toVar();
      const lie = mix(mix(mix(rgb(H.forest), rgb(H.grass), land.g.smoothstep(0, 0.4)), rgb(H.rock), land.g.smoothstep(0.4, 0.62)), rgb(H.snow), land.g.smoothstep(0.62, 1));
      const light = rgb(H.dark).mul(land.r.mul(0.9).add(0.5)).add(rgb(H.lit).mul(land.r));
      sky.assign(mix(sky, mix(lie.mul(light), mix(col3(COLORS.fog), FOG_SUN, scatter), land.b), land.a));
    });
    // the trees and banks round it
    const dir = atan(r.x, r.z).sub(uMirror.z).toVar();
    dir.subAssign(dir.mul(0.15915494).floor().mul(6.2831853));
    const near = tMirror.sample(vec2(across(dir), row(still, GAP_ROWS).add(MH).div(ROWS))).level(0).r.toVar();
    const gap = near.oneMinus().toVar();
    const foot = still.mul(near).toVar();
    const at = still.add(turned.sub(still).mul(gap)).sub(foot).toVar();
    const smear = rough.mul(WATER.blur).add(still.mul(0.03)).add(0.006).mul(gap).toVar();
    const wide = still.mul(0.02).add(rough.mul(0.05)).add(0.002).toVar();
    const seen = vec4(0).toVar();
    for (const [k, w, x] of WATER.taps) seen.addAssign(picture(dir.add(wide.mul(x)), foot.add(at.add(smear.mul(k)).abs())).mul(w));
    const root = seen.rgb.div(seen.a.max(0.004)).toVar();
    // (painted in the haze of the whole way to it: less the haze from here to the eye, which the fog adds to all of it)
    const { density, colour } = sceneFog();
    const air = owFog(density, colour, dist, positionWorld);
    const clearAir = air.amount.oneMinus().toVar();
    const thing = root.mul(root).sub(air.colour.mul(air.amount)).max(0).div(clearAir.max(0.05));
    const mirrored = mix(sky, thing, seen.a);
    // the sun on it: a patch of sparks
    const glint = float(0).toVar();
    If(dot(r, SUN).greaterThan(0.95), () => {
      const f = tRipple.sample(q.mul(1.13).sub(vec2(time.mul(0.21), 0))).level(pix.mul(290).log2().max(0)).rg.sub(0.5).mul(2 * RIPPLE_RANGE).mul(spread).toVar();
      glint.assign(dot(r.add(vec3(f.x, 0, f.y).mul(2)).normalize(), SUN).max(0).pow(2200).mul(TIME.glint[0] * 1.6).mul(seen.a.oneMinus()));
    });
    // through it: the bed, as far as the water is clear, then the water's own colour
    const clear = depth.max(0).mul(-W.clear).mul(face.mul(face).oneMinus().mul(-0.5627).add(1).inverseSqrt().add(1)).exp().toVar();
    const alpha = fresnel.oneMinus().mul(clear).oneMinus().toVar();
    const col = fresnel.mul(mirrored).add(fresnel.oneMinus().mul(clear.oneMinus()).mul(rgb(WATER.body))).add(col3(COLORS.sun).mul(glint)).div(alpha);
    return vec4(col, alpha.mul(depth.smoothstep(-0.14, -0.02)));
  })();
  return mat;
}
