# Trail skills features

The full write-up (its "Features" entry in CLAUDE.md keeps the rules that must not break). Paths are from the repository root.

Timber obstacles standing in the middle of the trail (seesaw, skinny, drop, log ride, wooden wave), about one every 1.3 km of trail.
Code: `world/skillplan.js` (where, shape, what the wheel rides), `world/skills.js` (drawing); `tests/skills.test.mjs`.

**Trail skills features** (the owner: "Should add the occasional mountain bike obstacle near the
side of the trail. Seesaw, balance beam, etc. they are fun on onewheels too."; then, 2026-11-29:
"Put the mountain bike skill things right in the middle of the path actually because they are hard
to see."; `world/skillplan.js` decides and is what the wheel rides, `world/skills.js` draws, pinned
by `tests/skills.test.mjs`). Each stands ON the centre line of a straight stretch of trail and runs
along it: ride the middle of the tread and you roll up a ramp, along it and off the far end; ride
round it on the tread beside it if you would rather not (the friends do). Until the second request
they stood 3.7 m off the centre line, an optional side line, and were easy to miss.
- **Five kinds**, the one there are fewest of so far tried first, ties in turn (`SKILL_KINDS`;
  a slot where that one finds no site takes the next):

  | Kind | What | Long | Wheel's width | High |
  | --- | --- | --- | --- | --- |
  | `seesaw` | a plank on a pivot: up the low end, it tips as the wheel crosses the middle | 6.6 m (sited as 6) | 0.88 m | pivot 0.45 m |
  | `skinny` | a balance beam on trestles, a ramp at each end | 10 m | 0.76 m (the beam is 0.6) | 0.5 m |
  | `drop` | a ladder ramp up to a level deck that just ends | 8.4 m | 1.16 m | 0.7 m of air off the end |
  | `log` | a log ride: a hewn log on cradles, a smaller log leaning on each end | 9.5 m | 0.64 m (the hewn strip is 0.5) | 0.52 m |
  | `wave` | a wooden roller coaster: boardwalk over two humps, pumped like dirt rollers | 12.8 m (16.4 or 14.4 where a site allows; none does today) | 1.06 m | 0.56 m |

  Changed for the middle of the trail: the skinny's beam went from 0.44 to 0.6 m and the log's
  hewn strip from 0.4 to 0.5 (whoever follows the trail must stay on them; see "Where"), and the
  long ones were shortened (skinny 13 to 10 m, log 12 to 9.5, wave 13.6 to 12.8 with shorter
  ramps), because a straight stretch long enough to carry them is rarer on the tread than room
  beside it. Not built: a wall ride (the board rides a height field and the physics counts no bank
  over `BANK_MAX`, 35 degrees), a gap (at low speed it is a pit), a rock garden (the tread has those).
- **Where** (`makeSkill` / `trySite`): at most one per 520 m slot, the middle of each at a seeded
  spot (searched every metre), `SKILL_SPACING` 330 m of trail parameter apart at the least, never
  before `SKILL_START` (300 m). Its line is the chord of the trail over its length moved half the
  sagitta toward the trail, so the trail strays as far either side; the trail's centre line must
  keep within the kind's `wander` of it from 4 m before to 4 m after (seesaw 0.28 m, skinny 0.22,
  drop 0.4, log 0.17, wave 0.38: each at least 0.15 m inside the wheel's half width, the room the
  autopilot's own weave needs up to 9 m/s); the record keeps how far it actually does (`f.dev`).
  Bends of 22 m and tighter, berms and a leg at a slant are kept 14 m before it and 6 m after; the
  tread's own kicker ramps 10 m before it to 2 m after (a board would come at the ramp in the air,
  `treadPlain` in `land.js`); its ledges (`trailDrops`) 3 m after it to 12 m before it; its rocks and
  roots (`trailObstacles`) from 5.25 m before the timber to 1.5 m after it (6 m after a drop: the
  landing). Never in a mountain's, a great lake's or a Sidewinder's zone, on the level tread beside
  water or a cabin, in a pump track, within a steep drop's footprint or a long steep's, at a
  bridge, under a power line, by a warning sign, a ranger's post (`postsBetween`) or where an
  animal is spawned (`faunaBetween`; hawks excepted), within 8 m of water, 16 of a cabin, 10 of a
  landmark. **Unlike the steep drops' picker this one may sample the ground**, because nothing
  reads a feature back: a feature does not change `groundHeight`, the trail profile, the rocks,
  `treeDensity` or any other record (checked by diffing them with and without: the ranger posts,
  the animals, the rocks and the warning signs of the first 31 km are where they were). The ground
  must lie near a straight line between the feature's two ends (a hump of 0.2 m at most, a hollow
  of 0.35), within 0.12 m of it at the ends, under 9% along and 23% across. In z 0 to 31200
  (43.4 km of trail; measured 2026-11-29 with `node tools/where.mjs skill`; 22 on 2026-12-01, 21 since the first grand hill took the drop at 6851, the later ones are as they were; measured 2026-12-02: 22, and 21 with the flow section at 522, which took the first seesaw, at 617 (counted, unplaced, `flow-section.md`: the first to ride is the seesaw at 1883); 23 since the boulder gardens grew "twice as long" (2026-12-01): two new ones at s 8565 and 9007 where the garden at 8966 stood, and the kinds after them re-rolled down the list: 6 seesaws, 4 skinnies, 5 drops, 4 logs, 4 waves; 22 since they were loosened (2026-12-01): the seesaw at 17933 gone beside the longer garden at 17833, kinds re-rolled again: 5 seesaws, 4 skinnies, 5 drops, 4 logs, 4 waves): 34 of them, one every
  1.28 km of trail (348 m of trail parameter apart at the least; 3.6 km of trail at the most, past
  a mountain): 7 seesaws, 7 skinnies, 7 drops, 6 logs, 7 waves. The first of each: seesaw s 452 (the
  first meadow), skinny 2521, drop 2877, wave 5394, log 5943. (Beside the trail there were 35, the
  longest gap 2.6 km.) **Since the brush runs** (2026-11-30; `docs/features/brush.md`), which have
  the tread to themselves and are kept off here (`no` in `makeSkill`): 29, one every 1.5 km of trail
  (the five slots that hold a run found no other site, and the kinds came round differently after
  them): 6 seesaws, 6 skinnies, 7 drops, 5 logs, 5 waves; the first of each: seesaw 452, skinny
  2521, drop 5392, log 5943, wave 9464; at most 2601 m of trail parameter apart.
- **What the wheel rides** (`skillSurface`, asked by `land.js` `surfaceHeight` everywhere, after
  the ruts and before the bridges; it writes `out.deck`, and `out.under` is the surface without the
  timber). The deck is `max(ground, line)`: the line is a straight baseline between the ground at
  the two ends plus the kind's profile `h(u)`, and it runs on `EXT` 1.25 m beyond each end, down
  under the ground. So along a feature the surface never steps (a ramp comes up out of the ground
  wherever the ground happens to be; the test samples every 3 cm, along the timber's line and
  along the trail's own centre line), and across it the edge is an edge. A ramp is a straight
  grade (0.13 to 0.23) eased out over 1.2 to 1.6 m at the top: the top is the convex part, what
  would throw a fast board. **The one step is the end of a drop**, and it only goes down (a face
  of any length is climbed a kerb at a time by the step rule, from below).
- **The seesaw is 6.6 m long** (the owner, 2026-12-03: "See saws need to be a couple feet longer";
  it was 6 m): `SEESAW_L`. **The picker still sites it by its old 6 m footprint** (`SPECS.seesaw.L`
  6 and the old profile, `PICK_T` 0.15) and `lengthen()` grows the record after the site is taken,
  on the same line and baseline (`y0`, `grade` carried back to the new start, `dev` measured along
  the longer plank): 0.3 m more at each end where that keeps trySite's own rules (no rock or root
  from 4 m before the line to 1.5 m after it; the line under the ground at both ends, no step),
  else the most even split that does (`SPLITS`; measured 2026-12-03: s 3337 all 0.6 m at the near
  end, s 39410 0.15 / 0.45, a rock past the far end; the rest half and half); the sign keeps its
  spot (14.4 to 15 m before the plank now), and
  `skillDistance`'s lanes are measured from the picked footprint (`f.foot`), which takes in the
  longer plank. Why: the features are picked one slot after another, each reading the one before,
  so a 6.6 m footprint moved the seesaws and re-rolled the kinds of later features (z 44274, 45560,
  the Sidewinder ride's), which moved the owner's world and broke the pinned FLOW_LIST and section
  fixtures. **Must not break:** never change `SPECS.seesaw.L`, `PICK_T` or the picking profile; a
  change to the plank goes in `SEESAW_L` / `seesawBuilt` / `lengthen()`. `tests/skills.test.mjs`
  ("the seesaw is 6.6 m long ...") pins every pick on both courses to 46.5 km as it was before
  (a hash of every field, the seesaws' by `foot`) and rides every seesaw of both courses at 3 to
  9 m/s.
- **The wave: longer where it fits, its humps further apart** (2026-12-03, the coordinator relaying
  the owner: longer, the humps spaced further apart). Like the seesaw it is sited as the old 12.8 m wave
  (`SPECS.wave`, untouched: no pick moves); then `growWave()` builds the first of `WAVE_LADDER` that the
  picker's own rules accept at the same middle (the slot's `free` / `straight` and a full `trySite`, the
  chord refitted to the longer length): `wave16` 16.4 m, two humps 6 m apart; `wave14` 14.4 m, 5 m
  apart; else `wave12`, the picked 12.8 m with the humps 4.8 m apart on 1.6 m ramps (eased over 1 m,
  so steeper than the old 2.2 m ones; hump height 0.26 m as before). Measured 2026-12-03 on both
  courses to 46.5 km: **all 7 waves are `wave12`**, none fits longer. Why, per site (16.4 / 14.4):
  s 8564 the trail strays 0.51 / 0.43 m off the line 4 m before it (0.38 allowed); 13064 the way in is
  not easy ground (`lies` at u -6); 21271 a berm or bend near it (`straight`); 24117 stray 0.46 / 0.38
  and 16.4 not `free`; 34264 a rock 3.9 / 4.9 m before the line (5.25 kept clear); 42906 stray 0.54 /
  0.44; 45560 stray 0.39 at the far end / 14.4 not `free`. `f.foot` keeps the picked geometry
  (`variant` names what was built); `skillDistance` reads its lanes from it. The sign keeps its spot.
  Must not break: never change `SPECS.wave`; a new variant goes in `WAVE_LADDER` and must pass the
  same rules; `tests/skills.test.mjs` pins the variant of every wave and rides every one of both courses
  at 3 to 9 m/s and flat out.
- **The seesaw has no state.** The plank's slope is a function of where the wheel is along it
  (`seesawSlope`): +`SEESAW_T` (0.45 / 3.3 = 0.136, 7.8 degrees, so the ends keep their heights:
  the low end on the ground, the other 0.9 m up; 0.15 on the 6 m plank) before the pivot, turning
  over within `SEESAW_TURN` 0.9 m either side of it, -`SEESAW_T` beyond. So what the wheel rides is one fixed curve
  (up to the pivot, over it, down), it works from either end and riding switch, and stopping on
  the pivot balances it level. `skills.js` turns the drawn plank by the same function of the
  player's position, so the plank is always under the board (the test holds the profile to
  `pivot + slope * (u - pivot)` within 4 mm). With nobody on it, it settles with the end nearer
  the player down, if they are lined up with it (within 2.2 m of its line, 14 m of its ends);
  that is the picture only. A passer-by's board would ride the same curve without the plank
  moving for them; none ever goes there.
- **The physics on a deck** (`physics.js`: `sim.deck` is the feature under the wheel, `sim.under`
  the one under it at the last move):
  1. Timber rides as tread (`onTrail` 1). The slope along is the deck's own line as if it were
     wide (`skillWide`) and the slope across is none: a skinny is narrower than the 0.3 and 0.45 m
     the slopes are measured over, and measured past its edges it read as a 35 degree bank.
  2. **Beside it, on the ground, the bank is the ground's** (`besideH`: the cross samples leave the
     timber out). Riding round one on the tread is now ordinary riding; with the timber in the
     samples a board running alongside within 0.3 m of its edge read a 0.6 bank and was carried.
  3. Only the wave is pumped (`f.pump`); a ramp's down slope is not a roller.
  4. **Onto timber from beside it, any rise is its edge, however low**: over `STEP_MAX` a wall,
     under it a kerb. Without this the foot of a ramp met from the side (3 to 7 cm) was taken for
     a slope and threw the board a metre up (a few centimetres in one step is metres per second:
     the lesson of the bridge decks again). A board in the air that meets the edge below its top
     has hit it just the same (it was 40 m/s of launch), and one that crosses the edge above its
     top simply has the deck under it now.
  5. **A wall has a direction**: what counts is the speed into it (`skillWall`), as with a trunk.
     Over `CRASH_TREE` 3.2 m/s into it is a wipe-out (`rock`; for the player a long side is now the
     side bail below, from 2.4 m/s, `skillside`), under `GRAZE` 1.2 the board slides
     along and is turned away, between them it bounces. Before this, brushing the side of a
     skinny while running alongside it (having just fallen off it) was a wipe-out at any speed.
  The rest is the engine's own: off the side is a fall to the ground (under `MIN_AIR_SPEED`
  2.2 m/s the board is simply put down there, as off a bridge's side); for the player, without a jump, a wipe-out
  ("Off it without a jump", below).
- **From the side is a bail** (the owner, 2026-12-05: "Hitting the skill obstacles from the side should result in a bail.";
  `physics.js` `SIDE_CRASH`, `SIDE_H`, `_sideInto`; `tests/skillside.test.mjs`). They are ridden along their length, from
  an end. The player's wheel going ONTO the timber across one of its long edges (the board was beside it, `|w| >= hw` with
  `u` along it between `u0` and `u1`, and the step puts it on the deck) where the timber stands more than `SIDE_H` 0.1 m over
  the ground under it, with a closing speed across that edge over `SIDE_CRASH` 2.4 m/s (`BODY_CRASH`'s and `CRASH_ROCK`'s:
  about 5.4 mph across it, so 20 degrees off the axis bails from 15.7 mph and square on from 5.4), is a fall, cause
  `skillside` (`health.js` factor 1.0, "the side of a skills feature"; HUD "Into its side — ride it from the end"; the
  ragdoll's default "hit something solid" pose). The board is left beside the timber and stopped (`v *= -0.15`, as a
  trunk: without it a riderless board ran on over a low side, a beam's or a wave's trough, about 1.7 m). `onPop`'s
  bonk quality is untouched by the bonk fade (`controls.md`). It is checked before the older
  rules (point 4 and 5 above) and changes nothing when it does not fire, so every ride that does not bail is bit for bit
  as before. What it does not catch: the foot of a ramp (under 0.1 m: a kerb, as before), a slower crossing (a tall side
  bounces or grazes as point 5, a low one is climbed), getting on at an end at an angle (that wheel never crosses a long
  edge), a wheel in the air above the timber's top (`hits` false: a bonk's metre clears any of them; a tap's 0.18 m clears
  none), the end of a drop from below (still the wall, `rock`). Riding switch is the same (`v` is signed: the closing speed
  is the board's own). The split's balance beams (`splitBeams`) are the same records through the same `skillSurface`, so
  the same rule. **The friends** set `sideFalls` false (`buddy.js`): they ride round (`SKIRT`), and if one ever touches a
  side it is the older wall rule, bit for bit. A respawn after it (`BoardSim.respawn`) stands the rider on the trail's centre
  line heading along it, which is on the timber's line: ridden on from there (tested at every feature). Changed tests:
  `skills.test.mjs` "nothing about one throws a board" (a crash is now `skillside`; `rock` only at a drop's end from below) and "its side is a
  wall" (6 m/s square on: `skillside`, was `rock`). In `tests/skillside.test.mjs` 4 of 6016 sends (2026-12-05) are
  thrown over the top by the bank of the ground beside the timber on the way in: counted as jumps, not hits.
  Not felt on a phone: whether 2.4 m/s across is the right line (the owner's rule for solids).
- **Off it without a jump is a fall** (the owner, 2026-12-05: "If you go off an obstacle without pressing jump you should
  fall"; `physics.js` `DROP_FALL_H`, `DROP_LATE`, `dropFalls`, `dropAge`; `tests/dropoff.test.mjs`). The request was one line;
  this is the coordinator's reading of it, easy to retune. The player's wheel, ON the ground, leaves the timber (`under` was a
  feature, the new surface is not it) where the surface steps down more than `DROP_FALL_H` 0.25 m, at `MIN_AIR_SPEED` 2.2 m/s
  or more (slower, the engine only sets the board down: stepping off at a walk), with jump neither let go from `JUMP_EARLY`
  (0.14 s) before the edge nor pressed or let go by `DROP_LATE` (= `LIP_LATE`, 0.12 s; the player's coyote window if longer)
  after it: once the wheel is down, a fall, cause `dropoff` (`health.js` factor 1.0, "riding off a skills feature"; HUD
  "Rode off it — jump at the edge"; the ragdoll's hard-landing pose). The after-window is LIP_LATE, not the bonk's 0.1 s,
  because a release up to 0.12 s after leaving a lip already gets the lip hop. Holding jump through the edge (the preload
  crouch) counts as pressing it, as holding jump saves a speed wobble. A release counts whatever it becomes (a hop, a lip
  hop, a preload's lip hop, a body varial's lip hop): the rule reads `releaseAge`, `jumpHeld` and `tuck`, never what the
  release did. **Which edges** (measured 2026-12-05, every feature and split beam of z 0 to 31200): of the ends only a
  drop's (0.70 m; every other end is flush with the ground, under 0.02 m); every side of a skinny (0.42 to 0.51 m), a log
  (0.47 to 0.67), a wave (0.30 to 0.58), a drop's deck (0.59 to 0.69), most of a seesaw's (0.25 to 0.32) and of the long
  split beams (`beam`, 0.22 to 0.30); few of the short split beams (`beamShort`, 0.21 to 0.26). A ride off at 10, 15
  or 20 mph with no jump: before, every one flew and landed upright (a few beside a split ran into water or a rock); now each of those is a fall. **Since 2026-12-12 only a side** (the owner: "This obstacle should let you go off the end."; "Off an end is never a bail", below): a drop's END is ridden off, jump or not. **Only the player while
  riding** (`main.js`: `state === 'riding'` on the player's own input, not `?auto` or `window.__tf.run`'s autopilot, not the tutorial's playground; `?dropoff=0` turns it off):
  `BoardSim`'s default is off, so the friends (who ride round, `SKIRT`), the backdrop, the autopilot and every other test
  are bit for bit as before. **Redwood keeps it**, as it keeps the side bail (`applyControls` changes neither). Riding switch
  is the same (the step down and the windows have no direction). A respawn after it stands the rider on the trail past the
  drop (tested at every drop: no second fall off the same timber). Not for berm jumps, steep drops, ledges, bridges, rocks
  or water: only timber (`out.deck` is written by `skillSurface` alone). Not felt on a phone: whether 0.25 m and the
  windows are right.
- **Off an end is never a bail** (the owner, 2026-12-12, of a drop's deck: "This obstacle should let you go off the end.
  Right now if you go over it and jump off the end it acts like you went off the side and you bail."; `physics.js`
  `_offEnd`; `tests/skillend.test.mjs`). The cause: the 'dropoff' rule above was armed by any step down over `DROP_FALL_H`
  off the timber, and of the ends only a drop's steps down (0.70 m), so off a drop's end with no jump, a tap let go more than
  `JUMP_EARLY` before the edge (the hop lands back on the deck and it then rolls off), or one past `DROP_LATE`, was the same
  fall as off a side. Now it is armed only where the wheel leaves across a LONG SIDE: `_offEnd` (`skillLocal`: `u` at or
  beyond `u0` / `u1`, whatever `w`; a corner crossed on the slant counts as the end) leaves it unarmed. The 2026-12-05
  request ("If you go off an obstacle without pressing jump you should fall") now applies to the sides only. Off an end the
  ordinary landing rules still judge the landing (`CRASH_IMPACT`, `landAngle`); a drop's 0.7 m is under them at 6 to 20
  mph, with or without a jump, preloaded or not, riding switch too (tested). Every other kind's ends are flush with the
  ground and were never this fall; the test rides off both ends of every feature and split beam (a drop one way) at 6, 12
  and 18 mph with no jump, a tap at the end and an early tap, and again set up as `main.js` sets the player's board (clock,
  coyote, jump buffer, rocks, wobble, the sign colliders): never 'dropoff' or 'skillside'. Off an end the player's board is
  bit for bit a friend's (`dropFalls` off), so the friends and the autopilot are unchanged. The side bails are kept: off a
  drop's side mid-deck and 0.9 m short of its end is still 'dropoff', and onto a side is still 'skillside'. After a side
  fall the respawn stands the rider on the trail's centre line, on the drop's deck: ridden off its end from there, no fall.
  Stoke (branch `stoke`) pays a pass that reaches within `SKILL_END` 1.2 m of the far end with no fall, so riding off the
  end now counts; a jump taken more than 1.2 m before the end would not, by that rule. Not felt on a phone.
- **How they ride** (`tests/skills.test.mjs`, every feature; figures in `docs/measurements.md`,
  "Skills features: how they ride"): at 3, 5 and 7 m/s on and off the line no fall, no wipe-out,
  the drop lands under `CRASH_IMPACT`, nothing sent at them from any side is thrown. **The
  autopilot** (`tests/helpers.mjs`, the menu backdrop's) rides over every one at 3, 5, 7 and 9 m/s
  without coming off; at full throttle (10 to 11.8 m/s) its weave is up to 0.7 m and it misses
  or leaves 11 of the 34: a drop to the tread, never a wipe-out (tested).
- **The friends ride round it** (`buddy.js`, `SKIRT`): from 8 m of trail before it to as far after
  (eased in over 8 m more), in every state but waiting, either way along the trail, a friend keeps
  to its own side at least `hw + f.dev + 0.42` m off the centre line (0.86 to 1.4 m: the tread's
  edge). Tested at every feature with the player riding over it at 8 m/s: no friend on timber, none
  nearer it than 0.12 m, none crashed; a friend set down on top of one (a respawn) rolls off its
  side upright. They do not ride them: their line is the tread's, and the timber is the player's.
- **Everything else keeps off**, each through its own one line: `forest.js` (no trunk within
  1.2 m of the timber or of the lanes kept clear 7 m before and 8 m after it, `skillDistance`; no
  bush within 2), `groundcover.js` (nothing on them), `fauna.js` `noGo` (no fleeing step onto
  timber, `skillTimber`), `passersby.js` (nobody steps onto timber: a lane is 1.25 m out and more,
  a spot within 0.7 m of the timber is not free; no post within 6 m, which `skillplan.js` already
  sees to by keeping 24 m from the posts). The sign: a brown SKILLS panel with a seesaw on it ("IN
  THE TRAIL", "RIDE OR GO ROUND"), 1.8 m off the centre line on the feature's `side`,
  `SKILL_SIGN_LEAD` 15 m of trail before it: the sixth column of the sign atlas's second row (the
  last of `TUT_KINDS`; the Sidewinder's trailhead sign has the cell above it), listed by
  `skillSigns`, not in `trailSigns`; its post is the `Skills`' own collider (`skillCollide`, cause
  `sign`), not `signCollide`'s. The orange-topped marker pegs stand 1.75 m either side of each way
  on (`PEG_W`), out past where the friends ride round. `onDeck` is true on their planks (not a log),
  so the bridge thump sounds.
- **The search is cheap, what it asks of the rest is not.** A slot is laid out the first time
  anything asks about it (a forest cell, the surface under a wheel), in that frame; since the
  timber is on the tread, that is the first `surfaceHeight` there (every ride's first frame builds
  the slots up to where it starts: about 1.4 s for all 31 km in Node). Every site is tested every
  2 m first and every quarter metre after (the same tests in another order, so the same answer).
  What is left (20 to 60 ms for some slots, about 10 as a rule) is other records being made for
  the first time a little earlier than the game would have made them: a bridge's span two slots
  on (36 ms), a ranger's post (30 to 40). Not measured in a browser.
- **A wipe-out at one.** The friends come back along the trail and stand by on the tread, off the
  timber (tested at every feature: nobody crashes, nobody on timber, both stopped within 14 m).
  **The ragdoll falls through the timber**: `ragdoll.js` lands on `groundHeight` (as it does
  through a bridge's deck), so a rider who comes off on top of a skinny ends up lying under it.
  Seen in a screenshot; not fixed.
- **A drop is one way.** Its end is a wall from below, and it now stands on the tread: anybody
  riding the trail backwards straight at it meets that wall (over 3.2 m/s a wipe-out). The friends
  go round it either way; the player riding switch the wrong way along the trail does not.
- **Module cycle.** `land.js` imports `skillplan.js`, which imports `land.js`, `passersby.js` and
  `fauna.js` (which import `land.js`); `buddy.js` imports `skillplan.js`: all used at call time
  only. A top-level `const` in any of them computed from another's export would fail on import,
  loudly, in every test.
- **Look.** Fresh-sawn timber, a good deal paler than the bridges (`TIMBER` in `skills.js`; the
  same material, tinted). Cost on Low, measured beside the trail (software GL, solo, shadow pass
  included, with and without `skills.group`; not re-measured on the tread, the pieces are the same
  or fewer): seen from 14 m before it, a seesaw +6 draw calls and +1.3k triangles, a skinny +4 and
  +1.9k, a drop +4 and +2.4k, a log ride +4 and +2.0k, a wave +4 and +4.3k; its sign +3 or 4 calls
  and under 60 triangles. Nothing when none is within 230 m. `surfaceHeight` now asks for a
  feature on every call (a slot lookup and a comparison, 0.07 microseconds).
- **A split's balance beams** (2026-12-01; the owner: "have one side have a skills obsticle like this", with
  a photo of a brick-capped timber skinny): kinds 'beam' (11 m) and 'beamShort' (7.5 m) in `SPECS`, 0.5 m
  wide, 0.25 to 0.3 m up, laid by `splitBeams` on the right-hand path of every split that has room (27 on 10
  of the 11 splits in z 0 to 31200), not in `trailSkills` or `SKILL_KINDS`. Every surface, physics and drawing
  path above serves them (`skillSurface` asks `beamNear` after the slot's feature; `skills.js` `buildBeam`:
  a pale deck between two courses of brick-red pavers, dark fascia, posts; no pegs: the path is 0.8 m wide).
  Ridden at 8 and 12 m/s on the line, beside it 0.4 m off, and off it partway: `tests/skills.test.mjs`.
  Where and how: `docs/features/slowareas.md`, "Trail splits". Since the splits went long: 22 features (23).
- Tests of "the side is a wall" must look at how tall the side is THERE (a wave's troughs and a
  ramp's lower half are kerbs); a test must not ask for a least landing impact. Lessons from
  building it (history): `docs/lessons.md`, "Trail skills features".
- Not checked on a phone: whether a 0.6 m beam can be held with a thumb stick at speed (the test
  rider and the autopilot hold it), frame rate, the plank thump, how the friends riding round one
  look in motion. Not built: a toast for riding one clean, the friends or anybody else riding
  them, a ragdoll that lies on the timber.

## Why (docpass, 2026-12-12: the owner's intent, what was tried, the reasons for the numbers)

- **The owner's intent**: "Should add the occasional mountain bike obstacle near the side of the trail. Seesaw, balance beam, etc. they are fun on onewheels too."; then "Put the mountain bike skill things right in the middle of the path actually because they are hard to see." (at the side they were hard to see); then "Hitting the skill obstacles from the side should result in a bail."; "If you go off an obstacle without pressing jump you should fall"; "This obstacle should let you go off the end. Right now if you go over it and jump off the end it acts like you went off the side and you bail." (only the sides count as a drop-off).
- **Why the picker may sample the ground** (unlike the steep drops'): nothing reads a feature back (a feature changes no `groundHeight`, profile, rock or `treeDensity` record).
- **Why `DROP_FALL_H` 0.25 m**: measured on the split beams: 0.2 m makes everything fall, 0.3 m almost nothing. Redwood keeps the drop-off fall (open question, `docs/next.md`).
- **Friends ride round** (`SKIRT`): reason not recorded.

## Rules that must not break (moved from CLAUDE.md)

Must not break: each stands ON the centre line (the trail within its `wander`; no rock, ledge or kicker); its surface never steps (but a drop's end, down); friends ride round it (`buddy.js` `SKIRT`); the seesaw has no state, is 6.6 m, picked as 6 (`lengthen`; keep `SPECS.seesaw.L`); waves: `SPECS.wave` is the picked 12.8 m, `growWave()` builds the longest `WAVE_LADDER` variant allowed (all 12.8 m with humps 4.8 m apart today); no top-level value across the `land.js` / `skillplan.js` cycle.

Moved from CLAUDE.md 2026-12-03, full text: Must not break: each stands ON the centre line (no rock, ledge or kicker); its surface never steps (but a drop's end, down); friends ride round it (`SKIRT`); the seesaw is 6.6 m, picked as 6; waves: see the write-up; no top-level value across the `land.js` / `skillplan.js` cycle.


Moved from CLAUDE.md 2026-12-03, full text: Must not break: each stands ON the centre line; its surface never steps (but a drop's end, down); friends ride round it (`SKIRT`); seesaw 6.6 m, picked as 6; no top-level value across the `land.js` / `skillplan.js` cycle.

## As CLAUDE.md had it before the docs review (2026-12-05, verbatim)

Lines shortened, regrouped or corrected in CLAUDE.md on 2026-12-05 (every owner quote stays there), as they stood.

From "Trail skills features":

```text
(the owner: "Should add the occasional mountain bike obstacle near the side of the trail. Seesaw, balance beam, etc. they are fun on onewheels too."; then "Put the mountain bike skill things right in the middle of the path actually because they are hard to see.") `world/skillplan.js`, `world/skills.js`; `tests/skills.test.mjs`.
```

## From CLAUDE.md, Features (moved 2026-12-21, verbatim)

### Trail skills features
(the owner: "Should add the occasional mountain bike obstacle near the side of the trail. Seesaw, balance beam, etc. they are fun on onewheels too."; then "Put the mountain bike skill things right in the middle of the path actually because they are hard to see.") `world/skillplan.js`, `world/skills.js`; `skills.test`.
Then "Hitting the skill obstacles from the side should result in a bail.": `skillside` (`SIDE_CRASH`; `skillside.test`).
Then "If you go off an obstacle without pressing jump you should fall": `dropoff` (`DROP_FALL_H`; `dropoff.test`); then "This obstacle should let you go off the end. Right now if you go over it and jump off the end it acts like you went off the side and you bail.": sides only (`_offEnd`; `skillend.test`).
Details: `skills.md`.
