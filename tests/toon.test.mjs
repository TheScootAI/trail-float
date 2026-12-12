// The Pixar art style's own objects (src/toon/, docs/features/style-pixar.md): what the world is fitted to
// must be exactly what it was fitted to with the scans, or rocks would move off their obstacles and the
// colliders' sizes would change. Plain Node: three.js builds geometry without a browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SIZES, toonProps, grassGeometry, flowerGeometry } from '../src/toon/props.js';
import { blob, lathe, tube, chunk, join, tris, unitBox, unitLog, unitRound } from '../src/toon/kit.js';
import { CAST, hairShell, headGeometry } from '../src/toon/character.js';
import { STYLES, ART } from '../src/timeofday.js';
import { pickStyle, DEFAULT_STYLE, KIT, STYLES as STYLES_REG } from '../src/styles.js';

const manifest = JSON.parse(readFileSync(new URL('../public/assets/props/props.json', import.meta.url)));
const KINDS = { fern: 4, grass: 5, rock: 6, stump: 2, log: 1, branch: 3 };

const box = (g) => {
  g.computeBoundingBox();
  const b = g.boundingBox;
  return { min: b.min.toArray(), max: b.max.toArray(), size: [b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z] };
};
const finite = (g) => {
  for (const name of ['position', 'normal']) for (const v of g.attributes[name].array) if (!Number.isFinite(v)) return false;
  return true;
};

test('the props are the scans\' sizes, kinds and counts', () => {
  const { meshes, materials } = toonProps();
  for (const [name, size] of Object.entries(SIZES)) {
    assert.deepEqual(size, manifest.meshes[name].size, `${name}: the size the world is fitted to is the scan's`);
    assert.ok(meshes[name], name);
    assert.equal(meshes[name].size, size);
    assert.ok(materials[meshes[name].material].toon);
    assert.ok(finite(meshes[name].geometry), `${name} has no NaN`);
  }
  for (const [kind, n] of Object.entries(KINDS)) assert.equal(Object.keys(meshes).filter((m) => m.startsWith(kind + '_')).length, n, `${kind}: as many variants as the scans (a cell's draws pick one)`);
});

test('a rock fills exactly its box, standing on the ground: its top is where an obstacle\'s top is put', () => {
  const { meshes } = toonProps();
  for (const name of Object.keys(SIZES).filter((n) => n.startsWith('rock_') || n.startsWith('stump_'))) {
    const b = box(meshes[name].geometry);
    for (let k = 0; k < 3; k++) assert.ok(Math.abs(b.size[k] - SIZES[name][k]) < 1e-3, `${name} axis ${k}: ${b.size[k]} vs ${SIZES[name][k]}`);
    assert.ok(Math.abs(b.min[1]) < 1e-4, `${name} stands on y = 0`);
    assert.ok(Math.abs(b.min[0] + b.max[0]) < 1e-3 && Math.abs(b.min[2] + b.max[2]) < 1e-3, `${name} is centred`);
  }
});

test('the log is the scan\'s length along x and its diameter high (a drop\'s lip log, a stake)', () => {
  const b = box(toonProps().meshes.log_a.geometry);
  assert.ok(Math.abs(b.size[0] - SIZES.log_a[0]) < 1e-3);
  assert.ok(Math.abs(b.max[1] - SIZES.log_a[1]) < 1e-3, 'its back is at the scan\'s height: nothing (the knot) stands above it');
  assert.ok(Math.abs(b.min[1]) < 1e-4);
});

test('everything is cheap: a few hundred triangles at most', () => {
  const { meshes } = toonProps();
  for (const [name, m] of Object.entries(meshes)) {
    const scan = (manifest.meshes[name].index.length * 3) / 4 / (manifest.meshes[name].index32 ? 4 : 2) / 3;
    assert.ok(tris(m.geometry) <= scan, `${name}: ${tris(m.geometry)} triangles, the scan had ${Math.round(scan)}`);
  }
  assert.ok(tris(grassGeometry()) <= 24, `a grass tuft: ${tris(grassGeometry())}`);
  assert.ok(tris(flowerGeometry()) <= 90, `a flower clump: ${tris(flowerGeometry())}`);
});

test('the kit\'s shapes are closed, finite and the size asked for', () => {
  for (const g of [blob({ r: [1, 2, 3], detail: 1, lump: 0.2, flatBase: 0.4 }), lathe([[0, 0], [1, 0.2], [0.5, 1], [0, 1.2]], 8), tube([[0, 0, 0, 0.1], [0, 1, 0, 0.1]], 6), chunk(1, 2, 3, 0.1)]) {
    assert.ok(finite(g));
    assert.ok(g.index && g.index.count % 3 === 0);
  }
  for (const g of [unitBox(), unitLog(), unitRound(0.5), unitRound(0), unitRound(0.3)]) {
    const b = box(g);
    // (a many-sided round is a little inside its circle between corners, as the plain cylinder was)
    for (let k = 0; k < 3; k++) assert.ok(b.size[k] <= 1 + 1e-6 && b.size[k] > 0.94 && Math.abs(b.min[k] + b.max[k]) < 0.03, `a unit shape is the unit box it stands in for (${b.size})`);
    assert.ok(g.attributes.uv, 'and has uvs for a textured material');
  }
  // a chunk's faces all look outward
  const c = chunk(1, 1, 1, 0.1);
  const p = c.attributes.position;
  const n = c.attributes.normal;
  for (let i = 0; i < p.count; i++) assert.ok(p.getX(i) * n.getX(i) + p.getY(i) * n.getY(i) + p.getZ(i) * n.getZ(i) > 0);
  assert.ok(tris(join([chunk(1, 1, 1), chunk(1, 1, 1)])) === 2 * tris(chunk(1, 1, 1)));
});

test('every rider has a look, and the race plates are the owner\'s', () => {
  for (const id of ['rootbeer', 'howlau', 'michelle', 'trooper', 'gent', 'bolt', 'ranger', 'pixie', 'mannequin']) assert.ok(CAST[id], id);
  assert.equal(CAST.rootbeer.plate, '51');
  assert.equal(CAST.howlau.plate, '59');
  assert.equal(CAST.pixie.head, 'pixie'); // (her own hair, not Michelle's puffs)
  assert.equal(CAST.michelle.head, 'puffs');
});

test('hair is one shell on the skull, the same left and right, and a head stays cheap', () => {
  // (the owner: "some of the chararacters hair on the back is just like three clumps. Need to fix that")
  const R = 0.235;
  const g = hairShell(R, [0, 0.12, 0], { half: 2, top: 0.3, line: (a) => -0.6 + 0.3 * a, cols: 16, rows: 5, color: () => [1, 1, 1] });
  assert.ok(tris(g) <= 16 * 6 * 2);
  const p = g.attributes.position;
  let sum = 0;
  for (let i = 0; i < p.count; i++) {
    const d = Math.hypot(p.getX(i), p.getY(i) - 0.12, p.getZ(i)) / R;
    assert.ok(d > 0.9 && d < 1.2, `a hair vertex ${d.toFixed(2)} skull radii out`); // (on the head, not a ball beside it)
    assert.ok(p.getY(i) - 0.12 < R * 1.2 * Math.sin(0.3) + 1e-6); // (and none above where the hat sits)
    sum += p.getX(i);
  }
  assert.ok(Math.abs(sum) < 1e-4, 'the shell is mirrored in x');
  for (const id of Object.keys(CAST)) assert.ok(tris(headGeometry(CAST[id])) <= 3000, `${id}'s head: ${tris(headGeometry(CAST[id]))} triangles`);
});

test('the switch: styles.js picks Pixar (kit pixar) only when asked; in Node it is off, and it is the cartoon light underneath', () => {
  const P = (q) => new URLSearchParams(q);
  assert.equal(pickStyle(P('style=pixar')), STYLES_REG.find((s) => s.id === 'pixar').status === 'ready' ? 'pixar' : DEFAULT_STYLE, 'Pixar is picked only while it is open (locked 2026-12-12: Original only)');
  assert.equal(pickStyle(P('')), DEFAULT_STYLE, 'Original stays the default');
  assert.equal(STYLES_REG.find((s) => s.id === 'pixar').kit, 'pixar');
  assert.equal(KIT, null, 'Node: no kit');
  assert.equal(ART, null, 'Node: no cartoon-family knobs');
  assert.ok(STYLES.pixar && STYLES.pixar.time && STYLES.pixar.ground.paint, 'its numbers: the cartoon light, a painted ground');
  assert.equal(STYLES.pixar.objects, undefined, 'which objects are drawn is styles.js KIT, never a flag here');
});
