// Atmosphere: sun, sky dome, fog, shadow rig, and a handful of global shader-chunk
// patches that give every built-in material (terrain, bark, leaves, board, rider):
//   * sun-tinted distance fog that melts seamlessly into the sky,
//   * a soft fade from real shadow-mapped shade to a cheap procedural "canopy dapple"
//     beyond the shadow map's reach, so the distant forest floor doesn't glow.

import * as THREE from 'three';
import { hillView, lakeOpen, relief, groundHeight, openness } from './land.js';
import { vistaView, rollView } from './vistaplan.js';
import { damp, smoothstep } from '../util.js';
import { TIME, ART, PAPER_STYLE, TIME_PRESETS, TIME_NAME, styled } from '../timeofday.js';
import { LOWPOLY } from './paper.js';
import { KIT, CLEAR_LIGHT, LOOK2 } from '../styles.js';
import { kit } from '../gpu/kit.js';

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
export const SKY_RISE = '0.55';
/**
 * LOOK2: the sky stays the haze's own colour up to about the height of a far treetop and only then turns blue (0 .. this d.y): trees
 * the haze has all but closed over stood paler than the sky behind them, like paper. The dome, the water's mirror and the landmarks' far fog share it.
 */
export const SKY_CLEARS = 0.18;
export const skyBandGlsl = (c, h) =>
  TIME.band ? /* glsl */ `\n  ${c} = mix(${c}, ${glc(col(TIME.band))}, smoothstep(0.0, 0.035, ${h}) * exp(-${h} * 9.0) * 0.9);` : '';

export const shared = {
  uTime: { value: 0 },
  uAir: { value: 0 }, // LOOK2: the haze before the far ranges (the fog's density now, HORIZON.air): the sky and the water's mirror of it
  uWind: { value: new THREE.Vector4(1, 0.35, 0.6, 1.1) }, // dir.x, dir.z, strength, speed
  // The rider pushing through foliage (PUSH_GLSL in trees.js). xyz = where the board is,
  // w = how hard (0 nobody there .. 1 at speed); uWake trails a moment behind so plants
  // stay bent after the rider has passed; uRiderDir is the direction of travel.
  uRider: { value: new THREE.Vector4(0, -1e4, 0, 0) },
  uWake: { value: new THREE.Vector4(0, -1e4, 0, 0) },
  uRiderDir: { value: new THREE.Vector3(0, 0, 1) },
  // where the main camera is, for shaders that run in the shadow pass (where cameraPosition is the light's)
  uEye: { value: new THREE.Vector3() },
  // where the shadow box's middle is (Environment.update; gpu/lights.js fades by it, the GLSL by the shadow map's own coordinates)
  uShadeBox: { value: new THREE.Vector3() },
  // 0..1 how far into a long view the camera is (vistaplan.js rollView, eased like the haze): the terrain widens the far tread by it
  uFar: { value: 0 },
};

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

/**
 * The low-poly style's facets (world/paper.js, timeofday.js PAPER_STYLE): the centre of the triangle of a unit triangular lattice that p is
 * in. Anything worked out at that centre instead of at p is one flat value per triangle: folded paper.
 */
export const TRI_GLSL = /* glsl */ `
vec2 owTri(vec2 p) {
  vec2 s = vec2(p.x - p.y * 0.57735, p.y * 1.1547);
  vec2 i = floor(s);
  vec2 f = s - i;
  vec2 c = i + (f.x + f.y < 1.0 ? vec2(0.33333) : vec2(0.66667));
  return vec2(c.x + c.y * 0.5, c.y * 0.866025);
}
`;

export const ATMOSPHERE_GLSL =
  NOISE_GLSL +
  /* glsl */ `
const vec3 OW_SUN = ${glv(sunDir)};
const vec3 OW_FOG_SUN = ${glc(COLORS.fogSun)};
float owSunScatter(vec3 dir) {
  return pow(max(dot(dir, OW_SUN), 0.0), ${TIME.scatter[0].toFixed(1)}) * ${TIME.scatter[1].toFixed(2)};
}
${DAPPLE_DEEPEN > 0 ? 'float owOpen = 1.0; // how open the ground being lit is (the terrain sets it; anything else counts as open)\n' : ''}${LOW_SUN ? 'float owGround = 0.0; // 1 on the terrain: level ground takes more of a grazing sun (LOW_SUN_GLSL below)\nfloat owRim = 1.0; // 0 on the terrain and on foliage, which has its own light from behind: no back-light edge\n' : ''}float owNoCanopy = 0.0; // 1 where no canopy stands over the ground being lit: a vista's open valley (the terrain sets it, vistaplan.js)
${PAPER_STYLE ? TRI_GLSL : ''}float owCanopyShade(vec3 p) {
  vec2 q = (p.xz - OW_SUN.xz / OW_SUN.y * p.y) * 0.13; // slide along the sun ray to the ground
${PAPER_STYLE ? '  q = owTri(q * 2.6) / 2.6; // (the low-poly style: the dapple is cut paper, one tone per facet)\n' : ''}  float n = owNoise(q) * 0.62 + owNoise(q * 2.9 + 7.3) * 0.38;
  return ${DAPPLE_DEEPEN > 0 ? `smoothstep(0.5 + ${DAPPLE_DEEPEN.toFixed(3)} * (1.0 - owOpen), 0.74 + ${(DAPPLE_DEEPEN * 0.7).toFixed(3)} * (1.0 - owOpen), n)` : 'smoothstep(0.5, 0.74, n)'};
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

// The shadow box is centred SHADOW_LEAD radii ahead of the camera (see Environment.update) and real shadows hand over to
// the canopy dapple across SHADOW_FADE (in radii from the camera), or sooner where the box itself ends (SHADOW_EDGE, of its
// half width). The owner: "You can see the ground appearing in front of you, like the shadows and the detail": until
// 2026-12-23 the handover was a ring at 0.7 to 0.95 radii (34 to 46 m on High), though the box reaches 1.5 radii straight ahead at
// the least, and further along the sun, where it lies slantwise on the ground. ?shadefar=0 that ring, ?shadefar=1.3,2 others.
const SHADEFAR = typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('shadefar');
const SHADE_AHEAD = SHADEFAR !== '0';
const SHADOW_LEAD = 0.5;
const SHADOW_FADE = !SHADE_AHEAD ? [0.7, 0.95] : /^[\d.]+,[\d.]+$/.test(SHADEFAR || '') ? SHADEFAR.split(',').map(Number) : [1.5, 2.2];
const SHADOW_EDGE = [0.7, 0.98];
const SHADOW_SHORT = 1.25; // radii: how far a shadow a few metres long is drawn (ShadeView)

/**
 * How shadows are drawn round the camera, for whoever picks shadow casters (forest.js):
 * real shadows fade into the dapple between `fade[0]` and `fade[1]` metres from the camera, so a
 * caster whose shadow cannot reach `fade[1]` changes nothing on screen and may come and go
 * freely; `cap` is how far up-sun casters are kept at all (the forest's casters thin away over the
 * last 30% of that, see trees.js); `down` is the way shadows fall on the ground (unit
 * x, z) and `tanElev` the sun's slope, so a top h metres above the ground throws h / tanElev.
 * `half` (m): the shadow box's half width, `lead` (m) how far ahead of the camera its centre is, `edge` the shares of the half
 * width over which its shadows go; `half` 0 with ?shadefar=0 (util.js ShadeView: the whole disc then).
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
    half: SHADE_AHEAD ? quality.shadowRadius : 0,
    lead: quality.shadowRadius * SHADOW_LEAD,
    edge: SHADE_AHEAD ? SHADOW_EDGE : null,
    short: quality.shadowRadius * SHADOW_SHORT,
  };
}

// The low-poly style's haze comes in steps (paper.js fogSteps), so one line of trees behind another reads as
// layers of cut paper; partly smooth still (fogStepMix), or the ground would show a ring at each step.
const FOG_STEP_GLSL = PAPER_STYLE
  ? `\n    { float owF = owFog * ${PAPER_STYLE.fogSteps.toFixed(1)}; float owFl = floor(owF); owFog = mix(owFog, (owFl + smoothstep(0.3, 0.7, owF - owFl)) / ${PAPER_STYLE.fogSteps.toFixed(1)}, ${PAPER_STYLE.fogStepMix.toFixed(2)}); }`
  : '';

// ... or where the shadow box ends, whichever comes first
const SHADE_EDGE_GLSL = SHADE_AHEAD
  ? `
      vec2 owBox = abs(vDirectionalShadowCoord[ i ].xy / vDirectionalShadowCoord[ i ].w * 2.0 - 1.0);
      owFade = max(owFade, smoothstep(${SHADOW_EDGE.map((n) => n.toFixed(2)).join(', ')}, max(owBox.x, owBox.y)));`
  : '';

let patched = false;
/**
 * Must run once, before any material is compiled.
 * @param opts.headlight the board's headlight is in the scene (timeofday.js headlightWanted): the spot
 *   loop skips its shading where the spot adds nothing (outside its cone and reach, or switched off)
 */
export function installShaderPatches(quality, opts = {}) {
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
  {
    float owFog = 1.0 - exp(-fogDensity * fogDensity * vFogDepth * vFogDepth${FOG_HAZE_GLSL});${FOG_STEP_GLSL}
    vec3 owFogCol = mix(fogColor, OW_FOG_SUN, owSunScatter(normalize(vWPos - cameraPosition)));
    gl_FragColor.rgb = mix(gl_FragColor.rgb, owFogCol, owFog);
  }
#endif
`;

  if (PAPER_STYLE) {
    // The low-poly style: every lit built-in material is shaded per facet (the face's own normal, from the
    // surface's screen derivatives), whoever built it: riders, boards, animals, cabins, towers, the ambulance.
    // A material that sets its own normal after this chunk (the ground, a blade of grass) is not affected.
    const flat = C.normal_fragment_begin.replace('#ifdef FLAT_SHADED', '#if 1');
    if (flat === C.normal_fragment_begin) console.warn('flat shading patch did not apply (three.js chunk changed?)');
    C.normal_fragment_begin = flat;
  }

  const fadeStart = (quality.shadowRadius * SHADOW_FADE[0]).toFixed(1);
  const fadeEnd = (quality.shadowRadius * SHADOW_FADE[1]).toFixed(1);
  const before = C.lights_fragment_begin;
  C.lights_fragment_begin = before.replace(
    /directLight\.color \*= \( directLight\.visible && receiveShadow \) \? getShadow\( directionalShadowMap\[ i \],([^;]*?)\) : 1\.0;/,
    // (beyond the fade only the dapple is left: the five shadow-map taps are skipped there, the same
    // picture for less work on most of the far ground and foliage; docs/features/graphics-pass.md)
    (m, args) => /* glsl */ `{
      float owFade = smoothstep(${fadeStart}, ${fadeEnd}, distance(vWPos, cameraPosition));${SHADE_EDGE_GLSL}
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
#endif
      }
      if (owFade > 0.0) owSh = mix(owSh, mix(owCanopyShade(vWPos), 1.0, owNoCanopy), owFade);
      directLight.color *= ( directLight.visible && receiveShadow ) ? owSh : 1.0;${LOW_SUN_GLSL}
    }`,
  );
  if (before === C.lights_fragment_begin) console.warn('shadow fade patch did not apply (three.js chunk changed?)');

  // three r188 made ambient and hemisphere lights reflect as specular on every Standard material
  // (getIndirectLightRadiance), on top of the sky's environment map, which already reflects that same sky:
  // shade went grey-blue and washed out (docs/threejs.md). Keep r187's light: only the environment map reflects.
  const ind = C.lights_fragment_begin;
  const indAt = ind.indexOf('#if defined( RE_IndirectSpecular )');
  if (indAt < 0 || !ind.includes('getIndirectLightRadiance(') || !C.lights_pars_begin.includes('vec3 getIndirectLightRadiance(')) {
    console.warn('indirect light radiance patch did not apply (three.js chunk changed?)');
  } else {
    C.lights_fragment_begin = ind.slice(0, indAt) + '#define getIndirectLightRadiance( v, n, r ) vec3( 0.0 )\n' + ind.slice(indAt) + '\n#undef getIndirectLightRadiance\n';
  }

  // The board's headlight (docs/features/headlight.md): three shades every spot light on every lit
  // pixel, even where it adds nothing. Outside its cone and reach, and when it is off (intensity 0: the
  // title screen, the adapt ladder's first rung), getSpotLightInfo says so (`visible` false), and the
  // BRDF is skipped: a branch the same for a whole screen when it is off, and for big patches when on.
  // Only with the headlight: by day the chunk's text is untouched.
  if (opts.headlight) {
    const src = C.lights_fragment_begin;
    const at = src.indexOf('#if ( NUM_SPOT_LIGHTS > 0 ) && defined( RE_Direct )');
    const call = at < 0 ? -1 : src.indexOf('RE_Direct( directLight,', at);
    if (call < 0) console.warn('headlight spot patch did not apply (three.js chunk changed?)');
    else C.lights_fragment_begin = src.slice(0, call) + 'if ( directLight.visible ) ' + src.slice(call);
  }
}

// ---------------------------------------------------------------------------------

const SKY_VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0);
  gl_Position = p.xyww;
}`;

/** LOOK2: the open sky in a direction, clouds and ranges aside (`fogC` the haze's colour). TSL: gpu/sky.js skyAir. */
export const skyAirGlsl = (T = TIME) => /* glsl */ `
vec3 owSkyAir(vec3 d, vec3 fogC) {
  float h = max(d.y, 0.0);
  vec3 c = mix(fogC, ${glc(col(T.zenith))}, pow(h, ${SKY_RISE}) * smoothstep(0.0, ${SKY_CLEARS.toFixed(2)}, h));${T.band ? `\n  c = mix(c, ${glc(col(T.band))}, smoothstep(0.0, 0.035, h) * exp(-h * 9.0) * 0.9);` : ''}
  return mix(c, OW_FOG_SUN, owSunScatter(d) * (1.0 - pow(h, 0.7) * 0.6)); // (the fog's own inscatter, so horizon and fogged ground match)
}`;
/**
 * The sky dome's fragment shader for a time of day as a style lights it (`T`: timeofday.js TIME, or a preset styled
 * by another look), `paper` the low-poly sky's bands, triangle clouds and ridgelines, `kit` / `art` the Pixar clouds
 * and the cartoon's cover. The page's own sky is skyFrag(TIME, PAPER_STYLE, KIT, ART); the mushroom trip's paper sky
 * (Environment.tripSky) is the same function with the low-poly's numbers, so neither text is written twice.
 */
function skyFrag(T, paper, kit, art) {
  const C = (c) => glc(col(c));
  const DISC = T.disc;
  const alpine = CLEAR_LIGHT && !paper && !kit; // Clear Light's far ranges (the page's Original sky; never the trip's paper sky)
  const SUN_DISC = `  col += ${C(T.sun)} * smoothstep(0.9993, 0.9997, sd) * ${DISC[0].toFixed(1)}; // the disc, behind the far hills`;
  const SUN_GLOW = `col += ${C(T.sun)} * (pow(sd, 180.0) * ${DISC[1].toFixed(1)} + pow(sd, 24.0) * ${DISC[2].toFixed(2)}); // its glow, in front of them`;
  const SUN_DISC_AND_GLOW = `  col += ${C(T.sun)} * (smoothstep(0.9993, 0.9997, sd) * ${DISC[0].toFixed(1)} + pow(sd, 180.0) * ${DISC[1].toFixed(1)} + pow(sd, 24.0) * ${DISC[2].toFixed(2)});`;
  const band = T.band ? /* glsl */ `\n  col = mix(col, ${C(T.band)}, smoothstep(0.0, 0.035, h) * exp(-h * 9.0) * 0.9);` : '';
  return /* glsl */ `
precision highp float;
varying vec3 vDir;
uniform float uTime;
${alpine ? 'uniform sampler2D tRanges;\n' : ''}${alpine && LOOK2 ? 'uniform float uAir; // the fog\'s density now\n' : ''}${ATMOSPHERE_GLSL}${alpine && LOOK2 ? skyAirGlsl(T) + farLandGlsl(HORIZON, T) : ''}
${paper ? 'float owSaw(float x) { return abs(fract(x * 0.159155 + 0.25) * 2.0 - 1.0) * 2.0 - 1.0; } // a sine folded into straight lines\nfloat owSawD(float x) { return 0.5 - fract(x * 0.159155 + 0.25); }\n' : ''}float fbm(vec2 p) {
  float a = 0.5, s = 0.0;
  for (int i = 0; i < 5; i++) { s += a * owNoise(p); p = p * 2.03 + 11.7; a *= 0.5; }
  return s;
}
void main() {
  vec3 d = normalize(vDir);
  vec3 sun = OW_SUN;
  float h = max(d.y, 0.0);
  vec3 fogC = ${C(T.fog)};
  vec3 zen = ${C(T.zenith)};
  ${paper ? '// (low-poly: the sky rises in a few soft-edged bands of paper)\n  float hb = pow(h, 0.55) * 6.0; hb = (floor(hb) + smoothstep(0.42, 0.58, fract(hb))) / 6.0;\n  vec3 skyMid = ' + glcs(T.skyMid) + ';\n  vec3 col = hb < 0.34 ? mix(fogC, skyMid, hb / 0.34) : mix(skyMid, zen, (hb - 0.34) / 0.66);' : alpine && LOOK2 ? 'vec3 col = owSkyAir(d, fogC);' : `vec3 col = mix(fogC, zen, pow(h, ${SKY_RISE}));`}${alpine && LOOK2 ? '' : band}
  float sd = max(dot(d, sun), 0.0);${alpine && LOOK2 ? '' : `
  // same inscatter term as the fog so horizon and fogged geometry match
  col = mix(col, OW_FOG_SUN, owSunScatter(d) * (1.0 - pow(h, 0.7) * 0.6));`}
  // clouds
  ${kit === 'pixar' ? `// the Pixar look: heaped cumulus with clean edges, lit on the side toward the sun, violet underneath
  if (d.y > 0.03) {
    vec2 cp = d.xz / (d.y + 0.16) * 1.15 + vec2(uTime * 0.004, uTime * 0.0015);
    float m = fbm(cp) + (fbm(cp * 2.7 + 3.1) - 0.5) * 0.24;
    float cov = smoothstep(${art.cloud[0].toFixed(2)}, ${art.cloud[1].toFixed(2)}, m) * smoothstep(0.03, 0.2, d.y);
    vec2 sl = cp + normalize(sun.xz + 1e-4) * 0.1;
    float lit = clamp((m - fbm(sl) - (fbm(sl * 2.7 + 3.1) - 0.5) * 0.24) * 5.0 + 0.6, 0.0, 1.0);
    vec3 cc = mix(${glcs(T.clouds[0])}, ${glcs(T.clouds[1])}, lit);
    col = mix(col, cc, cov * 0.96);
  }` : `if (d.y > 0.02) {
    vec2 cp = d.xz / (d.y + 0.12) * 1.6 + vec2(uTime * 0.006, uTime * 0.002);
${paper ? `    // (low-poly: clouds of flat triangles, each one tone, lit ones toward the top of a bank)
    vec2 cq = owTri(cp * 7.0) / 7.0;
    float c = fbm(cq * 0.8 + 3.1);
    float cov = step(0.6, c) * step(0.07, d.y);
    vec3 cc = mix(${glcs(T.clouds[0])}, ${glcs(T.clouds[1])}, clamp((c - 0.6) * 9.0 + owHash(cq * 91.7) * 0.5 + 0.25 * sd, 0.0, 1.0));
    col = mix(col, cc, cov * 0.92);` : `    float c = fbm(cp);
    float cov = smoothstep(${art ? art.cloud[0].toFixed(2) : '0.5'}, ${art ? art.cloud[1].toFixed(2) : '0.78'}, c) * smoothstep(0.02, 0.22, d.y);
    vec3 cc = mix(${glcs(T.clouds[0])}, ${glcs(T.clouds[1])}, smoothstep(0.5, 0.9, c) * (0.5 + 0.5 * sd));
    col = mix(col, cc, cov * 0.85);`}
  }`}
  // Far ranges: three lines of hills beyond anything that is drawn, each paler than the one
  // in front of it. They are what there is to look at from a mountain top, and they give
  // every open horizon (meadow, lake shore) some depth. Whole-number frequencies, so the
  // outline joins up where the bearing wraps round.
  float az = atan(d.x, d.z);
  vec3 haze = mix(fogC, OW_FOG_SUN, owSunScatter(d));
  float rise = smoothstep(-0.004, 0.03, d.y); // the ranges stand in the haze: nothing shows at their feet
${T.discBehindHills ? SUN_DISC + '\n' : ''}${alpine && LOOK2 ? LOOK_RANGES(HORIZON) : `${alpine ? CLEAR_RELIEF(C(T.ranges), C(T.clouds[0]), C(T.clouds[1]), C(T.sun)) : ''}  for (int i = ${alpine ? 1 : 0}; i < 3; i++) {
    float fi = float(i);
${paper ? `    // (low-poly: angular ridgelines, a lit and a shaded side to each peak)
    float line = (0.135 - fi * 0.038) + (0.05 - fi * 0.01) * (0.5 * owSaw(az * (3.0 + fi) + 1.3 + fi * 2.1) + 0.3 * owSaw(az * (7.0 + fi * 2.0) + 4.0 + fi) + 0.2 * owSaw(az * (13.0 + fi * 5.0) + 0.7 * fi));
    float under = step(d.y, line);
    float side = step(0.0, owSawD(az * (7.0 + fi * 2.0) + 4.0 + fi));
    col = mix(col, mix(haze, ${C(T.ranges)} * (0.82 + 0.36 * side), (0.3 + fi * 0.2) * rise), under);` : `    float line = ${kit === 'pixar' ? '1.5 * ' : ''}(0.125 - fi * 0.036) + ${kit === 'pixar' ? '1.7 * ' : ''}(0.042 - fi * 0.009) * (0.5 * sin(az * (3.0 + fi) + 1.3 + fi * 2.1) + 0.3 * sin(az * (7.0 + fi * 2.0) + 4.0 + fi) + 0.2 * sin(az * (13.0 + fi * 5.0) + 0.7 * fi));
${alpine ? CLEAR_CRAGS(C(T.ranges)) : `    float under = smoothstep(line + 0.0035, line - 0.0035, d.y);
    col = mix(col, mix(haze, ${C(T.ranges)}, (0.3 + fi * 0.17) * rise), under);`}`}
  }`}
  ${T.discBehindHills ? SUN_GLOW : '// sun disc + glow\n' + SUN_DISC_AND_GLOW}
  gl_FragColor = vec4(col, 1.0);
}`;
}
/**
 * Clear Light's far ranges (styles.js CLEAR_LIGHT; docs/features/clear-light.md): Codex's Forest Light horizon. The far range
 * is a strip baked in Blender (tools/ranges.py, public/assets/ranges.webp: R relief, G snow, B depth into the range, A the
 * silhouette) sampled by bearing and elevation and repeated round the turn; coloured here from the time's own ranges, clouds
 * and sun, so day and sunset share one download. The gradients come from the continuous view direction, not from atan
 * across its wrap, so the mip choice never draws a seam. Until (or unless) it loads, tRanges is a clear texel: no far range.
 */
const CLEAR_RELIEF = (ranges, cloud0, cloud1, sunC) => /* glsl */ `  float turn = az * 0.15915494 + 0.146;
  vec2 da = vec2(d.z, -d.x) * 0.15915494 / max(0.001, dot(d.xz, d.xz));
  vec2 uv = vec2(turn, h / 0.255);
  vec4 rock = textureGrad(tRanges, uv, vec2(dot(da, dFdx(d.xz)), dFdx(uv.y)), vec2(dot(da, dFdy(d.xz)), dFdy(uv.y)));
  vec3 shale = ${ranges} * (0.61 + rock.r * 0.65) + ${sunC} * (rock.r * 0.085);
  vec3 snow = mix(${cloud0} * 0.68, ${cloud1}, rock.r);
  vec3 alps = mix(shale, snow, rock.g);
  float clearAir = smoothstep(0.0, 0.17, h) * (0.85 - 0.32 * rock.b);
  col = mix(col, mix(haze, alps, clearAir), rock.a * rise);
`;
/** ... and in front of it the middle and near sine ranges made craggy (Codex's: integer harmonics, so they join at the wrap). */
const CLEAR_CRAGS = (ranges) => /* glsl */ `    line *= 1.26 - 0.12 * fi;
    line += (0.018 - 0.004 * fi) * (sin(az * 23.0 + fi) + 0.48 * sin(az * 51.0 + fi * 5.0) + 0.22 * sin(az * 117.0));
    float under = 1.0 - smoothstep(line - 0.0015, line + 0.0015, d.y);
    float ridge = smoothstep(-0.01, line, d.y);
    col = mix(col, mix(haze, ${ranges}, (0.32 + fi * 0.19) * (0.27 + 0.73 * ridge)), under * rise);`;
/**
 * The second look pass's horizon (LOOK2; docs/features/clear-light.md "Second look pass: the horizon"), in place of the strip and
 * the crags above: one strip baked from real terrain, foothills and valley floor and all (tools/ranges_dem.py,
 * public/assets/ranges2.webp: R light, G what lies there: 0 forest, 0.4 grass and scree, 0.62 rock, 1 snow, B the share of haze
 * before it, A the skyline). `rows`: d.y at the strip's foot and top. The colours are of the things themselves (`forest` ... `snow`),
 * under the sun (`lit`) and in shade (`dark`, the sky's blue). src/gpu/sky.js draws the same, and the water mirrors it (farLandGlsl).
 * `air`: aerial perspective. At every height on the screen the range is about as hazed as a tree that reaches that height, if its
 * top stands this many metres over the eye (cubed, where the fog is squared: gone at the foot, clearer at the summit): a mountain is further off than the treeline, so never crisper or darker than it.
 * Trees the haze has closed over (they must be: it hides where they stop) otherwise cut their outlines out of a clear dark
 * mountain. From the fog's density at the time, so on a mountain top, in clear air, more of the range comes out.
 */
export const HORIZON = {
  rows: [-0.09, 0.215],
  air: 17,
  ...{
    day: { forest: [0.036, 0.064, 0.045], grass: [0.17, 0.18, 0.085], rock: [0.135, 0.13, 0.135], snow: [0.9, 0.92, 0.96], lit: [1.55, 1.35, 1.08], dark: [0.16, 0.27, 0.46] },
    sunset: { forest: [0.03, 0.045, 0.035], grass: [0.15, 0.12, 0.07], rock: [0.13, 0.115, 0.125], snow: [0.8, 0.78, 0.85], lit: [1.7, 0.62, 0.3], dark: [0.07, 0.07, 0.2] },
  }[TIME_NAME],
};
/** What lies at a texel of the strip in the direction `d`, lit and in its haze, and how much of it there is: the sky's and the water's mirror's. TSL: gpu/sky.js farLand. */
export const farLandGlsl = (H = HORIZON, T = TIME) => /* glsl */ `
vec4 owFarLand(vec4 land, vec3 d, vec3 haze, float density) {
  vec3 lie = mix(mix(mix(${glcs(H.forest)}, ${glcs(H.grass)}, smoothstep(0.0, 0.4, land.g)), ${glcs(H.rock)}, smoothstep(0.4, 0.62, land.g)), ${glcs(H.snow)}, smoothstep(0.62, 1.0, land.g));
  float sd2 = max(dot(d, OW_SUN), 0.0);
  sd2 *= sd2;
  lie *= ${glcs(H.dark)} * (0.5 + 0.9 * land.r) + ${glcs(H.lit)} * (land.r * (1.0 - 0.55 * sd2 * sd2)); // (toward the sun a slope shows its shaded side)
  float air = density * ${H.air.toFixed(1)} / max(d.y, 0.01);
  float veil = 1.0 - (1.0 - land.b) * exp(-air * air * air${T.hazeSun > 0 ? ` * (1.0 + ${T.hazeSun.toFixed(1)} * owSunScatter(d))` : ''});
  return vec4(mix(lie, haze, veil), land.a * smoothstep(${H.rows[0]} + 0.002, 0.03, d.y)); // (all haze at the strip's foot, as the far ground is, and clearing upward)
}`;
const LOOK_RANGES = (H) => /* glsl */ `  vec2 da = vec2(d.z, -d.x) * 0.15915494 / max(0.001, dot(d.xz, d.xz));
  vec2 uv = vec2(az * 0.15915494 + 0.5, (d.y - (${H.rows[0]})) / ${(H.rows[1] - H.rows[0]).toFixed(3)});
  vec4 land = textureGrad(tRanges, uv, vec2(dot(da, dFdx(d.xz)), dFdx(uv.y)), vec2(dot(da, dFdy(d.xz)), dFdy(uv.y)));
  vec4 far = owFarLand(land, d, haze, uAir);
  col = mix(col, far.rgb, far.a);
`;
/** A 1 x 1 fully clear texture: the far range's stand-in until ranges.webp is in (and for good if it fails). */
const clearTexel = () => {
  const t = new THREE.DataTexture(new Uint8Array(4), 1, 1);
  t.needsUpdate = true;
  return t;
};
const SKY_FRAG = skyFrag(TIME, PAPER_STYLE, KIT, ART);
/** The page sky's text (tests/clearlight.test.mjs hashes it; a function, so original-shader.test.mjs's string sweep leaves it out). */
export const skyText = () => SKY_FRAG;

// The mushroom trip's look (docs/features/mushroom-trip.md "The look"): in its grove the sky, the haze and the light
// are the low-poly style's (paper.js TIME_OVERLAY on this time of day), by the camera's share of the way through the
// entry and exit bands (main.js hands it over: tripplan.js tripAt, a function of where, never of time). Only uniforms
// and light colours move: Original's materials and their text are not touched. The haze toward the sun (OW_FOG_SUN,
// baked into every material) stays this page's, so the paper sky keeps it at the horizon too.
const PAPER_TIME = styled(TIME_PRESETS[TIME_NAME], LOWPOLY, TIME_NAME);
/** The trip's paper sky dome's fragment shader: the low-poly's sky (skyFrag), its alpha the share (uMix). */
export const tripSkyFrag = () =>
  skyFrag(PAPER_TIME, true, null, null)
    .replace(ATMOSPHERE_GLSL, ATMOSPHERE_GLSL + (PAPER_STYLE ? '' : TRI_GLSL))
    .replace('uniform float uTime;', 'uniform float uTime;\nuniform float uMix;')
    .replace('gl_FragColor = vec4(col, 1.0);', 'gl_FragColor = vec4(col, uMix);');
/** One look's sky light: the fog's colour, the sun's and the fill's colours and strengths, the haze's scale. */
const lookOf = (T) => ({ fog: col(T.fog), sun: col(T.sun), sunI: T.sunIntensity, hemiSky: col(T.hemiSky), hemiGround: col(T.hemiGround), hemiI: T.hemiIntensity, fogScale: T.fogScale });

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
    scene.background = COLORS.fog.clone(); // (its own colour: the trip's look moves it with the fog, tripLook)

    this.sky = new THREE.Mesh(
      new THREE.SphereGeometry(1, 32, 16),
      kit.on ? kit.skyMaterial(clearTexel()) : new THREE.ShaderMaterial({
        vertexShader: SKY_VERT,
        fragmentShader: SKY_FRAG,
        uniforms: { uTime: shared.uTime, ...(CLEAR_LIGHT ? { tRanges: { value: clearTexel() } } : {}), ...(LOOK2 ? { uAir: shared.uAir } : {}) }, // (Clear Light: main.js loads ranges.webp into it)
        side: THREE.BackSide,
        depthWrite: false,
        depthTest: true,
        fog: false,
      }),
    );
    shared.uAir.value = this.fogDensity;
    this.sky.frustumCulled = false;
    // drawn after everything opaque so its cloud noise only runs on pixels of open sky
    this.sky.renderOrder = 1000;
    scene.add(this.sky);

    // Image based ambient from the sky itself.
    this.bakeEnvironment(renderer);
    scene.environmentIntensity = TIME.envIntensity;

    this.hemi = new THREE.HemisphereLight(COLORS.hemiSky, COLORS.hemiGround, HEMI_INTENSITY);
    scene.add(this.hemi);
    // the mushroom trip's look (tripLook): this page's and the low-poly's, and the share between them
    this.looks = [lookOf(TIME), lookOf(PAPER_TIME)];
    this.tripShare = 0;
    this.tripSkyMesh = null;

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
    sh.radius = PAPER_STYLE ? PAPER_STYLE.shadowRadius : 2.2; // (low-poly: crisp, cut-paper shadow edges)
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
        const mat = kit.on ? kit.hidden() : new THREE.ShaderMaterial({ // (the port: post draws the fans, never these meshes)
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
      this.motes = kit.on ? kit.motes(geo, this.moteScale, MOTE_BOX) : new THREE.Points(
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

  /** The sky's light as an environment map (PMREM: a render target, so baked again after a lost WebGL context). */
  bakeEnvironment(renderer) {
    const pmrem = new (kit.PMREMGenerator || THREE.PMREMGenerator)(renderer);
    const envScene = new THREE.Scene();
    envScene.add(new THREE.Mesh(this.sky.geometry, this.sky.material));
    this.scene.environment = pmrem.fromScene(envScene, 0.04, 0.1, 10).texture; // (a restore: the old one died with the old context)
    pmrem.dispose();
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

  /** The sun fans' sheets for this camera (post.js draws them from these). */
  fanState(camera) {
    for (const s of this.fanSheets) this._fanSheet(s, camera);
    return this.fanSheets;
  }

  /** post.js works the sheets out per pixel from the scene's depth: the meshes stop drawing. */
  useFanPost() {
    for (const m of this.fans) m.visible = false;
  }

  /**
   * The mushroom trip's paper sky (built ahead of a trip with its kit, main.js tripKit): a second dome over the page's
   * own, drawn after it and blended by the share (opaque: before every transparent thing, so the spores and dust draw
   * over it), hidden until a band. Returns the mesh for the warm-up.
   */
  tripSky() {
    if (this.tripSkyMesh) return this.tripSkyMesh;
    const frag = tripSkyFrag();
    const mat = kit.on ? kit.tripSkyMaterial(PAPER_TIME) : new THREE.ShaderMaterial({
      vertexShader: SKY_VERT,
      fragmentShader: frag,
      uniforms: { uTime: shared.uTime, uMix: { value: 0 } },
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: true,
      fog: false,
      blending: THREE.CustomBlending, // (blended, yet in the opaque list: transparent stays false)
      blendSrc: THREE.SrcAlphaFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
    });
    mat.name = 'ow-trip-sky';
    const mesh = new THREE.Mesh(this.sky.geometry, mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = 1000.5; // right after the page's sky
    mesh.visible = false;
    mesh.name = 'trip-sky';
    this.scene.add(mesh);
    this.tripSkyMesh = mesh;
    this.tripLook(this.tripShare, true);
    return mesh;
  }

  /** Drop the trip's sky (its trip far behind) and go back to the page's own look. */
  dropTripSky() {
    this.tripLook(0);
    if (!this.tripSkyMesh) return;
    this.scene.remove(this.tripSkyMesh);
    this.tripSkyMesh.material.dispose(); // (the geometry is the page's sky's)
    this.tripSkyMesh = null;
    this.sky.visible = true;
  }

  /**
   * The share (0..1) of the way from this page's sky, haze and light to the low-poly's: main.js, from tripplan.js tripAt
   * at the camera. Colours and strengths only (no program changes); the haze's density follows in update().
   */
  tripLook(share, force = false) {
    share = Math.min(1, Math.max(0, share || 0));
    if (share === this.tripShare && !force) return;
    this.tripShare = share;
    const [a, b] = this.looks;
    this.scene.fog.color.copy(a.fog).lerp(b.fog, share);
    this.scene.background.copy(this.scene.fog.color);
    this.sun.color.copy(a.sun).lerp(b.sun, share);
    this.sun.intensity = a.sunI + (b.sunI - a.sunI) * share;
    this.hemi.color.copy(a.hemiSky).lerp(b.hemiSky, share);
    this.hemi.groundColor.copy(a.hemiGround).lerp(b.hemiGround, share);
    this.hemi.intensity = a.hemiI + (b.hemiI - a.hemiI) * share;
    const m = this.tripSkyMesh;
    if (m) {
      m.material.uniforms.uMix.value = share;
      m.visible = share > 0.001;
      this.sky.visible = share < 0.999; // (inside the grove only the paper sky is drawn)
    }
  }

  update(camera, dt = 1 / 60, snap = false) {
    const q = this.quality;
    // The haze lies in the valleys: it thins as the camera climbs a mountain, so there is
    // something to see from the top. Not by much: trees are only drawn out to q.treeRange,
    // and haze is what hides where they stop.
    const high = smoothstep(4, 40, relief(camera.position.x, camera.position.z));
    const roll = rollView(camera.position.x, camera.position.z);
    const haze = this.fogDensity * (1 + (this.looks[1].fogScale / this.looks[0].fogScale - 1) * this.tripShare) * (1 - Math.max(HAZE_LIFT * high, LAKE_LIFT * lakeOpen(camera.position.x, camera.position.z), HILL_LIFT * hillView(camera.position.x, camera.position.z), VISTA_LIFT * vistaView(camera.position.x, camera.position.z), ROLL_LIFT * roll));
    this.scene.fog.density = snap ? haze : damp(this.scene.fog.density, haze, 1.5, dt);
    shared.uAir.value = this.scene.fog.density * (1 - 0.5 * high); // (from a mountain the treetops stand lower in the view, and more of the range shows over them)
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
    shared.uShadeBox.value.copy(v);
    shared.uEye.value.copy(camera.position);
    this.sun.target.updateMatrixWorld();
    // motes: a constant size in metres, so in pixels it follows the drawing buffer's height and the lens
    if (this.motes) this.moteScale.value = (0.035 * this.renderer.getDrawingBufferSize(this._size).y) / (2 * Math.tan((camera.fov * Math.PI) / 360));
  }
}

/**
 * Tileable RGBA noise texture (each channel an independent fbm) for the terrain splat.
 */
export function makeNoiseTexture(size = 256) {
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
