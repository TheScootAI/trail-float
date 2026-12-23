// Onewheel dynamics.
//
// A Onewheel is an inverted pendulum on a single driven wheel: the rider's lean sets
// the traction force the motor must supply to keep the board level, so "lean = throttle".
// What the sim models:
//   * traction acceleration from fore/aft lean, limited by motor torque and power,
//   * coasting: gravity along the slope, rolling resistance (much higher off-trail), air drag,
//   * the board's speed warnings, as the owner specified them for a GT-S: pushback (the nose lifts,
//     one beep) from 22 mph, the haptic buzz from 25 mph growing toward the nosedive, and the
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
//     and hard, a wipe-out ('rut'): see "Ruts" below,
//   * trunk collisions and wipe-outs,
//   * consequence (see "Consequence" below): a knock costs more above 15 mph and wobbles the
//     board; a glancing knock above 22 mph starts a speed wobble that throws a rider who keeps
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
//   * the speed wobble: a glancing hit taken faster than V_PUSHBACK (22 mph) along the way of travel
//     (only on a rock of SW_MIN_H or taller, SW_SIDE off centre or more: about 0.5 a km at 24 mph) starts
//     a growing oscillation (SW_HZ, from SW_A0; only a SW_SHOW fifth of its roll and yaw is shown) that grows while the rider keeps leaning toward
//     the way of travel more than SW_EASE of full and the board stays over SW_SAVE_V; at SW_CRASH the
//     rider goes down hard (cause 'wobble', 1.6 to 2.3 s after the hit: SW_A0_RANGE). Easing off (or slowing)
//     saves it: from then it dies away in about half a second. `wobbleFalls` false (the friends) never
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
//   * a release on plain ground is a small hop (V_HOP, a tap exactly that);
//   * a release as the wheel meets a rock or root, from JUMP_EARLY before contact to BONK_LATE
//     after it, is a bonk: the obstacle throws the board up, more for a taller obstacle and more
//     the closer the release is to the moment of contact. Still holding when the wheel gets there
//     is riding into it unprepared;
//   * a release on a kicker lip or the edge of a drop adds the hop to the launch the ground
//     already gives, and still counts up to LIP_LATE after the wheel has left it;
//   * a bonk with the stick pushed forward (input.kick > KICK_FWD along the way of travel) within
//     BOOST_WINDOW either side of the release gets BOOST_UP more lift and BOOST_V more speed (gone
//     by pushback speed). input.kick is the throttle stick itself (input.js); Redwood (Easy) has
//     no throttle stick and sends 0 (controls.js redwoodInput). What the jump itself gives (hop,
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
//     unchanged. Only the player's raw stick counts (input.kick: Redwood and the friends send none).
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
// Conventions (the one place they are defined; other modules refer here):
//   * heading = (sin yaw, 0, cos yaw); yaw 0 points down +z. With y up this frame is
//     right-handed, so INCREASING yaw turns LEFT as seen from behind the rider.
//   * board frame: +Z nose, +Y up, +X the left of the nose (the rider's heel side).
//   * steer > 0 means "turn right relative to the direction of travel", riding forward
//     or switch, so yawRate = -steer * rate in both cases.
//   * lean > 0 tips toward board +X; latAccel is the acceleration along board +X.
//   * v is signed along the nose; travelSign is +1 riding forward, -1 riding switch.

import { surfaceHeight, nearestTrail, obstacleAt, waterAt, trailAhead, trailDX, trailX, trailHeading, trailLength, steepAhead, rutAhead, wanderOnly, TRAIL_HALF_WIDTH } from '../world/land.js';
import { skillWide, skillWall } from '../world/skillplan.js';
import { brushDepth, brushStrength } from '../world/brushplan.js';
import { BOULDERS, laneBend, slabAt, slowAhead, splitShape, trailLane } from '../world/slowplan.js';
import { clamp, damp, smoothstep, wrapAngle } from '../util.js';
import { WHEEL_R } from './dims.js';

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
export const V_PUSHBACK = 9.83; // m/s (22 mph) where speed pushback (and its one beep) begins on a GT-S
export const V_BUZZ = 11.18; // m/s (25 mph) where the haptic buzz begins
export const V_NOSE = 13.41; // m/s (30 mph): the nosedive on the flat ...
export const V_NOSE_DOWN = 14.31; // ... (32 mph) going downhill ...
export const V_NOSE_UP = 12.52; // ... (28 mph) going uphill
export const NOSE_GRADE = 0.1; // grade (rise per metre along the way of travel) at which the down / up figures hold in full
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
export const A_LAT_TRAIL = 6.0; // m/s^2 available cornering grip on the tread
const A_LAT_OFF = 4.2;
const PIVOT_RATE = 2.3; // rad/s yaw authority near standstill
const CRASH_IMPACT = 6.2; // m/s landing speed normal to ground that throws the rider
export const LAND_READY = 0.8; // m/s more a rider takes on landing from a preloaded or boosted bonk: they meant it and land with their legs ready (`ready`)
const SLOPE_HOLD = 0.72; // fraction of the slope a neutral rider holds without thinking
const CRASH_TREE = 3.2; // m/s into a trunk
const MIN_AIR_SPEED = 2.2; // m/s below which the board cannot take off
export const V_HOP = 1.9; // m/s upward from a jump on plain ground (about 18 cm of air)
export const BONK_KICK = 2.0; // m/s more from a perfectly timed bonk off a 16 cm rock
const BONK_REF_H = 0.16;
export const JUMP_EARLY = 0.14; // s a press may come before the wheel reaches the obstacle
export const BONK_LATE = 0.1; // s after contact that a press still counts, fading to 40%
export const LIP_LATE = 0.12; // s after rolling off a lip that a press still adds the hop
const JUMP_MIN_SPEED = 1.2; // m/s: no hopping on the spot
export const PRELOAD_TAP = 0.12; // s held before the preload begins: a tap is a plain hop (the suite's taps are 0.08 to 0.1 s)
export const PRELOAD_TIME = 0.6; // s held (on the ground) for a full preload
export const PRELOAD_GAIN = 0.15; // a full preload makes the launch this much bigger (hop and bonk alike)
export const KICK_FWD = 0.5; // the throttle stick past this toward the way of travel is "pushed forward"
export const BOOST_WINDOW = 0.15; // s either side of the release the push counts for the bonk boost
export const BOOST_UP = 0.3; // m/s more lift from a boosted bonk (times its timing quality)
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
export const UP_MAX = 5.15; // m/s: the most a jump gives, boost included (about 1.35 m of air over level ground); a kicker's own launch comes on top
const STEP_MAX = 0.3; // m: the tallest step in the surface the wheel will climb
const GRAZE = 1.2; // m/s into the side of a skills feature's timber below which the board slides along it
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
export const SW_HZ = 5; // the speed wobble's frequency
export const SW_A0 = 0.1; // rad of roll a speed wobble starts at (a glancing 18 cm rock at 22 mph; more the taller and the faster ...)
export const SW_A0_RANGE = [0.07, 0.13]; // ... but within this: it throws a rider who holds on after 1.6 to 2.3 s, never sooner
export const SW_GROW = 0.95; // 1/s it grows at while the throttle stays on
export const SW_CRASH = 0.6; // rad of roll that throws the rider
export const SW_EASE = 0.3; // lean toward the way of travel at or under this eases off and saves it
export const SW_SAVE_V = 8.05; // m/s (18 mph): slowed below this it dies away too (not 22: the knock alone takes a glancing hit at 22 to 20)
const SW_TAU = 0.15; // s: how fast a saved wobble dies away
export const SW_SHOW = 0.2; // what is SHOWN of the speed wobble's roll and yaw (the owner: "WAAAAAAY to much wobble ... Just a little is needed"): swA and SW_CRASH stay the logic, the board, rider and heading show a fifth; the HUD and the haptics carry the warning
export const SW_MIN_H = 0.16; // m: only a rock this tall starts one ...
export const SW_SIDE = 0.55; // ... and only where the wheel meets it more than this fraction of its half-extent off centre (a clearly glancing hit)
const SW_YAW = 1.5; // rad/s of yaw per rad of roll in a speed wobble (kept small: the chase camera aims along the heading)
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
// Slow areas (world/slowplan.js). A boulder garden's boulders are solid: run into like a trunk (CRASH_TREE,
// cause 'rock'), checked by every board itself. A split's island is ferns and grass: ISLAND_DRAG * speed
// once the wheel is well onto it, on top of the off-tread roll. A ford: the water's own drag (WADE_DEPTH),
// and its slabs ride as a rock does (a bump on the surface), but a wheel rolling onto one under SLAB_SAFE
// just rolls up its rounded rim: the knock is for meeting one fast.
export const ISLAND_DRAG = 0.6; // 1/s: at 7 m/s 4.2 m/s^2 of braking, with the off-tread roll 5.4
export const SLAB_SAFE = 3.4; // m/s: slower onto a slab and it knocks nothing
export const V_FORD = 2.6; // m/s: followers through a ford (slab to gravel and back)
export const V_BOULDER = 3.6; // m/s: ... through a boulder garden's slalom
export const V_SPLIT = 5.0; // m/s: ... down one path of a split (0.8 m wide)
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
export const RUT_SAFE = 3.4; // m/s (7.6 mph): slower than this a crossing does nothing ...
export const RUT_HARD = 5.4; // ... and from this (12 mph) it counts in full
const RUT_CLIMB = 0.02; // m/s: the rate the surface under the wheel must rise (or fall) to count as climbing (or past the crest)
export const RUT_KICK_MIN = 0.02; // m^2/s: smaller crossings are not felt
export const RUT_BAIL = 0.2; // one crossing this hard throws the rider
export const RUT_STACK = 0.32; // ... and so do kicks piling up to this
const RUT_DECAY = 2.2; // 1/s: how fast the pile goes down
const RUT_WOB = 6; // severity of the wobble per unit of kick (a 0.15 kick rocks the board and rider about 4 degrees)
const RUT_YAW = 0.5; // rad per unit of kick the nose is turned back toward the groove's line
const RUT_SCRUB = 0.5; // share of the speed lost per unit of kick
// On a long steep's face the rider no longer holds the slope without thinking: the unconscious hold
// (SLOPE_HOLD) is held to what a grade of 0.22 would ask, so beyond that the face pulls the board on
// unless the rider leans back and brakes (only where there are ruts, so nowhere else rides differently).
const RUT_HOLD = Math.sin(Math.atan(0.22));

const _g = { h: 0, d: 0, s: 0, q: 0, b: 0, r: 0, g: 0, deck: null };
const _bs = { h: 0, d: 0, s: 0, q: 0, b: 0, r: 0, g: 0, deck: null, under: 0 };
/** The riding surface at (x, z) with any skills feature's timber left out: the ground beside it. */
function besideH(x, z) {
  const y = surfaceHeight(x, z, _bs);
  return _bs.deck ? _bs.under : y;
}
const _hit = { nx: 0, nz: 0, depth: 0 };
const _ob = { ob: null };
const _water = { level: 0, depth: 0 };
const _sp = { w: 0, c: 0, rw: 0.8, island: 0 };
const _slab = { ob: null };
const _adv = { h: 0, d: 0, s: 0, q: 0, b: 0, deck: null };
const _wall = { nx: 0, nz: 0 };
const _near = { nx: 0, nz: 0, depth: 0 };
const _nearBest = { nx: 0, nz: 0, depth: 0 };

/** Steering input that turns the board toward a heading `yawError` radians away. */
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
  const b = bendsAhead(s);
  return Math.min(b ? b.limit : Infinity, steepSpeed(s), rutSpeed(s), slowSpeed(s));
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
  return Math.sqrt(V_ROLL * V_ROLL + 2 * STEEP_BRAKE * Math.max(0, dist));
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
    this.onPop = null; // (upward speed, bonk quality 0..1, preload 0..1): a jump left the ground
    this.onBoost = null; // (bonk quality): a bonk got the forward-stick boost
    this.consequence = true; // false: knocks as before 2026-11-30, no wobble, no speed wobble, no near misses (see the header)
    this.wobbleFalls = true; // false: never a speed wobble (the friends)
    this.onWobble = null; // ('start' | 'saved'): a speed wobble began, or the rider saved it
    this.onNearMiss = null; // (speed, side +1 left / -1 right of the way of travel, dirX, dirZ toward the solid)
    this.nearCool = 0; // s until the next near miss may fire
    this.onStick = null; // (impactSpeed): a landing that would have crashed was saved by pulling back (LAND_PULL)
    this.onRut = null; // (kick): a rut crossing rocked the board (see "Ruts")
    this.rutFalls = true; // false: rut crossings rock this board but never throw its rider (the friends)
    this.reset(s);
  }

  /** Stand the board on the trail at parameter s, stationary and upright. */
  reset(s) {
    // on the trail's centre line, or in a boulder garden's corridor / on a split's path (world/slowplan.js trailLane)
    const lane = trailLane(s);
    const ldx = trailDX(s);
    const linv = 1 / Math.sqrt(1 + ldx * ldx);
    this.x = trailX(s) + linv * lane;
    this.z = s - ldx * linv * lane;
    this.y = surfaceHeight(this.x, this.z);
    // free-fall body tracked alongside the ground (see _advance)
    this.fy = this.groundY = this.y;
    this.fvy = 0;
    this.yaw = trailHeading(s);
    this.steer0 = 0; // the steer held as the wheel left the ground: the carve that carries on in the air
    this.moveYaw = this.yaw; // the way the board travels over the ground: the nose's on the ground, its own in the air
    this.slip = 0; // rad: the slip angle of the last touchdown (|nose - way of travel|)
    this.v = 0; // signed speed along the nose (m/s)
    this.vy = 0;
    this.travelSign = 1;
    this.grounded = true;
    this.airTime = 0;
    this.thr = 0; // smoothed fore/aft lean -1..1
    this.steer = 0; // smoothed side lean -1..1
    this.lean = 0; // body roll into the turn (rad)
    this.pitch = 0; // board pitch, + = nose up (rad)
    this.cross = 0; // tangent of the surface's cross slope, + where it rises toward board +X (smoothed)
    this.bank = 0; // ...as an angle (rad): what the board sits on
    this.pump = 0; // m/s^2 the rider is getting from pumping right now
    this.rut = 0; // 0..1: how far down into a rut the wheel is (land.js "Long steeps")
    this.rutH = 0; // m: the ruts' height under the wheel last step
    this.rutUp = false; // the wheel is climbing over a ridge: since rutBase, up to rutPeak, at most rutVa across the groove's line
    this.rutBase = this.rutPeak = this.rutVa = 0;
    this.rutSide = 0; // +1: crossing toward board +X (the side the rider is rocked toward)
    this.rutTurn = 0; // the sign of the nose's angle off the groove's line, during that climb
    this.rutStress = 0; // kicks piling up (RUT_STACK), fading at RUT_DECAY
    this.rutKick = 0; // the last kick (for the camera and the tests)
    this.inRuts = false; // the wheel is in ruts (the HUD's warning)
    this.deck = null; // the skills feature whose timber the wheel is on (world/skillplan.js), or null
    this.under = null; // ...as of the last move (_advance)
    this.pushback = 0; // 0..1
    this.overload = 0; // 0..1 -> nosedive at 1
    this.grade = 0; // smoothed grade along the way of travel (+ climbing), what the nosedive speed reads
    this.noseV = V_NOSE; // the nosedive speed on that grade (m/s)
    this.beep = false; // over pushback speed (or deep in duty pushback): the board's one beep is due on the rising edge
    this.haptic = 0; // 0..1 the haptic buzz: from V_BUZZ, full at the nosedive speed or as overload builds
    this.landing = 0; // decaying landing impulse for animation / camera
    this.crashed = false;
    // jumping and obstacles (see the header)
    this.bump = 0; // height of the rock / root under the wheel right now
    this.jumpHeld = false;
    this.jumpWait = 0; // > 0 while a press is waiting for the obstacle just ahead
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
    this.reset(_g.s);
  }

  /** Rut crossings (see "Ruts" at the top): called on the ground every step, after the steering. */
  _ruts(dt, speed) {
    this.rutStress *= Math.exp(-RUT_DECAY * dt);
    this.inRuts = _g.r > 0.3;
    const rh = _g.r > 0 ? _g.rh : 0;
    const rate = (rh - this.rutH) / dt;
    this.rutH = rh;
    if (_g.r <= 0) {
      this.rutUp = false;
      return;
    }
    if (rate > RUT_CLIMB && !this.rutUp) {
      this.rutUp = true;
      this.rutBase = rh - rate * dt;
      this.rutPeak = rh;
      this.rutVa = 0;
    }
    if (!this.rutUp) return;
    this.rutPeak = Math.max(this.rutPeak, rh);
    // the nose's angle off the groove's line (either way along it: riding switch is the same)
    let e = wrapAngle(this.yaw - trailHeading(_g.s) - _g.ra);
    if (e > Math.PI / 2) e -= Math.PI;
    else if (e < -Math.PI / 2) e += Math.PI;
    const va = Math.abs(this.v * Math.sin(e));
    if (va >= this.rutVa) {
      this.rutVa = va;
      this.rutTurn = Math.sign(e);
      this.rutSide = Math.sign(e) * (this.v >= 0 ? 1 : -1); // (moving toward the left of the line: board +X)
    }
    if (rate >= -RUT_CLIMB) return;
    // past the crest: score the crossing
    this.rutUp = false;
    const kick = this.rutVa * (this.rutPeak - this.rutBase) * smoothstep(RUT_SAFE, RUT_HARD, speed);
    if (kick < RUT_KICK_MIN) return;
    this.rutKick = kick;
    this.rutStress += kick;
    if (this.swA === 0 && RUT_WOB * kick >= this.wob) {
      // (the knock's wobble, "Consequence": it rocks the deck and the rider, and dies away by itself)
      this.wob = RUT_WOB * kick;
      this.wobT = 0;
      this.wobSign = this.rutSide;
    }
    this.yaw = wrapAngle(this.yaw - this.rutTurn * RUT_YAW * kick);
    this.v *= 1 - Math.min(0.5, RUT_SCRUB * kick);
    if (this.onRut) this.onRut(kick);
    if (this.rutFalls && (kick > RUT_BAIL || this.rutStress > RUT_STACK)) this.crash('rut');
  }

  crash(cause) {
    if (this.crashed) return;
    this.crashed = true;
    this.crashCause = cause;
    this.haptic = 0;
    this.beep = false;
    if (this.onCrash) this.onCrash(cause, this.v);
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
      this.jumpWait = 0;
      this.jumpHold = this.preload = this.boostDue = 0;
      this.wobbleRoll = damp(this.wobbleRoll, 0, 6, dt);
      this.wob = this.swA = this.speedWobble = 0;
      this.landWait = null;
      this.absorb = 0;
      return;
    }

    // --- rider input is a body lean, which takes time to develop
    this.thr = damp(this.thr, input.thr, Math.abs(input.thr) > Math.abs(this.thr) ? 4.5 : 7, dt);
    this.steer = damp(this.steer, input.steer, Math.abs(input.steer) > Math.abs(this.steer) ? 6 : 8, dt);
    const jumpReleased = !input.jump && this.jumpHeld;
    this.jumpHeld = !!input.jump;
    if (this.jumpHeld) {
      if (this.grounded) this.jumpHold += dt; // (in the air the charge holds where it was)
      this.preload = clamp((this.jumpHold - PRELOAD_TAP) / (PRELOAD_TIME - PRELOAD_TAP), 0, 1);
    }
    this.fwdAge = (input.kick || 0) * this.travelSign > KICK_FWD ? 0 : this.fwdAge + dt;
    this._pull(dt, -(input.kick || 0) * this.travelSign);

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
    this.brush = brushDepth(_g.s, _g.d);
    this.brushRun = brushStrength(_g.s); // (0..1: in a run at all, for the sound of the leaves)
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
      const inLean = sw * input.thr;
      if (sa > this.noseV && inLean > 0) this.overload += dt * (NOSE_RATE[0] + NOSE_RATE[1] * (sa - this.noseV));
      else this.overload -= dt * 0.9;
      this.overload = clamp(this.overload, 0, 1);
      // the warnings (Sound._warn, haptics() in main.js and the HUD all read these two)
      // (the beep stays due until the speed is 1 mph back under, so hovering at 22 beeps once)
      if (sa >= V_PUSHBACK || this.pushback > 0.3) this.beep = true;
      else if (sa < V_PUSHBACK - 0.45 && this.pushback < 0.1) this.beep = false;
      this.haptic = Math.max(clamp((sa - V_BUZZ) / (this.noseV - V_BUZZ), 0, 1), clamp((this.overload - 0.15) / 0.75, 0, 1));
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
      const resist = roll + DRAG * speed * speed + BRUSH_DRAG * inBrush * speed + ISLAND_DRAG * this.island * speed;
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
      const vPrev = this.v;
      this.v += ax * dt;
      // resistance can't reverse the direction of travel within a step
      if (Math.abs(this.thr) < 0.08 && vPrev !== 0 && Math.sign(this.v) !== Math.sign(vPrev) && coastG < resist + 0.35) this.v = 0;
      this.accel = ax;

      // --- steering
      const grip = A_LAT_TRAIL + (A_LAT_OFF - A_LAT_TRAIL) * (1 - this.onTrail);
      // The bank: gravity along a cross slope is g * cross toward board -X. Turning that way the
      // surface carries so much of the turn; turning up the slope the tyre has that much less.
      const bank = Math.sign(this.cross) * Math.max(0, Math.abs(this.cross) - BANK_DEAD); // tangent, less the dead band
      const tb = G * bank;
      const toX = -this.steer * dir; // > 0: the turn asked for accelerates toward board +X
      // (the banked-turn law: with friction mu = grip / g on a bank of tangent t the surface holds
      // g (mu + t) / (1 - mu t) across the turn; g (mu + t) for a small bank, and half as much
      // again at 30 degrees, which is what lets a tall wall hold a tight turn)
      const mu = grip / G;
      const tt = -Math.sign(toX) * bank; // > 0: the bank is behind this turn
      const cap = Math.max(grip * BANK_MIN_GRIP, (G * (mu + tt)) / (1 - mu * Math.min(tt, BANK_MAX)));
      const rate = Math.min(PIVOT_RATE, cap / Math.max(speed, 0.1));
      this.yawRate = -this.steer * rate;
      // a rider who is not steering is drawn a little way downhill (never much: SIDE_PULL)
      if (tb !== 0) this.yawRate -= (SIDE_PULL * tb * (1 - Math.abs(this.steer)) * this.v) / Math.max(this.v * this.v, 4);
      // a rut (land.js "Long steeps"): its walls turn a wheel that is not being steered back down into
      // it, and its floor holds the wheel along it. Steering is how you get out: the more you steer,
      // the less of either.
      this.rut = 0;
      if (_g.r > 0) {
        const wall = clamp((surfaceHeight(this.x + cs * RUT_E, this.z - sn * RUT_E) - surfaceHeight(this.x - cs * RUT_E, this.z + sn * RUT_E)) / (2 * RUT_E), -RUT_WALL, RUT_WALL); // + rising toward board +X
        const free = 1 - Math.abs(this.steer);
        this.yawRate -= (RUT_PULL * G * wall * free * this.v) / Math.max(this.v * this.v, 4);
        if (_g.g > 0) {
          let e = wrapAngle(trailHeading(_g.s) + _g.ra - this.yaw); // (the groove's own line: it may run across the tread)
          if (Math.abs(e) > Math.PI / 2) e = wrapAngle(e + Math.PI); // (riding it switch)
          this.yawRate += RUT_ALIGN * _g.g * free * free * e;
        }
        this.rut = _g.g;
      }
      this._ruts(dt, speed);
      if (this.crashed) return;
      this.latAccel = this.yawRate * this.v; // (the wobble's own yaw is left out: it rocks the deck, not the rider's lean or the camera)
      this.yaw = wrapAngle(this.yaw + (this.yawRate + this._wobble(dt, input)) * dt);
      this.moveYaw = this.yaw;
      this.steer0 = this.steer;
      if (this.crashed) return;
      // carving scrubs a little speed: the part of the turn the tyre makes, not the part the bank carries
      this.v -= dir * Math.min(Math.abs(this.latAccel), Math.abs(this.latAccel + tb)) * 0.035 * dt * Math.min(1, speed);
    } else {
      this._wobble(dt, input); // (in the air it goes on dying away, or growing; its yaw is not applied: the wheel has nothing to wobble on)
      if (this.crashed) return;
      // in the air: no drive; steering turns the path a touch, and past the takeoff carve twists the nose (see the header)
      const s0 = this.steer0;
      const carve = Math.sign(this.steer) === Math.sign(s0) ? Math.sign(s0) * Math.min(Math.abs(this.steer), Math.abs(s0)) : 0;
      this.moveYaw = wrapAngle(this.moveYaw - this.steer * AIR_CARVE * dt);
      const over = this.steer - carve; // (less a dead band: the small corrections of riding a line are not a twist)
      const twist = Math.sign(over) * Math.max(0, Math.abs(over) - AIR_TWIST_DEAD) / (1 - AIR_TWIST_DEAD);
      this.yawRate = -this.steer * AIR_CARVE - twist * (AIR_TWIST - AIR_CARVE);
      this.yaw = wrapAngle(this.yaw + this.yawRate * dt);
      this.v -= dir * DRAG * speed * speed * dt;
      this.accel = 0;
      this.latAccel = 0;
      this.pump = 0;
      this.rut = 0;
      this.overload = Math.max(0, this.overload - dt * 0.3); // (a hop at speed does not reset it: bumpy going at 32 mph is half in the air)
      this.haptic = Math.max(0, this.haptic - dt * 3);
    }

    this._advance(dt, true);
    if (this.crashed) return;
    this._jump(dt, jumpReleased);

    // --- attitude
    const targetLean = clamp(Math.atan2(this.latAccel, G), -0.62, 0.62) - this.steer * this.travelSign * 0.05 * (1 - Math.min(1, speed / 2));
    this.lean = damp(this.lean, targetLean, 9, dt);
    let targetPitch = -this.thr * 0.085 + this.pushback * 0.11 + this.slope * 0.45 - this.overload * this.overload * 0.2;
    if (!this.grounded) targetPitch = clamp(this.vy * -0.03, -0.25, 0.2);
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

  _advance(dt, canCrash) {
    const my = this.grounded ? this.yaw : this.moveYaw; // (in the air the board flies along its path, not its nose)
    const sn = Math.sin(my);
    const cs = Math.cos(my);
    const horiz = this.v * (this.grounded ? Math.cos(this.slope) : 1);
    let nx = this.x + sn * horiz * dt;
    let nz = this.z + cs * horiz * dt;

    if (canCrash && this.onNearMiss) this._nearMiss(dt);
    // trunks, boulders and logs (a boulder garden's are every board's own: world/slowplan.js, after the list)
    for (let i = 0, n = this.colliders.length; i <= n; i++) {
      const c = i < n ? this.colliders[i] : BOULDERS;
      if (i < n && c.board === false) continue; // (the copy of BOULDERS in a list is for the ragdoll: the board has already been run into them)
      const hit = c.collide(nx, nz, 0.2, _hit);
      if (!hit) continue;
      const vn = -(sn * hit.nx + cs * hit.nz) * this.v; // closing speed
      nx += hit.nx * hit.depth;
      nz += hit.nz * hit.depth;
      if (canCrash && vn > CRASH_TREE) {
        this.x = nx;
        this.z = nz;
        this.crash(c.kind);
        this.v *= -0.15;
        return;
      }
      if (vn > 0) this.v *= vn > 1 ? -0.25 : 0.6;
    }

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
    const hits = this.grounded || (edge && this.fy + this.fvy * dt < hNew);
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
    this.under = _adv.deck;
    const groundVy = (hNew - this.groundY) / dt;
    this.fvy -= G * dt;
    this.fy += this.fvy * dt;
    let impact = 0;
    const wasGrounded = this.grounded;
    // a slow board never leaves the ground: the rider just rides the bump out
    if (this.fy <= hNew || (wasGrounded && Math.abs(this.v) < MIN_AIR_SPEED)) {
      impact = Math.max(0, groundVy - this.fvy);
      this.fy = hNew;
      this.fvy = groundVy;
    }
    this.grounded = this.fy - hNew < (wasGrounded ? 0.035 : 0.0005);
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
      if (deep > 0) this.v *= 1 - Math.min(1, deep / WADE_DEPTH) * 3 * dt;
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
        if (this.onLand) this.onLand(impact);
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

  /** Track the deepest pull back on the throttle stick (`back` 0..1 along the way of travel) of the last LAND_PULL_BEFORE seconds. */
  _pull(dt, back) {
    const pulled = back >= LAND_PULL_MIN;
    if (pulled && (back >= this.pullAmt || this.pullAge > LAND_PULL_BEFORE)) {
      this.pullAmt = Math.min(1, back);
      this.pullAge = 0;
    } else this.pullAge += dt;
    if (this.pullAge > LAND_PULL_BEFORE) this.pullAmt = 0;
    if (this.absorb > 0) this.absorb = Math.max(0, this.absorb - dt / LAND_ABSORB_TIME);
    const w = this.landWait;
    if (w) {
      w.age += dt;
      if (w.impact <= w.limit + this._pullExtra(w.ready)) this._stick(w.impact);
      else if (w.age >= LAND_PULL_AFTER) {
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

  /** The wheel has just rolled onto a rock or root. */
  _meet(ob, canCrash) {
    this.contactAge = 0;
    this.contactH = ob.h;
    if (!canCrash) return;
    if (ob.type === 'slab' && Math.abs(this.v) < SLAB_SAFE && this.jumpWait <= 0) return; // (rolled onto at walking pace: up its rounded rim, nothing to it)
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
    if (over > 0) {
      const sev = (ob.h / WOB_REF_H) * Math.min(2.5, over / WOB_REF_V);
      this.yaw = this.moveYaw = wrapAngle(this.yaw + away * WOB_KICK * sev * (side ? 1.5 : 1)); // (the path turns with the nose: no slip angle to land on)
      if (this.swA === 0) {
        this.wob = sev;
        this.wobT = 0;
        this.wobSign = -away;
      }
    }
    if (side && offFrac > SW_SIDE && ob.h >= SW_MIN_H && this.wobbleFalls && sa > V_PUSHBACK && this.swA === 0) {
      this.swA = clamp(SW_A0 * (ob.h / WOB_REF_H) * (1 + 0.3 * (sa - V_PUSHBACK) / 1.34), SW_A0_RANGE[0], SW_A0_RANGE[1]);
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
      const env = Math.exp(-t / WOB_TAU);
      const w = 2 * Math.PI * WOB_HZ * t;
      roll += this.wobSign * WOB_ROLL * this.wob * env * Math.sin(w);
      yaw += this.wobSign * WOB_YAW * this.wob * env * Math.cos(w);
      if (t > 6 * WOB_TAU) this.wob = 0;
    }
    if (this.swA > 0) {
      this.swT += dt;
      const sa = this.travelSign * this.v;
      const lean = this.travelSign * input.thr;
      if (!this.swSaved && (lean <= SW_EASE || sa < SW_SAVE_V)) {
        this.swSaved = true;
        if (this.onWobble) this.onWobble('saved');
      }
      if (this.swSaved) this.swA *= Math.exp(-dt / SW_TAU);
      else this.swA *= Math.exp(dt * SW_GROW);
      const w = 2 * Math.PI * SW_HZ * this.swT;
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
        this.nearCool = NEAR_COOL;
        // left of the way of travel (sn, cs) is (cs, -sn); the solid lies along -normal
        const side = -(_nearBest.nx * cs - _nearBest.nz * sn) > 0 ? 1 : -1;
        this.onNearMiss(sa, side, -_nearBest.nx, -_nearBest.nz);
      }
    }
  }

  /** Jump button. Called every step after the board has moved; `released` is the button let go this step. */
  _jump(dt, released) {
    this.releaseAge += dt;
    if (this.releaseAge <= BOOST_WINDOW && this.fwdAge === 0) this.boostArm = true;
    if (this.boostDue > 0) {
      // the bonk went off before the push: it still counts inside the window
      if (this.boostArm && !this.grounded) this._boost(this.boostDue);
      else if (this.releaseAge > BOOST_WINDOW || this.grounded) this.boostDue = 0;
    }
    if (this.jumpWait > 0) {
      this.jumpWait -= dt;
      // nothing turned up in time (steered round it, or it was further than it looked): just hop
      if (this.jumpWait <= 0) {
        if (this.grounded) this._pop(0);
        else this.preload = this.charge = 0; // (in the air by then: the chance has gone, and the rider stands up)
      }
    }
    if (!released) return;
    const charge = this.preload;
    this.jumpHold = 0;
    this.preload = 0;
    this.releaseAge = 0;
    this.boostArm = this.fwdAge <= BOOST_WINDOW;
    this.boostDue = 0;
    if (Math.abs(this.v) < JUMP_MIN_SPEED) return;
    if (!this.grounded) {
      // just rolled off a lip: a slightly late release still gets its hop, once
      if (this.airTime <= LIP_LATE && this.tuck === 0) {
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
      return;
    }
    this.charge = charge;
    // let go just after meeting an obstacle: still a bonk, weaker the later it is
    if (this.contactAge <= BONK_LATE) return this._pop(1 - 0.6 * (this.contactAge / BONK_LATE));
    // let go just before one: the jump waits for the wheel to get there (the rider stays loaded)
    const sn = Math.sin(this.yaw);
    const cs = Math.cos(this.yaw);
    const reach = this.v * JUMP_EARLY;
    for (let i = 1; i <= 6; i++) {
      if (this.obstacles && obstacleAt(this.x + sn * reach * (i / 6), this.z + cs * reach * (i / 6)) > 0) {
        this.jumpWait = JUMP_EARLY * (i / 6) + 0.03;
        this.preload = charge;
        return;
      }
    }
    this._pop(0);
  }

  /** Leave the ground. `bonk` 0..1 is how well the release was timed against an obstacle; the charge is this.charge. */
  _pop(bonk) {
    const speed = Math.abs(this.v);
    const charge = this.charge;
    const kick = bonk * BONK_KICK * (this.contactH / BONK_REF_H) * smoothstep(1.5, 5, speed);
    const up = Math.min(UP_MAX, (V_HOP + kick) * (1 + PRELOAD_GAIN * charge));
    this.jumpWait = 0;
    this.contactAge = Infinity;
    this.charge = 0;
    this.preload = 0;
    this.fvy = Math.max(this.fvy, 0) + up;
    this.lastUp = up;
    this.fy = this.groundY + this.bump + 0.04; // clear of the leg-compression band: airborne now
    this.grounded = false;
    this.airTime = 0;
    this.y = this.fy;
    this.vy = this.fvy;
    this.bump = 0;
    this.tuck = 1;
    this.lastPop = bonk > 0 ? kick / BONK_KICK : 0;
    this.lastCharge = charge;
    this.boosted = false;
    this.ready = bonk > 0 ? charge : 0;
    if (this.onPop) this.onPop(up, this.lastPop, charge);
    if (bonk > 0) {
      if (this.boostArm) this._boost(bonk);
      else if (this.releaseAge <= BOOST_WINDOW) this.boostDue = bonk;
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
