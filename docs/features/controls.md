# Controls: sticks, Redwood (Easy) and Skyline (Advanced), pause

The full text, moved verbatim from CLAUDE.md ("How the owner works"). The owner's decision and quotes also stay in CLAUDE.md, which wins if the two ever disagree. Paths are from the repository root.

Every riding control is listed in the game: **Controls** on the title screen's Ride step (and paused), one table in `padnav.js` `controlsHelp` (the owner, 2026-12-03: "need to add what the controls are to the start screen and anywhere else we have controls listed"; `menu.md`). A control added or moved changes there, in `README.md` and in the settings step's short lists (`index.html` `.keys`).

## Why (docpass, 2026-12-12: the owner's intent, what was tried, the reasons for the numbers)

- **Sticks do speed and steering, nothing else**: the owner tried sticks moving the camera and called it "nuts" (CLAUDE.md, Sticks). One mapping for gamepad and touch (`Input._sticks()`).
- **Curved steering** (`STEER_EXPO`): the linear stick was "a tad too sensitive".
- **Jump on R2, look back on R1**: the owner's PS5 controller (CLAUDE.md quotes); never RB for jump.
- **Look behind is a hard cut**: "for the reverse camera just have it swtich to reverse, not spin around" (the 0.25 s swing was jarring).
- **Redwood (Easy)**: first a 13 mph hold, then a 10 / 15 / 20 mph speed picker, both superseded by the owner's "It controls the same as Skyline, except the max speed is 25 so there is no worry of nosedive." (`REDWOOD_MAX` 25). Gentler steering for Redwood was tried and reverted ("That steering change to redwood makes it to hard to turn.  Revert it"). No rock wobble on Redwood (the owner).
- **Slow turns** (`lowTurn`, under 10 mph): "When under 10mph it turns way to sharply".
- **Camera views**: four steps on the D-pad, the owner's ("Want it to just be a 4 step change when you pressed up and down on the dpad").
- **Bonks**: the owner's own description of a real bonk (CLAUDE.md "Jumping"); the release is the jump; the windows (0.14 s before to 0.1 s after) and `SW_HZ` 2.2 (the wobble was "like a spaz" faster) are tuned to the owner's reports.

## Sticks and touch

  - **Redwood (Easy) steers from anywhere on the touch screen** (the owner: "When in redwood mode there should only be the right stick for turning no matter where i touch. On the phone i tend to grab in the middle and sometimes it is the left stick and i can't turn"): `Input.steerOnly` (set by `setControls`) makes every touch the steering stick; Skyline still splits the screen at the middle. Pinned by `tests/input.test.mjs`. **A touch can never stick** (the owner: "Sometime the stick won't appear and i can't turn"): a lost pointerup left a stale id in the stick's slot and every later touch was ignored; now a new touch replaces the occupant in Redwood (one stick) or one silent for 1.2 s in Skyline, and `Input.reset()` (pause, start, blur, pagehide, hidden page, `lostpointercapture`, no finger left on the document) frees both sticks and the jump button.
    **Superseded 2026-12-03** (Redwood rides on the sticks like Skyline now: see Control modes below): `main.js` no longer sets `Input.steerOnly`, so touch splits the screen at the middle in both modes (left thumb speed, right thumb steer). The capability and its tests stay in `input.js`; nothing turns it on.
  - Sticks (gamepad AND the two on-screen touch sticks, one mapping in
    `Input._sticks()`): left stick up/down = speed, right stick left/right = steer,
    and **nothing else**. Sticks moving the camera was tried and rejected ("nuts"). (Knocked out, waiting for the ambulance, nobody rides: the right stick and a touch drag look around then: `ambulance.md`.)
    Pinned by `tests/input.test.mjs`. Jump is Space, gamepad A (Cross) or the right trigger (R2; RB / R1 is look behind since 2026-12-02), and an on-screen
    button on touch screens (right edge, centred a little below mid-screen: the owner
    asked for it there). The jump is only a jump: the body varial has its own Trick button, gamepad B / Circle, key V
    and the touch Trick button under Jump, Skyline only (the owner, 2026-12-05: "The jump button for the body variable is
    screwing me up.  Make it a separate button.  The circle button should be the trick button."; `body-varial.md`).
    Stick steering is curved (`STEER_EXPO`) because the linear
    stick was "a tad too sensitive".

## Low-speed turning (under 10 mph)

The owner, 2026-12-05: "When under 10mph it turns way to sharply". Full stick used to turn at the grip-limited rate
`min(PIVOT_RATE 2.3, A_LAT_TRAIL 6 / speed)`: at a walk 2.3 rad/s (132 deg/s, a 0.4 m circle). Now `physics.js`
`lowTurn(speed)` scales the ground yaw rate below `LOW_TURN_V` 4.47 m/s (10 mph): on the tread, full stick turns at
`LOW_TURN_RATE` 1.0 rad/s from a standstill to a walk, rising (smoothstep in speed) to the old 1.34 rad/s at 10 mph. At
and above 10 mph the factor is exactly 1, so the ride there is bit for bit as before. `LOW_TURN_RATE` is the knob
(higher: sharper at a walk and in the ramp up to 10 mph).

Full stick, flat tread, the player's board (measured with `BoardSim.step`, `tests/physics.test.mjs`):

| speed | before: yaw rate, radius | now: yaw rate, radius | factor |
| --- | --- | --- | --- |
| 1 m/s (2.2 mph) | 2.30 rad/s, 0.43 m | 1.04 rad/s, 0.96 m | 0.45 |
| 2 m/s (4.5 mph) | 2.30 rad/s, 0.87 m | 1.14 rad/s, 1.75 m | 0.50 |
| 3 m/s (6.7 mph) | 2.00 rad/s, 1.50 m | 1.26 rad/s, 2.39 m | 0.63 |
| 4 m/s (8.9 mph) | 1.50 rad/s, 2.67 m | 1.33 rad/s, 3.00 m | 0.89 |
| 4.47 m/s (10 mph) | 1.34 rad/s, 3.33 m | 1.34 rad/s, 3.33 m | 1 |
| 4.5 m/s (10.1 mph) | 1.33 rad/s, 3.38 m | 1.33 rad/s, 3.38 m | 1 |
| 5 m/s and up | unchanged | unchanged | 1 |

**The player's board only** (`BoardSim.lowTurn`, set in `main.js`; off by default). Friends, traffic and the tests'
plain sims ride bit for bit as before, and their steering gain (`aimOffset`, `laneOffset`) is unchanged, so it still
matches their boards. Tried on every board first: a friend turning round on a long bridge's deck to go back to a fallen
player then went into a rail (`tests/longbridge.test.mjs`), and every friendly ride's hash moved
(`tests/taunt.test.mjs`); giving it to friends needs `buddy.js` turn-around work first.

On the player's board the factor scales:
- off the tread and on a bank (it multiplies whatever the grip / bank cap allows);
- a rut's pull on the wheel (`RUT_PULL`, `RUT_ALIGN`), so steering out of a rut at a walk is as easy as it
  was relative to the groove (without it, half stick at 2.5 m/s took up to 8 m or never got out; now 2 to 3 m),
  and a free wheel is still held (`tests/longsteep.test.mjs`, the player's board at 2.5 and 4 m/s).

Redwood (`REDWOOD_STEER`) and the Workshop's steering sensitivity shape the stick before this, so they still apply.
Riding switch is the same (`speed` is `|v|`). In the air nothing changes (`AIR_CARVE`). Tests: `tests/physics.test.mjs`
"low-speed turning". Side effect: full lock at a walk leans the body out less (a wider circle, less lateral
acceleration). Not verified on a device: how it feels on the phone's or the controller's stick.

## Look behind (RB / R1, key B)

- The owner, 2026-12-02: "i want to press a button to have a look behind me camera. r1 on the controller." then: "R2 should be jump. R1 should be lookback. I am using a PS5 controller". **Hold** gamepad RB / R1 (standard button 5) or the B key to look behind; let go to come back. RB / R1 is no longer a jump (Cross / A, button 0, and R2 / RT, button 7 past 0.35, are). `input.lookBack` (input.js), gated in `main.js` `tick()` (riding only; never while crashed, in a fall, respawning or with the ambulance), drawn by `camera.js`. Pinned by `tests/input.test.mjs` and `tests/lookback.test.mjs`. In the menus RB / R1 is still the next step (`padnav.js`); L1 (button 4) is not used here (another job). On a touch screen: hold the **Look** button above Jump (2026-12-03; "Touch buttons" below).
- The owner, 2026-12-03: "for the reverse camera just have it swtich to reverse, not spin around, that was jarring". It is a **hard cut** both ways, no swing and no fade (it was a 0.25 s swing round each way, 1.5 s back after a crash: `LOOK_IN`, `LOOK_OUT`, `LOOK_CRASH_OUT`, `stepLook`, `easeLook` are gone). The frame it is held the camera is at the front of the board (`lookBackPose`: the chase yaw + PI), `LOOK_RISE` 0.45 m higher, looking at a point `LOOK_BEHIND` 1.5 m plus the usual lead behind the rider, so the trail behind, friends and traffic show past him; the frame it is let go (or the rider crashes: the camera itself refuses while `sim.crashed`, and main.js lets go) it is behind again. On the frame it changes (`cut` in `ChaseCamera.update`) every smoothed part of the arm jumps with the pose instead of easing from the other one: the look-at point (`target`, damped at 14 / 8 1/s), the arm's length (`dist`, which grew back at 2.2 1/s: about a second of creep) and its height (`pos.y`, 7 1/s). The fall-follow point (`FALL_FOLLOW`) is the rider's own position until a crash and is not part of the pose; the speed edge blur depends on speed only (`speedblur.js`), radial and symmetric. Behind is opposite the way of travel (`travelYaw`, so riding switch it looks toward the nose; in the air the flight path). The trunk-clearance (`segmentBlock`) and ground-clearance logic run on the reversed arm as on the normal one, and looking back the arm also stops `LOOK_SHORT` 0.9 m short of a friend within `LOOK_CLEAR` 0.7 m of its line (`armClear`; friends lead 4 to 8.5 m ahead, the arm is about 3.7 to 4.3 m), so the camera never sits inside one. Forest and ground cover re-cull in the same frame (`present()` runs after `tick()`; any turn past `CULL_TURN` rebuilds at once, only far cells not yet grown are budgeted), so the first frame looking back has the forest behind (screenshot). Shake and the roll into the carve are off while looking back (from the front the roll would read mirrored). HUD and subtitles stay. `snap()` (respawn, new ride) clears it. Debug: `__tf.lookDbg.force = true`.
- Checked: `tests/lookback.test.mjs` drives `ChaseCamera` itself in Node (a real three camera, a forest that blocks nothing): in front on the first frame held and steady after it (fails without the cut snaps: the look-at point glided), behind on the first frame let go, a crash cuts back, `snap()` clears it. Screenshots (software GL, z 300, two friends): the riding frame, the first frame held, a second later, the first frame let go. The cut frame was also drawn the live loop's way (terrain, forest, cover, water and env updated unforced, as `present(dt, false)`, not the forced rebuild `__tf.run` does), Low and High: the same trees, cover and ground behind as the forced frame (the image differences are the rider's few centimetres and sway), so nothing behind pops in after the cut there (cells just ridden past are still cached). Earlier (the swing): the start, a forest, friends ahead and behind, riding switch, a crash while held. Not checked: a real DualSense's feel (no gamepad here), frame rate on the cut frame's re-cull (no GPU here), look-back in the air (the arm follows the flight path as always).

## Camera views and zoom (C, D-pad, the Cam button, the wheel)

The owner, 2026-12-05: "Because I resized the screen and the camrea seems to have zoomed out quite a bit on me and I can't
get it back...but it makes me want a button where I can change camera perspectives now!" (after asking "Can I adjust the
zoom level of the camera?"); then, told the wheel zooms: "NO WAY!  I did not know I could control camera zoom!  Ok, I want
that on controller too!".

**The bug.** Measured headless (`__tf`, 1280 x 720 riding, then 844 x 390, 390 x 844, 1440 x 500, back): a resize changes
`camera.aspect` and nothing else; `distBase` stayed 3.7 m, and the rider's share of the screen's height is the same at every
shape (the vertical field of view is fixed, 58 deg plus the speed widening; `tests/camview.test.mjs`). What did throw the
camera out was the mouse wheel: `input.js` added a whole 0.6 m for every wheel event, whatever its size. A trackpad sends
dozens of tiny events per two-finger scroll, and a trackpad pinch (what a browser "zoom" gesture is) arrives as ctrl + wheel
events, so one small gesture took the arm from 3.7 m to the 11 m limit (reproduced: 40 events of 4 px, 3.7 to 11 m), the way
back overshot to 2.2 m, and nothing ever reset it (not a new ride, not a respawn). Which gesture the owner made is inferred,
not known. The fix: `wheelZoom(e)` follows how far the wheel turned (`WHEEL_NOTCH` 0.6 m per 100 px; lines and pages
converted; one event capped at 150 px; a pinch `PINCH_GAIN` 3 times a scroll): the same 40-event flick is now 0.96 m, a mouse
notch still 0.6 m. The zoom applies riding only (`main.js update()` drops it in the menus, paused and under a tutorial card),
and every camera-view press drops it, so the way back is always one press.

**The views** (`camera.js` `CAM_VIEWS`; third person only, decided): each is the chase arm's length and an extra height,
nothing else, so the orbit, the look-behind cut, the calm fall camera (`FALL_FOLLOW`), the trunk and ground clearance and the
speed widening all work as before in every view.

| View | Arm | Extra height | |
| --- | --- | --- | --- |
| Closest | 2.4 m | -0.1 m | the rider big |
| Normal | 3.7 m | 0 | the camera as it always was (default) |
| Far | 6 m | 0.5 m | more trail, the rider smaller |
| Farthest | 9.5 m | 1.1 m | the whole scene, high and back |

(2026-12-05: "for the camera on the dpad, it is fine to have a few presets.  The closest, the farthest and 2 in between.")

One press goes to the next view, in that order and round again: key **C**, gamepad **D-pad right** (left: the view before),
the touch **Cam** button under Jump. The new view glides in (the arm's length at the usual 2.2 1/s, the height at 2.2 1/s) and
its name shows as a toast ("Camera: Far"; a spoken subtitle on screen is not overwritten). Riding only, never under a
tutorial card (`camView` in `main.js`). The view is kept on the device (`tf-camview`, its id; storage read and written in
try/catch: none or an unknown id is Normal); the zoom is never kept, so a reload is always the view itself. The title
screen's backdrop is always framed as Normal (`chase.plain`, set in `tick()`): the rider and friends steps are laid out
for it; the ride glides out to the picked view.

**Zoom** on top of the view: the mouse wheel (`wheelZoom`) or (until 2026-12-05) gamepad D-pad up / down held (`ZOOM_PAD` 3 m/s, now unused: up / down are one-step camera presses, `controller.md`;
`input.padZoom`: read from buttons 12 / 13, not a stick, so `Input._sticks()` is unchanged and the sticks stay speed and
steer only). The arm (view + zoom) always stays within `ZOOM_MIN` 2.2 to `ZOOM_MAX` 11 m (`zoomed`). In the menus the
D-pad still moves the ring (`padnav.js` riding actions only: `right: 'camview'`, `left: 'camprev'`); the Workshop keeps its
own zoom on LT / RT. No touch zoom (no pinch: the screen is the two sticks).

Pinned by `tests/camview.test.mjs` (Normal unchanged; the order both ways; a press drops any zoom; the clamp in every view;
the views' length and height; plain; storage kept, broken or missing; the wheel's size; a resize keeps the rider's share of
the height; D-pad zoom and views, sticks unchanged; the Cam button one press) and `tests/padnav.test.mjs` (the riding
actions, the Controls screen rows). Checked headless: the four views at 844 x 390 (screenshots), C cycling and saving, the
view surviving a reload, a flick, a ctrl + wheel pinch and five mouse notches, the wheel and C doing nothing paused, the Cam
button's place (758..810 x 278..330 at 844 x 390, clear of Jump, Stop and the screen's bottom) and a tap on it. Not
checked (nothing here has them): a real trackpad's or mouse's feel, a real gamepad's D-pad, a real touch screen, frame rate.

## Quick stop and step off (X / Square, key X)

The owner, 2026-12-03: "Is it possible that when a rider stops he steps off the board and the board drops to it's resting
position. They can keep their rear foot on and take the other foot off and put their hands on their hips? Or maybe there is
a button to do it, which would allow us to try to perform a quick stop. and then when I press forward he puts his front foot
back on and goes." Standing still (under 0.3 m/s, no stick, no jump) for 0.8 s every rider steps off by themselves; the
button (gamepad X / Square, key X) slams the tail down and scrapes to a stop when moving (the front foot off just before it stops), steps off at once when stopped, back on when off. Any
stick or jump steps back on and is ridden the same step. Redwood and Skyline alike; on a touch screen the **Stop** button down-left of Jump ("Touch buttons" below). The
numbers, the pose and the rules: `step-off.md`.

## Touch buttons: Look, Stop, Taunt, Cam round Jump

The owner, 2026-12-03: "For the on screen controls, there is a jump button, which should be the biggest.  But how do i look
back, stop, taunt, etc?" Until then look behind, the quick stop and the taunt had no touch button ("the phone's screen is
full"). Now three smaller round buttons (52 px; Jump stays the biggest at 84 px) sit round Jump on the right edge, placed
from Jump's centre in `index.html` (`.tbtn`, `--dx` / `--dy`): **Look** directly above Jump, **Taunt** up-left, **Stop**
down-left. Shown only on a coarse pointer while riding (`body.riding`), like Jump; Taunt is hidden riding Solo (`body.solo`,
set in `main.js setFriends`) and lit (`.on`) while the friends race (`hud.race`). Measured with `tools/shotset.cjs` (touch):
none overlaps another, the pause button or the HUD at 844 x 390, 874 x 292 and 390 x 664.

- **Look**: held, `input.touchLook` feeds `input.lookBack` exactly as B / R1 (so `main.js` still gates it: riding only,
  never in a fall). Lets go on pointerup, pointercancel, pointerleave or lostpointercapture, and `Input.reset()` (pause,
  blur, hidden page, no finger left on the screen) frees it: a lost pointerup can never leave the camera looking back.
- **Stop**: one press = the action `'stepoff'`, the same as X / Square (`doStepOff()`).
- **Taunt**: one press = the action `'taunt'`, the same as G / L1 (`doTaunt()`: Solo does nothing).
- **Cam** (2026-12-05, directly under Jump, `--dy: 78px`): one press = the action `'camera'`, the same as C / D-pad right:
  the next camera view ("Camera views and zoom" above).

Each is its own element with `touch-action: none` (input.js `hold` / `press`): a finger on a button never becomes a stick,
and a stick's finger (captured by the canvas) never presses a button. Pinned by `tests/input.test.mjs` (Look held /
released / freed by reset, Stop and Taunt one action per press, a steering finger alongside) and `tests/padnav.test.mjs`
(the Controls screen lists them). Real touch is unverifiable here (no touch screen): headless screenshots only.

## Down a steep face: commit (left stick up, W)

Down anything steeper than about 37 % the tail drags unless you lean forward: the left stick up (W) dips the nose and
lifts the tail clear; braking (stick down) makes it worse, and stopping on a face goes down hard. The same sticks, no new
control; Redwood alike; riding switch mirrored. `tail-drag.md`.

While the tail drags the right stick turns nothing (the owner, 2026-12-10: "when your tail is dragging you should not be
able to turn.  if you try a little it just won't turn and if you try a little harder then you will bail"): inside
`TAIL_TURN_FREE` 0.35 of steer (0.25 at a full scrape) the board just holds its heading, the low-speed turn
(`lowTurn`) included; past it, after a 0.15 s grace, a strain fills and the rider goes down (cause `tail`,
`tailTurnFall`). In stick travel at Normal sensitivity (steer = stick^1.6): 0.35 is about half the stick, 0.25 about
42 %, `TAIL_TURN_BAIL` 0.6 about 73 %; at Gentle (top steer 0.55) only the sustained strain can throw you. The keyboard
steers at full (1.0): a key held through the grace and about 0.1 s more is a fall. Commit and the turn comes back.
`tail-drag.md`, "Turning with the tail down".

## Control modes: Redwood (Easy) and Skyline (Advanced)

- **Now (2026-12-03)**. The owner: "Let's change redwood mode to not have the speed selections on the left.  It controls the same as Skyline, except the max speed is 25 so there is no worry of nosedive."
  - **Same controls.** Both modes ride on the player's input as it is (`main.js` `tick(simDt, input)`; `drive()` and the held-speed input are gone): left stick / left thumb / W S up and down is speed, right stick / right thumb / A D steer, the jump button, the stick's bonk boost and pull-back landing save (`input.kick` passes through: with a speed stick there is no reason to take them away, and taking `kick` away would also take away the pull-back that sticks a hard landing). Touch splits the screen in both (`Input.steerOnly` is no longer set).
  - **The cap.** `controls.js` `applyControls(sim, mode)` (called by `main.js` `setControls`, and by the tests) sets `sim.vCap = REDWOOD_MAX` (`physics.js`, 11.18 m/s, 25 mph, next to `V_PUSHBACK` / `V_BUZZ` / `V_NOSE`) and `sim.wobbleFalls = false` for Redwood, `null` and `true` for Skyline. In `BoardSim.step` the lean asked for is capped before it is smoothed (so the rider's pose eases back too): toward the way of travel (`travelSign`, so riding switch the same) it may be at most `clamp((vCap - CAP_MARGIN - speed) / CAP_BAND, -1, 1)`: full lean up to 23.6 mph, neutral at 24.7 (`CAP_MARGIN` 0.12 m/s), braking past it (`CAP_BAND` 0.5 m/s). A lean the rider asks for that is less than the ceiling (easing off, braking) passes untouched. The nosedive's overload reads the capped lean too, so a board thrown in over `noseSpeed` (off a jump, or set there) brakes back with no overload (tested at 28, 34 and 40 mph). With `vCap` null (Skyline, the friends) the code path is the old one exactly (a plain branch, no new arithmetic).
  - **Gentler steering** (the owner, 2026-12-04: "Also maybe redwood should not only top out the speed but also make the turning less sensative so people don't go flying into the first tree."). `controls.js` `REDWOOD_STEER` 0.65 is set as `sim.steerGain` by `applyControls` (1 for Skyline, the friends and the tutorial). `BoardSim.step` smooths `steerShape(input.steer, gain)` (`physics.js`) in place of the raw stick: `s * (gain + (1 - gain) * s^2)`, so near the centre Redwood turns 0.65 of Skyline's per deflection (0.74 at half stick) and FULL stick is exactly Skyline's lock. A plain 0.65 gain was tried first and rejected: at 25 mph on the one z 0..8000 bend Skyline barely makes (s 818, r 16.3 m, the stick at full) it ran 7.1 m wider (4.4 m at 0.8, 2.75 at 0.85), because the board's yaw rate is grip limited and a gain scales that ceiling too; the cubic term gives the gentle line without losing the tightest turn (worst +0.01 m over Skyline across all 24 bends, each at 25 mph or its safe `trailSpeed` x 0.9). With gain 1 the maths is bit for bit the old (`s * (1 + 0)`), pinned by `tests/redwood.test.mjs`. Applies to the air carve and rut escape too (one steer variable). `input.js` untouched (still `STEER_EXPO`, the sticks' mapping). Test riders on a Redwood board ask for the stick that gives the turn wanted (`tests/helpers.mjs` `autopilotSteer` inverts the response), as a human leans on the stick when the board turns less; two tests of the lean and the bonk alone set `steerGain` 1 (`plainSteer`). Not felt on a stick or a phone: 0.65 is a starting value (a lower number is one constant).
  - **Pushback is unchanged**: from 22 mph the nose lifts as on Skyline (the HUD says "Pushback", the controller gives its one pulse). The haptic buzz starts at `V_BUZZ` 25 mph and the nosedive at `noseSpeed` (28 to 32 mph), neither of which a Redwood board reaches, so no "Ease off — nosedive risk" either.
  - **Measured** (the autopilot steering, stick full forward except where the bends ahead need slowing, `trailSpeed`): z 0 to 31200, every rock and root ridden into unprepared, forward and riding switch: 24.31 mph at the most (every frame, air included), no fall, no speed wobble, `haptic` and `overload` 0. Without rocks 24.30; hopping every rock and root with the stick forward 24.30. Above 22 mph the HUD says "Pushback" and the `pushback` chatter event can fire (Bart Miller's nods are tied to it, `chatter.js` BART), as on Skyline. Full stick settles at about 24.3 mph, not 25. Skyline at full stick over z 0 to 8000 reached 32.7 mph and nosedived 15 times (and 25 speed-wobble falls). From a standstill on the flat the lean eases off at under 3 a second and the board never slows by more than 1.5 m/s^2 above 21 mph; thrown in at 28 mph it brakes back under 25 within 6 s, never harder than 6 m/s^2.
  - **Behaviour change in Easy mode**: at full stick a Redwood rider now rides at up to 24 mph where the old one held 20 at most. In two stretches (z 10665 and 17362) the autopilot at that speed runs wide, 1.02 and 0.90 m off its line with no rocks at all (1.07 with them); Skyline at 22 keeps under 0.7 there. `tests/jump.test.mjs`'s long ride allows 1.3 m for Redwood (0.8 for the others). Friends racing after a taunt go up to 29 mph, so a Redwood player cannot out-run them in a race.
  - **Kept from the old Redwood**: no speed wobble from rocks or roots ("No rock wobble on redwood.": `wobbleFalls` false, as for the friends) and roots are the logs, no more (a root's heading kick over 20 mph is skipped when `vCap` is set, so a Redwood root never rocks the board; gated on `vCap`, not `wobbleFalls`, which many tests turn off for other reasons). The default for a new game (`tf-controls`, `?controls=redwood`).
  - **Dropped**: the speed picker (`#speedPick`, keys 1 2 3 and 0, D-pad up / down and X while riding, `tf-redwood-mph`, `?mph=`, `padnav.js` `stepSpeed`), the 13 mph hold (`redwoodThrottle` lives on as `controls.js` `holdThrottle` with `STEADY_SPEED` 13 mph: the tools' and tests' steady rider and the editor sections' bend limit, `sectioncheck.js`), and the steer-anywhere touch (above). `tests/helpers.mjs` `holdInput` is the old held-speed input, for tests that want a steady rider.
  - The start toast: "Redwood (Easy): top speed 25 mph, no nosedive". The settings help is the same for both modes now; the Controls buttons' titles say the difference.
  - Pinned by `tests/redwood.test.mjs` (the cap's place among the speeds; `applyControls`; full stick down the Sidewinder, the steep fall at s 5328 and the grand hill, forward and switch: under 25 mph and over 23.5, no fall, overload, buzz or wobble; Skyline on the same ride passes 28 and nosedives, and steps exactly as a plain board; smoothness; the same stick as Skyline under the cap; no wobble from a rock or root at 24 mph; the bonk identical to Skyline's), `tests/jump.test.mjs` (the long ride and the crooked-landing ride with Redwood at full stick), `tests/padnav.test.mjs` (no D-pad action while riding).
  - Not verified here: the feel of the cap on a phone or a pad (no touch, no gamepad), frame rate.

### Before (superseded 2026-12-03)


- **Control modes** (the owner: "add a simple control mode. You just go 13 mph and all you do is turn and jump. It is called Redwood (Easy) Mode. Current controls are Skyline (Advanced) mode"). `src/controls.js`: `redwoodThrottle(v)` is a proportional lean that holds 13 mph (`REDWOOD_SPEED`); `main.js` `drive()` gives the board the player's steer and jump with that throttle in place of the sticks / keys' own (Skyline, the default, passes `input` through untouched). The title screen's **Controls** row (`#controlsPick`, `data-c`) picks it, remembered in `tf-controls` (`?controls=redwood` forces it); `body.easy` hides the lean instructions (`.adv`) and a toast says so on starting. Friends keep their own pace (8 m/s, so they ride off and wait: see Friends). **Speed picker** (the owner: "For redwood mode have a speed selection on the left. 10.15.20 mph speeds to select"): `#speedPick`, (Bug once shipped: `Number(null)` is 0, which is Stop, so a fresh Redwood ride stood still and jump, which needs 1.2 m/s, did nothing: only parse a saved or `?mph=` value that exists.) four buttons on the left edge while riding in Redwood (`body.easy.riding`, all devices): 20 on top, 15, 10 at the bottom, then STOP (holds a standstill, not remembered; the owner: "10 mph in bottom and 20 on top and stop button at bottom"); keys 1 2 3 and 0, `REDWOOD_CHOICES` in `controls.js`, `redwoodThrottle(v, target)`; the pick is kept in `tf-redwood-mph` (`?mph=` forces it); 13 mph until one is picked. Pinned by `tests/redwood.test.mjs`. The LEAN tutorial sign still stands (it is the same trail for both).

## Jump: preload, release, boost

- **Hold to preload, let go to bonk** (the owner, 2026-11-29: "When i bonk, it should be, hold down jump to preload (the rider goes lower and lower) and then release jump right as i hit the rock for maximum bonk. If i also push the stick forward right at that moment I get an extra bonk boost."). The spec is the header of `src/rider/physics.js` ("Jumping"); pinned by `tests/jump.test.mjs` and `tests/redwood.test.mjs`.
  - The **release** is the jump, everywhere: plain ground, rocks and roots, kicker and drop lips. Every timing window (`JUMP_EARLY` 0.14 s before contact, `BONK_LATE` 0.1 s after, `LIP_LATE` 0.12 s after leaving a lip) is measured from the moment the button is let go. A tap (the tests hold 0.08 to 0.1 s) is exactly the old press: same hop, same bonk.
  - **A preload let go with nothing to bonk stands the rider up** (the owner, 2026-12-05: "If I preload and then release without hitting something to bonk, I should just stand back up, not actually ollie.  The board is to heavy for that."). `PRELOAD_HOP` false (`BoardSim.preloadHop`; `?preloadhop=1` brings the old ollie back, `?preloadhop=0` forces the stand-up). A release held past `PRELOAD_TAP` 0.12 s on plain ground: no `onPop`, no air, no toast or chatter; the crouch springs back up (`rider.js`), `sim.stoodUp` counts it. It stays loaded `JUMP_EARLY` 0.14 s (`lipWait`) in case the wheel is about to leave a lip: if it does (`_isLip`: the ground `LIP_GAP` 0.08 m below the board's own flight `LIP_LOOK` 0.15 s on, so a roller's crest at 20 mph is not one) it gets the lip hop with its charge. A release that waited for a rock that never came stands up too. Unchanged: a bonk (the release inside `JUMP_EARLY` / `BONK_LATE` of a rock or root, the boost too: tested bit for bit against the old ollie), the lip hop let go after the wheel left (`LIP_LATE`), coyote and the jump buffer (taps only), and a **tap still hops** (the owner spoke only of the preload: whether a tap on plain ground should hop is the open question for the owner). The friends never press jump. Tests (`tests/jump.test.mjs`): "a preload let go on a clear tread stands the rider up" (5, 10, 20 mph, switch, Redwood; a tap hops), "a preload still bonks exactly as before" (and the lip). Changed on purpose: "holding jump preloads" (now stands up; the old hop with `preloadHop`), "rolling off a drop" (a preload is let go 0.1 s before the lip, not 1.2 m; compared with a tap let go at the same spot), "a board that crashed in the air" (`preloadHop` true to get airborne), `tests/speedscale.test.mjs` "the board itself is as it was" (its 0.35 s holds ride with `preloadHop` true, as when pinned) and `levelHop` (likewise).
  - Holding on the ground charges `sim.preload`: 0 for the first `PRELOAD_TAP` 0.12 s, then linearly to 1 at `PRELOAD_TIME` 0.6 s; in the air it holds where it was. A full charge multiplies the launch by 1 + `PRELOAD_GAIN` (0.15). An early release that waits for its rock keeps the charge (and the crouch) until the wheel gets there.
  - Still holding when the wheel meets the rock is riding into it unprepared (speed lost, a jolt); letting go within `BONK_LATE` after is still a (weaker) bonk.
  - **Consequence** (2026-11-30; the spec is "Consequence" in the header of `physics.js`, the numbers in `docs/features/speed-feel.md`; `?consequence=0` turns it off): unprepared above 15 mph (`V_KNOCK`) a knock costs more (an 18 cm rock: 13% at 15 mph, 27% at 20) and rocks the board (`wobbleRoll`) for half a second with a small kick off the line; a glancing one (off its middle third) above 22 mph starts a **speed wobble** that throws a rider who keeps the lean on (cause `wobble`, 1.6 to 2.3 s) and dies away if they ease off (lean under `SW_EASE` 0.3) or slow under 18 mph. A timed bonk avoids all of it: the bonk is the answer to rocks. Friends ride with `obstacles` off and `wobbleFalls` false.
  - **Roots wobble too** (the owner, 2026-12-01: "And do roots cause wobble?  They should"; they had been left out since "don't have me wobbling when on the trail at speed"). An unprepared root mat over `SW_START_V` 20 mph starts the speed wobble like a rock (`SW_MIN_ROOT` 0.06 m: every root, 6 to 10 cm; a centre hit gets the smallest start, `SW_A0_RANGE` min) with the same saves (lean at `SW_EASE`, under 18 mph, jump held), and gets the knock's heading kick, but only over 20 mph, so Redwood (top 20) is never rocked by a root. Pinned in `tests/jump.test.mjs`. Not felt on a phone.
  - **Boost**: `input.kick` (input.js: the throttle itself, so W / up arrow, the left stick, the triggers) past `KICK_FWD` 0.5 toward the way of travel (`travelSign`, so riding switch it is the stick pulled back) at any moment from `BOOST_WINDOW` 0.15 s before the release to 0.15 s after gives a bonk `BOOST_UP` 0.3 m/s (0.15 since the 2026-12-05 cut, "Cut again" below) more lift and `BOOST_V` 0.8 m/s more speed (times the bonk's timing quality; the speed fades out from 6.8 m/s to nothing at pushback, like pumping). A plain hop or a lip is never boosted. A stick already held forward counts (level, not edge): the owner may want only a fresh push; that would be a change to `fwdAge` in `step`.
  - **Redwood (Easy)** has the throttle stick since 2026-12-03 and gets the boost and the pull-back like Skyline (until then it had none: `redwoodInput` sent `kick` 0, so preload and timing worked there and the boost never did).
  - Safety: `UP_MAX` 5.15 m/s (4.2 since the 2026-12-05 cut, "Cut again" below) caps what the jump itself gives, boost included (about 0.9 m over level ground since 2026-12-05; a kicker's own launch comes on top and is never cut), and a bonk let go with a preload or boosted lands with up to `LAND_READY` 0.8 m/s more tolerance than `CRASH_IMPACT` 6.2 (the legs were ready). Without that, maxed bonks off rocks on a falling trail landed at up to 6.4 m/s and threw the rider. The suite rides every rock and root in 3 km at 4, 7 and 10 m/s with a full preload (held 1.5 s), perfect release and the boost: none crashes. Over 8 km (147 obstacles) the same, and at 12.5 m/s (28 mph) one crash, the rock at s 5328 on a steep fall (2.35 m in 12 m), where even a plain tap bonk at 7 m/s already landed at 6.24 m/s and crashed before this change. Over falling trail the peak above the ground under the board is more than the launch: up to 1.9 m at 7 m/s for a maxed bonk (1.33 m for a tap).
  - Measured off the 17 cm rock at s 73.5, 7 m/s (launch speed, air, peak over the ground under the board): a tap on time 3.99 m/s, 0.87 s, 0.92 m (the old best); full preload 4.59 m/s, 0.98 s, 1.20 m; full and boosted 4.89 m/s, 1.06 s, 1.37 m, and 0.8 m/s faster off it. Over 8 km of rocks the biggest launch went from 4.12 to 4.74 m/s (5.04 with the boost).
  - (Those are world seconds, scale 1. At the shipped `SPEED_SCALE` 1.25 the air is the world's again since the air trim (the owner: "I am getting way to much air from bonks now."; `AIR_STRETCH` 0, `?airstretch=` in `docs/features/speed.md` "Feel pass", the amendment): a bonk on time 0.70 s of wall clock, 0.93 m; preloaded 0.80 s, 1.2 m; the feel pass had them at 0.88 and 1.00 s.)
  - The pose: `rider.js` adds `preload * PRELOAD_CROUCH` (0.2) to the crouch spring's target (the crouch tops out at 0.36); goofy riders get it through the mirrored state (`_ms.preload`). Nothing else moves: the board's height and contact are a free board's exactly (tested).
  - **The kick fades at speed** (the owner, 2026-12-05: "getting a bit to much air bonking at high speed.  Want it more than real life but it is a bit much"). `physics.js` `bonkFade(speed)`: the bonk's kick (`BONK_KICK` times the rock's height, the part a hop does not have) is whole up to `BONK_FADE_V0` 7.15 m/s (16 mph), falls linearly to `BONK_FADE` 0.67 (0.5 since the cut, "Cut again" below) of itself at `BONK_FADE_V1` 12.07 m/s (27 mph) and stays there. Untouched: `V_HOP` (the tap's hop and the hop part of a bonk), `PRELOAD_GAIN` on the whole launch, the boost's `BOOST_UP`, a lip's hop (`_lipHop`: berm jumps, kickers, drops), the ground's own launch, the landing rules (`landAngle`, `CRASH_IMPACT`, `LAND_READY`, the pull). Why the high end: the launch was the same from 11 mph up (`smoothstep(1.5, 5, speed)`), but the faster board flies further over ground that falls away after a rock, so the apex over the ground grew with speed. Measured (`tests/bonkfade.test.mjs`, the first big rock, 17 cm at s 74, the player's clock 1.25, the board held at speed up to the rock, a full preload let go 0.03 s before contact; apex over the ground / air time, before then after):

    | mph | full bonk | boosted bonk |
    | --- | --- | --- |
    | 10 | 1.15 m, 0.96 s (unchanged) | 1.32 m, 1.02 s (unchanged) |
    | 15 | 1.26 m, 1.01 s (unchanged) | 1.43 m, 1.07 s (unchanged) |
    | 20 | 1.32 m, 1.03 s to 1.17 m, 0.97 s (-11%) | 1.48 m, 1.10 s to 1.33 m, 1.03 s (-10%) |
    | 25 | 1.39 m, 1.07 s to 1.07 m, 0.93 s (-23%) | 1.56 m, 1.12 s to 1.21 m, 0.99 s (-22%) |
    | 30 | 1.47 m, 1.09 s to 1.07 m, 0.93 s (-27%) | 1.64 m, 1.24 s to 1.21 m, 0.99 s (-26%) |

  - **Cut again** (the owner, 2026-12-05: "Still too much bonk air.  I am flying so far"; height and distance both). `BONK_KICK` 2.0 to 1.2, `BONK_FADE` 0.67 to 0.5 (the fade still 16 to 27 mph), `BOOST_UP` 0.3 to 0.15, `UP_MAX` 5.15 to 4.2 (now never binds a bonk; a kicker's own launch is still on top, uncut). `V_HOP` 1.9 and `PRELOAD_GAIN` 0.15 untouched, so a tap hop is as it was. Same ride as above, apex over the ground / air time, 2026-12-05 first tune then now:

    | mph | full bonk | boosted bonk |
    | --- | --- | --- |
    | 10 | 1.15 m, 0.96 s to 0.75 m, 0.77 s | 1.32 m, 1.02 s to 0.83 m, 0.81 s |
    | 15 | 1.26 m, 1.01 s to 0.82 m, 0.81 s | 1.43 m, 1.07 s to 0.90 m, 0.85 s |
    | 20 | 1.17 m, 0.97 s to 0.77 m, 0.78 s | 1.33 m, 1.03 s to 0.83 m, 0.82 s |
    | 25 | 1.07 m, 0.93 s to 0.69 m, 0.74 s | 1.21 m, 0.99 s to 0.75 m, 0.77 s |
    | 30 | 1.07 m, 0.93 s to 0.70 m, 0.75 s | 1.21 m, 0.99 s to 0.75 m, 0.78 s |

    Launch 3.56 m/s at 10 mph down to 2.91 at 30 (a hop is 1.9). Pins loosened to match: `tests/bonkfade.test.mjs` (0.65 to 0.95 m, under 0.9 s, any speed), `tests/jump.test.mjs` (launch over 1.5 hops, tap to max peak +0.15 m, boost +0.07 m and +0.2 m/s). Not felt on a phone; a single constant (`BONK_KICK`) tunes it.

    The bonk quality `onPop` reports (`lastPop`: the toast, the hit stop, the rumble) is computed before the fade, so those are as they were at any speed. The launch at 30 mph: 4.59 to 3.79 m/s (a hop is 1.9), so still far more than a real board. In `tests/jump.test.mjs` the bonks at 4 and 7 m/s (under 16 mph) are bit for bit as before; its 10 m/s runs reach about 18 mph from their standstill run-up and get a little less kick; no expectation there changed. The friends never jump, so their rides are untouched. Not felt on a phone.
  - Toasts (`main.js`): "Max bonk!" for a well-timed bonk with a charge over 0.9, "Bonk!" / "Bonk" as before, "Boosted bonk!" on the boost (`sim.onBoost`). `onPop(up, bonk, charge)`: the second argument still means timing times height.
  - **Stick a hard landing** (the owner, 2026-11-30: "When i go off jumps, the hard landing is good. If i pull back on the left stick though i should be able to land it"). Hard landings still wipe you out (`CRASH_IMPACT` 6.2 m/s, `LAND_READY` more for a loaded bonk). `input.kick` pulled back (against the way of travel, so riding switch it is the stick forward; keyboard S) past `LAND_PULL_MIN` 0.4 at any time from `LAND_PULL_BEFORE` 0.35 s before touchdown to `LAND_PULL_AFTER` 0.15 s after raises the limit by up to `LAND_PULL` 2.5 m/s (20% at 0.4 of the stick, all at full), added to `LAND_READY`'s and capped together at `LAND_EXTRA_MAX` 3.0, so the limit is 9.2 m/s with a full pull. A saved landing (impact over the plain limit) loses half the usual speed, crouches the rider 0.25 s (`sim.absorb`, through the preload pose channel) and toasts "Stuck it!" (`sim.onStick`). A landing nothing could save crashes at touchdown as before; one a later pull still could waits up to 0.15 s for it, then crashes with cause `landing`. Landings under the plain limit are unchanged. Only the player's raw stick counts: Redwood and the friends send no `kick`. Pinned by `tests/jump.test.mjs`. Over z 0 to 31200 plain drops never reach 6.2 m/s at 20 or 25 mph (worst 4.3 and 4.2 rolled, 5.2 and 5.5 with a lip jump); steep drops jumped at the lip (full preload) crash at 6.2 to 6.9 m/s: 12 of 26 at 20 mph and 21 of 26 at 25 mph, all of them stuck by a full pull (a tap jump: 3 and 21). Long steeps land at 3 m/s or less. Not checked on a phone: the feel, and how a touch stick's pull-back lands inside the window.
  - **Land straight or bail** (the owner, 2026-11-30: "When i land at an angle i should bail. The faster i am going the less the angle needs to be. Maybe you dis that with the speed changes?" It had not been done: the consequence work covered rock hits and the pull-back covered impact speed; nothing looked at the angle, and the board always flew along its nose). In the air the board now travels along `sim.moveYaw` and points along `sim.yaw`. Steering in the air turns the path `AIR_CARVE` 0.5 rad/s at full lean, as it always did, and the nose with it; steering more than the carve held at takeoff (`sim.steer0`), or the other way, by more than `AIR_TWIST_DEAD` 0.15 of full lean also twists the nose against the path, the nose turning at up to `AIR_TWIST` 1.6 rad/s (about 90 deg/s; 63 deg/s against the path). Easing off twists nothing, so carving through a hop or letting go of the stick in the air lands straight. At touchdown `sim.slip` = abs(wrap(yaw - moveYaw)); over `landAngle(speed)` = asin(`LAND_SLIDE_V` 2.3 m/s / speed), clamped to `LAND_ANGLE_MIN` 10 to `LAND_ANGLE_MAX` 50 deg, it is a crash with cause `sideways` (toast "Landed sideways"; the ragdoll as for a hard landing, carried along the flight path, the camera following the path in the air so a twist does not swing it). The limit: 50 deg up to 3 m/s, 23 at 13 mph, 15 at 20 mph, 12 at 25 mph, 10 from 30 mph. Under it the tyre takes the nose's heading and loses speed by cos(slip - 4 deg) past 4 deg. Pulling back (`LAND_PULL`) and `LAND_READY` do not help an angled landing (the angle check comes first; they are for impact). Riding switch is the same (both yaws are the nose's). Measured over z 0 to 31200 with the autopilot (Skyline 10/15/20/25 mph, Redwood 10/15/20, with and without a hop at every rock and root): no `sideways` crash; slip p95 under 0.1 deg, worst 2.6 deg at 7.8 m/s, 15% of its limit (Skyline 25 hopping every rock). Before the dead band and the takeoff carve were added, a plain "nose twists with any air steer" model put the autopilot's carve-through-a-hop landings at up to 17 deg and bailed it: that is why they are there. The bots (autopilot, `hitObstacle`'s aim-then-follow, friends) never steer much past their takeoff carve; `tests/helpers.mjs` `aimAt` holds within it in the air. Pinned by `tests/jump.test.mjs` (limit shape, 8 deg at 20 mph lands and 20 bails, slow 30 lands, pull-back does not save it, air twist from neutral bails at 20 mph, carving through lands, a 4 km Redwood 20 / Skyline 25 ride hopping every rock). Not checked on a phone: the feel, and how readily a touch stick twists the board in a hop.
  - Friends and the autopilot never press jump (`buddy.js` sends `jump: false`), so nothing there changed.

## Game feel: buffer, coyote, hit stop

Three small tips from a game-dev cheat sheet (the owner: "Try it but don't merge it to main yet.  Do it on a branch"), on branch `gamefeel`. Each has its own constant in `src/rider/physics.js`; 0 is exactly the ride before, bit for bit. Each also has a URL knob in seconds (0 to 0.5, 0 off) for trying other numbers: `?buffer=`, `?coyote=`, `?hitstop=`. `window.__tf.gameFeel()` shows what is in use. The player only: the windows are `BoardSim` fields (`jumpBuffer`, `coyote`), 0 by default, set by `main.js` on the player's board, so the friends, the autopilot and the rest of the suite ride as before. Pinned by `tests/gamefeel.test.mjs`. The spec is "game feel" in the header of `physics.js`.

- **Jump buffer** (`JUMP_BUFFER` 0.1 s, wall clock). A tap pressed AND let go in the air (held no longer than `PRELOAD_TAP` 0.12 s: a long hold let go in the air is nothing, as before) (and not taken as a lip hop) is kept; if the wheel touches down within 0.1 s of the release, the board hops on that touchdown: a plain hop (`V_HOP`, no charge), never a bonk and never a wait for a rock (`_pop(0)` directly), even with a rock right in front. Not while a hard landing waits for its pull (`landWait`), not with the button held again (that press is its own release), not under `JUMP_MIN_SPEED`. Once. Nothing about a release on the ground changed: a press made in the air and held through touchdown was already an ordinary release on the ground (a hop or a bonk), and still is.
- **Coyote time** (`COYOTE` 0.1 s, wall clock). `LIP_LATE` (0.12 s) already let a RELEASE just after rolling off a lip get the hop. Coyote adds the PRESS: a press within 0.1 s of the wheel leaving the ground by itself (a lip, a drop, a roller's crest: `tuck` 0, so never after a jump) that is let go as a tap (within `PRELOAD_TAP` 0.12 s) gets the lip hop at its release, even past `LIP_LATE`. Held longer, nothing (no mid-air jumps). Once per flight (`tuck`).
- **Bonk hit stop** (`HIT_STOP` 0.06 s, wall clock; `main.js` only). On a bonk (`onPop` quality over 0.3, the same line as the "Bonk" toast), the player's rider and board hold the pose they had as the release went off, the body's crouch and the board's pitch and roll, for 60 ms, while both keep going where the sim has them. Nothing that is game state waits: the sim, the friends, the traffic, the timers, the camera, the sound, the rumble and the HUD carry on, so nothing can drift out of sync. A full freeze of the frame (a true hit stop pauses the world) was not done: it would stop the friends, the traffic and the segment timer, or, with the sim running on, the board would jump about a metre at 20 mph when the frame let go. Ends at once on a fall.
- Riding switch is mirrored (the windows read no direction), Redwood works the same (tested), and the windows keep their wall-clock length at `SPEED_SCALE` (multiplied by `BoardSim.clock`, tested at 1.25).
- Not checked here (no GPU, no phone, no controller): how the buffer and coyote feel by thumb, and whether a 60 ms pose hold reads at all at the phone's frame rate (about 4 frames at 60 fps; it may be too subtle, `?hitstop=0.1` to try more).

## Pause / back to the menu

- **Pause / back to the menu** (the owner: "how can I get back to home screen/settings?": a phone had no way). Keyboard P or Esc, gamepad Start (button 9), and on touch screens `#pauseBtn` (top right, 48 px, `(pointer: coarse)` and riding only; the frame-rate readout moves left of it). It calls `pause()`: the title screen comes back with Ride to continue, and the rider / friends / detail rows work there (a detail change reloads).

## Controller

Gamepad in the menus (Redwood's speed on the D-pad is gone since 2026-12-03), disconnects and rumble: `docs/features/controller.md`.

### As CLAUDE.md had it (moved 2026-12-02, verbatim)

- **Control modes** (the owner: "add a simple control mode. You just go 13 mph and all you do is turn and jump. It is called Redwood (Easy) Mode. Current controls are Skyline (Advanced) mode"). `src/controls.js` `redwoodThrottle(v, target)` holds the speed; `main.js` `drive()` swaps it in for the sticks' throttle (Skyline passes `input` through). Picked in the title screen's settings step, kept in `tf-controls` (`?controls=redwood`); a new game defaults to Redwood (the owner: "Default a new game to Redwood controls"), a saved pick wins. **Speed picker** (the owner: "For redwood mode have a speed selection on the left. 10.15.20 mph speeds to select"; "10 mph in bottom and 20 on top and stop button at bottom"): `#speedPick`, 20 / 15 / 10 / STOP, keys 1 2 3 and 0, kept in `tf-redwood-mph` (`?mph=`); 13 mph until one is picked. Rocks never wobble a Redwood ride ("No rock wobble on redwood."); roots are the logs, no more. `tests/redwood.test.mjs`; details (parse only a value that exists: `Number(null)` is Stop): `docs/features/controls.md`.

**Jumping** is specified in the header of `physics.js` and pinned by `tests/jump.test.mjs`. The
owner: "When i bonk, it should be, hold down jump to preload (the rider goes lower and lower) and then
release jump right as i hit the rock for maximum bonk. If i also push the stick forward right at that
moment I get an extra bonk boost." `input.jump` is the button's held state and the RELEASE is the
jump: held on the ground it charges `sim.preload` (from `PRELOAD_TAP` 0.12 s, full at 0.6 s; the rider
crouches, the board stays), a full charge
makes the launch `PRELOAD_GAIN` 15% bigger. A release on plain ground is a hop; from 0.14 s before
to 0.1 s after the wheel meets a rock or root a bonk (held through: a knock, harsher over 15 mph, a speed wobble over 20 mph (`physics.js`; 18 until the second quote; saved by easing the stick to 0.35, slowing under 18 or holding jump): "Spots like this over 18mph and not actually bonking these things should cause me to lose control.  Maybe not fall, but get squirrelly for sure."; "don't have me wobbling when on the trail at speed.  it is annoying.  It should only happen when I am off trail or running over rocks and logs and such"; "the wobble is to fast back and forth.  It is like a spaz" (`SW_HZ` 2.2); before it "I am also not having any issues with hitting rocks or logs when going over 20mph like we talked about"; then "and still, when I am going over 20mph and run over logs and rocks in the trail, I should loose balance and bail if I do not slow down or press jump to lower myself"; "And do roots cause wobble?  They should"); at a kicker or drop lip it adds the hop, up to 0.12 s late. The stick past
`KICK_FWD` along the way of travel within `BOOST_WINDOW` 0.15 s of the release boosts a bonk
(`input.kick`; Redwood sends 0). `UP_MAX` caps the jump's own lift; a loaded bonk lands with
`LAND_READY` more tolerance. Pulling the stick back at touchdown sticks a hard landing (`LAND_PULL`). Landing crooked bails ("When i land at an angle i should bail. The faster i am going the less the angle needs to be"): air steering past the takeoff carve twists the nose; over `landAngle(speed)` is cause `sideways`. Details: `docs/features/controls.md`.

### As CLAUDE.md had it (moved 2026-12-02, verbatim)

- Decisions already made, don't revisit without being asked:
  - Camera is third person only.
  - Board is tuned to a Onewheel **GT-S**, with the owner's own speed numbers (2026-11-29: "Pushback
    beep at 22, haptic starts at 25, nosedive at 30, unless going down hill where it could get to
    32. Uphill maybe 28"): `V_PUSHBACK`, `V_BUZZ`, `noseSpeed(grade)` in `physics.js` (riding switch the same).
    Friends' `V_MAX` stays 12.2 m/s (27 mph): a player holding more than that leaves them.
    Timings: `docs/features/speed.md`.
  - Default rider is **Rootbeer**, HowLau second (the owner: "Make rootbeer the first and default character.  Make howlau the second"; `DEFAULT_RIDER`). Shoe soles on the mannequin are dark, not white.
  - The rider **Rootbeer** is the owner (their name for it; it was first labelled
    "You"), dressed from their photo ("Use this photo as reference and try the new technique",
    "Replace the old Rootbeer with this look"): `docs/features/rootbeer.md`. Change the look in
    `tools/rider_rootbeer.mjs`, not in the `.glb`. Race plate "51" on his **left** thigh.
  - **Bolt, Ranger and Pixie** (the owner: "Add three more characters", 2026-11-29) each by its own `tools/rider_<name>.mjs` (`rider_kit.mjs`). Pixie has her own hair ("Pixie is just a clone of
    Michelle. She needs a different hair style": a spiky violet pixie cut). No voices until
    `voices.json` has an entry: a character without one is silent. Recipes: `docs/features/characters.md`.
  - **HowLau** (display name exactly "HowLau"; id and file `howlau`) is a friend of the owner's,
    dressed from a photo the owner sent ("Make a character called HowLau for him") (`tools/rider_howlau.mjs`;
    race plate "59" on the **left** thigh).  Recipe: `docs/features/characters.md`.
  - **Redwood (Easy) steers from anywhere on the touch screen** (the owner: "When in redwood mode there should only be the right stick for turning no matter where i touch. On the phone i tend to grab in the middle and sometimes it is the left stick and i can't turn"): `Input.steerOnly`, every touch steers (Skyline splits the screen); `tests/input.test.mjs`.
  - Sticks (gamepad AND the two on-screen touch sticks, one mapping in
    `Input._sticks()`): left stick up/down = speed, right stick left/right = steer,
    and **nothing else**. Sticks moving the camera was tried and rejected ("nuts").
    Pinned by `tests/input.test.mjs`. Jump is Space, gamepad A, RB or the right trigger ("make right trigger be jump"), and an on-screen
    button on touch screens (right edge, centred a little below mid-screen: the owner
    asked for it there). Stick steering is curved (`STEER_EXPO`) because the linear
    stick was "a tad too sensitive".
  - **Rail guards are coloured per character** (the owner: "have the different riders have different coloured rail guards"): `GUARD_COLORS`, `setGuardColor` (`boardstyle.js`).
  - **The Workshop** (the owner: "Add a workshop from main menu where you can customize your board
    by picking the color of your railguards and bumpers for now. It should be it's own screen with
    the board up on a workbench in the resting position"). `src/workshop.js` (state `'workshop'`), `src/boardstyle.js` (`tf-board`).
    Details: `docs/features/workshop.md`.
  - Wipe-outs use the full-body ragdoll, never a canned animation.
  - **Other people on the trail** (hikers, mountain bikers, kids on bikes, other onewheelers both
    ways; rangers and a "Karen" hiker who tell you off): sparse, random, never solid, never in the
    way ("Trail traffic"). Their lines are one table (`SHOUTS` in `passersby.js`), the recordings made from that text.
  - **A mountain to climb** ("How about adding in going up a mountain, a spot to enjoy the
    view and then coming back down. Maybe a switchback or two along the way?"): second place in
    the rotation (about 800 m in), two switchbacks each side, a lookout with a bench at the crest.
  - **The camera stays calm in a wipe-out** ("when I fall the camera does a lot of jiggling.
    It should not"): no shake while `sim.crashed`, and the arm hangs from a point that drifts
    after the body (`FALL_FOLLOW` in `camera.js`; `docs/measurements.md`).
  - **Speed, battery and distance are in the top left corner** (the left thumb covers the
    bottom left); the frame-rate readout is top right.
    Under them, `#top`: "TOP 26.0 mph · BEST 27.4" (the owner: "we should record your
    top speed in the upper left"): this ride's top and the best ever (`tf-top-speed`); a new best is toasted ("New top speed 26.0 mph"). Toast rules
    and layout checks: `docs/features/speed.md`.
  - **Friends, not a race.** Up to two riders come along ("we are friends on an adventure
    ride together"): they lead a little ahead but let you pass ("if I send it and get in front for a bit that is fine"), follow a few metres behind for ten seconds, then drift back in front; they wait when you stop, come back when you fall, fall off now and then, and if you do not wait they catch up and take the front again ("the closest to a race we get"). No timer, positions or score. Picked on the Friends step (Solo = none); "friends should default to Howlau and Gent".

**Jumping** is specified in the header of `physics.js` and pinned by `tests/jump.test.mjs`. The
owner: "When i bonk, it should be, hold down jump to preload (the rider goes lower and lower) and then
release jump right as i hit the rock for maximum bonk. If i also push the stick forward right at that
moment I get an extra bonk boost." The RELEASE is the jump; held on the ground it charges `sim.preload`. A release on plain ground is a hop; from 0.14 s before
to 0.1 s after the wheel meets a rock or root a bonk (held through: a knock, harsher over 15 mph, a speed wobble over 20 mph (`physics.js`; 18 until the second quote; saved by easing the stick to 0.35, slowing under 18 or holding jump): "Spots like this over 18mph and not actually bonking these things should cause me to lose control.  Maybe not fall, but get squirrelly for sure."; "don't have me wobbling when on the trail at speed.  it is annoying.  It should only happen when I am off trail or running over rocks and logs and such"; "the wobble is to fast back and forth.  It is like a spaz" (`SW_HZ` 2.2); before it "I am also not having any issues with hitting rocks or logs when going over 20mph like we talked about"; then "and still, when I am going over 20mph and run over logs and rocks in the trail, I should loose balance and bail if I do not slow down or press jump to lower myself"; "And do roots cause wobble?  They should"); at a kicker or drop lip it adds the hop, up to 0.12 s late.  Landing crooked bails ("When i land at an angle i should bail. The faster i am going the less the angle needs to be"): air steering past the takeoff carve twists the nose; over `landAngle(speed)` is cause `sideways`. Details: `docs/features/controls.md`.

**Jumping** is specified in the header of `physics.js` and pinned by `tests/jump.test.mjs`. The
owner: "When i bonk, it should be, hold down jump to preload (the rider goes lower and lower) and then
release jump right as i hit the rock for maximum bonk. If i also push the stick forward right at that
moment I get an extra bonk boost." The RELEASE is the jump; held on the ground it charges `sim.preload`. A release on plain ground is a hop; from 0.14 s before
to 0.1 s after the wheel meets a rock or root a bonk (held through: a knock, a speed wobble over 20 mph (saved by easing off or holding jump): "Spots like this over 18mph and not actually bonking these things should cause me to lose control.  Maybe not fall, but get squirrelly for sure."; "don't have me wobbling when on the trail at speed.  it is annoying.  It should only happen when I am off trail or running over rocks and logs and such"; "the wobble is to fast back and forth.  It is like a spaz" (`SW_HZ` 2.2); before it "I am also not having any issues with hitting rocks or logs when going over 20mph like we talked about"; then "and still, when I am going over 20mph and run over logs and rocks in the trail, I should loose balance and bail if I do not slow down or press jump to lower myself"; "And do roots cause wobble?  They should"); at a kicker or drop lip it adds the hop, up to 0.12 s late.  Landing crooked bails ("When i land at an angle i should bail. The faster i am going the less the angle needs to be"): air steering past the takeoff carve twists the nose; over `landAngle(speed)` is cause `sideways`. Details: `docs/features/controls.md`.


## Moved from CLAUDE.md (2026-12-03, verbatim)

`src/controls.js` `redwoodThrottle(v, target)` holds the speed; `main.js` `drive()` swaps it in for the sticks' throttle (Skyline passes `input` through). Picked in the title screen's settings step, kept in `tf-controls` (`?controls=redwood`); a new game defaults to Redwood

: `#speedPick`, 20 / 15 / 10 / STOP, keys 1 2 3 and 0, kept in `tf-redwood-mph` (`?mph=`); 13 mph until one is picked. Rocks never

 The RELEASE is the jump; held on the ground it charges `sim.preload`. A release on plain ground is a hop; from 0.14 s before
to 0.1 s after the wheel meets a rock or root a bonk (held through: a knock, a speed wobble

## Origin (moved from CLAUDE.md)

- Jump button on touch screens: right edge, centred a little below mid-screen.

## Rules that must not break (moved from CLAUDE.md)

Original CLAUDE.md text, before the 2026-12-03 trim (`;the rest in the write-up` boilerplate dropped everywhere):

```
`BoardSim.step` writes its speed laws for the way of travel (`sw = travelSign`) and mirrors them: the same pushback, buzz and nosedive either way. Pinned by `tests/physics.test.mjs`.
```

### As CLAUDE.md had it (shortened there 2026-12-04, verbatim)

(the owner: "i want to press a button to have a look behind me camera. r1 on the controller."; R1 as in Sticks above) Hold RB / R1 (button 5) or key B: a hard cut to the front of the board looking back ("for the reverse camera just have it swtich to reverse, not spin around"; `tests/lookback.test.mjs`).

## As CLAUDE.md had it before the docs review (2026-12-05, verbatim)

Lines shortened, regrouped or corrected in CLAUDE.md on 2026-12-05 (every owner quote stays there), as they stood.

From "Look behind":

```text
(the owner: "i want to press a button to have a look behind me camera. r1 on the controller."; R1 as in Sticks above) Hold RB / R1 or key B: a hard cut to the front of the board looking back ("for the reverse camera just have it swtich to reverse, not spin around"; `tests/lookback.test.mjs`).
```

## Slow turning follows the lean (2026-12-12)

The owner: "It still does not feel right when going slow and turning. ... Right now when I am going slow and not accelerating the turning is very sensative, but if I am pushing forward a bit it is less sensative. I think that is opposite of what it should be. Lets try if I am rolling slow and going left and right it is less sensative to turns. But if I lean forward it is more sensative. In real life that is how we do a quick spin around is to drive the corner of the board down so it spins around quickly." Tried on a staging artifact (branch `slowturn`); then "That feels better. Try just adjusting it to 13mph for the cap instead of 10", then "ok, let's go with that for now, it is better. Not quite there, but better."

`physics.js` `lowLean(speed, thr)`: below `LEAN_TURN_V` (13 mph) the ground turn rate (player's board only, `lowTurn`) is scaled by `ROLL_TURN` 0.45 with no lean up to `SPIN_TURN` 2.4 with full lean (`|thr|`), fading to exactly 1 at 13 mph, capped at `SPIN_MAX` 3.2 rad/s. It sits on top of the older `lowTurn` softening (under 10 mph). Not final: the owner says it is better but not there; tune the three numbers. Test: `tests/physics.test.mjs`.

## Redwood on the left stick alone (2026-12-17)

The owner: "Lets try redwood being controlled all by the left stick.  Turning and speed.  Did we have it that way before?" (No: Redwood was first the right stick steering with a fixed 13 mph, then a left speed picker, then Skyline's two sticks with a 25 mph cap.)

`Input.oneStick` (set by `main.js` `setControls`: Redwood and not `?twostick=1`): the gamepad's left stick is speed (up / down) AND steer (left / right, by `steerAxis`: its side and how hard, so a straight push up does not turn); the right stick does nothing. Touch: any finger, either half of the screen, is the one stick (slot 0): up / down speed, left / right steer. Keyboard unchanged; Skyline and the tutorial unchanged (two sticks). The Controls screen lists the Redwood layout (`controlsHelp(.., oneStick)`). Test: `tests/input.test.mjs`. Not verifiable here: how it feels on a controller or a phone.

## From CLAUDE.md, Features (moved 2026-12-21, verbatim)

### Slow turning follows the lean
(the owner: "if I am rolling slow and going left and right it is less sensative to turns. But if I lean forward it is more sensative."; "it is better.  Not quite there, but better.") `lowLean`; `controls.md`.

### Look behind
(the owner: "i want to press a button to have a look behind me camera. r1 on the controller."; R1 as in Sticks above) Hold RB / R1 or key B: a hard cut to the front of the board looking back ("for the reverse camera just have it swtich to reverse, not spin around"; `lookback.test`).
Details: `controls.md`.
