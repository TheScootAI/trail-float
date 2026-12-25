// The forest: deterministic tree placement in world cells + three levels of detail.
//   LOD0  full ez-tree mesh (every branch)            - close to the rider
//   LOD1  trunk / main limbs + every other leaf card  - mid distance, still shadow casting
//   LOD2  camera-facing impostor baked from the mesh  - everything out to the fog
// LOD1 dithers out while the impostor dithers in, so there is no visible pop.

import * as THREE from 'three';
import { sideTreesIn, sideBoulders, sideEdgeSolids, sceneClear } from './sidetrailplan.js';
import { woodAt, tutorialFieldCover, hillBare, hillTreesIn, groundHeight, nearestTrail, trailX, trailDX, biome, treeDensity, waterAt, cabinDistance, signDistance, landmarkDistance, dirtDistance, pumpCircuitAt, sectionTreesIn, TRAIL_HALF_WIDTH } from './land.js';
import { skillDistance } from './skillplan.js';
import { brushZone, brushStrength, inBrush, BRUSH_EDGE, BRUSH_WIDTH } from './brushplan.js';
import { inSlow, rockDistance } from './slowplan.js';
import { burnAt } from './burnplan.js';
import { vistaTreesIn } from './vistaplan.js';
import { tripZone, treeLook } from './tripplan.js';
import { hash2i, makeRng, clamp, smoothstep, CellCache, deepestOverlap, ShadeView, crowded } from '../util.js';
import { shared, COLORS, SUN_INTENSITY, HEMI_INTENSITY, shadowPlan } from './env.js';
import { SWAY_GLSL, LEAF_LIGHT_GLSL, LOD_FADE_GLSL, UNPREMULTIPLY_GLSL, BUSH_GLOW, CONIFER, IMP_CUT, IMP_FULL, COVER_GLSL, samples, leafGlow, plantHue, armTreeArrays, regrowTreeArrays, treeArraysFreed } from './trees.js';
import { ART } from '../timeofday.js';
import { LOOK2 } from '../styles.js';
import { kit } from '../gpu/kit.js';
import { treeLod } from '../quality.js';

const CELL = 32;
const TILE_W = 256;
const TILE_H = 512;
const ATLAS_COLS = 8;
const IMP_STRIDE = 6; // x, y, z, scale, prototype index, tint

const _nt = { s: 0, d: 0 };
// Culling margin: buffers are rebuilt once the camera has turned CULL_TURN or moved
// CULL_MOVE metres since the last rebuild (see Forest.update).
const CULL_TURN = (6 * Math.PI) / 180;
const CULL_SLACK = (0.5 * Math.PI) / 180; // float error and wind
const FOV_TO_TURN = Math.PI / 180; // a degree of extra field of view counts as a degree of turn: the wide axis grows faster than the vertical one
const CULL_TURN_SIN = Math.sin(CULL_TURN);
const CULL_MOVE = 1.5;

// A brush run's rows of bushes (see Forest._brushRun), nearest the tread first. `edge`: metres from
// the centre line to where its leaves begin (the stem stands back by the crown's reach); `step`: m of
// trail parameter between one and the next (every other row starts half a step on); `keep`: the
// share kept; `scale` of the `brush` prototype (1.4 m tall: 0.88 to 1.02 is 1.23 to 1.43 m, chest
// high; the rows behind stand a little taller, so what is beyond is hidden too).
const BRUSH_ROWS = [
  { edge: BRUSH_EDGE, step: 0.9, keep: 1, scale: [0.88, 1.02], jitter: 0.2 },
  { edge: 1.8, step: 1.2, keep: 1, scale: [0.92, 1.1], jitter: 0.35 },
  { edge: 3.0, step: 1.7, keep: 0.95, scale: [0.95, 1.2], jitter: 0.6 },
  { edge: 4.6, step: 2.2, keep: 0.85, scale: [1.0, 1.3], jitter: 0.8 },
  { edge: 6.0, step: 2.6, keep: 0.7, scale: [1.0, 1.35], jitter: 0.8 },
];
// Low: as thick at the tread (the wall is the point), sparser behind it
const BRUSH_ROWS_LOW = [
  { ...BRUSH_ROWS[0], step: 1.0 },
  { ...BRUSH_ROWS[1], step: 1.5 },
  { ...BRUSH_ROWS[2], step: 2.4, keep: 0.85 },
  { ...BRUSH_ROWS[3], step: 3.2, keep: 0.7 },
];

// The forest is thinned away from the trail (the owner: "Could loosen the tree spacing away from the
// trail as well if it would help"; then "I think you could do a few less trees as well to help with
// performace"): this thinning keeps every tree within THIN[0][0] m of the tread (CROWD and OVERHANG
// below take some nearer ones); from there the share kept falls
// smoothly to THIN[1][1] at THIN[1][0] m and to THIN[2][1] at THIN[2][0] m and beyond.
// Seen from the trail the far forest is impostors behind the near trunks; each one there is a
// card of alpha-tested overdraw (a fifth of the screen in a meadow) and, at a low sun, a shadow
// caster. Which trees go is a hash of where they stand, so it is the same on every load, and a
// curve that keeps less keeps a subset of the trees a curve that keeps more does.
// ?thin=0 keeps every tree, ?thin=1 the first pass's curve (78% at 45 m, 60% from 90 m), the default
// (2) this one. (docs/features/graphics-pass.md: what each saves, the views it was checked from.)
const THIN_CURVES = {
  1: [
    [22, 1],
    [45, 0.78],
    [90, 0.6],
  ],
  2: [
    [22, 1],
    [40, 0.7],
    [80, 0.48],
  ],
};
export const THIN_DEFAULT = 2;
const WOOD_NEAR = 0.62; // a wood of this ride's own (land.js woodAt): the share of its trees that stand within 30 m of the tread (High's own share of a forest's); all of them from 60 m
function thinKeep(THIN, d) {
  if (d <= THIN[0][0]) return 1;
  for (let i = 1; i < THIN.length; i++) {
    if (d < THIN[i][0]) {
      const [d0, k0] = THIN[i - 1];
      const [d1, k1] = THIN[i];
      const u = (d - d0) / (d1 - d0);
      return k0 + (k1 - k0) * u * u * (3 - 2 * u);
    }
  }
  return THIN[THIN.length - 1][1];
}

// Crowding (the owner, off the trail in a thick stretch: "I went off the trail and see all these trees
// close together and foliage.  This is where i think we could save triangles by thinning these areas
// out?"): a tree goes if a tree of its own layer (canopy, or the understory's bushes and saplings)
// with a higher priority (a hash of where it stands) stands nearer than `k` (bushes `ku`) times their
// mean crown radius (util.js crowded). Each cell's candidates are judged against its own and its eight
// neighbours' (Forest._candidates, cached), so a tree is kept or not whichever cell is built first,
// and a kept tree is exactly where it was. Within `guard[0]` m of the dirt nothing is crowded out; the
// rule comes in by a hash across to `guard[1]`. ?crowd=0 turns it off, ?crowd=0.55 sets `k` (`ku` twice it). (docs/features/graphics-pass.md, "Third pass")
const CROWD = { k: 0.7, ku: 1.4, guard: [6, 10] };
// Branches over the trail (the owner: "there are a bit too many branches that grow over the trail and
// block the vision.  It is good here and there but there are too many."): a tree whose leaves below
// `h` m reach (`spread` of their furthest) more than `edge` m past the tread's edge (0.8: over the
// centre line) stands only in one stretch of trail in `1 / share` (`stretch` m of trail each, a
// hash): an overhang here and there, in runs. Bushes (below the view) and charred trees (no leaves)
// are not counted. ?overhang=0 keeps every one, as before; ?ohtune=h,spread,edge to try others.
const OVERHANG = { h: 4.5, spread: 0.8, edge: 0.8, stretch: 60, share: 0.2 };

function pick(rng, list) {
  let total = 0;
  for (let i = 0; i < list.length; i += 2) total += list[i + 1];
  let r = rng() * total;
  for (let i = 0; i < list.length; i += 2) {
    r -= list[i + 1];
    if (r <= 0) return list[i];
  }
  return list[0];
}

/** Run a generator to its end: its return value. */
function runAll(gen) {
  for (;;) {
    const r = gen.next();
    if (r.done) return r.value;
  }
}

export class Forest {
  constructor(scene, renderer, protos, quality) {
    this.protos = protos;
    this.q = quality;
    this.kind = 'tree'; // crash cause reported by the physics
    this.thin = THIN_CURVES[quality.thin ?? THIN_DEFAULT] || null; // thinned away from the trail (THIN_CURVES; null: every tree)
    this.crowd = quality.crowd === 0 ? null : { ...CROWD, ...(quality.crowd > 0 ? { k: quality.crowd, ku: quality.crowd * 2 } : {}) }; // crowded trees thinned (CROWD; null: off)
    this.overhang = quality.overhang === 0 ? null : { ...OVERHANG, ...quality.overhangTune }; // fewer branches over the trail (OVERHANG; null: every one)
    this.cands = new CellCache((cx, cz) => this._candidates(cx, cz), 600, 200); // (each cell's trees before the crowding)
    this.cells = new CellCache((cx, cz) => this._genCell(cx, cz), 2600, 600);
    this.byName = Object.fromEntries(protos.map((p, i) => [p.name, i]));
    this.group = new THREE.Group();
    this.group.name = 'forest';
    scene.add(this.group);
    this.frustum = new THREE.Frustum();
    this._pm = new THREE.Matrix4();
    this._sphere = new THREE.Sphere();
    this._near = []; // scratch: cells close enough to hold real meshes this frame
    // the camera (position, orientation, field of view) the buffers were last built for
    this.cullPos = new THREE.Vector3(NaN, 0, 0);
    this.cullQuat = new THREE.Quaternion();
    this.cullFov = 0;
    this.stats = { lod0: 0, lod1: 0, imp: 0, shadow: 0, shadowFull: 0 };
    this.sun = shadowPlan(quality);
    this.shade = new ShadeView(this.sun); // where this camera can see real shadows
    this._ring = [];

    this.alt = null; // a mushroom trip's prototypes, while one is near (setAlt; tripplan.js treeLook)
    this.tripTurn = false; // the launch look turns to paper on a trip (Original only: main.js); giants in every style
    protos.forEach((p) => this._setup(p));
    armTreeArrays(protos); // (memwins: each grown prototype's arrays go on their first upload, the bake's or the first frame's)
    Object.assign(this, runAll(this._bakeImpostors(renderer, protos, TILE_W, TILE_H))); // atlas, tileInfo (whole: the launch prototypes bake behind the loading screen)
    Object.assign(this, this._makeImpostorMesh(this.atlas, this.tileInfo, protos, quality.capImp, 'impostors'));
  }

  /** Every cell again (a ride's own wood came or went: land.js setWood). */
  redo() {
    this.cands.clear();
    this.cells.clear();
    this.cullPos.x = NaN;
  }

  /** A prototype's instanced meshes: two levels of detail and the shadow casters (in `group`). */
  _setup(p) {
    const quality = this.q;
    // levels of detail (quality.js treeLod: small plants hand over sooner, but since the owner's "they need to come
    // in further out" no nearer than FAR's floors; docs/features/pop-in.md "Drawing in"). The full mesh dithers into
    // the mid LOD across band0 (a hard swap of a near tree's leaves was the biggest single pop the meter found), the
    // mid LOD into the impostor across bandImp. band0 ends CULL_MOVE inside lod0, so the full meshes (13k to 22k
    // triangles each) are held no further out than lod0: the cost is the mid LOD drawn across the band.
    // (the brush prototype's too: handing it over sooner, 0.75 of this, quadrupled the pop-in through a brush run on Low)
    Object.assign(p, treeLod(quality, p.height, CULL_MOVE)); // lod0, fade0, band0, lod1 (impostor fully in by here), bandImp
    p.uniforms0.uFade.value.set(p.fade0 - p.band0, p.fade0);
    p.uniforms.uFadeIn.value.set(p.fade0 - p.band0, p.fade0);
    p.uniforms.uFade.value.set(p.lod1 - p.bandImp, p.lod1);
    p.uniforms.uShadowCap.value.set(this.sun.cap * 0.7, this.sun.cap);
    const instanced = (geometry, material, cap) => {
      const m = new THREE.InstancedMesh(geometry, material, cap);
      m.count = 0;
      m.frustumCulled = false;
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.group.add(m);
      return m;
    };
    // The meshes you see: two levels of detail holding only the trees in view. They
    // do not cast shadows themselves.
    p.meshes = [0, 1].map((lod) => {
      const cap = lod === 0 ? quality.cap0 : quality.cap1;
      const bark = instanced(p.bark[lod], lod === 0 ? p.barkMat0 : p.barkMat, cap);
      const leaves = instanced(p.leaves[lod], lod === 0 ? p.leafMat0 : p.leafMat, cap);
      leaves.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
      leaves.instanceColor.setUsage(THREE.DynamicDrawUsage);
      leaves.instanceMatrix = bark.instanceMatrix; // one buffer, uploaded once, for both
      bark.receiveShadow = leaves.receiveShadow = true;
      return { bark, leaves, cap, n: 0, green: 0, later: [] }; // (green, later: a burnt forest's charred trees, _instance)
    });
    // What the sun sees: every tree whose shadow can reach the shadowed disc round the
    // camera, in view or not (see update), as thinned foliage on the mid-LOD trunk. It has no instances in the
    // colour pass (count 0 skips the draw); onBeforeShadow switches it on.
    {
      const cap = quality.cap0 + quality.cap1;
      const bark = instanced(p.shadowBark, p.barkMat, cap);
      const leaves = instanced(p.shadowLeaves, p.leafMat, cap);
      leaves.instanceMatrix = bark.instanceMatrix;
      bark.customDepthMaterial = p.barkDepth;
      leaves.customDepthMaterial = p.leafDepth;
      const sm = { bark, leaves, cap, n: 0, green: 0, later: [] };
      for (const m of [bark, leaves]) {
        m.castShadow = true;
        m.onBeforeShadow = () => (m.count = m === leaves ? sm.green : sm.n); // (charred trees, last in the buffer, have no leaves)
        m.onAfterShadow = () => (m.count = 0);
      }
      p.shadow = sm;
    }
  }

  // --- impostor atlas ---------------------------------------------------------------
  /**
   * Bake `protos` into an atlas of TILE_W x TILE_H tiles (a trip's prototypes: smaller ones). A generator: the first
   * next() makes the target, each later one bakes one tile (the renderer's state restored after each, so a trip's
   * can be sliced over frames: setAlt), the last returns { atlas, tileInfo }.
   */
  *_bakeImpostors(renderer, protos, TILE_W, TILE_H) {
    if (kit.on && !kit.impostors) return { atlas: { texture: null, dispose() {} }, tileInfo: [...protos, ...protos].map(() => ({ w: 1, h: 1, u0: 0, v0: 0, du: 1, dv: 1 })) }; // (not ported yet: src/gpu/impostors.js)
    const rows = Math.ceil(protos.length / ATLAS_COLS);
    // and a row of half-size tiles below them: each prototype charred (a burnt forest, burnplan.js), bark only
    const rt = new THREE.WebGLRenderTarget(TILE_W * ATLAS_COLS, TILE_H * rows + (TILE_H / 2) * Math.ceil(protos.length / (ATLAS_COLS * 2)), {
      type: THREE.UnsignedByteType,
      colorSpace: THREE.SRGBColorSpace,
      generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: true,
    });
    rt.texture.anisotropy = 2;
    // LOOK2: each tile is drawn at twice its size with four samples a pixel, on nothing (0, 0, 0, 0), and scaled down into the
    // atlas. So the atlas and every mip of it hold how much of a texel the tree covers and its colour times that: a trunk's
    // tip thinner than a texel fades out instead of breaking into dashes, and rgb / a is the tree's own colour at every
    // size, with no background in it (a far tree had a rim of the old clear colour). The big tile goes when the bake is done.
    const big = LOOK2 ? new THREE.WebGLRenderTarget(TILE_W * 2, TILE_H * 2, { type: THREE.UnsignedByteType, colorSpace: THREE.SRGBColorSpace, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, samples: 4 }) : null; // (no mips: three's WebGL 2 backend makes them before the samples are resolved, so they hold the tile before)
    const copy = LOOK2 ? new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ map: big.texture, transparent: true, blending: THREE.NoBlending, depthTest: false, depthWrite: false, fog: false, toneMapped: false })) : null;
    const copyScene = new THREE.Scene();
    const copyCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 2);
    copyCam.position.z = 1;
    if (LOOK2) copyScene.add(copy);
    /** Draw the bake scene into the atlas's tile at (x, y). */
    const draw = (scene, cam, x, y, w, h) => {
      if (LOOK2) {
        // twice the tile exactly, so each texel is the mean of four; `copy` shows that part of the big target
        // (gpu/: a target's rows count from the top, its viewport too: gpu/impostors.js)
        big.viewport.set(0, 0, w * 2, h * 2);
        renderer.setRenderTarget(big);
        renderer.setClearColor(0x000000, 0);
        renderer.autoClear = true; // (not clear(): three's WebGL 2 backend keeps the last target's scissor in it)
        renderer.render(scene, cam);
        renderer.autoClear = false;
        const uv = copy.geometry.attributes.uv;
        for (let i = 0; i < 4; i++) uv.setXY(i, copy.geometry.attributes.position.getX(i) > 0 ? (w * 2) / big.width : 0, copy.geometry.attributes.position.getY(i) > 0 !== kit.on ? (h * 2) / big.height : 0);
        uv.needsUpdate = true;
      }
      rt.viewport.set(x, y, w, h);
      rt.scissor.copy(rt.viewport);
      rt.scissorTest = true;
      renderer.setRenderTarget(rt);
      renderer.render(LOOK2 ? copyScene : scene, LOOK2 ? copyCam : cam);
    };
    const prevClear = new THREE.Color();
    let prevTarget, prevAlpha, prevAuto;
    const begin = () => {
      prevTarget = renderer.getRenderTarget();
      renderer.getClearColor(prevClear);
      prevAlpha = renderer.getClearAlpha();
      prevAuto = renderer.autoClear;
      renderer.autoClear = false;
    };
    const end = () => {
      rt.scissorTest = false;
      rt.viewport.set(0, 0, rt.width, rt.height);
      renderer.setRenderTarget(prevTarget);
      renderer.setClearColor(prevClear, prevAlpha);
      renderer.autoClear = prevAuto;
    };
    begin();
    renderer.setRenderTarget(rt);
    // clear to a dark foliage colour with zero alpha so mip-mapped edges don't fringe
    renderer.setClearColor(LOOK2 ? 0x000000 : new THREE.Color(0.05, 0.075, 0.03), 0);
    renderer.clear();
    end();
    yield;

    const cam = new THREE.OrthographicCamera();
    const bakeScene = new THREE.Scene();
    if (protos[0].paper) {
      const key = new THREE.DirectionalLight(0xffffff, 1.9);
      key.position.set(-0.5, 0.8, 0.6);
      bakeScene.add(key, new THREE.AmbientLight(0xffffff, 2.1));
    }
    const tileInfo = [];
    const all = [...protos, ...protos.map((p) => ({ ...p, charred: true }))];
    for (let i = 0; i < all.length; i++) {
      const p = all[i];
      begin();
      const w = Math.max(p.crownRadius * 2.15, p.trunkRadius * 4);
      const h = p.height * 1.04;
      if (p.charred) {
        // (its mid LOD's bark, as the trees nearer than the impostors show it; charcoal as trees.js draws it)
        const char = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.042, 0.038, 0.034) });
        const a = new THREE.Mesh(p.bark[1], char);
        bakeScene.add(a);
        Object.assign(cam, { left: -w / 2, right: w / 2, bottom: -h * 0.01, top: h * 0.99, near: 0.1, far: 200 });
        cam.position.set(0, 0, 100);
        cam.lookAt(0, 0, 0);
        cam.updateProjectionMatrix();
        cam.updateMatrixWorld();
        const j = i - protos.length;
        const tw = TILE_W / 2;
        const th = TILE_H / 2;
        const x = (j % (ATLAS_COLS * 2)) * tw;
        const y = rows * TILE_H + Math.floor(j / (ATLAS_COLS * 2)) * th;
        draw(bakeScene, cam, x + 1, y + 1, tw - 2, th - 2);
        bakeScene.remove(a);
        char.dispose();
        tileInfo.push({ w, h, u0: (x + 1) / rt.width, v0: (y + 1) / rt.height, du: (tw - 2) / rt.width, dv: (th - 2) / rt.height });
        end();
        yield;
        continue;
      }
      // (a paper tree, lowpoly.js: its facets baked as lit from up and to the left, so a far tree is still folded)
      const leafMat = p.paper ? new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: p.flat !== false, fog: false }) : new THREE.MeshBasicMaterial({ map: p.leafMat.map, alphaTest: LOOK2 && p.kind === 'conifer' ? CONIFER.cut : 0.35, side: THREE.DoubleSide, vertexColors: true, ...(LOOK2 && (p.kind === 'bush' || p.kind === 'conifer') ? { color: p.leafTint } : {}) }); // (LOOK2: a bush or a conifer keeps its colour when it becomes a billboard)
      if (kit.on && !p.paper) kit.bakeLeaf(leafMat);
      else if (!p.paper) leafMat.onBeforeCompile = (s) => {
        s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
${UNPREMULTIPLY_GLSL}`);
      };
      // (the cartoon look's bark is red-brown, trees.js: the atlas takes about the colour the mesh's shader gives it)
      const barkMat = p.toon ? new THREE.MeshBasicMaterial({ vertexColors: true }) : p.paper ? leafMat.clone() : new THREE.MeshBasicMaterial({ map: p.barkMat.map, color: ART && p.kind !== 'aspen' ? new THREE.Color().setRGB(ART.bark.color[0] * 4.5, ART.bark.color[1] * 4.5, ART.bark.color[2] * 4.5) : 0xb8b4ae });
      const a = new THREE.Mesh(p.bark[0], barkMat);
      const b = new THREE.Mesh(p.leaves[0], leafMat);
      bakeScene.add(a, b);
      cam.left = -w / 2;
      cam.right = w / 2;
      cam.bottom = -h * 0.01;
      cam.top = h * 0.99;
      cam.near = 0.1;
      cam.far = 200;
      cam.position.set(0, 0, 100);
      cam.lookAt(0, 0, 0);
      cam.updateProjectionMatrix();
      cam.updateMatrixWorld();
      const tx = i % ATLAS_COLS;
      const ty = Math.floor(i / ATLAS_COLS);
      draw(bakeScene, cam, tx * TILE_W + 2, ty * TILE_H + 2, TILE_W - 4, TILE_H - 4);
      bakeScene.remove(a, b);
      leafMat.dispose();
      barkMat.dispose();
      tileInfo.push({ w, h, u0: (tx * TILE_W + 2) / rt.width, v0: (ty * TILE_H + 2) / rt.height, du: (TILE_W - 4) / rt.width, dv: (TILE_H - 4) / rt.height });
      end();
      if (i < all.length - 1) yield;
    }
    if (LOOK2) {
      big.dispose();
      copy.geometry.dispose();
      copy.material.dispose();
    }
    return { atlas: rt, tileInfo };
  }

  /** The impostor billboards of `protos` from their atlas: { impMesh, impData, impBuffer, impCap } (added to the group). */
  _makeImpostorMesh(atlas, tileInfo, protos, cap, name) {
    const geo = new THREE.InstancedBufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0]), 3));
    geo.setIndex([0, 1, 2, 0, 2, 3]);
    const impData = new Float32Array(cap * IMP_STRIDE);
    const impBuffer = new THREE.InstancedInterleavedBuffer(impData, IMP_STRIDE);
    impBuffer.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('iPos', new THREE.InterleavedBufferAttribute(impBuffer, 4, 0));
    geo.setAttribute('iData', new THREE.InterleavedBufferAttribute(impBuffer, 2, 4));
    geo.instanceCount = 0;

    const n = tileInfo.length; // every prototype, then every prototype charred
    const tiles = [];
    const sizes = [];
    tileInfo.forEach((t, i) => {
      const p = protos[i % protos.length];
      tiles.push(new THREE.Vector4(t.u0, t.v0, t.du, t.dv));
      sizes.push(new THREE.Vector4(t.w, t.h, p.lod1 - p.bandImp, (p.kind === 'conifer' ? 0.3 : 0.5) + (LOOK2 && p.kind === 'bush' && !p.paper ? 1 : 0))); // (LOOK2: + 1, a bush)
    });
    // The impostor is lit, shaded and fogged with the same shared GLSL as the meshes it
    // replaces (fog chunks from env.js, leaf lighting / sway / LOD fade from trees.js).
    const mat = kit.on ? kit.impostorMaterial(atlas.texture, tiles, sizes, treeLod(this.q, 1, CULL_MOVE).bandImp) : new THREE.ShaderMaterial({
      fog: true,
      alphaToCoverage: LOOK2 && this.q.msaa > 0,
      uniforms: {
        ...(LOOK2 ? { uSamples: samples } : {}),
        ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
        tAtlas: { value: atlas.texture },
        uTiles: { value: tiles },
        uSizes: { value: sizes },
        uTime: shared.uTime,
        uWind: shared.uWind,
        uBand: { value: treeLod(this.q, 1, CULL_MOVE).bandImp }, // (one width for every prototype)
        uSunColor: { value: COLORS.sun.clone().multiplyScalar(SUN_INTENSITY) },
        uSkyColor: { value: COLORS.hemiSky.clone().multiplyScalar(HEMI_INTENSITY) },
        uGroundColor: { value: COLORS.hemiGround.clone().multiplyScalar(HEMI_INTENSITY) },
      },
      vertexShader: /* glsl */ `
        attribute vec4 iPos;   // xyz, scale
        attribute vec2 iData;  // prototype index, tint
        uniform vec4 uTiles[${n}]; // atlas rect: u0, v0, du, dv
        uniform vec4 uSizes[${n}]; // width, height, fade-in start, crown centre (0..1)
        uniform float uTime;
        uniform vec4 uWind;
        uniform float uBand;
        varying vec2 vUv;
        varying vec2 vQuad;
        varying vec3 vRight;
        varying vec3 vToCam;
        varying float vFade;
        varying ${LOOK2 ? 'vec3' : 'float'} vTint;
        varying float vCy;${LOOK2 ? '\n        varying float vGlow;\n        varying float vUp;' : ''}
        #include <fog_pars_vertex>
        ${SWAY_GLSL}
        ${LOD_FADE_GLSL}
        void main() {
          int idx = int(iData.x + 0.5);
          vec4 tile = uTiles[idx];
          vec4 size = uSizes[idx];
          vec3 base = iPos.xyz;
          vec3 toCam = cameraPosition - base;
          toCam.y = 0.0;
          toCam = normalize(toCam);
          vec3 right = vec3(toCam.z, 0.0, -toCam.x);
          float w = size.x * iPos.w;
          float h = size.y * iPos.w;
          vec3 local = owSway(right * (position.x * w) + vec3(0.0, position.y * h - h * 0.01, 0.0), base, h);
          vUv = tile.xy + vec2(position.x + 0.5, position.y) * tile.zw;
          vQuad = vec2(position.x * 2.0, position.y);
          vRight = right;
          vToCam = toCam;
          vFade = 1.0 - owLodFade(base, vec2(size.z, size.z + uBand));
          ${LOOK2 ? `float bush = step(1.0, size.w); // (packed: sizes, and the plant's hue in the prototype index)
          float off = (iData.x - float(idx)) * 1.25 * mix(0.3, 0.4, bush);
          vTint = vec3(1.05 + off, 1.0, 1.0 - off) * iData.y;
          vCy = size.w - bush;
          vGlow = bush > 0.5 ? ${BUSH_GLOW.toFixed(3)} : vCy < 0.4 ? ${CONIFER.glow.toFixed(3)} : 1.0; // (a conifer's crown is centred low)
          vUp = mix(position.y, 0.5 + 0.5 * position.y, bush); // (a bush is all crown: no dark skirt down to its foot, as its mesh has none)` : `vTint = iData.y;
          vCy = size.w;`}
          vec4 mvPosition = viewMatrix * vec4(base + local, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D tAtlas;
        uniform vec3 uSunColor;
        uniform vec3 uSkyColor;
        uniform vec3 uGroundColor;
        varying vec2 vUv;
        varying vec2 vQuad;
        varying vec3 vRight;
        varying vec3 vToCam;
        varying float vFade;
        varying ${LOOK2 ? 'vec3' : 'float'} vTint;
        varying float vCy;${LOOK2 ? '\n        varying float vGlow;\n        varying float vUp;' : ''}
        #include <common>
        #include <fog_pars_fragment>${LOOK2 ? COVER_GLSL : ''}
        ${LOOK2 ? leafGlow(LEAF_LIGHT_GLSL, 'vGlow') : LEAF_LIGHT_GLSL}
        void main() {
          vec4 tex = texture2D(tAtlas, vUv);
          ${LOOK2 ? `// the atlas holds coverage: it goes to the samples as it is (alpha to coverage), or is cut at half where there are none
          float cover = min(tex.a * ${(1 / IMP_FULL).toFixed(3)}, 1.0) * owCover(0.0, vFade);
          if (cover < (uSamples < 1.5 ? ${IMP_CUT[0].toFixed(2)} : ${IMP_CUT[1].toFixed(2)})) discard;
          tex.rgb /= max(tex.a, 0.02);` : `if (tex.a < 0.42) discard;
          // complementary to the mesh's dither (see LOD_FADE_GLSL)
          if (1.0 - owHash(gl_FragCoord.xy) > vFade * 1.02) discard;`}
          // rounded crown normal reconstructed from the billboard
          vec3 n = normalize(vRight * vQuad.x * 0.9 + vec3(0.0, (vQuad.y - vCy) * 1.3 + 0.25, 0.0) + vToCam * 0.75);
          vec3 viewDir = normalize(cameraPosition - vWPos);
          vec3 leaf = owLeafLight(dot(n, OW_SUN), dot(-viewDir, OW_SUN));
          // canopy self shadowing: lit tops, shaded skirts, plus the shared dapple
          float dapple = owCanopyShade(vWPos);
          float shade = mix(dapple * 0.5, 0.55 + 0.45 * dapple, smoothstep(0.25, 0.85, ${LOOK2 ? 'vUp' : 'vQuad.y'}));
          vec3 hemi = mix(uGroundColor, uSkyColor, n.y * 0.5 + 0.5) * mix(0.55, 1.0, ${LOOK2 ? 'vUp' : 'vQuad.y'});
          gl_FragColor = vec4(tex.rgb * vTint * RECIPROCAL_PI * (hemi + uSunColor * leaf * shade), ${LOOK2 ? 'cover' : '1.0'});
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
        }`,
    });
    const mesh = new THREE.Mesh(geo, mat);
    if (LOOK2) {
      if (kit.on) mat.alphaToCoverage = this.q.msaa > 0;
      else mesh.onBeforeRender = (r) => (samples.value = r.getRenderTarget()?.samples ?? 0);
    }
    mesh.frustumCulled = false;
    mesh.name = name;
    this.group.add(mesh);
    return { impMesh: mesh, impData, impBuffer, impCap: cap };
  }

  // --- placement ----------------------------------------------------------------------
  /**
   * A cell's canopy trees and understory as drawn from its random numbers, every rule but the
   * crowding applied (that needs the neighbours' lists: _genCell). No ground heights yet.
   */
  _candidates(cx, cz) {
    const rng = makeRng(hash2i(cx, cz, 911));
    const trees = [];
    const x0 = cx * CELL;
    const z0 = cz * CELL;
    const B = this.byName;
    const OH = this.overhang;

    const tryPlace = (x, z, understory) => {
      if (tutorialFieldCover(x, z, 0) !== 0) return; // nothing grows on the tutorial's field (land.js setTutorialField; 0 in every other ride)
      if (inBrush(x, z)) return; // a brush run's field is all bushes (_brushRun): the trees stand back beyond it
      if (waterAt(x, z) < 2.5 || cabinDistance(x, z) < 8) return; // not in the water, on the beach, or through a cabin
      if (landmarkDistance(x, z) < 1.5) return; // nor through a landmark or on its pad
      if (skillDistance(x, z) < (understory ? 2 : 1.2)) return; // nor on a skills feature, or in the lanes on and off it (world/skillplan.js); a bush's crown reaches further than a trunk
      if (pumpCircuitAt(x, z, 4)) return; // nor in a pump track's circuit: its infield is clear to ride across
      if (rockDistance(x, z) < (understory ? 1.2 : 2)) return; // nor through a boulder (slowplan.js) ...
      if (!understory && inSlow(x, z)) return; // ... and no tree in a boulder garden, on a split's island or in a ford's riffle
      const dens = treeDensity(x, z);
      const wood = woodAt(x, z); // (tall pines, on every preset, not thinned away from the trail: a wall; 0 in every ride but the ring world's)
      const b = wood > 0 ? Math.min(biome(x, z), -0.3) : biome(x, z);
      nearestTrail(x, z, _nt);
      const ts = _nt.s;
      const ad = dirtDistance(x, z, _nt); // from the nearest tread (the trail's or a pump circuit's); 0 on a berm
      let name;
      if (understory) {
        // shrubs + saplings; they also fringe the clearings (a grand hill's open hillside: a few bushes, no saplings)
        const bare = hillBare(x, z);
        if (rng() > (0.25 + dens * 0.5) * (1 - 0.75 * bare)) return;
        name = bare > 0.3 ? pick(rng, ['bushA', 3, 'bushB', 3, 'bushC', 2]) : b < -0.1 ? pick(rng, ['bushA', 3, 'bushB', 3, 'bushC', 2, 'pineD', 4]) : b < 0.3 ? pick(rng, ['bushA', 3, 'bushB', 3, 'bushC', 3, 'pineD', 2, 'aspenC', 1]) : pick(rng, ['bushA', 2, 'bushB', 3, 'bushC', 3, 'aspenC', 4]);
      } else {
        if (rng() > Math.max(dens * this.q.treeDensity, wood * (WOOD_NEAR + (1 - WOOD_NEAR) * smoothstep(30, 60, ad)))) return;
        if (b < -0.12) name = pick(rng, ['pineA', 4, 'pineB', 4, 'pineC', 3, 'ashB', 0.4]);
        else if (b < 0.28) name = pick(rng, ['pineA', 1.5, 'pineB', 2, 'pineC', 2, 'oakA', 2, 'oakB', 2, 'ashA', 2, 'ashB', 1.5, 'aspenB', 1]);
        else name = pick(rng, ['aspenA', 5, 'aspenB', 5, 'aspenC', 2, 'oakB', 1, 'pineC', 0.6]);
      }
      const pi = B[name];
      const p = this.protos[pi];
      const scale = 0.78 + rng() * 0.5;
      const clear = TRAIL_HALF_WIDTH + (p.kind === 'bush' ? 0.5 + p.crownRadius * scale * 0.55 : 0.55 + p.trunkRadius * scale * 1.6);
      if (ad < clear) return;
      if (ad < 5 && signDistance(x, z) < (p.kind === 'bush' ? 1.6 + p.crownRadius * scale * 0.6 : 2.4)) return; // nor on a warning sign, or crowding its face
      const rot = rng() * Math.PI * 2;
      const tint = 0.8 + rng() * 0.4;
      const hue = rng();
      // thinner away from the trail (after every draw from rng, so the trees that stay are the same trees)
      if (this.thin && wood < 0.5 && ad > this.thin[0][0] && hash2i(Math.floor(x * 16), Math.floor(z * 16), 6113) / 4294967296 > thinKeep(this.thin, ad)) return;
      // a burnt forest (burnplan.js): the undergrowth is gone, the trees stand charred (by a hash of where they stand, after every draw from rng)
      let burnt = false;
      const burn = burnAt(x, z);
      if (burn > 0) {
        const u = hash2i(Math.floor(x * 16), Math.floor(z * 16), 7717) / 4294967296;
        if (understory && u < burn) return;
        burnt = !understory && u < smoothstep(0.1, 0.8, burn);
      }
      // leaves low over the tread only in a stretch here and there (OVERHANG; also after every draw from rng; a charred tree has none)
      if (OH && p.kind !== 'bush' && !burnt) {
        const lr = p.lowReach;
        const reach = lr[Math.min(lr.length - 1, Math.floor(((OH.h + 0.12 * scale) / scale) * 2))] * scale * OH.spread;
        if (reach > ad - TRAIL_HALF_WIDTH + OH.edge && hash2i(Math.floor(ts / OH.stretch), 0, 4421) / 4294967296 >= OH.share) return;
      }
      // for the crowding (_genCell): crown radius, layer, priority, and whether the rule applies here (a hash across the guard band)
      const C = this.crowd;
      const hc = (n) => hash2i(Math.floor(x * 16), Math.floor(z * 16), n) / 4294967296;
      const may = C && !burnt ? ad >= C.guard[1] || (ad > C.guard[0] && hc(6121) < smoothstep(C.guard[0], C.guard[1], ad)) : false;
      trees.push({ x, z, rot, scale, pi, tint, hue, burnt, r: p.crownRadius * scale, layer: understory ? 1 : 0, prio: C ? hc(6151) : 0, may });
    };

    const G1 = 6; // canopy trees: jittered 6x6 grid
    for (let j = 0; j < G1; j++) for (let i = 0; i < G1; i++) tryPlace(x0 + ((i + 0.15 + rng() * 0.7) / G1) * CELL, z0 + ((j + 0.15 + rng() * 0.7) / G1) * CELL, false);
    const G2 = 5; // understory
    for (let j = 0; j < G2; j++) for (let i = 0; i < G2; i++) tryPlace(x0 + ((i + rng()) / G2) * CELL, z0 + ((j + rng()) / G2) * CELL, true);
    return trees;
  }

  _genCell(cx, cz) {
    const x0 = cx * CELL;
    const z0 = cz * CELL;
    const B = this.byName;
    const own = this.cands.get(cx, cz);
    let trees = own;
    if (this.crowd) {
      // crowded trees go (CROWD): judged against this cell's candidates and its neighbours', never their results
      const lists = [];
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) lists.push(i || j ? this.cands.get(cx + i, cz + j) : own);
      trees = own.filter((t) => !t.may || !crowded(t, lists, t.layer ? this.crowd.ku : this.crowd.k));
    }
    trees = trees.map((t) => ({ x: t.x, y: groundHeight(t.x, t.z) - 0.12 * t.scale, z: t.z, rot: t.rot, scale: t.scale, pi: t.pi, tint: t.tint, hue: t.hue, burnt: t.burnt }));
    this._brushRun(x0, z0, trees);
    // a grand hill's handful of trees near its crest (land.js hillTreesIn: placed there, the hillside is otherwise bare)
    for (const tr of hillTreesIn(x0, z0, x0 + CELL, z0 + CELL)) {
      const name = tr.u < 0.45 ? 'pineA' : tr.u < 0.8 ? 'pineB' : 'oakA';
      trees.push({ x: tr.x, y: groundHeight(tr.x, tr.z) - 0.12 * tr.scale, z: tr.z, rot: tr.u * 40, scale: tr.scale, pi: B[name], tint: 0.85 + 0.3 * tr.u, hue: tr.u });
    }
    // a vista's tall pines just uphill of the first leg down, framing the valley (vistaplan.js; kept off pads and signs like any tree)
    for (const tr of vistaTreesIn(x0, z0, x0 + CELL, z0 + CELL)) {
      if (landmarkDistance(tr.x, tr.z) < 6 || signDistance(tr.x, tr.z) < 2.5) continue;
      const name = tr.u < 0.4 ? 'pineA' : 'pineB';
      trees.push({ x: tr.x, y: groundHeight(tr.x, tr.z) - 0.12 * tr.scale, z: tr.z, rot: tr.u * 40, scale: tr.scale, pi: B[name], tint: 0.85 + 0.3 * tr.u, hue: tr.u });
    }
    // an editor section's own trees (land.js setSection decides where they may stand; none outside its zone, so every other cell is as it was)
    const placed = sectionTreesIn(x0 - 4, z0 - 4, x0 + CELL + 4, z0 + CELL + 4);
    if (placed.length) trees = trees.filter((t) => !placed.some((q) => Math.hypot(t.x - q.x, t.z - q.z) < q.r + 1.2 * t.scale)); // (a forest tree whose trunk would stand in a placed one's goes: dropped, never moved)
    for (const tr of placed) {
      if (tr.x < x0 || tr.x >= x0 + CELL || tr.z < z0 || tr.z >= z0 + CELL) continue;
      const pi = B[tr.name];
      if (pi === undefined) continue;
      trees.push({ x: tr.x, y: groundHeight(tr.x, tr.z) - (this.protos[pi].kind === 'bush' ? 0.08 : 0.12) * tr.scale, z: tr.z, rot: tr.yaw, scale: tr.scale, pi, tint: 0.9 + 0.2 * tr.u, hue: 0.5 });
    }
    // a destination's clearing (sidetrailplan.js sideScene) is open: a forest tree standing in it goes (dropped, never moved; Infinity away from all)
    if (sceneClear(x0 + CELL / 2, z0 + CELL / 2) < CELL) trees = trees.filter((t) => sceneClear(t.x, t.z) > 0.5);
    // the trees and bushes lining a side trail (sidetrailplan.js "the edges": none away from one, so every other cell is as it was);
    // a forest tree standing in one of them, or in one of its boulders or logs, goes (dropped, never moved)
    const edge = sideTreesIn(x0 - 4, z0 - 4, x0 + CELL + 4, z0 + CELL + 4);
    if (edge.length) {
      const solid = [...sideBoulders(z0 - 4, z0 + CELL + 4), ...sideEdgeSolids(z0 - 4, z0 + CELL + 4)];
      trees = trees.filter((t) => !edge.some((q) => Math.hypot(t.x - q.x, t.z - q.z) < (q.r ?? q.reach * 0.5) + 1.0 * t.scale) && !solid.some((q) => Math.hypot(t.x - q.x, t.z - q.z) < q.r + 0.6 * t.scale));
      for (const tr of edge) {
        if (tr.x < x0 || tr.x >= x0 + CELL || tr.z < z0 || tr.z >= z0 + CELL) continue;
        const pi = B[tr.name];
        if (pi === undefined) continue;
        trees.push({ x: tr.x, y: groundHeight(tr.x, tr.z) - (this.protos[pi].kind === 'bush' ? 0.08 : 0.12) * tr.scale, z: tr.z, rot: tr.yaw, scale: tr.scale, pi, tint: tr.tint, hue: tr.tint - 0.85 });
      }
    }

    const n = trees.length;
    const cell = {
      n,
      cx: x0 + CELL / 2,
      cz: z0 + CELL / 2,
      cy: 0,
      mats: new Float32Array(n * 16),
      cols: new Float32Array(n * 3),
      imp: new Float32Array(n * IMP_STRIDE),
      pi: new Uint8Array(n),
      burnt: null, // 1 for a charred tree (bark only, drawn after the living ones: update)
      xs: new Float32Array(n),
      zs: new Float32Array(n),
      solids: null, // trunks as [x, z, r] triples; shrubs are soft
      alt: null, // a mushroom trip (tripplan.js treeLook): 1 + the tree's index among the trip's prototypes (setAlt), 0 as launched
    };
    // a mushroom trip: each tree's look by where it stands (after every other rule: pi, its solid and every number above stay the tree's own)
    if (n && tripZone(z0 + CELL / 2, CELL)) {
      const NP = this.protos.length;
      for (let i = 0; i < n; i++) {
        const t = trees[i];
        const p = this.protos[t.pi];
        const look = treeLook(t.x, t.z, p, t.scale, dirtDistance(t.x, t.z, nearestTrail(t.x, t.z, _nt)), this.tripTurn, !!t.burnt);
        if (look) (cell.alt || (cell.alt = new Uint8Array(n)))[i] = 1 + (look === 2 && this.tripTurn ? NP : 0) + t.pi; // (the trip's set: paper trees, then giants; giants only when the look does not turn)
      }
    }
    const solids = [];
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const v = new THREE.Vector3();
    const sc = new THREE.Vector3();
    const c = new THREE.Color();
    let ySum = 0;
    cell.ytop = -Infinity; // the highest treetop: how far up-sun this cell's shadows can reach
    trees.forEach((t, i) => {
      // slight random lean
      e.set((t.hue - 0.5) * 0.08, t.rot, (t.tint - 1) * 0.12);
      q.setFromEuler(e);
      m.compose(v.set(t.x, t.y, t.z), q, sc.setScalar(t.scale));
      m.toArray(cell.mats, i * 16);
      const p = this.protos[t.pi];
      // per-tree foliage colour variation (yellower / bluer / darker)
      c.copy(p.leafTint).multiplyScalar(t.tint);
      if (LOOK2) {
        const [r, b] = plantHue(t.hue, p.kind === 'bush');
        c.r *= r;
        c.b *= b;
      } else {
        c.r *= 0.9 + t.hue * 0.3;
        c.b *= 0.85 + (1 - t.hue) * 0.3;
      }
      c.toArray(cell.cols, i * 3);
      cell.imp.set([t.x, t.y, t.z, t.scale, t.burnt ? this.protos.length + t.pi : LOOK2 ? t.pi + (clamp(t.hue, 0, 1) - 0.5) * 0.8 : t.pi, LOOK2 ? t.tint : t.tint * (0.9 + t.hue * 0.2)], i * IMP_STRIDE); // (a charred tree's impostor: its prototype's burnt tile)
      cell.pi[i] = t.pi;
      if (t.burnt) (cell.burnt || (cell.burnt = new Uint8Array(n)))[i] = 1;
      cell.xs[i] = t.x;
      cell.zs[i] = t.z;
      if (p.kind !== 'bush') solids.push(t.x, t.z, p.trunkRadius * t.scale);
      ySum += t.y;
      cell.ytop = Math.max(cell.ytop, t.y + p.height * t.scale);
    });
    cell.cy = n ? ySum / n : groundHeight(cell.cx, cell.cz);
    cell.solids = new Float32Array(solids);
    return cell;
  }

  /**
   * A brush run (world/brushplan.js) through this cell: rows of chest-high bushes either side of the
   * tread, the inner one a wall whose leaves begin BRUSH_EDGE from the centre line. Laid on a grid of
   * the trail parameter (not the cell's random numbers), so a bush is where it is whichever cell asks.
   * They are the forest's own bush prototypes, scaled down: the same sway, push, levels of detail,
   * impostors and shadows as every other bush, and soft (no trunk in `solids`).
   */
  _brushRun(x0, z0, trees) {
    const zone = brushZone(z0 + CELL / 2, CELL / 2 + BRUSH_WIDTH + 2);
    if (!zone) return;
    const B = this.byName;
    const rows = this.q.treeDensity < 0.55 ? BRUSH_ROWS_LOW : BRUSH_ROWS;
    for (let r = 0; r < rows.length; r++) {
      const row = rows[r];
      const pi = B.brush;
      const p = this.protos[pi];
      const reach = p.crownRadius * 0.55; // how far in from its stem a bush's leaves come (as the clear rule above)
      const k0 = Math.ceil((Math.max(zone.ra, z0 - BRUSH_WIDTH - 2) - 0) / row.step);
      const k1 = Math.floor(Math.min(zone.rb, z0 + CELL + BRUSH_WIDTH + 2) / row.step);
      for (let k = k0; k <= k1; k++) {
        for (const side of [-1, 1]) {
          const h = (n) => hash2i(k * 8 + r * 2 + (side > 0 ? 1 : 0), n, 70117) / 4294967296;
          const s = (k + 0.5 * (r % 2) + (h(1) - 0.5) * 0.6) * row.step;
          const w = brushStrength(s);
          if (w <= 0 || h(2) > w * row.keep) continue; // (thinning in over the ramps at each end)
          const scale = row.scale[0] + h(3) * (row.scale[1] - row.scale[0]);
          const sc = scale * (0.65 + 0.35 * w);
          const d = side * (row.edge + reach * sc + (h(4) - 0.3) * row.jitter);
          const dx = trailDX(s);
          const inv = 1 / Math.sqrt(1 + dx * dx);
          const x = trailX(s) + inv * d;
          const z = s - dx * inv * d;
          if (x < x0 || x >= x0 + CELL || z < z0 || z >= z0 + CELL) continue;
          // (inside a bend the centre line can come nearer than it is at s: never on the tread)
          if (Math.abs(nearestTrail(x, z, _nt).d) < BRUSH_EDGE - 0.3 + reach * sc * 0.5) continue;
          trees.push({ x, y: groundHeight(x, z) - 0.08 * sc, z, rot: h(5) * Math.PI * 2, scale: sc, pi, tint: 0.72 + h(6) * 0.5, hue: h(7) });
        }
      }
    }
  }

  /** The charred trees (burnplan.js, held back by _instance) go after the living ones: the leaves draw only the first `green`, the bark all, charcoal from uBurnFrom (trees.js). */
  _charred(lm) {
    lm.green = lm.n;
    const L = lm.later;
    for (let k = 0; k < L.length; k += 2) this._copy(lm, L[k], L[k + 1]);
  }

  /** Copy tree i of a cell into the next free instance slot of an LOD mesh pair. */
  /**
   * Has the camera turned (any axis, roll included), zoomed or travelled past the culling
   * margin since the buffers were built? If so (or if `force`: they are being rebuilt for
   * another reason) remember the new view, which the rebuild must use, and say yes.
   */
  _viewMoved(camera, force) {
    const turned = camera.quaternion.angleTo(this.cullQuat) + Math.abs(camera.fov - this.cullFov) * FOV_TO_TURN;
    if (!force && turned < CULL_TURN - CULL_SLACK && camera.position.distanceToSquared(this.cullPos) < CULL_MOVE * CULL_MOVE) return false;
    this.cullPos.copy(camera.position);
    this.cullQuat.copy(camera.quaternion);
    this.cullFov = camera.fov;
    return true;
  }

  _instance(lm, cell, i) {
    if (cell.burnt && cell.burnt[i]) lm.later.push(cell, i); // (a charred tree: after the living ones, _charred)
    else this._copy(lm, cell, i);
  }

  _copy(lm, cell, i) {
    if (lm.n >= lm.cap) return;
    const mats = lm.bark.instanceMatrix.array;
    const o = lm.n * 16;
    const src = i * 16;
    for (let k = 0; k < 16; k++) mats[o + k] = cell.mats[src + k];
    if (lm.leaves.instanceColor && lm.alt) {
      // (a trip's paper tree or giant: white prototypes, the tree's own tint and hue)
      const cols = lm.leaves.instanceColor.array;
      cols[lm.n * 3] = cols[lm.n * 3 + 1] = cols[lm.n * 3 + 2] = cell.imp[i * IMP_STRIDE + 5];
    } else if (lm.leaves.instanceColor) {
      const cols = lm.leaves.instanceColor.array;
      cols[lm.n * 3] = cell.cols[i * 3];
      cols[lm.n * 3 + 1] = cell.cols[i * 3 + 1];
      cols[lm.n * 3 + 2] = cell.cols[i * 3 + 2];
    }
    lm.n++;
  }

  /**
   * Keep the instance buffers right for the camera. Far cells go to the impostor buffer
   * wholesale if they are in view; trees in near cells are bucketed one by one.
   *
   * Everything is culled and bucketed with a margin (CULL_TURN, CULL_MOVE), so the
   * buffers stay valid, and nothing is rebuilt or uploaded, until the camera has turned
   * or travelled that far: a handful of rebuilds a second instead of one every frame.
   * @param force rebuild now and generate every missing cell (loading, screenshots)
   */
  update(camera, force = false) {
    if (!this._viewMoved(camera, force)) return;
    let budget = force ? Infinity : 4; // far cells to grow per rebuild: a new row is 20 of them

    const q = this.q;
    const px = camera.position.x;
    const pz = camera.position.z;
    this._pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this._pm);
    this.cells.tick++;
    this.cands.tick++;
    const far = q.treeRange;
    const protos = this.protos;
    const alt = this.alt; // a mushroom trip's prototypes (setAlt), or null: its trees are drawn as launched
    const all = alt ? alt.every : protos;
    for (const p of all) for (const lm of [p.meshes[0], p.meshes[1], p.shadow]) lm.n = lm.later.length = 0;
    let ni = 0;
    let na = 0;
    const imp = this.impData;
    const impCap = this.impCap;
    // a tree's impostor: into the launch atlas's buffer, or a trip tree's into the trip's (its index there; charred: past them)
    const impOne = (cell, i) => {
      const o = i * IMP_STRIDE;
      const a = alt && cell.alt ? cell.alt[i] : 0;
      if (!a) {
        if (ni >= impCap) return;
        for (let k = 0; k < IMP_STRIDE; k++) imp[ni * IMP_STRIDE + k] = cell.imp[o + k];
        ni++;
        return;
      }
      if (na >= alt.impCap) return;
      const d = alt.impData;
      for (let k = 0; k < IMP_STRIDE; k++) d[na * IMP_STRIDE + k] = cell.imp[o + k];
      d[na * IMP_STRIDE + 4] = a - 1 + (cell.burnt && cell.burnt[i] ? alt.protos.length : 0);
      na++;
    };
    const protoOf = (cell, i) => (alt && cell.alt && cell.alt[i] ? alt.protos[cell.alt[i] - 1] : protos[cell.pi[i]]);
    const nearLimit = q.lod1 + CULL_MOVE + CELL * 0.75;
    const sphere = this._sphere;
    const near = this._near;
    near.length = 0;
    // Shadow casters: the trees whose shadow can fall where this camera can see real shadows
    // (util.js ShadeView: out to sun.fade[1], plus the room the camera has before the next rebuild), on the lowest ground
    // round it. A caster entering or leaving the set there changes nothing on screen. At a low sun
    // that reaches far up-sun, so the cells out there are looked at tree by tree too (ring).
    const sun = this.sun;
    const shade = this.shade.look(camera, CULL_TURN, CULL_MOVE);
    const reach = shade.reach;
    let low = groundHeight(px, pz);
    for (let k = 0; k < (sun.half ? 16 : 8); k++) {
      const r = k < 8 ? reach : reach * 0.5;
      const x = px + Math.cos(k * 0.785) * r;
      const z = pz + Math.sin(k * 0.785) * r;
      if (shade.sees(x, z)) low = Math.min(low, groundHeight(x, z));
    }
    low -= 1;
    const ring = this._ring;
    ring.length = 0;
    for (let cz = Math.floor((pz - far) / CELL); cz <= Math.floor((pz + far) / CELL); cz++) {
      for (let cx = Math.floor((px - far) / CELL); cx <= Math.floor((px + far) / CELL); cx++) {
        const ccx = cx * CELL + CELL / 2;
        const ccz = cz * CELL + CELL / 2;
        const dc = Math.hypot(ccx - px, ccz - pz);
        if (dc > far + CELL * 0.7) continue;
        let cell = this.cells.peek(cx, cz);
        if (!cell) {
          // near cells are needed now; distant ones can wait a rebuild or two
          if (dc > nearLimit && budget-- <= 0) {
            this.cullPos.x = NaN; // not finished: come back next frame
            continue;
          }
          cell = this.cells.get(cx, cz);
        }
        if (cell.n === 0) continue;
        if (dc <= nearLimit) {
          near.push(cell);
          continue;
        }
        if (dc - CELL * 0.71 < sun.cap && shade.casts(ccx, ccz, cell.ytop - low, CELL * 0.71 + 8)) ring.push(cell);
        sphere.center.set(ccx, cell.cy + 12, ccz);
        sphere.radius = 44 + CULL_MOVE + dc * CULL_TURN_SIN;
        if (!this.frustum.intersectsSphere(sphere) || ni + cell.n > impCap) continue;
        if (alt && cell.alt) {
          for (let i = 0; i < cell.n; i++) impOne(cell, i);
          continue;
        }
        imp.set(cell.imp, ni * IMP_STRIDE);
        ni += cell.n;
      }
    }

    let shadowFull = 0;
    const caster = (cell, i, p, d) => {
      if (d >= sun.cap) return;
      const o = i * IMP_STRIDE;
      const scale = cell.imp[o + 3];
      if (!shade.casts(cell.xs[i], cell.zs[i], cell.imp[o + 1] + p.height * scale - low, p.crownRadius * scale, p.height * scale)) return;
      if (p.shadow.n >= p.shadow.cap) shadowFull++;
      else this._instance(p.shadow, cell, i);
    };
    for (const cell of ring) {
      for (let i = 0; i < cell.n; i++) caster(cell, i, protoOf(cell, i), Math.hypot(cell.xs[i] - px, cell.zs[i] - pz));
    }

    // Near ring: trees in view go to their level of detail (both of the two they are crossing
    // between, across a fade band) and to the shadow casters if their shadow can reach.
    for (const cell of near) {
      for (let i = 0; i < cell.n; i++) {
        const p = protoOf(cell, i);
        const d = Math.hypot(cell.xs[i] - px, cell.zs[i] - pz);
        const o = i * IMP_STRIDE;
        const scale = cell.imp[o + 3];
        sphere.center.set(cell.xs[i], cell.imp[o + 1] + p.height * 0.5 * scale, cell.zs[i]);
        sphere.radius = Math.max(p.height * 0.5, p.crownRadius) * scale * 1.15 + CULL_MOVE + d * CULL_TURN_SIN; // room for wind sway and for the camera until the next rebuild
        const visible = this.frustum.intersectsSphere(sphere);
        // the shaders cross-fade mesh and impostor by true distance; both must be present across the band, plus the margin
        if (visible && d < p.lod1 + CULL_MOVE) {
          if (d < p.fade0 + CULL_MOVE) this._instance(p.meshes[0], cell, i);
          if (d > p.fade0 - p.band0 - CULL_MOVE) this._instance(p.meshes[1], cell, i);
        }
        caster(cell, i, p, d);
        if (visible && d > p.lod1 - p.bandImp - CULL_MOVE) impOne(cell, i);
      }
    }

    const stats = this.stats;
    stats.lod0 = stats.lod1 = stats.shadow = 0;
    stats.shadowFull = shadowFull; // casters dropped because a buffer was full: that is pop
    const upload = (a, count) => {
      a.clearUpdateRanges();
      a.addUpdateRange(0, count * a.itemSize);
      a.needsUpdate = true;
    };
    for (const p of all) {
      for (const lm of [p.meshes[0], p.meshes[1], p.shadow]) this._charred(lm);
      for (let l = 0; l < 2; l++) {
        const lm = p.meshes[l];
        lm.bark.count = lm.n;
        lm.leaves.count = lm.green;
        lm.bark.visible = lm.n > 0;
        lm.leaves.visible = lm.green > 0;
        (l === 0 ? p.barkMat0 : p.barkMat).userData.burnFrom.value = lm.green;
        if (lm.n) upload(lm.bark.instanceMatrix, lm.n);
        if (lm.green) upload(lm.leaves.instanceColor, lm.green);
        if (l === 0) stats.lod0 += lm.n;
        else stats.lod1 += lm.n;
      }
      const sm = p.shadow;
      stats.shadow += sm.n;
      sm.bark.visible = sm.n > 0;
      sm.leaves.visible = sm.green > 0;
      if (sm.n) upload(sm.bark.instanceMatrix, sm.n);
    }
    this.impMesh.geometry.instanceCount = ni;
    this.impBuffer.clearUpdateRanges();
    this.impBuffer.addUpdateRange(0, ni * IMP_STRIDE);
    this.impBuffer.needsUpdate = true;
    if (alt) {
      alt.impMesh.geometry.instanceCount = na;
      alt.impBuffer.clearUpdateRanges();
      alt.impBuffer.addUpdateRange(0, na * IMP_STRIDE);
      alt.impBuffer.needsUpdate = true;
    }
    stats.imp = ni + na;
    stats.trip = na;
  }

  // --- a mushroom trip's prototypes (tripplan.js treeLook; docs/features/mushroom-trip.md "The look") ----------------
  /**
   * Build the trip's set: `protos` (paper trees then giants in Original, giants only in the other styles; trees.js
   * buildPaperPrototype) get their meshes and a small atlas of their own. A generator, one slice a step (main.js runs
   * it over idle frames from TRIP_LEAD before a trip, or whole behind the loading screen); done, the cells' trip trees
   * draw with it at the next rebuild. Until then they draw as launched (none is in view by then: the lead is far
   * beyond treeRange).
   */
  *buildAlt(renderer, protos) {
    if (this.alt) return;
    const group = new THREE.Group();
    group.name = 'forest-trip';
    const keep = this.group;
    this.group = group; // (_setup and _makeImpostorMesh add to this.group)
    try {
      for (const p of protos) {
        this._setup(p);
        for (const lm of [p.meshes[0], p.meshes[1], p.shadow]) lm.alt = true;
      }
    } finally {
      this.group = keep;
    }
    yield;
    const { atlas, tileInfo } = yield* this._bakeImpostors(renderer, protos, TILE_W / 2, TILE_H / 2);
    this.group = group;
    const im = this._makeImpostorMesh(atlas, tileInfo, protos, Math.round(this.q.capImp / 3), 'impostors-trip');
    this.group = keep;
    this.altGroup = group;
    this.altReady = { protos, atlas, tileInfo, ...im, every: [...this.protos, ...protos] };
  }

  /** The materials the trip's set draws with, colour and depth (for a warm-up before they are first seen: main.js). */
  altMaterials() {
    const a = this.altReady || this.alt;
    if (!a) return [];
    const out = new Set([a.impMesh.material]);
    for (const p of a.protos) for (const m of [p.barkMat, p.leafMat, p.barkMat0, p.leafMat0, p.barkDepth, p.leafDepth]) out.add(m);
    return [...out];
  }

  /** Put the built set in the scene (after its programs are warm): the next rebuild draws the trip's trees with it. */
  showAlt() {
    if (!this.altReady || this.alt) return;
    this.alt = this.altReady;
    this.group.add(this.altGroup);
    this.cullPos.x = NaN;
  }

  /**
   * After a lost WebGL context: the arrays let go (memwins) grown again, and the impostor atlas, a render target
   * three cannot refill, baked again into the same material. A trip's set is dropped (main.js tripKit builds it again).
   */
  restore(renderer) {
    const t0 = performance.now();
    const regrown = treeArraysFreed(this.protos) ? regrowTreeArrays(this.protos) : 0;
    const t1 = performance.now();
    this.dropAlt();
    const { atlas } = runAll(this._bakeImpostors(renderer, this.protos, TILE_W, TILE_H));
    this.atlas = atlas; // (the old one is not disposed: it died with the old context)
    this.impMesh.material.uniforms.tAtlas.value = atlas.texture;
    this.cullPos.x = NaN;
    return { regrown, growMs: Math.round(t1 - t0), bakeMs: Math.round(performance.now() - t1) };
  }

  /** Drop the trip's set (a trip far behind): every buffer, geometry, material and the atlas. */
  dropAlt() {
    const a = this.alt || this.altReady;
    if (!a) return;
    this.alt = this.altReady = null;
    this.group.remove(this.altGroup);
    this.altGroup = null;
    const seen = new Set();
    const free = (x) => x && !seen.has(x) && (seen.add(x), x.dispose());
    for (const p of a.protos) {
      for (const lm of [p.meshes[0], p.meshes[1], p.shadow]) for (const m of [lm.bark, lm.leaves]) m.dispose();
      for (const g of [...p.bark, ...p.leaves, p.shadowBark, p.shadowLeaves]) free(g);
      for (const m of [p.barkMat, p.leafMat, p.barkMat0, p.leafMat0, p.barkDepth, p.leafDepth]) free(m);
    }
    a.impMesh.geometry.dispose();
    a.impMesh.material.dispose();
    a.atlas.dispose();
    this.cullPos.x = NaN;
  }

  /**
   * Trunk collision test for a circle at (x, z). Returns null or `out`, filled with
   * { nx, nz, depth } pushing the circle out of the deepest trunk it overlaps.
   */
  collide(x, z, radius, out) {
    let hit = null;
    for (let cz = Math.floor((z - 3) / CELL); cz <= Math.floor((z + 3) / CELL); cz++) {
      for (let cx = Math.floor((x - 3) / CELL); cx <= Math.floor((x + 3) / CELL); cx++) {
        hit = deepestOverlap(this.cells.get(cx, cz).solids, x, z, radius, out, hit);
      }
    }
    return hit;
  }

  /**
   * The nearest real trunk (at least `minR` thick) within `reach` metres of (x, z) that
   * `accept(tx, tz, r)` does not turn down: fills out.x, out.z, out.r and returns it, or null.
   * For the wildlife (a squirrel's tree).
   */
  nearestTrunk(x, z, reach, out, accept = null, minR = 0.1) {
    let best = reach * reach;
    let found = null;
    for (let cz = Math.floor((z - reach) / CELL); cz <= Math.floor((z + reach) / CELL); cz++) {
      for (let cx = Math.floor((x - reach) / CELL); cx <= Math.floor((x + reach) / CELL); cx++) {
        const S = this.cells.get(cx, cz).solids;
        for (let i = 0; i < S.length; i += 3) {
          if (S[i + 2] < minR) continue;
          const d2 = (S[i] - x) * (S[i] - x) + (S[i + 1] - z) * (S[i + 1] - z);
          if (d2 >= best || (accept && !accept(S[i], S[i + 1], S[i + 2]))) continue;
          best = d2;
          found = out;
          out.x = S[i];
          out.z = S[i + 1];
          out.r = S[i + 2];
        }
      }
    }
    return found;
  }

  /** How far along the segment a->b (0..1) the view is clear of trunks; 1 = unobstructed. */
  segmentBlock(ax, az, bx, bz, pad = 0.25) {
    const dx = bx - ax;
    const dz = bz - az;
    const len2 = dx * dx + dz * dz || 1e-6;
    let best = 1;
    for (let cz = Math.floor((Math.min(az, bz) - 2) / CELL); cz <= Math.floor((Math.max(az, bz) + 2) / CELL); cz++) {
      for (let cx = Math.floor((Math.min(ax, bx) - 2) / CELL); cx <= Math.floor((Math.max(ax, bx) + 2) / CELL); cx++) {
        const S = this.cells.get(cx, cz).solids;
        for (let i = 0; i < S.length; i += 3) {
          const t = ((S[i] - ax) * dx + (S[i + 1] - az) * dz) / len2;
          if (t <= 0.05 || t >= 1.15) continue;
          const qx = ax + dx * t - S[i];
          const qz = az + dz * t - S[i + 1];
          const rr = S[i + 2] + pad;
          if (qx * qx + qz * qz < rr * rr) best = Math.min(best, Math.max(0, t - rr / Math.sqrt(len2)));
        }
      }
    }
    return best;
  }
}
