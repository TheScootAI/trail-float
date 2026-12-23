---
name: publish
description: Ship the current Trail Float build so the owner can try it - rebuild, update the claude.ai artifact, mark it, push main. Use after every user-visible change (the owner wants a fresh link each time), and when asked to deploy, publish, push or update the page.
---

# Publish a build

The owner follows along by playing. After each user-visible change: test what you changed, ship,
publish, push, then reply with the try-it link, the build id and a short change list.

Owner rule (verbatim): "You do not need to run the full test suite every time you push to main. We are building, so it is more important to get things in my hands to test than to make it perfect. It is fine to push to main after just testing the change you made."
And (2026-12-23): "Do you need to review the testing strategy?  That is a lot of tests!  Don't want to be sitting and waiting for them all to run for every change."

So, three levels:
- each change: `node tools/testsum.mjs <pattern>`, the tests of what changed;
- going live: `node tools/testsum.mjs --quick` in the background while you build and publish (everything but the slow tests,
  about 3 to 4 minutes). It does not hold up the link: the change's own tests passing is enough to push (the owner's rule
  above), and what it finds goes in the next push. Wait for it only when the change reaches far (`land.js`, `physics.js`, a merge). `TOO SLOW FOR --quick` is a new slow test, not a
  broken game: `docs/measurements.md` "Which tests to run";
- everything (no pattern, about 16 minutes): big changes only, or when the owner asks. Never raw `npm test`.

## 1. Verify and commit

Anything visual needs a screenshot first (`playtest` skill). Commit (the title screen shows
`build <short commit>`; `ship.mjs` refuses a dirty tree).

## 2. Ship from the worktree

```bash
node tools/ship.mjs --no-test
```

The baseline is the ledger `tools/data/last-published.json` in the MAIN checkout (shared by all
worktrees, git-ignored); no `--against` is needed. It builds (`npm run build:artifact`) and prints
the build id, host-limit warnings and the `files` map: `sw-manifest.json` always, `sw.js` when it
changed, changed assets, removed files as `null`. `--all` sends every file (for a NEW staging artifact).
Read the map: each entry should be something this change touched; an unexpected big asset or a `null`
you did not mean is a stop.

## 3. Publish

The game lives at **https://claude.ai/artifact/SiWtMoF7RhGQQYa3fYfs9R**. Artifact tool, publish:
`url` that link (read it first in a new conversation), `file_path` `<worktree>/dist/artifact.html`,
`root` `<worktree>/dist`, `files` the map from ship's output (never list `index.html`; add the changed
assets ship lists; never leave out `sw-manifest.json`), `label` a few words. Read it back
(`action: "read"`, `path: "sw-manifest.json"`): its `build` must be ship's build id, or the publish did not land.

## 4. Mark and push

```bash
node tools/ship.mjs --mark-published   # the ledger: this build is now the baseline
node tools/ship.mjs --push             # branch, then fast-forward main
```

Never force. If `main` moved, merge `origin/main`, test what you touched, ship again. Pages
redeploys on a push to main (`gh run list --limit 1`).

## Staging / experiment artifacts

A branch the owner has not approved gets its OWN new Artifact URL (no `url`): `node tools/ship.mjs --no-test --all`,
the full files list, and it is NEVER `--mark-published` and never pushed to main. See `staging-compare`.

## 5. Tell the owner

Lead with the try-it link and the build id, then a short list of what changed. Say what you could not
verify here: sound, touch, gamepad and frame rate (no GPU). Keep `CLAUDE.md`, `README.md` current
(`owner-quote-docs` skill).
