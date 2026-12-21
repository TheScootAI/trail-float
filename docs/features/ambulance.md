# The ambulance: no health left ends the ride

The owner (2026-11-30): "If you crash from a 30mph+ nosedive there should be an ambulance and the ride is over."
Then: "And then the ambulance carts you off when you run out." (of health: `docs/features/health.md`).

## Why (docpass, 2026-12-12: the owner's intent, what was tried, the reasons for the numbers)

- **The owner's intent**: "If you crash from a 30mph+ nosedive there should be an ambulance and the ride is over."; then superseded by health: "make it so falling at max speed just does a lot of damage, not instant kill anymore": only a fall that empties the health meter sends it.
- **Then**: "When you are out of health and laying on the ground, you should be able to rotate the camera around." (look around while knocked out).
- **Why never a nosedive alone**: the owner's 2026-12-01 change; a single bad crash is costly, not the end.

## 2026-12-01: a nosedive no longer sends it by itself

The owner: "make it so falling at max speed just does a lot of damage, not instant kill anymore".
A 30 mph+ nosedive now costs 60 + 3 per mph over 30 health, at most 78 (`health.js` `nosediveDamage`:
30 mph 60, 31 63, 33 69, 36 and up 78), so it is an ordinary fall: the rider gets up. It sends the
ambulance only when it empties the meter, i.e. as a second big one or after other falls ("Out of health
after a nosedive. The paramedics have you."). `needsAmbulance` is now always false (kept so callers and
tests read one place), `AMBULANCE_V` stays as the 30 mph mark. With `?health=off` nothing sends it.
`__tf.ambulance.send(mph)` sets health to 1 and nosedives, so it plays the whole sequence as before
(reason `'health'`, last fall "Nosedive"). The older text below describes the original rule.

**The reason** (`ambulance.reason`) is `'health'` (`'nosedive'` is kept for old callers, never set now): any fall whose damage
empties the health meter (`ambulance.crash(cause, v, travel, out)`, `out` from `Health.fall`; it
defaults to false, so every other caller is unchanged). Everything after the dispatch is the same;
the Ride over screen's line says why (`rideOverLine`: "Out of health after a hard landing. The
paramedics have you.") and its fourth tile is the last fall (the `'nosedive'` tile, "Nosedive at", is unreachable now).

## 2026-12-04: look around while knocked out

The owner: "When you are out of health and laying on the ground, you should be able to rotate the camera around."

**What blocked it.** Nothing in the camera: `ChaseCamera.update` applies `input.orbitX / orbitY` in every state,
and with the rider at rest (|v| under 1 m/s) the orbit never eases back, so a **mouse** drag already orbited the
knockout. But on a phone every touch on the canvas became a stick (left half speed, right half steer) and a
gamepad never orbited (sticks must never move the camera while riding: "nuts", `tests/input.test.mjs`), so on the
owner's phone and controller there was no way to look round.

**Now.** While the ambulance has the ride (`main.js` `knocked` = state `'riding'` and `ambulance.holds`: from the
fall that empties the meter, through dispatched / arriving / stopped, until the Ride over screen) `input.lookAround`
is on:
- a **touch drag** anywhere on the canvas orbits (`TOUCH_ORBIT` 0.006 rad/px across, `TOUCH_PITCH` 0.004 up and
  down, the mouse's directions) and makes no stick; thumbs still down from riding let go of their sticks (the rings
  hide) and a finger already down takes the view on its next move;
- the gamepad's **right stick** orbits (`Input.look(dt)`, the Workshop's `PAD_ORBIT` 1.8 / `PAD_PITCH` 1.2 rad/s)
  and steers nothing;
- the **mouse** drag is as before (it orbits riding too, easing back behind once let go and moving).
Riding nothing changes: `lookAround` is false, the sticks are speed and steer only. An ordinary fall (the rider gets
up) is not a knockout: no look-around then. The orbit stays where it was turned (the body is still), the camera keeps
its calm fall-follow point (`FALL_FOLLOW`), its pitch is the usual -0.5 to 0.9, ground clearance as always, and the
arm stops `BOX_CLEAR` 0.5 m short of the van's footprint (`camera.js` `armBox`, at once however fast the view swings;
measured: a full sweep at arm 3.7, 5.5 and 11 m never put the camera inside it). Ride again or Menu (`chase.snap`)
puts the camera behind again.

**HUD.** `body.knocked` hides Jump, Look, Stop and Taunt (nobody is riding) and shows `#lookHint`, a quiet line bottom
centre, "Drag to look around" ("Right stick or drag to look around" with a controller, `body.gamepad`); it fades once
they look (`body.looked`). Pause and the Ride over screen are unchanged.

Checked: `tests/input.test.mjs` (a touch drag orbits and makes no stick; thumbs down from riding let go; the right
stick orbits and does not steer; riding, neither moves the camera), `tests/lookback.test.mjs` (knocked out the orbit
swings the camera round the rider and holds; riding it eases back; `snap()` clears it; `armBox`). Headless Chromium
(`__tf.loop(n)` runs the loop's own update, input polled): a CDP touch drag and a faked gamepad's right stick turned
the view at 844 x 390 and 666 x 306, a mouse sweep at three arm lengths; screenshots before and after. Not checked: a
real finger or controller (no touch screen or gamepad here).

## What happens

1. (Superseded by the 2026-12-01 section above.) The player nosedives (`BoardSim.crash('nosedive')`) at `AMBULANCE_V` or more: |v| along the
   nose at the moment the nose drops (the value `onCrash(cause, v)` passes, before the riderless
   board slows). Riding switch counts the same. A slower nosedive, and every other fall (rock, tree,
   landing, sideways, water, ...), is a fall as before: the rider gets up and carries on.
2. **Dispatched** (`DISPATCH_DELAY` 1.2 s): the toast "Ambulance on the way" (shown again as it sets
   off, in case a friend's subtitle hid it). The respawn timer is cancelled and `respawn()` refuses
   while the ambulance has the ride (`ambulance.holds`): no R, no automatic reset, no getting up.
3. **Arriving**: it drives in along the trail from `APPROACH` 80 m ahead of where the player was
   going (so it comes out of the fog toward the chase camera, which hangs behind the fallen body;
   coming from behind it would park on the camera), at `DRIVE_V` 12 m/s, braking at `BRAKE` 3 m/s²
   to stop with its front bumper `STOP_GAP` 4 m short of the body (along the trail, from wherever
   the body is: it may still be sliding), `SIDE` 1.35 m off the centre line on the other side from
   the body. It dithers in over `FADE_IN` 1.5 s (`alphaHash`). Placement is `trailAhead` /
   `nearestTrail` / `surfaceHeight` only (never `s + dist`); it is not solid and has no physics.
4. **Stopped** (`SHOW_TIME` 4.5 s): the light bar flashes red and blue in turn (a double flash each,
   `FLASH_HZ` 2.2), a soft red / blue wash lies on the ground round it, the siren goes from the wail
   to the hi-lo. After `MEDIC_OUT` 0.5 s two medics get out on the side of the van nearest the rider
   (the owner, 2026-12-03: "when the guys come out of the ambulance, just have them start on the side that
   is closest to the player.  Right now they come walking through the ambulance."): at the cab door and
   the side door, just clear of the van's footprint (`FOOT_HALF_W` 1.18 m to the mirrors, `FOOT_FRONT`
   2.74 m, `FOOT_BACK` 2.46 m: `rescue.js`'s model), and walk at `MEDIC_V` 1.8 m/s to stand `MEDIC_STAND`
   0.85 m from the rider. A straight line that would cross the van (kept `MEDIC_R` 0.3 m off it) goes round
   its near corner first (`_goal`, `segmentHitsBox`); a spot by the rider that would be against the van is
   pushed out to its nearest face. They now appear beside the door (they used to start inside the box and
   walk out through the bonnet).
5. **Over**: the Ride over screen (`#rideOver`, `rideover.js`): distance (the HUD's unit), ride time,
   top speed this ride (`hud.top`), the nosedive speed (or, out of health, the last fall), Falls and
   Damage taken (`health.js`), in three columns (two on a narrow screen), and **Ride again** (behind the fade: back
   to the ride's start `startS`, distance and battery reset, friends placed, then `start()` from
   `'menu'` exactly as Ride on the title screen, so `hud.newRide()`) or **Menu** (the same reset,
   then the title screen on its last step). Esc / P / gamepad B there is Menu, gamepad Start is Ride again,
   A presses the ringed button (`docs/features/controller.md`); Enter and Space do nothing unless the
   arrow keys have put the focus ring on a button, and then they press it. While it is up (`main.js` state `'over'`) the stick and the jump do nothing, the
   friends stay with the fallen rider (`buddy.js` 'return' while `sim.crashed`), the traffic
   director stops, and the world keeps drawing behind.

The friends react through the existing `crash` chatter event (no new lines were recorded).

## Code

- `src/ambulance.js` (no three.js, no DOM): `needsAmbulance(cause, v)`, `Ambulance` (the state
  machine `idle -> dispatched -> arriving -> stopped -> over`, its pose, the medics), `rideStats()`
  and `clock()` for the screen. `tests/ambulance.test.mjs`: 29.9 mph no, 30.1 yes, other causes
  never, switch counts, slow then fast in one ride, the sequence in order and on time at several
  places both ways, where it stops, the medics (they start on the rider's side and never enter the van's
  footprint: 40 rides, both ways, the body either side), `reset()`, the numbers, and a `BoardSim` held at
  31 mph with full lean on a flat stretch nosediving and sending it (forward and switch; 29 mph
  does neither).
- `src/world/rescue.js`: the van, built on the first frame that shows one and disposed on Ride
  again / Menu. One merged vertex-coloured Lambert mesh (about 490 triangles: white body,
  orange-red stripe, red crosses on the sides, back and roof as geometry, no writing), two unlit
  meshes for the light bar's halves and the corner flashers, one for head and tail lights, and the
  ground wash (an additive grid laid on `surfaceHeight`, not a light: a light would recompile every
  material). 5 draws plus the body's shadow. The medics are hiker meshes in `traffic.js` (`extra`,
  palette `MEDIC`: white shirt, navy trousers and cap, a red bag): no extra draws.
- `src/audio.js` `Sound.siren(level, pan, far, closing, hilo)`: two oscillators (a sawtooth and a
  triangle an octave down) swept by a triangle LFO (`SIREN_WAIL` 0.24 Hz, ±420 Hz round
  `SIREN_HZ` 1 kHz), switched to a square LFO (`SIREN_HILO`) once stopped; louder and brighter as
  it comes near, panned, a Doppler detune. Straight to the master; the bed steps back to
  `SIREN_DUCK` once as it starts and comes back once as it ends (never per frame, which would fight
  `say()`'s duck). Nobody has heard it: the cloud container has no sound.
- `src/main.js`: `onCrash` dispatches (riding only); `tick()` steps it (so `__tf.run` plays it out);
  `endRide()`, `freshRide(again)`, `siren()`.
- `index.html` `#rideOver`: fits 390 x 664, 844 x 390 and 874 x 292 with no scrolling; 44 px
  buttons and more.

## Testing it

`window.__tf.ambulance`: `send(mph = 31)` starts a ride if need be and nosedives at that speed;
`__tf.run(seconds)` plays it out (about 10 s to the stop, 15 s to the Ride over screen); `again()`,
`menu()`, `.amb` (the state), `.rescue`. For a screenshot of the screen set
`transition: none` on `.overlay` and `#hud` first (a CSS fade is caught half way otherwise).

## The threshold, measured

`AMBULANCE_V` is `V_NOSE` (30.0 mph). Full lean held along the real trail (autopilot, no
obstacles, 2026-11-30): from s 3800 the nose dropped at 30.17 mph (0.6% grade), 4800 at 30.27
(0.2%), 12000 at 31.08 (4.2% down), 20000 at 30.15 (4.0% up): all brought the ambulance. A
nosedive up a steeper climb (down to 28 mph there) does not; `tests/physics.test.mjs` allows a
dive 0.05 m/s under the nosedive speed, so one just under 30 mph on a slight climb is possible
and is an ordinary fall.

## Rules that must not break (moved from CLAUDE.md)

Must not break: only a fall that empties the health meter sends it (reason `'health'`; never a nosedive alone; `?health=off`: nothing); other falls get up as before; `respawn()` refuses while `ambulance.holds`; it is stepped in `tick()` (so `__tf.ambulance.send()` + `__tf.run` play it out), is not solid, and costs nothing until sent.

Moved from CLAUDE.md 2026-12-03, full text: Must not break: only a fall that empties the health meter sends it (reason `'health'`; never a nosedive alone; `?health=off`: nothing); other falls get up; `respawn()` refuses while `ambulance.holds`; it is stepped in `tick()`, is not solid, costs nothing until sent.

Original CLAUDE.md text, before the 2026-12-03 trim (`;the rest in the write-up` boilerplate dropped everywhere):

```
Must not break: only a fall that empties the health meter sends it (`'health'`; never a nosedive alone; `?health=off`: nothing); stepped in `tick()`.
```

## As CLAUDE.md had it before the docs review (2026-12-05, verbatim)

Lines shortened, regrouped or corrected in CLAUDE.md on 2026-12-05 (every owner quote stays there), as they stood.

From "The ambulance":

```text
(the owner: "If you crash from a 30mph+ nosedive there should be an ambulance and the ride is over."; 2026-12-01: "make it so falling at max speed just does a lot of damage, not instant kill anymore") `src/ambulance.js`, `world/rescue.js`, `rideover.js`, `audio.js` `siren`, `main.js` state `'over'`; `tests/ambulance.test.mjs`.
```

## From CLAUDE.md, Features (moved 2026-12-21, verbatim)

### The ambulance
(the owner: "If you crash from a 30mph+ nosedive there should be an ambulance and the ride is over."; 2026-12-01: "make it so falling at max speed just does a lot of damage, not instant kill anymore") `src/ambulance.js`, `world/rescue.js`, `rideover.js`, `audio.js` `siren`, `main.js` state `'over'`; `ambulance.test`.
Then "When you are out of health and laying on the ground, you should be able to rotate the camera around.": drag or right stick, knocked out only.
Details: `ambulance.md`.
