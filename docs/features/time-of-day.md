# Time of day

The full write-up, moved verbatim from CLAUDE.md (its "Features" entry there keeps the rules that must not break). Paths are from the repository root.

Day (the default, unchanged) or Sunset (golden hour), baked into shader text at boot from a preset.
The picker marks difficulty (the owner: "We should mark that the Daytime level is easy and the Sunset level is harder. The visability is tougher....and it is awesome."): `data-tag` Easy / Harder on the buttons, drawn by CSS `::after` so the summary text stays "Day" / "Sunset".
Code: `src/timeofday.js`, `env.js`, `post.js`; `tests/timeofday.test.mjs`.

**Time of day** (the owner: "The ride should be at sunset time too"; `src/timeofday.js`, pinned by
`tests/timeofday.test.mjs`). **Day** is the default and is exactly what it was: the `day` preset
holds the old numbers (the test writes them out), every sunset-only line of GLSL is left out of
the text rather than set to nothing, and a check of every compiled program's source and of the
lights, fog and exposure at four views (meadow and great lake on High, the TV tower, Low) found
day unchanged. **Sunset** is golden hour: the sun 10 degrees up at azimuth 25 (it was 8.5 and 35 until "Golden hour" below; ahead and to the
LEFT of a rider heading +z, so the ride heads into the glow), orange light (`sun`), blue-violet
shade (`hemiSky`), a dusky mauve haze turning deep orange toward the sun (`fog`, `fogSun`, a
wider and stronger `scatter` lobe), a deep blue zenith, an orange-rose band above the horizon
(`band`), dark purple far ranges with the disc drawn behind them (`discBehindHills`: it sets
into the hills when they are high there; its glow is drawn in front), orange cloud tops.
- **Sky colours are dark on purpose.** The first palette (fog 0.4, 0.3, 0.42) came out pale
  lavender and bleached: these are linear values, and sRGB encoding plus ACES lifts and
  desaturates them. `?nopost` happens to show the sky shader's raw linear values (it has no
  tone mapping chunk), which is a quick preview of how much richer darker values look. Judge
  the palette with post on.
- **How.** The title screen's **Time** pick sits under Detail in the settings step (`#timePick`, `data-time`),
  is remembered in `tf-time`, and `?time=sunset` / `?time=day` force it. The light is baked into
  shader text at boot (`env.js` builds `sunDir`, `COLORS`, `SUN_INTENSITY`, `HEMI_INTENSITY` and
  `ATMOSPHERE_GLSL` from `TIME`), so a change reloads like a preset. `timeofday.js` decides
  `TIME` when the module loads (imports are evaluated before `main.js` runs a line), from
  `location` and `localStorage`; in Node it is day. Everything that already took its light from
  `env.js` follows by itself: fog, sky, the PMREM environment made from the sky, water and the
  great lake's glitter (`skyBandGlsl` is the one copy of the band, used by the sky and the
  water's reflection), the impostors' light uniforms (the atlas is baked unlit, so near and far
  trees still agree), landmarks' far fog, the sun shafts' direction. The rest reads `TIME`
  directly: exposure (`main.js`), bloom strength, shaft strength (`rays`: the whole low sky is
  bright, and at full strength the shafts washed the picture white; `rayLum` raises the threshold
so only the sun's own glow feeds them; `rayFade` fades them out before the march's reach ends,
which showed as a ring in the sky with the sun at the edge of the picture) and tint (`post.js`),
the water's glint (`glint`: lower, or the orange sun clipped to white on the lake), shadow
  bias (`env.js`), the board's light bars (`led`, `makeBoard`; the Workshop's bench board passes
  1, and the Workshop draws at exposure 1), and the share of their own colour wildlife and
  passers-by keep unlit (`shadeGlow`, so a deer against the low sun is not a black shape).
- **To add another time** (dawn, night): a preset in `TIME_PRESETS` with every field of `day`
  (the test checks), a button in `#timePick`. A night would need lights that do not exist.
- Cost (draw calls, triangles, microseconds; software GL): `docs/measurements.md`, "Time of day".
- **Checked** in screenshots on Low and High (list in `docs/measurements.md`, "Time of day: what was checked"); **not checked**: colour on a phone's screen, the haze at distance while riding, frame rate. Into the sun on High the bloom still glares round the disc.

## Why (docpass, 2026-12-12: the owner's intent, what was tried, the reasons for the numbers)

- **The owner's intent**: "The ride should be at sunset time too"; Day is the easy level, Sunset the harder ("We should mark that the Daytime level is easy and the Sunset level is harder. The visability is tougher....and it is awesome."); "When heading into the sunset it gets grainy.  Is that fixable without sacrificing fps?" (`raySmooth`).
- **A change reloads**: the light is baked into shader text at boot; Original's text stays byte for byte for Day. Why it was baked rather than uniform: reason not recorded.
- **A day / night cycle** was asked about and deferred by the owner (`docs/next.md`).

## Golden hour (2026-11-30)

The owner, after riding the first sunset: "Was hoping for some more dramatic lighting from the sunset
through the trees at sunset. That was why i wanted a sunset ride was for the cool lighting effects
you could do." The first sunset was a palette: in the forest it read flat and dim. Two causes,
found in screenshots: (1) real shade covered the whole forest floor (whole crowns cast 6.7 times
their height), and (2) level ground under a sun 8.5 degrees up gets a sixth of the light a trunk
gets (Lambert), so even sunlit ground was as dark as the shade. There was nothing for a shadow to
be a stripe against. What was built (all of it only in the `sunset` preset; every field is nothing
in `day` and its GLSL is left out of the day's text):

- **The sun**: 10 degrees up at azimuth 25 (was 8.5 and 35). The trail's heading, measured over z 0
  to 31200 by length of trail (`trailDX`), is symmetric about +z and reaches 75 degrees either way
  (mean 0, mean absolute 35). With the sun at azimuth 25 it is within 60 degrees of straight ahead
  for 77% of the ride, within 50 for 69%, to the side for the rest and never behind (at 35: 69%, and
  behind for 7%). Not dead ahead on purpose: 25 degrees off, the shadows cross the tread at a slant
  instead of lying along it. A mountain's legs (73 degrees off +z) are the side-lit and back-lit part.
- **Key against fill**: sun 5.6 (was 3.7) and deeper orange, hemisphere 1.65 (was 1.7) and bluer,
  environment 0.4 (was 0.55).
- **Light on the ground** (`groundLift`, `LOW_SUN_GLSL` in `env.js`, in the patched light chunk after
  the shadow term): the terrain says it is the ground (`owGround = 1`, as it says `owOpen`) and takes
  more than Lambert at grazing angles (2.7 times on level ground at 10 degrees, 3.7 at most),
  nothing new on faces turned from the sun.
- **Stripes, not a blanket** (`crownShadow` 0.42, `trees.js` `patchTree`): in the shadow pass a crown
  is 0.42 as wide about its trunk, so shadows are long stripes with sun between. `dappleSun` takes
  the same amount of sun back into the dapple beyond the real shadows (`DAPPLE_DEEPEN` goes from
  0.19 to 0.09), or the far forest floor would be darker than the near. Looked at from 6 m up,
  45 m ahead, toward the sun, across it and away (High; toward and across on Low): no ring seen.
- **Haze toward the sun** (`hazeSun`, `FOG_HAZE_GLSL`, one copy for the scene's fog and the
  landmarks' far fog): the fog's exponent is up to 4.5 times larger toward the sun, so trunks stand in
  layers in glowing haze there and the view away from the sun stays clear.
- **Sun fans** (`beams`, `FAN_*` in `env.js`): two (Low) or three sheets of lit haze hung across the
  way to the sun, 9, 22 and 48 m from the camera (Low: the far two), two triangles each, additive,
  depth-tested (since 2026-12-01 drawn by `post.js` from the scene's depth, with a depth band, and
  the meshes only with `?nopost`: "Branches popping out of the beams" below). The shafts are a noise of the bearing round the sun's direction (taken on a circle,
  so there is no seam), so they radiate from where the sun is, are fixed in the world and do not swim
  when the camera turns; they drift slowly with time. Trunks nearer than a sheet stand dark against
  it. A sheet fades out above the ground under it (`uBase`, the highest of three `groundHeight`
  samples across it, eased) so it never ends in a line on the ground, is gone 55 degrees from the
  sun, and loses 75% in the open (`openness` at the camera): at a lookout or a meadow there
  is nothing to stand against it and the sky is bright already. Both are worked out in the sheet's
  `onBeforeRender` from the camera's position and nothing else: no state and no easing, so, like a
  fade by distance in a shader, they cannot lag or pop (eased in `Environment.update` they were
  3300 of 3850 px/m on the pop-in meter on High). This is what Low has in place of
  the post shafts, and what stays when the adapt ladder sheds them.
- **Post shafts** (`raySun`, `post.js`): only sky within 0.4 screen heights of the sun's place on
  screen feeds them, so they could be turned up (0.85, threshold 1.5 to 3.2; it was 0.6 and 2.2 to
  4.2 because the whole low sky fed them).
- **Leaves** (`leaf`, `LEAF_LIGHT_GLSL`, still one copy for crowns, impostors and ground cover):
  more light through a leaf (back 0.75, straight at the sun 1.15) and gold, not yellow-green.
- **Rim** (`rim`, `LOW_SUN_GLSL`): a back-light edge on everything lit by the sun but the terrain and
  foliage (riders, boards, trunks, rocks, animals, signs): where the surface turns from the eye and
  the eye looks toward the sun, after the shadow term so nothing in shade has it. It is in the global
  light chunk, so no material needed a patch of its own. `owRim = 0` switches it off (the terrain
  and `patchLeafLighting` do: on grass cards it doubled their brightness).
- **Motes** (`motes`, `MOTE_*` in `env.js`): 260 points (130 on Low), one draw call, in a 26 x 9 x
  26 m box that wraps round the camera in the vertex shader; a mote shows only where the canopy
  dapple says sun comes through (the dapple slides along the sun's ray, so lit motes line up as
  shafts) and mostly against the light. 1.5 to 6 px. Seeded, so the same place is the same picture.
- **Grade** (`grade`, `SPLIT_TONE` in `post.js`): blue shade (0.88, 0.98, 1.14), gold highlights
  (1.1, 1.0, 0.86), saturation 1.14, darks down 5%. One block in the grade pass; the speed blur's
  lines are untouched and `setShed` is as it was.
- **Casters** (`casterCap` 1.5, `casterCap(quality)` in `env.js`): with sun between the trees, a far
  caster thinning away at the cap moves the edge of a lit patch near the camera. Before, the floor
  was all shade and nobody could see it. The pop-in meter (a 14 m probe, z 695 to 705, px/m; the
  old sunset in the same window: Low 417, High 16): High with the cap at 180 m 642, at 270 m 58;
  Low at 120 m 3900, at 150 m about 520, at 180 m 89. So at a sunset every preset's cap is 1.5
  times its `shadowCap` (180, 225, 270, 330 m). Out there only trees tall enough for their shadow to
  reach the drawn disc are casters (`castsInto`), so it is cheap: see the numbers below. Not the
  cause: shadow bias (three times the bias changed nothing).
- **Tried and dropped**: leaf light at 0.9 / 1.9 (crowns and grass cards clipped to pale yellow);
  rim on foliage (grass twice as bright); fans whose fade was eased in `Environment.update` (above); the caster cap left alone or a
  flat 150 m (above); fans keyed to `atan` of the bearing (a seam straight above
  the sun), with a soft edge at the sheet's side (three sheets' edges at the same bearing added up
  to a vertical line in the sky) and at full strength in the open (the lookout went white); `rays`
  1.1 with a threshold of 0.9 (white lookout); motes sized by distance alone (one the size of a
  plate by the camera); darks down 12% (the tread in shade was hard to see on High).
- **Not built**: a ray march of the shadow map (the scene target has no depth texture, and it
  would be a pass per pixel on a phone); beams cut by the real canopy (the fans' shafts are a
  pattern, not the gaps between these trees: only the post shafts on Medium and up follow the real
  silhouettes); a rim patch per rider material.
- **Must not break**: every golden-hour field is nothing in `day` and the GLSL it stands for is left
  out (`tests/timeofday.test.mjs` writes the day preset out); `owGround` / `owRim` are set by the
  terrain and by `patchLeafLighting` only; a fan's fade and strength stay pure functions of the
  camera; `casterCap(quality)` is the one place the cap comes from (`shadowPlan`, the light's
  distance); after changing `crownShadow`, the sun's height or a cap, run `tools/popmeter.cjs`
  at sunset on Low and High and look for a ring where real shadows hand over to the dapple.
- **Numbers** (software GL, 844 x 390, the old sunset -> this one; a proxy, not a phone):

  | | draw calls, triangles (with the shadow pass) | pop-in, px per metre ridden (z 663 to 709) |
  | --- | --- | --- |
  | Low, z 420 (open) | 179, 0.634M -> 182, 0.644M (+1.5%) | |
  | Low, z 700 (forest) | 204, 1.342M -> 207, 1.420M (+5.9%) | 113 -> 146 (shadow box 78 -> 111, forest 34 -> 34); worst event 1140 -> 694 px |
  | High, z 420 | 213, 1.397M -> 215, 1.502M (+7.6%) | |
  | High, z 700 | 226, 3.027M -> 230, 3.158M (+4.3%) | 37 -> 66 (shadow box 2 -> 26, forest 35 -> 39); worst event 586 -> 1309 px (a forest LOD step, not shadows) |

  On the mountain climb (Low, z 931 to 957, the place `pop-in.md` names as the worst for far
  casters): 557 -> 653 px/m (shadow box 457 -> 520, animals 78 -> 106; worst event 2472 -> 2620 px).
  So pop-in is a little up everywhere measured, not level: there is sunlit ground for a shadow's
  edge to move on now. No caster buffer filled (`forest.stats.shadowFull` 0 over 56 m at z 150,
  700 and 1540, Low and High). CPU: the fans' `onBeforeRender` (nine `groundHeight` and three
  `openness` calls on High) 0.025 ms a frame; `Forest.update` 1.7 ms on Low either way and 1.9
  against 1.45 ms on High (30 calls on a loaded machine: rough).
  The colour pass has three more draw calls on Low (two fans, the motes) and four on High, and six
  or eight more triangles; the rest of the triangles are the longer caster reach. What the counts
  do not show: the fans are two (Low) or three sheets of additive blending over the part of the
  screen toward the sun, with two noise lookups a pixel; the terrain's and every lit material's
  fragment shader has a few more lines; the motes are 130 or 260 small points. None of it was timed
  on a GPU.
- **Day is unchanged**: at two views (the meadow on High, the great lake on Low) every compiled
  program's vertex and fragment source (48 and 45 programs), the lights, the shadow bias, the fog,
  the exposure and the number of objects in the scene are identical to main's.
- **Checked** in screenshots, High and Low at 844 x 390 and the forest at 390 x 664, before and
  after: aspen forest (z 700), pine forest with the sun ahead (z 150), the first meadow, a
  mountain leg with the sun behind (z 930), the lookout, the Sidewinder's start, the great lake's
  shore; from eye level into the sun; the dapple hand-over from 6 m up (High, toward the sun,
  across it and away: no ring seen; not looked at on Low after the cap changed). The tread reads in every
  one of them; in High's densest shade it is dim but paler than the floor. **Not checked**: any of
  it on a phone's screen or GPU; frame rate; anything that moves (the shafts drifting, the motes,
  the light patches while riding; the meter says how much changes, not how it looks); trunks
  crossing a fan (a trunk goes from glowed-over to dark as it comes nearer than a sheet, at 48, 22
  and 9 m: if that shows, turn down the near sheet, `FAN_GAIN[0]`); the motes are specks in a
  still (a picture with and without them differs by scattered single points: they were never
  judged as an effect); animals, passers-by and the ambulance under the new light; the lookout
  on High still glares white round the sun (bloom plus shafts), about as it did before; Medium
  and Ultra were not shot; the title screen and the Workshop at sunset were not looked at again.

## Grain looking into the sun (2026-12-05)

The owner: "When heading into the sunset it gets grainy.  Is that fixable without sacrificing fps?"

- **The cause: the post shafts' march start** (`post.js` `RAYS_FRAG`). Each shafts pixel starts its 28 steps
  toward the sun a white-noise fraction of a step along (`owHash(gl_FragCoord)`), so the steps do not band.
  At a sunset the shafts are strong (`rays` 0.85, fed only near the sun) and their edges are the trunks and
  crowns, so neighbouring pixels landed on different sides of an edge: a speckle over the whole glow, fixed
  to the screen while the shafts move under it. Shown by drawing the same frame with the shafts on and off
  (`raysOn`) and looking at the difference (x3): before, speckled; after, smooth. Bloom (a gaussian at a
  quarter size and less) and MSAA were ruled out the same way; the speed blur was not tried (off below 7 m/s).
- **The fix** (`raySmooth`, a sunset's only; by day 0 and the shader text is the Original's, byte for byte,
  `tests/original-shader.test.mjs` unchanged): the start is a 2 x 2 ordered pattern of the shafts' own pixels
  (0, 1/2, 1/4, 3/4 of a step), and the grade reads the shafts through four bilinear taps half a shafts' pixel
  off on the diagonals. Those four taps weigh the four offsets exactly alike wherever the pixel falls, so each
  pixel sees 4 x 28 evenly spaced steps and nothing of the pattern is left. The ordered start alone (no taps)
  was tried: a regular dot grid, worse than the grain (the "hatch" of interleaved gradient noise, above).
  A first try with `fract(dot(floor(p), (0.5, 0.25)))` was period 4 in y: the taps could not cancel it.
- **Cost**: no new pass, buffer or step: the shafts still march 28 steps at half size (7 screens of reads).
  The grade reads the shafts 4 times instead of once, only while they are on (facing the sun): 3 more reads a
  screen pixel from a quarter-size texture (cache-friendly; 12 post draws and the same targets before and
  after, `tools/gpucost.cjs --time sunset`). No GPU here: the frame rate on the phone is not measured.
- **Not checked**: the look on the owner's phone screen and in motion.

## Branches popping out of the beams (2026-12-01)

The owner: "The lighting looks great at sunset but causes the branches to "pop in".  It is like they
pop out of the sunbeams .  The beams are really what i had hoped for."

- **Cause: the sun fans were planes.** Each fan was a depth-tested sheet a fixed distance from the
  camera (9, 22, 48 m), so riding moved the sheets through the forest: a branch just beyond a sheet
  had its haze added, and the moment the camera came 1 cm closer it stood in front of it and went
  from glowing orange to dark green in one frame. Measured with the camera still and a sheet moved
  0.25 m nearer (what riding 0.25 m sunward does), High, z 700, looking at the sun from 2.2 m: 9,440
  pixels a metre ridden changed by more than 10/255 at the 9 m sheet, 4,220 at 22 m, 710 at 48 m
  (5,200, 2,340, 440 by more than 25/255), all on crowns and branches. The same with the sheet's
  depth test off: 0 (so every one of them was the depth cut). Low (two sheets): 6,460 at 22 m. For
  scale, the whole pop-in meter at sunset on High is about 65 px/m.
- **Why the pop-in meter never saw it**: it draws the same camera before and after each set update,
  and a sheet goes where the camera goes. `node tools/popmeter.cjs fans time=sunset` now measures it.
- **Not the cause**: the graphics pass (`?thin=0` gave the same numbers, and the fans' code was not
  touched by it); the shadow casters, the LOD cross-fade and the bloom (the meter by stage, and with
  the camera still nothing changes but the sheet).
- **Fix: a sheet is a depth band, worked out from the scene's depth** (`post.js` `fanGlsl`, `env.js`
  `FAN_BAND` 0.35, `FAN_SHAPE_GLSL`, `FAN_GLSL`). At a sunset the scene target keeps its depth (a
  `DepthTexture`, resolved from the multisampled buffer), and the grade adds each sheet's light to a
  pixel in proportion to how far through the band from 0.65 to 1.35 times the sheet's distance the
  thing seen there stands: from 5.9 to 12.2 m for the 9 m sheet. The bloom's bright pass adds the
  same (the sheets fed the bloom: 46% of its light at z 700). The sheet's shape and light are one
  copy of GLSL shared with the mesh, which still draws with `?nopost` (and pops there). By day none
  of it exists: no depth texture, no fan code (`FANS` undefined).
- **After** (same view): 9 m sheet 2,620 px/m over 10/255 and **0 over 25**; 22 m and 48 m: 0; Low:
  0. What is left is the band doing its job: a branch's glow changes by a few per cent of the sheet's
  light per 0.25 m. Averaged over 8 x 8 pixels (what a scattered change averages out and a solid one
  does not): 13,570 -> 1,790 px/m at the 9 m sheet.
- **The beams are the same light.** With a band of nothing the post's sheets match the meshes: with
  the multisampling off, 29 pixels of the screen differ by more than 10/255; with it on, 12,800 do,
  on leaf edges, mean -0.9/255 (the resolved depth is one sample a pixel, the mesh was tested per
  sample). Mean brightness of the view into the sun, before -> after: High 75.9 -> 76.0 (1266 x 585:
  74.4 -> 74.7), Low 72.3 -> 73.1, the first forest 42.2 -> 42.3, the meadow 104.5 -> 104.4. Things
  nearer than a sheet but in its band now take part of its haze, so near branches in the beam read a
  little hazier and the far side of a crown a little less bright; side by side at 3x no fringe at
  trunk edges was seen. The post shafts read the scene only and no longer see the sheets: 4% of
  their light at z 700 (the sheets themselves are drawn as before).
- **The ride's pop-in meter** (z 663, 10 s, frozen baseline -> after; it cannot see the sheets, so
  this only shows nothing else moved): High sunset 69 -> 71, Low sunset 167 -> 153 px/m, within its
  run-to-run spread. Day was not re-run: its code path did not change.
- **Tried and dropped**: a depth band by dithering each pixel's depth (`gl_FragDepth`, the sheet still
  a mesh). Interleaved gradient noise drew a hatch over the nearest crowns, white noise a grain, and
  a noise fixed to the view direction glowing blotches on the branches: the 9 m sheet's light is too
  strong, on things too big on screen, for a pixel to be either in or out.
- **Checked**: sunset on High, Medium, Ultra and Low, the adapt ladder with the shafts off and with
  multisampling turned off at run time, `?nopost`, the chase camera with two friends (High 844 x 390
  and 1266 x 585, Low; nobody stippled: the rider is about 4.5 m from the camera, before the 9 m
  band starts); no console errors. Day: the code path is unchanged (screenshots differ only within
  the build's own run-to-run noise). **Not checked** (no GPU here): how the fade looks while riding,
  the cost of the depth resolve and the grade's added arithmetic on the phone, frame rate.

Moved from CLAUDE.md 2026-12-03, full text: Must not break: the light is baked into shader text at boot, so a change reloads like a preset; judge the palette with post on (sky values are linear and dark on purpose).

## As CLAUDE.md had it before the docs review (2026-12-05, verbatim)

Lines shortened, regrouped or corrected in CLAUDE.md on 2026-12-05 (every owner quote stays there), as they stood.

From "Time of day":

```text
(the owner: "The ride should be at sunset time too".) Day (default, unchanged, the easy level) or Sunset (the harder one: "We should mark that the Daytime level is easy and the Sunset level is harder. The visability is tougher....and it is awesome.", tagged on the picker). `src/timeofday.js`, `env.js`, `post.js`; `tests/timeofday.test.mjs`.
```

## From CLAUDE.md, Features (moved 2026-12-21, verbatim)

### Time of day
(the owner: "The ride should be at sunset time too".) Day (default, unchanged, the easy level) or Sunset (the harder one: "We should mark that the Daytime level is easy and the Sunset level is harder. The visability is tougher....and it is awesome.", tagged on the picker). `src/timeofday.js`, `env.js`, `post.js`; `timeofday.test`.
Then "When heading into the sunset it gets grainy.  Is that fixable without sacrificing fps?" (`raySmooth`).
Details: `time-of-day.md`.
