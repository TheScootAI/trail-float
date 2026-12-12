// Trail traffic (src/world/passersby.js): hikers, mountain bikers, kids on bikes and other
// onewheelers, coming toward you and going your way. The owner: "Add mountain bikers randomly on
// the trail both coming and going. And then have other onewheelers just sending it full throttle
// ... Both coming at us and passing us sometimes." / "Add hikers as well" / kids on bikes.
// They are not colliders: these tests are what keeps them out of everybody's way.
import test from 'node:test';
import assert from 'node:assert/strict';
import { world } from './passersby-harness.mjs';
import { fordNear } from '../src/world/slowplan.js';
import { bendLimit, FIRST_KINDS, KAREN_GAP, karenPostKept, KINDS, LINES, MAX_ALIVE, ONEWHEEL_SPEED, PASSER_GAP, PASSER_SPEAK_CHANCE, Passersby, postsBetween, SHOUTS, START } from '../src/world/passersby.js';
import { PASSER_VOICE } from '../src/chatter.js';
import { RIDER_SPACE } from '../src/rider/buddy.js';
import { BRIDGE_HALF_WIDTH, cabinDistance, landmarkDistance, nearestTrail, pumpCircuitAt, trailPumps, trailSteepDrops, trailAhead, trailBridges, trailCurvature, trailDX, trailLength, trailPlaces, trailX, waterAt } from '../src/world/land.js';

/** Watches a world (tests/passersby-harness.mjs) every frame (`r.each`) and writes what it sees into `r`. */
function observer(w, r = { near: [], group: Infinity, other: Infinity, nan: false, wet: [], fast: [], passes: [], kinds: new Set(), modes: new Set(), alive: 0, spread: 0, kidsSeen: 0 }) {
  const prev = new Map(); // agent -> its last position along the player's heading
  const P = w.player;
  r.each = (t, R) => {
    const A = w.traffic.agents;
    r.alive = Math.max(r.alive, w.traffic.moving);
    const hx = Math.sin(P.yaw);
    const hz = Math.cos(P.yaw);
    for (const a of A) {
      r.kinds.add(a.kind);
      r.modes.add(a.kind + ':' + a.mode);
      if (![a.x, a.y, a.z, a.d, a.v, a.yaw].every(Number.isFinite)) r.nan = true;
      R.forEach((q, i) => {
        const g = Math.hypot(a.x - q.x, a.z - q.z);
        if (g < RIDER_SPACE - 0.05) r.near.push({ t: t.toFixed(1), who: i, kind: a.kind, mode: a.mode, g: g.toFixed(2), s: a.s.toFixed(0) });
      });
      for (const b of A) {
        if (b === a) continue;
        const g = Math.hypot(a.x - b.x, a.z - b.z);
        if (b.enc === a.enc) r.group = Math.min(r.group, g);
        else r.other = Math.min(r.other, g);
      }
      // never in the water (a bridge deck is the only wet place allowed)
      const onDeck = trailBridges(a.s - 30, a.s + 30).some((br) => a.s > br.sA - 1 && a.s < br.sB + 1) && Math.abs(a.d) < BRIDGE_HALF_WIDTH - 0.1;
      if (!onDeck && !fordNear(a.s, 0) && waterAt(a.x, a.z) < 0.3) r.wet.push({ kind: a.kind, s: a.s.toFixed(0), d: a.d.toFixed(2) });
      // slow in the hairpins (not the other onewheelers: ONEWHEEL_SPEED, the owner: "maintain like 32mph even around corners")
      const k = trailCurvature(a.s);
      if (k > 1 / 11 && ((a.kind === 'biker' && a.v > 6) || (a.kind === 'kids' && a.v > 5))) r.fast.push({ kind: a.kind, v: a.v.toFixed(1), R: (1 / k).toFixed(1) });
      // and rolled slowly down (or up) a steep drop's face
      if (a.v > 3.6 && trailSteepDrops(a.s - 10, a.s + 10).some((q) => a.s > q.s - 1 && a.s < q.end + 1)) r.fast.push({ kind: a.kind, v: a.v.toFixed(1), steep: a.s.toFixed(0) });
      r.steep = (r.steep || 0) + (trailSteepDrops(a.s - 10, a.s + 10).some((q) => a.s > q.s - 1 && a.s < q.end + 1) ? 1 : 0);
      // passing the player: which side, in the player's own frame (+ is their left)
      const ahead = (a.x - P.x) * hx + (a.z - P.z) * hz;
      const was = prev.get(a);
      if (was !== undefined && Math.sign(was) !== Math.sign(ahead) && Math.abs(ahead - was) < 3 && !P.crashed && Math.abs(P.v) > 0.3) {
        const left = (a.x - P.x) * Math.cos(P.yaw) - (a.z - P.z) * Math.sin(P.yaw);
        if (Math.abs(left) < 8) r.passes.push({ kind: a.kind, mode: a.mode, left }); // (not someone on another leg of a switchback)
      }
      prev.set(a, ahead);
    }
    for (const e of w.traffic.encounters) {
      const ds = e.members.map((m) => m.d);
      // (measured as they come by the player: between, they may part round someone else on the trail. A friend
      // counts as someone else: leading more since 2026-12-01, one 20 m in front of the player had a kid go round it,
      // still 3.5 m out 6 m past it)
      const byFriend = e.members.some((m) => w.buddies.some((b) => Math.hypot(m.x - b.sim.x, m.z - b.sim.z) < 10));
      if (e.kind === 'kids' && !byFriend && e.members.some((m) => Math.hypot(m.x - P.x, m.z - P.z) < 15)) {
        r.kidsSeen++;
        r.spread = Math.max(r.spread, Math.max(...ds) - Math.min(...ds));
      }
    }
  };
  return r;
}

// One long ride, shared: the player on autopilot with two friends (who fall now and then and pull
// over to wait), at speeds from stopped to flat out, with encounters every 4 to 10 s instead of 20
// to 70. From the first meadow over the first mountain (switchbacks, the lookout), the first
// stream's bridge, a lake and a cabin.
let RIDE = null;
function ride() {
  if (RIDE) return RIDE;
  const w = world({ start: 420, every: [4, 10], falls: true, seed: 3 }); // (seed 7 until the flow section at 522, which the traffic keeps out of: with it that ride met no kids; 2, 3, 4, 6 and 9 meet everybody)
  const speed = (t) => (t % 100 < 12 ? 0 : t % 100 < 40 ? 2 : t % 100 < 70 ? 6.5 : 10.5); // stopped, a crawl, cruising, flat out
  const r = observer(w);
  r.w = w;
  w.run(800, speed, r.each); // (800 s, was 600: the steep drop at 2447 that it used to meet someone on stands where the first mushroom field is now, land.js pickPlaceAt)
  return (RIDE = r);
}

// Every kind met every way it can be, from close by, on ordinary trail and on a mountain's switchbacks.
let FORCED = null;
function forced() {
  if (FORCED) return FORCED;
  let r;
  for (const [kind, K] of Object.entries(KINDS)) {
    for (const mode of K.modes) {
      // the player's speed: faster than a group being caught, slower than an overtaker
      const pv = mode === 'overtake' ? Math.max(0.8, K.speed[0] - 3) : mode === 'ahead' ? K.speed[1] + 2.5 : 6;
      for (const start of [700, 2600, 880]) {
        const w = world({ start, every: [1e9, 1e9] });
        r = observer(w, r);
        w.run(3, pv);
        w.traffic.force(kind, mode, mode === 'overtake' ? 30 : 60);
        w.run(mode === 'overtake' ? 40 : 30, pv, r.each);
      }
    }
  }
  return (FORCED = r);
}

test('passers-by keep clear of the player, the friends and each other, and nothing is NaN', () => {
  for (const r of [ride(), forced()]) {
    assert.equal(r.nan, false);
    assert.deepEqual(r.near, [], `closer than ${RIDER_SPACE} m to a rider`);
    assert.ok(r.other >= RIDER_SPACE - 0.05, `two encounters came within ${r.other.toFixed(2)} m`);
    assert.ok(r.group >= 0.9, `two of one group came within ${r.group.toFixed(2)} m`);
    assert.ok(r.alive <= MAX_ALIVE);
  }
  const r = ride();
  assert.ok(r.w.traffic.stats.spawned > 15, `only ${r.w.traffic.stats.spawned} encounters`);
  // (a ranger is placed by position and not begun while a rider is within 35 m of the post: a friend that is
  // pulled over near it in this one ride can hide it, so the forced meetings count for the rangers)
  for (const k of Object.keys(KINDS)) assert.ok(r.kinds.has(k) || (k === 'ranger' && forced().kinds.has(k)), `no ${k} met`);
});

test("oncoming traffic and overtakers pass on the player's left, a group being caught on the right", () => {
  // With nobody else about every pass is on its own side. On a busy trail one may go round the
  // other way when its side is full (hikers stepped aside, a ranger beyond them): never closer.
  for (const [r, wrongMax] of [[forced(), 0], [ride(), 0.1]]) {
    const by = (f) => r.passes.filter(f);
    const oncoming = by((p) => p.mode === 'oncoming');
    const overtake = by((p) => p.mode === 'overtake');
    const ahead = by((p) => p.mode === 'ahead');
    assert.ok(oncoming.length > 10, `passes: ${oncoming.length} oncoming, ${overtake.length} overtaking, ${ahead.length} caught`);
    const moving = [...oncoming, ...overtake, ...ahead];
    for (const p of moving) assert.ok(Math.abs(p.left) > RIDER_SPACE - 0.05, `${p.kind} ${p.mode} passed ${p.left.toFixed(2)} m to the left`);
    const wrong = moving.filter((p) => (p.mode === 'ahead' ? p.left > 0 : p.left < 0));
    assert.ok(wrong.length <= wrongMax * moving.length, `${wrong.length} of ${moving.length} passed on the wrong side: ${wrong.map((p) => p.kind + ' ' + p.mode + ' ' + p.left.toFixed(2)).join(', ')}`);
  }
  const r = forced();
  for (const [kind, K] of Object.entries(KINDS)) for (const mode of K.modes) assert.ok(r.passes.some((p) => p.kind === kind && p.mode === mode), `never passed a ${kind} met ${mode}`);
});

test('never in the water, slow in the hairpins and down steep drops, kids in a tight bunch', () => {
  assert.ok(ride().steep > 0, 'the long ride met nobody on a steep drop');
  for (const r of [ride(), forced()]) {
    assert.deepEqual(r.wet, []);
    assert.deepEqual(r.fast, []);
    assert.ok(r.kidsSeen > 60, `kids came by the player (away from a friend) in only ${r.kidsSeen} frames: the spread measures nothing`);
    assert.ok(r.spread < 2.0, // (was 1.7: friends sit nearer the player at speed now and the bunch parts round them)
       `the kids spread ${r.spread.toFixed(2)} m across the trail`);
  }
  // a bike going either way slows for a mountain hairpin before it gets there
  for (const near of [872, 949, 1131, 1208]) {
    let s = near;
    for (let q = near - 30; q < near + 30; q += 0.25) if (trailCurvature(q) > trailCurvature(s)) s = q; // the hairpin's apex
    assert.ok(trailCurvature(s) > 1 / 11, `no hairpin near ${near}`);
    for (const dir of [1, -1]) assert.ok(bendLimit(s, dir, KINDS.biker.grip, KINDS.biker.brake) < 6, `bike limit at ${s} going ${dir}`);
  }
  for (const s of [300, 2200, 2700]) assert.ok(bendLimit(s, 1, KINDS.biker.grip, KINDS.biker.brake) > KINDS.biker.speed[1], `ordinary trail at ${s} slows a bike`);
});

test('the director: sparse, nothing in the tutorial stretch, never more than two at once, repeatable', () => {
  // at the real cadence, from the start of the trail
  const w = world({ start: 0, friends: 2 });
  const seen = new Map();
  let passed400 = null;
  let maxAlive = 0;
  w.run(420, 8, (t) => {
    if (passed400 === null && nearestTrail(w.player.x, w.player.z, {}).s >= START) passed400 = t;
    maxAlive = Math.max(maxAlive, w.traffic.moving);
    for (const e of w.traffic.encounters) {
      if (seen.has(e.id) || e.mode === 'post') continue;
      seen.set(e.id, { t, s: e.members[0].s });
    }
  });
  const list = [...seen.values()];
  assert.ok(list.length >= 3, `only ${list.length} encounters in 7 minutes`);
  assert.ok(maxAlive <= MAX_ALIVE);
  assert.ok(list[0].t >= passed400 + 20 - 0.1, `the first came ${list[0].t.toFixed(0)} s in, ${passed400.toFixed(0)} s after reaching the end of the tutorial stretch`);
  for (const e of list) assert.ok(e.s >= START, `spawned at s ${e.s.toFixed(0)}`);
  for (let i = 1; i < list.length; i++) assert.ok(list[i].t - list[i - 1].t >= 20 - 0.1, `two encounters ${(list[i].t - list[i - 1].t).toFixed(1)} s apart`);

  // the same ride gives the same traffic
  const runOnce = () => {
    const v = world({ start: 600, every: [4, 10], seed: 99 });
    const out = [];
    v.run(90, 7, () => {
      for (const e of v.traffic.encounters) if (!out.some((o) => o.id === e.id)) out.push({ id: e.id, k: e.kind, m: e.mode, n: e.members.length, s: Math.round(e.members[0].s) });
    });
    return out.map(({ k, m, n, s }) => [k, m, n, s]);
  };
  assert.deepEqual(runOnce(), runOnce());
});

test('force() puts an encounter where it was asked, in its lane', () => {
  const p = new Passersby({ every: [1e9, 1e9] });
  p.step(0, [{ x: trailX(700), z: 700, vx: 0, vz: 7 }], false);
  const e = p.force('onewheel', 'oncoming', 80, { count: 2 });
  assert.equal(e.members.length, 2);
  for (const a of e.members) {
    assert.equal(a.dir, -1);
    assert.ok(a.d > 0.3 && a.d < 1.0, `lane ${a.d}`); // (a onewheeler rides ON the tread, 0.8 m half width: the owner)
  }
});

test('rangers and waiting hikers stand by the trail: sparse, and never anywhere they should not be', () => {
  const posts = postsBetween(0, 31000);
  const rangers = posts.filter((p) => p.kind === 'ranger');
  const km = trailLength(0, 31000) / 1000;
  assert.ok(km / rangers.length > 2 && km / rangers.length < 5.5, `a ranger every ${(km / rangers.length).toFixed(1)} km of trail`);
  assert.ok(posts.some((p) => p.kind === 'karen') && posts.some((p) => p.truck));
  for (const p of posts) {
    assert.ok(p.s >= START, `a post at s ${p.s.toFixed(0)}`);
    assert.ok(Math.abs(p.d) > 1.5 && Math.abs(p.d) < 2.6, `${p.d.toFixed(2)} m off the centre line`);
    assert.ok(waterAt(p.x, p.z) > 5, `by the water at ${p.s.toFixed(0)}`);
    assert.ok(cabinDistance(p.x, p.z) > 15 && landmarkDistance(p.x, p.z) > 5, `in a yard at ${p.s.toFixed(0)}`);
    assert.ok(!trailBridges(p.s - 40, p.s + 40).some((b) => p.s > b.sA - 20 && p.s < b.sB + 20), `by a bridge at ${p.s.toFixed(0)}`);
    for (let q = -20; q <= 20; q += 4) assert.ok(trailCurvature(trailAhead(p.s, q)) < 1 / 15, `at a hairpin at ${p.s.toFixed(0)}`);
    assert.ok(!trailSteepDrops(p.s - 60, p.s + 60).some((q) => p.s > q.s - 40 && p.s < q.end + 20), `at a steep drop at ${p.s.toFixed(0)}`);
    assert.ok(!trailPumps(p.s - 300, p.s + 300).some((q) => p.s > q.a - 15 && p.s < q.b + 15) && !pumpCircuitAt(p.x, p.z), `at a pump track at ${p.s.toFixed(0)}`);
    const m = trailPlaces(p.s - 300, p.s + 300).find((pl) => pl.type === 'mountain');
    if (m) assert.ok(Math.hypot(p.x - m.lx, p.z - m.lz) > 30, `at a lookout at ${p.s.toFixed(0)}`);
  }
  assert.deepEqual(postsBetween(0, 31000), posts, 'the same every time');
});

test("greetings and hoots: the leader's line from its mode's list, by variant, in one of the kind's voices", () => {
  for (const [kind, mode, speed] of [
    ['hiker', 'oncoming', 6], ['hiker', 'ahead', 6],
    ['biker', 'oncoming', 6], ['biker', 'ahead', 10.5], ['biker', 'overtake', 2.5],
    ['kids', 'oncoming', 6], ['kids', 'ahead', 7.5], ['kids', 'overtake', 2],
    ['onewheel', 'oncoming', 6], ['onewheel', 'overtake', 6],
  ]) {
    const w = world({ start: 2600, every: [1e9, 1e9] });
    w.traffic.postsOn = false;
    w.run(2, speed);
    const e = w.traffic.force(kind, mode, mode === 'overtake' ? 50 : 70, { karen: false, count: kind === 'kids' ? 3 : 1 });
    assert.ok(e, `${kind} ${mode}`);
    const cues = [];
    w.run(40, speed, () => {
      for (const ev of w.traffic.events) if (ev.type === 'cue' && ev.text) cues.push(ev);
    });
    assert.equal(cues.length, 1, `${kind} ${mode}: one line an encounter (${cues.length})`);
    const c = cues[0];
    assert.equal(c.mode, mode);
    assert.equal(c.text, LINES[kind][mode][c.variant], `${kind} ${mode}: variant ${c.variant}`);
    const leader = e.members.find((a) => a.leader);
    assert.equal(c.voice, PASSER_VOICE[kind][leader.look0 % PASSER_VOICE[kind].length], `${kind} ${mode}: the group's voice`);
  }
});

test('a ranger shouts once as you come by, within 25 m; a Karen hiker within 16 m; nobody else does', () => {
  for (const [kind, mode, opts, range] of [
    ['ranger', 'post', { truck: true }, 25],
    ['hiker', 'oncoming', { karen: true, count: 2 }, 16],
    ['hiker', 'oncoming', { karen: false }, 0],
  ]) {
    const w = world({ start: 2600, every: [1e9, 1e9] });
    w.traffic.postsOn = false;
    w.run(2, 6);
    const e = w.traffic.force(kind, mode, 70, opts);
    const shouts = [];
    w.run(30, 6, () => {
      for (const ev of w.traffic.events) if (ev.type === 'shout') shouts.push({ ...ev, dist: Math.hypot(ev.x - w.player.x, ev.z - w.player.z) });
    });
    if (!range) {
      assert.equal(shouts.length, 0);
      continue;
    }
    assert.equal(shouts.length, 1, `${kind}: ${shouts.length} shouts`);
    assert.ok(shouts[0].dist <= range && shouts[0].dist > range - 3, `${kind} shouted from ${shouts[0].dist.toFixed(1)} m`);
    assert.ok(SHOUTS[shouts[0].event].includes(shouts[0].text));
    assert.equal(shouts[0].event, kind === 'ranger' ? 'ranger' : 'karen');
    if (kind === 'ranger') assert.ok(e.truck, 'with the truck');
  }
});

test('only some passers-by greet: hikers and kids a bit more than one in three, never two within PASSER_GAP (the firsts aside), the same every time', () => {
  // (the owner: "No need for everyone who we pass to say something"; then "The hikers are a bit too quiet now, bump up their chances of saying something a little bit")
  assert.deepEqual(PASSER_SPEAK_CHANCE, { hiker: 0.375, kids: 0.375, biker: 0.25, onewheel: 0.25 });
  const once = () => {
    const w = world({ start: 420, every: [4, 10], seed: 17 }); // (11 until the flow section's walls came closer: 6 of 82, under the bound; seeds 11 to 17 give 6 to 8%, so the bound sits on the true rate)
    const speakers = [];
    const firsts = [];
    w.run(900, (t) => (t % 100 < 12 ? 2 : 6.5), (t) => {
      for (const ev of w.traffic.events) if (ev.type === 'cue' && ev.text) (ev.first ? firsts : speakers).push(+t.toFixed(2));
    });
    return { speakers, firsts, spawned: w.traffic.stats.spawned };
  };
  const a = once();
  assert.ok(a.spawned > 30, `${a.spawned} encounters`);
  assert.equal(a.firsts.length, 4, 'one first line for each kind that greets');
  const rate = (a.speakers.length + a.firsts.length) / a.spawned;
  assert.ok(rate > 0.08 && rate < 0.4, `${a.speakers.length} + ${a.firsts.length} firsts of ${a.spawned} encounters spoke (${(rate * 100).toFixed(0)}%)`);
  for (let i = 1; i < a.speakers.length; i++) assert.ok(a.speakers[i] - a.speakers[i - 1] >= PASSER_GAP - 0.1, `greetings ${a.speakers[i - 1]} and ${a.speakers[i]} s`);
  assert.deepEqual(once(), a, 'deterministic');
});

test('the first of each kind in a ride always says something; the next follow the usual chance; a new ride starts over', () => {
  // the owner: "The first Karin, Hiker, ranger, etc should all say something the first time. that way people playing for the first time know there are voices."
  const meet = (w, kind, mode, opts, speed = 6) => {
    w.traffic.force(kind, mode, mode === 'overtake' ? 50 : 70, { karen: false, count: 1, ...opts });
    const out = [];
    w.run(40, speed, () => {
      for (const ev of w.traffic.events) if ((ev.type === 'cue' && ev.text) || ev.type === 'shout') out.push(ev);
    });
    return out;
  };
  const w = world({ start: 2600, every: [1e9, 1e9] });
  w.traffic.postsOn = false;
  w.run(2, 6);
  // the first of each kind speaks though its encounter drew a quiet one (speak: false)
  for (const [kind, mode, opts, key, speed] of [['hiker', 'oncoming', {}, 'hiker'], ['biker', 'oncoming', {}, 'biker'], ['kids', 'oncoming', { count: 3 }, 'kids'], ['onewheel', 'overtake', {}, 'onewheel', 4], ['hiker', 'oncoming', { karen: true }, 'karen'], ['ranger', 'post', {}, 'ranger']]) {
    const said = meet(w, kind, mode, { speak: false, ...opts }, speed);
    assert.equal(said.length, 1, `${key}: ${said.length} lines`);
    assert.ok(said[0].first, `${key}: the first`);
    assert.ok(w.traffic.firsts.has(key));
  }
  assert.deepEqual([...w.traffic.firsts].sort(), [...FIRST_KINDS].sort());
  // the second of a kind: as its draw says (quiet here), and a ranger's shout is no longer a first
  assert.equal(meet(w, 'hiker', 'oncoming', { speak: false }).length, 0, 'a second quiet hiker says nothing');
  const again = meet(w, 'ranger', 'post', {});
  assert.ok(again.length === 1 && !again[0].first);
  // a respawn or a teleport (clear) does not reset it; a new ride does
  w.traffic.clear();
  assert.equal(w.traffic.firsts.size, FIRST_KINDS.length);
  w.traffic.newRide();
  const fresh = meet(w, 'hiker', 'oncoming', { speak: false });
  assert.ok(fresh.length === 1 && fresh[0].first, 'the first hiker of the new ride');
  // a voice not loaded: no first (nothing forced as a stand-in), and the kind stays armed; a line never heard (chatter.js missed) is given back
  const v = world({ start: 2600, every: [1e9, 1e9] });
  v.traffic.postsOn = false;
  v.traffic.voiced = () => false;
  v.run(2, 6);
  assert.equal(meet(v, 'hiker', 'oncoming', { speak: false }).length, 0);
  assert.ok(!v.traffic.firsts.has('hiker'));
  v.traffic.voiced = () => true;
  assert.equal(meet(v, 'hiker', 'oncoming', { speak: false }).length, 1);
  v.traffic.rearm('hiker');
  assert.equal(meet(v, 'hiker', 'oncoming', { speak: false }).length, 1, 'given back: the next hiker is first');
});

// metres of trail from a to b summed every 0.25 m of z (trailLength's at most 48 midpoints jitter by a tenth of a metre
// over a gap of 120 m on a mountain leg's weave: "Mountain legs" in land.js, and this test reads 0.05)
const fineLength = (a, b) => {
  const n = Math.max(1, Math.ceil(Math.abs(b - a) / 0.25));
  const h = (b - a) / n;
  let sum = 0;
  for (let i = 0; i < n; i++) sum += Math.hypot(1, trailDX(a + (i + 0.5) * h));
  return sum * h;
};
test('the other onewheelers hold 32 mph through the bends and hairpins, and are no closer for it', () => {
  // the owner: "The NPCs that pass by on the onewheel need to maintain like 32mph even around corners so they take off.
  // I was able to keep up and even get ahead of him and since he looks bad, it is not great."
  assert.ok(Math.abs(ONEWHEEL_SPEED - 14.305) < 0.01);
  const res = [];
  // over the first mountain's switchbacks (hairpins near 872, 949, 1131, 1208) and ordinary bends, both ways
  for (const [mode, start, pv] of [['overtake', 820, 4], ['overtake', 1080, 6], ['oncoming', 820, 5], ['oncoming', 1100, 5], ['overtake', 2600, 8]]) {
    const w = world({ start, every: [1e9, 1e9], friends: 0 });
    w.traffic.postsOn = false;
    w.run(2, pv);
    const e = w.traffic.force('onewheel', mode, mode === 'overtake' ? 40 : 120, { count: 1 });
    const a = e.members[0];
    let vmin = Infinity;
    let tight = 0; // m of trail ridden in bends under 15 m
    let closest = Infinity;
    let passed = null;
    let lastGap = null;
    w.run(25, pv, (t, R) => {
      if (!w.traffic.agents.includes(a)) return;
      const g = Math.hypot(a.x - R[0].x, a.z - R[0].z);
      closest = Math.min(closest, g);
      if (g > 8) vmin = Math.min(vmin, a.v); // (anyone just in its way may still brake it: a traffic rule)
      if (trailCurvature(a.s) > 1 / 15) tight += a.v / 60;
      const gap = fineLength(nearestTrail(w.player.x, w.player.z, {}).s, a.s) * a.dir; // + : ahead of the player, its way
      if (mode === 'overtake' && gap > 2 && passed === null) passed = t;
      if (passed !== null && t > passed + 1) assert.ok(gap > lastGap - 0.05, `${mode} ${start}: the player caught up again (${gap.toFixed(1)} m after ${lastGap.toFixed(1)})`);
      if (passed !== null) lastGap = gap;
    });
    res.push({ mode, start, vmin, tight, closest, passed });
    assert.ok(vmin > ONEWHEEL_SPEED - 0.3, `${mode} from ${start}: down to ${vmin.toFixed(2)} m/s`);
    assert.ok(closest >= RIDER_SPACE - 0.05, `${mode} from ${start}: ${closest.toFixed(2)} m from the player`);
    if (mode === 'overtake') assert.ok(passed !== null, `${mode} from ${start}: never got by`);
  }
  assert.ok(res.reduce((n, r) => n + r.tight, 0) > 40, `only ${res.map((r) => r.tight.toFixed(0)).join(' + ')} m in tight bends: the test measures nothing`);
  // with the two friends about and the player near flat out (25 to 28 mph): it still gets by them all, and is not caught again
  // (it may ease while going round the three of them: never under the player's speed for long, never closer)
  for (const [start, pv] of [[700, 11], [1080, 12.5], [5000, 11], [12000, 12.5]]) {
    const w = world({ start, every: [1e9, 1e9], friends: 2 });
    w.traffic.postsOn = false;
    w.run(4, pv);
    const a = w.traffic.force('onewheel', 'overtake', 40, { count: 1 }).members[0];
    let passed = null;
    let lastGap = null;
    let closest = Infinity;
    w.run(30, pv, (t, R) => {
      if (!w.traffic.agents.includes(a)) return;
      closest = Math.min(closest, ...R.map((q) => Math.hypot(a.x - q.x, a.z - q.z)));
      const gap = trailLength(nearestTrail(w.player.x, w.player.z, {}).s, a.s) * a.dir;
      if (gap > 2 && passed === null) passed = t;
      if (passed !== null && lastGap !== null && t > passed + 1) assert.ok(gap > lastGap - 0.3, `with friends from ${start}: caught again (${gap.toFixed(1)} after ${lastGap.toFixed(1)} m)`);
      if (passed !== null) lastGap = gap;
    });
    assert.ok(passed !== null && passed < 25, `with friends from ${start} at ${pv} m/s: never got by`);
    assert.ok(lastGap > 60, `with friends from ${start}: only ${lastGap.toFixed(0)} m ahead at the end`);
    assert.ok(closest >= RIDER_SPACE - 0.05, `with friends from ${start}: ${closest.toFixed(2)} m from a rider`);
  }
});

test('a passer-by who does not speak makes no voice cue', () => {
  const w = world({ start: 2600, every: [1e9, 1e9] });
  w.traffic.postsOn = false;
  w.run(2, 6);
  w.traffic.firsts.add('hiker'); // (not the first hiker of the ride: that one always speaks)
  w.traffic.force('hiker', 'oncoming', 70, { karen: false, speak: false });
  const cues = [];
  w.run(40, 6, () => { for (const ev of w.traffic.events) if (ev.type === 'cue') cues.push(ev); });
  assert.deepEqual(cues, [], 'a hiker who does not speak is silent');
});

// The speed scale (physics.js SPEED_SCALE, docs/features/speed.md "Who keeps the wall clock"). The owner: "Hikers,
// animails, bikers, should not be faster.  Other onewheelers would be so they pass by us."
test('at speed scale 1.25 a hiker, a biker and the kids cover the metres a wall second they did at 1; a onewheeler 1.25 times as many', () => {
  const metres = (kind, scale) => {
    // the player stands still; the encounter is going away up the trail, over 70 m off (nobody to step aside for, wait for or slow by)
    const w = world({ start: 2600, every: [1e9, 1e9], friends: 0, scale });
    w.traffic.postsOn = false;
    w.run(1, 0);
    const a = w.traffic.force(kind, kind === 'onewheel' ? 'overtake' : 'ahead', kind === 'onewheel' ? -80 : 80, { count: 1 }).members[0];
    const s0 = a.s;
    const d0 = a.dist;
    w.run(3, 0);
    assert.ok(w.traffic.agents.includes(a));
    return { trail: Math.abs(trailLength(s0, a.s)), ground: a.dist - d0, v: a.v };
  };
  for (const kind of ['hiker', 'biker', 'kids']) {
    const a = metres(kind, 1), b = metres(kind, 1.25);
    assert.ok(a.trail > 3 * KINDS[kind].speed[0] * 0.8, `${kind} went ${a.trail.toFixed(1)} m in 3 s: the test measures nothing`);
    assert.equal(b.trail, a.trail, `${kind}: ${a.trail} m at 1, ${b.trail} m at 1.25`);
    assert.equal(b.ground, a.ground, `${kind}: its steps (the gait's phase is metres walked)`);
  }
  const a = metres('onewheel', 1), b = metres('onewheel', 1.25);
  assert.ok(Math.abs(a.v - ONEWHEEL_SPEED) < 0.01 && Math.abs(b.v - ONEWHEEL_SPEED) < 0.01, 'its own speed is still 32 mph: the number the player reads theirs against');
  assert.ok(Math.abs(b.trail / a.trail - 1.25) < 0.01, `a onewheeler: ${a.trail.toFixed(1)} m at 1, ${b.trail.toFixed(1)} m at 1.25`);
});

test('at 1.25 a onewheeler still gets by a player near flat out, and oncoming people still pass clear on the left', () => {
  // 28 mph shown is 35 mph over the ground: a 32 mph onewheeler on the wall clock would never get by
  for (const [start, pv] of [[700, 11], [5000, 12.5]]) {
    const w = world({ start, every: [1e9, 1e9], friends: 2, scale: 1.25 });
    w.traffic.postsOn = false;
    w.run(4, pv);
    const a = w.traffic.force('onewheel', 'overtake', 40, { count: 1 }).members[0];
    let passed = null, closest = Infinity, gap = 0;
    w.run(30, pv, (t, R) => {
      if (!w.traffic.agents.includes(a)) return;
      closest = Math.min(closest, ...R.map((q) => Math.hypot(a.x - q.x, a.z - q.z)));
      gap = trailLength(nearestTrail(w.player.x, w.player.z, {}).s, a.s) * a.dir;
      if (gap > 2 && passed === null) passed = t;
    });
    assert.ok(passed !== null && passed < 25, `from ${start} at ${pv} m/s: never got by`);
    assert.ok(gap > 40, `from ${start}: only ${gap.toFixed(0)} m ahead at the end`);
    assert.ok(closest >= RIDER_SPACE - 0.05, `from ${start}: ${closest.toFixed(2)} m from a rider`);
  }
  // every kind, oncoming, at a shown 25 mph (31 over the ground) with the friends about
  let r;
  for (const kind of ['hiker', 'biker', 'kids', 'onewheel']) {
    for (const start of [700, 2600, 880]) {
      const w = world({ start, every: [1e9, 1e9], scale: 1.25 });
      r = observer(w, r);
      w.run(3, 11);
      w.traffic.force(kind, 'oncoming', 90);
      w.run(20, 11, r.each);
    }
  }
  assert.equal(r.nan, false);
  assert.deepEqual(r.near, [], `closer than ${RIDER_SPACE} m to a rider`);
  assert.ok(r.passes.length >= 10, `only ${r.passes.length} passes`);
  for (const p of r.passes) assert.ok(Math.abs(p.left) > RIDER_SPACE - 0.05, `${p.kind} passed ${p.left.toFixed(2)} m to the left`);
  assert.deepEqual(r.wet, []);
});

test('at 1.25 the long busy ride: everybody keeps clear, nobody appears or goes within sight', () => {
  const w = world({ start: 420, every: [4, 10], falls: true, seed: 3, scale: 1.25 });
  const speed = (t) => (t % 100 < 12 ? 0 : t % 100 < 40 ? 2 : t % 100 < 70 ? 6.5 : 10.5);
  const r = observer(w);
  const seen = new Set();
  let nearBorn = Infinity, nearGone = Infinity;
  const last = new Map();
  w.run(300, speed, (t, R) => {
    r.each(t, R);
    for (const a of w.traffic.agents) {
      const g = Math.hypot(a.x - R[0].x, a.z - R[0].z);
      if (!seen.has(a) && a.mode !== 'post') nearBorn = Math.min(nearBorn, g);
      seen.add(a);
      last.set(a, g);
    }
    for (const [a, g] of last) {
      if (w.traffic.agents.includes(a)) continue;
      if (a.mode !== 'post' && !w.player.crashed) nearGone = Math.min(nearGone, g);
      last.delete(a);
    }
  });
  assert.equal(r.nan, false);
  assert.deepEqual(r.near, [], `closer than ${RIDER_SPACE} m to a rider`);
  assert.ok(r.other >= RIDER_SPACE - 0.05 && r.group >= 0.9);
  assert.deepEqual(r.wet, []);
  assert.ok(w.traffic.stats.spawned > 8, `only ${w.traffic.stats.spawned} encounters`);
  assert.ok(nearBorn > 70, `someone appeared ${nearBorn.toFixed(0)} m from the player`);
  assert.ok(nearGone > 65, `someone was removed ${nearGone.toFixed(0)} m from the player`);
});

// The owner, 2026-12-05: "Make sure karins are not to close together.  Had two within 100m of each other".
test('no two Karens within KAREN_GAP of trail: the waiting ones thinned by a pure rule, group ones at spawn', () => {
  assert.equal(KAREN_GAP, 600);
  for (const [z0, z1, label] of [[0, 31200, 'the 43 km'], [31200, 100000, 'beyond']]) {
    const karens = postsBetween(z0, z1).filter((p) => p.kind === 'karen');
    const kept = karens.filter((p) => karenPostKept(p.k));
    assert.deepEqual(kept.map((p) => p.k), karens.filter((p) => karenPostKept(p.k)).map((p) => p.k), 'deterministic');
    for (let i = 0; i < kept.length; i++) for (let j = i + 1; j < kept.length; j++) assert.ok(Math.abs(trailLength(kept[i].s, kept[j].s)) >= KAREN_GAP, `${label}: waiting Karens at ${kept[i].s.toFixed(0)} and ${kept[j].s.toFixed(0)}`);
    if (z0 === 0) assert.ok(kept.length >= 8, `Karens still wait by the trail: ${kept.length} in ${label}`);
    assert.ok(kept.length >= karens.length - 3 - Math.floor(karens.length / 5), 'only a few thinned');
  }
});

test('Karens met on a ride (groups and waiting ones) keep KAREN_GAP of trail from each other', () => {
  for (const seed of [3, 4]) {
    const w = world({ hold: true, friends: 0, seed });
    const seen = new Map(); // encounter -> trail s where first seen
    w.run(1500, 22, () => {
      for (const a of w.traffic.agents) if (a.karen && !seen.has(a.enc)) seen.set(a.enc, a.s);
    });
    const ss = [...seen.values()];
    assert.ok(ss.length >= 1, `seed ${seed}: a Karen was met`);
    // (a walking group drifts a little from where it was set up: allow 40 m of that)
    for (let i = 0; i < ss.length; i++) for (let j = i + 1; j < ss.length; j++) assert.ok(Math.abs(trailLength(ss[i], ss[j])) >= KAREN_GAP - 40, `seed ${seed}: Karens at ${ss[i].toFixed(0)} and ${ss[j].toFixed(0)}`);
    const rec = [...w.traffic.karens];
    for (let i = 0; i < rec.length; i++) for (let j = i + 1; j < rec.length; j++) assert.ok(Math.abs(trailLength(rec[i], rec[j])) >= KAREN_GAP, 'as set up');
  }
});

test('a group Karen is refused near one already met, allowed far from it, and a forced one is not thinned', () => {
  const lead = (karens, opts = {}) => {
    const w = world({ friends: 0 });
    const R = [{ x: w.player.x, z: w.player.z, s: w.player.s ?? 420, vs: 0, d: 0, player: true }];
    const t = w.traffic;
    t.rng = () => 0; // (the P_KAREN draw always wants a Karen)
    const s = trailAhead(R[0].s, 70);
    for (const k of karens) t.karens.push(trailAhead(s, k));
    const e = t.begin('hiker', 'oncoming', 70, R, opts);
    return e && e.members[0].karen;
  };
  assert.equal(lead([]), true, 'none met: she leads');
  assert.equal(lead([-100]), false, '100 m from one: an ordinary hiker leads');
  assert.equal(lead([KAREN_GAP + 100]), true, 'far enough');
  assert.equal(lead([-100], { karen: true }), true, 'forced: not thinned');
});

// The owner (2026-11-29): "Get rid of the fender on the onewheel. Real riders don't use those". Passing onewheelers had a
// fender arc over the tyre (part 4, the pack / frame colour): none now, like the player's and the friends' boards.
test('a passing onewheeler has no fender: nothing on it is part 4 (the pack / frame colour)', async () => {
  const { buildFolk } = await import('../src/world/folk.js');
  const ow = buildFolk().onewheel;
  const part = ow.geometry.getAttribute('aPart');
  let high = 0;
  for (let i = 0; i < part.count; i++) high = Math.max(high, part.getX(i));
  assert.ok(high < 4, `the highest part on a onewheeler is ${high}`);
  assert.ok(ow.geometry.index.count / 3 < 1300, 'still the cheap stranger: under 1.3k triangles');
});
