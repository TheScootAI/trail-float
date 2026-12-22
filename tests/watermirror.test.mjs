// The water's mirror (src/world/watermirror.js, docs/features/water.md): a skyline laid by direction and distance is what a
// flat sheet of water shows. Ridden with made-up lists: no forest, no renderer.
import test from 'node:test';
import assert from 'node:assert/strict';
import { WaterMirror, half, waterDepth, rippleTexture, MW, MH, MIRROR_SPAN, ROW0, ROW_STEP, RIPPLE_N, RIPPLE_RANGE } from '../src/world/watermirror.js';

const back = (h) => (((h >> 10) & 31) ? 2 ** (((h >> 10) & 31) - 15) * (1 + (h & 1023) / 1024) : 0) * (h & 0x8000 ? -1 : 1);
const forest = { protos: [], cells: { peek: () => null } };
const rowOf = (m) => Math.max(0, Math.floor(Math.log2(m / ROW0) / ROW_STEP));
/** A mirror holding one list, laid from (0, 3, 0) looking along +z. */
function laid(things, yaw = 0) {
  const m = new WaterMirror();
  m._gather = () => (m.near = [new Float32Array(things.flat())]);
  const n = m.update(forest, 0, 3, 0, yaw);
  const at = (a, row, c = 0) => back(m.data[(row * MW + Math.round((a - m.view.value.z) / (MIRROR_SPAN / MW))) * 4 + c]);
  return { m, n, at };
}
const tree = (x, z, top, w = 3, shape = 0) => [x, z, top, w, shape, 1, 0, 0, 0, 0.3];

test('halves are halves', () => {
  for (const v of [0, 1, 0.1, 0.337, 2.5, 60, -1]) assert.ok(Math.abs(back(half(v)) - v) <= Math.abs(v) / 900, `${v}`);
});

test('a tree stands in the mirror as high as a flat sheet shows it, only from the water before it', () => {
  const { n, at } = laid([tree(0, 60, 15)]);
  assert.equal(n, 1);
  for (const f of [4, 20, 40]) assert.ok(Math.abs(at(0, rowOf(f)) - 18 / 60) < 0.02, `from water ${f} m off`); // (the eye 3 m over the water sees its top 3 + 15 m up over 60)
  assert.equal(at(0, rowOf(60) + 1), 0, 'nothing from the water beyond it');
  assert.equal(at(0.3, 0), 0, 'nor beside it');
});

test('behind a near tree the far ones are still mirrored in the far water', () => {
  const { at } = laid([tree(0, 6, 20), tree(0, 80, 20)]);
  assert.ok(at(0, 0) > 3, 'the near one, from the water at our feet');
  assert.ok(Math.abs(at(0, rowOf(20)) - 23 / 80) < 0.02, 'the far one, from water past the near one');
});

test('a bank is a line: each direction meets it where it runs', () => {
  const bank = (z, way = -1) => [0, z, 1, 30, 3, 1, 0, 0, way, 0]; // (60 m of it, running along x)
  const { at } = laid([bank(40)]);
  assert.ok(Math.abs(1 / at(0, MH, 1) - 40) < 0.5);
  assert.ok(Math.abs(1 / at(0.5, MH, 1) - 40 / Math.cos(0.5)) < 0.5);
  assert.ok(Math.abs(at(0, MH) - 4 / 40) < 0.01);
  assert.equal(laid([bank(40, 1)]).at(0, MH), 0, 'and from behind it there is none');
});

test('turning the camera does not resample the trees', () => {
  const a = laid([tree(5, 60, 15)], 0);
  const b = laid([tree(5, 60, 15)], 0.2);
  const step = MIRROR_SPAN / MW;
  for (let k = 20; k < 45; k++) assert.ok(Math.abs(a.at(k * step, 2) - b.at(k * step, 2)) < 1e-3);
});

test("the water's depth is the bed's (land.js groundHeight)", async () => {
  const { groundHeight, waterAt, trailX } = await import('../src/world/land.js');
  let seen = 0;
  for (const z of [2000, 3560, 3700]) {
    for (let d = 0; d < 60; d += 1.5) {
      const w = {};
      const x = trailX(z) + d;
      const sd = waterAt(x, z, w);
      if (!(sd < -0.5) || w.isle) continue;
      seen++;
      assert.ok(Math.abs(w.level - groundHeight(x, z) - waterDepth(sd, w)) < 0.02, `z ${z}, ${d} m left`);
    }
  }
  assert.ok(seen > 20);
});

test('ripples: a slope with no lean of its own, its spread 1', () => {
  const d = rippleTexture().image.data;
  for (const c of [0, 1]) {
    let sum = 0;
    for (let i = c; i < d.length; i += 4) sum += d[i];
    assert.ok(Math.abs(sum / (RIPPLE_N * RIPPLE_N) - 127.5) < 1.5);
  }
  let v = 0;
  for (let i = 0; i < d.length; i += 4) v += (((d[i] - 127.5) / 127.5) * RIPPLE_RANGE) ** 2 + (((d[i + 1] - 127.5) / 127.5) * RIPPLE_RANGE) ** 2;
  assert.ok(Math.abs(v / (2 * RIPPLE_N * RIPPLE_N) - 1) < 0.1, `spread ${v / (2 * RIPPLE_N * RIPPLE_N)}`);
});
