// Third-person chase camera. It trails the rider on a damped arm, swings to stay
// behind the direction of travel, widens its field of view with speed, slides in
// front of tree trunks that would block the view and never dips below the ground.
// Sign conventions (yaw, lean, travelSign) are defined at the top of rider/physics.js.

import * as THREE from 'three';
import { groundHeight } from './world/land.js';
import { clamp, damp, wrapAngle } from './util.js';

const FALL_FOLLOW = 2.5; // 1/s: how quickly the camera drifts after a tumbling rider

// Look behind (the owner: "i want to press a button to have a look behind me camera. r1 on the
// controller."; "R2 should be jump. R1 should be lookback. I am using a PS5 controller"; then "for the
// reverse camera just have it swtich to reverse, not spin around, that was jarring"). While it is held
// (gamepad RB / R1, key B; main.js gates it to riding, not crashed, no fall, no ambulance) the camera
// is in front of the board, a little higher, looking back down the trail past the rider; let go and
// it is behind again. A hard cut both ways, no swing and no fade: on the frame it changes, every
// smoothed part of the arm (look-at point, length, height) jumps with it. Still third person.
export const LOOK_RISE = 0.45; // m: extra height looking back, so what follows shows over the rider
export const LOOK_BEHIND = 1.5; // m: the look-at point sits at least this far behind the rider looking back

// Camera views (the owner: "it makes me want a button where I can change camera perspectives now!"). Still third
// person only: each view is the chase arm's length and an extra height, nothing else; the orbit, the look-behind
// cut and the calm fall camera work the same in every view. Normal is the camera as it always was (3.7 m, no extra
// height). One press (key C, D-pad left / right, the on-screen Cam button; main.js camView) goes to the next view
// and drops any zoom; the view is kept (CAMVIEW_KEY), the zoom is not, so a reload is always the plain view.
export const CAM_VIEWS = [
  { id: 'closest', name: 'Closest', dist: 2.4, rise: -0.1 },
  { id: 'normal', name: 'Normal', dist: 3.7, rise: 0 },
  { id: 'far', name: 'Far', dist: 6, rise: 0.5 },
  { id: 'farthest', name: 'Farthest', dist: 9.5, rise: 1.1 },
]; // (the owner: "for the camera on the dpad, it is fine to have a few presets.  The closest, the farthest and 2 in between.")
export const DEFAULT_VIEW = 1; // Normal: the camera as it always was
export const CAMVIEW_KEY = 'tf-camview';
// Zoom (mouse wheel: input.js wheelZoom; D-pad up / down held: ZOOM_PAD m/s) moves the arm's length
// on top of the view, the length always within ZOOM_MIN .. ZOOM_MAX.
export const ZOOM_MIN = 2.2;
export const ZOOM_MAX = 11;
export const ZOOM_PAD = 3; // m/s with the D-pad held (the whole range in about 3 s)

/** The view's index for a saved id (unknown, missing, or storage that throws: Normal, 0). */
export function loadCamView(storage = globalThis.localStorage) {
  try {
    const i = CAM_VIEWS.findIndex((v) => v.id === storage.getItem(CAMVIEW_KEY));
    return i < 0 ? DEFAULT_VIEW : i;
  } catch {
    return DEFAULT_VIEW;
  }
}
/** Keep the view picked (storage may be missing or throw: then it is simply not kept). */
export function saveCamView(i, storage = globalThis.localStorage) {
  try {
    storage.setItem(CAMVIEW_KEY, CAM_VIEWS[i].id);
  } catch {
    /* storage may be unavailable */
  }
}
/** The zoom offset (m) after adding `delta`, kept so the arm (view.dist + zoom) stays within ZOOM_MIN .. ZOOM_MAX. */
export const zoomed = (view, zoom, delta) => clamp(zoom + delta, ZOOM_MIN - view.dist, ZOOM_MAX - view.dist);

export const LOOK_CLEAR = 0.7; // m: a rider this close to the reversed arm's line shortens it ...
export const LOOK_SHORT = 0.9; // m: ... to stop this far short of them (friends lead 4 to 8.5 m ahead: buddy.js)

/**
 * How long the arm may be (up to `want`) from the rider at (fx, fz) along -(sn, cs) without ending
 * in or beyond someone in `others` ([{x, z}], friends): the camera never sits inside a friend.
 */
export function armClear(fx, fz, sn, cs, want, others) {
  let allowed = want;
  for (const o of others) {
    const dx = o.x - fx;
    const dz = o.z - fz;
    const along = -(dx * sn + dz * cs); // metres out along the arm
    if (along <= 0 || along > want + LOOK_CLEAR) continue;
    if (Math.abs(dx * cs - dz * sn) > LOOK_CLEAR) continue;
    allowed = Math.min(allowed, along - LOOK_SHORT);
  }
  return allowed;
}

export const BOX_CLEAR = 0.5; // m: the arm stops this far short of a box (the ambulance) on its line

/**
 * How long the arm may be (up to `want`) from (fx, fz) along -(sn, cs) without ending inside `box`
 * ({x, z, yaw, w, f, b}: the ambulance's footprint, half width w, front f and back b along its yaw; null: none).
 * Looking around the knocked-out rider (input.js lookAround), the camera must not swing into the van.
 */
export function armBox(fx, fz, sn, cs, want, box) {
  if (!box) return want;
  const ax = Math.sin(box.yaw);
  const az = Math.cos(box.yaw);
  // the focus and the arm's direction in the box's own frame (x across, z along its yaw)
  const px = (fx - box.x) * az - (fz - box.z) * ax;
  const pz = (fx - box.x) * ax + (fz - box.z) * az;
  const dx = -sn * az + cs * ax;
  const dz = -sn * ax - cs * az;
  const W = box.w + BOX_CLEAR;
  let t0 = 0;
  let t1 = want;
  for (const [p, d, lo, hi] of [[px, dx, -W, W], [pz, dz, -box.b - BOX_CLEAR, box.f + BOX_CLEAR]]) {
    if (Math.abs(d) < 1e-9) {
      if (p <= lo || p >= hi) return want;
      continue;
    }
    let u0 = (lo - p) / d;
    let u1 = (hi - p) / d;
    if (u0 > u1) [u0, u1] = [u1, u0];
    t0 = Math.max(t0, u0);
    t1 = Math.min(t1, u1);
    if (t0 >= t1) return want;
  }
  return t0; // (the focus inside the clearance itself: 0, and the caller's floor holds)
}

/**
 * Where the arm ends and what it looks at, looking back (`back` true) or not. armYaw is the chase
 * yaw (behind the way of travel); travelYaw is the way of travel (riding switch included:
 * physics.js travelSign), so behind is always opposite the travel. lead (m) is how far ahead the
 * look-at point leads normally. Pure, for tests/lookback.test.mjs.
 */
export function lookBackPose(fx, fz, armYaw, travelYaw, back, dist, lead) {
  const e = back ? 1 : 0;
  const yaw = armYaw + Math.PI * e;
  const l = lead - e * (2 * lead + LOOK_BEHIND); // +lead ahead normally, lead + LOOK_BEHIND behind looking back
  return {
    yaw,
    px: fx - Math.sin(yaw) * dist,
    pz: fz - Math.cos(yaw) * dist,
    tx: fx + Math.sin(travelYaw) * l,
    tz: fz + Math.cos(travelYaw) * l,
    rise: LOOK_RISE * e,
  };
}

// Camera lag (the owner: "Right now when you turn the camera turns with the rider. Isn't a technique to have the camera
// to lag behind a bit? Because for things like going through the boulders it is real herky jerky at low speed";
// docs/features/camera-lag.md). The chase yaw used to ease straight onto the way of travel, so every flick of the nose
// weaving through boulders at walking pace swung the view. Now the heading it eases onto (`aim`) is itself eased first:
// two first-order stages in a row, the first slow up to boulder-garden speeds and quicker above them (CAMLAG_BASE +
// max(0, speed - CAMLAG_KNEE) * CAMLAG_GAIN, 1/s, divided by the lag amount). A quick zigzag barely moves the view; a
// held turn is followed a little later; at riding speed the first stage is quick, so turns still show the way ahead. Riding switch moves `aim` by the same half turn as the way of
// travel, and in a fall the first stage stands aside (the old fall camera, FALL_FOLLOW's calm). `?camlag=<n>` (0 to 4)
// sets the amount and is kept on this device; `?camlag=0` is the old camera bit for bit; `?camlag=default` forgets it.
export const CAMLAG = 1; // the default amount (1/s rates below divided by it); 0: off
export const CAMLAG_BASE = 2.4; // 1/s: the first stage's rate up to CAMLAG_KNEE (amount 1)
export const CAMLAG_KNEE = 5; // m/s on the wall clock (about 9 mph shown): weaving through boulders is slower than this
export const CAMLAG_GAIN = 1.2; // 1/s per m/s over the knee: how much quicker it gets with speed (amount 1)
export const CAMLAG_KEY = 'tf-camlag';
/** A usable amount: 0 to 4. */
export const camLagOk = (q) => typeof q === 'number' && q >= 0 && q <= 4;
/** The amount: `?camlag=<n>` from a URLSearchParams-like `params`, else the one saved on this device, else CAMLAG. */
export function camLag(params, saved = null) {
  if (params && params.has('camlag')) {
    const q = parseFloat(params.get('camlag'));
    return camLagOk(q) ? q : CAMLAG;
  }
  const s = saved == null || saved === '' ? NaN : +saved;
  return camLagOk(s) ? s : CAMLAG;
}

/**
 * One frame of the chase yaw. `st` ({yaw, aim, sign}) is changed in place: yaw the camera's heading, aim the eased way of
 * travel it follows, sign the last travelSign. travelYaw the way of travel (riding switch folded in), speed m/s on the wall
 * clock, lag the amount (0: the old single stage exactly). Pure, for tests/camlag.test.mjs.
 */
export function followYaw(st, travelYaw, travelSign, speed, crashed, dt, lag = CAMLAG) {
  const rate = crashed ? 0.6 : 2.4 + Math.min(2.5, speed * 0.3);
  if (lag > 0 && !crashed) {
    if (st.sign !== undefined && travelSign !== st.sign) st.aim += Math.PI; // (riding switch: the way of travel turned half round at once)
    const r1 = (CAMLAG_BASE + Math.max(0, speed - CAMLAG_KNEE) * CAMLAG_GAIN) / lag;
    st.aim += wrapAngle(travelYaw - st.aim) * (1 - Math.exp(-r1 * dt));
  } else st.aim = travelYaw; // (off, or in a fall: the old camera follows the way of travel itself)
  st.sign = travelSign;
  st.yaw += wrapAngle(st.aim - st.yaw) * (1 - Math.exp(-rate * dt));
  return st.yaw;
}

export class ChaseCamera {
  constructor(camera, forest) {
    this.camera = camera;
    this.forest = forest;
    this.yaw = 0;
    this.lag = CAMLAG; // the camera lag amount (camLag; set by main.js): 0 the old camera
    this._fy = { yaw: 0, aim: 0, sign: undefined }; // followYaw's state (yaw is this.yaw's)
    this.orbit = 0; // user look-around offset
    this.orbitPitch = 0;
    this.orbitHold = 0;
    this.view = DEFAULT_VIEW; // CAM_VIEWS index (setView)
    this.zoom = 0; // m on top of the view's arm (zoomed): the wheel, the D-pad
    this.plain = false; // true: frame as Normal with no zoom whatever the view (main.js: the title screen's backdrop)
    this.distBase = CAM_VIEWS[DEFAULT_VIEW].dist;
    this.dist = CAM_VIEWS[DEFAULT_VIEW].dist;
    this.rise = 0.62; // camera height above the point it looks at: high enough to see the trail past the rider
    this.lift = 0; // extra height while friends ride ahead, so they show over the rider's shoulders (set by main.js)
    this.lifted = 0;
    this.tilt = 0; // radians the view is tipped up (main.js: the ring world stands higher than the picture)
    this.viewRise = 0; // the view's extra height, eased (CAM_VIEWS rise)
    this.target = new THREE.Vector3();
    this.pos = new THREE.Vector3();
    this.focus = new THREE.Vector3(); // what the arm hangs from: the rider, or a calm point near a tumbling body
    this.shake = 0;
    this.t = 0;
    this.baseFov = camera.fov;
    this._v = new THREE.Vector3();
    this.inited = false;
    this.lookBack = false; // held: look behind (set by main.js tick() each frame)
    this.look = false; // looking back this frame (a hard cut: lookBack, never while crashed)
    this.speedScale = 1; // the world's pace against the wall clock (main.js SCALE, physics.js SPEED_SCALE)
    this.others = []; // [{x, z}]: friends, kept off the reversed arm (set by main.js)
    this.box = null; // the ambulance's footprint while it is there (armBox; set by main.js), kept off the arm
  }

  /** Go to view `i` (wrapped); any zoom is dropped, so a press always brings back that view's own framing. */
  setView(i) {
    const n = CAM_VIEWS.length;
    this.view = ((i % n) + n) % n;
    this.zoom = 0;
    return CAM_VIEWS[this.view];
  }
  /** The next view (dir 1) or the one before (-1). */
  cycleView(dir = 1) {
    return this.setView(this.view + dir);
  }

  snap(sim) {
    this.yaw = sim.yaw;
    this._fy.aim = sim.yaw;
    this._fy.sign = undefined;
    this.orbit = 0;
    this.orbitPitch = 0;
    this.look = false; // (a respawn or a new ride never starts looking back)
    this.inited = false;
  }

  /** @param at world point to look at (the rider's chest, or the body while it tumbles) */
  update(sim, at, input, dt) {
    this.t += dt;
    const speed = Math.abs(sim.v) * this.speedScale; // (over the ground per wall second: its lead, distance, shake and field of view follow that)
    // A tumbling body flicks about and the camera must not follow every flick: in a wipe-out the
    // arm hangs from a point that drifts after the body. The owner: "when I fall the camera does a
    // lot of jiggling. It should not."
    const focus = this.focus;
    if (!this.inited || !sim.crashed) focus.copy(at);
    else focus.set(damp(focus.x, at.x, FALL_FOLLOW, dt), damp(focus.y, at.y, FALL_FOLLOW, dt), damp(focus.z, at.z, FALL_FOLLOW, dt));

    // user orbit, easing back behind the rider once they let go and are moving
    if (input.orbitX !== 0 || input.orbitY !== 0) this.orbitHold = 1.6;
    this.orbit = wrapAngle(this.orbit + input.orbitX);
    this.orbitPitch = clamp(this.orbitPitch + input.orbitY, -0.5, 0.9);
    input.orbitX = input.orbitY = 0;
    const view = this.plain ? CAM_VIEWS[DEFAULT_VIEW] : CAM_VIEWS[this.view];
    if (!this.plain) this.zoom = zoomed(view, this.zoom, input.zoom);
    input.zoom = 0;
    this.distBase = view.dist + (this.plain ? 0 : this.zoom);
    this.orbitHold -= dt;
    if (this.orbitHold <= 0 && speed > 1) {
      this.orbit = damp(this.orbit, 0, 2.2, dt);
      this.orbitPitch = damp(this.orbitPitch, 0, 2.2, dt);
    }

    // follow the direction of travel (so riding switch keeps the trail in view)
    // (in the air that is the flight path, moveYaw, so a twist of the nose does not swing the view)
    const my = sim.moveYaw ?? sim.yaw;
    const travelYaw = sim.travelSign < 0 ? my + Math.PI : my;
    const fy = this._fy;
    fy.yaw = this.yaw;
    this.yaw = followYaw(fy, travelYaw, sim.travelSign, speed, sim.crashed, dt, this.lag); // (camera lag: CAMLAG)
    const leadYaw = this.lag > 0 ? fy.aim : travelYaw; // (the look-at point leads along the eased heading too, so it does not twitch with the nose)
    // look behind: the camera cuts to the front of the board and back (never while crashed: a crash cuts back at once)
    const back = this.lookBack && !sim.crashed;
    const cut = back !== this.look; // this frame it changes: nothing below may glide from the other pose
    this.look = back;
    const e = back ? 1 : 0;
    // lead the look-at point a little into the direction of travel (behind the rider when looking back)
    const lead = Math.min(2.2, speed * 0.22);
    const lp = lookBackPose(focus.x, focus.z, this.yaw + this.orbit, back ? travelYaw : leadYaw, back, 1, lead);
    const yaw = lp.yaw;

    const wantDist = this.distBase + speed * 0.05;
    const sn = Math.sin(yaw);
    const cs = Math.cos(yaw);

    const tx = lp.tx;
    const tz = lp.tz;
    const ty = focus.y;
    if (!this.inited || cut) this.target.set(tx, ty, tz);
    this.target.x = damp(this.target.x, tx, 14, dt);
    this.target.z = damp(this.target.z, tz, 14, dt);
    this.target.y = damp(this.target.y, ty, 8, dt);

    // keep trunks out of the line of sight by shortening the arm
    const block = this.forest.segmentBlock(focus.x, focus.z, focus.x - sn * wantDist, focus.z - cs * wantDist, 0.3);
    let allowed = Math.max(1.6, wantDist * block);
    if (back) allowed = Math.max(1.6, Math.min(allowed, armClear(focus.x, focus.z, sn, cs, wantDist, this.others))); // (looking back: not inside a friend ahead)
    const boxed = this.box ? Math.max(1.6, armBox(focus.x, focus.z, sn, cs, wantDist, this.box)) : Infinity; // (looking round a knockout: never inside the van)
    allowed = Math.min(allowed, boxed);
    if (cut) this.dist = allowed;
    else this.dist = allowed < this.dist ? damp(this.dist, allowed, 14, dt) : damp(this.dist, allowed, 2.2, dt);
    if (this.dist > boxed) this.dist = boxed; // (the van at once, however fast the view swings: no frame inside it)

    this.lifted = this.inited ? damp(this.lifted, this.lift, 2, dt) : this.lift;
    this.viewRise = this.inited ? damp(this.viewRise, view.rise, 2.2, dt) : view.rise; // (a new view glides, as the arm's length does)
    const pitchUp = this.rise + this.viewRise + this.lifted + lp.rise + this.orbitPitch * this.dist * 0.6;
    let px = focus.x - sn * this.dist;
    let pz = focus.z - cs * this.dist;
    let py = focus.y + pitchUp + (this.dist - 3.7) * 0.2;
    // terrain clearance at the camera and halfway along the arm
    const floor = Math.max(groundHeight(px, pz), groundHeight((px + focus.x) / 2, (pz + focus.z) / 2) - 0.4) + 0.55;
    if (py < floor) py = floor;
    if (!this.inited || cut) {
      this.pos.set(px, py, pz);
      this.inited = true;
    }
    this.pos.x = px;
    this.pos.z = pz;
    this.pos.y = damp(this.pos.y, py, 7, dt);
    if (this.pos.y < floor - 0.25) this.pos.y = floor - 0.25;

    // vibration: rough ground, landings and crashes (never speed alone: the owner, "Should only happen when you run over something, not when just riding")
    this.shake = damp(this.shake, 0, 5, dt);
    const s = sim.crashed ? 0 : (this.shake + sim.rough * 0.012) * (1 - e); // (none while looking back)
    const t = this.t;
    const jx = (Math.sin(t * 37.1) + Math.sin(t * 59.3)) * s;
    const jy = (Math.sin(t * 43.7) + Math.sin(t * 71.9)) * s;

    this.camera.position.set(this.pos.x + cs * jx, this.pos.y + jy, this.pos.z - sn * jx);
    this._v.copy(this.target);
    this._v.y += jy * 0.5;
    this.camera.lookAt(this._v);
    if (this.tilt && !back) this.camera.rotateX(this.tilt * Math.min(1, this.dist / 4)); // (less close in, or the board goes out of the bottom)
    // a touch of roll into the carve
    this.camera.rotateZ(sim.lean * sim.travelSign * 0.12 * (1 - e)); // (faded out looking back: from the front it would read mirrored)

    const fov = this.baseFov + Math.min(11, speed * 1.1);
    if (Math.abs(fov - this.camera.fov) > 0.01) {
      this.camera.fov = damp(this.camera.fov, fov, 4, dt);
      this.camera.updateProjectionMatrix();
    }
    this.camera.updateMatrixWorld();
  }
}
