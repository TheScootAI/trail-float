# Board speed, pushback numbers and the top-speed readout

The full text, moved verbatim from CLAUDE.md ("How the owner works", Decisions already made). The owner's decision and quotes also stay in CLAUDE.md, which wins if the two ever disagree. Paths are from the repository root.

## Why (docpass, 2026-12-12: the owner's intent, what was tried, the reasons for the numbers)

- **The owner's numbers** (2026-11-29, a real GT-S): beep 22, buzz (28 since the owner's "change the haptic buzz pushback sound to start at 28mph."), nosedive 30, 32 down, 28 up.
- **Why a speed scale and not faster numbers**: the owner picked "Real speed up 1.5x, numbers stay" (the numbers are the real board's); 1.5 was "too fast", so 1.25. Scaling the ground motion inside the sim was tried and rejected (8.5 times the jumps, every jump 2.25 times as far: "Why this and not the others" in this doc).
- **The feel pass**: hikers, bikers and animals keep the wall clock; onewheelers the world's (the owner's "Hikers, animails, bikers, should not be faster.  Other onewheelers would be so they pass by us.").

## Speed numbers (Onewheel GT-S)

  - Board is tuned to a Onewheel **GT-S**, with the owner's own speed numbers (2026-11-29: "Pushback
    beep at 22, haptic starts at 25, nosedive at 30, unless going down hill where it could get to
    32. Uphill maybe 28"): pushback and its one beep from 22 mph (`V_PUSHBACK`), the haptic buzz
    from 25 (`V_BUZZ`), the nosedive past 30 mph on the flat, 32 down a 10% descent, 28 up a 10%
    climb (`noseSpeed(grade)` in `physics.js`: linear in the grade along the way of travel, 4 m
    baseline, smoothed; full beyond 10%; riding switch the same). Full lean reaches 25 mph in 4 to
    5 s, and from 25 to 30 on level going (a great lake's shore, six of them) takes 5.5 to 6.5 s; a
    climb on the way stretches that (from s 4800 it took 30 s, mostly a 9 to 19% climb). The nose
    drops about 1 s after passing the nosedive speed while still leaning forward (easing off to
    neutral or back drains it). Measured: 0 to 22 mph at full lean 3.5 to
    3.8 s. Under about half charge the flat tops out at 28 to 29.6 mph (only a descent dives).
    Friends' `V_MAX` stays 12.2 m/s (27 mph): a player holding more than that leaves them.
    (Superseded 2026-12-04: a friend's ceiling is now 1 mph under the nosedive speed, `friends.md` "Keeping up with a fast player".)
    (Superseded 2026-12-04: the haptic buzz starts at 28 mph, `V_BUZZ`, the owner: "change the haptic buzz pushback sound to start at 28mph.  and lower the volume of it a bit."; `sound.md`.)

## Speed scale (2026-12-04)

(Superseded in part 2026-12-04: the owner found 1.5 "too fast", so `SPEED_SCALE` is **1.25** now; see "Default now 1.25" below. The design and its reasons stand; read "1.5" in this section as the first value tried.)

The owner, after the speed-feel work (`speed-feel.md`): "lets try adjusting the speed.  it still feels a slow." Then:
"to be clear on speed.  What is 30mph now should be what 20 feels like I think". Asked to choose between three
readings they picked "Real speed up 1.5x, numbers stay", and added: "i think it is a simple adjustment of the math
is all for the speed."

**What it is.** One constant, `SPEED_SCALE` = 1.5 in `src/rider/physics.js` (beside the speed numbers), and one place
that applies it: `tick()` in `src/main.js` feeds the fixed-step loop `worldDt(dt, SCALE)` seconds per frame instead of
`dt`. The world plays 1.5 times faster than the wall clock. The board's own speed `v`, the HUD number, TOP / BEST and
every threshold (pushback 22, buzz 25 (28 since 2026-12-04, `sound.md`), nosedive 30 / 32 down / 28 up, Redwood's 25, the 20 mph wobble, the friends'
ceiling, a passing onewheeler's 32) are exactly what they were, and so is every path the board can take: a shown 20 mph
now passes the trees as fast as a shown 30 did, along the line a 20 mph rider always rode. At 1 the game is as it
was, bit for bit (`worldDt(dt, 1) === dt`). Compare with `?speedscale=1` (any value 0.5 to 3).

**Why this and not the others.** Three designs were weighed:

1. *Scale the ground motion inside the sim* (`_advance`: position += v x 1.5). Tried as a spike: the autopilot stayed
   up, but the ground then leaves the wheel 1.5 times faster too, so the board took to the air 8.5 times as often at
   20 mph (16 landings in 10 minutes became 136; 31 became 266 at 25), every jump flew 2.25 times as far, turns went
   1.5 times as wide for the same steer, and "speed" would mean two things all through a 1,900-line file (bonk
   timing, look-aheads, closing speeds, `landAngle`, grip, the friends, the autopilot). Dozens of tests would move.
2. *Scale every constant* (thresholds, power, drag, the friends, traffic, the camera, the HUD's conversion): the
   board would really do 45 mph at a shown 30 on a trail built for 30, with real gravity and real grip: bends, drops
   and rollers would all need rebuilding. Not simple, and every m/s number in the tests changes.
3. *Play the world faster* (chosen). The sim is untouched, so corners, jumps, bonks, ruts, friends and every test
   hold by construction; the change is a multiplication in one place.

**What follows the world's pace** (given `worldDt`): the player's board, the friends (so they keep up at the same
shown mph), pile-ups and the other onewheelers. (Until the feel pass below also the rest of the trail traffic, the
wildlife and a fall's ragdoll, `Rider.fallClock`: all three are on the wall clock now.)

**What stays on the wall clock**: the HUD, the segment timer and its records, ride time, toasts, subtitles, voices
and chatter, the reset after a fall and how long a body must lie still, the ambulance, health regeneration, haptics,
the tutorial's beats, poses (riding-straight motion, stepping off, getting up), the camera's easing, foliage sway,
dust. The air-time toast shows wall seconds (`sim.airTime / SCALE`).

**What a rider times by hand keeps its wall-clock length** (`BoardSim.clock`, 1 unless `main.js` sets the player's):
the preload (`PRELOAD_TAP`, `PRELOAD_TIME`), the bonk, lip, boost and pull-back windows (`JUMP_EARLY`, `BONK_LATE`,
`LIP_LATE`, `BOOST_WINDOW`, `LAND_PULL_BEFORE` / `AFTER`), the nosedive's build and drain (`NOSE_RATE`: still about a
second past the nosedive speed), the knock's and the speed wobble's sway and timing (`WOB_HZ`, `WOB_TAU`, `SW_HZ`,
`SW_HOLD`, `SW_GROW`, `SW_TAU`: the owner had called 5 Hz "like a spaz", so 2.2 Hz must not become 3.3), the tail
sway, the landing crouch and `NEAR_COOL`. Times are multiplied by the clock, rates divided. The friends' boards stay
at clock 1 (their riding is bit for bit as before).

**What reads the board's speed as a physical velocity on the wall clock gets `v x SCALE`**: the chase camera (its
lead, distance, shake and field of view: `ChaseCamera.speedScale`; the view is as wide at a shown 15 mph as it was
at 22), the bridge planks' rate (`Sound.speedScale`: 1.5 times the thumps a second) and the quick stop's time to a
stop (`stepoff.js` `decel`). "The number" stays `sim.v` everywhere else: the HUD, TOP / BEST, the edge blur (the
owner asked for it "when going over 20mph"), the post chain's speed, rumble, health damage, chatter, and the pitch of
the motor and the tyre (tuned by ear against the owner's numbers; unverifiable here).

**What changes that nobody asked for** (the cost of the simple way; say so when the owner reports on it; the owner
did, and "Feel pass" below changed the gravity, the fall and who walks faster):
- Acceleration and braking are 1.5 times quicker on the wall clock: 0 to 22 mph in about 2.5 s (was 3.5 to 3.8),
  25 mph to a quick stop in about 1.3 s. Steering answers 1.5 times quicker too (it has to: bends arrive 1.5 times
  sooner).
- Gravity looks 2.25 times stronger: a hop's air time is two thirds of what it was, a fall tumbles faster.
- A bend is as hard as it was at the same shown mph, not as hard as it was at 1.5 times it: the trail can still be
  ridden at 25. (Reading 2 above would have made a shown 20 corner like today's 30.)
- The friends' own timers (ten seconds behind, the wait at a drop) and traffic's are world time: two thirds as long.
  Hikers walk, and animals move, 1.5 times as fast.
- Segment times are wall seconds, so every stretch is ridden in two thirds of the old time: the first ride beats
  every saved best (`tf-segment-bests` was left alone).
- More work per frame: 180 physics steps a second for each of three boards instead of 120, and the ground streams in
  1.5 times as fast. Measured with `tools/cpuframe.cjs --speed 12 --seconds 20` (High, z 120, a held 27 mph, the
  container's CPU; JavaScript only, mean / p95 / worst per frame): 1.21 / 3.6 / 9.8 ms at scale 1 and 1.68 / 4.4 /
  12.7 ms at 1.5 (the board 0.45 to 0.63 ms, terrain 0.35 to 0.47, ground cover 0.27 to 0.40). A phone's CPU is 3 to 5 times slower, so the worst frames at top
  speed could reach 40 to 60 ms there: a hitch, and things may be drawn in later than they were (pop-in). Unverified on
  a phone; ask for the pause menu's FPS readout at speed.
- Battery: the same charge per metre, so 20 miles of range lasts two thirds as long on the clock.

**Trying another value** (the owner: "ok, finish what you started, but if I want to tweek it further just to get the
feel of the speed, could we just change the formula and try it and then once I find the right feel then you do the rest
of the physics work?"). Yes: `SPEED_SCALE` is the only knob and everything above follows it (`SCALE` in `main.js`).
- *To try one without a new build:* open the game with `?speedscale=1.35` on the address (any number from 0.5 to 3).
  It is remembered on that device (`tf-speedscale`), so reloads, a new ride, Start at, the art style page and the
  quality / time-of-day reloads keep it (they all rebuild the address from the current one, and the saved value covers
  an address without it); `?speedscale=default` forgets it. The build line on the title screen and the pause menu reads
  `build abc1234 · speed x1.35 (default x1.5)`, or `· speed x1.5` on the default. An installed home-screen app has no
  address bar and (on iOS) its own storage: there the default is what you get, so trying values means the browser, or
  a new build with the constant changed.
- *To change the default:* edit the one line `export const SPEED_SCALE = 1.5;` in `src/rider/physics.js`, and the two
  places a test names the number (`tests/speedscale.test.mjs`: `assert.equal(SPEED_SCALE, 1.5)` and the `1.5` in the
  first test's `worldDt(dt)` line). Nothing else: no other file holds the value.
- *Checked at 1.2, 1.35, 1.5 and 1.75* (headless autopilot, 400 s of board time each at a shown 10, 15, 20 and 25 mph,
  the player's `clock` at the scale): no falls at 10, 15 or 20 at any of them, the same landings (3 / 5 / 13) and the
  same metres; at 25 the autopilot, which never eases off a rock, takes the speed wobble 10 or 11 times at every scale,
  1 included.
- *Once the owner settles on a value, re-verify:* `node tools/testsum.mjs` (all of it); the real loop at that value
  (`__tf.run` in headless Chromium: metres per minute at a shown 20 mph is the scale times the old 456 m); the
  time-shaped things that scale with it and were left alone on purpose, each a decision for the owner once the pace is
  final: acceleration and braking times, the look of gravity (hop air time, falls), the friends' and traffic's own
  timers, hikers' and animals' pace, the segment bests saved before the change (`tf-segment-bests`), the camera's
  field of view (already full at a shown 22 / scale mph), the edge blur's onset (still a shown 16 mph), the motor's
  and tyre's pitch (still the shown speed), CPU on the phone (the scale times 120 physics steps a second per board).
  That list is "the rest of the physics work".

**Checked** (`tests/speedscale.test.mjs`): the constant; scale 1 is the wall clock exactly; four autopilot rides end
where they did before the change (numbers taken from the code before it); main.js's loop at 1.5 covers 1.5 times
the metres per wall second at a shown 20 mph along the same path; the preload and the bonk window keep their
wall-clock length at clock 1.5, and so does the speed wobble (held, it throws 1.26 s of wall clock after the hit at
either pace, swinging 2 times a second; eased off, it is saved 0.44 s after). The tutorial's line at clocks 1, 1.2,
1.35, 1.5 and 1.75 (headless, the field laid): the rocks and the log ridden at 10 mph without a fall; the pushback run
buzzes at 209 m and nosedives at 279 to 287 m (the field ends at 350), 5.6 s of wall clock after the buzz at 1 and
4.0 s at 1.5; the log's wobble throws a pinned rider and is saved by easing off 0.3 or 0.6 s after the hit, or by
holding jump, at every one. The lesson's own counters (how long a steer or a look is held) are on the wall clock. In the page
(`?tutorial=1`, `__tf.tutorial.run`, scale 1 and 1.5): the first three beats (get on, ride and steer both ways, brake to
a stop) advance at both, the 40 m of beat 2 in 11.7 s and 7.7 s. Not looked at in the page at 1.5: the hands held in
step 1, the rocks, the log, the buzz card. In the real loop (headless Chromium, `__tf.run`, 60 s, Low): 252 / 361 / 456 m at a
shown 10 / 15 / 20 mph at scale 1 and 379 / 551 / 711 m at 1.5, the same top speed shown, no falls, friends alongside;
at 25 the autopilot (which never eases off a rock) took the same speed wobble at both. At 1.2 / 1.35 / 1.75 a shown
20 mph covered 558 / 635 / 838 m in the minute; a value asked for on the address was still on after a load without it,
and `?speedscale=default` cleared it; the build line read as above and fits the 844 x 390 title screen. Not checked, because nobody
can here: frame rate on a phone, what it feels like in the hand, the sound.

## TOP / BEST on the HUD

  - **Superseded layout (owner, 2026-12-03: "The speed should be in the top center of the screen.  And then move the timer to where the speed is now"):** the big speed number and unit are now top centre (`.speed`, size `--spd`), the segment timer is top left in the speed's old slot and battery, distance, health and TOP / BEST sit under it (`.tl`: `#seg` then `.meta`). `#warn` and `#air` start below the speed (`calc(var(--spd) * 0.9 + 26px / 70px)`; held upright `120px` / `164px`, under the left stack). The text below says "top left" for the speed: read it as the stats.
  - **Speed, battery and distance are in the top left corner.** On a phone the left thumb
    covers the bottom left. The frame-rate readout moved to the top right to make room.
    Under them, `#top`: "TOP 26.0 mph · BEST 27.4" (the owner: "we should record your
    top speed in the upper left"): this ride's top (the largest |v| while riding, on the ground
    and not crashed; it starts again when Ride is tapped on the title screen, not on a respawn,
    `hud.newRide()`) and the best ever, kept in `tf-top-speed` (m/s). A new best is saved and
    toasted ("New top speed 26.0 mph") once the peak is over (1 mph under it, or a crash); never
    on the very first ride on a device (no saved best when the ride began), and a later toast in
    the same ride needs half a mph more than the last one. It is a line of its own under the battery and the
    distance (`.meta` wraps): beside them, a subtitle (`#air`, centred at 92 px down) ran into it.
    Checked at 844 x 390 and 874 x 292: clear of subtitles, and in Redwood at 844 x 390 just clear
    of the speed picker (1 px); at heights under 340 px it is hidden in Redwood, where the picker
    reaches up to it (there the picker's top button already covers the battery icon: so before).
    (2026-12-03: the speed picker is gone, and with it the rule hiding TOP in Redwood under 340 px: TOP shows in both modes.)

## Battery range

The owner: "Just want to make it that on average we would get about 20 miles of range." `BATTERY_DRIVE` /
`BATTERY_IDLE` / `BATTERY_REGEN` in `physics.js`; drain is per metre of traction along the WAY OF TRAVEL (riding
switch drains the same; it once used the nose's sign, so switch regenerated). Measured with
`node tools/battery_range.mjs <m/s> 0 31200 [var]` (autopilot over the whole 25.5 mi of trail, 100% to the 3% floor):
before the tune 5 m/s 15 mi, 7 11, 8 9.3, 9 7.9, 11 6.0; after 5 m/s 32.5 mi, 7 23.5, 8 19.9, 9 16.9, 11 13.0, and
a ridden-with-speed-variation 8 m/s 19.1. Regeneration is about 2% of the drain (the trail is gently graded; 0.001
of a battery per mile). Pinned by `tests/physics.test.mjs` (17 to 23 mi at 8 m/s over a 6 km stretch).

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
  - **Bolt, Ranger and Pixie** (the owner: "Add three more characters", 2026-11-29) are made
    the same way, each by its own `tools/rider_<name>.mjs` restyle step with the helpers in
    `tools/rider_kit.mjs`. Pixie has her own hair ("Pixie is just a clone of
    Michelle. She needs a different hair style": a spiky violet pixie cut). No voices until
    `voices.json` has an entry: a character without one is silent. Recipes: `docs/features/characters.md`.
  - **HowLau** (display name exactly "HowLau"; id and file `howlau`) is a friend of the owner's,
    dressed from a photo the owner sent ("Make a character called HowLau for him") (`tools/rider_howlau.mjs`;
    race plate "59" on the **left** thigh). Ids whose label is not the id with a capital first letter go
    in `RIDER_NAMES` in `main.js`. Recipe: `docs/features/characters.md`.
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
    top speed in the upper left"): this ride's top (the largest |v| while riding, on the ground
    and not crashed; reset by Ride on the title screen, not by a respawn,
    `hud.newRide()`) and the best ever, kept in `tf-top-speed` (m/s); a new best is toasted ("New top speed 26.0 mph"). Toast rules
    and layout checks: `docs/features/speed.md`.
  - **Friends, not a race.** Up to two riders come along ("we are friends on an adventure
    ride together"): they lead a little ahead but let you pass ("if I send it and get in front for a bit that is fine"), follow a few metres behind for ten seconds, then drift back in front; they wait when you stop, come back when you fall, fall off now and then, and if you do not wait they catch up and take the front again ("the closest to a race we get"). No timer, positions or score. Picked on the Friends step (Solo = none); "friends should default to Howlau and Gent".

## Origin (moved from CLAUDE.md)

- Top-left HUD: the frame-rate readout is top right; `#top` reads "TOP 26.0 mph · BEST 27.4"; a new best is toasted ("New top speed 26.0 mph").

### As CLAUDE.md had it (moved 2026-12-04, verbatim)

Lines shortened in CLAUDE.md to make room for the speed scale's quotes; nothing the owner said was removed there.

    32. Uphill maybe 28"): `V_PUSHBACK`, `V_BUZZ`, `noseSpeed(grade)` in `physics.js` (riding switch the same).
    Friends' `V_MAX` stays 12.2 m/s (27 mph): a player holding more than that leaves them.
    Timings: `speed.md`.
  - **Speed is top centre; the segment timer, battery, distance, health and `#top` are top left** (the owner: "The speed should be in the top center of the screen.  And then move the timer to where the speed is now"; the left thumb covers the
    bottom left). Under the timer, `#top` "TOP 26.0 mph · BEST 27.4" (the owner: "we should record your
    top speed in the upper left"): this ride's and the best ever (`tf-top-speed`); a new best toasts "New top speed 26.0 mph". `docs/features/speed.md`.
  ("default to high quality not low", 2026-11-29): `pickQuality`, key `tf-quality-v2`; `adapt.js` sheds load. Ultra Lite was removed ("ultra lite is still unplayable.  So no need for it."). The
  whole title screen must fit that height (`@media (max-height: 480px)` in `index.html`); for performance ask for the pause menu's FPS readout.
  ducks to `DUCK` 0.4 under a spoken line. Later: "sound is not working from the start, i have to go in and adjust the sound to get it to work" (`sound.start()` on the first tap anywhere). Then "the sound is gone until i touch the screen again": pause only mutes. **There is no sound on / off
  control** (removed at the owner's request, 2026-11-29: no Sound button or M key, an old `tf-mute` ignored). The speed-rush wind is muted ("lets try muting the background \"Wind\" sound": `WIND_LEVEL` 0, `sound.md`).
  does"). `sim.beep` (22 mph), `sim.haptic` (25 mph to the nosedive speed); `Sound._warn()` ("just one beep", twice
- **Bridge planks** (the owner: "a sound effect for going over bridges that sounds like going over wood planks. Thump Thump Thump Thump Thump real fast"): `Sound._planks()` in `audio.js`; `docs/features/sound.md`.
  on the ears": `GRIT_LEVEL` 0.12. Details: `docs/features/sound.md`.
    ride together"): they let you pass ("if I send it and get in front for a bit that is fine"), catch up and take the front again ("the closest to a race we get"). No timer, positions or score; the taunt is opt-in ("Taunt"). Picked on the Friends step (Solo = none); "friends should default to Howlau and Gent". Behaviour: `docs/features/friends.md`.
- **How steep is "steep"**: +18 m over 30 m (about 107% grade), climbed with side-to-side turns ("When I had said STEEP, I meant this!"); no mountain-grade defaults. `docs/features/editor.md`.
  - **HowLau** (display name exactly "HowLau"; id and file `howlau`) is a friend of the owner's, from a photo ("Make a character called HowLau for him") (`tools/rider_howlau.mjs`;
    plate "59", left thigh).  Recipe: `docs/features/characters.md`.
- **The trail has to read at a glance**: check the phone-preset screenshot before changing ground colours. Installable web app; the title screen fits 292 px (`menu.md`).

## Default now 1.25

The owner, on the 1.5 build: "that is too fast.  I think you did 1.5x from what we had?  try 1.25". `SPEED_SCALE` is 1.25 (2026-12-04); the 1.5 figures above (times quicker, ground covered, per-frame cost) were measured at 1.5 and scale with the number. `tests/speedscale.test.mjs` pins 1.25 and still rides its loops at an explicit 1.5.

## Feel pass (2026-12-04)

The owner, having played 1.25: "that was pretty good", then: "I think you should take a pass.  Hikers, animails,
bikers, should not be faster.  Other onewheelers would be so they pass by us.  And then the physics for everything
should feel right." (And before, of the trial values: "once I find the right feel then you do the rest of the physics
work?": this is that work.) Tests: `tests/speedscale.test.mjs` ("feel pass: ..."), `tests/passersby.test.mjs` and
`tests/fauna.test.mjs` (the ones named "1.25"). Everything below is measured headless; nobody here can feel a
controller, hear a sound or see a frame rate, so how it feels is the owner's to say.

The rule the pass follows: **what the trail asks of the board keeps the world's pace; what a body does keeps the wall
clock.** At scale 1 nothing changes, bit for bit (`x / 1`, and the four pinned rides in `tests/speedscale.test.mjs`).

### Who keeps the wall clock

`main.js` `animals(dt)` steps the wildlife and the trail traffic with the frame's own `dt` and tells them how fast the
riders really cover the ground (`v * SCALE`).

- **Animals** (`fauna.js`, unchanged inside): a deer runs 9.5 m/s, a bear ambles 0.8, whatever the scale. Their gaits
  are driven by metres moved (`phase += v dt / stride`), so nothing slides. They judge a rider by the true closing
  speed: a deer bolts no later, and a rabbit crosses only with the same seconds to spare (at a shown 25 mph and up it
  hardly ever has them, and stays put or runs away from the trail).
- **Hikers, kids, mountain bikers, rangers, Karens** (`passersby.js` `pace`): the speeds in `KINDS` are metres per wall
  second at any scale. Their leg and pedal cycles are metres travelled (`a.dist`); the idle sways use wall time.
- **The other onewheelers** keep the riders' clock: `ONEWHEEL_SPEED` 32 mph is against the player's SHOWN speed, so one
  still gets by a player at a shown 28 (tested with two friends about), and takes off.
- Each agent runs on its own clock inside `_stepAgent` (`dt * _rate(kind)`), and sees everyone else's speed converted
  to it, so the lane solver, `MEET_TIME`, the brake for someone in the way and the hiker stepping aside all reason in
  their own seconds. A hiker steps aside from `26 m x scale` (the same warning in seconds), kids file up from
  `45 m x scale`.
- The director (an encounter every 20 to 70 s), `PASSER_GAP` and the hoot's lead are wall seconds: as many encounters
  a minute as before the scale (there were 1.25 times as many), fewer per kilometre.
- What can be met how: a biker overtakes only a player under a shown 7 mph now (was 9) and is caught from a shown 19
  (was 23.5); an oncoming biker and a player at a shown 25 close at 22.5 m/s (19.7 at scale 1). Spawn and despawn
  distances are metres (140 m ahead, 150 m past and 70 m on the ground): the busy ride at 1.25 never showed anyone
  appear inside 70 m or go inside 65.
- **Vehicles**: the only ones are a ranger's parked truck (it does not move) and the ambulance, which was on the wall
  clock already.

### The rider's own physics

`BoardSim.pace` (the body: the player's board and the friends', both `SCALE`) and `BoardSim.clock` (the hands: the
player's only, as before).

| | scale 1 | 1.25 before | 1.25 now | decision |
| --- | --- | --- | --- | --- |
| Hop on level ground, a tap: hang time | 0.40 s | 0.32 s | 0.41 s | wall clock |
| ... its height | 0.22 m | 0.22 m | 0.22 m | kept |
| ... how far, at 10 / 15 / 20 / 25 mph | 1.7 / 2.5 / 3.3 / 4.0 m | the same | 2.2 / 3.2 / 4.2 / 5.1 m | 1.25 x: the ground goes by faster |
| Hop with a full preload: hang, height | 0.46 s, 0.27 m | 0.37 s, 0.27 m | 0.46 s, 0.28 m | wall clock |
| ... landing impact (tap / preloaded) | 2.02 / 2.31 m/s | the same | 2.09 / 2.33 | kept |
| Hop up a 12% climb / down a 12% descent at 18 mph | 0.40 s, 0.21 m / 0.62 s, 0.48 m | 0.8 x the time | 0.40 s, 0.21 m / 0.61 s, 0.49 m | as high above the hill |
| Half stick held through a hop: the nose's twist at touchdown | 0.090 rad | 0.090 | 0.092 | kept (air steering on the wall clock) |
| A berm jump, hands off, 18 mph (mean of all 27) | 0.63 s, 4.5 m | 0.50 s, 4.5 m | 0.63 s, 5.5 m | wall clock, 1.25 x as far |
| ... at 27 mph | 0.76 s, 7.8 m | 0.61 s, 7.8 m | 0.77 s, 9.6 m (longest 10.3 of the 16 m landing) | |
| ... falls, hands off, 13 to 34 mph | 0 | 0 | 0 | |
| ... with a held preload at 22 mph, hands off / pulling back | 8 of 27 fall / 0 | 8 / 0 | 9 / 0 | the pull-back still sticks every one |
| A steep drop ridden straight off at 22 / 26 / 29 mph (14 of them): lands past the lip, falls | 5.0 / 5.8 / 6.2 m, 0 / 0 / 3 | the same | 6.2 / 7.1 / 7.7 m, 2 / 3 / 3 | HARDER: it lands further out, where the face has flattened (impact 4.9 -> 6.0 m/s at 22) |
| ... hopped off the lip at 22 mph | 12 of 14 fall | 12 | 12 | |
| 63 one-minute autopilot rides with hops: landings | 1015 | 1027 | 1025 | the wheel leaves the ground where it did |
| ... mean air per landing | 0.47 s | 0.37 s | 0.47 s | |
| ... landings over 3.5 m/s / falls / hardest | 53 / 0 / 4.9 m/s | 54 / 1 / 6.3 | 59 / 1 / 7.3 | a little harder than 1.25 was |
| Stick to 63% of a full steer / a full lean | 0.167 / 0.22 s | 0.133 / 0.18 s | 0.133 / 0.18 s | LEFT: the same metres into a bend (tried on the wall clock, see below) |
| 0 to 22 mph, full lean | 3.8 s, 18.5 m | 3.0 s, 18.5 m | 3.0 s, 18.5 m | LEFT: the same metres |
| Braking 25 mph to a stop, full lean back | 14.4 m | 14.4 m | the same metres (1.25 x sooner on the clock) | LEFT |
| Quick stop from 25 mph | 1.8 s, 8.6 m | 1.45 s, 8.7 m | 1.45 s, 8.7 m | LEFT |
| Yaw rate for a given stick and shown speed | 1 | 1.25 x on the wall clock | 1.25 x | LEFT: the same line through the same bend |
| Nosedive: held 1 mph over | 0.61 s | 0.62 s | 0.62 s | already wall clock |
| Wobble, bonk / lip / boost / pull-back windows, preload | | wall clock | wall clock | already (`clock`) |
| A fall, nosedive at 23 mph: on the ground after / lying still after / how far | 0.39 s / 2.3 s / 14 m | 0.31 s / 1.8 s / 14 m | 0.39 s / 2.3 s / 14 m | wall clock |
| ... at 30 mph | 0.48 s / 3.4 s / 24 m | 0.38 s / 2.7 s / 24 m | 0.48 s / 3.4 s / 24 m | |
| Thresholds: pushback 22, buzz 28, nosedive 30 / 32 down / 28 up, Redwood 25, wobble 20 | | the same | the same | the board's own speed |

**In the air** (`_advance`, `_takeoff`). A board that is off the ground integrates its height with `dt / pace`: the
flight is the scale-1 flight on the wall clock, over ground that passes `pace` times as fast. On the ground, and for
the 3.5 cm gap that decides when the wheel leaves it, nothing changed, so a board takes off exactly where it did (a
real board going 1.25 times as fast would leave every roller: `speed.md` above measured 8.5 times the landings for
that at 1.5, and it was not done). The ground under the longer flight is other ground, `pace` times as far up a climb
or down a face, so at take-off `_takeoff` looks the scale-1 flight ahead (a ballistic walk over `surfaceHeight`: where
and when it would land) and gives the launch what brings this one down after the same wall time on the spot `pace`
times as far on (only over a slope: anything steeper than `AIR_LOOK_GRADE` 1.5 between the two spots is a step, and left alone); the touchdown counts the ground's
rise in the air's units (`pace * groundVy`). On an even slope that is exactly the hill's own extra rise: a hop up a
climb is as high above the hill as it was. Off a crest or a lip the board follows the face down as it did instead of
sailing over it. (A first version credited the smoothed grade at the take-off point only: it launched boards off berm
crests.) Air steering (`AIR_CARVE`, `AIR_TWIST`), the stick's filter while airborne and the overload's drain use the
same wall time, so a longer flight in sim seconds turns the nose no further. `sim.airTime` is still sim seconds
(`LIP_LATE * clock` reads it); `main.js` shows and judges `airTime / SCALE` (the toast from 0.45 s, the friends' "air"
comment from 0.6 s).
What it costs: every flight lands 1.25 times as far on.
- All 27 berm jumps land inside their clear run-out up to 31 mph (3 of 27 past `JUMP_LAND` - 3 m at 31, 24 at 34,
  none fall hands off).
- **A steep drop ridden straight off is harder**: at a shown 22 mph 2 of 14 now fall on the landing (none before), at
  26 mph 3 (none). The board lands 1.2 m further out, where the face has begun to flatten. Rolled at 3 to 6 m/s the
  wheel never leaves the ground, so nothing changed. Say so to the owner; the remedy if it is too much is a longer
  face, not a shorter flight.
- **Ridden straight over the top of a berm** (half a radian into the wall at the apex, hands off, all 23 big berms):
  at 18 mph 3 fall on the landing (none before; the hardest landing 7.0 m/s against 6.0), at 22 mph 11 (9), at 27 mph
  12 (12). The flow section's wall at s 601 and the Sidewinder's berm at 4495 are among them.
- The whole test suite was run as a probe with every board's `pace` at 1.25 on the final code (the tests themselves
  ride at pace 1; `clock` 1, which is how a friend's board is set): 16 of 859 differ. Besides those above (steep
  drop, berm crest, flow wall, Sidewinder berm) and tests that count sim seconds or compare `fvy` and hashes: a board
  0.4 m beside a split's short beam at 27 mph comes down on it for 23% of its length; a friend on a mountain was
  1.10 m off its line after a hop (the test allows 1.0); a full-stick twist in a tap hop at 20 mph lands at 16.2
  degrees, just inside the limit it was just outside of (16.7: the finer air step makes the hang 2% shorter).
  No friend fell anywhere it did not, and the tutorial's beats all passed.
- A step between the two landing spots (the side of a skinny, a deck's edge) is left alone (`AIR_LOOK_STEP`): the probe
  caught the look ahead lifting a board over a skinny's side before that.
- A hop off a lip adds its pop after the look ahead has run, and is not looked ahead again: measured on the berm jumps
  with a held preload (9 of 27 fall against 8) and hopped steep drops (12 of 14 either way), it makes no difference.

**The stick: tried on the wall clock, put back.** The lean and steer filters (`thr`, `steer`), the pushback's nose
lift and the attitude damps were run on wall time for a while (63% of a full steer after 0.167 s again instead of
0.133). The probe showed what that costs: the same stick develops 1.25 times as many metres down the trail, so a rider
holding a line drifts further (the brush run's 0.7 m line no longer clear, 8.8 m out of a leaned berm), and the
nosedive margin riding switch up a descent changed. That is the trail asking more at the same shown speed, which the
speed scale's rule forbids, so on the ground the board is the world's, step for step
(`tests/speedscale.test.mjs` pins it with `deepEqual`). In the hands the stick is therefore 25% quicker than at
scale 1; if the owner calls the steering twitchy, the stick's sensitivity (`STEER_EXPO`, the steer gain another
helper is tuning) is the knob, not this filter.

**Left on the world's pace, on purpose**: acceleration, braking, the quick stop, grip, the yaw a stick gives, drag,
the slope's pull, pumping, the tail drag, ruts, battery per metre. These are what the trail was laid out against in
metres: a sign's warning distance, the brake before a bend, the speed carried up a climb or gained down a steep, a
pump track's gain per roller, the friends' and the autopilot's planners (`trailSpeed`, `bendLimit`). Put on the wall
clock, braking distances would be 1.25 times as long at every shown speed and every bend would be harder than its
sign says. So the readout still climbs 1.25 times as quickly (0 to 22 mph in 3.1 s against 3.8) and a stop still
comes 1.25 times sooner. If the owner finds the board too eager or the brakes too strong, the honest fix is a
`?accel=` trial of its own (one line: `v += ax * dt / k`), with the planners re-measured, not a silent change here.

**A fall** (`rider.js`): the ragdoll steps with the frame's `dt` again (`fallClock` is gone). The tumble, its gravity
and how long the body takes to lie still are the ones the falls were tuned at; before, a fall played 1.25 times fast
(on the ground in 0.31 s instead of 0.39). The body is launched at the board's own speed, so for the first moment it
is 20% slower over the ground than the trees were going by; the riderless board (still the world's pace, slowing at
2.2 to 7 a second) is slower than the body within a tenth of a second, as it always was. The other reading (launch
at `v * SCALE`, real gravity) was measured and not taken: it slides 1.35 to 1.6 times as far (32 m from a 30 mph
nosedive), takes a third longer to lie still, and one case stretched a bone 19% (the limit the tests hold is 5%).

**The friends** fly as the player does (`pace`), tumble on the wall clock, and otherwise ride as they did (`clock`
1). The sweep of `friends.md` "Keeping up with a fast player" again at
1.25 (16 starts from z 300 to 30300, 60 wall seconds each, two friends, the autopilot player holding the speed where
the trail lets it; gap in metres of trail at the end, - is behind):

| player aims at | friendly: median gap, worst | race: median gap, worst | friends' falls |
| --- | --- | --- | --- |
| 15 mph | 45 m ahead, -10 (before: 45, -10) | 204 ahead, 0 (204, 0) | 0 (0) |
| 20 mph | 4, -18 (4, -18) | 83, 0 (83, 0) | 0 (0) |
| 25 mph | -1, -15 (-1, -15) | 5, -9 (5, -9) | 0 (0) |
| 28 mph | -1, -19 (-1, -21) | -4, -12 (-5, -13) | 0 (0) |

Nobody over 20 m behind at the end in any of the 256 friend-rides (one before).

**Not verifiable here**: whether the hop now reads as "right" at the higher ground speed, the fall's look at the moment of separation, sound, rumble, frame rate on a phone.


### The amendment: the air trim (2026-12-05)

The owner, after playing the feel pass: "I am getting way to much air from bonks now." Measured: a bonk's height was the
same on every build (0.93 m a tap, 1.2 m preloaded, off the first big rock), but its hang went from 0.70 s of wall clock
(0.87 world s) before the feel pass to 0.88 s after it, and it carried 1.25 times as far. So the feel pass's air stretch
is now a knob, `AIR_STRETCH` (`physics.js`), **0 by default**: a board in the air flies on `airPace(scale)` = 1 + (scale -
1) x `AIR_STRETCH`, which at 0 is exactly 1, the world's clock, as before the feel pass (the look ahead, `_takeoff`, does
nothing at 1). `main.js` sets the player's AND the friends' `pace` from it; `?airstretch=<0..1>` tries another (1: the
feel pass as it was; the build line shows it when it is not 0). Heights, the ground and the falls (still the wall clock,
`rider.js`) are untouched. Tests: `tests/speedscale.test.mjs` "the air trim" pins the bonk (the three "feel pass at
AIR_STRETCH 1" tests keep the mechanism working at 1).

Why not the other two ways: carry is speed x 1.25 x wall hang, so a carry no longer than before forces the hang back to
0.8 of the stretched one. Keeping the height, that IS pace 1. Stronger gravity alone (1.25 G) gives the same hang but
peaks 20% lower (0.93 to about 0.74 m), and capping the bonk's launch needs 0.8 of the launch speed, 0.64 of the height:
both take clearance away for nothing.

Measured headless at scale 1.25 (hang in wall seconds; carry along the ground; `airprobe` in the helper's scratch):

| | AIR_STRETCH 0 (now) | 1 (the feel pass) |
| --- | --- | --- |
| Level hop at 15 mph, a tap: hang, height, carry | 0.33 s, 0.22 m, 2.5 m | 0.41 s, 0.22 m, 3.2 m |
| ... a full preload (`?preloadhop=1` since the stand-up, below in controls.md) | 0.37 s, 0.27 m, 2.9 m | 0.47 s, 0.28 m, 3.6 m |
| Bonk off the first big rock, on time, a tap, at 11 / 16 / 22 mph | 0.69 / 0.71 / 0.71 s, 0.93 m, 4.1 / 5.7 / 7.0 m | 0.87 / 0.89 / 0.89 s, 0.93 m, 5.1 / 7.2 / 9.0 m |
| ... a full preload | 0.79 / 0.81 / 0.79 s, 1.14 to 1.21 m, 4.6 / 6.5 / 7.7 m | 0.99 / 1.01 / 1.01 s, 1.18 to 1.20 m, 5.7 / 8.1 / 10.2 m |
| Bonk at a shown 5 / 7 / 10 mph (timing quality 0.10 / 0.43 / 0.94: slow is a small bonk), a tap | 0.37 / 0.49 / 0.66 s, 0.28 / 0.46 / 0.83 m | 0.47 / 0.61 / 0.83 s, the same heights |
| A root at 16 mph, a tap | 0.44 s, 0.38 m, 3.6 m | 0.55 s, 0.36 m, 4.4 m |
| Berm jump, hands off, 18 mph (mean of all 27 to z 31200) | 0.50 s, 4.5 m (longest 4.9), none fall | 0.63 s, 5.5 m (6.1), none |
| ... 27 mph | 0.59 s, 7.5 m (8.5), none fall | 0.69 s, 8.7 m (10.4), none |
| Steep drop ridden straight off at 22 / 26 / 29 mph (14 of them): lands past the lip, falls | 4.9 / 5.8 / 6.2 m, 0 / 0 / 3 | 6.1 / 7.2 / 7.7 m, 2 / 5 / 3 |

So the steep drops are as they were before the feel pass again (the "HARDER" row above is gone at the default). The
stretch-1 column was measured on this build and differs a little from the feel pass's own table (26 mph: 5 falls here
against 3 there; berm 27 mph 0.69 s, 8.7 m against 0.77 s, 9.6 m: other probe riders, a different jump list end). In
between the knob is not monotone: at 0.5 the 26 mph drop threw 5 of 14. Friends share `BoardSim` and its `pace`: at 0
they fly as every friend test rides (pace 1), so the "16 of 859 differ" probe above no longer applies to the game.

Also shortened, though the owner only spoke of bonks: every hop (a tap on level ground 0.41 to 0.33 s of wall clock).
For the owner to feel: whether bonks now feel right, and whether plain hops feel too short (`?airstretch=1` brings the
stretch back for all of them, `?airstretch=0.5` half of it).
