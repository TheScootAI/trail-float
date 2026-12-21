# Pile-ups

The owner (2026-12-02), having asked "when riders fall and another rider runs into them or their board, it should
cause a fall": "Build it on the main game and it is if anyone falls and anyone else hits that player or board, they
go down too. Anyone could hit anyone...it can be funny actually. Should have dialogs for it as well."

"Anyone" is the player and the friends (up to two), every pair, both ways: a friend into the fallen player, the
player into a fallen friend, a friend into the other. One who goes down in a pile-up is a hazard at once, so chains
happen. **Not the trail traffic** (hikers, bikers, other onewheelers, the ranger's truck): they stay "never solid,
never in the way" (`traffic.md`), and nobody trips over them.

## Why (docpass, 2026-12-12: the owner's intent, what was tried, the reasons for the numbers)

- **The owner's intent**: "Build it on the main game and it is if anyone falls and anyone else hits that player or board, they go down too. Anyone could hit anyone...it can be funny actually. Should have dialogs for it as well."
- **Riders colliding** is a choice on the Friends step, off by default ("Then have a setting to make it so riders can collide with other riders to make passing harder."; "Riders collide setting option should be on the Friends tab.  When selecting friends can decide if they can collide or not").
- **Tuned by the owner**: "i am running into others and no one is going down now.  maybe tweek it a bit." (3.5 mph closing); then "The rider collisions need a bit of forgiveness.  A bit.", "I think hitting arms should not count as collision with riders.  That alone would help a lots." (`BUMP_GAP` 0.46 m, the body not the arms) and "And then anything under 10mph should not count" (one 10 mph line for everyone; superseded 2026-12-08: a bump band from `BUMP_V` 3 mph and both down from `CRASH_V` 3.1 m/s, 7 mph, "Bumps again" in this doc).
- **Decided in `pileup.js` only**, from `sim.crashed`: the rule is in CLAUDE.md; reason not recorded.

## The rule (`src/pileup.js`, headless; `tests/pileup.test.mjs`)

- A rider is a hazard while its `BoardSim` is `crashed`, until it is back on the board (`respawn`, `place`, `reset`
  clear `crashed`, so a Start-at, a reset, the ambulance's end of ride and getting up all end it for free). Read
  from the sims every step, never from crash events.
- Its shapes on the ground: the riderless board, a capsule along its nose (`BOARD_HALF` 0.375 m either side of its
  centre: the pads' `PAD_Z` 0.245 plus 0.13 of bumper, from `rider/dims.js`; `BOARD_R` 0.14 m thick), and the body,
  a disc of `BODY_R` 0.45 m round where it lies. In the game the body is the ragdoll's pelvis (`rider.root.position`,
  passed in by `main.js pileUps()`); headless, and for the body's velocity always, a deterministic stand-in: it
  leaves the board `BODY_AHEAD` 0.35 m ahead at `BODY_CARRY` 0.75 of the board's velocity and slides to a stop at
  `BODY_DECEL` 7 m/s² (from 8 m/s: 4.6 m on). The ragdoll moves once a frame, after the fixed steps, so its
  position is never differenced for a speed.
- An upright rider is a capsule round its board (`BOARD_HALF`, `RIDER_R` 0.22 m: feet and shins over the rails).
  Overlapping either shape of anyone else who is down, **closing on it at `PILE_V` 3.0 m/s (6.7 mph) or more**
  (its velocity minus the shape's, along the line between the nearest points), it goes down:
  `sim.crash('pileup', its own speed)`, `sim.pileInto` = whom it hit (`'player'` or a friend's slot). Its board then
  keeps `KEEP_V` 0.4 of its speed (stopped short by what it hit); the body is thrown first, at the full speed, and
  goes over them (`rider.startFall` treats `pileup` like hitting something solid).
- Under `PILE_V` it is a nudge and nothing happens (a friend creeping past at `V_PAST` 2.4 m/s, pulling up beside you,
  a graze along a body). A wheel more than `CLEAR_H` 0.4 m above the fallen rider's ground hops over them.
- Only while riding (`main.js`: not on the title screen's autopilot backdrop, not while the ambulance has the ride);
  `?pileup=off` turns it off for comparing. Friends still steer round fallen riders either way.
- `PILE_V` was 4.0 at first (above `V_RETURN` 3.6, a friend coming back to you), but a friend following 3.5 m behind
  the player at 15 mph when they fell then braked and rode right through the body at 3.5 m/s with nothing happening.
  Returning friends reach the body slowly (they ease to their stand-off), so 3.0 is safe for them (the test rides it).

## What it costs (health, ambulance, segments)

- Health (`health.js`): `CAUSE_FACTOR.pileup` 0.8 (`DAMAGE_FACTOR` in `pileup.js`): slapstick, someone soft to land
  on, so a little less than an ordinary fall at that speed (20 mph: 19 points, against 24). The speed table is
  unchanged, so the 5 to 7 falls at 15 to 20 mph stay. On the Ride over screen it is "a pile-up"; the HUD says
  "Pile-up! Ran into a fallen rider" and toasts "Pile-up! Into HowLau" (the player) or "Gent piled into you".
- The ambulance comes only when a fall empties the meter (reason `'health'`), never for this cause alone.
- A pile-up is a fall like any other: segment timing counts the time (`respawned`), `respawn()` rules are unchanged.

## Friends (`rider/buddy.js`)

- `separate()` pushes apart riders who are up only. Someone down is neither pushed nor pushes: riding into them is
  a pile-up, not a slide past (before, a friend was slid round a fallen player's board).
- Riding round someone who is down (`Buddy._avoid`, `hazards` from `pileup.hazardsFor`, set by `Friends.step`): from
  `AVOID_LOOK` 30 m ahead a friend steers its side out past them (`PASS_CLEAR` 0.35 m beyond each shape, the far
  side of the line from where they lie) and from `AVOID_SLOW` 12 m it creeps by at `V_PAST`. Whether it sees them
  is decided once per fall, on its own seeded stream (`pileRng`, so the planned falls and easing off do not move):
  not when they were nearer than `REACT_T` 0.9 s of its speed (at least `REACT_MIN` 3 m) when first in view, and
  `P_MISS` 0.2 of the other times (not looking). One that did not see them rides its usual line and may go down
  on top of them. Coming back to a fallen player (`return`) always sees them unless too close, and slows by itself.
- Friends' own "never bail" rules (ruts, fords, wobble) are unchanged: this is one new cause that can drop a friend.

## Planned falls wait for the player (`Buddy._fallFair`)

A friend's scripted falls (`FALL_EVERY`, 80 to 210 s) were the main source of pile-ups, and unfairly: at 20 mph the
friends lead by 4 to 5 m (closer at speed), so a planned fall there was ridden into about 0.6 s later, under anyone's
reaction time (12 player pile-ups in 40 minutes at 20 mph, 60% of friend falls ahead). Now a due planned fall waits
(`nextFall` stays due) while the player is behind and would reach the spot in under `FALL_CLEAR` 2.5 s at their
speed (trail metres between them over the player's speed). It is never skipped: after `FALL_DEFER` 20 s of waiting
it goes as soon as the player is `FALL_CLEAR_MIN` 1.5 s back, never nearer. A friend behind or beside the player
falls at once. Time, not metres: 25 m is 6 s at 10 mph but 2.8 s at 20. Every other fall (a landing, a rut, any
pile-up) is as before, and a player who rides into someone they could see for a while still goes down.

## How often (measured headless, `tests/pileup-crew.mjs`)

Autopilot player and two friends with their planned falls, 5 minutes from eight starts along the trail (40 minutes
per speed). The autopilot never steers round anybody: an upper bound for a player who does. Pile-ups, and when the
player would arrive at each planned friend fall (trail gap over the player's speed at the moment it fell):

| mph | friend falls | pile-ups | player would arrive in | with a forced player fall a minute (40) |
| --- | --- | --- | --- | --- |
| 10 | 0 (they ride ahead and wait) | 0 | - | 0 (1 friend fall) |
| 13 | 9 | 0 | 5.0 to 23.4 s | 1 friend into the player |
| 15 | 12 | 1 player into a friend (reached 3.2 s after the fall) | 2.1 to 19.6 s (one with the player beside) | 2 friends into the player |
| 20 | 16 | 0 | all with the player beside or ahead (one unplanned 'landing' 0.1 s ahead) | 1 player into a friend, 1 friend into the player |

Before the rule, at 20 mph: 12 player-into-friend and 2 friend-into-friend from 19 friend falls, reached 0.01 to
1.6 s after (about 0.6). At 15 mph: 4 player-into-friend, reached 1.6 to 3.2 s after. Pinned by
`tests/pileup.test.mjs` (no planned fall under `FALL_CLEAR_MIN` s ahead of the player at 15 and 20 mph; the rule's
cases; a body seen 6 s ahead is still ridden into).

## Dialogs (`chatter.js`, recorded 2026-12-02)

Three roles, `PILEUP_EVENTS`, not in `EVENTS` (every character must have every `EVENTS` line recorded):

- `pileHit`: the one who rode in, lying on top of them (said while down, like `selfFall`);
- `pileHurt`: the one who was down and got hit (said while down);
- `pileLook`: a friend still up, neither of the two.

A friend rode in: they say `pileHit`, then (`P_PILE_TWO` 0.6) the one they hit says `pileHurt` if a friend, else the
other friend `pileLook`. The player rode in: the friend they hit says `pileHurt`, then the other friend `pileLook`
(else an ordinary `otherFall` about the player). The player's own character only makes its `ouch`, as for any fall.

The words are `PILEUP_LINES` in `chatter.js` (three per role for each of the nine riders with a voice; `pileupLines(c)`
gives them in recording order). **Recorded** (2026-12-02, one more eleven_v4 take per rider, each rider's own
ElevenLabs voice, appended to the sprites: `docs/voices.md`, "Pile-up lines"), so a pile-up now says these and not the
`alt` fallbacks. `tools/voices.mjs` puts them in each rider's `SCRIPTS` right after the first 53 conversations
(`CONVO_FIRST`), which is where they sit in the sprite; anything recorded later comes after them. Two lines changed
to what was said: Rootbeer's "Ugh! Ow! Little help here, buddy?" (a groan first) and Ranger's `pileLook` order (his
take said "Riders stacked like cordwood." first). A bank without them (a sprite that has not decoded yet, an old
`voices.json`) still falls back to the `alt` lines, never to an unrecorded one (`tests/pileup.test.mjs`).

## Riders collide (2026-12-05)

The owner: "Then have a setting to make it so riders can collide with other riders to make passing harder." Before it,
riders who are up were only pushed apart (`buddy.js` `separate`, the player never moved), so passing a friend was free.
A Workshop switch (since moved to the Friends step: the owner, "Riders collide setting option should be on the Friends tab.  When selecting friends can decide if they can collide or not"; `boardstyle.js` `ridersCollide`, Off by default; `?collide=1` / `0`; never in the tutorial) makes
them solid. Off, none of it runs: `PileUp._collide` and `Buddy._noRam` are never called and a ride is step for step the
same (`tests/pileup.test.mjs`).

- **Contact** (`pileup.js` `_collide`, every pair of upright riders, both ways, before the pile-up check): board
  capsules (`BOARD_HALF`, `RIDER_R`) within `BUMP_GAP` 0.46 m, i.e. the boards and the feet over the rails touching.
  It was 0.6 m, which counted the body and elbows over the rails; the owner, 2026-12-05: "I think hitting arms should
  not count as collision with riders.  That alone would help a lots." With the switch on, `separate` holds the player off a
  friend only to `TOUCH_GAP` 0.44 m between capsules (by the boards' nearest points) when the player is the one closing
  (each one's own speed toward the other, `_collide`'s rule), so the player can touch a friend from behind, at an
  angle or side by side; a friend closing on the player is held off `RIDER_SPACE` 1.25 m between centres as before
  (friends never ride into anyone). Where the two rules meet there is no jump: the owner, 2026-12-05, "The rider
  collision is not working at all now.  It is really wonky.  It just causes the riders to go flying in a direction."
  Abreast, who is "closing" is noise and flips every few steps; each flip from the capsules to `RIDER_SPACE` threw the
  friend up to 0.4 m in one 120 Hz step (48 m/s, both of `separate`'s passes at `SPACE_STEP`). Now a friend the player
  pressed in keeps that room (`sim.sepHold`) and eases back out to `RIDER_SPACE` at `SEP_EASE` 1 m/s (`separate`'s `dt`);
  one arriving from outside `RIDER_SPACE` is held there hard as before. In a brush run `separate` then moves a friend along the trail, not sideways (as in a
  boulder garden): pushed sideways by a player coming by, one went into the bushes. Off, `separate` is unchanged. A
  wheel `CLEAR_H` above the other's (one in the air): jumped over, nothing. One just up again (`UP_GRACE` 1.5 s, counted
  only while it touches nobody: a respawn on the line right on someone used up its grace and then fell with them) is not
  solid yet.
- **One line, 10 mph closing** (superseded 2026-12-08: a bump band again and a fall from 7 mph, see "Bumps again" below) (`CRASH_V` 4.5 m/s, along the line between them). Under it a contact is nothing at all:
  no speed trade, no wobble, no fall (`separate`'s push is all). From it the one closing the more "rode in" (a
  rear-ender; head on, the faster) and goes down, `crash('pileup')`, `sim.pileInto`, `sim.pileBump` true, and the one hit
  goes down too (`KNOCK_V`, the same: the owner, "when I ride into another rider, they should go down too"), with
  `sim.pileStruck` (knocked down BY the other: toast "X knocked down by Y" / "Knocked down by X", and no pile-up lines of
  its own). The same for a friend who rides in (the friends' guard, `_noRam`, leaks now and then). Health as a pile-up
  (x0.8), never the ambulance alone; the one hit falls at `hard`: the closing plus `SCRAPE` 0.3 of the speed they slide
  along each other (a side swipe tangles the boards; it never makes a contact count). `pileup.lastBump` keeps the last one,
  `pileup.bumps` counts them.
- **History of the line.** First 10 mph, with a softer bump under it: from 0.6 m/s closing the one who rode in lost 0.65
  of the closing and the other gained 0.35, and from 1.5 (later 0.8) m/s both got the knock's wobble, a few degrees
  ("Just a little is needed"), a pair not bumped again for 0.4 s. Then the owner, 2026-12-05: "i am running into others
  and no one is going down now.  maybe tweek it a bit.": 3.5 mph (`CRASH_V` 1.55 m/s) for the player, 10 mph
  (`MATE_CRASH_V`) for a friend riding in. The same day: "The rider collisions need a bit of forgiveness.  A bit." then
  "I think hitting arms should not count as collision with riders.  That alone would help a lots." then "And then
  anything under 10mph should not count": `BUMP_GAP` 0.46 and one line at 10 mph for everyone, the bump band, wobble
  and speed trade gone (`tests/pileup.test.mjs` pins 9.8 mph closing: nothing; 10.3: both down; boards 0.5 m apart, the
  elbows overlapping, at 18 mph closing: nothing).
- **Friends** (`buddy.js` `_noRam`, only with the switch on): for anyone up from `NORAM_BESIDE` 1 m to `NORAM_LOOK`
  20 m ahead within `NORAM_LANE` 0.55 m of its line (plus `NORAM_PER_V` 0.1 m per m/s it is closing; judged by trail
  offset, where its board is and where it steers, not across its heading, which swings in a bend), a friend free to
  pick its side (no brush run, deck, slow-area lane, skills timber, steep-drop wait) moves out to `NORAM_OUT` 0.95 m
  from them (within 1.25 m of the centre, `roomToPass`). While still in line its speed is capped so it could stop at
  `NORAM_BRAKE` 3 m/s^2 in the room to 1.4 m and `REACT_T` (0.9 s) of its speed short of them (in line closer than
  that, a fall ahead is too late to see, `_avoid`: friends in a queue piled up twice as often) plus the room they need to stop (at 3 m/s^2, or as hard as
  they are braking now: a player pulling up hard in front of a chasing friend was ridden into at 11 mph before), plus
  `NORAM_SOFT` 0.5 m/s (far under `CRASH_V`) tapering to none at that 1.4 m. Beside them
  (under 1 m ahead) no cap: held there, `separate` pushes a friend out over the tread's edge.
- **Making room for the player** (`_makeRoom`, friendly and free only): a player coming up from behind (within
  `NORAM_BEHIND` 8 m and closing by `NORAM_CLOSING` 0.3 m/s) or level (within `NORAM_LEVEL` 2 m) finds the friend moved
  out to `NORAM_OUT` 0.95 m from the player's line, on the side its board is actually on (on the target side it cut across
  the player's nose), within `NORAM_EDGE` and 0.6 m without `roomToPass`, never steering inward while the player is
  level. Still in their line and the player more than `NORAM_HOLD` 1.2 m back, it holds its speed (not over the player's)
  rather than brake in front of them (braking there, it was rear-ended). Passing up the middle at 20 mph past a crew at 5.6 mph: no contact (`tests/pileup.test.mjs`).
- **Chatter**: a bump fall reuses the pile-up path with `bump` set: a friend who rode in says `pileHit`; never
  `pileHurt` (its lines say the victim was already down) and never `pileLook` (two down). The player who rode in gets
  a friend's `otherFall`. Toasts: "Collision! Into X", "X crashed into Y". No new recordings.

Measured headless (`tests/pileup-crew.mjs` with `collide`, 15 to 25 minutes a ride): two friends with their planned
falls off at 10 m/s, stop and go, 3 m/s, racing at 9 and 12 m/s, and friends put 25 m behind a slow, stopping player
every 100 s (friendly and racing); then four friends with their planned falls on, at 9 m/s from four starts and stop
and go. No friend ever rode into anyone who was up; the friends still get in front about as often as with the switch
off; their planned falls are the same, and their pile-ups into a fallen friend about as many (0 to 5 a ride, 2 to 3
off; one sample of four friends stop and go had 5 against 0). Nearly every bump is the blind autopilot player riding
into a friend. One friend fall in the 10 m/s ride, cause 'landing' at z 9373, happens with the switch OFF too (from
starts 380, 400 and 440): a friend pushed out by `separate` while passing, not a collision. Off, a 120 s two-friend
ride hashes the same as before the change. Tests: `tests/pileup.test.mjs` ("riders collide").
(That was at a 10 mph `CRASH_V`; the paragraph is kept as measured then.)

**Tuned 2026-12-05** (the owner: "i am running into others and no one is going down now.  maybe tweek it a bit."). At
4.5 m/s it took riding in about 12 mph faster (closing is about 0.9 of the speed difference nose to tail, less at an
angle). Measured with two boards set up and driven into each other (a friend at 13 mph, 8 tries each): from behind,
1.5 mph faster never falls, 2.5 to 3 mph sometimes (a second contact), 4 mph and more 8 of 8; at an angle, 4 mph 5 of 8,
5 mph 7 of 8; a side swipe 3 mph 4 of 8, 5 mph 8 of 8. At 20 mph much the same. Long rides (700 s from z 420 and 5200,
stop and go, slow with friends reset behind, steady 9 and 12 m/s, racing at 11 m/s, surges 6/12): no friend rode into
anyone who was up and no friend fell into or onto another (friend-to-friend: 0 falls, 0 to 2 bumps a ride). Every fall
was the blind autopilot player riding into a friend: 0 to 2 a ride at steady speeds, 0 to 1 surging, 5 racing at 11 m/s
from z 420 (the autopilot never steers round anyone). Collide off, friendly rides with planned falls on (six starts, two
speeds, 120 s) hash the same as before the change. Off, unchanged (`tests/pileup.test.mjs` OFF test).
(That was at 3.5 mph; the same day it was forgiven to the one 10 mph line above, contact only where the boards touch.)


## Bumps again, and a lower line (2026-12-08)

The owner: "And the collisions with other riders is better, but now a little to forgiving.  I keep running into them and
nothing happens."

**Why nothing happened.** Contact was found (`separate` holds the player's capsule at `TOUCH_GAP` 0.44 m from a friend's,
inside `BUMP_GAP` 0.46, so the boards "touch" on every step of it), but under the one 10 mph line a contact was nothing, and
`separate` moves only the friend's position, never a speed. Friends ride at about the player's pace, so a rear-ender rarely
closed at 10 mph: riding up on a friend 1 to 4 m/s slower at 6 to 22 mph, the boards touched for 1 to 2 s on end (100 to 280
steps at 120 Hz), closing at up to 4.4 m/s, and both speeds stayed exactly where they were: the player simply shoved the
friend along by its position (2 to 4 cm a step). Into a friend standing still at 10 mph (closing 4.4): nothing either.
Not the cause: the axis (closing is along the line between the boards' nearest points, which is right for a rear-ender and
a swerve alike), the arms (they never counted, and still do not), or the friends being pushed away first (they are held at
`TOUCH_GAP`, which counts).

**Now** (`pileup.js`, the bump band of 2026-12-05 restored under a lower line):

- Under `BUMP_V` 1.3 m/s (3 mph) closing: nothing, `separate`'s push is all (abreast jostling, a friend creeping past at
  `NORAM_SOFT` 0.5).
- From `BUMP_V` to `CRASH_V`: a **bump**. The one who rode in loses `BUMP_TAKE` 0.65 of the closing, the one hit gains
  `BUMP_GIVE` 0.35 (they part; no more shoving a friend along), both are rocked by the knock's wobble (`STUMBLE_WOB` 0.65
  per m/s, at most `STUMBLE_MAX` 1: a few degrees, `sim.wob`, never the speed wobble), and each board's `onBump(closing,
  'rider')` fires (`main.js`: the knock's rumble for the player). A pair still in the same contact bumps once per
  `BUMP_REARM` 0.4 s. Speeds only, never positions, so the 2026-12-05 fling fix (`SEP_EASE`) stands. `pileup.soft` counts
  them, `pileup.lastSoft` keeps the last closing; `pileup.bumps` still counts only falls.
- From `CRASH_V` **3.1 m/s (7 mph)** closing (was 4.5, 10 mph): both down, as before (`pileup`, `pileBump`, `pileStruck`,
  `KNOCK_V` = `CRASH_V`). The owner can tune the two lines by the named constants.

This sits under the owner's 2026-12-05 "And then anything under 10mph should not count" (kept in the history above); the
2026-12-08 report is the newer word. No new voice lines: a bump is felt (rumble, wobble, the speed), a fall says what a bump
fall said before.

Measured (two real boards on the trail at z 420, stepped as `main.js` and `friends.js` step them: the player, `separate`
with `TOUCH_GAP`, `pileup.step`; the player behind on the same line, both holding their speeds; 3 s):

| player | friend slower by | before | after |
| --- | --- | --- | --- |
| 6 mph | 2 to 6 m/s (to standing) | touching 1 to 2 s, nothing, speeds unchanged | 3 bumps, both at 2 to 3 mph |
| 10 mph | 2 / 3 m/s | touching 1.2 to 2.4 s, nothing (closing 1.9 / 2.9) | 5 bumps: player 10 to 7 / 5 mph, friend up to 7 / 5 |
| 10 mph | 4 m/s, standing | nothing (closing 3.9 / 4.4) | both down |
| 15 mph | 2 / 3 m/s | nothing (closing 1.9 / 2.8) | 4 bumps: player to 12 / 10 mph |
| 15 mph | 4 m/s | nothing (closing 3.8) | both down |
| 15 mph | 6 / 8 m/s | both down (5.8, 6.5) | both down |
| 22 mph | 2 / 3 m/s | nothing (1.8 / 2.6) | 2 / 1 bumps: player to 18 / 17 mph |
| 22 mph | 4 m/s | nothing (3.6) | both down |
| any | 0 to 1 m/s | nothing | nothing (closing under 1.3) |

Into a racing friend setting off from a stop (`tests/pileup.test.mjs`, the crew): 5.4 and 6.5 mph nothing (it is away
first), 8.6 mph a bump, 10.7, 12.6 and 18.5 mph both down. Long crew rides (the "no friend rides into anyone" test: stop and
go, racing from behind, 700 s each): no friend rode into anyone, no friend fell but for being knocked down, the player 0
falls, as before.

Tests (`tests/pileup.test.mjs`): the lines and the trade (pinned with stand-in boards), a side contact held for 3 s bumps
once per `BUMP_REARM` and never falls, a swerve in at 13 m/s and 0.3 rad is a fall, a 0.12 rad graze a bump; and two real
boards riding up on a slower friend: a bump that checks the player and pushes the friend on (fails before: "no bump"), 4 m/s
quicker both down.

## Not verified

The feel (no GPU here): how a ragdoll piling onto another looks, whether 0.6 s at 20 mph is funny or annoying, and
that the real ragdoll's resting place matches the stand-in closely enough for the friends' line round it.

Moved from CLAUDE.md 2026-12-03, full text: Must not break: decided in `pileup.js` only, from `sim.crashed` each step (`PILE_V` 3 m/s; friends creep past under it, `V_PAST`); health as a fall (x0.8), never the ambulance alone; planned falls wait (`FALL_CLEAR`); lines recorded (`PILEUP_LINES`).

## Rules that must not break (moved from CLAUDE.md)

Must not break: decided in `pileup.js` only, from `sim.crashed` (`PILE_V` 3 m/s; `V_PAST`); health as a fall (x0.8), never the ambulance alone; planned falls wait (`FALL_CLEAR`).

Riders collide (2026-12-08): a bump (`BUMP_V` to `CRASH_V` 7 mph closing) changes speeds and the knock's wobble only, never positions; friends never ride in (`_noRam`), never fall but knocked down.

### As CLAUDE.md had it (shortened there 2026-12-04, verbatim)

(the owner: "Build it on the main game and it is if anyone falls and anyone else hits that player or board, they go down too. Anyone could hit anyone...it can be funny actually. Should have dialogs for it as well.") Not trail traffic. `src/pileup.js`, `buddy.js` `_avoid`, `chatter.js`; `tests/pileup.test.mjs`.

## As CLAUDE.md had it before the docs review (2026-12-05, verbatim)

Lines shortened, regrouped or corrected in CLAUDE.md on 2026-12-05 (every owner quote stays there), as they stood.

From "Pile-ups":

```text
(the owner: "Build it on the main game and it is if anyone falls and anyone else hits that player or board, they go down too. Anyone could hit anyone...it can be funny actually. Should have dialogs for it as well.") `src/pileup.js`, `buddy.js` `_avoid`, `chatter.js`; `tests/pileup.test.mjs`.
```

## From CLAUDE.md, Features (moved 2026-12-21, verbatim)

### Pile-ups
(the owner: "Build it on the main game and it is if anyone falls and anyone else hits that player or board, they go down too. Anyone could hit anyone...it can be funny actually. Should have dialogs for it as well.") `src/pileup.js`, `buddy.js` `_avoid`, `chatter.js`; `pileup.test`.
Then "Then have a setting to make it so riders can collide with other riders to make passing harder.": "Riders collide setting option should be on the Friends tab.  When selecting friends can decide if they can collide or not"; "and when I ride into another rider, they should go down too": a Friends step switch (`ridersCollide`, off; `?collide=1`). Then "i am running into others and no one is going down now.  maybe tweek it a bit.": from 3.5 mph closing both go down. Then "The rider collisions need a bit of forgiveness.  A bit." then "I think hitting arms should not count as collision with riders.  That alone would help a lots." then "And then anything under 10mph should not count": `BUMP_GAP`, `CRASH_V`.
Details: `pileups.md`.
