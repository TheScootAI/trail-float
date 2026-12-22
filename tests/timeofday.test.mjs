// Time of day (src/timeofday.js): the pick, remembered and overridden, and the day preset
// pinned to the numbers the game had before there was a choice, so day never changes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as timeofday from '../src/timeofday.js';
import { TIME_KEY, TIME_NAMES, TIME_PRESETS, TIME_NAME, TIME, pickTime, saveTime, headlightWanted, headlightLevel, HEADLIGHT_QUALITIES, styled, STYLES, ART } from '../src/timeofday.js';
import { STYLE_NAME } from '../src/styles.js';

const store = (init = {}) => {
  const m = new Map(Object.entries(init));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), m };
};
const P = (q) => new URLSearchParams(q);

test('day is the default, with nothing stored and nothing asked', () => {
  assert.equal(pickTime(P(''), store()), 'day');
  assert.equal(pickTime(null, store()), 'day');
  // in Node there is no location: the module itself is on day
  assert.equal(TIME_NAME, 'day');
  assert.equal(TIME, TIME_PRESETS.day);
});

test('a stored pick is remembered, ?time= overrides it', () => {
  assert.equal(pickTime(P(''), store({ [TIME_KEY]: 'sunset' })), 'sunset');
  assert.equal(pickTime(P('time=sunset'), store()), 'sunset');
  assert.equal(pickTime(P('time=day'), store({ [TIME_KEY]: 'sunset' })), 'day');
  assert.equal(pickTime(P('time=sunset'), store({ [TIME_KEY]: 'day' })), 'sunset');
});

test('anything unknown falls back to day', () => {
  for (const bad of ['night', 'SUNSET', '', 'constructor', '__proto__', 'toString']) {
    assert.equal(pickTime(P(''), store({ [TIME_KEY]: bad })), 'day', bad);
    if (bad) assert.equal(pickTime(P('time=' + bad), store()), 'day', bad);
  }
  const broken = {
    getItem() {
      throw new Error('denied');
    },
    setItem() {
      throw new Error('denied');
    },
  };
  assert.equal(pickTime(P(''), broken), 'day');
  assert.equal(saveTime('sunset', broken), false);
});

test('saving a pick stores it under tf-time', () => {
  const s = store();
  assert.equal(TIME_KEY, 'tf-time');
  assert.equal(saveTime('sunset', s), true);
  assert.equal(s.m.get('tf-time'), 'sunset');
  assert.equal(pickTime(P(''), s), 'sunset');
});

test('every name has a preset with the same fields as day', () => {
  const keys = Object.keys(TIME_PRESETS.day).sort();
  for (const name of Object.keys(TIME_NAMES)) assert.deepEqual(Object.keys(TIME_PRESETS[name]).sort(), keys, name);
});

test('the day preset is exactly the light the game had before (written out here, not read back)', () => {
  assert.deepEqual(TIME_PRESETS.day, {
    sunElevation: 35,
    sunAzimuth: 28,
    sun: [1.0, 0.9, 0.74],
    sunIntensity: 4.2,
    fog: [0.52, 0.64, 0.68],
    fogSun: [1.0, 0.86, 0.62],
    scatter: [6, 0.55],
    ranges: [0.2, 0.33, 0.4],
    zenith: [0.16, 0.36, 0.72],
    band: null,
    clouds: [
      [0.72, 0.76, 0.82],
      [1.25, 1.18, 1.05],
    ],
    disc: [14, 1.6, 0.22],
    discBehindHills: false,
    hemiSky: [0.52, 0.66, 0.82],
    hemiGround: [0.3, 0.3, 0.16],
    hemiIntensity: 1.9,
    envIntensity: 0.4,
    fogScale: 1,
    exposure: 1.0,
    bloom: 0.22,
    rays: 1.5,
    rayLum: [1.15, 2.6],
    glint: [9, 2.2],
    rayTint: [1.0, 0.9, 0.72],
    rayFade: false,
    raySmooth: 0,
    shadowBias: -0.0002,
    shadowNormalBias: 0.05,
    led: 1,
    shadeGlow: 1,
    groundLift: 0,
    hazeSun: 0,
    leaf: [0.6, 0.75, [0.95, 1.05, 0.42]],
    rim: 0,
    crownShadow: 1,
    casterCap: 1,
    dappleSun: 0,
    grade: null,
    raySun: 0,
    motes: 0,
    beams: 0,
    headlight: null,
  });
});

test('the sunset sun is low and ahead of a rider heading +z', () => {
  const s = TIME_PRESETS.sunset;
  assert.ok(s.sunElevation >= 4 && s.sunElevation <= 12, 'about 4 to 12 degrees up');
  assert.ok(Math.abs(s.sunAzimuth) > 15 && Math.abs(s.sunAzimuth) < 60, 'ahead and to one side');
});

// The board's headlight (docs/features/headlight.md): decided once at boot, a sunset on High or Ultra only.
test('the headlight: never by day, at a sunset on High and Ultra only, ?headlight= forces it', () => {
  const { day, sunset } = TIME_PRESETS;
  assert.equal(day.headlight, null);
  assert.deepEqual(HEADLIGHT_QUALITIES, ['high', 'ultra']);
  for (const q of ['low', 'medium', 'high', 'ultra']) {
    assert.equal(headlightWanted(day, q, P('')), false, 'day ' + q);
    assert.equal(headlightWanted(day, q, P('headlight=1')), false, 'day forced ' + q);
    assert.equal(headlightWanted(sunset, q, P('')), q === 'high' || q === 'ultra', 'sunset ' + q);
    assert.equal(headlightWanted(sunset, q, P('headlight=0')), false, 'sunset off ' + q);
    assert.equal(headlightWanted(sunset, q, P('headlight=1')), true, 'sunset forced ' + q);
  }
  assert.equal(headlightWanted(sunset, 'high', null), true);
  const h = sunset.headlight;
  assert.ok(h.decay > 0 && h.intensity > 0 && h.distance > 0 && h.angle > 0 && h.angle < 60, 'a warm spot (its shape: tests/headlight.test.mjs)');
});

test('the headlight is on while riding (and paused) at full detail only: the first thing shed', () => {
  assert.equal(headlightLevel('riding', 0), 1);
  assert.equal(headlightLevel('paused', 0), 1);
  for (const s of ['menu', 'workshop', 'over']) assert.equal(headlightLevel(s, 0), 0, s);
  for (const shed of [1, 2, 3, 4]) assert.equal(headlightLevel('riding', shed), 0, 'shed ' + shed);
  assert.equal(headlightLevel('riding', 0, true), 0, 'off in a wipe-out');
  assert.equal(headlightLevel('riding', 0, false), 1);
});

// --- Art styles in the light. The pick is src/styles.js's alone (tests/styles.test.mjs). The watercolour and the
// storybook were removed (2026-12-05: "Remove water color art style", "Remove storybook art style."): no knobs left.

test('in Node there is no style: the tests and the autopilot see the game as it has always been', () => {
  assert.equal(STYLE_NAME, 'default');
  assert.equal(TIME, TIME_PRESETS[TIME_NAME], 'Original lights with the preset object itself');
  assert.equal(styled(TIME_PRESETS.day, null, 'day'), TIME_PRESETS.day); // the same object, not a copy
});

test('timeofday.js picks no style: styles.js is the one registry; the watercolour and storybook knobs are gone', async () => {
  for (const gone of ['pickStyle', 'STYLE_NAMES', 'STYLE_NAME', 'STYLE', 'WATERCOLOR', 'STORYBOOK', 'WASH', 'WASH_RANGE', 'pickWash']) assert.equal(timeofday[gone], undefined, gone);
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(new URL('../src/timeofday.js', import.meta.url), 'utf8');
  assert.ok(src.includes("import { STYLE_NAME, CLEAR_LIGHT, LOOK2 } from './styles.js';")); // (CLEAR_LIGHT, LOOK2: Original's own flags, decided in styles.js)
  assert.ok(!/'watercolor'|'storybook'|WATERCOLOR|STORYBOOK/.test(src.replace(/\/\/.*$/gm, '')), 'no watercolour or storybook knobs left');
  assert.equal(timeofday.OBJECTS, undefined, 'no OBJECTS: a kit is styles.js KIT');
  assert.ok(!/\bpickStyle\b|STYLE_NAMES|location\.search\)[^;]*style/.test(src.replace(/\/\/.*$/gm, '')), 'no second pick');
  // the grade and the shaders keep none of the watercolour's text
  for (const file of ['../src/post.js', '../src/world/env.js', '../src/world/terrain.js', '../src/world/trees.js', '../src/world/water.js', '../src/world/forest.js', '../src/world/groundcover.js']) {
    const t = readFileSync(new URL(file, import.meta.url), 'utf8');
    assert.ok(!/\bSTYLE\b(?!_)|uWash|owBandNL|OW_NO_MOTTLE|washMottle|tPaper/.test(t.replace(/PAPER_STYLE|STYLE_NAME/g, '').replace(/\/\/.*$/gm, '')), file);
  }
});

test('a style changes only fields a time of day has, and leaves the preset itself alone', () => {
  const keys = Object.keys(TIME_PRESETS.day).sort();
  for (const name of Object.keys(TIME_NAMES)) {
    const before = JSON.stringify(TIME_PRESETS[name]);
    const t = styled(TIME_PRESETS[name], STYLES.cartoon, name);
    assert.notEqual(t, TIME_PRESETS[name], name);
    assert.deepEqual(Object.keys(t).sort(), keys, name);
    assert.equal(JSON.stringify(TIME_PRESETS[name]), before, name);
  }
});

// --- The cartoon's knobs (docs/features/style-cartoon.md): ART, keyed on styles.js's STYLE_NAME ---

test('in Node the cartoon is off too: ART is null and the light is the preset itself', () => {
  assert.equal(ART, null);
  assert.equal(STYLES.default, null);
  assert.equal(TIME, TIME_PRESETS[TIME_NAME]);
});

test('ART follows STYLE_NAME (the cartoon or Pixar)', async () => {
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(new URL('../src/timeofday.js', import.meta.url), 'utf8');
  assert.match(src, /export const ART = STYLE_NAME === 'cartoon' \? STYLES\.cartoon : STYLE_NAME === 'pixar' \? STYLES\.pixar : null;/);
  assert.match(src, /export const TIME = styled\(TIME_PRESETS\[TIME_NAME\], ART \|\| PAPER_STYLE \|\| \(CLEAR_LIGHT \? CLEAR : null\), TIME_NAME\);/ /* (Clear Light: Original only, styles.js CLEAR_LIGHT) */);
});

test('the cartoon and Pixar keep the sunset headlight', () => {
  for (const id of ['cartoon', 'pixar']) {
    for (const t of Object.values(STYLES[id].time)) assert.equal(t.headlight, undefined, id);
    const t = styled(TIME_PRESETS.sunset, STYLES[id], 'sunset');
    assert.equal(t.headlight, TIME_PRESETS.sunset.headlight, id);
    assert.equal(headlightWanted(t, 'high', P('')), true, id);
    assert.equal(headlightWanted(styled(TIME_PRESETS.day, STYLES[id], 'day'), 'high', P('')), false, id);
  }
});

test('a style only overlays light the time of day already has, for every time of day', () => {
  const keys = new Set(Object.keys(TIME_PRESETS.day));
  for (const [name, style] of Object.entries(STYLES)) {
    if (!style) continue;
    assert.deepEqual(Object.keys(style.time).sort(), Object.keys(TIME_NAMES).sort(), name);
    for (const [time, over] of Object.entries(style.time)) {
      for (const k of Object.keys(over)) assert.ok(keys.has(k), `${name}.${time}.${k} is not a light the presets have`);
      // where the sun stands (and with it every shadow, the caster set and the pop-in rules) is the time of day's alone
      for (const k of ['sunElevation', 'sunAzimuth', 'casterCap', 'crownShadow', 'fogScale']) assert.ok(!(k in over), `${name}.${time} moves ${k}`);
    }
  }
});
