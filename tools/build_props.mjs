// Turn Poly Haven photoscans (CC0) into the compact prop set the game loads:
//
//   node tools/build_props.mjs <dir of downloaded models> public/assets/props
//
// <dir>/<asset id>/<asset id>.gltf (+ .bin and textures/), exactly as Poly Haven's glTF
// download lays them out. For every mesh listed in PROPS this welds and simplifies the
// scan to a game-sized triangle budget, recentres it on its base, and writes
//   props.json            quantised geometry, base64 (int16 positions, int8 normals, uint16 uvs)
//   <material>_col.webp   albedo
//   <material>_nrm.webp   normal x,y (OpenGL) in R,G and roughness in B
//   <material>_cut.webp   a plant's albedo with its cut-out as alpha (CUTS below; loaded instead of _col under
//                         styles.js LOOK2: _col stays as it is for ?look=0 and the other art styles)
// The cut-out is NOT in Poly Haven's glTF download: it is a map of its own, the "Alpha" one, fetched by hand to
// <dir>/<id>/textures/<id>_alpha_1k.png from https://dl.polyhaven.org/file/ph-assets/Models/png/1k/<id>/<id>_alpha_1k.png
//   node tools/build_props.mjs <dir> public/assets/props --cuts     writes only the _cut files (+ <id>_diff_1k.jpg)
// The format is JSON + images on purpose: every static host serves those.

import fs from 'node:fs';
import path from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { weld, simplify, dedup } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';

const [src, out, only] = process.argv.slice(2);
if (!src || !out) throw new Error('usage: node tools/build_props.mjs <models dir> <out dir>');

// asset -> texture size, and per node: output name, triangle budget
const PROPS = {
  fern_02: { tex: 1024, nodes: { fern_02_a: ['fern_a', 600], fern_02_b: ['fern_b', 1100], fern_02_c: ['fern_c', 1000], fern_02_d: ['fern_d', 600] } },
  grass_medium_01: {
    tex: 1024,
    nodes: {
      grass_medium_01_tall_a_LOD0: ['grass_a', 260], grass_medium_01_tall_b_LOD0: ['grass_b', 260], grass_medium_01_tall_c_LOD0: ['grass_c', 260],
      grass_medium_01_small_a_LOD0: ['grass_d', 320], grass_medium_01_mid_b_LOD0: ['grass_e', 420],
    },
  },
  rock_moss_set_01: { tex: 1024, nodes: { rock_moss_set_01_rock01: ['rock_a', 1400], rock_moss_set_01_rock03: ['rock_b', 1000], rock_moss_set_01_rock05: ['rock_c', 1400] } },
  rock_moss_set_02: { tex: 1024, nodes: { rock_moss_set_02_rock08: ['rock_d', 800], rock_moss_set_02_rock10: ['rock_e', 1000], rock_moss_set_02_rock12: ['rock_f', 1000] } },
  tree_stump_01: { tex: 1024, nodes: { tree_stump_01: ['stump_a', 2600] } },
  tree_stump_02: { tex: 1024, nodes: { tree_stump_02: ['stump_b', 2600] } },
  dead_tree_trunk: { tex: 1024, nodes: { dead_tree_trunk: ['log_a', 2400] } },
  dry_branches_medium_01: { tex: 512, nodes: { dry_branches_medium_01_a: ['branch_a', 700], dry_branches_medium_01_b: ['branch_b', 600], dry_branches_medium_01_c: ['branch_c', 600] } },
  pine_roots: { tex: 1024, nodes: { pine_roots_a: ['roots_a', 2600] } },
};

// Plants whose photo is cut out by a separate Alpha map. `premultiplied`: that photo fades to black with its alpha
// (grass_medium_01: its seed heads came out black), which is undone first.
const CUTS = { fern_02: { premultiplied: false }, grass_medium_01: { premultiplied: true } };

/**
 * <id>_cut.webp: the photo with its Alpha map (16 bit: divided by 257, not cut to its low byte) as alpha. The colour under
 * and around the cut-out is the nearest leaf's, bled outward through a pyramid, so no mip and no edge mixes in what lay
 * behind the leaf (black, or red scan streaks), whatever the browser does to colour under zero alpha at the very edge.
 */
async function buildCut(id, size) {
  const file = (s) => path.join(src, id, 'textures', `${id}_${s}`);
  const rgb = await sharp(file('diff_1k.jpg')).resize(size, size).removeAlpha().raw().toBuffer();
  const a16 = await sharp(file('alpha_1k.png')).resize(size, size).toColourspace('grey16').raw({ depth: 'ushort' }).toBuffer();
  const A = new Uint16Array(a16.buffer, a16.byteOffset, a16.length / 2);
  if (A.length !== size * size) throw new Error(`${id}: the alpha map is not one channel`);
  // level 0: colour x weight, weight (1 where the leaf is solid); each next level sums four of the one before
  const levels = [{ n: size, d: new Float32Array(size * size * 4) }];
  for (let i = 0; i < A.length; i++) {
    const a = A[i] / 65535;
    const t = Math.max(0, Math.min(1, (a - 0.3) / 0.6));
    const w = t * t * (3 - 2 * t);
    for (let k = 0; k < 3; k++) levels[0].d[i * 4 + k] = Math.min(255, rgb[i * 3 + k] / (CUTS[id].premultiplied ? Math.max(a, 0.3) : 1)) * w;
    levels[0].d[i * 4 + 3] = w;
  }
  while (levels.at(-1).n > 1) {
    const { n, d } = levels.at(-1);
    const h = n / 2;
    const e = new Float32Array(h * h * 4);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) for (let k = 0; k < 4; k++) e[((y >> 1) * h + (x >> 1)) * 4 + k] += d[(y * n + x) * 4 + k];
    levels.push({ n: h, d: e });
  }
  // and back up: where a texel has no weight of its own it takes the coarser level's colour (smoothly between its texels)
  let up = null;
  for (let l = levels.length - 1; l >= 0; l--) {
    const { n, d } = levels[l];
    const c = new Float32Array(n * n * 3);
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const i = y * n + x;
        const w = Math.min(1, d[i * 4 + 3]);
        for (let k = 0; k < 3; k++) {
          let from = 0;
          if (up) {
            const h = n / 2;
            const fx = Math.max(0, Math.min(h - 1, x / 2 - 0.25));
            const fy = Math.max(0, Math.min(h - 1, y / 2 - 0.25));
            const x0 = Math.floor(fx);
            const y0 = Math.floor(fy);
            const x1 = Math.min(h - 1, x0 + 1);
            const y1 = Math.min(h - 1, y0 + 1);
            const at = (px, py) => up[(py * h + px) * 3 + k];
            from = (at(x0, y0) * (1 - fx + x0) + at(x1, y0) * (fx - x0)) * (1 - fy + y0) + (at(x0, y1) * (1 - fx + x0) + at(x1, y1) * (fx - x0)) * (fy - y0);
          }
          c[i * 3 + k] = w > 0 ? (d[i * 4 + k] / d[i * 4 + 3]) * w + from * (1 - w) : from;
        }
      }
    }
    up = c;
  }
  const px = Buffer.alloc(size * size * 4);
  for (let i = 0; i < A.length; i++) {
    for (let k = 0; k < 3; k++) px[i * 4 + k] = Math.round(up[i * 3 + k]);
    px[i * 4 + 3] = Math.round(A[i] / 257);
  }
  // (alphaQuality 70 is half the file of 90: the edge is cut at a threshold, 40-odd levels are plenty)
  // exact: the colour under zero alpha is kept (libwebp drops it otherwise, and the mips would mix that in)
  await sharp(px, { raw: { width: size, height: size, channels: 4 } }).webp({ quality: 84, alphaQuality: 70, effort: 6, exact: true }).toFile(path.join(out, `${id}_cut.webp`));
}

const b64 = (typed) => Buffer.from(typed.buffer, typed.byteOffset, typed.byteLength).toString('base64');
if (only === '--cuts') {
  for (const id of Object.keys(CUTS)) {
    await buildCut(id, PROPS[id].tex);
    console.log(`${id}_cut.webp`, (fs.statSync(path.join(out, `${id}_cut.webp`)).size / 1024).toFixed(0), 'KB');
  }
  process.exit(0);
}
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
await MeshoptSimplifier.ready;
fs.mkdirSync(out, { recursive: true });
const manifest = { materials: {}, meshes: {} };

// each mesh is processed in its own document so it can be simplified to its own budget
for (const [id, spec] of Object.entries(PROPS)) {
  const dir = path.join(src, id);
  for (const [nodeName, [name, budget]] of Object.entries(spec.nodes)) {
    const doc = await io.read(path.join(dir, `${id}.gltf`));
    const root = doc.getRoot();
    for (const node of root.listNodes()) if (node.getMesh() && node.getName() !== nodeName) node.dispose();
    await doc.transform(dedup(), weld());
    const node = root.listNodes().find((n) => n.getName() === nodeName);
    const prim = node.getMesh().listPrimitives()[0];
    const before = prim.getIndices().getCount() / 3;
    if (before > budget * 1.15) await doc.transform(simplify({ simplifier: MeshoptSimplifier, ratio: budget / before, error: 0.08, lockBorder: false }));
    const pos = prim.getAttribute('POSITION').getArray();
    const nrm = prim.getAttribute('NORMAL').getArray();
    const uv = prim.getAttribute('TEXCOORD_0').getArray();
    const idx = prim.getIndices().getArray();
    const n = pos.length / 3;
    const sc = node.getScale();

    // recentre: x/z on the bounding-box centre, y on the lowest point
    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < pos.length; i++) {
      const v = pos[i] * sc[i % 3];
      min[i % 3] = Math.min(min[i % 3], v);
      max[i % 3] = Math.max(max[i % 3], v);
    }
    const centre = [(min[0] + max[0]) / 2, min[1], (min[2] + max[2]) / 2];
    const half = Math.max(max[0] - centre[0], max[1] - centre[1], max[2] - centre[2], centre[2] - min[2], centre[0] - min[0]);
    const P = new Int16Array(n * 3);
    const N = new Int8Array(n * 3);
    const U = new Uint16Array(n * 2);
    for (let i = 0; i < n * 3; i++) {
      P[i] = Math.round(((pos[i] * sc[i % 3] - centre[i % 3]) / half) * 32767);
      N[i] = Math.round(Math.max(-1, Math.min(1, nrm[i])) * 127);
    }
    for (let i = 0; i < n; i++) {
      // glTF v runs down the image; three's default textures run up
      U[i * 2] = Math.round(Math.max(0, Math.min(1, uv[i * 2])) * 65535);
      U[i * 2 + 1] = Math.round(Math.max(0, Math.min(1, 1 - uv[i * 2 + 1])) * 65535);
    }
    const I = n > 65535 ? Uint32Array.from(idx) : Uint16Array.from(idx);
    const material = prim.getMaterial().getName();
    manifest.meshes[name] = {
      material,
      scale: +half.toFixed(5), // metres per 32767 position units
      size: max.map((v, i) => +(v - min[i]).toFixed(3)),
      verts: n,
      tris: I.length / 3,
      index32: n > 65535,
      position: b64(P),
      normal: b64(N),
      uv: b64(U),
      index: b64(I),
    };
    console.log(name.padEnd(10), `${before} -> ${I.length / 3} tris, ${n} verts, ${max.map((v, i) => (v - min[i]).toFixed(2)).join(' x ')} m`);

    if (!manifest.materials[material]) {
      const mat = prim.getMaterial();
      const file = (t) => path.join(dir, t.getURI());
      const size = spec.tex;
      await sharp(file(mat.getBaseColorTexture())).resize(size, size).webp({ quality: 84 }).toFile(path.join(out, `${material}_col.webp`));
      // pack normal.xy + roughness (G of the ARM / roughness map) into one image
      const nor = await sharp(file(mat.getNormalTexture())).resize(size, size).removeAlpha().raw().toBuffer();
      const arm = await sharp(file(mat.getMetallicRoughnessTexture())).resize(size, size).removeAlpha().toColourspace('srgb').raw().toBuffer({ resolveWithObject: true });
      const ch = arm.info.channels;
      const packed = Buffer.alloc(size * size * 3);
      for (let i = 0; i < size * size; i++) {
        packed[i * 3] = nor[i * 3];
        packed[i * 3 + 1] = nor[i * 3 + 1];
        packed[i * 3 + 2] = arm.data[i * ch + (ch >= 3 ? 1 : 0)];
      }
      await sharp(packed, { raw: { width: size, height: size, channels: 3 } }).webp({ quality: 88 }).toFile(path.join(out, `${material}_nrm.webp`));
      manifest.materials[material] = { col: `${material}_col.webp`, nrm: `${material}_nrm.webp` };
      if (CUTS[material]) {
        await buildCut(material, size);
        manifest.materials[material].cut = `${material}_cut.webp`;
      }
    }
  }
}

fs.writeFileSync(path.join(out, 'props.json'), JSON.stringify(manifest));
const kb = (f) => (fs.statSync(path.join(out, f)).size / 1024).toFixed(0);
console.log(`props.json ${kb('props.json')} KB;`, fs.readdirSync(out).filter((f) => f.endsWith('.webp')).map((f) => `${f} ${kb(f)} KB`).join(', '));
