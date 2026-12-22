# Gotchas: the long versions

Moved verbatim from CLAUDE.md ("Gotchas learned the hard way"), which keeps a tight version of each. Paths are from the repository root.

## The service worker

- **The service worker keeps the files on the phone** (`public/sw.js`, registered by
  `src/offline.js`). GitHub Pages sends `max-age=600` and iOS Safari drops its HTTP cache
  freely, so every visit after a publish fetched all ~15 MB again. Both builds write
  `dist/sw-manifest.json` (`tools/sw-manifest.mjs`: path -> [first 10 hex of SHA-1, bytes];
  from `closeBundle` in `vite.config.js`, and again in `make-artifact.mjs` after the `.glb`
  renames). Rules it keeps: a listed file is served from Cache Storage keyed by path + hash
  (query strings ignored), so only changed files download; a miss is fetched with
  `cache: 'no-cache'` (a 304 when unchanged), because the HTTP cache keeps the last build's
  copy for ten minutes after a publish, and its bytes are hashed before they are stored (a
  lagging CDN gets one `reload` retry, then the file is served unstored); the manifest is fetched
  (no-store) on **every page load**, in parallel with the page, and swapped in before the page
  is answered (sw.js itself rarely changes, so install/activate are not where updates
  happen); pages are network-first (a 304 when unchanged) with the stored copy offline;
  `app.js?v=<hash>` that disagrees with the manifest goes to the network (the `?v=` is the
  same hash); nothing is precached, files are stored as the game fetches them, and on the
  first visit the page hands the worker its resource-timing list (`swSeen()` when downloads
  go idle) so files fetched before it took control are stored from the HTTP cache
  (`only-if-cached`: the back-fill never downloads). Any Cache Storage error falls back to
  the network.
  Unknown files, Range requests and other origins are untouched; no fetch has a time limit.
  Registration is `import.meta.env.PROD` only, never awaited, and silent when refused (the
  artifact host may not allow workers: then nothing changes). Measured with a static server
  (gzip on .js/.json like Pages) and the HTTP cache cleared between loads: first visit 55
  requests / 15.7 MB, reload 2 requests / 14 kB (page + manifest), after a one-file change
  that file as well (also when reloading inside the ten minutes without clearing the cache:
  the page got the new bytes), offline the game still reaches the menu. Every committed publish still re-downloads `app.js` (0.86 MB):
  the build id is baked into it. **Debugging**: `?nosw` unregisters the worker and deletes
  its cache (that page passes straight through it; the next load has no worker). To test it,
  serve `dist` under `/Onewheel/` and clear the HTTP cache with CDP
  `Network.clearBrowserCache` between loads, or the numbers prove the HTTP cache instead.
  Publishing the artifact must always send `sw-manifest.json` (and `sw.js` when it changed):
  a stale manifest there would keep serving the old files.

## Load order and download time limits

- **Load order is a feature.** Tree photos, ground textures and **the characters** (the
  player's and the friends') block the title screen: the owner said "the characters need to all
  be loaded before it starts. It is weird without them", so `main.js` awaits `riderDone` and
  `friendsDone` (no time limit; a character that fails is a warning and the mannequin) before the
  first frame, and while a changed pick is downloading on the title screen the Ride button reads
  "Loading riders" and is disabled until the current picks arrive (`picks.pending`; the preview
  shows a stand-in meanwhile and the other characters are prefetched once the menu is up:
  `docs/features/rider-loading.md`, which has the switch times: a cold switch at 1.6 Mbps 6.3 s,
  a prefetched one 44 to 110 ms). The scanned props and the
  voices still arrive while the menu is up (`propsDone`; with `?frames=N` boot also waits for
  them so screenshots show the whole scene). Low and Medium load
  `ground/lite/` (1024 px, 2.9 MB) instead of `ground/` (10.8 MB); `quality.ground`
  picks. Unused ez-tree photos (willow bark, AO maps) are aliased to `src/world/blank.jpg`
  in `vite.config.js`. Measured at 4 Mbps on a phone-sized Low session: menu after 17 s
  and 6.4 MB, down from 50 s and 21 MB. Re-encoding the tree photos as WebP was tried and
  saved nothing (they are already tight JPEGs). Re-measure with a throttled connection before adding
  anything to the blocking set.

- **Never put a time limit on a download.** A first visit used to fetch about 22 MB (ground
  11 MB, props 4.5 MB, rider 2.5 MB, tree photos 3 MB). The boot sequence once gave up on
  tree textures after 30 s and the GitHub page died on a phone with "timed out loading
  tree textures" while the artifact, already cached, was fine. `texturesReady()` now
  waits as long as files are arriving and fails only when `downloads.idle` is true and
  something is missing. Test loading changes with a throttled connection (CDP
  `Network.emulateNetworkConditions`), not just on localhost.

## Instanced meshes and culling

- Instanced meshes here set `frustumCulled = false` and manage their own `count`.
  Only what the camera can see is in the visible buffers. Shadows come from separate
  instances whose `count` is 0 in the colour pass and raised in `onBeforeShadow`: every
  near tree has a thinned shadow-only caster (`p.shadow` in `forest.js`; the LOD meshes do
  not cast), and ground-cover casters are ordered [in view | out of view but in shadow
  range]. Neither the forest nor the ground cover rebuilds every frame: buffers are built
  with a margin and rebuilt when the camera has turned (roll and field of view count), or
  moved, past it (`_viewMoved`). Whatever rebuilds for another reason must record the view
  it used. `tools/cullcheck.cjs` proves nothing on screen is missing.

## Moved from CLAUDE.md (verbatim)

- `prune()` does not remove disposed animations' samplers and keyframe accessors:
  `tools/build_riders.mjs` disposes them itself (Michelle carried 1.4 MB of dead animation data
  and Trooper 0.24 MB until it did; the two files went from 2.57 to 1.11 MB and 1.10 to 0.76 MB).
- Instanced meshes here set `frustumCulled = false` and manage their own `count`; shadows come
  from separate shadow-only instances raised in `onBeforeShadow`. Buffers are rebuilt when the
  camera has turned or moved past a margin (`_viewMoved`): whatever rebuilds for another reason
  must record the view it used. `tools/cullcheck.cjs` proves nothing on screen is missing
  (details: `docs/gotchas.md`).

GitHub Pages (from "Publishing targets"): `.github/workflows/pages.yml` builds and deploys on every push to
  `main`. Site: https://thescootai.github.io/trail-float/ (Pages source must be "GitHub
  Actions"). With the source set to "Deploy from a branch" Pages serves the unbuilt
  repository: `/src/main.js` 404s and the page never leaves the loading screen. The inline
  script in `index.html` catches that and shows "Could not load the game" with the fix. Any
  other script that fails (a dropped connection, a page caught mid-deploy: the owner hit this
  on an iPhone right after a deploy that had succeeded) gets "did not download" and a Try
  again button instead: the Pages-settings advice was wrong for that case.

## Stale builds (the long version that was in CLAUDE.md)

- **Stale builds.** Output file names are stable (`assets/app.js`), and GitHub Pages lets a
  browser reuse a file for ten minutes, so after a deploy the owner kept getting the old
  game. `vite.config.js` appends `?v=<hash of the bundle>` to the entry script, and the
  title screen shows `build <short commit>` (`__BUILD__`). Commit before building, quote
  that id when you hand over a link, and ask for it when the owner reports that a change
  "is not there". Other assets keep plain names: without the service worker a
  regenerated texture can be stale for up to ten minutes (the worker revalidates misses).

## The service worker (the short version that was in CLAUDE.md)

- **The service worker keeps the files on the phone** (`public/sw.js`, registered by
  `src/offline.js`, `PROD` only, never awaited, silent when refused). Both builds write
  `dist/sw-manifest.json` (`tools/sw-manifest.mjs`: path -> hash, bytes); a listed file is served
  from Cache Storage keyed by path + hash, so only changed files download; the manifest is
  fetched (no-store) on every page load; pages are network-first; no fetch has a time limit.
  `?nosw` unregisters it. **Publishing the artifact must always send `sw-manifest.json`** (and
  `sw.js` when it changed): a stale manifest there would keep serving the old files. How it works,
  how it was measured and how to test it: `docs/gotchas.md`.

## Smaller gotchas (moved from CLAUDE.md)

- ez-tree is imported from its source through a Vite alias (`vite.config.js`) so its
  textures stay separate files. It shares bark textures between trees and stores tiling
  in `texture.repeat`; `trees.js` bakes that into UVs instead.
- ez-tree leaf PNGs are premultiplied: un-premultiply (`UNPREMULTIPLY_GLSL`) or cut-out
  edges go dark.
- Node's `fetch` ignores the session proxy. Download with `curl`.
- Asset hosts are allow-listed per cloud environment (`dl.polyhaven.org`,
  `api.polyhaven.com`, `raw.githubusercontent.com` on the "Onewheel" environment). A 403
  on CONNECT means the host is not on the list.
- `playwright` is preinstalled globally and only resolves with `require`, hence
  `tools/shot.cjs` is CommonJS.
- Terrain tile attributes free their CPU arrays after upload (`onUpload`); don't read
  them back.
- `prune()` does not remove disposed animations' samplers and keyframe accessors:
  `tools/build_riders.mjs` disposes them itself (Michelle carried 1.4 MB of dead animation data
  and Trooper 0.24 MB until it did; the two files went from 2.57 to 1.11 MB and 1.10 to 0.76 MB).

## Instanced meshes (the short version that was in CLAUDE.md)

- Instanced meshes here set `frustumCulled = false` and manage their own `count`; shadows come
  from separate shadow-only instances raised in `onBeforeShadow`. Buffers are rebuilt when the
  camera has turned or moved past a margin (`_viewMoved`): whatever rebuilds for another reason
  must record the view it used. `tools/cullcheck.cjs` proves nothing on screen is missing
  (details: `docs/gotchas.md`).

## GitHub Pages (the long version that was in CLAUDE.md)

- **GitHub Pages**: `.github/workflows/pages.yml` builds and deploys on every push to
  `main`. Site: https://thescootai.github.io/trail-float/ (Pages source must be "GitHub
  Actions"). With the source set to "Deploy from a branch" Pages serves the unbuilt
  repository: `/src/main.js` 404s and the page never leaves the loading screen. The inline
  script in `index.html` catches that and shows "Could not load the game" with the fix. Any
  other script that fails (a dropped connection, a page caught mid-deploy: the owner hit this
  on an iPhone right after a deploy that had succeeded) gets "did not download" and a Try
  again button instead: the Pages-settings advice was wrong for that case.

## Measuring a frame (moved from CLAUDE.md, "Performance budgets")

(The latest whole frame at `z=420`: Low 179)
draw calls and 0.60M triangles. What blows the budget fastest: anything instanced around the camera
without view culling, full meshes in the shadow map, alpha-tested foliage overdraw, instancing a
scanned mesh over ~1,500 triangles by the hundred, post passes on the multisampled target. To
measure, set `info.autoReset = false`, render, read, then render again with
`renderer.shadowMap.autoUpdate = false` to split colour from shadow.

## The three.js documentation (moved from CLAUDE.md)

threejs.org is not reachable from the cloud environment: read the JSDoc in `node_modules/three/src` and
`examples/jsm` (exactly our version). The findings of a review of r187 and r188 (shadows, InstancedMesh and
BatchedMesh, `compileAsync`, Standard vs Lambert cost, `alphaToCoverage`, bloom, KTX2, why WebGPU would
be a rewrite) are in `docs/threejs.md`: read it before touching shadows, instancing or materials.

## Stale builds (moved from CLAUDE.md, 2026-12-01)

- **Stale builds.** Output file names are stable (`assets/app.js`), and GitHub Pages lets a
  browser reuse a file for ten minutes, so after a deploy the owner kept getting the old
  game. `vite.config.js` appends `?v=<hash of the bundle>` to the entry script, and the
  title screen shows `build <short commit>` (`__BUILD__`). Commit before building, quote
  that id when you hand over a link, and ask for it when the owner reports that a change
  "is not there". Other assets keep plain names: without the service worker a
  regenerated texture can be stale for up to ten minutes (the worker revalidates misses).

## Stale builds (the short version that was in CLAUDE.md)

- **Stale builds** (Pages lets a browser keep a file ten minutes): the entry script gets `?v=<hash>` and the
  title screen shows `build <short commit>`. Commit before building, quote that id with a link, and ask
  for it when the owner reports that a change "is not there". Long version: `docs/gotchas.md`.

## Title-screen picks (moved from CLAUDE.md)

- Title-screen picks are bound by their data attribute only (`button[data-q]`, `[data-r]`, `[data-f]`, ...): bound to
  every button, the preset handler saved "undefined" and reloaded the page whenever FPS was tapped.
- CLAUDE.md's "Verifying changes" said, before 2026-12-01:
2. Anything visual needs a screenshot you actually look at. This container has no GPU:
   Chromium renders with SwiftShader at well under 1 fps, so
- (CLAUDE.md's load-order gotcha said, before 2026-12-01:)
  are prefetched (`riderload.js`, `docs/features/rider-loading.md`). The scanned props and the
  voices still arrive while the menu is up (`propsDone`; with `?frames=N` boot also waits for
  them so screenshots show the whole scene). Low and Medium load `ground/lite/` instead of
  `ground/` (`quality.ground`). Re-measure throttled before adding to the blocking set
  (`docs/gotchas.md`).

## Two dev servers at once (2026-12-01, graphics pass)

- Vite refuses a second dev server for the same checkout ("Found another Vite dev process"). The
  measuring tools start their own (`tools/shotset.cjs` `startVite`, used by `gpucost.cjs` and
  `cpuframe.cjs`); `VITE_BYPASS_LOCK=1` lets two run on one checkout. They then share
  `node_modules/.vite`, the dependency cache: if one re-optimises, the other's page gets
  "504 (Outdated Optimize Dep)", a timeout and a shot of the loading screen.
- `bash tools/wt-setup.sh` links a worktree's `node_modules` to the main checkout's, so every worktree
  (and every helper's) shares that one `.vite` cache too. A helper that measures while others run Vite
  can give its worktree a `node_modules` directory of links to each package instead of one link to the
  folder (`mkdir node_modules; ln -s <main>/node_modules/* <main>/node_modules/.bin node_modules/`): its
  `.vite` is then its own.
- A shot under heavy load can still catch the loading screen ("GROWING THE FOREST") with the script's
  result printed: check the pictures, not only the log.

## The artifact page

- **The entry tag is a carrier, and the artifact page needs it before the body** (`deferEntry`, `artifactHtml`; `docs/features/art-styles-plan.md`): the launch page loads the game by an inline script that reads `<script type="text/plain" id="tfApp" data-src>`. The build leaves that in the head, which the artifact page does not keep, so `artifactHtml()` puts it first; `tests/styles.test.mjs` holds it. One URL for `app.js`, spelled once.
- **`tools/make-artifact.mjs` must carry every `<style>` of `index.html`.** The artifact host wraps the
  page in its own skeleton, so the build copies the title, the styles, the body and the module script out of
  `dist/index.html`. It used to copy only the FIRST `<style>`: the `#controller` block (the focus ring,
  `.padhints`) and the `#rider-loading` block (the chip's sweep) never reached the artifact the owner plays,
  while GitHub Pages had them. `artifactHtml()` now takes them all; `tests/tools.test.mjs` holds it. A new
  `<style>` block in the head needs nothing more.

## Moved from CLAUDE.md (2026-12-01, verbatim)

- **Never put a time limit on a download** (a 30 s give-up killed the page on a phone): `texturesReady()` waits while files arrive and fails only when `downloads.idle` and something is missing. Test loading with a throttled connection (CDP `Network.emulateNetworkConditions`).

4. Frame counts in `__tf` scripts: `docs/threejs.md` ("renderer.info"; `info.reset()` first).

## One NaN blacks out the whole frame (2026-12-12)

The post chain's bloom spreads a single NaN pixel over the screen: the frame goes black, the HUD stays. Two seen
while adding the destinations: an animal whose `id` was a string (`'pond:0'`: wildlife.js hashes its coat's shade
and critters.js its pose from `a.id`, so it must be a number), and an instance scaled to 0 (three.js divides an
instance's normal by its scale: park a hidden instance out of sight instead). To find one, scan every attribute,
`instanceMatrix` and `instanceColor` in the scene for non-finite numbers from a `shotset.cjs` script; hiding groups
one at a time (`.visible = false`) narrows it.

## Judder: a frame is not a whole number of physics steps (2026-12-22)

At `SPEED_SCALE` 1.25 a 60 Hz frame holds 2.5 of the 1/120 s physics steps, so frames took 2 and 3 in turn: at a steady
20 mph (shown) the board, the friends and the camera on them moved 0.13 m, 0.195 m, 0.13 m, a 30 Hz shake of the whole
world (120 Hz: one frame in four moved twice as far). `src/rider/drawview.js`: a frame draws the state between the last
two steps, by what is left in `tick()`'s accumulator. Physics and step size are untouched.

- **What it costs**: the picture is a constant one step behind the clock, 8.3 ms of the riders' world, 6.7 ms on the wall
  (it was anything from 0 to one step behind, which was the shake): on average half a step, 3.3 ms, more than before.
  Not extrapolated: that is no later, but it overshoots on every landing, bonk, knock and fall.
- **Decide from the sim, draw from the view.** `sim` and `rider.body` / `rider.real` (where the rider really is) are the
  ride; `seen` (`slot.seen` for a friend) and `rider.root` / `rider.j` are the picture. Reading a drawn position into
  anything that steps (friends, pile-ups, the ambulance, a fall's start) changes the ride with the frame rate.
- **Teleports need no call**: a sim that is not where its last step left it (a respawn, a checkpoint), or that a step
  moved over `SNAP_DIST`, is drawn as it is. A new field that `poseBoard`, `Rider._solve` or the camera reads and that
  moves every step goes in `drawview.js` `LINEAR`; a phase that jumps back to 0 does not.
- **The tools draw the sim itself**: `__tf.run`, `__tf.loop(n, dt)`. `__tf.loop(n, dt, true)` draws as the game does;
  `?smooth=0` is the old picture, to compare.
- People on foot, the animals and the ambulance step once a frame by the frame's own time: they never juddered. The
  ragdoll has its own 1/180 s steps and is drawn between them the same way (`Ragdoll.drawn`).
