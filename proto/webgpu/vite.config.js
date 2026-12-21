// The WebGPU grass prototype's own build (docs/features/webgpu-proto.md), separate from the game's so the game's bundle
// (assets/app.js) is untouched: npm run build:proto, after npm run build (which empties dist/). Writes
// dist/proto/webgpu/index.html, artifact.html (the page without <html>/<head>/<body>, for the claude.ai artifact) and
// assets/proto.js plus the grass card. In the dev server the page is /proto/webgpu/ (the game's vite.config.js leaves
// its script alone).
import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import path from 'node:path';

const here = fileURLToPath(new URL('.', import.meta.url));
const outDir = path.resolve(here, '../../dist/proto/webgpu');

/** artifact.html: title, style and body of the built page (the host wraps a page in its own skeleton). */
const artifactPage = {
  name: 'proto-artifact-page',
  closeBundle() {
    const html = fs.readFileSync(path.join(outDir, 'index.html'), 'utf8');
    const title = html.match(/<title>[\s\S]*?<\/title>/)[0];
    const head = html.match(/<head>([\s\S]*?)<\/head>/)[1];
    const styles = (head.match(/<style[^>]*>[\s\S]*?<\/style>/g) || []).join('\n');
    const scripts = (head.match(/<script type="module"[^>]*><\/script>/g) || []).join('\n');
    const body = html.match(/<body>([\s\S]*?)<\/body>/)[1].trim();
    fs.writeFileSync(path.join(outDir, 'artifact.html'), `${title}\n${styles}\n${scripts}\n${body}\n`);
  },
};

export default defineConfig({
  root: here,
  base: './',
  publicDir: false,
  plugins: [artifactPage],
  build: {
    outDir,
    emptyOutDir: true,
    target: 'es2022',
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 1500,
    rollupOptions: { output: { entryFileNames: 'assets/proto.js', chunkFileNames: 'assets/[name].js', assetFileNames: 'assets/[name][extname]' } },
  },
});
