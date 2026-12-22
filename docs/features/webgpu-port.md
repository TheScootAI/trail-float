# The WebGPU port (branch `webgpu-port`)

The owner: "Port it to webgpu on a new branch.  It is worth it". (`webgpu-proto.md` had recommended against it; that is
settled. Its CPU readout, its grass prototype and its headless flags still hold.)

**Scope**: Original with Clear Light on. The picture is to match today's WebGL build as closely as is practical. Gameplay,
physics, world generation and their tests are not touched. GPU-driven culling (compute) comes after the look is ported.

## Where it stands (2026-12-22)

| piece | file in `src/gpu/` | state |
| --- | --- | --- |
| renderer, switch, fog, sun, sky fill, shadow fade into the canopy dapple | `index.js` `kit.js` `atmosphere.js` `lights.js` | ported |
| shared foliage helpers: instances, wind, rider's push, shrink, LOD dither, leaf light | `foliage.js` | ported |
| sky dome (day, sunset, Clear Light's ranges) | `sky.js` | ported |
| ground, ruts strip, mushroom field's ground | `terrain.js` | ported |
| trees: leaves, bark, their shadows | `trees.js` | ported |
| grass and flower cards | `cover.js` | ported |
| ferns, grass clumps, rocks, logs, stumps, roots, lupines | `cover.js` | stand-in: three's conversion of the classic material (no shrink, wind or push; normal maps read wrong) |
| mushrooms | `trip.js` | stand-in, as above |
| water, great lakes | `water.js` | stand-in: a flat sheet |
| masts and turbines | `landmarks.js` | drawn in the ordinary haze |
| riders | `rider.js` | drawn, without Clear Light's sky fill |
| boards, structures, signs, finds, destinations, ambulance, workshop | none | three converts their classic materials; nothing to port, only to check |
| far trees (impostors) | `impostors.js` | **hidden**: the forest ends where the mid level does |
| animals, people on the trail | `herds.js` | **hidden** (their logic runs: they still speak and still cause what they cause) |
| dust, motes, spores, warning lights | `particles.js` `trip.js` `landmarks.js` | **hidden** |
| the trip's paper trees, twins and sky | `trip.js` | **never built** |
| light shafts, sun fans, bloom, speed blur, grade | `post.js` | **bypassed**: the renderer tone maps to the screen |

**Other art styles** are locked for players ("soon"; `?style=` is refused too) and are not ported. Forced past the lock on
this renderer: **Low-poly does not start** (`tripTerrain` has no photos to build from), **Pixar's ground is black** and its
animals and people are missing, **Cartoon** runs with the plain stand-ins (no toon shading). Use `?backend=classic` for them.

## Switches

- `?backend=webgpu` (default): `WebGPURenderer` on WebGPU. Where the browser has none, three takes its WebGL 2 backend by itself.
- `?backend=fallback`: the same renderer and materials with `forceWebGL`.
- `?backend=classic`: the old `WebGLRenderer` and the GLSL materials, unchanged: **the picture to match**, in the same build.
- `__tf.backend` and the FPS readout say what is really drawing.

## How it is built

**Beside, not instead.** The GLSL builders stay where they are and are the reference; `original-shader.test` and
`clearlight.test` still hash them, and main merges into this branch cleanly. Each builder begins with one line:

```js
const ported = kit.on && kit.propMaterial({ col, nrm }, range, plant);
if (ported) return ported;
```

`src/gpu/kit.js` is an empty object with `on: false` and no imports, so headless tests never load `three/webgpu`.
`src/gpu/index.js` (only `main.js` imports it) makes the renderer, awaits `init()` and fills the kit from the family files.
A kit function that returns null falls through to the classic material. **Every branch and every family file is in place**:
a package edits its own file in `src/gpu/` and, as a rule, nothing in `src/world/`.

When the last package is in and the owner has signed the picture off: delete the GLSL side, the kit's branches and the
`WebGLRenderer` path in one commit (the bundle carries both renderers until then), and rewrite the two hash tests.

**Global pieces no material has to ask for**
- Fog: `scene.fogNode` (`installFog`), over everything with `fog: true`, converted materials too. Reads `scene.fog`.
- Sun: `lights.js` replaces three's node for every `DirectionalLight`. On `env.sun` it does the shadow fade into the dapple
  and the low-sun ground lift and rim. A material talks to it by plain properties: `owNoCanopy`, `owOpen`, `owGround`,
  `owRim`, `owOneTap` (`lights.js` header).
- The baked sky as diffuse light on every Lambert and Phong material: WebGLRenderer does this, three's node versions do not
  (found by `--linear`: leaves were 15 to 18% too dark in the shade).
- Sky fill: `HemisphereLight` without r188's reflection of it (what `installShaderPatches` turned off).

**Shared helpers**: `live(holder)` a game uniform (`shared.uTime`) as a node; `perMaterial(name, type)` a number that differs
from material to material but not in the shader, read from `mesh.material.ow[name].value`; `ownMap()` the material's own
texture; `owNoise`, `owHash`, `owCanopyShade`, `owFog`, `sceneFog`; `place(mat, shape, shadowShape)`, `M`, `origin`,
`owShrink`, `owGroundWind`, `owSway`, `owPushLocal`, `owKeep`, `owLeafLight`, `LeafMaterial`, `unpremultiply`.
They are frozen while packages run: a package that needs a change says so in its report, it does not edit them.

## Rules for a TSL material here

1. **A build error does not throw.** three logs `TSL: ...` or `NodeBuilder: Material "..." is not compatible.` and draws a
   blank or plain material. Read the console of every shot (`shotset.cjs` prints it): no line may be new.
2. `a.mix(b, c)` and `a.smoothstep(b, c)` take the *factor* / the *x* as `a`. Use `mix(a, b, t)`.
3. The GLSL patches ran before the instance matrix, three's `positionNode` runs after it. Use `place()`: its shape works in
   the instance's own space, as the GLSL did, and it gives the shadow pass the same shape.
4. The shadow pass draws with a material of three's own: it takes `castShadowPositionNode`, `maskShadowNode`, and when
   `alphaTest > 0` the map's alpha times `colorNode.a`. So: `customDepthMaterial` and its GLSL are ignored; a dither goes in
   `opacityNode`, or in `maskNode` with `maskShadowNode = bool(true)`; never read `materialReference` in `colorNode` of a
   caster with an alpha test (it looks at the shadow material): `ownMap()`.
   WebGLRenderer also cuts the shadow of an `alphaToCoverage` material at 0.5, not at its `alphaTest`; here say so yourself
   (`trees.js` `uShadowCut`; crowns shaded a tenth more ground without it). `main.js` turns it on for leaves after they are made.
5. At most 8 vertex buffers and 16 attributes a draw on WebGPU (the matrix is one buffer, four attributes). Use the one `M`.
6. `normalNode` is in view space. Double-sided foliage must not flip on its back faces: `LeafMaterial` sees to it.
7. Points are one pixel on WebGPU: make instanced quads.
8. Materials of a family that share their nodes should share a `customProgramCacheKey` and take what differs by `perMaterial`:
   the shader is then built once. Without that each material is its own build (about the cost of a hitch when first seen).
9. An arrow in `If(cond, () => x.assign(y))` returns a node and three warns: use braces.
10. `texture.onUpdate` fires, `attribute.onUpload` never does (package "device").
11. three leaves a thing out of the picture, and says nothing, while its pipeline is being built ahead (`compileAsync`, `drawUnseen`).
    `memwins.js` `neverSkip`: a frame of the game builds it there and then, as WebGLRenderer does (the mushroom field stood without its
    ground after Start at). A whole frame's warm-up (`warmPrograms(..., true)`) builds in line for the same reason.
12. three's own source is the documentation: `node_modules/three/src/nodes`, `src/materials/nodes`, `src/renderers/common`.

## Looking at it

`node tools/shotset.cjs tools/webgpu_views.json --out DIR --backend webgpu|fallback|classic` takes the standard views;
each line prints `[what drew it]`. `tools/shot.cjs` takes the backend from the URL. WebGPU runs on SwiftShader's Vulkan; the
flags the other tools use give a WebGPU device whose canvas never shows, so the two get different browsers. The first run after
`node_modules/.vite` is cleared can hang on Vite's re-optimising: run it again. Software WebGPU takes about 2 s a frame and
`t.run` only queues it: both tools wait for the queue before the picture, but a loop of many `t.run` is as slow as that.

The other tools that launch a browser (`gpucost`, `popmeter`, `fademeter`, `cullcheck`, `cpuframe`, `swim`, `soundlevel`)
need `backend=classic` in their URL for now, and some read `WebGLRenderer` internals (package "device").

**The measure is `--linear`**: both renderers draw the scene into a half-float target, before any post, and the tool puts the
same plain curve on both, without the HUD:

```
node tools/shotset.cjs tools/webgpu_views.json --linear --backend classic --out A
node tools/shotset.cjs tools/webgpu_views.json --linear --backend webgpu  --out B
node tools/imgdiff.mjs A B --out DIFF      # DIFF/*.png is the difference x4: what is ported is black
```

It takes the ride's scene, so `title` and `workshop` show the trail there: compare those two without it. `?nopost` is **not** a
reference: the classic sky, water and impostors then reach the screen without tone mapping and the fog is mixed in after it,
so the sky comes out dark blue and far hills nearly black. Do not edit `src/` while a set runs (Vite reloads the page).

What it says today, bare ground alone (z 560, 1120, sunset 1040): mean difference 0.2 to 0.3 of 255 over 8 px blocks; what is
left is grain in the ground photos. Sunlit ground under trees and leaves in the shade match to 0.2 on their mean; a weave shows
there because the soft shadows' and the level-of-detail fades' dither falls on other pixels. The two port backends against each
other: under 0.5 on the still views (more after a ride of several frames, where the dither moves).
`?backend=classic` against `main`'s own build: 0.01 to 0.6.

Built `app.js`: 1,680 kB (534 kB gzipped) on `main`, 2,344 kB (717 kB) here while it carries both renderers.

Headless SwiftShader says nothing about speed, and nothing about a real device's driver.

## Work packages

Independent: each owns the files named and no two share one. `atmosphere.js`, `lights.js`, `foliage.js`, `index.js`, `kit.js`,
`main.js` belong to the coordinator. For all: read this file and the GLSL reference named, keep its numbers and names, day and
sunset, both backends. **Accepted when** the piece is black, or near it, in the `--linear` difference (above) of the named
views, those views look the same beside classic's default picture by eye, the console has no new line, a shot after
`t.run(9, { speed: 8 })` is clean, and `node tools/testsum.mjs original-shader clearlight docs`
passes, with the tests that name the files you edited (`grep -l <file> tests/*`: several read the source).

| package | owns | ports | look at |
| --- | --- | --- | --- |
| **impostors** (the biggest gap) | `impostors.js` | `forest.js` `_bakeImpostors`' leaf patch and `_makeImpostorMesh`'s `ShaderMaterial`. Set `impostors = true`: the bake then runs. `iPos`/`iData` are interleaved, tiles and sizes are arrays (`uniformArray`). Check the atlas first: viewport and scissor count from the top on WebGPU, `uv` of a target too. `1 - owHash` must stay the complement of `owKeep`. Lit by hand from `COLORS`: `fragmentNode` with `owFog`, or `outputNode`. May edit `forest.js` between those two functions if the atlas needs it | `forest`, `vista`, `sunset`; the band where mid level hands over (no doubled or missing trees) |
| **cover** | `cover.js` (below `cardMaterial`) | `rootMaterial`, `propMaterial`, `toonCoverMaterial('plant')` (the lupines). Packed normals: rebuild z, roughness from blue. `aRank` only on plants. Rocks, logs and stumps cast: check their shadows | `meadow`, `ride`, `ford`, `burn` |
| **water** | `water.js` | `makeWaterMaterial(false / true)`; `skyBand` is in `sky.js` | `ford`, `bridge`, `lake`, each at sunset too |
| **trip** | `trip.js` | `mushroomMaterial`, `Spores`, then `makePaperMaterial`, `paperCoverMaterial`, `tripSkyMaterial`; `trip = true` last. The warm-up in `main.js` (`warmPrograms`) is WebGL's: say in the report what it needs (`compileAsync` exists) | `mushrooms`; `?tripgo` |
| **herds** | `herds.js` | `skinned()` of `wildlife.js` and `traffic.js`: bones by `textureLoad`, 4 texels a bone, row `aSlot`; two bones a vertex; the clothes' palette; the unlit share as `emissiveNode`. Pose before the instance matrix: `place()`. The bone texture is rewritten each frame | an animal and a hiker close up and beyond 25 m, casting |
| **sprites** | `particles.js`, `landmarks.js` | dust, motes, the landmarks' lights as instanced quads that keep the classic size in pixels; `farFog` (steel, wires) by `outputNode` with `fog = false` and `sceneFog()`. Dust rewrites its attributes each frame through the returned object's geometry. (Spores are "trip"'s; say how you made quads) | `tower`, `ride`, `sunset` |
| **rider** | `rider.js` | `riderSkyLight(mat)`: patches a classic material in place; three honours node properties set on one (`emissiveNode`), before its first draw. Then look at every character, the boards, the Workshop (its own scene, `PMREM`), the title, a wipe-out, the ambulance's fade (`alphaHash`) beside classic and fix what differs | `title`, `workshop`, `ride` |
| **post** | `post.js` | `src/post.js` whole: shafts, fans (`env.fanState`), bloom, speed blur, grade, vignette, dither, exposure, the shed ladder, MSAA scene target. Same constructor and methods, or `RenderPipeline` inside them. Until it lands, `main.js` renders straight to the screen; a `Post` class turns itself on. Do it after impostors: it changes every picture | all, day and sunset |
| **device** | `src/memwins.js`, the tools above | what WebGL gave for free: `onUpload` frees (terrain tiles, trees), a lost device (today: one reload), first-seen hitches (pipelines are made in the frame: count them, propose a warm-up), `?backend=classic` in the other tools, and the tools' counters on `renderer.info`. Report changes needed in `index.js` / `main.js` | a 10 minute ride's memory |

**Order**: impostors, cover, water, herds, sprites, rider, trip, device in parallel; then post; then a whole-ride comparison and
an owner build beside today's; then the cut-over; then compute culling (grass first: `webgpu-proto.md`).
**After each merge** the coordinator retakes the standard views on both backends.

## Inventory: everything that depends on the renderer

- `src/main.js`: the renderer, `installShaderPatches`, context loss (`gl`, `restoreGraphics`), `Post`, `warmPrograms` and
  `tripKit` (`renderer.compile`, `info.programs`, a `WebGLRenderTarget`), `debugInfo` (`info.render`), `info.reset()`, `__tf`.
- `src/world/env.js`: chunk patches (fog, shadow fade, one-tap foliage shadow, low sun, hemisphere's gloss, headlight skip),
  sky, sun fans, motes, trip sky, `bakeEnvironment` (PMREM). `src/world/paper.js`, `src/toon/*`: other styles.
- `src/world/terrain.js`: ground, ruts variant, trip variant, paper ground. `src/world/trees.js`: leaf, bark, depth, paper.
- `src/world/forest.js`: casters switched on in `onBeforeShadow`, impostor bake and material, a trip's second set.
- `src/world/groundcover.js`: cards, props, roots, toon and paper cover. `src/world/mushrooms.js`: caps, spores.
- `src/world/water.js` (also `greatlake.js`), `landmarks.js` (far fog, lights), `wildlife.js`, `traffic.js` (bone textures).
- `src/rider/skin.js` (sky fill), `dust.js`, `board.js` (headlight: a `SpotLight`, needs nothing).
- `src/post.js` (four passes and their targets), `src/workshop.js` (PMREM twice, its own render), `src/memwins.js` (frees).
- `tools/shot.cjs`, `shotset.cjs` (done); `gpucost`, `popmeter`, `fademeter`, `cullcheck`, `cpuframe`, `swim` (not).
- Tests: `original-shader`, `clearlight` hash the GLSL.
