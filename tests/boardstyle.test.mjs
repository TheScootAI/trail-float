// The Workshop's board style: palette, saved JSON, and the colours the board is given.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PALETTE, DEFAULT_STYLE, CHARACTER, GUARD_COLORS, GUARD_FALLBACK, normaliseStyle, parseStyle, serialiseStyle, railColor, bumperColor, colorName, TUNE_KEY, DEFAULT_TUNE, normaliseTune, parseTune, serialiseTune } from '../src/boardstyle.js';

test('the palette is a dozen distinct lower-case hex colours, and the default bumper is in it', () => {
  assert.ok(PALETTE.length >= 10 && PALETTE.length <= 18); // (12, and six more found on the trail: tests/finds.test.mjs)
  const hexes = PALETTE.map((p) => p.hex);
  assert.equal(new Set(hexes).size, hexes.length);
  for (const h of hexes) assert.match(h, /^#[0-9a-f]{6}$/);
  assert.ok(hexes.includes(DEFAULT_STYLE.bumper));
  assert.equal(DEFAULT_STYLE.rail, CHARACTER);
});

test('nothing saved, bad JSON or the wrong shape gives the default', () => {
  for (const text of [null, undefined, '', '{', 'null', '42', '"red"', '[]', 'true', '{"rail":', 'NaN']) {
    assert.deepEqual(parseStyle(text), { ...DEFAULT_STYLE }, String(text));
  }
});

test('unknown colours fall back part by part', () => {
  assert.deepEqual(parseStyle('{"rail":"#123456","bumper":"#ff4fa3"}'), { rail: CHARACTER, bumper: '#ff4fa3' });
  assert.deepEqual(parseStyle('{"rail":"#d42a2a","bumper":"chartreuse"}'), { rail: '#d42a2a', bumper: DEFAULT_STYLE.bumper });
  assert.deepEqual(parseStyle('{"rail":7,"bumper":{}}'), { ...DEFAULT_STYLE });
  assert.deepEqual(normaliseStyle({ rail: '#D42A2A' }), { rail: '#d42a2a', bumper: DEFAULT_STYLE.bumper }, 'case does not matter');
  assert.equal(normaliseStyle({ bumper: CHARACTER }).bumper, DEFAULT_STYLE.bumper, 'bumpers have no character colour');
});

test('a style survives a save and a load', () => {
  const s = { rail: '#2b6fe8', bumper: '#ffd21f' };
  assert.deepEqual(parseStyle(serialiseStyle(s)), s);
  assert.deepEqual(parseStyle(serialiseStyle({ ...s, extra: 1 })), s, 'extra fields are dropped');
});

test('Character rail guards follow the rider; a picked colour does not', () => {
  const def = { ...DEFAULT_STYLE };
  for (const [rider, hex] of Object.entries(GUARD_COLORS)) assert.equal(railColor(def, rider), hex);
  assert.equal(railColor(def, 'nobody'), GUARD_FALLBACK);
  const red = { rail: '#d42a2a', bumper: DEFAULT_STYLE.bumper };
  assert.equal(railColor(red, 'michelle'), 0xd42a2a);
  assert.equal(railColor(red, 'bolt'), 0xd42a2a);
  assert.equal(railColor({ rail: '#bad' }, 'bolt'), GUARD_COLORS.bolt, 'an invalid choice is the character colour');
});

test('bumper colour and names', () => {
  assert.equal(bumperColor(DEFAULT_STYLE), parseInt(DEFAULT_STYLE.bumper.slice(1), 16));
  assert.equal(bumperColor({ bumper: '#ff7a1a' }), 0xff7a1a);
  assert.equal(colorName(CHARACTER), 'Character');
  assert.equal(colorName('#FF7A1A'), 'Orange');
  assert.equal(colorName('#000001'), '');
});

// --- the board model itself (rider/board.js imports three.js; a stand-in canvas is enough for its textures)

async function boards() {
  globalThis.document ??= {
    createElement: () => ({ width: 0, height: 0, getContext: () => ({ createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }), putImageData() {} }) }),
  };
  const THREE = await import('three');
  const { makeBoard, setBoardColors, setGuardColor } = await import('../src/rider/board.js');
  const { WHEEL_R } = await import('../src/rider/dims.js');
  const count = (b) => {
    let tris = 0;
    let meshes = 0;
    b.traverse((o) => {
      if (!o.isMesh) return;
      meshes++;
      const g = o.geometry;
      tris += (g.index ? g.index.count : g.attributes.position.count) / 3;
    });
    return { meshes, tris };
  };
  const frameBox = (b) => {
    const box = new THREE.Box3();
    for (const m of b.userData.tilt.children) if (m.isMesh) box.expandByObject(m);
    return box;
  };
  return { THREE, makeBoard, setBoardColors, setGuardColor, WHEEL_R, count, frameBox };
}

test('the Workshop hero board: the riding board unchanged, same outline, tyre within WHEEL_R, colours on both', async () => {
  const { makeBoard, setBoardColors, setGuardColor, WHEEL_R, count, frameBox } = await boards();
  const ride = makeBoard();
  const t0 = performance.now();
  const hero = makeBoard({ detail: 'hero' });
  const ms = performance.now() - t0;
  const r = count(ride);
  const h = count(hero);
  assert.deepEqual(r, { meshes: 8, tris: 7112 }, 'the riding board is what it was, less its axle cap (the owner: no big bolt in the middle)');
  assert.ok(h.tris >= 30000 && h.tris <= 80000, `hero triangles ${h.tris}`);
  assert.ok(h.meshes <= 12, `hero meshes ${h.meshes}`);
  // the same outline: the frame's box agrees within 2 mm on every side (small fittings stand a little prouder)
  const a = frameBox(ride);
  const b = frameBox(hero);
  for (const k of ['x', 'y', 'z']) {
    assert.ok(Math.abs(a.min[k] - b.min[k]) < 0.002, `min ${k}: ${a.min[k]} vs ${b.min[k]}`);
    assert.ok(Math.abs(a.max[k] - b.max[k]) < 0.002, `max ${k}: ${a.max[k]} vs ${b.max[k]}`);
  }
  // no part of the hero wheel reaches past the tyre's radius (the lug tops are WHEEL_R on the crown)
  let rmax = 0;
  hero.userData.wheel.traverse((o) => {
    if (!o.isMesh) return;
    const p = o.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) rmax = Math.max(rmax, Math.hypot(p.getY(i), p.getZ(i)));
  });
  assert.ok(rmax <= WHEEL_R + 1e-6 && rmax > WHEEL_R - 0.0005, `hero tyre radius ${rmax}`);
  // both colour hooks work on both boards
  for (const board of [ride, hero]) {
    setBoardColors(board, 0x123456, 0xabcdef);
    assert.equal(board.userData.guardMat.color.getHex(), 0x123456);
    assert.equal(board.userData.bumperMat.color.getHex(), 0xabcdef);
    setGuardColor(board, 'bolt');
    assert.equal(board.userData.guardMat.color.getHex(), GUARD_COLORS.bolt);
  }
  // the Workshop rests either board tail down on its bumper at about the same angle (0.357 rad measured
  // with the riding board before the hero board existed)
  const { restAngle } = await import('../src/workshop.js');
  const t1 = performance.now();
  const rr = restAngle(ride);
  const rh = restAngle(hero);
  const restMs = performance.now() - t1;
  assert.equal(rr.touches, 'bumper');
  assert.equal(rh.touches, 'bumper');
  assert.ok(Math.abs(rr.angle - 0.3567) < 0.001, `riding board rests at ${rr.angle}`);
  assert.ok(Math.abs(rh.angle - rr.angle) < 0.01, `hero board rests at ${rh.angle}`);
  assert.ok(Math.abs(rh.gap) < 1e-6);
  console.log(`# rest angles: ride ${rr.angle.toFixed(4)}, hero ${rh.angle.toFixed(4)} (${restMs.toFixed(0)} ms for both)`);
  console.log(`# hero board:${h.meshes} meshes, ${h.tris} triangles, built in ${ms.toFixed(0)} ms (riding board ${r.meshes} / ${r.tris})`);
});

// On a phone held sideways the Board tuning box lay over the board's tail (docs/features/workshop.md "The whole board on a phone").
test('Workshop framing: the board fits the free space from any side, and fills it', async () => {
  const { fitBoard } = await import('../src/workshop.js');
  const T = { x: 0.03, y: 1.06, z: 0.02 }; // (workshop.js TARGET)
  const pts = [];
  for (const x of [-0.38, 0.38]) for (const z of [-0.12, 0.12]) for (const y of [0, 0.06]) pts.push({ x: T.x + x, y: 0.93 + y + (x > 0 ? 0.24 : 0), z: T.z + z });
  const H = 390, tanV = Math.tan((18 * Math.PI) / 180);
  for (const [w, h] of [[349, 184], [200, 114], [440, 224]]) {
    for (const yaw of [-1.2, -0.5, 0, 0.5, 1.2]) for (const pitch of [0.06, 0.3, 0.8]) {
      const f = fitBoard(pts, yaw, pitch, w, h, H, tanV);
      const cam = { x: f.d * Math.sin(yaw) * Math.cos(pitch), y: f.d * Math.sin(pitch), z: f.d * Math.cos(yaw) * Math.cos(pitch) };
      let fill = 0;
      for (const p of pts) {
        const v = { x: p.x - T.x - cam.x, y: p.y - T.y - cam.y, z: p.z - T.z - cam.z };
        const deep = -(v.x * cam.x + v.y * cam.y + v.z * cam.z) / f.d;
        const right = v.x * Math.cos(yaw) - v.z * Math.sin(yaw);
        const up = v.y * Math.cos(pitch) - (v.x * Math.sin(yaw) + v.z * Math.cos(yaw)) * Math.sin(pitch);
        const k = H / 2 / tanV / deep;
        const ex = Math.abs(right * k - f.x) / (w / 2), ey = Math.abs(up * k - f.y) / (h / 2);
        assert.ok(ex < 1.02 && ey < 1.02, `${w} x ${h}, yaw ${yaw}, pitch ${pitch}: a corner is out (${ex.toFixed(2)}, ${ey.toFixed(2)})`);
        fill = Math.max(fill, ex, ey);
      }
      assert.ok(fill > 0.95, `${w} x ${h}, yaw ${yaw}, pitch ${pitch}: it fills the space (${fill.toFixed(2)})`);
    }
  }
  assert.ok(Math.abs(fitBoard(pts, 0.5, 0.3, 349, 184, H, tanV, 0.4).x) < 1e-9, 'zoomed right in, the wheel is in the middle');
});

test('board tuning: the pushback warning is on by default; only an explicit false turns it off; bad text is the default', () => {
  assert.equal(TUNE_KEY, 'tf-board-tune');
  const D = { pushbackWarning: true, ridersCollide: false };
  assert.deepEqual(DEFAULT_TUNE, D);
  for (const text of [null, undefined, '', '{', 'null', '42', '[]', '{"pushbackWarning":"no"}', '{"pushbackWarning":0}', '{}', '{"ridersCollide":1}', '{"ridersCollide":"yes"}']) {
    assert.deepEqual(parseTune(text), D, String(text));
  }
  assert.deepEqual(parseTune('{"pushbackWarning":false,"other":1}'), { pushbackWarning: false, ridersCollide: false }, 'unknown keys are dropped');
  assert.deepEqual(parseTune(serialiseTune({ pushbackWarning: false })), { pushbackWarning: false, ridersCollide: false });
  assert.deepEqual(normaliseTune({ pushbackWarning: true }), D);
  // riders collide (pileup.js collide): off by default, on only by an explicit true, kept through a save
  assert.deepEqual(parseTune(serialiseTune({ ridersCollide: true })), { pushbackWarning: true, ridersCollide: true });
  assert.deepEqual(parseTune('{"pushbackWarning":true}'), D, 'a tuning saved before the switch: off');
});

// Workshop swatch tap targets (the 44 px rule, menu.md): the colour is a .sw inside a button that is the hit area. No browser:
// the CSS text of workshop.js is read.
test('Workshop swatches: each button is at least 44 px tall (40 under 340 px of height, the one documented exception) and 44 px wide at the sizes that matter', async () => {
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(new URL('../src/workshop.js', import.meta.url), 'utf8');
  assert.match(src, /\.wsGrid button \{[^}]*height: 44px;/, '44 px tall by default');
  assert.match(src, /@media \(max-height: 340px\) \{[\s\S]*?\.wsGrid button \{ height: 40px; \}/, '40 px at 292 high, where 44 does not fit');
  assert.match(src, /\.wsGrid \.sw \{[^}]*background: var\(--c\)/, 'the colour is the inner .sw');
  assert.match(src, /sw\.className = 'sw'/, 'each swatch gets one');
  // columns x panel width: 9 across in a 440 px panel (28 px padding) is 45.7 px a cell; 10 across in 468 px (24 px padding) is 44.4
  assert.ok((440 - 28) / 9 >= 44 && (468 - 24) / 10 >= 44);
  assert.match(src, /width: min\(440px, 52vw\)/);
  assert.match(src, /width: min\(468px, 55vw\)/);
});
