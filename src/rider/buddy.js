// A friend riding with you. Not a race: buddies like to lead the way a little ahead, wait when
// you stop, ride back to you when you fall, and now and then take a tumble themselves. If you
// do not wait for one who is down, they get up, chase you and take the front again. If you
// simply ride past one ("if I send it and get in front for a bit that is fine"), they let you,
// follow a few metres behind, and only after a while drift gently back to the front. Unless the player taunts them (race
// mode, below: they hold the front hard and re-pass at once) until a second taunt makes them friendly again.
//
// A buddy is a real BoardSim on the same trail, steered by the rules below. No three.js
// here (tests/buddy.test.mjs rides it headless); main.js gives each one a board and a body.
//
//   lead     ride `lead` metres ahead of the player, matching their speed; stop and wait
//            if they stop or drop far behind
//
// Every distance here is metres of trail (trailLength, trailAhead), never a difference of the
// trail parameter: that is world z, and on a mountain's switchbacks a metre of z is up to 3.5
// metres of trail. Speeds are capped by trailSpeed (physics.js) for the hairpins ahead.
//   chase    behind the player after the buddy's OWN fall (`mustChase`), or left LEFT_BEHIND back (`left`:
//            a slow place held it while the player rode on): ride faster than them until back in front
//   follow   behind because the player passed them: ride `follow` metres behind at the player's
//            speed; after FOLLOW_GRACE s creep forward (a small capped surplus) to retake the front
//   return   the player is down: turn round, ride back along the trail, stop beside them
//   wait     a long way ahead of a slow player: pulled over beside the tread, waiting for them
//   down     wiped out; stays down DOWN_TIME, then gets back on where it fell
//   ponder   out in front and coming to a steep drop (land.js trailSteepDrops): pull up short of
//            the lip, to one side of the tread, and stand there thinking about it (see _ponder)

import { aimOffset, BoardSim, bendSpeed, laneOffset, noseSpeed, rutSpeed, slowSpeed, steepSpeed, steerToward, trailAim, trailSpeed, V_HILL, V_ROLL } from './physics.js';
import { bermStrength, groundHeight, longDeckNear, nearestTrail, signLane, pumpCircuitAt, steepAhead, trailAhead, trailBridges, trailCurvature, trailDX, trailLength, trailX, waterAt } from '../world/land.js';
import { skillNear } from '../world/skillplan.js';
import { brushZone, brushStrength } from '../world/brushplan.js';
import { slowZone, fordNear, SKILLS_PICK } from '../world/slowplan.js';
import { clamp, hash2i, makeRng, smoothstep, wrapAngle } from '../util.js';
import { PILE_V, RIDER_R } from '../pileup.js';

const DOWN_TIME = 3.6; // s on the ground after a fall
const V_MAX = 12.2; // m/s (27 mph): a friend's ceiling. The player's board goes to 30 mph before it nosedives, so a player holding 27 or more (deep in the haptic buzz) leaves them until they ease off
const V_CHASE = 2.6; // m/s faster than the player while catching up
const A_CATCH = 3.0; // m/s^2 of turn the most a friend going faster than the player takes a bend with (v^2 * curvature)
const V_RETURN = 3.6; // m/s riding back to a fallen player
const V_RETURN_SLOW = 2.0; // ... in a boulder garden or a split
const V_TURN = 1.3; // m/s while turning round on the spot
const V_DECK_TURN = 0.7; // ... and on a long bridge's deck, between its rails (land.js railCollide)
const ASSIST = 3.2; // m/s^2 the buddy can add beyond what its motor gives (see _drive)
const FALL_EVERY = [80, 210]; // s of riding between a buddy's own wipe-outs
export const FALL_CLEAR = 2.5; // s: a planned fall waits while the player would reach the spot sooner (_fallFair) ...
export const FALL_DEFER = 20; // ... for this long at most ...
export const FALL_CLEAR_MIN = 1.5; // ... after which it needs only this much
const YIELD_EVERY = [22, 55]; // s of riding between a buddy easing off to let the player take the front
const YIELD_TIME = [3.2, 4.8]; // s it eases off for (it drops about 3 m/s behind, a few metres back)
const FOLLOW_GRACE = 10; // s behind a rider who passed us before we start drifting forward
const V_DRIFT = 1.5; // m/s faster than the player at most, when drifting back to the front. It was 0.8 until 2026-12-01, and the motor settles about 0.4 short of what is asked (_drive: ASSIST only past that), so it closed at 0.4 m/s: with closer at speed, 20 s and more behind after every pass
// Left behind, not passed (the owner, 2026-12-01: "other riders are not able to get in front of me anymore.  they are always way back."):
// a slow place holds a friend to V_BOULDER, V_SPLIT, V_HILL, V_RUT or a ponder at the lip while the player rides on through at their
// own speed, and `follow` only ever closed at V_DRIFT, so they stayed 100 m back for minutes. Once a friend is LEFT_BEHIND metres
// further back than its follow spot it chases (as after its own fall, but no "you didn't wait" line) until it is in front again.
const LEFT_BEHIND = 10;
const CHASE_DONE = 2.5; // m in front before a chase is over (at 1, a nose in front and then a dip in a bend made it a `follow`, 10 s behind)
const LEAD0 = 5; // m: the first friend's lead (the second's is 8.5)
const FILE_GAP = 2.5; // m of trail the second friend keeps behind the first's spot in a slow area, a brush run or on a long deck
const V_CATCH = 1.5; // m/s faster than the player at most, when rejoining the follow spot
// A friend has a pace of its own (the owner: "the other riders match my speed too well. If I slow
// down they should not slow right down. Fine for them to get ahead of me and then realize it and
// slow a bit for me to catch up. Or get way ahead and pull over and wait for slow poke"):
const PACE = [8.4, 7.6]; // m/s each friend likes to ride at when the player is slower (about 18 and 17 mph)
const PACE_SWING = 1.0; // m/s the pace wanders by, slowly
const EASE_GAP = [34, 56]; // m ahead of the player at which a friend realises it has got ahead and eases off
const EASE_UNTIL = 20; // m: the player has caught up enough, back to its own pace
const P_OBLIVIOUS = 0.4; // chance it does not notice at all until it is far ahead, and then pulls over
const WAIT_GAP = [100, 150]; // m ahead at which a friend pulls over to wait
const WAIT_UNTIL = 16; // m: the player has arrived, off we go
const WAIT_SIDE = 2.4; // m off the centre line a waiting friend stands
const TOO_FAR = 420; // m of trail from the player: put the buddy back where it belongs, out of sight
// --- steep drops: stopping at the lip to think about it (the owner: "there should be some spots
// where the other riders come to a stop at and contemplate going forward because the drop is so
// steep. Always a fun time.")
const PONDER_SEARCH = 70; // m of trail parameter before a lip that a leading friend starts to think about it
const PONDER_AHEAD = 22; // m further ahead of the player than usual it gets on the way there, to be standing when they arrive
const PONDER_BOOST = 3; // m/s faster than the player at most, getting there
const PONDER_HOLD = 2.6; // m of trail short of the lip that the first one stops
const PONDER_QUEUE = 3.6; // m behind that for one who finds a friend already standing there
const SIGN_DRIFT = 0.15; // m inside a sign's lane (land.js signLane) that a friend's board may come before it is steered back in ...
const SIGN_STEER = 3; // ... this many metres of aim per metre beyond that
const PONDER_SIDE = 0.9; // m off the centre line, on its own side: the player can ride between and past. (No further: a solid rock may
// reach to 1.25 m from the line and a trunk to 1.35, and a board is 0.2 m of collider)
// A skills feature on the tread (world/skillplan.js) is the player's to ride: a friend rides round
// it on its own side, this far clear of the timber's edge (what the trail wanders off the timber's
// line added on), from SKIRT_FROM metres of trail before it to as far after it.
const SKIRT = 0.42;
const BRUSH_LANE = 0.05; // m off the centre line at the most in a brush run, single file (the bushes' leaves begin at 0.95; at 20 mph a friend's line strays up to 0.75 m in a 35 m bend) ...
const BRUSH_AHEAD = 9; // ... and a quicker player this close behind (m of trail) is kept behind: nobody passes in there
const SKIRT_FROM = [8, 16];
// A long bridge (land.js "Long bridges"): a deck 2.5 m wide over a river, 200 m of it. Single file down
// the middle like a brush run, and nobody passes on it: pushed apart side by side (separate), a friend
// went over the edge. From DECK_IN m of trail parameter before the deck to DECK_OUT after it.
const DECK_IN = 20;
const DECK_OUT = 8;
/** 0..1: how much a long deck holds a friend to the middle at trail parameter s. */
function deckHold(s) {
  const br = longDeckNear(s, DECK_IN);
  if (!br) return 0;
  return s < br.sA ? smoothstep(br.sA - DECK_IN, br.sA - 6, s) : 1 - smoothstep(br.sB + 2, br.sB + DECK_OUT, s);
}
const LANE_EASE = 10; // m of trail parameter over which a friend moves from its side onto a slow area's lane (world/slowplan.js)
const PONDER_BRAKE = 2.4; // m/s^2 pulling up
const PONDER_TIME = [6, 10]; // s of standing at the front before rolling in alone
const PONDER_FRONT = 2.2; // s at the front at the least (one who queued does not go the moment the other has)
const PONDER_AFTER = [0.9, 2.3]; // s after the player has dropped in that the first, and the second, follow
const PONDER_SEEN = 25; // m: the player is this close before the standing-about is timed
const P_BAIL = 0.12; // now and then one loses their nerve and stands there about twice as long

// --- pile-ups (pileup.js, docs/features/pileups.md): someone is down on the trail ahead (the player while we are not coming
// back to them, or the other friend). A friend who sees it in time rides round it, slowly; one who does not, rides its usual
// line and may well go down on top of them. Seeing it is decided once per fall per friend, on its own stream (pileRng):
//   * too close to react: the fallen rider was under REACT_T s of its speed ahead (at least REACT_MIN m) when first seen
//   * or not looking: P_MISS of the time otherwise (chatting, admiring a tree)
// Seen: from AVOID_LOOK m ahead it steers its side out past them (the far side from where they lie, PASS_CLEAR beyond each
// shape) and from AVOID_SLOW m it creeps by at V_PAST, under pileup.js PILE_V: a nudge then is nothing.
const AVOID_LOOK = 30; // m ahead (on the ground, the way it is going) that a fallen rider is looked out for
const AVOID_SLOW = 12; // m ahead within which it slows to V_PAST
export const V_PAST = 2.4; // m/s creeping past someone who is down (well under PILE_V)
const PASS_CLEAR = 0.35; // m between its capsule (RIDER_R) and a hazard's edge when steering round
const REACT_T = 0.9; // s of its speed: nearer than that when first seen is too late to react
const REACT_MIN = 3; // m: ... and always within this
export const P_MISS = 0.2; // chance a friend who could react does not notice (seeded, once per fall)
if (V_PAST >= PILE_V) throw new Error('V_PAST must stay under pileup.js PILE_V');

// --- closer at speed (the owner, of the speed trial: "at the higher speed the other friends were closer and
// that was increasing the feeling as well, a little view blocking but that is ok"). Near things passing
// close are what makes speed felt (docs/features/speed-feel.md), so as the player's speed rises the leading
// friends come in: `closeness(v)` is 0 up to CLOSE_FROM and 1 from CLOSE_TO, and at 1 a friend keeps
// CLOSE_LEAD (60%) of its usual lead (never under CLOSE_FLOOR m), rides CLOSE_SIDE (35%) further out from
// the centre line (nearer in the frame but toward its edges, not behind the player's own rider), and does
// not ride faster than the player (its own pace, 17 to 19 mph, would carry it away at 20 mph).
export const CLOSE_FROM = 5.4; // m/s (12 mph): at or below, nothing changes
export const CLOSE_TO = 8.94; // m/s (20 mph): fully close
export const CLOSE_LEAD = 0.6;
export const CLOSE_FLOOR = 4.0; // m of trail: never closer than this (RIDER_SPACE is 1.25 on the ground)
export const CLOSE_SIDE = 0; // (a wider side was tried: 0.35 put a friend into a river at a bridge's edge at 25 mph, 0.15 too; the tread is 1.6 m and a deck 2.5 m)
const CLOSE_RATE = 0.5; // 1/s the friend follows the player's speed with (no lurch when the speed changes)
/** 0 (player at or under 12 mph) .. 1 (20 mph or more), smooth and monotonic in the player's speed. */
export function closeness(v) {
  return smoothstep(CLOSE_FROM, CLOSE_TO, Math.abs(v));
}
/** A friend's lead (m of trail ahead of the player) at closeness k. */
export function leadAt(lead, k) {
  return Math.max(Math.min(lead, CLOSE_FLOOR), lead * (1 - (1 - CLOSE_LEAD) * k));
}
/** A friend's side offset from the centre line at closeness k (same sign, a little further out). */
export function sideAt(side, k) {
  return side * (1 + CLOSE_SIDE * k);
}

// --- race mode (docs/features/taunt.md; the owner: "And I want a way to taunt the friends. L1 on the controller should give
// them a verbal taunt and then they will ride more aggressively and it will feel more like a race. Press it again to verbally
// move back to a friendly pattern."). `mode` is 'friendly' (everything above, the default on every new ride) or 'race';
// `race` eases 0..1 toward it (RACE_RATE) so neither way is a lurch. While it is above 0 a friend:
//   * holds the closest lead (leadAt(lead, 1): 4 and 5.1 m) at whatever speed the player rides, never riding off at its own
//     pace, and gets back there from behind at up to RACE_SURGE over the player's speed with no FOLLOW_GRACE: it re-passes
//   * never pulls over to wait, eases off for a slow player, yields, nor stops to think at a steep drop (it rolls it)
//   * may go faster than V_MAX: up to V_RACE, and always NOSE_MARGIN under the nosedive speed of the steepest climb in the
//     next 20 m (its own board's pushback and nosedive figures: physics.js noseSpeed)
//   * takes a bermed bend RACE_BERM faster per metre of wall (bendSpeed's limit times 1 + RACE_BERM * height)
// and everything else is as friendly: slow places (trailSpeed's steep, rut and slow-area caps), single file, roomToPass,
// decks, brush runs, water, the planned falls and pile-ups. The player down, or `raceHold` (main.js: the ambulance has the
// ride), eases it back to 0 (they come back to check on you as always) and it resumes after.
export const V_RACE = 13.0; // m/s (29.1 mph): a racing friend's ceiling. Over V_MAX's 27 mph, under the flat nosedive (30 mph) by NOSE_MARGIN
export const NOSE_MARGIN = 0.45; // m/s (1 mph) a racing friend keeps under the nosedive speed (28 mph up a 10% climb: there V_MAX, 27.3, holds)
export const RACE_SURGE = 2.2; // m/s faster than the player at most, closing on its spot in front (friendly: V_DRIFT 1.5 after 10 s, V_CATCH 1.5)
const RACE_BACK = 2.5; // m/s slower than the player at most, dropping back to its spot when it is further ahead
const RACE_RATE = [0.8, 0.5]; // 1/s the race eases in (1.25 s) and out (2 s)
const RACE_BERM = 0.1; // a bermed bend's speed limit is this much higher per metre of wall (the walls are 0.75 to 1.4 m)
const NOSE_LOOK = [5, 10, 20];
const RACE_FALL_AFTER = 15; // s of riding at the least, after a race, before a friend's next planned fall // m of trail ahead sampled for the steepest climb
/** The steepest grade (rise per metre) over the next 20 m of trail from s, at least the flat. */
function climbAhead(s) {
  const h0 = groundHeight(trailX(s), s);
  let g = 0;
  for (const d of NOSE_LOOK) {
    const q = trailAhead(s, d);
    g = Math.max(g, (groundHeight(trailX(q), q) - h0) / d);
  }
  return g;
}
export const TAUNT_DEBOUNCE = 0.5; // s: a second press sooner than this does nothing (a bouncing bumper, a double tap)
/**
 * The taunt toggle (main.js: gamepad L1 / LB, key G, while riding). Pure: no sound, no DOM.
 * press(now, riders): flips the mode and returns the new one ('race' | 'friendly'), or null when nobody rides along (Solo:
 * nothing at all) or the last press was under TAUNT_DEBOUNCE s ago. reset(): friendly again (a new ride). Never saved.
 */
export class Taunt {
  constructor() {
    this.reset();
  }
  reset() {
    this.mode = 'friendly';
    this.at = -Infinity;
  }
  press(now, riders) {
    if (!(riders > 0) || now - this.at < TAUNT_DEBOUNCE) return null;
    this.at = now;
    this.mode = this.mode === 'race' ? 'friendly' : 'race';
    return this.mode;
  }
}

const _b = { s: 0, d: 0 };
const _p = { s: 0, d: 0 };
const _w = { x: 0, z: 0 }; // where to wait while the player is in a pump circuit
const _hz = { s: 0, d: 0 }; // a hazard's place on the trail (_avoid)

/** No bridge from just behind s to 40 m of trail ahead: somewhere a friend can pull over and stop (not out at the side of a deck, over the river). */
function dryAhead(s) {
  const e = trailAhead(s, 40);
  if (fordNear(s, 50)) return false; // (nor in a ford, slowplan.js)
  return !trailBridges(s - 600, s + 600).some((b) => b.sB > s - 8 && b.sA < e);
}
/**
 * Which path of trail split z friend `index` takes (slowplan.js trailLane: > 0 the +x one, the left
 * riding up the trail): the plain one, both of them, single file. The other path holds the balance
 * beams (slowplan.js SKILLS_PICK, skillplan.js splitBeams): the timber is the player's, as at a skills
 * feature, and a friend never rides it.
 */
export function splitPick(z) {
  return -(z.skills ?? SKILLS_PICK);
}
/**
 * Room to pass a rider on side `sg` (+1: +x of the line) from s to PASS_LOOK m of trail on: the ground PASS_OUT m out
 * lies within PASS_STEP of the tread's and is dry. Passing a player on the centre line, `separate` holds a friend
 * RIDER_SPACE (1.25 m) out, past the edge of a 1.6 m tread: where a bank falls away there it went over the lip at 23 mph
 * and came down 1.2 m lower, cause 'landing'.
 */
function roomToPass(s, sg) {
  for (let k = 0; k <= PASS_LOOK; k += 3) {
    const q = trailAhead(s, k);
    const dx = trailDX(q);
    const inv = 1 / Math.sqrt(1 + dx * dx);
    const x0 = trailX(q);
    const x1 = x0 + inv * sg * PASS_OUT;
    const z1 = q - dx * inv * sg * PASS_OUT;
    if (Math.abs(groundHeight(x1, z1) - groundHeight(x0, q)) > PASS_STEP || waterAt(x1, z1) < 0.5) return false;
  }
  return true;
}
const PASS_LOOK = 15; // m of trail
const PASS_OUT = 1.45; // m off the centre line
const PASS_STEP = 0.25; // m
/** How much of a slow area's lane (slowplan.js) governs where a friend rides at s: 1 from where it begins to where it ends, easing in and out over LANE_EASE. */
function laneWeight(s) {
  const z = slowZone(s, LANE_EASE);
  if (!z) return { z: null, k: 0 };
  return { z, k: 1 - smoothstep(0, LANE_EASE, Math.max(z.a - s, s - z.b)) };
}

export class Buddy {
  /** @param index 0 or 1: sets how far ahead and which side of the tread this buddy keeps */
  constructor(index, colliders = []) {
    // Close enough, and far enough to either side of the tread, to be seen past the player's own
    // rider: the chase camera looks straight up the trail, so anything further ahead on the centre
    // line is hidden behind them.
    this.index = index;
    this.lead = index === 0 ? LEAD0 : 8.5;
    this.side = index === 0 ? -0.55 : 0.55;
    this.phase = index * 2.4; // they carve a little, out of step with each other
    this.stand = index === 0 ? 2.6 : 4.2; // m from a fallen player to pull up at
    this.sim = new BoardSim(colliders, 0);
    this.sim.obstacles = false; // friends float over the small stuff: it keeps the group together (so no knock, wobble or speed wobble either: physics.js "Consequence")
    this.sim.wobbleFalls = false; // (and should they ever meet one, never a speed wobble)
    this.sim.slowFalls = false; // (they take a ford, a boulder garden or a split at V_FORD, V_BOULDER, V_SPLIT: never thrown for SLOW_CRASH)
    this.sim.rutFalls = false; // and ride ruts slowly (trailSpeed: V_RUT); a crossing may rock them, never throw them
    this.close = 0; // 0..1, closeness(player speed) smoothed: how far in the friend has come for the player's speed
    this.follow = index === 0 ? 4 : 6; // m behind the player when following
    this.mustChase = false; // true from our own fall until we are back in front
    this.left = false; // true from falling LEFT_BEHIND behind the follow spot until we are back in front
    this.behindT = 0; // s spent following
    this.yieldT = 0; // s left of easing off on purpose, to let the player get in front
    this.age = 0; // s of riding (the pace wanders with it)
    this.easing = false; // got ahead of a slow player: slowing for them
    this.oblivious = false; // got ahead and has not noticed (yet)
    this.waitedAt = -Infinity; // when it was last pulled over (it rejoins the tread for a few seconds after)
    this.waiting = false; // pulled over a long way ahead
    this.easeGap = EASE_GAP[0]; // (re-picked below, once the rng exists)
    this.waitGap = WAIT_GAP[0];
    this.yieldIn = 0; // s of riding until the next time (set below, once the rng exists)
    this.state = 'lead';
    this.down = 0;
    this.gap = this.lead; // metres ahead of the player along the trail (negative = behind)
    this.rng = makeRng(977 + index * 131);
    this.nextFall = this._fallIn();
    this.fallWait = 0; // s a due planned fall has waited for the player to be far enough back (_fallFair)
    this.yieldIn = this._yieldEvery();
    // steep drops (see _ponder): null, or { drop, phase: 'approach' | 'wait' | 'go', t, why, ... }
    this.ponder = null;
    this.thinks = true; // false: rides every steep drop without stopping (tests of other things)
    this.mates = []; // the other buddies on the ride, to queue behind at a lip (friends.js sets it)
    this.index = index;
    this.s = 0; // trail parameter, as of the last step
    this.prng = makeRng(4441 + index * 77); // its own stream: thinking must not move the falls and the easing off
    this.easeGap = this._pick(EASE_GAP);
    this.waitGap = this._pick(WAIT_GAP);
    this.input = { thr: 0, steer: 0, jump: false };
    this.hazards = []; // where riders lie who are down, other than us (pileup.js hazardsFor; friends.js sets it each step)
    this.pileRng = makeRng(6151 + index * 53); // its own stream: noticing a fall must not move the planned falls or the easing off
    this.seen = new Map(); // who is down -> true (seen in time: rides round) / false (did not see them)
    this.mode = 'friendly'; // or 'race' (the player's taunt: friends.js setMode); kept by place(), a respawn and Resume
    this.race = 0; // 0..1: how far the race has eased in (see "race mode" above)
    this.raceHold = false; // true: race mode pauses (main.js: while the ambulance has the ride)
    this.onFall = null; // (cause): the body should ragdoll
    this.onUp = null; // back on the board
    this.sim.onCrash = (cause) => {
      this.state = 'down';
      this.down = DOWN_TIME;
      if (this.onFall) this.onFall(cause);
    };
  }
  _pick([a, b]) {
    return a + this.rng() * (b - a);
  }
  /** The speed this friend likes to ride at. */
  pace() {
    return PACE[this.index] + PACE_SWING * Math.sin(this.age / (this.index ? 37 : 29) + this.phase);
  }
  _yieldEvery() {
    return YIELD_EVERY[0] + this.rng() * (YIELD_EVERY[1] - YIELD_EVERY[0]);
  }
  _fallIn() {
    return FALL_EVERY[0] + this.rng() * (FALL_EVERY[1] - FALL_EVERY[0]);
  }

  /** Stand the buddy on the trail at its place ahead of the player. */
  place(player) {
    nearestTrail(player.x, player.z, _p);
    this.sim.reset(trailAhead(_p.s, this.lead));
    this.state = 'lead';
    this.mustChase = false;
    this.left = false;
    this.behindT = 0;
    this.easing = false;
    this.oblivious = false;
    this.waiting = false;
    this.gap = this.lead;
    this.ponder = null;
    if (this.onUp) this.onUp();
  }

  /**
   * Advance one physics step.
   * @param player the player's BoardSim
   * @param body where the player is ({x, z}): their board, or after a fall wherever they ended up lying
   */
  step(dt, player, body = player) {
    const sim = this.sim;
    const inp = this.input;
    if (this.state === 'down') {
      this.ponder = null;
      inp.thr = inp.steer = 0;
      sim.step(dt, inp);
      this.down -= dt;
      if (this.down <= 0) {
        sim.respawn();
        this.state = 'chase';
        this.mustChase = true;
        if (this.onUp) this.onUp();
      }
      return;
    }
    this.age += dt;
    nearestTrail(sim.x, sim.z, _b);
    nearestTrail(player.x, player.z, _p);
    this.s = _b.s;
    const gap = (this.gap = trailLength(_p.s, _b.s));
    if (Math.abs(gap) > TOO_FAR) return this.place(player);
    const pv = Math.abs(player.v);
    this.close += (closeness(pv) - this.close) * Math.min(1, dt * CLOSE_RATE);
    // race mode eases in and out; it pauses while the player is down or the ambulance has the ride
    const raceTo = this.mode === 'race' && !this.raceHold && !player.crashed ? 1 : 0;
    if (this.race !== raceTo) this.race = raceTo > this.race ? Math.min(1, this.race + dt * RACE_RATE[0]) : Math.max(0, this.race - dt * RACE_RATE[1]);
    const race = this.race;

    let aimS; // the trail parameter to steer at
    let cut = 0; // ... and how far outward of our line to put it, so as not to cut a bend (aimOffset)
    let want; // target speed
    // The player has ridden off into a pump track's circuit: a friend cannot follow there (it rides
    // the trail), so it pulls up on the trail by the spur and waits until they come back out.
    const circuit = !player.crashed && Math.abs(_p.d) > 4 ? pumpCircuitAt(player.x, player.z) : null;
    if (circuit) {
      _w.z = trailAhead(circuit.wait, this.lead - 5);
      _w.x = trailX(_w.z);
      body = _w;
    }
    if (player.crashed || circuit) {
      // come to them: back down the trail (or up it, if we were behind) and stop alongside
      this.state = circuit ? 'pit' : 'return';
      this.ponder = null;
      // (measured in metres on the ground: the trail parameter is z, which under-reads on a diagonal)
      // The fallen rider is rarely where the board stopped: go to the rider, and never over them.
      const far = Math.hypot(sim.x - body.x, sim.z - body.z);
      const along = trailLength(nearestTrail(body.x, body.z, _p).s, _b.s);
      const dir = along > 0 ? -1 : 1;
      aimS = trailAhead(_b.s, dir * 4);
      const stand = circuit ? 0.8 : this.stand;
      want = far > stand && Math.abs(along) > 1.5 ? Math.min(V_RETURN, 0.8 + (far - stand) * 0.8) : 0;
      // (coming back through a boulder garden or down a split's path, turning round among the boulders: under physics.js
      // CRASH_ROCK 2.4 m/s, so a brush with one bounces, never throws. At V_RETURN one went down, cause 'rock')
      const sz = slowZone(_b.s, 4);
      if (sz && sz.kind !== 'ford') want = Math.min(want, V_RETURN_SLOW);
    } else {
      // (single file where the tread is narrow: closer at speed brings the two leads within 1.1 m of each other, so
      // they rode abreast, and in a boulder garden's corridor `separate` pushed one sideways into a boulder)
      const single = slowZone(_b.s, 20) || brushZone(_b.s, 20) || deckHold(_b.s) > 0;
      const narrow = this.index > 0 && single;
      const near = Math.max(this.close, race); // (racing: the closest lead whatever the speed)
      const lead = Math.max(leadAt(this.lead, near), narrow ? leadAt(LEAD0, near) + FILE_GAP : 0);
      const err = gap - lead; // > 0: further ahead than we mean to be
      if (gap >= 1) this.behindT = 0;
      if (gap >= CHASE_DONE) this.mustChase = this.left = false;
      else if (gap < -(this.follow + LEFT_BEHIND) && this.yieldT <= 0) this.left = true;
      // Now and then a friend just eases off, a few metres, so you can get in front for a while ("the
      // other riders should just slow a bit here and there to let me get in front"): it is the follow
      // behaviour below, started on purpose while still ahead.
      // (never in single file: a brush run, a slow area, a long deck. There the player could not get by anyway, and
      // easing off in a brush run's bend, a friend ran out into the bushes)
      if (single || race > 0) this.yieldT = 0; // (nor in a race)
      if (this.yieldT > 0) this.yieldT -= dt;
      else if (this.state === 'lead' && pv > 4 && gap > 1 && gap < 25 && !this.ponder && !single && !(race > 0)) {
        this.yieldIn -= dt;
        if (this.yieldIn <= 0) {
          this.yieldIn = this._yieldEvery();
          this.yieldT = YIELD_TIME[0] + this.rng() * (YIELD_TIME[1] - YIELD_TIME[0]);
        }
      }
      this.state = gap >= 1 && this.yieldT <= 0 ? 'lead' : this.mustChase || this.left ? 'chase' : 'follow';
      if (this.state !== 'lead' || race > 0) this.easing = this.waiting = this.oblivious = false; // (racing: nobody is waited for)
      // far ahead of a slower player: pull over and wait; a little ahead: realise it and ease off
      const own = this.pace();
      if (this.state === 'lead' && !(race > 0)) {
        if (this.waiting) {
          if (gap < WAIT_UNTIL) this.waiting = false;
        } else if (gap > this.waitGap && pv < own - 1) {
          this.waiting = true;
          this.waitGap = this._pick(WAIT_GAP);
        }
        if (this.easing) {
          if (gap < EASE_UNTIL || pv >= own) this.easing = false;
        } else if (!this.waiting && !this.oblivious && gap > this.easeGap && pv < own - 0.5) {
          if (this.rng() < P_OBLIVIOUS) this.oblivious = true;
          else this.easing = true;
          this.easeGap = this._pick(EASE_GAP);
        }
        if (this.oblivious && (gap < EASE_UNTIL || pv >= own)) this.oblivious = false;
        if (this.waiting && !brushZone(_b.s) && !slowZone(_b.s, 30) && dryAhead(_b.s)) {
          // (not in a brush run: there is nowhere to pull over, so ride on out of it first; nor where
          // it would roll to a stop on a bridge, out at the side over the river: past it first)
          this.state = 'wait';
          this.waitedAt = this.age;
        }
      }
      const aim = trailAim(_b.s, sim.v);
      aimS = trailAhead(_b.s, aim);
      cut = aimOffset(_b.s, aimS, sim.v, aim);
      // its own pace unless the player is quicker (then keep station a little ahead); slowing for
      // them when it has got ahead; stopped when pulled over
      // (at speed it does not out-ride the player: its pace is capped toward theirs as `close` rises)
      want = Math.max(own + this.close * (Math.min(own, pv) - own), pv - err * 0.55);
      if (this.easing) want = Math.max(0.8, pv * 0.45);
      if (this.state === 'wait') want = 0;
      // racing: its spot in front of the player, whatever its own pace, closing from behind at up to RACE_SURGE
      if (race > 0) want += race * (pv + clamp(-err * 0.55, -RACE_BACK, RACE_SURGE) - want);
      if (this.state === 'chase') want = Math.max(want, pv + V_CHASE);
      if (want > pv && gap > -this.follow - 4) {
        // coming up on the player (to pass, or just in front), faster than them only as fast as it holds its line: at
        // 21 mph round a bend a chasing friend ran 1.6 m wide beside them, and into the bushes in a brush run
        const k = Math.max(trailCurvature(_b.s), trailCurvature(aimS));
        let cap = k > 0 ? Math.sqrt(A_CATCH / k) : Infinity;
        if (brushStrength(_b.s) > 0) cap = Math.min(cap, pv + 0.5);
        want = Math.min(want, Math.max(pv + (brushStrength(_b.s) > 0 ? 0.5 : 1), cap)); // (never under a metre a second more: it still gets by)
      }
      if (this.state === 'follow') {
        // Passed, not left: keep station behind at their speed, and only once we have been there
        // a while (and they are really moving) edge forward. A buddy 5 m behind would otherwise
        // want +5 m/s: the surplus is capped.
        this.behindT += dt;
        // (racing: no grace, straight back for the front, up to RACE_SURGE faster)
        const drifting = (this.behindT > FOLLOW_GRACE || race > 0.5) && pv > 2;
        const e = drifting ? err : gap + this.follow; // metres ahead of where we mean to be
        const surge = drifting ? (race > 0 ? V_DRIFT + race * (RACE_SURGE - V_DRIFT) : V_DRIFT) : V_CATCH;
        want = pv + clamp(-e * 0.55, -3, surge);
        // (a racing follower closing on the player round a bend: no faster than A_CATCH holds its line, as when passing)
        if (race > 0 && want > pv + 1) {
          const k = Math.max(trailCurvature(_b.s), trailCurvature(aimS));
          if (k > 0) want = Math.min(want, Math.max(pv + 1, Math.sqrt(A_CATCH / k)));
        }
        if (pv < 0.4 && gap > -this.follow - 1.5) want = 0; // they stopped: so do we
      } else if (pv < 0.4 && err > -1.5) want = 0; // a stopped player is waited for
      // in a brush run there is no room to pass: a friend just ahead of a quicker player keeps ahead of them
      if (gap > 0 && gap < BRUSH_AHEAD && pv > want && brushStrength(trailAhead(_b.s, -gap)) + brushStrength(_b.s) > 0) want = pv + 0.5;
      // ... nor on a long bridge's deck: a friend ahead keeps ahead, one behind stays behind
      const deck = deckHold(_b.s) + deckHold(trailAhead(_b.s, -gap)) > 0;
      if (deck && gap > 0 && gap < BRUSH_AHEAD && pv > want) want = pv + 0.5;
      if (deck && (this.state === 'follow' || this.state === 'chase') && gap > -this.follow - 1) want = Math.min(want, pv * 0.97); // (a chase waits for the far end)
      // (and nobody falls on it or just before it: deckHold, below)
      // ... nor in a boulder garden's slalom or down a split's plain path (slowplan.js): single file
      const bz = slowZone(_b.s, 10);
      if (bz && (bz.kind === 'boulders' || bz.kind === 'split') && gap > 0 && gap < BRUSH_AHEAD && pv > want) want = pv + 0.5;
      // ... and one coming up from behind (chasing, or drifting back to the front) does not squeeze past in there: it waits for the end
      if (gap < 0 && gap > -this.follow - 1 && this.state !== 'lead' && (bz || brushStrength(_b.s) + brushStrength(_p.s) > 0)) want = Math.min(want, pv * 0.97);
      // ... nor where there is no room beside the tread on its side (roomToPass): one behind waits for somewhere there
      // is, and one alongside gets clear quickly, not alongside, pushed out over the edge: on, if a nose ahead, else back
      if (gap < 1.5 && gap > -this.follow - 2 && pv > 1 && (want > pv || gap > -1.5) && !roomToPass(_b.s, Math.sign(this.side))) {
        if (gap > 0) want = Math.max(want, pv + 1.5);
        else want = Math.min(want, gap > -1.5 ? pv - 2 : pv * 0.97);
      }
      want = race > 0 ? clamp(Math.min(want, this._raceSpeed(_b.s, race)), 0, this._raceMax(_b.s, race)) : clamp(Math.min(want, trailSpeed(_b.s)), 0, V_MAX); // slow for the hairpins ahead
      want = this._ponder(dt, gap, pv, want); // ... and stop to look at a steep drop
    }
    // steer at the aim point, keeping to our side of the tread
    const dx = trailDX(aimS);
    const inv = 1 / Math.sqrt(1 + dx * dx);
    // (in a hairpin they close in on the centre line: the tread is narrow and the bend is tight)
    let side = this.state === 'wait' ? Math.sign(this.side) * WAIT_SIDE : (sideAt(this.side, this.close) + 0.2 * Math.sin(aimS / 7 + this.phase)) * (1 - 0.7 * smoothstep(1 / 22, 1 / 9, Math.max(trailCurvature(_b.s), trailCurvature(aimS))));
    // pulling up at a steep drop: over to our own edge of the tread, out of the player's way
    if (this.ponder && this.ponder.phase !== 'go') side += (Math.sign(this.side) * PONDER_SIDE - side) * this.ponder.aside;
    // a skills feature on the tread: round it, beside the timber (either way along the trail)
    const sk = this.state !== 'wait' && (skillNear(_b.s) || skillNear(aimS));
    if (sk) {
      const along = Math.min(Math.abs(trailLength(sk.s, _b.s)), Math.abs(trailLength(sk.s, aimS)));
      const k = 1 - smoothstep(sk.L / 2 + SKIRT_FROM[0], sk.L / 2 + SKIRT_FROM[1], along);
      const sg = Math.sign(this.side);
      if (k > 0) side += (sg * Math.max(sg * side, sk.hw + sk.dev + SKIRT) - side) * k;
    }
    // a brush run (world/brushplan.js): single file down the middle of the tread, never out into the bushes
    // (the side only: `cut` is what keeps the board from cutting the inside of a bend, so it stays)
    const br = Math.max(brushStrength(_b.s), brushStrength(aimS));
    if (br > 0) side += (clamp(side, -BRUSH_LANE, BRUSH_LANE) - side) * br;
    // ... and so on a long bridge's deck
    const dk = Math.max(deckHold(_b.s), deckHold(aimS));
    if (dk > 0) side += (clamp(side, -BRUSH_LANE, BRUSH_LANE) - side) * dk;
    // a boulder garden or a trail split (world/slowplan.js): the corridor, or our own path of the split
    const lw = this.state !== 'wait' ? laneWeight(Math.min(_b.s, aimS)) : null;
    const lw2 = lw ? laneWeight(Math.max(_b.s, aimS)) : null;
    if (lw && (lw.k > 0 || lw2.k > 0)) {
      const zl = lw.k >= lw2.k ? lw.z : lw2.z;
      const k = Math.max(lw.k, lw2.k);
      const pick = zl.kind === 'split' ? splitPick(zl) : 1;
      side += (laneOffset(_b.s, aimS, sim.v, trailLength(_b.s, aimS), pick) - side) * k;
    }
    // never into a sign's panel (land.js signLane: pulled over at a steep drop, a friend's own edge is where the signs stand)
    // (from 6 m behind to 16 m ahead: a board takes a few metres to move across, and one aiming far ahead
    // round a bend cuts toward its inside, so where the board itself drifts out toward a panel it is steered in)
    // someone down on the trail ahead (pileup.js): round them, slowly, if we saw them in time
    const av = this._avoid(side, want);
    side = av.side;
    want = av.want;
    let lat = side + cut;
    const sg = Math.sign(_b.d) || Math.sign(lat);
    const near = sg ? Math.min(signLane(_b.s, sg), signLane(_b.s + 5, sg)) : Infinity;
    const room = sg ? Math.min(near, signLane(_b.s + 10, sg), signLane(aimS, sg)) : Infinity;
    // (pulling over to wait by a sign: on its near side, at the tread's edge, not out at WAIT_SIDE through it)
    if (room < Infinity && (this.state !== 'wait' || sg * _b.d < room + SIGN_DRIFT)) {
      if (sg * lat > room) lat = sg * Math.max(0, room);
      const over = sg * _b.d - (near - SIGN_DRIFT);
      if (over > 0) lat -= sg * SIGN_STEER * over;
    }
    const ax = trailX(aimS) + inv * lat;
    const az = aimS - dx * inv * lat;
    const yawErr = wrapAngle(Math.atan2(ax - sim.x, az - sim.z) - sim.yaw);
    // waiting, but facing back down the trail (they came to help): roll round to face the way on
    if (want === 0 && this.state !== 'return' && this.state !== 'pit' && Math.abs(yawErr) > 0.5) want = V_TURN;
    inp.steer = want > 0.05 || Math.abs(sim.v) > 0.3 ? steerToward(yawErr) : 0;
    // turning round is done slowly, and never carried into the water beside the trail
    want = Math.max(Math.min(want, V_TURN), want * clamp(1.35 - Math.abs(yawErr), 0.12, 1));
    // (on a long bridge's deck there are 2 m between the rails: a turn round there is tighter, and slower)
    if (dk > 0 && Math.abs(yawErr) > 0.4) want = Math.min(want, V_DECK_TURN);
    if (Math.abs(_b.d) > 1.4 && !fordNear(_b.s, 6) && waterAt(sim.x + Math.sin(sim.yaw) * 1.5, sim.z + Math.cos(sim.yaw) * 1.5) < 0.6) want = 0; // (a ford is crossed through the water)
    this._drive(dt, want);

    // everybody comes off sometimes. (Not while racing: 4 m in front of the player a fall is always unfair (_fallFair) and
    // would only wait, due, to go off the moment the race ends or the player passes. So the clock stops, and one that
    // is due or nearly is put back to RACE_FALL_AFTER s of riding.)
    if (this.race > 0) {
      this.nextFall = Math.max(this.nextFall, RACE_FALL_AFTER);
      this.fallWait = 0;
    }
    else if (this.state !== 'return' && this.state !== 'pit' && !this.ponder && sim.grounded && sim.v > 4.5) {
      this.nextFall -= dt;
      if (this.nextFall <= 0 && this._fallFair(dt, gap, pv)) {
        this.nextFall = this._fallIn();
        if (waterAt(sim.x, sim.z) > 8 && !slowZone(_b.s, 30) && !deckHold(_b.s)) sim.crash(this.rng() < 0.5 ? 'nosedive' : 'rock'); // (not in a boulder garden or a split: a fall there is not for a friend)
      }
    }
  }

  /**
   * Steep drops. A friend who is leading (the player is behind and coming) does not just ride
   * off one: from PONDER_SEARCH back it gets a little further ahead, pulls up PONDER_HOLD short
   * of the lip at its own edge of the tread, and stands there (state 'ponder', phase 'wait').
   * One who arrives to find a friend already standing queues PONDER_QUEUE behind. Then:
   *   * the player rides past and over the lip: they follow, the first after PONDER_AFTER[0] s,
   *     the second after PONDER_AFTER[1] (why = 'after');
   *   * nobody goes: after PONDER_TIME s at the front (about twice that for one in P_BAIL who
   *     has lost their nerve) it rolls in alone at V_ROLL and waits at the bottom as it would
   *     anywhere (why = 'alone'); the one behind moves up and does the same;
   *   * the player pulls up beside them: nothing changes, everybody stands and looks at it.
   * A friend who is behind the player, chasing, or coming back to them never stops: it rolls
   * the drop at V_ROLL like the autopilot (physics.js steepSpeed). No planned falls and no
   * easing off while any of this is going on. Returns the speed to ride at.
   */
  _ponder(dt, gap, pv, want) {
    let p = this.ponder;
    const d = this.thinks ? steepAhead(_b.s, PONDER_SEARCH) : null;
    if (!d || (p && p.drop !== d)) p = this.ponder = null;
    if (!d) return want;
    const toLip = _b.s <= d.s ? trailLength(_b.s, d.s) : -trailLength(d.s, _b.s);
    if (!p) {
      // only one who is out in front of a rider who is coming, and still short of the lip
      // (and not in a race: it rolls the drop like a follower, steepSpeed)
      if (!(this.state === 'lead' && gap > 0 && toLip > PONDER_HOLD + 4) || this.race > 0) return want;
      const r = this.prng;
      p = this.ponder = { drop: d, phase: 'approach', t: 0, front: 0, after: 0, aside: 0, straight: 0, second: false, why: '', bail: r() < P_BAIL, wait: PONDER_TIME[0] + r() * (PONDER_TIME[1] - PONDER_TIME[0]) };
      if (p.bail) p.wait *= 1.8;
    }
    // (one that has pulled over to wait for a slow player, far behind, stays pulled over: `wait` wins until they arrive)
    if (this.waiting && p.phase === 'approach') return want;
    this.state = 'ponder';
    if (p.phase === 'go') {
      if (toLip < -(d.len + 5)) this.ponder = null; // down and clear of the landing: an ordinary friend again
      const roll = d.kind === 'hill' ? V_HILL : V_ROLL; // (a grand hill is ridden, not rolled: land.js)
      return Math.max(Math.min(want, roll + 1), roll);
    }
    // a friend already thinking about it, further on than us: queue behind
    const queued = this.mates.some((m) => m.ponder && m.ponder.drop === d && m.ponder.phase !== 'go' && m.s > _b.s);
    const toStop = toLip - PONDER_HOLD - (queued ? PONDER_QUEUE : 0);
    p.aside = 1 - smoothstep(4, 22, toStop);
    const playerPast = _p.s > d.s;
    if (p.phase === 'approach') {
      // the player came by before we had even stopped: no scene, just follow them down
      if (gap < 0) {
        this.ponder = null;
        this.state = 'follow';
        return want;
      }
      // (on the straights only: faster through a bend, or out of one, runs wide)
      p.straight = trailCurvature(_b.s) < 1 / 18 ? p.straight + dt : 0;
      if (pv > 1 && p.straight > 1) want = Math.max(want, Math.min(V_MAX, trailSpeed(_b.s), pv + clamp((this.lead + PONDER_AHEAD - gap) * 0.55, 0, PONDER_BOOST)));
      want = Math.min(want, Math.sqrt(2 * PONDER_BRAKE * Math.max(0, toStop - 0.25)));
      if (toStop < 0.6 && Math.abs(this.sim.v) < 0.5) p.phase = 'wait';
      return want;
    }
    // standing there. (Creep up if the one in front has gone.)
    // (the clock runs only once the player is near enough to see it: a friend with a pace of its own
    // may be standing here long before a slow player comes round the bend, and waits for them)
    if (gap < PONDER_SEEN || playerPast) p.t += dt;
    if (!queued && toStop < 1) p.front += dt;
    if (queued) p.second = true; // (it stays the second to go after the one in front has gone)
    if (playerPast) {
      p.after += dt;
      if (p.after > PONDER_AFTER[p.second ? 1 : 0]) p.why = 'after';
    } else if (!queued && p.front > PONDER_FRONT && p.t > p.wait) p.why = 'alone';
    if (p.why) {
      p.phase = 'go';
      return d.kind === 'hill' ? V_HILL : V_ROLL;
    }
    return toStop > 0.5 ? Math.min(1.6, Math.sqrt(2 * PONDER_BRAKE * (toStop - 0.25))) : 0;
  }

  /**
   * A planned fall (FALL_EVERY) only where the player has time to see it (pile-ups, docs/features/pileups.md): at 20 mph a
   * friend leads by 4 to 5 m, and one that fell there was ridden into 0.6 s later, under anyone's reaction time. So while
   * the player is behind and would reach this spot in under FALL_CLEAR s at their speed, a due fall waits (nextFall
   * stays due). After FALL_DEFER s of waiting it goes as soon as the player is FALL_CLEAR_MIN s away, never nearer.
   * Only the scripted falls: a friend's other falls (and every pile-up) are as before.
   */
  _fallFair(dt, gap, pv) {
    const reach = gap > -1 ? Math.max(0, gap) / Math.max(pv, 0.1) : Infinity; // s until the player is here (not behind us: never)
    this.fallWait += dt;
    if (reach < FALL_CLEAR && (this.fallWait < FALL_DEFER || reach < FALL_CLEAR_MIN)) return false;
    this.fallWait = 0;
    return true;
  }

  /**
   * Steer round and slow past anyone down ahead (this.hazards: points with a radius, the board's and the body's, of
   * riders other than us). Returns { side, want }: the side offset to ride at (m off the centre line, + to the
   * trail's +x) and the speed to ride at. A fallen rider not seen in time (REACT_T, P_MISS) changes nothing.
   */
  _avoid(side, want) {
    const sim = this.sim;
    const out = { side, want };
    // forget the ones who are up again
    for (const who of this.seen.keys()) if (!this.hazards.some((h) => h.who === who)) this.seen.delete(who);
    if (!this.hazards.length) return out;
    const sp = Math.abs(sim.v);
    const yaw = sim.moveYaw ?? sim.yaw;
    const sg = sim.v < 0 ? -1 : 1;
    const fx = Math.sin(yaw) * sg;
    const fz = Math.cos(yaw) * sg;
    // (coming back to a fallen player: `return` slows by itself and stops short, and never misses them by not looking; but
    // one following right behind when they went down may still be too close to stop)
    const coming = this.state === 'return' || this.state === 'pit';
    let lo = -Infinity; // the side must be at least this ...
    let hi = Infinity; // ... and at most this (round every shape on its far side)
    for (const h of this.hazards) {
      const dx = h.x - sim.x;
      const dz = h.z - sim.z;
      const ahead = dx * fx + dz * fz;
      const dist = Math.hypot(dx, dz);
      if (dist > AVOID_LOOK || ahead < -1) continue;
      if (!this.seen.has(h.who)) this.seen.set(h.who, dist > Math.max(REACT_MIN, sp * REACT_T) && (coming || this.pileRng() >= P_MISS));
      if (!this.seen.get(h.who)) continue;
      if (ahead < AVOID_SLOW && dist < AVOID_SLOW) out.want = Math.min(out.want, V_PAST);
      if (coming) continue;
      const q = nearestTrail(h.x, h.z, _hz);
      const clear = h.r + RIDER_R + PASS_CLEAR;
      // pass on the side of the line away from them (by the board's own side of the tread when they lie dead centre)
      if (q.d > 0 || (q.d === 0 && this.side < 0)) hi = Math.min(hi, q.d - clear);
      else lo = Math.max(lo, q.d + clear);
    }
    if (lo > -Infinity || hi < Infinity) {
      // both limits at once (one shape each side of the line): squeeze between if there is room, else keep the side and creep
      if (lo <= hi) out.side = clamp(side, lo, hi);
      else out.want = Math.min(out.want, V_PAST);
    }
    return out;
  }

  /** Racing (`race` > 0): trailSpeed with a bermed bend taken faster (RACE_BERM); the slow places' caps as they are. */
  _raceSpeed(s, race) {
    const bend = bendSpeed(s) * (1 + race * RACE_BERM * Math.min(1.4, Math.abs(bermStrength(s))));
    return Math.min(bend, steepSpeed(s), rutSpeed(s), slowSpeed(s));
  }
  /** Racing: the ceiling, from V_MAX toward V_RACE, never within NOSE_MARGIN of the nosedive speed here or up the climb ahead. */
  _raceMax(s, race) {
    const nose = Math.min(this.sim.noseV, noseSpeed(climbAhead(s))) - NOSE_MARGIN;
    return V_MAX + race * (clamp(nose, V_MAX, V_RACE) - V_MAX);
  }

  /** Lean for a target speed, and step. */
  _drive(dt, want) {
    const sim = this.sim;
    const inp = this.input;
    inp.thr = clamp((want - sim.v) * 0.7, -1, 0.85);
    sim.step(dt, inp);
    if (sim.crashed) return;
    // A buddy is a better rider than its motor: it gets ASSIST on top of what the motor gives (or it
    // could never get back in front of a fast player), and it never nosedives.
    sim.overload = 0;
    if (sim.grounded && want > sim.v + 0.4) sim.v += Math.min(want - sim.v, ASSIST * dt);
  }
}

/** Riders who are up are solid to each other (the owner: "Don't let riders clip through each other"); one who is down is a pile-up (pileup.js). */
export const RIDER_SPACE = 1.25; // m between two riders' centres, on the ground
const SPACE_STEP = 0.2; // the most a friend is moved in one step (m): a pass at 12 m/s closing is 0.2 m a 60 Hz step
const _sep = { s: 0, d: 0 };

/**
 * Push friends' boards apart from the player (who is never moved: their physics is theirs) and from
 * each other, when they are closer than `min`. Ground distance only, so a rider jumping over is still "there".
 * @param player a BoardSim (or {x, z}); @param sims friends' BoardSims
 */
export function separate(player, sims, min = RIDER_SPACE) {
  const push = (a, b, share) => {
    // moves a away from b by `share` of the overlap (a is a BoardSim; b only needs x, z)
    let dx = a.x - b.x;
    let dz = a.z - b.z;
    let d = Math.hypot(dx, dz);
    if (d >= min) return;
    // (between riders who are up only: someone who is down is pileup.js's, not pushed aside. Riding into them is a pile-up)
    if (a.crashed || b.crashed) return;
    // in a boulder garden's corridor or down a split's path (slowplan.js) a sideways push puts a friend into a boulder:
    // there it is moved along the trail instead, the way it is from the other (a player holding 18 mph rode up on
    // a friend held to V_BOULDER, and it went down, cause 'rock')
    const q = nearestTrail(a.x, a.z, _sep);
    const zn = slowZone(q.s, 2);
    if (zn && zn.kind !== 'ford') {
      const inv = 1 / Math.sqrt(1 + trailDX(q.s) ** 2);
      const ru = (dz + dx * trailDX(q.s)) * inv; // how far a is up the trail from b
      const along = Math.sign(ru) || 1; // (further up: forward)
      // the distance t along the trail that puts a `min` from b: |r + t u| = min
      const t = -Math.abs(ru) + Math.sqrt(ru * ru + min * min - d * d);
      const m = Math.min(SPACE_STEP, t * share);
      a.x += along * trailDX(q.s) * inv * m;
      a.z += along * inv * m;
      return;
    }
    if (d < 1e-4) {
      dx = Math.cos(a.yaw ?? 0); // exactly on top: sideways of the way it faces
      dz = -Math.sin(a.yaw ?? 0);
      d = 1;
    }
    const m = Math.min(SPACE_STEP, (min - (d === 1 ? 0 : d)) * share);
    a.x += (dx / d) * m;
    a.z += (dz / d) * m;
  };
  for (let i = 0; i < sims.length; i++) {
    push(sims[i], player, 1);
    for (let j = i + 1; j < sims.length; j++) {
      push(sims[i], sims[j], 0.5);
      push(sims[j], sims[i], 0.5);
    }
  }
  for (const s of sims) push(s, player, 1); // (again: a friend pushed back off the other must not end up inside the player, as in single file down a corridor)
}
