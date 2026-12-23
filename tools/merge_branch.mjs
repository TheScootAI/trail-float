#!/usr/bin/env node
// Merge a helper's branch into the current checkout (the `merge-branch` skill):
//   node tools/merge_branch.mjs <branch> [--no-test] [--tests <pattern>]   merge --no-ff, then test
//   node tools/merge_branch.mjs --abort                                    git merge --abort
// Refuses when tracked files are modified (untracked ones under .claude/worktrees/ are ignored).
// On conflicts: lists each conflicted file with the line numbers of its <<<<<<< ======= >>>>>>>
// markers and stops (exit 2): resolve, `git add`, `git commit --no-edit`, then run
// `node tools/testsum.mjs --quick`. Merged cleanly: runs tools/testsum.mjs --quick (pattern: only matching files)
// and exits 1 if anything fails (the merge commit stays; fix forward or `git reset --hard ORIG_HEAD`).
import { spawnSync, execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Conflict hunks in a file's text: [{ start, mid, end }] (1-based line numbers). Pure; tested. */
export function conflictHunks(text) {
  const hunks = [];
  let cur = null;
  text.split('\n').forEach((l, i) => {
    if (l.startsWith('<<<<<<< ')) cur = { start: i + 1, mid: null, end: null };
    else if (cur && l === '=======' && cur.mid === null) cur.mid = i + 1;
    else if (cur && l.startsWith('>>>>>>> ')) {
      cur.end = i + 1;
      hunks.push(cur);
      cur = null;
    }
  });
  return hunks;
}

/** `git status --porcelain` lines that block a merge (tracked changes; worktrees ignored). Pure; tested. */
export function blocking(porcelain) {
  return porcelain.split('\n').filter((l) => l.trim() && !l.startsWith('??') && !l.slice(3).startsWith('.claude/worktrees'));
}

const git = (...a) => execFileSync('git', a, { encoding: 'utf8' }).trim();

function main() {
  const argv = process.argv.slice(2);
  if (!argv.length || argv.includes('--help')) {
    const src = readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(1);
    console.log(src.slice(0, src.findIndex((l) => !l.startsWith('//'))).map((l) => l.replace(/^\/\/ ?/, '')).join('\n'));
    return 0;
  }
  process.chdir(git('rev-parse', '--show-toplevel'));
  if (argv.includes('--abort')) {
    const r = spawnSync('git', ['merge', '--abort'], { stdio: 'inherit' });
    console.log(r.status ? 'nothing to abort' : 'merge aborted');
    return r.status ? 1 : 0;
  }
  const branch = argv[0];
  const dirty = blocking(git('status', '--porcelain'));
  if (dirty.length) {
    console.log('refusing: uncommitted changes\n  ' + dirty.join('\n  '));
    return 1;
  }
  const before = git('rev-parse', '--short', 'HEAD');
  const m = spawnSync('git', ['merge', '--no-ff', '--no-edit', branch], { encoding: 'utf8' });
  const conflicted = git('diff', '--name-only', '--diff-filter=U').split('\n').filter(Boolean);
  if (conflicted.length) {
    console.log(`CONFLICTS merging ${branch} into ${before}:`);
    for (const f of conflicted) {
      let hunks = [];
      try {
        hunks = conflictHunks(readFileSync(f, 'utf8'));
      } catch {
        // deleted on one side: no text to show
      }
      console.log(`  ${f}: ${hunks.length ? hunks.map((h) => `${h.start}-${h.end}`).join(', ') : 'no markers (deleted / binary: git checkout --ours|--theirs)'}`);
    }
    console.log('resolve, git add <files>, git commit --no-edit, node tools/testsum.mjs --quick   (or: node tools/merge_branch.mjs --abort)');
    return 2;
  }
  if (m.status) {
    console.log((m.stdout + m.stderr).trim());
    return 1;
  }
  console.log(`merged ${branch}: ${before} -> ${git('rev-parse', '--short', 'HEAD')}  (${git('diff', '--shortstat', before, 'HEAD') || 'no file changes'})`);
  if (argv.includes('--no-test')) return 0;
  const pat = argv.includes('--tests') ? [argv[argv.indexOf('--tests') + 1]] : ['--quick'];
  const root = join(dirname(fileURLToPath(import.meta.url)), '..');
  const t = spawnSync(process.execPath, [join(root, 'tools/testsum.mjs'), ...pat], { stdio: 'inherit' });
  if (t.status) console.log('tests fail (or one is too slow for --quick) after the merge: fix forward, or undo with git reset --hard ORIG_HEAD');
  return t.status ? 1 : 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) process.exit(main());
