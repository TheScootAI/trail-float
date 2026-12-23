# Handoff: build the first version of the Trail Float trail editor

You are another coding agent (Gemini) taking the FIRST SHOT at the trail editor. A different agent (Claude)
owns this repo day to day and will review and merge your branch. Read this whole file before writing code.
It is written so you can work without asking anything; where a choice is yours, it says so.

Repo: https://github.com/TheScootAI/trail-float (public). Game: three.js r187 + Vite, plain ES modules, no
framework, no physics library. `README.md` is the player overview, `CLAUDE.md` is the maintainer guide
(READ it, but see "Do not edit" below). `docs/features/editor-plan.md` is the original plan (this file
supersedes it for scope; read it for the reasoning).

## 0. The one-paragraph goal

A desktop (mouse and keyboard) editor, served by the same Vite dev server at `/editor/`, that shows the
REAL generated trail from `src/world/land.js` (read-only), lets the owner place and edit trail features
along it and write them into a "section file" (JSON), validates that file, and exports it. It is a
PROTOTYPE that may be thrown away, so it is strictly additive: **deleting the `editor/` folder (and your
tests and docs) must leave the game byte for byte unchanged.**

## 1. Hard rules (the owner's, non-negotiable)

1. **Do not break the main game.** Do not edit anything under `src/`, `public/`, `index.html`,
   `vite.config.js`, `package.json` dependencies, `tools/` (existing files), or existing `tests/`.
   If you believe one of those needs a change, write it down in the report (section 8) instead.
2. **Do not edit `CLAUDE.md`.** It is at its size cap (a test fails over 60 KB) and the maintainer
   updates it. Do not edit `README.md` either.
3. **Never push to `main`.** Work on branch `editor/gemini-v0` (it already exists on GitHub and holds
   the SCAFFOLD, see section 2). Push only that branch.
4. **No new npm dependencies.** three.js is already installed (`three@^0.187`); its addons are importable as
   `three/addons/...` (e.g. `three/addons/controls/OrbitControls.js`, `.../TransformControls.js`).
5. **Keep it small and shippable in steps.** Commit after each step in section 5, tests green each time.
6. You have no GPU in a cloud sandbox probably. Do not claim anything "looks good" or "feels good" you
   could not see. Headless Chromium screenshots work (`tools/shot.cjs`, software GL) if Playwright is available;
   otherwise say it was not visually checked.

## 2. Where everything goes (files)

**The scaffold already exists on branch `editor/gemini-v0`**: every file below is there as a stub with
its API and `TODO(step N)` comments (`grep -rn "TODO(step" editor tests/editor-*`), plus `test.todo`
placeholders in `tests/editor-*.test.mjs` and a sample document. Check the branch out and fill the stubs in
order; do not move or rename files. Start: `git fetch origin && git checkout editor/gemini-v0`.

Put ALL new code outside `src/` (a test, `tests/docs.test.mjs`, fails if a file in `src/` is missing from
CLAUDE.md's Layout list, and you must not edit CLAUDE.md). So:

```
editor/
  index.html            the page (served at http://localhost:5173/editor/ by `npm run dev`)
  main.js               boot: wires model, viewport and panels (DOM + three.js allowed here)
  model.js              PURE: the section document, add/move/delete, undo/redo (no DOM, no three.js)
  schema.js             PURE: the JSON format, defaults, version, parse/serialize (no DOM, no three.js)
  validate.js           PURE: rule checks over a section (no DOM, no three.js); may import ../src/world/land.js
  world.js              PURE: thin wrappers that read the real world (trailX, heights, feature lists)
  viewport.js           three.js: scene, camera, OrbitControls, drawing the trail and features
  panels.js             DOM: feature list, property inspector, toolbar, status bar
  README.md             how to run it, keys, file format summary (short)
tests/
  editor-model.test.mjs
  editor-schema.test.mjs
  editor-validate.test.mjs
  editor-world.test.mjs
docs/
  features/editor.md    the write-up (what exists, how it works, what is missing), in the style of
                        docs/features/flow-section.md
  handoff/editor-gemini-report.md   YOUR final report (template in section 8)
```

Pure modules (`model`, `schema`, `validate`, `world`) must not import three.js and must not touch the DOM or
`window`/`document`, so Node can test them (the game's own "headless-testable core" rule). `tests/*.test.mjs`
files are run by `node tools/testsum.mjs <name>`; use `node:test` and `node:assert/strict`
like the existing tests. Before going live, `node tools/testsum.mjs --quick` (it prints failing files only; about
3 to 4 minutes; everything, with no pattern, is about 16). While iterating run just yours:
`node tools/testsum.mjs editor`.

Do NOT add the editor to `vite.config.js` (no rollup input yet). In dev, Vite serves `editor/index.html`
as is, and module imports from `../src/world/land.js` work. A production build of the editor is a later step
for the maintainer; the game's build must stay unchanged (check: `npm run build` output is identical in
`dist/assets/app.js` size, ignoring the build id, with and without your folder).

## 3. How the world works (what you must understand)

- The trail is not a stored map. `src/world/land.js` generates it from a seed and caches per cell. Its
  parameter is `s`, which for this purpose equals world `z` (docs say "z = the trail parameter s"). The world
  is endless; the owner's usual range is z 0 to 31200 (43.4 km of trail).
- ONE WORLD FUNCTION: physics, meshes and placement all sample `land.js`. Your editor must never invent its own
  ground. Draw the ground and trail by calling `land.js`.
- Useful exports (verify each in the file before relying on it; line numbers drift): `trailX(z)` (x of the
  centre line at z), `trailDX(z)`, `trailHeading(z)`, `trailHeight(s)`, `trailCurvature(s)`,
  `groundHeight(x, z, out)`, `surfaceHeight(x, z, out)` (ground or bridge deck: what the wheel rides),
  `nearestTrail(x, z, out)`, `trailAhead(s, dist)` and `trailLength(a, b)` (a metre of `s` can be several
  metres of trail: "so many metres along the trail" must use these, never `s + dist`), `placeAt(k)`,
  `trailPlaces(s0, s1)`, and the feature lists `trailBerms`, `trailPumps`, `trailFlows`,
  `trailSteepDrops`, `trailLongSteeps`, `trailGrandHills`, `trailRutSections`, `trailDrops`, `trailObstacles`,
  `trailBridges`, `trailLongBridges`, `trailCabins`, `trailSigns`, `trailBends`, `trailLandmarks`,
  `trailGreatLakes` (all `(s0, s1, out = [])`). `tools/where.mjs` shows how to call every kind
  (its `KINDS` table) and prints counts and positions: `node tools/where.mjs kinds`,
  `node tools/where.mjs berm --from 0 --to 3000`. More lists live in `src/world/skillplan.js`,
  `brushplan.js`, `slowplan.js`, `bermjumps.js`, `burnplan.js`, `vistaplan.js`.
- Order matters: `setCourse(name)` and `setFlowSections(on)` must run before anything samples the world.
  Do not call them in the editor (use the defaults: the endless trail).
- Sampling costs: lists are cached per cell; ask for modest ranges (a few hundred metres to a few km at a
  time), not the whole 31 km, to keep the editor responsive.
- Read `docs/features/flow-section.md` as a worked example of "a section is data": `FLOW_LIST` in
  `land.js` ("Flow sections") is a list of plain numbers `{ k, a, b, P, R, ph, fade, skill }`, and outside
  its zone the world is byte for byte as without it. That is the precedent for the section file below. You are
  NOT adding sections to `land.js` in this task (see section 7).
- Rules the real game enforces that your validator should mirror where cheap (long forms in `docs/rules.md`,
  CLAUDE.md "Rules that keep it working"): the riding surface must never step along the trail; nothing solid
  within 3 m of the centre line (`LANDMARK_CLEAR`); berm walls grow over at least 9 m and no faster than
  `BERM_RATE`; no bend tighter than `FLOW_RADIUS` 17.6 m (flow sections) without a warning sign; a berm
  jump needs 0.9 m clear of the centre line (`JUMP_IN`); mountain tread grade at most `MTN_GRADE` (14.3%);
  skills features stand ON the centre line. Treat every threshold as a named constant exported from
  `validate.js` with a comment saying where it comes from; if you cannot find the real constant, mark it
  `// TODO verify against land.js` rather than guessing silently.

## 4. The section file (v0 format: you own the first design, keep it this shape)

One JSON document. Keep it plain data (numbers, strings, arrays); no functions. Version it.

```json
{
  "format": "trailfloat-section",
  "version": 0,
  "name": "My first section",
  "author": "",
  "zone": { "a": 5200, "b": 5800 },
  "features": [
    { "id": "f1", "kind": "berm",   "s": 5300, "side": "left",  "height": 1.1 },
    { "id": "f2", "kind": "rock",   "s": 5350, "offset": 0.0, "size": 0.4 },
    { "id": "f3", "kind": "drop",   "s": 5420, "height": 0.8 },
    { "id": "f4", "kind": "seesaw", "s": 5500 },
    { "id": "f5", "kind": "sign",   "s": 5290, "text": "SLOW" }
  ]
}
```

- `zone.a < zone.b` in z (trail parameter). `s` of each feature lies inside the zone.
- `kind` starts with this set (add more only if cheap): `berm`, `rock`, `root`, `drop`, `kicker`, `seesaw`,
  `beam`, `log`, `boulder`, `ruts`, `sign`. Per-kind parameters have ranges and defaults in `schema.js`
  (one table, exported; the UI builds its inspector from it, so adding a kind is one table row).
- `side` is `"left"` or `"right"` relative to the direction of travel (+z). Check the sign convention with
  the header of `src/rider/physics.js` and `docs/rules.md` before drawing (the game shipped steering mirrored twice
  by reasoning instead of testing). A test in `editor-world.test.mjs` should assert, with the real
  `trailX`, which way "left" is (increasing x or decreasing x) and the editor must agree.
- `schema.js` exports `parse(text)` (throws a readable error list), `serialize(doc)` (stable key order,
  2-space indent), `defaults(kind)`, `KINDS`, `FORMAT_VERSION`. Round-trip test: `parse(serialize(d))` deep
  equals `d`.
- The file is a DRAFT contract. The maintainer will later wire a loader into the game; keep the shape plain so
  it can be read without your code.

## 5. Build order (stop after any step; each step must be committed, tested, and described)

1. **Scaffold + world reader.** `editor/index.html`, `main.js`, `world.js`, a page that boots, draws a flat
   top-down strip of the real trail (centre line from `trailX(z)` over a chosen z range; plus tread width
   ~2 m) and prints the z range and feature counts from the real lists. Tests: `editor-world.test.mjs`
   (trailX monotone sampling works, the left/right check, list calls return arrays).
2. **Viewport.** three.js scene: orbit/pan/zoom (OrbitControls), a z-range slider or typed range, ground as a
   heightfield mesh sampled from `groundHeight` over a window around the trail (e.g. 60 m wide strips, coarse
   2 to 4 m grid; rebuild when the window moves), the centre line as a line, the real features from the game's
   own lists as small coloured markers with labels (berm, drop, steep, ruts, bridge, sign, ...). This is a
   read-only viewer of the real trail. Provide a side profile (height vs z) panel using `trailHeight`.
3. **Model + undo.** `schema.js`, `model.js`: create/move/delete/duplicate features, set zone, property edits,
   a command-pattern undo/redo (one command object per edit with execute and undo; same idea as the
   three.js editor's `History`: https://github.com/mrdoob/three.js/tree/dev/editor/js, read for the idea,
   copy no code). Tests for every command and for undo/redo restoring state exactly.
4. **Placement UI.** Click on the trail in the viewport to add the selected kind at that `s`; drag a marker
   along the trail to change `s` (snap to a 0.5 m grid, stay on the centre line, `side`/`offset` as a property);
   delete key; arrow keys nudge; Ctrl+Z / Ctrl+Y; inspector panel built from the `schema.js` table; feature
   list panel with click-to-select. Section features drawn distinct from the game's own features.
5. **Validator.** `validate.js`: returns a list of `{ severity: 'error'|'warn', featureId, rule, message }`.
   Overlap and spacing between your features, too close to the zone ends, inside an existing real
   feature's footprint from the game's lists (a berm on top of a real drop), the thresholds in section 3. Show
   results in a panel; clicking one selects the feature. Tests with hand-made documents (a failing and a
   passing case per rule).
6. **Import/export.** Buttons: Save (download `.json`), Load (file picker, errors shown readably),
   autosave of the working document to `localStorage` under `tf-editor-draft` with try/catch around every
   storage call. A sample document `editor/sample-section.json` that passes validation.
7. **Write-up.** `docs/features/editor.md`, `editor/README.md`, the report (section 8).

Smallest useful cut if you run out of budget: steps 1 to 4 plus the report. Do not start a step you cannot
finish; leave the repo green.

## 6. UI notes (guidance, you may improve)

Desktop only (mouse, keyboard; no touch work). Three regions: left feature list, centre viewport (3D with a
toggle to top-down), right inspector; bottom status bar (z range, cursor z, selected feature, validation
counts). Keys: `Delete` remove, `Ctrl/Cmd+Z`, `Ctrl+Shift+Z` or `Ctrl+Y`, `Ctrl+S` save, `1..9` pick a kind,
`T` top-down, `F` frame selection. Plain CSS in `index.html`, dark theme, no UI framework, no build step.
Wrap all `localStorage` access in try/catch. Never `alert()`.

## 7. Out of scope (do not do; list in the report as "next")

- Any change to `land.js`, physics, the pickers or the game, including loading a section into the game.
  (Why: the trail is packed with features, a section that moves the trail's line changes what every picker
  reads, and `land.js` has strict rules; this is the maintainer's job once the format is agreed.)
- Free-form drawing of the centre line and height profile (v1: features along the existing trail only).
- A "ride it" button, touch/phone support, art styles, sound, multiplayer, publishing.
- A production build of `/editor/`.

## 8. Cleanly handing back (what the maintainer needs)

When done (or out of budget) commit a file `docs/handoff/editor-gemini-report.md` with exactly these headings:

1. **Status**: which steps of section 5 are done, partly done, not started.
2. **Branch and HEAD**: `editor/gemini-v0` and the commit id.
3. **How to run**: exact commands (`npm install`, `npm run dev`, URL) and the commands to run your tests.
4. **Test results**: full-suite summary line from `node tools/testsum.mjs` (total pass/fail); if anything not
   yours fails, say which and whether it failed before you started (check with `git stash`-free means, e.g.
   run on a clean checkout of the base branch).
5. **Files added** (a list) and **files modified outside `editor/`, `tests/editor-*`, `docs/`**: this list
   must be EMPTY. If it is not, explain.
6. **The game is unchanged check**: output of `git diff --stat claude/magical-meitner-kq779t...editor/gemini-v0`
   restricted to paths outside the allowed folders (must be empty), and the `npm run build` result.
7. **What I could not verify**: anything not seen on a screen, performance, browsers tried.
8. **Decisions I made** where this document left it to you (format fields, constants, UI), each in a line.
9. **Known problems and next steps**, most important first, including anything in section 7 you think the
   maintainer should do next.

Push the branch with `git push -u origin editor/gemini-v0` (retry on network errors). Do NOT open a pull
request unless asked. Do not merge anything. The maintainer will review, run the full suite, and merge.

## 9. Quality bar and conventions

- Plain ES modules, 2-space indent, single quotes, semicolons, like the existing code. Comments say WHY and
  cite a source file when a number comes from the game.
- No magic numbers without a comment. No global mutable state outside `main.js`.
- Be honest in the report: if a number came from a guess, say so.
- Owner's words about this feature, verbatim, for context: "What about making a trail editor that i could
  actually make some of these sections myself?"; "I was thinking i could edit on a desktop with a mouse and
  keyboard to make it easier. It could be in the same repo i suppose and just live at /editor? I just
  consider this a prototype that we may not keep so i do not want to screw anything up on the main game."
