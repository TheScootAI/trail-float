// Fade meter (software GL): how much a metre of riding changes the screen through the fades done in
// shaders by distance. The pop meter (popmeter.cjs) sees only set changes; a fade by distance (a plant
// growing out of the ground at the edge of its range, a bush dithering from its mid LOD into its
// billboard) is the same in its before and after pictures, so it never counts there, yet it is what the
// eye sees "drawing in". Here the camera is held still and one category's fade distances are moved a
// metre nearer (as popmeter's `fans` moves the sun fans); the pixels that change (any channel over
// 10/255) are that category's change per metre ridden, on the pop meter's scale. Printed with the
// distances its fades span, the fog there, and how many pixels a metre is there.
//
//   node tools/fademeter.cjs [q=high] [time=day] [z=380,660] [seconds=4] [step=1] [speed=7] [shots] [only=shadows] [shift=1] [backend=classic|fallback|webgpu]
//
// Needs the dev server (POPURL, default http://localhost:5173/). Samples every `step` seconds of
// autopilot riding from each z and prints the mean over the samples. `only`: the categories whose name has that in it (each
// costs a frame a sample). `shift`: the metres moved at once (the count is for all of them: 2.2 is one of popmeter's steps, and
// finds a slow change a single metre keeps under 10/255). "real shadows" (env.js SHADOW_FADE) is only there on the new renderer: backend=fallback.
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { argsFor, BACKENDS } = require('./shotset.cjs');
const { pageGrab } = require('./popmeter.cjs');

const arg = Object.fromEntries(process.argv.slice(2).map((a) => (a.includes('=') ? [a.slice(0, a.indexOf('=')), a.slice(a.indexOf('=') + 1)] : [a, '1'])));
const BACKEND = arg.backend || 'classic';
if (!BACKENDS.includes(BACKEND)) throw new Error(`backend=${BACKEND}: one of ${BACKENDS.join(', ')}`);
const Q = arg.q || 'high';
const TIME = arg.time || 'day';
const ZS = String(arg.z || '380,660').split(',').map(Number);
const SECONDS = +(arg.seconds || 4);
const STEP = +(arg.step || 1);
const SPEED = +(arg.speed || 7);
const W = +(arg.w || 844);
const H = +(arg.h || 390);
const OUT = process.env.POPDIR || '/tmp';
const BASE = process.env.POPURL || 'http://localhost:5173/';

(async () => {
  const browser = await chromium.launch({ args: argsFor(BACKEND) });
  const tot = {};
  const info = {};
  let samples = 0;
  let drawn = '';
  for (const Z of ZS) {
    const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
    page.on('pageerror', (e) => console.log('[pageerror]', e.message));
    await page.goto(`${BASE}?play&frames=3&friends=&backend=${BACKEND}&q=${Q}&time=${TIME}&z=${Z}${arg.extra ? '&' + arg.extra : ''}`, { waitUntil: 'load' });
    await page.waitForFunction('window.__ready === true', null, { timeout: 240000 });
    drawn = await page.evaluate('window.__tf.backend');
    await page.evaluate(`(${pageGrab.toString()})()`);
    await page.evaluate(async ([only, shift]) => {
      // (a build from before coverFadeBand: the bands as they were then, 0.8 / 0.72 to 0.98, RANK_NEAR 0.5)
      const gc = await import('/src/world/groundcover.js');
      const coverFadeBand = gc.coverFadeBand || ((R, rank) => (rank < 0 ? [R * 0.72, R * 0.98] : [R * (0.5 + 0.5 * rank) * 0.8, R * (0.5 + 0.5 * rank) * 0.98]));
      const t = window.__tf;
      const { grab, H } = window.__grab;
      const diff = (a, b) => {
        let n = 0;
        for (let i = 0; i < a.length; i += 4) if (Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2])) > 10) n++;
        return n;
      };
      const fogD = t.env.fogDensity;
      const fog = (d) => 1 - Math.exp(-((fogD * d) ** 2));
      const pxPerM = (d) => H / (2 * Math.tan((t.camera.fov * Math.PI) / 360) * d);
      // Each category: its fade distances moved SHIFT m nearer (as if each fading thing were SHIFT m closer,
      // the most a metre of riding can bring it), camera held still. Pixels that change are what a metre of
      // riding changes through that fade: px per m ridden (an upper bound: riding brings a thing at an angle
      // less than a metre nearer). A wider band changes each pixel less per metre; a farther one has smaller,
      // fogged things in it.
      const SHIFT = shift;
      const coverCats = new Map();
      for (const l of t.cover.layers) {
        const kind = l.key.replace(/\d+$/, '');
        const m = l.layer.mesh.material;
        const u = m.ow || (t.renderer.properties ? t.renderer.properties.get(m).uniforms : null); // (`ow`: a ported material's own numbers, src/gpu/atmosphere.js perMaterial)
        if (!u || !u.uRange) continue;
        if (kind === 'flowers' && coverCats.get('grass')?.ranges.has(u.uRange)) continue; // (a build where they share one range: one row, 'grass')
        if (!coverCats.has(kind)) coverCats.set(kind, { reach: l.reach, ranked: l.layer.ranked, ranges: new Set() });
        coverCats.get(kind).ranges.add(u.uRange);
      }
      const cats = [];
      // the real shadows into the canopy dapple (gpu/lights.js; the classic renderer's two distances are written into its shaders)
      // (the page's own copy of the module: Vite serves an edited one under another address)
      const own = (f) => performance.getEntriesByType('resource').map((e) => e.name).filter((n) => n.includes(f)).pop();
      const shade = t.backend === 'classic' || !own('/src/gpu/lights.js') ? null : (await import(own('/src/gpu/lights.js'))).fade;
      // ... and where the shadow box ends (env.js SHADOW_EDGE): its middle moved on as far as the last metre ridden took it, turns and all
      const box = shade && (await import(own('/src/world/env.js'))).shared.uShadeBox?.value;
      const boxStep = box && box.clone().set(0, 0, 0);
      let last = null;
      if (shade) {
        const move = (m) => {
          shade.from.value += m;
          shade.to.value += m;
          if (box) box.addScaledVector(boxStep, -m);
        };
        cats.push({ name: 'real shadows', from: shade.from.value, to: shade.to.value, on: () => move(-SHIFT), off: () => move(SHIFT) });
      }
      for (const [kind, c] of coverCats) {
        const R = c.reach;
        // the shrink band (groundcover.js coverFadeBand: owShrink's smoothstep, for the nearest and farthest rank)
        const near = c.ranked ? coverFadeBand(R, 0) : coverFadeBand(R, -1);
        const far = c.ranked ? coverFadeBand(R, 1) : near;
        const mid = (near[0] + far[1]) / 2;
        const k = 1 - SHIFT / mid; // uRange scaled by k moves a band at `mid` SHIFT m nearer
        const keep = new Map();
        cats.push({
          name: 'cover ' + kind,
          from: near[0],
          to: far[1],
          on() {
            for (const u of c.ranges) keep.set(u, u.value), (u.value *= k);
          },
          off() {
            for (const u of c.ranges) u.value = keep.get(u);
          },
        });
      }
      // trees: LOD0 -> LOD1 (uniforms0.uFade, uniforms.uFadeIn), LOD1 -> impostor (uniforms.uFade, the impostor's
      // uSizes[k].z, per prototype and its charred twin), split into small plants (bushes, saplings: under 10 m) and trees
      const imps = t.forest.group.children.filter((m) => m.material && m.material.uniforms && m.material.uniforms.uSizes);
      const nP = t.forest.protos.length;
      for (const [label, P] of [['bushes', t.forest.protos.filter((p) => p.height < 10)], ['trees', t.forest.protos.filter((p) => p.height >= 10)]]) {
        const idx = P.map((p) => t.forest.protos.indexOf(p));
        cats.push({
          name: label + ' LOD0>1',
          from: Math.min(...P.map((p) => p.uniforms0.uFade.value.x)),
          to: Math.max(...P.map((p) => p.uniforms0.uFade.value.y)),
          on() {
            for (const p of P) p.uniforms0.uFade.value.subScalar(SHIFT), p.uniforms.uFadeIn.value.subScalar(SHIFT);
          },
          off() {
            for (const p of P) p.uniforms0.uFade.value.addScalar(SHIFT), p.uniforms.uFadeIn.value.addScalar(SHIFT);
          },
        });
        const tiles = (f) => {
          for (const m of imps) {
            const sz = m.material.uniforms.uSizes.value;
            for (const k of idx) for (const j of [k, k + nP]) if (sz[j]) sz[j].z += f;
          }
        };
        cats.push({
          name: label + ' LOD1>imp',
          from: Math.min(...P.map((p) => p.uniforms.uFade.value.x)),
          to: Math.max(...P.map((p) => p.uniforms.uFade.value.y)),
          on() {
            for (const p of P) p.uniforms.uFade.value.subScalar(SHIFT);
            tiles(-SHIFT);
          },
          off() {
            for (const p of P) p.uniforms.uFade.value.addScalar(SHIFT);
            tiles(SHIFT);
          },
        });
      }
      if (only) cats.splice(0, cats.length, ...cats.filter((c) => c.name.includes(only)));
      window.__fade = {
        blind: imps.length ? '' : 'the far trees keep their sizes to themselves here (no uniforms.uSizes): LOD1>imp moves the near side of the fade only',
        cats: cats.map((c) => ({ name: c.name, from: +c.from.toFixed(1), to: +c.to.toFixed(1), fogFrom: +(100 * fog(c.from)).toFixed(1), fogTo: +(100 * fog(c.to)).toFixed(1), pxFrom: +pxPerM(c.from).toFixed(1), pxTo: +pxPerM(c.to).toFixed(1) })),
        step(dt, speed) {
          if (box && !last) grab(), (last = { box: box.clone(), eye: t.camera.position.clone() });
          t.run(dt - 0.02, { speed, render: false });
          t.run(0.02, { speed }); // (presented: what is drawn, and where the shadow box is, follow the camera only then)
          if (!t.renderer.isWebGLRenderer) grab(); // (its first draw after a move is not yet the second: popmeter.cjs)
          const base = grab();
          if (box) { // (moved when a frame is presented)
            boxStep.copy(box).sub(last.box).divideScalar(Math.max(0.1, last.eye.distanceTo(t.camera.position)));
            last = { box: box.clone(), eye: t.camera.position.clone() };
          }
          const out = {};
          for (const c of cats) {
            c.on();
            out[c.name] = diff(base, grab());
            c.off();
          }
          return out;
        },
        shot(name) {
          const c = name && cats.find((k) => k.name === name);
          if (c) c.on();
          t.renderer.updateFrame?.();
          t.draw(0);
          const url = t.renderer.domElement.toDataURL('image/png');
          if (c) c.off();
          return url;
        },
      };
      t.run(1.5, { speed: 7, render: false });
      t.run(0.02, { speed: 7 });
    }, [arg.only || '', +(arg.shift || 1)]);
    const meta = await page.evaluate(() => window.__fade.cats);
    for (const c of meta) info[c.name] = c;
    const blind = await page.evaluate(() => window.__fade.blind);
    if (blind) console.log('note: ' + blind);
    for (let s = 0; s < SECONDS; s += STEP) {
      const r = await page.evaluate(([dt, sp]) => window.__fade.step(dt, sp), [STEP, SPEED]);
      samples++;
      for (const [k, v] of Object.entries(r)) tot[k] = (tot[k] || 0) + v;
    }
    if (arg.shots) {
      const url = await page.evaluate(() => window.__fade.shot());
      fs.writeFileSync(path.join(OUT, `fade_${Q}_${TIME}_${Z}.png`), Buffer.from(url.split(',')[1], 'base64'));
      // `shots=<category>`: the same frame with that category's fade cut hard, to compare
      if (arg.shots !== '1') {
        const u2 = await page.evaluate((n) => window.__fade.shot(n), arg.shots);
        fs.writeFileSync(path.join(OUT, `fade_${Q}_${TIME}_${Z}_hard.png`), Buffer.from(u2.split(',')[1], 'base64'));
      }
    }
    await page.close();
  }
  console.log(`fademeter [${drawn}] q=${Q} time=${TIME} z=${ZS.join(',')} (${samples} samples) ${W}x${H}`);
  console.log('  category           changed px / m  fade from..to m   fog % there   px per m there');
  const rows = Object.entries(tot).sort((a, b) => b[1] - a[1]);
  for (const [k, v] of rows) {
    const c = info[k];
    console.log(`  ${k.padEnd(18)} ${(v / samples).toFixed(0).padStart(11)}   ${(c.from + '..' + c.to).padStart(15)}   ${(c.fogFrom + '..' + c.fogTo).padStart(11)}   ${(c.pxFrom + '..' + c.pxTo).padStart(14)}`);
  }
  if (arg.json) fs.writeFileSync(arg.json, JSON.stringify({ q: Q, time: TIME, zs: ZS, samples, tot, info }));
  await browser.close();
})();
