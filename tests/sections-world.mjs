// What the world is outside a section's zone (and what the base world is everywhere), as hashes:
//   node tests/sections-world.mjs <a> <b> [section.json | ownerhill] [--late]
// (`ownerhill`: the game's own built-in section, sectionload.js layOwnerHill, as main.js lays it)
// With a section it is laid first; --late samples everything once before laying it (the order must
// not matter). tests/sections.test.mjs compares the three (one world per process).
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import * as L from '../src/world/land.js';
import * as K from '../src/world/skillplan.js';
import * as W from '../src/world/slowplan.js';

const [a, b, file, late] = [Number(process.argv[2]), Number(process.argv[3]), process.argv[4], process.argv.includes('--late')];
const WRAPPED = ['trailX', 'trailDX', 'trailCurvature', 'trailHeading', 'trailHeight', 'bermStrength'];
const FIELD = ['groundHeight', 'surfaceHeight', 'treeDensity', 'openness'];
// every list of things along the trail (the trail* exports that take a range and return an array)
const LISTS = Object.keys(L).filter((k) => /^trail[A-Z]/.test(k) && typeof L[k] === 'function' && !['trailAhead', 'trailLength', 'trailPoint', ...WRAPPED].includes(k)).sort();

function sample(base) {
  const name = (k) => (base ? 'base' + k[0].toUpperCase() + k.slice(1) : k);
  const h = createHash('sha256');
  const f = new Float64Array(1);
  const put = (v) => {
    f[0] = v;
    h.update(new Uint8Array(f.buffer));
  };
  // outside the zone, both sides; the base world inside it too
  const spans = base ? [[a - 900, b + 900]] : [[a - 900, a], [b, b + 900]];
  const o = {};
  for (const [lo, hi] of spans) {
    for (let s = lo; s <= hi; s += 1.5) {
      for (const k of WRAPPED) put(L[name(k)](s));
      const x = L[name('trailX')](s);
      for (const d of [0, 0.7, -3, 9, -26, 60]) {
        for (const k of FIELD) put(L[name(k)](x + d, s, k === 'groundHeight' || k === 'surfaceHeight' ? o : undefined)); // (treeDensity's and openness's third is a pump circuit edit, not an out)
        const nt = L[name('nearestTrail')](x + d, s, {});
        put(L[name('dirtDistance')](x + d, s, nt));
        put(nt.s);
        put(nt.d);
        put(L[name('obstacleAt')](x + d * 0.1, s, {}));
      }
      put(L[name('bermSide')](s, 1));
      put(L[name('bermSide')](s, -1));
      put(L[name('treadPlain')](s) ? 1 : 0);
      // (what a section's timber, boulders and ruts are in: the plank sound, the grooves, the plants' and the friends' keep-offs. No base names: outside the zone only)
      if (!base) {
        put(L.onDeck(x, s) ? 1 : 0);
        put(L.rutHeight(x + 0.4, s, o));
        put(L.rutAhead(s, 0) ? L.rutAhead(s, 0).s : -1); // (0 m ahead: ruts just inside the zone are ahead of a rider just outside it, rightly)
        put(L.sectionSolid(x, s, 3) ? 1 : 0);
        put(L.sectionTreesIn(x - 60, s - 0.75, x + 60, s + 0.75).length); // (a section's trees: forest.js lays them in its cells from this)
        put(L.sectionRockNear(s, 1) ? 1 : 0);
        put(Math.min(1e6, K.skillDistance(x + 1, s)));
        put(Math.min(1e6, K.skillTimber(x + 1, s)));
        put(K.skillNear(s) ? K.skillNear(s).s : -1);
        put(Math.min(1e6, W.rockDistance(x + 1, s)));
        put(W.boulderCollide(x, s, 0.3, {}) ? 1 : 0);
      }
    }
    put(L[name('trailLength')](lo, hi));
    put(L[name('trailAhead')](lo, 200));
    put(L[name('wanderOnly')](lo, lo + 40) ? 1 : 0);
  }
  return h.digest('hex');
}
function lists() {
  // (a list is asked for clear of the zone: a thing that straddles its end belongs to the zone)
  const out = {};
  for (const k of LISTS) {
    try {
      const r = [L[k](a - 900, a - 60), L[k](b + 60, b + 900)];
      if (r.every(Array.isArray)) out[k] = createHash('sha256').update(JSON.stringify(r, (key, v) => (typeof v === 'function' ? undefined : ArrayBuffer.isView(v) ? Array.from(v) : v))).digest('hex');
    } catch (e) {
      out[k] = 'threw: ' + e.message;
    }
  }
  // (the pickers' own lists in the other files: here over the zone as well, since a section never adds to them)
  const digest = (r) => createHash('sha256').update(JSON.stringify(r)).digest('hex');
  out.skills = digest(K.trailSkills(a - 900, b + 900).map((f) => [f.k, f.kind, f.s, f.x0, f.z0, f.y0, f.grade]));
  out.beams = digest(K.trailBeams(a - 900, b + 900).map((f) => [f.k, f.s, f.x0, f.z0, f.y0]));
  out.boulders = digest(W.trailBoulders(a - 900, b + 900).map((z) => [z.a0, z.b0, z.rocks.map((q) => [q.x, q.z, q.r])]));
  return out;
}

let before = null;
if (late) before = { outside: sample(false), base: sample(true), lists: lists() };
let report = null;
if (file === 'ownerhill') report = (await import('../src/sectionload.js')).layOwnerHill();
else if (file) report = L.setSection(fs.readFileSync(file, 'utf8'));
const res = { outside: sample(false), base: sample(true), lists: lists(), before, applied: report ? report.applied : null, names: LISTS.length };
console.log(JSON.stringify(res));
