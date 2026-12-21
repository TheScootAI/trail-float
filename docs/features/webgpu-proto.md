# WebGPU prototype and the CPU-vs-GPU readout

The owner: "Are we using webgl or webgpu?" (WebGL: `THREE.WebGLRenderer`, `src/main.js`), then "I am not worried about
supporting older phones.   You don't think it has a lot of improved features like the imposters for distant trees and such?"
The game already has impostors for distant trees, in WebGL (`forest.js`); what WebGPU adds is compute shaders (culling and
instance lists built on the GPU, indirect draws) and a different, possibly cheaper, cost per draw call. The plan the
coordinating session proposed and was told to go ahead with: (1) find out whether the game is CPU-bound or GPU-bound on the
owner's phone and iPad, (2) a small prototype of GPU-driven culling for one layer, the grass, to show what it gains.

## The CPU readout (in the game)

The pause menu's **FPS** readout (key F) now has two more lines between the frame rate and the preset line (an
illustration of the format, not a measurement):

```
24 fps (worst 52 ms)
CPU 9.1 of 41.7 ms: GPU-bound
world 3.2 game 2.0 draw 3.9
high  2532x1170  1.06M tris  155 calls
```

`main.js` `frame()` times the JavaScript of each animation frame with `performance.now()`, only while the readout is on
(off: not one extra call). The parts, means over the same half second as the fps (`CpuMeter`, `src/fpsmeter.js`):

- **world**: `present()`'s world updates, from `terrain.update` to `env.update`: the ground tiles, the forest (culling, LOD
  cross-fades, instance buffers), the ground cover (grass and prop culling, instance buffers), water, structures, signs, ruts,
  landmarks, skills, wildlife, traffic, sky. This is the part a GPU-driven culling could take off the CPU.
- **game**: the rest of the frame's update: input, the simulation tick (board, friends, traffic logic), the HUD, sound.
- **draw**: `render()`: three.js walking the scene, sorting, setting uniforms and issuing the WebGL calls for every pass
  (shadows, the main pass, post). WebGPU's lower cost per draw would show here.

### How to read it

- Second line: **CPU ms** is all three added, **of N ms** the real time between frames (1000 / fps), then the verdict.
  Third line: the three parts. (Two short lines: on a phone held sideways the readout sits beside the speed digits. The
  preset line under them, older and wider, does run into the speed digits there: left as it was.)
- `smooth`: 55 fps or more: nothing to find.
- `CPU-bound`: the CPU ms is at least 75% of the frame interval, or more than a 60 Hz frame's whole 16.7 ms (Safari then
  snaps the frame rate to 30, so 20 ms of CPU shows as 30 fps with the CPU at only 60% of the interval: still the CPU).
  The JavaScript is what holds the frame rate down: a faster GPU would not help; less work in world / game / draw would.
  A big **world** share is what a WebGPU compute culling would remove; a big **draw** share is what WebGPU's cheaper draw
  calls (and fewer draws) would cut.
- `CPU and GPU`: 10 to 16.7 ms of CPU, under 75% of the interval: both are heavy; fixing either alone gains a little.
- `GPU-bound`: the CPU ms is well under both and the fps is still low. The GPU (pixels, shadows, post, overdraw of grass
  and leaves) is the limit, or the browser's own work outside our callback. Moving culling to the GPU would not make this
  faster (it adds GPU work); fewer pixels (Detail), fewer shadow casters, cheaper post would.
- `30 Hz cap`: the browser hands out a steady 30 frames a second (iOS Low Power Mode, some browsers) and the CPU is
  light: the frame rate says nothing about the work. Turn Low Power Mode off and read it again.
- Read it riding through a thick forest stretch and a meadow, on High, for a few seconds each, and send the two lines.
- Not counted: the browser's compositing, garbage collection between frames, and the GPU driver's work on its own thread.
  Safari can block inside a WebGL call when its command queue is full: that wait lands in **draw**, so a draw far over the
  others on a GPU-bound phone can be GPU time showing through.
- Headless here (software GL, Low, 320 x 160, autopilot at z 120), in the first format: `3 fps (worst 400 ms)`, CPU 12.0 ms
  (world 2.7, game 3.4, draw 5.9) of 391.6 ms: `CPU and GPU`. The software rasteriser is the real limit there (the GPU process, outside the
  callback); the verdict says "CPU and GPU" only because this desktop's CPU spends 12 ms in our JavaScript. It shows the
  lines work, not what a phone does.

Tests: `tests/hud.test.mjs` ("the CPU line", "the CPU verdict"). The rules: `cpuVerdict` in `src/fpsmeter.js`.

## Baseline: how much CPU the culling costs today (2026-12-21, no GPU)

`node tools/cpuframe.cjs --q high --z <z> --seconds 6 --draw --w 211 --h 98` (software GL, this desktop; a phone's CPU is
about 3 to 5 times slower). Microseconds a frame, mean / p95, riding the autopilot at 7 m/s:

| part | z 120 (forest) | z 500 (meadow) |
| --- | --- | --- |
| terrain (ground tiles) | 242 / 2200 | 243 / 2000 |
| forest (trees: cull, LOD, instance buffers) | 121 / 800 | 184 / 1200 |
| cover (ground cover: new cells, cull, instance buffers) | 189 / 1600 | 602 / 2400 |
| the other world updates (water ... env) | 75 | 140 |
| sim (the tick: board, friends, traffic logic) | 677 / 1200 | 755 / 1500 |
| draw (render submission, every pass) | 2401 / 3400 | 3279 / 4300 |
| total | 3705 / 6100 | 5203 / 9100 |
| draw calls, triangles | 266, 1.41M | 229, 0.84M |

`cover` is mostly making new 12 m cells (land.js queries for every plant), not culling. The culling alone, measured by
forcing a re-cull with every cell already made (`cullPos` set to NaN, then `update`): all 28 ground-cover layers 0.48 ms
(p95 0.7) at z 120 and 0.68 ms (p95 1.2) at z 500; the forest 0.10 to 0.15 ms. Riding at 7 m/s the ground cover re-culls 4
times a second (the 2.5 m / 9 degree margins), so culling costs about 0.1 to 0.15 ms a frame on average here, with a 0.5 to
1.2 ms spike on the frames that re-cull: on a phone perhaps 0.5 ms a frame and 2 to 5 ms spikes. That is the most a
GPU-driven culling of the ground cover and the trees could take off the CPU. Render submission is by far the biggest CPU
item (2.4 to 3.3 ms here, perhaps 7 to 16 ms on a phone; an upper bound: software GL can block inside a call). Not
measured: anything on a real GPU.

## The prototype: `proto/webgpu/`

A page of its own, not part of the game (nothing in `src/` imports it): three r188's `three/webgpu` `WebGPURenderer`
drawing the game's own grass, High, along 300 m of trail (z 350 to 650: the meadow at z 496 and forest either side,
24,915 blades), from a chase camera riding the trail at 7 m/s. Two paths, a button for each. Both run on
`WebGPURenderer`: they compare the culling method only, and say nothing about WebGL's render submission against WebGPU's.

- **A, the game's way today.** `grasscull.js` `cellCull` and `ViewWatch` are `GroundCover.update`'s culling, ported: a
  sphere per 12 m cell with the 2.5 m / 9 degree margins, a ranked layer's leading share by the cell's nearest distance,
  re-culled only when the camera moved or turned that far. The visible cells' matrices (16 floats), tints and ranks are
  copied into instance buffers and uploaded (the used range), one instanced draw.
- **B, GPU-driven.** Every blade is in a storage buffer once (8 floats: position, yaw, width, height, tint, rank). Each
  frame a 1-thread compute pass writes the indirect draw's five arguments (index count 18, instance count 0, ...), a second
  runs one thread per blade: its own ranked range (the game's shrink ends at 0.98 of it), then its bounding sphere against
  the camera's six frustum planes; a survivor takes a slot with `atomicAdd` on the instance count and writes its id there.
  The mesh draws with `drawIndexedIndirect` from that buffer; its vertex shader reads `ids[instance_index]` and the blade.
  The CPU never knows the count (the page reads it back twice a second for the readout only).

Both paths share one material (the game's grass card texture, its tint, darker at the base, the game's distance shrink;
unlit: lighting, wind, the board's push are not ported). The ground under it is `land.js` `groundHeight` on a 2 m grid.

Files: `index.html`, `main.js` (the page), `grassfield.js` (the grass loop of `groundcover.js _genCell`, ported line for
line without three.js: same seeds, same spot and clearance rules, thinning, burn and mushroom-field cuts; plus `densify`
for the synthetic counts and `packCompact`), `grasscull.js` (path A's cull, path B's test in float32 as
`bladeVisible` / `cullReference`, `frustumPlanes`), `headless.cjs` (the checks below), `vite.config.js` (its own build).

### How three r188 does it

- `geometry.setIndirect(new THREE.IndirectStorageBufferAttribute(new Uint32Array(5), 5))`: `WebGPUBackend.draw` then calls
  `drawIndexedIndirect` (indexed geometry: index count, instance count, first index, base vertex, first instance) or
  `drawIndirect` (four). Example: `examples/webgpu_struct_drawindirect.html`; `examples/jsm/pipelines/MeshletDrawingPipeline.js`
  culls on the GPU into indirect arguments.
- Compute: `Fn(() => { ... })().compute(n)` (three adds the `instanceIndex < n` bounds check itself), `renderer.compute(node)`
  before `renderer.render` in the same frame. `storage(attr, 'uint', 5).toAtomic()` for the counter, `atomicAdd` returns the
  old value (the slot); `storage(...).toReadOnly()` for anything the vertex stage reads.
- Read back: `renderer.getArrayBufferAsync(attribute)`. GPU time: `new THREE.GPUTimer(renderer)`, `begin()` / `end()`
  (a promise of `{ delta }` ms, `null` without `timestamp-query`); r188 removed `resolveTimestampsAsync` and `trackTimestamp`.
- Without WebGPU, `WebGPURenderer` falls back to WebGL 2 silently: `renderer.backend.isWebGPUBackend` tells; the page then
  says "WebGL 2 fallback: no WebGPU here, B is off" and runs A only (checked headless).

### What was checked (headless, software WebGPU)

`node proto/webgpu/headless.cjs --base http://127.0.0.1:<port>/ --time` with a dev server running. Chromium 158 on
SwiftShader's Vulkan (`--enable-unsafe-webgpu --enable-features=Vulkan --use-vulkan=swiftshader --use-angle=vulkan
--enable-unsafe-swiftshader --disable-vulkan-surface`; the game's own flags give a device whose canvas never shows and
whose buffer reads fail). Camera parked at the view, 844 x 390:

| view | blades | A drew (cells + margins) | B drew (GPU read back) | B's test on the CPU | image A vs B |
| --- | --- | --- | --- | --- | --- |
| z 400 | 24,915 | 3,354 | 1,397 | 1,397 | mean 0.07, 0.03% px |
| z 500 | 24,915 | 3,201 | 1,432 | 1,432 | mean 0.07, 0.02% px |
| z 600 | 24,915 | 1,650 | 557 | 557 | mean 0.04, 0.01% px |
| z 500, 100k synthetic | 124,575 | 15,925 | 7,159 | 7,159 | mean 0.10, 0.05% px |
| z 500, 1M synthetic | 1,021,515 | 130,473 | 58,692 | 58,692 | mean 0.12, 0.05% px |

(`tools/imgdiff.mjs`: mean absolute difference 0..255 and the share of pixels changed by more than 10/255; the rest is the
tint, stored to 1/100 in B.) So B draws exactly the blades B's rule keeps, and the same picture as A; A's buffer holds 2.2
to 3 times as many (whole cells and the margins, invisible ones shrunk to nothing). The port is the game's grass: the
counts and every matrix and tint of 144 cells dumped from the game itself (z 120 and z 500, High) are equal
(`tests/webgpuproto.test.mjs`, fixture `tests/fixtures/webgpu-grass-cells.json`).

Riding (software, so the GPU ms mean nothing): CPU ms a frame (cull, upload, compute, render submit) with the game's
24,915 blades: A 1.41, B 0.91; with 1M: A 54, B 32 (software rasterising leaks into both). Not measured: anything on a
real GPU, on Safari, on an iPhone or iPad.

### Running it

- Dev server: `npm run dev`, then `http://localhost:5173/proto/webgpu/` on the same machine (WebGPU needs a secure
  context: `localhost` is one, a LAN address such as `http://192.168.x.x:5173` is NOT, so an iPad on the dev server over
  the LAN gets no WebGPU).
- Build: `npm run build:proto` (after `npm run build` or the ship build, which empty `dist/`): `dist/proto/webgpu/index.html`,
  `artifact.html` (the page without `<html>`/`<head>`/`<body>`, for the claude.ai artifact) and `assets/proto.js`,
  `assets/grass_card.webp`. The game's bundle is not touched (built before and after: `assets/app.js` identical once the
  build id is taken out). The proto's files are not in `sw-manifest.json` (built after it); the service worker passes files
  it does not list straight to the network.
- On the iPad or iPhone: Safari 26 or later (WebGPU on by default), the page published as its own claude.ai artifact
  (https, a secure context). Buttons: A / B, Game (High) / 100k / 500k / 1M (the synthetic ones are the game's blades with
  clones beside each, labelled so; a count reloads the page with `?count=`, so a 1M field's memory is let go), Pause ride. The readout: WebGPU or the fallback, fps, blades, drawn, CPU ms a frame,
  GPU ms (Safari may not offer `timestamp-query`: then "n/a"), and A's rebuilds with the ms of the last and the mean
  (the cull and copy; the spike the smoothed CPU figure hides). URL flags: `?mode=A|B`,
  `?count=game|100000|500000|1000000`, `?still` (parked), `?z=<m>`.

## What a real port of the game would take

Nothing in the game's look survives as it is: `WebGPURenderer` has no `onBeforeCompile` and no GLSL `ShaderChunk`; every
patch becomes TSL nodes on node materials.

| what | today (WebGL) | in WebGPU | days (rough) |
| --- | --- | --- | --- |
| global chunk patches, `env.js installShaderPatches` | 8 `ShaderChunk` rewrites: world-position varying, the atmosphere and sun-tinted fog (4), the low-poly flat normal, the shadow taps / one-tap foliage shadow, r187's indirect light kept, the headlight's spot skip | a fog node, a lighting model or `setupLightingModel` overrides, per material | 3 to 5 |
| `onBeforeCompile` patches | 22 distinct (25 grep hits, less copies): terrain 3, trees 4 + forest 1 (leaves), ground cover 5 (roots, cards, props, the toon and paper covers), mushrooms 2, landmarks, wildlife, traffic 1 each, rider skin 1, toon trees 3; what they add: wind, the board's push, the distance shrink, LOD dither, leaf lighting, packed normals, atlas tiles, splat and parallax ground | `positionNode` / `colorNode` / `normalNode` / `alphaTestNode` per material; the shared GLSL (`PUSH_GLSL`, `SHRINK_PARS`, `WIND_PARS`) as TSL functions | 8 to 12 |
| `ShaderMaterial`s | 11: the sky dome, the light-ray fans, the motes, the trip's paper sky (env 4), the impostors (forest), landmark lights, water, post (4) | node materials | 3 to 5 |
| post chain, `post.js` | bloom, light shafts, grade, speed blur on `WebGLRenderTarget`s | `RenderPipeline` / pass nodes (`pass`, `bloom`, custom nodes) | 2 to 4 |
| impostor bake, shadows | atlas baked into a render target; `shadowPlan`, caster layers, one-tap foliage | the same ideas, re-tuned; shadow maps differ in r188 WebGPU | 3 to 5 |
| the other five art styles | each its own material knobs and patches | the same again | 5 to 10 |
| tests and tools | `original-shader.test.mjs` hashes Original's GLSL byte for byte; screenshot tools on software GL | rewritten; WebGPU headless works (flags above) | 2 to 4 |
| on-device tuning | | Safari's WebGPU, iOS memory, compile hitches | 3 to 5 |

Original alone: about 25 to 40 working days; every style: 35 to 55. Only then could the GPU-driven culling replace the
CPU's (a few more days a layer: grass, flowers, ferns, props, trees with their LODs and cross-fades).

## Recommendation

Not now. The evidence:

- The CPU work a GPU-driven culling removes is small: about 0.1 to 0.15 ms a frame here (0.5 to 1.2 ms on the frames that
  re-cull), perhaps 0.5 ms a frame and a few ms of spike on a phone. Making new cells (land.js queries) and the simulation
  cost more, and stay on the CPU either way.
- The biggest CPU item is render submission (2.4 to 3.3 ms here). WebGPU's cheaper draws could help there, but three's
  `WebGPURenderer` with node materials has CPU costs of its own and that is unmeasured; cutting draw calls in WebGL (fewer
  shadow casters and passes, merged meshes, `BatchedMesh`) attacks the same cost without a port.
- If the phone is GPU-bound (fill rate, shadows, post, overdraw of leaves and grass), WebGPU does not help: the same pixels
  cost the same, and a compute pass adds GPU work.

Next step: the owner turns the FPS readout on, rides a forest stretch and a meadow on High, and sends the two CPU lines.
`GPU-bound`: work on pixels (Detail, shadows, post). `CPU-bound` with **draw** the biggest: cut draw calls in WebGL first,
and if that runs out, the port above is the next lever. A big **world** share would be the case for GPU-driven culling.
The prototype page also shows, on the owner's own iPad, whether its WebGPU is there and how A and B compare in CPU ms there.
