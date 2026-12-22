// Swim meter (software GL): how much of the picture does NOT move with the world when the camera moves.
// A painted style that reads the scene through anything fixed to the screen (a wobble, wash steps that
// follow the paper) makes every edge slide over the screen while riding: a shower door. This counts it.
//
//   node tools/swim.cjs [styles=default,pixar] [z=120,496,1558] [time=day] [q=high] [extra=a=1&b=2] [out=DIR]
//                       [backend=classic|fallback|webgpu]
//
// Needs the dev server (npx vite --port 5173; $SWIMURL for another). Per style and view, from the game's
// own chase camera, with the speed blur off, it draws (all numbers are mean |difference| of 0..255, all
// channels, on EDGE pixels / on FLAT pixels; an edge is where the first frame's luma gradient is over 24):
//   noise    the same frame drawn twice (what the numbers below cannot go under)
//   swim     the lens shifted PAN px sideways (camera.setViewOffset): the scene moves by exactly PAN px with
//            no parallax and no new geometry. The second frame is shifted back and compared: what is left
//            is fixed to the SCREEN, not to the picture. Zero for a style with nothing on the screen.
//   shimmer  the lens shifted half a pixel, not shifted back: how hard edges re-rasterise (thresholds on a
//            buffer with no antialiasing). Read it against the default style's.
//   time     the same camera, 1/30 s of game time later (wind, water, clouds): what moves by itself.
//   step     the camera STEP m forward along its view (a real move: parallax counts, so read it against
//            the default style's).
// With out=DIR the frames and x8 difference pictures of `swim` are written there.
const { chromium } = require('playwright');
const sharp = require('sharp');
const fs = require('fs');
const path = require('path');
const { argsFor, BACKENDS } = require('./shotset.cjs');

const arg = Object.fromEntries(process.argv.slice(2).map((a) => (a.includes('=') ? [a.slice(0, a.indexOf('=')), a.slice(a.indexOf('=') + 1)] : [a, '1'])));
const BACKEND = arg.backend || 'classic';
if (!BACKENDS.includes(BACKEND)) throw new Error(`backend=${BACKEND}: one of ${BACKENDS.join(', ')}`);
const STYLES = (arg.styles || 'default,pixar').split(',');
const ZS = (arg.z || '120,496,1558').split(',').map(Number);
const TIME = arg.time || 'day';
const Q = arg.q || 'high';
const W = +(arg.w || 844);
const H = +(arg.h || 390);
const PAN = +(arg.pan || 12);
const STEP = +(arg.step || 0.3);
const EDGE = 24;
const BASE = process.env.SWIMURL || 'http://localhost:5173/';

/** Mean |a - b| over edge and flat pixels (`mask` 1 = edge), b read `dx` px to the right, a border of `m` px left out. */
function diff(a, b, mask, w, h, dx = 0, m = 0) {
  const sum = [0, 0];
  const n = [0, 0];
  for (let y = m; y < h - m; y++) {
    for (let x = m + Math.max(0, -dx); x < w - m - Math.max(0, dx); x++) {
      const i = (y * w + x) * 3;
      const j = (y * w + x + dx) * 3;
      const k = mask[y * w + x];
      sum[k] += Math.abs(a[i] - b[j]) + Math.abs(a[i + 1] - b[j + 1]) + Math.abs(a[i + 2] - b[j + 2]);
      n[k] += 3;
    }
  }
  return [sum[1] / Math.max(1, n[1]), sum[0] / Math.max(1, n[0])];
}

function edges(a, w, h) {
  const l = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) l[i] = 0.299 * a[i * 3] + 0.587 * a[i * 3 + 1] + 0.114 * a[i * 3 + 2];
  const mask = new Uint8Array(w * h);
  let n = 0;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      if (Math.abs(l[i + 1] - l[i - 1]) + Math.abs(l[i + w] - l[i - w]) > EDGE) {
        mask[i] = 1;
        n++;
      }
    }
  }
  return { mask, share: n / (w * h) };
}

const raw = async (url) => sharp(Buffer.from(url.split(',')[1], 'base64')).removeAlpha().raw().toBuffer({ resolveWithObject: true });
const f = (p) => `${p[0].toFixed(2).padStart(6)} /${p[1].toFixed(2).padStart(6)}`;

(async () => {
  const browser = await chromium.launch({ args: argsFor(BACKEND) });
  if (arg.out) fs.mkdirSync(arg.out, { recursive: true });
  console.log(`mean |d| of 255 on edge / flat pixels; pan ${PAN} px, step ${STEP} m, ${W}x${H}, ${Q}, ${TIME}${arg.extra ? ', ' + arg.extra : ''}`);
  console.log('style        z     edges   noise           swim            shimmer         time            step');
  const total = {};
  let drawn = '';
  for (const z of ZS) {
    for (const style of STYLES) {
      const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
      page.on('pageerror', (e) => console.log('[pageerror]', e.message));
      page.on('console', (m) => m.type() === 'error' && console.log('[console]', m.text().slice(0, 300)));
      await page.goto(`${BASE}?play&frames=3&friends=&backend=${BACKEND}&q=${Q}&time=${TIME}&z=${z}&style=${style}${arg.extra ? '&' + arg.extra : ''}`, { waitUntil: 'load' });
      await page.waitForFunction('window.__ready === true', null, { timeout: 240000 });
      drawn = await page.evaluate('window.__tf.backend');
      const shots = await page.evaluate(
        async ([pan, step]) => {
          const t = window.__tf;
          const cam = t.camera;
          const cv = t.renderer.domElement;
          t.blurDbg.force = 0;
          const grab = () => (t.renderer.updateFrame?.(), t.draw(0), cv.toDataURL('image/png')); // (updateFrame: popmeter.cjs pageGrab)
          const out = {};
          grab();
          out.a = grab();
          out.a2 = grab();
          cam.setViewOffset(cv.width, cv.height, pan, 0, cv.width, cv.height);
          out.pan = grab();
          cam.setViewOffset(cv.width, cv.height, 0.5, 0, cv.width, cv.height);
          out.half = grab();
          cam.clearViewOffset();
          // 1/30 s later, from the same place (the chase camera may have eased: put it back)
          const p = cam.position.clone();
          const q = cam.quaternion.clone();
          t.run(1 / 30, { speed: 0, render: false });
          cam.position.copy(p);
          cam.quaternion.copy(q);
          cam.updateMatrixWorld();
          out.time = grab();
          out.time0 = grab(); // (the frame the step is compared with: the same moment)
          const d = cam.getWorldDirection(new cam.position.constructor());
          const from = [p.x + d.x * step, p.y + d.y * step, p.z + d.z * step];
          t.view(from, [from[0] + d.x, from[1] + d.y, from[2] + d.z]);
          if (!t.renderer.isWebGLRenderer) grab(); // (its first draw after a move is not yet the second: popmeter.cjs)
          out.step = grab();
          return out;
        },
        [PAN, STEP],
      );
      await page.close();
      const im = {};
      for (const k of Object.keys(shots)) im[k] = await raw(shots[k]);
      const { width: w, height: h } = im.a.info;
      const e = edges(im.a.data, w, h);
      const m = 16;
      const r = {
        noise: diff(im.a.data, im.a2.data, e.mask, w, h, 0, m),
        // the lens shifted `pan` px: what was at x is now at x - pan
        swim: diff(im.a.data, im.pan.data, e.mask, w, h, -PAN, m),
        shimmer: diff(im.a.data, im.half.data, e.mask, w, h, 0, m),
        time: diff(im.a.data, im.time.data, e.mask, w, h, 0, m),
        step: diff(im.time0.data, im.step.data, edges(im.time0.data, w, h).mask, w, h, 0, m),
      };
      console.log(`${style.padEnd(12)} ${String(z).padEnd(5)} ${(100 * e.share).toFixed(1).padStart(5)}%  ${f(r.noise)}  ${f(r.swim)}  ${f(r.shimmer)}  ${f(r.time)}  ${f(r.step)}`);
      total[style] = total[style] || { n: 0, swim: [0, 0], shimmer: [0, 0], time: [0, 0], step: [0, 0], noise: [0, 0] };
      total[style].n++;
      for (const k of ['noise', 'swim', 'shimmer', 'time', 'step']) for (const i of [0, 1]) total[style][k][i] += r[k][i];
      if (arg.out) {
        const tag = `${style}_${TIME}_z${z}`;
        await sharp(im.a.data, { raw: { width: w, height: h, channels: 3 } }).png().toFile(path.join(arg.out, `${tag}.png`));
        const d = Buffer.alloc(w * h * 3);
        for (let y = 0; y < h; y++) for (let x = PAN; x < w; x++) for (let c = 0; c < 3; c++) d[(y * w + x) * 3 + c] = Math.min(255, 8 * Math.abs(im.a.data[(y * w + x) * 3 + c] - im.pan.data[(y * w + x - PAN) * 3 + c]));
        await sharp(d, { raw: { width: w, height: h, channels: 3 } }).png().toFile(path.join(arg.out, `${tag}_swim_x8.png`));
      }
    }
  }
  for (const [style, s] of Object.entries(total)) {
    const avg = (k) => f(s[k].map((v) => v / s.n));
    console.log(`${style.padEnd(12)} mean          ${avg('noise')}  ${avg('swim')}  ${avg('shimmer')}  ${avg('time')}  ${avg('step')}`);
  }
  console.log(`drawn by ${drawn}`);
  await browser.close();
})();
