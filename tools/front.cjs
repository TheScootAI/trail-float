// Front meter (software GL): is the journey's next look really AHEAD in the picture, fixed to the world?
// (?style=journey; docs/features/art-styles.md "The front".) For a gate and a distance before it, from the
// game's own chase camera, the same frame is drawn three times: pinned to the look behind the gate (A),
// pinned to the look after it (B), and as the journey draws it (U); what is one number for the whole screen (the
// vignette, the glow, the paper) is the journey's own in all three, so only the world's look is compared. Per third of the picture (top = far,
// bottom = near) it prints how far U has gone from A toward B, 0..100, over the pixels where A and B differ
// by more than 6/255: far ahead of a gate the top third must be well toward B and the bottom third at A.
//
//   node tools/front.cjs [gates=389,1040,1964,2530] [dist=300,150,60,0,-60] [time=day] [q=high] [out=DIR] [extra=a=1]
//
// `gates` are trail positions near a gate (the nearest gate is taken; the first 4 km: 389 meadow, 1040
// mountain crest, 1498 stream, 1964 lake, 2530 cabin, 3032 river, 3490 great lake); a negative dist is past it.
// Needs the dev server (npx vite --port 5173; $SWIMURL for another). With out=DIR the three frames are written
// there as <gate>_<time>_<dist>_{u,a,b}.png (no HUD: the canvas only).
const { chromium } = require('playwright');
const sharp = require('sharp');
const fs = require('fs');
const path = require('path');

const arg = Object.fromEntries(process.argv.slice(2).map((a) => (a.includes('=') ? [a.slice(0, a.indexOf('=')), a.slice(a.indexOf('=') + 1)] : [a, '1'])));
const GATES = (arg.gates || '389,1040,1964,2530').split(',').map(Number);
const DIST = (arg.dist || '300,150,60,0,-60').split(',').map(Number);
const TIME = arg.time || 'day';
const Q = arg.q || 'high';
const W = +(arg.w || 844);
const H = +(arg.h || 390);
const BASE = process.env.SWIMURL || 'http://localhost:5173/';
const DIFFER = 6;

const raw = async (url) => sharp(Buffer.from(url.split(',')[1], 'base64')).removeAlpha().raw().toBuffer({ resolveWithObject: true });

/** How far `u` is from `a` toward `b` (0..1) over rows y0..y1, on the pixels where a and b differ; and the share of such pixels. */
function toward(u, a, b, w, y0, y1) {
  let da = 0;
  let db = 0;
  let n = 0;
  for (let y = y0; y < y1; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 3;
      const ab = Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]);
      if (ab <= DIFFER * 3) continue;
      n++;
      da += Math.abs(u[i] - a[i]) + Math.abs(u[i + 1] - a[i + 1]) + Math.abs(u[i + 2] - a[i + 2]);
      db += Math.abs(u[i] - b[i]) + Math.abs(u[i + 1] - b[i + 1]) + Math.abs(u[i + 2] - b[i + 2]);
    }
  }
  return [da + db > 0 ? da / (da + db) : NaN, n / (w * (y1 - y0))];
}

(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  if (arg.out) fs.mkdirSync(arg.out, { recursive: true });
  console.log(`how far the journey's frame is from the look behind the gate (0) toward the look after it (100), per third of the picture; ${W}x${H}, ${Q}, ${TIME}`);
  console.log('gate    A -> B                 before   top (far)   middle   bottom (near)   player');
  for (const near of GATES) {
    for (const dist of DIST) {
      const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
      page.on('pageerror', (e) => console.log('[pageerror]', e.message));
      page.on('console', (m) => m.type() === 'error' && console.log('[console]', m.text().slice(0, 300)));
      // (the gate's own z first: one quick page per gate would do, but the land is cached, so ask each time)
      await page.goto(`${BASE}?play&frames=3&friends=&q=${Q}&time=${TIME}&z=${near - dist}&style=journey${arg.extra ? '&' + arg.extra : ''}`, { waitUntil: 'load' });
      await page.waitForFunction('window.__ready === true', null, { timeout: 240000 });
      const r = await page.evaluate((near) => {
        const t = window.__tf;
        const j = t.journey;
        const cv = t.renderer.domElement;
        t.blurDbg.force = 0;
        const names = ['default', 'cartoon', 'watercolor', 'ink'];
        const gates = j.front.gates;
        let k = 0;
        gates.forEach((g, i) => Math.abs(g.z - near) < Math.abs(gates[k].z - near) && (k = i));
        const A = k ? gates[k - 1].style : j.front.base;
        const B = gates[k].style;
        j.step();
        const w = j.w.slice(); // (the screen-wide part of the grade stays the journey's own in all three: only the world is pinned)
        const grab = (pin) => {
          j.pin = pin;
          j.screen = pin ? w : null;
          j.step();
          t.draw(0);
          t.draw(0);
          return cv.toDataURL('image/png');
        };
        const one = (s) => names.map((n) => (n === s ? 1 : 0));
        return { gate: gates[k].z, A, B, a: grab(one(A)), b: grab(one(B)), u: grab(null), w, z: t.sim.z };
      }, near);
      await page.close();
      const im = {};
      for (const k of ['a', 'b', 'u']) im[k] = await raw(r[k]);
      const { width: w, height: h } = im.u.info;
      const third = [0, 1, 2].map((i) => toward(im.u.data, im.a.data, im.b.data, w, Math.round((h * i) / 3), Math.round((h * (i + 1)) / 3)));
      const pc = (t) => (Number.isNaN(t[0]) ? '   -' : (100 * t[0]).toFixed(0).padStart(4)) + ` (${(100 * t[1]).toFixed(0).padStart(3)}%)`;
      const iB = ['default', 'cartoon', 'watercolor', 'ink'].indexOf(r.B);
      console.log(`${r.gate.toFixed(0).padEnd(7)} ${(r.A + ' -> ' + r.B).padEnd(22)} ${String(Math.round(r.gate - r.z)).padStart(5)} m  ${pc(third[0])}  ${pc(third[1])}  ${pc(third[2])}     ${(100 * r.w[iB]).toFixed(0).padStart(3)}`);
      if (arg.out) {
        const tag = `${r.gate.toFixed(0)}_${TIME}_${dist < 0 ? 'past' + -dist : 'before' + dist}`;
        for (const k of ['u', 'a', 'b']) await sharp(im[k].data, { raw: { width: w, height: h, channels: 3 } }).png().toFile(path.join(arg.out, `${tag}_${k}.png`));
      }
    }
  }
  await browser.close();
})();
