// The second look pass's plants and rocks (styles.js LOOK2, docs/features/clear-light.md "Second look pass"): the scans' cut-out files are what
// the shader needs, and bedding the scattered rocks deeper moves nothing the physics is told (`solids`, `tops`).
// groundcover.js is run here for real, in a child process per flag, with ez-tree (which plain Node cannot load) stubbed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import sharp from 'sharp';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const PROPS = JSON.parse(readFileSync(ROOT + 'public/assets/props/props.json', 'utf8'));

const RUN = `
import { registerHooks } from 'node:module';
registerHooks({
  resolve: (s, c, next) => (s === 'ez-tree' ? { url: 'data:text/javascript,export const Tree=null,TreePreset={}', shortCircuit: true } : next(s, c)),
  load: (u, c, next) => (/\\.(jpg|png|webp)$/.test(u) ? { format: 'module', source: 'export default ""', shortCircuit: true } : next(u, c)),
});
const { LOOK2 } = await import('./src/styles.js');
const { GroundCover } = await import('./src/world/groundcover.js');
const { trailX } = await import('./src/world/land.js');
const { readFileSync } = await import('node:fs');
const size = Object.fromEntries(Object.entries(JSON.parse(readFileSync('public/assets/props/props.json', 'utf8')).meshes).map(([k, m]) => [k, m.size]));
const rocks = ['rock_a', 'rock_b', 'rock_c', 'rock_d', 'rock_e', 'rock_f'].map((n) => size[n]);
const me = Object.assign(Object.create(GroundCover.prototype), {
  q: { coverDensity: 0.2 }, keep: 0.25, variants: { fern: 4, grass3d: 5, rock: 6, stump: 2, log: 1, branch: 3 },
  rockSize: rocks, rockSpan: rocks.map((s) => Math.max(s[0], s[2])), logLength: size.log_a[0], logRadius: size.log_a[1] / 2, stumpH: [size.stump_a[1], size.stump_b[1]],
});
const { GROUND_LAYERS } = await import('./src/world/terrain.js');
const out = { LOOK2, ground: GROUND_LAYERS.map((l) => l.name), solids: [], tops: [], rocks: [], shore: 0, shoreSolid: 0, shoreBig: 0, shoreOnTread: 0 };
me._shoreline = () => {}; // (the waterline's stones, on their own below)
for (const z of [0, 240, 1120, 2150, 3600]) for (let i = -3; i <= 3; i++) for (let j = 0; j < 6; j++) {
  const c = me._genCell(Math.floor(trailX(z) / 12) + i, Math.floor(z / 12) + j);
  out.solids.push(...c.solids);
  out.tops.push(...c.tops);
  for (let k = 0; k < 6; k++) for (let n = 0; c['rock' + k] && n < c['rock' + k].n; n++) {
    const m = c['rock' + k].mats.subarray(n * 16, n * 16 + 16);
    const up = Math.hypot(m[4], m[5], m[6]);
    out.rocks.push([k, m[12], m[13], m[14], up * rocks[k][1], m[5] / up]); // kind, foot (x, y, z), height, how upright
  }
}
delete me._shoreline;
const { waterAt, groundHeight, dirtDistance, nearestTrail, TRAIL_HALF_WIDTH } = await import('./src/world/land.js');
const wl = {};
for (const z of [1560, 3600, 6255]) for (let i = -4; i <= 4; i++) for (let j = 0; j < 8; j++) {
  const at = [Math.floor(trailX(z) / 12) + i, Math.floor(z / 12) + j];
  const c = me._genCell(...at);
  me._shoreline = () => {};
  const bare = me._genCell(...at);
  delete me._shoreline;
  if (c.solids.length !== bare.solids.length) out.shoreSolid++;
  for (let k = 0; k < 6; k++) for (let n = bare['rock' + k] ? bare['rock' + k].n : 0; c['rock' + k] && n < c['rock' + k].n; n++) {
    const m = c['rock' + k].mats.subarray(n * 16, n * 16 + 16);
    out.shore++;
    const wide = Math.hypot(m[0], m[1], m[2]) * me.rockSpan[k];
    if (wide > 0.6 && !(waterAt(m[12], m[14], wl) < 0 && wl.level - groundHeight(m[12], m[14]) > 0.22)) out.shoreBig++; // (physics.js WADE_DEPTH)
    if (dirtDistance(m[12], m[14], nearestTrail(m[12], m[14], { s: 0, d: 0 })) < TRAIL_HALF_WIDTH + 0.5) out.shoreOnTread++;
  }
}
console.log(JSON.stringify(out));
`;
const run = (look) => JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', RUN], { cwd: ROOT, env: { ...process.env, CLEARLIGHT: look, LOOK2: look }, encoding: 'utf8', maxBuffer: 1 << 26, stdio: ['ignore', 'pipe', 'ignore'] }));

test('rocks bedded deeper: every collider and every top the physics holds a body against is the same number', () => {
  const off = run('');
  const on = run('1');
  assert.deepEqual([off.LOOK2, on.LOOK2], [false, true]);
  assert.deepEqual([off.ground[2], on.ground[2]], ['grass', 'meadow'], 'the sward takes the old lawn\'s place, in its slot');
  assert.ok(off.solids.length > 300 && off.tops.length === off.solids.length / 3, `${off.solids.length / 3} colliders`);
  assert.deepEqual(on.solids, off.solids);
  assert.deepEqual(on.tops, off.tops);
  assert.equal(on.rocks.length, off.rocks.length);
  let deeper = 0;
  for (let i = 0; i < on.rocks.length; i++) {
    const [k, x, y, z, h] = off.rocks[i];
    const [k1, x1, y1, z1, h1] = on.rocks[i];
    assert.deepEqual([k1, x1, z1], [k, x, z], 'the same rock in the same place');
    if (y1 === y && h1 === h) continue; // (one the wheel rides over, a boulder, a slab: fitted to the physics, left alone)
    deeper++;
    const by = (y - y1) / h;
    assert.ok(by > 0.21 && by < 0.53, `sunk by ${by.toFixed(2)} of its height`);
    // a solid one is taller by what it sank (what shows still reaches its top); a pebble is only lower
    assert.ok(Math.abs(h1 - h) < 1e-4 || Math.abs(h1 - h - (y - y1)) < 1e-4, `${h} -> ${h1}`);
  }
  assert.ok(deeper > 60, `${deeper} rocks bedded`);
  // the stones along a waterline (_shoreline): looks only, off the tread, no big one where a rider can still be, as it would have to be solid
  assert.equal(off.shore, 0);
  assert.ok(on.shore > 40, `${on.shore} stones by the water`);
  assert.deepEqual([on.shoreSolid, on.shoreBig, on.shoreOnTread], [0, 0, 0]);
});

test('the cut-out files: a real cut-out, the leaf colour all round it, small enough', async () => {
  const cuts = Object.entries(PROPS.materials).filter(([, f]) => f.cut);
  assert.deepEqual(cuts.map(([k]) => k), ['fern_02', 'grass_medium_01']);
  for (const [name, files] of cuts) {
    const buf = readFileSync(`${ROOT}public/assets/props/${files.cut}`);
    assert.ok(buf.length < 160e3, `${files.cut} ${buf.length}`);
    const { data, info } = await sharp(buf).raw().toBuffer({ resolveWithObject: true });
    assert.deepEqual([info.width, info.height, info.channels], [1024, 1024, 4], '1024 is written into src/gpu/cover.js cutOut');
    let air = 0;
    let leaf = 0;
    let black = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] < 26) air++;
      else if (data[i + 3] > 229) leaf++;
      if (data[i] + data[i + 1] + data[i + 2] < 60) black++;
    }
    const n = info.width * info.height;
    assert.ok(air / n > 0.6 && leaf / n > 0.05, `${name}: air ${(air / n).toFixed(2)}, leaf ${(leaf / n).toFixed(2)}`);
    assert.ok(black / n < 0.001, `${name}: no black under the cut-out for a mip to mix in (${black})`);
    assert.equal((await sharp(`${ROOT}public/assets/props/${files.col}`).metadata()).hasAlpha, false, `${files.col} (?look=0, Cartoon) is untouched`);
  }
});

test('the baked sward (tools/meadow_ground.py): both sizes there, sage and straw (not a lawn), with heights the ground can blend by', async () => {
  for (const [dir, size, most] of [['', 1024, 1300e3], ['lite/', 512, 400e3]]) {
    const at = `${ROOT}public/assets/ground/${dir}meadow_`;
    const col = readFileSync(at + 'col.webp');
    const nrm = readFileSync(at + 'nrm.webp');
    assert.ok(col.length < most && nrm.length < most, `${dir}meadow ${col.length} ${nrm.length}`);
    assert.equal((await sharp(nrm).metadata()).width, size);
    const { channels } = await sharp(col).stats();
    assert.equal((await sharp(col).metadata()).width, size);
    const [red, green, blue, height] = channels;
    assert.ok(Math.abs(green.mean - red.mean) < 12 && red.mean > blue.mean * 1.3, `${red.mean} ${green.mean} ${blue.mean}`);
    assert.ok(height.stdev > 30, `heights ${height.stdev}`);
  }
});
