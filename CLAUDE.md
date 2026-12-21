# Trail Float

A third-person onewheel ride on endless singletrack through a procedurally grown forest.
three.js r188 + Vite, plain ES modules, no game engine and no physics library.
`README.md` has the player-facing overview; this file is for whoever changes the code.

**Keep this file and `README.md` current**: a change that adds a module, tool, control or gotcha updates both; a new module, test or tool goes in the Layout tree (`tests/docs.test.mjs`).

**Loaded whole into every session and helper: keep it short** (the test fails over 32 KB). A new feature: `docs/features/<name>.md` (the owner's request word for word, modules, test, rules), a "Read first" row, Layout lines, a README line; nothing under Features. An owner decision that binds the whole game goes here word for word; one about a single feature goes in its doc. Text leaves this file only by moving, verbatim (`node tools/docs_diff.mjs origin/main`).

## Read first: which doc for which job

Read this file, then ONLY the job's docs (`docs/features/`):

| Working on | Read |
| --- | --- |
| mountains / Sidewinder, `course.js` / great lakes, straights / landmarks / signs | `mountains.md` / `sidewinder.md` / `great-lakes.md`, `straights.md` / `landmarks.md` / `signs.md` |
| berms, bank, pump tracks / flow sections / steep drops / long steeps / grand hills / berm jumps | `berms-pump-tracks.md` / `flow-section.md` / `steep-drops.md` / `long-steeps.md` / `grand-hills.md` / `berm-jumps.md` |
| skills / traffic / wildlife, Bigfoot / brush runs / long bridges | `skills.md` / `traffic.md` / `wildlife.md` / `brush.md` / `long-bridges.md` |
| burnt forest / meadow cards / vistas, long views / boulders, splits, fords (`slowplan.js`) | `burnt-forest.md` / `valley-cards.md` / `vista.md` / `slowareas.md` |
| mushroom trip | `mushroom-trip.md` |
| friends (`buddy.js`) / taunt / pile-ups, riders collide / voices, chatter | `friends.md` / `taunt.md` / `pileups.md` / `voices.md` (then `docs/voices.md`, `voices` skill) |
| day, sunset / Workshop, board colours / headlight | `time-of-day.md` / `workshop.md` / `headlight.md` |
| the Cartoon / Pixar / Low-poly art style | `style-cartoon.md` / `style-pixar.md` / `style-lowpoly.md` (then `art-styles-plan.md`) |
| memory / speed feel / board model / editor plan | `memory-budget.md` / `speed-feel.md` / `board-model.md` / `editor-plan.md` |
| title steps (`menuflow.js`) / rider switching / Start at (`checkpoints.js`) / segments, Times / menu music | `menu.md` / `rider-loading.md` / `checkpoints.md` / `segments.md` / `menu-music.md` |
| HUD size on a TV (`--hud-scale`) | `hud-scale.md` |
| tail drag / body varial, switch stance / body against solids | `tail-drag.md` / `body-varial.md` / `body-collision.md` |
| speed, pushback, TOP / BEST / sound / controls, camera views / camera lag / goofy / step off, quick stop / ambulance / health | `speed.md` / `sound.md` / `controls.md` / `camera-lag.md` / `goofy.md` / `step-off.md` / `ambulance.md` / `health.md` |
| characters / motion on a straight / controller, rumble / GPU cost, thinning | `characters.md` / `rider-motion.md` / `controller.md` / `graphics-pass.md` |
| the trail editor, `?section=` / Learn to ride (`tutorial.js`) | `editor.md`, `docs/handoff/editor-section-contract.md` / `tutorial.md` |
| side trails / Stoke: points, odometer, finds / decisions | `side-trails.md` / `stoke.md` / `decisions.md` |
| pop-in, fades, draw distance / low frame rate warning / Clear Light (`CLEAR_LIGHT`) / the owner's hill (z 1780 to 1840) / Rootbeer's look | `pop-in.md` / `lowfps.md` / `clear-light.md` / `owner-hill.md` / `rootbeer.md` |

**Open to-do from the owner: `docs/next.md`**. Also `docs/`: `conventions.md` (how we work), `rules.md`, `gotchas.md`, `measurements.md`, `threejs.md`, `lessons.md`.

## Quick facts

- Run: `npm run dev` (:5173; `tools/wt-setup.sh` in a worktree) · ship: `publish` skill.

## Working with subagents

The owner's rule for every session and repo: "Use sub agents as much as possible and have the orchestrator pick the appropriate model for the job. Architecture and creative tasks use fable, but simple adjustments to existing logic use sonnet and different levels in between." Run independent jobs in parallel; pick each one's `model`: `fable` architecture, design, creative work; `opus` implementation, refactors, careful review, hard debugging, judgment reviews (`fable` when `opus` did not settle it); `sonnet` fixes, tuning, tests, docs, publishing; `haiku` lookups, running a command and reporting its output. Brief each fully; decisions and the final report stay here.

A helper starts from nothing: it loads this file and the docs again, and you read its report. So do a job of a few reads or one small edit here, and give one job to one helper, not several.

## Commands

`node tools/testsum.mjs [pattern]`: failing tests, first errors (log saved); never raw `npm test` (about 5 minutes). Tools: `docs/measurements.md`.

## How the owner works

- **Give a try-it link after every user-visible change** with a short list of what changed (`publish` skill); don't batch.
- **Push every change to `main` as well as the working branch**, so Pages matches the artifact; fast-forward only.
- The owner plays the build and reports by feel ("controls are opposite", "the fall is lame"): reproduce a bug report with a test or screenshot, then fix.
- Decisions already made, don't revisit without being asked:
  - Camera is third person only. **Four views** ("...but it makes me want a button where I can change camera perspectives now!"; "for the camera on the dpad, it is fine to have a few presets.  The closest, the farthest and 2 in between."; "Want it to just be a 4 step change when you pressed up and down on the dpad"): `CAM_VIEWS`; C, D-pad ← → or the Cam button (top right, by Pause) the next, D-pad ↑ ↓ one step; `camview.test`, `controls.md`.
  - Board is tuned to a Onewheel **GT-S**, with the owner's own speed numbers (2026-11-29: "Pushback beep at 22, haptic starts at 25, nosedive at 30, unless going down hill where it could get to 32. Uphill maybe 28"): `physics.js`. **Speed scale** ("lets try adjusting the speed.  it still feels a slow."; "to be clear on speed.  What is 30mph now should be what 20 feels like I think"; picked "Real speed up 1.5x, numbers stay"; "i think it is a simple adjustment of the math is all for the speed."): `SPEED_SCALE` 1.25 (of 1.5: "that is too fast.  I think you did 1.5x from what we had?  try 1.25"); numbers untouched. Then "ok, finish what you started, but if I want to tweek it further just to get the feel of the speed, could we just change the formula and try it and then once I find the right feel then you do the rest of the physics work?": `?speedscale=<n>`, saved. Feel pass ("I think you should take a pass.  Hikers, animails, bikers, should not be faster.  Other onewheelers would be so they pass by us.  And then the physics for everything should feel right."): only onewheelers take it; `speed.md` "Feel pass". Full: `docs/rules.md`.
  - Default rider is **Rootbeer**, HowLau second ("Make rootbeer the first and default character.  Make howlau the second"; `DEFAULT_RIDER`). Shoe soles on the mannequin are dark, not white.
  - The rider **Rootbeer** is the owner (it was first labelled "You"), dressed from their photo ("Use this photo as reference and try the new technique", "Replace the old Rootbeer with this look"): `rootbeer.md`. Change the look in `tools/rider_rootbeer.mjs`, not in the `.glb`. Race plate "51", left thigh.
  - **Bolt, Ranger and Pixie** ("Add three more characters", 2026-11-29) each by its own `tools/rider_<name>.mjs`. Pixie has her own hair ("Pixie is just a clone of Michelle. She needs a different hair style": a spiky violet pixie cut). A character with no `voices.json` entry is silent. `characters.md`.
  - **HowLau** (display name exactly "HowLau"; id and file `howlau`) is a friend of the owner's, from a photo ("Make a character called HowLau for him") (`tools/rider_howlau.mjs`; plate "59", left thigh).  `characters.md`.
  - **Redwood is one stick** ("Lets try redwood being controlled all by the left stick.  Turning and speed.  Did we have it that way before?"): `Input.oneStick` (`?twostick=1` off); Skyline splits as below. Older quote: `decisions.md`.
  - Skyline sticks (gamepad and the touch sticks, one mapping, `Input._sticks()`): left up/down = speed, right left/right = steer, **nothing else** (the camera: "nuts"). `input.test`. Jump: Space, A (Cross), R2 ("make right trigger be jump"; "R2 should be jump. R1 should be lookback. I am using a PS5 comtroller"), never RB; on touch a button (right edge; with Look, Stop, Taunt: "how do i look back, stop, taunt, etc?"). Curved steering (`STEER_EXPO`): "a tad too sensitive". Full: `docs/rules.md`.
  - **No onewheel has a fender** (the owner: "Get rid of the fender on the onewheel. Real riders don't use those"): `folk.js`.
  - **Rail guards are coloured per character** ("have the different riders have different coloured rail guards"): `GUARD_COLORS` (`boardstyle.js`).
  - **The Workshop** ("Add a workshop from main menu where you can customize your board by picking the color of your railguards and bumpers for now. It should be it's own screen with the board up on a workbench in the resting position"): `workshop.md`.
  - Wipe-outs use the full-body ragdoll, never a canned animation.
  - **Other people on the trail** ("Trail traffic": sparse, random, never solid, never in the way; lines are one table, `SHOUTS` in `passersby.js`). Onewheelers hold 32 mph ("The NPCs that pass by on the onewheel need to maintain like 32mph even around corners so they take off. I was able to keep up and even get ahead of him and since he looks bad, it is not great.": `ONEWHEEL_SPEED`).
  - **The camera stays calm in a wipe-out** ("when I fall the camera does a lot of jiggling. It should not"): `FALL_FOLLOW` in `camera.js`.
  - **Speed is top centre; the timer, battery, distance, health and `#top` top left** ("The speed should be in the top center of the screen.  And then move the timer to where the speed is now"). `#top` "TOP 26.0 mph · BEST 27.4" ("we should record your top speed in the upper left"; `tf-top-speed`); a best toasts "New top speed 26.0 mph". `speed.md`.
  - **Friends, not a race.** Any of the other riders can come along (`MAX_FRIENDS` 8) ("we are friends on an adventure ride together"): they let you pass ("if I send it and get in front for a bit that is fine"), catch up and take the front again ("the closest to a race we get"). No timer, positions or score; the taunt is opt-in ("Taunt"). Picked on the Friends step (Solo = none); "friends should default to Howlau and Gent". `friends.md`.
- **How steep is "steep"**: +18 m over 30 m (about 107% grade), climbed with side-to-side turns ("When I had said STEEP, I meant this!"); no mountain-grade defaults. `editor.md`.
- The owner plays on a phone held sideways (about 844 x 390 CSS px). Default **High** everywhere ("default to high quality not low", 2026-11-29): `pickQuality`, `tf-quality-v2`; `adapt.js` sheds load. Ultra Lite removed ("ultra lite is still unplayable.  So no need for it."). The title fits that height; for performance ask for the FPS readout (the owner: "The fos always says 30 when i turn it on in the game.  And it is not true": `fpsmeter.js`). Full: `docs/rules.md`.
- **The HUD scales on big screens** (the owner: "The text in the top left does not scale with screen size.  I am testing on my tv and that text is tiny."): `--hud-scale` (`index.html`); launch page, menus `--ui-scale` (`menu.md`). `hud-scale.md`.
- **Sound has to be heard on the phone's own speaker** ("I am not hearing sound"): keep all three fixes (`sound.md`). "the voices need to be louder": `VOICE_RMS` / `VOICE_PEAK`, `DUCK`. "sound is not working from the start, i have to go in and adjust the sound to get it to work": `sound.start()` on the first tap. "the sound is gone until i touch the screen again": pause only mutes. No on / off toggle; "Need a volume slider in settings.": `volume.js`. Wind muted ("lets try muting the background \"Wind\" sound": `WIND_LEVEL` 0). Full: `docs/rules.md`.
- **The tyre on dirt is the sound the owner cares about** ("the sound of the tire going over dirt when you are on a trail that is VERY ASMR"): `gritBuffer` in `audio.js`, separate grains. Made sandier: "less gravel and more sandy"; the gravel was "annoying, not ASMR" (10 dB down), "a smidge lower" (2 dB); then "still hard on the ears": `GRIT_LEVEL` 0.12. `sound.md`.
- **Bridge planks** ("a sound effect for going over bridges that sounds like going over wood planks. Thump Thump Thump Thump Thump real fast"): `Sound._planks()`; `sound.md`.
- **Pushback beep and haptic buzz** ("When I hit pushback there should be a slight beep, then haptic feedback as it approaches nosedive territory. That is what the real onewheel does"). `sim.beep`, `sim.haptic`; `Sound._warn()` ("just one beep", twice "a bit quieter"), `rumble.js`; HUD "Ease off — nosedive risk". `physics.test`; `sound.md`. Then "Also there is no haptic feedback in the controller when I hit pushback": firmer. "remove the first pushback beep": no 22 mph sound. "lower the volume of the pushback "haptics"": the buzz sound is half (`Sound._warn`). Then "change the haptic buzz pushback sound to start at 28mph.  and lower the volume of it a bit.": `V_BUZZ` 28 mph (sound and rumble). Then "also lower the volume down some more for the pushback warning.  for me, it is always on.  I think in workshop we could have some board tuning settings and turning off pushback warning could be one of them." and "The pushback sound was faster.  Was that because it is starting later so it is already at the max warning?" (yes): the buzz rises over `BUZZ_RAMP` 3 mph; Workshop "Board tuning" switch (`tf-board-tune`); `sound.md`, `workshop.md`.
- **Voices** ("dialog voices for things like when people fall to make comments and such, or fun noises when people bonk etc. Use all the onewheel lingo"): `voices.md`, "Voices".
- **Control modes** ("add a simple control mode. You just go 13 mph and all you do is turn and jump. It is called Redwood (Easy) Mode. Current controls are Skyline (Advanced) mode"); kept in `tf-controls`; a new game defaults to Redwood ("Default a new game to Redwood controls"), a saved pick wins. The **speed picker** ("For redwood mode have a speed selection on the left. 10.15.20 mph speeds to select"; "10 mph in bottom and 20 on top and stop button at bottom") is superseded: "Let's change redwood mode to not have the speed selections on the left.  It controls the same as Skyline, except the max speed is 25 so there is no worry of nosedive." Redwood: `REDWOOD_MAX` 25 mph (`vCap`). Gentler steering ("Also maybe redwood should not only top out the speed but also make the turning less sensative so people don't go flying into the first tree."): reverted ("That steering change to redwood makes it to hard to turn.  Revert it"): `REDWOOD_STEER` 1. Slow turns ("When under 10mph it turns way to sharply"): `lowTurn`, player only, `physics.js`. Rocks never wobble a Redwood ride ("No rock wobble on redwood.": `wobbleFalls` off); roots are the logs, no more. `redwood.test`; `controls.md`.
- **Pause / back to the menu** ("how can I get back to home screen/settings?"). P, Esc, gamepad Start, `#pauseBtn`.
- **Goofy riders** ("have Trooper and Ranger ride goofy"): right foot forward. `GOOFY` in `rider/rider.js`; `goofy.md`.
- "Much better graphics" is a standing goal. Scanned assets beat procedural ones (`add-scanned-asset`). Characters first: "If there is one thing to up the budget on slightly i would say it is the character models if need be".

## Verifying changes

Use the `playtest` skill before claiming something works. No GPU here: frame rate, sound, touch and gamepad cannot be checked, so say so.

## Layout

```
src/
  main.js  boot, game state, tick() / present()
  offline.js quality.js  service worker; detail presets
  input.js  keys, touch, gamepad: one stick mapping
  controls.js  control modes
  padnav.js padui.js rumble.js  controller
  ambulance.js rideover.js  ambulance; Ride over
  pileup.js health.js  pile-ups; health
  menuflow.js checkpoints.js  title screen steps; Start at
  menumusic.js volume.js  music; volume
  segments.js times.js  segment timing; Times
  stoke.js  points, odometer
  tutorial.js  Learn to ride
  riderload.js  rider switching
  camera.js  chase camera, four views
  hud.js  the HUD
  audio.js voiceslice.js  all sound
  fpsmeter.js  FPS readout numbers
  post.js speedblur.js  post chain; edge blur
  chatter.js  who says what
  course.js sectionload.js  the ride; ?section=
  timeofday.js  day or sunset: light presets
  boardstyle.js workshop.js  Workshop
  styles.js  art styles registry
  toon/
    kit.js trees.js props.js character.js  Cartoon, Pixar
  downloads.js adapt.js memwins.js  loading; load shedding; memory wins
  util.js  math, noise, CellCache
  world/
    land.js  THE world (pure)
    sidewinder.js  Sidewinder profile
    sections.js sectioncheck.js  editor sections
    env.js  sun, sky, fog, shadows, GLSL
    terrain.js  quadtree ground tiles
    trees.js forest.js  trees
    groundcover.js meadowcards.js  props, grass, flowers
    mushrooms.js  mushroom trip, drawn
    water.js structures.js  water; structures
    lakeplan.js greatlake.js  great lakes
    paper.js treemetrics.js lowpoly.js  Low-poly
    ruts.js signs.js landmarks.js  ruts; trail signs; landmarks
    brushplan.js bermjumps.js burnplan.js vistaplan.js tripplan.js sidetrailplan.js  where
    destplan.js destinations.js  destinations
    slowplan.js  boulder gardens, splits, fords
    skillplan.js skills.js  skills features
    finds.js findmeshes.js  finds: where; drawn
    fauna.js critters.js wildlife.js  wildlife
    passersby.js folk.js traffic.js rescue.js  traffic; ambulance
  rider/
    physics.js  BoardSim
    buddy.js friends.js  friends
    dims.js board.js  board dims; model
    rider.js idle.js skin.js  pose; straight motion; rig
    stepoff.js  step off, quick stop
    ragdoll.js merge.js dust.js  ragdoll; merge; dust
```

## Rules that keep it working

**Headless-testable core** (no three.js, no DOM): `docs/rules.md` "Moved (decisions)".

**One world function**: `docs/rules.md`.

**Places** (`placeAt`, `PLACE_ORDER`) every 520 m: numbers everything reads (past `WADE_DEPTH`: a wipe-out, `water`). Rules (`docs/rules.md` "Moved (spreadmore)").

**Riding switch is just riding** (the owner: "you should be able to go just as fast backwards. That is just riding switch"). `physics.js` `travelSign`; `physics.test`.

**Jumping**: `physics.js`'s header, `jump.test`. The owner: "When i bonk, it should be, hold down jump to preload (the rider goes lower and lower) and then
release jump right as i hit the rock for maximum bonk. If i also push the stick forward right at that
moment I get an extra bonk boost." The RELEASE is the jump (`sim.preload`); a release from 0.14 s before
to 0.1 s after the wheel meets a rock or root is a bonk (held through: a knock, a speed wobble over 20 mph (saved by easing off or holding jump): "Spots like this over 18mph and not actually bonking these things should cause me to lose control.  Maybe not fall, but get squirrelly for sure."; "don't have me wobbling when on the trail at speed.  it is annoying.  It should only happen when I am off trail or running over rocks and logs and such"; "the wobble is to fast back and forth.  It is like a spaz" (`SW_HZ` 2.2); before it "I am also not having any issues with hitting rocks or logs when going over 20mph like we talked about"; then "and still, when I am going over 20mph and run over logs and rocks in the trail, I should loose balance and bail if I do not slow down or press jump to lower myself"; "And do roots cause wobble?  They should"); at a lip it adds the hop.  Landing crooked bails ("When i land at an angle i should bail. The faster i am going the less the angle needs to be"). A bonk's kick fades over 16 mph ("getting a bit to much air bonking at high speed.  Want it more than real life but it is a bit much": `bonkFade`; `bonkfade.test`). Details: `controls.md`.

**Sign conventions**: `physics.js`'s header; change one only with `physics.test`.

**Shaders, LOD, foliage; game vs wall time** (`simDt`, `tick()` / `present()`): `docs/rules.md`.

**Pop-in: never hard-cut what shows** (`pop-in.md`).

**Stream, use, drop** (the owner, 2026-12-03: "Anything that can be loaded while we ride and then used when ready and then discarded from memory should always be a rule right?"): fetch during the ride, prepare just before use, drop after; preparing never blocks a frame. `memory-budget.md`, `docs/rules.md`.

## Features

What each feature is, the owner's words for it, its modules, tests and rules are in its doc (the table above). Read that doc before touching the feature: the owner's quotes there bind as much as the ones here.

Decisions that reach past one feature:

- **All audio is ElevenLabs only** ("Forget we ever used suno.  Eleven labs is all we should be using from now on"): speech, sound effects, music.
- **Only the Original art style matters for now** ("just to be clear, we only need to worry about the default art style for any changes right now. I am still undecided what to do with the other art styles right now so no need to be testing for those."); the others are locked (`styles.js`) and their existing tests keep passing.
- **One ride, the endless trail** ("Remove the option for endless ride and sidewinder.  It is always endless trail").
- **A hard section never caps the speed; what is in it makes you fall** ("again, i can go as fast as I can control, don't force me to go slow through those.").
- **What looks solid is solid, for the rider's body too** ("All objects like these should be collisions"): a new object by the trail needs a collider.
- **Rootbeer and HowLau are real people**: invent nothing about them (`voices.md`).

## Gotchas learned the hard way

- **Stale builds.** Commit before building; quote the title's `build <commit>` with each link (`docs/gotchas.md`).
- **Load order is a feature.** Tree photos, ground textures and **the characters** block the title screen (the owner: "the characters need to all
  be loaded before it starts. It is weird without them"); a switch shows a stand-in at once (the owner: "The characters take to long to load when
  switching. Need to have a placeholder that goes there or something else"). `rider-loading.md`, `docs/gotchas.md`.
- **Memory wins** (the owner: "Let's wait to do the memory wins as a seperate build so we can test it and know if it is causing issues. But I do want to do them eventually."): CPU copies freed after upload, a lost WebGL context refilled. `memory-budget.md`.
- **The service worker keeps files on the phone** (`?nosw`: off). **A publish always sends `sw-manifest.json`** (and a changed `sw.js`). `docs/gotchas.md`.
