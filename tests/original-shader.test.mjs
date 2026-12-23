// Original's shader text, pinned byte for byte (CLAUDE.md, art styles: "Original's shader text byte for byte"; every style
// line sits behind `STYLE ? ... : ''` and its kin). What is hashed, for the Original look on High by day without the
// headlight (the default a fresh page boots into):
//   - three's ShaderChunk after env.js installShaderPatches() (fog, atmosphere, shadows, lights: every built-in material)
//   - every exported string of env.js (the shared GLSL: ATMOSPHERE_GLSL, NOISE_GLSL, FAN_GLSL, ...)
//   - the ground: terrain.js makeTerrainMaterial()'s onBeforeCompile run over three's own standard shader, and its
//     customProgramCacheKey
//   - the water: water.js makeWaterMaterial(), small and big
//   - the post chain: every ShaderMaterial a Post builds (rays, bloom, grade), with its defines
// Not covered: trees.js (its `ez-tree` import does not load under plain node) and the materials of groundcover.js,
// forest.js, structures.js, which build from trees.js or need a renderer.
//
// A change to Original's look on purpose: run `node tests/original-shader.test.mjs --dump` and record the new ORIGINAL
// hash below, in the same change. A style change that moved this hash leaked into Original: fix it instead. To see which
// pieces moved, compare --dump (each piece's own hash) here and on the commit before. A three.js upgrade moves it too.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

const ORIGINAL = '3a807f96913ef383e67af63dcbc82e8d37b47de981aec600cde9ab4403f4ef0e';

const sha = (s) => createHash('sha256').update(s).digest('hex');
const warnings = []; // console.warn from installShaderPatches ("... patch did not apply (three.js chunk changed?)")

/** Every piece of Original's shader text: { name: text }. */
async function pieces() {
  const THREE = await import('three');
  const { pickQuality } = await import('../src/quality.js');
  const quality = pickQuality(new URLSearchParams('q=high'), { touch: false });
  const env = await import('../src/world/env.js');
  const warn = console.warn;
  console.warn = (...a) => {
    warnings.push(a.join(' '));
    warn(...a);
  };
  try {
    env.installShaderPatches(quality, { headlight: false });
  } finally {
    console.warn = warn;
  }
  const out = {};
  for (const [k, v] of Object.entries(THREE.ShaderChunk)) out['chunk:' + k] = v;
  for (const [k, v] of Object.entries(env)) if (typeof v === 'string') out['env:' + k] = v;

  const { makeTerrainMaterial, GROUND_LAYERS } = await import('../src/world/terrain.js');
  const textures = Object.fromEntries(GROUND_LAYERS.map((l) => [l.name, { col: new THREE.Texture(), nrm: new THREE.Texture() }]));
  const ground = makeTerrainMaterial(textures, { capabilities: { getMaxAnisotropy: () => 8 } }, quality);
  const lib = THREE.ShaderLib.standard;
  const shader = { vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader, uniforms: THREE.UniformsUtils.clone(lib.uniforms), defines: {} };
  ground.onBeforeCompile(shader, null);
  out['terrain:vertex'] = shader.vertexShader;
  out['terrain:fragment'] = shader.fragmentShader;
  out['terrain:defines'] = JSON.stringify(ground.defines || {});
  out['terrain:key'] = ground.customProgramCacheKey ? ground.customProgramCacheKey() : '';

  const { makeWaterMaterial } = await import('../src/world/water.js');
  for (const big of [false, true]) {
    const m = makeWaterMaterial(big);
    out[`water:${big ? 'big' : 'small'}`] = m.vertexShader + '\n//--\n' + m.fragmentShader + '\n//--\n' + JSON.stringify(m.defines || {});
  }

  const { Post } = await import('../src/post.js');
  const renderer = { getDrawingBufferSize: (v) => v.set(1280, 720), getPixelRatio: () => 1 };
  const post = new Post(renderer, new THREE.Scene(), new THREE.PerspectiveCamera(), quality, null);
  const seen = new Set();
  const mats = [];
  const walk = (o, path, depth) => {
    if (!o || typeof o !== 'object' || seen.has(o) || depth > 4) return;
    seen.add(o);
    if (o.isShaderMaterial) {
      mats.push([path, o]);
      return;
    }
    if (o.isObject3D) return walk(o.material, path + '.material', depth + 1); // (a FullScreenQuad's mesh)
    if (o.isTexture || o.isWebGLRenderTarget || o.isBufferGeometry) return;
    for (const [k, v] of Object.entries(o)) walk(v, path + '.' + k, depth + 1);
  };
  walk(post, 'post', 0);
  assert.ok(mats.length >= 4, `the post chain's materials (${mats.map(([p]) => p).join(', ')})`);
  for (const [path, m] of mats) out[path] = m.vertexShader + '\n//--\n' + m.fragmentShader + '\n//--\n' + JSON.stringify(m.defines || {});
  return out;
}

function hashOf(p) {
  const keys = Object.keys(p).sort();
  return sha(keys.map((k) => k + '\n' + p[k]).join('\n\u0000\n'));
}

if (process.argv.includes('--dump')) {
  const p = await pieces();
  for (const k of Object.keys(p).sort()) console.log(sha(p[k]).slice(0, 12), k);
  console.log('ORIGINAL =', hashOf(p));
} else {
  test("Original's shader text is byte for byte what was recorded", async () => {
    const tod = await import('../src/timeofday.js');
    const { ART, PAPER_STYLE, TIME_NAME } = tod;
    const { KIT } = await import('../src/styles.js');
    assert.equal(tod.STYLE, undefined, 'no watercolour knob at all (removed 2026-12-05)');
    assert.equal(ART, null, 'no cartoon knob set');
    assert.equal(PAPER_STYLE, null, 'no low-poly knob set');
    assert.equal(TIME_NAME, 'day');
    assert.equal(KIT, null, "Original's kit: none");
    const p = await pieces();
    const h = hashOf(p);
    assert.equal(h, ORIGINAL, `Original's shader text changed (${Object.keys(p).length} pieces). On purpose? Run node tests/original-shader.test.mjs --dump and record the new hash. If not, a style line leaked into Original.`);
  });

  // The mushroom field's coloured ground (terrain.js tripTerrainVariant; the owner: "none of the grey ground"): a program
  // of its own on the tiles by a field only, built on Original's text; Original's own (above) has none of it.
  test("the mushroom field's ground is its own program, Original's text untouched", async () => {
    const THREE = await import('three');
    const { pickQuality } = await import('../src/quality.js');
    const quality = pickQuality(new URLSearchParams('q=high'), { touch: false });
    const { makeTerrainMaterial, tripTerrainVariant, GROUND_LAYERS } = await import('../src/world/terrain.js');
    const textures = Object.fromEntries(GROUND_LAYERS.map((l) => [l.name, { col: new THREE.Texture(), nrm: new THREE.Texture() }]));
    const base = makeTerrainMaterial(textures, { capabilities: { getMaxAnisotropy: () => 8 } }, quality);
    const run = (m) => {
      const lib = THREE.ShaderLib.standard;
      const shader = { vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader, uniforms: THREE.UniformsUtils.clone(lib.uniforms), defines: {} };
      m.onBeforeCompile(shader, null);
      return shader;
    };
    const a = run(base);
    const b = run(tripTerrainVariant(base));
    assert.ok(!a.fragmentShader.includes('vTrip') && !a.vertexShader.includes('aTrip'), "Original's ground has no trip in it");
    assert.ok(b.vertexShader.includes('attribute float aTrip') && b.fragmentShader.includes('owTrip'), 'the variant colours the field');
    assert.equal(b.fragmentShader.split('diffuseColor.rgb *= col;').length, 2, 'patched once, at the one place the ground colour is applied');
    assert.notEqual(tripTerrainVariant(base).customProgramCacheKey(), base.customProgramCacheKey());
    assert.deepEqual(tripTerrainVariant(base).defines, base.defines);
  });

  // After a three.js upgrade (CLAUDE.md: "after a three.js upgrade read the console first"): every patch finds its
  // target in three's own text, so none silently stops matching. The ones node can run are run; the rest (trees.js,
  // groundcover.js, ... import what node cannot load) are read from the source: each `replace('#include <x>'`
  // names a chunk three still has, included by one of its programs.
  test("every shader patch finds its target in three's chunks", async () => {
    const THREE = await import('three');
    const { readFileSync, readdirSync } = await import('node:fs');
    const { join } = await import('node:path');
    const { spawnSync } = await import('node:child_process');
    await pieces();
    assert.deepEqual(warnings, [], 'installShaderPatches warned');
    const C = THREE.ShaderChunk;
    assert.match(C.lights_fragment_begin, /owFade/, 'the shadow fade patch is in');
    assert.match(C.lights_fragment_begin, /#define getIndirectLightRadiance[^\n]*\n[\s\S]*#if defined\( RE_IndirectSpecular \)[\s\S]*\n#undef getIndirectLightRadiance\n/, "r188's ambient / hemisphere radiance is off (r187's light)");
    assert.ok(C.normal_fragment_begin.includes('#ifdef FLAT_SHADED'), "the low-poly flat shading patch's target");
    // the headlight's spot loop patch: its own process, installShaderPatches runs once
    const code = `const T = await import('three'); const { pickQuality } = await import('./src/quality.js'); const env = await import('./src/world/env.js');
      const w = []; console.warn = (...a) => w.push(a.join(' ')); env.installShaderPatches(pickQuality(new URLSearchParams('q=high'), { touch: false }), { headlight: true });
      console.log(JSON.stringify({ w, spot: T.ShaderChunk.lights_fragment_begin.includes('if ( directLight.visible ) RE_Direct( directLight,') }));`;
    const r = spawnSync(process.execPath, ['--input-type=module', '-e', code], { cwd: join(import.meta.dirname, '..'), encoding: 'utf8' });
    const out = JSON.parse(r.stdout.trim().split('\n').pop());
    assert.deepEqual(out.w, [], 'installShaderPatches warned with the headlight');
    assert.ok(out.spot, 'the headlight spot patch is in');
    // trees.js's leaf lighting: its regex against three's Lambert chunk
    const trees = readFileSync(join(import.meta.dirname, '../src/world/trees.js'), 'utf8');
    const m = trees.match(/lights_lambert_pars_fragment\)\.replace\(\s*\/(.+)\/,\s*\n/);
    assert.ok(m, "trees.js's leaf lighting regex");
    assert.match(C.lights_lambert_pars_fragment, new RegExp(m[1]), "the leaf lighting patch's target");
    // every '#include <x>' a patch replaces
    const lib = Object.values(THREE.ShaderLib).map((s) => s.vertexShader + s.fragmentShader).join('\n');
    const files = readdirSync(join(import.meta.dirname, '../src'), { recursive: true }).filter((f) => f.endsWith('.js'));
    const seen = new Set();
    for (const f of files) {
      for (const [, name] of readFileSync(join(import.meta.dirname, '../src', f), 'utf8').matchAll(/\.replace\(\s*['"`]#include <(\w+)>/g)) {
        seen.add(name);
        assert.ok(typeof C[name] === 'string', `${f}: chunk <${name}> is gone from three`);
        assert.ok(lib.includes(`#include <${name}>`), `${f}: no three program includes <${name}>`);
      }
    }
    assert.ok(seen.size >= 15, `found the patches (${[...seen].join(', ')})`);
  });
}

