// Did a reorganisation of CLAUDE.md lose anything? Compares an old CLAUDE.md (a git ref, default
// 1313ee3: the last whole one, before it was split into docs/features/) with what there is now.
//
//   node tools/docs_diff.mjs [ref]
//
// 1. Every line of the old file longer than 40 characters must appear verbatim (whitespace
//    collapsed) in the new CLAUDE.md or in some docs/**/*.md. Lines deliberately dropped are
//    listed in DROPPED by their line range in the default ref.
// 2. Every double-quoted string in the old "How the owner works" section (the whole-game decisions
//    and the owner's own words) must still be in CLAUDE.md itself; every quote following "the owner"
//    anywhere else in the old file must be in CLAUDE.md or, word for word, in docs/.
// Exit code 1 when anything is missing.
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const BASE = '1313ee3';
const ref = process.argv[2] || BASE;

// Deliberate drops, as [first, last] line numbers (1-based) in BASE:CLAUDE.md.
const DROPPED = [
  [14, 22, 'the Contents block (replaced by the "Read first" index)'],
  [408, 457, 'a stale second copy of the Layout tree left by a merge (it opened a fence that never closed)'],
  [577, 577, 'the Features intro sentence (reworded for the short entries)'],
];

const squash = (s) => s.replace(/\s+/g, ' ').trim();

function mdFiles(dir, out = []) {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) mdFiles(p, out);
    else if (p.endsWith('.md')) out.push(p);
  }
  return out;
}

const old = execFileSync('git', ['show', `${ref}:CLAUDE.md`], { cwd: ROOT, encoding: 'utf8' }).split('\n');
const claude = readFileSync(join(ROOT, 'CLAUDE.md'), 'utf8');
const corpus = squash([claude, ...mdFiles(join(ROOT, 'docs')).map((p) => readFileSync(p, 'utf8'))].join('\n'));
const claudeSq = squash(claude);

const dropped = (n) => ref === BASE && DROPPED.some(([a, b]) => n >= a && n <= b);
const missing = [];
let checked = 0, skipped = 0;
old.forEach((line, i) => {
  const t = squash(line);
  if (t.length <= 40 || /^```/.test(t)) return;
  if (dropped(i + 1)) { skipped++; return; }
  checked++;
  if (!corpus.includes(t)) missing.push(`${i + 1}: ${t.slice(0, 150)}`);
});

// Owner quotes.
const text = old.join('\n');
const a = text.indexOf('\n## How the owner works');
const b = text.indexOf('\n## ', a + 5);
const quotes = new Set(); // whole-game: must stay in CLAUDE.md
const featureQuotes = new Set(); // about one feature: CLAUDE.md or docs/
const QUOTE = /"([^"\n]+?)"|“([^”]+?)”/g; // short ones too ("59"), or the pairs slip
for (const m of squash(text.slice(a, b)).matchAll(QUOTE)) { const q = m[1] ?? m[2]; if (q.length >= 3) quotes.add(q); }
for (const m of squash(text).matchAll(/the owner[^"“]{0,40}?["“]([^"”]{3,}?)["”]/gi)) if (!quotes.has(m[1])) featureQuotes.add(m[1]);
// The owner's words in the old Features sections that do not follow "the owner" (found by hand: the
// quoted strings of 8+ characters there that are not UI text, signs or recorded lines).
for (const q of ['have the signs be much further apart', 'spread out some more',
  'make the trail signs look like hiking trail signs. Brown and white', 'Add hikers as well',
  'the other riders match my speed too well. If I slow down they should not slow right down.',
  'I feel the mannequin voice and the trooper voices are reversed']) featureQuotes.add(q);
// Quotes the owner allowed to leave CLAUDE.md for a named doc (each must be there verbatim instead):
// the two removed styles' entries, question 8 of docs/handoff/mushroom-trip-design.md (approved 2026-12-08).
const MOVED = {
  'docs/features/art-styles-plan.md': [
    'another branch with an art style that is like water colors(?). Like this image. ... Same game, same layout, just different style.',
    'Remove water color art style', 'Remove storybook art style.',
  ],
};
const movedOk = (q) => Object.entries(MOVED).some(([f, list]) => list.includes(q) && squash(readFileSync(join(ROOT, f), 'utf8')).includes(q));
const lostQuotes = [...[...quotes].filter((q) => !claudeSq.includes(q) && !movedOk(q)), ...[...featureQuotes].filter((q) => !corpus.includes(q))];

console.log(`ref ${ref}: ${checked} lines checked, ${skipped} deliberately dropped, ${missing.length} missing`);
for (const m of missing) console.log('  missing ' + m);
console.log(`owner quotes: ${quotes.size + featureQuotes.size} checked, ${lostQuotes.length} lost`);
for (const q of lostQuotes) console.log('  lost quote: "' + q + '"');
if (ref === BASE) for (const [x, y, why] of DROPPED) console.log(`dropped ${x}-${y}: ${why}`);
process.exitCode = missing.length || lostQuotes.length ? 1 : 0;
