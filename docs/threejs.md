# three.js r188: what the documentation says that matters here

Moved out of `CLAUDE.md`. threejs.org is not reachable from the cloud environment. The API docs are generated from
the JSDoc in `node_modules/three/src` and `examples/jsm` (exactly our version: read those),
and the manual is in the three.js GitHub repo (`manual/en/*.html` at tag r180 via
`raw.githubusercontent.com`). Findings from a review of r187, with what was done:

- **Shadows**: the shadow pass runs inside every `renderer.render(scene, camera)`.
  `renderer.shadowMap.autoUpdate = false` + `needsUpdate = true` renders the map on chosen
  frames only, and a stale map stays world-consistent because its matrix only changes when
  it renders. Not used: the rider's own shadow would lag at speed. PCF is a fixed five
  fetches. The shadow pass never culls a mesh with `frustumCulled = false`, so shadow
  cost is whatever you put in those meshes: hence the thinned shadow-only casters.
  `PCFSoftShadowMap` is deprecated since r186 (it warns and falls back to `PCFShadowMap`).
  A two-cascade `SunLight` addon exists (`examples/jsm/lights/SunLight.js`).
- **InstancedMesh** is frustum-tested as one sphere, never per instance; `count = 0` skips
  the draw. `needsUpdate` with no `updateRanges` uploads the whole capacity, so always
  `addUpdateRange`. **BatchedMesh** is not a win here: one shared material and attribute
  layout, a sub-draw per instance, and JS culling and sorting on every pass.
- **Programs are keyed on the bound render target.** `renderer.compileAsync(scene, camera)`
  only prevents first-use hitches if the scene target is bound when it is called, and it
  does not cover shadow depth materials.
- **MeshStandardMaterial** pays a `dfgLUT` fetch, multiscatter and indirect specular per
  fragment; Lambert's direct term is one dot product. Foliage and cards are already Lambert;
  terrain, bark and solid props are Standard. The main scene has an environment map (the
  sky, `env.js`) as well as the HemisphereLight; since r188 the ambient / hemisphere lights
  would reflect too, which `installShaderPatches()` turns off (see the r188 section).
- **`alphaToCoverage`** works on a multisampled `WebGLRenderTarget` (not only the canvas)
  and smooths `alphaTest` edges; changing it needs `material.needsUpdate`. On for tree
  leaves on presets with MSAA (smoother silhouettes); tried on grass cards and dropped,
  it thinned the blades.
- **UnrealBloomPass** ignores its `resolution` argument (always half the composer size) and
  costs 13 full-screen draws. **GTAOPass** re-renders the scene with a normal material unless
  given a G-buffer.
- **KTX2Loader**: transcoder in `examples/jsm/libs/basis/`, call `detectSupport(renderer)`
  before loading, dimensions must be multiples of four. Would cut GPU memory for the eight
  ground textures; needs an encoder in the asset pipeline. Not done.
- **WebGPURenderer** ignores `onBeforeCompile` and `ShaderChunk` edits: moving this project
  is a rewrite of every shader patch in TSL, not a switch.

## The r188 upgrade (2026-12-21)

Reviewed: a diff of the npm packages 0.187.0 and 0.188.0 (`src/` and the `examples/jsm` files
we import: GLTFLoader, BufferGeometryUtils, UnrealBloomPass, Pass, RoomEnvironment,
OrbitControls) and the wiki's Migration Guide, "187 → 188". What touched this game:

- **Ambient and hemisphere lights reflect on Standard materials** (#35580: `lights_pars_begin`
  `getIndirectLightRadiance`, used by `lights_fragment_begin`). With our sky environment map
  plus the HemisphereLight the fill was reflected twice: shade went grey-blue and washed out
  (trailhead luma 62.5 to 68.4, sunset 58.4 to 64.0, half the pixels changed). The guide says
  "consider lowering its `intensity`", but that also dims the hemisphere's diffuse fill, so
  `installShaderPatches()` instead wraps the `RE_IndirectSpecular` block of
  `lights_fragment_begin` in `#define getIndirectLightRadiance( v, n, r ) vec3( 0.0 )` ...
  `#undef`: only the environment map reflects, as in r187 (and it saves that lookup's
  `dFdx` / `dFdy` and two `sqrt` per Standard pixel; not measured, no GPU). Shots after:
  within 0.4 mean and about 1% of pixels of r187, which is the noise floor (two shots of
  the same r188 build differ by 0.1 to 0.5). Undo: delete that block of `installShaderPatches()`. It also
  covers the forest's bake scene (`forest.js`, an AmbientLight), as ShaderChunk is global.
- **`iblIrradiance` is gone**, environment irradiance goes to `irradiance` and
  `RE_IndirectSpecular()` lost its `irradiance` argument (#35570). No patch of ours used
  either (`skin.js` appends after `lights_fragment_end`, still fine).
- **Multi-bounce AO** (#35586): only with an `aoMap`; no material or `.glb` of ours has one.
  Never raise `aoMapIntensity` above 1.
- **`LightProbe` no longer lights** (#35615), `Object3D.DEFAULT_MATRIX_*` deprecated, many
  examples removed (SSR, Water2, TAA, GammaCorrectionShader, SSAO / GTAO / SAO passes, ...):
  none used here. `Float16BufferAttribute` needs `Float16Array`: not used.
- Other shader text: shadow-map, dfg and LTC fetches are `textureLod(..., 0.0)` now; the
  shadow line our fade patch replaces did not change.
- `setPixelRatio` returns early on an unchanged ratio; viewport and scissor round instead of
  floor (a 1 px edge at a fractional ratio). `mergeVertices` was rewritten (same result
  for our uses). Unchanged: `Timer`, the shadow map code (`PCFShadowMap` rule stands).
- `tests/original-shader.test.mjs` now also fails if any patch target is missing from
  three's text (env.js warnings, the headlight patch, trees.js's leaf regex, and every
  `replace('#include <x>'` in `src/`). Its hash (and `clearlight.test.mjs`'s) moved by the 11
  chunks whose built text three changed (`iridescence_fragment` changed only in a comment, which
  the build strips) and by the patch above, in `lights_fragment_begin`; no `env:`, `terrain:`,
  `water:` or post piece moved.

## renderer.info (moved from CLAUDE.md "Verifying changes")

4. `renderer.info.autoReset` is off and `frame()` resets it once per frame, so the
   frame-rate readout (F, or the FPS button in the pause menu) counts the whole frame.
   In `__tf` scripts call `info.reset()` yourself before the frame you measure.

## Where to read (moved from CLAUDE.md)

threejs.org is not reachable here: read `node_modules/three` (our version) and `docs/threejs.md` before
touching shadows, instancing or materials.
