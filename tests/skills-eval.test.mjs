// Static checks of the project skills (.claude/skills/*/SKILL.md): frontmatter, and the rules the
// owner's current practice depends on. Reads text files only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SK = join(ROOT, '.claude', 'skills');
const dirs = readdirSync(SK, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
const text = (n) => readFileSync(join(SK, n, 'SKILL.md'), 'utf8');

test('every skill has frontmatter name (= its directory) and a description', () => {
  assert.ok(dirs.length > 0);
  for (const d of dirs) {
    assert.ok(existsSync(join(SK, d, 'SKILL.md')), `${d} has SKILL.md`);
    const m = text(d).match(/^---\n([\s\S]*?)\n---/);
    assert.ok(m, `${d}: frontmatter`);
    const name = m[1].match(/^name:\s*(.+)$/m);
    const desc = m[1].match(/^description:\s*(.+)$/m);
    assert.ok(name && name[1].trim() === d, `${d}: name matches directory`);
    assert.ok(desc && desc[1].trim().length > 20, `${d}: description`);
  }
});

test('publish: ledger flow, no --against instruction', () => {
  const t = text('publish');
  for (const k of ['--no-test', '--mark-published', '--push', 'ledger', 'last-published.json']) {
    assert.ok(t.includes(k), `publish mentions ${k}`);
  }
  const against = t.split('\n').filter((l) => l.includes('--against'));
  for (const l of against) assert.match(l, /no `--against`|not|never|without/i, `--against only as a negative: ${l}`);
});

test('publish and merge-branch do not default to the full suite', () => {
  for (const n of ['publish', 'merge-branch']) {
    const t = text(n);
    assert.ok(!/^\s*(npm test|npm run test)\b/m.test(t), `${n}: no bare npm test instruction`);
    assert.ok(t.includes('full test suite every time'), `${n}: carries the owner's rule`);
    assert.ok(/testsum\.mjs|--tests/.test(t), `${n}: targeted tests`);
  }
});

test('trail-float-art: original shader and clearlight=0', () => {
  const t = text('trail-float-art');
  assert.ok(t.includes('original-shader'));
  assert.ok(t.includes('clearlight=0'));
});

test('new skills exist', () => {
  for (const n of ['staging-compare', 'owner-quote-docs']) assert.ok(dirs.includes(n), n);
  assert.ok(text('staging-compare').includes('--mark-published'));
  assert.ok(text('owner-quote-docs').includes('32,768'));
});

test('no skill tells a session to run the whole suite by default', () => {
  assert.ok(!/run `npm test`/.test(text('add-scanned-asset')));
  assert.ok(!text('trail-float-art').includes('full suite when practical'));
  assert.ok(!text('playtest').includes('(always)'));
  assert.ok(!text('brief-helper').includes('node tools/testsum.mjs; commit'));
});
