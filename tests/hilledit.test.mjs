// A section that reshapes a grand hill (src/world/sections.js WORLD_KINDS.grandHill, land.js setGrandHillEdits /
// grandHillPreview / grandHillDelta, sectioncheck.js hillReasons; the editor's Grand hill inspector). The owner: "I want to
// be able to make the adjustments in the editor, test ride it and then give you the new values though.  That is what the
// editor is for". A hill's fall is the datum, so an edit is laid before anything samples the world (one world per process:
// tests/hilledit-world.mjs); the editor only previews it. docs/features/editor.md "Reshaping a grand hill".
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseSection, serializeSection, WORLD_KINDS, hillEditsOf } from '../src/world/sections.js';
import { grandHillDefaults, grandHillPreview, grandHillDelta, grandHillSlots, grandHillEdits, setGrandHillEdits, HILL_PARAM_CODE, hillParamCode, setSection, trailGrandHills, hillRutCentre, trailHeight } from '../src/world/land.js';
import { sectionRidable, hillReasons } from '../src/world/sectioncheck.js';
import { Model } from '../editor/model.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..');
const FIXTURE = path.join(here, 'fixtures', 'section-grandhill.json');
const doc = (params, k = 13, zone = { a: 6640, b: 7020 }) => ({ format: 'trailfloat-section', version: 0, name: 'hill', author: '', zone, features: [], world: [{ id: 'w1', kind: 'grandHill', op: 'edit', scope: 'one', k, params }] });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hilledit-'));
const file = (name, d) => {
  const f = path.join(tmp, name);
  fs.writeFileSync(f, JSON.stringify(d));
  return f;
};
const worlds = new Map(); // (each kept as it was printed: the same arguments are the same world, built once)
const world = (...args) => {
  const key = args.join(' ');
  if (!worlds.has(key)) worlds.set(key, execFileSync(process.execPath, [path.join(here, 'hilledit-world.mjs'), ...args], { cwd: root, maxBuffer: 1 << 26 }).toString());
  return JSON.parse(worlds.get(key));
};

test('the format: one entry per hill, by its slot k, params in range; it round-trips and hillEditsOf reads it', () => {
  const d = parseSection(fs.readFileSync(FIXTURE, 'utf8'));
  assert.deepEqual(hillEditsOf(d), [{ k: 13, params: { grade: 0.34, plunge: 0.7, plungeHold: 14 } }]);
  assert.deepEqual(parseSection(serializeSection(d)), d);
  assert.equal(parseSection(doc({ grade: 0.3 })).world[0].k, 13);
  const bad = (x, re) => assert.throws(() => parseSection(x), re);
  bad({ ...doc({}), world: [{ id: 'w', kind: 'grandHill', op: 'edit', scope: 'one', params: {} }] }, /k must be a whole number/);
  bad({ ...doc({}), world: [...doc({}).world, { ...doc({}).world[0], id: 'w2' }] }, /second edit of the grand hill at k 13/);
  bad(doc({ grade: 2 }), /grade \(2\) must be 0.1 to 1.5/);
  bad(doc({ height: 3 }), /height is not a parameter/);
  bad({ ...doc({}), world: [{ ...doc({}).world[0], scope: 'all' }] }, /scope must be "one"/);
  // both hills in one document are two entries
  const two = { ...doc({ grade: 0.3 }), world: [doc({ grade: 0.3 }).world[0], { ...doc({ grade: 0.3 }, 61).world[0], id: 'w2' }] };
  assert.equal(parseSection(two).world.length, 2);
});

test("the params are land.js's own numbers by name, and both hills' own lie in the sliders' ranges", () => {
  assert.deepEqual(Object.keys(HILL_PARAM_CODE), Object.keys(WORLD_KINDS.grandHill.params));
  for (const [q, ps] of Object.entries(WORLD_KINDS.grandHill.params)) assert.equal(ps.code, HILL_PARAM_CODE[q]);
  assert.deepEqual(grandHillSlots().map((h) => h.k), [13, 61]);
  for (const { k } of grandHillSlots()) {
    const own = grandHillDefaults(k);
    for (const [q, ps] of Object.entries(WORLD_KINDS.grandHill.params)) assert.ok(own[q] >= ps.min && own[q] <= ps.max, `${q} ${own[q]}`);
    const d = trailGrandHills(0, 40000).find((h) => h.k === k);
    assert.deepEqual(d.params, own, 'the laid hill is built from exactly these numbers');
  }
  // hill 13's are the owner's, tested in the editor (2026-12-10: "Here are the settings i just tested"), its row's own; hill 61 reads the shared ones
  assert.deepEqual(grandHillDefaults(13), { grade: 0.54, face: 141, plunge: 0.76, plungeHold: 10, lipR: 16, midR: 48, outR: 49 });
  assert.deepEqual(grandHillDefaults(61), { grade: 0.26, face: 188, plunge: 0.48, plungeHold: 10, lipR: 25, midR: 40, outR: 60 });
  assert.equal(hillParamCode(13, 'plunge'), 'HILL_LIST[k].shape.plunge');
  assert.equal(hillParamCode(13, 'plungeHold'), 'HILL_PLUNGE_HOLD');
  assert.equal(hillParamCode(61, 'plunge'), 'HILL_PLUNGE');
  assert.equal(hillParamCode(61, 'grade'), 'HILL_LIST[k].grade');
  assert.equal(grandHillDefaults(14), null);
});

test('no edit, or one equal to the world\'s own: the world bit for bit; an edit: the same before 6664 and past the hill but one constant lower', () => {
  const none = world();
  const own = world(file('own.json', doc({ grade: 0.54, face: 141, plunge: 0.76, lipR: 16 })));
  assert.deepEqual(own.edits, []);
  assert.deepEqual({ ...own, edits: [] }, none, 'an edit equal to the world\'s own is none');
  const ed = world(FIXTURE);
  assert.deepEqual(ed.edits, [{ k: 13, params: { grade: 0.34, plunge: 0.7, plungeHold: 14 } }]);
  let first = null;
  let spread = [Infinity, -Infinity];
  none.rows.forEach((r, i) => {
    const e = ed.rows[i];
    assert.equal(e[0], r[0]);
    assert.equal(e[1], r[1], `the line moved at ${r[0]}`);
    if (first === null && r.slice(2).some((v, j) => v !== e[j + 2])) first = r[0];
    if (r[0] >= 7026) for (let j = 2; j < r.length; j++) spread = [Math.min(spread[0], e[j] - r[j]), Math.max(spread[1], e[j] - r[j])];
  });
  // (the brush run before the hill ends at 6664: the tread reads the land 40 m ahead, so the first change is just before the crest)
  assert.ok(first > 6664 && first < 6728, `the first height that changed is at ${first}`);
  assert.ok(spread[1] - spread[0] < 1e-3, `past the hill the land is one constant lower (${spread[0]} to ${spread[1]})`);
  const hill = ed.hills.find((h) => h.k === 13);
  const was = none.hills.find((h) => h.k === 13);
  assert.ok(Math.abs(spread[0] - (hill.fall - was.fall)) < 1e-3, 'by as much as the hill falls further');
  // (the fixture's 0.34 face is gentler than hill 13's own 0.54 since the owner's values were baked in: it drops less)
  assert.ok(hill.h < was.h - 15, `the hill drops ${hill.h.toFixed(1)} m (the world's own ${was.h.toFixed(1)})`);
  // every list along the trail past it, and the pickers' own, stand where they stood (the phantoms and the counts unchanged)
  assert.deepEqual(ed.lists, none.lists);
  // the second hill is the same hill, lower
  const h61 = ed.hills.find((h) => h.k === 61);
  const w61 = none.hills.find((h) => h.k === 61);
  assert.deepEqual({ ...h61 }, { ...w61 });
});

test('a new face length (the foot moves) stays inside the hill\'s zone: the line, the lists and the land past it as before', () => {
  const none = world();
  for (const face of [120, 248]) {
    const ed = world(file(`face${face}.json`, doc({ face })));
    const fall = ed.hills.find((h) => h.k === 13).fall - none.hills.find((h) => h.k === 13).fall;
    let tread = 0;
    let treadEnd = null;
    none.rows.forEach((r, i) => {
      const e = ed.rows[i];
      if (r[0] < 6706 || r[0] > 7026) assert.equal(e[1], r[1], `face ${face}: the line moved at ${r[0]}, outside the zone`);
      if (r[0] < 7026) return;
      // off the tread (9 m and more): one constant lower (to 2.5 mm at face 248, 107 m longer than hill 13's own 141)
      for (let j = 4; j < r.length; j++) assert.ok(Math.abs(e[j] - r[j] - fall) < 4e-3, `face ${face}: the land ${r[0]} col ${j} is ${(e[j] - r[j] - fall).toFixed(3)} m off the constant`);
      // the tread: the mountain after hill 13 starts from the tread at its foot, which the zone's last metres move a little; it eases
      // back to the constant over its first 400 m (measured from hill 13's own face 141: 2.2 cm at face 120, 6.6 cm at 248, 10.7 cm at 230)
      const off = Math.max(Math.abs(e[2] - r[2] - fall), Math.abs(e[3] - r[3] - fall));
      tread = Math.max(tread, off);
      if (off > 1e-3) treadEnd = r[0];
    });
    assert.ok(tread < 0.15, `face ${face}: past the zone the tread is ${tread.toFixed(3)} m off the constant at worst`);
    assert.ok(treadEnd === null || treadEnd < 7500, `face ${face}: the tread is back to the constant by ${treadEnd}`);
    assert.deepEqual(ed.lists, none.lists, `face ${face}: every list stands where it stood`);
    // no step on the edited tread (rows are 1 m apart)
    for (let i = 1; i < ed.rows.length; i++) {
      const dz = ed.rows[i][0] - ed.rows[i - 1][0];
      assert.ok(Math.abs(ed.rows[i][2] - ed.rows[i - 1][2]) < 1.2 * dz + 0.05, `face ${face}: a step at ${ed.rows[i][0]}`);
    }
  }
});

test("the editor's preview (grandHillDelta over the world as it is) is the laid world to the centimetre", () => {
  for (const [name, params] of [['fixture', null], ['face', { grade: 0.4, face: 230, plunge: 0.8, lipR: 18 }]]) {
    const f = params ? file(`${name}.json`, doc(params)) : FIXTURE;
    const laid = world(f);
    const prev = world(`--preview=${f}`);
    let tread = 0;
    let ground = 0;
    laid.rows.forEach((r, i) => {
      tread = Math.max(tread, Math.abs(r[2] - prev.rows[i][2]));
      for (let j = 3; j < r.length; j++) ground = Math.max(ground, Math.abs(r[j] - prev.rows[i][j]));
    });
    // (a few millimetres where the tread before the crest reads the land 40 m ahead; a new face length also moves the meander's
    // end, and the hillside pressed to the line near the foot with it, and the zone's last metres, where the tread hands back to
    // the mountain after it: measured 11.2 cm on the tread at z 7024, 25 cm 60 m out, for face 230 from hill 13's own 141
    // (5.9 cm for 175, the same 34 m as when the world's own was 196: 2.2 cm then))
    assert.ok(tread < (params ? 0.13 : 0.006), `${name}: the preview's tread is ${tread.toFixed(3)} m off the laid world at worst`);
    assert.ok(ground < (params ? 0.3 : 0.006), `${name}: the preview's ground is ${ground.toFixed(3)} m off the laid world at worst`);
  }
});

test('the verdict: the hill\'s own profile against the section limits (an edited hill IS the base once laid)', () => {
  const rules = (params, k = 13) => sectionRidable(doc(params, k)).reasons.map((r) => `${r.severity}:${r.rule}`);
  assert.deepEqual(rules({}), []);
  assert.deepEqual(rules({ grade: 0.34, plunge: 0.7 }), []);
  // the owner's own values (tests/fixtures/section-grandhill-owner.json, now the world's own): nothing to say
  assert.deepEqual(sectionRidable(JSON.parse(fs.readFileSync(path.join(here, 'fixtures', 'section-grandhill-owner.json'), 'utf8'))).reasons, []);
  assert.deepEqual(rules({ grade: 0.6, plunge: 0.5 }), ['error:hill-shape']);
  assert.deepEqual(rules({ face: 260 }), ['error:hill-runout']);
  assert.deepEqual(rules({ face: 230 }, 61), ['error:hill-runout']);
  assert.deepEqual(rules({ face: 100, plunge: 1, plungeHold: 60, midR: 150 }).filter((r) => r === 'error:hill-shape'), ['error:hill-shape']);
  assert.deepEqual(rules({ grade: 0.8, plunge: 1.1, lipR: 15 }), ['warn:hill-steep']);
  assert.deepEqual(rules({ grade: 1.3, plunge: 1.4 }), ['warn:hill-steep', 'error:hill-step']);
  assert.deepEqual(rules({ lipR: 6 }), ['warn:hill-air']);
  const r = sectionRidable(doc({ grade: 0.34, plunge: 0.7 }));
  const w = r.report.world[0];
  assert.equal(w.live, false, 'a sampled process never lays it');
  assert.equal(hillReasons(w).length, 0);
  assert.ok(r.ok);
  // the grooves of an edited hill are laid again from its numbers, and keep the 0.8 m ribbon
  for (const params of [{ grade: 0.34, plunge: 0.7, plungeHold: 14 }, { grade: 0.5, face: 230, plunge: 0.9 }]) {
    const d = grandHillPreview(13, params).rec;
    assert.ok(d.ruts.length >= 4);
    for (const g of d.ruts) for (let t = g.t0; t <= g.t1; t += 1) assert.ok(Math.abs(hillRutCentre(d, g, t)) - g.hw >= 0.8, `a groove ${t} m down`);
  }
});

test('an edit is laid only before the world is sampled; laying what is laid is allowed', () => {
  trailHeight(6800);
  assert.doesNotThrow(() => setGrandHillEdits([]));
  assert.doesNotThrow(() => setGrandHillEdits([{ k: 13, params: grandHillDefaults(13) }]));
  assert.throws(() => setGrandHillEdits([{ k: 13, params: { grade: 0.3 } }]), /before anything samples the world/);
  assert.throws(() => setGrandHillEdits([{ k: 12, params: {} }]), /no grand hill at slot 12/);
  assert.deepEqual(grandHillEdits(), []);
  assert.equal(grandHillDelta([{ k: 13, params: {} }]), null);
  const dy = grandHillDelta([{ k: 13, params: { grade: 0.34 } }]); // (gentler than the world's own 0.54: the land rises)
  assert.equal(dy(6700), 0);
  assert.ok(dy(6800) > 1 && dy(9000) > 10);
  setSection(null);
});

test('the launch: ?section= lays the edit first, rides it, and says so on the build line', () => {
  const src = `
    import fs from 'node:fs';
    import { loadSection } from './src/sectionload.js';
    import { trailGrandHills } from './src/world/land.js';
    const text = fs.readFileSync(${JSON.stringify(FIXTURE)}, 'utf8');
    const r = await loadSection('draft', { storage: { getItem: () => text } });
    const d = trailGrandHills(0, 8000)[0];
    console.log(JSON.stringify({ error: r.error ?? null, summary: r.summary, ok: r.ok, start: r.start, grade: d.grade, h: d.h }));`;
  const out = JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', src], { cwd: root }).toString());
  assert.equal(out.error, null);
  assert.equal(out.ok, true);
  assert.match(out.summary, /grand hill 13 reshaped \(53\.\d m drop\)/);
  assert.equal(out.grade, 0.34);
  assert.ok(out.start < 6640 - 70, 'the ride starts before the zone, so it comes to the crest');
  // a document that names no grand hill is refused with why, and the normal trail rides
  const src2 = src.replace('const text = fs.readFileSync(' + JSON.stringify(FIXTURE) + ", 'utf8');", `const text = ${JSON.stringify(JSON.stringify(doc({ grade: 0.3 }, 14)))};`);
  const out2 = JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', src2], { cwd: root }).toString());
  assert.match(out2.error, /no grand hill at slot 14.*Riding the normal trail/);
});

test('a ride over the steeper hill (tools/section_check.mjs --ride): down it to the run-out, no fall, no air', () => {
  for (const f of [FIXTURE, file('steep.json', doc({ grade: 0.5, plunge: 0.9 }))]) {
    let out;
    try {
      out = JSON.parse(execFileSync(process.execPath, [path.join(root, 'tools', 'section_check.mjs'), f, '--ride', '--json'], { cwd: root }).toString());
    } catch (e) {
      out = JSON.parse(e.stdout.toString());
    }
    assert.ok(out.ok, JSON.stringify(out.reasons));
    assert.ok(out.ride.finished, `${f}: ${JSON.stringify(out.ride)}`);
    assert.equal(out.ride.air, 0);
    assert.ok(out.ride.maxOff < 0.6);
  }
});

test("the editor's model: one entry per hill, numbers equal to the world's own left out, undo puts it back", () => {
  const m = new Model(doc({}));
  m.doc.world = undefined;
  assert.equal(m.hillEdit(13), null);
  assert.equal(m.setHillParams(13, { grade: 0.337 }), true);
  assert.deepEqual(m.hillEdit(13).params, { grade: 0.34 });
  m.setHillParams(61, { face: 200 });
  m.setHillParams(13, { plunge: 0.7, grade: 0.54 });
  assert.deepEqual(m.hillEdit(13).params, { plunge: 0.7 });
  assert.deepEqual(m.hillParams(61), { ...grandHillDefaults(61), face: 200 });
  assert.equal(m.setHillParams(13, { plunge: 0.76 }), true);
  assert.equal(m.hillEdit(13), null, 'back to the world\'s own: the entry goes');
  m.undo();
  assert.deepEqual(m.hillEdit(13).params, { plunge: 0.7 });
  m.resetHill(61);
  assert.equal(m.hillEdit(61), null);
  assert.equal(m.inZone().world.length, 1, 'kept whatever the zone (it is not tied to it)');
  assert.throws(() => m.setHillParams(12, { grade: 0.3 }), /no grand hill at slot 12/);
  assert.equal(m.setHillParams(13, { grade: 9 }), true);
  assert.equal(m.hillEdit(13).params.grade, 1.5, 'clamped to the range');
});
