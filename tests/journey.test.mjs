// The journey (?style=journey; src/timeofday.js, docs/features/art-styles.md): the look changes by SECTION of
// the trail. Which section a point is in, the front between two sections (the look as a function of world z) and
// the blended numbers are pure functions of the land's place records: tested here without a renderer. The land itself is never touched by a style.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { placeAt, PLACE_PERIOD, slotType } from '../src/world/land.js';
import { isVistaSlot } from '../src/world/vistaplan.js';
import { JOURNEY_STYLES, JOURNEY_MAP, JOURNEY_USES, FRONT_WIDTH, FRONT_GATES, FRONT_CLEAR, FRONT_SKY_MAX, frontSky, frontStep, journeyFront, frontWeights, frontUniform, journeyGate, journeyZone, journeyLook, journeyLooks, TIME_PRESETS, TIME_NAMES, CARTOON, WATERCOLOR, styled } from '../src/timeofday.js';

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

// --- The front: the look is a function of world position (the owner: "you see the different style coming in the
// horizon and then you cross over into it. right now it just morphs to the new style").

/** env.js FRONT_GLSL's owJShare, in JS, on the uniform itself: [cartoon, watercolour, ink] at world z. */
function shaderShares(u, z) {
  const n = u.length / 4 - 1;
  const s = [u[n * 4], u[n * 4 + 1], u[n * 4 + 2]];
  for (let i = 0; i < n; i++) {
    const t = Math.min(1, Math.max(0, (z - u[i * 4]) * Math.fround(1 / FRONT_WIDTH) + 0.5));
    const k = t * t * (3 - 2 * t);
    for (let c = 0; c < 3; c++) s[c] += u[i * 4 + 1 + c] * k;
  }
  return s;
}

test('the front: behind a gate the old look, ahead of it the new, a soft band between, and nothing depends on time', () => {
  const gate = journeyGate(1, land); // the first meadow: default -> cartoon
  const front = journeyFront(gate - 200, land);
  assert.deepEqual(frontWeights(gate - FRONT_WIDTH / 2 - 0.01, front), [1, 0, 0, 0]);
  assert.deepEqual(frontWeights(gate + FRONT_WIDTH / 2 + 0.01, front), [0, 1, 0, 0]);
  const mid = frontWeights(gate, front);
  assert.ok(Math.abs(mid[0] - 0.5) < 1e-9 && Math.abs(mid[1] - 0.5) < 1e-9, 'half and half on the gate itself');
  let prev = null;
  for (let z = gate - 60; z <= gate + 60; z += 0.5) {
    const w = frontWeights(z, front).slice();
    assert.ok(Math.abs(w[0] + w[1] + w[2] + w[3] - 1) < 1e-9);
    if (prev) {
      assert.ok(w[1] >= prev[1] - 1e-12, 'the new look only grows along the trail');
      assert.ok(w[1] - prev[1] < 0.012, `no step in the look: never a wall (${w[1] - prev[1]})`);
    }
    prev = w;
  }
  assert.equal(frontStep(gate - 1000, gate), 0);
  assert.equal(frontStep(gate + 1000, gate), 1);
  assert.ok(FRONT_WIDTH >= 40 && FRONT_WIDTH <= 120);
});

test('the front is fixed to the world: a point wears the same look from wherever the camera is', () => {
  // every point within FRONT_CLEAR of a camera: its look as that camera's gates give it is the look its own section's gates give it
  for (let cam = 0; cam < END; cam += 37) {
    const front = journeyFront(cam, land);
    for (const off of [-FRONT_CLEAR, -600, -333, -120, -41, -7, 0, 9, 38, 77, 150, 290, 451, 600, FRONT_CLEAR]) {
      const z = cam + off;
      if (z < 0) continue;
      const here = frontWeights(z, journeyFront(z, land)).slice();
      const seen = frontWeights(z, front);
      for (let i = 0; i < 4; i++) assert.ok(Math.abs(here[i] - seen[i]) < 1e-9, `the point ${z} from a camera at ${cam}: ${seen} against ${here}`);
      // ... and outside every band it is the section's own style, whole
      const q = journeyZone(z, land);
      if (z - q.from > FRONT_WIDTH / 2 && q.to - z > FRONT_WIDTH / 2) assert.equal(seen[JOURNEY_STYLES.indexOf(q.style)], 1);
    }
  }
});

test('the gates the shaders know: the nearest, in order; every section longer than two bands; none comes or goes within FRONT_CLEAR', () => {
  let shortest = Infinity;
  for (let z = 0; z < END; z += 11) {
    const f = journeyFront(z, land);
    assert.ok(f.gates.length <= FRONT_GATES && f.gates.length >= 2);
    for (let i = 1; i < f.gates.length; i++) {
      assert.ok(f.gates[i].z > f.gates[i - 1].z, 'in order along the trail');
      shortest = Math.min(shortest, f.gates[i].z - f.gates[i - 1].z);
    }
    // any gate the window leaves out is farther than FRONT_CLEAR from the camera: it enters and leaves out of sight
    const before = journeyZone(f.gates[0].z - 0.01, land);
    if (before.from > -Infinity) assert.ok(z - before.from > FRONT_CLEAR, `a gate ${(z - before.from).toFixed(0)} m behind ${z} is not in the window`);
    const after = journeyZone(f.gates[f.gates.length - 1].z + 0.01, land);
    if (after.to < Infinity) assert.ok(after.to - z > FRONT_CLEAR, `a gate ${(after.to - z).toFixed(0)} m ahead of ${z} is not in the window`);
    assert.equal(f.base, before.style);
  }
  // the sky's distance is inside what the shaders know, in the thickest haze and the thinnest
  assert.ok(frontSky(0.0085) > 250 && frontSky(0.0062) > 400 && frontSky(0.0001) === FRONT_SKY_MAX && FRONT_SKY_MAX < FRONT_CLEAR - FRONT_WIDTH);
  // two bands never overlap (a fragment is then between its own two looks, never three)
  assert.ok(shortest > 2 * FRONT_WIDTH, `the shortest section is ${shortest.toFixed(0)} m`);
});

test('what the shaders get (frontUniform) gives the same shares as frontWeights; a pin is one look everywhere', () => {
  const u = new Float32Array((FRONT_GATES + 1) * 4);
  for (const cam of [0, 380, 1040, 1700, 2530, 3490, 9000, 20000]) {
    const f = journeyFront(cam, land);
    frontUniform(f, 274, u);
    assert.equal(u[FRONT_GATES * 4 + 3], 274); // the sky's distance rides along
    for (let z = Math.max(0, cam - 500); z < cam + 500; z += 3.3) {
      const w = frontWeights(z, f);
      const s = shaderShares(u, z);
      for (let c = 0; c < 3; c++) assert.ok(Math.abs(s[c] - w[c + 1]) < 2e-4, `z ${z}: ${s} against ${w}`);
    }
  }
  // fewer gates than slots: an empty slot changes nothing
  frontUniform({ base: 'default', gates: [{ z: 389, style: 'cartoon' }] }, 300, u);
  assert.deepEqual(shaderShares(u, 1e5), [1, 0, 0]);
  assert.deepEqual(shaderShares(u, 0), [0, 0, 0]);
  // a pin (?journey=watercolor:0.5): the same shares at every z, whatever gates are round
  frontUniform(journeyFront(1040, land), 300, u, [0.5, 0, 0.5, 0]);
  for (const z of [0, 1000, 1040, 1080, 5000]) assert.deepEqual(shaderShares(u, z), [0, 0.5, 0]);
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
    // the lights as the shaders take them per fragment: colour times intensity
    for (const l of L) assert.deepEqual([l.sunLight, l.hemiSkyLight, l.hemiGroundLight], [l.sun.map((c) => c * l.sunIntensity), l.hemiSky.map((c) => c * l.hemiIntensity), l.hemiGround.map((c) => c * l.hemiIntensity)]);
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
