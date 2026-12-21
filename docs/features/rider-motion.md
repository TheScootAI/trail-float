# Riding-straight motion

The owner: "The riders need a bit of animation when they are riding straight. If they are turning it is
ok, but when i have a straight line we are all so stiff. Just a little bending of the knees and raising
and lowering a bit of the elbows would work. Maybe even a head turn back towards the camera as if they
were checking what is behind them. Like i do."

A small procedural layer on the solved riding pose, for the player and both friends, every character,
goofy too. No clips, no assets, nothing in the physics: the board, `sim.preload` and the landing crouch
are untouched and add on top as before.

## Why (docpass, 2026-12-12: the owner's intent, what was tried, the reasons for the numbers)

- **The owner's intent**: "The riders need a bit of animation when they are riding straight. If they are turning it is ok, but when i have a straight line we are all so stiff. Just a little bending of the knees and raising and lowering a bit of the elbows would work. Maybe even a head turn back towards the camera as if they were checking what is behind them. Like i do."
- **Rules**: a look only; the hips only drop; off in turns, air, falls and preload. Reason not recorded beyond "visual only".
- **The amplitudes** (`MOTION`): reason not recorded beyond "a little".

## Code

- `src/rider/idle.js` (no three.js, no DOM): `RiderMotion`, one per rider, and the constants `MOTION`.
  `step(dt, s)` takes the board state (`v`, `steer`, `latAccel`, `grounded`, `landing`, `preload`,
  `absorb`, `jumpHeld`, `rough`, `busy`) and leaves `hip`, `elL` / `elR`, `foreL` / `foreR`, `look` and `w`.
- `src/rider/rider.js`: `update()` steps it from the real sim before `_pose` (so a goofy rider's
  hand-copied `_ms` state needs no new fields) and resets it in `startFall` / `endFall` and every frame of
  a fall. `_solve` reads the outputs:
  - `hip` is added to the local `crouch` (never to the `this.crouch` spring), so the hips drop and the
    knees bend by IK while the ankles stay where the board puts them. It is never negative: the legs
    never stretch toward the IK's reach clamp.
  - `elL` / `elR` lift the hand targets (and flare the elbow pole a little); `foreL` / `foreR` move them
    fore and aft along the chest's facing. The arms' existing lerp smooths it further.
  - `look` interpolates the head's facing angle (`facing(beta)`) from the forward look to
    `-travelSign * HEAD_BACK`, clamped to `NECK` from the chest, and twists the chest by
    `-travelSign * TWIST * look`. Interpolating the angle sweeps the face round the chest's side, never
    across the back.
- `src/rider/friends.js` gives each friend's rider its own seed (`seed: 7 + i * 6`); the player's takes
  the next free one. Phases and check times differ, so nobody is in step.
- `Rider.motionScale` (1; 0 turns the layer off) is for before / after screenshots.

## Constants (`MOTION` in idle.js)

| What | Value |
| --- | --- |
| knee bob | two sines, 0.47 and 0.71 Hz, per-rider phases; hip drop 0 to `BOB` 3.5 cm, 50% deeper at speed (3 to 11 m/s), + `BOB_ROUGH` 1.5 cm on rough tread (at most about 6.8 cm) |
| elbows | lift / lower +-`EL` 4.5 cm (0.31 and 0.53 Hz), left and right out of phase; forearm sway +-`SWAY` 2 cm (0.23 Hz) |
| standing still | everything at `STILL` 25% (so the title screen's rider barely moves); no head checks under `CHECK_V` 2 m/s |
| head check | every `GAP` 6 to 14 s of steady riding (the first 3 to 11 s in); `IN` 0.45 s, `HOLD` 0.6 s, `OUT` 0.55 s |
| where it looks | `HEAD_BACK` 0.95 rad past square across the board toward behind; at most `NECK` 1.45 rad from the chest; chest `TWIST` 0.22 rad (13 degrees) |
| gate | fades over `FADE` 0.3 s |

Riding forward that is about 77 degrees of neck from the twisted chest and 124 degrees of sweep from
the forward look: the face shows three-quarter on to the chase camera. The brief's 0.35 s ease-in was
whippy for that sweep, so it is 0.45 s.

## Gating (must not break)

- The layer closes (`w` to 0 over `FADE`) when turning: `|steer|` low-passed at 5/s over 0.15 to 0.25,
  or `|latAccel|` over 1.2 to 2.5 m/s2; in the air; for `SETTLE` 0.8 s after a landing or getting up;
  while the jump button is held, a preload or landing crouch is on, or `sim.landing` is over 0.15; while
  the body is busy (crashed, fallen, getting up, peering down a steep drop).
- Everything is scaled by `w`, so nothing moves while closed and nothing snaps when it opens.
- A head check starts only with the layer fully open and the board over 2 m/s. The gate closing during
  one eases it out over `FADE` and it does not resume: the next one waits a whole new gap.
- Side: always over the trailing shoulder, on the chest's side (regular: the right shoulder, toward the
  toes; goofy: the left, mirrored by `_pose` like the rest of the pose); riding switch the chest already
  faces the way behind, so the head turns the other way to it. For the player behind is where the chase
  camera is; friends ahead of the player look back toward the player.
- Measured on the autopilot (tests/idle.test.mjs and a 5 minute harness ride): the layer is open
  about 90 to 95% of a 5 m/s cruise and 65 to 75% at 8 m/s (more steering), friends 75 to 85%; the head
  checks come 3 to 5 times a minute.
- From the chase camera at 844 x 390 the rider is about 73 px tall and the bob moves the hips about
  4 px, the elbows about 3.5 px (measured at 6 m/s): small on purpose ("a little"). The first tune
  (2.2 cm / 3 cm) was 3 px and was raised once.

## Tests

`tests/idle.test.mjs`: bounded outputs, hips only drop, closed in every gated state, the fade and the
settle, small standing still, smooth (worst per-frame change over a nasty mixed ride), deterministic
per seed, check gaps and rate over 20 minutes, none while turning, a cut-short check does not come
back, steer sign does not matter, a real autopilot ride; then through the real pose solver (three.js
as a plain module, a stand-in board): limbs keep their lengths, the hips bob 1.5 to 8 cm, and a check
looks behind on the chest's side for regular and goofy, forward and switch.

## Cost

`RiderMotion.step` is about 0.65 microseconds in Node (a few sines), about 2 microseconds a frame for
three riders, plus a dozen multiply-adds in the solver.

## Not verified here

How it feels in motion: stills cannot show it. On a phone look for: the bob reading as soft legs, not
a pump; the elbows not twitchy; a head check about every ten seconds on a straight, the face toward
the camera, and no check starting in a turn.

## As CLAUDE.md had it before the docs review (2026-12-05, verbatim)

Lines shortened, regrouped or corrected in CLAUDE.md on 2026-12-05 (every owner quote stays there), as they stood.

From "Riding-straight motion":

```text
(the owner: "The riders need a bit of animation when they are riding straight. If they are turning it is ok, but when i have a straight line we are all so stiff. Just a little bending of the knees and raising and lowering a bit of the elbows would work. Maybe even a head turn back towards the camera as if they were checking what is behind them. Like i do.") `rider/idle.js`; `tests/idle.test.mjs`.
Details: `docs/features/rider-motion.md`.
```

## From CLAUDE.md, Features (moved 2026-12-21, verbatim)

### Riding-straight motion
(the owner: "The riders need a bit of animation when they are riding straight. If they are turning it is ok, but when i have a straight line we are all so stiff. Just a little bending of the knees and raising and lowering a bit of the elbows would work. Maybe even a head turn back towards the camera as if they were checking what is behind them. Like i do.") `rider/idle.js`; `idle.test`.
Details: `rider-motion.md`.
