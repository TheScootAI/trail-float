import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
import { execSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { writeSwManifest } from './tools/sw-manifest.mjs';
import { deferEntry } from './tools/make-artifact.mjs';

// Short commit id shown on the title screen, so the owner can tell which build a page is
// running. Commit first, then build: a "+" marks a build made with uncommitted changes.
function buildId() {
  try {
    const sha = execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
    const dirty = execSync('git status --porcelain', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim() !== '';
    return sha + (dirty ? '+' : '');
  } catch {
    return 'dev';
  }
}

// File names are stable (see rollupOptions below), and GitHub Pages lets browsers keep a
// file for ten minutes without asking again. Without this the page kept running the old
// app.js after a deploy. The query string changes whenever the bundle does.
const cacheBust = {
  name: 'cache-bust-entry',
  transformIndexHtml: {
    order: 'post',
    handler(html, ctx) {
      const entry = ctx.bundle && ctx.bundle['assets/app.js'];
      if (!entry) return html;
      const v = createHash('sha1').update(entry.code).digest('hex').slice(0, 10);
      return html.replace('assets/app.js"', `assets/app.js?v=${v}"`);
    },
  },
};

// The launch page (index.html #launch) paints before any of the game is fetched: the entry tag becomes an inert
// carrier that the page's inline script loads once the launch page is passed (tools/make-artifact.mjs deferEntry).
// Dev server and build alike, and after cacheBust, so the carrier holds the ?v= URL.
const deferEntryTag = {
  name: 'defer-entry',
  // (the game's page only: the editor's page and the WebGPU prototype's, proto/webgpu/, keep their plain module script)
  transformIndexHtml: { order: 'post', handler: (html, ctx) => (/\/(editor|proto)\//.test(ctx.path || '') ? html : deferEntry(html)) },
};

// The service worker (public/sw.js) keeps every file on the phone and re-downloads only the
// files whose content hash changed. It learns the hashes from dist/sw-manifest.json.
let outDir = 'dist';
const swManifest = {
  name: 'sw-manifest',
  apply: 'build',
  configResolved(config) {
    outDir = path.resolve(config.root, config.build.outDir);
  },
  closeBundle() {
    writeSwManifest(outDir, buildId());
  },
};

export default defineConfig({
  base: './',
  define: { __BUILD__: JSON.stringify(buildId()) },
  plugins: [cacheBust, deferEntryTag, swManifest],
  resolve: {
    alias: [
      // Import ez-tree from source so its bark/leaf photos are emitted as separate
      // image files instead of being inlined as base64 in one enormous JS bundle.
      { find: 'ez-tree', replacement: fileURLToPath(new URL('./node_modules/@dgreenheck/ez-tree/src/lib/index.js', import.meta.url)) },
      // ez-tree downloads every photo it ships as soon as it is imported. The game uses
      // no willow bark and no ambient-occlusion maps (see trees.js), so those eight
      // files (0.7 MB) are swapped for a 2 px placeholder. Using one of them later means
      // removing it from this pattern.
      { find: /^\.\/assets\/bark\/(willow_\w+|\w+_ao)_1k\.jpg$/, replacement: fileURLToPath(new URL('./src/world/blank.jpg', import.meta.url)) },
    ],
  },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 1500,
    assetsInlineLimit: 0,
    // stable file names: makes republishing the built game to a static host a plain overwrite
    rollupOptions: {
      output: { entryFileNames: 'assets/app.js', chunkFileNames: 'assets/[name].js', assetFileNames: 'assets/[name][extname]' },
    },
  },
  server: { host: true },
});
