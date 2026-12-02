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
   - **Lines**: the second difference of 1 / depth over `INK_LINE_PX` phone pixels across and down,
     relative to the pixel's own. 1 / depth is linear across any plane on screen, so ground seen at a
     grazing angle (most of the frame) gives no line, and silhouettes and creases do (`INK_LINE` 0.1 to
     0.4). The line weight fades out from 55 to 160 m (`INK_LINE_FADE`).
   - **Washes**: the colour tone-mapped by the renderer's own ACES (`toneMapping()`), its value lifted and
     gathered into soft bands (`INK_BANDS` 0.75), its colour muted (`INK_SAT` 0.45) and multiplied onto
     the paper; the highlights are the paper itself. The paper's noise granulates the pigment.
   - **Hatching**: diagonal strokes fixed to the page (`INK_HATCH_GAP` 4.5 phone pixels apart, a little
     wobbly) where the wash's value is under 0.4, crossed under 0.2 (`INK_HATCH`), at half strength.
   - **Distance**: everything fades into the paper from 40 m, most of the way (85%) by 300 m
     (`INK_FADE`); the sky is paper with a fifth of its colour.
   - **Paper**: warm cream (warmer at a sunset), a fibre and blotch noise fixed to the screen, the page's
     edges a shade darker.
   - Sizes are in phone pixels: `shared.uInkPx` is the buffer's height / 390 (so a line is as thick on the
     phone at ratio 1.5, an iPad or a desktop, and follows the adapt ladder's resolution).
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

`post.js`: `INK_PAPER`, `INK_COLOR`, `INK_LINE_PX`, `INK_LINE`, `INK_LINE_FADE`, `INK_BANDS`, `INK_SAT`,
`INK_HATCH`, `INK_HATCH_GAP`, `INK_FADE`. `terrain.js`: `INK_TEX_BLUR`, `INK_EDGE_PX`, `INK_EDGE_FADE`,
`INK_TREAD_LIFT`.

### Cost

GPU_TABLE

### What it looks like

SHOTS

### Not verified

No GPU or phone here (SwiftShader): frame rate, how the colours look on a phone's screen, and anything
that moves. Lines and hatching thresholded per pixel can crawl or flicker while riding (the hatching is
fixed to the page, so the world slides under it: a "shower door" look that is part of the style but may
read as swimming); alpha-tested leaves and the LOD cross-fade's dither draw scribbly lines in crowns.
