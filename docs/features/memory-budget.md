# Memory budget: what the game holds, and what could be streamed

The owner, 2026-12-03: "Anything that can be loaded while we ride and then used when ready and then
discarded from memory should always be a rule right?" (the rule is in `docs/rules.md`, "Stream, use, drop").
This is the audit that rule asks for: everything resident, its size on a phone, when it arrives, whether a
frame needs it, and a ranked list of what to change. **A, B and D are built (2026-12-12, "Memory wins" below), with the
`webglcontextrestored` hook; the rest is still a plan.**
Voices are out of scope (another helper is streaming them); they are listed only so the totals are honest.

## How the numbers were made

- **Phone case**: High (the default everywhere), 844 x 390 CSS px at device ratio 3, so the pixel ratio is
  capped at 1.5 (`maxPixelRatio`): a 1266 x 585 drawing buffer, 740,610 px. Default riders (Rootbeer,
  HowLau and Gent as friends), after boot, riding. Audio rows assume a 48 kHz context (an iPhone's can be 44.1;
  that is 8% less).
- **Texture** = width x height x 4 bytes (WebGL stores RGB as RGBA) x 4/3 with mipmaps (every file texture
  is loaded by `TextureLoader` with three's default mipmaps). 1024 px: 4.19 MB, 5.59 with mips. 2048 px:
  16.78 MB, 22.37 with mips. 512 px: 1.40 with mips. The full ground set is **mixed**: `needles_*` and
  `trail_*` are 2048 px, `grass_*` and `leaves_*` are 1024 px (checked with PIL).
- **`.glb.wasm` in `dist/assets/rider/`** is only the character `.glb` with a renamed suffix
  (`VITE_GLB_SUFFIX`, set by `tools/make-artifact.mjs` for hosts that refuse `.glb`). No wasm decoder is
  loaded anywhere: the character files use meshopt-free glTF with WebP textures that `GLTFLoader` decodes
  through the browser.
- **Measured here** (headless, no GPU): image sizes (PIL); the character files' vertex counts and texture
  sizes (`@gltf-transform`); the **tree prototypes' real geometry** (the game's own `buildPrototypes` run in
  Node with the ez-tree source: 14.70 MB of unique typed arrays); ground-cover cell sizes (the game's own
  `_genCell` in Node, grass and flower cards only); terrain tile vertex bytes (read from `terrain.js`).
- **Not measurable here**: anything the browser or GPU driver decides (decoded-image caches, MSAA
  allocation, whether a driver allocates an unused colour attachment, texture memory on iOS's unified
  memory), real frame hitches, context-loss behaviour. Those rows say "est." and give the reasoning. Check
  them on the phone with `renderer.info.memory` (textures, geometries), Safari Web Inspector's Graphics
  and Memory timelines, or `chrome://gpu` / `chrome://memory-internals`, before acting on a row.

## What is resident (High, phone, solo-equivalent unless noted)

"Needed every frame" = drawn or sampled in a normal frame near the rider. "Streamable" = could be fetched
or built during the ride and dropped again without a hitch or breaking an owner decision.

| # | Thing | Arithmetic | MB resident | Loaded | Every frame? | Streamable / already evicted |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Ground textures, 4 layers x (col + nrm): needles and trail at 2048 px, grass and leaves at 1024 px (`ground/`, High and Ultra) | 4 x 22.37 + 4 x 5.59 | **111.8** GPU (Low/Medium use `ground/lite`, all 1024 px: 8 x 5.59 = 44.7) | boot, blocks the title screen | yes (all four layers in one shader) | not streamable (rule: "stays loaded"); can shrink (see C1, C2) |
| 2 | Decoded copies of the file textures (the `HTMLImageElement` three keeps in `texture.image`) | ground 4 x 16.78 + 4 x 4.19 = 83.9; trees 13 x 4.19 = 54.5; props 14 x 4.19 + 2 x 1.05 = 60.8; cards 5.2 | **0 to ~205** (est.: the browser may purge decoded surfaces, it is not guaranteed; unmeasurable here) | with each texture | no, after upload | yes: drop after the first upload (C3) |
| 3 | Tree textures: 13 files at 1024 px (ez-tree: bark colour, normal, roughness for oak / pine / birch = 9; leaves ash, aspen, oak, pine = 4; `blank.jpg` stands in for the AO and willow ones) | 13 x 5.59 | **72.7** GPU (bark colour 16.8, normal 16.8, roughness 16.8, leaves 22.4) | boot, blocks the title screen (`texturesReady`) | yes | shrinkable (C5) |
| 4 | Scanned props textures: fern, grass, rock x2, stump x2, log at 1024 px (7 pairs), branches at 512 px; `pine_roots_a` is not downloaded | 14 x 5.59 + 2 x 1.40 | **81.1** GPU | after the title screen (`propsDone`), never waited for | yes (near the rider) | shrinkable (C6) |
| 5 | Sign atlas (`signs.js` `paintAtlas`: 7 x 512 by 2304 canvas, `SCALE` 2) | 3584 x 2304 = 8.26 Mpx x 4 = 33.0; x 4/3 = 44.0 | **44.0** GPU + **33.0** canvas backing store that stays referenced by the `CanvasTexture` | boot | a few signs a minute, not every frame | the canvas can go after upload (B) |
| 6 | Tree impostor atlas (render target 2048 x 1280, mipmapped, with a depth buffer kept after the bake) | 2048 x 1280 x 4 = 10.5; x 4/3 = 14.0; depth 10.5 | **24.5** | boot (`_bakeImpostors`) | yes (the far forest) | the depth buffer is dead weight (G) |
| 7 | Characters worn: textures on the GPU | Rootbeer 28.6, HowLau 27.0, Gent 45.2 (their 11, 10 and 17 textures, 128 to 1024 px) | **~101** GPU | before the title screen (rule) | yes | evicted when not worn (`Built` LRU, `disposeSkin`) |
| 8 | Characters worn: the `ImageBitmap`s GLTFLoader keeps in `texture.image` (Chrome, Firefox, Safari 17+) | Rootbeer 21.5, HowLau 20.3, Gent 33.9 (w x h x 4, no mips) | **~76** | with the character | no, after upload | closed only by `disposeSkin`; could close after upload (A) |
| 9 | Characters built but not worn (LRU: player 3, each friend 2, 7 at most): bitmaps, geometry, and **GPU textures too if the character was ever drawn** (a preview counts) | each 4 to 34 MB of bitmaps (Bolt has no texture) + the same x 4/3 on the GPU; geometry 0.4 to 1.0 MB | 0 to ~200 | when picked | no | already an LRU; bounded (dispose frees both) |
| 10 | Character file bytes kept for rebuilds (`riderFiles`, prefetch) | 0.73 + 0.76 + 1.11 + 1.14 + 1.15 + 1.22 + 1.26 + 1.35 | **8.7** JS | idle on the title screen | no | kept on purpose (instant switch, and the rebuild source if a context is lost) |
| 11 | Drawing buffer + scene target: half-float RGBA, 4x MSAA: colour renderbuffer 4 x 8 B, resolve texture 8 B, depth renderbuffer 4 x 4 B | 740,610 x (32 + 8 + 16) | **~41** (+3 at a sunset: resolved depth texture) | boot | yes | no (MSAA 2: ~21, a quality choice) |
| 12 | Bloom (`BLOOM_SKIP` 1: levels start at **quarter** res, 317 x 147: h + v on 4 levels, bright + out on the first), rays target (half res 633 x 293), canvas (RGBA8 + depth) | 46.6k px x 8 B x ~4.7 (1.7) + 1.5 + 5.9 | **~9** | boot | yes | no |
| 13 | Shadow map, PCF (three makes an RGBA8 colour target **and** a 32-bit depth texture) | 2048^2 x (4 + 4) | **33.6** (touch Ultra 3072: 75.5; desktop Ultra 4096: 134) | boot (a preset change reloads) | yes | no. Whether the colour half (16.8) is needed: C7 |
| 14 | Tree prototypes' geometry (15 prototypes, 3 LODs + shadow caster; LOD0 13k to 22k triangles on the large ones, measured) | 14.70 unique, once in JS typed arrays and once on the GPU | **~29** (14.7 + 14.7) | boot | yes (instanced) | the JS copy can go after upload (D); only `forest.js` and `tools/gpucost.cjs` (counts only) read these geometries |
| 15 | Forest instance buffers (15 prototypes x 3 meshes at cap0 160 / cap1 700, matrices 64 B, colours 12 B) + impostor buffer (24,000 x 24 B) | 15 x 120 KB + 0.58 MB, CPU and GPU | ~6 | boot | yes (dynamic) | no |
| 16 | Terrain tile geometry: 35 x 35 vertices x 56 B (pos, normal, land, berm) = 68.6 KB a tile; index shared; the CPU arrays are freed on upload (`freeArray`) | 139 to 197 tiles drawn (quadtree, view 520 to 1500 m) = 9.5 to 13.5; **kept up to 700 tiles** (`_evict` runs at 700 and keeps 250 unused) | **29 to 48** GPU, mean ~38 | one tile a frame | only the drawn ones | already evicted, but loosely (E) |
| 17 | Ground-cover instance buffers: grass 26,000 x 80 B, flowers 5,000 x 84 B, ferns, grass, rocks, stumps, logs, branches ~0.4 | ~3 MB, CPU and GPU | ~6 | boot | yes | no |
| 18 | `CellCache`s: forest cells (2600 max, 32 m cells, ~38 trees x 121 B + headers = ~5.5 KB), forest candidates (600, plain objects, est. 7 MB), ground-cover cells (1400 max, 12 m; cards only 2 to 9 KB a cell measured, plus props unmeasured), fauna (28) | 2600 x 5.5 KB; 600 x ~12 KB; 1400 x 3 to 13 KB | **~25 to 35** peak, est. | as the rider moves | live set is the ring round the rider (about 500 cells each) | already evicted, caps loose (F) |
| 19 | Misc textures: valley cards 1024 px (5.59), grass card 512 (1.40), timber 512 x 2 (2.8), noise 256 x ~4 (1.4), workshop canvases (5.2 GPU + 3.9 canvas) | | ~21 | after the title screen (cards, timber), boot (rest) | cards yes | small |
| 20 | Workshop scene (own materials, ~40 draws, its PMREM disposed; spot shadow 1024 px = 8.4 once drawn) | | ~10 to 18 | idle after boot, staged | only while open | could be built on first open (H) |
| 21 | Sound, not voices: shared noise 3 s mono + two grit buffers (5.3 s and 3.7 s stereo) at 48 kHz float32 | 0.58 + 2.0 + 1.4 | **4.0** | on the first tap | yes | no |
| 22 | **(out of scope; superseded since `voiceslice.js`: the compressed sprites, about 2 MB a rider, plus an 8 MB LRU of decoded lines, `docs/features/voices.md`) Voices**: every sprite decoded whole to mono float32 at the context rate: Rootbeer 252 s, HowLau 205 s, Gent 283 s = 740 s x 48,000 x 4 B, plus ~15 s a passer-by sprite (~120 s) | 142 (3 riders) + ~23 | **~165** | after the title screen, decoded after the first tap | no | the other helper's job; it is the biggest single audio item |
| 23 | Launch page style tiles: six `<img>` 320 x 180 WebP in `#launch` (`assets/styles/*.webp`, 7 to 11 KB each; decoded 320 x 180 x 4 = 0.23 MB each) | 6 x 0.23 | ~1.4 | first paint, before the game's code | no, after the launch tap | tiny; the page hides `#launch` (could remove the nodes: 1.4 MB, not worth a change) |
| 24 | JS heap: `app.js` 0.86 MB parsed, land.js module Maps (all bounded, see below), CellCaches counted above | | ~10 to 20, est. | | | |

**Rough total, High, phone, three riders, no voices: about 0.8 to 1.0 GB.** Re-added from the rows:
GPU textures 441 (rows 1, 3, 4, 5, 6 colour 14, 7, 19: 111.8 + 72.7 + 81.1 + 44.0 + 14.0 + 100.8 + 16.4);
render targets and buffers 94 (impostor depth 10.5, rows 11 to 13: 41 + 9 + 33.6); geometry and instance
buffers 84 (rows 14 to 17 and the worn characters' meshes: 29 + 6 + 38 + 6 + 5); CPU image copies 113 firm
(sign canvas 33, character bitmaps 76, workshop canvases 4) plus 0 to 205 (row 2); caches, heap, kept
bytes and sound 48 to 68. That is 780 MB at the low end and 1,005 MB at the high end. With voices add ~165.
Treat it as +/- 30%: a phone uses one memory pool for CPU and GPU, and a browser ends a tab that grows past
its share (the reason for the rule in `docs/rules.md`); the actual limit is not known here.

## Already evicted or bounded (do not "fix")

- Characters: `Built` LRU (3 / 2 / 2), `disposeSkin` closes bitmaps and frees bones; a download that lost its pick is aborted.
- Terrain tile CPU arrays (`freeArray` on upload); tiles themselves evicted at 700 (E).
- Water cells, ruts strips, structures (bridges, cabins), great lakes, landmarks, skills: each has a `built` Map and disposes what leaves range.
- The procedural daisy canvas is disposed the moment the Valley cards arrive (`addMeadowCards`); `props.json` (529 KB of base64) is a local that goes after `loadProps`; PMREM generators are disposed after use.
- `land.js` caches all have a cap: places 64, profile blocks 64, obstacles 600, sign chunks 12, berm chunks 24, landmarks 48, mountains 8, pumps 16, lakes 4, vistas 64; passer-by caches clear at 20,000 / 512 / 64.
- Grow with the distance ridden and never trimmed: `steeps`, `longs`, `rutSecs` (land.js), `groups` (burnplan.js), `longRivers`. Each record is a few hundred bytes to ~3 KB and there are tens along 43 km: well under 1 MB. Not measured; not worth a change.

## Ranked shortlist

Saved MB are for the phone case above. Risk is the chance of a visible change, a frame hitch, an iOS
problem or a broken load-order rule. "Context loss": a mobile browser can drop the WebGL context of a
backgrounded tab; three re-uploads every texture and buffer from the CPU copy it still holds. **The game has
no context-loss or restore handler today** (`grep webglcontext` finds nothing), and `terrain.js` already
frees its tile arrays on upload, so a restore is not clean now either. A, B, C3 and D each remove another CPU
copy; the shared remedy is one `webglcontextrestored` hook (rebuild the worn skins from `riderFiles`, repaint
the sign atlas, reload the file textures from the service worker's disk copy, reload for the trees), which
would also fix the terrain. Until that exists, the choice is "a blank tile or texture after a restore" against
"the tab being killed", and the owner's reports show no restore today to compare.

| Rank | Change | Saves | Risk | Notes |
| --- | --- | --- | --- | --- |
| 1 | **(done 2026-12-12)** **A. Close the characters' `ImageBitmap`s after their first upload** (`texture.onUpdate`, in `parseSkin`). | **~76 MB** (3 worn) | low | No look change, no hitch (`close()` is cheap). The kept file bytes (row 10) are the rebuild source after a context loss. Only helps where GLTFLoader uses bitmaps (not Safari under 17). Needs a re-draw check after `webglcontextrestored` (rebuild worn skins from `riderFiles`). |
| 2 | **(B done 2026-12-12)** **B. Free the sign atlas canvas after upload** (`onUpdate`: `cv.width = cv.height = 1`; repaint on context restore, `paintAtlas` is pure code). Optional B2: `SCALE` 2 to 1.5, or drop the top mip. | **33 MB**; B2 another 19 to 33 GPU | B low; B2 low-medium (lettering a little softer only at point-blank range: the base mip is only sampled when a panel is over 512 screen px tall) | The atlas is mostly sampled at mip 1 and below on a 585 px-tall buffer. B2 is the owner's call after a phone-preset screenshot (`tools/shot.cjs`). |
| 3 | **C1. GPU-compressed ground textures** (KTX2 / Basis, ASTC 4x4 on phones, BC7 on desktop, RGBA fallback). | **~84 MB** (111.8 to ~28; ASTC 6x6 would save ~100) | medium-high | The biggest single GPU item, and close to A in value but with far more risk and work. `docs/threejs.md` already notes it ("needs an encoder in the asset pipeline. Not done"); no `toktx` / `basisu` here. Hazards: the colour map's **alpha carries the height** that the layer blend reads (compression noise there shows as seams), normal xy in the nrm map, sizes must be multiples of 4 (they are), transcode time at boot (blocks the title screen; measure). Own task with before/after screenshots at the phone preset, day and sunset. |
| 3b | **C2. Use `ground/lite` (1024 px) on a touch phone even at High.** | **~67 MB** (111.8 to 44.7) | medium (a look change) | Only the needles and trail layers change (2048 to 1024 px): their density halves, 853 to 427 texels a metre at the 2.4 m and 2.3 m repeats; grass and leaves are 1024 already. The owner chose High and "much better graphics" is a standing goal, so this is only a fallback if C1 is too costly; do not do it unasked. |
| 4 | **C3. Load file textures as bitmaps and close them after upload**, instead of `TextureLoader`'s `HTMLImageElement`: one helper (`fetch` + `createImageBitmap`, `onUpdate` closes), used for ground, trees (ez-tree loads its own: needs a loader override or a post-pass), props, cards. | **0 to ~205 MB** | medium | **Measure first**: browsers may already purge decoded `<img>` surfaces after upload, in which case the saving is near 0 and the change only adds context-loss risk. Check Safari's Memory timeline on the phone with the ground textures in and out. If the decode copies are real this overtakes A and C1 in value. |
| 5 | **E. Tighten terrain tile eviction**: evict at about `wanted + 120` down to `wanted + 40`, not at 700 down to `wanted + 250`. | **~18 to 25 MB** (mean 38 to ~16) | low-medium | A tile rebuilds from `groundHeight` at about 1 ms and one a frame, already budgeted; the cost appears only when riding back (the `switch` stance, a friend left behind) over ground that was dropped. Test: ride 400 m, turn round, look for build lag in `tools/cpuframe.cjs`. |
| 6 | **(done 2026-12-12)** **D. Free the tree prototypes' JS copies after upload** (`attribute.onUpload(freeArray)` as `terrain.js` does; the LOD1 trunk shares its attributes with LOD0, so each attribute is freed once). | **~14.7 MB** | low | Nothing reads those arrays after boot (grepped all of `src/`, `editor/`, `tools/`, `tests/`: `forest.js` builds meshes from the geometries and bakes the atlas once; `tools/gpucost.cjs` reads only `.count`, which survives). Same context-loss caveat; the trees cannot be re-grown cheaply, so after a restore they would need a regrow (hundreds of ms on a phone) or a reload. |
| 7 | **C5. Tree bark roughness maps (3 x 1024 px) to 128 px or a constant** (a pre-made small file swapped in through the existing `vite.config.js` alias for `blank.jpg`, built with `sharp`). Option: bark normal maps to 512 px (12.6 MB). | **~16.5 MB** (+12.6) | low (roughness is 1.0 times a map that varies little; the normal to 512 is a visible-at-the-trunk change) | One shader program either way. Leaves (22.4 MB) at 512 px would save 16.8 but soften every leaf card: not recommended without screenshots. |
| 8 | **C6. Plants' textures to 512 px**: fern and grass_medium pairs (4 files, reach 56 and 34 m). | **16.8 MB** | low-medium (look) | All 14 props maps to 512 would save 58.7 MB but the rocks and stumps are what a bonk is aimed at, seen from a metre: keep those at 1024. They already arrive after the title screen. |
| 9 | **G. Drop the impostor bake's depth buffer**: bake into the render target, copy its colour into a depth-less target (`copyTextureToTexture`), dispose the bake target. | **10.5 MB** | low-medium | Boot-only code (never during a ride), but an extra mip generation and a changed atlas texture object: compare the far forest before and after (`tools/popmeter.cjs`, `shotset.cjs`). |
| 10 | **C7. Shadow map colour attachment.** three makes an RGBA8 colour target next to the depth texture for PCF (`WebGLShadowMap.js` line ~253). If a pre-made map without it is accepted, it saves a quarter to a half of row 13. | 16.8 (High), 37 (touch Ultra), 67 (Ultra) | medium: depends on three internals; unverified | Worth an hour's experiment, no more: if three re-creates the map, drop it. |
| 11 | **F. Cell caches**: forest cells 2600 to ~1300, ground-cover cells 1400 to ~800. **Leave the forest candidates cache (600) alone**: its live set (each live cell needs its 8 neighbours' candidates) is about that size. | ~7 + ~4 MB | low-medium (regeneration is 0.3 to 1 ms a cell; too small a cap would thrash) | Keep each cap above 2x the live ring (about 520 forest cells at 340 m, 440 to 530 cover cells at R = 10 to 11). |
| 12 | **H. Workshop**: free its canvases after upload (3.9 MB), or build the shop on first open (about 10 to 18 MB). | 4 to 18 | low-medium (a first-open stall; its build is already staged) | Low value; do it when someone is in `workshop.js` anyway. |
| 13 | **I. Do not keep the character bytes in RAM** (fetch from the service worker's cache on a pick). | 8.7 MB | low-medium, and it conflicts with A's rebuild source | Not recommended with A. |

Not worth it: MSAA 4 to 2 (saves ~21 MB but is a quality choice, `adapt.js` territory), Low-style cuts of
the shadow map. These are knobs, not "stream, use, drop".

### Order of work, if only some is done

1. **A and B (plus D)**: about 76 + 33 + 15 = 124 MB with no look change and no new files. One session,
   with the shared `webglcontextrestored` hook above written at the same time.
2. **Measure C3 on the phone** (is the decoded-image copy real? 0 to 205 MB). It decides whether C3 or C1
   (84 MB, a real project) is next; E (~20 MB, easy) can go in between.
3. **C1** as its own project, with the encoder in `tools/` and screenshots; then C5, C6 and G as they are met.

## Memory wins (built 2026-12-12: A, B, D and the restore hook)

The owner, 2026-12-03: "Let's wait to do the memory wins as a seperate build so we can test it and know if it is causing
issues. But I do want to do them eventually." Built as one separate, revertable change; **`?memwins=0` turns all of it off**
(`MEMWINS` in `src/memwins.js` is the default; the build line says `memwins` when on). `tests/memwins.test.mjs`.

- **A. Characters' bitmaps** (`rider/skin.js` `armSkin`): each texture's `onUpdate` reports its upload; once every texture
  sharing a picture (a `Source`: GLTFLoader can clone textures over one bitmap) is on the GPU, the `ImageBitmap` is closed
  (`memwins.js` `releaseAfterUpload`). Each Source remembers its glTF texture index. A rider switch is unchanged: a built
  character keeps its GPU textures, so switching back wears it with no decode; an evicted one is built afresh from the kept
  file bytes (`riderFiles`, row 10), as before. Pixar characters (no bitmaps) and Low-poly ones (papercraft drops the maps)
  are untouched.
- **B. Sign atlas canvas** (`world/signs.js` `atlasTexture`): shrunk to 1 x 1 in place after the upload; `Signs.restore()`
  paints the same canvas again (`paintAtlas(cv)`). The tutorial field's small atlas keeps its canvas.
- **D. Grown trees' arrays** (`world/trees.js` `armTreeArrays`, from `Forest`): every attribute and index of the fifteen
  grown prototypes goes on its first upload (bounding spheres made first). Only grown prototypes (`regrow`): Pixar
  (`toonTrees`), Low-poly and the mushroom trip's paper trees and giants keep theirs (the trip's are rebuilt per trip
  anyway); section trees and the tutorial field only add instances. `regrowTreeArrays` grows them again bit for bit
  (`__tf.memwins.regrowCheck()` with `?memwins=0` compares every array of a second growth: equal).
- **Restore** (`main.js` `restoreGraphics`; only with memwins on): three's own listeners make the new context and
  re-upload from CPU copies; ours then refill what has none, before any frame is drawn: terrain tiles dropped and
  rebuilt (their arrays were already freed on upload before this change, so a restore was broken before too), tree
  arrays regrown, the impostor atlas baked again (a render target), the sign canvas repainted, the sky's PMREM
  environment and the Workshop's baked again, a trip's set dropped (the sync frame builds it), and the worn characters
  decoded again from their kept bytes, one at a time (`rehydrateSkin`; fetched again if the bytes are gone:
  `riderFile`); built characters not worn whose pictures were closed are dropped from `Built` (a pick builds them
  again). While the context is down nothing updates, streams, compiles or draws (`frame` returns at once, the
  Workshop's idle build waits), and a loss during the restore makes the next restore start over. The ride pauses on the loss ("The device reset the graphics: restoring…"), says "Graphics
  restored · Resume when ready" after. A context lost while loading, or any step that throws, reloads the page.

### Measured (headless Chromium (Playwright's), SwiftShader software GL, 844 x 390, High, Rootbeer with HowLau and Gent, z 300, after 3 forced GCs; 3 runs each, medians)

| What | `?memwins=0` | memwins on | Difference |
| --- | --- | --- | --- |
| Bytes let go, counted at the free (`__tf.memwins.state.freed`) | 0 | bitmaps 75.6 MB (38 closed), sign canvas 33.0 MB, tree arrays 13.0 MB = **121.7 MB** | |
| Those three kinds still held (`__tf.memwins.held()`) | 123.3 MB | 1.7 MB (tree arrays not yet drawn: freed on their first draw) | -121.6 MB |
| Renderer process PSS (`/proc/<pid>/smaps_rollup`) | 363 MB (331, 363, 369) | 211 MB (188, 211, 216) | **-152 MB** |
| All browser processes PSS | 1015 MB (988, 1015, 1028) | 870 MB (843, 870, 875) | **-145 MB** |
| GPU process PSS (SwiftShader keeps "GPU" memory here) | 598 MB | 598 MB | 0 (as expected: nothing on the GPU changes) |
| `performance.memory.usedJSHeapSize` | 104.0 MB | 89.9 MB | -14.1 MB (the tree arrays; bitmaps and canvases are not on the JS heap) |
| CDP `Runtime.getHeapUsage` backingStorageSize | 80.9 MB | 67.9 MB | -13.0 MB |
| `renderer.info.memory` textures / geometries | 117 / 242 | 117 / 242 | none (the GPU copies stay) |

The renderer process falls by more than the 122 MB counted; the extra ~30 MB is unexplained (not measured), and the
runs vary by ±20 MB, so read it as "about 120 to 150 MB". On a phone the bitmaps and the canvas are the part that counts against the
tab; Safari before 17 gives GLTFLoader no ImageBitmaps (then A frees nothing). Not measured here: a real phone or GPU,
Safari, how often a phone actually drops the context.

Restore, measured in the same headless browser (`WEBGL_lose_context`: loseContext, then restoreContext): it comes back,
no console errors, the ride paused; on a machine under heavy load (load average ~40) the steps took terrain 0 ms, trees
5.1 s (regrow 2.7 s, atlas bake 2.4 s), signs 0.15 s, environment 0.26 s, Workshop 1.0 s, characters 17 s (glTF parse
and decode of three riders), the sync frame 1.8 s. SwiftShader and that load make these far slower than a phone's GPU
and CPU would be; nothing is timed on a phone yet. Also restored with no console error: a ride in a mushroom trip
(z 2850: the trip's set rebuilt), a rider
switched away and back before the loss (the closed character worn again from its GPU copy, no decode) and after it (a
new one built, the decoded-again one worn), and with the render loop running (no `?frames`): the ride stepped
while the context was down, and a second loss while the characters were decoding (the second restore did it all, no
page error). One browser alone, less load: the whole restore took 12.3 s (trees 2.8 s, characters 8.4 s, the sync
frame 1.0 s). The same free-camera view before the loss and after the restore (`t.view`, read from the canvas) shows
the same ground, trees, far forest, sign and textured riders; the pixel difference (mean 21/255) is the rider's paused
stance, a friend that moved and 12 s of wind sway, not a missing texture. Every rider picked once in turn: each one's
bitmaps closed (190 MB let go over the eight; 0 held each time). Only the default (Original) style is verified (the owner, 2026-12-12: the
other styles are undecided). A restore can log harmless "delete: object does not belong to this context"
warnings (WebGL warnings, not errors: things made before the loss, such as a trip's old set or a dropped character, are
disposed after it, and three's old listeners ask the new context to delete objects it never had).

## What cannot be streamed, and why

- The ground, tree and near-prop textures, the terrain tiles round the rider, the shadow map and the post
  targets are drawn every frame: dropping and re-making them is the hitch `docs/rules.md` warns about.
  They can only be made smaller.
- The characters load before the title screen (owner decision); they are only evicted when not worn.
- A download never has a time limit (owner decision): any streaming change here uses the existing no-timeout
  `fetch` path and the service worker.
- The first ride must be heard: the sound bed (row 21) and `sound.start()` on the first tap are untouched
  by everything above.

## What was not measured here (no GPU, no phone)

Resident GPU texture memory (all rows are arithmetic), decoded-image retention by Safari and Chrome (row 2),
MSAA and depth allocation on a mobile GPU (rows 11, 13), whether `HTMLImageElement` decode copies stay alive, whether iOS counts canvas backing stores (row 5)
against the tab, context-loss behaviour, real frame hitches from any eviction change, and the real
per-cell sizes of ground cover with props (only the cards were run) and of forest cells (estimated from the
placement code, not run). The forest candidate and cell cache sizes are estimates. Next step for any row:
`renderer.info.memory` at the start and after five minutes riding (the check the rule asks for), and the
pause menu's FPS readout on the phone around each change.

## Rules that must not break (moved from CLAUDE.md)

Original CLAUDE.md text, before the 2026-12-03 trim (`;the rest in the write-up` boilerplate dropped everywhere):

```
): hold in memory only what is needed soon; what can wait is fetched during the ride, prepared just before it is needed, used, then dropped. Preparing never blocks a frame (not ready in time = skipped quietly, as voices). What is needed every frame or is too slow to rebuild at the moment of use (shaders, nearby ground and tree textures, the riders, nearby terrain) stays loaded. The characters still load before the title screen; a download never gets a time limit. Details: `docs/rules.md`.
```
