# The Workshop and board colours

The full text, moved verbatim from CLAUDE.md ("How the owner works", Decisions already made). The owner's decision and quotes also stay in CLAUDE.md, which wins if the two ever disagree. Paths are from the repository root.

  - **Rail guards are coloured per character** (the owner: "have the different riders have different coloured rail guards"): `GUARD_COLORS` (now in `boardstyle.js`, re-exported by `rider/board.js`) / `setGuardColor(board, name)` (own `guardMat`, applied by `friends.js` `set`; the player's board goes through the Workshop style below). Not checked close up: from the chase camera the rails are a thin strip.
  - **The Workshop** (the owner: "Add a workshop from main menu where you can customize your board
    by picking the color of your railguards and bumpers for now. It should be it's own screen with
    the board up on a workbench in the resting position"). A **Workshop** button (title screen header) opens
    its own screen (`src/workshop.js`, state `'workshop'` in `main.js`, also reachable from pause;
    Back, Esc, P or gamepad B / Start return to where it came from; Enter / Space do nothing there;
    a controller moves a focus ring over the swatches, Reset and Back with the D-pad or left stick, A picks,
    the right stick looks round and LT / RT zoom: `docs/features/controller.md`).
    Its own scene and camera on the same renderer, drawn straight to the canvas (no post, no
    MSAA: edges are a little jagged): a plank-top bench on a steel frame, pegboard with hung
    tools, a hanging shop lamp (the only shadow-casting light, a spot, so the globally patched
    directional-shadow chunk is not involved), all built in code and merged by material
    (`mergeStatic`): 49 draw calls and 18k triangles a frame with its shadow pass (41 and 25k since the board model, `board-model.md`). While it is
    open the ride is neither stepped nor drawn; the scene is built at idle while the title screen is up (or at the latest on first open) and kept.
    The board is a separate high-detail `makeBoard({ detail: 'hero' })` (the owner: "I think for the board couldn't you have one with more triangle in the workshop than what we see when riding?"; see `board-model.md`, The hero board), built at idle while the title screen is up (`prebuildStep()`), resting **tail down**: `restAngle()` tips it about the
    axle (the round tyre stays on the bench) until the frame first touches; it is the bumper that
    touches, at 0.357 rad (20 degrees; 0.313 before the board model of `board-model.md`). The view swings slowly until the player drags it (yaw
    within +-1.2 rad of the front, the wall is behind). Pinch (two fingers) or a mouse wheel zooms in to
    40% of the standing-back distance (`ZOOM_MIN`; about 0.56 m: the wheel fills the view), reset on each open. The panel sits on the right and
    the camera's view offset centres the board in what is left.
    Choices: rail guards **Rider** (the character's own colour, follows a rider change) or one
    of 12 palette colours; bumpers one of the same 12, black by default. `src/boardstyle.js` (no
    three.js, no DOM; `tests/boardstyle.test.mjs`) holds the palette, defaults, parsing and
    `railColor(style, rider)` / `bumperColor(style)`; the style is saved as JSON in `tf-board`
    (anything unknown falls back part by part). Only the player's board takes it
    (`applyBoardStyle()` in `main.js`, called by `setRider`); friends keep their character
    colours and black bumpers. The bumpers are their own mesh and material (`bumperMat`,
    `setBoardColors(board, rail, bumper)` (the bumper colour covers the end caps AND the housing under each footpad)): +1 draw call per board, +1 more for the player's
    in the shadow pass (+4 with two friends, measured). Touch dragging and phone frame rate in
    the workshop were not checked (software GL only).

## Why (docpass, 2026-12-12: the owner's intent, what was tried, the reasons for the numbers)

- **The owner's intent**: the Workshop (CLAUDE.md "The Workshop" quote); board tuning (the pushback warning off switch, the owner's idea); board sensitivity ("I ask because the controller is being weird and i think it is because of that.   We could add a board sensitivity setting in the workshop that would really be the right stick sensitivity.") and steering by the stick's side only ("Ah i see what it is with the controller.  The right stick is doing a thing where up or down and to the right or left turns slower than straight left or right.  It makes it really weird to control.  Should just be left or right and just variable on how far the stick has moved.").
- **Why colours unlock by finds**: a reason to go down side trails (`stoke.md`); two standard colours to start.
- **Riders collide moved** to the Friends step (the owner).

## CLAUDE.md's short version before the controller (kept verbatim)

    Back, Esc, P or gamepad Start return to where it came from; Enter / Space do nothing there).
    Its own scene and camera on the same renderer; while it is open the ride is neither stepped
    nor drawn. The board rests **tail down** on the bench.
    three.js, no DOM; `tests/boardstyle.test.mjs`); the style is saved as JSON in `tf-board`.
    Only the player's board takes it; friends keep their character colours and black bumpers.

## Board tuning (2026-12-04)

The owner: "I think in workshop we could have some board tuning settings and turning off pushback warning could be one of them." A small **Board tuning** card in the Workshop (`#wsTuneBox` in `workshop.js`): one switch, **Pushback warning** On (default) / Off. Saved as JSON in `tf-board-tune` (`boardstyle.js`: `TUNE_KEY`, `DEFAULT_TUNE`, `normaliseTune`, `parseTune`, `serialiseTune`; unknown keys are dropped, so more settings can be added; `tests/boardstyle.test.mjs`). `main.js` reads it at boot (`boardTune`, storage in try / catch), `Workshop.setTune` shows it, `onTune` saves it. It changes sound and rumble only (`sound.md`, "The buzz ramp, quieter, and an off switch"); the sim never reads it. Reset in the panel is still the colours only.

Layout (the colour panel is full at 844 x 390 and 874 x 292, so the card is outside it): landscape, bottom left above the help line; a phone held upright, a pill top right beside Back. The switch is a 44 px `role="switch"` button; the controller reaches it like any button (`padui` ring over every visible `button` in the Workshop, A toggles). Screenshots at 844 x 390, 874 x 292 and 390 x 664 show everything in view with no panel scroll. Touch, gamepad and the saved value across a reload were not exercised by hand (headless only: a click toggled it and wrote `{"pushbackWarning":false}`).

## Riders collide: moved to the Friends step (2026-12-05)

It first sat on the Board tuning card ("Then have a setting to make it so riders can collide with other riders to make passing
harder."). The owner then: "Riders collide setting option should be on the Friends tab.  When selecting friends can decide
if they can collide or not". So the switch (`#collideBtn`, a row under the friend chips on the Friends step) is there now and
the Workshop card has the pushback warning only again. The value is still the `ridersCollide` of the saved `tf-board-tune`
JSON (`boardstyle.js`; only an explicit `true` is On); `main.js` flips it and saves it. What it does: `pileups.md`.

## Board sensitivity (2026-12-05)

The owner: "I ask because the controller is being weird and i think it is because of that.   We could add a board sensitivity setting in the workshop that would really be the right stick sensitivity." A second row on the Board tuning card (`#wsSens`, four 44 px radio buttons; `workshop.js` `setSens`, `onSens`; `main.js` saves it as plain text in `tf-steer-sens` and sets `input.steerSens`, read at boot, per device). It is the right stick's response only, gamepad and on-screen stick alike (`Input._sticks`), `controls.js` `steerStick(x, step)` = `min(1, |x|^expo * gain)`, signed:

| step | expo | gain | steer at 0.25 / 0.5 / 0.75 / 1 of the stick |
| --- | --- | --- | --- |
| Gentle | 2 | 0.55 | 0.034 / 0.138 / 0.310 / 0.55 (never full lock: the owner, 2026-12-05, "Controls are just to loose even on gentle") |
| Normal (default) | 1.6 | 1 | 0.109 / 0.330 / 0.631 / 1 |
| Quick | 1.3 | 1.15 | 0.190 / 0.467 / 0.791 / 1 (full lock from 0.90) |
| Sharp | 1 | 1.3 | 0.325 / 0.650 / 0.975 / 1 (full lock from 0.77) |

Normal is the old fixed curve bit for bit. The left stick, keyboard, friends and physics never read it; Redwood and Skyline both honour it. Frame rate: the setting is a pure function of the stick, no time in it. `tests/steersens.test.mjs` also pins that the board's steering is frame-rate independent: the physics steps a fixed 1/120 s with `damp()` smoothing (exact in dt), input is polled once per frame, so the one difference is latency: a stick that moves at 0.21 s lands on the next frame (17 ms at 60 fps, 33 ms at 30 fps), heading after 1 s differs 0.022 rad of about 1.02. Not verified here: gamepad feel, touch, real frame rate.

## Right stick steers by X only (2026-12-05)

The owner: "Ah i see what it is with the controller.  The right stick is doing a thing where up or down and to the right or left turns slower than straight left or right.  It makes it really weird to control.  Should just be left or right and just variable on how far the stick has moved." `radial()` applied the dead zone to the stick's 2D length and rescaled along the vector, so Y shrank X. Steering now reads `gp.axes[2]` alone through an axial dead zone (`axial()`, 0.18, rescaled so full X is still 1); with Y at 0 it is identical to before. The right stick's `rx` / `ry` (look-around, knocked out; the Workshop camera) and the left stick (lean, menus) still use `radial()`: the left stick's X leaks into the lean the same way, left alone because the owner only reported the right stick. The touch right stick already used X only. `tests/input.test.mjs`.


## Swatch hit areas (2026-12-12)

The colour grid (9 across, 20 and 18 swatches) measured 33 px a swatch at 844 x 390 and 28 px at 874 x 292, under the 44 px tap rule. Each swatch is now a transparent `<button>` that is the hit area, with the colour drawn by a `.sw` span inside it (3 px in each side, so neighbours never overlap and the look is the old one, a little bigger). Sizes (`workshop.js` CSS):

| viewport | panel | grid | hit area |
| --- | --- | --- | --- |
| landscape, over 340 px high (844 x 390) | `min(440px, 52vw)` | 9 across | 45.7 x 44 px, the visible swatch about 40 x 38 |
| 340 px high and under (874 x 292) | `min(468px, 55vw)` | 10 across, two rows each | 44.4 x **40** px |
| held upright (390 x 664) | full width | 7 across | 48 x 44 px |

Real 44 x 44 does not fit at 292 px of height (header, two labels and four rows leave about 160 px for the rows), so there the hit area is 44 wide and 40 tall: the one exception, and still twice the old 28. Narrower landscape screens than 844 (667 x 375: cells 35 px wide) shrink the width; the height stays 44. The wider panel needed room: the Board tuning card's "Board sensitivity" label is now "Sensitivity" and its buttons 54 px minimum, so the card (left) ends at x 390, clear of the panel at 844 x 390 (393). `tests/boardstyle.test.mjs` pins the numbers. Screenshots at 844 x 390, 874 x 292, 390 x 664 and 667 x 375; touch not tried.

## Tuning above the colours, and a loading veil (2026-12-17)

The owner, on a portrait phone: "Put the setting right above the color selection section.  And we need a loading screen for the workshop because it takes a bit to load now".

- On a tall screen (`max-aspect-ratio: 1/1`) the board tuning box (Pushback warning, Sensitivity) is moved into the panel, between the header and "Rail guards" (`placeTune` in `workshop.js`; it moves back on a wide screen, where it keeps its bottom-left corner).
- `open()` raises a veil ("Loading the workshop…", a spinner) at once, builds the room one frame later (`_build`, so the veil is painted first) and takes the veil down after the room's first two drawn frames (the shaders compile in the first). Back works under it; a close during the load cancels the build (`_token`). `open(style, rider, true)` is the synchronous form for tests and `window.__tf.workshop.open()`.
- Not verifiable here: how long the load really takes on a phone (no GPU).

## From CLAUDE.md, Features (moved 2026-12-21, verbatim)

### Board sensitivity, right stick steer
(the owner: "I ask because the controller is being weird and i think it is because of that.   We could add a board sensitivity setting in the workshop that would really be the right stick sensitivity." Then: "Ah i see what it is with the controller.  The right stick is doing a thing where up or down and to the right or left turns slower than straight left or right.  It makes it really weird to control.  Should just be left or right and just variable on how far the stick has moved."; then "So here is the issue i have with the controller.  If i push up and to the right fully, it should be the same as if i pushed full right dead center.  Any push left or right, regardless of angle should be the same.") `steerAxis()`, `steerStick`; `steersens.test`.
Details: `workshop.md`, `controller.md`.
