// Build the game for hosts that wrap the page in their own document skeleton and only
// serve a fixed list of file types:  node tools/make-artifact.mjs  (npm run build:artifact)
//
// Runs the Vite build, writes dist/artifact.html (title, styles, the entry's carrier and the
// body, without <html>/<head>/<body>) and dist/artifact-files.json (every asset path).
// Such hosts do not serve .glb, so the rider characters are shipped as .glb.wasm and the
// bundle is built to ask for that name.
import fs from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execSync } from 'node:child_process';
import { writeSwManifest, SW_MANIFEST } from './sw-manifest.mjs';

const GLB_SUFFIX = '.wasm';

/**
 * The game's entry tag made inert: `<script type="module" src="X">` becomes
 * `<script type="text/plain" id="tfApp" data-src="X">`, which the page's own inline script (index.html, the launch
 * page) turns back into a module script once the launch page is passed or skipped. So the launch page paints and
 * waits for the player BEFORE any of the game is fetched (docs/features/menu.md). Used by the dev
 * server and the build (vite.config.js `deferEntryTag`) and by artifactHtml below; a page already deferred is
 * unchanged. Exactly one URL for the entry, spelled one way: a second spelling of app.js runs the whole game twice.
 */
export const ENTRY_CARRIER = /<script type="text\/plain" id="tfApp" data-src="([^"]*)"><\/script>/;
export function deferEntry(html) {
  if (ENTRY_CARRIER.test(html)) return html;
  // (the dev server adds a module script of its own, /@vite/client: never that one)
  return html.replace(/<script type="module"[^>]*? src="((?!\/@vite\/)[^"]+)"[^>]*><\/script>/, '<script type="text/plain" id="tfApp" data-src="$1"></script>');
}

/**
 * The artifact page from the built index.html: title, EVERY <style> in the head (index.html has
 * several: the page's, #controller, #rider-loading, #launch-style; only the first used to be kept, so the artifact
 * had no controller focus ring, no button hints rule and no loading sweep), the entry's carrier (deferEntry: the
 * build leaves it in the head, which is not kept; the launch script at the end of the body reads it) and the body.
 */
export function artifactHtml(html) {
  html = deferEntry(html);
  const title = html.match(/<title>[\s\S]*?<\/title>/)[0];
  const head = html.match(/<head>([\s\S]*?)<\/head>/)[1];
  const styles = head.match(/<style[^>]*>[\s\S]*?<\/style>/g) || [];
  const style = styles.join('\n').replace(':root {', ':root {\n        color-scheme: dark;');
  // the ?v= cache-buster is for GitHub Pages; this host publishes page and files as one version
  const carrier = html.match(ENTRY_CARRIER)[0].replace(/\?v=[0-9a-f]+/, '');
  const body = html.match(/<body>([\s\S]*?)<\/body>/)[1].replace(ENTRY_CARRIER, '').trim();
  return `${title}\n${style}\n${carrier}\n${body}\n`;
}

function main() {
  execSync('npx vite build', { stdio: 'inherit', env: { ...process.env, VITE_GLB_SUFFIX: GLB_SUFFIX } });
  for (const f of fs.existsSync('dist/assets/rider') ? fs.readdirSync('dist/assets/rider') : []) {
    if (f.endsWith('.glb')) fs.renameSync(`dist/assets/rider/${f}`, `dist/assets/rider/${f}${GLB_SUFFIX}`);
  }

  // the renames changed paths: rewrite the service worker's manifest (keeping the build id)
  writeSwManifest('dist', JSON.parse(fs.readFileSync(`dist/${SW_MANIFEST}`, 'utf8')).build);

  fs.writeFileSync('dist/artifact.html', artifactHtml(fs.readFileSync('dist/index.html', 'utf8')));
  const files = fs
    .readdirSync('dist/assets', { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => `${e.parentPath}/${e.name}`.replace(/\\/g, '/').replace(/^dist\//, ''));
  // the service worker and its manifest sit at the root, beside the page (see public/sw.js)
  files.push('sw.js', SW_MANIFEST);
  fs.writeFileSync('dist/artifact-files.json', JSON.stringify(files));
  console.log('artifact.html written,', files.length, 'asset files');
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) main();
