---
name: tune-ride
description: Change how the board rides in Trail Float - top speed, acceleration, braking, pushback, nosedive, carving, jumps, crash thresholds, trail shape or ragdoll behaviour. Use when the owner says the ride feels wrong, quotes real Onewheel numbers, or asks for different handling.
---

# Tuning the ride

The owner rides a real board and reports by feel or with real figures ("pushback on a
GT-S doesn't happen till 22 mph"). Take such numbers as the specification.

## Where things are

| What | File | Constants |
| --- | --- | --- |
| Acceleration / braking from lean | `src/rider/physics.js` | `A_LEAN`, `A_BRAKE`, `A_PEAK` |
| Top speed (power limit) | same | `POWER_PER_KG`, `DRAG`, `ROLL_TRAIL`, `ROLL_OFF` |
| Pushback, buzz and nosedive | same | `V_PUSHBACK` (HUD and rumble pulse; its beep is silent), `PUSHBACK_CUT`, `V_BUZZ`, `V_NOSE` / `V_NOSE_DOWN` / `V_NOSE_UP` / `NOSE_GRADE` (`noseSpeed`), `NOSE_RATE`; `sim.beep` / `sim.haptic` are what the sound, vibration and HUD read |
| Hills when standing neutral | same | `SLOPE_HOLD` |
| Carving | same | `A_LAT_TRAIL`, `A_LAT_OFF`, `PIVOT_RATE` |
| How twitchy the steering stick is | `src/input.js` | `STEER_EXPO` (response curve), `TOUCH_R_STEER` (thumb travel for full lock) |
| Riding switch | `src/rider/physics.js` | `travelSign` hysteresis (the speed laws are mirrored: same limits both ways) |
| Berms: what a banked wall gives, the pull down a side slope | same | `BANK_MAX`, `BANK_DEAD`, `BANK_MIN_GRIP`, `SIDE_PULL`; pinned by `tests/berms.test.mjs` |
| Pumping rollers (speed from the down faces) | same | `PUMP`, `PUMP_FAST`, `PUMP_CAP`, `PUMP_GRADE`; `sim.pumping = false` to measure without |
| Berm shape and which bends get one | `src/world/land.js` | `BERM_W`, `BERM_BACK`, `BERM_RAMP`, `bermHeightFor()` |
| Pump track (rollers, table-top, the S, the circuit) | same | `makePump()`, `pumpBuilt()`, `PUMP_RADIUS`, `CIRC_R`, `CIRC_STRAIGHT`, `CIRC_BERM` |
| Jumps and landings | same | `MIN_AIR_SPEED`, `CRASH_IMPACT`, the gap logic in `_advance()` |
| Hitting things | same | `CRASH_TREE` |
| Jump, bonk, timing windows (the release is the jump) | same | `V_HOP`, `BONK_KICK`, `JUMP_EARLY`, `BONK_LATE`, `LIP_LATE`, `SCRUB`; preload `PRELOAD_TAP`, `PRELOAD_TIME`, `PRELOAD_GAIN`; boost `KICK_FWD`, `BOOST_WINDOW`, `BOOST_UP`, `BOOST_V`; `UP_MAX`, `LAND_READY`; `_jump()`, `_meet()`, `_pop()`, `_boost()` |
| Rocks and roots on the tread | `src/world/land.js` | `makeObstacle()` (density, sizes), `OB_SEG` |
| Drops | same | `DROP_HEIGHT`, `DROP_PERIOD`, `DROP_CLIMB`, `dropGate()` |
| Steep drops (fall, grade, lip, transition, how often) | same | `STEEP_GRADE`, `STEEP_LIP`, `STEEP_OUT`, `h` in `makeSteep`, `STEEP_SPACING`; followers' roll-in speed `V_ROLL` in `physics.js`; pinned by `tests/steepdrop.test.mjs` |
| Friends at a steep drop (where they stop, how long they stand) | `src/rider/buddy.js` | `PONDER_HOLD`, `PONDER_QUEUE`, `PONDER_SIDE`, `PONDER_TIME`, `PONDER_AFTER`, `PONDER_AHEAD` |
| Trail curves | `src/world/land.js` | `TA` / `TK` (amplitudes / wavenumbers of the centreline) |
| Trail grade, rollers, kickers | same | `baseHeight`, `PROFILE_W`, `rawProfile()` |
| Mountain (grade, zigzag width and period, crest) | `src/world/land.js` | `MTN_GRADE`, `MTN_A`, `MTN_P`, `MTN_TOP`; pinned by `tests/mountain.test.mjs` |
| How followers take bends (speed limit, look-ahead) | `src/rider/physics.js` | `trailSpeed`, `trailAim`; used by friends and both autopilots |
| Friends (how far ahead, how fast they catch up, how often they fall) | `src/rider/buddy.js` | `lead`, `side`, `stand`, `V_CHASE`, `V_MAX`, `ASSIST`, `FALL_EVERY`, `DOWN_TIME`; pinned by `tests/buddy.test.mjs` |
| Wipe-out | `src/rider/ragdoll.js` | `FRICTION`, `STICKS`, `RANGES`; initial velocities in `Rider.startFall` |
| Rider posture | `src/rider/rider.js` | `_pose()` |
| Camera feel | `src/camera.js` | distance, lag rates, field of view |

Units are SI (m, s, m/s). 1 m/s = 2.237 mph. Sign conventions are at the top of
`physics.js`; do not reason about steering signs, test them.

## Method

1. Write the target as a test first, or adjust the existing one, in
   `tests/physics.test.mjs`. `tests/helpers.mjs` has `ride()` (autopilot along the trail
   with a throttle function) and `cruise(speed)`.
2. Change the constant. `node tools/testsum.mjs physics` takes about 15 s (and the post-edit hook runs a
   tight group of a few tests for you after each edit to these files; the full suite runs on request).
3. Report the measured result to the owner, not the intent: "cruises at 22.8 mph at 60%
   lean, nosedives 2.5 s after 23 mph at full lean".

## Things that interact

- Top speed is where the traction (full lean less the pushback cut, or `POWER_PER_KG / v`,
  whichever is less) equals drag + rolling resistance. The nosedive speed must sit just under it
  or a rider at full lean can never nosedive on the flat, and just under means a long creep. Raising `V_PUSHBACK` without more power just moves the warning past a
  speed the board can't reach.
- The trail's tightest curves need about 6 m/s^2 of grip at 18 mph. Raising top speed
  without raising grip means the autopilot (menu backdrop, tests) runs wide.
- Kickers launch only above `MIN_AIR_SPEED` and when the ground falls away faster than
  gravity; legs absorb the first 3.5 cm of gap. Changing kicker shape in `land.js` changes
  air time and landing impact, which `CRASH_IMPACT` judges.
- `land.js` changes move every tree, rock and trail bend, because placement samples it.
  The spots named in the `playtest` skill (`z=300`, `z=1560`...) will look different.

## Reference: current jump tune

Plain hop: 1.9 m/s up, about 0.2 m and 0.35 s. Timed bonk off a 15 cm rock at 15 mph:
3.8 m/s up, about 0.65 m and 0.65 s. A 0.8 m drop at 15 mph: 0.4 s of air by itself,
0.65 s with a jump at the lip. Riding over a rock unprepared costs 7-12% of speed; over
20 mph a root or rock can also start a speed wobble that throws the rider (`SW_HZ` and the `SW_*`
constants, cause `wobble`; easing off or holding jump saves it; never on Redwood). A full preload (held 0.6 s) makes any launch 15% bigger; a boosted bonk adds 0.3 m/s
up and 0.8 m/s along (see `docs/features/controls.md`). `tests/helpers.mjs` has
`hitObstacle(ob, speed, releaseOffset, { hold, push, ride })` for measuring.

## Reference: current GT-S tune

The owner's numbers (2026-11-29): pushback from 22 mph (no sound there since the owner asked: rumble pulse and HUD), haptic buzz from 28 (`V_BUZZ`; 25 until the owner asked), nosedive
at 30 on the flat, 32 down a 10% descent, 28 up a 10% climb. Full lean: 22 mph in about 3.7 s,
25 in 4 to 5 s, 25 to 30 in 5.5 to 6.5 s on level going (seeded at 25 mph on six great-lake
shores; climbs stretch it), then the nose drops about 1 s past the nosedive speed. 45% lean cruises at
22.4 to 22.7 mph with a touch of pushback (under 0.2). Battery hardly matters: full lean is
demand-limited (A_LEAN less PUSHBACK_CUT), not power-limited, down to about half charge; below that
the flat tops out at 28 to 29.6 mph and only a descent takes the board to its nosedive.
