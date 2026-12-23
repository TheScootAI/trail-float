// Steep drops (land.js trailSteepDrops), and the friends who stop at the lip to think about
// them (buddy.js _ponder). The owner: "there should be some spots where the other riders come
// to a stop at and contemplate going forward because the drop is so steep. Always a fun time."
import test from 'node:test';
import assert from 'node:assert/strict';
import { BoardSim, V_ROLL, rutSpeed, slowSpeed, steepSpeed, trailSpeed } from '../src/rider/physics.js';
import { Buddy } from '../src/rider/buddy.js';
import {
  STEEP_SIGN_LEAD, STEEP_START, SIGN_OFFSET, TRAIL_HALF_WIDTH,
  cabinDistance, groundHeight, nearestTrail, signCollide, signDistance, steepAhead, surfaceHeight, trailBridges, trailCurvature, trailDrops, trailHeight,
  trailLandmarks, trailLength, trailObstacles, trailPlaces, trailSigns, trailSteepDrops, trailSteepSigns, trailX, tutorialSigns, waterAt,
} from '../src/world/land.js';
import { autopilotSteer, autopilotThrottle, cruise, DT, ride } from './helpers.mjs';

const END = 31200;
const drops = trailSteepDrops(0, END);
const key = (list) => list.map((d) => `${d.s}:${d.h.toFixed(3)}:${d.side}`).join(' ');

test('there is one every 600 to 1200 m of ordinary trail, the first soon after the tutorial signs', () => {
  assert.ok(drops.length >= 24 && drops.length <= 45, `${drops.length} steep drops in 31 km`);
  assert.ok(drops[0].s >= STEEP_START && drops[0].s < 600, `the first is at ${drops[0].s}`);
  let worst = 0;
  for (let i = 1; i < drops.length; i++) {
    const gap = drops[i].s - drops[i - 1].s;
    assert.ok(gap >= 550, `two steep drops ${gap} m apart at ${drops[i].s}`);
    worst = Math.max(worst, gap);
  }
  // (the longest gaps have a mountain or a great lake in them; and the gap after a mountain, where a third
  // of them used to be, now holds its pump track: berms.test.mjs holds the two apart. The very longest has a
  // great lake and then a Sidewinder in it)
  assert.ok(worst < 3100, `${worst} m without one`);
  for (const d of drops) assert.ok(d.h >= 1.6 && d.h <= 2.0 && d.len > 5.5 && d.len < 7.5, `drop at ${d.s}: ${d.h.toFixed(2)} m in ${d.len.toFixed(1)} m`);
});

test('the list is the same however it is asked for', () => {
  const whole = key(drops);
  for (const step of [137, 520, 1111]) {
    const parts = [];
    for (let a = Math.floor(END / step) * step; a >= 0; a -= step) parts.unshift(...trailSteepDrops(a, Math.min(a + step, END)));
    assert.equal(key(parts), whole, `in ${step} m pieces`);
  }
  for (const d of drops) {
    assert.equal(steepAhead(d.s - 30), d);
    assert.equal(steepAhead(d.s + 2), d, 'still on it down the face');
    assert.equal(steepAhead(d.s - 200), null);
    assert.equal(steepAhead(d.end + 10), null);
  }
});

test('none on a mountain, by water, on a bridge, in a cabin yard, beside a landmark or on a bend', () => {
  const bridges = trailBridges(0, END);
  for (const d of drops) {
    for (const p of trailPlaces(d.s - 600, d.s + 600)) {
      if (p.type === 'mountain') assert.ok(Math.abs(d.s - p.s0) > p.half + 50, `drop at ${d.s} is on the mountain at ${p.s0}`);
      if (p.flat) assert.ok(d.s + 48 < p.s0 - p.flat[0] - p.flat[1] || d.s - 42 > p.s0 + p.flat[0] + p.flat[1], `drop at ${d.s} is where the tread is levelled for the ${p.type} at ${p.s0.toFixed(0)}`);
    }
    for (const b of bridges) assert.ok(d.s + 48 < b.sA || d.s - 42 > b.sB, `drop at ${d.s} is at a bridge`);
    for (let s = d.s - 42; s <= d.s + 48; s += 3) {
      assert.ok(waterAt(trailX(s), s) > 20, `water ${waterAt(trailX(s), s).toFixed(0)} m from the tread at ${s} (drop at ${d.s})`);
      assert.ok(cabinDistance(trailX(s), s) > 30, `a cabin by the drop at ${d.s}`);
    }
    for (const lm of trailLandmarks(d.s - 400, d.s + 400)) assert.ok(Math.abs(lm.s - d.s) > 60, `the ${lm.type} at ${lm.s.toFixed(0)} stands by the drop at ${d.s}`);
    for (let s = d.s - 3; s <= d.s + 8; s += 1) assert.ok(trailCurvature(s) < 1 / 12, `the face of the drop at ${d.s} is on a bend`);
    // the tread has it to itself: no rocks, roots or ledges from the run-up to the bottom of the hollow
    assert.equal(trailObstacles(d.s - 40, d.s + 46).length, 0, `something lies on the tread by the drop at ${d.s}`);
    assert.equal(trailDrops(d.s - 40, d.s + 46).filter((o) => o.h > 0.05).length, 0, `a ledge by the drop at ${d.s}`);
  }
});

test('the profile: a level run-up, a lip, about 30 degrees for a few metres, a transition; never a step', () => {
  let steepest = 0;
  let gentlest = Infinity;
  for (const d of drops) {
    // a place to stand before the lip (level but for the lie of the land, which the tread follows at up to 15%)
    const before = Math.abs(trailHeight(d.s - 3.5 / d.w) - trailHeight(d.s - 0.5 / d.w));
    assert.ok(before < 0.3, `drop at ${d.s}: the run-up falls ${before.toFixed(2)} m in 3 m`);
    // the fall from the lip to the bottom of the face
    const fall = trailHeight(d.s) - trailHeight(d.end);
    assert.ok(fall > 1.2 && fall < 2.5, `drop at ${d.s} falls ${fall.toFixed(2)} m`);
    // the grade per metre of TRAIL (a metre of s is more on a diagonal), over half a metre
    let max = 0;
    for (let s = d.s; s < d.end; s += 0.1) max = Math.max(max, (trailHeight(s) - trailHeight(s + 0.5)) / trailLength(s, s + 0.5));
    assert.ok(max > Math.tan((20 * Math.PI) / 180) && max < Math.tan((36 * Math.PI) / 180), `drop at ${d.s}: steepest ${((Math.atan(max) * 180) / Math.PI).toFixed(0)} degrees`);
    steepest = Math.max(steepest, max);
    gentlest = Math.min(gentlest, max);
    // smooth all the way: no step along the trail (what a wheel rides on), sampled every 5 cm
    let prev = surfaceHeight(trailX(d.s - 45), d.s - 45);
    for (let s = d.s - 45; s < d.s + 50; s += 0.05) {
      const h = surfaceHeight(trailX(s), s);
      assert.ok(Math.abs(h - prev) < 0.045, `drop at ${d.s}: a step of ${(h - prev).toFixed(3)} m in 5 cm at ${s.toFixed(2)}`);
      prev = h;
    }
    // the gentle parts either side stay gentle (the lie of the land is in these numbers too: it climbs at 15% in places)
    for (let s = d.s - 40; s < d.s - 4; s += 1) assert.ok(Math.abs(trailHeight(s + 1) - trailHeight(s)) < 0.25, `drop at ${d.s}: the climb to it is steep at ${s}`);
    for (let s = d.end + 3; s < d.s + 46; s += 1) assert.ok(Math.abs(trailHeight(s + 1) - trailHeight(s)) < 0.25, `drop at ${d.s}: the way out is steep at ${s}`);
    // the ground is the tread across its width (no seam beside the face)
    for (const t of [1, 3, 5]) {
      const s = d.s + t / d.w;
      assert.ok(Math.abs(groundHeight(trailX(s) + 0.5, s) - trailHeight(s)) < 0.25);
    }
  }
  console.log(`  steepest face ${((Math.atan(steepest) * 180) / Math.PI).toFixed(0)} degrees, gentlest ${((Math.atan(gentlest) * 180) / Math.PI).toFixed(0)}`);
});

/** Ride at `speed` straight down the trail and over the drop; `hop` taps jump at the lip (let go 0.3 m before it: the release is the jump). */
function send(d, speed, hop = false) {
  const sim = new BoardSim([], d.s - 45);
  sim.obstacles = false;
  const r = { sim, air: 0, impact: 0, offGround: 0 };
  let pressed = null;
  sim.onLand = (impact) => {
    if (sim.z < d.s) return;
    r.air = Math.max(r.air, sim.airTime);
    r.impact = Math.max(r.impact, impact);
  };
  for (let t = 0; t < 40 && sim.z < d.end + 15 && !sim.crashed; t += DT) {
    if (hop && pressed === null && sim.z > d.s - 0.3 - sim.v * 0.08) pressed = t;
    sim.step(DT, { thr: cruise(speed)(sim), steer: autopilotSteer(sim), jump: pressed !== null && t < pressed + 0.08 });
    if (sim.z > d.s && !sim.grounded) r.offGround += DT;
  }
  return r;
}

// ("flat out" here is 11.5 m/s, 25.7 mph, where the board topped out when the drops were tuned. It now
// goes to 30 mph before the nose drops, and above 25 mph a steep drop is a gamble: see CLAUDE.md.)
test('rolled at 3 or 6 m/s the wheel stays on the ground; at 10 m/s it is a big jump that lands; flat out it still lands', () => {
  const air = [];
  const some = drops.filter((d, i) => i % 3 === 0 || d.h > 1.95); // a third of them, and all the biggest
  for (const d of some) {
    for (const speed of [3, 6]) {
      const r = send(d, speed);
      assert.equal(r.sim.crashed, false, `drop at ${d.s}, ${speed} m/s: ${r.sim.crashCause}`);
      assert.ok(r.offGround < 0.05, `drop at ${d.s}, ${speed} m/s: ${r.offGround.toFixed(2)} s off the ground`);
    }
    for (const speed of [10, 11.5]) {
      const r = send(d, speed);
      assert.equal(r.sim.crashed, false, `drop at ${d.s}, ${speed} m/s: ${r.sim.crashCause} (landing at ${r.impact.toFixed(1)} m/s)`);
      assert.ok(r.air > 0.38 && r.air < 0.75, `drop at ${d.s}, ${speed} m/s: ${r.air.toFixed(2)} s of air`);
      if (speed === 10) air.push(r.impact);
    }
  }
  // a hard landing, but not a wipe-out: CRASH_IMPACT is 6.2
  // (all but the odd one that comes down on the face itself, falling as fast as the ground does: the
  // drop at 11065, one of those that moved when the pump tracks took the gap after each mountain)
  const hard = air.filter((v) => v > 3);
  assert.ok(Math.max(...air) < 5.6 && hard.length >= air.length - 1, `landings at 10 m/s: ${Math.min(...air).toFixed(1)} to ${Math.max(...air).toFixed(1)} m/s`);
  // ... which a hop off the lip at speed turns into one, most of the time: the sign says to roll in slow
  const hopped = some.filter((d) => send(d, 10, true).sim.crashCause === 'landing').length;
  assert.ok(hopped > some.length / 2, `${hopped} of ${some.length} wipe-outs hopping off the lip at 10 m/s`);
  console.log(`  landings at 10 m/s: ${Math.min(...air).toFixed(1)} to ${Math.max(...air).toFixed(1)} m/s; with a hop at the lip ${hopped} of ${some.length} are wipe-outs`);
});

test('followers brake for it (steepSpeed) and nowhere else', () => {
  const d = drops[1];
  assert.equal(steepSpeed(d.s - 100), Infinity);
  assert.equal(steepSpeed(d.end + 5), Infinity);
  assert.ok(Math.abs(steepSpeed(d.s) - V_ROLL) < 1e-9);
  assert.ok(Math.abs(steepSpeed(d.s + 2) - V_ROLL) < 1e-9, 'and down the face');
  assert.ok(steepSpeed(d.s - 20) > 7 && steepSpeed(d.s - 20) < 9);
  assert.ok(steepSpeed(d.s - 50) > 12, 'not yet, 50 m out');
  assert.ok(trailSpeed(d.s - 5) <= steepSpeed(d.s - 5));
  // away from steep drops and mountains the trail is not slowed at all
  let slowed = 0;
  for (let s = 100; s < 12000; s += 5) {
    const mtn = trailPlaces(s - 600, s + 600).some((p) => (p.type === 'mountain' || p.type === 'sidewinder') && Math.abs(s - p.s0) < p.half + 45);
    if (!mtn && !steepAhead(s, 65) && rutSpeed(s) === Infinity && slowSpeed(s) === Infinity && trailSpeed(s) < Infinity) slowed++; // (ruts: tests/ruts.test.mjs; fords, boulder gardens, splits: tests/slowareas.test.mjs)
  }
  assert.equal(slowed, 0);
});

test('the autopilot rides 20 km of trail, every steep drop in it, without a wipe-out', () => {
  // (a window round each drop rather than one 50 minute ride: the same trail, a tenth of the steps)
  let slowest = Infinity;
  trailSteepDrops(0, 20000).forEach((d, i) => {
    for (const speed of [i % 2 ? 6.2 : 10.5]) {
      const r = ride({ start: d.s - 75, seconds: speed > 8 ? 20 : 28, throttle: cruise(speed) });
      assert.equal(r.crashedAt, null, `drop at ${d.s}, ${speed} m/s: ${r.sim.crashCause} at ${r.sim.z.toFixed(0)}`);
      assert.ok(r.sim.z > d.end + 10, `drop at ${d.s}, ${speed} m/s: only got to ${r.sim.z.toFixed(0)}`);
      assert.ok(r.maxOffTrail < 1.3, `drop at ${d.s}: ${r.maxOffTrail.toFixed(2)} m off the centre line`);
      assert.ok(r.jumps.every((j) => j.z < d.s - 1 || j.z > d.end + 12 || j.air < 0.2), `drop at ${d.s}, ${speed} m/s: flew it`);
      slowest = Math.min(slowest, r.sim.v);
    }
  });
  assert.ok(slowest > 2);
});

test('the sign: STEEP DROP, 20 to 32 m of trail before the lip, beside the tread, a post to hit, plants kept off', () => {
  const signs = trailSteepSigns(0, END);
  assert.equal(signs.length, drops.length, 'one each');
  const nt = {};
  const hit = {};
  const others = [...trailSigns(0, END), ...tutorialSigns()];
  for (const g of signs) {
    assert.equal(g.kind, 'steep');
    const lead = trailLength(g.s, g.drop.s);
    assert.ok(lead > 20 && lead < STEEP_SIGN_LEAD + 6.5, `sign ${lead.toFixed(1)} m before the lip at ${g.drop.s}`);
    nearestTrail(g.x, g.z, nt);
    assert.ok(Math.abs(Math.abs(nt.d) - SIGN_OFFSET) < 0.2 && Math.abs(nt.d) > TRAIL_HALF_WIDTH + 0.5);
    assert.ok(waterAt(g.x, g.z) >= 3 && cabinDistance(g.x, g.z) >= 9);
    assert.ok(signCollide(g.x + 0.1, g.z, 0.2, hit), 'the post is there to run into');
    assert.equal(signCollide(trailX(g.s), g.s, 0.2, hit), null, 'but not on the tread');
    assert.ok(signDistance(g.x + 0.3, g.z) < 0.31);
    for (const o of others) assert.ok(Math.hypot(o.x - g.x, o.z - g.z) > 4, `two signs on top of each other at ${g.s.toFixed(0)}`);
  }
  assert.equal(key(trailSteepSigns(0, END).map((g) => g.drop)), key(drops));
  // they are not bend warnings
  assert.ok(trailSigns(0, END).every((g) => g.kind === undefined));
});

// --- friends ---------------------------------------------------------------------------------

/**
 * A player and two buddies coming up to steep drop `d`. `plan(toLip, t)` is the player's target
 * speed given the metres of trail left to the lip (0 once past it).
 */
function scene(d, plan, seconds = 60) {
  const player = new BoardSim([], d.s - 110);
  player.obstacles = false;
  const buddies = [new Buddy(0), new Buddy(1)];
  for (const b of buddies) {
    b.place(player);
    b.mates = buddies.filter((o) => o !== b);
    b.nextFall = Infinity;
    b.yieldIn = Infinity;
  }
  const nt = {};
  const log = { player, buddies, d, passed: null, events: [], stood: [null, null], went: [null, null], stoodFor: [0, 0], fell: 0, minSide: [Infinity, Infinity], closest: Infinity };
  const last = ['', ''];
  for (const b of buddies) b.onFall = () => log.fell++;
  for (let t = 0; t < seconds; t += DT) {
    const toLip = player.z < d.s ? trailLength(player.z, d.s) : 0;
    player.step(DT, { thr: cruise(plan(toLip, t))(player), steer: autopilotSteer(player) });
    if (log.passed === null && player.z > d.s) log.passed = t;
    buddies.forEach((b, i) => {
      b.step(DT, player);
      const phase = b.ponder ? b.ponder.phase : '';
      if (phase !== last[i]) {
        nearestTrail(b.sim.x, b.sim.z, nt);
        const at = { t, phase, why: b.ponder ? b.ponder.why : '', toLip: nt.s < d.s ? trailLength(nt.s, d.s) : -trailLength(d.s, nt.s), side: nt.d, v: b.sim.v, facing: Math.cos(b.sim.yaw - d.heading) };
        log.events.push({ i, ...at });
        if (phase === 'wait' && !log.stood[i]) log.stood[i] = at;
        if (phase === 'go') log.went[i] = at;
        last[i] = phase;
      }
      if (phase === 'wait') {
        log.stoodFor[i] += DT;
        if (b.sim.v < 0.3) log.minSide[i] = Math.min(log.minSide[i], Math.abs(nearestTrail(b.sim.x, b.sim.z, nt).d));
        log.closest = Math.min(log.closest, Math.hypot(b.sim.x - player.x, b.sim.z - player.z));
      }
    });
  }
  return log;
}

test('friends in front pull up short of the lip, each at their own edge of the tread, one behind the other', () => {
  for (const d of drops.slice(0, 4)) {
    const g = scene(d, (toLip) => (toLip < 16 ? 0 : 6), 34); // the player rides up and stops with them
    const [a, b] = g.stood;
    assert.ok(a && b, `drop at ${d.s}: ${g.stood.filter(Boolean).length} friends stopped`);
    const first = a.toLip < b.toLip ? a : b;
    const second = first === a ? b : a;
    assert.ok(first.toLip > 1.8 && first.toLip < 3.6, `drop at ${d.s}: the first stops ${first.toLip.toFixed(1)} m short of the lip`);
    assert.ok(second.toLip > first.toLip + 2.5 && second.toLip < first.toLip + 5, `drop at ${d.s}: the second stops ${second.toLip.toFixed(1)} m short`);
    assert.ok(a.side < -0.65 && b.side > 0.65, `drop at ${d.s}: standing ${a.side.toFixed(2)} and ${b.side.toFixed(2)} m from the centre line`);
    assert.ok(Math.abs(a.side) < 1.1 && Math.abs(b.side) < 1.1, 'on the tread or its edge: rocks and trunks stand from 1.25 m out');
    assert.ok(a.facing > 0.95 && b.facing > 0.95, 'facing down the trail');
    assert.ok(g.minSide[0] > 0.65 && g.minSide[1] > 0.65, 'and they stay out of the middle while they stand');
    // standing on the level run-up, not on the face
    for (const bd of g.buddies) assert.equal(bd.sim.crashed, false);
    assert.equal(g.fell, 0);
  }
});

test('a rider who does not stop rides between them, drops in first, and they follow', () => {
  for (const speed of [5, 7]) {
    const d = drops[1];
    const g = scene(d, () => speed, 45);
    assert.equal(g.player.crashed, false);
    assert.ok(g.passed !== null);
    const stoodBefore = g.stood.filter((s) => s && s.t < g.passed).length;
    assert.ok(stoodBefore >= 1, `${speed} m/s: nobody was standing at the lip when the player got there`);
    assert.ok(g.closest > 0.6, `${speed} m/s: the player passed ${g.closest.toFixed(2)} m from a standing friend`);
    for (let i = 0; i < 2; i++) {
      if (!g.went[i]) continue; // (one still pulling up when passed simply follows)
      assert.equal(g.went[i].why, 'after');
      assert.ok(g.went[i].t > g.passed + 0.8 && g.went[i].t < g.passed + 3, `${speed} m/s: friend ${i} went ${(g.went[i].t - g.passed).toFixed(1)} s after the player`);
    }
    assert.ok(g.went.some(Boolean));
    // they come down it at a roll and catch up
    for (const b of g.buddies) {
      assert.equal(b.sim.crashed, false);
      assert.equal(b.ponder, null);
      assert.ok(Math.abs(b.gap) < 40, `${speed} m/s: a friend is ${b.gap.toFixed(0)} m away afterwards`);
    }
  }
});

test('if nobody goes, the first rolls in alone after 6 to 10 s (now and then one takes longer), then the second; they wait at the bottom', () => {
  let longest = 0;
  for (const d of drops.slice(0, 4)) {
    const g = scene(d, (toLip) => (toLip < 16 ? 0 : 6), 70);
    const order = g.stood[0].toLip < g.stood[1].toLip ? [0, 1] : [1, 0];
    const [f, s] = order;
    assert.equal(g.went[f].why, 'alone');
    assert.equal(g.went[s].why, 'alone');
    const waited = g.went[f].t - g.stood[f].t;
    assert.ok(waited > 5.9 && waited < 18.5, `drop at ${d.s}: the first stood ${waited.toFixed(1)} s`);
    longest = Math.max(longest, waited);
    assert.ok(g.went[s].t > g.went[f].t + 2, `drop at ${d.s}: the second went ${(g.went[s].t - g.went[f].t).toFixed(1)} s after the first`);
    assert.ok(g.went[s].toLip < 3.6, 'having moved up to the lip first');
    for (const b of g.buddies) {
      assert.equal(b.sim.crashed, false, b.sim.crashCause);
      assert.equal(b.ponder, null);
      assert.ok(Math.abs(b.sim.v) < 0.3, 'waiting at the bottom');
      assert.ok(b.sim.z > d.end + 2 && b.sim.z < d.end + 25, `drop at ${d.s}: waiting ${(b.sim.z - d.end).toFixed(1)} m past the bottom`);
    }
    assert.equal(g.fell, 0);
  }
  console.log(`  longest stand at the front: ${longest.toFixed(1)} s`);
});

test('a friend behind the player does not stop: it rolls the drop and carries on', () => {
  const d = drops[2];
  const player = new BoardSim([], d.s - 60);
  player.obstacles = false;
  const b = new Buddy(0);
  b.nextFall = b.yieldIn = Infinity;
  b.sim.reset(d.s - 66);
  let fastest = 0;
  let pondered = false;
  for (let t = 0; t < 30; t += DT) {
    player.step(DT, { thr: autopilotThrottle(player, cruise(7)(player)), steer: autopilotSteer(player) });
    b.step(DT, player);
    pondered = pondered || !!b.ponder;
    if (b.sim.z > d.s - 0.5 && b.sim.z < d.end) fastest = Math.max(fastest, b.sim.v);
  }
  assert.equal(pondered, false);
  assert.equal(b.sim.crashed, false);
  assert.ok(b.sim.z > d.end + 30);
  assert.ok(fastest < 6.5, `went down the face at ${fastest.toFixed(1)} m/s`);
});

test('no planned falls while thinking about it, and a fallen player is still come back to', () => {
  const d = drops[0];
  const g = scene(d, (toLip) => (toLip < 16 ? 0 : 6), 24);
  for (const b of g.buddies) {
    assert.equal(b.state, 'ponder');
    b.nextFall = 0.01; // due at once: but not here
    b.yieldIn = 0.01;
  }
  for (let t = 0; t < 2; t += DT) for (const b of g.buddies) b.step(DT, g.player);
  for (const b of g.buddies) assert.equal(b.sim.crashed, false);
  g.player.crash('rock');
  for (let t = 0; t < 1; t += DT) for (const b of g.buddies) b.step(DT, g.player);
  for (const b of g.buddies) {
    assert.equal(b.state, 'return');
    assert.equal(b.ponder, null);
  }
});

test('friends ride every steep drop in 20 km with a player who rolls it, and nobody wipes out', () => {
  for (const d of trailSteepDrops(0, 20000)) {
    const g = scene(d, () => 6.5, 36); // straight through at an easy pace (it is a jump at this speed: see above)
    assert.equal(g.player.crashed, false, `drop at ${d.s}: the player wiped out (${g.player.crashCause})`);
    for (const b of g.buddies) {
      assert.equal(b.sim.crashed, false, `drop at ${d.s}: a friend wiped out (${b.sim.crashCause})`);
      assert.equal(b.ponder, null, `drop at ${d.s}: a friend is still thinking about it`);
      assert.ok(Math.abs(b.gap) < 45, `drop at ${d.s}: a friend is ${b.gap.toFixed(0)} m from the player`);
      assert.ok(Math.abs(nearestTrail(b.sim.x, b.sim.z, {}).d) < 1.5);
    }
  }
});
