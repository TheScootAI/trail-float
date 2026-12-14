# Clear Light (Original's light and ground pass)

The owner: "I wanted you to learn from what codex did and then apply it to the default art style so we can compare
what you did to what codex did." Codex's pass is Forest Light (`.claude/skills/trail-float-art/`, commit c0712c4). This one
is a separate pass written after studying it, on branch `claudelight`.

Aim (the skill's art direction): the rider sees the next turn before the scenery; the trail leads the eye from the
wheel to the bend through sun and shade; near things have weight; far forms lose contrast.

## Switch, scope, A/B

- `styles.js` `CLEAR_LIGHT`: true only for style `default` (Original). `?clearlight=0` turns it off for that load.
  In Node it is off unless `CLEARLIGHT=1`, so `tests/original-shader.test.mjs` keeps hashing the untouched text.
- Every line it adds sits behind `CLEAR_LIGHT ? ... : ''` (or an `if`): with the flag off, Original's shader
  text is byte for byte the old text (hash unchanged; the sky dome text, which that test does not hash, was compared
  against the parent commit: identical). The other styles never see it because the flag is false there.
- No placement, collider, physics, camera, spawn or saved setting is touched. Instance matrices, instance colours,
  collider probes (`collide` over 260 x 80 m) and spawn position hash identical flag on and off at z 0 and z 496.
- `tests/clearlight.test.mjs` pins the flag-on shader hash (refresh with
  `CLEARLIGHT=1 node tests/original-shader.test.mjs --dump`) and checks that the overlay changes only light and colour fields.

## What changed, by area

| Area | Code | Change |
| --- | --- | --- |
| Light | `timeofday.js` `CLEAR` (laid over the shared preset by `styled`; the presets keep their numbers) | Day: sun [1, 0.85, 0.64] at 5.1 (was [1, 0.9, 0.74] at 4.2), fill 1.62 (was 1.9) cooler sky [0.44, 0.61, 0.86], deeper blue air (fog [0.44, 0.58, 0.68], zenith [0.09, 0.27, 0.66]), a gentle split-tone grade [cool shade, warm light, sat 1.1, contrast 0.07]. Sunset: a little more cool fill (1.75, [0.34, 0.42, 0.8]) and a slightly softer grade. Sun direction, shadows, headlight untouched. |
| Ground | `terrain.js` (after the worn centre) | The tread warmer (x [1.08, 0.97, 0.82]) with a packed core that wanders inside the ribbon (two noise reads already taken) warmer still and 30% smoother in its normal; the floor off the tread cooler (litter x [0.76, 0.84, 0.78], grass x [0.78, 1.04, 0.68]); a broken damp band on the shoulder; a soft pool of occlusion under the board (deck 0.62 x 0.24 m ellipse, 38% at most, gone by 0.5 m of air). Separation by hue, not by a drawn line. |
| Rider | `skin.js` `riderSkyLight` | Cool sky fill on faces turned up, warm bounce on faces turned down, scaled by the material's own colour (the jacket stays black, its folds show), plus a faint sky sheen on upper edges at grazing view. No outline, textures untouched. |
| Flowers | `groundcover.js` `PETAL_KNEE` (atlas flower cards only) | A soft knee on albedo: above 0.42 a petal's brightest channel rises at a third of the rate. Whites drop the most (no bloom smear), coloured petals keep their hue, leaves untouched. Codex scaled the whole card by 0.59. |
| Plants | `groundcover.js` `propMaterial` (ferns, 3D grass) | Darker at the root: the first 30 cm of a frond down to 0.58 of its colour, so a fern sits in the ground. |
| Horizon | `env.js` `CLEAR_RANGES` (replaces the three sine outlines on the page sky only) | Ridged noise sampled round a ring (no seam at the bearing wrap, nothing to download): a craggy far range with sunward and shaded flanks, gullies and a little snow on its highest crests, a rounder middle range, near foothills with a fringe of distant trees. Each stands in more haze toward its feet. Detail finer than about a pixel fades out (`fwidth`), so it does not crawl as the camera turns. A touch screen (any preset: the owner's phone and iPad default to High) and Low get `OW_SKY_LITE`: 3 octaves, one tone a range, no gullies, a plain snow line. |

## Costs

- Draw calls: +0, measured (`renderer.info` for one scene render, flag off / on: 143 / 143 at the meadow by day, 186 / 186
  in the forest at sunset; triangles, programs, textures and geometries identical too). Render targets: +0. Textures and
  download: +0 bytes. Programs: the same count (each patched material is a variant in place of the old one).
- Pixel cost (unmeasured, no GPU here): terrain about 15 more ALU ops a pixel and a branch near the board; rider and
  plants a few ops. The sky band below about 15 degrees up, where not hidden by trees (the dome is drawn after the opaque
  scene), reads value noise: on desktop about 17 reads a pixel above the ridgelines and up to about 38 below them; with
  `OW_SKY_LITE` (touch, Low) about 11.
- Compare Forest Light: a 179 KiB `ranges.webp` (about 3 MiB decoded), a 14 KiB lupine mesh plus one instanced
  layer (+1 draw call), and on desktop High/Ultra a resolved depth texture and 8 depth taps a pixel.

## Proven, and not

Screenshots (software GL, `tools/shotset.cjs`) of the six views in `.claude/skills/trail-float-art/references/views.json`
plus four bearings by day and at sunset: before / after / Forest Light. Not verifiable here: frame rate, a real phone
GPU, controller, motion in a real ride (shimmer was judged on stills only). The `phone-ride` autopilot ends in one of two
positions from run to run with the flag on or off alike (frame timing), so it is not evidence either way.
