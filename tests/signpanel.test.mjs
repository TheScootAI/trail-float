// A sign's panel is solid, not just its post (the owner: "And if the rider hits a sign and not just
// the sign post they should go down."). land.js owns the one geometry (signPanel, SIGN_FACE_Z,
// signPanelHit): signs.js draws the panel from it and the physics runs a rider's body into it
// (signPanelCollide, skillplan.js skillPanelCollide). Every sign is checked, on both courses: the
// endless trail here, the Sidewinder-first course in a child process (setCourse must come before
// anything samples the world).
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import * as L from '../src/world/land.js';

const COURSE = process.env.TF_SIGNPANEL_COURSE || 'endless';
L.setCourse(COURSE);

const THREE = await import('three');
const { BoardSim } = await import('../src/rider/physics.js');
const { Buddy, RIDER_SPACE, separate } = await import('../src/rider/buddy.js');
const { skillSigns, skillCollide, skillPanelCollide } = await import('../src/world/skillplan.js');
const { autopilotSteer, autopilotThrottle, cruise, DT, inParts, MPH } = await import('./helpers.mjs');
const { world } = await import('./passersby-harness.mjs');
const { KINDS, START } = await import('../src/world/passersby.js');
const {
  SIGN_FACE_Z, TRAIL_HALF_WIDTH, groundHeight, nearestTrail, pumpSigns, signCollide, signFace, signPanel, signPanelCollide, signPanelHit, surfaceHeight,
  trailAhead, trailBridgeSigns, trailDX, trailFlowSigns, trailheadSigns, trailHillSigns, trailLongSigns, trailSigns, trailSlowSigns, trailSteepSigns, trailX, tutorialSigns,
  signLane, signsAbout,
} = L;

const END = 31200;
const BOARD_R = 0.2; // physics.js: the board's footprint, and the rider's body's against a panel
const BODY = [0.25, 1.85]; // physics.js BODY_LOW, BODY_TOP: the rider's body over the ground under the board
const signs = [
  ...trailSigns(0, END), ...tutorialSigns(), ...pumpSigns(0, END), ...trailSteepSigns(0, END), ...trailLongSigns(0, END), ...trailHillSigns(0, END),
  ...trailheadSigns(0, END), ...trailSlowSigns(0, END), ...trailBridgeSigns(0, END), ...trailFlowSigns(0, END), ...skillSigns(0, END),
];
// the rides past every sign (the autopilot, the friends): the whole 31 km here; on the Sidewinder-first course the
// Sidewinder at its start (the static checks above cover all of that course's signs as well)
const ridden = signs.filter((g) => COURSE === 'endless' || g.s < 2200);
const isSkill = (g) => g.kind === 'skills';
const panelOf = (g) => (isSkill(g) ? skillPanelCollide : signPanelCollide);
const postOf = (g) => (isSkill(g) ? skillCollide : signCollide);
const name = (g) => `${COURSE}: ${signFace(g)} sign at s ${g.s.toFixed(0)}`;
const SIGNS = { kind: 'sign', collide: signCollide, panel: signPanelCollide }; // (as world/signs.js Signs is)
const SKILLS = { kind: 'sign', collide: skillCollide, panel: skillPanelCollide }; // (as world/skills.js Skills is)

/** The panel as signs.js stands it: three's own matrix (Signs.update) on the quad (faceGeometry). */
function meshPanel(g) {
  const P = signPanel(signFace(g));
  const m = new THREE.Matrix4().compose(new THREE.Vector3(g.x, groundHeight(g.x, g.z), g.z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), g.yaw), new THREE.Vector3(1, 1, 1));
  const at = (u, y, n = 0) => new THREE.Vector3(u, y, SIGN_FACE_Z + n).applyMatrix4(m);
  return { P, at, normal: new THREE.Vector3(0, 0, 1).transformDirection(m) };
}

test(`${COURSE}: every kind of sign is there, and the panel sizes are the drawn ones`, () => {
  const kinds = new Set(signs.map((g) => signFace(g).replace(/-(left|right)$/, '')));
  for (const k of ['sharp', 'hairpin', 'tut-lean', 'tut-bonk', 'pump', 'steep', 'longsteep', 'grandhill', 'trailhead', 'ford', 'boulders', 'split', 'bridge', 'skills']) assert.ok(kinds.has(k), `no ${k} sign in ${END} m`);
  const warn = signPanel('hairpin-left');
  const tut = signPanel('skills');
  assert.deepEqual([warn.w, warn.h, warn.bottom, warn.top].map((v) => +v.toFixed(3)), [1, 1.4, 1.3, 2.7]);
  assert.deepEqual([tut.w, tut.h, tut.bottom, tut.top].map((v) => +v.toFixed(3)), [1.2, 1.68, 1, 2.68]);
  // a rider standing on the board reaches every panel: nothing on level ground passes under one
  assert.ok(BODY[1] > Math.max(warn.bottom, tut.bottom) + 0.4);
});

test(`${COURSE}: a flow section's sign is a sign like the rest: its panel solid, a lane round it, the traffic looks`, { skip: COURSE !== 'endless' && 'no flow section on this course' }, () => {
  // (it was missing from nearSigns: the body went through its panel and friends had no lane by it)
  const flow = trailFlowSigns(0, 50000);
  assert.ok(flow.length >= 2, 'the flow sections have their signs');
  const out = {};
  for (const g of flow) {
    const { P, at } = meshPanel(g);
    const yMid = at(0, (P.bottom + P.top) / 2).y;
    const p = at(0.4 * (P.w / 2), 0, 0.1);
    assert.ok(signPanelCollide(p.x, p.z, BOARD_R, yMid - 0.3, yMid + 0.3, out, p.x, p.z), `${name(g)}: its panel is not solid`);
    assert.ok(Number.isFinite(signLane(g.s, g.side)), `${name(g)}: no lane by it`);
    assert.ok(signsAbout(g.z), `${name(g)}: the traffic does not see it`);
  }
});

test(`${COURSE}: the panel that collides is the panel that is drawn, at every sign`, () => {
  const out = {};
  for (const g of signs) {
    const { P, at, normal } = meshPanel(g);
    const panel = panelOf(g);
    const yMid = at(0, (P.bottom + P.top) / 2).y;
    for (const f of [-0.85, -0.4, 0.4, 0.85]) {
      // 0.1 m in front of the face, on the mesh: hit, and pushed out along the mesh's own normal
      const p = at((f * P.w) / 2, 0, 0.1);
      assert.ok(panel(p.x, p.z, BOARD_R, yMid - 0.3, yMid + 0.3, out, p.x, p.z), `${name(g)}: no panel at ${f} of its width`);
      assert.ok(Math.abs(out.nx * normal.x + out.nz * normal.z - 1) < 1e-6 && Math.abs(out.depth - (BOARD_R - 0.1)) < 1e-6, `${name(g)}: pushed the wrong way`);
      // and behind it, from behind: out of the back
      const b = at((f * P.w) / 2, 0, -0.1);
      assert.ok(panel(b.x, b.z, BOARD_R, yMid - 0.3, yMid + 0.3, out, b.x, b.z));
      assert.ok(out.nx * normal.x + out.nz * normal.z < -0.999, `${name(g)}: the back pushes forward`);
    }
    // beyond each edge of the drawn panel: nothing (the radius counted)
    for (const sgn of [-1, 1]) {
      const p = at(sgn * (P.w / 2 + BOARD_R + 0.02), 0, 0);
      assert.equal(panel(p.x, p.z, BOARD_R, yMid - 0.3, yMid + 0.3, out, p.x, p.z), null, `${name(g)}: solid past its edge`);
    }
    // under its lower edge, or over its top: nothing
    const p = at(0.3 * P.w, 0, 0.05);
    const foot = groundHeight(g.x, g.z);
    assert.equal(panel(p.x, p.z, BOARD_R, foot, foot + P.bottom - 0.01, out, p.x, p.z), null, `${name(g)}: solid under its lower edge`);
    assert.equal(panel(p.x, p.z, BOARD_R, foot + P.top + 0.01, foot + 4, out, p.x, p.z), null, `${name(g)}: solid over its top`);
    assert.ok(panel(p.x, p.z, BOARD_R, foot + P.bottom + 0.01, foot + 4, out, p.x, p.z), `${name(g)}: not solid just over its lower edge`);
    // the post is still the post (and a panel's lookup is the post's own neighbourhood)
    assert.ok(postOf(g)(g.x + 0.05, g.z, 0.2, out), `${name(g)}: its post is not solid`);
    assert.equal(signPanelHit(g, p.x, p.z, BOARD_R, foot, foot + 4, out, p.x, p.z), out);
  }
});

test(`${COURSE}: no sign's panel stands where anyone rides the trail`, () => {
  // the tread (TRAIL_HALF_WIDTH either side of the centre line) for 25 m either side of every sign, a body on it
  const out = {};
  let closest = Infinity;
  for (const g of signs) {
    const panel = panelOf(g);
    for (let d = -25; d <= 25; d += 0.25) {
      const q = trailAhead(g.s, d);
      const k = trailDX(q);
      const inv = 1 / Math.sqrt(1 + k * k);
      for (let off = -TRAIL_HALF_WIDTH; off <= TRAIL_HALF_WIDTH + 1e-9; off += 0.1) {
        const x = trailX(q) + inv * off;
        const z = q - k * inv * off;
        const y = groundHeight(x, z);
        assert.equal(panel(x, z, BOARD_R, y + BODY[0], y + BODY[1], out, x, z), null, `${name(g)}: its panel is over the tread ${off.toFixed(1)} m off the centre line, ${d} m of trail from it`);
      }
    }
    // how far its panel stands from the centre line (the inner edge)
    const { P, at } = meshPanel(g);
    const nt = {};
    for (let f = -1; f <= 1; f += 0.05) {
      const p = at((f * P.w) / 2, 0);
      nearestTrail(p.x, p.z, nt);
      closest = Math.min(closest, Math.abs(nt.d));
    }
  }
  assert.ok(closest > TRAIL_HALF_WIDTH + BOARD_R + 0.15, `a panel ${closest.toFixed(2)} m from the centre line`);
});

/**
 * Ride straight at sign g's panel at `mph`, from `lead` m out, aiming `f` of its half width toward the
 * tread (clear of the post), heading back down its face (`back`: into its back) and riding switch
 * (`sw` -1) or not. Returns { crashed, cause, v (m/s at the crash) }.
 */
function rideAt(g, mph, { f = 0.7, back = false, sw = 1, colliders = [SIGNS, SKILLS], lead = 3 } = {}) {
  const { P, at, normal } = meshPanel(g);
  const towardTread = g.side; // the panel's half that reaches toward the tread: its width (cos yaw, -sin yaw) points back across it, facing down the trail
  const nt = {};
  assert.ok(Math.abs(nearestTrail(at(towardTread * (P.w / 2), 0).x, at(towardTread * (P.w / 2), 0).z, nt).d) < Math.abs(nearestTrail(at(-towardTread * (P.w / 2), 0).x, at(-towardTread * (P.w / 2), 0).z, nt).d), `${name(g)}: which end is inner`);
  const aim = at(towardTread * f * (P.w / 2), 0);
  const into = back ? 1 : -1; // along the face's normal: into the face is against it
  const hx = normal.x * into;
  const hz = normal.z * into;
  const sim = new BoardSim(colliders, g.s);
  sim.obstacles = false;
  sim.wobbleFalls = false;
  sim.x = aim.x - hx * lead;
  sim.z = aim.z - hz * lead;
  sim.y = sim.fy = sim.groundY = surfaceHeight(sim.x, sim.z);
  sim.yaw = Math.atan2(hx * sw, hz * sw); // (riding switch the nose points back)
  sim.moveYaw = sim.yaw;
  sim.travelSign = sw;
  const v = (sw * mph) / MPH;
  let cause = '';
  let at0 = 0;
  sim.onCrash = (c, vv) => {
    cause = c;
    at0 = vv;
  };
  sim.v = v;
  for (let t = 0; t < (lead + 3) / Math.abs(v) && !sim.crashed; t += DT) {
    sim.v = v; // (held: the motor's own pace is not what is tested)
    sim.step(DT, { thr: 0, steer: 0, jump: false });
  }
  return { crashed: sim.crashed, cause, v: at0, sim };
}

test(`${COURSE}: riding into a panel is a fall, cause 'sign', at 8, 15, 25 and 32 mph, either way and riding switch`, () => {
  // a sign of each size on open ground, and one on a mountain's switchback (where the trail runs across z)
  const picks = [signs.find((g) => g.severity === 'sharp'), signs.find((g) => g.severity === 'hairpin' && Math.abs(trailDX(g.s)) > 1), signs.find((g) => g.kind === 'tut-steer'), signs.find(isSkill), signs.find((g) => g.kind === 'ford')];
  for (const g of picks) {
    assert.ok(g, 'a sign to ride at');
    for (const mph of [8, 15, 25, 32]) {
      for (const opt of [{}, { back: true }, { sw: -1 }, { sw: -1, back: true }]) {
        const r = rideAt(g, mph, opt);
        assert.ok(r.crashed, `${name(g)}: rode through its panel at ${mph} mph ${JSON.stringify(opt)}`);
        assert.equal(r.cause, 'sign');
        assert.ok(Math.abs(Math.abs(r.v) * MPH - mph) < 0.5, `${name(g)}: hit it at ${(Math.abs(r.v) * MPH).toFixed(1)} mph, not ${mph}`);
      }
    }
    // the panel, not the post: with the post alone the same line goes by
    const posts = { kind: 'sign', collide: isSkill(g) ? skillCollide : signCollide };
    assert.equal(rideAt(g, 15, { colliders: [posts] }).crashed, false, `${name(g)}: the line hits its post`);
    // ... and just past its inner edge the same ride goes by too
    const P = signPanel(signFace(g));
    assert.equal(rideAt(g, 15, { f: 1 + (BOARD_R + 0.05) / (P.w / 2) }).crashed, false, `${name(g)}: hit beside its panel`);
    // slower than a fall (CRASH_TREE, 7.2 mph) it is a bump: stopped, still up
    const slow = rideAt(g, 5);
    assert.equal(slow.crashed, false);
  }
});

test(`${COURSE}: every sign's panel stops a rider, and the autopilot rides past every one`, () => {
  for (const g of signs) {
    const r = rideAt(g, 15);
    assert.ok(r.crashed && r.cause === 'sign', `${name(g)}: rode through its panel`);
  }
  // down the trail past every sign as the menu's autopilot rides it, solid signs and all
  const sims = ridden.filter((g) => g.s > 60).map((g) => {
    const sim = new BoardSim([SIGNS, SKILLS], trailAhead(g.s, -40));
    sim.obstacles = false;
    sim.wobbleFalls = sim.slowFalls = sim.rutFalls = false;
    return [g, sim];
  });
  for (const [g, sim] of sims) {
    const nt = {};
    for (let t = 0; t < 20 && !sim.crashed; t += DT) {
      sim.step(DT, { thr: autopilotThrottle(sim, cruise(9)(sim)), steer: autopilotSteer(sim), jump: false });
      if (nearestTrail(sim.x, sim.z, nt).s > trailAhead(g.s, 15)) break;
    }
    assert.ok(!sim.crashed || sim.crashCause !== 'sign', `${name(g)}: the autopilot rode into it`);
  }
});

/** Two friends (buddy.js) along with a player on autopilot at `speed` from 60 m before sign g; `into`: the player rides into its panel there and lies, for `after` s. Every sign is solid. */
function rideWithFriends(g, speed, { into = false, after = 0 } = {}) {
  const colliders = [SIGNS, SKILLS];
  const player = new BoardSim(colliders, trailAhead(g.s, -60));
  player.obstacles = false;
  player.wobbleFalls = player.slowFalls = player.rutFalls = false;
  const buddies = [0, 1].map((i) => {
    const b = new Buddy(i, colliders);
    b.place(player);
    b.nextFall = Infinity;
    return b;
  });
  const out = {};
  const nt = {};
  let down = 0;
  for (let t = 0; t < 40; t += DT) {
    const at = nearestTrail(player.x, player.z, nt).s;
    if (into && !player.crashed && at > trailAhead(g.s, -5)) {
      // off the trail and straight into the panel (rideAt's line), as a rider who misjudges the bend would
      const r = rideAt(g, speed * MPH, { lead: 3 });
      assert.ok(r.crashed && r.cause === 'sign');
      Object.assign(player, { x: r.sim.x, z: r.sim.z, y: r.sim.y, fy: r.sim.fy, groundY: r.sim.groundY, yaw: r.sim.yaw, moveYaw: r.sim.yaw });
      player.crash('sign');
    }
    if (!player.crashed) player.step(DT, { thr: autopilotThrottle(player, cruise(speed)(player)), steer: autopilotSteer(player), jump: false });
    else player.step(DT, { thr: 0, steer: 0 });
    for (const b of buddies) b.step(DT, player, player);
    separate(player, buddies.map((b) => b.sim));
    for (const b of buddies) {
      const s = b.sim;
      assert.ok(!s.crashed || s.crashCause !== 'sign', `${name(g)}: a friend rode into it (${b.state})`);
      assert.equal(signPanelHit(g, s.x, s.z, BOARD_R, s.y + BODY[0], s.y + BODY[1], out, s.x, s.z), null, `${name(g)}: a friend inside its panel (${b.state})`);
    }
    if (player.crashed && (down += DT) > after) break;
    if (!into && at > trailAhead(g.s, 20)) break;
  }
  if (!into) assert.ok(!player.crashed || player.crashCause !== 'sign', `${name(g)}: the player rode into it`);
  return player;
}

for (const { part, items } of inParts(ridden.filter((q) => q.s > 120), COURSE === 'endless' ? 3 : 1)) test(`${COURSE}: two friends ride past every sign without touching one (${part})`, () => {
  for (const g of items) rideWithFriends(g, 8);
});

test(`${COURSE}: two friends ride past the signs they slow at as fast, and come back to a rider who hit one`, () => {
  // faster (12 m/s, the friends' own top) past the ones they stop or slow at: steep drops, long steeps, hairpins
  for (const g of ridden.filter((q) => q.s > 120 && (["steep", "longsteep", "grandhill"].includes(q.kind) || q.severity === "hairpin"))) rideWithFriends(g, 12);
  // the player down at the foot of a sign: they come back to the body, and keep off the panel
  const seen = new Set();
  for (const g of ridden.filter((q) => q.s > 120 && !seen.has(signFace(q)) && seen.add(signFace(q)))) {
    const p = rideWithFriends(g, 6.7, { into: true, after: 12 });
    assert.ok(p.crashed);
  }
});

test(`${COURSE}: the trail traffic goes round every panel, never through one`, () => {
  // every kind met every way it can be, at a sign of each kind past the traffic's START (one on a mountain's switchbacks)
  const out = {};
  const seen = new Set();
  const picks = signs.filter((g) => g.s > START + 80 && !seen.has(signFace(g)) && seen.add(signFace(g)));
  assert.ok(picks.length >= 10, `${picks.length} kinds of sign`);
  let met = 0;
  const bad = [];
  let squeezed = 0;
  for (const g of picks) {
    for (const [kind, K] of Object.entries(KINDS)) {
      for (const mode of K.modes) {
        if (mode === 'post') continue; // (a ranger stands at a spot: spotFree, as everyone's lane is)
        const pv = mode === 'overtake' ? Math.max(0.8, K.speed[0] - 3) : mode === 'ahead' ? K.speed[1] + 2.5 : 6;
        const w = world({ start: trailAhead(g.s, mode === 'overtake' ? -20 : -45), friends: 0, every: [1e9, 1e9] });
        w.run(0.5, pv);
        w.traffic.force(kind, mode, mode === 'overtake' ? 30 : mode === 'ahead' ? 25 : 70);
        w.run(18, pv, () => {
          for (const a of w.traffic.agents) {
            if (Math.abs(a.z - g.z) > 3) continue;
            met++;
            if (signPanelHit(g, a.x, a.z, 0.25, -Infinity, Infinity, out)) {
              // (the one exception: squeezed between a rider and a sign, never being on top of a rider is the last word)
              const rider = Math.min(...w.riders.map((r) => Math.hypot(r.x - a.x, r.z - a.z)));
              if (rider < RIDER_SPACE + 0.15) squeezed++;
              else bad.push(`${name(g)}: a ${kind} (${mode}) ${a.d.toFixed(2)} m off the line, ${out.depth.toFixed(2)} in, a rider ${rider.toFixed(2)} m away`);
            }
          }
        });
      }
    }
  }
  assert.ok(met > 500, `the traffic met the signs only ${met} times`);
  assert.deepEqual([...new Set(bad)], []);
  assert.ok(squeezed < met / 100, `squeezed against a panel ${squeezed} times of ${met}`);
});

test(`${COURSE}: a fall at a panel gets up on the trail, clear of the sign`, () => {
  const g = signs.find((q) => q.severity === 'sharp');
  const r = rideAt(g, 15);
  assert.ok(r.crashed);
  r.sim.respawn();
  const out = {};
  const y = r.sim.y;
  assert.equal(signPanelCollide(r.sim.x, r.sim.z, BOARD_R, y + BODY[0], y + BODY[1], out, r.sim.x, r.sim.z), null, 'got up inside the panel');
  assert.equal(signCollide(r.sim.x, r.sim.z, BOARD_R, out), null, 'got up on the post');
  // ... and wherever a ride is started or reset (Start at, a respawn: BoardSim.reset, a slow area's lane included), never inside a sign
  const sim = new BoardSim([], 0);
  for (const g of signs) {
    for (let d = -3; d <= 3; d += 0.5) {
      sim.reset(trailAhead(g.s, d));
      assert.equal(panelOf(g)(sim.x, sim.z, BOARD_R, sim.y + BODY[0], sim.y + BODY[1], out, sim.x, sim.z), null, `${name(g)}: a ride reset ${d} m from it starts in its panel`);
      assert.equal(postOf(g)(sim.x, sim.z, BOARD_R, out), null);
    }
  }
});

if (COURSE === 'endless') {
  test('the same on the Sidewinder-first course (land.js setCourse, its own process)', () => {
    // (plain node, not --test, and without the runner's NODE_TEST_CONTEXT: a nested runner would run nothing)
    const env = { ...process.env, TF_SIGNPANEL_COURSE: 'sidewinder' };
    delete env.NODE_TEST_CONTEXT;
    // (TAP asked for by name: a plain `node file` prints TAP on Node 20 and 22 but the spec reporter from Node 23 on.
    // Either is read, in case a reporter is forced from outside: "ok 3 - sidewinder: ..." / "# fail 0", or "✔ sidewinder: ..." / "ℹ fail 0")
    const r = spawnSync(process.execPath, ['--test-reporter=tap', fileURLToPath(import.meta.url)], { env, encoding: 'utf8', maxBuffer: 1 << 26 });
    const text = r.stdout + r.stderr;
    const passed = (text.match(/^\s*(?:ok \d+ - |\u2714 )sidewinder: /gm) || []).length;
    assert.ok(r.status === 0 && /^(?:# |\u2139 )fail 0$/m.test(text) && passed >= 7, `the Sidewinder-first course: ${passed} passed\n` + text.split('\n').filter((l) => /not ok|\u2716|error|assert/i.test(l)).slice(0, 12).join('\n'));
  });
}
