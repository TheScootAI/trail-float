# Sound: the phone speaker, the tyre grit, bridge planks, the pushback beep and buzz

The full text, moved verbatim from CLAUDE.md ("How the owner works"). The owner's decision and quotes also stay in CLAUDE.md, which wins if the two ever disagree. Paths are from the repository root. The wildlife's sounds are in `docs/features/wildlife.md`, the voices in `docs/features/voices.md`.

## Why (docpass, 2026-12-12: the owner's intent, what was tried, the reasons for the numbers)

- **The owner's intent**: heard on the phone's own speaker ("I am not hearing sound": three fixes kept); the tyre grit is the sound the owner cares about ("VERY ASMR"), made sandier and quieter step by step; plank thumps on bridges; the pushback beep and buzz like a real board.
- **Tried and rejected**: a sound on / off control (removed: a volume slider instead); the 22 mph beep's sound (removed: "remove the first pushback beep"); a constant wind bed (muted: "lets try muting the background \"Wind\" sound"); a loud buzz (halved, then from 28 mph over a 3 mph ramp, then a Workshop off switch: "for me, it is always on").
- **Why `GRIT_LEVEL` 0.12, `VOICE_RMS` / `VOICE_PEAK`, `DUCK` 0.4**: each set to the owner's report (CLAUDE.md quotes); the exact values are where the owner stopped asking for changes.

## Heard on the phone's own speaker

- **Sound has to be heard on the phone's own speaker** ("I am not hearing sound"). Three
  things stood in the way and none can be checked in the cloud container, so keep all three
  (the header of `audio.js` has the detail): sound may only start inside a tap, and iOS
  parks it again whenever the page is hidden, so `sound.unlock()` runs on every gesture;
  the iPhone ring/silent switch silences a web page unless it declares media playback
  (`navigator.audioSession.type = 'playback'`, or a looping silent `<audio>` on older iOS);
  and the mix was far too quiet (-28 dBFS riding, -47 standing still). `LEVEL` in
  `audio.js` (2.4) then put it near -19 dBFS at 15 mph and -29 at rest (measured when `LEVEL` was
  set; the grit has been turned down since, see below: not re-measured as a whole). The owner then
  said "the voices need to be louder": `VOICE_RMS` 0.11 / `VOICE_PEAK` 0.41, and the riding bed
  (tyre, grit, wind, motor, birds) ducks to `DUCK` 0.4 under a spoken line. (Since 2026-12-03 a line is decoded on its
  own just before it plays and dropped after: the loudness still comes from the whole sprite, `voices.json` `level`;
  `docs/features/voices.md`, "Lines decoded one at a time".) **There is no sound on / off
  control** (the owner asked for it removed, 2026-11-29: the Sound button and the M key are
  gone, and an old saved `tf-mute` is ignored). Since 2026-12-08 there is a master volume
  slider instead (below, "Master volume"); still no mute button (the slider at 0% is silence). If the owner still hears nothing, ask where
  they are playing (Claude app, Safari, home-screen icon) and about the phone's volume and
  ring/silent switch.
- **Sound not working from the start** (the owner, 2026-11-30: "sound is not working from the start, i have to go in and adjust the sound to get it to work"). Probable cause (not reproducible here): with a controller the ride starts from a gamepad button, which a browser does not count as a gesture, so the audio context built then stays suspended until some tap. Fix: the first gesture anywhere (a chip on the title screen is enough) builds and wakes the context (`main.js`, `sound.start()` from the capture listener), `sound.update` is skipped in the menu, and a ride that still has no running sound after 2 s toasts "No sound yet: tap the screen or press a key once". Unverified on a phone.
- **Sound gone when a ride starts** (the owner, 2026-12-01: "when i start a ride the sound is gone until i touch the screen again."). Not reproducible here (no audio hardware); the code had these paths to silence, any of which fits:
  1. **Pause suspended the context.** `setPaused(true)` (pause, and the Ride over screen's Menu) called `ctx.suspend()`, and the only `resume()` after it was in `start()`, which is no gesture when Ride or Resume is pressed on a controller: iOS may refuse it. `unlock()` also returned early while paused, so taps on the pause menu could not wake it either.
  2. **The silent keep-alive `<audio>` (older iOS) was paused with it**, and replaying it outside a gesture is refused.
  3. **The launch tap is often skipped**: a pad press dismisses the launch screen, and `tf-launched` skips it after any reload in the tab (a preset, time of day or course change, a new build), so the context is built outside a gesture.
  4. **Nothing reacted when iOS parked the context** ('interrupted': a call, the page hidden, another app on the speaker), and the "No sound yet" hint showed once per page load.

  Ruled out: the context is never re-created (one `Sound`, one context), the riding bed's sources are started once and loop, nothing else zeroes the master gain, and ducking always ramps back.
  Fix (`audio.js`): once running, the game never suspends the context. Pause and the menu mute a gain after `master` (`mute`; `sound.out` is still the compressor), the keep-alive keeps playing, and `update()` does nothing while paused. `unlock()` (in a gesture) works while paused. `wake()` asks a held-back context to resume without a gesture, on its `statechange` (and once more 0.4 s later), `visibilitychange` to visible, `pageshow` and `focus`. `main.js`: while riding with sound held back it calls `wake()` every second and toasts "No sound yet: tap the screen once for sound" after 1 s, once per ride or Resume. `tests/audio.test.mjs` runs `audio.js` against a fake context whose `resume()` only works inside a tap: it pins the behaviour under that assumption, not what an iPhone does. To check on the phone: start a ride by touch and by controller, pause and Resume by controller, Ride over then Menu then Ride by controller, change a setting that reloads then ride by controller, and lock and unlock the phone mid-ride. If sound still drops, ask which of these it was and whether the toast showed.

## The tyre on dirt (grit)

- **The tyre on dirt is the sound the owner cares about** ("the sound of the tire going
  over dirt when you are on a trail that is VERY ASMR"). It is `gritBuffer` in `audio.js`:
  not filtered hiss but separate grains, each a few milliseconds of ringing noise at its own
  pitch and place between the ears, with the odd pebble. Two looping layers (single grains
  at walking pace, a dense crunch at speed), louder leant into a carve, dull and quiet off
  the tread, silent in the air. What makes it crackle is the spread of grain loudness (a few
  loud, most quiet): `tools/soundlevel.cjs` shows that as `crest_dB`, 19 at walking pace
  against 11 for the old hiss. It has since been made sandier on request (very short, soft, closely matched grains, loose resonance,
  almost no pebbles): "less gravel and more sandy"; the gravel was "annoying, not ASMR" (10 dB down), "a smidge lower" (2 dB); then "still hard on the ears": `GRIT_LEVEL` 0.12 (4 dB more, and rounder), the grit's low-pass 800 to 2700 Hz, the tyre roll and the wind about 3 dB lower. At 7 m/s the mix went from -16.3 to -17.9 dBFS and its part above 2 kHz from -26 to -30. Tune it by the owner's ear; the tool only says it did not
  clip or vanish.

## Bridge planks

- **Bridge planks** (the owner: "a sound effect for going over bridges that sounds like going over wood planks. Thump Thump Thump Thump Thump real fast"): `Sound._planks()` in `audio.js`: one synthesised thump (band-passed noise knock + falling sine) per plank joint, `PLANK_PITCH` 0.42 m, so about 14 a second at 13 mph; only while grounded on a deck (`onDeck(x, z)` in `land.js`: the deck proper, not the ramps), at most 3 per frame. A bridge deck is about 6.8 m long, so about a second of it. The owner heard it and said "make the noise when going over the wooden bridge louder, hardly heard it over the motor": volume now `0.28 + 0.028 v` (0.28 to 0.60; first 0.05 to 0.13, then doubled twice: 'double the loudness of going off a bridge') and a slightly longer ring; still unmeasured against the mix; `soundlevel.cjs` does not play it.
- **Long bridges** (2026-12-01; the owner: "is there a really long bridge to go over?  Because that sound is so satisfying!!!!"): `docs/features/long-bridges.md`. The ordinary river decks are still about 6.8 m; a long bridge's is 199 to 240 m of trail, so 20 to 45 s of thumps (12 a second at 5 m/s, 31 at 13 m/s). `_planks` is unchanged: `onDeck` is true along the whole deck (tested), nothing else was needed. Not heard here.

## Pushback beep and haptic buzz

- **Pushback beep and haptic buzz** (the owner: "When I hit pushback there should be a slight
  beep, then haptic feedback as it approaches nosedive territory. That is what the real onewheel
  does"). The board decides, `BoardSim` writes two fields every step and everything reads them:
  `sim.beep` goes true as the speed passes 22 mph (or deep duty pushback on a climb) and false 1 mph
  under it; `sim.haptic` (0..1) is 0 under 28 mph (25 until 2026-12-04), rising linearly to 1 at the nosedive speed for
  the grade (or with overload as it builds). `Sound._warn()`: one soft 1.76 kHz beep (one pip,
  quiet: the owner asked for "just one beep", twice "a bit quieter") on the rising edge of
  `sim.beep`, then a pulsing band-passed square-wave buzz at `sim.haptic`, pulsing 5 to 14 times a
  second as it climbs. `rumble.js` (`feel()` in `main.js`; formerly `haptics()`) vibrates the phone (`navigator.vibrate`, Android
  only: iOS Safari has none) and rumbles a gamepad (`vibrationActuator`) at the same level. The
  HUD says Pushback over 22 mph and "Ease off — nosedive risk" once `sim.haptic` passes 0.5.
  Pinned by `tests/physics.test.mjs`.
  Neither audio nor vibration can be checked in the cloud container.
- The owner, 2026-11-30: "Also there is no haptic feedback in the controller when I hit pushback." The
  pad's beep was 70 ms at 0.12 / 0.5 (under what a pad's motors make you feel) and a moderate lean is held
  near 22 mph, short of the 25 mph buzz. Now the beep is 150 ms at 0.5 / 0.75 (sent in two slices with no
  gap) and the buzz begins at `BUZZ_MIN` 0.4 / 0.55 for `BUZZ_ON` 70 ms pulses: `docs/features/controller.md`,
  `tests/rumble.test.mjs`. Still unfelt here.

## CLAUDE.md's short version of the pushback warning, before the controller (kept verbatim; `haptics()` is now `rumble.js`)

- **Pushback beep and haptic buzz** (the owner: "When I hit pushback there should be a slight
  beep, then haptic feedback as it approaches nosedive territory. That is what the real onewheel
  does"). The board decides: `sim.beep` (from 22 mph) and `sim.haptic` (0..1, from 25 mph to the
  nosedive speed); `Sound._warn()` plays one soft beep (the owner asked for "just one beep", twice
  "a bit quieter") and a pulsing buzz, `haptics()` in `main.js` vibrates (Android only) and rumbles
  a gamepad; the HUD says "Ease off — nosedive risk" once `sim.haptic` passes 0.5. Pinned by
  `tests/physics.test.mjs`. Neither audio nor vibration can be checked in the
  cloud container. Details: `docs/features/sound.md`.


## The 22 mph beep is gone (2026-12-01)

The owner: "remove the first pushback beep". `Sound._warn` no longer plays a beep on `sim.beep`'s rising edge (the unused `beep()` was later removed). `sim.beep` still drives the controller's 150 ms rumble pulse (`rumble.js` 'beep') and the HUD; the pulsing buzz from 25 mph is unchanged. I read "first beep" as the audible one at 22 mph; if the pulse is meant too, drop the `rumble.play('beep')` line in `main.js feel()`.


## The audible buzz is half as loud (2026-12-01)

The owner: "lower the volume of the pushback "haptics"". The sound of the haptic buzz from 25 mph (`Sound._warn`, the square-wave motor rasp) is now 0.5 of its old gain (about 6 dB down: 0.0275 to 0.07, was 0.055 to 0.14). The controller / phone rumble (`rumble.js`) is unchanged; if the owner meant that, lower the 'buzz' effect strength.


Then: "make pushback haptic sound a SMIDGE louder": the buzz's gain factor is 0.65 of the original (was 0.5).

## Moved from CLAUDE.md (2026-12-01, verbatim): the three things that stood in the way of sound on the phone

Three things stood in the way, none checkable here; keep all three (`audio.js` header, `docs/features/sound.md`):
  sound starts only inside a tap (`sound.unlock()` on every gesture, iOS parks it when hidden); the
  ring/silent switch needs `navigator.audioSession.type = 'playback'` (or a silent looping `<audio>`);
  and the mix was far too quiet (-28 dBFS riding, -47 standing still): `LEVEL` in `audio.js`.

### As CLAUDE.md had it (moved 2026-12-02, verbatim)

- **Pushback beep and haptic buzz** (the owner: "When I hit pushback there should be a slight
  beep, then haptic feedback as it approaches nosedive territory. That is what the real onewheel
  does"). The board decides: `sim.beep` (from 22 mph) and `sim.haptic` (0..1, from 25 mph to the
  nosedive speed); `Sound._warn()` plays one soft beep (the owner asked for "just one beep", twice
  "a bit quieter") and a pulsing buzz, `rumble.js` vibrates (Android) and rumbles a gamepad; the HUD
  says "Ease off — nosedive risk" past `sim.haptic` 0.5. `tests/physics.test.mjs`. Details: `sound.md`.
  Then "Also there is no haptic feedback in the controller when I hit pushback": made firmer (`rumble.js`). Later "remove the first pushback beep": no 22 mph sound (the pulse stays). "lower the volume of the pushback "haptics"": the buzz sound is half (`Sound._warn`).

### As CLAUDE.md had it (moved 2026-12-02, verbatim)

- **Sound has to be heard on the phone's own speaker** ("I am not hearing sound"). Three things
  stood in the way, none checkable here; keep all three (a tap, the silent switch, `LEVEL`: `docs/features/sound.md`). The
  owner then said "the voices need to be louder": `VOICE_RMS` 0.11 / `VOICE_PEAK` 0.41, and the riding bed
  ducks to `DUCK` 0.4 under a spoken line. Later: "sound is not working from the start, i have to go in and adjust the sound to get it to work" (a controller ride start is no gesture: `sound.start()` on the first tap anywhere). Then "the sound is gone until i touch the screen again": pause only mutes. **There is no sound on / off
  control** (removed at the owner's request, 2026-11-29: no Sound button or M key, an old `tf-mute` ignored).

## Origin (moved from CLAUDE.md)

- Sound on the phone speaker: three things stood in the way, none checkable in the dev environment.

## Wind muted (2026-12-03)

The owner: "lets try muting the background "Wind" sound". `WIND_LEVEL` 0 in `audio.js` (the speed-rush noise, was 0.11 of full scale; set it back to 0.11 to restore). The forest bed's slow gusts (`this.bed`) are a separate sound and stay. A trial: ask whether to keep it off. (The quote is in CLAUDE.md, Quick facts, sound bullet.)

## Constant wind, second try (2026-12-03)

The owner, after `WIND_LEVEL` 0: "I am still hearing the constant wind noise". Two more sources were taken out: the tyre's rolling hush (`this.roll`, a band of noise that grows with speed: `ROLL_LEVEL` 0 in `audio.js`, was effectively 1) and the forest bed's 0.004 floor (its gusts stay). Not heard here (no speaker): if it persists, the next suspects are the motor's filtered saw (`motorGain`) and the grit's `gritTone` hush; ask which speed it is loudest at.

The owner, a third time: "i still hear the contant wind!  Get rid of it". Measured with `tools/soundlevel.cjs`-style analysis (headless, the speaker's analyser, nodes disconnected one by one at 7 and 11 m/s): `wind`, `roll` and `bed` were exactly silent, the grit's removal moved the level by 0.5 dB at most, and with the motor also disconnected the output was silent. So the remaining steady sound was the motor's hum (a saw and a triangle through a low-pass, pitch and level tracking speed), which reads as wind on a phone speaker. `MOTOR_LEVEL` 0 in `audio.js` mutes it (1 = the old hum; the pitch and level code is kept). The tyre grit is what is left at speed. Not heard here (no speaker): if a steady sound persists, ask which speed it is loudest at.

Then the owner, on the third wind report: "Oh the hum should stop when i step off the board.  That is what it is". So the motor hum is back (`MOTOR_LEVEL` 1) and is silent while the rider stands beside the board (`sim.stoodOff`, set each tick from `rider.stepOff.state === 'off'`; a new ride starts stood off, so it begins silent). Stopped but still on the board it keeps the quiet idle hum (0.2 of its level); say so if that should stop too.

## Learn to ride is calm

The owner: "i hear a wind noise in the tutorial.  Remove it."; then "birds are fine.  Just the constant white noise needs to go". The tutorial is an empty field with no tread, so `Sound.calm` (set from `TUTORIAL` in `main.js`) turns off the forest bed (slow gusts of low-passed noise) and the tyre-on-grass grit hush (`gritOut`, a continuous sandy noise whenever the wheel turns off the tread). Birds, the motor hum and voices stay. The speed-rush wind (`WIND_LEVEL` 0) and the tyre's rolling hush (`ROLL_LEVEL` 0) were already off. Not heard here: if a hiss remains, the next suspect is the motor hum (`MOTOR_LEVEL`).

## Motor level

The owner: "reduce the sound of the motor down by a little as well": `MOTOR_LEVEL` 1 to 0.7 (about 3 dB), everywhere.

## Buzz from 28 mph, quieter

The owner: "change the haptic buzz pushback sound to start at 28mph.  and lower the volume of it a bit." `V_BUZZ` 25 to 28 mph (the buzz sound AND the controller rumble start there, both read `sim.haptic`; Redwood's 25 mph cap stays under it), the buzz sound gain 0.65 to 0.5 of its curve (`Sound._warn`). The pushback beep (22 mph, HUD and rumble pulse only) is unchanged.

## In the background

The owner: "When the game goes to the background it does not stop the sound.  So non other browser game can use the sound." `Sound.hide()` (visibilitychange hidden, pagehide): mute, pause the silent keep-alive `<audio>`, `audioSession.type = 'auto'`, `ctx.suspend()`; `wake()` does nothing while `away`. `show()` (visible, pageshow) and `unlock()` (any tap) undo it; a paused game stays muted. `tests/audio.test.mjs`. Unverified here: whether iOS then releases the speaker to another app or tab.

## The buzz ramp, quieter, and an off switch (2026-12-04)

The owner: "also lower the volume down some more for the pushback warning.  for me, it is always on.  I think in workshop we could have some board tuning settings and turning off pushback warning could be one of them." And asked: "The pushback sound was faster.  Was that because it is starting later so it is already at the max warning?" Yes. `sim.haptic` rose from `V_BUZZ` to the nosedive speed; moving `V_BUZZ` from 25 to 28 mph cut that window from 5 mph to 2 mph on the flat (4 downhill) and to **zero uphill** (nosedive 28: instantly full), and `SPEED_SCALE` 1.25 makes the speed cross it quicker. So the pulses (5 to 14 Hz) and the gain went from nothing to full almost at once, and a rider cruising at 28 to 30 heard a loud fast buzz.

- **Fixed ramp**: `BUZZ_RAMP` 3 mph in `physics.js`: `haptic = max(clamp((sa - V_BUZZ) / BUZZ_RAMP, 0, 1), overload term)`, the same on every grade and either way of travel (`sa` is mirrored by `travelSign`). Zero below 28 mph, full at 31 (just past the flat nosedive). Redwood (25 mph cap) never buzzes. Thresholds, nosedive and falls are untouched.

| mph | flat (nose 30) before / after | down (32) before / after | up (28) before / after |
| --- | --- | --- | --- |
| 28.5 | 0.25 / 0.17 | 0.13 / 0.17 | 1.00 / 0.17 |
| 29 | 0.50 / 0.33 | 0.25 / 0.33 | 1.00 / 0.33 |
| 29.5 | 0.75 / 0.50 | 0.38 / 0.50 | 1.00 / 0.50 |
| 30 | 1.00 / 0.67 | 0.50 / 0.67 | 1.00 / 0.67 |
| 31 | 1.00 / 1.00 | 0.75 / 1.00 | 1.00 / 1.00 |

(Uphill the nosedive itself is at 28 mph, so the overload term of the haptic, which builds only past `noseV` while leaning on, is what warns there.)
- **Quieter**: `Sound._warn` gain `0.25 * (0.03 + 0.11 * level)` (was `0.5 * (0.055 + 0.085 * level)`): 0.0075 at the first moment (-11 dB) and 0.035 at full (-6 dB). The first moment is now nearly inaudible; the level, pulse rate and pitch rise together over the 3 mph. The buzz node is silent (gain 0) whenever the level is 0, so it is not held on while cruising; a speed wobble still buzzes (`speedWobble` is not the pushback warning).
- **Controller rumble**: `rumble.js` `BUZZ_MIN` 0.30 / 0.42 (was 0.40 / 0.55), new `BUZZ_TOP` 0.62 / 0.68 (was 0.85 / 0.90). The 70 ms pulse and cadence are unchanged. Not felt by anyone yet: if it is too faint on a pad, raise `BUZZ_MIN`.
- **Pushback warning Off** (Workshop, "Board tuning", `boardstyle.js` `TUNE_KEY` `tf-board-tune`): `Sound.pushbackWarning` mutes the pushback part of the buzz sound and `main.js feel()` sends 0 to the 'buzz' rumble channel (a speed wobble still buzzes). The HUD text "Ease off - nosedive risk", the 22 mph beep pulse (`rumble.play('beep')`: kept, as the owner only asked about the buzz), `sim.haptic` and the tutorial's pushback beat read the sim and are unchanged. Not verified by ear or by hand: nobody here could hear or feel it.

## Menu music bus (2026-12-05)

The title screen and the Workshop have a looping track (`public/assets/music/menu.mp3`): its own gain and duck, round the pause mute, `MUSIC_LEVEL`, `?music=`. Everything is in `docs/features/menu-music.md`.

## Master volume (2026-12-08)

The owner: "Need a volume slider in settings." (The 2026-11-29 removal of the Sound on / off button stands: there is no mute toggle; the slider at 0% is silent.)

- **Where**: the Settings step of the title screen (`#stepSettings`, a fifth group "Volume": `<input type=range id=volume>` 0 to 100, `aria-label="Volume"`, the % beside it in `#volOut`). The pause screen is the same `#menu`, so it is there too while paused. Fits with no scrolling at 390 x 664, 844 x 390, 874 x 292, 750 x 340 and 1280 x 720, title and paused (checked numerically and by screenshot, Original and Low-poly); the slider is 44 px tall.
- **Maths** (`src/volume.js`, pure, `tests/volume.test.mjs`): gain = v * v (perceptual: 50% is a quarter, about -12 dB, so the lower half is still useful), 0 is 0 and 100% is exactly 1. A controller or arrow-key step is 5% on the grid of whole percents (`stepVolume`), so stepping back up lands on exactly 100%. Saved as `tf-volume` ("0.85"); null, empty or junk is 100% (a fresh install never boots silent). `?volume=<0..1>` wins for that page and is not saved (moving the slider saves).
- **Audio** (`audio.js` `setVolume`, `this.vol`): one gain AFTER the compressor, `master -> mute -> comp (this.out) -> vol -> speaker`. Every route to the speaker goes through `this.out`, so the mix, the voices, grit, planks, beeps, siren, the menu music (`Sound.music`, adopted or fetched) and a tutorial card's voice round the pause mute all follow it. `LEVEL`, `VOICE_RMS` / `VOICE_PEAK`, `DUCK` and the music's mix are untouched; at 100% the new gain is exactly 1, so the output is today's bit for bit, and the compressor sees the same signal at any volume (the tone does not change with the slider, only the level). `tools/soundlevel.cjs` measures at `this.out`, before the volume. A change eases in over about 0.1 s (`setTargetAtTime`, 0.03 s constant, then set exactly at 0.3 s) so a drag never clicks. Set before `start()` it is kept and applied when the context is built. The pause still mutes its own gain (`mute`); `start()`, `unlock()`, `hide()` / `show()` and the silent-switch handling are unchanged.
- **Launch page** (`index.html` inline script, before the game code): its menu-music route got the same gain after its compressor (`g -> k -> v -> speaker`), `v.gain = vol * vol` from `volumeOf(location.search, localStorage tf-volume)`, a one-line copy of `startVolume` (`tests/volume.test.mjs` runs both on the same inputs). `Sound._musicAdopt` disconnects it (the game's `this.vol` takes over).
- **Input** (`main.js` `setVolume`, `navMove`; `padui.js` counts `input[type=range]` as a stop for the ring): touch and mouse drag the native slider (live, saved on every `input` event); with the ring on it, D-pad / left stick left and right step 5% (held: the menu repeat); the arrow keys do the same on the ringed slider, and a slider left focused by a click or drag takes the ring first (the slider's own keydown `preventDefault`s arrows, Home / End and Page keys, repeats included, so the keys have one path: `navMove`). Up / down move the ring on as usual and blur it. Checked: a held Up after a click moves the ring and leaves the volume; click, Down, Right moves the ring; click, held Right steps 5% a repeat.
- **Checked here** (headless Chromium, no speaker): tap, mouse drag, a real touch drag (CDP touch events: 90% to 39%), arrows, a fake standard gamepad (ring reaches it, right +5%, left -5%, held repeats down to 10%), every button still reachable (`__tf.pad.reach()`), saved across a reload, `?volume=0.4` overrides, the launch page's music gain 0.25 with 0.5 saved and the game's `vol` 0.25 after adopting it. The saved volume is given to `Sound` right after it is made (`main.js`), before any `start()` can build the context. **Not heard**: nobody can listen in the cloud container; the levels are numbers only. On the phone, check that 100% sounds as before and that the slider drags smoothly with a thumb.
