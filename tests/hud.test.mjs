// src/hud.js, the pause menu's FPS readout (the owner asks for it when a ride stutters: CLAUDE.md "for performance ask
// for the pause menu's FPS readout"). Paused, game time stands still (main.js passes dt 0): those frames must not be
// counted, or the first readout after Resume divides a pile of frames by a few ms (a reviewer saw ~660 fps).
import test from 'node:test';
import assert from 'node:assert/strict';
import { Hud } from '../src/hud.js';
import { FpsMeter, CpuMeter, cpuVerdict } from '../src/fpsmeter.js';

/** A Hud with only what the readout touches (no DOM). */
function readout() {
  const h = Object.create(Hud.prototype);
  h.el = { fps: { textContent: '', style: { display: 'none' } } };
  h.showFps = false;
  h.fpsMeter = new FpsMeter();
  h.cpuMeter = new CpuMeter();
  return h;
}
const fpsOf = (h) => +h.el.fps.textContent.split(' ')[0];
/** rAF callbacks `n` frames at `ms` apart from `t0`; the hud shows after each, as present() does. Returns the next timestamp. */
function run(h, t0, n, ms) {
  let t = t0;
  for (let i = 0; i < n; i++) {
    t += ms;
    h.fpsMeter.frame(t);
    h._fps(() => 'high');
  }
  return t;
}

test('the FPS readout: raw rAF frames, honest at 60 and at 30; turning it on starts a fresh count', () => {
  const h = readout();
  h.toggleFps();
  assert.equal(h.showFps, true);
  let t = run(h, 1000, 60, 1000 / 60);
  assert.equal(fpsOf(h), 60);
  assert.match(h.el.fps.textContent, /\nhigh$/, 'the tail info is on its own line');
  t = run(h, t, 60, 1000 / 30);
  assert.equal(fpsOf(h), 30);
  assert.match(h.el.fps.textContent, /30 Hz pace/);
  t = run(h, t, 60, 1000 / 60);
  assert.equal(fpsOf(h), 60, 'a 30 earlier does not stick');
  // the game's dt is clamped at 0.1 s: raw timestamps still say 5 fps for 200 ms frames
  t = run(h, t, 12, 200);
  assert.equal(fpsOf(h), 5);
  h.toggleFps();
  h.toggleFps();
  assert.equal(h.fpsMeter.text, '');
});

// CPU vs GPU (docs/features/webgpu-proto.md "How to read it"): the CPU ms per frame and its split under the FPS, fed by
// main.js frame() only while the readout is on; the verdict compares the CPU ms with the frame interval.
function cpuRun(h, t0, n, ms, world, game, draw) {
  let t = t0;
  for (let i = 0; i < n; i++) {
    t += ms;
    h.fpsMeter.frame(t);
    h.cpuMeter.frame(t, world, game, draw);
    h._fps(() => 'high');
  }
  return t;
}
test('the CPU line: mean ms per frame, world / game / draw, the frame interval and the verdict', () => {
  const h = readout();
  h.toggleFps();
  let t = cpuRun(h, 1000, 60, 1000 / 60, 3, 2, 4);
  const lines = h.el.fps.textContent.split('\n');
  assert.equal(lines.length, 4, 'fps, CPU, interval, tail info');
  assert.equal(lines[1], 'CPU 9.0 of 16.7 ms: smooth');
  assert.equal(lines[2], 'world 3.0 game 2.0 draw 4.0');
  assert.equal(lines[3], 'high');
  // 24 fps with 6 ms of JavaScript: the GPU (or the browser) is the limit
  t = cpuRun(h, t, 40, 1000 / 24, 2, 1, 3);
  assert.match(h.el.fps.textContent, /\nCPU 6\.0 of 41\.7 ms: GPU-bound\n/);
  // a steady 30 Hz pace (iOS Low Power Mode) with 9 ms: the cap, not the GPU
  t = cpuRun(h, t, 40, 1000 / 30, 3, 2, 4);
  assert.match(h.el.fps.textContent, /\nCPU 9\.0 of 33\.3 ms: 30 Hz cap\n/);
  // 30 fps with 30 ms of JavaScript: the CPU is
  t = cpuRun(h, t, 40, 1000 / 30, 12, 8, 10);
  assert.match(h.el.fps.textContent, /CPU 30\.0 of 33\.3 ms: CPU-bound\nworld 12\.0 game 8\.0 draw 10\.0/);
  for (const l of h.el.fps.textContent.split('\n').slice(1, 3)) assert.ok(l.length <= 31, `"${l}": short enough to clear the speed digits on a phone`);
  // off and on again: a fresh count, no CPU line until a window finishes
  h.toggleFps();
  h.toggleFps();
  assert.equal(h.cpuMeter.text, '');
  run(h, t + 2000, 60, 1000 / 60);
  assert.equal(h.el.fps.textContent.split('\n').length, 2, 'not fed (as when main.js did not time it): no CPU line');
});

test('the CPU verdict: over a 60 Hz budget is CPU-bound even at a 30 Hz snap; 10 to 16.7 ms is both; the cap only when the CPU is light', () => {
  assert.equal(cpuVerdict(5, 1000 / 60), 'smooth');
  assert.equal(cpuVerdict(20, 1000 / 30), 'CPU-bound', 'Safari snaps a 20 ms frame to 30 Hz: 60% of the interval, still the CPU');
  assert.equal(cpuVerdict(20, 1000 / 30, true), 'CPU-bound', 'capped or not');
  assert.equal(cpuVerdict(13, 1000 / 30), 'CPU and GPU');
  assert.equal(cpuVerdict(13, 1000 / 30, true), '30 Hz cap');
  assert.equal(cpuVerdict(6, 1000 / 30), 'GPU-bound');
  assert.equal(cpuVerdict(32, 1000 / 24), 'CPU-bound', '0.77 of 41.7 ms');
});

// The owner (2026-12-03): "You can remove the -20 for the health in the top message when you crash.  Just put the text
// message.  However how about we make the health meter show much bigger and the health meter goes down and then it
// returns to the normal size and position so they know it hurt?"
function meter() {
  const h = Object.create(Hud.prototype);
  const cls = new Set();
  const classList = { add: (c) => cls.add(c), remove: (c) => cls.delete(c), toggle: (c, on) => (on ? cls.add(c) : cls.delete(c)), contains: (c) => cls.has(c) };
  h.el = { hp: { classList, style: {} }, hpFill: { style: { width: '100%' } }, hpPct: { textContent: '100%' } };
  h.last = {};
  h.hitTimers = [0, 0];
  h.hpHoldUntil = 0;
  return h;
}

test('a fall: the meter grows (.hpHit) and still shows the old value, then drops while big, then shrinks back; no damage, no hit', async () => {
  const h = meter();
  h.health({ shown: 100 });
  h.hurt(0);
  assert.equal(h.el.hp.classList.contains('hpHit'), false, 'nothing lost (healing never calls it): no hit');
  h.hurt(20);
  assert.equal(h.el.hp.classList.contains('hpHit'), true, 'big');
  h.health({ shown: 80 });
  assert.equal(h.el.hpPct.textContent, '100%', 'the old value while it grows');
  await new Promise((r) => setTimeout(r, 300));
  h.health({ shown: 80 });
  assert.equal(h.el.hpPct.textContent, '80%', 'drops while big');
  assert.equal(h.el.hp.classList.contains('hpHit'), true, 'still big');
  await new Promise((r) => setTimeout(r, 2400));
  assert.equal(h.el.hp.classList.contains('hpHit'), false, 'back to its size');
});

// HUD scale on big screens (the owner: "The text in the top left does not scale with screen size.  I am testing on my tv
// and that text is tiny."): index.html's --hud-scale steps, and every HUD size is calc(N px * var(--hud-scale)). No browser:
// the CSS text is read and the media steps evaluated here.
import { readFileSync } from 'node:fs';
const HTML = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const STEPS = [...HTML.matchAll(/@media \(min-width: (\d+)px\) and \(min-height: (\d+)px\) \{ :root \{ --hud-scale: ([\d.]+); \} \}/g)].map((m) => ({ w: +m[1], h: +m[2], s: +m[3] }));
const scaleAt = (w, h) => STEPS.reduce((s, st) => (w >= st.w && h >= st.h ? st.s : s), 1);
/** The declarations of the first rule whose selector is exactly `sel` (outside @media), as one string. */
const ruleOf = (sel) => {
  const esc = sel.replace(/[.#[\]()*+?^$|\\]/g, '\\$&');
  const m = HTML.match(new RegExp('(?:^|[\\s}])' + esc + ' \\{([^}]*)\\}', 'm'));
  assert.ok(m, 'rule ' + sel);
  return m[1];
};

test('HUD scale: 1 for anything with a short side up to 500 px (the phones, every orientation), rising with the screen, capped at 2.5', () => {
  assert.ok(STEPS.length >= 8, 'the steps are there');
  for (const [w, h] of [[844, 390], [874, 292], [390, 664], [667, 375], [500, 900], [932, 430]]) assert.equal(scaleAt(w, h), 1, `${w} x ${h}`);
  let last = 1;
  for (const st of STEPS) {
    assert.equal(st.w, st.h, 'a step is keyed on the short side');
    assert.ok(st.s > last && st.s <= 2.5, `step ${st.w}: ${st.s} rises, within the 2.5 cap`);
    last = st.s;
  }
  assert.ok(STEPS[0].w >= 501, 'no step reaches a phone');
  assert.ok(scaleAt(960, 540) > 1.2 && scaleAt(1280, 720) >= 1.5 && scaleAt(1024, 768) <= 1.7, 'a TV window, 720p, an iPad: noticeably bigger, an iPad modestly');
  assert.ok(scaleAt(1920, 1080) >= 1.8 && scaleAt(3840, 2160) === 2.5, '1080p about double, 4K at the cap');
  assert.equal(scaleAt(3840, 100), 1, 'a letterbox sliver is not a big screen');
});

// Menu scale on big screens (the owner, on a TV: "The text in the top left does not scale with screen size.  I am testing on my tv"):
// the launch page and the title-screen menus zoom by --ui-scale, 1 for every phone and small tablet.
const UI_STEPS = [...HTML.matchAll(/@media \(min-width: (\d+)px\) and \(min-height: (\d+)px\) \{ :root \{ --ui-scale: ([\d.]+); \} \}/g)].map((m) => ({ w: +m[1], h: +m[2], s: +m[3] }));
const uiAt = (w, h) => UI_STEPS.reduce((s, st) => (w >= st.w && h >= st.h ? st.s : s), 1);
test('menu scale: 1 on every phone (menu.md sizes included), rising with the short side, the overlays zoom by it', () => {
  assert.ok(UI_STEPS.length >= 6, 'the steps are there');
  for (const [w, h] of [[844, 390], [874, 292], [390, 664], [667, 375], [932, 430], [500, 900], [699, 699]]) assert.equal(uiAt(w, h), 1, `${w} x ${h}`);
  let last = 1;
  for (const st of UI_STEPS) {
    assert.equal(st.w, st.h, 'keyed on the short side');
    assert.ok(st.s > last && st.s <= 3, `step ${st.w}: ${st.s} rises, within the cap`);
    last = st.s;
  }
  // the menu always lays out in at least about 600 css px of short side: no big-screen step gets ahead of the phone height tiers
  for (const st of UI_STEPS) assert.ok(st.w / st.s >= 600, `step ${st.w} lays out in ${Math.round(st.w / st.s)} px`);
  assert.ok(uiAt(1920, 1080) >= 1.6 && uiAt(1280, 720) >= 1.1, '1080p well over 1.5, 720p a little bigger');
  assert.equal(uiAt(3840, 100), 1, 'a letterbox sliver is not a big screen');
  assert.match(HTML, /#launch, #menu, #times, #rideOver \{ zoom: var\(--ui-scale\); \}/, 'the launch page and the menus take it');
});

test('HUD scale: every HUD size is calc(N px * var(--hud-scale)); at scale 1 each N is today\'s px value', () => {
  const sizes = {
    '.meta': { 'font-size': 13, gap: 14, 'margin-top': 8 },
    '.meta .top': { 'font-size': 11 },
    '.speed span': { 'font-size': 15 },
    '.batt': { width: 46, height: 12 },
    '.hp': { 'font-size': 12, height: 14 },
    '.hp .hpbar': { width: 72, height: 7 },
    '.segbox': { height: 42 },
    '.segbox b': { 'font-size': 26 },
    '#warn': { 'font-size': 13 },
    '#hint': { 'font-size': 12 },
    '#lookHint': { 'font-size': 12 },
    '#air': { 'font-size': 15 },
    '#air.say': { 'font-size': 16 },
    '#tut span': { 'font-size': 13 },
    '.speed #pts': { 'font-size': 14 },
    '.speed #ptsAdd': { 'font-size': 12, 'margin-left': 8 },
    '.speed .ptsrow': { height: 17, 'margin-top': 1 },
  };
  for (const [sel, props] of Object.entries(sizes)) {
    const body = ruleOf(sel);
    for (const [prop, px] of Object.entries(props)) {
      const m = body.match(new RegExp('(?:^|[\\s;])' + prop + ': ([^;]*);'));
      assert.ok(m, `${sel} ${prop}`);
      assert.match(m[1], new RegExp(`^calc\\(${px}px \\* var\\(--hud-scale\\)\\)$`), `${sel} ${prop} is calc(${px}px * scale)`);
    }
  }
  assert.match(ruleOf('.speed').split('top:')[1], /var\(--hud-oy\)/, 'the speed keeps clear of the overscan');
  assert.match(HTML, /#hud \{ --spd: calc\(clamp\(54px, 9vw, 92px\) \* \(1 \+ \(var\(--hud-scale\) - 1\) \* 0\.4\)\); \}/, 'the speed digits scale with it, at 0.4 of the extra (1 at scale 1)');
  assert.match(HTML, /:root \{ --hud-scale: 1; \}/, 'the default is 1');
});

test('HUD scale: the fixed-px HUD font sizes left are phone-only (inside a max-width / max-height media query)', () => {
  const hud = HTML.slice(HTML.indexOf('/* ---------- HUD ---------- */'), HTML.indexOf('#sticks div'));
  const bare = hud.split('\n').filter((l) => !/@media \((max-width|max-height)/.test(l)).filter((l) => /(^|[\s;{])font-size: [\d.]+px/.test(l) && !/#jumpBtn|\.tbtn|#pauseBtn|\.tbtn svg/.test(l));
  assert.deepEqual(bare, [], 'a HUD font-size without --hud-scale');
});

test('the tail drag lines: steering while it drags says "commit to turn"; a fall from turning against it says so', async () => {
  // (physics.js TAIL_TURN_*: the owner, "when your tail is dragging you should not be able to turn")
  const { BoardSim } = await import('../src/rider/physics.js');
  const stub = () => ({ style: { setProperty() {} }, textContent: '', classList: { toggle() {}, add() {}, remove() {} }, firstElementChild: { style: {} }, getBoundingClientRect: () => ({}) });
  const els = {};
  const h = Object.create(Hud.prototype);
  h.el = new Proxy(els, { get: (o, k) => (o[k] ??= stub()) });
  Object.assign(h, { last: {}, best: 0, top: 0, warnText: '', hintTimer: 0, metric: false });
  const sim = new BoardSim([], 400);
  const warn = () => (h.update(sim, 1 / 60, {}, false), h.warnText);
  Object.assign(sim, { faceScrape: 0.5, tailScrape: 0.5, tailTurnLock: 0.2, tailTurnTry: 1 });
  assert.equal(warn(), 'Tail dragging: commit to turn');
  sim.tailTurnTry = 0;
  assert.equal(warn(), 'Lean forward — tail dragging');
  Object.assign(sim, { crashed: true, crashCause: 'tail', tailTurnFall: true });
  assert.equal(warn(), 'Turned with the tail down — commit first');
  sim.tailTurnFall = false;
  assert.equal(warn(), 'Tail drag — commit and lean forward');
  // the quick stop's slam locks it too (the owner, 2026-12-12: "Should the quick-stop slam lock steering? - Yes")
  Object.assign(sim, { crashed: false, crashCause: '', faceScrape: 0, tailScrape: 1, tailTurnLock: 0.2, tailTurnTry: 1, tailTurnSlam: true });
  assert.equal(warn(), 'Tail slammed: no turning');
  Object.assign(sim, { crashed: true, crashCause: 'tail', tailTurnFall: true });
  assert.equal(warn(), 'Turned in a quick stop — the slam locks it');
});

// The owner, 2026-12-12: "The points should be up under the mph so you know they are happening."
test('the points sit under the speed (top centre), not in the top-left cluster; a rise pops them, a fall\'s cost dips them', () => {
  const speed = HTML.slice(HTML.indexOf('<div class="speed">'), HTML.indexOf('<div class="tl">'));
  assert.ok(speed.includes('id="pts"') && speed.includes('id="ptsAdd"'), 'inside .speed');
  const tl = HTML.slice(HTML.indexOf('<div class="tl">'), HTML.indexOf('<div id="hint">'));
  assert.ok(!tl.includes('id="pts"'), 'no longer beside the distance');
  assert.match(HTML, /@media \(prefers-reduced-motion: reduce\) \{ \.speed #pts\.tick/, 'reduced motion: no scale');
  const classes = new Set();
  const pts = { hidden: true, textContent: '', offsetWidth: 0, classList: { add: (c) => classes.add(c), remove: (...cs) => cs.forEach((c) => classes.delete(c)), toggle() {} } };
  const add = { textContent: '', classList: { on: false, bad: false, add(c) { this[c] = true; }, remove(c) { this[c] = false; }, toggle(c, v) { this[c] = !!v; } } };
  const h = Object.create(Hud.prototype);
  h.el = { pts, ptsAdd: add };
  h.last = {};
  h.points(0);
  assert.ok(!pts.hidden && pts.textContent === '0 pts' && classes.size === 0, 'a fresh ride: no animation');
  h.points(1);
  assert.ok(classes.has('tick'), 'a distance point: a tick');
  h.points(26);
  assert.ok(classes.has('pop') && !classes.has('tick'), 'a bonk: a pop');
  h.points(1234);
  assert.equal(pts.textContent, '1,234 pts');
  h.points(1111);
  assert.ok(classes.has('drop'), 'a fall\'s cost: the drop');
  classes.clear();
  h.points(1111);
  assert.equal(classes.size, 0, 'unchanged: nothing');
  h.points(0);
  assert.equal(classes.size, 0, 'back to 0 (a new ride): nothing');
  h.points(null);
  assert.ok(pts.hidden, 'null hides them');
  h.pointsDelta('-37 pts', true, 10);
  assert.ok(add.textContent === '-37 pts' && add.classList.on && add.classList.bad);
  h.pointsDelta('+25 bonk', false, 10);
  assert.ok(add.textContent === '+25 bonk' && add.classList.on && !add.classList.bad);
  clearTimeout(h.ptsTimer);
});

