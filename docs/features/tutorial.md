# Learn to ride (the tutorial)

**Also on the art style page** (the owner: "Put the tutorial on the art style screen"; "It always takes place in default art style"): a
second, smaller button, **Learn to ride** (`#launchLearn`, under Let's Float!). It picks Original whatever tile is lit, saves no
style, and adds `?tutorial=1` to the address (`history.replaceState`) before the game loads. `pickStyle` returns Original for any
`?tutorial=1` address, so the Ride step's row is Original too. `tests/styles.test.mjs`.

The owner: "Should we make a tutorial level to teach people about the Onewheel and the controls and pushback and how to bonk?  Could even have it be a bit funny about having a friend help you get on the board to get started?  Could take place in an empty area with just a few rocks to bonk?"

Then: "Use Michelle and Pixie.  For the Pushback we would just need them to go forward as fast as they can until the feel the vibration, pause the game and explain it to them, then have them continue until they bail?  Could teach them to look behind and taunt as well."

Then (2026-12-03): "I was thinking it was just michelle and pixie, no rootbeer.  Michelle just is there to hold pixies hand to get her started.  She should be to the right of the board and holding both her hands to get her started."

Then (2026-12-03): "The tutorial was suppose to take place in a big empty area with just a few rocks to learn to bonk.  No trail.  A whole new area just for the tutorial"

Then (2026-12-04): "for the bonk tutorial don't do the two quick rocks in a row, I had no idea what i was doing wrong.  Just do one rock at the first pole and one at the second pole to repeat.  On the explaination of nosedive, make the nosedive word in all caps.  Maybe less text in the explaination as that is a bit much.  I would start them facing away from the sun as it is a bit hard to see.  When they say ride the trail you should still be Pixie and michelle and then add rootbeer as a friend.  and that first ride should be in the daytime not sunset.  Add another part of the tutorial to explain how hitting a rock, log etc at speed will cause a wobble and how to stop it."

So (2026-12-04): one rock at each of the first two marker posts (bonk 2 is bonk 1 again, at the next pole), the pushback
card in two short lines with NOSEDIVE in capitals, the lesson's line turned round to run away from the sun, Ride the
trail as Pixie with Michelle and Rootbeer by day, and a new step 5, **Speed wobble**, over a log. See "The speed wobble
step" and "Ride the trail" below.

Then (2026-12-04): "I would just do the tutorial with the day time settings."

Then (2026-12-04): "At the end of the Tutorial Have Michelle tell Pixie she is ready to hit the trails but to take it SLOW to start.  And then maybe ask it she wants Redwood or Skyline mode before heading to the trail"

So (2026-12-04): the lesson is always by day (`timeofday.js` `pickTime` returns Day for any `?tutorial=1` address, as
`pickStyle` returns Original), and the saved `tf-time` is left as it is. The finish card is Michelle's two lines
(take it SLOW, then Redwood or Skyline?) with **Redwood (Easy)** and **Skyline (Advanced)** in place of Ride the trail:
either one rides the trail at once in that control mode, and saves it as the player's mode. See "The finish card" below.

A short lesson in seven steps. The player rides Pixie and Michelle teaches. Michelle speaks through a strip and the
cards (Pixie, the player, has one line of her own: "For science!"), and since 2026-12-04 out loud too: see "Voices"
(the finish card's line too, since the same day).

## Why (docpass, 2026-12-12: the owner's intent, what was tried, the reasons for the numbers)

- **The owner's intent**: "Should we make a tutorial level to teach people about the Onewheel and the controls and pushback and how to bonk?  Could even have it be a bit funny about having a friend help you get on the board to get started?  Could take place in an empty area with just a few rocks to bonk?" then "Use Michelle and Pixie.  For the Pushback we would just need them to go forward as fast as they can until the feel the vibration, pause the game and explain it to them, then have them continue until they bail?  Could teach them to look behind and taunt as well."
- **Tried and changed** (each by the owner): Rootbeer out ("I was thinking it was just michelle and pixie, no rootbeer.  Michelle just is there to hold pixies hand to get her started.  She should be to the right of the board and holding both her hands to get her started."); its own empty field, no trail ("The tutorial was suppose to take place in a big empty area with just a few rocks to learn to bonk.  No trail.  A whole new area just for the tutorial"); one rock per pole, less text, facing away from the sun, a wobble step ("for the bonk tutorial don't do the two quick rocks in a row, I had no idea what i was doing wrong.  Just do one rock at the first pole and one at the second pole to repeat.  On the explaination of nosedive, make the nosedive word in all caps.  Maybe less text in the explaination as that is a bit much.  I would start them facing away from the sun as it is a bit hard to see.  When they say ride the trail you should still be Pixie and michelle and then add rootbeer as a friend.  and that first ride should be in the daytime not sunset.  Add another part of the tutorial to explain how hitting a rock, log etc at speed will cause a wobble and how to stop it."); Day only ("I would just do the tutorial with the day time settings."); the mode picked at the end ("At the end of the Tutorial Have Michelle tell Pixie she is ready to hit the trails but to take it SLOW to start.  And then maybe ask it she wants Redwood or Skyline mode before heading to the trail"); the playground's layout ("start pixie after the skill items so she can warm up more.  remove every other pole so they are spaced more.  And make the whole middle just dirt, no flowers or grass with some rocks, logs, skill items, etc.  For this tip, make the bold text just be: Play around in the skill park to get the hang of the controls.  Go ahead and record that line that is there for Michelle as well.", "I wanted the trail around in a circle like you had it, but in the middle make it the darker dirt or green grass with no flowers or grass objects, just totally flat").
- **Rules**: no field means the world is untouched; no records; never forced; always the default art style.

## How you get there

- The **Tutorial · Learn to ride** row on the Ride step's summary (`#learnBtn`, `index.html`). It reloads
  the page with `?tutorial=1`, and the ride starts at once: there is no title screen first.
- `?tutorial=1` by hand. It is ignored with `?course=sidewinder` or `?section=`.
- Nobody is ever sent there. A new player opens on the title screen as before.

The prompt strip is in the TOP LEFT, under the battery / TOP readout, with one **Skip** button and no Exit (the owner, of the strip across the bottom covering the field: "The text is in the way.  Try putting it in the top left corner instep and no need for the exit button, just have a skip button."). Leaving is the pause card's **Exit tutorial** (Pause button, P, Esc, Start). Leaving, by the pause card's **Exit tutorial** or the finish card's **Redwood** / **Skyline** /
**Back to the menu**, reloads without `?tutorial` (`leaveTutorial` in `main.js`):

- **Ride the trail** (the finish card's **Redwood (Easy)** or **Skyline (Advanced)**) sets `tf-autoride` in sessionStorage
  to `tutorialRide(mode)` as JSON (`tutorial.js`: `TUTORIAL_RIDE`, rider Pixie, friends Michelle and Rootbeer, time Day,
  plus `controls`: `'redwood'` or `'skyline'`). The control mode is the player's own choice, so `leaveTutorial` also
  saves it as `tf-controls` (the next game starts in it too), and `main.js` applies the payload's `controls` for that
  page load whatever is saved (`RIDE_MODES`). The reload drops `?controls=` and `?time=` from the address, so that
  ride's own picks win. It is read once at boot and removed (`main.js` `AUTORIDE`, before the
  characters load: `firstRider`, `friendNames`), and that boot starts a ride straight away. The time is read earlier,
  by `timeofday.js` `pickTime` (`autoRide()`), because the light is baked into shader text when that module loads:
  `?time=` first, then the one-time ride's time, then the saved `tf-time`. Nothing else is saved: `tf-rider-pick`,
  `tf-friends` and `tf-time` stay as they were, and the next page load (a reload, Back to the menu) has the saved
  picks again. A `tf-autoride` of `'1'` (an older page) still starts a ride, with the saved picks.
- **Do it again** restarts the lesson without a reload.

## The place: a field of its own

The owner first asked for "an empty area with just a few rocks to bonk", and the first version ran on the first
great lake's shore, on the endless trail, with trees round its start. Then: "The tutorial was suppose to take place
in a big empty area with just a few rocks to learn to bonk.  No trail.  A whole new area just for the tutorial".

So the tutorial has a field of its own, `TUT.FIELD` (`src/tutorial.js`), laid only for `?tutorial=1` by `land.js`
`setTutorialField` (`main.js` at boot, before anything samples the world, as a section is):

- **Where.** Centred at world x -1429, z 5750, about 1.4 km to the side of the trail (1 km from it at the field's
  nearest edge, 380 m out). Past 130 m from the trail `nearestTrail` reads `s = z`, so everything keyed on the trail
  parameter is read at the field's z: the spot was picked (at 1 m steps) where no brush run, slow area, split, rut,
  berm, deck or mountain is at any of those z, and `tests/tutorial.test.mjs` pins it.
- **The floor.** Dead level out to `flat` (220 m from the middle): 1 m under the lowest of the land within `out`
  (380 m). From 220 m the ground rises back into the land's own as a basin (`smoothstep` from 220 to 380 m), at most a
  30% grade where a rider can go, and no step anywhere. The floor rides as firm as the tread (`surfaceHeight`'s `t`):
  on grass a full lean tops out at 22 mph, under the buzz, and the pushback step could not be done.
- **Nothing on it.** No trees out to `trees[0]` (240 m; the forest whole again by 330 m: `treeDensity`, and
  `forest.js` plants no understory there either, `tutorialFieldCover`). `groundcover.js` lays only short grass cards
  (`FIELD_GRASS`: 0.45 of the meadow's height) and flowers on it: no stones, stumps, logs, branches, ferns or big
  grass clumps, so nothing to trip on, and bare ground within 6 m of each lesson rock so the rocks read. Traffic, sign
  posts and wildlife are switched off as before; there is no trail, so no signs, berms or ruts to see.
- **The rocks.** Two, the trail's own kind (`makeObstacle`'s dome, `SECTION_BUILDS.rock` at its biggest, size 0.6: 0.18 m high, 0.76 m across),
  on the line at m 80 and 101, one at each of the first two marker posts. They are in `obstacleAt` and `trailObstacles` (their `s` is their z, the trail
  parameter's meaning out there) and drawn by `groundcover.js` as every rock on the tread is.
- **The log** (step 5): a root mat right across the line at m 160 (`TUT.LOG`; `SECTION_BUILDS.root`, 0.08 m high,
  1.9 m across, the trail's "log"), laid by `setTutorialField` from a `{ kind: 'root' }` entry, its shape the trail's
  own (`obstacleAt`: `1 - w^4` across), drawn by `groundcover.js` as every root mat.
- **Marker posts** (a look only): the rocks are small, so beside each rock and the log (m 80, 101 and 160,
  `TUT.MARKERS`) stands a trail-marker post 1.5 m to the line's left (Michelle rides on its right): orange and white
  stripes, 1.8 m tall, 0.08 m wide, a small orange flag. One merged mesh built once by `groundcover.js` `fieldMarkers`
  (one draw call, nothing in any other ride), no collider. Its flag points toward the line. From `BONK_FROM` (15 m short) its flag shows above Pixie's
  head in the chase camera; from `START` (76 m) it is a dot.
- **The world outside it is the world.** With no field every `land.js` export is the section's (and so the base
  world's) own, byte for byte; with it, outside `out` too. The `base*` exports the pickers read never see it.
  Tested both ways, and `tests/sections.test.mjs`'s world hashes are unchanged.

**The lesson's line** runs straight across the field in **-z** at x = -1429 (`TUT.YAW` = pi), away from the sun: the
sun's azimuth is 28 degrees by day and 25 at sunset, measured from +z toward +x (`env.js` `sunDir`), so riding -z
puts it behind the rider and a little to the right (the owner: "I would start them facing away from the sun as it is
a bit hard to see"; until 2026-12-04 the line ran +z, into it). Positions are metres along it from `TUT.T0` (world z
5925, counted toward -z), `tutorialAt(m)` stands a board there facing along it (yaw pi; `BoardSim.reset(s, at)`: a
world stand, for a field with no trail), and `tutorialPlace(x, z, out, yaw)` reads back `m`, `lat` (off the line, +
to its left: board +X), `r` (from the field's middle) and, given a yaw, `head` (1 facing along it). The line stays on
a world axis (the direction is rounded), so the trail parameter out there is still z. The field itself (its middle,
its z range) did not move. The riders steer freely; the lesson's checks need no path:

| | m | what |
| --- | --- | --- |
| `START` | 4 | stood beside the board; steps 1 to 3 start again here after a fall |
| `MARK` | 44 | beat 2 ends after `MARK - START` metres ridden (any way: `sim.distance`), steered both ways |
| `BONK_FROM` | 65 | beat 4a starts (again) here |
| `ROCKS` | 80, 101 | one rock at each of the first two marker posts |
| `BONK2_FROM` | 86 | beat 4b starts (again) here |
| `WOBBLE_FROM` | 132 | step 5 starts here, stood still: 28 m of run-up, flat out about 23.5 mph at the log (under the 25 mph buzz) |
| `LOG` | 160 | the speed wobble's log |
| `PUSH_FROM` | 178 | the pushback run starts here, stood still |
| `PUSH_END` | 350 | got this far without bailing: "Out of field", back to `PUSH_FROM` (still 45 m short of the floor's edge) |

- **The rocks' beats start on the line** (within `LINE`, 4 m, facing along it, short of the rocks): anywhere else
  the board is put at `BONK_FROM` / `BONK2_FROM`. Steering wider than 12 m past the rocks is a miss.
- **Back to the lesson.** Riding more than `WANDER` (15 m) off the floor puts the board back where the beat began
  ("Back to the lesson."); a beat with no place of its own (look, taunt) goes back abreast of where it began.
- **Michelle on the field** (`buddy.js` `_fieldStep`, `friends.field`): there is no trail to lead along, so once she
  lets go of Pixie's hands she rides 3 m to Pixie's right and 1.5 m ahead (in the chase camera's view), at Pixie's pace
  plus what closes the gap; with Pixie stopped she pulls up where she is (or creeps up to her spot if it is ahead);
  racing (the taunt beat), 14 m ahead. Her spot is never within 2.5 m of a lesson rock. No planned falls; down in a
  pile-up, she gets up beside Pixie; `friends.place` (every reset) stands her beside Pixie. `separate` keeps them
  apart as ever. With no field (every other ride) none of this runs.
- Measured headless (`tests/tutorial.test.mjs`): an autopilot along the line at 10 mph over the two rocks and the log
  without a fall; flat out from `PUSH_FROM` the buzz comes about 30 m on and the nosedive about 115 m on, the board at rest on the floor.
  Pixie down, Michelle stands by on her own side, clear of the body; down herself, she gets up where she fell.

## Who and how

- **The rider is Pixie** (`TUTORIAL_RIDER`), whatever the Rider step or `?rider=` says. `main.js` sets
  `firstRider` at boot, before the characters load, so the title screen's rule (every character on the ride
  loaded before it starts) holds as for any pick. Only a tap on a rider writes `tf-rider-pick`, so the
  player's own pick is kept, and leaving the tutorial (a reload without `?tutorial`) rides it again.
- **The one friend is Michelle** (`tutorialFriends()`: `['michelle']`), whatever the Friends step says. No
  Rootbeer, no HowLau. The saved Friends pick (`tf-friends`) is not changed. (Ride the trail afterwards adds Rootbeer:
  `TUTORIAL_RIDE`.)
- **Time of day:** always Day (the owner: "I would just do the tutorial with the day time settings."): `pickTime`
  returns `'day'` for `?tutorial=1` before anything else (`?time=`, the saved `tf-time`), and saves nothing, so the
  saved pick is back on the next page without the tutorial. Ride the trail is Day too (`TUTORIAL_RIDE`). The line
  still runs away from the sun, in both presets (the test checks both).
- **Quiet:** friends' chatter is cleared every tick and `speak()` returns early. The friends talk only through the
  strip, the cards and the lesson's own recorded lines ("Voices").
- **Controls:** Skyline, whatever the saved pick (`setControls('skyline', false)`: not saved). Redwood's
  25 mph cap would make the pushback step impossible.
- **Health and the ambulance are off** (`health.enabled = false`). A fall resets the board to the start of
  the current beat (`Tutorial.onRespawn`, the `FROM` table).
- **No records:** no segment timer, and `hud.update` is told it is not riding, so TOP / BEST are not saved.
  `tf-top-speed` and `tf-segment-bests` stay as they were (checked in the drive below).
- **Prompts name the controls of the device in use** (`controlNames(device, family)`: keys, touch, or the
  controller's own button names through `padnav.js` `label`). They agree with the Controls screen
  (`controlsHelp`; a test checks this).

## The beats

`src/tutorial.js` `Tutorial` is a pure state machine with no three.js and no DOM. `main.js` feeds it once
a frame (`tutFeed`): metres into the lesson, speed, steer, crashed and cause, stepped off, quick stops started,
bonks, looking back, the friends' mode, and `sim.haptic`. It answers with resets and cards through `take()`.

| Step | Beat | Who says | Done when |
| --- | --- | --- | --- |
| 1 Getting on | `on` | Michelle: "Hold my hands, I've got you. Nobody falls on day one. Well… almost nobody." | rolling (stepped on) |
| 2 Go and steer | `go` | Michelle | at `MARK`, having steered left and right for 0.25 s each (`STEER_SEEN`) |
| 3 Stopping | `brake` | Michelle: "Brakes? There are no brakes. You lean back." | stopped |
| | `quick` | Michelle: "Now the cool way to stop." | a quick stop started (X / Square / the Stop button), stepped off |
| | `back` | Michelle | stepped back on and rolling |
| 4 Jump and bonk | `bonk1` | Michelle: "See that rock? Don't go around it. Go over it." | one real bonk at rock 1 (the first pole) |
| | `bonk2` | Michelle: "Nice! Again, at the next pole." | one real bonk at rock 2 (the second pole) |
| 5 Speed wobble | `wobble` | Michelle: "Logs are sneaky. Hit one fast and the board gets the wobbles." | the **wobble card** first; then a speed wobble at the log, saved, died away |
| 6 Look and taunt | `look` | Michelle | Look held for 1 s (`LOOK_HOLD`) |
| | `taunt` | Michelle: "Go on, say something. I can take it." | Michelle is racing |
| | `friendly` | Michelle: "Oh, it's ON now!" | Michelle is friendly again |
| 7 Pushback | `push` | Michelle: "Last one. The board has a speed limit, and it tells you." | the first buzz (`sim.haptic > 0`): the game pauses on the **pushback card** |
| | `bail` | Pixie (the player): "For science!" | the nosedive; after the fall's reset, the **debrief card** |
| | `debrief`, `finish` | | "Got it" on the debrief, then the **finish card** |

- **A real bonk** is one the HUD's "Bonk" toast would count: `sim.onPop` with bonk quality over 0.3 (`tutBonks`
  in `main.js`). Bonk quality grows with speed. At 6.7 mph a perfectly timed release only reaches 0.20, at
  9 mph 0.5 to 0.6, at 10 to 11 mph 0.7 to 0.8. So the strip asks for "about 10 mph" (16 km/h with metric units),
  and a test checks that both kinds of rock bonk at 10 mph and only knock at 5.6 mph. No physics changed.
- **A miss** (8 m past the beat's rock without a bonk) resets to the beat's start (`BONK_FROM` or `BONK2_FROM`) with
  "Missed it. A bit faster, and let go right at the rock!", as many times as it takes: the same rock again.
- **Bonk 1** is entered at the rock already (a skip from step 3, say). That asks for a reset to `BONK_FROM`.
- **The pushback card** ("Feel that?") is two short lines: "That buzz (from 28 mph) is pushback: the motor is near
  its limit. Ease off." and "Push on and the nose drops: a NOSEDIVE. Today, for science, Michelle says keep it
  pinned." (NOSEDIVE in capitals, the owner's ask; until 2026-12-04 three paragraphs with every speed.) **Got it**
  resumes. The card comes once, at the first buzz of the pushback step only.
- **The debrief card** ("That was a NOSEDIVE", capitals there too) begins: "That is what pushback is for: ease off when you feel it."
- **The finish card** ("Ready for the trail") is Michelle's two lines (the owner: "At the end of the Tutorial Have
  Michelle tell Pixie she is ready to hit the trails but to take it SLOW to start.  And then maybe ask it she wants
  Redwood or Skyline mode before heading to the trail"):
  - Michelle: "You're ready to hit the trails, Pixie. Just take it SLOW to start."
  - Michelle: "Redwood or Skyline? Redwood tops out at 25 mph, so no NOSEDIVE to worry about. Skyline is full speed."
  - Buttons: **Redwood (Easy)** (primary, first: a new game's default, and the SLOW one), **Skyline (Advanced)** (not
    dimmed: `ride: true`, `times.js`), Keep riding (since 2026-12-05: back to the playground, see "The playground"), Do it
    again, Back to the menu. Either mode rides the trail (above).
  - The strip's finish line: "You're a natural. Mostly. Now: Redwood or Skyline?"
  - Until 2026-12-04 it was "You can ride", "… Michelle will see you on the trail.", with Ride the trail (primary).
- **Pause** (P, Esc, Start, the pause button) in the tutorial opens the tutorial's own pause card instead of
  the title screen: Resume, Skip this step, Exit tutorial.
- **Skip** (on the strip, always there) moves on one beat. From the pushback step it goes to the playground (until
  2026-12-05: the finish); in the playground the button is Ready for the trail, the finish card.

## The speed wobble step

The owner: "Add another part of the tutorial to explain how hitting a rock, log etc at speed will cause a wobble and how to stop it."

- **Where.** After the two bonks, before Look and taunt: step 5 of 7. Entering it (by finishing bonk 2 or by Skip)
  puts the board at `WOBBLE_FROM` (132), stood still behind the fade, and then opens the **wobble card** (the reset
  first: `main.js` `tutWants` stops after a reset and the card opens the frame after it):
  "Speed wobble" / "Hit a rock, root or log over 20 mph without a bonk and the board wobbles. Keep leaning on it and
  it throws you." / "To save it: ease off, or hold Jump to crouch." The card comes before the ride on purpose: a card
  opened mid-wobble resets the input, which would save it for the player.
- **The strip.** "Lean all the way forward and hit the log (20 mph or more), no jump. When it wobbles, ease off or
  hold Space." (the device's jump name). The run-up is short on purpose (under the buzz): a 0.8 lean just makes
  20 mph, a 0.6 lean does not, hence "all the way".
- **Why a log, not a rock.** The physics (unchanged) scrubs a dead-centre hit on a big rock hard: at 22 to 26 mph an
  18 cm rock knocks the board under 18 mph (`SW_SAVE_V`), so the wobble saves itself and there is nothing to learn. A
  root mat (the trail's "log", 8 cm) scrubs little: hit at 23.5 mph it is still 20 mph after the knock, so the speed
  wobble (`physics.js`, `SW_START_V` 20 mph, `SW_MIN_ROOT` 6 cm, Skyline only) swings for `SW_HOLD` and then grows
  until it throws a rider who keeps leaning. It also spans the line, so it cannot be missed by a little.
- **Done when** the wobble started (`sim.swA > 0`), was saved (`sim.swSaved`: eased off to `SW_EASE`, slowed under
  18 mph, or jump held on the ground) and has died away. `main.js` feeds it as `wob` (0 none, 1 swinging, 2 saved).
- **Again**, from `WOBBLE_FROM`: passed 8 m beyond the log with no wobble ("No wobble: faster, over 20 mph!", or
  "That was a bonk: this time no jump!" when it was bonked clean); thrown by it ("It threw you. Ease off as soon as it
  wobbles!"); any other fall. Skip moves on, as everywhere.
- **Measured headless** (`tests/tutorial.test.mjs`, a `BoardSim` on the field from `WOBBLE_FROM`): flat out, the log at
  23.5 mph, no buzz on the way; kept pinned, the wobble throws the rider (cause `wobble`, about 24 m past the log);
  easing off to 0.2 past the log, or holding jump, saves it; at a 0.35 lean, about 18 mph, only a knock.

## Voices

The owner: "you can also start recording the lines"; "All the tutorial up until this last part of Michelle telling Pixie
she is ready is good to record".

- **What is said.** `TUTORIAL_VOICE` (`tutorial.js`, after `tutorialCard`): key -> [who, event, words]. Who: 0 the
  friend who teaches (Michelle), 1 the player's rider (Pixie). Keys:
  - a **beat** (said once as it begins, while riding): the strip's own line, word for word (`on`, `go`, `brake`,
    `quick`, `back`, `bonk1`, `bonk2`, `look`, `taunt`, `friendly`, `push`; `bail` is Pixie's "For science!");
  - a **card** (`card:wobble`, `card:pushback`, `card:debrief`, `card:finish`; said as the card opens): a short spoken version of the
    card, with no speeds (mph or km/h vary) and no control names (Michelle does not know it is a game). The wobble
    step's strip line is not said: its card's line ("Logs are sneaky. Hit one fast without a bonk and the board gets the
    wobbles. Ease off, or crouch, and it settles.") covers it;
  - a **note** (`note:missed`, `note:slow`, `note:bonked`, `note:wobbled`, `note:again`): the "again" line after a miss
    or a fall, once a beat. `room` and `field` have none (silent).
  - **The finish card** (`card:finish`, event `tutFinish`, recorded 2026-12-04 as `michelle.10`, appended from line
    108): both of the card's parts in one line, "You're ready to hit the trails, Pixie. Just take it SLOW to start.
    So... Redwood or Skyline? Redwood keeps your speed down, so no NOSEDIVE to worry about. Skyline is full speed."
    (11.9 s, the longest line in any sprite: about 85 KB of mp3, 2.3 MB decoded against the 8 MB cache). No speed in
    it, as on the other cards (the card shows 25 mph or 40 km/h). The finish beat's strip line ("You're a natural.
    Mostly. Now: Redwood or Skyline?") has no recording of its own: the card opens at once and is what is said. It is
    decoded ahead from the debrief beat (`tutVoiceSoon`); after a Skip from the pushback step it waits for its decode
    (up to `TUT_VOICE_WAIT`). Redwood, Skyline or Back to the menu cut it off at once (`leaveTutorial`: `stopSong`, and
    nothing left pending), so nothing is said while the page reloads; Do it again cuts it as any key change does.
- **Recorded** 2026-12-04 (`docs/voices.md`, "The Learn to ride lines"): Michelle 19 lines (`michelle.9`) and the
  finish card's (`michelle.10`), Pixie 1 (`pixie.9`), appended to their sprites; one voices.json event per line (`tutOn` ... `tutAgain`, `tutBail`). Not
  chatter events: no other rider has them, and nothing on the trail says them.
- **When** (`main.js` `tutVoice`, once a frame): the key is the card showing (`card:<id>`; the pause card keeps whatever
  was being said), else while riding the note if there is one, else the beat; nothing during a reset's fade. A key is
  said once a beat (`tutSaid`, cleared when the beat changes), so a second miss in a row is quiet.
- **One at a time, cut off as the lesson moves on**: any change of key (the next beat, a card opened or closed, Skip, a
  fall's fade, Do it again) stops the line being said (`audio.js` `stopSong`, which now cuts lines marked `tutorial`
  too). The pushback card's line is cut when Got it closes it, and Pixie's "For science!" follows.
- **Over a stopped game.** A card stops the ride and mutes the sound (`setPaused`); its line (a `card:` key only) is
  said round the mute (`audio.js` `overPause`: a gain at the master's level straight into the output), so it is heard
  over the card. The pause card is different: its mute silences a riding line, and a line still waiting is not said
  until Resume (never over the pause card).
- **Never late, never early.** A line waits, while its key still shows, for the speaker's sprite to load and for sound
  to start (the first tap), then up to `TUT_VOICE_WAIT` (4 s) for its decode (`sound.isReady`; the current, next, "again"
  lines and the card the beat leads to are decoded ahead with `sound.prepare`), then is let go unheard. It never plays after its key has gone.
- **No subtitles** (`hud.say`): the strip and the card already show the words.
- `__tf.tutorial.voice()` (key, pending, said, the voice stats) and `voiceStep()` (one frame's worth) for headless drives.

## Step 1: Michelle holds Pixie's hands

The owner: "Michelle just is there to hold pixies hand to get her started.  She should be to the right of the board and holding both her hands to get her started."

- **Where.** Michelle's board stands 0.62 m to the right of Pixie's (`HELP.x`, the -X side of the board's frame:
  the right seen from the chase camera), level with it, turned round (yaw + pi), so she, regular too, faces Pixie
  across the gap. Both are stepped off (one foot on the ground, one on the tipped tail), as every ride starts.
  `tutorial.js` `helperSpot(sim)` (pure; `tests/tutorial.test.mjs` checks the side, the facing, the hands).
- **Hands.** The four hands meet at two points 0.31 m to the right of Pixie's board, 1.1 m up, 0.17 m either side
  of the middle (`holdPoints(sim)`): Pixie's left hand (toward the nose) in Michelle's right, Pixie's right in
  Michelle's left. The points come from Pixie's board only, never from either rider's solved hands, so nothing
  feeds back. Measured in the game: the hands of each pair meet within 1 to 2 cm (`__tf.tutorial.hands()`).
- **The pose hook** is `Rider.hold` (`rider.js`): `{ w, L, R }`, the weight 0 to 1 and the world points for the
  rider's own left and right hands. `_holdHands` runs after the pose (after the goofy mirror, so either stance
  works) and before a rise: each hand eased to its point by `w`, the elbow solved again (down and a little out,
  not the akimbo of hands on hips) and blended by `w`, the forearm kept its length. `w` also squares the hips,
  chest and head to face across the board (`HOLD_FACE`). `startFall` zeroes it. Every character kind (the rigged
  ones, the storybook doll, the Pixar figures) reads the same joints through `skin.apply`, so it needs nothing
  per style; the tutorial is always the Original look.
- **Pinned.** While she holds on, Michelle's slot has a `pin` (`friends.js`): her buddy is not ridden and
  `separate` does not push her (riders keep `RIDER_SPACE`, 1.25 m, apart; she is 0.62 m away). Her board is
  stood on the ground at the pin every physics step.
- **Letting go** (`main.js` `tutHelp`, once a frame before the physics steps). The hands are joined at once
  when step 1 begins (at boot, or behind Do it again's fade). They let go over `HELP.LET_GO` (0.3 s) as soon as Pixie is not stood off (any riding input) or her board has rolled `HELP.MOVED` (0.3 m).
  (stood still and off again, they take hold again over the same time). Once they have let go and step 1 is done, Michelle turns round where she stands: her board's yaw eases back to
  the way Pixie faced over `HELP.TURN` (0.9 s), turning about her hips. When the turn is done and Pixie is more
  than `RIDER_SPACE` + 0.15 m from her, the pin goes and the buddy rides on from that very spot, on the field's
  rule (`_fieldStep`: beside Pixie, on her right, see "The place"). No `place()`, no jump.
- **Never ridden through.** Pinned, she is out of `separate`, so `tutHelp` keeps Pixie from coming any closer
  than she was (0.62 m at first, ratcheting up to `RIDER_SPACE` as Pixie rides off): a Pixie who steers right
  at once rides at her and she steps away, at 3 m/s at most (`HELP_DODGE`). Measured: full right steer from the
  push-off, never under 0.60 m, her board never more than 2.6 cm a frame.
- **Taking hold only behind a fade.** The hands join only from phase `''`: at boot, and after `tutJump` or the
  tutorial's respawn (both behind the fade) set it back. A Pixie who creeps off and stops again, or taps jump and
  pauses, never sees Michelle snap back beside her: the turn starts once step 1 is over or the board has rolled
  `HELP.MOVED`, and until then the hands only let go and take hold again where she stands.
- **After a fall.** Steps 1 to 3 start again at `START`, but only step 1 holds hands: a fall in steps 2 or 3
  puts Michelle back beside her (`friends.place`, on the field: 3 m to her right). Do it again goes back to step 1, and the hands again.
- **A look only.** No physics, health or beat logic changed: the player's board rides exactly as before, and the
  beat still ends on "rolling, stepped on".

## The screen

- **The strip** (`#tut`, `index.html`) is at the bottom centre. It shows only while riding (`body.tutorial.riding`)
  and hides the key hint. It has three lines (step, the friend's line in italics, what to do in bold) and the
  a **Skip** button (the strip's Exit was removed), at least 40 px.
  - It is `pointer-events: none` except for its buttons, so a thumb on it still reaches the touch sticks.
  - Measured: 490 x 84 at 844 x 390, 359 x 118 at 390 x 664, 507 x 74 at 874 x 292.
- **The cards** reuse the Times screen's panel (`#times`, `times.js` `showCard`). The pause plumbing is the
  same as `openTimes`: state `'paused'`, simDt 0, `navScreen` 'times', so a controller's B / Start / Esc / P close
  it as on the Times screen.
  - A card's own buttons replace Back, and the primary is listed first and gets the controller's focus.
  - B / Esc / P / Start on a card picks its first button (Got it, Resume), except on the finish card, which waits
    for a pick (its first button, Redwood, would save a control mode).
  - Every card fits 390 x 664, 844 x 390 and 874 x 292 without scrolling (finish buttons 44 to 48 px tall; measured
    before 2026-12-04). The four-button finish card, 2026-12-04: no scrolling at 844 x 390 (one row, buttons 64 px
    tall, labels on two lines), 666 x 306 and 874 x 292 (one row, 56 px) and 390 x 664 (two by two, 64 px).

## The playground

The owner (2026-12-05): "In the tutorial, after they finish everything have some pole to go around, put the signs with the instructions around for them to refresh, have some rocks to bonk, have some of the skills stuff around.  a small loop trail...  Just a little safe playground."

- **When.** After the debrief card's **Got it** (and after a Skip from the pushback step), the beat is `play`: the board is
  put at the playground's start behind the fade (`{ reset: 'play' }`), and the player rides free for as long as they like.
  Nothing to finish, no records, no health, no ambulance, never forced. The strip reads "Playground · ride free",
  Michelle: "Now play! Lap it as long as you like." (said out loud once a run: key `play`, event `tutPlay`, `michelle.11`;
  not again after Keep riding, `main.js` `tutPlaySaid`), and in bold, the same on every device: "Play around in the skill
  park to get the hang of the controls." (until 2026-12-05 later: what is there and "Ready? Press P" / ...).
- **Where** (`tutorial.js` `PLAY`, `playgroundAt(t)`, `playgroundPlace(x, z)`, `playgroundSpot`, `playgroundDef`): a
  stadium loop on the field's level floor, its middle 75 m to the lesson line's left (world x -1504, z 5800; its nearest
  edge 49 m from the line and the pushback run), two 70 m straights joined by half circles of 20 m radius: **265.7 m** round,
  ridden anticlockwise seen from above (the rider's right is always the outside; Michelle rides there). Positions are
  metres round it (`t`) from the start of the -z straight (the sun behind). Everything is laid at boot with the lesson's
  field (`tutorialFieldDef().play`, `land.js` `setTutorialField`): nothing appears mid-ride.
  | t (m) | what |
  | --- | --- |
  | 66 | the start (`PLAY.START`): past the timber, 76 m of straight and bend to warm up on before the first pole |
  | 10, 28, 50 | a **seesaw** (6.6 m), a **skinny** balance beam (10 m) and a **log** ride (9.5 m), on the dirt's centre line, the -z straight |
  | 142, 158, 174 | three **slalom poles** 16 m apart on the centre line, the +z straight (five 8 m apart until 2026-12-05 later) |
  | 190, 234 | one **rock** each (the lesson's kind, 0.18 m), 44 m apart, a marker post 1.5 m inside each |
  | -2 ... 244 | nine **signs** 6.5 m outside: LEAN, SKILLS, JUMP, PUSHBACK, LOOK, STEER, BONK, WOBBLE, TAUNT |
- **A dirt ring round a flat, bare middle.** The owner (2026-12-05, later): "start pixie after the skill items so she can
  warm up more.  remove every other pole so they are spaced more.  And make the whole middle just dirt, no flowers or grass
  with some rocks, logs, skill items, etc.  ..."; then "yes I want to add some things to bonk and ride over in the middle as
  well"; then "I wanted the trail around in a circle like you had it, but in the middle make it the darker dirt or green
  grass with no flowers or grass objects, just totally flat". A whole dirt pad was tried and taken back: the ring is trail
  paint as before, and the middle is the field's own ground (green), with no cards.
  - **The ring is paint only.** `fldGroundHeight` writes the loop's distance into its `t` (scaled so the 1.1 m half width
    reads as the trail's 0.8 m), so `terrain.js` paints a ring of trail dirt (`groundHeight`'s `t` is read only there);
    the ground's height does not change and `fldSurfaceHeight` still rides it firm.
  - **The middle** is the floor (dead level: `groundHeight` is exactly the field's `h` all over it) and
    `tutorialFieldCover` is 2 (bare: no grass, flowers, ferns or other cards) over the ring and everything inside it.
    Outside the ring the field's short grass and flowers as before. Green ground, not a darker dirt: the terrain has
    no second dirt colour to paint, and the green reads apart from the trail ring.
  - **Things in the middle** (`PLAY.MID_ROCKS`, `MID_ROOTS`, `MID_SKILLS`; x, z from the loop's middle, world x -1504,
    z 5800): a spine down the middle along z, ridden either way, cut into from a bend or a straight: rocks at z -28,
    -14 and 22, root mats at -21 and 29 (lying across the spine), a **seesaw** from z -8 and a low **beam** (`beam`, 11 m,
    0.3 m up) from z 5; off it a rock at (-9, -6) and (9, 10), a root mat at (9, -20). All 11 m and more inside the
    ring's centre line, clear of every spot. Rocks and roots are `rocks` records with `mid: true` (laid by
    `setTutorialField` as the loop's: `obstacleAt`, `trailObstacles`, drawn as any field rock or root); the timber is
    two more `skills` records on the floor (ids `play-mid-*`).
- **The timber** is the skills features' own (`skillplan.js` `skillRecord`, as an editor section's): laid on the floor
  (`y0` the floor, grade 0) by `fldSurfaceHeight` with `skillDeck`; drawn by `skills.js`, kept clear by `skillDistance` /
  `skillTimber` and known to the friends' `skillNear`, all through `sectionSkills()` (the field's when it is laid; a section
  and the field are never both laid). No drop: 0.7 m of air and a wall from below is not a playground's.
- **The signs** are `FIELD.signs` records with the lesson's faces (`signs.js`), drawn first in the near list (so the
  trail's own far off never crowd them out of `CAPACITY`); a post or a panel is solid as any sign's (`signCollide`,
  `signPanelCollide`, `signDistance`: the field's are added there). **PUSHBACK** and **WOBBLE** (`tut-push`, `tut-wobble`:
  a dial with its needle over and a buzz; a swinging line over a log) are painted into a small atlas of their own
  (`FIELD_KINDS`, `paintFieldAtlas`) only when the field is laid: the shared atlas and every other ride are untouched.
- **The poles** are the lesson's marker posts (`groundcover.js` `fieldMarkers`, `FIELD.poles`, each its own flag side):
  a look only, **no collider**: riding through one does nothing.
- **A fall** in the playground puts the board back on the loop (`onRespawn` -> `'spot'`, `main.js` `tutReset`) at the
  nearest of `PLAY.SPOTS` at or behind where it happened (each clear of timber, poles, rocks and signs by 3.5 m). Ridden
  off the floor: back to the start.
- **Michelle** rides beside Pixie as on the rest of the field (`_fieldStep`); her spot now keeps clear of the playground's
  rocks, poles, sign posts and the length of each piece of timber too (`buddy.js` `fieldAvoid`, on the field def).
- **The way out.** The strip's button is **Ready for the trail** in the playground (`#tutSkip.ready`, 44 px, two lines);
  the pause card's (P, Esc, Start, the pause button) Skip this step is **Ready for the trail** too (`tutorialCard('pause',
  { play: true })`). Either opens the **finish card**, Michelle's line said the first time only this run
  (`tutFinishSaid`), with a fifth button, **Keep riding** (`keep`: back to the playground where the board stands,
  `Tutorial.keepPlaying`); B / Esc / P / Start on the finish card is Keep riding too (never a mode picked by B). Measured
  headless (2026-12-05): 844 x 390 and 874 x 292 five buttons in one row (64 px, 56 px), 390 x 664 two, two and one (64
  and 48 px); `#tmList` and the page do not scroll at any of them; the controller ring reaches all five (`__tf.pad.reach()`).
- **Driven headless** (844 x 390, `?tutorial=1&frames=3`): the debrief card's Got it, the fade, the board at the playground's
  start, the strip "Playground · ride free" with Ready for the trail (44 px); ridden 76 m round, a fall, back at the spot at
  66 m facing round the loop; P, the pause card's Ready for the trail, the finish card, Esc: back to the playground, riding.
  No page errors. Screenshots: the dirt loop, the seesaw on it with its pegs, the signs, Michelle beside Pixie.
  (That drive was before 2026-12-05's later changes, the start then at 2.) Since: screenshots after `__tf.tutorial.play()`
  and the fade (844 x 390): Pixie at t 66 on the trail ring facing the bend, Michelle 3 m to her right, the strip's
  new tip, the middle green and bare (no cards) left of the ring, flowers right of it; from inside and from above, the
  ring clear against the middle, the middle's seesaw, root mats and rocks on the flat ground, the three poles. No page errors. The voice line after Keep riding was not driven.
- `__tf.tutorial.play()`: straight to the playground (screenshots, drives).
- **Tests** (`tests/tutorial.test.mjs`): the `play` beat (after the debrief, free, falls to a spot, off the floor to the
  start, Ready for the trail, Keep riding, the pushback step skipped to it, the strip per device, the tip word for word); the loop's own frame
  and the spots; the start past the timber, a spot, 60 m and more before the first pole; the poles 16 m apart; the ring and
  the middle (a grid inside: bare, exactly the floor's height, not trail paint; the ring trail paint all round; cover 4 m
  outside); the middle's things (counts; 11 m and more inside the line, clear of the start and spots; in `obstacleAt` and
  `trailObstacles`; the timber level, no step along it) and a ride down the spine at 10 mph over all of it, no fall; laid (level timber, no step round the whole loop at 2 cm, dirt `t`, signs solid, nothing without the
  field); an autopilot (`BoardSim`, the signs as colliders) lapping it twice at 10 mph over the seesaw, the skinny, the log
  and both rocks without a fall, Michelle beside her never down and never through her.
- **Changed tests:** the debrief now leads to `play` (not `finish`); the finish card's buttons gained `keep`; the strip's
  step reads "Playground · ride free" in `play` and `finish`; the field test counts the lesson's rocks only (`!r.play`)
  and allows the playground's timber decks.
- **Not verified here:** frame rate, sound (the finish line said once), real touch and controller input, how it feels.

## Files

- `src/tutorial.js`: `PLAY`, `playgroundAt`, `playgroundPlace`, `playgroundSpot`, `playgroundDef` (the playground); `TUT` (and `TUT.FIELD`), `tutorialAt`, `tutorialPlace`, `tutorialFieldDef`, `TUTORIAL_RIDER`, `tutorialFriends`, `TUTORIAL_RIDE`, `HELP`,
  `helperSpot`, `holdPoints`, `controlNames`, `BEATS`, `Tutorial`, `tutorialCard`, `RIDE_MODES`, `tutorialRide`.
- `src/timeofday.js` `AUTORIDE_KEY`, `autoRide`, `pickTime` (the lesson's Day, Ride the trail's Day).
- `src/world/land.js` "The tutorial field": `setTutorialField` (rocks, and a `kind: 'root'` log), `tutorialField`, `tutorialFieldCover` and the wrappers
  of `groundHeight`, `surfaceHeight`, `treeDensity`, `openness`, `obstacleAt`, `trailObstacles`; `groundcover.js` and
  `forest.js` read `tutorialFieldCover`; `physics.js` `reset(s, at)`.
- `src/rider/rider.js` `hold`, `_holdHands`, `HOLD_FACE`; `src/rider/friends.js` `pin` (`pinned`), `field`;
  `src/rider/buddy.js` `_fieldStep`, `_fieldSpot`, `_fieldPlace` (`FIELD_*`).
- `src/main.js`:
  - `TUTORIAL` at boot; the ride settings above.
  - `tutFeed`, `tutWants`, `tutJump`, `openCard`, `pickCard`, `leaveTutorial`, `tutPrompt`, `tutHelp` (step 1's hands).
  - `window.__tf.tutorial`: `tut`, `on`, `m()`, `card`, `state`, `pick(id)`, `skip()`, `run(seconds, input)`, `help`,
    `hands()` (m between each pair of hands, the phase, how far apart the two boards are).
- `src/times.js` `showCard` (a button's `ride`: a second ride button, not dimmed); `index.html` `#learnBtn`, `#tut` and the card CSS.
- `TUTORIAL_VOICE`, `tutorialVoice` (`tutorial.js`); `main.js` `tutVoice`; `audio.js` `overPause`, `isReady`.
- `tests/tutorial.test.mjs` (34 tests; "the spoken lines" checks every key against voices.json and the strip); `tests/helpers.mjs` `hitObstacle` starts a field rock's run on the field. `.claude/hooks/check-edit.sh` maps `tutorial.js` to it.

## Rules that must not break

- **The world is untouched.** The field is laid only for `?tutorial=1` (`setTutorialField`); with none, every
  export is the world's own, and outside the field too. Never add tutorial things to `land.js`'s own lists or the
  `base*` exports. Friends without a field ride exactly as before (`buddy.field` null).
- **The field stays clear of the trail's things.** Past 130 m off the trail everything keyed on `s` reads the
  field's z: moving `TUT.FIELD` needs a z range with no brush run, slow area, split, rut, berm, deck or mountain
  (the test checks).
- **`tutorial.js` stays headless** (a test reads its imports).
- **Nothing pushes the player:** no score, timer, records, health or ambulance in the tutorial, and it is never forced.
- **The pushback pause is at the first buzz** of the pushback step, once, and the run goes on to the bail. The bail is the
  lesson, so it must not be prevented.
- **The prompts name the device in use.** A new control in the lesson goes through `controlNames`.
- **The line runs away from the sun** (`TUT.YAW`): a change of `sunAzimuth` in `timeofday.js` needs the line turned
  too (the test checks both presets).
- **Ride the trail saves nothing but the control mode**: its rider, friends and time ride one page load only
  (`tutorialRide` through `tf-autoride`); the Redwood / Skyline pick is the player's own and is saved (`tf-controls`).
- **The lesson is Day** whatever is saved, and never writes `tf-time`.

## Verified

- `node tools/testsum.mjs tutorial menuflow hud stepoff padnav sections input times taunt segments health`:
  all passing.
- Headless Chromium, `?tutorial=1` at 844 x 390 (keys) and at 390 x 664 and 874 x 292 (touch), driven through
  `window.__tf`, with screenshots:
  - beats 1 to 3 with real inputs: steer both ways, ride to the mark, ease back to a stop, quick stop, step on;
  - beat 4: real bonks at 10 mph, one rock then the pair; a release at 6.4 mph was only a knock, and the miss reset worked;
  - beat 5: the look-back hook and the taunt hook;
  - beat 6: a full-lean run buzzes at m 148 (25.1 mph), the game pauses on the pushback card, Got it, the
    nosedive at about m 232 (30 mph), the reset to `PUSH_FROM`, the debrief card, the finish card;
  - Do it again, Ride the trail (a ride starts without the tutorial), Back to the menu, and the menu's
    Learn to ride row (into `?tutorial=1`).
  - the pause button's card, then Exit tutorial (back to the title screen);
  - a controller's ring (driven by the arrow keys, the same path) reaches every button of the pause and
    finish cards at all three sizes; on each card `#tmList` does not scroll and the page does not scroll;
  - the Ride step with six tiles fits 844 x 390, 390 x 664 and 874 x 292, paused, with the longest Settings
    label and with the iPhone add-to-home-screen line, and the ring reaches every button.
- Step 1's hands (2026-12-03), headless Chromium at 844 x 390, `?tutorial=1`: Pixie is the rider (also with
  `?rider=bolt`), Michelle the only friend, `tf-rider-pick` untouched. Close-ups from behind, from the front and
  from straight above: Michelle on the right of the board, facing Pixie, both pairs of hands joined (1 cm and 2 cm
  apart by `hands()`), the arms not crossed. Driven through step 1 with the stick forward: the hands let go within
  0.3 s, step 2 begins at 0.6 s, Michelle turns round by 1.5 s and rides from there (20 mph by 7 s), never more
  than 1.2 cm a frame beyond her own speed, and at least 1.59 m from Pixie once free. Do it again: the hands
  again. Steering right at once, steering left, creeping, jump then stand: no snap, never ridden through. No
  console errors. The goofy mirror checked headless (the hands reach their points). The hands are measured at
  the wrist joints: the two hand meshes overlap there rather than clasp finger by finger.
- The field (2026-12-04), headless Chromium at 844 x 390, `?tutorial=1`: screenshots at the start (Pixie and Michelle
  holding hands on an open meadow, no trail, no tree in view down the line; hills in the haze), looking across toward
  the trail's side (the forest only as a far line of trees past the rim), and at the rock pair (two dark rocks on bare
  patches in the short grass). **The rocks are small:** a rock 0.18 m high reads clearly from about 15 m; from
  `BONK_FROM` (25 m short of it) the chase camera has Pixie's body over the line and the rock is not yet seen.
  Driven through every beat with real inputs (`__tf.tutorial.run`): the hands let go and Michelle is free by 4 s, rides
  beside Pixie (never under 1.98 m) through beats 2 to 5; real bonks at 10 mph at rock 1 and the pair; look and taunt;
  the pushback run buzzes at m 149 (the card), the nosedive at m 220, 45 m from the field's middle; debrief, finish.
  Ridden off at an angle at 16 mph: no fall on the rim, "Back to the lesson." at 235 m from the middle, the board back
  at `START` with Michelle 3 m beside it. Beat 4 begun 10 m off the line: the board put at `BONK_FROM`, on the line.
  No console errors. No collider (forest, cover, structures, signs, landmarks...) within 0.6 m of the line from m -10 to 350.
- The 2026-12-04 changes, headless Chromium at 844 x 390 with `tf-time` sunset, `tf-rider-pick` bolt and `tf-friends`
  gent,howlau saved: the start at sunset and by day (`?time=day`), the board facing -z, the rider's long shadow
  stretching ahead into the field and no sun in view, Michelle on her right, "Step 1 of 7"; the bonk 2 strip; the
  wobble step: put at m 132, the wobble card, then (`__tf.tutorial.run`) flat out and pinned the wobble starts at
  the log at 20.1 mph after the knock and throws Pixie ("It threw you..."), back at 132; eased off past the log it is
  saved and the lesson goes on to Look; the pushback run, its card at the first buzz; the finish card's Ride the
  trail: a ride at once, `__tf.time` day, Pixie, friends Michelle and Rootbeer, the three saved keys unchanged,
  `tf-autoride` gone; a plain reload: sunset, Bolt, Gent and HowLau again. No console errors.
- The day lesson and the finish card's choice (2026-12-04), headless Chromium with `tf-time` sunset saved: `?tutorial=1`
  is `__tf.time` day with `tf-time` still sunset; skipped to the finish card: Michelle's two lines and the four
  buttons in one row, no scrolling at 844 x 390 (buttons 64 px tall) and 666 x 306 (56 px); Skyline (with
  `tf-controls` redwood saved): a ride at once, by day, `#controlsPick` Skyline, `tf-controls` skyline, `tf-time`
  still sunset, `tf-autoride` gone; a reload: sunset, Skyline. Redwood the same way from a saved Skyline. No page errors.
- Not verified: frame rate, sound, real touch and gamepad input, and how it feels to a new rider. The recorded lines
  (2026-12-04) were checked by transcription, level and a headless drive of when they are said; nobody has heard them.

## Not done

- **Michelle walking.** She is stood beside Pixie from the start and turns round where she stands; there is no
  walking pose, and no both-feet-on-the-ground pose (she stands stepped off her own board, as everyone does at a
  stop).

Original CLAUDE.md text, before step 1's hands (2026-12-03):

```
(the owner: "Should we make a tutorial level to teach people about the Onewheel and the controls and pushback and how to bonk?  Could even have it be a bit funny about having a friend help you get on the board to get started?  Could take place in an empty area with just a few rocks to bonk?"; then "Use Michelle and Pixie.  For the Pushback we would just need them to go forward as fast as they can until the feel the vibration, pause the game and explain it to them, then have them continue until they bail?  Could teach them to look behind and taunt as well.") Six text-only steps on the first great lake's shore with three section rocks; Michelle and Pixie, Skyline, no health; a pause at the first buzz. Ride step row, `?tutorial=1`. `src/tutorial.js`; `tests/tutorial.test.mjs`.
```

Original CLAUDE.md text, before the field (2026-12-04; the quick facts and the headless list were shortened to make room):

```
**Headless-testable core** (tests and autopilot depend on it) must not import three.js or touch the DOM: `util.js`, `controls.js`, `adapt.js`, `ambulance.js`, `health.js`, `voiceslice.js`, `course.js`, `timeofday.js`, `boardstyle.js`, `styles.js`, `menuflow.js`, `riderload.js`, `padnav.js`, `rumble.js`, `segments.js`, `pileup.js`, `chatter.js`, `rider/{physics,buddy,idle,dims,ragdoll}.js`, `world/{land,fauna,passersby,lakeplan,paper,treemetrics,sidewinder,skillplan,brushplan,slowplan,bermjumps,burnplan,meadowcards,vistaplan,sections,sectioncheck,sectionload}.js`.
Also headless: `tutorial.js`.
(the owner: "Should we make a tutorial level to teach people about the Onewheel and the controls and pushback and how to bonk?  Could even have it be a bit funny about having a friend help you get on the board to get started?  Could take place in an empty area with just a few rocks to bonk?"; then "Use Michelle and Pixie.  For the Pushback we would just need them to go forward as fast as they can until the feel the vibration, pause the game and explain it to them, then have them continue until they bail?  Could teach them to look behind and taunt as well.") Six text-only steps on a lake shore, Skyline, no health; a pause at the first buzz. `src/tutorial.js`; `tests/tutorial.test.mjs`.
Then "I was thinking it was just michelle and pixie, no rootbeer.  Michelle just is there to hold pixies hand to get her started.  She should be to the right of the board and holding both her hands to get her started.": the player is Pixie, Michelle the one friend; step 1 they hold hands (`Rider.hold`, friends.js `pin`).
Must not break: the base world (a `setSection` overlay); no records; never forced.
- Run: `npm run dev` (:5173; `tools/wt-setup.sh` in a worktree) · ship: `publish` skill · rules: `docs/rules.md`.
- Where: `tools/where.mjs <kind>` (trail features), `src/world/land.js` (the world), `src/rider/physics.js` (the board; sign conventions in its header), `src/main.js` (loop, `window.__tf`).
```

Original CLAUDE.md text, before the one-rock bonk steps, the wobble step and Ride the trail's own picks (2026-12-04; trimmed to make room for the owner's request, the meaning kept):

```
physics.js  BoardSim. Sign conventions are defined at the top of this file.
**Places** (`land.js`: `placeAt`, `trailPlaces`, `PLACE_PERIOD`) are somewhere to arrive every 520 m, in the rotation `PLACE_ORDER` (meadow, mountain, stream, lake, cabin, river); a record of numbers everything reads (`groundHeight`, `treeDensity`, `waterAt`; deeper than `WADE_DEPTH` is a wipe-out, cause `water`). Rules (`docs/rules.md`):
- Shape wide things on `offTrail(x, z)`, never `nearestTrail`; a place's influence ends inside its slot and fades out (`docs/rules.md`).
- **The riding surface must never step along the trail**: a step reads as the ground rising at 100 m/s. Decks ease into the ground at both ends; `_advance` treats a real step as a wall (over `STEP_MAX`) or a kerb.
**Shared GLSL has one copy** (`env.js` atmosphere, `trees.js` foliage; `docs/rules.md`). Never paste a tuned copy.
**Foliage gives way to the rider** (`PUSH_GLSL`, a vertex shader: `docs/rules.md`).
**LOD cross-fade**: one distance metric, complementary dither (`docs/rules.md`).
**Plants never appear in a wave** (a rank and a draw range per instance: `docs/rules.md`).
**Stream, use, drop** (the owner, 2026-12-03: "Anything that can be loaded while we ride and then used when ready and then discarded from memory should always be a rule right?"): hold only what is needed soon; fetch what can wait during the ride, prepare it just before use, use it, drop it. Preparing never blocks a frame (not ready = skipped quietly, as voices). What is needed every frame or too slow to rebuild (shaders, nearby ground and tree textures, the riders, nearby terrain) stays loaded. Characters still load before the title screen; a download never gets a time limit. Details: `memory-budget.md`, `docs/rules.md`.
(the owner: "Now there is a down side of these hills and that is going down them. The tail drags and make a scraping sound and you loose control. The rider must commit and lean forward or go down hard! It is one of the hardest and most fun things to do, so we will spend some time to get it right."; then "So when heading down hill and pressing forward, the board should tilt down slightly so it is not scraping. That is why you need to commit and go! The riders should be saying something about that as well on these steeps. Most of my falls are going down these and also the most satisfying moments of riding one out.") Down a face past about 37% the board's tail drags (scrape, mush, sway, drag) until the rider leans on; stopped on it, a hard fall (cause 'tail'). `physics.js` "Tail drag", `health.js`, `audio.js` `_scrape`, `chatter.js` steep*; `tests/tailscrape.test.mjs`.
(the owner: "And I want a way to taunt the friends. L1 on the controller should give them a verbal taunt and then they will ride more aggressively and it will feel more like a race. Press it again to verbally move back to a friendly pattern.") L1 / LB or key G toggles the friends race / friendly (every ride starts friendly; Solo nothing); lines `TAUNT_LINES` in `tools/voices.mjs` (recorded). `buddy.js` race mode; `tests/taunt.test.mjs`.
Lines decoded one at a time (the owner: "Can you load the lines while they are riding, play them when ready and then discard them?"): `voiceslice.js`, an 8 MB LRU; `tests/voiceslice.test.mjs`. Must not break: `upcoming()` reads only; a line later than `VOICE_LATE` 0.2 s is skipped, never played late; a rebuilt sprite gets its `level`. Details: `docs/features/voices.md`.
(the owner: "How hard would it be to have the lights in the front of the onewheel actually cast light on the sunset setting? There are some points that are a bit dark and it would look cool to have the headlight showing light. But is that costly for the GPU?"; "Yes go ahead with both") At a sunset on High and Ultra one SpotLight (no shadows) on the player's board lights the way of travel. `timeofday.js` `headlightWanted` / `headlightLevel`, `board.js` `addHeadlight`, `env.js` spot guard; `tests/headlight.test.mjs`.
(the owner: "Lets add in some timing of segments.  Different parts of the ride and how quickly do i make it through those segments.  Remember the best times etc.") What is timed, where it shows: `segments.md`. `src/segments.js`, `src/times.js`; `tests/segments.test.mjs`.
(the owner: "Dis you ever do a burnt forrest section?" then "Ok, if you just use the trees we have with no texture or leaves they look burnt.  Try that first.  Try 400m") Leafless charcoal trees on char and ash (sizes, spacing: `burnt-forest.md`). `world/burnplan.js`; `tests/burn.test.mjs`.
The flower cards show 28 meadow species baked from the Valley catalog's plants, 20 to 30% still the old daisies (the owner: "The new plants look great"; "and do what you want with the plants"). `tools/bake_valley_cards.mjs`, `meadowcards.js`, `groundcover.js`; `tests/meadowcards.test.mjs`.
Must not break: a look only (tested with and without).
(the owner: "Should we make a tutorial level to teach people about the Onewheel and the controls and pushback and how to bonk?  Could even have it be a bit funny about having a friend help you get on the board to get started?  Could take place in an empty area with just a few rocks to bonk?"; then "Use Michelle and Pixie.  For the Pushback we would just need them to go forward as fast as they can until the feel the vibration, pause the game and explain it to them, then have them continue until they bail?  Could teach them to look behind and taunt as well.") Six text-only steps, Skyline, no health; a pause at the first buzz. `src/tutorial.js`; `tests/tutorial.test.mjs`.
- More (ez-tree, `fetch`, asset hosts, `playwright`, terrain arrays, `prune()`, instanced `count`): `docs/gotchas.md`, `tools/cullcheck.cjs`.
```

Original CLAUDE.md text, before the day lesson and the finish card's Redwood / Skyline (2026-12-04; trimmed to make room for the owner's request, the meaning kept; the read-first row for the launch page went too: the art styles row and the Features entry still point to `art-styles-plan.md`):

```
| art styles, the launch page (`styles.js`) | `art-styles-plan.md` |
  stepoff.test.mjs docs.test.mjs storybook.test.mjs toon.test.mjs paper.test.mjs  hud.test.mjs original-shader.test.mjs  FPS readout, Original's shader hash; rest in Features
(the owner: "i want to press a button to have a look behind me camera. r1 on the controller."; then "R2 should be jump. R1 should be lookback. I am using a PS5 comtroller") Hold RB / R1 (button 5) or key B: a hard cut to the front of the board looking back ("for the reverse camera just have it swtich to reverse, not spin around"; `tests/lookback.test.mjs`).
Then "I was thinking it was just michelle and pixie, no rootbeer.  Michelle just is there to hold pixies hand to get her started.  She should be to the right of the board and holding both her hands to get her started.": Pixie and Michelle only; in step 1 they hold hands (`Rider.hold`).
Then "for the bonk tutorial don't do the two quick rocks in a row, I had no idea what i was doing wrong.  Just do one rock at the first pole and one at the second pole to repeat.  On the explaination of nosedive, make the nosedive word in all caps.  Maybe less text in the explaination as that is a bit much.  I would start them facing away from the sun as it is a bit hard to see.  When they say ride the trail you should still be Pixie and michelle and then add rootbeer as a friend.  and that first ride should be in the daytime not sunset.  Add another part of the tutorial to explain how hitting a rock, log etc at speed will cause a wobble and how to stop it.": a rock per pole, the line runs -z, a wobble step (`TUT.LOG`), `TUTORIAL_RIDE`.
## Publishing targets: `docs/rules.md`, `publish` skill.
```

Original CLAUDE.md text, before the recorded lines (2026-12-04; "text-only" became "voiced"):

```
(the owner: "Should we make a tutorial level to teach people about the Onewheel and the controls and pushback and how to bonk?  Could even have it be a bit funny about having a friend help you get on the board to get started?  Could take place in an empty area with just a few rocks to bonk?"; then "Use Michelle and Pixie.  For the Pushback we would just need them to go forward as fast as they can until the feel the vibration, pause the game and explain it to them, then have them continue until they bail?  Could teach them to look behind and taunt as well.") Seven text-only steps, Skyline, no health. `src/tutorial.js`; `tests/tutorial.test.mjs`.
```

## As CLAUDE.md had it before the docs review (2026-12-05, verbatim)

Lines shortened, regrouped or corrected in CLAUDE.md on 2026-12-05 (every owner quote stays there), as they stood.

From "Learn to ride (tutorial)":

```text
(the owner: "Should we make a tutorial level to teach people about the Onewheel and the controls and pushback and how to bonk?  Could even have it be a bit funny about having a friend help you get on the board to get started?  Could take place in an empty area with just a few rocks to bonk?"; then "Use Michelle and Pixie.  For the Pushback we would just need them to go forward as fast as they can until the feel the vibration, pause the game and explain it to them, then have them continue until they bail?  Could teach them to look behind and taunt as well.") Seven voiced steps, Skyline, no health. `src/tutorial.js`; `tests/tutorial.test.mjs`.
```

## As CLAUDE.md had it before the mushroom trip's room (2026-12-08, verbatim)

The mechanism notes were moved here; every quote stays in CLAUDE.md.

```text
### Learn to ride (tutorial)
(the owner: "Should we make a tutorial level to teach people about the Onewheel and the controls and pushback and how to bonk?  Could even have it be a bit funny about having a friend help you get on the board to get started?  Could take place in an empty area with just a few rocks to bonk?"; then "Use Michelle and Pixie.  For the Pushback we would just need them to go forward as fast as they can until the feel the vibration, pause the game and explain it to them, then have them continue until they bail?  Could teach them to look behind and taunt as well.") Seven voiced steps, Skyline, no health. `src/tutorial.js`; `tutorial.test`.
Then "I was thinking it was just michelle and pixie, no rootbeer.  Michelle just is there to hold pixies hand to get her started.  She should be to the right of the board and holding both her hands to get her started.": step 1, hands held (`Rider.hold`).
Then "The tutorial was suppose to take place in a big empty area with just a few rocks to learn to bonk.  No trail.  A whole new area just for the tutorial": its own field (`setTutorialField`).
Then "for the bonk tutorial don't do the two quick rocks in a row, I had no idea what i was doing wrong.  Just do one rock at the first pole and one at the second pole to repeat.  On the explaination of nosedive, make the nosedive word in all caps.  Maybe less text in the explaination as that is a bit much.  I would start them facing away from the sun as it is a bit hard to see.  When they say ride the trail you should still be Pixie and michelle and then add rootbeer as a friend.  and that first ride should be in the daytime not sunset.  Add another part of the tutorial to explain how hitting a rock, log etc at speed will cause a wobble and how to stop it.": `TUT`, `TUTORIAL_RIDE`.
Then "I would just do the tutorial with the day time settings." and "At the end of the Tutorial Have Michelle tell Pixie she is ready to hit the trails but to take it SLOW to start.  And then maybe ask it she wants Redwood or Skyline mode before heading to the trail": Day; the finish card rides in the mode picked (saved).
Playground: "start pixie after the skill items so she can warm up more.  remove every other pole so they are spaced more.  And make the whole middle just dirt, no flowers or grass with some rocks, logs, skill items, etc.  For this tip, make the bold text just be: Play around in the skill park to get the hang of the controls.  Go ahead and record that line that is there for Michelle as well."; "yes I want to add some things to bonk and ride over in the middle as well"; "I wanted the trail around in a circle like you had it, but in the middle make it the darker dirt or green grass with no flowers or grass objects, just totally flat": `PLAY`.
Must not break: no field = the world; no records; never forced.
Also on the art style page ("Put the tutorial on the art style screen"; "It always takes place in default art style"): `#launchLearn`. Add-to-Home-Screen hint on the launch page (`#launchA2hs`; "It is impossible to play in landscape in browser").
Details: `tutorial.md`.
```

## From CLAUDE.md, Features (moved 2026-12-21, verbatim)

### Learn to ride (tutorial)
(the owner: "Should we make a tutorial level to teach people about the Onewheel and the controls and pushback and how to bonk?  Could even have it be a bit funny about having a friend help you get on the board to get started?  Could take place in an empty area with just a few rocks to bonk?"; then "Use Michelle and Pixie.  For the Pushback we would just need them to go forward as fast as they can until the feel the vibration, pause the game and explain it to them, then have them continue until they bail?  Could teach them to look behind and taunt as well.") `src/tutorial.js`; `tutorial.test`.
Then "I was thinking it was just michelle and pixie, no rootbeer.  Michelle just is there to hold pixies hand to get her started.  She should be to the right of the board and holding both her hands to get her started.".
Then "The tutorial was suppose to take place in a big empty area with just a few rocks to learn to bonk.  No trail.  A whole new area just for the tutorial".
Then, the bonk, nosedive, wobble and finish-card quotes: `docs/features/decisions.md` "Moved: tutorial".
Then "I would just do the tutorial with the day time settings." and "At the end of the Tutorial Have Michelle tell Pixie she is ready to hit the trails but to take it SLOW to start.  And then maybe ask it she wants Redwood or Skyline mode before heading to the trail".
Playground: "start pixie after the skill items so she can warm up more.  remove every other pole so they are spaced more.  And make the whole middle just dirt, no flowers or grass with some rocks, logs, skill items, etc.  For this tip, make the bold text just be: Play around in the skill park to get the hang of the controls.  Go ahead and record that line that is there for Michelle as well."; "yes I want to add some things to bonk and ride over in the middle as well"; "I wanted the trail around in a circle like you had it, but in the middle make it the darker dirt or green grass with no flowers or grass objects, just totally flat".
Also on the art style page ("Put the tutorial on the art style screen"; "It always takes place in default art style"). Add-to-Home-Screen hint on the launch page ("It is impossible to play in landscape in browser").
Details: `tutorial.md`.
