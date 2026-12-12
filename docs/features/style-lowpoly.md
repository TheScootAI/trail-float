# Low-poly papercraft (art style 4, `?style=lowpoly`)

Merged into main from `worktree-agent-a34e2a0df19387b80` (2026-12-03); the launch page's fourth tile. How styles
are picked and the rules every style keeps: `docs/features/art-styles-plan.md`. The history below is the
branch's, kept as written; where it says `src/style.js`, `STYLE`, `pickStyle` or "this branch's default", read
"Merged into main" first.

An experiment branch: the same game with **every object drawn anew**. Paths are from the repository root.

The owner, of the first three styles (cartoon, watercolor, ink, which re-coloured and
re-shaded the classic objects): "Those are ok. Keep them. Make new branches though for 3 more. You used all
the same objects. I was thinking you would make all new objects. That everything would look different and have
different geometry. The trail and mechanics would be the same but all the objects would change. To look more
like the reference images we had." Then: "It is a full re-imagine of the worlds look and feel."

This branch's style is the **low-poly / papercraft diorama**: flat-shaded facets like folded paper, one flat
colour per face, a small warm palette, crisp shadows, haze in steps so tree lines read as cut-out layers.

A style is **a look only**. Nothing in `land.js`, `physics.js`, the pickers, the colliders or the placement
reads it: the trail, where every tree, rock and flower stands, every trunk and boulder the board can hit, the
controls and the headless tests are the same. It is decided once at boot and built into geometry and shader
text, so a change is a reload, like the time of day or a detail preset.

## Why (docpass, 2026-12-12: the owner's intent, what was tried, the reasons for the numbers)

- **The owner's intent**: "try a different art style that is a bit more cartoony.  Rounded and smooth.  Bright and colorful.  Same game, same layout, just different style." / "for cartoony i an thinking pixarish?"; then "Those are ok. Keep them. Make new branches though for 3 more. You used all the same objects. I was thinking you would make all new objects. That everything would look different and have different geometry. The trail and mechanics would be the same but all the objects would change. To look more like the reference images we had." and "It is a full re-imagine of the worlds look and feel." (Pixar: "Like for the pixar one, if the characters end up looking like this as an example of how radically different i am willing to let you go, i would not be surprised.").
- **Rejected first try**: the first styles reused all the same objects; the owner wanted new geometry everywhere.
- **Rules**: Original's shader text byte for byte; the same colliders as Original; one style knob set at a time.
- **Now** (2026-12-12): only the default art style is tested (`art-styles-plan.md`); in the mushroom grove Cartoon and Pixar keep their own look ("Should Cartoon and Pixar also turn Low-poly in the mushroom grove? - No").

## The switch

`src/styles.js` is the one registry and pick (the launch page, `tf-style`, `?style=lowpoly`); Original is the
default and the fallback. The style's numbers (palette, time-of-day overlay, haze steps, facet size) are data in
`src/world/paper.js`; `timeofday.js` hands them on as `PAPER_STYLE` when `STYLE_NAME === 'lowpoly'` (else null,
and never set with `STYLE` or `ART`), and lights the time of day with them through `styled()`. Every renderer
reads `PAPER_STYLE`; it is set exactly when `styles.js` `KIT` is `'lowpoly'`. In Node there is no page:
`PAPER_STYLE` is null and `TIME` is the preset object itself.

**Classic is unchanged.** Every renderer branches on `STYLE` once, at boot; every line of GLSL the style adds
is left out of the classic text (`${STYLE ? ... : ''}`), the classic prototypes are grown, measured and
planted as before, and the classic downloads are the same. Checked by picture: see "What was checked".

## How the same world is planted with different objects

`forest.js` and `groundcover.js` place by numbers they used to measure from the classic meshes: a tree's
crown radius (the crowding rule, the clear margin by the tread), its low leaves' reach (the overhang rule), its
trunk radius (the collider), its height (shadow casters); a fallen log's length and radius (its colliders).
`src/world/treemetrics.js` holds those numbers, dumped once from the classic build (`TREE_METRICS`, one row per
prototype of `trees.js` `TREE_DEFS`, and `PROP_METRICS`). The paper prototypes are handed to `Forest` with the
classic row's numbers, whatever the paper mesh's own size, so every random draw, every kept tree and every
solid is the classic one's. `tests/style.test.mjs` holds the rows against `TREE_DEFS` and the scanned log.

To regenerate after changing `TREE_DEFS` or the props: on `?style=default`, dump `t.forest.protos` (`name`,
`kind`, `height`, `crownRadius`, `trunkRadius`, `lowReach`) and `t.cover.rockSize`, `logLength`, `logRadius`
with `SHOT_RESULT=100000000 node tools/shotset.cjs` (the env var prints a longer script result).

## What is new, and where

| What | How it is drawn now | Module |
| --- | --- | --- |
| The palette | `PAPER` in `src/world/paper.js`: about sixty flat colours (sRGB hex), dark to light per material; a facet picks by which way it faces and how high it is | `style.js`, `lowpoly.js` `Paper.face` |
| Trees, all 15 prototypes | `lowPolyTree`: conifers are a tapering trunk, dead-limb stubs and 3 to 5 stacked, jittered cones (redwood-red trunks on the big pines, crowns starting 30 to 42% up); oaks and ashes a forked trunk with limbs carrying 3 or 4 jittered icosahedra; aspens a pale stem with a column of gold lumps; bushes 2 or 3 low lumps (one kind is rust red: the palette's warm accent); the brush run's bush two lumps. 46 to 192 triangles at the full level (classic: 13,000 to 22,000), 26 to 94 at the mid level, which is also the shadow caster | `lowpoly.js`, `trees.js` `buildPaperPrototype` |
| Tree materials | Lambert, `flatShading`, vertex colours; the classic wind, push, LOD dither, caster thinning and charring (`patchTree`, `uBurnFrom`). A charred tree is its trunk, limbs and stubs in charcoal | `trees.js` `makePaperMaterial` |
| Tree impostors | Baked from the paper meshes, lit from up and to the left so a far tree is still folded | `forest.js` `_bakeImpostors` |
| Grass | A tuft of four single-triangle blades (the classic: three crossed alpha-cut cards). Nothing is cut out, so nothing is shaded and discarded | `lowpoly.js` `bladeTuft`, `groundcover.js` `paperCoverMaterial` |
| Flowers | A clump of three stems with a folded five-petal blossom each; the petals take the instance's colour, the stem and eye their own. The Valley meadow cards are not downloaded | `lowpoly.js` `flowerClump` |
| Ferns, grass clumps | A rosette of folded fronds (20 to 28 triangles; scans: 600 to 1,100); a fan of blades | `lowpoly.js` `lowPolyProps` |
| Rocks, boulders, slabs, the berm-jump boulder | Six angular blocks (jittered icosahedra, flat base, planed crown) with the scans' proportions, fitted to each obstacle's footprint by the same code | `lowpoly.js`, `groundcover.js` (unchanged placement) |
| Stumps, logs, stakes, branches, roots | Six-sided prisms with pale cut ends; the log is the scan's length and radius; roots are the classic lofted tubes at four sides | `lowpoly.js`, `groundcover.js` `rootGeometry(true)` |
| The ground and the trail | `paperTerrainMaterial`: no photos. A triangular lattice in world space (`owTri`), each triangle one flat colour and one tilt, 1.4 m folds near, 6.3 m beyond; the classic logic picks the colour per fold (tread distance, openness, biome, berm, burn, granite, vista). The tread is one pale ribbon with a cut edge and a darker rim. Tiles of 64 m and more have half the grid | `terrain.js` |
| Sky, clouds, far ranges | Three-stop sky in soft bands; clouds of flat triangles; angular ridgelines with a lit and a shaded side | `env.js` `SKY_FRAG` |
| Light, haze, shadows | The time of day overlaid (`TIME_OVERLAY`: warm sun, lavender shade, peach haze, more fill); haze in 5 steps (`FOG_STEP_GLSL`, 70% stepped); cut-paper dapple beyond the shadow map; shadow radius 1 | `world/paper.js`, `timeofday.js`, `env.js` |
| Everything lit | Shaded per facet: `installShaderPatches` turns `FLAT_SHADED` on in `normal_fragment_begin` for every built-in material (riders, boards, animals, hikers, bikes, cabins, bridges, towers, the ambulance) | `env.js` |
| Water | A drifting sheet of paper facets, shallow to deep per facet, a white cut edge at the shore | `water.js` |
| Cabins, bridges, lookouts, docks, skills features, landmarks' timber | The shared timber material is flat paper (no photo); cabins get a red roof and six-sided logs | `structures.js` |
| Characters | The same rigged files, folded: `papercraft(scene, { cellFrac })` clusters the corners on a 5.5 cm grid (`decimate`) and gives each face the colour its photo had there; skin weights ride along. The player's Rootbeer measured 7,485 triangles (classic: about 17,000); the race plates' digits do not survive one colour per face | `skin.js` `parseSkin`, `lowpoly.js` |
| Boards | The same board; only its chunky parts (tyre, hub) are clustered, at 2.2 cm (the bench board 1.4 cm): a rail folded on a grid swallowed the 2.5 mm guard plate lying on it. The colour hooks are materials, so the Workshop works | `board.js` |
| Animals, hikers, bikes, other riders | The lofted tubes at five sides instead of eight to twelve, no coat speckle, lit per facet | `critters.js` `Kit.tube` |
| Dust | Small hard-edged flecks, no soft puff | `dust.js` |
| Workshop | The bench scene's photos become their mean colours, lit per facet, a little more light | `workshop.js` |
| Menus, HUD | Cut-corner paper buttons, navy and coral; no backdrop blur. Colours and corners only: no size changes | `index.html` (`html.style-lowpoly`) |

Not downloaded in this style: the four ground layers, the grass card, the scanned props and their textures,
the Valley meadow cards and the timber (`main.js`). Still downloaded: the characters, the voices, and **the
thirteen bark and leaf photos `ez-tree` fetches when its module is imported** (seen in
`performance.getEntriesByType('resource')`; unused here: `trees.js` would have to import `ez-tree` lazily, which
was not tried because of the artifact build).

## Cost (High, 844 x 390, `tools/gpucost.cjs`, software GL)

Classic (the commit this branch started from, 2aa7831) -> low-poly. Triangles are the colour pass and the
shadow pass; `frags` is fragments written per screen pixel; `ms` is SwiftShader's time for the scene render (a
CPU rasteriser on a machine other jobs were loading differently at each run: the two columns were not taken
under the same load, so read it as a direction, not a ratio. An earlier classic run of the forest view took
1,708 ms, this one 3,442).

| View | tris colour (M) | tris shadow (M) | draw calls (colour + shadow) | frags x screen | ms scene |
| --- | --- | --- | --- | --- | --- |
| forest z 120, day | 1.318 -> 0.158 | 0.451 -> 0.038 | 252 -> 252 | 1.61 -> 1.27 | 3442 -> 171 |
| meadow z 496, day | 0.797 -> 0.198 | 0.200 -> 0.030 | 214 -> 216 | 1.44 -> 1.29 | 575 -> 135 |
| lookout z 1040, day | 0.790 -> 0.213 | 0.172 -> 0.027 | 214 -> 213 | 1.43 -> 1.29 | 548 -> 114 |
| stream z 1558, day | 0.713 -> 0.194 | 0.200 -> 0.027 | 213 -> 213 | 1.58 -> 1.39 | 601 -> 130 |
| forest z 120, sunset | 1.304 -> 0.158 | 0.587 -> 0.043 | 258 -> 253 | 1.59 -> 1.27 | 1822 -> 193 |
| meadow z 496, sunset | 0.776 -> 0.198 | 0.345 -> 0.036 | 228 -> 231 | 1.43 -> 1.29 | 1040 -> 156 |
| lookout z 1040, sunset | 0.753 -> 0.213 | 0.222 -> 0.029 | 215 -> 218 | 1.46 -> 1.29 | 763 -> 124 |
| stream z 1558, sunset | 0.713 -> 0.194 | 0.265 -> 0.029 | 218 -> 218 | 1.58 -> 1.39 | 976 -> 146 |

Triangles fall to between a quarter and an eighth in the colour pass and to between a sixth and a fourteenth in the shadow pass.
**Draw calls do not fall**: the forest still draws 15 prototypes x 2 levels x 2 meshes, and the ground cover the
same layers. Fragments fall by 10 to 21%: the alpha-cut leaf and grass cards are gone (forest leaves 0.69 ->
0.29 fragments a pixel, meadow cards 0.53 -> 0.39), the ground covers the same pixels but with no texture
fetches (classic: eight `textureGrad` lookups and a parallax step; paper: hashes). What is left of the
triangles is mostly the terrain (its near tiles are the classic grid: the wheel rides that surface).
Not measured: a real GPU, any preset but High, pop-in (`tools/popmeter.cjs`), CPU frame time.

## What was checked

- **Placement is the classic's** (`?style=default` against `?style=lowpoly`, the same build, hashed in the page
  round z 120, 560, 1300, 2600, 3100, 5200): every forest cell's instance matrices, prototype indices, charred
  flags and trunk colliders; every ground cover cell's colliders; the grass instances (matrix and colour); the
  x, z of every fern, clump, rock, stump, log, branch and root: identical. Different by design: the flowers (no
  Valley cards here, so they are placed as `?cards=old` places them; no colliders) and a fitted rock's height
  offset (it follows the mesh's own size).
- **Classic is the old picture**: a fixed camera with the wind pinned, the base commit against this build on
  `?style=default`: forest z 120 day mean difference 0.00 (identical); stream z 1545 sunset 1.14 and great lake
  z 3600 day 3.39, against 1.14 and 3.08 between two runs of the base commit itself (moving water).
- Headless tests: all pass but the Layout check below.
- Looked at (844 x 390, day and sunset unless said): start, forest, meadow, lookout and its view, stream, the
  small lake in the burn, cabin (close up, day), the long bridge's deck (day), great lake, vista, a long view,
  brush run, ford, trail split, ruts from below (day), skills seesaw (day), signs, landmarks, animals close up,
  rider and board close up, a wipe-out, title steps 1 to 4 (and step 3 at 874 x 292), the Workshop; wide
  1600 x 900 for forest, meadow, stream, cabin; Low boots without console errors.

## Shortfalls

- **The land's shape is the classic's.** The folds of the ground are drawn in the shader on the same height
  field (the wheel rides it). Real geometric facets would need the mesh and the physics to agree on a coarser
  surface.
- Characters and boards are the classic models folded, not new designs; the mannequin is only flat shaded.
- Animals, hikers and bikes are the classic lofted shapes with fewer sides. Trail traffic and the ambulance
  were not looked at close up in this style.
- Landmarks, signs' posts, the lookout, docks and boats keep their geometry (already boxes and prisms): flat
  shading and paper timber only. Sign faces keep their brown and white print (an owner decision).
- The pause, Ride over and Times screens and the Workshop's panel are not themed; the Start-at arrows on the
  settings step lose their glyphs on the cream buttons.
- Distant trees are impostors with a smooth crown shading over the baked folds; a mesh turning into its
  impostor changes a little in tone.
- Flowers are far fewer kinds than the 28 Valley species.

## Merged into main (2026-12-03)

- **Prepared on its branch before merging** (so every `STYLE` on it, which meant the low-poly, could be renamed
  safely before it met the watercolour's `STYLE`): `src/style.js` became `src/world/paper.js` (data only: the pick,
  `STYLE_NAME`, `STYLE_DEFAULT` and `styleTime` went), every `STYLE` became `PAPER_STYLE` from `timeofday.js`,
  `tests/style.test.mjs` became `tests/paper.test.mjs` (the pick tests went; new: `PAPER_STYLE` is keyed on
  `lowpoly` only, never with `STYLE` or `ART`, and the overlay adds only `skyMid`, which only its sky reads).
- **Conflicts** (after Watercolour, Cartoon, Storybook and Pixar were in): `main.js`, `timeofday.js`, `env.js`
  (8: the dapple, fog steps, flat-shading patch, sky bands, triangle clouds, angular ranges, each beside the
  watercolour's, the cartoon's and the kits' lines), `forest.js`, `groundcover.js`, `terrain.js`, `water.js`,
  `structures.js`, `critters.js`, `dust.js`, `index.html`, `README.md`, `tools/shotset.cjs` (kept main's
  `SHOT_RESULT=N`; the branch's `SHOT_FULL` is not there). Each style's lines are behind its own knob, Original's
  text last and unchanged. In `main.js` the downloads it skips test `KIT === 'lowpoly'`.
- **A merge bug the collider check caught**: the ground cover's prop material asked the storybook's and
  Pixar's `materials[...]` first, which the low-poly has none of, so no props were placed at all; the
  low-poly's paper material is now asked first.
- **Body collision reads the default's numbers too.** The branch predates body collision, whose cover colliders
  carry a top (`tops`) set from each rock's and stump's `size`; the low-poly's own meshes measured up to 5% lower,
  so its colliders' tops differed. Its rocks and stumps now report the scans' extents (`treemetrics.js`
  `PROP_METRICS.rockSize`, new `stumpSize`; `tests/paper.test.mjs` holds them to `props.json`). Checked: forest
  `_genCell` (solids, positions, picks) and cover `_genCell` (solids, tops) hashed over 12 places, part by part,
  equal between `?style=default` and `?style=lowpoly`.
- **Menus**: the branch's class `style-lowpoly` became `<style id="style-lowpoly">` keyed on
  `html[data-style='lowpoly']`: colours, cut corners (`clip-path`) and shadows.
- **Looked at** (headless, software GL): day and sunset on High, Low, every `?start=<kind>:1`
  (berm, bridge, lake, mountain, boulders, burn, long view, ruts, skills, split, grand hill,
  ...; `ford:1` opens before the water in every style, so the ford itself was not seen), look behind, a ragdoll, Ride over, Times, the Workshop, the title steps at 844 x
  390, 390 x 664 and 874 x 292, and the launch tile (tap, Let's Float!, `__tf.style` 'lowpoly').
  Original's shader text hashes are unchanged, and its forest and cover colliders are the same.

## Layout lines for CLAUDE.md (not added by this branch: it was told not to edit CLAUDE.md)

```
  world/paper.js  the low-poly style's numbers: palette, time-of-day overlay, haze steps (no three.js; tested)
    lowpoly.js  the low-poly style's own trees, plants, rocks, logs; papercraft / decimate for other models
    treemetrics.js  what the classic trees and props measure: a style plants by these (no three.js; tested)
```

and `paper.test.mjs` among the tests. **`tests/docs.test.mjs` fails ("every src module is in the Layout tree")
until those three lines are in.** A Features entry and a row in the "Read first" table would point here.

## Rules that must not break

- A style never reads or changes `land.js`, `physics.js`, a picker or a collider. New objects take the classic
  numbers from `treemetrics.js`; the log is the scan's length and radius.
- `?style=default` is the old game: add style GLSL only as `${PAPER_STYLE ? ... : ''}`, never as an unused line.
- The style's time overlay never sets the sun's position, the caster set or the shadow biases (the test).
- The tread stays one readable ribbon: no fold tilt and no per-fold tone change strong enough to break it.
- `paper.js` and `treemetrics.js` import no three.js.
