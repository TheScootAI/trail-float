# Clear Light (Original's light and ground pass)

Then the owner, comparing baseline | Clear Light | Forest Light: "combine mine with Codex's lupines and horizon". So this
branch keeps Clear Light's light, ground, rider light and flower handling, and takes Codex's lupines and far-range
horizon in place of its own procedural ranges (credit: Codex, Forest Light c0712c4; assets and Blender scripts copied as
they are). Codex's contact shading, ground and rider shaders, daylight numbers, cloud edges and 0.59 card scale are not used.

The owner: "I wanted you to learn from what codex did and then apply it to the default art style so we can compare
what you did to what codex did." Codex's pass is Forest Light (`.claude/skills/trail-float-art/`, commit c0712c4). This one
is a separate pass written after studying it, on branch `claudelight`.

Aim (the skill's art direction): the rider sees the next turn before the scenery; the trail leads the eye from the
wheel to the bend through sun and shade; near things have weight; far forms lose contrast.

## Switch, scope, A/B

- `styles.js` `CLEAR_LIGHT`: true only for style `default` (Original). `?clearlight=0` turns it off for that load.
  Off, neither `ranges.webp` nor `lupine.json` is requested and the sky has the three old sine outlines.
  In Node it is off unless `CLEARLIGHT=1`, so `tests/original-shader.test.mjs` keeps hashing the untouched text.
- Every line it adds sits behind `CLEAR_LIGHT ? ... : ''` (or an `if`): with the flag off, Original's shader
  text is byte for byte the old text (hash unchanged; the sky dome text, which that test does not hash, was compared
  against the parent commit: identical). The other styles never see it because the flag is false there.
- No placement, collider, physics, camera, spawn or saved setting is touched. Instance matrices, instance colours,
  collider probes (`collide` over 260 x 80 m) and spawn position hash identical flag on and off at z 0 and z 496.
- `tests/clearlight.test.mjs` pins the flag-on shader hash and the sky text both ways, and checks Codex's two assets (refresh with
  `CLEARLIGHT=1 node tests/original-shader.test.mjs --dump`) and checks that the overlay changes only light and colour fields.

## What changed, by area

| Area | Code | Change |
| --- | --- | --- |
| Light | `timeofday.js` `CLEAR` (laid over the shared preset by `styled`; the presets keep their numbers) | Day: sun [1, 0.85, 0.64] at 5.1 (was [1, 0.9, 0.74] at 4.2), fill 1.62 (was 1.9) cooler sky [0.44, 0.61, 0.86], deeper blue air (fog [0.44, 0.58, 0.68], zenith [0.09, 0.27, 0.66]), a gentle split-tone grade [cool shade, warm light, sat 1.1, contrast 0.07]. Sunset: a little more cool fill (1.75, [0.34, 0.42, 0.8]) and a slightly softer grade. Sun direction, shadows, headlight untouched. |
| Ground | `terrain.js` (after the worn centre) | The tread warmer (x [1.08, 0.97, 0.82]) with a packed core that wanders inside the ribbon (two noise reads already taken) warmer still and 30% smoother in its normal; the floor off the tread cooler (litter x [0.76, 0.84, 0.78], grass x [0.78, 1.04, 0.68]); a broken damp band on the shoulder; a soft pool of occlusion under the board (deck 0.62 x 0.24 m ellipse, 38% at most, gone by 0.5 m of air). Separation by hue, not by a drawn line. |
| Rider | `skin.js` `riderSkyLight` | Cool sky fill on faces turned up, warm bounce on faces turned down, scaled by the material's own colour (the jacket stays black, its folds show), plus a faint sky sheen on upper edges at grazing view. No outline, textures untouched. |
| Flowers | `groundcover.js` `PETAL_KNEE` (atlas flower cards only) | A soft knee on albedo: above 0.42 a petal's brightest channel rises at a third of the rate. Whites drop the most (no bloom smear), coloured petals keep their hue, leaves untouched. Codex scaled the whole card by 0.59. |
| Plants | `groundcover.js` `propMaterial` (ferns, 3D grass) | Darker at the root: the first 30 cm of a frond down to 0.58 of its colour, so a fern sits in the ground. |
| Horizon | `env.js` `CLEAR_RELIEF`, `CLEAR_CRAGS` (page sky only: `alpine = CLEAR_LIGHT && !paper && !kit`, so the trip's paper sky keeps its own) | **Codex's** (Forest Light, c0712c4). The far range is a 4096 x 192 strip baked in Blender (`tools/ranges.py` -> `public/assets/ranges.webp`: R relief, G snow, B depth into the range, A silhouette), sampled by bearing (`az / 2pi + 0.146`, repeated) and elevation (`h / 0.255`), with `textureGrad` gradients taken from the continuous view direction so the mip choice draws no seam where `atan` wraps. It is coloured at run time from this branch's `ranges`, `clouds` and `sun` (Clear Light's numbers), so day and sunset share one download. In front of it the old middle and near sine ranges (loop from `i = 1`) made craggy with integer harmonics (join at the wrap). `tRanges` starts as a 1 x 1 clear texel: until, or if never, the strip loads there is no far range and the rest of the sky is unchanged. Clear Light's own procedural ranges (`CLEAR_RANGES`, `OW_SKY_LITE`) are gone. |
| Lupines | `groundcover.js` `addLupines`, the `bloom` block in `_genCell`; `main.js` `lupinesDone` | **Codex's**. One Blender clump of two painted spikes (`tools/lupine.py` -> `public/assets/props/lupine.json`, 532 triangles) on one instanced layer: (since 2026-12-23 at most 256 within `min(100, coverRange x 1.3)` m: `pop-in.md` "Coloured things first"; before:) at most 128 clumps within `min(28, coverRange x 0.43)` m (28 on Ultra, 27.5 on High and touch Ultra, 22.4 on Medium, 17.2 on Low; Low's cover density 0.4 also makes fewer). The vertex-colour plant shader (`toonCoverMaterial('plant')`): wind, the board's wake, distance fade. Up to 3 colonies a cell on the shoulder (1.48 to 3.13 m off the centre line) from their own stream (`hash2i(cx, cz, 7821)`), through the same `clear()` as grass (tread, water, signs, cabins, landmarks, skills, brush, boulders, clearings, grass thinning) and the burn / trip hashes; none on a Sidewinder hillside (`granite`), none in the tutorial (`!TUTORIAL` in main, `!field` in the cell). Fetched after boot, never awaited by the ride (only `?frames=` screenshots wait); a failed fetch leaves no lupines. |

## Costs

- Draw calls (`renderer.info`, one `renderer.render(scene, camera)` call, flag off / on): meadow by day (z 496, High) 143 / 144;
  forest at sunset (z 120, High) 186 / 187; phone Low touch (z 496) 146 / 147; phone High touch 149 / 150. The +1 is the lupine
  layer (built without a shadow mesh). Programs +2, textures +2 (the strip and the clear texel), geometries +1. Triangles: 532 a
  clump, 5 to 13 clumps in those views (+2.7k to +6.9k), 68k at the 128 cap.
- Download: `ranges.webp` 179 KiB (4096 x 192 RGBA, about 3 MiB decoded, plus mips about 4 MiB), `lupine.json` 14 KiB. Both
  only with the flag on; never in other styles.
- Sky pixels: one `textureGrad` read where the old desktop path read 17 to 38 value-noise taps (11 with `OW_SKY_LITE`), plus
  two sine ranges: by count of operations (not measured on a GPU) cheaper than Clear Light's procedural ranges on every
  preset, so `OW_SKY_LITE` was dropped.
- Terrain, rider, plants: unchanged from Clear Light (terrain about 15 more ALU ops a pixel, a branch near the board).
- Phone: lupines on Low reach 17 m at 0.4 density (5 clumps in the phone meadow view); no extra cap was needed. Frame rate
  on a real phone is not measured (no GPU here).

## Identical placement

Instance matrices and colours of every cover and forest layer except `lupine`, collider probes (`collide` over 260 x 80 m)
and spawn hash the same flag off / flag on, and the same as at 032c42a (before lupines): z 0 `81b8b227` (2696 collider hits),
z 496 `1f0c5c33` (1364). Flag off, the sky text hashes to the pre-Clear-Light text (`tests/clearlight.test.mjs` pins both,
`env.js` `skyText()`); `tests/original-shader.test.mjs` is unchanged and the flag-on fingerprint (`CLEAR`) did not move (the
sky and the lupine material are outside it).

## Proven, and not

Screenshots (software GL, `tools/shotset.cjs`) of the six views in `.claude/skills/trail-float-art/references/views.json`
plus four bearings by day and at sunset, a high view across the bearing wrap and across the strip's own edge (no seam),
the sun at sunset above the far range, the meadow with both optional downloads missing (sky fine, no far range, no lupines),
and lupines close up: before / after / Forest Light. Not verifiable here: frame rate, a real phone
GPU, controller, motion in a real ride (shimmer was judged on stills only). The `phone-ride` autopilot ends in one of two
positions from run to run with the flag on or off alike (frame timing), so it is not evidence either way.

## Second look pass: plants, stones, HUD (`LOOK2`)

On top of Clear Light, Original only, both renderers (`src/world/groundcover.js` and its TSL twin `src/gpu/cover.js`).
`?look=0` is the look before; `?look=0` and the other art styles load the old files and build the old shader text.

- **Ferns and grass clumps are cut out.** Poly Haven ships a plant's cut-out as a separate **Alpha** map that its glTF download
  leaves out, so ferns were solid slabs and the grass's seed heads black cards. `tools/build_props.mjs` (`CUTS`; `--cuts` for
  only these) writes `<id>_cut.webp`: the photo with that map as alpha and the leaf's colour bled outward under it (the grass
  photo fades to black with its alpha, which is undone first). `props.json` names it as `cut`; `loadProps` takes it INSTEAD of
  `_col.webp`, which is untouched. Cut at `PLANT_CUT` 0.45. In the smaller mips the alpha is raised by `1 + CUT_GROW x mip^2`
  (fitted on the parts of the photos the meshes use: the share kept at mip 4 was 60% of mip 0's for the grass, the fern needs
  nothing); with MSAA the edge is alpha to coverage, moved out half a pixel so a frond keeps its width.
- The grass clump's albedo x1.8 (`ALBEDO_LIFT`): 2.5 times darker than the grass cards it stands among, it read as dark weeds.
- **Ferns and grass cast no shadow** (`PROP_KINDS`: no `shadow`), so there is no shadow pass to cut out.
- **Scattered rocks are bedded**: turned to the slope, 22% of their height deeper (`ROCK_BED`; more on a hump). One with a collider
  is stretched by what it sank, so it still reaches the `tops` the physics uses: `solids` and `tops` are bit for bit the same
  (`tests/lookplants.test.mjs`). Rocks on the tread, berm and garden boulders and slabs are fitted to the physics: untouched.
- **Rocks, stumps and logs cast from their sunny side** (`shadowSide`): three's default draws the far side, which lies on the
  ground, and the shadow bias (about 13 cm) lit a strip along the foot, so a stone stood clear of its own shadow.
- **HUD**: `.meta` and "MPH" are solid with a dark edge and halo (`index.html` `html[data-look]`, set by `main.js`); no layout change.
- Cost: download +73 KB (fern 40 to 54 KB, grass 88 to 144 KB), no new texture, draw call or triangle; the cut-out materials
  discard, and four `groundHeight` calls (about 2 us each) per scattered rock when its cell is made.

## Second look pass: the ground (`LOOK2`)

The brief: "I want this to be at the level of quality where someone who does this for a living would be impressed. Start by
studying references of the real thing..." Measured against Poly Haven's dark_autumn_forest singletrack. Original with Clear Light
only; `?look=0` is the ground before, and its shader text is unchanged. Numbers: `terrain.js` `GROUND2`, `groundcover.js` `CARD2`;
GLSL in `terrain.js` (`GROUND2_*_GLSL`), the twin in `src/gpu/terrain.js`, `src/gpu/cover.js`. Change both.

| Was | Now |
| --- | --- |
| The tread a flat gold ribbon with a ruler edge | Its middle is packed: the trail photo's stones (greyer and paler than its dirt) are trodden into the dirt's colour, bumps 60% flatter. Its sides are duller loose grit with litter lying on them. The edge wanders about 15 cm and is cut over a 1 m band by the photos' own heights, so blades and leaves reach in; `tread` is then where the dirt shows (`b.w`), so char, damp and granite stop at the same edge. |
| Bald brown lawn between yellow tufts | The `grass` layer is a baked sward, `meadow_col` / `meadow_nrm.webp` (`tools/meadow_ground.py`: Blender, 1 K, `lite/` 512), green in hollows and straw on rises. No grass was added (it was halved on purpose). `meadowTone(x, z)` gives a grass card its ground's colour (the same `rng` draws). Cards have a ragged, darker foot. |
| The meadow and forest floor greyed over toward the sun | It was three's own sheen (a rough surface still reflects the sky at a grazing view): the sward, litter and char lose most of it (`matt`, less at sunset, whose pools of light it makes). |
| Black tufts | Two of the Valley cards' dull leaves (red fescue above all: 22% of it nearly black), found by hiding layers. What is leaf in the atlas takes the grass's green (`CARD_LEAF`); petals and seed heads untouched. |
| Sunset ground broken into black specks | A bump never faces the sun less than `shade` (half, at sunset) of what the land under it does; bumps 40% lower at a low sun, and flat past 55 m, where the normal photos are not read. |
| Steep banks stretched the photo | Where the land's normal y is under about 0.78 the needles photo is laid on from the side (one of two directions, the seam broken by noise): bare bank with roots. Texture only: `land.js` untouched. |
| Sidewinder granite blue and blurred | The tread's own stones in a warm buff grey, needles in drifts, no lawn. |
| Burn one flat grey, green fringe on its tread | Black charred needles, ash drifts, rust-brown scorch; no grass layer there; soot on the tread's sides; the edge wanders 65% less (`burnRag`: gold on black made a saw blade of it). |

- The mushroom trip's rainbow keeps its clean edge (`OW_TRIP` in the GLSL, `trip` in the TSL).
- The shore, the wet strip and the water are as they were (`docs/features/water.md`): gravel is exempt from all of it.
- Cost: same number of textures, samplers and draw calls; `meadow_*` is about 100 KB more than the `grass_*` it is loaded instead
  of. More arithmetic a pixel, two layers read on the tread's sides, two more reads on banks only, none of the normals past 55 m.
  In software (classic, 844 x 390, four views, two noisy runs: single views from -10% to +26%) the ground
  averaged about 12% longer, a whole frame about 4%. Not measured on a phone.

### Third pass on the ground (`LOOK2`)

A fresh critic's faults, each compared before and after at the same spot. Same rules: `?look=0` is the look before, both renderers.

| Was | Now |
| --- | --- |
| A zigzag of dirt a cell wide where a side trail leaves the main one, at both ends of a split, beside a pump circuit | A plain bug, not gated. The ground mesh carries the distance to the tread signed, minus on one side; a side trail's is never minus, so between the two the mesh went through zero, which is what the shader calls trail. `terrain.js` `settleSigns`: a sign changes across a tread's own middle and nowhere else. Looks only: the physics asks `groundHeight`. `sidetrail.test`. |
| Camouflage blobs on open valley floors seen from above | The canopy's dapple stands in for shadows past the shadow map, but was drawn where no tree stands. It goes with openness now (`GROUND2.open`), on the ground and on what stands on it (`aSite.x`: cards and stones past 60 m were black slabs of the same false shade). |
| A lime lawn with straw tufts on it | The sward is baked sage and straw (`tools/meadow_ground.py`); under trees it stays mossy green (`GROUND2.wood`). The cards' tint follows it. |
| Flat-bottomed pale strips from 25 m, their front riding along with the player, then a bald hill | With distance a card loses its root shadow and its blade against blade and goes over to its ground's colour, its foot more ragged (`CARD2.fade`). Past `GROUND2.field` the ground takes over: clumps lit from the sun's side, bands of sage and tawny, and further out lines of willow along the hollows. Painted, so nothing pops; no grass added. |
| **Roots** were three green tubes | `rootGeometry2`: a stout root that wanders over the trail, worn to pale wood where wheels pass, thinner ones leaving it, soil heaped along it, ends running on into the verge. Colours of its own, only the light and dark of the bark photo. Laid on the tread's hollow, which the wheel's surface has under it as well. Where they are and what the wheel feels is untouched. |
| A burn: gold trail, black ground, clean mossy boulders | Ash on the ground and trodden into the tread (least in its middle: it still reads first); rocks, logs and stumps lose their moss, soot on their sides, ash on top (`BURNT`, `aSite.y`). |
| **Banks** cut as if by machine | The gravel and the bare bank wander more, and `_shoreline` lays bunches of stones and a few sedges on the waterline, from its own stream of numbers: nothing else moves, nothing is solid, so no stone over half a metre (21 cm proud) stands where a rider can still be: a bigger one only where all of it is in water deeper than `WADE_DEPTH`, which is a wipe-out already (`SHORE_DEEP`; `lookplants.test`). At most 118 of a rock mesh's 175 places are taken anywhere in z 0 to 9000. The bank's shape is `land.js`'s, and is as it was. |

- `aSite` (x how open, y how burnt) is per cell, one more vertex buffer on cards and props. The flower cards now use all 8 that WebGPU allows: a
  new per-instance number for them has to be packed into one there is.
- Cost: two more noise reads a pixel in a meadow past 14 m; 1,770 triangles a root (972 before; measured), at most 6 on the tread within its 60 m, plus those along the edges.

## Must not break (moved from CLAUDE.md)

Must not break: `?clearlight=0` is the old look; Original's shader hash and placement unchanged; other styles never see it.

## Second look pass: the horizon (`LOOK2`)

The critic: the snow range read as a bank of cumulus over smooth sine hills, and below the horizon (from any height) there was only
grey. The snow was coloured from the clouds' own two colours, the hills were three sines, and the dome drew nothing under `d.y` 0.
Tweaks could not fix the shapes, so the horizon is rebuilt; `?look=0` keeps Codex's strip and crags as they were. What is kept
of it: an alpine wall under snow all the way round, one strip sampled by bearing, one download for day and sunset.

- **Real ground.** `tools/ranges_dem.py` renders `public/assets/ranges2.webp` (4096 x 199, RGBA) from USGS elevation (public domain,
  Terrain Tiles on AWS): a full turn from the Sawtooth Valley, Idaho, 1.85 times as tall. It adds what the survey is too smooth
  for or does not hold: gullies running down the steep high faces, snow where it stays (high, in the gullies, not on the
  steepest rock), forest under the tree line with single conifers on the near ridges, slides and meadows, low wooded ridges on the flat valley floor, and banks of mist.
- **Channels**: R light (sun, open sky, cast shadows), G what lies there (0 forest, 0.4 grass, 0.62 rock, 1 snow), B the share of haze in
  front (distance, and the mist that lies in the valley: peaks are clear, feet are not), A the skyline.
- **Drawn** by `LOOK_RANGES` in `env.js` and its TSL twin in `src/gpu/sky.js`, from one table, `HORIZON` (`env.js`): the colours of forest, grass, rock
  and snow, sunlit and in blue shade, per time of day. Change both texts together. No noise in the shader: what detail there is lies in
  the mipmapped picture (gradients from the view direction, as before), so nothing crawls as the camera turns.
- **Below the horizon** the strip goes on to `d.y` -0.09 (valley floor and low wooded ridges in the mist), all haze at its foot: the far
  ground fogs to that same haze, so its edge meets the strip without a line.
- **The sun**: turned (`NORTH`) so a pass lies under it. The skyline at the sunset sun's bearing is `d.y` 0.08, the sun at 0.17
  (`tests/lookranges.test.mjs` checks it). The slopes are lit from 27 degrees to the side of the real sun, so they are raked and not flat; toward the sun
  the shader takes up to 55% of that light away (backlit).
- **Cost**: one texture read (as before) and about 30 fewer ALU operations' worth of sines: the two crag layers (12 `sin` a sky pixel) are gone. No draw call.
  Download 145 KB instead of 179; texture memory 4.3 MB with mips, as before (no wider than 4096: every phone's GPU takes it).
- Until the strip is in, or if it fails, there is open haze and sky.

### Bushes, far trees, the fade between levels

`src/world/trees.js`, `forest.js` and their TSL twins `src/gpu/trees.js`, `foliage.js`, `impostors.js`; `main.js` turns alpha to coverage on for the bark too.

- **Bushes are no longer neon.** ez-tree's own tints (mint over the ash leaf, sky blue over the pine twig) put them at hue 105 to 125,
  saturation up to 1.0 in shade (photos of real hedges: 70 to 95, 0.3 to 0.5). `BUSH_LOOK` gives each species its own tint, `plantHue` each
  plant a place between olive and grey green (a wider spread than the trees'), and `BUSH_GLOW` 0.5 halves the light through a bush's leaves.
  The billboards carry all three (`BUSH_LOOK` is in the baked tile; the plant's hue travels in the fraction of the prototype index), so a
  bush keeps its colour when it becomes one; the trees' billboards now carry their own hue as well.
- **Far trees and charred trunks have smooth edges.** Each atlas tile is drawn at twice its size with four samples a pixel and scaled down,
  on clear black: the atlas and all its mips hold true coverage, and colour times coverage (`rgb / a` is the tree's colour with no
  background in it, so there is no fringe to bleed away). The billboard gives that coverage to the samples (`alphaToCoverage`), so thin tips
  fade with their width instead of breaking into dashes. `IMP_FULL` 0.8: from there up a texel is solid (or the crowns thin out).
- **The fade between levels** (`COVER_GLSL`, `owCover`): with samples, the next level comes in over the first half of the band and then this
  one goes, in shares of the samples; it was a pixel-by-pixel dither, which showed as specks wherever the billboard's outline is not the
  mesh's. Without samples (Low, or shed by `adapt.js`) it is the old dither, and the billboard is cut at half coverage.
- **The bushes' screen door** was not the mips (the leaf photos keep their coverage at 0.4 all the way down): the dither sat in the alpha,
  so also in the `fwidth` that three sharpens an alpha-to-coverage edge with, and all through a fade every pixel beside a dropped one was
  half see-through. Now the fade comes after the cut-out (`cutLeaf`, `fadeLevels`), and a leaf card drawn smaller than its photo gives
  its alpha to the samples as it is; only a photo drawn larger has its edge sharpened. The mean cover is the same, the edges softer.
- Measured on seven frames 1/30 s apart at 8 m/s (WebGPU, 844 x 390 at 1.5): pixels that stand out from their own 3 x 3 median by 24 of
  255, before / after: far pines at z 496 2.5% / 1.4%, charred trunks at z 2140 5.2% / 3.2%; how much that fine part changes from frame
  to frame 4.0 / 3.1 and 9.1 / 5.3. Bushes in the brush run (z 6420): hue 105 / 91, saturation 0.89 / 0.65.
- Must not break: three's WebGL 2 backend (a phone without WebGPU) clears with the last target's scissor and makes a target's mips before
  its samples are resolved, so the bake lets `render()` clear and the big tile has no mips (else each billboard is the tree baked before it).
  TSL makes alpha 1 on a material without `alphaToCoverage` (Low), so there the cut-out reads `opacityNode`. Look at Low and
  `?backend=fallback` after a change here. A bush's billboard has no dark skirt (`vUp`): its mesh has none.
- Cost: no download, texture, draw call or triangle, the same atlas; one 512 x 1024 target with four samples while the atlas is baked (freed
  after). A billboard pixel costs a division more. In a fade band both levels are drawn where the dither drew one of them.

## Second look pass: whites by day (`LOOK2`)

White daisies and a white rail guard close up had a neon halo by day. The bloom began at 0.92 and sunlit white is 1.3 to 1.7 in the scene's
own light (read from `post.sceneRT` at z 1240: daisies 1.6, HowLau's rail 1.5, pale stones 1.4; clouds at most 1.2; the board's
white light bar 2.7). By day it now begins at 2 (`timeofday.js` `BLOOM_FROM`, read by `post.js` and `gpu/post.js`), so the light bar and the sun
still glow (seen in the bright pass, facing each; two views over the great lake had nothing over 2, so its water no longer glows by day). The guard's colour is as it was. A sunset and `?look=0` keep 0.92. The beam's half of this pass: `headlight.md`.

## Third look pass: the distance, the conifers (`LOOK2`)

A critic's faults: "depth is backwards" (trees 100 to 340 m off were pale paper cut-outs before darker, crisper mountains; at sunset the
range hung like torn paper), the TV mast ended in a jagged cut in the open sky, a far power line read as a white fence, charred trunks
crawled with specks, and the conifers were rounded yellow-green lobes. Both renderers; the before is the commit before it (not `?look=0`).

- **One cause for the first three.** At the edge of what is drawn a tree is about 99% haze, as it must be (`pop-in.md`: that is what hides where trees stop), but it
  still stands in front: such trees, invisible themselves, cut their outlines out of a clear dark mountain, out of the mast and out of
  the blue sky. So nothing about the trees' haze changed; what is behind them did.
- **The range** (`env.js` `LOOK_RANGES`, `HORIZON.air`; `gpu/sky.js`): aerial perspective by height in the view. As high as a far treetop reaches (`d.y`
  about 0.08) it is haze, and it clears toward the peaks: `1 - exp(-(density x air / d.y)^3)`, laid over the strip's own haze, thicker toward a low sun as the fog is.
  `uAir` (`env.js` `shared.uAir`) is the scene's fog density at the time, halved on a mountain, where the treetops stand lower in the view. `tests/lookranges.test.mjs`.
- **The sky** (`SKY_CLEARS`, `skyAirGlsl` / `skyAir`): the haze's own colour up to that height, and blue from there; far trees stood paler than the sky behind them.
  The water mirrors the same sky and the same haze on the range (`owSkyAir`, `owFarLand`; `gpu/sky.js` `skyAir`, `farLand`; `shared.uAir`): `water.md`.
- **Mast, turbines, wires** (`landmarks.js` `RISE`, `gpu/landmarks.js`): they come out of the haze by height in the VIEW (height over distance, 0.075 to 0.2), not
  by metres over the eye (4 to 42), so at any distance they are gone before the treetops in front begin; what is lost goes to the sky's own
  colour there. The thin haze up high is cubed, not to the fourth, and a little thicker (`thin`): the red pales with distance, and a tenth of it is
  left where a mast is first drawn, as before.
- **The fade between levels** (`COVER_GLSL`, `owCover`): the captures do draw into four samples, as High does, so the specks were real. They were the last
  dither, between two shares of the samples, pixel by pixel. That step now runs along the tree (a wave through the world), so a plain trunk fades in
  a few clean steps and nothing crawls. Without samples (Low) it is the old dither.
- **Conifers** (`trees.js` `CONIFER`): the spruce photo turned to a darker blue green (`tint`) and under half the light through a needle (`glow`). A small card's
  cover is what its needles cover: three's cut and a gain that grew with distance drew it 20% to 60% larger, so twigs were lobes and a tree
  swelled as it went away (`uLeafCut`: 0 gain for conifers, the old numbers for every other tree). Twig cards are 0.7 as wide and 1.12 as long (`slimCards`; saplings all but keep their width, having few):
  narrow sprays, not maple leaves. The billboards bake the same tint and cut, and carry the same glow.
- Must not break: a tree's size, `crownRadius`, `lowReach`, colliders, placement and shadow (`shadowLeaves` is made before the cards are slimmed) are the grown tree's.
- Measured (classic, High, day, before / after). `popmeter.cjs`, forest set changes: z 1236 53 / 53 px per metre at 10 / 7 of brightness, z 486 1 / 0. The trees'
  fades moved 1 m nearer, the camera held at the same six places (z 100 to 1130, positions printed and equal), px per metre: conifers full mesh to mid LOD 517 / 234,
  mid LOD to billboard 115 / 163, every other tree 924 / 981 and 614 / 627; all 2170 / 2005. The conifers' billboard handover is the one that got worse: its colours
  match (68, 84, 80 against 67, 82, 83 of 255; they were 49, 69, 42 against 66, 81, 76), so it is dark outlines on a pale sky; a fuller or a thinner billboard changed
  nothing. `fademeter.cjs` itself, which rides on between samples (four of them, z 100 and 1130), had both up: trees 417 / 1102 and 125 / 578. A pop in the forest: look here first.
- Still to do: far conifer billboards keep rounded tops (a tile is 256 x 512); charred twigs under a quarter of a pixel wide still break into dashes.
- Cost: no texture, draw call or triangle; two `exp` a sky pixel; conifer cards draw about a fifth less area. Frame rate not measured (no GPU here).

## Moved from CLAUDE.md (2026-12-23, verbatim)

(the owner: "I wanted you to learn from what codex did and then apply it to the default art style so we can compare what you did to what codex did"; then "combine mine with Codex's lupines and horizon".) Original only: warmer sun, warm tread, Codex's lupines and baked horizon. `env.js`, `groundcover.js`, `styles.js` `CLEAR_LIGHT`; `tests/clearlight.test.mjs`.
