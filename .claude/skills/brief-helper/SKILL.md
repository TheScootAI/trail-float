---
name: brief-helper
description: Write the brief an orchestrating Trail Float session sends to a helper subagent, pick its model, and the follow-up messages (resume after a usage limit, merge main). Use whenever you are about to hand work to a subagent in this repo.
---

# Brief a helper

Delegate independent or substantial work; a few reads or one small edit, do directly. Model by job
(CLAUDE.md "Working with subagents"): `fable` design and creative work; `opus`, always with
`effort: high`, substantial implementation of an agreed design, multi-file refactors, careful or
judgment review, hard debugging (`fable` if `opus` does not settle it); `sonnet` small adjustments,
tuning numbers, small fixes, tests, docs, routine publishing; `haiku` mechanical lookups. Run
independent jobs in parallel.

## Template (fill the <...>; drop lines that do not apply)

```
Task: <one sentence goal> in "Trail Float" (your working directory is a git worktree on main).
The owner asked, verbatim: "<owner's words>".
READ the CLAUDE.md in your worktree (the copy loaded automatically may be older), then ONLY these docs: <docs/features/<x>.md for the features the task
touches, from CLAUDE.md's "Read first" table>, and the skills <playtest / voices / ...>. Do not read the
other docs/features files.
Setup: you have your OWN git worktree (never share one); bash tools/wt-setup.sh (links node_modules, prints a free dev-server port).
Art styles: the owner's standing decision: only the default (Original) art style matters now; the other art styles are locked ("soon"). Do not touch or test them beyond the Original-shader hash test.
Look changes: gate every visual change behind ONE flag (e.g. CLEAR_LIGHT in src/world/env.js / timeofday.js) with a URL switch as the A/B off switch (e.g. ?clearlight=0 gives today's look bit for bit).
Design / scope: <what to build; what is decided already; what NOT to change>.
Hard rules: the headless core imports no three.js and touches no DOM (the module list is in docs/rules.md,
the last "Headless-testable core" list there); one world function (meshes, physics, placement all sample land.js);
pickers never sample the ground (groundHeight reads what they shape); "metres of trail" use
trailAhead / trailLength, never s + d; check every instance (all mountains, lakes, drops), not the
first; never put a time limit on a download; the owner's decisions in CLAUDE.md stand.
Do not: <approaches already tried and rejected, files or behaviour to leave alone, owner decisions in reach>.
Done when: <observable checks: a test that pins <x>; a screenshot of view <y> showing <z>; a number
within <tolerance>>. Name places by kind and index (node tools/where.mjs <kind>; ?start=<kind>:<n>, kinds in
src/checkpoints.js KINDS),
not a bare z (z positions move when land.js changes).
Other helpers are editing <files>: avoid them / keep changes there minimal.
Verify: node tools/testsum.mjs <patterns for what you changed> plus docs (not --quick, not everything, unless asked: the session that goes live runs --quick); screenshots with node tools/shotset.cjs '<views>'
--out <scratchpad>/shots, and LOOK at them; say what cannot be checked here (frame rate, audio,
touch, gamepad).
Docs: in the same change, put the detail in docs/features/<name>.md (new feature: a new file) and keep
CLAUDE.md to a 3 to 6 line entry + a "Read first" row + Layout lines; owner quotes verbatim in
CLAUDE.md; a README line. Measured numbers, not guesses. CLAUDE.md must stay under 61,440 bytes (tested; see owner-quote-docs).
Screenshots: node tools/shotset.cjs <views.json> --out <scratchpad>/shots (recipes: tools/shotset.cjs header, .claude/skills/trail-float-art/references/views.json), A/B pair with node tools/imgdiff.mjs <dirA> <dirB>; for a look change also give a baseline | mine comparison sheet (see the staging-compare skill).
Permissions: you may NOT push, merge or publish unless this brief says so here: <none (default) / publish a staging artifact to its own URL>. Commit on your branch only.
Process: commit in your worktree; messages end with the two trailer lines
"Co-Authored-By: <your model> <noreply@anthropic.com>" and "Claude-Session: <session url>".
Do NOT push, publish or merge into main (unless the Permissions line says otherwise). Before reporting: git fetch origin main && git merge
origin/main, then re-run the same targeted tests.
Report: branch; what was built and why (design); measurements; test counts; screenshot paths
(full paths in the scratchpad); limits / not checked; shared files touched (CLAUDE.md, docs/features/..., land.js...).
Every claim with its evidence, in the playtest skill's section 5 form (Ran / Looked at / Measured /
Not checked); something not run or not opened is reported as such, never as a pass. If two attempts
at the same problem fail, stop and report what was tried and what it showed instead of piling on more.
```

The "Hard rules" line is correctness: breaking one is a bug, whatever the screenshot shows. Design
suggestions you add are advice: say which lines the helper may change its mind on.

## Follow-up messages

- **Resume after a usage limit**: "You stopped at the usage limit. Continue where you left off:
  run git status and git log -5 in your worktree, finish <remaining items>, then do the
  'Before reporting' steps of your brief and report in the same format."
- **Merge main in its own worktree**: "main has moved (<what landed>). In your worktree:
  git fetch origin main && git merge origin/main; resolve conflicts keeping both sides' docs
  and features; node tools/testsum.mjs <patterns for what both sides touched> docs; commit; report the new head and any conflict you
  resolved by choice."
- **Fix after review**: "Review found: <numbered list, file:line>. Fix each, test, commit,
  report what changed per item."

Keep the conversation, decisions and final report in the orchestrator; merge with the
`merge-branch` skill and ship with `publish`. Say in the final report which model did which job.
