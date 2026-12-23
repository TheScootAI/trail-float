# A controller from the title screen to the end of a ride, with haptics

The owner, 2026-11-30: "Make sure you can use a controller from the opening menu all the way through
the game with haptic feedback."

Modules: `src/padnav.js` (the logic: which pad, which way, spatial focus, what each button does,
button names; no DOM, `tests/padnav.test.mjs`), `src/padui.js` (the focus ring and the hint bars),
`src/rumble.js` (every haptic: one effect table and one mixer; no DOM, `tests/rumble.test.mjs`),
`src/input.js` (reading the pad; `tests/input.test.mjs`), `main.js` (`padAct`, `doNav`, `padFrame`,
`feel`: one delimited block, plus `rumble.play` lines in the sim's callbacks).

## Why (docpass, 2026-12-12: the owner's intent, what was tried, the reasons for the numbers)

- **The owner's intent**: "Make sure you can use a controller from the opening menu all the way through the game with haptic feedback" with haptics; the right stick by angle: "So here is the issue i have with the controller.  If i push up and to the right fully, it should be the same as if i pushed full right dead center.  Any push left or right, regardless of angle should be the same." (`steerAxis`).
- **Rules from the owner**: RB / R1 is look-back, never jump; the riding sticks unchanged (CLAUDE.md Sticks).
- **Rumble stops** on pause, crash end, disconnect and a hidden page: a buzz must never be left running.
- **Open offers** (sensitivity, the left stick's leak, touch angles): `docs/next.md`.

## Before this change (the audit)

| Screen / action | Gamepad before |
| --- | --- |
| Loading screens, "Meeting the riders" | nothing to do (no input needed) |
| Error screen, Try again | no (touch / click only) |
| Title steps 1 to 4: rider chips and arrows, friend chips, Ride / Controls / Detail / Time / FPS / Full screen, summary buttons | no: no way to move between buttons |
| Next / Back / step tabs | no |
| Ride / Resume | yes, by accident: A pushed `'start'`, which started the ride from any step; Start resumed when paused |
| Workshop button and Workshop (swatches, Reset, Back, orbit, zoom) | no way in; once in, Start left it |
| Riding: sticks, jump hold / release, pull-back | yes (left stick y speed, right stick x steer, A, RB or RT (the right trigger is jump since 2026-12-01: "make right trigger be jump"; RB stopped jumping 2026-12-02 and became look behind: "R2 should be jump. R1 should be lookback"); the triggers are NOT speed since 2026-12-01: "Remove the use of R2 trigger for speed", "and L2") |
| Pause | yes, Start |
| Reset onto the trail (R) | yes, Y |
| Ride over: Ride again / Menu | Start = Menu only; no Ride again |
| Ambulance sequence | nothing to do (it plays out) |
| "Loading riders" (Ride disabled) | Start / A did nothing, correctly |
| Camera (C), FPS (F), units (U) | no; C cycles distance, third person only; F has the FPS button in the pause menu (now reachable) |
| Connect / disconnect | first pad in the list, whatever it was; unplugging mid-ride left the ride running; no hints |
| Haptics | the pushback buzz only (`haptics()`: phone vibrate, iOS switch tick, gamepad dual-rumble at up to 1.0) |

## The mapping now

The riding controls are listed in the game too: **Controls** on the Ride step (and paused), from
`padnav.js` `controlsHelp`, with this family's names (`menu.md`).

Names are Xbox's; a PlayStation pad (`gamepad.id` with PLAYSTATION, DualSense, DualShock or Sony's
vendor 054c) shows Cross / Circle / Square / Triangle (✕ ○ □ △), L1 R1 L2 R2, Options; a Nintendo
pad (Pro Controller, Joy-Con, vendor 057e) its own letters (its bottom face button, index 0, is B).
Only the W3C "standard" layout is used (a pad with another `mapping` is ignored; a fake with no
`mapping` field counts as standard).

| Screen | D-pad / left stick | A | B | X | Y | LB / RB | LT / RT | Right stick | Start |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Title / pause steps | move the ring (spatial) | press the ringed button (if the ring is hidden, the first press only shows it) | back a step (step 1 while paused: resume) | | Workshop | previous / next step | | | Ride (Resume when paused); on a step without the Ride button, go to step 4 |
| Workshop | move the ring over Back, Reset, the rail and bumper swatches | pick | back | | | | zoom out / in | look round the board (as dragging) | back |
| Riding | D-pad ← → the camera view, ↑ ↓ one camera step closer / farther (four steps, 2026-12-05; "Want it to just be a 4 step change when you pressed up and down on the dpad"; before, held zoom; it was Redwood's speed picker until 2026-12-03: Redwood rides on the sticks now); left stick y speed | jump (hold to preload, let go to jump; never a trick) | Trick: a body varial, Skyline only (2026-12-05: "The jump button for the body variable is screwing me up.  Make it a separate button.  The circle button should be the trick button."; `body-varial.md`); Redwood nothing | quick stop / step off (`step-off.md`) | reset onto the trail | LB taunt (a toggle: race / friendly, `taunt.md`); RB / R1 held: look behind (not a jump since 2026-12-02) | RT / R2 jump (past 0.35); LT nothing | steer (x only) | pause |
| Ride over (any reason: a nosedive or no health left; six tiles, two buttons) | move the ring between Menu and Ride again | press it | Menu | | | | | | Ride again |
| Error screen (Try again) | any fresh press of any button reloads (inline script in `index.html`, also from `hud.loadFailed`) |

Left stick y is speed and right stick x is steer, and nothing else, while riding (the owner's
decision). **Look behind** (the owner, 2026-12-02: "i want to press a button to have a look behind me
camera. r1 on the controller." then "R2 should be jump. R1 should be lookback. I am using a PS5
controller"; then "for the reverse camera just have it swtich to reverse, not spin around, that was
jarring"): hold RB / R1 (button 5; B on the keyboard) and the chase camera switches to the front of the
board looking back, a hard cut both ways; jump is A / Cross (button 0) and RT / R2 (button 7). Riding only: in the
menus RB is still the next step. On touch: the held Look button above Jump. Details: `controls.md` "Look behind". The right stick moving the Workshop's view is the Workshop's own little camera, never the
ride's (`input.orbitX/Y` are untouched).

Keyboard: arrow keys move the same ring in the title / pause steps and on Ride over (with OS key
repeat), Enter / Space press the ringed button once the ring shows (else they start the ride, as
before), Backspace is back (Menu on Ride over). In the Workshop the keyboard keeps Esc / P only
(Enter / Space do nothing there, as documented). Riding, the arrows keep leaning and carving.

**The ring** is a class (`.nf`) shown only while `body.navring` is set: a pad press or an arrow key
sets it, any pointer press clears it, so touch and mouse never see it. It starts on the step's own
selected chip, else Ride / Next (title), Ride again (Ride over), the rail guards' colour (Workshop),
and is put back there whenever the ringed button disappears (a step change). Moving: the nearest
button that way whose edge is no further off to the side than it is ahead (a 45 degree cone); the
distance along counts once, the offset across twice (none if they overlap across); no wrapping.
Holding a direction repeats after 0.4 s, then every 0.12 s. The stick engages at 0.5, lets go
under 0.35.

**Hint bars** (only while a gamepad is connected, `body.gamepad`): on the title screen
`A Select · B Back · LB RB Steps · Y Workshop · Start Ride` (Resume when paused) shares the build
line (`.mtail`; under 560 px wide the build id hides to make room); on Ride over
`A Select · B Menu · Start Ride again`; the Workshop's help line becomes
`A Pick · B Back · RS Look · LT RT Zoom` (shown on short landscape screens too).

## Connecting, losing, two pads

- Browsers expose a pad only after a button press on it: that press is not taken as a press (a
  pad's held buttons are seeded when it arrives) and the jump is held off until A and RT are let go.
  On a menu the ring appears at once on the default button, so the next A acts (a cold start rides
  with any button, then Start, Start; or A on the ringed Ride).
- Every pad press also calls `sound.unlock()`: whether a gamepad press counts as a user gesture for
  Web Audio (and for the Full screen button pressed by A) varies by browser and is unverified.
  So the pause never suspends the audio context (a muted gain): Resume or Ride by pad needs no gesture once sound has run (`sound.md`).
- `Input.pad` is the pad listened to: the current one while nobody uses another, else the first
  in use (a button down or a stick past 0.5). It is re-read by index every poll.
- The pad listened to disappears (null slot or `connected` false): `'padlost'` once; riding, the
  game pauses and the pause screen says "Controller disconnected. Press a button on it to carry on,
  or tap Resume."; its rumble stops. Nothing of it can steer on: pad values are read afresh each poll.
- After `reset()` (Ride, Resume, pause, blur) a held jump button must be let go before it jumps:
  A presses Ride, and its release would otherwise jump.
- Dead zone: round, 0.18 of the stick's throw, rescaled, each axis then clamped (full diagonals
  still reach 1); a stick resting at 0.12 both ways does nothing. Triggers: 0.06. Steering keeps its
  curve (`STEER_EXPO` 1.6).

## Haptics (`src/rumble.js`)

Strengths are the two motors (strong: the big low one, weak: the small fast one), 0..1, summed and
capped at **0.9** each. Every send is a dual-rumble of at most 120 ms, refreshed while it lasts
(a channel, and since 2026-11-30 a one-shot segment longer than 120 ms too: before that the beep's,
the crash's and the damage's long segments lapsed for up to a frame after 120 ms):
a stopped loop or hidden tab cannot leave a motor running. `stop()` zeros it at once and runs on
pause, the Workshop, the end of a fall (respawn), the Ride over screen's start, a fresh ride, a lost
pad, `blur` and a hidden page. Cruising rumbles nothing. `?nohaptics` turns all of it off.

One-shots (`play(name, scale)`; segments are ms, strong, weak):

| Effect | When | Segments (at scale 1) | Scale | Phone ms |
| --- | --- | --- | --- | --- |
| focus | the ring moves, a step tab, a Redwood speed change | 22: 0 / 0.14 | | — |
| select | a button pressed (A, B, Start, Y) | 40: 0.18 / 0.32 | | — |
| beep | the board's pushback beep (22 mph, `sim.beep` rising); was 70: 0.12 / 0.5, which the owner did not feel ("there is no haptic feedback in the controller when I hit pushback") | 150: 0.5 / 0.75 | | 70 |
| hop | a jump off plain ground | 60: 0.15 / 0.25 | 0.6 + 0.4 × preload | 15 |
| bonk | a bonk ("Bonk", "Bonk!") | 90: 0.62 / 0.55, 60: 0.2 / 0.15 | 0.4 + 0.6 × quality | 35 |
| maxBonk | "Max bonk!" | 110: 0.8 / 0.7, 80: 0.3 / 0.2 | | 45 |
| boost | "Boosted bonk!" | 70: 0.4 / 0.75 | | 25 |
| land | a landing over 1.5 m/s | 80: 0.7 / 0.45, 90: 0.25 / 0.12 | (impact − 1.5) / 4.5, 0.15..1 | 40 |
| stuck | "Stuck it!" | 45: 0.55 / 0.75, 55: off, 40: 0.3 / 0.45 | | 30 |
| knock | a rock, root or fast slab ridden into (`sim.onBonk`); a bounce off a trunk or boulder (`sim.onBump`) | 70: 0.65 / 0.5, 60: 0.2 / 0.12 | speed lost / 1.5 m/s + 2 × height, 0.25..1 | 30 |
| rut | a rut's sideways kick (`sim.onRut`; a kick that throws the rider is a fall, below) | 60: 0.35 / 0.3 | `rutScale`: kick / 0.15, 0.3..1 (felt from 0.02, thrown past 0.2) | 15 |
| nearMiss | a near miss | 40: 0 / 0.1, 50: 0.05 / 0.25, 60: 0.12 / 0.35, 70: 0 / 0.12 | speed / 8, 0.5..1 | — |
| damage | a fall that cost health (`sim.onDamage`, health.js), in place of `crash` | 110: 0.95 / 0.85, 180: 0.55 / 0.42, 260: 0.28 / 0.2, 340: 0.1 / 0.06 | `damageScale`: 0.45 + damage / 60, ..1 (18 at 15 mph: 0.75; 33 or more: 1) | 140 |
| crash | a wipe-out that cost no health (`?health=off`, an ambulance already coming) | 100: 0.9 / 0.85, 160: 0.5 / 0.4, 220: 0.25 / 0.18, 280: 0.1 / 0.06 | 0.55 + v / 12 (a 30 mph nosedive: 1) | 120 |
| over | the Ride over screen | 300: 0.25 / 0.2, 450: 0.15 / 0.12, 600: 0.06 / 0.05 | | — |

Each has a cooldown (focus 40 ms ... over 2 s). Channels (`set(name, level)` every frame, `feel()`):

| Channel | Level | Motors |
| --- | --- | --- |
| buzz | `sim.haptic` (from `V_BUZZ`, 28 mph since 2026-12-04, over `BUZZ_RAMP` 3 mph; 25 mph to the nosedive before) | pulsed: on `BUZZ_ON` 70 + 30 L ms, off 150 − 100 L ms; from `BUZZ_MIN` 0.4 / 0.55 at its first moment (no ramp from nothing) to 0.85 / 0.9 |
| preload | `sim.preload` while the jump is held on the ground | 0.04 + 0.22 L / 0 (a low rumble rising) |
| wobble | `sim.speedWobble`, phase `sim.swT × SW_HZ` (5 Hz) | the motors take turns: 0.35 + 0.45 L / 0.08, then 0.08 / 0.3 + 0.4 L |
| siren | the ambulance arriving, nearer is more (150 m to 0) | a 0.8 Hz pulse up to 0.1 / 0.22 |

Friends' whoops and falls do not rumble. Phones (no gamepad): one-shots with a phone time call
`navigator.vibrate` (at most one every 120 ms); the buzz (and a speed wobble) pulse it with the
cadence the old `haptics()` had; iPhone gets only the old iOS 18 switch tick for the buzz.

## Platforms (not verified on hardware)

- Rumble uses `gamepad.vibrationActuator.playEffect('dual-rumble', …)` (believed: Chrome, Edge and
  other Chromium browsers), falling back to `gamepad.hapticActuators[0].pulse()` (believed: some
  Firefox builds) when there is no `playEffect`; both from memory, not checked against a compat
  table. Promises they return are caught (a preempted effect rejects).
- Not checked: whether the Gamepad API (and its rumble) works inside the claude.ai artifact's
  iframe, where the owner plays; the GitHub Pages site is a plain page.
- Safari / iOS: whether `playEffect` exists for MFi, Xbox or PlayStation pads was not established:
  MDN marks the API as not Baseline and caniuse lists iOS Safari without `canPlayEffectType` through
  26.5. The code feature-detects and does nothing where it is missing. `navigator.vibrate` does not
  exist on iPhone Safari, so a phone without a controller there feels only the switch tick.
- Pads are found by polling `navigator.getGamepads()` every frame (no `gamepadconnected` listener is
  needed); a browser shows a pad only after a button press on it.

## How it was checked

Unit tests: `tests/padnav.test.mjs`, `tests/rumble.test.mjs` (fake clock and actuator: magnitudes,
the 0.9 cap, cooldowns, short sends, `stop()`, the old `pulse()`, rejected promises, phones,
`?nohaptics`), `tests/input.test.mjs` (drift, arriving, lost, two pads, the jump latch, arrow keys).
In headless Chromium with a scripted fake `navigator.getGamepads` (an init script returning a pad
object whose `vibrationActuator` logs its calls), `?frames=3`, and `window.__tf.pad`:
`step(dt)` polls the pad and runs one frame of the controller's work (the stopped loop polls
nothing), `reach()` lists the buttons on the current screen from which the four directions cannot
reach every other one (should be none). Every screen was driven by D-pad / A / B / Start / LB / RB /
Y at 390 x 664, 844 x 390 and 874 x 292: every button reachable from every button on all four
steps, the Workshop and Ride over; no scrolling with the hint bar; a pick on each step, a Workshop
colour, orbit and zoom, ride, Redwood speeds, pause / resume, disconnect / reconnect, the ambulance
to Ride over and Ride again; rumble never over 0.9 nor a send over 120 ms, a reset after pause. Once
also through the real loop (no `?frames`): wake, Start, Start rides, Start pauses. Not verifiable here: a real controller's feel, rumble strength on
hardware, Safari / iOS behaviour, phone vibration.

## Merged with main (health, ruts, slow areas)

- A fall is felt **once**: `fallFeel(damage, v)` in `rumble.js` picks `damage` (by the health it cost)
  when there was any, else `crash` (by speed). `onCrash` plays `crash` only when no damage was felt;
  `sim.onDamage` plays `damage`. `__tf.health.damage()` calls `sim.onDamage` too, so a drive feels it.
- Ruts: `sim.onRut(kick)` plays `rut` scaled by `rutScale(kick)`; a kick that throws the rider is a
  fall (cause `rut`) and is felt as one.
- Fords, boulder gardens, splits: a slab met fast knocks through `sim.onBonk` (`knock`), a slab bonked
  through `sim.onPop` (`bonk`). A boulder (or a trunk) met at `CRASH_TREE` 3.2 m/s or more is a fall
  (cause `rock`, felt as one); slower, the board bounces off and `physics.js` now calls
  `sim.onBump(closing speed, kind)` once per bounce (over 1 m/s): `main.js` plays `knock`, vn / 3.2,
  0.3..1 (`tests/slowareas.test.mjs`: every garden at 2.6 m/s bumps without a fall).
- The speed wobble's look was toned down on main; the `wobble` channel still follows `sim.speedWobble`
  and alternates its motors at `sim.swT * SW_HZ`.
- The HUD health meter (top left) is only shown while riding; the hint bars only on the menus, the
  Workshop and Ride over (the HUD is off there). Checked at 844 x 390, 390 x 664 and 874 x 292: no
  overlap, no scrolling; Ride over reached both by a 31 mph nosedive and by a health knockout.

## First run: the pad does nothing on the title screen (2026-11-30)

The owner: "when i first start the game the controller does not control the menu. Once i start a ride it works and it works to navigate from the pause menu." Cause (not reproducible here; headless with a faked pad the menu works): a browser gives gamepads only to a page that has focus, and in the claude.ai frame the page has none until the first click or tap (starting a ride is that tap). Fix: while no pad is seen and `!document.hasFocus()` the title screen's hint bar says "Using a controller? Click or tap the game once, then press a button." (`padui.hints` ctx.unfocused, `body.padask`); it goes away on focus. Unverified on a real pad.

## Summary moved from CLAUDE.md (2026-12-01, verbatim)

Menus: a focus ring the D-pad / left stick / arrow keys move (A select, B back, LB RB steps, Y Workshop, Start ride); Redwood speed on the D-pad; rumble for events (a fall once: by its health damage, else speed; ruts by the kick).

## Back goes right to the forward button (2026-12-01)

The owner: "when I am on the back button on the meno and press right on the stick it should go to the Resume/Start Ride button.  Right now I have to go up and over."

Cause: `nearest()` scored every candidate by gap + 0.1 x ahead + 2 x across. Back and Next / Ride sit on the footer row but a whole screen apart (844 x 390, step 2: Back at x 16, Next at x 726, 710 px of gap), while a chip in the row above (Pixie, x 485) has a smaller gap and only 80 px across, so it scored 572 against Next's 673: right from Back went up and over. Fix (`padnav.js`): going left or right, a button in the same row (overlapping at least half the smaller height) always wins, the nearest of those; with none in the row the old rule applies, and up / down are untouched. Left from the forward button goes back to Back the same way. Pinned in `tests/padnav.test.mjs` with the real rectangles of every step at 844 x 390, 390 x 664 and 874 x 292 (read with `getBoundingClientRect` through `tools/shotset.cjs`: `t.menu.go(step)`), plus a reachability sweep of each. The paused menu uses the step 4 layout with the same footer (Resume is the `start` button), so it is covered by the step 4 rectangles. Unverified: a real pad (headless only).

## LB / L1 while riding: the taunt (2026-12-02)

The owner: "And I want a way to taunt the friends. L1 on the controller should give them a verbal taunt and then they will
ride more aggressively and it will feel more like a race. Press it again to verbally move back to a friendly pattern."
`padnav.js` ACTIONS.riding `lb: 'taunt'` (the press edge `pad:lb` input.js already sends, one per push; holding it does
nothing more), G on the keyboard. The menus keep LB / RB for their steps; RB riding is still only the held jump. Main.js
debounces (`Taunt`, 0.5 s) and ignores it Solo or while the ambulance has the ride. One short double-tap rumble
(`rumble.js` EFFECTS.taunt, 70 + 50 + 60 ms). On touch: the Taunt button up-left of Jump (hidden Solo; `controls.md` "Touch buttons"). Riding has no hint bar, so the
button is listed in this table and in the desktop key hint (`G taunt`). Everything else: `taunt.md`. Unverified on a
real pad (LB on Xbox, L1 on PlayStation, L on Nintendo are all standard index 4).

## Redwood on the sticks (2026-12-03)

The owner: "Let's change redwood mode to not have the speed selections on the left.  It controls the same as Skyline, except the max speed is 25 so there is no worry of nosedive." The D-pad's speed steps and X's STOP while riding are gone (`padnav.js` `ACTIONS.riding` is Start, Y, LB; `stepSpeed` removed); Redwood is the left stick's speed like Skyline, capped at 25 mph (`docs/features/controls.md`).

## X / Square while riding: quick stop and step off (2026-12-03)

The owner: "Is it possible that when a rider stops he steps off the board ... Or maybe there is a button to do it, which
would allow us to try to perform a quick stop. and then when I press forward he puts his front foot back on and goes."
`padnav.js` ACTIONS.riding `x: 'stepoff'` (the press edge `pad:x`; key X is the same action from `input.js`), handled by
`main.js` `doStepOff()` (riding only, never with the ambulance or behind a fade): moving it slams the tail down and scrapes
to a stop (the `scrape` rumble channel comes with it, from `sim.tailScrape`), stopped it
steps off at once, off it steps back on. X was free (it did nothing riding since Redwood lost its speed picker, and
`tests/padnav.test.mjs` pinned that; it now pins `x: 'stepoff'` and the D-pad still nothing). In the menus X still does
nothing. No rumble of its own. On touch: the Stop button down-left of Jump (and standing still the rider steps off by itself). Everything else:
`step-off.md`. Unverified on a real pad (none here).

## B / Circle while riding: the Trick button (2026-12-05)

The owner: "The jump button for the body variable is screwing me up.  Make it a separate button.  The circle button should
be the trick button." `padnav.js` ACTIONS.riding `b: 'trick'` (the press edge `pad:b`: a held Circle is one trick; key V
is the same action from `input.js`; on touch the Trick button under Jump), handled by `main.js` `doTrick()`: riding, Skyline,
not the tutorial, on the board (not stepped off or stopping), not down, rising, respawning or with the ambulance; then
`sim.trick()` (`physics.js`; `body-varial.md`). Every other screen keeps B as it was (title and pause steps: back; Workshop:
back; Ride over: Menu; Times: close), so a Circle pressed on the pause screen goes back and never tricks on Resume (pause
also drops a press not yet taken). The jump (A / Cross, R2) never does a varial now. Rumble as before (`hop`, light, at
the spin's start). `tests/padnav.test.mjs`, `tests/input.test.mjs`. Unverified on a real pad (none here).

## D-pad while riding: camera views and zoom (2026-12-05)

The owner: "...but it makes me want a button where I can change camera perspectives now!"; then, of the mouse wheel's zoom,
"NO WAY!  I did not know I could control camera zoom!  Ok, I want that on controller too!". Riding, the D-pad was free (it
did nothing since Redwood lost its speed picker). **D-pad right** (button 15) is the next camera view, **left** (14) the one
before (`padnav.js` ACTIONS.riding `right: 'camview'`, `left: 'camprev'`, `main.js` `camView`); **up / down held** (12 / 13)
zoom in / out at `ZOOM_PAD` 3 m/s (`input.padZoom`, applied in `main.js update()` riding only, never in the menus, paused,
under a tutorial card or in the Workshop, whose LT / RT zoom is its own). Same 2.2 to 11 m clamp as the wheel. The sticks are
untouched (`Input._sticks()`; R3 was not used: it is a click of the steering stick and would go off while carving). In the
menus the D-pad still moves the ring. The Controls screen lists both rows (`controlsHelp`). Details: `controls.md` "Camera
views and zoom". Unverified on a real pad (none here).

## Rules that must not break (moved from CLAUDE.md)

Must not break: RB / R1 is look-back, never jump; riding sticks unchanged (the right stick looks round only in the Workshop); every send is short and `stop()` runs on pause, crash end, disconnect, a hidden page; no rumble while cruising; the menus still fit with the hint bar.

Moved from CLAUDE.md 2026-12-03, full text: Must not break: RB / R1 is look-back, never jump; riding sticks unchanged (the right stick looks only in the Workshop); every send is short and `stop()` runs on pause, crash end, disconnect, a hidden page; no rumble while cruising; menus fit with the hint bar.


Moved from CLAUDE.md 2026-12-03, full text: Must not break: RB / R1 is look-back, never jump; riding sticks unchanged; every send is short and `stop()` runs on pause, crash end, disconnect, a hidden page; no rumble while cruising.

Original CLAUDE.md text, before the 2026-12-03 trim (`;the rest in the write-up` boilerplate dropped everywhere):

```
Must not break: RB / R1 is look-back, never jump; riding sticks unchanged; `stop()` runs on pause, crash end, disconnect, a hidden page; the rest in the write-up.
```

## The launch page (style select)

**The tiles are gone** (2026-12-23, `menu.md`): D-pad / left stick / arrows up and down move between Let's Float! and Learn to ride only, A / Enter / Space / Start press the focused one (Let's Float! until moved), left / right do nothing. The rest of this section, and the grid rows under Low-poly's focus ring, are history.

Owner: "Using the controller on the style select screen I can not go up and down, so I can not get to the Let's Float or Tutorial buttons". D-pad or left stick up / down (and the arrow keys) move between the style tiles, Let's Float! and Learn to ride (`row` in `index.html`'s launch script, a `.focus` outline); left / right pick a style; A / Enter act on the focused row (Learn to ride = the tutorial), Start floats. Checked headless with a mocked gamepad against the built page (the dev server has no bundle, so the launch handlers do not attach there).

## Low-poly's focus ring

Owner: "Low Poly, the menu items do not highlight when selected.  I have no idea what I am selecting with the controller." The cut-corner `clip-path` of Low-poly's buttons clipped the `.nf` outline away, and its orange accent is the buttons' own colour. A focused button now drops the clip and gets a dark ring inside a light halo (`index.html`, `html[data-style='lowpoly'] body.navring .nf`). Checked in a screenshot (844 x 390) by putting `.nf` on a chip and the Workshop button; not with a real controller.

Then: "when using the controller for style select, i can not press up to get to the top row": the six tiles are a grid three across, so up / down first walk its rows (selected tile ± 3), and only past the first or last row go to / from Let's Float!. A tile's row is no longer lost on up from the buttons: it returns to the selected tile.

## Pushback buzz rumble, lower (2026-12-04)

The owner: "also lower the volume down some more for the pushback warning." The 'buzz' channel (`rumble.js`): first-moment strength `BUZZ_MIN` 0.30 / 0.42 (was 0.40 / 0.55), full `BUZZ_TOP` 0.62 / 0.68 (was 0.85 / 0.90), over a fixed 3 mph from 28 mph (`physics.js` `BUZZ_RAMP`). The Workshop's "Pushback warning" Off sends level 0 to this channel (a speed wobble keeps its own). `tests/rumble.test.mjs` floor is 0.25 / 0.35. Not felt on a real pad.

**D-pad up / down are four steps (2026-12-05).** The owner: "the camera changes are not in for the d-pad.  Want it to just be a 4 step change when you pressed up and down on the dpad". Up = one view closer, down = one view farther (`camnear` / `camfar` in `padnav.js`; `camStep` in `main.js`; stops at Closest and Farthest, no wrap); left / right still cycle the views round. `input.padZoom` is always 0 now (the held D-pad zoom is gone; the wheel still zooms).

## As CLAUDE.md had it before the docs review (2026-12-05, verbatim)

Lines shortened, regrouped or corrected in CLAUDE.md on 2026-12-05 (every owner quote stays there), as they stood.

From "Controller":

```text
(the owner: "Make sure you can use a controller from the opening menu all the way through the game with haptic feedback".) `padnav.js`, `padui.js`, `rumble.js`, `input.js`; `tests/padnav.test.mjs`, `tests/rumble.test.mjs`, `tests/input.test.mjs`.
```

Right stick steering (`steerAxis`, `input.js`): the side is the direction and how hard the stick is pushed is the amount, at any angle (up-and-right fully = right fully; the owner: "Any push left or right, regardless of angle should be the same."); straight up / down steers nothing, the angle eases in from 10 to 35 degrees off the vertical (`STEER_ANGLE0` / `STEER_ANGLE1`); the Workshop's Board sensitivity scales it: `workshop.md` "Board sensitivity".

## The Volume slider (2026-12-08)

The Settings step's master volume ("Need a volume slider in settings."; `docs/features/sound.md`, "Master volume") is a stop for the ring: `padui.js` `shown()` takes `button, input[type=range]`. With the ring on it, left / right (D-pad, left stick, arrow keys; held: the usual repeat) change it in 5% steps instead of moving the ring (`main.js` `navMove`), with a `focus` rumble per step; up / down leave it. A (Cross) on it does nothing. Checked headless with a fake standard pad; `__tf.pad.reach()` still finds every button reachable.
