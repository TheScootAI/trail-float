# Tail drag: steep descents

The owner (2026-12-03): "Now there is a down side of these hills and that is going down them. The tail drags and make a
scraping sound and you loose control. The rider must commit and lean forward or go down hard! It is one of the hardest
and most fun things to do, so we will spend some time to get it right."

Then: "So when heading down hill and pressing forward, the board should tilt down slightly so it is not scraping. That
is why you need to commit and go! The riders should be saying something about that as well on these steeps. Most of my
falls are going down these and also the most satisfying moments of riding one out."

A first version, meant to be tuned by feel. Nothing here (feel, the sound, the rumble, the frame rate) has been checked
on a device: there is no GPU, speaker or controller in the build environment.

## Why (docpass, 2026-12-12: the owner's intent, what was tried, the reasons for the numbers)

- **The owner's intent**: "Now there is a down side of these hills and that is going down them. The tail drags and make a scraping sound and you loose control. The rider must commit and lean forward or go down hard! It is one of the hardest and most fun things to do, so we will spend some time to get it right." and "So when heading down hill and pressing forward, the board should tilt down slightly so it is not scraping. That is why you need to commit and go! The riders should be saying something about that as well on these steeps. Most of my falls are going down these and also the most satisfying moments of riding one out." It is meant to be hard and the most satisfying thing to ride out.
- **Then**: no turning with the tail down: "when your tail is dragging you should not be able to turn.  if you try a little it just won't turn and if you try a little harder then you will bail"; and loosened: "For the gran hill now I am tail dragging and then just falling.  Need to loosen up how long you can tail drag before falling a bit and check to make sure if i am pressing forward I am lifting the tail.  It could also just be a bit to steep, but want to check the first two things first" (`TAIL_RATE` 1 to 0.6, `TAIL_SLOW` 2 to 0.67, `TAIL_TURN_GRACE` 0.15 to 0.3 s, `TAIL_TURN_TIME` 0.25 to 0.4 s, `TAIL_TURN_COMMIT`: pushing forward is committing).
- **The player only** (`sim.tailDrag`): the friends are bit for bit as before, so the feature cannot make them fall.
- **The quick stop's slam locks steering too**: the owner's answer, "Should the quick-stop slam lock steering? - Yes" (`decisions.md`).
- **Why the numbers**: the onset and lock values were tuned by measured rides (this doc, "Loosened"); the 37% threshold is where the board's tail meets flat ground (`TAIL_TOUCH`, measured from the board model).

## How it works

`physics.js` "Tail drag" (its header comment is the specification; the numbers are exported constants there).

- The board balances against gravity, not the ground, so down a face the trailing end (the tail; riding switch, the
  nose: everything is written for `travelSign`) comes toward the dirt by the face's angle `theta`, measured over
  `TAIL_SPAN` 1 m either side of the wheel along the way of travel (a rock or a roller is not a face).
- The rider tips it: full lean toward the way of travel puts the front end down by `TAIL_TRIM_FWD` 0.38 rad; full
  braking lifts it `TAIL_TRIM_BACK` 0.1 rad; speed gives up to `TAIL_MOMENTUM` 0.1 rad from 3 to 9 m/s.
  `tailRel = theta - trim - momentum`; past `TAIL_TOUCH` 0.357 rad (the board model's tail bumper, 0.41 m behind the
  axle, on flat ground) it digs in, whole `TAIL_DIG` 0.25 rad further on. So the commit a face asks for rises with its
  steepness (`sim.tailNeed`): nothing under about 37 % for a rider not braking, about 26 % braking in full.
- Contact for `TAIL_ONSET` 1.2 m of travel (at `TAIL_ONSET_V` 2 m/s at least, so a stopped board gets there in 0.6 s)
  is a scrape, `sim.faceScrape` 0..1 (`sim.tailScrape`, what the sound, dust and rumble read, is the louder of it and a
  quick stop's slam: `step-off.md`). A kicker's back or a ledge's lip is over before that.
- Scraping: drag `TAIL_DRAG` 1.6 m/s^2, no turning at all (below, "Turning with the tail down"; `TAIL_MUSH`, half the
  steering gone at full, is left acting only as the lock lets go and the scrape fades), a sway at `SW_HZ`
  (`TAIL_WOB` 0.12 rad roll, `TAIL_WOB_YAW` 0.25 rad/s yaw at full load; its own amplitude, never a speed wobble).
- The fall: `sim.tailLoad` fills while the scrape is deeper than `TAIL_SAFE` 0.45 (that allowance only while moving;
  it fades out from 3 to 0.5 m/s, `TAIL_SLOW_V`), at `TAIL_RATE` 0.6/s times how far past, and `TAIL_SLOW` 0.67 times
  more again stopped or rolling back (1/s and 2 until 2026-12-12: below, "Loosened").  The trim reads the rider's own lean
  (`thrRider`): Redwood's 25 mph cap eases the motor, never the nose. At 1: `crash('tail')`, the full ragdoll. Clear, it drains at `TAIL_DRAIN` 1.5/s;
  still scraping inside the allowance, at `TAIL_HOLD_DRAIN` 0.3/s.
- Commit and it clears: the trailing end lifts, the drag stops, the face pulls the board on. Momentum helps; stopped or
  going backward is the worst case.
- The look: grounded on a face, the board's pitch is drawn on the face's terms, from level (nothing) at a fall of 0.15
  per metre to all of it at 0.25 (`TAIL_SHOW`): deck level, tail on the dirt until the rider leans; committed, the nose
  visibly down and the tail clear. Only the drawn pitch; physics is unchanged by it.
- After a tail fall the rider starts again `TAIL_BACK` 10 m above the face's top (`faceTop`), not on the face.
- Only a board with `sim.tailDrag` set: main.js sets it for the player while riding (`?tail=0` or `?tail=off` turns it
  off). With it off the step is arithmetically what it was: friends, trail traffic, the tests' raw boards and the
  editor's section check are bit for bit unchanged (`tests/tailscrape.test.mjs` hashes a friend's ride).

The rest of the game:

| Where | What |
| --- | --- |
| `health.js` | cause `'tail'`: `min(max(speed damage, min(TAIL_BASE 10 + 1.4 x speed damage, TAIL_MAX 55)), NOSE_MAX)`: 16 at 3 mph, 24 at 10 mph; never a knockout alone from full health, never more than a nosedive. `FALL_NAME` "a dragging tail" |
| `hud.js` | while `faceScrape` > 0.15 (never a quick stop's slam): "Lean forward — tail dragging" (the calm warn style); the fall: "Tail drag — commit and lean forward" |
| `audio.js` | `_scrape()`: noise through a highpass 700 Hz and a band (`SCRAPE_BAND` 1500 to 2800 Hz) plus a sawtooth 90 Hz grind, chattered by a sawtooth LFO (`SCRAPE_CHATTER` 14 to 26 Hz), through the grit's soft cap; `SCRAPE_LEVEL` 0.16 at a full scrape, `SCRAPE_MIN` 0.35 at the first touch, louder from `SCRAPE_V` 2.5 m/s. Lazy: nothing is built until the first scrape. Not yet measured with `tools/soundlevel.cjs` |
| `rumble.js` | channel `scrape`: a grinding buzz with the scrape, pulsed at the sway; mixed like the others, stopped by `stop()` |
| `rider/dust.js` | a spray behind the trailing end (`TAIL_PUFFS` 26, `TAIL_PER_MS`, `TAIL_FLECK` light flecks, `TAIL_AT` 0.41 m) |
| `main.js` | `TAIL_SHAKE` 0.012: a tiny judder of the chase camera (`chase.shake`) times the scrape; `sim.onTail` to chatter; the rumble in `feel()` |
| `chatter.js` | `steepScrape` / `steepCommit` / `steepClear` / `steepFall` (cooldowns 20 / 20 / 25 / 0 s, priority as a steep drop's): only a speaker who has a recorded line for it speaks. The commit line only at the drop-in or after a tail fall is over (below, "The commit line"). Recorded 2026-12-03 for all nine (below) |

## Turning with the tail down

The owner (2026-12-10): "when your tail is dragging you should not be able to turn.  if you try a little it just won't
turn and if you try a little harder then you will bail".

`physics.js` `_tailTurn` (constants `TAIL_TURN_*` at the end of the "Tail drag" block), the player's board only
(`tailDrag`); off, the step is the old one exactly (checked against gamefeel: a friend's ride down the grand hill, a
committed descent and ordinary trail z 380 on, x / z / yaw / v identical).

| Constant | Value | What |
| --- | --- | --- |
| (onset) | `_tail`'s `live` | the lock comes on exactly with the scrape: TAIL_ONSET of contact, the moment `faceScrape` starts rising |
| `TAIL_TURN_HOLD` | 0.2 s | the lock outlasts the scrape this long (no flicker at the edge of a face) |
| `TAIL_TURN_BACK` | 10 /s | then the stick eases back in (damped to exactly 1) |
| `TAIL_TURN_FREE` | 0.35 | steer (`input.steer`, after the stick's curve) a light scrape ignores with no consequence ... |
| `TAIL_TURN_FREE_MIN` | 0.25 | ... narrowing to this at a full scrape (`faceScrape` 1) |
| `TAIL_TURN_GRACE` | 0.3 s (0.15 until 2026-12-12) | of lock before a try strains at all (a rider already carving as it bites gets that long to let go) |
| `TAIL_TURN_BAIL` | 0.6 | steer at which the strain fills in ... |
| `TAIL_TURN_TIME` | 0.4 s (0.25 until 2026-12-12) | ... this long; between the band and it proportionally slower, past it up to twice as fast |
| `TAIL_TURN_COMMIT` | 0.15 to 0.45 | the throttle stick toward the way of travel (raw) from which the strain fills less, to none: pushing forward is committing, the lock holds the turn but never throws (2026-12-12) |
| `TAIL_TURN_DRAIN` | 4 /s | the strain drains back inside the band |

- Locked, the board's steer is taken as none (`steerEff` 0): no yaw from the stick, the low-speed turn (`lowTurn`)
  and Redwood included. What the stick does not drive still acts: a cross slope's pull, a rut's walls and floor (with
  the tail dragging you cannot steer out of a groove or into a line), the tail's own sway. The rider is still drawn
  leaning into the turn asked for (`sim.steer` is untouched): the board just does not answer.
- The strain at 1: `crash('tail')` with `tailTurnFall` true, so everything a tail fall has comes with it: the ragdoll,
  health (`'tail'`), the restart above the face, a friend's `steepFall` line (no new recordings). The HUD's fall line
  reads "Turned with the tail down — commit first" (a load fall: "Tail drag — commit and lean forward").
- `tailTurnTry`: steering past 0.12 while locked puts the HUD's warn line to "Tail dragging: commit to turn" (in place
  of "Lean forward — tail dragging", for 1.5 s after the last try, only while the lock is on): the warn line, not a
  toast, so a friend's `steepScrape` subtitle cannot hide it.
- Commit and the scrape stops: 0.2 s on the lock lets go and the turn eases back.
- The quick stop's slam locks the turn too (the owner, 2026-12-12: "Should the quick-stop slam lock steering? - Yes";
  until then it did not: "a quick stop never falls ... Left for the owner to call"). `sim.slamLive` (the slam down past
  `QS_LOCK` 0.5, the board rolling over `QS_END`) is the lock's second onset beside `tailLive`; the band narrows by
  `tailScrape` (the face's or the slam's drag); the strain, the bail (cause 'tail', `tailTurnFall`) and the hint are the
  same; `tailTurnSlam` says the lock is the slam's (HUD: "Tail slammed: no turning"; the fall: "Turned in a quick stop —
  the slam locks it"). With the stick still it never falls; stopped, nothing is locked. `tests/stepoff.test.mjs`.
- In stick travel at Normal (steer = stick^1.6): the band is about half the stick (42 % at a full scrape), the bail
  about 73 %. Gentle tops out at 0.55 of steer: only the sustained strain throws a Gentle rider. Keyboard steering is
  full (1.0) at once: a key held through the grace and about 0.1 s more is a fall (since 2026-12-12: 0.3 s and 0.2 s more, and never while W / Up is held as well).

Measured (`tools/tailride.mjs --to 65000`, which now lists each scrape's largest steer and its time past the band and the
bail; `--letgo` lets go of the stick while it drags):

- At its own pace: 46 scrapes, 2 falls (was 45 and 2): the only falls are still hill 13's plunge held back at 12.5 mph,
  now 'tail, turned' 0.9 s into the scrape (the autopilot steers 0.55 at it) instead of the load at 1.6 s. Every lock
  comes on once a scrape (no chatter). Locked, its steer stays under 0.3 everywhere but the long steep at s 27926, where
  it reaches 0.61 and the strain 0.95 (a near bail: the lock moved its line, the scrape split in two, 2.8 + 5.4 s).
- Hill 13 held back by braking (the owner's numbers, gamefeel's: 12 and 15 mph fall to the tail, 18 and 22 scrape 0.80
  and 0.72 and hold): now steering on is a turned fall at all four (the plunge's line asks 0.55 to 0.58 of steer while
  it drags); letting go, 12 falls to the load, 15 and 18 are thrown by the grooves ('rut': no steering out of them),
  22 holds. Committed: clean, unchanged. Pinned: 18 mph held back, steering, is a turned fall.
- `--letgo`: the same two falls, to the load, as before; one steep drop fewer counted ridden out (24, a voice event only).
- `--commit`: 0 scrapes, so nothing changes: the same 6 'rut' falls at the long steeps' bottoms.
- The owner's side trail (z 872), ridden down by the tests' follower at 6 and 8 mph braking: steering on through its
  scrapes (up to 0.6 to 1.0 of steer) bails 132 m from the bottom; letting go while it drags rides it clean, 0.43 to
  0.47 m off the line at most (its half width 0.45). Merged with the side trail's edges that was not enough (0.63 m off
  at 6 mph, into the edge boulders): `tests/sidetrail.test.mjs` now commits on its faces (lean what the face asks,
  brake no harder than it allows) and lets go if it drags anyway: 0.35 / 0.27 / 0.20 m off at 6 / 8 / 10 mph, no fall
  (`side-trails.md` "How it rides").
- Redwood full stick down hill 13 (capped at 25 mph, scrapes 0.57): letting go, clean; steering on, a turned fall. (Fixed
  2026-12-12: the cap no longer holds the nose up; no scrape. Below, "Loosened".)

Not verified: the feel (how long the grace is in the hands, whether 0.35 / 0.6 suit a real stick or the touch
stick), the HUD line on the phone. No device here.

## Loosened (2026-12-12)

The owner: "For the gran hill now I am tail dragging and then just falling.  Need to loosen up how long you can tail drag
before falling a bit and check to make sure if i am pressing forward I am lifting the tail.  It could also just be a bit
to steep, but want to check the first two things first".

**Does pressing forward lift the tail?** The stick (left stick up, W / Up, the left touch stick up; one mapping,
`Input._sticks`) is `input.thr`; the board smooths it into `thr` (rate 4.5/s) and the trim is `thr x TAIL_TRIM_FWD`. On
Skyline it lifts: braking to hold 8 / 12 / 15 / 18 mph until the tail drags, then full stick, the tail is off the dirt
(`tailLive` false) in 0.05 to 0.5 s on hill 13's plunge and face (18 mph does not drag on the plunge at all). **Redwood
had a bug**: its cap (`vCap`) is applied to the lean before it is smoothed, so at 23.6 to 25 mph a full stick read as a
lean of 0.3 to 0.4 and on the 76 % plunge that is a scrape (0.57) and, steering, a turned fall. Now the cap governs the
motor only; the tail's trim reads `thrRider`, the same smoothing of the stick before the cap (exactly `thr` without a cap
or in a quick stop, so Skyline and the friends are bit for bit). Redwood full stick down hill 13: no scrape.

**What threw riders who dragged.** Ridden with the player's controls (scratch rides of hill 13 from 40 m above, entry 12
to 26 mph, holding that speed by braking, then full stick 0.3 to 1.2 s after the scrape began, steering the line), every
fall but a few rut falls was the turn lock, none the load: the plunge's line asks 0.5 to 0.9 of steer while the tail
drags, past the free band, and the strain threw them in about 0.45 s, before most had pushed forward. So:

- `TAIL_TURN_COMMIT`: pushing the stick forward (0.15 of it on, all from 0.45: half a stick is committing) stops the strain: the turn stays locked
  until the tail lifts, then comes back. The owner's rule stands for a rider holding back or neutral.
- `TAIL_TURN_GRACE` 0.15 to 0.3 s and `TAIL_TURN_TIME` 0.25 to 0.4 s: a hard try (keyboard, full lock) still bails, in
  0.5 s instead of 0.28; a 0.55 steer in about 0.8 s instead of 0.45.
- The load: `TAIL_RATE` 1 to 0.6, `TAIL_SLOW` 2 to 0.67 (moving, about 1.7 times longer; the fill stopped is 3 times slower, though hill 13's plunge from a stop goes only 0.93 to
  1.6 s because the 0.6 s onset is unchanged; hill 61's plunge 1.3 to 2.8 s, a long steep 2.3 to 6.7 s, the editor hill to 4.1 s). Braking, steer let go, the
  stick forward this long after the scrape began still recovers (was / now):

| Where, entry | Fall with no push (from the scrape) | Latest push that recovers |
| --- | --- | --- |
| hill 13 plunge, stopped | 0.32 s (0.93 s from the stop) / 0.99 s (1.60) | 0.10 / 0.75 s |
| hill 13 plunge, 5 mph | 0.89 / 1.53 s | 0.75 / 1.45 s |
| hill 13 plunge, 8 mph | 0.98 / 1.66 s | 0.90 / 1.60 s |
| hill 13 from 10 m above the lip, held at 12 mph | 2.29 / 3.47 s (still falls: held back the whole way) | 2.25 / 3.45 s |
| hill 61 plunge, stopped | 0.70 / 2.18 s | 0.60 / 2.10 s |
| a long steep's face, stopped | 1.64 / 6.01 s | 1.60 s / never falls by 4 s |

Half a stick is enough on most of it (the plunge asks 0.44 of lean at 12 mph, 0.56 at 8, about 0.77 stopped; 18 mph and
up nothing): pushing 0.5 forward 0.3 or 0.6 s after the scrape, steering the line, rides 20 of 20 (12 to 26 mph, both
modes); 0.9 s, 2 of 5. A rider pushing forward within 1.2 s of the scrape recovers anywhere moving; stopped on the 76 % plunge the window is
0.75 s (it was 0.1). Held back or neutral the whole way down hill 13 still falls (to the load, steer let go; to the turn,
steering).

**Survival on hill 13** (entry 12 / 15 / 18 / 22 / 26 mph x reaction 0.3 / 0.6 / 0.9 / 1.2 s, 20 rides a row; before /
after):

| Controls | Steering the line | Letting go while it drags | Keyboard (full lock past 0.2) |
| --- | --- | --- | --- |
| Skyline | 6 / 13 | 18 / 18 | 0 / 6 |
| Redwood | 5 / 13 | 17 / 18 | 0 / 8 |

Entries 15 to 26 mph reacting in 0.3 or 0.6 s, steering the line: Skyline 4/8 before, 8/8 now; Redwood 3/8, 8/8.
By reaction, Skyline steering: 0.3 s 5/5 then and now; 0.6 s 1/5 then, 5/5 now; 0.9 s 0/5 then, 2/5 now; 1.2 s 0/5
then, 1/5 now. What still throws: steering the line for 0.9 s and more without pushing forward (a turned fall: the owner's rule),
and a stick let go 1.2 s at 12 to 15 mph drifting into a groove ('rut', 87 to 95 m down). Full stick held from the crest
on Skyline nosedives at 33 mph on the face (not new: commit, then ease off); half stick rides it at 28 mph.

**Is it too steep?** Not mainly. The plunge at 66 % or 60 % (scratch: `shape.plunge`) changes the turned falls hardly
at all (measured with the stick's commit at 0.3 to 0.7: 73 to 80 / 71 of 120; 76 at the final 0.15 to 0.45): they are on the plunge's first 16 m, where any grade over about 37 % drags a rider who is
not leaning. A shallower plunge widens the stopped window (0.75 to 0.8 / 1.0 s) and lets 8 mph hold. Not applied;
`grand-hills.md` has the proposal.

`tools/tailride.mjs --from 6500 --to 7100 --commit`: clean, 20.6 mph at the foot, as before.
`tools/tailride.mjs --to 65000` (the autopilot, braking to its pace): 46 scrapes, 2 falls before and after, both hill 13
held back at 11.8 mph ('tail, turned' at s 6740; `--letgo`: the load at s 6748, was 6743). `tests/tailscrape.test.mjs`
pins the lift, the windows, Redwood full stick clean, and steering while pushing forward never bailing.

Not verified: how 0.3 s of grace and pushing to commit feel in the hands; the lift is measured as `tailLive`, the sound
fades about 0.2 s after. No device here.

## Measurements

`node tools/grades.mjs [--from] [--to] [--over G]` (steepest descents per kind of place). z 0 to 65000, fall per
metre over +-0.45 / +-1 / +-2 m, the usual way of travel:

| Kind | +-0.45 | +-1 (the tail's span) | +-2 | Notes |
| --- | --- | --- | --- | --- |
| grand hill | 0.48 | 0.48 | 0.48 | hill 61's plunge; its long face below is 0.26 (hill 13 since 2026-12-10, the owner's: plunge 0.76, face 0.54; `grand-hills.md`; the mechanic's tests ride hill 61) |
| long steep | 0.45 | 0.45 | 0.44 | faces 0.35 to 0.45 |
| steep drop | 0.61 | 0.55 | 0.46 | short chutes |
| mountain | 0.27 | 0.25 | 0.16 | 0.30 the other way |
| sidewinder | 0.69 | 0.27 | 0.20 | |
| ordinary | 0.82 | 0.41 | 0.30 | short spikes only; 0.29 to 0.31 over 14 to 27 m at s 17560, 42750, 45600 the other way |
| by a cabin / river / stream | 0.75 to 0.78 | 0.35 to 0.42 | 0.25 to 0.35 | banks and clearings, short |
| trail drop (ledge) | 0.93 | 0.59 | 0.37 | over before `TAIL_ONSET` |
| pump / flow | 0.31 | 0.28 | 0.23 | |

The tail touches from 0.373 (not braking) and 0.263 (braking in full). `--over 0.37 --to 65000` lists two
stretches of ordinary trail, each about 1 m long (s 6050, 0.38; s 56892, 0.41): shorter than `TAIL_ONSET`, so no
scrape. Ridden the other way, braking to a stop on the steepest ordinary and mountain stretches (s 13059, 13860,
17560, 36263, 38721, 42750, 45614: 0.28 to 0.31 sustained) never throws anyone: at most a scrape of 0.16 and a load
of 0.06 (just over the HUD's 0.15, so the warning can flicker there).

`node tools/tailride.mjs [--from] [--to] [--speed] [--commit]` (the autopilot, tail drag on):

- At its own pace (it brakes down faces to its trail speed), z 0 to 65000: 49 scrapes, 0 falls. Every steep drop
  scrapes 0.4 to 1.0 s at 7.8 mph; long steeps scrape 8 to 10 s at about 8.5 mph braking (lean -0.38), load 0; grand
  hills 2.8 s on the plunge. No scrape on ordinary trail or a mountain.
- `--commit`: no scrapes at all, but every long steep then ends in a 'rut' fall at 19 to 28 mph at the bottom (the
  long steeps' rut rules: see open questions).

Scenarios (scratch scripts, numbers in `tests/tailscrape.test.mjs` where pinned):

- Stopped and braking on a long steep's face: falls in 0.8 to 4 s. Stopped on a grand hill's plunge: 1.7 s. (Before
  2026-12-12; now about 6.7 s and 2.8 s on hill 61, 1.6 s on hill 13.)
- In the game (the first long steep, `?z=5760`): braking at -0.7 from the top of the face slows to a stop and falls
  'tail' about 2.8 s later (-14 health), with the scrape under 0.4 all the way: the warning before a slow fall is
  mild (the HUD line shows; the sound and dust are at a third of full). Braking at -0.5 down the grand hill's plunge
  scrapes 0.55 at 5 mph and holds.
- Committing mid-scrape recovers; dropping in committed never scrapes.
- Steep drops never throw anyone: too short to fill the load moving.
- An editor section hill of 18 m over 30 m (about 90 % descent): neutral or braking falls in about 2 to 3.4 s (2026-12-12: to 4.1 s); half lean
  scrapes and rides at 23 mph; full lean is clean at 29 mph.

The sound, measured like `tools/soundlevel.cjs` (what reaches the speaker, Low, solo; a scratch script setting
`tailScrape` on a stand-in board):

| Speed | Scrape | all dBFS | over 2 kHz dBFS | peak | crest dB |
| --- | --- | --- | --- | --- | --- |
| 3 m/s | 0 / 0.2 / 0.5 / 1 | -23.0 / -22.4 / -21.7 / -20.4 | -37.4 / -28.0 / -24.8 / -21.6 | 0.26 to 0.42 | 11 to 13 |
| 0.5 m/s | 1 | -29.2 | -34.9 | 0.14 | 12 |
| 8 m/s | 0 / 0.5 / 1 | -17.1 / -16.7 / -16.4 | -29.8 / -24.9 / -22.0 | 0.50 to 0.56 | 11 |

A full scrape lifts the whole mix by 2.6 dB at 3 m/s (0.7 at 8 m/s) and the part a phone speaker carries (over
2 kHz) by 8 to 16 dB: heard, not loud, no clipping, no crackle. It goes straight to the master like the pushback warn,
so a spoken line does not duck it. Nobody has listened to it.

The screenshots show the HUD line and the board's pitch (level and scraping on the face; nose down committed); the
dust spray does not show in a still from the software renderer (small, short-lived puffs): unverified by eye.

## What to tune first

1. `TAIL_SAFE` (how deep a moving scrape may go before it threatens a fall): the line between "scary but holding" and
   "going down". Lower it and braking down a long steep starts to throw you.
2. `TAIL_TRIM_FWD` (how much a lean lifts the tail): how much commit a face asks for.
3. `TAIL_TOUCH` (where contact starts): which faces scrape at all.
4. `TAIL_RATE` / `TAIL_SLOW` (how long the grace is), and `SCRAPE_LEVEL` for the sound.

## Test

`tests/tailscrape.test.mjs` (loosened, 2026-12-12): full stick lifts the tail within 0.5 s on hill 13's plunge and face and a long steep, Skyline and Redwood, 8 to 18 mph; hill 13 stopped down in 1.2 to 2.2 s, a push 0.6 s (stopped) or 1.2 s (5, 8 mph) after the scrape recovers; held back at 12 mph still falls, steering or not; Redwood full stick never scrapes; a 0.9 steer while pushing forward never bails, held back it does. (turning, 2026-12-10): a small steer while dragging leaves the board exactly where the centred stick does (twins, step for step), the low-speed turn and Redwood too; a hard steer is a 'tail' fall (`tailTurnFall`) within the grace and a quarter second, the hint up first, a 0.1 s flick nothing; commit and the stick turns again; riding switch the same; a board without the drag steers as ever and a committed one is never gated. Before: the numbers; ordinary trail and a mountain never scrape; stopped braking on a long steep
or the plunge falls 'tail' in time; committing recovers; committed descents are clean; braking at about 8 mph holds; the
switch mirror; the drawn pitch; Redwood; the restart above the face; health; friends bit for bit without the flag; the
voices silent until recorded (a bank without them); an editor 18 m hill. `tests/chatter.test.mjs`: the recorded lines in
voices.json word for word, the sprites under the size cap (2,000,000 B then, 3,000,000 B since 2026-12-12), and the real bank: a friend calls the scrape and cheers the
clear, the player's rider shouts the drop-in, a tail fall is `steepFall`, the cooldown, solo, a friend without the line never
picked; the commit line (below): said at the drop-in, never during a scrape or a fall, a friend's `steepFall` 1.5 to 4 s
after the player is up, never the player's, never after another cause. `tests/tailscrape.test.mjs` also checks that a
committed descent raises `dropin` first and a stopped one never does.

## Rules that must not break

- Player only (`sim.tailDrag`); off, the step is the old one exactly (friends' hashes, the section check).
- No turning while the face's scrape or the quick stop's slam is on (`TAIL_TURN_*`, `QS_LOCK`), and a hard try is a fall; the slam with the stick still never falls.
- No scrape on ordinary trail or a mountain's legs at the autopilot's pace (`tools/grades.mjs --over 0.37` lists only
  stretches shorter than `TAIL_ONSET`; `tools/tailride.mjs` shows none).
- A tail fall costs more than an ordinary fall of that speed and never more than a nosedive, never a knockout alone.
- Mirrored by `travelSign`: riding switch, the nose drags.
- Voices only through `chatter.js`; a character without a recorded line for an event is silent for it.

## The quick stop's slam

Done (`step-off.md`, "The slam"): `_tail()` keeps a face's own scrape in `sim.faceScrape` (its drag, mush, voices and
the HUD line read that); the quick stop's slam (`qsSlam`, `QS_SCRAPE`) adds its own drag and `sim.tailScrape` is the
louder of the two, so the sound, the dust, the rumble and the camera judder come with it, never the load or the HUD's
"Lean forward" line. With no quick stop `tailScrape` is `faceScrape` exactly.

## Voice lines (recorded 2026-12-03)

`STEEP_LINES` in `tools/voices.mjs`, appended to every rider's script and sprite (`docs/voices.md`, "The steep-face
lines"). The owner: "The riders should be saying something about that as well on these steeps." `steepScrape` is said to
the player while their tail drags, `steepCommit` at the drop-in (the player's own rider when it has the line, else a
friend), `steepClear` when a face is ridden out, `steepFall` after a tail fall (falls back to the ordinary fall lines).

### The commit line: at the drop-in, or after the fall

The owner (2026-12-03): "ANd the commit line is someone yelling it as you start the downhill or commenting after your fall
that you didn't commit, so before is ok and after a fall is over and a bit of a delay is ok as well".

- **Before**: `physics.js` raises `onTail('dropin')` once a face, on the way in: a face (`TAIL_FACE` 0.33 or steeper
  at three points over `TAIL_FACE_LEN` 2.5 m) `TAIL_AHEAD_T` 0.8 s of travel ahead (`TAIL_AHEAD` 2 m at least), the
  board itself still above it (its own fall under `TAIL_FACE`: not when placed mid-face) and the tail not dragging
  (`faceScrape` < 0.15). Re-armed on easy ground with no face ahead, or when the face is ridden out. Measured (the
  autopilot, the first grand hill and two long steeps, coasting at 6 m/s, cruising at 3, braking to 3 and to 1.5): it
  comes on every approach, once, about 1.5 s before the scrape where there is one. Chatter queues `steepCommit` 0.1
  to 1.5 s on, said by the player's own rider (the recorded lines are first person: "Here we go, buddy! Committing!").
  Never while the tail drags: main.js passes `chatState.scraping` (`faceScrape` >= 0.15) and a `scrape` event drops a
  shout still waiting; never while down (`!crashed`). The old phase `'commit'` (a scrape cleared mid-face) is gone
  from physics and says nothing in chatter.
- **After**: a tail fall (`cause 'tail'`, the player's) holds a friend's `steepFall` ("Tail caught it, buddy. Gotta
  commit!") in `Chatter.steepAfter` until the player is up again (`chatState.crashed` false: the ragdoll, the fade and
  the respawn over), then queues it `STEEP_AFTER` 2 s later (it may wait `STEEP_AFTER_WAIT` 2.5 s for its turn), by a
  friend within `HEAR_DIST` (measured with `tests/pileup-crew.mjs`, stopping on the first grand hill and two long
  steeps: both friends 24 to 33 m from the respawned player for the 6.5 s after it), never the player. While it waits
  no conversation starts (`hotUntil`), and it waits while the player is dragging again (`scraping`). Nothing from
  a friend during the fall (the ordinary `otherFall` is skipped when a friend has `steepFall`: one remark a fall). A
  new fall (a pile-up too), a new ride or leaving the ride drops it; another cause never says it. Solo: nothing.
  Two lines fit less well said after the rider is up: Trooper's "Tail contact. Rider down." and Bolt's "Tail scrape!
  Rider down!"; Gent's only one ("Oh dear. Sat back on that one.") does not say commit.

| Who | Scrape | Commit | Clear | Fall |
| --- | --- | --- | --- | --- |
| Rootbeer | "Tail's draggin', buddy! Lean forward!" · "Commit, buddy! Nose down!" · "Hearing that scrape? Lean into it!" | "Nose down. Send it!" · "Here we go, buddy! Committing!" · "Float on down!" | "Stuck it, buddy! Clean!" · "Ha! That was a root beer float!" · "Rode it out! Beautiful!" | "Tail caught it, buddy. Gotta commit!" · "Ooh. You sat back on that one." |
| HowLau | "You're scraping, my man! Lean forward!" · "Weight on the nose, my friend!" · "Tail down! Commit!" | "Committing, my man!" · "Nose down, here we go!" · "Trust the board. Send it!" | "Clean line, my man!" · "That's how you ride a steep!" · "Smooth! Rode it all the way out!" | "Sat back on it, my man." · "Tail grabbed you. Commit next time!" |
| Gent | "I say, you're dragging your tail!" · "Lean forward, old chap!" | "Right. Committing. Tally ho!" · "Nose down, and off we go!" | "Bravo! Clean as a whistle!" · "Splendid! Ridden out beautifully!" | "Oh dear. Sat back on that one." |
| Michelle | "Your tail is scraping! Lean forward!" · "Commit! Nose down!" · "Don't sit back! Go go go!" | "Okay, committing! Send it!" · "Nose down! Here I go!" · "No brakes! Send it!" | "Yes! You stuck it!" · "That was so clean! Counting it!" · "Rode it out! Amazing!" | "Oof! You sat back!" · "Tail caught! That one's tricky!" |
| Trooper | "Tail contact detected. Lean forward." · "Scraping. Shift weight to the nose." · "Commit. That is an order." | "Committing. Nose down." · "Descent mode. Sending it." · "Weight forward. Executing." | "Descent complete. Flawless." · "Clean run. Impressive." · "Face cleared. No tail contact." | "Tail contact. Rider down." · "Insufficient commitment detected." |
| Bolt | "Tail scraping! Lean forward, friend!" · "Commit! Nose down one hundred percent!" · "Scrape alert! Weight forward!" | "Commit mode engaged! Send it!" · "Nose down! Turbo descent!" · "Beep beep! Sending it!" | "Clean run! One hundred percent!" · "You stuck it, friend!" · "Steep cleared! Excitement maximum!" | "Tail scrape! Rider down!" · "Commitment at zero percent, friend!" |
| Ranger | "You're draggin' tail, partner!" · "Lean forward! Commit to it!" · "Don't sit back on a steep, partner!" | "Alright. Nose down. Here goes." · "Committing, partner." · "Lean in and let her run." | "Rode it clean, partner." · "Now that's how you take a steep." · "Stuck it. Nicely done." | "Sat back on it, partner." · "Tail bit you. Gotta commit." |
| Pixie | "Eek! Your tail is scraping!" · "Lean forward, speedy!" · "Nose down! Commit!" | "Wheee! Nose down!" · "Sparkle and I are committing!" · "Here we go! Send it!" | "Yay! You stuck it!" · "So clean! Sparkle is impressed!" · "You rode it all the way!" | "Oh no! You sat back!" · "The tail got you, speedy!" |
| Mannequin | "Dude! You're scraping! Lean forward!" · "Commit, bro! Nose down!" · "Bro, don't sit back!" | "Nose down, dude! Sending it!" · "Committing, bro! Let's go!" · "Full send, dude!" | "Dude! You stuck it!" · "So clean, bro!" · "Sick line, dude! Rode it out!" | "Dude, you sat back on it." · "Tail caught you, bro. Commit!" |

Gent has fewer (2 / 2 / 2 / 1): his sprite had 148,530 B left under the 2 MB limit. Rootbeer's third
scrape line is "Hearing that scrape? Lean into it!" (what the take said). Solo, only the player's own `steepCommit`
speaks (the others are a friend's). New lines go at the END of a list, as a new take.

## Open questions

- One `steepScrape` line of each rider but Gent says "Commit" (the second; HowLau's, Trooper's and Pixie's the third)
  and is still said during the scrape, as a warning. If that is the "commit line" the owner hears at the wrong time,
  those lines could move to a friend's drop-in shout (no new recording) or be left out of the scrape.

- The long steeps' sign says BRAKE!, and braking to a stop on one now throws you. Is that right (check your speed,
  never stop on a face), or should a firm brake hold?
- The autopilot (and so a cautious player braking) scrapes down every long steep and steep drop. Was the intent that
  braking down a long steep scrapes (as now, holding at about 8 mph), or that only a near stop does?
- Committing down a long steep lands you at 19 to 28 mph in the ruts at the bottom, which throws you (`rutRide`). The
  two rules pull against each other: commit, then scrub speed on the run-out.
- A quick stop on a face drags the tail (the face's rules) and now also slams it (`step-off.md`): stopped on the grand hill's plunge it still throws you.
- Nose and tail are taken as the same (riding switch drags the nose by the same numbers).

## Rules that must not break (moved from CLAUDE.md)

Must not break: the player only (`sim.tailDrag`; off, the step is the old one, friends bit for bit); mirrored by `travelSign`; no scrape on ordinary trail or a mountain; more than a fall, less than a nosedive; voices only through `chatter.js` (`STEEP_LINES`, recorded; no line for an event = silent).

Original CLAUDE.md text, before the 2026-12-03 trim (`;the rest in the write-up` boilerplate dropped everywhere):

```
Must not break: the player only (`sim.tailDrag`; off, friends bit for bit); mirrored by `travelSign`; more than a fall, less than a nosedive; the rest in the write-up.
```

### As CLAUDE.md had it (shortened there 2026-12-04, verbatim)

(the owner: "Now there is a down side of these hills and that is going down them. The tail drags and make a scraping sound and you loose control. The rider must commit and lean forward or go down hard! It is one of the hardest and most fun things to do, so we will spend some time to get it right."; then "So when heading down hill and pressing forward, the board should tilt down slightly so it is not scraping. That is why you need to commit and go! The riders should be saying something about that as well on these steeps. Most of my falls are going down these and also the most satisfying moments of riding one out.") Down a face past about 37% the tail drags until the rider leans on; stopped on it, a hard fall (cause 'tail'). `physics.js` "Tail drag", `health.js`, `audio.js` `_scrape`, `chatter.js` steep*; `tests/tailscrape.test.mjs`.

## As CLAUDE.md had it before the docs review (2026-12-05, verbatim)

Lines shortened, regrouped or corrected in CLAUDE.md on 2026-12-05 (every owner quote stays there), as they stood.

From "Tail drag":

```text
(the owner: "Now there is a down side of these hills and that is going down them. The tail drags and make a scraping sound and you loose control. The rider must commit and lean forward or go down hard! It is one of the hardest and most fun things to do, so we will spend some time to get it right."; then "So when heading down hill and pressing forward, the board should tilt down slightly so it is not scraping. That is why you need to commit and go! The riders should be saying something about that as well on these steeps. Most of my falls are going down these and also the most satisfying moments of riding one out.") Past about 37% down; stopped on it, a fall (cause 'tail'). `physics.js` "Tail drag", `health.js`, `audio.js` `_scrape`, `chatter.js` steep*; `tests/tailscrape.test.mjs`.
```

## From CLAUDE.md, Features (moved 2026-12-21, verbatim)

### Tail drag
(the owner: "Now there is a down side of these hills and that is going down them. The tail drags and make a scraping sound and you loose control. The rider must commit and lean forward or go down hard! It is one of the hardest and most fun things to do, so we will spend some time to get it right."; then "So when heading down hill and pressing forward, the board should tilt down slightly so it is not scraping. That is why you need to commit and go! The riders should be saying something about that as well on these steeps. Most of my falls are going down these and also the most satisfying moments of riding one out.") `physics.js` "Tail drag", `audio.js` `_scrape`; `tailscrape.test`.
Then (2026-12-10) "when your tail is dragging you should not be able to turn.  if you try a little it just won't turn and if you try a little harder then you will bail": `TAIL_TURN_*`.
Then (2026-12-12) "For the gran hill now I am tail dragging and then just falling.  Need to loosen up how long you can tail drag before falling a bit and check to make sure if i am pressing forward I am lifting the tail.  It could also just be a bit to steep, but want to check the first two things first": `TAIL_TURN_*`.
Details: `tail-drag.md`.
