# Body varial: the Trick button spins the rider to switch stance

The owner, 2026-12-05: "A quick tap of jump should do a body varial.  Body Varial: Jump flat-footed and spin your body 180
degrees in the air while the board stays put, landing in your switch stance. But to make it harder i say since you are now in
switch position the left stick should be reversed.  So you would have to press jump, while in the air reverse the left stick
to keep momentum, otherwise you go down.  Easy when standing still, harder at speed."

Then, the same day: "The jump button for the body variable is screwing me up.  Make it a separate button.  The circle button
should be the trick button." (a quick tap of jump had been the varial, `VARIAL_TAP` 0.18 s, and ordinary jumps and bonks
misfired into spins). So the jump is only a jump again (a tap hops, a hold preloads, its release stands up, bonks or
lip-hops, exactly as on a plain board), and the varial has its own button: **Trick**, gamepad B / Circle, key V, the touch
Trick button.

## Why (docpass, 2026-12-12: the owner's intent, what was tried, the reasons for the numbers)

- **The owner's intent**: "A quick tap of jump should do a body varial.  Body Varial: Jump flat-footed and spin your body 180 degrees in the air while the board stays put, landing in your switch stance. But to make it harder i say since you are now in switch position the left stick should be reversed.  So you would have to press jump, while in the air reverse the left stick to keep momentum, otherwise you go down.  Easy when standing still, harder at speed." (switch stance, left stick reversed: harder at speed).
- **Tried and rejected**: the quick tap of jump (`VARIAL_TAP` 0.18 s): "The jump button for the body variable is screwing me up.  Make it a separate button.  The circle button should be the trick button." It is the Trick button (Circle / B) now.

## What happens

1. **The press.** Trick (`main.js` `doTrick` -> `sim.trick()`) is taken at the next step (`trickDue`), once per press (it
   fires on the press edge: a held button, a key's repeats, a held touch are one trick; a press inside the spin does
   nothing). In the air the spin starts as the board flies on (no hop added). On the ground, moving, the board hops a plain
   hop (`V_HOP`: no charge, never a bonk, a boost or a lip hop; a preload or a jump waiting for a rock is dropped) and the
   spin starts with it; standing still (under `JUMP_MIN_SPEED`, where nothing hops) the spin alone, the board staying put.
   Not while a hard landing waits for its pull (`landWait`).
2. **The spin.** For `VARIAL_TIME` 0.42 s the rider is off the deck (`sim.varial` 0..1). The board never turns (the trick's
   hop, about 0.4 s of air at most, comes down inside the spin): its heading, speed and way of travel carry on. With nobody on the deck the lean and the steer ease to nothing
   (the board coasts, straight). A jump pressed or let go during the spin does nothing. `rider.js` `_varial` turns the whole body half a turn
   about the wheel's upright, eased, and lifts it `VARIAL_LIFT` 0.22 m at the top (a look only).
3. **The landing.** `sim.stance` flips: +1 the rider faces the nose (as ever), -1 the tail. The rider is drawn in the other
   stance's mirror (facing the tail on the same board is exactly the goofy pose for a regular rider, and the regular pose for a
   goofy one): `goofy XOR switch`. Half way round the pose already changes to the landing stance, turned back by the half
   turn still to go, so the body comes down in it with no snap at the landing. The next varial flips it back.
4. **The stick.** Physics reads the throttle stick (`input.thr`, `input.kick`) through the stance: + is toward the rider's
   own front, so the board's lean is `stance * stick`. One law: every speed rule (pushback, buzz, nosedive, tail drag, the
   wobble's saves, the boost and the pull-back, the quick stop's cancel in `stepoff.js`) reads that lean and stays mirrored
   by `travelSign` as before. After a varial at speed, the stick that drove now leans the rider back against the way of
   travel: keeping momentum means holding it the other way (stick down = forward drive, in switch stance).
5. **The grace and the fall.** For `VARIAL_GRACE` 0.35 s after the landing a lean against the way of travel is held at
   nothing (it neither drives nor brakes). Then, if the stick still leans against the way of travel past `VARIAL_WRONG` 0.3
   of full and the board goes faster than `VARIAL_SAFE_V` 0.9 m/s (2 mph), the rider goes down: `crash('varial')`, the
   ordinary ragdoll (`rider.js startFall`: the board shoots on from under the feet and the body sits down behind it), health
   `CAUSE_FACTOR.varial` 0.8 of the speed table (3 mph about 3 points, 10 mph 8, 15 mph 14, 20 mph 19), "a body varial" on
   the Ride over screen, the HUD's "Switch stance — reverse the stick after a varial". Reversed in the air, or within the
   grace: the ride goes on at the held speed. Neutral (or a lean under 0.3 the old way) is no fall: the board just coasts.
6. **Easy standing still, harder at speed.** Under 2 mph a wrong lean is never a fall: the board simply rolls off the way
   the rider now faces (riding switch). From walking pace up the same mistake throws the rider, the fall costing more the
   faster it is; and at speed the 0.42 s spin is 0.42 s without drive or steering, so a bend comes up while the body is
   still in the air. The window itself (0.35 s) is the same at every speed.
7. **A respawn** (`reset`) stands the rider regular again; so does choosing Redwood in the menu (`main.js setControls`).

## Who does it

- `sim.bodyVarial` (false by default) is set every tick by `main.js` from `controls.js` `varialOn(mode, { tutorial, riding })`:
  the player, Skyline (Advanced), riding, never in Learn to ride (`?tutorial=1`). Redwood (Easy): Trick does nothing and the
  touch Trick button is hidden (`body.notrick`, set in `setControls`).
- The friends (`buddy.js`), the trail traffic, the autopilot and every test that does not ask ride boards with it off:
  with `bodyVarial` false and `stance` 1 every expression is the old one, bit for bit (the suite's hashed rides prove it).
- `applyControls` never sets it (the suite rides Skyline boards as plain boards: `redwood.test.mjs`).
- `main.js` `doTrick` takes a press only riding, on the board (`stepOff.state` 'on'), not down, rising, respawning or with
  the ambulance; pause drops a press not yet taken (`trickDue`), and `tick` drops it wherever varials are off.

## Precedence

- The jump has none to settle now: a bonk, a lip hop, the jump buffer and coyote are the plain board's, bit for bit (the
  tap-to-varial paths, `varialArmed`, `varialBlock` and the lip's call-off of a varial, `onVarial('lip')`, are gone).
- A Trick press is never a jump release: on a rock with jump held and preloaded it is the plain hop, no bonk, no boost.

## HUD, sound, voices

- The first three varials that start moving (over 2 mph) toast "Switch! Reverse the stick" (or "Back to regular! Reverse
  the stick" for the one that brings it back); a varial starts with a light `hop` rumble. No new recordings and no new
  chatter: a varial fall is an ordinary crash event (`chatter.js` comments on a fall as for any cause).
- The desktop hint bar (`index.html` `#hint`): "V trick", hidden with `body.notrick`.
- The Controls screen (`padnav.js` `controlsHelp`, all three devices): "trick: a body varial, reverse the stick after it
  (Skyline)" for B / ○, V and the Trick button. Touch: the Trick button sits under Jump (`#trickBtn`, `--dy` 78 px: at
  844 x 390 its 52 px circle is 10 px below Jump's, clear of Look, Stop, the screen's bottom and the top-right buttons).

## Code

`src/rider/physics.js` (the header's "body varial", Conventions' `stance`, `VARIAL_*`, `_varialGo`, `_varialStep`, the
release in `_jump`), `src/rider/rider.js` (`_varial`, `switchPose`, `startFall` 'varial', `VARIAL_LIFT`), `src/controls.js`
(`varialOn`), `src/main.js` (`bodyVarial`, `doTrick`, `onVarial`, `body.notrick`, the stick through the stance for `stepoff.js`),
`src/health.js`, `src/hud.js`, `src/padnav.js` (`b: 'trick'` riding), `src/input.js` (key V, `#trickBtn`), `index.html`.

## Tests

`tests/bodyvarial.test.mjs`: a jump of any length (0.05 to 0.5 s), and a tap in the air taken by the jump buffer, rides
step for step as a plain board (no varial); Trick on the ground moving hops a plain V_HOP and spins, the heading and the way
of travel unchanged, standing still the spin alone; Trick in the air spins in flight and lands; one trick per press, the
next after landing; nothing in Redwood, off, or down; never a jump release (preloaded on a rock: the plain hop, no bonk or
boost); the stance flips back; at 10 mph the stick reversed keeps the speed, held the old way a fall (cause 'varial') at
the spin + grace; reversing in the grace; walking pace, 10 and 20 mph fall, a standstill and 1 mph never do; the damage; a
jump against a rock is the bonk; a lip's hop; a respawn; a jump in the spin. `tests/padnav.test.mjs`: B / Circle riding is
'trick', back everywhere else; the Controls screen lists Trick for all three devices and no tap varial.
`tests/input.test.mjs`: Circle one press per push, never a jump; V one action; the touch Trick button one action.

## Checked and not checked

The Trick button (2026-12-05), headless Chromium (software GL, 844 x 390, Skyline, `?health=off`): a real V key press and
a faked DualSense's Circle (button 1) each started one trick riding at 13 mph (`sim.tricks` 1: the hop, the spin, stance
-1 after it; the autopilot's stick held the old way: a `varial` fall, as it should); Circle on the pause screen did no trick
(nor on Resume); in Redwood V did nothing; jump taps of 0.05 to 0.4 s never spun. From the side 0.17 s after a ground Trick
the board is 0.21 m up in its hop and the body above it half way round; an air Trick (pressed at the top of a jump) turns
the body over the flying board. With touch emulated the Trick button shows under Jump (758..810 x 278..330), hidden in
Redwood (`body.notrick`); the desktop hint bar shows "V trick" in Skyline only. 874 x 292 by arithmetic only (its bottom
at 273 px). A ground Trick plays the hop's rumble and the spin's light `hop` rumble together.

Before the Trick button (a tap of jump), headless screenshots (software GL, z 300, 10 mph, Skyline; Rootbeer and Trooper): the board keeps its heading through the
spin (the board's yaw moved 0.02 to 0.1 rad over the 0.5 s, the trail's own bend, never half a turn), the body turns and
rises clear of the deck mid-spin and lands facing the other way (from the side: back to the camera before, chest after;
Trooper, goofy, the other way round), and a fall with the stick held the old way lies as a ragdoll on the trail with the
HUD's line. Not checked here (no GPU, phone or controller): the feel of the Trick button by thumb (and, before it, of the tap threshold), how hard reversing the
stick in 0.77 s is on a touch stick or a pad, the rumble, frame rate.

## As CLAUDE.md had it before the docs review (2026-12-05, verbatim)

Lines shortened, regrouped or corrected in CLAUDE.md on 2026-12-05 (every owner quote stays there), as they stood.

From "Body varial":

```text
(the owner, 2026-12-05: "A quick tap of jump should do a body varial.  Body Varial: Jump flat-footed and spin your body 180 degrees in the air while the board stays put, landing in your switch stance. But to make it harder i say since you are now in switch position the left stick should be reversed.  So you would have to press jump, while in the air reverse the left stick to keep momentum, otherwise you go down.  Easy when standing still, harder at speed.") Skyline, the player: a tap of jump (`VARIAL_TAP` 0.18 s) spins the body half a turn, the board stays put; lands switch stance (`sim.stance`), the left stick reversed. `physics.js` "body varial", `rider.js` `_varial`, `controls.js` `varialOn`; `tests/bodyvarial.test.mjs`.
```

## As CLAUDE.md had it before the Trick button (2026-12-05, verbatim)

```text
  - Sticks (gamepad AND the two on-screen touch sticks, one mapping in `Input._sticks()`): left stick up/down = speed, right stick left/right = steer, and **nothing else**. Sticks moving the camera was tried and rejected ("nuts"). `input.test`. Jump is Space, gamepad A (Cross) or the right trigger R2 ("make right trigger be jump"; "R2 should be jump. R1 should be lookback. I am using a PS5 comtroller"), never RB, and an on-screen button on touch screens (right edge, a little below mid-screen: the owner asked for it there; with Look (hold), Stop, Taunt: "how do i look back, stop, taunt, etc?"). In Skyline a tap of jump is a body varial (Features). Stick steering is curved (`STEER_EXPO`) because the linear stick was "a tad too sensitive".
  controls.js  control modes: Redwood's 25 mph cap, the varial
(the owner, 2026-12-05: "A quick tap of jump should do a body varial.  Body Varial: Jump flat-footed and spin your body 180 degrees in the air while the board stays put, landing in your switch stance. But to make it harder i say since you are now in switch position the left stick should be reversed.  So you would have to press jump, while in the air reverse the left stick to keep momentum, otherwise you go down.  Easy when standing still, harder at speed.") Skyline, the player: a tap of jump (`VARIAL_TAP` 0.18 s) spins the body half a turn, the board stays put; lands switch stance (`sim.stance`), the left stick reversed. `physics.js` "body varial", `rider.js` `_varial`, `controls.js` `varialOn`; `bodyvarial.test`.
Must not break: a bonk or a lip hop wins; still held the old way `VARIAL_GRACE` after, over 2 mph: a fall (`varial`); off (Redwood, tutorial, friends) bit for bit.
```

## From CLAUDE.md, Features (moved 2026-12-21, verbatim)

### Body varial
(the owner, 2026-12-05: "A quick tap of jump should do a body varial.  Body Varial: Jump flat-footed and spin your body 180 degrees in the air while the board stays put, landing in your switch stance. But to make it harder i say since you are now in switch position the left stick should be reversed.  So you would have to press jump, while in the air reverse the left stick to keep momentum, otherwise you go down.  Easy when standing still, harder at speed."; then "The jump button for the body variable is screwing me up.  Make it a separate button.  The circle button should be the trick button.") Trick (`sim.trick()`): switch stance, left stick reversed. `physics.js` "body varial", `rider.js` `_varial`, `controls.js` `varialOn`; `bodyvarial.test`.
Details: `body-varial.md`.
