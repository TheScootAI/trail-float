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
| Lupines | `groundcover.js` `addLupines`, the `bloom` block in `_genCell`; `main.js` `lupinesDone` | **Codex's**. One Blender clump of two painted spikes (`tools/lupine.py` -> `public/assets/props/lupine.json`, 532 triangles) on one instanced layer: at most 128 clumps within `min(28, coverRange x 0.43)` m (28 on Ultra, 27.5 on High and touch Ultra, 22.4 on Medium, 17.2 on Low; Low's cover density 0.4 also makes fewer). The vertex-colour plant shader (`toonCoverMaterial('plant')`): wind, the board's wake, distance fade. Up to 3 colonies a cell on the shoulder (1.48 to 3.13 m off the centre line) from their own stream (`hash2i(cx, cz, 7821)`), through the same `clear()` as grass (tread, water, signs, cabins, landmarks, skills, brush, boulders, clearings, grass thinning) and the burn / trip hashes; none on a Sidewinder hillside (`granite`), none in the tutorial (`!TUTORIAL` in main, `!field` in the cell). Fetched after boot, never awaited by the ride (only `?frames=` screenshots wait); a failed fetch leaves no lupines. |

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

## Must not break (moved from CLAUDE.md)

Must not break: `?clearlight=0` is the old look; Original's shader hash and placement unchanged; other styles never see it.
