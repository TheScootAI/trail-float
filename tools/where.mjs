#!/usr/bin/env node
// Where are the features? Lists a land.js feature (or any trail<Name>(s0, s1) export) with its count,
// spacing and first positions, the numbers docs and reports keep quoting:
//   node tools/where.mjs <kind> [--from Z0] [--to Z1] [--n N] [--fields s,x,h] [--json]
//   node tools/where.mjs kinds          (what <kind> can be)
// Range is in z (= the trail parameter s), default 0 to 31200 (the "first 31 km" of the docs).
// <kind> is a short name below, or the name of any export of land.js / skillplan.js / brushplan.js / slowplan.js taking (s0, s1),
// e.g. trailLongSteeps once it exists. Rows print only their plain number / string fields.
import * as L from '../src/world/land.js';
import * as S from '../src/world/skillplan.js';
import * as B from '../src/world/brushplan.js';
import * as W from '../src/world/slowplan.js';

const KINDS = {
  steep: [L, 'trailSteepDrops', 's'],
  steepsign: [L, 'trailSteepSigns', 's'],
  long: [L, 'trailLongSteeps', 's'],
  ruts: [L, 'trailRutSections', 's'],
  pump: [L, 'trailPumps', 'a'],
  landmark: [L, 'trailLandmarks', 's'],
  berm: [L, 'trailBerms', 'apex'],
  sign: [L, 'trailSigns', 's'],
  bend: [L, 'trailBends', 's'],
  place: [L, 'trailPlaces', 's0'],
  lake: [L, 'trailGreatLakes', 's0'],
  bridge: [L, 'trailBridges', 's0'],
  cabin: [L, 'trailCabins', 's'],
  drop: [L, 'trailDrops', 's'],
  obstacle: [L, 'trailObstacles', 's'],
  skill: [S, 'trailSkills', 's'],
  brush: [B, 'trailBrush', 'a'],
  boulders: [W, 'trailBoulders', 'a'],
  split: [W, 'trailSplits', 'a'],
  ford: [W, 'trailFords', 's0'],
  slowsign: [L, 'trailSlowSigns', 's'],
};

function resolve(kind) {
  if (KINDS[kind]) return KINDS[kind];
  for (const mod of [L, S, B, W]) if (typeof mod[kind] === 'function') return [mod, kind, 's'];
  return null;
}

const argv = process.argv.slice(2);
const opt = (k, d) => (argv.includes(k) ? argv[argv.indexOf(k) + 1] : d);
const pick = opt('--fields', null)?.split(',');
const flat = (o) => Object.fromEntries(Object.entries(o).filter(([k]) => !pick || pick.includes(k)).filter(([, v]) => typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean').map(([k, v]) => [k, typeof v === 'number' ? +v.toFixed(2) : v]));

const kind = argv[0];
if (!kind || kind === '--help' || kind === 'kinds') {
  console.log('usage: node tools/where.mjs <kind> [--from Z0] [--to Z1] [--n N] [--fields s,x,h] [--json]');
  console.log('kinds: ' + Object.entries(KINDS).map(([k, [m, f]]) => `${k} (${f}${typeof m[f] === 'function' ? '' : ': missing'})`).join(', '));
  console.log('or any trail<Name>(s0, s1) export of land.js / skillplan.js');
  process.exit(0);
}
const r = resolve(kind);
if (!r || typeof r[0][r[1]] !== 'function') {
  console.log(`${kind}: no such list (not yet in land.js / skillplan.js?). Try: node tools/where.mjs kinds`);
  process.exit(1);
}
const [mod, fn, key] = r;
const z0 = +opt('--from', 0);
const z1 = +opt('--to', 31200);
const list = mod[fn](z0, z1, []);
const at = (x) => +(x[key] ?? x.s ?? x.z ?? NaN);
if (argv.includes('--json')) {
  console.log(JSON.stringify(list.map(flat)));
  process.exit(0);
}
const pos = list.map(at).filter(Number.isFinite).sort((a, b) => a - b);
const gaps = pos.slice(1).map((p, i) => p - pos[i]);
const trail = L.trailLength(z0, z1);
console.log(`${fn}(${z0}, ${z1}): ${list.length} (${((list.length * 1000) / trail).toFixed(2)} per km of trail, ${(trail / 1000).toFixed(1)} km of trail)`);
if (gaps.length) console.log(`spacing in ${key}: ${Math.min(...gaps).toFixed(0)} to ${Math.max(...gaps).toFixed(0)} m, mean ${(gaps.reduce((a, b) => a + b, 0) / gaps.length).toFixed(0)}`);
const types = {};
for (const x of list) if (x.type || x.kind) types[x.type || x.kind] = (types[x.type || x.kind] || 0) + 1;
if (Object.keys(types).length > 1) console.log('by type: ' + JSON.stringify(types));
for (const x of list.slice(0, +opt('--n', 8))) console.log('  ' + JSON.stringify(flat(x)));
