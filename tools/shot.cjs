// Headless screenshot helper (software GL):
//   node tools/shot.cjs <url> <out.png> [waitMs] [width] [height] [jsToEval]
// The url's ?backend= (webgpu, the default; fallback; classic) picks the browser's flags too; [backend] says what drew it.
const { chromium } = require('playwright');
const { argsFor, backendOf, DRAIN } = require('./shotset.cjs');
(async () => {
  const [url, out, wait = '1500', w = '1280', h = '720', evalJs = ''] = process.argv.slice(2);
  const browser = await chromium.launch({ args: argsFor(backendOf({ q: new URL(url).search })) });
  const page = await browser.newPage({ viewport: { width: +w, height: +h }, deviceScaleFactor: 1 });
  page.on('console', (m) => console.log('[console]', m.type(), m.text().slice(0, 600)));
  page.on('pageerror', (e) => console.log('[pageerror]', e.message));
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForFunction('window.__ready === true', null, { timeout: 180000 }).catch(() => console.log('ready timeout'));
  if (evalJs) console.log('[eval]', JSON.stringify(await page.evaluate(evalJs)));
  await page.waitForTimeout(+wait);
  await page.evaluate(DRAIN);
  await page.screenshot({ path: out });
  console.log('[backend]', await page.evaluate('window.__tf ? window.__tf.backend || "classic" : "?"'));
  await browser.close();
})();
