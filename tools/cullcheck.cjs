// Culling check:  node tools/cullcheck.cjs [low|medium|high|ultra] [z] [classic|fallback|webgpu]   (dev server on :5173, or $CULLURL)
//
// The forest and the ground cover only rebuild their instance buffers when the camera has
// turned or moved past a margin. This rides a weaving line for four seconds and, every
// eighth frame, compares what is in the buffers against an exact rebuild at that pose:
// anything that would be visible on screen must already be there (missingOnScreen: 0).
// `fill` lists instance buffers more than half full; a full one drops whole cells.
const { chromium } = require('playwright');
const { argsFor, BACKENDS } = require('./shotset.cjs');
const BACKEND = process.argv[4] || 'classic';
if (!BACKENDS.includes(BACKEND)) throw new Error(`${BACKEND}: one of ${BACKENDS.join(', ')}`);
(async () => {
  const browser = await chromium.launch({ args: argsFor(BACKEND) });
  const page = await (await browser.newContext({ viewport: { width: 844, height: 390 } })).newPage();
  page.on('pageerror', (e) => console.log('[pageerror]', e.message));
  await page.goto((process.env.CULLURL || 'http://localhost:5173/') + '?play&frames=2&backend=' + BACKEND + '&z=' + (process.argv[3] || 400) + '&q=' + (process.argv[2] || 'low'), { waitUntil: 'commit' });
  await page.waitForFunction('window.__ready === true', null, { timeout: 240000 });
  const r = await page.evaluate(async () => {
    const t = window.__tf, f = t.forest, cam = t.chase.camera;
    const near = (await import('/src/quality.js')).RANK_NEAR ?? 0.5; // (a build from before it was exported)
    const snapshot = () => ({ lod: f.protos.map((p) => [p.meshes[0].n, p.meshes[1].n, p.shadow.n]), imp: f.stats.imp, cover: t.cover.layers.map((l) => [l.layer.nVisible, l.layer.n]) });
    // exact set of instance positions currently in view, from the buffers
    const keys = () => {
      const s = new Set();
      for (const p of f.protos) for (const lm of p.meshes) { const a = lm.bark.instanceMatrix.array; for (let i = 0; i < lm.n; i++) s.add('t' + a[i * 16 + 12].toFixed(1) + ',' + a[i * 16 + 14].toFixed(1)); }
      for (const l of t.cover.layers) { const a = l.layer.mesh.instanceMatrix.array; for (let i = 0; i < l.layer.nVisible; i++) s.add(l.key + a[i * 16 + 12].toFixed(2) + ',' + a[i * 16 + 14].toFixed(2)); }
      return s;
    };
    let rebuilds = 0, frames = 0, missing = 0, worst = 0, trees = 0; const byLayer = {}; const log = []; const detail = []; const fill = {};
    const orig = f.frustum.setFromProjectionMatrix.bind(f.frustum);
    f.frustum.setFromProjectionMatrix = (m) => { rebuilds++; return orig(m); };
    for (let k = 0; k < 240; k++) {
      // weave: carve left and right while riding
      t.run(1 / 60, { render: false, input: { thr: 0.6, steer: Math.sin(k / 18) * 0.7, jump: false } });
      cam.updateMatrixWorld();
      // what the game would draw this frame (throttled) ...
      t.forest.update(cam); t.cover.update(cam);
      frames++;
      for (const l of t.cover.layers) fill[l.key] = Math.max(fill[l.key] || 0, l.layer.n / l.layer.cap);
      for (const p of f.protos) { fill['tree0'] = Math.max(fill['tree0'] || 0, p.meshes[0].n / p.meshes[0].cap); fill['tree1'] = Math.max(fill['tree1'] || 0, p.meshes[1].n / p.meshes[1].cap); fill['treeShadow'] = Math.max(fill['treeShadow'] || 0, p.shadow.n / p.shadow.cap); }
      if (k % 8 === 0) {
        const have = keys();
        // ... against an exact, margin-free reference: every instance whose origin is inside the true frustum
        const pm = cam.projectionMatrix.clone().multiply(cam.matrixWorldInverse);
        const e = pm.elements;
        const inside = (x, y, z) => { const w = e[3] * x + e[7] * y + e[11] * z + e[15]; if (w <= 0) return false; const cx = (e[0] * x + e[4] * y + e[8] * z + e[12]) / w, cy = (e[1] * x + e[5] * y + e[9] * z + e[13]) / w; return Math.abs(cx) < 1 && Math.abs(cy) < 1; };
        rebuilds -= 1; // the forced reference rebuild below is not the game's
        t.forest.update(cam, true); t.cover.update(cam, true);
        let miss = 0;
        for (const p of f.protos) for (const lm of p.meshes) { const a = lm.bark.instanceMatrix.array; for (let i = 0; i < lm.n; i++) { const x = a[i * 16 + 12], y = a[i * 16 + 13], z = a[i * 16 + 14]; if (k > 0 && Math.hypot(x - cam.position.x, z - cam.position.z) < p.lod1 && inside(x, y + 2, z) && !have.has('t' + x.toFixed(1) + ',' + z.toFixed(1))) { miss++; trees++; } } }
        for (const l of t.cover.layers) { const a = l.layer.mesh.instanceMatrix.array, rk = l.layer.rank && l.layer.rank.array; for (let i = 0; i < l.layer.nVisible; i++) { const x = a[i * 16 + 12], y = a[i * 16 + 13], z = a[i * 16 + 14];
          const d = Math.hypot(x - cam.position.x, z - cam.position.z);
          const range = rk ? l.reach * (near + (1 - near) * rk[i]) : l.reach;
          if (k > 0 && d < range * 0.98 && inside(x, y + 0.2, z) && !have.has(l.key + x.toFixed(2) + ',' + z.toFixed(2))) { miss++; byLayer[l.key] = (byLayer[l.key] || 0) + 1; detail.push([l.key, +d.toFixed(1), +range.toFixed(1), k]); } } }
        missing += miss; worst = Math.max(worst, miss); if (miss) log.push([k, miss, +t.sim.v.toFixed(1), +(t.chase.orbit||0).toFixed(2), +cam.position.distanceTo(t.cover.cullPos).toFixed(2)]);
      }
    }
    return { backend: t.backend, frames, forestRebuilds: rebuilds, missingOnScreen: missing, worstFrame: worst, trees, byLayer, detail: detail.slice(0, 4), fill: Object.fromEntries(Object.entries(fill).filter(([k, v]) => v > 0.5).map(([k, v]) => [k, +v.toFixed(2)])) };
  });
  console.log(JSON.stringify(r));
  await browser.close();
})();
