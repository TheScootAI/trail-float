# Stepping off at a stop, and the quick stop

The owner (2026-12-03): "Is it possible that when a rider stops he steps off the board and the board drops to it's
resting position. They can keep their rear foot on and take the other foot off and put their hands on their hips? Or
maybe there is a button to do it, which would allow us to try to perform a quick stop. and then when I press forward he
puts his front foot back on and goes."

Then (2026-12-03): "The foot off at a stop is great, but the rider steps off backwards and face forward, not foot
forward.  Although if you want to leave that animation for Trooper and the Robot, it might be their signature moves?
Also, the stop button is good, but if I press that, it should be a hard slam of the back down to the ground and it will
scrape like the downhill adjustments you are doing and it will stop faster because it has the motor and the drag
stopping you.  Then the foot comes off right before it stops and you are so cool."

Then, on the foot-forward version: "right now when stopped, the rider is putting his foot in front of the board.  It
should be to the right of the board, like around the middle of the board to the right."

Then (2026-12-03): "Oh crap, I messed up.  I told you earlier that the rider should have his foot to the right of the board
when stopped, i meant left!   It is at the right distance though.  Just wrong side of the board.  And they should start in
this position when the game starts."

Both, for the player; the step-off alone (a look) for the friends. Redwood and Skyline alike.

Then (2026-12-05): "When riding switch and i hit stop the back foot needs to be the one to stop.  Right now it is making
the front food slam down." (See "Riding switch" below.)

## Why (docpass, 2026-12-12: the owner's intent, what was tried, the reasons for the numbers)

- **The owner's intent**: "Is it possible that when a rider stops he steps off the board and the board drops to it's resting position. They can keep their rear foot on and take the other foot off and put their hands on their hips? Or maybe there is a button to do it, which would allow us to try to perform a quick stop. and then when I press forward he puts his front foot back on and goes."; then the slam and foot forward ("The foot off at a stop is great, but the rider steps off backwards and face forward, not foot forward.  Although if you want to leave that animation for Trooper and the Robot, it might be their signature moves?   Also, the stop button is good, but if I press that, it should be a hard slam of the back down to the ground and it will scrape like the downhill adjustments you are doing and it will stop faster because it has the motor and the drag stopping you.  Then the foot comes off right before it stops and you are so cool."), the heel side ("i meant left!   It is at the right distance though.  Just wrong side of the board.  And they should start in this position when the game starts."), the trailing foot riding switch ("When riding switch and i hit stop the back foot needs to be the one to stop.  Right now it is making the front food slam down.") and the slam's steering lock ("Should the quick-stop slam lock steering? - Yes").
- **Kept as signature moves**: the backwards step-off for Trooper and Bolt (the owner offered it).
- **Rules**: a look only; the quick stop never falls or nosedives by itself (hill 13 is the pinned exception, `docs/next.md`); mirrored by `travelSign`.

## What happens

"Front" and "back" below are for riding forward. A quick stop riding switch swaps them end for end ("Riding switch").

- **By itself**: stood still (under `V_STOP` 0.3 m/s, on the ground, no stick past 0.15, no steering past 0.3, jump not
  held, not down, getting up, respawning or with the ambulance) for `DWELL` 0.8 s, the rider takes the **front foot**
  off (the nose foot: the left for a regular rider, the right for a goofy one, by the pose solver's mirror) and steps it
  down **beside the middle of the deck on the heel side** (+X in the board's frame: the **left** of the board seen
  from the chase camera behind a regular rider; a goofy rider, by the mirror, steps to their own heel side, the right
  of the board seen from behind), clear of the deck (36 cm out, the pad is 11.7 cm half wide; the toe about 20 cm out),
  toes turned toward the nose, the hips over the gap between the feet and opened toward the nose (0.3 rad, the chest
  0.25) so the leg that stepped back is not twisted behind the body (`OFF_FEET.side`). A foot-forward version (ahead of
  the nose) and then a toe-side one (the right of the board, the owner's slip: "i meant left!") came before and were
  dropped at the owner's word. **Trooper and Bolt** (the robots: "Trooper and the Robot ... their signature moves") keep the
  first move, the foot beside the nose on the toe side, body square (`OFF_FEET.back`, `OFF_STYLE` in `rider.js`, a
  per-id table like `GOOFY`). Then **both hands on the hips** (elbows out), and the board
  settles **onto its tail** at the Workshop's resting angle (`workshop.js` `restAngle`, computed once for the riding
  board: the rear foot stays on the tail pad and goes down with it). Eased over `OFF_T` 0.45 s (the foot goes across
  first, then down, with a 13 cm lift, so it clears the deck).
- **A new ride starts off** (the owner: "And they should start in this position when the game starts."): at boot,
  `resetTo` (Ride again, the title screen after a ride, Start at) and for each friend `Friends.place` / `set`,
  `StepOff.reset({ off: true })` puts the rider straight into the stepped-off pose (`u = w = 1`, no easing), so the
  title screen's backdrop, Ride and the first frame all show it, the board on its tail with it (`poseBoard(..., offW *
  REST)` reads the same `w` the same frame). Disabled (the title screen) it never steps off by itself, but keeps a
  standing-off rider so while the board stands still. A respawn after a fall (`respawn()`, `endFall`) is a plain
  `reset()`: back on the board, the dwell as ever.
- **Back on**: any riding input (stick either way, steering, jump), the button, rolling off faster than `V_GO`
  0.6 m/s or leaving the ground. The board gets the input the same step as ever (the step-off never touches what the
  physics is given); only the foot is still on its way back, over `ON_T` 0.3 s.
- **The button** (gamepad X / Square, key X; on a touch screen the **Stop** button down-left of Jump, 2026-12-03, `controls.md` "Touch buttons"):
  - moving, on the ground: a **quick stop**. The tail slams down onto the dirt and scrapes while the motor brakes
    (below); the front foot starts to come off `FOOT_LEAD` 0.3 s before the standstill (timed from the speed and the
    deceleration main.js passes, `speed / decel`, at least `DECEL_MIN` 2 m/s^2), still braking, so it is down as the
    board stands still, then the step-off as ever (no dwell). The button again, or a fresh push of the stick toward the way of travel past 0.5, calls the
    stop off and rides on; leaning back keeps braking;
  - stopped: off at once; off: back on;
  - in the air: nothing.
  A stick already held when the button is pressed (W held on a keyboard while tapping X) does not count as a push
  until it has been back to the middle once (`armed`), so the stop still happens.

## Riding switch (2026-12-05)

The owner: "When riding switch and i hit stop the back foot needs to be the one to stop.  Right now it is making the
front food slam down." Riding switch (`v` < 0, `sim.travelSign` -1) the slam already put the nose (the trailing end)
on the dirt, but the step-off that takes over at the standstill was written for the tail only: the board swung over onto
its tail (the LEADING end) and the nose foot (the trailing, back foot) came off, while `travelSign` itself goes back to
+1 at a standstill (physics.js, by design), flipping the slam's last moments too.

Now `StepOff.end` (+1 the tail, -1 the nose) is latched from the way of travel as a quick stop starts and kept until the
next press, step-off by itself or reset (those are all +1), so riding switch:
- the slam, the rest after it and `QS_SIT` all put the NOSE down (`stepoff.js` `boardRest(offW, slam, end, rest, slope,
  pitch)`, called by `main.js`; the nose's own resting angle, `REST_NOSE` = `workshop.js` `restAngle(board, 1)`);
- the TAIL foot (the leading one) comes off and the nose foot stays on its pad (`rider.js` `_solve`: `offAnk`,
  `foot[1]`), everything about the step mirrored fore and aft: `OFF_FEET` z, `hipZ`, the foot's yaw toward the tail,
  the hips and chest opened toward the tail (the mirror of the riding facing, `-(0.32 + turn)`, `-(0.62 + chest)`), the
  head toward the tail. x is untouched (the heel side is the heel side either way), and goofy goes through its own mirror
  as ever, so a goofy rider's tail foot is the left.
- Forward (`end` +1) every number is bit for bit what it was (pinned: `boardRest` against the old expression over a
  whole stop). The step-off by itself, a press stood still and a new ride's start pose are always +1, and the friends
  never press: unchanged. The dust and the scrape sound already follow `travelSign` and stop under 0.3 m/s, before the
  flip: unchanged.

Measured (`tests/stepoff.test.mjs`, the trailhead, 5 m/s): before, switch, the deck was nose down by 0.27 rad through the
braking and then tail down by 0.35 from the standstill on (the leading end); now the trailing end is down by at least
0.25 rad from 0.15 s after the press to 4 s on, both ways. Stills (`?play&frames=3`, side on from the heel side): forward
and switch, mid-slam and stood off.

## The quick stop's numbers (physics.js `QS_*`)

While `sim.quickStop` is set (main.js copies `stepOff.braking` every tick, before the physics steps) and the wheel is
on the ground, the lean's traction demand is replaced by a brake of `quickBrake(sa)`: `QS_BRAKE` 4.4 m/s^2 (the motor's
`A_PEAK`) from `QS_FULL_V` 8 m/s (18 mph) up, tapering (smoothstep from 0.5 m/s) to `QS_SOFT` 2.0 near a standstill.
Rolling resistance and drag come on top as always.

**The slam** (`physics.js` `qsSlam`, `QS_SCRAPE`, `QS_SLAM_RATE`): the trailing end (the tail; riding switch the nose)
goes down on the dirt in about a tenth of a second and drags `QS_SCRAPE` 2.4 m/s^2 on top of the motor (the dirt,
outside the motor's `-A_PEAK`), fading out under 1 m/s. It sets `sim.tailScrape` (so `audio.js` `_scrape`, the dust
spray, the `scrape` rumble and the camera judder come with it) but never `tailLoad` or `faceScrape`: no HUD "Lean
forward" line, no tail voices, never a fall by itself. In the air it lifts (`QS_LIFT_RATE`), a crash clears it.
**It locks the steering** (the owner, 2026-12-12: "Should the quick-stop slam lock steering? - Yes"): while the slam
is down past `QS_LOCK` 0.5 and the board still rolls (over `QS_END`), the tail drag's turn lock holds (`tail-drag.md`,
`TAIL_TURN_*`): a little stick turns nothing, a hard one throws the rider (cause 'tail'; the HUD "Tail slammed: no
turning"). Only the stick does that: the stop itself still never falls. Player only (`tailDrag`), mirrored by
`travelSign`; a quick stop held at a standstill locks nothing. `tests/stepoff.test.mjs` "the slam locks steering".
`main.js` draws the board tipped by `qsSlam` to the slope plus the resting angle (`REST`, the bumper on the ground),
handing over to the step-off's own `offW * REST`; the rider sits a little down and back over it (`rider.js` `QS_SIT`).

Measured on the trailhead (`tests/stepoff.test.mjs`; flat, Skyline, the same with tail drag on or off):

| From | Before the slam | With the slam | Peak deceleration now |
| --- | --- | --- | --- |
| 25 mph | 2.88 s, 13.3 m | 1.75 s, 8.6 m | 8.36 m/s^2 (4.4 + 2.4 + drag + rolling) |
| 20 mph | 2.41 s, 9.2 m | 1.46 s, 5.9 m | 7.89 |
| 15 mph | 1.96 s, 5.9 m | 1.16 s, 3.6 m | 7.14 |
| 24 mph (Redwood) | 2 to 3.2 s | 1.3 to 2.1 s | |
| 12 mph | 1 to 2.4 s | 0.7 to 1.4 s | |

**On a steep face** the face's own rules still apply (`tail-drag.md`). A sweep (scratch script, base 1b8be58 against
this): quick stops started where the face falls 0.35 per metre or more, on every long steep, the grand hills and the steep
drops of z 0 to 31200, from 8, 10, 15 and 20 mph (164 runs), then nothing pushed for 8 s:
- now **no run falls while the board is still moving** (pinned: `tests/stepoff.test.mjs`); before, two on the grand
  hill's plunge (8 and 10 mph) never managed to stop and fell 'tail' moving;
- the slam stops the board sooner, so higher up the face: on the plunge (6 runs) it then stands still on 0.48 per metre
  and the tail load fills ('tail', 0.1 to 0.3 s after the stop), as braking to a stop with the stick there already does
  at base; on three long-steep spots from 8 mph, left with nothing pushed, the board rolls away down the face and crosses
  a rut over 10.7 mph ('rut', about 6 s after the stop; base, from its lower stop, did the same on two of the three, also
  about 6 s after, given 16 s). In the game the foot goes back on as it rolls (`V_GO`) and a player holds the brake;
- steep drops: no fall either way.
So nothing new is thrown by the slam itself (it adds no load); stopping on a face too steep to stand on is the existing
rule. (Since 2026-12-10 hill 13 is the owner's, 76 % plunge and 54 % face: there a quick stop slams and slows but the tail throws you at 0.9 to 9 mph; the face test rides hill 61 and the long steep, and hill 13's own test pins that as measured, an open question for the owner: `grand-hills.md`.)

- It is the motor braking, so it is within `-A_PEAK` with the slope's hold: down a steep it stops more slowly, up one
  more quickly. It never falls by itself: the brake replaces the lean, overload drains (it counts as easing off), a
  speed wobble in progress counts as saved (`SW_EASE`'s rule), and nothing about it reaches `crash()`.
- The rider is seen leaning back (`QS_LEAN` 0.6 of full, fading out between 3 and 0.5 m/s so the standstill hold
  catches the board) and under `QS_END` 0.3 m/s the board is held still (no rolling back the other way).
- Riding switch it is mirrored like every other law (`sw = travelSign`); the switch stop is within 0.25 s of the
  forward one at 5 m/s.
- With `quickStop` false the step is arithmetically what it was (the friends' hashed rides in `tests/taunt.test.mjs`
  and `tests/buddy.test.mjs` are unchanged; `physics` and `jump` pass as before).

## Code

- `src/rider/stepoff.js` (no three.js, no DOM): `StepOff` (`state` 'on' / 'stopping' / 'off', `w` 0..1 eased,
  `braking`, `press()`, `reset({ off })`, `enabled`) and `STEP` (the constants above). One per `Rider` (`rider.stepOff`).
- `src/main.js` `tick()`: steps the player's from the input it is about to hand the board (`inp`: the sticks, or the
  autopilot), with `enabled` only while riding (the title screen's backdrop never steps off by itself; a new ride's standing-off pose stays) and `busy` for a fall,
  getting up, respawning and the ambulance; sets `sim.quickStop`; then `poseBoard(board, sim, rider.offW * REST)`.
  Paused, dt is 0: it stays as it was. `doStepOff()` is the button (`'stepoff'` action, `pad:x` riding). `REST` is
  `restAngle(board).angle` once at boot. Debug: `__tf.stepOff()` presses the button; `__tf.rider.offForce = 0..1`
  poses it without waiting.
- `src/rider/physics.js`: `quickStop`, `QS_BRAKE`, `QS_FULL_V`, `QS_SOFT`, `QS_LEAN`, `QS_END`, `quickBrake`; the slam
  `qsSlam`, `QS_SCRAPE`, `QS_SLAM_RATE`, `QS_LIFT_RATE`, `faceScrape` (a face's own scrape) vs `tailScrape` (either).
- `src/hud.js`: the "Lean forward — tail dragging" line reads `faceScrape`, so a quick stop never shows it.
- `src/rider/board.js` `poseBoard(board, sim, rest)`: `rest` rad more nose-up about the axle (0 riding).
- `src/rider/rider.js` `OFF_FEET` (`side`, `back`), `OFF_STYLE` / `offStyleOf(id)` (Trooper and Bolt `back`), set as
  `rider.offStyle` next to `goofy` in `main.js` and `friends.js`; `QS_SIT` (sitting back over the slam, `sim.qsSlam`).
- `src/rider/rider.js` `_solve` (all by `offW`, 0 riding, so the riding pose is bit for bit as before): the nose ankle
  and foot (`OFF_FEET[offStyle]`: side x +0.36 (the heel side), z 0.02 in the base frame, the foot 0.4 rad toward the
  nose, the hips turned 0.3 and the chest 0.25 rad toward the nose, 12 cm toward the heels, 6 cm back; the ground under
  it from `x * sim.cross`, so the sign follows; back x -0.2, z 0.36, 0.45 rad, square, 6 cm toward
  the toes, 5 cm forward; on the ground under it from `sim.slope` / `sim.cross`), the hips 3 cm lower, the spine half as bent,
  then the whole body lowered if either leg would be stretched past `OFF_REACH` 98.5% of its length (any character's
  proportions), the hands to the sides of the pelvis (`rC` 0.17 m, 9 cm up the spine, 3 cm forward) with the elbow
  poles out and back, the riding-straight motion (`idle.js`) scaled by `1 - w`. A goofy rider's `_ms` copies
  `slope` and `-cross`. `startFall` and `endFall` reset it; `offW` is 0 in a fall.
- `src/rider/friends.js` `update()`: each friend's own `StepOff` from their board (`sim.thr`, `sim.steer`,
  `sim.jumpHeld`), never the button, never while peering down a steep drop (`peer`), only while riding
  (`stepOffOn`); `poseBoard(..., r.offW * this.rest)`. Read only: nothing goes back into `buddy.js`, so their
  riding and timing are exactly as without. A friend waiting for the player (lead, stopped) steps off about a second
  after stopping, and steps back on as soon as their own lean starts the board (the foot follows for 0.3 s while
  they already roll).
- Input: `input.js` key X -> `'stepoff'`; `padnav.js` `ACTIONS.riding.x`, `controlsHelp` (pad, keys, touch rows).
  `index.html`: the desktop hint (`X stop`), the Settings step's key and touch rows (folded into existing rows: the
  title screen's height is unchanged). `README.md` controls table.

## Tests

`tests/stepoff.test.mjs` (also: the slam's times and distances from 25 / 20 / 15 mph, the scrape without load or face,
tail drag on and off, lifted in the air and by a crash, a raw board untouched, the face rule on the grand hill's plunge;
the foot timed to the deceleration, called off at the last moment; who steps off how; a new ride starts off
(`reset({ off: true })`, kept while disabled and stopped), a fall's reset does not, a push puts the foot back on; both
moves regular and goofy, three leg lengths, the side foot beside the middle of the deck (within 15 cm of the axle
along it), 33 to 40 cm out on the heel side (regular +X, goofy -X), the toe and knee clear of the deck, the hips over
the gap, the rear knee toward the toe side, the rider facing the toe side opened toward the nose; the slam pose with both feet on the
pads): the dwell and the ease; nothing while moving, holding a stick, steering, jump held, in the
air, busy or disabled; any input steps back on at once and the board moves off as from any standstill; the button
off at once and back on; a stick held through the press waits for the middle; the quick stop's state machine
(braking, then off; a push forward or the button calls it off; riding switch forward on the stick is back: still
braking; never in the air; a fall ends it); the numbers on the real board (25 mph, pushback, Redwood, 12 mph,
switch: no fall, no overload, never rolls back, held still after); then through the real pose solver, regular and
goofy, three leg lengths: legs keep their length, the nose foot on the ground (side: beside the middle of the deck on the heel side; back: ahead on the toe side), the rear on the
tail pad, hands on the hips with the elbows out, standing; and riding (`offForce` 0) the pose is exactly as before.
Riding switch: the end latched (`end` -1, kept at the standstill, +1 again forward, by itself, stood still, reset); the
trailing end down the whole stop, both ways, through `boardRest`; the switch pose regular and goofy, both styles, three leg
lengths (the tail foot off, the nose foot on its pad, the fore-and-aft mirror of the forward pose within 2 cm), the switch
slam with both feet on their pads.
`tests/padnav.test.mjs` (X riding is `stepoff`, listed in every Controls group), `tests/input.test.mjs` (key X).

## Not verified here

Feel, frame rate, a real controller and touch (no GPU, no pad, no phone here); the slam's sound, rumble and how hard
it feels (`QS_SCRAPE` is the number to tune; nobody has heard or felt it). Stills of the toe-side step (the version before "i meant left!"; `?frames=3`,
`tools/shot.cjs`, `__tf.view`): Rootbeer side on, from above and from the chase camera, and at the moment a quick stop
ends (the foot already planted beside the deck); Ranger (goofy) from his toe side and from the chase camera (he steps to
the left of the board); Trooper's first move from the chase camera; Rootbeer mid-slam at 7 mph side on and from the chase camera (tail on the
dirt, nose up, the dust behind). The first version's stills: Rootbeer (regular) side on,
from behind and from the chase camera; Ranger (goofy) side on and from the chase camera; after an 18 mph quick stop.
Every ride now begins stepped off (the title screen too), the player and the friends. Stills of the heel-side step
(2026-12-03, `?play&frames=3`, the start line): Rootbeer from the chase camera and from behind (the foot on the ground
to the left of the board), side on from the heel side; Ranger (goofy) from behind (to the right of the board);
Trooper from behind (beside the nose, unchanged); the title screen (Rootbeer, HowLau and Gent all stood off); and
0.4 s of a push forward (back on, rolling).

## Rules that must not break (moved from CLAUDE.md)

Must not break: a look only (the input reaches the board the same step; friends' rides unchanged); the quick stop never falls or nosedives, mirrored by `travelSign`, never in the air; X (or the touch Stop button) while riding only.
The slam never builds `tailLoad` and never shows the face's HUD line (`faceScrape`); without a quick stop `tailScrape` is the face's alone; the step-off move is per character (`OFF_STYLE`), mirrored for goofy riders.

Must not break: a look only (the input reaches the board the same step); the quick stop never falls or nosedives, mirrored by `travelSign`, never in the air; X (or the touch Stop button) while riding only.

## The CLAUDE.md entry in full

Moved here word for word on 2026-12-03 to make room in CLAUDE.md (the owner's quotes stay there too).

Then: "The foot off at a stop is great, but the rider steps off backwards and face forward, not foot forward.  Although if you want to leave that animation for Trooper and the Robot, it might be their signature moves?   Also, the stop button is good, but if I press that, it should be a hard slam of the back down to the ground and it will scrape like the downhill adjustments you are doing and it will stop faster because it has the motor and the drag stopping you.  Then the foot comes off right before it stops and you are so cool." The quick stop slams the tail (`QS_SCRAPE`, never builds `tailLoad`; the HUD line reads `faceScrape`), the foot comes off just before the stop; foot forward except Trooper and Bolt (`OFF_STYLE` in `rider.js`). Then "i meant left!   It is at the right distance though.  Just wrong side of the board.  And they should start in this position when the game starts.": the foot is on the heel side (left from behind), goofy mirrored; a new ride starts stepped off.

### As CLAUDE.md had it (shortened there 2026-12-04, verbatim)

(the owner: "Is it possible that when a rider stops he steps off the board and the board drops to it's resting position. They can keep their rear foot on and take the other foot off and put their hands on their hips? Or maybe there is a button to do it, which would allow us to try to perform a quick stop. and then when I press forward he puts his front foot back on and goes.") Stood still 0.8 s, no input: front foot down, hands on hips, board on its tail; X / Square or key X: a quick stop moving, off / on stopped. `rider/stepoff.js`, `physics.js` `QS_*`, `rider.js`, `poseBoard(…, rest)`; `tests/stepoff.test.mjs`.

## As CLAUDE.md had it before the docs review (2026-12-05, verbatim)

Lines shortened, regrouped or corrected in CLAUDE.md on 2026-12-05 (every owner quote stays there), as they stood.

From "Step off at a stop, quick stop":

```text
(the owner: "Is it possible that when a rider stops he steps off the board and the board drops to it's resting position. They can keep their rear foot on and take the other foot off and put their hands on their hips? Or maybe there is a button to do it, which would allow us to try to perform a quick stop. and then when I press forward he puts his front foot back on and goes.") By itself at a stop; X / Square or key X: the quick stop. `rider/stepoff.js`, `physics.js` `QS_*`, `rider.js`, `poseBoard(…, rest)`; `tests/stepoff.test.mjs`.
```

## From CLAUDE.md, Features (moved 2026-12-21, verbatim)

### Step off at a stop, quick stop
(the owner: "Is it possible that when a rider stops he steps off the board and the board drops to it's resting position. They can keep their rear foot on and take the other foot off and put their hands on their hips? Or maybe there is a button to do it, which would allow us to try to perform a quick stop. and then when I press forward he puts his front foot back on and goes.") `rider/stepoff.js`, `physics.js` `QS_*`, `rider.js`; `stepoff.test`.
Then: "The foot off at a stop is great, but the rider steps off backwards and face forward, not foot forward.  Although if you want to leave that animation for Trooper and the Robot, it might be their signature moves?   Also, the stop button is good, but if I press that, it should be a hard slam of the back down to the ground and it will scrape like the downhill adjustments you are doing and it will stop faster because it has the motor and the drag stopping you.  Then the foot comes off right before it stops and you are so cool." Then "i meant left!   It is at the right distance though.  Just wrong side of the board.  And they should start in this position when the game starts.". Then "When riding switch and i hit stop the back foot needs to be the one to stop.  Right now it is making the front food slam down.": the trailing end and foot (`StepOff.end`). Then "Should the quick-stop slam lock steering? - Yes": `QS_LOCK`.
Details: `step-off.md`.
