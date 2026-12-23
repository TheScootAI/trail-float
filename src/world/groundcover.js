// Understory detail near the camera. Photoscanned props from Poly Haven's pine-forest
// collection (ferns, grass clumps, mossy rocks, stumps, a dead trunk, dry branches; see
// tools/build_props.mjs), lofted bark roots (rootGeometry) plus light-weight grass and wildflower cards that
// carry the meadows out to the draw distance. Placement is deterministic per 12 m cell;
// everything is instanced and shrinks into the ground at the edge of its draw range so
// nothing pops.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { sideObstacles, sideDrops, sideBoulders, sideLogs, sceneClear, sceneBare } from './sidetrailplan.js';
import { sectionRocks, tutorialField, tutorialFieldCover, placeAt, PLACE_PERIOD, groundHeight, nearestTrail, treeDensity, biome, granite, trailObstacles, trailDrops, trailLongSteeps, trailSteepDrops, trailX, trailDX, trailHeading, waterAt, cabinDistance, signDistance, landmarkDistance, dirtDistance, TRAIL_HALF_WIDTH } from './land.js';
import { skillDistance } from './skillplan.js';
import { MAX_TILES, CARD_SCALE, GRASS_SCALE, DAISY_W, meadowKinds, cellMix, plantTile } from './meadowcards.js';
import { inBrush } from './brushplan.js';
import { burnAt, burnZone, hopeFlowers } from './burnplan.js';
import { tripZone, tripAt, fieldAt, tripMushrooms, tripFlowers, TRIP_GROW } from './tripplan.js';
import { mushroomGeometries, mushroomMaterial, Spores } from './mushrooms.js';
import { rockDistance, trailBoulders, trailSplits, trailFords, boulderTall, boulderTop } from './slowplan.js';
import { trailBermJumps, jumpPoint, BOULDER_AT, BOULDER_L, BOULDER_W, BOULDER_UP, BOULDER_SINK } from './bermjumps.js';
import { clamp, hash2i, makeRng, smoothstep, CellCache, deepestOverlap, deepestOverlapAbove } from '../util.js';
import { shared, shadowPlan, glcs } from './env.js';
import { ART } from '../timeofday.js';
import { grassGeometry, flowerGeometry as toonFlowerGeometry } from '../toon/props.js';
import { patchLeafLighting, PUSH_GLSL } from './trees.js';
import { meadowTone, GROUND2 } from './terrain.js';
import { KIT, CLEAR_LIGHT, LOOK2 } from '../styles.js';
import { PAPER_STYLE } from '../timeofday.js';
import { hex, PAPER } from './paper.js';
import { kit } from '../gpu/kit.js';
import { RANK_NEAR, GROW, COVER_REACH, coverReach } from '../quality.js';
import { bladeTuft, flowerClump, lowPolyProps } from './lowpoly.js';

const CELL = 12;
const GEN_MS = 1.5; // time a frame may spend generating new cells beyond the first (see update)
const NEAR_GEN = 25; // (cells, squared): within 5 cells, 60 m, new cells are not held to GEN_MS
const VERGE_BAND = 1.3; // m: how wide the band beside the tread is that quality.vergeBias moves plants into (on by default; ?speedfx=0 off)
// Fewer grass objects (the owner: "I still think you could cut the amount of the number grass objects in half
// and it would still look good and increase performance?"; docs/features/graphics-pass.md "Half the grass").
// Grass and flower cards, scanned grass clumps and ferns keep the share quality.grassKeep (the preset's; ?grass=1
// the old amount, ?grass=0.6 any other) beyond GRASS_THIN[1] m of the dirt, all of them within GRASS_THIN[0], a
// smooth ramp between. A hash of where a plant stands decides, after every draw from the cell's random numbers,
// so the rocks, logs and colliders never move and the plants kept are the same plants. Those kept grow by
// keep^-GRASS_GROW (width) and keep^-GRASS_GROW_H (height), exactly 1 where all are kept, so the field stays
// covered (0.4 left gaps in the meadows) without all the cards' area (the fill) coming back: at 0.5 a kept card
// is 1.52 x 1.15 wide and tall, and the far field keeps 0.87 of its card area. ?grassthin=2.2,7 and
// ?grassgrow=0.6,0.2 try other numbers.
const GRASS_THIN = [2.2, 7];
// Halved again (the owner, 2026-12-17: "it feels like you can really cut down the number of these grass objects by 50% and have the
// same effect but increase frame rate with less objects to render.  I don't mean in this one spot I mean over the entire map."):
// beside the trail only GRASS_NEAR of them are kept now too (it was all), far out quality.grassKeep (0.25, it was 0.5). ?grassnear=1 the old near.
const GRASS_NEAR = 0.5;
const FIELD_GRASS = 0.45; // the tutorial's field: its grass this tall of the meadow's (short, so the rocks and the floor read)
const GRASS_GROW = 0.45;
const GRASS_GROW_H = 0.2;
const _nt = { s: 0, d: 0 };
const _pm = new THREE.Matrix4();
const _sphere = new THREE.Sphere();
// View culling margin: the instance buffers are rebuilt once the camera has turned
// CULL_TURN or moved CULL_MOVE metres since they were last culled.
const CULL_TURN = (9 * Math.PI) / 180;
const CULL_SLACK = (0.5 * Math.PI) / 180; // float error and wind
const FOV_TO_TURN = Math.PI / 180; // a degree of extra field of view counts as a degree of turn: the wide axis grows faster than the vertical one
const CULL_TURN_SIN = Math.sin(CULL_TURN);
const CULL_MOVE = 2.5;
const UP = new THREE.Vector3(0, 1, 0);
const X_AXIS = new THREE.Vector3(1, 0, 0);
const Z_AXIS = new THREE.Vector3(0, 0, 1);

// --- procedural texture -------------------------------------------------------------------

function flowerTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  const rng = makeRng(5);
  for (let i = 0; i < 9; i++) {
    const x = 28 + rng() * 200;
    const top = 30 + rng() * 120;
    g.strokeStyle = `hsl(${95 + rng() * 20}, 45%, ${26 + rng() * 10}%)`;
    g.lineWidth = 2.5;
    g.beginPath();
    g.moveTo(128 + (x - 128) * 0.25, 256);
    g.quadraticCurveTo(x - 10 + rng() * 20, 180, x, top);
    g.stroke();
    // leaves
    for (let k = 0; k < 3; k++) {
      const ly = top + 40 + rng() * 120;
      const lx = 128 + (x - 128) * (0.25 + 0.75 * (1 - (ly - top) / (256 - top)));
      g.fillStyle = `hsl(${100 + rng() * 15}, 45%, ${24 + rng() * 10}%)`;
      g.beginPath();
      g.ellipse(lx + (rng() - 0.5) * 22, ly, 13, 4, rng() * 3, 0, 7);
      g.fill();
    }
    // blossom: white daisies (flowers are tinted per instance)
    const r = 9 + rng() * 7;
    for (let p = 0; p < 9; p++) {
      const a = (p / 9) * Math.PI * 2;
      g.fillStyle = '#ffffff';
      g.beginPath();
      g.ellipse(x + Math.cos(a) * r * 0.62, top + Math.sin(a) * r * 0.62, r * 0.55, r * 0.24, a, 0, 7);
      g.fill();
    }
    g.fillStyle = '#ffd24a';
    g.beginPath();
    g.arc(x, top, r * 0.3, 0, 7);
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// --- geometry -------------------------------------------------------------------------

/** `planes` crossed quads, pivot at the base, 1 m wide x 1 m tall. */
function crossCardGeometry(planes = 3) {
  const pos = [];
  const uv = [];
  const idx = [];
  for (let p = 0; p < planes; p++) {
    const a = (p / planes) * Math.PI + 0.3;
    const cx = Math.cos(a) * 0.5;
    const cz = Math.sin(a) * 0.5;
    // nudge each plane off centre so the tuft has volume
    const ox = Math.cos(a + 1.57) * 0.08 * (p - 1);
    const oz = Math.sin(a + 1.57) * 0.08 * (p - 1);
    const b = pos.length / 3;
    pos.push(-cx + ox, 0, -cz + oz, cx + ox, 0, cz + oz, cx + ox, 1, cz + oz, -cx + ox, 1, -cz + oz);
    uv.push(0, 0, 1, 0, 1, 1, 0, 1);
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(pos.length / 3).fill([0, 1, 0]).flat(), 3));
  g.setIndex(idx);
  return g;
}

// Roots across the tread. The scanned root mat (Poly Haven pine_roots_a) was a photo of dark,
// damp forest floor: 2% linear albedo where the tread is ten times paler, laid flat with a hard
// edge, it read as a black stain ("It just looks like poop on the ground. Just a log would be
// better than this"). These are lofted tubes in the trees' own oak bark instead, nothing to
// download. In metres for an obstacle of the typical size (ROOT_B across, ROOT_A along, top
// ROOT_TOP); the instance scale stretches it to each one. Mesh +x runs across the trail, +z
// along it. Each root's top follows land.js obstacleAt's root profile across the tread,
// h * (1 - w^4), and dives under the soil past the edge of it (w > 1).
const ROOT_B = 0.95;
const ROOT_A = 0.41;
const ROOT_TOP = 0.08;
const ROOT_TILE = 0.7; // metres of bark per texture repeat
function rootGeometry(paper = false) {
  const pos = [];
  const nrm = [];
  const uv = [];
  const colr = [];
  const idx = [];
  const rng = makeRng(77);
  // [z along the trail, its drift across, top above the ground, radius, x from, x to, radial segments, rings]
  const ROOTS = [
    // stout and half sunk (a thick root shows a broad back, not a stick lying on the dirt)
    [0, 0.05, ROOT_TOP, 0.11, -1.2, 1.2, 10, 26],
    [0.22, -0.07, 0.05, 0.065, -0.62, 1.14, 8, 16],
    [-0.23, 0.05, 0.04, 0.055, -1.12, 0.42, 7, 14],
  ];
  for (const [z0, drift, top, r0, xa, xb, seg0, rings0] of ROOTS) {
    const seg = paper ? 4 : seg0; // (the low-poly style: four-sided, a few bends)
    const rings = paper ? Math.ceil(rings0 / 3) : rings0;
    const ph = rng() * 6.283;
    const base = pos.length / 3;
    for (let i = 0; i <= rings; i++) {
      const f = i / rings;
      const x = xa + (xb - xa) * f;
      const w = Math.abs(x) / ROOT_B;
      // its own ends (short roots end on the tread) taper and turn down into the soil
      const end = Math.min(f, 1 - f) * (xb - xa);
      const tip = smoothstep(0, 0.3, end);
      const r = r0 * (0.55 + 0.45 * tip) * (1 + 0.12 * Math.sin(x * 9 + ph));
      const lift = top * (1 - w * w * w * w) - (1 - tip) * r0 * 1.6;
      const cy = lift - r + 0.006 * Math.sin(x * 13 + ph);
      const cz = z0 + drift * x + 0.025 * Math.sin(x * 4.3 + ph);
      for (let j = 0; j <= seg; j++) {
        // angle 0 at the bottom, so the texture seam is underneath, in the soil
        const a = (j / seg) * Math.PI * 2;
        const ny = -Math.cos(a);
        const nz = Math.sin(a);
        pos.push(x, cy + ny * r, cz + nz * r);
        nrm.push(0, ny, nz);
        uv.push(((j / seg) * 2 * Math.PI * r0) / ROOT_TILE, x / ROOT_TILE + z0);
        // worn pale on top where tyres pass, darker down the sides and where it meets the soil
        const k = (0.5 + 0.5 * smoothstep(-0.6, 0.9, ny) + 0.35 * smoothstep(0.55, 1, ny) * (1 - w * w)) * (0.6 + 0.4 * smoothstep(-0.02, 0.03, cy + ny * r));
        colr.push(k * 1.05, k, k * 0.92);
      }
    }
    for (let i = 0; i < rings; i++) {
      for (let j = 0; j < seg; j++) {
        const a = base + i * (seg + 1) + j;
        const b = a + seg + 1;
        idx.push(a, b, b + 1, a, b + 1, a + 1);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colr, 3));
  g.setIndex(idx);
  g.computeBoundingSphere();
  return g;
}

/**
 * LOOK2's roots (docs/features/clear-light.md "Roots"): the old three were straight green tubes, dark gashes in the dirt. One stout root wanders
 * across, thick at the tree's end and thin at the other, its back worn to pale wood where the wheels pass; thinner ones leave
 * it and come and go through the dirt; soil is heaped along its sides; and all of them run on into the verge and go under there.
 * Same space, same main profile over the tread as rootGeometry (land.js obstacleAt's), laid on the tread's own hollow (`dish`, the
 * usual one in this space), which the wheel's surface has under it too: the wheel meets what is seen.
 * Colours are linear, for the material to break up with the bark's light and dark (uv.x under 0: soil, plain).
 */
export function rootGeometry2() {
  const pos = [];
  const uv = [];
  const colr = [];
  const idx = [];
  const rng = makeRng(311);
  const wob = (ph, x) => Math.sin(x * 2.1 + ph) * 0.6 + Math.sin(x * 4.7 + ph * 1.7) * 0.28 + Math.sin(x * 11.3 + ph * 2.9) * 0.12;
  const WORN = [0.32, 0.215, 0.122];
  const BARK = [0.115, 0.076, 0.045];
  const DEEP = [0.05, 0.033, 0.02];
  const SOIL = [0.21, 0.13, 0.062];
  const dish = (x) => 0.058 * Math.min(1, Math.abs(x) / 0.88) ** 1.6 + 0.016 * smoothstep(1.2, 1.8, Math.abs(x));
  const mix3 = (a, b, k) => a.map((n, i) => n + (b[i] - n) * k);
  /** A lofted root through points [x, top, z, radius]: an uneven oval, half sunk. */
  const tube = (path, seg, ph) => {
    const base = pos.length / 3;
    path.forEach(([x, top, z, r], i) => {
      const a0 = path[Math.max(i - 1, 0)];
      const a1 = path[Math.min(i + 1, path.length - 1)];
      const l = Math.hypot(a1[0] - a0[0], a1[2] - a0[2]) || 1;
      const nx = -(a1[2] - a0[2]) / l; // across the root, over the ground
      const nz = (a1[0] - a0[0]) / l;
      const worn = smoothstep(1.05, 0.65, Math.abs(x));
      for (let j = 0; j <= seg; j++) {
        const a = (j / seg) * Math.PI * 2;
        const up = -Math.cos(a);
        const knot = 1 + 0.13 * Math.sin(a * 2 + ph + x * 3) + 0.07 * Math.sin(a * 3 - x * 7 + ph);
        const side = Math.sin(a) * r * (1.4 + 0.12 * Math.sin(x * 6 + ph)) * knot;
        const y = dish(x) + top - r * 0.86 + up * r * 0.86 * (up > 0 ? 1 : knot); // (its top is the profile's, exactly)
        pos.push(x + nx * side, y, z + nz * side);
        uv.push(((j / seg) * 2 * Math.PI * r) / ROOT_TILE + 0.01, x / ROOT_TILE + z);
        const back = smoothstep(0.35, 0.92, up + 0.12 * Math.sin(x * 17 + a * 3));
        const c = mix3(mix3(DEEP, BARK, smoothstep(-0.35, 0.45, up)), WORN, back * (0.25 + 0.75 * worn));
        colr.push(...c);
      }
    });
    for (let i = 0; i < path.length - 1; i++) {
      for (let j = 0; j < seg; j++) {
        if (Math.cos(((j + 0.5) / seg) * Math.PI * 2) > 0.6) continue; // (its underside: always in the ground)
        const a = base + i * (seg + 1) + j;
        const b = a + seg + 1;
        idx.push(a, b, b + 1, a, b + 1, a + 1);
      }
    }
  };
  /** Dirt heaped along a path, sunk under the ground at its rim: `h` of the root's height, `w` m to either side. */
  const soil = (path, h, w, lift) => {
    const base = pos.length / 3;
    const across = [-1, -0.55, -0.2, 0.2, 0.55, 1];
    for (const [x, top, z, r] of path) {
      const end = smoothstep(1.3, 0.85, Math.abs(x));
      for (const q of across) {
        const reach = r + w * (0.75 + 0.45 * Math.sin(x * 5.3 + q * 2) + 0.2 * Math.sin(x * 12.7 + q * 5));
        const y = Math.abs(q) === 1 ? -0.035 : (top * h + lift) * end * (Math.abs(q) < 0.3 ? 1 : 0.72 + 0.28 * Math.sin(x * 9.1 + q * 4)) - 0.035 * (1 - end);
        pos.push(x, dish(x) + y, z + q * reach);
        uv.push(-1, 0);
        const k = 0.86 + rng() * 0.22;
        colr.push(...SOIL.map((n) => n * k * (0.8 + 0.2 * Math.abs(q))));
      }
    }
    const n = across.length;
    for (let i = 0; i < path.length - 1; i++) {
      for (let j = 0; j < n - 1; j++) {
        const a = base + i * n + j;
        idx.push(a, a + 1, a + n + 1, a, a + n + 1, a + n);
      }
    }
  };
  const line = (n, f) => Array.from({ length: n }, (_, i) => f(i / (n - 1)));
  const MAIN = 36;
  // the main one: from a trunk somewhere off -x, thinning toward +x
  const main = line(MAIN, (f) => {
    const x = -1.95 + 3.75 * f;
    const w = Math.abs(x) / ROOT_B;
    const on = ROOT_TOP * (1 - w ** 4); // the profile the wheel rides
    const off = 0.036 + 0.014 * Math.sin(x * 7.3) - 0.13 * smoothstep(1.35, 1.8, Math.abs(x)); // in the verge it stays just out of the ground, then goes under
    const k = smoothstep(0.8, 1.0, w);
    return [x, on + (off - on) * k, 0.1 * wob(0.8, x) + 0.05 * x * Math.abs(x), 0.092 - 0.044 * f + 0.009 * Math.sin(x * 8.7)];
  });
  const mainAt = (x) => main[Math.round(((x + 1.95) / 3.75) * (MAIN - 1))];
  tube(main, 10, 0.4);
  soil(main.filter((p) => Math.abs(p[0]) < 1.4), 0.5, 0.13, 0.02);
  // [leaves the main one at x, ends at x, how far along the trail by then, radius, top, its own bends, up and down through the dirt]
  for (const [xa, xb, dz, r, top, ph, dip] of [[-0.8, 1.75, 0.34, 0.052, 0.052, 2.2, 0.012], [-0.3, 1.5, -0.32, 0.038, 0.036, 4.4, 0.016], [0.45, -1.7, 0.36, 0.034, 0.032, 1.1, 0.016], [-1.2, 0.15, -0.36, 0.036, 0.034, 5.3, 0.014]]) {
    const z0 = mainAt(xa)[2];
    const path = line(16, (f) => {
      const x = xa + (xb - xa) * f;
      const w = Math.min(Math.abs(x) / ROOT_B, 1.2);
      const t = top * (1 - 0.35 * w ** 4) + dip * Math.sin(x * 5.1 + ph) - 0.1 * smoothstep(0.8, 1, f);
      return [x, Math.min(t, top + 0.012), z0 + dz * Math.sqrt(f) * (1 - 0.15 * f) + 0.035 * wob(ph, x * 1.4) * f, r * (1.15 - 0.65 * f)];
    });
    tube(path, 6, ph);
    soil(path.slice(1, -2), 0.5, 0.07, 0.012);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colr, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}
/** The bark photo's own light and dark on a root's colours, never its green: `x` its luminance over this. */
export const ROOT_BARK = 0.09;

/** The roots' material: the trees' bark photos (already downloaded), shrinking at range like the props. */
function rootMaterial(bark, range) {
  const ported = kit.on && kit.rootMaterial(bark, range);
  if (ported) return ported;
  const mat = new THREE.MeshStandardMaterial({ map: bark?.map || null, normalMap: bark?.normalMap || null, roughnessMap: bark?.roughnessMap || null, roughness: 1, metalness: 0, vertexColors: true, color: bark?.map ? 0xffffff : 0x6b5a45 });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uRange = range;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${SHRINK_PARS}`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n  transformed *= owShrink(instanceMatrix[3].xyz);');
    if (LOOK2 && bark?.map) {
      // (soil has uv.x under 0: no bark on it, nor its bumps)
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <map_fragment>', `{ float owBark = dot(texture2D(map, vMapUv).rgb, vec3(0.3333)) / ${ROOT_BARK.toFixed(3)};
    diffuseColor.rgb *= vMapUv.x < 0.0 ? 1.0 : clamp(0.45 + 0.55 * owBark, 0.4, 1.5); }`)
        .replace('#include <normal_fragment_maps>', 'if (vNormalMapUv.x > 0.0) {\n#include <normal_fragment_maps>\n}');
    }
  };
  mat.customProgramCacheKey = () => 'ow-root' + (LOOK2 ? '-look2' : '');
  return mat;
}

// --- materials ---------------------------------------------------------------------------

// How plants come into view. A single range for a whole layer made them sprout in a
// visible wave a few metres ahead ("the pop in of the plants is disappointing"). Instead
// every plant has a rank 0..1 and its own range between RANK_NEAR (quality.js, with every reach) and 1 of the layer's:
// far away only a few stand, small on screen, and the ground fills in as you approach.
// The CPU drops the plants a cell cannot show yet (GroundCover.update), so the long range
// costs little.
/** [start, end] of a ranked plant's (rank 0..1) or, with rank < 0, a solid's shrink band (m) for a layer's range R: owShrink's smoothstep (tools/fademeter.cjs). */
export function coverFadeBand(R, rank) {
  if (rank < 0) return GROW.solid.map((k) => R * k);
  const r = R * (RANK_NEAR + (1 - RANK_NEAR) * rank);
  return GROW.plant.map((k) => r * k);
}
export const SHRINK_PARS = /* glsl */ `
uniform float uRange;
#ifdef OW_RANKED
attribute float aRank;
#endif
// 1 near the camera, 0 at the edge of this instance's draw range
float owShrink(vec3 origin) {
#ifdef OW_RANKED
  float r = uRange * mix(${RANK_NEAR.toFixed(3)}, 1.0, aRank);
  return 1.0 - smoothstep(r * ${GROW.plant[0].toFixed(3)}, r * ${GROW.plant[1].toFixed(3)}, distance(origin.xz, cameraPosition.xz));
#else
  return 1.0 - smoothstep(uRange * ${GROW.solid[0].toFixed(3)}, uRange * ${GROW.solid[1].toFixed(3)}, distance(origin.xz, cameraPosition.xz));
#endif
}
`;
export const WIND_PARS = /* glsl */ `
uniform float uTime;
uniform vec4 uWind;
// ground-level wind: flutter plus slow gusts rolling through, scaled by how free the vertex is
vec2 owGroundWind(vec3 origin, float bend) {
  float ph = dot(origin.xz, vec2(1.3, 1.7));
  float t = uTime * uWind.w;
  float w = sin(t * 1.9 + ph) * 0.6 + sin(t * 3.7 + ph * 1.3) * 0.4;
  float gust = 0.6 + 0.4 * sin(t * 0.31 + origin.x * 0.05 + origin.z * 0.07);
  return uWind.xy * (w * gust * 0.09 + 0.05) * bend * uWind.z;
}
`;

// Scanned props pack roughness into the blue channel of their normal map.
const v3s = (c) => `vec3(${c.map((n) => n.toFixed(3)).join(', ')})`;
const PACKED_NORMAL = THREE.ShaderChunk.normal_fragment_maps.replace(
  'vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;',
  'vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;\n\tmapN.z = sqrt( saturate( 1.0 - dot( mapN.xy, mapN.xy ) ) );',
);
if (PACKED_NORMAL === THREE.ShaderChunk.normal_fragment_maps) console.warn('packed normal patch did not apply (three.js chunk changed?)');

// The cartoon look (timeofday.js ART.cover): a plant's colour, after its instance tint, is made more vivid
// (saturation about its own grey) and pulled toward a clean green or left its own hue: [saturation, [r, g, b] gain].
const vivid = (k) => (k ? `#include <color_fragment>\n  diffuseColor.rgb = max( mix( vec3( dot( diffuseColor.rgb, vec3( 0.2126, 0.7152, 0.0722 ) ) ), diffuseColor.rgb, ${k[0].toFixed(2)} ), 0.0 ) * ${glcs(k[1])};` : '#include <color_fragment>');
const COVER = ART && ART.cover;

// Clear Light (docs/features/clear-light.md): a soft knee on the flower cards' albedo. White and pale petals in full
// sun went over the bloom threshold and smeared into one bright patch; above the knee a petal's brightest channel
// rises at a third of the rate, so whites come down most, coloured petals keep their hue and dark leaves are untouched.
const PETAL_KNEE = /* glsl */ `
  { float owM = max(max(diffuseColor.r, diffuseColor.g), diffuseColor.b);
    if (owM > 0.42) diffuseColor.rgb *= (0.42 + (owM - 0.42) * 0.33) / owM; }`;

// LOOK2 (docs/features/clear-light.md "Second look pass: the ground"): a card stood on the ground on a ruler-straight foot; it now starts at
// ragged heights in the sward, darker where the blades crowd. And the Valley plants' stalks and leaves, baked dull and grey,
// stood in the meadow as black weeds: whatever in their photo is leaf (as green as anything else in it, and not pale) takes the grass's own green.
// With distance it goes over to the colour of the ground it stands on (vOwFade, over `fade` m: no root shadow, no blade against blade, a
// deeper ragged foot), or the field ended in a front of pale flat-bottomed strips that rode along with the player.
// (`far`: the grass photo's mean, which the tint makes the ground's, less what a leaf gains by letting light through; a flower's leaves.)
export const CARD2 = {
  root: [0.3, 0.55], full: 0.5, /* (how dark at the root: a tuft, a flower card, whose leaves are all low) */ foot: 0.085, leaf: [1.65, 1.75, 0.78],
  fade: [9, 36], far: [[0.19, 0.196, 0.215], [0.098, 0.096, 0.044]], blend: 0.88, footFar: 2.4,
};
/** LOOK2: what a layer's shader is told of where its instance stands, by its cell: x how open (no canopy dapple there), y how burnt. */
const SITE_VERTEX = '\nattribute vec2 aSite;\nvarying vec2 vOwSite;';
const CARD_FOOT = `
  owNoCanopy = vOwSite.x;
  if (vOwH < ${CARD2.foot} * (1.0 + ${CARD2.footFar.toFixed(1)} * vOwFade) * (0.55 + 0.3 * sin(vOwU * 43.0) + 0.3 * sin(vOwU * 101.0 + 1.0))) discard;`;
const CARD_LEAF = `
  { float owG = max(diffuseColor.r, diffuseColor.b);
    float owLeaf = smoothstep(0.86, 1.0, diffuseColor.g / (owG + 0.001)) * (1.0 - smoothstep(0.16, 0.3, max(owG, diffuseColor.g)));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(${CARD2.leaf.map((n) => n.toFixed(2)).join(', ')}) * (0.032 + min(diffuseColor.g, 0.1)), owLeaf);
    diffuseColor.rgb = mix(diffuseColor.rgb, ${v3s(CARD2.far[1])}, owLeaf * vOwFade * ${CARD2.blend}); }`;
const CARD_FADE = `
  diffuseColor.rgb = mix(diffuseColor.rgb, ${v3s(CARD2.far[0])}, ${CARD2.blend} * vOwFade);`;

/** Flat alpha-cut cards (far grass, wildflowers): tinted per instance, darker at the base. */
function cardMaterial(map, { alphaTest, sway, range, tiles = null }) {
  const ported = kit.on && kit.cardMaterial(map, { alphaTest, sway, range, tiles });
  if (ported) return ported;
  // no alphaToCoverage here: it was tried and thinned the grass blades visibly
  const mat = new THREE.MeshLambertMaterial({ map, alphaTest, side: THREE.DoubleSide });
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uTime: shared.uTime, uWind: shared.uWind, uRange: range, uRider: shared.uRider, uWake: shared.uWake, uRiderDir: shared.uRiderDir });
    if (tiles) shader.uniforms.uTiles = tiles;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${SHRINK_PARS}${WIND_PARS}${PUSH_GLSL}varying float vOwH;${LOOK2 ? '\nvarying float vOwU;\nvarying float vOwFade;' + SITE_VERTEX : ''}${tiles ? `\nattribute float aTile;\nuniform vec4 uTiles[${MAX_TILES}];` : ''}`)
      // an atlas card (the Valley meadow plants, meadowcards.js): the instance's tile, the plant's bounds in it
      .replace('#include <uv_vertex>', tiles ? '#include <uv_vertex>\n  { vec4 owT = uTiles[int(aTile + 0.5)]; vMapUv = mix(owT.xy, owT.zw, uv); }' : '#include <uv_vertex>')
      .replace(
        '#include <begin_vertex>',
        /* glsl */ `
  #include <begin_vertex>
  {
    vec3 o = instanceMatrix[3].xyz;
    transformed *= owShrink(o);
    transformed.xz += owGroundWind(o, uv.y * uv.y * ${sway.toFixed(2)});
    transformed += owPushLocal(transformed, uv.y * uv.y); // grass and flowers lie down under the board
    vOwH = uv.y;${LOOK2 ? '\n    vOwU = uv.x + 0.37 * float(gl_VertexID / 4);\n    vOwSite = aSite;\n    vOwFade = smoothstep(' + CARD2.fade.map((n) => n.toFixed(1)).join(', ') + ', distance(o.xz, cameraPosition.xz));' : ''}
  }
`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying float vOwH;${LOOK2 ? '\nvarying float vOwU;\nvarying float vOwFade;\nvarying vec2 vOwSite;' : ''}`)
      .replace('#include <map_fragment>', `#include <map_fragment>${tiles && PETAL_GROW ? `\n  { ${mipAlpha(PETAL_GROW.toFixed(3), CARD_ANISO)} }` : ''}${LOOK2 ? CARD_FOOT + (tiles ? CARD_LEAF : CARD_FADE) : ''}\n  diffuseColor.rgb *= ${LOOK2 ? `mix(mix(${CARD2.root[tiles ? 1 : 0].toFixed(2)}, 0.95, vOwFade), 1.0, smoothstep(0.0, ${CARD2.full.toFixed(2)}, vOwH))` : 'mix(0.5, 1.0, smoothstep(0.0, 0.6, vOwH))'};${tiles && CLEAR_LIGHT ? PETAL_KNEE : ''}`)
      .replace('#include <color_fragment>', vivid(COVER && (tiles ? COVER.flower : COVER.grass)));
    patchLeafLighting(shader);
  };
  mat.defines = { OW_RANKED: '', OW_FOLIAGE_SHADOW: '' }; // (one shadow tap: env.js)
  mat.customProgramCacheKey = () => 'ow-card2-' + sway + (tiles ? '-tiles' : '') + (tiles && CLEAR_LIGHT ? '-knee' : '') + (LOOK2 ? '-look2' : '');
  return mat;
}

// The scanned plants' cut-out (LOOK2; the <id>_cut.webp files, docs/features/clear-light.md "Second look pass"): alpha under PLANT_CUT is air.
// `grow`: thin leaves average away in the smaller mips, so a photo's alpha is raised by 1 + grow x mip^2, fitted to hold the
// share of the leaf that is kept (the fern's broad fronds hold it by themselves; the grass's seed heads lose 40% by mip 4).
export const PLANT_CUT = 0.45;
const CUT_GROW = { fern_02: 0, grass_medium_01: 0.035 };
const PLANT_ANISO = 4; // (loadProps: the mip an anisotropic read lands in is finer by up to this)
// (`grow`, `aniso`: GLSL text and a number; the mip as the sampler picks it)
const mipAlpha = (grow, aniso) => `vec2 owA = dFdx(vMapUv) * vec2(textureSize(map, 0));
    vec2 owB = dFdy(vMapUv) * vec2(textureSize(map, 0));
    float owP = dot(owA, owA), owQ = dot(owB, owB);
    float owMip = 0.5 * log2(max(max(min(owP, owQ), max(owP, owQ) / ${(aniso * aniso).toFixed(1)}), 1.0));
    diffuseColor.a *= 1.0 + ${grow} * owMip * owMip;`;
const CUT_GLSL = /* glsl */ `
  { ${mipAlpha('uCutGrow', PLANT_ANISO)}
    #ifdef ALPHA_TO_COVERAGE
      diffuseColor.a += 0.5 * fwidth(diffuseColor.a); // (three's own ramp starts at the cut: half a pixel out, so a frond keeps its width)
    #endif
  }`;
// The flower cards likewise. Under their cut the petals averaged away in the small mips: by mip 4 (22 m on a 390-line screen, 33 m on the
// phone's) nearly half of the 20 flowers had under a quarter of their pixels left, by mip 5 70%, so whatever their reach they appeared, coloured, from
// nothing as near as that. Fitted to the atlas: at 0.05 none is by mip 4, a quarter of them by mip 5, and the mean area holds within about a quarter to mip 6.
export const PETAL_GROW = COVER_REACH.petal;
export const CARD_ANISO = 2;

/** LOOK2: a rock, log or stump in a burn (aSite.y): no moss left, soot up its sides, ash lying on what faces up. Of its photo's own light: [scorched, sooty], ash (linear). */
export const BURNT = { stone: [[1.25, 1.18, 1.1], [0.42, 0.405, 0.39]], ash: [0.19, 0.183, 0.174], lie: 0.7 };
const BURNT_GLSL = `
  if (vOwSite.y > 0.0) {
    float owL = dot(diffuseColor.rgb, vec3(0.3333));
    float owSoot = smoothstep(0.32, 0.68, owNoise(vWPos.xz * 1.3 + vWPos.y * vec2(0.9, 1.7)) * 0.7 + owNoise(vWPos.xz * 5.1 + vWPos.y * 3.7) * 0.3 - 0.12 * vOwTop);
    vec3 owBare = owL * mix(${v3s(BURNT.stone[0])}, ${v3s(BURNT.stone[1])}, owSoot);
    owBare = mix(owBare, ${v3s(BURNT.ash)} * (0.45 + 5.0 * owL), ${BURNT.lie} * smoothstep(0.5, 0.95, vOwTop));
    diffuseColor.rgb = mix(diffuseColor.rgb, owBare, vOwSite.y);
  }`;

/**
 * Material for a scanned prop. `plant` props (ferns, grass) are real leaf geometry: they
 * sway, glow when backlit and are tinted per instance; the rest are plain PBR solids.
 */
function propMaterial({ col, nrm, cut = null }, range, plant) {
  const ported = kit.on && kit.propMaterial({ col, nrm, cut }, range, plant);
  if (ported) return ported;
  const params = { map: col, normalMap: nrm, side: plant ? THREE.DoubleSide : THREE.FrontSide };
  if (cut) params.alphaTest = PLANT_CUT;
  const mat = plant ? new THREE.MeshLambertMaterial(params) : new THREE.MeshStandardMaterial({ ...params, roughness: 1, metalness: 0 });
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uTime: shared.uTime, uWind: shared.uWind, uRange: range, uRider: shared.uRider, uWake: shared.uWake, uRiderDir: shared.uRiderDir });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${SHRINK_PARS}${plant ? WIND_PARS + PUSH_GLSL : ''}${plant && CLEAR_LIGHT ? 'varying float vOwRoot;\n' : ''}${LOOK2 ? SITE_VERTEX + (plant ? '' : '\nvarying float vOwTop;') : ''}`)
      .replace(
        '#include <begin_vertex>',
        /* glsl */ `
  #include <begin_vertex>
  {
    vec3 o = instanceMatrix[3].xyz;
    transformed *= owShrink(o);${plant && CLEAR_LIGHT ? '\n    vOwRoot = position.y;' : ''}${LOOK2 ? '\n    vOwSite = aSite;' + (plant ? '' : '\n    vOwTop = normalize(mat3(instanceMatrix) * (normal / vec3(dot(instanceMatrix[0].xyz, instanceMatrix[0].xyz), dot(instanceMatrix[1].xyz, instanceMatrix[1].xyz), dot(instanceMatrix[2].xyz, instanceMatrix[2].xyz)))).y;') : ''}
    ${plant ? 'float owUp = clamp(position.y * 3.0, 0.0, 1.0);\n    transformed.xz += owGroundWind(o, owUp * owUp * 0.5);\n    transformed += owPushLocal(transformed, owUp);' : ''}
  }
`,
      );
    shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_maps>', PACKED_NORMAL);
    if (plant) shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', vivid(COVER && COVER.plant));
    // Clear Light (docs/features/clear-light.md): a fern or tuft is darker where its fronds crowd at the root, so it
    // sits in the ground instead of floating on it (the first 30 cm, down to 0.58 of its colour at the soil)
    if (plant && CLEAR_LIGHT) {
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vOwRoot;')
        .replace('#include <color_fragment>', '#include <color_fragment>\n  diffuseColor.rgb *= mix(0.58, 1.0, smoothstep(0.0, 0.3, vOwRoot));');
    }
    else if (COVER) {
      // rocks, stumps and logs in the cartoon look: the scan read from a coarser mip (smooth, big shapes), a
      // little more colour, and moss on whatever faces up
      const R = COVER.rock;
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <map_fragment>',
        /* glsl */ `
  diffuseColor *= texture2D( map, vMapUv, ${R.bias.toFixed(1)} );
  diffuseColor.rgb = mix( vec3( dot( diffuseColor.rgb, vec3( 0.333 ) ) ), diffuseColor.rgb, ${R.sat.toFixed(2)} ) * ${glcs(R.gain)};
  { float owUp = dot( normalize( vNormal ), normalize( mat3( viewMatrix ) * vec3( 0.0, 1.0, 0.0 ) ) );
    diffuseColor.rgb = mix( diffuseColor.rgb, ${glcs(R.moss)}, ${R.mossy.toFixed(2)} * smoothstep( 0.5, 0.9, owUp ) * smoothstep( 0.42, 0.62, owNoise( vWPos.xz * 1.3 ) ) ); }
`,
      );
    }
    if (cut) {
      shader.uniforms.uCutGrow = cut;
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uCutGrow;')
        .replace('#include <map_fragment>', `#include <map_fragment>${CUT_GLSL}`);
    }
    if (LOOK2) {
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\nvarying vec2 vOwSite;${plant ? '' : '\nvarying float vOwTop;'}`)
        .replace('#include <color_fragment>', `#include <color_fragment>\n  owNoCanopy = vOwSite.x;${plant ? '' : BURNT_GLSL}`);
    }
    if (plant) patchLeafLighting(shader);
    else shader.fragmentShader = shader.fragmentShader.replace('#include <roughnessmap_fragment>', `float roughnessFactor = roughness * texture2D( normalMap, vNormalMapUv ).b;`);
  };
  if (plant) mat.defines = { OW_RANKED: '', OW_FOLIAGE_SHADOW: '' }; // (one shadow tap: env.js)
  else if (COVER) mat.normalScale.setScalar(COVER.rock.normal);
  mat.customProgramCacheKey = () => (plant ? 'ow-prop-plant2' + (CLEAR_LIGHT ? '-root' : '') + (cut ? '-cut' : '') : 'ow-prop-solid') + (LOOK2 ? '-look2' : '');
  return mat;
}

/**
 * The Pixar style's plants and props (src/toon/props.js): painted vertex colours, no textures. `kind`:
 * 'card' (the far grass tufts and the flowers, in a 1 m box: height is position.y), 'plant' (ferns and
 * grass clumps in metres) or 'solid' (rocks, logs, stumps, mushrooms). Same shrink, wind and push as above.
 */
function toonCoverMaterial(kind, range, sway = 1, tinted = false) {
  const ported = kit.on && kit.coverMaterial(kind, range, sway);
  if (ported) return ported;
  const solid = kind === 'solid';
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: solid ? THREE.FrontSide : THREE.DoubleSide });
  const up = kind === 'card' ? 'clamp(position.y, 0.0, 1.0)' : 'clamp(position.y * 3.0, 0.0, 1.0)';
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uTime: shared.uTime, uWind: shared.uWind, uRange: range, uRider: shared.uRider, uWake: shared.uWake, uRiderDir: shared.uRiderDir });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${SHRINK_PARS}${solid ? '' : WIND_PARS + PUSH_GLSL}${tinted ? '\nattribute float aTint;' : ''}${LOOK2 ? SITE_VERTEX : ''}`)
      .replace('#include <color_vertex>', tinted ? '#include <color_vertex>\n  vColor.rgb = mix(color.rgb, vColor.rgb * 1.15, aTint); // only the petals take the instance colour' : '#include <color_vertex>')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
  {
    vec3 o = instanceMatrix[3].xyz;
    transformed *= owShrink(o);${LOOK2 ? '\n    vOwSite = aSite;' : ''}
    ${solid ? '' : `float owUp = ${up};\n    transformed.xz += owGroundWind(o, owUp * owUp * ${sway.toFixed(2)});\n    transformed += owPushLocal(transformed, owUp);`}
  }
`,
      );
    // (LOOK2: a lupine in the open takes no canopy dapple past the real shadows, as the cards beside it do not: it went from dim violet
    // to bright pink as it came within 45 to 34 m)
    if (LOOK2) shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vOwSite;').replace('#include <color_fragment>', '#include <color_fragment>\n  owNoCanopy = vOwSite.x;');
    if (!solid) patchLeafLighting(shader);
  };
  if (!solid) mat.defines = { OW_RANKED: '', OW_FOLIAGE_SHADOW: '' };
  mat.customProgramCacheKey = () => `ow-toon-cover-${kind}-${sway}${tinted ? '-t' : ''}${LOOK2 ? '-look2' : ''}`;
  return mat;
}

/**
 * The low-poly style's ground cover material (paper.js, lowpoly.js): flat paper, a colour per facet from the
 * geometry, no photos and no cut-outs (a blade is a triangle, so nothing is shaded and thrown away).
 * `plant`: sways, lies down under the board, is tinted per instance and ranked like the classic plants;
 * `mode` 'blade' lights it as the ground it stands on (a tuft of single triangles lit per face would
 * flicker), darker at the root; 'flower' also takes the instance tint only on its blossom.
 */
function paperCoverMaterial(range, { plant = false, mode = 'solid', sway = 0.5, card = false } = {}) {
  const ported = kit.on && kit.paperCoverMaterial(range, { plant, mode, sway });
  if (ported) return ported;
  const blade = mode === 'blade' || mode === 'flower';
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: !blade, side: plant ? THREE.DoubleSide : THREE.FrontSide });
  const stem = `vec3(${hex(PAPER.fern[1]).map((n) => n.toFixed(4)).join(', ')})`;
  const eye = `vec3(${hex(PAPER.flower[1]).map((n) => n.toFixed(4)).join(', ')})`;
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uTime: shared.uTime, uWind: shared.uWind, uRange: range, uRider: shared.uRider, uWake: shared.uWake, uRiderDir: shared.uRiderDir });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${SHRINK_PARS}${plant ? WIND_PARS + PUSH_GLSL : ''}varying vec2 vOwUv;`)
      .replace('#include <beginnormal_vertex>', blade ? 'vec3 objectNormal = vec3(0.0, 1.0, 0.0);' : '#include <beginnormal_vertex>')
      .replace(
        '#include <begin_vertex>',
        /* glsl */ `
  #include <begin_vertex>
  {
    vec3 o = instanceMatrix[3].xyz;
    transformed *= owShrink(o);
    vOwUv = uv;
    ${plant ? `float owUp = uv.y;\n    transformed.xz += owGroundWind(o, owUp * owUp * ${sway.toFixed(2)});\n    transformed += owPushLocal(transformed, owUp);` : ''}
  }
`,
      );
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vOwUv;');
    if (mode === 'flower') {
      // the stem its own green and the eye its own yellow: only the petals take the instance's colour
      shader.vertexShader = shader.vertexShader.replace('#include <color_vertex>', `#include <color_vertex>\n  if (uv.x < 0.5) vColor.rgb = ${stem} * color.rgb; else if (uv.x > 1.5) vColor.rgb = ${eye};`);
    }
    if (blade) shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>\n  diffuseColor.rgb *= mix(0.5, 1.05, smoothstep(0.0, 0.8, vOwUv.y))${mode === 'blade' ? ' * vec3(0.6, 0.8, 0.42)' : ''};`);
    if (blade) shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n  normal = normalize( mat3( viewMatrix ) * vec3( 0.0, 1.0, 0.0 ) );');
  };
  if (plant) mat.defines = { OW_RANKED: '', OW_FOLIAGE_SHADOW: '' };
  // (the names tools/gpucost.cjs sorts the ground cover by: 'card' the grass and flower layers, 'plant' the ferns and clumps)
  mat.customProgramCacheKey = () => `ow-paper-${card ? 'card' : plant ? 'plant' : 'prop'}-${mode}-${sway}`;
  return mat;
}

// ---------------------------------------------------------------------------------------------

class Layer {
  /** `colors`: tinted per instance. Tinted layers are the plants, which are also ranked (see SHRINK_PARS). */
  constructor(geometry, material, cap, { castShadow = false, colors = true, tiles = false, site = false } = {}) {
    this.mesh = new THREE.InstancedMesh(geometry, material, cap);
    this.tile = null; // an atlas card's tile per instance (aTile)
    if (tiles) {
      this.tile = new THREE.InstancedBufferAttribute(new Float32Array(cap), 1);
      this.tile.setUsage(THREE.DynamicDrawUsage);
      geometry.setAttribute('aTile', this.tile);
    }
    this.site = null; // LOOK2: how open and how burnt it is where an instance stands (aSite, SITE_VERTEX), its cell's
    if (site && LOOK2) {
      this.site = new THREE.InstancedBufferAttribute(new Float32Array(cap * 2), 2);
      this.site.setUsage(THREE.DynamicDrawUsage);
      geometry.setAttribute('aSite', this.site);
    }
    this.ranked = colors;
    if (colors) {
      this.rank = new THREE.InstancedBufferAttribute(new Float32Array(cap), 1);
      this.rank.setUsage(THREE.DynamicDrawUsage);
      geometry.setAttribute('aRank', this.rank);
    }
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = false; // (casters are this.shadow, below)
    this.mesh.receiveShadow = true;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.cap = cap;
    if (colors) {
      this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
      this.mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    }
    this.n = 0;
    this.nVisible = 0;
    // What the sun sees is a second instanced mesh on the same geometry and material (as forest.js
    // does): the cells whose shadows can land where real shadows are drawn, in view or not. The visible
    // mesh casts nothing. (It used to cast for every rock, log and stump in view out to 140 m, most of
    // them throwing shadows nobody sees: 0.27M to 0.38M triangles a frame, 43% to 74% of the shadow pass.)
    this.shadow = null;
    if (castShadow) {
      const sm = new THREE.InstancedMesh(geometry, material, cap);
      sm.count = 0;
      sm.frustumCulled = false;
      sm.castShadow = true;
      sm.receiveShadow = false;
      sm.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      sm.onBeforeShadow = () => (sm.count = this.ns);
      sm.onAfterShadow = () => (sm.count = 0);
      this.shadow = sm;
      this.ns = 0;
    }
  }
  begin() {
    this.n = this.nVisible = 0;
    if (this.shadow) this.ns = 0;
  }
  /** Append a cell's instances to the shadow casters. */
  pushShadow(part) {
    const room = Math.min(part.n, this.cap - this.ns);
    if (room <= 0) return;
    this.shadow.instanceMatrix.array.set(room === part.n ? part.mats : part.mats.subarray(0, room * 16), this.ns * 16);
    this.ns += room;
  }
  /** Everything pushed so far is in view; what follows only casts shadows. */
  endVisible() {
    this.nVisible = this.n;
  }
  /**
   * Append a cell's packed instances: { mats, cols, n }. `frac` < 1 takes only the
   * leading share of them. A cell's plants are in random order, so position in the cell's
   * list is the rank: the first plant has the longest range, the last the shortest.
   */
  push(part, frac = 1) {
    const room = Math.min(Math.ceil(part.n * frac), this.cap - this.n);
    if (room <= 0) return;
    const all = room === part.n;
    this.mesh.instanceMatrix.array.set(all ? part.mats : part.mats.subarray(0, room * 16), this.n * 16);
    if (this.mesh.instanceColor) this.mesh.instanceColor.array.set(all ? part.cols : part.cols.subarray(0, room * 3), this.n * 3);
    if (this.rank) for (let k = 0; k < room; k++) this.rank.array[this.n + k] = 1 - (k + 0.5) / part.n;
    if (this.tile) {
      if (part.tiles) this.tile.array.set(all ? part.tiles : part.tiles.subarray(0, room), this.n);
      else this.tile.array.fill(0, this.n, this.n + room);
    }
    if (this.site) for (let k = this.n; k < this.n + room; k++) this.site.setXY(k, part.open, part.burn);
    this.n += room;
  }
  /** Upload what was pushed (only the used part of each buffer). */
  end() {
    const mesh = this.mesh;
    mesh.count = this.nVisible;
    mesh.visible = this.n > 0;
    for (const a of [mesh.instanceMatrix, mesh.instanceColor, this.rank, this.tile, this.site]) {
      if (!a || !this.n) continue;
      a.clearUpdateRanges();
      a.addUpdateRange(0, this.n * a.itemSize);
      a.needsUpdate = true;
    }
    if (this.shadow) {
      const a = this.shadow.instanceMatrix;
      this.shadow.visible = this.ns > 0;
      if (this.ns) {
        a.clearUpdateRanges();
        a.addUpdateRange(0, this.ns * 16);
        a.needsUpdate = true;
      }
    }
  }
}

const b64 = (text, Type) => {
  const bin = atob(text);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Type(bytes.buffer);
};

/**
 * Download the scanned props: quantised geometry in props.json plus two textures per
 * material (albedo, and normal xy + roughness). LOOK2 takes a plant's cut-out photo instead of its plain one. Returns { meshes, materials }.
 */
export async function loadProps(base, loader) {
  const manifest = await fetch(base + 'props.json').then((r) => r.json());
  // only what PROP_KINDS draws (props.json still holds the old root mat, which is not downloaded)
  const used = new Set(Object.values(PROP_KINDS).flatMap((k) => k.meshes));
  for (const name of Object.keys(manifest.meshes)) if (!used.has(name)) delete manifest.meshes[name];
  const usedMats = new Set(Object.values(manifest.meshes).map((m) => m.material));
  const materials = {};
  await Promise.all(
    Object.entries(manifest.materials).filter(([name]) => usedMats.has(name)).map(async ([name, files]) => {
      const [col, nrm] = await Promise.all([loader.loadAsync(base + (LOOK2 && files.cut ? files.cut : files.col)), loader.loadAsync(base + files.nrm)]);
      col.colorSpace = THREE.SRGBColorSpace;
      nrm.colorSpace = THREE.NoColorSpace;
      col.anisotropy = nrm.anisotropy = PLANT_ANISO;
      materials[name] = { col, nrm, cut: LOOK2 && files.cut ? { value: CUT_GROW[name] } : null };
    }),
  );
  const meshes = {};
  for (const [name, m] of Object.entries(manifest.meshes)) {
    const geo = new THREE.BufferGeometry();
    const pos = Float32Array.from(b64(m.position, Int16Array), (v) => (v / 32767) * m.scale);
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(b64(m.normal, Int8Array), 3, true));
    geo.setAttribute('uv', new THREE.BufferAttribute(b64(m.uv, Uint16Array), 2, true));
    geo.setIndex(new THREE.BufferAttribute(b64(m.index, m.index32 ? Uint32Array : Uint16Array), 1));
    geo.computeBoundingSphere();
    meshes[name] = { geometry: geo, material: m.material, size: m.size };
  }
  return { meshes, materials };
}

// Which scanned meshes make up each kind of prop, how far each kind is drawn (as a
// multiple of the preset's cover range, capped in metres) and how many instances to allow.
// A full buffer drops whole cells, which shows as plants popping: keep the busiest
// layer under about 85% (tools: the `fill` figures in the culling check, see playtest).
// (the plants' reaches are quality.js COVER_FAR)
const PROP_KINDS = {
  fern: { meshes: ['fern_a', 'fern_b', 'fern_c', 'fern_d'], cap: 1600, plant: true },
  grass3d: { meshes: ['grass_a', 'grass_b', 'grass_c', 'grass_d', 'grass_e'], cap: 1500, plant: true },
  rock: { meshes: ['rock_a', 'rock_b', 'rock_c', 'rock_d', 'rock_e', 'rock_f'], reach: [1.5, 110], cap: 1000, shadow: true }, // (420 until a boulder garden's flanks; since "twice as long" 113 to 156 boulders a garden in z 0 to 31200, 233 at most, about 40 a mesh, slowplan.js: the cap was left at 1000)
  stump: { meshes: ['stump_a', 'stump_b'], reach: [1.5, 110], cap: 80, shadow: true },
  log: { meshes: ['log_a'], reach: [1.5, 110], cap: 160, shadow: true },
  branch: { meshes: ['branch_a', 'branch_b', 'branch_c'], reach: [0.7, 50], cap: 500 },
};
// A scan photographed in deep shade is too dark for this light: the dead trunk samples 3.5%
// linear albedo (stumps and rocks 8%), and across the pale tread at a drop's lip it read as a
// black line. Lifted towards the stumps.
// (LOOK2: the grass clump's photo is a green one under a green tint, 2.5 times darker than the grass cards it stands among: dark weeds)
const ALBEDO_LIFT = { dead_tree_trunk: 1.9, ...(LOOK2 ? { grass_medium_01: 1.8 } : {}) };
// LOOK2: how much deeper a scattered rock is bedded, as a share of its height (on top of the 0.08 of its width it always was).
const ROCK_BED = 0.22;
// LOOK2: spots tried a cell by the water for a bunch of stones or a sedge on its edge (_shoreline).
const SHORE_TRIES = 16;
const SHORE_DEEP = 0.24; // m of water: over physics.js WADE_DEPTH (0.22), where riding in is a wipe-out
const _wl = { level: 0 };
// (roots are not a scan any more: see rootGeometry; drawn as far as the old root mat was)
const ROOT_REACH = [0.85, 60];
const FLOWER_CAP = 12000; // flower cards a frame at full density (a mushroom field wants 6865 at High, 10691 at Ultra's 1.3)
const LUPINE_CAP = 256; // clumps (61 at most seen)
// The mushroom trip's field (tripplan.js, mushrooms.js): how far its mushrooms are drawn is quality.js COVER_FAR;
// here how many of each kind a frame may hold (the busiest layer filled 210 of 900 at High; 3 kinds of
// 72 triangles, 36 in paper: at most 3 x MUSH_LAYER_CAP x 72, about 190k triangles; about 43k measured at the thickest), and the share of the grass, flowers and
// ferns the mushrooms take the place of where the field is whole.
const MUSH_LAYER_CAP = 3000; // (2200 until the owner's "More mushrooms throughout": tripplan.js MUSH_CELL 250 to 330; measured in mushroom-trip.md)
const MUSH_HIGH_REACH = 35.2; // m: High's reach (0.55 x 64), which MUSH_LAYER_CAP was measured at
const MUSH_REPLACE = 1; // (the owner: "When I said Mushroom fild I meant ALL Mushrooms": where the field is whole, no grass, meadow flowers or ferns;
// since "the ground should be covered with flowers and mushrooms" the field's own bright flowers stand with them: tripFlowers, below)
// The mushroom trip's look (docs/features/mushroom-trip.md "The look"): where a style turns to paper on a trip
// (cover.tripTurn: not Low-poly, not the tutorial), a mushroom, rock, stump or log is drawn in paper (lowpoly.js,
// mushrooms.js 'paper') when a hash of where it stands is under tripAt there: one look per object, fixed by where it
// stands, never by time. Into the twin layer 'P' + its key, built ahead of the trip with the tree kit (main.js tripKit:
// buildTripTwins, showTripTwins, dropTripTwins); until they are shown the base layer draws them as launched. Nothing
// else changes: the cell's solids and tops, every draw from its random numbers.
const TWIN = /^(mush|rock|stump|log)\d+$/;
const TWIN_SEED = 6277;
const SPORE_CELLS = 2; // the spores rise from the mushrooms in the cells this many either side of the camera's (60 x 60 m)
// signs of hope in a burn: the colour of the bold daisy cards each species is drawn as (linear tints over a white card)
const HOPE_TINT = { 'red-clover': [1.3, 0.35, 0.75], knapweed: [0.8, 0.4, 1.3], oxeye: [1.25, 1.25, 1.2], scabious: [0.9, 0.7, 1.4], campion: [1.3, 0.55, 1.0] };

/**
 * The tutorial's field (land.js setTutorialField): a trail-marker post beside each lesson rock (and the log), so they can be
 * found from far off ("See that rock?"). Orange and white stripes, 1.8 m tall and 0.08 m wide, a small orange flag on
 * top. One merged mesh, one draw call, built once; a look only (no collider: it stands 1.5 m off the line, clear of the
 * bonk path). null with no field (every other ride: nothing built).
 */
const POST_H = 4.5; // (tall: it has to show from 60 m, over the flowers and above the rider in the chase camera)
const POST_W = 0.2;
const POST_BANDS = 6;
function fieldMarkers() {
  const f = tutorialField();
  const posts = f ? [...f.markers, ...(f.poles || [])] : []; // (and the playground's slalom poles and rock markers, tutorial.js PLAY: the same posts, no collider)
  if (!posts.length) return null;
  const orange = new THREE.Color(0xff5a14);
  const white = new THREE.Color(0xf4f1ea);
  const parts = [];
  const paint = (g, c) => {
    const n = g.attributes.position.count;
    const col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) c.toArray(col, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    return g;
  };
  for (const p of posts) {
    const y0 = groundHeight(p.x, p.z) - 0.1; // (sunk a little: never floating)
    const band = (POST_H + 0.1) / POST_BANDS;
    for (let k = 0; k < POST_BANDS; k++) parts.push(paint(new THREE.BoxGeometry(POST_W, band, POST_W).translate(p.x, y0 + band * (k + 0.5), p.z), k % 2 ? white : orange));
    // the flag: a thin plate off the top of the post, toward the line (seen face on from along it: it is turned a little)
    const toward = p.toward ?? (Math.sign(f.x - p.x) || -1); // (the line runs through the field's middle, along z; a playground post says its own)
    const flag = new THREE.BoxGeometry(1.1, 0.7, 0.02).translate(toward * (0.55 + POST_W / 2), 0, 0).rotateY(-0.5 * toward).translate(p.x, y0 + POST_H + 0.1 - 0.4, p.z);
    parts.push(paint(flag, orange));
  }
  const g = mergeGeometries(parts.map((q) => q.toNonIndexed()));
  const mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, emissive: 0x331100 }));
  mesh.name = 'fieldMarkers';
  mesh.castShadow = true;
  return mesh;
}

export class GroundCover {
  constructor(scene, textures, quality) {
    this.q = quality;
    this.keep = clamp(quality.grassKeep ?? 1, 0.05, 1); // share of the grass objects kept away from the trail (GRASS_THIN)
    this.kind = 'rock'; // crash cause reported by the physics (rocks, stumps and logs)
    this.cells = new CellCache((cx, cz) => this._genCell(cx, cz), 1400, 350);
    this.group = new THREE.Group();
    this.group.name = 'groundcover';
    const posts = fieldMarkers();
    if (posts) this.group.add(posts); // (the tutorial's field only)
    scene.add(this.group);
    this.lastX = NaN; // camera cell the instance buffers were last built around
    this.lastZ = NaN;
    // the camera (position, orientation, field of view) the buffers were last culled for
    this.cullPos = new THREE.Vector3(NaN, 0, 0);
    this.cullQuat = new THREE.Quaternion();
    this.cullFov = 0;
    this.frustum = new THREE.Frustum();
    this.queue = []; // cells still to generate, nearest last
    this.layers = []; // { key, layer, reach }: key names the per-cell instance list it draws
    this.reach = 0; // furthest any layer is drawn
    this.variants = {}; // prop kind -> number of mesh variants available (0 until loaded)
    this.tripTurn = false; // a mushroom trip turns this style's mushrooms, rocks, stumps and logs to paper (main.js; TWIN above)
    this.twins = null; // the trip's paper twin layers: { layers, mats, geos, shown } (buildTripTwins)

    const d = quality.coverDensity;
    const range = { value: coverReach(quality, 'grass') };
    this._addMushrooms(quality);
    if (PAPER_STYLE) {
      // the low-poly style (lowpoly.js): tufts of paper blades, clumps of folded flowers, plain roots; no photos
      this.tiles = { value: [] };
      this.meadow = null;
      this._addLayer('grass', new Layer(bladeTuft(4), paperCoverMaterial(range, { plant: true, mode: 'blade', sway: 1, card: true }), Math.round(26000 * d)), range.value);
      this._addLayer('flowers', new Layer(flowerClump(3), paperCoverMaterial(range, { plant: true, mode: 'flower', sway: 0.8, card: true }), Math.round(5600 * d)), range.value);
      const rootRange = { value: Math.min(ROOT_REACH[1], quality.coverRange * ROOT_REACH[0]) };
      const rootMat = rootMaterial(null, rootRange);
      rootMat.flatShading = true;
      rootMat.color.setRGB(...hex(PAPER_STYLE.paper.wood[1])).multiplyScalar(1.6);
      this._addLayer('roots0', new Layer(rootGeometry(true), rootMat, 128, { colors: false }), rootRange.value);
      return;
    }
    textures.grassCard.colorSpace = THREE.SRGBColorSpace;
    textures.grassCard.anisotropy = 2;
    if (KIT === 'pixar') this._addLayer('grass', new Layer(grassGeometry(), toonCoverMaterial('card', range, 0.5), Math.round(26000 * d)), range.value); // the Pixar style: tufts of blades
    else this._addLayer('grass', new Layer(crossCardGeometry(3), cardMaterial(textures.grassCard, { alphaTest: 0.32, sway: 1, range }), Math.round(26000 * d), { site: true }), range.value);
    // the flower cards draw from an atlas: tile 0, the whole procedural daisy texture, until the Valley
    // meadow plants arrive (addMeadowCards; meadowcards.js), then a baked plant per instance
    this.tiles = { value: Array.from({ length: MAX_TILES }, () => new THREE.Vector4(0, 0, 1, 1)) };
    this.meadow = null; // { kinds, tiles } once the Valley cards are in
    const petals = { value: coverReach(quality, 'flowers') }; // (further than the grass: they have a colour, quality.js COVER_FAR)
    // (5600 a frame at full density: 5000 until a mushroom field's flowers, tripFlowers, filled 90% of it at Ultra)
    if (KIT === 'pixar') this._addLayer('flowers', new Layer(toonFlowerGeometry(), toonCoverMaterial('card', range, 0.35, true), Math.round(5600 * d)), range.value);
    else this._addLayer('flowers', new Layer(crossCardGeometry(2), cardMaterial(flowerTexture(), { alphaTest: 0.45, sway: 0.8, range: petals, tiles: this.tiles }), Math.round(FLOWER_CAP * d), { tiles: true, site: true }), petals.value);
    const rootRange = { value: Math.min(ROOT_REACH[1], quality.coverRange * ROOT_REACH[0]) };
    this._addLayer('roots0', new Layer(LOOK2 && textures.bark?.map ? rootGeometry2() : rootGeometry(), rootMaterial(textures.bark, rootRange), 128, { colors: false }), rootRange.value);
  }

  /**
   * The mushroom trip's field (tripplan.js; docs/features/mushroom-trip.md): a layer per kind of mushroom (mushrooms.js,
   * in this style's look) and the spores. Built on every page (empty until a field is near: nothing is drawn, the
   * buffers are small); ?tripscale=<n> (quality.tripScale) how many times its smallest size they grow by the gate.
   */
  _addMushrooms(quality) {
    this.tripGrow = quality.tripScale > 0 ? quality.tripScale : TRIP_GROW;
    const look = PAPER_STYLE ? 'paper' : ART ? 'vivid' : 'default';
    const range = { value: coverReach(quality, 'mush') };
    this.mushRange = range; // (and the trip's paper twins: buildTripTwins)
    const mat = mushroomMaterial(range, SHRINK_PARS, { flat: !!PAPER_STYLE });
    // (a denser or longer-reaching preset holds more: Ultra's 1.3 x and 44 m filled 3 x 3000 of 3000 at High's cap)
    const cap = Math.round(MUSH_LAYER_CAP * Math.max(Math.min(1, quality.coverDensity), quality.coverDensity * (range.value / MUSH_HIGH_REACH) ** 2));
    this.mushCap = cap;
    mushroomGeometries(look).forEach(({ geometry }, k) => this._addLayer(`mush${k}`, new Layer(geometry, mat, cap), range.value));
    this.spores = new Spores(look);
    this.group.add(this.spores.points);
  }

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

  _addLayer(key, layer, reach) {
    this.layers.push({ key, layer, reach, twin: TWIN.test(key) ? 'P' + key : null });
    this.reach = Math.max(this.reach, reach);
    this.group.add(layer.mesh);
    if (layer.shadow) this.group.add(layer.shadow);
  }

  /**
   * Clear Light's lupines (docs/features/clear-light.md; Codex's Forest Light clump, tools/lupine.py): two painted
   * flower spikes on one instanced mesh, at most `LUPINE_CAP` clumps (their reach: quality.js COVER_FAR). The vertex-colour plant shader
   * gives them the wind, the board's wake and the distance fade. Optional: without the download there are none.
   */
  addLupines(m) {
    if (!CLEAR_LIGHT || this.lupines) return;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(b64(m.position, Int16Array), 3, true));
    geo.setAttribute('normal', new THREE.BufferAttribute(b64(m.normal, Int8Array), 3, true));
    geo.setAttribute('color', new THREE.BufferAttribute(b64(m.color, Uint8Array), 3, true));
    geo.setIndex(new THREE.BufferAttribute(b64(m.index, Uint16Array), 1));
    const range = { value: coverReach(this.q, 'lupine') };
    this._addLayer('lupine', new Layer(geo, toonCoverMaterial('plant', range, 0.39), LUPINE_CAP, { site: true }), range.value);
    this.lupines = true;
    this.cells.clear(); // (as the props and the meadow cards do: cells built before have none)
    this.lastX = NaN;
  }

  /** Add the scanned props once they have downloaded (see loadProps). */
  addProps({ meshes, materials }) {
    const built = new Map();
    for (const [kind, spec] of Object.entries(PROP_KINDS)) {
      const reach = spec.plant ? coverReach(this.q, kind) : Math.min(spec.reach[1], this.q.coverRange * spec.reach[0]);
      const range = { value: reach };
      spec.meshes.forEach((name, i) => {
        const m = meshes[name];
        const key = m.material + (spec.plant ? ':plant' : '') + ':' + reach + (PAPER_STYLE ? ':' + kind : '');
        if (!built.has(key)) {
          const mat = PAPER_STYLE ? paperCoverMaterial(range, { plant: !!spec.plant, mode: kind === 'grass3d' ? 'blade' : 'solid' }) // (the low-poly style's paper, src/world/lowpoly.js: no materials of its own)
            : materials[m.material].toon ? toonCoverMaterial(spec.plant ? 'plant' : 'solid', range, 0.5) // (toon: the Pixar style's, src/toon/props.js)
            : propMaterial(materials[m.material], range, !!spec.plant);
          // LOOK2: a rock, stump or log casts from the side the sun is on, not (three's default) from its far side, which lies on the
          // ground: the shadow's own bias (about 13 cm) then lit a strip along its foot, and it stood clear of its shadow
          if (LOOK2 && spec.shadow) mat.shadowSide = THREE.FrontSide;
          mat.color.setScalar(ALBEDO_LIFT[m.material] || 1);
          if (mat.alphaTest > 0 && this.q.msaa > 0) mat.alphaToCoverage = true; // (LOOK2's cut-out plants: a smooth edge, as main.js gives the trees' leaves)
          built.set(key, mat);
        }
        const cap = Math.round((spec.cap * (spec.plant ? this.q.coverDensity : 1)) / spec.meshes.length) + 8;
        this._addLayer(`${kind}${i}`, new Layer(m.geometry, built.get(key), cap, { castShadow: !!spec.shadow, colors: !!spec.plant, site: true }), reach);
      });
      this.variants[kind] = spec.meshes.length;
    }
    // sizes the placement code needs to scale props to the world
    this.rockSpan = PROP_KINDS.rock.meshes.map((n) => Math.max(meshes[n].size[0], meshes[n].size[2]));
    this.logLength = meshes.log_a.size[0]; // (the low-poly log is built to the scan's length and radius: a fallen trunk's colliders are laid out by them)
    this.logRadius = meshes.log_a.size[1] / 2;
    // full extents (x, y, z; origin at the bottom centre) for fitting meshes to the trail obstacles
    this.rockSize = PROP_KINDS.rock.meshes.map((n) => meshes[n].size);
    this.stumpH = PROP_KINDS.stump.meshes.map((n) => meshes[n].size[1]); // (a stump's height, for its top: `tops`)
    this.cells.clear(); // cells generated before the props arrived have none in them
    this.lastX = NaN;
  }

  /**
   * Swap the Valley meadow plants in (meadowcards.js, docs/features/valley-cards.md): the flower cards'
   * map becomes the baked atlas (the same material: no recompile) and each card shows one plant.
   */
  addMeadowCards(texture, manifest) {
    const kinds = meadowKinds(manifest);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = CARD_ANISO;
    const layer = this.layers.find((l) => l.key === 'flowers').layer;
    const old = layer.mesh.material.map;
    layer.mesh.material.map = texture;
    old.dispose();
    manifest.tiles.forEach((t, i) => this.tiles.value[i].set(t.uv[0], t.uv[1], t.uv[2], t.uv[3]));
    this.meadow = { kinds, tiles: manifest.tiles };
    this.cells.clear(); // cells generated before have the daisies
    this.lastX = NaN;
  }

  _genCell(cx, cz) {
    const rng = makeRng(hash2i(cx, cz, 4242));
    const vrng = makeRng(hash2i(cx, cz, 5151)); // the verge band's own draws: moving plants into it never moves a boulder, log or stump (they share rng)
    const x0 = cx * CELL;
    const z0 = cz * CELL;
    const d = this.q.coverDensity;
    const V = this.variants;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const q2 = new THREE.Quaternion();
    const e = new THREE.Euler();
    const v = new THREE.Vector3();
    const s = new THREE.Vector3();
    const s2 = new THREE.Vector3();
    const col = new THREE.Color();
    const parts = {};
    const part = (key) => parts[key] || (parts[key] = { mats: [], cols: [], tiles: null });
    /** Add an instance to a layer's list from the scratch position / rotation / scale. */
    const put = (key, tint, tile = -1, hope = false) => {
      const plant = key === 'lupine' || key === 'grass' || key === 'flowers' || key.startsWith('fern') || key.startsWith('grass3d');
      if (plant && !hope) {
        // thinned (GRASS_THIN): clear() decided; the kept ones grow (the flowers grew before their overhang check)
        if (thinned) return;
        if (key !== 'flowers' && grow !== 1) s.set(s.x * grow, s.y * growH, s.z * grow);
      }
      // a burnt forest (burnplan.js) has no grass, flowers or ferns: as many go as it is burnt there (a hash of where; no draw from rng, so nothing else moves)
      if (!hope && plant && hash2i(Math.floor(v.x * 32), Math.floor(v.z * 32), 7718) / 4294967296 < burnAt(v.x, v.z)) return;
      // the mushroom trip's field (tripplan.js) takes the place of a share of them: likewise a hash of where, no draw from rng
      if (!hope && plant && trip && hash2i(Math.floor(v.x * 32), Math.floor(v.z * 32), 9917) / 4294967296 < MUSH_REPLACE * fieldAt(v.x, v.z)) return;
      const p = part(this.tripTurn && trip && TWIN.test(key) && hash2i(Math.floor(v.x * 16), Math.floor(v.z * 16), TWIN_SEED) / 4294967296 < tripAt(v.z) ? 'P' + key : key);
      m.compose(v, q, s);
      for (let i = 0; i < 16; i++) p.mats.push(m.elements[i]);
      if (tint) p.cols.push(tint.r, tint.g, tint.b);
      if (tile >= 0) (p.tiles || (p.tiles = [])).push(tile); // (an atlas card's tile: kept in step with mats, burnt ones skipped together)
    };
    const pickVariant = (kind) => `${kind}${Math.floor(rng() * V[kind])}`;
    const solids = []; // x, z, r triples
    const tops = []; // the world height of each one's top (one per triple): physics.js holds a leaning body only against what stands above it

    const trip = tripZone(z0 + CELL / 2, CELL); // (a mushroom field near: tripplan.js; null on almost every cell)
    const mush = []; // x, y, z of each mushroom's cap top (the spores' sources)
    const field = tutorialField() !== null; // (the tutorial's field is laid: land.js setTutorialField; never in any other ride, and then nothing below changes)
    let fieldIn = 0; // (the last clear spot's: 1 on the field, where the grass is kept short)
    const dens = treeDensity(x0 + CELL / 2, z0 + CELL / 2);
    const gran = granite(x0 + CELL / 2, z0 + CELL / 2); // a Sidewinder's hillside: grit and boulders, little that grows
    const open = (1 - dens) * (1 - 0.85 * gran);
    const bio = biome(x0 + CELL / 2, z0 + CELL / 2);

    /** Random spot in the cell at least minTrail from the trail centre (or null). Leaves the trail query in _nt. */
    // `verge` (the default since the owner tried it: "That is better"; ?speedfx=0, quality.vergeBias 0, turns it
    // off): that share of a plant kind's spots is moved into the band beside the tread, from its own clear
    // margin out to VERGE_BAND more. Its draws come from vrng, so every solid (and every other spot) stays where it was. Nothing is added, so no buffer grows; what
    // passes close is what gives the sense of speed (docs/features/speed-feel.md).
    const bias = this.q.vergeBias || 0;
    const keep = this.keep;
    const near = Math.max(keep, this.q.grassNear ?? GRASS_NEAR); // the share kept beside the trail (never under the far share)
    const thinNear = this.q.grassThin || GRASS_THIN;
    const [gw, gh] = this.q.grassGrow || [GRASS_GROW, GRASS_GROW_H];
    let thinned = false; // the last clear(.., thin) dropped its plant (GRASS_THIN)
    let grow = 1; // and, if kept, how much wider (grow) and taller (growH) it is drawn
    let growH = 1;
    const spot = (minTrail, verge = false, thin = false) => {
      let x = x0 + rng() * CELL;
      const z = z0 + rng() * CELL;
      if (verge && bias > 0 && vrng() < bias) {
        const dx = trailDX(z);
        const xv = trailX(z) + (vrng() < 0.5 ? -1 : 1) * (minTrail + 0.05 + vrng() * VERGE_BAND) * Math.sqrt(1 + dx * dx);
        if (xv >= x0 && xv < x0 + CELL) x = xv; // (the trail is not in this cell: the spot stays where it fell)
      }
      return clear(x, z, minTrail, thin);
    };
    /**
     * Is (x, z) somewhere a plant may stand (see spot)? Sets v and _nt if so. With `thin` it also decides
     * whether the plant is thinned out (GRASS_THIN): a dropped one still counts as a spot, so every draw
     * after it is made as before, but its ground height is not looked up.
     */
    const clear = (x, z, minTrail, thin = false) => {
      thinned = false;
      grow = growH = 1;
      // the tutorial's field (land.js setTutorialField; 0 everywhere else): only the plants (`thin`), none round a lesson rock
      if (field) {
        const fc = tutorialFieldCover(x, z);
        if (fc === 2 || (fc === 1 && !thin)) return null;
        fieldIn = fc;
      }
      nearestTrail(x, z, _nt);
      const dd = dirtDistance(x, z, _nt);
      if (dd < minTrail || waterAt(x, z) < 0.6 || cabinDistance(x, z) < 5.5) return null; // nor in the water, nor indoors
      if (Math.abs(_nt.d) < 4 && signDistance(x, z) < 0.9) return null; // nor round the foot of a warning sign
      if (landmarkDistance(x, z) < 0.6) return null; // nor inside a landmark or on its pad
      if (skillDistance(x, z) < 0.3) return null; // nor under a skills feature, or in the lanes on and off it
      if (inBrush(x, z)) return null; // nor in a brush run's field: the bushes are all there is (forest.js), no double planting
      if (rockDistance(x, z) < 0.25) return null; // nor inside a boulder (slowplan.js)
      if (sceneClear(x, z) < 1 && (!thin || sceneBare(x, z))) return null; // nor a prop in a side trail's destination clearing (destplan.js), nor a plant in a bare yard
      if (thin && (keep < 1 || near < 1)) {
        const k = near - (near - keep) * smoothstep(thinNear[0], thinNear[1], dd);
        if (hash2i(Math.floor(x * 29), Math.floor(z * 29), 3301) / 4294967296 >= k) {
          thinned = true;
          return v.set(x, 0, z);
        }
        grow = k ** -gw;
        growH = k ** -gh;
      }
      return v.set(x, groundHeight(x, z), z);
    };
    const yawQ = (yaw) => q.setFromAxisAngle(UP, yaw);
    const grassTint = () => {
      const dry = rng();
      if (LOOK2) {
        // the colour of the ground it stands on (terrain.js meadowTone), give or take a blade; the same two draws
        const k = clamp(meadowTone(v.x, v.z) + (dry - 0.5) * 0.5, 0, 1);
        const g = smoothstep(GROUND2.wood[1], GROUND2.wood[2], open); // (mossy under trees, as the ground there)
        return col.setRGB(0.3 + g * (0.06 + k * 0.3), 0.42 + k * 0.15 * g, 0.09 + g * (0.04 + k * 0.09)).multiplyScalar(0.92 + rng() * 0.34);
      }
      return col.setRGB(0.3 + dry * 0.3, 0.46 + dry * 0.16, 0.1 + dry * 0.07).multiplyScalar(0.85 + rng() * 0.5);
    };

    // grass cards: thick in clearings and along the sunny trail verge, thin under canopy
    const nGrass = Math.round((26 + open * 300) * d);
    for (let i = 0; i < nGrass; i++) {
      // a clear margin beside the tread: blades leaning over the edge hid the trail
      if (!spot(TRAIL_HALF_WIDTH + 0.45, true, true)) continue;
      const ad = Math.abs(_nt.d);
      const verge = 1 - smoothstep(1.3, 3.5, ad);
      if (rng() > 0.25 + open * 0.75 + verge * 0.3) continue;
      const h = (0.28 + rng() * 0.42) * (0.7 + open * 0.6) * (1 - verge * 0.35 * (ad < 1.4 ? 1 : 0)) * (fieldIn === 1 ? FIELD_GRASS : 1);
      const w = 0.55 + rng() * 0.5;
      v.y -= 0.03;
      yawQ(rng() * 6.283);
      s.set(w, h, w);
      put('grass', grassTint());
    }

    // Clear Light's lupines (Codex's): small colonies on the shoulder, from a stream of their own (bloom), so no
    // rock, plant, tree or collider moves; the same clearances as grass (water, signs, rocks, the tread), none in the lesson
    if (this.lupines && !field && gran < 0.2) {
      const bloom = makeRng(hash2i(cx, cz, 7821));
      for (let i = 0; i < 3; i++) {
        const z = z0 + bloom() * CELL;
        const dx = trailDX(z);
        const x = trailX(z) + (bloom() < 0.5 ? -1 : 1) * (1.48 + bloom() * 1.65) * Math.hypot(1, dx);
        if (x < x0 || x >= x0 + CELL || bloom() > 0.54 + open * 0.35) continue;
        const tint = bloom();
        const count = Math.ceil((1.4 + bloom() * 3) * d);
        for (let j = 0; j < count; j++) {
          const a = j * 2.4;
          if (!clear(x + Math.cos(a) * j * 0.18, z + Math.sin(a) * j * 0.24, TRAIL_HALF_WIDTH + 0.52, true)) continue;
          yawQ(bloom() * Math.PI * 2);
          s.setScalar(0.64 + bloom() * 0.6);
          put('lupine', col.setRGB(0.67 + tint * 1.12, 0.86 + bloom() * 0.25, 1.18 - tint * 0.37));
        }
      }
    }

    // wildflowers in the meadows
    const nFlower = Math.round(Math.max(0, open - 0.35) * 70 * d);
    const palette = [[1, 1, 1], [1, 0.86, 0.3], [0.78, 0.6, 1], [1, 0.62, 0.7]];
    const tint = palette[Math.floor(rng() * palette.length)];
    // The Valley meadow plants (meadowcards.js) take their species and size from a stream of their own,
    // so the cell's rng draws, and with them every rock, log and collider after this, are the same either way.
    const M = this.meadow;
    let mrng = null;
    let mix = null;
    if (M && nFlower > 0) {
      mrng = makeRng(hash2i(cx, cz, 6161));
      const zc = z0 + CELL / 2;
      const pl = placeAt(Math.round(zc / PLACE_PERIOD));
      const rich = !!pl && (pl.type === 'meadow' || pl.type === 'greatlake') && Math.abs(zc - pl.s0) < (pl.half || 100) + 60;
      mix = cellMix(mrng, M.kinds, rich);
    }
    for (let i = 0; i < nFlower; i++) {
      if (!spot(TRAIL_HALF_WIDTH + 0.3, false, true)) continue;
      yawQ(rng() * 6.283);
      s.setScalar(0.35 + rng() * 0.3);
      const b = 0.85 + rng() * 0.3;
      if (!M) {
        s.set(s.x * grow, s.y * growH, s.z * grow); // (thinned: GRASS_THIN)
        put('flowers', col.setRGB(tint[0] * b, tint[1] * b, tint[2] * b));
        continue;
      }
      // With the Valley cards a share is moved into the verge band beside the tread, as grass and ferns are, but
      // by draws from mrng after the spot is found: rng and vrng run exactly as without them (the colliders stay put).
      if (bias > 0 && mrng() < bias) {
        const px = v.x;
        const pz = v.z;
        const dx = trailDX(pz);
        const xv = trailX(pz) + (mrng() < 0.5 ? -1 : 1) * (TRAIL_HALF_WIDTH + 0.35 + mrng() * VERGE_BAND) * Math.sqrt(1 + dx * dx);
        if (!(xv >= x0 && xv < x0 + CELL && clear(xv, pz, TRAIL_HALF_WIDTH + 0.3, true))) clear(px, pz, TRAIL_HALF_WIDTH + 0.3, true);
      }
      const k = plantTile(mrng, mix);
      const kind = M.tiles[k].kind;
      let [w, h] = M.tiles[k].size;
      let sc = (kind === 'grass' ? GRASS_SCALE : CARD_SCALE) * (0.75 + mrng() * 0.5);
      if (kind === 'daisy') {
        sc = DAISY_W[0] + mrng() * (DAISY_W[1] - DAISY_W[0]);
        h /= w;
        w = 1;
      }
      // thinned (GRASS_THIN): the kept ones grow, before the overhang check
      sc *= grow;
      h *= growH / grow;
      // a clump is up to 2.7 m wide: never let it reach over the tread (the old daisies overhung 0.1 m at most)
      const room = dirtDistance(v.x, v.z, _nt) - TRAIL_HALF_WIDTH + 0.1 - 0.08;
      if ((w * sc) / 2 > room) sc = Math.max(0, (2 * room) / w);
      s.set(w * sc, h * sc, w * sc);
      const g = 0.9 + (b - 1) * 0.6; // (the plant's own colours: only a little brightness from the old draw)
      if (kind === 'daisy') col.setRGB(tint[0] * b, tint[1] * b, tint[2] * b); // (the old cards' colour, the cell's palette pick)
      else col.setRGB(g, g, g);
      put('flowers', col, k);
    }

    // signs of hope in a burn (burnplan.js hopeFlowers): a few bright flowers just off the tread. No draw
    // from rng or vrng: nothing else moves. Bigger and brighter than the meadow's, to stand out on the char.
    const hz = burnZone(z0 + CELL / 2, CELL);
    if (hz) {
      for (const f of hopeFlowers(hz)) {
        if (f.x < x0 || f.x >= x0 + CELL || f.z < z0 || f.z >= z0 + CELL) continue;
        nearestTrail(f.x, f.z, _nt);
        const room = dirtDistance(f.x, f.z, _nt) - TRAIL_HALF_WIDTH + 0.1 - 0.08; // (the overhang rule of the meadow cards)
        v.set(f.x, groundHeight(f.x, f.z) - 0.02, f.z);
        yawQ(f.seed * 6.283);
        // the bold daisy card (the scanned plants' heads are too fine to find on the char), in the colour of its species
        const [r, g, bl] = HOPE_TINT[f.species] || HOPE_TINT['red-clover'];
        s.setScalar(Math.min(f.size + 0.3, 2 * room)); // 1.1 to 1.4 m wide (the old card is 1 m square, the atlas daisy 1 x 0.5: same look)
        if (M && M.kinds.daisy.length) s.y *= 0.5;
        put('flowers', col.setRGB(r, g, bl), M ? (M.kinds.daisy.length ? M.kinds.daisy[0] : 0) : -1, true);
      }
    }

    // The mushroom trip's field (tripplan.js tripMushrooms): its own stream of numbers, no draw from rng, vrng or mrng,
    // nothing in `solids` or `tops` (no collider: decor of 8 to 40 cm), so every rock, log, stump and plant stays put.
    // Each one's size is fixed by where it stands. Kept out of water, yards, signs, landmarks, skills, brush and boulders.
    // With them, bright flower cards over the whole floor (tripFlowers: the bold daisy card in a rainbow tint, as the hope flowers).
    const card = M ? (M.kinds.daisy.length ? M.kinds.daisy[0] : 0) : -1;
    if (trip) {
      for (const m of tripMushrooms(x0, z0, CELL, { density: d, grow: this.tripGrow })) {
        if (!clear(m.x, m.z, 0)) continue;
        v.y -= 0.03 * m.h;
        q.setFromEuler(e.set((m.tint - 1) * 0.5, m.yaw, (m.tint - 1) * 0.4)); // (a little lean, from the tint's number: no new draw)
        s.setScalar(m.h);
        put(`mush${m.kind}`, col.setRGB(m.hue[0], m.hue[1], m.hue[2]).multiplyScalar(m.tint)); // (its cap that hue: mushrooms.js)
        mush.push(v.x, v.y + m.h, v.z); // (where its cap's top is: the spores rise from there)
      }
      for (const f of tripFlowers(x0, z0, CELL, { density: d })) {
        if (!clear(f.x, f.z, 0)) continue;
        v.y -= 0.02;
        yawQ(f.yaw);
        s.set(f.w, f.w * (M && M.kinds.daisy.length ? 0.5 : 1), f.w); // (the atlas daisy is 1 x 0.5)
        put('flowers', col.setRGB(f.rgb[0], f.rgb[1], f.rgb[2]), card, true);
      }
    }

    if (V.fern) {
      // ferns love the shade
      const nFern = Math.round((6 + dens * 26) * d * (bio < 0.3 ? 1 : 0.6) * (1 - 0.85 * gran));
      for (let i = 0; i < nFern; i++) {
        if (!spot(TRAIL_HALF_WIDTH + 0.6, true, true) || fieldIn === 1) continue; // (no ferns on the tutorial's field)
        v.y -= 0.02;
        yawQ(rng() * 6.283);
        const sc = 1.0 + rng() * 1.1;
        s.set(sc, sc * (0.85 + rng() * 0.4), sc);
        const g = 0.62 + rng() * 0.33;
        put(pickVariant('fern'), col.setRGB(g * (0.85 + rng() * 0.2), g, g * (0.8 + rng() * 0.2)));
      }

      // scanned grass clumps close up, wherever the cards say there is grass
      const nClump = Math.round((10 + open * 70) * d);
      for (let i = 0; i < nClump; i++) {
        if (!spot(TRAIL_HALF_WIDTH + 0.4, true, true) || fieldIn === 1) continue; // (nor the big clumps: the tutorial's field is short grass)
        const verge = 1 - smoothstep(1.3, 3.5, Math.abs(_nt.d));
        if (rng() > 0.2 + open * 0.8 + verge * 0.35) continue;
        v.y -= 0.01;
        yawQ(rng() * 6.283);
        const sc = 1.5 + rng() * 1.6;
        s.set(sc, sc * (0.8 + rng() * 0.5), sc);
        put(pickVariant('grass3d'), grassTint().multiplyScalar(1.5));
      }

      // rocks: mostly small, the odd boulder
      const nRock = (rng() < 0.75 ? Math.floor(rng() * 3.2) : 0) + (gran > 0.5 ? 2 : 0);
      for (let i = 0; i < nRock; i++) {
        const size = rng() < 0.18 + 0.27 * gran ? 1.3 + rng() * 1.7 : 0.25 + rng() * 0.6;
        if (!spot(TRAIL_HALF_WIDTH + 0.35 + size * 0.6)) continue;
        const k = Math.floor(rng() * V.rock);
        v.y -= size * 0.08;
        q.setFromEuler(e.set((rng() - 0.5) * 0.3, rng() * 6.283, (rng() - 0.5) * 0.3));
        s.setScalar(size / this.rockSpan[k]);
        const tall = (this.rockSize[k][1] * size) / this.rockSpan[k];
        const top = v.y + tall; // (what the physics is told: the same with and without LOOK2)
        if (LOOK2) {
          // bedded in the ground: turned to the slope, and ROCK_BED of its height deeper, so its undercut foot and the edge
          // its lean lifts are in the soil (it stood on one corner over its own shadow). A solid one is that much taller
          // instead of lower: what shows of it still reaches the top the physics holds a body against.
          const r = size * 0.35;
          const y = top - tall + size * 0.08; // (the ground at its middle)
          const [xa, xb, za, zb] = [groundHeight(v.x - r, v.z), groundHeight(v.x + r, v.z), groundHeight(v.x, v.z - r), groundHeight(v.x, v.z + r)];
          q.premultiply(q2.setFromUnitVectors(UP, s2.set((xa - xb) / (2 * r), 1, (za - zb) / (2 * r)).normalize()));
          const hump = clamp(y - Math.min((xa + xb) / 2, (za + zb) / 2), 0, 0.3 * tall); // (on a hump the ground falls away from under its rim)
          const deep = ROCK_BED * tall + hump;
          if (size > 0.5) s.y *= 1 + deep / tall;
          v.y -= deep;
        }
        put(`rock${k}`);
        if (size > 0.5) {
          solids.push(v.x, v.z, size * 0.4);
          tops.push(top);
        }
      }

      // stumps where the forest has been thinned
      if (rng() < 0.05 + dens * 0.07 && spot(TRAIL_HALF_WIDTH + 1.6)) {
        const sc = 0.7 + rng() * 0.6;
        v.y -= 0.06 * sc;
        yawQ(rng() * 6.283);
        s.setScalar(sc);
        const stump = pickVariant('stump');
        put(stump);
        solids.push(v.x, v.z, 0.36 * sc);
        tops.push(v.y + this.stumpH[+stump.slice(5)] * sc);
      }

      // fallen trunks lie along the slope
      if (rng() < 0.16 + dens * 0.14) {
        const sc = 1.3 + rng() * 1.5;
        const len = this.logLength * sc;
        if (spot(TRAIL_HALF_WIDTH + 1 + len * 0.5)) {
          const yaw = rng() * 6.283;
          const dx = Math.sin(yaw);
          const dz = Math.cos(yaw);
          const hA = groundHeight(v.x - dx * len * 0.5, v.z - dz * len * 0.5);
          const hB = groundHeight(v.x + dx * len * 0.5, v.z + dz * len * 0.5);
          // the scan's long axis is +X: turn it to face (dx, dz), then pitch it to the slope
          yawQ(yaw - Math.PI / 2);
          q.multiply(q2.setFromAxisAngle(s.set(0, 0, 1), Math.atan2(hB - hA, len)));
          const r = this.logRadius * sc;
          const cxl = v.x;
          const czl = v.z;
          v.y = (hA + hB) / 2 - r * 0.25;
          s.setScalar(sc);
          put('log0');
          const nSeg = Math.ceil(len / (r * 2.2));
          for (let k = 0; k <= nSeg; k++) {
            solids.push(cxl + dx * len * (k / nSeg - 0.5), czl + dz * len * (k / nSeg - 0.5), r * 0.9);
            tops.push(v.y + 2 * r); // (lying on the ground: a body goes over it)
          }
        }
      }

      // windfall: dry branches on the forest floor, kept off the tread
      const nBranch = Math.floor(rng() * (1 + dens * 4));
      for (let i = 0; i < nBranch; i++) {
        if (!spot(TRAIL_HALF_WIDTH + 0.9)) continue;
        v.y -= 0.02;
        q.setFromEuler(e.set((rng() - 0.5) * 0.25, rng() * 6.283, (rng() - 0.5) * 0.25));
        s.setScalar(0.9 + rng() * 0.9);
        put(pickVariant('branch'));
      }

      // roots surfacing at the edge of the tread
      if (rng() < 0.1 + dens * 0.16) {
        const x = x0 + rng() * CELL;
        const z = z0 + rng() * CELL;
        nearestTrail(x, z, _nt);
        const ad = Math.abs(_nt.d);
        // (this was `ad > 0.5`, and dirtDistance is from the centre line: a scanned mat could
        // lie on the tread, where the wheel did not feel it)
        if (ad > TRAIL_HALF_WIDTH + 0.3 && ad < 2.4 && dirtDistance(x, z, _nt) > TRAIL_HALF_WIDTH + 0.3) {
          // lying along the edge (the bundle is only ~0.5 m deep across it), so none reaches the
          // tread, where a root the wheel does not feel would break the two halves' agreement
          v.set(x, groundHeight(x, z) - 0.015, z);
          yawQ(trailHeading(_nt.s) + Math.PI / 2 + (rng() - 0.5) * 0.4);
          s.set(0.5 + rng() * 0.3, 0.6 + rng() * 0.4, 0.7);
          put('roots0');
        }
      }

      // Rocks and root mats ON the tread, exactly where land.js says the wheel meets them
      // (obstacleAt). A rock scan is stretched to the obstacle's footprint and sunk until its
      // top is the obstacle's height; a root is rootGeometry, fitted the same way. They are ridden over, so they are not in `solids`.
      for (const o of sideObstacles(z0 - 2, z0 + CELL + 2, trailObstacles(z0 - 2, z0 + CELL + 2))) { // (and a side trail's: world/sidetrailplan.js)
        if (o.x < x0 || o.x >= x0 + CELL || o.z < z0 || o.z >= z0 + CELL) continue;
        if (o.type !== 'rock') {
          // roots (rootGeometry): the top of the main one is o.h over the centre, and the bundle
          // is rolled and pitched to the ground under its ends so neither end floats
          const ax = o.cos;
          const az = -o.sin;
          const g = (along, across) => groundHeight(o.x + o.sin * along + ax * across, o.z + o.cos * along + az * across);
          yawQ(o.yaw)
            .multiply(q2.setFromAxisAngle(Z_AXIS, Math.atan2(g(0, o.b) - g(0, -o.b), 2 * o.b)))
            .multiply(q2.setFromAxisAngle(X_AXIS, -Math.atan2(g(o.a, 0) - g(-o.a, 0), 2 * o.a)));
          v.set(o.x, g(0, 0), o.z);
          s.set(o.b / ROOT_B, o.h / ROOT_TOP, o.a / ROOT_A);
          put('roots0');
          continue;
        }
        const k = Math.floor(o.variant * V.rock);
        const size = this.rockSize[k];
        // mesh +z runs along the obstacle (o.yaw), mesh +x across it
        const sy = Math.max((o.h * 1.5) / size[1], (2.2 * o.b) / size[0]);
        s.set((2.2 * o.b) / size[0], sy, (2.2 * o.a) / size[2]);
        v.set(o.x, groundHeight(o.x, o.z) + o.h - size[1] * sy, o.z);
        yawQ(o.yaw);
        put(`rock${k}`);
      }

      // A berm jump's boulder (world/bermjumps.js): a rock scan over the crest of the rise land.js
      // built, its crown a few centimetres over the lip the wheel leaves from, its front buried in the
      // dirt ramp and its back the far side's fall. Ridden over, so not in `solids`.
      for (const j of trailBermJumps(z0 - 30, z0 + CELL + 30)) {
        const sj = j.lip + (j.dir * BOULDER_AT) / j.m; // the scan's middle, a little past the lip
        const [bx, bz] = jumpPoint(sj, j.c);
        if (bx < x0 || bx >= x0 + CELL || bz < z0 || bz >= z0 + CELL) continue;
        const k = Math.min(V.rock - 1, [0, 2, 1][Math.floor(j.variant * 3)]); // (the three chunky scans)
        const size = this.rockSize[k];
        const [lx, lz] = jumpPoint(j.lip, j.c);
        const crown = groundHeight(lx, lz) + BOULDER_UP;
        const sy = (j.H + BOULDER_SINK) / size[1];
        s.set(BOULDER_W / size[0], sy, BOULDER_L / size[2]);
        v.set(bx, crown - size[1] * sy, bz);
        yawQ(trailHeading(sj) + (j.dir > 0 ? 0 : Math.PI));
        put(`rock${k}`);
      }

      // A boulder garden's boulders and a split island's rocks (world/slowplan.js): a rock scan the
      // boulder's size, sunk a quarter of its radius, standing 1.1 to 1.5 radii; solid, with the
      // circle physics.js runs every board into (here for the tumbling body and the near misses).
      for (const zn of [...trailBoulders(z0 - 200, z0 + CELL + 200), ...trailSplits(z0 - 200, z0 + CELL + 200), { rocks: sectionRocks() }, { rocks: sideBoulders(z0 - 4, z0 + CELL + 4) }]) { // (and an editor section's own boulders: land.js "Sections"; and those lining a side trail: sidetrailplan.js)
        for (const b of zn.rocks) {
          if (b.x < x0 || b.x >= x0 + CELL || b.z < z0 || b.z >= z0 + CELL) continue;
          const k = Math.floor(((b.seed * 7.31) % 1) * V.rock);
          const size = this.rockSize[k];
          const tall = boulderTall(b); // (slowplan.js: the physics holds a leaning body against the same crown)
          const sy = (tall + 0.25 * b.r) / size[1];
          s.set((2.1 * b.r) / size[0], sy, (2.1 * b.r) / size[2]);
          v.set(b.x, groundHeight(b.x, b.z) + tall - size[1] * sy, b.z);
          yawQ(b.seed * Math.PI * 2);
          put(`rock${k}`);
          solids.push(b.x, b.z, b.r);
          tops.push(boulderTop(b));
        }
      }
      // ... and a ford's flat stepping slabs: a rock scan flattened to the slab, its top at the slab's (ridden over: not solid)
      for (const f of trailFords(z0 - 40, z0 + CELL + 40)) {
        for (const q of f.slabs) {
          if (q.x < x0 || q.x >= x0 + CELL || q.z < z0 || q.z >= z0 + CELL) continue;
          const k = Math.floor(q.variant * V.rock);
          const size = this.rockSize[k];
          const sy = (q.top - groundHeight(q.x, q.z) + 0.16) / size[1];
          s.set((2.1 * q.b) / size[0], sy, (2.1 * q.a) / size[2]);
          v.set(q.x, q.top + 0.04 - size[1] * sy, q.z); // (a scan's top is a dome: its crown a little over the flat the wheel rides, its shoulders under it)
          yawQ(q.yaw);
          put(`rock${k}`);
        }
      }

      // ... and a short one the lip of each of a side trail's ledges (world/sidetrailplan.js sideDrops): across the narrow
      // tread just below the lip, its top level with it. A look only, as the main trail's: the fall is in the surface.
      for (const dr of sideDrops(z0 - 2, z0 + CELL + 2)) {
        if (dr.x < x0 || dr.x >= x0 + CELL || dr.z < z0 || dr.z >= z0 + CELL) continue;
        const sc = 1.7 / this.logLength;
        const r = this.logRadius * sc;
        const yaw = dr.yaw + (dr.fall > 0 ? 0 : Math.PI); // (down the trail: the way it falls)
        v.set(dr.x + Math.sin(yaw) * 0.3, groundHeight(dr.x, dr.z) + 0.03 - 2 * r, dr.z + Math.cos(yaw) * 0.3);
        yawQ(yaw);
        s.setScalar(sc);
        put('log0');
      }
      // ... and the fallen trunks lying along a side trail's edges (sidetrailplan.js sideLogs): the scan stretched to the
      // planned length and girth, lying on the ground; solid, the planned chain of circles (as a fallen trunk's above)
      for (const lg of sideLogs(z0 - 4, z0 + CELL + 4)) {
        if (lg.x < x0 || lg.x >= x0 + CELL || lg.z < z0 || lg.z >= z0 + CELL) continue;
        const dx = Math.sin(lg.yaw);
        const dz = Math.cos(lg.yaw);
        const hA = groundHeight(lg.x - dx * lg.len * 0.5, lg.z - dz * lg.len * 0.5);
        const hB = groundHeight(lg.x + dx * lg.len * 0.5, lg.z + dz * lg.len * 0.5);
        yawQ(lg.yaw - Math.PI / 2);
        q.multiply(q2.setFromAxisAngle(s.set(0, 0, 1), Math.atan2(hB - hA, lg.len)));
        const y = (hA + hB) / 2 - lg.r * 0.25;
        v.set(lg.x, y, lg.z);
        s.set(lg.len / this.logLength, lg.r / this.logRadius, lg.r / this.logRadius);
        put('log0');
        for (let k = 0; k < lg.chain.length; k += 3) {
          solids.push(lg.chain[k], lg.chain[k + 1], lg.chain[k + 2] * 0.9);
          tops.push(y + 2 * lg.r);
        }
      }
      // a log holds the lip of each drop
      for (const dr of trailDrops(z0 - 2, z0 + CELL + 2)) {
        const lx = trailX(dr.s);
        if (dr.h < 0.3 || lx < x0 || lx >= x0 + CELL || dr.s < z0 || dr.s >= z0 + CELL) continue;
        const sc = 2.7 / this.logLength;
        const r = this.logRadius * sc;
        const yaw = trailHeading(dr.s);
        // just past the lip, its top level with the tread: the scan's long axis is +X, which a yaw of the trail heading lays across the trail
        v.set(lx + Math.sin(yaw) * 0.3, groundHeight(lx, dr.s) + 0.03 - 2 * r, dr.s + Math.cos(yaw) * 0.3);
        yawQ(yaw);
        s.setScalar(sc);
        put('log0');
      }
      // ... and a bigger one the lip of each steep drop (land.js trailSteepDrops), across the
      // tread where the face begins: it is what you see of the edge from above. (Looks only: it
      // is not in `solids` and the wheel does not feel it.)
      for (const dr of [...trailSteepDrops(z0 - 2, z0 + CELL + 2), ...trailLongSteeps(z0 - 2, z0 + CELL + 2)]) { // (and of each long steep)
        if (dr.x < x0 || dr.x >= x0 + CELL || dr.s < z0 || dr.s >= z0 + CELL) continue;
        const sc = 3.8 / this.logLength; // (its ends lie out in the grass either side)
        const r = this.logRadius * sc;
        const fx = Math.sin(dr.heading);
        const fz = Math.cos(dr.heading);
        const at = 0.2 / dr.w; // on the lip itself, standing a hand proud of the tread: it marks the edge from the run-up
        v.set(dr.x + fx * at, groundHeight(dr.x + fx * at, dr.s + fz * at) + 0.16 - 2 * r, dr.s + fz * at);
        yawQ(dr.heading);
        s.setScalar(sc);
        put('log0');
        // and a stout stake either side of it, 1.7 m off the centre line (outside where friends
        // stand to look down it): the pair is what marks the edge from 20 m back. Solid, like a sign post.
        for (const side of [-1, 1]) {
          const px = dr.x + fz * 1.7 * side;
          const pz = dr.s - fx * 1.7 * side;
          const len = 1.5;
          // the scan's long axis is +X: stood on end
          yawQ(dr.heading).multiply(q2.setFromAxisAngle(s.set(0, 0, 1), Math.PI / 2));
          v.set(px, groundHeight(px, pz) + len / 2 - 0.35, pz);
          s.set(len / this.logLength, 0.75, 0.75);
          put('log0');
          solids.push(px, pz, 0.14);
          tops.push(v.y + len / 2);
        }
      }
    }

    if (LOOK2 && V.rock && !trip && !field) this._shoreline(x0, z0, clear, v, q, e, s, put, () => { thinned = false; grow = growH = 1; }, col);

    const cell = { solids: new Float32Array(solids), tops: new Float32Array(tops), cy: groundHeight(x0 + CELL / 2, z0 + CELL / 2), mush: mush.length ? new Float32Array(mush) : null };
    for (const [key, p] of Object.entries(parts)) cell[key] = { mats: new Float32Array(p.mats), cols: new Float32Array(p.cols), tiles: p.tiles && new Float32Array(p.tiles), n: p.mats.length / 16, open: smoothstep(0.5, 0.85, open), burn: LOOK2 ? burnAt(x0 + CELL / 2, z0 + CELL / 2) : 0 };
    return cell;
  }

  /**
   * LOOK2: stones and sedge along a waterline (docs/features/clear-light.md "Banks"): the water meets the bank in one long clean cut. Its own
   * stream of numbers (nothing else moves); no stone over 0.5 m stands where a rider can be (SHORE_DEEP), as a bigger one would have to be solid.
   */
  _shoreline(x0, z0, clear, v, q, e, s, put, whole, col) {
    if (Math.abs(waterAt(x0 + CELL / 2, z0 + CELL / 2)) > CELL * 0.75 + 3) return;
    const rng = makeRng(hash2i(Math.floor(x0 / CELL), Math.floor(z0 / CELL), 6421));
    const D = 0.5;
    for (let i = 0; i < SHORE_TRIES; i++) {
      // a random spot by the water, slid onto its edge
      let x = x0 + rng() * CELL;
      let z = z0 + rng() * CELL;
      const kind = rng();
      const bunch = 1 + Math.floor(rng() * rng() * 5);
      const sd = waterAt(x, z);
      if (Math.abs(sd) > 3) continue;
      const gx = (waterAt(x + D, z) - sd) / D;
      const gz = (waterAt(x, z + D) - sd) / D;
      const g = Math.hypot(gx, gz);
      if (!(g > 0.3)) continue;
      x -= (gx / g) * (sd + 0.35); // (the ground goes under about there: waterAt's 0 is the lip)
      z -= (gz / g) * (sd + 0.35);
      if (kind > 0.68) {
        // a clump of sedge on the lip
        const o = 0.3 + rng() * 0.6; // (its blades lean out over the water)
        const sc = 1.3 + rng() * 1.2;
        const yaw = rng() * 6.283;
        const pick = Math.floor(rng() * this.variants.grass3d);
        const b = 0.85 + rng() * 0.3;
        x += (gx / g) * o;
        z += (gz / g) * o;
        if (Math.abs(waterAt(x, z) + 0.35 - o) > 0.35 || dirtDistance(x, z, nearestTrail(x, z, _nt) || _nt) < TRAIL_HALF_WIDTH + 0.7) continue;
        whole();
        v.set(x, groundHeight(x, z) - 0.02, z);
        q.setFromAxisAngle(UP, yaw);
        s.set(sc, sc * 1.1, sc);
        put(`grass3d${pick}`, col.setRGB(0.5 * b, 0.62 * b, 0.24 * b));
        continue;
      }
      for (let j = 0; j < bunch; j++) {
        const along = (rng() - 0.5) * (0.5 + bunch * 0.6);
        const out = (rng() - 0.62) * 1.2; // (+ up the bank, - into the water)
        const big = 0.5 + rng() * rng() * 2;
        const k = Math.floor(rng() * this.variants.rock);
        const [ya, yb, yc] = [rng(), rng(), rng()];
        let px = x + (gx * out - gz * along) / g;
        let pz = z + (gz * out + gx * along) / g;
        // nothing here is solid, so a big one stands only where all of it is in water a rider has gone down in (SHORE_DEEP):
        // slid out to there, and small if the water is not deep enough within reach
        const deep = (bx, bz) => waterAt(bx, bz, _wl) < 0 && _wl.level - groundHeight(bx, bz) > SHORE_DEEP;
        const drowned = (o) => {
          const cx = px - (gx / g) * o;
          const cz = pz - (gz / g) * o;
          const h = big * 0.4;
          return deep(cx + (gx / g) * h, cz + (gz / g) * h) && deep(cx, cz) && deep(cx - (gz / g) * h, cz + (gx / g) * h) && deep(cx + (gz / g) * h, cz - (gx / g) * h) && deep(cx - (gx / g) * h, cz - (gz / g) * h);
        };
        let slide = -1;
        for (let o = 0; big > 0.55 && slide < 0 && o < 2.6; o += 0.2) if (drowned(o)) slide = o;
        const size = slide < 0 ? Math.min(big * 0.6, 0.48) : big;
        if (slide > 0) {
          px -= (gx / g) * slide;
          pz -= (gz / g) * slide;
        }
        if (dirtDistance(px, pz, nearestTrail(px, pz, _nt) || _nt) < TRAIL_HALF_WIDTH + 0.5 + size || skillDistance(px, pz) < 0.4 || landmarkDistance(px, pz) < 0.5 || cabinDistance(px, pz) < 1) continue;
        const sc = size / this.rockSpan[k];
        const tall = this.rockSize[k][1] * sc * 1.15;
        // (bedded a quarter in the bank; in the water it stands half of itself out, its foot out of sight in the deep)
        const bed = groundHeight(px, pz);
        v.set(px, Math.min(Math.max(bed - 0.26 * tall, waterAt(px, pz, _wl) < 0 ? _wl.level - 0.5 * tall : -Infinity), slide < 0 ? bed - 0.04 * tall : bed + 0.3), pz);
        q.setFromEuler(e.set((ya - 0.5) * 0.5, yb * 6.283, (yc - 0.5) * 0.5));
        s.set(sc, sc * 1.15, sc);
        put(`rock${k}`);
      }
    }
  }

  /** The cap tops (x, y, z triples) in the cells within SPORE_CELLS of (cx, cz), nearest cells first; `done` false while some are still to be made. */
  _mushNear(cx, cz) {
    const out = [];
    let done = true;
    for (let r = 0; r <= SPORE_CELLS; r++)
      for (let dz = -r; dz <= r; dz++)
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
          const c = this.cells.peek(cx + dx, cz + dz);
          if (!c) done = false;
          else if (c.mush) for (let i = 0; i < c.mush.length; i++) out.push(c.mush[i]);
        }
    out.done = done;
    return out;
  }

  /**
   * Stream cells in around the camera and keep the instance buffers holding only what the
   * camera can see (plus, for shadow casters, what casts into view). Drawing the whole
   * circle used to cost more triangles than the trees, two thirds of them off screen.
   * @param force generate every missing cell now (loading, screenshots) instead of a few per frame
   */
  update(camera, force = false) {
    const px = camera.position.x;
    const pz = camera.position.z;
    const ccx = Math.floor(px / CELL);
    const ccz = Math.floor(pz / CELL);
    const R = Math.ceil(this.reach / CELL) + 1;
    let rebuild = force || ccx !== this.lastX || ccz !== this.lastZ;
    if (rebuild) {
      this.lastX = ccx;
      this.lastZ = ccz;
      this.cells.tick++;
      this.queue.length = 0;
      for (let dz = -R; dz <= R; dz++) for (let dx = -R; dx <= R; dx++) if (!this.cells.peek(ccx + dx, ccz + dz)) this.queue.push([ccx + dx, ccz + dz, dx * dx + dz * dz]);
      this.queue.sort((a, b) => b[2] - a[2]);
    }
    if (this.spores) {
      this.spores.update(camera);
      // the spores rise from the mushrooms themselves: their sources are the caps in the cells round the camera (only when it crosses a cell or a cell arrives)
      if (this.spores.points.visible && (rebuild || this.spores.stale)) this.spores.stale = !this.spores.from(this._mushNear(ccx, ccz));
    }
    const pending = this.queue.length;
    // New cells, nearest first: one a frame at least, more while under GEN_MS. A cell takes about 2 ms
    // on a desktop and several on a phone, and three a frame (as it was) made the ground cover the
    // biggest hitch of the per-frame updates (tools/cpuframe.cjs; docs/features/graphics-pass.md).
    // Riding flat out needs about 26 a second, so even one a frame keeps well ahead; cells within NEAR_GEN
    // (a respawn somewhere not yet seen) still come three a frame, as before, so plants never fill in late.
    const until = force ? Infinity : performance.now() + GEN_MS;
    for (let n = 0; this.queue.length && (n === 0 || performance.now() < until || (n < 3 && this.queue[this.queue.length - 1][2] <= NEAR_GEN)); n++) {
      const [cx, cz] = this.queue.pop();
      this.cells.get(cx, cz);
    }
    if (pending && !this.queue.length) rebuild = true;
    // The buffers are culled with a margin (CULL_TURN, CULL_MOVE), so they stay valid until
    // the camera has turned or travelled that far.
    if (!this._viewMoved(camera, rebuild)) return;
    this.frustum.setFromProjectionMatrix(_pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    // Shadow casters (rocks, stumps, logs): the cells whose props can throw a shadow where real shadows
    // are drawn, the disc of plan.fade[1] round the camera (beyond it the terrain shows the dapple, env.js),
    // as forest.js picks its casters: the disc, the cell's own reach, the longest shadow a prop throws
    // (2.5 m of height at this sun) and the room the camera has before the next rebuild.
    const plan = this.plan || (this.plan = shadowPlan(this.q));
    const shadowReach = plan.fade[1] + CULL_MOVE + CELL * 0.71 + Math.min(30, 2.5 / plan.tanElev) + 2;
    for (const l of this.layers) l.layer.begin();
    for (let pass = 0; pass < 2; pass++) {
      for (let dz = -R; dz <= R; dz++) {
        for (let dx = -R; dx <= R; dx++) {
          const cell = this.cells.peek(ccx + dx, ccz + dz);
          if (!cell) continue;
          const mx = (ccx + dx + 0.5) * CELL;
          const mz = (ccz + dz + 0.5) * CELL;
          const dist = Math.hypot(mx - px, mz - pz);
          // the cell, the tallest thing in it, and the room the camera has before the next cull
          _sphere.center.set(mx, cell.cy + 1, mz);
          _sphere.radius = CELL * 0.71 + 2 + CULL_MOVE + dist * CULL_TURN_SIN;
          const visible = this.frustum.intersectsSphere(_sphere);
          if (visible !== (pass === 0)) continue;
          // the nearest the camera can get to anything in this cell before the next cull
          const nearest = Math.max(0, dist - CELL * 0.71 - CULL_MOVE);
          for (const l of this.layers) {
            if (dist >= l.reach + CELL) continue;
            const part = cell[l.key];
            if (part) this._push(l, part, visible, nearest, dist < shadowReach);
            // (a trip's paper twin: drawn by its own layer once that is shown, by this one until then, or if it never was)
            const twin = l.twin && cell[l.twin];
            if (twin && !(this.twins && this.twins.shown && this.twins.keys.has(l.twin))) this._push(l, twin, visible, nearest, dist < shadowReach);
          }
        }
      }
      if (pass === 0) for (const l of this.layers) l.layer.endVisible();
    }
    for (const l of this.layers) l.layer.end();
  }

  // --- the mushroom trip's paper twins (TWIN above; docs/features/mushroom-trip.md "The look") ------------------------
  /**
   * Build the twin layers (not yet drawn): the paper mushrooms, and, once the props are in, the paper rocks, stumps and
   * logs (lowpoly.js lowPolyProps, the scans' own extents, so every scale and collider is the same). Returns the meshes
   * for the warm-up (main.js compiles them before they are shown).
   */
  buildTripTwins() {
    if (this.twins) return this._twinMeshes();
    const layers = [];
    const mats = [mushroomMaterial(this.mushRange, SHRINK_PARS, { flat: true })];
    const geos = [];
    mushroomGeometries('paper').forEach(({ geometry }, k) => {
      geos.push(geometry);
      layers.push({ key: `Pmush${k}`, layer: new Layer(geometry, mats[0], this.mushCap), reach: this.mushRange.value, twin: null });
    });
    if (this.rockSize) {
      const props = lowPolyProps();
      const byReach = new Map();
      for (const kind of ['rock', 'stump', 'log']) {
        const spec = PROP_KINDS[kind];
        const reach = Math.min(spec.reach[1], this.q.coverRange * spec.reach[0]);
        if (!byReach.has(reach)) {
          const mat = paperCoverMaterial({ value: reach }, { mode: 'solid' });
          byReach.set(reach, mat);
          mats.push(mat);
        }
        spec.meshes.forEach((name, i) => {
          const g = props.meshes[name].geometry;
          props.meshes[name] = null;
          geos.push(g);
          const cap = Math.round(spec.cap / spec.meshes.length) + 8;
          layers.push({ key: `P${kind}${i}`, layer: new Layer(g, byReach.get(reach), cap, { castShadow: !!spec.shadow, colors: false }), reach, twin: null });
        });
      }
      for (const m of Object.values(props.meshes)) if (m) m.geometry.dispose(); // (its ferns, grass and branches: not twinned)
    }
    this.twins = { layers, mats, geos, shown: false, keys: new Set(layers.map((l) => l.key)) }; // (keys: the twins there are: a rock built before the props has none, and stays in its base layer)
    return this._twinMeshes();
  }

  /** The twin layers' meshes (colour and shadow casters). */
  _twinMeshes() {
    const out = [];
    for (const l of this.twins.layers) out.push(l.layer.mesh, ...(l.layer.shadow ? [l.layer.shadow] : []));
    return out;
  }

  /** The base mushroom layers and the spores (in the scene on every page, empty until a field): for the trip's warm-up. */
  tripMeshes() {
    return [...this.layers.filter((l) => l.key.startsWith('mush')).map((l) => l.layer.mesh), this.spores.points];
  }

  /** Draw the twins (after their programs are warm): the trip's paper things leave the base layers at the next rebuild. */
  showTripTwins() {
    const t = this.twins;
    if (!t || t.shown) return;
    t.shown = true;
    for (const l of t.layers) this._addLayer(l.key, l.layer, l.reach);
    this.lastX = NaN;
  }

  /** Drop the twins (the trip far behind): every buffer, geometry and material. */
  dropTripTwins() {
    const t = this.twins;
    if (!t) return;
    this.twins = null;
    const keys = new Set(t.layers.map((l) => l.key));
    this.layers = this.layers.filter((l) => !keys.has(l.key));
    for (const l of t.layers) {
      for (const mesh of [l.layer.mesh, l.layer.shadow]) {
        if (!mesh) continue;
        this.group.remove(mesh);
        mesh.dispose();
      }
    }
    for (const g of t.geos) g.dispose();
    for (const m of t.mats) m.dispose();
    this.reach = Math.max(...this.layers.map((l) => l.reach));
    this.lastX = NaN;
  }

  /** One cell's part into a layer (update): plants ranked by how near the camera can come, solids also to the casters. */
  _push(l, part, visible, nearest, casts) {
    if (l.layer.ranked) {
      // plants whose own range (RANK_NEAR..1 of the layer's, by rank) is shorter than that cannot show
      if (visible) l.layer.push(part, clamp(1 - (nearest / l.reach - RANK_NEAR) / (1 - RANK_NEAR), 0, 1));
    } else {
      if (visible) l.layer.push(part);
      if (l.layer.shadow && casts) l.layer.pushShadow(part);
    }
  }

  /** Rock / stump / log collision; same contract as Forest.collide. */
  collide(x, z, radius, out) {
    let hit = null;
    for (let cz = Math.floor((z - 2) / CELL); cz <= Math.floor((z + 2) / CELL); cz++) {
      for (let cx = Math.floor((x - 2) / CELL); cx <= Math.floor((x + 2) / CELL); cx++) {
        hit = deepestOverlap(this.cells.get(cx, cz).solids, x, z, radius, out, hit);
      }
    }
    return hit;
  }

  /** collide for a body part at world height y (physics.js "Body"): only what stands above y (a log lies low, a boulder may not). */
  collideAbove(x, z, radius, y, out) {
    let hit = null;
    for (let cz = Math.floor((z - 2) / CELL); cz <= Math.floor((z + 2) / CELL); cz++) {
      for (let cx = Math.floor((x - 2) / CELL); cx <= Math.floor((x + 2) / CELL); cx++) {
        const cell = this.cells.get(cx, cz);
        hit = deepestOverlapAbove(cell.solids, cell.tops, x, z, radius, y, out, hit);
      }
    }
    return hit;
  }
}
