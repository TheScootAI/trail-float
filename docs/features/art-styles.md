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
