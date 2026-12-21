# Wildlife

The full write-up, moved verbatim from CLAUDE.md (its "Features" entry there keeps the rules that must not break). Paths are from the repository root.

Deer, bears, squirrels, rabbits, foxes, turkeys, a hawk and, rarely, Bigfoot, seeded per 40 m of trail, reacting to the player; never solid, nothing downloaded. On the mushroom trip, more of them, running along beside the riders ("On the mushroom trip" below).
Code: `world/fauna.js` (logic), `world/critters.js` (models), `world/wildlife.js` (drawing); `tests/fauna.test.mjs`.

**Wildlife** (the owner: "Add some animals. Deer, a bear, squirrels, etc."; `world/fauna.js`
decides, `world/critters.js` is the models and poses, `world/wildlife.js` draws; pinned by
`tests/fauna.test.mjs`). Nothing is downloaded: every animal is made in code.
- **Who.** Deer (does, about three in ten encounters led by a buck: antlers are a bone scaled to
  nothing on a doe), a bear, squirrels, rabbits, foxes, wild turkeys, and a hawk circling.
- **Where they come from.** The trail is cut into `SPAWN_CELL` = 40 m of z; `faunaCell(k)` is a
  pure function of the cell (three seeded streams: the ordinary encounter, a bear, a hawk, so
  tuning one does not move the others). `habitat(z)` says what the land is like where the trail
  passes (`meadow | open | edge | forest | mountain`, from the place record, `relief` and
  `treeDensity` 12 m either side) and `WHO` weights the species by it: deer in meadows and at
  edges, squirrels among trees (and only where `treeDensity` >= 0.3), a bear 15 to 30 m off the
  trail on the most open or highest of six tries, a hawk only over meadow, open ground or a
  mountain, circling 9 to 15 m up. Meadows get 1.7 times the encounters (`MEADOW_MORE`).
- **Where nobody is put**: `blocked(x, z)`, ONE predicate: the first `START_CLEAR` = 140 m (the
  tutorial signs' stretch), within 3 m of water, 14 m of a cabin's middle, 16 m of a lookout.
  **Add a landmark's footprint there and nowhere else.** A spot must also be `minOff` from the
  centre line by `nearestTrail` (on a mountain another leg passes at the same z), no steeper
  than `SLOPE_MAX` 0.5, and off any sign post.
- **Density** (43 km of trail, the first 31 km of z): High / Ultra keep everything: a sighting
  every 155 m of trail, 20 bears (one in 2.2 km). Medium keeps the spawns with `rank` < 0.8:
  every 210 m, 16 bears. Low 0.6: every 277 m, 13 bears (one in 3.3 km). A lower preset's animals
  are a subset of a higher one's (`quality.fauna`: `density`, `range` 95 to 160 m of z in which
  they are awake and drawn, `shadows`). `SEED` was picked from 120 tried so the ride starts
  well on every preset: a buck at z 185 (the first thing after the tutorial signs), a squirrel
  at 232, a hawk, a fox and a rabbit coming into the first meadow, two deer in it (z 572), and
  a bear on the first mountain's climb (z 983). High adds three deer at z 392. Changing
  `ENCOUNTER`, `BEAR` or `HAWK` keeps who is where and only thins or thickens them; changing
  `SEED`, a species' `minOff` / `maxOff` or `WHO` moves everybody: look at the start again.
- **Behaviour** (`Fauna.step(dt, riders)`, riders = the player, then the friends; distances are
  to the PLAYER, see below): `idle` (the
  species' own loop: `IDLE`), `alert` inside `alert` metres (stop, head up, watch), `flee`
  inside `spook` metres (wider the faster the rider: x0.72 standing to x1.35 at 10 m/s) or when
  one of its group bolts, `settle` (look back; that spot is home now). Fleeing is away from the
  rider AND away from the trail, trying nine headings for one that is not `noGo` (water, cabin,
  lookout), not into the tread's corridor (`keep`), not nearer the rider, not into a trunk
  (`forest.collide`). A bear `alert`s (inside 37 m: wider than the 30 m it can stand from the trail, so every bear you pass does) by rearing up once (`up`), huffs, and ambles
  off at 2.3 m/s (5.5 only if you ride to within 10 m); it also stands up now and then by itself. A squirrel takes `forest.nearestTrunk` if it
  is on its own side and away from the rider: `flee` to it, `climb` (3.2 m/s up, spiralling),
  `perch`, `descend` head first when the rider is 16 m off. A rabbit may `cross` the tread
  ahead of you, only if every rider is over 6 m away and cannot arrive before it is over
  (`_mayCross`). A hawk just circles (`soar`).
- **Not colliders, never in the way.** Nothing in the physics knows about animals. The tests
  ride a point down the centre line for 12 km with a friend 7 m ahead and require: nobody
  within 1.5 m of a rider, nobody on the tread within 5 m of the player, no step into water or
  a cabin, no fleeing step that brings an animal nearer the rider, no NaN.
- **Animals mind the player, not whoever is nearest** (`_threat` reads `riders[0]`). The friends
  ride 5 and 8.5 m ahead: keyed on the nearest rider, a rabbit crossed 22 m from the player (8 px
  tall, behind two riders) and a bear stood up 60 m from the camera. Measured on High with two
  friends over 3 km (`__tf.run` unrendered, logging state changes): deer look up about 36 m from
  the camera and bolt at 20 to 27; a bear stands up at 38 to 40 (about 23 px tall standing);
  squirrels go at 13 to 16 (all seven found a tree to climb, once the forest was asked for the
  nearest trunk that SUITS, `nearestTrunk(..., accept)`, instead of the nearest: before, none of
  six did on this seed), foxes at 16, turkeys at 14 to 30, rabbits cross at 18 to 20. The
  friends still count where it is about getting out of the way (`_mayCross`), and nothing was
  ever stuck fleeing.
- **Size on screen is arithmetic**: pixels = 350 x metres / distance at 844 x 390 (fov 58). A
  deer (1.9 m to the ears as drawn) is 40 px at 15 m and 17 px at 35 m; a bear the same; a
  squirrel (drawn 1.7 times life size, tail up 0.65 m) is 15 px at 15 m and a smudge at 35 m.
  So: big animals read at 15 to 40 m by silhouette and by value contrast (white rump and
  throat on a deer, pale muzzle on a bear, white bib and tail tip on a fox, red head on a
  turkey), small ones live at the tread's edge (`minOff` 1.7 to 4.5 m) and are seen from 5 to
  15 m. Deer and bear are drawn 1.12 times life size, fox 1.25, rabbit 1.8, hawk 1.7.
- **Models** (`critters.js`): each species is one merged vertex-coloured mesh of lofted tubes
  (`Kit.tube`: sections of centre, half width, half depth, bone, colour; `belly` recolours the
  underside), 250 to 850 triangles, with 6 to 14 rigid bones (`aSkin` = bone a, bone b, weight:
  the ring at a joint is half and half). Bind pose has no rotations, so a skinning matrix is
  world x translate(-pivot). `quadruped()` is the shared gait: a four-beat walk blending into a
  bound as `a.gallop` rises, body bob, back flex, neck down to graze, head turned by `a.look`;
  each species adds its own (tail flag, rear up, sit up, ears, wattle, wing beats). Gait phase
  advances with distance covered, so feet do not slide. Rotation signs are at the top of the
  file: about +X a positive angle tips +Y toward +Z, so a leg swings FORWARD with a negative one.
- **Drawing** (`wildlife.js`): one `InstancedMesh` per species and one for the soft blob of
  shade under each animal; `count` is managed there (frustum test per animal), so a species
  with nobody in view costs nothing. Bones go to the GPU as a float texture, a row per animal
  on screen (`MAX_SLOTS` 80, was 48 before the mushroom trip's herd), written on the CPU each frame and read with `texelFetch`. The
  material is a patched `MeshLambertMaterial` (so the fog and shadow chunks apply) with the
  same patch on a `customDepthMaterial`; the patch warns if three's chunks change. A coat also
  keeps `SHADE_GLOW` (0.16) of its own colour unlit: under dense pines a deer at 25 m was a dark
  shape on dark ground.
  `Wildlife.update(camera)` runs in `present()`, so `t.view` shows animals; `step` in `tick()`.
- Cost (draw calls, triangles, microseconds; software GL): `docs/measurements.md`, "Wildlife".
- **Sounds** (`Sound.animal(type, pan, far)`, synthesised): `snort` (deer bolting), `chatter`
  (squirrel reaching its perch), `huff` (bear), `cry` (hawk, every 22 to 52 s when one is
  within 110 m), `gobble`, `thump` (rabbit). Through `duckBus` like the birds, low-passed,
  quieter and duller with distance, never two within 3 s and each kind with its own gap; only
  while riding. `tools/soundlevel.cjs` plays each over the mix at 7 m/s: none lifts it by more
  than 1 dB. Nobody has heard them.
- Ride up to the world's own animals with the default friends (`playtest`, "Wildlife") and log distances from the camera before believing a radius. Lessons from building it (history): `docs/lessons.md`, "Wildlife".

## Why (docpass, 2026-12-12: the owner's intent, what was tried, the reasons for the numbers)

- **The owner's intent**: "Add some animals. Deer, a bear, squirrels, etc."; then "Add bigfoot as an animal" (rare: a glimpse in the trees or crossing far ahead).
- **On the mushroom trip** they run alongside, many of them (the owner, `mushroom-trip.md`).
- **The species mix and rates**: reason not recorded.

## Bigfoot

The owner (2026-12-05): "Add bigfoot as an animal". The rare one: a glimpse, not an encounter.
Code: `world/fauna.js` "Bigfoot" (`bigfootBlock`, `bigfootBetween`, `RARE.bigfoot`, `Fauna._bigfoot`,
`vanish`), `world/critters.js` (`LAZY.bigfoot`, `buildCritter`), `world/wildlife.js` (`_lazy`); `tests/bigfoot.test.mjs`.
- **Where.** NOT in `faunaCell` / `faunaBetween`: `skillplan.js` reads those to keep skills features off animals, and
  the tests meet every `SPECIES` on every ride, so he has his own blocks of z (`BIGFOOT_BLOCK` 2600 m), his own seeded
  stream (`BIGFOOT_SEED` 108, picked from 60 tried) and his own numbers (`RARE`). Every other animal is where it was,
  bit for bit (`tests/bigfoot.test.mjs` hashes `faunaBetween(0, 31200)`: 373 animals). A block has one with chance
  `BIGFOOT_CHANCE` 0.62, somewhere in its middle half (`BIGFOOT_SPAN` 0.5), so two are at least 1300 m of z apart.
  On this seed: six in z 0 to 31200 (43.4 km of trail, one every 7 km), at z 1795, 3306, 9723, 16249, 19584,
  30482; three of them (1795, 3306, 16249) mean to cross. Medium keeps six, Low five (`rank` as the others).
  He stands among trees (`treeDensity` >= 0.25 where he is, the most cover of ten tries: the bear's score turned
  round), 22 to 40 m off the centre line, or 11 to 15 m off where he means to cross (never on a mountain's
  switchbacks); `blocked` as everyone else.
- **Out of sight in, out of sight out.** He is woken only while 70 m or more from the player (`BIGFOOT_WAKE`;
  a ride that starts beside him never has him). Once he has walked off past `safe` 60 m he is `away`, and
  `wildlife.js` lets him `vanish` the first frame he is outside the view frustum and over `BIGFOOT_GONE` 70 m
  from the player; gone, he does not come back that ride (`Fauna.gone`), even riding back past his spot.
  Seen and then left behind out of range: gone too. Put down by hand (`__tf.wildlife.spawn('bigfoot', ...)`) he stays.
- **Behaviour** (`Fauna._bigfoot`, its own branch: the others' code is untouched): `idle` (`stand` swaying,
  `look` about, a slow `amble`), `alert` inside 62 m (a long look at the player, 1.2 to 2.6 s), then `flee`:
  walks (1.5 m/s) away from the rider and the trail, glancing back over his shoulder, a lope (5 m/s) only if
  the player comes within 26 m. One who means to `cross` waits, watching, until the player is within `notice`
  55 m, and crosses only if EVERY rider is 22 m off or more and cannot arrive before he is well clear plus
  `margin` 1 s (`_bigfootMayCross`), the far side open; then strides over at 5.5 m/s, a look over his shoulder
  mid-stride, and walks off on the far side. Too fast a rider (or a friend out in front too near): he just slips
  away. (First tried at 120 m: in the game that was 115 to 123 m from the camera, 7 px tall, a smudge. At 55 m
  and 5 m/s he started 57 m from the camera, 14 px, and was on the tread at 46 m, 18 px: `bfshots/ride-cross-5`.) Never a step toward the tread except crossing (`keep` 9 m), never toward a rider
  inside 35 m. Not a collider; no sound (no recorded line fits; no new voices were made).
  Measured (rides over z 0 to 31000 at 5 to 15 m/s with a friend 7 m ahead): never nearer a rider than 15 m (a
  crosser who had no time, at 15 m/s); on the tread never within 23 m of one, the friend out in front (the test
  holds 20). At 15 m/s nobody crosses; at a mixed pace one of three does, at 5 m/s all three.
- **Model** (`critters.js`): 2.3 m tall, 12 bones, about 1,640 triangles (lofted tubes and 52 four-sided
  tufts of shag that break up the outline; pale-tipped only on the shoulders and back: at sunset pale tufts
  along the arms lit up like spines), dark brown, a pointed crown, a heavy brow over a lighter face with
  friendly pale eyes, long arms with hands by the knees, big flat feet. A rolling biped stride (knee kept bent,
  arms swinging wide and late, the body rolling over each step); breathing and a slow sway standing; head and
  chest turn with `look`. The art styles come from `Kit` like every animal (Pixar's big head, Storybook's
  plump paint, Low-poly's facets). Built only when one is awake (`LAZY`, `buildCritter`), dropped 20 s after
  the last (`LAZY_KEEP`); the shared material, so no new shader; `CAP` 2.
- **No HUD toast**: toasts are used only for a new top speed, not for sightings.

## On the mushroom trip

The owner (2026-12-08, verbatim): "When they are on their trip there should be more animals and they should run along sise of them rather than away from them.  It is a good vibe trip!"
Then (2026-12-08, verbatim): "And it needs like 10x the animals running along with us." (the herd below; the first
version's numbers are kept under "Before the herd").

`fauna.js` "The mushroom trip"; `tests/tripfauna.test.mjs`; the trip itself is `docs/features/mushroom-trip.md`.
- **One door.** `tripMood(z)` (exported) is the only line that reads `tripplan.js` (today `tripAt(z)`: 0 outside a
  trip, up across the entry band at the gate, 1 through the grove, down across the exit band). A rename there is a
  change to that line only. Where the mood is 0 every animal runs the old code, bit for bit: `_animal` turns to
  `_trip` only for an unpinned animal on the ground with mood > 0 (or one still in a trip state), and nothing else
  draws from an animal's rng. Measured before and after the change: the same `faunaBetween` and the same scripted
  rides (z 100 to 2800, 7200 to 9500) hash the same; the test rides with trips on and `?trip=0` and compares.
- **More animals.** `tripFaunaCell(k)`, a seeded stream of its own (`TRIP_TRIES` 6 tries a cell at
  `TRIP_ENCOUNTER` 2.6 / 6 each: 2.6 encounters a cell where the ordinary stream has 0.26), ids
  `-1e6 - (k * 64 + i)` (64 a cell: they were 16, too few for a herd's cell), species deer 8, rabbit 3.5, fox 3.5,
  turkey 1, squirrel 1 (no bear; mostly the fast ones, so a herd keeps up at 20 to 30 mph). NOT in `faunaCell` /
  `faunaBetween` (`skillplan.js` reads those: no skills feature moves, and the "who lives where" and "a sighting
  every 100 to 320 m" tests stand); kept off skills timber. Each candidate has a `gate` 0..1 and is woken only where
  the mood at its spot is above it, so they thicken across the gate and thin across the exit (no pop at a line).
  Measured on the first trip (z 2926 to 5038 whole): 0.64 animals per 100 m of the ordinary stream plus 6.12 extra,
  against 0.62 outside: **10.9 times** (the test holds 8 to 13). Before the herd: 0.64 + 1.32, 3.2 times.
- **They run along.** Nobody is frightened on the trip (no alert, flee, cross, rear; no snort, huff or any event:
  no sound). An animal idles; looks up at riders going by (`watch`); and when the player comes within `PACE_JOIN`
  42 m, riding (over 2 m/s) and no faster than it can run, not already behind them, and the mood is above its own
  `joinAt` (0.08 to 0.92 by its id: one by one across the gate), it joins the pack (`pace`, at most `PACE_MAX` 32):
  a place `PACE_ALONG` -6 to +26 m along the trail from the player (mostly ahead, where the camera looks),
  `PACE_LANE` 2 to 4.8 m out on its own side (`max(2, keep + 0.5)` plus up to 1.5 m or the rest of the lane), never nearer the line than 2 m (`a.pacing` adds that floor to `_bad` and
  `_go`). Its velocity is the player's plus 0.9/s times the gap to its place, capped at `PACE_TOP` (near the real
  top speeds: deer 13.4, fox 12.5, rabbit 11, turkey 8.5, squirrel 6.7 m/s; `run` stays the everyday bolt). It
  faces the way the player rides, either way along the trail. The tail stays down (raised is the alarm).
- **A herd, not a file.** Runners nearer each other than `PACE_GAP` 2.2 m ease apart (`PACE_PUSH` 2.5/s, mostly
  forward or back, a third as much sideways): measured, the nearest other runner is 1.2 to 1.7 m away at the 10th
  percentile, 1.9 to 2.1 m at the median (it was 0.55 m, through each other, before). When its place is blocked on
  its side (a berm's wall, a bank: one side of the trail every 40 m or so through the first trip's bends) a runner
  swings `PACE_WIDE` 3 or 6 m further out rather than peel off (about 17% of the time); before, that peeled off
  four in five of them and kept the pack to one or two.
- **They drift off.** After a stint (`PACE_STINT` 40 to 90 s, was 14 to 34), when the mood falls below 0.8 of its
  `joinAt` (the exit band), when the player outruns it or it falls 14 m behind its place, or its place, swung wide
  too, is ground nobody may be on (`blocked`, `noGo`, or the other leg of a switchback; asked four times a second): `peel` (a few slowing
  strides out from the trail), `watch` (stops, looks after them), then back to idle there, not coming again for
  `PACE_REST` 30 s. When the player stops they stop and watch, and go on with them when the player does.
- **Kept awake.** A runner may run far from its spawn cell: `Fauna.pack` keeps it in `active` wherever it is, and
  lets it go once it is idle again, into its cell if that cell is awake and still holds it, else once it is 80 m
  behind (its cell's own copy is at home if the cell is woken again).
- **The trip a third as long** (2026-12-08, the owner: "It was too long.  It should be about 1/3 the length."; the
  numbers below are from the 3.2 km trip): the mood is whole over about 400 m of z now (2924 to 3321), so a ride sees
  the herd gather over its first 100 m or so, a bigger share. Running along on average where whole, over all of it /
  over its later half, at most at once, ran along: 5 m/s 8.4 / 13.0, 24, 35; 8 m/s 7.6 / 11.9, 22, 33; 11 m/s 5.9 /
  10.1, 20. The density per km is unchanged; `tests/tripfauna.test.mjs` re-pinned its counts to the shorter ride (a
  later-half mean of 9.5 and more holds the herd).
- **Measured** (headless, a rider on the centre line through the first trip, no trees; ground speed, so 8 m/s is
  about 14 mph on the speedo, 11.2 m/s 20 mph, 14 m/s Redwood's 25): running along on average where the trip is
  whole, and at most at once, before -> after the herd: 5 m/s 1.5 / 6 -> 14.1 / 31; 8 m/s 1.7 / 8 -> 15.1 / 31;
  11 m/s 1.2 / 7 -> 11.7 / 25; 12.5 m/s 1.0 / 7 -> 8.0 / 20; 14 m/s 0.7 / 6 -> 4.6 / 17 (only deer keep up there,
  at 13.4; past about 14.1 m/s nobody can). 186, 165, 146 ran along at 5, 8, 11 m/s (were 52, 36, 28); both sides
  about equally (the test holds every animal more than 1.5 m from the rider, as before). Runners on ground `blocked`
  (the spawn predicate: a berm's wall, a brush run's edge) 2 to 5% of the time at 5 to 11 m/s, against 0.6 to 1.7%
  before; within 6.5 m of the line 80 to 86% of the time once settled (was over 90%: the swing wide; the test now
  holds over 75%, and over 90% within 3 m of each one's own lane). Peak awake at Ultra's range (160 m) over the
  first four trips (z 2824, 15304, 27784, 40264): 72, at most 39 deer, 22 turkeys, 13 foxes, 11 rabbits, 8
  squirrels (was 17 on the first); outside the trip unchanged. So `wildlife.js` `CAP` has deer 44, turkeys 24,
  foxes 16, rabbits 14, squirrels 10 (were 18, 12, 6, 6, 8), `MAX_SLOTS` 80 (was 48), 64 shade blobs (was 32), and
  the runners get their slots first. Draw: still one call per species; at most 80 skinned animals of 316 to 852
  triangles (about 68k worst case), and each in the shadow map. CPU (node, desktop, no trees): `Fauna.step` 0.3 to
  0.4 ms a step on the trip against 0.06 before; a woken trip cell 0.1 ms median (was 0.02).
- **Before the herd** (the first version): 2 tries a cell at 0.34, `PACE_MAX` 8, `PACE_ALONG` -4 to 10, stints
  14 to 34 s; 3.2 to 3.5 times the animals, 1 or 2 running along on average.
- **Not verified:** the look in motion (the gait at a matched speed, how a pack reads beside the camera, trees in
  the way in the real forest: the headless rides have none, and `trees.collide` is a stub there, so the forest's
  share of the step is not measured), frame cost on a phone (up to 80 skinned animals drawn, and in the shadow map).

Must not break: no change where the mood is 0; the extra animals never in `faunaBetween`; nobody frightened or heard
on the trip; a runner never nearer the centre line than `PACE_LANE[0]` and never solid; `tripMood` the one door.

## Rules that must not break (moved from CLAUDE.md)

Must not break: not colliders, never in the way; `blocked(x, z)` is the ONE predicate for where nobody is put (add a landmark's footprint there and nowhere else); animals mind the player (`riders[0]`), not the nearest rider; changing `SEED`, `minOff` / `maxOff` or `WHO` moves everybody: look at the start again.

Moved from CLAUDE.md 2026-12-03, full text: Must not break: not colliders, never in the way; `blocked(x, z)` is the ONE predicate for where nobody is put; animals mind the player (`riders[0]`); changing `SEED`, `minOff` / `maxOff` or `WHO` moves everybody: look at the start again.

Original CLAUDE.md text, before the 2026-12-03 trim (`;the rest in the write-up` boilerplate dropped everywhere):

```
Must not break: not colliders, never in the way; `blocked(x, z)` is the ONE predicate for where nobody is put; animals mind the player (`riders[0]`).
```

Must not break (moved from CLAUDE.md): not colliders, never in the way; `blocked(x, z)` is the ONE predicate for where nobody is put.

Speed scale (2026-12-04; the owner: "Hikers, animails, bikers, should not be faster."): `main.js` steps the animals with the frame's own `dt` (the wall clock) and gives them the riders' speed over the ground (`v * SCALE`); `fauna.js` itself knows nothing of the scale. `speed.md` "Feel pass".

## As CLAUDE.md had it before the docs review (2026-12-05, verbatim)

Lines shortened, regrouped or corrected in CLAUDE.md on 2026-12-05 (every owner quote stays there), as they stood.

From "Wildlife":

```text
(the owner: "Add some animals. Deer, a bear, squirrels, etc.") `world/fauna.js` (logic), `world/critters.js`, `world/wildlife.js`; `tests/fauna.test.mjs`.
```

From "Bigfoot":

```text
(the owner: "Add bigfoot as an animal") Rare: a glimpse in trees, or crossing far ahead. `fauna.js`, `critters.js`; `tests/bigfoot.test.mjs`.
Must not break: not in `faunaBetween`; never appears, vanishes, crosses near a rider.
```

## Must not break (moved from CLAUDE.md, 2026-12-10, verbatim)

Must not break: Bigfoot is not in `faunaBetween`; never appears, vanishes or crosses near a rider.

## From CLAUDE.md, Features (moved 2026-12-21, verbatim)

### Wildlife, Bigfoot
(the owner: "Add some animals. Deer, a bear, squirrels, etc."; "Add bigfoot as an animal": rare, a glimpse in the trees or crossing far ahead) `world/fauna.js` (logic), `critters.js`, `wildlife.js`; `fauna.test`, `bigfoot.test`.
Details: `wildlife.md`.
