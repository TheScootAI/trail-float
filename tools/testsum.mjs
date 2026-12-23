#!/usr/bin/env node
// Token-light test run: tests/*.test.mjs in `node --test` children, side by side, then one line per
// failing file with its failing test names and first error line, the slowest files, and a total. Three levels:
//   node tools/testsum.mjs <pattern ...>     for each change: the files whose name has a pattern (`buddy steep`)
//   node tools/testsum.mjs --quick [pattern ...]   before going live: every file but its slow tests
//                                            (QUICK_S below; tests/times.json); a pattern's files whole
//   node tools/testsum.mjs                   everything: big changes only
//   ... --record   write how long each test took into tests/times.json
//   ... --whole    never split a file (a test that fails only when split leans on one before it)
// Exit code 0 when all pass, 1 otherwise. The full output of a failing file is saved under
// $TMPDIR (path printed) so nothing has to be re-run to read it.
//
// tests/times.json only orders and splits the work; what it does not know is always run. A long file is
// split by test name: each part runs the tests named to it, and the first part everything named to no other,
// so a new or renamed test runs without being listed. In --quick a test nobody has timed runs too, and if it
// is slow the run fails and says so: nothing slow joins the quick set unnoticed. docs/measurements.md.
import { spawn } from 'node:child_process';
import { readdirSync, readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir, availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';

export const QUICK_WHOLE_S = 15; // s: --quick runs a file of up to this whole
export const QUICK_S = 5; // s: of a longer one it leaves out the tests recorded at this or more
export const QUICK_FILE_S = 40; // s: ... and the longest left, while what is left comes to more than this
const QUICK_MAX = [15, 60]; // s: a test, or a file, that takes longer than this in a --quick run fails it (times how busy the machine is)
const QUICK_STOP = 180; // s: a file still running then in --quick is stopped
const KEEP_S = 2; // s: tests shorter than this are not listed in tests/times.json
const PART_S = 20; // s: a file is not split into parts shorter than this
const TIMES = 'tests/times.json';

/** Parse `node --test` TAP output: { pass, fail, failures: [{ name, error }] }. Pure; tested. */
export function parseTap(text) {
  const lines = text.split('\n');
  let pass = 0;
  let fail = 0;
  const failures = [];
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^# (pass|fail) (\d+)$/);
    if (m) m[1] === 'pass' ? (pass = +m[2]) : (fail = +m[2]);
    const f = lines[i].match(/^(\s*)not ok \d+ - (.*)$/);
    if (!f) continue;
    const next = lines.slice(i + 1, i + 60);
    let error = '';
    for (let k = 0; k < next.length && !error; k++) {
      if (/^\s*(not )?ok \d+ /.test(next[k])) break;
      const e = next[k].match(/^\s*error:\s*(.*)$/);
      if (!e) continue;
      // YAML block scalar (`error: |-`): the message is on the next line
      error = (/^[|>][-+]?$/.test(e[1].trim()) ? next[k + 1] || '' : e[1]).trim().replace(/^'(.*)'$/, '$1');
    }
    failures.push({ name: f[2].trim(), error });
  }
  // a subtest's failure also fails its parent: report the innermost only
  const out = failures.filter((x) => !/^\d+ subtests? failed$/.test(x.error));
  // `# fail` counts a parent of a failed subtest too: count the real failures
  return { pass, fail: out.length || fail, failures: out };
}

/** How long each top-level test took: [{ name, s }], from the same output. Pure; tested. */
export function parseTimes(text) {
  const out = [];
  let name = null;
  for (const l of text.split('\n')) {
    const t = l.match(/^(?:not )?ok \d+ - (.*)$/);
    if (t) name = t[1].replace(/ # (SKIP|TODO)\b.*$/, '').replace(/\\([\\#])/g, '$1');
    const d = name !== null && l.match(/^ {2}duration_ms: ([\d.]+)/);
    if (!d) continue;
    out.push({ name, s: +d[1] / 1000 });
    name = null;
  }
  return out;
}

const sum = (list) => list.reduce((a, b) => a + b, 0);
const esc = (name) => `^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`;

/** The tests of a file (`rec`: its entry in tests/times.json) that --quick leaves out: the slow ones, and the longest of a file that is still long without them. Pure; tested. */
export function quickSkips(rec) {
  if (!rec || rec.s <= QUICK_WHOLE_S) return [];
  const list = Object.entries(rec.tests).sort((a, b) => b[1] - a[1]);
  let left = rec.s;
  const out = [];
  for (const [name, s] of list) {
    if (s < QUICK_S && left <= QUICK_FILE_S) break;
    out.push(name);
    left -= s;
  }
  return out;
}

/**
 * The runs to make, longest first (what is not timed yet before all): [{ file, part, s (expected; null: not known), only, skip }].
 * `only`: the test names it runs; `skip`: the names it does not (it runs everything else, listed or not). Every test of a
 * file is in exactly one part, but those --quick leaves out (`left`). `quick(file)`: is this file cut to its quick tests? Pure; tested.
 */
export function planJobs(files, times, { cores = 4, quick = () => false, whole = false } = {}) {
  const recs = files.map((file) => {
    const rec = times[file];
    const left = quick(file) ? quickSkips(rec) : [];
    const tests = Object.entries(rec?.tests || {}).filter(([n]) => !left.includes(n));
    // (cut to its quick tests: as a --quick run took, once recorded, since the first test left does the setting up of those left out)
    return { file, left, tests, s: !rec ? null : left.length ? rec.quick ?? Math.max(0.5, rec.s - sum(left.map((n) => rec.tests[n]))) : rec.s };
  });
  const cap = Math.max(PART_S, sum(recs.map((r) => r.s || 0)) / cores / 3);
  const jobs = [];
  for (const { file, left, tests, s } of recs) {
    const n = whole || s === null ? 1 : Math.min(Math.ceil(s / cap), tests.length + 1);
    // the first part has whatever is not listed; the listed ones go, longest first, to the part with least so far
    const parts = Array.from({ length: n }, () => ({ s: 0, only: [] }));
    parts[0].s = s === null ? null : s - sum(tests.map((t) => t[1]));
    if (n > 1) {
      for (const [name, t] of tests.sort((a, b) => b[1] - a[1])) {
        const p = parts.reduce((a, b) => (b.s < a.s ? b : a));
        p.only.push(name);
        p.s += t;
      }
    } else parts[0].s = s;
    const elsewhere = parts.slice(1).flatMap((p) => p.only);
    const used = parts.filter((p, i) => i === 0 || p.only.length);
    used.forEach((p, i) => jobs.push({ file, part: used.length > 1 ? `${i + 1}/${used.length}` : '', s: p.s, only: i ? p.only : null, skip: i ? null : [...elsewhere, ...left], left: i ? 0 : left.length }));
  }
  return jobs.sort((a, b) => (b.s ?? Infinity) - (a.s ?? Infinity) || a.file.localeCompare(b.file));
}

/** How much slower than recorded this run went (1: as recorded, or nothing to tell by): the middle one of its known runs. Pure; tested. */
export function slowness(results) {
  const r = results.filter((x) => x.s >= 3).map((x) => x.took / x.s).sort((a, b) => a - b);
  return r.length < 3 ? 1 : Math.max(1, r[r.length >> 1]);
}

/** What is too slow for --quick in these results ([{ file, took, tests: [{ name, s }], stopped }], quick files only): lines to print. Pure; tested. */
export function tooSlow(results, busy = 1) {
  const out = [];
  for (const r of results) {
    const slow = r.tests.filter((t) => t.s > QUICK_MAX[0] * busy);
    for (const t of slow) out.push(`${r.file}: "${t.name}" took ${t.s.toFixed(0)} s`);
    if (r.stopped) out.push(`${r.file}: still running after ${QUICK_STOP} s, stopped`);
    else if (!slow.length && r.took > QUICK_MAX[1] * busy) out.push(`${r.file}: ${r.took.toFixed(0)} s in all, in tests of under ${QUICK_MAX[0]} s each`);
  }
  return out;
}

/**
 * tests/times.json's `files` with these results in it ([{ file, complete, over (s beside its tests), tests }]). A test once
 * recorded slow stays so though it was fast this time (a ride shared with another test, already ridden), until its line is
 * deleted: `fast` lists those. A --quick run only adds what is too slow for --quick (QUICK_MAX): the first test left in a file
 * does the setting up the ones left out did, and marking each in turn would leave none; and `quick`, how long it took. Pure; tested.
 */
export function mergeTimes(old, results) {
  const files = { ...old };
  const fast = [];
  for (const r of results) {
    const was = old[r.file];
    const tests = r.complete ? {} : { ...was?.tests };
    for (const { name, s } of r.tests) {
      const before = was?.tests[name] || 0;
      if (r.complete && before >= QUICK_S && s < QUICK_S) fast.push(`${r.file}: "${name}" ${s.toFixed(1)} s (recorded ${before} s)`);
      const v = (r.complete && before < QUICK_S) || (s > before && (r.complete || !was || s >= QUICK_MAX[0])) ? s : before;
      if (v >= KEEP_S) tests[name] = +v.toFixed(1);
    }
    const took = +(r.over + sum(r.tests.map((t) => t.s))).toFixed(1);
    const quick = r.complete ? was?.quick : took;
    files[r.file] = { s: r.complete || !was ? took : was.s, ...(quick === undefined ? {} : { quick }), tests };
  }
  return { files: Object.fromEntries(Object.entries(files).sort((a, b) => a[0].localeCompare(b[0]))), fast };
}

function runJob(job, cwd, stopAfter) {
  return new Promise((done) => {
    const names = job.only ? job.only.map((n) => `--test-name-pattern=${esc(n)}`) : job.skip.map((n) => `--test-skip-pattern=${esc(n)}`);
    const t0 = Date.now();
    const path = join('tests', `${job.file}.test.mjs`);
    const p = spawn(process.execPath, ['--test', '--test-reporter=tap', ...names, path], { cwd });
    let text = '';
    let stopped = false;
    const timer = stopAfter && setTimeout(() => {
      stopped = true;
      p.kill('SIGTERM');
    }, stopAfter * 1000);
    p.stdout.on('data', (d) => (text += d));
    p.stderr.on('data', (d) => (text += d));
    p.on('close', (code) => {
      clearTimeout(timer);
      done({ ...job, code, text, stopped, took: (Date.now() - t0) / 1000, tests: parseTimes(text).filter((t) => t.name !== path) });
    });
  });
}

const mins = (s) => (s < 90 ? `${Math.max(1, Math.round(s))} s` : `${(s / 60).toFixed(s < 570 ? 1 : 0)} minutes`);

async function main() {
  const argv = process.argv.slice(2);
  const args = argv.filter((a) => !a.startsWith('-'));
  const has = (f) => argv.includes(f);
  const known = ['--quick', '--record', '--whole', '--help', '-h'];
  const wrong = argv.find((a) => a.startsWith('-') && !known.includes(a));
  if (wrong || has('--help') || has('-h')) {
    if (wrong) console.log(`no option ${wrong}`);
    console.log('usage: node tools/testsum.mjs <pattern ...>          the tests of what you changed (tests/*.test.mjs by name)\n' +
      '       node tools/testsum.mjs --quick [pattern ...]  before going live: all but the slow tests; a pattern\'s files whole\n' +
      '       node tools/testsum.mjs                        everything (big changes only)\n' +
      '       --record: write the times into tests/times.json   --whole: never split a file\n' +
      'prints a short summary; exit 1 on failure');
    process.exit(wrong ? 1 : 0);
  }
  const root = join(dirname(fileURLToPath(import.meta.url)), '..');
  const table = JSON.parse(readFileSync(join(root, TIMES), 'utf8'));
  const all = readdirSync(join(root, 'tests')).filter((f) => f.endsWith('.test.mjs')).map((f) => f.slice(0, -9)).sort();
  const picked = (f) => args.some((a) => `${f}.test.mjs`.includes(a));
  const files = args.length && !has('--quick') ? all.filter(picked) : all;
  if (!files.length || (args.length && !all.some(picked))) {
    console.log('no test files match');
    process.exit(1);
  }
  const cores = Math.max(2, availableParallelism());
  const quick = (f) => has('--quick') && !picked(f);
  const jobs = planJobs(files, table.files, { cores, quick, whole: has('--whole') });
  const about = sum(jobs.map((j) => j.s || 0));
  const eta = Math.max(about / cores, ...jobs.map((j) => j.s || 0));
  if (eta > 45) console.log(`${files.length} files, about ${mins(eta)} on a quiet machine${files === all && !has('--quick') ? ' (everything; for one change: a pattern, before going live: --quick)' : ''}`);

  const t0 = Date.now();
  const queue = [...jobs];
  const results = [];
  const workers = Array.from({ length: Math.min(queue.length, cores) }, async () => {
    while (queue.length) {
      const j = queue.shift();
      results.push(await runJob(j, root, quick(j.file) ? QUICK_STOP : 0));
    }
  });
  await Promise.all(workers);

  results.sort((a, b) => a.file.localeCompare(b.file) || a.part.localeCompare(b.part));
  let pass = 0;
  let fail = 0;
  let logDir = null;
  for (const r of results) {
    const s = parseTap(r.text);
    // (a part whose names are all gone, renamed: node counts the file as one passing test. They ran in the file's first part)
    pass += r.tests.length || s.fail ? s.pass : 0;
    fail += s.fail;
    if ((r.code === 0 && !s.fail) || (r.stopped && !s.fail)) continue; // (stopped: told below)
    logDir ||= mkdtempSync(join(tmpdir(), 'testsum-'));
    const log = join(logDir, `${r.file}_test${r.part.replace('/', 'of')}.log`);
    writeFileSync(log, r.text);
    if (!s.fail) fail++; // crashed before reporting (syntax error, import failure)
    console.log(`FAIL tests/${r.file}.test.mjs${r.part && ` part ${r.part}`}  (${s.fail || 'crashed'}; full output ${log})`);
    for (const f of s.failures.slice(0, 8)) console.log(`  not ok - ${f.name}${f.error ? '\n      ' + f.error.slice(0, 200) : ''}`);
    if (!s.failures.length) console.log('  ' + (r.text.split('\n').find((l) => /Error/.test(l)) || r.text.trim().split('\n').pop() || '').slice(0, 200));
  }

  // the files that took longest (core seconds: a split file's parts together), and what is not timed yet
  const byFile = new Map();
  for (const r of results) byFile.set(r.file, (byFile.get(r.file) || 0) + r.took);
  const slowest = [...byFile].filter(([, s]) => s >= 10).sort((a, b) => b[1] - a[1]);
  if (slowest.length) console.log(`slowest files: ${slowest.slice(0, 10).map(([f, s]) => `${f} ${s.toFixed(0)} s`).join(', ')}${slowest.length > 10 ? `, and ${slowest.length - 10} more over 10 s` : ''}`);
  const fresh = files.filter((f) => !table.files[f]);
  if (fresh.length) console.log(`not in ${TIMES} yet (run all the same): ${fresh.join(', ')}. --record adds ${fresh.length > 1 ? 'them' : 'it'}`);

  const busy = slowness(results);
  if (has('--record')) {
    if (busy > 1.2) console.log(`the machine ran ${busy.toFixed(1)} times slower than ${TIMES} knows it: times written divided by that`);
    const seen = files.filter((f) => results.every((r) => r.file !== f || (r.code === 0 && !r.stopped))).map((file) => {
      const mine = results.filter((r) => r.file === file);
      const base = mine.find((r) => r.only === null);
      return { file, complete: !quick(file), over: Math.max(0, base.took - sum(base.tests.map((t) => t.s))) / busy, tests: mine.flatMap((r) => r.tests).map((t) => ({ name: t.name, s: t.s / busy })) };
    });
    const { files: next, fast } = mergeTimes(Object.fromEntries(Object.entries(table.files).filter(([f]) => all.includes(f))), seen);
    writeFileSync(join(root, TIMES), JSON.stringify({ ...table, files: next }, null, 1) + '\n');
    const list = (what, l) => l.length && console.log([`${what} (${l.length}):`, ...l.slice(0, 6), ...(l.length > 6 ? [`... ${l.length - 6} more: git diff ${TIMES}`] : [])].join('\n  '));
    list('now left out of --quick', files.flatMap((f) => quickSkips(next[f]).filter((n) => !quickSkips(table.files[f]).includes(n)).map((n) => `${f}: "${n}" ${next[f].tests[n]} s`)));
    list(`fast this time, still left out of --quick (delete its line in ${TIMES} to have it back)`, fast);
  }
  const slow = has('--quick') ? tooSlow(results.filter((r) => quick(r.file)), busy) : [];
  if (slow.length) console.log(`TOO SLOW FOR --quick:\n  ${slow.join('\n  ')}\n  make it faster, or leave it to the full run: node tools/testsum.mjs <its file> --record, or this run again with --record, and commit ${TIMES}`);
  const left = sum(results.map((r) => r.left));
  if (left) console.log(`left out: ${left} slow tests (a file's own: node tools/testsum.mjs <its name>)`);
  const state = fail ? 'FAILED' : slow.length ? 'TOO SLOW' : 'ok';
  console.log(`${state}: ${pass} passed, ${fail} failed, ${files.length} files, ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  process.exit(fail || slow.length ? 1 : 0);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main();
