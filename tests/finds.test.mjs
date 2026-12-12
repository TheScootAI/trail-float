// Finds (src/world/finds.js; docs/features/stoke.md "Finds"): rail guards and bumpers lying on the trail that unlock their
// colours in the Workshop, and the unlock gating in boardstyle.js. The owner: "I like the idea of having to find railguard
// and bumpers that are different colors to unlock those colors in the workshop though!  It gives a reason to go down the
// side trails.  Maybe behind a cabin and what not as well."; then "you can make 2 standard colors available to start for
// both rail guards and bumpers and then you find the rest.  have one guard and one bumper like 200m into the trail so
// people see you can find them."; then (2026-12-12) "The lime bumpers came way to close to the first found item. Need to
// space these finds out so it takes a while to find them all".
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { allFinds, layAll, findAt, findsOn, findFor, hintFor, addFinds, REACH, FIND_Z_MAX } from '../src/world/finds.js';
import {
  PALETTE, STARTERS, LOCKABLE, ALL_UNLOCKED, CHARACTER, DEFAULT_STYLE, GUARD_COLORS, isUnlocked, parseUnlocks, serialiseUnlocks, parseStyle, normaliseStyle, railColor,
} from '../src/boardstyle.js';
import { nearestTrail, surfaceHeight, groundHeight, waterAt, trailLength, trailObstacles, tutorialSigns, trailCabins, cabinCollide, lookoutCollide, TRAIL_HALF_WIDTH } from '../src/world/land.js';
import { trailTrips } from '../src/world/tripplan.js';
import { sideTrailAt, trailSideTrails, sidePoint } from '../src/world/sidetrailplan.js';
import { BoardSim, steerToward } from '../src/rider/physics.js';
import { wrapAngle } from '../src/util.js';
import { autopilotSteer, cruise, DT, MPH } from './helpers.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const finds = layAll();

test('one find for every locked colour of each part (2 starters each), the start guard then the first bumper first, ids unique', () => {
  assert.deepEqual(STARTERS, ['#141518', '#f2f2ee']);
  assert.ok(STARTERS.includes(DEFAULT_STYLE.bumper), 'the default bumper is a starter');
  assert.equal(PALETTE.length, 18);
  assert.equal(LOCKABLE.length, 16);
  assert.equal(finds.length, 32);
  for (const part of ['rail', 'bumper']) {
    const mine = finds.filter((f) => f.part === part).map((f) => f.hex).sort();
    assert.deepEqual(mine, [...LOCKABLE].sort(), `${part}: one find for each locked colour`);
  }
  assert.equal(new Set(finds.map((f) => f.id)).size, finds.length);
  assert.deepEqual(finds.slice(0, 2).map((f) => [f.kind, f.part]), [['start', 'rail'], ['early', 'bumper']]);
  for (const f of finds) assert.equal(f.gone, false, `${f.id}: its anchor is there`);
  const kinds = {};
  for (const f of finds) kinds[f.kind] = (kinds[f.kind] || 0) + 1;
  assert.deepEqual(kinds, { start: 1, early: 1, side: 2, steep: 6, lake: 5, splitpre: 4, cabin: 3, brush: 1, lookout: 3, ford: 4, bridge: 1, gardenpre: 1 });
});

test('stable: the same ids, colours and places every time (pinned)', () => {
  const pin = finds.map((f) => `${f.id} ${f.name} ${f.x.toFixed(1)} ${f.z.toFixed(1)}`);
  assert.deepEqual(pin.slice(0, 4), ['start:0:rail Orange 32.7 188.1', 'early:0:bumper Lime -35.2 805.1', 'side:0:rail Teal 45.5 888.7', 'side:1:bumper Pink 41.4 1011.1']);
  assert.equal(pin[12], 'cabin:23L:rail Copper 6.4 11981.9');
  for (const f of finds) assert.ok(Math.abs(f.z - f.zHint) < 3, `${f.id}: lies ${f.z.toFixed(1)}, its hint says ${f.zHint}`);
  assert.ok(finds.every((f) => f.z < FIND_Z_MAX));
});

test('spread out (the owner: "Need to space these finds out so it takes a while to find them all"; "don\'t put two findables behind the same cabin"): the guard 200 m in, the first bumper far from it, two on the side trail, the main trail\'s 900 m apart', () => {
  const cabins = finds.filter((f) => f.kind === 'cabin').map((f) => f.which.replace(/[LR]$/, ''));
  assert.equal(new Set(cabins).size, cabins.length, `two finds at one cabin: ${cabins}`);
  assert.equal(cabins.length, 3);
  const group = (f) => (f.kind === 'side' ? 'side' : f.id);
  for (let a = 0; a < finds.length; a++) {
    for (let b = a + 1; b < finds.length; b++) {
      const p = finds[a];
      const q = finds[b];
      if (group(p) === group(q)) continue; // the side trail's two
      if ([p, q].some((f) => f.kind === 'side') && [p, q].some((f) => f.kind === 'early')) continue; // the side trail leaves the main trail by the first bumper
      assert.ok(Math.abs(p.z - q.z) >= 400 && Math.hypot(p.x - q.x, p.z - q.z) >= 400, `${p.id} (${p.z.toFixed(0)}) and ${q.id} (${q.z.toFixed(0)}) are under 400 m apart`);
    }
  }
  // the start pair: the guard 200 m in, the bumper well after it on the main trail (not the side trail)
  const [guard, bumper] = finds;
  assert.ok(guard.z > 150 && guard.z < 260, `the start guard at ${guard.z.toFixed(0)}`);
  assert.equal(bumper.kind, 'early');
  assert.ok(bumper.z - guard.z >= 500, `the first bumper is ${(bumper.z - guard.z).toFixed(0)} m past the guard`);
  assert.ok(bumper.z > 600 && bumper.z < 1000, `the first bumper at ${bumper.z.toFixed(0)}`);
  assert.ok(Math.abs(nearestTrail(bumper.x, bumper.z, {}).d) < TRAIL_HALF_WIDTH, 'on the main trail\'s tread');
  assert.equal(sideTrailAt(bumper.x, bumper.z, 6, {}), null, 'not on the side trail');
  // the side trail: two, far apart along it
  const sd = finds.filter((f) => f.kind === 'side');
  assert.equal(sd.length, 2);
  assert.ok(sd[1].u - sd[0].u > 140, 'the side trail\'s two are spaced out along it');
  // the main trail
  const main = finds.filter((f) => f.kind !== 'start' && f.kind !== 'side' && f.kind !== 'early');
  assert.equal(main.length, 28);
  const trips = trailTrips(0, FIND_Z_MAX + 2000);
  assert.ok(main[0].z - bumper.z >= 900, 'the first main-trail find is 900 m past the first bumper');
  for (let i = 1; i < main.length; i++) {
    assert.notEqual(main[i].kind, main[i - 1].kind, `${main[i].id} follows one of its kind`);
    assert.notEqual(main[i].part, main[i - 1].part, `${main[i].id}: guard and bumper alternate`);
    assert.notEqual(main[i].name, main[i - 1].name, `${main[i].id}: the same colour twice running`);
    const gap = main[i].z - main[i - 1].z;
    assert.ok(gap >= 900, `${main[i].id} is ${gap.toFixed(0)} m from ${main[i - 1].id}`);
    const across = trips.some((t) => t.a0 > main[i - 1].z && t.e0 < main[i].z);
    assert.ok(gap < (across ? 2600 : 1700), `${main[i].id}: ${gap.toFixed(0)} m of trail without one`);
  }
  assert.ok(main.at(-1).z > 35000 && main.at(-1).z < FIND_Z_MAX && main[0].z < 2000);
  for (const part of ['rail', 'bumper']) {
    const names = finds.filter((f) => f.part === part).map((f) => f.name);
    assert.equal(new Set(names).size, names.length, `${part}: a colour found twice`);
  }
});

test('the start guard: about 200 m in, on the tread, in plain sight, clear of the first rocks and the tutorial signs', () => {
  const obs = trailObstacles(100, 320);
  const signs = tutorialSigns();
  for (const f of finds.slice(0, 1)) {
    const nt = nearestTrail(f.x, f.z, {});
    const m = trailLength(0, nt.s);
    assert.ok(m > 150 && m < 260, `${f.id}: ${m.toFixed(0)} m of trail in`);
    assert.ok(Math.abs(nt.d) < TRAIL_HALF_WIDTH * 0.6, `${f.id}: ${nt.d.toFixed(2)} m off the centre line`);
    for (const o of obs) assert.ok(Math.hypot(o.x - f.x, o.z - f.z) > 2.5, `${f.id}: a ${o.type} at ${o.z.toFixed(0)}`);
    for (const g of signs) assert.ok(Math.hypot(g.x - f.x, g.z - f.z) > 2.5, `${f.id}: the ${g.kind} sign`);
  }
});

test('every find can be reached: on a tread, or on open level ground by one (a cabin\'s back, a dock\'s foot), never in water or a solid', () => {
  for (const f of finds) {
    const nt = nearestTrail(f.x, f.z, {});
    assert.ok(waterAt(f.x, f.z) > 1, `${f.id}: ${waterAt(f.x, f.z).toFixed(1)} m from water`);
    for (const c of trailCabins(f.z - 200, f.z + 200)) assert.equal(cabinCollide(c, f.x, f.z, 0.6, {}), null, `${f.id}: in a cabin`);
    assert.equal(lookoutCollide(f.x, f.z, 0.4, {}), null, `${f.id}: in a lookout's furniture`);
    const h = groundHeight(f.x, f.z);
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) assert.ok(Math.abs(groundHeight(f.x + dx, f.z + dz) - h) < 0.45, `${f.id}: ground too steep about it`);
    if (f.kind === 'side') {
      const a = sideTrailAt(f.x, f.z, 1, {});
      assert.ok(a && Math.abs(a.d) < a.trail.half, `${f.id}: on the side trail's tread`);
    } else if (['start', 'lookout', 'early', 'bridge', 'gardenpre', 'splitpre', 'steep', 'brush', 'ford'].includes(f.kind)) {
      assert.ok(Math.abs(nt.d) < TRAIL_HALF_WIDTH, `${f.id}: ${nt.d.toFixed(2)} m off the centre line`);
    } else assert.ok(Math.abs(nt.d) < 25, `${f.id}: ${nt.d.toFixed(1)} m from the trail`);
  }
});

test('none in a mushroom trip; none on the Sidewinder course or in the tutorial field (findsOn), none in a section (main.js)', async () => {
  const trips = trailTrips(0, FIND_Z_MAX + 2000);
  assert.ok(trips.length >= 2);
  for (const f of finds) for (const t of trips) assert.ok(f.z < t.a0 - 30 || f.z > t.e0 + 30, `${f.id} in the trip at ${t.a0}`);
  assert.equal(findsOn(), true);
  const run = promisify(execFile);
  const probe = async (code) => (await run(process.execPath, ['--input-type=module', '-e', code], { cwd: ROOT })).stdout.trim();
  assert.equal(await probe(`import { setCourse } from './src/world/land.js'; setCourse('sidewinder'); const F = await import('./src/world/finds.js'); console.log(F.findsOn(), F.findAt(32.7, 188.1, () => false))`), 'false null');
  assert.equal(await probe(`import { setTutorialField } from './src/world/land.js'; import { tutorialFieldDef } from './src/tutorial.js'; setTutorialField(tutorialFieldDef()); const F = await import('./src/world/finds.js'); console.log(F.findsOn())`), 'false');
});

test('picked up within REACH by riding: the autopilot from the trailhead takes the guard at the start; a rider down the side trail takes its two', () => {
  assert.equal(REACH, 1.5);
  // the trailhead: the game's own backdrop autopilot
  const sim = new BoardSim([], 0);
  const got = new Set();
  for (let t = 0; t < 60 && sim.z < 260; t += DT) {
    sim.step(DT, { thr: cruise(10 / MPH)(sim), steer: autopilotSteer(sim), jump: false });
    const f = findAt(sim.x, sim.z, (q) => got.has(q.id));
    if (f) got.add(f.id);
  }
  assert.deepEqual([...got], ['start:0:rail']);
  // the side trail, ridden down its line from the top (as tests/sidetrail.test.mjs's follower, slowly)
  const tr = trailSideTrails(0, 4000)[0];
  const p = {};
  sidePoint(tr.trail, tr.length - 18, p);
  const b = new BoardSim([], p.z);
  b.x = p.x;
  b.z = p.z;
  b.y = b.fy = b.groundY = surfaceHeight(p.x, p.z);
  b.yaw = b.moveYaw = wrapAngle(p.yaw + Math.PI);
  const at = {};
  const q = {};
  const side = new Set();
  let low = Infinity;
  for (let t = 0; t < 120; t += DT) {
    const a = sideTrailAt(b.x, b.z, 3, at);
    if (!a || a.u < 14) break;
    low = Math.min(low, a.u);
    sidePoint(tr.trail, Math.max(0, a.u - 2.5), q);
    b.step(DT, { thr: cruise(4 / MPH)(b), steer: steerToward(wrapAngle(Math.atan2(q.x - b.x, q.z - b.z) - b.yaw)), jump: false });
    if (b.crashed) break;
    const f = findAt(b.x, b.z, (x) => side.has(x.id));
    if (f) side.add(f.id);
  }
  assert.equal(b.crashed, false, `${b.crashCause} at u ${low.toFixed(0)}`);
  assert.deepEqual([...side].sort(), finds.filter((f) => f.kind === 'side').map((f) => f.id).sort());
});

test('unlocks: starters and the Rider colour always open; a saved pick not found yet falls back to the default; junk is dropped', () => {
  const none = parseUnlocks(null);
  assert.deepEqual(none, { rail: [], bumper: [] });
  assert.equal(isUnlocked('rail', CHARACTER, none), true, "each character's own default (GUARD_COLORS) is never locked");
  for (const h of STARTERS) for (const part of ['rail', 'bumper']) assert.equal(isUnlocked(part, h, none), true);
  for (const h of LOCKABLE) assert.equal(isUnlocked('rail', h, none), false);
  assert.equal(isUnlocked('rail', '#17b3a6', ALL_UNLOCKED), true, '?unlockall=1');
  const teal = parseUnlocks('{"rail":["#17B3A6","#17b3a6","#123456",7],"bumper":"x","extra":1}');
  assert.deepEqual(teal, { rail: ['#17b3a6'], bumper: [] });
  assert.equal(serialiseUnlocks(teal), '{"rail":["#17b3a6"],"bumper":[]}');
  for (const t of ['', '{', 'null', '[]', '42']) assert.deepEqual(parseUnlocks(t), { rail: [], bumper: [] });
  // a saved style of a colour not found (a tampered save, or picked with ?unlockall=1): the default, part by part
  const saved = '{"rail":"#17b3a6","bumper":"#ff4fa3"}';
  assert.deepEqual(parseStyle(saved, none), { ...DEFAULT_STYLE });
  assert.deepEqual(parseStyle(saved, teal), { rail: '#17b3a6', bumper: DEFAULT_STYLE.bumper });
  assert.deepEqual(parseStyle(saved), { rail: '#17b3a6', bumper: '#ff4fa3' }, 'without unlocks (the Workshop\'s own normalising): as saved');
  assert.deepEqual(normaliseStyle({ rail: '#f2f2ee', bumper: '#f2f2ee' }, none), { rail: '#f2f2ee', bumper: '#f2f2ee' }, 'white is a starter');
  assert.equal(railColor(parseStyle(saved, none), 'howlau'), GUARD_COLORS.howlau);
  // hints for the Workshop
  assert.equal(hintFor('rail', '#ff7a1a'), 'Find it near the start');
  assert.equal(hintFor('bumper', '#ff4fa3'), 'Find it on a side trail');
  assert.equal(findFor('rail', '#b8693d').hint, 'Behind a cabin');
  assert.equal(hintFor('bumper', '#8fdc2a'), 'Find it on the first stretch of trail');
});

test('anything can add a find (a destination scene): at a trail z and offset, or a world point', () => {
  const [f] = addFinds([{ id: 'test:pond', kind: 'guard', color: 'Teal', z: 400, across: 2.5, hint: 'By the pond' }]);
  assert.equal(f.part, 'rail');
  assert.equal(addFinds([{ id: 'test:pond', kind: 'guard', color: 'Teal', z: 400 }]).length, 0, 'a duplicate id is ignored');
  assert.equal(f.laid, false, 'laid out only when the ride comes near it');
  findAt(0, 400, () => true); // (the board within LAY_AHEAD: laid)
  assert.ok(f.laid && Math.abs(Math.abs(nearestTrail(f.x, f.z, {}).d) - 2.5) < 0.1);
  assert.equal(findAt(f.x, f.z, () => false), f);
  assert.equal(allFinds().at(-1), f);
  assert.throws(() => addFinds([{ id: 'bad', kind: 'wheel', color: 'Teal', z: 1 }]));
});
