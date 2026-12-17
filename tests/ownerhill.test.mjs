// The owner's hill (docs/features/owner-hill.md): the owner's editor section, a height point of 11.75 m at s 1809.5 over
// 30 m either way, laid on every ordinary ride as the game's own built-in section (sectionload.js OWNER_HILL, main.js).
// The owner (2026-12-17): "i want to add this hill here like this".
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import * as L from '../src/world/land.js';
import { OWNER_HILL, layOwnerHill } from '../src/sectionload.js';
import { parseSection } from '../src/world/sections.js';
import { BoardSim, STEP_MAX } from '../src/rider/physics.js';
import { holdThrottle, applyControls } from '../src/controls.js';
import { autopilotSteer, DT, MPH } from './helpers.mjs';
import { KINDS, startFor } from '../src/checkpoints.js';

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const node = (...args) => JSON.parse(execFileSync(process.execPath, args, { encoding: 'utf8', maxBuffer: 1 << 26 }));
const FIXTURE = here('./fixtures/section-owner-hill-1809.json');
const TOP = 1809.5;

// (read before the hill is laid: the base world's lists in the zone, to compare with what the hill leaves standing)
const LISTS = Object.keys(L).filter((k) => /^trail[A-Z]/.test(k) && typeof L[k] === 'function' && !['trailAhead', 'trailLength', 'trailPoint', 'trailX', 'trailDX', 'trailCurvature', 'trailHeading', 'trailHeight'].includes(k));
const flat = (v) => JSON.stringify(v, (k, x) => ((k === 'sign' || k === 'drop') && x && typeof x === 'object' ? undefined : typeof x === 'function' ? undefined : ArrayBuffer.isView(x) ? Array.from(x) : x));
const zoneLists = () => Object.fromEntries(LISTS.map((k) => [k, flat(L[k](1650, 1950))]));
const before = zoneLists();
const report = layOwnerHill();

test("the owner's numbers: the hill is the height point of the file the owner sent, nothing else", () => {
  const sent = parseSection(fs.readFileSync(FIXTURE, 'utf8'));
  assert.deepEqual(OWNER_HILL.zone, sent.zone);
  assert.deepEqual(OWNER_HILL.height, sent.height);
  assert.deepEqual(OWNER_HILL.features, []);
  assert.equal(OWNER_HILL.curve, undefined);
  assert.equal(OWNER_HILL.terrain, undefined);
  // (its two world edits were the world's own numbers: every pump circuit's defaults, grand hill 13 as baked in)
  for (const w of sent.world) assert.ok(w.kind === 'pumpCircuit' || (w.kind === 'grandHill' && w.k === 13));
});

test('laid: the height point is built, nothing dropped; it is the game\'s own, not an editor test ride', () => {
  assert.deepEqual(report.applied, { curve: 0, height: 1, terrain: 0, features: 0 });
  assert.deepEqual(report.dropped, []);
  assert.equal(report.builtin, true);
  assert.equal(L.getSection(), report);
  assert.equal(L.editorSection(), null, 'segment records and trips go on (segments.js, tripplan.js read editorSection)');
});

test('the hill: +11.75 m at its top over 30 m of trail either way, nothing before 1779.5 or after 1839.5', () => {
  const lift = (s) => L.trailHeight(s) - L.baseTrailHeight(s);
  assert.ok(Math.abs(lift(TOP) - 11.75) < 0.01, `lift at the top ${lift(TOP)}`);
  for (const s of [1700, 1750, 1779.4, 1839.6, 1870, 1900]) assert.equal(lift(s), 0, `no lift at ${s}`);
  // the climb from the foot (30 m before the top) to the top
  const rise = L.trailHeight(TOP) - L.trailHeight(TOP - 30);
  assert.ok(rise > 11.75 && rise < 15, `climb over the last 30 m: ${rise.toFixed(2)} m`);
  // its steepest: about 72% up (the bell's 61.5% plus the trail's own climb there), about 50% down the far side
  let up = 0;
  let down = 0;
  for (let s = 1770; s < 1850; s += 0.5) {
    const g = (L.trailHeight(s + 2) - L.trailHeight(s - 2)) / 4;
    up = Math.max(up, g);
    down = Math.min(down, g);
  }
  assert.ok(up > 0.65 && up < 0.8, `steepest up ${up}`);
  assert.ok(down < -0.4 && down > -0.6, `steepest down ${down}`);
  assert.ok(up < 1.07, 'under the editor\'s own warning (SECTION_GRADE_WARN: 18 m over 30 m)');
});

test('no step on the tread or across it (STEP_MAX): no more than the trail had there', () => {
  const worst = (surface, lo = 1700, hi = 1900) => {
    let w = 0;
    for (const d of [-0.8, -0.4, 0, 0.4, 0.8]) {
      let prev = null;
      for (let s = lo; s <= hi; s += 0.05) {
        const y = surface(L.baseTrailX(s) + d, s);
        if (prev !== null) w = Math.max(w, Math.abs(y - prev));
        prev = y;
      }
    }
    for (let s = lo; s <= hi; s += 0.5) {
      let prev = null;
      for (let d = -1.2; d <= 1.2; d += 0.05) {
        const y = surface(L.baseTrailX(s) + d, s);
        if (prev !== null) w = Math.max(w, Math.abs(y - prev));
        prev = y;
      }
    }
    return w;
  };
  // on the hill and its approaches (the seesaw at 1883, after it, has its deck's edges: the same with or without)
  const face = worst(L.surfaceHeight, 1760, 1860);
  assert.ok(face < STEP_MAX, `largest change between samples 5 cm apart on the hill: ${face.toFixed(3)} m`);
  const hill = worst(L.surfaceHeight);
  const base = worst(L.baseSurfaceHeight);
  assert.ok(hill <= base + 0.05, `over the zone ${hill.toFixed(3)} m with the hill, ${base.toFixed(3)} m without`);
});

test('what stands in the zone stays: every trail* list over 1650..1950 is what it was', () => {
  const after = zoneLists();
  for (const k of LISTS) assert.equal(after[k], before[k], k);
  // (the rocks and roots on the face are lifted with the tread: drawn and ridden on the moved ground)
  const obs = L.trailObstacles(1780, 1840);
  assert.ok(obs.length >= 4);
});

test('with and without, in child processes: the world outside z 1700..1900 and the base world everywhere hash the same', () => {
  const world = here('./sections-world.mjs');
  const none = node(world, 1700, 1900);
  const laid = node(world, 1700, 1900, 'ownerhill');
  assert.equal(laid.applied.height, 1);
  assert.ok(none.names >= 20, 'every trail* list is compared');
  assert.equal(laid.outside, none.outside, 'the world outside the zone');
  assert.equal(laid.base, none.base, 'the base world the pickers read, inside the zone too');
  assert.deepEqual(laid.lists, none.lists, 'every trail* list outside the zone');
});

/** Ride from z 1620 holding `mph`, leaning in full from 1770 to the top when `commit`; returns { crashed, cause, end, slowest (mph on the face) }. */
function climb(mph, { commit = true, redwood = false } = {}) {
  const sim = new BoardSim([], 1620);
  if (redwood) applyControls(sim, 'redwood');
  let slowest = Infinity;
  let t = 0;
  for (; t < 90 && sim.z < 1930; t += DT) {
    const full = commit && sim.z > 1770 && sim.z < 1812;
    sim.step(DT, { thr: full ? 1 : holdThrottle(sim.v, mph / MPH), steer: autopilotSteer(sim), jump: false });
    if (sim.z > 1790 && sim.z < 1810) slowest = Math.min(slowest, sim.v * MPH);
    if (sim.crashed) break;
  }
  return { crashed: sim.crashed, cause: sim.crashCause ?? sim.cause ?? null, end: sim.z, slowest, t };
}

test('ridden up: at 20 mph and leaning in full from the foot it crests (about 3 mph over the top), on Skyline and on Redwood; at 13 mph without it does not', () => {
  for (const redwood of [false, true]) {
    const r = climb(20, { redwood }); // (17 mph is the least that crests, at under 1 mph: measured 2026-12-17)
    assert.ok(!r.crashed && r.end >= 1930, `${redwood ? 'Redwood' : 'Skyline'}: ${JSON.stringify(r)}`);
    assert.ok(r.slowest > 1.5, `over the top at ${r.slowest.toFixed(1)} mph at the least`);
  }
  // (a steady 13 mph, the section check's ride, rolls back near the foot: it takes speed and commitment, as the owner's 18 did)
  const slow = climb(13, { commit: false });
  assert.ok(slow.end < 1800 && !(slow.end >= 1930), `13 mph steady: ${JSON.stringify(slow)}`);
});

test('main.js lays it on an ordinary ride only: not with ?section=, the tutorial, the Sidewinder or ?ownerhill=0', () => {
  const main = fs.readFileSync(here('../src/main.js'), 'utf8');
  const line = main.split('\n').find((l) => l.includes('layOwnerHill()'));
  assert.ok(line, 'main.js lays it');
  for (const q of ['!section', '!TUTORIAL', "course !== 'sidewinder'", "params.get('ownerhill') !== '0'"]) assert.ok(line.includes(q), q);
  assert.ok(main.indexOf('layOwnerHill()') > main.indexOf('setTutorialField(tutorialFieldDef())'), 'after the section and the tutorial are decided');
});

test('the friends (buddy.js) ride over it, behind a player holding 20 mph and behind one at 13 mph who does not', async () => {
  const { world } = await import('./passersby-harness.mjs');
  const w = world({ start: 1600, hold: true });
  w.run(45, 9.5);
  assert.ok(w.player.z > 1900, `the player at ${w.player.z.toFixed(0)}`);
  for (const b of w.buddies) assert.ok(b.sim.z > 1900 && !b.sim.crashed, `a friend at ${b.sim.z.toFixed(0)}`);
  const slow = world({ start: 1600, hold: true });
  slow.run(45, 5.8);
  for (const b of slow.buddies) assert.ok(b.sim.z > 1840 && !b.sim.crashed, `a friend at ${b.sim.z.toFixed(0)} (the player at ${slow.player.z.toFixed(0)})`);
});

test('stalled on the face with the tail drag on (the player\'s board): a tail fall, and the restart is over the top, not back on the face', () => {
  const sim = new BoardSim([], 1700);
  sim.tailDrag = true;
  for (let t = 0; t < 60 && !sim.crashed; t += DT) sim.step(DT, { thr: holdThrottle(sim.v, 13 / MPH), steer: autopilotSteer(sim), jump: false });
  assert.ok(sim.crashed && sim.crashCause === 'tail' && sim.z > 1780 && sim.z < 1810, `${sim.crashCause} at ${sim.z.toFixed(1)}`);
  sim.respawn();
  assert.ok(sim.z > 1809.5 && sim.z < 1845, `restarted at ${sim.z.toFixed(1)}`);
});

test('Start at: no checkpoint puts the board on the hill or in its last 20 m of run-up; from the nearest, full lean crests it', () => {
  const near = [];
  for (const k of KINDS) {
    for (let n = 0; n < 80; n++) {
      const st = startFor(k.id, n);
      if (!st || st.s > 2400) break;
      assert.ok(!(st.s > 1759.5 && st.s < 1844.5), `${k.id} ${n} starts at ${st.s.toFixed(1)}`);
      if (st.s > 1650 && st.s < 1780) near.push(st.s);
    }
  }
  assert.ok(near.length >= 1, 'the seesaw at 1883 and the powerline at 1835 start before the hill');
  for (const s0 of near) {
    const sim = new BoardSim([], s0);
    sim.tailDrag = true;
    for (let t = 0; t < 40 && sim.z < 1860 && !sim.crashed; t += DT) sim.step(DT, { thr: sim.z < 1812 ? 1 : holdThrottle(sim.v, 13 / MPH), steer: autopilotSteer(sim), jump: false });
    assert.ok(!sim.crashed && sim.z >= 1860, `from ${s0.toFixed(1)}: ${sim.crashCause} at ${sim.z.toFixed(1)}`);
  }
});
