# Cartoon (art style 6, `?style=cartoon`)

The owner: "After these changes are merged. I would like for you to make a branch and try a different art
style that is a bit more cartoony.  Rounded and smooth.  Bright and colorful.  Same game, same layout, just
different style." Then, with a picture: "for cartoony i an thinking pixarish?" (and "Yes!" to a mock-up of the
game in that look, with two more references: a stylised adventure game and a cartoon forest). Then
(2026-12-03): "Ok, I just love all the art styles. On the first start page ... we can add in the different art
styles to select to load up."

Picked on the launch page (its tile), by `?style=cartoon`, or by the saved `tf-style`. **How a style is chosen,
saved and loaded, and the rules every style keeps, are in `art-styles-plan.md`** (the registry is
`src/styles.js`; the branch's own `pickStyle` / `STYLE_NAMES` and its "cartoon by default" were dropped in the
merge). What is left in `src/timeofday.js` is the knobs: `STYLES.cartoon`, and `ART` (= `STYLES.cartoon` when
`STYLE_NAME` is `cartoon`, else null; never set together with the watercolour's `STYLE`). `TIME` is
`styled(preset, STYLE || ART, name)`. Menu and HUD colours: `<style id="style-cartoon">` in `index.html`
(colours only, never a size).

A style is **a look only**. Nothing in `land.js`, `physics.js`, the pickers, the menus or the sound reads it:
the world, the colliders, where every tree, rock and flower stands, the controls and the tests are the same.

## Why (docpass, 2026-12-12: the owner's intent, what was tried, the reasons for the numbers)

- **The owner's intent**: "try a different art style that is a bit more cartoony.  Rounded and smooth.  Bright and colorful.  Same game, same layout, just different style." / "for cartoony i an thinking pixarish?"; then "Those are ok. Keep them. Make new branches though for 3 more. You used all the same objects. I was thinking you would make all new objects. That everything would look different and have different geometry. The trail and mechanics would be the same but all the objects would change. To look more like the reference images we had." and "It is a full re-imagine of the worlds look and feel." (Pixar: "Like for the pixar one, if the characters end up looking like this as an example of how radically different i am willing to let you go, i would not be surprised.").
- **Rejected first try**: the first styles reused all the same objects; the owner wanted new geometry everywhere.
- **Rules**: Original's shader text byte for byte; the same colliders as Original; one style knob set at a time.
- **Now** (2026-12-12): only the default art style is tested (`art-styles-plan.md`); in the mushroom grove Cartoon and Pixar keep their own look ("Should Cartoon and Pixar also turn Low-poly in the mushroom grove? - No").

## Merged into main (2026-12-03)

The second style merged, after Watercolour: `git merge 8df827e` (a real merge, never a cherry-pick: `pixar-hair`
contains the commit). Conflicts were the watercolour against the cartoon only, where both edited the same
lines: `timeofday.js` (the branch's `pickStyle`, `STYLE_NAMES` and its "cartoon by default" dropped; `STYLES` and
`ART` kept, `ART` keyed on `STYLE_NAME`), the `uVignette` uniform in `post.js` (a three-way pick, Original's 0.34
last), the terrain's parallax define (off in either style), the water's body colours (the cartoon's colours, the
watercolour's marbling after them), the imports of `env.js`, `trees.js`, `groundcover.js`, `water.js`, and
`tests/timeofday.test.mjs` (the test that pinned the cartoon as the default went; new: `ART` follows
`STYLE_NAME`, `STYLE` and `ART` are never both set, the cartoon keeps the sunset headlight). Everything else
merged by itself. Checked after the merge:

- **Original is unchanged**: `?style=default` against shots of the commit before the merge (day High, sunset
  High with the headlight, day Low, title, Workshop: mean difference 0.0 to 0.84 of 255, the title 2.0 (its
  moving background)), and every compiled program's source (hashed, `SHADER_NAME` lines left out) at z 700 day
  High (63 programs) and sunset High (64), a stream z 1558 day High (62) and the great lake z 3700 sunset High
  (73): identical sets.
- **The watercolour is unchanged**: the same program hashes at z 700 day and sunset and z 1558 (56, 57, 55
  programs) before and after, and its day High shot within noise (0.23).
- **The headlight** works in the cartoon (`styled()` keeps the sunset preset's `headlight`).
- **Looked at** (software GL, High, 844 x 390): day and sunset at the start, z 700 and with the headlight;
  `?start=<kind>:1` for every kind (berm, berm jump, boulders, bridge, brush, burn, flow, ford, grand hill,
  lake, landmark, long steep, long view, mountain, pump, ruts, skill, split, steep, vista; bridge, burn, lake
  and skill at sunset too); look behind, Ride over, Times, pause, the Workshop; the title's steps at 844 x 390,
  390 x 664 and 874 x 292 (no scrolling); the launch page (tap the tile, Let's Float!, `__tf.style` is
  `cartoon`, saved as `tf-style`). The burnt forest stays charcoal, the signs read, the menus fit.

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

See `art-styles-plan.md` ("Steps for the helper merging one style"): one entry in `src/styles.js`, a knob in
`timeofday.js` keyed on `STYLE_NAME`, every line of GLSL behind it.

## From CLAUDE.md, Features (moved 2026-12-21, verbatim)

### Cartoon, Pixar, Low-poly (art styles)
(Cartoon, the owner: "try a different art style that is a bit more cartoony.  Rounded and smooth.  Bright and colorful.  Same game, same layout, just different style."; "for cartoony i an thinking pixarish?". The other three: "Those are ok. Keep them. Make new branches though for 3 more. You used all the same objects. I was thinking you would make all new objects. That everything would look different and have different geometry. The trail and mechanics would be the same but all the objects would change. To look more like the reference images we had."; "It is a full re-imagine of the worlds look and feel."; Pixar: "Like for the pixar one, if the characters end up looking like this as an example of how radically different i am willing to let you go, i would not be surprised.") `src/toon/`, `world/paper.js`, `lowpoly.js`; `toon.test`, `paper.test`.
Details: `style-cartoon.md`, `style-pixar.md`, `style-lowpoly.md`.
