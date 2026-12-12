// Line timings for a take whose lines are separated by clear pauses, cut on the silence alone:
//   node tools/voices_cut_gaps.mjs <speaker> <take.mp3> <out.align.json> [words.json] [first line]
// ([first line]: a continuation take, which speaks the script from that line to its end; '' for no words.json)
// Used for the trail traffic's takes (hoots like "Whooo!" and "Woo hoo!" do not survive a
// transcription as words, so tools/voices_align_el.mjs, which counts words, would slip a line).
// The take must speak SCRIPTS[<speaker>].lines in order with a [long pause] between them. For N lines
// the N-1 longest quiet stretches are the cuts; the shortest of those must be clearly longer than the
// longest quiet stretch left inside a line (a comma), or it stops. Each line then runs from its first to
// its last sound (30 dB under the take's peak). [words.json] (a real transcription of the take, eleven
// scribe) is a cross-check only: what was heard inside each cut is printed beside the script's line.
import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { SCRIPTS } from './voices.mjs';

const [name, audio, out, wordsFile, firstLine = '0'] = process.argv.slice(2);
const lines = process.env.VOICE_TAKE_LINES ? JSON.parse(process.env.VOICE_TAKE_LINES) : SCRIPTS[name]?.lines.slice(+firstLine); // (VOICE_TAKE_LINES: voice_add.mjs redo)
if (!lines) throw new Error(`${name}: no such speaker`);
const SR = 44100;
const raw = execFileSync('ffmpeg', ['-v', 'error', '-i', audio, '-ac', '1', '-ar', String(SR), '-f', 'f32le', '-'], { maxBuffer: 1 << 28 });
const pcm = new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength / 4);
const F = 0.01; // s a frame
const win = Math.round(F * SR);
const e = [];
for (let i = 0; i + win <= pcm.length; i += win) {
  let s = 0;
  for (let k = i; k < i + win; k++) s += pcm[k] * pcm[k];
  e.push(s / win);
}
const peak = Math.max(...e);
const loud = e.map((x) => x > peak * 1e-3); // within 30 dB of the peak
// quiet runs between sounds: [from, to) in frames
let first = loud.indexOf(true);
let last = loud.lastIndexOf(true);
const runs = [];
for (let f = first; f <= last; f++) {
  if (loud[f]) continue;
  let g = f;
  while (g <= last && !loud[g]) g++;
  runs.push({ a: f, b: g, len: g - f });
  f = g;
}
const n = lines.length;
if (runs.length < n - 1) throw new Error(`${name}: only ${runs.length + 1} sounds for ${n} lines`);
const byLen = [...runs].sort((x, y) => y.len - x.len);
const cuts = byLen.slice(0, n - 1).sort((x, y) => x.a - y.a);
const shortest = byLen[n - 2].len * F;
const next = (byLen[n - 1]?.len ?? 0) * F;
console.log(`${name}: cuts ${shortest.toFixed(2)} s and longer; the longest pause left inside a line ${next.toFixed(2)} s`);
if (shortest < 0.35 || shortest < next * 1.5) throw new Error(`${name}: the pauses between lines do not stand out (${shortest.toFixed(2)} against ${next.toFixed(2)} s)`);
const pairs = [];
for (let i = 0; i < n; i++) {
  const s = i ? cuts[i - 1].b : first;
  const t = i < n - 1 ? cuts[i].a : last + 1;
  pairs.push([+(s * F).toFixed(3), +(t * F).toFixed(3)]);
}
let mismatched = 0;
if (wordsFile) {
  let words = JSON.parse(readFileSync(wordsFile, 'utf8'));
  if (!Array.isArray(words)) words = words.words;
  words = words.filter((w) => w.type === 'word' || w.type === undefined);
  pairs.forEach(([s, t], i) => {
    const heard = words.filter((w) => (w.start + w.end) / 2 >= s - 0.05 && (w.start + w.end) / 2 <= t + 0.05).map((w) => w.text.trim());
    // letters only, repeats collapsed ("Hiii!" is heard as "Hi."): a hoot may still differ ("Whooo!" heard as "Woo!")
    const norm = (x) => x.toLowerCase().replace(/[^a-z]/g, '').replace(/(.)\1+/g, '$1');
    const same = norm(heard.join('')) === norm(lines[i]);
    if (!same) mismatched++;
    console.log(`  ${same ? ' ' : '?'}${String(i).padStart(2)} ${s.toFixed(2)}-${t.toFixed(2)}  ${lines[i].padEnd(32)} heard: ${heard.join(' ')}`);
  });
  console.log(`${name}: ${n - mismatched} of ${n} lines heard word for word inside their cuts`);
} else pairs.forEach(([s, t], i) => console.log(`  ${String(i).padStart(2)} ${s.toFixed(2)}-${t.toFixed(2)}  ${lines[i]}`));
writeFileSync(out, JSON.stringify(pairs));
