// Memory wins (src/memwins.js; docs/features/memory-budget.md "Memory wins"): the switch, the release-after-upload
// policy, and rider switching with characters whose pictures were let go.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MEMWINS, memwinsOn, memwins, releaseAfterUpload, imageBytes, callUploads, dropWithGeometry, keepShaders, neverSkip, drawUnseen, lostPlan, LOST_GAP, packRide, unpackRide, RESUME_AGE } from '../src/memwins.js';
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

// --- three's new renderer (callUploads, dropWithGeometry, keepShaders): against three's own classes, with a backend that only counts
const R3 = '../node_modules/three/src/renderers/common/';
const { default: Attributes } = await import(R3 + 'Attributes.js');
const { default: RenderObjects } = await import(R3 + 'RenderObjects.js');
const { default: Info } = await import(R3 + 'Info.js');
const THREE = await import('../node_modules/three/src/Three.js');

test('callUploads: a freed attribute keeps its kind, count and counted size; an ordinary one keeps its array', () => {
  const made = [];
  const info = new Info();
  const attributes = new Attributes({ createAttribute: (a) => made.push(a.array.length), createIndexAttribute: (a) => made.push(a.array.length), updateAttribute() {}, destroyAttribute() {} }, info);
  callUploads({ _attributes: attributes });
  const freed = new THREE.BufferAttribute(new Float32Array(300), 3);
  freed.onUpload(function () {
    this.array = null;
  });
  const kept = new THREE.BufferAttribute(new Uint16Array(6), 1);
  attributes.update(freed, 1); // (AttributeType.VERTEX)
  attributes.update(freed, 1);
  attributes.update(kept, 2); // (INDEX)
  assert.deepEqual(made, [300, 6], 'uploaded once, whole');
  assert.ok(freed.array instanceof Float32Array && freed.array.length === 0);
  assert.equal(freed.count, 100);
  assert.equal(info.memory.attributesSize, 1200, 'counted before it went');
  assert.equal(kept.array.length, 6);
});

test('dropWithGeometry: a disposed geometry takes its render objects, one whose mesh moved on keeps them', () => {
  const gone = [];
  const none = { delete() {}, deleteForRender: (o) => gone.push(o), deleteVertexState() {}, deleteNodeAttributes() {}, getCacheKey: () => 1, getCustomProgramCacheKey: () => 'k' };
  const lights = new THREE.EventDispatcher();
  const renderer = { _currentSourceMaterial: null, contextNode: { id: 1, version: 0 }, backend: {}, currentSamples: 0 };
  const objects = (renderer._objects = new RenderObjects(renderer, none, none, none, none, null));
  dropWithGeometry(renderer);
  const material = new THREE.MeshBasicMaterial();
  const cam = {};
  const draw = (mesh, ctx) => objects.get(mesh, material, {}, cam, lights, ctx, null);
  const [colour, shadow] = [{ buildKey: 1 }, { buildKey: 2 }];
  const geo = () => new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3));
  const a = new THREE.Mesh(geo(), material);
  const b = new THREE.Mesh(geo(), material);
  for (const m of [a, b]) for (const c of [colour, shadow]) draw(m, c);
  assert.equal(objects._renderObjects.size, 4);
  a.geometry.dispose();
  assert.equal(objects._renderObjects.size, 2, 'both passes of it');
  assert.ok(gone.every((o) => o.object === a));
  const old = b.geometry;
  b.geometry = geo();
  old.dispose();
  assert.equal(objects._renderObjects.size, 2, 'b is drawn on, with its new geometry');
  draw(b, colour);
  b.geometry.dispose(); // (the shadow's has not seen the new one yet: it goes with the next)
  assert.equal(objects._renderObjects.size, 1);
  draw(a, colour); // (drawn again after all: made again)
  assert.equal(objects._renderObjects.size, 2);
});

test('keepShaders: a shader state and a pipeline are used once more than their users', () => {
  const made = [];
  const renderer = { _nodes: { _createNodeBuilderState: () => ({ usedTimes: 0 }) }, backend: { createRenderPipeline: (o, p) => made.push([o, p]) } };
  keepShaders(renderer);
  assert.equal(renderer._nodes._createNodeBuilderState({}).usedTimes, 1);
  const o = { pipeline: { usedTimes: 0, vertexProgram: { usedTimes: 2 }, fragmentProgram: { usedTimes: 0 } } };
  renderer.backend.createRenderPipeline(o, null);
  assert.deepEqual(o.pipeline, { usedTimes: 1, vertexProgram: { usedTimes: 3 }, fragmentProgram: { usedTimes: 1 } });
  assert.deepEqual(made, [[o, null]]);
  // three's own names for what is changed here
  for (const [file, names] of [
    ['Pipelines.js', ['this.backend.createRenderPipeline( renderObject, promises )', 'pipeline.usedTimes === 0', 'fragmentProgram.usedTimes']],
    ['nodes/NodeManager.js', ['_createNodeBuilderState( nodeBuilder )', 'nodeBuilderState.usedTimes === 0']],
    ['Renderer.js', ['this._attributes = new Attributes(', 'this._objects = new RenderObjects(', 'this._nodes = new NodeManager(']],
  ]) for (const n of names) assert.ok(src('node_modules/three/src/renderers/common/' + file).includes(n), `${file}: ${n}`);
});

test('neverSkip: a frame that meets a pipeline still being built builds it itself; drawUnseen\'s own picture and one that failed go without', () => {
  for (const gpu of [true, false]) {
    const data = new Map();
    const get = (k) => data.get(k) || data.set(k, {}).get(k);
    const built = [];
    const finish = (o, p) => (built.push(o), (get(p).pipeline = 'made'));
    const backend = { get, isWebGPUBackend: gpu, pipelineUtils: { createRenderPipeline: (o, jobs) => (assert.equal(jobs, null), finish(o, get(o).pipeline)) }, _completeCompile: finish };
    if (gpu) delete backend._completeCompile;
    else delete backend.pipelineUtils;
    const pipelines = Object.assign(Object.create({ updateForRender() {} }), { get, isReady: (o) => get(get(o).pipeline).pipeline != null });
    neverSkip({ _pipelines: pipelines, backend });
    const ground = {};
    const broken = {};
    get(ground).pipeline = { name: 'asked for ahead' };
    get(broken).pipeline = { name: 'broken' };
    get(get(broken).pipeline).error = true;
    pipelines.updateForRender = () => {}; // (drawUnseen at work)
    assert.equal(pipelines.isReady(ground), false);
    delete pipelines.updateForRender;
    assert.equal(pipelines.isReady(ground), true, 'the ground is there in the first frame');
    assert.equal(pipelines.isReady(ground), true);
    assert.deepEqual(built, [ground], 'once');
    assert.equal(pipelines.isReady(broken), false);
  }
  for (const [file, names] of [
    ['common/Pipelines.js', ['return pipelineData.pipeline !== undefined && pipelineData.pipeline !== null;']],
    ['common/Renderer.js', ['if ( this._pipelines.isReady( renderObject ) ) {']],
    ['webgpu/WebGPUBackend.js', ['this.pipelineUtils = new WebGPUPipelineUtils( this );']],
    ['webgpu/utils/WebGPUPipelineUtils.js', ['pipelineData.pipeline = device.createRenderPipeline(', 'pipelineData.error = true;']],
    ['webgl-fallback/WebGLBackend.js', ['_completeCompile( renderObject, pipeline ) {', 'pipeline: programGPU']],
  ]) for (const n of names) assert.ok(src('node_modules/three/src/renderers/' + file).includes(n), `${file}: ${n}`);
  // a whole frame (Start at, a boot, a respawn) warms in line, and the frame after a jump is built where the camera then is
  const m = src('src/main.js');
  assert.ok(m.includes('drawUnseen(renderer, scene, camera, list, post ? post.sceneRT : null, sync)'));
  assert.match(m.slice(m.indexOf('function resetTo(')), /^[\s\S]{0,1500}restream = true;/);
  assert.match(m, /let restream = true;/); // (a boot straight into a ride too: its water came two cells a frame, with nothing mirrored in it)
});

test('a lost device: once again, once on WebGL 2, then stop; a minute later it counts afresh', () => {
  assert.deepEqual(lostPlan(null, 1e6), { n: 1, do: 'again' });
  assert.deepEqual(lostPlan({ at: 1e6, n: 1 }, 1e6 + 5000), { n: 2, do: 'fallback' });
  assert.deepEqual(lostPlan({ at: 1e6, n: 2 }, 1e6 + 5000), { n: 3, do: 'stop' });
  assert.deepEqual(lostPlan({ at: 1e6, n: 2 }, 1e6 + LOST_GAP), { n: 1, do: 'again' });
});

test('the ride kept over a lost device: read back, not when old or not one', () => {
  const t = packRide({ s: 812.5, distance: 700, health: 64 }, 1000);
  const r = unpackRide(t, 2000);
  assert.equal(r.s, 812.5);
  assert.equal(r.health, 64);
  assert.equal(unpackRide(t, 1000 + RESUME_AGE), null);
  for (const bad of [null, '', '{', '3', '{"v":1,"at":1}', '{"v":2,"at":1,"s":3}']) assert.equal(unpackRide(bad, 2000), null, String(bad));
});

test('drawUnseen: only the groups and the lights are drawn, the pipelines asked for ahead, everything put back (also when the draw throws)', async () => {
  const scene = new THREE.Scene();
  const light = new THREE.DirectionalLight();
  const [seen, hidden, inner] = [new THREE.Mesh(), new THREE.Group(), new THREE.Mesh()];
  hidden.visible = false;
  hidden.add(inner);
  scene.add(light, seen, hidden);
  const camera = new THREE.PerspectiveCamera();
  let drawn = null;
  let target = 'the screen';
  const asked = [];
  const pipelines = Object.create({ updateForRender: () => assert.fail('built in the frame'), getForRender: (o, jobs) => (asked.push(o), jobs.push(Promise.resolve())) });
  const renderer = {
    _pipelines: pipelines,
    updateFrame() {},
    getRenderTarget: () => target,
    setRenderTarget: (t) => (target = t),
    render(s, cam) {
      drawn = [];
      s.traverseVisible((o) => (o.isMesh || o.isLight) && o.layers.test(cam.layers) && drawn.push(o));
      assert.equal(target, 'the game\'s');
      pipelines.updateForRender(inner);
      if (renderer.fails) throw new Error('lost');
    },
  };
  const as = () => [light, seen, hidden, inner].map((o) => [o.visible, o.layers.mask, o.frustumCulled]);
  const before = JSON.stringify(as());
  await drawUnseen(renderer, scene, camera, [hidden], 'the game\'s');
  assert.deepEqual(drawn, [light, inner]);
  assert.deepEqual(asked, [inner]);
  assert.equal(JSON.stringify(as()), before);
  assert.equal(target, 'the screen');
  assert.ok(!Object.hasOwn(pipelines, 'updateForRender'));
  assert.equal(camera.layers.mask, 1);
  const inLine = pipelines.updateForRender;
  Object.getPrototypeOf(pipelines).updateForRender = (o) => asked.push(['now', o]);
  drawUnseen(renderer, scene, camera, [hidden], 'the game\'s', true);
  assert.deepEqual(asked.pop(), ['now', inner], 'now: built in line');
  Object.getPrototypeOf(pipelines).updateForRender = inLine;
  const guest = new THREE.Mesh();
  await drawUnseen(renderer, scene, camera, [guest], 'the game\'s');
  assert.deepEqual(drawn, [light, guest], 'not in the scene yet: in it for the draw');
  assert.equal(guest.parent, null);
  const kit = new THREE.Group().add(new THREE.Mesh(), new THREE.Mesh());
  await drawUnseen(renderer, scene, camera, [kit.children[1]], 'the game\'s');
  assert.deepEqual(drawn, [light, kit.children[1]], 'one part of a kit that is not in the scene');
  assert.equal(kit.parent, null);
  renderer.fails = true;
  assert.throws(() => drawUnseen(renderer, scene, camera, [hidden], 'the game\'s'), /lost/);
  assert.equal(JSON.stringify(as()), before);
  assert.ok(!Object.hasOwn(pipelines, 'updateForRender'));
  for (const n of ['getForRender( renderObject, promises = null )', 'this.getForRender( renderObject )']) assert.ok(src('node_modules/three/src/renderers/common/Pipelines.js').includes(n), n);
});
