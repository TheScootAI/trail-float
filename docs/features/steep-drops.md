# Steep drops

The full write-up, moved verbatim from CLAUDE.md (its "Features" entry there keeps the rules that must not break). Paths are from the repository root.

Short roll-ins (1.6 to 2 m in 6 to 7 m of trail) on ordinary trail, where friends stop and think before dropping in.
Code: `land.js` `trailSteepDrops` / `steepAhead` / `trailSteepSigns`, `buddy.js` `_ponder`; `tests/steepdrop.test.mjs`.

**Steep drops** (the owner: "there should be some spots where the other riders come to a stop at
and contemplate going forward because the drop is so steep. Always a fun time."; `land.js`
`trailSteepDrops` / `steepAhead` / `trailSteepSigns`, pinned by `tests/steepdrop.test.mjs`). A
chute / roll-in on the ordinary trail, part of the trail profile (`rawProfile` adds `steepProfile`):
- **Shape**, in metres of trail from the lip: a gentle 34 m climb (`STEEP_CLIMB`) of 45% of the
  fall, 4 m of level run-up (`STEEP_LEVEL`: where friends stand), a lip that rolls over in 1.2 m
  (`STEEP_LIP`), a face at `STEEP_GRADE` 0.6 (31 degrees), a 5.6 m transition (`STEEP_OUT`) easing
  to nothing, then a hollow the tread climbs out of over 36 m. Half up, half down, so the tread is
  never a causeway or a trench. The design fall `h` is 1.6 to 2.0 m over 6.1 to 6.7 m of trail;
  with the lie of the land the measured lip-to-bottom fall is 1.2 to 2.5 m and the steepest half
  metre 25 to 33 degrees. It is a smooth curve sampled into the 1 m profile, never a step (the
  test samples the riding surface every 5 cm).
- **Where**: one candidate per 520 m slot at a seeded spot (`makeSteep`), by arithmetic on the place
  records and `smoothBase` alone. **The picker must never sample the ground** (`groundHeight`
  reads the profile it shapes) nor call a landmark function (their siting samples the ground).
  Never before `STEEP_START` (300 m), in a mountain's zone, where the tread is levelled for water,
  a bridge or a cabin, within 70 m of a gap landmark's half-slot middle, within 56 m of a meadow's
  middle (the barn), within `STEEP_SPACING` (560 m) of the last one, where the trail bends, or
  where the land climbs beyond the lip (one on a 15% climb fell 1.1 m instead of 2). In the first
  31 km (z 0 to 31200, measured 2026-11-29): 26 of them, one every 1.7 km of trail, 561 to 2616 m
  of z apart (the long gaps have a mountain, a Sidewinder or a great lake in them), the first at
  s 353 (the far end of the first water tower's clearing, dropping toward the first meadow), then
  1712 (moved from 1345 by the first pump track), 2447, 3253, 5552. `ordinary(s)` is 0 in the footprint (`steepZone`): no rollers, kickers, ledges,
  rocks or roots there.
- **How it rides** (`tests/steepdrop.test.mjs`, figures in `docs/measurements.md`, "Steep drops: how it rides"): rolled slowly the wheel stays down; from about 8 m/s the lip throws air that lands on the transition (`CRASH_IMPACT` 6.2 was tuned to land, just, at 25 mph); faster is a gamble; **a hop off the lip at 10 m/s is a wipe-out on about three in four**. The sign says to roll in slow.
- **Followers brake for it**: `steepSpeed(s)` in `physics.js` (folded into `trailSpeed`) is `V_ROLL`
  3.2 m/s from 1.5 m before the lip to the bottom, rising with distance at 1.6 m/s^2, Infinity
  beyond 60 m: both autopilots and the friends roll every steep drop and nothing else changes.
- **Racing friends do not stop** (the owner, 2026-12-05: "Also, when we are in Race mode no one should stop for the steeps
  or anything.  It is all out."): with `race > 0` there is no `_ponder` (one under way is dropped) and no `steepSpeed`.
  A racing friend is braked only to `RACE_ROLL` 8.5 m/s (19 mph) at the lip (`buddy.js` `raceSlowSpeed`, over
  `RACE_SEARCH` + 15 m; flat out it fell on landing 2 times in 52 passes, at 10 m/s 2 in 156, at 9 m/s none). Grand
  hills and long steeps are not capped. Friendly friends still stop and think. `tests/steepdrop.test.mjs` ("racing is
  all out"): over every drop in z 0 to 20000, racing never ponders and comes to the lip no slower than `RACE_ROLL` - 0.6,
  nobody falls; friendly, someone ponders at three in four or more.
- **Stop or send** (the owner, 2026-12-05: all of them stopped at the first steep: "Just have that be a random thing riders do
  so they don't always stop."; then "All the riders stopped at the first drop.  We wanted it to be a random thing for each rider to stop or
  just send it"): a leading friend tosses once per drop (`skipped` / `skips`) with `P_SKIP` 0.5 to ride straight in.
  The toss stream was `makeRng(4441 + index * 77)`, the same every ride, so the first drop always went the same way: now
  `place(player, salt)` reseeds it (`friends.js` `place`; `main.js` `resetTo` passes a random salt each ride). Tests pass
  no salt, so a seed is a seed. `tests/steepdrop.test.mjs` ("a fresh toss each ride"): the same with no salt; over 40
  salts each friend both stops and sends, and both stop in under half.
- **The sign**: `kind: 'steep'`, a tutorial-sized brown panel (a pictogram of the tread falling
  away, STEEP, "DROP AHEAD", "ROLL IN SLOW") `STEEP_SIGN_LEAD` 26 m of trail before the lip, placed
  by `signSpot`, the fifth column in the top row of the atlas (`ATLAS_W` is seven cells: see
  `signs.js` for the map of columns). Not in
  `trailSigns`; `signCollide` and `signDistance` include it. A log (`groundcover.js`) lies across
  the tread on the lip, a hand proud of it (looks only: a thin dark line from the run-up), and a
  stout stake stands either side of the lip 1.7 m off the centre line (solid, like a sign post,
  cause `rock`): the pair of stakes is what marks the edge from a distance.
- **What it looks like**: from above the tread simply ends at a horizon 8 to 10 m ahead (it reads
  as an edge, not obviously as "steep"); from the side and from below it is plainly a bank. No
  special ground texture.
- Checked in the browser with the real colliders at nine drops (friends stood, rolled in alone, nobody crashed): `docs/measurements.md`, "Steep drops: checked in the browser".
- Lessons: (1) grade and length are per metre of TRAIL (`d.w` = metres of trail per metre of `s`
  at the lip). (2) The landing decides whether speed is fun or lethal: impact is
  `(groundVy - fvy) cos(slope)`, so the transition must still be falling where a fast rider comes
  down (5 to 6.5 m out); 2.3 m of fall was a wipe-out flat out, 2.0 m is not. (3) Check all of
  them, not the first: the hills under each differ.


## Why (docpass, 2026-12-12: the owner's intent, what was tried, the reasons for the numbers)

- **The owner's intent**: "there should be some spots where the other riders come to a stop at and contemplate going forward because the drop is so steep. Always a fun time."
- **Tried and changed**: at first every friend stopped at every drop; the owner: "Just have that be a random thing riders do so they don't always stop." and "All the riders stopped at the first drop.  We wanted it to be a random thing for each rider to stop or just send it": each rider decides for itself (`P_SKIP`). In race mode nobody stops (`taunt.md`).
- **`P_SKIP`'s value**: reason not recorded.

## Rules that must not break (moved from CLAUDE.md)

Must not break: the picker never samples the ground nor calls a landmark function (place records and `smoothBase` only); the face is a smooth curve, never a step; the landing transition must still be falling where a fast rider comes down.

Must not break (moved from CLAUDE.md): the picker never samples the ground nor calls a landmark function (place records and `smoothBase` only).

## As CLAUDE.md had it before the docs review (2026-12-05, verbatim)

Lines shortened, regrouped or corrected in CLAUDE.md on 2026-12-05 (every owner quote stays there), as they stood.

From "Steep drops":

```text
(the owner: "there should be some spots where the other riders come to a stop at and contemplate going forward because the drop is so steep. Always a fun time.") `land.js` `trailSteepDrops` / `steepAhead` / `trailSteepSigns`, `buddy.js` `_ponder`; `tests/steepdrop.test.mjs`.
```

## From CLAUDE.md, Features (moved 2026-12-21, verbatim)

### Steep drops
(the owner: "there should be some spots where the other riders come to a stop at and contemplate going forward because the drop is so steep. Always a fun time.") `land.js` `trailSteepDrops`, `buddy.js` `_ponder`; `steepdrop.test`.
Then "Just have that be a random thing riders do so they don't always stop." and "All the riders stopped at the first drop.  We wanted it to be a random thing for each rider to stop or just send it": `P_SKIP`.
Details: `steep-drops.md`.
