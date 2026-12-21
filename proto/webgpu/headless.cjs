// Runs the WebGPU grass prototype in headless Chromium on SwiftShader's software Vulkan (no GPU needed) and checks that
// path B (GPU compute culling, indirect draw) draws what path A (the game's CPU cell culling) draws:
//   node proto/webgpu/headless.cjs [--base http://127.0.0.1:5173/] [--out DIR] [--time] [--quick]  (--quick: one view)
// Needs a Vite dev server on the checkout (npx vite --port 5173). For each view and count it prints the blades, A's
// instance count (whole cells, with the game's margins), B's count read back from the GPU and B's test run on the CPU
// (grasscull.js cullReference: must be equal), and saves DIR/A/<view>.png and DIR/B/<view>.png for tools/imgdiff.mjs.
// --time rides each path for a few seconds and prints the page's CPU ms and GPU ms (software: the GPU ms mean nothing).
// The flags: WebGPU on SwiftShader's Vulkan with the canvas composited; the game's own (--use-angle=swiftshader) give a
// WebGPU device whose canvas never shows and whose buffer reads fail ("Instance dropped").
const fs = require('fs');
const path = require('path');
const argv = process.argv.slice(2);
const opt = (k, d) => (argv.includes(k) ? argv[argv.indexOf(k) + 1] : d);
const GPU_ARGS = ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-vulkan=swiftshader', '--use-angle=vulkan', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-vulkan-surface'];
const VIEWS = [['z400', 'z=400'], ['z500', 'z=500'], ['z600', 'z=600'], ['z500-100k', 'z=500&count=100000'], ['z500-1M', 'z=500&count=1000000']];

(async () => {
  const base = opt('--base', 'http://127.0.0.1:5173/') + 'proto/webgpu/';
  const out = opt('--out', path.join(require('os').tmpdir(), 'webgpu-proto'));
  for (const m of ['A', 'B']) fs.mkdirSync(path.join(out, m), { recursive: true });
  const { chromium } = require('playwright');
  const b = await chromium.launch({ args: GPU_ARGS });
  try {
    for (const [name, q] of argv.includes('--quick') ? VIEWS.slice(1, 2) : VIEWS) {
      const p = await b.newPage({ viewport: { width: 844, height: 390 } });
      p.on('pageerror', (e) => console.log('[pageerror]', e.message));
      await p.goto(`${base}?still&frames=4&${q}`);
      await p.waitForFunction('window.__proto && window.__proto.ready === true', null, { timeout: 600000 });
      await p.evaluate(() => (document.getElementById('ui').style.display = 'none'));
      const r = { webgpu: await p.evaluate(() => __proto.webgpu), blades: (await p.evaluate(() => __proto.field)).n };
      for (const m of ['A', 'B']) {
        r[m] = await p.evaluate((m) => __proto.still(m), m);
        await p.waitForTimeout(400);
        await p.screenshot({ path: path.join(out, m, name + '.png') });
      }
      r.reference = await p.evaluate(() => __proto.reference());
      console.log(name.padEnd(10), JSON.stringify(r), r.B === r.reference ? 'B = reference' : 'B != reference');
      await p.close();
    }
    if (argv.includes('--time')) {
      for (const count of ['game', '1000000']) {
        for (const mode of ['A', 'B']) {
          const p = await b.newPage({ viewport: { width: 844, height: 390 } });
          await p.goto(`${base}?mode=${mode}&count=${count}`);
          await p.waitForFunction('window.__proto && window.__proto.field', null, { timeout: 600000 });
          await p.waitForTimeout(12000);
          console.log('ride', count, mode, JSON.stringify(await p.evaluate(() => __proto.gpu())), (await p.evaluate(() => __proto.stats())).split('\n')[2]);
          await p.close();
        }
      }
    }
  } finally {
    await b.close();
  }
  console.log('screenshots:', out, '(node tools/imgdiff.mjs', path.join(out, 'A'), path.join(out, 'B') + ')');
})().catch((e) => (console.error(e), process.exit(1)));
