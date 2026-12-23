#!/usr/bin/env node
// Ship a build to the claude.ai artifact (the `publish` skill). Three separate steps:
//   node tools/ship.mjs [--no-test] [--allow-dirty] [--against <published sw-manifest.json>] [--all]
//       refuses a dirty tree (the build id would carry a +), runs tools/testsum.mjs --quick,
//       builds (npm run build:artifact) and prints the Artifact tool call: file_path, root and the
//       `files` map of what changed since the last publish (always sw-manifest.json; sw.js when it
//       changed; a removed file maps to null), plus the build id and the push commands.
//   node tools/ship.mjs --mark-published     after the Artifact publish succeeded: remember dist/ as published
//   node tools/ship.mjs --push [--dry-run]   push the branch, then fast-forward main (git push origin HEAD:main)
// The baseline is --against (best: the live manifest, fetched with the Artifact tool's read action,
// path "sw-manifest.json"), else last-published.json in the MAIN checkout's tools/data/ (shared by all
// worktrees, git-ignored), else none: then every file is listed. (A live manifest has no hash of sw.js,
// so sw.js is then always listed: it is small.)
import { execSync, spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync, mkdirSync, statSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { shortHash } from './sw-manifest.mjs';

export const ARTIFACT_URL = 'https://claude.ai/artifact/SiWtMoF7RhGQQYa3fYfs9R';
export const MAX_BYTES = 16 * 1024 * 1024;
const ALWAYS = 'sw-manifest.json';

/**
 * The Artifact `files` map: every published path that is new or whose hash changed, removed ones as null,
 * sw-manifest.json always. `cur` / `prev`: { files: { path: [hash, bytes] }, sw?: hash } (prev may be null).
 * `paths`: the published set (dist/artifact-files.json). Pure; tests/tools.test.mjs.
 */
export function filesMap(paths, cur, prev) {
  const map = {};
  for (const p of paths) {
    if (p === ALWAYS) continue;
    if (p === 'sw.js') {
      if (!prev || prev.sw !== cur.sw) map[p] = p;
      continue;
    }
    const was = prev?.files?.[p];
    const now = cur.files[p];
    if (!prev || !was || !now || was[0] !== now[0]) map[p] = p;
  }
  if (prev) for (const p of Object.keys(prev.files || {})) if (!paths.includes(p) && p.startsWith('assets/')) map[p] = null;
  map[ALWAYS] = ALWAYS;
  return map;
}

/** Problems the artifact host would reject or that would make the build misleading (pure). */
export function warnings(paths, sizes) {
  const w = [];
  for (const p of paths) {
    if (/\.glb$/.test(p)) w.push(`${p}: the host does not serve .glb (expected .glb.wasm: run npm run build:artifact, not npm run build)`);
    if ((sizes[p] || 0) > MAX_BYTES) w.push(`${p}: ${(sizes[p] / 1048576).toFixed(1)} MB is over the host's 16 MB a file`);
  }
  return w;
}

const sh = (cmd) => execSync(cmd, { encoding: 'utf8' }).trim();
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const mainCheckout = () => resolve(root, sh(`git -C "${root}" rev-parse --git-common-dir`), '..');
const ledger = () => process.env.SHIP_LEDGER || join(mainCheckout(), 'tools/data/last-published.json'); // (SHIP_LEDGER: for trying it out)

function current() {
  const m = JSON.parse(readFileSync(join(root, 'dist/sw-manifest.json'), 'utf8'));
  const sw = join(root, 'dist/sw.js');
  m.sw = existsSync(sw) ? shortHash(readFileSync(sw)) : null;
  return m;
}

function main() {
  const argv = process.argv.slice(2);
  const has = (k) => argv.includes(k);
  if (has('--help') || has('-h')) {
    const src = readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(1);
    console.log(src.slice(0, src.findIndex((l) => !l.startsWith('//'))).map((l) => l.replace(/^\/\/ ?/, '')).join('\n'));
    return;
  }
  process.chdir(root);
  const dirty = sh('git status --porcelain --untracked-files=no');
  const branch = sh('git rev-parse --abbrev-ref HEAD');
  const head = sh('git rev-parse --short HEAD');

  if (has('--mark-published')) {
    if (!existsSync('dist/sw-manifest.json')) throw new Error('no dist/: build first');
    const m = current();
    const f = ledger();
    mkdirSync(dirname(f), { recursive: true });
    writeFileSync(f, JSON.stringify({ ...m, commit: head, at: new Date().toISOString() }) + '\n');
    console.log(`marked build ${m.build || head} (${Object.keys(m.files).length} files) as published: ${f}`);
    return;
  }

  if (has('--push')) {
    if (dirty) throw new Error('uncommitted changes: commit first');
    for (const cmd of [`git push -u origin HEAD:${branch}`, 'git push origin HEAD:main']) {
      console.log('$ ' + cmd);
      if (has('--dry-run')) continue;
      const r = spawnSync(cmd, { shell: true, stdio: 'inherit' });
      if (r.status) throw new Error(`failed: ${cmd}${cmd.includes(':main') ? ' (main has moved: merge origin/main, test, ship again; never force)' : ''}`);
    }
    console.log(has('--dry-run') ? '(dry run: nothing pushed)' : 'pushed; GitHub Pages redeploys from main in about a minute (gh run list --limit 1)');
    return;
  }

  if (dirty && !has('--allow-dirty')) throw new Error('uncommitted changes: commit first (the title screen shows the commit; a dirty build is marked +), or --allow-dirty');
  if (!has('--no-test')) {
    const t = spawnSync(process.execPath, ['tools/testsum.mjs', '--quick'], { stdio: 'inherit' });
    if (t.status) throw new Error('tests failed, or a new one is too slow for --quick (above): not building');
  }
  const b = spawnSync('npm', ['run', 'build:artifact', '--silent'], { encoding: 'utf8' });
  if (b.status) throw new Error('build failed:\n' + (b.stdout + b.stderr).split('\n').slice(-20).join('\n'));

  const paths = JSON.parse(readFileSync('dist/artifact-files.json', 'utf8'));
  const cur = current();
  const sizes = Object.fromEntries(paths.map((p) => [p, existsSync('dist/' + p) ? statSync('dist/' + p).size : 0]));
  const against = argv.includes('--against') ? argv[argv.indexOf('--against') + 1] : null;
  const prevFile = against || (existsSync(ledger()) ? ledger() : null);
  const prev = has('--all') || !prevFile ? null : JSON.parse(readFileSync(prevFile, 'utf8'));
  const map = filesMap(paths, cur, prev);
  const bytes = Object.keys(map).reduce((n, p) => n + (map[p] ? sizes[p] || 0 : 0), 0);

  console.log(`build ${head}${dirty ? '+' : ''} on ${branch}`);
  console.log(prev ? `changed since ${prev.build || prev.commit || '?'} (${prevFile}):` : 'no baseline: every file (pass --against with the live sw-manifest.json to send fewer):');
  for (const w of warnings(paths, sizes)) console.log('WARNING ' + w);
  if (Object.keys(map).length > 255 || bytes > 64 * 1048576) console.log('WARNING over 255 files or 64 MB: split the files map over several publishes to the same url');
  console.log(`Artifact publish: file_path ${join(root, 'dist/artifact.html')}, root ${join(root, 'dist')}, url ${ARTIFACT_URL} (omit url if this conversation published it), label "<what changed>"`);
  console.log(`files (${Object.keys(map).length}, ${(bytes / 1048576).toFixed(2)} MB):`);
  console.log(JSON.stringify(map));
  console.log('then: node tools/ship.mjs --mark-published && node tools/ship.mjs --push');
  console.log(`  (--push runs: git push -u origin HEAD:${branch} ; git push origin HEAD:main)`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  try {
    main();
  } catch (e) {
    console.error('ship: ' + e.message);
    process.exit(1);
  }
}
