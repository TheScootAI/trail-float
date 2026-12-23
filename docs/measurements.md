# Measured costs, by feature

Moved out of `CLAUDE.md` (each feature there points here). All measured in software GL
(SwiftShader) in the cloud container, on the dates the features were built, not on a phone or a GPU;
the early whole-frame budget and the latest figures are in `CLAUDE.md`, "Performance budgets".
To measure: hide the feature's group, draw the same frame again, compare `renderer.info`.

## Sidewinder

- **Cost** (Low, software GL, at 844 x 390). With two friends: trailhead 209 draw calls and
  1.12M triangles, mid-switchbacks 197 and 1.02M, a bermed hairpin 203 and 0.96M, a chute 194 and
  0.94M, the bottom 204 and 0.92M. Solo: 152 and 0.97M, 157 and 0.90M (a mountain: 139 to 176 and
  0.60 to 0.92M). `groundHeight` in Node: 2.6 microseconds in the zone, 1.4 on ordinary trail.

## Warning signs and tutorial signs

- Cost: nothing where no sign is near (a mesh with no instances is not drawn). A sharp
  sign is 4 triangles and a hairpin's 8, plus a 12-triangle post that also goes in the
  shadow map; faces cast no shadow. Measured on Low with three signs about (a mountain):
  5 draw calls more. Hitting a post is a crash (`kind = 'sign'`).

## Landmarks

- **Cost**, measured on Low (software GL, solo) with and without the group: riding past the TV
  compound +5 draw calls and +10.9k triangles (140 calls, 0.54M in all); the tower at 300 m +5
  and +2.0k; a power line +4 and +6.0k; the fire lookout +7 and +4.0k; the water tower with the
  barn and the far tower also in range +9 and +7.2k; the barn +4 and +1.0k; turbines +3 and
  under 1k. `treeDensity` costs 0.36 microseconds a call in Node, up from 0.29 (two record
  lookups); `groundHeight` is unchanged within noise (about 1.0).

## Long steeps

- **Cost** (software GL, at the long steep at s 18335): the strip is 1 draw call and 24k triangles (Low, solo: 170
  calls and 0.74M on the face against 169 and 0.72M with it hidden; High 199 and 1.91M; Low with two
  friends standing at the lip 215 and 0.87M), receives
  shadows and casts none; built within 650 m of z, dropped beyond 800. Building it samples
  `surfaceHeight` 12k times (once per long steep). In Node: `surfaceHeight` in a footprint 3.0 microseconds
  a call against 2.0 (the ruts), `groundHeight` unchanged within noise (1.6 to 2.2 either way); each
  new slot sites its long steep on first touch, about 4 ms. A wipe-out on the face lies on the ruts
  (`ragdoll.js` adds `rutHeight` to its floor).

## Trail traffic

- **Cost** (Low, software GL, measured by hiding `traffic.group` and drawing the same frame): 13
  people and a truck in view at once (hikers 3, kids 5, bikers 2, onewheelers 2, a ranger and his
  truck: more than the director ever puts out) +8 draw calls and +30.7k triangles, half of them
  shadows (15.3k drawn). The logic costs about 60 microseconds a frame in Node with two encounters
  about (`tests/passersby` long ride).

## Wildlife

- **Cost** (Low, software GL, two friends, shadow pass included; measured by hiding
  `wildlife.group` and drawing the same frame again): the first meadow with four animals of
  four species in view, 7 draw calls and 5k triangles; twelve animals of all seven species at
  once (put there by hand: it never happens by itself), 13 draw calls and 24k triangles.
  Nothing when nobody is in view.

## Time of day

- **Cost**: the same draw calls and triangles (179 calls and 0.60M at z 420 on Low, either time);
  the sky shader has one more mix and the water one more. The low sun's long shadows were at
  first cast only by trees within the near LOD ring (72 m on High), and a whole stripe of shadow
  appeared as a tree entered it: the pop-in meter measured single events covering a fifth of the
  screen. Casters are now picked by where their shadow falls, up to `shadowCap` up-sun
  (`docs/features/pop-in.md`), so the sunset forest floor is darker than it was and sunset costs
  more than day (the cost table there). No acne seen at 8.5 degrees with the sunset's bias (-0.0004,
  normal 0.09), checked on flat forest ground on High only: not on a mountain slope, not close
  up on Low.

## Sidewinder: what the GPX says

- **What the GPX says** (`tools/data/sidewinder.json`, 79 points; `node tools/sidewinder_profile.mjs`
  prints this): 1416 m of track, 2149.4 m down to 2058.5 m (90.9 m; the high point is 2153.9 m,
  241 m in), mean grade 6.4%, running north-west (455 m north, 449 m west). Grade per 100 m of
  track: +3.4, +0.5, -0.5, -8.6, -4.7, -4.9, -12.0, -6.7, -8.2, -11.6, -3.1, -3.4, -13.4, -14.5 (%):
  all but level for 300 m, then down, a chute at 600 to 700 m and at 950 to 1000 m (16% over 50 m),
  a level bench at 1050 to 1150 m, and 12 to 20% from 1200 m to the end. 28 turns of 90 degrees
  or more in 11 groups (the points are 18 m apart, so a tight left-right-left is several
  "turns"): one group every 118 m from the first at 143 m to the last at 1363 m. 5393 degrees of
  heading change in all.

## Steep drops: how it rides

- **How it rides** (all of them, `tests/steepdrop.test.mjs`): at 3 and 6 m/s the wheel never leaves the
  ground; from about 8 m/s the lip throws 0.45 to 0.6 s of air that lands on the transition, 4.4 to
  5.2 m/s of impact at 10 m/s and at most 6.1 at 11.2 m/s, 25 mph (`CRASH_IMPACT` is 6.2: it was
  tuned to land, just, when that was flat out); since the board goes to 30 mph, faster is a gamble:
  held at 28 mph to the lip, 8 of 28 drops are wipe-outs, at 30 mph 7 (gently, with `cruise`; with
  full lean held over the lip 6 and 20, the rest of those nosedives on the face). Not retuned:
  the sign says to roll in slow; **a hop off the lip at 10 m/s is a wipe-out on about three in four** (0.8 to 0.9 s
  of air onto the flat).

## Steep drops: checked in the browser

- Checked in the browser with the real colliders (the headless friends have none): at nine drops
  both friends pulled up, stood, rolled in alone and waited 4 to 5 m past the bottom, nobody
  crashed, and no one stood further than 0.93 m from the centre line.

## Long steeps: how it rides

- **Rebuilt steep and long** (the owner: "The long steep is not steep at all"; 2026-11-30, eleven in
  65 km, `tests/longsteep.test.mjs`): held at 3 or 6 m/s the wheel never leaves the ground and
  reaches the bottom at that speed; full brake from 6 m/s at the lip stops 8.7 to 11.2 m down the
  face; let go at the lip it runs away (the hold gives out on the face, `RUT_HOLD`): 7.7 to 9.5 m/s
  at the bottom from 3, 8.3 to 9.6 from 6, 8.1 to 9.7 from 9. Held full lean from 9 m/s: 5 nosedive,
  4 are thrown by the ruts, 2 reach the bottom over 22 mph. A hop at 9 or 11 m/s lands on the face.
- **The first version** (22 to 30 m at 20 to 32 %, nineteen in 65 km): held at 3 or 6 m/s the wheel
  never left the ground; let go at the lip it reached 3.5 to 4.6 m/s at the bottom from 3, 5.2 to
  5.8 from 6, and slowed to 7.0 to 7.4 from 9. Held full lean from 9 m/s it reached about 12.7 m/s
  and nosed over on 5 of the 19.

## Ruts: how they ride

- Crossing (every crossable rut section in 65 km, `tests/ruts.test.mjs`): 7 mph at up to 45 degrees,
  no kick; 10 mph at 20 degrees, kicks up to 0.12 (`RUT_BAIL` 0.2), a rock of a few degrees, never
  thrown; 12 mph at 25 degrees and 20 mph at 15 degrees, thrown at every site. Straight down the
  middle at 25 mph: rocked in most sections, thrown in none; weaving (steer 0.8 at 1.2 s) at 25 mph,
  2 of 34 thrown, at 7 mph none. Redwood changing sides every 1.5 s: 10 mph none, 20 mph 5 of 34
  (15 mph about 4). Followers at `V_RUT` 3.2 m/s: no kick anywhere.
- Cost: a section's strip is 15 to 30k triangles and one draw call within 650 m (the long steep's
  about 30k); building one samples `surfaceHeight` 6 to 13k times. Not measured on a GPU.

## Skills features: how they ride

- **How they ride** (every feature of the 31 km as the test lists them, `tests/skills.test.mjs`): at 3, 5 and 7 m/s,
  on the line and 40% of the way to either edge, all are ridden on, over and off with no fall
  and no wipe-out, the wheel on the timber (at most 0.05 m of float at 5 m/s, 0.05 to 0.13 at 7 over the top of a
  ramp or a hump, 0.1 to 0.3 at 9; the test allows 0.1, 0.2 and, flat out, 0.45); the drop gives
  0.7 m of air and lands at 3.8 to 4.4 m/s (`CRASH_IMPACT` is 6.2; the test allows 5.4); flat out
  nothing is a wipe-out. A hop half way along lands. Coming on askew, or turning off the top,
  is a drop to the ground (under 5 m/s of landing). 2,520 boards sent at them from all round at
  2.5 to 10.5 m/s: none thrown. The wave: a neutral rider entering at 6 m/s leaves over 0.5 m/s
  faster pumping than not. (Measured beside the trail; the same tests pass with them on the tread.)
- **On the tread** (2026-11-29, 34 features in z 0 to 31200): the autopilot (`tests/helpers.mjs`)
  rides every one at 3, 5, 7 and 9 m/s without coming off; the worst distance of its wheel from
  the timber's line was 0.11 m up to 7 m/s and 0.25 m at 9 (a wave; the skinny 0.18, the log
  0.22, against half widths of 0.53, 0.38 and 0.32). At full throttle (10 to 11.8 m/s) it weaves up
  to 0.7 m and comes off or misses 11 of the 34: a drop to the tread, never a wipe-out. With the player riding over each at 8 m/s, two friends ride round every one: none on
  timber, none within 0.12 m of its edge, none crashed. Boards running past alongside at 0.06 m to
  1.2 m from its edge, hands off, 4 to 10 m/s: none thrown, no bank over 0.3 (with the timber in
  the bank samples it was 0.62).

## Time of day: what was checked

- **Checked** in screenshots (software GL, 844 x 390, Low and High): the meadow with friends,
  forest, looking into the sun, the rider close up, the lookout, the great lake's beach, deer,
  fox and bear (passers-by not shot), the impostor band side-on to the sun and toward it (with
  the impostors hidden for comparison: no step in brightness seen), the title screen at 844 x 390 and 874 x 292 (the build id moves to the top right
  under 480 px of height, by day too: the Detail row reaches the bottom right corner), the
  Workshop. **Not checked**: colour on a phone's screen, how the haze balances at distance while
  riding, frame rate. Into the sun on High the bloom still makes a white glare round the disc;
  Low has no bloom and shows the orange disc on the hills.

## Roots across the tread (2026-11-30)

- The owner: "And these models need to be better. It just looks like poop on the ground. Just a log
  would be better than this." The thing was the scanned root mat (Poly Haven `pine_roots_a`) drawn on
  every root obstacle (`land.js` `trailObstacles`, type `root`, e.g. s 25.8). Lighting was fine (with a
  white albedo the same mat lit brightly in sun; not tried in shade): the scan's texture, as its UVs sample it, averages 2.1%
  linear albedo (the dead trunk 3.5%, stumps and rocks 8%) against a pale tread, so a flat, hard-edged
  mat of damp black forest floor sat on dry dirt. Also, the decorative "roots at the edge of the tread"
  needed only `dirtDistance > 0.5`, which is measured from the centre line (the tread's half width is
  0.8), so their centres could lie on the tread where the wheel did not feel them (one did at s 101.6); they now keep 0.3 m off it and lie along the edge.
- Now `groundcover.js` `rootGeometry()`: three lofted, tapering, half-sunk roots in the oak bark the
  trees already downloaded (no new file; `pine_roots_a` is no longer downloaded, though still in
  `props.json` until the props are rebuilt). The main one's top is `o.h` over the centre and follows
  obstacleAt's `h(1 - w^4)` across, diving under the soil past the tread's edge; the bundle is rolled
  and pitched to the ground under its ends. Not a shadow caster (neither was the mat).
- Cost: 972 triangles a root instead of 2,598; same one draw call (High, z 20: 411 calls and 4.765M
  -> 4.762M triangles; Low 362 calls, 1.920M -> 1.917M), two fewer texture downloads (pine_roots_a
  col + nrm, 0.69 MB).
- The dead trunk (`log_a`, the fallen logs and the logs on drop lips and steep-drop lips) gets its
  albedo lifted 1.9 times (`ALBEDO_LIFT`): it sampled 3.5% and read as a black line across the tread.
  A modest change in the screenshots; the scan stays.

## Moved from CLAUDE.md (verbatim)

## Performance budgets (measured in software, not on a GPU)

Per-feature costs (with and without each group) are in `docs/measurements.md`; the old baseline
and its history in `docs/rules.md`. The latest whole frame at `z=420` (time-of-day work): Low 179
draw calls and 0.60M triangles. What blows the budget fastest: anything instanced around the camera
without view culling, full meshes in the shadow map, alpha-tested foliage overdraw, instancing a
scanned mesh over ~1,500 triangles by the hundred, post passes on the multisampled target. To
measure, set `info.autoReset = false`, render, read, then render again with
`renderer.shadowMap.autoUpdate = false` to split colour from shadow.

## What the three.js documentation says that matters here

threejs.org is not reachable from the cloud environment: read the JSDoc in `node_modules/three/src` and
`examples/jsm` (exactly our version). The findings of a review of r187 (shadows, InstancedMesh and
BatchedMesh, `compileAsync`, Standard vs Lambert cost, `alphaToCoverage`, bloom, KTX2, why WebGPU would
be a rewrite) are in `docs/threejs.md`: read it before touching shadows, instancing or materials.

## Brush runs (2026-11-30)

Software GL, solo, `?frames=3`, `renderer.info` reset before the measured frame, 2 s of autopilot at
6 m/s from the given z; "before" is origin/main without the brush runs, "after" this branch. Triangles
include the shadow pass.

| Where | Preset | Before | After |
| --- | --- | --- | --- |
| z 9170 (run 3, its middle) | High | 1.73M, 249 calls | 2.02M, 242 calls |
| z 9170 | Low | 0.76M, 212 | 0.89M, 205 |
| z 2880 (run 1) | High | 1.81M, 246 | 2.17M, 242 |
| z 2880 | Low | 0.76M, 210 | 0.96M, 206 |

The `brush` prototype: LOD0 3.0k triangles, LOD1 0.74k, shadow caster 0.26k. Forest stats at z 9170
High: LOD0 72 instances (all prototypes; 4 before), LOD1 203 (37), shadow casters 652 (135), none
dropped. Pop-in (`tools/popmeter.cjs`, from z 6370 into run 2, changed px per metre, forest stage;
the rest unchanged): Low day 838 (318 before), Low sunset 1070 (366), High day 63 (9); High sunset
not measured (each run takes 10 minutes and more here). Culling check: nothing missing on Low and
High, day and sunset; the brush prototype's shadow casters the fullest buffer at 64 to 71%.

## The budget note that was in CLAUDE.md

Per-feature costs (with and without each group) are in `docs/measurements.md`; the old baseline
and its history in `docs/rules.md`. The latest whole frame at `z=420` (time-of-day work): Low 179
draw calls and 0.60M triangles. What blows the budget fastest: anything instanced around the camera
without view culling, full meshes in the shadow map, alpha-tested foliage overdraw, instancing a
scanned mesh over ~1,500 triangles by the hundred, post passes on the multisampled target. To
measure, set `info.autoReset = false`, render, read, then render again with
`renderer.shadowMap.autoUpdate = false` to split colour from shadow.
