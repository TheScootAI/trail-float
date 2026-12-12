// Line timings for an ElevenLabs take: node tools/voices_align_el.mjs <character> <words.json> <out.align.json>
// <words.json> is the speech-to-text result (creative_transcribe_audio, eleven_scribe_v1) of the take: an array
// (or {words: [...]}) of {text, type: 'word', start, end}. The take must speak SCRIPTS[<character>].lines in order, so each
// line is the run of heard words its letters align to; its [start, end] goes to <out.align.json> for tools/voices.mjs.
// An optional [first line] says where in the script the take starts (a continuation take: 22), and the take then
// runs to the end of the script. An optional [take.mp3] snaps every line to the audio (needs ffmpeg): the word times
// of an eleven_v4 take come from aligning the prompt and can be 0.1 to 0.3 s out, which clipped the first or last
// sound of a line. Between two lines the cut goes at the quietest moment near the gap the words give, and each line
// then runs from its first to its last sound (30 dB under the take's peak) between its two cuts.
import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { SCRIPTS } from './voices.mjs';

const [name, wordsFile, out, first = '0', audio] = process.argv.slice(2);

function snap(pairs, file) {
  const SR = 44100;
  const raw = execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-ac', '1', '-ar', String(SR), '-f', 'f32le', '-'], { maxBuffer: 1 << 28 });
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
  const loud = (f) => e[f] > peak * 1e-3; // within 30 dB of the peak
  const smooth = (f) => (e[f - 1] ?? e[f]) + e[f] + (e[f + 1] ?? e[f]);
  const cuts = [0];
  for (let i = 0; i + 1 < pairs.length; i++) {
    const a = Math.max(0, Math.floor((pairs[i][1] - 0.3) / F));
    const b = Math.min(e.length - 1, Math.ceil((pairs[i + 1][0] + 0.3) / F));
    let best = a;
    for (let f = a; f <= b; f++) if (smooth(f) < smooth(best)) best = f;
    const db = 10 * Math.log10(e[best] / peak);
    if (db > -30) console.warn(`${name}: no quiet gap between lines ${i} and ${i + 1} (${db.toFixed(0)} dB at ${(best * F).toFixed(2)} s)`);
    cuts.push(best);
  }
  cuts.push(e.length);
  pairs.forEach((p, i) => {
    let s = cuts[i];
    let t = cuts[i + 1] - 1;
    while (s < t && !loud(s)) s++;
    while (t > s && !loud(t)) t--;
    p[0] = +(s * F).toFixed(3);
    p[1] = +((t + 1) * F).toFixed(3);
  });
}
let words = JSON.parse(readFileSync(wordsFile, 'utf8'));
if (!Array.isArray(words)) words = words.words;
words = words.filter((w) => w.type === 'word' || w.type === undefined);
// eleven_v4 direction tags ("[deadpan, flat robotic monotone]") come back as word tokens: drop them, however split
let inTag = false;
words = words.filter((w) => {
  const t = w.text.trim();
  const tag = inTag || t.startsWith('[');
  inTag = tag && !t.endsWith(']');
  return !tag;
});
// Which words are each line's: the script's letters are aligned to the letters that were heard (a global edit-distance
// alignment), so a word written as one and heard as two ("Rootbeer" / "Root beer"), a number heard as digits or a
// word the voice changed does not slip every later line by a word, as counting words did. With the script spoken word
// for word it gives exactly what counting gave. A line whose heard words are not its script is printed.
const norm = (t) => t.toLowerCase().replace(/[^a-z0-9]/g, '');
// VOICE_TAKE_LINES (a JSON array of texts): the take speaks exactly these (voice_add.mjs redo: lines re-recorded in place)
const lines = process.env.VOICE_TAKE_LINES ? JSON.parse(process.env.VOICE_TAKE_LINES) : SCRIPTS[name].lines.slice(+first);
const sc = []; // per script letter: its line
lines.forEach((line, i) => {
  for (const ch of norm(line)) sc.push({ ch, i });
});
const hc = []; // per heard letter: its word
words.forEach((w, k) => {
  for (const ch of norm(w.text)) hc.push({ ch, k });
});
const W = hc.length + 1;
const cost = new Uint16Array((sc.length + 1) * W);
for (let j = 0; j <= hc.length; j++) cost[j] = j;
for (let i = 1; i <= sc.length; i++) {
  cost[i * W] = i;
  for (let j = 1; j <= hc.length; j++) {
    cost[i * W + j] = Math.min(cost[(i - 1) * W + j - 1] + (sc[i - 1].ch === hc[j - 1].ch ? 0 : 1), cost[(i - 1) * W + j] + 1, cost[i * W + j - 1] + 1);
  }
}
const from = lines.map(() => Infinity);
const to = lines.map(() => -1);
for (let i = sc.length, j = hc.length; i > 0 && j > 0; ) {
  const c = cost[i * W + j];
  if (sc[i - 1].ch === hc[j - 1].ch && c === cost[(i - 1) * W + j - 1]) {
    const l = sc[i - 1].i;
    from[l] = Math.min(from[l], hc[j - 1].k);
    to[l] = Math.max(to[l], hc[j - 1].k);
    i--;
    j--;
  } else if (c === cost[(i - 1) * W + j - 1] + 1) {
    i--;
    j--;
  } else if (c === cost[(i - 1) * W + j] + 1) i--;
  else j--;
}
let used = 0;
const pairs = lines.map((line, i) => {
  if (to[i] < 0) throw new Error(`${name}: line ${i} was not heard (${line})`);
  // (a word two lines' letters both matched belongs to the earlier line)
  const lo = i && from[i] <= to[i - 1] ? to[i - 1] + 1 : from[i];
  const run = words.slice(lo, to[i] + 1);
  if (!run.length) throw new Error(`${name}: line ${i} shares its words with line ${i - 1} (${line})`);
  used += run.length;
  const heard = run.map((w) => w.text.trim()).join(' ');
  if (norm(heard) !== norm(line)) console.warn(`${name}: line ${i} heard "${heard}" for "${line}"`);
  return [run[0].start, run[run.length - 1].end];
});
if (used !== words.length) console.warn(`${name}: ${words.length - used} heard words are in no line`);
if (audio) snap(pairs, audio);
pairs.forEach((p, i) => {
  if (p[1] - p[0] < 0.3) console.warn(`${name}: line ${i} is ${(p[1] - p[0]).toFixed(2)} s long (${lines[i]}): its words went to a neighbour? Set its [start, end] by hand in the output`);
});
writeFileSync(out, JSON.stringify(pairs));
console.log(name, pairs.length, 'lines', pairs.map((p) => p.map((x) => x.toFixed(2)).join('-')).join(' '));
