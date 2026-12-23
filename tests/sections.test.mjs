// Editor sections (src/world/sections.js, land.js "Sections", src/world/sectioncheck.js, docs/features/editor.md).
// A section is laid OVER the world: with none the world is the world, outside its zone nothing changes,
// the pickers never see it, the riding surface never steps, and what it builds can be ridden.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import * as L from '../src/world/land.js';
import {
  parseSection, serializeSection, zoneFade, evalLocalBells, compileSection, SECTION_FORMAT, SECTION_DRAFT_KEY, SECTION_EDGE, SECTION_MARGIN, SECTION_START, SECTION_KIND_KEYS,
} from '../src/world/sections.js';
import { sectionRidable, SECTION_RADIUS_MIN, SECTION_GRADE_MAX } from '../src/world/sectioncheck.js';
import { STEP_MAX } from '../src/rider/physics.js';
import { loadSection } from '../src/sectionload.js';
import { LEAD } from '../src/checkpoints.js';

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const SCULPT = here('./fixtures/section-sculpt.json');
const FEATURES = here('./fixtures/section-features.json');
const UNSAFE = here('./fixtures/section-unsafe.json');
const TIMBER = here('./fixtures/section-timber.json');
const RUTS = here('./fixtures/section-ruts.json');
const TREES = here('./fixtures/section-trees.json');
const SAMPLE = here('../editor/sample-section.json');
const read = (f) => fs.readFileSync(f, 'utf8');
const node = (...args) => JSON.parse(execFileSync(process.execPath, args, { encoding: 'utf8', maxBuffer: 1 << 26 }));
const fileName = (f) => f.split(/[\\/]/).pop();
/** Run fn with the section laid, and take it off again whatever happens. */
function laid(file, fn) {
  const report = L.setSection(read(file));
  try {
    return fn(report);
  } finally {
    L.setSection(null);
  }
}

test('the format: one copy in src, which the editor re-exports', async () => {
  const schema = await import('../editor/schema.js');
  assert.equal(schema.FORMAT, SECTION_FORMAT);
  assert.equal(schema.KINDS, (await import('../src/world/sections.js')).SECTION_KINDS);
  assert.equal(SECTION_DRAFT_KEY, 'tf-editor-draft');
  const doc = parseSection(read(SAMPLE));
  assert.deepEqual(parseSection(serializeSection(doc)), doc);
  assert.throws(() => parseSection('{ not json'), /Invalid JSON/);
  assert.throws(() => parseSection(JSON.stringify({ ...doc, format: 'something-else' })), /format/);
  assert.throws(() => parseSection(JSON.stringify({ ...doc, version: 99 })), /version/);
  for (const k of [...L.SECTION_UNBUILT, ...Object.keys(L.SECTION_BUILDS)]) assert.ok(SECTION_KIND_KEYS.includes(k), k);
  assert.deepEqual([...L.SECTION_UNBUILT, ...Object.keys(L.SECTION_BUILDS)].sort(), [...SECTION_KIND_KEYS].sort(), 'every kind is either built or said not to be');
});

test('the game never imports from editor/', () => {
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(d + '/' + e.name) : e.name.endsWith('.js') ? [d + '/' + e.name] : []));
  for (const f of walk(here('../src'))) assert.ok(!/from\s+['"][^'"]*editor\//.test(read(f)), f);
  for (const f of ['sections.js', 'sectioncheck.js']) assert.ok(!/from 'three'|document\.|window\./.test(read(here('../src/world/' + f))), f + ' is headless');
});

test('the fade is exactly nothing at the ends of the zone, and the bells have exact derivatives', () => {
  for (const z of [100, 100 + SECTION_EDGE, 300, 300 - SECTION_EDGE, 50, 400]) assert.equal(zoneFade(100, 300, z), 0, 'at ' + z);
  assert.equal(zoneFade(100, 300, 200), 1);
  const pts = [{ s: 180, v: 4, span: 30 }, { s: 215, v: -3, span: 20 }];
  const o = {};
  for (let z = 100; z <= 300; z += 0.37) {
    const e = evalLocalBells(100, 300, pts, z, 30, o);
    const [v, dv] = [e.v, e.dv];
    const h = 1e-4;
    const num = (evalLocalBells(100, 300, pts, z + h, 30, {}).v - evalLocalBells(100, 300, pts, z - h, 30, {}).v) / (2 * h);
    assert.ok(Math.abs(num - dv) < 1e-5, `dv at ${z}: ${dv} vs ${num}`);
    assert.ok(Number.isFinite(v));
  }
  const S = compileSection({ zone: { a: 100, b: 300 } }, [{ s: 180, dx: 4, span: 30 }], []);
  assert.equal(S.shift(100), 0);
  assert.equal(S.shift(300), 0);
  assert.ok(Math.abs(S.shift(180)) > 2);
});

test('with no section the world is the base world, name for name', () => {
  assert.equal(L.getSection(), null);
  const o = {};
  const p = {};
  for (let s = 3000; s < 3400; s += 0.9) {
    const x = L.trailX(s);
    assert.equal(x, L.baseTrailX(s));
    assert.equal(L.trailDX(s), L.baseTrailDX(s));
    assert.equal(L.trailHeight(s), L.baseTrailHeight(s));
    assert.equal(L.trailCurvature(s), L.baseTrailCurvature(s));
    for (const d of [0, 0.6, -7, 30]) {
      assert.equal(L.groundHeight(x + d, s, o), L.baseGroundHeight(x + d, s, p));
      assert.equal(L.surfaceHeight(x + d, s), L.baseSurfaceHeight(x + d, s));
      assert.equal(L.treeDensity(x + d, s), L.baseTreeDensity(x + d, s));
    }
    assert.equal(L.sectionCurved(s, 30), false);
  }
  assert.deepEqual(L.trailObstacles(3000, 3400), L.baseTrailObstacles(3000, 3400));
  assert.deepEqual(L.trailBerms(3000, 3400), L.baseTrailBerms(3000, 3400));
  assert.deepEqual(L.trailDrops(3000, 3400), L.baseTrailDrops(3000, 3400));
});

const bare = new Map(); // (the world with no section, by zone: the same one for every file laid there)
for (const [file, a, b] of [[SCULPT, 3130, 3230], [FEATURES, 3790, 3960], [TIMBER, 3790, 3960], [RUTS, 3790, 3960], [TREES, 3790, 3960]]) {
  test(`with and without: outside the zone nothing changes, the base world never does, in either order (${fileName(file)})`, () => {
    const world = here('./sections-world.mjs');
    if (!bare.has(a)) bare.set(a, node(world, a, b));
    const none = bare.get(a);
    const first = node(world, a, b, file);
    const late = node(world, a, b, file, '--late');
    assert.ok(first.applied.curve + first.applied.height + first.applied.features > 0, 'the section did something');
    assert.ok(none.names >= 20, 'every trail* list is compared');
    for (const [name, w] of [['laid first', first], ['laid after sampling', late]]) {
      assert.equal(w.outside, none.outside, `${name}: the world outside the zone`);
      assert.equal(w.base, none.base, `${name}: the base world the pickers read, inside the zone too`);
      assert.deepEqual(w.lists, none.lists, `${name}: every trail* list outside the zone`);
    }
    assert.deepEqual(late.before, { outside: none.outside, base: none.base, lists: none.lists });
  });
}

test('the sculpted section: the line moves, the ground goes with it, and there and back is the same point', () => {
  laid(SCULPT, (report) => {
    assert.deepEqual(report.applied, { curve: 1, height: 1, terrain: 1, features: 1 });
    assert.deepEqual(report.dropped, []);
    const { a, b } = report.zone;
    // the line: moved in the middle, where it was at the ends
    assert.ok(Math.abs(L.trailX(3182) - L.baseTrailX(3182) - 5) < 0.05);
    for (const s of [a, a + SECTION_EDGE, b - SECTION_EDGE, b]) assert.equal(L.trailX(s), L.baseTrailX(s));
    assert.ok(L.sectionCurved(3182) && !L.sectionCurved(3150) && L.sectionCurved(3150, 30));
    // the tread is the tread: the ground on the moved line is the base ground on the old one, plus the hill
    const nt = {};
    const pt = [0, 0];
    let worst = 0;
    for (let s = a; s <= b; s += 0.5) {
      const lift = L.trailHeight(s) - L.baseTrailHeight(s);
      assert.ok(Math.abs(L.groundHeight(L.trailX(s), s) - L.baseGroundHeight(L.baseTrailX(s), s) - lift) < 1e-9, 'at ' + s);
      assert.ok(Math.abs(L.dirtDistance(L.trailX(s) + 0.3, s, L.nearestTrail(L.trailX(s) + 0.3, s, nt))) < 0.5);
      for (const d of [-6, -1.2, 0, 0.8, 5]) {
        L.trailPoint(s, d, pt);
        L.nearestTrail(pt[0], pt[1], nt);
        worst = Math.max(worst, Math.abs(nt.s - s), Math.abs(nt.d - d));
      }
    }
    assert.ok(worst < 0.02, `trailPoint and nearestTrail are each other's inverse (${worst} m)`);
    assert.ok(L.trailHeight(3184) - L.baseTrailHeight(3184) > 2.3, 'the hill');
    // the mound stands beside the trail, off the tread
    L.trailPoint(3180, 14, pt);
    assert.ok(L.groundHeight(pt[0], pt[1]) - L.baseGroundHeight(pt[0] - (L.trailX(pt[1]) - L.baseTrailX(pt[1])) * 0, pt[1]) !== 0);
    // a metre of trail parameter is more than a metre of trail where the line slants
    assert.ok(L.trailLength(3170, 3195) > L.baseTrailLength(3170, 3195) + 0.5);
    assert.ok(Math.abs(L.trailLength(3170, L.trailAhead(3170, 20)) - 20) < 0.5); // (the same eight steps as the base world's trailAhead)
  });
  assert.equal(L.getSection(), null);
});

test('the riding surface never steps, on the line and across the tread', () => {
  for (const file of [SCULPT, FEATURES]) {
    laid(file, (report) => {
      const { a, b } = report.zone;
      const pt = [0, 0];
      for (const d of [0, 0.6, -0.6]) {
        let prev = null;
        let prevBase = null;
        let worst = 0;
        let worstBase = 0;
        for (let s = a - 5; s <= b + 5; s += 0.05) {
          L.trailPoint(s, d, pt);
          const h = L.surfaceHeight(pt[0], pt[1]);
          const hb = L.baseSurfaceHeight(L.baseTrailX(s) + d, s);
          if (prev !== null) {
            worst = Math.max(worst, Math.abs(h - prev));
            worstBase = Math.max(worstBase, Math.abs(hb - prevBase));
          }
          prev = h;
          prevBase = hb;
        }
        // (5 cm of trail: a drop's lip falls its height in a metre, the steepest thing there is, the base world's too)
        assert.ok(worst < STEP_MAX / 4, `${report.name}, ${d} m off the line: ${worst.toFixed(3)} m in 5 cm (the base world: ${worstBase.toFixed(3)})`);
      }
    });
  }
});

test('features: the kinds the game builds are the trail\'s own, the rest are dropped and said', () => {
  laid(FEATURES, (report) => {
    assert.deepEqual([...report.built].sort(), ['b1', 'd1', 'k1', 'o1', 'r1']);
    assert.deepEqual(report.dropped.map((d) => [d.id, d.kind]), [['s1', 'sign']]);
    assert.match(report.dropped[0].reason, /does not build a "sign"/);
    const obs = L.trailObstacles(3790, 3960).filter((o) => o.authored);
    assert.deepEqual(obs.map((o) => [o.authored, o.type]), [['r1', 'rock'], ['o1', 'root']]);
    const o = {};
    assert.ok(L.obstacleAt(obs[0].x, obs[0].z, o) > 0.05, 'the rock is in the physics');
    assert.ok(L.obstacleAt(obs[1].x, obs[1].z, o) > 0.05, 'the root too');
    assert.equal(L.baseObstacleAt(obs[0].x, obs[0].z, o), 0);
    const drops = L.trailDrops(3790, 3960).filter((d) => d.authored);
    assert.deepEqual(drops.map((d) => d.authored), ['d1']);
    assert.ok(L.trailHeight(3833.2) - L.baseTrailHeight(3833.2) > 0.3, 'the kicker stands');
    assert.ok(L.trailHeight(3899.5) - L.baseTrailHeight(3899.5) > 0.45, 'the ledge stands');
    assert.ok(Math.abs(L.trailHeight(3902) - L.baseTrailHeight(3902)) < 1e-9, 'and has fallen a metre on');
    assert.ok(!L.treadPlain(3832) && L.baseTreadPlain(3832));
    // the berm: a wall on the left, and only there
    const berm = L.trailBerms(3790, 3960).find((w) => w.authored === 'b1');
    assert.ok(berm && berm.height === 1);
    assert.ok(L.bermSide(3865, 1) > 0.9 && L.bermSide(3865, -1) === 0 && L.baseBermSide(3865, 1) === 0);
    assert.ok(L.bermStrength(3865) > 0.9);
    const x = L.trailX(3865);
    assert.ok(L.groundHeight(x + 2.6, 3865) - L.baseGroundHeight(x + 2.6, 3865) > 0.5, 'the wall is in the ground');
    assert.ok(Math.abs(L.groundHeight(x - 2.6, 3865) - L.baseGroundHeight(x - 2.6, 3865)) < 1e-9, 'not on the other side');
    assert.ok(Math.abs(L.groundHeight(x, 3865) - L.baseGroundHeight(x, 3865)) < 0.02, 'not on the line');
    // it grows no faster than the trail's own
    for (let s = berm.s0; s < berm.s1; s += 0.5) assert.ok(Math.abs(L.bermSide(s + 0.5, 1) - L.bermSide(s, 1)) <= L.BERM_RATE * 0.5 * 1.6 + 1e-9, 'at ' + s);
  });
});

test('timber: two seesaws in a row, a beam and a log are the trail\'s own records on the section\'s ground; boulders are solid', async () => {
  const K = await import('../src/world/skillplan.js');
  const W = await import('../src/world/slowplan.js');
  const own = K.trailSkills(3000, 4700).map((f) => f.k);
  laid(TIMBER, (report) => {
    assert.deepEqual(report.dropped, []);
    assert.deepEqual([...report.built].sort(), ['beam-1', 'boulder-1', 'boulder-2', 'log-1', 'seesaw-1', 'seesaw-2']);
    const T = L.sectionSkills();
    assert.deepEqual(T.map((f) => [f.k, f.kind]), [['sec:seesaw-1', 'seesaw'], ['sec:seesaw-2', 'seesaw'], ['sec:beam-1', 'skinny'], ['sec:log-1', 'log']]);
    assert.deepEqual(K.trailSkills(3000, 4700).map((f) => f.k), own, 'the pickers\' list is the trail\'s own');
    assert.equal(L.baseWorld(() => L.sectionSkills().length), 0, 'a picker looking at the base world sees none');
    for (const f of T) {
      const spec = L.SECTION_BUILDS[f.kind === 'skinny' ? 'beam' : f.kind];
      assert.equal(f.L, spec.L, 'the game\'s own length');
      // the deck: on its line it is the timber (o.deck), the base surface under it is not; beside it the ground
      const o = {};
      const p = K.skillPoint(f, f.L / 2, 0);
      const y = L.surfaceHeight(p[0], p[1], o);
      assert.equal(o.deck, f);
      assert.ok(y - L.groundHeight(p[0], p[1]) > 0.2 && Math.abs(y - K.skillLineY(f, f.L / 2)) < 1e-9, f.k + ' stands');
      assert.equal(L.baseSurfaceHeight(p[0], p[1], o), L.baseGroundHeight(p[0], p[1]));
      assert.equal(o.deck, null, 'the base surface has no timber');
      const q = K.skillPoint(f, f.L / 2, f.hw + 0.3);
      L.surfaceHeight(q[0], q[1], o);
      assert.equal(o.deck, null);
      assert.equal(L.onDeck(p[0], p[1]), f.kind !== 'log', 'planks sound, a log does not');
      // along it the surface never steps: from the ground, up, along and down to the ground
      let prev = null;
      for (let u = -3; u <= f.L + 3; u += 0.05) {
        const c = K.skillPoint(f, u, 0);
        const h = L.surfaceHeight(c[0], c[1]);
        if (prev !== null) assert.ok(Math.abs(h - prev) < 0.03, `${f.k}: a step of ${(h - prev).toFixed(3)} m at ${u.toFixed(2)} m along`);
        prev = h;
      }
      // whoever must keep off knows it: the friends' way round, the plants, the animals
      assert.equal(K.skillNear(f.zc), f);
      assert.equal(K.skillDistance(p[0], p[1]), 0);
      assert.equal(K.skillTimber(p[0], p[1]), 0);
      assert.ok(L.sectionSolid(p[0], p[1], 1));
      assert.ok(Math.abs(f.grade) <= 0.12 && f.dev <= L.SECTION_TIMBER_STRAY);
    }
    // two in a row: 11 m apart, each its own record
    assert.ok(T[1].sa - T[0].sb >= L.SECTION_TIMBER_GAP);
    assert.ok(K.seesawSlope(T[0], 0.5) > 0 && K.seesawSlope(T[0], T[0].L - 0.5) < 0, 'it tips as the wheel crosses the pivot');
    // the trail's own rocks under timber are not laid
    for (const o of L.trailObstacles(3790, 3960)) assert.ok(T.every((f) => o.s <= f.sa - 6 || o.s >= f.sb + 3), 'a rock under ' + o.s);
    // the boulders: slowplan's circles, in the board's and the body's collisions; the one in the tread has a lane for the friends
    const R = L.sectionRocks();
    assert.equal(R.length, 2);
    const hit = {};
    for (const b of R) {
      assert.ok(W.boulderCollide(b.x + b.r * 0.5, b.z, 0.2, hit) && hit.rock === b);
      assert.ok(W.boulderCollideAbove(b.x, b.z, 0.2, b.top - 0.1, hit) && !W.boulderCollideAbove(b.x, b.z, 0.2, b.top + 0.1, hit), 'a body is held under its crown only');
      assert.ok(W.rockDistance(b.x, b.z) < 0);
      assert.ok(Math.abs(b.top - (L.groundHeight(b.x, b.z) + W.boulderTall(b))) < 1e-9);
    }
    const lane = L.sectionRockNear(3846);
    assert.ok(lane && lane.lo < 0.1 && lane.hi > 1.8, 'the boulder in the tread: ' + JSON.stringify(lane));
    assert.equal(L.sectionRockNear(3880, 5), null, 'the one beside the trail is nobody\'s lane');
  });
  assert.equal(L.sectionSkills().length, 0);
  assert.equal(L.sectionRocks().length, 0);
  // what cannot stand is dropped with a reason a player can act on
  const doc = JSON.parse(read(TIMBER));
  const drops = (features) => {
    const r = L.setSection({ ...doc, height: [], features });
    L.setSection(null);
    return r.dropped.map((d) => d.reason);
  };
  assert.match(drops([{ id: 'a', kind: 'seesaw', s: 3815 }, { id: 'b', kind: 'seesaw', s: 3819 }])[0], /another timber feature/);
  assert.match(drops([{ id: 'a', kind: 'boulder', s: 3846, side: 'left', offset: 0.5, size: 1.2 }])[0], /leaves a line/);
  assert.match(drops([{ id: 'a', kind: 'seesaw', s: 3815 }, { id: 'r', kind: 'rock', s: 3815 }])[0], /timber feature of this section/);
});

test('ruts: a rut section\'s grooves in the section\'s tread, and only there', () => {
  const baseRuts = L.trailRutSections(3000, 4700).length;
  laid(RUTS, (report) => {
    assert.deepEqual(report.dropped, []);
    const R = L.sectionRuts();
    assert.equal(R.length, 2);
    assert.equal(L.trailRutSections(3000, 4700).length, baseRuts, 'the pickers\' list is the trail\'s own');
    for (const d of R) {
      assert.equal(d.kind, 'ruts');
      const mid = (d.s + d.end) / 2;
      // a groove somewhere across the tread: lower than the ridge beside it, by a rut's depth
      let lo = Infinity;
      let hi = -Infinity;
      let inRut = 0;
      const o = {};
      const p = [0, 0];
      for (let w = -1.2; w <= 1.2; w += 0.02) {
        L.trailPoint(mid, w, p);
        const h = L.surfaceHeight(p[0], p[1], o) - L.groundHeight(p[0], p[1]);
        lo = Math.min(lo, h);
        hi = Math.max(hi, h);
        inRut = Math.max(inRut, o.g);
        assert.ok(Math.abs(L.rutHeight(p[0], p[1]) - h) < 1e-9, 'the strip (world/ruts.js) and the wheel read one function');
      }
      assert.ok(hi - lo > 0.06 && hi - lo < 0.2 && inRut > 0.9, `grooves ${(hi - lo).toFixed(3)} m deep`);
      assert.equal(L.rutAhead(d.s - 20, 40), d, 'followers slow for them');
      L.trailPoint(d.a - 3, 0.4, p);
      assert.equal(L.surfaceHeight(p[0], p[1]), L.groundHeight(p[0], p[1]), 'none before it');
    }
    assert.ok(L.trailObstacles(3790, 3960).every((o) => R.every((d) => o.s <= d.a - 1 || o.s >= d.b + 1)), 'no rock of the trail\'s own in them');
  });
  assert.equal(L.sectionRuts().length, 0);
});

test('the ground is shaped wherever nothing is really in the way: by a great lake, away from its water', () => {
  // (the owner could not shape the ground "more than 100 m past the visible shoreline": the lake at 3640 used to block 3374 to 3906)
  const lay = (pt, key) => {
    const r = L.setSection({ format: SECTION_FORMAT, version: 0, name: 't', zone: { a: 3700, b: 3960 }, features: [], [key]: [pt] });
    L.setSection(null);
    return r;
  };
  // (from 3820: since the shore bends the way out's bend back is tighter and the banks stand 14 m further out, so the
  // water is 26 to 54 m from the trail at 3780 to 3800, inside a curve's band; it was 3800, 3850, 3900)
  for (const s of [3820, 3850, 3900]) {
    assert.equal(lay({ id: 'h', s, dy: 2, span: 20 }, 'height').applied.height, 1, 'a hill at ' + s);
    assert.equal(lay({ id: 'c', s, dx: 4, span: 20 }, 'curve').applied.curve, 1, 'a curve at ' + s);
  }
  // ... and still not where the water is
  const wet = lay({ id: 'h', s: 3725, dy: 2, span: 20 }, 'height');
  assert.equal(wet.applied.height, 0);
  assert.match(wet.dropped[0].reason, /the water of the great lake at 3640 \(\d+ m from the trail\)/);
  // wherever a hollow changed the ground there is no water within reach: the tread never goes under
  const r = L.setSection({ format: SECTION_FORMAT, version: 0, name: 't', zone: { a: 3700, b: 3960 }, features: [], height: [{ id: 'h', s: 3800, dy: -6, span: 40 }] });
  try {
    assert.equal(r.applied.height, 1);
    const p = [0, 0];
    for (let s = 3760; s <= 3840; s += 2) {
      for (let d = -30; d <= 30; d += 3) {
        L.trailPoint(s, d, p);
        if (Math.abs(L.groundHeight(p[0], p[1]) - L.baseGroundHeight(p[0], p[1])) > 1e-9) assert.ok(L.waterAt(p[0], p[1]) > 3, `water ${L.waterAt(p[0], p[1]).toFixed(1)} m from changed ground at ${s}, ${d}`);
      }
    }
  } finally {
    L.setSection(null);
  }
  // the editor's list says where the water is, not a whole zone
  const B = L.sectionBlockers(3700, 3960).filter((t) => t.clear && !t.curve);
  assert.ok(B.length > 0 && B.every((t) => t.b <= 3800), 'blocked by water only to ' + Math.max(...B.map((t) => t.b)));
});

test('a zone the game cannot use is refused with a reason; a thing in the way is dropped with one', () => {
  const doc = JSON.parse(read(SCULPT));
  assert.throws(() => L.setSection({ ...doc, zone: { a: 20, b: 200 } }), new RegExp(`before ${SECTION_START}`));
  assert.throws(() => L.setSection({ ...doc, zone: { a: 3130, b: 3140 } }), /must be \d+ to \d+ m/);
  assert.throws(() => L.setSection('nonsense'), /Invalid JSON/);
  assert.equal(L.getSection(), null, 'a refused section leaves the world as it was');
  // the sample (zone 3790 to 3960) is where a rock, root, kicker, berm and drop all build: all five are laid, none dropped
  const r = sectionRidable(read(SAMPLE));
  assert.equal(r.ok, true);
  assert.equal(r.report.dropped.length, 0);
  assert.equal(r.report.built.length, 5);
  // within SECTION_MARGIN of the zone's end nothing is built
  const near = L.setSection({ ...doc, curve: [], height: [], terrain: [], features: [{ id: 'k', kind: 'kicker', s: 3130 + SECTION_MARGIN - 2 }] });
  L.setSection(null);
  assert.match(near.dropped[0].reason, /zone's end/);
  assert.ok(L.sectionBlockers(3000, 3400).some((t) => /river/.test(t.what)), 'the editor can ask what is in the way');
});

test('sectionRidable: an unsafe curve is refused with reasons, the fixtures pass, and the world is put back', () => {
  const bad = sectionRidable(read(UNSAFE));
  assert.equal(bad.ok, false);
  const rules = bad.reasons.filter((r) => r.severity === 'error').map((r) => r.rule).sort();
  assert.deepEqual(rules, ['bend', 'narrow', 'slant']);
  assert.ok(bad.stats.tightest < SECTION_RADIUS_MIN);
  assert.match(bad.reasons.find((r) => r.rule === 'bend').message, /a rider at 13 mph cannot hold/);
  assert.equal(L.getSection(), null);
  const good = sectionRidable(read(SCULPT));
  assert.equal(good.ok, true);
  assert.ok(good.stats.tightest < L.SIGN_RADIUS && good.stats.tightest > SECTION_RADIUS_MIN, 'a sharp bend, ' + good.stats.tightest);
  assert.ok(good.stats.steepest > 0.2 && good.stats.steepest < SECTION_GRADE_MAX, 'a steep hill, ' + good.stats.steepest);
  assert.deepEqual(good.reasons.map((r) => r.rule).sort(), ['sharp-bend']); // (its hill is under the 95% that is said)
  const none = sectionRidable('{}');
  assert.equal(none.ok, false);
  assert.equal(none.reasons[0].rule, 'invalid');
  // a hill too steep
  const doc = JSON.parse(read(SCULPT));
  const steep = sectionRidable({ ...doc, curve: [], height: [{ id: 'h', s: 3184, dy: 30, span: 12 }] });
  assert.equal(steep.ok, false);
  assert.ok(steep.reasons.some((r) => r.rule === 'grade'));
});

for (const file of [SAMPLE, SCULPT, FEATURES, TIMBER, RUTS]) {
  test(`ridden end to end at Redwood's 13 mph by the autopilot: no fall, and the same ride twice (${fileName(file)})`, () => {
    const tool = here('../tools/section_check.mjs');
    const slow = file === RUTS ? ['--mph=7'] : []; // (ruts are ridden slowly: over 10 mph across a groove is a fall, as in the trail's own)
    const one = node(tool, file, '--ride', '--json', ...slow);
    const two = node(tool, file, '--ride', '--json', ...slow);
    if (file === TIMBER) assert.deepEqual(one.ride.decks, ['sec:seesaw-1', 'sec:seesaw-2', 'sec:beam-1', 'sec:log-1'], 'the wheel was on every timber feature, in order');
    if (file === RUTS) assert.ok(one.ride.ruts > 0.9, 'the wheel was in the ruts');
    assert.equal(one.ok, true, file);
    assert.equal(one.ride.crashed, false, `${file}: fell (${one.ride.cause}) at ${one.ride.at}`);
    assert.equal(one.ride.finished, true, `${file}: stopped at ${one.ride.end}`);
    assert.ok(one.ride.end > one.zone.b + 29);
    assert.ok(one.ride.maxStep < STEP_MAX, `${file}: the surface under the wheel moved ${one.ride.maxStep} m in a step`);
    assert.deepEqual(two.ride, one.ride, file + ': deterministic');
    if (file !== SAMPLE) assert.ok(one.ride.maxOff < 0.8, `${file}: ${one.ride.maxOff} m off the line`);
  });
}

test('the launch contract: ?section=draft reads tf-editor-draft, ?section=<url> fetches; anything wrong is a message and the normal world', async () => {
  const store = (text) => ({ getItem: (k) => (k === 'tf-editor-draft' ? text : null) });
  const fetchOf = (map) => async (url) => (url in map ? { ok: true, status: 200, text: async () => map[url] } : { ok: false, status: 404 });
  try {
    for (const [param, env, re] of [
      ['draft', { storage: store(null) }, /there is no draft/],
      ['draft', { storage: { getItem() { throw new Error('denied'); } } }, /storage/],
      ['draft', { storage: store('{ not json') }, /Invalid JSON/],
      ['draft', { storage: store(JSON.stringify({ ...JSON.parse(read(SCULPT)), version: 7 })) }, /version/],
      ['draft', { storage: store(JSON.stringify({ ...JSON.parse(read(SCULPT)), zone: { a: 10, b: 300 } })) }, /before 140/],
      ['sections/none.json', { fetch: fetchOf({}) }, /could not be fetched \(404\)/],
      ['x.json', { fetch: async () => { throw new Error('offline'); } }, /could not be fetched \(offline\)/],
      ['', {}, /needs "draft" or the address/],
    ]) {
      const r = await loadSection(param, { storage: store(null), fetch: fetchOf({}), ...env });
      assert.match(r.error, re);
      assert.match(r.error, /^Section not loaded: .*Riding the normal trail\.$/s);
      assert.equal(L.getSection(), null, 'the world is left as it was');
    }
    const draft = await loadSection('draft', { storage: store(read(SCULPT)), fetch: fetchOf({}) });
    assert.equal(draft.error, undefined);
    assert.equal(draft.name, 'Sculpted test');
    assert.equal(draft.ok, true);
    assert.match(draft.summary, /^section "Sculpted test" · 4 laid$/);
    assert.ok(Math.abs(L.trailLength(draft.start, draft.zone.a) - LEAD) < 1, 'the ride starts LEAD m of trail before the zone');
    assert.equal(L.getSection().name, 'Sculpted test', 'and it is laid');
    const byUrl = await loadSection('s/f.json', { storage: store(null), fetch: fetchOf({ 's/f.json': read(FEATURES) }) });
    assert.match(byUrl.summary, /6 laid, 1 left out/);
    assert.ok(byUrl.warnings.some((w) => /sign/.test(w)));
    const bad = await loadSection('draft', { storage: store(read(UNSAFE)), fetch: fetchOf({}) });
    assert.equal(bad.ok, false);
    assert.match(bad.summary, /may not be ridable/);
  } finally {
    L.setSection(null);
  }
});

test('trees: the forest\'s own, off the tread, inside the zone, solid for whoever keeps off, capped', () => {
  laid(TREES, (r) => {
    assert.deepEqual([...r.built].sort(), ['t1', 't2', 't3', 't4', 't5']);
    const why = Object.fromEntries(r.dropped.map((d) => [d.id, d.reason]));
    assert.match(why.t6, /the tread: .* must stand at least/);
    assert.match(why.t7, /zone's end/);
    const T = L.SECTION_BUILDS.tree;
    const trees = L.sectionTreesIn(-1e9, -1e9, 1e9, 1e9);
    assert.equal(trees.length, 5);
    const nt = {};
    for (const q of trees) {
      assert.ok(T.species[q.species].includes(q.name), q.name);
      assert.ok(q.z > 3790 + SECTION_MARGIN && q.z < 3960 - SECTION_MARGIN, `${q.id} in the zone`);
      const d = Math.abs(L.nearestTrail(q.x, q.z, nt).d);
      assert.ok(d >= Math.max(T.clear, L.TRAIL_HALF_WIDTH + (q.r ? 0.55 + 1.6 * q.r : 0.5)) - 1e-6, `${q.id}: ${d.toFixed(2)} m from the centre line`);
      assert.equal(q.species === 'bush', q.r === 0, `${q.id}: a bush is soft, a tree has a trunk`);
      if (q.r > 0) assert.ok(L.sectionSolid(q.x, q.z), `${q.id}: animals and posts keep off`);
    }
    assert.equal(L.sectionTreesIn(-1e9, 3960, 1e9, 1e9).length + L.sectionTreesIn(-1e9, -1e9, 1e9, 3790).length, 0, 'none outside the zone');
  });
  // the cap, and two trunks in one spot
  const base = JSON.parse(read(TREES));
  const many = { ...base, features: [] };
  for (let i = 0; i < 260; i++) many.features.push({ id: 'm' + i, kind: 'tree', s: 3810 + (i % 130) * 1.05, side: i < 130 ? 'left' : 'right', species: 'bush', offset: 8, size: 0.6 });
  const rep = L.setSection(many);
  L.setSection(null);
  assert.equal(rep.built.length, L.SECTION_BUILDS.tree.cap);
  assert.ok(rep.dropped.some((d) => /the most trees a section holds/.test(d.reason)));
  const twin = { ...base, features: [base.features[0], { ...base.features[0], id: 'twin' }] };
  const r2 = L.setSection(twin);
  L.setSection(null);
  assert.match(r2.dropped.find((d) => d.id === 'twin').reason, /another tree/);
  assert.throws(() => parseSection(JSON.stringify({ ...base, features: [{ ...base.features[0], species: 'palm' }] })), /species must be one of/);
});

test('a curve by the tutorial signs never moves the trail onto a post', () => {
  // (a zone may begin at SECTION_START, before the TAUNT sign: a curve there used to put its post in the tread)
  const taunt = L.tutorialSigns().find((g) => g.kind === 'tut-taunt');
  assert.ok(taunt && taunt.s > SECTION_START, 'the TAUNT sign stands where a section may be laid');
  for (const c of [{ s: Math.round(taunt.s), dx: 2.5 }, { s: Math.round(taunt.s), dx: -2.5 }, { s: Math.round(taunt.s) - 15, dx: 2.5 }, { s: Math.round(taunt.s) + 18, dx: -2.5 }]) {
    const r = L.setSection({ format: SECTION_FORMAT, version: 0, name: 't', zone: { a: 150, b: 280 }, features: [], curve: [{ id: 'c', span: 30, ...c }] });
    try {
      const nt = L.nearestTrail(taunt.x, taunt.z, {});
      const p = [0, 0];
      for (let w = -L.TRAIL_HALF_WIDTH; w <= L.TRAIL_HALF_WIDTH; w += 0.25) {
        L.trailPoint(nt.s, w, p);
        assert.equal(L.signCollide(p[0], p[1], 0.2, {}), null, `curve ${JSON.stringify(c)} (${r.applied.curve} laid): the post is ${nt.d.toFixed(2)} m from the centre line`);
      }
    } finally {
      L.setSection(null);
    }
  }
});

test('a section tree never stands on a berm', () => {
  const doc = JSON.parse(read(FEATURES));
  doc.features.push({ id: 'tb', kind: 'tree', s: 3865, side: 'left', species: 'pine', offset: 2.7, size: 1, yaw: 0 });
  const r = L.setSection(doc);
  try {
    assert.ok(!r.built.includes('tb'), 'the tree was built on the berm');
    assert.match(r.dropped.find((d) => d.id === 'tb').reason, /berm/);
  } finally {
    L.setSection(null);
  }
});

test('a section ride never starts on a skills feature', async () => {
  const { clearAt } = await import('../src/checkpoints.js');
  const { trailSkills } = await import('../src/world/skillplan.js');
  const f = trailSkills(0, 8000)[0];
  const a = Math.round(L.trailAhead(f.s, LEAD));
  const doc = { format: SECTION_FORMAT, version: 0, name: 't', zone: { a, b: a + 200 }, features: [] };
  try {
    const r = await loadSection('x.json', { storage: null, fetch: async () => ({ ok: true, status: 200, text: async () => JSON.stringify(doc) }) });
    assert.equal(r.error, undefined);
    assert.ok(clearAt(r.start), `the ride starts at ${r.start.toFixed(1)}, on the ${f.kind} at ${f.s.toFixed(1)}`);
    assert.ok(L.trailLength(r.start, a) > LEAD - 1, 'never nearer the zone than LEAD');
  } finally {
    L.setSection(null);
  }
});

test('a section\'s ruts: the nearest ahead is the one ahead, whatever order the document lists them in', () => {
  const doc = { format: SECTION_FORMAT, version: 0, name: 'r', zone: { a: 3790, b: 3960 }, features: [{ id: 'later', kind: 'ruts', s: 3880, length: 20 }, { id: 'earlier', kind: 'ruts', s: 3845, length: 20 }] };
  const r = L.setSection(doc);
  try {
    assert.deepEqual([...r.built].sort(), ['earlier', 'later']);
    for (const s of [3800, 3820, 3830]) assert.equal(L.rutAhead(s, 60).authored, 'earlier', 'at ' + s);
    assert.deepEqual(L.sectionRuts().map((d) => d.authored), ['earlier', 'later']);
  } finally {
    L.setSection(null);
  }
});
