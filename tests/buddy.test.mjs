// Friends on the ride (src/rider/buddy.js). The owner: "It is not a race, we are friends
// on an adventure ride together. They are a little ahead of me the whole time. Come to you
// when you fall ... maybe they even fall once in a while and if I don't wait for them they
// will catch up eventually and get back in front."
import test from 'node:test';
import assert from 'node:assert/strict';
import { BoardSim } from '../src/rider/physics.js';
import { Buddy, CLOSE_FLOOR, CLOSE_FROM, CLOSE_TO, closeness, leadAt, RIDER_SPACE, separate, sideAt } from '../src/rider/buddy.js';
import { world } from './passersby-harness.mjs';
import { nearestTrail, trailHeading } from '../src/world/land.js';
import { autopilotSteer, autopilotThrottle, cruise, DT, offLine } from './helpers.mjs';
import { slowZone } from '../src/world/slowplan.js';

/** A player on autopilot with two buddies. `speed(t)` is the player's target speed. */
function group(start, falls = false, yields = false, ponders = false) {
  const player = new BoardSim([], start);
  player.wobbleFalls = false; // (a scripted player holding 10.5 m/s through a speed wobble would go down: the group is what this tests; physics.js "Consequence")
  const buddies = [new Buddy(0), new Buddy(1)];
  for (const b of buddies) {
    b.place(player);
    b.mates = buddies.filter((o) => o !== b);
    if (!falls) b.nextFall = Infinity;
    if (!yields) b.yieldIn = Infinity;
    if (!ponders) b.thinks = false; // (stopping to look at a steep drop has its own tests, in steepdrop.test.mjs)
  }
  const run = (seconds, speed, each, body) => {
    for (let t = 0; t < seconds; t += DT) {
      if (!player.crashed) player.step(DT, { thr: autopilotThrottle(player, cruise(typeof speed === 'function' ? speed(t) : speed)(player)), steer: autopilotSteer(player) });
      else player.step(DT, { thr: 0, steer: 0 });
      for (const b of buddies) b.step(DT, player, body);
      if (each) each(t);
    }
  };
  return { player, buddies, run };
}
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

test('buddies ride a little ahead at any speed, one behind the other, and stay on the trail', () => {
  // (a friend has a pace of its own, about 17 to 19 mph: a slower player is ridden away from, see below)
  for (const speed of [3, 7, 10.5]) {
    const g = group(1770); // (a stretch with no steep drop in it: everybody slows right down for one. It was 1500 until the drop at 1345 moved to 1712 to make room for the pump track)
    g.run(8, speed);
    let minGap = Infinity;
    let maxGap = -Infinity;
    let off = 0;
    g.run(45, speed, () => {
      for (const b of g.buddies) {
        minGap = Math.min(minGap, b.gap);
        maxGap = Math.max(maxGap, b.gap);
        if (b.age - b.waitedAt > 8) off = Math.max(off, offLine(b.sim.x, b.sim.z)); // (a friend pulled over stands off the tread)
        assert.equal(b.sim.crashed, false, `${speed} m/s: a buddy wiped out (${b.sim.crashCause})`);
      }
    });
    assert.ok(minGap > (speed > 10 ? 1.5 : 2.5) && maxGap < (speed > 10 ? 18 : 170), `${speed} m/s: between ${minGap.toFixed(1)} and ${maxGap.toFixed(1)} m ahead`);
    assert.ok(off < 1.5, `${speed} m/s: a buddy strayed ${off.toFixed(2)} m from the centre line`);
    if (speed > 10) assert.ok(g.buddies[1].gap > g.buddies[0].gap, 'in file, not on top of each other');
  }
});

test('when you stop, they stop a little way ahead and wait; when you go, they go', () => {
  const g = group(700);
  g.run(12, 7);
  g.run(14, 0);
  for (const b of g.buddies) {
    assert.ok(Math.abs(b.sim.v) < 0.3, `still rolling at ${b.sim.v.toFixed(2)} m/s`);
    assert.ok(b.gap > 4 && b.gap < 80, `waiting ${b.gap.toFixed(1)} m ahead`);
  }
  g.run(12, 7);
  for (const b of g.buddies) assert.ok(b.sim.v > 5 && b.gap > 3, 'off again, in front');
});

test('when you fall, they come back to you; when you are up, they lead again', () => {
  const g = group(250);
  g.run(12, 7);
  g.player.crash('rock');
  // the rider is thrown clear of the board: the friends come to the rider, and stop short of them
  const body = { x: g.player.x + Math.sin(g.player.yaw) * 4, z: g.player.z + Math.cos(g.player.yaw) * 4 };
  // (only while closing in: a friend riding 5 m ahead can be right where the rider lands, at the moment of the fall)
  let closest = Infinity;
  const was = g.buddies.map((b) => dist(b.sim, body));
  g.run(
    14,
    0,
    () =>
      g.buddies.forEach((b, i) => {
        const d = dist(b.sim, body);
        if (d < was[i]) closest = Math.min(closest, d);
        was[i] = d;
      }),
    body,
  );
  assert.ok(closest > 1.5, `a friend rode within ${closest.toFixed(1)} m of the fallen rider`);
  for (const b of g.buddies) {
    assert.equal(b.state, 'return');
    assert.ok(dist(b.sim, body) < 6.5, `${dist(b.sim, body).toFixed(1)} m from the fallen rider`);
    assert.ok(Math.abs(b.sim.v) < 0.4, 'and standing by');
    assert.equal(b.sim.crashed, false);
  }
  g.player.respawn();
  // up again but not moving yet: they turn to face the way on, and wait
  g.run(6, 0);
  for (const b of g.buddies) {
    const facing = Math.cos(b.sim.yaw - trailHeading(nearestTrail(b.sim.x, b.sim.z, {}).s));
    assert.ok(facing > 0.9 && Math.abs(b.sim.v) < 0.3 && b.gap > 2, `waiting ahead, facing up the trail (${facing.toFixed(2)}, ${b.gap.toFixed(1)} m)`);
  }
  g.run(18, 7);
  for (const b of g.buddies) assert.ok(b.gap > 3 && b.gap < 80 && b.state === 'lead', `back in front (${b.gap.toFixed(1)} m, ${b.state})`);
});

test('a buddy who falls gets up, catches a rider who did not wait, and takes the front again', () => {
  for (const speed of [7, 10.5]) {
    const g = group(1200);
    g.run(10, speed);
    const b = g.buddies[0];
    let fell = '';
    b.onFall = (cause) => (fell = cause);
    b.sim.crash('rock');
    assert.equal(fell, 'rock');
    assert.equal(b.state, 'down');
    let behind = 0;
    let backInFront = null;
    g.run(70, speed, (t) => {
      behind = Math.min(behind, b.gap);
      if (backInFront === null && b.state === 'lead' && b.gap > 2.5) backInFront = t;
    });
    assert.ok(behind < -3, `${speed} m/s: the rider got ${(-behind).toFixed(0)} m ahead while the buddy was down`);
    assert.ok(backInFront !== null && backInFront < 60, `${speed} m/s: back in front after ${backInFront?.toFixed(0)} s`);
    assert.equal(b.sim.crashed, false);
  }
});

test('a rider who passes a buddy is followed for a while, not sprinted past back to the front', () => {
  for (const speed of [7, 10.5]) {
    const g = group(1800);
    g.run(10, speed);
    const b = g.buddies[0];
    // the player "sends it": drops the buddy a few metres behind, at the same speed
    const ps = nearestTrail(g.player.x, g.player.z, {}).s;
    b.sim.reset(ps - 3);
    b.sim.v = g.player.v;
    let minGap = Infinity;
    let maxGap = -Infinity;
    g.run(6, speed, () => {
      minGap = Math.min(minGap, b.gap);
      maxGap = Math.max(maxGap, b.gap);
    });
    assert.ok(b.state === 'follow' && b.gap < 0 && b.gap > -15, `${speed} m/s: after 6 s the buddy is ${b.gap.toFixed(1)} m (${b.state})`);
    assert.ok(maxGap < 1, `${speed} m/s: the buddy sprinted back in front (${maxGap.toFixed(1)} m)`);
    assert.equal(b.mustChase, false);
    // when you stop, a follower stops too
    g.run(16, 0);
    assert.ok(Math.abs(b.sim.v) < 0.3 && b.gap < 3 && b.gap > -12, `waiting ${b.gap.toFixed(1)} m`);
    // a long time later, riding steadily, they edge back in front
    g.run(40, speed);
    assert.ok(b.gap > 1, `${speed} m/s: still behind after 40 s (${b.gap.toFixed(1)} m)`);
    console.log(`  follow ${speed} m/s: gap range after pass ${minGap.toFixed(1)}..${maxGap.toFixed(1)}`);
  }
});

test('left to themselves they come off now and then, and the group still holds together', () => {
  const g = group(100, true);
  let falls = 0;
  for (const b of g.buddies) b.onFall = () => falls++;
  g.run(600, 7.5);
  assert.ok(falls >= 2 && falls <= 16, `${falls} buddy wipe-outs in ten minutes`);
  for (const b of g.buddies) assert.ok(Math.abs(b.gap) < 120, `a buddy is ${b.gap.toFixed(0)} m away after ten minutes`);
});

test('now and then a friend eases off so the player gets in front for a while, then comes back', () => {
  for (const speed of [10.5, 12]) {
    const g = group(100, false, true);
    g.run(6, speed);
    const behind = [0, 0]; // seconds spent behind the player, per buddy
    let eased = [false, false];
    let backAhead = [false, false];
    let worst = Infinity;
    g.run(180, speed, () => {
      g.buddies.forEach((b, i) => {
        assert.equal(b.sim.crashed, false);
        worst = Math.min(worst, b.gap);
        if (b.gap < 0) {
          behind[i] += DT;
          eased[i] = true;
        } else if (eased[i] && b.gap > 2) backAhead[i] = true;
      });
    });
    assert.ok(eased[0] && eased[1], `${speed} m/s: both friends should ease off at least once in three minutes`);
    assert.ok(backAhead[0] && backAhead[1], `${speed} m/s: and take the front again`);
    const share = (behind[0] + behind[1]) / 2 / 180;
    assert.ok(share > 0.1 && share < 0.6, `${speed} m/s: behind ${(share * 100).toFixed(0)}% of the time`);
    assert.ok(worst > -25, `${speed} m/s: dropped ${(-worst).toFixed(0)} m back`);
  }
});

test('a friend does not slow right down when you do: it gets ahead, realises and eases off, or pulls over and waits', () => {
  // the player cruises, then drops to a crawl for four minutes
  let sawEase = false;
  let sawWait = false;
  let maxGap = 0;
  let resumed = false;
  const g = group(100, false, false);
  g.run(10, 9);
  // right after slowing, a friend keeps going at its own pace
  g.run(4, 3);
  const fast = g.buddies.filter((b) => b.sim.v > 5).length;
  assert.ok(fast >= 1, 'a friend slowed right down with the player');
  let waitedOffTread = 0;
  g.run(240, 3, () => {
    for (const b of g.buddies) {
      maxGap = Math.max(maxGap, b.gap);
      assert.equal(b.sim.crashed, false);
      if (b.easing) sawEase = true;
      if (b.state === 'wait') {
        sawWait = true;
        waitedOffTread = Math.max(waitedOffTread, Math.abs(nearestTrail(b.sim.x, b.sim.z, {}).d));
      } else if (sawWait && b.gap < 20 && b.sim.v > 2) resumed = true;
    }
  });
  assert.ok(maxGap > 34, `the friends never got ahead (${maxGap.toFixed(0)} m)`);
  assert.ok(sawEase, 'a friend never realised and eased off');
  assert.ok(sawWait, 'a friend never pulled over to wait');
  assert.ok(waitedOffTread > 1.2, `a waiting friend stood ${waitedOffTread.toFixed(1)} m from the centre line`);
  assert.ok(maxGap < 260, `got ${maxGap.toFixed(0)} m ahead: out of earshot for good`);
  assert.ok(resumed, 'the friend never set off again once the player arrived');
});

test('riders are solid: a friend is never inside the player or the other friend', async () => {
    // two boards on top of each other, and one nearly so
  const player = { x: 0, z: 0 };
  const a = { x: 0, z: 0.2, yaw: 0 };
  const b = { x: 0.1, z: 0.1, yaw: 0 };
  for (let i = 0; i < 30; i++) separate(player, [a, b]);
  assert.ok(Math.hypot(a.x - player.x, a.z - player.z) >= RIDER_SPACE - 0.02, 'friend a inside the player');
  assert.ok(Math.hypot(b.x - player.x, b.z - player.z) >= RIDER_SPACE - 0.02, 'friend b inside the player');
  assert.ok(Math.hypot(a.x - b.x, a.z - b.z) >= RIDER_SPACE - 0.02, 'the friends are inside each other');
  assert.deepEqual(player, { x: 0, z: 0 }, 'the player must never be moved');
  // a faster player rides through a group: nobody is ever closer than the spacing (a little slack for one step)
  for (const speed of [10.5, 12]) {
    const g = group(100, false, true);
    g.run(5, speed);
    let closest = Infinity;
    for (let t = 0; t < 120; t += DT) {
      g.run(DT, speed);
      for (const bd of g.buddies) {
        separate(g.player, g.buddies.map((x) => x.sim));
        closest = Math.min(closest, dist(bd.sim, g.player));
      }
    }
    assert.ok(closest > RIDER_SPACE - 0.1, `${speed} m/s: a friend came ${closest.toFixed(2)} m from the player`);
  }
});

// The owner, of the speed trial: "at the higher speed the other friends were closer and that was increasing
// the feeling as well, a little view blocking but that is ok". Friends come in as the player's speed rises.
test('closer at speed: the lead shrinks with the player\'s speed, monotonic, floored, unchanged under 12 mph', () => {
  assert.equal(closeness(0), 0);
  assert.equal(closeness(CLOSE_FROM), 0);
  assert.equal(closeness(CLOSE_TO), 1);
  assert.equal(closeness(30), 1);
  for (const base of [5, 8.5]) {
    assert.equal(leadAt(base, closeness(5.4)), base, 'unchanged at 12 mph and below');
    let prev = Infinity;
    for (let v = 0; v <= 14; v += 0.1) {
      const l = leadAt(base, closeness(v));
      assert.ok(l <= prev + 1e-9, `lead grew with speed at ${v.toFixed(1)} m/s`);
      assert.ok(l >= Math.min(base, CLOSE_FLOOR) && l > RIDER_SPACE * 2, `lead ${l.toFixed(2)} under the floor`);
      prev = l;
    }
  }
  assert.ok(Math.abs(leadAt(8.5, 1) - 5.1) < 0.01, 'the second friend keeps 60% at 20 mph');
  for (const side of [-0.55, 0.55]) assert.ok(Math.abs(sideAt(side, 0)) === 0.55 && Math.sign(sideAt(side, 1)) === Math.sign(side), 'sides keep their side');
  assert.ok(CLOSE_FLOOR >= 2 * RIDER_SPACE);
});

test('closer at speed: at 20 mph the friends hold nearer than at 12 mph, never clip, never fall, and keep to the sides', () => {
  const ride = (mph) => {
    const w = world({ start: 1770, friends: 2 });
    for (const b of w.buddies) {
      b.yieldIn = Infinity;
      b.thinks = false;
    }
    w.run(40, mph * 0.44704);
    let closest = Infinity;
    let sum = 0;
    let n = 0;
    let centre = 0;
    w.run(90, mph * 0.44704, () => {
      const p = w.player;
      const fx = Math.sin(p.yaw);
      const fz = Math.cos(p.yaw);
      for (const b of w.buddies) {
        assert.equal(b.sim.crashed, false, `${mph} mph: a friend wiped out (${b.sim.crashCause})`);
        const dx = b.sim.x - p.x;
        const dz = b.sim.z - p.z;
        closest = Math.min(closest, Math.hypot(dx, dz));
        const along = dx * fx + dz * fz;
        if (b.index === 1) {
          sum += along;
          n++;
        }
        if (along > 0 && along < 15 && Math.abs(dx * fz - dz * fx) < 0.35 && !slowZone(p.z, 20)) centre++; // (in a boulder garden everybody rides the one corridor, in single file: slowplan.js)
      }
      closest = Math.min(closest, Math.hypot(w.buddies[0].sim.x - w.buddies[1].sim.x, w.buddies[0].sim.z - w.buddies[1].sim.z));
    });
    return { closest, lead2: sum / n, centre: centre / (2 * n) };
  };
  const slow = ride(12);
  const fast = ride(20);
  assert.ok(fast.lead2 < 0.75 * slow.lead2 || fast.lead2 < 5.6, `the second friend rides ${fast.lead2.toFixed(1)} m ahead at 20 mph, ${slow.lead2.toFixed(1)} at 12`);
  assert.ok(fast.closest > RIDER_SPACE - 0.1 && slow.closest > RIDER_SPACE - 0.1, `riders came ${fast.closest.toFixed(2)} m apart`);
  assert.ok(fast.centre < 0.3, `a friend sat on the player's centre line ${(fast.centre * 100).toFixed(0)}% of the time`);
  const longRide = ride(22); // (22 mph: no wipe-outs, asserted inside)
  assert.ok(longRide.closest > RIDER_SPACE - 0.1);
});
