// The journey (?style=journey; src/timeofday.js, docs/features/art-styles.md): the look changes by SECTION of
// the trail. Which section a rider is in, the eased weights and the blended numbers are pure functions of the
// land's place records: tested here without a renderer. The land itself is never touched by a style.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { placeAt, PLACE_PERIOD, slotType } from '../src/world/land.js';
import { isVistaSlot } from '../src/world/vistaplan.js';
import { JOURNEY_STYLES, JOURNEY_MAP, JOURNEY_USES, JOURNEY_FADE, JOURNEY_BACK, journeyGate, journeyZone, JourneyFade, journeyLook, journeyLooks, TIME_PRESETS, TIME_NAMES, CARTOON, WATERCOLOR, styled } from '../src/timeofday.js';

const land = { placeAt, PLACE_PERIOD };
const END = 31200; // (the stretch CLAUDE.md measures features over)

test('every kind of place has a style; default, cartoon and watercolour are somewhere on the trail, ink nowhere', () => {
  const kinds = new Set();
  for (let k = 1; k * PLACE_PERIOD < END; k++) kinds.add(slotType(k));
  for (const kind of kinds) assert.ok(JOURNEY_STYLES.includes(JOURNEY_MAP[kind]), kind);
  assert.equal(JOURNEY_MAP.start, 'default'); // the ride begins in the game's own look
  const seen = new Set();
  for (let z = 0; z < END; z += 20) seen.add(journeyZone(z, land).style);
  // (the owner: "I don't really like ink and wash": no section wears it, so its grade is never compiled; ?style=ink is still there)
  assert.deepEqual([...seen].sort(), ['cartoon', 'default', 'watercolor']);
  assert.ok(!Object.values(JOURNEY_MAP).includes('ink'));
  assert.deepEqual(JOURNEY_USES, { default: true, cartoon: true, watercolor: true, ink: false });
});

test('the sections tile the trail: gates in order, each section from its gate to the next', () => {
  let last = journeyZone(0, land);
  assert.equal(last.k, 0);
  assert.equal(last.style, 'default');
  let changes = 0;
  for (let z = 1; z < END; z += 1) {
    const q = journeyZone(z, land);
    assert.ok(q.from <= z && z < q.to, `z ${z} lies in its own section`);
    if (q.k !== last.k) {
      changes++;
      assert.ok(q.k > last.k, 'slots in order');
      assert.equal(q.from, last.to, `z ${z}: the section begins where the last one ended`);
      assert.ok(q.from > z - 1 && q.from <= z, 'the look changes at the gate itself');
      assert.equal(q.from, journeyGate(q.k, land));
      assert.equal(q.style, JOURNEY_MAP[q.type]);
      assert.equal(q.type, placeAt(q.k).type);
    }
    last = q;
  }
  assert.ok(changes >= 50, `a new section about every ${PLACE_PERIOD} m (${changes})`);
});

test('the look changes where the view does: over a mountain crest, out of the trees at a clearing', () => {
  for (let k = 1; k * PLACE_PERIOD < END; k++) {
    const p = placeAt(k);
    const g = journeyGate(k, land);
    if (p.type === 'sidewinder') {
      assert.equal(g, p.k === k ? p.top : null); // one section for both its slots, from the top
      continue;
    }
    if (p.type === 'mountain') {
      assert.equal(g, p.s0, 'the crest');
      // the climb wears the look before; the way down (a vista's, too) the mountain's
      assert.notEqual(journeyZone(p.s0 - 5, land).k, k);
      assert.equal(journeyZone(p.s0 + 5, land).style, 'watercolor');
      if (isVistaSlot(k)) assert.equal(journeyZone(p.s0 + 200, land).style, 'watercolor');
    } else {
      assert.ok(g <= p.s0 - 60 && g >= p.s0 - 260, `${p.type}: on arrival, inside its own slot (${(p.s0 - g).toFixed(0)} m before)`);
      assert.equal(journeyZone(p.s0, land).k, k, 'the place itself wears its style');
    }
  }
  assert.equal(journeyZone(placeAt(1).s0, land).style, 'cartoon'); // the first meadow
});

test('crossing a gate eases the look over in JOURNEY_FADE seconds: never a cut, weights always sum to 1', () => {
  const f = new JourneyFade();
  const gate = journeyGate(1, land);
  let z = gate - 20;
  f.update(journeyZone(z, land), z, 0, true);
  assert.deepEqual(f.w, [1, 0, 0, 0]);
  const dt = 1 / 60;
  let prev = f.w.slice();
  let t = 0;
  let crossed = null;
  while (t < 6) {
    z += 9 * dt; // 20 mph
    t += dt;
    const w = f.update(journeyZone(z, land), z, dt);
    assert.ok(Math.abs(w[0] + w[1] + w[2] + w[3] - 1) < 1e-9);
    for (let i = 0; i < 4; i++) assert.ok(Math.abs(w[i] - prev[i]) < 0.02, `no step in the weights (${Math.abs(w[i] - prev[i])})`);
    if (crossed === null && z >= gate) crossed = t;
    if (crossed !== null && t - crossed > JOURNEY_FADE + 0.05) assert.deepEqual(w, [0, 1, 0, 0]);
    else if (crossed !== null && t - crossed > 0.2 && t - crossed < JOURNEY_FADE - 0.2) assert.ok(w[1] > 0 && w[1] < 1, 'mid-fade');
    prev = w.slice();
  }
  assert.ok(crossed !== null);
});

test('a jump (a respawn elsewhere, a checkpoint) takes the look at once; stopping on a gate does not flicker', () => {
  const f = new JourneyFade();
  const m = placeAt(2).s0;
  f.update(journeyZone(m + 50, land), m + 50, 0, true);
  assert.deepEqual(f.w, [0, 0, 1, 0]);
  // rolling back and forth a metre or two across the crest: the look stays the mountain's watercolour
  for (let i = 0; i < 600; i++) {
    const z = m + 2.5 * Math.sin(i * 0.05);
    f.update(journeyZone(z, land), z, 1 / 60);
  }
  assert.deepEqual(f.w, [0, 0, 1, 0]);
  // well back down the climb: the look turns back (the meadow's cartoon)
  for (let i = 0; i < 300; i++) f.update(journeyZone(m - JOURNEY_BACK - 2, land), m - JOURNEY_BACK - 2, 1 / 60);
  assert.deepEqual(f.w, [0, 1, 0, 0]);
});

test('a pure weight is that style: the blended numbers are the single styles own', () => {
  for (const time of Object.keys(TIME_NAMES)) {
    const L = journeyLooks(time);
    JOURNEY_STYLES.forEach((name, i) => {
      const w = [0, 0, 0, 0];
      w[i] = 1;
      assert.deepEqual(journeyLook(w, time), JSON.parse(JSON.stringify(L[i])), `${name} ${time}`);
    });
    // the default is the time of day's own light, the grade the game has always had
    const d = L[0];
    const t = TIME_PRESETS[time];
    assert.deepEqual([d.sun, d.sunIntensity, d.hemiSky, d.hemiIntensity, d.fog, d.zenith, d.exposure], [t.sun, t.sunIntensity, t.hemiSky, t.hemiIntensity, t.fog, t.zenith, t.exposure]);
    assert.deepEqual([d.vignette, d.glow, d.paint, d.ink, d.groundBlur, d.groundNormal, d.groundFlat, d.mottle, d.inkEdge, d.parallax, d.toon, d.marble, d.mirror], [0.34, 1, 0, 0, 1, 1.25, 0, 0, 0, 1, 0, 0, 1]);
    if (!t.grade) assert.deepEqual([d.gradeLo, d.gradeHi, d.gradeK], [[0.96, 1.0, 1.05], [1.04, 1.0, 0.95], [0.05, 0.9, 1.07, 0]]);
    else assert.deepEqual([d.gradeLo, d.gradeHi, d.gradeK], [t.grade[0], t.grade[1], [0.02, 0.55, t.grade[2], t.grade[3]]]);
    // the styles' own tables
    const c = styled(t, CARTOON, time);
    assert.deepEqual([L[1].sun, L[1].hemiSky, L[1].groundBlur, L[1].groundFlat, L[1].vignette, L[1].toon], [c.sun, c.hemiSky, CARTOON.ground.blur, CARTOON.ground.flat, CARTOON.vignette, 1]);
    const wc = styled(t, WATERCOLOR, time);
    assert.deepEqual([L[2].fog, L[2].exposure, L[2].paint, L[2].glow, L[2].groundNormal, L[2].skyRise], [wc.fog, wc.exposure, 1, 0, 0, WATERCOLOR.skyRise]);
    assert.deepEqual([L[3].ink, L[3].glow, L[3].inkEdge, L[3].paint, L[3].sun], [1, 0, 1, 0, t.sun]);
  }
  // half way between two: half way between their numbers
  const h = journeyLook([0.5, 0, 0.5, 0], 'day');
  const L = journeyLooks('day');
  assert.ok(Math.abs(h.fog[0] - (L[0].fog[0] + L[2].fog[0]) / 2) < 1e-12);
  assert.ok(Math.abs(h.paint - 0.5) < 1e-12);
});

test('the journey reads the land and never writes it', () => {
  const before = JSON.stringify(placeAt(3));
  for (let z = 0; z < 6000; z += 7) journeyZone(z, land);
  assert.equal(JSON.stringify(placeAt(3)), before);
});
