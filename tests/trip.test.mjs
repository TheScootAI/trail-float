// The mushroom trip (src/world/tripplan.js; docs/features/mushroom-trip.md). The owner: "can you add a mushroom field
// for them to ride through?" ... "the mushrooms should be normal size as they enter it and then as it switches to the
// low poly version they are HUGE mushrooms all around them."; "I feel like you need a new section for the mushroom field
// rather than adding it to an existing area?": the field is land.js's own place ('mushroom'); the trip follows it.
//
// Checked on EVERY trip in the first 80 km, not the first. What is not here: the drawing (groundcover.js and
// mushrooms.js load three and the trees' ez-tree, which plain node cannot): its guarantees are read from the source,
// and the collider hash with the field on and off is measured in the page (docs/features/mushroom-trip.md).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import * as L from '../src/world/land.js';
import { trailBrush } from '../src/world/brushplan.js';
import { trailBurns, burnAt } from '../src/world/burnplan.js';
import { trailVistas, trailRollVistas } from '../src/world/vistaplan.js';
import {
  trailTrips, tripZone, tripAt, tripRamp, fieldAt, fieldAlong, tripState, tripMushrooms, mushroomScale, setTripDebug,
  fieldGround, tripFlowers, TRIP_HUES, GROUND_LEAD, treadRainbow, rainbowAlong, RAINBOW_PERIOD, RAINBOW_PHASE, RAINBOW_ACROSS,
  FIELD, FRONT, TRIP_LEN, TRIP_SPAN, TRIP_GROW, MUSH_H, MUSH_CAP, MUSH_CLEAR, FIELD_EDGE, ENTRY,
  giantAt, giantFits, giantShape, treeLook, CAP_FLOOR,
} from '../src/world/tripplan.js';
import { TREE_METRICS } from '../src/world/treemetrics.js';
import { trailSkills } from '../src/world/skillplan.js';
import { trailBoulders, trailSplits, trailFords } from '../src/world/slowplan.js';
import { trailBermJumps } from '../src/world/bermjumps.js';
import { KINDS, KIND_IDS, featureAt, startFor } from '../src/checkpoints.js';
import { FEATURES } from '../src/segments.js';
import { tutorialFieldDef } from '../src/tutorial.js';
import { styleReady } from '../src/styles.js';

const FAR = 80000;
const all = trailTrips(0, FAR);
const name = (t) => `the trip at s ${t.a0.toFixed(0)}`;
const len = (a, b) => {
  let sum = 0;
  for (let s = a; s < b; s += 40) sum += L.trailLength(s, Math.min(b, s + 40));
  return sum;
};
const over = (a, b, x, y) => b > x && a < y;

test('a group is TRIP_SPAN = 24 place slots (a literal: land.js is an import cycle)', () => {
  assert.equal(TRIP_SPAN, 24 * L.PLACE_PERIOD);
});

test('where: each field is land.js\'s mushroom place (the cabin slot 5, then one in every 24); the first about 3.3 km of trail in; each inside its group', () => {
  assert.ok(all.length >= 6, `${all.length} trips in ${FAR / 1000} km of z`);
  const first = all[0];
  const km = len(0, first.a0) / 1000;
  assert.ok(km > 3 && km < 4, `${km.toFixed(2)} km of trail to the first`);
  for (const t of all) {
    const p = L.placeAt(L.MUSH_FIELD_SLOT[0] + t.k * L.MUSH_FIELD_SLOT[1]);
    assert.equal(p.type, 'mushroom');
    assert.equal(t.a0, p.s0 - p.half, `${name(t)}: begins where its place does`);
    assert.ok(t.f1 > p.s0 + p.half && t.f0 < p.s0 + p.half, `${name(t)}: the gate's band at the field's far end`);
    const field = len(t.a0, p.s0 + p.half);
    assert.ok(field > 500 && field < 1000, `${name(t)}: ${field.toFixed(0)} m of trail of open field`);
  }
  for (let k = 1; k < 200; k++) if (L.slotType(k) === 'mushroom') assert.ok((k - 5) % 24 === 0, `slot ${k}`);
  for (let i = 0; i < all.length; i++) {
    const t = all[i];
    assert.ok(t.a0 >= t.k * TRIP_SPAN && t.e0 <= (t.k + 1) * TRIP_SPAN, `${name(t)}: inside its group`);
    if (i) assert.ok(t.a0 > all[i - 1].e0 + 4000, `${name(t)}: apart from the one before`);
  }
});

// The owner, after the first build (3.2 km from the gate to the exit): "Now that is trippy!  Ok, 1. It was too long.  It
// should be about 1/3 the length." The whole of it, a0 to e0, was 3940 m of trail; now about 1310.
test('the record: FIELD to the gate, the bands FRONT wide, the giant grove from the gate to the exit band, the gate to the exit TRIP_LEN, the field mirrored after; a third of the first build\'s length', () => {
  for (const t of all) {
    const near = (got, want, tol, what) => assert.ok(Math.abs(got - want) < tol, `${name(t)}: ${what} ${got.toFixed(1)} (want ${want})`);
    near(len(t.a0, t.fa), ENTRY, 2, 'the entry (the field thickening)');
    near(len(t.f0, t.f1), FRONT, 2, 'the entry band');
    near(len(t.g, t.e), TRIP_LEN, 4, 'the gate to the exit');
    near(len(t.x0, t.x1), FRONT, 2, 'the exit band');
    near(len(t.e, t.e0), FIELD, 2, 'the exit field');
    assert.equal(t.b, t.x0, 'the grove runs to the exit band');
    assert.ok(len(t.f1, t.x0) > 350, `${name(t)}: ${len(t.f1, t.x0).toFixed(0)} m of trail of giants, whole`);
    const whole = len(t.a0, t.e0);
    assert.ok(whole > 1200 && whole < 1450, `${name(t)}: ${whole.toFixed(0)} m of trail from the first mushrooms to the last (3940 before: a third)`);
    assert.ok(t.a0 < t.fa && t.fa < t.f0 && t.f0 < t.g && t.g < t.f1 && t.f1 < t.x0 && t.x0 < t.e && t.e < t.x1 && t.x1 < t.e0, `${name(t)}: in order`);
  }
});

test('the field is a section of its own: open, nothing on its tread, nothing else in it (water, a cabin, a bridge, a brush run, a burn, a grand hill, a vista, ruts, a steep, a skills feature, boulders, a split, a ford)', () => {
  for (const t of all) {
    const p = L.placeAt(L.MUSH_FIELD_SLOT[0] + t.k * L.MUSH_FIELD_SLOT[1]);
    const [a, b] = [p.s0 - p.half, p.s0 + p.half];
    for (const q of L.trailPlaces(a - 1000, b + 1000)) {
      if (q === p) continue;
      const r = { mountain: 250, greatlake: 250, sidewinder: q.half, meadow: q.half, cabin: 30, stream: q.half, lake: q.half, river: q.half }[q.type];
      if (r !== undefined) assert.ok(!over(a, b, q.s0 - r, q.s0 + r), `${name(t)}: a ${q.type} at ${q.s0.toFixed(0)}`);
    }
    const lists = {
      'long bridge': [L.trailLongBridges(a - 1000, b + 1000), (x) => [x.a, x.b]],
      'brush run': [trailBrush(a - 2000, b + 1000), (x) => [x.a0, x.b0]],
      burn: [trailBurns(a - 2000, b + 2000), (x) => [x.a, x.b]], // (a burn's fade may reach its first metres, where the mushrooms are few: fieldAt has none on char)
      'grand hill': [L.trailGrandHills(0, FAR), (x) => [x.a, x.b]],
      vista: [trailVistas(a - 1000, b + 1000), (x) => [x.s, x.foot ?? x.s]],
      'long view': [trailRollVistas(a - 1000, b + 1000), (x) => [x.s, x.b ?? x.s]],
      ruts: [L.trailRutSections(a - 1000, b + 1000), (x) => [x.a, x.b]],
      'long steep': [L.trailLongSteeps(a - 1000, b + 1000), (x) => [x.a, x.b]],
      'steep drop': [L.trailSteepDrops(a - 1000, b + 1000), (x) => [x.s - 30, x.s + 30]],
      'skills feature': [trailSkills(a - 1000, b + 1000), (x) => [x.s - 10, x.s + 10]],
      boulders: [trailBoulders(a - 1000, b + 1000), (x) => [x.a0, x.b0 ?? x.a0]],
      split: [trailSplits(a - 1000, b + 1000), (x) => [x.a0 ?? x.a, x.b0 ?? x.b]],
      ford: [trailFords(a - 1000, b + 1000), (x) => [x.s0 - x.half, x.s0 + x.half]],
      'berm jump': [trailBermJumps(a - 1000, b + 1000), (x) => [x.w0 ?? x.lip, x.lip ?? x.w0]],
    };
    for (const [what, [list, span]] of Object.entries(lists)) for (const x of list) assert.ok(!over(a, b, ...span(x)), `${name(t)}: a ${what} at ${span(x)[0].toFixed(0)}`);
    for (let s = a; s < b; s += 3) assert.deepEqual(L.trailObstacles(s, s + 3), [], `${name(t)}: a rock or a root at ${s}`);
    // open meadow across it: no trees by the trail
    for (let s = a + 40; s < b - 40; s += 25) for (const d of [-30, -12, 12, 30]) assert.equal(L.treeDensity(L.trailX(s) + d, s), 0, `${name(t)}: trees at ${s}, ${d}`);
    // the riding surface never steps along it
    let last = L.surfaceHeight ? L.surfaceHeight(L.trailX(a), a) : L.groundHeight(L.trailX(a), a);
    for (let s = a; s < b; s += 0.5) {
      const h = L.surfaceHeight ? L.surfaceHeight(L.trailX(s), s) : L.groundHeight(L.trailX(s), s);
      assert.ok(Math.abs(h - last) < 0.12, `${name(t)}: a step of ${(h - last).toFixed(3)} m at ${s}`);
      last = h;
    }
  }
});

test('deterministic: a fresh copy of the module, asked backwards, lays the same trips', async () => {
  const fresh = await import('../src/world/tripplan.js?fresh=' + Date.now());
  const back = [];
  for (let k = Math.floor(FAR / TRIP_SPAN); k >= 0; k--) back.unshift(...fresh.trailTrips(k * TRIP_SPAN, (k + 1) * TRIP_SPAN));
  assert.deepEqual(back.map((t) => [t.a0, t.g, t.e0]), all.map((t) => [t.a0, t.g, t.e0]));
  const z = all[0].g + 3;
  assert.deepEqual(fresh.tripMushrooms(36, Math.floor(z / 12) * 12, 12), tripMushrooms(36, Math.floor(z / 12) * 12, 12));
});

test('the ramps: tripAt (the look) up through the entry band, 1 in the zone, down through the exit band; tripRamp (the size) up to the gate; 0 outside', () => {
  for (const t of all.slice(0, 3)) { // (the second and third have a burn in their zone)
    let last = -1;
    for (let z = t.a0 - 50; z <= t.f1 + 10; z += 1) {
      const v = tripAt(z);
      assert.ok(v >= last - 1e-12 && v >= 0 && v <= 1, `${name(t)}: tripAt at ${z}`);
      last = v;
    }
    assert.equal(tripAt(t.f0 - 0.5), 0);
    assert.equal(tripAt((t.f1 + t.x0) / 2), 1);
    assert.equal(tripAt(t.x1 + 0.5), 0);
    for (let z = t.x0, l = 1; z <= t.x1; z += 1) {
      const v = tripAt(z);
      assert.ok(v <= l + 1e-12, `${name(t)}: down at ${z}`);
      l = v;
    }
    last = -1;
    for (let z = t.a0 - 10; z <= t.g + 10; z += 1) {
      const v = tripRamp(z);
      assert.ok(v >= last - 1e-12, `${name(t)}: tripRamp at ${z}`);
      last = v;
    }
    assert.equal(tripRamp(t.a0 - 1), 0);
    assert.equal(tripRamp(t.g + 1), 1);
    assert.equal(tripRamp(t.e0 + 1), 0);
    assert.equal(mushroomScale(t.a0), 1);
    assert.equal(mushroomScale((t.g + t.e) / 2), TRIP_GROW);
    // the field: whole from fa through the grove to the exit, nothing past FIELD_EDGE (and its wobble)
    for (let z = t.fa; z <= t.e; z += 5) assert.equal(fieldAlong(z), 1, `${name(t)}: whole at ${z}`);
    for (let z = t.a0; z < t.e0; z += 7) {
      const x = L.trailX(z);
      const out = (FIELD_EDGE + 15) * Math.hypot(1, L.trailDX(z)); // (across the trail: past the edge and its wobble)
      assert.ok(fieldAt(x, z) <= 1 && fieldAt(x, z) >= 0);
      assert.equal(fieldAt(x + out, z), 0, `beyond the edge at ${z}`);
      assert.equal(fieldAt(x - out, z), 0, `beyond the edge at ${z}`);
    }
    assert.equal(fieldAt(L.trailX(t.a0 - 1), t.a0 - 1), 0);
    for (const b of trailBurns(t.a0 - 2000, t.e0 + 2000)) if (b.b0 > t.a0 && b.a0 < t.e0) for (let z = b.a; z < b.b; z += 9) assert.equal(fieldAt(L.trailX(z), z), 0, `no mushrooms on the char at ${z}`);
    assert.equal(fieldAt(L.trailX(t.e0 + 1), t.e0 + 1), 0);
    assert.equal(tripState((t.g + t.b) / 2).phase, 'grove');
    assert.equal(tripState(t.a0 - 5).phase, 'out');
  }
});

test('the mushrooms: off the tread at their own size (cap edge MUSH_CLEAR clear), 8 to 40 cm, growing toward the gate, in their cell', () => {
  for (const t of all.slice(0, 2)) {
    let near = 0;
    let n = 0;
    const early = [];
    const late = [];
    for (let cz = Math.floor(t.a0 / 12) - 1; cz <= Math.floor(t.b / 12); cz++) {
      for (let cx = Math.floor((L.trailX(cz * 12) - 60) / 12); cx <= Math.floor((L.trailX(cz * 12) + 60) / 12); cx++) {
        for (const m of tripMushrooms(cx * 12, cz * 12, 12)) {
          n++;
          assert.ok(m.x >= cx * 12 && m.x < cx * 12 + 12 && m.z >= cz * 12 && m.z < cz * 12 + 12, 'in its cell');
          assert.ok(m.h >= MUSH_H[0] - 1e-9 && m.h <= MUSH_H[1] * TRIP_GROW + 1e-9, `${m.h.toFixed(3)} m`);
          const nt = {};
          const room = L.dirtDistance(m.x, m.z, L.nearestTrail(m.x, m.z, nt)) - L.TRAIL_HALF_WIDTH - MUSH_CAP[m.kind] * m.h;
          assert.ok(room >= MUSH_CLEAR - 1e-9, `a cap ${room.toFixed(3)} m off the tread at ${m.z.toFixed(1)}`);
          if (room < 0.6) near++;
          if (m.z < t.a0 + 40) early.push(m.h);
          if (m.z > t.g) late.push(m.h);
        }
      }
    }
    assert.ok(n > 2000, `${name(t)}: ${n} mushrooms from a0 to the grove's end`);
    assert.ok(near > 50, `${name(t)}: ${near} right beside the tread (the camera sees them pass)`);
    const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
    assert.ok(mean(late) > 1.5 * mean(early), `${name(t)}: bigger by the gate (${mean(early).toFixed(3)} -> ${mean(late).toFixed(3)} m)`);
    assert.ok(late.length > 4 * early.length, `${name(t)}: thicker by the gate`);
  }
  // ?tripscale previews a bigger ramp; still clear of the tread at the bigger size
  const t = all[0];
  for (const m of tripMushrooms(Math.floor(L.trailX(t.g + 20) / 12) * 12, Math.floor((t.g + 20) / 12) * 12, 12, { grow: 30 })) {
    const room = L.dirtDistance(m.x, m.z, L.nearestTrail(m.x, m.z, {})) - L.TRAIL_HALF_WIDTH - MUSH_CAP[m.kind] * m.h;
    assert.ok(room >= MUSH_CLEAR - 1e-9);
  }
  assert.deepEqual(tripMushrooms(0, 600, 12), [], 'none where there is no field');
});

test('never in the tutorial, never with an editor section; ?trip=1 lays one at the start, ?trip=0 none', () => {
  const t = all[0];
  const z = (t.g + t.b) / 2;
  L.setTutorialField(tutorialFieldDef());
  try {
    assert.equal(tripZone(z), null);
    assert.deepEqual(trailTrips(0, FAR), []);
    assert.equal(fieldAt(L.trailX(z), z), 0);
    assert.equal(tripAt(z), 0);
  } finally {
    L.setTutorialField(null);
  }
  const doc = JSON.parse(readFileSync(new URL('./fixtures/section-features.json', import.meta.url), 'utf8'));
  L.setSection(doc);
  try {
    assert.equal(tripZone(z), null);
    assert.deepEqual(trailTrips(0, FAR), []);
  } finally {
    L.setSection(null);
  }
  assert.equal(tripZone(z), t);
  setTripDebug({ at: 140 });
  try {
    const got = trailTrips(0, FAR);
    assert.equal(got.length, 1);
    assert.equal(got[0].a0, 140);
    assert.ok(fieldAt(L.trailX(got[0].g + 10), got[0].g + 10) > 0.9);
    assert.equal(tripZone(z), null, 'the world\'s own are replaced');
    setTripDebug('off');
    assert.deepEqual(trailTrips(0, FAR), []);
  } finally {
    setTripDebug(null);
  }
  assert.equal(trailTrips(0, FAR).length, all.length);
});

test('nothing in the world reads it, and it reads records only: no feature, collider or ground can move', () => {
  const src = new URL('../src/', import.meta.url);
  const users = [];
  const walk = (dir) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      if (e.isDirectory()) walk(new URL(e.name + '/', dir));
      else if (e.name.endsWith('.js') && e.name !== 'tripplan.js' && /from '[./]*(world\/)?tripplan\.js'/.test(readFileSync(new URL(e.name, dir), 'utf8'))) users.push(e.name);
    }
  };
  walk(src);
  assert.deepEqual(users.sort(), ['checkpoints.js', 'fauna.js', 'finds.js', 'forest.js', 'groundcover.js', 'main.js', 'mushrooms.js', 'segments.js', 'terrain.js']); // (finds.js: no find inside a trip's band, a pickup only, nothing solid; terrain.js: the field's ground colour, a picture only: fieldGround; forest.js: a tree's look, after every rule: treeLook; fauna.js: the animals' mood on the trip, never a spawn of faunaBetween's: tests/tripfauna.test.mjs)
  const code = readFileSync(new URL('world/tripplan.js', src), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  for (const word of ['groundHeight', 'surfaceHeight', 'treeDensity', 'trailObstacles', 'landmark', 'trailSkills', 'Sign', "from 'three'", 'document', 'localStorage']) assert.ok(!code.includes(word), `tripplan.js reads ${word}`);
  // groundcover.js: the field's block draws from its own numbers and adds nothing a body can hit
  const gc = readFileSync(new URL('world/groundcover.js', src), 'utf8');
  const block = gc.slice(gc.indexOf('    if (trip) {'), gc.indexOf('    if (V.fern) {'));
  assert.ok(block.includes('tripMushrooms') && block.length < 1200, 'found the block');
  for (const word of ['rng()', 'solids', 'tops']) assert.ok(!block.includes(word), `the field's block uses ${word}`);
  // the plants it takes the place of go by a hash of where, as the burn's do (no draw from rng)
  assert.match(gc, /trip && hash2i\(Math\.floor\(v\.x \* 32\), Math\.floor\(v\.z \* 32\), 9917\)/);
});

test('Start at "Mushroom field", a segment over its field, and tools/where.mjs trip', () => {
  assert.ok(KIND_IDS.includes('trip'));
  assert.equal(featureAt('trip', 0), all[0].a0);
  assert.equal(featureAt('trip', 1), all[1].a0);
  assert.equal(KINDS.find((k) => k.id === 'trip').label, 'Mushroom field');
  // it lands at the field's start (land.js's mushroom place), before its first mushrooms and well before the entry band
  const p = L.placeAt(L.MUSH_FIELD_SLOT[0]);
  assert.equal(all[0].a0, p.s0 - p.half);
  const at = startFor('trip', 0);
  assert.ok((at.z ?? at.s ?? at) <= all[0].a0 && (at.z ?? at.s ?? at) < all[0].f0 - 200, `Start at lands at ${JSON.stringify(at)}`);
  const seg = FEATURES.find((f) => f.kind === 'trip');
  assert.deepEqual(seg.span(all[0]), [all[0].a0, all[0].e0]);
  const out = execFileSync(process.execPath, [new URL('../tools/where.mjs', import.meta.url).pathname, 'trip'], { encoding: 'utf8' });
  assert.match(out, /trailTrips\(0, 31200\): 3 /);
});

test('phase 2, which look each tree wears: giants up with the entry band, whole through the grove, the mirror at the exit; deterministic; never a low cap over the tread', () => {
  const pine = TREE_METRICS.find((m) => m.name === 'pineA');
  const bush = TREE_METRICS.find((m) => m.name === 'bushA');
  for (const t of all.slice(0, 3)) {
    let last = -1;
    for (let z = t.a0; z <= t.f1 + 5; z += 1) {
      const v = giantAt(z);
      assert.ok(v >= last - 1e-12, `${name(t)}: giantAt at ${z}`);
      assert.ok(Math.abs(v - tripAt(z)) < 1e-12, `${name(t)}: the giants turn with the look in the entry band (${z})`);
      last = v;
    }
    assert.equal(giantAt(t.f0 - 1), 0);
    for (let z = t.f1; z <= t.x0; z += 3) assert.equal(giantAt(z), 1, `${name(t)}: the grove whole at ${z}`);
    last = 2;
    for (let z = t.x0; z <= t.x1 + 5; z += 1) {
      const v = giantAt(z);
      assert.ok(v <= last + 1e-12 && Math.abs(v - tripAt(z)) < 1e-12, `${name(t)}: the exit mirrored at ${z}`);
      last = v;
    }
    assert.equal(giantAt(t.x1 + 1), 0);
    // (the bands run by z, the gates by metres of trail: on a winding band the two middles differ a little)
    assert.ok(Math.abs(tripAt(t.e) - 0.5) < 0.15 && Math.abs(tripAt(t.g) - 0.5) < 0.15, `${name(t)}: each band about centred on its gate`);
  }
  // the pick: by where it stands, the same asked twice; outside a trip always as launched; no paper unless the look turns
  const t = all[0];
  let giants = 0;
  let paper = 0;
  for (let z = t.a0 - 100; z < t.e0 + 100; z += 1.7) {
    for (const d of [-25, -9, -5.5, 6, 14]) {
      const x = L.trailX(z) + d;
      const ad = L.dirtDistance(x, z, L.nearestTrail(x, z, {}));
      for (const m of [pine, bush, TREE_METRICS.find((q) => q.name === 'aspenC')]) {
        for (const sc of [0.78, 1.28]) {
          const a = treeLook(x, z, m, sc, ad, true);
          assert.equal(a, treeLook(x, z, m, sc, ad, true), 'deterministic');
          assert.notEqual(treeLook(x, z, m, sc, ad, false), 1, 'no paper when the look does not turn');
          if (giantAt(z) === 0 && tripAt(z) === 0) assert.equal(a, 0);
          if (a === 2) {
            giants++;
            const g = giantShape(m);
            if (g.cap * sc + MUSH_CLEAR >= ad - L.TRAIL_HALF_WIDTH) assert.ok(!g.bush && g.low * sc >= CAP_FLOOR, `a cap ${(g.low * sc).toFixed(2)} m up over the tread`);
          }
          if (a === 1) paper++;
          assert.equal(treeLook(x, z, m, sc, ad, true, true) === 2, false, 'a charred tree is never a giant');
        }
      }
    }
  }
  assert.ok(giants > 100 && paper > 100, `${giants} giants, ${paper} paper`);
  assert.equal(giantFits(TREE_METRICS.find((m) => m.name === 'brush'), 1, 50), false, 'a brush run\'s bush never');
});

test('the features that stood where a field is now are laid out as before and left out of the world: everything else as it was', async () => {
  const { pickBrush } = await import('../src/world/brushplan.js');
  const { pickBoulders, pickSplits } = await import('../src/world/slowplan.js');
  const { pickBermJumps, trailBermJumps } = await import('../src/world/bermjumps.js');
  const p = L.pickPlaceAt(L.MUSH_FIELD_SLOT[0]);
  assert.equal(p.type, 'cabin', 'the pickers see the slot as the cabin it was');
  assert.equal(L.placeAt(L.MUSH_FIELD_SLOT[0]).type, 'mushroom');
  const lists = {
    'steep drop': [L.pickSteepDrops, L.trailSteepDrops, (d) => [d.s - 60, d.end + 50]],
    'long steep': [L.pickLongSteeps, L.trailLongSteeps, (d) => [d.a, d.b]],
    ruts: [L.pickRutSections, L.trailRutSections, (d) => [d.a, d.b]],
    brush: [pickBrush, trailBrush, (z) => [z.a0, z.b0]],
    boulders: [pickBoulders, trailBoulders, (z) => [z.a0, z.b0]],
    split: [pickSplits, trailSplits, (z) => [z.a0, z.b0]],
    'berm jump': [pickBermJumps, trailBermJumps, (j) => [j.lo0, j.hi0]],
  };
  for (const [what, [pick, world, span]] of Object.entries(lists)) {
    const all = pick(0, FAR);
    const key = (d) => span(d).map((v) => v.toFixed(3)).join();
    const kept = new Set(world(0, FAR).map(key));
    const mine = new Set(all.map(key));
    assert.ok([...kept].every((k) => mine.has(k)), `${what}: the world's are the pickers' own`);
    for (const d of all) if (!kept.has(key(d))) assert.ok(L.inMushroomField(...span(d)), `${what} at ${span(d)[0].toFixed(0)}: left out, but not in a field`);
    assert.ok(all.length > kept.size || what === 'split', `${what}: none left out in ${FAR} m?`);
  }
});

// The owner (2026-12-08): "The mushroom trip needs to be very colorful.  More mushrooms throughout, none of the grey
// ground, the ground should be covered with flowers and mushrooms.  Colorful and trippy."
test('colourful: the field\'s ground coloured over it and its lead-in, flowers over its floor off the tread, rainbow caps', () => {
  const nt = {};
  for (const t of all.slice(0, 3)) {
    const mid = (t.fa + t.f0) / 2;
    const x = L.trailX(mid);
    assert.equal(fieldGround(x + 30, mid), 1 - burnAt(x + 30, mid), `${name(t)}: the field's floor whole`);
    const xa = L.trailX(t.a0) + 10;
    assert.ok(Math.abs(fieldGround(xa, t.a0) - 0.5 * (1 - burnAt(xa, t.a0))) < 1e-9, `${name(t)}: half coloured where its first mushrooms stand (none on a burn's char)`);
    assert.ok(fieldGround(L.trailX(t.a0 - GROUND_LEAD - 5) + 10, t.a0 - GROUND_LEAD - 5) === 0, `${name(t)}: none before its lead-in`);
    assert.ok(fieldGround(L.trailX(t.e0 + GROUND_LEAD + 5) + 10, t.e0 + GROUND_LEAD + 5) === 0, `${name(t)}: none after its lead-out`);
    assert.ok(fieldGround(x + 160, mid) === 0, `${name(t)}: not out past its sides`);
    // the owner: "The ground should be those trippy colors through the whole thing until you get through it.  I like how the
    // trees came back to "normal" first and then the ground gradually did.": whole from the field to the exit ...
    for (let z = t.fa; z <= t.e; z += 4) {
      const xg = L.trailX(z) + 10;
      assert.ok(fieldGround(xg, z) >= 0.999 * (1 - burnAt(xg, z)), `${name(t)}: the ground whole at ${z}`);
    }
    // ... and still coloured where the trees are themselves again (past x1), fading only after
    const xb = L.trailX(t.x1 + 5) + 10;
    assert.equal(giantAt(t.x1 + 5), 0);
    assert.equal(tripAt(t.x1 + 5), 0);
    assert.ok(fieldGround(xb, t.x1 + 5) > 0.7 * (1 - burnAt(xb, t.x1 + 5)), `${name(t)}: the ground still coloured after the trees came back`);
    let lastG = 2;
    for (let z = t.e; z <= t.e0 + GROUND_LEAD + 1; z += 2) {
      const v = fieldGround(L.trailX(z) + 10, z);
      assert.ok(v <= lastG + 1e-9, `${name(t)}: the ground fades without coming back (${z})`);
      lastG = v;
    }
    // flowers: thick mid-field, every card off the tread, in a rainbow hue
    let n = 0;
    for (let cz = Math.floor((mid - 24) / 12); cz <= Math.floor((mid + 24) / 12); cz++) {
      for (let cx = Math.floor((x - 24) / 12); cx <= Math.floor((x + 24) / 12); cx++) {
        for (const f of tripFlowers(cx * 12, cz * 12, 12)) {
          n++;
          const room = L.dirtDistance(f.x, f.z, L.nearestTrail(f.x, f.z, nt)) - L.TRAIL_HALF_WIDTH + 0.02;
          assert.ok(f.w / 2 <= room + 1e-9, `a card over the tread at ${f.z.toFixed(1)}`);
          assert.ok(TRIP_HUES.includes(f.rgb));
        }
        for (const m of tripMushrooms(cx * 12, cz * 12, 12)) assert.ok(TRIP_HUES.includes(m.hue));
      }
    }
    assert.ok(n > 25 * 25, `${name(t)}: ${n} flowers in 25 cells mid-field`);
  }
  assert.deepEqual(tripFlowers(0, 600, 12), [], 'none where there is no field');
  assert.equal(fieldGround(0, 600), 0);
});

// The owner: "What if the trail was a rainbow?"
test('the tread a rainbow: the spectrum along z and in bands across it, smooth and periodic, as strong as the ground\'s colour; the shader draws the same numbers', () => {
  const c = [0, 0, 0];
  let lastC = treadRainbow(0).slice();
  for (let z = 0; z < 3 * RAINBOW_PERIOD; z += 0.5) {
    treadRainbow(z, 0, c);
    for (let i = 0; i < 3; i++) {
      assert.ok(c[i] >= 0 && c[i] <= 1);
      assert.ok(Math.abs(c[i] - lastC[i]) < 0.05, `smooth at ${z}`);
      assert.ok(Math.abs(c[i] - treadRainbow(z + RAINBOW_PERIOD)[i]) < 1e-9, 'periodic');
    }
    assert.ok(Math.max(...c) - Math.min(...c) > 0.5, `saturated at ${z}`);
    lastC = c.slice();
    // across: the centre and an edge RAINBOW_ACROSS of a turn apart (another hue side by side), the two edges mirrored by turn
    const e1 = treadRainbow(z, 1);
    const e2 = treadRainbow(z, -1);
    assert.ok(Math.hypot(e1[0] - c[0], e1[1] - c[1], e1[2] - c[2]) > 0.5, `bands across the tread at ${z}`);
    assert.deepEqual(treadRainbow(z, 3), e1, 'clamped at the edge');
    assert.ok(Math.abs(treadRainbow(z + RAINBOW_PERIOD * RAINBOW_ACROSS)[0] - e1[0]) < 1e-9 && Math.abs(treadRainbow(z - RAINBOW_PERIOD * RAINBOW_ACROSS)[1] - e2[1]) < 1e-9);
  }
  // every hue on the way: red, green and blue each lead somewhere in a period
  for (let i = 0; i < 3; i++) {
    let lead = false;
    for (let z = 0; z < RAINBOW_PERIOD; z += 1) {
      const q = treadRainbow(z);
      if (q[i] > 0.9 && q[i] > q[(i + 1) % 3] + 0.4 && q[i] > q[(i + 2) % 3] + 0.4) lead = true;
    }
    assert.ok(lead, `channel ${i} leads somewhere`);
  }
  for (const t of all.slice(0, 3)) {
    for (let z = t.fa; z <= t.e; z += 5) assert.ok(rainbowAlong(z) >= 0.999 * (1 - burnAt(L.trailX(z), z)), `${name(t)}: the rainbow whole at ${z}`);
    assert.equal(rainbowAlong(t.a0 - GROUND_LEAD - 1), 0);
    assert.equal(rainbowAlong(t.e0 + GROUND_LEAD + 1), 0);
    for (let z = t.a0 - GROUND_LEAD; z < t.e0 + GROUND_LEAD; z += 7) assert.ok(Math.abs(rainbowAlong(z) - fieldGround(L.trailX(z), z)) < 1e-9, `${name(t)}: with the ground's colour at ${z}`);
  }
  assert.equal(rainbowAlong(600), 0);
  // terrain.js builds its GLSL from these numbers, on the trip's own program (Original's ground text untouched: original-shader.test.mjs)
  const tsrc = readFileSync(new URL('../src/world/terrain.js', import.meta.url), 'utf8');
  const glsl = tsrc.slice(tsrc.indexOf('const TRIP_GLSL'), tsrc.indexOf('export function tripTerrainVariant'));
  assert.match(glsl, /0\.5 \+ 0\.5 \* cos\(6\.2831853 \* \(vWPos\.z \/ \$\{RAINBOW_PERIOD\.toFixed\(1\)\} \+ \$\{RAINBOW_ACROSS\.toFixed\(3\)\} \* owAcross - vec3\(\$\{RAINBOW_PHASE/);
  assert.match(glsl, /float owAcross = clamp\(vLand\.w \/ edge, -1\.0, 1\.0\);/);
  assert.match(glsl, /owTripG \* tread\)/, 'on the tread, as strong as the ground');
  assert.match(tsrc, /import \{[^}]*RAINBOW_PERIOD, RAINBOW_PHASE, RAINBOW_ACROSS[^}]*\} from '\.\/tripplan\.js'/);
  assert.ok(Number.isInteger(RAINBOW_ACROSS * 1000), 'across survives toFixed(3)');
  assert.ok(Number.isInteger(RAINBOW_PERIOD * 10), 'the period survives toFixed(1)');
});

test('the live look (Low-poly in the grove): per object by where it stands, the sky, haze and light by the camera; no program built in the band; Original untouched', async () => {
  const src = (f) => readFileSync(new URL('../src/' + f, import.meta.url), 'utf8');
  // the paper twins: a mushroom, rock, stump or log is routed by a hash of where it stands against tripAt there (no draw
  // from the cell's random numbers, so its solids and tops and every other thing in the cell stay where they were)
  const gc = src('world/groundcover.js');
  const route = gc.split('\n').find((l) => l.includes("TWIN_SEED) / 4294967296"));
  assert.ok(route && /hash2i\(Math\.floor\(v\.x \* 16\), Math\.floor\(v\.z \* 16\), TWIN_SEED\)/.test(route) && route.includes('tripAt(v.z)') && !/rng\(/.test(route), route);
  assert.match(gc, /const TWIN = \/\^\(mush\|rock\|stump\|log\)/);
  // env.js: the trip's look moves colours and strengths only (no material, define or needsUpdate in tripLook), and it
  // never reads tripplan.js (main.js hands it the share: the users list above)
  const env = src('world/env.js');
  const look = env.slice(env.indexOf('  tripLook(share'), env.indexOf('  update(camera'));
  assert.ok(look.length > 200 && !/needsUpdate|new THREE|defines|onBeforeCompile/.test(look), 'tripLook: uniforms and light colours only');
  const { tripSkyFrag } = await import('../src/world/env.js');
  const sky = tripSkyFrag();
  assert.ok(sky.includes('uniform float uMix;') && sky.includes('gl_FragColor = vec4(col, uMix);') && sky.includes('vec2 owTri(') && sky.includes('owSaw('), 'the paper sky: bands, triangle clouds, ridgelines, faded by the share');
  // main.js: the kit is compiled as drawn (the post chain's scene target; the shadow pass without fog, the pass's side)
  // before it is shown, and dropped whole (trees, twins, sky) once the trip is behind
  const main = src('main.js');
  const warm = main.slice(main.indexOf('function warmPrograms('), main.indexOf('function tripWarmables('));
  assert.ok(warm.includes('post ? post.sceneRT : null') && warm.includes('scene.fog = null') && warm.includes('SHADOW_SIDE[keep.side]'), 'warmPrograms: the targets the frame draws into');
  const kit = main.slice(main.indexOf('function tripKit('), main.indexOf('function present('));
  for (const call of ['forest.dropAlt()', 'cover.dropTripTwins()', 'env.dropTripSky()', 'forest.showAlt()', 'cover.showTripTwins()']) assert.ok(kit.includes(call), call);
  assert.match(main, /env\.tripLook\(forest\.alt && cover\.tripTurn \? tripAt\(camera\.position\.z\) : 0\)/);
  assert.ok(main.includes('tripKit(sim.z, true);'), 'a boot inside the lead builds and warms the kit before the first frame');
  assert.ok(gc.includes('this.twins.keys.has(l.twin)'), 'a base layer gives up only the twins that exist (a kit built before the props)');
  // Low-poly is paper already; the tutorial never; Cartoon and Pixar (timeofday.js ART) keep their own look (the owner,
  // 2026-12-12: "Should Cartoon and Pixar also turn Low-poly in the mushroom grove? - No")
  assert.match(main, /forest\.tripTurn = KIT !== 'lowpoly' && !ART && !TUTORIAL/);
  assert.match(main, /import \{[^}]*\bART\b[^}]*\} from '\.\/timeofday\.js'/);
  // with the turn off nothing of Low-poly's is built for the grove: no paper trees, twins or paper sky (giants only, 'vivid')
  const protos = main.slice(main.indexOf('function tripProtos('), main.indexOf('function* tripBuild('));
  assert.ok(protos.includes('if (forest.tripTurn) TREE_DEFS.forEach') && protos.includes("forest.tripTurn || KIT === 'lowpoly' ? 'paper' : 'vivid'"), 'tripProtos: paper trees only when the look turns');
  const build = main.slice(main.indexOf('function* tripBuild('), main.indexOf('const SHADOW_SIDE'));
  assert.ok(/if \(cover\.tripTurn\) \{[^}]*cover\.buildTripTwins\(\);[^}]*env\.tripSky\(\);/.test(build), 'twins and paper sky only when the look turns');
  // tf-style is never touched by the trip
  for (const f of ['world/env.js', 'world/groundcover.js', 'world/tripplan.js']) assert.ok(!/tf-style|ART_KEY|saveStyle/.test(src(f)), f);
});

// The owner, 2026-12-12: "Should Cartoon and Pixar also turn Low-poly in the mushroom grove? - No". The look turns in
// Original only: main.js's `KIT !== 'lowpoly' && !ART`, evaluated per style in a page-like module load (styles.js reads
// location.search once at load, so each style gets a process of its own).
test('the grove turns to Low-poly in Original only: not in Low-poly (paper already), Cartoon or Pixar', async () => {
  const turns = (style) =>
    execFileSync(process.execPath, ['--input-type=module', '-e', `globalThis.location = { search: '?style=${style}' }; const { KIT, STYLE_NAME } = await import('./src/styles.js'); const { ART } = await import('./src/timeofday.js'); process.stdout.write(JSON.stringify([STYLE_NAME, KIT !== 'lowpoly' && !ART]));`], { cwd: new URL('..', import.meta.url), encoding: 'utf8' });
  for (const [style, want] of [['default', true], ['lowpoly', false], ['pixar', false], ['cartoon', false]]) { const open = style === 'default' || styleReady(style); assert.deepEqual(JSON.parse(turns(style)), [open ? style : 'default', open ? want : true], style); } // (a locked style falls back to Original)
});
