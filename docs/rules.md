# Rules that keep it working: the long versions

Moved verbatim from CLAUDE.md, which keeps a tight version of each rule. Paths are from the repository root.

- The rules that bite most: one world function (`land.js`); headless core; pickers never sample
  the ground; the riding surface never steps; check every instance, not the first; think about
  load order before any download (Rules, Gotchas below; `docs/rules.md`).

## Places

**Places** (`land.js`: `placeAt`, `trailPlaces`, `PLACE_PERIOD`) are somewhere to arrive at
every 520 m of trail, in a fixed rotation: meadow, mountain, stream, lake, cabin, river
(`PLACE_ORDER`); every second meadow (slot 7, 19, ...) is a great lake instead (see "Great lakes"), and every fourth mountain with the stream after it (slots 8 and 9, 32 and 33, ...) is a Sidewinder, a downhill two slots long (see "Sidewinder"). A place is a small record of numbers that everything reads: the trail
profile levels itself beside water (`flat`), a mountain's record carries its ridge and
lookout, `groundHeight` cuts and fills the bed and
builds the rim, `treeDensity` opens the meadow and clears the shore, `waterAt` gives the
signed distance to the shore for the water mesh, the plants and the physics (riding in
deeper than `WADE_DEPTH` is a wipe-out, cause `water`). Rules learned building them:
- Shape wide things on `offTrail(x, z)` (offset from the trail at the same z), never on
  `nearestTrail`: the nearest point jumps on the inside of a bend, which tore 5 m steps
  into the lake bed.
- A place's influence must end inside its slot (`PLACE_PERIOD` > twice its reach) and must
  fade to nothing before it ends, or the ground steps at the boundary.
- Water must sit in a basin: the bed is cut *or filled* to one profile, and ground that
  would lie below the surface nearby is built up into a rim that falls away gently.
- Running water is a wavy line in world space crossing the trail, level where it crosses
  and following the big shapes of the land further off. The trail goes over on a bridge:
  `trailBridges` finds the span (wherever the water cut the ground from under the deck's
  full width), `surfaceHeight` is what a wheel rides on (ground, or deck), and
  `structures.js` builds what you see. Physics uses `surfaceHeight`; meshes use
  `groundHeight`.
- **The riding surface must never step along the trail.** The board follows the surface
  with a free-falling body, so a step up reads as the ground rising at 100 m/s: a bridge
  5 cm proud of the tread threw riders, and climbing back onto a deck from its side
  launched the board 150 m. Decks ease into the ground at both ends, and `_advance` treats
  any real step as a wall (over `STEP_MAX`) or a kerb.
- A cabin is a place too: a levelled pad, a clearing, and a footprint nothing grows in
  (`cabinDistance`). `structures.js` builds it from instanced boxes and logs and is a
  physics collider (`kind = 'cabin'`).
- Places need no downloads: the world's shape is maths, water is a shader on the shared
  noise texture. Anything that does need files must load after the title screen and swap
  in (see "Load order is a feature"): the timber for bridges and cabins does exactly that.
  The material starts with one-pixel stand-ins of the texture's average colour and
  `Structures.loadTextures` replaces their images, so there is no recompile and no pop.

## Sharpness is the last thing given up

**Sharpness is the last thing given up.** When frames are slow, `adapt.js` walks down a
ladder: the speed edge blur first (cosmetic, per-pixel cost on a weak GPU; the sunset headlight
goes on the same rung, `headlightLevel` in `timeofday.js`: no rung of its own), then a little
resolution (to 85%), then light shafts, bloom and anti-aliasing one at a
time (`Post.setShed`), then resolution to a floor of 70%; it climbs back when frames are
fast, and the rung is remembered per preset. The first version only lowered resolution,
to 60%, and backed off for up to two minutes: the owner's phone sat on High at 60 fps
drawing 524 x 175. The readout shows the rung (`high -5`). `tests/adapt.test.mjs` pins the
order.

## Performance budgets (measured in software, not on a GPU)

**These baseline figures are early measurements** (from before friends, wildlife, traffic,
landmarks and the later features; not re-measured as a set): per frame at `z=420` after 3 s of
riding (`renderer.info`, shadow pass included) Low was about 155 draw calls and 1.06M triangles
(0.32M of them shadows), High about 180 calls and 3.1M (1.0M shadows; about 0.85M is ferns, the
next thing to give a far LOD). The latest whole-frame figure at `z=420` is from the time-of-day
work: Low 179 calls and 0.60M, day or sunset. The per-feature costs (with and without each group) are in `docs/measurements.md`; in short: mountains 139 to 176 calls and 0.60 to 0.92M (Low, solo),
Sidewinder 152 to 209 and 0.90 to 1.12M, great lake +14 calls, pump track 166 to 181, long steep
+1 call, two friends about +48 calls and +62k triangles, traffic at most +8, wildlife +7 to +13.
In Node `groundHeight` costs about 1.4 microseconds a call on ordinary trail, 2.6 in a mountain or
Sidewinder zone, 3.1 in a pump zone (the terrain mesher pays that). Before view culling of ground cover and the shadow-only tree
casters it was 1.42M and 4.44M. Things that blow the budget fastest: anything instanced
around the camera without view culling (ground cover once cost more than the trees, two
thirds of it off screen), drawing full meshes into the shadow map, alpha-tested foliage
overdraw, instancing a scanned mesh with more than ~1,500 triangles by the hundred, and
post passes on the multisampled target (only the scene itself renders with MSAA; see
`post.js`). Scanned props carry a triangle budget in `tools/build_props.mjs` for this
reason. To measure, set `info.autoReset = false`, render, read, then render again with
`renderer.shadowMap.autoUpdate = false` to split colour from shadow.

**The graphics pass (2026-12-01)** measured fill as well (`tools/gpucost.cjs`: fragments per kind of
surface by stencil, near and far of the shadow fade, and the post chain's buffers; the whole method and
the before / after tables in `docs/features/graphics-pass.md`). On a phone the limit is pixels shaded,
not triangles. What it found and keeps: foliage is the largest overdraw (leaves 1.1 fragments a pixel in
the forest, cards 0.55 in a meadow), so foliage reads the shadow map once (`OW_FOLIAGE_SHADOW`); no
full-size post pass but the grade (the bloom from a quarter size); nothing reads the shadow map past the
shadow fade; and an `InstancedMesh` in the shadow pass draws every instance, so a caster set is picked
by where its shadow can be seen (the forest's rule, now the rocks' too: they were 43% to 74% of the shadow
pass). High at the phone views: estimated texture reads a pixel -32% to -41%, shadow triangles -18% to
-43%, post draws 16 -> 12.

## Quick facts: the six rules that bite most

- The six rules that bite most:
  1. **One world function**: physics, meshes and placement all sample `land.js`; nothing has its own idea of the ground.
  2. **Headless core**: the modules marked "no three.js" import neither three.js nor the DOM (tests and autopilot run in Node).
  3. **Pickers never sample the ground**: steep / long-steep / berm pickers work on place records and `smoothBase` only (`groundHeight` reads what they shape; landmark siting samples the ground). The skills picker is the one exception: nothing reads a feature back.
  4. **The riding surface must never step along the trail**: a few cm in one step is metres per second of launch.
  5. **Check every instance, not the first**: every mountain, lake, pump zone, drop, feature (`where.mjs` lists them); a metre of `s` is not a metre of trail (`trailAhead`, `trailLength`).
  6. **No download without thinking about load order**: what blocks the title screen is chosen (characters do; props and voices do not); never put a time limit on a download.

## Places (the record)

**Places** (`land.js`: `placeAt`, `trailPlaces`, `PLACE_PERIOD`) are somewhere to arrive at
every 520 m of trail, in a fixed rotation: meadow, mountain, stream, lake, cabin, river
(`PLACE_ORDER`); every second meadow (slot 7, 19, ...) is a great lake instead (see "Great lakes"), and every fourth mountain with the stream after it (slots 8 and 9, 32 and 33, ...) is a Sidewinder, a downhill two slots long (see "Sidewinder"). A place is a small record of numbers that everything reads: the trail
profile levels itself beside water (`flat`), a mountain's record carries its ridge and
lookout, `groundHeight` cuts and fills the bed and
builds the rim, `treeDensity` opens the meadow and clears the shore, `waterAt` gives the
signed distance to the shore for the water mesh, the plants and the physics (riding in
deeper than `WADE_DEPTH` is a wipe-out, cause `water`). Rules learned building them:

## Riding switch

**Riding switch is just riding** (the owner: "you should be able to go just as fast backwards. That is just riding switch"). The board has no front, so `BoardSim.step` writes its speed laws for "the way I am travelling" (`sw = travelSign`, `sa = sw * v`, lean toward the way of travel drives, the other way brakes) and mirrors them: the same pushback (from 22 mph), buzz (from 25) and nosedive (30 mph, 32 downhill, 28 uphill, the grade taken along the way of travel) in either direction. The old `V_REVERSE_MAX` of 3.2 m/s is gone. Pinned by `tests/physics.test.mjs` (a steered switch ride against the forward one).

(Correction, 2026-12-05 docs review: the buzz now starts at 28 mph, `V_BUZZ`, the owner: "change the haptic buzz pushback sound to start at 28mph.  and lower the volume of it a bit."; mirrored the same way.)

## Foliage gives way to the rider

**Foliage gives way to the rider.** `PUSH_GLSL` shoves every leaf card, bush stem, fern
and grass blade within about 1.5 m of the board aside and along the direction of travel;
`shared.uRider` / `uWake` / `uRiderDir` (set in `tick()`) say where the rider is, and the
wake trailing behind keeps plants bent for a moment after. It is a vertex-shader effect:
nothing is simulated and solid things (trunks, rocks, logs, fallen branches) do not move.
Per-prototype `uBarkFlex` says how much a plant's woody parts bend (bushes a lot, trees
not at all).

## Plants never appear in a wave

**Plants never appear in a wave.** Each plant instance has a rank and its own draw range
(half to all of its layer's): a few stand far away, small on screen, and the ground fills in
as you approach. `GroundCover.update` leaves out the plants a cell cannot show yet (a
cell's list order is the rank), so long ranges are cheap. A single shared range made them
sprout a few metres ahead, which the owner called disappointing. Rocks, stumps and logs
keep one range: they are drawn far enough out not to matter.

## LOD cross-fade and the adapt ladder (moved from CLAUDE.md, 2026-11-30)

**LOD cross-fade** uses one metric everywhere (horizontal distance from the camera to
the object's base) and complementary dither: meshes keep `hash <= fade`, impostors keep
the rest. Between the full tree mesh (LOD0) and the mid LOD (LOD1) the same: LOD0 fades out
across `p.band0` ending `CULL_MOVE` inside `p.lod0` (`uniforms0.uFade`), LOD1 keeps the
complementary pixels there (`uFadeIn`), and the CPU puts a tree in both meshes across that
band. The two LODs share a program but not uniforms (`barkMat0`/`leafMat0` are LOD0's).

**Sharpness is the last thing given up.** When frames are slow, `adapt.js` walks down a
ladder: a little resolution (to 85%), then light shafts, bloom and anti-aliasing one at a
time (`Post.setShed`), then resolution to a floor of 70%; it climbs back when frames are
fast, and the rung is remembered per preset. The readout shows the rung (`high -5`).
`tests/adapt.test.mjs` pins the order. History: `docs/rules.md`.

## Two rules moved from CLAUDE.md (2026-12-01, verbatim)

**Foliage gives way to the rider.** `PUSH_GLSL` shoves leaf cards, stems, ferns and grass
within about 1.5 m of the board aside (`shared.uRider` / `uWake` / `uRiderDir`, set in `tick()`);
a vertex-shader effect, nothing simulated, solid things do not move.

**Game time vs wall time.** `update()` computes `simDt` (0 while paused) and passes it to
everything time-driven. `tick()` advances the sim; `present()` streams the world. The
debug hook `__tf.run()` calls the same two functions, so tests exercise the real loop.
What is drawn is between the last two physics steps (`rider/drawview.js`): decide from `sim` and `rider.body`, draw from
`seen` and `rider.root` (`docs/gotchas.md`, "Judder").

**Global shader patches.** `installShaderPatches()` rewrites three's fog and light
chunks once, before any material compiles. Every built-in material therefore has a
`vWPos` varying, sun-tinted fog and the shadow-to-dapple fade. Each patch warns in the
console if three's chunk text no longer matches: after a three.js upgrade, read the
console first.

**Presets need a reload.** `quality.js` values size instance buffers, render targets and
shader text at boot. Switching preset reloads the page by design.

**Material patches use `onBeforeCompile` + a `customProgramCacheKey`.** Without the key
three may reuse a program compiled for a different patch.

## The trail has to read at a glance (moved from CLAUDE.md, 2026-12-01)

- **The trail has to read at a glance** (the owner could not see it when the tread was only slightly
  paler than the forest floor): a pale dirt ribbon with a darker shoulder (`terrain.js`), grass 0.4 m
  clear of the edge (`groundcover.js`), the camera high enough to see it (`camera.js` `rise`).
  Check the four-place phone-preset screenshot before changing ground colours.

(The main branch wording, 2026-12-01:) Check the phone-preset screenshot before changing ground colours.

## Two more paragraphs moved from CLAUDE.md (2026-12-01, verbatim)

**LOD cross-fade** uses one metric everywhere (horizontal distance from the camera to the object's
base) and complementary dither, LOD0 into LOD1 as LOD1 into the impostor: `docs/rules.md`.

**Sharpness is the last thing given up.** When frames are slow, `adapt.js` walks down a
ladder: the speed edge blur, a little resolution (85%), then shafts, bloom and anti-aliasing
(`Post.setShed`), then resolution to a floor of 70%; it climbs back when frames are fast, and
the rung is remembered per preset (the readout shows it, `high -5`). `tests/adapt.test.mjs`
pins the order. History: `docs/rules.md`.

## Long versions of rules tightened in CLAUDE.md (2026-12-01, verbatim)

- **The riding surface must never step along the trail.** The board follows the surface with a free-falling body, so a step up reads as the ground rising at 100 m/s: a bridge 5 cm proud of the tread threw riders, and climbing back onto a deck from its side launched the board 150 m. Decks ease into the ground at both ends, and `_advance` treats any real step as a wall (over `STEP_MAX`) or a kerb.
- Water sits in a basin (bed cut *or filled* to one profile, a rim built up round it). Running water crosses on a bridge (`trailBridges`); `surfaceHeight` is what a wheel rides on (ground, or deck). Physics uses `surfaceHeight`; meshes use `groundHeight`.
- **Things on the tread have two halves that must agree.** Rocks and root mats are too small for the terrain mesh (1 m vertices), so they are *not* in `groundHeight()`. `land.js` owns the list (`trailObstacles`, `obstacleAt`), physics adds `obstacleAt()` on top of the ground, and `groundcover.js` draws a scanned rock or bark roots on each one. Drops are part of the trail profile (`rawProfile`, listed by `trailDrops`) and get a log on the lip. Change a shape in one place only: `land.js`.
- **Shared GLSL has one copy.** Atmosphere (`ATMOSPHERE_GLSL`: noise, sun scatter, canopy dapple) is in `env.js`; foliage (`SWAY_GLSL`, `PUSH_GLSL`, `LEAF_LIGHT_GLSL`, `LOD_FADE_GLSL`, `patchLeafLighting`) is in `trees.js`. The tree impostor, the sky and the ground cover include those, so a mesh and the billboard that replaces it stay identical. Do not paste a tuned copy into another shader.
  The CLAUDE.md line it was shortened from:
  **Shared GLSL has one copy**: atmosphere (`ATMOSPHERE_GLSL`) in `env.js`, foliage (`SWAY_GLSL`, `PUSH_GLSL`, `LEAF_LIGHT_GLSL`, `LOD_FADE_GLSL`, `patchLeafLighting`) in `trees.js`; the impostor, sky and ground cover include them. Never paste a tuned copy.

**Plants never appear in a wave.** Each plant instance has a rank and its own draw range,
so the ground fills in as you approach; a single shared range made
them sprout a few metres ahead, which the owner called disappointing.

## Prose moved from CLAUDE.md (2026-12-01, graphics pass; the lines as they were)

(Decisions shortened in CLAUDE.md to make room for the graphics pass entry; the owner's quotes stayed there.)

`tools/rider_kit.mjs`: Bolt (Mixamo X Bot, white shell, glowing visor), Ranger (campaign hat,
red flannel, day pack), Pixie (Michelle recoloured; her own hair: "Pixie is just a clone of
Michelle. She needs a different hair style", so a spiky violet pixie cut). No voices until
dressed from a photo the owner sent ("Make a character called HowLau for him"): outfit, gear and
build from the photo, the base's face; Blender-made top and gear (`tools/rider_howlau.mjs`;
- **Rail guards are coloured per character** (the owner: "have the different riders have different coloured rail guards"): `GUARD_COLORS` (in `boardstyle.js`) / `setGuardColor(board, name)` (friends' boards; the player's goes through the Workshop style below).
the board up on a workbench in the resting position"). A **Workshop** button (title screen header,
also from pause) opens its own screen (`src/workshop.js`, state `'workshop'`; Back, Esc, P, Start or
B return; Enter / Space do nothing there): its own scene, the ride neither stepped nor drawn, the
board **tail down** on the bench. Rail guards **Rider** or one of 12 colours, bumpers one of the 12
(black by default); `src/boardstyle.js`, saved in `tf-board`; friends keep theirs.

## Moved from CLAUDE.md's Places rules (2026-12-01, verbatim)

- A cabin is a place too (levelled pad, clearing, `cabinDistance` footprint, collider `kind = 'cabin'`).

## Moved from CLAUDE.md (2026-12-01, Valley cards; verbatim)

### Verifying changes (read this before claiming something works)

1. `node tools/testsum.mjs <patterns for what you changed>`: the headless tests (the full suite only when the owner asks). They cannot see anything visual.
   (Since 2026-12-23: `--quick` to go live, everything for a big change; `docs/measurements.md` "Which tests to run".)
2. Anything visual needs a screenshot you actually look at. No GPU here (SwiftShader, under 1 fps), so
   - always add `?frames=3` (the render loop stops after N frames) and drive the game
     through `window.__tf` (see `playtest`);
   - a continuously running loop makes `page.screenshot` time out;
   - **frame rate, audio, touch and gamepad cannot be verified here.** Say so.
3. Check the console output `shot.cjs` prints: shader compile errors show up there and
   otherwise just render black or pink.

### Publishing targets

- **claude.ai artifact** (what the owner plays while working):
  https://claude.ai/artifact/SiWtMoF7RhGQQYa3fYfs9R. It only serves certain file types:
  no `.glb` (rider characters ship as `.glb.wasm`), which is why geometry is JSON.
- **GitHub Pages**: `.github/workflows/pages.yml` deploys every push to `main`:
  https://thescootai.github.io/trail-float/ (Pages source "GitHub Actions"; the load-failure screens: `docs/gotchas.md`).

## Moved from CLAUDE.md (2026-12-02, verbatim)

- Places need no downloads; anything that does needs files loads after the title screen and swaps
  in (the timber starts as one-pixel stand-ins, so there is no recompile and no pop).
- Sticks: left up/down = speed, right left/right = steer, nothing else. Camera third person only. Speeds: beep 22 mph, buzz 25, nosedive 30 (32 down, 28 up).
  (Correction, 2026-12-05 docs review: the buzz is 28 now, `V_BUZZ`; the 22 mph beep has no sound, HUD and rumble pulse only.)
- Push to `main` and the working branch (fast-forward only); a try-it link after every user-visible change.


## Moved from CLAUDE.md (2026-12-03, verbatim)

- Shape wide things on `offTrail(x, z)` (offset at the same z), never on
  `nearestTrail` (its nearest point jumps on the inside of a bend).
- A place's influence must end inside its slot (`PLACE_PERIOD` > twice its reach) and fade to
  nothing before it ends, or the ground steps at the boundary.


The owner's rule for every session and every repo: use subagents as much as possible. Act as the orchestrator. Split the work into jobs, give each to a subagent, run independent jobs in parallel, and choose each subagent's model by the job (the Agent tool's `model` option):

- `fable`: architecture, design, creative work, hard debugging, review that needs judgment.
- `opus`: substantial implementation of an agreed design, multi-file refactors, careful code review.
- `sonnet`: simple adjustments to existing logic, tuning numbers, small fixes, tests, docs, routine publishing.
- `haiku`: purely mechanical lookups (grep, listing files, formatting).

Brief each subagent fully: it knows nothing else. Keep decisions and the final report in the orchestrating session, and say which jobs went to which model. The owner wants cheaper models for simple work.



the header of `physics.js`: heading =
`(sin yaw, 0, cos yaw)`, increasing yaw turns *left* as seen from behind, board +X is the
left of the nose, `steer > 0` means turn right relative to the direction of travel,
`travelSign` is -1 riding switch. Steering was shipped mirrored twice by reasoning about
this instead of testing it. Change a sign only together with the tests in
`tests/physics.test.mjs`.

## Origin (moved from CLAUDE.md)

Older wording of lines CLAUDE.md now says shorter:

    Hooks in `.claude/settings.json`: `session-start.sh` installs npm packages in cloud
    - "Much better graphics" is a standing goal. Real scanned assets beat procedural
        water.js         water surfaces laid over what land.js carves, per 32 m cell
        friends.js       the two friends' boards, bodies and characters around buddy.js
      helpers.mjs                 autopilot ride and shared helpers (plain Node)
    **One world function.** Physics, meshing and placement all sample `land.js`. Never give
    a mesh its own idea of the ground. The world is endless: no global arrays of objects,

    **Places** (`land.js`: `placeAt`, `trailPlaces`, `PLACE_PERIOD`) are somewhere to arrive at
    every 520 m of trail, in a fixed rotation: meadow, mountain, stream, lake, cabin, river
    (`PLACE_ORDER`); every second meadow is a great lake, every fourth mountain with the stream after
    it a Sidewinder. A place is a small record of numbers everything reads (`groundHeight`,
    `treeDensity`, `waterAt`; deeper than `WADE_DEPTH` is a wipe-out, cause `water`). Rules (`docs/rules.md`):

    **Things on the tread have two halves that must agree.** Rocks and root mats are not in `groundHeight()` (the mesh is too coarse): `land.js` owns the list (`trailObstacles`, `obstacleAt`), physics adds it on the ground, `groundcover.js` draws each. Drops are in the trail profile (`rawProfile`, `trailDrops`). Change a shape in `land.js` only.

    **Sign conventions live in one place**, the header of `physics.js` (yaw turns *left*, `steer > 0` turns right, `travelSign` -1 riding switch). Steering shipped mirrored twice by reasoning: change a sign only together with `tests/physics.test.mjs`.

    The owner's rule for every session and repo: use subagents as much as possible; orchestrate, split, run independent jobs in parallel, pick each one's model by the job (Agent tool `model`): `fable` architecture, design, creative work, hard debugging, judgment reviews; `opus` substantial implementation, multi-file refactors, careful review; `sonnet` simple adjustments, tuning, small fixes, tests, docs, publishing; `haiku` mechanical lookups. Cheap models for simple work.

      adapt.test.mjs ambulance.test.mjs audio.test.mjs berms.test.mjs health.test.mjs boardstyle.test.mjs brush.test.mjs buddy.test.mjs chatter.test.mjs idle.test.mjs
      docs.test.mjs fauna.test.mjs greatlake.test.mjs input.test.mjs jump.test.mjs
      landmarks.test.mjs longsteep.test.mjs menuflow.test.mjs checkpoints.test.mjs mountain.test.mjs padnav.test.mjs passersby.test.mjs physics.test.mjs riderload.test.mjs rumble.test.mjs
      places.test.mjs segments.test.mjs ragdoll.test.mjs redwood.test.mjs ruts.test.mjs sidewinder-course.test.mjs sidewinder.test.mjs grandhill.test.mjs meadowcards.test.mjs
      signs.test.mjs skills.test.mjs slowareas.test.mjs longbridge.test.mjs speedblur.test.mjs steepdrop.test.mjs timeofday.test.mjs headlight.test.mjs tools.test.mjs world.test.mjs
      bermjump.test.mjs burn.test.mjs vista.test.mjs crowd.test.mjs pileup.test.mjs bart.test.mjs sections.test.mjs
      lookback.test.mjs bodycollide.test.mjs taunt.test.mjs flow.test.mjs

    Each entry: the owner's request, code, test, the rules that must not break, and where the full write-up is. Owner quotes are binding.

    file it names is gone. Counts of trail features go stale when a feature takes slots: re-measure
    with `node tools/where.mjs <kind>` and say which range (this file uses z 0 to 31200, 43.4 km of trail).

    must not import three.js or touch the DOM. The
    tests and the autopilot depend on it. So must

      data/  sidewinder.json voice_takes/ rootbeer_pads.glb howlau_parts.json

      features/  one write-up per feature

    Kinds built, what blocks a sculpt: `docs/features/editor.md`.

## Stream, use, drop (the owner, 2026-12-03)

The owner: "Anything that can be loaded while we ride and then used when ready and then discarded from memory should always be a rule right?"

**The rule.** Hold in memory only what is needed soon. What can wait is fetched during the ride, prepared just before it is needed, used, then dropped. A new asset or feature asks first: when is it needed, and could it arrive later and leave again?

**Why.** A phone has little memory and the browser kills a tab that grows past it; a ride is endless, so anything kept "just in case" only grows. Fetching during the ride also keeps the title screen short.

**Preparing never blocks a frame.** Fetching, decoding, uploading to the GPU and building geometry or textures are spread out or done off the frame. If a thing is not ready when it is wanted, it is skipped quietly and the ride goes on. Voices are the model: a line is fetched ahead, and if its sprite is not there in time nothing is said and nothing waits (no voices entry = silent).

**What stays loaded.** What is needed every frame, or is too slow to rebuild at the moment of use: shaders (compiled once; compiling mid-ride is a stutter), the ground and tree textures near the rider, the riders (characters load before the title screen), and the nearby terrain. Dropping and re-making these costs more than keeping them.

**The phone-stutter caveat.** Dropping is not free: freeing a texture or geometry and making it again can hitch a phone. Prepare early and in small steps, and drop in the same quiet way. Measure before moving something from "kept" to "streamed" (`docs/measurements.md`; ask for the pause menu's FPS readout on the phone).

**Never a time limit on a download** (`docs/gotchas.md`): a slow connection is slow, not failed.

**How to count memory.** Count what is alive at one moment, not what the ride has touched in total: textures at their decoded size (width x height x 4 bytes, a third more with mipmaps), geometry buffers, audio buffers decoded. Check `renderer.info.memory` (`geometries`, `textures`) at the start and after a few minutes riding: a count that keeps climbing is a leak against this rule.

## Moved from CLAUDE.md (2026-12-05, verbatim, to make room)

**Shaders, LOD, foliage** (`docs/rules.md`): shared GLSL has one copy; foliage gives way to the rider (`PUSH_GLSL`); after a three.js upgrade read the console first (`installShaderPatches()`); a material patch needs a `customProgramCacheKey`; LODs cross-fade on one metric; plants never appear in a wave.

**Stream, use, drop**: Characters still load before the title screen.

Tests layout line: `docs.test.mjs hud.test.mjs original-shader.test.mjs`: FPS readout, Original's shader hash.

## Moved (skillbail): from CLAUDE.md, Voices, skills, jumping (2026-12-05, verbatim, to keep it under 61,440 bytes)

Then "Hitting the skill obstacles from the side should result in a bail.": across a long edge over `SIDE_CRASH` 2.4 m/s where the side stands over `SIDE_H` 0.1 m, cause `skillside` (`physics.js` `_sideInto`; `skillside.test`).

`bonkFade`, 0.67 from 27 mph; `bonkfade.test`)

friends ride round it (`SKIRT`; `sideFalls` off).

Must not break: `upcoming()` reads only; a line later than `VOICE_LATE` 0.2 s is skipped; a rebuilt sprite gets its `level`; lines change in `tools/voices.mjs` (or `SHOUTS` / `LINES` in `passersby.js`), never by hand in `voices.json`; one speaker at a time, sparse; no `voices.json` entry = silent; the rut song (`rutsong`) is only the PLAYER's Rootbeer, once per rut section and at most every 10 minutes ("Don't sing the rut song more than once every 10 minutes."), a fall cuts it off.

## Moved from CLAUDE.md (2026-12-05, to keep it under 60 KB)

As they stood there (CLAUDE.md now has short forms):

**Headless-testable core** (tests and autopilot depend on it) must not import three.js or touch the DOM: `util.js`, `controls.js`, `adapt.js`, `ambulance.js`, `health.js`, `voiceslice.js`, `course.js`, `timeofday.js`, `boardstyle.js`, `styles.js`, `menuflow.js`, `riderload.js`, `padnav.js`, `rumble.js`, `segments.js`, `pileup.js`, `chatter.js`, `rider/{physics,buddy,idle,dims,ragdoll}.js`, `world/{land,fauna,passersby,lakeplan,paper,treemetrics,sidewinder,skillplan,brushplan,slowplan,bermjumps,burnplan,meadowcards,vistaplan,sections,sectioncheck,sectionload}.js`, `tutorial.js`.

**Shaders, LOD, foliage** (`docs/rules.md`): shared GLSL has one copy; foliage gives way to the rider (`PUSH_GLSL`); after a three.js upgrade read the console first (`installShaderPatches()`); a material patch needs a `customProgramCacheKey`; LODs cross-fade on one metric; plants never appear in a wave.

**Things on the tread have two halves that must agree.** Rocks and root mats: `land.js` owns the list (`trailObstacles`), physics adds it, `groundcover.js` draws it. Change a shape in `land.js` only.

**Places** (`land.js` `placeAt`, `PLACE_ORDER`) arrive every 520 m: a record of numbers everything reads (deeper than `WADE_DEPTH`: a wipe-out, cause `water`). Rules (`docs/rules.md`):

`node tools/testsum.mjs [pattern]` prints failing tests and the first error line (full log saved): use it, not raw `npm test` (about 5 minutes). Other tools: `docs/measurements.md`.

**One world function.** Physics, meshing and placement all sample `land.js`; a mesh never has its own ground. Endless: per-cell, seeded, `CellCache`.

Skills: `.claude/skills/`. Hooks (`.claude/settings.json`): `session-start.sh` installs packages; `check-edit.sh` syntax-checks edited JS and runs the matching tests; a failure is real.

| speed numbers, pushback, TOP / BEST / sound / controls / goofy / stepping off, the quick stop (`stepoff.js`) / the ambulance / health |

| the Watercolour / Cartoon / Storybook / Pixar / Low-poly art style |

- Where: `tools/where.mjs <kind>` (trail features), `src/world/land.js` (the world), `src/rider/physics.js` (the board), `src/main.js` (loop, `window.__tf`).

**Sign conventions** live in the header of `physics.js`; change one only with `tests/physics.test.mjs`.

Must not break (all four): Original's shader text byte for byte; the same colliders as Original (the collider hash); one style knob set at a time (`STYLE` / `ART` / `PAPER_STYLE`, `timeofday.js`).

- **The service worker keeps the files on the phone** (`?nosw` turns it off). **Publishing the artifact must always send `sw-manifest.json`** (and `sw.js` when changed). `docs/gotchas.md`.

- **Stale builds.** Commit before building; quote the title screen's `build <short commit>` with each link (`docs/gotchas.md`).

Elsewhere in `docs/`: `rules.md`, `gotchas.md`, `measurements.md`, `threejs.md` (before shadows, instancing, materials; read `node_modules/three`), `lessons.md`.


Tool lines moved from the CLAUDE.md Layout tree (2026-12-05, verbatim, to make room):

```
  swim.cjs  how much a painted style swims
  grades.mjs tailride.mjs  grades by kind; autopilot with tail drag
  sidewinder_profile.mjs  the Sidewinder GPX
  make-artifact.mjs sw-manifest.mjs make_icons.mjs
  rider_rootbeer.mjs rider_bolt.mjs rider_ranger.mjs rider_pixie.mjs rider_howlau.mjs rootbeer_pads.py rider_howlau_blender.py
  voices.mjs voice_add.mjs voicelib.mjs voices_align_el.mjs voices_cut_gaps.mjs voice_levels.mjs  voices
  pack_ground.py meadow_ground.py pack_structures.mjs build_props.mjs bake_valley_cards.mjs  asset packs
```

More tool lines moved from the CLAUDE.md Layout tree (2026-12-05, verbatim, to make room for the Taunt entry's "all out" quote):

```
  soundlevel.cjs cullcheck.cjs gpucost.cjs cpuframe.cjs imgdiff.mjs  measure
  section_check.mjs  check an editor section (--ride)
  build_riders.mjs rider_kit.mjs  rider characters
```

Tool lines added here directly (CLAUDE.md is at its cap):

```
  lupine.py ranges.py  Blender (Codex's): Clear Light's lupine clump, far ranges strip (docs/features/clear-light.md)
  ranges_dem.py  the LOOK2 horizon, from real terrain (same doc)
```

Gotcha lines moved from CLAUDE.md (2026-12-05, verbatim, to make room for the Bigfoot entry; their detail is in `docs/gotchas.md`):

```
- **Never put a time limit on a download** (`docs/gotchas.md`).
- three r187: use `PCFShadowMap` (not `PCFSoftShadowMap`) and `THREE.Timer` (not `Clock`).
- More: `docs/gotchas.md`, `tools/cullcheck.cjs`.
- Title picks bind by data attribute only (`button[data-q]`, ...): `docs/gotchas.md`.
```

Layout tree lines moved from CLAUDE.md (2026-12-05, verbatim, to make room for the Body varial entry; tests/ keeps its last line there):

```
  helpers.mjs  autopilot ride, shared helpers
  passersby-harness.mjs  player, friends, traffic
  bermjump-ride.mjs  rides a jump
  sections-world.mjs  world outside a section, hashed
  fixtures/  section-*.json
  pileup-crew.mjs  player and two friends, pile-ups
  tutorial.test.mjs  Learn to ride
tools/
  testsum.mjs  the tests, short
  where.mjs  a trail feature's count, positions
  shot.cjs shotset.cjs  headless screenshots (software GL)
  ship.mjs merge_branch.mjs wt-setup.sh  ship, merge, worktree
  docs_diff.mjs  proves a reshuffle lost nothing
editor/
  README.md  the trail editor (/editor/)
.claude/
  settings.json  hooks
  hooks/  session-start.sh, check-edit.sh
  skills/  add-scanned-asset brief-helper merge-branch playtest publish tune-ride voices
docs/
  lessons.md voices.md measurements.md threejs.md rules.md gotchas.md
public/
  sw.js  the service worker
  manifest.webmanifest  web app manifest
  assets/  ground/ props/ rider/ structures/ styles/ voices/ grass_card.webp
```

## As CLAUDE.md had it before the docs review (2026-12-05, verbatim)

Lines shortened, regrouped or corrected in CLAUDE.md on 2026-12-05 (every owner quote stays there), as they stood. Corrected as stale: friends "up to two" (now any number to `MAX_FRIENDS` 8, `menuflow.js`); `world/sectionload.js` in the headless list (it is `src/sectionload.js`).

From "Preamble":

```text
**Keep this file and `README.md` current.** A change that adds a module, tool, asset pipeline, control, convention or gotcha updates both in the same change.
**A new module (or test, tool, skill) goes into the Layout
tree in the same change**: `tests/docs.test.mjs` fails when a `src/` module is missing from it or a
file it names is gone. Re-measure trail-feature counts: `node tools/where.mjs <kind>` and
name the range (this file: z 0 to 31200, 43.4 km of trail).
**This file is loaded whole into every session and every helper, so it stays short** (the test
fails over 60 KB). A **new feature** gets its full write-up in `docs/features/<name>.md` and a 3 to
6 line entry under Features here (what it is, the owner's request quoted verbatim, modules, test,
the rules that must not break, `Details:`), a row in the table below, its modules in the Layout
tree and a line in `README.md`. Owner decisions and their quotes always stay here, word for word.
After moving text out, `node tools/docs_diff.mjs` proves nothing was lost.
```

From "Read first: which doc for which job":

```text
| mountains / the Sidewinder downhill, `course.js` | `mountains.md` / `sidewinder.md` |
| great lakes / landmarks / trail signs | `great-lakes.md` / `landmarks.md` / `signs.md` |
| berms, bank physics, pump tracks / flow sections / steep drops / long steeps | `berms-pump-tracks.md` / `flow-section.md` / `steep-drops.md` / `long-steeps.md` |
| skills features / trail traffic / wildlife | `skills.md` / `traffic.md` / `wildlife.md` |
| brush runs (`brushplan.js`) / long bridges | `brush.md` / `long-bridges.md` |
| burnt forest / meadow flower cards (`meadowcards.js`) | `burnt-forest.md` / `valley-cards.md` |
| vistas, long views, how far the trail is seen | `vista.md` |
| boulder gardens, trail splits, fords (`slowplan.js`) | `slowareas.md` |
| friends (`buddy.js`) / pile-ups / voices and chatter | `friends.md` / `pileups.md` / `voices.md` (then `docs/voices.md`, `voices` skill) |
| day and sunset / the Workshop, board colours / the sunset headlight | `time-of-day.md` / `workshop.md` / `headlight.md` |
| the title screen's steps (`menuflow.js`) / rider switching / Start at (`checkpoints.js`) | `menu.md` / `rider-loading.md` / `checkpoints.md` |
| segment timing, the Times screen | `segments.md` |
| tail drag, steep descents | `tail-drag.md` |
| body varial, switch stance | `body-varial.md` |
| speed, pushback, TOP / BEST / sound / controls / goofy / step off, quick stop (`stepoff.js`) / ambulance / health | `speed.md` / `sound.md` / `controls.md` / `goofy.md` / `step-off.md` / `ambulance.md` / `health.md` |
| how characters are built / motion on a straight | `characters.md` / `rider-motion.md` |
| a controller in the menus, rumble / haptics | `controller.md` |
| GPU cost, post chain, forest thinning | `graphics-pass.md` |
| the rider's body against solids | `body-collision.md` |
| the trail editor, `?section=` (`sections.js`) | `editor.md`, `docs/handoff/editor-section-contract.md` |
| Learn to ride (`tutorial.js`) | `tutorial.md` |
```

From "How the owner works":

```text
  - Board is tuned to a Onewheel **GT-S**, with the owner's own speed numbers (2026-11-29: "Pushback beep at 22, haptic starts at 25, nosedive at 30, unless going down hill where it could get to 32. Uphill maybe 28"): `V_PUSHBACK`, `V_BUZZ`, `noseSpeed(grade)` in `physics.js` (riding switch the same). Friends: Features. Timings: `speed.md`. **Speed scale** ("lets try adjusting the speed.  it still feels a slow."; "to be clear on speed.  What is 30mph now should be what 20 feels like I think"; picked "Real speed up 1.5x, numbers stay"; "i think it is a simple adjustment of the math is all for the speed."): the world plays `SPEED_SCALE` 1.25 times the wall clock (the owner of 1.5: "that is too fast.  I think you did 1.5x from what we had?  try 1.25") (`main.js` `tick`); numbers untouched. `tests/speedscale.test.mjs`. Then "ok, finish what you started, but if I want to tweek it further just to get the feel of the speed, could we just change the formula and try it and then once I find the right feel then you do the rest of the physics work?": `?speedscale=<n>` is saved, shown on the build line; `speed.md`. Feel pass (the owner: "I think you should take a pass.  Hikers, animails, bikers, should not be faster.  Other onewheelers would be so they pass by us.  And then the physics for everything should feel right."): hikers, bikers, animals keep the wall clock, onewheelers the world's; a board in the air and a fall keep the wall clock (`BoardSim.pace`); on the ground the world's. `speed.md` "Feel pass".
  - The rider **Rootbeer** is the owner (it was first labelled "You"), dressed from their photo ("Use this photo as reference and try the new technique", "Replace the old Rootbeer with this look"): `docs/features/rootbeer.md`. Change the look in `tools/rider_rootbeer.mjs`, not in the `.glb`. Race plate "51", left thigh.
  - **Bolt, Ranger and Pixie** (the owner: "Add three more characters", 2026-11-29) each by its own `tools/rider_<name>.mjs`. Pixie has her own hair ("Pixie is just a clone of Michelle. She needs a different hair style": a spiky violet pixie cut). No voices until `voices.json` has an entry: a character without one is silent. Recipes: `docs/features/characters.md`.
  - **Redwood (Easy) steers from anywhere on the touch screen** (the owner: "When in redwood mode there should only be the right stick for turning no matter where i touch. On the phone i tend to grab in the middle and sometimes it is the left stick and i can't turn"): superseded: touch splits as in Skyline (`steerOnly` unused).
  - Sticks (gamepad AND the two on-screen touch sticks, one mapping in `Input._sticks()`): left stick up/down = speed, right stick left/right = steer, and **nothing else**. Sticks moving the camera was tried and rejected ("nuts"). `tests/input.test.mjs`. Jump is Space, gamepad A (Cross) or the right trigger R2 ("make right trigger be jump"; "R2 should be jump. R1 should be lookback. I am using a PS5 comtroller"), never RB, and an on-screen button on touch screens (right edge, a little below mid-screen: the owner asked for it there; with Look (hold), Stop, Taunt: "how do i look back, stop, taunt, etc?"). Stick steering is curved (`STEER_EXPO`) because the linear stick was "a tad too sensitive".
  - **Rail guards are coloured per character** (the owner: "have the different riders have different coloured rail guards"): `GUARD_COLORS` (`boardstyle.js`).
  - **The Workshop** (the owner: "Add a workshop from main menu where you can customize your board by picking the color of your railguards and bumpers for now. It should be it's own screen with the board up on a workbench in the resting position"). Details: `docs/features/workshop.md`.
  - **Speed is top centre; the timer, battery, distance, health and `#top` top left** (the owner: "The speed should be in the top center of the screen.  And then move the timer to where the speed is now"). `#top` "TOP 26.0 mph · BEST 27.4" (the owner: "we should record your top speed in the upper left"; `tf-top-speed`); a best toasts "New top speed 26.0 mph". `speed.md`.
  - **Friends, not a race.** Up to two riders come along ("we are friends on an adventure ride together"): they let you pass ("if I send it and get in front for a bit that is fine"), catch up and take the front again ("the closest to a race we get"). No timer, positions or score; the taunt is opt-in ("Taunt"). Picked on the Friends step (Solo = none); "friends should default to Howlau and Gent". `friends.md`.
- **Bridge planks** (the owner: "a sound effect for going over bridges that sounds like going over wood planks. Thump Thump Thump Thump Thump real fast"): `Sound._planks()`; `sound.md`.
- **Pushback beep and haptic buzz** (the owner: "When I hit pushback there should be a slight beep, then haptic feedback as it approaches nosedive territory. That is what the real onewheel does"). `sim.beep`, `sim.haptic`; `Sound._warn()` ("just one beep", twice "a bit quieter"), `rumble.js`; HUD "Ease off — nosedive risk". `tests/physics.test.mjs`; `sound.md`. Then "Also there is no haptic feedback in the controller when I hit pushback": firmer. "remove the first pushback beep": no 22 mph sound. "lower the volume of the pushback "haptics"": the buzz sound is half (`Sound._warn`). Then "also lower the volume down some more for the pushback warning.  for me, it is always on.  I think in workshop we could have some board tuning settings and turning off pushback warning could be one of them." and "The pushback sound was faster.  Was that because it is starting later so it is already at the max warning?" (yes): the buzz rises over `BUZZ_RAMP` 3 mph; Workshop "Board tuning" switch (`tf-board-tune`); `sound.md`, `workshop.md`.
- **Voices** (the owner: "dialog voices for things like when people fall to make comments and such, or fun noises when people bonk etc. Use all the onewheel lingo"): see Features, "Voices"; the recording history is `docs/voices.md`.
- **Control modes** (the owner: "add a simple control mode. You just go 13 mph and all you do is turn and jump. It is called Redwood (Easy) Mode. Current controls are Skyline (Advanced) mode"); kept in `tf-controls`; a new game defaults to Redwood (the owner: "Default a new game to Redwood controls"), a saved pick wins. The **speed picker** (the owner: "For redwood mode have a speed selection on the left. 10.15.20 mph speeds to select"; "10 mph in bottom and 20 on top and stop button at bottom") is superseded: "Let's change redwood mode to not have the speed selections on the left.  It controls the same as Skyline, except the max speed is 25 so there is no worry of nosedive." Redwood is Skyline's sticks capped at `REDWOOD_MAX` 25 mph (`physics.js` `vCap`, `controls.js` `applyControls`). Gentler steering (the owner: "Also maybe redwood should not only top out the speed but also make the turning less sensative so people don't go flying into the first tree."): reverted ("That steering change to redwood makes it to hard to turn.  Revert it"): `REDWOOD_STEER` 1. Rocks never wobble a Redwood ride ("No rock wobble on redwood.": `wobbleFalls` off); roots are the logs, no more. `tests/redwood.test.mjs`; `docs/features/controls.md`.
- **Pause / back to the menu** (the owner: "how can I get back to home screen/settings?"). P, Esc, gamepad Start, `#pauseBtn`.
- **Goofy riders** (the owner: "have Trooper and Ranger ride goofy"): right foot forward. `GOOFY` in `rider/rider.js` . Details: `docs/features/goofy.md`.
```

From "Layout":

```text
  padui.js  the menus' focus ring and button hints
  ambulance.js  the ambulance: state, route, medics
  pileup.js  pile-ups: riding into anyone who is down
  health.js  health per ride: damage, healing, knockout
  checkpoints.js  Start at: each kind's n-th checkpoint
  segments.js  segment timing: stretches, timer, bests
  times.js  the Times screen: best and last per segment
  tutorial.js  Learn to ride: the beats, cards
  camera.js  chase camera, calm in a wipe-out
  hud.js  speed, battery, distance, TOP / BEST, toasts, subtitles
  audio.js  all sound, synthesised; voice sprites
  voiceslice.js  voice lines cut from a sprite, decoded LRU
  course.js  which ride: always the endless trail
  sectionload.js  ?section=: an editor section laid
  boardstyle.js  the Workshop's colour choices
  workshop.js  the Workshop screen: scene, colour panel
  downloads.js  loading manager, failed URLs
    sections.js  editor sections: format, sculpt math
    sectioncheck.js  sectionRidable(doc), with reasons
    forest.js  trees: placement, thinning, LODs, trunks
    groundcover.js  scanned props, grass and flower cards
    meadowcards.js  Valley meadow cards: tiles, picks
    structures.js  bridges, log cabins, a mountain's lookout
    lakeplan.js  a great lake's things at time t
    paper.js treemetrics.js  Low-poly facets, tree sizes (pure)
    bermjumps.js  berm jumps: where, what shape
    burnplan.js  burnt forest: where, how burnt
    vistaplan.js  vistas, long views: where, how open, haze
    skillplan.js  skills features, a split's beams
    critters.js  the animals' models and poses
    wildlife.js  draws them (instanced per species)
    passersby.js  trail traffic: encounters, lanes, shouts
    folk.js  hiker, bike, onewheeler, truck models
    friends.js  the two friends' boards, bodies, characters
    dims.js  board dimensions shared by physics and models
    skin.js  rigged character driven by the solved joints
    merge.js  collapses rigid parts into few draw calls
```

From "Rules that keep it working":

```text
**Headless-testable core** (tests and autopilot depend on it) must not import three.js or touch the DOM: `{util,controls,adapt,ambulance,health,voiceslice,course,timeofday,boardstyle,styles,menuflow,riderload,padnav,rumble,segments,pileup,chatter,tutorial}.js`, `rider/{physics,buddy,idle,dims,ragdoll}.js`, `world/{land,fauna,passersby,lakeplan,paper,treemetrics,sidewinder,skillplan,brushplan,slowplan,bermjumps,burnplan,meadowcards,vistaplan,sections,sectioncheck,sectionload}.js`.
**Riding switch is just riding** (the owner: "you should be able to go just as fast backwards. That is just riding switch"). `BoardSim.step` mirrors its speed laws by `sw = travelSign`: same pushback, buzz and nosedive either way (`tests/physics.test.mjs`).
to 0.1 s after the wheel meets a rock or root is a bonk (held through: a knock, a speed wobble over 20 mph (saved by easing off or holding jump): "Spots like this over 18mph and not actually bonking these things should cause me to lose control.  Maybe not fall, but get squirrelly for sure."; "don't have me wobbling when on the trail at speed.  it is annoying.  It should only happen when I am off trail or running over rocks and logs and such"; "the wobble is to fast back and forth.  It is like a spaz" (`SW_HZ` 2.2); before it "I am also not having any issues with hitting rocks or logs when going over 20mph like we talked about"; then "and still, when I am going over 20mph and run over logs and rocks in the trail, I should loose balance and bail if I do not slow down or press jump to lower myself"; "And do roots cause wobble?  They should"); at a lip it adds the hop.  Landing crooked bails ("When i land at an angle i should bail. The faster i am going the less the angle needs to be"): air steering past the takeoff carve twists the nose; over `landAngle(speed)` is cause `sideways`. Details: `docs/features/controls.md`.
**Sign conventions**: `physics.js`'s header; change one only with `tests/physics.test.mjs`.
**Pop-in: never hard-cut what shows** (`docs/features/pop-in.md`; `tools/popmeter.cjs`).
**Sharpness is the last thing given up**: `adapt.js`'s ladder (`tests/adapt.test.mjs`).
**Stream, use, drop** (the owner, 2026-12-03: "Anything that can be loaded while we ride and then used when ready and then discarded from memory should always be a rule right?"): fetch during the ride, prepare just before use, drop after; preparing never blocks a frame. Details: `memory-budget.md`, `docs/rules.md`.
```

From "Features":

```text
Each entry: request, code, test, rules that must not break, write-up. Owner quotes are binding.
```

From "Cartoon, Storybook, Pixar, Low-poly (art styles)":

```text
(Cartoon, the owner: "try a different art style that is a bit more cartoony.  Rounded and smooth.  Bright and colorful.  Same game, same layout, just different style."; "for cartoony i an thinking pixarish?". The other three: "Those are ok. Keep them. Make new branches though for 3 more. You used all the same objects. I was thinking you would make all new objects. That everything would look different and have different geometry. The trail and mechanics would be the same but all the objects would change. To look more like the reference images we had."; "It is a full re-imagine of the worlds look and feel."; Pixar: "Like for the pixar one, if the characters end up looking like this as an example of how radically different i am willing to let you go, i would not be surprised.") `src/storybook/`, `src/toon/`, `world/paper.js`, `lowpoly.js`, `treemetrics.js`; `tests/storybook.test.mjs`, `toon.test.mjs`, `paper.test.mjs`.
```


From "Rules that keep it working" (Jumping), moved out of CLAUDE.md to make room:

```text
Landing crooked bails: air steering past the takeoff carve twists the nose; over `landAngle(speed)` is cause `sideways`.

## Moved from CLAUDE.md (2026-12-05, the quick stop riding switch; verbatim, to make room)

The "Step off at a stop, quick stop" entry as it stood (every owner quote stays in CLAUDE.md):

```text
(the owner: "Is it possible that when a rider stops he steps off the board and the board drops to it's resting position. They can keep their rear foot on and take the other foot off and put their hands on their hips? Or maybe there is a button to do it, which would allow us to try to perform a quick stop. and then when I press forward he puts his front foot back on and goes.") By itself at a stop; X / Square or key X: the quick stop. `rider/stepoff.js`, `physics.js` `QS_*`, `rider.js`; `stepoff.test`.
Must not break: a look only; the quick stop never falls or nosedives, mirrored by `travelSign`.
Then: "The foot off at a stop is great, but the rider steps off backwards and face forward, not foot forward.  Although if you want to leave that animation for Trooper and the Robot, it might be their signature moves?   Also, the stop button is good, but if I press that, it should be a hard slam of the back down to the ground and it will scrape like the downhill adjustments you are doing and it will stop faster because it has the motor and the drag stopping you.  Then the foot comes off right before it stops and you are so cool." A slammed tail (`QS_SCRAPE`, never `tailLoad`); foot forward but Trooper, Bolt (`OFF_STYLE`). Then "i meant left!   It is at the right distance though.  Just wrong side of the board.  And they should start in this position when the game starts.": heel side, goofy mirrored; rides start stepped off.
```

## Voices: must not break (moved from CLAUDE.md, 2026-12-05, verbatim)

`upcoming()` reads only; a line later than `VOICE_LATE` 0.2 s is skipped; a rebuilt sprite gets its `level`; lines change in `tools/voices.mjs` (or `SHOUTS` / `LINES` in `passersby.js`), never by hand in `voices.json`; one speaker at a time, sparse; no `voices.json` entry = silent.

Bart Miller: `BART_LINES` now and then at a nosedive or pushback (`BART`, `?bart=1`; `bart.test`); a real person: no jokes about his injuries, no drinking, nothing invented or insulting.

Conversations (`CONVOS`, 56): their rules in `voices.md`; new ones at the END, in character (nothing invented about Rootbeer or HowLau), appended to the sprites.

## CLAUDE.md's two process paragraphs, as they were (moved 2026-12-05, verbatim)

**Keep this file and `README.md` current**: a change that adds a module, tool, asset pipeline, control, convention or gotcha updates both, and a new module (or test, tool, skill) goes in the Layout tree (`tests/docs.test.mjs` checks `src/`). Re-measure trail-feature counts with `node tools/where.mjs <kind>` and name the range (here z 0 to 31200, 43.4 km of trail).

**Loaded whole into every session and helper: keep it short** (the test fails over 60 KB). A new feature: `docs/features/<name>.md`, a 3 to 6 line Features entry (request verbatim, modules, test, must-not-break, `Details:`), a table row, Layout lines, a README line. Owner decisions and their quotes always stay here, word for word; other text moves out verbatim (`node tools/docs_diff.mjs origin/main` proves nothing was lost).


Moved out of CLAUDE.md to make room (menu music merge), verbatim:

```text
 (shadows, instancing, materials; read `node_modules/three`)
 (`?music=0` is a test switch)
, faded 1.5 s
; after the first tap

## Moved from CLAUDE.md (2026-12-05, the friends' start delay; verbatim, to make room)

Two lines as they stood:

```text
**Keep this file and `README.md` current**: a change that adds a module, tool, asset pipeline, control, convention or gotcha updates both, and a new module (or test, tool, skill) goes in the Layout tree (`tests/docs.test.mjs` checks `src/`). Re-measure trail-feature counts with `node tools/where.mjs <kind>` and name the range (here z 0 to 31200, 43.4 km of trail).
```

```text
**Shaders, LOD, foliage**: `docs/rules.md` (one GLSL copy, `PUSH_GLSL`, `installShaderPatches()`, `customProgramCacheKey`, one LOD metric, no plant waves).
```


Shortened in CLAUDE.md to make room (start delay merge), original wording:

```text
  all sound, synthesised; voice lines from sprites, decoded LRU
  where (pure): brush, berm jumps, burns, vistas
  traffic logic; people, truck; drawn; ambulance
```


More Layout lines shortened in CLAUDE.md, original wording:

```text
  controller: menus, focus ring and hints, haptics
  scanned props, grass, flower cards; Valley cards
  Low-poly: facets, tree sizes (pure); drawn
  editor sections: format, sculpt; sectionRidable
  tree prototypes; placement, thinning, LODs, trunks
```

From "Features", moved out of CLAUDE.md (2026-12-05, verbatim) to make room for the Trick button (body varial):

```text
Each entry: request (owner quotes are binding), code, test (`x.test` is `tests/x.test.mjs`), must-not-break, write-up (`Details:` in `docs/features/`).

## Moved from CLAUDE.md (2026-12-05, off a skills feature without a jump; verbatim, to make room)

The Flow sections and Tail drag entries' first lines as they stood (every owner quote stays in CLAUDE.md):

```text
(the owner: "Another good couple of features would be for a section to have like 8-10 high berms alternating on either side of the trail so you can ride up one, turn, ride down and back up the other side.  It is very flowy."; then "Those 8 berms that we did need to be spaces closer. Want to be able to go right down one and up the other. So they need to overlap a bit.") Nine overlapping 1.4 m berms (`flowWall`), at z 522 and 44106. `land.js` "Flow sections" (`FLOW_LIST`); `flow.test`.
(the owner: "Now there is a down side of these hills and that is going down them. The tail drags and make a scraping sound and you loose control. The rider must commit and lean forward or go down hard! It is one of the hardest and most fun things to do, so we will spend some time to get it right."; then "So when heading down hill and pressing forward, the board should tilt down slightly so it is not scraping. That is why you need to commit and go! The riders should be saying something about that as well on these steeps. Most of my falls are going down these and also the most satisfying moments of riding one out.") Past about 37% down; stopped on it, a fall (cause 'tail'). `physics.js` "Tail drag", `audio.js` `_scrape`; `tailscrape.test`.
```

Moved out of CLAUDE.md (trim), verbatim:

```text
The owner's rule for every session and repo: use subagents as much as possible, orchestrate, run independent jobs in parallel, and pick each one's model (Agent tool `model`): `fable` design, hard debugging, judgment reviews; `opus` substantial implementation, refactors, careful review; `sonnet` simple fixes, tuning, tests, docs, publishing; `haiku` mechanical lookups.

Brief each fully (it knows nothing else). Decisions and the final report stay here; name each job's model.
Read this file, then ONLY the docs for the job (`docs/features/`):
- Run: `npm run dev` (:5173; `tools/wt-setup.sh` in a worktree) · ship: `publish` skill.
- Where: `tools/where.mjs <kind>` (trail features), `world/land.js` (world), `rider/physics.js` (board), `main.js` (loop, `window.__tf`).
- Screenshots: `?frames=3`, `tools/shot.cjs` / `shotset.cjs`; no GPU: frame rate, sound, touch, gamepad unverifiable (say so).
  main.js  boot, game state, tick() / present(), debug hooks
  input.js  keys, mouse, touch sticks, gamepad: one stick mapping
  riderload.js  rider switching: prefetch, last pick wins
  fpsmeter.js  the FPS readout's numbers, from raw rAF timestamps
  util.js  math, seeded noise, CellCache, deepestOverlap
    land.js  THE world: trail, ground, places, features (pure)
    blank.jpg  stand-in for unused ez-tree photos
    water.js structures.js  water per 32 m cell; bridges, cabins, lookout
    lakeplan.js greatlake.js  a great lake: its things at time t; drawn
    paper.js treemetrics.js lowpoly.js  Low-poly: facets, sizes (pure); drawn
    ruts.js signs.js landmarks.js  ruts strip; trail signs (atlas); landmarks
    slowplan.js  boulder gardens, splits, fords: where, shape
    skillplan.js skills.js  skills features, a split's beams; drawn
    fauna.js critters.js wildlife.js  wildlife, Bigfoot: logic; models; drawn
    rider.js idle.js skin.js  pose solver; straight-line motion; rig
    ragdoll.js merge.js dust.js  wipe-out ragdoll; draw-call merge; dust
  tutorial.js  Learn to ride: beats, cards, playground
  camera.js  chase camera: four views, calm in a wipe-out
  pileup.js health.js  pile-ups, riders collide; health per ride
  downloads.js adapt.js  loading, failed URLs; load shedding
**Open to-do from the owner: `docs/next.md`** (read it first).

Also `docs/`: `rules.md`, `gotchas.md`, `measurements.md`, `threejs.md`, `lessons.md`.
  boardstyle.js workshop.js  Workshop: colours, tuning; its screen
  post.js speedblur.js  light shafts, bloom, grade; speed edge blur
  styles.js  art styles: the registry, the pick
  menumusic.js  menu music: when, fade
  controls.js  control modes: Redwood's 25 mph cap, varialOn
  padnav.js padui.js rumble.js  controller: menus, focus ring, haptics
    sections.js sectioncheck.js  editor sections: format, sculpt, check
    trees.js forest.js  trees: prototypes; placement, LODs
    groundcover.js meadowcards.js  scanned props, grass, flower cards
    buddy.js friends.js  a friend's riding brain; boards, bodies
    dims.js board.js  board dimensions; model + poseBoard()
    sidewinder.js  the Sierra Sidewinder's profile
    brushplan.js bermjumps.js burnplan.js vistaplan.js  where (pure)
    physics.js  BoardSim; sign conventions at its top
    stepoff.js  stepping off at a stop, the quick stop
  chatter.js  who says what, when
  course.js sectionload.js  which ride (always endless); ?section=
  segments.js times.js  segment timing; the Times screen
  ambulance.js rideover.js  the ambulance; the Ride over screen
```

Moved out of CLAUDE.md (camera lag trim), verbatim:

```text
counts raw rAF timestamps (`fpsmeter.js`), not the clamped game dt: `58 fps (worst 31 ms)`, `30 Hz pace` when the browser itself paces frames; tail info on line 2.
Skyline, the player: Trick (`sim.trick()`) spins the body half a turn (on the ground with a plain hop); lands switch stance (`sim.stance`), the left stick reversed.
Redwood is Skyline's sticks capped at `REDWOOD_MAX` 25 mph (`physics.js` `vCap`, `controls.js` `applyControls`).
a switch on the Friends step (`ridersCollide`, off; `?collide=1`): upright riders solid, `_collide`, `buddy.js` `_noRam`; off, neither runs.
no 22 mph sound (HUD and rumble pulse only).
```

## Moved (gamefeel): Must not break lists from CLAUDE.md Features (2026-12-08, verbatim, to keep it under 61,440 bytes)

Each was the "Must not break" line of the feature whose `Details:` doc is named below it in CLAUDE.md (title screen is `menu.md`; Sidewinder `sidewinder.md`; skills `skills.md`; segments; etc).

```text
Must not break: a mountain's zigzag with other numbers (`SW_G`); `setCourse` runs before anything samples the land.
Must not break: `HILL_LIST` bounds are numbers; displaced features stay counted; groove walls 0.8 m off the line; no traffic.
Must not break: riding only, never in a fall; still third person; a held Look button on touch; RB is still next step in menus.
Must not break: no scrolling at 390 x 664, 844 x 390, 874 x 292; 44 px targets; returning players open on step 4; paused, Resume on every step.
Must not break: only a fall that empties the health meter sends it (`'health'`; never a nosedive alone; `?health=off`: nothing).
Must not break (all three): Original's shader text byte for byte; Original's colliders (the collider hash); one style knob at a time (`ART` / `PAPER_STYLE`, `timeofday.js`).
Must not break: the light is baked into shader text at boot, so a change reloads; judge the palette with post on.
Must not break: RB / R1 is look-back, never jump; riding sticks unchanged; `stop()` on pause, crash end, disconnect, a hidden page.
Must not break: Normal is the old curve (`STEER_EXPO` 1.6) bit for bit; the right stick only (never speed, keyboard, friends, physics); straight left / right is the old dead-zone value exactly.
Must not break: jump is only a jump; still held the old way `VARIAL_GRACE` after, over 2 mph: a fall (`varial`); off (Redwood, tutorial, friends) bit for bit.
```

## Moved (gamefeel, mushroom trip): Must not break lines from CLAUDE.md Features (2026-12-08, verbatim, to make room for the owner's "It was too long" quote)

The trail signs (`signs.md`), tail drag (`tail-drag.md`), trail skills features (`skills.md`) and friends (`friends.md`) entries, in that order.

```text
Must not break: `SIGN_RADIUS` 16.5 m follows the physics constants; a sign spot slides, never dropped.
Must not break: the player only (`sim.tailDrag`; off, friends bit for bit); mirrored by `travelSign`.
Must not break: each stands ON the centre line; its surface never steps; friends ride round it (`SKIRT`).
Must not break: distances are metres of trail (`trailLength`), never `s`; riders up are solid (`separate`).
```

## Moved (edithill): Must not break lines from CLAUDE.md Features (2026-12-10, verbatim, to make room for the owner's grand hill editing quote)

The menu music (`menu-music.md`), pile-ups (`pileups.md`), wildlife and Bigfoot (`wildlife.md`) and step off, quick stop (`step-off.md`) entries, in that order.

```text
Must not break: title screen and Workshop only, never riding / paused / over / tutorial; no on / off control.
Must not break: decided in `pileup.js` only, from `sim.crashed`; health as a fall, never the ambulance alone.
Must not break: Bigfoot is not in `faunaBetween`; never appears, vanishes or crosses near a rider.
Must not break: a look only; the quick stop never falls or nosedives, mirrored by `travelSign`.

## Moved from CLAUDE.md (2026-12-10, verbatim, to make room for the Side trails entry)

The tests' lines of the Layout tree, three Quick facts / Commands / Gotchas lines, one rule and one sentence of the preamble, as they stood:

```text
tests/
  steersens.test.mjs  board sensitivity
  trip.test.mjs tripfauna.test.mjs docs.test.mjs hud.test.mjs original-shader.test.mjs menumusic.test.mjs camlag.test.mjs  rest in Features
- Where: `tools/where.mjs <kind>`, `world/land.js`, `rider/physics.js`, `main.js` (`window.__tf`).
- Screenshots: `?frames=3`, `tools/shot.cjs` / `shotset.cjs`; no GPU: frame rate, sound, touch, gamepad unverifiable (say so).
- More: `docs/gotchas.md` (downloads, r187 shadows / timer, title picks), `tools/cullcheck.cjs`.
**Presets need a reload** (`quality.js`).
Skills: `.claude/skills/`. Hooks (`.claude/settings.json`): `session-start.sh` installs; `check-edit.sh` checks edited JS, runs its tests; a failure is real.
Re-measure trail counts with `node tools/where.mjs <kind>` (here z 0 to 31200, 43.4 km).
```

Three lines as they stood before a word was added to or taken from each (the preamble, the Layout's `where` line, the headless list):

```text
**Keep this file and `README.md` current**: a change that adds a module, tool, control or gotcha updates both; a new module, test or tool goes in the Layout tree (`tests/docs.test.mjs`). Re-measure trail counts with `node tools/where.mjs <kind>` (here z 0 to 31200, 43.4 km).
    brushplan.js bermjumps.js burnplan.js vistaplan.js tripplan.js  where
**Headless-testable core** (tests and autopilot depend on it) must not import three.js or touch the DOM: `{util,controls,adapt,ambulance,health,voiceslice,fpsmeter,course,timeofday,boardstyle,styles,menuflow,menumusic,volume,riderload,padnav,rumble,segments,pileup,chatter,tutorial,sectionload,checkpoints}.js`, `rider/{physics,buddy,idle,dims,ragdoll,stepoff}.js`, `world/{land,fauna,passersby,lakeplan,paper,treemetrics,sidewinder,skillplan,brushplan,slowplan,bermjumps,burnplan,tripplan,meadowcards,vistaplan,sections,sectioncheck}.js`.
```

And one rule's short form (its long version is "Sharpness is the last thing given up" above):

```text
**Sharpness is the last thing given up**: `adapt.js`'s ladder (`adapt.test`).
```

## Moved from CLAUDE.md (2026-12-10, verbatim, to make room for hill 13's numbers)

The right stick's entry (Board sensitivity) as it stood; CLAUDE.md now ends its explanation at "at any angle (`steerAxis()`, `input.js`)", without "; straight up / down steers nothing; it had used the radial dead zone, so up / down leaked into the steer":

(the owner: "I ask because the controller is being weird and i think it is because of that.   We could add a board sensitivity setting in the workshop that would really be the right stick sensitivity." Then: "Ah i see what it is with the controller.  The right stick is doing a thing where up or down and to the right or left turns slower than straight left or right.  It makes it really weird to control.  Should just be left or right and just variable on how far the stick has moved."; then "So here is the issue i have with the controller.  If i push up and to the right fully, it should be the same as if i pushed full right dead center.  Any push left or right, regardless of angle should be the same.") The gamepad's right stick: its side is the direction, how hard it is pushed is how much, at any angle (`steerAxis()`, `input.js`); straight up / down steers nothing; it had used the radial dead zone, so up / down leaked into the steer. Workshop "Board sensitivity" (Gentle / Normal / Quick / Sharp, `tf-steer-sens`): `controls.js` `steerStick` / `STEER_STEPS`, `Input.steerSens`, `workshop.js`; `tests/steersens.test.mjs`, `input.test.mjs`.

## Moved from CLAUDE.md (2026-12-10, to make room for "Straights"; verbatim)

From "Pile-ups":

```text
Must not break: decided in `pileup.js` only, from `sim.crashed`; health as a fall, never the ambulance alone.
```

From "Wildlife, Bigfoot":

```text
Must not break: Bigfoot is not in `faunaBetween`; never appears, vanishes or crosses near a rider.
```

From "Health":

```text
Must not break: damage only in `onCrash`, the player's; a 30 mph+ nosedive is never a knockout alone.
```

From "Art styles and the launch page":

```text
Must not break: a look only; Original is the fallback, its shader text byte for byte.
```

From "Burnt forest":

```text
Must not break: only pictures, checkpoints and segments import burnplan.js.
```

From "Segment timing":

```text
Must not break: game time, the player only; a fall only costs time (`respawned`).
```

From "Low frame rate warning":

```text
Must not break: once per session; never on Low or in a fall.
```

## Moved (sideedge): Must not break lines from CLAUDE.md Features (2026-12-10, verbatim, to make room for the owner's side trail edges quote)

From "Camera lag":

```text
Must not break: `?camlag=0` bit for bit; falls, look-back, switch.
```

## Moved from CLAUDE.md (2026-12-10, verbatim, to make room for the tail-drag turning quote)

From "Start at (checkpoints)":

```text
Must not break: places come from the pickers only (no ground sampling).
```

From "Riding-straight motion":

```text
Must not break: visual only; hips only drop; off in turns, air, falls, preload.
```

From "Mushroom trip":

```text
Must not break: by z only; no collider; only the colour on the tread; not in the tutorial or a section. Talk: `TRIP_LINES`, never drugs (`TRIP_BANNED`).

## Moved (mountainlegs): the Mountains and Straights entries from CLAUDE.md (2026-12-10, verbatim, to make room for the owner's "1170M" quote)

```text
(the owner: "How about adding in going up a mountain, a spot to enjoy the view and then coming back down. Maybe a switchback or two along the way?") `land.js` `mountain(k)` / `mountainAt`, `structures.js` `buildLookout`; `mountain.test`.
(the owner: "there are a few long stretches that are straight and kinda boring"; then "I like 1 and 2.  Add some of those humps we have here and there, a couple of rocks and roots as well.  and then bend a few") The long straights are the great lakes' rides (`tools/straights.mjs`): each shore swells, has rollers, 2 to 4 rocks and roots. Not bent yet (bends made berms or a sign): ask the owner. `land.js` "Straights"; `straights.test`.

From "Graphics pass":

```text
Must not break: High's look; thinning drops a tree, never moves one.
```

From "Long bridges":

```text
Must not break: the deck never steps (`onDeck`); rails are one geometry (`railCollide`).
```

From "Vistas":

```text
Must not break: a look only (tested both ways).
```

## Moved (stoke): lines from CLAUDE.md Features (2026-12-12, verbatim, to make room for the Stoke entry)

Each as it stood in CLAUDE.md; CLAUDE.md keeps the owner's words and a pointer.

- steep drops: Then "Just have that be a random thing riders do so they don't always stop." and "All the riders stopped at the first drop.  We wanted it to be a random thing for each rider to stop or just send it": `P_SKIP` 0.5, a fresh toss each ride (`place(player, salt)`).
- grand hills: Then, from the editor (2026-12-10): "Here are the settings i just tested": hill 13 is grade 0.54, face 141, `shape` plunge 0.76, lipR 16, midR 48, outR 49; 61 as was.
- traffic: Then (2026-12-05): "Make sure karins are not to close together.  Had two within 100m of each other": `KAREN_GAP` 600 m of trail between any two Karens, waiting or leading a group (`karenPostKept`; `tests/passersby.test.mjs`).
- board sensitivity: (the owner: "I ask because the controller is being weird and i think it is because of that.   We could add a board sensitivity setting in the workshop that would really be the right stick sensitivity." Then: "Ah i see what it is with the controller.  The right stick is doing a thing where up or down and to the right or left turns slower than straight left or right.  It makes it really weird to control.  Should just be left or right and just variable on how far the stick has moved."; then "So here is the issue i have with the controller.  If i push up and to the right fully, it should be the same as if i pushed full right dead center.  Any push left or right, regardless of angle should be the same.") The gamepad's right stick: its side is the direction, how hard it is pushed is how much, at any angle (`steerAxis()`, `input.js`). Workshop "Board sensitivity" (Gentle / Normal / Quick / Sharp, `tf-steer-sens`): `controls.js` `steerStick` / `STEER_STEPS`, `Input.steerSens`, `workshop.js`; `tests/steersens.test.mjs`, `input.test.mjs`.
- graphics pass: Then: "I think you could do a few less trees as well to help with performace.  Performance is fine on High, still unplayable on my iPad at Ultra.  But if we free up some head room then we can add more details to other things as they come up": `quality.js` `TOUCH`. "I still think you could cut the amount of the number grass objects in half and it would still look good and increase performance?": `groundcover.js` `GRASS_THIN`, `?grass=1` the old amount.
- mushroom trip: Then "Now that is trippy!  Ok, 1. It was too long.  It should be about 1/3 the length.  2. The ground should be those trippy colors through the whole thing until you get through it.  I like how the trees came back to \"normal\" first and then the ground gradually did.  The giant mushroom areas are fantastic.   What if the trail was a rainbow?": 1.3 km in all (was 3.9), the ground and a rainbow tread whole to the exit (`treadRainbow`).
- mushroom trip: Low-poly look in the grove: `tripLook`, `TWIN`; `?tripgo`.
- side trails: Must not break: hooked at `land.js`'s exported wrappers only (base world, main tread untouched); its rocks never in `trailObstacles`; a clean line past each.
- side trails: Then "for the side trail the trail is good, but there is no reason to stay on it.  There is nothing on the sides.  I think it needs to have things on the side to force you to stay on it.": boulders, trees, bushes, logs line both sides (`edgesOf`), a drop-off by each ledge (`BANK`); no speed cap.
- pile-ups: Then "Then have a setting to make it so riders can collide with other riders to make passing harder.": "Riders collide setting option should be on the Friends tab.  When selecting friends can decide if they can collide or not"; "and when I ride into another rider, they should go down too": a Friends step switch (`ridersCollide`, off; `?collide=1`). Then "i am running into others and no one is going down now.  maybe tweek it a bit.": from 3.5 mph closing both go down. Then "The rider collisions need a bit of forgiveness.  A bit." then "I think hitting arms should not count as collision with riders.  That alone would help a lots." then "And then anything under 10mph should not count": boards touching only (`BUMP_GAP` 0.46), under 10 mph closing nothing, from it both down, friends the same (`CRASH_V`).
- trail editor: Pump circuits (the owner: "i wanted to change the size.  I thought it would be a good use for the editor to be able to make the track as I want it.  I want to be able to edit everything in the editor."; "In my test rides until I save it and show it to you to make the updates to the real one.  all pump tracks should update when I change one.  I couldn't figure out how to edit the pump track.  I wanted to make it bigger and maybe even change the shape some."): `world` edits all; `worldedit.test`.
- skills: Then "Hitting the skill obstacles from the side should result in a bail.": `skillside` (`SIDE_CRASH`; `skillside.test`).
- skills: Then "If you go off an obstacle without pressing jump you should fall": `dropoff` (`DROP_FALL_H`; `dropoff.test`).
- friends: Then (2026-12-01): "other riders are not able to get in front of me anymore.  they are always way back.": left behind at a slow place, a friend chases to the front (`LEFT_BEHIND`).
- the headless list, before `stoke` and `finds` joined it: **Headless-testable core** (tests and autopilot depend on it) must not import three.js or touch the DOM: `{util,controls,adapt,ambulance,health,voiceslice,fpsmeter,course,timeofday,boardstyle,styles,menuflow,menumusic,volume,riderload,padnav,rumble,segments,pileup,chatter,tutorial,sectionload,checkpoints}.js`, `rider/{physics,buddy,idle,dims,ragdoll,stepoff}.js`, `world/{land,fauna,passersby,lakeplan,paper,treemetrics,sidewinder,skillplan,brushplan,slowplan,bermjumps,burnplan,tripplan,meadowcards,vistaplan,sections,sectioncheck,sidetrailplan}.js`.
## Moved (tailloosen): lines from CLAUDE.md Features (2026-12-12, verbatim, to make room for the owner's tail drag loosening quote)

From "Cartoon, Pixar, Low-poly (art styles)":

```text
Watercolour, Storybook: removed (2026-12-05); entries in `art-styles-plan.md`.
```

From "Learn to ride (tutorial)":

```text
Must not break: no field = the world; no records; never forced.
```

From "Side trails":
## Moved (randstart): from CLAUDE.md's Side trails entry (2026-12-12, verbatim, to make room for the owner's Random start quote)

```text
Must not break: hooked at `land.js`'s exported wrappers only (base world, main tread untouched); its rocks never in `trailObstacles`; a clean line past each.
```


## Moved (merge 2026-12-12)

Original "Must not break" lines moved out of CLAUDE.md word for word:

Must not break: points only go up (a fall costs nothing); player only; finds from place records, none in a trip, tutorial, section, Sidewinder; starters, Rider swatch open.

(Superseded 2026-12-12: the owner answered "Should a fall ever cost points? - Yes": a fall now costs a share of the ride's points, `stoke.js` `fallCost`; `docs/features/stoke.md`, `docs/features/decisions.md`.)

Must not break: pickers read place records, `smoothBase`, curvature only; from 10.7 mph a wall climbed across a groove throws; over 15 mph in a groove, a fall (`rutRide`; "you should not be able to ride in a rut over 15mph.  You will wobble and hit the side and fall for sure."); friends never bail.
## Moved (skillend): Must not break lines from CLAUDE.md Features (2026-12-12, verbatim, to make room for the owner's "go off the end" quote)

From "Trail traffic" (also in `docs/features/traffic.md`):

```text
Must not break: never solid, never in the way; onewheelers hold `ONEWHEEL_SPEED` 32 mph.
```

From "Trail editor sections" (also in `docs/features/editor.md`):

```text
Must not break: the game never imports `editor/`; no section = the base world; no step.
```

From "Trail skills features", as it stood before the owner's "go off the end" quote was added to it:

```text
Then "If you go off an obstacle without pressing jump you should fall": `dropoff` (`DROP_FALL_H`; `dropoff.test`).
```

## Moved (destinations): two "How the owner works" lines from CLAUDE.md (2026-12-12, verbatim, to make room for the destinations' quote)

```text
  - Sticks (gamepad AND the two on-screen touch sticks, one mapping in `Input._sticks()`): left stick up/down = speed, right stick left/right = steer, and **nothing else**. Sticks moving the camera was tried and rejected ("nuts"). `input.test`. Jump is Space, gamepad A (Cross) or the right trigger R2 ("make right trigger be jump"; "R2 should be jump. R1 should be lookback. I am using a PS5 comtroller"), never RB, and an on-screen button on touch screens (right edge, a little below mid-screen: the owner asked for it there; with Look (hold), Stop, Taunt: "how do i look back, stop, taunt, etc?"). Trick (the body varial): B / Circle, V, touch (Features). Stick steering is curved (`STEER_EXPO`) because the linear stick was "a tad too sensitive".
```

```text
- **Sound has to be heard on the phone's own speaker** ("I am not hearing sound"). Keep all three fixes (a tap, the silent switch, `LEVEL`: `sound.md`). The owner then said "the voices need to be louder": `VOICE_RMS` 0.11 / `VOICE_PEAK` 0.41, and the riding bed ducks to `DUCK` 0.4 under a spoken line. Later: "sound is not working from the start, i have to go in and adjust the sound to get it to work" (`sound.start()` on the first tap). Then "the sound is gone until i touch the screen again": pause only mutes. No sound on / off or mute toggle (removed 2026-11-29); "Need a volume slider in settings.": a master volume slider in Settings (`volume.js`). The wind is muted ("lets try muting the background \"Wind\" sound": `WIND_LEVEL` 0, `sound.md`).
```

```text
- The owner plays on a phone held sideways (about 844 x 390 CSS px). Default is **High** everywhere, a phone included ("default to high quality not low", 2026-11-29): `pickQuality`, key `tf-quality-v2`; `adapt.js` sheds load. Ultra Lite was removed ("ultra lite is still unplayable.  So no need for it."). The title screen must fit that height (`index.html`); for performance ask for the pause menu's FPS readout. **FPS readout** (the owner: "The fos always says 30 when i turn it on in the game.  And it is not true"): raw rAF timestamps (`fpsmeter.js`). `graphics-pass.md`.
```

```text
  - Board is tuned to a Onewheel **GT-S**, with the owner's own speed numbers (2026-11-29: "Pushback beep at 22, haptic starts at 25, nosedive at 30, unless going down hill where it could get to 32. Uphill maybe 28"): `V_PUSHBACK`, `V_BUZZ`, `noseSpeed(grade)` in `physics.js`. **Speed scale** ("lets try adjusting the speed.  it still feels a slow."; "to be clear on speed.  What is 30mph now should be what 20 feels like I think"; picked "Real speed up 1.5x, numbers stay"; "i think it is a simple adjustment of the math is all for the speed."): the world plays `SPEED_SCALE` 1.25 times the wall clock (of 1.5: "that is too fast.  I think you did 1.5x from what we had?  try 1.25") (`main.js` `tick`); numbers untouched. `speedscale.test`. Then "ok, finish what you started, but if I want to tweek it further just to get the feel of the speed, could we just change the formula and try it and then once I find the right feel then you do the rest of the physics work?": `?speedscale=<n>` is saved, shown on the build line when not the default; `speed.md`. Feel pass ("I think you should take a pass.  Hikers, animails, bikers, should not be faster.  Other onewheelers would be so they pass by us.  And then the physics for everything should feel right."): hikers, bikers, animals keep the wall clock, onewheelers the world's. `speed.md` "Feel pass".
```

The headless-pure list as it stood before `destplan.js` joined it:

```text
**Headless-testable core** (tests and autopilot depend on it) must not import three.js or touch the DOM: `{util,controls,adapt,ambulance,health,voiceslice,fpsmeter,course,timeofday,boardstyle,styles,menuflow,menumusic,volume,riderload,padnav,rumble,segments,stoke,pileup,chatter,tutorial,sectionload,checkpoints}.js`, `rider/{physics,buddy,idle,dims,ragdoll,stepoff}.js`, `world/{land,fauna,passersby,lakeplan,paper,treemetrics,sidewinder,skillplan,brushplan,slowplan,bermjumps,burnplan,tripplan,finds,meadowcards,vistaplan,sections,sectioncheck,sidetrailplan}.js`.
```

## Moved (spreadfinds): Must not break lines from CLAUDE.md Features (verbatim, to make room for the owner's cabin / spread quote)

Also in the matching `docs/features/` pages:

```text
Must not break: nothing drags.
Must not break: never solid, never in the way; onewheelers hold `ONEWHEEL_SPEED` 32 mph.
```

The Stoke entry's request line as it stood before the spread quote was added (the new line in CLAUDE.md is this plus the quote):

```text
(the owner: "Side trails 5x would be for distance is what I was thinking.  Maybe it should be 10x actually.  Skip the achievements for now.  Skip the lore.  I like the idea of having to find railguard and bumpers that are different colors to unlock those colors in the workshop though!  It gives a reason to go down the side trails.  Maybe behind a cabin and what not as well."; "riding on berms is style points as well"; "you can make 2 standard colors available to start for both rail guards and bumpers and then you find the rest.  have one guard and one bumper like 200m into the trail so people see you can find them."; "make sure the skill obstacles give some good points for riding them end to end") Points, odometer, finds that unlock Workshop colours. `src/stoke.js`, `world/finds.js` (the table, `addFinds`), `findmeshes.js`; `stoke.test`, `finds.test`.

## Moved (cleanup): Must not break lines from CLAUDE.md Features (2026-12-12, verbatim, to make room for the fender and TV-menu quotes)

From "Long steeps and rut sections" and "Trail traffic" (also in `docs/features/long-steeps.md`, `traffic.md`):

```text
Must not break: see `long-steeps.md`; friends never bail.
Must not break: never solid, never in the way; onewheelers hold `ONEWHEEL_SPEED` 32 mph.
```

CLAUDE.md's HUD-scale entry as it stood before the menu scale was added (verbatim):

```text
- **The HUD scales on big screens** (the owner: "The text in the top left does not scale with screen size.  I am testing on my tv and that text is tiny."): `--hud-scale` (`index.html`), phones unchanged; new HUD sizes are `calc(N px * var(--hud-scale))`. `tests/hud.test.mjs`; `hud-scale.md`.
```
## Moved (decisions): from CLAUDE.md (2026-12-12, verbatim, to make room for the owner's answers in `docs/features/decisions.md`)

The rule stays in CLAUDE.md ("Rules that keep it working"); its list of files is here, as it stood:

**Headless-testable core** (tests and autopilot depend on it) must not import three.js or touch the DOM: `{util,controls,adapt,memwins,ambulance,health,voiceslice,fpsmeter,course,timeofday,boardstyle,styles,menuflow,menumusic,volume,riderload,padnav,rumble,segments,stoke,pileup,chatter,tutorial,sectionload,checkpoints}.js`, `rider/{physics,buddy,idle,dims,ragdoll,stepoff}.js`, `world/{land,fauna,passersby,lakeplan,paper,treemetrics,sidewinder,skillplan,brushplan,slowplan,bermjumps,burnplan,tripplan,finds,meadowcards,vistaplan,sections,sectioncheck,sidetrailplan,destplan}.js`.

Lines of an older CLAUDE.md (016e1e6) that later merges had reworded, kept here word for word for `tools/docs_diff.mjs`:

```text
  - Board is tuned to a Onewheel **GT-S**, with the owner's own speed numbers (2026-11-29: "Pushback beep at 22, haptic starts at 25, nosedive at 30, unless going down hill where it could get to 32. Uphill maybe 28"; the buzz is now 28, see Pushback below): `V_PUSHBACK`, `V_BUZZ`, `noseSpeed(grade)` in `physics.js` (riding switch the same). **Speed scale** ("lets try adjusting the speed.  it still feels a slow."; "to be clear on speed.  What is 30mph now should be what 20 feels like I think"; picked "Real speed up 1.5x, numbers stay"; "i think it is a simple adjustment of the math is all for the speed."): the world plays `SPEED_SCALE` 1.25 times the wall clock (of 1.5: "that is too fast.  I think you did 1.5x from what we had?  try 1.25") (`main.js` `tick`); numbers untouched. `speedscale.test`. Then "ok, finish what you started, but if I want to tweek it further just to get the feel of the speed, could we just change the formula and try it and then once I find the right feel then you do the rest of the physics work?": `?speedscale=<n>` is saved, shown on the build line when not the default; `speed.md`. Feel pass ("I think you should take a pass.  Hikers, animails, bikers, should not be faster.  Other onewheelers would be so they pass by us.  And then the physics for everything should feel right."): hikers, bikers, animals keep the wall clock, onewheelers the world's; a board in the air and a fall keep the wall clock (`BoardSim.pace`); on the ground the world's. `speed.md` "Feel pass".
Then "Hitting the skill obstacles from the side should result in a bail.": `SIDE_CRASH`.
Then "If you go off an obstacle without pressing jump you should fall": `DROP_FALL_H`.
```

## Moved from CLAUDE.md (2026-12-12, verbatim, to make room)

```text
**Things on the tread have two halves that must agree.** Rocks, root mats: `land.js` `trailObstacles` (physics adds, `groundcover.js` draws); change shapes there.
**One world function.** Physics, meshing, placement all sample `land.js`; no mesh has its own ground. Endless: per-cell, seeded, `CellCache`.
## Moved (shorebends): the Straights entry's second line from CLAUDE.md (2026-12-12, verbatim, before the lake shores were bent)

```text
(the owner: "there are a few long stretches that are straight and kinda boring"; then "I like 1 and 2.  Add some of those humps we have here and there, a couple of rocks and roots as well.  and then bend a few") Lake shores: swells, rollers, rocks, roots; unbent. `land.js` "Straights"; `straights.test`.
## Moved (memwins): from CLAUDE.md "Rules that keep it working" (2026-12-12, verbatim, to keep it under 61,440 bytes)
## Two rules moved from CLAUDE.md (2026-12-12, verbatim, to make room for the "drawing in" quote under Pop-in)

**One world function.** Physics, meshing, placement all sample `land.js`; no mesh has its own ground. Endless: per-cell, seeded, `CellCache`.

**Things on the tread have two halves that must agree.** Rocks, root mats: `land.js` `trailObstacles` (physics adds, `groundcover.js` draws); change shapes there.

As they were before `memwins.js` joined them (CLAUDE.md now lists it in both):

**Headless-testable core** (tests and autopilot depend on it) must not import three.js or touch the DOM: `{util,controls,adapt,ambulance,health,voiceslice,fpsmeter,course,timeofday,boardstyle,styles,menuflow,menumusic,volume,riderload,padnav,rumble,segments,stoke,pileup,chatter,tutorial,sectionload,checkpoints}.js`, `rider/{physics,buddy,idle,dims,ragdoll,stepoff}.js`, `world/{land,fauna,passersby,lakeplan,paper,treemetrics,sidewinder,skillplan,brushplan,slowplan,bermjumps,burnplan,tripplan,finds,meadowcards,vistaplan,sections,sectioncheck,sidetrailplan}.js`.

```
  downloads.js adapt.js  loading; load shedding
```


## Moved (merge memwins)

Moved out of CLAUDE.md word for word (Quick facts):

- **The trail has to read at a glance**: check the phone-preset screenshot before changing ground colours. Title screen fits 292 px (`menu.md`).

## Moved (merge destinations into gamefeel 04000a7): from CLAUDE.md (2026-12-12, verbatim, to keep it under 61,440 bytes)

Three "How the owner works" lines as gamefeel had them (CLAUDE.md keeps every quote in a shorter line):

```text
  - Sticks (gamepad AND the two on-screen touch sticks, one mapping in `Input._sticks()`): left stick up/down = speed, right stick left/right = steer, and **nothing else**. Sticks moving the camera was tried and rejected ("nuts"). `input.test`. Jump is Space, gamepad A (Cross) or the right trigger R2 ("make right trigger be jump"; "R2 should be jump. R1 should be lookback. I am using a PS5 comtroller"), never RB, and an on-screen button on touch screens (right edge, a little below mid-screen: the owner asked for it there; with Look (hold), Stop, Taunt: "how do i look back, stop, taunt, etc?"). Stick steering is curved (`STEER_EXPO`) because the linear stick was "a tad too sensitive".
- The owner plays on a phone held sideways (about 844 x 390 CSS px). Default is **High** everywhere, a phone included ("default to high quality not low", 2026-11-29): `pickQuality`, key `tf-quality-v2`; `adapt.js` sheds load. Ultra Lite was removed ("ultra lite is still unplayable.  So no need for it."). The title screen must fit that height (`index.html`); for performance ask for the pause menu's FPS readout. **FPS readout** (the owner: "The fos always says 30 when i turn it on in the game.  And it is not true"): raw rAF timestamps (`fpsmeter.js`). `graphics-pass.md`.
- **Sound has to be heard on the phone's own speaker** ("I am not hearing sound"). Keep all three fixes (a tap, the silent switch, `LEVEL`: `sound.md`). The owner then said "the voices need to be louder": `VOICE_RMS` 0.11 / `VOICE_PEAK` 0.41, and the riding bed ducks to `DUCK` 0.4 under a spoken line. Later: "sound is not working from the start, i have to go in and adjust the sound to get it to work" (`sound.start()` on the first tap). Then "the sound is gone until i touch the screen again": pause only mutes. No sound on / off or mute toggle (removed 2026-11-29); "Need a volume slider in settings.": a master volume slider in Settings (`volume.js`). The wind is muted ("lets try muting the background \"Wind\" sound": `WIND_LEVEL` 0, `sound.md`).
```

The Side trails entry's words, before two were cut:

```text
Narrow lines off the main trail; the test: z 872 to 1024 (the pause screen's `z`).
): five: pond, kids camp, stone circle, Bigfoot's cave, bear; a find each, +200. `destplan.js`, `destinations.js`; `destinations.test`.
```

## Moved (spreadmore)

Moved out of CLAUDE.md word for word (Places):

- Shape wide things on `offTrail`, never `nearestTrail`; water sits in a basin and crosses on a bridge.
- **The riding surface must never step along the trail** (`_advance` treats a real step as a wall over `STEP_MAX`). No downloads.
The Pop-in rule line before `fademeter.cjs` was added to it:

**Pop-in: never hard-cut what shows** (`pop-in.md`; `tools/popmeter.cjs`).


## Moved (merge popfar)

Riding switch rule, tail of the CLAUDE.md line, word for word:

`BoardSim.step` mirrors its speed laws by `sw = travelSign`: same pushback, buzz and nosedive either way (`physics.test`).

## Moved (side-trail starts)

Start at entry in CLAUDE.md, word for word:

Settings step: Start, or ‹ kind › and Next; `?start=ruts:2`, `?z=`.
## Moved (docpass): from CLAUDE.md's Layout tree (2026-12-12, verbatim, to make room for the `docs/conventions.md` link)

```text
    blank.jpg  ez-tree photo stand-in
```

(`src/world/blank.jpg` is still there: a stand-in for the ez-tree photos a style does not use.)

The read-first line as CLAUDE.md had it before the conventions link (verbatim):

**Open to-do from the owner: `docs/next.md`**. Also `docs/`: `rules.md`, `gotchas.md`, `measurements.md`, `threejs.md`, `lessons.md`.

## Moved (slow turning: Layout tool lines)

Layout tree lines of tools/, word for word (these tools are listed in README.md's script table):



## Moved (test levels): from CLAUDE.md (2026-12-23, verbatim, to make room for the three test levels)

The intro line, the "Loaded whole" line, Quick facts and Commands as they were:

`README.md` has the player-facing overview; this file is for whoever changes the code.

**Loaded whole into every session: keep it short** (the test fails over 60 KB). A new feature: `docs/features/<name>.md`, a 3 to 6 line Features entry, a table row, Layout lines, a README line. Owner decisions and quotes stay here word for word; other text moves out verbatim (`node tools/docs_diff.mjs origin/main`).

- Run: `npm run dev` (:5173; `tools/wt-setup.sh` in a worktree) · ship: `publish` skill.

`node tools/testsum.mjs [pattern]`: failing tests, first errors (log saved); never raw `npm test` (about 5 minutes). Tools: `docs/measurements.md`.

(Since then: three levels of tests, `docs/measurements.md` "Which tests to run"; everything is about 16 minutes.)

## Moved from CLAUDE.md (2026-12-23, verbatim)

The two lines as they stood; the second sentence of each was cut from CLAUDE.md to make room.

From "Read first":

**Open to-do from the owner: `docs/next.md`**. Also `docs/`: `conventions.md` (how we work), `rules.md`, `gotchas.md`, `measurements.md`, `threejs.md`, `lessons.md`.

From "Clear Light":

Details, what must not break: `clear-light.md`. Water (`?look=0`: before; `watermirror.test`): `water.md`.

## Moved (ringworld-test): from CLAUDE.md (2026-12-25, verbatim, to make room for the ring world)

Lines of the Layout tree, a gotcha and a "Read first" row as they stood (the gpu/ lines' "to port" was out of date: all of it is ported,
`webgpu-port.md`):

```text
    kit.js index.js  WebGPU port: switch; renderer
    atmosphere.js lights.js foliage.js  shared TSL
    sky.js terrain.js trees.js cover.js  ported
    standin.js impostors.js water.js trip.js herds.js landmarks.js particles.js rider.js post.js  to port
  camera.js  chase camera, four views
  hud.js  the HUD
  audio.js voiceslice.js  all sound
  fpsmeter.js  FPS readout numbers
  post.js speedblur.js  post chain; edge blur
  chatter.js  who says what
  input.js  keys, touch, gamepad: one stick mapping
  controls.js  control modes
  padnav.js padui.js rumble.js  controller
  stoke.js  points, odometer
  tutorial.js  Learn to ride
  riderload.js  rider switching
    ruts.js signs.js landmarks.js  ruts; trail signs; landmarks
    slowplan.js  boulder gardens, splits, fords
    skillplan.js skills.js  skills features
    fauna.js critters.js wildlife.js  wildlife
    passersby.js folk.js traffic.js rescue.js  traffic; ambulance
    rider.js idle.js skin.js  pose; straight motion; rig
    stepoff.js  step off, quick stop
    ragdoll.js merge.js dust.js  ragdoll; merge; dust
- **The service worker keeps files on the phone** (`?nosw`: off). **A publish always sends `sw-manifest.json`** (and a changed `sw.js`). `docs/gotchas.md`.
| water / burnt forest / meadow cards / vistas, long views / boulders, splits, fords (`slowplan.js`) | `water.md` / `burnt-forest.md` / `valley-cards.md` / `vista.md` / `slowareas.md` |
  timeofday.js  day or sunset: light presets
  boardstyle.js workshop.js  Workshop
```
