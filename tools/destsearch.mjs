#!/usr/bin/env node
// Where could a destination side trail go? Scans junction pairs (a, b), bulges and seeds in a z window and prints the
// ones every rule lets stand: sideTrailProblems, nothing of the trail's features at either junction, no mushroom field,
// trip or Sidewinder on it, and a clearing for the destination well off the main trail, on gentle ground and dry.
//   node tools/destsearch.mjs <z0> <z1> [--span 380,460,540] [--bulge 50,-50] [--peak 0.5] [--off 22] [--r 18] [--toward]
//        [--water ok] [--seeds 3] [--n 12]
// docs/features/side-trails.md "Destinations".
import { setSideTrails, SIDE_TRAILS_DEFAULT, trailSideTrails, sideTrailProblems, sideScene } from '../src/world/sidetrailplan.js';
import * as L from '../src/world/land.js';
import { trailSkills } from '../src/world/skillplan.js';
import { trailBrush } from '../src/world/brushplan.js';
import { trailBoulders, trailSplits, trailFords, boulderCollide } from '../src/world/slowplan.js';
import { trailBermJumps } from '../src/world/bermjumps.js';
import { trailTrips } from '../src/world/tripplan.js';

const argv = process.argv.slice(2);
const opt = (k, d) => (argv.includes(k) ? argv[argv.indexOf(k) + 1] : d);
const nums = (k, d) => String(opt(k, d)).split(',').map(Number);
const [z0, z1] = [Number(argv[0]), Number(argv[1])];
const spans = nums('--span', '380,460,540,620');
const bulges = nums('--bulge', '45,-45,65,-65');
const peaks = nums('--peak', '0.5');
const off = Number(opt('--off', 22));
const R = Number(opt('--r', 18));
const toward = argv.includes('--toward');
const waterOk = opt('--water', '') === 'ok';
const seeds = Number(opt('--seeds', 2));
const N = Number(opt('--n', 12));
const T0 = SIDE_TRAILS_DEFAULT[0];
const JM = Number(opt("--jm", 35)); // m of trail parameter about a junction that must be free of every feature
const STEP = Number(opt("--step", 10));

// what must not be at a junction (within 45 m of trail parameter), from every picker's list
const lists = [
  ['steep', (a, b) => L.trailSteepDrops(a, b)], ['long', (a, b) => L.trailLongSteeps(a, b)], ['ruts', (a, b) => L.trailRutSections(a, b)],
  ['hill', (a, b) => L.trailGrandHills(a, b)], ['pump', (a, b) => L.trailPumps(a, b)], ['flow', (a, b) => L.trailFlows(a, b)],
  ['bridge', (a, b) => L.trailBridges(a, b)], ['skill', (a, b) => trailSkills(a, b)], ['brush', (a, b) => trailBrush(a, b)],
  ['boulders', (a, b) => trailBoulders(a, b)], ['split', (a, b) => trailSplits(a, b)], ['ford', (a, b) => trailFords(a, b)], ['bermjump', (a, b) => trailBermJumps(a, b)],
];
const span = (r) => [r.a ?? r.s ?? r.s0 ?? r.lip ?? r.sA ?? 0, r.b ?? r.e ?? r.s1 ?? r.sB ?? r.a ?? r.s ?? r.s0 ?? r.lip ?? 0];
function junctionBusy(s) {
  for (const [name, f] of lists) for (const r of f(s - 400, s + 400)) {
    const [p, q] = span(r);
    if (q > s - JM && p < s + JM) return name;
  }
  return null;
}
const trips = trailTrips(0, 40000);
const busyZone = (a, b) => L.inMushroomField(a - 60, b + 60) || trips.some((t) => b > t.a0 - 80 && a < t.e0 + 80) || L.trailPlaces(a - 600, b + 600).some((p) => (p.type === 'sidewinder' || p.type === 'mountain' || p.type === 'greatlake') && b > p.s0 - p.half - 40 && a < p.s0 + p.half + 40);

const found = [];
const why = {};
const no = (k) => ((why[k] = (why[k] || 0) + 1), true);
for (let a = z0; a < z1; a += STEP) {
  const ja = junctionBusy(a);
  if (ja && no('junction a: ' + ja)) continue;
  for (const sp of spans) {
    const b = a + sp;
    if (b > z1) continue;
    if (busyZone(a, b) && no('zone')) continue;
    const jb = junctionBusy(b);
    if (jb && no('junction b: ' + jb)) continue;
    for (const bulge of bulges) for (const peak of peaks) for (let seed = 11; seed < 11 + seeds; seed++) {
      const cand = { a, b, seed, bulge, peak, weave: Number(opt('--weave', 5.5)), wave: Number(opt('--wave', 40)), down: 1, drops: Math.round(sp / 28), dest: { id: 'probe', at: peak, off: toward ? -off : off, r: R, pond: 0 } };
      setSideTrails([T0, cand]);
      const info = trailSideTrails(a - 0.5, a + 0.5)[0];
      if (!info) continue;
      const bad = sideTrailProblems(info);
      if (bad.length && no(bad[0].replace(/[\d.]+/g, '#'))) continue;
      const q = sideScene(info.trail);
      const nt = L.baseNearestTrail(q.x, q.z, {});
      if (Math.abs(nt.d) < R + 22 && no('clearing near the main trail')) continue;
      let lo = Infinity, hi = -Infinity, wet = Infinity, bould = 0;
      for (let k = 0; k < 24; k++) for (const f of [0.35, 0.75, 1]) {
        const x = q.x + Math.sin(k * 0.2618) * R * f, z = q.z + Math.cos(k * 0.2618) * R * f;
        const h = L.baseGroundHeight(x, z);
        lo = Math.min(lo, h); hi = Math.max(hi, h);
        wet = Math.min(wet, L.baseWaterAt(x, z));
        if (boulderCollide(x, z, 1.2, {})) bould++;
      }
      if (!waterOk && wet < 4 && no('clearing wet')) continue;
      if ((bould || L.cabinDistance(q.x, q.z) < R + 14 || L.landmarkDistance(q.x, q.z) < R + 10) && no('clearing: boulder, cabin or landmark')) continue;
      found.push({ a, b, bulge, peak, seed, length: Math.round(info.length), rise: +info.rise.toFixed(1), grade: +info.grade.toFixed(2), radius: +info.radius.toFixed(1), relief: +(hi - lo).toFixed(1), clear: Math.round(Math.abs(nt.d)), wet: Math.round(wet), sx: Math.round(q.x), sz: Math.round(q.z) });
    }
  }
}
found.sort((p, q) => p.relief - q.relief);
console.log(`${found.length} candidates in z ${z0} to ${z1}`);
if (argv.includes('--why')) console.log(why);
for (const f of found.slice(0, N)) console.log(JSON.stringify(f));
