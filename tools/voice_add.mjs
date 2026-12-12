#!/usr/bin/env node
// Add or redo a speaker's recorded lines (the `voices` skill). The table is tools/voices.mjs:
// SCRIPTS (style + lines), EVENTS, EL_VOICES (ElevenLabs voice), STRANGERS, PASSERS. Edit it there, then:
//   node tools/voice_add.mjs prompt <id> [--from N] [--to M] [--take K] [--tag "..."] [--no-pause]
//       the creative_generate_speech arguments (voice_id, model, prompt with direction tags and
//       [long pause]s), its character count, the take file names expected and the next commands.
//   node tools/voice_add.mjs fetch <id> <https url> --dir D [--take K]
//       download a take with curl (Node's fetch ignores the proxy) to D/<take>[.K].mp3
//   node tools/voice_add.mjs build <id> --dir D [--cut gaps|words] [--from N] [--take K] [--words W] [--dry-run]
//       cut the take (gaps: tools/voices_cut_gaps.mjs, on the pauses; words: tools/voices_align_el.mjs
//       with a real transcription W, needed for a continuation take --from N), build the sprite and merge
//       it into public/assets/voices/voices.json (tools/voices.mjs D <id>), copy the align / words files
//       to tools/data/voice_takes/, then check: every other speaker's entry unchanged, the speaker's old
//       lines not moved, sizes, and node tools/testsum.mjs chatter.
//       --dry-run prints all of that plan and the checks without running anything or spending credit.
//   node tools/voice_add.mjs append <id> --dir D --from N --take K [--cut gaps|words] [--words W] [--dry-run]
//       a continuation take WITHOUT rebuilding the sprite, for a speaker whose earlier takes are gone or whose
//       sprite was patched by hand (gent): cut the take the same way (gaps by default here, the transcription
//       W printed beside each cut), level each line as tools/voices.mjs does, encode them and join them to the
//       END of public/assets/voices/<id>.mp3 without re-encoding it (ffmpeg concat, -c copy), find each line
//       in the decoded result and add its { t, d, text } to voices.json under its event. Checks: the old part
//       of the sprite decodes to the same samples, every new line is found where it was put, nobody else's
//       entry changed, no old line moved. An existing D/<take>.align.json is used as it is (a cut made by hand).
//   node tools/voice_add.mjs redo <id> --dir D --take K --lines 0-21,34 --words W [--dry-run]
//       RE-RECORD lines that already have an entry, in place: the take (made with `prompt --lines 0-21,34`, the
//       same --take K) speaks exactly those script lines in that order. Cut on a real transcription W, levelled
//       and joined to the END of the sprite as `append` does (the old part is byte for byte the same), then
//       each line's existing voices.json entry gets the new { t, d, text } (same event, same position); the old
//       audio stays in the sprite unused. Checks as `append`, and that no other entry moved.
//   prompt also takes --lines <list> (script line indices, "0-21,34": a redo take) and --tags <json>: { "<line index in the take>": "tag" }, a direction tag per line (the
//       others get --tag or the style); kept as tools/data/voice_takes/<take>.tags.json.
import { readFileSync, writeFileSync, existsSync, mkdirSync, copyFileSync, statSync, readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SCRIPTS, EVENTS, EL_VOICES, PASSERS, STRANGERS, SR, GAP, PRE, POST, tighten, level, decode, spriteLevels } from './voices.mjs';
import { parseVoice, defaultTag, buildPrompt, takeName, changedOthers, lineDiff, eventCounts } from './voicelib.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const INDEX = join(root, 'public/assets/voices/voices.json');
const SAVED = join(root, 'tools/data/voice_takes');

/** The take-file prefix of a speaker (voices.mjs TAKES: the Trooper's takes are named mannequin.* and so on). */
function takePrefix(id) {
  const m = /const TAKES = (\{[^}]*\})/.exec(readFileSync(join(root, 'tools/voices.mjs'), 'utf8'));
  const map = m ? Function(`return ${m[1]}`)() : {};
  return map[id] ?? id;
}

/** Which take a line range is: 1 for a whole script; a continuation (--from N) must say --take K. */
function takeNumber(id, from, take) {
  if (take) return +take;
  if (!from) return 1;
  const have = readdirSync(SAVED).filter((f) => f.startsWith(takePrefix(id) + '.') && f.endsWith('.align.json'));
  throw new Error(`--from ${from} is a continuation take: say which with --take K (one more than the highest take of ${takePrefix(id)}; ` +
    `the friends' 22-27 are .2, Rootbeer's catch phrase .3; saved here: ${have.join(', ') || 'none'})`);
}

function opts(argv) {
  const o = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) o._.push(a);
    else if (['--dry-run', '--no-pause', '--help'].includes(a)) o[a.slice(2)] = true;
    else o[a.slice(2)] = argv[++i];
  }
  return o;
}

function speaker(id) {
  const s = SCRIPTS[id];
  if (!s) throw new Error(`${id}: not in SCRIPTS (tools/voices.mjs). Add it there first: style, lines, EL_VOICES entry.`);
  return s;
}

/** "0-21,34" -> [0, 1, ..., 21, 34] */
function parseLines(spec) {
  return spec.split(',').flatMap((p) => {
    const [a, b = a] = p.split('-').map(Number);
    return Array.from({ length: b - a + 1 }, (_, k) => a + k);
  });
}

function prompt(o) {
  const id = o._[1];
  const s = speaker(id);
  const from = +(o.from || 0);
  const to = o.to ? +o.to : s.lines.length;
  const lines = o.lines ? parseLines(o.lines).map((j) => s.lines[j]) : s.lines.slice(from, to);
  const voice = parseVoice(EL_VOICES[id]);
  const tag = o.tag ?? defaultTag(s.style);
  const tags = o.tags ? JSON.parse(readFileSync(o.tags, 'utf8')) : {};
  const text = buildPrompt(lines, { tag, tags, pause: o['no-pause'] ? '' : '[long pause]' });
  const k = takeNumber(id, from, o.take);
  const prefix = takePrefix(id);
  console.log(`speaker ${id}: lines ${from}..${to - 1} of ${s.lines.length}${PASSERS[id] ? ` (passer-by: ${PASSERS[id]})` : STRANGERS[id] ? ` (stranger: ${STRANGERS[id]})` : ''}`);
  if (!voice.id) console.log(`WARNING no ElevenLabs voice for ${id} in EL_VOICES: pick one with creative_list_voices, add "Name (id)" there`);
  console.log(`creative_generate_speech: model_id "eleven_v4", voice_id "${voice.id}" (${voice.name}), generations_count 1, prompt (${text.length} characters):`);
  console.log('-----\n' + text + '\n-----');
  console.log(`take file: <dir>/${takeName(prefix, k)}.mp3${k > 1 ? ` (a continuation: the earlier take(s) ${prefix}.mp3 ... and their .align.json must be in <dir> too)` : ''}`);
  console.log(`next: poll creative_get_flow_run_status; fetch: node tools/voice_add.mjs fetch ${id} <audio url> --dir <dir>${k > 1 ? ` --take ${k}` : ''}`);
  console.log(`then: node tools/voice_add.mjs build ${id} --dir <dir>${from ? ` --cut words --from ${from} --words <dir>/${takeName(prefix, k)}.words.json` : ''} [--dry-run]`);
}

function fetchTake(o) {
  const [, id, url] = o._;
  speaker(id);
  if (!/^https:\/\//.test(url || '')) throw new Error('fetch: give the take\'s https url');
  if (!o.dir) throw new Error('fetch: --dir <takes dir> (the scratchpad, not the repo)');
  mkdirSync(o.dir, { recursive: true });
  const file = join(o.dir, takeName(takePrefix(id), +(o.take || 1)) + '.mp3');
  const r = spawnSync('curl', ['-sSfL', '-o', file, url], { stdio: 'inherit' });
  if (r.status) throw new Error('curl failed');
  console.log(`${file}: ${statSync(file).size} bytes`);
}

function run(cmd, args, dry, cwd = root) {
  console.log(`$ ${cmd} ${args.map((a) => (/\s/.test(a) ? JSON.stringify(a) : a)).join(' ')}`);
  if (dry) return '';
  const r = spawnSync(cmd, args, { cwd, encoding: 'utf8' });
  process.stdout.write(r.stdout || '');
  process.stderr.write(r.stderr || '');
  if (r.status) throw new Error(`failed: ${cmd} ${args[0]}`);
  return r.stdout;
}

function build(o) {
  const id = o._[1];
  const s = speaker(id);
  const dir = o.dir;
  if (!dir) throw new Error('build: --dir <takes dir>');
  const dry = !!o['dry-run'];
  const from = +(o.from || 0);
  const cut = o.cut || (from ? 'words' : 'gaps');
  const prefix = takePrefix(id);
  const k = takeNumber(id, from, o.take);
  const take = join(dir, takeName(prefix, k));
  if (cut === 'gaps' && from) throw new Error('--cut gaps cuts the whole script; a continuation take (--from) needs --cut words and a transcription');
  const words = o.words || (existsSync(take + '.words.json') ? take + '.words.json' : null);
  const need = [take + '.mp3'];
  if (cut === 'words') need.push(words || `${take}.words.json`);
  for (let j = 1; j < k; j++) need.push(join(dir, takeName(prefix, j)) + '.mp3', join(dir, takeName(prefix, j)) + '.align.json');
  const missing = need.filter((f) => !existsSync(f));
  console.log(`build ${id}: ${s.lines.length} lines, cut on ${cut}, take ${take}.mp3`);
  if (missing.length) console.log(`${dry ? 'would need' : 'MISSING'}: ${missing.join(', ')}`);
  if (missing.length && !dry) throw new Error('files missing');

  const before = existsSync(INDEX) ? JSON.parse(readFileSync(INDEX, 'utf8')) : {};
  const sizeBefore = existsSync(join(root, 'public/assets/voices', id + '.mp3')) ? statSync(join(root, 'public/assets/voices', id + '.mp3')).size : 0;
  if (cut === 'gaps') run(process.execPath, ['tools/voices_cut_gaps.mjs', id, take + '.mp3', take + '.align.json', ...(words ? [words] : [])], dry);
  else run(process.execPath, ['tools/voices_align_el.mjs', id, words || `${take}.words.json`, take + '.align.json', String(from), take + '.mp3'], dry);
  run(process.execPath, ['tools/voices.mjs', dir, id], dry);
  for (const f of [take + '.align.json', cut === 'words' ? words || `${take}.words.json` : words].filter(Boolean)) {
    const to = join(SAVED, f.split('/').pop());
    console.log(`copy ${f} -> ${to}`);
    if (!dry) copyFileSync(f, to);
  }
  console.log('checks: every other speaker\'s voices.json entry unchanged; old lines of this one not moved; sizes; tests');
  if (dry) {
    console.log(`$ ${process.execPath} tools/testsum.mjs chatter`);
    console.log('dry run: nothing written, no credit spent');
    return;
  }
  const after = JSON.parse(readFileSync(INDEX, 'utf8'));
  const others = changedOthers(before, after, [id]);
  console.log(others.length ? `WARNING other entries changed: ${others.join(', ')} (restore with git checkout public/assets/voices/voices.json)` : 'other speakers: unchanged');
  const d = lineDiff(before[id], after[id]);
  console.log(`${id}: ${d.added} new lines, ${d.moved.length} moved, ${d.gone.length} gone; events ${JSON.stringify(eventCounts(after[id]))}`);
  for (const m of d.moved.slice(0, 10)) console.log('  moved ' + m);
  const sizeAfter = statSync(join(root, 'public/assets/voices', id + '.mp3')).size;
  console.log(`size ${id}.mp3: ${sizeBefore} -> ${sizeAfter} bytes`);
  run(process.execPath, ['tools/testsum.mjs', 'chatter'], false);
  console.log('wiring to check by hand: the voices skill, "Wiring"');
}

/** Where `seg` starts in `pcm` near sample `at` (the best match within `reach` samples), and how good the match is (0..1). */
function locate(pcm, seg, at, reach) {
  const n = Math.min(seg.length, 6000);
  const off = Math.floor((seg.length - n) / 2); // (the middle of the line: its ends are faded)
  let se = 0;
  for (let k = 0; k < n; k++) se += seg[off + k] * seg[off + k];
  let best = { pos: at, score: -1 };
  for (let lag = -reach; lag <= reach; lag++) {
    const p = at + lag + off;
    if (p < 0 || p + n > pcm.length) continue;
    let dot = 0;
    let pe = 0;
    for (let k = 0; k < n; k++) {
      dot += pcm[p + k] * seg[off + k];
      pe += pcm[p + k] * pcm[p + k];
    }
    const score = dot / (Math.sqrt(se * pe) || 1);
    if (score > best.score) best = { pos: at + lag, score };
  }
  return best;
}

function append(o) {
  const id = o._[1];
  const s = speaker(id);
  const dir = o.dir;
  const dry = !!o['dry-run'];
  if (!dir || !o.from || !o.take) throw new Error('append: --dir <takes dir> --from N --take K');
  const from = +o.from;
  const prefix = takePrefix(id);
  const take = join(dir, takeName(prefix, +o.take));
  const lines = s.lines.slice(from);
  const events = (s.events ?? EVENTS).slice(from);
  const sprite = join(root, 'public/assets/voices', id + '.mp3');
  const before = JSON.parse(readFileSync(INDEX, 'utf8'));
  const have = Object.values(before[id].lines).flat().length;
  if (have !== from) throw new Error(`${id} has ${have} lines in voices.json, not ${from}: already appended? (git checkout the sprite and voices.json to redo)`);
  const cut = o.cut || 'gaps';
  const words = o.words || (existsSync(take + '.words.json') ? take + '.words.json' : null);
  console.log(`append ${id}: lines ${from}..${s.lines.length - 1} from ${take}.mp3 to the end of ${sprite}`);
  if (existsSync(take + '.align.json')) console.log(`using the cut already in ${take}.align.json`);
  else if (cut === 'gaps') run(process.execPath, ['tools/voices_cut_gaps.mjs', id, take + '.mp3', take + '.align.json', words || '', String(from)], false);
  else run(process.execPath, ['tools/voices_align_el.mjs', id, words, take + '.align.json', String(from), take + '.mp3'], false);
  const got = JSON.parse(readFileSync(take + '.align.json', 'utf8')).map(([start, end]) => ({ start, end }));
  if (got.length !== lines.length) throw new Error(`the cut has ${got.length} lines, the script ${lines.length} from line ${from}`);
  const pcm = decode(take + '.mp3');
  // the same cut and level as tools/voices.mjs build()
  const segs = got.map((l, i) => {
    const lo = Math.max(l.start - PRE, i ? (got[i - 1].end + l.start) / 2 : 0);
    const hi = Math.min(l.end + POST, i < got.length - 1 ? (l.end + got[i + 1].start) / 2 : pcm.length / SR);
    return level(tighten(pcm.slice(Math.floor(lo * SR), Math.ceil(hi * SR)), s.keep?.[from + i]));
  });
  const gap = Math.floor(GAP * SR);
  const all = new Float32Array(segs.reduce((n, x) => n + gap + x.length, gap));
  const offs = [];
  let at = gap;
  for (const seg of segs) {
    offs.push(at);
    all.set(seg, at);
    at += seg.length + gap;
  }
  const add = join(dir, `${id}.append.mp3`);
  const out = join(dir, `${id}.joined.mp3`);
  const list = join(dir, `${id}.concat.txt`);
  spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'f32le', '-ar', String(SR), '-ac', '1', '-i', '-', '-c:a', 'libmp3lame', '-b:a', '56k', add], { input: Buffer.from(all.buffer) });
  writeFileSync(list, `file '${sprite}'\nfile '${add}'\n`);
  const r = spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', out], { encoding: 'utf8' });
  if (r.status) throw new Error('ffmpeg concat failed: ' + r.stderr);
  const was = decode(sprite);
  const now = decode(out);
  let differ = 0;
  for (let k = 0; k < was.length; k++) if (was[k] !== now[k]) differ++;
  console.log(`old part of the sprite: ${was.length} samples, ${differ} differ after the join`);
  const entries = [];
  let bad = differ > 0;
  const shifts = new Set();
  segs.forEach((seg, i) => {
    const hit = locate(now, seg, was.length + offs[i], 4000);
    const e = { t: +(hit.pos / SR).toFixed(3), d: +(seg.length / SR).toFixed(3), text: lines[i] };
    // (56 kbps mp3: a match of 0.85 to 1; what proves the place is the same shift for every line, the join's padding)
    shifts.add(hit.pos - was.length - offs[i]);
    if (hit.score < 0.7 || shifts.size > 1 || hit.pos < was.length - gap) bad = true;
    console.log(`  ${String(from + i).padStart(2)} ${events[i]} t ${e.t} d ${e.d} match ${hit.score.toFixed(3)} shift ${hit.pos - was.length - offs[i]}  ${e.text}`);
    entries.push([events[i], e]);
  });
  if (bad) throw new Error('the join does not check out: nothing written');
  if (dry) return console.log(`dry run: ${out} not copied, voices.json not written`);
  const after = JSON.parse(JSON.stringify(before));
  for (const [ev, e] of entries) (after[id].lines[ev] ||= []).push(e);
  const sizeBefore = statSync(sprite).size;
  copyFileSync(out, sprite);
  after[id] = { file: after[id].file, level: spriteLevels(sprite), lines: after[id].lines }; // (its loudness moved with it: src/voiceslice.js levelAt)
  writeFileSync(INDEX, JSON.stringify(after, null, 1) + '\n');
  for (const f of [take + '.align.json', words, o.tags].filter(Boolean)) {
    const to = join(SAVED, f === o.tags ? takeName(prefix, +o.take) + '.tags.json' : f.split('/').pop());
    console.log(`copy ${f} -> ${to}`);
    copyFileSync(f, to);
  }
  const others = changedOthers(before, after, [id]);
  console.log(others.length ? `WARNING other entries changed: ${others.join(', ')}` : 'other speakers: unchanged');
  const d = lineDiff(before[id], after[id]);
  console.log(`${id}: ${d.added} new lines, ${d.moved.length} moved, ${d.gone.length} gone; events ${JSON.stringify(eventCounts(after[id]))}`);
  console.log(`size ${id}.mp3: ${sizeBefore} -> ${statSync(sprite).size} bytes`);
}

/** Re-record existing lines in place (see the header): like append, but each entry is replaced, not added. */
function redo(o) {
  const id = o._[1];
  const s = speaker(id);
  const dir = o.dir;
  const dry = !!o['dry-run'];
  if (!dir || !o.take || !o.lines) throw new Error('redo: --dir <takes dir> --take K --lines 0-21,34');
  const idx = parseLines(o.lines);
  const prefix = takePrefix(id);
  const take = join(dir, takeName(prefix, +o.take));
  const events = s.events ?? EVENTS;
  const texts = idx.map((j) => s.lines[j]);
  const sprite = join(root, 'public/assets/voices', id + '.mp3');
  const before = JSON.parse(readFileSync(INDEX, 'utf8'));
  // script line j -> its place in voices.json: the event's list, at the number of earlier lines of that event
  const slot = (j) => ({ ev: events[j], k: events.slice(0, j).filter((e) => e === events[j]).length });
  const words = o.words || (existsSync(take + '.words.json') ? take + '.words.json' : null);
  const cut = o.cut || 'gaps'; // gaps: on the [long pause]s (hoots do not transcribe); the words are a cross-check
  if (cut === 'words' && !words) throw new Error(`redo --cut words needs a real transcription: ${take}.words.json`);
  const reworded = new Set(o.reworded ? parseLines(o.reworded) : []);
  console.log(`redo ${id}: ${idx.length} lines from ${take}.mp3 to the end of ${sprite}`);
  process.env.VOICE_TAKE_LINES = JSON.stringify(texts);
  if (existsSync(take + '.align.json')) console.log(`using the cut already in ${take}.align.json`);
  else if (cut === 'gaps') run(process.execPath, ['tools/voices_cut_gaps.mjs', id, take + '.mp3', take + '.align.json', words || '', '0'], false);
  else run(process.execPath, ['tools/voices_align_el.mjs', id, words, take + '.align.json', '0', take + '.mp3'], false);
  const got = JSON.parse(readFileSync(take + '.align.json', 'utf8')).map(([start, end]) => ({ start, end }));
  if (got.length !== texts.length) throw new Error(`the cut has ${got.length} lines, the redo ${texts.length}`);
  // every slot must hold the line it replaces, unless that line was reworded on purpose (--reworded)
  idx.forEach((j) => {
    const { ev, k } = slot(j);
    const old = before[id].lines[ev]?.[k];
    if (!old) throw new Error(`${id}: no voices.json entry ${ev}[${k}] for script line ${j}`);
    if (old.text !== s.lines[j] && !reworded.has(j)) throw new Error(`${id} line ${j}: voices.json has "${old.text}", the script "${s.lines[j]}": wrong slot, or pass --reworded ${j}`);
  });
  const pcm = decode(take + '.mp3');
  const segs = got.map((l, i) => {
    const lo = Math.max(l.start - PRE, i ? (got[i - 1].end + l.start) / 2 : 0);
    const hi = Math.min(l.end + POST, i < got.length - 1 ? (l.end + got[i + 1].start) / 2 : pcm.length / SR);
    return level(tighten(pcm.slice(Math.floor(lo * SR), Math.ceil(hi * SR)), s.keep?.[idx[i]]));
  });
  const gap = Math.floor(GAP * SR);
  const all = new Float32Array(segs.reduce((n, x) => n + gap + x.length, gap));
  const offs = [];
  let at = gap;
  for (const seg of segs) {
    offs.push(at);
    all.set(seg, at);
    at += seg.length + gap;
  }
  const add = join(dir, `${id}.redo.mp3`);
  const out = join(dir, `${id}.joined.mp3`);
  const list = join(dir, `${id}.concat.txt`);
  spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'f32le', '-ar', String(SR), '-ac', '1', '-i', '-', '-c:a', 'libmp3lame', '-b:a', '56k', add], { input: Buffer.from(all.buffer) });
  writeFileSync(list, `file '${sprite}'\nfile '${add}'\n`);
  const r = spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', out], { encoding: 'utf8' });
  if (r.status) throw new Error('ffmpeg concat failed: ' + r.stderr);
  const was = decode(sprite);
  const now = decode(out);
  let differ = 0;
  for (let k = 0; k < was.length; k++) if (was[k] !== now[k]) differ++;
  console.log(`old part of the sprite: ${was.length} samples, ${differ} differ after the join`);
  let bad = differ > 0;
  const shifts = new Set();
  const after = JSON.parse(JSON.stringify(before));
  segs.forEach((seg, i) => {
    const hit = locate(now, seg, was.length + offs[i], 4000);
    const e = { t: +(hit.pos / SR).toFixed(3), d: +(seg.length / SR).toFixed(3), text: texts[i] };
    shifts.add(hit.pos - was.length - offs[i]);
    if (hit.score < 0.7 || shifts.size > 1 || hit.pos < was.length - gap) bad = true;
    const { ev, k } = slot(idx[i]);
    const old = after[id].lines[ev]?.[k];
    if (!old) throw new Error(`${id}: no voices.json entry ${ev}[${k}] for script line ${idx[i]}`);
    console.log(`  ${String(idx[i]).padStart(3)} ${ev}[${k}] was t ${old.t} d ${old.d} "${old.text}" -> t ${e.t} d ${e.d} match ${hit.score.toFixed(3)}  ${e.text}`);
    after[id].lines[ev][k] = e;
  });
  if (bad) throw new Error('the join does not check out: nothing written');
  if (dry) return console.log(`dry run: ${out} not copied, voices.json not written`);
  const sizeBefore = statSync(sprite).size;
  copyFileSync(out, sprite);
  after[id] = { file: after[id].file, level: spriteLevels(sprite), lines: after[id].lines };
  writeFileSync(INDEX, JSON.stringify(after, null, 1) + '\n');
  for (const f of [take + '.align.json', words, o.tags].filter(Boolean)) {
    const to = join(SAVED, f === o.tags ? takeName(prefix, +o.take) + '.tags.json' : f.split('/').pop());
    console.log(`copy ${f} -> ${to}`);
    copyFileSync(f, to);
  }
  const others = changedOthers(before, after, [id]);
  console.log(others.length ? `WARNING other entries changed: ${others.join(', ')}` : 'other speakers: unchanged');
  const redone = new Set(idx.map((j) => { const { ev, k } = slot(j); return `${ev}#${k}`; }));
  const d = lineDiff(before[id], after[id]);
  const strays = d.moved.filter((m) => !redone.has(m.split(':')[0]));
  console.log(`${id}: ${d.added} new lines, ${d.moved.length} changed (${redone.size} redone), ${strays.length} others moved, ${d.gone.length} gone`);
  console.log(`size ${id}.mp3: ${sizeBefore} -> ${statSync(sprite).size} bytes`);
}

const o = opts(process.argv.slice(2));
const cmd = o._[0];
try {
  if (!cmd || o.help) {
    const src = readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(1);
    console.log(src.slice(0, src.findIndex((l) => !l.startsWith('//'))).map((l) => l.replace(/^\/\/ ?/, '')).join('\n'));
  } else if (cmd === 'prompt') prompt(o);
  else if (cmd === 'fetch') fetchTake(o);
  else if (cmd === 'build') build(o);
  else if (cmd === 'append') append(o);
  else if (cmd === 'redo') redo(o);
  else throw new Error(`unknown command ${cmd} (prompt | fetch | build | append | redo)`);
} catch (e) {
  console.error('voice_add: ' + e.message);
  process.exit(1);
}
