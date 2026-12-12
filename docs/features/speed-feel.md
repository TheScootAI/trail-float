# Does the speed feel right? (a review, 2026-11-30)

**Later (2026-12-04): the speed scale.** The owner still found it slow ("lets try adjusting the speed.  it still feels a slow.") and asked for a shown 20 mph to feel like 30 did: the world now plays 1.5 times faster than the wall clock (1.25 since the owner's "that is too fast.  I think you did 1.5x from what we had?  try 1.25") (`SPEED_SCALE`, `docs/features/speed.md` "Speed scale"). The measurements below were taken at scale 1 (`?speedscale=1`). Then the feel pass ("And then the physics for everything should feel right."): a jump's hang time, a fall, the animals and the people on foot and on bikes went back to the wall clock (`speed.md` "Feel pass").

The owner asked "Is the speed accurate?" and, told the HUD number is physically right, replied:
"20mph is scary on a trail to me, so it feels a little slow. But i also don't worry about falling so i
don't know. Do a review and see". This is that review. The review changed nothing by default; its
trial (`?speedfx=1`, below) is now the default, and item 7 of its list was built: see "What came of it". Everything was measured in the cloud container (software GL, no phone,
no sound): what 20 mph feels like in the hand could not be checked here.

**Short answer.** The number is right and the world is to scale (with two exceptions: the tread is
two to four times as wide as singletrack, and the big trees are very big). It feels slow for four
reasons, in this order: (1) very little passes close: nothing at all stands within 1.1 m of the
centre line and a trunk within 2 m goes by once every 5.6 s in forest; (2) the tread is 1.6 m wide
with a bare shoulder, so there is nothing to thread; (3) nothing on the tread can make you fall: a
rider who stays on it never falls at any speed; (4) the chase camera, 2.1 m up and 4 m back, shows
0.74 of the ground flow of a rider's own eyes (20 mph looks like about 15; 17 riding solo), and only
a third of it at the rider's feet. The camera already does most of what a camera can (it widens 9.4
degrees by 20 mph); more of that buys about 10%.

## 1. World scale (measured in the running game, High preset)

| Thing | Ours | Real | Verdict |
| --- | --- | --- | --- |
| Tyre | 0.292 m (`WHEEL_R` 0.146) | GT-S 11.5 in = 0.292 m | exact |
| Board | 0.80 long, 0.25 wide, 0.31 high (mesh box) | GT-S about 0.74 x 0.24 x 0.29 | 8% long, fine |
| Rider | head top 1.74 m above the ground, riding (knees bent, on 0.2 m pads) | 1.7 to 1.8 m standing on a board | fine |
| Tread | 1.6 m (`TRAIL_HALF_WIDTH` 0.8), plus a bare shoulder to about 1.25 m each side | singletrack 0.4 to 1 m | **2 to 4 times too wide** |
| Bridge deck | 2.5 m (`BRIDGE_HALF_WIDTH` 1.25) | 0.6 to 1.5 m | wide |
| Trunks (diameter x the 0.78 to 1.28 size spread) | pines 0.53 to 1.38 m, ash to 1.8 m, oaks 0.5 to 1.4 m, aspens 0.11 to 0.53 m | trailside forest mostly 0.2 to 0.6 m | **big: old growth** |
| Tree heights | 14 to 31 m x 0.78 to 1.28 (to 40 m) | 15 to 35 m | fine, tall end |
| Trunk spacing in forest | 13.6 trunks with their bark within 5 m of the centre line per 100 m of trail: about one per 75 m2, 8.6 m apart | 3 to 6 m apart | **sparse near the trail** |
| Nearest trunk | never under 1.4 m from the centre line (bark; `forest.js` `clear`) | 0.3 to 1 m from the rider | far |
| Rocks on the tread | 9 to 18 cm tall, 0.44 to 0.67 m long | the same | right |
| Root mats | 6 to 10 cm, right across | the same | right |
| Drops | 0.5 to 0.8 m | 0.3 to 1 m is "a drop" on a onewheel | right, even big |
| Trail signs | 1.0 x 1.4 m panel, top at 2.7 m | 0.3 x 0.45 m | 3 times too big, on purpose (readable at 30 m on a phone) |
| Ground texture | tread 2.3 m per repeat, needles 2.4, leaves 1.9, grass 2.8 (`GROUND_LAYERS`) | pebbles and litter at true size | fine (3.9 repeats a second at 20 mph) |

Census of what stands near the trail, per 100 m of trail, z 100 to 3100 (script in the review's
scratch files; `t.forest.cells`, `t.cover.cells`):

| | forest (12 stretches) | open (16 stretches) |
| --- | --- | --- |
| trunks, bark within 2 m of the centre line | 2.0 | 0.3 |
| ... within 3 m | 6.0 | 1.3 |
| ... within 5 m | 13.6 | 4.1 |
| bushes within 3 m | 1.3 | 0.8 |
| ferns, grass, flowers within 1.5 m | 39 | 134 |
| ... within 3 m | 271 | 859 |
| rocks, logs, stumps, branches within 3 m | 7.0 | 4.3 |
| the nearest plant to the centre line | 1.1 to 1.3 m | 1.1 m |

At 20 mph in forest a trunk within 2 m passes every 5.6 s and one within 3 m every 1.9 s; in the
open, every 37 s and 8.6 s. On a real forest singletrack several things pass inside arm's reach every
second. The big trunks make it worse: a 1.2 m trunk 4 m away fills the same angle as a 0.3 m
trunk 1 m away but moves a quarter as fast across the eye.

## 2. Optical flow (844 x 390, the camera as measured, level ground)

The chase camera at 20 mph, measured: 2.09 m above its ground with two friends along (the default:
`FRIENDS_LIFT` 0.45), 1.64 m solo; 4.13 m behind the rider; looking down 12 degrees (7.5 solo);
field of view 67.4 degrees high, 111 across. The rider is 115 px tall (of 390) and stands still in
the middle of the picture. The nearest ground in the picture is 2.0 m ahead of the camera.
References, shown on the same screen: an action camera at chest height (1.2 m, 10 degrees down, 118
degrees across: what a GoPro clip of a ride looks like), and the same camera at the rider's eyes
(1.6 m: what the owner's memory of 20 mph is). Flow in px/s (and degrees per second at the camera):

| at 20 mph | chase, friends | chase, solo | first person 1.2 m |
| --- | --- | --- | --- |
| mean over all the ground in the picture | 533 | 603 | 957 |
| tread edge level with the rider | 292 (52) | 257 (46) | 689 (122) |
| the tread 3 m ahead of the rider | 100 (19) | 81 (16) | 273 (59) |
| a plant 1.5 m off the line, level with the rider | 334 (56) | 312 (52) | 914 (128) |
| a trunk 3 m off, 1 m up, level with the rider | 451 (60) | 457 (59) | 1679 (118) |
| a 1 m tall plant 1.5 m off as it leaves the picture | 2923 | 3834 | 4024 |
| a trunk 3 m off as it leaves the picture | 1818 | 1806 | 2045 |

Mean ground flow, and the first-person speed that looks the same:

| HUD | friends, vs eyes 1.6 m | solo, vs eyes 1.6 m | friends, vs chest cam 1.2 m | solo, vs chest cam |
| --- | --- | --- | --- | --- |
| 10 mph | 7.2 mph | 8.0 | 5.4 | 6.0 |
| 15 mph | 10.9 | 12.5 | 8.2 | 9.4 |
| 20 mph | 14.9 | 16.9 | 11.2 | 12.6 |
| 25 mph | 18.2 | 20.7 | 13.7 | 15.5 |

So the picture as a whole carries 0.74 (friends) to 0.84 (solo) of the motion the rider's own eyes
would see, and 0.56 to 0.63 of a chest-camera clip. (This mean depends on the lens: against a
narrow 90 degree eye-level view it is 1.0. It is a fair comparison between cameras, not an absolute.)
Around the rider it is much worse: the tread edge beside the board moves at 292 px/s against 804
from the rider's eyes looking 2 m ahead (0.36), because the camera is 4 m behind and 2 m up, so that
ground is 4.6 m from the lens. Only at the very edge of the picture, as something close slides out,
does the chase view match first person (0.7 to 0.95), and that is where our world is empty: nothing
within 1.1 m. The near field is where the speed is missing, more than the camera's height.

Not fixable in the game: a phone at 35 cm shows that 111 degree view inside about 23 degrees of the
eye, so every angular speed is a fifth of the rendered one. Every phone game has that; compare with
a GoPro clip watched on the same phone, not with memory of riding.

What each camera lever would buy at 20 mph with friends (mean ground flow; 533 now):

| change | px/s | of first person | cost |
| --- | --- | --- | --- |
| now | 533 | 0.56 | |
| field of view 5 degrees wider | 555 | 0.58 | rider 114 -> 104 px, edges stretch |
| 8 degrees wider | 593 | 0.62 | rider 99 px, 119 degrees across: fisheye |
| camera 0.3 m lower | 555 | 0.58 | less trail seen past the rider and the friends |
| no friends lift (0.45 m lower) | 603 | 0.63 | friends hidden behind the rider (a decision already made) |
| 0.3 m lower and 5 degrees wider | 611 | 0.64 | both of the above |
| arm kept at 3.7 m instead of 4.13 | 533 | 0.56 | none on the mean; the tread edge beside the board 292 -> 356 px/s (+22%), rider 114 -> 126 px |

("of first person" here is against the chest camera; against the rider's eyes multiply by 1.33.)

**The camera is nearly spent.** It already widens with speed (below), and every further step costs
something the owner asked for (seeing the trail past the rider, seeing the friends) for about 10%.

## 3. What speed already does to the picture and the sound

| Cue | Where | 10 / 15 / 20 / 25 mph | Verdict |
| --- | --- | --- | --- |
| Field of view | `camera.js` `baseFov + min(11, speed * 1.1)` | 62.9 / 65.1 / 67.4 / 69.0 (58 at rest); flat from 22.4 mph | exists, well used |
| Arm lengthens | `wantDist = distBase + speed * 0.05` | 3.92 / 4.02 / 4.13 / 4.22 m | works *against* speed: the rider shrinks 133 -> 115 px and the ground beside it moves away |
| Look-ahead | `lead = min(2.2, speed * 0.22)` | 0.98 / 1.47 / 1.97 / 2.2 m | fine |
| Speed shake | `max(0, speed - 6) * 0.0012` m | 0 / 0.8 / 3.5 / 6.2 mm | too small to see; not while crashed (owner's rule kept) |
| Roll into a carve | `sim.lean * 0.12` | by steering, not speed | fine |
| Wind | `audio.js` gain `speed^2 / 110 * 0.11`, lowpass `300 + 85 * speed` Hz | 0.020 / 0.045 / 0.080 / 0.11; full from 23.5 mph | exists; level against the grit (0.12) cannot be judged here |
| Tyre grit | rate `0.82 + 0.035 * speed` (to 1.25), crunch gain full at 15.7 mph | 0.98 / 1.05 / 1.13 / 1.21 | hardly changes above 15 mph (tuned by the owner's ear: leave) |
| Motor | `55 + 34 * speed` Hz | 207 / 283 / 359 / 435 Hz | exists, quiet |
| Dust | `dust.js`: by effort (accelerating, carving, landing, duff) | none when cruising | no speed cue |
| Foliage gives way | `PUSH_GLSL`, within 1.5 m of the board | nothing stands within 1.1 m | almost never seen from the tread |

Missing: anything passing close (see 1), speed particles (dust or leaves off the tyre when cruising
fast, motes or leaves drifting past the lens), edge blur or streaks, a wind sound that keeps growing
past 23 mph, any camera response above 22 mph (the field of view is flat exactly where pushback starts).

## 4. The other half: "i also don't worry about falling"

The owner is right, and it is measurable. A rider holding a Redwood speed over the real trail (z 0 to
6000, 7.9 km), never jumping, with the game's real colliders (trees, boulders, logs, signs); 25 mph
is Skyline held at 25 (pushback and climbs bring the mean to 21.6). "Casual" steers 0.15 s late with
15% stick noise; "sloppy" 0.25 s late with 30%.

| rider | speed | falls | per km | per minute | time off the tread | what they hit |
| --- | --- | --- | --- | --- | --- | --- |
| clean | 10 | 0 | 0 | 0 | 0% | |
| clean | 15 | 0 | 0 | 0 | 0% | |
| clean | 20 | 2 | 0.25 | 0.13 | 1.3% | a tree and a boulder or log (cause `rock`: whatever `groundcover.js` holds solid), both 4 to 6 m off the line out of a mountain hairpin |
| clean | 25 | 6 | 0.76 | 0.44 | 9.7% | 4 boulders, 2 trees |
| casual | 10 | 0 | 0 | 0 | 0.1% | |
| casual | 15 | 0 | 0 | 0 | 1.4% | |
| casual | 20 | 1 | 0.13 | 0.06 | 8% | a boulder 7.7 m off the line |
| casual | 25 | 13 | 1.66 | 0.96 | 14.8% | 6 trees, 6 boulders, 1 landing |
| sloppy | 10 | 4 | 0.49 | 0.13 | 16% | 2 trees, a sign, a boulder |
| sloppy | 15 | 9 | 1.13 | 0.42 | 31% | 5 trees, 3 boulders, 1 landing |
| sloppy | 20 | 19 | 2.43 | 1.15 | 41% | 9 trees, 8 boulders, 2 signs |
| sloppy | 25 | 25 | 3.2 | 1.66 | 45% | 13 trees, 9 boulders, 1 sign, 2 landings |

Without the trees (plain Node, 15.8 km): nobody who stays near the trail falls at all at any speed; the
sloppy rider falls 1 to 3 times in 16 km (water, a landing). ("Boulders" in the table are the cover's solids: boulders, logs and stumps.)

What that says:

- **The speed is accurate.** The clean rider at Redwood 20 covered 15.8 km of path in 31.0 minutes
  (19.0 mph) and the mean of the HUD's own number over the same ride was 19.0 mph (it holds a little
  under the pick on climbs). Metres are metres: see the scale table.
- **Nothing on the tread can make you fall.** A rock ridden into unprepared takes `SCRUB` 0.7 per
  metre of its height off the speed (an 18 cm rock: 13%) and jolts the rider. The clean rider met about 85
  rocks and roots per 8 km at 20 mph and fell on none. In life an 18 cm rock at 20 mph on an
  11.5 inch tyre is a nosedive unless you lift over it.
- **The drops do not hurt.** The biggest (0.8 m) at 20 mph: 0.88 m of air, 0.48 s, landing at 4.2 m/s
  against `CRASH_IMPACT` 6.2. At 25 mph 5.6 at worst. No drop on the trail can throw a rider who rolls it straight.
  The same clean ride at 20 went unbraked over the four steep drops (s 353, 1345, 2447, 3253), where
  the friends stop to think it over, and down the long steep at 2702, and through every berm, pump
  track and skills feature on the centre line in 6 km (seesaw 452, skinny 2521, drop 2877, wave 5394,
  log 5943) without a fall: worst landing of the whole ride 4.3 m/s. Air heights and impacts on the
  skills features alone were not separated out.
- **Falls come only from leaving the tread by metres**, mostly out of a mountain's hairpins at 20+.
  A casual rider at Redwood 20 falls once in 16 minutes; at 10 and 15 never.
- **The margin is wide.** Trunks start 1.4 m from the centre line and the tread is 1.6 m wide: at
  20 mph the casual rider is off the tread 8% of the time and it costs nothing but rolling drag.
- **No near misses.** Nothing passes within reach, nothing wobbles, no "that was close" (the camera
  shake at 20 mph is 3.5 mm, the board never speed-wobbles, friends and traffic are never solid or in the way).
- **A fall costs nothing**: a ragdoll, a comment from a friend, back on the board. That is right for
  this game ("friends, not a race"), but it is why 20 mph is not scary.
- Redwood tops out at 20, under pushback (22): the beep, the buzz and the nosedive, which are the
  board's own way of being scary, almost never happen in the mode the owner plays (a long climb's duty pushback can still beep).

## 5. Recommendations, ranked (speed numbers untouched: they are the owner's)

1. **More passing close to the tread** (biggest effect per cost). Move part of the ferns and grass
   into the band right beside the tread: tried behind `?speedfx=1` (below), no extra instances. Then
   thin things that stand up: saplings and small aspens (trunk radius 0.07 to 0.1 m) allowed from
   1.1 m instead of 1.4 m, and a sapling / stake / fern row in forests. Expected: plants within 1.5 m
   double (measured), the edge-of-picture flow (the 2900 px/s row) gets something to show. Where:
   `groundcover.js` `spot()`, `forest.js` `clear`. Could break: "the trail has to read at a glance"
   (keep each kind's own clear margin: the trial does), the wildlife's `blocked()`, the four-place phone screenshot.
2. **Wind that keeps rising, by ear.** Level `0.11` and the 23.5 mph ceiling in `audio.js`: try
   `speed^2 / 160` with a ceiling of 0.16 so 20 mph is where it starts to roar and 25 is louder still.
   Could break: the grit the owner tuned ("VERY ASMR") must stay on top at 10 to 15 mph; cannot be
   heard here; the owner tunes it.
3. **Stop the arm growing with speed** (`speed * 0.05` -> 0): at 20 mph the rider is 126 px instead
   of 114 and the tread edge beside the board moves 22% faster (292 -> 356 px/s); the mean over the
   picture does not change. Free, and it stops working against the field of view. Could break: the friends shot (they lead
   ahead: check `docs/features/friends.md`'s four-place screenshot).
4. **A cue above 22 mph.** The field of view is flat from 22.4 mph, exactly where the board starts
   warning. Not more field of view (112 degrees across at 25 is already near fisheye: section 2): let
   the existing speed shake start at pushback (it is 3.5 mm at 20: make it 1 to 1.5 cm at 25+, zero
   while crashed as now) and let the wind and a little dust carry the rest (2, 5). Skyline only in practice. Could break: the calm-camera rule (keep
   `sim.crashed ? 0`), motion sickness: small steps.
5. **Speed dust / leaves** when cruising over about 15 mph: `dust.js` already has the pool (90
   sprites); add emission by speed on the tread, and a few leaves lifting behind the board. Cost: no
   new draw call. Could break: the picture's calm; overdraw is tiny.
6. **A narrower-looking tread without narrowing the ride**: let the pale ribbon be 1.1 to 1.2 m and
   the darker shoulder take the rest (`terrain.js` only; physics keeps 0.8 m). The owner once could
   not see the trail, so this needs their eye on the four-place screenshot first. Not low risk; ask.
7. **Consequence (ask the owner first: it changes difficulty).** Options, mildest first: a visible
   wobble and a bigger jolt for an unprepared rock above 15 mph (no fall); a near-miss whoosh and a
   friend's comment when a trunk passes within 0.6 m; rocks over 14 cm throw an unprepared rider
   above 18 mph (Skyline only, Redwood stays safe); a 25 mph pick in Redwood so pushback can be met there.
8. Leave alone: the speed numbers, the camera's height with friends, a first-person view (decided), the sticks.

## What came of it (2026-11-30)

The owner tried the trial artifact (plants in the band beside the tread) and said: **"That is better and
i think 7 is worth a shot"** (7 is "Consequence" in the list above). Then, of the strongest option:
**"Hitting a rock on the side after 22mph would send you wobbling and if you don't release or slow the
throttle you just go down hard."** Built (the spec is "Consequence" in the header of `src/rider/physics.js`;
pinned by `tests/jump.test.mjs`; `?consequence=0` turns all of it off, for comparing):

- **The plant band is the default** (`quality.vergeBias` 0.45 in `main.js`; `?speedfx=0` turns it off,
  and so does a page global `__TF_SPEEDFX = 0`). Its draws now come from a random stream of their own
  (`vrng` in `groundcover.js`), so no boulder, log, stump or other spot moves: the solids, and so every
  fall figure below, are the same with the band on or off. Measured: see "Pop-in with the band" below.
- **Harder knocks** (tier 1). An unprepared rock or root above 15 mph (`V_KNOCK`) takes `KNOCK_FAST`
  0.36 more of the speed per metre of height per m/s over 15 mph, on top of the old `SCRUB` (capped at 45%).
  At or below 15 mph nothing changed (tested to the bit). A glancing hit (below) pays only the old scrub.

  | speed lost by a knock | 10 cm | 14 cm | 18 cm (glancing: the old figure at every speed) |
  | --- | --- | --- | --- |
  | 15 mph | 7% | 10% | 13% |
  | 18 mph | 12% | 17% | 21% |
  | 20 mph | 15% | 21% | 27% |
  | 22 mph | 18% | 26% | 33% |
  | 25 mph | 23% | 32% | 42% |

  (Before: 7%, 10% and 13% at every speed. Roots are 6 to 10 cm, rocks 9 to 18.)
- **The wobble** (tier 1): above 15 mph a knock also rocks the board and the rider (`wobbleRoll`, 2.6 Hz,
  0.16 rad at an 18 cm rock at 20 mph, gone in half a second) and kicks the heading 2 degrees off the line
  (3 on a glancing hit; more the faster and the taller), away from the side the rock was on. The pose
  (`rider.js`, `board.js`) reads `wobbleRoll`; the camera does not (it rolls with `sim.lean` only), and the
  wobble's own yaw is kept out of `latAccel`. It never throws a rider by itself.
- **The speed wobble** (the owner's "on the side after 22mph"): an unprepared hit above 22 mph
  (`V_PUSHBACK`, along the way of travel, so riding switch the same) where the wheel meets the obstacle
  more than a third of its half-extent across the way of travel from its centre (a root mat, which spans the
  tread, only on its outer third) starts a growing oscillation, 5 Hz, from 0.07 to 0.13 rad (more for a taller rock
  and a faster rider: `SW_A0_RANGE`). It grows while the rider keeps the lean on (more than `SW_EASE` 0.3 of full toward the
  way of travel) and the board stays over 18 mph; at 0.6 rad the rider goes down hard: cause `wobble`, the
  full-body ragdoll thrown sideways, the camera calm as in any fall. Held on, a glancing rock throws the
  rider after 1.6 to 2.3 s (10 cm at 22.5 mph 2.3 s; 18 cm at 24 mph 1.7 s; 18 cm at 26 or 29 mph 1.6 s,
  pinned at 1.55 s at the least). Easing off (or slowing under 18 mph) at any moment before that saves it: it dies
  away in half a second ("Wobble!", then "Saved it"). While it is live the HUD says "Wobble: ease off!" and
  the haptic buzz runs at its level (`sim.speedWobble`; `Sound._warn`, the rumble's `wobble` channel in `rumble.js`). A dead-centre hit
  above 22 is only the harder knock; a timed bonk avoids all of it.
  Why 18 and not 22 for "slow": the knock itself takes a glancing hit at 22.5 mph down to about 20 (the old
  scrub), so "under 22" would have saved every speed wobble before it began. The throttle is the save.
- **Near misses** (tier 2): a solid (any collider: trunk, boulder, log, stump, sign post, landmark, cabin
  wall) whose surface passes within 0.9 m of the board's centre above 12 mph fires `sim.onNearMiss` as it
  comes abeam, at most once in 6 s. `main.js` plays `Sound.whoosh` (band-passed noise swept down,
  panned to the side of the solid, louder and quicker the faster) and tells `chatter.js` (`nearMiss`): a
  friend in earshot whoops (their recorded `whoo`; nothing new recorded) 40% of the time, no more than once
  in 40 s, and only in a quiet moment.
- **Friends** ride with `obstacles` off (they always did), so none of this touches them; `buddy.js` also sets
  `wobbleFalls` false. Tests that ride a scripted player flat out past rocks for some other feature (skills
  features, bridges, the friends' group) set `wobbleFalls` false, `obstacles` false or `consequence` false.

### The numbers

Riders as in section 4, but the review's script is not in the repository, so these are new models,
matched to the review's time off the tread at Redwood 20 with consequence off: "clean" is the autopilot;
"casual" steers 0.15 s late with 28% stick noise (held a second at a time; off the tread 9.8%, the review
8%); "sloppy" 0.25 s late with 40% (37%, the review 41%). No jumps, every rock and root ridden into. The
same seeds before and after, but a rider's line diverges at the first knock, so single falls move about.

With the game's colliders (trees and all, Low, in the browser), z 0 to 6000 (8 km), Redwood 20:

| rider | falls before | falls after | near misses after |
| --- | --- | --- | --- |
| clean | 2 (a tree at z 888, a boulder at 1225, both out of a mountain hairpin) | 1 (the same tree), and stuck once against the boulder at 1225, arriving slower (the autopilot cannot back out; a player can) | 2 |
| casual | 1 (a boulder) | 2 (a tree, a boulder) | 8 |
| sloppy | 14 (7 boulders, 5 trees, a sign, a landing) | 10 (7 boulders, 3 trees) | 36 |

So the harder knocks and the wobble do not change how often a rider at Redwood 20 falls: what throws them is
still leaving the tread. Skyline held at 24 mph (the clean rider, the same 8 km): before 0 falls; after, 19
speed wobbles from 26 glancing hits: holding the lean on through them 17 falls (2 saved by the speed falling
under 18 mph), easing off every time 0 falls. (Measured with `SW_A0` growing with speed, before the
`SW_A0_RANGE` cap; the cap only makes the fast ones slower to throw.) Plain Node over the whole trail (z 0 to 31200, 41 km, no trees):

| ride | knocks | glancing | speed wobbles | falls before | falls after | furthest off the line within 2 s of a knock, before / after |
| --- | --- | --- | --- | --- | --- | --- |
| Redwood 20 | 474 | 162 | 0 | 0 | 0 | 0.45 / 0.45 m |
| Skyline 22 | 460 | 158 | 0 | 0 | 0 | 0.56 / 0.64 m |
| Skyline 24, held | 440 | 144 | 83 | 0 | 75 (8 saved by slowing; about 1.8 a km) | 0.83 / 0.95 m |
| Skyline 24, eased | 443 | 147 | 85 | 0 | 0 | 0.83 / 0.89 m |
| Redwood 10, 15 (8 km) | 92, 93 | | 0 | 0 | 0 | |

`tests/jump.test.mjs` rides the 41 km at Redwood 20 and Skyline 22 (about 50 s of the suite) and holds:
no more than one fall, nobody further than 0.8 m off the line after a knock, no speed wobble in Redwood.

Camera (Low, z 2610, the second difference of its position frame to frame at 60 fps, and the largest
change of its aim in one frame):

| | first 3 frames: mean / worst | after: mean / worst, aim step | the fall's first 4 frames, worst |
| --- | --- | --- | --- |
| riding at 24 mph | 6.5 / 10 mm | 6.7 / 14 mm, 0.27 deg | |
| a knock at 20 mph, consequence off | 53 / 78 mm | 7.6 / 57 mm, 0.72 deg | |
| the same knock, on | 54 / 72 mm | 6.6 / 45 mm, 0.6 deg | |
| speed wobble at 24, held | 39 / 61 mm | 10.2 / 47 mm, 0.61 deg | 176 mm |
| speed wobble at 24, eased | 30 / 48 mm | 7.0 / 50 mm, 0.65 deg | |
| a plain crash ('rock') at 24 | | 6.4 / 11 mm, 0.22 deg | 175 mm |

The jolt in the first frames is `main.js`'s own knock shake (`onBonk`, unchanged): it is the same with
consequence off. The wobble adds about 3.5 mm of mean jerk while it lasts (the board's few centimetres of
sideways motion); its yaw (`SW_YAW`) was cut from 4 to 1.5 rad/s per rad, which took the aim's worst step
through a held wobble from 0.86 to 0.61 degrees (the rest is the knock shake). The fall itself is exactly a
plain crash's: 176 against 175 mm in its first frames, then under 2 mm.

The whoosh (`tools/soundlevel.cjs`, `whoosh`): at 12, 18 and 25 mph over the 7 m/s mix (-17.8 dBFS,
over 2 kHz -31.1) the loudest moment is -17.1 to -17.4 dBFS, over 2 kHz -29.6 to -30.4, peak 0.43 to 0.52.
That is the level of the passers-by's cues (a whoop -17.1 / -31.4, a bell -17.3 / -27.3): the output's
compressor (`Sound.out`, threshold -24 dB) holds every cue to within a dB of the mix, so those numbers say
"audible, no clip", not how loud. Before the compressor (on `Sound.master`, loudest 43 ms window): the whoosh
alone -23.7 dBFS at 12 mph, -21.7 at 18, -21.0 at 25; the riding bed at 7 m/s -19.7 (mostly below 2 kHz,
where the whoosh is not); a voice line is normalised to -11.6 RMS (`VOICE_RMS` x `LEVEL`). So it sits about
10 to 12 dB under a voice and a little under the bed, in the band above it. Nobody has heard it.

### Not verified

How any of it feels in the hand on a phone (the wobble's size, the speed wobble's 1.6 to 2.3 s, whether
"ease off" is enough warning), the whoosh and the buzz by ear. The near miss's 0.9 m: at Redwood 20 the
clean rider gets 2 in 8 km, the casual 8, the sloppy 36 (trunks start 1.4 m from the centre line, so a rider
who holds the line rarely gets one; 1.1 to 1.2 m would bring more).

## The trial: `?speedfx=1` (the default since 2026-11-30; `?speedfx=0` off)

`quality.vergeBias = 0.45` (`main.js`), read by `groundcover.js` `spot(minTrail, verge)`: 45% of the
spots of grass cards, ferns and grass clumps are moved into a 1.3 m band beside the tread, starting at
each kind's own clear margin (so nothing is nearer the tread than before). No instance is added and no
buffer grows. The band's random draws come from a stream of its own (`vrng`), so with it on or off every
other spot, and every solid (boulders, logs, stumps: the cover's colliders), is where it was; with it off
(`?speedfx=0`) the world is exactly the one before the trial. (While it was a trial its draws came from the
cell's shared `rng`, which moved the solids too: the artifact the owner tried had boulders in other places.)

Measured on the trial: plants within 1.5 m of the centre line per 100 m of trail 39 -> 77 in
forest, 134 -> 225 in the open; within 3 m 271 -> 533 and 859 -> 1477. Frame at z 2617, High: 244 ->
243 draw calls, 2.90M -> 2.79M triangles (forest); meadow 1.655M -> 1.664M. The cost is further out: the
same plants are taken from the rest of the cell, so the far floor is a little barer.

### Pop-in with the band (as the default, 2026-11-30)

`tools/popmeter.cjs` (now with `extra=speedfx=0` to add to the query), 5 s at 7 m/s (about 34 m), the
changed pixels per metre ridden, off -> on. The `cover` stage (grass, ferns, clumps, props) is what the
band moves; it is 0 -> 0 in every run. The rest is the forest's LOD and caster changes, which the band does
not touch: their spread between two runs is the meter's own noise (one big LOD swap more or less).

| run | cover | forest | all | frame (calls, triangles) |
| --- | --- | --- | --- | --- |
| Low, day, forest (z 660) | 0 -> 0 | 377 -> 55 | 380 -> 59 | 188, 1.20M -> 188, 1.19M |
| Low, sunset, forest (z 660) | 0 -> 0 | 42 -> 70 | 46 -> 73 | 188, 1.32M -> 188, 1.31M |
| Low, day, meadow (z 380) | 0 -> 0 | 84 -> 84 | 106 -> 106 | 158, 0.59M -> 158, 0.60M |
| High, day, forest (z 660) | 0 -> 0 | 22 -> 27 | 26 -> 30 | 214, 2.82M -> 214, 2.87M |
| High, sunset, meadow (z 380) | 0 -> 0 | 2 -> 2 | 36 -> 32 | 189, 1.44M -> 189, 1.48M |

Not run (each High run takes 15 to 25 minutes in software GL): Low sunset meadow, High sunset forest, High
day meadow. `tools/cullcheck.cjs` with the band: Low z 660 and High z 2617, nothing on screen missing from
the culled buffers, none full (the ferns' at High 57 to 62%). Low frames with the band (`shotset`, 3 s at
19 mph): z 660 187 calls, 1.17M triangles (off 187, 1.19M); z 420 144 calls, 0.58M (off 143, 0.57M). The
four places on the phone's screen (High, 844 x 390, z 120 forest, 496 meadow, 1040 mountain, 1558 stream,
13 to 16 mph): the pale tread reads at a glance in all four, the band lines both shoulders with ferns or
grass and nothing stands on the tread.

Still not checked: whether it feels faster on the phone.

## The screenshots (844 x 390, High, chase camera at 19 mph on the HUD, two friends ahead)

Taken with `tools/shotset.cjs`; they were looked at, not kept in the repository.

- **Forest, z 2617.** Five trunks in the near field, 0.8 to 1.3 m thick, the nearest two about 2 m
  and 3 m from the centre line (they fill the picture's sides: big and slow, not close and fast).
  The pale tread is 1.6 m wide; beside it a bare grey-green shoulder to about 1.3 m each side, then
  ferns singly, 2 to 4 m apart. The rider is 115 px tall in the middle; friends are 20 px figures 12 m on.
  Solo (no lift) the camera is 0.45 m lower: the tread ahead is half hidden by the rider.
- **Meadow, z 2784.** No trunk within 15 m. Grass clumps and flowers 0.3 to 0.5 m tall from about
  1.2 m off the line, one every metre or so: the best near-ground cue in the game, and the shoulder
  next to the tread is still bare.
- **With `?speedfx=1`.** Forest: ferns line both shoulders from 1.4 m, one every 1 to 2 m, the tread
  reads as before. Meadow: a denser band of grass along both edges, a clump or two leaning to the
  tread's edge at the bottom of the picture, the far meadow a little thinner. Start (z 180): ferns
  along the shoulder under the pines, tread clear.

## What could not be verified

Motion itself (stills only: flow is computed from the measured camera, not watched), frame rate, the
sound (wind, grit), the phone's real viewing angle, touch. The rider models are a guess at a person
(steering lag and noise), not the owner. The flow figures assume level ground and a straight trail.

## Speed edge blur (2026-11-30)

The owner: "Could we add a little blurring at the edges of the screen when going over 20mph and it
increases some the faster we go or is that gpu intensive?" Built, on by default, `?speedblur=0` off,
`?speedblur=2` doubles it. Answer to the second half: it is cheap, but not free on a weak GPU, so it is
the first thing `adapt.js` gives up.

- `src/speedblur.js` (no three.js, `tests/speedblur.test.mjs`): `speedBlurTarget(v)` is 0 up to 16 mph
  (`BLUR_ONSET` 7.2 m/s), 0.25 at 20 mph (Redwood's top: a light touch), 1.0 at 30 mph (`BLUR_FULL` 13.4
  m/s), smoothstep on both legs, |v| so riding switch is the same. `BlurFollower` eases it with a 0.3 s time
  constant. `BLUR_CLEAR` 0.35 and `BLUR_REACH` 0.1 are the shader's numbers.
- `post.js`: inside the existing grade pass (no new pass, the MSAA scene target and its single resolve are
  untouched). `uSpeedBlur` 0 skips everything (one uniform branch). Otherwise a pixel whose radius is under 0.35
  of the half-diagonal (aspect corrected) does nothing; outside it, 6 extra taps along the line to the centre,
  weights 1.0 falling to 0.3, reach `0.1 * strength * mask` of the way to the centre (mask: smoothstep 0.35 to
  1.0), tap offsets jittered per pixel (interleaved gradient noise) so the strongest setting is grain, not
  banding steps. It runs on the linear HDR colour before vignette, grade and tone mapping.
- `main.js` `render()`: target is 0 unless riding and not crashed / in a fall / respawning (so pause, title,
  Workshop and a wipe-out ease to 0). `__tf.blurDbg.force = x` pins the strength for screenshots.
- `adapt.js`: `SHED` is now `['blur', 'rays', 'bloom', 'msaa']` and the blur is the first rung, before any
  resolution is lost (High rungs: shed 0,1,1,1,2,3,4,4,4; Low: 0,1,1,1,1,1). `tests/adapt.test.mjs` was
  changed deliberately for it. Saved rungs from before shift by one rung (harmless).

Cost (software GL, so a proxy only; no GPU here): extra texture taps per pixel 0 inside the clear zone (the
base tap is the old one), 6 outside it; 22 to 25% of the pixels are in the clear zone (844 x 390: 25%,
390 x 664: 22%), so the edge region is 75 to 78% of the picture, but the weight near the boundary is tiny.
Strength 0.25 and 1.0 cost the same (taps do not depend on it). With strength 0 the grade pass output is
byte-identical to the old shader (full-frame readback of both, 0 differing bytes at 844 x 390 and 390 x 664).
Grade pass alone in SwiftShader: about 5 to 6 ms at strength 0 and 9 to 11 ms with the blur, at 844 x 390
and 390 x 664, High and Low alike, so +4 to 5 ms of CPU raster time on 0.33M pixels; the whole frame
there costs seconds. `renderer.info`: draw calls and triangles identical with the blur on and off (High
226 calls at 844 x 390, Low 193). On a phone GPU 6 taps of a half-float texture over three quarters of the
picture is a small fraction of a frame, but memory bandwidth bound mobile GPUs are exactly where it
could matter, hence the first rung.

Not verified: how it feels in motion on a phone (the stills show edge streaks with the centre crisp, no
black corners, no seam; the per-pixel jitter is faint grain in motion), real GPU time, a pixel diff of
blur against no blur (the scene differs frame to frame in this container, so only the grade pass was
compared against itself).

## Wobble turned down (2026-11-30)

The owner, after playing: **"There is WAAAAAAY to much wobble when going fast. I thought it was bugged.
Just a little is needed."** The consequence stays (the knock's cost, the speed wobble you save by easing off
or that throws you if you hold on); only what is SHOWN and how often changed. Measured in `BoardSim` (no
GPU; feel on a phone not checked), peak roll shown on the board and rider, 18 cm rock hit near the centre:

| | before | after |
| --- | --- | --- |
| knock, 18 cm, 15 mph | 0 | 0 |
| knock, 18 cm, 20 mph | 5.5 deg | 2.8 deg |
| knock, 18 cm, 25 mph | 11.1 deg | 5.5 deg |
| knock, 12 cm, 20 / 25 mph | 3.7 / 7.4 deg | 1.9 / 3.7 deg |
| speed wobble shown, start (swA 0.1) | 5.7 deg | 1.1 deg |
| speed wobble shown, peak before the throw (swA 0.6) | 34 deg | 6.9 deg |
| chase camera aim, worst frame (60 fps) | 0.14 deg | 0.09 deg (it was never the camera: `camera.js` filters the heading) |
| speed wobbles over z 0 to 31200, Skyline 24 mph, line held | 60 (1.9 a km) | 13 (0.42 a km) |
| same at 26 mph | 71 (2.3 a km) | 15 (0.48 a km) |

What changed: `WOB_ROLL` 0.16 to 0.08, `WOB_YAW` 0.25 to 0.09, `WOB_KICK` 0.035 to 0.02; `SW_SHOW` 0.2: the
speed wobble's `swA` and `SW_CRASH` (the logic, the 1.6 to 2.3 s timing) are untouched, only the roll and yaw
it adds are scaled by it. A speed wobble now needs a rock of `SW_MIN_H` 0.16 m or taller met more than
`SW_SIDE` 0.55 of its half-extent off centre (it was any glancing hit on any height). The HUD's "Wobble:
ease off!" and the haptics (`speedWobble`) are now the main signal. The idle bob in `idle.js` is not part of it
(hips only, centimetres). Pinned by `tests/jump.test.mjs` ("the wobble is only a little").

2026-11-30, the owner: "I am also not having any issues with hitting rocks or logs when going over 20mph
like we talked about." Measured (autopilot, z 0 to 31200, holding the line, speed wobbles let throw): an
ordinary rider meets 10 to 11 rocks and root mats a km at 20 to 25 mph, every one a knock (more scrub over
15 mph, the small rock of the deck), but a speed wobble needs over 22 mph (the owner's own rule) and a
16 cm rock: 0 at 20 and at 23 (pushback holds that rider near 22), 0.39 a km at 24, 0.32 at 25. `SW_MIN_H`
went to 0.13 m and root mats count too from `SW_MIN_ROOT` 0.08 m (on their tapering outer third): 0.78 a
km at 24, 0.84 at 25 (about one every 1.2 km). The amplitude (`SW_SHOW`, `WOB_ROLL`) is unchanged. Under 22
mph (all of Redwood, whose top pick is 20) there is still never a speed wobble: only the knock. At 20 mph:
0 a km before and after; at 23: 0 before, 0.10 after.

CLAUDE.md's Jumping line before the owner's quote went in (kept verbatim):

to 0.1 s after the wheel meets a rock or root a bonk (held through: a knock, harsher over 15 mph, a speed wobble glancing over 22: "Consequence" in `physics.js`); at a kicker or drop lip it adds the hop, up to 0.12 s late. The stick past

## 2026-12-01: any unprepared hit over 18 mph is a squirrelly wobble

The owner sent a screenshot of the trail with two plain 15 to 25 cm rocks on the tread and said: "Spots like
this over 18mph and not actually bonking these things should cause me to lose control.  Maybe not fall, but
get squirrelly for sure."

What changed (`physics.js` `_meet` / `_wobble`; the ruts part is untouched):
- Gate: `SW_START_V` 18 mph (= `SW_SAVE_V`), on the speed as the wheel met it (before the knock's scrub). `V_PUSHBACK` keeps only the beep.
- Any unprepared hit of a rock of `SW_MIN_H` 0.10 m (0.13 in the code now) or taller (rocks are 9 to 18 cm) or any root mat (`SW_MIN_ROOT` 0.06 m; roots are 6 to 10 cm) starts one; `SW_SIDE` is gone. There are no logs among `trailObstacles`. A dead-centre hit is `SW_CENTRE` 0.7 of the size, the edge 1.2 (by `offFrac`), then the old scaling by height and speed.
- Size: `SW_A0` 0.26 (range 0.17 to 0.34), `SW_SHOW` 0.2 to 0.4: 5 to 8 degrees of roll at the start, about 14 at the throw (`SW_CRASH` 0.6 unchanged).
- Timing: it swings at its starting size for `SW_HOLD` 0.45 s whatever the rider does (the knock's own scrub would otherwise save every centre hit at once: a 20 mph hit loses a quarter of its speed), then `swSaved` is decided: slower than 18 mph (the scrub often does it) or the lean at or under `SW_EASE` saves it and it dies in about 0.5 s (gone in about a second); otherwise it grows (`SW_GROW` 0.95 to 0.7) and throws the rider ('wobble') 1.2 to 2.3 s after the hit.
- `SW_EASE` 0.3 to 0.92: only a rider holding the stick (nearly) full carries on to a fall. The autopilot leans at most 0.85 and Redwood at most 0.9, so neither falls to it; the old 0.3 made a cruising rider whose lean climbs back after the scrub fall about half the time.
- Friends: `wobbleFalls` false, never.

Measured (autopilot holding a speed, z 0 to 31200, `sim.obstacles` on, `/tmp` script on `tests/helpers.mjs`):

| mph | before wobbles / falls a km | after wobbles / falls a km | peak shown roll after |
| --- | --- | --- | --- |
| 17 | 0 / 0 | 0 / 0 | 1.1 deg (the knock) |
| 19 | 0 / 0 | 4.7 / 0 | 6.9 deg |
| 22 | 0 / 0 | 8.3 / 0 | 7.8 deg |
| 25 | 0.83 / 0.77 | 8.0 / 0 | 7.8 deg |
| Redwood 20 | 0 / 0 | 12.9 / 0 | 6.5 deg |

The held-full-stick rider (tests): falls 1.2 to 2.3 s after the hit; shown roll under 15 degrees at the throw.
Pinned by `tests/jump.test.mjs` ("the speed wobble starts over 18 mph", "the wobble is only a little"). Not felt on a phone.


## Calmer wobble (2026-12-01)

The owner: "it is too wobbly just for hitting pushback.  I am on smooth ground.  Should only happen when I am go over rocks, logs, etc.."; then "the wobble is to fast back and forth.  It is like a spaz". Root mats (flat bark, 6 to 10 cm) no longer start a speed wobble (`SW_MIN_ROOT` 0.2) and a rock must be 13 cm (`SW_MIN_H` 0.13, was 10); the wobble swings slowly, `SW_HZ` 2.2 (was 5), with `SW_YAW` 0.66 so the heading swing stays small.

## 2026-12-01: over 20 mph a rock throws you unless you ease off, slow down or hold jump

The owner: "and still, when I am going over 20mph and run over logs and rocks in the trail, I should loose balance and bail if I do not slow down or press jump to lower myself."

What changed (`physics.js`): `SW_START_V` 18 to 20 mph (8.94 m/s; `SW_SAVE_V` stays 18 mph, so slowing under 18 saves it); `SW_EASE` 0.92 to 0.35 (the lean toward the way of travel must really come off: 0.85 and 0.9 now fall); holding jump on the ground (`input.jump && grounded`, the preload crouch lowers the rider) saves it too. Rocks of `SW_MIN_H` 13 cm or taller only; root mats never; there are no logs among `trailObstacles` except a drop lip's. Friends: `wobbleFalls` false.

Measured (autopilot holding a speed over z 0 to 31200, 43.4 km of trail, `sim.obstacles` on; `longRide` in `tests/jump.test.mjs`; the 17 mph ride was stopped by its 6000 s cap before the end):

| ride | knocks | speed wobbles (a km) | falls (a km) | farthest off the line after a knock |
| --- | --- | --- | --- | --- |
| Skyline 17 mph | 310 | 0 | 0 | 0.21 m |
| Redwood 20 | 319 | 0 | 0 | 0.45 m |
| Skyline 21 | 318 | 17 (0.39) | 0 | 0.46 m |
| Skyline 22 | 316 | 51 (1.2) | 19 (0.44) | 0.57 m |
| Skyline 25 | 310 | 50 (1.2) | 33 (0.76) | 0.94 m |

Findings: Redwood 20 holds 20 mph and never goes over it, so it never wobbles (the gate is strict, over 20). The autopilot's lean is a speed-holding lean, small on the flat, so at 21 it saves every wobble by itself; from 22 (the speed pulled up a little by the downhills) it leans enough to fall to some. A rider holding the stick full falls to every one (tests, 1.2 to 2.3 s after the hit). Pinned by `tests/jump.test.mjs` ("the speed wobble starts over 20 mph", "a speed wobble: hold the throttle full ...", "the long ride"). Not felt on a phone.

## No speed-only camera shake

Owner: "Is there something in there about the rider wobbling after a certain speed?  We had that in there before I know.  I want to take that out.  Should only happen when you run over something, not when just riding." The board physics already wobbles only over a rock, root or log, in a rut or under tail drag. The one speed-only motion left was the chase camera judder growing above 6 m/s (`camera.js`, 0.0012 per m/s): removed; the judder now comes from rough ground, landings and crashes only.
