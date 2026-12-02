// Time of day (src/timeofday.js): the pick, remembered and overridden, and the day preset
// pinned to the numbers the game had before there was a choice, so day never changes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TIME_KEY, TIME_NAMES, TIME_PRESETS, TIME_NAME, TIME, pickTime, saveTime, STYLE_NAMES, STYLE_NAME, STYLE, WATERCOLOR, pickStyle, styled } from '../src/timeofday.js';
import { TIME_KEY, TIME_NAMES, TIME_PRESETS, TIME_NAME, TIME, pickTime, saveTime, pickStyle, STYLES, STYLE_NAMES, STYLE_NAME, ART } from '../src/timeofday.js';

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
  });
});

test('the sunset sun is low and ahead of a rider heading +z', () => {
  const s = TIME_PRESETS.sunset;
  assert.ok(s.sunElevation >= 4 && s.sunElevation <= 12, 'about 4 to 12 degrees up');
  assert.ok(Math.abs(s.sunAzimuth) > 15 && Math.abs(s.sunAzimuth) < 60, 'ahead and to one side');
});

// --- The art style switch (an experiment branch: docs/features/art-styles.md) ---

test('in Node there is no style: the tests and the autopilot see the game as it has always been', () => {
  assert.equal(pickStyle(null), 'default');
  assert.equal(STYLE_NAME, 'default');
  assert.equal(STYLE, null);
  assert.equal(styled(TIME_PRESETS.day, null, 'day'), TIME_PRESETS.day); // the same object, not a copy
});

test("?style= picks it; with none, or an unknown one, a page gets the branch's own (the watercolour)", () => {
  assert.equal(pickStyle(P('style=default')), 'default');
  assert.equal(pickStyle(P('style=watercolor')), 'watercolor');
  assert.equal(pickStyle(P('')), 'watercolor');
  for (const bad of ['Watercolor', 'constructor', '__proto__', 'toString', 'oil']) assert.equal(pickStyle(P('style=' + bad)), 'watercolor', bad);
  assert.equal(pickStyle(P(''), 'default'), 'default');
  assert.deepEqual(Object.keys(STYLE_NAMES).sort(), ['default', 'watercolor']);
});

test('a style changes only fields a time of day has, and leaves the preset itself alone', () => {
  const keys = Object.keys(TIME_PRESETS.day).sort();
  for (const name of Object.keys(TIME_NAMES)) {
    const before = JSON.stringify(TIME_PRESETS[name]);
    const t = styled(TIME_PRESETS[name], WATERCOLOR, name);
    assert.notEqual(t, TIME_PRESETS[name], name);
    assert.deepEqual(Object.keys(t).sort(), keys, name);
    assert.equal(JSON.stringify(TIME_PRESETS[name]), before, name);
  }
});

test('the watercolour has no light shafts and no bloom (its grade must cost no more than they did)', () => {
  assert.equal(WATERCOLOR.rays, false);
  assert.equal(WATERCOLOR.bloom, false);
});
// --- Art style (docs/features/art-styles.md): ?style=default is the look the game had, anything else the cartoon.

test('the art style: the cartoon unless ?style=default asks for the look the game had', () => {
  assert.equal(pickStyle(P('')), 'cartoon');
  assert.equal(pickStyle(P('style=cartoon')), 'cartoon');
  assert.equal(pickStyle(P('style=default')), 'default');
  for (const odd of ['Default', 'classic', 'constructor', '__proto__', '']) assert.equal(pickStyle(P('style=' + odd)), 'cartoon', odd);
  assert.deepEqual(Object.keys(STYLES).sort(), Object.keys(STYLE_NAMES).sort());
});

test('in Node there is no page: the module is on the look the game had, and the light is the preset itself', () => {
  assert.equal(pickStyle(null), 'default');
  assert.equal(STYLE_NAME, 'default');
  assert.equal(ART, null);
  assert.equal(STYLES.default, null);
  assert.equal(TIME, TIME_PRESETS.day);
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
