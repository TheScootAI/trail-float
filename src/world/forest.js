// The forest: deterministic tree placement in world cells + three levels of detail.
//   LOD0  full ez-tree mesh (every branch)            - close to the rider
//   LOD1  trunk / main limbs + every other leaf card  - mid distance, still shadow casting
//   LOD2  camera-facing impostor baked from the mesh  - everything out to the fog
// LOD1 dithers out while the impostor dithers in, so there is no visible pop.

import * as THREE from 'three';
import { groundHeight, nearestTrail, trailX, trailDX, biome, treeDensity, waterAt, cabinDistance, signDistance, landmarkDistance, dirtDistance, pumpCircuitAt, TRAIL_HALF_WIDTH } from './land.js';
import { skillDistance } from './skillplan.js';
import { brushZone, brushStrength, inBrush, BRUSH_EDGE, BRUSH_WIDTH } from './brushplan.js';
import { inSlow, rockDistance } from './slowplan.js';
import { hash2i, makeRng, clamp, CellCache, deepestOverlap, castsInto } from '../util.js';
import { shared, COLORS, SUN_INTENSITY, HEMI_INTENSITY, shadowPlan } from './env.js';
import { SWAY_GLSL, LEAF_LIGHT_GLSL, LOD_FADE_GLSL, UNPREMULTIPLY_GLSL } from './trees.js';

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

export class Forest {
  constructor(scene, renderer, protos, quality) {
    this.protos = protos;
    this.q = quality;
    this.kind = 'tree'; // crash cause reported by the physics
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
    this._ring = [];

    const band = quality.lodBand;
    protos.forEach((p) => {
      const f = clamp(p.height / 16, 0.45, 1); // small plants hand over to impostors sooner
      p.lod0 = quality.lod0 * f; // (the brush prototype's too: handing it over sooner, 0.75 of this, quadrupled the pop-in through a brush run on Low)
      p.lod1 = quality.lod1 * f; // impostor fully in by here
      // the full mesh dithers into the mid LOD across band0 (a hard swap of a near tree's
      // leaves was the biggest single pop the meter found), the mid LOD into the impostor across band
      // It ends CULL_MOVE inside lod0, so the full meshes (13k to 22k triangles each) are held
      // no further out than before the fade: the cost is the mid LOD drawn across the band.
      p.band0 = Math.min(band * 0.6, p.lod0 * 0.3);
      p.fade0 = p.lod0 - CULL_MOVE; // LOD0 fully gone by here
      p.uniforms0.uFade.value.set(p.fade0 - p.band0, p.fade0);
      p.uniforms.uFadeIn.value.set(p.fade0 - p.band0, p.fade0);
      p.uniforms.uFade.value.set(p.lod1 - band, p.lod1);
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
        return { bark, leaves, cap, n: 0 };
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
        const sm = { bark, leaves, cap, n: 0 };
        for (const m of [bark, leaves]) {
          m.castShadow = true;
          m.onBeforeShadow = () => (m.count = sm.n);
          m.onAfterShadow = () => (m.count = 0);
        }
        p.shadow = sm;
      }
    });

    this._bakeImpostors(renderer);
    this._makeImpostorMesh();
  }

  // --- impostor atlas ---------------------------------------------------------------
  _bakeImpostors(renderer) {
    const rows = Math.ceil(this.protos.length / ATLAS_COLS);
    const rt = new THREE.WebGLRenderTarget(TILE_W * ATLAS_COLS, TILE_H * rows, {
      type: THREE.UnsignedByteType,
      colorSpace: THREE.SRGBColorSpace,
      generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: true,
    });
    rt.texture.anisotropy = 2;
    const prevTarget = renderer.getRenderTarget();
    const prevClear = renderer.getClearColor(new THREE.Color());
    const prevAlpha = renderer.getClearAlpha();
    const prevAuto = renderer.autoClear;
    renderer.autoClear = false;
    renderer.setRenderTarget(rt);
    // clear to a dark foliage colour with zero alpha so mip-mapped edges don't fringe
    renderer.setClearColor(new THREE.Color(0.05, 0.075, 0.03), 0);
    renderer.clear();

    const cam = new THREE.OrthographicCamera();
    const bakeScene = new THREE.Scene();
    this.tileInfo = [];
    this.protos.forEach((p, i) => {
      const w = Math.max(p.crownRadius * 2.15, p.trunkRadius * 4);
      const h = p.height * 1.04;
      const leafMat = new THREE.MeshBasicMaterial({ map: p.leafMat.map, alphaTest: 0.35, side: THREE.DoubleSide, vertexColors: true });
      leafMat.onBeforeCompile = (s) => {
        s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>\n${UNPREMULTIPLY_GLSL}`);
      };
      const barkMat = new THREE.MeshBasicMaterial({ map: p.barkMat.map, color: 0xb8b4ae });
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
      rt.viewport.set(tx * TILE_W + 2, ty * TILE_H + 2, TILE_W - 4, TILE_H - 4);
      rt.scissor.copy(rt.viewport);
      rt.scissorTest = true;
      renderer.setRenderTarget(rt);
      renderer.render(bakeScene, cam);
      bakeScene.remove(a, b);
      leafMat.dispose();
      barkMat.dispose();
      this.tileInfo.push({ w, h, u0: (tx * TILE_W + 2) / rt.width, v0: (ty * TILE_H + 2) / rt.height, du: (TILE_W - 4) / rt.width, dv: (TILE_H - 4) / rt.height });
    });
    rt.scissorTest = false;
    rt.viewport.set(0, 0, rt.width, rt.height);
    renderer.setRenderTarget(prevTarget);
    renderer.setClearColor(prevClear, prevAlpha);
    renderer.autoClear = prevAuto;
    this.atlas = rt;
  }

  _makeImpostorMesh() {
    const cap = this.q.capImp;
    const geo = new THREE.InstancedBufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0]), 3));
    geo.setIndex([0, 1, 2, 0, 2, 3]);
    this.impData = new Float32Array(cap * IMP_STRIDE);
    this.impBuffer = new THREE.InstancedInterleavedBuffer(this.impData, IMP_STRIDE);
    this.impBuffer.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('iPos', new THREE.InterleavedBufferAttribute(this.impBuffer, 4, 0));
    geo.setAttribute('iData', new THREE.InterleavedBufferAttribute(this.impBuffer, 2, 4));
    geo.instanceCount = 0;
    this.impCap = cap;

    const n = this.protos.length;
    const tiles = [];
    const sizes = [];
    this.tileInfo.forEach((t, i) => {
      tiles.push(new THREE.Vector4(t.u0, t.v0, t.du, t.dv));
      sizes.push(new THREE.Vector4(t.w, t.h, this.protos[i].lod1 - this.q.lodBand, this.protos[i].kind === 'conifer' ? 0.3 : 0.5));
    });
    // The impostor is lit, shaded and fogged with the same shared GLSL as the meshes it
    // replaces (fog chunks from env.js, leaf lighting / sway / LOD fade from trees.js).
    const mat = new THREE.ShaderMaterial({
      fog: true,
      uniforms: {
        ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
        tAtlas: { value: this.atlas.texture },
        uTiles: { value: tiles },
        uSizes: { value: sizes },
        uTime: shared.uTime,
        uWind: shared.uWind,
        uBand: { value: this.q.lodBand },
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
        varying float vTint;
        varying float vCy;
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
          vTint = iData.y;
          vCy = size.w;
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
        varying float vTint;
        varying float vCy;
        #include <common>
        #include <fog_pars_fragment>
        ${LEAF_LIGHT_GLSL}
        void main() {
          vec4 tex = texture2D(tAtlas, vUv);
          if (tex.a < 0.42) discard;
          // complementary to the mesh's dither (see LOD_FADE_GLSL)
          if (1.0 - owHash(gl_FragCoord.xy) > vFade * 1.02) discard;
          // rounded crown normal reconstructed from the billboard
          vec3 n = normalize(vRight * vQuad.x * 0.9 + vec3(0.0, (vQuad.y - vCy) * 1.3 + 0.25, 0.0) + vToCam * 0.75);
          vec3 viewDir = normalize(cameraPosition - vWPos);
          vec3 leaf = owLeafLight(dot(n, OW_SUN), dot(-viewDir, OW_SUN));
          // canopy self shadowing: lit tops, shaded skirts, plus the shared dapple
          float dapple = owCanopyShade(vWPos);
          float shade = mix(dapple * 0.5, 0.55 + 0.45 * dapple, smoothstep(0.25, 0.85, vQuad.y));
          vec3 hemi = mix(uGroundColor, uSkyColor, n.y * 0.5 + 0.5) * mix(0.55, 1.0, vQuad.y);
          gl_FragColor = vec4(tex.rgb * vTint * RECIPROCAL_PI * (hemi + uSunColor * leaf * shade), 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
        }`,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    mesh.name = 'impostors';
    this.impMesh = mesh;
    this.group.add(mesh);
  }

  // --- placement ----------------------------------------------------------------------
  _genCell(cx, cz) {
    const rng = makeRng(hash2i(cx, cz, 911));
    const trees = [];
    const x0 = cx * CELL;
    const z0 = cz * CELL;
    const B = this.byName;

    const tryPlace = (x, z, understory) => {
      if (inBrush(x, z)) return; // a brush run's field is all bushes (_brushRun): the trees stand back beyond it
      if (waterAt(x, z) < 2.5 || cabinDistance(x, z) < 8) return; // not in the water, on the beach, or through a cabin
      if (landmarkDistance(x, z) < 1.5) return; // nor through a landmark or on its pad
      if (skillDistance(x, z) < (understory ? 2 : 1.2)) return; // nor on a skills feature, or in the lanes on and off it (world/skillplan.js); a bush's crown reaches further than a trunk
      if (pumpCircuitAt(x, z, 4)) return; // nor in a pump track's circuit: its infield is clear to ride across
      if (rockDistance(x, z) < (understory ? 1.2 : 2)) return; // nor through a boulder (slowplan.js) ...
      if (!understory && inSlow(x, z)) return; // ... and no tree in a boulder garden, on a split's island or in a ford's riffle
      const dens = treeDensity(x, z);
      const b = biome(x, z);
      nearestTrail(x, z, _nt);
      const ad = dirtDistance(x, z, _nt); // from the nearest tread (the trail's or a pump circuit's); 0 on a berm
      let name;
      if (understory) {
        // shrubs + saplings; they also fringe the clearings
        if (rng() > 0.25 + dens * 0.5) return;
        name = b < -0.1 ? pick(rng, ['bushA', 3, 'bushB', 3, 'bushC', 2, 'pineD', 4]) : b < 0.3 ? pick(rng, ['bushA', 3, 'bushB', 3, 'bushC', 3, 'pineD', 2, 'aspenC', 1]) : pick(rng, ['bushA', 2, 'bushB', 3, 'bushC', 3, 'aspenC', 4]);
      } else {
        if (rng() > dens * this.q.treeDensity) return;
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
      const y = groundHeight(x, z) - 0.12 * scale;
      trees.push({ x, y, z, rot: rng() * Math.PI * 2, scale, pi, tint: 0.8 + rng() * 0.4, hue: rng() });
    };

    const G1 = 6; // canopy trees: jittered 6x6 grid
    for (let j = 0; j < G1; j++) for (let i = 0; i < G1; i++) tryPlace(x0 + ((i + 0.15 + rng() * 0.7) / G1) * CELL, z0 + ((j + 0.15 + rng() * 0.7) / G1) * CELL, false);
    const G2 = 5; // understory
    for (let j = 0; j < G2; j++) for (let i = 0; i < G2; i++) tryPlace(x0 + ((i + rng()) / G2) * CELL, z0 + ((j + rng()) / G2) * CELL, true);
    this._brushRun(x0, z0, trees);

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
      xs: new Float32Array(n),
      zs: new Float32Array(n),
      solids: null, // trunks as [x, z, r] triples; shrubs are soft
    };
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
      c.r *= 0.9 + t.hue * 0.3;
      c.b *= 0.85 + (1 - t.hue) * 0.3;
      c.toArray(cell.cols, i * 3);
      cell.imp.set([t.x, t.y, t.z, t.scale, t.pi, t.tint * (0.9 + t.hue * 0.2)], i * IMP_STRIDE);
      cell.pi[i] = t.pi;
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
    if (lm.n >= lm.cap) return;
    const mats = lm.bark.instanceMatrix.array;
    const o = lm.n * 16;
    const src = i * 16;
    for (let k = 0; k < 16; k++) mats[o + k] = cell.mats[src + k];
    if (lm.leaves.instanceColor) {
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
    const far = q.treeRange;
    const protos = this.protos;
    for (const p of protos) p.meshes[0].n = p.meshes[1].n = p.shadow.n = 0;
    let ni = 0;
    const imp = this.impData;
    const impCap = this.impCap;
    const nearLimit = q.lod1 + CULL_MOVE + CELL * 0.75;
    const band = q.lodBand;
    const sphere = this._sphere;
    const near = this._near;
    near.length = 0;
    // Shadow casters: the trees whose shadow can fall inside the disc where shadows are drawn
    // (sun.fade[1], plus the room the camera has before the next rebuild), on the lowest ground
    // in it. A caster entering or leaving the set there changes nothing on screen. At a low sun
    // that reaches far up-sun, so the cells out there are looked at tree by tree too (ring).
    const sun = this.sun;
    const reach = sun.fade[1] + CULL_MOVE;
    let low = groundHeight(px, pz);
    for (let k = 0; k < 8; k++) low = Math.min(low, groundHeight(px + Math.cos(k * 0.785) * reach, pz + Math.sin(k * 0.785) * reach));
    low -= 1;
    const [sdx, sdz] = sun.down;
    const tanE = sun.tanElev;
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
        if (dc - CELL * 0.71 < sun.cap && castsInto(px, pz, reach, ccx, ccz, cell.ytop - low, CELL * 0.71 + 8, sdx, sdz, tanE)) ring.push(cell);
        sphere.center.set(ccx, cell.cy + 12, ccz);
        sphere.radius = 44 + CULL_MOVE + dc * CULL_TURN_SIN;
        if (!this.frustum.intersectsSphere(sphere) || ni + cell.n > impCap) continue;
        imp.set(cell.imp, ni * IMP_STRIDE);
        ni += cell.n;
      }
    }

    let shadowFull = 0;
    const caster = (cell, i, p, d) => {
      if (d >= sun.cap) return;
      const o = i * IMP_STRIDE;
      const scale = cell.imp[o + 3];
      if (!castsInto(px, pz, reach, cell.xs[i], cell.zs[i], cell.imp[o + 1] + p.height * scale - low, p.crownRadius * scale, sdx, sdz, tanE)) return;
      if (p.shadow.n >= p.shadow.cap) shadowFull++;
      else this._instance(p.shadow, cell, i);
    };
    for (const cell of ring) {
      for (let i = 0; i < cell.n; i++) caster(cell, i, protos[cell.pi[i]], Math.hypot(cell.xs[i] - px, cell.zs[i] - pz));
    }

    // Near ring: trees in view go to their level of detail (both of the two they are crossing
    // between, across a fade band) and to the shadow casters if their shadow can reach.
    for (const cell of near) {
      for (let i = 0; i < cell.n; i++) {
        const p = protos[cell.pi[i]];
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
        if (visible && d > p.lod1 - band - CULL_MOVE && ni < impCap) {
          for (let k = 0; k < IMP_STRIDE; k++) imp[ni * IMP_STRIDE + k] = cell.imp[o + k];
          ni++;
        }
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
    for (const p of protos) {
      for (let l = 0; l < 2; l++) {
        const lm = p.meshes[l];
        lm.bark.count = lm.leaves.count = lm.n;
        lm.bark.visible = lm.leaves.visible = lm.n > 0;
        if (lm.n) {
          upload(lm.bark.instanceMatrix, lm.n);
          upload(lm.leaves.instanceColor, lm.n);
        }
        if (l === 0) stats.lod0 += lm.n;
        else stats.lod1 += lm.n;
      }
      const sm = p.shadow;
      stats.shadow += sm.n;
      sm.bark.visible = sm.leaves.visible = sm.n > 0;
      if (sm.n) upload(sm.bark.instanceMatrix, sm.n);
    }
    this.impMesh.geometry.instanceCount = ni;
    this.impBuffer.clearUpdateRanges();
    this.impBuffer.addUpdateRange(0, ni * IMP_STRIDE);
    this.impBuffer.needsUpdate = true;
    stats.imp = ni;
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
