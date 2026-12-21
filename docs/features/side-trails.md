# Side trails

The owner (2026-12-10): "I want to add some side trails.  These would be much more technical trails.  Narrower, more drops and rocks and roots.  Real windy.  They could be in spots where it would connect to parts of the main trail.   TO test it try adding one around 873m that goes up the hill and connects to the trail at the top around 1024m.  It is fine if it is only ridable going down versus up.  Try it and we can adjust"

A side trail is a second ride line: a narrow, winding, technical tread that leaves the main trail at one
point and rejoins it at another. Nothing forces a rider onto it: it is dirt on the ground, a Y at each
end and a brown SIDE TRAIL sign before each Y. Riding onto it is steering onto it.

Code: `src/world/sidetrailplan.js` (pure: the list, the line, the tread, its ledges, rocks, roots,
signs and what lines its edges), thin hooks in `land.js` (the exported wrappers only), `physics.js`
`respawn` and `brush`, `slowplan.js` (the edge boulders as colliders), `groundcover.js` (the rocks,
roots, edge boulders and logs drawn), `forest.js` (the edge trees and bushes), `signs.js` (the SIDE
TRAIL face), `fauna.js` / `passersby.js` (keep off it). Test: `tests/sidetrail.test.mjs`. Tool:
`node tools/where.mjs sidetrail`.

## Why (docpass, 2026-12-12: the owner's intent, what was tried, the reasons for the numbers)

- **The owner's intent**: "I want to add some side trails.  These would be much more technical trails.  Narrower, more drops and rocks and roots.  Real windy.  They could be in spots where it would connect to parts of the main trail.   TO test it try adding one around 873m that goes up the hill and connects to the trail at the top around 1024m.  It is fine if it is only ridable going down versus up.  Try it and we can adjust" (narrower, technical; the test from 873 m to 1024 m); then "for the side trail the trail is good, but there is no reason to stay on it.  There is nothing on the sides.  I think it needs to have things on the side to force you to stay on it." (things on the sides); then destinations, "so if there are reasons to take sidetrails to get the bonus items then you can add them anywhere.  they should be pretty long to get to the reward.  Be fun to take a side trail down to a pond with a bunch of flowers and animals around it and get a new rail guard color.  Things like that.   Maybe another one is taking a long trail into the forrest to find a kids camp of a bunch of cabins, a lake etc.   Another one ends in a weird scene.  One ends at a cave where big foot lives.  One with the bear. etc.  Can have some fun with these!" (long trails to a reward: a find each, +200 on arrival).
- **Why hooked at `land.js`'s wrappers only**: the base world and the main tread stay bit for bit; a side trail's rocks never enter `trailObstacles` (the physics' and the drawing's shared list).
- **Open questions**: in this doc and `docs/next.md` (difficulty, a segment, a checkpoint, friends following).

## What "873 m" and "1024 m" are

The pause screen's build line reads `z 873 m` (`main.js`: `BUILD_TEXT + ' · z ' + Math.round(trailS())`):
the owner's numbers are the trail parameter `s` (= world z), not metres ridden. Both readings were checked:

| reading | bottom | top | what the land does |
| --- | --- | --- | --- |
| metres ridden from the start (the HUD's distance, `trailLength`) | 873 m = z 796 | 1024 m = z 889 | level approach (tread -5.6 m) to the first metres of the climb (+1.5 m): no hill, no top |
| z (the pause screen's `z ... m`) | z 873: the hairpin at the foot of the first mountain (x 42, tread -1.7 m) | z 1024: the level crest (x 60, tread +32.4 m) | the mountain's face: 34 m of climb. The main trail swings out to x -118 and back between the two (about 370 m of trail) |

So the test trail runs up the open face of the mountain of slot 2 (s0 1040) between its first hairpin and
its crest, inside the loop the main trail makes: a short cut straight up, or the fun way down.

## The line

World z is the main trail's parameter, and a side trail's too: its centre line is `x = X(z)` for z from
`a` to `b` (its two junctions, main trail parameters).

- At each end the line is tangent to the main trail (same x, same dx/dz), so each fork is a Y: at `a` the
  side trail carries straight on where the main trail bends; at `b` it sweeps in beside it.
- Between: a cubic through both ends plus `bulge` (how far it swings out, m) plus a weave of two sines
  (`weave` m, `wave` m long, phases from `seed`), faded to nothing at the ends. Tightest bend is checked
  (`radius` in the side trail's stats, `sidetrailplan.js`; `minRadius` in the first cut): the main trail's ordinary bends are 15 m and wider, a side trail's about 4 to 6 m.
- Metres along it (`u`, from `a`) come from a table (0.25 m of z a step): "so many metres along" is
  always `u`, never z (a metre of z is up to three of side trail).

`SIDE_TRAILS` (the list; `setSideTrails(list)` replaces it, `[]` turns them off) holds one record each:

```js
{ a: 872, b: 1024,      // main trail parameters of the two junctions (a < b): all an entry must have
  seed: 7,              // the weave's phases, where the ledges, rocks and roots fall
  half: 0.45,           // half width of the tread (the main trail's is 0.8)
  weave: 5.5, wave: 34, // m: how far it winds either side, and the length of one wind (m of z)
  turn: 0.12,           // how hard it bends off the main trail at each fork (dx/dz per m of z)
  bulge: 0,             // m the middle swings out toward +x
  drops: 7, dropH: [0.35, 0.55],   // ledges, their heights
  rocks: 0.7, roots: 0.4 }         // how full the 2.5 m slots are, the share that are root mats
```

`sideTrailProblems(info)` says why an entry cannot stand where it is (below); the test runs it on every
entry, and `node tools/where.mjs sidetrail` prints each one's numbers.

**The test trail as built** (`where.mjs sidetrail`): z 872 to 1024, 188 m of path against 381 m of main
trail, 34.4 m of climb (18% on average; its steepest 2 m is 65%, over a ledge), tightest bend 3.75 m,
7 ledges, 26 rocks, 9 root mats. It leaves the foot hairpin straight on where the main trail bends
right, winds up the open face about x 35 to 47, and sweeps right on the crest to join the main trail
beside the hairpin sign at z 1022.

## The tread and the ground

- The mouth: at each junction the tread is `MOUTH_HALF` 0.8 m to the side (the main trail's width) and
  narrows to the trail's own `half` between 6 and 18 m of path (`halfAt`), so the fork reads as a Y.
  Rocks and roots keep to the trail's own width.
- Its height `T(u)`: the ground as it lies along the line (the base world's `groundHeight`, without any
  side trail), low-passed over about 5 m of path, so cuts and fills stay small; then ledges are added.
- The ground: `h += (T - h) * w`, `w` 1 across the tread, fading over `SIDE_BLEND` 3.5 m to nothing (a
  bench cut like the main trail's, narrower), times a mask that is 0 within 0.95 m of the main trail's
  centre line and 1 from 3.2 m: **the main tread is never touched**, and since `T` at the ends is the
  main trail's own ground the two meet with no step.
- Width: `out.t` (how far from a tread "as |d| reads on the ordinary trail") is `0.8 + |d| - half`, the
  trail split's own formula. `physics.js` `onTrail` and the terrain's dirt ribbon read `out.t`, so the
  narrow tread rides and paints with no change to either. `out.d` is the side line's on it.
- `dirtDistance` takes the same number less `VEG_CLEAR` 0.3 m: trees, bushes, grass, props, flowers and
  animals keep off the side tread by the rules that keep them off the main one, 0.3 m further out (a
  rider's body is as wide on a narrow tread).
- Hooked at the exported wrappers (`groundHeight`, `surfaceHeight`, `dirtDistance`, `obstacleAt`), as an
  editor section is. The base world (`baseGroundHeight` ..., what every picker reads) never sees a side
  trail, so **nothing else in the world moves because of one**, and beyond `SIDE_REACH` of its line the
  exported world is the base world bit for bit (the test hashes it).

## Technical features (existing mechanisms, denser)

- **Ledges** ("drops"): `drops` of them, 14 m or more from either fork. Going down, the
  tread runs flatter for 9 m, then falls `dropH` within 1.2 m of path; the same shape as the main
  trail's drops (`rawProfile`), smaller and closer together. A ledge is a ramp in the surface, never a
  step (`STEP_MAX` 0.3 m is per physics step; the test walks the surface in 5 cm steps). The terrain mesh
  (1 m vertices) cannot show a 1.2 m fall, so `groundcover.js` lays a short log across the tread just
  below each lip, as it does on the main trail's drops (a look only).
- **Rocks and roots**: the main trail's obstacle records (`type`, `a`, `b`, `h`, `yaw`: `obstacleAt`'s
  dome and root mat), one slot per 2.5 m of path against the main trail's 7 m. A rock hugs one edge (alternate
  edges: a slalom) and leaves at least `CLEAN` 0.42 m of clean tread on the other; a root mat crosses the whole tread, 5 to 8 cm
  high, to be ridden over. None within 8 m of a junction, or from 4 m above a ledge to 3 m below.
  **Never a minefield: a clean line always exists** (tested).
- They are a list of their own (`sideObstacles`), added to `obstacleAt` for the wheel and drawn by
  `groundcover.js`; **not** in `trailObstacles`, which the pickers and the friends read.

## The edges: things on the sides

The owner, after riding the first one (build 115c3eb): "for the side trail the trail is good, but there is no reason to stay on it.  There is nothing on the sides.  I think it needs to have things on the side to force you to stay on it."

It runs up the open face of a mountain (tree density 0 to 0.08 from 60 m along to the top), so the
sides were grass: going off the tread cost nothing. Now both sides are lined, from `EDGE_FROM` 16 m of
path in from each fork (the mouths stay open, as Ys), with what makes leaving the tread a bad idea
(`sidetrailplan.js` "the edges", `edgesOf(t)`):

| | what | where (gap: tread's edge to its surface) | who draws it, what it does |
| --- | --- | --- | --- |
| boulders | r 0.3 to 0.65 by the tread, to 0.9 behind | 0.3 to 0.85 m; behind, 1.9 to 6.5 m; a pair at each ledge's lip 0.3 m off | `groundcover.js` (as a garden's boulder); solid in `slowplan.js` `boulderCollide` / `boulderCollideAbove` (every board's own `BOULDERS`, headless too): faster than `CRASH_ROCK` a fall, cause `rock` |
| trees | aspenA / aspenB by the tread (slim, high crowns), pineC / pineD behind | trunk 0.75 to 1.4 m; behind, 2 to 7.5 m | `forest.js` `_genCell` (after the crowding, as a section's trees); its trunks are its `solids`: `CRASH_TREE`, cause `tree`, and the body hits them (`bodyCollide`) |
| bushes | brush (chest high) / bushB by the tread, bushA behind | leaves 0.12 to 0.45 m; behind, 1.6 to 6.5 m | `forest.js`; soft, but `physics.js` reads `sideBrushDepth` into `brush` as a brush run's: the wheel in them drags (`BRUSH_DRAG`), ploughing in deeper than `BRUSH_DEEP` faster than `BRUSH_CRASH` (15 mph) is a fall, cause `brush`; the leaves' sound plays |
| fallen logs | 2.2 to 4 m long, r 0.13 to 0.2, lying along the tread | 0.4 to 0.95 m | `groundcover.js` (the log scan stretched to the planned size); its chain of circles in `solids` (a body goes over: `tops`) |

Three rows (`EDGE_ROWS`): the one by the tread every 2.3 m of path, one behind every 3.2 m, a looser one
every 5.5 m out to `EDGE_REACH` 10 m, so the open hillside reads as a corridor through thick stuff.
Every record is drawn from a hash of (seed, row, slot, side), never a cell's random numbers, and each
is checked against the TRUE nearest point of the line (`fromTread`: a bend's inside comes nearer than
the offset it was laid at), the main trail (`EDGE_MAIN` 3.2 m from its centre line plus its radius;
trees 0.6 m more), the sign posts, water, cabins, landmarks and the others (`EDGE_GAP` 0.2 m apart).
`edge: 0` on a trail's record lines nothing (the trail as first built); `edge` thins it below 1. Two
side trails at one z are both read (`sideEdgeRocks`, `sideBrushDepth`).

**As built** (the test trail, 188 m of path): 84 boulders (45 per 100 m), 82 trees (44), 70 bushes (37),
10 logs (5); by the tread 43 boulders, 40 trees, 27 bushes. Never more than 10 m of path on either side
without something by the tread (7.8 m and 9.7 m, the longest). A board 1 m off the tread meets a boulder,
trunk, log or the bushes' full drag within 4 m of riding on in 92% of places (0.5 m off: 54%; 1.5 m off:
69%, the rows' gap).

**Nothing forces a speed** (the owner's rule for slow areas: "areas that require slowdown, not force
slowdown"): the tread, its rocks, roots, ledges and clean line are as they were; nothing of an edge is
on it or within its gap. The follower still rides it down at 6, 8 and 10 mph without a fall, among the
edges; at 13 and 17 mph it loses the line and falls. A board steered straight off the tread at 12 mph
falls in most places (tested: at least 60%).

**Nothing else moves.** The edges change no ground, no surface, no tread obstacle, no `rockDistance`
(what keeps a forest tree off a garden's boulder: it rejects candidates before later draws from the
cell's random numbers, so feeding it the edge boulders would have moved trees well outside the
corridor). A forest tree standing in an edge thing is dropped after the crowding (never moved); on the
face there are next to none. The colliders differ from the trail without edges only within the
corridor, and never by the main trail (tested on a grid with `edge: 0`); the main trail's autopilot
through both forks is unchanged (the boulders are every board's, and none is within `EDGE_MAIN`).

**Checked in the browser**: every planned trunk and log circle is in `forest.js`'s and
`groundcover.js`'s cell `solids` with the planned radius (Original's prototypes: `EDGE_TRUNK`), and every
edge boulder in groundcover's copy. The headless tests build the same colliders from `sideEdgeSolids`.

**Cost** (`renderer.info` of one frame with its shadow passes, High, 844 x 390; before -> after):

| view | calls | triangles |
| --- | --- | --- |
| 60 m along, looking up | 234 -> 250 | 1.15 M -> 1.92 M |
| 120 m along | 227 -> 253 | 1.02 M -> 1.66 M |
| from above the face | 227 -> 231 | 1.17 M -> 1.96 M |
| the bottom fork | 236 -> 240 | 1.68 M -> 2.01 M |
| far away (z 1300) | 191 -> 191 | 0.78 M -> 0.78 M |

About what a thick forest stretch of the main trail costs (the chase camera at z 860: 2.1 M). All of it
through the existing instanced systems (forest LODs and impostors, groundcover's rock and log scans);
no new mesh, material or download. Frame rate on the phone was not measured (no GPU here).

**A drop-off beside each ledge** (`BANK`, the trail's `bank` knob): on the side the hillside falls to,
the ground beside the lip drops off from the tread's edge, up to 0.45 m for a 0.45 m ledge (scaled by
its height), falling between 0.3 and 1.6 m past the edge and back up by 3.4 m (inside the bench's
`SIDE_BLEND`: the far world is untouched), over 2.2 to 4.6 m of path either side of the fall. The tread,
its height `T` and its clean line are untouched; the steepest the ground about the trail moves in 20 cm
went from 0.21 to 0.25 m (the test's limit 0.28). Each lip also has a boulder either side, 0.3 m off the
tread. Measured, not seen: on the 1 m terrain mesh the drop-off barely reads in the screenshots. The
downhill view across the valley from the top is now mostly behind trees and bushes.

**Controls** (with `edge: 0`, the same trail with nothing lining it): a board 1 m off the tread meets
something within 4 m in 92% of places (87% something solid, bushes aside), against 0%; a board steered
straight off the tread at 12 mph falls within 3 s in 81% of tries (every 9 m, both sides), against 0%.

**In the game, outside the corridor**: the forest's and groundcover's cell solids over x -32 to 128,
z 800 to 1088, less the planned ones, hash the same as the build before (241 trunks and 574 groundcover
circles more than 12 m from the line); within 12 m, two forest trees are dropped (standing in an edge
thing). The LOD caps are per prototype (High `cap0` 160, Low 80): the most near trees in any view was 33
in all, nowhere near a cap. The edges are the same on every preset (Low's `treeDensity` thins the
forest, not them), so the colliders are too.

## Who rides it

- **The player**: by steering onto it. A fall on it starts again on it (`respawn`: the nearest point of
  the side line, facing the way of travel), not on a main leg 50 m away. The restart moves back
  along the line, off a ledge and its landing (`sideRestart`), so a fall on a ledge is not followed by
  another; within 3 m of the main trail (the forks) the restart is the main trail's.
- **Only on the endless trail**: on the Sidewinder course there are none (`away()` in `sidetrailplan.js`). The
  tutorial's field (x -1429, z 5750) lies 1.3 km off the main trail: no side trail comes within 600 m of it, and they
  stay while it is laid (the world outside the field is the same with it laid: `tutorial.test`; they were switched
  off with it until the pond's trail came within that test's 1.5 km).
- **Friends stay on the main trail.** `buddy.js` rides the main line by `s`; a friend on a 0.9 m tread
  with rocks would need its own line-follower and would block the player. They ride round and the group
  meets again at the far junction (the pump circuit's pattern). While the player is on the side trail,
  `nearestTrail` gives the nearest main leg, so the gap the friends read jumps by the length of the loop
  cut off: they see a player far ahead (going up) or behind (going down) and catch up or wait as they
  already do. Nothing in `buddy.js` changes. Tested: the player up the side trail with two friends,
  nobody falls, the friends never leave the main trail.
  **Superseded 2026-12-10** (the owner: "i was riding and the other riders suddenly appeared in front of me all
  stopped and I crashed into them"): that jump was the bug. Riding the test trail down, at z 950 the nearest leg changed
  and both friends read the player more than `TOO_FAR` (420 m) away, and were both put 5 and 8.5 m "in front" of them,
  standing on the tread. Now `buddy.js` `playerTrail` reads a player on a side trail at the same share of the main trail
  between the junctions as they have ridden of the side trail (a table per trail; eased in over `SIDE_EASE` 20 m from
  each fork and from 3 to 10 m off the main line, where the two run side by side): at most 3.2 m of main trail per 0.5 m
  of side trail, never backwards. `friends.md` "Never stood in your way"; `tests/friendstop.test.mjs`.
- **Traffic and wildlife never on it**: passers-by ride the main line by `s`; animals are not placed
  within 3 m of it.
- **Segments**: read the main trail's `s`, and the side trail cuts 193 m off "Mountain 1" (z 780 to
  1300). So a run on a side trail (more than 3 m from the main tread) voids the open segments
  (`main.js` `stepSegments`, `segments.voidAll()`): no best time by the short cut.
- **Checkpoints**: none of its own. `?z=860` starts 12 m before the bottom fork.

## Rules a side trail must keep (`sideTrailProblems(t)`, tested for every entry)

Clear of water, cabins, landmarks, lookouts and sign posts; never crosses the main trail between its
junctions (at least 6 m from it once 12 m along from either end); tightest bend 3.5 m or wider; grade
along the path within the editor's `SECTION_GRADE_WARN` 1.07 (the owner climbed 18 m over 30 m); only
where the main trail under both junctions is ordinary trail or a mountain's zigzag (no pump track, flow
section, lake, bridge, slow area, steep, rut section or grand hill within reach).

## The editor

A side trail is the base world's, like a grand hill: `secThings` lists each (`the side trail at ...`) so
no sculpt goes through one, and a section's validation is unchanged (the test trail stands on a mountain,
which is never sculpted anyway).

## Cost

One table per side trail (about 600 samples), built the first time anything asks near it. Outside its
bounding box the hook is two comparisons. No new mesh for the tread (the terrain's own), no downloads;
the SIDE TRAIL face is one small canvas, its rocks and roots are instances of the meshes already drawn.

## How it rides (the line follower in the test; the board with tail drag on, rocks and wobble on)

| | result (asserted by `tests/sidetrail.test.mjs` on the built trail) |
| --- | --- |
| down at 6, 8, 10 mph committed (among the edges' trees and logs) | to the bottom fork, no fall: at most 0.35 / 0.27 / 0.20 m off the line (the tread's half is 0.45), 11.9 / 11.4 / 12.0 mph at the most |
| down at 13, 17 mph | the line is lost: a fall, cause `rock` (measured; 17 mph is asserted) |
| up at 9 mph | climbs it |

Measured once on an earlier build (five ledges, smaller rocks; not re-measured): down at 13 mph got down
but left the tread in the bends; up at 5 mph stalled on the first ledge.

**Going down, a rider must commit on the steep stretches; a clean line exists by committing.** The way down
is steep in places (25 to 35 % for long stretches from 20 to 66 m along, ledges to 65 % over 2 m), past the
tail's onset (`tail-drag.md`), and with the tail dragging the stick turns nothing ("Turning with the tail
down"): a tread 0.9 m wide that winds every few metres cannot be held with the tail down. Committing is
the existing way: lean at least as far forward as the face asks (`tailNeed`) and brake no harder than it
allows, so the trailing end just clears the dirt; the turn stays free. The test's rider does exactly that
(`commitFloor` in `tests/sidetrail.test.mjs`) and lets go of the stick if the tail drags anyway.
Measured 2026-12-10 (after the turn lock was merged, nothing in the trail changed):
- holding 6 to 10 mph by braking (the old follower): braked hard below the 65 % ledge 134 m along, the
  tail dragged into the bend under it at 33 % and the lock held the turn: 0.63 m off at 6 mph (grip 0.78),
  at 8 mph stopped short of the bottom 0.72 m off;
- leaning as `tools/tailride.mjs --commit` does (`tailNeed` + 0.1 on any face past 20 %): never scrapes,
  but runs to 13.6 mph and off the 4 m bend 40 m along (0.6 to 0.9 m off);
- committed as above: clean (the table). The window is narrow by design: from 0.06 rad of lean short of
  the touch point to 0.03 past it rides clean; 0.1 past runs to 14 mph and leaves the tread at that bend.
  If by hand it proves too narrow, the smallest change is that stretch (ease the grade from 28 to 46 m
  along, or open the 4 m bend at 40 m), not the lock.

A follower rides the middle of the tread exactly; a hand will not. Expect it to be harder than the table.

## Destinations (2026-12-12)

The owner: "so if there are reasons to take sidetrails to get the bonus items then you can add them anywhere.  they should be pretty long to get to the reward.  Be fun to take a side trail down to a pond with a bunch of flowers and animals around it and get a new rail guard color.  Things like that.   Maybe another one is taking a long trail into the forrest to find a kids camp of a bunch of cabins, a lake etc.   Another one ends in a weird scene.  One ends at a cave where big foot lives.  One with the bear. etc.  Can have some fun with these!"

Five more entries in `SIDE_TRAILS_DEFAULT`, each with a `dest`. Trail 0 (z 872 to 1024) is as it was: its line, tread,
ledges, rocks, edges, signs and world hash are unchanged (checked against `gamefeel` with a hash of the base world, the
game world along every trail with the new z ranges skipped, and every trail list).

| id | junctions (z) | tread | clearing (x, z) | find | `?z=` (the first fork's sign) |
| --- | --- | --- | --- | --- | --- |
| pond | 5670 / 6230 | 688 m, 10 ledges | (-144, 5943), r 17, pond r 7.5 | Lime rail guards | 5660 |
| camp | 7950 / 8710 | 896 m, 14 ledges | (-125, 8351), r 22, lake r 11 | Orange bumpers | 7940 |
| stones | 11910 / 12370 | 601 m, 10 ledges | (158, 12130), r 14 | Graphite rail guards | 11900 |
| bigfoot | 18000 / 18580 | 705 m, 14 ledges | (-145, 18289), r 12 | Forest rail guards | 17990 |
| bear | 20410 / 21050 | 794 m, 10 ledges | (175, 20715), r 15, pool r 3.6 | Red bumpers | 20400 |

**Shape.** Each is ridden DOWN from its first fork (`down: 1`: its ledges fall riding a to b; trail 0's `down: -1`
falls riding b to a, so `down` mirrors the ledge profile, the obstacle clearances, `sideRestart`, the bank, the lip
boulders and groundcover's lip log). The line bulges 100 to 130 m off the main trail (`bulge`), weaving (`weave`,
`wave`); the clearing stands at the bulge's apex (`dest.at` 0.5 of its length), `dest.off` m out from the line on the
side away from the main trail, so it is 90 to 140 m from the main trail, in the trees. No ledge, rock or root within
`DEST_CLEAR` 16 m of path of it. Then on down to the second fork: **no dead end**; the rider is back on the main trail
at b, ahead of where they left. The way out climbs back onto the main trail's bench: over the last `OUT_RAMP` 30 m
the tread leans toward one even ramp (no ledge on it), so Bigfoot's last metres climb 24 %, not 53 % (a cruise stalled
on them). Friends ride the main trail as for trail 0. Junctions: chosen with
`tools/destsearch.mjs <z0> <z1>` (every picker's list kept 30 m clear of a junction, no mushroom field or trip, no
Sidewinder, mountain or great lake on it, `sideTrailProblems` empty, a clearing on gentle dry ground with no boulder,
cabin or landmark in it); tested in `tests/destinations.test.mjs`.

**The clearing** (`sidetrailplan.js` `sideScene`, `sceneGround`): a level pad at the tread's height where the line
passes (full to 0.75 r, blended back to the land by r + 7 m), a dirt path (`SPUR_HALF` 0.55 m, painted as tread) from
the line to the find, a pond basin with a rim where there is one (`sideWater`: land.js's game `waterAt` takes it,
`baseWaterAt` is what the pickers read, so no picker sees it), Bigfoot's knoll (`destplan.js` `sceneRaise`). The forest
and the cover keep out of it (`sceneClear`; the camp and the cave yard are bare, `sceneBare`). What stands in it:
`destplan.js` `sceneLayout(q)`, pure, from a hash of the id (the same on every device and art style): props (drawn by
`world/destinations.js`), boulders, bushes and trees (added to the trail's edges, so groundcover, forest and slowplan
take them as theirs), the camp's cabins (`structures.js` `buildCabin`; collided by `cabinCollide`), colliders
(`SCENE_SOLIDS`, `SCENE_CABINS`: in `BoardSim`'s list in `main.js`, headless the same), the animals and the find.
The edge boulders collide through `slowplan.js` `boulderCollide` / `boulderCollideAbove`, which now read them
beside a boulder garden's or a split's z as well (they were skipped there: the camp's and the bear's trails run 100 m
out beside one: a metre off their tread, 61 % of places met something solid, now 83 to 84 %).
Nothing laid out stands on the tread (`q.onTread`) or the dirt path.

**Getting there**: within 0.8 of the clearing's radius (`sceneAt`), not falling: `Stoke.arrived(id)` pays
`ARRIVE_POINTS` 200 once a ride, toast "Found the pond  +200" (`main.js` `stepStoke`). The side trail's x10 distance is
paid as on trail 0. **The find** (`sideDestFinds`, `finds.js` `addFinds`): at the end of the dirt path; the same-part
SPOTS row nearest it is dropped and the colours shuffled so each stays one find (`stoke.md` "Destinations").

**The signs**: each fork's SIDE TRAIL sign names the place and how far along the tread (`face: 'sidetrail:<id>:<km>'`,
painted lazily in `signs.js`): "SIDE TRAIL / THE POND 0.3 KM / FLOWERS · WILDLIFE".

### The pond
A pond 7.5 m across in the far half of the clearing: 110 flowers in six colours round it (none on the path), reeds at
the edge (the near shore open), lily pads, some in bloom, a log bench; aspens and pines framing the far side. Residents:
three deer across the water, two rabbits in the flowers, two squirrels, a turkey. The find, Lime rail guards, at the
end of the path, on the near shore.

### The kids camp (Camp Wobbly Pines)
Four kids' cabins in an arc facing a fire pit (glowing embers, four log benches), a flagpole with the camp flag, two
picnic tables, a lake 11 m across (1.2 m deep) with a dock and two canoes pulled up beside it, a "CAMP / WOBBLY PINES"
sign on two posts, tall pines all round. Residents: two squirrels, a turkey. The find, Orange bumpers, by the fire.

### The weird scene (the stone circle)
Ten standing stones in a ring (a gap facing the trail is the way in) with three lintels; in the middle a lone green
folding chair faces a onewheel stood on its tail, glowing (emissive rails and a pool of its light: it blooms where bloom
is on); a small sign "WHERE BOARDS / GO TO CHARGE"; fireflies drifting and blinking. No animals. The find, Graphite rail
guards, between the chair and the board.

### Bigfoot's cave
A knoll raised in the clearing's far side, its face steep where the mouth is: a dark arch laid on the face (found by
the ground's own height, so it fits whatever the hill is), a rim of rocks, boulders heaped round it. Eleven big
footprints lead out of the mouth; a yellow "WARNING / BIGFOOT AREA / DO NOT FEED" sign by the path. Bigfoot himself
stands at the mouth's edge, tame (`fauna.js` `_tame`): an idle loop, a glance at a rider within 30 m, never alert,
never running, never in the way (wander 0.5 m). No jump scare, nothing trapping. The find, Forest rail guards, at the
mouth.

### The bear
Berry bushes round the clearing (red and blue berries), a pool 3.6 m across where now and then a fish jumps, a stump, a
"BEAR DEN / GIVE HIM SPACE" sign. The bear ambles among the bushes on the far side, tame as Bigfoot (wander 3.2 m, never
at you). The find, Red bumpers.

### Cost
Built when the camera is within 450 m of a clearing's middle, one at a time over a few frames (`buildScene` is a
generator: `BUDGET` 3 ms a frame, a step being 4 props, a sign, a cabin, a point of the cave's mouth or a merge of
3000 vertices), dropped past 600 m (`destinations.js` `BUILD` / `DROP`); a clearing is 90 m and more off the main
trail behind trees, so it appears in the trees, not in view. Measured (headless Chromium, this machine; median of 5):
the worst frame of a build 1.8 to 6 ms (it was 4 to 22 ms built in one frame). Each is a few merged meshes of plain
colours (the pond 6, 5150 triangles; the camp the most, 12400 with its cabins), one of glowing things, one plane per
sign, the cabins' instanced logs, an instanced mesh of fireflies or fish. `tools/gpucost.cjs --q high --time day
--views 5943,8351` with and without them: at the pond's z no change (out of view), at the camp's +4 draw calls,
+5000 triangles. The trail's own table and edges are made a step a frame from 2600 m ahead
(`sideWarm`), the edges' free-space search through a 4 m spatial hash.

### What cannot be verified here
How long they feel by hand, whether the descent is fun, frame rate on the phone, the glow's look with bloom on a real
GPU, the animals' animation: no GPU, no hands. Screenshots at 844 x 390 (software GL) show each clearing.

## Open questions for the owner

- Too easy or too hard? The knobs are per trail: `half`, `weave` / `wave`, `drops` / `dropH`, `rocks` / `roots`, `edge`
  (and `EDGE_ROWS` for what lines it, how near).
- Should the side trail be a timed segment of its own? Now a run on it only voids the main trail's open segments.
- To ride it DOWN from a start: `?z=1034` is just past the top fork, facing up the trail; turn round
  (or ride switch) and the SIDE TRAIL sign faces you. A "Start at: Side trail" checkpoint is not built.
- The friends ride round. Following the player onto it is possible later (a line follower for `buddy.js`).

## What cannot be verified here

Feel (how hard it is by hand, up or down), frame rate, sound, touch and gamepad: no GPU, no hands.

## Rules that must not break (moved from CLAUDE.md, 2026-12-12)

Must not break: hooked at `land.js`'s exported wrappers only (base world, main tread untouched); its rocks never in `trailObstacles`; a clean line past each.

## Camp obstacles are solid (2026-12-12)

The owner, with a screenshot of the camp's log benches: "I can go through the obstacles in the camp site." The four benches round the fire and the pond's bench had no collider (only the tables, flagpole and stones did). `destplan.js` `bench()` now makes each solid along its 1.8 m length (three circles, 0.34 m, top 0.5 m) and the fire pit a 0.95 m circle. A bench that would lie across the dirt path to the find is left out (`clearOf`), so the way in stays open (the destinations test rides it). Test: `tests/destinations.test.mjs` (last test).

## From CLAUDE.md, Features (moved 2026-12-21, verbatim)

### Side trails
(the owner: "I want to add some side trails.  These would be much more technical trails.  Narrower, more drops and rocks and roots.  Real windy.  They could be in spots where it would connect to parts of the main trail.   TO test it try adding one around 873m that goes up the hill and connects to the trail at the top around 1024m.  It is fine if it is only ridable going down versus up.  Try it and we can adjust") Narrow lines off the main trail; the test: z 872 to 1024. `world/sidetrailplan.js`; `sidetrail.test`.
Then "for the side trail the trail is good, but there is no reason to stay on it.  There is nothing on the sides.  I think it needs to have things on the side to force you to stay on it.": `edgesOf`, `BANK`.
Destinations (2026-12-12: "so if there are reasons to take sidetrails to get the bonus items then you can add them anywhere.  they should be pretty long to get to the reward.  Be fun to take a side trail down to a pond with a bunch of flowers and animals around it and get a new rail guard color.  Things like that.   Maybe another one is taking a long trail into the forrest to find a kids camp of a bunch of cabins, a lake etc.   Another one ends in a weird scene.  One ends at a cave where big foot lives.  One with the bear. etc.  Can have some fun with these!"): pond, kids camp, stone circle, Bigfoot's cave, bear; a find each, +200. `destplan.js`, `destinations.js`; `destinations.test`. Then "I can go through the obstacles in the camp site.": the log benches and fire pit are solid (`bench`, `destplan.js`).
Details: `side-trails.md`.
