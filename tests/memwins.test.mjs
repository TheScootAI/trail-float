// Memory wins (src/memwins.js; docs/features/memory-budget.md "Memory wins"): the switch, the release-after-upload
// policy, and rider switching with characters whose pictures were let go.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MEMWINS, memwinsOn, memwins, releaseAfterUpload, imageBytes } from '../src/memwins.js';
import { Built, Picks } from '../src/riderload.js';

const src = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const q = (s) => new URLSearchParams(s);

test('memwins.js is pure: no three.js, no DOM', () => {
  const text = src('src/memwins.js');
  assert.ok(!/from ['"]three/.test(text));
  assert.ok(!/\b(document|window|location)\./.test(text));
});

test('?memwins: on by default, 0 / off / false turns it off, 1 / on / empty on, junk keeps the default', () => {
  assert.equal(MEMWINS, true);
  assert.equal(memwinsOn(q('')), true);
  assert.equal(memwinsOn(q('play&frames=3')), true);
  for (const v of ['0', 'off', 'false', 'no', 'OFF']) assert.equal(memwinsOn(q('memwins=' + v)), false, v);
  for (const v of ['1', 'on', 'true', 'yes', '']) assert.equal(memwinsOn(q('memwins=' + v)), true, v);
  assert.equal(memwinsOn(q('memwins=maybe')), true);
  assert.equal(memwinsOn(q('memwins=maybe'), false), false, 'junk keeps the fallback');
  assert.equal(memwinsOn(q(''), false), false, 'the constant is the fallback');
  assert.equal(memwinsOn(null), true);
  assert.equal(memwins.on, false, 'off until main.js sets it');
});

test('main.js sets the switch before anything is built, shows it on the build line, and has no handler when off', () => {
  const m = src('src/main.js');
  const set = m.indexOf('memwins.on = memwinsOn(params)');
  assert.ok(set > 0 && set < m.indexOf('async function boot()'), 'set at module level, before boot');
  assert.match(m, /memwins\.on \? ' · memwins' : ''/);
  assert.match(m, /if \(memwins\.on\) \{\s*canvas\.addEventListener\('webglcontextlost'/);
  assert.match(m, /addEventListener\('webglcontextrestored'/);
  // every freeing site asks the switch
  assert.match(src('src/rider/skin.js'), /if \(memwins\.on\) armSkin\(/);
  assert.match(src('src/world/signs.js'), /if \(memwins\.on\) \{\s*tex\.onUpdate/);
  assert.match(src('src/world/trees.js'), /export function armTreeArrays\(protos\) \{\s*if \(!memwins\.on\) return 0;/);
});

test('a shared picture is let go only after every texture showing it is uploaded, once', () => {
  const a = { src: 'A' }, a2 = { src: 'A' }, b = { src: 'B' }, none = { src: null };
  const released = [];
  const up = releaseAfterUpload([a, a2, b, none], (t) => t.src, (k) => released.push(k));
  assert.equal(up(a), false, 'A still waits for its clone');
  assert.deepEqual(released, []);
  assert.equal(up(b), true);
  assert.deepEqual(released, ['B']);
  assert.equal(up(a), false, 'an upload counted once');
  assert.equal(up(a2), true);
  assert.deepEqual(released, ['B', 'A']);
  assert.equal(up(a2), false, 'a re-upload of a released key does nothing');
  assert.equal(up(none), false, 'a null key is never let go');
  assert.equal(up({ src: 'C' }), false, 'an untracked texture does nothing');
  assert.deepEqual(released, ['B', 'A']);
});

test('imageBytes: RGBA8, no mipmaps', () => {
  assert.equal(imageBytes(1024, 1024), 4194304);
  assert.equal(imageBytes(3584, 2304), 33030144); // the sign atlas (signs.js: 7 x 512 by 2304)
  assert.equal(imageBytes(0, 10), 0);
});

// A character as the switching code sees it: textures sharing pictures, closed after their upload
// (skin.js armSkin / trackSkin), decoded again on a restore (rehydrateSkin).
function fakeSkin(name) {
  const pics = [{ w: 1024, open: true }, { w: 512, open: true }];
  const texs = [{ pic: pics[0] }, { pic: pics[0] }, { pic: pics[1] }];
  const skin = { name, pics, texs, closed: false, disposed: false, decodes: 1 };
  skin.uploaded = releaseAfterUpload(texs, (t) => (t.pic.open ? t.pic : null), (p) => ((p.open = false), (skin.closed = true)));
  skin.draw = () => {
    for (const t of texs) {
      if (!t.pic.open && !t.onGpu) throw new Error(`${name}: a closed picture cannot be uploaded`);
      if (!t.onGpu) (t.onGpu = true), skin.uploaded(t);
    }
  };
  skin.loseContext = () => texs.forEach((t) => (t.onGpu = false));
  skin.rehydrate = () => {
    for (const p of skin.pics) p.open = true;
    skin.decodes++;
    skin.closed = false;
    skin.uploaded = releaseAfterUpload(texs, (t) => (t.pic.open ? t.pic : null), (p) => ((p.open = false), (skin.closed = true)));
  };
  return skin;
}

test('rider switching with let-go pictures: switching back wears the same built character, no rebuild', () => {
  const built = new Built(3, (s) => (s.disposed = true));
  const picks = new Picks();
  const make = (n) => (built.has(n) ? built.get(n) : (built.put(n, fakeSkin(n)), built.get(n)));
  const rb = make('rootbeer');
  built.wear('rootbeer');
  rb.draw();
  assert.ok(rb.closed && rb.pics.every((p) => !p.open), 'closed once all three textures were up');
  const hl = make('howlau');
  built.wear('howlau');
  hl.draw();
  // back to Rootbeer: the built one, its pictures still on the GPU, drawn without a second decode
  assert.ok(built.has('rootbeer'));
  const again = built.get('rootbeer');
  built.wear('rootbeer');
  assert.equal(again, rb);
  assert.doesNotThrow(() => again.draw());
  assert.equal(rb.decodes, 1);
  // the last pick wins while a download is out
  const t1 = picks.begin('player', 'gent');
  const t2 = picks.begin('player', 'pixie');
  assert.equal(picks.settle(t1), false, 'overtaken');
  assert.equal(picks.settle(t2), true);
});

test('after a lost context the worn closed character is decoded again before a frame, the others dropped', () => {
  const built = new Built(3, (s) => (s.disposed = true));
  const skins = ['rootbeer', 'howlau', 'gent'].map((n) => (built.put(n, fakeSkin(n)), built.get(n)));
  built.wear('gent');
  for (const s of skins) s.draw();
  for (const s of skins) s.loseContext();
  assert.throws(() => skins[0].draw(), /cannot be uploaded/, 'why restoreGraphics draws nothing first');
  // restoreGraphics: the worn one from its kept bytes; the others with a closed picture are dropped (a pick rebuilds them)
  for (const [name, s] of [...built.map]) if (s.closed) name === built.worn ? s.rehydrate() : built.drop(name);
  assert.deepEqual(built.names, ['gent']);
  assert.ok(skins[0].disposed && skins[1].disposed && !skins[2].disposed);
  assert.doesNotThrow(() => skins[2].draw());
  assert.ok(skins[2].closed && skins[2].decodes === 2, 'closed again after the re-upload');
  assert.equal(built.drop('gent'), false, 'the worn one is never dropped');
  // a pick of a dropped one builds it afresh, as any evicted character
  assert.equal(built.has('rootbeer'), false);
});

test('restoreGraphics refills each freed thing, and reloads rather than show a blank screen', () => {
  const m = src('src/main.js');
  const body = m.slice(m.indexOf('async function restoreGraphics'), m.indexOf('gl.restore = restoreGraphics'));
  for (const call of ['terrain.restore()', 'forest.restore(renderer)', 'signs.restore()', 'env.bakeEnvironment(renderer)', 'workshop.restore()', 'rehydrateSkin(skin, await riderFile(name).p)', 'b.drop(name)', 'memwins.lost !== lostAt', 'location.reload()', "hud.toast('Graphics restored'", 'pause()']) assert.ok(body.includes(call), call);
  assert.match(m, /if \(gl\.down\) \{\s*\/\/[^\n]*\n\s*requestAnimationFrame\(frame\);\s*return;/, 'no frame updated or drawn while down');
  assert.match(src('src/world/forest.js'), /restore\(renderer\) \{[\s\S]*?regrowTreeArrays[\s\S]*?_bakeImpostors/);
});
