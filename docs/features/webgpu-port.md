# The WebGPU port

The owner: "Port it to webgpu on a new branch.  It is worth it". (`webgpu-proto.md` had recommended against it; that is
settled. Its CPU readout, its grass prototype and its headless flags still hold.)

**Scope**: Original with Clear Light on. The picture is to match today's WebGL build as closely as is practical. Gameplay,
physics, world generation and their tests are not touched. GPU-driven culling (compute) comes after the look is ported.

## Where it stands (2026-12-23)

**Live since 2026-12-23** (the owner: "Push your changes live"). The classic renderer stays in the bundle as the way back
(`?backend=classic`); the cut-over below has not happened.

**Nothing has been verified on a real GPU or phone.** Every check so far is headless Chromium drawing in software, which
says nothing about speed or about a real device's driver.

Every family in `src/gpu/` is ported. "Ported" means the code is in and merged, not that the picture has been signed off.

| piece | file in `src/gpu/` | notes |
| --- | --- | --- |
| renderer, switch, fog, sun, sky fill, shadow fade into the canopy dapple, headlight beam | `index.js` `kit.js` `atmosphere.js` `lights.js` | |
| shared foliage helpers: instances, wind, rider's push, shrink, LOD dither and fades, leaf light | `foliage.js` | |
| sky dome (day, sunset, the ranges and LOOK2's horizon) | `sky.js` | |
| the ring world's band, planet and moon (`ringworld.md`) | `ring.js` | |
| ground, ruts strip, mushroom field's ground | `terrain.js` | |
| trees: leaves, bark, their shadows | `trees.js` | |
| far trees: atlas bake and billboards | `impostors.js` | |
| grass and flower cards, ferns, grass clumps, rocks, logs, stumps, roots, lupines | `cover.js` | |
| water, great lakes, LOOK2's mirror and the wet band on ford slabs | `water.js` | |
| animals, people on the trail | `herds.js` | posed by their bone textures |
| masts and turbines (steel over the haze, warning lights) | `landmarks.js` | |
| dust, motes, the sprite quads | `particles.js` | |
| mushrooms, spores, the trip's paper trees, rocks, stumps, logs and sky | `trip.js` | |
| riders' sky fill | `rider.js` | |
| light shafts, sun fans, bloom, speed blur, grade, shed ladder | `post.js` | |
| what `WebGLRenderer` did by itself: memory frees, kept shaders, warm-up, lost device | `../memwins.js` | below |
| boards, structures, signs, finds, destinations, ambulance, Workshop | none | three converts their classic materials; nothing to port, only to check (the Workshop takes `kit.PMREMGenerator`) |

`standin.js`'s `hidden` is left only where nothing should draw: the sun fan meshes (post draws the fans) and the herds'
classic depth material.

**Other art styles** are locked for players ("soon"; `?style=` is refused too) and are not ported: `coverMaterial` (other
than plants) and `paperCoverMaterial` (plants) still return null for them. Forced past the lock on this renderer, as seen on
2026-12-22 and **not rechecked since** the later packages: Low-poly did not start (`tripTerrain` has no photos to build
from), Pixar's ground was black and its animals and people were missing, Cartoon ran with plain materials (no toon
shading). Use `?backend=classic` for them.

**Left to do**: look at every character, the boards, the Workshop, the title, a wipe-out and the ambulance's fade
(`alphaHash`) beside classic (no record that this was done); a whole-ride comparison; an owner build beside today's; the
owner signing the picture off; then the cut-over (below); then GPU-driven culling in compute (grass first: `webgpu-proto.md`).

## Switches

- `?backend=webgpu` (default): `WebGPURenderer` on WebGPU. Where the browser has none, three takes its WebGL 2 backend by itself.
- `?backend=fallback`: the same renderer and materials with `forceWebGL`.
- `?backend=classic`: the old `WebGLRenderer` and the GLSL materials, unchanged: **the picture to match**, in the same build.
- `__tf.backend` and the FPS readout say what is really drawing.

## How it is built

**Beside, not instead.** The GLSL builders stay where they are and are the reference; `original-shader.test` and
`clearlight.test` still hash them, and main merges into this branch cleanly. A look change goes into both sides,
with the same numbers (LOOK2, `?look=0`, is in both). Each builder begins with one line:

```js
const ported = kit.on && kit.propMaterial({ col, nrm }, range, plant);
if (ported) return ported;
```

`src/gpu/kit.js` is an empty object with `on: false` and no imports, so headless tests never load `three/webgpu`.
`src/gpu/index.js` (only `main.js` imports it) makes the renderer, awaits `init()` and fills the kit from the family files.
A kit function that returns null falls through to the classic material. A change to the port goes in the family's file in
`src/gpu/` and, as a rule, not in `src/world/`.

When the owner has signed the picture off: delete the GLSL side, the kit's branches and the
`WebGLRenderer` path in one commit (the bundle carries both renderers until then), and rewrite the two hash tests.

**Global pieces no material has to ask for**
- Fog: `scene.fogNode` (`installFog`), over everything with `fog: true`, converted materials too. Reads `scene.fog`.
- Sun: `lights.js` replaces three's node for every `DirectionalLight`. On `env.sun` it does the shadow fade into the dapple
  and the low-sun ground lift and rim. A material talks to it by plain properties: `owNoCanopy`, `owOpen`, `owGround`,
  `owRim`, `owOneTap` (`lights.js` header).
- The baked sky as diffuse light on every Lambert and Phong material: WebGLRenderer does this, three's node versions do not
  (found by `--linear`: leaves were 15 to 18% too dark in the shade).
- Sky fill: `HemisphereLight` without r188's reflection of it (what `installShaderPatches` turned off).

**Shared helpers** (`atmosphere.js`, `foliage.js`): `live(holder)` a game uniform (`shared.uTime`) as a node;
`perMaterial(name, type)` a number that differs from material to material but not in the shader, read from `mesh.material.ow[name].value`; `ownMap()` the material's own
texture; `owNoise`, `owHash`, `owCanopyShade`, `owFog`, `sceneFog`; `place(mat, shape, shadowShape)`, `M`, `origin`,
`owShrink`, `owGroundWind`, `owSway`, `owPushLocal`, `owKeep`, `owCover`, `intoSamples`, `fadeLevels`, `owLeafLight`,
`LeafMaterial`, `unpremultiply`; `smoothBias` (`cover.js`); `quads`, `atPoint` (`particles.js`). Every family leans on
them: a change there is checked across all the views.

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
10. `texture.onUpdate` fires, `attribute.onUpload` never does by itself (`memwins.js` `callUploads` calls it).
11. three leaves a thing out of the picture, and says nothing, while its pipeline is being built ahead (`compileAsync`, `drawUnseen`).
    `memwins.js` `neverSkip`: a frame of the game builds it there and then, as WebGLRenderer does (the mushroom field stood without its
    ground after Start at). A whole frame's warm-up (`warmPrograms(..., true)`) builds in line for the same reason.
12. three's own source is the documentation: `node_modules/three/src/nodes`, `src/materials/nodes`, `src/renderers/common`.
13. A render target's rows count from the top, on both backends, and so do its viewport and `uv` (`impostors.js`, `post.js`).
14. The billboards' fade must stay the complement of the mesh's, or trees double or vanish at the hand-over: `owCover` with
    `intoSamples` against `fadeLevels` (LOOK2), `1 - owHash` against `owKeep` (`?look=0`).
15. A scan's packed normals: rebuild z, roughness from blue (`cover.js` `packedNormal`).
16. A classic material can be patched in place by setting node properties on it (`emissiveNode`) before its first draw
    (`rider.js`).
17. WebGPU has 1 or 4 samples (Medium's 2 become 4) and cannot resolve depth: the sun fans read the first sample, so a change
    of the sample count builds that shader again (`post.js` header).
18. Instanced sprites take the classic size in pixels (`particles.js` `quads`, `atPoint`).

**What the renderer needs done by hand** (`src/memwins.js`, installed by `index.js`; it changes three r188's private
managers, whose shape `tests/memwins.test.mjs` holds): upload callbacks run; a disposed geometry takes its render objects
along; shaders and pipelines stay once made; no thing is skipped while its pipeline is built. `drawUnseen` builds both
passes' pipelines before a thing is seen: behind the title screen in idle steps (`?nowarm`: off), and for a mushroom trip.
A lost device reloads the page and keeps the ride; lost twice in a minute, it comes back on WebGL 2; then it stops
(`lostPlan`).

**Before calling a change here done**: the piece is black, or near it, in the `--linear` difference (below) of the views that
show it, those views look the same beside classic's picture by eye, day and sunset, on both backends, the console has no new
line, a shot after `t.run(9, { speed: 8 })` is clean, and `node tools/testsum.mjs original-shader clearlight docs` passes,
with the tests that name the files edited (`grep -l <file> tests/*`: several read the source). After merging `main` in,
retake the standard views on both backends.

## Looking at it

`node tools/shotset.cjs tools/webgpu_views.json --out DIR --backend webgpu|fallback|classic` takes the standard views;
each line prints `[what drew it]`. `tools/shot.cjs` takes the backend from the URL. WebGPU runs on SwiftShader's Vulkan; the
flags the other tools use give a WebGPU device whose canvas never shows, so the two get different browsers. The first run after
`node_modules/.vite` is cleared can hang on Vite's re-optimising: run it again. Software WebGPU takes about 2 s a frame and
`t.run` only queues it: both tools wait for the queue before the picture, but a loop of many `t.run` is as slow as that.

The other tools that launch a browser (`gpucost`, `popmeter`, `fademeter`, `cullcheck`, `cpuframe`, `swim`, `soundlevel`)
take a backend too, **classic unless told**; on the new renderer `gpucost` reports less (its header says what).
`node tools/gpuride.cjs` counts what a long ride costs on any backend (webgpu unless told), with no frame time: pipelines
built in the frame and by whom, shader builds, and what is alive (geometries, buffers, textures, heap) every 400 m.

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

Measured on 2026-12-22, before the later packages and the look passes (LOOK2), and not retaken. Bare ground alone
(z 560, 1120, sunset 1040): mean difference 0.2 to 0.3 of 255 over 8 px blocks; what is
left is grain in the ground photos. Sunlit ground under trees and leaves in the shade match to 0.2 on their mean; a weave shows
there because the soft shadows' and the level-of-detail fades' dither falls on other pixels. The two port backends against each
other: under 0.5 on the still views (more after a ride of several frames, where the dither moves).
`?backend=classic` against `main`'s own build: 0.01 to 0.6.

Built `app.js` on the same day, same caveat: 1,680 kB (534 kB gzipped) on `main`, 2,344 kB (717 kB) here while it carries both
renderers.

## Work packages (all merged, 2026-12-22)

| package | file | commit |
| --- | --- | --- |
| impostors | `impostors.js` | `3ceb70a` |
| cover | `cover.js` | `e34b4e2` |
| water | `water.js` | `5794d30` |
| herds | `herds.js` | `bbc1ef2` |
| sprites | `particles.js`, `landmarks.js` | `0656108` |
| rider | `rider.js` | `502bf0d` |
| trip | `trip.js` (on since `4b066c4`) | `63fec97` |
| post | `post.js` | `f304abb` |
| device | `src/memwins.js`, the measuring tools | `5ac2bd0` `98352f3` |

## Inventory: everything that depends on the renderer

- `src/main.js`: the renderer, `installShaderPatches`, context loss (`gl`, `restoreGraphics`), `Post`, `warmPrograms` and
  `tripKit` (`renderer.compile`, `info.programs`, a `WebGLRenderTarget`), `debugInfo` (`info.render`), `info.reset()`, `__tf`.
- `src/world/env.js`: chunk patches (fog, shadow fade, one-tap foliage shadow, low sun, hemisphere's gloss, headlight skip),
  sky, sun fans, motes, trip sky, `bakeEnvironment` (PMREM). `src/world/paper.js`, `src/toon/*`: other styles.
- `src/world/terrain.js`: ground, ruts variant, trip variant, paper ground. `src/world/trees.js`: leaf, bark, depth, paper.
- `src/world/forest.js`: casters switched on in `onBeforeShadow`, impostor bake and material, a trip's second set.
- `src/world/groundcover.js`: cards, props, roots, toon and paper cover. `src/world/mushrooms.js`: caps, spores.
- `src/world/water.js` (also `greatlake.js`), `watermirror.js` (reads the billboards' pictures back), `landmarks.js` (far fog, lights), `wildlife.js`, `traffic.js` (bone textures).
- `src/rider/skin.js` (sky fill), `dust.js`, `board.js` (headlight: a `SpotLight`; its
  beam's shape is `beamGLSL` there and `BeamLightNode` in `src/gpu/lights.js`).
- `src/post.js` (four passes and their targets), `src/workshop.js` (PMREM twice, its own render), `src/memwins.js` (frees).
- `tools/`: `shot.cjs`, `shotset.cjs`, `gpuride.cjs`, `gpucost`, `popmeter`, `fademeter`, `cullcheck`, `cpuframe`, `swim`,
  `soundlevel` all take a backend.
- Tests: `original-shader`, `clearlight` hash the GLSL (rewritten at the cut-over); `memwins` holds three's private managers.
