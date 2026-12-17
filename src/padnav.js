// Menus by controller (and arrow keys): which gamepad to listen to, which way the D-pad or the left
// stick points (with repeat), where the focus ring goes next (spatial navigation among the buttons'
// rectangles), what each button does on each screen, and the button names for the hint bar by
// controller family. No three.js and no DOM (tests/padnav.test.mjs); src/padui.js draws the ring
// and the hints, main.js acts. The full mapping: docs/features/controller.md.

/** The W3C "standard" gamepad layout, by button index. */
export const BUTTONS = ['a', 'b', 'x', 'y', 'lb', 'rb', 'lt', 'rt', 'back', 'start', 'ls', 'rs', 'up', 'down', 'left', 'right', 'home'];

/** Xbox names by default; PlayStation and Nintendo pads say their own (the standard layout's index 0 is the bottom face button). */
const NAMES = {
  xbox: { a: 'A', b: 'B', x: 'X', y: 'Y', lb: 'LB', rb: 'RB', lt: 'LT', rt: 'RT', start: 'Start', back: 'View', ls: 'LS', rs: 'RS', dpad: 'D-pad' },
  ps: { a: '✕', b: '○', x: '□', y: '△', lb: 'L1', rb: 'R1', lt: 'L2', rt: 'R2', start: 'Options', back: 'Share', ls: 'L3', rs: 'R3', dpad: 'D-pad' },
  nintendo: { a: 'B', b: 'A', x: 'Y', y: 'X', lb: 'L', rb: 'R', lt: 'ZL', rt: 'ZR', start: '+', back: '−', ls: 'LS', rs: 'RS', dpad: 'D-pad' },
};

/** 'ps', 'nintendo' or 'xbox' (the default) from `gamepad.id`. */
export function family(id = '') {
  const s = String(id).toLowerCase();
  if (/xbox|xinput|045e/.test(s)) return 'xbox';
  if (/playstation|dualsense|dualshock|054c/.test(s)) return 'ps';
  if (/nintendo|pro controller|joy-con|057e/.test(s)) return 'nintendo';
  return 'xbox';
}

/** A button's name on this family's pad ('lb/rb' and the like join two). */
export const label = (fam, btn) =>
  btn
    .split('/')
    .map((b) => (NAMES[fam] || NAMES.xbox)[b] || b.toUpperCase())
    .join(' ');

/** Is this pad usable? The standard layout only (a pad with no `mapping` at all is taken as standard). */
export const usable = (gp) => !!gp && gp.connected !== false && (gp.mapping == null || gp.mapping === 'standard');

/** Is someone touching this pad: a button down or a stick well off centre? */
export function live(gp) {
  if (!usable(gp)) return false;
  if (gp.buttons && gp.buttons.some((b) => b && (b.pressed || b.value > 0.5))) return true;
  return !!gp.axes && gp.axes.some((v) => Math.abs(v || 0) > 0.5);
}

/**
 * Which of `pads` to listen to, given the one listened to now (`current`, an index or -1): the
 * current one while it is there and nobody uses another; else the first one in use; else, with
 * nothing listened to yet, the first usable one (a pad only shows up after a press anyway).
 */
export function pickPad(pads, current = -1) {
  const list = pads ? Array.from(pads) : [];
  const cur = current >= 0 && usable(list[current]) ? current : -1;
  if (cur >= 0 && live(list[cur])) return cur;
  const busy = list.findIndex((gp, i) => i !== cur && live(gp));
  if (busy >= 0) return busy;
  if (cur >= 0) return cur;
  return list.findIndex(usable);
}

const ENGAGE = 0.5; // the stick past this points somewhere ...
const RELEASE = 0.35; // ... and stops pointing under this (no flicker at the edge)

/**
 * The way the D-pad or the left stick points: 'up' | 'down' | 'left' | 'right' | null.
 * `dpad` {up, down, left, right} booleans win; the stick (x right, y DOWN as the Gamepad API
 * gives it) goes by its larger axis, with hysteresis against `held` (the last answer).
 */
export function pointing(dpad, x = 0, y = 0, held = null) {
  if (dpad) for (const d of ['up', 'down', 'left', 'right']) if (dpad[d]) return d;
  const ax = Math.abs(x);
  const ay = Math.abs(y);
  const want = ax > ay ? (x > 0 ? 'right' : 'left') : y > 0 ? 'down' : 'up';
  const mag = Math.max(ax, ay);
  if (held === want && mag > RELEASE) return held;
  return mag > ENGAGE ? want : null;
}

/** Key repeat for a held direction: fires at once, then after `delay` s, then every `rate` s. */
export class Repeat {
  constructor(delay = 0.4, rate = 0.12) {
    this.delay = delay;
    this.rate = rate;
    this.held = null;
    this.t = 0;
  }
  /** The direction to move this frame, or null. */
  update(dir, dt) {
    if (!dir) {
      this.held = null;
      return null;
    }
    if (dir !== this.held) {
      this.held = dir;
      this.t = this.delay;
      return dir;
    }
    this.t -= dt;
    if (this.t > 0) return null;
    this.t += this.rate;
    return dir;
  }
}

/**
 * Spatial navigation: the index in `rects` ({x, y, w, h}, screen pixels, y down) to move to from
 * `rects[from]` going `dir`, or -1 when nothing lies that way. A candidate must lie that way (its
 * centre past the current one's) and is taken first from those whose edge is no further off to the
 * side than it is ahead (a 45 degree cone; only when none is, from the rest); the nearest wins, the distance along the way counting once and
 * the offset across it twice (none when the two overlap across it), so the ring keeps to its row or
 * column and only jumps to another when that one is clearly nearer. Going left or right, though,
 * a button in the same row (overlapping at least half its height) always wins, the nearest of them:
 * Back goes right to Next / Ride / Resume across the footer, not up and over to a chip nearer in
 * the cone (owner report, docs/features/controller.md).
 */
export function nearest(rects, from, dir) {
  const a = rects[from];
  if (!a) return -1;
  const ac = { x: a.x + a.w / 2, y: a.y + a.h / 2 };
  const horiz = dir === 'left' || dir === 'right';
  const sign = dir === 'right' || dir === 'down' ? 1 : -1;
  let best = -1;
  let bestScore = Infinity;
  let row = -1; // left / right: the nearest in the same row (the button row, Back to Next) beats any off-row one
  let rowGap = Infinity;
  let wide = -1; // nothing in the cone: the nearest anywhere that way (a corner button off to the side)
  let wideScore = Infinity;
  rects.forEach((b, i) => {
    if (i === from || !b || b.w <= 0 || b.h <= 0) return;
    const bc = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
    const ahead = horiz ? (bc.x - ac.x) * sign : (bc.y - ac.y) * sign;
    if (ahead <= 1) return;
    // the gap between the facing edges (0 when they overlap that way)
    const gap = horiz ? Math.max(0, sign > 0 ? b.x - (a.x + a.w) : a.x - (b.x + b.w)) : Math.max(0, sign > 0 ? b.y - (a.y + a.h) : a.y - (b.y + b.h));
    const overlap = horiz ? Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) : Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
    const across = overlap > 0 ? 0 : horiz ? Math.abs(bc.y - ac.y) : Math.abs(bc.x - ac.x);
    if (horiz && overlap > Math.min(a.h, b.h) / 2 && gap < rowGap) {
      rowGap = gap;
      row = i;
    }
    const score = gap + ahead * 0.1 + across * 2;
    if (overlap < 0 && -overlap > ahead) {
      // more off to the side than ahead: not that way, unless nothing else is
      if (score < wideScore) {
        wideScore = score;
        wide = i;
      }
      return;
    }
    if (score < bestScore) {
      bestScore = score;
      best = i;
    }
  });
  if (row >= 0) return row;
  return best >= 0 ? best : wide;
}

/**
 * What a gamepad button does on a screen ('menu' is the title screen and the pause screen,
 * 'workshop', 'over' the Ride over screen, 'riding'), or null. A and RT while riding are the jump, RB
 * the look-back and the left / right sticks the ride itself: Input reads those as held, not as presses.
 * (RB is still the next step in the menus.)
 */
const ACTIONS = {
  menu: { a: 'activate', b: 'back', start: 'ride', lb: 'prevStep', rb: 'nextStep', y: 'workshop' },
  workshop: { a: 'activate', b: 'close', start: 'close' },
  over: { a: 'activate', b: 'menu', start: 'again' },
  times: { a: 'activate', b: 'closeTimes', start: 'closeTimes' },
  riding: { start: 'pause', y: 'respawn', lb: 'taunt', x: 'stepoff', b: 'trick', right: 'camview', left: 'camprev', up: 'camnear', down: 'camfar' }, // (LB / L1: the taunt, docs/features/taunt.md; X / Square: step off, a quick stop moving: step-off.md; B / Circle: the Trick button, a body varial in Skyline ("The circle button should be the trick button"): body-varial.md. In the menus B is still back.)
};
export const actionFor = (screen, btn) => (ACTIONS[screen] && ACTIONS[screen][btn]) || null;

/** The hint bar's entries for a screen: [[button name, what it does], ...]. */
export function hints(screen, fam = 'xbox', { paused = false } = {}) {
  const L = (b) => label(fam, b);
  if (screen === 'menu')
    return [
      [L('a'), 'Select'],
      [L('b'), 'Back'],
      [L('lb/rb'), 'Steps'],
      [L('y'), 'Workshop'],
      [L('start'), paused ? 'Resume' : 'Ride'],
    ];
  if (screen === 'workshop')
    return [
      [L('a'), 'Pick'],
      [L('b'), 'Back'],
      [L('rs'), 'Look'],
      [L('lt/rt'), 'Zoom'],
    ];
  if (screen === 'times')
    return [
      [L('dpad'), 'Scroll'],
      [L('b'), 'Back'],
    ];
  if (screen === 'over')
    return [
      [L('a'), 'Select'],
      [L('b'), 'Menu'],
      [L('start'), 'Ride again'],
    ];
  return [];
}

/**
 * The Controls screen (the owner: "need to add what the controls are to the start screen and anywhere
 * else we have controls listed"): every riding control, for a controller (this family's button
 * names), the keyboard and a touch screen, as [{ id, title, rows: [[what you press, what it does], ...] }].
 * The device in use goes first ('pad', 'touch' or 'keys'); the other two follow, since a phone can
 * have a controller too. One table: the Controls screen (index.html #times, main.js) shows it as it is.
 */
export function controlsHelp(fam = 'xbox', first = 'keys', oneStick = false) {
  const L = (b) => label(fam, b);
  const groups = [
    {
      id: 'pad',
      title: fam === 'ps' ? 'PlayStation controller' : fam === 'nintendo' ? 'Nintendo controller' : 'Controller',
      rows: [
        ...(oneStick
          ? [['left stick', 'Redwood: ↑ ↓ speed (forward to go, back to brake), ← → steer; the right stick does nothing']]
          : [['left stick ↑ ↓', 'speed: lean forward to go, back to brake or ride switch'], ['right stick ← →', 'steer']]),
        [`${L('a')} or ${L('rt')}`, 'jump: hold to load, let go as you hit a rock to bonk'],
        [`hold ${L('rb')}`, 'look behind'],
        [L('b'), 'trick: a body varial, reverse the stick after it (Skyline)'],
        [L('lb'), 'taunt your friends (again: back to friendly)'],
        [L('x'), 'quick stop, step off the board (again or push on: back on)'],
        [L('y'), 'back on the board (reset)'],
        [`${L('dpad')} ↑ ↓`, 'camera: one step closer / farther (4 steps)'],
        [`${L('dpad')} ← →`, 'camera: next / previous view'],
        [L('start'), 'pause and menu'],
      ],
    },
    {
      id: 'keys',
      title: 'Keyboard',
      rows: [
        ['W S or ↑ ↓', 'lean forward / back: speed, brake, ride switch'],
        ['A D or ← →', 'carve left / right'],
        ['Shift', 'gentle lean'],
        ['Space', 'jump: hold to load, let go as you hit a rock to bonk'],
        ['hold B', 'look behind'],
        ['V', 'trick: a body varial, reverse the stick after it (Skyline)'],
        ['G', 'taunt your friends (again: back to friendly)'],
        ['X', 'quick stop, step off the board (again or push on: back on)'],
        ['R', 'back on the board (reset)'],
        ['C', 'camera view: Closest, Normal, Far, Farthest'],
        ['P or Esc', 'pause and menu'],
        ['U · F', 'mph or km/h · frame rate'],
        ['drag · wheel', 'look around · zoom (C: back to the view)'],
      ],
    },
    {
      id: 'touch',
      title: 'Touch screen',
      rows: [
        ...(oneStick
          ? [['one thumb, anywhere', 'Redwood: ↑ ↓ speed (up to go, down to brake), ← → steer']]
          : [['left thumb ↑ ↓', 'speed: up to go, down to brake or stick a landing'], ['right thumb ← →', 'steer']]),
        ['Jump button', 'hold to load, let go as you hit a rock to bonk'],
        ['❚❚ top right', 'pause and menu'],
        ['stand still', 'the rider steps off; push to go'],
        ['hold Look', 'look behind (the small buttons round Jump)'],
        ['Trick', 'a body varial, reverse the stick after it (Skyline; under Jump)'],
        ['Stop', 'quick stop, step off the board (again or push on: back on)'],
        ['Taunt', 'taunt your friends (again: back to friendly; riding with friends)'],
        ['Cam', 'camera view: Closest, Normal, Far, Farthest (under Jump)'],
      ],
    },
  ];
  return [...groups.filter((g) => g.id === first), ...groups.filter((g) => g.id !== first)];
}
