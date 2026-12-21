# Straights

The owner (2026-12-10): "there are a few long stretches that are straight and kinda boring". Offered: bend long
straights with gentle S-curves (1), add rolling ground (2), rocks and roots (3). The owner: "I like 1 and 2.  Add
some of those humps we have here and there, a couple of rocks and roots as well.  and then bend a few".

Code: `land.js` "Straights" (`straightLake`, `shoreStraight`, `shoreLift`, `shoreRockSlots`, `onShoreRollers`), read by
`rawProfile` and `makeObstacle`; `tools/straights.mjs`; `tests/straights.test.mjs`. Pins moved: `tests/greatlake.test.mjs`
(the shore's level, the ground-step bound), `tests/speedscale.test.mjs` (the ride from 3600).

## Why (docpass, 2026-12-12: the owner's intent, what was tried, the reasons for the numbers)

- **The owner's intent**: "there are a few long stretches that are straight and kinda boring" then "I like 1 and 2.  Add some of those humps we have here and there, a couple of rocks and roots as well.  and then bend a few"
- **How the straights were found**: measured, not assumed (in this doc): only the great lakes' shores (and later the mountain legs) are long and straight; the ordinary wander is never straight.
- **The bends waited** on the owner (bending a shore moves a great lake's plan, dock finds and pinned hashes); they were built on 2026-12-12 ("Shore bends").

## What is straight (measured, not assumed)

`node tools/straights.mjs` lists every run of 300 m of trail or more with no bend tighter than 30 m radius (the
centre line's curvature every 2 m of z), with what lies in it. On z 0 to 31200 (43.4 km of trail) there were 7 before the bends (now 2: "The bends" below):

| z | trail | what | held | humps before / after | rocks, roots before / after |
| --- | --- | --- | --- | --- | --- |
| 3394-3932 | 664 m | great lake 3640 | 319 | 3 / 8 | 4, 11 / 5, 13 |
| 6746-7056 | 311 m | the grand hill | 303 | 0 / 0 | 0 / 0 |
| 9624-10220 | 801 m | great lake 9880 | 374 | 1 / 8 | 4, 3 / 6, 5 |
| 15906-16354 | 574 m | great lake 16120 | 319 | 4 / 9 | 4, 3 / 5, 5 |
| 18522-18874 | 397 m | the long bridge | 353 | 1 / 1 | 0 / 0 |
| 22146-22570 | 529 m | great lake 22360 | 319 | 1 / 7 | 3, 4 / 5, 5 |
| 28358-28810 | 582 m | great lake 28600 | 319 | 0 / 5 | 4, 4 / 6, 5 |

(`held`: m of z where the tread is held for the place: no rollers, kickers, drops, rocks or roots. A hump: the tread's
highest within 6 m, 0.12 m and more over its lowest within 15 m both sides.)
(with 50 m instead of 30 m: five, the bridge and four of the lakes; 9880's ride has a 32 to 50 m bend). **The ordinary wander is never straight**: its 6 m / 102 m and 1.6 m / 48 m wiggle terms are on everywhere a
zone does not iron them out, and they turn it about 270 degrees in every 300 m of trail (median; 5th percentile 161);
no 300 m window stays within 5 m of its chord. So every long straight lies in a zone that irons them out: the five
great lakes' rides (the shore's long arc, R 43 to 65 m at its tightest, level and held clear for 130 m of z either side
of s0), the long bridge (its deck) and the grand hill (straight on purpose: the owner's photo). Mountain switchback
legs (200 to 260 m) are the only other gentle stretches; they climb, and were left alone.
(Then the owner: "one of those long boring sections is the ones around 1170M mark.  Those long straights down the
hill." The legs, 130 to 282 m of trail apex to apex, now weave, swell and have rocks and roots: `mountains.md`,
"Legs"; `node tools/straights.mjs --legs`.)

## What was added (every great lake, endless)

On the shore, from 30 m of z either side of s0 (the beach, at the apex) to 130 m (fading out by 160, as the place's
own hold ends and the ordinary trail's rollers and rocks take over). **Laid out in metres of trail, not of z**: the
shore's legs run 57 to 62 degrees off the z axis, so a metre of z there is 1.6 to 2.1 of trail (`shoreTable`: a
lake's trail-length table, 0.5 m of z a step, worked out the first time asked, since `greatLake` cannot walk its own
trail while it builds it).

- **Swells** (`ST_SWELL` 0.5 to 0.8 m, crest to crest `ST_WAVE` 36 to 50 m of trail, seeded per lake): the tread rises
  and falls. Up only from the level, so the tread is never nearer the water than its 0.8 m. Steepest about 7%; the
  crest's curvature lifts the wheel only past about 25 m/s: no air.
- **Rollers**: the ordinary trail's own (`rawProfile`: 0.26 m, `ROLLER_LENGTH` 8.5 m of trail), three in a set (25.5 m
  of trail): one on the way in (its seeded spot 130 to 190 m of trail before the apex) and one on the way out (75 to 130
  after), each slid a metre at a time either way until the whole set lies on the whole shore. `trailShoreRollers(s0, s1)`
  lists them. On the first 13 lakes the way out's sits 91 to 116 m of z after s0, the way in's 88 to 128 before.
- **Rocks and roots**: makeObstacle's own (shape, size, rng), up to two roots and two rocks per lake (`ST_ROCKS`),
  chosen root, rock, root, rock from the obstacle slots on the whole shore in a seeded order, 15 m of trail apart
  (`ST_ROCK_GAP`), 4 m of trail off the rollers. On the first 13 lakes: 2 to 4 each, always at least one of each. 364
  obstacles in z 0 to 31200 before, 380 after. No other slot changes: a shore slot's own pick replaces the place's
  "nothing on the tread"; every other slot runs exactly as before.
- **Kept clear of**: the beach (|z - s0| under 30, whole by 48), the dock's foot (10 m of z, whole by 20), the lake's
  cabin (its pad and fire ring reach within 11 m of the tread, and `cabinDistance` levels them: 10 m of z, whole by 20),
  and, on a lake two slots after a mushroom field, the mushroom trip's last metres: its `e0` is 114 m before s0, so on
  the way in nothing reaches past 100 m (`ST_TRIP`) and there is no roller set. Nothing of it is on a bridge, ford,
  steep, grand hill, flow, pump, a sign or a berm (a lake has none of those on its shore: pinned). Along the shore the
  surface the wheel rides (`groundHeight` on the centre line) is the profile less the tread's dish to 0.03 m, as it was.

What changed elsewhere: nothing but the tread on the five shores in 31 km and those 16 more obstacles. `where.mjs` for
berms, signs, bends, drops, places, steeps, long steeps, hills, ruts, pumps, flows, skills, brush, boulders, splits, fords, berm jumps, landmarks, bridges,
slow signs, burns, vistas, long views and trips: identical. Trail length identical (43391.3 m). `src/rider/` is untouched.

## The bends (shore bends, 2026-12-12)

The "and then bend a few" part. Code: `land.js` "Shore bends" (`shoreBendPlan`, `bulgeSide`, `glCurvature`), read by
`greatLake` and `glTrail`; `tests/straights.test.mjs`, `tests/greatlake.test.mjs`.

A lake's ride was one wide arc (R 74 to 86 m) between two straight legs (40 to 54 m, 57 to 62 degrees off the z
axis) and two gentle bends back toward the route (R 58 to 68). Each side of the bulge is now its own table (`g.sides`:
0 the way in, 1 the way out), built from the apex outward with its own seeded draws (`hash2i(k, 7717)`: the lake's own
rng is untouched), and has:

- **the main arc as it was** (the beach, the dock at 58 m of trail before the apex and the cabin at 92 after are on it
  or before the first bend);
- **an S on the leg**: from 4 m past the main arc's ramp, the trail swings toward the route (`SB_TURN` 24 to 32
  degrees) and back, each half held at `SB_R` 23 to 27 m and eased in and out over `SB_EASE` 10 m. Toward the route
  first, never away: the leg is already 57 to 62 degrees off the z axis and the test holds it under 70;
- **the bend back tightened**: `SB_R2` 23 to 28 m (was 58 to 68), the same angle, eased over `SB_RAMP2` 12 m;
- **the leg lengthened** (by about 15 to 25 m) until the apex stands exactly where it did (`g.bulge` is the designed
  arc's, so `xc`, the lake, its beach and island are laid out as before). The lateral is linear in the leg's length:
  two tries and the answer.

The joining cubic leans and bends a little, which tightened or eased a bend on the way (lake 9880's way-out S came out
at 34 m and did not count). So each bend is measured on the trail as built (`glCurvature`) and set again, twice,
until it comes out at its seeded radius. Measured on the 13 lakes in 80 km: the tightest point within 150 m of s0 is
21.6 to 24.9 m; the S at 78 to 104 m of z from s0 (both peaks), the bend back at 117 to 155.

**The water follows the bends.** The shore is the trail's line plus a gap inside the lake's body; the S pushed the
trail past the body's rounded corners (at 34840 the water fell away to 12 m on one side, dry 18 m in), so the banks
either side stand `GL_BENDW` 14 m further out. Lakes are 8.4 to 9.0 ha (were 7.5 to 8.1), water within 150 m of s0
along the route (pinned under 165), the tread 7.0 m from the water at the nearest, following the shore within 14 m
for 249 to 321 m (was 223 to 300).

**No berm, no sign.** Every bend is wider than `SIGN_RADIUS` (and `trailBends` within 200 m of s0 stays empty). The
bends back stand where the lake's flat fades (130 to 160 m), so berms came up there (11 to 56 m from the water, their
walls on the lake side); `bermAllowed` now keeps a great lake's bulge clear: none to its end (`reach`, each side) and
5 m on, whole 20 m further. Every berm outside that (the five lakes' approach berms at 197 m and more) is as it was.

**Results** (`node tools/straights.mjs`, z 0 to 31200): 7 straights, 3.86 km, before; 2, 0.71 km, after (the grand
hill, 311 m, and the long bridge, 397 m: both left alone on purpose). Per lake, the longest stretch with no bend under
30 m that reaches into the zone (all 13 lakes in 80 km): 197 to 232 m, round the apex (the beach, between the two Ss),
and 246 m at worst (9880's way out, 156 to 340 m of z from s0: the bend back to where the ordinary wander, outside the
zone, next bends under 30 m).

| lake | before | after (longest) |
| --- | --- | --- |
| 3640 | 664 m | 220 m |
| 9880 | 801 m | 246 m (227 round the apex) |
| 16120 | 574 m | 203 m |
| 22360 | 529 m | 197 m |
| 28600 | 582 m | 207 m |

Riding them: the autopilot at 4, 7 and 10.5 m/s round the first two lakes keeps within 0.8 m of the centre line and
above 0.8 of its speed (as before); a friend swings 1.2 to 1.5 m wide through the S (it keeps to its own side of the
tread; on the ordinary trail friends ride up to 2.4 m off), so their bound there is now `TRAIL_HALF_WIDTH` + 0.8. At
17 mph with the rocks and roots on, every shore: no fall, no wobble.

## Must not break

- The swells and rollers only ever lift the level shore (`tests/straights.test.mjs`: lowest 0.8 m over the water).
- The riding surface never steps along a shore (under 0.1 m in 0.25 m), and matches the profile there (0.03 m).
- Nothing on the beach, at the dock's foot, by the cabin or inside a mushroom trip (`tripplan.js trailTrips` checks it); no berm, no sign.
- The shore bends: never away from the route on a leg (under 70 degrees off z), never under 20 m radius nor sharp
  enough for a sign, no berm in the bulge, the apex where the designed arc puts it; no lake's ride with a stretch
  over 250 m of trail with no bend under 30 m (`tests/straights.test.mjs`).
- The autopilot rides every shore at 17 mph with the obstacles on: no fall, no speed wobble.
- `makeObstacle`'s draws for every other slot are unchanged (the shore pick reads them, never reorders them).

## Pins moved

By the shore bends (2026-12-12):

- `tests/straights.test.mjs`: "the long straights are the great lakes ..." (7, five of them lakes) is now "the long
  straights left are the long bridge and the grand hill" (2); new: every lake's longest near-straight under 250 m,
  four bends and more on its shore.
- `tests/greatlake.test.mjs`: the bend on the way round `>= 40` m is now `>= 20` (the shore bends), the tightest of all
  lakes `> 42` now 21 to 30; a friend's off-line bound `TRAIL_HALF_WIDTH + 0.3` now `+ 0.8` (the player's is unchanged).
- `tests/speedscale.test.mjs`: the autopilot ride from 3600 at 25 mph runs the first lake's shore; re-taken (no fall,
  17 jumps as before, 6 bonks for 5).
- `tests/sections.test.mjs`: an editor curve is laid by the first lake from 3820, not 3800 (the way out's bend back is
  tighter and the banks wider: the water is 26 to 54 m from the trail at 3780 to 3800, inside a curve's band).
- `tests/bigfoot.test.mjs` (the animals' hash: 382 either way; four turkeys, a hawk, a fox and three deer by the lakes
  follow the shore, one bear's cell picks z 3749 for 28700) and `tests/fauna.test.mjs` (bears per km in the first 34 km
  under 0.7, was 0.65, and under a 3.8th of the deer, was a 4th: that bear makes 23 for 22, beside 89 deer).
- `tools/where.mjs`: every kind identical but `obstacle` (the shore's rocks and roots follow the trail; 470 either way)
  and `trip` (a mushroom trip's field ends `FIELD` m of trail on, so 4 to 10 m of z earlier where the lake after it now
  has more trail on its way in; tripplan.js untouched).

By the swells, rollers, rocks and roots (2026-12-10):

- `tests/greatlake.test.mjs`: the shore's tread varied under 0.1 m (level); now under 1.16 (the swell and a roller
  over the level), its lowest still 0.8 m over the water. The ground-step bound, random lines across the zone in
  0.25 m steps, 0.45 to 0.5: one line down the bank beside the raised tread at s0 - 85 drops 0.46 (square across the
  trail that bank already dropped 0.73 before).
- `tests/speedscale.test.mjs`: the autopilot ride from 3600 at 25 mph runs the first lake's shore; re-taken (no fall,
  17 jumps as before, 5 bonks for 4).

## Not verified

The feel: whether 0.5 to 0.8 m swells over 36 to 50 m of trail read as rolling ground at speed on a phone, and how the
rollers ride. In headless software GL the chase camera shows them only a little (the tread ahead dips out of sight
over a crest); see the report for the frames looked at.

The bends' feel: whether 23 to 28 m bends on a lake's legs read as a winding shore path at speed, and how the
water reads round the S from the chase camera on a phone (the screenshots in the report are software GL).

## From CLAUDE.md, Features (moved 2026-12-21, verbatim)

### Straights
(the owner: "there are a few long stretches that are straight and kinda boring"; then "I like 1 and 2.  Add some of those humps we have here and there, a couple of rocks and roots as well.  and then bend a few") Lake shores: swells, rollers, rocks, roots, bends. `land.js` "Straights", "Shore bends"; `straights.test`.
Details: `straights.md` (rules there).
