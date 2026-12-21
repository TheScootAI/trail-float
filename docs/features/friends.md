# Friends

The full write-up, moved verbatim from CLAUDE.md (its "Features" entry there keeps the rules that must not break). Paths are from the repository root.

Up to two riders on real `BoardSim`s with rules for throttle and steering: they lead, pace themselves, wait, yield, fall, chase and ponder steep drops.
(Superseded 2026-12-05: any number of friends, up to `MAX_FRIENDS` 8, `menuflow.js`; "Any number of friends" below.)
Code: `rider/buddy.js` (brain), `rider/friends.js` (bodies); `tests/buddy.test.mjs`.

**Friends** (`rider/buddy.js`, pinned by `tests/buddy.test.mjs`). Each friend is a real
`BoardSim` on the same trail with rules for its throttle and steering, stepped in `tick()`
beside the player's; `rider/friends.js` gives it a board, a `Rider` and its own character
instance (a `Skin` drives one body, so `loadRiderSkin(name, who)` builds one per body from a
file downloaded once; friends' files start after the player's own). Things learned:
  (Docpass note, 2026-12-12: `loadRiderSkin` is gone; `Friends` now takes a `loadSkin(name, slot)` callback from `main.js`, and a slot past the first two keeps one built character, not two.)
- **The chase camera hides anything straight ahead on the centre line** behind the player's
  own rider: measured over 6 km, a friend 8 m ahead was clear of them only a quarter of the
  time. So the friends ride close (5 m and 8.5 m), on opposite sides of the tread with a
  slow carve, and the camera rides 0.45 m higher while anyone is along (`chase.lift`,
  `FRIENDS_LIFT` in `main.js`) so they show over the rider's head. Check
  the four-place friends screenshot (`playtest`) before changing leads, sides or the lift.
- **A friend has a pace of its own** ("the other riders match my speed too well. If I slow down they should not slow right down. Fine for them to get ahead of me and then realize it and slow a bit for me to catch up. Or get way ahead and pull over and wait for slow poke ... and have a comment about it"). `PACE` (8.4 and 7.6 m/s, wandering by `PACE_SWING` 1 m/s) is what a leading friend rides at: `want = max(pace, pv - err * 0.55)`, so a slower player is ridden away from and a faster one is kept up with. Once a friend is `EASE_GAP` (34 to 56 m) ahead of a player slower than its pace it either realises and eases off (`easing`: `max(0.8, 0.45 pv)` until the player is within `EASE_UNTIL` 20 m) or, with `P_OBLIVIOUS` 0.4, does not notice; at `WAIT_GAP` (100 to 150 m) it pulls over (`wait` state: stops `WAIT_SIDE` 2.4 m off the centre line; never with a bridge within 40 m ahead, `dryAhead`: one once rolled to a stop off the side of a deck into the river) until the player is within `WAIT_UNTIL` 16 m, and when the player gets within 34 m of it `main.js` raises the chatter event `slowpoke` ("slow poke!"), heard because it is inside `HEAR_DIST`. `TOO_FAR` is now 420 m. The old rule that stopped a friend 22 m ahead is gone; a stopped player (under 0.4 m/s) still stops them. The `slowpoke` lines (two variants per character) are recorded as an extra take with the other new events (see Voices). Pinned by `tests/buddy.test.mjs`; the tests about the centre line skip a friend that was pulled over in the last 8 s (`waitedAt`).
- **Closer at speed** (the owner, of the speed trial: "Also at the higher speed the other friends were closer and that was increasing the feeling as well, a little view blocking but that is ok"). Near things passing close are what makes speed felt (`speed-feel.md`), so the friends come in as the PLAYER's speed rises: `closeness(v)` in `buddy.js` is `smoothstep(CLOSE_FROM 5.4 m/s (12 mph), CLOSE_TO 8.94 m/s (20 mph), |v|)`, smoothed per friend (`buddy.close`, `CLOSE_RATE` 0.5/s). `leadAt(lead, k)` = `lead * (1 - 0.4 k)` (`CLOSE_LEAD` 0.6), never under `CLOSE_FLOOR` 4.0 m (so friend 0: 5 to 4 m, friend 1: 8.5 to 5.1 m) and the pace of a leading friend is capped toward the player's speed as `k` rises (`own + k (min(own, pv) - own)`), or its own 17 to 19 mph pace carries it 15 to 60 m ahead at 15 to 20 mph. Unchanged at or under 12 mph; `V_MAX` 12.2 m/s untouched. Lateral offset (`sideAt`, `CLOSE_SIDE`) is deliberately NOT narrowed or widened: nearer at the same 0.55 m is already nearer the frame's edges; widening by 15% or 35% put a friend off a river bridge at 25 mph (tread 1.6 m, deck 2.5 m). Measured in the headless harness (autopilot player, two friends, `separate`, 120 s after 60 s; gap in m of trail, share of time directly ahead within 15 m and 0.35 m of the player's line): today 10 mph 49 / 54 m ahead (pace carries them away, they wait), 15 mph 36 / 45, 20 mph 17 / 7.3 (11% / 27% on the line), 22 mph 4.1 / 7.2, 25 mph 3.9 / 6.9 (23% / 27%); with the rule 20 mph 2.6 (dips in bends, 4 in the straights) / 4.5 (11% / 24% on the line), 22 mph 2.4 / 4.3, no wipe-outs, nearest 1.25 m. In the game at 19 mph after 23 s: 15 / 8 m before, 6.5 / 4.8 m after (screenshots at z 420, 1000, 2100, 3000 show them at the edges of the frame beside the rider, trail readable). Cost: a friend 4 m ahead is overtaken more often when the player brakes harder than it in a hairpin, and a passed friend cannot slip back through at 0.55 m (`separate`, 1.25 m), so it spends the usual `FOLLOW_GRACE` behind. Pinned by `tests/buddy.test.mjs` ("closer at speed"). Unverified: how it feels on a phone.
- **Friends ease off now and then** ("the other riders should just slow a bit here and there to let me get in front"). Every `YIELD_EVERY` (22 to 55 s of riding, seeded per buddy) a friend that is leading and ahead of a moving player (over 4 m/s) takes the `follow` behaviour on purpose for `YIELD_TIME` (3.2 to 4.8 s): it drops about 3 m/s behind and a few metres back, so you end up in front, and then stays behind and drifts forward after `FOLLOW_GRACE` as usual. About a fifth to a third of the time a friend is behind you. Pinned by `tests/buddy.test.mjs`; the tests that are about something else set `yieldIn = Infinity`.
- **Friends stop at a steep drop to think about it** (`Buddy._ponder`, state `ponder`,
  `buddy.ponder = { drop, phase: 'approach' | 'wait' | 'go', why, ... }`; pinned by
  `tests/steepdrop.test.mjs`). Only a friend who is leading with the player behind: from 70 m of
  `s` before the lip it gets up to `PONDER_AHEAD` 22 m further in front (at most 3 m/s faster, on
  the straights), brakes at 2.4 m/s^2, and stops `PONDER_HOLD` 2.6 m short of the lip at its own
  edge of the tread (`PONDER_SIDE` 0.9 m off the centre line: a solid rock can reach to 1.25 m from the line and a trunk to 1.35, and the headless tests have no colliders, so do not widen it); one who finds a friend already
  there queues `PONDER_QUEUE` 3.6 m behind, on the other side (the queue is by who is in front,
  not by index: the second friend leads by more and gets there first). Then: the player rides
  between them and over the lip, and they follow 0.9 s and 2.3 s later (`why: 'after'`); or nobody
  goes, and after `PONDER_TIME` 6 to 10 s (1.8 times that for the one in eight who loses their
  nerve) the first rolls in alone at `V_ROLL` and waits at the bottom, the second moves up and goes
  at least 2.2 s later (`why: 'alone'`). The player pulling up beside them changes nothing: everybody stands
  and looks. The standing-about is only timed once the player is within `PONDER_SEEN` 25 m (a friend
  with its own pace can be at the lip long before a slow player, and waits there for them); one
  that has pulled over to `wait` for a slow player stays pulled over. Riders are solid
  (`separate`, 1.25 m): riding between two standing friends nudges each about 0.35 m outward. A friend behind the player, chasing or returning never stops, it just rolls the drop.
  No planned falls and no easing off while pondering; its own rng (`prng`) so the fall and yield
  sequences did not move. A standing friend nods its head down the drop (`Rider.peer`). Measured:
  a player at 7 m/s finds them standing 2 to 4 s before arriving; at 10.5 m/s the player catches
  them still braking (they cannot get far enough ahead: `V_MAX`) and they simply follow. `buddy.thinks = false` switches it off
  (the other buddy tests do). `buddy.mates` (set by `friends.js`) is who to queue behind.
- **Behind has two reasons.** After the buddy's own fall (`mustChase`) it chases hard (`V_CHASE`)
  until back in front. If the player just passed it, it `follow`s 4 / 6 m behind at the
  player's speed and after `FOLLOW_GRACE` (10 s) creeps forward at most `V_DRIFT` (0.8 m/s)
  over the player's speed. `want = pv - err * 0.55` alone would give +5 m/s at 5 m behind.
- Measure distance to a person in metres on the ground. The trail parameter `s` is world z,
  which under-reads on a diagonal: friends "2 m away" by `s` stood 5 m off. On a mountain
  it is worse, so a friend's `gap`, `lead` and `TOO_FAR` are metres of trail (`trailLength`).
- Friends and both autopilots (`autopilot()` in `main.js`, `tests/helpers.mjs`) take bends
  through two pure helpers in `physics.js`: `trailAim(s, v)` (look-ahead in metres of trail,
  shortened in bends tighter than 15 m, because aiming further cuts across a hairpin) and
  `trailSpeed(s)` (speed limit from the bends in the next 40 m; Infinity on ordinary trail,
  so ordinary trail rides exactly as before). In tight bends a friend moves toward the
  centre line.
- **They ride round a skills feature** (it stands on the centre line, `docs/features/skills.md`):
  from 8 m of trail before it to as far after, eased in over 8 m more, a friend keeps to its own
  side at least `hw + f.dev + SKIRT` (0.42 m) off the centre line, in every state but `wait` and
  either way along the trail. The timber is the player's. Pinned by `tests/skills.test.mjs`.
- **Riders are solid to each other** (the owner: "Don't let riders clip through each other"): `separate()` in `buddy.js`, called by `Friends.step` after the friends' steps, pushes a friend's board out to `RIDER_SPACE` (1.25 m on the ground) from the player and from the other friend, at most 0.2 m a step. The player is never moved. A friend pushed sideways is not steered round: it just slides clear. Anything new that rides the trail (trail traffic) must use it too. Not covered: ragdolls against other riders.
- **Only riders who are up** (2026-12-02, pile-ups: `pileups.md`): `separate()` skips any pair with a crashed member. Someone who is down is neither pushed nor pushes, so a friend is no longer slid round a fallen player's board: riding into anyone who is down at `PILE_V` 3 m/s or more is a pile-up (`pileup.js`). A friend rides round someone down ahead (`Buddy._avoid`: side out past them from 30 m, `V_PAST` 2.4 m/s from 12 m) if it saw them in time (not nearer than 0.9 s of its speed when first in view; `P_MISS` 0.2 of the rest, on its own seeded stream `pileRng`); coming back to a fallen player it slows by itself and stops short as before. A friend's planned fall (`FALL_EVERY`) waits while the player would reach the spot in under `FALL_CLEAR` 2.5 s (`_fallFair`; after `FALL_DEFER` 20 s it needs only `FALL_CLEAR_MIN` 1.5 s): at 20 mph a fall 4 to 5 m ahead was ridden into in 0.6 s (`pileups.md`).
- A fallen rider is not where their board stopped. Friends go to `rider.root.position`
  (the `body` argument of `Buddy.step`) and pull up short of it; going to the board had
  them standing on the player.
- A friend gets `ASSIST` on top of its motor up to `V_MAX` (12.2 m/s, 27 mph) and its `overload` is
  cleared every step, or it could never get back in front of a rider who did not wait. The
  player's board goes to 30 mph before the nose drops, so a player holding over 27 mph leaves them. (Superseded 2026-12-04: "Keeping up with a fast player" below.)
  Friends ignore tread rocks and roots (`sim.obstacles = false`) and their planned falls
  are a timer (`FALL_EVERY`), never near water; they still hit trees and cabins.
- A friend gets up without a fade: `Rider.endFall(seconds)` eases every joint from where
  the body lay to the riding pose. The player's own reset keeps the fade.
- Steering at a point on the line ahead settles on a circle inside the bend (the heading error
  that holds a turn is smaller than the angle the chord makes): a friend cut a 16 m bend by
  0.9 m at walking pace. `aimOffset()` in `physics.js` moves the aim point outward by what the
  bend's curvature calls for; friends and both autopilots use it.
- Friends' boards cast no shadows (11 draws each saved). Two friends cost about 48 draw
  calls and 62k triangles on Low.
- **Long bridges** (2026-12-01): on a long bridge's 2.5 m deck friends ride single file down the middle and nobody passes (`deckHold` in `buddy.js`, from 20 m before the deck to 8 m after). Side by side, `separate` pushed a friend over the edge into the river. `docs/features/long-bridges.md`.

## Why (docpass, 2026-12-12: the owner's intent, what was tried, the reasons for the numbers)

- **The owner's intent**: friends on an adventure, not a race (CLAUDE.md "Friends, not a race"): "the other riders match my speed too well. If I slow down they should not slow right down. Fine for them to get ahead of me and then realize it and slow a bit for me to catch up. Or get way ahead and pull over and wait for slow poke ... and have a comment about it"; "the other riders should just slow a bit here and there to let me get in front"; "Don't let riders clip through each other".
- **Tried and changed**: friends that only closed at `V_DRIFT` were always way back ("other riders are not able to get in front of me anymore.  they are always way back.": `LEFT_BEHIND`); friends capped at 27 mph could not keep up ("I am riding with Michelle and Pixie and they are not keeping up with me at all.  Even if I taunt them they can't catch up.": a ceiling 1 mph under the nosedive); then the start from a stop ("When we start riding from a stop have the riders all have a different delay in starting up to 5 seconds when in friendly mode": `START_DELAY_MAX` 5 s, the owner's number).
- **Why distances are metres of trail** (`trailLength`), never `s` or z: a metre of z on a switchback is several of trail.
- **Real `BoardSim`s** on the same trail (not scripted paths): reason not recorded.

## Any number of friends (2026-12-05)

The owner: "can you make it so I can select as many friends as I want to ride with me.  I want to see how it performs."
Then: "For the friends one I just want to try it.  No need to do anything fancy.  I could just make it low quality if I have
to.  I am trying to see how it feels to do a group ride before we worry about performance". So: no level of detail, no
lower update rates; every friend is a full friend.

- Pick any number up to `MAX_FRIENDS` 8 (`menuflow.js`; every character but the player's). `Friends` starts with two
  slots, as always, and `grow(n)` adds more as they are picked (a new slot takes the others' mode, race hold, field and
  `pace`; `main.js` gives it a character cache, `Built(1)`: one built character kept per extra body, not two).
- Friends 0 and 1 ride exactly as before (`slotOf(0)`, `slotOf(1)` are the old numbers; `tests/taunt.test.mjs` hashes
  five two-friend rides). From the third on, `slotOf(i)` puts each in a column behind them: lead `8.5 + COLUMN_STEP (3.5) *
  (i - 1)` m (12, 15.5, 19 ...; 60% of that at speed, so 2.1 m apart), sides alternating, `stand` and `follow` further
  out (+1.6 m and +2 m each). Their own paces `PACE_MORE` (17 to 19 mph) and wander periods. Placed at a ride's start
  in that column: at least 3.45 m between any two riders.
- Single file (a slow area, a brush run, a long deck): each one `FILE_GAP` behind the one before (`FILE_GAP * index`).
- A steep drop: the queue at the lip is by how many are standing in front (`PONDER_QUEUE` each), and each one further back
  than the second follows the player down `PONDER_STAGGER` 1.4 s after the one before.
- `separate`, pile-ups (`pileup.js`) and chatter (`chatter.js`) were already for any number: every pair, one speaker at a
  time; `main.js` `listen()` keeps a `said` record per slot as slots are added.
- The FPS readout (pause menu) ends with "friends N" while friends are along.

Measured headless (`tests/pileup-crew.mjs`, 7 or 8 friends, 60 s): no NaN, nearest two riders who are up 1.21 to 1.24 m
(`RIDER_SPACE` 1.25), nobody stuck. With planned falls on, 180 s: 4 or 5 friends' falls per ride (each has its own
`FALL_EVERY` timer: with seven, a fall about every 40 s) and now and then a chain of pile-ups in the column (z 20700: three
friends and the player in two seconds). The brain costs about 4 to 5 ms of Node CPU per simulated second per friend
(120 steps). Not measured: frame rate, draw calls on a phone (each friend is a character and a board: about 24 draws).
Pinned by `tests/buddy.test.mjs` ("many friends") and `tests/menuflow.test.mjs`.

## Keeping up with a fast player (2026-12-04)

The owner: "I am riding with Michelle and Pixie and they are not keeping up with me at all.  Even if I taunt them they
can't catch up." Measured before the change (headless, `tests/pileup-crew.mjs`: the autopilot player, two friends, no
planned falls, 60 s): at a shown 15 and 20 mph the friends were in front or within a few metres; holding 26 to 27 mph
they were 12 to 64 m behind and not closing, friendly, and 28 to 43 m behind in race mode. Three causes:

1. **The ceiling.** `V_MAX` 12.2 m/s (27 mph) was a friend's top speed everywhere, and the player's board goes to 30
   (32 downhill). A player at 27 or more was never caught. Now a friend's ceiling is its own board's:
   `Buddy.topSpeed(s)`, `NOSE_MARGIN` (1 mph) under the nosedive speed here and up the climb ahead: 29 mph on the flat,
   up to `V_TOP` 13.86 m/s (31 mph) down a descent, `V_MAX` up a climb (as before: the nosedive there is 28). It is a
   ceiling, not a pace: under 27 mph nothing changes.
2. **Left far behind** (a ponder at a lip, a fall, a slow place while the player rode on at 27): closing at 1 mph takes
   minutes. From `FAR_BACK` 15 m of trail behind the player the ceiling rises, to `V_FAR` 14.75 m/s (33 mph: more than
   a player can hold) by 40 m. A friend's board never nosedives (`_drive`), and this happens behind the camera; inside
   15 m it is an honest board again. Not in single file (a brush run, a slow area, a long deck).
3. **A chase fell off things.** Chasing (friendly) a friend rides faster than the player, and at 23 mph one went off a
   short bridge's side at z 6274 (so before this change too), then was 60 m back. A friendly chase now takes a racing
   friend's care: the bends ahead at `RACE_GRIP` (`raceBend`) and a short bridge down its middle at `V_SPAN` (22 mph)
   (`_chaseSpeed`, the span lane). No `RACE_CORNER` handicap.
   The same care whenever its target is over `V_MAX`, chasing or not (`want > V_MAX`): a friend leading a 28 mph
   player rides at speeds the old ceiling never let it reach.

Race mode: behind the player a racing friend rode `RACE_CHASE` (25.5 mph), so a taunt could not bring one back. Now its
pace rises with how far back it is, from `RACE_CHASE` at `RACE_BACK` 4 m behind to `topSpeed` at 14 m (and `V_FAR`
beyond `FAR_BACK`), and the `RACE_CORNER` handicap in the bends fades with it. Still never the player's speed: only the
gap. In front it is as it was: its own 22 to 25 mph, catchable.

After (same harness, gaps of the two friends at 60 s, m of trail, - is behind; the player's mean shown speed):

| start z | player | friendly before | friendly after | race before | race after |
| --- | --- | --- | --- | --- | --- |
| 420 | 22.3 mph (bends) | -1 / -1 | -1 / -1 | -37 / -35 | -10 / -11 |
| 3300 | 26.9 mph | -12 / -14 | -1 / -3 | -37 / -36 | -15 / -16 |
| 6100 (a steep drop they stop at, then a bridge) | 25.7 mph | -48 / -64, one fall | -23 / -10 | -43 / -28 | -17 / -15 |
| 9000 | 21.6 mph | -14 / 1, one fall | -10 / 1, one fall | -26 / -10 | -11 / -4 |

(The table was measured before the last cap, `want > V_MAX`; the sweep below is the code as it is.)

The whole trail (a start every 1 km from z 300 to 30300, 75 s each, the autopilot player aiming at 29.5 mph and slowing
only as the trail makes it: a mean of 15 to 25 mph; the code before against the code after, both modes, 62 rides each).
Friends' falls: before 3 `brush`, 2 `landing`, 1 `water`; after 2 `brush`, 1 `landing`. Rides ending with a friend more
than 15 m behind: 21 before, 4 after (z 300 friendly -16 / -1; z 20300 friendly -22 / -13, before -27 / -10; and two
race rides with a friend's fall in a brush run, z 6300 -5 / -22 and z 18300 -25 / -10, before -8 / -29 and -96 / -55).
Race gaps closed everywhere (z 3300: -50 / -52 to -10 / -11; z 28300: -49 / -46 to -13 / -14).

One thing found on the way: with `want > V_MAX` taking the chase's care everywhere, a friend kept in front of the
player in a brush run ("nobody passes in there", `BRUSH_AHEAD`) slowed for its bends to 21 mph with a 27 mph player on
its tail, and was pushed into the bushes (z 21596; no fall with `separate` off, none before the change). That care is
left out in single file (`!single`): no fall, gaps -1 / -2 as before.

A player truly holding the speed (throttle held to 28 or 29 mph, slowing for nothing, 60 s): at z 3300, aiming at 29,
the player was over 27.5 mph for 50 s on end and the friends settled 13 and 14 m behind, friendly, and 19 m racing;
aiming at 28 (a mean of 25 to 26) they were 3 to 12 m behind, friendly, 11 to 17 racing (z 3300, 3640, 9880). So a
player at the very top of the board draws out to about 15 to 20 m and no further: a friend near the player has
`topSpeed` (29 mph on the flat; its board settles at about 28.2, `_drive`), and the extra to `V_FAR` only begins at
`FAR_BACK` 15 m. Not fixed, and not new: where the friends slow to 6 to 8 mph (the ford at z 23387, and again near z 23630) and
this harness's player does not (its `slowFalls` are off: a real player over about 12 mph falls in a ford), they are
130 to 150 m back a minute later, before and after alike; the far-behind rules (`TOO_FAR`) then apply.

At a shown 15 and 20 mph every number is as before (in front or within 7 m; racing they pull away). Still true: a
player holding the very nosedive speed inches away from a friend near them (1 mph), and is caught when they ease off;
a friend leading at 26 mph can still come off at a drop (the fall at z 9362 is theirs, not a chase's). `SPEED_SCALE`
changes none of this: friends and player share the world's clock. Pinned by `tests/buddy.test.mjs` ("a fast player is
not left") and `tests/taunt.test.mjs`. Supersedes "a player holding over 27 mph leaves them" below and in `speed.md`.

## Left behind, and back in front (2026-12-01)

The owner: "other riders are not able to get in front of me anymore.  they are always way back."

**How it was measured.** The tests' autopilot slows for everything a follower does (`trailSpeed`: steep drops, ruts,
fords, boulder gardens, splits), so it never leaves the friends behind at one and never saw this. The harness now has
`world({ hold: true })`: a player who holds a speed, slowing only for the bends (`bendSpeed`, new export of `physics.js`)
and to 12 mph in a ford or ruts (faster is a fall there), and through a split, a boulder garden, a steep drop or a grand
hill at the speed held, as the owner rides. (Since the gardens were loosened, 2788c9f, the harness's weave clips a boulder
at 18 mph and never gets through: `hold` takes a garden at 12 mph too; a friend coming back to a fallen player through a
garden or a split rides at `V_RETURN_SLOW` 2 m/s, under `CRASH_ROCK`: at `V_RETURN` 3.6 one went down, 'rock'.) The table: 12 windows of 1000 m of z, one every 2600 m from z 0 to 31200,
each from a fresh start, falls on; share of the time each friend is ahead of the player (gap >= 0), mean gap (m of trail),
and share more than 20 m behind. (*) from an earlier probe over the same windows.

| mph | hold d195b1e | hold e47e7d5 (before) | hold now | autopilot d195b1e | autopilot e47e7d5 | autopilot now |
| --- | --- | --- | --- | --- | --- | --- |
| 12 | 77% / +37 m / 6% | 76% / +36 / 8% | 92% / +48 / 2% | 88% / +47 | 88% / +48 | 91% / +48 |
| 15 | 63% / +17 / 17% | 57% / +7 / 26% | 84% / +29 / 4% | 79% / +31 | 77% / +29 | 84% / +32 |
| 18 | 33% / -16 / 28% | 31% / -31 / 44% | 66% / 0 / 8% | 54% / +2 (*) | 51% / +2 | 73% / +4 |
| 20 | 24% / -24 / 37% | 26% / -39 / 46% | 66% / -2 / 10% | 36% / 0 | 39% / 0 | 66% / +2 |
| 22 | 22% / -29 / 40% | 30% / -35 / 42% | 56% / -5 / 16% | 27% / -1 | 30% / -1 | 65% / +1 |

One continuous ride over the whole trail at 18 mph (hold) before the fix: the friends behind 84% and 82% of the time
(z 420 to 16000, 16000 to 31200), mean gap -111 and -119 m; a split left them 330 to 370 m back, for 8 to 14 minutes.

**The causes** (no single commit; it built up):
1. `follow` only ever closed at `V_DRIFT` 0.8 m/s, however far back, and the motor settles about 0.4 m/s short of what
   is asked (`_drive` adds `ASSIST` only past that), so it closed at about 0.4 m/s. Once a slow place had held a friend,
   100 m behind took minutes. (`V_CATCH` 1.5 is only before `FOLLOW_GRACE`; `behindT` had long run past it.)
2. Slow places stopped dragging the player (c78a478, "nothing drags"; 4b4d7c5, a split is no limit) while the friends
   kept their caps, and they grew: splits of 150 to 280 m with beams (f4c2450), boulder gardens of 80 to 146 m
   (8153618), grand hills (`V_HILL` over 250 m), long steeps and ruts. Bisected with a hold player at 18 mph, mean gap:
   -15 m (12a6a94, before the slow areas), -19 (68b8c7e), -21 (d195b1e), -37 (5130a4d, the long splits), -37 now.
3. Closer at speed (63a16cd) caps a leading friend's pace at the player's from 12 to 20 mph, so once passed (a yield, a
   bend) a friend had only the drift to get back: on plain trail at 18 mph about half the time behind (18% before it).

**The fix** (`buddy.js` unless named):
- `LEFT_BEHIND` 10: a friend more than 10 m behind its follow spot (14 / 16 m behind the player) is `left` and chases
  (state `chase`, as after its own fall, but `mustChase` stays false so there is no "you didn't wait" line) until it is
  `CHASE_DONE` 2.5 m in front (at 1 m a nose in front and a dip in a bend made it a follower again, 10 s behind).
- `V_DRIFT` 1.5 (0.8): about 1.1 m/s in practice, so after a pass or a yield it is back in front in 7 to 10 s after the
  10 s `FOLLOW_GRACE` (kept: "follow a few metres behind for ten seconds, then drift back in front").
- `V_SPLIT` 8.9 m/s, 20 mph (`physics.js`, was 5.0): a split is no limit and its plain path is ridden at 20 mph in
  `slowareas.test.mjs`; at 5.0 a split alone cost 150 to 220 m.
- Faster than the player close to them (within 4 m of the follow spot), no more than `A_CATCH` 3 m/s^2 round a bend (at
  least 1 m/s more; 0.5 in a brush run): a chasing friend ran 1.6 m wide at 21 mph beside the player.
- Single file where the tread is narrow (a slow area, a brush run, a long deck): the second friend keeps `FILE_GAP` 2.5 m
  behind the first's spot (closer at speed had the two leads 1.1 m apart: abreast, and `separate` pushed one into a
  boulder), no yields start there (one eased off in a brush run's bend and ran into the bushes), and nobody comes past
  the player from behind within the follow spot there.
- `roomToPass(s, side)`: no passing (either way) where the ground 1.45 m out lies more than 0.25 m off the tread's or is
  water, over the next 15 m; one already alongside gets clear (on if a nose ahead, else back). Passing a player on the
  centre line puts a friend 1.25 m out, off the tread: at a bank it went over at 23 mph (cause 'landing'), into a pond
  ('water').
- `separate` in a boulder garden or a split moves a friend along the trail, not sideways (sideways put it into a boulder,
  'rock'), and pushes the player's friends out of the player once more after the friends are pushed off each other.

**After**, one continuous ride over the whole trail at 18 mph (hold): behind 45% and 41% of the time, mean gap -7 and
-3 m (before 84% / 82%, -111 / -119 m). Time from 10 m behind to in front again, by what held them: a steep drop's
ponder 7 to 22 s, a split 20 to 27 s, a ford or plain trail 7 to 42 s, ruts 10 to 85 s (220 s at z 11600 to 12300, where
ruts, a boulder garden, more ruts and a steep drop come one after another), a long steep 47 to 63 s, a boulder garden
about 60 s, a grand hill 67 to 72 s. Those are intentional slow places (`V_RUT`, `V_BOULDER`, `V_HILL`, the ponder): the
loss is up to 100 m and more, a friend gains at most `V_MAX` - 8 = 4.2 m/s on a player at 18 mph, so 25 s is the floor;
`V_MAX` and those caps were not raised (the levers if it is still too slow: a friend's `V_RUT`, `V_BOULDER`, `V_HILL`). Pinned by `tests/buddy.test.mjs` ("a player holding 18 mph ...": 1500 m from z 20700, ahead
at least 50% and mean gap at least -3 m: before 1% and -115 m, now 69% and +0.4; "left behind at a slow place ...": the
steep drop at z 3253, in front again within 25 s of the player going over: 14 and 23 s, before never in 90 s).

Costs: traffic now parts round friends who are in front more (`passersby.test.mjs` kids' spread skips a group within 10 m
of a friend). Unverified: how it feels on the phone and with a gamepad; the passes are pushes in the headless world.
Unplanned falls (planned falls off, the whole trail z 420 to 31200 with the hold player): before, 5 at 18 mph (water,
landing, a split's boulder, water, landing; most beside the player) and 1 at 20; now 1 at 18 and 2 at 20, all 'landing'
on plain trail, one of them the same spot each time (z 12473, chasing at 25 mph, far from the player). Still open: that
landing, and a player who rams a friend in a boulder garden shoves it along the corridor (it slides; it does not fall).

## Never stood in your way (2026-12-10)

The owner, just after playing 115c3eb: "i was riding and the other riders suddenly appeared in front of me all stopped and I
crashed into them". Then (relayed in the session): friendly mode, near the start of the trail, the owner had got out ahead of
the friends, so they were behind and then in front, stopped.

**How it was looked for.** `tests/friendstop-probe.mjs` rides the player (holding a speed, or scripted) and the friends as
`main.js` `tick()` does (falls on, `restart(salt)` at every respawn as `respawn()` does, collide on or off) and logs every
moment a friend is 0 to 60 m of trail in front of a player over 10 mph, on the tread (|d| under 1 m; the edge spots at 0.9 m
are by design, so the tests count |d| under 0.6), going under 3 m/s: `appeared` if it was not within 60 m in front 2 s
earlier, else `stopped`; and every friend moved more than 3 m in one step (a teleport). Run on 115c3eb and after: z 420 for
900 s at 15 and 22 mph, friendly and race, with and without the player falling every 45 s; the start of the trail through the
side trail at 15 to 25 mph main / 6 to 12 mph side, four salts, collide on and off (72 rides); the side trail ridden down.

**Causes found** (all friendly; race mode had none):
1. **`TOO_FAR` put a friend in front, standing.** A friend more than 420 m of trail from the player was `place()`d: `lead`
   (5 / 8.5 m) in front, on the centre line, at 0 m/s. Both at once when the gap both read jumps, which a side trail did
   (cause 2); on plain trail too (z 3810 on 115c3eb: a friend 420 m back after its fall, put 8.5 m in front of a player at
   14.5 mph). Now `_rejoin`: `REJOIN_BACK` 60 m of trail behind the player (the way they are going), at their speed (V_MAX at
   most), `chase` / `left`: behind the chase camera, coming up from behind at V_FAR as any friend left behind. A friend
   picked while the player is moving (`Friends.set`: the pause menu, the title backdrop) still goes to its lead, but at its
   own edge of the tread (`PONDER_SIDE`) and at the player's speed, never standing on the centre line.
2. **A side trail made the gap jump** (`side-trails.md`). Riding the test trail down past friends waiting at the top, at
   z 950 both read 420 m and were put in front, standing (reproduced on 115c3eb from a natural ride: start z 420, up the main
   trail at 18 mph, down the side trail at 8 mph; up the side trail from the start, 72 rides, it never fired: the friends
   catch up before the fork). `playerTrail` now reads the player there at their share of the main loop.
3. **A friend got up on the centre line.** After its own fall `sim.respawn()` stood it on the centre line at 0 m/s, `chase`;
   the player arriving found it 2.4 to 21 m in front at 14 mph (3 or 4 times in 900 s at 15 mph on 115c3eb). Now it gets up at
   its own edge (`_edgeReset`, `PONDER_SIDE` 0.9 m; not in a slow area, which has its own lane), facing up the trail.
4. **A respawn's start wait held friends in the player's way.** `restart(salt)` gave every friend up to 5 s of standing
   wherever it was, and a friend that came back to the fallen player (`return`) stands on the tread just in front of them,
   often facing back: the player pulling away met it 3 to 25 m on (5 to 7 times in 900 s with a fall every 45 s). Now a friend
   in front of the player (gap over -1 m) and not at its own edge ends that wait at once and rides off; one at its edge (where
   `place()` stands a waiting friend at a new ride) or behind keeps it. So after a respawn the staggered start is mostly the
   friends behind the player.

After (the same rides): none of the four; standing on the line within 30 m in front: 0 (115c3eb: 3 to 7 a ride).

**Ruled out:** drawing late (friends are hidden only for an empty slot, `friends.js`; no level of detail, no distance
culling); a ponder at a lip (stops at its edge, 0.9 m, by design: the player rides between); `wait` for a slow poke (2.4 m
off the centre line); the mushroom trip and its herd (nothing in `buddy.js` reads them).
**Not reproduced or left:** the owner's exact ride (speed and line unknown); the pump circuit's `pit` (friends wait on the
trail by the spur: not met by the probe's player, who rides past the circuit); a friend easing off at 1.5 to 3 m/s on the
tread well in front of a slow player (as designed). Unverified: how it looks and feels (no GPU, no hands).
Pinned by `tests/friendstop.test.mjs`; `tests/taunt.test.mjs` "left far behind" now asserts `REJOIN_BACK` back.

## The start from a stop (2026-12-05)

The owner: "When we start riding from a stop have the riders all have a different delay in starting up to 5 seconds when in friendly mode"

- `buddy.js` `START_DELAY_MAX` 5. Each friend draws its own `startWait`, uniform 0 to 5 s, at every start: a new ride (`place(player, salt)`, the live game's random salt, as the steep-drop tosses) and a respawn after a fall (`friends.restart(salt)` from main.js `respawn()`). Its own stream, `startRng = makeRng((9173 + index * 59) ^ salt)` (first draw discarded), so no other draw moves (`rng`, `prng`, `pileRng`). No salt (tests, a mid-ride re-place of a friend `TOO_FAR` away): no wait, rides bit for bit as before. (2026-12-10: a respawn's wait ends at once for a friend in front of the player and not at its edge: "Never stood in your way" above.)
- The clock starts when the player pulls away (over 0.5 m/s), not at placement, so a player who sits on the title or the first seconds is not left ahead. While it runs the friend's target speed is 0: it stands at rest, stepped off as at any stop (friends.js `update`), and then rides off as ever (`chase` once the player is ahead).
- A waiting friend is placed at the edge of the tread on its own side (`PONDER_SIDE`, 0.9 m), not on the centre line, so a player pulling away rides past it. On the centre line the autopilot ran into it 2 s in (a pile-up, with riders colliding on).
- Friendly only: race mode (taunt, `mode === 'race'` or `race > 0`) sets `startWait` to 0 at once. The player falling does too, friendly (they come to them, `return`); racing, the respawn's wait is ended at once like any other. Friends stopped mid-ride (steep-drop ponder, waiting for a slow poke, left behind) never get one.
- Chatter: no `slowpoke`, `chase`: those read states a start never sets; main.js does not say `passed` while `b.starting`.
- Test: `tests/startdelay.test.mjs`. Feel is unverified (no GPU, no play).

## Race mode: the taunt (2026-12-02)

The owner: "And I want a way to taunt the friends. L1 on the controller should give them a verbal taunt and then they will
ride more aggressively and it will feel more like a race. Press it again to verbally move back to a friendly pattern."
Everything above is the friendly mode, the default on every new ride. `buddy.mode` 'race' (set by `friends.setMode`, held
for every slot) eases `buddy.race` 0..1 in over 1.25 s and out over 2 s. While it is above 0 a friend RACES (2026-12-03,
the owner: "They just seem to match my speed. We were going 20 together and then I floored it and they just stayed right in
front of me at the same distance. They need some racing logic if we can."): its target speed has no player's speed in it.
Then ("The race a little to hard now. They seem to just go at max speed now. it is better, but I could not catch them at
all."): in front it holds a pace of its own, `RACE_PACE` 22 to 25 mph wandering over 25 to 31 s (a capped Redwood board
holds 24.0), takes bends at `RACE_CORNER` 0.85, chases at `RACE_CHASE` 25.5 mph with the player in front, and only in a
`RACE_BURST` 4 s burst (a closing player within `RACE_DEFEND` 12 m; one per approach) goes toward `V_RACE` 13.0 m/s
(29.1 mph; never within `NOSE_MARGIN` 1 mph of the nosedive speed of the climb ahead); else under `V_MAX`. Held by the
trail (`raceBend`, short bridges `spanHold`, berms `RACE_BERM`, the slow places). A floored Redwood player closes 35 m in
about 30 s on most trail and gets by; a 20 mph player drops back; one behind comes by where there is room (`roomToPass`). It never waits,
eases off, yields or ponders a drop; far out of sight (`RACE_AWAY` 250 to 400 m) it sits up, left `TOO_FAR` behind it is
put `RACE_LOST` 300 m back, never in front. Just ahead of a closing player it edges toward their line (`RACE_BLOCK`).
Toggled back it eases down at `RACE_COOL` 2 m/s^2 into the friendly pattern (way ahead: it pulls over to wait). Single
file, passing room, decks, brush, water, `_avoid` and the pile-up rules are unchanged. Paused only while
the ambulance holds (`raceHold`); the player down, it rides on (2026-12-10, the owner: "if we are in race mode and the rider goes down, the other racers should not stop, they should just keep going"): no `return`, the player
catches up, see `taunt.md` "Riding on through the player's fall". With the mode never toggled the friends ride bit for bit as before (five hashed rides in
`tests/taunt.test.mjs`). Full write-up and numbers: `taunt.md`.

## Origin (moved from CLAUDE.md)

- Friends bullet (decisions): they lead a little ahead but let you pass, follow a few metres behind for ten seconds, then drift back in front; they wait when you stop, come back when you fall, fall off now and then, and if you do not wait they catch up and take the front again. No timer, positions or score; the taunt (L1 / G) is opt-in.

## Rules that must not break (moved from CLAUDE.md)

Must not break: distances to people are metres on the ground / of trail (`trailLength`), never `s`; riders who are up are solid (`separate`, `RIDER_SPACE` 1.25 m, the player never moved), one who is down is a pile-up; go to the fallen body (`rider.root.position`), not the board; check the four-place friends screenshot before changing leads, sides or the lift.

Must not break: distances to people are metres on the ground / of trail (`trailLength`), never `s`; riders who are up are solid (`separate`, the player never moved), one who is down is a pile-up; go to the fallen body, not the board; check the four-place friends screenshot before changing leads, sides or the lift.

Moved from CLAUDE.md 2026-12-03, full text: Must not break: distances to people are metres of trail (`trailLength`), never `s`; riders who are up are solid (`separate`, the player never moved), one down is a pile-up; go to the fallen body; check the four-place friends screenshot before changing leads, sides or the lift.


Moved from CLAUDE.md 2026-12-03, full text: Must not break: distances are metres of trail (`trailLength`), never `s`; riders up are solid (`separate`), one down is a pile-up; check the four-place friends screenshot before changing leads, sides or the lift.

### As CLAUDE.md had it (shortened there 2026-12-04, verbatim)

Up to two riders on real `BoardSim`s (decision above; the owner: "the other riders match my speed too well. If I slow down they should not slow right down. Fine for them to get ahead of me and then realize it and slow a bit for me to catch up. Or get way ahead and pull over and wait for slow poke ... and have a comment about it", "the other riders should just slow a bit here and there to let me get in front", "Don't let riders clip through each other"). `rider/buddy.js` (lead, pace, wait, yield, ponder, pit, chase), `rider/friends.js`; `tests/buddy.test.mjs`.

Speed scale, feel pass (2026-12-04): a friend's board has `sim.pace = SCALE` (it flies as the player's does) and `sim.clock` 1 as before; its falls tumble on the wall clock. The keeping-up sweep at 1.25, before and after: `speed.md` "Feel pass".

## As CLAUDE.md had it before the docs review (2026-12-05, verbatim)

Lines shortened, regrouped or corrected in CLAUDE.md on 2026-12-05 (every owner quote stays there), as they stood. Corrected as stale: "Up to two riders" (now any number to `MAX_FRIENDS` 8, `menuflow.js`).

From "Friends":

```text
Up to two riders on real `BoardSim`s (decision above; the owner: "the other riders match my speed too well. If I slow down they should not slow right down. Fine for them to get ahead of me and then realize it and slow a bit for me to catch up. Or get way ahead and pull over and wait for slow poke ... and have a comment about it", "the other riders should just slow a bit here and there to let me get in front", "Don't let riders clip through each other"). `rider/buddy.js`, `rider/friends.js`; `tests/buddy.test.mjs`.
```

## From CLAUDE.md, Features (moved 2026-12-21, verbatim)

### Friends
Riders on real `BoardSim`s (decision above; the owner: "the other riders match my speed too well. If I slow down they should not slow right down. Fine for them to get ahead of me and then realize it and slow a bit for me to catch up. Or get way ahead and pull over and wait for slow poke ... and have a comment about it", "the other riders should just slow a bit here and there to let me get in front", "Don't let riders clip through each other"). `rider/buddy.js`, `rider/friends.js`; `buddy.test`.
Then (2026-12-01): "other riders are not able to get in front of me anymore.  they are always way back.": `LEFT_BEHIND`.
Then (2026-12-04): "I am riding with Michelle and Pixie and they are not keeping up with me at all.  Even if I taunt them they can't catch up.": a friend's ceiling is 1 mph under the nosedive (`topSpeed`, `V_FAR`).
(2026-12-05): "When we start riding from a stop have the riders all have a different delay in starting up to 5 seconds when in friendly mode": own random 0 to `START_DELAY_MAX` 5 s each; a taunt or fall ends it; `startdelay.test`.
Details: `friends.md`.
