// The friends you ride with: any number of buddies (two built at the start, more added as they are picked) (buddy.js decides how they ride), each with
// a board, a body and a character of their own. They exist on the title screen too, waiting
// a little way up the trail.

import { Buddy, separate } from './buddy.js';
import { makeBoard, poseBoard, setGuardColor } from './board.js';
import { GUARD_COLORS, GUARD_FALLBACK } from '../boardstyle.js';
import { keepSlots } from '../riderload.js';
import { GOOFY, offStyleOf, Rider } from './rider.js';
import { DrawView } from './drawview.js';
import { surfaceHeight } from '../world/land.js';
import { TOUCH_GAP } from '../pileup.js';

/**
 * A friend held still where `pin` { x, z, yaw } says (the tutorial's first step: Michelle holding the player's hands,
 * main.js): not ridden, not pushed apart (`separate`), stood on the ground there. `slot.pin = null` lets the buddy ride
 * on from that very spot.
 */
function pinned(sim, pin) {
  sim.x = pin.x;
  sim.z = pin.z;
  sim.yaw = sim.moveYaw = pin.yaw;
  sim.y = sim.fy = sim.groundY = surfaceHeight(pin.x, pin.z);
  sim.v = sim.vy = sim.fvy = 0;
  sim.thr = sim.steer = sim.lean = sim.yawRate = 0;
  sim.travelSign = 1;
  sim.grounded = true;
}

const JACKETS = [0x2f7f96, 0x7d9a2e, 0x7a4f9a, 0x9a3f4f, 0x3f5f9a, 0x8a7a2e, 0x2e8a6a, 0x5a5a5a]; // mannequin stand-ins: teal, moss, then more (never the player's orange)
const GET_UP = 0.8; // s a friend takes to get from the ground back onto the board

export class Friends {
  /**
   * @param colliders what a board or a tumbling body can hit (the player's list)
   * @param loadSkin (name, slot) => a character instance for that slot alone (see set)
   */
  constructor(scene, colliders, loadSkin) {
    this.loadSkin = loadSkin;
    this.colliders = colliders;
    this.onFall = null; // (name, sim, cause, slot index)
    this.stepOffOn = false; // friends step off when stopped (stepoff.js): main.js sets it while riding
    this.rest = 0; // rad: the boards' resting angle on the tail (workshop.js restAngle, set by main.js)
    this.pace = 1; // the friends' boards' BoardSim.pace (main.js: SCALE); a slot added later takes it too
    this.onSlot = null; // (slot, i): a slot was added (main.js: its character cache)
    this.scene = scene;
    this.slots = [];
    this._riding = [];
    this.grow(2); // (two, as there always were: a ride with one or two friends is exactly as before)
  }

  /** At least `n` slots. A new one rides in the mode, hold and field the others have. */
  grow(n) {
    while (this.slots.length < n) {
      const i = this.slots.length;
      const slot = { name: '', pin: null, buddy: new Buddy(i, this.colliders), board: makeBoard(), rider: new Rider({ jacket: JACKETS[i % JACKETS.length], seed: 7 + i * 6 }) };
      slot.eye = new DrawView(slot.buddy.sim);
      slot.seen = slot.buddy.sim; // (what was drawn last: update)
      slot.board.visible = slot.rider.root.visible = false;
      // a friend's board is small on screen and sits in its rider's shadow: eleven shadow draws saved each
      slot.board.traverse((o) => (o.castShadow = false));
      this.scene.add(slot.board, slot.rider.root);
      slot.buddy.onFall = (cause) => {
        slot.rider.startFall(slot.buddy.sim, cause);
        if (this.onFall) this.onFall(slot.name, slot.buddy.sim, cause, i);
      };
      slot.buddy.onUp = () => slot.rider.endFall(GET_UP);
      if (i > 0) {
        const b0 = this.slots[0].buddy;
        slot.buddy.sim.pace = this.pace;
        slot.buddy.mode = b0.mode;
        slot.buddy.race = b0.race;
        slot.buddy.raceHold = b0.raceHold;
        slot.buddy.field = b0.field;
      }
      this.slots.push(slot);
      // each knows the others, to queue behind at the lip of a steep drop (only the riding ones count: see step)
      for (const s of this.slots) s.buddy.mates = this.slots.filter((o) => o !== s).map((o) => o.buddy);
      if (this.onSlot) this.onSlot(slot, i);
    }
  }

  /**
   * 'friendly' or 'race' (the player's taunt, docs/features/taunt.md): every slot, riding or empty, so a friend picked
   * later rides in the same mode. place() and a respawn keep it; main.js sets 'friendly' on every new ride, with
   * `fresh` (buddy.js calm): no old race left to ease out of.
   */
  setMode(mode, { fresh = false } = {}) {
    for (const slot of this.slots) {
      if (fresh && mode !== 'race') slot.buddy.calm();
      else slot.buddy.mode = mode === 'race' ? 'race' : 'friendly';
    }
  }
  get mode() {
    return this.slots[0].buddy.mode;
  }
  /** true: race mode pauses (the ambulance has the ride); they ease back to friendly and race again after. */
  set raceHold(on) {
    for (const slot of this.slots) slot.buddy.raceHold = !!on;
  }
  get raceHold() {
    return this.slots[0].buddy.raceHold;
  }

  /** The tutorial's field ({ x, z, flat, rocks }: tutorial.js tutorialFieldDef), where they ride beside the player (buddy.js _fieldStep); null: the trail. */
  set field(f) {
    for (const slot of this.slots) slot.buddy.field = f || null;
  }
  get field() {
    return this.slots[0].buddy.field;
  }

  /** The riding ones. */
  get active() {
    return this.slots.filter((s) => s.name);
  }

  /**
   * Choose who rides along: any number of rider ids (slots are added as needed; '' or missing = nobody in that slot).
   * `loadSkin(name, slot)` is asked for every slot whose rider changes (an empty one too, as '') and
   * answers with a built character (or null for the mannequin) at once, or a promise of
   * `{ skin }`, or of null when a later pick for that slot overtook it (riderload.js `Picks`).
   * While a character downloads the mannequin stands in, in that character's colour (setLoading).
   * @returns a promise that settles when their characters have arrived
   */
  set(names, player) {
    this.grow(names.filter(Boolean).length);
    const who = keepSlots(
      this.slots.map((s) => s.name),
      names,
    ); // (a friend who stays keeps their slot and character)
    return Promise.all(
      this.slots.map((slot, i) => {
        const name = who[i];
        if (name === slot.name) return null;
        slot.name = name;
        slot.board.visible = slot.rider.root.visible = !!name;
        slot.buddy.ponder = null; // (nobody queues behind an empty slot at a steep drop)
        slot.rider.setSkin(null);
        const got = this.loadSkin(name, i);
        if (!name) return null;
        slot.buddy.place(player);
        slot.rider.endFall();
        slot.rider.stepOff.reset({ off: true }); // (placed standing still: beside the board, as a new ride starts)
        slot.rider.goofy = GOOFY.has(name);
        slot.rider.offStyle = offStyleOf(name);
        setGuardColor(slot.board, name);
        if (!got || typeof got.then !== 'function') {
          slot.rider.setLoading(null);
          slot.rider.setSkin(got || null); // built already (or the mannequin itself): no stand-in
          return null;
        }
        slot.rider.setLoading(GUARD_COLORS[name] ?? GUARD_FALLBACK); // the mannequin rides until the character arrives
        return got.then(
          (r) => {
            if (!r || slot.name !== name) return; // a later pick has overtaken this download
            if (r.skin) slot.rider.setSkin(r.skin, true);
            else slot.rider.setLoading(null); // unavailable: the mannequin in its own colours
          },
          (err) => console.warn('friend character unavailable, using the mannequin:', err),
        );
      }),
    );
  }

  /** Put everybody back in their places ahead of the player. */
  place(player, salt = 0) {
    for (const slot of this.active) {
      slot.buddy.place(player, salt);
      slot.rider.endFall();
      slot.rider.stepOff.reset({ off: true }); // a new ride (main.js resetTo): stood beside the board until they ride off
    }
  }

  /** The player is back on the board after a fall: each friend's wait to set off again (buddy.js START_DELAY_MAX); `salt` 0: none. */
  restart(salt = 0) {
    for (const slot of this.active) slot.buddy.restart(salt);
  }

  /**
   * One physics step. @param body where the player is: their board, or where they lie after a fall
   * @param pileup pileup.js: where everyone who is down lies, for a friend to ride round (optional)
   */
  step(dt, player, body, pileup = null) {
    this.slots.forEach((slot, i) => {
      if (!slot.name) return;
      if (slot.pin) return pinned(slot.buddy.sim, slot.pin);
      if (pileup) pileup.hazardsFor(i, slot.buddy.hazards);
      slot.buddy.collide = !!(pileup && pileup.enabled && pileup.collide); // (riders collide: buddy.js _noRam)
      slot.buddy.step(dt, player, body);
    });
    const riding = this._riding; // (no new arrays every step)
    riding.length = 0;
    for (const s of this.slots) if (s.name && !s.pin) riding.push(s.buddy.sim);
    // (a pinned friend stands where it is put; riders collide: the player can reach a friend, pileup.js TOUCH_GAP)
    separate(player, riding, undefined, pileup && pileup.enabled && pileup.collide ? TOUCH_GAP : 0, dt);
  }

  /** Round each physics step (drawview.js): what is drawn between two of them. */
  before() {
    for (const s of this.slots) if (s.name) s.eye.before();
  }
  after() {
    for (const s of this.slots) if (s.name) s.eye.after();
  }

  /** Once per frame, after the steps: pose boards and bodies, `alpha` of the way through the last step (1: where the sims are). */
  update(dt, alpha = 1) {
    for (const slot of this.slots) {
      if (!slot.name) continue;
      const r = slot.rider;
      const sim = slot.buddy.sim;
      r.peer = slot.buddy.ponder && slot.buddy.ponder.phase === 'wait' ? 1 : 0; // looking down a steep drop
      // stopped and waiting, a friend steps off as the player does (stepoff.js): a look only, read from their own board
      // (never fed back: their riding and timing are exactly as without). Not on the title screen (stepOffOn), not peering.
      r.stepOff.enabled = this.stepOffOn;
      r.stepOff.step(dt, { v: sim.v, grounded: sim.grounded, busy: sim.crashed || r.fall.active || r.rise > 0 || r.peer > 0, thr: sim.thr, steer: sim.steer, jump: sim.jumpHeld });
      poseBoard(slot.board, sim, r.offW * this.rest);
      r.advance(sim, slot.board, dt, this.colliders);
      const seen = (slot.seen = slot.eye.at(alpha));
      if (seen !== sim) poseBoard(slot.board, seen, r.offW * this.rest);
      r.draw(seen, slot.board, alpha < 1);
    }
  }
}
