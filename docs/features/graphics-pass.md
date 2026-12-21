# Graphics pass (2026-12-01)

The owner: "Try doing a graphics optimization pass like mentioned above.  And loosening the garden
spacing still feels like it would help.  After that do another code review.  We have over night for
you to work.  Could loosen the tree spacing away from the trail as well if it would help."

"Like mentioned above" was this: the shaders already sway in the wind, the far forest is impostor
billboards and the ground is four blended layers; on a phone the limit is fill rate (pixels shaded a
frame), not triangles; cheap wins are cheaper lighting on far things, cheaper shadows, bloom and shafts
at lower resolution, parallax only near, simpler shaders on far or small things. The aim: a steady 60
fps on High (the owner's iPhone held sideways, 844 x 390 CSS px, pixel ratio 1.5 on High) and, if it
can be had, a playable higher preset. (The boulder gardens were another helper's job.)

**There is no GPU here.** Everything below is a proxy measured in software GL (SwiftShader). Frame
rate on the phone is not measured and cannot be; nothing here says "60 fps".

## Why (docpass, 2026-12-12: the owner's intent, what was tried, the reasons for the numbers)

- **The owner's intent**: "Try doing a graphics optimization pass like mentioned above.  And loosening the garden spacing still feels like it would help.  After that do another code review.  We have over night for you to work.  Could loosen the tree spacing away from the trail as well if it would help."; then "I think you could do a few less trees as well to help with performace.  Performance is fine on High, still unplayable on my iPad at Ultra.  But if we free up some head room then we can add more details to other things as they come up" (`quality.js` `TOUCH`: the iPad at Ultra), "I still think you could cut the amount of the number grass objects in half and it would still look good and increase performance?" (`GRASS_THIN`) and "I went off the trail and see all these trees close together and foliage.  This is where i think we could save triangles by thinning these areas out?  Also there are a bit too many branches that grow over the trail and block the vision.  It is good here and there but there are too many." (`CROWD`, `OVERHANG`). Headroom for more detail later.
- **Rules**: High's look stays; thinning drops a tree, never moves one; sharpness is the last thing given up.
- **Tried or considered and not done**: parallax only near, fewer far terrain layers, cheaper ground shadow taps, culled or thinned foliage cards and more ("Not done, and why" in this doc); the iPad numbers: "Why these and not others (the iPad)".

## How it was measured

- **`tools/gpucost.cjs`** (new): for each of the four phone views of `docs/rules.md` (forest z 120,
  meadow 496, mountain 1040, stream 1558; 3 s of autopilot at 7 m/s, two friends, High, 844 x 390)
  by day and at sunset:
  - draw calls and triangles of the colour pass and the shadow pass (the scene drawn with and without
    the shadow map updating, `renderer.info`), and of the post chain;
  - the forest's counts (LOD0, LOD1, impostors, shadow casters and their triangles);
  - **fragments written per kind of surface**: every material's stencil set to increment on each
    fragment that passes the depth test and is not discarded, one kind at a time, and the stencil
    read back bit by bit. That is the overdraw an immediate-mode GPU shades. Alpha-tested fragments
    that are discarded are shaded too but not counted;
  - the same with the far plane pulled in to where real shadows have faded into the dapple
    (`shadowRadius * 0.95`, 45.6 m on High): near against far;
  - **coverage**: the kind of surface left on top at each pixel (what a tile-based GPU with hidden
    surface removal, like the iPhone's, shades about once; but it cannot remove hidden alpha-tested
    foliage, so for foliage the fragment count is the better guide);
  - the post chain's buffers; `--shadowby` the shadow-pass triangles of each top-level object.
  - SwiftShader time (`ms`): too noisy to rank changes (other jobs ran beside it); not used.
- **`tools/imgdiff.mjs`** (new): two screenshot sets of the same views, mean absolute difference and
  the share of pixels changed by over 10/255. Shots of one build differ run to run (foliage sway,
  animals): the same build twice gave 0.09 to 3.6 mean difference (the forest into the sun the most).
  The views are fixed cameras (`t.view` from 7 m behind the start point at 2.4 m, toward 25 m ahead;
  into the sun from the trail; the mountain's lookout bench; the first meadow's far treeline from 6 m
  up), day and sunset, High, plus Low at z 120 and 496, and the sun views at the phone's 1266 x 585.
  A riding chase camera is not repeatable between loads (the run differs), so it was not used.
- The "before" is commit `ecddb61` (the tip this started from plus the tool) exported to a scratch
  copy and measured from there, so later edits could not leak into it.
- **Texture reads per pixel**, the fill-rate estimate, are the fragment counts times the reads each
  shader does (from reading the shaders; ALU-only work such as the sky's clouds and the dapple's noise
  is left out, which flatters nothing because neither changed):

  | Surface | reads before | reads after | what they are |
  | --- | --- | --- | --- |
  | terrain, near 45.6 m | 19 | 19 | 3 noise, 2 to 3 albedo layers (twice within 16 m: parallax), 2 to 3 normal layers, 5 shadow taps, environment light 4, DFG 1 |
  | terrain, far | 18 | 13 | no parallax; no shadow taps after |
  | leaves, grass cards | 8 | near 4, far 3 | photo 1, shadow 5 -> 1 (far 0), environment 2 |
  | ferns, 3D grass | 9 | near 5, far 4 | as leaves, plus the normal map |
  | bark, rocks, logs | 13 | near 13, far 8 | photo, normal, roughness, shadow 5, environment 4 |
  | impostors | 1 | 1 | the atlas (lit by hand: its noise is ALU) |
  | water | 5 | 5 | |
  | post chain, per screen pixel | 11.0 (+8 into the sun) | 4.5 (+8) | see "The post chain" below |

## What was changed (in the order done; each its own commit)

1. **The post chain** (`post.js`, no visible change). The EffectComposer chain wrote the scene and
   the shafts into a full-size buffer (the "mix" pass), ran three's `UnrealBloomPass` on it, and blended
   the bloom back over that full-size buffer before the grade read it. Now the bloom reads the scene and
   the shafts itself and the grade adds scene + shafts + bloom: two full-size passes (one with a
   read-modify-write blend) are gone. Same levels, kernels and weights as `UnrealBloomPass` (its blur
   materials are reused).
2. **The bloom from a quarter of the screen** (`BLOOM_SKIP` 1; within the screenshots' noise, also at
   the phone's 1266 x 585 into the sun by day and at sunset). Its finest level, half the screen each way,
   was about 5 full screens of texture reads (bright pass, a 7-tap blur each way and the five-texture
   composite at that size) for 15% of the bloom's light. The bright pass now reads four bilinear taps
   of the scene (each thresholded, then averaged: a small bright point keeps its glow) into a quarter
   size buffer, the four coarser levels blur exactly as before, and the dropped level's weight goes to
   the next. `BLOOM_SKIP = 0` puts it back.
3. **No shadow-map taps past the shadow fade** (`env.js` shadow patch; identical maths). Every lit
   fragment took the five PCF taps and then, beyond `shadowRadius * 0.95`, mixed them away into the
   dapple. Now they are skipped there. It saves less than hoped: from the chase camera nearly all the
   terrain on screen is nearer than 45.6 m (the far ground is behind trunks, cards and impostors).
4. **Foliage reads the shadow map once, not five times** (`OW_FOLIAGE_SHADOW`: leaves and bushes,
   grass and flower cards, ferns and 3D grass). One hardware-filtered tap (2 x 2 texels) with the same
   bias and frustum test as `getShadow`. Foliage is the scene's biggest overdraw (leaves 1.1 fragments a
   pixel in the forest, cards 0.55 in a meadow, most of them near), so it is the biggest single saving in
   the scene. Screenshots: within the noise by day; at sunset in the forest 1.07 mean difference against
   0.50 between two runs of one build; side by side at 2x, the crowns could not be told apart.
5. **The forest thinned away from the trail** (`forest.js` `THIN`; the owner offered it). Every tree
   within 22 m of the tread stays; the share kept eases to 78% at 45 m and 60% at 90 m and beyond (a
   smooth ramp, no edge). A hash of where a tree stands decides, after every draw from the cell's
   random numbers, so the trees that stay are the same trees and the near forest is exactly as it was.
   `?thin=0` turns it off (that is how it was measured). See "Thinning" below.
6. **Rocks, stumps and logs cast only where their shadow can be seen** (`groundcover.js`). Every one in
   view out to 140 m went into the shadow pass (an `InstancedMesh` is never culled per instance), and
   their shadows fall where only the dapple is drawn. A second instanced mesh per layer now holds the
   casters whose shadow can reach the disc of real shadows round the camera (`shadowPlan().fade[1]`,
   plus the cell, 2.5 m of prop height at this sun's slope, and the camera's room before the next
   rebuild), as the forest picks its casters. The ground cover was 43% (forest) to 74% (meadow) of the shadow pass.
   (A first try kept every caster within the shadow box's square: the box reaches 325 m along the sun at
   a low sun, so that drew more casters, not fewer.)
7. **Ground cover cells: one a frame, more while under 1.5 ms** (`groundcover.js` `GEN_MS`; it was three
   a frame), except within 60 m (`NEAR_GEN`: after a respawn somewhere not yet seen the near plants
   still fill in three cells a frame, as before). See "CPU" below.

## The post chain

Per pixel of the screen (High on the phone: 1266 x 585), counting a read-modify-write blend as a read:

| pass | before | after |
| --- | --- | --- |
| scene, 4x MSAA, resolved | 1 full-size buffer | the same |
| sun shafts (into the sun only) | 28 taps at half size: 7 | the same |
| mix: scene + shafts into a full-size buffer | 1 to 2 reads, 1 full-size write | gone |
| bloom bright pass | half size: 0.25 | quarter size, 4 taps: 0.25 |
| bloom blur | 5 levels, 7 to 23 taps each way: 5.5 | levels 2 to 5: 2.0 |
| bloom composite | half size, 5 textures: 1.25 | quarter size, 4: 0.25 |
| bloom blended over the full-size buffer | 1 read + 1 read-modify-write | gone |
| grade to the screen | 1 (+6 speed blur) | 2, or 3 into the sun (+6) |
| **total reads** | **11.0** (+8 into the sun) | **4.5** (+8) |
| full-size writes besides the scene | 3 | 1 (the screen) |

`renderer.info` counts 16 post draws before and 12 after.

## Thinning

High, the same views with `?thin=0` and without (after the post and foliage changes, before the rock
casters):

| view | impostors | forest casters | shadow triangles | fragments / px |
| --- | --- | --- | --- | --- |
| day, forest z 120 | 4859 -> 3130 | 403 -> 370 | 0.88M -> 0.85M | 2.00 -> 1.99 |
| day, meadow z 496 | 5472 -> 3738 | 65 -> 62 | 0.37M -> 0.37M | 1.58 -> 1.49 |
| day, stream z 1558 | 5244 -> 3514 | 319 -> 289 | 0.84M -> 0.80M | 2.31 -> 2.25 |
| sunset, forest z 120 | 4859 -> 3129 | 612 -> 520 | 1.09M -> 0.99M | 2.28 -> 2.26 |
| sunset, meadow z 496 | 5472 -> 3738 | 326 -> 278 | 0.66M -> 0.62M | 2.17 -> 2.08 |
| sunset, stream z 1558 | 5206 -> 3513 | 508 -> 460 | 1.03M -> 0.97M | 2.87 -> 2.82 |

A third fewer impostors, but an impostor fragment is one texture read, so the fill saved is small
(most in the open, where the far treeline is impostors: -4 to -6% of fragments). It saves more at
sunset, where up-sun trees far from the trail are shadow casters (-8 to -15%). It also saves CPU: a
cell has fewer trees to bucket on each rebuild.

**What it looks like** (all looked at, `imgdiff` against the frozen baseline): from the trail nothing
looks thin; the treelines across the meadow and from the lookout bench are a little sparser; looking
off the trail into a low sun there are more sun patches and shafts between the trunks in the middle
distance, so that view is a little brighter (mean luma 71 -> 75 of 255). Squirrels live within 4.5 m of the
trail and look for a trunk within 16 m (`nearestTrunk`): their trees are all kept. Low, whose density is already 0.52,
was checked at z 120 and 496: no gaps. **Knob**: `THIN` in `forest.js` (distance, share kept);
`?thin=0` for a comparison.

## Rock, stump and log shadows

`--shadowby` (shadow-pass triangles by top-level object), High:

| view | ground cover before | after | whole shadow pass before | after |
| --- | --- | --- | --- | --- |
| day, meadow z 496 | 0.27M | 0.12M | 0.37M | 0.21M |
| day, forest z 120 | 0.38M | 0.17M | 0.85M (thinned) | 0.63M |
| sunset, forest z 120 | about 0.38M (the thinned total less the forest and riders) | 0.23M | 0.99M (thinned) | 0.84M |

The three riders' shadows are about 51k triangles, the board 7k, the forest the rest.

## CPU

`tools/cpuframe.cjs` and a breakdown of the forest and ground cover (Chromium, this container, other
jobs running: absolute numbers are high; the ranking is what counts). Steady riding at 9 m/s after 20 s
of warm-up, per frame: the simulation (player, two friends, traffic, animals) 0.64 ms, ground cover
0.64 ms of which generating new cells 0.47 ms (16 cells a second at about 2 ms each, up to three in one
frame), terrain tiles 0.44 ms (one tile a frame already), the forest 0.07 ms (its cells 0.03), the
rest under 0.1 ms. The first seconds after a load are dominated by generating the far forest (0.8 ms a
frame, single frames to 300 ms in software).

Changed: ground cover cells one a frame and more only while under 1.5 ms (`GEN_MS`), so a frame no
longer pays for three (cells within 60 m, `NEAR_GEN`, still three). After: ground cover 0.46 ms a frame,
worst frame 20 -> 11 ms; the forest's cells 0.03 -> 0.02 ms (thinned). Not changed: the terrain's one tile a frame, the simulation (it is the game), the
forest (cheap once warm). A phone's CPU is roughly 3 to 5 times slower than this container's.

## Before and after: High

`node tools/gpucost.cjs` from the frozen baseline (`ecddb61`) and from the end of this pass, 844 x 390,
High, two friends, after 3 s of autopilot at 7 m/s. Triangles include the shadow pass's in "shadow
tris"; "fragments/px" is all fragments written per pixel; the reads estimate is the fragment counts,
near and far, times the table above, plus the post chain ("scene" is without the post chain). Sunset's
"other" includes the golden-hour sun fans, which read no textures but are counted at 6 (both sides).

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

In short, on High at these views: **estimated texture reads a pixel -32% to -41%** (the post chain from
11.0 to 4.5; the scene -18% to -25%, most of it the foliage's shadow taps), **shadow-pass triangles -18%
to -43%** (the rock casters, then the thinned forest), **post draw calls 16 -> 12**, colour triangles
-4% to +3%, impostors -32% to -35%. On the phone the same per-pixel numbers apply to 1266 x 585 = 0.74M
pixels (High's pixel ratio 1.5).

## Ultra, and whether a stronger preset is sensible

Ultra (pixel ratio 2, 4096 shadow map, longer ranges), forest and meadow, before and after:

| view | calls (colour+shadow+post) | colour tris | shadow tris | forest casters | impostors | fragments/px | est. texture reads/px |
| --- | --- | --- | --- | --- | --- | --- | --- |
| day z120 | 190+78+16 -> 189+78+12 | 2.86 -> 2.76M | 1.15 -> 0.81M | 542 -> 488 | 6709 -> 4284 | 2.11 -> 2.08 | 33.8 -> 21.5 (-36%; scene 22.8 -> 17.0) |
| day z496 | 159+67+16 -> 155+66+12 | 1.44 -> 1.42M | 0.48 -> 0.26M | 88 -> 81 | 7683 -> 5155 | 1.69 -> 1.59 | 23.5 -> 13.7 (-42%; scene 12.5 -> 9.2) |
| sunset z120 | 193+78+16 -> 194+78+12 | 2.85 -> 2.76M | 1.41 -> 1.06M | 798 -> 662 | 6707 -> 4285 | 2.65 -> 2.63 | 37.1 -> 24.7 (-33%; scene 26.1 -> 20.2) |
| sunset z496 | 162+83+16 -> 158+82+12 | 1.43 -> 1.42M | 0.86 -> 0.63M | 429 -> 362 | 7630 -> 5124 | 2.29 -> 2.19 | 27.0 -> 17.3 (-36%; scene 16.0 -> 12.8) |

Ultra is 1.78 times High's pixels on the phone (1688 x 780 = 1.32M). Per frame, estimated texture
reads: Ultra after 28.3M (forest) and 18.0M (meadow) against High before 24.7M and 17.2M, so **Ultra now
costs about 5% to 15% more fill than High did before this pass**, and Ultra before cost about 1.8 times
High before. On top: Ultra's shadow map has four times High's texels (the shadow pass's fill and its
memory), 30% more colour triangles than High, and about as many shadow triangles as High had before
(0.81M against 0.88M in the forest).

So: if High held 60 fps on the owner's phone with room to spare, Ultra might now be close; if High was
only just holding (the adapt ladder stepping down at times), Ultra will still not hold 60. Nothing
here can tell which. The pixel ratio is the big lever either way: High at 1.25 instead of 1.5 would be
31% fewer pixels for every pass, and the adapt ladder already gives up 8%, 15%, 23% and then 30% of the
resolution when frames are slow. Not changed: the owner judges the look, and "Ultra Lite" was ruled out
("ultra lite is still unplayable.  So no need for it.").

## Screenshots

The fixed views (day and sunset, High: the four places, into the sun in the forest and the meadow, the
lookout bench, the meadow's treeline; Low at z 120 and 496; the sun views at 1266 x 585 too) were taken
from the baseline and after each change (for changes 1 to 4 the five-view subset: forest and meadow by
day, forest at sunset, into the sun at sunset in the forest and the meadow; the whole set for 5 and 6
and at the end) and looked at. Changes 1 to 4, 6 and 7: within the noise of two
runs of one build. Change 5 (thinning): as described above.
All changes together against the baseline (`imgdiff`, mean difference / luminance before -> after): the
forest and stream views 0.9 to 2.5 (luminance within 1 of 255); the meadow 2.7 (146.7 -> 148.6) and the
treeline from 6 m up 2.6 at sunset (114.9 -> 117.1: its left-hand horizon has fewer trees); the lookout
3.1 by day; into the sun in the forest 5.2 by day and 6.5 at sunset (71 -> 75: more sun between the
trunks off the trail); the great lake's far shore and the wooded approach to the first grand hill's lip (added for the thinning; the open face itself was not shot)
0.7 to 2.5, nothing missing. Low at z 120 and 496: 0.2 to 1.8. The four places from the riding chase camera (3 s at 7 m/s, two friends ahead, the view `docs/rules.md` asks for), day and sunset, side by side: the same pictures, the pale tread reading at a glance in all eight (a riding run is not repeatable, so not diffed). The adapt ladder's rungs 1 to 8 (blur,
85% and 70% resolution, shafts, bloom and MSAA off) and Medium (MSAA 2) were drawn with the new post
chain: no console errors, nothing black.

## Pop-in

| run | before | after | after, `?thin=0` |
| --- | --- | --- | --- |
| High, sunset | 94 | 65 | |
| High, day | 62 | 70 | 40 |
| Low, sunset | 327 | 131 | |
| Low, day | 108, 147 | 168, 148 | 28 |

(changed pixels per metre ridden, `tools/popmeter.cjs`, z 663 to 731, 12 s.) **The meter's own spread is
large**: the same baseline build measured 108 and 147 on Low by day, the difference one forest event at
z 719.7 (a tree crossing the LOD band) of 4,600 px in one run and 10,500 in the other; with the trees
unchanged (`?thin=0`) the after build measured 28 and 40. So High by day 62 -> 70 and Low by day are
within that spread; at sunset, where the long shadows made most of the pop, both presets went down
(High 94 -> 65: the forest stage 74 -> 46; Low 327 -> 131: shadow box 146 -> 101, forest 173 -> 22). No
new kind of pop, and no stage but the forest's and the shadow box's moved.

## Other checks

- `tools/cullcheck.cjs`: High at z 400 and Low at z 660, nothing on screen missing from the culled
  buffers. On High at z 400 the five 3D grass layers fill 91% to 98% of their buffers, the same on the
  baseline: not from this pass, but over the 85% the ground cover asks for (a full buffer drops cells).
- `node tools/testsum.mjs`: 476 passed, 0 failed (42 files).

## Not done, and why

- **Parallax only near** (candidate 2): it already is (within 16 m, fading out from 9 m).
- **Fewer terrain layers far away** (3): the layers below 0.4% weight are already skipped, and from the
  chase camera 94% and more of the terrain's fragments are nearer than 45.6 m: a far-only LOD saves
  next to nothing.
- **Cheaper shadow taps on the ground** (one tap beyond 25 m): the ground's shadows are the ones you
  see (the sunset's stripes); harder edges would shimmer while riding, unverifiable here.
- **Foliage cards culled when facing away, card thinning by distance** (4): the cards are two-sided
  by design; the mid LOD already keeps half the cards, 1.38 times the size; leaves already use
  alpha-to-coverage with MSAA. The shadow tap was the cheap win.
- **Updating the shadow map only some frames** (5): `docs/threejs.md` rules it out (the rider's shadow
  would lag at speed, foliage sways in the depth pass). It is already snapped to texels. A second,
  coarser cascade is a rewrite (three's `SunLight` addon). Grass and ferns never cast.
- **Flat lighting on impostors, no dapple far away** (6): an impostor fragment is one texture read;
  its lighting is arithmetic the phone does fast; a per-vertex dapple would lose the pattern.
- **Sky and fog** (7): the clouds' noise runs only on open sky (drawn last, depth-tested), 0 to 25% of
  the screen; fog is a few instructions. Arithmetic, not reads.
- **MSAA and formats** (8): High keeps 4x (the preset asks for it; on a tile-based GPU it is cheap);
  the scene stays half float (the sun and sky go over 1 and feed the shafts and the bloom); there are no
  extra copies left; a depth pre-pass does not help a GPU with hidden surface removal.
- **The shafts at a quarter size**: they run only when looking toward the sun (7 reads a pixel then);
  they are the sunset's look and the owner's favourite; left at half.
- **Environment lighting on the ground and bark** (about 5 reads a pixel): it is part of the look.
- **Pixel ratio** (9): not changed (see above).

## Half the grass (2026-12-02)

The owner: "I still think you could cut the amount of the number grass objects in half and it would still
look good and increase performance?"

**What changed** (`groundcover.js`, `quality.js`, `main.js`). The grass and flower cards (the old
`grass_card` and the Valley meadow cards), the scanned grass clumps (`grass3d`) and the ferns keep the
share `grassKeep` of the preset (High, Medium, Ultra 0.5; Low 0.7) beyond `GRASS_THIN[1]` 7 m of the dirt
(`dirtDistance`, so pump circuits and splits count as dirt), all of them within `GRASS_THIN[0]` 2.2 m, a
smoothstep between. A hash of where the plant stands decides (seed 3301, the burn's is 7718), made in
`clear()` after every check that can refuse a spot, so every draw from the cell's `rng`, `vrng` and `mrng`
happens exactly as before: rocks, stumps, logs, branches, roots and the colliders are bit-identical
(checksummed over 3 x 225 cells), and the plants kept are the same plants in the same places (a dropped
one skips only its `groundHeight`). The kept ones grow by `keep^-GRASS_GROW` (0.6) wide and
`keep^-GRASS_GROW_H` (0.2) tall, exactly 1 where all are kept; the flower cards grow before their overhang
check, so none reaches over the tread. At 0.5 a far card is 1.52 x 1.15, 0.87 of the old card area. Each
plant keeps its rank (position in its cell's list) and so its own draw range: no hard cut. The species
mix of the flower cards is untouched (the hash does not look at the species); the burn's hope flowers are
never thinned. Instance buffer caps are unchanged (they now have room to spare).

**Switches**: `?grass=1` the old amount (bit-identical: same checksums as before the change), `?grass=0.6`
any share; `?grassthin=2.2,7` the ramp; `?grassgrow=0.6,0.2` the growth. The constants are `GRASS_THIN`,
`GRASS_GROW`, `GRASS_GROW_H` in `groundcover.js` and `grassKeep` in `quality.js`.

**What it saves** (`tools/gpucost.cjs`, High, 844 x 390, before = `?grass=1` in the same build):

| view | plant instances drawn | colour tris | card fragments/px | all fragments/px |
| --- | --- | --- | --- | --- |
| day z120 (forest) | 2639 -> 1475 (-44%) | 2.09 -> 1.78M (-15%) | 0.01 -> 0.01 | 1.99 -> 2.03 |
| day z496 (meadow) | 15281 -> 8781 (-43%) | 1.07 -> 0.82M (-23%) | 0.55 -> 0.55 | 1.49 -> 1.50 |
| day z1040 | 15868 -> 8975 (-43%) | 1.01 -> 0.76M (-25%) | 0.62 -> 0.60 | 1.50 -> 1.48 |
| day z1558 (stream) | 14693 -> 8143 (-45%) | 1.00 -> 0.72M (-28%) | 0.25 -> 0.24 | 1.60 -> 1.59 |
| sunset z120 | 2636 -> 1486 (-44%) | 2.09 -> 1.77M (-15%) | 0.01 -> 0.01 | 2.00 -> 2.00 |
| sunset z496 | 15248 -> 8888 (-42%) | 1.06 -> 0.81M (-24%) | 0.55 -> 0.54 | 1.49 -> 1.49 |
| sunset z1040 | 16159 -> 9110 (-44%) | 1.04 -> 0.78M (-26%) | 0.62 -> 0.61 | 1.49 -> 1.47 |
| sunset z1558 | 14736 -> 8163 (-45%) | 1.00 -> 0.71M (-29%) | 0.26 -> 0.25 | 1.60 -> 1.59 |

(plant instances = grass + flower cards + grass clumps + ferns in the visible buffers.) Draw calls and the
shadow pass do not change (the same layers; grass never casts). Low (`grassKeep` 0.7), day: z120 544 ->
397 instances, 0.82 -> 0.78M triangles; z496 3537 -> 2692, 0.49 -> 0.45M, cards 0.22 -> 0.21. Per cell
(225 cells round z496, High) grass cards 67,724 -> 35,432, flower cards 9,524 -> 5,020, clumps 16,600 ->
8,595, ferns 1,462 -> 753 (-48%; the near verge keeps all). A ground cover cell builds in about 1.2 to
1.6 ms in the meadow instead of 1.9 to 2.0 (`_genCell` timed directly, 225 cells, warm, twice each), about
-25%: the dropped plants skip their ground height; the forest's cells (0.2 to 0.5 ms) within the noise.

**The fill does not drop.** The phone's limit is fill (above), and with the kept cards grown to close the
gaps the card fragments are within 0 to 4% of before. The first try grew them less (`keep^-0.4` wide,
`keep^-0.15` tall: 0.73 of the card area) and saved 9% to 20% of the card fragments (0.55 -> 0.50, 0.62
-> 0.56, 0.25 -> 0.20), but the meadows showed brown ground between the tufts. So what half the grass buys
is vertex work (a quarter of the colour triangles in the open), instance uploads and cell builds, not
pixels. On a tile-based phone GPU the vertex and binning work does matter for many small instances, but
nothing here can say how much of a frame that is. `?grassgrow=0.4,0.15` is the fill-saving version to try.

**What it looks like** (fixed cameras, day and sunset, 844 x 390 and 1600 x 740: along the trail in the
meadow z 496, across the meadow from the trail at z 470, from 6 m up over it, the forest z 120, the stream
z 1558, the burn z 2163 and a hope flower in it; Low, Medium and Ultra by day in the meadow and forest; all
looked at, `imgdiff` against `?grass=1`): from the trail, the verge looks the same (it keeps every plant);
the burn and its hope flowers cannot be told apart (mean difference 0 to 2); the forest only by a few
ferns fewer well off the trail (0.3 to 5.3, and 9.1 for the wide day view, most of it sway and light
between the crowns: looked at side by side). Across the meadow, between about 5 and 25 m, the grass reads
as fewer, larger tufts with a little more ground showing; the far field and the treeline are the same
(mean difference 3.3 to 8.9, luminance within 1.1 of 255). Honest verdict: half looks good from the riding camera; looking off the trail across a meadow
you can tell it is sparser if you compare side by side. Keeping 0.6 instead of 0.5 looked almost the same
as 0.5 (the gap is in the middle distance either way), and so did a wider near band (`?grassthin=4,12`);
growing the kept ones more (`0.6` against `0.4`) was what closed the gaps. Low at 0.5 showed bare ground
in its already thin meadows, so it keeps 0.7.

Not verified: frame rate on the phone; how the bigger tufts read in motion.

## Second pass: fewer trees, and Ultra on an iPad (2026-12-01)

The owner: "I think you could do a few less trees as well to help with performace.  Performance is fine
on High, still unplayable on my iPad at Ultra.  But if we free up some head room then we can add more
details to other things as they come up". Then (relayed): the trees to cut are the ones off the trail a
bit, "those could be thinned out and not be noticed I bet"; Ultra runs fine on their MacBook, so the
problem is the iPad only. (The grass and flower cards were halved by another helper in the same round;
not counted here.)

The CLAUDE.md entry of the first pass, shortened to make room for the new quote:

(the owner: "Try doing a graphics optimization pass like mentioned above.  And loosening the garden spacing still feels like it would help.  After that do another code review.  We have over night for you to work.  Could loosen the tree spacing away from the trail as well if it would help.") `post.js` (no composer; bloom from a quarter), `env.js` (no shadow taps past the fade; foliage one tap), `forest.js` `THIN`; `tools/gpucost.cjs`.

### What changed

1. **The forest thinned further off the trail, on every preset** (`forest.js` `THIN_CURVES`,
   `THIN_DEFAULT` 2). Every tree within 22 m of the tread still stays; the share kept now eases to 70%
   at 40 m and 48% at 80 m and beyond (the first pass: 78% at 45 m, 60% from 90 m). The same hash with a
   lower threshold, so the trees kept are a subset of the first pass's and the near forest is exactly as
   it was. A grand hill's and a vista's placed trees are added after the thinning and never thinned.
   `?thin=0` every tree, `?thin=1` the first pass's curve, `?thin=2` (default) this one.
2. **Ultra on a touch screen** (`quality.js` `TOUCH`, `renderRatio`; `main.js` passes
   `navigator.maxTouchPoints > 0`, which an iPad reports although it calls itself a Mac; `?touch=1` /
   `?touch=0` force it). A laptop or desktop keeps Ultra exactly as it was. On a touch screen Ultra:
   - draws at most **2.2M pixels** (`TOUCH.ultra.pixels`), but never under High's ratio 1.5 or above
     the screen's own: an iPad 1180 x 820 at device ratio 2 draws 1779 x 1236 (ratio 1.51) instead of
     2360 x 1640; a bigger iPad (1366 x 1024) draws at 1.5, as High does; a phone held sideways
     (844 x 390, ratio 3) is under the budget and keeps Ultra's ratio 2 (1688 x 780). Recomputed on
     every resize (`resize()` in `main.js`, a rotation);
   - has a **3072 shadow map** (`TOUCH.ultra.shadowSize`), not 4096: 56% of the texels, still 1.24 times
     finer per metre than High's (2048 over 96 m against 3072 over 116 m);
   - reaches **64 m with its ground cover** (`TOUCH.ultra.coverRange`, High's), not 80, with Ultra's
     density 1.3 kept near.
   - The adapt ladder's remembered rung is kept under a new key for Ultra (`tf-rung-ultra-2`): an iPad
     that sank to the bottom on the old recipe starts the new one at the top and finds its own rung.

### Why these and not others (the iPad)

Render sizes, read back from a real `devicePixelRatio` in headless Chromium (touch emulated):

| screen | before | after |
| --- | --- | --- |
| iPad 1180 x 820 at 2, Ultra | 2360 x 1640, 3.87M px | 1779 x 1236, 2.20M px |
| iPad 1180 x 820 at 2, High | 1770 x 1230, 2.18M px | the same |
| laptop 1440 x 900 at 2, Ultra | 2880 x 1800, 5.18M px | the same |
| phone 844 x 390 at 3, Ultra | 1688 x 780, 1.32M px | the same |

Old Ultra on that iPad was 1.78 times High's pixels, each with four MSAA samples in a half-float
target (colour about 124 MB and depth 62 MB, against High's 70 and 35), plus a 4096 shadow map (67 MB at
4 bytes a texel, High's 2048 is 17 MB) that no rung of the adapt ladder touches. Ultra Lite (ratio 1.75,
fewer trees and plants, the same shadow map) was "still unplayable", and the ladder's own floor for Ultra
(70% of ratio 2 = 1.4, no shafts, bloom or MSAA: 1.90M px, fewer than High at full) evidently did not save
it either if it got there, which points at what the ladder cannot shed: the shadow map, the triangles and
the CPU. Hence all three levers. The MacBook draws 5.18M px of Ultra happily, so pixels alone are not
the whole story there; a laptop GPU and CPU are simply stronger.

`tools/gpucost.cjs` (now `--size WxH`), views z 120 (forest) and z 496 (meadow), two friends, 3 s of
autopilot. Before = the tip this pass started from (`c28b5d1`, exported to a scratch copy); after =
this branch, Ultra with `?touch=1`. Fragments a frame = fragments per CSS pixel times the pixels the
iPad really draws (the table above): the proxies run at ratio 1, so the pixel budget shows only there.

Ultra, iPad 1180 x 820:

| view | colour tris | shadow tris | forest casters | impostors | fragments / px | fragments a frame (at the real size) |
| --- | --- | --- | --- | --- | --- | --- |
| day z120 | 2.35 -> 2.16M | 0.81 -> 0.78M | 487 -> 453 | 3459 -> 2791 | 2.10 -> 2.10 | 8.1M -> 4.6M |
| day z496 | 1.24 -> 1.08M | 0.26 -> 0.26M | 80 -> 80 | 4315 -> 3662 | 1.54 -> 1.52 | 6.0M -> 3.3M |
| sunset z120 | 2.35 -> 2.17M | 1.06 -> 0.98M | 662 -> 592 | 3459 -> 2791 | 2.10 -> 2.09 | 8.1M -> 4.6M |
| sunset z496 | 1.20 -> 1.08M | 0.62 -> 0.59M | 360 -> 333 | 4339 -> 3663 | 1.54 -> 1.52 | 6.0M -> 3.3M |

High on the same iPad (2.18M px) for scale: day z120 1.82M colour tris, 0.63M shadow tris, 2.02
fragments / px, 4.4M fragments a frame; meadow 0.89M, 0.21M, 1.46, 3.2M. So on the iPad the new Ultra
shades about 5% more fragments than High and draws about 20% more triangles (its longer LOD ranges,
denser near plants), with a shadow map 2.25 times High's texels instead of 4 times. The post chain (12
draws) scales with the pixels: -43%. Draw calls are unchanged (177 + 77 + 12).

High, phone 844 x 390 (the thinning alone):

| view | colour tris | shadow tris | forest casters | impostors | fragments / px |
| --- | --- | --- | --- | --- | --- |
| day z120 | 2.09 -> 2.08M | 0.63 -> 0.62M | 370 -> 357 | 3130 -> 2568 | 1.99 -> 2.00 |
| day z496 | 1.07 -> 1.08M | 0.21 -> 0.21M | 62 -> 62 | 3738 -> 3174 | 1.49 -> 1.47 |
| sunset z120 | 2.09 -> 2.08M | 0.84 -> 0.80M | 521 -> 479 | 3146 -> 2568 | 2.00 -> 2.00 |
| sunset z496 | 1.06 -> 1.07M | 0.50 -> 0.48M | 280 -> 264 | 3739 -> 3145 | 1.49 -> 1.48 |

Impostors -15% to -18%, LOD1 trees -3% to -8%, sunset shadow casters -6% to -8%, the near forest (LOD0)
unchanged; fragments within noise (an impostor fragment is one texture read). The cut is in the far
forest by design (the owner's "off the trail a bit"), so on High it is small: it frees CPU and shadow
work more than fill.

JavaScript per frame (`tools/cpuframe.cjs`, now `--extra`, z 120, mean / 95th percentile in us; five runs
back to back on a container shared with two other helpers' jobs, so only differences of more than
about 30% mean anything):

| run | total | forest | ground cover |
| --- | --- | --- | --- |
| High | 1773 / 5200 | 255 / 1100 | 535 / 2900 |
| High, `?thin=1` | 1438 / 4600 | 208 / 1000 | 403 / 2300 |
| Ultra (laptop recipe) | 2619 / 9800 | 494 / 2300 | 1156 / 5300 |
| Ultra, `?thin=1` | 2557 / 7900 | 370 / 1600 | 1127 / 4800 |
| Ultra, touch | 1877 / 6100 | 385 / 1500 | 616 / 3600 |

The touch recipe halves Ultra's ground cover work (64 m instead of 80: 1.56 times fewer cells) and its
total comes down to about High's. The thinning's own CPU saving is inside this noise. (The baseline
build, measured earlier while more jobs ran, gave High 2086 / 7600 and Ultra 4609 / 18100, ground cover
566 and 2113: the same ranking.) A tablet's CPU is 3 to 5 times slower than this container's.

### What it looks like

Fixed cameras from the rider's place (7 m behind the start point at 2.4 m, toward 25 m ahead, and the
same turned 63 degrees to the left, off the trail into the forest), High, 844 x 390, `?thin=1` against
the new default on the same build (`imgdiff`; two runs of one build differ by 0.1 to 3.6):

| view | mean difference | pixels changed | luminance |
| --- | --- | --- | --- |
| forest z 120, off the trail, day | 2.21 | 7.4% | 54.5 -> 54.5 |
| forest z 120, off the trail, sunset | 1.88 | 4.0% | 39.7 -> 39.8 |
| meadow z 496, ahead (the far treeline) | 0.79 | 2.1% | 147.1 -> 147.6 |
| burnt forest z 1960, ahead | 1.32 | 3.3% | 106.9 -> 107.3 |

Looked at side by side: off the trail in the forest the two cannot be told apart (the trunks you see are
within 40 m, nearly all kept); the meadow's far treeline and the burnt forest's far bare trunks in the
haze are a touch sparser if you flick between them. Nothing near the trail moved. Ultra at 1180 x 820,
sunset, forest, `?touch=0` against `?touch=1` (the 3072 shadow map, at ratio 1 here): the shadow stripes
on the tread are a hair softer, no acne, no other difference. What the pixel budget looks like on the
iPad (1.51 instead of 2) could not be judged here: it is High's sharpness, which the owner already plays.

## Third pass: crowded trees and branches over the trail (2026-12-02)

The owner, with a photo taken standing a few metres off the trail in a thick stretch (big trunks close
together, fir foliage and bushes filling the view): "I went off the trail and see all these trees close
together and foliage.  This is where i think we could save triangles by thinning these areas out?  Also
there are a bit too many branches that grow over the trail and block the vision.  It is good here and
there but there are too many."

This replaces the first pass's rule "every tree within 22 m of the tread stays": the distance thinning
(`THIN_CURVES`) still keeps them, but the two rules below now take some of those. **It changes High's
look on purpose**: the forest is more open, with more sky and sun between the trees (see "What it looks
like").

### What changed (`forest.js`, `trees.js`, `util.js`, `main.js`)

1. **Crowding** (`CROWD`, `util.js` `crowded`). A cell's trees are now made in two stages:
   `_candidates` draws them from the cell's random numbers with every old rule (water, cabins, signs,
   the distance thinning, the burn, and the overhang below), cached in its own `CellCache` (600 cells;
   it is only read while cells are built); `_genCell` then drops each candidate that a tree of its own
   layer with a higher priority (a hash of where it stands, seed 6151) stands nearer than `k` times
   their mean crown radius (`k` 0.7 for the canopy, `ku` 1.4 for the understory's bushes and
   saplings), judged against the candidates of its cell and the eight round it. One round, no
   iteration, and never against another cell's result: a tree is kept or not whichever cell is built
   first (forest cells are rebuilt after eviction, in any order), and a larger `k` drops a superset
   (`tests/crowd.test.mjs`). Within 6 m of the dirt (`guard`) nothing is crowded out; from 6 to 10 m
   the rule comes in by a hash. Ground heights are taken for the kept trees only. A burnt forest's
   charred trees, a grand hill's and a vista's placed trees and a brush run's bushes are never crowded
   out (the placed ones are added after and take no part).
2. **Branches over the trail** (`OVERHANG`; `trees.js` `lowReach`, how far a prototype's leaves below
   each half metre reach). The cause: canopy trees stand from 0.55 m plus their trunk beyond the
   tread's edge, and the big pines (`pineA`'s leaves reach 10 m out from 0.9 m up; `pineB`, `pineC`
   6.5 to 8 m from 3 m up), oaks and ashes reach far over it. Taking each crown as a disc of 0.8 of
   its furthest low leaf, 39% of the centre line from z 20 to 6000 had leaves below 5 m over it, nine
   in ten of them a pine (an overestimate: the corridor meter below says 17% of the trail ahead was
   hidden). Now a canopy tree or sapling whose leaves below 4.5 m reach (0.8 of their furthest) over
   the centre line (`edge` 0.8 m past the tread's edge) stands only in a stretch where a hash of
   `floor(s / 60)` (the nearest trail point's `s`, seed 4421) is under 0.2: one 60 m stretch of `s` in five
(longer along the trail on a mountain's switchbacks)
   keeps its overhang as before, both sides together, so it comes in runs. Leaves may still reach over
   the tread's edge; aspens (bare up to 6 to 9 m) and bushes are not counted, and charred trees have no
   leaves. Reaching only to the tread's edge (`edge` 0) took a fifth more of the trees within 6 m for
   about the same view (9.8% hidden against 10.4%), so the centre line was kept.
3. Both drop a tree, never move one: a kept tree is bit for bit where it was (rng draws unchanged), and
   its trunk collider (`solids`), the camera's `segmentBlock` and the squirrels' `nearestTrunk` read
   the same list. **`?crowd=0&overhang=0` is the old forest exactly**: a checksum of `xs`, `zs`, `pi`,
   the instance matrices and `solids` over 7 x 225 cells (z 120 to 5200) is the same as commit
   `7c1f2b4`'s (`d41b37df`).

**Switches**: `?crowd=0` (no crowding), `?crowd=0.55` another `k` (`ku` twice it; `?crowd=1` is not
"as before" but a much harder thinning), `?overhang=0` (every
overhang, as before), `?ohtune=4.5,0.8,0.8` (`OVERHANG`'s `h`, `spread`, `edge`). Constants `CROWD`,
`OVERHANG` in `forest.js`.

### Trees (High, 7 x 225 cells round z 120, 496, 1040, 1558, 1960, 3000, 5200, by distance from the dirt)

| m from the dirt | 0-3 | 3-6 | 6-8 | 8-10 | 10-16 | 16-22 | 22-30 | 30-45 | 45-80 | 80+ |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| canopy and saplings, before | 84 | 239 | 167 | 183 | 602 | 623 | 835 | 1204 | 2534 | 10692 |
| overhang only | 49 | 137 | 147 | 169 | 600 | 623 | 835 | 1204 | 2534 | 10692 |
| both (default) | 49 | 137 | 137 | 138 | 390 | 402 | 545 | 816 | 1841 | 8062 |
| bushes, before -> after | 939 -> 939 | 587 -> 587 | 220 -> 217 | 88 -> 84 | 330 -> 311 | 358 -> 317 | 397 -> 368 | 605 -> 559 | 1215 -> 1143 | 5228 -> 4989 |

Trees (trunks) 17,163 -> 12,517 (-27%), bushes 9,967 -> 9,514 (-4.5%), all instances 27,130 -> 22,031
(-19%). From 10 to 45 m the crowding keeps 66% of the trees (at `k` 0.55 about 77%, at 0.85 about 53%:
0.7 was picked from the off-trail shots), beyond 10 m in all 73%. The overhang takes 42% of the trees within 6 m. Bushes cost 2,000
to 7,000 triangles at LOD0 and under 1,600 at LOD1 against 13,000 to 22,000 and 2,500 to 6,700 for a
tree, and the ones near the trail stay, so they were thinned only lightly.

### What it saves

`tools/gpucost.cjs`, High, 844 x 390, two friends, 3 s of autopilot; before = `?crowd=0&overhang=0`
on the same build (the same forest as before this pass, checked above):

| view | colour tris | shadow tris | forest casters | LOD0 / LOD1 trees | impostors | leaf / bark fragments/px | all fragments/px |
| --- | --- | --- | --- | --- | --- | --- | --- |
| day z120 | 1.76 -> 1.33M (-25%) | 0.62 -> 0.45M | 359 -> 222 | 27 / 141 -> 12 / 72 | 2568 -> 2106 | 1.13 / 0.21 -> 0.70 / 0.08 | 2.00 -> 1.61 |
| day z680 | 1.49 -> 1.31M (-12%) | 0.60 -> 0.49M | 313 -> 228 | 23 / 120 -> 17 / 100 | 2759 -> 2224 | 0.87 / 0.11 -> 0.85 / 0.11 | 1.77 -> 1.74 |
| day z1558 | 0.71 -> 0.71M | 0.20 -> 0.20M | 11 -> 11 | 1 / 4 -> 1 / 5 | 2297 -> 1821 | 0.24 -> 0.25 | 1.58 -> 1.58 |
| day z3000 | 1.70 -> 1.23M (-27%) | 0.52 -> 0.40M | 482 -> 369 | 29 / 149 -> 12 / 71 | 3290 -> 2677 | 1.41 / 0.32 -> 1.10 / 0.12 | 2.31 -> 1.89 |
| sunset z120 | 1.76 -> 1.32M (-25%) | 0.80 -> 0.59M | 479 -> 303 | 27 / 141 -> 11 / 70 | 2568 -> 2107 | 1.13 / 0.21 -> 0.70 / 0.08 | 2.00 -> 1.61 |
| sunset z680 | 1.47 -> 1.27M (-13%) | 0.85 -> 0.66M | 448 -> 314 | 23 / 121 -> 17 / 102 | 2758 -> 2229 | 0.87 / 0.11 -> 0.85 / 0.11 | 1.78 -> 1.76 |
| sunset z1558 | 0.72 -> 0.71M | 0.30 -> 0.27M | 62 -> 31 | 1 / 5 -> 1 / 5 | 2298 -> 1821 | 0.24 -> 0.25 | 1.59 -> 1.58 |
| sunset z3000 | 1.70 -> 1.24M (-27%) | 0.96 -> 0.71M (-26%) | 708 -> 524 | 29 / 149 -> 12 / 72 | 3290 -> 2677 | 1.41 / 0.32 -> 1.09 / 0.12 | 2.31 -> 1.89 |

In the forest: colour triangles -12% to -27%, shadow triangles -18% to -28%, the full-mesh trees
(13,000 to 22,000 triangles each) down by a quarter to more than half, and, unlike the earlier passes,
fewer fragments too (leaves and bark -22% to -38% where near trees went: they were large on screen).
The stream (z 1558, open) changes only in its impostors. Draw calls change by a few (fewer prototypes
in view).

### Branches over the trail, measured

`cover.cjs` (a scratch script; the method): fixed cameras at every 150 m from z 100 to 12,000 (75 with
the tread in view), 7 m behind the point at 2.4 m, toward 25 m ahead, at 422 x 195. A magenta
"corridor" mesh is built along the trail: the tread from 3 to 60 m ahead (0.8 m either side of the
centre line) and its two edges up to 3 m high. It is drawn alone (its pixels) and then with the forest
(depth-tested, everything else hidden): the share of its pixels the forest hides is what the trees put
between the rider and the trail ahead.

| | mean hidden | views over 10% hidden | over 25% | over 50% |
| --- | --- | --- | --- | --- |
| before | 16.9% | 40% | 24% | 10.7% |
| overhang only | 10.4% | 31% | 17% | 4.0% |
| both (default) | 9.9% | 31% | 17% | 2.7% |

What still hides the trail: the overhang stretches (one in five, as asked), leaves over the tread's
edge, the brush runs' bushes at the edge, and bends where the trail turns behind trunks.

### What it looks like

Fixed cameras (`t.view`), 844 x 390, High, day and sunset, before = `?crowd=0&overhang=0`: the riding
view (7 m behind the point at 2.4 m, toward 25 m ahead) and the owner's view (standing 4 m off the
trail at 1.7 m, looking 20 m into the forest) at z 120, 680, 3000, 4000 and in the burnt forest at
z 1960; Low at z 120 and 3000 (riding camera); and the riding view with the overhang alone. All looked at.

| view | mean difference | pixels changed | luminance |
| --- | --- | --- | --- |
| riding, day, z 120 / 680 / 3000 / 4000 | 32.3 / 19.0 / 20.9 / 31.3 | 47% to 67% | 55 -> 87, 61 -> 78, 56 -> 75, 55 -> 85 |
| riding, sunset, the same | 21.2 / 18.5 / 19.9 / 19.6 | 41% to 45% | 42 -> 65, 34 -> 53, 39 -> 58, 31 -> 49 |
| riding, overhang alone, day | 25.7 / 9.0 / 12.8 / 17.9 | 25% to 52% | 55 -> 81, 61 -> 68, 56 -> 67, 55 -> 71 |
| off the trail, day | 17.4 / 36.5 / 9.7 / 49.4 | 24% to 80% | 56 -> 71, 47 -> 82, 37 -> 43, 58 -> 107 |
| off the trail, sunset | 15.4 / 35.8 / 5.4 / 25.3 | 14% to 56% | 38 -> 52, 33 -> 70, 20 -> 24, 36 -> 59 |
| burnt forest z 1960, riding / off, day | 4.6 / 10.3 | 14% / 18% | 102 -> 102, 100 -> 108 |
| burnt forest, sunset | 6.4 / 5.2 | 19% / 13% | 90 -> 91, 77 -> 79 |

(Two runs of one build differ by 0.1 to 3.6.) Side by side: from the riding camera the trail ahead is
open where it was a tunnel of low pine boughs (z 120: a big pine's limbs crossed the whole view; now
one bough reaches in from the side, over the edge, not across); the verge is still trees and bushes to
the tread's edge, and the trail reads at a glance in every shot, day and sunset, Low included. Off the
trail the crowded stands are visibly thinner: trunks stand further apart, with more sky and, at sunset,
long sun shafts; that is the owner's ask, but it is an airier forest than before. Standing right in a
thick stand (z 3000, within the 6 m guard) it is still all boughs. The burnt forest keeps its charred
trunks (the small difference is the living trees beside it). `?crowd=0.55` is a gentler middle if the
owner finds it too open.

### Pop-in

`tools/popmeter.cjs`, High, z 663 to 734, 12 s, changed pixels per metre ridden:

| run | `?crowd=0&overhang=0` | default |
| --- | --- | --- |
| High, day | 822 | 138 |
| High, sunset | 2112 | 1520 |

Both builds are dominated by a few single forest events at z 698 to 731 (a tree crossing the LOD band
or a caster near the camera: 21,788 px in the old day run, 45,685 and 51,224 px in the sunset runs),
counted in the forest and forest-shadow stages alike; this meter's spread between runs is that large
(see the first pass's "Pop-in"). No new kind of pop, and no stage but the forest's moved: the thinning
changes which trees exist, not how they come and go. Both builds measure far higher than the first
pass's numbers (sunset 65 then): a different tip (the golden-hour casters came since); not looked into
here.

## Knobs to turn back

- `post.js` `BLOOM_SKIP = 0`: the bloom's finest level back (the structure stays).
- `OW_FOLIAGE_SHADOW`: delete the define in `trees.js` (`makeLeafMaterial`) and `groundcover.js`
  (cards, plants) for five taps again.
- `forest.js` `THIN_CURVES` and `THIN_DEFAULT` (`?thin=0` every tree, `?thin=1` this pass's curve,
  `?thin=2` the second pass's, the default; see "Second pass" below).
- `quality.js` `TOUCH` (Ultra on a touch screen; `?touch=0` / `?touch=1` to force it).
- `forest.js` `CROWD` (`k`, `ku`, `guard`; `?crowd=0`, `?crowd=0.55`) and `OVERHANG` (`h`, `spread`,
  `edge`, `stretch`, `share`; `?overhang=0`, `?ohtune=h,spread,edge`): the third pass.
- `groundcover.js` `GEN_MS`, `NEAR_GEN`; the rock casters' reach is `shadowReach` in `GroundCover.update`.
- Half the grass: `grassKeep` in `quality.js` (1 = the old amount; `?grass=1`), `GRASS_THIN`, `GRASS_GROW`,
  `GRASS_GROW_H` in `groundcover.js` (`?grassthin=`, `?grassgrow=`).

## Not verified

Frame rate, frame time and heat on the owner's phone; how the bloom, the single shadow tap on foliage
and the thinner far forest look in motion on a real screen; the adapt ladder's behaviour after the
change (it should step down less often). Software GL renders the same pictures but its timing says
nothing about a phone's GPU. Third pass: what the fewer triangles buy on the iPad or phone; how the
airier forest and the open trail read in motion (only fixed cameras were looked at).

### As CLAUDE.md had it (moved 2026-12-02, verbatim)

- The owner plays on a phone held sideways (about 844 x 390 CSS px). The game now defaults to **High** everywhere, a phone included
  ("default to high quality not low", 2026-11-29): `pickQuality` falls back to High, and the saved
  preset key is `tf-quality-v2` so an older save of Low is dropped (a pick made from now on is
  kept); `adapt.js` sheds load on a phone that cannot hold it. Ultra Lite was tried and removed ("ultra lite is still unplayable.  So no need for it."). The
  whole title screen must fit that height (`@media (max-height: 480px)` in `index.html`),
  and the pause menu's FPS button is how they can report real frame rates (the readout always starts off, by the owner's request): ask for the readout
  (`60 fps  low  844x390  1.06M tris  155 calls`) when performance comes up.

### As CLAUDE.md had it (moved 2026-12-02, verbatim)

- The owner plays on a phone held sideways (about 844 x 390 CSS px). The game now defaults to **High** everywhere, a phone included
  ("default to high quality not low", 2026-11-29): `pickQuality`, key `tf-quality-v2`; `adapt.js` sheds load. Ultra Lite was tried and removed ("ultra lite is still unplayable.  So no need for it."). The
  whole title screen must fit that height (`@media (max-height: 480px)` in `index.html`),
  and the pause menu's FPS button is how they can report real frame rates (the readout always starts off, by the owner's request): ask for the readout
  (`60 fps  low  844x390  1.06M tris  155 calls`) when performance comes up.

## Origin (moved from CLAUDE.md)

- FPS readout example: `60 fps  low  844x390  1.06M tris  155 calls` (the pause menu's FPS button, off at first, is how the owner reports real frame rates).

Moved from CLAUDE.md 2026-12-03, full text: Must not break: High's look (compare shots, `tools/imgdiff.mjs`); thinning drops a tree, never moves one (both switches off is the old forest, bit for bit); nothing is crowded out within 6 m of the dirt; low leaves over the centre line only in one stretch in five.


Moved from CLAUDE.md 2026-12-03, full text: Must not break: High's look (`tools/imgdiff.mjs`); thinning drops a tree, never moves one (both switches off: the old forest); nothing crowded out within 6 m of the dirt.

## As CLAUDE.md had it before the docs review (2026-12-05, verbatim)

Lines shortened, regrouped or corrected in CLAUDE.md on 2026-12-05 (every owner quote stays there), as they stood.

From "Graphics pass":

```text
(the owner: "Try doing a graphics optimization pass like mentioned above.  And loosening the garden spacing still feels like it would help.  After that do another code review.  We have over night for you to work.  Could loosen the tree spacing away from the trail as well if it would help.") `post.js`, `env.js`, `forest.js` `THIN_CURVES`; `tools/gpucost.cjs`.
Details: `docs/features/graphics-pass.md`.
```

## FPS readout, raw timestamps (2026-12-05)

The owner: "The fos always says 30 when i turn it on in the game.  And it is not true". No bug in the old count was found (`THREE.Timer` r187 returns the real gap between `update(time)` calls; `hud.update` runs once per rAF), but it summed the game's dt, clamped at 0.1 s, and could not tell a real device cap from a bug. `src/fpsmeter.js` now takes the raw `requestAnimationFrame` timestamp (`main.js` `frame(time)`), every half second:

```
58 fps (worst 31 ms)
high  844x390  1.06M tris  155 calls
```

Frames per real second, the slowest frame gap in that half second, `30 Hz pace` when every gap is a steady ~33 ms (the browser or iOS Low Power Mode caps rAF at 30 Hz: the number is then honest), and `N cb/M drawn` if callbacks and drawn frames differ. A gap over 1 s (hidden tab) restarts the window. `tests/fpsmeter.test.mjs`, `tests/hud.test.mjs`. Since 2026-12-21 two more lines under the fps give the CPU ms per frame (world / game / draw) and a CPU-bound or GPU-bound verdict: `webgpu-proto.md` "How to read it". The older example `60 fps  low  844x390 ...` above is the old one-line format.

## Half the grass again (2026-12-17)

The owner, with a screenshot of a grassy slope beside the trail: "it feels like you can really cut down the number of these grass objects by 50% and have the same effect but increase frame rate with less objects to render.  I don't mean in this one spot I mean over the entire map."

`GRASS_NEAR` 0.5: beside the trail (within `GRASS_THIN[0]`) half the grass objects are kept now, not all; far out `grassKeep`
is 0.25 (High, Medium, Ultra; Low 0.35), the ramp between as before. `GRASS_GROW` 0.6 -> 0.45 so the kept clumps grow less
wide (at 0.25 they are 1.9 x 1.3). Rocks, logs and colliders do not move (the hash decides after every draw, as in
"Half the grass"). Switches: `?grass=1&grassnear=1` the amount before this change; `?grassnear=<share>` the near share.
Not measured here (no GPU): the frame-rate gain; the screenshot (software GL) shows the field thinner and covered.

## From CLAUDE.md, Features (moved 2026-12-21, verbatim)

### Graphics pass
(the owner: "Try doing a graphics optimization pass like mentioned above.  And loosening the garden spacing still feels like it would help.  After that do another code review.  We have over night for you to work.  Could loosen the tree spacing away from the trail as well if it would help.") `post.js`, `env.js`, `forest.js` `THIN_CURVES`; `tools/gpucost.cjs`.
Then: "I think you could do a few less trees as well to help with performace.  Performance is fine on High, still unplayable on my iPad at Ultra.  But if we free up some head room then we can add more details to other things as they come up": `quality.js` `TOUCH`. "I still think you could cut the amount of the number grass objects in half and it would still look good and increase performance?": `GRASS_THIN`.
Then (2026-12-02, off the trail in a thick stretch): "I went off the trail and see all these trees close together and foliage.  This is where i think we could save triangles by thinning these areas out?  Also there are a bit too many branches that grow over the trail and block the vision.  It is good here and there but there are too many.": `forest.js` `CROWD` (`?crowd=0`), `OVERHANG` (`?overhang=0`).
Details: `graphics-pass.md`.
