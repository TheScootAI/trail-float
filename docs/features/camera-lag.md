# Camera lag

The owner (2026-12-05): "When all these changes are done and live. I want to make a new branch to try something. Right
now when you turn the camera turns with the rider. Isn't a technique to have the camera to lag behind a bit? Because for
things like going through the boulders it is real herky jerky at low speed"

Branch `camlag` (an experiment, off `gamefeel`).

## Why (docpass, 2026-12-12: the owner's intent, what was tried, the reasons for the numbers)

- **The owner's intent**: "Right now when you turn the camera turns with the rider. Isn't a technique to have the camera to lag behind a bit? Because for things like going through the boulders it is real herky jerky at low speed" (herky-jerky through boulders at low speed).
- **Slower when slow**: the owner's complaint was at low speed. `CAMLAG` 1 is the shipped strength; `?camlag=<n>` stays so the owner can try others.
- **The exact time constants**: reason not recorded beyond the measurements in this doc.

## What it does

The chase camera's heading (`ChaseCamera.yaw`, `src/camera.js`) used to ease straight onto the way of travel
(`sim.moveYaw ?? sim.yaw`, turned half round riding switch) at `2.4 + min(2.5, speed * 0.3)` per second. Weaving through
a boulder garden at walking pace, every flick of the nose came through to the view.

Now `followYaw(st, travelYaw, travelSign, speed, crashed, dt, lag)` runs two first-order stages in a row:

1. `aim` eases onto the way of travel at `(CAMLAG_BASE + max(0, speed - CAMLAG_KNEE) * CAMLAG_GAIN) / lag` per second
   (speed in m/s on the wall clock, as the camera reads it): 2.4/s up to 5 m/s (about 9 mph shown: boulder gardens,
   splits, fords), then quicker, 9.6/s at 11 m/s (about 20 mph shown).
2. The camera's yaw eases onto `aim` at the old rate.

Both stages are `x += wrapAngle(target - x) * (1 - exp(-rate * dt))`, so the result does not depend on the frame rate
beyond the stepping of a moving target that the old camera had too. The look-at point's lead also follows `aim` (not
the raw nose), so it does not twitch either.

| Constant | Default | Meaning |
| --- | --- | --- |
| `CAMLAG` | 1 | the amount; the first stage's rates are divided by it; 0: off |
| `CAMLAG_BASE` | 2.4 /s | first stage up to the knee |
| `CAMLAG_KNEE` | 5 m/s | wall clock, about 9 mph shown |
| `CAMLAG_GAIN` | 1.2 /s per m/s | how much quicker over the knee |
| `CAMLAG_KEY` | `tf-camlag` | where `?camlag=<n>` is kept |

Measured with `followYaw` alone (tests/camlag.test.mjs), at amount 1 against the old camera:

- nose zigzag of ±0.35 rad, up to 5 m/s: the camera's swing is 0.61 / 0.36 / 0.25 of the old at 0.5 / 1 / 1.5 Hz
  (at 4.5 m/s, 1 Hz: 0.13 rad against 0.36); at 6 m/s 0.75 / 0.50 / 0.36;
- held turn, steady lag behind the way of travel: 0.56 rad at 3 m/s turning 0.8 rad/s (old 0.24), 0.30 at 6 m/s
  turning 0.6 (old 0.14), 0.12 at 11 m/s turning 0.4 (old 0.08), 0.08 at 14 m/s turning 0.3 (old 0.06).
  A tight low-speed turn trails noticeably (about 32 degrees in a 3.75 m radius turn at walking pace): `?camlag=0.5` halves the extra.

## The knob

`?camlag=<n>` (0 to 4) is kept on the device like `?speedscale` (main.js); `?camlag=default` forgets it; the build line
shows `camlag <n>` when it is not `CAMLAG`. `?camlag=0` is the old camera bit for bit (tested).

## Must not break

- `?camlag=0`: the old single stage, the same floating-point result every frame.
- A fall: the first stage stands aside (`aim` is the way of travel), so the fall camera (0.6/s, `FALL_FOLLOW`) is the old one.
- Riding switch: when `travelSign` flips, `aim` turns the same half turn at once, so the swing round is no slower than before.
- Look-back: its pose still uses the raw way of travel; the cut is unchanged.
- `snap()` (a new ride, a respawn) resets `aim` with the yaw.

## Not verifiable here

No GPU in the build sessions: how the lag feels on the phone, and whether 1 is the right amount, is for the owner to say
(`?camlag=0.5`, `?camlag=2` to compare).

## From CLAUDE.md, Features (moved 2026-12-21, verbatim)

### Camera lag
(the owner: "Right now when you turn the camera turns with the rider. Isn't a technique to have the camera to lag behind a bit? Because for things like going through the boulders it is real herky jerky at low speed") Two-stage yaw easing, slower when slow. `camera.js` `followYaw`, `CAMLAG` 1, `?camlag=<n>` kept; `camlag.test`.
Details: `camera-lag.md`.
