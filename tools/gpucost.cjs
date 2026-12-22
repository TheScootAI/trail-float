// GPU cost proxies for one frame (software GL: frame time here says nothing about a phone).
//   node tools/gpucost.cjs [--q high] [--time day|sunset|both] [--views 120,496,1040,1558] [--size 844x390] [--base URL] [--json FILE]
//                          [--backend classic|fallback|webgpu] [--extra 'headlight=0' (URL parameters)] [--js '__tf.adaptive.rung = 1' (run before the ride)]
// For each view (the four phone places of docs/rules.md: forest z 120, meadow 496, mountain 1040,
// stream 1558; 3 s of autopilot at 7 m/s, two friends) it prints:
//   calls / tris   draw calls and triangles of the scene, colour pass and shadow pass split
//                  (renderer.info, the shadow map drawn again or not), and of the post chain
//   forest         forest.stats (LOD0, LOD1, impostors, shadow casters) and ground cover instances
//   frags          fragments written per category (stencil incremented on every depth-passing,
//                  not discarded fragment, one category's materials at a time) at 844 x 390 CSS px:
//                  the overdraw an immediate-mode GPU would shade. Discarded alpha-test fragments are
//                  shaded too but not counted.
//   cover          pixels whose final surface is each category (what a tile-based GPU with hidden
//                  surface removal shades once): sky, terrain, leaves, bark, impostor, cards, plants,
//                  props, water, other
//   post           the post chain's render targets (pixels at this size) and draws
//   ms             SwiftShader time of the scene render and of the whole frame (median of 3; a CPU
//                  rasteriser: a rough relative measure of shading work, not a phone's frame time)
// On the new renderer (--backend webgpu or fallback) only calls / tris, forest, cover instances and post's targets are
// printed: the fragment counts write a stencil into GLSL materials and read the GL back, which it does not offer.
// Without --base it starts Vite on a free port (tools/shotset.cjs). Pixel counts are at device pixel
// ratio 1: the phone draws (844 x ratio) x (390 x ratio), High 1.5 (2.25 times the pixels).
const fs = require('node:fs');
const { startVite, argsFor, BACKENDS } = require('./shotset.cjs');

const argv = process.argv.slice(2);
const opt = (k, d) => (argv.includes(k) ? argv[argv.indexOf(k) + 1] : d);
const Q = opt('--q', 'high');
const TIMES = opt('--time', 'both') === 'both' ? ['day', 'sunset'] : [opt('--time')];
const VIEWS = opt('--views', '120,496,1040,1558').split(',').map(Number);
const BACKEND = opt('--backend', 'classic');
const EXTRA = opt('--extra', '');
const JS = opt('--js', ''); // run in the page before the ride, e.g. "__tf.adaptive.rung = 1" (the headlight shed, nothing else)
const [VW, VH] = opt('--size', '844x390').split('x').map(Number); // CSS px at ratio 1 (an iPad held sideways: 1180x820)

const CATS = ['sky', 'terrain', 'leaves', 'bark', 'impostor', 'cards', 'plants', 'props', 'water', 'other'];

/** Runs in the page: everything measured for the current frame. */
async function measure(CATS, SHADOWBY) {
  const t = window.__tf;
  const r = t.renderer;
  const scene = t.forest.group.parent;
  const cam = t.camera;
  const info = r.info;
  const classic = r.isWebGLRenderer;
  const gl = classic ? r.getContext() : null;
  const f = t.forest;
  const out = {};
  // --- draw calls and triangles: scene with and without the shadow pass, then the whole frame
  const sceneRT = t.post ? (t.post.scenePass || t.post).sceneRT : null; // (no post chain: straight to the canvas)
  const draws = () => info.render.drawCalls ?? info.render.calls; // (the new renderer's `calls` counts render() calls, and is never reset)
  // the shadow map drawn again or not: the new renderer asks the light; and it draws one a frame, so each drawing here is a frame
  const shadows = (on) => (classic ? (r.shadowMap.autoUpdate = on) : (t.env.sun.shadow.autoUpdate = on));
  const drawScene = (target) => {
    r.updateFrame?.();
    r.setRenderTarget(target);
    r.render(scene, cam);
  };
  info.autoReset = false;
  info.reset();
  drawScene(sceneRT);
  const all = [draws(), info.render.triangles];
  shadows(false);
  info.reset();
  drawScene(sceneRT);
  const colour = [draws(), info.render.triangles];
  shadows(true);
  info.reset();
  r.setRenderTarget(null);
  r.updateFrame?.();
  t.draw(0);
  const frame = [draws(), info.render.triangles];
  out.calls = { colour: colour[0], shadow: all[0] - colour[0], post: frame[0] - all[0], frame: frame[0] };
  out.tris = { colour: colour[1], shadow: all[1] - colour[1], frame: frame[1] };
  if (SHADOWBY) {
    // shadow-pass triangles of each top-level object of the scene (a group, a rider, a board):
    // the shadow pass drawn with it and without it
    const shadowTris = () => {
      info.reset();
      drawScene(sceneRT);
      const a = info.render.triangles;
      shadows(false);
      info.reset();
      drawScene(sceneRT);
      shadows(true);
      return a - info.render.triangles;
    };
    const total = shadowTris();
    out.shadowBy = { total };
    for (const o of [...scene.children]) {
      if (!o.visible) continue;
      o.visible = false;
      const d = total - shadowTris();
      o.visible = true;
      if (d > 2000) out.shadowBy[(o.name || o.type) + '#' + scene.children.indexOf(o)] = d;
    }
  }
  out.forest = { ...f.stats };
  out.forest.lod0 = f.protos.reduce((a, p) => a + p.meshes[0].n, 0);
  out.forest.lod1 = f.protos.reduce((a, p) => a + p.meshes[1].n, 0);
  out.forest.shadowTris = f.protos.reduce((a, p) => a + p.shadow.n * ((p.shadowBark.index ? p.shadowBark.index.count : 0) + (p.shadowLeaves.index ? p.shadowLeaves.index.count : p.shadowLeaves.attributes.position.count)) / 3, 0) | 0;
  out.cover = {};
  for (const l of t.cover.layers) {
    const k = l.key.replace(/\d+$/, '');
    out.cover[k] = (out.cover[k] || 0) + l.layer.nVisible;
  }
  // --- post chain targets
  const rts = [];
  const seen = new Set();
  const addRT = (name, rt) => rt && !seen.has(rt) && (seen.add(rt), rts.push([name, rt.width, rt.height, rt.samples || 0]));
  const p = t.post || {};
  addRT('scene', sceneRT);
  addRT('rays', (p.scenePass || p).raysRT);
  if (p.composer) {
    addRT('composer1', p.composer.renderTarget1);
    addRT('composer2', p.composer.renderTarget2);
  }
  if (p.bloom) {
    (p.bloom.renderTargetsHorizontal || []).forEach((rt, i) => addRT('bloomH' + i, rt));
    (p.bloom.renderTargetsVertical || []).forEach((rt, i) => addRT('bloomV' + i, rt));
    addRT('bloomBright', p.bloom.renderTargetBright);
  }
  for (const [k, v] of Object.entries(p.targets || {})) addRT(k, v);
  out.rts = rts;
  out.backend = t.backend;
  out.px = r.domElement.width * r.domElement.height;
  if (!classic) return out;

  // --- fragments per category, by stencil
  const BG = Object.getPrototypeOf(t.env.sky.geometry.constructor);
  const BA = t.env.sky.geometry.attributes.position.constructor;
  const Mesh = t.env.sky.constructor;
  const SM = t.env.sky.material.constructor;
  const RT = sceneRT.constructor;
  const w = r.domElement.width;
  const h = r.domElement.height;
  const rt = new RT(w, h, { stencilBuffer: true, depthBuffer: true });
  const qg = new BG();
  qg.setAttribute('position', new BA(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  const qm = new SM({ vertexShader: 'void main(){ gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: 'void main(){ gl_FragColor = vec4(1.0); }', depthTest: false, depthWrite: false });
  qm.stencilWrite = true;
  qm.stencilWriteMask = 0;
  qm.stencilFunc = 514; // equal
  const quad = new Mesh(qg, qm);
  quad.frustumCulled = false;
  const qs = new scene.constructor();
  qs.add(quad);
  const px = new Uint8Array(w * h * 4);
  const countWhere = (ref, mask) => {
    qm.stencilRef = ref;
    qm.stencilFuncMask = mask;
    r.setRenderTarget(rt);
    const ac = r.autoClear;
    r.autoClear = false;
    r.setClearColor(0x000000, 0);
    r.clear(true, false, false);
    r.render(qs, cam);
    r.autoClear = ac;
    r.readRenderTargetPixels(rt, 0, 0, w, h, px);
    let n = 0;
    for (let i = 0; i < px.length; i += 4) if (px[i]) n++;
    return n;
  };
  // which category each material is in
  const cat = new Map();
  const leafMats = new Set();
  const barkMats = new Set();
  for (const pr of f.protos) {
    for (const m of [pr.leafMat, pr.leafMat0]) leafMats.add(m);
    for (const m of [pr.barkMat, pr.barkMat0]) barkMats.add(m);
  }
  const groupOf = (o) => {
    for (let q = o; q; q = q.parent) if (q.parent === scene) return q;
    return o;
  };
  const objs = [];
  scene.traverse((o) => {
    if (!o.material || !o.isMesh && !o.isPoints) return;
    const g = groupOf(o);
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) {
      let c = 'other';
      if (o === t.env.sky) c = 'sky';
      else if (g.name === 'terrain') c = 'terrain';
      else if (g.name === 'forest') c = o.name === 'impostors' ? 'impostor' : leafMats.has(m) ? 'leaves' : barkMats.has(m) ? 'bark' : 'other';
      else if (g.name === 'groundcover') c = /card/.test(m.customProgramCacheKey ? m.customProgramCacheKey() : '') ? 'cards' : /plant/.test(m.customProgramCacheKey ? m.customProgramCacheKey() : '') ? 'plants' : 'props';
      else if (g.name === 'water' || g.name === 'greatlakes') c = m.transparent ? 'water' : 'other';
      if (!cat.has(m)) cat.set(m, c);
      objs.push(m);
    }
  });
  const saved = [...cat.keys()].map((m) => [m, m.stencilWrite, m.stencilFunc, m.stencilRef, m.stencilZPass, m.stencilFail, m.stencilZFail, m.stencilWriteMask]);
  const setAll = (fn) => {
    for (const [m, c] of cat) {
      fn(m, c);
    }
  };
  r.shadowMap.autoUpdate = false;
  // coverage: the last surface to pass the depth test at each pixel
  setAll((m, c) => {
    m.stencilWrite = true;
    m.stencilFunc = 519;
    m.stencilRef = CATS.indexOf(c) + 1;
    m.stencilWriteMask = 0xff;
    m.stencilFail = m.stencilZFail = 7680;
    m.stencilZPass = 7681; // replace
  });
  drawScene(rt);
  out.cover_px = {};
  for (let i = 0; i < CATS.length; i++) out.cover_px[CATS[i]] = countWhere(i + 1, 0xff);
  out.cover_px.none = countWhere(0, 0xff);
  // fragments written, one category at a time
  const countFrags = () => {
    const o = {};
    for (const c of CATS) {
      setAll((m, mc) => {
        m.stencilWrite = mc === c;
        m.stencilFunc = 519;
        m.stencilRef = 0;
        m.stencilWriteMask = 0xff;
        m.stencilFail = m.stencilZFail = 7680;
        m.stencilZPass = 7682; // increment (saturating)
      });
      drawScene(rt);
      let n = 0;
      for (let b = 0; b < 8; b++) n += countWhere(1 << b, 1 << b) * (1 << b);
      o[c] = n;
    }
    return o;
  };
  out.frags = countFrags();
  // ... and of them, those nearer than where real shadows have faded into the dapple (shadowRadius * 0.95,
  // env.js SHADOW_FADE): the far plane pulled in to there (view depth, not distance: a little more near
  // at the screen's edges). Shading that depends on distance (the shadow map, parallax) splits on this.
  const far0 = cam.far;
  out.nearM = t.env.quality.shadowRadius * 0.95;
  cam.far = out.nearM;
  cam.updateProjectionMatrix();
  out.fragsNear = countFrags();
  out.fragsNear.sky = 0;
  cam.far = far0;
  cam.updateProjectionMatrix();
  for (const [m, a, b, c, d, e, g, wm] of saved) Object.assign(m, { stencilWrite: a, stencilFunc: b, stencilRef: c, stencilZPass: d, stencilFail: e, stencilZFail: g, stencilWriteMask: wm });
  r.shadowMap.autoUpdate = true;
  rt.dispose();
  out.px = w * h;
  // --- SwiftShader time (median of 3). Only reading the canvas back waits for the rasteriser (a read
  // of a render target or gl.finish returned at once), so the scene is timed drawn straight to the canvas
  // (no MSAA, no post) and the frame as the game draws it.
  const big = new Uint8Array(w * h * 4);
  const time = (fn) => {
    const ts = [];
    for (let i = 0; i < 4; i++) {
      const t0 = performance.now();
      fn();
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, big);
      ts.push(performance.now() - t0);
    }
    ts.shift(); // (the first may compile)
    ts.sort((a, b) => a - b);
    return Math.round(ts[1]);
  };
  out.ms = { scene: time(() => drawScene(null)), frame: time(() => t.draw(0)) };
  r.setRenderTarget(null);
  return out;
}

async function main() {
  if (!BACKENDS.includes(BACKEND)) throw new Error(`--backend ${BACKEND}: one of ${BACKENDS.join(', ')}`);
  let vite = null;
  let base = opt('--base', null);
  if (!base) {
    vite = await startVite();
    base = vite.base;
  }
  const { chromium } = require('playwright');
  const browser = await chromium.launch({ args: argsFor(BACKEND) });
  const results = [];
  try {
    for (const time of TIMES) {
      for (const z of VIEWS) {
        const page = await browser.newPage({ viewport: { width: VW, height: VH }, deviceScaleFactor: 1 });
        page.on('pageerror', (e) => console.log('[pageerror]', e.message));
        page.on('console', (m) => m.type() === 'error' && console.log('[console]', m.text().slice(0, 300)));
        const url = `${base}?play&frames=3&backend=${BACKEND}&q=${Q}&time=${time}&z=${z}${EXTRA ? '&' + EXTRA : ''}`;
        await page.goto(url, { waitUntil: 'load' });
        await page.waitForFunction('window.__ready === true', null, { timeout: 300000 });
        if (JS) console.log('   js ' + JSON.stringify(await page.evaluate(JS)));
        await page.evaluate(() => window.__tf.run(3, { speed: 7 }));
        const r = await page.evaluate(`(${measure.toString()})(${JSON.stringify(CATS)}, ${argv.includes("--shadowby")})`);
        r.view = `${time} z${z}`;
        results.push(r);
        const fr = Object.values(r.frags || {}).reduce((a, b) => a + b, 0);
        console.log(`${r.view} [${r.backend}]: calls ${r.calls.colour}+${r.calls.shadow} shadow+${r.calls.post} post, tris ${(r.tris.colour / 1e6).toFixed(3)}M + ${(r.tris.shadow / 1e6).toFixed(3)}M shadow (forest casters ${r.forest.shadow}, ${(r.forest.shadowTris / 1e6).toFixed(3)}M), lod0 ${r.forest.lod0} lod1 ${r.forest.lod1} imp ${r.forest.imp}` + (r.frags ? `, frags ${(fr / r.px).toFixed(2)}x screen, ms scene ${r.ms.scene} frame ${r.ms.frame}` : ''));
        if (r.frags) console.log('   frags/px ' + CATS.map((c) => `${c} ${(r.frags[c] / r.px).toFixed(2)}`).join(', '));
        if (r.frags) console.log(`   near ${r.nearM.toFixed(1)} m ` + CATS.map((c) => `${c} ${(r.fragsNear[c] / r.px).toFixed(2)}`).join(', '));
        if (r.shadowBy) console.log('   shadow tris by group ' + JSON.stringify(r.shadowBy));
        if (r.frags) console.log('   cover %  ' + CATS.map((c) => `${c} ${((100 * r.cover_px[c]) / r.px).toFixed(1)}`).join(', ') + `, none ${((100 * r.cover_px.none) / r.px).toFixed(1)}`);
        console.log('   cover inst ' + JSON.stringify(r.cover) + '  rts ' + r.rts.map((x) => x.join('x')).join(' '));
        await page.close();
      }
    }
  } finally {
    await browser.close();
    if (vite) vite.proc.kill();
  }
  if (opt('--json')) fs.writeFileSync(opt('--json'), JSON.stringify(results, null, 1));
}

main().catch((e) => (console.error(e), process.exit(1)));
