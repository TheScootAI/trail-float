// The rider: a procedurally posed figure standing sideways on the board (regular
// stance: left foot forward, chest facing the right of travel). Joint positions are
// solved analytically every frame from the sim state - legs by two-bone IK from the
// foot pads, a spine that angulates into carves, arms that balance - and simple
// tapered limbs are stretched between the joints.
//
// Base frame (yaw only): +Z nose, +X heel side, +Y up, origin at the contact patch.
// Sign conventions are defined at the top of physics.js.

import * as THREE from 'three';
import { WHEEL_R, PAD_TOP, PAD_Z, SPINE_LEAN } from './dims.js';
import { clamp, damp, smoothstep } from '../util.js';
import { Ragdoll, JOINTS } from './ragdoll.js';
import { mergeStatic } from './merge.js';
import { MOTION, RiderMotion } from './idle.js';
import { StepOff } from './stepoff.js';

// Proportions of the built-in mannequin. A rigged character (skin.js) brings its own,
// in the same shape, so the pose solver works for either.
export const MANNEQUIN_DIMS = {
  thigh: 0.45,
  shin: 0.45,
  upper: 0.3,
  fore: 0.27,
  ankleH: 0.1, // ankle joint above the sole
  chestLen: 0.3, // pelvis -> chest, pelvis -> neck, neck -> head, along the spine
  neckLen: 0.51,
  headLen: 0.155,
  hip: [0.1, -0.03, 0], // left hip joint from the pelvis: left, up the spine, forward
  sh: [0.178, -0.075, 0], // left shoulder joint from the neck, in the chest's frame
};
const CHEST_H = 1.12; // where the chase camera looks while riding
// Stepped off at a stop (stepoff.js; docs/features/step-off.md): the nose foot (the left, regular; the right, goofy, by
// the mirror) goes down on the ground and the hands go to the hips. Two ways (OFF_STYLE, by character id):
//   'side'    (everyone by default; the owner first asked for "to the right of the board, like around the middle of the
//             board to the right.", then: "Oh crap, I messed up.  I told you earlier that the rider should have his foot
//             to the right of the board when stopped, i meant left!   It is at the right distance though.  Just wrong
//             side of the board."): the foot steps down on the ground beside the deck at about its middle, on the HEEL
//             side (+X: the LEFT of the board seen from the chase camera behind a regular rider; a goofy rider, by the
//             mirror, steps to their own heel side, the right of the board), toes turned toward the nose, the hips over
//             the gap between the feet and opened toward the nose (so the stepped-back leg is not twisted behind them);
//   'back'    (Trooper and Bolt, the robots: "if you want to leave that animation for Trooper and the Robot, it might be
//             their signature moves?"): the first one, the foot down beside the nose on the toe side, body square.
const OFF_FEET = {
  back: { x: -0.2, z: 0.36, yaw: 0.45, turn: 0, chest: 0, hipX: -0.06, hipZ: 0.05 }, // m in the base frame (toe side, ahead of the front pad), rad turned toward the nose
  side: { x: 0.36, z: 0.02, yaw: 0.4, turn: 0.3, chest: 0.25, hipX: 0.12, hipZ: -0.06 }, // (clear of the deck's heel-side edge, mid-length; turn / chest: rad the hips / chest open toward the nose)
};
/** How each character steps off at a stop (OFF_FEET); anyone not listed steps off 'side'. */
export const OFF_STYLE = { trooper: 'back', bolt: 'back' };
export const offStyleOf = (id) => OFF_STYLE[id] || 'side';
const QS_SIT = { drop: 0.04, back: 0.06 }; // m the hips go down and back toward the slammed tail in a quick stop (sim.qsSlam)
const OFF_LIFT = 0.13; // m the foot is lifted on its way across (sin bump)
const OFF_DROP = 0.03; // m the hips settle; more if a leg could not reach otherwise (see _solve)
const OFF_REACH = 0.985; // of the leg's full length: the most either leg is stretched while off
// Held hands (the tutorial's first step: main.js, tutorial.js holdPoints): `hold.w` 0..1 sends the two hands to world
// points `hold.L` / `hold.R` (after the goofy mirror, so either stance), squares the chest and hips to face across the
// board (HOLD_FACE: the beta of `facing` below, 0 = square to the toe side) and turns the head the same way.
const HOLD_FACE = { hips: 0.05, chest: 0.08, head: 0.15 };
const PRELOAD_CROUCH = 0.2; // how much deeper the crouch is at a full preload (sim.preload 1; the crouch tops out at 0.36)
const Y = new THREE.Vector3(0, 1, 0);

const v = () => new THREE.Vector3();
const lerp = (a, b, t) => a + (b - a) * t;

function limbGeo(r0, r1) {
  const g = new THREE.CylinderGeometry(r1, r0, 1, 12, 1);
  g.translate(0, 0.5, 0);
  return g;
}
const _q = new THREE.Quaternion();
const _offQ = new THREE.Quaternion();
const _offE = new THREE.Euler();
const _MIRROR = new THREE.Matrix4().makeScale(-1, 1, 1); // reflection across the board's long plane
const _bm = new THREE.Matrix4();
const _inv = new THREE.Matrix4();
const _mt = new THREE.Vector3();
const MIRROR_PAIRS = [['hipL', 'hipR'], ['kneeL', 'kneeR'], ['ankL', 'ankR'], ['toeL', 'toeR'], ['shL', 'shR'], ['elL', 'elR'], ['haL', 'haR']];

/** m the body rises at the top of a body varial's spin, over the board wherever it is (a look only: physics.js "body varial"). */
export const VARIAL_LIFT = 0.22;

/** Riders who stand goofy (right foot forward, chest facing the left of travel). Regular is left foot forward. */
export const GOOFY = new Set(['trooper', 'ranger']);
const _d = v();
function stretch(mesh, a, b) {
  _d.subVectors(b, a);
  const len = _d.length();
  mesh.position.copy(a);
  mesh.quaternion.setFromUnitVectors(Y, _d.multiplyScalar(1 / (len || 1)));
  mesh.scale.set(1, len, 1);
}
const _m = new THREE.Matrix4();
function orient(obj, origin, xAxis, yAxis, zAxis) {
  _m.makeBasis(xAxis, yAxis, zAxis);
  obj.quaternion.setFromRotationMatrix(_m);
  obj.position.copy(origin);
}
/** Two-bone IK: joint position for root->end with segment lengths a, b bending toward pole. */
const _ik1 = v();
const _ik2 = v();
function solveIK(root, end, a, b, pole, out) {
  _ik1.subVectors(end, root);
  let d = _ik1.length();
  const maxD = (a + b) * 0.999;
  if (d > maxD) d = maxD;
  _ik1.normalize();
  const x = (a * a - b * b + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, a * a - x * x));
  // component of pole perpendicular to the limb axis
  _ik2.copy(pole).addScaledVector(_ik1, -pole.dot(_ik1));
  if (_ik2.lengthSq() < 1e-8) _ik2.set(1, 0, 0);
  _ik2.normalize();
  return out.copy(root).addScaledVector(_ik1, x).addScaledVector(_ik2, h);
}

const GLOW_TIME = 0.5; // s: a character that has just arrived fades in from its stand-in's colour

export class Rider {
  /** @param look optional mannequin colours ({ jacket }), so friends do not all wear the same hoodie */
  constructor(look = {}) {
    this.root = new THREE.Group();
    this.root.name = 'rider';

    const skin = new THREE.MeshStandardMaterial({ color: 0xc58c6a, roughness: 0.7 });
    const jacket = new THREE.MeshStandardMaterial({ color: look.jacket ?? 0xc8501e, roughness: 0.85 });
    const pants = new THREE.MeshStandardMaterial({ color: 0x323d52, roughness: 0.92 });
    const shoe = new THREE.MeshStandardMaterial({ color: 0x1a1a1c, roughness: 0.8 });
    const sole = new THREE.MeshStandardMaterial({ color: 0x2b2622, roughness: 0.95 }); // dark gum rubber
    const glove = new THREE.MeshStandardMaterial({ color: 0x18191b, roughness: 0.8 });
    const helmet = new THREE.MeshStandardMaterial({ color: 0xe9e6dc, roughness: 0.35 });
    const pack = new THREE.MeshStandardMaterial({ color: 0x23272b, roughness: 0.9 });

    const add = (mesh) => {
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.root.add(mesh);
      return mesh;
    };
    const sphere = (r, mat, sx = 1, sy = 1, sz = 1) => {
      const m = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12), mat);
      m.scale.set(sx, sy, sz);
      return add(m);
    };

    this.m = {
      thigh: [add(new THREE.Mesh(limbGeo(0.098, 0.07), pants)), add(new THREE.Mesh(limbGeo(0.098, 0.07), pants))],
      shin: [add(new THREE.Mesh(limbGeo(0.068, 0.052), pants)), add(new THREE.Mesh(limbGeo(0.068, 0.052), pants))],
      knee: [sphere(0.07, pants), sphere(0.07, pants)],
      upper: [add(new THREE.Mesh(limbGeo(0.062, 0.05), jacket)), add(new THREE.Mesh(limbGeo(0.062, 0.05), jacket))],
      fore: [add(new THREE.Mesh(limbGeo(0.05, 0.04), jacket)), add(new THREE.Mesh(limbGeo(0.05, 0.04), jacket))],
      elbow: [sphere(0.05, jacket), sphere(0.05, jacket)],
      shoulder: [sphere(0.064, jacket), sphere(0.064, jacket)],
      hand: [sphere(0.047, glove, 0.85, 1.15, 0.7), sphere(0.047, glove, 0.85, 1.15, 0.7)],
      foot: [new THREE.Group(), new THREE.Group()],
      hips: sphere(0.165, pants, 1.05, 0.72, 0.8),
      neck: add(new THREE.Mesh(limbGeo(0.045, 0.042), skin)),
      head: new THREE.Group(),
      torso: new THREE.Group(),
    };
    // torso: lathe profile from waist to shoulders, flattened front-to-back
    const prof = [
      [0.0, -0.02], [0.118, -0.02], [0.128, 0.04], [0.132, 0.14], [0.15, 0.27], [0.162, 0.36], [0.15, 0.43], [0.1, 0.485], [0.055, 0.51], [0.0, 0.515],
    ].map(([r, y]) => new THREE.Vector2(r, y));
    const torsoMesh = new THREE.Mesh(new THREE.LatheGeometry(prof, 20), jacket);
    torsoMesh.scale.set(1.2, 1, 0.78);
    torsoMesh.castShadow = torsoMesh.receiveShadow = true;
    this.m.torso.add(torsoMesh);
    const bag = new THREE.Mesh(new THREE.SphereGeometry(0.13, 14, 10), pack);
    bag.scale.set(0.95, 1.25, 0.55);
    bag.position.set(0, 0.27, -0.14);
    bag.castShadow = true;
    this.m.torso.add(bag);
    // hoodie hood bunched behind the neck, and a hem band so the jacket doesn't read as a cone
    const hood = new THREE.Mesh(new THREE.SphereGeometry(0.1, 14, 10), jacket);
    hood.scale.set(1.15, 0.6, 0.8);
    hood.position.set(0, 0.5, -0.07);
    hood.castShadow = true;
    this.m.torso.add(hood);
    const hem = new THREE.Mesh(new THREE.TorusGeometry(0.124, 0.022, 8, 20), jacket);
    hem.rotation.x = Math.PI / 2;
    hem.scale.set(1.2, 0.78, 1);
    hem.position.y = -0.01;
    this.m.torso.add(hem);
    this.root.add(this.m.torso);

    // head + helmet (local +Z = face)
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.1, 18, 14), skin);
    skull.scale.set(0.9, 1.08, 1);
    const shell = new THREE.Mesh(new THREE.SphereGeometry(0.118, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.56), helmet);
    shell.scale.set(0.96, 1.05, 1.08);
    shell.position.y = 0.012;
    shell.rotation.x = -0.12;
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.09, 0.012, 16, 1, false, -Math.PI / 2.4, Math.PI / 1.2), helmet);
    brim.position.set(0, 0.035, 0.07);
    brim.rotation.x = 0.18;
    const dark = new THREE.MeshStandardMaterial({ color: 0x101114, roughness: 0.25, metalness: 0.3 });
    const shades = new THREE.Mesh(new THREE.CylinderGeometry(0.103, 0.103, 0.036, 20, 1, true, -1.05, 2.1), dark);
    shades.material.side = THREE.DoubleSide;
    shades.scale.set(0.9, 1, 1);
    shades.position.set(0, 0.014, 0.002);
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.014, 0.04, 8), skin);
    nose.position.set(0, -0.012, 0.098);
    nose.rotation.x = 0.5;
    const hair = new THREE.Mesh(new THREE.SphereGeometry(0.1, 14, 10, Math.PI, Math.PI, Math.PI * 0.42, Math.PI * 0.3), new THREE.MeshStandardMaterial({ color: 0x3a2a1c, roughness: 0.9 }));
    hair.scale.set(0.95, 1.05, 1.04);
    hair.position.set(0, 0.0, -0.012);
    const strap = new THREE.Mesh(new THREE.TorusGeometry(0.094, 0.006, 6, 20, Math.PI), dark);
    strap.rotation.set(0, Math.PI / 2, Math.PI);
    strap.position.set(0, 0.0, 0.01);
    for (const o of [skull, shell, brim, shades, nose, strap, hair]) {
      o.castShadow = true;
      this.m.head.add(o);
    }
    this.root.add(this.m.head);

    // shoes (local +Z = toes)
    for (const f of this.m.foot) {
      const upper = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.07, 0.27), shoe);
      upper.position.set(0, 0.055, 0.035);
      const toe = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 8), shoe);
      toe.scale.set(1, 0.7, 1.1);
      toe.position.set(0, 0.045, 0.165);
      const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.055, 0.08, 10), shoe);
      cuff.position.set(0, 0.1, -0.04);
      const s = new THREE.Mesh(new THREE.BoxGeometry(0.108, 0.022, 0.29), sole);
      s.position.set(0, 0.011, 0.04);
      for (const o of [upper, toe, cuff, s]) {
        o.castShadow = true;
        f.add(o);
      }
      this.root.add(f);
    }

    // head, torso and shoes are rigid: one mesh per material each
    mergeStatic(this.m.head);
    mergeStatic(this.m.torso);
    for (const f of this.m.foot) mergeStatic(f);

    this.dims = MANNEQUIN_DIMS;
    // the mannequin's materials, and their own colours: tinted as a character's stand-in (setLoading)
    this.mats = { skin, jacket, pants, shoe, sole, glove, helmet, pack };
    this._base = Object.fromEntries(Object.entries(this.mats).map(([k, m]) => [k, m.color.clone()]));
    this.loading = null; // the colour of the character on its way (the mannequin stands in, pulsing)
    this._glow = null; // a character that just arrived, its glow fading (see _shimmer)
    this.skin = null; // rigged character, once one has been attached
    this.parts = [...this.root.children]; // the mannequin's own meshes

    // joint scratch space
    this.j = {};
    for (const k of ['pelvis', 'chest', 'neck', 'head', 'hipL', 'hipR', 'kneeL', 'kneeR', 'ankL', 'ankR', 'toeL', 'toeR', 'shL', 'shR', 'elL', 'elR', 'haL', 'haR', 'up', 'spine', 'fP', 'rP', 'fC', 'rC', 'fH', 'hx', 'hy', 'hz', 'pole', 'tmp', 'tmp2', 'zc']) this.j[k] = v();
    this.boardM = new THREE.Matrix4();
    this.crouch = 0.08;
    this.crouchV = 0;
    this.headLook = 1.2;
    this.peer = 0; // 1 = standing at the lip of a steep drop, looking down it (friends.js sets it; eased into `peering`)
    this.peering = 0;
    this.goofy = false; // right foot forward: the regular pose, mirrored (see _pose)
    this.switchPose = false; // facing the tail after a body varial: the stance's mirror on top (see _varial)
    this.offStyle = 'side'; // how this character steps off at a stop (OFF_STYLE: main.js / friends.js set it with goofy)
    this._ms = { lean: 0, steer: 0, yawRate: 0, preload: 0, absorb: 0 };
    this.t = 0;
    this.armL = v();
    this.armR = v();
    // riding straight: knee bob, elbows, now and then a look back (idle.js); motionScale 0 turns it off
    this.motion = new RiderMotion(look.seed);
    this.motionScale = 1;
    // stepping off at a stop (stepoff.js): main.js / friends.js step it before posing the board; offForce (0..1) is for screenshots
    this.stepOff = new StepOff();
    this.offForce = null;
    this.offEndForce = null; // (with offForce: which end, +1 / -1, for tests and stills)
    // held hands: the owner of `hold` (main.js) sets w (eased) and the two world points; 0 = the pose as ever
    this.hold = { w: 0, L: v(), R: v() };
    this._mi = { v: 0, steer: 0, latAccel: 0, grounded: true, landing: 0, preload: 0, absorb: 0, jumpHeld: false, rough: 0, busy: false };

    // wipe-out state: the joints are handed to a ragdoll (see ragdoll.js)
    this.ragdoll = new Ragdoll();
    this.fall = { active: false, calm: 0 };
    // getting up without a cut (endFall(seconds)): joints ease from where the body lay to the riding pose
    this.rise = 0;
    this.riseT = 1;
    this.from = Object.fromEntries(JOINTS.map((n) => [n, v()]));
    this.to = Object.fromEntries(JOINTS.map((n) => [n, v()]));
    // where the rider really is (advance): the root's matrix and the joints as solved from the sim itself. `root` and `j`
    // hold what is DRAWN, between two physics steps (draw); a fall starts from these, and `body` is what the friends, the
    // pile-ups, the ambulance and the wildlife go by, so nothing drawn ever gets back into the ride (drawview.js)
    this.body = v();
    this.real = { m: new THREE.Matrix4(), j: Object.fromEntries(JOINTS.map((n) => [n, v()])) };
  }

  /**
   * Replace the mannequin with a rigged character (see skin.js).
   * @param glow fade in from the stand-in's colour (riderload.js: the swap after a download)
   */
  setSkin(skin, glow = false) {
    if (this._glow) this._endGlow();
    if (this.skin) this.root.remove(this.skin.object);
    if (skin && glow && this.loading) this._startGlow(skin, this.loading);
    if (skin) this.setLoading(null);
    this.skin = skin;
    this.dims = skin ? skin.dims : MANNEQUIN_DIMS;
    for (const p of this.parts) p.visible = !skin;
    if (skin) this.root.add(skin.object);
  }

  /**
   * The mannequin as a stand-in for a character still downloading: dressed in that character's
   * colour (GUARD_COLORS) and pulsing softly. Colours and emissive only (uniforms: no recompile).
   * @param color 0xRRGGBB, or null for the mannequin's own look
   */
  setLoading(color) {
    const M = this.mats;
    const B = this._base;
    for (const k in M) {
      M[k].color.copy(B[k]);
      M[k].emissive.setRGB(0, 0, 0);
    }
    if (color == null) {
      this.loading = null;
      return;
    }
    const c = (this.loading = new THREE.Color(color));
    M.jacket.color.copy(c);
    M.pants.color.lerp(c, 0.35).multiplyScalar(0.75);
    M.helmet.color.lerp(c, 0.55);
    M.pack.color.lerp(c, 0.3);
    this._shimmer();
  }

  _startGlow(skin, color) {
    const mats = new Map();
    skin.object.traverse((o) => {
      if (!o.isMesh) return;
      for (const m of [].concat(o.material)) if (m.emissive && !mats.has(m)) mats.set(m, { e: m.emissive.clone(), i: m.emissiveIntensity });
    });
    this._glow = { mats, col: color.clone(), t0: performance.now() / 1000 };
  }

  _endGlow() {
    for (const [m, o] of this._glow.mats) {
      m.emissive.copy(o.e);
      m.emissiveIntensity = o.i;
    }
    this._glow = null;
  }

  /** The stand-in's pulse and a new character's fade-in, on wall time (they run while paused too). */
  _shimmer() {
    const now = performance.now() / 1000;
    if (this.loading) {
      const k = 0.08 + 0.14 * (0.5 + 0.5 * Math.sin((now * Math.PI * 2) / 1.3));
      for (const m of Object.values(this.mats)) m.emissive.copy(this.loading).multiplyScalar(k);
    }
    const g = this._glow;
    if (g) {
      const f = clamp((now - g.t0) / GLOW_TIME, 0, 1);
      if (f >= 1) return this._endGlow();
      const w = 0.35 * (1 - f) * (1 - f);
      for (const [m, o] of g.mats) {
        m.emissiveIntensity = 1;
        m.emissive.copy(o.e).multiplyScalar(o.i).lerp(g.col, w);
      }
    }
  }

  /**
   * Throw the rider. Every joint starts where the animated pose left it and inherits
   * the board's velocity; what happens next depends on what stopped the board.
   */
  startFall(sim, cause) {
    // (the body carries on the way the board was travelling: after a crooked landing, 'sideways', that is not where the nose points)
    const sn = Math.sin(sim.moveYaw ?? sim.yaw);
    const cs = Math.cos(sim.moveYaw ?? sim.yaw);
    const J = this.real.j;
    // how much of the board's speed each part of the body keeps
    const lower = { ankL: 1, ankR: 1, toeL: 1, toeR: 1, kneeL: 1, kneeR: 1, hipL: 1, hipR: 1, pelvis: 1 };
    let drop = 0;
    let pitch = 0;
    let side = 0; // m/s toward board +X for the upper body (a speed wobble)
    let upper = 1; // how much of the board's speed the upper body keeps
    if (sim.bodyHit) {
      // the leaning body hit something tall (physics.js "Body"): the shoulders stop against it, the board and
      // the legs carry on from under them, and the body is knocked back off it, away from the side it leant to
      Object.assign(lower, { ankL: 0.9, ankR: 0.9, toeL: 0.9, toeR: 0.9, kneeL: 0.8, kneeR: 0.8, hipL: 0.6, hipR: 0.6, pelvis: 0.5 });
      upper = 0.15;
      side = -Math.sign(sim.lean || 1) * 1.2;
      drop = -0.6;
    } else if (cause === 'nosedive') {
      // the nose digs in: the feet stop with the board and the body goes over the front
      Object.assign(lower, { ankL: 0.12, ankR: 0.12, toeL: 0.12, toeR: 0.12, kneeL: 0.5, kneeR: 0.5, hipL: 0.82, hipR: 0.82, pelvis: 0.9 });
      pitch = 0.12;
    } else if (cause === 'wobble') {
      // a speed wobble (physics.js "Consequence"): the board goes out from under the rider at speed,
      // the feet go with it and the body is thrown sideways, the way the last rock of the wobble went
      Object.assign(lower, { ankL: 0.55, ankR: 0.55, toeL: 0.55, toeR: 0.55, kneeL: 0.75, kneeR: 0.75 });
      side = Math.sign(sim.wobbleRoll || 1) * 1.6;
      pitch = 0.05;
    } else if (cause === 'landing' || cause === 'sideways' || cause === 'dropoff') { // (dropoff: came down off a skills feature unready, physics.js DROP_FALL_H)
      Object.assign(lower, { ankL: 0.7, ankR: 0.7, toeL: 0.7, toeR: 0.7 });
      drop = -3.2;
    } else if (cause === 'rut') {
      // a rut threw the wheel sideways: the feet go with the board, the body carries on and over the side it was rocked to
      Object.assign(lower, { ankL: 0.6, ankR: 0.6, toeL: 0.6, toeR: 0.6, kneeL: 0.8, kneeR: 0.8 });
      side = (sim.rutSide || 1) * 1.8;
      drop = -1.2;
    } else if (cause === 'varial') {
      // landed a body varial with the stick still the old way: leaned off the back of the board's way, the board shoots on
      // from under the feet and the body sits down behind it
      Object.assign(lower, { ankL: 1.1, ankR: 1.1, toeL: 1.1, toeR: 1.1, kneeL: 0.85, kneeR: 0.85, hipL: 0.6, hipR: 0.6, pelvis: 0.55 });
      upper = 0.45;
      pitch = -0.1;
      drop = -0.8;
    } else if (cause === 'rail') {
      // square into a long bridge's rail (physics.js RAIL_CRASH): the board is turned along it, the feet stop
      // with it and the body is pitched down onto the deck, never over the rail (ragdoll.js runs into it too)
      Object.assign(lower, { ankL: 0.3, ankR: 0.3, toeL: 0.3, toeR: 0.3, kneeL: 0.6, kneeR: 0.6 });
      side = (sim.railSide || 0) * 1.4;
      drop = -1;
    } else {
      // hit something solid: the board stops dead, the rider carries on into it
      Object.assign(lower, { ankL: 0.2, ankR: 0.2, toeL: 0.2, toeR: 0.2, kneeL: 0.55, kneeR: 0.55 });
    }
    const vy0 = sim.grounded ? Math.max(0, sim.vy) * 0.5 : sim.vy;
    this.ragdoll.start(
      (name, out) => {
        _d.copy(J[name]).applyMatrix4(this.real.m);
        out.x = _d.x;
        out.y = _d.y;
        out.z = _d.z;
      },
      (name, out) => {
        const k = (lower[name] ?? upper + pitch) * sim.v;
        const up = lower[name] === undefined ? side : 0; // (board +X is (cs, -sn))
        out.x = sn * k + cs * up + (Math.random() - 0.5) * 0.5;
        out.y = vy0 + drop + (lower[name] === undefined ? -pitch * 4 : 0) + (Math.random() - 0.5) * 0.4;
        out.z = cs * k - sn * up + (Math.random() - 0.5) * 0.5;
      },
    );
    this.fall.active = true;
    this.fall.calm = 0;
    this.motion.reset();
    this.stepOff.reset();
    this.hold.w = 0;
  }

  /**
   * @param sim BoardSim  @param board the board model, already posed for this frame  @param dt seconds
   * @param colliders things the ragdoll can hit (trees, rocks)
   */
  update(sim, board, dt, colliders) {
    this.advance(sim, board, dt, colliders);
    this.draw(sim, board);
  }

  /** The frame's time passing (the springs, the arms, the fall) and the pose the sim itself is in: `real`, `body`. Then draw(). */
  advance(sim, board, dt, colliders) {
    this.t += dt;
    if (this.loading || this._glow) this._shimmer();
    this.boardM.copy(board.userData.tilt.matrix); // base frame -> foot pads (see poseBoard)

    if (this.fall.active) {
      this.motion.reset();
      this.ragdoll.step(dt, colliders); // (a fall plays on the wall clock, whatever the world's pace: the tumble, its gravity and how long it lasts are the ones the falls were tuned to; docs/features/speed.md "Feel pass")
      this.fall.calm = this.ragdoll.energy < 0.06 ? this.fall.calm + dt : 0;
      this._jointsFromRagdoll();
    } else {
      this._stand(sim);
      const mi = this._mi;
      mi.v = sim.v;
      mi.steer = sim.steer;
      mi.latAccel = sim.latAccel;
      mi.grounded = sim.grounded;
      mi.landing = sim.landing;
      mi.preload = sim.preload;
      mi.absorb = sim.absorb;
      mi.jumpHeld = sim.jumpHeld;
      mi.rough = sim.rough;
      mi.busy = !!sim.crashed || this.rise > 0 || this.peer > 0 || this.peering > 0.05 || (sim.varial || 0) > 0;
      this.motion.step(dt, mi);
      this._pose(sim, dt);
      if (this.hold.w > 0) this._holdHands();
      if (this.rise > 0) this._rise(dt);
    }
    this._keep();
    for (const name of JOINTS) this.real.j[name].copy(this.j[name]);
  }

  /**
   * Put the figure where it is drawn. @param seen the sim itself (the pose advance() left) or DrawView.at()'s view of it
   * (drawview.js), the board already posed from the same: the pose is solved again from that, with no time passing.
   * @param smooth draw a tumbling body between its own last two substeps
   */
  draw(seen, board, smooth = false) {
    if (this.fall.active) {
      if (smooth) {
        for (const name of JOINTS) this.ragdoll.drawn(name, this.to[name]);
        this._jointsFromWorld(this.to);
      }
    } else if (smooth) {
      this.boardM.copy(board.userData.tilt.matrix);
      this._stand(seen);
      this._pose(seen, 0);
      if (this.hold.w > 0) this._holdHands();
      if (this.rise > 0) this._rise(0);
    }
    this._place();
  }

  /** A hit stop (main.js): the pose holds as it is and goes along with the board, the real one with `sim`, the drawn with `seen`. */
  carry(sim, seen) {
    for (const s of [sim, seen]) {
      this.root.position.set(s.x, s.y, s.z);
      this.root.rotation.set(0, s.yaw, 0);
      if (s === sim) this._keep();
    }
  }

  _keep() {
    this.root.updateMatrix();
    this.real.m.copy(this.root.matrix);
    this.body.copy(this.root.position);
  }

  _stand(sim) {
    this.root.position.set(sim.x, sim.y, sim.z);
    this.root.rotation.set(0, sim.yaw, 0);
    this._varial(sim);
  }

  /**
   * The body varial (physics.js "body varial"; docs/features/body-varial.md): the whole body turns half a turn about the
   * wheel's upright and rises VARIAL_LIFT at the top, the board left as it is (rolling, or in the air: the Trick's hop). Switch stance (sim.stance -1) is the
   * other stance's mirror (goofy for a regular rider): facing the tail is the mirror of facing the nose. Half way round
   * the pose changes to the stance it lands in, turned back the half turn still to go, so it comes down already in it.
   */
  _varial(sim) {
    let flip = (sim.stance ?? 1) < 0;
    const p = sim.varial || 0;
    if (p > 0) {
      const e = (1 - Math.cos(Math.PI * p)) / 2; // eased round
      let a = Math.PI * e;
      if (e >= 0.5) {
        flip = !flip;
        a -= Math.PI;
      }
      this.root.rotation.y += a;
      this.root.position.y += VARIAL_LIFT * 4 * p * (1 - p);
    }
    this.switchPose = flip;
  }

  /** Has the thrown rider come to rest? */
  get settled() {
    return this.fall.active && this.fall.calm > 0.9;
  }

  /**
   * Animated riding pose. Regular stance is solved directly (_solve); goofy is the same stance as
   * seen in a mirror: solve it for the mirrored board state (lean, steer and yaw rate flipped, the
   * board's tilt reflected), then reflect every joint across the board's long plane and swap left
   * and right, so the right foot ends up forward and the skinned character keeps its own anatomy.
   */
  _pose(sim, dt) {
    if (this.goofy === this.switchPose) return this._solve(sim, dt); // (regular; or goofy in switch stance: the same pose)
    const m = this._ms;
    m.lean = -sim.lean - (sim.wobbleRoll || 0);
    m.wobbleRoll = 0; // (folded into the mirrored lean)
    m.steer = -sim.steer;
    m.yawRate = -sim.yawRate;
    m.thr = sim.thr;
    m.pushback = sim.pushback;
    m.grounded = sim.grounded;
    m.landing = sim.landing;
    m.tuck = sim.tuck;
    m.preload = sim.preload;
    m.absorb = sim.absorb || 0; // (the regular solve crouches for a stuck landing: physics.js "Jumping")
    m.rough = sim.rough;
    m.travelSign = sim.travelSign;
    m.v = sim.v;
    m.slope = sim.slope || 0;
    m.cross = -(sim.cross || 0); // (the mirror: board +X is the other side)
    m.qsSlam = sim.qsSlam || 0;
    _bm.copy(this.boardM);
    this.boardM.premultiply(_MIRROR).multiply(_MIRROR);
    this._solve(m, dt);
    this.boardM.copy(_bm);
    const J = this.j;
    const M = this.m;
    for (const [a, b] of MIRROR_PAIRS) {
      _mt.copy(J[a]);
      J[a].copy(J[b]);
      J[b].copy(_mt);
      J[a].x = -J[a].x;
      J[b].x = -J[b].x;
    }
    for (const n of ['pelvis', 'chest', 'neck', 'head']) J[n].x = -J[n].x;
    // the feet: swap the two, and reflect each (a reflected rotation: (x, y, z, w) -> (x, -y, -z, w))
    const f0 = M.foot[0];
    const f1 = M.foot[1];
    _mt.copy(f0.position);
    f0.position.copy(f1.position);
    f1.position.copy(_mt);
    _q.copy(f0.quaternion);
    f0.quaternion.copy(f1.quaternion);
    f1.quaternion.copy(_q);
    for (const f of [f0, f1]) {
      f.position.x = -f.position.x;
      f.quaternion.set(f.quaternion.x, -f.quaternion.y, -f.quaternion.z, f.quaternion.w);
    }
    // frames derived from the joints, as _jointsFromWorld does
    J.spine.subVectors(J.neck, J.pelvis).normalize();
    J.rP.subVectors(J.hipR, J.hipL).normalize();
    J.rC.subVectors(J.shR, J.shL).normalize();
    J.hz.x = -J.hz.x;
    J.hz.normalize();
    J.hx.copy(Y).cross(J.hz).normalize();
    J.hy.copy(J.hz).cross(J.hx).normalize();
  }

  /** The regular-stance pose: solve every joint in the base frame from the sim state. */
  _solve(sim, dt) {
    const J = this.j;
    const M = this.m;
    const D = this.dims;
    const t = this.t;
    const speed = Math.abs(sim.v);

    // --- crouch: a damped spring driven by vertical load, landings and carving
    const loadTarget = 0.07 + Math.min(0.06, speed * 0.007) + Math.abs(sim.lean) * 0.22 + sim.landing * 0.2 + (sim.grounded ? 0 : -0.05) + Math.abs(sim.thr) * 0.03 + sim.tuck * 0.15 + Math.max(sim.preload || 0, (sim.absorb || 0) * 0.8) * PRELOAD_CROUCH; // knees come up after a jump; a held jump button loads the legs lower and lower, and a stuck landing crouches through the same channel (physics.js "Jumping")
    const k = 90;
    const c = 14;
    this.crouchV += (k * (loadTarget - this.crouch) - c * this.crouchV) * dt;
    this.crouch = clamp(this.crouch + this.crouchV * dt, 0, 0.36);
    const jitter = sim.rough * (Math.sin(t * 31) * 0.012 + Math.sin(t * 47.3) * 0.008);
    const mo = this.motion;
    const off = this.offW; // stepped off at a stop (stepoff.js): 0 riding
    const offX = smoothstep(0, 0.6, off); // the foot goes across first ...
    const offY = smoothstep(0.3, 1, off); // ... and down after, so it clears the deck
    const ms = this.motionScale * (1 - off); // (the riding-straight motion rests while off)
    const OFF_FOOT = OFF_FEET[this.offStyle] || OFF_FEET.side;
    const slam = (sim.qsSlam || 0) * (1 - off); // a quick stop's slammed tail: sit back over it (QS_SIT)
    // which end goes down (stepoff.js `end`): +1 the tail, the nose foot comes off (as ever); -1, a quick stop riding
    // switch, the nose: the TAIL foot (the leading one) comes off and everything off is mirrored fore and aft (the
    // owner: "When riding switch and i hit stop the back foot needs to be the one to stop.")
    const end = this.offEnd < 0 ? -1 : 1;
    const crouch = this.crouch + jitter + (mo.hip * ms) / 1.15; // the riding-straight knee bob lowers the hips only (idle.js)

    // --- feet on the pads
    const footY = PAD_TOP - WHEEL_R + 0.002;
    J.ankL.set(0.005, footY + D.ankleH, PAD_Z).applyMatrix4(this.boardM);
    J.ankR.set(0.005, footY + D.ankleH, -PAD_Z).applyMatrix4(this.boardM);
    const offZ = OFF_FOOT.z * end;
    const offAnk = end > 0 ? J.ankL : J.ankR; // (the foot that comes off: the leading one)
    const offGy = off > 0 ? offZ * Math.tan(sim.slope || 0) + OFF_FOOT.x * (sim.cross || 0) : 0; // the ground under the off foot (base frame)
    if (off > 0) {
      offAnk.x += (OFF_FOOT.x - offAnk.x) * offX;
      offAnk.z += (offZ - offAnk.z) * offX;
      offAnk.y += (offGy + D.ankleH - offAnk.y) * offY + OFF_LIFT * Math.sin(Math.PI * off);
    }

    // --- body axes. `lean` tips the legs into the turn; the spine angulates back upright.
    const lean = sim.lean + (sim.wobbleRoll || 0); // (a knock's wobble rocks the rider and the deck, physics.js "Consequence"; the camera reads sim.lean alone)
    J.up.set(Math.sin(lean), Math.cos(lean), 0);
    // Hip joints start a full leg length above the ankles and the crouch bends the knees
    // from there. D.hip[1] is where the hip joints sit relative to the pelvis (negative =
    // below), so subtracting it keeps the leg extension the same for every character.
    const pelvisH = PAD_TOP + D.ankleH + D.thigh + D.shin - D.hip[1] - crouch * 1.15 - OFF_DROP * off - QS_SIT.drop * slam;
    const fore = sim.thr * 0.075 - sim.pushback * 0.05 + (sim.grounded ? 0 : 0.02);
    J.pelvis.copy(J.up).multiplyScalar(pelvisH);
    J.pelvis.z += fore;
    // toe side (-X) carves push the hips over the toes, heel side sits back
    J.pelvis.x += lean * 0.06 + crouch * 0.1;
    // stepped off: the hips over the middle of the two feet, a little toward the one on the ground
    J.pelvis.x += OFF_FOOT.hipX * off;
    J.pelvis.z += OFF_FOOT.hipZ * end * off - QS_SIT.back * slam * end;

    // Facing vectors: beta is the turn from "square across the board" toward the nose.
    // `r` is the body's right-hand side for that facing.
    const facing = (beta, f, r) => {
      f.set(-Math.cos(beta), 0, Math.sin(beta));
      if (r) r.set(-f.z, 0, f.x);
    };
    // look where we're going, over the other shoulder when riding switch
    this.headLook = damp(this.headLook, sim.travelSign < 0 || end * off < 0 ? -1.15 : 1.22, 5, dt); // (stepped off toward the tail: that way)
    const hw = this.fall.active ? 0 : clamp(this.hold.w, 0, 1); // (held hands: square to the one holding them)
    // (stepped off: opened toward the end the foot went to; end -1, the mirror of the nose-ward pose, -(0.32 + turn))
    facing(lerp(0.32 - sim.steer * 0.1 + (end > 0 ? OFF_FOOT.turn : -OFF_FOOT.turn - 0.64) * off, HOLD_FACE.hips, hw), J.fP, J.rP);
    // a head check (idle.js) swings the head round the chest's side to look behind, and twists the chest a little with it
    const look = mo.look * ms;
    const back = sim.travelSign < 0 ? -1 : 1; // behind is -Z riding forward, +Z riding switch
    const chestB = lerp(0.62 - sim.steer * 0.22 + sim.yawRate * 0.12 - back * MOTION.TWIST * look + (end > 0 ? OFF_FOOT.chest : -OFF_FOOT.chest - 1.24) * off, HOLD_FACE.chest, hw);
    facing(chestB, J.fC, J.rC);
    const headB = lerp(this.headLook + sim.yawRate * 0.25, HOLD_FACE.head, hw);
    facing(headB + (clamp(-back * MOTION.HEAD_BACK, chestB - MOTION.NECK, chestB + MOTION.NECK) - headB) * look, J.fH);

    // spine direction
    const bend = (0.1 + crouch * 0.8 + speed * 0.007) * (1 - 0.5 * off); // (standing off the board: more upright)
    J.spine.set(Math.sin(lean * SPINE_LEAN), Math.cos(lean * SPINE_LEAN), 0); // (dims.js: the physics' body leans the same)
    J.spine.addScaledVector(J.fP, bend).addScaledVector(J.zc.set(0, 0, 1), sim.thr * 0.14 - sim.pushback * 0.08).normalize();
    J.chest.copy(J.pelvis).addScaledVector(J.spine, D.chestLen);
    J.neck.copy(J.pelvis).addScaledVector(J.spine, D.neckLen);
    // head stays level-ish and looks down the trail
    J.tmp.copy(J.spine).multiplyScalar(0.4).add(Y).normalize();
    // peering over the lip of a steep drop: the head nods down the way it is looking, a little more and a little less
    this.peering = damp(this.peering, this.peer, 3, dt);
    if (this.peering > 0.01) J.tmp.addScaledVector(J.fH, (0.42 + 0.12 * Math.sin(t * 0.7)) * this.peering).normalize();
    J.head.copy(J.neck).addScaledVector(J.tmp, D.headLen);

    // --- legs: hip joints in the pelvis frame (x left, y up the spine, z forward),
    // knees driven forward and apart
    J.tmp2.copy(J.rP).negate().addScaledVector(J.spine, J.rP.dot(J.spine)).normalize(); // left, square to the spine
    J.zc.crossVectors(J.tmp2, J.spine); // forward
    for (let i = 0; i < 2; i++) {
      const side = i === 0 ? 'L' : 'R';
      const sg = i === 0 ? 1 : -1; // the left hip / foot is the one toward the nose
      J['hip' + side].copy(J.pelvis).addScaledVector(J.tmp2, D.hip[0] * sg).addScaledVector(J.spine, D.hip[1]).addScaledVector(J.zc, D.hip[2]);
    }
    if (off > 0) {
      // one foot down on the ground and one on the tipped tail: settle the whole body until both legs reach (OFF_REACH)
      let drop = 0;
      const R = (D.thigh + D.shin) * OFF_REACH;
      for (const side of ['L', 'R']) {
        const H = J['hip' + side];
        const A = J['ank' + side];
        const h2 = R * R - (H.x - A.x) ** 2 - (H.z - A.z) ** 2;
        drop = Math.max(drop, H.y - A.y - Math.sqrt(Math.max(h2, 0)));
      }
      if (drop > 0) for (const n of ['pelvis', 'chest', 'neck', 'head', 'hipL', 'hipR']) J[n].y -= drop;
    }
    for (let i = 0; i < 2; i++) {
      const side = i === 0 ? 'L' : 'R';
      const sg = i === 0 ? 1 : -1;
      J.pole.copy(J.fP).add(J.tmp.set(0, 0.15, 0.35 * sg));
      solveIK(J['hip' + side], J['ank' + side], D.thigh, D.shin, J.pole, J['knee' + side]);
    }

    // --- arms: loose, low and wide; they lift and counter-rotate in carves
    J.shL.copy(J.neck).addScaledVector(J.rC, -D.sh[0]).addScaledVector(J.spine, D.sh[1]).addScaledVector(J.fC, D.sh[2]);
    J.shR.copy(J.neck).addScaledVector(J.rC, D.sh[0]).addScaledVector(J.spine, D.sh[1]).addScaledVector(J.fC, D.sh[2]);
    const sway = Math.sin(t * 1.7) * 0.02;
    const lift = Math.min(0.2, speed * 0.012) + Math.abs(lean) * 0.35 + (sim.grounded ? 0 : 0.25) + sim.landing * 0.1;
    const eL = mo.elL * ms;
    const eR = mo.elR * ms;
    J.tmp.copy(J.shL).addScaledVector(J.rC, -0.1 - lift * 0.6 - eL * 0.5).addScaledVector(J.fC, 0.2 + mo.foreL * ms).add(J.tmp2.set(0, -0.43 + lift * 0.8 + sway + eL, 0.1 + sim.thr * 0.06));
    // stepped off: the hands on the hips (the sides of the pelvis, a little up and forward), elbows out
    if (off > 0) J.tmp.lerp(J.tmp2.copy(J.pelvis).addScaledVector(J.rC, -0.17).addScaledVector(J.spine, 0.09).addScaledVector(J.fC, 0.03), off);
    this.armL.lerp(J.tmp, this.armL.lengthSq() === 0 ? 1 : 1 - Math.exp(-12 * dt));
    J.tmp.copy(J.shR).addScaledVector(J.rC, 0.1 + lift * 0.6 + eR * 0.5).addScaledVector(J.fC, 0.16 + mo.foreR * ms).add(J.tmp2.set(0, -0.44 + lift * 0.8 - sway + eR, -0.08 + sim.thr * 0.06));
    if (off > 0) J.tmp.lerp(J.tmp2.copy(J.pelvis).addScaledVector(J.rC, 0.17).addScaledVector(J.spine, 0.09).addScaledVector(J.fC, 0.03), off);
    this.armR.lerp(J.tmp, this.armR.lengthSq() === 0 ? 1 : 1 - Math.exp(-12 * dt));
    J.haL.copy(this.armL);
    J.haR.copy(this.armR);
    // (hands on hips: the elbows go out to the side and back, akimbo)
    J.pole.copy(J.fC).multiplyScalar(-0.6 - 0.2 * off).add(J.tmp.set(0, -1 + off, 0)).addScaledVector(J.rC, -0.5 - eL * 4 - 0.8 * off); // (a lifted elbow flares out a little)
    solveIK(J.shL, J.haL, D.upper, D.fore, J.pole, J.elL);
    J.pole.copy(J.fC).multiplyScalar(-0.6 - 0.2 * off).add(J.tmp.set(0, -1 + off, 0)).addScaledVector(J.rC, 0.5 + eR * 4 + 0.8 * off);
    solveIK(J.shR, J.haR, D.upper, D.fore, J.pole, J.elR);
    // IK clamps reach; keep the hands on the end of the forearm
    for (const side of ['L', 'R']) {
      const el = J['el' + side];
      const ha = J['ha' + side];
      J.tmp.subVectors(ha, el);
      if (J.tmp.length() > D.fore) ha.copy(el).addScaledVector(J.tmp.normalize(), D.fore);
    }

    // head stays upright and looks down the trail
    J.hz.copy(J.fH);
    J.hz.y = -0.12;
    J.hz.normalize();
    J.hx.copy(Y).cross(J.hz).normalize();
    J.hy.copy(J.hz).cross(J.hx).normalize();

    // feet follow the board: toes point to -X, front foot ducked toward the nose
    _q.setFromRotationMatrix(this.boardM);
    for (let i = 0; i < 2; i++) {
      const foot = M.foot[i];
      foot.position.set(0.005, footY, i === 0 ? PAD_Z : -PAD_Z).applyMatrix4(this.boardM);
      foot.rotation.set(0, -Math.PI / 2 + (i === 0 ? 0.26 : -0.1), 0);
      foot.quaternion.premultiply(_q);
      if (i === (end > 0 ? 0 : 1) && off > 0) {
        // the foot stepped off: under its ankle (offAnk, above), flat on the ground and turned a little toward the nose
        // (end -1: toward the tail, the mirror)
        _offQ.setFromEuler(_offE.set(0, end > 0 ? -Math.PI / 2 + 0.26 + OFF_FOOT.yaw : -Math.PI / 2 - 0.26 - OFF_FOOT.yaw, 0));
        foot.quaternion.slerp(_offQ, offY);
        J.tmp.set(0, D.ankleH, 0).applyQuaternion(foot.quaternion);
        foot.position.copy(offAnk).sub(J.tmp);
      }
      // toe joint (only the ragdoll needs it, to know which way the foot points)
      (i === 0 ? J.toeL : J.toeR).set(0, D.ankleH, 0.2).applyQuaternion(foot.quaternion).add(foot.position);
    }
  }

  /**
   * Held hands (`hold`): each hand eased from where the pose put it to its world point by `hold.w`, the elbow solved
   * again (down and a little out, not the akimbo of hands on hips) and blended by the same weight, the forearm kept
   * its length (a point out of reach: the hand stops short). The points come from the boards' poses, never from the
   * other rider's solved hands, so nothing feeds back.
   */
  _holdHands() {
    const J = this.j;
    const D = this.dims;
    const w = Math.min(1, this.hold.w);
    this.root.updateMatrix();
    _inv.copy(this.root.matrix).invert();
    for (const side of ['L', 'R']) {
      const sg = side === 'L' ? -1 : 1; // (the left hand is on the -rC side)
      const ha = J['ha' + side];
      const el = J['el' + side];
      ha.lerp(J.tmp.copy(this.hold[side]).applyMatrix4(_inv), w);
      J.pole.set(0, -1, 0).addScaledVector(J.rC, 0.45 * sg).addScaledVector(J.fC, -0.15);
      J.tmp2.copy(el);
      solveIK(J['sh' + side], ha, D.upper, D.fore, J.pole, el);
      el.lerpVectors(J.tmp2, el, w);
      J.tmp.subVectors(ha, el);
      if (J.tmp.length() > D.fore) ha.copy(el).addScaledVector(J.tmp.normalize(), D.fore);
    }
  }

  /** Blend from where the body lay to the solved riding pose (see endFall). */
  _rise(dt) {
    this.rise -= dt;
    const k = smoothstep(0, 1, 1 - Math.max(0, this.rise) / this.riseT);
    this.root.updateMatrix();
    for (const name of JOINTS) this.to[name].copy(this.j[name]).applyMatrix4(this.root.matrix).lerpVectors(this.from[name], this.to[name], k);
    this._jointsFromWorld(this.to);
  }

  /** Read the joints back from the ragdoll, relative to the pelvis. */
  _jointsFromRagdoll() {
    const rag = this.ragdoll;
    for (const name of JOINTS) rag.get(name, this.to[name]);
    this._jointsFromWorld(this.to);
  }

  /** Take every joint from world positions: the root goes to the pelvis and the frames are rebuilt. */
  _jointsFromWorld(W) {
    const J = this.j;
    const M = this.m;
    const root = this.root;
    root.position.copy(W.pelvis);
    root.quaternion.identity();
    for (const name of JOINTS) J[name].copy(W[name]).sub(root.position);

    J.spine.subVectors(J.neck, J.pelvis).normalize();
    J.rP.subVectors(J.hipR, J.hipL).normalize();
    J.rC.subVectors(J.shR, J.shL).normalize();
    // head: up along the neck, facing wherever the chest faces
    J.hy.subVectors(J.head, J.neck).normalize();
    J.hz.copy(J.rC).cross(J.spine).negate();
    J.hz.addScaledVector(J.hy, -J.hz.dot(J.hy)).normalize();
    J.hx.copy(J.hy).cross(J.hz).normalize();
    // feet: toes along ankle->toe, sole square to the shin
    for (let i = 0; i < 2; i++) {
      const ank = i === 0 ? J.ankL : J.ankR;
      const z = J.tmp.subVectors(i === 0 ? J.toeL : J.toeR, ank).normalize();
      const x = J.tmp2.subVectors(i === 0 ? J.kneeL : J.kneeR, ank).cross(z).normalize();
      const y = J.zc.copy(z).cross(x).normalize();
      orient(M.foot[i], ank, x, y, z);
      M.foot[i].position.addScaledVector(y, -this.dims.ankleH);
    }
  }

  /** Stretch the limb meshes between the joints and orient torso, hips and head. */
  _place() {
    const J = this.j;
    const M = this.m;
    if (this.skin) {
      this.skin.apply(J, { y: J.hy, z: J.hz }, [M.foot[0].quaternion, M.foot[1].quaternion]);
      return;
    }
    const L = ['L', 'R'];
    for (let i = 0; i < 2; i++) {
      const s = L[i];
      stretch(M.thigh[i], J['hip' + s], J['knee' + s]);
      stretch(M.shin[i], J['knee' + s], J['ank' + s]);
      M.knee[i].position.copy(J['knee' + s]);
      stretch(M.upper[i], J['sh' + s], J['el' + s]);
      stretch(M.fore[i], J['el' + s], J['ha' + s]);
      M.elbow[i].position.copy(J['el' + s]);
      M.shoulder[i].position.copy(J['sh' + s]);
      M.hand[i].position.copy(J['ha' + s]);
      M.hand[i].quaternion.copy(M.fore[i].quaternion);
    }
    // hips and torso: y along the spine, z forward, x completing a right-handed frame
    J.tmp.copy(J.rP).cross(J.spine).normalize().negate();
    J.tmp2.copy(J.spine).cross(J.tmp).normalize();
    orient(M.hips, J.pelvis, J.tmp2, J.spine, J.tmp);
    J.tmp.copy(J.rC).cross(J.spine).normalize().negate();
    J.tmp2.copy(J.spine).cross(J.tmp).normalize();
    orient(M.torso, J.pelvis, J.tmp2, J.spine, J.tmp);
    stretch(M.neck, J.neck, J.head);
    orient(M.head, J.head, J.hx, J.hy, J.hz);
  }

  /** Where the camera should look: the chest while riding, the body while it tumbles. */
  focusPoint(sim, out) {
    if (this.fall.active) return out.copy(this.root.position).setY(this.root.position.y + 0.3);
    return out.set(sim.x, sim.y + CHEST_H, sim.z);
  }

  /** Back on the board. @param rise seconds to ease up from where the body lies (0: at once, behind a fade) */
  endFall(rise = 0) {
    if (rise > 0 && this.fall.active) {
      for (const name of JOINTS) this.from[name].copy(this.real.j[name]).add(this.body);
      this.rise = this.riseT = rise;
    } else this.rise = 0;
    this.fall.active = false;
    this.armL.set(0, 0, 0);
    this.armR.set(0, 0, 0);
    this.crouch = 0.08;
    this.crouchV = 0;
    this.motion.reset();
    this.stepOff.reset();
  }

  /** How far off the board the front foot is, 0..1 (stepoff.js w, or offForce): poseBoard tips the board by it too. */
  get offW() {
    return this.fall.active ? 0 : (this.offForce ?? this.stepOff.w);
  }

  /** Which end of the board goes down stepped off or in a quick stop's slam: +1 the tail, -1 the nose (stepoff.js `end`). */
  get offEnd() {
    return this.offEndForce ?? this.stepOff.end;
  }
}
