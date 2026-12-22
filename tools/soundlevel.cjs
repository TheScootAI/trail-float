// soundlevel.cjs: nobody can listen in the cloud container, so measure. With the dev server
// running, prints what reaches the speaker at 0, 1, 3, 7 and 11 m/s on the trail:
//   all_dBFS       loudness (RMS)
//   over2kHz_dBFS  the part a phone speaker carries well, where the tyre's grit lives
//   peak           must stay under 1 (clipping)
//   crest_dB       peak over RMS: about 12 is a steady hiss, 17 and up crackles
// Usage: node tools/soundlevel.cjs [url] [classic|fallback|webgpu]
// It then plays each of the wildlife's sounds (Sound.animal) over the mix at 7 m/s, from 8 m
// away, and prints the same numbers for the second in which it sounds: `animals` in the output.
// Then the trail traffic's cues (Sound.passer: whoops, hellos, bells, the stand-ins for the shouts): `passers`.
// Then a near miss's whoosh (Sound.whoosh) at 12, 18 and 25 mph: `whoosh`.
// A cue should lift all_dBFS by a few dB at most and must not push the peak toward 1.
const { chromium } = require('playwright');
const { argsFor, BACKENDS } = require('./shotset.cjs');
const BACKEND = process.argv[3] || 'classic'; // (what draws makes no sound: the lightest here)
if (!BACKENDS.includes(BACKEND)) throw new Error(`${BACKEND}: one of ${BACKENDS.join(', ')}`);
(async () => {
  const browser = await chromium.launch({ args: [...argsFor(BACKEND), '--autoplay-policy=no-user-gesture-required'] });
  const page = await browser.newPage({ viewport: { width: 844, height: 390 } });
  page.on('pageerror', (e) => console.log('[pageerror]', e.message));
  await page.goto((process.argv[2] || 'http://localhost:5173/') + '?play&frames=3&q=low&friends=&backend=' + BACKEND, { waitUntil: 'commit' });
  await page.waitForFunction('window.__ready === true', null, { timeout: 180000 });
  const out = await page.evaluate(async () => {
    const s = window.__tf.sound; const ctx = s.ctx; await ctx.resume();
    const an = ctx.createAnalyser(); an.fftSize = 16384; s.out.connect(an);
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 2000; hp.Q.value = 0.7;
    const an2 = ctx.createAnalyser(); an2.fftSize = 16384; s.out.connect(hp).connect(an2);
    const buf = new Float32Array(16384);
    let peakAll = 0; const rms = (a) => { a.getFloatTimeDomainData(buf); let e = 0; for (const v of buf) { e += v * v; if (a === an) peakAll = Math.max(peakAll, Math.abs(v)); } return 20 * Math.log10(Math.sqrt(e / buf.length) + 1e-9); };
    const res = { backend: window.__tf.backend, state: ctx.state };
    for (const v of [0, 1, 3, 7, 11]) {
      const sim = { v, grounded: true, crashed: false, onTrail: 1, steer: 0, accel: v ? 0.6 : 0, thr: v ? 0.4 : 0 };
      peakAll = 0; const t0 = performance.now(); const all = []; const hi = [];
      while (performance.now() - t0 < 2500) { s.update(sim, 0.016); s.birdTimer = 9; await new Promise((r) => setTimeout(r, 50)); if (performance.now() - t0 > 1000) { all.push(rms(an)); hi.push(rms(an2)); } }
      const avg = (a) => +(10 * Math.log10(a.reduce((x, y) => x + 10 ** (y / 10), 0) / a.length)).toFixed(1);
      res[v + ' m/s'] = { all_dBFS: avg(all), over2kHz_dBFS: avg(hi), peak: +peakAll.toFixed(2), crest_dB: +(20 * Math.log10(peakAll) - avg(all)).toFixed(1) };
    }
    // the wildlife's cues, one at a time, over the riding mix
    res.animals = {};
    const sim = { v: 7, grounded: true, crashed: false, onTrail: 1, steer: 0, accel: 0.6, thr: 0.4 };
    for (let t0 = performance.now(); performance.now() - t0 < 1500; ) { s.update(sim, 0.016); await new Promise((r) => setTimeout(r, 50)); } // (the mix settles at 7 m/s first)
    for (const type of ['snort', 'chatter', 'huff', 'cry', 'gobble', 'thump']) {
      s.animalAt = {};
      peakAll = 0; const t0 = performance.now(); const all = []; const hi = [];
      const played = s.animal(type, 0, 8);
      while (performance.now() - t0 < 1100) { s.update(sim, 0.016); s.birdTimer = 9; await new Promise((r) => setTimeout(r, 50)); all.push(rms(an)); hi.push(rms(an2)); }
      const avg = (a) => +(10 * Math.log10(a.reduce((x, y) => x + 10 ** (y / 10), 0) / a.length)).toFixed(1);
      res.animals[type] = { played, all_dBFS: avg(all), over2kHz_dBFS: avg(hi), loudest_dBFS: +Math.max(...all).toFixed(1), peak: +peakAll.toFixed(2) };
      await new Promise((r) => setTimeout(r, 400));
    }
    // the trail traffic's cues (Sound.passer), the same way, from 8 m, closing at 10 m/s
    res.passers = {};
    for (const [type, kid] of [['whoop'], ['yeehaw'], ['hey'], ['call'], ['kid', true], ['bell'], ['bell', true], ['shout'], ['scold']]) {
      s.passerAt = {};
      peakAll = 0; const t0 = performance.now(); const all = []; const hi = [];
      const played = s.passer(type, 0, 8, 10, !!kid);
      while (performance.now() - t0 < 1300) { s.update(sim, 0.016); s.birdTimer = 9; await new Promise((r) => setTimeout(r, 50)); all.push(rms(an)); hi.push(rms(an2)); }
      const avg = (a) => +(10 * Math.log10(a.reduce((x, y) => x + 10 ** (y / 10), 0) / a.length)).toFixed(1);
      res.passers[type + (kid ? ' (kid)' : '')] = { played, all_dBFS: avg(all), over2kHz_dBFS: avg(hi), loudest_dBFS: +Math.max(...all).toFixed(1), peak: +peakAll.toFixed(2) };
      await new Promise((r) => setTimeout(r, 400));
    }
    // a near miss's whoosh (Sound.whoosh), at 12, 18 and 25 mph, over the same mix
    res.whoosh = {};
    for (const v of [5.4, 8, 11.2]) {
      peakAll = 0; const t0 = performance.now(); const all = []; const hi = [];
      const played = s.whoosh(v, 0.8);
      while (performance.now() - t0 < 800) { s.update(sim, 0.016); s.birdTimer = 9; await new Promise((r) => setTimeout(r, 40)); all.push(rms(an)); hi.push(rms(an2)); }
      const avg = (a) => +(10 * Math.log10(a.reduce((x, y) => x + 10 ** (y / 10), 0) / a.length)).toFixed(1);
      res.whoosh[v + ' m/s'] = { played, all_dBFS: avg(all), over2kHz_dBFS: avg(hi), loudest_dBFS: +Math.max(...all).toFixed(1), peak: +peakAll.toFixed(2) };
      await new Promise((r) => setTimeout(r, 400));
    }
    return res;
  });
  console.log(JSON.stringify(out));
  await browser.close();
})();
