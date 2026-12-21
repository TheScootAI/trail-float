# Long steeps and rut sections

The full write-up (CLAUDE.md's "Long steeps" entry keeps the rules that must not break). Paths are from the repository root.

The owner asked for them: "The steeps you have are ok, but i was thinking of much longer steeps.
Like 25 meter long steeps with ruts. Leave the ones you have though. That first one is a good intro
one." After riding the first version: "The long steep is not steep at all. It needs to be really
steep and long. The ruts were nice. I would actually add those in some more places and we need to
slow through them and they can rock your board sideways if you don't pick the right lines."

So there are three things here: long steeps (rebuilt steep and long), rut sections (ruts on ordinary
tread, every couple of km) and rut physics (ruts that rock or throw a rider who crosses them fast).
The short steep drops (`docs/features/steep-drops.md`) are untouched: 26 in 31 km at s 353, 1712,
2447, 3253... (the test pins them).

Code: `land.js` `trailLongSteeps` / `trailLongSigns` / `trailRutSections` / `rutAhead` / `rutHeight` /
`inLongSteep` / `longCut`, `physics.js` "Ruts" (`RUT_PULL`, `RUT_ALIGN`, `RUT_SAFE`, `RUT_BAIL`, `RUT_CROSS_V` / `_SIN` / `_CLIMB`, ...,
`rutSpeed`, `RUT_HOLD`), `world/ruts.js`, `world/signs.js` (LONG STEEP); tests
`tests/longsteep.test.mjs`, `tests/ruts.test.mjs`.

## Why (docpass, 2026-12-12: the owner's intent, what was tried, the reasons for the numbers)

- **The owner's intent**: "The steeps you have are ok, but i was thinking of much longer steeps. Like 25 meter long steeps with ruts. Leave the ones you have though. That first one is a good intro one."; then "The long steep is not steep at all. It needs to be really steep and long. The ruts were nice. I would actually add those in some more places and we need to slow through them and they can rock your board sideways if you don't pick the right lines."; then "The rutty section looks good, but that is where if I go into the rut that should cause me to fall."
- **Tried and rejected**: the first long steep was too gentle (the owner's second quote); the ruts at first only slowed and rocked the board, then a groove became a fall.
- **The numbers come from the owner**: a wall climbed across a groove throws from 10.7 mph (the owner: "make 10mph be the limit before falling instead of 8mph"; it was 8, Redwood at 10 changing lines fell 34 of 34); over 15 mph in a groove is a fall ("you should not be able to ride in a rut over 15mph.  You will wobble and hit the side and fall for sure.").
- **Friends never bail in ruts**: a rule since 2026-12-01; reason not recorded.

## Long steeps

- **Shape**, in metres of trail from the lip (`t`, through an arc-length table in the record, `d.S`):
  a climb of `cin` m (26 to 90, as long as what it climbs needs: straight at `LONG_RAMP` 0.18 between
  quadratic eases over `LONG_EASE` 0.3 of it, `ramp()`), 8 m of level run-up (`LONG_LEVEL`: friends
  stand 2.6 and 6.2 m back), a lip rolling over on an 11 m radius (`LONG_LIP_R`: no air below about
  10 m/s), a face held at `grade` for most of `len`, a 10 m transition (`LONG_OUT`), 12 m level
  (`LONG_FLAT`) and a climb of `cout` m back up to the land. The seeded face is 42 to 52 m at 0.37 to
  0.44; where the land will not take it the picker tries shorter faces (6 m less, then 36), gentler
  ones (0.03 at a time, down to `LONG_GRADE_MIN` 0.33) and other splits of fill and cut (`share`
  0.38, 0.25, 0.5 raised, the rest dug), and of the sites in a slot (every 2 m that passes the rules,
  sorted by how far the land itself falls, the first `LONG_TRY` 14) keeps the one that falls
  furthest (stopping at `LONG_GOOD` 14 m). The run-up is raised at most `LONG_FILL` 7 m, the bottom
  dug at most `LONG_CUT` 12 m; nothing in the footprint but the face is steeper than `LONG_EASY`
  0.24 per metre, the land under it included.
- **Measured** (z 0 to 31200, 43.4 km of trail): four, at s 5816, 13163, 19368 and 27926 (7.7, 17.1,
  25.3 and 36.6 km of trail in; `?z=5760` starts you 56 m before the first lip): faces 43 to 47 m at
  0.35 to 0.39 (19 to 21 degrees), falling 12.8 to 14.9 m; footprints 159 to 186 m of trail. Over
  65 km, eleven: faces 36 to 49 m, 0.35 to 0.45 at their steepest (20 to 24 degrees), falling 10.9
  to 17.2 m. The first version: eight in 31 km, 22 to 29 m at 0.21 to 0.32, falling 3.5 to 6.9 m.
- **Fewer than before, and why**: a footprint is 110 to 170 m where it was 125 m with 3.5 m of cut
  (a 14 m fall needs about 10 m of cut and fill and the climbs to match), and the places, their
  landmarks and the short steep drops leave few windows that long. Sharing more trail with them
  would mean moving a short one (not allowed) or building in a place's zone. Rut sections make up
  the numbers: ruts every couple of km.
- **The ground either side** (`longCut`): the design's cut or fill (`d.off`, kept per half metre of
  the arc-length table) is carried out across the hillside on `offTrail` (single-valued: a wide
  shape), whole to 3 m from the centre line and easing back to the land over 4 + 2.6 m per metre of
  it (34 m at most). The face runs down a gully between banks of the land's own slope, not a trench
  between walls. It is added to `wild` in `groundHeight`, so the tread's blend, the trees and
  everything else sit on it.
- **Physics on the face**: the rider's unconscious hold (`SLOPE_HOLD`) gives out on a long face:
  wherever there are ruts (`_g.r > 0`) it holds no more than a 0.22 grade would ask (`RUT_HOLD`),
  so the rest of the slope pulls the board on unless the rider leans back. Braking (`A_BRAKE`,
  capped by `A_PEAK` 4.4) still beats the face: full lean back nets about 0.8 to 1.0 m/s^2 of
  braking at 0.38 to 0.44. Rut sections are level, so it changes nothing there.
- **How it rides** (all eleven, `tests/longsteep.test.mjs`): held at 3 or 6 m/s (the autopilot's
  cruise) the wheel never leaves the ground and reaches the bottom at that speed; full brake from
  6 m/s at the lip stops 8.7 to 11.2 m down the face; let go at the lip it runs away, 7.7 to 9.5 m/s
  at the bottom from 3 m/s (17 to 21 mph), 8.3 to 9.6 from 6, 8.1 to 9.7 from 9, often into the
  pushback beep (no lean, no nosedive). Held full lean from 9 m/s: 5 of the 11 nosedive, 4 are
  thrown by the ruts, 2 reach the bottom over 22 mph. A hop at 9 or 11 m/s lands on the face.
  (Those are raw boards. The player's board also has the tail drag, `tail-drag.md`: rolling down
  braking lightly at 6 to 8 mph scrapes and holds, but braking to a stop on the face, or nearly,
  drags the tail and throws the rider in 1 to 4 s.)
- **Where** (`makeLong`, by arithmetic on the place records and `smoothBase` alone, never the ground
  nor a landmark): one per slot at most, never before `LONG_START` (1000), `LONG_SPACING` (800 m)
  after the last, its footprint `LONG_CLEAR` (40 m of trail) from every short steep drop's (which
  never move), never in a place's zone (mountain, Sidewinder, great lake, the tread levelled for
  water, a cabin, a meadow's middle: 56 m), a pump track or a power line's cut; the run-up, face,
  run-out and half of each climb (the core) clear of every other landmark's 70 m; the face on no
  bend tighter than 20 m, the footprint none tighter than 16; the land falling -0.08 to 0.22 across
  the face, near level before, not climbing hard beyond.
- **Everybody else**: `steepAhead` returns a long steep too (`kind: 'long'`, the same fields), so
  `steepSpeed` (followers at `V_ROLL` from 1.5 m before the lip to the bottom), buddy.js `_ponder`
  (friends stop at the lip, dropWait / dropGo / dropCheer) and passersby.js `steepLimit` (traffic
  at 3.2 m/s on the face; a passer-by spawned in it starts at that speed) need nothing new. Down the
  run-out the ruts go on (`rutEnd`, 18 m past the bottom) and `rutSpeed` holds followers to `V_RUT`.
  No ranger post stands anywhere in the footprint (`postSpotOk`: `a` to `b`), no skills feature
  within 20 m of it, wildlife keeps 10 m off its tread (`blocked`, `inLongSteep`), no berms, rocks,
  roots, kickers or ledges in it.
- **The LONG STEEP sign** (`kind: 'longsteep'`, seventh column of the sign atlas's top row): LONG /
  STEEP, BRAKE! (large), RUTS · GO SLOW and a steep face with two ruts, `LONG_SIGN_LEAD` 50 m of
  trail before the lip (it was 35: there is braking to do), its post solid.

## Rut sections

- **What**: 25 to 60 m of ordinary tread worn into two or three grooves (8 to 14 cm deep, 0.28 to
  0.38 m wide), the same `rutAt`, strip (`world/ruts.js`) and physics as a long steep's. The lines
  are not straight: in a **wander** section (6 of 13) they sway across the tread together (0.18 to
  0.28 m for two, 0.1 to 0.15 for three, over 18 to 30 m), in a **cross** (6) two grooves swap sides
  on a long diagonal (0.8 m over 14 to 20 m), in a **fork** (1) one groove splits, the branch heads
  for the middle and the old line peters out. Riding a groove is smooth; riding straight down the
  middle, or changing grooves, crosses ridges.
- **Measured** (z 0 to 31200): 13, the first at s 5373 (7.2 km of trail in, `?z=5345`), then
  8890, 9517, 11598, 12135, 12782, 14136...; 0.6 to 12.9 km of trail apart (the long gap is where
  the brush runs are), 2.8 on average (34 in 65 km).
  Re-measure with `node tools/where.mjs ruts`.
- **Where** (`makeRutSec`, by arithmetic on place records, `smoothBase`, the curvature and the long
  and short steeps' records; never the ground, a landmark or anything that reads `ordinary()`): one
  per slot at most (`RUT_KEEP` 0.85), never before `RUT_START` (1400: past the tutorial signs and the
  bonk sign's rock), `RUT_SPACING` (450 m of s) from the end of the last, clear of every place's
  zone (as a long steep; a great lake 300 m either side of its middle), a pump track (20 m), a power line (80 m), a short steep drop's or long
  steep's footprint or a brush run's (`RUT_CLEAR` 20 m; brushplan.js is picked first and never reads this); no bend on it or 12 m either side tighter than 24 m (so no
  berm of a real corner is lost: berms are not built in a rut section); level
  (the land within 0.08 across it). Other landmarks do not matter: ruts change only the tread.
- **Inside** (`rutZone`, eased over 12 m): `ordinary()` is 0, so no rollers, kickers, ledges, rocks
  or roots; the shoulder's lumps are swept off. Skills features keep 10 m clear (`skillplan.js`).
  No berms either (`bermStrength` reads `rutZone`).

## The ruts themselves

- **Shape** (`rutAt`): cosine grooves; their floors lie at the tread, the ridges between and the spoil
  either side (out to 0.4 m past the outer walls, never past 1.45 m from the centre line) stand
  proud. **They are in `surfaceHeight` (what a wheel rides on), not `groundHeight`**: the finest
  terrain tile has a vertex every 0.5 m. `out.rh` is the ruts' height under the point, `out.g` how
  far down a groove it is, `out.ra` the direction the groove runs (an angle off the trail's heading),
  `out.r` the strength along. A long steep's grooves wander 5 to 10 cm, start 0.5 m over the lip and
  fade out 18 m down the run-out; a section's deepen over its first 4 m and fill in over its last.
- **Drawn** (`world/ruts.js`): one fine strip per long steep or section (0.06 m across, 0.2 m along,
  sampled from `surfaceHeight`, 2.5 cm proud) over a ground that stays whole, in the ground's own
  material (`terrainVariant`), grooves darker, ridges paler, a scatter of grit. Built within 650 m
  of z, dropped beyond 800; receives shadows, casts none.
- **Held in a groove** (`BoardSim.step`, only where `_g.r > 0`): the walls, measured +-`RUT_E` 0.07 m,
  turn a free wheel back down into the groove (`RUT_PULL` 0.36 of g * wall slope) and the floor turns
  it to run along it (`RUT_ALIGN` 3.5/s, toward the groove's own line, `ra`). Both fade with the
  steer. At walking pace a wheel left alone stays in its groove and a steer of 0.5 gets out in 2.5 to
  5 m.
- **Crossed** (`BoardSim._ruts`, "Ruts" in the header of `physics.js`): each climb over a ridge or the
  spoil is one crossing, scored as the crest is passed: kick = (the most the wheel moved across the
  groove's line on the way up, m/s) * (the height climbed, m) * smoothstep(`RUT_SAFE` 3.4 m/s,
  `RUT_HARD` 5.4 m/s, speed). Under about 8 mph nothing happens: slowing down is the answer. Over
  `RUT_KICK_MIN` 0.02 a kick rocks the board and rider (the knock's wobble of "Consequence":
  `wobbleRoll`, `RUT_WOB` 6 of its severity per unit, toward the side the wheel was crossing to), turns
  the nose `RUT_YAW` 0.5 rad per unit back toward the groove's line, scrubs `RUT_SCRUB` 0.5 of the
  speed per unit, shakes the camera and thumps (`sim.onRut`). One kick over `RUT_BAIL` 0.2, or kicks
  piling up past `RUT_STACK` 0.32 (they fade at 2.2/s), throws the rider: cause `rut`, the full-body
  ragdoll thrown over the side it was rocked to (`rider.js`), the calm wipe-out camera, a "Rutted!"
  toast and the HUD's "Rutted! Slow down and ride one groove". Riding faster than 8 mph in ruts the HUD
  says "Ruts: slow down, pick a line". Riding switch is the same (the angle is taken either way along
  the groove); the verdict does not depend on the time step (a rate, and one score per crest).
- **Going INTO a rut is a fall** (2026-11-30; the owner, of the rut sections: "The rutty section looks good,
  but that is where if I go into the rut that should cause me to fall."). The kick alone threw a rider
  only at a hard angle and speed, so crossing a groove at an ordinary pace just rocked or slowed.
  Now a crossing is also a throw (cause `rut`, damage by speed as for any rut fall) when the climb was
  over a real wall and across the groove, at ordinary speed, whatever its kick: on the way up the wheel
  went at least `RUT_CROSS_V` 4.8 m/s (10.7 mph; first 3.5, 7.8 mph), the nose got at least `RUT_CROSS_SIN` 0.17 across
  the groove's line (9.8 degrees) and the wall was at least `RUT_CROSS_CLIMB` 0.06 m. The speed and
  angle are the largest on the way up (a wheel slows and is turned back down climbing a wall, so
  the crest's own values undercount). A wheel thrown off a wall clean across the strip counts too (the
  climb is scored where the ruts end, `_rutCrossed`). The kick, its rock, `RUT_BAIL` and `RUT_STACK` are
  unchanged and still apply. Friends (`rutFalls` false) never bail.
  Measured over the 9 crossable (not fork) sections in 31 km, three starting lines across, both
  ways across, three places along (162 crossings a cell; share thrown, before to after): at 8 mph
  (3.6 m/s) 12 degrees 0 to 91 %, 15 degrees 0 to 98 %, 20 degrees 0 to 100 %; at 10 mph (4.5 m/s) 12 degrees
  0 to 96 %, 20 degrees 0 to 100 %; at 16 mph 12 degrees 19 to 96 %, 20 degrees 88 to 100 %; at
  25 mph 12 degrees 86 to 98 %, 30 degrees 64 to 96 %. Shallower, after: 10 degrees across 75 to 93 %
  by speed, 8 degrees 22 to 70 %, 5 degrees 5 to 23 % (a gentle line is rocked,
  the groove turns the wheel; the nearer it is to following the groove the less it throws). At 3.3 m/s
  (7.4 mph) 0 to 2 %, and those are boards a downhill section carried past 3.5 m/s on the way. A
  wheel following its groove from the start of a section at 6 m/s is never thrown (0 of 27); at 9 m/s
  1 of 27; at 13 m/s (29 mph) 8 of 27 where it was 6 (a wander section's groove wanders faster than a fast wheel
  follows it: it climbs its own wall at 5 to 11 degrees; this is the unavoidable overlap with a
  crossing: no wall size or angle separates them). Redwood at 10 mph changing lines every 1.5 s
  crosses the grooves 8 to 16 degrees across (median 12): now thrown in 34 of 34 sections in 65 km
  (was 0), at 20 mph in 22 of 34 (was 5). Redwood holding a line: 0 at 10 and 20 mph (20 mph: 34 of 34 since 2026-12-01, below). (A Redwood rider
  who wants to pass a rut section picks a line and keeps it, or slows to 7 mph.)
- **What that gives** (every crossable section, `tests/ruts.test.mjs`, a 12 cm ridge for the angles):
  7 mph at any angle up to 45 degrees: nothing; 10 mph at 20 degrees: rocked about 4 degrees,
  never thrown by the kick alone (it takes about 37 degrees; since 2026-11-30 from 8 mph a wheel
  that climbs a groove wall 10 degrees or more across is thrown anyway, see above); 12 mph at 25 degrees: thrown at every site; 20 mph at
  15 degrees: thrown at every site. Riding straight down the middle at 25 mph rocks the board in most
  sections and throws nobody (since 2026-12-01 it throws the rider in every section: "Over 15 mph in a groove" below); weaving through at 25 mph throws 2 of 34 (10 of 34 since 2026-11-30), at 7 mph none. Redwood
  (before 2026-11-30; see above for now): changing from one side of the tread to the other every 1.5 s
  threw nobody at 10 mph, 5 of 34 at 20 mph. A long steep's face held at
  4 m/s keeps the wheel in its groove; climbing out at 7 m/s (16 mph) with a steer of 0.7 throws the
  rider at 4 of the 28 grooves in 65 km.
- **Everybody else**: followers (the autopilot, the menu backdrop, the friends) slow to `V_RUT`
  3.2 m/s through ruts (`rutSpeed` in `trailSpeed`: braking for them from 40 m out), under
  `RUT_SAFE`, so a crossing never kicks; and a friend's board has `rutFalls` false, so even a hard
  crossing (going back to a fallen player) only rocks it. The trail traffic is not on boards and
  ignores ruts.

## History and not checked

- **A bug fixed on the way** (first version): `groundHeight` kept `nearestTrail`'s answer in a shared
  object that the first look at a not-yet-sited landmark overwrote; it keeps its own copies now, and
  `surfaceHeight` has its own scratch object.
- **Not checked** (no GPU, no phone here): how scary the face feels at speed, how the rock reads in
  motion and with a thumb on the stick, the thump, frame rate with a strip on screen. Not built: a
  sound of its own for the ruts, a RUTS warning sign before a section (riders see the ruts and the
  HUD says so), loose rocks in them.


## 10 mph is the limit before falling (2026-12-01)

The owner, on learning that Redwood at 10 mph changing lines fell 34 of 34: "If that is the case than make 10mph be the limit before falling instead of 8mph?" `RUT_CROSS_V` is now 4.8 m/s (10.7 mph, just over 10 mph, which is Redwood's overshoot headroom). Redwood at 10 mph changing lines: at most 1 of 34 thrown; steering out of a long-steep rut at 4 m/s (9 mph) is safe; at 16 mph and up crossings still throw. A 45 degree line off a wall is flung across the grooves and lands hard (13% at 10 mph): not counted as a crossing. Tests: `ruts.test.mjs`, `longsteep.test.mjs`.

## Over 15 mph in a groove is a fall (2026-12-01)

The owner: "you should not be able to ride in a rut over 15mph.  You will wobble and hit the side and fall for sure." Until now a wheel left in its groove was held along it at any speed. `BoardSim._rutRide` (physics.js "Ruts", `RUT_RIDE_*`): while the wheel is in the ruts (`r` over 0.3) faster than `RUT_RIDE_V` (15 mph, 6.71 m/s), `rutRide` (0..1) fills at (0.5 + 0.25 per m/s over) per second, eased in over the first 0.4 m/s over (so a throttle hovering at 15 mph does not creep up on it); down in a groove (`g` at least `RUT_IN_G` 0.5 of `r`, the inner half of its width) at the full rate, bounced up onto a ridge or the spoil at half. Slower, or out of the ruts, it drains at 0.6/s. As it fills, the knock's wobble is re-armed once a rock (severity 0.6 * `rutRide`: 1 to 3 degrees, "just a little"), `sim.onRutWobble` rumbles (main.js) and the HUD says "Rut wobble: under 15 mph!"; at 1 the wheel hits the side: cause `rut`, `sim.rutGroove` true, the HUD "Rutted! Over 15 mph a groove throws you", the "Rutted!" toast, damage by speed. 15 mph and under, a groove is safe however long. Friends (`rutFalls` false) wobble but never fall; followers ride ruts at `V_RUT`. The crossing rules (`RUT_CROSS_*`, 10.7 mph) are unchanged.

Measured (every groove that runs the whole length of a section in 65 km, 67 grooves; a rider steering along it, `tests/ruts.test.mjs`; the test's cruise control sags a little under its target in the groove, so the mean speed is given too): 6.5 m/s target (13.9 mph mean): none fall, no wobble; 6.9 (14.8 mean): none; 7.15 (15.3 mean): 19 of 67, after 2.4 to 4.5 s; 7.4 (15.9 mean): 67 of 67 after 1.6 to 2.7 s (median 1.7); 9 m/s (19.3 mean): 67 of 67 after 1.0 to 1.8 s (median 1.0); 11 m/s (23 mean): 67 of 67 after 0.7 to 1.3 s. Switch and 60 Hz give the same. A friend at 9 m/s: 0 of 67. Redwood holding a line through the 34 sections: 10 mph 0, 15 mph 0 (peak 15.2 mph), 20 mph 34 of 34. Respawned mid-section, Redwood 20 falls again up to 3 times in a section (59 falls over 34 sections) before it gets through: no respawn change was made.

**Long steeps too** (their grooves are ruts): Redwood 13 (the default) peaks at 14.2 mph down the faces and never falls; **Redwood 15 overshoots to 16.1 mph on a 33 to 44 % face and falls in 10 of 11**; Redwood 20 falls in 11 of 11. Not changed here (it is the owner's rule; tightening Redwood's throttle on steep faces would fix the 15 mph case).

Tests changed with it: `ruts.test.mjs` (new: riding IN a groove; 25 mph down the middle now throws in every section; Redwood 20 holding a line asserted), `longsteep.test.mjs` (coasting down a face is measured with `rutFalls` off, and with it on the ruts throw the rider in 33 of 33 runs), `jump.test.mjs` (the long ride's Redwood rider picks 10 mph for ruts as for slow areas), `berms.test.mjs` (`rutFalls` off: a run-up at 9 m/s crosses the end of a rut section).

Not checked (no GPU, no phone): how the wobble reads at speed, the rumble on a real pad or phone.

## Summary moved from CLAUDE.md (2026-12-01, verbatim)

36-52 m at 33-44 % (4 in z 0-31200); rut sections (13).

## Moved from CLAUDE.md (2026-12-03, verbatim)

"; rut physics only where `_g.r > 0`; under `RUT_SAFE` no kick, from 10.7 mph" and "; followers ride at `V_RUT`, friends never bail."

## Rules that must not break (moved from CLAUDE.md)

Must not break: pickers read place records, `smoothBase`, curvature only (not `ordinary()`, ground, landmarks), never move a short drop; from 10.7 mph a wall climbed across a groove throws ("make 10mph be the limit before falling instead of 8mph"); over 15 mph in a groove, a fall (`rutRide`; "you should not be able to ride in a rut over 15mph.  You will wobble and hit the side and fall for sure."); friends never bail.

Original CLAUDE.md text, before the 2026-12-03 trim (`;the rest in the write-up` boilerplate dropped everywhere):

```
Must not break: pickers read place records, `smoothBase`, curvature only, never move a short drop; from 10.7 mph a wall climbed across a groove throws;
```

## As CLAUDE.md had it before the docs review (2026-12-05, verbatim)

Lines shortened, regrouped or corrected in CLAUDE.md on 2026-12-05 (every owner quote stays there), as they stood.

From "Long steeps and rut sections":

```text
(the owner: "The steeps you have are ok, but i was thinking of much longer steeps. Like 25 meter long steeps with ruts. Leave the ones you have though. That first one is a good intro one."; then "The long steep is not steep at all. It needs to be really steep and long. The ruts were nice. I would actually add those in some more places and we need to slow through them and they can rock your board sideways if you don't pick the right lines."; then "The rutty section looks good, but that is where if I go into the rut that should cause me to fall.") `land.js`, `physics.js` "Ruts", `world/ruts.js`; tests `longsteep`, `ruts`.
```

## From CLAUDE.md, Features (moved 2026-12-21, verbatim)

### Long steeps and rut sections
(the owner: "The steeps you have are ok, but i was thinking of much longer steeps. Like 25 meter long steeps with ruts. Leave the ones you have though. That first one is a good intro one."; then "The long steep is not steep at all. It needs to be really steep and long. The ruts were nice. I would actually add those in some more places and we need to slow through them and they can rock your board sideways if you don't pick the right lines."; then "The rutty section looks good, but that is where if I go into the rut that should cause me to fall.") `land.js`, `physics.js` "Ruts", `world/ruts.js`; `longsteep.test`, `ruts.test`.
Details: `long-steeps.md`.
