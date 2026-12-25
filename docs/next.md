# Next up (read this first in a new session)

The owner's open to-do and the questions still waiting on an answer, as of 2026-12-12 (branch `gamefeel` at 2eb65e5,
after the destinations, popfar, memwins, shorebends, decisions, cleanup and rerecord merges). Each item says **who
decides** and **the default if nobody answers**: until the owner says otherwise, the default is what the game does now.
Delete an item when it is done or answered, and record an answer word for word in `docs/features/decisions.md` (and the
feature's CLAUDE.md entry) the way the 2026-12-12 answers were.

Answered or built since the 2026-12-12 audit, so not listed: Cartoon / Pixar in the mushroom grove (No), the quick-stop
slam locks steering (Yes), a fall costs points (Yes), picking the mushroom checkpoint by hand stays (Yes), bent lake
shores, no fender on any onewheel, Suno takes re-recorded in ElevenLabs, the gummy bears lines (burritos now), menus on a
TV (`--ui-scale`), 44 px Workshop swatches (except at 874 x 292, below), memory wins (`memwins.js`), small plants fading in
further out (`popfar`), the destination side trails (`destplan.js`, `destinations.js`) and spreading the finds out.

## Open owner questions (the assistant's default stands until answered)

| # | What | The owner's words / where it came from | Default if unanswered | Who decides | Where it would go |
| --- | --- | --- | --- | --- | --- |
| 1 | **A full day / night cycle, night riding** | "could the engine handle the sun passing through a full day night cycle....The boards have lights and we use head lamps....so we COULD ride at night" (12-01), then "Ok, just wait....we can try it later" | Not started: Day and Sunset only. Deferred by the owner; ask before starting (the light is baked into shader text at boot, and Original's shader must stay byte for byte: `time-of-day.md`) | owner (deferred) | `timeofday.js`, `env.js`, `post.js`, `board.js` headlight, head lamps |
| 2 | **An Urban setting as another game mode** | "a whole Urban setting that would be a different game mode" (12-03); a design doc was offered, no answer | Not started. It conflicts with "Remove the option for endless ride and sidewinder.  It is always endless trail", so it needs the owner's go-ahead first | owner | `course.js`, `styles.js`, `memory-budget.md` (stream, use, drop) |
| 3 | **Cap drawn pixels at about 1080p on a big screen** (for the TV's 30 fps) | asked twice, no answer | No cap beyond each preset's `maxPixelRatio` (`quality.js`): "Sharpness is the last thing given up" (`docs/rules.md`) | owner | `quality.js` / `adapt.js` pixel ratio |
| 4 | **No trailing periods on short messages** | "Don't put periods after messages like Trail," (12-06); the assistant could not find the message and asked which screen, or whether to strip all of them | Unchanged: no message was changed. Ask which screen if it comes up again | owner | `hud.js` toasts, `index.html` loading text, `tutorial.js` |
| 5 | **The trail editor in the published site** | the owner hit a stale local checkout twice; "I just consider this a prototype that we may not keep so i do not want to screw anything up on the main game" | `/editor/` runs from `npm run dev` only (`editor.md` "Production build": dev-server only; `vite.config.js` builds `index.html` alone). The game never imports `editor/` either way | owner | `vite.config.js`, `tools/ship.mjs`, Pages workflow |
| 6 | **Ease the first side trail** if it is too hard by hand | `side-trails.md` "Open questions for the owner" (too easy or too hard; a timed segment of its own; a "Start at: Side trail" checkpoint; friends following onto it) | As built: the first side trail (z 872 to 1024) keeps its grade and bends; the friends ride round; no segment, no checkpoint of its own. If too hard: ease the grade 28 to 46 m along, or open the 4 m bend 40 m along | owner | `world/sidetrailplan.js` (`tests/sidetrail.test.mjs`, hashes) |
| 7 | **Controller offers** after "Any push left or right, regardless of angle should be the same" (12-05): (a) Workshop sensitivity steps also change the full-stick turn rate; (b) the left stick has the same sideways leak into lean; (c) the touch right stick does not have the angle rule (`steerAxis` is the gamepad's only) | offered, unanswered | (a) sensitivity shapes the curve only, full stick unchanged; (b) left stick unchanged; (c) touch unchanged. One stick mapping for gamepad and touch stays the rule | owner | `input.js` `_sticks` / `steerAxis`, `controls.js`, `workshop.js` |
| 8 | **Redwood and the drop-off fall** ("If you go off an obstacle without pressing jump you should fall", 12-05) | offered: does Redwood keep it? Split beams sit on the 0.25 m line (0.2 makes everything fall, 0.3 almost nothing) | Redwood keeps the drop-off fall and the side bail (`skills.md`; `applyControls` changes neither). `DROP_FALL_H` stays 0.25 m. (Precedent the other way: "No rock wobble on redwood.") | owner | `physics.js` drop-off, `skillplan.js` `splitBeams` |
| 9 | **Menu music: an owner listen** | "Add some menu music" (12-05); built (`menumusic.js`, ElevenLabs), never heard by the assistant (no speakers here); regenerating was offered | Keep `music/menu.mp3` as it is; regenerate (ElevenLabs only) only if the owner asks | owner | `menumusic.js`, `public/assets/music/` (`menu-music.md`) |
| 10 | **Rootbeer and HowLau likeness extras** | `rootbeer.md`, `characters.md`; Rootbeer has no beard since 2026-12-10 ("No beard", `rootbeer.md`) | As they are. Left if the owner asks: Rootbeer: square-framed sunglasses instead of the wrap-around band, real logos on the pads and helmet stickers, a tanned skin tone, a face shaped like his. HowLau: a likeness face, the real crest and helmet emblem, the open-zip V collar, pad logos. **Needs the owner's photos again** (not in the repo: public repo, likenesses) | owner (and photos) | `tools/rider_rootbeer.mjs`, `tools/rider_howlau.mjs`, Blender (`docs/blender.md`) |
| 11 | **Style change arriving from the horizon** | "I was hoping the transition would be like you see the different style coming in the horizon and then you cross over into it" (12-02) | Not verified for the mushroom trip's Low-poly band; the world-position front exists only on the unmerged `style-front` branch, with the rejected Journey style ("I don't think we will go with the Journey branch"). Nothing to do unless the owner asks for it on the trip | owner | `env.js` `tripLook`, `world/tripplan.js` |
| 12 | **Workshop swatches at 874 x 292** | the 44 px swatches were built (cleanup) except at the smallest landscape height | There the hit area is 44 wide and 40 tall (real 44 x 44 does not fit at 292 px of height without scrolling: `workshop.md`); the assistant asked the owner to say if they are hard to hit | assistant, owner can overrule | `workshop.js`, `index.html` |
| 13 | **Hill 13 a little less steep?** | "It could also just be a bit to steep, but want to check the first two things first" (12-12, after the tail-drag loosening) | Hill 13 keeps the owner's editor numbers (plunge 0.76). If still too hard after riding the loosened tail: `HILL_LIST[0].shape.plunge` 0.66, nothing else (`grand-hills.md` "Proposal, not applied") | owner | `world/land.js` `HILL_LIST` |
| 14 | **The ring world: keep it, and where?** | "What if at some point you come to a place where it is like you are on a ring world like in halo?", then "Lets do it!" to a quick test in the real game (12-25) | Only on a ride that picks Start at "Ring world" (`ringworld.md`); an ordinary ride never comes to it. If kept: a place of its own without the power line, its own land under the ring's foot | owner | `ringplan.js` |

### Older open questions (Nov 30 to Dec 3; not re-asked since)

Each default is "stays as it is" unless written otherwise. Who decides: the owner.

- Bridges on some streams, or every stream a ford? (Default: streams are forded; long bridges are their own place.)
- A per-effect FPS toggle list in the pause menu. (Default: none; the FPS readout and the presets only.)
- The sign-collision speed floor (7.2 mph) and forest openness (`?crowd=0.55`). (Default: as they are.)
- Longer wave sites. (Default: as they are.)
- Braking on a long steep: braking to a stop on one now throws you; steady braking holds about 8 mph and scrapes;
  committing lands you at 19 to 28 mph in the ruts at the bottom, which throws you (`rutRide`). (`tail-drag.md`
  "Open questions". Default: as built.)
- A short bridge's stub posts: solid for the body or not (`body-collision.md`, "Not added, on purpose"). (Default: not.)
- The settings step overlapping at about 666 x 306, and the controller card's hint bar. (Default: as they are.)
- A metric-neutral "25 mph" in the tutorial's closing line. (Default: mph.)
- "Make long steeps more frequent": the owner asked "Are there 10 long steeps?" / "I can select 10"; no decision recorded.
  (Default: the count as it is.)
- Raise `BUMP_GAP`; swap the D-pad up / down direction; bigger playground rocks. (Default: as they are.)
- One `steepScrape` line per rider (all but Gent's) says "Commit" during the scrape; move it to a drop-in shout if that
  is the line the owner hears at the wrong time (`tail-drag.md`). (Default: as recorded.)
- Editor plan questions: `docs/features/editor-plan.md` "Open questions for the owner".

## Parked or noted (no action unless the owner brings it up)

- **A lighter riding board** ("I was thinking the 7900 triangle board version in the workshop and a lesser one when riding
  to save there.  Ha!  But ok."): the riding board is 7,240 triangles, the Workshop has the hero board (`board-model.md`).
  The owner accepted it.
- **Points extras**: "Skip the achievements for now.  Skip the lore." (12-12). Parked by the owner (`stoke.md`).
- **Better models through Unreal, Metahuman or Seedream** ("Just asking right now"; "Metahuman is not available on the
  Mac"; "Forget seedance"). Parked by the owner.
- **Valley plants**: "Waiting for him to release his trees!" (12-01). Waiting on an outside release; no written licence
  found (`valley-cards.md`).
- **The quick stop on hill 13**: the quick stop stops on the face and the tail throws you later (pinned in
  `tests/stepoff.test.mjs`), against "the quick stop never falls" (`step-off.md`). Left as it is.
- **"Pushes" drawing in** ("There are a lot of pushes that I can see drawing in and it makes me a bit nautious.  they
  need to come in further out"): read as pop-in and built as `popfar`; the assistant also asked whether the owner meant
  foliage pushing aside (`PUSH_GLSL`). No answer: if it is still felt, ask.
- **Zero-impact landings**: a rare landing defect in `BoardSim`, queued as a suggested task. Not fixed.
- **Unmerged branches** the owner rejected or that belong to other sessions: `calm-journey`, `style-front` (Journey;
  Ink and wash), `origin/claude/redwood-shores` (a third ride: conflicts with "always endless trail"),
  `origin/claude/vr-diorama`. Do not merge without asking.

## Working on the riders (how, when item 10 comes up)

- Blender: start it with `bash tools/blender_up.sh` (it needs `blender xvfb python3-numpy python3-requests` and `uv`; if
  the container was rebuilt, install them first: lines in `docs/blender.md`, with what bit the first time). Scripted
  `blender -b` also works without the MCP.
- Budget: the owner allows a little extra for character models ("If there is one thing to up the budget on slightly i
  would say it is the character models if need be"); keep the rider rig and the `.glb` -> `.glb.wasm` pipeline
  (`tools/build_riders.mjs`); check from the chase camera, the back, the riding pose and the ragdoll.
- The cloud has no GPU and the installs vanish with the container.

## Look at later (owner, 2026-12-12: "Just keep in mind to look at later for now")

- **Forest upgrade idea: TreeGen Studio / `ProcThreeTree`** (https://github.com/SamG-Coder/ProcThreeTree, editor https://samg-coder.github.io/ProcThreeTree/, MIT per the author's thread https://twitter-thread.com/t/2131571758138605893 by @SamGCoder). Procedural plants for Three.js: 561 presets in the README (the thread says 131 species), regional/biome tags, Mobile / Game / Balanced / Close-up detail levels, two-triangle impostors for distant trees, exported GLBs, trunk collision capsules, optional wind rigs. Only the README was read; nothing was run or measured.
  - Possible plan: use it offline as a baking tool (like `tools/bake_valley_cards.mjs`), not a runtime dependency: bake 6 to 10 species at the Mobile / Game LODs plus impostors, compare triangles, draw calls and look against the current trees on the phone preset, behind a switch, replace nothing until the owner has seen it.
  - Watch: it may only suit the Original style; the iPad memory budget; our collider layout is pinned by tests (keep our own colliders); do it after the pop-in work (`popfar`) since both touch the forest code.
