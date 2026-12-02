// Time of day: the day the game has always had (the default), or a sunset. The light is built
// into shader text at boot (env.js turns the preset into the sun direction, the colours and the
// GLSL constants every material shares), so a change reloads the page, like a detail preset or
// the course. No three.js and no DOM beyond localStorage and location: tested headless.
//
// Colours are linear-sRGB working-space [r, g, b]; angles in degrees. Azimuth is measured from
// +z (the way the trail runs) toward +x (the rider's LEFT when heading +z).
export const TIME_KEY = 'tf-time';
export const TIME_NAMES = { day: 'Day', sunset: 'Sunset' };

export const TIME_PRESETS = {
  // Exactly the numbers the game had before there was a choice: day must not change at all.
  day: {
    sunElevation: 35,
    sunAzimuth: 28,
    sun: [1.0, 0.9, 0.74],
    sunIntensity: 4.2,
    fog: [0.52, 0.64, 0.68], // the haze, and the sky at the horizon away from the sun
    fogSun: [1.0, 0.86, 0.62], // the haze toward the sun
    scatter: [6, 0.55], // the sun's glow in the haze: exponent (lower is wider), strength
    ranges: [0.2, 0.33, 0.4], // far hills in the sky, before the haze pales them
    zenith: [0.16, 0.36, 0.72],
    band: null, // a glow above the horizon (sky and water only; nothing at the horizon itself)
    clouds: [
      [0.72, 0.76, 0.82], // shaded
      [1.25, 1.18, 1.05], // lit
    ],
    disc: [14, 1.6, 0.22], // sun disc, tight glow, broad glow
    discBehindHills: false, // draw the disc before the far ranges, so they can hide it
    hemiSky: [0.52, 0.66, 0.82],
    hemiGround: [0.3, 0.3, 0.16],
    hemiIntensity: 1.9,
    envIntensity: 0.4,
    fogScale: 1, // times the preset's fog density
    exposure: 1.0,
    bloom: 0.22,
    rays: 1.5, // light shafts at their strongest (riding straight at the sun)
    rayLum: [1.15, 2.6], // how bright a pixel must be to feed the shafts (luminance, eased between)
    glint: [9, 2.2], // the sun's glint on water, and a great lake's glitter path
    rayTint: [1.0, 0.9, 0.72],
    rayFade: false, // fade the shafts out before the march's reach (0.85 of the screen from the sun) ends in a visible ring
    shadowBias: -0.0002,
    shadowNormalBias: 0.05,
    led: 1, // board LED bar brightness, times
    shadeGlow: 1, // wildlife's and passers-by's unlit share of their own colour, times
    // What makes a low sun dramatic (docs/features/time-of-day.md, "Golden hour"). All nothing by
    // day: each line of GLSL they stand for is left out of the day's shader text.
    groundLift: 0, // how much more of a grazing sun level ground takes than Lambert gives it (terrain only)
    hazeSun: 0, // how much thicker the haze is toward the sun (it glows there: trunks stand in it in layers)
    leaf: [0.6, 0.75, [0.95, 1.05, 0.42]], // light through a leaf: from a back-lit face, straight at the sun, its colour
    rim: 0, // a back-light edge on everything but the ground (riders, boards, trunks, rocks), times the sun
    crownShadow: 1, // how wide a crown is to the sun in the shadow pass (under 1 lets light between the trees)
    casterCap: 1, // times the preset's shadowCap: with light between the trees, far casters thinning away show
    dappleSun: 0, // how much sunnier the dapple beyond the real shadows is (it must match them)
    grade: null, // the final grade: [shadow tint, highlight tint, saturation, contrast]
    raySun: 0, // light shafts fed only from near the sun on screen: the reach (0 = any bright pixel feeds them)
    motes: 0, // dust in the low light: how many
    beams: 0, // sun fans: sheets of lit haze hung between the camera and the sun, how many
  },
  // Golden hour: a low sun ahead and to the left of the way the trail runs, so the ride heads
  // into the glow. Warm light, long shadows, blue-violet shade, peach haze, dusky far hills.
  sunset: {
    sunElevation: 10,
    sunAzimuth: 25,
    sun: [1.0, 0.5, 0.2],
    sunIntensity: 5.6,
    fog: [0.22, 0.14, 0.24],
    fogSun: [1.0, 0.36, 0.1],
    scatter: [4, 0.7],
    ranges: [0.05, 0.03, 0.08],
    zenith: [0.015, 0.035, 0.14],
    band: [1.0, 0.3, 0.12], // rose, fading up into the blue
    clouds: [
      [0.14, 0.07, 0.14],
      [1.1, 0.4, 0.15],
    ],
    disc: [9, 2.4, 0.5],
    discBehindHills: true,
    hemiSky: [0.3, 0.38, 0.75],
    hemiGround: [0.26, 0.17, 0.14],
    hemiIntensity: 1.65,
    envIntensity: 0.4,
    fogScale: 1.08,
    exposure: 1.05,
    bloom: 0.24,
    rays: 0.85,
    rayLum: [1.5, 3.2], // (the whole low sky is bright: raySun keeps the shafts' source to the sky round the sun, or they wash the picture out)
    glint: [3, 1.1], // lower, so the orange sun stays orange on the water instead of clipping to white
    rayTint: [1.0, 0.7, 0.4],
    rayFade: true, // a low sun is on screen at the edge of the picture: the ring showed
    shadowBias: -0.0004,
    shadowNormalBias: 0.09,
    led: 1.6,
    shadeGlow: 1.4,
    groundLift: 4,
    hazeSun: 5,
    leaf: [0.75, 1.15, [1.0, 0.8, 0.25]],
    rim: 0.9,
    crownShadow: 0.42,
    casterCap: 1.5,
    dappleSun: 0.1,
    grade: [[0.88, 0.98, 1.14], [1.1, 1.0, 0.86], 1.14, 0.05],
    raySun: 0.4,
    motes: 260,
    beams: 3,
  },
};

/** ?time=sunset forces it; otherwise the last pick; otherwise day. Anything unknown is day. */
export function pickTime(params, storage) {
  let name = params && params.get('time');
  if (!name) {
    try {
      storage = storage || globalThis.localStorage;
      name = storage && storage.getItem(TIME_KEY);
    } catch {
      /* storage may be unavailable */
    }
  }
  return Object.hasOwn(TIME_NAMES, name) ? name : 'day';
}

/** Remember the pick. Returns false if it could not be stored (the caller then puts it in the URL). */
export function saveTime(name, storage) {
  try {
    storage = storage || globalThis.localStorage;
    storage.setItem(TIME_KEY, name);
    return storage.getItem(TIME_KEY) === name;
  } catch {
    return false;
  }
}

// --- Art style (docs/features/art-styles.md): an EXPERIMENT branch's switch. `watercolor` paints the
// same game as a hand-painted illustration: the same world, drawn with other light, washes for
// textures and a paper grade. It is built into shader text at boot, like the time of day, so it is
// decided once from the URL: `?style=default` is the look the game has always had, on the same
// build, to compare; `?style=watercolor` asks for the painted one, which is also what no parameter
// gives on this branch. In Node (no location: the tests) it is always `default`, and then nothing
// here changes a number or a line of GLSL.
export const STYLE_NAMES = { watercolor: 'Watercolour', ink: 'Ink and wash', default: 'Default' };
/** The style a URL asks for. No URL at all (Node) is `default`; a URL without a known `?style=` is the branch's own. */
export function pickStyle(params, fallback = 'watercolor') {
  if (!params) return 'default';
  const name = params.get('style');
  return Object.hasOwn(STYLE_NAMES, name) ? name : fallback;
}

// The watercolour's knobs. Colours linear unless said, as above. `time` holds what it changes of each
// time of day's light (merged over the preset; anything not named stays the preset's).
export const WATERCOLOR = {
  // --- light (env.js, the global light chunk) ---
  bands: [0.16, 0.56, 1.0], // direct light on solid things comes in washes: turned away, grazing, facing (of the sun)
  bandEdge: [0.0, 0.14, 0.38, 0.52], // N.L where the two steps between them lie (soft: a wet edge)
  leafSteps: 3, // foliage's light settles into this many washes
  shadowEdge: [0.12, 0.5], // a cast shadow's edge: the part of the soft shadow's ramp (0 shade .. 1 sun) that is kept, steepened (low, so half-shade counts as sun: dappled forest light stays light)
  dapple: [0.56, 0.66], // the canopy dapple beyond the shadow map likewise (0.5, 0.74 in the default style)
  // --- washes instead of photographs ---
  groundMip: 3.0, // times the ground photos' footprint (terrain.js): they melt into washes
  groundNormal: false, // the ground's normal maps are not read at all (flat washes, up to four reads fewer a pixel)
  water: [16, [0.03, 0.11, 0.3], [0.05, 0.3, 0.33], [0.5, 0.68, 0.72], 0.7, 0.75], // marbled washes: bands, deep blue, teal, pale streaks, how much, and the most the surface may mirror
  cloud: 0.6, // how much of the sky the clouds may cover (0.85 in the default style)
  skyRise: 0.3, // the exponent of the sky's rise from the horizon's paper to its blue (0.55 in the default style: lower is blue sooner)
  mottle: [0.3, 0.16], // pigment granulation in the world: cycles per metre, strength (it stays put as you ride)
  // --- the grade (post.js): paper, pooling, bleed ---
  rays: false, // no light shafts
  bloom: false, // no bloom: paper does not glow
  wobble: [34, 0.0022], // a hand's wobble on every edge: cycles per screen height, reach in screen heights
  pool: [0.0034, 1.6, 0.7], // pigment pools at colour edges: tap reach (screen heights), gain, darkest
  smear: 0.5, // 0..1 how far colour is dragged along an edge (never across it): brush strokes
  steps: [6, 0.65], // values settle into this many washes; how much of that (0 none .. 1 flat)
  paper: [0.99, 0.975, 0.945], // the paper's own colour (display space)
  lift: 0.07, // blacks lifted toward the shadow tint: no pigment is black
  shade: 0.45, // how far the darkest values go over to the shadow tint
  vignette: 0.1, // the dark vignette, what is left of it (0.34 in the default style)
  shadowTint: [0.36, 0.33, 0.56], // purple-blue shade (display space)
  lightTint: [1.04, 1.0, 0.94], // warm lights
  saturation: 1.15,
  grain: [0.04, 0.025], // paper tooth: fine grain, broad cloudiness
  edge: 0.1, // the picture fades toward bare paper at the corners (instead of a dark vignette)
  time: {
    day: {
      sun: [1.0, 0.84, 0.55],
      sunIntensity: 4.8,
      hemiSky: [0.42, 0.46, 0.95],
      hemiGround: [0.36, 0.28, 0.4],
      hemiIntensity: 2.5,
      envIntensity: 0.3,
      fog: [0.8, 0.82, 0.8], // pale: far things fade toward the paper, wet into wet (brighter than this ACES bleaches every hue out of the sky): far things fade to it, wet into wet
      fogSun: [1.0, 0.92, 0.72],
      scatter: [10, 0.35],
      zenith: [0.07, 0.25, 0.66],
      clouds: [
        [0.7, 0.74, 0.9],
        [1.3, 1.25, 1.14],
      ],
      ranges: [0.07, 0.15, 0.42], // far ranges as blue-violet washes (most of the sky a chase camera sees is these)
      glint: [1.2, 0.5],
      disc: [3, 0.9, 0.2],
      exposure: 1.2,
    },
    sunset: {
      hemiSky: [0.34, 0.34, 0.8],
      hemiIntensity: 2.4,
      exposure: 1.2,
      envIntensity: 0.3,
      glint: [1.2, 0.5],
      disc: [4, 1.4, 0.4],
      grade: null,
    },
  },
};

export const STYLE_NAME = pickStyle(typeof location !== 'undefined' ? new URLSearchParams(location.search) : null);
/** The style's knobs, or null for the look the game has always had (every line of style GLSL is then left out). */
export const STYLE = STYLE_NAME === 'watercolor' ? WATERCOLOR : null;

/** A time of day's preset as a style lights it: the preset itself (the same object) when there is no style. */
export function styled(preset, style, name) {
  const over = style && style.time && style.time[name];
  return over ? { ...preset, ...over } : preset;
}

/** The time of day for this page, decided once when the module loads (before any shader is built). */
export const TIME_NAME = pickTime(typeof location !== 'undefined' ? new URLSearchParams(location.search) : null);
export const TIME = styled(TIME_PRESETS[TIME_NAME], STYLE, TIME_NAME);
/** True for the ink-and-wash look (post.js, terrain.js, main.js read it). */
export const INK = STYLE_NAME === "ink";
