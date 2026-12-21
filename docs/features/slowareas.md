# Slow areas: boulder gardens, trail splits, fords

The full write-up (CLAUDE.md's "Slow areas" entry keeps the rules that must not break). Paths are from the repository root.

The owner (2026-11-30): "Need more areas to force a slowdown. Some stream crossings with large flat
rocks to go over. Some sections with boulders to work around, etc. trail splits but each side is only
half as wide."

Then (2026-11-30, after playing it): "For the stream crossing the rocks need to be closer together all the
way across like you could actually ride over them. And I can drive full throttle into them and i just slow
down, but i should crash if I don't go like 12mph or less through it is what I meant. They are areas that
require slowdown, not force slowdown. Same for any other areas you added for slow down spots."

Then (2026-11-30): "and add more trail splits and have one side have a skills obsticle like this.   again, i can
go as fast as I can control, don't force me to go slow through those.  And make the split last WAY longer." (with
a photo: a kid on a onewheel on a raised timber skinny capped with brick in a bike skills park, the dirt line
beside it). And: "put a boulder or two in the middle of splits to make it harder. Put more boulders to the sides
of the boulder sections so you can't just go around them. This is coming along nice!"

Then (2026-12-01, of the two tight rows that made): "couple more boulders in the trail in the boulder section.  You
built a wall on either side.  I meant to just have a them scattered on the sides of the trail and go quite a bit out
from the trail so it is not easy to just go around all the boulders."

Then (2026-12-01): "make the rock boulder sections twice as long, they are great" (see "Twice as long" below). And, of the
levers that report listed: "And loosening the garden spacing still feels like it would help" ("Loosened", below).

## Why (docpass, 2026-12-12: the owner's intent, what was tried, the reasons for the numbers)

- **The owner's intent**: "Need more areas to force a slowdown. Some stream crossings with large flat rocks to go over. Some sections with boulders to work around, etc. trail splits but each side is only half as wide.", then corrected: "For the stream crossing the rocks need to be closer together all the way across like you could actually ride over them. And I can drive full throttle into them and i just slow down, but i should crash if I don't go like 12mph or less through it is what I meant. They are areas that require slowdown, not force slowdown. Same for any other areas you added for slow down spots." ("They are areas that require slowdown, not force slowdown").
- **Tried and rejected**: speed limits and drag in splits and gardens ("the split is good, but that should not limit me to 12 mph.  it is not even rutty or anything.  it is just making me fall for no reason."; "again, the boulders are forcing me to slow down.  Just let me go through there.  The boulders will make me crash if I can't control myself"); walls of boulders either side ("couple more boulders in the trail in the boulder section.  You built a wall on either side.  I meant to just have a them scattered on the sides of the trail and go quite a bit out from the trail so it is not easy to just go around all the boulders."): scattered far out instead. Nothing drags now; going too fast is a crash risk only (`SLOW_CRASH`).
- **Numbers from the owner**: `CRASH_ROCK` 2.4 m/s ("i hit a boulder and just bounced off of it.  Was like 9mph"); gardens twice as long ("make the rock boulder sections twice as long, they are great"); spacing loosened 80 to 146 m ("And loosening the garden spacing still feels like it would help").

## Require, not force (`SLOW_CRASH`)

- Nothing in a slow area slows a board by itself any more: `ISLAND_DRAG` is gone (the island is off-tread
  ground like any other, `ROLL_OFF`), a ford's riffle has no wade drag (`_water.ford > 0.5`), and a slab
  never knocks (`_meet` returns for a slab unless the jump is held: a bonk).
- Instead `physics.js` `SLOW_CRASH` 6.3 m/s (14.1 mph): on the ground faster than that is a wipe-out,
  cause `'rock'` (the full-body ragdoll, `health.js` damage by speed, factor 1), in a boulder garden (a to
  b, within `BOULDER_REACH` + 1 m of the centre line) and in a ford (the wheel on a slab, or in its water). `'water'` was not used: its
  damage factor is 0.3.
- Why 6.3 and not 5.4: Redwood's default 13 mph peaks at 6.1 m/s down a ford's 12% bank (its throttle
  overshoots); 12 mph cruising peaks at 5.7; 15 mph (6.7) is down every time. The ford and boulder signs say 12 MPH MAX.
- Measured (`tests/slowareas.test.mjs`, every area of z 0 to 31200, both paths of every split): 12 mph
  cruise and Redwood 10 / 13 pass all runs; 15 and 20 mph, cruising or Redwood, fall in every ford and garden.
- **A boulder garden has no speed limit either** (the owner, 2026-11-30: "again, the boulders are forcing me to slow down.  Just let me go through there.  The boulders will make me crash if I can't control myself"): the boulders are solid (run into faster than `CRASH_TREE` is a fall, 'rock') and that is all; its sign says WEAVE THROUGH. Only a ford keeps `SLOW_CRASH`.
- **A split has no speed limit** (the owner, 2026-11-30: "the split is good, but that should not limit me to 12 mph.  it is not even rutty or anything.  it is just making me fall for no reason."): its two narrow paths ride clean at any speed (tested at 15 and 20 mph, both paths); its sign says PICK A SIDE.
- `sim.respawn()` after a fall in one starts `SLOW_BACK` 12 m of trail before it (from a standstill a
  Redwood 15 or 20 would run past the limit inside the area and fall again and again).
- `slowFalls` false (`buddy.js`): the friends are never thrown by it (they ride `V_FORD` and `V_BOULDER`,
  both under it; only a ford has it, and a split's `V_SPLIT` is 20 mph since 2026-12-01, `friends.md`). Tests riding fast for something else skip slow areas (physics' stretches) or
  set `slowFalls` false (ruts' run-up); `jump.test.mjs`'s Redwood riders pick 10 mph for them.
- Brush runs and ruts are left as they were: the brush's drag is the bushes the wheel ploughs into off
  the line (with its own fall, `BRUSH_CRASH`), and ruts already throw a rider who crosses them fast.

Code: `src/world/slowplan.js` (where, shape, lanes, slabs, boulder collision; no three.js),
`src/world/land.js` (`ordinary` / `bermAllowed` holds, the split's tread in `groundHeight` `out.t`,
the ford's riffle in `waterAt` and its bank in `groundHeight`, the signs `trailSlowSigns`),
`src/rider/physics.js` (boulders, slabs, island drag, `slowSpeed`, `laneOffset`, `trailAim`'s lane
look-ahead, `reset` on the lane), `src/rider/buddy.js`, `src/world/passersby.js`, `src/world/fauna.js`,
`src/world/skillplan.js`, `src/world/groundcover.js` (draws boulders and slabs), `src/world/forest.js`,
`src/world/terrain.js` (paints `out.t`), `src/world/water.js` (a ford reads shallow), `src/world/signs.js`
(third atlas row); `tests/slowareas.test.mjs`. `node tools/where.mjs boulders | split | ford | slowsign`.

## Counts (z 0 to 31200, 43.4 km of trail; measured 2026-12-01, `node tools/where.mjs split | boulders | beam`)

- Boulder gardens: 6 (since "loosened", 2026-12-01), `a` at s 8465, 11728, 15762, 17833, 20930, 25285; 84, 92, 81, 125,
  86 and 105 m long (573 m in all), 140 to 209 boulders each ("Loosened" below). After "twice as long", before that: `a` at
  s 8471, 11728, 15773, 17845, 20960, 25321; 84, 92, 67,
  73, 67 and 63 m long (444 m in all), 113 to 156 boulders each (1.68 to 1.81 a metre: "Twice as long" below).
  Before it: 7, `a` at s 6892, 8966, 11750, 15773, 17845, 20960, 25321; 41 to 73 m long, 77 to 127
  boulders each (53 to 90 of them the scattered flanks, 24 to 37 the corridor's with 2 to 4 'mid'); 134 to 238 with the walls of the first
  flanks (116 to 203 of them). (8 before the long splits: the splits are picked first now.)
  Since the grand hills (2026-12-01), 6: the first hill took the one at 6892 (kept in the spacing, unplaced,
  so the later ones stay where they were: `docs/features/grand-hills.md`; still 40.6 m at 6868..6930 in the
  world without the hills: its room is bounded on both sides, so `HILL_LIST` needed no change).
- Trail splits: 11, `a` at s 5054, 8148, 11261, 12544, 14492, 17476, 18785, 20619, 23901, 26944, 29986;
  154 to 233 m whole (179 to 258 m of trail fork to rejoin, with the 12 m tapers), 1.5 to 4.2 km of trail
  apart (mean 3.3), islands 2.4 to 3.9 m wide. Before 2026-12-01: 8, 42 to 81 m whole.
- Balance beams: 27 on 10 of the 11 splits (none fits the split at 17476: its path wanders too much for a
  straight beam), 10 long (11 m) and 17 short (7.5 m), 1 to 4 per split.
- Fords: 7 (every stream; rivers keep their bridges), s0 1558, 7781, 10926, 14065, 20259, 23387, 26496;
  riffles 10 to 15 m along the trail, 15 to 25 slabs (11 to 22 in the line).
- Together 25. Room is the limit: places, steeps, ruts, brush runs, pump tracks and power lines leave about
  8.7 km of the 28.8 between `SLOW_START` and z 31200 free, about 4.8 km of it in runs of 100 m and more, and a
  long split needs about 210 m of parameter in one run (lead, tapers, 150 m, tail). 16 to 20 splits were asked
  for "if the rules allow": they do not without letting splits into a great lake's shore (`lakeplan.js`
  `CLEAR` 2.6 m: a path's outer edge is at 2.8), a mountain, a Sidewinder or a steep drop's approach.

## Where (the picker, `slowplan.js`)

Copies brushplan.js: groups of `SLOW_GROUP` 4 place slots, up to `SPLITS_PER_GROUP` 2 splits first, then
one garden; `areaSpacing`: `SLOW_SPACING` 250 m of parameter between two gardens' footprints, `SPLIT_SPACING`
80 where a split is one of them (each area also keeps it from the two groups before); never before
`SLOW_START` 2400. Footprint = `SLOW_LEAD` 30 m (the sign stands `SLOW_SIGN_LEAD` 24 m before the area)
+ area + `SLOW_TAIL` 12 m; every metre of it and `STRAIGHT` 6 m either side bends no tighter than 24 m
(no berm of a real corner lost; a split `SPLIT_BEND` 18 m: long ones need it, and 6 berms of 155 went,
149 now), the lie of the land under 12% over 4 m (a split `SPLIT_GRADE` 20%: it has no speed rule), water at least 5 m from the
centre line, no cabin within 30 m, and no signed bend (1/17) within 70 m after it. Kept clear of: a
mountain's zone and pump track, a great lake (280), a Sidewinder (half + 40), a meadow's middle (0.6
half), a river's level tread and bridge (flat + 30), a stream's ford and sign (flat[0] + flat[1] + 12),
a power line's crossing (40), a steep drop (112 m before the lip: friends lead up to it and stop, to 60
after), long steeps (20), rut sections (20), brush runs (20). Reads place records, steep / long steep /
rut / brush records, `landLie`, the curve, `waterAt` and `cabinDistance` only; `groupAt` throws if asked
during a build. Lakes and cabins are allowed (a garden or split along a lake shore).

`ordinary()` takes 1 - `slowHold` (footprint, easing over `SLOW_EASE` 30 m): no rocks, roots, ledges,
kickers or rollers. `bermAllowed` takes `slowCore` (footprint easing over 6 m). `skillplan.js` keeps 12 m
from footprints and from fords (half + 40 / + 30); posts 30 m (`postSpotOk`); animals `blocked` via
`inSlow`; trees `inSlow` (no tree) and `rockDistance` (2 m; bushes 1.2); ground cover 0.25 m off a boulder.

## Boulder gardens

- Corridor first: centre line `corridorAt` = `amp` sin(pi t / `leg` + ph), ramped over the first and
  last leg; `BOULDER_LEG` 10 to 12.5 m, `BOULDER_AMP` 0.8 to 0.95 m (1.6 to 1.9 m swing to swing). At
  7 m/s the worst asks 4.6 m/s^2 of the tread's 6; at 9 m/s 7.6 (a line too fast to hold).
- Boulders `BOULDER_R` 0.35 to 0.7 m (0.7 to 1.4 m across), none nearer the corridor's line than
  `BOULDER_HALF` 0.55 m (a clear line 1.1 m wide by construction; the test samples every 25 cm: >= 1.0),
  0.9 m apart (`BOULDER_GAP`), none past 2.7 m from the centre line. A gate boulder at each swing stands
  0.25 to 0.4 m across the centre line (a slalom: riding the centre line at 7 m/s is a wipe-out at every
  garden), one across the corridor from it, and a scatter (len / 3.5) out to 2.7 m, laid last (up to 30 tries a boulder). 24 to 37 per garden with the 'mid' ones (20 to 35 before them).
- Solid: `boulderCollide` (circles), run by every BoardSim after its collider list (`BOULDERS` in a list
  is skipped by the board: `board: false`); faster into one than `CRASH_TREE` 3.2 m/s is cause 'rock',
  slower bounces / stops. In the game the same circles are ground cover `solids` (ragdoll, near misses).
  (2026-12-08, the owner: "I also hit a rock and just bounced off.  Not all rocks, there is some condition that causes it":
  the board met that ground-cover copy first, at `CRASH_TREE`, so `CRASH_ROCK` 2.4 never applied in the game; now
  `BOULDERS` comes first. And a boulder clipped from `CLIP_V` 9 mph is a fall, not a bounce back: `body-collision.md`.)
- **A couple more in the corridor** (2026-12-01, "couple more boulders in the trail"): `BOULDER_MID` 2 to 4 more
  ('mid'), each just beside the corridor's line between two gates, the line still `BOULDER_HALF` clear (the
  corridor test: >= 1.0 m everywhere; the autopilot at 12 and 20 mph and the friends at `V_BOULDER` pass).
- **Flanks, scattered** (the owner: "Put more boulders to the sides of the boulder sections so you can't just go
  around them", then of the two tight rows that made: "You built a wall on either side.  I meant to just have a
  them scattered on the sides of the trail and go quite a bit out from the trail"): boulders either side from
  `FLANK_IN` 3 m to `FLANK_REACH` 15.5 m out, every one `FLANK_GAP` 1.5 m (surface to surface, in the world) from
  any other flank boulder and `BOULDER_GAP` 0.9 from the corridor's: each can be steered round, none touch, no
  row, no wall. Together they leave no clear run round the garden: any line along it from 3 to 11 m out
  (`FLANK_COVER`), a board's radius wide, meets a boulder within about 12 m (`FLANK_RUN`; the test allows 13; measured worst 8.5 to 12.7 m, the longest on
  the outside of a bend).
  How (`buildBoulders`, after the gates and the 'mid' ones; the corridor's scatter is laid last):
  1. Columns every 9.2 m measured along the line 7 m out (a bend stretches the world on its outside by up to 1.46
     at 11 m; along the middle line the lines at 3 and 11 m see 0.76 to 1.24 of it). Each column is cut across into
     bands a boulder wide from about 2.8 m out, one boulder in each: the first band's half width wanders 0.5 to
     1.1 m from column to column (it moves the rest across), the others' 0.94 to 1.12 (boulders r 1.02 to 1.25, 2 to
     2.5 m across). Each band stands half a pitch along from the one inside it; the one two out is a boulder's width
     plus FLANK_GAP away across (2 h over 1.87), so it may stand level with it. Jittered 0.8 m along. Where one cannot
     stand it tries up to 2 m either way. (With a fixed cut every column's boulders stood at five offsets, 3.8, 5.8,
     7.7, 9.6, 11.6 m: lines along the trail. Now they spread over 3 to 11 m, still somewhat bunched.)
  2. A loose scatter beyond 11 m (len / 12 a side, r 0.45 to 1.25), the thinning out to 15.5 (11 to 22 a garden).
  3. A sweep: whichever line (3 to 11 m, every 0.2 m) would next run 10.8 m clear (a band boulder that could not
     stand) gets one as late as it can stand, then a smaller one (r 0.45), then up to 2.5 m late. Filling the
     longest gaps first, or the whole by the sweep, jammed (no room between two boulders): holes of 15 to 47 m.
  A flank boulder stands on the garden's own ground: dry (0.5 m + r from water), nearer its own stretch of trail
  than any other, 8 m + r clear of a cabin; landmarks' and signs' solids are tested clear. Each side reaches 14.3
  to 15.4 m. Every flank boulder is solid (`boulderCollide` at its middle, tested). Riding at one 5 to 8 m out at 7 m/s, either side of every
  garden, ends at the first one met: a fall (rock), or met glancing (under `CRASH_TREE` across it) a bounce that
  stops the board, as in the corridor (tested). Steered, a rider can still weave out there: no gap is under 1.5 m. Trees keep 2 m off any boulder (`rockDistance`; none within 7 m of the centre line, `inSlow`), so
  out there they stand among the trees; animals are not put within 2 m of one (`inSlow`, `blocked`).
  Drawn lower than the corridor's: 1 to 1.4 radii tall (0.75 of theirs; up to 1.7 m). Not checked: no line point 3
  to 11 m out in the six gardens meets water, a cabin or another stretch of trail, so those rules never ran.
  Cost (High, `tools/shotset.cjs` `?frames=3`, the garden at s 15773, the same five views with the walls and
  with this): draw calls 217 / 265 / 268 / 230 / 262 before, 208 / 262 / 263 / 223 / 253 after; triangles
  3.19 / 3.00 / 3.04 / 2.81 / 2.70 M before, 2.86 / 2.67 / 2.72 / 2.50 / 2.43 M after (10 to 11% fewer;
  partly fewer rocks, partly trees: they keep 2 m off every boulder, so the flank band is more open). Building a garden's group is now quicker than with the
  walls (all groups of z 0 to 31200: 1.2 s against 1.7, Node); the lines are 0.2 m apart, a point every 0.5 m.
- Drawn: a scanned rock (`rock_moss_set`) sized to the boulder, 1.3 to 1.8 radii tall, sunk a quarter radius
  (a flank one 0.75 of that). The flanks are the same instanced rock meshes (no new draw calls); 601 boulders in
  6 gardens (the walls: 1121; before any flanks about 175); 770 since "twice as long". The rock instance cap stays
  1000 (175 a mesh, six meshes: the longest garden anywhere, 233 boulders, is about 40 a mesh).

## Twice as long (2026-12-01)

The owner: "make the rock boulder sections twice as long, they are great".

- `BOULDER_LEN` [80, 146] is what a garden asks for (twice the 40 to 73 m measured; was [40, 90]); it takes
  as much as the room in its group gives, down to `BOULDER_MIN` 40 m (else none there, as before). Nothing else
  of the picker changed: same groups, spacing, bends, grades, exclusions.
- Measured (z 0 to 31200): 84 m at s 8471 (was 43 at 8966: moved to a longer window in its group, group 4), 92 at
  11728 (51), 67 at 15773 (67), 73 at 17845 (73), 67 at 20960 (44), 63 at 25321 (63): 444 m against 340, all six
  kept. Beyond z 31200 (to 65000): 121, 56, 93, 44, 100, 134, 42, 88 m (were 71, 42, 80, 44, 63, 81, 42, 62).
- Why four stay short (each garden takes the longest window in its group already; with no lower limit at all the
  most room is 94, 99, 67, 73, 67, 63 m): 15773 lies between a corner tighter than 18 m (s 15736-15744, its berm)
  after the river's level tread and the great lake's zone (15840); 17845 between the split at 17448 (`SPLIT_SPACING`
  80 m after it) and the steep drop's approach (112 m before its lip, 17920), with a 18 to 24 m bend in between;
  20960 between the split at 20592 (80 m after it) and a steep drop's approach (21040); 25321 between a rut
  section (25246) with a tight corner (s 25274-25282) and a meadow (25399). The corners: radius 15.8 m at s 15737,
  15.9 at 25279, 17.7 at 17802 (all tighter than a split's 18 m too: each has a berm).
  Levers, not pulled (each moves or loses something else): a garden-to-split spacing of 40 m would let 20960
  reach about 105 m; a garden through corners as tight as 1/16 loses those berms; the keep-clear margins of
  `excluded()` round a great lake (280 m from its middle) and a meadow (0.6 of its half) were not tried. Nothing
  protected moved (steep drops, long steeps, ruts, brush, splits, grand hills, long bridges stay exactly where
  they were: tested by listing every one of them in z 0 to 65000 before and after, with and without the hills:
  unchanged).
- What moved: the gardens themselves (g4 to 8444..8548); skills features re-picked round them, 21 to 23 in z 0 to
  31200, 47 to 49 in z 0 to 65000 (two new ones at 8565 and 9007 where the old garden was; the kinds after them
  re-rolled down the list, e.g. the skinny at 14213 is a log now); the flank retry re-laid two gardens whose length
  did not change (17845: 127 to 122 boulders, 25321: 109 to 113);
  one berm beyond z 31200 lost (s 34388, next to the garden at 34426). Berm jumps, landmarks, pumps, fords,
  splits: unchanged. The garden the first grand hill displaces (group 3) is the same 40.6 m in the world without
  the hills, so `HILL_LIST` is unchanged.
- The corridor is the same: `leg` 10 to 12.5 m, so a garden has twice as many bends; still `BOULDER_HALF` clear
  (tested), ridden by the autopilot at 12 and 20 mph and the friends at `V_BOULDER`.
- The flanks are the same density (1.68 to 1.81 boulders a metre of garden, 1.73 to 1.88 before; tested 1.5 to 2.1) and reach as far (tested).
  A longer garden met more lines the sweep had to give up on (s 11728: 14.5 m clear 3.7 m out, over the test's 13),
  so the bands, scatter and sweep are now laid up to `FLANK_TRIES` 4 times while the builder's own measure (a
  board's 0.1 m round each boulder, on its 0.5 m grid) finds a line over `FLANK_RUN` + 0.5 clear, and the best try
  is kept (worst measured 12.4 m in z 0 to 31200). Beyond the test's range two gardens keep a long run whatever
  the try (s 33259 and 42535, 34 and 18 m: their lines meet the garden's own-ground rule; HEAD had four such,
  33291, 37804, 42535, 60971).
- Build cost (Node, a group with its garden, after the other pickers): 110 to 375 ms in z 0 to 31200 (was 120 to
  220), 600 ms for the 134 m garden at 49494; groups are built lazily, so on a phone that may be a hitch of a second
  or so (not measurable here).
- Draw cost (High, `tools/shotset.cjs` `?frames=3`, the garden at s 11728, chase camera at s 11718 / 11755 / 11785,
  the old 51 m one against the new 92 m one): draw calls 255 / 259 / 265 before, 256 / 250 / 265 after; triangles
  2.22 / 2.41 / 2.79 M before, 2.41 / 2.47 / 2.77 M after.



## Loosened (2026-12-01)

The owner, of the levers listed under "Twice as long": "And loosening the garden spacing still feels like it would help".

- `GARDEN_SPLIT_SPACING` 40 m: a garden laid out after a split keeps 40 m of parameter from it (was `SPLIT_SPACING` 80);
  a split still keeps 80 from a garden of an earlier group, so no split moves (`areaSpacing` is unchanged for splits).
- `GARDEN_STEEP` 80: a garden's footprint keeps 80 m of parameter (+ `STRAIGHT`) before a steep drop's lip, so it ends
  at least 60 m before the STEEP DROP sign (`STEEP_SIGN_LEAD` 26 m before the lip); was the whole 112 m approach. The
  friends' ponder looks 70 m before the lip (`PONDER_SEARCH`), so it starts past the garden's end; a split keeps 112.
- `GARDEN_BEND` 1/12: a garden may run through a bend as tight as 12 m radius (was 1/24), losing its berm, but only
  within `GARDEN_BEND_NEAR` 45 m of where it would stand under the old bend rule at the old shortest (40 m: the
  garden's old site, found first), and where an end of its footprint goes past the old site's, no bend a berm stands
  in (1/45) within `GARDEN_JUMP_CLEAR` 65 m beyond it (past the old site's own ease). A berm jump needs its whole
  stretch clear of any garden's ease (`treadFree`: `slowHold` 0, 30 m past a footprint), and slowplan cannot ask
  for the jumps (they are built from berms, which read the gardens), so this is how it keeps them: tested by listing
  every berm jump of z 0 to 65000. Without the "near the old site" rule four jumps beyond z 31200 went (42392,
  47071, 59468, 61670); with 60 m instead of 65 one (47071); with 70, the garden at 15762 could not be laid.
- `BOULDER_MIN` is 80 now (= `BOULDER_LEN[0]`): a group whose room is shorter has no garden (the owner asked for the
  long ones; with the levers, groups with no garden before would have got 43 to 64 m ones).
- Not used: the great lake's and the meadow's keep-clear margins. Shrunk (to 250 m and 0.4 of a meadow's half), they
  let the garden at 37804 run on to within 27 m of the berm jump at 37933 (lost); guarded like the bends, they freed
  nothing, so they stay as they were.
- Measured (z 0 to 31200): 84 m at s 8465, 92 at 11728, 81 at 15762 (through the 15.8 m corner at 15737), 125 at 17833
  (through the 17.7 m one at 17802; 60 m before the steep drop's sign at 18006), 86 at 20930 (40 m after the split
  at 20592), 105 at 25285 (through the 15.9 m corner at 25279): 573 m in all (444 before, 340 at first). None at 120+
  but one: room. Boulders 143, 156, 140, 209, 147, 183 (978).
  Beyond (z 31200 to 65000): 121, 93, 134, 100, 88 m (33259, 37804, 49494, 52168, 60967); the 56, 44 and 42 m ones
  (34426, 42535, 52184) are gone or grew (52184 to 100 at 52168), and 46900 (100 m) is gone: its group has no room
  for 80 m under the jump rule.
- The world audit (z 0 to 65000, with and without the grand hills): steep drops, long steeps, rut sections, brush runs,
  fords, splits, landmarks, pump tracks unchanged; berm jumps: none lost, one new (46932, where the garden at 46900
  stood; and 6945 in the world without the hills, on the first hill's hillside). Berms in z 0 to 31200: 147 to 146 (the
  one at 25268 gone, the one at 17791 lowered from 1 to 0.4 m: the garden at 17833 takes its bend); in z 0 to 65000
  295 either way (52130 gone, 34388 and 46935 back). Skills features in z 0 to 31200: 23 to 22 (the seesaw at 17933
  is gone, next to the garden at 17833; kinds re-rolled after 8564: `node tools/where.mjs skill`).
- `HILL_LIST` (land.js, the first hill): the `slow` snapshot is gone (in the world without the hills group 3's room is
  41 m, so no garden stands there now) and its `skill` is a seesaw at 6863 (the drop at 6851 stood beside that
  garden): tests/grandhill.test.mjs checks both against the world without the hills.
- Ridden (tests): the corridor through the bends at 12 mph and Redwood 10 / 13, both ways of riding it fast
  (no limit), the friends at `V_BOULDER`; the flank runs are 12.5 m at the worst (13 allowed).
- Draw cost (High, `?frames=3`, chase camera at s 17826 / 17880 / 17925, the 73 m garden against the 125 m one): draw
  calls 274 / 268 / 295 before, 271 / 261 / 277 after; triangles 3.08 / 2.42 / 2.12 M before, 3.02 / 2.50 / 2.21 M after.
  The rock cap (1000, 175 a mesh) holds the 209 boulders of the longest in range (about 35 a mesh).
- Build (Node, a group with its garden): 316 to 539 ms in z 0 to 31200 (the site is searched twice), 990 ms for the
  134 m garden at 49494. A hitch on a phone is likely when a group is first asked for; not measurable here.

## Trail splits

- Shape at t m of trail from `a`: fork w = smoothstep over `SPLIT_TAPER` 12 m in and out; each path's
  middle at c = w (island + 0.4), its half width 0.8 - 0.4 w (`SPLIT_HALF` 0.4 when whole), island half
  width `SPLIT_ISLAND` 1.0 to 2.0 m. Symmetric about the centre line.
- `groundHeight`: `out.t` = 0.8 + |ad - c| - rw (the tread distance as the ordinary trail's |d| reads;
  `out.d` stays the true offset). The bench is widened by w * island; the island rises 7 cm in its middle
  (`ISLAND_RISE`, a smooth mound) and keeps the shoulder's lumps. Terrain paints `out.t` (two ribbons),
  `dirtDistance` returns it (grass and ferns on the island), physics' `onTrail` reads it.
- Physics: off the tread on the island (`ROLL_OFF`, grip), nothing more (`ISLAND_DRAG` is gone); no speed
  rule (2026-11-30).
- 2 to 4 low solid rocks in the island's middle, none within `PATH_SWERVE_HALF` + 2 of a path boulder.
- **Long** (2026-12-01): `SPLIT_LEN` 150 to 280 m (as long as the room allows: 154 to 233 m measured).
- **A boulder on each path** ("put a boulder or two in the middle of splits"), two on a long (200 m+) split's
  plain path: radius `PATH_ROCK_R` 0.35 to 0.5, on the path's outer half (its inner face 0.05 m past the
  path's middle), `PATH_ROCK_CLEAR` 0.35 m of the path's tread left clear inside it, the island's grass
  beyond. `trailLane` swerves that path's lane `PATH_SWERVE` 0.55 m in toward the island over
  `PATH_SWERVE_HALF` 7 m either side (a raised cosine; `splitSwerve`): the lane passes 0.5 m from the rock's
  face. Solid (`boulderCollide`, role 'path'); down the path's middle without the swerve at 7 m/s is a fall
  ('rock'), tested on every split. `laneBend` takes the swerve's curvature.
- **Onto a beam from the side is a bail** (the owner, 2026-12-05: "Hitting the skill obstacles from the side should result in a bail."): the beams are skills records, so `physics.js` `SIDE_CRASH` applies to them as to every skills feature: the player's wheel crossing a long edge where the beam stands over `SIDE_H` 0.1 m, faster than 2.4 m/s across it, falls (cause `skillside`). Riding along it, or the path beside it, is as before. `docs/features/skills.md` "From the side is a bail"; `tests/skillside.test.mjs`.
- **Balance beams on one side** (the owner's photo; `skillplan.js` `splitBeams`, drawn by `skills.js`): every
  split's `SKILLS_PICK` path (-1: the -x path, the rider's RIGHT; the sign says BEAMS ON THE RIGHT) carries
  beams one after another, `BEAM_GAP` 24 to 40 m apart, from the end of the fork to the start of the join,
  clear of that path's boulder and its swerve. Kind 'beam' (11 m) where the path is straight enough, else
  'beamShort' (7.5 m): 0.5 m wide (`plank` 0.25), 0.3 m (0.25) up, ramps 3.5 m (3) with their tops eased over
  2.5 m (2): at 12 m/s (27 mph) a ramp's top asks 7.6 (9.4) of the 9.8 m/s^2 that would lift a board off.
  Each is a skills feature record (`x0`, `z0`, `ux`, `uz`, `y0`, `grade`, `P`...) fitted to the lane: the
  chord between the lane's points at its ends, moved half the sag; the lane keeps within `wander` 0.18 m of
  it from 4 m before to 4 m after (measured 0.02 to 0.05 under it). The ground: within 0.12 above / 0.25 below
  its baseline, the ends within 0.08 and the line starting under the ground (never a step: tested every 3 cm
  along the line and along the lane). `skillSurface` asks `beamNear` after the slot's feature, so the deck,
  the wide slope, the walls (`skillWall`) and the plank thump are the features' own. Not in `trailSkills`:
  no sign of their own, no slot, the friends' `SKIRT` does not see them. `skillTimber` / `skillDistance`
  include them (timber only).
- The other path is always plain: no timber on it (tested every 25 cm), everybody's default (`trailLane`'s
  pick +1, `reset`, the autopilots, the friends' `splitPick`).
- How they ride (tests): the autopilot down the plain path at 12 and 20 mph, and down either path at 3, 5,
  12, 15 and 20 mph, never falls; on the beams' path it rides every beam (the lane is the beam's line).
  A rider holding a beam's line at 8 and 12 m/s stays on it the whole way; one 0.4 m off it rides beside it
  on the ground (brushing a ramp's foot at 12 m/s); one who steers off it partway at 8 m/s comes down beside
  it, upright: a 0.3 m drop is no fall in the engine, and no rule was added for the beam (no speed rule, no
  drag, no fall for leaving it).

## Fords

- Every stream (`fordOf(p)`, kept on the record): water `FORD_LOW` 0.25 m under the tread's level;
  where the trail crosses, the channel spreads along it into a riffle `FORD_HALF` 5 to 8 m either way
  (on `offTrail`, whole within 4 m of the trail, gone by 14); the tread eases down into it at
  `FORD_BANK` 0.12 from its own height (no step) to a gravel bed `FORD_DEEP` 0.08 m under the water; the
  stream's own channel (0.45 deep) is back by `FORD_WIDE` 3 to 6 m off the trail.
- Slabs (since the owner's "closer together all the way across like you could actually ride over them"):
  an unbroken line from bank to bank, `SLAB_LEN` 0.9 to 1.4 m long, `SLAB_WIDE` 1.2 to 1.7 m across, each
  overlapping the last by `SLAB_OVERLAP` 0.45 to 0.55 m (two rims make 0.6, so the top dips 2 to 3 cm
  between two, never to the gravel), middles within `SLAB_STAGGER` 0.1 m of the centre line, turned up to
  0.12 rad. The line runs between the points `SLAB_IN` 0.6 m inside the riffle's ends, found along the
  trail with waterAt's own formula (the stream's line wanders, so the riffle is not centred on s0): there
  the bank is still above the slabs' tops, so the first slab's flat meets the bank coming down to it,
  flush. 11 to 22 in a line, plus 2 to 4 beside it (1.9 to 2.5 m out). Flat tops `SLAB_PROUD` 0.08 m over
  the water, rims rounding off over `SLAB_EDGE` 0.3 m (`slabAt`, on top of the surface).
  Measured on all 7 fords on the centre line and 20 cm either side: dry all the way, the tops dip at most
  3.1 cm, the steepest change 2 cm in 3 cm (the old line left the wheel on the gravel between slabs).
- Physics: no knock from a slab (`_meet`), no wade drag in a riffle; too fast is a fall (`SLOW_CRASH`).
  A wheel off the line in the riffle's gravel is wet (`rough`). Coasting across at 13 mph only plain
  tread's rolling resistance and air slow it on the slabs (under 0.75 m/s^2, tested).
- `bridgeOf` builds no stream bridge any more (17 bridges in 31 km became 10: rivers only).
- Water: `water.js` shows a riffle as at most 0.4 m in from a shore (`FORD_SHORE`): clear, pale tread under it.

## Everybody else

- Followers: `slowSpeed` in `trailSpeed`: `V_FORD` 2.6, `V_BOULDER` 3.6, `V_SPLIT` 8.9 m/s (20 mph; it was 5.0, which left the friends 150 to 220 m behind a player holding 18 mph down a split: `friends.md`, 2026-12-01), braking from
  40 m out. Lane: `trailLane(s, pick)` (corridor; a split's path, pick +1 = the +x path = the rider's
  LEFT, tested by riding, the plain one; with its swerve round its boulder); `laneOffset` corrects for the lane's curvature like `aimOffset`; `trailAim`
  looks no further than `AIM_LANE` 0.2 / `laneBend`. Main's and the tests' autopilots, `reset` / respawn
  and `Buddy.place` all land on the lane.
- Friends: the lane (eased over 10 m), a split's plain path, both of them single file (`splitPick`; until
  the beams, one path each), single file in a garden (a friend just ahead of a quicker player keeps ahead), no
  pulling over in or near an area or a ford, no planned fall within 30 m, no water stall in a ford.
  Tested at 10 and 15 mph at every area and ford: nobody falls, nobody left behind.
- Trail traffic keeps out (simplification): no encounter with an area or ford within 240 m (oncoming) /
  500 m ahead, no path through one, no post within 30 m. So nobody is met in a split or a ford.
- Tests whose "off the centre line" now meant a boulder or an island measure `offLine` (helpers.mjs:
  the nearer lane).

## Changes elsewhere it caused (measured, each with its reason in the test)

skills 27 to 26 (bound 25, one per 1.75 km); jump: obstacles in the first 3 km > 50 (was 60), ledges >= 5
(6), long-ride knocks > 280 (370); the first lake's areas moved tests' stretches, hence `SLOW_START` 2400;
skills' random-board test measures lift only within 3.2 m of the feature (a board sent on across the trail
at 23 mph rose 5.2 m/s off the hillside at s 27159, identical before this change).

## Not verified here

Feel (whether 12 mph reads as the right limit with a thumb, whether a fall with no boulder touched feels
fair on a split), frame rate (software GL only), the look on a
phone; sunset Low makes the split's paths faint from the chase camera. Whether a 0.5 m beam can be held
with a thumb at speed; the beams' cost in triangles and frame time (software GL only); the flanks' frame time (their triangles and draw calls are measured above), and whether 2 m boulders 3 to 15 m out read as a boulder field on a phone. Not built: traffic through
splits and fords, a sound of water.

## CLAUDE.md's lines before 2026-12-01 (kept verbatim)

(the owner: "Need more areas to force a slowdown. Some stream crossings with large flat rocks to go over. Some sections with boulders to work around, etc. trail splits but each side is only half as wide.") Boulder gardens (a weaving corridor 1.1 m wide between solid boulders), splits (two 0.8 m paths round an island), fords (every stream: stepping slabs; rivers keep bridges). `world/slowplan.js`, `land.js` (`out.t`, the riffle), `physics.js` (`BOULDERS`, `slabAt`, `SLOW_CRASH`, `slowSpeed`, `laneOffset`), `groundcover.js`, `signs.js`; `tests/slowareas.test.mjs`.
Must not break: nothing in them drags; over `SLOW_CRASH` (14 mph; sign says 12) in a ford only (a split or garden is no limit; boulders are solid) is a fall ('rock'), never for friends (`slowFalls`); a ford's slabs overlap bank to bank (wheel dry); pickers read records only (like brush); `out.d` stays the true offset, `out.t` is tread distance; anything that puts a body on the trail goes through `trailLane` (centre line is a boulder or an island there); followers' left path is `pick` +1 (tested by riding).

## CLAUDE.md's entry before 2026-11-30 (kept verbatim; `ISLAND_DRAG` is gone: "Require, not force" above)

(the owner: "Need more areas to force a slowdown. Some stream crossings with large flat rocks to go over. Some sections with boulders to work around, etc. trail splits but each side is only half as wide.") Boulder gardens (a weaving corridor 1.1 m wide between solid boulders), splits (two 0.8 m paths round an island), fords (every stream: a shallow riffle with stepping slabs; rivers keep bridges). `world/slowplan.js`, `land.js` (`out.t`, the riffle), `physics.js` (`BOULDERS`, `slabAt`, `ISLAND_DRAG`, `slowSpeed`, `laneOffset`), `groundcover.js`, `signs.js`; `tests/slowareas.test.mjs`.
Must not break: pickers read records only (like brush); `out.d` stays the true offset, `out.t` is tread distance; anything that puts a body on the trail goes through `trailLane` (centre line is a boulder or an island there); followers' left path is `pick` +1 (tested by riding).

## CLAUDE.md's lines before the scattered flanks (2026-12-01, kept verbatim)

(the owner: "Need more areas to force a slowdown. Some stream crossings with large flat rocks to go over. Some sections with boulders to work around, etc. trail splits but each side is only half as wide.") Gardens (a corridor 1.1 m wide between boulders, walled both sides), splits (two 0.8 m paths round an island, 150 m+, balance beams on the right path, a boulder on each), fords (stepping slabs). `world/slowplan.js`, `skillplan.js` `splitBeams`, `land.js`, `physics.js`, `groundcover.js`, `signs.js`; `tests/slowareas.test.mjs`.
Must not break: nothing drags; over `SLOW_CRASH` (14 mph) in a ford only is a fall ('rock'), never for friends; boulders are solid; slabs overlap bank to bank; pickers read records only; `out.d` true offset, `out.t` tread distance; bodies on the trail go through `trailLane`; pick +1 (the left, tested by riding) is everyone's default and plain, beams on `SKILLS_PICK`; no friend on a beam.

## CLAUDE.md's lines before "twice as long" (2026-12-01, kept verbatim)

(the owner: "Need more areas to force a slowdown. Some stream crossings with large flat rocks to go over. Some sections with boulders to work around, etc. trail splits but each side is only half as wide.") Gardens (a corridor 1.1 m wide between boulders, more scattered 3 to 15 m out both sides), splits (two 0.8 m paths round an island, 150 m+, balance beams on the right path, a boulder on each), fords (stepping slabs). `world/slowplan.js`, `skillplan.js` `splitBeams`, `land.js`, `physics.js`, `groundcover.js`, `signs.js`; `tests/slowareas.test.mjs`.
Then: "make the rock boulder sections twice as long, they are great".

## Summary moved from CLAUDE.md (2026-12-01, verbatim)

Gardens (a 1.1 m corridor, boulders 3 to 15 m out), splits (two 0.8 m paths round an island, 150 m+, beams on the right path, a boulder on each), fords (stepping slabs).

## CLAUDE.md's rule line before 2026-12-02 (kept verbatim; tightened there to make room)

Must not break: nothing drags; over `SLOW_CRASH` (14 mph) in a ford only is a fall ('rock'), never for friends; boulders are solid, flank ones 1.5 m apart (no wall); slabs overlap bank to bank; pickers read records only; `out.d` true offset, `out.t` tread distance; bodies on the trail go through `trailLane`; pick +1 (the left, tested by riding) is everyone's default and plain, beams on `SKILLS_PICK`; no friend on a beam.

## Moved from CLAUDE.md (2026-12-03, verbatim)

"; bodies go through `trailLane`; pick +1 (the left, tested by riding) is the plain default, beams on `SKILLS_PICK`, no friend on one."


## Rules that must not break (moved from CLAUDE.md)

Must not break: nothing drags; only a ford over `SLOW_CRASH` (14 mph) is a fall ('rock'), never a friend's; boulders solid, flanks 1.5 m apart; slabs bank to bank; pickers read records only; `out.d` true offset, `out.t` tread distance; pick +1 (the left, tested by riding) is the plain default, no friend on a beam.

## CLAUDE.md's opening line before 2026-12-05 (kept verbatim; its module list moved here to make room)

(the owner: "Need more areas to force a slowdown. Some stream crossings with large flat rocks to go over. Some sections with boulders to work around, etc. trail splits but each side is only half as wide.") `world/slowplan.js`, `skillplan.js` `splitBeams`, `land.js`, `physics.js`, `groundcover.js`, `signs.js`; `tests/slowareas.test.mjs`.

Modules: `world/slowplan.js`, `skillplan.js` `splitBeams`, `land.js`, `physics.js`, `groundcover.js`, `signs.js`.

## As CLAUDE.md had it before the docs review (2026-12-05, verbatim)

Lines shortened, regrouped or corrected in CLAUDE.md on 2026-12-05 (every owner quote stays there), as they stood.

From "Slow areas: boulder gardens, trail splits, fords":

```text
(the owner: "Need more areas to force a slowdown. Some stream crossings with large flat rocks to go over. Some sections with boulders to work around, etc. trail splits but each side is only half as wide.") `world/slowplan.js` and more (`slowareas.md`); `tests/slowareas.test.mjs`.
```

## From CLAUDE.md, Features (moved 2026-12-21, verbatim)

### Slow areas: boulder gardens, trail splits, fords
(the owner: "Need more areas to force a slowdown. Some stream crossings with large flat rocks to go over. Some sections with boulders to work around, etc. trail splits but each side is only half as wide.") `world/slowplan.js` and more (`slowareas.md`); `slowareas.test`.
Then: "For the stream crossing the rocks need to be closer together all the way across like you could actually ride over them. And I can drive full throttle into them and i just slow down, but i should crash if I don't go like 12mph or less through it is what I meant. They are areas that require slowdown, not force slowdown. Same for any other areas you added for slow down spots."
Then: "the split is good, but that should not limit me to 12 mph.  it is not even rutty or anything.  it is just making me fall for no reason."
Then: "again, the boulders are forcing me to slow down.  Just let me go through there.  The boulders will make me crash if I can't control myself"
Then: "and add more trail splits and have one side have a skills obsticle like this.   again, i can go as fast as I can control, don't force me to go slow through those.  And make the split last WAY longer."
Then: "put a boulder or two in the middle of splits to make it harder. Put more boulders to the sides of the boulder sections so you can't just go around them. This is coming along nice!"
Then: "couple more boulders in the trail in the boulder section.  You built a wall on either side.  I meant to just have a them scattered on the sides of the trail and go quite a bit out from the trail so it is not easy to just go around all the boulders."; "i hit a boulder and just bounced off of it.  Was like 9mph" (`CRASH_ROCK` 2.4 m/s); "make the rock boulder sections twice as long, they are great".
Then: "And loosening the garden spacing still feels like it would help" (80 to 146 m).
Details: `slowareas.md`.
