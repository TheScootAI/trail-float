// CPU cost of the per-frame world updates (present() in main.js), measured in the browser:
//   node tools/cpuframe.cjs [--q high] [--z 120] [--seconds 6] [--speed 7] [--base URL] [--extra 'grass=1&thin=0'] (--extra touch=1: the iPad's Ultra)
//                           [--draw] [--w 844 --h 390] [--backend classic|fallback|webgpu]
// --draw also times render submission (post.render: three.js walking the scene and issuing the WebGL calls for every pass)
// and, on classic, prints the draw calls and triangles (gpucost.cjs has them for every backend). Software GL can block inside a call while it rasterises, so take it with a small
// viewport (--w 211 --h 98, the same aspect) and as an upper bound (docs/features/webgpu-proto.md "Baseline").
// On the new renderer (webgpu, fallback) the draw calls themselves are left out: here they block for seconds a frame, so the
// number would be the rasteriser's. It is then what three does for a frame, not to be held against classic's, which has them in.
// Rides the autopilot without drawing and, at every 60 Hz step, times each of present()'s updates
// (the same calls in the same order) and the simulation tick (t.run of one step). Prints the mean
// and the 95th percentile per frame in microseconds. JavaScript time only: no GPU work is in it,
// so unlike frame time here it means something (a phone's CPU is about 3 to 5 times slower).
const { startVite, argsFor, BACKENDS } = require('./shotset.cjs');

const argv = process.argv.slice(2);
const opt = (k, d) => (argv.includes(k) ? argv[argv.indexOf(k) + 1] : d);

async function main() {
  const backend = opt('--backend', 'classic');
  if (!BACKENDS.includes(backend)) throw new Error(`--backend ${backend}: one of ${BACKENDS.join(', ')}`);
  let vite = null;
  let base = opt('--base', null);
  if (!base) {
    vite = await startVite();
    base = vite.base;
  }
  const { chromium } = require('playwright');
  const browser = await chromium.launch({ args: argsFor(backend) });
  try {
    const page = await browser.newPage({ viewport: { width: +opt('--w', 844), height: +opt('--h', 390) } });
    page.on('pageerror', (e) => console.log('[pageerror]', e.message));
    await page.goto(`${base}?play&frames=3&backend=${backend}&q=${opt('--q', 'high')}&time=${opt('--time', 'day')}&z=${opt('--z', '120')}${opt('--extra', '') ? '&' + opt('--extra', '') : ''}`, { waitUntil: 'load' });
    await page.waitForFunction('window.__ready === true', null, { timeout: 300000 });
    const r = await page.evaluate(([seconds, speed, draw]) => {
      const t = window.__tf;
      const cam = t.camera;
      const s = t.sim;
      const parts = {
        sim: () => t.run(1 / 60, { speed, render: false }),
        terrain: () => t.terrain.update(cam.position.x, cam.position.z, false),
        forest: () => t.forest.update(cam, false),
        cover: () => t.cover.update(cam, false),
        water: () => (t.water.update(cam, false), t.water.reflect(cam)),
        structures: () => t.structures.update(cam),
        greatLakes: () => t.greatLakes.update(cam, 0, s),
        signs: () => t.signs.update(cam),
        ruts: () => t.ruts.update(cam),
        landmarks: () => t.landmarks.update(cam),
        skills: () => t.skills.update(cam, s, 1 / 60),
        wildlife: () => t.wildlife.update(cam),
        traffic: () => t.traffic.update(cam),
        env: () => t.env.update(cam, 1 / 60, false),
      };
      // (every preset has the post chain; the new renderer may not yet: then its one pass to the screen. updateFrame: a new
      // frame as far as three can tell, or the shadow map is only drawn once in this whole task)
      if (draw) parts.draw = () => (t.renderer.info.reset(), t.renderer.updateFrame?.(), t.post ? t.post.render(1 / 60, 0.5, 0) : t.draw(0));
      if (draw && t.renderer.backend) t.renderer.backend.draw = () => {};
      const times = Object.fromEntries(Object.keys(parts).map((k) => [k, []]));
      const total = [];
      // warm up (cells generated round the start), then measure
      for (let i = 0; i < 60; i++) for (const f of Object.values(parts)) f();
      for (let i = 0; i < seconds * 60; i++) {
        let sum = 0;
        for (const [k, f] of Object.entries(parts)) {
          const t0 = performance.now();
          f();
          const d = performance.now() - t0;
          times[k].push(d);
          sum += d;
        }
        total.push(sum);
      }
      const stat = (a) => {
        const b = [...a].sort((x, y) => x - y);
        return [Math.round((1000 * a.reduce((x, y) => x + y, 0)) / a.length), Math.round(1000 * b[Math.floor(b.length * 0.95)]), Math.round(1000 * b[b.length - 1])];
      };
      const out = { backend: [t.backend], total: stat(total) };
      for (const k of Object.keys(times)) out[k] = stat(times[k]);
      if (draw && !t.renderer.backend) out.calls = [t.renderer.info.render.drawCalls ?? t.renderer.info.render.calls, Math.round(t.renderer.info.render.triangles / 1000) + 'k tris'];
      return out;
    }, [+opt('--seconds', 6), +opt('--speed', 7), argv.includes('--draw')]);
    console.log('microseconds per frame: mean, p95, worst');
    for (const [k, v] of Object.entries(r)) console.log(`  ${k.padEnd(11)} ${v.join(' / ')}`);
  } finally {
    await browser.close();
    if (vite) vite.proc.kill();
  }
}
main().catch((e) => (console.error(e), process.exit(1)));
