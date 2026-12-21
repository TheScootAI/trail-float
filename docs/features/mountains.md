# Mountains

The full write-up, moved verbatim from CLAUDE.md (its "Features" entry there keeps the rules that must not break). Paths are from the repository root.

A ridge across the route, climbed in switchbacks to a lookout and descended the same way; one every sixth slot unless a Sidewinder has it (seven in z 0 to 31200).
Code: `land.js` `mountain(k)` / `mountainAt`, `structures.js` `buildLookout`; `tests/mountain.test.mjs`.

**Mountains** (`land.js` `mountain(k)`, `structures.js` `buildLookout`, pinned by
`tests/mountain.test.mjs`) are a ridge lying across the route. The trail climbs it in
switchbacks (two hairpins), runs along the level crest to a lookout at the hairpin on the
end of the crest, and descends the other side the same way. The zone is `s0 ± 250`
(`MTN_HALF`) with `s0 = k * 520` exactly: no jitter, it fills its slot. Rise is 29 to 45 m
depending on the mountain (the first is 38 m), about 1 km of trail in 500 m of z. The place
record has `s0, k, side, half, top` (metres climbed), `level` (crest height), `xc`, and
`lx, lz` (the lookout, the apex of the crest hairpin). Things to know:
- **A metre of `s` is not a metre of trail.** The trail is `x = f(z)` and `s` is world z, so
  it cannot double back; a switchback is a leg up to about 76 degrees off the z axis
  (`|trailDX|` up to about 4.2), and a metre of `s` can be four metres of trail. Anything
  that means "so many metres along the trail" MUST use `trailAhead(s, dist)` and
  `trailLength(a, b)`, never `s + dist`. `trailCurvature(s)` is exported too.
- Hairpins are at `s0` (the lookout), about `s0 ± 91` and about `s0 ± 168`. The inner ones
  and the lookout are about 8.8 m radius, the outer ones 6.1 to 7.8 m; ordinary trail never
  turns tighter than about 15 m. Inside a zone `x = line(z) + side * A * cos(W (z - s0))`
  replaces the wander's short wiggles; the line it swings about is the wander's two long
  sine terms (`sweepX`).
- **The ridge is terraced to suit the trail.** Across the width the trail uses, the height
  depends on z alone and rises by exactly the design grade per metre of trail (`MTN_GRADE`
  0.115, balanced between climb and descent so the far foot lands on the terrain; worst
  measured over 20 mountains 14.3%). So the tread lies on the hillside with no cut along its
  centre line: gentle benches along the rows of hairpins, steep faces between. The table is
  `m.H`, built once per mountain.
- Under the ridge the rolling hills are pressed flat to the level of the foot (`mtnGround`),
  or a tread climbing at a set grade could not lie on the ground. The tread's profile adds
  the face after the usual low-pass along the trail.
- `nearestTrail` has a mountain path (`nearestOnMountain`): Newton started from the point at
  the same z lands on whichever leg that happens to be, so it finds the legs passing above
  and below the point directly (where the zigzag crosses the point's x) and refines each.
  Error at most 0.07 m within 8 m of the trail.
- Hairpin radius (about 8.8 m) is deliberately larger than `TRAIL_BLEND` (8 m, how far the
  tread shapes the ground): the place where the nearest leg changes inside a bend then lies
  beyond the tread's influence, so the ground has no crease there.
- The band (`mtnBand`) is 1 across the width the trail uses and falls away steeply from 9 m
  outside the hairpins (`MTN_SHOULDER`), easing out at the bottom over 85 m. It is measured
  from the line the zigzag swings about, not from a fixed x.
- `relief(x, z)` is how far the ground has been raised above the lie of the land (0 off a
  mountain). `treeDensity` thins the forest with it (open from a third of the way up, the
  crest all but bare) and clears the lookout and its outlook. `env.js` thins the haze with it
  too (`HAZE_LIFT`: 0.42 of it gone at the top, eased over time, snapped for test views with
  `env.update(camera, dt, snap)`); not by more, because trees are only drawn out to
  `quality.treeRange` and haze is what hides where they stop. The sky draws three far ranges
  of hills beyond anything drawn: that is what there is to look at from the top.
- No rocks, roots, kickers or drops on a mountain (`ordinary(s)` is 0 there).
  (Since 2026-12-10, but for the legs' own few rocks and roots: see "Legs" below.)
- The lookout (`buildLookout(place, material)`): a log bench facing out, a log rail fence in
  an arc along the outside edge, a signpost and a stone cairn. 43 instances in two instanced
  meshes, drawn from `land.js lookoutPlan(p)`, whose `solids` are what a board and a leaning body run
  into (`LOOKOUTS`, cause `landmark`; the owner: "I was able to ride right through all these objects.
  All objects like these should be collisions": `body-collision.md`, "Audit"); nothing nearer than
  2.6 m to the centre line (a solid's edge: 3 m); streamed like cabins
  under key `'m' + k`. `trailMountains(s0, s1)` lists them. `main.js` shows a toast at the
  lookout, once per mountain ("Summit · 124 ft up", metres when the HUD is in km/h).
- **Check every change against many mountains, not the first: the wander differs under each.** Lessons from building it (history): `docs/lessons.md`, "Mountains".

## Why (docpass, 2026-12-12: the owner's intent, what was tried, the reasons for the numbers)

- **The owner's intent**: "How about adding in going up a mountain, a spot to enjoy the view and then coming back down. Maybe a switchback or two along the way?" The legs: "one of those long boring sections is the ones around 1170M mark.  Those long straights down the hill."
- **A ridge across the route**, climbed in switchbacks (the trail is `x = f(z)` and cannot circle anything: `great-lakes.md` "The honest limit"); `s0 = k * 520` exactly, no jitter: it fills its slot.
- **Tried and changed**: the long straight legs down were too plain (the owner's "1170M" quote): humps, rocks and roots went onto them ("Mountain legs", `straights.mjs --legs`).
- **The numbers** (rise 29 to 45 m, two hairpins, one every sixth slot): reason not recorded beyond fitting the slot.

## Legs (2026-12-10)

The owner: "one of those long boring sections is the ones around 1170M mark.  Those long straights down the hill."
(after "there are a few long stretches that are straight and kinda boring": `straights.md`). z 1170, as the pause
screen reads it, is on the first mountain's last leg down (hairpins at z 872, 951, the lookout 1046, 1128 and 1205).
Code: `land.js` "Mountain legs" (`mountainLegs`, `legWeave`, `legLift`, `legRockSlots`; exports `trailMountainLegs`,
`mountainLegLift`, `mountainHairpins`), read by `mtnTrail`, `rawProfile` and `makeObstacle`. Tool:
`node tools/straights.mjs --legs`. Test: `tests/mountainlegs.test.mjs`.

**What a leg was.** Every mountain has five hairpins and four legs between them (28 in z 0 to 31200). Measured
apex to apex: 130 to 282 m of trail, 108 to 259 m of it with no bend under 30 m radius, and away from the hairpins
(25 m and more from either apex) no bend under 91 to 108 m: a straight, steady 9 to 14% climb or descent, one
hairpin sign, nothing on the tread. Too short for `straights.mjs`'s 300 m measure, so the first survey missed them.

**What was added**, on each leg's span: from 25 m of trail after one apex (`LEG_EXIT`) to 50 m before the next
(`LEG_ENTRY`: the next hairpin's sign stands about 37 m before it and keeps the plain line), and never within 37 m
of z of the crest (`LEG_CREST`: the level crest, the lookout, the side trail's top junction at z 1024). Spans are 54
to 176 m of trail; every one of the 28 legs has one.

- **A weave.** One or two whole waves (`LEG_WAVE` 70 m of trail apart, eased in and out over `LEG_EASE` 30 m) in the
  leg's slope dx/dz, at most `LEG_SWING` 1.6 either way. The trail is `x = f(z)` and a leg runs 70 to 80 degrees
  off the z axis, so it cannot swing much further across: the weave keeps |dx/dz| within 1.5 to 5.8 (`LEG_DX`; at
  5.8 a metre of z is six of trail, the most the profile's 1 m samples hold a swell at) and never bends tighter than
  `LEG_RADIUS` 38 m as laid out (30 m and more measured: the tightest is 30 m). What it comes to: the heading swings
  6 to 15 degrees toward the fall line and 3 to 7 back, and the line moves 0.8 to 2.7 m off where it was. Gentle:
  no sign (16.5 m) and a mountain has no berms.
- **The face follows the trail as it now runs.** The terraced face (`m.H`, height by z alone) is built after the
  weave from the trail's own length per metre of z, at one steady grade per side, so a bend toward the fall line is
  not steeper. The crest and both feet are where they were (`m.top`, `level`: unchanged to the centimetre); the
  grade is the plain one less the few tenths of a percent the weave lengthens a side by. The lookout, its hairpin
  and the feet are worked out on the plain zigzag first, as before.
- **Swells.** The tread rises and falls `LEG_SWELL` 0.3 to 0.45 m (seeded per leg) over 27 to 41 m of trail (a whole
  number to a span, about `LEG_SWELL_WAVE` 34), up only from the face, after `mtnGround` in `rawProfile`. The trail's
  8.5 m rollers were not used: the profile is sampled every metre of z, 3 to 6 m of trail on a leg. The face is at
  most 14.3% a metre of trail under them (`tests/mountain.test.mjs` pins 15% on it, `mountainLegLift` taken off);
  with them, 13.8 to 18.5% (pinned at 20%). Tail drag starts about 37% down, the pump 9 to 13%; a crest lifts the
  wheel only past about 25 m/s.
- **Rocks and roots.** `makeObstacle`'s own shapes and draws: 2 to 5 a leg (seeded; a root, a rock, ... as the slots
  allow), `LEG_ROCK_GAP` 15 m of trail apart (as the trail runs), 6 m inside the span (a short span with room for one
  more takes it from its last metres). 90 in all; every other obstacle slot is untouched (380 elsewhere in z 0 to
  31200, as before). Over 20 mph without a jump they bring the speed wobble, as anywhere.

| mountain | legs (z, apex to apex) | trail m | span m | heading swing (deg) | off the line | steepest face / with swells | rocks, roots |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1040 | 872-951, 951-1046, 1046-1128, 1128-1205 | 185, 232, 157, 166 | 110, 108, 54, 91 | -12/+5, -11/+6, -7/+7, -11/+6 | 1.1, 1.1, 0.9, 1.9 m | 12.1/15.8, 12.0/15.5, 11.1/13.8, 11.3/16.7% | 0+4, 4+0, 0+2, 3+0 |
| 7280 | 7112-7196, 7196-7276, 7276-7366, 7366-7450 | 203, 152, 197, 205 | 128, 69, 64, 130 | -13/+6, -10/+4, -9/+3, -10/+5 | 1.3, 1.1, 0.8, 1.1 m | 14.1/18.5, 13.9/15.9, 9.4/11.3, 9.6/13.4% | 2+2, 2+1, 0+2, 2+2 |
| 10400 | 10229-10308, -10398, -10497, -10573 | 199, 225, 282, 178 | 124, 121, 134, 102 | -12/+5, -10/+4, -8/+4, -15/+7 | 1.2, 1.1, 1.0, 2.6 m | 12.9/17.9, 12.6/17.2, 10.9/15.2, 10.8/15.7% | 1+1, 1+2, 1+4, 2+1 |
| 13520 | 13344-13432, -13523, -13612, -13695 | 251, 231, 215, 216 | 176, 112, 92, 140 | -9/+4, -12/+6, -9/+5, -10/+5 | 0.9, 1.1, 1.6, 1.3 m | 11.7/15.0, 11.6/15.8, 11.7/15.1, 11.8/16.6% | 3+2, 1+1, 1+2, 3+2 |
| 19760 | 19591-19670, -19761, -19859, -19929 | 196, 229, 260, 144 | 121, 116, 128, 69 | -13/+5, -12/+6, -10/+5, -8/+6 | 1.2, 1.2, 1.1, 1.2 m | 11.2/17.3, 11.0/15.3, 12.5/17.0, 12.3/15.1% | 0+3, 1+2, 1+2, 0+2 |
| 22880 | 22714-22781, -22877, -22970, -23047 | 130, 238, 230, 185 | 55, 140, 88, 110 | -6/+7, -10/+5, -11/+5, -11/+6 | 0.9, 1.3, 1.6, 1.1 m | 11.5/14.6, 11.4/15.1, 12.0/18.0, 12.0/15.4% | 2+0, 4+1, 1+2, 1+2 |
| 26000 | 25832-25907, -25992, -26090, -26172 | 162, 183, 271, 215 | 87, 105, 104, 139 | -9/+5, -14/+7, -10/+4, -10/+4 | 1.6, 2.7, 1.6, 1.2 m | 12.1/15.2, 11.9/17.6, 11.4/14.2, 11.6/15.1% | 1+2, 1+1, 3+0, 3+1 |

(`straights.mjs --legs` prints these; the heading and offset columns are against the plain zigzag, measured from a
copy of the tree before the change. Before: no span, no swells, no rocks; the steepest 9.2 to 13.8% a side; each leg
one sign and no berm, as now.)

**What else moved** (`where.mjs`, every kind, z 0 to 31200, before and after): only `obstacle` (380 to 470: the legs'
90, the 380 unchanged), `landmark` (the TV towers on five mountains, placed off the trail as it now runs: on 1040 and 19760
by centimetres, on 22880 6 m across, on 10400 from z 10376 to 10421 and on 26000 from z 26009 to 26018, each still
17 to 18 m off the centre line; `makeTvTower` now keeps 68 m from the lookout, not 55: the weave first put the one on
26000 65 m off, and its pad reached the lookout, `tests/landmarks.test.mjs`. Every tower before stood 68 m and more off) and `sidetrail` (the side
trail's figures read the main line and the face: main trail between its junctions 380.7 to 381.2 m, rise 34.39 to
34.40 m, steepest 2 m 65 to 66%). Places, signs, bends, berms, drops, vistas, long views (crest heights the same)
and every other kind: identical. Outside the seven mountain zones the trail's x, its tread and the ground either side
are bit for bit the same (sampled every metre of z). The trail is 0.3 to 0.7 m longer a mountain (summed finely;
`trailLength(0, 31200)`, a 48-point sum, reads 43,290 m now for 43,391 before: it samples the zigzags too coarsely
to say). The side trail's junctions (z 872, a hairpin; z 1024, the crest) are on the plain line; `tests/sidetrail.test.mjs`
passes unchanged.

**Pins moved:** `tests/mountain.test.mjs` (15% on the face under the swells, `mountainLegLift` taken off; 20% with
them); `tests/speedscale.test.mjs` (the autopilot ride from 900 climbs the first mountain's legs: re-taken, 3 bonks
for 0, no fall); `tests/passersby.test.mjs` (the 32 mph overtake from 1080 measured its gap with `trailLength`,
whose 48 midpoints jitter 0.1 m on a weave: now summed every 0.25 m of z); `tests/bigfoot.test.mjs` (the animals
on the seven mountains move, one deer at z 19624 has no room: 382, every animal off the mountains as it was);
`tests/taunt.test.mjs` (the friendly ride from z 420 climbs the first mountain). Past each mountain's far foot the
face's height is the plain zigzag's sum to the last bit (`mountain(k)`), so the world beyond a mountain, the pump
circuits' ground hash in `tests/worldedit.test.mjs` among it, did not move.

**Not verified:** how the swells and the weave feel at speed on a phone. In the headless frames looked at (a free
camera over the first mountain's descent and low along three legs, the chase camera at z 1150 and 1170) the weave
reads as a gentle bow in the leg, not a wiggle, and the swells as the tread dipping out of sight ahead; a root mat and
a rock show on the tread.

Must not break (legs): the hairpins, their signs, the lookout and the crest keep the plain line and tread; no bend of a
weave under 25 m (`tests/mountainlegs.test.mjs`); the face under the swells at most 15% a metre of trail, with them 20%;
rocks and roots only on a span, 15 m apart, none within 30 m of an apex; a Sidewinder has none of it.

## Origin (moved from CLAUDE.md)

- **A mountain to climb** ("How about adding in going up a mountain, a spot to enjoy the
  view and then coming back down. Maybe a switchback or two along the way?"): second place in
  the rotation (about 800 m in), two switchbacks each side, a lookout with a bench at the crest.

## Rules that must not break (moved from CLAUDE.md)

Must not break: anything "so many metres along the trail" uses `trailAhead(s, dist)` / `trailLength(a, b)`, never `s + dist`; the ridge is terraced so the tread lies level across at `MTN_GRADE` (worst 14.3%); no rocks, roots, kickers or drops (`ordinary(s)` 0); check every mountain, not the first.
(Since 2026-12-10 the legs have their own few rocks and roots and swells: "Legs" above.)

Original CLAUDE.md text, before the 2026-12-03 trim (`;the rest in the write-up` boilerplate dropped everywhere):

```
**One world function.** Physics, meshing and placement all sample `land.js`; a mesh never has its own ground. The world is endless: no global arrays of objects, everything is generated per cell from a seeded RNG and cached in a `CellCache`.
```
```
are somewhere to arrive at every 520 m of trail, in the rotation `PLACE_ORDER` (meadow, mountain, stream, lake, cabin, river); a place is a record of numbers everything reads (`groundHeight`, `treeDensity`, `waterAt`; deeper than `WADE_DEPTH` is a wipe-out, cause `water`). Rules (`docs/rules.md`):
```
```
- Water sits in a basin (bed cut *or filled* to one profile, a rim round it). Running water crosses on a bridge (`trailBridges`); physics uses `surfaceHeight` (ground or deck), meshes `groundHeight`.
```
```
a step up reads as the ground rising at 100 m/s. Decks ease into the ground at both ends; `_advance` treats any real step as a wall (over `STEP_MAX`) or a kerb.
```
```
Rocks and root mats are not in `groundHeight()`: `land.js` owns the list (`trailObstacles`, `obstacleAt`), physics adds it, `groundcover.js` draws it. Drops are in the trail profile (`rawProfile`, `trailDrops`). Change a shape in `land.js` only.
```
```
Must not break: "so many metres along the trail" uses `trailAhead` / `trailLength`, never `s + dist`; the tread lies level across at `MTN_GRADE`; no rocks, roots, kickers or drops; check every mountain.
```

Must not break (moved from CLAUDE.md): metres along the trail use `trailAhead` / `trailLength`, never `s + dist`; the tread lies level across at `MTN_GRADE`; no rocks, roots, kickers or drops.

## As CLAUDE.md had it before the docs review (2026-12-05, verbatim)

Lines shortened, regrouped or corrected in CLAUDE.md on 2026-12-05 (every owner quote stays there), as they stood.

From "Mountains":

```text
(the owner: "How about adding in going up a mountain, a spot to enjoy the view and then coming back down. Maybe a switchback or two along the way?") `land.js` `mountain(k)` / `mountainAt`, `structures.js` `buildLookout`; `tests/mountain.test.mjs`.
```

## From CLAUDE.md, Features (moved 2026-12-21, verbatim)

### Mountains
(the owner: "How about adding in going up a mountain, a spot to enjoy the view and then coming back down. Maybe a switchback or two along the way?"; of its legs: "one of those long boring sections is the ones around 1170M mark.  Those long straights down the hill.") `land.js` `mountain(k)`, "Mountain legs" (`straights.mjs --legs`), `structures.js` `buildLookout`; `mountain.test`, `mountainlegs.test`.
Details: `mountains.md`.
