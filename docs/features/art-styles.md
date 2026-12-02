# Art styles (experiment branches)

The owner: "I would like for you to make a branch and try a different art style ... And if you have any
other ideas feel free to make a branch and try." Each style lives on its own branch and gets a section
here; the sections are merged by hand later.

## Ink and wash (pen-and-ink sketchbook)

The same game drawn like a field sketchbook of a trail: confident dark pen lines on trunks, rocks, riders
and the trail's edges, hatched shade, soft muted watercolour washes, white paper in the highlights and the
distance fading into the page. Same game, same layout: a rendering change only (no `land.js`, physics,
picker or collider was touched).

**Switch.** Default on this branch. `?style=default` is the game's own look on the same build, `?style=ink`
the sketch. URL only, nothing remembered. `pickStyle()` / `STYLE_NAME` / `INK` in `src/timeofday.js`
(beside the time of day, which is baked the same way; no new module, so no CLAUDE.md Layout line);
pinned by `tests/timeofday.test.mjs`. Baked into shader text at boot: every ink line of GLSL is left out
of the default style's text, and the default builds exactly what it did (shafts, bloom, parallax, normal
maps). Works with every preset (Low to Ultra) and both times of day. `?nopost` has no ink (the look is
drawn in the post pass).

### How it is drawn

1. **`post.js`, the grade** (`INK_GLSL`, the one full-screen pass to the screen that already existed). With
   ink no sun-shaft or bloom buffers are made at all; the scene target keeps its depth (`DepthTexture`, the
   same one the sunset's fans use, resolved from the multisampled buffer). Per pixel:
   - **Lines**: the second difference of 1 / depth one pixel either side, across and down, relative to
     the pixel's own. 1 / depth is linear across any plane on screen, so ground seen at a grazing angle
     (most of the frame) gives no line, and silhouettes and creases do (`INK_LINE` 0.15 to 0.5). Three depth
     taps, not five: in a 2 x 2 quad `dFdx` / `dFdy` already hold one neighbour's difference, so only the
     neighbour on the other side is read. The line weight fades out from 30 to 100 m (`INK_LINE_FADE`;
     it was 55 to 160, and every hole through a far crown was a line). A line is about two pixels of the
     buffer wide at any size (thinner-looking at 1600 x 740 than on the phone).
   - **Washes**: the colour tone-mapped by the renderer's own ACES (`toneMapping()`), its value lifted and
     gathered into soft bands (`INK_BANDS` 0.75), its colour muted (`INK_SAT` 0.45) and multiplied onto
     the paper; the highlights are the paper itself. The paper's noise granulates the pigment.
   - **Hatching**: diagonal strokes fixed to the page (`INK_HATCH_GAP` 4.5 phone pixels apart, a little
     wobbly) coming in under 0.4 of the wash's value, crossed under 0.2 (`INK_HATCH`), at half strength.
   - **Distance**: everything fades into the paper from 40 m, most of the way (85%) by 300 m
     (`INK_FADE`); the sky is paper with a fifth of its colour.
   - **Paper**: warm cream (warmer at a sunset), a fibre and blotch noise fixed to the screen, the page's
     edges a shade darker.
   - Hatching and paper sizes are in phone pixels: `shared.uInkPx` is the buffer's height / 390 (the same
     on the phone at ratio 1.5, an iPad or a desktop, and it follows the adapt ladder's resolution).
2. **`terrain.js`** (ink only): the ground photos read two mips coarser (`INK_TEX_BLUR` 4) so the ground is
   a wash and not a photo; no normal maps and no parallax (a flat wash has nothing for them to show: that is
   two to three texture reads a pixel fewer on the ground); a **pen line along both edges of the tread**
   (`INK_EDGE_PX` 1.3 phone pixels wide on screen, wobbling with the edge's own noise, gone by 110 m), and
   the tread paler (`INK_TREAD_LIFT`, 0.35 by day, 0.7 at a sunset) so it stays paper in shade where the
   rest hatches. The trail's edge is not a depth edge, so the post lines could not draw it.
3. **The Workshop** draws through the same grade (`Post.renderOther`, no fans), so the bench is ink too.
4. **The HUD** (`index.html`, `<style id="ink">`, colours only): the riding HUD, speed picker, jump and
   pause buttons in dark pen with a paper halo (white text was lost on the paper). The menus keep their
   dark glass panels (light text on them reads; restyling every menu colour was not tried).

### Knobs

`post.js`: `INK_PAPER`, `INK_COLOR`, `INK_LINE`, `INK_LINE_FADE`, `INK_BANDS`, `INK_SAT`,
`INK_HATCH`, `INK_HATCH_GAP`, `INK_FADE`. `terrain.js`: `INK_TEX_BLUR`, `INK_EDGE_PX`, `INK_EDGE_FADE`,
`INK_TREAD_LIFT`.

### Cost

Measured with `tools/gpucost.cjs` (software GL, 844 x 390 at ratio 1, `--extra style=default` against
`style=ink` on the same build; 3 s of autopilot, two friends). SwiftShader milliseconds are noise here (the
scene alone moved 30% between runs of identical geometry) and say nothing about a phone.

| view | draw calls colour + shadow + post | triangles | fragments / px | post buffers |
| --- | --- | --- | --- | --- |
| High day z 120 (forest) | 174 + 78 + **12 -> 1** | 1.318M + 0.451M, same | 1.61, same | scene, shafts, 10 bloom -> scene (+ its depth) |
| High day z 1040 (mountain, lookout, vista) | 155 -> 154 + 57 + **12 -> 1** | 0.757M, same | 1.45, same | as above |
| High sunset z 1040 | 155 -> 157 + 61 + **12 -> 1** | 0.756M -> 0.775M (streaming noise) | 1.46, same | the depth was there already (fans) |
| Low day z 120 | 176 + 77 + 1 -> 1 | 0.649M + 0.233M, same | 1.65, same | scene -> scene + depth |

The scene draws the same geometry with the same overdraw; what changes is per pixel. Texture reads per
screen pixel, counted from the shaders as `docs/features/graphics-pass.md` does (High on the phone, 1266 x 585):

| | default High | ink High | default Low | ink Low |
| --- | --- | --- | --- | --- |
| post: scene resolve | 1 | 1 | 0 (no MSAA) | 0 |
| post: depth resolve | 0 by day (1 at a sunset) | 1 | 0 | 0 (the depth is the scene's own) |
| post: shafts | +7 riding into the sun | none | none | none |
| post: bloom | 2.5 | none | none | none |
| post: grade | 2 (+6 speed blur) | 4: scene + 3 depth taps (+6 speed blur) | 1 | 4 |
| terrain (54% of the forest view): normal maps, parallax within 16 m | 2 to 3, +2 to 3 near | 0 | 2 to 3 (no parallax) | 0 |
| **total a screen pixel, away from the sun** (terrain reads times its 54% share) | **about 6 to 6.5** | **about 6** | **about 2.2** | **about 4** |
| **into the sun** | **about 14** | **about 6** | | |

So on High the ink look costs about what the default does riding away from the sun (a little less by these
counts: the bloom and the terrain's normal maps and parallax pay for the depth and its taps) and about half
the post reads riding into the sun (no shafts). It also does more arithmetic in the grade (four value-noise
lookups, the tone map, the hatching) at full size; that is ALU, not counted above, and not timed on a GPU.
**On Low it costs more than default Low** (about +1.8 reads a pixel: Low has no shafts or bloom to give up),
still well under High. The grade's edge test was cut from five depth taps to three (the 2 x 2 quad's
`dFdx` / `dFdy` is already one neighbour's difference) to keep it there.

### Pop-in

`tools/popmeter.cjs` (z 660, 4 s, day; px changed per metre ridden; one run each, and one event dominates):

| | default | ink |
| --- | --- | --- |
| High | 48 (forest 33; worst event 660 px) | 271 with the first line fade, 226 with the second (forest 217; worst 4052 px) |
| Low | 214 (forest 111, forest shadows 98) | 180 (102, 69) |

**On High the ink look makes the LOD0 to LOD1 crown swap (`pop-in.md`) about six times as visible**: the
crown's leaves change, and in ink each changed leaf is re-outlined and may cross a hatch threshold. Looked at
(before / after of the worst event): stipple-like changes over one crown 20 to 30 m off. Fading lines out
sooner took a sixth off; flattening the bands (0.45) did not help (296, within the run-to-run spread). Not
fixed. Things fixed to the camera (the hatching and paper are fixed to the screen) are invisible to the
meter; how the page-fixed hatching looks while riding was not seen (no GPU, stills only).

### What it looks like

Pairs (`<view>_<day|sunset>_<844|1600>_<default|ink>.png`, 80 shots, High, software GL) were made for the
start, a meadow (z 496), the dense forest (z 120), the stream (z 1558), the first great lake (z 3640), the
mountain's lookout (z 1040), a vista (`?start=vista`), a flow section (`?start=flow`), the Workshop and the
title screen. Seen in them:
- **Reads as a sketch** in the forest, the start, the meadow, the vista and the flow section: pen outlines
  on riders, trunks, ferns and fences, hatched shade, pale washes, the far trees fading into paper. Best at
  a sunset: the long shadow stripes become cross-hatching with paper-orange light between.
- **The trail reads at a glance** in every view: a pale (paper) ribbon with a pen line along each edge.
  In deep sunset shade the tread is hatched too, lighter than its banks; the edge lines carry it.
- **Weak spots**: grass cards and leaf crowns draw scribbly dark tufts (their alpha-tested edges are depth
  edges); the lake by day is so pale the water barely shows (it is beyond the fade's start); the 1600 x 740
  lines are one pixel at that size, thinner than on the phone; the title screen's dark glass and gradient
  sit over the paper (not restyled); speed digits over dark trees lose a little against the paper halo.
- Six shots (two default, four ink) first came out washed into fog / paper: the haze had not eased in by
  the third frame on a loaded machine (the default's look the same way: white fog). Retaken, they are normal.
  Shots live in the helper's scratch folder; the ink half was retaken after the last tuning. The default style's shots match the pre-change ones within the
  build's own run-to-run noise (`tools/imgdiff.mjs`: 1.0 to 7.1 mean difference against main, 3.1 to 6.5
  between two runs of this build), and every ink line of code is behind `INK`. Headless tests: 572 passed,
  0 failed (`tests/timeofday.test.mjs` holds the style parse).

### Not verified

No GPU or phone here (SwiftShader): frame rate, how the colours look on a phone's screen, and anything
that moves. Lines and hatching thresholded per pixel can crawl or flicker while riding (the hatching is
fixed to the page, so the world slides under it: a "shower door" look that is part of the style but may
read as swimming); alpha-tested leaves and the LOD cross-fade's dither draw scribbly lines in crowns.
The owner (2026-12-02): "I would like for you to make a branch and try a different art style ... another
branch with an art style that is like water colors(?).  Like this image.  ... Same game, same layout, just
different style." The image: a hand-painted storybook scene (a round stone pool with swirling blue-teal
water, spiky strokes of grass, rounded leafy bushes with painted edges, warm dappled gold light, soft
purple-blue shadows).

Each style lives on its own branch and is that branch's default. This file has one section per style
(a sibling branch has a cartoon style; the two files are merged by hand).

## The switch (shared by every style)

- `src/timeofday.js`: `pickStyle(params)`, `STYLE_NAME`, `STYLE` (the style's knobs, or `null`), `styled()`.
  `tests/timeofday.test.mjs` pins it.
- `?style=default` is the look the game has always had, on the same build, to compare. `?style=watercolor`
  asks for the painted one; no parameter gives the branch's own style. It is **URL only** (never stored):
  an experiment must not leak into a save.
- It is decided once when the module loads and **built into shader text at boot**, exactly like the time of
  day: every line of style GLSL is left out of the default style's text (`STYLE ? ... : ''`), so the
  default pays nothing. A change needs a reload.
- In Node there is no `location`: the style is always `default`, `STYLE` is `null`, `TIME` is the preset
  object itself. The headless tests and the autopilot see the game as it has always been.
- It changes pictures only: nothing in `land.js`, `physics.js`, the pickers, the audio or the UI reads it.
- Checked: `?style=default` against shots taken before the branch (five views): mean difference 1.1 to 5.5
  of 255, the same as two shots of one build (4.2 to 6.3: the wind and the clouds move).

## Watercolour

The same world, drawn with other light, flat washes on the ground, and a paper grade. Works on Low, Medium,
High and Ultra, by day and at sunset. All knobs are in `WATERCOLOR` in `src/timeofday.js`.

### What it does, and where

**Light** (`env.js`, the global chunk patches in `installShaderPatches`; one edit covers every built-in material):
- `bands`, `bandEdge`: the direct light on solid things (trunks, rocks, riders, boards, timber) settles into
  three flat values with soft edges. The Lambert and Standard light chunks call `owBandNL`. The **terrain**
  keeps plain Lambert (`owWash = 0`): level ground under the day's 35 degree sun sits on a step, and a
  hillside would band.
- `leafSteps`: foliage has its own light (`LEAF_LIGHT_GLSL` in `trees.js`, the one copy for crowns, impostors
  and ground cover, so near and far trees still agree); its front light is stepped there.
- `shadowEdge`, `dapple`: a cast shadow is a painted shape, not a gradient (the shadow term is steepened
  after the shadow map is read: no extra reads), low on the ramp, so half-shade counts as sun and dappled
  forest light stays light. The canopy dapple beyond the shadow map likewise, by day (a sunset keeps its own).
- `time.day` / `time.sunset`: the palette, merged over the time of day's preset (`styled()`): a warmer sun,
  a violet-blue hemisphere (so shade is purple-blue), a pale horizon that far things fade into, blue-violet
  far ranges, less glint on water (the default's white glare on the stream is gone), a quieter sun disc,
  more exposure. `TIME_PRESETS` itself is never touched.

**Washes** (cheaper than the default, not dearer):
- `groundMip`, `groundNormal`: the terrain reads its four ground photos three times coarser (the gradients
  it already hands to `textureGrad`, scaled), and its normal maps **not at all** (up to four texture reads
  fewer per ground pixel). Parallax is off (up to four more within 16 m on Medium and above).
- `mottle`: pigment granulation fixed in the **world** (it does not crawl as the camera moves): a noise of
  the world position in the fog chunk for bark, props, riders, timber and water; on the terrain from the
  noise texture it already reads; none on foliage (`OW_NO_MOTTLE`, a define: a branch would still be worked out).
- `water`: marbled washes of blue and teal from the ripple noise already read (`water.js`), the mirror capped.
- `skyRise`, `cloud`: the sky turns blue sooner above the horizon, with less cloud over it.

**The grade** (`post.js`; no pass and no buffer added, and eleven removed):
- `rays: false`, `bloom: false`: no light shafts and no bloom (paper does not glow). A sunset's sun fans stay.
- `wobble`: the scene is read a little off its place by a slow noise fixed to the paper (a hand's line). No extra scene read.
- `pool`, `smear`: four more scene reads on the diagonals. Colour is dragged along the calmer diagonal
  (along an edge, never across it), and pigment pools dark where colour changes. Their reach is a share of
  the screen's height but at most 2.5 buffer pixels (`POOL_PX`: on an iPad's 1230 px it would be 4 px out),
  and both fade out where the speed edge blur is (`owCalm`: the four reads are not blurred).
- `steps`: after tone mapping, values settle into a few washes whose edges wander with the paper.
- `shadowTint`, `shade`, `lift`, `lightTint`, `saturation`: purple-blue shade, warm lights, no black.
- `grain`, `paper`, `edge`, `vignette`: paper tooth, the paper's own colour, bare paper toward the corners
  in place of most of the dark vignette.
- The paper is one 256 px tiling texture (`makeNoiseTexture(256, spec)`), read twice. It is fixed to the
  screen and sized in screen heights, never pixels: the phone draws at ratio 1.5 and `adapt.js` changes the
  ratio as it goes.

### Tried and dropped
- **Colour maps read down their mip chain** (bark, leaves, props, the impostor atlas: "washes for photographs").
  As `texture2D(map, uv, bias)` the whole scene pass was 25 to 50% slower on SwiftShader, even at a bias of 0
  (forest, High: 2040 to 2420 ms against 1640), and leaf cut-outs were fuller (leaf fragments 0.69 to 0.81 a
  pixel). As `textureGrad` with scaled gradients it was three times slower (6460 ms). Without it the picture
  is nearly the same (the grade's smear and the stepped light carry the look) and the scene pass costs what
  the default's does, so it is gone. A real GPU probably reads a biased sample for nothing; that could not
  be measured here.
- **A Kuwahara filter** and a depth-based outline: dozens of full-size reads, or an MSAA depth resolve by day.
- **A brighter-than-white horizon** as bare paper: ACES bleached every hue out of the sky (everything pale
  came out the same cream). Sky and fog stay well under 1.
- **Pigment noise on foliage**: the largest share of the overdraw; its instance tints vary it already.

### Rules that must not break
- A style is a picture: never a collider, a height, a place or a number the tests read.
- `?style=default` must stay the game's picture: keep every style line behind `STYLE ?`.
- Leaf light changes go through `LEAF_LIGHT_GLSL` (crowns, impostors and ground cover share it).
- The tread must read at a glance at 844 x 390: check the phone shots after changing `steps`, `lift` or the palette.
- Sky and fog values stay well under 1 (linear).
- The paper is fixed to the screen and the mottle to the world; do not put either on the other.
- No `texture2D` bias and no new `textureGrad` in a material without measuring it (above).

### Cost
The rule set for it: no more GPU than the default High. **This is counted and timed on a CPU rasteriser, not
measured on a GPU** (there is none here).

Texture reads per pixel, High, against the default:

| | default | watercolour |
| --- | --- | --- |
| grade pass (full size) | 1 scene (+1 shafts, +1 bloom) | 1 scene + 4 scene (pool, smear) + 2 paper (256 px, tiling) |
| light shafts (half size each way, only facing the sun) | 28 reads a pixel there (7 a screen pixel) | none: no pass, no buffer |
| bloom (quarter size and down) | bright pass 4 reads, 8 blur draws, 1 composite: 10 buffers | none |
| terrain (35 to 55% of the screen) | up to 4 colour + 4 normal, and the colour again within 16 m (parallax) | up to 4 colour, coarser mips |
| noise arithmetic | none | one 4-hash value noise per fragment of bark, props, riders, timber, water (not terrain, not foliage) |

Low has no shafts, bloom or parallax to give up: there the grade gains its six reads and the terrain loses
its normal reads.

`tools/gpucost.cjs --views 120,496,1558` (forest, meadow, stream; 844 x 390 at ratio 1), `--extra
style=default` then `style=watercolor`, back to back at the final code:

| High | default | watercolour |
| --- | --- | --- |
| post chain draws a frame | 12 | 1 |
| post buffers besides the scene | 11 (shafts 422 x 195, ten bloom levels) | 0 |
| colour-pass draw calls, day | 174 / 149 / 156 | 179 / 154 / 156 |
| fragments written (x screen), day | 1.61 / 1.43 / 1.58 | 1.62 / 1.43 / 1.58 |
| SwiftShader scene ms, day | 1935 / 638 / 511 | 1626 / 488 / 392 |
| SwiftShader frame ms, day | 2030 / 832 / 802 | 1927 / 690 / 523 |
| SwiftShader scene ms, sunset | 1708 / 913 / 838 | 1925 / 821 / 689 |
| SwiftShader frame ms, sunset | 2066 / 1222 / 1240 | 1777 / 1044 / 663 |

| Low, day (forest / meadow) | default | watercolour |
| --- | --- | --- |
| fragments written (x screen) | 1.65 / 1.19 | 1.70 / 1.19 |
| SwiftShader scene ms | 810 / 476 | 676 / 340 |
| SwiftShader frame ms | 805 / 454 | 784 / 305 |

Read it like this: the shadow pass is untouched; draw calls and triangles differ by a few (the style changes
no geometry; what had streamed in differs between runs); overdraw is the same; the post chain goes from 12
draws and 11 buffers to 1 draw and none. The frame is 5 to 47% quicker on this rasteriser in every view; the
scene pass alone is slower in one (forest at sunset, +13%) and quicker in the rest. The milliseconds are a
CPU's, a median of three, on a machine other jobs were using (the same default view read 1526 to 1935 across
runs): they say the style is not dearer here and prove nothing about a phone. A great lake and the mountain
lookout were measured only on an earlier version of the style (which still had the map blur).

Pop-in (`tools/popmeter.cjs`, px changed per metre ridden): no worse than the default in any of the three
runs made. Day, High, z 180, 39 m: 519 (one LOD event of 8,538 px) against 32. Sunset, High, z 690, 4 s: 135
against 36. Sunset, Low, z 690, 4 s: 5219 against 2900 (Low's sunset is the default's known worst). The runs
are short, and the day one was made before the map blur was dropped. From above, 45 m ahead, the hand-over
from real shadows to the dapple shows no ring by day or at sunset, on High or Low
(`handover_*_watercolor.png`).

### What it looks like, and what falls short
Shots (SwiftShader, ratio 1; phone 844 x 390 and wide 1600 x 740, day and sunset, each as `_watercolor` and
`_default`): start, meadow, forest, stream, lake, lookout, vista, flow, title, Workshop; also the great
lake's water, Low, Medium and Ultra, the speed blur on, the shadow hand-over from above, and an iPad's size.

- **Reads as painted**: meadows, the lookout, the stream and lake (marbled water), boulders, an aspen wood
  from above, and every sunset view.
- **The tread reads at a glance** in every phone shot by day; it stays the palest ribbon. In the shade at the
  start it reads by its sunlit patches, a little less plainly than in the default.
- **Falls short of the reference**:
  - Shapes are still the game's: photo-scanned props and ez-tree leaf cards under a painted light. The
    reference's bold, simplified, hand-drawn shapes (rounded bushes with a painted edge, drawn stonework,
    grass as a few strokes) would need new textures or models, not a shader.
  - A sunset loses the default's glow round the sun (no shafts, no bloom): calmer and more violet, less dramatic.
  - Distant tree lines keep a stipple (the LOD cross-fade dither and small sky holes in crowns, which the
    pooling outlines); most visible in the wide shots.
  - The **Workshop** is drawn straight to the canvas without the grade: it gets the banded light and nothing
    else, so it looks nearly as before.
  - The small HUD text top left (battery, TOP / BEST) is a little fainter over the pale horizon wash than
    over the default sky, which is already low contrast there.
  - The rider is the darkest thing on screen by day (dark clothes, flat shade): readable against the pale
    tread, less so against dark forest shade.
  - Close to the camera at the wide size, the ground still shows the pebbles of the photographs.

### Not verified
No GPU and no phone here: frame rate, the look on a real screen (colour, how the grain and the wobble read
at ratio 1.5 on a 6 inch screen), and motion (whether wash edges and the pooled lines crawl as you ride: the
steps are in screen space) are unverified. The far tread seen down a vista's valley was not shot (the view
tried did not show the valley). With shafts and bloom gone, two rungs of the `adapt.js` ladder shed nothing
in this style (as on Low).
# Art styles

An experiment branch: the same game drawn in another look. Paths are from the repository root.

The owner: "After these changes are merged. I would like for you to make a branch and try a different art
style that is a bit more cartoony.  Rounded and smooth.  Bright and colorful.  Same game, same layout, just
different style." Then, with a picture: "for cartoony i an thinking pixarish?" (and "Yes!" to a mock-up of the
game in that look, with two more references: a stylised adventure game and a cartoon forest).

A style is **a look only**. Nothing in `land.js`, `physics.js`, the pickers, the menus or the sound reads it:
the world, the colliders, where every tree, rock and flower stands, the controls and the tests are the same.
It is a set of numbers (`ART` in `src/timeofday.js`) that the renderers turn into shader text at boot, so a
change is a reload, like the time of day or a detail preset.

## The switch

| URL | Look |
| --- | --- |
| (nothing), `?style=cartoon`, anything else | **Cartoon** (this branch's default) |
| `?style=default` | **Classic**: the look the game had |

`pickStyle(params)` in `src/timeofday.js` (pure; `tests/timeofday.test.mjs`). There is no menu pick and
nothing is stored: it is a URL parameter, for comparing the two on one build. In Node there is no page, so
the module is on the classic look and `TIME` is the preset object itself (the tests and the headless core see
exactly what they saw before).

**The classic look is unchanged.** Every line of GLSL a style stands for is left out of the classic text
rather than set to nothing. Checked on the final code: the source of every distinct compiled program
(`gl.getShaderSource`, vertex and fragment, hashed; 31 a view) is identical between the build before this change
and this build with `?style=default`, at
forest z 120 day High, stream z 1558 sunset High, great lake z 3700 day Low and meadow z 496 sunset Ultra. The
JS side: `TIME` is the same object, the leaf levels are the same geometry (`F` null), the vignette 0.34.

## Cartoon (Pixar-ish)

Smooth rounded shapes, a saturated palette, a warm key light with teal-blue shade, a rim of light, soft
clean materials. Every knob is in `STYLES.cartoon` in `src/timeofday.js`.

| Knob | What it does | Where it is read |
| --- | --- | --- |
| `time.day`, `time.sunset` | An overlay on the time of day's own preset: a warmer sun, a teal-blue `hemiSky` at a higher `hemiIntensity` (what fills the shade), a clean blue `fog` (the sky's horizon is that colour too), pale violet far `ranges`, a deeper `zenith`, whiter `clouds`, a tighter `scatter` (a cleaner sky toward the sun), more light through leaves (`leaf`), a back-light `rim` on riders, boards, trunks and rocks by day too (0.6; sunset 1.1), a softer `glint` on water by day (the water is brighter: its bloom hid a ford's stepping stones), and a `grade`: teal shadows, warm highlights, saturation 1.3. Where the sun stands, the caster set, the haze's density and the crowns' shadow width are the time of day's alone (the test holds that). | `env.js`, `post.js`, `trees.js`, `water.js`, the impostors (they all read `TIME`) |
| `cloud` | The sky's cloud cover thresholds (0.54 to 0.66; classic 0.5 to 0.78): crisper, rounder clouds | `env.js` sky shader |
| `vignette` | 0.2 (classic 0.34) | `post.js` |
| `ground` | The four ground photos are read from a coarser mip (`blur` 4 times the footprint: smooth, and cheaper), their bumps flattened (`normal` 0.4 against 1.25), each layer `flat` 0.55 of the way to its own clean colour (`needles`, `leaves`, `grass`, `trail`), a little more of the forest floor grass (`grassy`). No parallax step (nothing left to give depth to). | `terrain.js` (and the ruts, which share its patch) |
| `foliage.leaf` | A leaf card is a **drawn rounded clump** instead of a photo of a twig: a puff of round lobes for a broadleaf, tiers of scallops for a conifer; [light, mid, shade, a lobe's edge] per leaf type (oak and ash green, pine a deeper teal green, aspen gold; a bush with aspen leaves wears the ash's green). Drawn once per type on a canvas (`cartoonLeafMap`, 256 px), the colour laid over the whole tile and the cut-out a separate mask, so no dark fringe shows at a mip-mapped edge and nothing is un-premultiplied. The impostor atlas is baked from the same map, so near trees and far ones agree. | `trees.js` |
| `foliage.thin` | [every n-th card, grown by] for the full mesh, the mid level and the shadow casters: 2 x 1.12, 3 x 1.36, 8 x 2.5 (classic: every card, 2 x 1.38, 6 x 2.35). A clump is solid where a photo was mostly air, so fewer and smaller cards give the same crown. | `trees.js` `thinFoliage` |
| `foliage.near` | Leaves dither away between 1.8 and 4.5 m from the camera: a solid clump on a bough between the camera and the rider hid the rider (the ruts' hill, z about 2700). A fade by distance in the shader: nothing pops. | `trees.js` leaf material |
| `bark` | `flat` 0.75 of the way to a red-brown `color` (an aspen to its own pale `aspen`; times the photo's own light and dark), bumps at `normal` 0.6 (1.4), and trunks `flare` out to their roots (half as wide again at the ground, gone a metre or so up; trees only, not bushes). | `trees.js` bark material, `forest.js` (the atlas's bark colour) |
| `cover.grass`, `cover.flower`, `cover.plant` | [saturation, gain] on the grass cards, the flower cards (the Valley meadow plants) and the scanned ferns and grass, after the instance tint: cleaner, brighter greens, bolder flowers | `groundcover.js` `vivid` |
| `cover.rock` | Rocks, stumps and logs: the scan read from a coarser mip (`bias`), less colour and a cool `gain` (grey-violet), bumps at `normal` 0.45, and `mossy` 0.7 of the way to `moss` in patches on whatever faces up | `groundcover.js` `propMaterial` |
| `water` | The shallows, the deep and the dark line of the far bank in the mirror: clean bright blue (the sky it mirrors is the style's own) | `water.js` (streams, rivers, lakes, the great lake's sheet) |

What only the drawn mesh does, never the collider: the trunk flare (`trunkRadius`, the trunk collision, is the
grown tree's), the leaf levels (`crownRadius` and `lowReach`, which `forest.js` plants and clears the trail by,
are measured from the grown tree before any thinning) and the rocks' smooth shading (the same scans).

Not changed: the characters and the board (they take the rim light and the grade; the models are the same),
structures, landmarks, signs, traffic, wildlife (the light and the grade only), the Workshop (its own scene and
its own light: it looks as it did, but for the rim on the board), the title screen's layout, the HUD.

## Cost (High, 844 x 390, `tools/gpucost.cjs`, software GL)

Classic -> cartoon. Triangles are the colour pass and the shadow pass; `frags` is fragments written per
screen pixel (all categories); `ms` is SwiftShader's time for the scene render (a CPU rasteriser: a rough
relative measure of shading work, noisy, and nothing like a phone's frame time).

| View | tris colour (M) | tris shadow (M) | draw calls | frags x screen | leaf frags / px | ms scene |
| --- | --- | --- | --- | --- | --- | --- |
| forest z 120, day | 1.318 -> 1.242 | 0.451 -> 0.416 | 264 -> 264 | 1.61 -> 1.62 | 0.69 -> 0.69 | 1647 -> 1180 |
| meadow z 496, day | 0.776 -> 0.790 | 0.200 -> 0.194 | 223 -> 226 | 1.43 -> 1.44 | 0.07 -> 0.06 | 574 -> 464 |
| lookout z 1040, day | 0.756 -> 0.758 | 0.172 -> 0.171 | 223 -> 224 | 1.46 -> 1.46 | 0.00 -> 0.00 | 442 -> 583 |
| vista z 1150, day | 0.709 -> 0.707 | 0.167 -> 0.167 | 207 -> 207 | 1.37 -> 1.37 | 0.01 -> 0.01 | 503 -> 466 |
| stream z 1558, day | 0.713 -> 0.711 | 0.200 -> 0.199 | 225 -> 225 | 1.58 -> 1.60 | 0.24 -> 0.26 | 509 -> 409 |
| great lake z 3700, day | 0.791 -> 0.752 | 0.340 -> 0.320 | 253 -> 254 | 1.57 -> 1.58 | 0.30 -> 0.33 | 1242 -> 824 |
| forest z 120, sunset | 1.318 -> 1.242 | 0.584 -> 0.537 | 265 -> 265 | 1.61 -> 1.62 | 0.69 -> 0.69 | 1680 -> 1138 |
| meadow z 496, sunset | 0.788 -> 0.783 | 0.345 -> 0.319 | 240 -> 240 | 1.43 -> 1.44 | 0.07 -> 0.07 | 905 -> 734 |
| lookout z 1040, sunset | 0.756 -> 0.777 | 0.222 -> 0.220 | 228 -> 230 | 1.46 -> 1.45 | 0.00 -> 0.00 | 452 -> 420 |
| vista z 1150, sunset | 0.709 -> 0.707 | 0.217 -> 0.216 | 208 -> 208 | 1.37 -> 1.36 | 0.01 -> 0.00 | 556 -> 541 |
| stream z 1558, sunset | 0.712 -> 0.710 | 0.265 -> 0.259 | 230 -> 230 | 1.58 -> 1.60 | 0.24 -> 0.26 | 775 -> 540 |
| great lake z 3700, sunset | 0.792 -> 0.752 | 0.513 -> 0.473 | 256 -> 256 | 1.56 -> 1.58 | 0.30 -> 0.33 | 1388 -> 943 |

Read honestly:

- **Triangles**: 6% fewer in the colour pass and 8% fewer in the shadow pass where there are trees near
  (forest, great lake); the same within a ride's noise elsewhere (the open views' triangles are terrain and
  ground cover, which the style does not touch; the two runs do not stand in exactly the same place, and
  animals and traffic differ, which is the +-2% on the meadow and the lookout).
- **Fragments written**: the same to within 1% (forest 1.61 -> 1.62 screens; stream and great lake +0.02 to
  +0.03 a pixel of leaves, 1%). The tool counts only fragments that pass the cut-out; **discarded ones are
  shaded too and are not counted**. What is rasterised at all went down: the full mesh draws half the cards
  at 1.12 times the size (0.63 of the area), the mid level a third at 1.36 (0.62; classic 0.95 of the full
  mesh's), and a clump fills more of its card than a twig did, which is why the written count is level.
- **Per fragment** the ground does less (four photos from a coarser mip, no parallax step: up to four
  texture reads fewer within 16 m of the camera on Medium and up); rocks one coarser read; a plant one saturation mix
  more; the lit rim is three dot products on everything that is not ground or foliage by day (it was already
  there at sunset). The post chain is the same passes (the day's grade has two more multiplies).
- **Draw calls, render targets, shadow map**: unchanged.
- The numbers were taken before the last palette change (aspens gold with pale trunks, a softer water glint):
  colours only, the same geometry and cut-outs.
- The one new texture kind is four 256 px leaf maps (0.35 MB each with mips) in place of four 1024 px
  photos (the photos are still downloaded: ez-tree fetches them when it is imported).

Not measured: frame rate on any real GPU. There is no GPU here.

## Pop-in

The style changes what the leaf levels and the shadow casters hold, not when anything enters or leaves a
set: the LOD distances, the cross-fade dithers, the caster rule and the shadow fade are the classic ones. The
near-camera leaf fade is by distance in the shader. `tools/popmeter.cjs`, High, dense forest from z 660, 34 m
ridden (changed pixels per metre, 844 x 390):

| | classic | cartoon |
| --- | --- | --- |
| day: all stages | 78 | 80 |
| day: forest LOD swaps (brightness / m) | 68 (19) | 65 (25) |
| day: worst single event | 1534 px | 1434 px |
| sunset: all stages | 52 | 84 |
| sunset: forest LOD swaps (brightness / m) | 36 (8) | 70 (23) |
| sunset: worst single event | 877 px (0.27% of the screen) | 1554 px (0.47%) |
| shadow casters, day and sunset | 0 | 0 |

By day the same. **At sunset a LOD swap shows about twice as much** in the cartoon look: a crown of solid
bright clumps against the dark changes more pixels when its level changes than a crown of thin twigs did. It
is the same order as the day's (and far under the 2000 and more per metre `pop-in.md` set out to fix), but it
is more than the classic look's. Low and Medium were not measured.

## Screenshots

`tools/shotset.cjs`, software GL, High. Paired before (`?style=default`) and after at 844 x 390 (the owner's
phone) and 1600 x 740, day and sunset: the start, a meadow (z 496), dense forest (z 120), a stream (z 1558), a
great lake (z 3700), a mountain lookout (z 1040), a vista (`?start=vista`), a long view (`?start=longview`), a
flow section (`?start=flow`), the Workshop and the title screen. They are not kept in the repository. "Before" is this build with `?style=default`.

## What falls short of the references

A game shader is not a film render. Plainly:

- **A solid clump hides more than a twig did.** Where a bough hangs between the camera and the rider (the
  ruts' hill, `?start=ruts`), the classic look hides the rider too, but its needles are see-through; here
  the leaves within 4.5 m of the camera dither away (`foliage.near`), which shows the rider and the tread
  through a speckle, and clumps further off still cover part of the view. The brush run reads well (a hedge of
  round clumps either side, the tread clear).
- **No soft bounce light, no ambient occlusion, no subsurface.** The references glow because light bounces
  and scatters; here shade is one flat teal fill. Under a closed canopy the floor is a fairly even dark green.
- **The shapes underneath are the same.** Trees are ez-tree's branch skeletons with clumps on them, not
  sculpted cartoon trees with a few big rounded masses; seen close, a crown is a cluster of round lobes
  (a bunch of grapes, at worst). Conifers read as tiered and chunky from a distance, less so close.
- **Rocks are the same scans**, shaded smooth with moss on top: not big rounded boulders.
- **Grass and flowers are the same cards**, brighter: not the tall smooth blades of the references. Flowers
  are bolder in colour but no bigger.
- **The characters and the board are the same models** with a rim light and more colour: not stylised
  characters with big heads and soft skin.
- **No outlines** (a pass over the whole screen; not tried).
- **In deep shade the trail is duller** than its sunlit orange (the fill light is blue). It still reads at a
  glance in every shot taken, by lightness and hue, at day and sunset.
- **The burnt forest** keeps its charcoal; a thin green fringe shows where the verge's grass meets the char
  at the tread's edge.
- The leaf cut-outs' dithers (LOD cross-fade, near-camera fade) show as speckle in a still; in motion with
  MSAA they are finer. Not checkable here.

## Unverified

No GPU and no phone here: the frame rate, how the colours look on a phone's screen (the palette was judged on
software-GL screenshots through the same tone mapping), the dithers in motion, and the leaf maps on a real
GPU's mip filtering.

## Adding a style

Add an entry to `STYLES` and `STYLE_NAMES` in `src/timeofday.js` (the test wants the same keys in both, a
`time` overlay for every time of day, and only keys the presets have), teach `pickStyle` its name, and give
it its own section here. A renderer reads `ART` (null in the classic look) and must leave its GLSL out
entirely when it is null.
