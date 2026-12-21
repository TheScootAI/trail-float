# Trail editor (prototype)

The full write-up for the v0 desktop trail editor prototype. Paths are from the repository root. Original plan and design reasoning: `docs/features/editor-plan.md`. Handoff brief: `docs/handoff/editor-gemini.md`.

The owner (2026-12-02): "What about making a trail editor that i could actually make some of these sections myself?"; "I was thinking i could edit on a desktop with a mouse and keyboard to make it easier. It could be in the same repo i suppose and just live at /editor? I just consider this a prototype that we may not keep so i do not want to screw anything up on the main game."

## Why (docpass, 2026-12-12: the owner's intent, what was tried, the reasons for the numbers)

- **The owner's intent**: "What about making a trail editor that i could actually make some of these sections myself?", "I was thinking i could edit on a desktop with a mouse and keyboard to make it easier. It could be in the same repo i suppose and just live at /editor? I just consider this a prototype that we may not keep so i do not want to screw anything up on the main game." (a prototype that must not touch the game); then trees ("Can I place trees as well?"), pump circuits ("i wanted to change the size.  I thought it would be a good use for the editor to be able to make the track as I want it.  I want to be able to edit everything in the editor.") and grand hills ("I want to be able to make the adjustments in the editor, test ride it and then give you the new values though.  That is what the editor is for"): the editor is how the owner hands over numbers ("Copy values for Claude").
- **Why "steep" is 18 m over 30 m**: the owner climbed it ("I think you are underestimating how steep a hill a onewheel can climb. I just got up this steep! It took some side to side slow turns, but that is what we do in real life. Make 16 the max height before giving a warning and know that for yourself. When I had said STEEP, I meant this!"; "Check that, make it 18!  I just got up an 18 with enough speed!"): `SECTION_GRADE_WARN` 1.07; never use mountain-grade defaults.
- **Why the game never imports `editor/`**: it is a prototype that may be thrown away.

## What exists

A strictly additive desktop editor served by the existing Vite dev server at `/editor/` (`editor/index.html`). It reads the real generated world from `src/world/land.js` and the six feature planners (read-only, default endless trail) and lets the author place, move, inspect, validate, and export features along an existing trail zone as a plain JSON "section file" (`trailfloat-section` v0).

Nothing under `src/`, `public/`, `index.html`, `vite.config.js`, `package.json`, `CLAUDE.md`, `README.md`, `tools/`, or existing `tests/` is modified. Deleting `editor/`, `tests/editor-*`, and `docs/features/editor.md` leaves the game byte for byte unchanged.

### Files

- `editor/index.html` — desktop dark-theme shell (toolbar, left feature & validation list, centre 3D viewport + side elevation profile, right schema-driven inspector, bottom status bar).
- `editor/main.js` — boots `Model`, `Viewport`, and `Panels`, runs `validateWithVerdict()` (`sectionRidable` + editor rules) on every edit, shades `sectionBlockers(zone.a, zone.b)`, wires the **Test ride** button (`/?section=draft`), Save/Load JSON, and `localStorage` autosave (`SECTION_DRAFT_KEY`, every storage call in `try/catch`).
- `editor/world.js` (pure, no DOM / no three.js) — thin read-only wrappers over `src/world/land.js`, `skillplan.js`, `brushplan.js`, `slowplan.js`, `bermjumps.js`, `burnplan.js`, and `vistaplan.js`: `leftSign()`, `sideToSign()`, `trailPoint()`, `centreLine()`, `realFeatures()`, `featureCounts()`, `describeRange()`, plus re-exports of `sectionBlockers`, `SECTION_BUILDS`, and `SECTION_UNBUILT`.
- `editor/shaper.js` (pure) — localized trail curve, trail elevation, and off-trail terrain hill/hollow shaping (`evalLocalBells`, `createShaper`) importing its fade, bell, and shear falloff (`shiftOut`, `SHIFT_IN`, `HEIGHT_IN`, `HEIGHT_OUT`) directly from `src/world/sections.js`.
- `editor/schema.js` (pure) — re-exports the v0 section JSON format, `SECTION_KINDS`, `SECTION_LIMITS`, `parseSection`, and `serializeSection` directly from `src/world/sections.js`.
- `editor/model.js` (pure) — `Model` with command-pattern undo/redo for features and `curve` / `height` / `terrain` sculpt points, exact deep-equal undo restoration, and `onChange` subscriptions.
- `editor/validate.js` (pure) — runs the game's authoritative `sectionRidable(doc)` (`src/world/sectioncheck.js`) plus editor rules, returning `{ issues, verdict }` with all thresholds imported from `src/world/sections.js`, `src/world/land.js`, `src/world/sectioncheck.js`, and `src/rider/physics.js`.
- `editor/viewport.js` (three.js + DOM) — `Viewport` with `OrbitControls`, 72 m wide `shapedGroundHeight()` strip around the shaped centre line, translucent blue water sheets & shorelines sampled from `waterAt()`, translucent `sectionBlockers(zone.a, zone.b)` shading on both the 3D trail and the bottom elevation profile, yellow shaped centre line + cyan dashed original trail ghost line, zone start/end gates + custom `RIDE START` spawn flag, muted real-feature markers, bright distinct section-feature markers with clickable labels + 22 px screen-space hit fallback, interactive 3D Curve / Height / Terrain Hill handles, dedicated `Select` mode, top-down toggle (`T`), and frame selection (`F`).
- `editor/panels.js` (DOM) — toolbar with **Test ride** + `start z` / **Set start**, **Select (`Esc`/`V`)**, `Curve (C)` / `Height (H)` / `Terrain (G)` sculpting modes, `1..9` feature palette with `SECTION_UNBUILT` kinds visually marked, **Blockers** toggle, left feature / sculpt / game-verdict validation / blockers / real-trail lists, right inspector with live sliders, **Ride from here (-25m)**, and unbuilt-kind warnings, status bar showing hovered blocker reasons, and non-blocking banners (never `alert()`).
- `editor/sample-section.json` — 5-feature passing sample section in `z = 3790..3960` (`rock`, `root`, `kicker`, `berm`, `drop`; all 5 built by the game with 0 dropped and 0 validation issues).
- `editor/placement.js` (pure) — guided placement and the Test ride gate: asks the game where a thing can go (see "Guided placement").
- `editor/README.md` — quick start, keys, and format summary.
- **Pump track circuits, drawn read-only (2026-12-05).** The owner: "I wanted to edit the pump track circle trail near 1332m but it does not show in the editor". `editor/world.js` `pumpCircuits(z0, z1)` reads each circuit from land.js's own record (`trailPumps(...).circuit`, `circuitPoint`, `CIRCUIT_LAP`, and `CIRCUIT_SHAPE`, a read-only export of its constants: no copy of the maths); `viewport.js` `_buildCircuits` draws the lap's centre line, the spur, the turns' walls (0.6 m to the crest), a tick per roller crest and a "Pump circuit 86 m" label, heights from the game's ground; the terrain strip widens on the circuit's side to the lap's furthest point + 16 m (`CIRCUIT_MARGIN`; with no circuit in view the strip is as before) and colours the circuit's tread and walls. The Real trail list has "Pump circuit (86 m lap)": a click frames the loop, F frames it again while nothing is selected. Nothing can be selected or edited yet (design: `docs/handoff/editor-world-edits.md` on branch `claude/editor-world-edits-design`, Phase 1). Test: `tests/editor-world.test.mjs` (every drawn point on the game's centre line, 9.5 m clear of the trail, found by `pumpCircuitAt`).

### Tests

Run with `node tools/testsum.mjs editor` (all pure headless Node tests using `node:test` + `node:assert/strict`, 34 tests across 6 files):

- `tests/editor-world.test.mjs` — pins `leftSign() === +1` against `src/rider/physics.js`, `nearestTrail`, and real left/right `trailBerms` (`trailDX` slope and `outside` sign); verifies `centreLine` monotonicity and `trailX`/`trailHeight` agreement; verifies `realFeatures` returns sorted records with finite ordered footprints `[s0, s1]`.
- `tests/editor-schema.test.mjs` — pins format constants, `parse(serialize(doc))` deep-equal round-trip (including `sample-section.json`), multi-error reporting from `parse()`, and `defaults()`.
- `tests/editor-model.test.mjs` — pins `add`, `move`, `remove`, `duplicate`, `setParam`, `setZone`, `setMeta` undo/redo deep-equality, full unwind/rewind, redo-stack clearing, and `onChange` call counts.
- `tests/editor-validate.test.mjs` — pins exported game constants, passing and failing cases for each rule (`outside-zone`, `near-zone-end`, `feature-spacing`, `real-overlap`, `berm-limits`, `solid-clearance`, `skill-centerline`), and verifies `editor/sample-section.json` passes with zero issues.
- `tests/editor-placement.test.mjs` — `placementCheck` (outside the zone, the margin, the tread, a good spot; what was laid is put back), `placementBand`, `nearestOk`, `bandHint`, `zoneToInclude`, and `rideGate` (dropped turns it off; an emptied document rides).
- `tests/editor-shaper.test.mjs` — pins `evalLocalBells` locality & $C^1$ zero boundary behavior, unshaped identity with `land.js`, local curve bends + `sharp-bend-unsigned` validation, local trail height bumps + `steep-grade` validation, off-trail left/right terrain hills & hollows leaving distant tread untouched, and schema round-trip + model undo/redo for `curve`, `height`, and `terrain`.

## How it works

### One world function and coordinate convention

The editor never synthesises ground. `Viewport._buildTerrain` samples `groundHeight(x, z)` perpendicular to `trailX(z)` across ±30 m (`X_STEP = 2` m, `Z_STEP = 2..4` m depending on window length), rebuilding only when the z window changes. `Viewport._buildTrailLine` and the side-elevation profile sample `trailX(z)`, `trailHeight(z)`, and `surfaceHeight(x, z)`.

(Docpass note, 2026-12-12: the strip is now `STRIP_HALF_WIDTH` 36 m either side of the shaped centre line (and `CIRCUIT_MARGIN` past a pump circuit), its heights come through `editor/shaper.js` (`createShaper`: the world's `groundHeight` plus the section's sculpt and a reshaped hill's `hillAt`); `Z_STEP` and `shapedGroundHeight` are no longer names in the code.)

Left/right matches `src/rider/physics.js` and `src/world/land.js`: travel is in `+z`, `+y` is up, and `+x` is **left** (`leftSign() === +1`). Offsets along a trail cross-section use the perpendicular `(inv, -dx * inv)` where `inv = 1 / sqrt(1 + dx^2)`, matching `land.js` `makeObstacle`.

### Section file format (v0)

Plain data only (numbers, strings, arrays), modeled on the data-only precedent of `FLOW_LIST` (`docs/features/flow-section.md`):

- Top-level keys in stable serialized order: `format`, `version`, `name`, `author`, `zone` (`{ a, b }`), `features`.
- Each feature has `id`, `kind`, `s`, optional `side` (`"left" | "right"`), and kind-specific parameters defined in `editor/schema.js` `KINDS`.
- Adding a new feature kind to the editor is a single row in `KINDS`; the toolbar kind selector, `defaults()`, `parse()`, `serialize()`, and right-hand inspector all read from that table.

### Validator rules and thresholds (`editor/validate.js`)

| Rule | Severity | Threshold & source |
| --- | --- | --- |
| `game-verdict` | error / warn | Authoritative `sectionRidable(doc)` (`src/world/sectioncheck.js`): `invalid`, `bend` (`< SECTION_RADIUS_MIN`), `slant` (`> 1.5`), `narrow` (`< 75%`), `grade` (`> SECTION_GRADE_MAX` 30%), `step` (`> STEP_MAX` 0.3 m), `tilt` (`> 0.5 m`), `sharp-bend` (`< SIGN_RADIUS` 16.5 m), `steep` (`> 14.3%`), and every `dropped` item with its `id` and `s` |
| `outside-zone` | error | `s < zone.a` or `s > zone.b` |
| `near-zone-end` | warn | `< SECTION_MARGIN` (15 m in trail parameter z, `src/world/sections.js`) |
| `feature-spacing` | warn | `< KICKER_LENGTH` (4.6 m, `src/world/land.js` `SECTION_BUILDS.kicker.length`) |
| `real-overlap` | warn | overlaps physical real feature `[s0 - 2, s1 + 2]` |
| `berm-limits` | error | `height > FLOW_BERM` (1.4 m, `land.js`) or `length < 2 * max(BERM_RAMP_MIN, height / BERM_RATE)` (`SECTION_BUILDS.berm`) |
| `solid-clearance` | error / warn | boulder/sign `< JUMP_IN` (0.9 m, `bermjumps.js`) is error; boulder `< LANDMARK_CLEAR` (3 m, `land.js`) is warn |
| `skill-centerline` | error | `seesaw`/`beam`/`log` with `|offset| > 0.25 m` |
| `drop-height` | warn | `drop.height > DROP_HEIGHT` (0.8 m, `SECTION_BUILDS.drop.height[1]`; game clamps above 0.8 m) |
| `steep-grade` | warn | shaped tread grade `> SECTION_GRADE_WARN` (14.3%, `sectioncheck.js`) |
| `sharp-bend-unsigned` | warn | shaped bend tighter than `SIGN_RADIUS` (16.5 m, `land.js`) with no real or section sign ahead (`SIGN_LEAD = 30 m`) |

## Riding a section in the game (2026-12-02)

The owner: "What about making a trail editor that i could actually make some of these sections myself?" The
game can now ride what the editor writes. The contract for whoever works on the editor is
`docs/handoff/editor-section-contract.md`; this is how the game side is built.

- **Launch**: `/?section=draft` reads `localStorage['tf-editor-draft']`; `/?section=<url>` fetches a `.json`.
  `src/sectionload.js` `loadSection()` runs at the top of `main.js`, right after `setCourse`, before anything
  samples the world. A missing or broken document is a red line on the page and the normal game. The
  ride starts `LEAD` 80 m of trail before the zone, slid back off a skills feature, ford or the like as a
  Start at checkpoint is (`checkpoints.js` `clearBefore`; `?z=` and `?start=` win). Segment times are
  kept as on any ride but never saved as records while a section is laid. The build line on the title
  screen names the section; `window.__tf.section` has the report.
- **One format, in src**: `src/world/sections.js` (no imports) holds the format, the kinds table, the
  sculpt limits, `parseSection` / `serializeSection`, `zoneFade`, `evalLocalBells`, `compileSection`.
  `editor/schema.js` and `editor/shaper.js` re-export from it. The game never imports from `editor/`
  (a test greps for it).
- **An overlay, not a rebuild** (`land.js` "Sections", `setSection(doc)`). The base world's functions are
  untouched; the names everyone imports (`trailX`, `groundHeight`, `surfaceHeight`, `trailObstacles`,
  `trailBerms`, `trailDrops`, `nearestTrail`, 21 in all) are wrappers that return the base value when no
  section is laid, and the same functions are also exported as `baseTrailX`, `baseGroundHeight`, ... .
  Everything that PICKS where things stand (`skillplan.js`, `brushplan.js`, `slowplan.js`, `bermjumps.js`,
  `burnplan.js`, `vistaplan.js`, the animals' cells and the traffic's posts) reads the `base*` names, so a
  section cannot move a picker's choice, in the zone or after it. Why not suppress what is in the zone,
  as a flow section does: the pickers slide and renumber under each other's keep-offs, so removing one
  thing changes the trail kilometres further on, and "nothing changes outside the zone" could not hold.
- **Curve** is a shear: the ground at (x, z) is the base ground at (x - shift(z) * w, z), w = 1 within
  10 m of the trail and 0 beyond `shiftOut` (wider for a larger shift, so it never folds). `trailPoint(s, d)`
  is the inverse of `nearestTrail`. **Height** lifts the tread whole and tapers to 22 m. **Terrain** mounds
  are raised cosines beside the trail. Authored **kickers and drops** are the profile's own shapes, **berms**
  the trail's own wall (`BERM_RAMP_MIN`, `BERM_RATE`), **rocks and roots** the trail's own obstacles.
- **Dropped, never forced**: a point or feature that would meet something of the world's own (water, a
  cabin, a bridge, a landmark, a steep, ruts, a skills feature, a sign, the trail's own berm or
  kicker) is left out and reported with its reason (`report.dropped`); a zone is refused only before
  z 140 or outside 40 to 3000 m. Mountains, the Sidewinder, water and bridges are never modified.
  `sectionBlockers(lo, hi)` lists what is in the way. See "What blocks a sculpt" below for the numbers.
- **Animals and traffic** are placed on the base world, so none appear within 30 m of a curved stretch
  (`sectionCurved`).
- **`sectionRidable(doc)`** (`src/world/sectioncheck.js`) lays a document, measures the line and surface
  and returns `{ ok, reasons, report, stats }`: errors for a bend under 7 m, a line over 56 degrees across the
  route, a tread sheared under 75%, a grade over 30%, a step over `STEP_MAX`, a tipped tread; warnings for a
  sharp bend with no sign, a steep grade, and each dropped item.
- **One section per page / process**: `land.js` itself can swap sections at any time, but physics keeps
  the bends it sampled and the terrain its tiles, so the game loads a section at boot only and the ride
  tests run each document in a child process (`tools/section_check.mjs <file> --ride`).
- **Tests** (`tests/sections.test.mjs`, 15; the list below is the first 12, the rest are under "Timber, boulders, ruts"): the format and the no-import rule; with no section every
  wrapped name equals its base; with / without in child processes (`tests/sections-world.mjs`: the world
  outside the zone, the base world everywhere and every `trail*` list hash the same, section laid first or
  after sampling); the shear's round trip; no step on and across the tread; each built kind; refusals and
  drops; `sectionRidable` on an unsafe curve; the launch contract with a fake storage and fetch; and the
  sample plus two fixtures (`tests/fixtures/section-*.json`: a 10.4 m bend with a 26% hill, a mound and a
  kicker; a rock, root, kicker, berm, drop and hill) ridden end to end at 13 mph by the autopilot, twice,
  bit for bit the same.
- **Cost**: `dist/assets/app.js` grows by about 30 KB (1,279,450 to 1,309,313 bytes); with no `?section=`
  each wrapped call costs one comparison.
- **Not verified**: how a sheared tread, an authored berm or a mound looks up close (one software-GL boot
  was looked at: the title screen with a section laid); frame rate; the editor's own preview against the
  game's ground on a curved stretch.

## Timber, boulders, ruts (2026-12-03)

The owner placed two seesaws in a row in the editor and wanted to ride them; the game dropped them. Now every
kind but `sign` is built. Each is the trail's own thing with one definition, kept in the section (`SEC` in
`land.js`) and never in a list a picker reads, so the world outside the zone is still the same bytes
(`tests/sections-world.mjs` hashes it with these laid, and the pickers' lists in `skillplan.js` / `slowplan.js` too).

- **seesaw, beam, log** are `skillplan.js` records (`skillRecord`: the same `SPECS`, deck, walls, `seesawSlope`,
  `skills.js` picture and pegs). `beam` is the game's `skinny`, `log` its log ride. **They are built at the game's
  own length** (`SECTION_BUILDS.seesaw.L` and so on, read from `SPECS`, never a number here), so a `length` in an
  older document is ignored and `SECTION_KINDS` no longer offers one. A seesaw is built at its plank's length, `SEESAW_L` 6.6 m (profile `seesawBuilt`;
  the trail's own are picked by a 6 m footprint and lengthened, `lengthen()`): `skillSpec` / `skillRecord` give the built length. `land.js` fits the timber's straight line
  to the SECTION's trail (so it follows a curve and stands on a lifted hill) and lays the deck in its own
  `surfaceHeight` wrapper (`skillDeck`); the base surface never has it. Two in a row need `SECTION_TIMBER_GAP`
  3 m between the end of one and the start of the next. The trail's own rocks and roots under one and on its
  way in are not laid (`SEC.hide`). Dropped, with a reason, where: something of the world's own stands (below),
  a kicker of the trail's own is under it or just before it, a ledge, a berm (base or the section's), the tread
  bends more than `SECTION_TIMBER_STRAY` 0.6 m off the straight timber, the grade is over 12%, or the ground
  is not even enough for the ends to come up out of it (no step). Friends ride round (`skillNear` knows the
  section's, the nearest of several); plants keep the lanes clear (`skillDistance`); animals and posts placed
  on the base world are left out where one stands (`sectionSolid`); planks sound as planks (`onDeck` wrapper).
- **boulder** is `slowplan.js`'s record (`sectionRocks()`, read by `boulderCollide`, `boulderCollideAbove`,
  `rockDistance`; drawn by `groundcover.js` with the gardens'). `size` is its radius (0.35 to 1.2 m), `offset`
  0.5 to 5 m to `side`. It may stand in the tread if it leaves a line `SECTION_BUILDS.boulder.line` 1.1 m wide
  within 1.6 m of the centre line; a friend rides round it (`sectionRockNear`, `buddy.js`). Its crown is on
  the section's ground (`top`), so a leaning body is held against what is drawn.
- **ruts** are a rut section's grooves (`rutGrooves`, the pattern picked by the spot; `rutOf` is `rutAt` for
  one record) over `length` 10 to 60 m of trail about `s`, added in the `surfaceHeight` / `rutHeight` /
  `rutAhead` wrappers, drawn by `world/ruts.js` (`sectionRuts()`). The physics is the trail's own: riding in a
  groove over 15 mph or across one over 10.7 mph is a fall; friends slow (`rutSpeed`).
- **sign** is still not built (`SECTION_UNBUILT`): the sign atlas is full ("the atlas does not grow") and free
  text needs a texture and a panel geometry of its own.
- Not done: the passers-by's lanes do not go round a boulder in the tread (they are not solid; one would be
  seen riding through it); segment timing and Start at do not know a section's ruts.
- Tests: `tests/sections.test.mjs` "timber", "ruts", "the ground is shaped wherever nothing is really in the
  way"; fixtures `tests/fixtures/section-timber.json` (two seesaws 11 m apart, a boulder in the tread, a beam on
  a lifted hill, a boulder beside the trail, a log) and `section-ruts.json`, each ridden end to end by the
  autopilot twice (`tools/section_check.mjs --ride`, which now prints which timber the wheel was on and whether
  it was in ruts; `--mph=7` for the ruts).

## What blocks a sculpt (2026-12-03)

Until this change a place blocked a whole stretch: a great lake 266 m either way of its middle (trail 3374 to
3906 for the one at 3640), a lake, river, stream or cabin its whole level tread, a landmark its whole reach
(up to 215 m). The owner could not shape the ground "more than 100 m past the visible shoreline". Now those
are looked for **where they are** (`secClear` in `land.js`): at every 2 m of trail, how far from the centre
line the nearest water (within 3 m), cabin or its yard (9 m), landmark pad or solid (8 m) or great-lake dock,
bench or rack stands, out to 80 m. A height point is refused only where the band it lifts (22 m either side)
reaches one, a curve where the band it shears does (32 m and more), a mound by its own circle, a tread feature
within 3 m. A tread feature is also no longer refused wherever the trail's own random features are held off
(`ordinary(s) < 1`, which was every place's level tread): only where something is. Mountains, the Sidewinder,
bridges, pump tracks, steeps, ruts, brush, gardens, splits, fords, skills features and signs block as before
(their records are in base coordinates, or their ground is not a function of the distance from the trail).

Measured from z 1000 to 16000, a point every 10 m (1501 spots; curve 3 m / 12 m span, height 1 m / 12 m span):

| | before | after |
| --- | --- | --- |
| curve point accepted | 3 | 131 |
| height point accepted | 10 | 198 |
| rock / root | 198 | 361 |
| kicker | 76 | 215 |
| drop | 18 | 118 |
| berm | 81 | 78 |
| seesaw / beam / log | 0 | 166 / 119 / 123 |
| boulder (in the tread) | 0 | 393 |
| ruts (25 m) | 0 | 183 |

In the zone 3790 to 3960 a height point is taken from 3760 to 3930 and a curve from 3780 to 3910 (before: 3920
to 3940 and nowhere). Checked at every accepted spot with a point both ways (`sectionRidable`): no step, no
tipped tread; the changed ground is never nearer than 2.3 m to water, 7 m to a cabin's middle, 8.7 m to a landmark.

What still blocks most of the trail is the world's own features (in this order: mountains, steep drops, trail
splits, brush runs, the Sidewinder, pump tracks, the trail's own berms for a curve, rut sections, bridges).

**Clearing a zone is still not built**, and should not be as "remove what is in the zone": the pickers number
and space themselves off each other (a skills feature is `SKILL_SPACING` after the last, a rut section 450 m
after the last, the kinds come round by count), so taking one out moves the ones after it for kilometres. The
safe shape is the grand hills' own: the picker still counts the feature (a phantom), and the wrappers hide it
inside the zone. That works for what is LAID OVER the ground (skills features, a rut section's grooves, rocks,
roots, signs, berm jumps, a boulder garden or split if its lane and its sign go too): each needs its hide in
every reader (surface, collisions, drawing, friends, traffic, segments, checkpoints), about a day per kind with
tests. It does not work for what is IN the ground or the line (mountains, the Sidewinder, lakes and water,
bridges, pump tracks, flow sections, grand hills, steep drops and long steeps, the trail's own berms and bends):
those are `groundHeight` and `trailX` themselves, and hiding them means a second world function. The other
route is a blank course (`?course=`) to author on, which costs nothing in the main game.
(2026-12-10: a grand hill can now be RESHAPED, not cleared: "Reshaping a grand hill" below.)

## Trees (2026-12-03)

The owner: "Can I place trees as well?" Kind `tree` (`SECTION_KINDS`): `species` pine / oak / ash / aspen / bush (the
forest's own prototypes; the variant, e.g. `pineA`, is picked from a hash of the spot), `side`, `offset` 1.5 to 30 m,
`size` 0.6 to 1.6, `yaw` 0 to 360 deg. Built in `land.js` `setSection` (`SECTION_BUILDS.tree`, `S.trees`), read by
`sectionTreesIn(x0, z0, x1, z1)`; `forest.js` `_genCell` appends them to the cell's own list AFTER the forest's
crowding and thinning, so they go through the same instancing, LODs and impostors and cost one instance each (cap
200 a section). A forest tree whose trunk would stand inside a placed one (`r + 1.2 * scale`) is taken out.

- **Solid like trunks**: `Forest.collide` reads `solids` built from the cell list, so a placed tree throws a board and
  a body like any trunk. Trunk radii are a headless table (`SECTION_BUILDS.tree.trunk`, measured in the browser from
  `window.__tf.forest.protos`, times `size`): **re-measure it if `trees.js` changes**. Bushes have no trunk: soft.
  `sectionSolid` includes trunks (animals, posts, traffic keep off).
- **Dropped, with a reason**: over the cap; within the 15 m margin; the tread (a trunk must stand
  `TRAIL_HALF_WIDTH + 0.55 + 1.6 r` from the centre line, a bush `+ 0.5`, at least 1.5 m); water, a cabin, a
  landmark, a sign, a pump circuit, a skills feature, a boulder, another tree.
- **Outside the zone nothing changes**: the forest cells outside hash identically with and without (checked in
  headless Chromium: 3258 trees either way; 8 placed trees added in the zone, 1 forest bush removed under a trunk).
  `tests/sections.test.mjs` (with and without, and the trees test), fixture `tests/fixtures/section-trees.json`.
- A placed tree inside a burnt forest stays green (it has no `burnt` flag; charred order is set at buffer build).
- Not done: groundcover props can sit at a placed trunk; a crown can overhang the trail (only the trunk is kept off);
  no clearing kind and no row / cluster helper (next steps).

In the editor the Tree tool takes its side and offset from where the pointer is (click off the trail); the marker is
a green cone (a squat one for a bush); the inspector has a species picker.

## Guided placement and the Test ride gate (2026-12-03)

The owner, after a beam at 3743 (outside the zone) was dropped on the ride: "why can I not place this item. I seem
to have a hard time placing any item. If there is an issue like this, I should not be able to do a test run, it is
annoying to have to go in and then find out it is not there."

- `editor/placement.js` (pure) asks the GAME, not a copy of its rules: `placementCheck(doc, item, exclude)` lays the
  document with the candidate added (`setSection`, about 1 ms) and reads `report.dropped`, then puts back what was
  laid. `placementBand` asks along the zone (1 m steps, at most about 400 probes) and gives green / red runs;
  `nearestOk`, `bandHint` ("move it to 3812..3821 (or ...)"), `zoneToInclude`, `rideGate`.
- Placing: the band is drawn green / red beside the trail for the selected tool (with its default params), the
  cursor ring is green or red, the status bar says "here: OK, the game lays it" or why not. A refused click places
  nothing and says why, with where it would go. A drag that ends on a bad spot snaps to the nearest green within
  25 m, or goes back. Sculpt points are checked the same way. The first margin refusal adds a line explaining the
  15 m margin.
- **Test ride and Ride from here are off** while there is any error or anything the game would drop: the button's
  tooltip and a line in the validation box say what, with **Delete the dropped items** and **Ride anyway**. A
  dropped item's line says where it would go; an outside-zone one has **Extend the zone to include it**.
  (2026-12-05, the owner's screenshot: "I am getting these errors.": Apply zone 200 to 1000 on the sample left
  height points at z 3824 to 3886.) Then the owner: "Why doesn't it just remove these for this section and reload it if I go back to the other section?"
  So items outside the zone are kept but hidden (`Model.inZone()` is what the views, validation, Test ride and Save see;
  the whole document is kept under `tf-editor-doc`, the game's `tf-editor-draft` gets only the zone); setting the
  zone back brings them back. **Forget them** (`Model.removeOutside`) deletes them. `tests/editor-model.test.mjs`.
- Stale panel after deleting (the owner: "I deleted all the items and made the trail straight here"): no stale
  refresh was found (model change, `syncAll`, `validateWithVerdict`, `setIssues`; Delete the dropped items refreshes
  to RIDABLE at once, headless). The likely cause was curve points left with a small `dx`: only `dx` exactly 0 is
  ignored, and a curve at 3790 to 3960 meets the trail's own berm at 3937 and the berm jump at 3961. An emptied
  document lays nothing and rides (`tests/editor-placement.test.mjs`).
- Fixed on the way: `viewport.js` drew a right-side feature on the left (`_featureLateral` ignored `side`).

## Editing every pump circuit (2026-12-05)

The owner: "I wanted to edit the pump track circle trail near 1332m but it does not show in the editor"; "i wanted
to change the size.  I thought it would be a good use for the editor to be able to make the track as I want it.  I
want to be able to edit everything in the editor."; then "In my test rides until I save it and show it to you to make
the updates to the real one.  all pump tracks should update when I change one.  I couldn't figure out how to edit the
pump track.  I wanted to make it bigger and maybe even change the shape some." Design:
`docs/handoff/editor-world-edits.md` (phase 1, mechanism A).

**The format.** A section may carry `world: [{ id, kind: 'pumpCircuit', op: 'edit', scope: 'all', params }]`
(`src/world/sections.js` `WORLD_KINDS`, checked by `parseSection`). One entry edits EVERY pump track's circuit along
the whole trail, not only in the zone; it is not hidden by the zone (`Model.inZone` keeps it) and Save writes it.
Params, each optional (absent: the world's own): `radius` 5 to 14 m (14; 7 until 2026-12-05), `taper` -7 to 7 m (0: the second turn that
much smaller, an egg; the second turn is kept 4 to 14 m), `straight` 12 to 44 m (36; was 21), `rollers` 1 to 6 a straight
(3), `rollerHeight` 0.2 to 0.6 m (0.52; was 0.4), `berm` 0.6 to 1.4 m (1.3; was 1.0). No freeform outline.

**The game (mechanism A, a record swap).** `land.js` keeps the base world and a circuit record carries its own
dims (`circuitDims`: `c.R`, `c.R2`, `c.straight`, `c.rollers`, `c.rollerH`, `c.berm`, `c.ramp`, `c.lap`, `c.span1/2`,
`c.half`); every reader takes them from the record, never from the constants. `setSection` builds `SEC.W =
circuitEdit(dims)` and the section wrappers pass it as the last argument `W` of `groundHeight`, `surfaceHeight`,
`treeDensity`, `openness`, `pumpOpen`, `dirtDistance`, `pumpCircuitAt` (nested calls never pass it, so the base
memos stay clean). `circuitEdit` sites the edited loop at each pump track (`siteCircuit(p, dims, edit)`: on the
ground with the world's own loop taken out, the base side only, the forward offsets `CIRC_FWD_MORE` (now one table, `CIRC_FWD`), clear of water,
cabins and landmarks; its spur meets the near straight in the trough whose angle to the straight is nearest 0.65 rad,
never squarer than 0.87 and never in a turn's wall), cached in `EDIT_SITES` by dims and track. Where it does not fit
that track keeps the world's own loop, and `report.world` says which and why (`{ fit, of, sites: [{ k, a, fits, why,
lap }] }`). With no `world` entry (or one equal to the world's own) nothing changes: `tests/worldedit-hash.mjs` pins
the ground and the records. The skills planner reads the base (`baseTrailPumps`, `basePumpCircuitAt`).

**The verdict** (`sectioncheck.js` `worldReasons`, on every edited circuit, z 0 to `WORLD_EDIT_RANGE` 31200):
warnings `world-fit` (tracks that keep the world's own), `world-tight` (a turn under 7 m), `world-hop` (rollers
under 5 m apart or a crest taken over 7 m/s), `world-stall` (turns of 10 m or more, or rollers over 9 m apart:
pumping alone will not carry a rider round), `world-cut`, `world-wall`; errors `world-step` (round the lap at
±1 m every 0.2 m, across it ±9 m every 2 m, along the spur) and `world-trail` (the trail's tread moved over
`WORLD_TREAD_KEEP` 0.045 m). An error turns Test ride off as any other.

**Measured** (z 0 to 31200, 7 pump tracks): radius / taper / straight / rollers 10/0/30/4, 10/0/36/5, 14/0/21/3,
14/0/30/4, 7/0/42/6, 7/0/44/6, 10/4/30/4 (egg), 7/-4/30/4 and 5/0/12/2 fit 7 of 7; 12/6/30/4 fits 6 of 7 (z 26258
keeps its own); 14/0/44/6 fits none (no room beside the trail). Laps at lean 0.2 (`tools/section_check.mjs --lap`):
10/30/4 16.1 s, 0.62 m off the line at most, no air; 14/30/4 19.7 s; the egg 12/5/28/4 (roller 0.44 m) 15.6 s,
1.12 m off, 1.3 s of air in all. The tread of the trail moves 3.2 cm at most.

**The editor.** `editor/world.js` `layWorldEdits(doc.world)` lays an otherwise empty section (one with nothing in its
zone leaves the world bit for bit as it is) so everything the editor reads from land.js shows the edit; the placement
probes and the verdict lay their own documents and put it back. `pumpCircuits` reads every number from the record
(`c.lap`, the turns from `c.span1`, the rollers from `c.straight / c.rollers`, `edited`). Click the loop (a 4 m band
along the lap, or its label), or its row in Real trail ("Click the loop to edit it"), to select every pump circuit:
the inspector has a slider and number per param (live preview while dragging, laid once a frame; one undo step when
let go), the fit ("Fits at 7 of 7 pump tracks · lap 123 m (the world's own: 86 m)", and each track that keeps its own,
with why), the game's `world-*` reasons, Frame and **Reset to the world's own**. Two white handles on the loop: the far
end of a turn (drag along the loop's axis: the straights) and the middle of the far straight (drag across: the turns'
radius, the taper kept). `Model.setWorldParams` / `resetWorld` are snapshot commands on `doc.world` (clamped to the
table's ranges and steps; params equal to the world's own are left out, an entry with none is removed). Delete does
nothing to the world's own. `window.__editor` = `{ model, viewport, panels }` for headless checks.

Tests: `tests/worldedit.test.mjs` (format, the un-edited pin, `sections-world` outside the zone, the tread, clear
and spur, the verdict, the fit fallback, rides), `tests/editor-model.test.mjs` (world undo / redo / reset, kept by
`inZone`), `tests/editor-world.test.mjs` (`layWorldEdits`, the drawn line on the edited centre line, the world bit for
bit after). Screenshots (2026-12-05, Playwright, software GL): the editor with the loop selected, enlarged by the
sliders and by the handles; the game at `/?section=/tests/fixtures/section-pump.json` (radius 10, straights 30, 4
rollers) and `section-pump-egg.json`, the loop seen from above. Not checked: the feel of a lap on a real device.

**The owner's size became the world's own** (2026-12-05: "so if I give you this, can you make the pump tracks this
big?", with a section whose only entry was radius 14, straight 36, rollerHeight 0.52, berm 1.3). The game side and
the numbers: `docs/features/berms-pump-tracks.md` "The circuit at the owner's size". For the editor: `WORLD_KINDS`
defaults are now 14 / 0 / 36 / 3 / 0.52 / 1.3, so the sliders open there, "Reset to the world's own" and params left
out mean the new size, and the owner's own file is no edit at all (`same`; `section_check` says ridable, nothing laid).
The world's own at s 13778 has 34 m straights (no room for 36): an edit equal to the defaults leaves it so; any other
edit that does not fit there leaves that one. The fit line's "(the world's own: N m)" reads `CIRCUIT_LAP` (160).
`world-cut` warns over 6.5 m (the world's worst is now 6.0, at z 20018); `world-tight` still warns under 7 m and
`world-hop` from crests that throw a board under 7 m/s (the world's: 12 m apart, 0.52 m, 24 mph); `world-stall` now
fires for any edit that keeps the 14 m turns. Tests whose edits meant "a small change" now name the old numbers
(`tests/worldedit.test.mjs`: `{ straight: 21, rollers: 5 }` for a hop, `{ radius: 8, straight: 21, rollerHeight: 0.4
}` for nothing to say). The measured table above was taken against the 7 m world (rollerHeight 0.4 and berm 1.0 when
left out); with the new defaults an edit that leaves them out gets 0.52 m rollers and 1.3 m walls.

## What is missing (out of scope for v0)

- **A cleared zone**: see "What blocks a sculpt": a section is laid over the generated trail and whatever meets the world's own is dropped.
- **Signs in the game**: `sign` is in the editor but not built (the sign atlas is full).
- **Centre line and height-profile drawing**: v0 places features along the existing generated trail only.
- **Production build**: `/editor/` is dev-server only (`vite.config.js` is untouched so `dist/assets/app.js` stays identical).
- **Game-accurate 3D feature meshes**: section features are rendered as distinct schematic primitives rather than the game's scanned props/terrain deformation.
- **Ride-it launcher, touch support, multi-select, and box-select**.

## Verified & not verified

- **Verified in headless Google Chrome (1440×900, via CDP against `npm run dev` at `http://localhost:5173/editor/`)**: 3D terrain mesh & centre line rendering, top-down toggle (`T`) with left-side (`+x`) berm orientation visually confirmed, frame (`F`), click-to-place (`Rock`), dragging a marker along the trail snapped to 0.5 m, arrow nudge (+0.5 m), Undo/Redo, Validator error panel + click-to-select, Save `.json`, `localStorage` draft persistence across reload, Load JSON error banner on invalid files and clean reload of `sample-section.json`, zero console/page errors.
- **Not verified**: hardware GPU frame rate under very large z windows (> 2 km), manual OrbitControls mouse feel, and Firefox testing (owner confirmed it loads in Safari).

## Origin (moved from CLAUDE.md)

    Kinds built: curve, height, terrain, rock, root, kicker, drop, berm, seesaw (6.6 m), beam, log, boulder, ruts; `sign` dropped (atlas full). Water, cabins and landmarks block a sculpt only where they stand (`secClear`), never a whole place.

## Rules that must not break (moved from CLAUDE.md)

Must not break: the game never imports `editor/`; no section = the base world, nothing changes outside the zone; pickers read `base*` names; what meets the world's own is dropped, with a reason; no step.

Original CLAUDE.md text, before the 2026-12-03 trim (`;the rest in the write-up` boilerplate dropped everywhere):

```
Must not break: the game never imports `editor/`; no section = the base world; what meets the world's own is dropped, with a reason; no step; the rest in the write-up.
```

## The CLAUDE.md entry in full

Moved here word for word on 2026-12-03 to make room in CLAUDE.md (the owner's quotes stay there too).

Trees (the owner: "Can I place trees as well?"): kind tree, the forest's own, solid trunks, cap 200 (`sectionTreesIn`, `forest.js`). Placing asks the game (`editor/placement.js`); Test ride is off while anything is dropped (the owner: "I should not be able to do a test run"), Ride anyway overrides. Must not break: placed trees are added after the forest's crowding; outside the zone the forest is bit for bit the same.

The whole entry as it stood before the pump circuits were added (2026-12-05), moved here word for word to make room (the owner's quotes stay in CLAUDE.md):

(the owner: "What about making a trail editor that i could actually make some of these sections myself?"; "I was thinking i could edit on a desktop with a mouse and keyboard to make it easier. It could be in the same repo i suppose and just live at /editor? I just consider this a prototype that we may not keep so i do not want to screw anything up on the main game.") `editor/` writes a section's JSON; `/?section=draft` (or `=<url>`) rides it. `world/sections.js`, `land.js` "Sections" (`setSection`, an overlay), `sectioncheck.js`, `sectionload.js`; `tests/sections.test.mjs`.
Must not break: the game never imports `editor/`; no section = the base world; no step.
Then (2026-12-03): "I think you are underestimating how steep a hill a onewheel can climb. I just got up this steep! It took some side to side slow turns, but that is what we do in real life. Make 16 the max height before giving a warning and know that for yourself. When I had said STEEP, I meant this!"; then "Check that, make it 18!  I just got up an 18 with enough speed!": `SECTION_GRADE_WARN` 1.07 (18 m over 30 m), `MAX` 1.5.
Trees (the owner: "Can I place trees as well?"): `sectionTreesIn`, cap 200. Test ride is off while anything is dropped (the owner: "I should not be able to do a test run"), Ride anyway overrides. Must not break: placed trees are added after the forest's crowding; outside the zone the forest is bit for bit the same.

## As CLAUDE.md had it before the docs review (2026-12-05, verbatim)

Lines shortened, regrouped or corrected in CLAUDE.md on 2026-12-05 (every owner quote stays there), as they stood.

From "Trail editor sections":

```text
(the owner: "What about making a trail editor that i could actually make some of these sections myself?"; "I was thinking i could edit on a desktop with a mouse and keyboard to make it easier. It could be in the same repo i suppose and just live at /editor? I just consider this a prototype that we may not keep so i do not want to screw anything up on the main game.") `/?section=draft` rides it; `tests/sections.test.mjs`.
Trees (the owner: "Can I place trees as well?"). Test ride off while anything is dropped (the owner: "I should not be able to do a test run").
Pump circuits (the owner: "i wanted to change the size.  I thought it would be a good use for the editor to be able to make the track as I want it.  I want to be able to edit everything in the editor."; "In my test rides until I save it and show it to you to make the updates to the real one.  all pump tracks should update when I change one.  I couldn't figure out how to edit the pump track.  I wanted to make it bigger and maybe even change the shape some."): `world` edits all; `tests/worldedit.test.mjs`.
```

## Reshaping a grand hill (2026-12-10)

The owner: "I want to be able to make the adjustments in the editor, test ride it and then give you the new
values though.  That is what the editor is for". Before this, every sculpt near a grand hill was refused ("its
30 m either way would lift the grand hill at 6706") and the hill itself could not be touched.

**In the editor.** Real trail lists "Grand hill (52 m drop, 26% face)"; click it. The inspector ("Grand hill at
6706 (slot 13)") has a slider per number, each captioned with its land.js name, a summary (drop, length, steepest
over 4 m, the plunge, air from what speed, run-out, grooves, each "was" the world's own), the verdict, **Frame**
(a low side view), **Reset to the world's own**, **Ride this hill** (from 80 m before the crest; off while the
verdict has an error) and **Copy values for Claude**: a text block with the hill's slot and z, every changed
number as `land.js name: old -> new` (the shared ones marked "shared by both hills today"), what it comes to, the
verdict, and the section entry as JSON. Sliders preview live in 3D and in the profile (the world's own line
dashed, the hill's zone shaded, dashed lip and foot). A refused sculpt over a hill says where to go instead.

**The numbers** (`WORLD_KINDS.grandHill`, scope `one`, target `k` = the place slot; each param's `code` is its
land.js name; defaults are the world's own, read by `grandHillDefaults(k)`):

| param | land.js | default | range |
| --- | --- | --- | --- |
| `grade` face grade | `HILL_LIST[k].grade` | 0.54 (k 13), 0.26 (k 61) | 0.1 to 1.5 |
| `face` lip to foot, m of z | `HILL_LIST[k].face` | 141 (k 13), 188 (k 61) | 100 to 260 |
| `plunge` grade at the top | `HILL_LIST[13].shape.plunge` / `HILL_PLUNGE` | 0.76 (k 13), 0.48 (k 61) | 0.2 to 1.5 |
| `plungeHold` m the plunge is held | `HILL_PLUNGE_HOLD` | 10 (both) | 0 to 80 |
| `lipR` roll-over radius | `HILL_LIST[13].shape.lipR` / `HILL_LIP_R` | 16 (k 13), 25 (k 61) | 5 to 80 |
| `midR` plunge-to-face radius | `HILL_LIST[13].shape.midR` / `HILL_MID_R` | 48 (k 13), 40 (k 61) | 5 to 150 |
| `outR` foot radius | `HILL_LIST[13].shape.outR` / `HILL_OUT_R` | 49 (k 13), 60 (k 61) | 10 to 200 |

A row's `shape` overrides the shared constants for that hill (`hillParamCode(k, q)` names where each lives; the
inspector's captions and the copied text use it). Hill 13's are the owner's, tested here and baked in on 2026-12-10
("Here are the settings i just tested"; `tests/fixtures/section-grandhill-owner.json`, now an edit equal to the
world's own: `docs/features/grand-hills.md`). Read only, from them: the drop `h`, the length, the plunge's fall, the
fall beyond. The world's own hill 13: 71.0 m over 142 m of trail, steepest 76%, plunge 32.7 m falling 19.2 m, air
from 28 mph, run-out 157 m, 6 grooves (until 2026-12-10: 52.1 m over 197 m, 48%, 30.8 m falling 11.0, 35 mph, 102 m, 7).

**How (why not an overlay).** A grand hill's fall is in `datum(z)`, so everything past it lies lower, and its
`face` moves the meander's end and so the line: not something a wrapper over `base*` can add. So the edit is
laid like `setCourse` / `setGrandHills`, before anything samples the world: `setGrandHillEdits(list)` (land.js)
swaps the numbers `hillParams(def)` reads, and throws once a cache is filled. The game's `?section=` load
(`sectionload.js`) and `tools/section_check.mjs` call it with `hillEditsOf(doc)` before `sectionRidable`. The
editor, which has sampled its world, never lays it: it previews with the pure, uncached `grandHillPreview(k,
params)` and `grandHillDelta(list)` (the D table's difference in the zone and the change of fall past it, added
in `editor/shaper.js`); against the laid world it is 5 mm off at worst, 2 cm on the tread with a face change.
`buildGrandHill` / `makeHillLine` are the old bodies with the numbers passed in, so no edit is bit for bit the
world. Pickers read places and counts, which do not change, so the phantoms and every list stay where they are.

**The verdict** comes from the hill's own profile (`sectioncheck.js` `hillReasons`), since once laid the base
IS the edited hill: `hill-shape` (error: plunge under the face grade, or the parts do not fit the face),
`hill-runout` (error: under `HILL_RUNOUT_MIN` 50 m of flat past the foot before the next place), `hill-grade`
(error over `SECTION_GRADE_MAX` 1.5) or `hill-steep` (warn over `SECTION_GRADE_WARN` 1.07), `hill-step` (error:
over `STEP_MAX` in 0.25 m, about grade 1.2), `hill-air` (warn: the lip throws you under 20 mph), `hill-ruts`
(warn: no grooves). One edit per hill; a hill edit is not tied to the zone.

**Measured** (`section_check --ride`), against hill 13 as it was until 2026-12-10 (0.26 / 196 / 0.48): the fixture (grade 0.34, plunge 0.7, hold 14) 71.4 m drop, steepest 70%,
ridden through at 16.6 mph (against the owner's hill 13 since, the same fixture is gentler: 53.7 m, through at 16.6 mph; the owner's
own file: 71.0 m, through at 17.6 mph, no warnings); 0.5 / 0.9 97.1 m, through; 0.8 / 1.1 / lipR 15 warns `hill-steep`, 139 m, through;
face 230 81.5 m, through; 0.6 / 0.5 `hill-shape`; face 260 `hill-runout` (248 is the most for hill 13); 1.3 / 1.4
`hill-step`. With the fixture the world is unchanged up to z 6700, x everywhere, and past z 7026 every height
is one constant (the change of fall); hill 61 and every placement list are the same. A new `face` (the foot moves) keeps
the line and every list outside the zone too, and the land off the tread past it one constant lower; the tread
itself is up to 10.5 cm off that constant (face 120; 1.9 cm at 248) for the first 400 m of the mountain after
hill 13, which starts from the tread at its foot. Smooth, no step, and not in the editor's preview. (From the owner's
hill 13, face 141: 2.2 cm at face 120, 6.6 at 248, 10.7 at 230; the preview is off the laid tread by up to 11.2 cm at
z 7024, the zone's last metres, for face 230, 5.9 cm for 175.)

Tests: `tests/hilledit.test.mjs` (harness `tests/hilledit-world.mjs`, fixture
`tests/fixtures/section-grandhill.json`). Checked end to end in headless Chromium: two sliders moved in the
inspector, **Ride this hill** and **Test ride** each wrote the draft and opened `/?section=draft&z=6626`, which
loaded with "grand hill 13 reshaped (76.9 m drop)" and no page errors; the copied text matched the sliders. Not
verified: the feel of a reshaped hill, frame rate and the phone (no GPU).

## A section made permanent: the owner's hill (2026-12-17)

The owner: "i want to add this hill here like this", with a section whose only new thing was a height point (11.75 m at
s 1809.5, span 30). It is laid on every ordinary ride as a built-in section (`sectionload.js` `OWNER_HILL`,
`layOwnerHill`, land.js `setSection(doc, { builtin: true })`, `editorSection()`); `?section=` replaces it for that ride.
The editor does not draw it. Details: `docs/features/owner-hill.md`.

## From CLAUDE.md, Features (moved 2026-12-21, verbatim)

### Trail editor sections
(the owner: "What about making a trail editor that i could actually make some of these sections myself?"; "I was thinking i could edit on a desktop with a mouse and keyboard to make it easier. It could be in the same repo i suppose and just live at /editor? I just consider this a prototype that we may not keep so i do not want to screw anything up on the main game.") `/?section=draft` rides it; `sections.test`.
Then (2026-12-03): "I think you are underestimating how steep a hill a onewheel can climb. I just got up this steep! It took some side to side slow turns, but that is what we do in real life. Make 16 the max height before giving a warning and know that for yourself. When I had said STEEP, I meant this!"; then "Check that, make it 18!  I just got up an 18 with enough speed!": `SECTION_GRADE_WARN` 1.07.
Trees (the owner: "Can I place trees as well?"). Test ride off while anything is dropped (the owner: "I should not be able to do a test run").
Pump circuits (the owner: "i wanted to change the size.  I thought it would be a good use for the editor to be able to make the track as I want it.  I want to be able to edit everything in the editor."; "In my test rides until I save it and show it to you to make the updates to the real one.  all pump tracks should update when I change one.  I couldn't figure out how to edit the pump track.  I wanted to make it bigger and maybe even change the shape some."): `worldedit.test`.
Grand hills (the owner: "I want to be able to make the adjustments in the editor, test ride it and then give you the new values though.  That is what the editor is for"): `grandHill` edits, laid before sampling (`setGrandHillEdits`); "Copy values for Claude"; `hilledit.test`.
Details: `editor.md`.
