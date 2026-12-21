# The taunt: race mode

The owner (2026-12-02): "And I want a way to taunt the friends. L1 on the controller should give them a verbal taunt and
then they will ride more aggressively and it will feel more like a race. Press it again to verbally move back to a friendly
pattern."

"Friends, not a race" stays the default: race mode is only ever on because the player pressed the taunt, every new ride
starts friendly, and no timer, positions or score are added.

## Why (docpass, 2026-12-12: the owner's intent, what was tried, the reasons for the numbers)

- **The owner's intent**: "And I want a way to taunt the friends. L1 on the controller should give them a verbal taunt and then they will ride more aggressively and it will feel more like a race. Press it again to verbally move back to a friendly pattern." Friendly stays the default; racing is only ever on because the player pressed the taunt.
- **Tried and rejected**: racing friends that matched the player's speed ("We also need to work on the other riders when we taunt. They just seem to match my speed. We were going 20 together and then I floored it and they just stayed right in front of me at the same distance. They need some racing logic if we can.": the spring to the player's speed, `RACE_SURGE` / `RACE_BACK`, removed); then friends at max speed that could not be caught ("The race a little to hard now. They seem to just go at max speed now. it is better, but I could not catch them at all.": their own pace, `RACE_PACE`); then too slow against a Skyline player ("in Race mode even with all the riders they are not keeping up.  I am going around 25-28 and staying out in front of them all.": `RACE_PACE_OPEN`); a wider passing line (1.3 m) was tried and dropped.
- **Race rules from the owner**: "Also, when we are in Race mode no one should stop for the steeps or anything.  It is all out."; "if we are in race mode and the rider goes down, the other racers should not stop, they should just keep going" (racers do not wait).

## The button

- Gamepad **LB / L1** (standard index 4; L on a Nintendo pad) while riding: `padnav.js` ACTIONS.riding `lb: 'taunt'`. It is
  the press edge input.js already sends for every button (`pad:lb`, once per push; holding it does nothing more). The
  menus keep LB / RB for their steps; RB riding is the held look-behind (jump is A / R2). **G** on the keyboard (`input.js`). On a touch screen
  the **Taunt** button up-left of Jump (2026-12-03; hidden riding Solo, lit while racing; `controls.md` "Touch buttons").
- `main.js doTaunt()`: only while riding, never while the ambulance has the ride, and **Solo does nothing at all** (no
  toast, no sound, no rumble: `Taunt.press` in `buddy.js` returns null with no friend along). A second press within
  `TAUNT_DEBOUNCE` 0.5 s is ignored (a bouncing bumper, a double tap).
- Each toggle: `friends.setMode('race' | 'friendly')`, a toast "Game on! Friends are racing" / "Friends are friendly
  again" (1.8 s; a spoken line's subtitle replaces it, `hud.toast`), one short double-tap rumble (`rumble.js`
  EFFECTS.taunt, 70 + 50 + 60 ms, so it is short like every send), and the lines below.
- While racing the TOP / BEST line ends in `· RACE` (`hud.race`). Checked at 844 x 390 (Skyline, a two-line subtitle up:
  clear of it) and in Redwood with the speed picker (clear). At heights under 340 px in Redwood that line is hidden
  (`body.easy .meta .top`), so there it is the toast only.
- The mode lives in `friends.js` (every slot, riding or empty, so a friend picked later rides in it). `place()`, a
  respawn and Resume keep it. Friendly again on every new ride: Ride from the title screen,
  Ride again, a Start-at pick while paused (`resetTaunt()`), and when the friends are set to Solo. Never saved.
- `window.__tf.taunt()` presses it (debug).

## How racing friends ride (`rider/buddy.js`, "race mode")

`buddy.mode` is the switch and `buddy.race` (0..1) eases toward it, in over 1.25 s and out over 2 s (`RACE_RATE`), so
neither way is a lurch. Everything is blended by `race` or gated on `race > 0`; with the mode never toggled the friends
ride bit for bit as before (five rides, autopilot player, planned falls on, hashed at 575933e: `tests/taunt.test.mjs`).

**Racing, not pace-matching (2026-12-03).** The owner: "We also need to work on the other riders when we taunt. They just
seem to match my speed. We were going 20 together and then I floored it and they just stayed right in front of me at the
same distance. They need some racing logic if we can." The cause: the first race mode held the closest lead (4 / 5.1 m) at
`pv + clamp(-err * 0.55, -RACE_BACK, RACE_SURGE)`, the player's speed plus a spring to that spot, so whatever the player did
the friends did too. That is gone (`RACE_SURGE`, `RACE_BACK` removed). Now:

- **Its own pace, whatever the player does (2026-12-03, second pass).** The owner, of the first racing friends: "The race a
  little to hard now. They seem to just go at max speed now. it is better, but I could not catch them at all." They rode at
  `V_RACE` 29.1 mph; a Redwood player flat out holds **24.0 mph** on a straight (`vCap` settles under `REDWOOD_MAX` by
  `CAP_MARGIN` and `CAP_BAND`, measured), so nobody could. Now, once eased in, a friend in front holds `racePace()`:
  `RACE_PACE` 9.83 to 11.18 m/s (**22 to 25 mph**), wandering between the two on a sine of its riding time (`RACE_PACE_T`
  4 / 5 s: a cycle of 25 s for friend 0, 31 s for friend 1, out of step). That is under the player's 24.0 on average and
  over a casual 20. (24 to 26.5 was the first idea: never slower than the 24.0 a capped board really holds, so
  a 35 m gap held for minutes; 22 to 25 is the measured fix.) With the player in front it chases at `RACE_CHASE` 11.4 m/s
  (25.5 mph). Under `V_MAX` 12.2 (27 mph) always, but in a burst. No player's speed in any of it: a friend in front rides to
  the last bit the same whether the player holds 20 or floors it, until the player gets within `RACE_DEFEND` (pinned).
- **It loses time in the bends** (`RACE_CORNER` 0.85): every bend it slows for, it takes at 85% of what `bendSpeed` /
  `raceBend` allow (blended in with `race`), then berms (`RACE_BERM`). That and the slow places are where a player at the cap
  gains; the straights barely matter (tight bends hold both riders to the same `bendSpeed`).
- **Defends with a burst.** A player closing (`pv` over the friend's speed) to within `RACE_DEFEND` 12 m behind a leading
  friend sets off a burst: `RACE_BURST` 4 s toward `V_RACE` 13.0 m/s (29.1 mph, still `NOSE_MARGIN` under the nosedive
  speed of the climb ahead, `_raceMax`), then it settles back to its pace (the ceiling is `V_MAX` again; it eases down, it
  does not brake). No other burst for `RACE_REST` 14 s, nor until the gap has reopened past `RACE_REARM` 25 m or the player
  has got by: one burst per approach, so a player who keeps at it gets past. Burst state is cleared whenever `race` is 0.
- **The player's speed still counts in five local places**, none of them a pace: the burst (only that they are closing and how near); coming by the player round a bend within
  `RACE_NEAR` (6 m ahead to `follow` + 4 behind) at the player's speed plus `RACE_PASS` 2 m/s at the least, or as fast as
  `A_CATCH_RACE` 4.2 m/s^2 allows (friendly `A_CATCH` 3, plus 1); the single file rules (a brush run, a deck, a boulder
  garden, `roomToPass`: nobody passes there); far out of sight in front (`RACE_AWAY` 250 to 400 m: it eases to no more than
  the player's speed, so it does not ride out of the world; it is never brought back); and `RACE_BLOCK` below.
- **Defends without boxing in.** Just in front (1.5 to 8 m) of a player who is closing, it moves up to `RACE_BLOCK` 0.35 m
  toward their line, never more than `RACE_BLOCK_MAX` 0.5 m across the centre: the other half of the tread stays open.
  Measured (one racing friend set 5 m ahead, 30 s): a 29 mph player from z 3000 is past it 61% of the time with the block,
  62% without; nearest 1.25 m (`RIDER_SPACE`), no hits, no falls. So it boxes nobody in, and it is a gesture more than a
  defence: what holds a faster player off is the friend's own speed.
- **Its own corner law.** Flat out, physics.js `bendSpeed` (which only slows for bends under 15 m) let a friend run wide
  off a bridge's side and into a brush run's bushes. `raceBend`: every bend in the next `RACE_SEARCH` 45 m at
  `RACE_GRIP` 4.6 m/s^2 of sideways pull at most, braked for at `RACE_BRAKE` 2 m/s^2; over a short bridge it comes in to
  the middle (`spanHold`, within 0.3 m) at no more than `V_SPAN` 9.8 m/s (22 mph). Berms: a bermed bend's limit is
  `RACE_BERM` 10% higher per metre of wall.
- **Nobody is waited for.** No pulling over (`wait`), no easing off for a slow player, no yields, no pit stop at a pump
  circuit, no standing at a steep drop's lip (`_ponder` is off while `race > 0`, and one already under way is dropped).
- **Left far behind** (`TOO_FAR`): put `RACE_LOST` 300 m back, still chasing, never handed the front (friendly, since 2026-12-10: `REJOIN_BACK` 60 m back at the player's speed, `friends.md` "Never stood in your way").
- **Toggled back**, a friend way up the trail does what friendly does that far ahead: pulls over and waits. Its target
  falls at `RACE_COOL` 2 m/s^2 at most (`coolV`), so it rolls to a stop, it does not stand on the brake (5.4 m/s^2
  without it). Only more than `RACE_NEAR` in front of the player, never over its own speed nor `trailSpeed`, and cleared
  when the player falls friendly (`return`): next to the player every friendly rule has its way at once.
- **All out (2026-12-05).** The owner: "Also, when we are in Race mode no one should stop for the steeps or anything.  It is
  all out." Racing, a friend no longer slows for the slow places: no `steepSpeed`, `rutSpeed` or `slowSpeed` (fords,
  splits, ruts, long steeps, grand hills ridden at race pace: 0 falls in every one of them in z 0 to 31200 at 17 to
  21 mph), no stop to think at a steep drop, no pit stop, no creeping by someone down at `V_PAST` on the open tread (it steers round the
  whole heap by its nearer end at speed, `_avoid`; it still creeps in a narrow place, a brush run, a deck, a short
  bridge, a boulder corridor or a split's path, and when its board is not out past them yet 12 m short: from 22 m at
  22 mph a board gets only half way across). Two caps stay, because without them friends fell (`raceSlowSpeed`,
  braked for over `RACE_SEARCH`): a short steep drop's lip at `RACE_ROLL` 8.5 m/s (19 mph; flat out 2 landing falls in
  52 passes, 2 in 156 at 10 m/s, none at 9), and a boulder garden at `RACE_BOULDER` 6 m/s (13.4 mph; 30 rock falls
  without, still some at 9 and at 7 one bounced backward). Grand hills and long steeps (kinds `hill`, `long`) are not
  capped. `tests/taunt.test.mjs`, `tests/steepdrop.test.mjs` ("racing is all out").
- **What does not change:** single file (brush runs, decks, a boulder garden, `roomToPass`: nobody passes there), the
  bend laws (`RACE_CORNER`, `raceBend`, `spanHold` at `V_SPAN`), `RACE_AWAY`, water ahead, riding round anyone down
  (`_avoid`), riders solid (`separate`, `RIDER_SPACE`; with the collide switch `_noRam`), the pile-up rules
  (`pileups.md`), the friends' "never bail" switches, the planned falls' timer.
  Pushback and the buzz are the board's: `overload` is cleared every step, so they never nosedive; the cap keeps them out
  of nosedive territory.
- **Pauses** only while the ambulance has the ride (`friends.raceHold`, set every tick in `main.js`: they ease back to
  friendly and come back to you, `return`), easing back in after. The player down does not pause it (below).

### Riding on through the player's fall (2026-12-10)

The owner: "if we are in race mode and the rider goes down, the other racers should not stop, they should just keep going".

Before: `raceTo` in `buddy.js step` was 0 while `player.crashed`, and the player down sent every friend, racing or not,
into `return`: it turned round, rode back along the trail at `V_RETURN` and stood beside the fallen player; once they were
up (a respawn) the race eased back in over 1.25 s from a standstill. Now `racing` (`mode === 'race' && !raceHold`) is the
whole switch:

- `raceTo` is `racing` only, so a fall of the player does not ease the race out; `return` is taken only when the player is
  down and NOT racing (friendly, or the ambulance holds), or for a pump circuit as before.
- Left `TOO_FAR` behind while the player is down it is still put `RACE_LOST` back (not handed the front by `place()`).
- A friend behind a downed player is not held to their speed (about 0) by the single file rules (a deck, a brush run, a
  boulder garden or split, `roomToPass`: `held` in `step`); it rides on and `_avoid` takes the heap as it does for a fallen
  friend (round it at speed on the open tread, creeping at `V_PAST` in a narrow place), or, unseen (`P_MISS`, too close to
  react), rides into it: a pile-up, decided in `pileup.js` as ever.
- The respawn (`friends.restart`) gives no wait to set off: race mode ends `startWait` at once, as before.
- The ambulance (a fall that empties the health meter: `ambulance.holds` is true from that fall on) still holds the ride,
  so racers ease out and come back as before: the ride is over then.
- Chatter is unchanged: the friends' `otherFall` lines are reactions ("You good?", "Yard sale!") said wherever they are,
  not a promise to stop.
- Friendly: unchanged (`return`, stopped beside the player). Distances are still metres of trail (`trailLength`).

Tests (`tests/taunt.test.mjs`): "racing, the player going down does not stop them" (a Redwood player at 20 mph falls
12 s in, up 4 s later with `restart()` as `main.js respawn()`: no friend enters `return` or `wait`, still `race` 1, never
under half `RACE_PACE`'s low end after the first 1.5 s, never re-placed, within 15 m of trail of where the same ride with
no fall has them, and over 40 m ahead of the player at the end); "a friend just behind the player when they go down rides
on past them" (12 m behind at z 420, 4000, 12000: never turns back, gets by or piles in); "friendly, the player going
down" (comes back, stops beside them); "race mode pauses while the ambulance has the ride". The first, second and fourth
failed on the old code.

### Behind a fast player (2026-12-04)

The owner: "I am riding with Michelle and Pixie and they are not keeping up with me at all.  Even if I taunt them they
can't catch up." A racing friend BEHIND the player rode `RACE_CHASE` 25.5 mph under `V_MAX`, so a player holding 27 or
more left it for good. Now, by the gap alone (never the player's speed): `RACE_CHASE` up to `RACE_BACK[0]` 4 m behind,
rising to all its board has (`topSpeed`: 1 mph under the nosedive speed, 29 mph on the flat; the board settles at about 28.2) by `RACE_BACK[1]` 14 m, and
on to `V_FAR` 33 mph from 15 to 40 m behind (`FAR_BACK`; not in single file); the bends' `RACE_CORNER` handicap fades
over the same 4 to 14 m. In front nothing changed: its own 22 to 25 mph, one burst per approach, catchable. Numbers
and the friendly side: `friends.md` "Keeping up with a fast player".

### Keeping up with Skyline (2026-12-08)

The owner: "in Race mode even with all the riders they are not keeping up.  I am going around 25-28 and staying out in
front of them all."

**Why.** Reproduced headless (`tests/pileup-crew.mjs`, one, two and four racing friends, a Skyline player who really holds
25, 26.5 or 28 mph where the trail allows it: the test helpers' `cruise` alone settles 2 to 3 mph short). Three causes, all
in the racing target, none a scale or clock bug (`main.js tick` steps the friends on the same `FIXED_STEP` world clock as
the player):

1. **In front**, a friend held `RACE_PACE` 22 to 25 mph, tuned for a Redwood board that holds 24.0. A Skyline player at
   25 to 28 went past in seconds.
2. **Behind**, it rode `RACE_CHASE` 25.5 mph up to 4 m back, rising to `topSpeed` (29) by 14 m back (`RACE_BACK`). That is
   a spring on the gap: it parked where the ramp equalled the player's speed, **8 to 11 m behind for minutes** (from 30 m
   back too: never closer at z 420 and 7000).
3. **The motor settles about 0.4 m/s (0.9 mph) short** of what a friend asks for (`_drive`: `ASSIST` only past that), so
   asked for 29 it rode 28.1, and up a climb (`V_MAX` 27.3) 26.4: never quicker than a 26.5 mph player there.

**Fix (keyed on the player's board, never their speed: still no rubber band).** With an uncapped player (`vCap` null,
Skyline), outside single file: a friend in front holds `RACE_PACE_OPEN` 11.4 to 12.7 m/s (**25.5 to 28.4 mph**, the same
wander, under `topSpeed` instead of `V_MAX`); one behind rides `topSpeed` from right behind (no `RACE_BACK` ramp, no
`RACE_CORNER` handicap); and `ASSIST` makes up all but `RACE_SETTLE` 0.1 m/s, never past `NOSE_MARGIN` under its board's
nosedive speed. A Redwood player's race is bit for bit as before (`RACE_PACE`, `RACE_CHASE`, `RACE_BACK`). In a split, a
boulder garden, a ford, a brush run or on a long deck the old race rules hold whatever the board: at 26 mph one went down
on a split's path (all out there was measured at `RACE_PACE`).

Headless, one friend, 120 s, five starts (z 420, 3000, 7000, 9000, 17000), the player's and friend's average speed over
the trail (bends and slow places included), the share of time the friend is in front, the gaps at 120 s, and from 30 m
back when it first got within 5 m:

| player holds | before: player / friend mph, in front | gaps at 120 s | after: player / friend mph, in front | gaps at 120 s |
| --- | --- | --- | --- | --- |
| 25, level | 22.1 / 22.0, 42% | -7 -10 -8 40 -9 | 22.1 / 23.0, 90% | 5 70 12 171 21 |
| 26.5, level | 22.8 / 22.7, 29% | -9 -9 -8 21 -5 | 22.8 / 23.1, 77% | -1 22 -4 99 6 |
| 28, level | 23.2 / 23.1, 28% | -8 -9 -7 1 -2 | 23.2 / 23.5, 62% | -1 -3 3 107 -3 |
| 26.5, 30 m back | 15%; within 5 m at never, 29, never, 53, 31 s | -9 -9 -8 22 -5 | 33%; at 57, 29, 44, 53, 11 s | -1 9 -4 127 -4 |
| 28, 30 m back | 14%; never, 29, never, 53, 87 s | -8 -9 -7 -7 -2 | 28%; at 85, 29, 58, 53, 11 s | -1 -4 3 83 -3 |

Two friends (z 420, 3000, 9000): in front 40% / 38% of the time at 26.5 / 28 before, 74% / 68% after. Four friends: 43% /
38% before, 72% / 69% after (these two measured before the single-file and brush rules; the one-friend table is the final code). On open trail (z 420, 3000) a 28 mph player and the pack now ride within a few metres of each
other; at z 9000 they get 100 m up the road, where the autopilot player keeps to the friendly slow-place limits (`trailSpeed`)
and racing friends are all out: a real player there is quicker than that autopilot.

**Passing.** Riders who are up are held `RIDER_SPACE` 1.25 m apart (`separate`, riders collide off), and the autopilot player
rides the centre line, so a quicker friend right behind can only get by where the player drifts or a bend opens a line: it
sits about a metre back until then. A wider passing line (1.3 m off the player's) was tried and dropped: out there the board
is on the rough verge (`onTrail` 0.25) and lost 5 mph.

**What it costs.** With the friends now beside a fast player, the player riding past them where they are held (`separate`
moves friends only) can shove them off the tread. In a brush run a racing friend held to `raceBend` just ahead of a quicker
Skyline player was swept into the bushes ("taunted, a fast player does not lose them" from z 6100): there it is now kept
ahead as a friendly one is (`pv + 0.5`, up to `trailSpeed`). Falls, final code, 11 starts (z 420 to 25000), 120 s, the player steady at 26.5 / 28 mph:

| | before | after |
| --- | --- | --- |
| two friends | 0 / 0 | 0 / 1 friend `brush` (z 21679, the two racing friends nose to tail in a brush run) and a pile-up of the other friend and the player |
| four friends | 3 / 4 (`brush`, `rock`, `landing`) | 2 / 4 (`landing` off a short bridge, `brush`, `water`) plus 2 friends and the player in one pile-up at z 21678 |

A Skyline player at 26 or 28 mph riding up behind racing friends through every brush run (7 runs, one and two friends, 28
rides): 18 friend falls before (they were caught there at 22 to 25), 13 now (20 without the brush keep-ahead).

`tests/taunt.test.mjs` "keeping up with Skyline" (fails on the old code: in front 13% at z 420); the Redwood tests (`floorIt`,
`chase`, "no creeping" now set the player's `vCap`) unchanged.

### Numbers (headless, `tests/pileup-crew.mjs`: autopilot player, two friends, no planned falls)

The owner's first report replayed from z 420: the player at 20 mph for 20 s, then flat out in Redwood (`vCap`, full lean,
easing only for the bends: it holds 24.0 mph on a straight). Gaps in metres of trail, friend 0 / friend 1.

| | 4 s | 20 s (at 20 mph) | 30 s | 44 s (floored) | 60 s |
| --- | --- | --- | --- | --- | --- |
| friendly (unchanged) | 10.4 / 13.1 | 5.0 / 4.7 | 1.1 / 4.4 | 3.2 / -6.8 | 5.3 / -0.8 |
| race, pace-matching (first) | 3.8 / 5.3 | 3.3 / 4.4 | 2.4 / 4.3 | 3.3 / 4.4 | |
| race, flat out (second) | 20.9 / 24.0 | 65.3 / 71.8 | 68.0 / 76.5 | 82.0 / 94.0 | |
| race, own pace (now) | 17.8 / 18.6 | 37.2 / 39.2 | 24.6 / 26.6 | 10.8 / 11.0 | -3.3 / -0.8 |

(The first two race rows were measured with a 25 mph cruise, which holds about 23; the friendly row with the Redwood input.)

A racing friend set 35 m (and 39 m) ahead of a floored Redwood player, 10 starts (z 420 to 21000) x 2 riding ages, 40 runs:

| | flat out (V_RACE, acbcfab) | own pace (now) |
| --- | --- | --- |
| within 12 m in 60 s | 6 of 40 (only in the first seconds, at 9 s median, before they are up to speed) | 28 of 40 (median 30 s) |
| time behind the friend, at 8 s then at 60 s (median) | 4.7 s then 8.2 s | 4.6 s then 2.9 s |
| gap in metres at 60 s (median) | 90 | 19.5 |
| in 180 s: player gets by | 0 of 40 | 33 of 40 (median 105 s); in front 35% of the time |
| bursts / falls / top speed | none / 0 / 28.2 mph | 72 in 40 runs / 0 / 28.2 mph (in bursts only) |

With the friends' planned falls on (150 s, same 40 runs): no falls, no pile-ups; the player gets by in 30 of 40 and is in
front 26% of the time.

Twisty, slow stretches (z 1500, 5200, 14000, 21000) are where the gap in metres holds longest: both riders are held by
the same hairpins there, and a slow place squeezes and stretches a gap in metres (an accordion) without changing the time
between them. A 20 mph player falls back about 55 m a minute (time gap 5.6 s at 8 s, 11.3 s at 60 s); racing friends 30 m
behind a 20 mph player come by and are 20 m and more ahead by 48 s. Pinned in `tests/taunt.test.mjs`
("the report", "no rubber band", "catchable", "a 20 mph player does not catch", "behind a 20 mph player", "the long race").

### Planned falls in a race

A racing friend is usually well clear of the player, so `_fallFair` (`pileups.md`) lets its planned falls happen as in
friendly riding; one that falls up the trail is then a body in the player's way like any other (a pile-up if ridden into).
Only while it is within `FALL_CLEAR_MIN` of the player's speed (just passing, or being passed) is a due fall deferred. Measured over
4 minutes from z 420 (falls on): 13 mph, racing 2 friend falls (friendly 0); 20 mph, racing 1 (friendly 1); no pile-ups (measured with the flat-out race; the own-pace race: see Numbers above).

## What is said (`chatter.js` "the taunt", text in `tools/voices.mjs` TAUNT_LINES)

On each toggle the PLAYER's character says `tauntOn` (to race) or `tauntOff` (back to friendly), then each friend on the
ride answers once (`tauntOnReply` / `tauntOffReply`), the first 0.6 s and the second 1.4 s after the toggle, each waiting
its turn (one speaker at a time). Priority `P_TAUNT` 1.2: above the chat (it cuts a conversation off), under a steep
drop's talk, a trick, water and a fall. A new toggle replaces any taunt lines still waiting. The player's character
speaking these is one more exception to "the player only makes noises" (with the catch phrase, the rut song and
conversations).

**Recorded (2026-12-03).** Three variants per character per event for all nine riders: `TAUNT_LINES` in `tools/voices.mjs`
(also appended to each rider's `SCRIPTS` after the Bart conversations, in the sprites, in `voices.json`; batch log in
`docs/voices.md`). A bank without them (a rider with no entry) queues nothing at all: no line, no subtitle, no
conversation cut off, no random draw (`_taunt` checks the bank first). The toast and the marker show the state meanwhile.
Lines are written for any pairing and one or two friends (no names, no "you two"), in each character's voice from
`voices.md`'s Cast; Trooper "insists it is not a race".

## Unverified

How it feels (riding on past a fallen player, and whether being left behind after a fall reads well on a phone; whether the race now has ebb and flow on a phone, whether a real player rides the bends like the autopilot that the numbers use, whether the 4 s burst reads as a friend digging in); a real pad's L1 (any standard-mapping pad has it at index 4); the rumble; how the recorded lines sound (nobody has heard them on a device).

Moved from CLAUDE.md 2026-12-03, full text: racing friends ride their own pace (`RACE_PACE` 22 to 25 mph; a capped Redwood board holds 24.0), slower in bends (`RACE_CORNER`), a 4 s burst toward `V_RACE` only when a closing player is within 12 m (`RACE_BURST`, one per approach), else under `V_MAX`; no player speed in the target; friendly unchanged (hashed rides in `tests/taunt.test.mjs`).

Moved from CLAUDE.md 2026-12-03, full line: Then (2026-12-03): "We also need to work on the other riders when we taunt. They just seem to match my speed. We were going 20 together and then I floored it and they just stayed right in front of me at the same distance. They need some racing logic if we can.", then "The race a little to hard now. They seem to just go at max speed now. it is better, but I could not catch them at all.": racing friends ride their own pace (`RACE_PACE` 22 to 25 mph; a capped Redwood board holds 24.0), slower in bends (`RACE_CORNER`), a 4 s burst toward `V_RACE` only when a closing player is within 12 m (`RACE_BURST`, one per approach), else under `V_MAX`; no player speed in the target; friendly unchanged (hashed rides in `tests/taunt.test.mjs`).

## The CLAUDE.md entry in full

Moved here word for word on 2026-12-03 to make room in CLAUDE.md (the owner's quotes stay there too).

Then (2026-12-03): "We also need to work on the other riders when we taunt. They just seem to match my speed. We were going 20 together and then I floored it and they just stayed right in front of me at the same distance. They need some racing logic if we can.", then "The race a little to hard now. They seem to just go at max speed now. it is better, but I could not catch them at all.": racing friends ride their own pace (`RACE_PACE` 22 to 25 mph), slower in bends (`RACE_CORNER`), one 4 s burst per approach (`RACE_BURST`); no player speed in the target; friendly unchanged (`tests/taunt.test.mjs`).

### As CLAUDE.md had it (shortened there 2026-12-04, verbatim)

(the owner: "And I want a way to taunt the friends. L1 on the controller should give them a verbal taunt and then they will ride more aggressively and it will feel more like a race. Press it again to verbally move back to a friendly pattern.") L1 / LB or key G toggles the friends race / friendly (every ride starts friendly; Solo nothing); lines `TAUNT_LINES` in `tools/voices.mjs`. `buddy.js` race mode; `tests/taunt.test.mjs`.

## As CLAUDE.md had it before 2026-12-10 (verbatim)

Two Taunt lines shortened in CLAUDE.md on 2026-12-10 to make room for the riding-on-through-a-fall quote (the quotes stay there):

```text
Then (2026-12-03): "We also need to work on the other riders when we taunt. They just seem to match my speed. We were going 20 together and then I floored it and they just stayed right in front of me at the same distance. They need some racing logic if we can.", then "The race a little to hard now. They seem to just go at max speed now. it is better, but I could not catch them at all.": racing friends ride their own pace (`RACE_PACE`), never the player's speed.
Then (2026-12-05): "Also, when we are in Race mode no one should stop for the steeps or anything.  It is all out.": no stop, no slow places; capped only at a drop's lip and a boulder garden (`raceSlowSpeed`).
```

## As CLAUDE.md had it before the docs review (2026-12-05, verbatim)

Lines shortened, regrouped or corrected in CLAUDE.md on 2026-12-05 (every owner quote stays there), as they stood.

From "Taunt":

```text
(the owner: "And I want a way to taunt the friends. L1 on the controller should give them a verbal taunt and then they will ride more aggressively and it will feel more like a race. Press it again to verbally move back to a friendly pattern.") L1 / LB or key G toggles the friends race / friendly; lines `TAUNT_LINES` in `tools/voices.mjs`. `buddy.js` race mode; `tests/taunt.test.mjs`.
```

## From CLAUDE.md, Features (moved 2026-12-21, verbatim)

### Taunt
(the owner: "And I want a way to taunt the friends. L1 on the controller should give them a verbal taunt and then they will ride more aggressively and it will feel more like a race. Press it again to verbally move back to a friendly pattern.") L1 / LB or key G toggles the friends race / friendly; lines `TAUNT_LINES` in `tools/voices.mjs`. `buddy.js` race mode; `taunt.test`.
Then (2026-12-03): "We also need to work on the other riders when we taunt. They just seem to match my speed. We were going 20 together and then I floored it and they just stayed right in front of me at the same distance. They need some racing logic if we can.", then "The race a little to hard now. They seem to just go at max speed now. it is better, but I could not catch them at all.": own pace (`RACE_PACE`).
Then (2026-12-08): "in Race mode even with all the riders they are not keeping up.  I am going around 25-28 and staying out in front of them all.": vs Skyline, `RACE_PACE_OPEN`.
Then (2026-12-05): "Also, when we are in Race mode no one should stop for the steeps or anything.  It is all out.": `raceSlowSpeed`.
Then (2026-12-10): "if we are in race mode and the rider goes down, the other racers should not stop, they should just keep going": no `return`.
Details: `taunt.md`.
