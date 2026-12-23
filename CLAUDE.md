# Trail Float

A third-person onewheel ride on endless singletrack through a procedurally grown forest.
three.js r187 + Vite, plain ES modules, no game engine and no physics library.
`README.md` has the player-facing overview; this file is for whoever changes the code.

**Keep this file and `README.md` current.** When a change adds a module, a tool, an
asset pipeline, a control, a convention or a gotcha, update both in the same change.
The owner asked for this explicitly. **A new module (or test, tool, skill) goes into the Layout
tree in the same change**: `tests/docs.test.mjs` fails when a `src/` module is missing from it or a
file it names is gone. Counts of trail features go stale whenever a feature takes slots: re-measure
with `node tools/where.mjs <kind>` and say which range (this file uses z 0 to 31200, 43.4 km of trail).

**This file is loaded whole into every session and every helper, so it stays short** (the test
fails over 60 KB). A **new feature** gets its full write-up in `docs/features/<name>.md` and a 3 to
6 line entry under Features here (what it is, the owner's request quoted verbatim, modules, test,
the rules that must not break, `Details:`), a row in the table below, its modules in the Layout
tree and a line in `README.md`. Owner decisions and their quotes always stay here, word for word.
After moving text out, `node tools/docs_diff.mjs` proves nothing was lost.

## Read first: which doc for which job

Read this file, then ONLY the docs for the job in hand. Feature write-ups are in `docs/features/`:

| Working on | Read |
| --- | --- |
| mountains / the Sidewinder downhill, `course.js` | `mountains.md` / `sidewinder.md` |
| great lakes / landmarks / trail signs | `great-lakes.md` / `landmarks.md` / `signs.md` |
| berms, bank physics, pump tracks / steep drops / long steeps | `berms-pump-tracks.md` / `steep-drops.md` / `long-steeps.md` |
| skills features / trail traffic / wildlife | `skills.md` / `traffic.md` / `wildlife.md` |
| brush runs (`brushplan.js`) | `brush.md` |
| boulder gardens, trail splits, fords (`slowplan.js`) | `slowareas.md` |
| friends (`buddy.js`) / voices and chatter | `friends.md` / `voices.md` (then `docs/voices.md`, `voices` skill) |
| day and sunset / the Workshop, board colours | `time-of-day.md` / `workshop.md` |
| the title screen's steps (`menuflow.js`) / rider switching | `menu.md` / `rider-loading.md` |
| speed numbers, pushback, TOP / BEST / sound / controls / goofy / the ambulance / health | `speed.md` / `sound.md` / `controls.md` / `goofy.md` / `ambulance.md` / `health.md` |
| how characters are built / motion on a straight | `characters.md` / `rider-motion.md` |
| a controller in the menus, rumble / haptics | `controller.md` |

**Open to-do from the owner: `docs/next.md`** (read it first).

Elsewhere in `docs/`: `rules.md` and `gotchas.md` (long versions of the rules below), `measurements.md`
(costs, ride figures), `threejs.md` (read before shadows, instancing, materials), `lessons.md` (history).

## Quick facts

- Run: `npm run dev` (:5173; `bash tools/wt-setup.sh` in a worktree) · test: `node tools/testsum.mjs [pattern]` (whole suite about 2 minutes) · ship: `publish` skill, `node tools/ship.mjs`.
- Where things are: `tools/where.mjs <kind>` (trail features), `src/world/land.js` (the world), `src/rider/physics.js` (the board, sign conventions in its header), `src/main.js` (loop, `window.__tf`).
- Screenshots only with `?frames=3` and `tools/shot.cjs` / `tools/shotset.cjs`; no GPU here, so frame rate, sound, touch and gamepad cannot be verified: say so.
- The rules that bite most: one world function (`land.js`); headless core; pickers never sample
  the ground; the riding surface never steps; check every instance, not the first; think about
  load order before any download (all under Rules and Gotchas below; the numbered list: `docs/rules.md`).
- Sticks: left up/down = speed, right left/right = steer, nothing else. Camera third person only. Speeds: beep 22 mph, buzz 25, nosedive 30 (32 down, 28 up).
- Push to `main` as well as the working branch (fast-forward only) and give a try-it link after every user-visible change.

## Working with subagents

The owner's rule for every session and every repo: use subagents as much as possible. Act as the orchestrator. Split the work into jobs, give each to a subagent, run independent jobs in parallel, and choose each subagent's model by the job (the Agent tool's `model` option):

- `fable`: architecture, design, creative work, hard debugging, review that needs judgment.
- `opus`: substantial implementation of an agreed design, multi-file refactors, careful code review.
- `sonnet`: simple adjustments to existing logic, tuning numbers, small fixes, tests, docs, routine publishing.
- `haiku`: purely mechanical lookups (grep, listing files, formatting).

Brief each subagent fully, because it knows nothing else. Keep the conversation, the decisions and the final report in the orchestrating session, and say in the report which jobs went to which model. Do not use fable for everything: the owner wants cheaper models for simple work.

## Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Vite dev server on :5173 |
| `npm test` | Headless tests (physics, jumping, places, world, mountains, landmarks, berms and pump tracks, the Sidewinder, steep drops, long steeps, ruts, great lakes, wildlife, trail traffic, ragdoll, friends, voices, warning signs, input mapping, load shedding, board style, skills features, brush runs, time of day, health, the dev tools, the docs). About 2 minutes (measured 2026-11-29: 132 s; it was 15 s once). |
| `npm run build` | Production build into `dist/` (what GitHub Pages serves) |
| `npm run build:artifact` | Build for the claude.ai artifact: body-only `dist/artifact.html` + `dist/artifact-files.json` |
| `node tools/shot.cjs <url> <out.png> [waitMs] [w] [h] [js]` | Headless screenshot with software GL |
| `node tools/soundlevel.cjs [url]` | With the dev server running: loudness, brightness, peak and crackle of the mix at five speeds, then each of the wildlife's sounds and the trail traffic's cues (`passers`) over the mix at 7 m/s. The only check on sound there is here |
| `node tools/sidewinder_profile.mjs [--table]` | What the Sierra Sidewinder GPX says (length, grades, turns); `--table` prints the elevation table `src/world/sidewinder.js` carries |
| `node tools/popmeter.cjs [q=high] [time=day] [z=180] [seconds=12] [shots]` | With the dev server running (`POPURL` if not on :5173): pop-in per metre ridden, by what caused it (shadow box, terrain, forest, forest shadow casters, ground cover, places and signs, animals). See `docs/features/pop-in.md` |
| `node tools/cullcheck.cjs [preset] [z]` | With the dev server running: nothing on screen is missing from the culled instance buffers, and none is full |
| `node tools/testsum.mjs [pattern]` | The tests, a few lines out: failing files, test names, first error line (full log saved). Use it instead of reading `npm test` output |
| `node tools/shotset.cjs '<views json>' --out DIR` | Many screenshots with one Vite + browser of its own (`playtest`) |
| `node tools/where.mjs <kind>` | Count, spacing and first positions of a trail feature (`steep`, `pump`, `landmark`, `berm`, `skill`, any `trail*` export) |
| `bash tools/wt-setup.sh` | In a new worktree: link the main checkout's `node_modules` (none or an empty one otherwise) and print a free dev-server port |
| `node tools/ship.mjs` / `--mark-published` / `--push` | Test, build and print the Artifact `files` map of what changed (`publish`) |
| `node tools/merge_branch.mjs <branch>` | Merge a helper's branch, conflict line ranges, test summary (`merge-branch`) |
| `node tools/voice_add.mjs prompt\|fetch\|build <id>` | New recorded lines from the table in `tools/voices.mjs` (`voices`) |

Skills in `.claude/skills/`: `playtest` (verify a change), `publish` (ship a build and
give the owner a link), `add-scanned-asset` (Poly Haven ground / props / rider
characters), `tune-ride` (physics feel), `voices` (record new lines), `merge-branch`
(merge a helper's work), `brief-helper` (the brief and follow-ups for a subagent). When a
job is done by hand a third time, script it and point a skill at the script.

Hooks in `.claude/settings.json`: `session-start.sh` installs npm packages in cloud
sessions; `check-edit.sh` syntax-checks every edited JS file and runs `npm test` after
edits to code the tests cover. A hook failure message is real: fix it, don't work around it.

## How the owner works

- **Give a try-it link after every user-visible change**, with a short list of what
  changed. Use the `publish` skill. Don't batch several changes into one link.
- **Push every change to `main` as well as the working branch** (the owner said so on
  2026-11-28), so the GitHub Pages site always matches the artifact. Fast-forward only.
- The owner plays the build and reports by feel ("controls are opposite", "the fall is
  lame"). Treat those as bug reports about behaviour, reproduce with a test or a
  screenshot, then fix.
- Decisions already made, don't revisit without being asked:
  - Camera is third person only.
  - Board is tuned to a Onewheel **GT-S**, with the owner's own speed numbers (2026-11-29: "Pushback
    beep at 22, haptic starts at 25, nosedive at 30, unless going down hill where it could get to
    32. Uphill maybe 28"): pushback and its one beep from 22 mph (`V_PUSHBACK`), the haptic buzz
    from 25 (`V_BUZZ`), the nosedive past 30 mph on the flat, 32 down a 10% descent, 28 up a 10%
    climb (`noseSpeed(grade)` in `physics.js`: linear in the grade along the way of travel, 4 m
    baseline, smoothed; full beyond 10%; riding switch the same).
    Friends' `V_MAX` stays 12.2 m/s (27 mph): a player holding more than that leaves them.
    Timings: `docs/features/speed.md`.
  - Default rider is **Michelle**. Shoe soles on the mannequin are dark, not white.
  - The rider **Rootbeer** is the owner (their name for it; it was first labelled
    "You"), dressed from their photo ("Use this photo as reference and try the new technique",
    "Replace the old Rootbeer with this look"): `docs/features/rootbeer.md`. Change the look in
    `tools/rider_rootbeer.mjs`, not in the `.glb`. Race plate "51" on his **left** thigh.
  - **Bolt, Ranger and Pixie** (the owner: "Add three more characters", 2026-11-29) are made
    the same way, each by its own `tools/rider_<name>.mjs` restyle step with the helpers in
    `tools/rider_kit.mjs`: Bolt (Mixamo X Bot, white shell, glowing visor), Ranger (campaign hat,
    red flannel, day pack), Pixie (Michelle recoloured; her own hair: "Pixie is just a clone of
    Michelle. She needs a different hair style", so a spiky violet pixie cut). No voices until
    `voices.json` has an entry: a character without one is silent. Recipes: `docs/features/characters.md`.
  - **HowLau** (display name exactly "HowLau"; id and file `howlau`) is a friend of the owner's,
    dressed from a photo the owner sent ("Make a character called HowLau for him"): only the outfit
    comes from the photo, face and proportions are the Ready Player Me base's (`tools/rider_howlau.mjs`;
    race plate "59" on the **left** thigh). Ids whose label is not the id with a capital first letter go
    in `RIDER_NAMES` in `main.js`. Recipe: `docs/features/characters.md`.
  - **Redwood (Easy) steers from anywhere on the touch screen** (the owner: "When in redwood mode there should only be the right stick for turning no matter where i touch. On the phone i tend to grab in the middle and sometimes it is the left stick and i can't turn"): `Input.steerOnly` (set by `setControls`) makes every touch the steering stick; Skyline still splits the screen at the middle. Pinned by `tests/input.test.mjs`.
  - Sticks (gamepad AND the two on-screen touch sticks, one mapping in
    `Input._sticks()`): left stick up/down = speed, right stick left/right = steer,
    and **nothing else**. Sticks moving the camera was tried and rejected ("nuts").
    Pinned by `tests/input.test.mjs`. Jump is Space, gamepad A or RB, and an on-screen
    button on touch screens (right edge, centred a little below mid-screen: the owner
    asked for it there). Stick steering is curved (`STEER_EXPO`) because the linear
    stick was "a tad too sensitive".
  - **Rail guards are coloured per character** (the owner: "have the different riders have different coloured rail guards"): `GUARD_COLORS` (now in `boardstyle.js`, re-exported by `rider/board.js`) / `setGuardColor(board, name)` (own `guardMat`, applied by `friends.js` `set`; the player's board goes through the Workshop style below). Not checked close up: from the chase camera the rails are a thin strip.
  - **The Workshop** (the owner: "Add a workshop from main menu where you can customize your board
    by picking the color of your railguards and bumpers for now. It should be it's own screen with
    the board up on a workbench in the resting position"). A **Workshop** button (title screen header) opens
    its own screen (`src/workshop.js`, state `'workshop'` in `main.js`, also reachable from pause;
    Back, Esc, P or gamepad Start return to where it came from; Enter / Space do nothing there).
    Its own scene and camera on the same renderer; while it is open the ride is neither stepped
    nor drawn. The board rests **tail down** on the bench.
    Choices: rail guards **Rider** (the character's own colour, follows a rider change) or one
    of 12 palette colours; bumpers one of the same 12, black by default. `src/boardstyle.js` (no
    three.js, no DOM; `tests/boardstyle.test.mjs`); the style is saved as JSON in `tf-board`.
    Only the player's board takes it; friends keep their character colours and black bumpers.
    Details: `docs/features/workshop.md`.
  - Wipe-outs use the full-body ragdoll, never a canned animation.
  - **Other people on the trail** (hikers, mountain bikers, kids on bikes, other onewheelers both
    ways; rangers and a "Karen" hiker who tell you off): sparse, random, never solid, never in the
    way. See "Trail traffic". Their spoken lines are one table (`SHOUTS` in `passersby.js`), and the
    recordings of the ranger's and the Karen's shouts are made from that exact text (see Voices).
  - **A mountain to climb** ("How about adding in going up a mountain, a spot to enjoy the
    view and then coming back down. Maybe a switchback or two along the way?"). It is the
    second place in the rotation so it is reached early (about 800 m in), the trail has two
    switchbacks on each side, and the crest ends at a lookout with a bench.
  - **The camera stays calm in a wipe-out** ("when I fall the camera does a lot of jiggling.
    It should not"). While `sim.crashed` there is no shake at all and the arm hangs from a
    point that drifts after the tumbling body (`FALL_FOLLOW` in `camera.js`), not from the
    ragdoll's pelvis itself. Measured over 3 s of a fall: the camera's frame-to-frame jerk
    went from 8 mm (173 mm worst) to under 1 mm, its aim from 1.15 degrees worst to 0.08.
  - **Speed, battery and distance are in the top left corner.** On a phone the left thumb
    covers the bottom left. The frame-rate readout moved to the top right to make room.
    Under them, `#top`: "TOP 26.0 mph · BEST 27.4" (the owner: "we should record your
    top speed in the upper left"): this ride's top (the largest |v| while riding, on the ground
    and not crashed; it starts again when Ride is tapped on the title screen, not on a respawn,
    `hud.newRide()`) and the best ever, kept in `tf-top-speed` (m/s); a new best is toasted ("New top speed 26.0 mph"). Toast rules
    and layout checks: `docs/features/speed.md`.
  - **Friends, not a race.** Up to two riders come along ("we are friends on an adventure
    ride together"): they lead a little ahead by preference but let you pass ("if I send it and get in front for a bit that is fine"), follow you a few metres behind for about ten seconds, then drift gently back in front; they wait when you stop, come back to
    you when you fall, fall off now and then themselves, and if you do not wait they get
    up, catch up and take the front again ("the closest to a race we get"). No timer, no
    positions, no score. Picked on the title screen's Friends step (Solo = none).
- The owner plays on a phone held sideways (about 844 x 390 CSS px). The game now defaults to **High** everywhere, a phone included
  ("default to high quality not low", 2026-11-29): `pickQuality` falls back to High, and the saved
  preset key is `tf-quality-v2` so an older save of Low is dropped (a pick made from now on is
  kept); `adapt.js` sheds load on a phone that cannot hold it. The
  whole title screen must fit that height (`@media (max-height: 480px)` in `index.html`),
  and the pause menu's FPS button is how they can report real frame rates (the readout always starts off, by the owner's request, and is not remembered): ask for the readout
  (`60 fps  low  844x390  1.06M tris  155 calls`) when performance comes up. Their first
  readout was `60 fps  high  524x175  2.48M tris  194 calls`: they had picked High.
- **Sound has to be heard on the phone's own speaker** ("I am not hearing sound"). Three
  things stood in the way and none can be checked in the cloud container, so keep all three
  (the header of `audio.js` has the detail): sound may only start inside a tap, and iOS
  parks it again whenever the page is hidden, so `sound.unlock()` runs on every gesture;
  the iPhone ring/silent switch silences a web page unless it declares media playback
  (`navigator.audioSession.type = 'playback'`, or a looping silent `<audio>` on older iOS);
  and the mix was far too quiet (-28 dBFS riding, -47 standing still): `LEVEL` in `audio.js`. The
  owner then said "the voices need to be louder": `VOICE_RMS` 0.11 / `VOICE_PEAK` 0.41, and the riding bed
  ducks to `DUCK` 0.4 under a spoken line. **There is no sound on / off
  control** (the owner asked for it removed, 2026-11-29: the Sound button and the M key are
  gone, and an old saved `tf-mute` is ignored). If the owner still hears nothing, ask where
  they are playing (Claude app, Safari, home-screen icon) and about the phone's volume and
  ring/silent switch.
- **The tyre on dirt is the sound the owner cares about** ("the sound of the tire going
  over dirt when you are on a trail that is VERY ASMR"). It is `gritBuffer` in `audio.js`:
  separate grains, not filtered hiss. Made sandier on request: "less gravel and more sandy";
  the gravel was "annoying, not ASMR" (10 dB down), "a smidge lower" (2 dB); then "still hard
  on the ears": `GRIT_LEVEL` 0.12. Tune it by the owner's ear; `tools/soundlevel.cjs` only says
  it did not clip or vanish. Details: `docs/features/sound.md`.
- **Bridge planks** (the owner: "a sound effect for going over bridges that sounds like going over wood planks. Thump Thump Thump Thump Thump real fast"): `Sound._planks()` in `audio.js`, a thump per `PLANK_PITCH` 0.42 m, only while grounded on a deck (`onDeck(x, z)` in `land.js`). Nobody has heard it.
- **Pushback beep and haptic buzz** (the owner: "When I hit pushback there should be a slight
  beep, then haptic feedback as it approaches nosedive territory. That is what the real onewheel
  does"). The board decides: `sim.beep` (from 22 mph) and `sim.haptic` (0..1, from 25 mph to the
  nosedive speed); `Sound._warn()` plays one soft beep (the owner asked for "just one beep", twice
  "a bit quieter") and a pulsing buzz, `rumble.js` (`feel()` in `main.js`) vibrates (Android only) and rumbles
  a gamepad; the HUD says "Ease off — nosedive risk" once `sim.haptic` passes 0.5. Pinned by
  `tests/physics.test.mjs`. Neither audio nor vibration can be checked in the
  cloud container. Details: `docs/features/sound.md`.
- **Voices** (the owner: "dialog voices for things like when people fall to make comments and
  such, or fun noises when people bonk etc. Use all the onewheel lingo"): see Features, "Voices";
  the recording history is `docs/voices.md`.
- **Control modes** (the owner: "add a simple control mode. You just go 13 mph and all you do is turn and jump. It is called Redwood (Easy) Mode. Current controls are Skyline (Advanced) mode"). `src/controls.js` `redwoodThrottle(v, target)` holds the speed; `main.js` `drive()` swaps it in for the sticks' throttle (Skyline passes `input` through). Picked in the title screen's settings step, kept in `tf-controls` (`?controls=redwood`); a new game defaults to Redwood (the owner: "Default a new game to Redwood controls"), a saved pick wins. **Speed picker** (the owner: "For redwood mode have a speed selection on the left. 10.15.20 mph speeds to select"; "10 mph in bottom and 20 on top and stop button at bottom"): `#speedPick`, 20 / 15 / 10 / STOP, keys 1 2 3 and 0, kept in `tf-redwood-mph` (`?mph=`); 13 mph until one is picked. Only parse a saved or `?mph=` value that exists (`Number(null)` is 0, which is Stop). Pinned by `tests/redwood.test.mjs`. Details: `docs/features/controls.md`.
- **Pause / back to the menu** (the owner: "how can I get back to home screen/settings?": a phone had no way). Keyboard P or Esc, gamepad Start (button 9), and on touch screens `#pauseBtn` (top right, 48 px, `(pointer: coarse)` and riding only; the frame-rate readout moves left of it). It calls `pause()`: the title screen comes back on its last step with Resume (shown on every step), and every step works there (a detail change reloads).
- **Goofy riders** (the owner: "have Trooper and Ranger ride goofy"): right foot forward. `GOOFY` in `rider/rider.js` lists them; the pose solver solves the mirrored board state and reflects the joints, so ragdolls and getting up need nothing else. To make another rider goofy add the id to `GOOFY`. Details: `docs/features/goofy.md`.
- **Full screen.** iPhone Safari has no fullscreen API, and in landscape its bars leave a
  viewport only about 874 x 292 CSS px. The page is an installable web app
  (`public/manifest.webmanifest`, `apple-*` meta tags, icons from `tools/make_icons.mjs`):
  opened from the home screen it has no browser bars. The title screen shows a hint for
  that on iPhone and a Full screen button where the API exists, and must fit 292 px of
  height (`@media (max-height: 340px)` drops the control help).
- **The trail has to read at a glance.** The owner could not see it when the tread was
  only slightly paler than the forest floor. It is now a pale dirt ribbon with a darker
  shoulder (`terrain.js`), grass keeps 0.4 m clear of the edge (`groundcover.js`) and
  the camera sits high enough to see the trail past the rider (`camera.js` `rise`).
  Check the four-place phone-preset screenshot before changing ground colours.
- "Much better graphics" is a standing goal. Real scanned assets beat procedural
  stand-ins; see `add-scanned-asset`. Characters first: "If there is one thing to up the budget on slightly i would say it is the character models if need be".

## Verifying changes (read this before claiming something works)

1. `npm test` covers the headless core (physics, land and every trail feature, ragdoll, util,
   friends, wildlife and traffic logic, chatter, presets) and the stick mapping in `input.js`
   (with faked browser globals); about 2 minutes. `node tools/testsum.mjs [pattern]` is the
   cheap way to read it. It cannot see anything visual.
2. Anything visual needs a screenshot you actually look at. This container has no GPU:
   Chromium renders with SwiftShader at well under 1 fps, so
   - always add `?frames=3` (the render loop stops after N frames) and drive the game
     through `window.__tf` (see `playtest`);
   - a continuously running loop makes `page.screenshot` time out;
   - **frame rate, audio, touch and gamepad cannot be verified here.** Say so.
3. Check the console output `shot.cjs` prints: shader compile errors show up there and
   otherwise just render black or pink.
4. `renderer.info.autoReset` is off and `frame()` resets it once per frame, so the
   frame-rate readout (F, or the FPS button in the pause menu) counts the whole frame.
   In `__tf` scripts call `info.reset()` yourself before the frame you measure.

## Layout

Every module, test, tool and skill is listed here; `tests/docs.test.mjs` fails when a file named
in this tree is gone or a `src/` module is missing from it. **A new module goes into this tree in
the same change.**

```
src/
  main.js            boot, game state (menu | riding | paused | workshop | over), tick() / present(), debug hooks (window.__tf)
  offline.js         registers the service worker (public/sw.js); ?nosw turns it off
  quality.js         detail presets; everything expensive scales from these
  input.js           keys, mouse, touch sticks, gamepad: one stick mapping (Input._sticks)
  controls.js        Redwood (Easy) mode: the throttle that holds a picked speed (no three.js; tested)
  padnav.js          menus by controller: which pad, which way, spatial focus, button actions and names (no DOM; tested)
  padui.js           the focus ring and the button hints on the menus (DOM side of padnav.js)
  rumble.js          haptics: the effect table and mixer for gamepad rumble and phone vibration (no DOM; tested)
  ambulance.js       a 30 mph+ nosedive or no health left: the ambulance's state machine, route, medics; the Ride over numbers (no three.js; tested)
  health.js          health per ride: each fall's damage by speed and cause, slow healing, the knockout (no three.js; tested)
  rideover.js        the Ride over screen (index.html #rideOver): stats, Ride again, Menu
  menuflow.js        the title screen's steps: order, Back / Next, friends, where it opens (no DOM; tested)
  riderload.js       rider switching: prefetch order, last pick wins, builds kept (no DOM; tested)
  camera.js          chase camera (third person only), calm in a wipe-out
  hud.js             speed, battery, distance, TOP / BEST, toasts, subtitles
  audio.js           all sound: synthesised mix, grit, planks, warnings, animals, passers-by; voice sprites
  post.js            light shafts, bloom, grade (MSAA scene target only)
  chatter.js         who says what: friends' comments and everyone's noises (no three.js; tested)
  course.js          which ride: the endless trail, or the Sidewinder downhill first (tf-course; land.js setCourse)
  timeofday.js       day or sunset: the light presets (TIME_PRESETS) and the remembered pick (tf-time); read once at boot by env.js (no three.js; tested)
  boardstyle.js      the Workshop's colour choices: palette, defaults, saved JSON, rail / bumper colours (no three.js; tested)
  workshop.js        the Workshop screen: its own scene (bench, pegboard, lamp, the board at rest) and the colour panel
  downloads.js       watches three's default loading manager: file counter, failed URLs
  adapt.js           load shedding when the GPU cannot hold the preset (no three.js; tested)
  speedblur.js       speed edge blur strength (no three.js; tested; shader in post.js)
  util.js            math, seeded noise, CellCache, deepestOverlap (no three.js)
  world/
    land.js          THE world: trail curve, height field, biome fields, places, berms, pump tracks and their circuits, steeps, signs, landmarks. Pure functions.
    sidewinder.js    the Sierra Sidewinder's real elevation profile (from its GPX) and the numbers its zone is laid out with (no imports; land.js builds the ground)
    env.js           sun, sky (with three far ranges of hills), fog, shadow rig, global shader-chunk patches, shared GLSL
    terrain.js       quadtree ground tiles + 4-layer scanned ground material (terrainVariant for the ruts)
    trees.js         tree prototypes (ez-tree) + shared foliage GLSL
    forest.js        tree placement, 3 LODs, impostor atlas, trunk collision
    groundcover.js   scanned props + grass / flower cards, per 12 m cell; rocks and logs on the tread
    water.js         water surfaces laid over what land.js carves, per 32 m cell
    structures.js    what people built at the places: bridges, log cabins, a mountain's lookout (instanced boxes and logs)
    lakeplan.js      what stands, floats and paddles at a great lake, where, and where each moving thing is at time t (no three.js; tested)
    greatlake.js     draws a great lake: one sheet of water, the sand, dock, boats, sails, birds, reeds, its cabin
    ruts.js          ruts (long steeps, rut sections): a fine strip sampled from surfaceHeight over the tread, in the ground's own material
    signs.js         trail signs: warnings, STEEP DROP, LONG STEEP, trailhead, tutorial, PUMP TRACK, SKILLS (canvas-painted atlas, no downloads)
    brushplan.js     brush runs: where the trail runs between chest-high bushes, how deep in a wheel is (no three.js; tested)
    slowplan.js      slow areas: boulder gardens, trail splits, fords and their slabs: where, shape, lanes, what the wheel meets (no three.js; tested)
    skillplan.js     skills features on the tread (seesaw, skinny, drop, log, wave): where, shape, what the wheel rides (no three.js; tested)
    skills.js        draws them: timber boxes and logs, a seesaw's plank tipped by skillplan's own function
    landmarks.js     what shows from far off: TV tower, barn, power line, fire lookout, wind turbines, water tower (baked boxes and cylinders, a far-draw fog of their own)
    fauna.js         wildlife logic: who lives in each 40 m of trail, and each animal's state machine (no three.js; tested)
    critters.js      the animals' models (lofted tubes, vertex colours, a few bones) and their poses
    wildlife.js      draws them: an instanced mesh per species, bones in a texture, view culling
    passersby.js     trail traffic: the encounter director, rangers placed by position, lanes, passing, shouts and greetings (no three.js; tested)
    folk.js          the hiker, the bike (a kid's is the same, smaller), another onewheeler, a ranger's truck: lofted tubes, a few bones
    rescue.js        draws the ambulance (built on first use): van, flashing light bar, ground wash; medics via traffic.js
    traffic.js       draws them: four instanced meshes, bones and four clothes colours per person in a texture
    blank.jpg        stand-in for unused ez-tree photos (vite.config.js alias)
  rider/
    physics.js       BoardSim. Sign conventions are defined at the top of this file.
    buddy.js         a friend's riding brain: lead, pace, wait, yield, return to a fallen player, fall, chase, stop and think at a steep drop (no three.js; tested)
    friends.js       the two friends' boards, bodies and characters around buddy.js
    dims.js          board dimensions shared by physics and models
    board.js         board model + poseBoard(); rail guard and bumper colours
    rider.js         pose solver (IK), mannequin, goofy stance, hands joints to skin / ragdoll
    idle.js          riding-straight motion: knee bob, elbows, head checks (no three.js; tested)
    skin.js          rigged character driven by the solved joints
    ragdoll.js       Verlet ragdoll for wipe-outs
    merge.js         collapses rigid parts into few draw calls
    dust.js          tyre dust
tests/
  helpers.mjs                 autopilot ride and shared helpers (plain Node)
  passersby-harness.mjs       player, two friends and the trail traffic, headless
  adapt.test.mjs ambulance.test.mjs berms.test.mjs health.test.mjs boardstyle.test.mjs brush.test.mjs buddy.test.mjs chatter.test.mjs idle.test.mjs
  docs.test.mjs fauna.test.mjs greatlake.test.mjs input.test.mjs jump.test.mjs
  landmarks.test.mjs longsteep.test.mjs menuflow.test.mjs mountain.test.mjs padnav.test.mjs passersby.test.mjs physics.test.mjs riderload.test.mjs rumble.test.mjs
  places.test.mjs ragdoll.test.mjs redwood.test.mjs ruts.test.mjs sidewinder-course.test.mjs sidewinder.test.mjs
  signs.test.mjs skills.test.mjs slowareas.test.mjs speedblur.test.mjs steepdrop.test.mjs timeofday.test.mjs tools.test.mjs world.test.mjs
tools/
  testsum.mjs                 the tests, a few lines out (failing files, names, first error)
  where.mjs                   count, spacing and first positions of a trail feature
  battery_range.mjs           battery drain per mile and projected range of the autopilot over the real trail
  shot.cjs                    one headless screenshot (software GL)
  shotset.cjs                 many screenshots with one Vite + browser of its own
  soundlevel.cjs              loudness, brightness, peaks and crackle of the mix (dev server running)
  cullcheck.cjs               nothing on screen missing from the culled instance buffers
  ship.mjs                    test, build and list what to publish (publish skill)
  merge_branch.mjs            merge a helper's branch, conflict ranges, test summary
  wt-setup.sh                 ready a git worktree (node_modules link, free port)
  make-artifact.mjs           the claude.ai artifact build (npm run build:artifact)
  sw-manifest.mjs             the service worker's file list (path -> hash, bytes)
  make_icons.mjs              home-screen icons
  pack_ground.py              Poly Haven ground layers -> public/assets/ground
  pack_structures.mjs         timber texture for bridges and cabins
  build_props.mjs             scanned props to a triangle budget
  build_riders.mjs            rider characters (strip animations, cap textures)
  rider_kit.mjs               helpers shared by the rider restyle steps
  rider_rootbeer.mjs rider_bolt.mjs rider_ranger.mjs rider_pixie.mjs rider_howlau.mjs
  voices.mjs                  every spoken line's script; builds the voice sprites and voices.json
  voice_add.mjs               new or redone lines for a speaker (voices skill)
  voicelib.mjs                pure helpers for voice_add.mjs (tested)
  voices_align_el.mjs         cut an ElevenLabs take by its aligned words
  voices_cut_gaps.mjs         cut a take on its silences (hoots)
  sidewinder_profile.mjs      what the Sierra Sidewinder GPX says
  docs_diff.mjs               proves a reshuffle of CLAUDE.md into docs/ lost no line and no owner quote
  data/                       sidewinder.json (the GPX points), voice_takes/ (cuts and transcriptions)
.claude/
  settings.json               the two hooks
  hooks/                      session-start.sh, check-edit.sh
  skills/                     add-scanned-asset brief-helper merge-branch playtest publish tune-ride voices
docs/
  lessons.md                  lessons learned building each feature (history; the binding rules stay here)
  voices.md                   how every voice batch was recorded, cut and checked (voices, takes, flows, credits)
  measurements.md             each feature's measured draw calls, triangles and CPU cost, and how it rides
  threejs.md                  what the r187 documentation says that matters here
  rules.md                    long versions of the Places, adapt-ladder and performance-budget rules
  gotchas.md                  long versions of the service worker, load order and culling gotchas
  features/                   one full write-up per feature (mountains.md, friends.md, ...); CLAUDE.md keeps the rules
public/
  sw.js                       the service worker
  manifest.webmanifest        installable web app
  assets/                     ground/ props/ rider/ structures/ voices/ grass_card.webp (generated; see tools/)
```

## Rules that keep it working

**Headless-testable core.** `util.js`, `controls.js`, `adapt.js`, `ambulance.js`, `health.js`, `world/land.js`, `world/fauna.js`, `world/passersby.js`, `rider/physics.js`, `rider/buddy.js`, `rider/idle.js`,
`rider/dims.js`, `rider/ragdoll.js`, `world/lakeplan.js`, `world/sidewinder.js`, `world/skillplan.js`, `world/brushplan.js`, `world/slowplan.js`, `course.js`, `timeofday.js`, `boardstyle.js`, `menuflow.js`, `riderload.js`, `padnav.js`, `rumble.js` and `chatter.js` must not import three.js or touch the DOM. The
tests and the autopilot depend on that.

**One world function.** Physics, meshing and placement all sample `land.js`. Never give
a mesh its own idea of the ground. The world is endless: no global arrays of objects,
everything is generated per cell from a seeded RNG and cached in a `CellCache`.

**Places** (`land.js`: `placeAt`, `trailPlaces`, `PLACE_PERIOD`) are somewhere to arrive at
every 520 m of trail, in a fixed rotation: meadow, mountain, stream, lake, cabin, river
(`PLACE_ORDER`); every second meadow is a great lake, every fourth mountain with the stream after
it a Sidewinder. A place is a small record of numbers that everything reads (`groundHeight`,
`treeDensity`, `waterAt`; riding in deeper than `WADE_DEPTH` is a wipe-out, cause `water`). Rules (long versions: `docs/rules.md`):
- Shape wide things on `offTrail(x, z)` (offset from the trail at the same z), never on
  `nearestTrail` (its nearest point jumps on the inside of a bend).
- A place's influence must end inside its slot (`PLACE_PERIOD` > twice its reach) and fade to
  nothing before it ends, or the ground steps at the boundary.
- Water sits in a basin (bed cut *or filled* to one profile, a rim built up round it). Running
  water crosses on a bridge (`trailBridges`); `surfaceHeight` is what a wheel rides on (ground,
  or deck). Physics uses `surfaceHeight`; meshes use `groundHeight`.
- **The riding surface must never step along the trail.** The board follows the surface
  with a free-falling body, so a step up reads as the ground rising at 100 m/s: a bridge
  5 cm proud of the tread threw riders, and climbing back onto a deck from its side
  launched the board 150 m. Decks ease into the ground at both ends, and `_advance` treats
  any real step as a wall (over `STEP_MAX`) or a kerb.
- A cabin is a place too (levelled pad, clearing, `cabinDistance` footprint, collider `kind = 'cabin'`).
- Places need no downloads; anything that does needs files loads after the title screen and swaps
  in (the timber starts as one-pixel stand-ins, so there is no recompile and no pop).

**Things on the tread have two halves that must agree.** Rocks and root mats are too small
for the terrain mesh (1 m vertices), so they are *not* in `groundHeight()`. `land.js`
owns the list (`trailObstacles`, `obstacleAt`), physics adds `obstacleAt()` on top of the
ground, and `groundcover.js` draws a scanned rock or bark roots on each one. Drops are
part of the trail profile (`rawProfile`, listed by `trailDrops`) and get a log on the lip.
Change a shape in one place only: `land.js`.

**Riding switch is just riding** (the owner: "you should be able to go just as fast backwards. That is just riding switch"). `BoardSim.step` writes its speed laws for the way of travel (`sw = travelSign`) and mirrors them: the same pushback, buzz and nosedive either way. Pinned by `tests/physics.test.mjs`.

**Jumping** is specified in the header of `physics.js` and pinned by `tests/jump.test.mjs`. The
owner: "When i bonk, it should be, hold down jump to preload (the rider goes lower and lower) and then
release jump right as i hit the rock for maximum bonk. If i also push the stick forward right at that
moment I get an extra bonk boost." `input.jump` is the button's held state and the RELEASE is the
jump: held on the ground it charges `sim.preload` (from `PRELOAD_TAP` 0.12 s, full at 0.6 s; the rider
crouches, the board stays), a full charge
makes the launch `PRELOAD_GAIN` 15% bigger. A release on plain ground is a hop; from 0.14 s before
to 0.1 s after the wheel meets a rock or root a bonk (held through: a knock, harsher over 15 mph, a speed wobble glancing over 22: "Consequence" in `physics.js`); at a kicker or drop lip it adds the hop, up to 0.12 s late. The stick past
`KICK_FWD` along the way of travel within `BOOST_WINDOW` 0.15 s of the release boosts a bonk
(`input.kick`; Redwood sends 0). `UP_MAX` caps the jump's own lift; a loaded bonk lands with
`LAND_READY` more tolerance. Pulling the stick back at touchdown sticks a hard landing (`LAND_PULL`). Landing crooked bails ("When i land at an angle i should bail. The faster i am going the less the angle needs to be"): air steering past the takeoff carve twists the nose; over `landAngle(speed)` is cause `sideways`. Details: `docs/features/controls.md`. Motor tests: `sim.obstacles = false`.

**Sign conventions live in one place**, the header of `physics.js`: heading =
`(sin yaw, 0, cos yaw)`, increasing yaw turns *left* as seen from behind, board +X is the
left of the nose, `steer > 0` means turn right relative to the direction of travel,
`travelSign` is -1 riding switch. Steering was shipped mirrored twice by reasoning about
this instead of testing it. Change a sign only together with the tests in
`tests/physics.test.mjs`.

**Shared GLSL has one copy.** Atmosphere (`ATMOSPHERE_GLSL`: noise, sun scatter, canopy
dapple) is in `env.js`; foliage (`SWAY_GLSL`, `PUSH_GLSL`, `LEAF_LIGHT_GLSL`,
`LOD_FADE_GLSL`, `patchLeafLighting`) is in `trees.js`. The tree impostor, the sky and the ground cover
include those, so a mesh and the billboard that replaces it stay identical. Do not paste
a tuned copy into another shader.

**Foliage gives way to the rider.** `PUSH_GLSL` shoves leaf cards, stems, ferns and grass
within about 1.5 m of the board aside (`shared.uRider` / `uWake` / `uRiderDir`, set in `tick()`);
a vertex-shader effect, nothing simulated, solid things do not move.

**Global shader patches.** `installShaderPatches()` rewrites three's fog and light
chunks once, before any material compiles. Every built-in material therefore has a
`vWPos` varying, sun-tinted fog and the shadow-to-dapple fade. Each patch warns in the
console if three's chunk text no longer matches: after a three.js upgrade, read the
console first.

**Material patches use `onBeforeCompile` + a `customProgramCacheKey`.** Without the key
three may reuse a program compiled for a different patch.

**LOD cross-fade** uses one metric everywhere (horizontal distance from the camera to the object's
base) and complementary dither, LOD0 into LOD1 as LOD1 into the impostor: `docs/rules.md`.

**Plants never appear in a wave.** Each plant instance has a rank and its own draw range
(half to all of its layer's), so the ground fills in as you approach; a single shared range made
them sprout a few metres ahead, which the owner called disappointing.

**Pop-in: never hard-cut what shows, and pick shadow casters by where their shadow falls**
(`docs/features/pop-in.md`; measure with `tools/popmeter.cjs`, day AND sunset, Low AND High).

**Sharpness is the last thing given up.** When frames are slow, `adapt.js` walks down a
ladder: the speed edge blur, a little resolution (85%), then shafts, bloom and anti-aliasing
(`Post.setShed`), then resolution to a floor of 70%; it climbs back when frames are fast, and
the rung is remembered per preset (the readout shows it, `high -5`). `tests/adapt.test.mjs`
pins the order. History: `docs/rules.md`.

**Presets need a reload.** `quality.js` values size instance buffers, render targets and
shader text at boot. Switching preset reloads the page by design.

**Game time vs wall time.** `update()` computes `simDt` (0 while paused) and passes it to
everything time-driven. `tick()` advances the sim; `present()` streams the world. The
debug hook `__tf.run()` calls the same two functions, so tests exercise the real loop.

## Features

Each entry: the owner's request, code, test, the rules that must not break, and where the full write-up is. Owner quotes are binding.

### Mountains
A ridge across the route climbed in switchbacks to a lookout. `land.js` `mountain(k)` / `mountainAt`, `structures.js` `buildLookout`; `tests/mountain.test.mjs`.
Must not break: anything "so many metres along the trail" uses `trailAhead(s, dist)` / `trailLength(a, b)`, never `s + dist` (a metre of `s` can be four of trail); the ridge is terraced so the tread lies level across at `MTN_GRADE` (worst 14.3%); no rocks, roots, kickers or drops (`ordinary(s)` 0); check every mountain, not the first.
Details: `docs/features/mountains.md`.

### Sidewinder
The Sierra Sidewinder downhill (the owner: recreate "the best onewheel trail" from its GPX; then "Build it as a separate ride from the menu as well as a spot you come to?"): a two-slot zone of bermed switchbacks that only goes down. `world/sidewinder.js`, `land.js`, `course.js`; `tests/sidewinder.test.mjs`, `tests/sidewinder-course.test.mjs`.
Must not break: it is a mountain's zigzag with other numbers (`SW_G`); the land beyond lies lower by its `fall` (`datum(z)`, z alone); `setCourse` runs before anything samples the land (a change reloads).
Details: `docs/features/sidewinder.md`.

### Great lakes
(the owner, of the small lake: "I didn't feel like it was a lake. I thought it was just a river for a short stretch. Leave that as it is and add a new large lake to go around with the items".) `land.js` `greatLake(k)`, `world/lakeplan.js`, `world/greatlake.js`; `tests/greatlake.test.mjs`.
Must not break: the shore is the trail's own line plus a gap, so the tread is never in the water; its distance field is baked once per lake (`glGrid`), never searched in `groundHeight`; the lake is ONE sheet and `water.js` skips `out.great` cells (they must never overlap); scan every lake.
Details: `docs/features/great-lakes.md`.

### Warning signs and tutorial signs
("when there is a sharp corner add a trail sign so I know to slow down"; tutorial: "add signs at the start of the trail like that to intro the controls and then one by a rock to show how to bonk", "have the signs be much further apart", then "spread out some more"; look: "make the trail signs look like hiking trail signs. Brown and white".) `land.js` `trailBends` / `trailSigns` / `tutorialSigns` / `signCollide`, `world/signs.js`; `tests/signs.test.mjs`.
Must not break: `SIGN_RADIUS` 16.5 m follows the physics constants (the test holds it); left and right are tested by riding, not reasoned; a sign spot slides, it is never dropped.
Details: `docs/features/signs.md`.

### Landmarks
(the owner: "Some more things like a tv tower, etc as well".) `land.js` `trailLandmarks` / `landmarkAt` / `landmarkCollide`, `world/landmarks.js`; `tests/landmarks.test.mjs`.
Must not break: a landmark is a record like a place (pad, clearing, solids); while one is sited no other is (`siting`), and no sited point is within 180 m of another's pad, so build order cannot matter; nothing solid within `LANDMARK_CLEAR` 3 m of the centre line.
Details: `docs/features/landmarks.md`.

### Berms, pump tracks and circuits
(the owner: "Add a pump track section and some berms to ride up on corners", then a closed circuit to lap; berms raised at "a little higher".) `land.js` `trailBerms` / `trailPumps` / `pumpCircuitAt` / `dirtDistance`, `physics.js` bank and `PUMP`; `tests/berms.test.mjs`.
Must not break: berm tables are built on a fixed grid from place records only (never call `bridgeOf` or anything that samples the ground while building); a wall grows over `BERM_RAMP` 9 m (`docs/lessons.md`) or it is a kicker; no berms on a mountain's hairpins; check every zone (`trailPumps(0, 31200)`).
Details: `docs/features/berms-pump-tracks.md`.

### Steep drops
(the owner: "there should be some spots where the other riders come to a stop at and contemplate going forward because the drop is so steep. Always a fun time.") `land.js` `trailSteepDrops` / `steepAhead` / `trailSteepSigns`, `buddy.js` `_ponder`; `tests/steepdrop.test.mjs`.
Must not break: the picker never samples the ground nor calls a landmark function (place records and `smoothBase` only); the face is a smooth curve, never a step; the landing transition must still be falling where a fast rider comes down.
Details: `docs/features/steep-drops.md`.

### Long steeps and rut sections
(the owner: "The steeps you have are ok, but i was thinking of much longer steeps. Like 25 meter long steeps with ruts. Leave the ones you have though. That first one is a good intro one."; then "The long steep is not steep at all. It needs to be really steep and long. The ruts were nice. I would actually add those in some more places and we need to slow through them and they can rock your board sideways if you don't pick the right lines.") 36-52 m at 33-44 % (4 in z 0-31200); rut sections (13). `land.js`, `physics.js` "Ruts", `world/ruts.js`; tests `longsteep`, `ruts`.
Must not break: pickers read place records, `smoothBase`, curvature only (not `ordinary()`, ground, landmarks), never move a short drop; rut physics only where `_g.r > 0`; under `RUT_SAFE` (8 mph) no kick; followers ride ruts at `V_RUT`, friends never bail.
Details: `docs/features/long-steeps.md`.

### Trail skills features
(the owner: "Should add the occasional mountain bike obstacle near the side of the trail. Seesaw, balance beam, etc. they are fun on onewheels too."; then "Put the mountain bike skill things right in the middle of the path actually because they are hard to see.") `world/skillplan.js`, `world/skills.js`; `tests/skills.test.mjs`.
Must not break: each stands ON the centre line (the trail within its `wander`; no rock, ledge or kicker); its surface never steps (but a drop's end, down); friends ride round it (`buddy.js` `SKIRT`); the seesaw has no state; no top-level value across the `land.js` / `skillplan.js` cycle.
Details: `docs/features/skills.md`.

### Trail traffic
(the owner: "Add mountain bikers randomly on the trail both coming and going. And then have other onewheelers just sending it full throttle on the track and hooting and hollering as they go by us. Both coming at us and passing us sometimes."; "Add hikers as well"; "the hikers and what not should be right on the edge of the trail".) `world/passersby.js` (logic), `world/folk.js`, `world/traffic.js`; `tests/passersby.test.mjs`, `tests/chatter.test.mjs`.
Must not break: never solid, never in the way; lanes at the tread's edge, oncoming and overtaking on the player's LEFT; shouts go through `chatter.js` (one speaker at a time) from the `SHOUTS` / `LINES` text the recordings were made from.
Details: `docs/features/traffic.md`.

### Friends
Up to two riders on real `BoardSim`s (decision above; the owner: "the other riders match my speed too well. If I slow down they should not slow right down. Fine for them to get ahead of me and then realize it and slow a bit for me to catch up. Or get way ahead and pull over and wait for slow poke ... and have a comment about it", "the other riders should just slow a bit here and there to let me get in front", "Don't let riders clip through each other"). `rider/buddy.js` (lead, pace, wait, yield, ponder, pit, chase), `rider/friends.js`; `tests/buddy.test.mjs`.
Must not break: distances to people are metres on the ground / of trail (`trailLength`), never `s`; riders are solid (`separate`, `RIDER_SPACE` 1.25 m, the player never moved); go to the fallen body (`rider.root.position`), not the board; check the four-place friends screenshot before changing leads, sides or the lift.
Details: `docs/features/friends.md`.

### Voices
Recorded speech, one mp3 sprite per speaker (decision above; the owner: "Rootbeer has a catch phrase. 'I am Rootbeer...Rootbeer Float. Get it?'", "All the hikers and what not should have their lines recorded"; the Trooper and the Mannequin swapped voices: "I feel the mannequin voice and the trooper voices are reversed"). `chatter.js`, `audio.js` `Sound.say`, `hud.say`, `tools/voices.mjs`, the `voices` skill; `tests/chatter.test.mjs`.
Must not break: lines change in `tools/voices.mjs` (or `SHOUTS` / `LINES` in `passersby.js`), never by hand in `voices.json`; one speaker at a time, priorities and cooldowns keep it sparse (the grit must not be buried); a character without a `voices.json` entry is silent.
Details: `docs/features/voices.md`; recording log `docs/voices.md`.

### Wildlife
(the owner: "Add some animals. Deer, a bear, squirrels, etc.") `world/fauna.js` (logic), `world/critters.js`, `world/wildlife.js`; `tests/fauna.test.mjs`.
Must not break: not colliders, never in the way; `blocked(x, z)` is the ONE predicate for where nobody is put (add a landmark's footprint there and nowhere else); animals mind the player (`riders[0]`), not the nearest rider; changing `SEED`, `minOff` / `maxOff` or `WHO` moves everybody: look at the start again.
Details: `docs/features/wildlife.md`.

### Pop-in
(the owner: "there is too much pop in, especially from shadows. Thoughts on how to fix that? Maybe a little less foilage/flowers and trees?") `tools/popmeter.cjs`, `forest.js` (caster rule, LOD0/LOD1 fade), `trees.js` (`uFadeIn`, `uShadowCap`, `uEye`), `env.js` `shadowPlan`, `util.js` `castsInto`; `tests/shadowcast.test.mjs`.
Must not break: casters are picked by where their shadow falls (up-sun), and enter beyond the end of the shadow-to-dapple fade; no hard LOD swap; the light stands far enough up-sun for every caster (`sunDistance`). No density was thinned for it.
Details: `docs/features/pop-in.md`.

### Title screen steps
(the owner: "We need to rethink the selection process here. I am fine with it being the rider selection step, the friends selection step, the ride settings step and then Let's Ride!") `src/menuflow.js`, `index.html`, `main.js` `goStep`; `tests/menuflow.test.mjs`.
Must not break: no scrolling at 390 x 664, 844 x 390, 874 x 292; 44 px targets; returning players open on step 4; paused, Resume on every step.
Details: `docs/features/menu.md`.

### Brush runs
(the owner: "We should have a section of trail that runs through bushes that are chest high. This happens. A longish section too so we feel lost in it. Hard to tell what is coming up and not a lot of room for error. Can just be smooth sailing through it through, no logs or rocks.") 200 to 300 m of trail between walls of bushes 1.2 to 1.6 m tall, leaves from 0.95 m off the centre line. `world/brushplan.js`, `forest.js` `_brushRun`, `physics.js` `BRUSH_*`; `tests/brush.test.mjs`.
Must not break: the picker never samples the ground (a run holds the tread through `ordinary`); skills, posts, animals and traffic keep off it in their own files; within 0.7 m of the centre line it costs nothing.
Details: `docs/features/brush.md`.

### Slow areas: boulder gardens, trail splits, fords
(the owner: "Need more areas to force a slowdown. Some stream crossings with large flat rocks to go over. Some sections with boulders to work around, etc. trail splits but each side is only half as wide.") Boulder gardens (a weaving corridor 1.1 m wide between solid boulders), splits (two 0.8 m paths round an island), fords (every stream: a shallow riffle with stepping slabs; rivers keep bridges). `world/slowplan.js`, `land.js` (`out.t`, the riffle), `physics.js` (`BOULDERS`, `slabAt`, `ISLAND_DRAG`, `slowSpeed`, `laneOffset`), `groundcover.js`, `signs.js`; `tests/slowareas.test.mjs`.
Must not break: pickers read records only (like brush); `out.d` stays the true offset, `out.t` is tread distance; anything that puts a body on the trail goes through `trailLane` (centre line is a boulder or an island there); followers' left path is `pick` +1 (tested by riding).
Details: `docs/features/slowareas.md`.

### The ambulance
(the owner: "If you crash from a 30mph+ nosedive there should be an ambulance and the ride is over.") `src/ambulance.js`, `world/rescue.js`, `rideover.js`, `audio.js` `siren`, `main.js` state `'over'`; `tests/ambulance.test.mjs`.
Must not break: only `nosedive` at |v| >= `AMBULANCE_V` (30 mph, the speed as the nose drops), or a fall that empties the health meter, sends it; other falls get up as before; `respawn()` refuses while `ambulance.holds`; it is stepped in `tick()` (so `__tf.ambulance.send()` + `__tf.run` play it out), is not solid, and costs nothing until sent.
Details: `docs/features/ambulance.md`.

### Health
(the owner: "And i think we have a "health" meter. The more you fall the more damage you take. Falls at different speeds take more damage. And then the ambulance carts you off when you run out.") 100 per ride; a fall costs `damageFor(cause, speed)` (15 mph 18, 20 mph 24; a hard landing by its impact); healing ours: 1 per 15 s riding, from 15 s after a fall. `src/health.js`, `hud.js` meter, `main.js` `onCrash`; `tests/health.test.mjs`.
Must not break: damage only in `onCrash`, the player's, while riding with no ambulance (the same gate as the dispatch: 0 always sends it, as reason `'health'`); a 30 mph+ nosedive is 100; whole points; 5 to 7 falls at 15 to 20 mph (the test); reset on a new ride, not on Resume; `?health=off`.
Details: `docs/features/health.md`.

### Time of day
(the owner: "The ride should be at sunset time too".) Day (default, unchanged) or Sunset. `src/timeofday.js`, `env.js`, `post.js`; `tests/timeofday.test.mjs`.
Must not break: the light is baked into shader text at boot, so a change reloads like a preset; judge the palette with post on (sky values are linear and dark on purpose).
Details: `docs/features/time-of-day.md`.

### Controller
(the owner: "Make sure you can use a controller from the opening menu all the way through the game with haptic feedback".) Menus: a focus ring the D-pad / left stick / arrow keys move (A select, B back, LB RB steps, Y Workshop, Start ride); Redwood speed on the D-pad; rumble for events. `padnav.js`, `padui.js`, `rumble.js`, `input.js`; `tests/padnav.test.mjs`, `tests/rumble.test.mjs`, `tests/input.test.mjs`.
Must not break: riding sticks unchanged (the right stick looks round only in the Workshop); every send is short and `stop()` runs on pause, crash end, disconnect, a hidden page; no rumble while cruising; the menus still fit with the hint bar.
Details: `docs/features/controller.md`.

### Riding-straight motion
(the owner: "The riders need a bit of animation when they are riding straight. If they are turning it is ok, but when i have a straight line we are all so stiff. Just a little bending of the knees and raising and lowering a bit of the elbows would work. Maybe even a head turn back towards the camera as if they were checking what is behind them. Like i do.") `rider/idle.js`; `tests/idle.test.mjs`.
Must not break: visual only; hips only drop; off in turns, air, falls, preload.
Details: `docs/features/rider-motion.md`.

## Performance budgets and three.js (measured in software, not on a GPU)

Per-feature costs, the latest whole frame, what blows the budget fastest and how to measure: `docs/measurements.md`.

## What the three.js documentation says that matters here

threejs.org is not reachable here: read `node_modules/three` (our version) and `docs/threejs.md` before
touching shadows, instancing or materials.

## Publishing targets

- **claude.ai artifact** (what the owner plays while working):
  https://claude.ai/artifact/SiWtMoF7RhGQQYa3fYfs9R. It only serves certain file types:
  no `.glb` (rider characters ship as `.glb.wasm`), which is why geometry is JSON.
- **GitHub Pages**: `.github/workflows/pages.yml` deploys every push to `main`:
  https://thescootai.github.io/Onewheel/ (Pages source "GitHub Actions"; the load-failure screens: `docs/gotchas.md`).

## Gotchas learned the hard way

- **Stale builds.** Output file names are stable (`assets/app.js`), and GitHub Pages lets a
  browser reuse a file for ten minutes, so after a deploy the owner kept getting the old
  game. `vite.config.js` appends `?v=<hash of the bundle>` to the entry script, and the
  title screen shows `build <short commit>` (`__BUILD__`). Commit before building, quote
  that id when you hand over a link, and ask for it when the owner reports that a change
  "is not there". Other assets keep plain names: without the service worker a
  regenerated texture can be stale for up to ten minutes (the worker revalidates misses).
- **Load order is a feature.** Tree photos, ground textures and **the characters** (the
  player's and the friends') block the title screen: the owner said "the characters need to all
  be loaded before it starts. It is weird without them", so `main.js` awaits `riderDone` and
  `friendsDone` (no time limit; a character that fails is a warning and the mannequin) before the
  first frame. A switch on the title screen (the owner: "The characters take to long to load when
  switching. Need to have a placeholder that goes there or something else") shows the mannequin in
  the character's colour at once; Ride waits ("Loading riders") for the current picks only; the rest
  are prefetched (`riderload.js`, `docs/features/rider-loading.md`). The scanned props and the
  voices still arrive while the menu is up (`propsDone`; with `?frames=N` boot also waits for
  them so screenshots show the whole scene). Low and Medium load `ground/lite/` instead of
  `ground/` (`quality.ground`). Re-measure throttled before adding to the blocking set
  (`docs/gotchas.md`).
- **The service worker keeps the files on the phone** (`public/sw.js`, `src/offline.js`; `?nosw` turns
  it off). **Publishing the artifact must always send `sw-manifest.json`** (and `sw.js` when it
  changed): a stale manifest there would keep serving the old files. Details: `docs/gotchas.md`.
- **Never put a time limit on a download.** The boot once gave up on tree textures after 30 s
  and the GitHub page died on a phone. `texturesReady()` waits as long as files are arriving and
  fails only when `downloads.idle` is true and something is missing. Test loading changes with a
  throttled connection (CDP `Network.emulateNetworkConditions`), not just on localhost.
- three r187: `PCFSoftShadowMap` is deprecated (use `PCFShadowMap`); use `THREE.Timer`, not `THREE.Clock`.
- More (ez-tree's imports and leaf PNGs, Node's `fetch`, asset hosts, `playwright`, terrain arrays, `prune()`): `docs/gotchas.md`.
- Instanced meshes manage their own culled `count` (`frustumCulled = false`): `docs/gotchas.md`, `tools/cullcheck.cjs`.
- Title-screen picks are bound by their data attribute only (`button[data-q]`, `[data-r]`, `[data-f]`, ...): bound to
  every button, the preset handler saved "undefined" and reloaded the page whenever FPS was tapped.
