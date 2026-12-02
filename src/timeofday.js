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

// --- Art styles (docs/features/art-styles.md). A style is a LOOK only: nothing in the world, the physics, the
// pickers, the menus or the sound reads it. It is decided once, from the URL (never stored), and built into
// shader text at boot like the time of day:
//   ?style=default     the look the game has always had (every line of style GLSL is left out of its text)
//   ?style=cartoon     Pixar-ish (CARTOON, read as ART)
//   ?style=watercolor  a painted illustration (WATERCOLOR, read as STYLE)
//   ?style=ink         pen and ink and wash (INK; its knobs are in post.js and terrain.js)
//   ?style=journey     the look changes by SECTION of the trail as you ride (JOURNEY, below): one set of
//                      shaders whose style numbers are uniforms. This branch's default in a browser.
// In Node (no location: the tests, the autopilot) the style is always `default`: TIME is the preset itself.
export const STYLE_NAMES = { journey: 'Journey', cartoon: 'Cartoon', watercolor: 'Watercolour', ink: 'Ink and wash', default: 'Default' };
export const DEFAULT_STYLE = 'journey';
/** The style a URL asks for. No URL at all (Node) is `default`; a URL without a known `?style=` is the branch's own. */
export function pickStyle(params, fallback = DEFAULT_STYLE) {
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
  water: [10, [0.03, 0.11, 0.3], [0.05, 0.3, 0.33], [0.5, 0.68, 0.72], 0.55, 0.75], // marbled washes: bands, deep blue, teal, pale streaks, how much, and the most the surface may mirror (16 bands at 0.7 were busy: they drift with the ripples)
  cloud: 0.6, // how much of the sky the clouds may cover (0.85 in the default style)
  skyRise: 0.3, // the exponent of the sky's rise from the horizon's paper to its blue (0.55 in the default style: lower is blue sooner)
  mottle: [0.3, 0.16], // pigment granulation in the world: cycles per metre, strength (it stays put as you ride)
  // --- the grade (post.js): paper, pooling, bleed ---
  rays: false, // no light shafts
  bloom: false, // no bloom: paper does not glow
  // (no wobble: reading the scene off its place by a noise on the paper made every edge swim while riding. Nothing in
  // the grade moves the picture, and the paper only tints it; tools/swim.cjs is the check)
  pool: [0.0034, 1.6, 0.7], // pigment pools at colour edges: tap reach (screen heights), gain, darkest
  smear: 0.5, // 0..1 how far colour is dragged along an edge (never across it): brush strokes
  steps: [6, 0.65, 0.25], // values settle into this many washes; how much of that (0 none .. 1 flat); where in a step its soft edge starts (0 all soft .. 0.5 a hard line)
  paper: [0.99, 0.975, 0.945], // the paper's own colour (display space)
  lift: 0.07, // blacks lifted toward the shadow tint: no pigment is black
  shade: 0.45, // how far the darkest values go over to the shadow tint
  vignette: 0.1, // the dark vignette, what is left of it (0.34 in the default style)
  shadowTint: [0.36, 0.33, 0.56], // purple-blue shade (display space)
  lightTint: [1.04, 1.0, 0.94], // warm lights
  saturation: 1.15,
  grain: [0.03, 0.01], // paper tooth: fine grain, broad cloudiness (both fixed to the screen, so kept faint: they tint, the picture moves under them)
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

// Pixar-ish: a warm key light, teal-blue shade, clean saturated colour, soft materials, a rim of light.
// The owner: "try a different art style that is a bit more cartoony.  Rounded and smooth.  Bright and colorful.
// Same game, same layout, just different style."; "for cartoony i an thinking pixarish?".
export const CARTOON = {
  time: {
    day: {
      sun: [1.0, 0.86, 0.6],
      sunIntensity: 4.5,
      fog: [0.44, 0.63, 0.92], // a clean blue haze (the sky at the horizon is this colour too)
      fogSun: [1.0, 0.9, 0.7],
      scatter: [8, 0.38], // (a cleaner sky toward the sun)
      ranges: [0.3, 0.3, 0.56], // pale violet far hills
      zenith: [0.07, 0.27, 0.8],
      clouds: [
        [0.8, 0.85, 1.0],
        [1.3, 1.28, 1.24],
      ],
      hemiSky: [0.38, 0.68, 1.0], // what fills the shade: teal-blue
      hemiGround: [0.36, 0.4, 0.24],
      hemiIntensity: 2.5,
      leaf: [0.8, 1.2, [1.0, 1.08, 0.38]],
      rim: 0.6,
      bloom: 0.26,
      glint: [5, 2.2], // (the water is brighter: a softer glint, or its bloom hides the stepping stones)
      grade: [[0.84, 1.0, 1.14], [1.07, 1.0, 0.9], 1.3, 0.03],
    },
    sunset: {
      hemiSky: [0.26, 0.42, 0.8],
      hemiIntensity: 1.8,
      leaf: [0.85, 1.3, [1.0, 0.8, 0.25]],
      rim: 1.1,
      grade: [[0.84, 0.98, 1.18], [1.1, 1.0, 0.86], 1.3, 0.05],
    },
  },
  cloud: [0.54, 0.66], // the sky's cloud cover: noise from, to (0.5, 0.78 in the classic look): bigger, rounder, whiter
  vignette: 0.2, // (0.34)
  // plants and props (groundcover.js): [saturation, gain] for the grass cards, the flower cards and the scanned plants; rocks,
  // stumps and logs read from a coarser mip (`bias`), bumps at `normal`, `mossy` of the way to `moss` on what faces up
  cover: {
    grass: [1.35, [0.72, 1.18, 0.62]],
    flower: [1.5, [1.12, 1.12, 1.12]],
    plant: [1.4, [0.85, 1.25, 0.7]],
    rock: { bias: 2.5, sat: 0.7, gain: [1.05, 1.02, 1.2], normal: 0.45, moss: [0.13, 0.25, 0.045], mossy: 0.7 },
  },
  // water (water.js): the shallows, the deep, the dark line of the far bank in the mirror
  water: { shallow: [0.08, 0.34, 0.42], deep: [0.015, 0.13, 0.33], bank: [0.04, 0.16, 0.08] },
  // trees (trees.js): a leaf card is a drawn rounded clump, [light, mid, shade, a lobe's edge] per leaf type; `thin` is [every n-th card,
  // grown by] for the full mesh, the mid level and the shadow casters (all cards, then 2 x 1.38 and 6 x 2.35 in the classic look)
  foliage: {
    leaf: { oak: ['#9ad63a', '#4c9c2a', '#226a3c', '#3a8830'], ash: ['#b2e04a', '#5eae30', '#2a7844', '#489a36'], aspen: ['#ffe95e', '#f2bd2c', '#b4741c', '#dc9f24'], pine: ['#7cc848', '#2c8a3c', '#17584a', '#237a42'] },
    thin: [[2, 1.12], [3, 1.36], [8, 2.5]],
    near: [1.8, 4.5], // leaves dither away between these distances from the camera (m): a solid clump must not hide the rider
  },
  // bark: `flat` of the way to `color` (times the photo's own light and dark), bumps at `normal` (1.4), trunks `flare` wider at the root
  bark: { color: [0.36, 0.13, 0.065], aspen: [0.5, 0.48, 0.42], flat: 0.75, normal: 0.6, flare: 0.5 },
  // the ground (terrain.js): the photos read from a coarser mip (`blur` times the footprint), their bumps flattened
  // (`normal`, 1.25 in the classic look), each layer `flat` of the way to its own clean colour, more of the floor grass
  ground: { blur: 4, normal: 0.4, flat: 0.55, grassy: 0.08, needles: [0.2, 0.115, 0.05], leaves: [0.27, 0.18, 0.06], grass: [0.115, 0.28, 0.036], trail: [0.7, 0.28, 0.075] },
};

/** Each style's knobs (null: none of its own in this table; ink's are in post.js and terrain.js, the journey's below). */
export const STYLES = { default: null, cartoon: CARTOON, watercolor: WATERCOLOR, ink: null, journey: null };

/** A time of day's preset as a style lights it: the preset itself (the same object) when the style has no `time`. */
export function styled(preset, style, name) {
  const over = style && style.time && style.time[name];
  return over ? { ...preset, ...over } : preset;
}

/** The time of day and the art style for this page, decided once when the module loads (before any shader is built). */
const PARAMS = typeof location !== 'undefined' ? new URLSearchParams(location.search) : null;
export const TIME_NAME = pickTime(PARAMS);
export const STYLE_NAME = pickStyle(PARAMS);
/** The cartoon's numbers for the renderers, or null (every line of GLSL they stand for is then left out). */
export const ART = STYLE_NAME === 'cartoon' ? CARTOON : null;
/** The watercolour's knobs, or null. */
export const STYLE = STYLE_NAME === 'watercolor' ? WATERCOLOR : null;
/** True for the ink-and-wash look (post.js, terrain.js, main.js read it). */
export const INK = STYLE_NAME === 'ink';
/** True for the journey: the look changes by section (the renderers then take their style numbers from uniforms). */
export const JOURNEY = STYLE_NAME === 'journey';
export const TIME = styled(TIME_PRESETS[TIME_NAME], ART || STYLE, TIME_NAME);

// --- The journey (?style=journey; docs/features/art-styles.md). The owner: "Maybe even have one where the art
// style changes in different sections when you come out of the forest or over a hill or something."; then "it
// would be by section. I don't expect a tree in front of me to transform from one art style to another. I
// expect to come over a ridge and the other side is different, out of the trees to a different style, etc."
//
// The trail is cut into sections at each place's own doorstep (journeyGate): the crest of a mountain, the top
// of a Sidewinder, the edge of a meadow's or a lake's clearing, a little before a stream, a cabin or a river.
// From a gate to the next the land wears the style of that place's kind (JOURNEY_MAP), and the looks meet in a
// front fixed to the world at each gate ("The front", below): nothing is compiled and nothing is swapped.
// All of it is pure (no three.js, no DOM): the land's records come in as an argument, `{ placeAt, PLACE_PERIOD }`
// of world/land.js.
export const JOURNEY_STYLES = ['default', 'cartoon', 'watercolor', 'ink']; // the order of every weight vector below
export const JOURNEY_MAP = {
  start: 'default', // the forest the ride begins in
  meadow: 'cartoon', // out of the trees: bright and clean
  mountain: 'watercolor', // over the crest
  stream: 'default',
  lake: 'watercolor',
  cabin: 'cartoon',
  river: 'default',
  greatlake: 'watercolor',
  sidewinder: 'default',
};
/** Which styles a section can wear (post.js compiles the grade's programs for these only, at the start). */
export const JOURNEY_USES = Object.fromEntries(JOURNEY_STYLES.map((s) => [s, Object.values(JOURNEY_MAP).includes(s)]));
const GATE_LEAD = 60; // m before a small place's centre (a stream, a cabin, a river) that its section begins

/** Where slot k's section begins along the trail (m), or null when the slot has no place of its own. */
export function journeyGate(k, land) {
  const p = k >= 1 ? land.placeAt(k) : null;
  if (!p) return null;
  if (p.type === 'sidewinder') return p.k === k ? p.top : null; // (one record for both its slots)
  if (p.type === 'mountain') return p.s0; // the crest: the other side is different
  return p.s0 - Math.max(p.half || 0, GATE_LEAD); // where the trees open, or the water comes into view
}

/**
 * The section that holds trail position z: { k (the slot whose place it begins at; 0 before the first),
 * type, style, from (its gate; -Infinity for the start), to (the next gate) }.
 */
export function journeyZone(z, land) {
  const at = { k: 0, type: 'start', style: JOURNEY_MAP.start, from: -Infinity, to: Infinity };
  // (a Sidewinder's gate is up to a slot and a half before its second slot's centre: look from two slots back)
  const k0 = Math.round(z / land.PLACE_PERIOD);
  for (let k = k0 + 2; k >= 1 && k >= k0 - 3; k--) {
    const g = journeyGate(k, land);
    if (g === null) continue;
    if (g > z) {
      at.to = g;
      continue;
    }
    const p = land.placeAt(k);
    at.k = k;
    at.type = p.type;
    at.style = JOURNEY_MAP[p.type] || 'default';
    at.from = g;
    break;
  }
  return at;
}

// --- The front. The owner: "I was hoping the transition would be like you see the different style coming in the
// horizon and then you cross over into it. right now it just morphs to the new style."
//
// The look is a function of WORLD POSITION along the trail, not of time: every point of the world wears the
// style of the section its own z lies in, and between two sections the styles' numbers blend across a band
// FRONT_WIDTH metres deep, centred on the gate. Nothing eases in time: a point's look never changes, whoever
// looks at it and from wherever, so a rider sees the next section's look ahead on the horizon, rides up to the
// front and through it (and can park in it, or come back: no hysteresis is needed).
// The renderers work the same function out per fragment (env.js FRONT_GLSL mirrors frontWeights; the test holds
// the numbers) from one small uniform, the gates round the camera (frontUniform).
export const FRONT_WIDTH = 80; // m: the depth of the band a look turns into the next across (centred on the gate)
export const FRONT_GATES = 6; // the nearest gates the shaders know (three sections each way: nothing nearer than FRONT_CLEAR enters or leaves)
export const FRONT_CLEAR = 900; // m: every gate within this of the camera is one of them (the test walks the trail)
// The sky, and the haze as it hides a thing, wear the look of the land FRONT_SKY / fog density along the view
// (420 m on High in the forest, where the haze hides 95% by 280 m), at most FRONT_SKY_MAX: so the next look shows
// first in the sky and in the far haze ahead, and comes down the picture as the gate comes near.
export const FRONT_SKY = 2.6;
export const FRONT_SKY_MAX = 700;
/** The sky's distance (m) for a fog density (three's FogExp2). */
export const frontSky = (density) => Math.min(FRONT_SKY_MAX, FRONT_SKY / Math.max(density, 1e-6));

/** 0 behind a gate's band, 1 ahead of it, a smoothstep across it (the GLSL's own formula). */
export function frontStep(z, gate, width = FRONT_WIDTH) {
  const t = Math.min(1, Math.max(0, (z - gate) / width + 0.5));
  return t * t * (3 - 2 * t);
}

/**
 * The gates round trail position z, in order: { base: the style below the first of them, gates: [{ z, style }] }
 * (`style` is the look from that gate on). The `n` nearest to z, as one run.
 */
export function journeyFront(z, land, n = FRONT_GATES) {
  const here = journeyZone(z, land);
  const back = []; // nearest first
  const fore = [];
  let q = here;
  while (back.length < n && q.from > -Infinity) {
    const before = journeyZone(q.from - 0.01, land);
    back.push({ z: q.from, style: q.style, below: before.style });
    q = before;
  }
  q = here;
  while (fore.length < n && q.to < Infinity) {
    const next = journeyZone(q.to + 0.01, land);
    if (next.from !== q.to) break; // (never: the sections tile the trail)
    fore.push({ z: q.to, style: next.style, below: q.style });
    q = next;
  }
  const gates = [];
  let i = 0;
  let j = 0;
  while (gates.length < n && (i < back.length || j < fore.length)) {
    if (j >= fore.length || (i < back.length && z - back[i].z <= fore[j].z - z)) gates.unshift(back[i++]);
    else gates.push(fore[j++]);
  }
  return { base: gates.length ? gates[0].below : here.style, gates: gates.map((g) => ({ z: g.z, style: g.style })) };
}

/** The look at world position z as weights of JOURNEY_STYLES (they sum to 1). Writes and returns `out`. */
export function frontWeights(z, front, out = [0, 0, 0, 0], width = FRONT_WIDTH) {
  for (let i = 0; i < 4; i++) out[i] = JOURNEY_STYLES[i] === front.base ? 1 : 0;
  let last = JOURNEY_STYLES.indexOf(front.base);
  for (const g of front.gates) {
    const i = JOURNEY_STYLES.indexOf(g.style);
    const s = frontStep(z, g.z, width);
    out[last] -= s;
    out[i] += s;
    last = i;
  }
  return out;
}

/**
 * The front as the shaders take it: (FRONT_GATES + 1) vec4s in `out` (a Float32Array). Each gate is
 * [z, the change there in the cartoon's share, the watercolour's, the ink's]; the last is [the three shares
 * below the first gate, `sky`: the sky's distance in metres, frontSky()]. `pin` (weights of JOURNEY_STYLES) is one look everywhere.
 */
export function frontUniform(front, sky, out, pin = null) {
  const n = (out.length >> 2) - 1;
  out.fill(0);
  for (let g = 0; g < n; g++) out[g * 4] = 1e9; // (no gate: far ahead, and it changes nothing)
  const base = pin || JOURNEY_STYLES.map((s) => (s === front.base ? 1 : 0));
  out.set([base[1], base[2], base[3], sky], n * 4);
  if (pin) return out;
  let last = JOURNEY_STYLES.indexOf(front.base);
  front.gates.slice(0, n).forEach((g, k) => {
    const i = JOURNEY_STYLES.indexOf(g.style);
    out[k * 4] = g.z;
    if (last > 0) out[k * 4 + last] -= 1;
    if (i > 0) out[k * 4 + i] += 1;
    last = i;
  });
  return out;
}

// What each style is in the journey: only what can be a uniform or a light's own number. Colours linear.
// Built from the single styles' own tables above, so a pure weight gives that style's numbers.
const GENTLE = [[0.96, 1.0, 1.05], [1.04, 1.0, 0.95], [0.05, 0.9, 1.07, 0]]; // the day's own split tone (post.js), as [shade, light, [from, to, saturation, contrast]]
function journeyStyleLook(name, timeName) {
  const t = styled(TIME_PRESETS[timeName], STYLES[name], timeName);
  const toon = name === 'cartoon';
  const wc = name === 'watercolor';
  const ink = name === 'ink';
  const G = CARTOON.ground;
  return {
    // lights and haze (three's own objects: env.js sets them)
    sun: t.sun,
    sunIntensity: t.sunIntensity,
    hemiSky: t.hemiSky,
    hemiGround: t.hemiGround,
    hemiIntensity: t.hemiIntensity,
    envIntensity: t.envIntensity,
    fog: t.fog,
    exposure: t.exposure,
    // (the same lights as the shaders take them, per fragment: colour times intensity)
    sunLight: t.sun.map((c) => c * t.sunIntensity),
    hemiSkyLight: t.hemiSky.map((c) => c * t.hemiIntensity),
    hemiGroundLight: t.hemiGround.map((c) => c * t.hemiIntensity),
    // the sky dome (env.js) and the water's mirror of it
    zenith: t.zenith,
    ranges: t.ranges,
    cloudLo: t.clouds[0],
    cloudHi: t.clouds[1],
    cloudEdge: toon ? CARTOON.cloud : [0.5, 0.78],
    cloudCover: wc ? WATERCOLOR.cloud : 0.85,
    skyRise: wc ? WATERCOLOR.skyRise : 0.55,
    // the grade (post.js)
    gradeLo: t.grade ? t.grade[0] : GENTLE[0],
    gradeHi: t.grade ? t.grade[1] : GENTLE[1],
    gradeK: t.grade ? [0.02, 0.55, t.grade[2], t.grade[3]] : GENTLE[2],
    vignette: wc ? WATERCOLOR.vignette : toon ? CARTOON.vignette : ink ? 0 : 0.34,
    glow: wc || ink ? 0 : 1, // light shafts and bloom: paper does not glow
    paint: wc ? 1 : 0, // the watercolour's paper, pooling and bleed
    ink: ink ? 1 : 0, // the pen lines, washes and hatching
    // the ground (terrain.js)
    groundBlur: toon ? G.blur : wc ? WATERCOLOR.groundMip : ink ? 4 : 1,
    groundNormal: toon ? G.normal : wc || ink ? 0 : 1.25,
    groundFlat: toon ? G.flat : 0,
    grassy: toon ? G.grassy : 0,
    mottle: wc ? WATERCOLOR.mottle[1] * 2 : 0,
    inkEdge: ink ? 1 : 0,
    parallax: name === 'default' ? 1 : 0,
    // the water (water.js)
    waterShallow: toon ? CARTOON.water.shallow : [0.11, 0.17, 0.12],
    waterDeep: toon ? CARTOON.water.deep : [0.014, 0.05, 0.05],
    waterBank: toon ? CARTOON.water.bank : [0.035, 0.07, 0.04],
    marble: wc ? WATERCOLOR.water[4] : 0,
    mirror: wc ? WATERCOLOR.water[5] : 1,
    // plants, bark and rocks (groundcover.js, trees.js): how far toward the cartoon's clean colours
    toon: toon ? 1 : 0,
  };
}
const _looks = new Map();
/** The four styles' numbers for a time of day, in JOURNEY_STYLES' order. */
export function journeyLooks(timeName) {
  if (!_looks.has(timeName)) _looks.set(timeName, JOURNEY_STYLES.map((s) => journeyStyleLook(s, timeName)));
  return _looks.get(timeName);
}

/** The look for weights `w` (of JOURNEY_STYLES): every number the weighted sum of the four styles'. Writes and returns `out`. */
export function journeyLook(w, timeName, out = {}) {
  const L = journeyLooks(timeName);
  for (const key of Object.keys(L[0])) {
    const a = L[0][key];
    if (typeof a === 'number') {
      out[key] = w[0] * a + w[1] * L[1][key] + w[2] * L[2][key] + w[3] * L[3][key];
    } else {
      const o = out[key] || (out[key] = new Array(a.length));
      for (let i = 0; i < a.length; i++) o[i] = w[0] * a[i] + w[1] * L[1][key][i] + w[2] * L[2][key][i] + w[3] * L[3][key][i];
    }
  }
  return out;
}
