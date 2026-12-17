// The stick layout the owner asked for, pinned for gamepad and touch alike:
//   left stick    up / down    = speed
//   right stick   left / right = steer
// and nothing else: sticks must never move the camera (tried once, rejected as "nuts").
// input.js only needs a few browser globals, faked here.

import test from 'node:test';
import assert from 'node:assert/strict';

let pads = [];
globalThis.addEventListener = () => {};
globalThis.innerWidth = 800;
Object.defineProperty(globalThis, 'navigator', { value: { getGamepads: () => pads }, configurable: true });

const { Input } = await import('../src/input.js');

function makeInput() {
  const handlers = {};
  const canvas = { addEventListener: (type, fn) => (handlers[type] = fn), setPointerCapture() {} };
  const input = new Input(canvas);
  const touch = (type, pointerId, clientX, clientY) => handlers[type]({ pointerType: 'touch', pointerId, clientX, clientY });
  return { input, touch, handlers };
}

const pad = (axes, buttons = []) => ({ axes, buttons });
const state = (input) => [input.thr, input.steer, input.orbitX, input.orbitY];

test('gamepad: left stick up/down is speed, right stick left/right steers', () => {
  const { input } = makeInput();
  pads = [pad([0, -1, 0, 0])]; // left stick up
  input.poll();
  assert.deepEqual(state(input), [1, 0, 0, 0]);

  pads = [pad([0, 1, 0, 0])]; // left stick down
  input.poll();
  assert.deepEqual(state(input), [-1, 0, 0, 0]);

  pads = [pad([0, 0, 1, 0])]; // right stick right
  input.poll();
  assert.deepEqual(state(input), [0, 1, 0, 0]);

  pads = [pad([0, 0, -1, 0])]; // right stick left
  input.poll();
  assert.deepEqual(state(input), [0, -1, 0, 0]);
});

test('gamepad: the other two stick directions do nothing, and never move the camera', () => {
  const { input } = makeInput();
  pads = [pad([1, 0, 0, 0])]; // left stick sideways
  input.poll();
  assert.deepEqual(state(input), [0, 0, 0, 0]);

  pads = [pad([0, 0, 0, -1])]; // right stick up
  input.poll();
  assert.deepEqual(state(input), [0, 0, 0, 0]);

  pads = [pad([1, -1, 1, 1])]; // everything at once
  for (let i = 0; i < 60; i++) input.poll();
  assert.deepEqual(state(input), [1, 1, 0, 0]);
});

test('steering is gentle near the centre of the stick and still reaches full lock', () => {
  const { input, touch } = makeInput();
  pads = [pad([0, 0, 0.56, 0])]; // half of the travel left after the dead zone
  input.poll();
  assert.ok(input.steer > 0.25 && input.steer < 0.4, `half stick steers ${input.steer.toFixed(2)}, well under half`);
  pads = [pad([0, 0, -0.56, 0])];
  input.poll();
  assert.ok(input.steer < -0.25 && input.steer > -0.4, 'the curve is the same to the left');
  pads = [];
  touch('pointerdown', 2, 700, 300);
  touch('pointermove', 2, 745, 300); // half of the 90 px throw
  input.poll();
  assert.ok(input.steer > 0.25 && input.steer < 0.4, `half throw steers ${input.steer.toFixed(2)}`);
  touch('pointermove', 2, 790, 300); // the full throw
  input.poll();
  assert.equal(input.steer, 1);
  touch('pointerup', 2, 790, 300);
});

test('touch: left thumb is speed, right thumb steers, nothing moves the camera', () => {
  const { input, touch } = makeInput();
  pads = [];
  touch('pointerdown', 1, 100, 300); // left half of an 800 px wide screen
  touch('pointerdown', 2, 700, 300); // right half
  touch('pointermove', 1, 100, 200); // left thumb up
  touch('pointermove', 2, 800, 300); // right thumb right
  input.poll();
  assert.deepEqual(state(input), [1, 1, 0, 0]);

  touch('pointermove', 1, 200, 300); // left thumb sideways only
  touch('pointermove', 2, 700, 200); // right thumb up only
  for (let i = 0; i < 60; i++) input.poll();
  assert.deepEqual(state(input), [0, 0, 0, 0]);

  touch('pointermove', 1, 100, 400); // left thumb down
  touch('pointermove', 2, 600, 300); // right thumb left
  input.poll();
  assert.deepEqual(state(input), [-1, -1, 0, 0]);

  touch('pointerup', 1, 100, 400);
  touch('pointerup', 2, 600, 300);
  input.poll();
  assert.deepEqual(state(input), [0, 0, 0, 0]);
});

test('steerOnly (the old Redwood one, unused since Redwood got the speed stick): a touch anywhere, left half included, is the steering stick', () => {
  const { input, touch } = makeInput();
  input.steerOnly = true;
  touch('pointerdown', 1, 100, 200); // left half
  touch('pointermove', 1, 100 + 60, 200);
  input.poll();
  assert.ok(input.steer > 0.3, `steer ${input.steer}`);
  assert.equal(input.thr, 0);
  touch('pointerup', 1, 160, 200);
  // and without it (Skyline, and Redwood now) the left half is the speed stick
  const b = makeInput();
  b.touch('pointerdown', 2, 100, 200);
  b.touch('pointermove', 2, 100, 140);
  b.input.poll();
  assert.ok(b.input.thr > 0.3 && b.input.steer === 0);
});

const realNow = performance.now.bind(performance);
const later = (ms) => {
  const t0 = realNow();
  performance.now = () => t0 + ms;
};
const restore = () => (performance.now = realNow);

test('steerOnly: a stale steering pointer (its up never came) does not block the next touch', () => {
  const { input, touch } = makeInput();
  input.steerOnly = true;
  touch('pointerdown', 1, 100, 200); // never ended
  touch('pointerdown', 7, 300, 200); // the next finger, a different id
  touch('pointermove', 7, 360, 200);
  input.poll();
  assert.ok(input.steer > 0.3, `steer ${input.steer}`);
  touch('pointermove', 1, 100, 100); // the old, dead id does nothing
  touch('pointerup', 7, 360, 200);
  input.poll();
  assert.equal(input.steer, 0);
});

test('Skyline: a stale occupant is replaced after the stale time, a live second finger is not', () => {
  const { input, touch } = makeInput();
  touch('pointerdown', 1, 700, 300);
  touch('pointerdown', 2, 750, 300); // same half, quickly: ignored (a live finger holds it)
  assert.equal(input.touchSticks[1].id, 1);
  touch('pointerdown', 3, 100, 300); // other half: its own stick, still works
  assert.equal(input.touchSticks[0].id, 3);
  later(2000);
  try {
    touch('pointerdown', 4, 720, 300); // pointer 1 has been silent for 2 s: dead
    assert.equal(input.touchSticks[1].id, 4);
    assert.equal(input.touchSticks[0].id, 3, 'the other stick is untouched');
  } finally {
    restore();
  }
});

test('reset() lets go of both sticks and the jump, and tells the HUD', () => {
  const { input, touch } = makeInput();
  const told = [];
  input.onTouchStick = (i, t) => told.push([i, t.active]);
  touch('pointerdown', 1, 100, 300);
  touch('pointerdown', 2, 700, 300);
  touch('pointermove', 2, 790, 300);
  input.touchJump = true;
  input.reset();
  input.poll();
  assert.deepEqual(state(input), [0, 0, 0, 0]);
  assert.equal(input.jump, false);
  assert.equal(input.touchJump, false);
  assert.deepEqual(told.slice(-2), [[0, false], [1, false]]);
  touch('pointerdown', 3, 700, 300); // and a new touch works at once
  assert.equal(input.touchSticks[1].id, 3);
});

test('lostpointercapture ends a stick', () => {
  const { input, touch } = makeInput();
  touch('pointerdown', 1, 700, 300);
  touch('lostpointercapture', 1, 700, 300);
  assert.equal(input.touchSticks[1].active, false);
});

test('document touchend with no finger left clears everything', () => {
  const docHandlers = {};
  globalThis.document = { addEventListener: (t, f) => (docHandlers[t] = f), getElementById: () => null };
  const winHandlers = {};
  globalThis.addEventListener = (t, f) => (winHandlers[t] = f);
  try {
    const { input, touch } = makeInput();
    touch('pointerdown', 1, 700, 300);
    input.touchJump = true;
    docHandlers.touchend({ touches: [{}] }); // another finger is still down: nothing happens
    assert.equal(input.touchSticks[1].active, true);
    docHandlers.touchend({ touches: [] });
    assert.equal(input.touchSticks[1].active, false);
    assert.equal(input.touchJump, false);
    touch('pointerdown', 2, 700, 300);
    winHandlers.blur();
    assert.equal(input.touchSticks[1].active, false);
    touch('pointerdown', 3, 700, 300);
    winHandlers.pagehide();
    assert.equal(input.touchSticks[1].active, false);
  } finally {
    delete globalThis.document;
    globalThis.addEventListener = () => {};
  }
});

// --- gamepads: connecting, losing one, two of them, drift, presses (docs/features/controller.md)
const NB = 17;
const full = (axes = [0, 0, 0, 0], down = [], id = 'Xbox Wireless Controller') => ({
  id,
  mapping: 'standard',
  connected: true,
  axes,
  buttons: Array.from({ length: NB }, (_, j) => ({ pressed: down.includes(j), value: down.includes(j) ? 1 : 0 })),
});

test('a stick resting off centre (drift up to 0.12 both ways) does nothing; the triggers have a dead zone', () => {
  const { input } = makeInput();
  for (const a of [[0.12, 0.12, 0.12, 0.12], [-0.12, 0.12, 0.12, -0.12], [0.1, -0.1, -0.12, 0.05]]) {
    pads = [full(a)];
    input.poll();
    assert.deepEqual([input.thr, input.steer], [0, 0], `axes ${a}`);
  }
  const p = full();
  p.buttons[7].value = 0.04; // a trigger resting not quite at 0
  pads = [p];
  input.poll();
  assert.equal(input.thr, 0);
  pads = [];
  input.poll();
});

test('the right trigger is jump (the owner: "make right trigger be jump"), the left is nothing', () => {
  const { input } = makeInput();
  pads = [full()];
  input.poll(); // (a button already held when a pad arrives is no press: pad idle first)
  const p = full();
  p.buttons[7].value = 1;
  p.buttons[7].pressed = true;
  pads = [p];
  input.poll();
  assert.equal(input.jump, true, 'R2 held: jump');
  const q = full();
  q.buttons[6].value = 1;
  q.buttons[6].pressed = true;
  pads = [q];
  input.poll();
  assert.equal(input.jump, false, 'L2: not jump');
  pads = [];
  input.poll();
});

test('the triggers are not speed: R2 or L2 held all the way down leave the throttle at 0 (the owner)', () => {
  const { input } = makeInput();
  for (const j of [6, 7]) {
    const p = full();
    p.buttons[j].value = 1;
    p.buttons[j].pressed = true;
    pads = [p];
    input.poll();
    assert.equal(input.thr, 0, `trigger ${j}`);
  }
  pads = [];
  input.poll();
});

test('a pad arriving, its presses as actions, a held button at arrival is no press', () => {
  const { input } = makeInput();
  pads = [];
  input.poll();
  assert.deepEqual(input.takeActions(), []);
  pads = [full([0, 0, 0, 0], [0])]; // the press that woke it (the Gamepad API needs one) is still held
  input.poll();
  assert.deepEqual(input.takeActions(), ['padfound']);
  assert.ok(input.pad);
  pads = [full([0, 0, 0, 0], [0, 9])]; // Start pressed
  input.poll();
  assert.deepEqual(input.takeActions(), ['pad:start']);
  pads = [full([0, 0, 0, 0], [12, 1])]; // D-pad up and B
  input.poll();
  assert.deepEqual(input.takeActions().sort(), ['pad:b', 'pad:up']);
  assert.equal(input.padDir, 'up');
  pads = [full([0, 0.9, 0, 0])]; // left stick down: a menu direction, and nothing pressed
  input.poll();
  assert.equal(input.padDir, 'down');
  assert.deepEqual(input.takeActions(), []);
  pads = [];
  input.poll();
});

test('the pad listened to goes away: padlost once, nothing of it left steering, the jump held off', () => {
  const { input } = makeInput();
  pads = [full([0, 0, 1, 0], [0])];
  input.poll();
  input.takeActions();
  pads = [full([0, 0, 1, 0], [0])];
  input.poll();
  assert.equal(input.steer, 1);
  pads = [null]; // unplugged (Chrome leaves a null in its slot)
  input.poll();
  assert.deepEqual(input.takeActions(), ['padlost']);
  assert.deepEqual([input.thr, input.steer, input.jump, input.pad], [0, 0, false, null]);
  input.poll();
  assert.deepEqual(input.takeActions(), [], 'said once');
  // it comes back, A still held: no jump until A has been let go
  pads = [full([0, 0, 0, 0], [0])];
  input.poll();
  assert.deepEqual(input.takeActions(), ['padfound']);
  assert.equal(input.jump, false);
  pads = [full()];
  input.poll();
  pads = [full([0, 0, 0, 0], [0])];
  input.poll();
  assert.equal(input.jump, true);
  const p = full();
  p.connected = false; // and a pad that says it is disconnected counts as gone
  pads = [p];
  input.poll();
  assert.deepEqual(input.takeActions(), ['pad:a', 'padlost']);
  pads = [];
  input.poll();
});

test('two pads: the first in use is listened to, the other takes over when it is used', () => {
  const { input } = makeInput();
  pads = [full([0, 0, 0, 0], [], 'DualSense Wireless Controller'), full([0, 0, 0, 0], [])];
  input.poll();
  assert.equal(input.padIndex, 0);
  assert.equal(input.padFamily, 'ps');
  assert.deepEqual(input.takeActions(), ['padfound']);
  pads = [full([0, 0, 0, 0], [], 'DualSense Wireless Controller'), full([0, 0, -1, 0], [3])]; // the second steers and presses Y
  input.poll();
  assert.equal(input.padIndex, 1);
  assert.equal(input.padFamily, 'xbox');
  assert.equal(input.steer, -1);
  assert.deepEqual(input.takeActions(), [], 'what it held as it took over is not a press');
  pads = [full([0, 0, 0, 0], [], 'DualSense Wireless Controller'), full([0, 0, 0, 0], [])];
  input.poll();
  assert.equal(input.padIndex, 1, 'both idle: it stays');
  // a pad without the standard layout is not used at all
  const odd = full([0, -1, 0, 0]);
  odd.mapping = '';
  pads = [odd];
  const b = makeInput().input;
  b.poll();
  assert.deepEqual([b.thr, b.pad], [0, null]);
  pads = [];
  input.poll();
});

test('after reset() (Ride, Resume) a jump button still held from the menu does not jump until let go', () => {
  const { input } = makeInput();
  pads = [full([0, 0, 0, 0], [0])];
  input.poll();
  input.takeActions();
  input.reset(); // start(): A pressed Ride
  input.poll();
  assert.equal(input.jump, false);
  pads = [full()];
  input.poll();
  pads = [full([0, 0, 0, 0], [7])]; // R2 (the right trigger): the other jump button
  input.poll();
  assert.equal(input.jump, true);
  pads = [];
  input.poll();
});

test('R1 / RB is look behind, not jump; Cross (A) and R2 jump; B on the keyboard looks back (the owner: "R2 should be jump. R1 should be lookback")', () => {
  const { input } = makeInput();
  pads = [full([0, 0, 0, 0], [], 'DualSense Wireless Controller')];
  input.poll(); // (pad idle first: a button held as it arrives is no press)
  input.takeActions();
  assert.equal(input.padFamily, 'ps');
  pads = [full([0, 0, 0, 0], [5], 'DualSense Wireless Controller')]; // R1 held
  input.poll();
  assert.equal(input.jump, false, 'R1 does not jump any more');
  assert.equal(input.lookBack, true, 'R1 held: look behind');
  assert.deepEqual(input.takeActions(), ['pad:rb'], 'still a press for the menus (padnav: rb is next step there)');
  pads = [full([0, 0, 0, 0], [], 'DualSense Wireless Controller')];
  input.poll();
  assert.equal(input.lookBack, false, 'let go: back to the chase view');
  for (const j of [0, 7]) {
    pads = [full([0, 0, 0, 0], [j], 'DualSense Wireless Controller')];
    input.poll();
    assert.deepEqual([input.jump, input.lookBack], [true, false], `button ${j}: jump, no look-back`);
    pads = [full([0, 0, 0, 0], [], 'DualSense Wireless Controller')];
    input.poll();
  }
  pads = [full([0, 0, 0, 0], [4], 'DualSense Wireless Controller')]; // L1: neither (another job)
  input.poll();
  assert.deepEqual([input.jump, input.lookBack], [false, false]);
  pads = [full([0, 0, 0, 0], [5, 7], 'DualSense Wireless Controller')]; // R1 and R2 together: both
  input.poll();
  assert.deepEqual([input.jump, input.lookBack], [true, true]);
  input.reset();
  assert.equal(input.lookBack, false, 'reset() lets go of it');
  pads = [];
  input.poll();
  input.takeActions();
  // keyboard: B held looks back, and is not a jump
  input.keys.add('KeyB');
  input.poll();
  assert.deepEqual([input.lookBack, input.jump], [true, false]);
  input.keys.delete('KeyB');
  input.poll();
  assert.equal(input.lookBack, false);
  // looking back never moves the throttle, the steer or the camera orbit
  assert.deepEqual(state(input), [0, 0, 0, 0]);
});

test('arrow keys and Backspace are menu moves (repeats too); the held arrows still lean and carve', () => {
  const win = {};
  globalThis.addEventListener = (t, f) => (win[t] = f);
  try {
    const { input } = makeInput();
    const key = (code, repeat = false) => win.keydown({ code, repeat, preventDefault() {} });
    key('ArrowDown');
    key('ArrowDown', true);
    key('Backspace');
    assert.deepEqual(input.takeActions(), ['key:down', 'key:down', 'key:back']);
    input.poll();
    assert.equal(input.thr, -1);
  } finally {
    globalThis.addEventListener = () => {};
  }
});

test('the taunt: LB (L1) is one press per push (no repeat while held), never a jump; G on the keyboard; riding only', async () => {
  const { actionFor } = await import('../src/padnav.js');
  const { input } = makeInput();
  pads = [full()];
  input.poll();
  input.takeActions();
  input.reset();
  input.poll();
  pads = [full([0, 0, 0, 0], [4])]; // LB down ...
  for (let i = 0; i < 30; i++) input.poll(); // ... and held half a second
  assert.equal(input.jump, false, 'LB is not a jump button');
  assert.deepEqual(input.takeActions(), ['pad:lb'], 'one press');
  pads = [full()];
  input.poll();
  pads = [full([0, 0, 0, 0], [4])];
  input.poll();
  assert.deepEqual(input.takeActions(), ['pad:lb'], 'and the next push is the next press');
  assert.equal(actionFor('riding', 'lb'), 'taunt');
  assert.equal(actionFor('menu', 'lb'), 'prevStep', 'the menus keep LB for their steps');
  assert.equal(actionFor('riding', 'rb'), null, 'RB riding is still only the held jump');
  pads = [];
  input.poll();
  const win = {};
  globalThis.addEventListener = (t, f) => (win[t] = f);
  try {
    const { input: kb } = makeInput();
    win.keydown({ code: 'KeyG', repeat: false, preventDefault() {} });
    win.keydown({ code: 'KeyG', repeat: true, preventDefault() {} }); // (a held key's repeats are not presses)
    assert.deepEqual(kb.takeActions(), ['taunt']);
    win.keydown({ code: 'KeyX', repeat: false, preventDefault() {} }); // the step-off button (docs/features/step-off.md)
    assert.deepEqual(kb.takeActions(), ['stepoff']);
    win.keydown({ code: 'KeyV', repeat: false, preventDefault() {} }); // the Trick button (docs/features/body-varial.md)
    win.keydown({ code: 'KeyV', repeat: true, preventDefault() {} }); // (held: one trick)
    assert.deepEqual(kb.takeActions(), ['trick']);
    assert.equal(kb.jump, false, 'V is never a jump');
  } finally {
    globalThis.addEventListener = () => {};
  }
});

// --- the on-screen buttons beside Jump (the owner: "For the on screen controls, there is a jump button, which should
// be the biggest.  But how do i look back, stop, taunt, etc?"): Look (held, as B / R1), Stop (one press, as X /
// Square: 'stepoff') and Taunt (one press, as G / L1: 'taunt'). Each is its own element, never a stick.
function fakeDoc() {
  const els = {};
  const el = (id) => {
    const h = {};
    const cls = new Set();
    return (els[id] = {
      id,
      h,
      cls,
      addEventListener: (t, f) => ((h[t] ||= []).push(f)),
      classList: { toggle: (c, on) => (on ? cls.add(c) : cls.delete(c)), remove: (c) => cls.delete(c), add: (c) => cls.add(c) },
      fire(t, e = {}) {
        let stopped = false;
        const ev = { pointerType: 'touch', pointerId: 9, preventDefault() {}, stopPropagation() { stopped = true; }, ...e };
        for (const f of h[t] || []) f(ev);
        return stopped;
      },
    });
  };
  for (const id of ['jumpBtn', 'lookBtn', 'stopBtn', 'tauntBtn', 'trickBtn', 'camBtn']) el(id);
  const docHandlers = {};
  return { els, docHandlers, document: { addEventListener: (t, f) => (docHandlers[t] = f), getElementById: (id) => els[id] || null } };
}

test('touch Look button: held looks behind, let go (up, cancel, lost capture, leave) looks ahead; reset() frees it', () => {
  const d = fakeDoc();
  globalThis.document = d.document;
  try {
    const { input, touch } = makeInput();
    const look = d.els.lookBtn;
    for (const end of ['pointerup', 'pointercancel', 'lostpointercapture', 'pointerleave']) {
      look.fire('pointerdown');
      input.poll();
      assert.deepEqual([input.lookBack, input.jump], [true, false], `held: look behind, no jump (${end})`);
      assert.ok(look.cls.has('down'));
      look.fire(end);
      input.poll();
      assert.equal(input.lookBack, false, `${end}: back to the chase view`);
      assert.ok(!look.cls.has('down'));
    }
    // a lost pointerup can never stick: reset() (pause, blur, no finger left) lets go of it
    look.fire('pointerdown');
    input.reset();
    input.poll();
    assert.equal(input.lookBack, false, 'reset() frees the Look button');
    assert.ok(!look.cls.has('down'));
    look.fire('pointerdown');
    d.docHandlers.touchend({ touches: [] });
    input.poll();
    assert.equal(input.lookBack, false, 'no finger left on the screen: freed');
    // with a steering finger down, the Look button leaves the sticks alone, and the sticks leave it
    touch('pointerdown', 1, 700, 300);
    look.fire('pointerdown', { pointerId: 2 });
    touch('pointermove', 1, 790, 300);
    input.poll();
    assert.equal(input.lookBack, true);
    assert.ok(input.steer > 0.9, 'the steering finger still steers');
    assert.equal(input.touchSticks[0].active, false, 'the button finger took no stick');
    assert.deepEqual(input.takeActions(), [], 'looking back is held, never an action');
    look.fire('pointerup', { pointerId: 2 });
    input.poll();
    assert.equal(input.lookBack, false);
  } finally {
    delete globalThis.document;
  }
});

test('touch Stop and Taunt buttons: one press each is one action (stepoff, taunt), never a jump or a stick', () => {
  const d = fakeDoc();
  globalThis.document = d.document;
  try {
    const { input } = makeInput();
    d.els.stopBtn.fire('pointerdown');
    d.els.stopBtn.fire('pointerup');
    d.els.tauntBtn.fire('pointerdown');
    d.els.tauntBtn.fire('pointerup');
    input.poll();
    assert.deepEqual(input.takeActions(), ['stepoff', 'taunt'], 'the same actions as X and G');
    assert.deepEqual([input.jump, input.lookBack, input.thr, input.steer], [false, false, 0, 0]);
    assert.deepEqual(input.touchSticks.map((t) => t.active), [false, false]);
    // a held finger is still one press
    d.els.stopBtn.fire('pointerdown');
    input.poll();
    input.poll();
    assert.deepEqual(input.takeActions(), ['stepoff']);
  } finally {
    delete globalThis.document;
  }
});

test('the Trick button (the owner: "Make it a separate button.  The circle button should be the trick button."): B / Circle one press per push, never a jump; the touch Trick button one action', () => {
  const { input } = makeInput();
  pads = [full()];
  input.poll();
  input.takeActions();
  input.reset();
  input.poll();
  pads = [full([0, 0, 0, 0], [1])]; // B / Circle down ...
  for (let i = 0; i < 30; i++) input.poll(); // ... and held half a second
  assert.equal(input.jump, false, 'Circle is not a jump button');
  assert.deepEqual(input.takeActions(), ['pad:b'], 'one press: main.js maps it per screen (riding: trick, menus: back)');
  pads = [full()];
  input.poll();
  pads = [full([0, 0, 0, 0], [1])];
  input.poll();
  assert.deepEqual(input.takeActions(), ['pad:b'], 'the next push is the next press');
  pads = [];
  input.poll();
  const d = fakeDoc();
  globalThis.document = d.document;
  try {
    const { input: t } = makeInput();
    d.els.trickBtn.fire('pointerdown');
    t.poll();
    t.poll();
    d.els.trickBtn.fire('pointerup');
    t.poll();
    assert.deepEqual(t.takeActions(), ['trick'], 'one press, held or not');
    assert.deepEqual([t.jump, t.lookBack, t.thr, t.steer], [false, false, 0, 0]);
    assert.deepEqual(t.touchSticks.map((x) => x.active), [false, false]);
  } finally {
    delete globalThis.document;
  }
});

// Knocked out (main.js sets lookAround while the ambulance has the ride), the owner: "When you are out of health and
// laying on the ground, you should be able to rotate the camera around." Nobody is riding then, so a touch drag and the
// right stick turn the view; riding, the rules above stand (lookAround is false by default).
test('knocked out: a touch drag orbits the camera and makes no stick', () => {
  const { input, touch } = makeInput();
  pads = [];
  const seen = [];
  input.onTouchStick = (i, t) => seen.push([i, t.active]);
  input.lookAround = true;
  touch('pointerdown', 4, 600, 200);
  touch('pointermove', 4, 650, 180);
  input.poll();
  assert.equal(input.thr, 0);
  assert.equal(input.steer, 0);
  assert.ok(input.orbitX < 0 && input.orbitY < 0, `the view turns with the drag (${input.orbitX.toFixed(3)}, ${input.orbitY.toFixed(3)})`);
  assert.equal(seen.length, 0, 'no stick ring shows');
  touch('pointerup', 4, 650, 180);
  const x = input.orbitX;
  touch('pointermove', 4, 700, 180); // (lifted: moves of a pointer that is up do nothing)
  assert.equal(input.orbitX, x);
});

test('knocked out: thumbs still down from riding let go of their sticks, and a finger already down drags the view', () => {
  const { input, touch } = makeInput();
  pads = [];
  touch('pointerdown', 1, 100, 300);
  touch('pointerdown', 2, 700, 300);
  touch('pointermove', 2, 760, 300);
  input.poll();
  assert.ok(input.steer > 0);
  input.lookAround = true;
  assert.ok(input.touchSticks.every((t) => !t.active && t.id === null), 'both sticks let go');
  touch('pointermove', 2, 760, 300); // (the first move adopts the finger)
  touch('pointermove', 2, 720, 300);
  input.poll();
  assert.equal(input.steer, 0);
  assert.ok(input.orbitX > 0, 'dragging left turns the view the other way');
  input.lookAround = false;
  input.orbitX = input.orbitY = 0;
  touch('pointermove', 2, 680, 300);
  input.poll();
  assert.equal(input.orbitX, 0, 'riding again, the finger never orbits');
});

test('knocked out: the right stick turns the view (look(dt)) and steers nothing; riding, look() does nothing', () => {
  const { input } = makeInput();
  pads = [pad([0, 0, 1, 1])]; // right stick right and down
  input.poll();
  input.look(0.5);
  assert.deepEqual(state(input), [0, 1, 0, 0], 'riding: it steers and the camera stays put');
  input.lookAround = true;
  input.poll();
  input.look(0.5);
  assert.equal(input.steer, 0, 'knocked out: no steering');
  assert.ok(input.orbitX < -0.5 && input.orbitY > 0.3, `the view turns (${input.orbitX.toFixed(2)}, ${input.orbitY.toFixed(2)})`);
  input.lookAround = false;
  input.orbitX = input.orbitY = 0;
  input.poll();
  input.look(0.5);
  assert.deepEqual(state(input), [0, 1, 0, 0], 'riding again: steering, no camera');
  pads = [];
});

test('right stick steers by which side it is pushed and how hard, at any angle (the owner: "If i push up and to the right fully, it should be the same as if i pushed full right dead center.  Any push left or right, regardless of angle should be the same.")', () => {
  const { input } = makeInput();
  const steer = (x, y) => {
    pads = [pad([0, 0, x, y])];
    input.poll();
    return input.steer;
  };
  // fully pushed, at any angle from 35 degrees off the vertical to straight sideways: the same, full lock
  for (const deg of [35, 45, 60, 75, 90]) {
    const a = (deg * Math.PI) / 180;
    for (const up of [1, -1]) {
      assert.ok(Math.abs(steer(Math.sin(a), up * Math.cos(a)) - 1) < 1e-9, `right ${deg} deg, ${up > 0 ? 'down' : 'up'}`);
      assert.ok(Math.abs(steer(-Math.sin(a), up * Math.cos(a)) + 1) < 1e-9, `left ${deg} deg`);
    }
  }
  // the same half push at any angle, the same steer
  const half = (deg) => {
    const a = (deg * Math.PI) / 180;
    return steer(0.6 * Math.sin(a), 0.6 * Math.cos(a));
  };
  assert.ok(half(90) > 0.05 && half(90) < 0.5, `${half(90)}`);
  for (const deg of [35, 45, 60, 75]) assert.ok(Math.abs(half(deg) - half(90)) < 1e-9, `half push at ${deg}`);
  // straight up or down, and a hair sideways off straight up: no steer
  assert.equal(steer(0, 1), 0);
  assert.equal(steer(0, -1), 0);
  assert.equal(steer(0.12, 1), 0, '7 degrees off the vertical is still straight up');
  // harder is more, at a fixed angle
  let prev = 0;
  for (let m = 0; m <= 1.0001; m += 0.02) {
    const v = steer(m * Math.sin(Math.PI / 4), m * Math.cos(Math.PI / 4));
    assert.ok(v >= prev, `monotonic at ${m}`);
    prev = v;
  }
  // straight left / right is what the radial dead zone gave before (Normal sensitivity)
  for (let x = -1; x <= 1.0001; x += 0.05) {
    const m = Math.abs(x);
    const rx = m < 0.18 ? 0 : x * ((m - 0.18) / 0.82 / m);
    assert.ok(Math.abs(steer(x, 0) - Math.sign(rx) * Math.pow(Math.abs(rx), 1.6)) < 1e-12, `x ${x}`);
  }
  pads = [];
  input.poll();
});

test('oneStick (Redwood; the owner: "Lets try redwood being controlled all by the left stick.  Turning and speed."): the left stick is speed and steer, the right does nothing, any touch is the one stick', () => {
  const { input, touch } = makeInput();
  input.oneStick = true;
  pads = [pad([0, -1, 0, 0])]; // left stick straight up: speed, no steer
  input.poll();
  assert.deepEqual(state(input), [1, 0, 0, 0]);
  pads = [pad([1, 0, 0, 0])]; // left stick right: steer, no speed
  input.poll();
  assert.deepEqual(state(input), [0, 1, 0, 0]);
  pads = [pad([-1, -1, 0, 0])]; // up-left, far: both
  input.poll();
  assert.equal(input.thr > 0.9, true);
  assert.equal(input.steer < -0.5, true);
  pads = [pad([0, 0, 1, -1])]; // the right stick: nothing
  input.poll();
  assert.deepEqual(state(input), [0, 0, 0, 0]);
  pads = [];
  // touch: a finger on the right half is the same one stick
  touch('pointerdown', 1, 700, 300);
  touch('pointermove', 1, 790, 240); // right 90 px (full steer), up 60 px
  input.poll();
  assert.equal(input.steer > 0.5, true);
  assert.equal(input.thr > 0.5, true);
  input.oneStick = false;
});
