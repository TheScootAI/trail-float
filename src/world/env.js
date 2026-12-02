// Atmosphere: sun, sky dome, fog, shadow rig, and a handful of global shader-chunk
// patches that give every built-in material (terrain, bark, leaves, board, rider):
//   * sun-tinted distance fog that melts seamlessly into the sky,
//   * a soft fade from real shadow-mapped shade to a cheap procedural "canopy dapple"
//     beyond the shadow map's reach, so the distant forest floor doesn't glow.

import * as THREE from 'three';
import { hillView, lakeOpen, relief, groundHeight, openness } from './land.js';
import { vistaView, rollView } from './vistaplan.js';
import { damp, smoothstep } from '../util.js';
import { TIME, STYLE, ART, JOURNEY } from '../timeofday.js';

const HAZE_LIFT = 0.42; // how much of the haze is left behind at the top of a mountain
const LAKE_LIFT = 0.36; // ... and beside a great lake: open water is what there is to see there, 150 m and more of it
const VISTA_LIFT = 0.55; // ... and up on a vista (vistaplan.js): the trail in the valley below is 200 to 500 m off (docs/features/vista.md)
const ROLL_LIFT = 0.85; // ... and in a long view (vistaplan.js rollView): the trail is seen out to a kilometre and more, the ground drawn to 1500 m (docs/features/vista.md, "Long views")
const HILL_LIFT = HAZE_LIFT; // ... and out on a grand hill (land.js hillView), as on a mountain top: its face is 250 m long, and the haze had all but hidden its far end

export const glv = (v) => `vec3(${v.x.toFixed(5)}, ${v.y.toFixed(5)}, ${v.z.toFixed(5)})`;
/** A plain [r, g, b] array as written by hand: vec3(1.0, 0.9, 0.72). */
export const glcs = (c) => `vec3(${c.map((n) => (Number.isInteger(n) ? n.toFixed(1) : String(n))).join(', ')})`;
export const glc = (c) => `vec3(${c.r.toFixed(5)}, ${c.g.toFixed(5)}, ${c.b.toFixed(5)})`;

// The light comes from the time of day (timeofday.js: day, or a sunset), decided at boot.
const SUN_ELEVATION = THREE.MathUtils.degToRad(TIME.sunElevation);
const SUN_AZIMUTH = THREE.MathUtils.degToRad(TIME.sunAzimuth); // measured from +z toward +x
export const sunDir = new THREE.Vector3(
  Math.sin(SUN_AZIMUTH) * Math.cos(SUN_ELEVATION),
  Math.sin(SUN_ELEVATION),
  Math.cos(SUN_AZIMUTH) * Math.cos(SUN_ELEVATION),
).normalize();

// All colours are linear-sRGB working-space values.
const col = (c) => new THREE.Color(c[0], c[1], c[2]);
export const COLORS = {
  sun: col(TIME.sun),
  fog: col(TIME.fog),
  fogSun: col(TIME.fogSun),
  ranges: col(TIME.ranges), // distant hills, before the haze pales them
  zenith: col(TIME.zenith),
  hemiSky: col(TIME.hemiSky),
  hemiGround: col(TIME.hemiGround),
};

export const SUN_INTENSITY = TIME.sunIntensity;
export const HEMI_INTENSITY = TIME.hemiIntensity;

/**
 * The sky's colour for a direction above the horizon, before clouds, hills and the sun's disc:
 * the sky dome and the water's reflection of it both use this. `h` is the height (0 at the
 * horizon), `col` the fog-to-zenith blend so far. A sunset adds a rose band just above the
 * horizon; it is nothing at the horizon itself, where the sky must equal the fog that hides
 * where the forest stops.
 */
/** The exponent of the sky's rise from the horizon's colour to the zenith's (the sky dome and the water's mirror of it). */
export const SKY_RISE = JOURNEY ? 'uJSky.x' : STYLE ? STYLE.skyRise.toFixed(2) : '0.55';
/** The horizon's and the zenith's colours as GLSL (the sky dome and the water's mirror of it): uniforms in the journey. */
export const skyFogGlsl = () => (JOURNEY ? 'uJFog' : glc(COLORS.fog));
export const skyZenithGlsl = () => (JOURNEY ? 'uJZenith' : glc(COLORS.zenith));
export const skyBandGlsl = (c, h) =>
  TIME.band ? /* glsl */ `\n  ${c} = mix(${c}, ${glc(col(TIME.band))}, smoothstep(0.0, 0.035, ${h}) * exp(-${h} * 9.0) * 0.9);` : '';

export const shared = {
  uTime: { value: 0 },
  uWind: { value: new THREE.Vector4(1, 0.35, 0.6, 1.1) }, // dir.x, dir.z, strength, speed
  // The rider pushing through foliage (PUSH_GLSL in trees.js). xyz = where the board is,
  // w = how hard (0 nobody there .. 1 at speed); uWake trails a moment behind so plants
  // stay bent after the rider has passed; uRiderDir is the direction of travel.
  uRider: { value: new THREE.Vector4(0, -1e4, 0, 0) },
  uWake: { value: new THREE.Vector4(0, -1e4, 0, 0) },
  uRiderDir: { value: new THREE.Vector3(0, 0, 1) },
  // where the main camera is, for shaders that run in the shadow pass (where cameraPosition is the light's)
  uEye: { value: new THREE.Vector3() },
  // 0..1 how far into a long view the camera is (vistaplan.js rollView, eased like the haze): the terrain widens the far tread by it
  uFar: { value: 0 },
  // the ink style only (?style=ink; post.js sets it): screen pixels per pixel of the phone held sideways (390 tall)
  uInkPx: { value: 1 },
  // The journey only (?style=journey: the look changes by section; timeofday.js journeyLook, set by Environment.setLook).
  // What a single style bakes into shader text is here a number a section sets: the sky dome's and the water's
  // colours, the ground's washes, how far plants and bark go toward the cartoon's clean colours.
  uJFog: { value: new THREE.Vector3() },
  uJZenith: { value: new THREE.Vector3() },
  uJRanges: { value: new THREE.Vector3() },
  uJCloudLo: { value: new THREE.Vector3() },
  uJCloudHi: { value: new THREE.Vector3() },
  uJSky: { value: new THREE.Vector4(0.55, 0.5, 0.78, 0.85) }, // the sky's rise; the clouds' cover from, to; how much of the sky they may hide
  uJGround: { value: new THREE.Vector4(1, 1.25, 0, 0) }, // the ground photos' footprint (times); bumps; how flat-coloured; more floor grass
  uJGround2: { value: new THREE.Vector4(0, 0, 1, 0) }, // pigment mottle; the tread's pen line; parallax; (plants, bark) the cartoon's colours
  uJWaterA: { value: new THREE.Vector3() }, // the shallows
  uJWaterB: { value: new THREE.Vector3() }, // the deep
  uJWaterC: { value: new THREE.Vector3() }, // the far bank's dark line in the mirror
  uJWater: { value: new THREE.Vector2(0, 1) }, // marbled washes; the most the surface may mirror
};
/** GLSL declarations of the journey's uniforms named in `names` (e.g. ['uJFog', 'uJSky']); '' outside the journey. */
export const journeyPars = (names) => (JOURNEY ? names.map((n) => `uniform ${shared[n].value.isVector4 ? 'vec4' : shared[n].value.isVector2 ? 'vec2' : 'vec3'} ${n};`).join('\n') + '\n' : '');
/** The same uniforms, to spread into a material's (the shared objects themselves: one write reaches every material). */
export const journeyUniforms = (names) => (JOURNEY ? Object.fromEntries(names.map((n) => [n, shared[n]])) : {});

export const NOISE_GLSL = /* glsl */ `
float owHash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float owNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(owHash(i), owHash(i + vec2(1.0, 0.0)), f.x),
             mix(owHash(i + vec2(0.0, 1.0)), owHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
`;

/**
 * The atmosphere every shader shares: noise, the sun, how strongly the low sun lights
 * the haze, and the canopy dapple that stands in for shadows beyond the shadow map.
 * Built-in materials get it through the patched fog chunk; the sky, the tree impostors
 * and anything else hand-written interpolate it (or include that chunk) so that all of
 * them agree to the last constant.
 */
/**
 * How much less sunlit patch the canopy dapple leaves on forest ground: 0 by day (35 degrees,
 * unchanged), up to 0.2 at a sunset. With the casters picked by where their shadow falls
 * (forest.js, "Pop-in"), real sunset shade covers nearly all of the forest floor round the
 * camera; a dapple as sunny as the day's then showed as a lit ring where real shadows end.
 * Only the terrain says how open it is (owOpen), so meadows keep the day's dapple.
 */
export const DAPPLE_DEEPEN = Math.max(0, 0.2 * Math.min(1, Math.max(0, (35 - TIME.sunElevation) / 26.5)) - TIME.dappleSun);
/** True at a low sun: the terrain then says it is the ground (owGround), for LOW_SUN_GLSL below. */
export const LOW_SUN = TIME.groundLift > 0 || TIME.rim > 0;

// --- The watercolour (timeofday.js STYLE; docs/features/art-styles.md). None of this text exists in the default style.
// Direct light on solid things comes in washes: N.L settles into three flat values with soft (wet) edges between
// them, in every built-in material at once (the Lambert and Standard light chunks call owBandNL). owWash = 0 keeps
// plain Lambert: the terrain sets it (level ground under a 35 degree sun sits right on a step, and a hillside
// would band), and foliage never calls it (its own light, trees.js LEAF_LIGHT_GLSL, is stepped there).
const f2 = (n) => n.toFixed(3);
const WASH_PARS_GLSL = STYLE
  ? /* glsl */ `float owWash = 1.0; // 0: plain Lambert (the terrain)
float owBandNL(float nl) {
  float b = mix(${f2(STYLE.bands[0])}, ${f2(STYLE.bands[1])}, smoothstep(${f2(STYLE.bandEdge[0])}, ${f2(STYLE.bandEdge[1])}, nl));
  b = mix(b, ${f2(STYLE.bands[2])}, smoothstep(${f2(STYLE.bandEdge[2])}, ${f2(STYLE.bandEdge[3])}, nl));
  return mix(nl, b * step(1e-4, nl), owWash);
}
`
  : '';
/** Pigment granulation that stays put in the world (so it does not crawl as the camera moves): `p` a world position. Needs NOISE_GLSL. */
export const washMottleGlsl = (p) => (STYLE ? `(1.0 + ${f2(STYLE.mottle[1] * 2)} * (owNoise(${p}.xz * ${f2(STYLE.mottle[0] * 3.1)} + ${p}.y * ${f2(STYLE.mottle[0] * 2.3)}) - 0.5))` : '1.0');

export const ATMOSPHERE_GLSL =
  NOISE_GLSL +
  /* glsl */ `
const vec3 OW_SUN = ${glv(sunDir)};
const vec3 OW_FOG_SUN = ${glc(COLORS.fogSun)};
float owSunScatter(vec3 dir) {
  return pow(max(dot(dir, OW_SUN), 0.0), ${TIME.scatter[0].toFixed(1)}) * ${TIME.scatter[1].toFixed(2)};
}
${DAPPLE_DEEPEN > 0 ? 'float owOpen = 1.0; // how open the ground being lit is (the terrain sets it; anything else counts as open)\n' : ''}${LOW_SUN ? 'float owGround = 0.0; // 1 on the terrain: level ground takes more of a grazing sun (LOW_SUN_GLSL below)\nfloat owRim = 1.0; // 0 on the terrain and on foliage, which has its own light from behind: no back-light edge\n' : ''}${STYLE ? WASH_PARS_GLSL : ''}float owNoCanopy = 0.0; // 1 where no canopy stands over the ground being lit: a vista's open valley (the terrain sets it, vistaplan.js)
float owCanopyShade(vec3 p) {
  vec2 q = (p.xz - OW_SUN.xz / OW_SUN.y * p.y) * 0.13; // slide along the sun ray to the ground
  float n = owNoise(q) * 0.62 + owNoise(q * 2.9 + 7.3) * 0.38;
  return ${DAPPLE_DEEPEN > 0 ? `smoothstep(0.5 + ${DAPPLE_DEEPEN.toFixed(3)} * (1.0 - owOpen), 0.74 + ${(DAPPLE_DEEPEN * 0.7).toFixed(3)} * (1.0 - owOpen), n)` : STYLE ? `smoothstep(${f2(STYLE.dapple[0])}, ${f2(STYLE.dapple[1])}, n)` : 'smoothstep(0.5, 0.74, n)'};
}
`;

/**
 * The haze is thicker toward a low sun (forward scatter): a factor on the fog's exponent, for the
 * scene's fog chunk and the landmarks' far fog (the one copy). Nothing by day. The sky needs no
 * change: at the horizon it is the colour full fog has.
 */
export const FOG_HAZE_GLSL = TIME.hazeSun > 0 ? ` * (1.0 + ${TIME.hazeSun.toFixed(1)} * owSunScatter(normalize(vWPos - cameraPosition)))` : '';

/**
 * A low sun, after the shadow term (sunset only; the day's text has none of it).
 * Level ground: Lambert gives ground under a sun 10 degrees up a sixth of the light a trunk
 * gets, so the sunlit strips between the long shadows were as dim as the shade. The terrain
 * (owGround 1) takes more, most at grazing angles and nothing new on faces turned away.
 * Everything else: a back-light edge, where the surface turns away from the eye and the eye
 * looks toward the sun (riders, boards, trunks, rocks, crowns), in the sun's own colour.
 */
const LOW_SUN_GLSL =
  (TIME.groundLift > 0
    ? /* glsl */ `
      { float owNL = dot( geometryNormal, directLight.direction );
        directLight.color *= 1.0 + owGround * ${TIME.groundLift.toFixed(1)} * smoothstep( 0.0, 0.08, owNL ) * exp( -5.0 * owNL ); }`
    : '') +
  (TIME.rim > 0
    ? /* glsl */ `
      { float owEdge = 1.0 - saturate( dot( geometryNormal, geometryViewDir ) );
        float owToSun = saturate( dot( -geometryViewDir, directLight.direction ) * 0.6 + 0.4 );
        reflectedLight.directDiffuse += directLight.color * ( material.diffuseColor * 0.6 + 0.4 ) * ( owRim * ${TIME.rim.toFixed(2)} * RECIPROCAL_PI * owEdge * owEdge * owEdge * owToSun * owToSun ); }`
    : '');

// The shadow box is centred SHADOW_LEAD radii ahead of the camera (see Environment.update)
// and real shadows hand over to the canopy dapple across SHADOW_FADE (in radii from the
// camera), which must stay inside that box for everything in view.
const SHADOW_LEAD = 0.5;
const SHADOW_FADE = [0.7, 0.95];

/**
 * How shadows are drawn round the camera, for whoever picks shadow casters (forest.js):
 * real shadows fade into the dapple between `fade[0]` and `fade[1]` metres from the camera, so a
 * caster whose shadow cannot reach `fade[1]` changes nothing on screen and may come and go
 * freely; `cap` is how far up-sun casters are kept at all (the forest's casters thin away over the
 * last 30% of that, see trees.js); `down` is the way shadows fall on the ground (unit
 * x, z) and `tanElev` the sun's slope, so a top h metres above the ground throws h / tanElev.
 */
/**
 * How far up-sun trees may cast (m): the preset's shadowCap times what the time of day asks (1 by
 * day). At a sunset the crowns let light between the trees (TIME.crownShadow), so the ground is
 * patched with sun, and a far caster thinning away at the cap moves the edge of a lit patch near
 * the camera: the pop-in meter went from 16 to 642 px/m on High with the cap at 180 m, and to 58
 * with it at 270 (docs/features/time-of-day.md, "Golden hour"). Only trees tall enough for their
 * shadow to reach are casters out there, so the longer reach costs about 4% more triangles.
 */
export const casterCap = (quality) => quality.shadowCap * TIME.casterCap;

export function shadowPlan(quality) {
  const h = Math.hypot(sunDir.x, sunDir.z) || 1e-6;
  return {
    fade: SHADOW_FADE.map((f) => quality.shadowRadius * f),
    cap: casterCap(quality),
    down: [-sunDir.x / h, -sunDir.z / h],
    tanElev: sunDir.y / h,
  };
}

let patched = false;
/** Must run once, before any material is compiled. */
export function installShaderPatches(quality) {
  if (patched) return;
  patched = true;
  const C = THREE.ShaderChunk;

  // World position varying + the shared atmosphere for every built-in material.
  C.fog_pars_vertex = `varying vec3 vWPos;\n` + C.fog_pars_vertex;
  C.fog_vertex = `vWPos = (mvPosition.xyz - viewMatrix[3].xyz) * mat3(viewMatrix);\n` + C.fog_vertex;
  C.fog_pars_fragment = `varying vec3 vWPos;\n` + ATMOSPHERE_GLSL + C.fog_pars_fragment;

  // Exponential fog tinted toward the sun, matching the sky dome at the horizon.
  C.fog_fragment = /* glsl */ `
#ifdef USE_FOG
  {${STYLE ? `\n#ifndef OW_NO_MOTTLE\n    gl_FragColor.rgb *= ${washMottleGlsl('vWPos')}; // (a define, not a branch: a masked branch is still worked out)\n#endif` : ''}
    float owFog = 1.0 - exp(-fogDensity * fogDensity * vFogDepth * vFogDepth${FOG_HAZE_GLSL});
    vec3 owFogCol = mix(fogColor, OW_FOG_SUN, owSunScatter(normalize(vWPos - cameraPosition)));
    gl_FragColor.rgb = mix(gl_FragColor.rgb, owFogCol, owFog);
  }
#endif
`;

  if (STYLE) {
    // banded light: the direct diffuse term of Lambert and Standard materials
    const dot = 'float dotNL = saturate( dot( geometryNormal, directLight.direction ) );';
    const lam = C.lights_lambert_pars_fragment;
    const phy = C.lights_physical_pars_fragment;
    C.lights_lambert_pars_fragment = lam.replace(dot, dot + ' dotNL = owBandNL( dotNL );');
    C.lights_physical_pars_fragment = phy.replace(dot, dot + ' dotNL = owBandNL( dotNL );');
    if (lam === C.lights_lambert_pars_fragment || phy === C.lights_physical_pars_fragment) console.warn('watercolour patches did not apply (three.js chunk changed?)');
  }

  const fadeStart = (quality.shadowRadius * SHADOW_FADE[0]).toFixed(1);
  const fadeEnd = (quality.shadowRadius * SHADOW_FADE[1]).toFixed(1);
  const before = C.lights_fragment_begin;
  C.lights_fragment_begin = before.replace(
    /directLight\.color \*= \( directLight\.visible && receiveShadow \) \? getShadow\( directionalShadowMap\[ i \],([^;]*?)\) : 1\.0;/,
    // (beyond the fade only the dapple is left: the five shadow-map taps are skipped there, the same
    // picture for less work on most of the far ground and foliage; docs/features/graphics-pass.md)
    (m, args) => /* glsl */ `{
      float owFade = smoothstep(${fadeStart}, ${fadeEnd}, distance(vWPos, cameraPosition));
      float owSh = 1.0;
      if (owFade < 1.0) {
#if defined( OW_FOLIAGE_SHADOW ) && defined( SHADOWMAP_TYPE_PCF )
        // leaves, grass and fronds: one hardware-filtered tap (2 x 2 texels) instead of five; on
        // foliage that sways and is cut out per pixel the soft edge cannot be told apart
        vec4 owC = vDirectionalShadowCoord[ i ];
        owC.xyz /= owC.w;
#ifdef USE_REVERSED_DEPTH_BUFFER
        owC.z -= directionalLightShadow.shadowBias;
#else
        owC.z += directionalLightShadow.shadowBias;
#endif
        if (owC.x >= 0.0 && owC.x <= 1.0 && owC.y >= 0.0 && owC.y <= 1.0 && owC.z <= 1.0) owSh = mix(1.0, texture( directionalShadowMap[ i ], owC.xyz ), directionalLightShadow.shadowIntensity);
#else
        owSh = getShadow( directionalShadowMap[ i ],${args});
#endif${STYLE ? `
        owSh = smoothstep(${f2(STYLE.shadowEdge[0])}, ${f2(STYLE.shadowEdge[1])}, owSh); // the watercolour: a cast shadow is a painted shape with a wet edge, not a gradient` : ''}
      }
      if (owFade > 0.0) owSh = mix(owSh, mix(owCanopyShade(vWPos), 1.0, owNoCanopy), owFade);
      directLight.color *= ( directLight.visible && receiveShadow ) ? owSh : 1.0;${LOW_SUN_GLSL}
    }`,
  );
  if (before === C.lights_fragment_begin) console.warn('shadow fade patch did not apply (three.js chunk changed?)');
}

// ---------------------------------------------------------------------------------

const SKY_VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0);
  gl_Position = p.xyww;
}`;

const DISC = TIME.disc;
const SUN_DISC = `  col += ${glc(COLORS.sun)} * smoothstep(0.9993, 0.9997, sd) * ${DISC[0].toFixed(1)}; // the disc, behind the far hills`;
const SUN_GLOW = `col += ${glc(COLORS.sun)} * (pow(sd, 180.0) * ${DISC[1].toFixed(1)} + pow(sd, 24.0) * ${DISC[2].toFixed(2)}); // its glow, in front of them`;
const SUN_DISC_AND_GLOW = `  col += ${glc(COLORS.sun)} * (smoothstep(0.9993, 0.9997, sd) * ${DISC[0].toFixed(1)} + pow(sd, 180.0) * ${DISC[1].toFixed(1)} + pow(sd, 24.0) * ${DISC[2].toFixed(2)});`;

const SKY_FRAG = /* glsl */ `
precision highp float;
varying vec3 vDir;
uniform float uTime;
${journeyPars(['uJFog', 'uJZenith', 'uJRanges', 'uJCloudLo', 'uJCloudHi', 'uJSky'])}${ATMOSPHERE_GLSL}
float fbm(vec2 p) {
  float a = 0.5, s = 0.0;
  for (int i = 0; i < 5; i++) { s += a * owNoise(p); p = p * 2.03 + 11.7; a *= 0.5; }
  return s;
}
void main() {
  vec3 d = normalize(vDir);
  vec3 sun = OW_SUN;
  float h = max(d.y, 0.0);
  vec3 fogC = ${skyFogGlsl()};
  vec3 zen = ${skyZenithGlsl()};
  vec3 col = mix(fogC, zen, pow(h, ${SKY_RISE}));${skyBandGlsl('col', 'h')}
  float sd = max(dot(d, sun), 0.0);
  // same inscatter term as the fog so horizon and fogged geometry match
  col = mix(col, OW_FOG_SUN, owSunScatter(d) * (1.0 - pow(h, 0.7) * 0.6));
  // clouds
  if (d.y > 0.02) {
    vec2 cp = d.xz / (d.y + 0.12) * 1.6 + vec2(uTime * 0.006, uTime * 0.002);
    float c = fbm(cp);
    float cov = smoothstep(${JOURNEY ? 'uJSky.y' : ART ? ART.cloud[0].toFixed(2) : '0.5'}, ${JOURNEY ? 'uJSky.z' : ART ? ART.cloud[1].toFixed(2) : '0.78'}, c) * smoothstep(0.02, 0.22, d.y);
    vec3 cc = mix(${JOURNEY ? 'uJCloudLo' : glcs(TIME.clouds[0])}, ${JOURNEY ? 'uJCloudHi' : glcs(TIME.clouds[1])}, smoothstep(0.5, 0.9, c) * (0.5 + 0.5 * sd));
    col = mix(col, cc, cov * ${JOURNEY ? 'uJSky.w' : STYLE ? STYLE.cloud.toFixed(2) : '0.85'});
  }
  // Far ranges: three lines of hills beyond anything that is drawn, each paler than the one
  // in front of it. They are what there is to look at from a mountain top, and they give
  // every open horizon (meadow, lake shore) some depth. Whole-number frequencies, so the
  // outline joins up where the bearing wraps round.
  float az = atan(d.x, d.z);
  vec3 haze = mix(fogC, OW_FOG_SUN, owSunScatter(d));
  float rise = smoothstep(-0.004, 0.03, d.y); // the ranges stand in the haze: nothing shows at their feet
${TIME.discBehindHills ? SUN_DISC + '\n' : ''}  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float line = (0.125 - fi * 0.036) + (0.042 - fi * 0.009) * (0.5 * sin(az * (3.0 + fi) + 1.3 + fi * 2.1) + 0.3 * sin(az * (7.0 + fi * 2.0) + 4.0 + fi) + 0.2 * sin(az * (13.0 + fi * 5.0) + 0.7 * fi));
    float under = smoothstep(line + 0.0035, line - 0.0035, d.y);
    col = mix(col, mix(haze, ${JOURNEY ? 'uJRanges' : glc(COLORS.ranges)}, (0.3 + fi * 0.17) * rise), under);
  }
  ${TIME.discBehindHills ? SUN_GLOW : '// sun disc + glow\n' + SUN_DISC_AND_GLOW}
  gl_FragColor = vec4(col, 1.0);
}`;

// --- Golden hour only: sun fans and dust motes (TIME.beams, TIME.motes; neither exists by day) ---
//
// A sun fan is a sheet of lit haze hung across the way to the sun, a fixed distance from the
// camera: shafts radiating from the sun's place in the sky (an angular noise about the sun's
// direction, so the pattern is fixed in the world and does not swim as the camera turns), added
// to the picture. Things nearer than the sheet stand dark against it and the forest beyond glows
// through it; two or three sheets at different distances give the layers. It fades out toward the
// ground under it (base: the sheet would otherwise end in a line where it meets the ground) and
// toward its own edges. Low gets fewer sheets.
//
// With the post chain on (always, but for ?nopost) a sheet is not drawn as a mesh: post.js works
// it out per pixel in the grade (and the bloom's bright pass) from the scene's depth, and a thing
// takes the sheet's light in front of it in proportion to how far through a depth BAND it stands
// (FAN_BAND either side of the sheet's distance). Drawn as a depth-tested plane, everything the
// camera rode past crossed the sheet at once and a branch went from glowing to dark in one frame
// (the owner: "The lighting looks great at sunset but causes the branches to "pop in".  It is like
// they pop out of the sunbeams ."): 9,400 pixels changed a metre ridden at the 9 m sheet on High
// (docs/features/time-of-day.md, "Branches popping out of the beams"). The mesh (two triangles, the
// depth test) is what ?nopost draws, and the reference the post's sheets are checked against.
const FAN_DIST = [9, 22, 48]; // m from the camera toward the sun
const FAN_GAIN = [0.5, 0.75, 1.0];
const FAN_OPEN = 0.75; // how much of a sheet's light is taken away in the open
export const FAN_BAND = 0.35; // a sheet's depth band, a share of its distance either side
const sunSide = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), sunDir).normalize();
const sunUp = new THREE.Vector3().crossVectors(sunDir, sunSide).normalize();
const sunFlat = new THREE.Vector3(sunDir.x, 0, sunDir.z).normalize();
// The sheet's shape, one copy for the mesh and post.js: across the way to the sun, dist from the eye,
// 1.7 times as wide as it is far each side, and from 6 m below the eye to dist * 0.75 + 5 above it.
export const FAN_SHAPE_GLSL = /* glsl */ `
const vec3 OW_FAN_FLAT = ${glv(sunFlat)};
const vec3 OW_FAN_SIDE = ${glv(sunSide)};
float owFanWidth(float dist) { return dist * 1.7; }
float owFanBottom(float dist) { return -6.0; }
float owFanTop(float dist) { return dist * 0.75 + 5.0; }
`;
// One sheet's light where the view direction dir meets it at w (qy: -1 at the sheet's bottom, 1 at
// its top). Needs NOISE_GLSL. One copy for the mesh and post.js.
export const FAN_GLSL = /* glsl */ `
float owFan(vec3 dir, vec3 w, float qy, float seed, float gain, float base, float time) {
  float cs = dot(dir, ${glv(sunDir)});
  float u = dot(dir, ${glv(sunSide)});
  float v = dot(dir, ${glv(sunUp)});
  float r = sqrt(max(1.0 - cs * cs, 0.0));
  vec2 ring = vec2(u, v) / max(r, 1e-4); // the bearing round the sun as a point on a circle: noise along it has no seam
  float t = time * 0.035;
  float n = owNoise(ring * 2.6 + vec2(seed + t, seed - t)) * 0.6 + owNoise(ring * 7.0 + vec2(-seed, seed + t * 1.6)) * 0.4;
  float shaft = smoothstep(0.42, 0.75, n);
  // strongest round the sun, nothing at its very centre (the pattern converges there), and gone 55 degrees
  // from it, inside the sheet's own edge (every sheet's edge is at the same bearing: they would add up to a line)
  float fall = pow(max(cs, 0.0), 2.5) * smoothstep(0.03, 0.2, r) * smoothstep(0.56, 0.8, cs);
  float a = (0.12 + shaft) * fall * gain;
  a *= smoothstep(base + 0.3, base + 3.5, w.y); // nothing where the sheet meets the ground
  a *= 1.0 - smoothstep(0.75, 1.0, qy);
  return a;
}
`;
export const FAN_COLOR = glc(COLORS.fogSun);
const FAN_VERT = /* glsl */ `
uniform float uDist;
varying vec3 vW;
varying vec2 vQ;
${FAN_SHAPE_GLSL}
void main() {
  vQ = position.xy;
  vW = cameraPosition + OW_FAN_FLAT * uDist + OW_FAN_SIDE * (position.x * owFanWidth(uDist)) + vec3(0.0, mix(owFanBottom(uDist), owFanTop(uDist), position.y * 0.5 + 0.5), 0.0);
  gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0);
}`;
const FAN_FRAG = /* glsl */ `
uniform float uTime;
uniform float uBase;
uniform float uSeed;
uniform float uGain;
varying vec3 vW;
varying vec2 vQ;
#include <common>
${NOISE_GLSL}
${FAN_GLSL}
void main() {
  float a = owFan(normalize(vW - cameraPosition), vW, vQ.y, uSeed, uGain, uBase, uTime);
  gl_FragColor = vec4(${FAN_COLOR} * a, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// Motes: dust and pollen in the low light. One Points draw; every mote lives in a box that
// wraps round the camera (so there is no pool to manage), drifts slowly, and shows only where
// the canopy dapple says sun comes through (owCanopyShade slides along the sun's ray, so the
// lit motes line up as shafts) and most when looked at against the light.
const MOTE_BOX = [26, 9, 26];
const MOTE_VERT = /* glsl */ `
uniform float uTime;
uniform float uScale;
attribute vec3 aSeed;
varying float vA;
${ATMOSPHERE_GLSL}
void main() {
  vec3 box = vec3(${MOTE_BOX.map((n) => n.toFixed(1)).join(', ')});
  vec3 drift = vec3(0.11, 0.05 * sin(uTime * 0.3 + aSeed.x * 40.0) - 0.02, 0.07) * uTime + 0.25 * sin(uTime * (0.2 + aSeed.yzx) + aSeed * 50.0);
  vec3 eye = cameraPosition + vec3(0.0, 1.5, 0.0);
  vec3 p = (fract(aSeed + (drift - eye) / box) - 0.5) * box + eye;
  vec4 mv = viewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  float d = -mv.z;
  vec3 dir = normalize(p - cameraPosition);
  float toSun = max(dot(dir, OW_SUN), 0.0);
  vA = owCanopyShade(p) * (0.12 + 0.88 * toSun * toSun * toSun) * smoothstep(1.5, 3.5, d) * (1.0 - smoothstep(9.0, 13.0, d)) * (0.5 + 0.5 * sin(uTime * (1.0 + aSeed.z * 2.0) + aSeed.x * 90.0));
  gl_PointSize = vA > 0.01 ? clamp(uScale * (0.6 + aSeed.y) / d, 1.5, 6.0) : 0.0;
}`;
const MOTE_FRAG = /* glsl */ `
varying float vA;
void main() {
  vec2 q = gl_PointCoord - 0.5;
  float a = vA * (1.0 - smoothstep(0.1, 0.5, length(q)));
  gl_FragColor = vec4(${glc(COLORS.sun)} * (a * 3.0), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class Environment {
  constructor(scene, renderer, quality) {
    this.scene = scene;
    this.quality = quality;

    this.fogDensity = quality.fogDensity * TIME.fogScale;
    scene.fog = new THREE.FogExp2(COLORS.fog, this.fogDensity);
    scene.background = JOURNEY ? COLORS.fog.clone() : COLORS.fog; // (the journey changes it by section: its own copy)

    this.sky = new THREE.Mesh(
      new THREE.SphereGeometry(1, 32, 16),
      new THREE.ShaderMaterial({
        vertexShader: SKY_VERT,
        fragmentShader: SKY_FRAG,
        uniforms: { uTime: shared.uTime, ...journeyUniforms(['uJFog', 'uJZenith', 'uJRanges', 'uJCloudLo', 'uJCloudHi', 'uJSky']) },
        side: THREE.BackSide,
        depthWrite: false,
        depthTest: true,
        fog: false,
      }),
    );
    this.sky.frustumCulled = false;
    // drawn after everything opaque so its cloud noise only runs on pixels of open sky
    this.sky.renderOrder = 1000;
    scene.add(this.sky);

    // Image based ambient from the sky itself.
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envScene = new THREE.Scene();
    envScene.add(new THREE.Mesh(this.sky.geometry, this.sky.material));
    scene.environment = pmrem.fromScene(envScene, 0.04, 0.1, 10).texture;
    pmrem.dispose();
    scene.environmentIntensity = TIME.envIntensity;

    this.hemi = new THREE.HemisphereLight(COLORS.hemiSky, COLORS.hemiGround, HEMI_INTENSITY);
    scene.add(this.hemi);

    this.sun = new THREE.DirectionalLight(COLORS.sun, SUN_INTENSITY);
    this.sun.castShadow = true;
    const R = quality.shadowRadius;
    const sh = this.sun.shadow;
    sh.mapSize.set(quality.shadowSize, quality.shadowSize);
    sh.camera.left = -R;
    sh.camera.right = R;
    sh.camera.top = R;
    sh.camera.bottom = -R;
    // The light stands far enough up-sun that no caster in the forest's set (out to shadowCap
    // up-sun, see shadowPlan) is behind its near plane, and sees down-sun past the shadow box.
    // The bias is a fraction of that depth range: scaled to keep it the same in metres as when
    // the range was 419 m, which is what it was tuned for.
    this.sunDistance = casterCap(quality) + R + 40;
    sh.camera.near = 1;
    sh.camera.far = this.sunDistance + 2 * R + 20;
    sh.bias = (TIME.shadowBias * 419) / (sh.camera.far - sh.camera.near);
    sh.normalBias = TIME.shadowNormalBias;
    sh.radius = 2.2;
    sh.camera.updateProjectionMatrix();
    scene.add(this.sun);
    scene.add(this.sun.target);

    // Golden hour: sun fans and motes (see above). By day neither is built.
    // fanSheets: one record per sheet ({ dist, seed, gain, base }), refreshed by fanState(camera)
    // for the mesh and for post.js, which takes them over with useFanPost() (the meshes are hidden).
    this.fans = [];
    this.fanSheets = [];
    const fans = TIME.beams > 0 ? Math.min(FAN_DIST.length, quality.rays ? TIME.beams : TIME.beams - 1) : 0;
    if (fans > 0) {
      const quad = new THREE.PlaneGeometry(2, 2);
      for (let i = FAN_DIST.length - fans; i < FAN_DIST.length; i++) {
        const sheet = { dist: FAN_DIST[i], seed: 3.7 + i * 11.3, gain: FAN_GAIN[i], base: 0, gain0: FAN_GAIN[i] };
        const mat = new THREE.ShaderMaterial({
          vertexShader: FAN_VERT,
          fragmentShader: FAN_FRAG,
          uniforms: { uTime: shared.uTime, uDist: { value: sheet.dist }, uBase: { value: 0 }, uSeed: { value: sheet.seed }, uGain: { value: sheet.gain } },
          blending: THREE.AdditiveBlending,
          transparent: true,
          depthWrite: false,
          side: THREE.DoubleSide,
          fog: false,
        });
        const mesh = new THREE.Mesh(quad, mat);
        mesh.frustumCulled = false;
        mesh.renderOrder = 1001 + (FAN_DIST.length - i); // after the sky, far sheet first
        mesh.name = 'sunfan';
        mesh.onBeforeRender = (_r, _s, camera) => {
          this._fanSheet(sheet, camera);
          const u = mat.uniforms;
          u.uDist.value = sheet.dist;
          u.uBase.value = sheet.base;
          u.uGain.value = sheet.gain;
          mat.uniformsNeedUpdate = true;
        };
        scene.add(mesh);
        this.fans.push(mesh);
        this.fanSheets.push(sheet);
      }
    }
    this.motes = null;
    if (TIME.motes > 0) {
      const n = Math.round(TIME.motes * (quality.rays ? 1 : 0.5));
      const seed = new Float32Array(n * 3);
      let h = 12345;
      for (let i = 0; i < seed.length; i++) {
        h = (Math.imul(h, 1664525) + 1013904223) | 0; // (seeded: a screenshot of the same place is the same picture)
        seed[i] = (h >>> 8) / 16777216;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
      geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 3));
      this.moteScale = { value: 30 };
      this.motes = new THREE.Points(
        geo,
        new THREE.ShaderMaterial({ vertexShader: MOTE_VERT, fragmentShader: MOTE_FRAG, uniforms: { uTime: shared.uTime, uScale: this.moteScale }, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false }),
      );
      this.motes.frustumCulled = false;
      this.motes.renderOrder = 1005;
      this.motes.name = 'motes';
      scene.add(this.motes);
      this._size = new THREE.Vector2();
      this.renderer = renderer;
    }

    this._m = new THREE.Matrix4();
    this._mi = new THREE.Matrix4();
    this._v = new THREE.Vector3();
    this._f = new THREE.Vector3();
    this._m.lookAt(sunDir, new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 1, 0));
    this._mi.copy(this._m).invert();
  }

  /** Keep the shadow frustum centred just ahead of the camera, snapped to texels. */
  /** @param dt seconds since the last call  @param snap true to skip the easing (a cut, or a test view) */
  // Where a sheet stops and how strong it is are functions of where the camera is and nothing else,
  // worked out as it is drawn (no state, no easing: like a fade by distance in a shader, they cannot
  // lag the camera or pop). The ground under the sheet is the highest of three points across it, so
  // it fades out before it meets it. And the sheets belong to the forest: in the open (a meadow, a
  // lookout, a lake shore) there is nothing to stand dark against them and the low sky is bright
  // already, so most of the light goes.
  _fanSheet(sheet, camera) {
    const d = sheet.dist;
    const cx = camera.position.x + sunFlat.x * d;
    const cz = camera.position.z + sunFlat.z * d;
    let base = groundHeight(cx, cz);
    for (const k of [-0.8, 0.8]) base = Math.max(base, groundHeight(cx + sunSide.x * d * k, cz + sunSide.z * d * k));
    sheet.base = base;
    sheet.gain = sheet.gain0 * (1 - FAN_OPEN * openness(camera.position.x, camera.position.z));
  }

  /**
   * The journey: this frame's look (timeofday.js journeyLook). Only numbers move: the lights' own colours, the
   * haze's colour and the shared uniforms. No light is added or removed and no material is touched, so
   * nothing compiles.
   */
  setLook(look) {
    if (!JOURNEY) return;
    this.sun.color.setRGB(look.sun[0], look.sun[1], look.sun[2]);
    this.sun.intensity = look.sunIntensity;
    this.hemi.color.setRGB(look.hemiSky[0], look.hemiSky[1], look.hemiSky[2]);
    this.hemi.groundColor.setRGB(look.hemiGround[0], look.hemiGround[1], look.hemiGround[2]);
    this.hemi.intensity = look.hemiIntensity;
    this.scene.environmentIntensity = look.envIntensity;
    this.scene.fog.color.setRGB(look.fog[0], look.fog[1], look.fog[2]);
    this.scene.background.copy(this.scene.fog.color);
    shared.uJFog.value.fromArray(look.fog);
    shared.uJZenith.value.fromArray(look.zenith);
    shared.uJRanges.value.fromArray(look.ranges);
    shared.uJCloudLo.value.fromArray(look.cloudLo);
    shared.uJCloudHi.value.fromArray(look.cloudHi);
    shared.uJSky.value.set(look.skyRise, look.cloudEdge[0], look.cloudEdge[1], look.cloudCover);
    const z = (v) => (v < 0.002 ? 0 : v); // (exactly 0 skips the branch a share stands behind)
    shared.uJGround.value.set(look.groundBlur, z(look.groundNormal), z(look.groundFlat), look.grassy);
    shared.uJGround2.value.set(z(look.mottle), z(look.inkEdge), z(look.parallax), z(look.toon));
    shared.uJWaterA.value.fromArray(look.waterShallow);
    shared.uJWaterB.value.fromArray(look.waterDeep);
    shared.uJWaterC.value.fromArray(look.waterBank);
    shared.uJWater.value.set(z(look.marble), look.mirror);
  }

  /** The sun fans' sheets for this camera (post.js draws them from these). */
  fanState(camera) {
    for (const s of this.fanSheets) this._fanSheet(s, camera);
    return this.fanSheets;
  }

  /** post.js works the sheets out per pixel from the scene's depth: the meshes stop drawing. */
  useFanPost() {
    for (const m of this.fans) m.visible = false;
  }

  update(camera, dt = 1 / 60, snap = false) {
    const q = this.quality;
    // The haze lies in the valleys: it thins as the camera climbs a mountain, so there is
    // something to see from the top. Not by much: trees are only drawn out to q.treeRange,
    // and haze is what hides where they stop.
    const high = smoothstep(4, 40, relief(camera.position.x, camera.position.z));
    const roll = rollView(camera.position.x, camera.position.z);
    const haze = this.fogDensity * (1 - Math.max(HAZE_LIFT * high, LAKE_LIFT * lakeOpen(camera.position.x, camera.position.z), HILL_LIFT * hillView(camera.position.x, camera.position.z), VISTA_LIFT * vistaView(camera.position.x, camera.position.z), ROLL_LIFT * roll));
    this.scene.fog.density = snap ? haze : damp(this.scene.fog.density, haze, 1.5, dt);
    shared.uFar.value = snap ? roll : damp(shared.uFar.value, roll, 1.5, dt);
    camera.getWorldDirection(this._f);
    this._f.y = 0;
    this._f.normalize();
    const R = q.shadowRadius;
    const v = this._v.copy(camera.position).addScaledVector(this._f, R * SHADOW_LEAD);
    // snap in light space
    const texel = (2 * R) / q.shadowSize;
    v.applyMatrix4(this._mi);
    v.x = Math.round(v.x / texel) * texel;
    v.y = Math.round(v.y / texel) * texel;
    v.applyMatrix4(this._m);
    this.sun.target.position.copy(v);
    this.sun.position.copy(v).addScaledVector(sunDir, this.sunDistance);
    shared.uEye.value.copy(camera.position);
    this.sun.target.updateMatrixWorld();
    // motes: a constant size in metres, so in pixels it follows the drawing buffer's height and the lens
    if (this.motes) this.moteScale.value = (0.035 * this.renderer.getDrawingBufferSize(this._size).y) / (2 * Math.tan((camera.fov * Math.PI) / 360));
  }
}

/**
 * Tileable RGBA noise texture (each channel an independent fbm) for the terrain splat.
 * `spec` (the watercolour's paper, post.js): per channel, the octaves as [cycles across the tile, weight] in place of the fbm's.
 */
export function makeNoiseTexture(size = 256, spec = null) {
  const data = new Uint8Array(size * size * 4);
  const rand = (ix, iy, period, salt) => {
    ix = ((ix % period) + period) % period;
    iy = ((iy % period) + period) % period;
    let h = (Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(salt, 1274126177)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  const vnoise = (x, y, period, salt) => {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    let fx = x - ix;
    let fy = y - iy;
    fx = fx * fx * (3 - 2 * fx);
    fy = fy * fy * (3 - 2 * fy);
    const a = rand(ix, iy, period, salt);
    const b = rand(ix + 1, iy, period, salt);
    const c = rand(ix, iy + 1, period, salt);
    const d = rand(ix + 1, iy + 1, period, salt);
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  };
  for (let ch = 0; ch < 4; ch++) {
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        if (spec) {
          let sum = 0;
          let total = 0;
          spec[ch].forEach(([period, weight], o) => {
            sum += weight * vnoise((x / size) * period, (y / size) * period, period, ch * 17 + o);
            total += weight;
          });
          // (stretched about the middle: a sum of octaves crowds there, and the paper wants its whole range)
          data[(y * size + x) * 4 + ch] = Math.max(0, Math.min(255, ((sum / total - 0.5) * 1.7 + 0.5) * 255));
          continue;
        }
        let amp = 0.5;
        let sum = 0;
        let period = 4;
        for (let o = 0; o < 6; o++) {
          sum += amp * vnoise((x / size) * period, (y / size) * period, period, ch * 17 + o);
          amp *= 0.5;
          period *= 2;
        }
        data[(y * size + x) * 4 + ch] = Math.max(0, Math.min(255, (sum / 0.984) * 255));
      }
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}
