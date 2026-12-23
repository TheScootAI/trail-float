// Pop-in meter (software GL). Rides the autopilot and, at every step, draws the SAME camera
// several times: first with every streamed set as it was (stale), then after each of
// present()'s updates in turn. Anything that changes between two of those pictures changed
// because a set changed (an instance added or dropped, a tile swapped, a caster entered the
// shadow map), not because the camera moved: that is pop. Fades done in the shaders by
// distance are the same in both pictures and do not count.
//
//   node tools/popmeter.cjs [q=high] [time=day] [z=180] [seconds=12] [step=0.2] [speed=7] [shots] [extra=speedfx=0]
//                           [backend=classic|fallback|webgpu] (webgpu draws about nine 2 s frames a step here: keep it short)
//
// Needs the dev server (npx vite --port 5173). Prints, per stage, the pixels that changed
// (any channel over 10/255) per metre ridden and their summed brightness change, and the
// worst single events. `shots` saves the before / after picture of the five worst events
// next to the report (scratch dir in $POPDIR, default /tmp).
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { argsFor, BACKENDS } = require('./shotset.cjs');

const arg = Object.fromEntries(process.argv.slice(2).map((a) => (a.includes('=') ? [a.slice(0, a.indexOf('=')), a.slice(a.indexOf('=') + 1)] : [a, '1'])));
const BACKEND = arg.backend || 'classic';
if (!BACKENDS.includes(BACKEND)) throw new Error(`backend=${BACKEND}: one of ${BACKENDS.join(', ')}`);
const Q = arg.q || 'high';
const TIME = arg.time || 'day';
const Z = +(arg.z || 180);
const SECONDS = +(arg.seconds || 12);
const STEP = +(arg.step || 0.2);
const SPEED = +(arg.speed || 7);
const W = +(arg.w || 844);
const H = +(arg.h || 390);
const OUT = process.env.POPDIR || '/tmp';
const BASE = process.env.POPURL || 'http://localhost:5173/';
const URL = `${BASE}?play&frames=3&friends=&backend=${BACKEND}&q=${Q}&time=${TIME}&z=${Z}${arg.extra ? '&' + arg.extra : ''}`; // extra=speedfx=0 (say) adds to the query

/**
 * In the page: window.__grab = { W, H, topFirst, grab() }: draw a frame, return its pixels (RGBA bytes). WebGLRenderer's are
 * read from the GL (rows from the bottom); the new renderer's off its canvas, in the same task (rows from the top).
 * updateFrame: three draws a shadow map once a frame and only an animation frame ends one, so two draws in one task would
 * share the first one's shadows.
 */
function pageGrab() {
  const t = window.__tf;
  const cv = t.renderer.domElement;
  const [W, H] = [cv.width, cv.height];
  const gl = t.renderer.isWebGLRenderer ? t.renderer.getContext() : null;
  const g = gl ? null : Object.assign(document.createElement('canvas'), { width: W, height: H }).getContext('2d', { willReadFrequently: true });
  window.__grab = {
    W,
    H,
    topFirst: !gl,
    grab() {
      t.renderer.updateFrame?.();
      t.renderer.info.reset();
      t.draw(0);
      t.renderer.setRenderTarget(null);
      if (g) {
        g.drawImage(cv, 0, 0);
        return g.getImageData(0, 0, W, H).data;
      }
      const px = new Uint8Array(W * H * 4);
      gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px);
      return px;
    },
  };
}
const GRAB = `(${pageGrab.toString()})()`;

async function main() {
  const browser = await chromium.launch({ args: argsFor(BACKEND) });
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  page.on('pageerror', (e) => console.log('[pageerror]', e.message));
  page.on('console', (m) => m.type() === 'error' && console.log('[console]', m.text().slice(0, 300)));
  await page.goto(URL, { waitUntil: 'load' });
  await page.waitForFunction('window.__ready === true', null, { timeout: 240000 });
  const drawn = await page.evaluate('window.__tf.backend');
  await page.evaluate(GRAB);
  if (arg.fans) {
    // `fans` (time=sunset): the sun fans (env.js) are fixed distances from the camera, so riding moves
    // them through the scene, which the stages below cannot see (they hold the camera still). Here the
    // camera stands still, looking at the sun from 2.2 m up, and each sheet is moved 0.25 m nearer (the
    // camera riding 0.25 m sunward): pixels changed per metre, over 10/255 and over 25/255.
    const r = await page.evaluate(async () => {
      const { sunDir } = await import('/src/world/env.js');
      const t = window.__tf;
      const s = t.sim;
      const k = Math.hypot(sunDir.x, sunDir.z);
      t.view([s.x, s.y + 2.2, s.z], [s.x + (sunDir.x / k) * 30, s.y + 5.2, s.z + (sunDir.z / k) * 30]);
      const { grab } = window.__grab;
      const post = !!(t.post && t.post.fans); // else ?nopost: the meshes
      const base = grab();
      return t.env.fanSheets.map((sh) => {
        sh.dist -= 0.25; // (the post and the meshes both read the sheet's record)
        const b = grab();
        sh.dist += 0.25;
        const n = [0, 0];
        for (let j = 0; j < b.length; j += 4) {
          const d = Math.max(Math.abs(base[j] - b[j]), Math.abs(base[j + 1] - b[j + 1]), Math.abs(base[j + 2] - b[j + 2]));
          n[0] += d > 10;
          n[1] += d > 25;
        }
        return `sheet ${sh.dist} m: ${n[0] * 4} px/m over 10, ${n[1] * 4} over 25${post ? '' : ' (meshes)'}`;
      });
    });
    console.log(`popmeter fans [${drawn}] q=${Q} time=${TIME} z=${Z}\n  ` + r.join('\n  '));
    await browser.close();
    return;
  }
  await page.evaluate(() => {
    const t = window.__tf;
    const { grab, W, H, topFirst } = window.__grab;
    let prev = null;
    const diff = (a, b) => {
      let n = 0;
      let sum = 0;
      for (let i = 0; i < a.length; i += 4) {
        const d = Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2]));
        if (d > 10) {
          n++;
          sum += d / 255;
        }
      }
      return [n, sum];
    };
    // the forest's shadow-only casters, so the forest's own pop can be split into what you
    // see and what the sun sees
    // (green: how many of them have leaves, the charred ones last: the leaves' count, burnplan.js)
    const shadowSets = () => t.forest.protos.map((p) => ({ n: p.shadow.n, green: p.shadow.green, a: p.shadow.bark.instanceMatrix.array.slice(0, p.shadow.n * 16) }));
    const putShadow = (sets) =>
      t.forest.protos.forEach((p, i) => {
        const sm = p.shadow;
        sm.n = sets[i].n;
        sm.green = sets[i].green;
        sm.bark.instanceMatrix.array.set(sets[i].a);
        const a = sm.bark.instanceMatrix;
        a.clearUpdateRanges();
        a.addUpdateRange(0, Math.max(1, sm.n) * 16);
        a.needsUpdate = true;
        sm.bark.visible = sm.leaves.visible = sm.n > 0;
      });
    const cam = t.camera;
    const stages = [
      ['shadowBox', (dt) => t.env.update(cam, dt)],
      ['terrain', () => t.terrain.update(cam.position.x, cam.position.z)],
      ['forest', () => t.forest.update(cam)],
      ['forestShadow', null], // filled in by the forest stage
      ['cover', () => t.cover.update(cam)],
      ['static', (dt) => {
        (t.water.update(cam), t.water.reflect(cam));
        t.structures.update(cam);
        t.greatLakes.update(cam, 0, t.sim);
        t.signs.update(cam);
        t.ruts.update(cam);
        t.landmarks.update(cam);
        t.skills.update(cam, t.sim, dt);
      }],
      ['movers', () => {
        t.wildlife.update(cam);
        t.traffic.update(cam);
      }],
    ];
    window.__pop = {
      W,
      H,
      stages: stages.map((s) => s[0]),
      step(dt, speed) {
        t.run(dt, { speed, render: false });
        const out = { z: t.sim.z, x: t.sim.x, v: t.sim.v, d: {} };
        // (twice on the new renderer: its first draw after a move has 4,000 px of leaves that the next, of the same state, has not)
        if (!t.renderer.isWebGLRenderer) grab();
        let img = grab(); // everything as it was, from where the camera is now
        const keep = { before: null, after: null, stage: null, n: -1 };
        // the game calls each update once a frame: a step of dt is round(dt * 60) of them (streaming
        // budgets are per call)
        const calls = Math.max(1, Math.round(dt * 60));
        const each = (f) => (d) => {
          for (let k = 0; k < calls; k++) f(d / calls);
        };
        for (const [name, f] of stages) {
          if (!f) continue;
          const fn = each(f);
          if (name === 'forest') {
            const old = shadowSets();
            fn(dt);
            const now = shadowSets();
            putShadow(old);
            const a = grab();
            out.d.forest = diff(img, a);
            putShadow(now);
            const b = grab();
            out.d.forestShadow = diff(a, b);
            if (out.d.forest[0] > keep.n) Object.assign(keep, { before: img, after: a, stage: 'forest', n: out.d.forest[0] });
            if (out.d.forestShadow[0] > keep.n) Object.assign(keep, { before: a, after: b, stage: 'forestShadow', n: out.d.forestShadow[0] });
            img = b;
            continue;
          }
          fn(dt);
          const b = grab();
          out.d[name] = diff(img, b);
          if (out.d[name][0] > keep.n) Object.assign(keep, { before: img, after: b, stage: name, n: out.d[name][0] });
          img = b;
        }
        out.calls = t.renderer.info.render.drawCalls ?? t.renderer.info.render.calls; // (the new renderer's `calls` counts render() calls, and is never reset)
        out.tris = t.renderer.info.render.triangles;
        prev = keep;
        return out;
      },
      // the pair of pictures of this step's biggest change, as PNG data URLs (flipped upright)
      worst() {
        const toUrl = (px) => {
          const c = document.createElement('canvas');
          c.width = W;
          c.height = H;
          const g = c.getContext('2d');
          const im = g.createImageData(W, H);
          for (let y = 0; y < H; y++) im.data.set(topFirst ? px.subarray(y * W * 4, (y + 1) * W * 4) : px.subarray((H - 1 - y) * W * 4, (H - y) * W * 4), y * W * 4);
          g.putImageData(im, 0, 0);
          return c.toDataURL('image/png');
        };
        return prev && prev.before ? { stage: prev.stage, before: toUrl(prev.before), after: toUrl(prev.after) } : null;
      },
    };
    // settle: stream everything in at the start position and get the autopilot rolling
    t.run(1.5, { speed: 7, render: false });
    t.run(0.02, { speed: 7 });
  });
  const stages = await page.evaluate(() => window.__pop.stages);
  const tot = Object.fromEntries(stages.map((s) => [s, [0, 0]]));
  const events = [];
  const t0 = Date.now();
  let z0 = null;
  let z1 = null;
  let calls = 0;
  let tris = 0;
  let n = 0;
  let dist = 0;
  let last = null;
  const shots = [];
  for (let t = 0; t < SECONDS; t += STEP) {
    const r = await page.evaluate(([dt, sp]) => window.__pop.step(dt, sp), [STEP, SPEED]);
    if (z0 == null) z0 = r.z;
    z1 = r.z;
    if (last) dist += Math.hypot(r.x - last.x, r.z - last.z);
    last = r;
    calls += r.calls;
    tris += r.tris;
    n++;
    for (const s of stages) {
      tot[s][0] += r.d[s][0];
      tot[s][1] += r.d[s][1];
      if (r.d[s][0] > 0) events.push({ stage: s, z: +r.z.toFixed(1), px: r.d[s][0], sum: +r.d[s][1].toFixed(0) });
    }
    if (arg.shots) {
      const worst = Math.max(...stages.map((s) => r.d[s][0]));
      if (worst > 0) {
        shots.push({ worst, z: r.z, ...(await page.evaluate(() => window.__pop.worst())) });
        shots.sort((a, b) => b.worst - a.worst);
        shots.length = Math.min(shots.length, 5);
      }
    }
  }
  const metres = dist || 1;
  const px = W * H;
  console.log(`popmeter [${drawn}] q=${Q} time=${TIME} z ${z0.toFixed(0)}..${z1.toFixed(0)} (${metres.toFixed(0)} m ridden, ${n} steps of ${STEP}s, ${((Date.now() - t0) / 1000).toFixed(0)} s)`);
  console.log(`  frame: ${(calls / n).toFixed(0)} draw calls, ${(tris / n / 1e6).toFixed(2)}M triangles (mean, shadow pass included)`);
  console.log('  stage          changed px / m   % of screen / m   brightness / m');
  let all = 0;
  for (const s of stages) {
    all += tot[s][0];
    console.log(`  ${s.padEnd(14)} ${(tot[s][0] / metres).toFixed(0).padStart(14)}   ${((100 * tot[s][0]) / metres / px).toFixed(3).padStart(15)}   ${(tot[s][1] / metres).toFixed(0).padStart(14)}`);
  }
  console.log(`  ${'all'.padEnd(14)} ${(all / metres).toFixed(0).padStart(14)}   ${((100 * all) / metres / px).toFixed(3).padStart(15)}`);
  events.sort((a, b) => b.px - a.px);
  console.log('  worst events:', JSON.stringify(events.slice(0, 8)));
  for (const [i, s] of shots.entries()) {
    for (const k of ['before', 'after']) fs.writeFileSync(path.join(OUT, `pop_${Q}_${TIME}_${Z}_${i}_${k}.png`), Buffer.from(s[k].split(',')[1], 'base64'));
    console.log(`  shot ${i}: ${s.stage} ${s.worst} px at z ${s.z.toFixed(1)} -> ${path.join(OUT, `pop_${Q}_${TIME}_${Z}_${i}_{before,after}.png`)}`);
  }
  if (arg.json) fs.writeFileSync(arg.json, JSON.stringify({ q: Q, time: TIME, metres, tot, events, calls: calls / n, tris: tris / n }));
  await browser.close();
}

module.exports = { pageGrab }; // (fademeter.cjs)
if (require.main === module) main().catch((e) => (console.error(e), process.exit(1)));
