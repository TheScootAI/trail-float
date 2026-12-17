// Unified rider input: keyboard, gamepad and touch all resolve to
//   thr   -1..1  lean back .. lean forward
//   steer -1..1  carve left .. carve right
//   jump  true while the jump button is held (Space, gamepad A / Cross or the right trigger R2, the on-screen
//         button): holding it preloads, letting go jumps (physics.js "Jumping")
//   lookBack  true while the look-behind button is held (B, gamepad RB / R1): main.js cuts the chase
//         camera to the front, looking back (camera.js lookBackPose); on touch the held Look button. RB is not a jump any more.
//   (V, gamepad B / Circle: the Trick button, a one-shot action 'trick' / 'pad:b': a body varial in Skyline, main.js doTrick,
//         physics.js trick(); docs/features/body-varial.md; on touch the Trick button. The jump never does a varial.)
//   (X, gamepad X / Square: the step-off button, a one-shot action 'stepoff' / 'pad:x': a quick stop moving, off the
//         board at a stop, back on when off; rider/stepoff.js, docs/features/step-off.md; on touch the Stop button)
//   kick  the same throttle as thr, read by the board for the bonk boost (Redwood and Skyline alike)
// plus camera orbit / zoom deltas and a few one-shot actions.
//
// Gamepad sticks and the two on-screen touch sticks share ONE mapping, in _sticks():
//   left stick    up / down    = speed (lean)
//   right stick   left / right = steer
// The other two axes do nothing. They moved the camera for one build and the owner
// called it "nuts": sticks must never move the camera while riding. tests/input.test.mjs pins this.
// Riding, the camera is only moved by mouse drag / wheel, the camera-view press (C, D-pad left / right, the Cam
// button: camera.js CAM_VIEWS) and the zoom (wheel: wheelZoom; D-pad up / down held: padZoom). The D-pad is not a stick.
// Knocked out (lookAround, set by main.js while the ambulance has the ride: nobody is riding), the owner:
// "When you are out of health and laying on the ground, you should be able to rotate the camera around."
// Then a touch drag anywhere on the screen orbits instead of making a stick, and the gamepad's right stick
// orbits (look(dt), at the Workshop's rates) instead of steering. docs/features/ambulance.md.
//
// Gamepads (docs/features/controller.md): the standard layout only; the first pad someone uses is
// the one listened to (padnav.js pickPad), and `pad` is its snapshot this frame (for the rumble and
// the Workshop's look-around). Every button press is an action 'pad:<name>' (padnav.js BUTTONS) that
// main.js maps per screen (padnav.js actionFor); A and RT are also the held jump, RB the held look-back. LB (L1) riding is the
// taunt, a toggle ('pad:lb' once per press, as every button; key G is 'taunt': docs/features/taunt.md). 'padfound' and
// 'padlost' say a pad came or went. Arrow keys and Backspace are 'key:up' ... 'key:back' for the
// menus (they keep their riding job: the held keys above). After reset() (start, resume, pause, blur)
// the jump counts only once it has been let go: A presses Ride / Resume, and its release would jump.

import { clamp } from './util.js';
import { DEFAULT_STEER, steerStick } from './controls.js';
import { BUTTONS, family, pickPad, pointing, usable } from './padnav.js';

const TOUCH_R = 70; // px of thumb travel for full lean (speed stick)
const TOUCH_R_STEER = 90; // the steering stick needs a longer throw: 70 px was twitchy
// (steer = stick ^ 1.6 at the Normal board sensitivity: controls.js steerStick; the Workshop picks the step)
// A stick's dead zone is round (the distance from centre, not each axis alone), scaled so the throw
// past it is the full range, then each axis clamped: a stick resting at 0.12 both ways does nothing.
const STICK_DZ = 0.18;
const TRIGGER_DZ = 0.06;
// A touch whose end event never arrived (iOS cancels touches for system gestures, a finger lifted
// over another element, a lost capture) would hold its stick forever. A live finger on a real
// screen jitters, so a stick whose pointer has said nothing for this long is taken as dead.
const STALE_MS = 1200;
// looking around while knocked out (lookAround): rad per px of a touch drag, rad/s at full right stick (the Workshop's rates)
export const TOUCH_ORBIT = 0.006;
export const TOUCH_PITCH = 0.004;
export const PAD_ORBIT = 1.8;
export const PAD_PITCH = 1.2;
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

// The mouse wheel's zoom, in metres of camera arm per event (main.js passes it on riding only; camera.js clamps the arm).
// It follows how far the wheel turned, not just which way: a mouse notch (100 px, or 3 lines) is WHEEL_NOTCH m, while
// a trackpad sends dozens of tiny events per flick. Counting each event as a whole notch, as it once did, threw the
// camera from 3.7 m to the 11 m limit in one small two-finger scroll or pinch (a pinch is ctrl + wheel) with no easy
// way back (the owner: "the camrea seems to have zoomed out quite a bit on me and I can't get it back").
export const WHEEL_NOTCH = 0.6; // m per 100 px of wheel
const WHEEL_CAP = 150; // px: one event never counts for more than this
const PINCH_GAIN = 3; // a pinch's ctrl+wheel deltas are small: this many times a scroll's
export function wheelZoom(e) {
  const px = (e.deltaY || 0) * (e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 800 : 1);
  return (clamp(px, -WHEEL_CAP, WHEEL_CAP) * WHEEL_NOTCH * (e.ctrlKey ? PINCH_GAIN : 1)) / 100;
}

function radial(x, y) {
  const m = Math.hypot(x, y);
  if (m < STICK_DZ) return [0, 0];
  const k = (m - STICK_DZ) / (1 - STICK_DZ) / m;
  return [clamp(x * k, -1, 1), clamp(y * k, -1, 1)];
}
/**
 * The right stick's steer (-1..1) from the stick (x right, y down): which way is its side, how far is how hard the stick is
 * pushed. Up-and-right pushed fully is the same as straight right pushed fully, at any angle (the owner: "If i push up and to the
 * right fully, it should be the same as if i pushed full right dead center.  Any push left or right, regardless of angle should
 * be the same."); a push straight up or down steers nothing, and the angle between eases in from STEER_ANGLE0 to STEER_ANGLE1
 * off the vertical, so a stick that drifts a little sideways while it is held up does not turn the board. Straight left / right
 * (y = 0) is exactly the dead-zone-scaled x it always was.
 */
export const STEER_ANGLE0 = Math.sin((10 * Math.PI) / 180); // off the vertical: no steer below this
export const STEER_ANGLE1 = Math.sin((35 * Math.PI) / 180); // ... and all of it from here
export function steerAxis(x, y = 0) {
  const m = Math.hypot(x, y);
  if (m < STICK_DZ) return 0;
  const mag = Math.min(1, (m - STICK_DZ) / (1 - STICK_DZ));
  const t = clamp((Math.abs(x) / m - STEER_ANGLE0) / (STEER_ANGLE1 - STEER_ANGLE0), 0, 1);
  return Math.sign(x) * mag * t * t * (3 - 2 * t);
}
const KEY_NAV = { ArrowUp: 'key:up', ArrowDown: 'key:down', ArrowLeft: 'key:left', ArrowRight: 'key:right', Backspace: 'key:back' };
const NO_STICKS = { lx: 0, ly: 0, rx: 0, ry: 0, lt: 0, rt: 0 };
const newTouchStick = () => ({ id: null, x0: 0, y0: 0, x: 0, y: 0, active: false, seen: 0 });

export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    this.thr = 0;
    this.steer = 0;
    this.steerSens = DEFAULT_STEER; // the Workshop's board sensitivity (controls.js STEER_STEPS): the right stick only
    this.jump = false;
    this.lookBack = false; // held: look behind (B, gamepad RB / R1; the owner: "R2 should be jump. R1 should be lookback")
    this.touchJump = false;
    this.steerOnly = false; // true: every touch steers (it was Redwood's while Redwood had no speed stick; nothing sets it now)
    this.oneStick = false; // Redwood (the owner: "Lets try redwood being controlled all by the left stick.  Turning and speed."): the left stick up / down is speed AND left / right is steer; any touch is that one stick; the right stick does nothing. main.js sets it (?twostick=1 keeps Redwood's two sticks)
    this.orbitX = 0; // accumulated camera yaw offset request (rad)
    this.orbitY = 0;
    this.zoom = 0; // m of camera arm asked for (the wheel), taken by camera.js
    this.padZoom = 0; // -1 D-pad up held (in), 1 down (out), 0: main.js turns it into zoom while riding
    this._look = false; // lookAround (the getter / setter below)
    this._drag = null; // {id, x, y}: the finger dragging the view while looking around
    this.actions = [];
    // on-screen sticks: [0] under the left thumb, [1] under the right
    this.touchSticks = [newTouchStick(), newTouchStick()];
    this.onTouchStick = null; // (index, stick) => void, for the HUD
    // the gamepad listened to (see the header)
    this.pad = null;
    this.padIndex = -1;
    this.padFamily = 'xbox';
    this.padPrev = [];
    this.padSticks = NO_STICKS; // {lx, ly, rx, ry, lt, rt} after the dead zone (y grows downward)
    this.padDir = null; // the way the D-pad or left stick points (menus)
    this.jumpLatch = false;

    addEventListener('keydown', (e) => {
      if (KEY_NAV[e.code]) {
        this.actions.push(KEY_NAV[e.code]); // (repeats too: holding an arrow walks a menu)
        if (e.code === 'Backspace') e.preventDefault();
      }
      if (e.repeat) return;
      this.keys.add(e.code);
      const map = { KeyR: 'respawn', KeyC: 'camera', KeyP: 'pause', Escape: 'pause', KeyU: 'units', KeyF: 'fps', KeyG: 'taunt', KeyX: 'stepoff', KeyV: 'trick', Enter: 'start', Space: 'start' };
      if (map[e.code]) this.actions.push(map[e.code]);
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => {
      this.keys.clear();
      this.reset();
    });
    addEventListener('pagehide', () => this.reset());
    if (typeof document !== 'undefined' && document.addEventListener) {
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) this.reset();
      });
      // no finger left on the screen: whatever we still think is held is stale
      const noTouches = (e) => {
        if (!e.touches || e.touches.length === 0) this.reset();
      };
      document.addEventListener('touchend', noTouches, { passive: true });
      document.addEventListener('touchcancel', noTouches, { passive: true });
    }

    // mouse: drag to look around, wheel to zoom
    let dragging = false;
    canvas.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch') return this._touchStart(e);
      dragging = true;
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch') return this._touchMove(e);
      if (!dragging) return;
      this.orbitX -= e.movementX * 0.005;
      this.orbitY += e.movementY * 0.004;
    });
    const up = (e) => {
      if (e.pointerType === 'touch') return this._touchEnd(e);
      dragging = false;
    };
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', up);
    canvas.addEventListener('lostpointercapture', up);
    canvas.addEventListener('wheel', (e) => {
      this.zoom += wheelZoom(e);
      e.preventDefault();
    }, { passive: false });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    // On-screen buttons (touch screens), each its own element so it never steers and a stick never takes it:
    //   Jump (held), Look (held: look behind, as B / R1), Stop (one press: 'stepoff', as X / Square), Taunt (one
    //   press: 'taunt', as G / L1), Trick (one press: 'trick', as V / B / Circle). A held one lets go on up, cancel, leave or a lost capture, and reset() frees it.
    const el = (id) => (typeof document !== 'undefined' && document.getElementById ? document.getElementById(id) : null);
    const hold = (btn, set) => {
      const on = (v) => (e) => {
        set(v);
        btn.classList.toggle('down', v);
        e.preventDefault();
      };
      btn.addEventListener('pointerdown', on(true));
      for (const t of ['pointerup', 'pointercancel', 'pointerleave', 'lostpointercapture']) btn.addEventListener(t, on(false));
      btn.addEventListener('touchend', (e) => {
        if (e.touches && e.touches.length === 0) on(false)(e);
      });
    };
    const press = (btn, action) =>
      btn.addEventListener('pointerdown', (e) => {
        this.actions.push(action);
        e.preventDefault();
      });
    this.touchLook = false;
    this._heldBtns = [];
    const jumpBtn = el('jumpBtn');
    if (jumpBtn) {
      hold(jumpBtn, (v) => (this.touchJump = v));
      this._jumpBtn = jumpBtn;
      this._heldBtns.push(jumpBtn);
    }
    const lookBtn = el('lookBtn');
    if (lookBtn) {
      hold(lookBtn, (v) => (this.touchLook = v));
      this._heldBtns.push(lookBtn);
    }
    const stopBtn = el('stopBtn');
    if (stopBtn) press(stopBtn, 'stepoff');
    const tauntBtn = el('tauntBtn');
    if (tauntBtn) press(tauntBtn, 'taunt');
    const trickBtn = el('trickBtn');
    if (trickBtn) press(trickBtn, 'trick'); // (one press: a body varial, as V / B / Circle; Skyline only, main.js doTrick)
    const camBtn = el('camBtn');
    if (camBtn) press(camBtn, 'camera'); // (the next camera view, as C / D-pad right)
  }

  /** Let go of everything held by touch: both sticks and the Jump and Look buttons (pause, resume, blur, hidden page, no finger left). */
  reset() {
    this.touchJump = false;
    this.jump = false;
    this.lookBack = false;
    this.touchLook = false;
    this.jumpLatch = true; // (a button still held from the menu must be let go before it can jump)
    this._drag = null;
    for (const b of this._heldBtns) b.classList.remove('down');
    this.touchSticks.forEach((t, i) => {
      if (t.id === null && !t.active) return;
      t.id = null;
      t.active = false;
      if (this.onTouchStick) this.onTouchStick(i, t);
    });
  }

  /** Knocked out (main.js: the ambulance has the ride): touch drags and the right stick orbit the camera, nothing steers. */
  get lookAround() {
    return this._look;
  }
  set lookAround(on) {
    on = !!on;
    if (on === this._look) return;
    this._look = on;
    this._drag = null;
    if (on) {
      // thumbs still down from riding: let go of both sticks (their rings hide); a finger already down takes the view on its next move
      this.touchSticks.forEach((t, i) => {
        if (t.id === null && !t.active) return;
        t.id = null;
        t.active = false;
        if (this.onTouchStick) this.onTouchStick(i, t);
      });
    }
  }

  /** Call once per frame after poll(): looking around, the right stick turns the view (dt s). */
  look(dt) {
    if (!this._look) return;
    const { rx, ry } = this.padSticks;
    this.orbitX -= rx * PAD_ORBIT * dt;
    this.orbitY += ry * PAD_PITCH * dt;
  }

  _touchStart(e) {
    this.canvas.setPointerCapture(e.pointerId);
    if (this._look) {
      this._drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
      return;
    }
    // steerOnly: any touch, wherever it lands, is the one steering stick
    const single = this.steerOnly || this.oneStick; // (oneStick: any touch is the left stick, slot 0, which does both)
    const i = this.steerOnly ? 1 : this.oneStick ? 0 : e.clientX >= innerWidth * 0.5 ? 1 : 0;
    const t = this.touchSticks[i];
    const at = now();
    // A new finger always wins with steerOnly (one stick, so one stale id must not kill steering) and
    // wins over an occupant that is the same pointer or has gone quiet; two live fingers share the sticks.
    if (t.id !== null && t.id !== e.pointerId && !single && at - t.seen < STALE_MS) return;
    if (single) {
      // the other slot cannot be in use with steerOnly: free it so no stale id lingers there
      const o = this.touchSticks[1 - i];
      if (o.id !== null) {
        o.id = null;
        o.active = false;
        if (this.onTouchStick) this.onTouchStick(1 - i, o);
      }
    }
    Object.assign(t, { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, active: true, seen: at });
    if (this.onTouchStick) this.onTouchStick(i, t);
  }
  _touchMove(e) {
    if (this._look) {
      const d = this._drag;
      if (d && d.id === e.pointerId) {
        this.orbitX -= (e.clientX - d.x) * TOUCH_ORBIT;
        this.orbitY += (e.clientY - d.y) * TOUCH_PITCH;
      }
      if (!d || d.id === e.pointerId) this._drag = { id: e.pointerId, x: e.clientX, y: e.clientY }; // (a finger down since riding takes it from here)
      return;
    }
    const i = this.touchSticks.findIndex((t) => t.id === e.pointerId);
    if (i < 0) return;
    const t = this.touchSticks[i];
    t.x = e.clientX;
    t.y = e.clientY;
    t.seen = now();
    if (this.onTouchStick) this.onTouchStick(i, t);
  }
  _touchEnd(e) {
    if (this._drag && this._drag.id === e.pointerId) this._drag = null;
    const i = this.touchSticks.findIndex((t) => t.id === e.pointerId);
    if (i < 0) return;
    const t = this.touchSticks[i];
    t.id = null;
    t.active = false;
    if (this.onTouchStick) this.onTouchStick(i, t);
  }

  /**
   * The one stick mapping: left stick y (up positive) is lean, right stick x is steer.
   * Steering is curved so a small movement of the stick is a gentle carve (the owner
   * found the linear stick "a tad too sensitive"); keyboard steering is not curved.
   */
  _sticks(ly, rx, out) {
    out.thr += ly;
    out.steer += steerStick(rx, this.steerSens);
  }

  /** Call once per frame. */
  poll() {
    const k = this.keys;
    const o = { thr: 0, steer: 0 };
    if (k.has('KeyW') || k.has('ArrowUp')) o.thr += 1;
    if (k.has('KeyS') || k.has('ArrowDown')) o.thr -= 1;
    if (k.has('KeyD') || k.has('ArrowRight')) o.steer += 1;
    if (k.has('KeyA') || k.has('ArrowLeft')) o.steer -= 1;
    // Shift = gentle lean for fine control
    if (k.has('ShiftLeft') || k.has('ShiftRight')) {
      o.thr *= 0.5;
      o.steer *= 0.5;
    }

    // touch: screen y grows downward, so flip it to make up positive
    const [tl, tr] = this.touchSticks;
    const tx = (t) => (t.active ? clamp((t.x - t.x0) / TOUCH_R_STEER, -1, 1) : 0);
    const ty = (t) => (t.active ? clamp(-(t.y - t.y0) / TOUCH_R, -1, 1) : 0);
    if (this.oneStick) this._sticks(ty(tl), steerAxis(tx(tl), -ty(tl)), o); // (one stick: steer as a pad's stick does, by its side and how hard, so a straight push up does not turn)
    else this._sticks(ty(tl), tx(tr), o);

    let jump = k.has('Space') || this.touchJump;
    let look = k.has('KeyB') || this.touchLook;
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    const list = pads ? Array.from(pads) : [];
    // the pad listened to went away (unplugged, flat, asleep): say so once (main.js pauses). It held
    // nothing of its own: its sticks and buttons are read afresh every poll, so none can stay stuck.
    if (this.padIndex >= 0 && !usable(list[this.padIndex])) {
      this.padIndex = -1;
      this.pad = null;
      this.jumpLatch = true;
      this.actions.push('padlost');
    }
    const i = pickPad(list, this.padIndex);
    const gp = i >= 0 ? list[i] : null; // (re-read every poll: a Gamepad object is a snapshot in some browsers)
    if (gp && i !== this.padIndex) {
      // a pad arrives, or another takes over: whatever it already holds is not a press
      if (this.padIndex < 0) this.actions.push('padfound');
      this.padIndex = i;
      this.jumpLatch = true;
      this.padFamily = family(gp.id);
      this.padPrev = BUTTONS.map((_, j) => !!(gp.buttons[j] && gp.buttons[j].pressed));
    }
    this.pad = gp;
    this.padSticks = NO_STICKS;
    this.padZoom = 0;
    if (gp) {
      // standard layout: axes 0, 1 = left stick x, y (y grows downward); 2, 3 = the right stick
      const [lx, ly] = radial(gp.axes[0] || 0, gp.axes[1] || 0);
      const [rx, ry] = radial(gp.axes[2] || 0, gp.axes[3] || 0);
      const sa = this.oneStick ? steerAxis(gp.axes[0] || 0, gp.axes[1] || 0) : steerAxis(gp.axes[2] || 0, gp.axes[3] || 0); // (oneStick: the left stick steers too, the right does nothing)
      this._sticks(-ly, this._look ? 0 : sa, o); // (steer: the right stick's side, by how hard it is pushed at any angle: steerAxis) // (looking around, the right stick turns the view: look())
      // the triggers are not speed (the owner: "Remove the use of R2 trigger for speed", "and L2"): the stick only
      const trig = (j) => (gp.buttons[j] && gp.buttons[j].value > TRIGGER_DZ ? gp.buttons[j].value : 0);
      const lt = trig(6);
      const rt = trig(7);
      const pressed = (j) => !!(gp.buttons[j] && gp.buttons[j].pressed);
      jump = jump || pressed(0) || rt > 0.35; // A (cross) or the right trigger (the owner: "make right trigger be jump"; "R2 should be jump")
      look = look || pressed(5); // RB / R1 held: look behind (the owner: "R1 should be lookback")
      BUTTONS.forEach((name, j) => {
        const p = pressed(j);
        if (p && !this.padPrev[j]) this.actions.push('pad:' + name);
        this.padPrev[j] = p;
      });
      this.padZoom = 0; // (the D-pad up / down are one-step camera presses now: padnav.js camnear / camfar; the wheel still zooms)
      this.padSticks = { lx, ly, rx, ry, lt, rt };
      this.padDir = pointing({ up: pressed(12), down: pressed(13), left: pressed(14), right: pressed(15) }, lx, ly, this.padDir);
    } else this.padDir = null;
    if (this.jumpLatch) {
      if (!jump) this.jumpLatch = false;
      jump = false;
    }
    this.thr = clamp(o.thr, -1, 1);
    this.steer = clamp(o.steer, -1, 1);
    this.jump = jump;
    this.lookBack = look;
  }

  /** The throttle stick's forward push for the bonk boost (physics.js "Jumping"): the throttle itself, nothing else. */
  get kick() {
    return this.thr;
  }

  takeActions() {
    const a = this.actions;
    this.actions = [];
    return a;
  }
}
