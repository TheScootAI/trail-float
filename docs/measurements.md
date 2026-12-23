# Measured costs, by feature

## Which tests to run

The owner, 2026-12-23: "Do you need to review the testing strategy?  That is a lot of tests!  Don't want to be sitting and waiting for them all to run for every change."

| When | Run | Takes (4 cores, nothing else running) |
| --- | --- | --- |
| each change | `node tools/testsum.mjs <pattern ...>`: the files of what you changed (`steepdrop buddy`) | seconds, a minute or two for the longest |
| going live, once, in the background: it never holds up the link (below) | `node tools/testsum.mjs --quick <pattern ...>`: every file but its slow tests, and the pattern's files whole | about 4 minutes |
| a big change only: a merge of several branches, `land.js` or `physics.js` reworked, a three.js upgrade, or the owner asks | `node tools/testsum.mjs`, in the background | about 16 minutes |

- **Going live is not held up.** The owner: "It is fine to push to main after just testing the change you made." A change goes out
  after its own tests; `--quick` runs beside the build and the publish, and what it finds is fixed in the next push. Wait for it
  only when the change reaches far (`land.js`, `physics.js`, a merge).
- **How it is quick.** `tests/times.json` has how long each file takes and its tests of 2 s and over. `--quick` runs a file of
  up to 15 s whole, and of a longer one leaves out the tests recorded at 5 s and over. It prints how many it left out.
- **A new slow test cannot slip in.** What is not in the table always runs. In `--quick` a test over 15 s (or a file over
  60 s, scaled by how busy the machine is) ends the run with `TOO SLOW FOR --quick` and exit code 1; a file still going after
  180 s is stopped. Make it faster, or run `node tools/testsum.mjs <file> --record` and commit `tests/times.json`: the test is
  then the full run's. A test once recorded slow stays out until its line is deleted (`--record` lists those that got fast).
- **Long files are split.** A file longer than its share is run in parts side by side, by test name; the first part runs every
  test not named to another, so none is lost. So one long loop over every area, mountain or trail is better declared as a test
  for each, or for each part (`inParts`, `tests/helpers.mjs`). A test that fails only when split leans on one before it:
  `--whole` shows it.
- **Measured 2026-12-23.** Everything: 1,029 s before, with sidetrail started first (an estimated 1,330 s in the alphabetical
  order the tool used, and 1,802 s once with renders running beside it), 923 s and 1,224 s now (two runs; the shared
  host ran slower during the second). `--quick`: 247 to 265 s in five runs (1,123 of 1,288 tests).
  In the seven files edited for speed, the same assertions with the same values before and after, by a digest of each. Slowest files now, in core
  seconds of the faster run: sidetrail 454, passersby 220, signpanel 208, slowareas 197, jump 147, taunt 128, pileup 124, steepdrop 116.
- **Where the time goes** (profiled): the world's own functions (`trailX`, `nearestTrail`, `groundHeight`) under physics steps,
  120 a second of ride. Only 10 to 25 % of the calls repeat one just made, so a cache in `land.js` would gain little and could
  serve a stale world after `setCourse` or an edit: not done. What is slow is riding: every place, both ways, at every speed.
  Each file also builds the world's 31 km of lists for itself, 4 to 6 s: one process for several files would save most of
  that, but tests that swap the course, lay an edit or fake a browser could then change another file's answer: not done.

## The test suite and the frame counters (moved from CLAUDE.md, kept verbatim)

| `npm test` | Headless tests (physics, jumping, places, world, mountains, landmarks, berms and pump tracks, the Sidewinder, steep drops, long steeps, ruts, great lakes, wildlife, trail traffic, ragdoll, friends, voices, warning signs, input mapping, load shedding, board style, skills features, brush runs, time of day, health, segment timing, the dev tools, the docs). About 2 minutes (measured 2026-11-29: 132 s; it was 15 s once). |

Since then: the whole suite took 177 to 288 s on 2026-11-30 in a cloud container (515 s with other heavy jobs running beside it); 586 s for 43 files and 487 tests on 2026-12-01 with other sessions' suites running beside it. CLAUDE.md's Quick facts said:

- Run: `npm run dev` (:5173; `bash tools/wt-setup.sh` in a worktree) · test: `node tools/testsum.mjs [pattern]` (whole suite about 2 minutes) · ship: `publish` skill, `node tools/ship.mjs`.

1. `npm test` covers the headless core (physics, land and every trail feature, ragdoll, util,
   friends, wildlife and traffic logic, chatter, presets) and the stick mapping in `input.js`
   (with faked browser globals); about 2 minutes. `node tools/testsum.mjs [pattern]` is the
   cheap way to read it. It cannot see anything visual.

4. `renderer.info.autoReset` is off and `frame()` resets it once per frame, so the
   frame-rate readout (F, or the FPS button in the pause menu) counts the whole frame.
   In `__tf` scripts call `info.reset()` yourself before the frame you measure.

Moved out of `CLAUDE.md` (each feature there points here). All measured in software GL
(SwiftShader) in the cloud container, on the dates the features were built, not on a phone or a GPU;
the early whole-frame budget and the latest figures are in `CLAUDE.md`, "Performance budgets".
To measure: hide the feature's group, draw the same frame again, compare `renderer.info`.

## Measuring tools (moved from the CLAUDE.md Commands table)

(Since 2026-12-23 `npm test` is `node tools/testsum.mjs`, everything, about 16 minutes: "Which tests to run" above.)

| Command | What it does |
| --- | --- |
| `npm run dev` | Vite dev server on :5173 |
| `npm test` | Headless tests, every `tests/*.test.mjs` (coverage: `docs/measurements.md`), about 5 minutes. |
| `npm run build` | Production build into `dist/` (what GitHub Pages serves) |
| more | The artifact build, one screenshot, worktrees, merges, voices, sound levels, pop-in, culling, the GPX: the tool table in `docs/measurements.md` |
| `npm run build:artifact` | Build for the claude.ai artifact: body-only `dist/artifact.html` + `dist/artifact-files.json` |
| `node tools/shot.cjs <url> <out.png> [waitMs] [w] [h] [js]` | Headless screenshot with software GL |
| `bash tools/wt-setup.sh` | In a new worktree: link the main checkout's `node_modules` (none or an empty one otherwise) and print a free dev-server port |
| `node tools/merge_branch.mjs <branch>` | Merge a helper's branch, conflict line ranges, test summary (`merge-branch`) |
| `node tools/voice_add.mjs prompt\|fetch\|build <id>` | New recorded lines from the table in `tools/voices.mjs` (`voices`) |
| `node tools/soundlevel.cjs [url]` | With the dev server running: loudness, brightness, peak and crackle of the mix at five speeds, then each of the wildlife's sounds and the trail traffic's cues (`passers`) over the mix at 7 m/s. The only check on sound there is here |
| `node tools/sidewinder_profile.mjs [--table]` | What the Sierra Sidewinder GPX says (length, grades, turns); `--table` prints the elevation table `src/world/sidewinder.js` carries |
| `node tools/popmeter.cjs [q=high] [time=day] [z=180] [seconds=12] [shots]` | With the dev server running (`POPURL` if not on :5173): pop-in per metre ridden, by what caused it (shadow box, terrain, forest, forest shadow casters, ground cover, places and signs, animals). See `docs/features/pop-in.md`. `fans time=sunset`: pixels changed per metre as the sun fans' sheets move through the scene (they are fixed distances from the camera, which the ride holds still), `docs/features/time-of-day.md` |
| `node tools/fademeter.cjs [q=high] [time=day] [z=380,660] [extra=popfar=0 or drawin=0] [shots]` | With the dev server running (`POPURL`): the fades done in shaders by distance, which the pop meter cannot see (ground cover growing in, each LOD cross-fade, bushes and trees apart), as changed px per metre ridden: each category's fade distances moved 1 m nearer with the camera still (an upper bound). See `docs/features/pop-in.md` "Drawing in" |
| `node tools/cullcheck.cjs [preset] [z]` | With the dev server running: nothing on screen is missing from the culled instance buffers, and none is full |
| `node tools/gpucost.cjs [--q high] [--time day\|sunset\|both] [--views 120,496,1040,1558] [--size 844x390] [--extra touch=1] [--shadowby] [--json F]` | GPU cost proxies per view: draw calls and triangles (colour / shadow / post), forest counts, fragments written and coverage per kind of surface (stencil), near and far of the shadow fade, post buffers; `--shadowby` the shadow-pass triangles by top-level object. Starts its own Vite. `docs/features/graphics-pass.md` |
| `node tools/cpuframe.cjs [--q] [--z] [--seconds] [--extra touch=1] [--base URL] [--draw --w 211 --h 98]` | JavaScript time per frame of each of `present()`'s updates and the simulation (mean, p95, worst); `--draw` adds render submission, draw calls and triangles (software GL: an upper bound, small viewport; `docs/features/webgpu-proto.md` "Baseline") |
| `node tools/shotset.cjs '<views json>' --out DIR` | Many screenshots with one Vite + browser of its own (`playtest`); `--backend webgpu\|fallback\|classic`, printed per shot |
| `node tools/gpuride.cjs [--backend B] [--m 4200]` | What a long ride builds and keeps on any backend: pipelines made inside a frame, shader builds, live geometry, textures and heap (counts, no frame time). `docs/features/webgpu-port.md` |
| `node tools/where.mjs <kind>` | Count, spacing and first positions of a trail feature (`steep`, `pump`, `flow`, `landmark`, `berm`, `skill`, any `trail*` export) |
| `node tools/destsearch.mjs <z0> <z1> [--span ..] [--bulge ..] [--why]` | Where a destination side trail could go: junction pairs, bulges and seeds every rule lets stand (`side-trails.md` "Destinations") |
| `node tools/straights.mjs [--radius R] [--min M]` | The trail's long straights (no bend under R m, default 30, for M m of trail, default 300) and what lies in each: place, held tread, humps, rocks, roots, drops, signs, berms, rise and fall |
| `node tools/ship.mjs` / `--mark-published` / `--push` | Test, build and print the Artifact `files` map of what changed (`publish`) |
| `node tools/imgdiff.mjs <dirA> <dirB> [names] [--out DIR]` | Two screenshot sets of the same views: mean difference, share of pixels changed, luminance; difference pictures |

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

- **Golden hour** (2026-11-30, the sunset made dramatic: `docs/features/time-of-day.md`, "Golden
  hour", has the table). Sunset against the old sunset, software GL: Low 204 calls and 1.342M
  triangles -> 207 and 1.420M in forest (z 700), 179 and 0.634M -> 182 and 0.644M in the open
  (z 420); High 226 and 3.027M -> 230 and 3.158M, 213 and 1.397M -> 215 and 1.502M. Pop-in at
  sunset (z 663 to 709): Low 113 -> 146 px/m, High 37 -> 66. Day: every program's source identical.
  The caster cap is now 1.5 times `shadowCap` at sunset; the fans' overdraw is not in these counts.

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

## The camera in a wipe-out (moved from CLAUDE.md)

    ragdoll's pelvis itself. Measured over 3 s of a fall: the camera's frame-to-frame jerk
    went from 8 mm (173 mm worst) to under 1 mm, its aim from 1.15 degrees worst to 0.08.

## Grand hills (2026-12-01)

Software GL, High, 844 x 390, `renderer.info` after `info.reset()`; before = the same positions with no hills
(`docs/features/grand-hills.md` has the ride figures):

| View | Draw calls before / after | Triangles before / after |
| --- | --- | --- |
| hill 1, chase camera 50 m down the face | 188 / 168 | 1.39M / 1.30M |
| hill 1, from the crest | 181 / 159 | 1.46M / 1.26M |
| hill 1, from the foot looking up | 195 / 169 | 2.95M / 1.38M |
| hill 2, chase camera 35 m down the face | 187 / 169 | 1.37M / 1.28M |

A hill's rut strip is 7 pieces of about 9k triangles (`ruts.js` `HILL_CHUNK`), culled one by one.
`tests/grandhill.test.mjs` takes about 40 s.

## Long bridges (2026-12-01)

High, 844 x 390, chase camera at 7 m/s, `renderer.info` after `info.reset()`, the first long bridge (deck s 18613 to 18827),
against the same z on the commit before it (an ordinary river there, its 7 m bridge at 18692):

| where (z) | before: calls / triangles | after: calls / triangles |
| --- | --- | --- |
| 18570, 43 m before the deck | 268 / 2.11M | 244 / 1.65M |
| 18660, on the deck | 269 / 2.43M | 175 / 0.38M |
| 18708, mid-deck | 259 / 2.09M | 175 / 0.37M |
| 18812, the deck's far end | 262 / 2.93M | 260 / 1.70M |

The river takes the forest's place, so the bridge is far cheaper than the woods were. Its own cost: about
2600 boxes (planks, stringers, kerbs, 2 x 55 posts, caps, ties, rails), about 31k triangles in 5 pieces of
about 48 m (one draw each, culled by piece, shadows by piece); the water one sheet of 34k to 42k triangles
(`water.js` `sheetRect`, built in about 13 ms) instead of about 160 cells of 32 m. `bridgeOf` takes about
120 ms once per long bridge (55 ms for an ordinary one), about 1 km before it.


## Graphics pass (2026-12-01)

`tools/gpucost.cjs`, High, 844 x 390, two friends, 3 s of autopilot at 7 m/s; before = `ecddb61` (the tip
the pass started from), after = the end of the pass. Method, the per-surface texture reads and every
change: `docs/features/graphics-pass.md`.

| view | calls (colour+shadow+post) | colour tris | shadow tris | forest casters | impostors | fragments/px | est. texture reads/px |
| --- | --- | --- | --- | --- | --- | --- | --- |
| day z120 | 184+78+16 -> 184+78+12 | 2.12 -> 2.09M | 0.88 -> 0.63M | 401 -> 370 | 4827 -> 3146 | 1.99 -> 2.00 | 33.4 -> 21.6 (-35%; scene 22.4 -> 17.1) |
| day z496 | 152+62+16 -> 153+61+12 | 1.07 -> 1.06M | 0.37 -> 0.21M | 65 -> 62 | 5472 -> 3739 | 1.57 -> 1.49 | 23.2 -> 14.0 (-40%; scene 12.2 -> 9.5) |
| day z1040 | 169+74+16 -> 167+71+12 | 1.08 -> 1.04M | 0.37 -> 0.21M | 68 -> 57 | 4784 -> 3277 | 1.64 -> 1.64 | 23.1 -> 13.6 (-41%; scene 12.1 -> 9.1) |
| day z1558 | 190+79+16 -> 190+79+12 | 1.64 -> 1.59M | 0.84 -> 0.60M | 319 -> 289 | 5244 -> 3535 | 2.31 -> 2.25 | 34.3 -> 22.4 (-35%; scene 23.3 -> 17.9) |
| sunset z120 | 189+78+16 -> 188+78+12 | 2.11 -> 2.09M | 1.09 -> 0.84M | 612 -> 521 | 4859 -> 3146 | 2.29 -> 2.28 | 35.1 -> 23.3 (-34%; scene 24.1 -> 18.8) |
| sunset z496 | 156+83+16 -> 159+82+12 | 1.07 -> 1.07M | 0.66 -> 0.50M | 326 -> 279 | 5472 -> 3738 | 2.17 -> 2.08 | 26.8 -> 17.5 (-35%; scene 15.8 -> 13.0) |
| sunset z1040 | 172+78+16 -> 173+77+12 | 1.05 -> 1.08M | 0.43 -> 0.29M | 125 -> 100 | 4784 -> 3272 | 2.46 -> 2.44 | 28.0 -> 18.4 (-34%; scene 17.0 -> 13.9) |
| sunset z1558 | 194+79+16 -> 194+79+12 | 1.65 -> 1.60M | 1.03 -> 0.84M | 508 -> 461 | 5206 -> 3514 | 2.87 -> 2.82 | 37.6 -> 25.8 (-32%; scene 26.6 -> 21.3) |

Ultra (forest and meadow): estimated reads a pixel -33% to -42%, shadow triangles 1.15M -> 0.81M (forest,
day) and 0.48M -> 0.26M (meadow); on the phone's pixels Ultra now costs about 5% to 15% more fill than
High did before. Shadow-pass triangles by object (`--shadowby`, High, day): the three riders about 51k,
the board 7k; the ground cover's rocks, stumps and logs were 0.27M (meadow) and 0.38M (forest) and are
0.12M and 0.17M. JavaScript per frame at 9 m/s after warm-up (busy container): the simulation 0.45 to
0.64 ms, ground cover 0.46 to 0.64 ms (cell generation the most of it; worst frame 20 -> 11 ms after
the one-a-frame budget), terrain tiles 0.35 to 0.44 ms, forest 0.05 to 0.07 ms.
Pop-in (`tools/popmeter.cjs`, z 663 to 731, changed px per metre ridden): High sunset 94 -> 65, High day
62 -> 70 (40 with `?thin=0`), Low sunset 327 -> 131, Low day 108 and 147 -> 168 and 148 (two runs each; the
meter's spread is one LOD event of 4,600 to 10,500 px; `docs/features/pop-in.md`).

Half the grass (2026-12-02; `grassKeep` 0.5, Low 0.7; `docs/features/graphics-pass.md` "Half the grass"):
`tools/gpucost.cjs`, High, before = `?grass=1`: plant instances drawn (grass, flower cards, clumps,
ferns) -42% to -45% (meadow z496 15,281 -> 8,781; forest z120 2,639 -> 1,475), colour triangles -15%
(forest) to -29% (stream: 1.00 -> 0.71M; meadow 1.07 -> 0.82M), draw calls and shadow pass unchanged,
card fragments 0% to -4% (0.55 -> 0.55 a pixel in the meadow: the kept cards grow to close the gaps; the
less-grown first try saved 9% to 20% and showed ground between the tufts). Low z496 3,537 -> 2,692
instances. A meadow ground cover cell builds in 1.2 to 1.6 ms instead of 1.9 to 2.0 (`_genCell` timed
directly); forest cells within the noise.

## Graphics pass, second round: fewer trees, Ultra on an iPad (2026-12-01)

`docs/features/graphics-pass.md` ("Second pass"). The forest's far thinning (`THIN_CURVES` 2: 70% kept
at 40 m, 48% from 80 m), High 844 x 390, against `?thin=1`: impostors -15% to -18%, LOD1 -3% to -8%,
sunset shadow casters -6% to -8%, shadow triangles 0.84 -> 0.80M (forest, sunset), fragments per pixel
unchanged within noise. Ultra on a touch screen (`quality.js` `TOUCH`), iPad 1180 x 820 at ratio 2:
render 2360 x 1640 -> 1779 x 1236 (3.87M -> 2.20M px; High 2.18M), fragments a frame 8.1M -> 4.6M
(forest) and 6.0M -> 3.3M (meadow) against High's 4.4M and 3.2M, colour triangles 2.35 -> 2.16M (High
1.82M), shadow triangles 1.06 -> 0.98M at sunset, shadow map 4096 -> 3072, ground cover JavaScript about
1.2 -> 0.6 ms a frame (High 0.5; busy container). A laptop's Ultra (1440 x 900 at 2: 5.18M px) is
unchanged.

## Graphics pass, third round: crowded trees, branches over the trail (2026-12-02)

`docs/features/graphics-pass.md` ("Third pass"; `forest.js` `CROWD`, `OVERHANG`). High 844 x 390,
against `?crowd=0&overhang=0`: trees 17,163 -> 12,517 and bushes 9,967 -> 9,514 over 7 x 225 cells;
colour triangles in the forest -12% to -27% (z 120 1.76 -> 1.33M, z 3000 1.70 -> 1.23M), shadow
triangles -18% to -28%, LOD0 trees 27 -> 12 and 29 -> 12, fragments per pixel 2.00 -> 1.61 and 2.31 ->
1.89; the trail ahead hidden by the forest (75 fixed riding cameras) 16.9% -> 9.9% on average, views
over half hidden 10.7% -> 2.7%.

`tools/battery_range.mjs`: battery range of the autopilot (moved from the CLAUDE.md Layout tree to save space).
