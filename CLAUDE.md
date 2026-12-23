# Trail Float

A third-person onewheel ride on endless singletrack through a procedurally grown forest.
three.js r188 + Vite, plain ES modules, no game engine and no physics library.
`README.md` has the player-facing overview; this file is for whoever changes the code.

**Keep this file and `README.md` current**: a change that adds a module, tool, control or gotcha updates both; a new module, test or tool goes in the Layout tree (`tests/docs.test.mjs`).

**Loaded whole into every session: keep it short** (the test fails over 60 KB). A new feature: `docs/features/<name>.md`, a 3 to 6 line Features entry, a table row, Layout lines, a README line. Owner decisions and quotes stay here word for word; other text moves out verbatim (`node tools/docs_diff.mjs origin/main`).

## Read first: which doc for which job

Read this file, then ONLY the job's docs (`docs/features/`):

| Working on | Read |
| --- | --- |
| mountains / Sidewinder, `course.js` / great lakes, straights / landmarks / signs | `mountains.md` / `sidewinder.md` / `great-lakes.md`, `straights.md` / `landmarks.md` / `signs.md` |
| berms, bank, pump tracks / flow sections / steep drops / long steeps / grand hills / berm jumps | `berms-pump-tracks.md` / `flow-section.md` / `steep-drops.md` / `long-steeps.md` / `grand-hills.md` / `berm-jumps.md` |
| skills / traffic / wildlife, Bigfoot / brush runs / long bridges | `skills.md` / `traffic.md` / `wildlife.md` / `brush.md` / `long-bridges.md` |
| water / burnt forest / meadow cards / vistas, long views / boulders, splits, fords (`slowplan.js`) | `water.md` / `burnt-forest.md` / `valley-cards.md` / `vista.md` / `slowareas.md` |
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
| the WebGPU port (`src/gpu/`, `?backend=`) | `webgpu-port.md` |
| side trails / Stoke: points, odometer, finds / decisions | `side-trails.md` / `stoke.md` / `decisions.md` |

**Open to-do from the owner: `docs/next.md`**. Also `docs/`: `conventions.md` (how we work), `rules.md`, `gotchas.md`, `measurements.md`, `threejs.md`, `lessons.md`.

## Quick facts

- Run: `npm run dev` (:5173; `tools/wt-setup.sh` in a worktree) · ship: `publish` skill.

## Working with subagents

The owner's rule for every session and repo: give independent or substantial work to subagents (a few reads or one small edit: do it directly), in parallel where possible; pick each `model`: `fable` design; `opus` (`effort: high`) implementation, refactors, review, hard debugging (`fable` if unsettled); `sonnet` fixes, tuning, tests, docs, publishing; `haiku` lookups. Brief each fully; decisions and the final report stay here.

## Commands

`node tools/testsum.mjs [pattern]`: failing tests, first errors (log saved); never raw `npm test` (about 5 minutes). Tools: `docs/measurements.md`.

## How the owner works

- **Quality bar, every game**: `docs/conventions.md`.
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
  - Sticks (gamepad and the touch sticks, one mapping, `Input._sticks()`): left up/down = speed, right left/right = steer, **nothing else** (the camera: "nuts"). `input.test`. Jump: Space, A (Cross), R2 ("make right trigger be jump"; "R2 should be jump. R1 should be lookback. I am using a PS5 comtroller"), never RB; on touch a button (right edge; with Look, Stop, Taunt: "how do i look back, stop, taunt, etc?"). Curved steering (`STEER_EXPO`): "a tad too sensitive". Full: `docs/rules.md`.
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
- **Voices** ("dialog voices for things like when people fall to make comments and such, or fun noises when people bonk etc. Use all the onewheel lingo"): Features, "Voices".
- **Control modes** ("add a simple control mode. You just go 13 mph and all you do is turn and jump. It is called Redwood (Easy) Mode. Current controls are Skyline (Advanced) mode"); kept in `tf-controls`; a new game defaults to Redwood ("Default a new game to Redwood controls"), a saved pick wins. The **speed picker** ("For redwood mode have a speed selection on the left. 10.15.20 mph speeds to select"; "10 mph in bottom and 20 on top and stop button at bottom") is superseded: "Let's change redwood mode to not have the speed selections on the left.  It controls the same as Skyline, except the max speed is 25 so there is no worry of nosedive." Redwood: `REDWOOD_MAX` 25 mph (`vCap`). Gentler steering ("Also maybe redwood should not only top out the speed but also make the turning less sensative so people don't go flying into the first tree."): reverted ("That steering change to redwood makes it to hard to turn.  Revert it"): `REDWOOD_STEER` 1. Slow turns ("When under 10mph it turns way to sharply"): `lowTurn`, player only, `physics.js`. Rocks never wobble a Redwood ride ("No rock wobble on redwood.": `wobbleFalls` off); roots are the logs, no more. `redwood.test`; `controls.md`.
- **Pause / back to the menu** ("how can I get back to home screen/settings?"). P, Esc, gamepad Start, `#pauseBtn`.
- **Goofy riders** ("have Trooper and Ranger ride goofy"): right foot forward. `GOOFY` in `rider/rider.js`; `goofy.md`.
- "Much better graphics" is a standing goal. Scanned assets beat procedural ones (`add-scanned-asset`). Characters first: "If there is one thing to up the budget on slightly i would say it is the character models if need be".

## Verifying changes

Read `docs/rules.md` ("Verifying changes") before claiming something works (`playtest` skill).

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
  gpu/
    kit.js index.js  WebGPU port: switch; renderer
    atmosphere.js lights.js foliage.js  shared TSL
    sky.js terrain.js trees.js cover.js  ported
    standin.js impostors.js water.js trip.js herds.js landmarks.js particles.js rider.js post.js  to port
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
    water.js watermirror.js structures.js  water, its mirror; structures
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
    dims.js board.js drawview.js  board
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

### Mountains
(the owner: "How about adding in going up a mountain, a spot to enjoy the view and then coming back down. Maybe a switchback or two along the way?"; of its legs: "one of those long boring sections is the ones around 1170M mark.  Those long straights down the hill.") `land.js` `mountain(k)`, "Mountain legs" (`straights.mjs --legs`), `structures.js` `buildLookout`; `mountain.test`, `mountainlegs.test`.
Details: `mountains.md`.

### Sidewinder
The Sierra Sidewinder downhill (the owner: recreate "the best onewheel trail" from its GPX; then "Build it as a separate ride from the menu as well as a spot you come to?"). `world/sidewinder.js`, `land.js`, `course.js`; `sidewinder.test`, `sidewinder-course.test`.
No menu pick now ("Remove the option for endless ride and sidewinder.  It is always endless trail"): `?course=sidewinder` is dev only.
Details: `sidewinder.md`.

### Great lakes
(the owner, of the small lake: "I didn't feel like it was a lake. I thought it was just a river for a short stretch. Leave that as it is and add a new large lake to go around with the items".) `land.js` `greatLake(k)`, `world/lakeplan.js`, `world/greatlake.js`; `greatlake.test`.
Details: `great-lakes.md`.

### Straights
(the owner: "there are a few long stretches that are straight and kinda boring"; then "I like 1 and 2.  Add some of those humps we have here and there, a couple of rocks and roots as well.  and then bend a few") Lake shores: swells, rollers, rocks, roots, bends. `land.js` "Straights", "Shore bends"; `straights.test`.
Details: `straights.md` (rules there).

### Warning signs and tutorial signs
("when there is a sharp corner add a trail sign so I know to slow down"; tutorial: "add signs at the start of the trail like that to intro the controls and then one by a rock to show how to bonk", "have the signs be much further apart", then "spread out some more"; look: "make the trail signs look like hiking trail signs. Brown and white"; then "And if the rider hits a sign and not just the sign post they should go down.") `land.js` `trailSigns`, `world/signs.js`; `signs.test`, `signpanel.test`.
Details: `signs.md`.

### Landmarks
(the owner: "Some more things like a tv tower, etc as well".) `land.js` `trailLandmarks`, `world/landmarks.js`; `landmarks.test`.
Details: `landmarks.md`.

### Berms, pump tracks and circuits
(the owner: "Add a pump track section and some berms to ride up on corners", then a closed circuit to lap; berms raised at "a little higher"; then "The berms still need to be a bit taller and they do not go through the curve far enough. You need to be able to ride the berm through and out of the corners"; then, with a section made in the editor, "so if I give you this, can you make the pump tracks this big?": `CIRC_*`.) `land.js` `trailBerms` / `trailPumps`, `physics.js` `PUMP`; `berms.test`.
Details: `berms-pump-tracks.md`.

### Berm jumps
(the owner: "There should be some spots where there is a boulder at the end of a berm that you can ride off of and get air"; then "you can make some work in the reverse.  I assume at some point i will turn around and run it in reverse.") `world/bermjumps.js`, `land.js`, `groundcover.js`; `bermjump.test`.
Details: `berm-jumps.md`.

### Flow sections
(the owner: "Another good couple of features would be for a section to have like 8-10 high berms alternating on either side of the trail so you can ride up one, turn, ride down and back up the other side.  It is very flowy."; then "Those 8 berms that we did need to be spaces closer. Want to be able to go right down one and up the other. So they need to overlap a bit.") `land.js` "Flow sections" (`FLOW_LIST`); `flow.test`.
Details: `flow-section.md`.

### Steep drops
(the owner: "there should be some spots where the other riders come to a stop at and contemplate going forward because the drop is so steep. Always a fun time.") `land.js` `trailSteepDrops`, `buddy.js` `_ponder`; `steepdrop.test`.
Then "Just have that be a random thing riders do so they don't always stop." and "All the riders stopped at the first drop.  We wanted it to be a random thing for each rider to stop or just send it": `P_SKIP`.
Details: `steep-drops.md`.

### Long steeps and rut sections
(the owner: "The steeps you have are ok, but i was thinking of much longer steeps. Like 25 meter long steeps with ruts. Leave the ones you have though. That first one is a good intro one."; then "The long steep is not steep at all. It needs to be really steep and long. The ruts were nice. I would actually add those in some more places and we need to slow through them and they can rock your board sideways if you don't pick the right lines."; then "The rutty section looks good, but that is where if I go into the rut that should cause me to fall.") `land.js`, `physics.js` "Ruts", `world/ruts.js`; `longsteep.test`, `ruts.test`.
Details: `long-steeps.md`.

### Tail drag
(the owner: "Now there is a down side of these hills and that is going down them. The tail drags and make a scraping sound and you loose control. The rider must commit and lean forward or go down hard! It is one of the hardest and most fun things to do, so we will spend some time to get it right."; then "So when heading down hill and pressing forward, the board should tilt down slightly so it is not scraping. That is why you need to commit and go! The riders should be saying something about that as well on these steeps. Most of my falls are going down these and also the most satisfying moments of riding one out.") `physics.js` "Tail drag", `audio.js` `_scrape`; `tailscrape.test`.
Then (2026-12-10) "when your tail is dragging you should not be able to turn.  if you try a little it just won't turn and if you try a little harder then you will bail": `TAIL_TURN_*`.
Then (2026-12-12) "For the gran hill now I am tail dragging and then just falling.  Need to loosen up how long you can tail drag before falling a bit and check to make sure if i am pressing forward I am lifting the tail.  It could also just be a bit to steep, but want to check the first two things first": `TAIL_TURN_*`.
Details: `tail-drag.md`.

### Grand hills
(the owner: "And you still are not getting what i mean my a long steep hill.   Leave what you have, add two more spots though that are like THIS.", with two photos; then "the grand hill is actually a bit too long.  It still does not feel steep at the top.  It needs a drop into it I think.  I was not sure why HowLau stopped there.  maybe a few trees near the top to show the angle a bit more?  and the ruts are straght some and should be curvy, not criss crossing curve, but not just straing down.  Water does not take a path straight down.  There should be a clean line down though, even if it turns a bit."; then "grand hill ruts still just run down the sides along the trail.  They don't really force you to find a line.  and it still is not giving me a sense of steep.  Try a few more trees on the left at the top and then a couple near the edge further down to try and show depth?") `land.js` "Grand hills", `ruts.js`, `forest.js`; `grandhill.test`.
Then, from the editor (2026-12-10): "Here are the settings i just tested": hill 13, `grand-hills.md`.
Details: `grand-hills.md`.

### Trail skills features
(the owner: "Should add the occasional mountain bike obstacle near the side of the trail. Seesaw, balance beam, etc. they are fun on onewheels too."; then "Put the mountain bike skill things right in the middle of the path actually because they are hard to see.") `world/skillplan.js`, `world/skills.js`; `skills.test`.
Then "Hitting the skill obstacles from the side should result in a bail.": `skillside` (`SIDE_CRASH`; `skillside.test`).
Then "If you go off an obstacle without pressing jump you should fall": `dropoff` (`DROP_FALL_H`; `dropoff.test`); then "This obstacle should let you go off the end. Right now if you go over it and jump off the end it acts like you went off the side and you bail.": sides only (`_offEnd`; `skillend.test`).
Details: `skills.md`.

### Trail traffic
(the owner: "Add mountain bikers randomly on the trail both coming and going. And then have other onewheelers just sending it full throttle on the track and hooting and hollering as they go by us. Both coming at us and passing us sometimes."; "Add hikers as well"; "the hikers and what not should be right on the edge of the trail".) `world/passersby.js` (logic), `world/folk.js`, `world/traffic.js`; `passersby.test`, `chatter.test`.
Then (quotes: `decisions.md`): hikers speak more, first of each kind always (`FIRST_KINDS`); rangers, Karens always (`SHOUT_WAIT`).
Then (2026-12-05): "Make sure karins are not to close together.  Had two within 100m of each other": `KAREN_GAP`.
Details: `traffic.md`.

### Friends
Riders on real `BoardSim`s (decision above; the owner: "the other riders match my speed too well. If I slow down they should not slow right down. Fine for them to get ahead of me and then realize it and slow a bit for me to catch up. Or get way ahead and pull over and wait for slow poke ... and have a comment about it", "the other riders should just slow a bit here and there to let me get in front", "Don't let riders clip through each other"). `rider/buddy.js`, `rider/friends.js`; `buddy.test`.
Then (2026-12-01): "other riders are not able to get in front of me anymore.  they are always way back.": `LEFT_BEHIND`.
Then (2026-12-04): "I am riding with Michelle and Pixie and they are not keeping up with me at all.  Even if I taunt them they can't catch up.": a friend's ceiling is 1 mph under the nosedive (`topSpeed`, `V_FAR`).
(2026-12-05): "When we start riding from a stop have the riders all have a different delay in starting up to 5 seconds when in friendly mode": own random 0 to `START_DELAY_MAX` 5 s each; a taunt or fall ends it; `startdelay.test`.
Details: `friends.md`.

### Menu music
(the owner: "Add some menu music"; "Forget we ever used suno.  Eleven labs is all we should be using from now on": all audio is ElevenLabs only; then "Music should start on the art style select screen": its first tap, `index.html`; `Sound.music` adopts it.) `menumusic.js`, `audio.js`, `music/menu.mp3`; `menumusic.test`.
Details: `menu-music.md`.

### Taunt
(the owner: "And I want a way to taunt the friends. L1 on the controller should give them a verbal taunt and then they will ride more aggressively and it will feel more like a race. Press it again to verbally move back to a friendly pattern.") L1 / LB or key G toggles the friends race / friendly; lines `TAUNT_LINES` in `tools/voices.mjs`. `buddy.js` race mode; `taunt.test`.
Then (2026-12-03): "We also need to work on the other riders when we taunt. They just seem to match my speed. We were going 20 together and then I floored it and they just stayed right in front of me at the same distance. They need some racing logic if we can.", then "The race a little to hard now. They seem to just go at max speed now. it is better, but I could not catch them at all.": own pace (`RACE_PACE`).
Then (2026-12-08): "in Race mode even with all the riders they are not keeping up.  I am going around 25-28 and staying out in front of them all.": vs Skyline, `RACE_PACE_OPEN`.
Then (2026-12-05): "Also, when we are in Race mode no one should stop for the steeps or anything.  It is all out.": `raceSlowSpeed`.
Then (2026-12-10): "if we are in race mode and the rider goes down, the other racers should not stop, they should just keep going": no `return`.
Details: `taunt.md`.

### Slow turning follows the lean
(the owner: "if I am rolling slow and going left and right it is less sensative to turns. But if I lean forward it is more sensative."; "it is better.  Not quite there, but better.") `lowLean`; `controls.md`.

### Look behind
(the owner: "i want to press a button to have a look behind me camera. r1 on the controller."; R1 as in Sticks above) Hold RB / R1 or key B: a hard cut to the front of the board looking back ("for the reverse camera just have it swtich to reverse, not spin around"; `lookback.test`).
Details: `controls.md`.

### Camera lag
(the owner: "Right now when you turn the camera turns with the rider. Isn't a technique to have the camera to lag behind a bit? Because for things like going through the boulders it is real herky jerky at low speed") Two-stage yaw easing, slower when slow. `camera.js` `followYaw`, `CAMLAG` 1, `?camlag=<n>` kept; `camlag.test`.
Details: `camera-lag.md`.

### Body collision
(the owner: "i think the collision with objects (rocks, boulders, trees, etc) is for the board only and not the rider. If either hit things you should fall.") Over `BODY_CRASH` 2.4 m/s a fall. `physics.js` `_bodyHit`, `collideAbove`; `bodycollide.test`.
Then: "I was able to ride right through all these objects.   All objects like these should be collisions".
Then: "And the collisions with other riders is better, but now a little to forgiving.  I keep running into them and nothing happens.  I also hit a rock and just bounced off.  Not all rocks, there is some condition that causes it": `pileups.md`, `body-collision.md`.
Details: `body-collision.md`.

### Voices
Recorded speech, one mp3 sprite per speaker (decision above; the owner: "Rootbeer has a catch phrase. 'I am Rootbeer...Rootbeer Float. Get it?'", "All the hikers and what not should have their lines recorded"; the Trooper and the Mannequin swapped voices: "I feel the mannequin voice and the trooper voices are reversed"; "Rootbeer is also known for singing a song in the ruts.  I forget how it goes but it is something about the rut itself."; "redo the rut song.  Cut out the whole last part from the Rootbeer part."; "Gent;s line that has Chin up needs to be redone, it does not sound like all his others"; "Record some conversations between the riders.  Do a trial with just Rootbeer, Howlau and Gent.  Rootbeer and Howlau are brother in laws.  Rootbeer married his sister.  Gent is visiting from England and they are showing him these trails."; then "Ok the conversations are great.  Can you make a bunch more between the different characters.  I don't have any other backgrounds or relationships for the rest so it is all up to your imagination."). `chatter.js`, `audio.js` `Sound.say`, `tools/voices.mjs`, `voices` skill; `chatter.test`.
Catch phrase: "rootbeer seems to always say his line at the start.  Want to make it random and only said once.": once a session (`CATCH`).
Lines decoded one at a time (the owner: "Can you load the lines while they are riding, play them when ready and then discard them?"): `voiceslice.js`. Sprites up to 3 MB ("Voice caps can always be raised.").
Must not break: as `docs/rules.md` "Moved (skillbail)" lists; the rut song (`rutsong`) at most every 10 minutes ("Don't sing the rut song more than once every 10 minutes."), the PLAYER's Rootbeer only.
Bart Miller (the owner: "Do we have any dialog in the game about the most famous onewheeler and his nosedive, Bart Miller? Bart Miller is widely known in the Onewheel community for a high-speed nosedive crash captured on camera while riding alongside a vehicle."; "Oh that would be good to work it into when people take a nose dive. Be good to add a couple of conversations between the riders about it too."): `BART_LINES` (`bart.test`; rules in `docs/rules.md`).
Gummy bears out (2026-12-05: "Change that gummy bears line it sounds to childish. Need something more for the dude onewheelers"): burritos.
Conversations (`CONVOS`, 59): `voices.md`.
Details: `voices.md`; recording log `docs/voices.md`.

### Pile-ups
(the owner: "Build it on the main game and it is if anyone falls and anyone else hits that player or board, they go down too. Anyone could hit anyone...it can be funny actually. Should have dialogs for it as well.") `src/pileup.js`, `buddy.js` `_avoid`, `chatter.js`; `pileup.test`.
Then "Then have a setting to make it so riders can collide with other riders to make passing harder.": "Riders collide setting option should be on the Friends tab.  When selecting friends can decide if they can collide or not"; "and when I ride into another rider, they should go down too": a Friends step switch (`ridersCollide`, off; `?collide=1`). Then "i am running into others and no one is going down now.  maybe tweek it a bit.": from 3.5 mph closing both go down. Then "The rider collisions need a bit of forgiveness.  A bit." then "I think hitting arms should not count as collision with riders.  That alone would help a lots." then "And then anything under 10mph should not count": `BUMP_GAP`, `CRASH_V`.
Details: `pileups.md`.

### Wildlife, Bigfoot
(the owner: "Add some animals. Deer, a bear, squirrels, etc."; "Add bigfoot as an animal": rare, a glimpse in the trees or crossing far ahead) `world/fauna.js` (logic), `critters.js`, `wildlife.js`; `fauna.test`, `bigfoot.test`.
Details: `wildlife.md`.

### Pop-in
(the owner: "there is too much pop in, especially from shadows. Thoughts on how to fix that? Maybe a little less foilage/flowers and trees?") `forest.js`, `trees.js`, `env.js` `shadowPlan`; `shadowcast.test`.
Then (dictated): "There are a lot of pushes that I can see drawing in and it makes me a bit nautious. they need to come in further out": `quality.js` `FAR`; `popfar.test`.
Details: `pop-in.md`.

### Title screen steps
(the owner: "We need to rethink the selection process here. I am fine with it being the rider selection step, the friends selection step, the ride settings step and then Let's Ride!") `src/menuflow.js`, `index.html`, `main.js` `goStep`; `menuflow.test`.
Details: `menu.md`.

### Start at (checkpoints)
(the owner: "I need a way to start at different checkpoints so i can test different areas. I did not even get to any ruts that time."; "I need side trails as selectable starting points to test them."; "if I click on the name it should show me a list of all the short cuts I can just scroll through and select the one I want.") `src/checkpoints.js`, `main.js` `pickStart` / `resetTo`; `checkpoints.test`.
Then "Have an option for the section selection for random so I can start at a random spot": Random, a new spot each ride (`randomStart`), never a mushroom field ("you should never start there."). Then "Should picking the mushroom checkpoint by hand stay allowed? - Yes".
Details: `checkpoints.md`.

### Brush runs
(the owner: "We should have a section of trail that runs through bushes that are chest high. This happens. A longish section too so we feel lost in it. Hard to tell what is coming up and not a lot of room for error. Can just be smooth sailing through it through, no logs or rocks.") `world/brushplan.js`, `forest.js` `_brushRun`, `physics.js` `BRUSH_*`; `brush.test`.
Details: `brush.md`.

### Slow areas: boulder gardens, trail splits, fords
(the owner: "Need more areas to force a slowdown. Some stream crossings with large flat rocks to go over. Some sections with boulders to work around, etc. trail splits but each side is only half as wide.") `world/slowplan.js` and more (`slowareas.md`); `slowareas.test`.
Then: "For the stream crossing the rocks need to be closer together all the way across like you could actually ride over them. And I can drive full throttle into them and i just slow down, but i should crash if I don't go like 12mph or less through it is what I meant. They are areas that require slowdown, not force slowdown. Same for any other areas you added for slow down spots."
Then: "the split is good, but that should not limit me to 12 mph.  it is not even rutty or anything.  it is just making me fall for no reason."
Then: "again, the boulders are forcing me to slow down.  Just let me go through there.  The boulders will make me crash if I can't control myself"
Then: "and add more trail splits and have one side have a skills obsticle like this.   again, i can go as fast as I can control, don't force me to go slow through those.  And make the split last WAY longer."
Then: "put a boulder or two in the middle of splits to make it harder. Put more boulders to the sides of the boulder sections so you can't just go around them. This is coming along nice!"
Then: "couple more boulders in the trail in the boulder section.  You built a wall on either side.  I meant to just have a them scattered on the sides of the trail and go quite a bit out from the trail so it is not easy to just go around all the boulders."; "i hit a boulder and just bounced off of it.  Was like 9mph" (`CRASH_ROCK` 2.4 m/s); "make the rock boulder sections twice as long, they are great".
Then: "And loosening the garden spacing still feels like it would help" (80 to 146 m).
Details: `slowareas.md`.

### The ambulance
(the owner: "If you crash from a 30mph+ nosedive there should be an ambulance and the ride is over."; 2026-12-01: "make it so falling at max speed just does a lot of damage, not instant kill anymore") `src/ambulance.js`, `world/rescue.js`, `rideover.js`, `audio.js` `siren`, `main.js` state `'over'`; `ambulance.test`.
Then "When you are out of health and laying on the ground, you should be able to rotate the camera around.": drag or right stick, knocked out only.
Details: `ambulance.md`.

### Health
(the owner: "And i think we have a "health" meter. The more you fall the more damage you take. Falls at different speeds take more damage. And then the ambulance carts you off when you run out.") `src/health.js`, `hud.js` meter, `main.js` `onCrash`; `health.test`.
Details: `health.md`.

### Art styles and the launch page
(the owner: "Ok, I just love all the art styles.  On the first start page that just had the Click to Float button, we can add in the different art styles to select to load up.  Can we load that screen real quick and then load the rest of the app after with the correct textures."; "sorry I meant this page.  I just want 1-6, not 7 and 8.") `src/styles.js`, `index.html` `#launch`, `styles.test`.
Then "just to be clear, we only need to worry about the default art style for any changes right now. I am still undecided what to do with the other art styles right now so no need to be testing for those.": Original only.
Details: `art-styles-plan.md`.

### Cartoon, Pixar, Low-poly (art styles)
(Cartoon, the owner: "try a different art style that is a bit more cartoony.  Rounded and smooth.  Bright and colorful.  Same game, same layout, just different style."; "for cartoony i an thinking pixarish?". The other three: "Those are ok. Keep them. Make new branches though for 3 more. You used all the same objects. I was thinking you would make all new objects. That everything would look different and have different geometry. The trail and mechanics would be the same but all the objects would change. To look more like the reference images we had."; "It is a full re-imagine of the worlds look and feel."; Pixar: "Like for the pixar one, if the characters end up looking like this as an example of how radically different i am willing to let you go, i would not be surprised.") `src/toon/`, `world/paper.js`, `lowpoly.js`; `toon.test`, `paper.test`.
Details: `style-cartoon.md`, `style-pixar.md`, `style-lowpoly.md`.

### Low frame rate warning
(the owner: "can you give the player a warning that the frame rate is low and they should adjust the settings?") `adapt.js` `LowFps`, `hud.notice`, `main.js`; `tests/lowfps.test.mjs`.
Details: `lowfps.md`.

### Headlight
(the owner: "How hard would it be to have the lights in the front of the onewheel actually cast light on the sunset setting? There are some points that are a bit dark and it would look cool to have the headlight showing light. But is that costly for the GPU?"; "Yes go ahead with both") Sunset, High and Ultra: one SpotLight, no shadows. `timeofday.js` `headlightWanted`, `board.js` `addHeadlight`; `headlight.test`.
Then (quote in `docs/features/decisions.md`): a narrow beam aimed far out.
Details: `headlight.md`.

### Clear Light
(the owner: "I wanted you to learn from what codex did and then apply it to the default art style so we can compare what you did to what codex did"; then "combine mine with Codex's lupines and horizon".) Original only: warmer sun, warm tread, Codex's lupines and baked horizon. `env.js`, `groundcover.js`, `styles.js` `CLEAR_LIGHT`; `tests/clearlight.test.mjs`.
Details, what must not break: `clear-light.md`. Water (`?look=0`: before; `watermirror.test`): `water.md`.

### Step off at a stop, quick stop
(the owner: "Is it possible that when a rider stops he steps off the board and the board drops to it's resting position. They can keep their rear foot on and take the other foot off and put their hands on their hips? Or maybe there is a button to do it, which would allow us to try to perform a quick stop. and then when I press forward he puts his front foot back on and goes.") `rider/stepoff.js`, `physics.js` `QS_*`, `rider.js`; `stepoff.test`.
Then: "The foot off at a stop is great, but the rider steps off backwards and face forward, not foot forward.  Although if you want to leave that animation for Trooper and the Robot, it might be their signature moves?   Also, the stop button is good, but if I press that, it should be a hard slam of the back down to the ground and it will scrape like the downhill adjustments you are doing and it will stop faster because it has the motor and the drag stopping you.  Then the foot comes off right before it stops and you are so cool." Then "i meant left!   It is at the right distance though.  Just wrong side of the board.  And they should start in this position when the game starts.". Then "When riding switch and i hit stop the back foot needs to be the one to stop.  Right now it is making the front food slam down.": the trailing end and foot (`StepOff.end`). Then "Should the quick-stop slam lock steering? - Yes": `QS_LOCK`.
Details: `step-off.md`.

### Time of day
(the owner: "The ride should be at sunset time too".) Day (default, unchanged, the easy level) or Sunset (the harder one: "We should mark that the Daytime level is easy and the Sunset level is harder. The visability is tougher....and it is awesome.", tagged on the picker). `src/timeofday.js`, `env.js`, `post.js`; `timeofday.test`.
Then "When heading into the sunset it gets grainy.  Is that fixable without sacrificing fps?" (`raySmooth`).
Details: `time-of-day.md`.

### Controller
(the owner: "Make sure you can use a controller from the opening menu all the way through the game with haptic feedback".) `padnav.js`, `padui.js`, `rumble.js`, `input.js`; `padnav.test`, `rumble.test`, `input.test`.
Details: `controller.md`.

### WebGPU port
(branch `webgpu-port`; the owner: "Port it to webgpu on a new branch.  It is worth it") `src/gpu/`: node materials beside the GLSL ones, which stay the reference; `?backend=classic|fallback`. Original with Clear Light only.
Details: `webgpu-port.md`.

### Board sensitivity, right stick steer
(the owner: "I ask because the controller is being weird and i think it is because of that.   We could add a board sensitivity setting in the workshop that would really be the right stick sensitivity." Then: "Ah i see what it is with the controller.  The right stick is doing a thing where up or down and to the right or left turns slower than straight left or right.  It makes it really weird to control.  Should just be left or right and just variable on how far the stick has moved."; then "So here is the issue i have with the controller.  If i push up and to the right fully, it should be the same as if i pushed full right dead center.  Any push left or right, regardless of angle should be the same.") `steerAxis()`, `steerStick`; `steersens.test`.
Details: `workshop.md`, `controller.md`.

### Riding-straight motion
(the owner: "The riders need a bit of animation when they are riding straight. If they are turning it is ok, but when i have a straight line we are all so stiff. Just a little bending of the knees and raising and lowering a bit of the elbows would work. Maybe even a head turn back towards the camera as if they were checking what is behind them. Like i do.") `rider/idle.js`; `idle.test`.
Details: `rider-motion.md`.

### Graphics pass
(the owner: "Try doing a graphics optimization pass like mentioned above.  And loosening the garden spacing still feels like it would help.  After that do another code review.  We have over night for you to work.  Could loosen the tree spacing away from the trail as well if it would help.") `post.js`, `env.js`, `forest.js` `THIN_CURVES`; `tools/gpucost.cjs`.
Then: "I think you could do a few less trees as well to help with performace.  Performance is fine on High, still unplayable on my iPad at Ultra.  But if we free up some head room then we can add more details to other things as they come up": `quality.js` `TOUCH`. "I still think you could cut the amount of the number grass objects in half and it would still look good and increase performance?": `GRASS_THIN`.
Then (2026-12-02, off the trail in a thick stretch): "I went off the trail and see all these trees close together and foliage.  This is where i think we could save triangles by thinning these areas out?  Also there are a bit too many branches that grow over the trail and block the vision.  It is good here and there but there are too many.": `forest.js` `CROWD` (`?crowd=0`), `OVERHANG` (`?overhang=0`).
Details: `graphics-pass.md`.

### Long bridges
(the owner: "is there a really long bridge to go over?  Because that sound is so satisfying!!!!"; then "oh I can just go off the side of bridges.  THe railings do nothing.") `land.js` "Long bridges", `structures.js`, `buddy.js` `deckHold`; `longbridge.test`.
Details: `long-bridges.md`.

### Segment timing
(the owner: "Lets add in some timing of segments.  Different parts of the ride and how quickly do i make it through those segments.  Remember the best times etc.") `src/segments.js`, `src/times.js`; `segments.test`.
Details: `segments.md`.

### Burnt forest
(the owner: "Dis you ever do a burnt forrest section?" then "Ok, if you just use the trees we have with no texture or leaves they look burnt.  Try that first.  Try 400m") `world/burnplan.js`; `burn.test`.
Then "Add just a couple of flowers in the burnt forrest as signs of hope.  Just a couple.": `hopeFlowers` (2 to 12 a burn, off the tread).
Details: `burnt-forest.md`.

### Valley meadow cards
Flower cards: 28 Valley species, 20 to 30% the old daisies (the owner: "The new plants look great"; "and do what you want with the plants"). `tools/bake_valley_cards.mjs`, `meadowcards.js`, `groundcover.js`; `meadowcards.test`.
Details: `valley-cards.md`.

### Vistas
(the owner, with a photo: "I want to make a spot like this.  Where you can see the trail curving way off into the distance.  Would we need a bit less trees and such to increase the draw distance this far?") Every third mountain's way down: no forest, less haze. `world/vistaplan.js`; `vista.test`.
Long views (then "it is great. 1. Try another one where you can see it going for a long distance in front of you curling and rolling over the hills like the photo I sent.").
Details: `vista.md`.

### Trail editor sections
(the owner: "What about making a trail editor that i could actually make some of these sections myself?"; "I was thinking i could edit on a desktop with a mouse and keyboard to make it easier. It could be in the same repo i suppose and just live at /editor? I just consider this a prototype that we may not keep so i do not want to screw anything up on the main game.") `/?section=draft` rides it; `sections.test`.
Then (2026-12-03): "I think you are underestimating how steep a hill a onewheel can climb. I just got up this steep! It took some side to side slow turns, but that is what we do in real life. Make 16 the max height before giving a warning and know that for yourself. When I had said STEEP, I meant this!"; then "Check that, make it 18!  I just got up an 18 with enough speed!": `SECTION_GRADE_WARN` 1.07.
Trees (the owner: "Can I place trees as well?"). Test ride off while anything is dropped (the owner: "I should not be able to do a test run").
Pump circuits (the owner: "i wanted to change the size.  I thought it would be a good use for the editor to be able to make the track as I want it.  I want to be able to edit everything in the editor."; "In my test rides until I save it and show it to you to make the updates to the real one.  all pump tracks should update when I change one.  I couldn't figure out how to edit the pump track.  I wanted to make it bigger and maybe even change the shape some."): `worldedit.test`.
Grand hills (the owner: "I want to be able to make the adjustments in the editor, test ride it and then give you the new values though.  That is what the editor is for"): `grandHill` edits, laid before sampling (`setGrandHillEdits`); "Copy values for Claude"; `hilledit.test`.
Details: `editor.md`.

### Learn to ride (tutorial)
(the owner: "Should we make a tutorial level to teach people about the Onewheel and the controls and pushback and how to bonk?  Could even have it be a bit funny about having a friend help you get on the board to get started?  Could take place in an empty area with just a few rocks to bonk?"; then "Use Michelle and Pixie.  For the Pushback we would just need them to go forward as fast as they can until the feel the vibration, pause the game and explain it to them, then have them continue until they bail?  Could teach them to look behind and taunt as well.") `src/tutorial.js`; `tutorial.test`.
Then "I was thinking it was just michelle and pixie, no rootbeer.  Michelle just is there to hold pixies hand to get her started.  She should be to the right of the board and holding both her hands to get her started.".
Then "The tutorial was suppose to take place in a big empty area with just a few rocks to learn to bonk.  No trail.  A whole new area just for the tutorial".
Then, the bonk, nosedive, wobble and finish-card quotes: `docs/features/decisions.md` "Moved: tutorial".
Then "I would just do the tutorial with the day time settings." and "At the end of the Tutorial Have Michelle tell Pixie she is ready to hit the trails but to take it SLOW to start.  And then maybe ask it she wants Redwood or Skyline mode before heading to the trail".
Playground (quotes: `decisions.md` "Moved: tutorial"): flat dirt inside the circle, things to bonk.
Also on the art style page ("Put the tutorial on the art style screen"; "It always takes place in default art style"). Add-to-Home-Screen hint on the launch page ("It is impossible to play in landscape in browser").
Details: `tutorial.md`.

### Mushroom trip
(the owner: "can you add a mushroom field for them to ride through?  I am thinking that they ride through the mushroom field and the art style changes to the low poly one as they ride through and then they are in the low poly world for the next couple of miles and are all talking about the trip they are on."; "You were doing it with the Journey art style before"; "the mushrooms should be normal size as they enter it and then as it switches to the low poly version they are HUGE mushrooms all around them."; "And yes the dialog never mentions they did drugs, just they are finding it trippy and such.") Phase 1: the field. `world/tripplan.js`, `mushrooms.js`; `trip.test`.
Then "When I said Mushroom fild I meant ALL Mushrooms.  Like a field of mushrooms.  I like the idea of having the mushrooms you have there to start appearing and then there is just a whole field of them.  and I like the floating things coming from the mushrooms." and "I feel like you need a new section for the mushroom field rather than adding it to an existing area?": its own place (`land.js` `'mushroom'`).
Then "The mushroom trip needs to be very colorful.  More mushrooms throughout, none of the grey ground, the ground should be covered with flowers and mushrooms.  Colorful and trippy.": `terrain.js`, `tripFlowers`.
Then "When they are on their trip there should be more animals and they should run along sise of them rather than away from them.  It is a good vibe trip!": `fauna.js` `tripMood`; then "And it needs like 10x the animals running along with us.": a herd (`tripfauna.test`).
Then "Now that is trippy!  Ok, 1. It was too long.  It should be about 1/3 the length.  2. The ground should be those trippy colors through the whole thing until you get through it.  I like how the trees came back to \"normal\" first and then the ground gradually did.  The giant mushroom areas are fantastic.   What if the trail was a rainbow?": `treadRainbow`.
Then "Should Cartoon and Pixar also turn Low-poly in the mushroom grove? - No": `!ART`.
Details: `mushroom-trip.md`.

### Body varial
(the owner, 2026-12-05: "A quick tap of jump should do a body varial.  Body Varial: Jump flat-footed and spin your body 180 degrees in the air while the board stays put, landing in your switch stance. But to make it harder i say since you are now in switch position the left stick should be reversed.  So you would have to press jump, while in the air reverse the left stick to keep momentum, otherwise you go down.  Easy when standing still, harder at speed."; then "The jump button for the body variable is screwing me up.  Make it a separate button.  The circle button should be the trick button.") Trick (`sim.trick()`): switch stance, left stick reversed. `physics.js` "body varial", `rider.js` `_varial`, `controls.js` `varialOn`; `bodyvarial.test`.
Details: `body-varial.md`.

### Side trails
(the owner: "I want to add some side trails.  These would be much more technical trails.  Narrower, more drops and rocks and roots.  Real windy.  They could be in spots where it would connect to parts of the main trail.   TO test it try adding one around 873m that goes up the hill and connects to the trail at the top around 1024m.  It is fine if it is only ridable going down versus up.  Try it and we can adjust") Narrow lines off the main trail; the test: z 872 to 1024. `world/sidetrailplan.js`; `sidetrail.test`.
Then "for the side trail the trail is good, but there is no reason to stay on it.  There is nothing on the sides.  I think it needs to have things on the side to force you to stay on it.": `edgesOf`, `BANK`.
Destinations (2026-12-12: "so if there are reasons to take sidetrails to get the bonus items then you can add them anywhere.  they should be pretty long to get to the reward.  Be fun to take a side trail down to a pond with a bunch of flowers and animals around it and get a new rail guard color.  Things like that.   Maybe another one is taking a long trail into the forrest to find a kids camp of a bunch of cabins, a lake etc.   Another one ends in a weird scene.  One ends at a cave where big foot lives.  One with the bear. etc.  Can have some fun with these!"): pond, kids camp, stone circle, Bigfoot's cave, bear; a find each, +200. `destplan.js`, `destinations.js`; `destinations.test`. Then "I can go through the obstacles in the camp site.": the log benches and fire pit are solid (`bench`, `destplan.js`).
Details: `side-trails.md`.

### Stoke: points, odometer, finds
(the owner: "Side trails 5x would be for distance is what I was thinking.  Maybe it should be 10x actually.  Skip the achievements for now.  Skip the lore.  I like the idea of having to find railguard and bumpers that are different colors to unlock those colors in the workshop though!  It gives a reason to go down the side trails.  Maybe behind a cabin and what not as well."; "riding on berms is style points as well"; "you can make 2 standard colors available to start for both rail guards and bumpers and then you find the rest.  have one guard and one bumper like 200m into the trail so people see you can find them."; "make sure the skill obstacles give some good points for riding them end to end"; 2026-12-12: "The lime bumpers came way to close to the first found item. Need to space these finds out so it takes a while to find them all": `finds.js` `SPOTS`) `src/stoke.js`, `world/finds.js`, `findmeshes.js`; tests stoke, finds.
Then "Should a fall ever cost points? - Yes": `fallCost`. "The points should be up under the mph so you know they are happening.": `#pts`.
Then "How about riding switch scores 1.25x multiplier for everything": `SWITCH_MULT`.
Details: `stoke.md`.

## Gotchas learned the hard way

- **Stale builds.** Commit before building; quote the title's `build <commit>` with each link (`docs/gotchas.md`).
- **Load order is a feature.** Tree photos, ground textures and **the characters** block the title screen (the owner: "the characters need to all
  be loaded before it starts. It is weird without them"); a switch shows a stand-in at once (the owner: "The characters take to long to load when
  switching. Need to have a placeholder that goes there or something else"). `rider-loading.md`, `docs/gotchas.md`.
- **Memory wins** (the owner: "Let's wait to do the memory wins as a seperate build so we can test it and know if it is causing issues. But I do want to do them eventually."): CPU copies freed after upload, a lost WebGL context refilled. `memory-budget.md`.
- **The service worker keeps files on the phone** (`?nosw`: off). **A publish always sends `sw-manifest.json`** (and a changed `sw.js`). `docs/gotchas.md`.
