---
name: merge-branch
description: Merge a helper subagent's finished branch into the Trail Float checkout you are working in, find conflicts by line, run targeted tests and summarise. Use when a helper reports its branch is ready, or when merging origin/main into a working branch.
---

# Merge a helper's branch

```bash
node tools/merge_branch.mjs <branch> --tests <pattern>   # merge --no-ff, then only matching tests
node tools/merge_branch.mjs <branch>                     # merge, then node tools/testsum.mjs --quick (all but the slow tests)
node tools/merge_branch.mjs --abort                      # back out of a conflicted merge
```

Owner rule (verbatim): "You do not need to run the full test suite every time you push to main. We are building, so it is more important to get things in my hands to test than to make it perfect. It is fine to push to main after just testing the change you made."
So by default pass `--tests` with the patterns of what the branch touched (plus `docs`); do not run the full suite unless asked.

It refuses when tracked files are modified (untracked worktrees under `.claude/worktrees/` are ignored), and prints one line per conflicted file with the line ranges of each hunk (exit 2), or the shortstat and test summary (exit 1 on a failing test, full log path saved).

## Resolving conflicts

1. Read only the printed line ranges (`Read` with offset / limit).
2. Docs conflicts (`CLAUDE.md`, `README.md`, `docs/`, skills): keep BOTH sides, every owner quote verbatim. Both added an export or import: keep both, no duplicates. Numbers measured on each side: keep the newer and say so. `tests/times.json` (how long tests take): keep either side, then `node tools/testsum.mjs <the files both touched> --record`. `voices.json` and the `.mp3` sprites: never hand-merge; rebuild with `tools/voice_add.mjs build` (`voices` skill).
3. `git add <files> && git commit --no-edit`, then `node tools/testsum.mjs <pattern> docs`.
4. Tests fail after a clean merge: fix forward, or `git reset --hard ORIG_HEAD` and send the helper the failing lines.

## CLAUDE.md over its 61,440-byte cap

`tests/docs.test.mjs` fails over 61,440 bytes (`wc -c CLAUDE.md`). Move text out, never delete it:
- prose with no owner quote: verbatim into a `## Moved from CLAUDE.md (<date>, verbatim)` block in `docs/rules.md`;
- owner quotes: verbatim into `docs/features/decisions.md`, leaving a short entry behind;
- a long feature write-up: `docs/features/<name>.md` (`owner-quote-docs` skill).
Then `node tools/testsum.mjs docs` and `node tools/docs_diff.mjs` (proves nothing was lost).

## Check the merge against the helper's report

`git diff --stat ORIG_HEAD..HEAD` lists what came in. Stop and read when it shows a file the report did not name, lines removed from `CLAUDE.md` or an owner quote, or a new binary asset. Open the helper's screenshots yourself: a report is a claim until you have seen its evidence.

## Before telling the owner

User-visible work goes out with the `publish` skill (one link a change). Name the merged branch and the helper's model.
