// Onewheel dynamics.
//
// A Onewheel is an inverted pendulum on a single driven wheel: the rider's lean sets
// the traction force the motor must supply to keep the board level, so "lean = throttle".
// What the sim models:
//   * traction acceleration from fore/aft lean, limited by motor torque and power,
//   * coasting: gravity along the slope, rolling resistance (much higher off-trail), air drag,
//   * the board's speed warnings, as the owner specified them for a GT-S: pushback (the nose lifts,
//     one beep) from 22 mph, the haptic buzz from 28 mph, a fixed 3 mph ramp (BUZZ_RAMP), and the
//     nosedive itself past 30 mph on the flat, 32 going downhill, 28 uphill (noseSpeed, below),
//   * carving: side lean -> coordinated turn (lateral accel limited by grip), pivot turns at low speed,
//   * banks: where the surface rises toward the outside of the turn (a berm) it carries part of
//     the turn, g * tan(bank) and more lateral acceleration than the tyre has on the flat; turning up
//     a slope has that much less, and a side slope pulls a rider who is not steering gently downhill,
//   * pumping: on the down face of a roller the rider drives the board down it and comes out
//     faster than gravity alone would leave them (see PUMP below),
//   * ground following with launch/landing when the ground falls away faster than gravity,
//   * rocks and root mats on the tread: ride over them for a jolt and lost speed, or
//     release jump as the wheel meets one to bonk off it (see "Jumping" below),
//   * steps in the surface (a bridge deck from the side): a wall if tall, a kerb if low,
//   * skills features on the trail (world/skillplan.js): timber decks, some of them narrower
//     than the board is long. On one the surface counts as tread, level across, and its slope is
//     the deck's own (see `deck` in step),
//   * water: the shallows drag, and riding in past WADE_DEPTH is a wipe-out ('water'),
//   * ruts (a long steep's, a rut section's: land.js rutAt): their walls and floor hold a wheel that
//     is left alone in its groove; crossing them at speed rocks the board (the knock's wobble, below),
//     and hard, a wipe-out ('rut'); riding in a groove over 15 mph wobbles, then throws (RUT_RIDE_V): see "Ruts" below,
//   * trunk collisions and wipe-outs: the board's footprint (BOARD_R) against every solid, and the
//     rider's leaning body against the solids that stand tall enough to reach it (see "Body" below),
//   * consequence (see "Consequence" below): a knock costs more above 15 mph and wobbles the
//     board; an unprepared rock over 20 mph starts a speed wobble that throws a rider who keeps
//     the throttle on; a solid passing close is a near miss (onNearMiss).
//
// Consequence (the owner, of the speed-feel review's list: "That is better and i think 7 is worth a
// shot"; then "Hitting a rock on the side after 22mph would send you wobbling and if you don't release
// or slow the throttle you just go down hard"). `consequence` false (main.js ?consequence=0) turns it
// all off, and the ride is as it was. All of it is for an UNPREPARED hit (a 'knock': no timed bonk).
//   * the knock: SCRUB per metre of height as always, and above V_KNOCK (15 mph) KNOCK_FAST more per
//     metre of height per m/s over it (an 18 cm rock: 13% at 15 mph, 27% at 20, 42% at 25; nothing
//     changes at or below 15). A glancing hit (`side`, below) pays only the base scrub.
//   * the wobble: above V_KNOCK a knock rocks the board (wobbleRoll, a damped roll of the deck and the
//     rider, WOB_HZ, gone in about half a second) and kicks the heading off the line (WOB_KICK, away
//     from the side the rock was on), scaled by height and speed over V_KNOCK. It never throws a rider
//     by itself; a steering error on top of it can put a sloppy rider into the trees. The owner: "There is
//     WAAAAAAY to much wobble when going fast. ... Just a little is needed": a few degrees at most (WOB_ROLL).
//   * the speed wobble (the owner, of two plain rocks on the tread: "Spots like this over 18mph and not
//     actually bonking these things should cause me to lose control.  Maybe not fall, but get squirrelly
//     for sure."; then 2026-12-01, "when I am going over 20mph and run over logs and rocks in the trail, I
//     should loose balance and bail if I do not slow down or press jump to lower myself"): ANY unprepared hit
//     taken faster than SW_START_V (20 mph) along the way of travel, on a rock of SW_MIN_H (13 cm) or
//     taller (or a root mat, SW_MIN_ROOT 6 cm: all of them), dead centre or glancing,
//     starts a oscillation (SW_HZ, from SW_A0, bigger the taller, the faster and the more glancing;
//     SW_SHOW 0.4 of its roll and yaw is shown: 5 to 8 degrees of roll). It swings at that size for
//     SW_HOLD (0.45 s), then the ride decides: easing off the lean to SW_EASE (0.35) of full or less, or
//     slower than SW_SAVE_V (18 mph; the knock's own scrub rarely does it), or holding jump on the ground
//     (the preload crouch lowers the rider), saves it and it dies away in about half a second; a rider
//     who still leans on it over SW_SAVE_V sees it grow (SW_GROW) to SW_CRASH and
//     goes down hard (cause 'wobble', 1.2 to 2.3 s after the hit). `wobbleFalls` false (the friends) never
//     starts one. `speedWobble` 0..1 is how close it is to throwing the rider (HUD, haptics).
//   * "on its side": the wheel meets the obstacle more than a third of its half-extent across the way of
//     travel from its centre (a root mat, which spans the tread, only on its outer third, where it tapers).
//   * a near miss: a solid (any collider) passing within NEAR_R of the board's centre, faster than
//     NEAR_V, fires onNearMiss(speed, side, dirX, dirZ) as it comes abeam, at most once per NEAR_COOL.
//
// Jumping. input.jump is the held state of the jump button; the RELEASE is the jump (the owner:
// "When i bonk, it should be, hold down jump to preload (the rider goes lower and lower) and then
// release jump right as i hit the rock for maximum bonk. If i also push the stick forward right at
// that moment I get an extra bonk boost.").
//   * holding the button on the ground charges `preload` 0..1: nothing for a tap (PRELOAD_TAP),
//     then full by PRELOAD_TIME; the rider crouches lower and lower (rider.js), the board does not
//     move. A full charge makes the whole launch PRELOAD_GAIN bigger, hop or bonk;
//   * a TAP let go on plain ground is a small hop (V_HOP). A PRELOADED release (charge > 0) on plain ground is no
//     ollie: the rider stands back up (`stoodUp`; the owner: "If I preload and then release without hitting something
//     to bonk, I should just stand back up, not actually ollie.  The board is to heavy for that."; PRELOAD_HOP false,
//     BoardSim.preloadHop, ?preloadhop=1 the old hop). It stays loaded JUMP_EARLY (`lipWait`): if the wheel leaves a lip
//     by then (_isLip: the ground LIP_GAP below the board's own flight LIP_LOOK on, not a roller's crest) it gets the
//     lip hop with its charge; a wait for a rock that never comes stands up the same way. Bonks, lip hops after the
//     wheel has left (LIP_LATE), coyote and the jump buffer (taps only) are as they were;
//   * a release as the wheel meets a rock or root, from JUMP_EARLY before contact to BONK_LATE
//     after it, is a bonk: the obstacle throws the board up, more for a taller obstacle and more
//     the closer the release is to the moment of contact. Still holding when the wheel gets there
//     is riding into it unprepared;
//   * the bonk's kick fades above 16 mph to BONK_FADE (half) of itself from 27 mph (bonkFade; the owner: "getting a bit to much air
//     bonking at high speed.  Want it more than real life but it is a bit much"); the hop, preload, boost and lips do not;
//   * a release on a kicker lip or the edge of a drop adds the hop to the launch the ground
//     already gives, and still counts up to LIP_LATE after the wheel has left it;
//   * a bonk with the stick pushed forward (input.kick > KICK_FWD along the way of travel) within
//     BOOST_WINDOW either side of the release gets BOOST_UP more lift and BOOST_V more speed (gone
//     by pushback speed). input.kick is the throttle stick itself (input.js), in Redwood (Easy) as in
//     Skyline (the same controls, capped at REDWOOD_MAX). What the jump itself gives (hop,
//     bonk and boost together, on top of whatever the ground's own rise gives) never exceeds UP_MAX.
//   * a hard landing wipes you out (impact over CRASH_IMPACT, 6.2 m/s, plus LAND_READY for a loaded
//     bonk), and the owner likes that ("When i go off jumps, the hard landing is good. If i pull
//     back on the left stick though i should be able to land it"). Pulling the throttle stick BACK
//     (input.kick past LAND_PULL_MIN, 0.4, against the way of travel) at any time from LAND_PULL_BEFORE
//     (0.35 s) before touchdown to LAND_PULL_AFTER (0.15 s) after it sticks the landing: the crash
//     limit rises by up to LAND_PULL (2.5 m/s, scaled 20% at 0.4 of the stick to 100% at full), added
//     to LAND_READY's and capped together at LAND_EXTRA_MAX (3.0 m/s), so a full pull gives a limit of
//     9.2. A landing over the plain limit that the pull saves loses half the usual speed, crouches the
//     rider (`absorb`) and calls onStick(impact); one it cannot save crashes as before (up to
//     LAND_PULL_AFTER late when a later pull could still save it). Landings under the plain limit are
//     unchanged. Only the player's raw stick counts (input.kick: the friends send none).
//   * landing crooked bails (the owner: "When i land at an angle i should bail. The faster i am going
//     the less the angle needs to be"). In the air the board travels along `moveYaw` and its nose
//     points along `yaw`. Steering in the air turns the flight path a little, AIR_CARVE (0.5 rad/s)
//     at full lean, as it always did, and the nose with it. Up to the steer held as the wheel left
//     the ground (`steer0`: the carve the rider took off in) that is all. Steering HARDER than that,
//     or the other way, by more than AIR_TWIST_DEAD (0.15 of full lean: the small corrections of riding
//     a line), also twists the nose against its path, so the nose turns at up to AIR_TWIST (1.6 rad/s,
//     about 90 deg/s) at full lean; easing off twists nothing. So carving through a hop
//     lands straight (the autopilot and the friends only ever steer about as much as they took off
//     with), and a crooked landing is a twist the rider made in the air. At touchdown the slip angle between the two
//     is checked against landAngle(speed): the angle at which the wheel would be thrown sideways at
//     more than LAND_SLIDE_V (2.3 m/s) across it, asin(LAND_SLIDE_V / speed), clamped to
//     LAND_ANGLE_MIN..LAND_ANGLE_MAX (10..50 deg): 50 deg at 3 m/s, 23 at 13 mph, 15 at 20 mph, 12 at
//     25 mph, 10 from 30 mph. Over it is a crash, cause 'sideways'; pulling back (LAND_PULL) and
//     LAND_READY do nothing for it. Under it the tyre takes the new heading and loses speed with
//     the slip (nothing under LAND_SLIP_FREE, 4 deg).
//   * game feel (the owner, after a cheat sheet's game-feel tips: "Try it but don't merge it to main yet.  Do it on a
//     branch"; docs/features/controls.md "Game feel: buffer, coyote, hit stop"). Two forgiving windows, each the
//     board's own field in wall seconds, 0 (the default: friends, tests, the autopilot) exactly as before; main.js
//     sets the player's from JUMP_BUFFER and COYOTE. They never touch when a release on the ground counts or how
//     big it is: a bonk is still only a release timed against the rock, on the ground.
//     - `jumpBuffer`: a tap made entirely in the air (pressed and let go within PRELOAD_TAP before the wheel is down, not taken as
//       a lip hop) is kept, and if the wheel touches down within jumpBuffer of the release it hops right there: a
//       plain hop (V_HOP), no charge, never a bonk or a wait for a rock (_pop(0) directly), not while a hard landing
//       waits for its pull, not with the button held again (that press is its own release). Once only.
//     - `coyote`: a press made within coyote of the wheel leaving the ground by itself (a lip, a drop, the crest of
//       a roller: tuck 0, never after a jump) and let go as a tap (within PRELOAD_TAP) gets the lip hop at that
//       release, even past LIP_LATE. LIP_LATE (a release in the window) is as it was. Once per flight (tuck).
//   * the body varial (the owner, 2026-12-05: "A quick tap of jump should do a body varial.  Body Varial: Jump flat-footed
//     and spin your body 180 degrees in the air while the board stays put, landing in your switch stance. But to make it
//     harder i say since you are now in switch position the left stick should be reversed.  So you would have to press
//     jump, while in the air reverse the left stick to keep momentum, otherwise you go down.  Easy when standing still,
//     harder at speed."; then, 2026-12-05: "The jump button for the body variable is screwing me up.  Make it a separate
//     button.  The circle button should be the trick button."; docs/features/body-varial.md). The jump button never
//     does one. The Trick button does (trick(): gamepad B / Circle, key V, the touch Trick button; main.js), and only with
//     `bodyVarial` (main.js: the player, Skyline, riding, never the tutorial; false: the friends, Redwood, every test that
//     does not ask, bit for bit as before). A press is taken at the next step (trickDue): in the air the spin starts as
//     the board flies on; on the ground a plain hop (V_HOP: no charge, never a bonk, a boost or a lip hop; whatever the
//     jump button was waiting for is dropped) and the spin with it; under JUMP_MIN_SPEED the spin alone, the board staying
//     put. Not in a spin already, not while a hard landing waits for its pull. For VARIAL_TIME the rider is off the deck
//     (`varial` 0..1, rider.js spins the body and lifts it VARIAL_LIFT), so the lean and the steer ease to nothing and the
//     board rolls (or flies) on as it was going; a release in the spin does nothing. Then `stance` flips
//     (+1: the front foot on the nose, -1: the switch stance) and the throttle stick is read through it (below), so
//     the stick that drove now leans the rider against the way of travel. For VARIAL_GRACE after the landing such a
//     lean is held at nothing (no braking on it), and then, still past VARIAL_WRONG against the way of travel faster
//     than VARIAL_SAFE_V, the rider goes down (cause 'varial'). Reversed in the air or in the grace: the ride goes on.
//     Respawning (reset) stands the rider regular again.
// Body (the owner: "i think the collision with objects (rocks, boulders, trees, etc) is for the board only and
// not the rider. If either hit things you should fall."; docs/features/body-collision.md). The board is a
// BOARD_R circle at the wheel; a rider standing upright is inside that column, so upright nothing changes.
// Carving, the rider leans the whole body into the turn (rider.js: the legs by `lean`, the spine by
// SPINE_LEAN of it), up to 0.65 m of hips and 0.8 m of head out over the ground beside the board. So
// four parts of the body (BODY_PARTS: knee, pelvis, chest, head, each a circle no wider than the board's)
// are placed from the sim state as rider.js would pose them (bodyPoints: lean and the knock's wobble,
// the crouch of carving, landing and preload; in the air at the board's height) and tested against
// every collider at their own height: a collider with `collideAbove(x, z, r, y, out)` counts only what
// stands above that part (a log or a bench lies low, a boulder's crown is its height: slowplan.js
// boulderTall); one without it (trunks, walls, posts, landmarks) is taller than any rider. The deepest
// hit decides: the board is pushed out with the body (it is one thing), and into it faster than
// BODY_CRASH is a fall, cause the solid's own `kind` (health.js, chatter.js know them all) with
// `bodyHit` set (rider.js startFall: the upper body stops, the legs carry on); slower it is a bump, as
// for the board. The sign's panel keeps its own rule (the board's column at body height, above), and a
// long bridge's rails are the board's alone (a body over the rail is over its top). `bodyCollide` false
// turns it off; bodyHits / bodyBumps count what it did.
//
// Conventions (the one place they are defined; other modules refer here):
//   * heading = (sin yaw, 0, cos yaw); yaw 0 points down +z. With y up this frame is
//     right-handed, so INCREASING yaw turns LEFT as seen from behind the rider.
//   * board frame: +Z nose, +Y up, +X the left of the nose (the rider's heel side).
//   * steer > 0 means "turn right relative to the direction of travel", riding forward
//     or switch, so yawRate = -steer * rate in both cases.
//   * lean > 0 tips toward board +X; latAccel is the acceleration along board +X.
//   * v is signed along the nose; travelSign is +1 riding forward, -1 riding switch.
//   * stance is which end of the board the rider faces: +1 the nose (as ever), -1 the tail (after a body varial). It is
//     not the way of travel: the board goes on the way it went. The throttle stick (input.thr, input.kick: + toward the
//     rider's front) leans the rider toward board +Z times stance; everything below reads that lean, so all the speed
//     laws, mirrored by travelSign, hold in either stance.

import { sideTrailAt, sideRestart, sideBrushDepth, sceneAt } from '../world/sidetrailplan.js';
import { surfaceHeight, nearestTrail, obstacleAt, railCollide, waterAt, trailAhead, trailDX, trailX, trailHeading, trailLength, steepAhead, rutAhead, wanderOnly, TRAIL_HALF_WIDTH } from '../world/land.js';
import { skillWide, skillWall, skillLocal } from '../world/skillplan.js';
import { brushDepth, brushStrength } from '../world/brushplan.js';
import { BOULDERS, boulderCollideAbove, BOULDER_REACH, laneBend, slabAt, slowAhead, slowZone, splitShape, trailLane } from '../world/slowplan.js';
import { clamp, damp, smoothstep, wrapAngle } from '../util.js';
import { WHEEL_R, PAD_TOP, SPINE_LEAN, BODY_LEGS, BODY_CROUCH, BODY_CHEST, BODY_HEAD } from './dims.js';

export const G = 9.81;
const A_LEAN = 3.3; // m/s^2 traction at full forward lean
const A_BRAKE = 4.2; // m/s^2 at full back lean
const A_PEAK = 4.4; // torque-limited acceleration
const POWER_PER_KG = 42; // W/kg -> power-limited acceleration = P/(m v): enough that full lean passes 30 mph on the flat down to about half charge
// Battery range (the owner: "Just want to make it that on average we would get about 20 miles of range"):
// charge used per metre = BATTERY_DRIVE * traction + BATTERY_IDLE (traction = m/s^2 of drive along the way
// of travel); braking gives BATTERY_REGEN * traction back (about a third as efficiently). Tuned so cruising
// 8 m/s (18 mph) over the real trail (z 0..31200, climbs and descents) takes 100% to the 3% floor in about
// 20 miles. Measured with tools/battery_range.mjs: 5 m/s about 33 mi, 7 about 24, 8 about 20, 9 about 17,
// 11 about 13 (faster is less range, as on a real board). Pinned by tests/physics.test.mjs.
export const BATTERY_DRIVE = 2.8e-5;
export const BATTERY_IDLE = 5.5e-6;
export const BATTERY_REGEN = 9.2e-6;
const DRAG = 0.0115; // 1/m  (a = DRAG * v^2)
const ROLL_TRAIL = 0.22; // m/s^2 rolling resistance on packed dirt
const ROLL_OFF = 1.15; // ... in duff, grass and roots
// How fast the world goes by (the owner: "lets try adjusting the speed.  it still feels a slow."; "to be clear on speed.
// What is 30mph now should be what 20 feels like I think"; "i think it is a simple adjustment of the math is all for the
// speed."; docs/features/speed.md "Speed scale"). The board's speed `v`, the HUD's number and every threshold below stay
// as they are; the main loop (main.js tick) plays the world SPEED_SCALE times faster than the wall clock: worldDt(dt)
// seconds of board, friends, traffic and wildlife per frame of dt. So a shown 20 mph covers the ground a shown 30 did,
// along exactly the same paths (the sim itself is untouched: at 1 the game is as it was, bit for bit). `?speedscale=1`
// compares (speedScale). What a rider times by hand keeps its wall-clock length through BoardSim.clock (below).
export const SPEED_SCALE = 1.25;
/** Seconds of world time in `dt` seconds of wall time. */
export const worldDt = (dt, scale = SPEED_SCALE) => dt * scale;
/** A usable scale: 0.5 to 3. */
export const speedScaleOk = (q) => typeof q === 'number' && q >= 0.5 && q <= 3;
/**
 * The scale to run at: `?speedscale=<n>` (0.5 to 3) from a URLSearchParams-like `params`, else the one saved on this device
 * (`saved`: main.js keeps the last one asked for in SPEED_SCALE_KEY, so a reload, a new ride or the installed app keeps it),
 * else SPEED_SCALE. `?speedscale=default` (or anything that is not a usable number) is SPEED_SCALE, and main.js forgets the saved one.
 */
export function speedScale(params, saved = null) {
  if (params && params.has('speedscale')) {
    const q = parseFloat(params.get('speedscale'));
    return speedScaleOk(q) ? q : SPEED_SCALE;
  }
  const s = saved == null || saved === '' ? NaN : +saved;
  return speedScaleOk(s) ? s : SPEED_SCALE;
}
export const SPEED_SCALE_KEY = 'tf-speedscale';
// How much of the feel pass's air stretch a flight keeps (the owner, after it: "I am getting way to much air from bonks
// now."). A board in the air flies on the clock airPace(scale): 1 + (scale - 1) * AIR_STRETCH. At 0 (the default) the air
// is the world's, as before the feel pass: the same height, the hang time 1 / scale on the wall clock (a bonk 0.70 s, a
// preloaded one 0.78, a tap hop 0.33) and the same carry in metres; BoardSim.pace is then exactly 1 and _takeoff does
// nothing. At 1 the feel pass as it was (the hang of scale 1 on the wall clock, 1.25 times as far). main.js sets the
// player's and the friends' boards from it; `?airstretch=<0..1>` tries another (not monotone in between: a steep drop at
// 26 mph threw 5 of 14 at 0.5). docs/features/speed.md "Feel pass", the amendment.
export const AIR_STRETCH = 0;
/** The clock a board flies on at world pace `scale` (BoardSim.pace): 1 + (scale - 1) * stretch. */
export const airPace = (scale = SPEED_SCALE, stretch = AIR_STRETCH) => 1 + (scale - 1) * stretch;
/** `?airstretch=<0..1>` from a URLSearchParams-like `params`, else AIR_STRETCH. */
export function airStretch(params) {
  if (!params || !params.has('airstretch')) return AIR_STRETCH;
  const q = parseFloat(params.get('airstretch'));
  return Number.isFinite(q) && q >= 0 && q <= 1 ? q : AIR_STRETCH;
}
export const V_PUSHBACK = 9.83; // m/s (22 mph) where speed pushback (and its one beep) begins on a GT-S
export const V_BUZZ = 12.517; // m/s (28 mph; 25 until the owner: "change the haptic buzz pushback sound to start at 28mph.  and lower the volume of it a bit.") where the haptic buzz begins
// The buzz rises over a fixed 3 mph from V_BUZZ (full at 31 mph: just past the 30 mph nosedive on the flat), whatever the
// grade. It used to rise from V_BUZZ to the nosedive speed, which since 28 mph was 2 mph wide on the flat, 4 down and
// ZERO uphill (the owner: "The pushback sound was faster."). Sim thresholds are unchanged; this is only the warning's level.
export const BUZZ_RAMP = 1.3411; // m/s (3 mph)
export const V_NOSE = 13.41; // m/s (30 mph): the nosedive on the flat ...
export const V_NOSE_DOWN = 14.31; // ... (32 mph) going downhill ...
export const V_NOSE_UP = 12.52; // ... (28 mph) going uphill
// Redwood (Easy) is Skyline's controls with a top speed (the owner: "Let's change redwood mode to not have the speed
// selections on the left.  It controls the same as Skyline, except the max speed is 25 so there is no worry of nosedive."):
// with `vCap` set (controls.js applyControls) the lean toward the way of travel is capped before it is smoothed, from full
// at REDWOOD_MAX - CAP_MARGIN - CAP_BAND to none at REDWOOD_MAX - CAP_MARGIN and braking past it, so the board settles
// under REDWOOD_MAX (= V_BUZZ: no haptic buzz) on any grade, either way of travel, and never nears noseSpeed (28 at least).
// The nosedive's overload reads that capped lean too (it brakes over the cap), so even thrown in over noseSpeed off a jump
// there is none. Pushback from 22 mph is as on Skyline. vCap null (Skyline, the friends) takes the old path, untouched.
export const REDWOOD_MAX = 11.18; // m/s (25 mph)
const CAP_MARGIN = 0.12; // m/s under REDWOOD_MAX where the capped lean is neutral (24.7 mph)
const CAP_BAND = 0.5; // m/s over which it goes from full lean (23.6 mph) to neutral
export const NOSE_GRADE = 0.1; // grade (rise per metre along the way of travel) at which the down / up figures hold in full
// The quick stop (the owner: "Or maybe there is a button to do it, which would allow us to try to perform a quick
// stop"; rider/stepoff.js, docs/features/step-off.md). While `quickStop` is set and the wheel is on the ground the
// lean's demand is replaced by a firm brake: QS_BRAKE along the way of travel above QS_FULL_V, tapering to QS_SOFT
// near a standstill, with rolling resistance and drag on top as always (about 6 m/s^2 at 25 mph, 5.4 at 18 mph,
// 2.5 at walking pace: the motor alone took 25 mph to a stop in about 2.9 s on the flat; the slam below makes it 1.9). It is the motor braking, within -A_PEAK, so a
// steep descent stops more slowly. The rider leans back (QS_LEAN, fading near a stop so the standstill hold
// catches the board), it counts as easing off (overload drains, a speed wobble is saved) and under QS_END the
// board is held still. Mirrored by travelSign like every other law; it never brakes in the air.
// The slam (the owner: "if I press that, it should be a hard slam of the back down to the ground and it will scrape like
// the downhill adjustments you are doing and it will stop faster because it has the motor and the drag stopping you").
// The tail goes down on the dirt at once (`qsSlam` 0..1, QS_SLAM_RATE: about a tenth of a second; main.js draws the
// board tipped onto its tail by it) and drags: QS_SCRAPE m/s^2 more on top of the motor (outside its -A_PEAK: it is
// the dirt, not the motor), fading out under 1 m/s like the tail drag's own. It is heard, seen and felt through
// `tailScrape` (the sound, the dust, the rumble: the same as a face's scrape) but never builds `tailLoad`, never shows
// the face's HUD line (that reads `faceScrape`) and never fires onTail: a quick stop is still never a fall. On a steep
// face the face's own rules ("Tail drag") still apply on top: stopped on a face too steep to stand on, the tail load
// fills as it always did. 25 mph to a stop in about 1.9 s on the flat (2.9 s before the slam).
export const QS_BRAKE = 4.4; // m/s^2 of motor braking (A_PEAK) ...
export const QS_FULL_V = 8; // ... from this speed up (18 mph) ...
export const QS_SOFT = 2.0; // ... tapering to this near a standstill
const QS_LEAN = 0.6; // how far back the rider is seen to lean while it brakes
export const QS_SCRAPE = 2.4; // m/s^2 the slammed tail drags on the dirt, on top of the motor's brake
export const QS_SLAM_RATE = 30; // 1/s the tail goes down at (damped: 0.9 of the way in 0.08 s) ...
const QS_LIFT_RATE = 8; // ... and comes back up at when the stop is called off
export const QS_END = 0.3; // m/s: slower than this the board is held still (stepoff.js V_STOP)
/** The quick stop's motor braking (m/s^2, positive) at speed `sa` along the way of travel. */
export const quickBrake = (sa) => QS_SOFT + (QS_BRAKE - QS_SOFT) * smoothstep(0.5, QS_FULL_V, sa);
const PUSHBACK_CUT = 0.8; // m/s^2 of the lean's demand that full pushback takes away (twice that per unit as it begins)
const NOSE_RATE = [1.1, 1.5]; // overload per second just over the nosedive speed, and more per m/s over it
/**
 * The speed (m/s) past which the nose drops, on a grade (+ climbing, along the way of travel):
 * 30 mph on the flat, rising linearly to 32 mph on a 10% descent, falling to 28 on a 10% climb.
 */
export function noseSpeed(grade) {
  const g = clamp(grade / NOSE_GRADE, -1, 1);
  return g < 0 ? V_NOSE - g * (V_NOSE_DOWN - V_NOSE) : V_NOSE - g * (V_NOSE - V_NOSE_UP);
}
const AIR_LOOK_DT = 1 / 60; // s: the step of a take-off's look ahead (BoardSim._takeoff; only at a pace other than 1)
const AIR_LOOK_MAX = 3; // s: as far as it looks
const AIR_LOOK_GRADE = 1.5; // the steepest slope (rise per metre) between the two landing spots it will make up for: steeper is a step
const AIR_LOOK_STEP = 0.15; // m: how finely the ground between them is checked for one
export const A_LAT_TRAIL = 6.0; // m/s^2 available cornering grip on the tread
const A_LAT_OFF = 4.2;
const PIVOT_RATE = 2.3; // rad/s yaw authority near standstill
// Low-speed turning (the owner, 2026-12-05: "When under 10mph it turns way to sharply"). Below LOW_TURN_V the
// yaw rate is scaled by lowTurn(speed): on the tread, full stick then turns at LOW_TURN_RATE at a walk, rising
// (smoothstep) to the grip-limited rate it always had at LOW_TURN_V. At and above LOW_TURN_V the factor is
// exactly 1 (the ride above 10 mph is bit for bit as before). The player's board only (BoardSim.lowTurn, main.js):
// friends, traffic and the tests' plain sims ride bit for bit as before (a friend's U-turn on a bridge deck needs the old rate).
// Table: docs/features/controls.md "Low-speed turning".
export const LOW_TURN_V = 4.47; // m/s (10 mph): no change at or above this
export const LOW_TURN_RATE = 1.0; // rad/s at full stick, on the tread, from a standstill to a walk: the strength (higher: sharper)
// EXPERIMENT (the owner: "if I am rolling slow and going left and right it is less sensitive to turns. But if I lean forward it is more sensitive. In real life that is how we do a quick spin around is to drive the corner of the board down"):
// below 13 mph, the turn rate is scaled by lowLean: ROLL_TURN of it with the stick alone, up to SPIN_TURN of it with the lean at its full, fading to 1 at 13 mph.
export const ROLL_TURN = 0.45;
export const SPIN_TURN = 2.4;
export const LEAN_TURN_V = 13 / 2.23694; // m/s (13 mph): the lean-scaled turning fades out here (was LOW_TURN_V, 10 mph)
export const SPIN_MAX = 3.2; // rad/s: the quickest spin
export function lowLean(speed, thr) {
  const t = Math.min(1, speed / LEAN_TURN_V);
  const sm = t * t * (3 - 2 * t);
  const g = ROLL_TURN + (SPIN_TURN - ROLL_TURN) * Math.min(1, Math.abs(thr));
  return g + (1 - g) * sm;
}
/** The low-speed turning factor (0..1] at `speed` m/s (either way: riding switch is the same): monotone, 1 from LOW_TURN_V up. */
export function lowTurn(speed) {
  if (speed >= LOW_TURN_V) return 1;
  const v = Math.max(speed, 0);
  const t = v / LOW_TURN_V;
  const top = A_LAT_TRAIL / LOW_TURN_V; // the old tread rate at LOW_TURN_V
  const want = LOW_TURN_RATE + (top - LOW_TURN_RATE) * t * t * (3 - 2 * t);
  return Math.min(1, want / Math.min(PIVOT_RATE, A_LAT_TRAIL / Math.max(v, 0.1)));
}
const CRASH_IMPACT = 6.2; // m/s landing speed normal to ground that throws the rider
export const LAND_READY = 0.8; // m/s more a rider takes on landing from a preloaded or boosted bonk: they meant it and land with their legs ready (`ready`)
const SLOPE_HOLD = 0.72; // fraction of the slope a neutral rider holds without thinking
const CRASH_TREE = 3.2; // m/s into a trunk
const CRASH_ROCK = 2.4; // m/s into a boulder (a boulder garden's, a split's): about 5.4 mph across it (the owner: "i hit a boulder and just bounced off of it.  Was like 9mph")
// A rock clipped at speed (the owner, 2026-12-08: "I also hit a rock and just bounced off.  Not all rocks, there is some condition that
// causes it"): under the line above only the speed ACROSS it counted, and anything over 1 m/s of that sent the board backwards at a
// quarter of its speed, so a boulder (or a stump, a log, a scanned rock: every solid of kind 'rock') clipped at 15 to 20 mph threw
// it back with no fall. Now riding CLIP_V or faster, a hit more than CLIP_VN across is a fall; slower it still bounces.
export const CLIP_V = 4.0; // m/s (9 mph, the owner's "Was like 9mph")
export const CLIP_VN = 1; // m/s across it: less is a graze ...
export const GRAZE_KEEP = 0.98; // ... which from CLIP_V keeps this share of the speed each step it touches (slower: 0.6, the old stop; at speed that
// took 40% a step, so a board or a leaning body brushing along a boulder was stopped dead in a few steps and then bounced back)
const MIN_AIR_SPEED = 2.2; // m/s below which the board cannot take off
export const V_HOP = 1.9; // m/s upward from a jump on plain ground (about 18 cm of air)
export const BONK_KICK = 1.2; // m/s more from a perfectly timed bonk off a 16 cm rock
const BONK_REF_H = 0.16;
// A bonk's kick fades at speed (the owner, 2026-12-05: "getting a bit to much air bonking at high speed.  Want it more than real
// life but it is a bit much"): nothing up to BONK_FADE_V0 (16 mph), then down linearly to BONK_FADE (0.67) of itself at
// BONK_FADE_V1 (27 mph) and held there. Only the kick (BONK_KICK's part): the hop (V_HOP), the preload's gain on it, the boost's
// lift (BOOST_UP), a lip's hop and the ground's own launch are as they were. A full bonk's apex off a 17 cm rock (tests/bonkfade):
// 2026-12-05 cut again ("Still too much bonk air.  I am flying so far": BONK_KICK 2.0 to 1.2, BONK_FADE 0.67 to 0.5, BOOST_UP
// 0.3 to 0.15, UP_MAX 5.15 to 4.2): a full bonk now 0.69 to 0.82 m at 10 to 30 mph, boosted 0.75 to 0.90 (was 1.07 to 1.47 / 1.21
// to 1.64). V_HOP is as it was. Table in docs/features/controls.md.
export const BONK_FADE_V0 = 7.15; // m/s (16 mph)
export const BONK_FADE_V1 = 12.07; // m/s (27 mph)
export const BONK_FADE = 0.5;
/** The share of a bonk's kick a release at `speed` (m/s) gets: 1 to 16 mph, BONK_FADE from 27 mph. */
export const bonkFade = (speed) => 1 - (1 - BONK_FADE) * clamp((speed - BONK_FADE_V0) / (BONK_FADE_V1 - BONK_FADE_V0), 0, 1);
export const JUMP_EARLY = 0.14; // s a press may come before the wheel reaches the obstacle
export const BONK_LATE = 0.1; // s after contact that a press still counts, fading to 40%
export const LIP_LATE = 0.12; // s after rolling off a lip that a press still adds the hop
const JUMP_MIN_SPEED = 1.2; // m/s: no hopping on the spot
// Game feel (see "game feel" in the header; docs/features/controls.md). Wall seconds; 0 turns one off, bit for bit.
export const JUMP_BUFFER = 0.1; // s before touchdown a tap in the air still hops on landing (main.js: the player's sim.jumpBuffer)
export const COYOTE = 0.1; // s after rolling off a lip a tap's PRESS still gets the lip hop (main.js: the player's sim.coyote)
export const HIT_STOP = 0.06; // s the player's rider and board hold their pose on a bonk (main.js tick only: a look, the sim never stops)
export const PRELOAD_TAP = 0.12; // s held before the preload begins: a tap is a plain hop (the suite's taps are 0.08 to 0.1 s)
export const PRELOAD_TIME = 0.6; // s held (on the ground) for a full preload
// A preloaded release with nothing to bonk and no lip to pop off stands the rider back up: no ollie (the owner: "If I preload
// and then release without hitting something to bonk, I should just stand back up, not actually ollie.  The board is to
// heavy for that."). false: that (BoardSim.preloadHop's default); true: the old hop on plain ground (main.js ?preloadhop=1).
export const PRELOAD_HOP = false;
// The body varial (see the header; docs/features/body-varial.md). Wall seconds (times BoardSim.clock).
export const VARIAL_TIME = 0.42; // s the rider is off the deck, spinning
export const VARIAL_GRACE = 0.35; // s after landing to reverse the stick before a lean the wrong way throws the rider
export const VARIAL_SAFE_V = 0.9; // m/s (2 mph): slower than this a wrong lean is never a fall
export const VARIAL_WRONG = 0.3; // of full lean against the way of travel, after the grace: the fall
const LIP_LOOK = 0.15; // s ahead a preloaded release's wheel-left-the-ground is judged (_isLip) ...
const LIP_GAP = 0.08; // m: ... a lip when the ground is this far below the board's own flight by then (a roller's crest is not)
export const PRELOAD_GAIN = 0.15; // a full preload makes the launch this much bigger (hop and bonk alike)
export const KICK_FWD = 0.5; // the throttle stick past this toward the way of travel is "pushed forward"
export const BOOST_WINDOW = 0.15; // s either side of the release the push counts for the bonk boost
export const BOOST_UP = 0.15; // m/s more lift from a boosted bonk (times its timing quality)
export const BOOST_V = 0.8; // m/s more speed along the way of travel, fading out by V_PUSHBACK
export const LAND_PULL = 2.5; // m/s more landing a full pull back on the throttle stick takes (see the header)
export const LAND_PULL_MIN = 0.4; // the stick pulled back past this (of full) is a deliberate pull; it gives LAND_PULL_FLOOR of LAND_PULL
export const LAND_PULL_FLOOR = 0.2;
export const LAND_PULL_BEFORE = 0.35; // s before touchdown a pull still counts ...
export const LAND_PULL_AFTER = 0.15; // ... and s after it (the verdict waits that long when a pull could still save it)
export const LAND_EXTRA_MAX = 3.0; // m/s: LAND_READY and the pull together never give more than this
export const AIR_TWIST = 1.6; // rad/s the nose twists in the air at full lean beyond the takeoff carve (see the header)
const AIR_TWIST_DEAD = 0.15; // of full lean past the takeoff carve before the nose twists at all
const AIR_CARVE = 0.5; // rad/s per unit of steer that steering turns the flight path (and the nose with it) in the air
export const LAND_SLIDE_V = 2.3; // m/s across the wheel at touchdown that throws the rider: landAngle
export const LAND_ANGLE_MIN = (10 * Math.PI) / 180; // the limit never falls below this (a tiny twist at any speed is fine) ...
export const LAND_ANGLE_MAX = (50 * Math.PI) / 180; // ... nor rises above this (slow, crooked is still crooked)
const LAND_SLIP_FREE = (4 * Math.PI) / 180; // rad of slip a landing takes for free; past it speed goes with (1 - cos)
/** The largest slip angle (rad) between the nose and the way of travel a landing at `speed` (m/s) survives. */
export function landAngle(speed) {
  return clamp(Math.asin(Math.min(1, LAND_SLIDE_V / Math.max(speed, 1e-6))), LAND_ANGLE_MIN, LAND_ANGLE_MAX);
}
const LAND_ABSORB_TIME = 0.25; // s the absorbing crouch takes to come up again
export const UP_MAX = 4.2; // m/s: the most a jump gives, boost included (about 0.9 m of air over level ground); a kicker's own launch comes on top
export const STEP_MAX = 0.3; // m: the tallest step in the surface the wheel will climb
const GRAZE = 1.2; // m/s into the side of a skills feature's timber below which the board slides along it
// Into a skills feature's timber from the side is a bail (the owner, 2026-12-05: "Hitting the skill obstacles from the side
// should result in a bail."; docs/features/skills.md "From the side"): the wheel crosses one of its LONG edges onto it (it was
// beside the timber, |w| >= hw with u along it, and now it is on it), where the timber stands more than SIDE_H over the ground
// beside it, faster than SIDE_CRASH across that edge (the closing speed, as for a trunk or the body). A wheel in the air above
// the timber's top has cleared it (`hits` false). `sideFalls` false (the friends) keeps the older rules only.
export const SIDE_H = 0.1; // m: a lower side (the foot of a ramp) is a kerb the wheel rolls up
export const SIDE_CRASH = 2.4; // m/s across the edge (BODY_CRASH's, CRASH_ROCK's: about 5.4 mph); slower: the older wall and kerb rules
// Off a skills feature without a jump is a fall (the owner, 2026-12-05: "If you go off an obstacle without pressing jump you
// should fall"; docs/features/skills.md "Off it without a jump"): the grounded wheel leaves the timber over a LONG SIDE where the
// surface steps down more than DROP_FALL_H, faster than MIN_AIR_SPEED (slower the board is only
// set down), with jump neither let go from JUMP_EARLY before it nor pressed or let go by DROP_LATE after it (LIP_LATE, or the
// coyote window if longer: the releases that still give the lip hop); then, once the wheel is down, cause 'dropoff'. Holding
// jump through the edge (the preload crouch) is pressing it. `dropFalls` false (BoardSim's default: the friends, the tests,
// the backdrop; main.js turns the player's on while riding) never arms it.
// Off an END is never this fall (the owner, 2026-12-12: "This obstacle should let you go off the end. Right now if you go over
// it and jump off the end it acts like you went off the side and you bail."; `_offEnd`): a drop's deck is ridden off its end,
// jump or not, and only the landing rules (CRASH_IMPACT, landAngle) still apply there.
export const DROP_FALL_H = 0.25; // m: a smaller step down off the timber is ridden off
export const DROP_LATE = LIP_LATE; // s after the wheel leaves that a press or a release still saves it (the player's coyote, if longer)
// A long bridge's hand rails (land.js railCollide; the owner: "oh I can just go off the side of bridges.
// THe railings do nothing."): a wall along each side of the deck. The closing speed across the rail
// decides: over RAIL_CRASH it is a fall, cause 'rail', with the board and the body turned along the
// rail so the rider goes down ON the deck (ragdoll.js runs into the rails too); under it a scrape: the
// part across the rail is gone, RAIL_SCRUB more of the speed per unit of the angle's sine, the nose
// turned RAIL_TURN off the rail, and a knock's wobble of RAIL_WOB per m/s. Steered in at full lock
// from the centre line the closing speed is about sqrt(2 A_LAT_TRAIL 1 m), at any speed.
export const RAIL_CRASH = 4.2; // m/s across the rail (was CRASH_TREE 3.2: a full-lock steer from the centre line builds 3.3 to 3.6 and sometimes fell, sometimes scraped): full lock scrapes, a square hit above about 9 mph is a fall
const RAIL_SCRUB = 0.35;
const RAIL_TURN = 0.04; // rad
const RAIL_WOB = 0.45; // wobble severity per m/s across the rail
const BOARD_R = 0.2; // m: the board's footprint against anything solid (and the rider's body's, against a sign's panel)
const BODY_LOW = 0.25; // m over the ground under the board: the rider's body, shins ...
const BODY_TOP = 1.85; // ... to the top of the head (the rider is about 1.7 m tall standing on the deck); a sign's panel is 1.0 or 1.3 m up at its lowest
// The body (see "Body" in the header). Each part: where along the leaning body (0 feet .. 1 pelvis, then
// metres up the spine past the pelvis) and its radius, never more than BOARD_R (so upright is as before).
export const BODY_PARTS = [
  { name: 'knee', leg: 0.5, spine: 0, r: 0.12 },
  { name: 'pelvis', leg: 1, spine: 0, r: 0.18 },
  { name: 'chest', leg: 1, spine: BODY_CHEST, r: 0.2 }, // (shoulders and arms lie along the board: the rider stands sideways)
  { name: 'head', leg: 1, spine: BODY_HEAD, r: 0.13 },
];
export const BODY_CRASH = 2.4; // m/s of the body into a solid that throws the rider (CRASH_ROCK's: a shoulder into a trunk at 5 mph is a fall); slower is a bump
const WADE_DEPTH = 0.22; // m of water the wheel can push through before the rider goes in
const SCRUB = 0.7; // fraction of speed lost per metre of obstacle height ridden over unprepared
// Consequence (see the header). Severity 1 is an 18 cm rock at 20 mph.
export const V_KNOCK = 6.7056; // m/s (15 mph): above this a knock costs more and wobbles the board
export const KNOCK_FAST = 0.36; // more of the speed lost per metre of height per m/s over V_KNOCK
const KNOCK_CAP = 0.45; // the most a knock takes
const WOB_REF_H = 0.18;
const WOB_REF_V = 2.24; // m/s over V_KNOCK at severity 1 (20 mph)
export const WOB_KICK = 0.02; // rad the heading is knocked off at severity 1 (half as much again on a glancing hit)
export const WOB_ROLL = 0.08; // rad of roll at severity 1 ...
const WOB_HZ = 2.6; // ... rocking this many times a second ...
const WOB_TAU = 0.17; // ... dying away with this time constant (5% left after half a second)
const WOB_YAW = 0.09; // rad/s of yaw rocking with it at severity 1
export const SW_HZ = 2.2; // the speed wobble's frequency (5 until the owner: "the wobble is to fast back and forth.  It is like a spaz": a slow sway now)
export const SW_A0 = 0.26; // rad (internal) a speed wobble starts at (an 18 cm rock, WOB_REF_H, hit squarely at SW_START_V, 20 mph; more the taller, the faster and the more glancing ...)
export const SW_A0_RANGE = [0.17, 0.34]; // ... but within this: it throws a rider who holds on 1.2 to 2.3 s after the hit, never sooner
export const SW_GROW = 0.7; // 1/s it grows at (after SW_HOLD) while the throttle stays on
export const SW_START_V = 8.94; // m/s (20 mph: the owner, "when I am going over 20mph and run over logs and rocks in the trail, I should loose balance and bail if I do not slow down or press jump to lower myself"; 18 mph before): an unprepared hit faster than this starts a speed wobble
export const SW_HOLD = 0.45; // s a wobble swings at its starting size before it is saved or starts to grow
export const SW_CRASH = 0.6; // rad of roll that throws the rider
export const SW_EASE = 0.35; // lean toward the way of travel at or under this (really easing off: 0.92 for a day, which only a full stick failed) saves it; so does slowing under SW_SAVE_V, or holding jump (the preload crouch lowers the rider)
export const SW_SAVE_V = 8.05; // m/s (18 mph): slowed below this it dies away too (not 22: the knock alone takes a glancing hit at 22 to 20)
const SW_TAU = 0.15; // s: how fast a saved wobble dies away
export const SW_SHOW = 0.4; // what is SHOWN of the speed wobble's roll and yaw (0.2 until the owner: "Spots like this over 18mph ... get squirrelly for sure"; before that "WAAAAAAY to much wobble ... Just a little is needed"): swA and SW_CRASH stay the logic; 5 to 8 degrees at the start, 14 at the throw
export const SW_MIN_H = 0.13; // m (0.10 until the owner: "it is too wobbly just for hitting pushback. I am on smooth ground. Should only happen when I am go over rocks, logs, etc."): only a rock this tall starts one (rocks are 9 to 18 cm; 0.16, then 0.13, until the owner: "Spots like this over 18mph ... get squirrelly") ...
export const SW_MIN_ROOT = 0.06; // m: ... or a root mat this tall (all of them: 6 to 10 cm; 0.2, none, until the owner: "And do roots cause wobble?  They should"). A hit dead centre starts a smaller one than a glancing hit (SW_CENTRE)
export const SW_CENTRE = 0.7; // the size of a dead-centre hit against a glancing one at the edge (1.2)
const SW_YAW = 0.66; // rad/s of yaw per rad of roll in a speed wobble (kept small: the chase camera aims along the heading)
export const NEAR_R = 0.9; // m from the board's centre to a solid's surface that counts as a near miss
export const NEAR_V = 5.4; // m/s (12 mph): slower than this it is not one
export const NEAR_COOL = 6; // s between two
// A brush run (world/brushplan.js): the bushes stand from 1 m off the centre line (the tread's edge
// is at 0.8) and the wheel is in them past BRUSH_FACE (0.95). `brush` is how far past that. They
// are soft (nothing solid, the leaves give way): a drag BRUSH_DRAG * speed once the wheel is
// BRUSH_FULL in, and a wipe-out (cause 'brush') ploughing in deeper than BRUSH_DEEP faster than
// BRUSH_CRASH. Within 0.7 m of the centre line nothing happens at all.
export const BRUSH_FULL = 0.4; // m into the bushes where the drag is whole
export const BRUSH_DRAG = 0.9; // 1/s: at 9 m/s that is 8 m/s^2 of braking, at 3 m/s under the motor's full lean
export const BRUSH_DEEP = 0.5; // m into the bushes ...
export const BRUSH_CRASH = 6.7; // ... faster than this (15 mph) and the bushes take the rider's legs
// Slow areas (world/slowplan.js). They REQUIRE slowing, they do not force it (the owner: "I can drive full
// throttle into them and i just slow down, but i should crash if I don't go like 12mph or less through it
// is what I meant. They are areas that require slowdown, not force slowdown."). Nothing in them drags a
// board: a split's island is off-tread ground like any other (ROLL_OFF), a ford's slabs ride flat with no
// knock and its riffle holds no wade drag. Instead, on the ground in one faster than SLOW_CRASH is a
// wipe-out, cause 'rock' (the full-body ragdoll; health.js by speed): in a ford (on a
// slab, or in its water) it catches a slab's lip. `slowFalls` false (the friends, who take them at V_FORD,
// V_BOULDER, V_SPLIT: only a ford has SLOW_CRASH) never. The boulders stay solid too: run into faster than CRASH_ROCK, cause 'rock'.
export const SLOW_CRASH = 6.3; // m/s (14.1 mph): 12 mph rides through (peaks 5.7), so does a steady 13 mph (the old Redwood's) (it peaks at 6.1 down a ford's bank); 15 mph is down every time
export const SLOW_FORK = 0.5; // a split counts once its fork is this far open (splitShape w)
export const SLOW_BACK = 12; // m of trail before a slow area that a fall in it starts again (respawn)
export const V_FORD = 2.6; // m/s: followers through a ford (slab to gravel and back)
export const V_BOULDER = 3.6; // m/s: ... through a boulder garden's slalom
export const V_SPLIT = 8.9; // m/s (20 mph): ... down one path of a split (0.8 m wide). It was 5.0 while a split forced a slowdown; it is no limit now ("it is just making me fall for no reason"), the plain path is ridden at 20 mph in tests/slowareas.test.mjs, and at 5.0 a player holding 18 mph left the friends 150 to 220 m behind down every split (buddy.js LEFT_BEHIND)
// Banks. `cross` is the tangent of the surface's slope across the board, + where it rises toward
// board +X. The tread's own dish (5 cm) and ordinary roughness are inside the dead band.
const BANK_E = 0.3; // m either side of the wheel the cross slope is measured over
const BANK_DEAD = 0.05; // cross slope below this does nothing
export const BANK_MAX = 0.7; // ...and it counts for no more than this (35 degrees)
const BANK_MIN_GRIP = 0.5; // turning up a slope never has less than this fraction of the flat's grip
const SIDE_PULL = 0.25; // fraction of g * cross that draws a rider who is not steering downhill
// Pumping. On the down face of a roller-sized bump (its slope measured against the grade over
// PUMP_SPAN either way, so a long descent is not one) the board gains PUMP * g * slope beyond
// what coasting gives: with rollers 0.4 m high every 7 to 8 m that is about 1.1 m/s^2 averaged over the
// rollers, so a rider standing neutral on a circuit that is half rollers settles near 5 m/s. Not while braking (lean back). Only on tread, only on slopes a
// roller has (a kicker's back and a drop's face are steeper), and gone by pushback speed.
export const PUMP = 2.4;
const PUMP_SPAN = 4; // m
const PUMP_SLOPE = [0.24, 0.42]; // sine of the slope: whole below the first, nothing above the second
const PUMP_FACE = 1.2; // m either side of the wheel the face's own slope is measured over: a kicker's 1.2 m back hardly registers
const PUMP_CAP = 0.16; // the face counts for no more than this (a kicker's short back is not a long push)
const PUMP_GRADE = [0.09, 0.13]; // ...and not on a steep grade: fading from the first, nothing on one steeper than the second
const NOSE_SPAN = 2; // m either side of the wheel the grade for the nosedive speed is measured over
const PUMP_FAST = 6.8; // m/s above which it fades, to nothing at V_PUSHBACK

// Ruts (land.js "Long steeps"): grooves along the fall line, a third of a metre wide. Their walls are
// measured RUT_E either side of the wheel (the bank above is measured over BANK_E, wider than a groove).
const RUT_E = 0.07; // m
const RUT_WALL = 1.5; // the steepest wall slope that counts
export const RUT_PULL = 0.36; // fraction of g * wall slope that turns a free wheel back down into the groove (SIDE_PULL is the same law on a hillside)
export const RUT_ALIGN = 3.5; // 1/s: how fast the floor of a groove turns a free wheel to run along it
// Ruts, crossed (the owner: "we need to slow through them and they can rock your board sideways if you
// don't pick the right lines"). Riding along a groove is smooth. Each time the wheel climbs over a ridge
// (or the spoil at the edge) the climb is one crossing, scored when the crest is passed:
//   kick = (speed across the groove's line, the most it was on the way up) * (height climbed) * smoothstep(RUT_SAFE, RUT_HARD, speed),
// so it grows with speed, the crossing angle and the ridge, and is nothing below about 8 mph: slowing
// down is the answer. A kick over RUT_KICK_MIN rocks the board and rider (the knock's wobble of
// "Consequence": wobbleRoll, RUT_WOB of its severity per unit of kick, gone in about half a second;
// toward the side the wheel was crossing to), turns the nose RUT_YAW per unit back toward the groove's
// line and scrubs RUT_SCRUB of the speed per unit. One kick over RUT_BAIL, or kicks piling up past
// RUT_STACK (they fade at RUT_DECAY per second), throws the rider: a wipe-out, cause 'rut'. At RUT_BAIL
// on a 12 cm ridge that is about 18 degrees across at 12 mph, 13 at 15 mph, 10 at 20 mph; at 10 mph it
// takes 37. A sim with `rutFalls` false (the friends) is rocked but never thrown.
// Going INTO a rut is a fall (the owner: "The rutty section looks good, but that is where if I go into the
// rut that should cause me to fall."): a crossing whose wheel went up a real wall (RUT_CROSS_CLIMB), with the
// nose at least RUT_CROSS_SIN across the groove's line (about 10 degrees), at RUT_CROSS_V (10.7 mph) or more
// at any moment on the way up, throws the rider whatever its kick: it does not need the speed that kick
// asks for. A wheel thrown off a wall clean across the strip counts too (the climb ends where the ruts do).
// Following a groove (the nose within a few degrees of its line) and shallower lines cost the kick only.
export const RUT_SAFE = 3.4; // m/s (7.6 mph): slower than this a crossing does nothing ...
export const RUT_HARD = 5.4; // ... and from this (12 mph) it counts in full
const RUT_CLIMB = 0.02; // m/s: the rate the surface under the wheel must rise (or fall) to count as climbing (or past the crest)
export const RUT_CROSS_V = 4.8; // m/s (10.7 mph): from this speed a wall climbed across the groove throws the rider (the owner: "make 10mph be the limit before falling"); a steady 10 mph (4.47) clears it ...
export const RUT_CROSS_SIN = 0.17; // ... with the nose this far across its line (sine; 9.8 degrees) ...
export const RUT_CROSS_CLIMB = 0.06; // ... up a wall of this height (m): the grooves are 6 to 16 cm deep
export const RUT_KICK_MIN = 0.02; // m^2/s: smaller crossings are not felt
export const RUT_BAIL = 0.2; // one crossing this hard throws the rider
export const RUT_STACK = 0.32; // ... and so do kicks piling up to this
const RUT_DECAY = 2.2; // 1/s: how fast the pile goes down
const RUT_WOB = 6; // severity of the wobble per unit of kick (a 0.15 kick rocks the board and rider about 4 degrees)
const RUT_YAW = 0.5; // rad per unit of kick the nose is turned back toward the groove's line
const RUT_SCRUB = 0.5; // share of the speed lost per unit of kick
// Riding IN a groove over 15 mph is a fall (the owner: "you should not be able to ride in a rut over 15mph.
// You will wobble and hit the side and fall for sure."). While the wheel is down in a groove (`g` at least
// RUT_IN_G of the ruts' strength `r`, r over 0.3) faster than RUT_RIDE_V, `rutRide` (0..1) fills at
// RUT_RIDE_RATE + RUT_RIDE_GAIN per m/s over, eased in over the first RUT_RIDE_EASE m/s (so a throttle that
// hovers at 15 mph does not creep up on it); out of the groove or slower it drains at RUT_RIDE_DRAIN. The board
// wobbles with it (the knock's wobble, re-armed every rock, severity RUT_RIDE_WOB * rutRide: a few degrees),
// and at 1 the wheel hits the side: a wipe-out, cause 'rut' (never for `rutFalls` false: the friends).
export const RUT_RIDE_V = 15 * 0.44704; // m/s: 15 mph and under, a groove is safe at any length
export const RUT_IN_G = 0.5; // the wheel is in a groove: the inner half of its width
const RUT_RIDGE = 0.5; // share of the rate while a fast wheel is bounced up out of its groove, still in the ruts
const RUT_RIDE_RATE = 0.5; // 1/s just over RUT_RIDE_V (past the ease) ...
const RUT_RIDE_GAIN = 0.25; // ... and this much more per m/s over: 16 mph about 2 s, 20 mph about 1 s
const RUT_RIDE_EASE = 0.4; // m/s over RUT_RIDE_V across which the rate eases in from 0
const RUT_RIDE_DRAIN = 0.6; // 1/s
const RUT_RIDE_WOB = 0.6; // severity of the wobble at rutRide 1 (WOB_ROLL 0.08 rad per unit: about 3 degrees)
// On a long steep's face the rider no longer holds the slope without thinking: the unconscious hold
// (SLOPE_HOLD) is held to what a grade of 0.22 would ask, so beyond that the face pulls the board on
// unless the rider leans back and brakes (only where there are ruts, so nowhere else rides differently).
const RUT_HOLD = Math.sin(Math.atan(0.22));

// Tail drag (the owner: "Now there is a down side of these hills and that is going down them. The tail drags and make a
// scraping sound and you loose control. The rider must commit and lean forward or go down hard! It is one of the hardest
// and most fun things to do, so we will spend some time to get it right."; then "So when heading down hill and pressing
// forward, the board should tilt down slightly so it is not scraping. That is why you need to commit and go!";
// docs/features/tail-drag.md). Only a board with `tailDrag` set (main.js: the player's, while riding); off, the step is
// exactly what it was (the friends, the tests' raw boards, the section check).
// The board holds itself level (it balances against gravity, not the ground), so going DOWN a face the trailing end (the
// tail; riding switch, the nose) comes toward the dirt behind the wheel by the face's angle `theta` (the descent along the
// way of travel, over TAIL_SPAN either side of the wheel). The rider tips the board: leaning toward the way of travel
// puts the front end down by TAIL_TRIM_FWD at full lean (the trailing end comes up), braking lifts the front end by
// TAIL_TRIM_BACK at full; and momentum helps (TAIL_MOMENTUM from TAIL_MOM_V: the board runs out with the face instead of
// holding against it). The trailing end's angle toward the ground is rel = theta - trim - momentum; past TAIL_TOUCH (the
// board model's own: the tail bumper, 0.41 m behind the axle, meets flat ground with the deck tipped 20.5 degrees) it
// digs in, `dig` 0..1 over TAIL_DIG more. So the lean a face asks for rises with its steepness:
// (theta - TAIL_TOUCH - momentum) / TAIL_TRIM_FWD of full, nothing on anything gentler than about 37% for a rider who
// is not braking, and braking hard makes it about 26%.
//   * Contact that lasts TAIL_ONSET m of travel (counted at TAIL_ONSET_V at least, so a stopped board gets there too;
//     a kicker's back or a ledge's lip passes first) is a scrape: `faceScrape` 0..1 (the HUD, onTail('scrape')), and
//     `tailScrape`, the louder of it and a quick stop's slam (QS_SCRAPE): the sound, the dust, the rumble.
//   * Scraping, the dirt drags (TAIL_DRAG m/s^2 at full), the steering goes mushy (TAIL_MUSH of it gone at full) and the
//     board sways (TAIL_WOB of roll and TAIL_WOB_YAW of yaw at full load, at SW_HZ: the speed wobble's slow sway, its
//     own amplitude, never a speed wobble). Moving, a scrape dug in under TAIL_SAFE is only that (it scrapes, drags and
//     mushes; the load drains slowly, TAIL_HOLD_DRAIN): braking down a long steep at 8 mph scrapes and holds. Past it,
//     or slowing to a stop (from TAIL_SLOW_V[1] down to [0] the allowance goes, and the fill is TAIL_SLOW times more again),
//     `tailLoad` fills at TAIL_RATE per second times how far past: down an editor hill of 90% about 2.5 to 4 s
//     not committed, stopped on hill 13's plunge 1.6 s, on a long steep's face about 6.5 s (loosened 2026-12-12, the owner:
//     "Need to loosen up how long you can tail drag before falling a bit": TAIL_RATE 1 -> 0.6, TAIL_SLOW 2 -> 0.67).
//     At 1 the rider goes down hard: a wipe-out, cause 'tail'
//     (health.js: more than an ordinary fall, less than a nosedive). Clear of the dirt it drains at TAIL_DRAIN.
//   * Commit (lean toward the way of travel) and the trailing end lifts (the rider's own lean, `thrRider`: Redwood's cap
//     eases the motor near 25 mph, never the nose; full stick lifts it within half a second on hill 13): the scrape stops and the face pulls the board
//     on (the pushback and the nosedive at 32 mph downhill are the danger on the far side).
//   * A face (TAIL_FACE descent or steeper) ridden out to where it eases (under TAIL_FACE_END) after falling
//     TAIL_FACE_FALL m and more, without a fall, is onTail('clear'); a face (TAIL_FACE over TAIL_FACE_LEN) just ahead
//     (TAIL_AHEAD_T s of travel, TAIL_AHEAD m at least) with the tail not dragging yet is onTail('dropin') (once, re-armed
//     on easier ground): the moment for a shout before it drags (the owner: "the commit line is
//     someone yelling it as you start the downhill or commenting after your fall that you didn't commit"). Once a face
//     each. The voices (chatter.js steepScrape / steepCommit / steepClear / steepFall).
export const TAIL_TOUCH = 0.357; // rad: the deck tipped this far toward the trailing end puts the bumper on flat ground (measured from board.js's model)
export const TAIL_SPAN = 1.0; // m either side of the wheel the face is measured over (a rock or a roller is not a face)
export const TAIL_TRIM_FWD = 0.38; // rad the front end goes down at full lean toward the way of travel
export const TAIL_TRIM_BACK = 0.1; // rad it comes up at full lean back (braking)
export const TAIL_MOMENTUM = 0.1; // rad of clearance speed gives ...
export const TAIL_MOM_V = [3, 9]; // ... from the first speed (m/s) to all of it at the second (20 mph)
export const TAIL_DIG = 0.25; // rad past TAIL_TOUCH at which the scrape is whole (`dig` 1)
export const TAIL_ONSET = 1.2; // m of travel with the tail on the dirt before it is a scrape ...
export const TAIL_ONSET_V = 2; // ... counted at this speed at least (a stopped board: 0.6 s)
export const TAIL_DRAG = 1.6; // m/s^2 the dragging tail takes at a full scrape
export const TAIL_MUSH = 0.5; // share of the steering lost at a full scrape
export const TAIL_WOB = 0.12; // rad of roll the board sways by at full load ...
export const TAIL_WOB_YAW = 0.25; // ... and rad/s of yaw
export const TAIL_SAFE = 0.45; // moving, a scrape dug in less than this only scrapes (sound, drag, mush) and the load does not fill ...
export const TAIL_RATE = 0.6; // (was 1.0 until 2026-12-12) ... past it the load fills at this per second times how far past (of what is left to 1) ...
export const TAIL_SLOW = 0.67; // (was 2.0) ... and this many times more again stopped or rolling back, where nothing is safe ...
export const TAIL_SLOW_V = [0.5, 3]; // ... (from the first speed, m/s, to the second the allowance and the fill go from stopped to moving)
export const TAIL_DRAIN = 1.5; // 1/s the load drains at, clear ...
export const TAIL_HOLD_DRAIN = 0.3; // ... and still scraping, inside the allowance
export const TAIL_FACE = 0.33; // fall per metre that makes a face (the voices' events) ...
export const TAIL_FACE_LEN = 2.5; // ... for this many metres ridden (a kicker's back, a ledge's lip are not) ...
export const TAIL_FACE_END = 0.15; // ... and under which it has eased out
export const TAIL_FACE_FALL = 1.5; // m a face must fall to count
export const TAIL_AHEAD = 2; // m: a face this far ahead at least ...
export const TAIL_AHEAD_T = 0.8; // ... or this many seconds of travel is the drop-in (onTail('dropin'), the commit shout)
export const TAIL_SHOW = [0.15, 0.25]; // the board is seen on the face's terms (level, tail on the dirt) from the first fall per metre to all at the second
const TAIL_BACK = 10; // m of trail above a face's top that a rider who fell on it starts again
// Turning with the tail down (the owner, 2026-12-10: "when your tail is dragging you should not be able to turn.  if you
// try a little it just won't turn and if you try a little harder then you will bail"). Only with `tailDrag`. A face's
// scrape and, since the owner's answer of 2026-12-12 ("Should the quick-stop slam lock steering? - Yes"), the quick
// stop's slam too (`slamLive`: the slam down past QS_LOCK while it still rolls over QS_END; a quick stop held at a
// standstill locks nothing): the slam never falls by itself, only a rider who steers hard against it does (the same
// strain, cause 'tail', `tailTurnSlam` true for the HUD). The lock comes on exactly with the scrape
// (`_tail`'s `live`: TAIL_ONSET of contact; or the slam) and lets go TAIL_TURN_HOLD after it ends (no flicker); while it is on the
// board's steer is taken as none (`steerEff` 0: no yaw from the stick, lowTurn included; the bank's pull, a rut's walls
// and the sway still act), then the stick comes back over TAIL_TURN_BACK. The stick (|input.steer|, after the stick's
// curve: at Normal 0.35 is about half the stick's travel, 0.6 about three quarters) inside the free band does nothing
// else; past it a strain fills, at TAIL_TURN_BAIL in TAIL_TURN_TIME (twice as fast at most), after TAIL_TURN_GRACE of
// lock (a rider already carving as it bites gets that long to let go); at 1 a fall, cause 'tail' (`tailTurnFall` true:
// health, the restart above the face, the voices are a tail fall's). Back inside the band it drains. Commit and the
// scrape stops: turning returns. Pushing the throttle stick forward (TAIL_TURN_COMMIT) is committing: the lock holds, the
// strain does not fill (2026-12-12: "tail dragging and then just falling"). `tailTurnTry` (s left) is the HUD's "commit to turn" hint.
export const TAIL_TURN_FREE = 0.35; // |steer| a light scrape ignores without consequence ...
export const TAIL_TURN_FREE_MIN = 0.25; // ... narrowing to this at a full scrape (faceScrape 1)
export const TAIL_TURN_BAIL = 0.6; // |steer| that throws the rider in TAIL_TURN_TIME
export const TAIL_TURN_TIME = 0.4; // (was 0.25 until 2026-12-12) s (sim) at TAIL_TURN_BAIL; between the band and it, proportionally longer
export const TAIL_TURN_GRACE = 0.3; // (was 0.15) s of lock before a try strains at all
export const TAIL_TURN_DRAIN = 4; // 1/s the strain drains at, back inside the band or unlocked
export const TAIL_TURN_HOLD = 0.2; // s the lock outlasts the scrape
export const TAIL_TURN_BACK = 10; // 1/s the steering eases back in at after the lock (damped)
export const TAIL_TURN_COMMIT = [0.15, 0.45]; // the throttle stick toward the way of travel (raw, Redwood's too): from the first a try strains less, from the second (half a stick) not at all (committing: the lock still holds the turn, it just does not throw)
export const QS_LOCK = 0.5; // the quick stop's slam (qsSlam) down this far locks the turn as a dragging tail does (TAIL_TURN_*)
const TAIL_TURN_TRY = 0.12; // |steer| that counts as trying (the hint) ...
const TAIL_TURN_HINT = 1.5; // ... which stays this long after the last try

const _g = { h: 0, d: 0, s: 0, q: 0, b: 0, r: 0, g: 0, deck: null };
const _side = {}; // sideTrailAt's (respawn)
const _bs = { h: 0, d: 0, s: 0, q: 0, b: 0, r: 0, g: 0, deck: null, under: 0 };
/** The riding surface at (x, z) with any skills feature's timber left out: the ground beside it. */
function besideH(x, z) {
  const y = surfaceHeight(x, z, _bs);
  return _bs.deck ? _bs.under : y;
}
const _hit = { nx: 0, nz: 0, depth: 0 };
const _bh = { nx: 0, nz: 0, depth: 0 }; // (the body pass: one part against one collider ...)
const _bodyBest = { nx: 0, nz: 0, depth: 0, kind: '', part: '' }; // (... and the deepest of them)
const _body = BODY_PARTS.map((p) => ({ name: p.name, off: 0, h: 0, r: p.r }));
const _ob = { ob: null };
const _water = { level: 0, depth: 0 };
const _sp = { w: 0, c: 0, rw: 0.8, island: 0 };
const _slab = { ob: null };
const _adv = { h: 0, d: 0, s: 0, q: 0, b: 0, deck: null, under: 0 };
const _wall = { nx: 0, nz: 0 };
const _loc = { u: 0, w: 0 }; // (_sideInto)
const _rail = { nx: 0, nz: 0, depth: 0, x: 0, z: 0 }; // (railCollide's result, and the move it pushes)
const _near = { nx: 0, nz: 0, depth: 0 };
const _nearBest = { nx: 0, nz: 0, depth: 0 };

/** Steering input that turns the board toward a heading `yawError` radians away. */
/** The stick's steer after a board's `gain` (BoardSim.steerGain): `gain` of Skyline's near the centre, rising to the whole of it at full lock, so the tightest bend is still there. gain 1 returns `s` exactly. */
export const steerShape = (s, gain) => s * (gain + (1 - gain) * s * s);
export const steerToward = (yawError) => clamp(-yawError * 2.6, -1, 1);

// --- Riding the trail with nobody at the controls: the menu backdrop's autopilot, the test
// rides (tests/helpers.mjs) and the friends (buddy.js) all follow the trail with these two.
// Everything is in metres of trail (trailAhead), never in trail parameter: on a mountain's
// switchbacks a metre of the parameter is up to 3.5 metres of trail.
const AIM_MIN = 1.6; // m: the shortest look-ahead
const AIM_BEND = 0.32; // look no further than this fraction of the radius of the bend ahead (aiming further cuts it)
const AIM_LANE = 0.2; // ... and of a slow area's lane (world/slowplan.js laneBend: a boulder garden's weave turns the other way within a few metres)
const BEND_LOOK = 7; // m of trail ahead searched for the tightest bend, for the look-ahead
const BEND_SEARCH = 40; // m of trail ahead searched for bends to slow for
const BEND_TIGHT = 15; // m: bends this wide and wider (all of the ordinary trail's) are not slowed for
const BEND_BRAKE = 1.4; // m/s^2 of easy braking planned for, coming up to one
/** Lateral acceleration (m/s^2) a bend of radius R is ridden at: gently in a hairpin, rising to near 12 m/s at BEND_TIGHT. */
const bendGrip = (R) => 2.9 + 6.5 * smoothstep(9, BEND_TIGHT, R);

/**
 * How far ahead along the trail (m) to aim, riding at speed v from parameter s: further the
 * faster, but never so far that the line cuts the inside of a tight bend just ahead.
 */
export function trailAim(s, v) {
  let want = 3.5 + Math.abs(v) * 0.75;
  // (a boulder garden's corridor or a split's fork weaves like a bend: world/slowplan.js laneBend)
  const kl = laneBend(s);
  if (kl > 0) want = Math.max(AIM_MIN, Math.min(want, AIM_LANE / kl));
  const b = bendsAhead(s);
  if (!b) return want;
  // (in the ordinary trail's bends, 15 m and wider, the look-ahead is never cut: a short one weaves at speed)
  const k = Math.max(b.near, 1e-6);
  const fade = 1 - smoothstep(9, BEND_TIGHT, 1 / k);
  return fade > 0 ? Math.max(AIM_MIN, Math.min(want, AIM_BEND / k / fade)) : want;
}

/**
 * Where across the tread to put the aim point (m, + toward +x, as nearestTrail's d) so that
 * steering at it holds the centre line through a bend. Turning toward a point on the line
 * `aim` metres ahead (steerToward) settles on a circle inside the bend: the heading error that
 * holds the turn is smaller than the angle a chord of the bend makes. Moving the point outward
 * by kappa * (aim^2 / 2 - v * aim / gain) takes that back; at 4 m/s in a 16 m bend it is 0.9 m.
 * (s: the rider's trail parameter, aimS: the aim point's, aim: metres of trail between them.)
 */
export function aimOffset(s, aimS, v, aim) {
  const speed = Math.max(Math.abs(v), 0.5);
  const gain = 2.6 * Math.min(PIVOT_RATE, A_LAT_TRAIL / speed); // yaw rate per radian of heading error (steerToward, step)
  const kappa = 0.5 * (signedCurvature(s) + signedCurvature(aimS));
  return clamp(-kappa * (0.5 * aim * aim - (speed * aim) / gain), -1.5, 1.5);
}
/**
 * aimOffset for a lane that is not the centre line (world/slowplan.js trailLane: a boulder garden's
 * corridor, one path of a split): the lane's offset at the aim point, moved outward by the lane's own
 * curvature the way aimOffset moves it for the trail's, so the board holds the lane through the weave
 * instead of cutting it. Add it to aimOffset (the trail's bends). `pick` chooses a split's path.
 */
export function laneOffset(s, aimS, v, aim, pick = 1) {
  const lane = trailLane(aimS, pick);
  const z0 = trailLane(s, pick);
  if (lane === 0 && z0 === 0) return 0;
  const speed = Math.max(Math.abs(v), 0.5);
  const gain = 2.6 * Math.min(PIVOT_RATE, A_LAT_TRAIL / speed);
  const curv = (q) => trailLane(trailAhead(q, 1), pick) - 2 * trailLane(q, pick) + trailLane(trailAhead(q, -1), pick); // (per metre of trail, squared)
  const kappa = 0.5 * (curv(s) + curv(aimS));
  return lane + clamp(-kappa * (0.5 * aim * aim - (speed * aim) / gain), -1, 1);
}
function signedCurvature(s) {
  const dx = trailDX(s);
  return (trailDX(s + 0.1) - trailDX(s - 0.1)) / 0.2 / Math.pow(1 + dx * dx, 1.5);
}

/**
 * The fastest a rider who means to stay on the tread goes at trail parameter s: slow enough
 * to take every bend in the next BEND_SEARCH metres, braking gently for each in time.
 * Infinity on ordinary trail (no bend there is tighter than 15 m); a mountain's hairpins bring
 * it down to about 4.5 m/s.
 */
export function trailSpeed(s) {
  return Math.min(bendSpeed(s), steepSpeed(s), rutSpeed(s), slowSpeed(s));
}
/** What the bends in the next 40 m alone allow at s (trailSpeed without the slow places): how a person riding through holds speed (tests/passersby-harness.mjs `hold`). */
export function bendSpeed(s) {
  const b = bendsAhead(s);
  return b ? b.limit : Infinity;
}
/** The fastest a follower goes at s for the ford, boulder garden or split ahead (world/slowplan.js); Infinity where there is none. */
export function slowSpeed(s) {
  const z = slowAhead(s, RUT_SEARCH);
  if (!z) return Infinity;
  const v = z.kind === 'ford' ? V_FORD : z.kind === 'boulders' ? V_BOULDER : V_SPLIT;
  const dist = s < z.a ? trailLength(s, z.a) - 1 : 0;
  return Math.sqrt(v * v + 2 * STEEP_BRAKE * Math.max(0, dist));
}

// --- Ruts (land.js rutAhead: a rut section, a long steep's face and run-out): followers slow through them.
export const V_RUT = 3.2; // m/s through ruts: under RUT_SAFE, so a crossing never kicks
const RUT_SEARCH = 40; // m of trail parameter ahead that ruts are braked for
/** The fastest a rider who means to ride the ruts ahead smoothly goes at trail parameter s: V_RUT in them, more the further back; Infinity where there are none. */
export function rutSpeed(s) {
  const d = rutAhead(s, RUT_SEARCH);
  if (!d) return Infinity;
  const dist = s < d.s ? trailLength(s, d.s) - 1 : 0;
  return Math.sqrt(V_RUT * V_RUT + 2 * STEEP_BRAKE * Math.max(0, dist));
}

// --- Steep drops (land.js trailSteepDrops): followers roll them, they do not fly them.
export const V_ROLL = 3.2; // m/s over the lip of a steep drop and down its face (the wheel stays on the ground under about 6)
export const V_HILL = 5.4; // m/s (12 mph) over the crest of a grand hill (land.js, kind 'hill') and all the way down its face
const STEEP_BRAKE = 1.6; // m/s^2 planned for, coming up to the lip
const STEEP_SEARCH = 60; // m of trail parameter ahead that a lip is braked for (12 m/s down to V_ROLL takes 42 m)
/**
 * The fastest a rider who means to roll the steep drop ahead goes at trail parameter s: V_ROLL
 * from a metre and a half before the lip to the bottom of the face, more the further back.
 * Infinity wherever no steep drop is near, so the rest of the trail rides exactly as before.
 */
export function steepSpeed(s) {
  const d = steepAhead(s, STEEP_SEARCH);
  if (!d || s > d.end) return Infinity;
  const dist = s < d.s ? trailLength(s, d.s) - 1.5 : 0;
  const v = d.kind === 'hill' ? V_HILL : V_ROLL;
  return Math.sqrt(v * v + 2 * STEEP_BRAKE * Math.max(0, dist));
}

/**
 * Where a rider who fell to a tail drag starts again: back along the trail from s against `dir` (+1: they were riding
 * toward +s) while the trail there still falls toward `dir` steeper than TAIL_FACE_END, then TAIL_BACK more (at most
 * 300 m back). The trail parameter.
 */
export function faceTop(s, dir) {
  const fallAt = (q) => {
    const a = trailAhead(q, -TAIL_SPAN);
    const b = trailAhead(q, TAIL_SPAN);
    return (dir * (surfaceHeight(trailX(a), a) - surfaceHeight(trailX(b), b))) / (2 * TAIL_SPAN);
  };
  let q = s;
  let m = 0;
  // (down in the run-out already: look back up to 40 m for the face first)
  while (m < 40 && fallAt(q) <= TAIL_FACE_END) (q = trailAhead(q, -dir)), m++;
  if (m >= 40) return s;
  for (m = 0; m < 300 && fallAt(q) > TAIL_FACE_END; m += 1) q = trailAhead(q, -dir);
  return trailAhead(q, -dir * TAIL_BACK);
}

// What the bends ahead of s ask for, walked once per 0.1 m of s and kept: three riders query
// nearly the same s every step, and on a switchback a rider covers 0.1 m of s in a dozen steps.
const _bends = new Map();
function bendsAhead(s) {
  if (wanderOnly(s, s + BEND_SEARCH)) return null;
  const q = Math.round(s * 10);
  let b = _bends.get(q);
  if (b) return b;
  b = { near: 0, limit: Infinity };
  let t = q / 10;
  let dx = trailDX(t);
  let h = Math.atan(dx);
  for (let d = 0; d < BEND_SEARCH; d += 1) {
    t += 1 / Math.sqrt(1 + dx * dx);
    dx = trailDX(t);
    const h1 = Math.atan(dx); // (the trail is x = f(z): it never turns past square to z, so no wrap)
    const k = Math.abs(h1 - h); // curvature of this metre
    h = h1;
    if (d < BEND_LOOK) b.near = Math.max(b.near, k);
    if (k > 1 / BEND_TIGHT) b.limit = Math.min(b.limit, Math.sqrt(bendGrip(1 / k) / k + 2 * BEND_BRAKE * d));
  }
  if (_bends.size > 4096) _bends.clear();
  _bends.set(q, b);
  return b;
}

/**
 * Where the rider's body is (see "Body" in the header), from the sim state as rider.js poses it: fills
 * `out` (one per BODY_PARTS) with off (m toward board +X, the lean's side), h (m over the board's y)
 * and r. The crouch is the pose's own target (rider.js loadTarget); the stance's small terms (the hips
 * over the toes, the forward bend: under 0.1 m and opposite) are left out, so goofy is the same.
 */
export function bodyPoints(sim, out = BODY_PARTS.map((p) => ({ name: p.name, off: 0, h: 0, r: p.r }))) {
  const lean = sim.lean + (sim.wobbleRoll || 0);
  const crouch = clamp(0.07 + Math.min(0.06, Math.abs(sim.v) * 0.007) + Math.abs(sim.lean) * 0.22 + sim.landing * 0.2 + (sim.grounded ? 0 : -0.05) + Math.abs(sim.thr) * 0.03 + sim.tuck * 0.15 + Math.max(sim.preload, (sim.absorb || 0) * 0.8) * 0.2, 0, 0.36);
  const legs = BODY_LEGS - BODY_CROUCH * crouch;
  const px = Math.sin(lean) * legs + lean * 0.06;
  const py = Math.cos(lean) * legs;
  const sx = Math.sin(lean * SPINE_LEAN);
  const sy = Math.cos(lean * SPINE_LEAN);
  for (let i = 0; i < BODY_PARTS.length; i++) {
    const p = BODY_PARTS[i];
    const o = out[i];
    o.off = px * p.leg + sx * p.spine;
    o.h = PAD_TOP + (py - PAD_TOP) * p.leg + sy * p.spine;
    o.r = p.r;
  }
  return out;
}

export class BoardSim {
  /**
   * @param colliders objects with collide(x, z, radius, out) and a `kind` (crash cause)
   * @param s trail parameter to start at
   */
  constructor(colliders = [], s = 0) {
    this.colliders = colliders;
    this.slope = 0; // ground slope along heading (rad)
    this.accel = 0; // last longitudinal acceleration (m/s^2)
    this.traction = 0;
    this.latAccel = 0;
    this.yawRate = 0;
    this.onTrail = 1; // 0..1
    this.rough = 0; // 0..1 surface roughness felt by the rider
    this.brush = 0; // m into a brush run's bushes (world/brushplan.js)
    this.brushRun = 0; // 0..1: how whole the brush run here is
    this.island = 0; // 0..1: how far onto a split's island the wheel is (world/slowplan.js)
    this.wet = 0; // 1 while the wheel is in water (a ford's gravel)
    this.wheelAngle = 0;
    this.distance = 0;
    this.battery = 1;
    this.crashCause = '';
    this.onCrash = null; // (cause, speedAtImpact)
    this.obstacles = true; // false = a swept trail (the motor tests ride one)
    this.pumping = true; // false = a rider who does not pump the rollers (for measuring what it gives)
    this.onLand = null; // (impactSpeed)
    this.onBonk = null; // (obstacle height): rode over a rock or root without jumping
    this.onBump = null; // (closing speed, collider kind): bounced off a trunk or log below CRASH_TREE, a boulder below CRASH_ROCK (kind 'rail': scraped a bridge rail; 'rider': pileup.js, a bump into another rider)
    this.railHits = 0; // times the board has met a long bridge's rail (scrapes and falls)
    this.railV = 0; // m/s across the rail the last time
    this.railSide = 0; // +1: the deck lay toward board +X from the rail last met (rider.js throws the body that way)
    this.onPop = null; // (upward speed, bonk quality 0..1, preload 0..1): a jump left the ground
    this.onBoost = null; // (bonk quality): a bonk got the forward-stick boost
    this.consequence = true; // false: knocks as before 2026-11-30, no wobble, no speed wobble, no near misses (see the header)
    // sim seconds per second of wall time (main.js sets the player's to its speed scale, physics.js SPEED_SCALE; 1: every
    // window below as written). What the rider times by hand or watches keeps its wall-clock length whatever the world's
    // pace: the preload (PRELOAD_TAP, PRELOAD_TIME), the bonk, lip, boost and pull-back windows (JUMP_EARLY, BONK_LATE,
    // LIP_LATE, BOOST_WINDOW, LAND_PULL_BEFORE / AFTER), the nosedive's build and drain (NOSE_RATE), the knock's and the
    // speed wobble's sway and timing (WOB_HZ, WOB_TAU, SW_HZ, SW_HOLD, SW_GROW, SW_TAU: the owner, "the wobble is to fast
    // back and forth"), the landing crouch and NEAR_COOL. Times are multiplied by it, rates divided.
    this.clock = 1;
    // The body's own clock in the air (the same number; main.js sets it on the player's board AND the friends', whose
    // `clock` stays 1). The owner, of the world played 1.25 times faster: "And then the physics for everything should feel
    // right." A board in the air flies on the wall clock: the height above the hill it is on, the hang time and the
    // landing are the ones of pace 1, over ground that goes by `pace` times as fast, so a jump carries `pace` times as far
    // (_advance, _takeoff; air steering too). On the ground everything is the world's, untouched: the board's path, its
    // speeds, its acceleration and braking per metre, how many metres the stick takes to be answered. 1: all as written.
    // docs/features/speed.md "Feel pass".
    this.pace = 1;
    this.wobbleFalls = true; // false: never a speed wobble (the friends; Redwood: "No rock wobble on redwood.")
    this.quickStop = false; // true: a quick stop is wanted (stepoff.js `braking`, set by main.js each frame; QS_* below)
    this.steerGain = 1; // the stick's steer response near the centre (steerShape; controls.js REDWOOD_STEER: Redwood turns less per deflection); 1: Skyline, the friends, bit for bit
    this.vCap = null; // m/s: Redwood's top speed (REDWOOD_MAX, set by controls.js applyControls); null: none (Skyline, the friends)
    this.slowFalls = true; // false: a slow area taken over SLOW_CRASH is no fall (the friends, who take them slowly anyway)
    this.sideFalls = true; // false: onto a skills feature's timber from the side is never a bail (SIDE_CRASH; the friends, who ride round)
    this.dropFalls = false; // true: off a skills feature's timber without a jump is a fall (DROP_FALL_H; main.js: the player, riding)
    this.onWobble = null; // ('start' | 'saved'): a speed wobble began, or the rider saved it
    this.onNearMiss = null; // (speed, side +1 left / -1 right of the way of travel, dirX, dirZ toward the solid)
    this.nearCool = 0; // s until the next near miss may fire
    this.onStick = null; // (impactSpeed): a landing that would have crashed was saved by pulling back (LAND_PULL)
    this.onRut = null; // (kick): a rut crossing rocked the board (see "Ruts")
    this.rutFalls = true; // false: rut crossings rock this board but never throw its rider (the friends)
    this.onRutWobble = null; // (rutRide 0..1): riding in a groove over 15 mph rocked the board again (see RUT_RIDE_V)
    this.bodyCollide = true; // false: only the board's footprint meets solids, as before (see "Body")
    this.bodyHits = 0; // falls the rider's body caused (see "Body") ...
    this.bodyBumps = 0; // ... and bumps (the body touched a solid slower than BODY_CRASH)
    this.lowTurn = false; // true: under 10 mph the ground yaw rate is scaled by lowTurn(speed) (main.js: the player's board); false: friends, bit for bit
    this.tailDrag = false; // true: the trailing end drags on a steep descent (see "Tail drag"; main.js: the player's, while riding)
    this.preloadHop = PRELOAD_HOP; // true: a preloaded release on plain ground hops (the old ollie); false: the rider stands up (PRELOAD_HOP)
    this.jumpBuffer = 0; // s: a tap in the air this long before touchdown hops on landing (JUMP_BUFFER; 0: off, the friends)
    this.coyote = 0; // s: a tap pressed this long after rolling off a lip still hops (COYOTE; 0: off, the friends)
    this.bodyVarial = false; // true: the Trick button (trick()) does a body varial (see the header; main.js: the player in Skyline)
    this.onVarial = null; // ('start' | 'land'): a varial began, the rider landed it (stance flipped)
    this.onTail = null; // ('dropin' | 'scrape' | 'clear'): see "Tail drag"
    this.reset(s);
  }

  /**
   * Stand the board on the trail at parameter s, stationary and upright; or, with `at` ({ x, z, yaw }), there in
   * the world instead (the tutorial's field, which has no trail: tutorial.js tutorialAt).
   */
  reset(s, at = null) {
    this.bodyHit = false; // the last fall was the body's (see "Body"; rider.js startFall)
    // on the trail's centre line, or in a boulder garden's corridor / on a split's path (world/slowplan.js trailLane)
    const lane = trailLane(s);
    const ldx = trailDX(s);
    const linv = 1 / Math.sqrt(1 + ldx * ldx);
    this.x = at ? at.x : trailX(s) + linv * lane;
    this.z = at ? at.z : s - ldx * linv * lane;
    this.y = surfaceHeight(this.x, this.z, _g);
    // free-fall body tracked alongside the ground (see _advance)
    this.fy = this.groundY = this.y;
    this.fvy = 0;
    this.yaw = at ? at.yaw : trailHeading(s);
    this.steer0 = 0; // the steer held as the wheel left the ground: the carve that carries on in the air
    this.moveYaw = this.yaw; // the way the board travels over the ground: the nose's on the ground, its own in the air
    this.slip = 0; // rad: the slip angle of the last touchdown (|nose - way of travel|)
    this.v = 0; // signed speed along the nose (m/s)
    this.vy = 0;
    this.travelSign = 1;
    this.grounded = true;
    this.airTime = 0;
    this.thr = 0; // smoothed fore/aft lean -1..1
    this.thrRider = 0; // the same lean before Redwood's cap (vCap): what the rider's body does with the board's nose (the tail's trim reads it; without a cap it is thr exactly)
    this.steer = 0; // smoothed side lean -1..1
    this.lean = 0; // body roll into the turn (rad)
    this.pitch = 0; // board pitch, + = nose up (rad)
    this.cross = 0; // tangent of the surface's cross slope, + where it rises toward board +X (smoothed)
    this.bank = 0; // ...as an angle (rad): what the board sits on
    this.pump = 0; // m/s^2 the rider is getting from pumping right now
    this.rut = 0; // 0..1: how far down into a rut the wheel is (land.js "Long steeps")
    this.rutH = _g.r > 0 ? _g.rh : 0; // m: the ruts' height under the wheel last step (from the spot it starts on: a respawn in ruts is no climb)
    this.rutUp = false; // the wheel is climbing over a ridge: since rutBase, up to rutPeak, at most rutVa across the groove's line
    this.rutBase = this.rutPeak = this.rutVa = 0;
    this.rutSp = this.rutSin = 0; // ...the fastest it went and the widest the nose was across the groove's line (sine) on the way up
    this.rutSide = 0; // +1: crossing toward board +X (the side the rider is rocked toward)
    this.rutTurn = 0; // the sign of the nose's angle off the groove's line, during that climb
    this.rutStress = 0; // kicks piling up (RUT_STACK), fading at RUT_DECAY
    this.rutKick = 0; // the last kick's size (kept for a debugging look: nothing reads it now)
    this.rutRide = 0; // 0..1: in a groove over 15 mph, how near the wheel is to hitting its side (RUT_RIDE_V)
    this.rutGroove = false; // the last 'rut' fall was that one (the HUD's words)
    this.inRuts = false; // the wheel is in ruts (the HUD's warning)
    this.deck = null; // the skills feature whose timber the wheel is on (world/skillplan.js), or null
    this.under = null; // ...as of the last move (_advance)
    this.dropAge = -1; // s since the wheel went off the timber without a jump (DROP_FALL_H); -1: nothing pending
    this.pushback = 0; // 0..1
    this.overload = 0; // 0..1 -> nosedive at 1
    this.grade = 0; // smoothed grade along the way of travel (+ climbing), what the nosedive speed reads
    this.noseV = V_NOSE; // the nosedive speed on that grade (m/s)
    this.beep = false; // over pushback speed (or deep in duty pushback): the board's one beep is due on the rising edge
    this.haptic = 0; // 0..1 the haptic buzz: from V_BUZZ over BUZZ_RAMP (3 mph), or as overload builds
    this.landing = 0; // decaying landing impulse for animation / camera
    this.crashed = false;
    // jumping and obstacles (see the header)
    this.bump = 0; // height of the rock / root under the wheel right now
    this.jumpHeld = false;
    this.jumpWait = 0; // > 0 while a press is waiting for the obstacle just ahead
    this.lipWait = 0; // > 0 while a preloaded release on plain ground waits to see if the wheel rolls off a lip (PRELOAD_HOP)
    this.lipCharge = 0; // ... and the charge it keeps for that
    this.stoodUp = 0; // preloaded releases that stood the rider up instead of hopping (PRELOAD_HOP), for tests and tools
    this.contactAge = Infinity; // s since the wheel last met an obstacle
    this.contactH = 0; // ... and how tall it was
    this.tuck = 0; // 1 right after a jump, back to 0 on landing (rider pose)
    this.lastPop = 0; // bonk quality 0..1 of the jump in progress (0 = plain hop)
    this.jumpHold = 0; // s the jump button has been held on the ground
    this.preload = 0; // 0..1 the charge of the held button (rider pose; kept while a release waits for its rock)
    this.charge = 0; // the preload the waiting release was let go with
    this.lastCharge = 0; // ... and that of the jump in progress
    this.fwdAge = Infinity; // s since the throttle stick was last pushed forward (input.kick)
    this.releaseAge = Infinity; // s since the button was let go
    this.boostArm = false; // the stick was forward within BOOST_WINDOW of that release
    this.boostDue = 0; // bonk quality of a pop still waiting (up to BOOST_WINDOW) for the push
    this.boosted = false; // the jump in progress got the boost
    this.lastUp = 0; // m/s the jump in progress gave (hop, bonk, boost), within UP_MAX
    this.ready = 0; // 0..1: how ready the legs are for this flight's landing (a preloaded or boosted bonk); LAND_READY
    // game feel (see the header): the current press, and a tap in the air waiting for touchdown
    this.pressAge = 0; // s the button has been held since it went down
    this.pressAir = false; // that press went down in the air
    this.pressCoyote = false; // ... within `coyote` of rolling off a lip (no jump yet this flight)
    this.bufferAge = Infinity; // s since a buffered tap in the air was let go (Infinity: none waiting)
    this.buffered = 0; // hops the jump buffer has given (tests)
    // the body varial (see the header): all at rest unless `bodyVarial`
    this.stance = 1; // +1 facing the nose, -1 switch stance (see Conventions)
    this.varial = 0; // 0..1 through the spin (0: none; rider.js)
    this.varialT = 0; // s of spin left
    this.varialGrace = 0; // s left to reverse the stick after landing one
    this.varialDue = false; // the grace is over: judge the lean on the ground
    this.trickDue = false; // the Trick button was pressed (trick()): the next step starts the varial
    this.varials = 0; // varials landed (tests)
    this.tricks = 0; // Trick presses that hopped off the ground (tests)
    // consequence (see the header)
    this.wobbleRoll = 0; // rad of roll the board and rider rock by right now (the pose reads it; the camera does not)
    this.wob = 0; // severity of the knock's wobble ...
    this.wobT = Infinity; // ... s since it began ...
    this.wobSign = 1; // ... and which way it rocked first
    this.swA = 0; // rad: the speed wobble's amplitude (0: none)
    this.swT = 0; // s since it began
    this.swSaved = false; // the rider has eased off: it only dies away now
    this.swSign = 1;
    this.speedWobble = 0; // 0..1: how near the speed wobble is to throwing the rider (0 once saved)
    this.nearArmed = false; // a solid in range was ahead: it passing abeam is a near miss
    this.pullAmt = 0; // the deepest pull back on the throttle stick (0..1) within LAND_PULL_BEFORE, and ...
    this.pullAge = Infinity; // ... how long ago it was
    this.landWait = null; // a landing over its limit still waiting out LAND_PULL_AFTER for a pull: {impact, limit, age}
    this.absorb = 0; // 1..0 after a stuck landing: the crouch that absorbed it (rider pose)
    // tail drag (see "Tail drag"; all 0 unless `tailDrag`)
    this.tailGrade = 0; // fall per metre along the way of travel over TAIL_SPAN (+ going down)
    this.tailRel = 0; // rad: the trailing end's angle toward the ground (past TAIL_TOUCH it digs in)
    this.tailNeed = 0; // the lean toward the way of travel this face asks for (0..1+; for the HUD and the tests)
    this.tailOn = 0; // m of travel the tail has been on the dirt
    this.faceScrape = 0; // 0..1: a steep face's scrape (the HUD's line, the voices) ...
    this.qsSlam = 0; // 0..1: the quick stop's tail slammed down (see QS_SCRAPE; drawn by main.js poseBoard) ...
    this.tailScrape = 0; // 0..1: ... and either one's scrape, the louder (sound, dust, rumble)
    this.tailLoad = 0; // 0..1: at 1 the rider goes down
    this.tailT = 0; // s of the sway's phase
    this.tailSteep = 0; // m ridden on TAIL_FACE or steeper, without a break
    this.tailFace = false; // on a face (TAIL_FACE for TAIL_FACE_LEN) ...
    this.tailFaceTop = 0; // ... which began at this height ...
    this.tailFaceSaid = 0; // ... bits: 1 scrape said
    this.tailDropSaid = false; // the drop-in (onTail('dropin')) was raised for the face being ridden or just ahead
    this.tailLive = false; // the face's scrape is on (past TAIL_ONSET): the turn lock's own onset
    this.tailTurnLock = 0; // s: the turn lock (TAIL_TURN_HOLD while the scrape is on, counting down after)
    this.tailTurnAge = 0; // s the lock has been on
    this.tailTurnStrain = 0; // 0..1: steering against the lock; at 1 a fall
    this.tailTurnGate = 1; // 0..1: how much of the stick turns the board (0 locked, easing back to exactly 1)
    this.tailTurnTry = 0; // s left of the HUD's hint (the rider steered while the tail dragged)
    this.tailTurnFall = false; // the last 'tail' fall came from turning against the lock
    this.slamLive = false; // the quick stop's slam is down and rolling: it locks the turn too (QS_LOCK)
    this.tailTurnSlam = false; // the lock (and a fall from it) is the slam's, not a face's (the HUD's words)
    this.measureGrade();
  }

  /** The grade (rise per metre) along the way of travel under the wheel, over NOSE_SPAN either side. */
  _gradeHere() {
    const sn = Math.sin(this.yaw);
    const cs = Math.cos(this.yaw);
    const gF = surfaceHeight(this.x + sn * NOSE_SPAN, this.z + cs * NOSE_SPAN);
    const gB = surfaceHeight(this.x - sn * NOSE_SPAN, this.z - cs * NOSE_SPAN);
    return (this.travelSign * (gF - gB)) / (2 * NOSE_SPAN);
  }

  /** Set the smoothed grade (and so the nosedive speed) to the ground under the board now: reset does, and so may a test that turns the board round. */
  measureGrade() {
    this.grade = this._gradeHere();
    this.noseV = noseSpeed(this.grade);
  }

  /** Respawn on the trail next to wherever the rider ended up. */
  respawn() {
    nearestTrail(this.x, this.z, _g);
    // a fall on a side trail (world/sidetrailplan.js) starts again on it, facing the way it was being ridden: not on a main leg 50 m away
    let st = Math.abs(_g.d) > 3 ? sideTrailAt(this.x, this.z, 4, _side) : null;
    let up = st && Math.cos(this.moveYaw - st.yaw) * this.travelSign >= 0;
    if (!st && Math.abs(_g.d) > 3) {
      // (... and a fall in a destination's clearing, off the line: on the line where it passes the clearing, facing on down it)
      const q = sceneAt(this.x, this.z, 1.6);
      if (q) {
        st = sideTrailAt(q.lx, q.lz, 4, _side);
        up = st && st.trail.down > 0;
      }
    }
    if (st) {
      this.reset(_g.s, sideRestart(st, up, _side)); // (off a ledge and any pitch the tail would drag on, back the way it came)
      return;
    }
    // (a fall in a slow area starts again SLOW_BACK of trail before it, not in it: from a standstill
    // a rider holding 15 or 20 mph would run up past SLOW_CRASH in it and fall again, and again)
    const z = slowAhead(_g.s, 0);
    let s = z && _g.s > z.a - SLOW_BACK && _g.s < z.b ? trailAhead(z.a, -SLOW_BACK) : _g.s;
    // (a tail drag's fall starts again above the face, not on it: stood still on the face the tail drags at once)
    if (this.crashed && this.crashCause === 'tail' && !this.tailTurnSlam) s = faceTop( // (a quick stop's slam turned against is no face's fall: where it happened)
      s, Math.cos(this.yaw - trailHeading(s)) * this.travelSign >= 0 ? 1 : -1);
    this.reset(s);
  }

  /** Rut crossings (see "Ruts" at the top): called on the ground every step, after the steering. */
  _ruts(dt, speed) {
    this.rutStress *= Math.exp(-RUT_DECAY * dt);
    this.inRuts = _g.r > 0.3;
    this._rutRide(dt, speed);
    if (this.crashed) return;
    const rh = _g.r > 0 ? _g.rh : 0;
    const rate = (rh - this.rutH) / dt;
    this.rutH = rh;
    if (_g.r <= 0) {
      // (thrown clear across the strip off a wall: the climb ends where the ruts do)
      if (this.rutUp && this._rutCrossed()) {
        this.rutUp = false;
        this.rutKick = Math.max(this.rutKick, RUT_BAIL);
        this.crash('rut');
        return;
      }
      this.rutUp = false;
      return;
    }
    if (rate > RUT_CLIMB && !this.rutUp) {
      this.rutUp = true;
      this.rutBase = rh - rate * dt;
      this.rutPeak = rh;
      this.rutVa = 0;
      this.rutSp = this.rutSin = 0;
    }
    if (!this.rutUp) return;
    this.rutPeak = Math.max(this.rutPeak, rh);
    // the nose's angle off the groove's line (either way along it: riding switch is the same)
    let e = wrapAngle(this.yaw - trailHeading(_g.s) - _g.ra);
    if (e > Math.PI / 2) e -= Math.PI;
    else if (e < -Math.PI / 2) e += Math.PI;
    const va = Math.abs(this.v * Math.sin(e));
    this.rutSp = Math.max(this.rutSp, Math.abs(this.v));
    this.rutSin = Math.max(this.rutSin, Math.abs(Math.sin(e)));
    if (va >= this.rutVa) {
      this.rutVa = va;
      this.rutTurn = Math.sign(e);
      this.rutSide = Math.sign(e) * (this.v >= 0 ? 1 : -1); // (moving toward the left of the line: board +X)
    }
    if (rate >= -RUT_CLIMB) return;
    // past the crest: score the crossing
    this.rutUp = false;
    const kick = this.rutVa * (this.rutPeak - this.rutBase) * smoothstep(RUT_SAFE, RUT_HARD, speed);
    const crossed = this._rutCrossed();
    if (kick < RUT_KICK_MIN && !crossed) return;
    this.rutKick = kick;
    this.rutStress += kick;
    if (this.swA === 0 && RUT_WOB * kick >= this.wob) {
      // (the knock's wobble, "Consequence": it rocks the deck and the rider, and dies away by itself)
      this.wob = RUT_WOB * kick;
      this.wobT = 0;
      this.wobSign = this.rutSide;
    }
    this.yaw = wrapAngle(this.yaw - this.rutTurn * RUT_YAW * kick);
    const hitV = this.v; // (a fall is judged by the speed the wheel hit the ridge at, not what the kick left: health.js)
    this.v *= 1 - Math.min(0.5, RUT_SCRUB * kick);
    if (this.onRut) this.onRut(kick);
    if (this.rutFalls && (crossed || kick > RUT_BAIL || this.rutStress > RUT_STACK)) this.crash('rut', hitV);
  }

  /** In a groove over 15 mph (RUT_RIDE_V): the wobble grows and the wheel hits the side. */
  _rutRide(dt, speed) {
    const over = speed - RUT_RIDE_V;
    if (this.inRuts && over > 0) {
      // (bounced up onto a ridge or the spoil at that speed it is no better off: half the rate)
      const inG = _g.g >= RUT_IN_G * _g.r ? 1 : RUT_RIDGE;
      this.rutRide += inG * smoothstep(0, RUT_RIDE_EASE, over) * (RUT_RIDE_RATE + RUT_RIDE_GAIN * over) * dt;
    } else {
      this.rutRide = Math.max(0, this.rutRide - RUT_RIDE_DRAIN * dt);
      if (this.rutRide === 0) return;
    }
    if (this.rutRide >= 1) {
      if (this.rutFalls) {
        this.rutGroove = true;
        this.crash('rut');
        this.rutRide = 0;
        return;
      }
      this.rutRide = 1;
    }
    // (the knock's wobble, re-armed once a rock and never over a bigger one still going)
    if (this.swA === 0 && (this.wob === 0 || this.wobT >= this.clock / WOB_HZ)) {
      this.wob = RUT_RIDE_WOB * this.rutRide;
      this.wobT = 0;
      this.wobSign = -this.wobSign || 1;
      if (this.onRutWobble) this.onRutWobble(this.rutRide);
    }
  }

  /** The climb just made was a crossing hard enough to throw the rider (RUT_CROSS_*; never a friend). */
  _rutCrossed() {
    return this.rutFalls && this.rutSp >= RUT_CROSS_V && this.rutSin >= RUT_CROSS_SIN && this.rutPeak - this.rutBase >= RUT_CROSS_CLIMB;
  }

  /** Throw the rider. `v`: the speed the fall is judged by (health.js), when the board's own has already been changed by what it hit. `body`: the rider's body hit it, not the board (see "Body"). */
  crash(cause, v = this.v, body = false) {
    if (this.crashed) return;
    this.crashed = true;
    this.dropAge = -1;
    this.crashCause = cause;
    this.bodyHit = body;
    this.haptic = 0;
    this.beep = false;
    this.tailScrape = this.faceScrape = this.qsSlam = 0; // (the board is no longer ridden: no scrape to hear; tailLoad stays, the tests read it)
    if (this.onCrash) this.onCrash(cause, v);
  }

  step(dt, input) {
    if (this.crashed) {
      // the riderless board rolls on a little and stops
      this.v = damp(this.v, 0, this.crashCause === 'nosedive' ? 7 : 2.2, dt);
      this._advance(dt, false);
      this.pitch = damp(this.pitch, -0.28, 6, dt);
      this.lean = damp(this.lean, 0, 4, dt);
      this.landing = damp(this.landing, 0, 6, dt);
      this.jumpHeld = false;
      this.jumpWait = this.lipWait = 0;
      this.jumpHold = this.preload = this.boostDue = 0;
      this.bufferAge = Infinity;
      this.pressCoyote = false;
      this.wobbleRoll = damp(this.wobbleRoll, 0, 6, dt);
      this.wob = this.swA = this.speedWobble = 0;
      this.landWait = null;
      this.absorb = 0;
      this.varial = this.varialT = this.varialGrace = 0;
      this.varialDue = this.trickDue = false;
      return;
    }

    // --- the throttle stick, read through the stance (see Conventions: +1 as ever, -1 after a body varial)
    const st = this.stance;
    const thrSt = st * input.thr;
    const kickSt = st * (input.kick || 0);
    this._thrSt = thrSt;
    if (this.varialT > 0 || this.varialGrace > 0 || this.varialDue) {
      this._varialStep(dt);
      if (this.crashed) return;
    }
    const spinning = this.varialT > 0;

    // --- rider input is a body lean, which takes time to develop
    let thrIn = spinning ? 0 : thrSt; // (off the deck in a varial: no lean at all)
    if (this.varialGrace > 0 && this.travelSign * thrIn < 0) thrIn = 0; // (just landed switch: a lean the wrong way is held at nothing until the grace is out)
    const thrRiderIn = thrIn; // (before Redwood's cap: the tail's trim reads the rider's own lean, see "Tail drag")
    if (this.vCap !== null) {
      // Redwood's top speed (REDWOOD_MAX): the lean toward the way of travel eases off near it and brakes past it
      const sw = this.travelSign;
      thrIn = sw * Math.min(sw * thrIn, clamp((this.vCap - CAP_MARGIN - sw * this.v) / CAP_BAND, -1, 1));
    }
    // a quick stop: the rider leans back, less and less as the board slows (QS_LEAN)
    const qs = this.quickStop && this.grounded;
    if (qs) thrIn = -this.travelSign * QS_LEAN * smoothstep(0.5, 3, this.travelSign * this.v);
    const lt = this.grounded ? dt : dt / this.pace; // (in the air the body leans on the wall clock, see `pace`: a lean made in a jump is no further on at the landing)
    this.thr = damp(this.thr, thrIn, Math.abs(thrIn) > Math.abs(this.thr) ? 4.5 : 7, lt);
    // (Redwood: the cap eases the motor's lean near 25 mph, never the rider's: pushed forward, the nose still goes down and the
    // tail lifts off a face. Without a cap, or in a quick stop, it is thr exactly)
    this.thrRider = this.vCap === null || qs ? this.thr : damp(this.thrRider, thrRiderIn, Math.abs(thrRiderIn) > Math.abs(this.thrRider) ? 4.5 : 7, lt);
    if (spinning) this.steer = damp(this.steer, 0, 8, lt); // (off the deck: nobody carves; the board rolls on straight)
    else this.steer = damp(this.steer, steerShape(input.steer, this.steerGain), Math.abs(input.steer) > Math.abs(this.steer) ? 6 : 8, lt);
    const jumpReleased = !input.jump && this.jumpHeld;
    if (input.jump && !this.jumpHeld) {
      // a press (game feel, see the header): where it went down decides the buffer and coyote windows
      this.pressAge = 0;
      this.pressAir = !this.grounded;
      this.pressCoyote = this.coyote > 0 && !this.grounded && this.tuck === 0 && this.airTime <= this.coyote * this.clock;
      this.bufferAge = Infinity; // (a new press is its own jump: a waiting tap is dropped)
      this.lipWait = 0; // (... and so is a stand-up still watching for a lip)
    } else if (input.jump) this.pressAge += dt;
    this.jumpHeld = !!input.jump;
    if (this.jumpHeld) {
      if (this.grounded) this.jumpHold += dt; // (in the air the charge holds where it was)
      this.preload = clamp((this.jumpHold / this.clock - PRELOAD_TAP) / (PRELOAD_TIME - PRELOAD_TAP), 0, 1);
    }
    this.fwdAge = kickSt * this.travelSign > KICK_FWD ? 0 : this.fwdAge + dt;
    this._pull(dt, -kickSt * this.travelSign);
    if (this.crashed) return; // (a landing that waited for a pull and got none: thrown; the riderless board's own step takes over next time)

    // --- surface
    surfaceHeight(this.x, this.z, _g);
    // (_g.t: how far from the tread as |d| reads on the ordinary trail: in a split, from the nearer path)
    this.onTrail = 1 - smoothstep(TRAIL_HALF_WIDTH - 0.05, TRAIL_HALF_WIDTH + 0.7, _g.t);
    // a split's island (world/slowplan.js): ferns and grass between the paths
    const sp = splitShape(_g.s, _sp);
    this.island = sp.w > 0 && Math.abs(_g.d) < sp.c ? smoothstep(0.95, 1.4, _g.t) : 0;
    // a berm's wall is packed dirt too, up to its crest (land.js groundHeight: q is where across the berm, b its height here)
    if (_g.q > 0 && _g.q < 1.2) this.onTrail = Math.max(this.onTrail, smoothstep(0.02, 0.1, _g.b) * (1 - smoothstep(1.05, 1.2, _g.q)));
    // A skills feature's deck under the wheel (world/skillplan.js): timber rides as tread. A skinny
    // is narrower than the distances the slopes are measured over, so on a deck the slope along
    // is the deck's own line (as if it were wide) and the slope across is none: measured past
    // its edges it would read as a 35 degree bank and pull the board off.
    const deck = _g.deck;
    this.deck = deck;
    if (deck) this.onTrail = 1;
    // a brush run's bushes either side of the tread (world/brushplan.js): how far into them the wheel is
    const sideBrush = sideBrushDepth(this.x, this.z); // (the bushes lining a side trail: sidetrailplan.js, 0 away from one)
    this.brush = Math.max(brushDepth(_g.s, _g.d), sideBrush);
    this.brushRun = Math.max(brushStrength(_g.s), sideBrush > 0 ? 1 : 0); // (0..1: in a run at all, for the sound of the leaves; in a side trail's bushes, while in them)
    const sn = Math.sin(this.yaw);
    const cs = Math.cos(this.yaw);
    const e = 0.45;
    let hF = surfaceHeight(this.x + sn * e, this.z + cs * e);
    let hB = surfaceHeight(this.x - sn * e, this.z - cs * e);
    if (deck) {
      hF = skillWide(deck, this.x + sn * e, this.z + cs * e, hF);
      hB = skillWide(deck, this.x - sn * e, this.z - cs * e, hB);
    }
    this.slope = Math.atan2(hF - hB, 2 * e);
    // ... and across the board (board +X is (cs, -sn)); beside a skills feature's timber, on the
    // ground, the bank is the ground's (the timber is its edge, not a slope: physics of _advance)
    const crossNow = deck ? 0 : this.grounded ? clamp((besideH(this.x + cs * BANK_E, this.z - sn * BANK_E) - besideH(this.x - cs * BANK_E, this.z + sn * BANK_E)) / (2 * BANK_E), -BANK_MAX, BANK_MAX) : 0;
    this.cross = damp(this.cross, crossNow, 14, dt);
    this.bank = Math.atan(this.cross);

    const speed = Math.abs(this.v);
    const dir = this.v >= 0 ? 1 : -1;
    // riding switch is decided once, with hysteresis, and shared with camera and rider
    if (this.v < -0.8) this.travelSign = -1;
    else if (this.v > -0.3) this.travelSign = 1;

    let ax = 0;
    if (this.grounded) {
      // Riding switch is just riding: the board has no front, so every law below is written for
      // "the way I am travelling" and mirrored when that is backwards (the owner: "you should be
      // able to go just as fast backwards. That is just riding switch"). `sw` is +1 riding
      // forward, -1 switch; lean toward the way of travel drives, lean the other way brakes,
      // pushback and the nosedive come at the same speed.
      const sw = this.travelSign;
      const sa = sw * this.v; // speed along the way of travel (negative only while slowing to a stop)
      const lean = sw * this.thr; // lean toward the way of travel
      // what the motor can deliver right now: torque-limited at low speed, power-limited above
      const motorMax = Math.min(A_PEAK, (POWER_PER_KG * (0.55 + 0.45 * this.battery)) / Math.max(speed, 0.5));
      // Standing "neutral" the rider unconsciously holds most of the slope, so only part
      // of gravity is felt as coasting; the motor still has to supply all of that hold.
      const hold = SLOPE_HOLD * G * (_g.r > 0 ? clamp(Math.sin(this.slope), -RUT_HOLD, RUT_HOLD) : Math.sin(this.slope)); // along the nose (see RUT_HOLD)
      const holdT = sw * hold; // along the way of travel

      // traction demanded by the lean (in the way-of-travel frame)
      let demand = lean >= 0 ? lean * A_LEAN : lean * A_BRAKE;
      if (qs) demand = sa > 0 ? -quickBrake(sa) : 0; // (the quick stop's brake replaces the lean: QS_*)

      // pushback: the nose lifts as the motor nears its limit (speed or duty), rocking the rider back
      const duty = (Math.max(0, demand) + Math.max(0, holdT)) / motorMax;
      const pbTarget = Math.max(smoothstep(V_PUSHBACK, V_PUSHBACK + 1.3, sa), sa > 3 ? smoothstep(1.6, 2.2, duty) * 0.7 : 0);
      this.pushback = damp(this.pushback, pbTarget, 5, dt);
      // (it bites firmly as it begins, holding a moderate lean near 22 mph, and saturates at
      // PUSHBACK_CUT, so full lean still climbs through it toward the nosedive)
      demand -= PUSHBACK_CUT * this.pushback * (2 - this.pushback);

      const traction = sw * clamp(demand + holdT, -A_PEAK, motorMax); // along the nose again
      this.traction = traction;

      // The nosedive: over noseSpeed (30 mph on the flat, 32 down a 10% descent, 28 up a 10% climb)
      // while still asking for speed, overload builds and at 1 the nose drops: about 0.8 s just
      // over it, quicker the further over. Easing off (lean back past neutral) lets it drain away.
      // The grade is measured over 4 m and smoothed, so a roller or a kicker's lip does not move it.
      this.grade = damp(this.grade, this._gradeHere(), 2.5, dt);
      this.noseV = noseSpeed(this.grade);
      const inLean = qs ? -1 : sw * (this.vCap !== null ? thrIn : spinning ? 0 : thrSt); // (a quick stop is easing off; Redwood: the capped lean, which brakes over the cap, so it never builds overload)
      if (sa > this.noseV && inLean > 0) this.overload += (dt / this.clock) * (NOSE_RATE[0] + NOSE_RATE[1] * (sa - this.noseV));
      else this.overload -= (dt / this.clock) * 0.9;
      this.overload = clamp(this.overload, 0, 1);
      // the warnings (Sound._warn, haptics() in main.js and the HUD all read these two)
      // (the beep stays due until the speed is 1 mph back under, so hovering at 22 beeps once)
      if (sa >= V_PUSHBACK || this.pushback > 0.3) this.beep = true;
      else if (sa < V_PUSHBACK - 0.45 && this.pushback < 0.1) this.beep = false;
      this.haptic = Math.max(clamp((sa - V_BUZZ) / BUZZ_RAMP, 0, 1), clamp((this.overload - 0.15) / 0.75, 0, 1));
      if (this.overload >= 1) {
        this.crash('nosedive');
        return;
      }

      const roll = ROLL_TRAIL + (ROLL_OFF - ROLL_TRAIL) * (1 - this.onTrail);
      ax = traction - G * Math.sin(this.slope);
      // pumping the down face of a roller
      this.pump = 0;
      // (looked into only where the board is on a slope at all: four more samples of the ground)
      if (this.pumping && (!deck || deck.pump) && this.onTrail > 0 && sa > 1 && sa < V_PUSHBACK && lean > -0.3 && Math.abs(hF - hB) > 0.012) {
        const down = (-sw * (surfaceHeight(this.x + sn * PUMP_FACE, this.z + cs * PUMP_FACE) - surfaceHeight(this.x - sn * PUMP_FACE, this.z - cs * PUMP_FACE))) / (2 * PUMP_FACE); // > 0 going downhill
        if (down > -0.1) {
          const long = (surfaceHeight(this.x + sn * PUMP_SPAN, this.z + cs * PUMP_SPAN) - surfaceHeight(this.x - sn * PUMP_SPAN, this.z - cs * PUMP_SPAN)) / (2 * PUMP_SPAN);
          const face = down + sw * long; // how much steeper than the grade it is on
          if (face > 0 && Math.abs(long) < PUMP_GRADE[1]) {
            this.pump = PUMP * G * Math.min(face, PUMP_CAP) * (1 - smoothstep(PUMP_SLOPE[0], PUMP_SLOPE[1], face)) * (1 - smoothstep(PUMP_GRADE[0], PUMP_GRADE[1], Math.abs(long))) * this.onTrail * smoothstep(-0.3, -0.05, lean) * smoothstep(1, 2.5, sa) * (1 - smoothstep(PUMP_FAST, V_PUSHBACK, sa));
            ax += sw * this.pump;
          }
        }
      }
      const coastG = Math.abs((1 - SLOPE_HOLD) * G * Math.sin(this.slope));
      // resistances oppose motion
      // (in a brush run's bushes, a drag that grows with speed: wading through them. Ploughed into deep at speed, they throw the rider)
      const inBrush = smoothstep(0, BRUSH_FULL, this.brush);
      const resist = roll + DRAG * speed * speed + BRUSH_DRAG * inBrush * speed; // (a split's island has no drag of its own: too fast there is a fall, below)
      if (this.brush > BRUSH_DEEP && speed > BRUSH_CRASH) {
        this.crash('brush');
        return;
      }
      if (speed > 0.05) ax -= dir * resist;
      else if (coastG < resist + 0.35 && Math.abs(this.thr) < 0.08) {
        // balanced at a standstill: the rider just holds the board there
        ax = 0;
        this.v = 0;
      }
      // the tail on the dirt down a steep face (see "Tail drag"): it drags, and a rider who does not commit goes down
      if (this.tailDrag) {
        ax -= dir * this._tail(dt, sw, sa, speed);
        if (this.crashed) return;
      }
      // the quick stop's slam: the tail on the dirt as well as the motor braking (QS_SCRAPE)
      if (qs || this.qsSlam > 0) {
        this.qsSlam = qs ? damp(this.qsSlam, 1, QS_SLAM_RATE, dt) : this.qsSlam < 0.01 ? 0 : damp(this.qsSlam, 0, QS_LIFT_RATE, dt);
        const qsDrag = this.qsSlam * smoothstep(0.1, 1, speed);
        if (speed > 0.05) ax -= dir * QS_SCRAPE * qsDrag;
        this.tailScrape = Math.max(this.faceScrape, qsDrag);
      }
      this.slamLive = qs && this.qsSlam > QS_LOCK && speed > QS_END; // (the turn lock's other onset: QS_LOCK)
      const vPrev = this.v;
      this.v += ax * dt;
      if (qs && (Math.abs(this.v) < QS_END || Math.sign(this.v) !== Math.sign(vPrev))) {
        // stopped: held still (the rider has a foot down next: stepoff.js)
        this.v = ax = 0;
      }
      // resistance can't reverse the direction of travel within a step
      if (Math.abs(this.thr) < 0.08 && vPrev !== 0 && Math.sign(this.v) !== Math.sign(vPrev) && coastG < resist + 0.35) this.v = 0;
      this.accel = ax;

      // --- steering
      // (the tail dragging down a face: the stick turns nothing, and pushed past TAIL_TURN_FREE it throws the rider: TAIL_TURN_*)
      // (and the quick stop's slam: QS_LOCK; tailDrag is the player's board only, so friends are bit for bit as before)
      const steerEff = this.tailDrag ? this._tailTurn(dt, input) : this.steer;
      if (this.crashed) return;
      const grip = A_LAT_TRAIL + (A_LAT_OFF - A_LAT_TRAIL) * (1 - this.onTrail);
      // The bank: gravity along a cross slope is g * cross toward board -X. Turning that way the
      // surface carries so much of the turn; turning up the slope the tyre has that much less.
      const bank = Math.sign(this.cross) * Math.max(0, Math.abs(this.cross) - BANK_DEAD); // tangent, less the dead band
      const tb = G * bank;
      const toX = -steerEff * dir; // > 0: the turn asked for accelerates toward board +X
      // (the banked-turn law: with friction mu = grip / g on a bank of tangent t the surface holds
      // g (mu + t) / (1 - mu t) across the turn; g (mu + t) for a small bank, and half as much
      // again at 30 degrees, which is what lets a tall wall hold a tight turn)
      const mu = grip / G;
      const tt = -Math.sign(toX) * bank; // > 0: the bank is behind this turn
      const cap = Math.max(grip * BANK_MIN_GRIP, (G * (mu + tt)) / (1 - mu * Math.min(tt, BANK_MAX)));
      const slow = this.lowTurn ? lowTurn(speed) : 1; // (the player's board: 1 from 10 mph up)
      let rate = Math.min(PIVOT_RATE, cap / Math.max(speed, 0.1)) * slow;
      if (this.lowTurn && speed < LEAN_TURN_V) rate = Math.min(rate * lowLean(speed, this.thr), SPIN_MAX); // EXPERIMENT (branch slowturn): rolling slow = calm turns, leaning in = a quick spin
      this.yawRate = -steerEff * rate * (this.tailDrag ? 1 - TAIL_MUSH * this.faceScrape : 1); // (a dragging tail: mushy, TAIL_MUSH)
      // a rider who is not steering is drawn a little way downhill (never much: SIDE_PULL)
      if (tb !== 0) this.yawRate -= (SIDE_PULL * tb * (1 - Math.abs(steerEff)) * this.v) / Math.max(this.v * this.v, 4);
      // a rut (land.js "Long steeps"): its walls turn a wheel that is not being steered back down into
      // it, and its floor holds the wheel along it. Steering is how you get out: the more you steer,
      // the less of either.
      this.rut = 0;
      if (_g.r > 0) {
        const wall = clamp((surfaceHeight(this.x + cs * RUT_E, this.z - sn * RUT_E) - surfaceHeight(this.x - cs * RUT_E, this.z + sn * RUT_E)) / (2 * RUT_E), -RUT_WALL, RUT_WALL); // + rising toward board +X
        const free = 1 - Math.abs(steerEff);
        // (slow: below 10 mph the groove turns the player's board no faster than its rider can, so steering out at a walk stays as easy as it was)
        this.yawRate -= (slow * RUT_PULL * G * wall * free * this.v) / Math.max(this.v * this.v, 4);
        if (_g.g > 0) {
          let e = wrapAngle(trailHeading(_g.s) + _g.ra - this.yaw); // (the groove's own line: it may run across the tread)
          if (Math.abs(e) > Math.PI / 2) e = wrapAngle(e + Math.PI); // (riding it switch)
          this.yawRate += slow * RUT_ALIGN * _g.g * free * free * e;
        }
        this.rut = _g.g;
      }
      this._ruts(dt, speed);
      if (this.crashed) return;
      this.latAccel = this.yawRate * this.v; // (the wobble's own yaw is left out: it rocks the deck, not the rider's lean or the camera)
      this.yaw = wrapAngle(this.yaw + (this.yawRate + this._wobble(dt, input) + (this.tailDrag ? this._tailSway(dt) : 0)) * dt);
      this.moveYaw = this.yaw;
      this.steer0 = this.steer; // (the stick, even through the tail drag's turn lock: a held stick at a lip is the takeoff carve, never an air twist)
      if (this.crashed) return;
      // carving scrubs a little speed: the part of the turn the tyre makes, not the part the bank carries
      this.v -= dir * Math.min(Math.abs(this.latAccel), Math.abs(this.latAccel + tb)) * 0.035 * dt * Math.min(1, speed);
    } else {
      this._wobble(dt, input); // (in the air it goes on dying away, or growing; its yaw is not applied: the wheel has nothing to wobble on)
      if (this.crashed) return;
      // in the air: no drive; steering turns the path a touch, and past the takeoff carve twists the nose (see the header)
      const bt = dt / this.pace; // (the body in the air: wall seconds, see `pace`)
      const s0 = this.steer0;
      const carve = Math.sign(this.steer) === Math.sign(s0) ? Math.sign(s0) * Math.min(Math.abs(this.steer), Math.abs(s0)) : 0;
      this.moveYaw = wrapAngle(this.moveYaw - this.steer * AIR_CARVE * bt); // (bt: a jump lasts `pace` times as long in sim seconds, and turns no further for it)
      const over = this.steer - carve; // (less a dead band: the small corrections of riding a line are not a twist)
      const twist = Math.sign(over) * Math.max(0, Math.abs(over) - AIR_TWIST_DEAD) / (1 - AIR_TWIST_DEAD);
      this.yawRate = -this.steer * AIR_CARVE - twist * (AIR_TWIST - AIR_CARVE);
      this.yaw = wrapAngle(this.yaw + this.yawRate * bt);
      this.v -= dir * DRAG * speed * speed * dt;
      this.accel = 0;
      this.latAccel = 0;
      this.pump = 0;
      this.rut = 0;
      if (this.tailDrag) this._tailAir(dt);
      if (this.qsSlam > 0) {
        // (in the air the slammed tail touches nothing: it comes back up, the scrape stops)
        this.qsSlam = this.qsSlam < 0.01 ? 0 : damp(this.qsSlam, 0, QS_LIFT_RATE, dt);
        this.tailScrape = this.faceScrape;
      }
      this.overload = Math.max(0, this.overload - bt * 0.3); // (a hop at speed does not reset it: bumpy going at 32 mph is half in the air)
      this.haptic = Math.max(0, this.haptic - dt * 3);
    }

    this._advance(dt, true);
    if (this.crashed) return;
    this._jump(dt, jumpReleased);
    if (this.trickDue) this._trick();

    // --- attitude
    const targetLean = clamp(Math.atan2(this.latAccel, G), -0.62, 0.62) - this.steer * this.travelSign * 0.05 * (1 - Math.min(1, speed / 2));
    this.lean = damp(this.lean, targetLean, 9, dt);
    let targetPitch = -this.thr * 0.085 + this.pushback * 0.11 + this.slope * 0.45 - this.overload * this.overload * 0.2;
    if (!this.grounded) targetPitch = clamp(this.vy * -0.03, -0.25, 0.2);
    else if (this.tailDrag) {
      // down a face the board is seen on the face's terms (see "Tail drag"): held level, the trailing end on the dirt
      // (TAIL_TOUCH at most), the front end going down as the rider commits; mirrored riding switch (the front end is the tail)
      const w = smoothstep(TAIL_SHOW[0], TAIL_SHOW[1], this.tailGrade);
      if (w > 0) targetPitch += w * (this.slope + this.travelSign * clamp(this.tailRel, 0, TAIL_TOUCH) - this.overload * this.overload * 0.2 - targetPitch);
    }
    this.pitch = damp(this.pitch, targetPitch, 10, dt);
    this.landing = damp(this.landing, 0, 5, dt);

    // --- surface feel + bookkeeping
    this.rough = Math.max((1 - this.onTrail) * Math.min(1, speed / 3.5), smoothstep(0, BRUSH_FULL, Math.max(this.brush, this.island)) * Math.min(1, speed / 2), this.wet * Math.min(1, speed / 2.5)); // (the brush and a split's island shake you about sooner; so does a ford's gravel)
    this.wheelAngle += (this.v * dt) / WHEEL_R;
    this.distance += speed * dt;
    // battery: drive power drains, braking regenerates a little. `tr` is the traction along the WAY OF
    // TRAVEL (the nose's, times travelSign), so riding switch drains and recharges like riding regular.
    const tr = this.grounded ? this.travelSign * this.traction : 0;
    this.battery = clamp(this.battery - (tr > 0 ? BATTERY_DRIVE * tr * speed + BATTERY_IDLE * speed : BATTERY_REGEN * tr * speed) * dt, 0.03, 1);
  }

  /**
   * A long bridge's rails (see RAIL_CRASH) against the move from (this.x, this.z) to (_rail.x, _rail.z):
   * leaves the move, pushed off a rail, in _rail.x / .z; true when it was a fall (the board is left there).
   */
  _railMove(sn, cs, canCrash) {
    const hit = railCollide(_rail.x, _rail.z, BOARD_R, _rail, this.x, this.z);
    if (!hit) return false;
    _rail.x += hit.nx * hit.depth;
    _rail.z += hit.nz * hit.depth;
    const vn = -(sn * hit.nx + cs * hit.nz) * this.v; // closing speed across the rail
    if (vn <= 0) return false;
    const dir = this.v >= 0 ? 1 : -1;
    // along the rail, the way the board is going
    let tx = -hit.nz;
    let tz = hit.nx;
    const ct = (sn * tx + cs * tz) * dir;
    if (ct < 0) {
      tx = -tx;
      tz = -tz;
    }
    const sinA = Math.min(1, vn / Math.max(Math.abs(this.v), 1e-6));
    const along = Math.abs(this.v) * Math.abs(ct);
    this.railHits++;
    this.railV = vn;
    // (board +X is (cs, -sn) of the nose; the deck lies along the normal)
    const hx = tx + hit.nx * RAIL_TURN;
    const hz = tz + hit.nz * RAIL_TURN;
    this.yaw = this.moveYaw = Math.atan2(hx * dir, hz * dir);
    this.railSide = Math.cos(this.yaw) * hit.nx - Math.sin(this.yaw) * hit.nz > 0 ? 1 : -1;
    if (canCrash && vn > RAIL_CRASH) {
      // square into it: a fall, judged by the speed it hit at; the board and the body go on along the deck
      const hitV = this.v;
      this.v = dir * along;
      this.x = _rail.x;
      this.z = _rail.z;
      this.crash('rail', hitV);
      return true;
    }
    // a scrape: what was across the rail is gone, a little more scrubbed by the angle, a knock's wobble
    this.v = dir * along * (1 - RAIL_SCRUB * sinA);
    if (this.consequence && this.swA === 0 && RAIL_WOB * vn >= this.wob) {
      this.wob = Math.min(1.5, RAIL_WOB * vn);
      this.wobT = 0;
      this.wobSign = this.railSide;
    }
    if (vn > 1 && this.onBump && !this.crashed) this.onBump(vn, 'rail');
    return false;
  }

  _advance(dt, canCrash) {
    const my = this.grounded ? this.yaw : this.moveYaw; // (in the air the board flies along its path, not its nose)
    const sn = Math.sin(my);
    const cs = Math.cos(my);
    const horiz = this.v * (this.grounded ? Math.cos(this.slope) : 1);
    let nx = this.x + sn * horiz * dt;
    let nz = this.z + cs * horiz * dt;

    if (canCrash && this.onNearMiss) this._nearMiss(dt);
    // trunks, boulders and logs (a boulder garden's are every board's own: world/slowplan.js, FIRST: groundcover.js holds a copy
    // of every one of them too, kind 'rock' for the ragdoll and the near misses, and met first it judged the boulder at CRASH_TREE,
    // so in the game one hit square at 5.4 to 7.2 mph bounced the board back; headless, with no groundcover, it was a fall)
    for (let i = -1, n = this.colliders.length; i < n; i++) {
      const c = i < 0 ? BOULDERS : this.colliders[i];
      if (i >= 0 && c.board === false) continue; // (the copy of BOULDERS in a list is for the ragdoll: the board has already been run into them)
      const hit = c.collide(nx, nz, BOARD_R, _hit);
      if (!hit) continue;
      const vn = -(sn * hit.nx + cs * hit.nz) * this.v; // closing speed
      nx += hit.nx * hit.depth;
      nz += hit.nz * hit.depth;
      if (canCrash && (vn > (c === BOULDERS ? CRASH_ROCK : CRASH_TREE) || (c.kind === 'rock' && vn > CLIP_VN && Math.abs(this.v) >= CLIP_V))) {
        this.x = nx;
        this.z = nz;
        this.crash(c.kind);
        this.v *= -0.15;
        return;
      }
      if (vn > 1 && this.onBump && !this.crashed) this.onBump(vn, c.kind); // bounced off it below crash speed (once: the bounce turns it away; not the riderless board after a fall, as at a rail)
      if (vn > 0) this.v *= vn > 1 ? -0.25 : c.kind === 'rock' && Math.abs(this.v) >= CLIP_V ? GRAZE_KEEP : 0.6;
    }
    // a sign's panel, at the rider's height (land.js signPanelCollide: the mesh's own numbers). Only a
    // rider has a body: the board alone after a fall rolls under it.
    if (!this.crashed) {
      for (const c of this.colliders) {
        if (!c.panel) continue;
        const hit = c.panel(nx, nz, BOARD_R, this.y + BODY_LOW, this.y + BODY_TOP, _hit, this.x, this.z);
        if (!hit) continue;
        const vn = -(sn * hit.nx + cs * hit.nz) * this.v;
        nx += hit.nx * hit.depth;
        nz += hit.nz * hit.depth;
        if (canCrash && vn > CRASH_TREE) {
          this.x = nx;
          this.z = nz;
          this.crash(c.kind);
          this.v *= -0.15;
          return;
        }
        if (vn > 1 && this.onBump) this.onBump(vn, c.kind);
        if (vn > 0) this.v *= vn > 1 ? -0.25 : 0.6;
      }
    }
    // the rider's leaning body (see "Body"): after the board, so it starts from where the board is
    if (!this.crashed && this.bodyCollide) {
      const hit = this._bodyHit(nx, nz);
      if (hit) {
        const vn = -(sn * hit.nx + cs * hit.nz) * this.v;
        nx += hit.nx * hit.depth;
        nz += hit.nz * hit.depth;
        if (canCrash && (vn > BODY_CRASH || (hit.kind === 'rock' && vn > CLIP_VN && Math.abs(this.v) >= CLIP_V))) {
          this.x = nx;
          this.z = nz;
          this.bodyHits++;
          this.crash(hit.kind, this.v, true);
          this.v *= 0.5; // (the board was not stopped: it runs on from under the rider)
          return;
        }
        if (vn > 0) this.bodyBumps++;
        if (vn > 1 && this.onBump) this.onBump(vn, hit.kind);
        if (vn > 0) this.v *= vn > 1 ? -0.25 : hit.kind === 'rock' && Math.abs(this.v) >= CLIP_V ? GRAZE_KEEP : 0.6;
      }
    }
    // a long bridge's rails: every board's own, as the boulders are
    _rail.x = nx;
    _rail.z = nz;
    if (this._railMove(sn, cs, canCrash)) return;
    nx = _rail.x;
    nz = _rail.z;

    // Vertical motion. A free-falling "body" (fy, fvy) is tracked alongside the ground:
    // while it would sink into the ground the board is simply pressed onto the trail;
    // when the ground falls away faster than gravity a gap opens. The rider's legs
    // absorb the first few centimetres, beyond that the board is airborne.
    let hNew = surfaceHeight(nx, nz, _adv);
    // A step in the surface (the side of a bridge deck, a bank the water has cut) is not a
    // slope. Followed blindly it reads as the ground rising at 100 m/s and throws the board
    // into the sky, so: a tall one is a wall, a low one is a kerb the wheel climbs.
    const rise = hNew - this.groundY;
    // (Onto a skills feature's timber from the ground beside it, any rise is its edge, however
    // low: the foot of a ramp met from the side is a few centimetres of kerb, and a few
    // centimetres taken for a slope is a launch.)
    const edge = _adv.deck !== null && _adv.deck !== this.under && rise > 0.004;
    // (...and a board in the air that meets that edge below its top has hit it just the same: taken
    // for ground coming up under it, a 0.3 m side in one step is 40 m/s of launch)
    const hits = this.grounded || (edge && this.fy + this.fvy * (dt / this.pace) < hNew); // (in the air fvy is per wall second: `pace`)
    // (...and onto it across a long edge, faster than SIDE_CRASH, where it stands taller than SIDE_H: a bail. Nothing changes otherwise.)
    if (edge && hits && canCrash && this.sideFalls && hNew - _adv.under > SIDE_H && this._sideInto(_adv.deck, sn, cs) > SIDE_CRASH) {
      this.crash('skillside');
      this.v *= -0.15; // (stopped by the side, as by a trunk: the riderless board does not run on over a low one)
      return;
    }
    if (hits && (edge || rise > Math.max(0.03, Math.abs(horiz) * dt * 1.3))) {
      let slid = false;
      if (rise > STEP_MAX) {
        // The side of a skills feature's timber (world/skillplan.js) is a wall with a direction:
        // what counts is the speed INTO it, as with a trunk. A board running alongside a skinny
        // that brushes it (having just fallen off it, say) slides along and is turned away.
        let into = Math.abs(this.v);
        if (_adv.deck) {
          skillWall(_adv.deck, this.x, this.z, _wall);
          into = -(sn * _wall.nx + cs * _wall.nz) * this.v;
        }
        if (canCrash && into > CRASH_TREE) return this.crash('rock');
        if (!_adv.deck || into > GRAZE) {
          this.v *= -0.25; // bounced back; the board stays where it was
          return;
        }
        // along the wall: the step less its part into the wall, a touch of speed lost, the nose turned off it
        const push = (nx - this.x) * _wall.nx + (nz - this.z) * _wall.nz;
        nx -= push * _wall.nx;
        nz -= push * _wall.nz;
        const dir = this.v >= 0 ? 1 : -1;
        const hx = sn * dir + _wall.nx * 0.06;
        const hz = cs * dir + _wall.nz * 0.06;
        this.yaw = this.moveYaw = Math.atan2(hx * dir, hz * dir);
        this.v *= 0.985;
        hNew = surfaceHeight(nx, nz, _adv);
        slid = !_adv.deck && hNew - this.groundY <= STEP_MAX;
        if (!slid) return; // (a corner: stay put this step)
      }
      if (!slid) {
        this.groundY = hNew;
        this.v *= rise > 0.03 ? 0.92 : 0.985;
      }
    } else if (edge) this.groundY = hNew; // over the edge in the air: the deck is simply what is under the board now, it did not rise there
    // off the timber over a step down of more than DROP_FALL_H, on the wheel, without a jump: pending (DROP_LATE, below).
    // Across a long side only: off an END (a drop's deck just ends) is ridden off, jump or not (_offEnd)
    if (canCrash && this.dropFalls && this.grounded && this.under && _adv.deck !== this.under && rise < -DROP_FALL_H && Math.abs(this.v) >= MIN_AIR_SPEED && !this.jumpHeld && this.releaseAge > JUMP_EARLY * this.clock && !this._offEnd(this.under, nx, nz)) this.dropAge = 0;
    this.under = _adv.deck;
    const groundVy = (hNew - this.groundY) / dt;
    // (In the air the body falls on the wall clock, `pace`: fvy is then metres per wall second and the step is dt / pace
    // of them. On the ground, and for the gap that decides when the wheel leaves it, everything is the world's: a board
    // leaves the ground exactly where it always did. See _takeoff.)
    const wasGrounded = this.grounded;
    const at = wasGrounded ? dt : dt / this.pace;
    this.fvy -= G * at;
    this.fy += this.fvy * at;
    let impact = 0;
    // a slow board never leaves the ground: the rider just rides the bump out
    if (this.fy <= hNew || (wasGrounded && Math.abs(this.v) < MIN_AIR_SPEED)) {
      impact = Math.max(0, wasGrounded ? groundVy - this.fvy : this.pace * groundVy - this.fvy); // (in the air's units the ground comes up `pace` times as fast)
      this.fy = hNew;
      this.fvy = groundVy;
    }
    this.grounded = this.fy - hNew < (wasGrounded ? 0.035 : 0.0005);
    if (this.dropAge >= 0) {
      // off the timber without a jump: a press or a release by DROP_LATE saves it; past it, a fall once the wheel is down
      this.dropAge += dt;
      if (this.dropAge <= Math.max(DROP_LATE, this.coyote) * this.clock) {
        if (this.jumpHeld || this.tuck > 0 || this.releaseAge < this.dropAge) this.dropAge = -1;
      } else if (this.grounded && canCrash) {
        this.x = nx;
        this.z = nz;
        this.y = this.groundY = hNew;
        this.crash('dropoff');
        this.v *= 0.5;
        return;
      }
    }
    // rocks and roots sit on top of the ground; the wheel rolls up and over them (and a ford's slabs: world/slowplan.js)
    _ob.ob = null;
    let bump = this.obstacles ? obstacleAt(nx, nz, _ob) : 0;
    const slab = slabAt(nx, nz, hNew, _slab);
    if (slab > bump) {
      bump = slab;
      _ob.ob = _slab.ob;
    }
    // water: wheel-deep is heavy going, deeper is a swim (on a slab's top the wheel is out of it)
    this.wet = 0;
    let ford = slab > 0;
    if (this.grounded && waterAt(nx, nz, _water) < 0) {
      const deep = _water.level - hNew - bump;
      this.wet = deep > 0 ? 1 : 0;
      if (deep > WADE_DEPTH && canCrash) {
        this.x = nx;
        this.z = nz;
        this.y = hNew;
        this.groundY = hNew;
        this.crash('water');
        this.v *= 0.3;
        return;
      }
      ford = ford || (deep > 0 && _water.ford > 0.5);
      if (deep > 0 && _water.ford <= 0.5) this.v *= 1 - Math.min(1, deep / WADE_DEPTH) * 3 * dt; // (a ford's riffle has no drag: too fast there is a fall, below)
    }
    // a slow area taken too fast (see SLOW_CRASH)
    if (canCrash && this.slowFalls && this.grounded && Math.abs(this.v) > SLOW_CRASH && ford) {
      this.x = nx;
      this.z = nz;
      this.y = this.groundY = hNew + bump;
      this.crash('rock');
      this.v *= 0.2;
      return;
    }
    this.contactAge += dt;
    if (this.grounded) {
      if (bump > 0 && this.bump === 0 && wasGrounded) this._meet(_ob.ob, canCrash);
      this.y = hNew + bump;
      this.vy = groundVy + (bump - this.bump) / dt;
      if (!wasGrounded) {
        this.tuck = 0;
        // touchdown: closing speed along the ground normal
        impact *= Math.cos(this.slope);
        this.landing = Math.min(1.5, impact / 4);
        // ... and the slip angle between the nose and the way it was flying (see the header)
        const slip = Math.abs(wrapAngle(this.yaw - this.moveYaw));
        this.slip = slip;
        if (this.onLand && !this.crashed) this.onLand(impact); // (a riderless board coming down is no landing: no toast, no whoop, no thump)
        const limit = CRASH_IMPACT + LAND_READY * this.ready;
        const ready = this.ready;
        this.ready = 0;
        if (canCrash && slip > landAngle(Math.abs(this.v))) {
          this.x = nx;
          this.z = nz;
          this.y = this.groundY = hNew;
          this.crash('sideways'); // (moveYaw still holds the way the rider carries on: rider.js startFall)
          this.v *= 0.5;
          return;
        }
        this.moveYaw = this.yaw;
        if (slip > LAND_SLIP_FREE) this.v *= Math.cos(slip - LAND_SLIP_FREE);
        if (canCrash && impact > limit) this._hardLanding(impact, limit, ready);
        else this.v *= 1 - Math.min(0.25, impact * 0.02);
      }
    } else {
      if (wasGrounded) {
        this.airTime = 0;
        this.fy += this.bump; // leave from the top of whatever the wheel was on
        this._takeoff(nx, nz, this.fy);
      }
      this.airTime += dt;
      this.y = this.fy;
      this.vy = this.fvy;
    }
    this.bump = this.grounded ? bump : 0;
    this.groundY = hNew;
    this.x = nx;
    this.z = nz;
  }

  /**
   * The wheel has just left the ground at (x, z), height y (rolled off something, or popped): from here the body flies on
   * the wall clock (`pace`, _advance), and fvy changes meaning from metres per world second to metres per wall second.
   * Taken as it is, the flight is the one of pace 1 stretched `pace` times along the ground: the same height, the same
   * hang time on the wall clock over level ground. But the ground under that longer flight is other ground: `pace` times
   * as far up a climb, or down a face. So the flight of pace 1 is looked ahead (a ballistic walk over the surface: where
   * and when it would come down), and the launch is given what brings this one down after the same wall time on the
   * spot `pace` times as far on: on any even slope exactly the hill's own extra rise, so a hop is as high above the hill
   * and lands as hard as it did; off a crest or a drop's lip the board follows the face down as it did, instead of
   * sailing over it. The touchdown counts the ground's rise in the same units (_advance). Nothing at pace 1.
   */
  _takeoff(x, z, y) {
    const k = this.pace;
    if (k === 1) return;
    const my = this.moveYaw;
    const sn = Math.sin(my) * this.v;
    const cs = Math.cos(my) * this.v;
    let vy = this.fvy;
    let t = 0;
    let land = y;
    while (t < AIR_LOOK_MAX) {
      t += AIR_LOOK_DT;
      vy -= G * AIR_LOOK_DT;
      y += vy * AIR_LOOK_DT;
      land = surfaceHeight(x + sn * t, z + cs * t);
      if (y <= land) break;
    }
    // (Between the two landing spots the surface has to be a slope. A step in it (the side of a skinny, a bridge deck's
    // edge, a rock's face) is nothing to be carried up or dropped down: then the flight is left as it is.)
    const d = (k - 1) * Math.abs(this.v) * t;
    const n = Math.max(1, Math.ceil(d / AIR_LOOK_STEP));
    let h0 = land;
    let h = land;
    for (let i = 1; i <= n; i++) {
      const u = t * (1 + ((k - 1) * i) / n);
      h = surfaceHeight(x + sn * u, z + cs * u);
      if (Math.abs(h - h0) > (d / n) * AIR_LOOK_GRADE) return;
      h0 = h;
    }
    this.fvy += (h - land) / t;
  }

  /** Track the deepest pull back on the throttle stick (`back` 0..1 along the way of travel) of the last LAND_PULL_BEFORE seconds. */
  _pull(dt, back) {
    const pulled = back >= LAND_PULL_MIN;
    if (pulled && (back >= this.pullAmt || this.pullAge > LAND_PULL_BEFORE * this.clock)) {
      this.pullAmt = Math.min(1, back);
      this.pullAge = 0;
    } else this.pullAge += dt;
    if (this.pullAge > LAND_PULL_BEFORE * this.clock) this.pullAmt = 0;
    if (this.absorb > 0) this.absorb = Math.max(0, this.absorb - dt / (LAND_ABSORB_TIME * this.clock));
    const w = this.landWait;
    if (w) {
      w.age += dt;
      if (w.impact <= w.limit + this._pullExtra(w.ready)) this._stick(w.impact);
      else if (w.age >= LAND_PULL_AFTER * this.clock) {
        this.landWait = null;
        this.crash('landing');
      }
    }
  }

  /** m/s of landing the pull in the history adds to the crash limit, with LAND_READY's (`ready`) already counted: LAND_EXTRA_MAX together. */
  _pullExtra(ready) {
    const k = this.pullAmt < LAND_PULL_MIN ? 0 : LAND_PULL_FLOOR + (1 - LAND_PULL_FLOOR) * ((this.pullAmt - LAND_PULL_MIN) / (1 - LAND_PULL_MIN));
    return Math.min(LAND_EXTRA_MAX, LAND_READY * ready + LAND_PULL * k) - LAND_READY * ready;
  }

  /** Touchdown over the plain limit: stuck if the pull in the history covers it, a crash if nothing could, else wait for a late pull. */
  _hardLanding(impact, limit, ready) {
    if (impact <= limit + this._pullExtra(ready)) return this._stick(impact);
    if (impact <= CRASH_IMPACT + LAND_EXTRA_MAX) {
      this.landWait = { impact, limit, ready, age: 0 }; // a stronger pull inside LAND_PULL_AFTER could still save it
      return;
    }
    this.crash('landing');
  }

  _stick(impact) {
    this.landWait = null;
    this.v *= 1 - Math.min(0.25, impact * 0.02) * 0.5;
    this.absorb = 1;
    if (this.onStick) this.onStick(impact);
  }

  /**
   * The closing speed (m/s) across the long edge of skills feature f that the wheel crosses from where it is now, beside the
   * timber (|w| >= hw, u along it), or 0 when it is not beside a long edge (on it already, or before or past an end).
   */
  _sideInto(f, sn, cs) {
    skillLocal(f, this.x, this.z, _loc);
    if (Math.abs(_loc.w) < f.hw || _loc.u <= f.u0 || _loc.u >= f.u1) return 0;
    const e = _loc.w >= 0 ? 1 : -1; // the outward normal of that edge: e * (uz, -ux), skillWall's
    return -(sn * e * f.uz - cs * e * f.ux) * this.v;
  }

  /**
   * Is (x, z) past an end of skills feature f's timber (u at or beyond u0 or u1, whatever w), rather than beside a long side?
   * The wheel leaving the timber there has ridden off its end (the owner, 2026-12-12: "This obstacle should let you go off the
   * end."): never the DROP_FALL_H fall, which is for the sides. A corner crossed on the slant counts as the end.
   */
  _offEnd(f, x, z) {
    skillLocal(f, x, z, _loc);
    return _loc.u <= f.u0 || _loc.u >= f.u1;
  }

  /** The wheel has just rolled onto a rock or root. */
  _meet(ob, canCrash) {
    this.contactAge = 0;
    this.contactH = ob.h;
    if (!canCrash) return;
    if (ob.type === 'slab' && this.jumpWait <= 0) return; // (a ford's line rides flat, its first slab met flush off the bank: nothing to knock. Too fast in a ford is a fall: SLOW_CRASH)
    if (this.jumpWait > 0) return this._pop(1); // the press came first: a clean bonk
    // unprepared: it knocks speed off and jolts the rider
    this.landing = Math.max(this.landing, Math.min(1, ob.h * 5));
    if (!this.consequence) {
      this.v *= 1 - Math.min(0.4, SCRUB * ob.h);
      if (this.onBonk) this.onBonk(ob.h);
      return;
    }
    // where across the way of travel the wheel met it: the obstacle's centre on board +X ((cs, -sn)),
    // against the obstacle's half-extent that way (an ellipse, a along (sin, cos), b across it)
    const cs = Math.cos(this.yaw);
    const sn = Math.sin(this.yaw);
    const off = (ob.x - this.x) * cs - (ob.z - this.z) * sn;
    const ext = Math.hypot(ob.a * (cs * ob.sin - sn * ob.cos), ob.b * (cs * ob.cos + sn * ob.sin)) || 1;
    const offFrac = Math.abs(off) / ext;
    const side = offFrac > (ob.type === 'root' ? 2 / 3 : 1 / 3);
    this.lastSide = side;
    const sa = this.travelSign * this.v; // along the way of travel, as it met it
    const over = Math.max(0, sa - V_KNOCK);
    this.v *= 1 - Math.min(KNOCK_CAP, SCRUB * ob.h + (side ? 0 : KNOCK_FAST * ob.h * over));
    // the way of travel is pushed away from the side it was on (dead centre: whichever way the rock's own shape says).
    // d(travel)/d(yaw) is travelSign * board +X, so yaw that way times -sign(off) turns it away.
    const away = (Math.abs(off) > 0.02 ? -Math.sign(off) : ob.variant < 0.5 ? 1 : -1) * this.travelSign;
    if (over > 0 && (ob.type !== 'root' || (sa > SW_START_V && this.vCap === null))) { // (a root rocks the board only over 20 mph: the owner, "And do roots cause wobble?  They should"; a rock from 15 mph; never in Redwood (vCap set), whose roots are "the logs, no more")
      const sev = (ob.h / WOB_REF_H) * Math.min(2.5, over / WOB_REF_V);
      this.yaw = this.moveYaw = wrapAngle(this.yaw + away * WOB_KICK * sev * (side ? 1.5 : 1)); // (the path turns with the nose: no slip angle to land on)
      if (this.swA === 0) {
        this.wob = sev;
        this.wobT = 0;
        this.wobSign = -away;
      }
    }
    if (ob.h >= (ob.type === 'root' ? SW_MIN_ROOT : SW_MIN_H) && this.wobbleFalls && sa > SW_START_V && this.swA === 0) {
      const where = SW_CENTRE + (1.2 - SW_CENTRE) * Math.min(1, offFrac); // (dead centre smaller, the edge bigger)
      this.swA = clamp(SW_A0 * (ob.h / WOB_REF_H) * where * (1 + 0.3 * (sa - SW_START_V) / 1.34), SW_A0_RANGE[0], SW_A0_RANGE[1]);
      this.swT = 0;
      this.swSaved = false;
      this.swSign = -away;
      this.wob = 0; // (the speed wobble takes over from the knock's)
      if (this.onWobble) this.onWobble('start');
    }
    if (this.onBonk) this.onBonk(ob.h);
  }

  /** The knock's wobble and the speed wobble (see the header): sets wobbleRoll, returns the yaw rate they add. Can crash ('wobble'). */
  _wobble(dt, input) {
    let roll = 0;
    let yaw = 0;
    if (this.wob > 0) {
      this.wobT += dt;
      const t = this.wobT;
      const env = Math.exp(-t / (WOB_TAU * this.clock));
      const w = (2 * Math.PI * WOB_HZ * t) / this.clock;
      roll += this.wobSign * WOB_ROLL * this.wob * env * Math.sin(w);
      yaw += this.wobSign * WOB_YAW * this.wob * env * Math.cos(w);
      if (t > 6 * WOB_TAU * this.clock) this.wob = 0;
    }
    if (this.swA > 0) {
      this.swT += dt;
      const sa = this.travelSign * this.v;
      const lean = this.travelSign * this._thrSt; // (the stick through the stance: see Conventions)
      const held = this.swT < SW_HOLD * this.clock; // (it swings at its starting size first, whatever the rider does)
      if (!held && !this.swSaved && (lean <= SW_EASE || this.quickStop || sa < SW_SAVE_V || (input.jump && this.grounded))) {
        this.swSaved = true;
        if (this.onWobble) this.onWobble('saved');
      }
      if (this.swSaved) this.swA *= Math.exp(-dt / (SW_TAU * this.clock));
      else if (!held) this.swA *= Math.exp((dt * SW_GROW) / this.clock);
      const w = (2 * Math.PI * SW_HZ * this.swT) / this.clock;
      roll += this.swSign * this.swA * SW_SHOW * Math.sin(w);
      yaw += this.swSign * SW_YAW * this.swA * SW_SHOW * Math.cos(w);
      this.speedWobble = this.swSaved ? 0 : clamp(this.swA / SW_CRASH, 0, 1);
      if (!this.swSaved && this.swA >= SW_CRASH) {
        this.wobbleRoll = roll;
        this.swA = 0;
        this.speedWobble = 0;
        this.crash('wobble');
        return 0;
      }
      if (this.swSaved && this.swA < 0.005) this.swA = 0;
    } else this.speedWobble = 0;
    this.wobbleRoll = roll;
    return yaw;
  }

  /**
   * The tail on a steep descent (see "Tail drag"), on the ground: measures the face, decides the scrape and the load,
   * fires onTail, throws the rider at a full load. Returns the drag (m/s^2, against the way of travel).
   */
  _tail(dt, sw, sa, speed) {
    const sn = Math.sin(this.yaw) * sw;
    const cs = Math.cos(this.yaw) * sw;
    const fall = (surfaceHeight(this.x - sn * TAIL_SPAN, this.z - cs * TAIL_SPAN) - surfaceHeight(this.x + sn * TAIL_SPAN, this.z + cs * TAIL_SPAN)) / (2 * TAIL_SPAN);
    this.tailGrade = fall;
    const theta = Math.atan(Math.max(0, fall));
    const lean = sw * this.thrRider; // (the rider's lean: Redwood's cap never holds the nose up, see thrRider)
    const trim = lean >= 0 ? lean * TAIL_TRIM_FWD : lean * TAIL_TRIM_BACK;
    const mom = TAIL_MOMENTUM * smoothstep(TAIL_MOM_V[0], TAIL_MOM_V[1], sa);
    this.tailRel = theta - trim - mom;
    this.tailNeed = Math.max(0, (theta - TAIL_TOUCH - mom) / TAIL_TRIM_FWD);
    const dig = clamp((this.tailRel - TAIL_TOUCH) / TAIL_DIG, 0, 1);
    this.tailOn = dig > 0 ? this.tailOn + dt * Math.max(speed, TAIL_ONSET_V) : 0;
    const live = this.tailOn >= TAIL_ONSET ? Math.max(dig, 0.15) : 0; // (a scrape is heard from the first: never a whisper)
    const was = this.faceScrape;
    this.tailLive = live > 0; // (the turn lock's onset: TAIL_TURN_*)
    this.faceScrape = damp(this.faceScrape, live, live > this.faceScrape ? 14 : 6, dt);
    this.tailScrape = this.faceScrape; // (the quick stop's slam may raise it after: QS_SCRAPE)
    // (moving, a scrape under TAIL_SAFE is ridden out; slowing to a stop that allowance goes, and the fill quickens)
    const moving = smoothstep(TAIL_SLOW_V[0], TAIL_SLOW_V[1], sa);
    const safe = TAIL_SAFE * moving;
    const excess = live > 0 ? Math.max(0, dig - safe) / (1 - safe) : 0;
    if (excess > 0) this.tailLoad += dt * TAIL_RATE * excess * (1 + TAIL_SLOW * (1 - moving));
    else this.tailLoad = Math.max(0, this.tailLoad - (live > 0 ? TAIL_HOLD_DRAIN : TAIL_DRAIN) * dt);
    // the face, for the voices: where it began, what was said, whether it was ridden out
    this.tailSteep = fall >= TAIL_FACE ? this.tailSteep + dt * speed : 0;
    if (!this.tailFace && this.tailSteep >= TAIL_FACE_LEN) {
      this.tailFace = true;
      this.tailFaceTop = this.y + TAIL_FACE * TAIL_FACE_LEN;
      this.tailFaceSaid = 0;
    }
    // dropping in: a face just ahead (TAIL_FACE over TAIL_FACE_LEN, TAIL_AHEAD_T s of travel or TAIL_AHEAD m on) and the
    // tail not dragging yet, once a face: the moment for the commit shout, before the drag (only while onTail listens)
    // (re-armed once on easy ground with no face ahead, or when the face is ridden out below)
    if (this.onTail && !this.tailFace && (!this.tailDropSaid || fall < TAIL_FACE_END)) {
      const a = Math.max(TAIL_AHEAD, TAIL_AHEAD_T * sa);
      const fallAt = (d) => (surfaceHeight(this.x + sn * (d - TAIL_SPAN), this.z + cs * (d - TAIL_SPAN)) - surfaceHeight(this.x + sn * (d + TAIL_SPAN), this.z + cs * (d + TAIL_SPAN))) / (2 * TAIL_SPAN);
      const ahead = fallAt(a) >= TAIL_FACE && fallAt(a + TAIL_FACE_LEN / 2) >= TAIL_FACE && fallAt(a + TAIL_FACE_LEN) >= TAIL_FACE;
      if (!ahead) this.tailDropSaid = false;
      else if (!this.tailDropSaid && this.faceScrape < 0.15 && fall < TAIL_FACE) { // (still above it: not placed mid-face)
        this.tailDropSaid = true;
        this.onTail('dropin');
      }
    }
    if (this.tailFace) {
      if (was < 0.15 && this.faceScrape >= 0.15 && !(this.tailFaceSaid & 1)) {
        this.tailFaceSaid |= 1;
        if (this.onTail) this.onTail('scrape');
      }
      if (fall < TAIL_FACE_END) {
        this.tailFace = false;
        this.tailDropSaid = false;
        if (this.tailFaceTop - this.y >= TAIL_FACE_FALL && this.onTail) this.onTail('clear');
      }
    }
    if (this.tailLoad >= 1) {
      this.tailLoad = 1;
      this.tailFace = false;
      this.tailTurnFall = false;
      this.crash('tail');
      return 0;
    }
    return TAIL_DRAG * this.faceScrape * smoothstep(0.1, 1, speed);
  }

  /**
   * The turn lock of a dragging tail (TAIL_TURN_*), on the ground with `tailDrag`, after `_tail`: returns the steer that
   * turns the board (this.steer exactly while it has never locked); a hard enough try throws the rider (cause 'tail').
   */
  _tailTurn(dt, input) {
    const live = this.tailLive || this.slamLive; // (a face's scrape, or the quick stop's slam: QS_LOCK)
    if (live) this.tailTurnSlam = !this.tailLive;
    this.tailTurnLock = live ? TAIL_TURN_HOLD : Math.max(0, this.tailTurnLock - dt);
    const a = Math.abs(input.steer || 0);
    if (this.tailTurnLock > 0) {
      this.tailTurnAge += dt;
      this.tailTurnGate = 0;
      if (a > TAIL_TURN_TRY) this.tailTurnTry = TAIL_TURN_HINT;
      else this.tailTurnTry = Math.max(0, this.tailTurnTry - dt);
      const free = TAIL_TURN_FREE + (TAIL_TURN_FREE_MIN - TAIL_TURN_FREE) * clamp(this.tailScrape, 0, 1); // (tailScrape: the face's, or the slam's drag)
      // (only while the scrape itself is on and past the grace: the hold after it, never)
      // (a rider pushing the stick forward is committing, the tail about to lift: the turn stays locked, the strain does not fill)
      const easy = 1 - smoothstep(TAIL_TURN_COMMIT[0], TAIL_TURN_COMMIT[1], this.travelSign * (this._thrSt || 0));
      if (live && this.tailTurnAge > TAIL_TURN_GRACE && a > free && easy > 0) this.tailTurnStrain += (easy * dt * Math.min(2, (a - free) / (TAIL_TURN_BAIL - free))) / TAIL_TURN_TIME;
      else this.tailTurnStrain = Math.max(0, this.tailTurnStrain - TAIL_TURN_DRAIN * dt);
      if (this.tailTurnStrain >= 1) {
        this.tailTurnStrain = 1;
        this.tailTurnFall = true;
        this.tailFace = false;
        this.crash('tail');
      }
      return 0;
    }
    this.tailTurnAge = 0;
    this.tailTurnTry = Math.max(0, this.tailTurnTry - dt);
    this.tailTurnStrain = Math.max(0, this.tailTurnStrain - TAIL_TURN_DRAIN * dt);
    if (this.tailTurnGate < 1) this.tailTurnGate = this.tailTurnGate > 0.995 ? 1 : damp(this.tailTurnGate, 1, TAIL_TURN_BACK, dt);
    return this.tailTurnGate === 1 ? this.steer : this.steer * this.tailTurnGate;
  }

  /** The sway of a dragging tail (see "Tail drag"): rolls the board (wobbleRoll) and returns the yaw rate it adds. */
  _tailSway(dt) {
    if (this.tailLoad <= 0) {
      this.tailT = 0;
      return 0;
    }
    this.tailT += dt;
    const w = (2 * Math.PI * SW_HZ * this.tailT) / this.clock;
    this.wobbleRoll += TAIL_WOB * this.tailLoad * Math.sin(w);
    return TAIL_WOB_YAW * this.tailLoad * Math.cos(w);
  }

  /** In the air the tail touches nothing: the scrape stops, the load drains, the onset starts over. */
  _tailAir(dt) {
    this.tailOn = 0;
    this.tailLive = this.slamLive = false;
    this.tailTurnLock = this.tailTurnAge = this.tailTurnStrain = 0; // (in the air the stick is the air's: see "Jumping")
    this.tailTurnGate = 1;
    this.tailTurnTry = Math.max(0, this.tailTurnTry - dt);
    this.faceScrape = damp(this.faceScrape, 0, 10, dt);
    this.tailScrape = this.faceScrape;
    this.tailLoad = Math.max(0, this.tailLoad - TAIL_DRAIN * dt);
  }

  /**
   * The deepest overlap of the rider's body with a solid tall enough to reach it, the board at (bx, bz)
   * (see "Body"), or null: _bodyBest, with the solid's kind. Nothing when every part is inside the
   * board's own footprint (upright: the board's test has said it all).
   */
  _bodyHit(bx, bz) {
    const pts = bodyPoints(this, _body);
    let reach = 0;
    for (const p of pts) reach = Math.max(reach, Math.abs(p.off) + p.r);
    if (reach <= BOARD_R) return null;
    // board +X is (cos yaw, -sin yaw) (the header's conventions)
    const lx = Math.cos(this.yaw);
    const lz = -Math.sin(this.yaw);
    let best = null;
    for (const p of pts) {
      if (Math.abs(p.off) + p.r <= BOARD_R) continue;
      const x = bx + lx * p.off;
      const z = bz + lz * p.off;
      const y = this.y + p.h;
      for (let i = 0, n = this.colliders.length; i <= n; i++) {
        const c = i < n ? this.colliders[i] : BOULDERS;
        if (i < n && c.board === false) continue; // (BOULDERS: the last one, once)
        const hit = c === BOULDERS ? boulderCollideAbove(x, z, p.r, y, _bh) : c.collideAbove ? c.collideAbove(x, z, p.r, y, _bh) : c.collide(x, z, p.r, _bh);
        if (!hit || (best && hit.depth <= best.depth)) continue;
        best = _bodyBest;
        best.nx = hit.nx;
        best.nz = hit.nz;
        best.depth = hit.depth;
        best.kind = c.kind;
        best.part = p.name;
      }
    }
    return best;
  }

  /** A solid passing close (see the header): fires onNearMiss as it comes abeam. */
  _nearMiss(dt) {
    this.nearCool -= dt;
    let best = false;
    _nearBest.depth = -1;
    for (const c of this.colliders) {
      if (c.collide(this.x, this.z, NEAR_R, _near) && _near.depth > _nearBest.depth) {
        Object.assign(_nearBest, _near);
        best = true;
      }
    }
    if (!best) {
      this.nearArmed = false;
      return;
    }
    const my = this.grounded ? this.yaw : this.moveYaw; // (the way the board is going: in the air its path, not its nose)
    const sn = Math.sin(my) * this.travelSign;
    const cs = Math.cos(my) * this.travelSign;
    // the normal points from the solid to the board: while the solid is ahead it opposes the way of travel
    if (sn * _nearBest.nx + cs * _nearBest.nz < 0) this.nearArmed = true;
    else if (this.nearArmed) {
      this.nearArmed = false;
      const sa = this.travelSign * this.v;
      if (this.consequence && !this.crashed && sa > NEAR_V && this.nearCool <= 0) {
        this.nearCool = NEAR_COOL * this.clock;
        // left of the way of travel (sn, cs) is (cs, -sn); the solid lies along -normal
        const side = -(_nearBest.nx * cs - _nearBest.nz * sn) > 0 ? 1 : -1;
        this.onNearMiss(sa, side, -_nearBest.nx, -_nearBest.nz);
      }
    }
  }

  /** Jump button. Called every step after the board has moved; `released` is the button let go this step. */
  _jump(dt, released) {
    this.releaseAge += dt;
    if (this.releaseAge <= BOOST_WINDOW * this.clock && this.fwdAge === 0) this.boostArm = true;
    if (this.boostDue > 0) {
      // the bonk went off before the push: it still counts inside the window
      if (this.boostArm && !this.grounded) this._boost(this.boostDue);
      else if (this.releaseAge > BOOST_WINDOW * this.clock || this.grounded) this.boostDue = 0;
    }
    if (this.jumpWait > 0) {
      this.jumpWait -= dt;
      // nothing turned up in time (steered round it, or it was further than it looked): just hop
      if (this.jumpWait <= 0) {
        if (this.grounded && (this.charge === 0 || this.preloadHop)) this._pop(0);
        else this._standUp(); // (in the air by then: the chance has gone; or preloaded, with no rock: PRELOAD_HOP)
      }
    }
    if (this.lipWait > 0) {
      // a preloaded release on plain ground (PRELOAD_HOP false): the wheel rolling off a lip within the window gets the lip
      // hop with its charge, as a release just after it would (LIP_LATE); otherwise the rider stands back up
      this.lipWait -= dt;
      if (!this.grounded && this.tuck === 0 && this.airTime <= LIP_LATE * this.clock && this._isLip()) {
        this.lipWait = this.preload = 0;
        this._lipHop(this.lipCharge);
      } else if (this.lipWait <= 0 || !this.grounded) this._standUp();
    }
    if (this.bufferAge !== Infinity) {
      // a tap in the air (jumpBuffer): touchdown within the window hops, a plain hop and never a bonk
      this.bufferAge += dt;
      if (this.bufferAge > this.jumpBuffer * this.clock) this.bufferAge = Infinity;
      else if (this.grounded && !this.jumpHeld && !this.landWait && this.tuck === 0 && this.jumpWait <= 0) {
        this.bufferAge = Infinity;
        if (Math.abs(this.v) >= JUMP_MIN_SPEED) {
          this.charge = 0;
          this.buffered++;
          this._pop(0);
        }
      }
    }
    if (!released) return;
    const charge = this.preload;
    this.jumpHold = 0;
    this.preload = 0;
    this.releaseAge = 0;
    this.boostArm = this.fwdAge <= BOOST_WINDOW * this.clock;
    this.boostDue = 0;
    if (this.varialT > 0) return; // (a release in a body varial's spin does nothing: the rider is off the deck)
    if (Math.abs(this.v) < JUMP_MIN_SPEED) return;
    if (!this.grounded) {
      // just rolled off a lip: a slightly late release still gets its hop, once (or a tap pressed in time: `coyote`)
      const coyote = this.pressCoyote && this.pressAge <= PRELOAD_TAP * this.clock;
      this.pressCoyote = false;
      if ((this.airTime <= LIP_LATE * this.clock || coyote) && this.tuck === 0) this._lipHop(charge);
      else if (this.jumpBuffer > 0 && this.pressAir && this.pressAge <= PRELOAD_TAP * this.clock) this.bufferAge = 0; // (a tap made in the air: kept for touchdown)
      return;
    }
    this.charge = charge;
    // let go just after meeting an obstacle: still a bonk, weaker the later it is
    if (this.contactAge <= BONK_LATE * this.clock) return this._pop(1 - 0.6 * (this.contactAge / (BONK_LATE * this.clock)));
    // let go just before one: the jump waits for the wheel to get there (the rider stays loaded)
    const sn = Math.sin(this.yaw);
    const cs = Math.cos(this.yaw);
    const reach = this.v * JUMP_EARLY * this.clock;
    const n = Math.ceil(6 * this.clock); // (the same spacing along a longer reach)
    for (let i = 1; i <= n; i++) {
      if (this.obstacles && obstacleAt(this.x + sn * reach * (i / n), this.z + cs * reach * (i / n)) > 0) {
        this.jumpWait = JUMP_EARLY * this.clock * (i / n) + 0.03;
        this.preload = charge;
        return;
      }
    }
    if (charge > 0 && !this.preloadHop) {
      // preloaded, nothing to bonk: no ollie ("The board is to heavy for that."). The rider stays loaded for JUMP_EARLY in
      // case the wheel is about to roll off a lip (then the lip hop, with the charge), and otherwise stands back up.
      this.lipWait = JUMP_EARLY * this.clock;
      this.lipCharge = charge;
      this.preload = charge;
      this.charge = 0;
      return;
    }
    this._pop(0);
  }

  /**
   * The Trick button (see the header): a press, taken at the next step. Only with `bodyVarial`, not crashed, not in a spin
   * already. In the air: the spin starts. On the ground: a plain hop (V_HOP, no charge, never a bonk or a boost) and the
   * spin with it; standing still (under JUMP_MIN_SPEED, where nothing hops) the spin alone, the board staying put.
   */
  trick() {
    if (this.bodyVarial && !this.crashed && this.varialT === 0) this.trickDue = true;
  }

  _trick() {
    this.trickDue = false;
    if (!this.bodyVarial || this.varialT > 0 || this.landWait) return; // (a hard landing waiting for its pull: no trick)
    // whatever the jump button was doing is dropped: the trick's hop is its own (never a bonk, a lip hop or a stand-up)
    this.jumpWait = this.lipWait = 0;
    this.charge = this.preload = this.jumpHold = 0;
    this.boostDue = 0;
    this.bufferAge = Infinity;
    if (this.grounded && Math.abs(this.v) >= JUMP_MIN_SPEED) {
      this.contactAge = Infinity;
      this._pop(0);
      this.tricks++;
    }
    this._varialGo();
  }

  /** Start a body varial (see the header): the rider leaves the deck and spins (the board on as it was going: rolling, or in the air). */
  _varialGo() {
    if (this.varialT > 0) return;
    this.varialT = VARIAL_TIME * this.clock;
    this.varial = 1e-6; // (begun: rider.js reads > 0)
    this.varialGrace = 0;
    this.varialDue = false;
    this.preload = this.charge = 0;
    if (this.onVarial) this.onVarial('start');
  }

  /** The varial under way, its landing, and the grace after it (see the header). Called at the top of step while any is on. */
  _varialStep(dt) {
    if (this.varialT > 0) {
      const T = VARIAL_TIME * this.clock;
      this.varialT = Math.max(0, this.varialT - dt);
      this.varial = this.varialT > 0 ? Math.max(1e-6, 1 - this.varialT / T) : 0;
      if (this.varialT > 0) return;
      // down on the deck facing the other way
      this.stance = -this.stance;
      this.varials++;
      this.varialGrace = VARIAL_GRACE * this.clock;
      if (this.onVarial) this.onVarial('land');
      return;
    }
    if (this.varialGrace > 0) {
      this.varialGrace -= dt;
      if (this.varialGrace > 0) return;
      this.varialGrace = 0;
      this.varialDue = true;
    }
    if (!this.varialDue || !this.grounded) return; // (in the air by then: judged on touchdown)
    this.varialDue = false;
    // still leaning the way the stick drove before the spin, against the way of travel: down
    if (this.travelSign * this.v > VARIAL_SAFE_V && this.travelSign * this._thrSt < -VARIAL_WRONG) this.crash('varial');
  }

  /** The hop added in the air just off a lip (LIP_LATE, coyote, or a preloaded release that waited for the lip: lipWait). */
  _lipHop(charge) {
    const up = V_HOP * (1 + PRELOAD_GAIN * charge);
    this.fvy += up;
    this.lastUp = up;
    this.vy = this.fvy;
    this.tuck = 1;
    this.lastPop = 0;
    this.lastCharge = charge;
    this.boosted = false;
    this.ready = 0;
    if (this.onPop) this.onPop(up, 0, charge);
  }

  /**
   * The wheel has just left the ground by itself: is this a lip (a kicker, a drop, a berm jump's boulder) or only the crest
   * of a roller? A lip is ground that falls away from the board's own flight: LIP_GAP below it LIP_LOOK s on.
   */
  _isLip() {
    const tau = LIP_LOOK * this.clock;
    const my = this.moveYaw;
    const d = this.v * tau;
    const fly = this.fy + this.fvy * (tau / this.pace) - 0.5 * G * (tau / this.pace) ** 2;
    return fly - surfaceHeight(this.x + Math.sin(my) * d, this.z + Math.cos(my) * d) > LIP_GAP;
  }

  /** A preloaded release with nothing to bonk or pop off (PRELOAD_HOP false), or a wait for a rock that never came: the rider stands up. */
  _standUp() {
    if (this.preload > 0 || this.charge > 0 || this.lipWait > 0) this.stoodUp++;
    this.lipWait = 0;
    this.preload = this.charge = 0;
  }

  /** Leave the ground. `bonk` 0..1 is how well the release was timed against an obstacle; the charge is this.charge. */
  _pop(bonk) {
    const speed = Math.abs(this.v);
    const charge = this.charge;
    const full = bonk * BONK_KICK * (this.contactH / BONK_REF_H) * smoothstep(1.5, 5, speed); // (the quality onPop reports: before the fade)
    const kick = full * bonkFade(speed);
    const up = Math.min(UP_MAX, (V_HOP + kick) * (1 + PRELOAD_GAIN * charge));
    this.jumpWait = 0;
    this.contactAge = Infinity;
    this.charge = 0;
    this.preload = 0;
    this.fvy = Math.max(this.fvy, 0) + up;
    this.lastUp = up;
    this.fy = this.groundY + this.bump + 0.04; // clear of the leg-compression band: airborne now
    this._takeoff(this.x, this.z, this.fy);
    this.grounded = false;
    this.airTime = 0;
    this.y = this.fy;
    this.vy = this.fvy;
    this.bump = 0;
    this.tuck = 1;
    this.lastPop = bonk > 0 ? full / BONK_KICK : 0; // (the toast, hit stop and rumble read this: the fade takes only air, bonkFade)
    this.lastCharge = charge;
    this.boosted = false;
    this.ready = bonk > 0 ? charge : 0;
    if (this.onPop) this.onPop(up, this.lastPop, charge);
    if (bonk > 0) {
      if (this.boostArm) this._boost(bonk);
      else if (this.releaseAge <= BOOST_WINDOW * this.clock) this.boostDue = bonk;
    }
  }

  /** The bonk boost: the stick pushed forward as the button was let go (see the header). `q` is the bonk's timing quality. */
  _boost(q) {
    this.boostDue = 0;
    this.boostArm = false;
    this.boosted = true;
    this.ready = 1;
    const more = Math.max(0, Math.min(BOOST_UP * q, UP_MAX - this.lastUp)); // (the jump's own lift stays within UP_MAX)
    this.lastUp += more;
    this.fvy += more;
    this.vy = this.fvy;
    const dir = this.v >= 0 ? 1 : -1;
    this.v += dir * BOOST_V * q * (1 - smoothstep(PUMP_FAST, V_PUSHBACK, Math.abs(this.v)));
    if (this.onBoost) this.onBoost(q);
  }

  get speedMph() {
    return Math.abs(this.v) * 2.23694;
  }
  get speedKph() {
    return Math.abs(this.v) * 3.6;
  }
}
