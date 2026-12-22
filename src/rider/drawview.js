// What of a board is drawn between two physics steps (pure: no three.js, no DOM; tests/drawview.test.mjs).
//
// The physics runs in fixed steps and a frame is hardly ever a whole number of them: at SPEED_SCALE 1.25 a 60 Hz frame
// holds 2.5 steps, so frames took 2 and 3 in turn and the board, the friends and the camera on them advanced 0.084,
// 0.127, 0.084 m: a 30 Hz judder of the whole world. So a frame draws the state `alpha` of the way from the step before
// last to the last one, alpha being what is left in the accumulator over the step (main.js tick): a constant one step
// behind the clock (8.3 ms of the riders' world, 6.7 ms on the wall at 1.25) where it was anything from 0 to 1 behind.
//
// The rule: the sim is READ here and never written. `at()` answers with an object of its own that has the drawn values
// and reads everything else (crashed, grounded, travelSign, the methods) through to the live sim. Only what is drawn
// takes it (poseBoard, Rider.draw, the camera, uRider): everything that decides anything keeps the sim itself, and where
// a body lies is Rider.body, never Rider.root.

import { wrapAngle } from '../util.js';

const LINEAR = ['x', 'y', 'z', 'pitch', 'lean', 'wobbleRoll', 'bank', 'cross', 'slope', 'v', 'thr', 'steer', 'yawRate', 'latAccel', 'wheelAngle', 'landing', 'preload', 'absorb', 'tuck', 'pushback', 'qsSlam'];
const ANGLES = ['yaw', 'moveYaw']; // (the short way round)
const FIELDS = [...LINEAR, ...ANGLES, 'varial'];
const N = LINEAR.length;
const VARIAL = FIELDS.length - 1;
const YAW = N; // (index of 'yaw')
export const SNAP_DIST = 0.6; // m in one step (72 m/s): further is a jump to somewhere else (a friend put back), never drawn between

export class DrawView {
  constructor(sim) {
    this.sim = sim;
    this.a = new Float64Array(FIELDS.length); // before the last step
    this.b = new Float64Array(FIELDS.length); // after it
    this.ready = false;
    this.view = Object.create(sim);
  }

  _read(out) {
    const s = this.sim;
    for (let i = 0; i < FIELDS.length; i++) out[i] = s[FIELDS[i]] || 0;
  }

  /** Just before a physics step ... */
  before() {
    this._read(this.a);
  }
  /** ... and once everything that moves boards in that step has (friends pushed apart, pile-ups). */
  after() {
    this._read(this.b);
    this.ready = true;
  }

  /**
   * The board as it is drawn, `alpha` (0..1) of the way through the last step. The live sim itself at alpha 1, before any
   * step, when the sim has been put somewhere since its last step (a respawn, a checkpoint: nothing to draw between) and
   * when the step itself was a jump (SNAP_DIST).
   */
  at(alpha) {
    const { sim, a, b, view } = this;
    if (!(alpha < 1) || !this.ready) return sim;
    if (sim.x !== b[0] || sim.y !== b[1] || sim.z !== b[2] || sim.yaw !== b[YAW]) return sim;
    if (Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) > SNAP_DIST) return sim;
    for (let i = 0; i < N; i++) view[LINEAR[i]] = a[i] + (b[i] - a[i]) * alpha;
    for (let i = 0; i < ANGLES.length; i++) view[ANGLES[i]] = b[N + i] - wrapAngle(b[N + i] - a[N + i]) * (1 - alpha);
    // the body varial's phase starts over, and the stance flips, on the step it lands: never drawn back through the spin
    view.varial = b[VARIAL] > a[VARIAL] ? a[VARIAL] + (b[VARIAL] - a[VARIAL]) * alpha : b[VARIAL];
    return view;
  }
}
