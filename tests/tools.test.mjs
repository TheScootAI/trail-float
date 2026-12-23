// The development scripts' pure parts: tools/testsum.mjs, shotset.cjs, ship.mjs, merge_branch.mjs,
// voicelib.mjs (voice_add.mjs), make-artifact.mjs (the page transform). Nothing here runs git, ffmpeg, a browser or a build.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mergeTimes, parseTap, parseTimes, planJobs, quickSkips, slowness, tooSlow, QUICK_FILE_S } from '../tools/testsum.mjs';
import { filesMap, warnings, MAX_BYTES } from '../tools/ship.mjs';
import { conflictHunks, blocking } from '../tools/merge_branch.mjs';
import { parseVoice, defaultTag, buildPrompt, takeName, changedOthers, lineDiff, eventCounts } from '../tools/voicelib.mjs';
import { SCRIPTS, EL_VOICES } from '../tools/voices.mjs';
import { artifactHtml } from '../tools/make-artifact.mjs';
import { existsSync, readFileSync } from 'node:fs';

const { viewUrl, viewScript } = createRequire(import.meta.url)('../tools/shotset.cjs');

test('testsum: TAP failures, innermost only, with the first error line', () => {
  const tap = [
    'TAP version 13',
    '# Subtest: outer',
    '    not ok 1 - inner fails',
    '      ---',
    '      error: |-',
    '        Expected values to be strictly equal:',
    '      ...',
    'not ok 2 - outer',
    '  ---',
    "  error: '1 subtest failed'",
    '  ...',
    'not ok 3 - plain fail',
    '  ---',
    "  error: 'boom here'",
    '  ...',
    'ok 4 - good',
    '# pass 1',
    '# fail 3',
  ].join('\n');
  const r = parseTap(tap);
  assert.equal(r.pass, 1);
  assert.equal(r.fail, 2);
  assert.deepEqual(r.failures, [
    { name: 'inner fails', error: 'Expected values to be strictly equal:' },
    { name: 'plain fail', error: 'boom here' },
  ]);
  assert.deepEqual(parseTap('ok 1 - a\n# pass 1\n# fail 0\n'), { pass: 1, fail: 0, failures: [] });
});

test('testsum: how long each test took, its name as it is written', () => {
  const tap = ['# Subtest: a \\#1 (x)', 'ok 1 - a \\#1 (x)', '  ---', '  duration_ms: 1500.5', "  type: 'test'", '  ...', 'ok 2 - b # SKIP not here', '  ---', '  duration_ms: 2', '  ...', 'not ok 3 - c', '  ---', '  duration_ms: 3000', '  ...', '# duration_ms 9999'].join('\n');
  assert.deepEqual(parseTimes(tap), [{ name: 'a #1 (x)', s: 1.5005 }, { name: 'b', s: 0.002 }, { name: 'c', s: 3 }]);
});

test('testsum: every test of a file runs in exactly one part, listed or not; --quick leaves out only the slow ones listed', () => {
  const times = {
    big: { s: 200, tests: { 'a (1) [x]?': 90, b: 60, c: 30, d: 6, e: 3 } },
    small: { s: 4, tests: {} },
    many: { s: 70, tests: { x1: 4.5, x2: 4, x3: 4 } },
  };
  // (what node does with the names: an `only` part runs those, the first part everything its `skip` does not name)
  const runs = (jobs, file, name) => jobs.filter((j) => j.file === file && (j.only ? j.only.includes(name) : !j.skip.includes(name))).length;
  for (const cores of [2, 4, 16]) {
    const jobs = planJobs(['big', 'small', 'many', 'new'], times, { cores });
    for (const [file, name] of [...['a (1) [x]?', 'b', 'c', 'd', 'e', 'a test nobody listed'].map((n) => ['big', n]), ['small', 'z'], ['many', 'x1'], ['many', 'x9'], ['new', 'n']]) {
      assert.equal(runs(jobs, file, name), 1, `${name} of ${file} on ${cores} cores`);
    }
    assert.equal(jobs[0].file, 'new', 'what is not timed goes first');
    for (let i = 2; i < jobs.length; i++) assert.ok(jobs[i].s <= jobs[i - 1].s, 'then the longest first');
  }
  assert.ok(planJobs(['big'], times, { cores: 4 }).length > 2, 'one long file is split');
  assert.equal(planJobs(['big'], times, { cores: 4, whole: true }).length, 1);
  const quick = planJobs(['big', 'small', 'many', 'new'], times, { quick: () => true });
  for (const [name, n] of [['a (1) [x]?', 0], ['b', 0], ['c', 0], ['d', 0], ['e', 1], ['a test nobody listed', 1]]) assert.equal(runs(quick, 'big', name), n, name);
  assert.equal(quick.reduce((a, j) => a + j.left, 0), 4 + 3, 'and it says how many it left out');
  assert.deepEqual(quickSkips(times.many), ['x1', 'x2', 'x3'], `a file still over ${QUICK_FILE_S} s of short tests loses its longest`);
  assert.deepEqual(quickSkips(times.small), []);
  assert.deepEqual(quickSkips({ s: 14, tests: { one: 12 } }), [], 'a short file is run whole');
  assert.deepEqual(quickSkips(undefined), [], 'a new file is run whole');
});

test('testsum: a new slow test or file cannot join --quick unnoticed, and a busy machine is not a slow test', () => {
  const r = (file, took, s, ...tests) => ({ file, took, s, tests: tests.map((t, i) => ({ name: `t${i}`, s: t })) });
  assert.deepEqual(tooSlow([r('a', 9, 8, 4, 4)]), []);
  assert.deepEqual(tooSlow([r('short', 13, 12, 12)]), [], 'a short file is run whole');
  assert.match(tooSlow([r('new', 31, null, 30, 1)])[0], /new: "t0" took 30 s/);
  assert.match(tooSlow([r('many', 80, null, ...Array(10).fill(8))])[0], /80 s in all/);
  assert.match(tooSlow([{ ...r('hung', 180, null), stopped: true }])[0], /still running/);
  const busy = slowness([r('a', 30, 10), r('b', 32, 10), r('c', 9, 3), r('new', 90, null)]);
  assert.equal(busy, 3);
  assert.deepEqual(tooSlow([r('a', 48, 16, 24, 24)], busy), []);
  assert.equal(slowness([r('a', 30, 10)]), 1, 'one file says nothing about the machine');
});

test('testsum --record: a slow test stays out of --quick until its line is deleted; a quick run only adds', () => {
  const old = { f: { s: 30, tests: { slow: 20, gone: 7, mid: 3 } } };
  const run = (complete, ...tests) => [{ file: 'f', complete, over: 1, tests: tests.map(([name, s]) => ({ name, s })) }];
  const whole = mergeTimes(old, run(true, ['slow', 0.1], ['mid', 2.5], ['new', 9], ['tiny', 0.2]));
  assert.deepEqual(whole.files.f, { s: 12.8, tests: { slow: 20, mid: 2.5, new: 9 } });
  assert.equal(whole.fast.length, 1);
  const quick = mergeTimes(old, run(false, ['mid', 6], ['new', 16], ['tiny', 0.2]));
  assert.deepEqual(quick.files.f, { s: 30, quick: 23.2, tests: { slow: 20, gone: 7, mid: 3, new: 16 } });
  assert.equal(planJobs(['f'], quick.files, { quick: () => true, whole: true })[0].s, 23.2, 'and what the quick run took is what the next one expects');
  assert.ok(quickSkips(quick.files.f).includes('new'), 'too slow in a quick run: left out of the next');
});

test('tests/times.json: only files that are there, and a quick set of a few minutes', () => {
  const { files } = JSON.parse(readFileSync(new URL('./times.json', import.meta.url), 'utf8'));
  const gone = Object.keys(files).filter((f) => !existsSync(new URL(`./${f}.test.mjs`, import.meta.url)));
  assert.deepEqual(gone, [], 'timed but gone: node tools/testsum.mjs docs --record drops them');
  const s = planJobs(Object.keys(files), files, { quick: () => true }).reduce((a, j) => a + j.s, 0);
  assert.ok(s < 4 * 240, `the quick set is ${(s / 60).toFixed(0)} core minutes, 4 minutes on 4 cores at the most: leave more to the full run, or make it faster`);
});

test('shotset: url and page script of a view', () => {
  assert.equal(viewUrl('http://h:1', { name: 'a', q: { z: 300, rider: 'bolt' } }), 'http://h:1/?z=300&rider=bolt&play&frames=3');
  assert.equal(viewUrl('http://h:1/', { name: 't', title: true, q: 'q=low' }), 'http://h:1/?q=low&frames=3');
  assert.equal(viewUrl('http://h:1/', { name: 'f', q: { auto: true }, frames: 5 }), 'http://h:1/?auto&play&frames=5');
  const s = viewScript({ name: 'w', js: 'return 1', workshop: true, orbit: [0.5, 0.1], view: { from: [1, 2, 3], to: [4, 5, 6] } });
  assert.match(s, /return 1/);
  assert.match(s, /t\.workshop\.open\(\);t\.workshop\.orbit\(0\.5, 0\.1\)/);
  assert.match(s, /t\.view\(\[1,2,3\], \[4,5,6\]\)/);
  assert.doesNotThrow(() => new Function(`return ${s}`)); // valid JavaScript
});

test('ship: files map of what changed since the last publish', () => {
  const paths = ['assets/app.js', 'assets/a.webp', 'assets/new.mp3', 'sw.js', 'sw-manifest.json'];
  const cur = { files: { 'assets/app.js': ['h2', 10], 'assets/a.webp': ['a1', 5], 'assets/new.mp3': ['n1', 3] }, sw: 's1' };
  const prev = { files: { 'assets/app.js': ['h1', 10], 'assets/a.webp': ['a1', 5], 'assets/gone.png': ['g', 1], 'index.html': ['i', 1] }, sw: 's1' };
  assert.deepEqual(filesMap(paths, cur, prev), {
    'assets/app.js': 'assets/app.js',
    'assets/new.mp3': 'assets/new.mp3',
    'assets/gone.png': null,
    'sw-manifest.json': 'sw-manifest.json',
  });
  // no baseline: everything; a live manifest (no sw hash): sw.js too
  assert.equal(Object.keys(filesMap(paths, cur, null)).length, 5);
  assert.equal(filesMap(paths, cur, { files: cur.files }).sw, undefined);
  assert.equal(filesMap(paths, cur, { files: cur.files })['sw.js'], 'sw.js');
  assert.deepEqual(Object.keys(filesMap(paths, cur, { files: cur.files, sw: 's1' })), ['sw-manifest.json']);
  assert.equal(warnings(['assets/rider/x.glb', 'assets/big.webp', 'assets/rider/y.glb.wasm'], { 'assets/big.webp': MAX_BYTES + 1 }).length, 2);
});

test('merge_branch: conflict hunks by line, what blocks a merge', () => {
  const text = 'a\n<<<<<<< HEAD\nb\n=======\nc\n>>>>>>> x\nd\n<<<<<<< HEAD\n=======\n>>>>>>> x\n';
  assert.deepEqual(conflictHunks(text), [
    { start: 2, mid: 4, end: 6 },
    { start: 8, mid: 9, end: 10 },
  ]);
  assert.deepEqual(conflictHunks('no markers\n'), []);
  assert.deepEqual(blocking(' M src/main.js\n?? scratch.txt\n?? .claude/worktrees/agent-x/\nUU README.md\n'), [' M src/main.js', 'UU README.md']);
});

test('voices: prompt text, take names, merge checks', () => {
  assert.deepEqual(parseVoice('Lana - Young & Lively (0zj1iWvloMkAXydIFsJR)'), { name: 'Lana - Young & Lively', id: '0zj1iWvloMkAXydIFsJR' });
  assert.equal(parseVoice('nothing').id, null);
  assert.equal(defaultTag('stern ranger, firm (ElevenLabs "Declan Sage", eleven_v4)'), 'stern ranger, firm');
  assert.equal(buildPrompt(['Hi!', 'Bye.'], { tag: 'calm', tags: { 1: 'shouting' } }), '[calm] Hi! [long pause]\n\n[shouting] Bye. [long pause]');
  assert.equal(buildPrompt(['Hi!'], { pause: '' }), 'Hi!');
  assert.equal(takeName('mannequin', 1), 'mannequin');
  assert.equal(takeName('mannequin', 3), 'mannequin.3');

  const before = { a: { file: 'voices/a.mp3', lines: { hup: [{ t: 0.2, d: 1, text: 'Hup!' }] } }, b: { file: 'voices/b.mp3', lines: {} } };
  const after = structuredClone(before);
  after.a.lines.whoo = [{ t: 1.4, d: 0.8, text: 'Whoo!' }];
  assert.deepEqual(changedOthers(before, after, ['a']), []);
  after.b.lines.x = [];
  assert.deepEqual(changedOthers(before, after, ['a']), ['b']);
  assert.deepEqual(lineDiff(before.a, after.a), { moved: [], added: 1, gone: [] });
  const moved = structuredClone(after.a);
  moved.lines.hup[0].t = 0.3;
  assert.equal(lineDiff(before.a, moved).moved.length, 1);
  assert.deepEqual(eventCounts(after.a), { hup: 1, whoo: 1 });
});

test('voices: every speaker in the table has an ElevenLabs voice the tools can parse', () => {
  for (const id of Object.keys(EL_VOICES)) assert.ok(parseVoice(EL_VOICES[id]).id, id);
  for (const id of Object.keys(SCRIPTS)) assert.ok(SCRIPTS[id].lines.length > 0, id);
});

test('make-artifact: the artifact page keeps every <style> of index.html (not just the first)', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const out = artifactHtml(html.replace('src="/src/main.js"', 'src="/assets/index-abc.js?v=0123456789"'));
  const want = html.match(/<head>([\s\S]*?)<\/head>/)[1].match(/<style[^>]*>/g);
  assert.ok(want.length >= 3, 'index.html has its three style blocks');
  assert.equal((out.match(/<style[^>]*>/g) || []).length, want.length);
  for (const rule of ['body.navring .nf', '.padhints', '.chips button.loading']) assert.ok(out.includes(rule), rule);
  assert.ok(out.includes('color-scheme: dark'));
  assert.ok(!/<\/?(html|head|body)[ >]/.test(out), 'no document skeleton');
  assert.ok(out.includes('src="/assets/index-abc.js"'), 'the ?v= is dropped');
});
