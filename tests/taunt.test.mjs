// The taunt (docs/features/taunt.md). The owner: "And I want a way to taunt the friends. L1 on the controller should give
// them a verbal taunt and then they will ride more aggressively and it will feel more like a race. Press it again to
// verbally move back to a friendly pattern." Headless: the toggle (buddy.js Taunt), how friends ride in race mode
// (buddy.js), and what is said (chatter.js) with a bank without the lines (a toggle is silent) and with them (and the shipped voices.json has them).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { Buddy, NOSE_MARGIN, RACE_AWAY, RACE_BOULDER, V_PAST, RACE_BURST, RACE_DEFEND, RACE_LOST, RACE_PACE, RACE_REST, REJOIN_BACK, RIDER_SPACE, Taunt, TAUNT_DEBOUNCE, V_MAX, V_RACE } from '../src/rider/buddy.js';
import { BoardSim, REDWOOD_MAX, trailSpeed } from '../src/rider/physics.js';
import { autopilotSteer, autopilotThrottle, DT as DT_STEP } from './helpers.mjs';
import { Chatter, TAUNT_EVENTS } from '../src/chatter.js';
import { nearestTrail, onDeck, trailAhead, trailGrandHills, trailLength, trailLongSteeps, trailRutSections } from '../src/world/land.js';
import { trailBoulders, trailFords, trailSplits } from '../src/world/slowplan.js';
import { V_BOULDER, V_FORD, V_RUT } from '../src/rider/physics.js';
import { crew } from './pileup-crew.mjs';
import { TAUNT_LINES } from '../tools/voices.mjs';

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

// --- racing, not pace-matching. The owner (2026-12-03): "They just seem to match my speed. We were going 20 together and then I
// floored it and they just stayed right in front of me at the same distance. They need some racing logic if we can." Then, of
// flat out: "The race a little to hard now. They seem to just go at max speed now. it is better, but I could not catch them at all."
/** The player flat out in Redwood, as a good player rides it: full lean under the cap (vCap: it holds 24.0 mph), easing only for the bends (trailSpeed). */
function floored(w) {
  w.player.vCap = REDWOOD_MAX;
  w.input = () => ({ thr: autopilotThrottle(w.player, 1), steer: autopilotSteer(w.player) });
}
/** The player holds 20 mph for 20 s, then floors it (`then` 25) or keeps 20; the friends in `mode`. Samples at 4, 20, 44, 60 s. */
function floorIt(mode, then, start = 420) {
  const w = crew({ start, falls: false, speed: 20 * MPH });
  w.player.vCap = REDWOOD_MAX; // (a Redwood player throughout, as in that report: the racing pace is keyed on the player's board, buddy.js RACE_PACE_OPEN)
  for (const b of w.buddies) b.mode = mode;
  const at = {};
  const pos = [];
  let falls = 0;
  for (const b of w.buddies) b.sim.onCrash = ((prev) => (c, v) => (falls++, prev(c, v)))(b.sim.onCrash);
  let near = Infinity; // the step a friend was first within RACE_DEFEND of the player (a burst may go off)
  const trace = [];
  const each = () => {
    trace.push(w.buddies.map((b) => [b.sim.x, b.sim.z, b.sim.v]));
    if (near === Infinity && w.time > 6 && w.buddies.some((b) => Math.abs(b.gap) < RACE_DEFEND)) near = trace.length;
  };
  for (const T of [4, 20, 44, 60]) {
    w.run(T - w.time, each);
    if (T === 20 && then === 25) floored(w);
    at[T] = { pv: w.player.v / MPH, gap: w.buddies.map((b) => b.gap), v: w.buddies.map((b) => b.sim.v / MPH) };
    pos.push(w.buddies.map((b) => [b.sim.x, b.sim.z, b.sim.v]));
  }
  return { at, pos, falls, w, trace, near };
}

test('the report: 20 mph together, then floored. Friendly holds its few metres; a racing friend rides its own pace and is caught', () => {
  const f = floorIt('friendly', 25);
  const r = floorIt('race', 25);
  assert.ok(f.at[20].pv > 18 && f.at[20].pv < 21 && f.at[44].pv > f.at[20].pv + 2, `the player: ${f.at[20].pv.toFixed(1)} then ${f.at[44].pv.toFixed(1)} mph`);
  // friendly, as it was: a few metres in front at 20 and still a few metres in front flat out (the pace-matching reported)
  // (flat out at 24 mph a friendly friend may have eased off to let them by: within a few metres either side)
  for (const g of f.at[20].gap) assert.ok(g > 1.5 && g < 9, `friendly at 20 s: ${g.toFixed(1)} m in front`);
  for (const g of f.at[44].gap) assert.ok(Math.abs(g) < 9, `friendly at 44 s: ${g.toFixed(1)} m`);
  // racing: nothing like that. Faster than a 20 mph player, so up the trail by 20 s ...
  for (const g of r.at[20].gap) assert.ok(g > 20, `racing, 20 s at 20 mph: ${g.toFixed(0)} m in front (friendly ${f.at[20].gap.map((x) => x.toFixed(1))})`);
  // ... but not flat out (its own pace, RACE_PACE), and floored the player reels them in
  for (const v of r.at[4].v) assert.ok(v < RACE_PACE[1] / MPH + 0.5, `at ${v.toFixed(1)} mph at 4 s, not flat out`);
  for (let i = 0; i < 2; i++) assert.ok(r.at[60].gap[i] < r.at[20].gap[i] - 10, `floored from 20 s: ${r.at[20].gap[i].toFixed(0)} m then ${r.at[44].gap[i].toFixed(0)} at 44 s, ${r.at[60].gap[i].toFixed(0)} at 60 s`);
  assert.equal(r.falls + f.falls, 0);
});

test('no rubber band: a racing friend in front rides the same to the last bit whether the player holds 20 or floors it, till the player is close', () => {
  // (no player's speed in its target, buddy.js "race mode": only a burst (within RACE_DEFEND), coming by, single file and
  // RACE_AWAY read the player, and none of those is in play until the floored player gets within RACE_DEFEND)
  const held = floorIt('race', 20);
  const fl = floorIt('race', 25);
  assert.ok(fl.at[44].pv > held.at[44].pv + 2, 'the two players do ride differently');
  const n = Math.min(fl.near, held.near) - 1;
  assert.ok(n * DT_STEP > 30, `the floored player is close only after ${(n * DT_STEP).toFixed(1)} s`);
  assert.deepEqual(fl.trace.slice(0, n), held.trace.slice(0, n), 'and till then the friends ride exactly the same');
  for (let i = 0; i < 2; i++) assert.ok(fl.at[44].gap[i] < held.at[44].gap[i] - 25, `gap ${fl.at[44].gap[i].toFixed(0)} m floored, ${held.at[44].gap[i].toFixed(0)} m holding 20`);
  // friendly is the opposite: the friends' ride follows the player's
  assert.notDeepEqual(floorIt('friendly', 20).pos[2], floorIt('friendly', 25).pos[2]);
});

/** A racing friend set `ahead` m in front of a player at `mph` (25: floored in Redwood) from `start`; gaps every 10 s and the bursts. */
function chase({ start, mph, ahead = 35, secs = 60, redwood = false }) {
  const w = crew({ start, falls: false, speed: mph * MPH });
  if (mph >= 25) floored(w);
  else if (redwood) w.player.vCap = REDWOOD_MAX; // (a Redwood board below its cap: the racing pace is keyed on the player's board, buddy.js RACE_PACE_OPEN)
  for (const b of w.buddies) {
    b.mode = 'race';
    b.sim.reset(trailAhead(start, ahead + 4 * b.index));
  }
  const m = { gaps: [], min: [Infinity, Infinity], bursts: 0, vBurst: 0, vCalm: 0, over: -Infinity, falls: 0, w };
  let last = 0;
  w.run(secs, (t) => {
    for (const [i, b] of w.buddies.entries()) {
      if (t > 3) m.min[i] = Math.min(m.min[i], b.gap);
      if (b.burst === RACE_BURST) m.bursts++;
      const v = Math.abs(b.sim.v);
      if (b.burst > 0) m.vBurst = Math.max(m.vBurst, v);
      else if (b.race >= 1 && b.burstRest < RACE_REST - 3) m.vCalm = Math.max(m.vCalm, v); // (3 s after a burst: easing back down)
      if (b.sim.grounded) m.over = Math.max(m.over, v - (b.sim.noseV - NOSE_MARGIN));
    }
    if (t >= last + 10) {
      last += 10;
      m.gaps.push(w.buddies.map((b) => b.gap));
    }
  });
  m.falls = w.falls.friends + w.falls.player;
  m.txt = `from z ${start} at ${mph} mph: ` + m.gaps.map((g) => g.map((x) => x.toFixed(0)).join('/')).join(' ');
  return m;
}

test('catchable: a player flat out in Redwood closes a 35 m gap on a racing friend, which bursts to defend and then settles', () => {
  // (open trail; on twisty, slow stretches (z 1500, 5200) the gap in metres holds longer: both are held by the same hairpins)
  let caught = 0;
  let bursts = 0;
  for (const start of [420, 3000, 7000, 9000, 17000]) {
    const m = chase({ start, mph: 25 });
    if (m.min.some((g) => g < RACE_DEFEND)) caught++;
    for (let i = 0; i < 2; i++) assert.ok(m.min[i] < 35 + 4 * i - 10, `closing: ${m.min[i].toFixed(0)} m at the nearest (${m.txt})`);
    bursts += m.bursts;
    assert.equal(m.falls, 0, `nobody down (${m.txt})`);
    assert.ok(m.vCalm <= V_MAX + 0.15, `V_MAX outside a burst (${(m.vCalm / MPH).toFixed(1)} mph)`);
    assert.ok(m.vBurst <= V_RACE + 0.05, `V_RACE in one (${(m.vBurst / MPH).toFixed(1)} mph)`);
    assert.ok(m.over <= 0.05, `always NOSE_MARGIN under the nosedive speed (by ${m.over.toFixed(2)} m/s over)`);
  }
  assert.ok(caught >= 4, `within RACE_DEFEND in 60 s from ${caught} of 5 starts`);
  assert.ok(bursts >= 3, `and they defended (${bursts} bursts)`);
});

test('a 20 mph player does not catch a racing friend: the gap grows, modestly (Redwood); against Skyline, faster (RACE_PACE_OPEN)', () => {
  for (const [start, redwood] of [[3000, true], [17000, true], [3000, false], [17000, false]]) {
    const m = chase({ start, mph: 20, redwood });
    for (let i = 0; i < 2; i++) {
      const g = m.gaps[m.gaps.length - 1][i];
      // (up to 140 m more: racing is all out through the slow places now, 2026-12-05, so from z 3000 the steep drop at z 3253
      // is ridden at 19 mph, not rolled at 7 as the autopilot player does: 156 m; it was 120 before)
      // (a Skyline player's racing friends ride 25.5 to 28.4 mph, 2026-12-08: 229 m from z 3000; still short of RACE_AWAY's sitting up)
      if (redwood) assert.ok(g > 35 + 4 * i + 20 && g < 35 + 4 * i + 140, `Redwood: ${g.toFixed(0)} m at 60 s (${m.txt})`);
      else assert.ok(g > 35 + 4 * i + 60 && g < RACE_AWAY[1], `Skyline: ${g.toFixed(0)} m at 60 s (${m.txt})`);
    }
    assert.equal(m.bursts, 0, 'nothing to defend');
    assert.equal(m.falls, 0);
  }
});

test('racing friends behind a 20 mph player gain on them, come by and pull away', () => {
  // (open trail. From z 420 they meet the flow section (z 522 to 774) as they close: its 1.4 m walls leave no room to pass
  // beside the tread (roomToPass), so they ride behind through it)
  for (const start of [3000, 17000]) {
    const w = crew({ start, falls: false, speed: 20 * MPH });
    for (const b of w.buddies) {
      b.mode = 'race';
      b.sim.reset(trailAhead(start, -30 - 4 * b.index));
    }
    let apart = Infinity;
    const gaps = [];
    let last = 0;
    w.run(48, (t) => {
      for (const b of w.buddies) apart = Math.min(apart, Math.hypot(b.sim.x - w.player.x, b.sim.z - w.player.z));
      if (t >= last + 8) {
        last += 8;
        gaps.push(w.buddies.map((b) => b.gap));
      }
    });
    const txt = `from z ${start}: ` + gaps.map((g) => g.map((x) => x.toFixed(0)).join('/')).join(' ');
    for (let i = 0; i < 2; i++) {
      assert.ok(gaps[0][i] > -30 - 4 * i + 5, `gaining (${txt})`);
      assert.ok(gaps[gaps.length - 1][i] > 20, `in front and pulling away by 48 s (${txt})`);
    }
    assert.ok(apart > RIDER_SPACE - 0.25, `never through the player on the way by (${apart.toFixed(2)} m at the nearest)`);
    assert.equal(w.falls.friends + w.falls.player + w.hits.length, 0, 'nobody down');
  }
});

test('the long race: from 35 m back a floored player gets by in most rides, and leads only some of the time (ebb and flow)', () => {
  let by = 0;
  let lead = 0;
  let n = 0;
  for (const start of [420, 3000, 9000]) {
    const m = chase({ start, mph: 25, secs: 150 });
    if (m.min.some((g) => g < 0)) by++;
    lead += m.gaps.flat().filter((g) => g < 0).length;
    n += m.gaps.flat().length;
    assert.equal(m.falls, 0, m.txt);
  }
  assert.ok(by >= 2, `the player got by in ${by} of 3`);
  assert.ok(lead / n > 0.05 && lead / n < 0.75, `and was in front ${((100 * lead) / n).toFixed(0)}% of the samples`);
});

test('racing friends never wait and are never handed the front: far ahead they sit up out of sight, left far behind they stay behind', () => {
  // a player who stands still: the friends ride off, sit up between RACE_AWAY's two distances, and are never put back in front
  const w = crew({ start: 420, falls: false, speed: 0 });
  for (const b of w.buddies) b.mode = 'race';
  let back = 0;
  const prev = [0, 0];
  let far = 0;
  w.run(75, () => {
    w.buddies.forEach((b, i) => {
      back = Math.max(back, prev[i] - b.gap);
      prev[i] = b.gap;
      far = Math.max(far, b.gap);
    });
  });
  assert.ok(far > RACE_AWAY[0] && far < RACE_AWAY[1] + 5, `rode ${far.toFixed(0)} m off`);
  assert.ok(back < 1, `and was never brought back (${back.toFixed(1)} m at the most in a step)`);
  assert.ok(w.buddies.every((b) => b.state !== 'wait'), 'not pulled over waiting');
  // left further behind than the world keeps a friend: put RACE_LOST back, still chasing (friendly: REJOIN_BACK back, never in front: friendstop.test.mjs)
  for (const mode of ['race', 'friendly']) {
    const c = crew({ start: 3000, falls: false, speed: 20 * MPH });
    for (const b of c.buddies) {
      b.mode = mode;
      b.sim.reset(trailAhead(3000, -480));
    }
    c.run(0.5);
    for (const b of c.buddies) {
      if (mode === 'race') assert.ok(b.gap < -RACE_LOST + 15 && b.gap > -RACE_LOST - 15, `racing: ${b.gap.toFixed(0)} m, behind`);
      else assert.ok(b.gap < -REJOIN_BACK + 15 && b.gap > -REJOIN_BACK - 15, `friendly: ${b.gap.toFixed(0)} m, behind out of sight (REJOIN_BACK; it was put in front, stopped: tests/friendstop.test.mjs)`);
    }
  }
});

test('on their own, racing friends stay on the tread: bridges in a bend, a brush run, a pump track, nobody down', () => {
  // (they used to ride at the player's speed. Flat out, physics.js bendSpeed alone let them run wide off a bridge's side and into
  // a brush run's bushes: buddy.js raceBend, spanHold)
  for (const [start, secs] of [[12400, 14], [3040, 14], [6220, 14], [21500, 40], [24900, 20]]) {
    const w = crew({ start, falls: false, speed: 12 * MPH });
    for (const b of w.buddies) b.mode = 'race';
    let deck = 0;
    let over = -Infinity;
    const nt = {};
    w.run(secs, () => {
      for (const b of w.buddies) {
        if (onDeck(b.sim.x, b.sim.z)) deck = Math.max(deck, Math.abs(nearestTrail(b.sim.x, b.sim.z, nt).d));
        if (b.sim.grounded) over = Math.max(over, Math.abs(b.sim.v) - (b.sim.noseV - NOSE_MARGIN));
      }
    });
    assert.equal(w.falls.friends, 0, `from z ${start}: no friend falls`);
    assert.ok(deck < 1, `from z ${start}: ${deck.toFixed(2)} m off the middle of a bridge at the most (its edge is at 1.25)`);
    assert.ok(over <= 0.05, `from z ${start}: under the nosedive speed by NOSE_MARGIN`);
    assert.ok(w.buddies.every((b) => b.gap > 30), `from z ${start}: and they left a 12 mph player (${w.buddies.map((b) => b.gap.toFixed(0))} m)`);
  }
});

// The owner (2026-12-04): "I am riding with Michelle and Pixie and they are not keeping up with me at all.  Even if I taunt them
// they can't catch up." Behind the player a racing friend rode RACE_CHASE (25.5 mph): a player at 27 was gone. Its pace now rises
// with how far back it is (RACE_BACK, then V_FAR), never with the player's speed. Before: 28 to 43 m behind at a minute, not closing.
test('taunted, a fast player does not lose them: behind a player flat out in Skyline both racing friends hold within 15 m', () => {
  for (const start of [3300, 6100, 14200]) {
    const w = crew({ start, falls: false, speed: 29.5 * MPH });
    for (const b of w.buddies) b.mode = 'race';
    w.run(60);
    for (const b of w.buddies) assert.ok(b.gap > -18, `from z ${start}: ${b.gap.toFixed(0)} m at 60 s`);
    w.run(30);
    for (const b of w.buddies) assert.ok(b.gap > -15, `from z ${start}: ${b.gap.toFixed(0)} m at 90 s`);
    assert.equal(w.falls.friends, 0, `from z ${start}: no friend fell`);
  }
});

// The owner (2026-12-08): "in Race mode even with all the riders they are not keeping up.  I am going around 25-28 and staying out
// in front of them all." A Skyline player is uncapped: against them a racing friend in front rode RACE_PACE (22 to 25 mph) and was
// passed in seconds, and one behind rode RACE_CHASE rising over RACE_BACK, so it parked where that equalled the player's speed,
// 8 to 11 m back, for minutes. Now (keyed on the player's board, never their speed) RACE_PACE_OPEN in front, all its board has
// behind, and ASSIST makes up all but RACE_SETTLE (docs/features/taunt.md "Keeping up with Skyline").
/** A Skyline player who really holds `mph` where the trail allows (trailSpeed): `cruise` alone settles 2 to 3 mph short. */
function steady(w, mph) {
  const target = mph * MPH;
  let i = 0;
  const nt = {};
  w.input = () => {
    const p = w.player;
    const e = Math.min(target, trailSpeed(nearestTrail(p.x, p.z, nt).s)) - p.v;
    i = Math.max(-0.4, Math.min(0.6, i + e * 0.02));
    return { thr: Math.max(-1, Math.min(1, e * 0.9 + i)), steer: autopilotSteer(p) };
  };
}
/** One racing friend and a steady Skyline player at `mph` from `start` for `secs`, the friend `behind` m back (0: placed in front as ever). */
function skyline({ start, mph, secs = 120, behind = 0 }) {
  const w = crew({ start, friends: 1, falls: false, speed: mph * MPH });
  steady(w, mph);
  const b = w.buddies[0];
  b.mode = 'race';
  if (behind) b.sim.reset(trailAhead(start, -behind));
  const p0 = nearestTrail(w.player.x, w.player.z, {}).s;
  const f0 = nearestTrail(b.sim.x, b.sim.z, {}).s;
  const m = { front: 0, n: 0, near: null, min: Infinity };
  w.run(secs, (t) => {
    m.n++;
    if (b.gap > 0) m.front++;
    if (t > 20) m.min = Math.min(m.min, b.gap);
    if (m.near === null && b.gap > -5) m.near = t;
  });
  const avg = (s0, sim) => trailLength(s0, nearestTrail(sim.x, sim.z, {}).s) / secs / MPH;
  Object.assign(m, { pv: avg(p0, w.player), fv: avg(f0, b.sim), gap: b.gap, falls: w.falls.friends + w.falls.player, front: m.front / m.n });
  m.txt = `z ${start} at ${mph} mph: player ${m.pv.toFixed(1)}, friend ${m.fv.toFixed(1)} mph, in front ${(100 * m.front).toFixed(0)}%, gap ${m.gap.toFixed(0)} m, within 5 m at ${m.near === null ? '-' : m.near.toFixed(0)} s`;
  return m;
}
test('keeping up with Skyline: racing friends match a 26.5 mph player and get in front, close 30 m, and hold a 28 mph one', () => {
  for (const start of [420, 3000]) {
    // level (a friend placed in front as ever): as fast as the player over 2 minutes, and in front a good part of it
    const a = skyline({ start, mph: 26.5 });
    assert.ok(a.fv > a.pv - 0.3, `as fast: ${a.txt}`);
    assert.ok(a.front > 0.3, `in front part of the time: ${a.txt}`);
    assert.ok(a.min > -8, `never parked behind: ${a.txt}`);
    // 30 m back: caught up (before: never, it parked 9 m back)
    const b = skyline({ start, mph: 26.5, behind: 30, secs: 90 });
    assert.ok(b.near !== null && b.near < 75, `30 m back, caught: ${b.txt}`);
    // a player at a full 28: about even, not gone (and not run away from either)
    const c = skyline({ start, mph: 28 });
    assert.ok(c.gap > -8 && c.gap < 60, `at 28 mph about even: ${c.txt}`);
    assert.ok(c.fv > c.pv - 0.5, `at 28 mph as fast: ${c.txt}`);
    assert.equal(a.falls + b.falls + c.falls, 0, 'nobody down');
  }
});

// Friendly is not touched by any of it: these rides (autopilot player, two friends, planned falls on, the mode never toggled)
// were hashed at the commit BEFORE racing changed (575933e) and must stay bit for bit. A hash that moves means friendly
// (z 8200 re-pinned 2026-12-03: it rides over the wave at s 8564, whose humps are now 4.8 m apart; the other four did not move.)
// riding changed: if that was meant, re-make the table from this loop; if not, find what leaked.
// (2026-12-10: the three past z 7026 re-pinned when hill 13 took the owner's numbers and everything past it lies 23.017 m lower:
// the same rides to float rounding (x, z within 1 mm, v 3 cm/s at z 12100 and 21000); at 8200 that rounding tips a friend's ponder
// a step earlier, so the trace drifts up to 0.65 m and 1 m/s. Before: ba8efbe4d265d56a, 870002b11ce3174c, f5cd6f1a8e47d002)
const FRIENDLY = [
  [420, 20, 60, '1e10d0c8a3ea4ad7'], // (re-pinned 2026-12-10, meant: this ride climbs the first mountain (s0 1040), whose legs now bend and swell ("Mountain legs", land.js). Before: 4e7d77f89cdc0034)
  [8200, 20, 130, '3454c935906e3f20'], // (re-pinned 2026-12-12: this ride passes the camp's side trail's second fork at 8710, its mouth and edge boulders new to the world there; with the destinations' trails taken out it is d5a1689373783c23 as before. Re-pinned 2026-12-04, meant: in this ride a friend falls and CHASES, and a friendly chase now takes the bends ahead at RACE_GRIP and a short bridge down its middle, and may ride to its board's ceiling: buddy.js _chaseSpeed, topSpeed. The other four have no chase over 27 mph or near a bend's limit and did not move)
  [12100, 13, 60, 'a020b30d95dff666'],
  [5200, 25, 45, '064400be2cfe9509'],
  [21000, 8, 45, '4a2cfd137e41b6a9'], // (re-pinned 2026-12-12: passes the bear's side trail's second fork at 21050; 013bbe5563055e24 with the destinations' trails taken out)
];
test('friendly mode rides bit for bit as before the racing logic (five hashed rides)', () => {
  for (const [start, mph, secs, want] of FRIENDLY) {
    const w = crew({ start, falls: true, speed: mph * MPH });
    const h = createHash('sha256');
    const row = new Float64Array(8);
    w.run(secs, () => {
      w.buddies.forEach((b, i) => {
        row[i * 4] = b.sim.x;
        row[i * 4 + 1] = b.sim.z;
        row[i * 4 + 2] = b.sim.v;
        row[i * 4 + 3] = b.state.length + (b.ponder ? 100 : 0);
      });
      h.update(new Uint8Array(row.buffer));
    });
    assert.equal(h.digest('hex').slice(0, 16), want, `z ${start} at ${mph} mph for ${secs} s`);
  }
});

test('toggling back: they ease out of the race (no sudden stop) and ride the friendly pattern again', () => {
  // From a race at 13 mph they are a few hundred metres up the trail: friendly, that far ahead, pulls over and waits for the
  // slow poke. They ease down to it (RACE_COOL), they do not stand on the brake.
  const OFF = 40;
  const r = ride({ start: 420, mph: 13, secs: 150, mode: (t) => (t < OFF ? 'race' : 'friendly'), from: 0 });
  for (const b of r.w.buddies) assert.equal(b.race, 0, 'eased right out');
  const steps = r.trace.length / 6; // (x, z, v) per friend per step
  const DT = 150 / steps;
  const H = Math.round(0.5 / DT);
  let worst = 0;
  for (let i = Math.round(OFF / DT); i < Math.round((OFF + 8) / DT); i += H)
    for (let k = 0; k < 2; k++) worst = Math.max(worst, -(r.trace[(i + H) * 6 + k * 3 + 2] - r.trace[i * 6 + k * 3 + 2]) / (H * DT));
  assert.ok(worst < 3, `slows by at most ${worst.toFixed(2)} m/s^2 after the toggle`);
  // and friendly again: no longer off up the trail as a racing friend is from a 13 mph player
  const late = ride({ start: 420, mph: 13, secs: 150, mode: (t) => (t < OFF ? 'race' : 'friendly'), from: 100 });
  const race = ride({ start: 420, mph: 13, secs: 150, mode: () => 'race', from: 100 });
  const f = ride({ start: 420, mph: 13, secs: 150, from: 100 });
  assert.ok(late.gap < race.gap - 50, `after toggling back the mean gap (${late.gap.toFixed(1)} m) is a friendly one (${f.gap.toFixed(1)}), not the race's (${race.gap.toFixed(1)})`);
});

test('a new ride (resetTaunt: setMode friendly, fresh) leaves nothing of a race: a friend placed at a standing player waits as a fresh one does', () => {
  const S = 1200;
  const ridesOff = (raced) => {
    const player = new BoardSim([], S);
    const b = new Buddy(1, []);
    b.place(player);
    if (raced) {
      // a ride paused mid-race: racing, eased in, a burst going ...
      b.mode = 'race';
      b.race = 1;
      b.coolV = 11;
      b.burst = 2;
      b.burstRest = 3;
      b.block = 1;
      b.armed = false;
      b.calm(); // ... then Start at / a fresh ride (friends.js setMode('friendly', { fresh: true }))
      b.place(player);
      assert.equal(b.mode, 'friendly');
      assert.deepEqual([b.race, b.coolV, b.burst, b.burstRest, b.block, b.armed], [0, 0, 0, 0, 0, true]);
    }
    let vmax = 0;
    for (let i = 0; i < 6 * 120; i++) {
      b.step(1 / 120, player);
      vmax = Math.max(vmax, Math.abs(b.sim.v));
    }
    return { gap: b.gap, vmax };
  };
  const fresh = ridesOff(false);
  const after = ridesOff(true);
  assert.ok(Math.abs(after.gap - fresh.gap) < 0.5, `gap after 6 s: ${after.gap.toFixed(1)} m (fresh ${fresh.gap.toFixed(1)})`);
  assert.ok(after.vmax < fresh.vmax + 0.5, `top speed ${(after.vmax / MPH).toFixed(1)} mph (fresh ${(fresh.vmax / MPH).toFixed(1)})`);
  // a mid-ride re-place (TOO_FAR) is not a new ride: place() keeps the race
  const b = new Buddy(0, []);
  b.mode = 'race';
  b.race = 0.6;
  b.place(new BoardSim([], S));
  assert.equal(b.mode, 'race');
  assert.equal(b.race, 0.6);
});

// The owner (2026-12-10): "if we are in race mode and the rider goes down, the other racers should not stop, they should just keep
// going". Racing rides on through the player's fall and their respawn (buddy.js `racing`); friendly comes back as ever; the
// ambulance (raceHold) still pauses it.
/** A Redwood player at 20 mph, two racing (or friendly) friends; the player falls at `fallAt` s (or never) and is up `getUp` s later, as main.js respawn() (friends.restart). */
function fallRide({ mode, fallAt = 12, secs = 26, getUp = 4, start = 420, behind = null }) {
  const w = crew({ start, falls: false, speed: 20 * MPH, getUp });
  w.player.vCap = REDWOOD_MAX;
  for (const b of w.buddies) b.mode = mode;
  const log = w.buddies.map(() => ({ s: [], v: [], states: new Set(), minV: Infinity, jump: 0 }));
  let fell = false;
  let wasDown = false;
  let ups = 0;
  w.run(secs, (t) => {
    if (!fell && fallAt != null && t >= fallAt) {
      fell = true;
      if (behind != null) {
        // one friend just behind the player as they go down
        const b = w.buddies[0];
        b.sim.reset(trailAhead(nearestTrail(w.player.x, w.player.z, {}).s, -behind));
        b.sim.v = w.player.v;
      }
      w.player.crash('rock');
    }
    if (wasDown && !w.player.crashed) w.buddies.forEach((b) => b.restart(0x5eed + ups++)); // (main.js respawn(): a new start from a stop)
    wasDown = w.player.crashed;
    w.buddies.forEach((b, i) => {
      const L = log[i];
      const s = nearestTrail(b.sim.x, b.sim.z, {}).s;
      if (L.s.length && Math.abs(trailLength(L.s[L.s.length - 1], s)) > 2) L.jump++;
      L.s.push(s);
      L.v.push(Math.abs(b.sim.v));
      if (fell) {
        L.states.add(b.state);
        if (t > fallAt + 1.5) L.minV = Math.min(L.minV, Math.abs(b.sim.v)); // (after the race has had its say: never a stop)
      }
    });
  });
  return { w, log };
}

test('racing, the player going down does not stop them: they ride on through the fall and the respawn', () => {
  const fell = fallRide({ mode: 'race' });
  const none = fallRide({ mode: 'race', fallAt: null });
  const [lo] = RACE_PACE;
  fell.w.buddies.forEach((b, i) => {
    const L = fell.log[i];
    assert.ok(!L.states.has('return') && !L.states.has('wait'), `friend ${i}: never comes back or pulls over (${[...L.states]})`);
    assert.equal(b.race, 1, `friend ${i}: still racing`);
    assert.ok(L.minV > lo * 0.5, `friend ${i}: never under half its race pace through the fall (${(L.minV / MPH).toFixed(1)} mph)`);
    assert.equal(L.jump, 0, `friend ${i}: never put anywhere`);
    const a = L.s[L.s.length - 1];
    const c = none.log[i].s[none.log[i].s.length - 1];
    assert.ok(Math.abs(trailLength(c, a)) < 15, `friend ${i}: as far up the trail as with no fall (${trailLength(c, a).toFixed(1)} m)`);
    assert.ok(b.gap > 40, `friend ${i}: the player is left behind (${b.gap.toFixed(0)} m)`);
  });
});

test('racing, a friend just behind the player when they go down rides on past them (round the heap or, unseen, a pile-up)', () => {
  for (const start of [420, 4000, 12000]) {
    const r = fallRide({ mode: 'race', start, behind: 12, secs: 22 });
    const b = r.w.buddies[0];
    const L = r.log[0];
    assert.ok(!L.states.has('return'), `z ${start}: never turns back (${[...L.states]})`);
    const piled = r.w.hits.some((h) => h.who === 0);
    assert.ok(piled || b.gap > 5, `z ${start}: got by (${b.gap.toFixed(0)} m ahead) or piled in (pileup.js)`);
  }
});

test('friendly, the player going down: they come back and stop beside them, as ever', () => {
  const w = crew({ start: 420, falls: false, speed: 15 * MPH, getUp: null });
  w.player.vCap = REDWOOD_MAX;
  w.run(8);
  w.player.crash('rock');
  w.run(2);
  assert.ok(w.buddies.every((b) => b.race === 0 && b.mode === 'friendly'));
  assert.ok(w.buddies.every((b) => b.state === 'return'), 'they come back to check');
  w.run(10);
  assert.ok(w.buddies.every((b) => Math.abs(b.sim.v) < 0.5 && Math.abs(b.gap) < 6), 'and stand beside them');
});

test('race mode pauses while the ambulance has the ride (raceHold) and resumes after', () => {
  const w = crew({ start: 420, falls: false, speed: 15 * MPH, getUp: 9 });
  for (const b of w.buddies) b.mode = 'race';
  w.run(8);
  assert.ok(w.buddies.every((b) => b.race === 1));
  w.player.crash('rock');
  w.run(4);
  assert.ok(w.buddies.every((b) => b.race === 1 && b.state !== 'return'), 'the player down: still racing');
  for (const b of w.buddies) b.raceHold = true;
  w.run(3);
  assert.ok(w.buddies.every((b) => b.race === 0), 'held: friendly');
  assert.ok(w.buddies.some((b) => b.state === 'return'), 'and they come back');
  for (const b of w.buddies) b.raceHold = false;
  w.run(8);
  assert.ok(w.buddies.every((b) => b.race === 1), 'racing again once released');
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
/** A bank with the taunt lines recorded (as TAUNT_LINES will be), and one ordinary chat line. */
function bank(withTaunts) {
  const b = {};
  for (const [c, ev] of Object.entries(TAUNT_LINES)) {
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
    assert.ok(TAUNT_LINES.rootbeer[on ? 'tauntOn' : 'tauntOff'].includes(said[0].text));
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
      const list = TAUNT_LINES[c] && TAUNT_LINES[c][e];
      assert.ok(Array.isArray(list) && list.length >= 3, `${c} ${e}`);
      for (const l of list) assert.ok(l.split(' ').length <= 10 && !/you two/i.test(l), `${c} ${e}: "${l}"`);
    }
  }
});

test('the shipped voices.json has every taunt line of every rider, in recording order, inside its sprite', () => {
  const idx = JSON.parse(readFileSync(new URL('../public/assets/voices/voices.json', import.meta.url), 'utf8'));
  for (const c of Object.keys(TAUNT_LINES)) {
    for (const e of TAUNT_EVENTS) {
      const got = (idx[c].lines[e] || []).map((l) => l.text);
      assert.deepEqual(got, TAUNT_LINES[c][e], `${c} ${e}`);
      for (const l of idx[c].lines[e]) assert.ok(l.d > 0.5 && l.d < 4.5 && l.t >= 0, `${c} ${e} duration ${l.d}`);
    }
  }
});

test('racing is all out: nobody slows for a ford, a split, ruts, a long steep or a grand hill, a boulder garden only to RACE_BOULDER; nobody falls', () => {
  // (the owner, 2026-12-05: "Also, when we are in Race mode no one should stop for the steeps or anything.  It is all out.")
  // A friendly friend takes these at V_FORD, V_SPLIT, V_RUT, V_ROLL / V_HILL (5 to 12 mph). Racing, only a boulder garden keeps
  // a limit: through one at 9 m/s a friend went down on the boulders again and again (RACE_BOULDER, 13.4 mph).
  const places = [
    ['ford', trailFords(0, 31200).slice(0, 3).map((f) => f.s0), Math.max(V_FORD, 7)],
    ['split', trailSplits(0, 31200).slice(0, 3).map((z) => z.a), 7],
    ['ruts', trailRutSections(0, 31200).slice(0, 3).map((r) => r.s), Math.max(V_RUT, 7)],
    ['long steep', trailLongSteeps(0, 31200).slice(0, 2).map((d) => d.s), 7],
    ['grand hill', trailGrandHills(0, 31200).slice(0, 1).map((d) => d.s), 7],
    ['boulders', trailBoulders(0, 31200).slice(0, 3).map((z) => z.a), RACE_BOULDER - 0.6],
  ];
  assert.ok(RACE_BOULDER > V_BOULDER + 2);
  for (const [kind, list, floor] of places) {
    assert.ok(list.length > 0, kind);
    for (const at of list) {
      const w = crew({ start: trailAhead(at, -70), falls: false, speed: 11 });
      for (const b of w.buddies) {
        b.mode = 'race';
        b.race = 1;
      }
      const slowest = [Infinity, Infinity];
      const nt = {};
      w.run(30, () =>
        w.buddies.forEach((b, i) => {
          const d = trailLength(at, nearestTrail(b.sim.x, b.sim.z, nt).s);
          if (d > 0 && d < 30 && b.state !== 'down') slowest[i] = Math.min(slowest[i], b.sim.v);
        }),
      );
      assert.equal(w.falls.friends, 0, `${kind} at ${at.toFixed(0)}: a racing friend fell`);
      for (const v of slowest) assert.ok(v === Infinity || v > floor, `${kind} at ${at.toFixed(0)}: a racing friend slowed to ${(v / MPH).toFixed(1)} mph`);
      assert.ok(slowest.some((v) => v < Infinity), `${kind} at ${at.toFixed(0)}: nobody rode it`);
    }
  }
});

test('racing is all out: no creeping past a friend who is down (it rides round them at speed)', () => {
  // (friendly, a friend who sees them creeps by at V_PAST: tests/pileup.test.mjs. The player stands still well back, so the
  // race runs on and nobody else is near)
  // (on the open tread: in a narrow place, a bridge, a brush run, a boulder corridor, and where its board is not out past
  // them yet 12 m short, from z 2000 and 14000, it still creeps by at V_PAST, buddy.js _avoid)
  // (a Redwood player standing: the race pace it was measured at, RACE_PACE. Against a Skyline board (RACE_PACE_OPEN, 2026-12-08)
  // the friend from z 12000 meets the heap at 26 mph, is not out past it 12 m short, and creeps by after all: safe, as above)
  for (const start of [4000, 12000]) {
    const w = crew({ start, falls: false, speed: 0 });
    w.player.vCap = REDWOOD_MAX;
    for (const f of w.buddies) (f.mode = 'race'), (f.race = 1);
    w.run(10);
    const [a, b] = w.buddies;
    const other = a.gap < b.gap ? a : b;
    const down = other === a ? b : a;
    down.sim.reset(trailAhead(nearestTrail(other.sim.x, other.sim.z, {}).s, 40));
    down.sim.crash('rock', 0);
    down.down = 20;
    let slowest = Infinity;
    w.run(8, () => {
      if (Math.hypot(down.sim.x - other.sim.x, down.sim.z - other.sim.z) < 6) slowest = Math.min(slowest, other.sim.v);
    });
    assert.ok(slowest < Infinity, 'came by');
    assert.ok(slowest > V_PAST + 2, `racing, ${slowest.toFixed(1)} m/s past a friend who is down`);
    assert.equal(other.sim.crashed, false, 'and round them');
  }
});
