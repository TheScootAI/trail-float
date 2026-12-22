// What a ride costs the graphics card's side, by count, on any backend (no frame time: software drawing says nothing there):
//   node tools/gpuride.cjs [--backend webgpu|fallback|classic] [--z 120] [--m 4200] [--every 3.5] [--speed 7] [--size 211x98]
//                          [--extra 'q=medium&time=sunset'] [--row 400] [--boot JS] [--json FILE] [--list] [--draw]
// Rides the autopilot `--m` metres (4200 is ten minutes at 7 m/s), drawing one frame every `--every` metres, each with the
// whole of present() before it. The draw calls themselves are left out (--draw: made): everything three does for a frame is
// done, the software rasteriser is spared, and nothing counted here depends on it. A fall is put back on the trail a few metres on. Prints:
//   built in the frame  render pipelines (classic: programs) made by a frame that then has to wait for them, by the pass and
//                       material that asked, with the metre it happened at. "again": one that had been thrown away since.
//   shader builds       node materials turned into WGSL / GLSL, and the JavaScript time that took (this machine's)
//   a row every --row m what is alive: geometries, attributes and their MB, uniform buffers, textures and their MB, three's
//                       render objects, ground tiles, and the JS heap after a forced collection
// The page's own counters are renderer.info and, on the new renderer, three's private managers (renderer._pipelines ...).
const fs = require('node:fs');
const { startVite, argsFor, BACKENDS } = require('./shotset.cjs');

const argv = process.argv.slice(2);
const opt = (k, d) => (argv.includes(k) ? argv[argv.indexOf(k) + 1] : d);

/** In the page, once it is ready: count what the renderer builds from here on. */
function watch(DRAW) {
  const t = window.__tf;
  const r = t.renderer;
  if (!DRAW) {
    if (r.backend) r.backend.draw = () => {};
    else for (const k of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) r.getContext()[k] = () => {};
  }
  const w = (window.__ride = { log: [], seen: new Set(), builds: 0, buildMs: 0, z: 0, errors: 0 });
  if (r.isWebGLRenderer) {
    let known = new Set(r.info.programs.map((p) => p.cacheKey));
    const ever = new Set(known);
    w.start = known.size;
    w.after = () => {
      const now = new Set();
      for (const p of r.info.programs) {
        now.add(p.cacheKey);
        if (known.has(p.cacheKey)) continue;
        w.log.push({ z: w.z, pass: '', what: p.name || p.type || '?', again: ever.has(p.cacheKey), sync: true });
        ever.add(p.cacheKey);
      }
      known = now;
    };
    w.now = () => ({ pipelines: r.info.programs.length, objects: 0, geometries: r.info.memory.geometries, textures: r.info.memory.textures });
    return w.start;
  }
  const code = (o) => o.pipeline.cacheKey;
  const make = r.backend.createRenderPipeline;
  // (the shader's text and what it is drawn into: three's own key counts programs up, so a second life has a new one)
  const key = (o) => o.pipeline.vertexProgram.code + '\n' + o.pipeline.fragmentProgram.code + r.backend.getRenderCacheKey(o);
  for (const o of r._objects._renderObjects) if (o.pipeline) w.seen.add(key(o));
  r.backend.createRenderPipeline = function (o, promises) {
    const k = key(o);
    const m = o._sourceMaterial || o.material;
    let g = o.object;
    while (g.parent && g.parent.parent) g = g.parent;
    w.log.push({
      z: w.z,
      pass: o.material.isShadowPassMaterial ? 'shadow' : 'colour',
      what: [m.name || m.type, o.object.name || o.object.type, g !== o.object && g.name].filter(Boolean).join(' / '),
      again: w.seen.has(k),
      sync: promises === null || promises === undefined,
      code: code(o),
    });
    w.seen.add(k);
    return make.call(this, o, promises);
  };
  const node = r._nodes._createNodeBuilder;
  r._nodes._createNodeBuilder = function (...a) {
    const b = node.apply(this, a);
    const build = b.build;
    b.build = function (...x) {
      const t0 = performance.now();
      try {
        return build.apply(this, x);
      } finally {
        w.builds++;
        w.buildMs += performance.now() - t0;
      }
    };
    return b;
  };
  w.start = r._pipelines.caches.size;
  w.after = () => {};
  w.now = () => {
    const m = r.info.memory;
    const mb = (x) => +(x / 1048576).toFixed(1);
    return { pipelines: r._pipelines.caches.size, objects: r._objects._renderObjects.size, geometries: m.geometries, attributes: m.attributes, attrMB: mb(m.attributesSize + m.indexAttributesSize), uniforms: m.uniformBuffers, uniMB: mb(m.uniformBuffersSize), textures: m.textures, texMB: mb(m.texturesSize) };
  };
  return w.start;
}

/** In the page: ride on and draw one frame. */
async function step([every, speed]) {
  const t = window.__tf;
  const w = window.__ride;
  t.run(every / speed, { speed, render: false });
  const s = t.sim;
  if (s.crashed || s.v < 0.5) {
    w.land ||= await import('/src/world/land.js');
    s.reset(w.land.trailAhead(s.z, 6));
    t.rider.endFall(); // (or the camera stays with the one lying there)
    t.chase.snap(s);
    t.run(0.5, { speed, render: false });
  }
  w.z = Math.round(s.z);
  t.renderer.info.reset();
  t.run(1 / 60, { speed });
  w.after();
  const q = t.renderer.backend && t.renderer.backend.device;
  if (q) await q.queue.onSubmittedWorkDone(); // (WebGPU only queues: do not run ahead of the software rasteriser)
  // (a rider out of health is the ambulance's: the camera stays by them, nothing streams and every count stands still)
  if (Math.abs(t.camera.position.z - s.z) > 60) throw new Error(`the camera stayed at z ${Math.round(t.camera.position.z)}, the board is at ${Math.round(s.z)}: nothing is streaming`);
  const i = t.renderer.info.render;
  return { z: s.z, tiles: t.terrain.tiles.size, draws: i.drawCalls ?? i.calls };
}

async function main() {
  const backend = opt('--backend', 'webgpu');
  if (!BACKENDS.includes(backend)) throw new Error(`backend "${backend}": one of ${BACKENDS.join(', ')}`);
  const [W, H] = opt('--size', '211x98').split('x').map(Number);
  const M = +opt('--m', 4200);
  const every = +opt('--every', 3.5);
  const ROW = +opt('--row', 400);
  let vite = null;
  let base = opt('--base', null);
  if (!base) {
    vite = await startVite();
    base = vite.base;
  }
  const { chromium } = require('playwright');
  const browser = await chromium.launch({ args: [...argsFor(backend), '--js-flags=--expose-gc', '--enable-precise-memory-info'] });
  const rows = [];
  try {
    const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
    const said = new Map();
    page.on('pageerror', (e) => console.log('[pageerror]', e.message));
    page.on('console', (m) => {
      const s = m.text().slice(0, 300);
      if ((m.type() !== 'error' && m.type() !== 'warning') || /GL Driver Message|GPU stall/.test(s)) return;
      if (!said.has(s)) console.log(`[${m.type()}]`, s);
      said.set(s, (said.get(s) || 0) + 1);
    });
    const extra = opt('--extra', '');
    await page.goto(`${base}?play&frames=3&health=off&backend=${backend}&z=${opt('--z', '120')}${extra ? '&' + extra : ''}`, { waitUntil: 'load' });
    await page.waitForFunction('window.__ready === true', null, { timeout: 300000 });
    const start = await page.evaluate(`(${watch.toString()})(${argv.includes('--draw')})`);
    const drawn = await page.evaluate('window.__tf.backend');
    if (opt('--boot', '')) console.log('boot ' + JSON.stringify(await page.evaluate(opt('--boot', ''))));
    console.log(`[${drawn}] ${start} pipelines when ready`);
    const row = async (m, r) => {
      const n = await page.evaluate(() => {
        for (let i = 0; i < 3; i++) window.gc();
        return { ...window.__ride.now(), heapMB: +(performance.memory.usedJSHeapSize / 1048576).toFixed(1), builds: window.__ride.builds, buildMs: Math.round(window.__ride.buildMs), inFrame: window.__ride.log.filter((e) => e.sync).length };
      });
      rows.push({ m, z: r && Math.round(r.z), tiles: r && r.tiles, draws: r && r.draws, ...n });
      console.log('  ' + JSON.stringify(rows[rows.length - 1]));
    };
    const ride = `(${step.toString()})`;
    let r = await page.evaluate(`${ride}([${every}, ${+opt('--speed', 7)}])`);
    await row(0, r);
    let next = ROW;
    let frames = 1;
    for (let m = every; m < M; m += every) {
      r = await page.evaluate(`${ride}([${every}, ${+opt('--speed', 7)}])`);
      frames++;
      if (m >= next) {
        await row(Math.round(m), r);
        next += ROW;
      }
    }
    await row(M, r);
    const log = await page.evaluate(() => window.__ride.log);
    const by = new Map();
    for (const e of log) {
      const k = `${e.sync ? '' : 'ahead '}${e.pass} ${e.what}`.trim();
      const g = by.get(k) || { n: 0, again: 0, z: [] };
      g.n++;
      g.again += e.again ? 1 : 0;
      g.z.push(e.z);
      by.set(k, g);
    }
    const inFrame = log.filter((e) => e.sync);
    const at = new Map();
    for (const e of inFrame) at.set(e.z, (at.get(e.z) || 0) + 1);
    console.log(`${frames} frames drawn over ${M} m: ${inFrame.length} pipelines built in the frame (${inFrame.filter((e) => e.again).length} again), in ${at.size} frames, at most ${Math.max(0, ...at.values())} in one; ${log.length - inFrame.length} ahead`);
    for (const [k, g] of [...by].sort((a, b) => a[1].z[0] - b[1].z[0])) console.log(`  ${String(g.n).padStart(3)}${g.again ? ` (${g.again} again)` : ''}  ${k}   z ${[...new Set(g.z)].slice(0, argv.includes('--list') ? 99 : 8).join(', ')}`);
    if (opt('--json')) fs.writeFileSync(opt('--json'), JSON.stringify({ drawn, start, rows, log }, null, 1));
  } finally {
    await browser.close();
    if (vite) vite.proc.kill();
  }
}

main().catch((e) => (console.error(e), process.exit(1)));
