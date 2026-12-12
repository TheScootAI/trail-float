// Destinations: what stands at the end of the ride out along a destination side trail (sidetrailplan.js `dest`). The
// owner (2026-12-12): "so if there are reasons to take sidetrails to get the bonus items then you can add them anywhere.
// they should be pretty long to get to the reward.  Be fun to take a side trail down to a pond with a bunch of flowers
// and animals around it and get a new rail guard color.  Things like that.   Maybe another one is taking a long trail
// into the forrest to find a kids camp of a bunch of cabins, a lake etc.   Another one ends in a weird scene.  One ends
// at a cave where big foot lives.  One with the bear. etc.  Can have some fun with these!"
//
// Pure: no three.js, no DOM, no land.js at import (tests/destinations.test.mjs). From a clearing's record (sidetrailplan.js
// sideScene: its middle, the pad's level, its radius, which way the trail is) this lays out everything in it as plain
// records: the props world/destinations.js draws, the boulders, bushes and trees sidetrailplan.js adds to the trail's
// edges (so groundcover.js, forest.js and slowplan.js's colliders take them as they take the edges'), the colliders
// (destColliders: every board's, headless too), the animals that live there (fauna.js: tame, never running), the find
// (finds.js addFinds) and the dirt path in from the trail. Every record comes from a hash of the destination's id, never
// a cell's random numbers: the same on every device, in every art style. docs/features/side-trails.md "Destinations".
import { hash2i, makeRng } from '../util.js';

/** The destinations, by id: the name the toasts and signs use, the sign's hint, the find in it, the points for getting there. */
export const DESTS = Object.freeze({
  pond: { name: 'the pond', sign: ['THE POND', 'FLOWERS · WILDLIFE'], find: { kind: 'guard', color: 'Lime', hint: 'At the pond, down a side trail' } },
  camp: { name: 'Camp Wobbly Pines', sign: ['KIDS CAMP', 'CABINS · LAKE'], find: { kind: 'bumper', color: 'Orange', hint: 'At the kids camp, down a side trail' } },
  stones: { name: 'the stone circle', sign: ['STONE CIRCLE', 'SOMETHING ODD...'], find: { kind: 'guard', color: 'Graphite', hint: 'In the stone circle, down a side trail' } },
  bigfoot: { name: "Bigfoot's cave", sign: ['BIGFOOT CAVE', 'DO NOT FEED'], find: { kind: 'guard', color: 'Forest', hint: "At Bigfoot's cave, down a side trail" } },
  bear: { name: "the bear's den", sign: ['BEAR DEN', 'GIVE HIM SPACE'], find: { kind: 'bumper', color: 'Red', hint: "At the bear's den, down a side trail" } },
});
export const SPUR_HALF = 0.55; // m: half width of the dirt path from the trail into a clearing (to the find)
export const ARRIVE_IN = 0.8; // share of a clearing's radius from its middle that counts as arrived

// --- the frame: local (a, b) about the clearing's middle; +b toward the trail (where the line passes), +a to its right ---
function frame(q) {
  const ex = q.lx - q.x;
  const ez = q.lz - q.z;
  const off = Math.hypot(ex, ez) || 1;
  const fx = ex / off;
  const fz = ez / off;
  return {
    off,
    fx,
    fz,
    /** world point of local (a, b) */
    at: (a, b) => ({ x: q.x + a * fz + b * fx, z: q.z - a * fx + b * fz }),
    /** world yaw of a local heading (0: toward the trail, +PI/2 to the right) */
    yaw: (l) => Math.atan2(fx, fz) + l,
  };
}
const seedOf = (id) => [...id].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) | 0, 7);

/**
 * Where scene q's find lies, in local (a, b): at the end of the dirt path in from the trail (the path runs from the line,
 * local (0, off), to here).
 */
const SPOT = { pond: [0, 6.2], camp: [3.2, 4.2], stones: [0.6, 1.4], bigfoot: [0.4, -2.6], bear: [2.2, -0.6] };
/** The find's spot of scene q: { x, z } (world). */
export function sceneSpot(q) {
  const [a, b] = SPOT[q.id] || [0, 0];
  return frame(q).at(a, b);
}
/** The dirt path of scene q: [x0, z0, x1, z1], from where the trail passes the clearing to the find's spot. */
export function sceneSpur(q) {
  const s = sceneSpot(q);
  return [q.lx, q.lz, s.x, s.z];
}
/** m from (x, z) to segment [x0, z0, x1, z1]. */
export function segDist(sp, x, z) {
  const [x0, z0, x1, z1] = sp;
  const ex = x1 - x0;
  const ez = z1 - z0;
  const t = Math.max(0, Math.min(1, ((x - x0) * ex + (z - z0) * ez) / (ex * ex + ez * ez || 1)));
  return Math.hypot(x - x0 - ex * t, z - z0 - ez * t);
}

/** The knoll behind Bigfoot's cave: a hill raised into the clearing's far side, its face steep where the mouth is. */
export const KNOLL = Object.freeze({ b: -11, r: 11.5, h: 5.2, face: -3.4 });
/** Extra height (m) of scene q's ground at (x, z) on top of its pad (the knoll; 0 elsewhere). sidetrailplan.js sceneGround. */
export function sceneRaise(q, x, z) {
  if (q.id !== 'bigfoot') return 0;
  const F = frame(q);
  const dx = x - q.x;
  const dz = z - q.z;
  const a = dx * F.fz - dz * F.fx;
  const b = dx * F.fx + dz * F.fz;
  const d = Math.hypot(a * 0.8, b - KNOLL.b);
  if (d >= KNOLL.r) return 0;
  const bump = 1 - smooth(KNOLL.r * 0.35, KNOLL.r, d);
  const face = 1 - smooth(KNOLL.face - 5, KNOLL.face - 0.4, b); // (steep where it meets the yard: the mouth is in it; a slope, never a step)
  return KNOLL.h * bump * face;
}
function smooth(a, b, x) {
  const u = x <= a ? 0 : x >= b ? 1 : (x - a) / (b - a);
  return u * u * (3 - 2 * u);
}

/**
 * Everything in scene q (a sideScene record), once: {
 *   props: [{ type, x, z, yaw, s (scale), ... }] (destinations.js draws them; their height is the ground's there),
 *   rocks: [{ x, z, r, seed }] (boulders: groundcover.js draws them, slowplan.js's colliders take them),
 *   bushes / trees: [{ x, z, name, scale, yaw, tint }] (forest.js, as the edges' own),
 *   cabins: [cabin records as land.js cabinCollide / structures.js buildCabin read them],
 *   solids: [{ x, z, r, top (m above the ground), kind }] (destColliders),
 *   animals: [{ species, x, z, yaw, size, wander, seed, id }] (fauna.js: tame),
 *   spot: { x, z } (the find), spur }.
 */
export function sceneLayout(q) {
  if (q.layout) return q.layout;
  const F = frame(q);
  const rng = makeRng(hash2i(seedOf(q.id), 3301, 77));
  const L = { props: [], rocks: [], bushes: [], trees: [], cabins: [], solids: [], animals: [], spot: sceneSpot(q), spur: sceneSpur(q) };
  const spur = L.spur;
  // nothing solid within this of the dirt path (or the find): it is the way in
  const clearOf = (x, z, r) => segDist(spur, x, z) > r + SPUR_HALF + 0.5 && Math.hypot(x - L.spot.x, z - L.spot.z) > r + 1.6 && !(q.onTread && q.onTread(x, z, r)); // (q.onTread: sidetrailplan.js, the trail's own tread past the clearing)
  const prop = (type, a, b, yaw = 0, more = {}) => {
    const p = F.at(a, b);
    const rec = { type, x: p.x, z: p.z, yaw: F.yaw(yaw), s: 1, ...more };
    L.props.push(rec);
    return rec;
  };
  const solid = (p, r, top, kind = 'rock') => L.solids.push({ x: p.x, z: p.z, r, top, kind });
  // a log bench (destinations.js 'logbench': 1.8 m long, 0.44 wide, lying along its local x, which is (cos yaw, -sin yaw) in the world): solid along its length (the owner, of the camp: "I can go through the obstacles in the camp site.")
  const bench = (a, b, yaw) => {
    const c = F.at(a, b);
    const yw = F.yaw(yaw);
    const at = [-0.6, 0, 0.6].map((k) => ({ x: c.x + k * Math.cos(yw), z: c.z - k * Math.sin(yw) }));
    if (!at.every((p) => clearOf(p.x, p.z, 0.34))) return; // (one across the dirt path to the find is left out: it is solid now, and the way in stays open)
    prop('logbench', a, b, yaw);
    for (const p of at) solid(p, 0.34, 0.5);
  };
  const animal = (species, a, b, wander, size = 1) => {
    const p = F.at(a, b);
    L.animals.push({ id: `${q.id}:${L.animals.length}`, species, x: p.x, z: p.z, yaw: rng() * 6.283, size, wander, seed: hash2i(seedOf(q.id), L.animals.length, 911) });
  };
  const tree = (name, a, b, scale) => {
    const p = F.at(a, b);
    if (clearOf(p.x, p.z, 1)) L.trees.push({ x: p.x, z: p.z, name, scale, yaw: rng() * 6.283, tint: 0.85 + 0.3 * rng() });
  };
  const bush = (name, a, b, scale) => {
    const p = F.at(a, b);
    if (clearOf(p.x, p.z, 1.4)) L.bushes.push({ x: p.x, z: p.z, name, scale, yaw: rng() * 6.283, tint: 0.8 + 0.35 * rng() });
  };
  const rock = (a, b, r) => {
    const p = F.at(a, b);
    if (clearOf(p.x, p.z, r)) L.rocks.push({ x: p.x, z: p.z, r, seed: rng() });
  };
  const ring = (n, r0, r1, fn, cx = 0, cb = 0) => {
    for (let i = 0; i < n; i++) {
      const ang = rng() * Math.PI * 2;
      const rr = r0 + (r1 - r0) * Math.sqrt(rng());
      fn(cx + Math.sin(ang) * rr, cb + Math.cos(ang) * rr, i);
    }
  };
  const pb = q.pond ? -(Math.hypot(q.pond.x - q.x, q.pond.z - q.z)) : 0; // the pond's middle, local b (it lies away from the trail)
  const R = q.r;

  if (q.id === 'pond') {
    const pr = q.pond.r;
    // flowers all round the water, thickest on the sunny near side; reeds at the edge; lily pads on it
    const COLS = [0xf2d03b, 0xf5f2ea, 0xd9468f, 0x9b6ad8, 0xf08a3c, 0x5aa0e6];
    ring(110, pr + 1.2, R - 0.5, (a, b) => {
      const p = F.at(a, b);
      if (segDist(spur, p.x, p.z) < SPUR_HALF + 0.3 || Math.hypot(a, b) > R - 0.5 || (q.onTread && q.onTread(p.x, p.z, 0.2))) return; // (round the pond, inside the clearing)
      L.props.push({ type: 'flower', x: p.x, z: p.z, yaw: rng() * 6.283, s: 0.7 + 0.6 * rng(), c: COLS[Math.floor(rng() * COLS.length)] });
    }, 0, pb);
    for (let i = 0; i < 26; i++) {
      const ang = (i / 26) * Math.PI * 2 + rng() * 0.2;
      if (Math.cos(ang) > 0.85) continue; // (the near shore, where the path comes down, is open)
      prop('reed', Math.sin(ang) * (pr + 0.2), pb + Math.cos(ang) * (pr + 0.2), rng() * 6.283, { s: 0.8 + 0.5 * rng() });
    }
    for (let i = 0; i < 11; i++) {
      const ang = rng() * Math.PI * 2;
      const rr = pr * (0.3 + 0.55 * rng());
      prop('lily', Math.sin(ang) * rr, pb + Math.cos(ang) * rr, rng() * 6.283, { s: 0.7 + 0.5 * rng(), bloom: rng() < 0.35 });
    }
    bench(-2.6, 5.4, Math.PI / 2 + 0.25);
    // trees framing the far side, a few bushes
    for (let i = 0; i < 7; i++) {
      const ang = Math.PI * (0.55 + 0.9 * (i / 6)) + (rng() - 0.5) * 0.2;
      tree(i % 3 === 0 ? 'pineC' : 'aspenA', Math.sin(ang) * (R - 1), pb * 0.4 + Math.cos(ang) * (R - 1), 0.85 + 0.3 * rng());
    }
    for (let i = 0; i < 5; i++) bush('bushB', (rng() - 0.5) * 2 * (R - 2), -R + 2 + rng() * 4, 0.8 + 0.3 * rng());
    // who lives here: deer across the water, rabbits in the flowers, squirrels by the trees
    animal('deer', -3.5, pb - pr - 3.2, 2.5, 1);
    animal('deer', 1.2, pb - pr - 4.5, 2.5, 0.92);
    animal('deer', 5.5, pb - pr - 2.2, 2.0, 0.8);
    animal('rabbit', -pr - 2.4, pb + 1.5, 1.6);
    animal('rabbit', pr + 2.2, pb + 3.4, 1.6);
    animal('squirrel', -R + 2.5, pb - 4, 1.4);
    animal('squirrel', R - 2.8, pb - 2.5, 1.4);
    animal('turkey', pr + 3.4, pb - 5.5, 2.2);
  } else if (q.id === 'camp') {
    // cabins in an arc on the trail's side of the lake, facing the fire; a flag, picnic tables, canoes and a dock
    const SPOTS = [[-14, 10, 0.95], [-6.5, 14.5, 0.45], [9.5, 13.5, -0.55], [15.5, 6, -1.1]];
    SPOTS.forEach(([a, b], k) => {
      const p = F.at(a, b);
      const fire = F.at(0, 6);
      const c = { k: 9000 + k, s0: Math.round(q.z) + k * 17, cx: p.x, cz: p.z, yaw: Math.atan2(fire.x - p.x, fire.z - p.z), w: 4.4, d: 3.6, level: q.y, kid: true };
      L.cabins.push(c);
    });
    prop('firepit', 0, 6);
    solid(F.at(0, 6), 0.95, 0.4); // (its ring of stones and the logs of the fire)
    for (let i = 0; i < 4; i++) {
      const ang = (i / 4) * Math.PI * 2 + 0.4;
      bench(Math.sin(ang) * 2.4, 6 + Math.cos(ang) * 2.4, ang + Math.PI / 2);
    }
    const flag = prop('flagpole', 5.6, 3.4);
    solid(flag, 0.12, 7);
    for (const [a, b, l] of [[-7.5, 4.5, 0.3], [-3.5, 1.2, -0.2]]) {
      prop('table', a, b, l);
      solid(F.at(a, b), 0.95, 0.8);
    }
    // the dock: from the near shore straight out over the lake, two canoes pulled up beside it
    const shoreB = pb + q.pond.r;
    prop('dock', 9.5, shoreB - 2.8, Math.PI, { len: 6.5 });
    prop('canoe', 12.4, shoreB + 0.9, Math.PI / 2 + 0.2, { c: 0xd8492f });
    prop('canoe', 13.6, shoreB + 2.0, Math.PI / 2 - 0.1, { c: 0x2f7fd8 });
    solid(F.at(12.4, shoreB + 0.9), 0.45, 0.5);
    solid(F.at(13.6, shoreB + 2.0), 0.45, 0.5);
    prop('campsign', -2.2, R - 1.2, 0, { text: ['CAMP', 'WOBBLY PINES'] });
    for (const a of [-3.5, -0.9]) solid(F.at(a, R - 1.2), 0.1, 2.4);
    // tall pines all round the back
    for (let i = 0; i < 12; i++) {
      const ang = Math.PI * (0.25 + 1.5 * (i / 11));
      tree(i % 2 ? 'pineC' : 'pineD', Math.sin(ang) * (R + 1.5), Math.cos(ang) * (R + 1.5) * 0.9, 0.9 + 0.3 * rng());
    }
    animal('squirrel', -10, 3, 2);
    animal('squirrel', 12, 9, 2);
    animal('turkey', -12, -4, 2.5);
  } else if (q.id === 'stones') {
    // a ring of standing stones (the way in is a gap facing the trail), three lintels, a lone folding chair facing a
    // board stood on its tail in the middle, glowing; a small sign
    const N = 11;
    const RR = 6.4;
    const cb = -1;
    const ang = (i) => Math.PI + (i / N) * Math.PI * 2;
    for (let i = 0; i < N; i++) {
      const g = ang(i);
      if (Math.cos(g) > 0.9) continue; // (the gap facing the trail: the way in)
      const a = Math.sin(g) * RR;
      const b = cb + Math.cos(g) * RR;
      const h = 2.6 + rng() * 1.1;
      const st = prop('stone', a, b, g + (rng() - 0.5) * 0.25, { h, w: 1.05 + rng() * 0.35, d: 0.62 + rng() * 0.2, lean: (rng() - 0.5) * 0.12, i });
      solid(st, 0.62, h);
    }
    for (const i of [2, 5, 8]) prop('lintel', 0, 0, 0, { i, RR, cb, N });
    prop('chair', 0, cb + 1.6, Math.PI);
    solid(F.at(0, cb + 1.6), 0.32, 0.9);
    prop('oddboard', 0, cb - 1.4, 0);
    solid(F.at(0, cb - 1.4), 0.3, 1.2);
    prop('smallsign', 2.8, cb + 3.2, -0.3, { text: ['WHERE BOARDS', 'GO TO CHARGE'] });
    solid(F.at(2.8, cb + 3.2), 0.08, 1.4);
    // fireflies about the ring (a look only)
    for (let i = 0; i < 14; i++) prop('firefly', (rng() - 0.5) * 12, cb + (rng() - 0.5) * 12, 0, { h: 0.8 + rng() * 1.6, ph: rng() * 6.283 });
    for (let i = 0; i < 6; i++) {
      const g = rng() * Math.PI * 2;
      rock(Math.sin(g) * (R - 2), cb + Math.cos(g) * (R - 2), 0.5 + 0.4 * rng());
    }
    for (let i = 0; i < 8; i++) {
      const g = Math.PI * (0.3 + 1.4 * (i / 7));
      tree(i % 2 ? 'pineC' : 'aspenB', Math.sin(g) * (R + 1), Math.cos(g) * (R + 1), 0.9 + 0.3 * rng());
    }
  } else if (q.id === 'bigfoot') {
    // the cave: a dark mouth in the knoll's face, boulders heaped round it; his footprints coming out of it and back in;
    // a warning sign by the path, and the big fellow himself standing at the mouth, minding his own business
    const fb = KNOLL.face - 0.6;
    prop('cave', 0, fb, 0, { w: 3.2, h: 2.7, deep: 3.4 });
    for (const [a, b, r] of [[-2.6, fb - 0.6, 1.25], [2.7, fb - 0.5, 1.35], [-4.4, fb - 1.6, 1.5], [4.6, fb - 1.4, 1.4], [-1.2, fb - 2.4, 1.3], [1.6, fb - 2.3, 1.2], [0, fb - 3.6, 1.5], [-6.2, fb - 3.4, 1.4], [6.4, fb - 3.2, 1.3]]) {
      const p = F.at(a, b);
      L.rocks.push({ x: p.x, z: p.z, r, seed: rng() });
    }
    for (let i = 0; i < 11; i++) {
      const b = fb + 1.4 + i * 0.95;
      prop('print', (i % 2 ? 0.32 : -0.32) + 0.9, b, Math.PI + (rng() - 0.5) * 0.15, { flip: i % 2 });
    }
    prop('warnsign', -2.4, 6.5, 0.25, { text: ['WARNING', 'BIGFOOT AREA', 'DO NOT FEED'] });
    solid(F.at(-2.4, 6.5), 0.1, 2.2);
    for (let i = 0; i < 6; i++) rock((rng() < 0.5 ? -1 : 1) * (6 + rng() * 4), 1 + rng() * 7, 0.5 + 0.4 * rng());
    for (let i = 0; i < 10; i++) {
      const g = Math.PI * (0.2 + 1.6 * (i / 9));
      tree(i % 3 ? 'pineC' : 'pineD', Math.sin(g) * (R + 1.5), Math.cos(g) * (R + 1.5), 1 + 0.3 * rng());
    }
    animal('bigfoot', -1.7, fb + 0.9, 0.5); // (on the yard, at the mouth's edge: beside the find, never on it)
  } else if (q.id === 'bear') {
    // a clearing of berry bushes by a little pool where the fish jump; the bear ambles among the bushes, never at you
    for (let i = 0; i < 12; i++) {
      const g = Math.PI * (0.35 + 1.3 * (i / 11)) + (rng() - 0.5) * 0.3;
      const rr = R - 3 + rng() * 2.5;
      const a = Math.sin(g) * rr;
      const b = Math.cos(g) * rr * 0.85 - 1;
      bush('bushB', a, b, 0.75 + 0.3 * rng());
      const p = F.at(a, b);
      if (clearOf(p.x, p.z, 1.4)) L.props.push({ type: 'berries', x: p.x, z: p.z, yaw: rng() * 6.283, s: 0.75 + 0.3 * rng() });
    }
    for (let i = 0; i < 3; i++) prop('fish', (rng() - 0.5) * 3, pb + (rng() - 0.5) * 3, rng() * 6.283, { ph: i * 2.1 + rng() });
    prop('stump', -4.2, 4.8, 0);
    solid(F.at(-4.2, 4.8), 0.38, 0.55);
    prop('smallsign', 3.6, 6.2, 0.35, { text: ['BEAR DEN', 'GIVE HIM SPACE'] });
    solid(F.at(3.6, 6.2), 0.08, 1.4);
    for (let i = 0; i < 9; i++) {
      const g = Math.PI * (0.3 + 1.4 * (i / 8));
      tree(i % 2 ? 'aspenA' : 'pineC', Math.sin(g) * (R + 1.5), Math.cos(g) * (R + 1.5), 0.9 + 0.3 * rng());
    }
    animal('bear', -6.5, pb - 6.5, 3.2);
  }
  q.layout = L;
  return L;
}

/** The find of scene q, as finds.js addFinds takes it (its spot laid only when asked: `at`). */
export function sceneFind(q) {
  const d = DESTS[q.id];
  if (!d || !d.find) return null;
  return { id: `dest:${q.id}`, kind: d.find.kind, color: d.find.color, hint: d.find.hint, z: q.z, at: () => sceneSpot(q) };
}
