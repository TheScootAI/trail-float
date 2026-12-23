# Conventions: how work is done in Trail Float

The patterns every session and helper follows, in one place, with why. Each points to where the full rule lives; if this
file and a rule's own home disagree, the rule's home (or `CLAUDE.md`) wins. Written 2026-12-12 (docpass) from
`CLAUDE.md`, `docs/rules.md`, `docs/gotchas.md`, the `brief-helper`, `merge-branch`, `publish` and `playtest` skills and
`tools/ship.mjs`.

## 1. The owner's words come first

- **Start from the quote.** Every feature and every change begins with what the owner said, word for word, typos and
  double spaces included. It goes into `CLAUDE.md` (the feature's entry, or "How the owner works" for a standing
  decision) and into the feature's `docs/features/<name>.md`. Never paraphrase a quote inside quotation marks.
  Why: the owner reports by feel ("controls are opposite", "the fall is lame"); the exact words are the spec, and later
  sessions need them to tell a decision from an accident.
- **Decisions already made are not revisited without being asked** (CLAUDE.md, "Decisions already made"). A later quote
  that changes an earlier one is added after it ("Then ..."), and the old behaviour is marked superseded with the date;
  history is not deleted.
- **A bug report is reproduced first** with a test or a screenshot, then fixed.
- **A question the owner has not answered** goes into `docs/next.md` with the default the game keeps meanwhile and who
  decides. An answer goes, word for word, into `docs/features/decisions.md` and the feature's CLAUDE.md entry
  (2026-12-12 is the model: "Should a fall ever cost points? - Yes").
- **Do not invent reasons.** A Why section says "reason not recorded" when nobody wrote one down.

## 2. Where documentation goes

- **`CLAUDE.md` is loaded whole into every session and helper**, so it is capped: `tests/docs.test.mjs` fails at
  61,440 bytes (60 KB). A new feature gets a 3 to 6 line Features entry (the owner's request quoted, modules, test,
  `Details:`), a "Read first" row, Layout lines and a README line. Detail goes to `docs/features/<name>.md`.
- **Making room**: when an addition does not fit, move non-quote prose out of `CLAUDE.md` **verbatim** into
  `docs/rules.md` under a dated heading `## Moved (<branch>): ... (verbatim, to make room for ...)`. Owner quotes and
  decisions stay in `CLAUDE.md` word for word. Then run `node tools/docs_diff.mjs <ref>` (the ref before your change,
  e.g. `origin/main`): it proves every old line still exists somewhere under `docs/` and every owner quote is still in
  `CLAUDE.md`. Never edit inside a block headed "verbatim", "As CLAUDE.md had it" or "Moved (...)": append a dated
  "(Superseded ...)" note after it instead.
- **Every `src/` module is in the Layout tree** (`tests/docs.test.mjs` checks it) and every `docs/` file `CLAUDE.md`
  names must exist.
- **Each feature doc has a "Why" section**: the owner's intent (quoted), what was tried and rejected, reasons for the
  numbers.
- **`README.md`** is the player-facing overview (controls, features, credits); keep it current in the same change. The
  `npm test` timing line must say the same as `CLAUDE.md`'s (tested).
- **Measured numbers, not guesses**, with how they were measured (`docs/measurements.md` lists the tools). Name places
  by kind and index (`node tools/where.mjs <kind>`, `?start=<kind>:<n>`), not a bare z: z positions move when `land.js`
  changes.

## 3. Branches, helpers and shipping

- **The orchestrating session delegates** independent or substantial work to helper subagents (small jobs it does
  itself), in parallel where jobs are independent, and picks each one's model and effort by job (CLAUDE.md "Working with
  subagents"). Briefs follow the `brief-helper` skill: the owner's words, the
  docs to read (only those), hard rules, what not to do, observable "done when" checks.
- **A helper works in its own worktree and branch** (`git worktree add .claude/worktrees/<name> -b <name> <base>`, then
  `bash tools/wt-setup.sh`: links `node_modules`, prints a free dev-server port). It commits there, every message ending
  with the two trailer lines (`Co-Authored-By: <model> <noreply@anthropic.com>` and `Claude-Session: <session url>`).
  **A helper never pushes, publishes or merges into main.** Before reporting it merges `origin/main` into its branch and
  runs the tests again; it reports in the playtest skill's form (Ran / Looked at / Measured / Not checked).
- **Merging** a helper's branch: `node tools/merge_branch.mjs <branch>` (`merge-branch` skill): conflicts by line range;
  keep both sides' docs; never hand-merge `voices.json` or the `.mp3` sprites. Check `git diff --stat ORIG_HEAD..HEAD`
  against the helper's report (lines removed from `CLAUDE.md` or an owner quote are a stop).
- **Shipping** is the orchestrator's (`publish` skill, `tools/ship.mjs`): commit (the title shows `build <commit>`;
  `ship.mjs` refuses a dirty tree), `node tools/ship.mjs --against <live sw-manifest.json>` (runs `testsum --quick`, builds,
  prints the Artifact `files` map), publish to the artifact (always with `sw-manifest.json`, and `sw.js` when it
  changed), read the manifest back (its `build` must match), `node tools/ship.mjs --mark-published`, then
  `node tools/ship.mjs --push` (the branch, then fast-forward `main`, never force; `main` redeploys GitHub Pages).
- **A try-it link after every user-visible change**, with a short list of what changed and the build id; don't batch.
  Every change goes to `main` as well as the working branch, so Pages matches the artifact.

## 4. Code rules (correctness, not style)

- **Headless-testable core**: the modules listed in `docs/rules.md` "Moved (decisions)" (`util.js`, `controls.js`,
  `stoke.js`, `rider/physics.js`, `world/land.js`, the `*plan.js` pickers and more) never import three.js or touch the
  DOM. Why: the tests and the autopilot run them in Node.
- **One world function**: physics, meshing and placement all sample `world/land.js`; a mesh never has its own ground.
  Things on the tread have two halves that must agree (`land.js` owns the list, physics adds it, a drawing module draws
  it): change a shape in `land.js` only.
- **Deterministic pickers, place records**: places come from `land.js` `placeAt` / `PLACE_ORDER` (every 520 m) and the
  pickers (`brushplan.js`, `slowplan.js`, `skillplan.js`, `sidetrailplan.js`, `destplan.js`, `finds.js` ...): seeded,
  per cell, endless (`CellCache`), the same on every device and art style. Pickers read place records, never sample the
  ground for a spot (`groundHeight` reads what they shape); the one recorded exception is the skills picker
  (`skillplan.js`), which may sample the ground because nothing reads a feature back: a feature changes no ground, profile or other
  record (`skills.md`). Check every instance (all mountains, lakes, drops), not the
  first. "Metres of trail" use `trailLength` / `trailAhead`, never `s + d` or z.
- **The riding surface never steps** along the trail (`_advance` treats a step over `STEP_MAX` as a wall).
- **Stream, use, drop** (the owner, 2026-12-03): fetch during the ride, prepare just before use, drop after; preparing
  never blocks a frame. Characters, tree photos and ground textures still load before the title screen. Never put a
  time limit on a download (`docs/gotchas.md`).
- **Never hard-cut what shows** (`pop-in.md`): fades and cross-fades; thinning drops whole things, never moves them.
- **Sharpness is the last thing given up** (`adapt.js`'s ladder). Presets need a reload. Game time vs wall time:
  `simDt`, `tick()` / `present()` (`docs/rules.md`); the world plays `SPEED_SCALE` times the wall clock.
- **Riding switch is just riding** (mirror speed laws by `travelSign`). Sign conventions live in `physics.js`'s header.
- **Original's shader text stays byte for byte** under every art style (`tests/original-shader.test.mjs`).

## 5. Tests and verification

- **Tests go with features**: a feature lands with a test that pins it (`tests/<name>.test.mjs`), listed in the
  feature's CLAUDE.md entry.
- **Three levels of tests** (`node tools/testsum.mjs`; it prints failing tests and the first error line, the full log is
  saved): `<pattern>` for each change, `--quick` before going live, everything for big changes only, never raw `npm test`
  (about 16 minutes). The owner, 2026-12-23: "Do you need to review the testing strategy?  That is a lot of tests!  Don't want to be sitting and waiting for them all to run for every change." What each is for: `docs/measurements.md` "Which tests to run". The edit hook (`.claude/hooks/check-edit.sh`) syntax-checks edited JS
  and runs the matching tests: a failure is real.
- **The full suite can crash under load** when other helpers run tests at the same time: a crash with no assertion
  output is likely load; rerun that file alone before treating it as a failure.
- **Only the default art style needs testing right now** (the owner, 2026-12-12: "just to be clear, we only need to worry
  about the default art style for any changes right now. I am still undecided what to do with the other art styles right
  now so no need to be testing for those."). The other styles must still not break Original.
- **No GPU here**: screenshots only with `?frames=3` (`tools/shot.cjs`, `tools/shotset.cjs`, software GL), and LOOK at
  them. Frame rate, sound, touch, gamepad and feel are unverifiable: say so in every report. Read `docs/rules.md`
  "Verifying changes" and the `playtest` skill before claiming something works.

## 6. Audio and voices

- **All audio is ElevenLabs only** (the owner, 2026-12-05: "Forget we ever used suno.  Eleven labs is all we should be
  using from now on"): speech, sound effects and music.
- **Voice lines change only through `tools/voices.mjs`** (or `SHOUTS` / `LINES` in `passersby.js`), never by hand in
  `voices.json`; recordings follow the `voices` skill and are logged in `docs/voices.md`. New conversations go at the
  END of `CONVOS`, in character; nothing is invented about Rootbeer or HowLau (real people), and Bart Miller lines have
  their own limits (`docs/rules.md`). A character with no `voices.json` entry is silent. A sprite is capped at
  3,000,000 bytes (`tests/chatter.test.mjs`; "Voice caps can always be raised.").

## 7. Extending finds, side trails and points

- **A find** (a colour that unlocks in the Workshop): `src/world/finds.js`. Either a `SPOTS` row (kind, index, part,
  colour, z hint: laid from a place record by kind) or `addFinds(specs)` for anything else (a destination, a side trail's
  end). One find per colour per part stands; keep finds spread out (at least 900 m apart on the main trail, one per
  cabin: the owner's "Need to space these finds out so it takes a while to find them all"). Update
  `tests/finds.test.mjs`'s counts and reachability, and the table in `stoke.md` "Finds". Details:
  `stoke.md` "Adding a find".
- **A side trail or destination**: an entry in `SIDE_TRAILS_DEFAULT` (`world/sidetrailplan.js`), with a `dest` for a
  destination (its clearing laid out by `world/destplan.js`, drawn by `world/destinations.js`). Pick the junctions with
  `node tools/destsearch.mjs <z0> <z1>`; it must pass `sideTrailProblems(t)` (`side-trails.md` "Rules a side trail must
  keep"); hooked at `land.js`'s exported wrappers only, its rocks never in `trailObstacles`. Tests:
  `tests/sidetrail.test.mjs`, `tests/destinations.test.mjs`; displaced features keep their counts, and pinned world hashes
  may need re-pinning (say so). Ride it with `?z=<the first fork's sign>`.
- **Points** (`src/stoke.js`, headless): the tables (`BONK_POINTS`, `SKILL_POINTS`, `ARRIVE_POINTS`, ...) and
  `fallCost`; `main.js` reports events to it. The player only; a fall costs `fallCost(points)`. Add a row to the table in
  `stoke.md` "Design" and a case to `tests/stoke.test.mjs`.

## Quality bar for every game

The owner, 2026-12-22: "When we make games i want this to be our guidelines.  Not just this game, all games." Then:

> I want this to be at the level of quality where someone who does this for a living would be impressed. You have as many hours as you need and I'd like you to take your time. I won't be around to answer questions so make the creative calls yourself.
>
> Start by studying references of the real thing and get a rough version working end to end. Then spend most of your time looking at what you made and improving it. Render it, zoom in, and compare it to your references. Check back-to-back frames for flicker and strange motion. If it's interactive, play with it like I would. Fix whatever looks worst and then look again.
>
> I'll notice small details like if one tree or the water in the background looks fake. If something still looks off after a few tweaks, it's fine to throw it out and rebuild it.
>
> When you think you're done, treat that as your first draft. Have a fresh subagent critique the frames like a picky expert would and then take another full pass.
>
> Use quick previews while you work and leave enough time for a really sharp final render. Look over that final version too and tell me what's still weak or what you couldn't check.
