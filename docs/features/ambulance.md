# The ambulance: a 30 mph+ nosedive, or no health left, ends the ride

The owner (2026-11-30): "If you crash from a 30mph+ nosedive there should be an ambulance and the ride is over."
Then: "And then the ambulance carts you off when you run out." (of health: `docs/features/health.md`).

**Two reasons** (`ambulance.reason`): `'nosedive'` as below, and `'health'`: any fall whose damage
empties the health meter (`ambulance.crash(cause, v, travel, out)`, `out` from `Health.fall`; it
defaults to false, so every other caller is unchanged). Everything after the dispatch is the same;
the Ride over screen's line says why (`rideOverLine`: "Out of health after a hard landing. The
paramedics have you.") and its fourth tile is the last fall instead of the nosedive speed.

## What happens

1. The player nosedives (`BoardSim.crash('nosedive')`) at `AMBULANCE_V` or more: |v| along the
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
   to the hi-lo. After `MEDIC_OUT` 0.5 s two medics get out (inside the van's box at first, so they
   never pop in) and walk at `MEDIC_V` 1.8 m/s to stand `MEDIC_STAND` 0.85 m from the rider.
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
  places both ways, where it stops, the medics, `reset()`, the numbers, and a `BoardSim` held at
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
