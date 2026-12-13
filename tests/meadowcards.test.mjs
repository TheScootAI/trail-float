// The Valley meadow cards (docs/features/valley-cards.md): the baked atlas and its manifest agree,
// and which plant a card shows is the same every time for a cell.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { meadowKinds, cellMix, plantTile, valleyCardsOn, MAX_TILES } from '../src/world/meadowcards.js';
import { makeRng, hash2i } from '../src/util.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
// (deleting the two asset files removes the cards: the game falls back to the daisies, and these skip)
const FILE = join(ROOT, 'public/assets/valley_cards.json');
const skip = !existsSync(FILE) && 'no valley_cards.json (the Valley cards are removed)';
const manifest = skip ? null : JSON.parse(readFileSync(FILE, 'utf8'));

test('the manifest is consistent with the atlas', { skip }, async () => {
  const kinds = meadowKinds(manifest); // (throws on a tile outside its cell, no size, an unknown kind)
  assert.ok(kinds.flower.length >= 12 && kinds.grass.length >= 6, 'flowers and grasses both');
  assert.equal(kinds.daisy.length, 1, 'the old daisies, as one tile');
  assert.ok(manifest.tiles.length <= MAX_TILES);
  assert.equal(new Set(manifest.tiles.map((t) => t.name)).size, manifest.tiles.length, 'one tile per species');
  const meta = await sharp(join(ROOT, 'public/assets/valley_cards.webp')).metadata();
  assert.equal(meta.width, manifest.cols * manifest.tile[0]);
  assert.equal(meta.height, manifest.rows * manifest.tile[1]);
  assert.ok(meta.hasAlpha);
  assert.ok(statSync(join(ROOT, 'public/assets/valley_cards.webp')).size < 400 * 1024, 'the size budget');
  for (const t of manifest.tiles) assert.ok(t.size[1] > 0.08 && t.size[1] < 1.5 && t.size[0] < 2.5, t.name + ' is plant sized');
});

test('a malformed manifest is refused', { skip }, () => {
  const bad = structuredClone(manifest);
  bad.tiles[0].uv = [0.9, 0.9, 1, 1]; // (not its own cell)
  assert.throws(() => meadowKinds(bad));
});

test('the plant picked for a card is deterministic per cell seed, and meadows are mostly flowers', { skip }, () => {
  const kinds = meadowKinds(manifest);
  const flowers = new Set([...kinds.flower, ...kinds.daisy]); // (the old daisy cards are flowers too)
  const run = (cx, cz, rich) => {
    const rng = makeRng(hash2i(cx, cz, 6161));
    const mix = cellMix(rng, kinds, rich);
    return Array.from({ length: 40 }, () => plantTile(rng, mix));
  };
  assert.deepEqual(run(3, 41, true), run(3, 41, true));
  assert.notDeepEqual(run(3, 41, true), run(4, 41, true));
  let fr = 0;
  let fo = 0;
  let n = 0;
  for (let c = 0; c < 200; c++) {
    for (const k of run(c, 7, true)) fr += flowers.has(k);
    for (const k of run(c, 7, false)) fo += flowers.has(k);
    n += 40;
  }
  assert.ok(fr / n > 0.6, 'a meadow is mostly flowers: ' + fr / n);
  assert.ok(fo / n < 0.55, 'open ground elsewhere is mostly grass: ' + fo / n);
});

test('?cards=old switches the Valley cards off', () => {
  assert.equal(valleyCardsOn(new URLSearchParams('cards=old')), false);
  assert.equal(valleyCardsOn(new URLSearchParams('')), true);
});

test('Original lupines have matching packed buffers and a bounded triangle count', () => {
  const mesh = JSON.parse(readFileSync(join(ROOT, 'public/assets/props/lupine.json'), 'utf8'));
  const vertices = Buffer.from(mesh.position, 'base64').length / 6;
  assert.ok(Number.isInteger(vertices) && vertices > 0);
  for (const attr of ['color', 'normal']) assert.equal(Buffer.from(mesh[attr], 'base64').length, vertices * 3);
  const faces = Buffer.from(mesh.index, 'base64');
  assert.ok(faces.length > 0 && faces.length % 6 === 0 && faces.length / 6 <= 600);
  for (let i = 0; i < faces.length; i += 2) assert.ok(faces.readUInt16LE(i) < vertices);
});

test('alpine relief strip has a transparent skyline and wraps a full turn', async () => {
  const { data, info } = await sharp(join(ROOT, 'public/assets/ranges.webp')).raw().toBuffer({ resolveWithObject: true });
  assert.deepEqual([info.width, info.height, info.channels], [4096, 192, 4]);
  for (let x = 0; x < info.width; x++) {
    assert.equal(data[x * 4 + 3], 0);
    assert.equal(data[((info.height - 1) * info.width + x) * 4 + 3], 255);
  }
});
