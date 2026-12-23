// The taunt (docs/features/taunt.md). The owner: "And I want a way to taunt the friends. L1 on the controller should give
// them a verbal taunt and then they will ride more aggressively and it will feel more like a race. Press it again to
// verbally move back to a friendly pattern." Headless: the toggle (buddy.js Taunt), how friends ride in race mode
// (buddy.js), and what is said (chatter.js) while the lines are still unrecorded and once they are.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bendSpeed, rutSpeed, slowSpeed, steepSpeed } from '../src/rider/physics.js';
import { Buddy, NOSE_MARGIN, Taunt, TAUNT_DEBOUNCE, V_RACE } from '../src/rider/buddy.js';
import { Chatter, TAUNT_EVENTS } from '../src/chatter.js';
import { nearestTrail, trailAhead, trailCurvature } from '../src/world/land.js';
import { crew } from './pileup-crew.mjs';
import { PENDING_TAUNT } from '../tools/voices.mjs';

const MPH = 1 / 2.23694;

test('the toggle: friendly by default, flips per press, nothing Solo, debounced, reset to friendly', () => {
  const t = new Taunt();
  assert.equal(t.mode, 'friendly');
  assert.equal(t.press(1, 0), null, 'Solo: nothing');
  assert.equal(t.mode, 'friendly');
  assert.equal(t.press(1, 2), 'race');
  assert.equal(t.press(1 + TAUNT_DEBOUNCE / 2, 2), null, 'a bounce is not a second press');
  assert.equal(t.mode, 'race');
  assert.equal(t.press(1 + TAUNT_DEBOUNCE + 0.01, 1), 'friendly');
  assert.equal(t.press(3, 1), 'race');
  t.reset();
  assert.equal(t.mode, 'friendly', 'a new ride is friendly');
  const b = new Buddy(0);
  assert.equal(b.mode, 'friendly');
  assert.equal(b.race, 0);
});

/** Autopilot player at `mph`, two friends with their planned falls, from `start` for `secs`; `mode(t)` sets the mode. */
function ride({ start, mph, secs, mode = () => 'friendly', from = 10 }) {
  const w = crew({ start, falls: true, speed: mph * MPH });
  const m = { n: 0, ahead: 0, abs: 0, gap: 0, over: -Infinity, vmax: 0, trace: [] };
  w.run(secs, (t) => {
    for (const b of w.buddies) b.mode = mode(t);
    if (t < from) return;
    for (const b of w.buddies) {
      m.trace.push(b.sim.x, b.sim.z, b.sim.v);
      if (b.state === 'down') continue;
      m.n++;
      if (b.gap >= 0) m.ahead++;
      m.abs += Math.abs(b.gap);
      m.gap += b.gap;
      if (b.sim.grounded) m.over = Math.max(m.over, Math.abs(b.sim.v) - b.sim.noseV);
      m.vmax = Math.max(m.vmax, Math.abs(b.sim.v));
    }
  });
  return { ahead: m.ahead / m.n, abs: m.abs / m.n, gap: m.gap / m.n, over: m.over, vmax: m.vmax, trace: m.trace, w };
}

test('race mode: closer to the player and in front more of the time than friendly (13 and 20 mph)', () => {
  for (const mph of [13, 20]) {
    for (const start of [420, 12100]) {
      const f = ride({ start, mph, secs: 90 });
      const r = ride({ start, mph, secs: 90, mode: () => 'race' });
      assert.ok(r.abs < f.abs, `${mph} mph from z ${start}: mean |gap| race ${r.abs.toFixed(1)} m < friendly ${f.abs.toFixed(1)} m`);
      assert.ok(r.ahead >= f.ahead - 0.02, `${mph} mph from z ${start}: ahead race ${(r.ahead * 100).toFixed(0)}% >= friendly ${(f.ahead * 100).toFixed(0)}%`);
      assert.ok(r.ahead > 0.75, `${mph} mph from z ${start}: racing friends lead ${(r.ahead * 100).toFixed(0)}% of the time`);
      assert.ok(r.over <= 0, `never over the nosedive speed (${r.over.toFixed(2)} m/s)`);
    }
  }
});

test('race mode: a friend left far behind surges past V_MAX but never within NOSE_MARGIN of the nosedive, up or down', () => {
  // the player holds 25 mph; each friend starts 60 m behind it, so it rides flat out to get back in front
  for (const start of [420, 5200, 21000]) {
    const w = crew({ start, falls: false, speed: 25 * MPH });
    for (const b of w.buddies) {
      b.mode = 'race';
      b.thinks = false;
      b.sim.reset(trailAhead(start, -60 - 6 * b.index));
    }
    let over = -Infinity;
    let vmax = 0;
    let falls = 0;
    for (const b of w.buddies) b.sim.onCrash = ((prev) => (c, v) => (falls++, prev(c, v)))(b.sim.onCrash);
    w.run(60, () => {
      for (const b of w.buddies) {
        if (!b.sim.grounded || b.state === 'down') continue;
        over = Math.max(over, Math.abs(b.sim.v) - (b.sim.noseV - NOSE_MARGIN));
        vmax = Math.max(vmax, Math.abs(b.sim.v));
      }
    });
    assert.ok(vmax > 12.3, `from z ${start}: it does go over 27.3 mph (max ${(vmax / MPH).toFixed(1)} mph)`);
    assert.ok(vmax <= V_RACE + 0.05, `from z ${start}: never over V_RACE (${(vmax / MPH).toFixed(1)} mph)`);
    assert.ok(over <= 0.05, `from z ${start}: always NOSE_MARGIN under the nosedive speed (by ${over.toFixed(2)} m/s over)`);
    assert.equal(falls, 0, `from z ${start}: no falls`);
  }
});

test('toggling back: they ease out of the race (no sudden stop) and ride the friendly pattern again', () => {
  const OFF = 40;
  const r = ride({ start: 420, mph: 13, secs: 150, mode: (t) => (t < OFF ? 'race' : 'friendly'), from: 0 });
  for (const b of r.w.buddies) assert.equal(b.race, 0, 'eased right out');
  // no stop: over the 6 s after the toggle the friends' speed, in half-second steps, eases (a steady lean, not a brake to
  // a stand; a single physics step can jolt on a bump either way)
  const steps = r.trace.length / 6; // (x, z, v) per friend per step
  const DT = 150 / steps;
  const H = Math.round(0.5 / DT);
  let worst = 0;
  let slowest = Infinity;
  for (let i = Math.round(OFF / DT); i < Math.round((OFF + 6) / DT); i += H)
    for (let k = 0; k < 2; k++) {
      worst = Math.max(worst, -(r.trace[(i + H) * 6 + k * 3 + 2] - r.trace[i * 6 + k * 3 + 2]) / (H * DT));
      slowest = Math.min(slowest, r.trace[i * 6 + k * 3 + 2]);
    }
  assert.ok(worst < 3, `slows by at most ${worst.toFixed(2)} m/s^2 after the toggle`);
  assert.ok(slowest > 4, `and keeps rolling (${slowest.toFixed(2)} m/s at the least)`);
  // and friendly again: at 13 mph they ride their own pace well ahead (race: a few metres) by the end
  const f = ride({ start: 420, mph: 13, secs: 150, from: 100 });
  const late = ride({ start: 420, mph: 13, secs: 150, mode: (t) => (t < OFF ? 'race' : 'friendly'), from: 100 });
  const race = ride({ start: 420, mph: 13, secs: 150, mode: () => 'race', from: 100 });
  assert.ok(late.gap > race.gap + 10, `after toggling back the mean gap (${late.gap.toFixed(1)} m) is the friendly one (${f.gap.toFixed(1)}), not the race's (${race.gap.toFixed(1)})`);
});

test('no planned falls while racing, and none saved up for the moment it ends or the player passes', () => {
  for (const passAt of [null, 120]) {
    const w = crew({ start: 420, falls: true, speed: 13 * MPH });
    const falls = [];
    w.buddies.forEach((b) => (b.sim.onCrash = ((prev) => (c, v) => (falls.push(w.time), prev(c, v)))(b.sim.onCrash)));
    let reset = false;
    w.run(260, (t) => {
      for (const b of w.buddies) b.mode = t < 240 ? 'race' : 'friendly';
      if (passAt != null && !reset && t > passAt) {
        // the player gets by: a friend put 3 m behind
        reset = true;
        const b = w.buddies[0];
        b.sim.reset(trailAhead(nearest(w.player), -3));
      }
    });
    const racing = falls.filter((t) => t < 240);
    const after = falls.filter((t) => t >= 240 && t < 252);
    assert.deepEqual(racing, [], `no falls while racing (pass at ${passAt})`);
    assert.deepEqual(after, [], `none in the 12 s after it ends (pass at ${passAt})`);
  }
});

const nearest = (sim) => nearestTrail(sim.x, sim.z, {}).s;

test('re-passing: a racing friend put just behind the player at 20 mph is back in front at once, on the tread, no fall', () => {
  // a straight stretch, and the run into a bend (found by curvature)
  // (nothing that slows anybody for 300 m: no steep drop, ruts or slow area, and the player's speed held)
  const clear = (s) => {
    for (let k = 0; k <= 300; k += 5) {
      const q = trailAhead(s, k);
      if (Math.min(steepSpeed(q), rutSpeed(q), slowSpeed(q)) < Infinity || bendSpeed(q) < 9.5) return false;
    }
    return true;
  };
  let straight = 2000;
  while (!(clear(straight) && trailCurvature(trailAhead(straight, 90)) < 1 / 60)) straight += 20;
  let bend = straight;
  while (!(clear(bend) && trailCurvature(trailAhead(bend, 90)) > 1 / 40)) bend += 20;
  for (const start of [straight, bend]) {
    const w = crew({ start, falls: false, speed: 20 * MPH });
    for (const b of w.buddies) b.mode = 'race';
    w.run(6);
    const b = w.buddies[0];
    b.sim.reset(trailAhead(nearest(w.player), -4));
    b.sim.v = w.player.v;
    let back = null;
    let wide = 0;
    let falls = 0;
    b.sim.onCrash = ((prev) => (c, v) => (falls++, prev(c, v)))(b.sim.onCrash);
    const t0 = w.time;
    w.run(12, (t) => {
      if (back == null && b.gap > 0 && b.state === 'lead') back = t - t0;
      wide = Math.max(wide, Math.abs(nearestTrail(b.sim.x, b.sim.z, {}).d));
    });
    assert.ok(back != null && back < 8, `from z ${start} (bend ${bend}): in front again after ${back?.toFixed(1)} s (friendly waits FOLLOW_GRACE 10 s first)`);
    assert.equal(falls, 0, `from z ${start}: no fall`);
    assert.ok(wide < 1.6, `from z ${start}: at most ${wide.toFixed(2)} m off the centre line`);
  }
});

test('race mode pauses while the player is down or held (the ambulance) and resumes after', () => {
  const w = crew({ start: 420, falls: false, speed: 15 * MPH, getUp: 6 });
  for (const b of w.buddies) b.mode = 'race';
  w.run(8);
  assert.ok(w.buddies.every((b) => b.race === 1));
  w.player.crash('rock');
  w.run(4);
  assert.ok(w.buddies.every((b) => b.race === 0 && b.mode === 'race'), 'paused while the player is down');
  assert.ok(w.buddies.some((b) => b.state === 'return'), 'and they come back to check');
  w.run(8);
  assert.ok(w.buddies.every((b) => b.race === 1), 'racing again once the player is up');
  for (const b of w.buddies) b.raceHold = true;
  w.run(3);
  assert.ok(w.buddies.every((b) => b.race === 0), 'held: friendly');
});

test('deterministic, and nothing random but the seeded streams in a race', () => {
  const real = Math.random;
  Math.random = () => {
    throw new Error('Math.random in the sim path');
  };
  try {
    const a = ride({ start: 8200, mph: 20, secs: 40, mode: () => 'race' });
    const b = ride({ start: 8200, mph: 20, secs: 40, mode: () => 'race' });
    assert.deepEqual(a.trace, b.trace);
  } finally {
    Math.random = real;
  }
  assert.ok(!/Math\.random/.test(readFileSync(new URL('../src/rider/buddy.js', import.meta.url), 'utf8')));
});

// --- what is said
const DT = 1 / 60;
const state = (over = {}) => ({ riding: true, player: 'rootbeer', friends: ['howlau', 'gent'], dist: [6, 9], down: [false, false], ...over });
function run(ch, secs, s = state(), out = []) {
  for (let t = 0; t < secs; t += DT) {
    const line = ch.update(DT, s);
    if (line) out.push({ ...line, at: ch.now });
  }
  return out;
}
/** A bank with the taunt lines recorded (as PENDING_TAUNT will be), and one ordinary chat line. */
function bank(withTaunts) {
  const b = {};
  for (const [c, ev] of Object.entries(PENDING_TAUNT)) {
    b[c] = { start: [{ t: 0, d: 1, text: 'hi' }] };
    if (withTaunts) for (const [e, lines] of Object.entries(ev)) b[c][e] = lines.map((text, i) => ({ t: i, d: 1.1, text }));
  }
  return b;
}

test('unrecorded: a taunt is silent and changes nothing (no subtitle, nothing queued, nothing drawn)', () => {
  const ch = new Chatter(bank(false), 9);
  run(ch, 1);
  const before = JSON.stringify({ q: ch.queue, busy: ch.busyUntil, quiet: ch.quietFrom, hot: ch.hotUntil, cut: ch.songCut, convo: ch.convo });
  const draw = ch.rng.toString();
  let drawn = 0;
  const rng = ch.rng;
  ch.rng = () => (drawn++, rng());
  ch.event({ type: 'taunt', on: true });
  ch.event({ type: 'taunt', on: false });
  assert.equal(drawn, 0);
  assert.equal(JSON.stringify({ q: ch.queue, busy: ch.busyUntil, quiet: ch.quietFrom, hot: ch.hotUntil, cut: ch.songCut, convo: ch.convo }), before);
  assert.ok(draw);
  assert.deepEqual(run(ch, 6).filter((l) => TAUNT_EVENTS.includes(l.event)), []);
});

test('recorded: the player says the taunt, then each friend answers, one at a time', () => {
  for (const on of [true, false]) {
    const ch = new Chatter(bank(true), 4);
    run(ch, 9); // (past the start line)
    ch.event({ type: 'taunt', on });
    const said = run(ch, 8).filter((l) => TAUNT_EVENTS.includes(l.event));
    assert.deepEqual(
      said.map((l) => [l.who, l.event]),
      [['player', on ? 'tauntOn' : 'tauntOff'], [0, on ? 'tauntOnReply' : 'tauntOffReply'], [1, on ? 'tauntOnReply' : 'tauntOffReply']],
    );
    for (let i = 1; i < said.length; i++) assert.ok(said[i].at >= said[i - 1].at + said[i - 1].d, 'one speaker at a time');
    assert.ok(said.every((l) => l.text), 'with subtitles');
    assert.ok(PENDING_TAUNT.rootbeer[on ? 'tauntOn' : 'tauntOff'].includes(said[0].text));
  }
  // Solo (main.js raises nothing then; even if it did): only the player's line
  const ch = new Chatter(bank(true), 4);
  const solo = state({ friends: [], dist: [], down: [] });
  run(ch, 1, solo);
  ch.event({ type: 'taunt', on: true });
  assert.deepEqual(run(ch, 6, solo).map((l) => l.event).filter((e) => TAUNT_EVENTS.includes(e)), ['tauntOn']);
});

test('the taunt lines: every rider, every event, at least three short variants', () => {
  for (const c of ['rootbeer', 'howlau', 'gent', 'michelle', 'bolt', 'ranger', 'pixie', 'trooper', 'mannequin']) {
    for (const e of TAUNT_EVENTS) {
      const list = PENDING_TAUNT[c] && PENDING_TAUNT[c][e];
      assert.ok(Array.isArray(list) && list.length >= 3, `${c} ${e}`);
      for (const l of list) assert.ok(l.split(' ').length <= 10 && !/you two/i.test(l), `${c} ${e}: "${l}"`);
    }
  }
});
